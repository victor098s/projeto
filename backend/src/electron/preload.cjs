const { contextBridge, ipcRenderer } = require('electron');
const apiArgument = process.argv.find(argument => argument.startsWith('--oficina-api-base='));
const apiBaseUrl = apiArgument ? apiArgument.slice('--oficina-api-base='.length) : '';
contextBridge.exposeInMainWorld('oficina', {
  apiBaseUrl,
  pickPhoto: id => ipcRenderer.invoke('oficina:pick-photo', id),
  backup: () => ipcRenderer.invoke('oficina:backup'),
  restore: () => ipcRenderer.invoke('oficina:restore'),
  previewPdf: payload => ipcRenderer.invoke('oficina:pdf-preview', payload),
  savePdf: payload => ipcRenderer.invoke('oficina:pdf-save', payload),
  printNote: payload => ipcRenderer.invoke('oficina:pdf-print', payload),
  getPrinters: () => ipcRenderer.invoke('oficina:printers')
});
