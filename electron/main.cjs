const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Ensure hardware WebGL acceleration for large 3D .slpk models on Windows
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const SUPPORTED_EXTS = [
  '.tvw',
  '.terraslpk',
  '.slpk',
  '.las',
  '.tif',
  '.tiff',
  '.jpg',
  '.jpeg',
  '.jgw',
  '.jpgw',
  '.jpegw',
  '.tfw',
  '.tifw',
  '.tiffw',
  '.wld',
  '.prj',
  '.kml',
  '.kmz',
  '.glb',
  '.gltf',
  '.obj',
];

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
    title: 'TerraView — Geospatial 3D & KML Viewer',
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
    title: 'Import Geospatial 3D Models, Imagery, KML/KMZ Linework, or Project Files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'All Geospatial & Project Files',
        extensions: [
          'tvw',
          'terraslpk',
          'slpk',
          'las',
          'tif',
          'tiff',
          'jpg',
          'jpeg',
          'jgw',
          'jpgw',
          'tfw',
          'wld',
          'prj',
          'kml',
          'kmz',
          'glb',
          'gltf',
          'obj',
        ],
      },
      { name: 'TerraView Project (*.tvw)', extensions: ['tvw', 'terraslpk'] },
      { name: 'Esri Scene Layer Package (*.slpk)', extensions: ['slpk'] },
      { name: 'LiDAR Point Cloud (*.las)', extensions: ['las'] },
      { name: 'GeoTIFF DEM / RGB Orthophoto (*.tif, *.tiff)', extensions: ['tif', 'tiff'] },
      {
        name: 'Orthophoto / Drape Imagery (*.tif, *.jpg, *.jgw)',
        extensions: ['tif', 'tiff', 'jpg', 'jpeg', 'jgw', 'jpgw', 'tfw', 'wld', 'prj'],
      },
      { name: 'KML / KMZ Elevation Linework (*.kml, *.kmz)', extensions: ['kml', 'kmz'] },
      { name: '3D Mesh Models (*.glb, *.gltf, *.obj)', extensions: ['glb', 'gltf', 'obj'] },
    ],
  });
  if (result.canceled) return [];

  // Auto-discover companion world files (.jgw/.jpgw/.tfw/.wld) and .prj files next to selected images
  const outPaths = [...result.filePaths];
  const seen = new Set(outPaths.map((p) => p.toLowerCase()));
  for (const fp of result.filePaths) {
    const ext = path.extname(fp).toLowerCase();
    const baseNoExt = fp.slice(0, fp.length - ext.length);
    const candidates =
      ext === '.jpg' || ext === '.jpeg'
        ? ['.jgw', '.jpgw', '.jpegw', '.wld', '.prj', '.JGW', '.WLD', '.PRJ']
        : ext === '.tif' || ext === '.tiff'
          ? ['.tfw', '.tifw', '.tiffw', '.wld', '.prj', '.TFW', '.WLD', '.PRJ']
          : ext === '.las'
            ? ['.prj', '.PRJ']
            : [];
    for (const sideExt of candidates) {
      const sidePath = `${baseNoExt}${sideExt}`;
      if (!seen.has(sidePath.toLowerCase()) && fs.existsSync(sidePath)) {
        seen.add(sidePath.toLowerCase());
        outPaths.push(sidePath);
      }
    }
  }

  return outPaths;
});

ipcMain.handle('desktop:save-project-dialog', async (_event, defaultName, bytes) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save TerraView Project',
    defaultPath: typeof defaultName === 'string' && defaultName ? defaultName : 'TerraView_Project.tvw',
    filters: [{ name: 'TerraView Project (*.tvw)', extensions: ['tvw'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const outPath = result.filePath.toLowerCase().endsWith('.tvw')
    ? result.filePath
    : `${result.filePath}.tvw`;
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
