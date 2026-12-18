# Building the TerraSLPK Windows EXE

TerraSLPK is configured as a Windows desktop application using Electron and `electron-builder`, with an automated GitHub Actions workflow that compiles a Windows installer (`.exe`) and a standalone portable `.exe` in the cloud—no local Windows build environment required.

## Option 1: Build Automatically via GitHub Actions (Recommended)

1. Sync or push this repository to GitHub.
2. Open the **Actions** tab in your GitHub repository.
3. Every push to `main` automatically runs **Build Windows EXE**, or click **Run workflow** manually.
4. Once complete, open the workflow run and download the **TerraSLPK-Windows-x64** artifact containing:
   - `TerraSLPK-1.0.0-x64-nsis.exe` (Windows Installer with Desktop shortcut & `.slpk`/`.kml`/`.kmz` file associations)
   - `TerraSLPK-1.0.0-Portable.exe` (Standalone portable Windows executable)
5. To publish a GitHub Release with downloadable `.exe` files, push a version tag:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```

## Option 2: Build Locally on Windows

```bash
npm install
npm install --no-save electron@33.4.0 electron-builder@25.1.8
npm run build:win
```

Output `.exe` binaries will be written to the `release/` folder.
