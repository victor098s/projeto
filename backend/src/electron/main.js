import electronUpdater from "electron-updater";
const { autoUpdater } = electronUpdater;
import { app, BrowserWindow, ipcMain, dialog, session, Menu } from "electron";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import Database from "better-sqlite3";
import { registerRoutes } from "../../routes/ipcRoutes.js";
import {
  createRemoteApi,
} from "./remoteApi.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env") });

const apiBaseUrl = "http://127.0.0.1:3333";
const apiToken = String(process.env.API_AUTH_TOKEN || "").trim();
const api = createRemoteApi({ baseUrl: apiBaseUrl, token: apiToken });
let backendServer = null;
let closeBackendDatabase = null;

async function waitForBackend(timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch("http://127.0.0.1:3333/api/health");
      if (response.ok) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("O backend local não ficou disponível.");
}

function getApplicationDataRoot() {
  return path.join(app.getPath("userData"), "OficinaJR");
}

async function startBackend() {
  if (backendServer?.listening) return waitForBackend();
  const dataDir = path.join(app.getPath("appData"), "Oficina JR");
  fs.mkdirSync(dataDir, { recursive: true });
  process.env.OFICINA_DATA_DIR = dataDir;

  const database = await import("../../config/database.js");
  database.reopenDatabase();
  const schemaPath = path.resolve(here, "../../database/schema.sql");
  database.runDatabaseScript(fs.readFileSync(schemaPath, "utf8"));
  await database.verifyConnection();

  const storageRoot = getApplicationDataRoot();
  for (const dir of ["imagens/veiculos", "documentos", "backups"]) {
    fs.mkdirSync(path.join(storageRoot, dir), { recursive: true });
  }

  const { migrateVehiclePhotosFromDisk } = await import("../../models/appModel.js");
  await migrateVehiclePhotosFromDisk(storageRoot);
  const { createHttpApp } = await import("../../app.js");
  const expressApp = createHttpApp(
    (await import("../../controllers/appController.js")).createAppController(storageRoot),
  );

  backendServer = expressApp.listen(3333, "0.0.0.0");
  closeBackendDatabase = database.closeDatabase;
  return waitForBackend();
}

async function stopBackend() {
  const server = backendServer;
  backendServer = null;
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  await closeBackendDatabase?.();
  closeBackendDatabase = null;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: "#111318",
    title: "Oficina JR",
    autoHideMenuBar: true,
    icon: path.join(here, "../../../frontend/src/assets/icon_app.png"),
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [
        `--oficina-api-base=${api.baseUrl}`,
        ...(api.token ? [`--oficina-api-token=${api.token}`] : []),
      ],
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.on("did-fail-load", (_event, code, description, url) =>
    console.error("Falha ao carregar a interface:", code, description, url),
  );
  win.webContents.on("render-process-gone", (_event, details) =>
    console.error("Processo da interface encerrou:", details),
  );
  win.webContents.on("console-message", (details) => {
    if (details.level === "error") {
      console.error("Erro da interface:", details.message);
    } else if (details.level === "warning") {
      console.warn("Aviso da interface:", details.message);
    }
  });
  const dev = process.env.VITE_DEV_SERVER_URL;
  if (dev)
    win
      .loadURL(dev)
      .catch((error) => console.error("Erro ao abrir Vite:", error));
  else
    win
      .loadFile(path.join(here, "../../../frontend/dist/index.html"))
      .catch((error) =>
        console.error("Erro ao abrir interface compilada:", error),
      );
  return win;
}

app
  .whenReady()
  .then(async () => {
    Menu.setApplicationMenu(null);
    await startBackend();
    const root = getApplicationDataRoot();
    for (const dir of ["imagens/veiculos", "documentos", "backups"])
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    session.defaultSession.setPermissionCheckHandler(
      (_wc, permission) => permission === "media",
    );
    session.defaultSession.setPermissionRequestHandler(
      (_wc, permission, callback) => {
        callback(permission === "media");
      },
    );

    console.log(`API do Oficina JR: ${api.baseUrl}`);

    registerRoutes(ipcMain, { BrowserWindow, dialog, root, api });

    ipcMain.handle("oficina:pick-photo", async (_event, vehicleId) => {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        properties: ["openFile"],
        filters: [
          { name: "Imagens", extensions: ["jpg", "jpeg", "png", "webp"] },
        ],
      });
      if (canceled || !filePaths[0]) return null;
      const filePath = filePaths[0];
      const ext = path.extname(filePath).toLowerCase();
      if (![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
        throw new Error("Formato de imagem inválido.");
      }
      const stat = fs.statSync(filePath);
      if (stat.size > 12 * 1024 * 1024) {
        throw new Error("A imagem deve ter até 12 MB.");
      }
      const mimeType =
        ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg";
      await api.invoke("vehicle.setPhoto", {
        id: vehicleId,
        imageBase64: fs.readFileSync(filePath).toString("base64"),
        mimeType,
        filename: path.basename(filePath),
      });
      return true;
    });

    ipcMain.handle("oficina:backup", async () => {
      const { filePath, canceled } = await dialog.showSaveDialog({
        defaultPath: path.join(
          root,
          "backups",
          `oficina-backup-${new Date().toISOString().slice(0, 10)}.db`,
        ),
        filters: [{ name: "Backup SQLite", extensions: ["db"] }],
      });
      if (canceled || !filePath) return null;
      const outputPath =
        path.extname(filePath).toLowerCase() === ".db"
          ? filePath
          : `${filePath}.db`;
      const databaseFile = path.join(app.getPath("appData"), "Oficina JR", "oficina.db");
      const source = new Database(databaseFile, { readonly: true, fileMustExist: true });
      try {
        await source.backup(outputPath);
      } finally {
        source.close();
      }
      const stat = fs.statSync(outputPath);
      if (!stat.isFile() || stat.size === 0) {
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        throw new Error("O backup recebido está vazio ou não é válido.");
      }
      return { filePath: outputPath, size: stat.size };
    });

    ipcMain.handle("oficina:restore", async () => {
      const { filePaths, canceled } = await dialog.showOpenDialog({
        defaultPath: path.join(root, "backups"),
        properties: ["openFile"],
        filters: [{ name: "Backup SQLite", extensions: ["db"] }],
      });
      if (canceled || !filePaths[0]) return null;
      const selectedFile = filePaths[0];
      if (
        !fs.statSync(selectedFile).isFile() ||
        fs.statSync(selectedFile).size === 0
      ) {
        throw new Error(
          "O arquivo selecionado está vazio ou não é válido.",
        );
      }
      let validationDb;
      try {
        validationDb = new Database(selectedFile, { readonly: true, fileMustExist: true });
        const integrity = validationDb.prepare("PRAGMA integrity_check").get();
        if (integrity.integrity_check !== "ok") {
          throw new Error("O arquivo não passou na verificação de integridade.");
        }
      } finally {
        validationDb?.close();
      }

      const databaseFile = path.join(app.getPath("appData"), "Oficina JR", "oficina.db");
      const backupFile = fs.existsSync(databaseFile)
        ? path.join(root, "backups", `oficina-pre-restauracao-${Date.now()}.db`)
        : null;
      const temporaryFile = `${databaseFile}.restore-${process.pid}`;
      await stopBackend();
      try {
        if (backupFile) fs.copyFileSync(databaseFile, backupFile);
        fs.copyFileSync(selectedFile, temporaryFile);
        for (const suffix of ["-wal", "-shm"]) {
          fs.rmSync(`${databaseFile}${suffix}`, { force: true });
        }
        fs.rmSync(databaseFile, { force: true });
        fs.copyFileSync(temporaryFile, databaseFile);
        await startBackend();
      } catch (error) {
        if (backupFile && fs.existsSync(backupFile)) {
          for (const suffix of ["-wal", "-shm"]) {
            fs.rmSync(`${databaseFile}${suffix}`, { force: true });
          }
          fs.rmSync(databaseFile, { force: true });
          fs.copyFileSync(backupFile, databaseFile);
        }
        try {
          await startBackend();
        } catch (restartError) {
          console.error("Falha ao reiniciar o backend após restauração:", restartError);
        }
        throw error;
      } finally {
        fs.rmSync(temporaryFile, { force: true });
      }
      return { validated: true, message: "Backup restaurado com sucesso." };
    });

    createWindow();
    configurarAtualizacoes();
  })
  .catch((error) => {
    console.error("Falha ao iniciar Oficina JR:", error);
    app.exit(1);
  });

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", (event) => {
  if (!backendServer?.listening) return;
  event.preventDefault();
  stopBackend()
    .then(() => app.quit())
    .catch((error) => {
      console.error("Falha ao encerrar o backend:", error);
      app.exit(1);
    });
});

function configurarAtualizacoes() {
  // Atualizações somente na versão instalada
  if (!app.isPackaged) return;

  // Baixa automaticamente quando encontrar uma versão nova
  autoUpdater.autoDownload = true;

  // Instala quando o aplicativo for fechado normalmente
  autoUpdater.autoInstallOnAppQuit = true;

  // Não considera versões de pré-lançamento
  autoUpdater.allowPrerelease = false;

  // Permite acompanhar os logs
  autoUpdater.logger = console;

  autoUpdater.on("checking-for-update", () => {
    console.log("[Updater] Verificando atualizações...");
  });

  autoUpdater.on("update-available", (info) => {
    console.log(
      `[Updater] Nova versão encontrada: ${info.version}`
    );

    console.log("[Updater] Iniciando download...");
  });

  autoUpdater.on("update-not-available", () => {
    console.log("[Updater] Aplicativo atualizado.");
  });

  autoUpdater.on("download-progress", (progress) => {
    console.log(
      `[Updater] Download: ${progress.percent.toFixed(1)}%`
    );
  });

  autoUpdater.on("update-downloaded", (info) => {
    console.log(
      `[Updater] Versão ${info.version} baixada com sucesso.`
    );

    console.log(
      "[Updater] A atualização será instalada ao fechar o aplicativo."
    );
  });

  autoUpdater.on("error", (error) => {
    console.error("[Updater] Erro:", error);
  });

  // Primeira verificação
  autoUpdater.checkForUpdates().catch((error) => {
    console.error(
      "[Updater] Falha na verificação:",
      error
    );
  });

  // Verifica novamente a cada 4 horas
  const intervalo = setInterval(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error(
        "[Updater] Erro na verificação periódica:",
        error
      );
    });
  }, 4 * 60 * 60 * 1000);

  app.on("before-quit", () => {
    clearInterval(intervalo);
  });
}
