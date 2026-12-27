const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vellumAPI', {
  openPdfDialog: () => ipcRenderer.invoke('open-pdf-dialog'),
  readPdfFile: (filePath) => ipcRenderer.invoke('read-pdf-file', filePath),
});