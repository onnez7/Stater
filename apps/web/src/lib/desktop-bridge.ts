export interface StaterDesktopBridge {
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

export function getStaterDesktop(): StaterDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { staterDesktop?: StaterDesktopBridge };
  return win.staterDesktop?.isDesktop ? win.staterDesktop : null;
}
