/** Merge typed composer text with a voice transcript (append, don't replace). */
export function mergeComposerWithVoice(existing: string, spoken: string): string {
  const base = existing.replace(/\s+$/u, '');
  const add = spoken.trim();
  if (!add) return existing;
  if (!base) return add;

  const baseLower = base.toLowerCase();
  const addLower = add.toLowerCase();

  // Spoken already includes the full typed draft (user read it aloud / model echoed it).
  // Require a meaningful draft so short prefixes like "pe" / "a" don't false-match.
  if (base.length >= 8 && addLower.includes(baseLower)) {
    return add;
  }

  // Spoken continues the typed draft as a long prefix (avoid short false positives).
  if (base.length >= 12 && addLower.startsWith(baseLower)) {
    return add;
  }

  const needsSpace = !/\s$/u.test(base) && !/^[.,!?;:]/u.test(add);
  return needsSpace ? `${base} ${add}` : `${base}${add}`;
}

/** Prefer the longer live draft vs the snapshot taken when recording started. */
export function pickComposerDraft(live: string, atStart: string): string {
  const a = live.replace(/\s+$/u, '');
  const b = atStart.replace(/\s+$/u, '');
  return a.length >= b.length ? a : b;
}
