// Core OpenStreetMap search logic: shared by the browser app and the Node server.
// No API keys, no paid services. Nominatim + Overpass + Photon only.

export const ATTRIBUTION = '© OpenStreetMap contributors';
export const USER_AGENT = 'BrightMapsWeb/1.0 (business finder; info@Bright-Eg.com)';

// ---------------------------------------------------------------- keywords

// Arabic/English business words -> OSM tag selectors (key -> regex of values).
const CATEGORY_MAP = [
  [['خيوط', 'غزل', 'صوف', 'كروشيه', 'تريكو', 'تطريز', 'yarn', 'wool', 'knitting', 'crochet', 'embroidery'],
    { shop: 'fabric|sewing|haberdashery|wool|yarn|craft', craft: 'tailor|sewing' }],
  [['أقمشة', 'اقمشة', 'قماش', 'نسيج', 'fabric', 'textile'],
    { shop: 'fabric|clothes|sewing', craft: 'tailor' }],
  [['خياطة', 'خياط', 'مستلزمات خياطة', 'sewing', 'tailor', 'haberdashery'],
    { shop: 'sewing|haberdashery|fabric', craft: 'tailor|sewing' }],
  [['ملابس', 'أزياء', 'ازياء', 'clothes', 'fashion', 'clothing'], { shop: 'clothes|fashion|boutique' }],
  [['أحذية', 'احذية', 'shoes'], { shop: 'shoes' }],
  [['مطعم', 'مطاعم', 'restaurant'], { amenity: 'restaurant|fast_food' }],
  [['كافيه', 'قهوة', 'مقهى', 'cafe', 'coffee'], { amenity: 'cafe' }],
  [['صيدلية', 'صيدليات', 'pharmacy'], { amenity: 'pharmacy' }],
  [['فندق', 'فنادق', 'hotel'], { tourism: 'hotel|hostel|guest_house' }],
  [['سوبر ماركت', 'سوبرماركت', 'بقالة', 'supermarket', 'grocery'], { shop: 'supermarket|convenience|grocery' }],
  [['ذهب', 'مجوهرات', 'jewelry', 'jewellery'], { shop: 'jewelry' }],
  [['عطور', 'عطر', 'مستحضرات تجميل', 'perfume', 'cosmetics'], { shop: 'perfumery|cosmetics|beauty' }],
  [['أثاث', 'اثاث', 'مفروشات', 'furniture'], { shop: 'furniture|interior_decoration' }],
  [['مكتبة', 'كتب', 'قرطاسية', 'book', 'stationery'], { shop: 'books|stationery' }],
  [['لعب', 'ألعاب', 'العاب', 'toys'], { shop: 'toys' }],
  [['رياضة', 'رياضي', 'sports'], { shop: 'sports', leisure: 'fitness_centre' }],
  [['جيم', 'نادي رياضي', 'gym', 'fitness'], { leisure: 'fitness_centre|sports_centre' }],
  [['إلكترونيات', 'الكترونيات', 'electronics'], { shop: 'electronics|computer' }],
  [['موبايل', 'هواتف', 'محمول', 'mobile', 'phone shop'], { shop: 'mobile_phone' }],
  [['سيارات', 'معرض سيارات', 'cars', 'car dealer'], { shop: 'car' }],
  [['قطع غيار', 'auto parts'], { shop: 'car_parts' }],
  [['بنك', 'بنوك', 'bank'], { amenity: 'bank' }],
  [['مستشفى', 'hospital'], { amenity: 'hospital|clinic' }],
  [['عيادة', 'طبيب', 'دكتور', 'clinic', 'doctor'], { amenity: 'clinic|doctors|dentist' }],
  [['مدرسة', 'مدارس', 'school'], { amenity: 'school' }],
  [['جامعة', 'university'], { amenity: 'university|college' }],
  [['مخبز', 'مخابز', 'فرن', 'bakery'], { shop: 'bakery|pastry' }],
  [['حلويات', 'sweets', 'confectionery'], { shop: 'confectionery|chocolate|pastry' }],
  [['حلاق', 'كوافير', 'barber', 'hairdresser'], { shop: 'hairdresser|beauty' }],
  [['أدوات', 'عدد', 'hardware', 'tools'], { shop: 'hardware|doityourself|trade' }],
  [['دهانات', 'بويات', 'paint'], { shop: 'paint|doityourself' }],
  [['سباكة', 'أدوات صحية', 'plumber'], { craft: 'plumber', shop: 'bathroom_furnishing' }],
  [['كهرباء', 'أدوات كهربائية', 'electrician', 'electrical'], { craft: 'electrician', shop: 'electrical|lighting' }],
  [['زهور', 'ورد', 'flowers', 'florist'], { shop: 'florist' }],
  [['هدايا', 'gifts'], { shop: 'gift' }],
  [['نظارات', 'بصريات', 'optician', 'glasses'], { shop: 'optician' }],
  [['ساعات', 'watches'], { shop: 'watches|jewelry' }],
  [['شنط', 'حقائب', 'bags'], { shop: 'bag|leather' }],
  [['جلد', 'جلود', 'leather'], { shop: 'leather|bag|shoes' }],
  [['ستائر', 'curtains'], { shop: 'curtain|fabric|interior_decoration' }],
  [['سجاد', 'carpet', 'rugs'], { shop: 'carpet|flooring' }],
  [['اكسسوارات', 'إكسسوارات', 'accessories'], { shop: 'jewelry|fashion_accessories' }],
  [['شركة', 'شركات', 'مكتب', 'مكاتب', 'company', 'office'], { office: '.' }],
  [['مصنع', 'مصانع', 'factory', 'industrial'], { man_made: 'works', industrial: '.' }],
  [['مسجد', 'جامع', 'mosque'], { amenity: 'place_of_worship' }],
  [['سينما', 'cinema'], { amenity: 'cinema' }],
  [['محطة بنزين', 'بنزينة', 'وقود', 'fuel', 'gas station'], { amenity: 'fuel' }],
];

const GENERIC_WORDS = new Set(['محلات', 'محل', 'متاجر', 'متجر', 'شركات', 'مصانع', 'معارض',
  'مراكز', 'shops', 'shop', 'stores', 'store', 'companies', 'in', 'في']);

export function categorySelectors(keyword) {
  const text = String(keyword || '').toLowerCase();
  const merged = new Map();
  for (const [fragments, selectors] of CATEGORY_MAP) {
    if (!fragments.some((f) => text.includes(f.toLowerCase()))) continue;
    for (const [key, values] of Object.entries(selectors)) {
      const set = merged.get(key) || new Set();
      for (const v of values.split('|')) set.add(v);
      merged.set(key, set);
    }
  }
  const out = {};
  for (const [key, set] of merged) out[key] = [...set].join('|');
  return out;
}

export function nameTokens(keyword) {
  return String(keyword || '').split(/\s+/).map((t) => t.trim())
    .filter((t) => t.length >= 3 && !GENERIC_WORDS.has(t.toLowerCase()));
}

export function escapeRegex(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    .replace(/([.+*?()|[\]{}^$])/g, '\\$1');
}

export function buildOverpassQuery(keyword, bbox, limit) {
  const box = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const selectors = categorySelectors(keyword);
  const lines = [];
  // One statement per exact tag value: Overpass answers these from its index,
  // which is much faster than a regex over the same key.
  for (const [key, values] of Object.entries(selectors)) {
    for (const value of values.split('|')) {
      if (!value || value === '.') continue;
      lines.push(`  nwr["${key}"="${value}"](${box});`);
    }
    if (values.split('|').includes('.')) lines.push(`  nwr["${key}"](${box});`);
  }
  for (const token of nameTokens(keyword)) {
    const escaped = escapeRegex(token);
    lines.push(`  nwr["name"~"${escaped}",i](${box});`);
    lines.push(`  nwr["brand"~"${escaped}",i](${box});`);
  }
  if (!lines.length) {
    lines.push(`  nwr["name"~"${escapeRegex(String(keyword).trim())}",i](${box});`);
  }
  const capped = Math.min(Math.max(Number(limit) || 100, 1), 500);
  return `[out:json][timeout:90];\n(\n${lines.join('\n')}\n);\nout center tags ${capped};`;
}

// ---------------------------------------------------------------- parsing

function localizedName(tags, lang) {
  const order = lang === 'en' ? ['name:en', 'name', 'name:ar'] : ['name:ar', 'name', 'name:en'];
  for (const key of order) {
    const v = tags?.[key];
    if (v && String(v).trim()) return String(v).trim();
  }
  return firstTag(tags, 'brand', 'operator');
}

function firstTag(tags, ...keys) {
  if (!tags) return '';
  for (const key of keys) {
    const v = tags[key];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
}

function humanize(value) {
  return String(value || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

function categoryOf(tags) {
  for (const key of ['shop', 'amenity', 'craft', 'office', 'leisure', 'tourism', 'man_made', 'healthcare']) {
    const v = tags?.[key];
    if (v && v !== 'yes') return humanize(v);
  }
  return '';
}

function addressOf(tags) {
  const full = firstTag(tags, 'addr:full', 'contact:address', 'address');
  if (full) return full;
  const parts = [
    [tags?.['addr:street'], tags?.['addr:housenumber']].filter(Boolean).join(' '),
    tags?.['addr:suburb'], tags?.['addr:district'], tags?.['addr:city'],
    tags?.['addr:state'], tags?.['addr:postcode'], tags?.['addr:country'],
  ].filter((p) => p && String(p).trim());
  return parts.join(', ');
}

export function parseBoundingBox(json) {
  const arr = typeof json === 'string' ? JSON.parse(json) : json;
  if (!Array.isArray(arr) || !arr.length) return null;
  const box = arr[0]?.boundingbox;
  if (!Array.isArray(box) || box.length < 4) return null;
  const [south, north, west, east] = box.map(Number);
  if (![south, north, west, east].every(Number.isFinite)) return null;
  return { south, north, west, east, displayName: arr[0].display_name || '' };
}

export function parseOverpass(json, lang = 'ar') {
  const doc = typeof json === 'string' ? JSON.parse(json) : json;
  const elements = doc?.elements || [];
  const places = [];
  for (const el of elements) {
    const type = el?.type;
    const osmId = el?.id;
    if (!type || osmId == null) continue;
    const tags = el.tags || {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const name = localizedName(tags, lang);
    if (!name) continue;
    places.push({
      id: `osm:${type}/${osmId}`,
      name,
      category: categoryOf(tags),
      phone: firstTag(tags, 'phone', 'contact:phone', 'contact:mobile', 'mobile'),
      address: addressOf(tags),
      website: firstTag(tags, 'website', 'contact:website', 'url'),
      openingHours: firstTag(tags, 'opening_hours'),
      mapsUrl: `https://www.openstreetmap.org/${type}/${osmId}`,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      source: 'overpass',
    });
  }
  return places;
}

export function parseNominatim(json, lang = 'ar') {
  const arr = typeof json === 'string' ? JSON.parse(json) : json;
  if (!Array.isArray(arr)) return [];
  const places = [];
  for (const item of arr) {
    const name = localizedName(item.namedetails, lang) || String(item.display_name || '').split(',')[0].trim();
    if (!name) continue;
    const extratags = item.extratags || {};
    places.push({
      id: item.osm_type && item.osm_id != null
        ? `osm:${item.osm_type}/${item.osm_id}`
        : `osm:place/${item.place_id}`,
      name,
      category: humanize(item.type),
      phone: firstTag(extratags, 'phone', 'contact:phone', 'contact:mobile'),
      address: item.display_name || '',
      website: firstTag(extratags, 'website', 'contact:website', 'url'),
      openingHours: firstTag(extratags, 'opening_hours'),
      mapsUrl: item.osm_type && item.osm_id != null
        ? `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}` : '',
      lat: Number(item.lat) || null,
      lng: Number(item.lon) || null,
      source: 'nominatim',
    });
  }
  return places;
}

// Photon returns GeoJSON features; used as a fallback when Overpass is down.
export function parsePhoton(json, lang = 'ar') {
  const doc = typeof json === 'string' ? JSON.parse(json) : json;
  const features = doc?.features || [];
  const places = [];
  for (const f of features) {
    const p = f.properties || {};
    const name = p.name || (lang === 'en' ? p.name : '') || '';
    if (!name) continue;
    const osmId = p.osm_id;
    const osmType = p.osm_type ? String(p.osm_type).toLowerCase() : '';
    const coords = f.geometry?.coordinates || [];
    places.push({
      id: osmId != null && osmType ? `osm:${osmType}/${osmId}` : `photon:${p.osm_id || name}`,
      name,
      category: humanize(p.osm_value || p.type || ''),
      phone: p.phone || '',
      address: [p.street, p.housenumber, p.city, p.district, p.state, p.country]
        .filter(Boolean).join(', '),
      website: p.website || '',
      openingHours: p.opening_hours || '',
      mapsUrl: osmId != null && osmType ? `https://www.openstreetmap.org/${osmType}/${osmId}` : '',
      lat: Number(coords[1]) || null,
      lng: Number(coords[0]) || null,
      source: 'photon',
    });
  }
  return places;
}

// ---------------------------------------------------------------- results

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function dedupe(places) {
  const byId = new Map();
  const spots = new Set();
  for (const place of places) {
    if (!place.id || byId.has(place.id)) continue;
    if (place.lat != null && place.lng != null) {
      const key = `${norm(place.name)}@${place.lat.toFixed(4)},${place.lng.toFixed(4)}`;
      if (spots.has(key)) continue;
      spots.add(key);
    }
    byId.set(place.id, place);
  }
  return [...byId.values()];
}

// Normalize a local phone number to international form when the country is known.
export function normalizePhone(raw, countryCode = '20') {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('0')) return `+${countryCode}${digits.slice(1)}`;
  return `+${countryCode}${digits}`;
}

// ---- opening hours (pragmatic subset: days, time ranges, 24/7, "off") ----

const DAY_INDEX = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };

function parseDays(token) {
  const parts = token.split(',');
  const days = new Set();
  for (const part of parts) {
    const m = part.trim().match(/^([A-Z][a-z])(?:-([A-Z][a-z]))?$/);
    if (!m) return null;
    const start = DAY_INDEX[m[1]];
    const end = m[2] ? DAY_INDEX[m[2]] : start;
    if (start == null || end == null) return null;
    for (let d = start; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === end) break;
    }
  }
  return days.size ? days : null;
}

function parseTime(token) {
  const m = String(token).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

// Returns {open: true|false|null} for the given date; null = cannot tell.
export function isOpenAt(spec, date = new Date()) {
  const text = String(spec || '').trim();
  if (!text) return null;
  if (/^24\/7$/i.test(text)) return true;
  const day = date.getDay();
  const minutes = date.getHours() * 60 + date.getMinutes();
  let sawRule = false;
  let open = false;
  for (const rule of text.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    // "[days] times" — days part optional (applies to every day).
    const m = r.match(/^(?:([A-Za-z,\-]+)\s+)?(.+)$/);
    if (!m) continue;
    let days = null;
    let rest = m[2].trim();
    if (m[1]) {
      days = parseDays(m[1]);
      if (!days) continue;
    }
    if (/^(off|closed)$/i.test(rest)) {
      if (!days || days.has(day)) { sawRule = true; }
      continue;
    }
    for (const segment of rest.split(',')) {
      const times = segment.trim().split('-');
      if (times.length !== 2) continue;
      const start = parseTime(times[0]);
      let end = parseTime(times[1]);
      if (start == null || end == null) continue;
      sawRule = true;
      if (days && !days.has(day)) continue;
      if (end === 0) end = 1440;
      const inRange = start <= end
        ? minutes >= start && minutes < end
        : minutes >= start || minutes < end; // overnight
      if (inRange) open = true;
    }
  }
  return sawRule ? open : null;
}

export function applyFilters(places, filters = {}) {
  return places.filter((place) => {
    if (filters.phoneOnly && !place.phone) return false;
    if (filters.websiteOnly && !place.website) return false;
    if (filters.openNow) {
      const state = isOpenAt(place.openingHours);
      if (state !== true) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------- network

const NOMINATIM = 'https://nominatim.openstreetmap.org';
// Ordered by observed speed from this region. Public instances are often at
// capacity; the list is tried in order with one retry round.
const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let lastNominatim = 0;
async function nominatimGate() {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastNominatim = Date.now();
}

async function getJson(url, opts = {}, timeoutMs = 25000, outerSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (outerSignal) outerSignal.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const headers = { 'User-Agent': USER_AGENT, ...(opts.headers || {}) };
    const res = await fetch(url, { ...opts, headers, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = text.slice(0, 300);
      throw err;
    }
    try { return JSON.parse(text); } catch { throw new Error('رد غير صالح من الخدمة'); }
  } finally {
    clearTimeout(timer);
  }
}

export async function geocodeArea(area, { lang = 'ar', cache } = {}) {
  const key = `geo:${lang}:${area}`;
  const hit = cache?.get(key);
  if (hit) return hit;
  await nominatimGate();
  const url = `${NOMINATIM}/search?q=${encodeURIComponent(area)}&format=jsonv2&limit=1` +
    `&accept-language=${lang === 'en' ? 'en,ar' : 'ar,en'}`;
  const json = await getJson(url, { headers: { Accept: 'application/json' } });
  const box = parseBoundingBox(json);
  if (box) cache?.set(key, box);
  return box;
}

function postOverpass(endpoint, query, signal) {
  return getJson(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }).toString(),
  }, 60000, signal);
}

export async function overpassSearch(query, { onAttempt } = {}) {
  // Public instances are frequently at capacity, so ask the two fastest at
  // once and keep whichever answers first; the rest are the fallback.
  const racers = OVERPASS_ENDPOINTS.slice(0, 2);
  const rest = OVERPASS_ENDPOINTS.slice(2);
  const controllers = racers.map(() => new AbortController());
  try {
    onAttempt?.(racers.join(' + '), 0);
    const doc = await Promise.any(racers.map((endpoint, i) => postOverpass(endpoint, query, controllers[i].signal)));
    controllers.forEach((c) => c.abort());
    return doc;
  } catch {
    controllers.forEach((c) => c.abort());
  }
  let lastError = null;
  for (const endpoint of rest) {
    try {
      onAttempt?.(endpoint, 1);
      return await postOverpass(endpoint, query);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('تعذر الوصول لخدمة Overpass');
}

export async function photonSearch(keyword, bbox, limit, { lang = 'ar' } = {}) {
  const tagKey = Object.keys(categorySelectors(keyword))[0];
  const params = new URLSearchParams({
    q: keyword,
    limit: String(Math.min(limit, 50)),
    lang: 'default',
    bbox: `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`,
  });
  if (tagKey) params.set('osm_tag', `${tagKey}:${categorySelectors(keyword)[tagKey].split('|')[0]}`);
  const json = await getJson(`https://photon.komoot.io/api/?${params}`, {}, 30000);
  return parsePhoton(json, lang);
}

/**
 * Full search: geocode the area, then query Overpass (Photon fallback).
 * Returns { places, bbox, source, warnings }.
 */
export async function searchBusinesses({ keyword, area, limit = 100, lang = 'ar', cache, onProgress, onPartial } = {}) {
  const warnings = [];
  onProgress?.('جارٍ تحديد المنطقة…');
  const bbox = await geocodeArea(area, { lang, cache });
  if (!bbox) {
    const err = new Error('لم أجد هذه المنطقة — جرّب اسم مدينة أو حي أوضح');
    err.code = 'AREA_NOT_FOUND';
    throw err;
  }
  const latSpan = bbox.north - bbox.south;
  if (latSpan > 3) warnings.push('المنطقة واسعة جدًا؛ النتائج قد تكون غير مكتملة. جرّب مدينة أو حي.');

  const query = buildOverpassQuery(keyword, bbox, limit);
  onProgress?.('جارٍ البحث في OpenStreetMap…');
  let places = [];
  let source = 'overpass';

  // If Overpass is queued, show fast name matches from Photon meanwhile.
  let partialShown = false;
  const partialTimer = setTimeout(async () => {
    if (!onPartial) return;
    try {
      const quick = dedupe(await photonSearch(keyword, bbox, limit, { lang }));
      if (quick.length) { partialShown = true; onPartial(quick); }
    } catch { /* the full search still runs */ }
  }, 14000);

  try {
    const doc = await overpassSearch(query, {
      onAttempt: (_endpoint, round) => {
        if (round === 0) onProgress?.('جارٍ البحث في OpenStreetMap…');
        else onProgress?.('الخدمة مشغولة — إعادة المحاولة…');
      },
    });
    places = parseOverpass(doc, lang);
    clearTimeout(partialTimer);
  } catch (err) {
    clearTimeout(partialTimer);
    warnings.push('خدمة Overpass مشغولة الآن؛ استخدمت مصدرًا بديلًا (Photon) بنتائج أقل.');
    source = 'photon';
    places = await photonSearch(keyword, bbox, limit, { lang });
  }
  if (!places.length && source === 'overpass') {
    // Overpass answered but empty: try Photon before giving up.
    try {
      const alt = await photonSearch(keyword, bbox, limit, { lang });
      if (alt.length) { places = alt; source = 'photon'; }
    } catch { /* ignore */ }
  }
  return { places: dedupe(places), bbox, source, warnings, query, partialShown };
}
