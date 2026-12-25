import fs from "node:fs";
import path from "node:path";
import { notaServicoController } from "../controllers/notaServicoController.js";

export function registerRoutes(ipcMain, controller, { BrowserWindow, dialog, root } = {}) {
  ipcMain.handle("oficina:invoke", (_event, action, payload = {}) =>
    controller.invoke(action, payload),
  );

  ipcMain.handle("oficina:pdf-preview", async (_event, payload = {}) => {
    const { buffer, filename } = await notaServicoController.generatePdfBuffer(payload);
    const docsDir = path.join(root, "documentos");
    fs.mkdirSync(docsDir, { recursive: true });
    const filePath = path.join(docsDir, filename);
    fs.writeFileSync(filePath, buffer);

    const previewWin = new BrowserWindow({
      width: 920,
      height: 820,
      title: `Pré-visualização — ${filename}`,
      backgroundColor: "#1e293b",
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await previewWin.loadFile(filePath);
    return { ok: true, filename, filePath };
  });

  ipcMain.handle("oficina:pdf-save", async (_event, payload = {}) => {
    const { buffer, filename } = await notaServicoController.generatePdfBuffer(payload);
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: "Salvar Nota de Serviço em PDF",
      defaultPath: path.join(root, "documentos", filename),
      filters: [{ name: "Documento PDF", extensions: ["pdf"] }],
    });
    if (canceled || !filePath) return null;
    fs.writeFileSync(filePath, buffer);
    return { ok: true, filePath };
  });

  ipcMain.handle("oficina:pdf-print", async (event, payload = {}) => {
    const mode = payload.mode === "a4-double" ? "a4-double" : "a5";
    const { html } = await notaServicoController.buildPrintHtml({
      mode,
      ids: payload.ids,
    });

    const parent = BrowserWindow.fromWebContents(event.sender);
    const printWin = new BrowserWindow({
      show: false,
      parent: parent || undefined,
      width: 1100,
      height: 900,
      title: "Pré-visualização de impressão — Oficina JR",
      backgroundColor: "#ffffff",
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    try {
      await printWin.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
      );

      await new Promise((resolve) => setTimeout(resolve, 250));

      const printOptions = {
        silent: false,
        printBackground: true,
        pageSize: mode === "a4-double" ? "A4" : "A5",
        landscape: mode === "a4-double",
        ...(payload.deviceName ? { deviceName: payload.deviceName } : {}),
      };

      const printed = await new Promise((resolve) => {
        printWin.webContents.print(printOptions, (success, failureReason) => {
          resolve({ success, failureReason });
        });
      });

      return printed;
    } finally {
      if (!printWin.isDestroyed()) printWin.close();
      if (parent && !parent.isDestroyed()) {
        if (parent.isMinimized()) parent.restore();
        if (!parent.isVisible()) parent.show();
        parent.focus();
      }
    }
  });

  ipcMain.handle("oficina:printers", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: Boolean(p.isDefault),
    }));
  });
}
