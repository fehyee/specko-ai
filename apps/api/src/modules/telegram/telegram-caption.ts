const DEFAULT_CAPTION =
  'Called {symbol} on Specko\nVerified buy by @{handle} · wallet private\n{url}';

export { DEFAULT_CAPTION };

export function renderTemplate(
  template: string | null | undefined,
  vars: Record<string, string>,
): string {
  const source = (template && template.trim()) || DEFAULT_CAPTION;
  return source.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => vars[key] ?? '');
}

export function formatUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (Math.abs(n) >= 1) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return `$${n.toPrecision(4)}`;
}

export function sizeCaption(
  size: { mode: string; usd?: number; label?: string } | null | undefined,
): string {
  if (!size) return '';
  if (size.mode === 'exact' && size.usd != null) return formatUsd(size.usd);
  if (size.mode === 'bucket' && size.label) return size.label;
  return '';
}

export function inQuietHours(
  start: string | null | undefined,
  end: string | null | undefined,
  now = new Date(),
): boolean {
  if (!start || !end) return false;
  const toMin = (hhmm: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
    return h * 60 + min;
  };
  const s = toMin(start);
  const e = toMin(end);
  if (s == null || e == null || s === e) return false;
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (s < e) return cur >= s && cur < e;
  return cur >= s || cur < e;
}

export function mintKey(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  return raw.startsWith('0x') ? raw.toLowerCase() : raw;
}

export function parseMintList(raw: string[] | string | null | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const key = mintKey(part);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}
