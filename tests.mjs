// Offline checks for the shared logic. Run: node tests.mjs
import assert from 'node:assert/strict';
import {
  categorySelectors, nameTokens, escapeRegex, buildOverpassQuery, parseBoundingBox,
  parseOverpass, parseNominatim, parsePhoton, dedupe, applyFilters, isOpenAt,
  normalizePhone,
} from './osm.js';
import { buildCsv, HEADERS } from './export.js';

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok  ${name}`); }
  catch (err) { console.error(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
};

test('Arabic yarn keyword maps to shop tags', () => {
  const sel = categorySelectors('خيوط صوف');
  assert.match(sel.shop, /fabric/);
  assert.match(sel.shop, /yarn/);
});

test('unknown keyword yields no selectors but keeps name tokens', () => {
  assert.deepEqual(categorySelectors('zzz'), {});
  assert.deepEqual(nameTokens('zzz'), ['zzz']);
});

test('generic words are dropped from name tokens', () => {
  assert.deepEqual(nameTokens('محلات خيوط'), ['خيوط']);
});

test('regex escaping keeps Arabic and escapes specials', () => {
  assert.equal(escapeRegex('a.b'), 'a\\.b');
  assert.equal(escapeRegex('خيوط'), 'خيوط');
});

test('overpass query is well formed', () => {
  const q = buildOverpassQuery('خيوط', { south: 30, west: 31, north: 30.1, east: 31.3 }, 100);
  assert.match(q, /^\[out:json\]\[timeout:90\];/);
  assert.match(q, /nwr\["shop"="fabric"\]/);
  assert.match(q, /nwr\["shop"="yarn"\]/);
  assert.match(q, /nwr\["name"~"خيوط"/);
  assert.match(q, /\(30,31,30\.1,31\.3\)/);
  assert.match(q, /out center tags 100;$/);
});

test('bbox parses from nominatim payload', () => {
  const box = parseBoundingBox([{ boundingbox: ['29.7', '30.3', '31.2', '31.4'], display_name: 'القاهرة' }]);
  assert.equal(box.south, 29.7);
  assert.equal(box.east, 31.4);
  assert.equal(parseBoundingBox([]), null);
});

test('overpass payload parses into places', () => {
  const places = parseOverpass({ elements: [
    { type: 'node', id: 1, lat: 30, lon: 31, tags: { name: 'محل خيوط', shop: 'fabric', phone: '01000000000', 'addr:street': 'شارع' } },
    { type: 'way', id: 2, center: { lat: 30.0001, lon: 31.0001 }, tags: { 'name:ar': 'خيوط النور', shop: 'sewing' } },
    { type: 'node', id: 3, lat: 30, lon: 31, tags: { shop: 'fabric' } },
  ] });
  assert.equal(places.length, 2);
  assert.equal(places[0].name, 'محل خيوط');
  assert.equal(places[0].mapsUrl, 'https://www.openstreetmap.org/node/1');
  assert.equal(places[1].name, 'خيوط النور');
});

test('nominatim and photon payloads parse', () => {
  const n = parseNominatim([{ osm_type: 'node', osm_id: 9, lat: '30', lon: '31', type: 'shop', display_name: 'A, B', extratags: { phone: '1' } }]);
  assert.equal(n[0].id, 'osm:node/9');
  const p = parsePhoton({ features: [{ properties: { name: 'متجر', osm_id: 5, osm_type: 'N', osm_value: 'fabric' }, geometry: { coordinates: [31, 30] } }] });
  assert.equal(p[0].lat, 30);
  assert.equal(p[0].id, 'osm:n/5');
});

test('dedupe removes same id and same name+spot', () => {
  const list = dedupe([
    { id: 'osm:node/1', name: 'خيوط', lat: 30.00001, lng: 31.00001 },
    { id: 'osm:way/2', name: 'خيوط', lat: 30.00002, lng: 31.00002 },
    { id: 'osm:node/3', name: 'تاني', lat: 30.5, lng: 31.5 },
  ]);
  assert.equal(list.length, 2);
});

test('filters: phone, website, open now', () => {
  const list = [
    { name: 'a', phone: '1', website: '', openingHours: 'Mo-Su 00:00-24:00' },
    { name: 'b', phone: '', website: 'x', openingHours: 'Mo-Su 00:00-24:00' },
    { name: 'c', phone: '', website: '', openingHours: '' },
  ];
  assert.equal(applyFilters(list, { phoneOnly: true }).length, 1);
  assert.equal(applyFilters(list, { websiteOnly: true }).length, 1);
  assert.equal(applyFilters(list, { openNow: true }).length, 2); // unknown hours are excluded
});

test('opening hours parser handles common cases', () => {
  const monday = new Date(2026, 11, 21, 12, 0); // Mon 21 Dec 2026 12:00
  assert.equal(isOpenAt('24/7', monday), true);
  assert.equal(isOpenAt('Mo-Fr 09:00-17:00', monday), true);
  assert.equal(isOpenAt('Mo-Fr 09:00-11:00', monday), false);
  assert.equal(isOpenAt('Sa-Su 10:00-14:00', monday), false);
  assert.equal(isOpenAt('', monday), null);
  assert.equal(isOpenAt('garbage', monday), null);
  assert.equal(isOpenAt('Mo-Fr 09:00-13:00,17:00-21:00', monday), true);
});

test('phone normalization', () => {
  assert.equal(normalizePhone('01012345678'), '+201012345678');
  assert.equal(normalizePhone('+20 101 234 5678'), '+201012345678');
  assert.equal(normalizePhone('00201012345678'), '+201012345678');
});

test('csv has BOM-friendly header and escapes commas', () => {
  const csv = buildCsv([{ name: 'شركة, كبيرة', category: 'خيوط', phone: '0100', address: 'الجيزة',
    website: '', openingHours: '', lat: 30, lng: 31, mapsUrl: '', source: 'overpass' }]);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].split(',').length >= HEADERS.length, true);
  assert.match(lines[1], /"شركة, كبيرة"/);
});

console.log(`\n${passed} checks passed`);
