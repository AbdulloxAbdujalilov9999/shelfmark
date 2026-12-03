(function () {
'use strict';
const { h, render } = preact;
const { useState, useEffect, useRef, useMemo, useCallback } = preactHooks;
const html = htm.bind(h);

/* ---------- constants ---------- */
const STATUSES = [
  { id: 'reading', label: 'Reading', short: 'Reading', color: 'var(--st-reading)' },
  { id: 'want', label: 'Want to read', short: 'Want to read', color: 'var(--st-want)' },
  { id: 'finished', label: 'Finished', short: 'Finished', color: 'var(--st-finished)' },
  { id: 'paused', label: 'Paused', short: 'Paused', color: 'var(--st-paused)' },
  { id: 'dnf', label: 'Did not finish', short: 'Didn’t finish', color: 'var(--st-dnf)' },
];
const ST = Object.fromEntries(STATUSES.map(s => [s.id, s]));
const FORMATS = [ { id: 'paper', label: 'Print' }, { id: 'ebook', label: 'E-book' }, { id: 'audio', label: 'Audiobook' } ];
const PALETTE = ['#2F4858', '#7A2E3A', '#1F5F55', '#B07A2A', '#3B3F7A', '#6B4E3D', '#8C3B2E', '#2E5E8C', '#55652B', '#8E4870', '#1E3A34', '#A9542B'];
const SORTS = [
  { id: 'updated', label: 'Recently updated' },
  { id: 'added', label: 'Recently added' },
  { id: 'title', label: 'Title A–Z' },
  { id: 'author', label: 'Author A–Z' },
  { id: 'rating', label: 'Highest rated' },
  { id: 'finished', label: 'Date finished' },
  { id: 'progress', label: 'Progress' },
];
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- utils ---------- */
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const thisYear = () => new Date().getFullYear();
const uid = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toInt = v => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : null; };
const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
// Uzbek/Russian Cyrillic -> Uzbek Latin, so "Яшамоқ" finds "Yashamoq" and "bakhtiyor" finds "Baxtiyor"
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };
const norm = s => String(s || '').toLowerCase().replace(/[а-яёўқғҳ]/g, c => CYR[c] ?? c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ʻʼ'’`‘]/g, '').replace(/kh/g, 'x').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const parseDate = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = s => { const d = parseDate(s); return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const fmtNum = n => Number(n || 0).toLocaleString();
const plural = (n, one, many) => n === 1 ? one : (many || one + 's');
const total = b => b.pages > 0 ? b.pages : 100;
const unit = b => b.pages > 0 ? 'p' : '%';
const pct = b => b.status === 'finished' ? 100 : clamp(Math.round((b.progress || 0) / total(b) * 100), 0, 100);
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

function cleanBook(b) {
  const out = {
    id: b.id || uid(),
    title: String(b.title || 'Untitled').trim().slice(0, 300),
    author: String(b.author || '').trim().slice(0, 200),
    pages: toInt(b.pages) > 0 ? toInt(b.pages) : null,
    year: toInt(b.year),
    isbn: String(b.isbn || '').slice(0, 20),
    format: FORMATS.some(f => f.id === b.format) ? b.format : 'paper',
    status: ST[b.status] ? b.status : 'want',
    progress: Math.max(0, toInt(b.progress) || 0),
    startDate: /^\d{4}-\d\d-\d\d$/.test(b.startDate || '') ? b.startDate : '',
    finishDate: /^\d{4}-\d\d-\d\d$/.test(b.finishDate || '') ? b.finishDate : '',
    rating: clamp(Math.round((Number(b.rating) || 0) * 2) / 2, 0, 5),
    tags: Array.isArray(b.tags) ? [...new Set(b.tags.map(t => String(t).trim()).filter(Boolean))].slice(0, 20) : [],
    notes: String(b.notes || '').slice(0, 60000),
    quotes: Array.isArray(b.quotes) ? b.quotes.filter(q => q && q.text).map(q => ({ id: q.id || uid(), text: String(q.text).slice(0, 4000), page: toInt(q.page), at: q.at || today() })).slice(0, 300) : [],
    log: Array.isArray(b.log) ? b.log.filter(l => l && l.d).map(l => ({ d: l.d, p: Math.max(0, toInt(l.p) || 0) })).slice(-400) : [],
    favorite: !!b.favorite,
    cover: typeof b.cover === 'string' && b.cover.startsWith('data:image/') && b.cover.length < 200000 ? b.cover : '',
    coverColor: Number.isInteger(b.coverColor) ? b.coverColor : null,
    coverUrl: /^https:\/\/[^\s"'<>]+$/.test(b.coverUrl || '') ? b.coverUrl.slice(0, 500) : '',
    description: String(b.description || '').slice(0, 1200),
    addedAt: b.addedAt || new Date().toISOString(),
    updatedAt: b.updatedAt || new Date().toISOString(),
  };
  if (out.pages && out.progress > out.pages) out.progress = out.pages;
  return out;
}

/* ---------- local persistence (IndexedDB, localStorage fallback) ---------- */
const IDB = {
  db: null,
  open() {
    return new Promise(resolve => {
      try {
        const req = indexedDB.open('shelfmark', 1);
        req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
        req.onsuccess = () => { this.db = req.result; resolve(true); };
        req.onerror = () => resolve(false);
        req.onblocked = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  },
  get(k) {
    if (!this.db) return Promise.resolve(ls.get('shelfmark.kv.' + k, undefined));
    return new Promise(resolve => {
      try { const r = this.db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(undefined); }
      catch (e) { resolve(undefined); }
    });
  },
  set(k, v) {
    if (!this.db) return Promise.resolve(ls.set('shelfmark.kv.' + k, v));
    return new Promise(resolve => {
      try { const tx = this.db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => resolve(true); tx.onerror = () => resolve(false); tx.onabort = () => resolve(false); }
      catch (e) { resolve(false); }
    });
  },
};

/* ---------- store: local-first, optional Supabase sync ---------- */
const CFG = window.SHELFMARK_CONFIG || {};
const SYNC_ENABLED = !!(CFG.supabaseUrl && CFG.supabaseKey);
const SETTINGS_ID = '__settings';
const Store = {
  loaded: false,
  books: {},            // id -> book (or tombstone {id, deleted:true, updatedAt})
  meta: { dirty: [], lastPull: null, userId: null, lastSync: null },
  listeners: new Set(),
  sb: null, session: null,
  sync: 'local',        // local | idle | busy | offline | error
  syncError: '',
  emit() { this.listeners.forEach(fn => fn()); },
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  list() { return Object.values(this.books).filter(b => b && !b.deleted && b.id !== SETTINGS_ID); },
  get settings() { const s = this.books[SETTINGS_ID]; return s && !s.deleted ? s : { goals: {} }; },
  get user() { return this.session ? this.session.user : null; },

  async init() {
    await IDB.open();
    const [books, meta] = await Promise.all([IDB.get('books'), IDB.get('meta')]);
    // migrate from the first single-page version if present
    const legacy = ls.get('shelfmark.books.v1', null);
    this.books = books && typeof books === 'object' ? books : (legacy && typeof legacy === 'object' ? legacy : {});
    if (meta && typeof meta === 'object') this.meta = Object.assign(this.meta, meta);
    if (!books && legacy) { this.meta.dirty = Object.keys(this.books); this.persist(); }
    this.loaded = true;
    this.emit();
    if (SYNC_ENABLED) this.initSync();
  },
  persistTimer: null,
  persist() {
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(async () => {
      const ok = await IDB.set('books', this.books);
      await IDB.set('meta', this.meta);
      if (!ok) toast('This device is out of storage space. Remove some cover photos or download a backup.');
    }, 120);
  },
  markDirty(id) {
    if (!this.meta.dirty.includes(id)) this.meta.dirty.push(id);
    this.persist();
    this.schedulePush();
  },
  put(book) {
    const clean = cleanBook(Object.assign({}, book, { updatedAt: new Date().toISOString() }));
    this.books = Object.assign({}, this.books, { [clean.id]: clean });
    this.emit();
    this.markDirty(clean.id);
    return Promise.resolve();
  },
  patch(id, changes) {
    const cur = this.books[id];
    if (!cur || cur.deleted) return Promise.resolve();
    return this.put(Object.assign({}, cur, changes));
  },
  remove(id) {
    this.books = Object.assign({}, this.books, { [id]: { id, deleted: true, updatedAt: new Date().toISOString() } });
    this.emit();
    this.markDirty(id);
    return Promise.resolve();
  },
  async putMany(list, onProgress) {
    const now = Date.now();
    const next = Object.assign({}, this.books);
    const items = list.map((b, i) => cleanBook(Object.assign({}, b, { updatedAt: new Date(now + i).toISOString() })));
    items.forEach(b => { next[b.id] = b; if (!this.meta.dirty.includes(b.id)) this.meta.dirty.push(b.id); });
    this.books = next; this.emit(); this.persist(); this.schedulePush(200);
    onProgress && onProgress(items.length);
    return items.length;
  },
  setGoal(year, n) {
    const s = Object.assign({ id: SETTINGS_ID, goals: {} }, this.settings);
    const goals = Object.assign({}, s.goals || {});
    if (n > 0) goals[year] = n; else delete goals[year];
    this.books = Object.assign({}, this.books, { [SETTINGS_ID]: { id: SETTINGS_ID, goals, updatedAt: new Date().toISOString() } });
    this.emit();
    this.markDirty(SETTINGS_ID);
  },

  /* ----- sync ----- */
  initSync() {
    if (!window.supabase || !window.supabase.createClient) { this.sync = 'error'; this.syncError = 'Sync library failed to load.'; this.emit(); return; }
    this.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'shelfmark-auth' } });
    this.sb.auth.getSession().then(({ data }) => this.onSession(data.session));
    this.sb.auth.onAuthStateChange((evt, session) => { if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'TOKEN_REFRESHED' || evt === 'USER_UPDATED') this.onSession(session); });
    window.addEventListener('online', () => this.syncNow());
    window.addEventListener('offline', () => { if (this.session) { this.sync = 'offline'; this.emit(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.syncNow(); });
    setInterval(() => { if (document.visibilityState === 'visible') this.syncNow(); }, 90000);
  },
  onSession(session) {
    const prevUser = this.session && this.session.user && this.session.user.id;
    this.session = session || null;
    const uid = session && session.user ? session.user.id : null;
    if (!uid) { this.sync = 'local'; this.teardownRealtime(); this.emit(); return; }
    if (prevUser === uid && this.channel) { this.emit(); return; }
    if (this.meta.userId && this.meta.userId !== uid) {
      // a different account signed in on this device: start from that account's shelf
      this.books = {}; this.meta = { dirty: [], lastPull: null, userId: uid, lastSync: null };
    } else if (!this.meta.userId) {
      // first sign-in on this device: upload everything saved locally into the account
      this.meta.userId = uid;
      this.meta.lastPull = null;
      Object.keys(this.books).forEach(id => { if (!this.meta.dirty.includes(id)) this.meta.dirty.push(id); });
    }
    this.persist();
    this.setupRealtime(uid);
    this.syncNow();
  },
  channel: null,
  setupRealtime(uid) {
    this.teardownRealtime();
    try {
      this.channel = this.sb.channel('books-' + uid)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'books', filter: 'user_id=eq.' + uid }, () => this.schedulePull())
        .subscribe();
    } catch (e) { this.channel = null; }
  },
  teardownRealtime() { if (this.channel && this.sb) { try { this.sb.removeChannel(this.channel); } catch (e) {} } this.channel = null; },
  pushTimer: null, pullTimer: null, running: null, again: false,
  schedulePush(ms = 1200) { if (!this.session) return; clearTimeout(this.pushTimer); this.pushTimer = setTimeout(() => this.syncNow(), ms); },
  schedulePull() { clearTimeout(this.pullTimer); this.pullTimer = setTimeout(() => this.syncNow(), 500); },
  async syncNow() {
    if (!this.sb || !this.session) return;
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      do {
        this.again = false;
        if (!navigator.onLine) { this.sync = 'offline'; this.emit(); break; }
        this.sync = 'busy'; this.emit();
        try { await this.push(); await this.pull(); this.sync = 'idle'; this.syncError = ''; this.meta.lastSync = new Date().toISOString(); this.persist(); }
        catch (e) {
          const msg = (e && e.message) || '';
          if (/JWT|token|auth/i.test(msg) && !/fetch/i.test(msg)) { this.sync = 'error'; this.syncError = 'Your session expired. Sign in again to keep syncing.'; }
          else if (!navigator.onLine || /fetch|network/i.test(msg)) this.sync = 'offline';
          else { this.sync = 'error'; this.syncError = msg || 'Sync failed.'; }
          this.emit();
          break;
        }
        this.emit();
      } while (this.again);
      this.running = null;
    })();
    return this.running;
  },
  async push() {
    const uid = this.session.user.id;
    const ids = this.meta.dirty.slice();
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50).filter(id => this.books[id]);
      if (!chunk.length) continue;
      const sent = {};
      const rows = chunk.map(id => { const b = this.books[id]; sent[id] = b.updatedAt; return { user_id: uid, id, data: b, deleted: !!b.deleted, client_updated_at: b.updatedAt || new Date().toISOString() }; });
      const { error } = await this.sb.from('books').upsert(rows, { onConflict: 'user_id,id' });
      if (error) throw error;
      this.meta.dirty = this.meta.dirty.filter(id => !(id in sent) || (this.books[id] && this.books[id].updatedAt !== sent[id]));
    }
    // ids that were dirty but no longer exist locally
    this.meta.dirty = this.meta.dirty.filter(id => this.books[id]);
  },
  async pull() {
    const since = this.meta.lastPull ? new Date(new Date(this.meta.lastPull).getTime() - 5000).toISOString() : '1970-01-01T00:00:00Z';
    let from = 0, maxSeen = this.meta.lastPull, changed = false;
    for (;;) {
      const { data, error } = await this.sb.from('books').select('id,data,deleted,client_updated_at,server_updated_at').gt('server_updated_at', since).order('server_updated_at', { ascending: true }).range(from, from + 499);
      if (error) throw error;
      const next = Object.assign({}, this.books);
      for (const r of data) {
        const local = next[r.id];
        const remoteAt = r.client_updated_at;
        if (!local || !local.updatedAt || new Date(remoteAt) > new Date(local.updatedAt)) {
          next[r.id] = r.deleted ? { id: r.id, deleted: true, updatedAt: remoteAt } : Object.assign({}, r.data, { id: r.id, updatedAt: remoteAt });
          this.meta.dirty = this.meta.dirty.filter(x => x !== r.id);
          changed = true;
        }
        if (!maxSeen || r.server_updated_at > maxSeen) maxSeen = r.server_updated_at;
      }
      this.books = next;
      if (data.length < 500) break;
      from += 500;
    }
    this.meta.lastPull = maxSeen;
    if (changed) { this.persist(); this.emit(); }
  },
  async signIn(email, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  },
  async signUp(email, password) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
    if (error) throw error;
    if (!data.session) {
      const r = await this.sb.auth.signInWithPassword({ email, password });
      if (r.error) throw Object.assign(new Error('confirm'), { confirm: true });
    }
  },
  async signOut(keepLocal) {
    await this.syncNow().catch(() => {});
    await this.sb.auth.signOut().catch(() => {});
    if (!keepLocal) { this.books = {}; }
    this.meta = { dirty: keepLocal ? Object.keys(this.books) : [], lastPull: null, userId: null, lastSync: null };
    this.persist(); this.emit();
  },
};

function useStore() {
  const [, force] = useState(0);
  useEffect(() => Store.subscribe(() => force(x => x + 1)), []);
  return Store;
}

/* ---------- book logic ---------- */
function withStatus(b, status) {
  const n = Object.assign({}, b, { status });
  const t = today();
  if (status === 'reading') {
    if (!n.startDate) n.startDate = t;
    if (b.status === 'finished' || b.status === 'dnf') n.finishDate = '';
    if (b.status === 'finished') n.progress = 0;
  } else if (status === 'finished') {
    n.finishDate = n.finishDate || t;
    if (!n.startDate) n.startDate = n.finishDate;
    if (n.pages) n.progress = n.pages;
    n.log = addLog(n.log, n.finishDate, n.pages || n.progress || 0);
  } else if (status === 'dnf') {
    if (!n.finishDate) n.finishDate = t;
  } else if (status === 'want') {
    // keep everything; it's just back on the list
  }
  return n;
}
function addLog(log, d, p) {
  const L = (log || []).slice();
  const last = L[L.length - 1];
  if (last && last.d === d) L[L.length - 1] = { d, p }; else L.push({ d, p });
  L.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  return L.slice(-400);
}
function withProgress(b, page) {
  const p = clamp(Math.round(page), 0, total(b));
  const n = Object.assign({}, b, { progress: p, log: addLog(b.log, today(), p) });
  if (n.status === 'want' || n.status === 'paused') n.status = 'reading';
  if (!n.startDate) n.startDate = today();
  return n;
}
/** Page-read events derived from the progress log (+ finish fallback). */
function pageEvents(b) {
  const ev = [];
  if (!b.pages && !(b.log && b.log.length)) return ev;
  let prev = 0;
  (b.log || []).forEach(l => { const d = l.p - prev; if (d > 0) ev.push({ d: l.d, n: d }); prev = Math.max(prev, l.p); });
  if (b.status === 'finished' && b.pages && prev < b.pages && b.finishDate) ev.push({ d: b.finishDate, n: b.pages - prev });
  return ev;
}

/* ---------- offline catalog ---------- */
let CATALOG = [];
fetch('/catalog.json').then(r => r.ok ? r.json() : []).then(rows => {
  CATALOG = rows.map(([title, author, year, pages, genre]) => ({ title, author, year, pages, genres: genre ? [genre] : [], nt: norm(title), na: norm(author) }));
}).catch(() => {});

function scoreMatch(q, nt, na) {
  if (!q) return 0;
  const toks = q.split(' ');
  const tw = nt.split(' '), aw = na.split(' ');
  let s = 0;
  for (const t of toks) {
    if (tw.some(w => w.startsWith(t))) s += 10;
    else if (aw.some(w => w.startsWith(t))) s += 6;
    else if (nt.includes(t)) s += 4;
    else return 0;
  }
  if (nt.startsWith(q)) s += 30;
  else if (nt.includes(q)) s += 12;
  s -= Math.min(10, Math.abs(nt.length - q.length) / 6);
  return s;
}
function searchCatalog(qraw, limit = 6) {
  const q = norm(qraw);
  if (q.length < 2) return [];
  return CATALOG.map(b => [scoreMatch(q, b.nt, b.na), b]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1]);
}

/* ---------- live book search: Open Library + Google Books ---------- */
const httpsUrl = u => typeof u === 'string' && /^https?:\/\//.test(u) ? u.replace(/^http:\/\//, 'https://') : '';
const Online = {
  cache: new Map(),
  async openLibrary(q, signal, limit = 8) {
    const url = 'https://openlibrary.org/search.json?limit=' + limit + '&fields=key,title,author_name,first_publish_year,number_of_pages_median,cover_i,subject,isbn&q=' + encodeURIComponent(q);
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error('ol ' + r.status);
    const j = await r.json();
    return (j.docs || []).filter(d => d.title).map(d => ({
      title: d.title, author: (d.author_name || []).slice(0, 2).join(', '), year: d.first_publish_year || null,
      pages: d.number_of_pages_median || null, genres: (d.subject || []).filter(s => s.length < 28 && !/fiction in|accessible|protected|nyt:|\d/i.test(s)).slice(0, 2),
      coverUrl: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg' : '', isbn: (d.isbn || []).find(x => x.length === 13) || '', source: 'ol',
    }));
  },
  async google(q, signal, limit = 8, lang) {
    const r = await fetch('https://www.googleapis.com/books/v1/volumes?printType=books&maxResults=' + limit + (lang ? '&langRestrict=' + lang : '') + '&q=' + encodeURIComponent(q), { signal });
    if (!r.ok) throw new Error('gb ' + r.status);
    const j = await r.json();
    return (j.items || []).map(it => it.volumeInfo || {}).filter(v => v.title).map(v => ({
      title: v.subtitle && v.title.length < 40 ? v.title : v.title, author: (v.authors || []).slice(0, 2).join(', '), year: toInt((v.publishedDate || '').slice(0, 4)),
      pages: v.pageCount || null, genres: (v.categories || []).slice(0, 2), blurb: (v.description || '').replace(/<[^>]+>/g, '').split(/(?<=\.)\s/)[0].slice(0, 240),
      coverUrl: httpsUrl(v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)).replace('&edge=curl', ''),
      isbn: ((v.industryIdentifiers || []).find(x => x.type === 'ISBN_13') || {}).identifier || '', source: 'gb',
    }));
  },
  key: b => norm(b.title).split(' ').slice(0, 5).join(' ') + '|' + norm(b.author).split(' ').pop(),
  async search(q, signal) {
    const k = norm(q);
    if (this.cache.has(k)) return this.cache.get(k);
    const [ol, gb, uz] = await Promise.allSettled([this.openLibrary(q, signal), this.google(q, signal), this.google(q, signal, 5, 'uz')]);
    if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    const a = ol.status === 'fulfilled' ? ol.value : [], g = [...(uz.status === 'fulfilled' ? uz.value : []), ...(gb.status === 'fulfilled' ? gb.value : [])];
    if (ol.status === 'rejected' && gb.status === 'rejected') throw new Error('offline');
    // merge: Open Library order first, fill gaps (pages, cover, blurb) from Google
    const out = [], idx = new Map();
    for (const b of [...a, ...g]) {
      const kk = this.key(b);
      if (idx.has(kk)) { const e = idx.get(kk); e.pages = e.pages || b.pages; e.coverUrl = e.coverUrl || b.coverUrl; e.blurb = e.blurb || b.blurb; e.year = e.year && b.year ? Math.min(e.year, b.year) : e.year || b.year; e.isbn = e.isbn || b.isbn; if (!e.genres.length) e.genres = b.genres; continue; }
      const c = Object.assign({ blurb: '' }, b); idx.set(kk, c); out.push(c);
    }
    const res = out.slice(0, 8);
    this.cache.set(k, res);
    return res;
  },
  async covers(title, author) {
    const q = title + (author ? ' ' + author : '');
    const [ol, gb] = await Promise.allSettled([this.openLibrary(q, null, 12), this.google(q, null, 10)]);
    const urls = [];
    [ol, gb].forEach(r => { if (r.status === 'fulfilled') r.value.forEach(b => { if (b.coverUrl && !urls.includes(b.coverUrl)) urls.push(b.coverUrl); }); });
    return urls.slice(0, 12);
  },
  // fill in a cover / details for a book picked from the offline catalog
  async enrich(b) {
    try { const list = await this.search(b.title + ' ' + (b.author || ''), null); const m = list.find(x => this.key(x) === this.key(b)) || list[0]; return m || null; } catch (e) { return null; }
  },
};


/* ---------- toasts ---------- */
let toastSet = null;
function toast(msg, action, ms = 4500) {
  if (!toastSet) return;
  const id = uid();
  toastSet(list => [...list.slice(-2), { id, msg, action }]);
  setTimeout(() => toastSet(list => list.filter(t => t.id !== id)), ms);
}
function Toasts() {
  const [list, setList] = useState([]);
  useEffect(() => { toastSet = setList; return () => { toastSet = null; }; }, []);
  return html`<div class="toasts" role="status" aria-live="polite">
    ${list.map(t => html`<div class="toast" key=${t.id}><p>${t.msg}</p>${t.action && html`<button onClick=${() => { t.action.fn(); setList(l => l.filter(x => x.id !== t.id)); }}>${t.action.label}</button>`}</div>`)}
  </div>`;
}

/* ---------- icons ---------- */
const I = {
  search: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  plus: html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  x: html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  grid: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="6.5" height="9" rx="1"/><rect x="13.5" y="4" width="6.5" height="9" rx="1"/><path d="M4 17h6.5M13.5 17H20M4 20h6.5M13.5 20H20" stroke-linecap="round"/></svg>`,
  list: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><rect x="3.5" y="4.5" width="3" height="3" rx=".5"/><rect x="3.5" y="10.5" width="3" height="3" rx=".5"/><rect x="3.5" y="16.5" width="3" height="3" rx=".5"/></svg>`,
  heart: (on) => html`<svg width="18" height="18" viewBox="0 0 24 24" fill=${on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20s-7-4.4-9.2-9C1.4 8 3.3 4.5 6.8 4.5c2 0 3.4 1.1 5.2 3 1.8-1.9 3.2-3 5.2-3 3.5 0 5.4 3.5 4 6.5C19 15.6 12 20 12 20z"/></svg>`,
  books: html`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM10 19V7a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1z"/><path d="m15.5 6.6 2.8-.8a1 1 0 0 1 1.2.7l3 11.2a1 1 0 0 1-.7 1.2l-2.8.8a1 1 0 0 1-1.2-.7l-3-11.2a1 1 0 0 1 .7-1.2z"/></svg>`,
  chart: html`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/></svg>`,
  sparkle: html`<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 2.5zM18.5 15l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z"/></svg>`,
  trash: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
  copy: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>`,
  edit: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>`,
  star: html`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>`,
  camera: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
};
const Mark = html`<svg class="brand-mark" viewBox="0 0 26 30" aria-hidden="true"><rect x="1" y="1" width="20" height="28" rx="2.5" fill="var(--accent)"/><rect x="1" y="1" width="3.5" height="28" rx="1.5" fill="rgba(0,0,0,.2)"/><path d="M14 1h6v13l-3-2.4L14 14z" fill="var(--gold)"/></svg>`;

/* ---------- small components ---------- */
const badCovers = new Set();
function Cover({ book, cls = '' }) {
  const [, force] = useState(0);
  if (book.cover) return html`<div class=${'cover ' + cls}><img src=${book.cover} alt="" loading="lazy" /></div>`;
  const hsh = hash((book.title || '') + '|' + (book.author || ''));
  const color = PALETTE[Number.isInteger(book.coverColor) ? book.coverColor % PALETTE.length : hsh % PALETTE.length];
  const v = (hsh >> 4) % 4;
  const url = book.coverUrl && !badCovers.has(book.coverUrl) ? book.coverUrl : '';
  return html`<div class=${'cover ' + cls} aria-hidden="true">
    <div class=${'gen v' + v} style=${'background:' + color}>
      <div class="gt">${book.title || 'Untitled'}</div>
      <div class="ga">${book.author || ''}</div>
    </div>
    ${url && html`<img key=${url} class="fade" src=${url} alt="" loading="lazy" referrerpolicy="no-referrer"
      onLoad=${e => { const im = e.currentTarget; if (im.naturalWidth < 20) { badCovers.add(url); force(x => x + 1); } else im.classList.add('on'); }}
      onError=${() => { badCovers.add(url); force(x => x + 1); }} />`}
  </div>`;
}
function StatusPill({ status }) {
  const s = ST[status]; if (!s) return null;
  return html`<span class="pill" style=${'--c:' + s.color}>${s.short}</span>`;
}
function Stars({ value = 0, onChange, size }) {
  const ref = useRef();
  const [hover, setHover] = useState(null);
  const shown = hover != null ? hover : value;
  const fromEvent = e => { const r = ref.current.getBoundingClientRect(); return clamp(Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2, 0.5, 5); };
  const star5 = Array.from({ length: 5 }, (_, i) => html`<span key=${i} style="display:contents">${I.star}</span>`);
  const props = onChange ? {
    role: 'slider', tabIndex: 0, 'aria-label': 'Rating', 'aria-valuemin': 0, 'aria-valuemax': 5, 'aria-valuenow': value, 'aria-valuetext': value ? value + ' out of 5 stars' : 'Not rated',
    onPointerMove: e => { if (e.pointerType === 'mouse') setHover(fromEvent(e)); },
    onPointerLeave: () => setHover(null),
    onClick: e => { const v = fromEvent(e); onChange(v === value ? 0 : v); setHover(null); },
    onKeyDown: e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(clamp(value + 0.5, 0, 5)); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(clamp(value - 0.5, 0, 5)); }
      if (e.key === 'Delete' || e.key === 'Backspace' || e.key === '0') onChange(0);
    },
  } : { 'aria-label': value ? value + ' out of 5 stars' : 'Not rated', role: 'img' };
  return html`<span ref=${ref} class=${'stars ' + (onChange ? 'interactive' : '') + (size ? ' ' + size : '')} ...${props}>
    <span class="layer bg">${star5}</span>
    <span class="layer fg" style=${'width:' + (shown / 5 * 100) + '%'}>${star5}</span>
  </span>`;
}
function Modal({ onClose, kind = '', size = '', label, children }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return html`<div class=${'overlay ' + kind} onMouseDown=${e => { if (e.target === e.currentTarget) onClose(); }}>
    <div class=${'sheet ' + size} role="dialog" aria-modal="true" aria-label=${label}>${children}</div>
  </div>`;
}
function ConfirmButton({ label, confirmLabel, onConfirm, cls = 'btn danger' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);
  return html`<button type="button" class=${cls} onClick=${() => armed ? onConfirm() : setArmed(true)}>${I.trash} ${armed ? confirmLabel : label}</button>`;
}
function GoalRing({ done, goal, size = 76 }) {
  const r = 32, c = 2 * Math.PI * r;
  const frac = goal ? Math.min(1, done / goal) : 0;
  return html`<svg class="ring" viewBox="0 0 76 76" style=${'width:' + size + 'px;height:' + size + 'px'} role="img" aria-label=${goal ? done + ' of ' + goal + ' books' : 'No goal set'}>
    <circle class="track" cx="38" cy="38" r=${r} />
    <circle class="val" cx="38" cy="38" r=${r} stroke-dasharray=${c} stroke-dashoffset=${c * (1 - frac)} transform="rotate(-90 38 38)" />
    <text x="38" y="43" text-anchor="middle">${goal ? Math.round(frac * 100) + '%' : '—'}</text>
  </svg>`;
}

/* ---------- autocomplete ---------- */
function TitleAutocomplete({ value, onInput, onPick, books, onOpenExisting, autoFocus }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [web, setWeb] = useState({ q: '', items: [], state: 'idle' });
  const ctl = useRef(null);
  const inputRef = useRef();
  useEffect(() => { if (autoFocus && inputRef.current) setTimeout(() => inputRef.current && inputRef.current.focus(), 60); }, []);
  const q = value.trim();
  const local = useMemo(() => searchCatalog(q, 5), [q, CATALOG.length]);
  const shelf = useMemo(() => {
    const nq = norm(q); if (nq.length < 2) return [];
    return books.map(b => [scoreMatch(nq, norm(b.title), norm(b.author)), b]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
  }, [q, books]);

  useEffect(() => {
    if (q.length < 2) { if (ctl.current) ctl.current.abort(); setWeb({ q: '', items: [], state: 'idle' }); return; }
    if (web.q === q && web.state !== 'error') return;
    const t = setTimeout(() => {
      if (ctl.current) ctl.current.abort();
      const c = new AbortController(); ctl.current = c;
      setWeb(w => ({ q, items: w.q && q.startsWith(w.q) ? w.items : [], state: 'loading' }));
      Online.search(q, c.signal).then(items => { if (!c.signal.aborted) setWeb({ q, items, state: 'done' }); })
        .catch(e => { if (!c.signal.aborted && e.name !== 'AbortError') setWeb({ q, items: [], state: 'error' }); });
    }, 320);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => () => ctl.current && ctl.current.abort(), []);

  // local catalog first (instant), then live results that aren't duplicates
  const webItems = useMemo(() => {
    const seen = new Set(local.map(Online.key));
    return web.items.filter(b => !seen.has(Online.key(b)));
  }, [web, local]);
  // enrich local hits with covers from live results when they match
  const localItems = useMemo(() => {
    const m = new Map(web.items.map(b => [Online.key(b), b]));
    return local.map(b => { const w = m.get(Online.key(b)); return w ? Object.assign({}, b, { coverUrl: w.coverUrl, isbn: w.isbn, blurb: w.blurb || '' }) : b; });
  }, [local, web]);

  const items = [];
  shelf.forEach(b => items.push({ kind: 'shelf', b }));
  localItems.forEach(b => items.push({ kind: 'cat', b }));
  webItems.forEach(b => items.push({ kind: 'web', b }));
  const visible = open && q.length >= 2;
  const loading = web.state === 'loading';

  const choose = it => {
    if (!it) return;
    if (it.kind === 'shelf') { setOpen(false); onOpenExisting(it.b); return; }
    onPick(it.b); setOpen(false); setActive(-1);
  };
  const onKey = e => {
    if (!visible) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(-1, a - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(items[active]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
  };
  const sub = b => [b.author, b.year && b.year > 0 ? b.year : '', b.pages ? b.pages + ' pages' : ''].filter(Boolean).join(' · ');
  const bookRow = (it) => { const i = items.indexOf(it); return html`<button type="button" class="ac-item" role="option" aria-selected=${active === i} onMouseDown=${e => e.preventDefault()} onClick=${() => choose(it)} onMouseEnter=${() => setActive(i)}>
    <${Cover} book=${it.b} cls="tiny" /><span class="txt"><span class="t">${it.b.title}</span><span class="s">${it.kind === 'shelf' ? (ST[it.b.status] ? ST[it.b.status].label : '') + ' · open' : sub(it.b)}</span></span></button>`; };

  return html`<div class="ac">
    <input ref=${inputRef} id="f-title" class="input" autocomplete="off" spellcheck="false" placeholder="Start typing a title or author…" value=${value}
      role="combobox" aria-expanded=${visible} aria-autocomplete="list"
      onInput=${e => { onInput(e.target.value); setOpen(true); setActive(-1); }}
      onFocus=${() => setOpen(true)} onBlur=${() => setTimeout(() => setOpen(false), 120)} onKeyDown=${onKey} />
    ${visible && (items.length > 0 || loading || web.state !== 'idle') && html`<div class="ac-list" role="listbox">
      ${shelf.length > 0 && html`<div class="ac-group">Already on your shelf</div>`}
      ${items.filter(i => i.kind === 'shelf').map(bookRow)}
      ${(localItems.length > 0 || webItems.length > 0) && html`<div class="ac-group">Suggestions</div>`}
      ${items.filter(i => i.kind === 'cat').map(bookRow)}
      ${items.filter(i => i.kind === 'web').map(bookRow)}
      ${loading && html`<div class="ac-loading"><span class="spinner"></span>Searching millions of books…</div>`}
      ${web.q === q && web.state === 'error' && html`<div class="ac-loading">Online search isn’t reachable right now. You can still type the details yourself.</div>`}
      ${web.q === q && web.state === 'done' && items.length === 0 && html`<div class="ac-loading">No matching books found. Check the spelling, or fill in the details yourself.</div>`}
    </div>`}
  </div>`;
}

/* ---------- cover upload ---------- */
function readCover(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Choose an image file.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const W = 360, H = 540;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      const s = Math.max(W / img.width, H / img.height);
      const w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(url);
      let q = 0.82, out = c.toDataURL('image/jpeg', q);
      while (out.length > 150000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image couldn’t be read.')); };
    img.src = url;
  });
}

/* ---------- book form ---------- */
function BookForm({ initial, onClose, onSaved, books, onOpenExisting }) {
  const editing = !!(initial && initial.id && Store.books[initial.id]);
  const [f, setF] = useState(() => Object.assign({
    title: '', author: '', pages: '', year: '', format: 'paper', status: 'reading', progress: '', startDate: today(), finishDate: '', rating: 0, tags: [], notes: '', cover: '', coverUrl: '', isbn: '', coverColor: null, description: '',
  }, initial || {}, initial ? { pages: initial.pages || '', year: initial.year || '', progress: initial.progress || '' } : {}));
  const [picked, setPicked] = useState(false);
  const [tagText, setTagText] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef();
  const set = (k, v) => setF(o => Object.assign({}, o, { [k]: v }));

  const pick = b => {
    setF(o => {
      const base = (o.tags || []).filter(t => !(o._auto || []).includes(t));
      const genres = (b.genres || []).filter(g => !base.includes(g));
      return Object.assign({}, o, {
        title: b.title, author: b.author || o.author, pages: b.pages || o.pages, year: b.year || o.year,
        tags: [...base, ...genres].slice(0, 10), _auto: genres, description: b.blurb || '', coverUrl: b.coverUrl || '', isbn: b.isbn || '',
      });
    });
    setPicked(true);
    if (!b.coverUrl || !b.pages) Online.enrich(b).then(m => {
      if (!m) return;
      setF(o => o.title !== b.title ? o : Object.assign({}, o, { coverUrl: o.coverUrl || m.coverUrl || '', pages: o.pages || m.pages || '', description: o.description || m.blurb || '', isbn: o.isbn || m.isbn || '' }));
    });
  };
  const [coverChoices, setCoverChoices] = useState(null);
  const findCovers = () => {
    if (!f.title.trim()) { setErr('Add a title first, then look for covers.'); return; }
    setCoverChoices('loading');
    Online.covers(f.title, f.author).then(list => setCoverChoices(list)).catch(() => setCoverChoices([]));
  };
  const addTag = () => { const t = tagText.trim().replace(/,$/, ''); if (t) set('tags', [...new Set([...(f.tags || []), t])]); setTagText(''); };
  const onFile = async e => { const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return; try { set('cover', await readCover(file)); } catch (x) { toast(x.message); } };

  const submit = e => {
    e.preventDefault();
    if (!f.title.trim()) { setErr('Add a title so you can find this book later.'); return; }
    let b = Object.assign({}, initial || {}, f, {
      id: (initial && initial.id) || uid(),
      pages: toInt(f.pages), year: toInt(f.year), progress: toInt(f.progress) || 0,
      tags: tagText.trim() ? [...new Set([...(f.tags || []), tagText.trim()])] : f.tags,
    });
    if (!editing) {
      b.addedAt = new Date().toISOString();
      b.log = [];
      if (b.status === 'reading' && b.progress > 0) b.log = addLog([], today(), b.progress);
      if (b.status === 'finished') { b = withStatus(Object.assign({}, b, { status: 'want' }), 'finished'); if (f.finishDate) b.finishDate = f.finishDate; if (f.startDate) b.startDate = f.startDate; b.log = [{ d: b.finishDate, p: b.pages || 0 }]; }
      if (b.status === 'want') { b.startDate = ''; b.finishDate = ''; }
    } else if (initial.status !== b.status) {
      const keep = { startDate: b.startDate, finishDate: b.finishDate };
      b = withStatus(Object.assign({}, b, { status: initial.status }), b.status);
      if (keep.startDate) b.startDate = keep.startDate;
      if (keep.finishDate && (b.status === 'finished' || b.status === 'dnf')) b.finishDate = keep.finishDate;
    }
    Store.put(b);
    toast(editing ? 'Saved changes' : '“' + b.title + '” added to your shelf');
    onSaved(b.id);
  };

  const preview = { title: f.title || 'Your book', author: f.author, cover: f.cover, coverUrl: f.coverUrl, coverColor: f.coverColor };
  const st = f.status;
  return html`<${Modal} onClose=${onClose} label=${editing ? 'Edit book' : 'Add a book'}>
    <form onSubmit=${submit} noValidate>
      <div class="sheet-head"><h2>${editing ? 'Edit book' : 'Add a book'}</h2><button type="button" class="icon-btn ghost" aria-label="Close" onClick=${onClose}>${I.x}</button></div>
      <div class="sheet-body">
        <label class="field"><span>Title</span>
          <${TitleAutocomplete} value=${f.title} onInput=${v => { set('title', v); setErr(''); setPicked(false); }} onPick=${pick} books=${books.filter(b => !initial || b.id !== initial.id)} onOpenExisting=${onOpenExisting} autoFocus=${!editing} />
          ${picked && html`<span class="picked">${I.sparkle} Details filled in. Check them and change anything you like.</span>`}
          ${err && html`<span style="color:var(--st-dnf);font-size:13px">${err}</span>`}
        </label>
        <div class="grid2">
          <label class="field"><span>Author</span><input id="f-author" class="input" value=${f.author} onInput=${e => set('author', e.target.value)} /></label>
          <div class="grid2">
            <label class="field"><span>Pages</span><input id="f-pages" class="input num" inputmode="numeric" value=${f.pages} onInput=${e => set('pages', e.target.value.replace(/\D/g, ''))} /></label>
            <label class="field"><span>Published</span><input id="f-year" class="input num" inputmode="numeric" placeholder="Year" value=${f.year} onInput=${e => set('year', e.target.value.replace(/[^\d-]/g, ''))} /></label>
          </div>
        </div>
        <div class="field"><span>Status</span>
          <div class="statuspick" role="group" aria-label="Status">${STATUSES.map(s => html`<button type="button" style=${'--c:' + s.color} aria-pressed=${st === s.id} onClick=${() => set('status', s.id)}><i></i>${s.short}</button>`)}</div>
        </div>
        ${st !== 'want' && html`<div class="grid3">
          <label class="field"><span>Started</span><input id="f-start" type="date" class="input" value=${f.startDate} onInput=${e => set('startDate', e.target.value)} /></label>
          ${(st === 'finished' || st === 'dnf') && html`<label class="field"><span>${st === 'dnf' ? 'Stopped' : 'Finished'}</span><input id="f-finish" type="date" class="input" value=${f.finishDate || today()} onInput=${e => set('finishDate', e.target.value)} /></label>`}
          ${(st === 'reading' || st === 'paused' || st === 'dnf') && html`<label class="field"><span>${f.pages ? 'Current page' : 'Progress %'}</span><input id="f-progress" class="input num" inputmode="numeric" value=${f.progress} onInput=${e => set('progress', e.target.value.replace(/\D/g, ''))} /></label>`}
        </div>`}
        <div class="grid2">
          <label class="field"><span>Format</span>
            <select id="f-format" class="input" value=${f.format} onChange=${e => set('format', e.target.value)}>${FORMATS.map(o => html`<option value=${o.id}>${o.label}</option>`)}</select>
          </label>
          ${st !== 'want' && html`<div class="field"><span>Your rating</span><div style="display:flex;align-items:center;gap:10px;height:42px"><${Stars} value=${f.rating} onChange=${v => set('rating', v)} />${f.rating > 0 && html`<span class="muted num" style="font-size:13px">${f.rating}</span>`}</div></div>`}
        </div>
        <div class="field"><span>Tags</span>
          <div class="tags">
            ${(f.tags || []).map(t => html`<span class="tag" key=${t}>${t}<button type="button" aria-label=${'Remove ' + t} onClick=${() => set('tags', f.tags.filter(x => x !== t))}>${I.x}</button></span>`)}
            <input id="f-tag" class="tag-input" placeholder="Add tag…" value=${tagText} onInput=${e => { const v = e.target.value; if (v.endsWith(',')) { setTagText(v.slice(0, -1)); setTimeout(addTag); } else setTagText(v); }} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} onBlur=${addTag} />
          </div>
        </div>
        <div class="field"><span>Cover</span>
          <div class="coverpick">
            <${Cover} book=${preview} />
            <div style="display:grid;gap:10px;min-width:0">
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn sm" onClick=${findCovers}>${I.search} Find cover</button>
                <button type="button" class="btn sm" onClick=${() => fileRef.current.click()}>${I.camera} ${f.cover ? 'Change photo' : 'Add a photo'}</button>
                ${(f.cover || f.coverUrl) && html`<button type="button" class="btn sm ghost" onClick=${() => setF(o => Object.assign({}, o, { cover: '', coverUrl: '' }))}>Use designed cover</button>`}
                <input ref=${fileRef} type="file" accept="image/*" hidden onChange=${onFile} />
              </div>
              ${coverChoices === 'loading' && html`<div class="ac-loading" style="padding:4px 0"><span class="spinner"></span>Looking for covers…</div>`}
              ${Array.isArray(coverChoices) && (coverChoices.length ? html`<div class="coverchoices" role="group" aria-label="Cover choices">${coverChoices.map(u => html`<button type="button" key=${u} aria-label="Use this cover" onClick=${() => { setF(o => Object.assign({}, o, { coverUrl: u, cover: '' })); setCoverChoices(null); }}><${Cover} book=${{ title: f.title, author: f.author, coverUrl: u }} /></button>`)}</div>` : html`<span class="muted" style="font-size:12.5px">No covers found online. Add a photo instead.</span>`)}
              ${!f.cover && !f.coverUrl && html`<div class="swatches" role="group" aria-label="Cover color">${PALETTE.map((c, i) => html`<button type="button" aria-label=${'Color ' + (i + 1)} aria-pressed=${f.coverColor === i} style=${'background:' + c} onClick=${() => set('coverColor', f.coverColor === i ? null : i)}></button>`)}</div>`}
              <span class="muted" style="font-size:12.5px">Pick a real cover, snap a photo of your copy, or keep a designed cover in the color you like.</span>
            </div>
          </div>
        </div>
        <label class="field"><span>Notes</span><textarea id="f-notes" class="textarea" placeholder="Thoughts, why you picked it up, who recommended it…" value=${f.notes} onInput=${e => set('notes', e.target.value)}></textarea></label>
      </div>
      <div class="sheet-foot">
        <button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button type="submit" class="btn primary">${editing ? 'Save changes' : 'Add to shelf'}</button>
      </div>
    </form>
  </${Modal}>`;
}

/* ---------- progress modal ---------- */
function ProgressEditor({ book, onDone, compact }) {
  const [p, setP] = useState(book.progress || 0);
  useEffect(() => setP(book.progress || 0), [book.id, book.progress]);
  const T = total(book);
  const save = () => { Store.put(withProgress(book, p)); toast('Progress saved: ' + (book.pages ? 'page ' + p : p + '%')); onDone && onDone(); };
  const finish = () => { Store.put(withStatus(book, 'finished')); toast('Finished “' + book.title + '”. Nice work!'); onDone && onDone(); };
  const changed = p !== (book.progress || 0);
  return html`<div class="progress-edit">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div class="big num">${Math.round(p / T * 100)}% <small>${book.pages ? 'page ' + p + ' of ' + book.pages : 'progress'}</small></div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px" class="muted">${book.pages ? 'Page' : '%'}
        <input id=${'p-num-' + book.id} class="input num-input num" inputmode="numeric" value=${p} onInput=${e => setP(clamp(toInt(e.target.value) || 0, 0, T))} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} />
      </label>
    </div>
    <input id=${'p-range-' + book.id} type="range" min="0" max=${T} value=${p} onInput=${e => setP(+e.target.value)} aria-label="Progress" />
    <div class="quick">
      ${(book.pages ? [10, 25, 50] : [5, 10, 25]).map(n => html`<button type="button" class="btn sm" onClick=${() => setP(x => clamp(x + n, 0, T))}>+${n}</button>`)}
      <span style="flex:1"></span>
      ${!compact && html`<button type="button" class="btn sm ghost" onClick=${finish}>I finished it</button>`}
      <button type="button" class="btn sm primary" disabled=${!changed} onClick=${save}>Save progress</button>
    </div>
    ${compact && html`<button type="button" class="btn" onClick=${finish}>I finished it</button>`}
  </div>`;
}
function ProgressModal({ book, onClose }) {
  return html`<${Modal} onClose=${onClose} size="small" label="Update progress">
    <div class="sheet-head"><h2>Update progress</h2><button class="icon-btn ghost" aria-label="Close" onClick=${onClose}>${I.x}</button></div>
    <div class="sheet-body">
      <div style="display:flex;gap:12px;align-items:center"><div style="width:48px"><${Cover} book=${book} /></div><div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${book.title}</b><span class="muted" style="font-size:13px">${book.author}</span></div></div>
      <${ProgressEditor} book=${book} onDone=${onClose} />
    </div>
  </${Modal}>`;
}

/* ---------- detail ---------- */
function BookDetail({ id, onClose, onEdit }) {
  const store = useStore();
  const raw = store.books[id];
  const book = raw && !raw.deleted ? cleanBook(raw) : null;
  const [notes, setNotes] = useState(book ? book.notes : '');
  const [savedAt, setSavedAt] = useState('');
  const [tagText, setTagText] = useState('');
  const [qText, setQText] = useState('');
  const [qPage, setQPage] = useState('');
  const notesTimer = useRef();
  useEffect(() => { if (book) setNotes(book.notes || ''); }, [id]);
  useEffect(() => () => clearTimeout(notesTimer.current), []);
  if (!book) return null;

  const patch = c => Store.patch(book.id, c);
  const saveNotes = v => { clearTimeout(notesTimer.current); if ((Store.books[id] || {}).notes !== v) { patch({ notes: v }); setSavedAt('Saved'); } };
  const onNotes = v => { setNotes(v); setSavedAt(''); clearTimeout(notesTimer.current); notesTimer.current = setTimeout(() => saveNotes(v), 900); };
  const addTag = () => { const t = tagText.trim(); if (t) patch({ tags: [...new Set([...book.tags, t])] }); setTagText(''); };
  const addQuote = () => { if (!qText.trim()) return; patch({ quotes: [{ id: uid(), text: qText.trim(), page: toInt(qPage), at: today() }, ...book.quotes] }); setQText(''); setQPage(''); toast('Quote saved'); };
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch (e) { toast('Copy isn’t available here. Select the text to copy it.'); } };
  const del = () => {
    const copyB = Object.assign({}, book);
    Store.remove(book.id); onClose();
    toast('Removed “' + copyB.title + '”', { label: 'Undo', fn: () => Store.put(copyB) }, 7000);
  };
  const facts = [book.year ? (book.year < 0 ? Math.abs(book.year) + ' BC' : book.year) : '', book.pages ? fmtNum(book.pages) + ' pages' : '', (FORMATS.find(f => f.id === book.format) || {}).label].filter(Boolean);
  const days = book.startDate && book.finishDate && book.status === 'finished' ? daysBetween(book.startDate, book.finishDate) + 1 : null;
  const logRev = book.log.slice().reverse().slice(0, 8);

  return html`<${Modal} onClose=${() => { saveNotes(notes); onClose(); }} kind="side" label=${book.title}>
    <div class="sheet-head">
      <h2></h2>
      <button class="icon-btn ghost heart" aria-pressed=${book.favorite} aria-label=${book.favorite ? 'Remove from favorites' : 'Add to favorites'} onClick=${() => patch({ favorite: !book.favorite })}>${I.heart(book.favorite)}</button>
      <button class="icon-btn ghost" aria-label="Edit details" onClick=${() => { saveNotes(notes); onEdit(book); }}>${I.edit}</button>
      <button class="icon-btn ghost" aria-label="Close" onClick=${() => { saveNotes(notes); onClose(); }}>${I.x}</button>
    </div>
    <div class="sheet-body">
      <div class="dhero">
        <${Cover} book=${book} />
        <div class="info">
          <h1>${book.title}</h1>
          ${book.author && html`<div class="by">${book.author}</div>`}
          <div class="facts">${facts.map(x => html`<span>${x}</span>`)}</div>
          ${book.status !== 'want' && html`<div style="display:flex;align-items:center;gap:10px;margin-top:12px"><${Stars} value=${book.rating} onChange=${v => patch({ rating: v })} />${book.rating > 0 && html`<span class="muted num" style="font-size:13px">${book.rating}</span>`}</div>`}
        </div>
      </div>
      ${book.description && html`<p class="desc">${book.description}</p>`}

      <div class="block">
        <div class="lbl"><span class="eyebrow">Status</span></div>
        <div class="statuspick" role="group" aria-label="Status">${STATUSES.map(s => html`<button type="button" style=${'--c:' + s.color} aria-pressed=${book.status === s.id} onClick=${() => { if (book.status !== s.id) { Store.put(withStatus(book, s.id)); if (s.id === 'finished') toast('Finished “' + book.title + '”. Nice work!'); } }}><i></i>${s.short}</button>`)}</div>
      </div>

      ${(book.status === 'reading' || book.status === 'paused') && html`<div class="block">
        <div class="lbl"><span class="eyebrow">Progress</span></div>
        <div class="panelbox"><${ProgressEditor} book=${book} /></div>
      </div>`}

      ${book.status !== 'want' && html`<div class="block">
        <div class="lbl"><span class="eyebrow">Dates</span>${days != null && days > 0 && html`<span class="muted" style="font-size:13px">Read in ${days} ${plural(days, 'day')}</span>`}</div>
        <div class="grid2">
          <label class="field"><span>Started</span><input id="d-start" type="date" class="input" value=${book.startDate} onChange=${e => patch({ startDate: e.target.value })} /></label>
          ${(book.status === 'finished' || book.status === 'dnf') && html`<label class="field"><span>${book.status === 'dnf' ? 'Stopped' : 'Finished'}</span><input id="d-finish" type="date" class="input" value=${book.finishDate} onChange=${e => patch({ finishDate: e.target.value })} /></label>`}
        </div>
      </div>`}

      <div class="block">
        <div class="lbl"><span class="eyebrow">Tags</span></div>
        <div class="tags">
          ${book.tags.map(t => html`<span class="tag" key=${t}>${t}<button type="button" aria-label=${'Remove ' + t} onClick=${() => patch({ tags: book.tags.filter(x => x !== t) })}>${I.x}</button></span>`)}
          <input id="d-tag" class="tag-input" placeholder="Add tag…" value=${tagText} onInput=${e => setTagText(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} onBlur=${addTag} />
        </div>
      </div>

      <div class="block">
        <div class="lbl"><span class="eyebrow">Notes</span><span class="saved-note">${savedAt}</span></div>
        <textarea id="d-notes" class="textarea" placeholder="What did you think? Ideas, characters, lessons…" value=${notes} onInput=${e => onNotes(e.target.value)} onBlur=${() => saveNotes(notes)}></textarea>
      </div>

      <div class="block">
        <div class="lbl"><span class="eyebrow">Quotes${book.quotes.length ? ' · ' + book.quotes.length : ''}</span></div>
        <div class="panelbox">
          <textarea id="d-quote" class="textarea" style="min-height:76px" placeholder="Save a line you loved…" value=${qText} onInput=${e => setQText(e.target.value)}></textarea>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="d-qpage" class="input num-input" inputmode="numeric" placeholder="Page" value=${qPage} onInput=${e => setQPage(e.target.value.replace(/\D/g, ''))} />
            <span style="flex:1"></span>
            <button type="button" class="btn sm primary" disabled=${!qText.trim()} onClick=${addQuote}>Save quote</button>
          </div>
        </div>
        ${book.quotes.map(q => html`<div class="quote" key=${q.id}>${q.text}
          <div class="qmeta"><span>${q.page ? 'Page ' + q.page + ' · ' : ''}${fmtDate(q.at)}</span>
            <span class="acts"><button class="icon-btn ghost" style="width:30px;height:30px" aria-label="Copy quote" onClick=${() => copy(q.text + (book.author ? ' — ' + book.author + ', ' : ' — ') + book.title)}>${I.copy}</button><button class="icon-btn ghost" style="width:30px;height:30px" aria-label="Delete quote" onClick=${() => patch({ quotes: book.quotes.filter(x => x.id !== q.id) })}>${I.trash}</button></span>
          </div></div>`)}
      </div>

      ${logRev.length > 0 && html`<div class="block">
        <div class="lbl"><span class="eyebrow">Reading log</span></div>
        <div class="loglist num">${logRev.map((l, i) => html`<div key=${l.d}><span>${fmtDate(l.d)}</span><span class="muted">${book.pages ? 'page ' + l.p : l.p + '%'}</span></div>`)}</div>
      </div>`}

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:16px">
        <span class="muted" style="font-size:12.5px">Added ${fmtDate((book.addedAt || '').slice(0, 10))}</span>
        <${ConfirmButton} label="Delete book" confirmLabel="Tap again to delete" onConfirm=${del} cls="btn sm danger" />
      </div>
    </div>
  </${Modal}>`;
}

/* ---------- library ---------- */
function LibraryView({ books, query, setQuery, prefs, setPref, openBook, openProgress, openAdd, loadExamples, goStats }) {
  const yr = thisYear();
  const reading = books.filter(b => b.status === 'reading').sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const finishedYear = books.filter(b => b.status === 'finished' && (b.finishDate || '').startsWith(String(yr))).length;
  const goal = (Store.settings.goals || {})[yr];
  const counts = useMemo(() => { const c = { all: books.length }; STATUSES.forEach(s => c[s.id] = 0); books.forEach(b => c[b.status]++); return c; }, [books]);
  const allTags = useMemo(() => { const m = {}; books.forEach(b => b.tags.forEach(t => m[t] = (m[t] || 0) + 1)); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(x => x[0]); }, [books]);

  const nq = norm(query);
  let shown = books.filter(b => {
    if (prefs.status !== 'all' && b.status !== prefs.status) return false;
    if (prefs.tag && !b.tags.includes(prefs.tag)) return false;
    if (prefs.fav && !b.favorite) return false;
    if (nq) {
      const hay = norm([b.title, b.author, b.tags.join(' '), b.notes, b.quotes.map(q => q.text).join(' ')].join(' '));
      if (!nq.split(' ').every(t => hay.includes(t))) return false;
    }
    return true;
  });
  const cmp = {
    updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    added: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''),
    title: (a, b) => a.title.localeCompare(b.title),
    author: (a, b) => (a.author.split(' ').pop() || '').localeCompare(b.author.split(' ').pop() || '') || a.title.localeCompare(b.title),
    rating: (a, b) => b.rating - a.rating || a.title.localeCompare(b.title),
    finished: (a, b) => (b.finishDate || '').localeCompare(a.finishDate || ''),
    progress: (a, b) => pct(b) - pct(a),
  }[prefs.sort] || (() => 0);
  shown = shown.slice().sort(cmp);
  const filtered = nq || prefs.status !== 'all' || prefs.tag || prefs.fav;
  const hasExamples = books.some(b => b.tags.includes('example'));

  if (!books.length) {
    return html`<div>
      <div class="summary"><div><h1>Your shelf is ready</h1><p>Track what you’re reading, what you’ve finished and what’s next.</p></div></div>
      <div class="empty">
        <div class="stack-art" aria-hidden="true">${[58, 70, 48, 64, 54].map((hgt, i) => html`<i style=${'height:' + hgt + 'px;background:' + PALETTE[[0, 1, 2, 3, 4][i]]}></i>`)}</div>
        <h2>Add your first book</h2>
        <p>Type a title and pick it from the suggestions. Author, page count and genre fill in for you.</p>
        <div class="actions">
          <button class="btn primary" onClick=${() => openAdd()}>${I.plus} Add a book</button>
          <button class="btn" onClick=${loadExamples}>Show me with example books</button>
        </div>
        <p style="font-size:13px">Have a Goodreads export? Import it from <a href="#stats" onClick=${goStats} style="color:var(--accent)">Stats → Your data</a>.</p>
      </div>
    </div>`;
  }

  return html`<div>
    <div class="summary">
      <div>
        <h1>${reading.length ? 'Reading ' + reading.length + ' ' + plural(reading.length, 'book') + ' right now' : 'Pick your next book'}</h1>
        <p>${fmtNum(books.length)} ${plural(books.length, 'book')} on your shelf · ${finishedYear} finished in ${yr}</p>
      </div>
      <a class="goalchip" href="#stats" onClick=${goStats} style="text-decoration:none;color:inherit">
        <${GoalRing} done=${finishedYear} goal=${goal} size=${44} />
        <div><b class="num">${goal ? finishedYear + ' / ' + goal : finishedYear}</b><span>${goal ? yr + ' reading goal' : 'Set a ' + yr + ' goal'}</span></div>
      </a>
    </div>
    ${hasExamples && html`<div class="banner" style="margin-top:16px"><p>You’re looking at example books. Remove them whenever you’re ready to start your own shelf.</p><button class="btn sm" onClick=${() => { books.filter(b => b.tags.includes('example')).forEach(b => Store.remove(b.id)); toast('Example books removed'); }}>Remove examples</button></div>`}

    ${reading.length > 0 && !filtered && html`<section class="section">
      <div class="section-head"><h2>Reading now</h2></div>
      <div class="reading-row">
        ${reading.map(b => html`<div class="rcard" key=${b.id}>
          <button class="titlebtn" style="width:76px;flex:none" aria-label=${'Open ' + b.title} onClick=${() => openBook(b.id)}><${Cover} book=${b} /></button>
          <div class="body">
            <button class="titlebtn" onClick=${() => openBook(b.id)}><h3>${b.title}</h3><div class="meta">${b.author}</div></button>
            <div class="prog">
              <div class="progline"><span><b class="num">${pct(b)}%</b>${b.pages ? html` · page ${b.progress} of ${b.pages}` : ''}</span></div>
              <div class="bar"><i style=${'width:' + pct(b) + '%'}></i></div>
              <div><button class="btn sm" onClick=${() => openProgress(b.id)}>Update progress</button></div>
            </div>
          </div>
        </div>`)}
      </div>
    </section>`}

    <section class="section">
      <div class="section-head"><h2>${filtered ? 'Results' : 'Library'}</h2><span class="resultcount num">${shown.length} ${plural(shown.length, 'book')}</span></div>
      <div class="chips" role="group" aria-label="Filter by status">
        <button class="chip" aria-pressed=${prefs.status === 'all'} onClick=${() => setPref('status', 'all')}>All <span class="count num">${counts.all}</span></button>
        ${STATUSES.map(s => html`<button class="chip" aria-pressed=${prefs.status === s.id} onClick=${() => setPref('status', s.id)}><span class="dot" style=${'background:' + s.color}></span>${s.label} <span class="count num">${counts[s.id]}</span></button>`)}
      </div>
      <div class="toolbar">
        <select id="sort" class="select" aria-label="Sort" value=${prefs.sort} onChange=${e => setPref('sort', e.target.value)}>${SORTS.map(s => html`<option value=${s.id}>${s.label}</option>`)}</select>
        ${allTags.length > 0 && html`<select id="tagfilter" class="select" aria-label="Filter by tag" value=${prefs.tag} onChange=${e => setPref('tag', e.target.value)}><option value="">All tags</option>${allTags.map(t => html`<option value=${t}>${t}</option>`)}</select>`}
        <button class="chip" aria-pressed=${!!prefs.fav} onClick=${() => setPref('fav', !prefs.fav)} style="height:34px">${I.heart(prefs.fav)} Favorites</button>
        <span class="spacer"></span>
        <div class="seg" role="group" aria-label="View">
          <button aria-pressed=${prefs.view === 'grid'} onClick=${() => setPref('view', 'grid')} aria-label="Cover view">${I.grid}</button>
          <button aria-pressed=${prefs.view === 'list'} onClick=${() => setPref('view', 'list')} aria-label="List view">${I.list}</button>
        </div>
      </div>

      ${shown.length === 0 ? html`<div class="empty">
        <h2>No books match</h2>
        <p>${query ? 'Nothing on your shelf matches “' + query + '”.' : 'Try a different filter.'}</p>
        <div class="actions">
          ${query && html`<button class="btn primary" onClick=${() => openAdd({ title: query })}>${I.plus} Add “${query.slice(0, 40)}”</button>`}
          <button class="btn" onClick=${() => { setQuery(''); setPref('status', 'all'); setPref('tag', ''); setPref('fav', false); }}>Clear filters</button>
        </div>
      </div>` : prefs.view === 'grid' ? html`<div class="grid">
        ${shown.map(b => html`<button class="card" key=${b.id} onClick=${() => openBook(b.id)}>
          <div style="position:relative">
            <${Cover} book=${b} />
            ${b.favorite && html`<span class="badge">${I.heart(true)}</span>`}
            ${(b.status === 'reading' || b.status === 'paused') && html`<span class="minibar"><i style=${'width:' + pct(b) + '%'}></i></span>`}
          </div>
          <div>
            <div class="ct">${b.title}</div>
            <div class="ca">${b.author}</div>
            <div class="cmeta">${b.rating > 0 ? html`<${Stars} value=${b.rating} size="small" />` : html`<${StatusPill} status=${b.status} />`}</div>
          </div>
        </button>`)}
      </div>` : html`<div class="list">
        ${shown.map(b => html`<button class="row" key=${b.id} onClick=${() => openBook(b.id)}>
          <${Cover} book=${b} cls="tiny" />
          <div style="min-width:0"><div class="rt">${b.title}</div><div class="ra">${b.author}${b.status === 'reading' ? ' · ' + pct(b) + '%' : ''}</div></div>
          <div><${StatusPill} status=${b.status} /></div>
          <div class="hide-sm">${b.rating > 0 ? html`<${Stars} value=${b.rating} size="small" />` : html`<span class="rc">—</span>`}</div>
          <div class="rc hide-sm num">${b.finishDate ? fmtDate(b.finishDate) : b.pages ? fmtNum(b.pages) + ' p' : ''}</div>
        </button>`)}
      </div>`}
    </section>
  </div>`;
}

/* ---------- stats ---------- */
function niceMax(v) { if (v <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p / (n <= 2 ? 1 : 1); }
function BarChart({ data, fmt = v => v, highlight }) {
  const max = niceMax(Math.max(1, ...data.map(d => d.value)));
  return html`<div class="chart">
    <div class="yaxis num"><span>${fmt(max)}</span><span>${fmt(max / 2)}</span><span>0</span></div>
    <div class="plot">${data.map((d, i) => html`<div class="col" key=${d.label} title=${d.label + ': ' + fmtNum(d.value)}>
      ${d.value > 0 && html`<span class="vl num">${fmt(d.value)}</span>`}
      <div class=${'b' + (highlight != null && highlight !== i ? ' dim' : '')} style=${'height:' + (d.value / max * 100) + '%'}></div>
    </div>`)}</div>
    <div class="xaxis">${data.map(d => html`<span key=${d.label}>${d.label}</span>`)}</div>
  </div>`;
}
const compact = v => v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(v));

function StatsView({ books, openBook, dataTools }) {
  const yrNow = thisYear();
  const years = useMemo(() => {
    const s = new Set([yrNow]);
    books.forEach(b => { if (b.finishDate) s.add(+b.finishDate.slice(0, 4)); pageEvents(b).forEach(e => s.add(+e.d.slice(0, 4))); });
    return [...s].filter(Boolean).sort((a, b) => b - a);
  }, [books]);
  const [year, setYear] = useState(yrNow);
  const [mode, setMode] = useState('books');
  const [goalDraft, setGoalDraft] = useState('');
  const goal = (Store.settings.goals || {})[year] || 0;
  const Y = String(year);

  const finished = books.filter(b => b.status === 'finished' && (b.finishDate || '').startsWith(Y));
  const events = books.flatMap(b => pageEvents(b).map(e => Object.assign({ b }, e)));
  const evY = events.filter(e => e.d.startsWith(Y));
  const pagesY = evY.reduce((s, e) => s + e.n, 0);
  const byMonthBooks = MONTHS.map((m, i) => ({ label: m, value: finished.filter(b => +b.finishDate.slice(5, 7) === i + 1).length }));
  const byMonthPages = MONTHS.map((m, i) => ({ label: m, value: evY.filter(e => +e.d.slice(5, 7) === i + 1).reduce((s, e) => s + e.n, 0) }));
  const rated = finished.filter(b => b.rating > 0);
  const avgRating = rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : 0;
  const elapsed = year === yrNow ? Math.max(1, Math.ceil((new Date() - new Date(year, 0, 1)) / 86400000)) : (year % 4 === 0 ? 366 : 365);
  const perYear = useMemo(() => {
    const m = {}; books.forEach(b => { if (b.status === 'finished' && b.finishDate) { const y = +b.finishDate.slice(0, 4); m[y] = (m[y] || 0) + 1; } });
    const ys = Object.keys(m).map(Number); const lo = Math.max(Math.min(yrNow, ...ys), yrNow - 7);
    const out = []; for (let y = lo; y <= yrNow; y++) out.push({ label: String(y), value: m[y] || 0 }); return out;
  }, [books]);
  const statusCounts = STATUSES.map(s => ({ s, n: books.filter(b => b.status === s.id).length }));
  const topAuthors = useMemo(() => { const m = {}; books.filter(b => b.status === 'finished' && b.author).forEach(b => m[b.author] = (m[b.author] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5); }, [books]);
  const topTags = useMemo(() => { const m = {}; books.forEach(b => b.tags.filter(t => t !== 'example').forEach(t => m[t] = (m[t] || 0) + 1)); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6); }, [books]);
  const ratingDist = [5, 4, 3, 2, 1].map(r => ({ r, n: books.filter(b => b.rating > 0 && Math.ceil(b.rating) === r).length }));
  const maxRD = Math.max(1, ...ratingDist.map(x => x.n));
  // streak
  const days = new Set(events.map(e => e.d));
  let streak = 0; { const d = new Date(); if (!days.has(today())) d.setDate(d.getDate() - 1); while (days.has(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()))) { streak++; d.setDate(d.getDate() - 1); } }
  const withDur = finished.filter(b => b.startDate && b.finishDate).map(b => ({ b, d: daysBetween(b.startDate, b.finishDate) + 1 })).filter(x => x.d > 0);
  const longest = finished.filter(b => b.pages).sort((a, b) => b.pages - a.pages)[0];
  const shortest = finished.filter(b => b.pages).sort((a, b) => a.pages - b.pages)[0];
  const fastest = withDur.slice().sort((a, b) => a.d - b.d)[0];
  const topRated = finished.filter(b => b.rating > 0).sort((a, b) => b.rating - a.rating || (b.finishDate || '').localeCompare(a.finishDate || ''))[0];
  const avgDays = withDur.length ? Math.round(withDur.reduce((s, x) => s + x.d, 0) / withDur.length) : null;
  const pace = goal && year === yrNow ? (() => { const expected = goal * elapsed / (year % 4 === 0 ? 366 : 365); const diff = finished.length - expected; return diff >= 0.5 ? Math.floor(diff) + ' ahead of schedule' : diff <= -0.5 ? Math.ceil(-diff) + ' behind schedule' : 'right on schedule'; })() : '';

  const saveGoal = () => { const n = toInt(goalDraft); Store.setGoal(year, n > 0 ? n : 0); setGoalDraft(''); toast(n > 0 ? 'Goal set: ' + n + ' books in ' + year : 'Goal cleared'); };

  return html`<div>
    <div class="summary">
      <div><h1>Your reading in ${year}</h1><p>${finished.length ? 'You finished ' + finished.length + ' ' + plural(finished.length, 'book') + ' and read ' + fmtNum(pagesY) + ' pages.' : year === yrNow ? 'Finish a book and it will show up here.' : 'No finished books recorded for this year.'}</p></div>
      ${years.length > 1 && html`<div class="years" role="group" aria-label="Year">${years.map(y => html`<button class="chip" aria-pressed=${y === year} onClick=${() => setYear(y)}>${y}</button>`)}</div>`}
    </div>

    <div class="tiles">
      <div class="tile goal-tile">
        <${GoalRing} done=${finished.length} goal=${goal} />
        <div style="min-width:0;display:grid;gap:4px">
          <span class="k">Reading goal</span>
          ${goal ? html`<span class="v num" style="font-size:24px">${finished.length}<small> / ${goal}</small></span>` : html`<span class="sub">Pick a number of books for ${year}.</span>`}
          ${pace && html`<span class="sub">${pace}</span>`}
          <span class="goal-edit"><input id="goal" class="input num" inputmode="numeric" placeholder=${goal || '24'} value=${goalDraft} onInput=${e => setGoalDraft(e.target.value.replace(/\D/g, ''))} onKeyDown=${e => { if (e.key === 'Enter') saveGoal(); }} aria-label="Yearly goal" /><button class="btn sm" disabled=${!goalDraft} onClick=${saveGoal}>${goal ? 'Change' : 'Set'}</button></span>
        </div>
      </div>
      <div class="tile"><span class="k">Books finished</span><span class="v num">${finished.length}</span><span class="sub">${year === yrNow && finished.length ? 'about one every ' + Math.max(1, Math.round(elapsed / finished.length)) + ' days' : finished.length ? fmtNum(finished.reduce((s, b) => s + (b.pages || 0), 0)) + ' pages in finished books' : '—'}</span></div>
      <div class="tile"><span class="k">Pages read</span><span class="v num">${fmtNum(pagesY)}</span><span class="sub">${pagesY ? Math.round(pagesY / elapsed) + ' pages a day on average' : 'Log progress to track pages'}</span></div>
      <div class="tile"><span class="k">${streak > 0 ? 'Reading streak' : 'Average rating'}</span>${streak > 0 ? html`<span class="v num">${streak}<small> ${plural(streak, 'day')}</small></span><span class="sub">days in a row with progress logged</span>` : html`<span class="v num">${avgRating ? avgRating.toFixed(1) : '—'}<small>${avgRating ? ' / 5' : ''}</small></span><span class="sub">${rated.length ? 'across ' + rated.length + ' rated ' + plural(rated.length, 'book') : 'Rate books to see this'}</span>`}</div>
    </div>

    <div class="cards2">
      <div class="panel">
        <div class="ph"><h3>${mode === 'books' ? 'Books finished' : 'Pages read'} by month</h3>
          <div class="seg"><button aria-pressed=${mode === 'books'} onClick=${() => setMode('books')}>Books</button><button aria-pressed=${mode === 'pages'} onClick=${() => setMode('pages')}>Pages</button></div>
        </div>
        <${BarChart} data=${mode === 'books' ? byMonthBooks : byMonthPages} fmt=${compact} />
      </div>
      <div class="panel">
        <div class="ph"><h3>Books finished per year</h3></div>
        <${BarChart} data=${perYear.map(d => Object.assign({}, d, { label: perYear.length > 6 ? "'" + d.label.slice(2) : d.label }))} fmt=${compact} highlight=${perYear.findIndex(d => +d.label === year)} />
      </div>
      <div class="panel">
        <div class="ph"><h3>Your whole shelf</h3><span class="muted num" style="font-size:13px">${books.length} ${plural(books.length, 'book')}</span></div>
        <div class="stackbar" role="img" aria-label="Books by status">${statusCounts.filter(x => x.n).map(x => html`<i style=${'flex:' + x.n + ';background:' + x.s.color}></i>`)}</div>
        <div class="legend">${statusCounts.map(x => html`<div><i style=${'background:' + x.s.color}></i>${x.s.label}<b class="num">${x.n}</b></div>`)}</div>
      </div>
      <div class="panel">
        <div class="ph"><h3>Highlights of ${year}</h3></div>
        ${finished.length === 0 ? html`<p class="muted" style="margin:0">Your longest book, fastest read and favorite will show up here once you finish books this year.</p>` : html`<div class="highlights">
          ${topRated && html`<button class="hl hlbtn" onClick=${() => openBook(topRated.id)}><${Cover} book=${topRated} cls="tiny" /><div class="txt"><div class="k">Top rated</div><div class="t">${topRated.title}</div></div><${Stars} value=${topRated.rating} size="small" /></button>`}
          ${longest && html`<button class="hl hlbtn" onClick=${() => openBook(longest.id)}><${Cover} book=${longest} cls="tiny" /><div class="txt"><div class="k">Longest book</div><div class="t">${longest.title}</div></div><span class="v num">${fmtNum(longest.pages)} p</span></button>`}
          ${fastest && html`<button class="hl hlbtn" onClick=${() => openBook(fastest.b.id)}><${Cover} book=${fastest.b} cls="tiny" /><div class="txt"><div class="k">Fastest read</div><div class="t">${fastest.b.title}</div></div><span class="v num">${fastest.d} ${plural(fastest.d, 'day')}</span></button>`}
          ${shortest && shortest !== longest && html`<button class="hl hlbtn" onClick=${() => openBook(shortest.id)}><${Cover} book=${shortest} cls="tiny" /><div class="txt"><div class="k">Shortest book</div><div class="t">${shortest.title}</div></div><span class="v num">${fmtNum(shortest.pages)} p</span></button>`}
          ${avgDays && html`<div class="hl"><div class="txt"><div class="k">Average time per book</div><div class="t num">${avgDays} ${plural(avgDays, 'day')}</div></div></div>`}
        </div>`}
      </div>
      <div class="panel">
        <div class="ph"><h3>Most-read authors</h3><span class="muted" style="font-size:13px">all time</span></div>
        ${topAuthors.length ? html`<div class="hbars">${topAuthors.map(([a, n]) => html`<div class="hbar"><span class="n">${a}</span><span class="c num">${n}</span><div class="bar"><i style=${'width:' + (n / topAuthors[0][1] * 100) + '%'}></i></div></div>`)}</div>` : html`<p class="muted" style="margin:0">Finish a few books to see your favorite authors.</p>`}
      </div>
      <div class="panel">
        <div class="ph"><h3>Ratings and tags</h3><span class="muted" style="font-size:13px">all time</span></div>
        <div class="ratingdist">${ratingDist.map(x => html`<div class="rr"><span class="num">${x.r}★</span><div class="bar"><i style=${'width:' + (x.n / maxRD * 100) + '%'}></i></div><span class="num">${x.n}</span></div>`)}</div>
        ${topTags.length > 0 && html`<div class="tags" style="margin-top:16px">${topTags.map(([t, n]) => html`<span class="tag" style="padding-right:11px">${t} <span class="muted num">${n}</span></span>`)}</div>`}
      </div>
    </div>

    ${dataTools}
  </div>`;
}

/* ---------- data tools: export / import ---------- */
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function fromGoodreads(rows) {
  const head = rows[0].map(h => h.trim());
  const col = n => head.indexOf(n);
  const g = (r, n) => { const i = col(n); return i >= 0 ? (r[i] || '').trim() : ''; };
  const d = s => { const m = s.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/); return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : ''; };
  return rows.slice(1).map(r => {
    const shelf = g(r, 'Exclusive Shelf');
    const status = shelf === 'read' ? 'finished' : shelf === 'currently-reading' ? 'reading' : shelf === 'to-read' ? 'want' : /did-?not|dnf|abandon/i.test(shelf) ? 'dnf' : /pause|hold/i.test(shelf) ? 'paused' : 'want';
    const pages = toInt(g(r, 'Number of Pages'));
    const fin = d(g(r, 'Date Read'));
    const added = d(g(r, 'Date Added'));
    const shelves = g(r, 'Bookshelves').split(',').map(s => s.trim()).filter(s => s && !['read', 'to-read', 'currently-reading', shelf].includes(s));
    return {
      title: g(r, 'Title'), author: g(r, 'Author'), pages, year: toInt(g(r, 'Original Publication Year')) || toInt(g(r, 'Year Published')),
      isbn: g(r, 'ISBN13').replace(/[^\dX]/gi, ''), status, rating: toInt(g(r, 'My Rating')) || 0,
      finishDate: status === 'finished' ? (fin || added) : '', startDate: status === 'finished' ? (fin || added) : status === 'reading' ? today() : '',
      progress: status === 'finished' ? pages || 0 : 0, log: status === 'finished' && pages && (fin || added) ? [{ d: fin || added, p: pages }] : [],
      notes: g(r, 'My Review').replace(/<br\s*\/?>/gi, '\n'), tags: shelves, addedAt: added ? added + 'T12:00:00.000Z' : undefined,
      format: /kindle|ebook/i.test(g(r, 'Binding')) ? 'ebook' : /audio/i.test(g(r, 'Binding')) ? 'audio' : 'paper',
    };
  }).filter(b => b.title);
}
function DataTools({ books }) {
  const [busy, setBusy] = useState('');
  const [fallback, setFallback] = useState(null);
  const fileRef = useRef();
  const save = (filename, data) => {
    try {
      const blob = new Blob([data], { type: filename.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Downloaded ' + filename);
    } catch (e) { setFallback({ filename, data }); }
  };
  const exportJSON = () => save('shelfmark-backup-' + today() + '.json', JSON.stringify({ app: 'shelfmark', version: 1, exportedAt: new Date().toISOString(), settings: Store.settings, books }, null, 2));
  const exportCSV = () => {
    const head = ['Title', 'Author', 'Status', 'Pages', 'Current page', 'Rating', 'Started', 'Finished', 'Published', 'Format', 'Tags', 'Favorite', 'Notes', 'Quotes'];
    const rows = books.map(b => [b.title, b.author, ST[b.status].label, b.pages || '', b.progress || '', b.rating || '', b.startDate, b.finishDate, b.year || '', (FORMATS.find(f => f.id === b.format) || {}).label, b.tags.join('; '), b.favorite ? 'yes' : '', b.notes, b.quotes.map(q => q.text + (q.page ? ' (p. ' + q.page + ')' : '')).join(' | ')]);
    save('shelfmark-' + today() + '.csv', [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'));
  };
  const onImport = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let list = [];
      if (/^\s*[\[{]/.test(text)) {
        const j = JSON.parse(text);
        list = Array.isArray(j) ? j : Array.isArray(j.books) ? j.books : [];
        if (j.settings && j.settings.goals) Object.entries(j.settings.goals).forEach(([y, n]) => { if (!(Store.settings.goals || {})[y]) Store.setGoal(y, n); });
      } else {
        const rows = parseCSV(text);
        if (!rows.length || !rows[0].includes('Title')) throw new Error('csv');
        list = rows[0].includes('Exclusive Shelf') ? fromGoodreads(rows) : rows.slice(1).map(r => { const o = {}; rows[0].forEach((h, i) => o[h] = r[i]); const st = STATUSES.find(s => s.label === o.Status); return { title: o.Title, author: o.Author, status: st ? st.id : 'want', pages: o.Pages, progress: o['Current page'], rating: o.Rating, startDate: o.Started, finishDate: o.Finished, year: o.Published, tags: (o.Tags || '').split(';').map(s => s.trim()).filter(Boolean), favorite: o.Favorite === 'yes', notes: o.Notes }; });
      }
      const existing = new Map(books.map(b => [norm(b.title) + '|' + norm(b.author), b.id]));
      const fresh = list.filter(b => b && b.title).filter(b => !existing.has(norm(b.title) + '|' + norm(b.author)) || (b.id && Store.books[b.id]));
      const skipped = list.length - fresh.length;
      if (!fresh.length) { toast(list.length ? 'Those books are already on your shelf.' : 'No books found in that file.'); return; }
      setBusy('Importing 0 of ' + fresh.length + '…');
      await Store.putMany(fresh.map(b => Object.assign({}, b, { id: b.id && Store.books[b.id] ? b.id : (b.id || uid()) })), n => setBusy('Importing ' + n + ' of ' + fresh.length + '…'));
      setBusy('');
      toast('Imported ' + fresh.length + ' ' + plural(fresh.length, 'book') + (skipped ? ' · skipped ' + skipped + ' already on your shelf' : ''));
    } catch (x) {
      setBusy('');
      toast('That file couldn’t be read. Use a Shelfmark backup (.json) or a Goodreads export (.csv).');
    }
  };
  return html`<section class="section">
    <div class="section-head"><h2>Your data</h2></div>
    <div class="panel" style="display:grid;gap:14px">
      <p style="margin:0" class="muted">${Store.user ? 'Your shelf syncs to your account (' + Store.user.email + '), so it’s the same on every device you sign in on. Only you can see it.' : SYNC_ENABLED ? 'Your shelf is saved on this device. Sign in to sync it with your phone and other computers.' : 'Your shelf is saved on this device. Download a backup now and then to keep it safe.'}</p>
      <div class="datarow">
        <button class="btn" onClick=${exportJSON} disabled=${!books.length}>Download backup (.json)</button>
        <button class="btn" onClick=${exportCSV} disabled=${!books.length}>Export spreadsheet (.csv)</button>
        <button class="btn" onClick=${() => fileRef.current.click()} disabled=${!!busy}>${busy || 'Import books…'}</button>
        <input ref=${fileRef} type="file" accept=".json,.csv,application/json,text/csv" hidden onChange=${onImport} />
      </div>
      <p style="margin:0;font-size:13px" class="muted">Import accepts a Shelfmark backup or a Goodreads export (My Books → Import and export → Export library). Books already on your shelf are skipped.</p>
      ${fallback && html`<div style="display:grid;gap:8px">
        <span style="font-size:13px">Downloads aren’t available here. Copy the text below and save it as <b>${fallback.filename}</b>.</span>
        <textarea id="fallback" class="textarea copybox" readonly value=${fallback.data} onFocus=${e => e.target.select()}></textarea>
        <div class="datarow"><button class="btn sm" onClick=${async () => { try { await navigator.clipboard.writeText(fallback.data); toast('Copied'); } catch (e) { toast('Select the text and copy it.'); } }}>${I.copy} Copy</button><button class="btn sm ghost" onClick=${() => setFallback(null)}>Close</button></div>
      </div>`}
    </div>
  </section>`;
}

/* ---------- examples ---------- */
function exampleBooks() {
  const t = new Date(); const ds = n => { const d = new Date(t); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const ex = { tags: ['example'] };
  return [
    Object.assign({ title: 'Project Hail Mary', author: 'Andy Weir', pages: 476, year: 2021, status: 'reading', progress: 212, startDate: ds(9), log: [{ d: ds(8), p: 60 }, { d: ds(5), p: 141 }, { d: ds(1), p: 212 }], coverColor: 7 }, ex, { tags: ['example', 'Science fiction'] }),
    Object.assign({ title: 'Atomic Habits', author: 'James Clear', pages: 320, year: 2018, status: 'reading', progress: 96, startDate: ds(20), log: [{ d: ds(15), p: 40 }, { d: ds(3), p: 96 }] }, { tags: ['example', 'Self-help'] }),
    Object.assign({ title: 'The Master and Margarita', author: 'Mikhail Bulgakov', pages: 384, year: 1967, status: 'finished', rating: 5, startDate: ds(62), finishDate: ds(40), log: [{ d: ds(40), p: 384 }], favorite: true, quotes: [{ text: 'Manuscripts don’t burn.', page: 287 }] }, { tags: ['example', 'Classic'] }),
    Object.assign({ title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy', pages: 400, year: 1926, status: 'finished', rating: 4.5, startDate: ds(110), finishDate: ds(85), log: [{ d: ds(85), p: 400 }] }, { tags: ['example', 'Uzbek classic'] }),
    Object.assign({ title: 'Dune', author: 'Frank Herbert', pages: 658, year: 1965, status: 'paused', progress: 230, startDate: ds(140), log: [{ d: ds(130), p: 230 }] }, { tags: ['example', 'Science fiction'] }),
    Object.assign({ title: 'The Brothers Karamazov', author: 'Fyodor Dostoevsky', pages: 796, year: 1880, status: 'want' }, { tags: ['example', 'Classic'] }),
    Object.assign({ title: 'Ulysses', author: 'James Joyce', pages: 730, year: 1922, status: 'dnf', progress: 140, startDate: ds(200), finishDate: ds(180), rating: 2 }, { tags: ['example', 'Classic'] }),
  ].map(b => cleanBook(Object.assign({ id: uid() }, b)));
}

/* ---------- app ---------- */
const DEFAULT_PREFS = { status: 'all', sort: 'updated', view: 'grid', tag: '', fav: false };
function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return fmtDate(iso.slice(0, 10));
}
function SyncBadge({ onClick }) {
  const s = Store;
  if (!SYNC_ENABLED) return null;
  let cls = '', label = 'Sign in to sync';
  if (s.user) {
    if (s.sync === 'busy') { cls = 'busy'; label = 'Syncing…'; }
    else if (s.sync === 'offline') { cls = 'off'; label = 'Offline · saved here'; }
    else if (s.sync === 'error') { cls = 'off'; label = 'Sync paused'; }
    else { cls = 'ok'; label = 'Synced'; }
  }
  return html`<button class=${'sync ' + cls} onClick=${onClick} title=${label} aria-label=${label}><i></i><span class="sync-label">${label}</span></button>`;
}
function AccountModal({ onClose }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmSent, setConfirmSent] = useState(false);
  const user = Store.user;
  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!/^\S+@\S+\.\S+$/.test(email)) { setErr('Enter a valid email address.'); return; }
    if (pw.length < 6) { setErr('Use a password of at least 6 characters.'); return; }
    setBusy(true);
    try {
      if (mode === 'signin') await Store.signIn(email.trim(), pw); else await Store.signUp(email.trim(), pw);
      toast(mode === 'signin' ? 'Signed in. Syncing your shelf…' : 'Account created. Your shelf now syncs.');
      onClose();
    } catch (x) {
      const m = (x && x.message) || '';
      if (x && x.confirm) setConfirmSent(true);
      else if (/invalid login/i.test(m)) setErr('That email and password don’t match. Check them, or create an account.');
      else if (/already registered|already exists/i.test(m)) setErr('An account with this email already exists. Sign in instead.');
      else if (/not confirmed/i.test(m)) setConfirmSent(true);
      else if (/rate limit/i.test(m)) setErr('Too many attempts. Wait a few minutes and try again.');
      else if (/fetch|network/i.test(m)) setErr('Can’t reach the sync server. Check your internet connection.');
      else setErr(m || 'Something went wrong. Try again.');
    }
    setBusy(false);
  };
  if (user) {
    const s = Store;
    return html`<${Modal} onClose=${onClose} size="small" label="Account">
      <div class="sheet-head"><h2>Account</h2><button class="icon-btn ghost" aria-label="Close" onClick=${onClose}>${I.x}</button></div>
      <div class="sheet-body">
        <div class="block"><span class="eyebrow">Signed in as</span><b style="overflow-wrap:anywhere">${user.email}</b></div>
        <div class="panelbox">
          <p class="fine" style="color:var(--ink)">${s.sync === 'busy' ? 'Syncing now…' : s.sync === 'offline' ? 'You’re offline. Changes are saved on this device and will sync when you reconnect.' : s.sync === 'error' ? (s.syncError || 'Sync is paused.') : 'Everything is synced' + (s.meta.lastSync ? ' (' + timeAgo(s.meta.lastSync) + ')' : '') + '.'}</p>
          ${s.meta.dirty.length > 0 && html`<p class="fine">${s.meta.dirty.length} ${plural(s.meta.dirty.length, 'change')} waiting to upload.</p>`}
          <div><button class="btn sm" onClick=${() => s.syncNow()}>Sync now</button></div>
        </div>
        <p class="fine">Sign in with the same email on your phone or another computer to see the same shelf.</p>
        <div class="datarow">
          <${ConfirmButton} label="Sign out" confirmLabel="Tap again to sign out" onConfirm=${async () => { await s.signOut(false); toast('Signed out. Your books are safe in your account.'); onClose(); }} cls="btn sm" />
        </div>
        <p class="fine">Signing out removes the shelf from this device only. It stays in your account.</p>
      </div>
    </${Modal}>`;
  }
  return html`<${Modal} onClose=${onClose} size="small" label="Sign in">
    <form onSubmit=${submit} noValidate>
      <div class="sheet-head"><h2>${mode === 'signin' ? 'Sign in to sync' : 'Create your account'}</h2><button type="button" class="icon-btn ghost" aria-label="Close" onClick=${onClose}>${I.x}</button></div>
      <div class="sheet-body">
        ${confirmSent ? html`<div class="banner"><p>We sent a confirmation link to <b>${email}</b>. Open it, then come back and sign in.</p></div>` : ''}
        <p class="fine">Your shelf stays private to you and shows up on every device where you sign in.${Store.list().length && mode === 'signup' ? ' The ' + Store.list().length + ' books on this device will be added to your new account.' : ''}</p>
        <label class="field"><span>Email</span><input id="a-email" class="input" type="email" autocomplete="email" inputmode="email" value=${email} onInput=${e => setEmail(e.target.value)} /></label>
        <label class="field"><span>Password</span><input id="a-pw" class="input" type="password" autocomplete=${mode === 'signin' ? 'current-password' : 'new-password'} value=${pw} onInput=${e => setPw(e.target.value)} /></label>
        ${err && html`<p class="err">${err}</p>`}
        <button type="submit" class="btn primary" disabled=${busy}>${busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        <p class="fine" style="text-align:center">${mode === 'signin' ? 'New here? ' : 'Already have an account? '}<button type="button" class="btn ghost sm" style="display:inline-flex;color:var(--accent)" onClick=${() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setErr(''); }}>${mode === 'signin' ? 'Create an account' : 'Sign in'}</button></p>
      </div>
    </form>
  </${Modal}>`;
}

function App() {
  const store = useStore();
  const [route, setRoute] = useState(() => location.hash === '#stats' ? 'stats' : 'library');
  const [query, setQuery] = useState('');
  const [prefs, setPrefs] = useState(() => Object.assign({}, DEFAULT_PREFS, ls.get('shelfmark.prefs', {})));
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [progressId, setProgressId] = useState(null);
  const [account, setAccount] = useState(false);
  const searchRef = useRef();

  useEffect(() => { const on = () => setRoute(location.hash === '#stats' ? 'stats' : 'library'); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => { Store.init(); }, []);
  useEffect(() => {
    const k = e => {
      if (e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('.overlay')) return;
      if (e.key === '/') { e.preventDefault(); searchRef.current && searchRef.current.focus(); }
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setForm({}); }
    };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, []);

  const setPref = (k, v) => setPrefs(p => { const n = Object.assign({}, p, { [k]: v }); ls.set('shelfmark.prefs', { sort: n.sort, view: n.view, status: n.status }); return n; });
  const go = r => { if (r === 'stats') location.hash = 'stats'; else history.replaceState(null, '', location.pathname + location.search + '#library'); setRoute(r); window.scrollTo(0, 0); };
  const books = useMemo(() => store.list().map(cleanBook), [store.books]);
  const openBook = id => { setForm(null); setOpenId(id); };
  const openAdd = init => { setOpenId(null); setForm(init || {}); };
  const live = id => store.books[id] && !store.books[id].deleted;

  const dataTools = html`<${DataTools} books=${books} />`;
  const formBook = form && form.id ? books.find(b => b.id === form.id) || form : form;
  const showSignInHint = SYNC_ENABLED && !store.user && books.length > 0 && !ls.get('shelfmark.hideSyncHint', false);

  return html`<div>
    <header class="topbar"><div class="wrap">
      <a class="brand" href="#library" onClick=${e => { e.preventDefault(); go('library'); }}>${Mark}Shelfmark</a>
      <nav class="nav" aria-label="Main">
        <a href="#library" aria-current=${route === 'library' ? 'page' : null} onClick=${e => { e.preventDefault(); go('library'); }}>Library</a>
        <a href="#stats" aria-current=${route === 'stats' ? 'page' : null} onClick=${e => { e.preventDefault(); go('stats'); }}>Stats</a>
      </nav>
      <div class="search" role="search">
        <span class="ico">${I.search}</span>
        <input ref=${searchRef} id="search" type="search" placeholder="Search your shelf, notes and quotes" aria-label="Search your shelf" value=${query} onInput=${e => { setQuery(e.target.value); if (route !== 'library') go('library'); }} onKeyDown=${e => { if (e.key === 'Escape') setQuery(''); }} />
        ${query && html`<button class="clear" aria-label="Clear search" onClick=${() => setQuery('')}>${I.x}</button>`}
      </div>
      <${SyncBadge} onClick=${() => setAccount(true)} />
      <button class="btn primary" onClick=${() => openAdd()} aria-label="Add a book">${I.plus}<span class="add-label">Add book</span></button>
    </div></header>

    <main><div class="wrap">
      ${store.user && store.sync === 'error' && html`<div class="banner warn"><p>${store.syncError || 'Sync is paused.'} Your changes are saved on this device.</p><button class="btn sm" onClick=${() => setAccount(true)}>Fix</button></div>`}
      ${showSignInHint && html`<div class="banner"><p>Your books are saved on this device. Sign in to keep them in sync with your phone and other computers.</p><button class="btn sm primary" onClick=${() => setAccount(true)}>Sign in</button><button class="btn sm ghost" onClick=${() => { ls.set('shelfmark.hideSyncHint', true); setAccount(false); Store.emit(); }}>Not now</button></div>`}
      ${!store.loaded ? html`<div class="boot"><span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:10px"></span>Opening your shelf…</div>`
        : route === 'stats' ? html`<${StatsView} books=${books} openBook=${openBook} dataTools=${dataTools} />`
        : html`<${LibraryView} books=${books} query=${query} setQuery=${setQuery} prefs=${prefs} setPref=${setPref} openBook=${openBook} openProgress=${setProgressId} openAdd=${openAdd}
            loadExamples=${() => { Store.putMany(exampleBooks()); toast('Added 7 example books. Remove them anytime.'); }} goStats=${e => { e.preventDefault(); go('stats'); }} />`}
    </div></main>

    <nav class="bottomnav" aria-label="Main">
      <a href="#library" aria-current=${route === 'library' ? 'page' : null} onClick=${e => { e.preventDefault(); go('library'); }}>${I.books}Library</a>
      <a href="#stats" aria-current=${route === 'stats' ? 'page' : null} onClick=${e => { e.preventDefault(); go('stats'); }}>${I.chart}Stats</a>
    </nav>

    ${openId && live(openId) && html`<${BookDetail} id=${openId} onClose=${() => setOpenId(null)} onEdit=${b => { setOpenId(null); setForm(b); }} />`}
    ${form && html`<${BookForm} initial=${form.id || form.title ? formBook : null} onClose=${() => setForm(null)} onSaved=${id => { setForm(null); setOpenId(id); }} books=${books} onOpenExisting=${b => { setForm(null); setOpenId(b.id); }} />`}
    ${progressId && live(progressId) && html`<${ProgressModal} book=${cleanBook(store.books[progressId])} onClose=${() => setProgressId(null)} />`}
    ${account && html`<${AccountModal} onClose=${() => setAccount(false)} />`}
    <${Toasts} />
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
})();
