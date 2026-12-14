declare module 'electron' {
  export interface BrowserWindowConstructorOptions {
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    title?: string;
    backgroundColor?: string;
    frame?: boolean;
    titleBarStyle?: 'default' | 'hidden' | 'hiddenInset' | 'customButtonsOnHover';
    autoHideMenuBar?: boolean;
    show?: boolean;
    webPreferences?: {
      preload?: string;
      contextIsolation?: boolean;
      nodeIntegration?: boolean;
      sandbox?: boolean;
    };
  }

  export class BrowserWindow {
    constructor(options?: BrowserWindowConstructorOptions);
    static getAllWindows(): BrowserWindow[];
    static fromWebContents(webContents: unknown): BrowserWindow | null;
    loadURL(url: string): Promise<void>;
    loadFile(filePath: string, options?: { hash?: string; search?: string }): Promise<void>;
    show(): void;
    focus(): void;
    minimize(): void;
    maximize(): void;
    unmaximize(): void;
    isMaximized(): boolean;
    close(): void;
    setBackgroundColor(backgroundColor: string): void;
    isMinimized(): boolean;
    restore(): void;
    on(event: string, listener: (...args: unknown[]) => void): this;
    readonly webContents: {
      send(channel: string, ...args: unknown[]): void;
      on(event: string, listener: (...args: unknown[]) => void): void;
      setWindowOpenHandler(
        handler: (details: { url: string }) => { action: 'allow' | 'deny' },
      ): void;
    };
  }

  export class Tray {
    constructor(image: unknown);
    setToolTip(toolTip: string): void;
    setContextMenu(menu: unknown): void;
    on(event: string, listener: () => void): this;
  }

  export const Menu: {
    buildFromTemplate(template: Array<Record<string, unknown>>): unknown;
  };

  export const nativeImage: {
    createEmpty(): unknown;
    createFromDataURL(dataUrl: string): unknown;
  };

  export const app: {
    isPackaged: boolean;
    whenReady(): Promise<void>;
    getPath(name: 'userData' | 'home' | 'documents'): string;
    quit(): void;
    on(event: string, listener: (...args: unknown[]) => void): void;
    requestSingleInstanceLock(): boolean;
  };

  export interface IpcMainInvokeEvent {
    sender: unknown;
  }

  export const ipcMain: {
    handle(
      channel: string,
      listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
    ): void;
  };

  export const ipcRenderer: {
    invoke(channel: string, ...args: unknown[]): Promise<unknown>;
    on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
    removeListener(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
  };

  export const contextBridge: {
    exposeInMainWorld(apiKey: string, api: unknown): void;
  };

  export const globalShortcut: {
    register(accelerator: string, callback: () => void): boolean;
    unregisterAll(): void;
  };

  export const shell: {
    openExternal(url: string): Promise<void>;
  };
}

declare module 'electron-updater' {
  export const autoUpdater: {
    autoDownload: boolean;
    checkForUpdatesAndNotify(): Promise<unknown>;
    on(event: string, listener: (...args: unknown[]) => void): void;
  };
}
