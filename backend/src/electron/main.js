import electronUpdater from "electron-updater";
const { autoUpdater } = electronUpdater;
import { app, BrowserWindow, ipcMain, dialog, session, Menu } from "electron";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { registerRoutes } from "../../routes/ipcRoutes.js";
import {
  createRemoteApi,
  DEFAULT_API_URL,
  normalizeBaseUrl,
} from "./remoteApi.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env") });

// Backend padrão no Render, o mesmo usado pelo app mobile.
// Para usar um backend local, defina OFICINA_API_URL em backend/.env.
const apiBaseUrl =
  normalizeBaseUrl(process.env.OFICINA_API_URL) || DEFAULT_API_URL;
const apiToken = String(
  process.env.API_AUTH_TOKEN || process.env.OFICINA_API_TOKEN || "",
).trim();
const api = createRemoteApi({ baseUrl: apiBaseUrl, token: apiToken });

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
  win.webContents.on("console-message", (_event, details) => {
    if (details.level >= 2)
      console.error("Erro da interface:", details.message);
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
    const root = path.join(app.getPath("userData"), "OficinaJR");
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
    if (api.isRemote && !api.token) {
      console.warn(
        "API_AUTH_TOKEN não configurado em backend/.env. A API remota responderá 401 até o token ser informado.",
      );
    }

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
      if (api.isRemote) {
        const { canceled, filePath } = await dialog.showSaveDialog({
          title: "Salvar backup PostgreSQL",
          defaultPath: path.join(
            app.getPath("downloads"),
            `oficina-backup-${new Date().toISOString().slice(0, 10)}.dump`,
          ),
          filters: [{ name: "Backup PostgreSQL Custom", extensions: ["dump"] }],
        });
        if (canceled || !filePath) return null;

        const outputPath =
          path.extname(filePath).toLowerCase() === ".dump"
            ? filePath
            : `${filePath}.dump`;
        const result = await api.downloadBackup(outputPath);
        const stat = fs.statSync(outputPath);
        if (!stat.isFile() || stat.size === 0) {
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
          throw new Error("O backup recebido está vazio ou não é um arquivo válido.");
        }
        return { filePath: result.filePath, size: stat.size };
      }

      const { filePath, canceled } = await dialog.showSaveDialog({
        defaultPath: path.join(
          root,
          "backups",
          `oficina-backup-${new Date().toISOString().slice(0, 10)}.sql`,
        ),
        filters: [{ name: "Backup PostgreSQL SQL", extensions: ["sql"] }],
      });
      if (canceled || !filePath) return null;
      const outputPath =
        path.extname(filePath).toLowerCase() === ".sql"
          ? filePath
          : `${filePath}.sql`;
      try {
        await runPostgresTool("pg_dump", [
          "--clean",
          "--if-exists",
          "--no-owner",
          "--no-privileges",
          "--file",
          outputPath,
        ]);
        if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
          throw new Error(
            "O pg_dump terminou sem criar um arquivo SQL válido.",
          );
        }
        return outputPath;
      } catch (error) {
        if (fs.existsSync(outputPath) && fs.statSync(outputPath).size === 0)
          fs.unlinkSync(outputPath);
        throw error;
      }
    });

    ipcMain.handle("oficina:restore", async () => {
      if (api.isRemote) {
        throw new Error(
          `Restauração local indisponível: o aplicativo está conectado à API remota (${api.baseUrl}). Use os backups do provedor do banco (Neon/Render).`,
        );
      }
      const { filePaths, canceled } = await dialog.showOpenDialog({
        defaultPath: path.join(root, "backups"),
        properties: ["openFile"],
        filters: [{ name: "Backup PostgreSQL SQL", extensions: ["sql"] }],
      });
      if (canceled || !filePaths[0]) return null;
      const selectedFile = filePaths[0];
      if (
        !fs.statSync(selectedFile).isFile() ||
        fs.statSync(selectedFile).size === 0
      ) {
        throw new Error(
          "O arquivo selecionado está vazio ou não é válido. Selecione um backup SQL.",
        );
      }
      const restoreFile = path.join(
        root,
        "backups",
        `restauracao-${Date.now()}.sql`,
      );
      try {
        const prelude = Buffer.from(
          "DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n",
        );
        fs.writeFileSync(
          restoreFile,
          Buffer.concat([prelude, fs.readFileSync(selectedFile)]),
        );
        await runPostgresTool("psql", [
          "--set",
          "ON_ERROR_STOP=1",
          "--single-transaction",
          "--file",
          restoreFile,
        ]);
      } finally {
        if (fs.existsSync(restoreFile)) fs.unlinkSync(restoreFile);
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

function runPostgresTool(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      resolvePostgresTool(command),
      [
        "--host",
        process.env.DB_HOST,
        "--port",
        process.env.DB_PORT,
        "--username",
        process.env.DB_USER,
        "--dbname",
        process.env.DB_NAME,
        ...args,
      ],
      {
        windowsHide: true,
        env: { ...process.env, PGPASSWORD: process.env.DB_PASSWORD },
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    let errorText = "";
    child.stderr.on("data", (chunk) => {
      errorText += chunk.toString();
    });
    child.on("error", (error) =>
      reject(
        new Error(
          `${command} não foi encontrado. Instale os utilitários de linha de comando do PostgreSQL. ${error.message}`,
        ),
      ),
    );
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} falhou: ${errorText.trim()}`)),
    );
  });
}

function resolvePostgresTool(command) {
  const executable = process.platform === "win32" ? `${command}.exe` : command;
  const candidates = [
    ...String(process.env.PATH || "")
      .split(path.delimiter)
      .filter(Boolean)
      .map((dir) => path.join(dir, executable)),
    ...(process.platform === "win32"
      ? ["ProgramFiles", "ProgramFiles(x86)"]
          .map((key) => process.env[key])
          .filter(Boolean)
          .flatMap((programFiles) => {
            const installRoot = path.join(programFiles, "PostgreSQL");
            if (!fs.existsSync(installRoot)) return [];
            return fs
              .readdirSync(installRoot, { withFileTypes: true })
              .filter((entry) => entry.isDirectory())
              .map((entry) =>
                path.join(installRoot, entry.name, "bin", executable),
              );
          })
      : []),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || executable;
}

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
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
