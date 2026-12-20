export type ThemeId = 'dark' | 'light';
export type ThemeMode = 'dark' | 'light' | 'system';

export interface SemanticThemePalette {
  id: ThemeId;
  label: string;
  description: string;
  isLight: boolean;
  // Surfaces
  surfacePage: string;
  surfaceCard: string;
  surfaceElevated: string;
  surfaceSidebar: string;
  surfaceNav: string;
  surfaceInverse: string;
  surfaceScrim: string;
  surfaceHero: string;
  surfaceHeroSolid: string;
  surfaceBanner: string;
  // Actions (Azul #005AFF = acao | Lima #C8FF00 = sinal)
  actionPrimary: string;
  actionPrimaryHover: string;
  actionPrimarySoft: string;
  actionSignal: string;
  actionSignalHover: string;
  actionSecondary: string;
  accentSecondary: string;
  accentSoft: string;
  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  textOnSignal: string;
  textOnInverse: string;
  textAccent: string;
  textSignal: string;
  // Hero text
  heroTextPrimary: string;
  heroTextSecondary: string;
  heroTextMuted: string;
  // Nav text
  navTextActive: string;
  navTextInactive: string;
  // Borders & Status
  borderDefault: string;
  borderSubtle: string;
  borderFocus: string;
  borderGlassTop: string;
  borderGlassBottom: string;
  statusSuccess: string;
  statusWarning: string;
  statusError: string;
  statusInfo: string;
  // Charts & Effects
  chartPrimary: string;
  chartSecondary: string;
  chartComparison: string;
  chartGrid: string;
  glowAction: string;
  glowSignal: string;
  // Desktop TitleBar
  titleBarBg: string;
  titleBarText: string;
  // Legacy aliases (progressive compatibility)
  canvas: string;
  canvasElevated: string;
  canvasWarmGlow: string;
  surfaceGlass: string;
  surfaceGlassHover: string;
  surfaceGlassStrong: string;
  borderGlass: string;
  borderGlassStrong: string;
  accent: string;
  success: string;
  warning: string;
  danger: string;
}

export const THEME_PALETTES: Record<ThemeId, SemanticThemePalette> = {
  dark: {
    id: 'dark',
    label: 'Escuro',
    description: 'Preto profundo com acento azul Upside e sinal lima',
    isLight: false,
    surfacePage: '#0A0A0C',
    surfaceCard: '#1C1C1E',
    surfaceElevated: '#242426',
    surfaceSidebar: '#0F0F11',
    surfaceNav: 'rgba(28, 28, 30, 0.86)',
    surfaceInverse: '#F5F5F5',
    surfaceScrim: 'rgba(0, 0, 0, 0.60)',
    surfaceHero: 'linear-gradient(145deg, #161B2E 0%, #141418 58%, #0A0A0C 100%)',
    surfaceHeroSolid: '#1C1C1E',
    surfaceBanner: 'linear-gradient(120deg, rgba(0, 90, 255, 0.22) 0%, #1C1C1E 100%)',
    actionPrimary: '#005AFF',
    actionPrimaryHover: '#0048CC',
    actionPrimarySoft: 'rgba(0, 90, 255, 0.16)',
    actionSignal: '#C8FF00',
    actionSignalHover: '#B4E600',
    actionSecondary: '#242426',
    accentSecondary: '#C8FF00',
    accentSoft: 'rgba(0, 90, 255, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#9A9AA0',
    textMuted: '#6B6B70',
    textOnAccent: '#FFFFFF',
    textOnSignal: '#0A0A0C',
    textOnInverse: '#0A0A0C',
    textAccent: '#4D8DFF',
    textSignal: '#C8FF00',
    heroTextPrimary: '#FFFFFF',
    heroTextSecondary: '#9A9AA0',
    heroTextMuted: '#6B6B70',
    navTextActive: '#FFFFFF',
    navTextInactive: '#9A9AA0',
    borderDefault: 'rgba(255, 255, 255, 0.10)',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    borderFocus: '#4D8DFF',
    borderGlassTop: 'rgba(255, 255, 255, 0.22)',
    borderGlassBottom: 'rgba(255, 255, 255, 0.04)',
    statusSuccess: '#C8FF00',
    statusWarning: '#FFB020',
    statusError: '#FF5C7A',
    statusInfo: '#4D8DFF',
    chartPrimary: '#C8FF00',
    chartSecondary: '#3D82FF',
    chartComparison: 'rgba(255, 255, 255, 0.50)',
    chartGrid: 'rgba(255, 255, 255, 0.08)',
    glowAction: 'rgba(0, 90, 255, 0.45)',
    glowSignal: 'rgba(200, 255, 0, 0.35)',
    titleBarBg: '#0F0F11',
    titleBarText: '#FFFFFF',
    canvas: '#0A0A0C',
    canvasElevated: '#1C1C1E',
    canvasWarmGlow: 'rgba(0, 90, 255, 0.14)',
    surfaceGlass: '#1C1C1E',
    surfaceGlassHover: '#242426',
    surfaceGlassStrong: '#242426',
    borderGlass: 'rgba(255, 255, 255, 0.10)',
    borderGlassStrong: 'rgba(255, 255, 255, 0.18)',
    accent: '#005AFF',
    success: '#C8FF00',
    warning: '#FFB020',
    danger: '#FF5C7A',
  },
  light: {
    id: 'light',
    label: 'Claro',
    description: 'Superfícies claras de alto contraste AA com azul Upside',
    isLight: true,
    surfacePage: '#F5F5F7',
    surfaceCard: '#FFFFFF',
    surfaceElevated: '#EFEFF2',
    surfaceSidebar: '#FFFFFF',
    surfaceNav: 'rgba(255, 255, 255, 0.90)',
    surfaceInverse: '#0A0A0C',
    surfaceScrim: 'rgba(10, 10, 12, 0.45)',
    surfaceHero: 'linear-gradient(145deg, #FFFFFF 0%, #EEF4FF 100%)',
    surfaceHeroSolid: '#FFFFFF',
    surfaceBanner: 'linear-gradient(120deg, rgba(0, 90, 255, 0.10) 0%, #FFFFFF 100%)',
    actionPrimary: '#005AFF',
    actionPrimaryHover: '#0048CC',
    actionPrimarySoft: 'rgba(0, 90, 255, 0.10)',
    actionSignal: '#C8FF00',
    actionSignalHover: '#B4E600',
    actionSecondary: '#EFEFF2',
    accentSecondary: '#005AFF',
    accentSoft: 'rgba(0, 90, 255, 0.10)',
    textPrimary: '#0A0A0C',
    textSecondary: '#52525B',
    textMuted: '#71717A',
    textOnAccent: '#FFFFFF',
    textOnSignal: '#0A0A0C',
    textOnInverse: '#FFFFFF',
    textAccent: '#005AFF',
    textSignal: '#15803D', // AA-safe green on white; #C8FF00 is only used as filled pill with #0A0A0C text
    heroTextPrimary: '#0A0A0C',
    heroTextSecondary: '#52525B',
    heroTextMuted: '#71717A',
    navTextActive: '#005AFF',
    navTextInactive: '#52525B',
    borderDefault: 'rgba(10, 10, 12, 0.12)',
    borderSubtle: 'rgba(10, 10, 12, 0.06)',
    borderFocus: '#005AFF',
    borderGlassTop: 'rgba(255, 255, 255, 0.70)',
    borderGlassBottom: 'rgba(10, 10, 12, 0.08)',
    statusSuccess: '#15803D',
    statusWarning: '#B45309',
    statusError: '#D6264A',
    statusInfo: '#005AFF',
    chartPrimary: '#005AFF',
    chartSecondary: '#15803D',
    chartComparison: 'rgba(10, 10, 12, 0.40)',
    chartGrid: 'rgba(10, 10, 12, 0.08)',
    glowAction: 'rgba(0, 90, 255, 0.25)',
    glowSignal: 'rgba(200, 255, 0, 0.35)',
    titleBarBg: '#FFFFFF',
    titleBarText: '#0A0A0C',
    canvas: '#F5F5F7',
    canvasElevated: '#FFFFFF',
    canvasWarmGlow: 'rgba(0, 90, 255, 0.06)',
    surfaceGlass: '#FFFFFF',
    surfaceGlassHover: '#F5F5F7',
    surfaceGlassStrong: '#EFEFF2',
    borderGlass: 'rgba(10, 10, 12, 0.10)',
    borderGlassStrong: 'rgba(10, 10, 12, 0.16)',
    accent: '#005AFF',
    success: '#15803D',
    warning: '#B45309',
    danger: '#D6264A',
  },
};

export const THEME_LIST: SemanticThemePalette[] = [THEME_PALETTES.dark, THEME_PALETTES.light];
export const THEME_PRESETS = THEME_LIST;

export function normalizeThemeId(value?: string | null): ThemeId {
  if (!value) return 'dark';
  if (value === 'light' || value === 'light-blue') return 'light';
  return 'dark';
}

export function normalizeThemeMode(value?: string | null): ThemeMode {
  if (value === 'light' || value === 'light-blue') return 'light';
  if (value === 'system') return 'system';
  return 'dark';
}

export function getThemePalette(value?: string | null): SemanticThemePalette {
  return THEME_PALETTES[normalizeThemeId(value)];
}

export const tokens = {
  themes: THEME_PALETTES,
  dark: THEME_PALETTES.dark,
  light: THEME_PALETTES.light,
  radii: {
    xs: 8,
    sm: 12,
    md: 16,
    lg: 20,
    xl: 28,
    xxl: 32,
    card: 20,
    cardLg: 28,
    pill: 9999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  blur: {
    nav: 24,
    card: 24,
    modal: 32,
  },
  typography: {
    sansWeb:
      '"Open Runde", ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
} as const;

export const spaceAccentPresets = [
  { name: 'Azul Upside', hex: '#005AFF' },
  { name: 'Lima Sinal', hex: '#C8FF00' },
  { name: 'Violeta', hex: '#6A3DFF' },
  { name: 'Coral', hex: '#FF5C7A' },
  { name: 'Esmeralda', hex: '#22C55E' },
  { name: 'Âmbar', hex: '#FFB020' },
] as const;

export type ThemeTokens = SemanticThemePalette;
