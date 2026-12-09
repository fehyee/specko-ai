/**
 * One-shot: replace all SIC brand icons from latest-logo.PNG
 * Run from repo root: node scripts/apply-latest-logo.cjs
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sharp = require(path.join(root, 'apps/web/node_modules/sharp'));
const src = path.join(root, 'latest-logo.PNG');
const ICON_V = '20260917';

async function writePng(outPath, size, opts = {}) {
  const { padding = 0, bg = '#000000' } = opts;
  const inner = Math.max(1, size - padding * 2);
  let pipeline = sharp(src).resize(inner, inner, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 1 },
  });
  if (padding > 0) {
    pipeline = pipeline.extend({
      top: padding,
      bottom: padding,
      left: padding,
      right: padding,
      background: bg,
    });
  }
  await fs.promises.mkdir(path.dirname(outPath), { recursive: true });
  await pipeline.png().toFile(outPath);
  console.log('wrote', path.relative(root, outPath));
}

async function main() {
  if (!fs.existsSync(src)) throw new Error(`Missing ${src}`);

  const webBrand = path.join(root, 'apps/web/public/brand');
  const webIcons = path.join(root, 'apps/web/public/icons');
  const adminBrand = path.join(root, 'apps/admin/public/brand');
  const adminIcons = path.join(root, 'apps/admin/public/icons');

  // Master brand PNG (full fidelity)
  await sharp(src).png().toFile(path.join(webBrand, 'logo.png'));
  await sharp(src).png().toFile(path.join(webBrand, 'logo-on-dark.png'));
  await sharp(src).png().toFile(path.join(webBrand, 'logo-on-light.png'));
  await sharp(src).png().toFile(path.join(webBrand, 'logo-app.png'));
  await sharp(src).png().toFile(path.join(adminBrand, 'logo.png'));
  await sharp(src).png().toFile(path.join(adminBrand, 'logo-on-dark.png'));
  console.log('wrote brand master PNGs');

  // Versioned web icons
  for (const size of [16, 32, 48, 192, 512]) {
    await writePng(path.join(webIcons, `sic-${size}-${ICON_V}.png`), size);
  }
  await writePng(path.join(webIcons, `sic-maskable-512-${ICON_V}.png`), 512, {
    padding: 64,
    bg: '#000000',
  });

  // Canonical / unversioned paths still referenced around the app
  await writePng(path.join(webIcons, 'favicon-16x16.png'), 16);
  await writePng(path.join(webIcons, 'favicon-32x32.png'), 32);
  await writePng(path.join(webIcons, 'favicon-48x48.png'), 48);
  await writePng(path.join(webIcons, 'icon-192.png'), 192);
  await writePng(path.join(webIcons, 'icon-512.png'), 512);
  await writePng(path.join(webIcons, 'maskable-512.png'), 512, { padding: 64 });
  await writePng(path.join(webIcons, 'apple-touch-icon.png'), 180);

  // Admin
  await writePng(path.join(adminIcons, 'favicon-16x16.png'), 16);
  await writePng(path.join(adminIcons, 'favicon-32x32.png'), 32);
  await writePng(path.join(adminIcons, 'icon-192.png'), 192);
  await writePng(path.join(adminIcons, 'icon-512.png'), 512);
  await writePng(path.join(adminIcons, 'maskable-512.png'), 512, { padding: 64 });
  await writePng(path.join(adminIcons, 'apple-touch-icon.png'), 180);

  // Multi-size ICO via png-to-ico
  const pngToIco = require(path.join(root, 'node_modules/png-to-ico')).default;
  const icoBuf = await pngToIco([
    path.join(webIcons, 'favicon-16x16.png'),
    path.join(webIcons, 'favicon-32x32.png'),
    path.join(webIcons, 'favicon-48x48.png'),
  ]);
  await fs.promises.writeFile(path.join(root, 'apps/web/public/favicon.ico'), icoBuf);
  await fs.promises.writeFile(path.join(webBrand, `sic-favicon-${ICON_V}.ico`), icoBuf);
  await fs.promises.writeFile(path.join(root, 'apps/admin/public/favicon.ico'), icoBuf);
  console.log('wrote favicon.ico files');

  // Delete obsolete brand SVGs + old dated icons
  const obsolete = [
    path.join(webBrand, 'logo.svg'),
    path.join(webBrand, 'logo-app.svg'),
    path.join(webBrand, 'logo-on-dark.svg'),
    path.join(webBrand, 'logo-on-light.svg'),
    path.join(webBrand, 'sic-favicon-20260825.ico'),
    path.join(adminBrand, 'logo.svg'),
    path.join(adminBrand, 'logo-on-dark.svg'),
    ...[16, 32, 48, 192, 512].map((s) => path.join(webIcons, `sic-${s}-20260825.png`)),
    path.join(webIcons, 'sic-maskable-512-20260825.png'),
  ];
  for (const file of obsolete) {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      console.log('deleted', path.relative(root, file));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
