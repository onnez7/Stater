export interface FinancialInstitutionCatalogItem {
  slug: string;
  name: string;
  aliases: string[];
  domain: string;
  primaryColor: string;
  logoUrl: string;
  isBrokerage: boolean;
}

export function getInstitutionLogoUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

function makeBank(
  slug: string,
  name: string,
  domain: string,
  primaryColor: string,
  aliases: string[],
  isBrokerage = false,
): FinancialInstitutionCatalogItem {
  return {
    slug,
    name,
    domain,
    primaryColor,
    logoUrl: getInstitutionLogoUrl(domain),
    aliases: [name.toLowerCase(), slug.toLowerCase(), ...aliases.map((a) => a.toLowerCase())],
    isBrokerage,
  };
}

export const FINANCIAL_INSTITUTIONS: FinancialInstitutionCatalogItem[] = [
  makeBank('inter', 'Banco Inter', 'inter.co', '#FF7A00', ['banco inter', 'intermedium', 'inter invest']),
  makeBank('btg', 'BTG Pactual', 'btgpactual.com', '#001E62', ['btg', 'btg banking', 'btg investimentos', 'btg pactual digital']),
  makeBank('c6', 'C6 Bank', 'c6bank.com.br', '#242424', ['c6', 'c6 bank', 'c6 invest', 'c6 standard']),
  makeBank('nubank', 'Nubank', 'nubank.com.br', '#820AD1', ['nuconta', 'nu pagamentos', 'nu ', 'roxinho']),
  makeBank('itau', 'Itaú', 'itau.com.br', '#EC7000', ['itau', 'itaú', 'iti', 'itau unibanco', 'ion itau']),
  makeBank('bradesco', 'Bradesco', 'banco.bradesco', '#CC092F', ['bradesco', 'bradescard']),
  makeBank('santander', 'Santander', 'santander.com.br', '#EC0000', ['santander', 'way santander']),
  makeBank('bb', 'Banco do Brasil', 'bb.com.br', '#F8D117', ['banco do brasil', 'bb ', 'ourocard']),
  makeBank('caixa', 'Caixa', 'caixa.gov.br', '#005CA9', ['caixa', 'cef', 'caixa economica', 'caixa econômica']),
  makeBank('mercadopago', 'Mercado Pago', 'mercadopago.com.br', '#009EE3', ['mercado pago', 'mercadopago']),
  makeBank('picpay', 'PicPay', 'picpay.com', '#21C25E', ['picpay']),
  makeBank('pagbank', 'PagBank', 'pagbank.com.br', '#00A868', ['pagbank', 'pagseguro']),
  makeBank('neon', 'Neon', 'neon.com.br', '#00AEEF', ['neon', 'banco neon']),
  makeBank('next', 'Next', 'next.me', '#00C853', ['next', 'banco next']),
  makeBank('sicredi', 'Sicredi', 'sicredi.com.br', '#32A041', ['sicredi']),
  makeBank('sicoob', 'Sicoob', 'sicoob.com.br', '#003641', ['sicoob']),
  makeBank('safra', 'Banco Safra', 'safra.com.br', '#1C2B4B', ['safra', 'banco safra']),
  makeBank('original', 'Banco Original', 'original.com.br', '#00A859', ['original', 'banco original']),
  makeBank('banrisul', 'Banrisul', 'banrisul.com.br', '#0055A4', ['banrisul']),
  makeBank('cora', 'Cora', 'cora.com.br', '#FE3E6D', ['cora', 'banco cora']),
  makeBank('stone', 'Stone', 'stone.com.br', '#00A868', ['stone', 'conta stone']),
  makeBank('asaas', 'Asaas', 'asaas.com', '#0030B9', ['asaas']),
  makeBank('bs2', 'Banco BS2', 'bancobs2.com.br', '#0047BB', ['bs2', 'banco bs2']),
  makeBank('wise', 'Wise', 'wise.com', '#9FE870', ['wise', 'transferwise']),
  makeBank('nomad', 'Nomad', 'nomadglobal.com', '#FFBE00', ['nomad', 'nomad global']),
  makeBank('revolut', 'Revolut', 'revolut.com', '#191C1F', ['revolut']),
  // Corretoras / Brokerages
  makeBank('avenue', 'Avenue', 'avenue.us', '#0066FF', ['avenue', 'avenue securities', 'avenue banking'], true),
  makeBank('xp', 'XP Investimentos', 'xpi.com.br', '#1E1E24', ['xp', 'xp investimentos', 'banco xp', 'rico'], true),
  makeBank('rico', 'Rico', 'rico.com.vc', '#FF5500', ['rico', 'rico investimentos'], true),
  makeBank('clear', 'Clear Corretora', 'corretora.clear.com.br', '#00A1E0', ['clear', 'clear corretora'], true),
  makeBank('nuinvest', 'NuInvest', 'nuinvest.com.br', '#820AD1', ['nuinvest', 'easynvest'], true),
  makeBank('agora', 'Ágora Investimentos', 'agorainvestimentos.com.br', '#00825A', ['agora', 'ágora'], true),
  makeBank('toro', 'Toro Investimentos', 'toroinvestimentos.com.br', '#5E2CED', ['toro', 'toro investimentos'], true),
  makeBank('genial', 'Genial Investimentos', 'genialinvestimentos.com.br', '#0090FF', ['genial', 'genial investimentos'], true),
  makeBank('warren', 'Warren', 'warren.com.br', '#E02B57', ['warren', 'warren investimentos'], true),
  makeBank('ibkr', 'Interactive Brokers', 'interactivebrokers.com', '#D91A2A', ['interactive brokers', 'ibkr'], true),
  makeBank('binance', 'Binance', 'binance.com', '#F0B90B', ['binance'], true),
  makeBank('mercadobitcoin', 'Mercado Bitcoin', 'mercadobitcoin.com.br', '#EF4723', ['mercado bitcoin', 'mercadobitcoin', 'mb'], true),
];

export function getInstitutionBySlug(slug: string): FinancialInstitutionCatalogItem | undefined {
  return FINANCIAL_INSTITUTIONS.find((item) => item.slug === slug);
}

export function matchInstitutionByText(
  text: string | null | undefined,
): FinancialInstitutionCatalogItem | undefined {
  if (!text) return undefined;
  const normalized = ` ${text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;

  if (normalized.trim().length < 2) return undefined;

  // Prefer longest alias match so "btg investimentos" or "mercado bitcoin" matches accurately
  let best: { item: FinancialInstitutionCatalogItem; score: number } | null = null;
  for (const item of FINANCIAL_INSTITUTIONS) {
    for (const alias of item.aliases) {
      const cleanAlias = alias
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (!cleanAlias) continue;
      if (normalized.includes(` ${cleanAlias} `) || (cleanAlias.length >= 4 && normalized.includes(cleanAlias))) {
        const score = cleanAlias.length;
        if (!best || score > best.score) {
          best = { item, score };
        }
      }
    }
  }
  return best?.item;
}

const INVESTMENT_NAME_REGEX =
  /\b(invest|investimentos?|corretora|brokerage|home\s*broker|previd[eê]ncia|tesouro|renda\s*fixa|carteira|avenue|nuinvest|easynvest|clear|warren|genial|toro|[aá]gora)\b/i;

export function isInvestmentAccountHint(
  accountName: string | null | undefined,
  institutionName?: string | null,
): boolean {
  const combined = `${accountName ?? ''} ${institutionName ?? ''}`.trim();
  if (!combined) return false;
  if (INVESTMENT_NAME_REGEX.test(accountName ?? '')) return true;
  const inst = matchInstitutionByText(institutionName || accountName);
  if (inst?.isBrokerage) {
    // Allow "BTG Banking" to stay checking even if BTG is matched, while pure brokerages like Avenue/XP/Clear default to investment
    if (/\bbanking\b|\bconta\s*corrente\b|\bchecking\b|\bcart[aã]o\b/i.test(accountName ?? '')) {
      return false;
    }
    return true;
  }
  return false;
}
