export type ThemeId = 'orange' | 'lime-neon' | 'lime-soft' | 'light-blue' | 'red';

export interface SemanticThemePalette {
  id: ThemeId;
  label: string;
  description: string;
  isLight: boolean;
  // Surfaces
  surfacePage: string;
  surfaceCard: string;
  surfaceElevated: string;
  surfaceNav: string;
  surfaceInverse: string;
  surfaceHero: string;
  surfaceHeroSolid: string;
  surfaceBanner: string;
  // Actions
  actionPrimary: string;
  actionPrimaryHover: string;
  actionSecondary: string;
  accentSecondary: string;
  accentSoft: string;
  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  textAccent: string;
  // Hero text (contrasting against surfaceHero)
  heroTextPrimary: string;
  heroTextSecondary: string;
  heroTextMuted: string;
  // Nav text (contrasting against surfaceNav)
  navTextActive: string;
  navTextInactive: string;
  // Borders & Status
  borderDefault: string;
  borderSubtle: string;
  statusSuccess: string;
  statusWarning: string;
  statusError: string;
  // Desktop TitleBar
  titleBarBg: string;
  titleBarText: string;
  // Legacy aliases (for progressive compatibility)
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
  orange: {
    id: 'orange',
    label: 'Laranja (Padrão)',
    description: 'Dark sofisticado com acento laranja fintech',
    isLight: false,
    surfacePage: '#121212',
    surfaceCard: '#1C1C1C',
    surfaceElevated: '#2A2A2A',
    surfaceNav: 'rgba(30, 30, 30, 0.85)',
    surfaceInverse: '#FFFFFF',
    surfaceHero: 'linear-gradient(145deg, #242424 0%, #171717 100%)',
    surfaceHeroSolid: '#1F1F1F',
    surfaceBanner: 'linear-gradient(120deg, #2E1B11 0%, #1C1C1C 100%)',
    actionPrimary: '#F26B21',
    actionPrimaryHover: '#D95A14',
    actionSecondary: '#2A2A2A',
    accentSecondary: '#F26B21',
    accentSoft: 'rgba(242, 107, 33, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#A6A6A6',
    textMuted: '#6B6B6B',
    textOnAccent: '#FFFFFF',
    textAccent: '#F26B21',
    heroTextPrimary: '#FFFFFF',
    heroTextSecondary: '#A6A6A6',
    heroTextMuted: '#6B6B6B',
    navTextActive: '#FFFFFF',
    navTextInactive: '#8C8C8C',
    borderDefault: 'rgba(255, 255, 255, 0.10)',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    statusSuccess: '#2BD97C',
    statusWarning: '#F5B841',
    statusError: '#EF4444',
    titleBarBg: '#121212',
    titleBarText: '#FFFFFF',
    canvas: '#121212',
    canvasElevated: '#1C1C1C',
    canvasWarmGlow: 'rgba(242, 107, 33, 0.12)',
    surfaceGlass: '#1C1C1C',
    surfaceGlassHover: '#242424',
    surfaceGlassStrong: '#2A2A2A',
    borderGlass: 'rgba(255, 255, 255, 0.10)',
    borderGlassStrong: 'rgba(255, 255, 255, 0.16)',
    accent: '#F26B21',
    success: '#2BD97C',
    warning: '#F5B841',
    danger: '#EF4444',
  },
  'lime-neon': {
    id: 'lime-neon',
    label: 'Lime Neon',
    description: 'Dark azulado de alto contraste com verde neon',
    isLight: false,
    surfacePage: '#0B0E14',
    surfaceCard: '#1B1E24',
    surfaceElevated: '#262A31',
    surfaceNav: 'rgba(11, 14, 20, 0.90)',
    surfaceInverse: '#FFFFFF',
    surfaceHero: 'linear-gradient(135deg, #8ED03A 0%, #D3F23B 100%)',
    surfaceHeroSolid: '#B8E63A',
    surfaceBanner: 'linear-gradient(120deg, #1E2816 0%, #1B1E24 100%)',
    actionPrimary: '#C6F31B',
    actionPrimaryHover: '#B0DB0E',
    actionSecondary: '#262A31',
    accentSecondary: '#8ED03A',
    accentSoft: 'rgba(198, 243, 27, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#A0A4AD',
    textMuted: '#6B7079',
    textOnAccent: '#0B1200',
    textAccent: '#C6F31B',
    heroTextPrimary: '#0B1200',
    heroTextSecondary: 'rgba(11, 18, 0, 0.72)',
    heroTextMuted: 'rgba(11, 18, 0, 0.52)',
    navTextActive: '#C6F31B',
    navTextInactive: '#8A8F99',
    borderDefault: 'rgba(255, 255, 255, 0.08)',
    borderSubtle: 'rgba(255, 255, 255, 0.05)',
    statusSuccess: '#C6F31B',
    statusWarning: '#F5B841',
    statusError: '#FF4D8D',
    titleBarBg: '#0B0E14',
    titleBarText: '#FFFFFF',
    canvas: '#0B0E14',
    canvasElevated: '#1B1E24',
    canvasWarmGlow: 'rgba(198, 243, 27, 0.10)',
    surfaceGlass: '#1B1E24',
    surfaceGlassHover: '#22262E',
    surfaceGlassStrong: '#262A31',
    borderGlass: 'rgba(255, 255, 255, 0.08)',
    borderGlassStrong: 'rgba(255, 255, 255, 0.15)',
    accent: '#C6F31B',
    success: '#C6F31B',
    warning: '#F5B841',
    danger: '#FF4D8D',
  },
  'lime-soft': {
    id: 'lime-soft',
    label: 'Lime Suave',
    description: 'Preto profundo com hero lima suave e lavanda',
    isLight: false,
    surfacePage: '#0B0B0B',
    surfaceCard: '#1A1A1A',
    surfaceElevated: '#262626',
    surfaceNav: '#FFFFFF',
    surfaceInverse: '#FFFFFF',
    surfaceHero: '#B4EE5A',
    surfaceHeroSolid: '#B4EE5A',
    surfaceBanner: 'linear-gradient(120deg, #B9B3F7 0%, #A79EF0 100%)',
    actionPrimary: '#B4EE5A',
    actionPrimaryHover: '#9DD84A',
    actionSecondary: '#1F1F1F',
    accentSecondary: '#B8B1F6',
    accentSoft: 'rgba(180, 238, 90, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#A6A6A6',
    textMuted: '#6E6E6E',
    textOnAccent: '#0F1A08',
    textAccent: '#B4EE5A',
    heroTextPrimary: '#0F1A08',
    heroTextSecondary: 'rgba(15, 26, 8, 0.72)',
    heroTextMuted: 'rgba(15, 26, 8, 0.50)',
    navTextActive: '#0B0B0B',
    navTextInactive: '#6E6E6E',
    borderDefault: 'rgba(255, 255, 255, 0.10)',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    statusSuccess: '#2FAE55',
    statusWarning: '#F5B841',
    statusError: '#F2665E',
    titleBarBg: '#0B0B0B',
    titleBarText: '#FFFFFF',
    canvas: '#0B0B0B',
    canvasElevated: '#1A1A1A',
    canvasWarmGlow: 'rgba(180, 238, 90, 0.09)',
    surfaceGlass: '#1A1A1A',
    surfaceGlassHover: '#222222',
    surfaceGlassStrong: '#262626',
    borderGlass: 'rgba(255, 255, 255, 0.10)',
    borderGlassStrong: 'rgba(255, 255, 255, 0.16)',
    accent: '#B4EE5A',
    success: '#2FAE55',
    warning: '#F5B841',
    danger: '#F2665E',
  },
  'light-blue': {
    id: 'light-blue',
    label: 'Claro Azul',
    description: 'Interface clara e limpa com acento azul',
    isLight: true,
    surfacePage: '#F2F2F2',
    surfaceCard: '#FFFFFF',
    surfaceElevated: '#F7F7F7',
    surfaceNav: '#1A1A1A',
    surfaceInverse: '#1A1A1A',
    surfaceHero: '#2B2B2B',
    surfaceHeroSolid: '#2B2B2B',
    surfaceBanner: 'linear-gradient(120deg, #EBF3FE 0%, #FFFFFF 100%)',
    actionPrimary: '#2F7BE0',
    actionPrimaryHover: '#2568C4',
    actionSecondary: '#EFEFEF',
    accentSecondary: '#2468D0',
    accentSoft: 'rgba(47, 123, 224, 0.12)',
    textPrimary: '#111111',
    textSecondary: '#6F6F6F',
    textMuted: '#A3A3A3',
    textOnAccent: '#FFFFFF',
    textAccent: '#2468D0',
    heroTextPrimary: '#FFFFFF',
    heroTextSecondary: 'rgba(255, 255, 255, 0.72)',
    heroTextMuted: 'rgba(255, 255, 255, 0.50)',
    navTextActive: '#FFFFFF',
    navTextInactive: '#A3A3A3',
    borderDefault: '#E8E8E8',
    borderSubtle: '#F0F0F0',
    statusSuccess: '#17A35B',
    statusWarning: '#D18B15',
    statusError: '#E5393B',
    titleBarBg: '#F2F2F2',
    titleBarText: '#111111',
    canvas: '#F2F2F2',
    canvasElevated: '#FFFFFF',
    canvasWarmGlow: 'rgba(47, 123, 224, 0.08)',
    surfaceGlass: '#FFFFFF',
    surfaceGlassHover: '#F7F7F7',
    surfaceGlassStrong: '#EFEFEF',
    borderGlass: '#E8E8E8',
    borderGlassStrong: '#D4D4D8',
    accent: '#2F7BE0',
    success: '#17A35B',
    warning: '#D18B15',
    danger: '#E5393B',
  },
  red: {
    id: 'red',
    label: 'Vermelho Rubi',
    description: 'OLED puro com brilho vinho e acento vermelho',
    isLight: false,
    surfacePage: '#050505',
    surfaceCard: '#141414',
    surfaceElevated: '#262626',
    surfaceNav: 'rgba(28, 28, 28, 0.88)',
    surfaceInverse: '#FFFFFF',
    surfaceHero: 'linear-gradient(180deg, #4A0D15 0%, #1A0508 45%, #100809 100%)',
    surfaceHeroSolid: '#2B090E',
    surfaceBanner: 'linear-gradient(120deg, #5A1520 0%, #2A1015 60%, #1A0E10 100%)',
    actionPrimary: '#F0334D',
    actionPrimaryHover: '#D82A42',
    actionSecondary: '#2A2A2A',
    accentSecondary: '#F06070',
    accentSoft: 'rgba(240, 51, 77, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#9A9A9A',
    textMuted: '#5E5E5E',
    textOnAccent: '#FFFFFF',
    textAccent: '#F06070',
    heroTextPrimary: '#FFFFFF',
    heroTextSecondary: 'rgba(255, 255, 255, 0.72)',
    heroTextMuted: 'rgba(255, 255, 255, 0.48)',
    navTextActive: '#FFFFFF',
    navTextInactive: '#8A8A8A',
    borderDefault: 'rgba(255, 255, 255, 0.10)',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    statusSuccess: '#2ED47A',
    statusWarning: '#F5B841',
    statusError: '#FF7A59',
    titleBarBg: '#050505',
    titleBarText: '#FFFFFF',
    canvas: '#050505',
    canvasElevated: '#141414',
    canvasWarmGlow: 'rgba(240, 51, 77, 0.14)',
    surfaceGlass: '#141414',
    surfaceGlassHover: '#1D1D1D',
    surfaceGlassStrong: '#262626',
    borderGlass: 'rgba(255, 255, 255, 0.10)',
    borderGlassStrong: 'rgba(255, 255, 255, 0.16)',
    accent: '#F0334D',
    success: '#2ED47A',
    warning: '#F5B841',
    danger: '#FF7A59',
  },
};

export const THEME_PRESETS: SemanticThemePalette[] = [
  THEME_PALETTES.orange,
  THEME_PALETTES['lime-neon'],
  THEME_PALETTES['lime-soft'],
  THEME_PALETTES['light-blue'],
  THEME_PALETTES.red,
];

export function normalizeThemeId(value?: string | null): ThemeId {
  if (!value) return 'orange';
  if (
    value === 'orange' ||
    value === 'lime-neon' ||
    value === 'lime-soft' ||
    value === 'light-blue' ||
    value === 'red'
  ) {
    return value;
  }
  if (value === 'light') return 'light-blue';
  return 'orange';
}

export function getThemePalette(value?: string | null): SemanticThemePalette {
  return THEME_PALETTES[normalizeThemeId(value)];
}

export const tokens = {
  themes: THEME_PALETTES,
  dark: THEME_PALETTES.orange,
  light: THEME_PALETTES['light-blue'],
  radii: {
    xs: 8,
    sm: 12,
    md: 16,
    card: 20,
    cardLg: 24,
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
    nav: 20,
    card: 24,
    modal: 32,
  },
  typography: {
    sansWeb: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
} as const;

export const spaceAccentPresets = [
  { name: 'Laranja Stater', hex: '#F26B21' },
  { name: 'Azul Oceano', hex: '#2F7BE0' },
  { name: 'Lima Neon', hex: '#C6F31B' },
  { name: 'Esmeralda', hex: '#2ED47A' },
  { name: 'Rubi', hex: '#F0334D' },
  { name: 'Lavanda', hex: '#B8B1F6' },
] as const;

export type ThemeTokens = SemanticThemePalette;
