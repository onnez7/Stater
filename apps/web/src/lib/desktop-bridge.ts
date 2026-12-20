export interface UpsideDesktopBridge {
  isDesktop: boolean;
  platform: string;
  apiBaseUrl?: string;
  openWindow: (routePath?: string, title?: string) => Promise<void>;
  updateTraySummary: (summary: { netWorthText: string; upcomingText?: string }) => Promise<void>;
  checkForUpdates: () => Promise<{ supported: boolean; message: string }>;
  offlineSaveSnapshot: (key: string, dataJson: string) => Promise<void>;
  offlineLoadSnapshot: (key: string) => Promise<string | null>;
  windowMinimize?: () => Promise<void>;
  windowToggleMaximize?: () => Promise<boolean>;
  windowIsMaximized?: () => Promise<boolean>;
  windowClose?: () => Promise<void>;
  setThemeBackground?: (backgroundColor: string) => Promise<void>;
  onMaximizedChange?: (cb: (maximized: boolean) => void) => () => void;
}

export function getUpsideDesktop(): UpsideDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { UpsideDesktop?: UpsideDesktopBridge };
  return win.UpsideDesktop?.isDesktop ? win.UpsideDesktop : null;
}
