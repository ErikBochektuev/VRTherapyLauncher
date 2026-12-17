// electron/preload.js
console.log('✅ preload.js загружен');
const { contextBridge, ipcRenderer } = require('electron');

// Создаем безопасный мост для связи Vue и Electron
// Создаем в окне глобальный объект с именем electronApi, чтобы обращаться к нему во vue 
contextBridge.exposeInMainWorld('electronAPI', {
  // Внутри обхекта создаем функцию, запускающую игру
  launchGame: (gamePath, args) => ipcRenderer.invoke('launch-game', gamePath, args),
  downloadAndInstall: (installUrl) => ipcRenderer.invoke('download', installUrl),
  onDownloadProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('download-progress', listener);
    return () => ipcRenderer.removeListener('download-progress', listener)
  },

  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  getInstallDir: () => ipcRenderer.invoke('get-install-dir'),
});