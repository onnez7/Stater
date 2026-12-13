import type { CsvColumnMapping, Currency, TransactionKind } from '@stater/validators';
import { toMinorUnits } from './money';

export interface ParsedImportRow {
  date: string;
  description: string;
  amountMinor: bigint;
  kind: TransactionKind;
  externalId: string;
}

export interface ParsedCsvPreview {
  headers: string[];
  suggestedMapping: CsvColumnMapping;
  rows: ParsedImportRow[];
  skippedRows: number;
}

function stableHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function parseMoneyStringToMinor(raw: string, currency: Currency): bigint {
  let cleaned = raw.trim().replace(/[^\d.,+-]/g, '');
  if (!cleaned) {
    throw new Error(`Valor monetario vazio: "${raw}"`);
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // Formato brasileiro: 1.234,56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato americano: 1,234.56
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length <= 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const num = Number.parseFloat(cleaned);
  if (Number.isNaN(num)) {
    throw new Error(`Nao foi possivel converter valor: "${raw}"`);
  }

  return toMinorUnits(num, currency);
}

export function parseDateStringToIso(raw: string): string {
  const trimmed = raw.trim();

  // YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const brMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(trimmed);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }

  // OFX YYYYMMDD...
  const ofxMatch = /^(\d{4})(\d{2})(\d{2})/.exec(trimmed);
  if (ofxMatch) {
    return `${ofxMatch[1]}-${ofxMatch[2]}-${ofxMatch[3]}`;
  }

  throw new Error(`Formato de data desconhecido: "${raw}"`);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvRaw(content: string): {
  headers: string[];
  records: Record<string, string>[];
  suggestedMapping: CsvColumnMapping;
} {
  const cleanContent = content.replace(/^\uFEFF/, '').trim();
  const lines = cleanContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV precisa ter cabecalho e ao menos uma linha de dados.');
  }

  const headerLine = lines[0]!;
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter);
  const records: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]!, delimiter);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    records.push(row);
  }

  const findHeader = (patterns: RegExp[], fallbackIdx: number) =>
    headers.find((h) => patterns.some((p) => p.test(h))) ?? headers[fallbackIdx] ?? headers[0]!;

  const suggestedMapping: CsvColumnMapping = {
    dateColumn: findHeader([/data/i, /date/i, /dt/i, /vencimento/i], 0),
    descriptionColumn: findHeader(
      [/descri/i, /hist[oó]rico/i, /memo/i, /title/i, /estabelecimento/i, /name/i],
      Math.min(1, headers.length - 1),
    ),
    amountColumn: findHeader([/valor/i, /amount/i, /quantia/i, /total/i], Math.min(2, headers.length - 1)),
    invertSign: false,
  };

  return { headers, records, suggestedMapping };
}

export function normalizeCsvTransactions(
  content: string,
  currency: Currency,
  mapping?: CsvColumnMapping,
): ParsedCsvPreview {
  const { headers, records, suggestedMapping } = parseCsvRaw(content);
  const activeMapping = mapping ?? suggestedMapping;
  const rows: ParsedImportRow[] = [];
  let skippedRows = 0;
  const seenOccurrence = new Map<string, number>();

  for (const record of records) {
    const rawDate = record[activeMapping.dateColumn] ?? '';
    const rawDesc = record[activeMapping.descriptionColumn] ?? '';
    const rawAmount = record[activeMapping.amountColumn] ?? '';

    if (!rawDate || !rawDesc || !rawAmount) {
      skippedRows += 1;
      continue;
    }

    try {
      const date = parseDateStringToIso(rawDate);
      let amountMinor = parseMoneyStringToMinor(rawAmount, currency);
      if (activeMapping.invertSign) {
        amountMinor = -amountMinor;
      }
      const description = rawDesc.trim();
      const kind: TransactionKind = amountMinor >= 0n ? 'income' : 'expense';
      const baseKey = `${date}|${description.toLowerCase()}|${amountMinor.toString()}`;
      const occ = (seenOccurrence.get(baseKey) ?? 0) + 1;
      seenOccurrence.set(baseKey, occ);

      rows.push({
        date,
        description,
        amountMinor,
        kind,
        externalId: `csv:${stableHashHex(`${baseKey}#${occ}`)}`,
      });
    } catch {
      skippedRows += 1;
    }
  }

  return {
    headers,
    suggestedMapping: activeMapping,
    rows,
    skippedRows,
  };
}

function extractOfxTag(block: string, tagName: string): string | null {
  const xmlRegex = new RegExp(`<${tagName}>\\s*([^<\\r\\n]+?)\\s*</${tagName}>`, 'i');
  const xmlMatch = xmlRegex.exec(block);
  if (xmlMatch?.[1]) {
    return xmlMatch[1].trim();
  }

  const sgmlRegex = new RegExp(`<${tagName}>\\s*([^<\\r\\n]+)`, 'i');
  const sgmlMatch = sgmlRegex.exec(block);
  if (sgmlMatch?.[1]) {
    return sgmlMatch[1].trim();
  }

  return null;
}

export function parseOfxTransactions(content: string, currency: Currency): ParsedImportRow[] {
  const blocks = content.split(/<STMTTRN>/i).slice(1);
  if (blocks.length === 0) {
    throw new Error('Nenhuma transacao <STMTTRN> encontrada no arquivo OFX.');
  }

  const rows: ParsedImportRow[] = [];
  for (const rawBlock of blocks) {
    const endIdx = rawBlock.search(/<\/STMTTRN>/i);
    const block = endIdx >= 0 ? rawBlock.slice(0, endIdx) : rawBlock;

    const dtPosted = extractOfxTag(block, 'DTPOSTED');
    const trnAmt = extractOfxTag(block, 'TRNAMT');
    const fitId = extractOfxTag(block, 'FITID');
    const name = extractOfxTag(block, 'NAME');
    const memo = extractOfxTag(block, 'MEMO');

    if (!dtPosted || !trnAmt) continue;

    const date = parseDateStringToIso(dtPosted);
    const amountMinor = parseMoneyStringToMinor(trnAmt, currency);
    const description = (name && memo && name !== memo ? `${name} - ${memo}` : name ?? memo ?? 'Lançamento OFX').trim();
    const kind: TransactionKind = amountMinor >= 0n ? 'income' : 'expense';
    const externalId = fitId
      ? `ofx:${fitId}`
      : `ofx:${stableHashHex(`${date}|${description}|${amountMinor.toString()}`)}`;

    rows.push({
      date,
      description,
      amountMinor,
      kind,
      externalId,
    });
  }

  return rows;
}
