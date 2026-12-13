import type { Currency, SpaceKind } from '@stater/validators';

export interface SpacePreset {
  name: string;
  kind: SpaceKind;
  baseCurrency: Currency;
  accentColor: string;
}

export const DEFAULT_SPACES_PRESETS: readonly SpacePreset[] = [
  {
    name: 'Pessoal',
    kind: 'personal',
    baseCurrency: 'BRL',
    accentColor: '#FF6A1A',
  },
  {
    name: 'Trabalho',
    kind: 'work',
    baseCurrency: 'BRL',
    accentColor: '#2B6BFF',
  },
  {
    name: 'Empresa',
    kind: 'business',
    baseCurrency: 'BRL',
    accentColor: '#19B86B',
  },
];

export function slugifySpaceName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return base.length >= 2 ? base : 'espaco';
}
