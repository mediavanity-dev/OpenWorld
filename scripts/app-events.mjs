// Creates App Store In-App Events for upcoming meteor shower peaks, as drafts. It never submits them for review:
// the owner reviews each draft in App Store Connect and clicks Submit.
//
// The showers come from the app's own list (SHOWERS in src/data/science.js), so an event can only describe what the
// app really does: on the peak night (the local date in SHOWERS), it deals a night-sky expedition and rarer cards.
//
// Usage:
//   node scripts/app-events.mjs                     # showers peaking in the next 45 days (default), min rate 80
//   node scripts/app-events.mjs --days 60 --dry-run # show what would be created
//   node scripts/app-events.mjs --shower Geminids   # just that shower's next peak
// Key: env ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (CI), or locally ../_AppStoreData (AuthKey_*.p8 + AppStoreData.txt).
// Exit code: 0 nothing to do or all done, 3 drafts were created (CI uses this to open a reminder issue).
import { readFileSync, readdirSync, statSync, existsSync, appendFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const APP_ID = '6835607118'; // OpenEarth
const MIN_RATE = 80; // only the big showers: Quadrantids, Perseids, Geminids
// Apple requires a deep link. The openearth:// scheme is registered in ios/App/App/Info.plist (from 1.2.1) and simply
// opens the app, which deals the night-sky expedition itself on the peak date. Keep the scheme in every version.
const DEEP_LINK = 'openearth://sky';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DRY = args.includes('--dry-run');
const DAYS = Number(opt('--days', 45));
const ONLY = opt('--shower', null);

// ---- the app's own shower list ----
const src = readFileSync(here('../src/data/science.js'), 'utf8');
const block = /const SHOWERS = \[([\s\S]*?)\];/.exec(src)[1];
const showers = [...block.matchAll(/\[(\d+),\s*(\d+),\s*'([^']+)',\s*(\d+)\]/g)]
  .map((m) => ({ month: +m[1], day: +m[2], name: m[3], rate: +m[4] }))
  .filter((s) => (ONLY ? s.name === ONLY : s.rate >= MIN_RATE));
if (!showers.length) { console.log('No matching shower in src/data/science.js'); process.exit(1); }

const now = new Date();
const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function nextPeak(s) {
  for (const y of [now.getUTCFullYear(), now.getUTCFullYear() + 1]) {
    const end = Date.UTC(y, s.month - 1, s.day + 1, 12); // the peak date ends last in UTC-12
    if (end > now.getTime()) return { year: y, peak: new Date(Date.UTC(y, s.month - 1, s.day)) };
  }
}

function plan(s) {
  const { year, peak } = nextPeak(s);
  // The app's peak is a local calendar date: it starts first at UTC+14 and ends last at UTC-12.
  const eventStart = new Date(peak.getTime() - 14 * 3600000);
  const eventEnd = new Date(peak.getTime() + DAY + 12 * 3600000);
  // Apple shows an event up to 14 days before it starts; never in the past.
  const publishStart = new Date(Math.max(eventStart.getTime() - 14 * DAY, now.getTime() + 3600000));
  const dateText = `${peak.getUTCDate()} ${MONTHS[peak.getUTCMonth()]}`;
  const text = {
    name: `${s.name} Night Expedition`,
    shortDescription: 'A night-sky walk for the meteor shower peak',
    longDescription: `On ${dateText}, the ${s.name} peak night, OpenEarth deals a night-sky expedition and rarer cards.`,
  };
  const limits = { name: 30, shortDescription: 50, longDescription: 120 };
  for (const [k, max] of Object.entries(limits)) if (text[k].length > max) throw new Error(`${k} is ${text[k].length} > ${max}: ${text[k]}`);
  return { ref: `${s.name} ${year}`, year, peak, eventStart, eventEnd, publishStart, text, inWindow: eventStart - now <= DAYS * DAY };
}

// ---- App Store Connect API ----
function key() {
  if (process.env.ASC_KEY_P8) return { kid: process.env.ASC_KEY_ID, iss: process.env.ASC_ISSUER_ID, p8: process.env.ASC_KEY_P8 };
  const dir = here('../../_AppStoreData/');
  const file = readdirSync(dir).find((f) => /^AuthKey_[A-Z0-9]{10}\.p8$/.test(f));
  const iss = /issuer id:\s*([0-9a-f-]{36})/i.exec(readFileSync(dir + 'AppStoreData.txt', 'utf8'))[1];
  return { kid: file.slice(8, 18), iss, p8: readFileSync(dir + file, 'utf8') };
}
const k = key();
function token() {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const t = Math.floor(Date.now() / 1000);
  const h = b({ alg: 'ES256', kid: k.kid, typ: 'JWT' }), p = b({ iss: k.iss, iat: t, exp: t + 900, aud: 'appstoreconnect-v1' });
  return `${h}.${p}.${sign('sha256', Buffer.from(`${h}.${p}`), { key: createPrivateKey(k.p8), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
async function api(method, path, body) {
  const url = path.startsWith('http') ? path : `https://api.appstoreconnect.apple.com${path}`;
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${JSON.stringify(j.errors || j).slice(0, 600)}`);
  return j;
}
async function all(path) {
  let out = [], next = path;
  while (next) { const j = await api('GET', next); out = out.concat(j.data); next = j.links?.next; }
  return out;
}

async function territories() {
  const t = await all(`/v2/appAvailabilities/${APP_ID}/territoryAvailabilities?limit=200&include=territory`);
  return t.filter((x) => x.attributes.available).map((x) => x.relationships.territory.data.id);
}

async function uploadImage(locId, file, type) {
  const bytes = readFileSync(file);
  const res = await api('POST', '/v1/appEventScreenshots', { data: {
    type: 'appEventScreenshots',
    attributes: { fileName: file.split(/[\\/]/).pop(), fileSize: bytes.length, appEventAssetType: type },
    relationships: { appEventLocalization: { data: { type: 'appEventLocalizations', id: locId } } },
  } });
  for (const op of res.data.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders || []).map((h) => [h.name, h.value]));
    const r = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
    if (!r.ok) throw new Error(`upload ${type} part failed: ${r.status}`);
  }
  await api('PATCH', `/v1/appEventScreenshots/${res.data.id}`, { data: { type: 'appEventScreenshots', id: res.data.id, attributes: { uploaded: true } } });
}

async function create(p, terr) {
  const ev = await api('POST', '/v1/appEvents', { data: {
    type: 'appEvents',
    attributes: {
      referenceName: p.ref,
      badge: 'SPECIAL_EVENT',
      deepLink: DEEP_LINK,
      purpose: 'APPROPRIATE_FOR_ALL_USERS',
      purchaseRequirement: 'NO_COST_ASSOCIATED',
      primaryLocale: 'en-US',
      priority: 'NORMAL',
      territorySchedules: [{ territories: terr, publishStart: p.publishStart.toISOString(), eventStart: p.eventStart.toISOString(), eventEnd: p.eventEnd.toISOString() }],
    },
    relationships: { app: { data: { type: 'apps', id: APP_ID } } },
  } });
  const id = ev.data.id;
  // The primary localization may already exist; fill it, or create it.
  const locs = await all(`/v1/appEvents/${id}/localizations`);
  let loc = locs.find((l) => l.attributes.locale === 'en-US');
  if (loc) await api('PATCH', `/v1/appEventLocalizations/${loc.id}`, { data: { type: 'appEventLocalizations', id: loc.id, attributes: p.text } });
  else loc = (await api('POST', '/v1/appEventLocalizations', { data: { type: 'appEventLocalizations', attributes: { locale: 'en-US', ...p.text }, relationships: { appEvent: { data: { type: 'appEvents', id } } } } })).data;
  await uploadImage(loc.id, here('../fastlane/events/meteor-card.png'), 'EVENT_CARD');
  await uploadImage(loc.id, here('../fastlane/events/meteor-detail.png'), 'EVENT_DETAILS_PAGE');
  return id;
}

const existing = new Set((await all(`/v1/apps/${APP_ID}/appEvents?limit=200`)).map((e) => e.attributes.referenceName));
const todo = showers.map(plan).filter((p) => (ONLY || p.inWindow) && !existing.has(p.ref));
if (!todo.length) { console.log(`Nothing to create (next ${DAYS} days; existing events: ${[...existing].join(', ') || 'none'}).`); process.exit(0); }

const terr = DRY ? [] : await territories();
const made = [];
for (const p of todo) {
  console.log(`${DRY ? 'Would create' : 'Creating'} "${p.ref}": ${p.text.name}`);
  console.log(`  shown from ${p.publishStart.toISOString()}, event ${p.eventStart.toISOString()} to ${p.eventEnd.toISOString()}`);
  console.log(`  ${p.text.shortDescription}\n  ${p.text.longDescription}`);
  if (DRY) continue;
  const id = await create(p, terr);
  made.push(p.ref);
  console.log(`  draft created in ${terr.length} territories: https://appstoreconnect.apple.com/apps/${APP_ID}/distribution/events/${id}`);
}
if (made.length) {
  console.log('\nNext: open each draft in App Store Connect, check it, and click Submit for Review.');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `created=${made.join(', ')}\n`);
  process.exitCode = 3;
}
