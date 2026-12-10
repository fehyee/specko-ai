import type { TargetPreview } from '@/lib/classify-target';

function esc(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Opens a print-ready snapshot the user can Save as PDF. Returns false if blocked. */
export function exportPreviewPdf(preview: TargetPreview): boolean {
  if (typeof window === 'undefined') return false;

  const metrics = preview.metrics
    .map(
      (m) => `
      <div class="metric">
        <div class="label">${esc(m.label)}</div>
        <div class="value">${esc(m.value)}</div>
        ${m.hint ? `<div class="hint">${esc(m.hint)}</div>` : ''}
      </div>`,
    )
    .join('');

  const security = preview.security
    ? `<section class="sec">
        <div class="label">${preview.kind === 'wallet' || preview.kind === 'bitcoin' ? 'Risk' : 'Security'}</div>
        <div class="value">${esc(preview.security.label)}</div>
        ${preview.security.detail ? `<div class="hint">${esc(preview.security.detail)}</div>` : ''}
      </section>`
    : '';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Specko · ${esc(preview.title)}</title>
  <style>
    :root { color-scheme: dark; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background:#070b12; color:#e8eef7; margin:0; padding:32px; }
    h1 { font-size:22px; margin:0 0 4px; letter-spacing:0.04em; }
    .sub { color:#8b9bb4; font-size:12px; margin-bottom:18px; }
    .addr { color:#8b9bb4; font-size:11px; word-break:break-all; margin-top:6px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:16px; }
    .metric, .sec { border:1px solid #243044; background:#0d1420; padding:12px; }
    .label { font-size:10px; letter-spacing:0.16em; text-transform:uppercase; color:#8b9bb4; }
    .value { margin-top:6px; font-size:14px; }
    .hint { margin-top:4px; font-size:10px; color:#8b9bb4; }
    /* old primary #7dd3fc */
    .brand { font-size:11px; letter-spacing:0.2em; text-transform:uppercase; color:#bdff00; margin-bottom:18px; }
    .conf { margin-top:10px; font-size:12px; color:#8b9bb4; }
    @media print { body { padding:16px; } }
  </style>
</head>
<body>
  <div class="brand">Specko AI · Target snapshot</div>
  <h1>${esc(preview.title)}</h1>
  <div class="sub">${esc(preview.subtitle || preview.kind)}${preview.chainName ? ` · ${esc(preview.chainName)}` : ''}</div>
  ${preview.address ? `<div class="addr">${esc(preview.address)}</div>` : ''}
  <div class="conf">Confidence ${Math.round(preview.confidence * 100)}%</div>
  ${security}
  <div class="grid">${metrics}</div>
  <script>window.onload=()=>{window.print();}</script>
</body>
</html>`;

  // Do not pass noopener in features — that makes window.open() return null in
  // Chromium, so we can't write the print document. Null opener after open instead.
  const win = window.open('', '_blank', 'width=720,height=900');
  if (!win) return false;
  win.opener = null;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
