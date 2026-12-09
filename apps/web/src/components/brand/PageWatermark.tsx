import { SicWordmark } from '@/components/brand/Logo';

/** Faint brand mark, fixed to the viewport so it does not scroll with the page. */
export function PageWatermark() {
  return (
    <div className="sic-page-watermark" aria-hidden>
      <div className="sic-page-watermark__mark">
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative watermark */}
        <img src="/brand/logo.png" alt="" className="sic-page-watermark__logo" />
        <SicWordmark className="sic-page-watermark__word" />
      </div>
    </div>
  );
}
