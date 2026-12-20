export interface BrandGradient {
  base: string;
  top: string;
  middle: string;
  bottom: string;
  cssLinear: string;
  overlayTint: string;
  isLight: boolean;
}

function normalizeHex(hexColor: string): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return '#005AFF';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex).slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(a.r * (1 - w) + b.r * w);
  const g = Math.round(a.g * (1 - w) + b.g * w);
  const bl = Math.round(a.b * (1 - w) + b.b * w);
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

/**
 * Gera o gradiente vertical caracteristico para telas de detalhe de assinatura/cartao
 * e cartoes "Up next", transitando da cor da marca ate quase preto (#0B0B0C).
 */
export function buildBrandGradient(hexColor: string): BrandGradient {
  const base = normalizeHex(hexColor);
  const { r, g, b } = hexToRgb(base);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  const top = mixHex(base, '#0B0B0C', 0.12);
  const middle = mixHex(base, '#0B0B0C', 0.56);
  const bottom = '#0B0B0C';

  return {
    base,
    top,
    middle,
    bottom,
    cssLinear: `linear-gradient(180deg, ${top} 0%, ${middle} 52%, ${bottom} 100%)`,
    overlayTint: `rgba(${r}, ${g}, ${b}, 0.24)`,
    isLight: luminance > 0.68,
  };
}
