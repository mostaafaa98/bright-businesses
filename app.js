import { searchBusinesses, applyFilters, isOpenAt, normalizePhone } from './osm.js';
import { downloadCsv, downloadXlsx, stamp } from './export.js';

const $ = (sel) => document.querySelector(sel);

const el = {
  form: $('#searchForm'),
  keyword: $('#keyword'),
  area: $('#area'),
  limit: $('#limit'),
  searchBtn: $('#searchBtn'),
  historyWrap: $('#historyWrap'),
  history: $('#history'),
  toolbar: $('#toolbar'),
  summary: $('#summary'),
  notice: $('#notice'),
  state: $('#state'),
  results: $('#results'),
  csvBtn: $('#csvBtn'),
  xlsxBtn: $('#xlsxBtn'),
  installBtn: $('#installBtn'),
};

const PAGE_SIZE = 30;
const HISTORY_KEY = 'bme.history.v1';
const GEO_KEY = 'bme.geo.v1';

const state = {
  places: [],
  filters: { phoneOnly: false, websiteOnly: false, openNow: false },
  query: null,
  shown: 0,
  busy: false,
  warnings: [],
};

// ------------------------------------------------------------ geo cache

const geoCache = {
  memory: new Map(),
  get(key) {
    if (this.memory.has(key)) return this.memory.get(key);
    try {
      const all = JSON.parse(localStorage.getItem(GEO_KEY) || '{}');
      const hit = all[key];
      if (hit && Date.now() - hit.at < 7 * 864e5) {
        this.memory.set(key, hit.value);
        return hit.value;
      }
    } catch { /* ignore */ }
    return null;
  },
  set(key, value) {
    this.memory.set(key, value);
    try {
      const all = JSON.parse(localStorage.getItem(GEO_KEY) || '{}');
      all[key] = { at: Date.now(), value };
      const keys = Object.keys(all);
      if (keys.length > 60) delete all[keys[0]];
      localStorage.setItem(GEO_KEY, JSON.stringify(all));
    } catch { /* ignore */ }
  },
};

// ------------------------------------------------------------- history

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
}

function pushHistory(entry) {
  const list = loadHistory().filter((h) => !(h.keyword === entry.keyword && h.area === entry.area));
  list.unshift(entry);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 8))); } catch { /* ignore */ }
  renderHistory();
}

function renderHistory() {
  const list = loadHistory();
  el.historyWrap.hidden = list.length === 0;
  el.history.textContent = '';
  for (const item of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `${item.keyword} · ${item.area}`;
    btn.addEventListener('click', () => {
      el.keyword.value = item.keyword;
      el.area.value = item.area;
      runSearch();
    });
    el.history.appendChild(btn);
  }
}

// --------------------------------------------------------------- states

function setState(kind, { title = '', message = '', retry = false } = {}) {
  if (!kind) {
    el.state.hidden = true;
    el.state.textContent = '';
    el.state.className = 'state';
    return;
  }
  el.state.hidden = false;
  el.state.className = `state ${kind === 'error' ? 'error' : ''}`;
  el.state.textContent = '';
  if (kind === 'loading') {
    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    el.state.appendChild(spinner);
  }
  const h2 = document.createElement('h2');
  h2.textContent = title;
  el.state.appendChild(h2);
  if (message) {
    const p = document.createElement('p');
    p.textContent = message;
    el.state.appendChild(p);
  }
  if (retry) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost retry';
    btn.textContent = 'حاول تاني';
    btn.addEventListener('click', () => runSearch());
    el.state.appendChild(btn);
  }
}

function setNotice(lines) {
  const items = (lines || []).filter(Boolean);
  el.notice.hidden = items.length === 0;
  el.notice.textContent = items.join(' ');
}

function setBusy(busy) {
  state.busy = busy;
  el.searchBtn.disabled = busy;
  el.searchBtn.querySelector('.btn-label').textContent = busy ? 'بيبحث…' : 'ابحث';
}

function setLoadingMessage(text) {
  if (!el.state.hidden && el.state.querySelector('.spinner')) {
    const p = el.state.querySelector('p');
    if (p) p.textContent = text;
  }
}

// -------------------------------------------------------------- results

function filtered() {
  return applyFilters(state.places, state.filters);
}

function renderSummary() {
  if (!state.query) { el.summary.hidden = true; return; }
  const list = filtered();
  el.summary.hidden = false;
  el.summary.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = String(list.length);
  const withPhone = list.filter((p) => p.phone).length;
  const phoneNote = withPhone ? ` · ${withPhone} فيهم رقم تليفون` : ' · مفيش أرقام تليفونات في النتائج دي';
  el.summary.append(strong, document.createTextNode(
    ` نتيجة لـ «${state.query.keyword}» في ${state.query.area}${phoneNote}` +
    (state.places.length !== list.length ? ` (مفلترة من ${state.places.length})` : ''),
  ));
}

function badgeFor(place) {
  const open = isOpenAt(place.openingHours);
  if (open === null) return null;
  const span = document.createElement('span');
  span.className = open ? 'badge-open' : 'badge-closed';
  span.textContent = open ? 'مفتوح الآن' : 'مغلق الآن';
  return span;
}

function card(place) {
  const article = document.createElement('article');
  article.className = 'card';

  const head = document.createElement('div');
  head.className = 'card-head';
  if (place.category) {
    const chip = document.createElement('span');
    chip.className = 'chip-cat';
    chip.textContent = place.category;
    head.appendChild(chip);
  }
  const h3 = document.createElement('h3');
  h3.textContent = place.name;
  head.appendChild(h3);
  article.appendChild(head);

  if (place.address) {
    const addr = document.createElement('p');
    addr.className = 'addr';
    addr.textContent = place.address;
    article.appendChild(addr);
  }

  if (place.openingHours) {
    const hours = document.createElement('p');
    hours.className = 'hours';
    hours.textContent = place.openingHours;
    const badge = badgeFor(place);
    if (badge) hours.appendChild(badge);
    article.appendChild(hours);
  }

  const actions = document.createElement('div');
  actions.className = 'actions';

  const intl = place.phone ? normalizePhone(place.phone) : '';
  if (intl) {
    const call = document.createElement('a');
    call.className = 'call';
    call.href = `tel:${intl}`;
    call.textContent = 'اتصال';
    actions.appendChild(call);

    const wa = document.createElement('a');
    wa.href = `https://wa.me/${intl.replace(/^\+/, '')}`;
    wa.target = '_blank';
    wa.rel = 'noopener';
    wa.textContent = 'واتساب';
    actions.appendChild(wa);

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'نسخ الرقم';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(intl);
        copy.textContent = 'تم النسخ';
        setTimeout(() => { copy.textContent = 'نسخ الرقم'; }, 1600);
      } catch {
        copy.textContent = intl;
      }
    });
    actions.appendChild(copy);
  }

  if (place.website) {
    const site = document.createElement('a');
    site.href = place.website.startsWith('http') ? place.website : `https://${place.website}`;
    site.target = '_blank';
    site.rel = 'noopener';
    site.textContent = 'الموقع';
    actions.appendChild(site);
  }

  if (place.mapsUrl) {
    const map = document.createElement('a');
    map.href = place.mapsUrl;
    map.target = '_blank';
    map.rel = 'noopener';
    map.textContent = 'على الخريطة';
    actions.appendChild(map);
  }

  article.appendChild(actions);
  return article;
}

function renderResults({ reset = true } = {}) {
  const list = filtered();
  if (reset) {
    el.results.textContent = '';
    state.shown = 0;
  }
  renderSummary();

  if (!list.length) {
    el.toolbar.hidden = false;
    setState('empty', {
      title: state.places.length ? 'مفيش نتائج بالفلتر الحالي' : 'مفيش نتائج للبحث ده',
      message: state.places.length
        ? 'جرّب تشيل الفلاتر.'
        : 'جرّب كلمة أعم («محلات» بدل اسم منتج) أو مدينة بدل الدولة.',
    });
    return;
  }
  setState(null);
  el.toolbar.hidden = false;

  const next = list.slice(state.shown, state.shown + PAGE_SIZE);
  const frag = document.createDocumentFragment();
  for (const place of next) frag.appendChild(card(place));
  el.results.appendChild(frag);
  state.shown += next.length;

  const more = el.results.querySelector('.more');
  if (more) more.remove();
  if (state.shown < list.length) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost more';
    btn.textContent = `عرض المزيد (${list.length - state.shown})`;
    btn.addEventListener('click', () => renderResults({ reset: false }));
    el.results.appendChild(btn);
  }
}

// ---------------------------------------------------------------- search

async function runSearch() {
  const keyword = el.keyword.value.trim();
  const area = el.area.value.trim();
  if (!keyword || !area || state.busy) return;

  setBusy(true);
  setNotice([]);
  const startedAt = Date.now();
  const ticker = setInterval(() => {
    const secs = Math.round((Date.now() - startedAt) / 1000);
    if (secs >= 20) setLoadingMessage(`الخدمة مزدحمة — بياخد وقت (${secs} ثانية). استنى شوية.`);
    else if (secs >= 8) setLoadingMessage(`جارٍ البحث في OpenStreetMap… (${secs} ثانية)`);
  }, 2000);
  el.toolbar.hidden = true;
  el.results.textContent = '';
  el.summary.hidden = true;
  state.places = [];
  state.query = { keyword, area };
  setState('loading', { title: 'بيبحث…', message: 'جارٍ تحديد المنطقة…' });

  try {
    const { places, warnings, source } = await searchBusinesses({
      keyword,
      area,
      limit: Number(el.limit.value),
      cache: geoCache,
      onProgress: setLoadingMessage,
      onPartial: (quick) => {
        state.places = quick;
        setNotice(['نتائج أولية سريعة — لسه بيجيب الباقي من OpenStreetMap…']);
        renderResults();
      },
    });
    state.places = places;
    state.warnings = warnings;
    const notes = [...warnings];
    if (source === 'photon') notes.push('المصدر البديل أرجع بيانات أقل تفصيلًا.');
    setNotice(notes);
    pushHistory({ keyword, area });
    const hash = `#q=${encodeURIComponent(keyword)}&a=${encodeURIComponent(area)}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    renderResults();
  } catch (err) {
    const message = err?.name === 'AbortError'
      ? 'الخدمة اتأخرت في الرد — جرّب تاني.'
      : (err?.message || 'حصل خطأ غير متوقع.');
    setState('error', { title: 'البحث ما اكتملش', message, retry: true });
  } finally {
    clearInterval(ticker);
    setBusy(false);
  }
}

// ---------------------------------------------------------------- events

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  runSearch();
});

for (const chip of document.querySelectorAll('[data-filter]')) {
  chip.addEventListener('click', () => {
    const key = chip.dataset.filter;
    state.filters[key] = !state.filters[key];
    chip.setAttribute('aria-pressed', String(state.filters[key]));
    renderResults();
  });
}

el.csvBtn.addEventListener('click', () => {
  const list = filtered();
  if (!list.length) return;
  downloadCsv(list, `businesses-${stamp()}.csv`);
});

el.xlsxBtn.addEventListener('click', () => {
  const list = filtered();
  if (!list.length) return;
  downloadXlsx(list, `businesses-${stamp()}.xlsx`);
});

// ------------------------------------------------------- install / PWA

let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  el.installBtn.hidden = false;
});

el.installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  el.installBtn.hidden = true;
});

window.addEventListener('appinstalled', () => {
  el.installBtn.hidden = true;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline shell is optional */ });
  });
}

// ----------------------------------------------------------- boot

function boot() {
  renderHistory();
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const q = params.get('q');
  const a = params.get('a');
  if (q && a) {
    el.keyword.value = q;
    el.area.value = a;
    runSearch();
  } else {
    setState('empty', {
      title: 'ابدأ بحث',
      message: 'اكتب النشاط والمكان. مثال: «خيوط» في «الجيزة».',
    });
    el.state.querySelector('h2').textContent = 'ابدأ بحث';
  }
}

boot();
