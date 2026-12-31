import fs from "node:fs";
import path from "node:path";
import { createRemotePdf } from "../src/electron/remotePdf.js";

export function registerRoutes(
  ipcMain,
  { BrowserWindow, dialog, root, api } = {},
) {
  if (!api) throw new Error("API não configurada para os canais Electron.");
  const pdf = createRemotePdf(api);

  ipcMain.handle("oficina:pdf-preview", async (_event, payload = {}) => {
    const { buffer, filename } = await pdf.generatePdfBuffer(payload);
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
    const { buffer, filename } = await pdf.generatePdfBuffer(payload);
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
    const mode =
      payload.mode === "a4" || payload.mode === "a4-double" ? "a4" : "a5";
    const { html } = await pdf.buildPrintHtml({
      mode,
      ids: payload.ids,
    });

    const parent = BrowserWindow.fromWebContents(event.sender);
    const printWin = new BrowserWindow({
      show: false,
      parent: parent || undefined,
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

      if (mode === "a4") {
        const layout = await printWin.webContents.executeJavaScript(
          "window.__oficinaPrintPreflight()",
        );
        if (!layout.fits) {
          await dialog.showMessageBox(parent || undefined, {
            type: "warning",
            title: "Conteúdo excede uma folha A4",
            message:
              "Não foi possível acomodar todas as informações em uma única folha A4 com tamanho de texto legível.",
            detail:
              "A impressão foi cancelada para evitar cortes ou perda de dados. Revise e reduza as descrições ou observações da nota antes de tentar novamente.",
            buttons: ["Revisar nota"],
            defaultId: 0,
            noLink: true,
          });
          return { success: false, failureReason: "content-overflow" };
        }
      }

      const printOptions = {
        silent: false,
        printBackground: true,
        pageSize: mode === "a4" ? "A4" : "A5",
        margins: { marginType: "none" },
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
