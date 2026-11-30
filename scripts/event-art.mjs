// Artwork for App Store In-App Events about meteor showers (one pair serves every shower).
// No text in the art: Apple lays the event name and badge over it.
// Usage: node scripts/event-art.mjs  ->  fastlane/events/meteor-card.png (1920x1080), meteor-detail.png (1080x1920)
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = new URL('../fastlane/events/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// Small seeded random so the art is the same every run.
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

function svg(W, H) {
  const r = rng(7);
  const ground = H * (W > H ? 0.70 : 0.74);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#070a12"/><stop offset="0.6" stop-color="#121a2c"/><stop offset="1" stop-color="#1d2a3f"/>
    </linearGradient>
    <linearGradient id="trail" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0.95"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffd36b" stop-opacity="0.35"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  // stars
  for (let i = 0; i < (W * H) / 4200; i++) {
    const x = r() * W, y = r() * ground * 0.98, rad = r() < 0.08 ? 2.4 : 0.6 + r() * 1.3;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(2)}" fill="#e9eefc" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>`;
  }
  // radiant (where the meteors seem to come from), upper left
  const rx = W * 0.22, ry = H * 0.12;
  s += `<circle cx="${rx}" cy="${ry}" r="${Math.min(W, H) * 0.12}" fill="url(#glow)"/>`;
  // meteors streaking away from the radiant
  const meteors = W > H ? 9 : 10;
  for (let i = 0; i < meteors; i++) {
    const ang = (0.15 + r() * 1.05);
    const d0 = Math.min(W, H) * (0.12 + r() * 0.45);
    const len = Math.min(W, H) * (0.10 + r() * 0.18);
    const x1 = rx + Math.cos(ang) * d0, y1 = ry + Math.sin(ang) * d0;
    const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
    if (y2 > ground * 0.92) continue;
    const w = 1.6 + r() * 2.6;
    s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="url(#trail)" stroke-width="${w.toFixed(1)}" stroke-linecap="round"/>`;
    s += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="${(w * 0.9).toFixed(1)}" fill="#fffbe9"/>`;
  }
  // one bright gold meteor, the app's accent colour
  {
    const x1 = W * 0.50, y1 = H * 0.20, x2 = W * 0.70, y2 = H * (W > H ? 0.42 : 0.34);
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="url(#trail)" stroke-width="7" stroke-linecap="round"/>`;
    s += `<circle cx="${x2}" cy="${y2}" r="9" fill="#ffd36b"/><circle cx="${x2}" cy="${y2}" r="26" fill="url(#glow)"/>`;
  }
  // low-poly hills, back to front
  const hill = (base, amp, color, seed) => {
    const q = rng(seed); let p = `M0 ${H} L0 ${base}`;
    const n = 9;
    for (let i = 1; i <= n; i++) p += ` L${(W * i / n).toFixed(0)} ${(base - q() * amp).toFixed(0)}`;
    return `<path d="${p} L${W} ${H} Z" fill="${color}"/>`;
  };
  s += hill(ground - H * 0.06, H * 0.08, '#1c2a2a', 3);
  s += hill(ground, H * 0.05, '#22362c', 11);
  s += `<rect x="0" y="${ground + H * 0.02}" width="${W}" height="${H}" fill="#2a4232"/>`;
  // low-poly pines (two-tone triangles), clustered at the sides so the middle is open ground
  const pine = (x, base, h) => {
    const w = h * 0.42;
    return `<rect x="${x - h * 0.03}" y="${base - h * 0.08}" width="${h * 0.06}" height="${h * 0.1}" fill="#3a2a22"/>` +
      `<path d="M${x} ${base - h} L${x - w / 2} ${base - h * 0.06} L${x} ${base - h * 0.06} Z" fill="#2f4b3c"/>` +
      `<path d="M${x} ${base - h} L${x} ${base - h * 0.06} L${x + w / 2} ${base - h * 0.06} Z" fill="#243b30"/>`;
  };
  const pr = rng(5);
  const unit = Math.min(W, H);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? pr() * 0.30 : 0.70 + pr() * 0.30;
    const depth = pr();
    const base = ground + H * (0.02 + depth * 0.16);
    s += pine(W * side, base, unit * (0.16 + depth * 0.20));
  }
  // the walker on open ground, with the app's orange ring, looking up
  const wx = W * 0.5, wy = ground + H * (W > H ? 0.16 : 0.12), u = unit * 0.06;
  s += `<ellipse cx="${wx}" cy="${wy}" rx="${u * 1.25}" ry="${u * 0.42}" fill="none" stroke="#ff7a3d" stroke-width="${u * 0.16}"/>`;
  s += `<rect x="${wx - u * 0.22}" y="${wy - u * 1.15}" width="${u * 0.44}" height="${u * 0.8}" rx="${u * 0.1}" fill="#c0563a"/>`;
  s += `<rect x="${wx - u * 0.2}" y="${wy - u * 0.4}" width="${u * 0.15}" height="${u * 0.4}" fill="#2b2f3a"/>`;
  s += `<rect x="${wx + u * 0.05}" y="${wy - u * 0.4}" width="${u * 0.15}" height="${u * 0.4}" fill="#2b2f3a"/>`;
  s += `<circle cx="${wx}" cy="${wy - u * 1.32}" r="${u * 0.2}" fill="#e7b68f"/>`;
  s += `<ellipse cx="${wx}" cy="${wy - u * 1.46}" rx="${u * 0.36}" ry="${u * 0.08}" fill="#b98a4e"/>`;
  s += `<rect x="${wx - u * 0.17}" y="${wy - u * 1.66}" width="${u * 0.34}" height="${u * 0.2}" rx="${u * 0.06}" fill="#b98a4e"/>`;
  s += `</svg>`;
  return s;
}

for (const [name, W, H] of [['meteor-card.png', 1920, 1080], ['meteor-detail.png', 1080, 1920]]) {
  await sharp(Buffer.from(svg(W, H))).flatten({ background: '#070a12' }).png().toFile(fileURLToPath(new URL(name, OUT)));
  console.log('wrote fastlane/events/' + name);
}
