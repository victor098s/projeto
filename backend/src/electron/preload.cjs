const { contextBridge, ipcRenderer } = require('electron');
const apiBaseArgument = process.argv.find(argument => argument.startsWith('--oficina-api-base='));
const apiTokenArgument = process.argv.find(argument => argument.startsWith('--oficina-api-token='));
const apiBaseUrl = apiBaseArgument ? apiBaseArgument.slice('--oficina-api-base='.length) : '';
const apiToken = apiTokenArgument ? apiTokenArgument.slice('--oficina-api-token='.length) : '';
contextBridge.exposeInMainWorld('oficina', {
  apiBaseUrl,
  apiToken,
  pickPhoto: id => ipcRenderer.invoke('oficina:pick-photo', id),
  backup: () => ipcRenderer.invoke('oficina:backup'),
  restore: () => ipcRenderer.invoke('oficina:restore'),
  previewPdf: payload => ipcRenderer.invoke('oficina:pdf-preview', payload),
  savePdf: payload => ipcRenderer.invoke('oficina:pdf-save', payload),
  printNote: payload => ipcRenderer.invoke('oficina:pdf-print', payload),
  getPrinters: () => ipcRenderer.invoke('oficina:printers')
});
