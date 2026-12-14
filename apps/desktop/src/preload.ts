import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('staterDesktop', {
  isDesktop: true,
  platform: process.platform,
  apiBaseUrl: process.env.STATER_API_URL || 'http://localhost:3001',
  openWindow: (routePath = '/reports', title = 'Stater') =>
    ipcRenderer.invoke('stater:open-window', { routePath, title }),
  updateTraySummary: (summary: { netWorthText: string; upcomingText?: string }) =>
    ipcRenderer.invoke('stater:tray-summary', summary),
  checkForUpdates: () => ipcRenderer.invoke('stater:check-updates'),
  offlineSaveSnapshot: (key: string, dataJson: string) =>
    ipcRenderer.invoke('stater:offline-save-snapshot', { key, dataJson }),
  offlineLoadSnapshot: (key: string) =>
    ipcRenderer.invoke('stater:offline-load-snapshot', { key }),
  setWatchFolder: (folderPath: string) =>
    ipcRenderer.invoke('stater:set-watch-folder', { folderPath }),
  windowMinimize: () => ipcRenderer.invoke('stater:window-minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('stater:window-toggle-maximize'),
  windowIsMaximized: () => ipcRenderer.invoke('stater:window-is-maximized'),
  windowClose: () => ipcRenderer.invoke('stater:window-close'),
  setThemeBackground: (backgroundColor: string) =>
    ipcRenderer.invoke('stater:set-theme-background', { backgroundColor }),
  onMaximizedChange: (cb: (maximized: boolean) => void) => {
    const handler = (_evt: unknown, maximized: unknown) => {
      cb(Boolean(maximized));
    };
    ipcRenderer.on('stater:window-maximized', handler);
    return () => ipcRenderer.removeListener('stater:window-maximized', handler);
  },
  onQuickAction: (cb: (action: string) => void) => {
    const handler = (_evt: unknown, action: unknown) => {
      if (typeof action === 'string') cb(action);
    };
    ipcRenderer.on('stater:quick-action', handler);
    return () => ipcRenderer.removeListener('stater:quick-action', handler);
  },
  onStatementFile: (
    cb: (payload: { filename: string; extension: string; content: string }) => void,
  ) => {
    const handler = (_evt: unknown, payload: unknown) => {
      if (payload && typeof payload === 'object') {
        cb(payload as { filename: string; extension: string; content: string });
      }
    };
    ipcRenderer.on('stater:statement-file', handler);
    return () => ipcRenderer.removeListener('stater:statement-file', handler);
  },
});
