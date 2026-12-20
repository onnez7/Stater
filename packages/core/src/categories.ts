import type { CategoryKind } from '@upside/validators';

export interface DefaultCategorySeed {
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
}

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Alimentação', kind: 'expense', icon: 'utensils', color: '#FF6A1A' },
  { name: 'Moradia', kind: 'expense', icon: 'home', color: '#2B6BFF' },
  { name: 'Transporte', kind: 'expense', icon: 'car', color: '#F5B841' },
  { name: 'Assinaturas', kind: 'expense', icon: 'repeat', color: '#9E1432' },
  { name: 'Saúde', kind: 'expense', icon: 'heart-pulse', color: '#19B86B' },
  { name: 'Lazer', kind: 'expense', icon: 'sparkles', color: '#7A4BFF' },
  { name: 'Compras', kind: 'expense', icon: 'shopping-bag', color: '#E85D75' },
  { name: 'Educação', kind: 'expense', icon: 'graduation-cap', color: '#2BA3B8' },
  { name: 'Impostos e Taxas', kind: 'expense', icon: 'landmark', color: '#8B8F9A' },
  { name: 'Outros', kind: 'expense', icon: 'tag', color: '#6D7078' },
  { name: 'Salário', kind: 'income', icon: 'wallet', color: '#2BD97C' },
  { name: 'Pró-labore', kind: 'income', icon: 'briefcase', color: '#19B86B' },
  { name: 'Freelance', kind: 'income', icon: 'laptop', color: '#2B6BFF' },
  { name: 'Rendimentos', kind: 'income', icon: 'trending-up', color: '#F5B841' },
  { name: 'Outras receitas', kind: 'income', icon: 'plus-circle', color: '#5AE89C' },
  { name: 'Transferência', kind: 'transfer', icon: 'arrow-left-right', color: '#A9ABB3' },
];
