import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import Database from 'better-sqlite3'
import sharp from 'sharp'
import { IpcChannel, type AppInfo } from '@shared/ipc'

/**
 * Touches both native modules so a packaging regression fails loudly at boot
 * rather than silently at first import.
 */
function collectAppInfo(): AppInfo {
  const db = new Database(':memory:')
  try {
    const row = db.prepare('SELECT sqlite_version() AS version').get() as { version: string }
    return {
      app: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      sqlite: row.version,
      vips: sharp.versions.vips
    }
  } finally {
    db.close()
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#121212',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.on('ready-to-show', () => window.show())

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(() => {
  const info = collectAppInfo()
  console.log(
    `[cull] electron ${info.electron} · node ${info.node} · sqlite ${info.sqlite} · libvips ${info.vips}`
  )

  ipcMain.handle(IpcChannel.AppInfo, () => collectAppInfo())

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
