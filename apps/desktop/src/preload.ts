import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('UpsideDesktop', {
  isDesktop: true,
  platform: process.platform,
  apiBaseUrl: process.env.upside_api_url || 'http://localhost:3001',
  openWindow: (routePath = '/reports', title = 'Upside') =>
    ipcRenderer.invoke('Upside:open-window', { routePath, title }),
  updateTraySummary: (summary: { netWorthText: string; upcomingText?: string }) =>
    ipcRenderer.invoke('Upside:tray-summary', summary),
  checkForUpdates: () => ipcRenderer.invoke('Upside:check-updates'),
  offlineSaveSnapshot: (key: string, dataJson: string) =>
    ipcRenderer.invoke('Upside:offline-save-snapshot', { key, dataJson }),
  offlineLoadSnapshot: (key: string) =>
    ipcRenderer.invoke('Upside:offline-load-snapshot', { key }),
  setWatchFolder: (folderPath: string) =>
    ipcRenderer.invoke('Upside:set-watch-folder', { folderPath }),
  windowMinimize: () => ipcRenderer.invoke('Upside:window-minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('Upside:window-toggle-maximize'),
  windowIsMaximized: () => ipcRenderer.invoke('Upside:window-is-maximized'),
  windowClose: () => ipcRenderer.invoke('Upside:window-close'),
  setThemeBackground: (backgroundColor: string) =>
    ipcRenderer.invoke('Upside:set-theme-background', { backgroundColor }),
  onMaximizedChange: (cb: (maximized: boolean) => void) => {
    const handler = (_evt: unknown, maximized: unknown) => {
      cb(Boolean(maximized));
    };
    ipcRenderer.on('Upside:window-maximized', handler);
    return () => ipcRenderer.removeListener('Upside:window-maximized', handler);
  },
  onQuickAction: (cb: (action: string) => void) => {
    const handler = (_evt: unknown, action: unknown) => {
      if (typeof action === 'string') cb(action);
    };
    ipcRenderer.on('Upside:quick-action', handler);
    return () => ipcRenderer.removeListener('Upside:quick-action', handler);
  },
  onStatementFile: (
    cb: (payload: { filename: string; extension: string; content: string }) => void,
  ) => {
    const handler = (_evt: unknown, payload: unknown) => {
      if (payload && typeof payload === 'object') {
        cb(payload as { filename: string; extension: string; content: string });
      }
    };
    ipcRenderer.on('Upside:statement-file', handler);
    return () => ipcRenderer.removeListener('Upside:statement-file', handler);
  },
});
