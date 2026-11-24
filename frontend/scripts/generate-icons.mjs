import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(projectRoot, 'src');
const brandDir = join(srcDir, 'assets', 'brand');
const iconsDir = join(srcDir, 'assets', 'icons');
const backendAssetsDir = resolve(projectRoot, '..', 'backend', 'src', 'assets');

const tokensSource = await readFile(join(brandDir, 'brand-tokens.scss'), 'utf8');

function token(name) {
  const match = tokensSource.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));

  if (!match) {
    throw new Error(`Missing --${name} in src/assets/brand/brand-tokens.scss`);
  }

  return match[1].toLowerCase();
}

const color = {
  blue: token('brand-blue'),
  violet: token('brand-violet'),
  highlight: token('brand-highlight'),
  ink: token('brand-ink'),
  soft: token('brand-soft'),
  inkDark: '#f8fafc',
  softDark: '#c4b5fd',
  surfaceDark: token('brand-surface-dark'),
};

function gradient() {
  return `<linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="${color.blue}"/><stop offset="1" stop-color="${color.violet}"/></linearGradient>`;
}

function portal({ highlight = false, nodes = true, stroke = '#ffffff' } = {}) {
  return [
    highlight
      ? `<path d="M13 22c2-6 7-10 13-11" fill="none" stroke="${color.highlight}" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round"/>`
      : '',
    `<path d="M19 45V31a13 13 0 0 1 26 0v14" fill="none" stroke="${stroke}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    nodes
      ? `<path d="M25 34h14" stroke="${stroke}" stroke-width="4" stroke-linecap="round"/><circle cx="25" cy="34" r="3.4" fill="${stroke}"/><circle cx="39" cy="34" r="3.4" fill="${stroke}"/>`
      : '',
  ].join('');
}

function frame() {
  return `<rect x="1" y="1" width="62" height="62" rx="17" fill="url(#g)"/>`;
}

function svgWrap(width, height, body, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="DevPortal">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
}

function logoMarkSvg() {
  return svgWrap(64, 64, `${frame()}${portal({ highlight: true })}`, gradient());
}

function logoFullSvg(dark = false) {
  const ink = dark ? color.inkDark : color.ink;
  const soft = dark ? color.softDark : color.soft;
  const wordmark = `<text x="80" y="40" font-family="Roboto,Arial,sans-serif" font-size="24" letter-spacing="-.6"><tspan font-weight="700" fill="${ink}">Dev</tspan><tspan font-weight="400" fill="${soft}">Portal</tspan></text>`;

  return svgWrap(230, 64, `${frame()}${portal({ highlight: true })}${wordmark}`, gradient());
}

function logoMonoSvg() {
  return svgWrap(
    64,
    64,
    `<rect x="3" y="3" width="58" height="58" rx="15" fill="none" stroke="currentColor" stroke-width="3"/><path d="M19 45V31a13 13 0 0 1 26 0v14" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M25 34h14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="25" cy="34" r="3.4" fill="currentColor"/><circle cx="39" cy="34" r="3.4" fill="currentColor"/>`,
  );
}

function faviconSvg() {
  const style = `<style>.bg{fill:url(#g)}.portal{fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round}@media (prefers-color-scheme: dark){.bg{fill:${color.surfaceDark};stroke:${color.violet};stroke-width:2}.portal{stroke:#fff}}</style>`;
  const body = `${style}<rect class="bg" x="1" y="1" width="62" height="62" rx="17"/><path class="portal" d="M19 45V31a13 13 0 0 1 26 0v14" stroke-width="6"/><path class="portal" d="M25 34h14" stroke-width="5"/>`;

  return svgWrap(64, 64, body, gradient());
}

function iconSvg({ size, inset = 0.14, solid = false, nodes = true, highlight = false }) {
  const scale = (size * (1 - 2 * inset)) / 64;
  const offset = size * inset;
  const background = solid
    ? `<rect width="${size}" height="${size}" fill="${color.blue}"/>`
    : `<rect width="${size}" height="${size}" fill="url(#g)"/>`;

  return svgWrap(
    size,
    size,
    `${background}<g transform="translate(${offset} ${offset}) scale(${scale})">${portal({ nodes, highlight })}</g>`,
    gradient(),
  );
}

function ogImageSvg() {
  const body = [
    `<rect width="1200" height="630" fill="url(#g)"/>`,
    `<g transform="translate(96 196) scale(3)">${portal({ highlight: true })}</g>`,
    `<text x="330" y="288" font-family="Roboto,Arial,sans-serif" font-size="76" letter-spacing="-2"><tspan font-weight="700" fill="#ffffff">Dev</tspan><tspan font-weight="400" fill="#ddd6fe">Portal</tspan></text>`,
    `<text x="334" y="344" font-family="Roboto,Arial,sans-serif" font-size="26" fill="#e0e7ff">Client-developer delivery, in one place.</text>`,
  ].join('');

  return svgWrap(1200, 630, body, gradient());
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let offset = header.length + images.length * 16;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

async function writeSvg(file, content) {
  if (Buffer.byteLength(content, 'utf8') > 2048) {
    throw new Error(`${file} exceeds the 2 KB SVG budget`);
  }

  await writeFile(file, content, 'utf8');
}

await mkdir(brandDir, { recursive: true });
await mkdir(iconsDir, { recursive: true });
await mkdir(backendAssetsDir, { recursive: true });

await writeSvg(join(brandDir, 'logo-mark.svg'), logoMarkSvg());
await writeSvg(join(brandDir, 'logo-full.svg'), logoFullSvg(false));
await writeSvg(join(brandDir, 'logo-full-dark.svg'), logoFullSvg(true));
await writeSvg(join(brandDir, 'logo-mono.svg'), logoMonoSvg());
await writeSvg(join(srcDir, 'favicon.svg'), faviconSvg());

const icoImages = [];
for (const size of [16, 32, 48]) {
  const png = await sharp(Buffer.from(iconSvg({ size, inset: 0.12, nodes: false })))
    .png()
    .toBuffer();
  icoImages.push({ size, data: png });
}
await writeFile(join(srcDir, 'favicon.ico'), buildIco(icoImages));

await sharp(Buffer.from(iconSvg({ size: 180, inset: 0.19, solid: true })))
  .flatten({ background: color.blue })
  .png()
  .toFile(join(srcDir, 'apple-touch-icon.png'));

for (const size of [192, 512]) {
  await sharp(Buffer.from(iconSvg({ size })))
    .png()
    .toFile(join(iconsDir, `icon-${size}.png`));
}

await sharp(Buffer.from(iconSvg({ size: 512, inset: 0.2 })))
  .png()
  .toFile(join(iconsDir, 'icon-512-maskable.png'));

await sharp(Buffer.from(ogImageSvg())).png().toFile(join(srcDir, 'assets', 'og-image.png'));

const backendPng = await sharp(Buffer.from(iconSvg({ size: 128 }))).png().toBuffer();
await writeFile(
  join(backendAssetsDir, 'brand-logo.ts'),
  `/** Generated by frontend/scripts/generate-icons.mjs — do not edit by hand. */\nexport const DEVPORTAL_LOGO_DATA_URL = 'data:image/png;base64,${backendPng.toString('base64')}';\n`,
  'utf8',
);

const manifest = {
  name: 'DevPortal',
  short_name: 'DevPortal',
  description: 'Client-developer delivery, in one place.',
  start_url: '/',
  display: 'standalone',
  background_color: color.blue,
  theme_color: color.blue,
  icons: [
    { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: '/assets/icons/icon-512-maskable.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};
await writeFile(join(srcDir, 'site.webmanifest'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`Generated brand assets from ${color.blue} → ${color.violet}.`);
