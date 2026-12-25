import { app, BrowserWindow, ipcMain, dialog, session } from "electron";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  pool,
  verifyConnection,
  closeDatabase,
} from "../../config/database.js";
import { createAppController } from "../../controllers/appController.js";
import { createHttpApp } from "../../app.js";
import { registerRoutes } from "../../routes/ipcRoutes.js";
const here = path.dirname(fileURLToPath(import.meta.url));
let controller;
let apiServer;
let apiBaseUrl;
function createWindow(apiBaseUrl) {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: "#111318",
    title: "Oficina JR",
    icon: path.join(here, "../../assets/app-icon.png"),
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--oficina-api-base=${apiBaseUrl}`],
    },
  });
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
function startLocalApi(appController) {
  const requestedPort = Number.parseInt(
    process.env.ELECTRON_API_PORT || "",
    10,
  );
  const port =
    Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : 0;
  return new Promise((resolve, reject) => {
    const server = createHttpApp(appController, { trustedLocal: true }).listen(
      port,
      "127.0.0.1",
    );
    server.once("error", reject);
    server.once("listening", () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}
app
  .whenReady()
  .then(async () => {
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
    await verifyConnection();
    await pool.query(
      fs.readFileSync(path.join(here, "../../database/schema.sql"), "utf8"),
    );
    const migrationsDir = path.join(here, "../../database/migrations");
    if (fs.existsSync(migrationsDir)) {
      const migrationFiles = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith(".sql"))
        .sort();
      for (const file of migrationFiles) {
        await pool.query(
          fs.readFileSync(path.join(migrationsDir, file), "utf8"),
        );
      }
    }
    controller = createAppController(root);
    registerRoutes(ipcMain, { BrowserWindow, dialog, root });
    ipcMain.handle("oficina:pick-photo", async (_event, vehicleId) => {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        properties: ["openFile"],
        filters: [
          { name: "Imagens", extensions: ["jpg", "jpeg", "png", "webp"] },
        ],
      });
      if (canceled || !filePaths[0]) return null;
      return controller.setPhoto(vehicleId, filePaths[0]);
    });
    ipcMain.handle("oficina:backup", async () => {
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
    const localApi = await startLocalApi(controller);
    apiServer = localApi.server;
    apiBaseUrl = localApi.baseUrl;
    createWindow(apiBaseUrl);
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
app.on("before-quit", () => {
  if (apiServer?.listening) apiServer.close();
  closeDatabase().catch((error) =>
    console.error("Erro ao encerrar PostgreSQL:", error.message),
  );
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow(apiBaseUrl);
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
