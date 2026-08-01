import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import Database from 'better-sqlite3'
import sharp from 'sharp'
import type { ImportPlan } from '@shared/import'
import { IpcChannel, type AppInfo, type FolderPurpose } from '@shared/ipc'
import { endExifTool, scanSource } from './import'

/**
 * Folders the user picked through a dialog this session. The renderer may only
 * name a folder that already went through {@link IpcChannel.PickFolder}, so a
 * compromised renderer cannot walk the filesystem by guessing paths.
 */
const approvedFolders = new Set<string>()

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

const DIALOG_TITLE: Record<FolderPurpose, string> = {
  source: 'Choose the card or folder to import from',
  library: 'Choose the library folder'
}

async function pickFolder(
  window: BrowserWindow | null,
  purpose: FolderPurpose
): Promise<string | null> {
  const options = {
    title: DIALOG_TITLE[purpose] ?? DIALOG_TITLE.source,
    properties: ['openDirectory' as const, 'createDirectory' as const]
  }

  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)

  const chosen = result.canceled ? undefined : result.filePaths[0]
  if (!chosen) return null

  approvedFolders.add(chosen)
  return chosen
}

function handleScanSource(sourceDir: unknown): Promise<ImportPlan> {
  if (typeof sourceDir !== 'string' || !approvedFolders.has(sourceDir)) {
    throw new Error('Folder was not chosen through the picker')
  }
  return scanSource(sourceDir)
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
  ipcMain.handle(IpcChannel.PickFolder, (event, purpose: FolderPurpose) =>
    pickFolder(BrowserWindow.fromWebContents(event.sender), purpose)
  )
  ipcMain.handle(IpcChannel.ScanSource, (_event, sourceDir: unknown) => handleScanSource(sourceDir))

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// exiftool runs as a long-lived child process; it outlives the app otherwise.
app.on('will-quit', () => {
  void endExifTool()
})
