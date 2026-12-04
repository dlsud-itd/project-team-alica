const ADDRESS_SEPARATOR = ' · ';

export function splitLocationAddress(value: string | null | undefined): {
  primary: string;
  shortAddress: string;
} {
  const raw = (value ?? '').trim();
  if (!raw) return { primary: '', shortAddress: '' };
  const idx = raw.indexOf(ADDRESS_SEPARATOR);
  if (idx === -1) return { primary: raw, shortAddress: '' };
  return {
    primary: raw.slice(0, idx).trim(),
    shortAddress: raw.slice(idx + ADDRESS_SEPARATOR.length).trim(),
  };
}

export function joinLocationAddress(primary: string, shortAddress: string): string {
  const p = primary.trim();
  const s = shortAddress.trim();
  if (p && s) return `${p}${ADDRESS_SEPARATOR}${s}`;
  return p || s;
}
