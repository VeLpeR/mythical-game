const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('astraDesktop', {
  isElectron: true,
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
});
