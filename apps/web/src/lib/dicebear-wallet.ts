/**
 * Deterministic DiceBear Bottts Neutral robot head.
 * Same seed always returns the same face (Graph Maps wallet fingerprints).
 * @see https://www.dicebear.com/styles/bottts-neutral/
 */
export function diceBearWalletAvatarUrl(
  address: string,
  size = 128,
): string {
  const seed = address.trim().toLowerCase() || 'sic';
  const params = new URLSearchParams({
    seed,
    size: String(size),
    // Dark muted plates like the Bottts Neutral samples (seed picks one).
    backgroundColor: ['1c1f26', '2a211c', '1a2330', '242424', '2c2520'].join(','),
  });
  return `https://api.dicebear.com/9.x/bottts-neutral/svg?${params.toString()}`;
}
