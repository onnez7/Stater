import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
} from 'electron';
import { OfflineStore, watchStatementsFolder } from './offline-store';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let folderWatcher: { close: () => void } | null = null;
let offlineStore: OfflineStore | null = null;

function resolveWebEntry(): { mode: 'url'; target: string } | { mode: 'file'; target: string } {
  const devUrl = process.env.Upside_WEB_URL?.trim();
  if (devUrl) {
    return { mode: 'url', target: devUrl };
  }

  const candidates = [
    join(__dirname, '../web/index.html'),
    join(__dirname, '../../web/dist/index.html'),
  ];
  for (const cand of candidates) {
    if (existsSync(cand)) {
      return { mode: 'file', target: cand };
    }
  }

  return { mode: 'url', target: 'http://localhost:5173' };
}

function createUpsideWindow(routePath = '/', title = 'Upside · Finanças'): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title,
    backgroundColor: '#121212',
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const emitMaxState = () => {
    win.webContents.send('Upside:window-maximized', win.isMaximized());
  };
  win.on('maximize', emitMaxState);
  win.on('unmaximize', emitMaxState);
  win.on('enter-full-screen', emitMaxState);
  win.on('leave-full-screen', emitMaxState);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const entry = resolveWebEntry();
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (entry.mode === 'url') {
    const base = entry.target.replace(/\/$/, '');
    void win.loadURL(`${base}${cleanRoute === '/' ? '' : cleanRoute}`);
  } else {
    void win.loadFile(entry.target, cleanRoute === '/' ? undefined : { hash: cleanRoute });
  }

  return win;
}

function buildTrayMenu(netWorthText = 'Upside', upcomingText = 'Pronto') {
  return Menu.buildFromTemplate([
    { label: `Patrimônio: ${netWorthText}`, enabled: false },
    { label: upcomingText, enabled: false },
    { type: 'separator' },
    {
      label: 'Abrir Upside',
      click: () => {
        if (!mainWindow) {
          mainWindow = createUpsideWindow('/');
        } else {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Novo lançamento rápido (Ctrl+Shift+L)',
      click: () => {
        if (!mainWindow) mainWindow = createUpsideWindow('/transactions');
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('Upside:quick-action', 'new-transaction');
      },
    },
    {
      label: 'Nova janela · Relatórios',
      click: () => {
        createUpsideWindow('/reports', 'Upside · Relatórios');
      },
    },
    {
      label: 'Verificar atualizações',
      click: async () => {
        await checkUpdatesSafe();
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => app.quit(),
    },
  ]);
}

async function checkUpdatesSafe(): Promise<{ supported: boolean; message: string }> {
  if (!app.isPackaged) {
    return {
      supported: false,
      message: 'Auto-atualização ativa somente no instalador empacotado.',
    };
  }
  try {
    const mod = await import('electron-updater');
    mod.autoUpdater.autoDownload = true;
    await mod.autoUpdater.checkForUpdatesAndNotify();
    return { supported: true, message: 'Verificação de atualização concluída.' };
  } catch (err) {
    return {
      supported: false,
      message: err instanceof Error ? err.message : 'Falha ao verificar atualizações.',
    };
  }
}

function registerIpcHandlers() {
  ipcMain.handle('Upside:open-window', (_evt, payload: unknown) => {
    const opts = (payload ?? {}) as { routePath?: string; title?: string };
    createUpsideWindow(opts.routePath ?? '/reports', opts.title ?? 'Upside');
  });

  ipcMain.handle('Upside:tray-summary', (_evt, payload: unknown) => {
    const info = (payload ?? {}) as { netWorthText?: string; upcomingText?: string };
    if (tray) {
      tray.setToolTip(`Upside · ${info.netWorthText ?? ''}`);
      tray.setContextMenu(
        buildTrayMenu(info.netWorthText ?? 'Upside', info.upcomingText ?? 'Sincronizado'),
      );
    }
  });

  ipcMain.handle('Upside:check-updates', () => checkUpdatesSafe());

  ipcMain.handle('Upside:offline-save-snapshot', (_evt, payload: unknown) => {
    const p = payload as { key: string; dataJson: string };
    offlineStore?.saveSnapshot(p.key, p.dataJson);
  });

  ipcMain.handle('Upside:offline-load-snapshot', (_evt, payload: unknown) => {
    const p = payload as { key: string };
    return offlineStore?.loadSnapshot(p.key) ?? null;
  });

  ipcMain.handle('Upside:set-watch-folder', (_evt, payload: unknown) => {
    const p = payload as { folderPath: string };
    folderWatcher?.close();
    folderWatcher = watchStatementsFolder(p.folderPath, (event) => {
      mainWindow?.webContents.send('Upside:statement-file', event);
    });
    return { watching: p.folderPath };
  });

  ipcMain.handle('Upside:window-minimize', (evt) => {
    const win = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    win?.minimize();
  });

  ipcMain.handle('Upside:window-toggle-maximize', (evt) => {
    const win = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
      return false;
    }
    win.maximize();
    return true;
  });

  ipcMain.handle('Upside:window-is-maximized', (evt) => {
    const win = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    return win ? win.isMaximized() : false;
  });

  ipcMain.handle('Upside:window-close', (evt) => {
    const win = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    win?.close();
  });

  ipcMain.handle('Upside:set-theme-background', (evt, payload: unknown) => {
    const p = (payload ?? {}) as { backgroundColor?: string };
    const win = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    if (win && p.backgroundColor && /^#[0-9a-fA-F]{6}$/.test(p.backgroundColor)) {
      win.setBackgroundColor(p.backgroundColor);
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    offlineStore = new OfflineStore(join(app.getPath('userData'), 'Upside-offline.json'));
    registerIpcHandlers();

    mainWindow = createUpsideWindow('/');
    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    tray = new Tray(nativeImage.createEmpty());
    tray.setToolTip('Upside · Finanças');
    tray.setContextMenu(buildTrayMenu());
    tray.on('click', () => {
      if (!mainWindow) mainWindow = createUpsideWindow('/');
      mainWindow.show();
      mainWindow.focus();
    });

    globalShortcut.register('CommandOrControl+Shift+L', () => {
      if (!mainWindow) mainWindow = createUpsideWindow('/transactions');
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('Upside:quick-action', 'new-transaction');
    });

    void checkUpdatesSafe();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    folderWatcher?.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
