type Identity = {
  type: string;
  currency: string;
  institution?: string | null;
  ownerTaxId?: string | null;
  accountNumber?: string | null;
};

function digits(raw?: string | null) {
  if (!raw || /[^0-9.\s/-]/.test(raw)) return '';
  return raw.replace(/\D/g, '');
}

// A candidate is a reason to pause, never proof that two records are identical.
export function possibleMirror(a: Identity, b: Identity) {
  if (a.type !== b.type || a.currency !== b.currency) return false;
  const bank = (x: Identity) => x.institution?.trim().toLowerCase();
  const ownerA = digits(a.ownerTaxId);
  const ownerB = digits(b.ownerTaxId);
  const numberA = digits(a.accountNumber);
  const numberB = digits(b.accountNumber);
  const complete = (s: string) => s.length === 11 || s.length === 14;
  if (complete(ownerA) && complete(ownerB) && ownerA !== ownerB) return false;
  if (numberA && numberB && numberA !== numberB) return false;
  return !bank(a) || !bank(b) || bank(a) === bank(b);
}
