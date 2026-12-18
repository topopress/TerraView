const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isElectron: true,
  platform: process.platform,
  openFilesDialog: () => ipcRenderer.invoke('desktop:open-files-dialog'),
  saveProjectDialog: (defaultName, bytes) =>
    ipcRenderer.invoke('desktop:save-project-dialog', defaultName, bytes),
  readFile: (filePath) => ipcRenderer.invoke('desktop:read-file', filePath),
  getLaunchFiles: () => ipcRenderer.invoke('desktop:get-launch-files'),
  onOpenFiles: (callback) => {
    const listener = (_event, paths) => callback(paths);
    ipcRenderer.on('desktop:open-files', listener);
    return () => ipcRenderer.removeListener('desktop:open-files', listener);
  },
});
