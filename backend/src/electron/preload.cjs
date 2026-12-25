const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('oficina', {
  invoke: (action, payload) => ipcRenderer.invoke('oficina:invoke', action, payload),
  pickPhoto: id => ipcRenderer.invoke('oficina:pick-photo', id),
  backup: () => ipcRenderer.invoke('oficina:backup'),
  restore: () => ipcRenderer.invoke('oficina:restore'),
  previewPdf: payload => ipcRenderer.invoke('oficina:pdf-preview', payload),
  savePdf: payload => ipcRenderer.invoke('oficina:pdf-save', payload),
  printNote: payload => ipcRenderer.invoke('oficina:pdf-print', payload),
  getPrinters: () => ipcRenderer.invoke('oficina:printers')
});
