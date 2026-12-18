const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Ensure hardware WebGL acceleration for large 3D .slpk models on Windows
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const SUPPORTED_EXTS = ['.terraslpk', '.slpk', '.kml', '.kmz', '.glb', '.gltf', '.obj'];

function extractSupportedArgs(argv) {
  return argv.filter((arg) => {
    if (typeof arg !== 'string') return false;
    const lower = arg.toLowerCase();
    return SUPPORTED_EXTS.some((ext) => lower.endsWith(ext)) && fs.existsSync(arg);
  });
}

let launchFiles = extractSupportedArgs(process.argv.slice(1));
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0d1117',
    title: 'TerraSLPK — Geospatial 3D & KML Viewer',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webgl: true,
    },
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  Menu.setApplicationMenu(null);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const incoming = extractSupportedArgs(commandLine.slice(1));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (incoming.length > 0) {
        mainWindow.webContents.send('desktop:open-files', incoming);
      }
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('desktop:get-launch-files', () => {
  const files = [...launchFiles];
  launchFiles = [];
  return files;
});

ipcMain.handle('desktop:open-files-dialog', async () => {
  if (!mainWindow) return [];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Geospatial 3D Models, KML/KMZ Linework, or Project Files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'All Geospatial & Project Files',
        extensions: ['terraslpk', 'slpk', 'kml', 'kmz', 'glb', 'gltf', 'obj'],
      },
      { name: 'TerraSLPK Project (*.terraslpk)', extensions: ['terraslpk'] },
      { name: 'Esri Scene Layer Package (*.slpk)', extensions: ['slpk'] },
      { name: 'KML / KMZ Elevation Linework (*.kml, *.kmz)', extensions: ['kml', 'kmz'] },
      { name: '3D Mesh Models (*.glb, *.gltf, *.obj)', extensions: ['glb', 'gltf', 'obj'] },
    ],
  });
  if (result.canceled) return [];
  return result.filePaths;
});

ipcMain.handle('desktop:save-project-dialog', async (_event, defaultName, bytes) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save TerraSLPK Project',
    defaultPath: typeof defaultName === 'string' && defaultName ? defaultName : 'TerraSLPK_Project.terraslpk',
    filters: [{ name: 'TerraSLPK Project (*.terraslpk)', extensions: ['terraslpk'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const outPath = result.filePath.toLowerCase().endsWith('.terraslpk')
    ? result.filePath
    : `${result.filePath}.terraslpk`;
  await fs.promises.writeFile(outPath, Buffer.from(bytes));
  return outPath;
});

ipcMain.handle('desktop:read-file', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !fs.existsSync(filePath)) {
    throw new Error('Selected file could not be found on disk.');
  }
  const lower = filePath.toLowerCase();
  if (!SUPPORTED_EXTS.some((ext) => lower.endsWith(ext))) {
    throw new Error('Unsupported file extension.');
  }
  const buffer = await fs.promises.readFile(filePath);
  return {
    name: path.basename(filePath),
    size: buffer.byteLength,
    bytes: new Uint8Array(buffer),
  };
});
