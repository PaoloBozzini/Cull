import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import Database from 'better-sqlite3'
import sharp from 'sharp'
import { exiftool } from 'exiftool-vendored'
import type { Editor } from '@shared/editors'
import type { ExportSummary } from '@shared/export'
import type { ImportPlan, ImportRequest, ImportSummary } from '@shared/import'
import type { RejectsSummary } from '@shared/rejects'
import { IpcChannel, type AppInfo, type FolderPurpose } from '@shared/ipc'
import { addEditor, launch, readEditors } from './editors'
import {
  endExifTool,
  executeImport,
  registerDays,
  scanSource,
  type ProgressListener
} from './import'
import { openLibrary } from './library'
import { createMetadataQueue } from './metadata'
import { registerCullProtocol, registerCullScheme } from './protocol'
import * as session from './session'

// Must happen before the app is ready, or the scheme is not privileged and
// the renderer cannot load images over it.
registerCullScheme()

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

function requireApprovedFolder(value: unknown): string {
  if (typeof value !== 'string' || !approvedFolders.has(value)) {
    throw new Error('Folder was not chosen through the picker')
  }
  return value
}

function handleScanSource(sourceDir: unknown): Promise<ImportPlan> {
  return scanSource(requireApprovedFolder(sourceDir))
}

/**
 * Move is the only destructive thing import can do, so the confirmation lives
 * in the main process. A renderer cannot skip it by not asking.
 */
async function confirmMove(
  window: BrowserWindow | null,
  fileCount: number,
  sourceDir: string
): Promise<boolean> {
  const options = {
    type: 'warning' as const,
    buttons: ['Cancel', 'Move files'],
    defaultId: 0,
    cancelId: 0,
    message: `Move ${fileCount} file${fileCount === 1 ? '' : 's'} off the card?`,
    detail: `They will be removed from ${sourceDir} once copied into the library. Nothing already in the library will be overwritten.`
  }

  const { response } = window
    ? await dialog.showMessageBox(window, options)
    : await dialog.showMessageBox(options)

  return response === 1
}

async function handleRunImport(
  window: BrowserWindow | null,
  onProgress: ProgressListener,
  request: unknown
): Promise<ImportSummary | null> {
  const { sourceDir, libraryRoot, mode } = (request ?? {}) as Partial<ImportRequest>
  const source = requireApprovedFolder(sourceDir)
  const library = requireApprovedFolder(libraryRoot)

  if (mode !== 'copy' && mode !== 'move') throw new Error(`Unknown import mode: ${String(mode)}`)

  const plan = await scanSource(source)
  if (mode === 'move' && !(await confirmMove(window, plan.items.length, source))) return null

  const transfer = await executeImport(plan, library, mode, onProgress)

  // Second pass, over the library rather than the card: pair each JPG with its
  // RAW, generate the proxies, and record everything.
  const handle = openLibrary(library)
  let registration
  try {
    registration = await registerDays(handle, transfer.days)
  } finally {
    handle.close()
  }

  return {
    ...transfer,
    registered: registration.registered,
    lowresCreated: registration.lowresCreated,
    unpaired: registration.unpaired,
    failures: [...transfer.failures, ...registration.failures]
  }
}

/**
 * Moving picks out of the library is destructive, so its confirmation is a
 * native dialog raised here rather than in the renderer.
 */
async function handleRunExport(
  window: BrowserWindow | null,
  mode: unknown
): Promise<ExportSummary | null> {
  if (mode !== 'copy' && mode !== 'move') throw new Error(`Unknown export mode: ${String(mode)}`)

  if (mode === 'move') {
    const plan = session.planExport()
    const options = {
      type: 'warning' as const,
      buttons: ['Cancel', 'Move files'],
      defaultId: 0,
      cancelId: 0,
      message: `Move ${plan.counts.jpg} picked photo${plan.counts.jpg === 1 ? '' : 's'} into Selected?`,
      detail:
        'They will be removed from their day folders. Nothing already in Selected will be overwritten.'
    }
    const { response } = window
      ? await dialog.showMessageBox(window, options)
      : await dialog.showMessageBox(options)
    if (response !== 1) return null
  }

  return session.runExport(mode)
}

/**
 * Trashing the rejects is the one action that takes files out of the library,
 * so — like a move import and a move export — the confirmation is a native
 * dialog raised here. A renderer cannot reach the files without passing it.
 */
async function handleDeleteRejects(window: BrowserWindow | null): Promise<RejectsSummary | null> {
  const count = session.countRejects()
  if (count === 0) return null

  const options = {
    type: 'warning' as const,
    buttons: ['Cancel', 'Move to Trash'],
    defaultId: 0,
    cancelId: 0,
    message: `Move ${count} rejected photo${count === 1 ? '' : 's'} to the Trash?`,
    detail:
      'Their JPGs and RAWs go to the system Trash, where they can be restored from. Their flags stay in the library.'
  }

  const { response } = window
    ? await dialog.showMessageBox(window, options)
    : await dialog.showMessageBox(options)
  if (response !== 1) return null

  return session.deleteRejects((path) => shell.trashItem(path))
}

function editorsStorePath(): string {
  return join(app.getPath('userData'), 'editors.json')
}

/** macOS app bundles and Windows executables; anything goes on Linux. */
const EDITOR_FILTERS: Record<string, Electron.FileFilter[]> = {
  darwin: [{ name: 'Applications', extensions: ['app'] }],
  win32: [{ name: 'Programs', extensions: ['exe'] }]
}

async function pickEditor(window: BrowserWindow | null): Promise<Editor[] | null> {
  const options = {
    title: 'Choose an app to open photos with',
    properties: ['openFile' as const],
    filters: EDITOR_FILTERS[process.platform] ?? [],
    // Only macOS has one place apps reliably live.
    ...(process.platform === 'darwin' ? { defaultPath: '/Applications' } : {})
  }

  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)

  const chosen = result.canceled ? undefined : result.filePaths[0]
  if (!chosen) return null

  return addEditor(editorsStorePath(), chosen)
}

async function handleOpenWith(photoId: unknown, editorPath: unknown): Promise<void> {
  const file = session.pathForEditing(photoId)

  if (editorPath === null) {
    const failure = await shell.openPath(file)
    if (failure) throw new Error(failure)
    return
  }

  // Only an app that went through the picker can be launched, so the renderer
  // cannot name an arbitrary binary — the same rule the folder picker follows.
  const editor = readEditors(editorsStorePath()).find((entry) => entry.path === editorPath)
  if (!editor) throw new Error('App was not added through the picker')
  await launch(editor.path, file)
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

  registerCullProtocol(session.libraryRoot)

  // Tags, ratings and colour labels reach the files through here rather than
  // on the keypress, so culling never waits on exiftool rewriting a JPG.
  session.useMetadataQueue(
    createMetadataQueue({
      library: session.libraryHandle,
      tool: exiftool,
      onError: (failure) => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.webContents.send(IpcChannel.MetadataError, failure)
        }
      }
    })
  )

  ipcMain.handle(IpcChannel.AppInfo, () => collectAppInfo())
  ipcMain.handle(IpcChannel.OpenLibrary, (_event, root: unknown) =>
    session.open(requireApprovedFolder(root))
  )
  ipcMain.handle(IpcChannel.CloseLibrary, () => session.close())
  ipcMain.handle(IpcChannel.ListDays, () => session.listDays())
  ipcMain.handle(IpcChannel.ListPhotos, (_event, day: unknown, filter: unknown) =>
    session.listPhotos(day, filter)
  )
  ipcMain.handle(IpcChannel.SetFlags, (_event, photoId: unknown, patch: unknown) =>
    session.setFlags(photoId, patch)
  )
  ipcMain.handle(IpcChannel.AddTag, (_event, photoId: unknown, tag: unknown) =>
    session.addTag(photoId, tag)
  )
  ipcMain.handle(IpcChannel.RemoveTag, (_event, photoId: unknown, tag: unknown) =>
    session.removeTag(photoId, tag)
  )
  ipcMain.handle(IpcChannel.ListTags, () => session.listTags())
  ipcMain.handle(IpcChannel.RescanLibrary, () => session.rescan())
  ipcMain.handle(IpcChannel.DeleteRejects, (event) =>
    handleDeleteRejects(BrowserWindow.fromWebContents(event.sender))
  )
  ipcMain.handle(IpcChannel.Histogram, (_event, photoId: unknown) => session.histogram(photoId))
  ipcMain.handle(IpcChannel.FullExif, (_event, photoId: unknown) => session.fullExif(photoId))
  ipcMain.handle(IpcChannel.PlanExport, () => session.planExport())
  ipcMain.handle(IpcChannel.RunExport, (event, mode: unknown) =>
    handleRunExport(BrowserWindow.fromWebContents(event.sender), mode)
  )
  ipcMain.handle(IpcChannel.ListEditors, () => readEditors(editorsStorePath()))
  ipcMain.handle(IpcChannel.AddEditor, (event) =>
    pickEditor(BrowserWindow.fromWebContents(event.sender))
  )
  ipcMain.handle(IpcChannel.OpenWith, (_event, photoId: unknown, editorPath: unknown) =>
    handleOpenWith(photoId, editorPath)
  )
  ipcMain.handle(IpcChannel.PickFolder, (event, purpose: FolderPurpose) =>
    pickFolder(BrowserWindow.fromWebContents(event.sender), purpose)
  )
  ipcMain.handle(IpcChannel.ScanSource, (_event, sourceDir: unknown) => handleScanSource(sourceDir))
  ipcMain.handle(IpcChannel.RunImport, (event, request: unknown) =>
    handleRunImport(
      BrowserWindow.fromWebContents(event.sender),
      (progress) => event.sender.send(IpcChannel.ImportProgress, progress),
      request
    )
  )

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Quitting is held open until the pending metadata writes have landed —
 * otherwise a tag typed a moment before Cmd-Q would be in the database but
 * never in the file, which is exactly the divergence tags exist to avoid.
 *
 * exiftool runs as a long-lived child process; it outlives the app otherwise.
 */
let quitting = false

app.on('will-quit', (event) => {
  if (quitting) return

  event.preventDefault()
  quitting = true
  void session
    .close()
    .catch(() => undefined)
    .then(endExifTool)
    .catch(() => undefined)
    .finally(() => app.quit())
})
