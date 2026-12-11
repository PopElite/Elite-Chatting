import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { TelegramClient } from 'teleproto';
import { StringSession } from 'teleproto/sessions';
import { NewMessage } from 'teleproto/events';
import {
  useSupabase, loadState, saveState, uploadMedia, downloadMedia, removeMedia, signedMediaUrl, listMediaFiles,
} from './db.js';
import { makePreview } from './media.js';
import { startStars, starsMediaError, MAX_STARS } from './stars.js';
import { payRoutes, cleanPayLink, methodsOf, newCode, payRef, publicBase } from './pay.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const MEDIA_DIR = path.join(DATA_DIR, 'media');

const { API_ID, API_HASH, APP_PASSWORD } = process.env;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
if (!API_ID || !API_HASH || !APP_PASSWORD) {
  console.error('Remplis le fichier .env (voir .env.example) puis relance.');
  process.exit(1);
}
if (APP_PASSWORD.length < 12) {
  console.warn('[SECURITE] APP_PASSWORD fait moins de 12 caracteres : choisis un mot de passe long et unique avant la mise en ligne.');
}
try { fs.mkdirSync(MEDIA_DIR, { recursive: true }); } catch (e) { console.warn('Dossier médias local indisponible :', e.message); }
const SESS = path.join(DATA_DIR, 'session.txt'), STORE = path.join(DATA_DIR, 'store.json');
const defaultState = () => ({ notes: {}, tags: {}, payments: {}, employees: [], assign: {}, stats: {}, sales: [], media: {}, creator: { name: '', note: '' }, fans: {}, reminders: [], sent: {}, ppv: [], stepLog: {}, payLink: {} });
function normalizeState(raw) {
  const s = { ...defaultState(), ...(raw || {}) };
  s.scripts = (s.scripts || (s.replies || ['Salut ! Comment puis-je t’aider ?']).map((t) => ({ id: crypto.randomUUID().slice(0, 7), title: t.slice(0, 24), text: t }))).map(migrateScript);
  return s;
}
// Ancien format {id, title, text, media} -> nouveau format {id, title, steps: [{id, name, text, media, price}]}.
// L'id de l'étape est déterministe pour rester stable entre deux redémarrages.
function migrateScript(sc) {
  if (Array.isArray(sc.steps)) return sc;
  const { text, media, ...rest } = sc;
  return { ...rest, steps: [{ id: sc.id + '-1', name: '1', text: text || '', media: media || [], price: 0 }] };
}
function cleanScripts(list) {
  return (Array.isArray(list) ? list : []).filter((sc) => sc && sc.id).map((sc) => ({
    id: String(sc.id).slice(0, 40),
    title: String(sc.title || '').slice(0, 60),
    steps: (Array.isArray(sc.steps) ? sc.steps : []).filter((st) => st && st.id).map((st) => ({
      id: String(st.id).slice(0, 40),
      name: String(st.name || '').slice(0, 60),
      text: String(st.text || '').slice(0, 4000),
      price: Math.max(0, Math.round((Number(st.price) || 0) * 100) / 100),
      media: (Array.isArray(st.media) ? st.media : []).filter((m) => m && store.media[m.id]).map((m) => ({ id: m.id, name: store.media[m.id].name, mime: store.media[m.id].mime })),
    })),
  }));
}
let store = normalizeState(null);

const writeLocal = () => {
  const tmp = STORE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, STORE);
};

// Écriture Supabase sérialisée et légèrement différée (regroupe les rafales).
let flushTimer = null, flushPending = false, flushing = false, retryDelay = 250;
function saveStore() {
  if (!useSupabase) { writeLocal(); return; }
  flushPending = true;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flushState, 250);
}
async function flushState() {
  if (flushing) { flushPending = true; return; }
  flushing = true; flushPending = false;
  try {
    await saveState(structuredClone(store));
    retryDelay = 250;
  } catch (e) {
    console.error('Supabase (écriture) :', e.message);
    flushPending = true;
    retryDelay = 5000; // évite de spammer les logs si le schéma n'est pas encore créé
  }
  flushing = false;
  if (flushPending) { clearTimeout(flushTimer); flushTimer = setTimeout(flushState, retryDelay); }
}

process.on('unhandledRejection', (e) => console.error('Rejet non géré :', e?.message || e));
process.on('uncaughtException', (e) => console.error('Exception non gérée :', e?.message || e));
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
const TG_OPTS = { connectionRetries: 10, useWSS: true, requestRetries: 3, autoReconnect: true };
const makeClient = (sess) => new TelegramClient(new StringSession(sess || ''), Number(API_ID), API_HASH, TG_OPTS);
const fileSession = () => { try { return fs.existsSync(SESS) ? fs.readFileSync(SESS, 'utf8').trim() : ''; } catch { return ''; } };
let client = makeClient(process.env.TG_SESSION || fileSession());
let state = 'idle', waiter = null, lastError = '';
const entities = new Map();
let stars = null; // robot des Stars, démarré si BOT_TOKEN est défini
const STAR_EUR = Number(process.env.STAR_EUR) || 0.013; // valeur d'un Star en euros, pour les statistiques de ventes
const listeners = new Set();
const push = (d) => listeners.forEach((l) => visible(l.user, d.chatId) && l.res.write(`data: ${JSON.stringify(d)}\n\n`));
const ask = (s) => new Promise((res) => { state = s; waiter = res; });
let wd = null, lastLogin = 0, lastAttempt = 0, fails = 0;
const watchdog = () => {
  clearTimeout(wd);
  wd = setTimeout(() => {
    if (state !== 'connecting') return;
    state = 'idle'; waiter = null;
    lastError = 'Telegram n’a pas répondu à temps. Réessaie.';
    console.error('Telegram : délai dépassé pendant la connexion.');
    client.disconnect().catch(() => {});
  }, 45000);
};

let cache = [], cacheAt = 0;
async function listDialogs() {
  if (Date.now() - cacheAt < 10000) return cache;
  const out = [];
  for (const d of await client.getDialogs({ limit: 60 })) {
    if (!d.isUser || d.entity?.bot) continue;
    entities.set(String(d.id), d.entity);
    out.push({ id: String(d.id), name: d.title || 'Sans nom', unread: d.unreadCount, last: d.message?.message || '', out: !!d.message?.out, date: d.date, online: d.entity?.status?.className === 'UserStatusOnline', seen: (d.entity?.status?.className || '').replace('UserStatus', ''), lastSeen: d.entity?.status?.wasOnline ? d.entity.status.wasOnline * 1000 : 0 });
  }
  cache = out; cacheAt = Date.now();
  return out;
}
// --- Médias reçus/envoyés dans les conversations Telegram (affichés dans le chat) ---
const TGCACHE = path.join(DATA_DIR, 'tgcache');
try { fs.mkdirSync(TGCACHE, { recursive: true }); } catch (e) { console.warn('Cache médias Telegram indisponible :', e.message); }
const SAFE_MIME = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm|quicktime|x-matroska)|audio\/[a-z0-9.+-]+)$/i;
const mimeOf = (m) => (m.photo ? 'image/jpeg' : String(m.document?.mimeType || (m.voice ? 'audio/ogg' : '')).split(';')[0].trim().toLowerCase());
function kindOfTg(m) {
  if (!m.photo && !m.document) return null;
  const mi = mimeOf(m);
  if (m.sticker && !SAFE_MIME.test(mi)) return null;
  if (SAFE_MIME.test(mi)) return mi.startsWith('image/') ? 'photo' : mi.startsWith('video/') ? 'video' : 'audio';
  return m.document ? 'file' : null;
}
const TG_LABEL = { photo: '📷 Photo', video: '🎥 Vidéo', audio: '🎤 Audio', file: '📎 Fichier' };
const EXT = { jpeg: 'jpg', mpeg: 'mp3', quicktime: 'mov', 'x-matroska': 'mkv' };
const tgFiles = new Map(), tgInflight = new Map();
async function fetchTgMedia(ent, id, key) {
  const [m] = await client.getMessages(ent, { ids: id });
  if (!m || !(m.photo || m.document)) return null;
  if (Number(m.document?.size || 0) > 50 * 1024 * 1024) return { tooBig: true };
  const mime = mimeOf(m) || 'application/octet-stream';
  const sub = mime.split('/')[1] || 'bin';
  const file = path.join(TGCACHE, key + '.' + (EXT[sub] || sub.replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin'));
  const buf = await client.downloadMedia(m, {});
  if (!Buffer.isBuffer(buf) || !buf.length) return null;
  fs.writeFileSync(file, buf);
  return { file, mime, name: m.file?.name || '' };
}
// Les fichiers du cache sont jetables : on nettoie ce qui a plus de 3 jours.
setInterval(() => {
  try {
    for (const f of fs.readdirSync(TGCACHE)) {
      const fp = path.join(TGCACHE, f);
      if (Date.now() - fs.statSync(fp).mtimeMs > 3 * 864e5) { fs.rmSync(fp, { force: true }); }
    }
  } catch {}
}, 3600000).unref();

async function ready() {
  state = 'ready';
  await listDialogs().catch((e) => console.error('Telegram (conversations) :', e.message));
  client.addEventHandler((ev) => {
    const m = ev.message;
    // Seulement les conversations privées avec une personne : ni canaux, ni groupes, ni bots.
    const priv = ev.isPrivate ?? (m?.peerId?.className === 'PeerUser');
    if (!m || !priv || m.sender?.bot) return;
    cacheAt = 0;
    const cid = String(ev.chatId);
    push({ chatId: cid, name: cache.find((d) => d.id === cid)?.name || '', text: m.message || TG_LABEL[kindOfTg(m)] || '[média]', out: m.out });
  }, new NewMessage({}));
}
async function login(phone) {
  lastLogin = Date.now();
  try {
    try { await withTimeout(client.disconnect(), 5000, 'x'); } catch {}
    client = makeClient('');
    await client.start({
      phoneNumber: async () => phone,
      phoneCode: () => ask('need_code'),
      password: () => ask('need_password'),
      onError: (e) => { lastError = e.message; return false; },
    });
    const saved = client.session.save();
    try { fs.writeFileSync(SESS, saved); } catch (e) { console.warn('Session non écrite sur disque :', e.message); }
    store.tgSession = saved; saveStore();
    console.log('Telegram : connecté, session enregistrée.');
    lastError = '';
    await ready();
  } catch (e) { lastError = e.message; state = 'idle'; }
}

const MEDIA = MEDIA_DIR;
async function fileItem(file, mime) {
  if (useSupabase) return { buffer: await downloadMedia(file), mime };
  return { path: path.resolve(MEDIA, file), mime };
}
async function mediaItem(id) {
  const m = store.media[id];
  if (!m) return null;
  if (useSupabase) {
    // Fichier temporaire avec la bonne extension : gramJS détecte ainsi vidéo/audio/photo.
    const buffer = await downloadMedia(m.file);
    const tmp = path.join(os.tmpdir(), `tg-${crypto.randomUUID()}${path.extname(m.file) || ''}`);
    fs.writeFileSync(tmp, buffer);
    return { path: tmp, name: m.name, mime: m.mime, cleanup: true };
  }
  return { path: path.resolve(MEDIA, m.file), name: m.name, mime: m.mime };
}
async function savePreviewFile(file, buffer) {
  if (useSupabase) await uploadMedia(file, buffer, 'image/jpeg');
  else fs.writeFileSync(path.join(MEDIA, file), buffer);
}
async function ensurePreview(id) {
  const m = store.media[id];
  if (!m) return null;
  if (m.preview) return m.preview;
  const original = useSupabase ? await downloadMedia(m.file) : fs.readFileSync(path.join(MEDIA, m.file));
  const p = await makePreview(original, m.mime);
  const file = `preview-${id}.jpg`;
  await savePreviewFile(file, p.buffer);
  m.preview = file;
  saveStore();
  return file;
}
async function previewItem(id) {
  const file = await ensurePreview(id);
  if (!file) return null;
  return { ...(await fileItem(file, 'image/jpeg')), name: 'apercu.jpg' };
}
async function sendItems(ent, text, items, parseMode) {
  const mode = parseMode ? { parseMode } : {};
  if (!items.length) return client.sendMessage(ent, { message: text, ...mode });
  try {
    for (const [i, it] of items.entries()) {
      await client.sendFile(ent, {
        file: it.buffer ?? it.path,
        fileSize: it.buffer?.length,
        caption: i === 0 ? text : '',
        ...mode,
      });
    }
  } finally {
    for (const it of items) if (it.cleanup) fs.rmSync(it.path, { force: true });
  }
}
async function sendOne(ent, text, media = []) {
  const items = (await Promise.all(media.filter((m) => store.media[m]).map(mediaItem))).filter(Boolean);
  return sendItems(ent, text, items);
}
// blur = true : envoie les aperçus floutés ; false : envoie le contenu réel.
async function sendOffer(ent, text, media, blur, parseMode) {
  const ids = media.filter((m) => store.media[m]);
  const items = [];
  for (const id of ids) {
    try {
      const it = blur ? await previewItem(id) : await mediaItem(id);
      if (it) items.push(it);
    } catch (e) {
      console.error('Aperçu média', id, ':', e.message);
    }
  }
  if (!items.length) throw new Error('Aucun média n’a pu être préparé');
  return sendItems(ent, text, items, parseMode);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bump = (id) => { const st = (store.stats[id] ||= {}); st[day()] = (st[day()] || 0) + 1; };
const logStep = (chat, step) => { if (typeof step !== 'string' || !step) return; (store.stepLog[chat] ||= {})[step] = Date.now(); };
const logSent = (chat, media, by) => { const l = (store.sent[chat] ||= []); media.filter((m) => store.media[m]).forEach((m) => l.push({ m, t: Date.now(), by })); };
let job = null;

const app = express();
app.set('trust proxy', 1);

// CORS : autorise le front-end Netlify (liste séparée par des virgules dans CORS_ORIGIN).
const ORIGINS = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && (ORIGINS.includes('*') || ORIGINS.includes(origin))) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'content-type,x-token,x-name');
    res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.set('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json());
const tokens = new Map();
const h = (fn) => (req, res) => fn(req, res).catch((e) => res.status(500).json({ error: e.message }));
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const accessOf = (u) => (u.role === 'admin' ? 'all' : store.employees.find((e) => e.id === u.id)?.access ?? 'assigned');
const visible = (u, id) => { const a = accessOf(u); return a === 'all' || (a === 'assigned' && store.assign[id] === u.id); };
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Réservé à l’administrateur' }));
const day = () => new Date().toISOString().slice(0, 10);

// Sonde publique pour les hébergeurs (Render, UptimeRobot, etc.).
app.get('/api/health', (_, res) => res.json({ ok: true, state, uptime: process.uptime() }));

app.post('/api/login', (req, res) => {
  const { name = '', password = '' } = req.body;
  const n = name.trim().toLowerCase();
  let user = null;
  if (n === 'admin' && password === APP_PASSWORD) user = { id: 'admin', role: 'admin', name: 'Admin' };
  else {
    const e = store.employees.find((x) => x.name.toLowerCase() === n);
    if (e && hash(password, e.salt) === e.hash) user = { id: e.id, role: 'chatter', name: e.name };
  }
  if (!user) return setTimeout(() => res.status(401).json({ error: 'Nom ou mot de passe incorrect' }), 800);
  const t = crypto.randomUUID(); tokens.set(t, user); res.json({ token: t });
});
app.use('/api', (req, res, next) => {
  const u = tokens.get(req.get('x-token') || req.query.t);
  if (!u) return res.status(401).json({ error: 'Non autorisé' });
  req.user = u; next();
});

app.get('/api/status', (req, res) => res.json({ state, error: lastError, role: req.user.role, name: req.user.name, access: accessOf(req.user) }));
app.post('/api/tg/phone', admin, (req, res) => { lastError = ''; state = 'connecting'; watchdog(); login(req.body.phone); res.json({ ok: true }); });
const feed = (req, res) => { const w = waiter; waiter = null; state = 'connecting'; watchdog(); w?.(req.body.value); res.json({ ok: true }); };
app.post('/api/tg/code', admin, feed);
app.post('/api/tg/password', admin, feed);

app.get('/api/dialogs', h(async (req, res) => {
  const list = (await listDialogs()).filter((d) => visible(req.user, d.id));
  res.json(list.map((d) => {
    const f = store.fans[d.id] || {};
    return { ...d, to: store.assign[d.id] || null, fav: !!f.fav, hidden: !!f.hidden, flag: !!f.flag, type: f.type || '', spent: store.sales.filter((x) => x.chat === d.id).reduce((n, x) => n + x.amount, 0) };
  }));
}));
app.get('/api/messages/:id', h(async (req, res) => {
  if (!visible(req.user, req.params.id)) return res.status(403).json({ error: 'Conversation non assignée' });
  const ent = entities.get(req.params.id);
  if (!ent) return res.status(404).json({ error: 'Conversation introuvable' });
  const ms = await client.getMessages(ent, { limit: 60 });
  client.markAsRead(ent).then(() => { cacheAt = 0; }).catch(() => {});
  res.json(ms.reverse().map((m) => {
    const kind = kindOfTg(m);
    return { id: m.id, text: m.message || (kind ? '' : '[média]'), out: m.out, date: m.date * 1000, media: kind, fname: kind === 'file' ? (m.file?.name || '') : undefined };
  }));
}));
// Média d'un message Telegram (photo, vidéo, audio, fichier), mis en cache sur disque.
app.get('/api/tgmedia/:chat/:msg', h(async (req, res) => {
  const { chat } = req.params, id = Number(req.params.msg);
  if (!visible(req.user, chat)) return res.sendStatus(403);
  const ent = entities.get(chat);
  if (!ent || !Number.isInteger(id)) return res.sendStatus(404);
  const key = (chat + '-' + id).replace(/[^a-zA-Z0-9_-]/g, '');
  let hit = tgFiles.get(key);
  if (hit?.file && !fs.existsSync(hit.file)) { tgFiles.delete(key); hit = null; }
  if (!hit) {
    if (!tgInflight.has(key)) tgInflight.set(key, fetchTgMedia(ent, id, key).finally(() => tgInflight.delete(key)));
    hit = await tgInflight.get(key);
    if (hit?.file) tgFiles.set(key, hit);
  }
  if (!hit) return res.sendStatus(404);
  if (hit.tooBig) return res.status(413).json({ error: 'Fichier trop lourd (50 Mo maximum)' });
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' });
  if (SAFE_MIME.test(hit.mime)) res.type(hit.mime);
  else { res.type('application/octet-stream'); res.attachment(hit.name || 'fichier'); }
  res.sendFile(hit.file);
}));
app.post('/api/send', h(async (req, res) => {
  if (!visible(req.user, req.body.id)) return res.status(403).json({ error: 'Conversation non assignée' });
  const ent = entities.get(req.body.id);
  if (!ent) return res.status(404).json({ error: 'Conversation introuvable' });
  if (!req.body.text?.trim() && !req.body.media?.length) return res.status(400).json({ error: 'Message vide' });
  await sendOne(ent, req.body.text || '', req.body.media);
  if (req.body.media?.length) logSent(req.body.id, req.body.media, req.user.id);
  logStep(req.body.id, req.body.step);
  bump(req.user.id); saveStore();
  res.json({ ok: true });
}));

app.get('/api/store', (req, res) => {
  const mine = (o) => Object.fromEntries(Object.entries(o).filter(([id]) => visible(req.user, id)));
  res.json({
    scripts: store.scripts, payments: store.payments, creator: store.creator, notes: mine(store.notes), tags: mine(store.tags),
    employees: req.user.role === 'admin' ? store.employees.map(({ id, name }) => ({ id, name })) : [],
  });
});
app.put('/api/store', admin, (req, res) => {
  if (req.body.scripts !== undefined) store.scripts = cleanScripts(req.body.scripts);
  store.payments = req.body.payments ?? store.payments;
  saveStore(); res.json({ ok: true });
});
app.put('/api/note', (req, res) => {
  const { id, notes, tags } = req.body;
  if (!visible(req.user, id)) return res.status(403).json({ error: 'Conversation non assignée' });
  if (notes !== undefined) store.notes[id] = notes;
  if (tags !== undefined) store.tags[id] = tags;
  saveStore(); res.json({ ok: true });
});
app.put('/api/assign', admin, (req, res) => {
  const { id, employeeId } = req.body;
  if (employeeId) store.assign[id] = employeeId; else delete store.assign[id];
  saveStore(); res.json({ ok: true });
});

app.get('/api/employees', admin, (_, res) => {
  const month = day().slice(0, 7);
  res.json(store.employees.map((e) => {
    const st = store.stats[e.id] || {};
    return {
      id: e.id, name: e.name, access: e.access ?? 'assigned', today: st[day()] || 0,
      month: Object.entries(st).filter(([d]) => d.startsWith(month)).reduce((n, [, v]) => n + v, 0),
      chats: Object.values(store.assign).filter((x) => x === e.id).length,
    };
  }));
});
app.post('/api/employees', admin, (req, res) => {
  const { name = '', password = '' } = req.body;
  const n = name.trim().toLowerCase();
  if (!n || password.length < 6) return res.status(400).json({ error: 'Nom requis et mot de passe de 6 caractères minimum' });
  if (n === 'admin' || store.employees.some((e) => e.name.toLowerCase() === n)) return res.status(400).json({ error: 'Ce nom existe déjà' });
  const salt = crypto.randomBytes(8).toString('hex');
  store.employees.push({ id: crypto.randomUUID().slice(0, 8), name: name.trim(), access: 'assigned', salt, hash: hash(password, salt) });
  saveStore(); res.json({ ok: true });
});
app.put('/api/employees/:id', admin, (req, res) => {
  const e = store.employees.find((x) => x.id === req.params.id);
  if (!e || !['none', 'assigned', 'all'].includes(req.body.access)) return res.status(400).json({ error: 'Demande invalide' });
  e.access = req.body.access; saveStore(); res.json({ ok: true });
});
app.put('/api/me/password', (req, res) => {
  const e = store.employees.find((x) => x.id === req.user.id);
  if (!e) return res.status(400).json({ error: 'Le mot de passe admin se change dans le fichier .env' });
  if (hash(req.body.old || '', e.salt) !== e.hash) return res.status(400).json({ error: 'Ancien mot de passe incorrect' });
  if ((req.body.password || '').length < 6) return res.status(400).json({ error: '6 caractères minimum' });
  e.salt = crypto.randomBytes(8).toString('hex'); e.hash = hash(req.body.password, e.salt);
  saveStore(); res.json({ ok: true });
});
app.post('/api/translate', h(async (req, res) => {
  const { text = '', to = 'fr' } = req.body;
  if (!String(text).trim() || text.length > 1500 || !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(to)) return res.status(400).json({ error: 'Texte ou langue invalide' });
  let out;
  if (process.env.GOOGLE_TRANSLATE_KEY) {
    const r = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + process.env.GOOGLE_TRANSLATE_KEY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: text, target: to, format: 'text' }) });
    const j = await r.json(); out = j.data?.translations?.[0]?.translatedText;
    if (!out) throw new Error(j.error?.message || 'Traduction impossible');
  } else {
    const de = process.env.TRANSLATE_EMAIL ? '&de=' + encodeURIComponent(process.env.TRANSLATE_EMAIL) : '';
    const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + encodeURIComponent('autodetect|' + to) + de);
    const j = await r.json(); out = j.responseData?.translatedText;
    if (!out || Number(j.responseStatus) !== 200) throw new Error(j.responseDetails || 'Traduction impossible');
  }
  res.json({ text: out });
}));
app.delete('/api/employees/:id', admin, (req, res) => {
  store.employees = store.employees.filter((e) => e.id !== req.params.id);
  for (const k of Object.keys(store.assign)) if (store.assign[k] === req.params.id) delete store.assign[k];
  for (const [t, u] of tokens) if (u.id === req.params.id) tokens.delete(t);
  saveStore(); res.json({ ok: true });
});

app.post('/api/sales', (req, res) => {
  const { id, amount, method, kind } = req.body;
  if (!visible(req.user, id)) return res.status(403).json({ error: 'Conversation non assignée' });
  const a = Number(amount);
  if (!(a > 0)) return res.status(400).json({ error: 'Montant invalide' });
  store.sales.push({ id: crypto.randomUUID().slice(0, 8), day: day(), chat: id, emp: req.user.id, amount: a, method: ['stars', 'giftcard', 'iban', 'paypal'].includes(method) ? method : 'autre', kind: ['abo', 'tip', 'ppv', 'live'].includes(kind) ? kind : 'autre' });
  saveStore(); res.json({ ok: true });
});

app.get('/api/dashboard', h(async (req, res) => {
  const u = req.user, adm = u.role === 'admin', month = day().slice(0, 7);
  const ids = adm ? ['admin', ...store.employees.map((e) => e.id)] : [u.id];
  const msgs = (list, pred) => list.reduce((n, id) => n + Object.entries(store.stats[id] || {}).filter(([d]) => pred(d)).reduce((m, [, v]) => m + v, 0), 0);
  const sales = store.sales.filter((x) => adm || x.emp === u.id);
  const sum = (a) => a.reduce((n, x) => n + x.amount, 0);
  const byMethod = {};
  sales.filter((x) => x.day.startsWith(month)).forEach((x) => { byMethod[x.method] = (byMethod[x.method] || 0) + x.amount; });
  const dl = (await listDialogs().catch(() => [])).filter((d) => visible(u, d.id));
  const names = { admin: 'Admin', ...Object.fromEntries(store.employees.map((e) => [e.id, e.name])) };
  res.json({
    msgsToday: msgs(ids, (d) => d === day()), msgsMonth: msgs(ids, (d) => d.startsWith(month)),
    salesToday: sum(sales.filter((x) => x.day === day())), salesMonth: sum(sales.filter((x) => x.day.startsWith(month))),
    byMethod,
    week: [...Array(7)].map((_, i) => {
      const d = new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10);
      return { d, msgs: msgs(ids, (x) => x === d), sales: sum(sales.filter((x) => x.day === d)) };
    }),
    unread: dl.filter((x) => x.unread > 0).length, todo: dl.filter((x) => !x.out && x.last).length, chats: dl.length,
    team: adm ? ids.map((id) => ({ name: names[id], msgs: msgs([id], (d) => d.startsWith(month)), sales: sum(store.sales.filter((x) => x.emp === id && x.day.startsWith(month))) })) : [],
  });
}));

app.post('/api/media', admin, express.raw({ type: '*/*', limit: '60mb' }), h(async (req, res) => {
  let name = 'fichier';
  try { name = decodeURIComponent(req.get('x-name') || name).slice(0, 80); } catch {}
  const ext = ((name.match(/\.([a-z0-9]{1,5})$/i) || [])[1] || 'bin').toLowerCase();
  const id = crypto.randomUUID().slice(0, 10), file = id + '.' + ext;
  const mime = req.get('content-type') || 'application/octet-stream';
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Fichier vide' });
  if (useSupabase) await uploadMedia(file, req.body, mime);
  else fs.writeFileSync(path.join(MEDIA, file), req.body);
  // Aperçu verrouillé généré une fois pour toutes (flou ou visuel cadenas).
  const preview = await makePreview(req.body, mime);
  const previewFile = `preview-${id}.jpg`;
  await savePreviewFile(previewFile, preview.buffer);
  store.media[id] = { name, mime, file, size: req.body.length, preview: previewFile };
  saveStore(); res.json({ id, name, mime, preview: previewFile });
}));
app.get('/api/media/:id', h(async (req, res) => {
  const m = store.media[req.params.id];
  if (!m) return res.sendStatus(404);
  const wantPreview = req.query.preview === '1';
  const file = wantPreview ? ((await ensurePreview(req.params.id)) || m.file) : m.file;
  const mime = wantPreview ? 'image/jpeg' : m.mime;
  if (useSupabase) {
    // URL signée temporaire : le bucket reste privé et le fichier est servi par Supabase.
    res.set('Cache-Control', 'private, max-age=3000');
    return res.redirect(302, await signedMediaUrl(file, 3600));
  }
  res.set('X-Content-Type-Options', 'nosniff'); res.type(mime);
  res.sendFile(path.resolve(MEDIA, file));
}));
app.delete('/api/media/:id', admin, h(async (req, res) => {
  const m = store.media[req.params.id];
  if (m) {
    for (const f of [m.file, m.preview]) {
      if (!f) continue;
      if (useSupabase) await removeMedia(f).catch((e) => console.error('Suppression média :', e.message));
      else fs.rmSync(path.join(MEDIA, f), { force: true });
    }
    delete store.media[req.params.id]; saveStore();
  }
  res.json({ ok: true });
}));

app.post('/api/massdm', admin, (req, res) => {
  if (job && !job.done) return res.status(409).json({ error: 'Un envoi est déjà en cours' });
  const ids = [...new Set(req.body.ids || [])].filter((id) => entities.has(id)).slice(0, 100);
  const text = (req.body.text || '').trim(), media = req.body.media || [];
  if (!ids.length || (!text && !media.length)) return res.status(400).json({ error: 'Choisis des conversations et écris un message' });
  job = { total: ids.length, sent: 0, failed: 0, done: false, error: '' };
  res.json({ ok: true });
  (async () => {
    for (const id of ids) {
      try {
        const nom = (cache.find((d) => d.id === id)?.name || '').split(' ')[0];
        await sendOne(entities.get(id), text.replace(/\{nom\}/g, nom), media);
        job.sent++; bump(req.user.id); if (media.length) logSent(id, media, req.user.id);
      } catch (e) {
        job.failed++;
        if (/FLOOD/.test(e.message)) { job.error = 'Telegram demande une pause : envoi arrêté'; break; }
      }
      await sleep(3000 + Math.random() * 4000);
    }
    job.done = true; saveStore();
  })();
});
app.get('/api/massdm', admin, (_, res) => res.json(job || { done: true, total: 0, sent: 0, failed: 0, error: '' }));

app.get('/api/media', (_, res) => res.json(Object.entries(store.media).map(([id, m]) => ({ id, name: m.name, mime: m.mime, size: m.size ?? null, preview: !!m.preview }))));

app.put('/api/creator', admin, (req, res) => {
  store.creator = { name: String(req.body.name || '').slice(0, 60), note: String(req.body.note || '') };
  saveStore(); res.json({ ok: true });
});
app.put('/api/fan', (req, res) => {
  const { id, ...p } = req.body;
  if (!visible(req.user, id)) return res.status(403).json({ error: 'Conversation non assignée' });
  const f = (store.fans[id] ||= {});
  for (const k of ['acq', 'bday', 'byear', 'fav', 'hidden', 'flag', 'type']) if (k in p) f[k] = p[k];
  if (f.type && !['timewaster', 'nomoney', 'spender', 'whale'].includes(f.type)) f.type = '';
  saveStore(); res.json({ ok: true });
});
app.get('/api/fan/:id', (req, res) => {
  const id = req.params.id;
  if (!visible(req.user, id)) return res.status(403).json({ error: 'Conversation non assignée' });
  const sales = store.sales.filter((x) => x.chat === id), byKind = {};
  sales.forEach((x) => { const k = x.kind || 'autre'; byKind[k] = (byKind[k] || 0) + x.amount; });
  res.json({
    profile: store.fans[id] || {},
    spend: { total: sales.reduce((n, x) => n + x.amount, 0), byKind },
    sent: store.sent[id] || [],
    steps: store.stepLog[id] || {},
    ppv: store.ppv.filter((o) => o.chat === id && !o.paid),
    reminders: store.reminders.filter((r) => r.chat === id && !r.done),
  });
});

app.get('/api/reminders', (req, res) => res.json(store.reminders.filter((r) => !r.done && visible(req.user, r.chat))));
app.post('/api/reminders', (req, res) => {
  const { chat, text, at } = req.body, t = new Date(at).getTime();
  if (!visible(req.user, chat)) return res.status(403).json({ error: 'Conversation non assignée' });
  if (!String(text || '').trim() || !t) return res.status(400).json({ error: 'Texte et date requis' });
  store.reminders.push({ id: crypto.randomUUID().slice(0, 8), chat, text: String(text).slice(0, 200), at: t, by: req.user.id, done: false });
  saveStore(); res.json({ ok: true });
});
app.put('/api/reminders/:id', (req, res) => {
  const r = store.reminders.find((x) => x.id === req.params.id);
  if (r && visible(req.user, r.chat)) { r.done = true; saveStore(); }
  res.json({ ok: true });
});

app.post('/api/ppv', h(async (req, res) => {
  const { id, media = [], price, text = '', blur = true, step, link = false } = req.body;
  const st = Math.floor(Number(req.body.stars)) || 0;
  const p = st > 0 ? Math.max(0.01, Math.round(st * STAR_EUR * 100) / 100) : Math.round(Number(price) * 100) / 100;
  if (st > 0) {
    if (!stars) return res.status(400).json({ error: 'Les Stars ne sont pas activées sur ce serveur (BOT_TOKEN manquant)' });
    if (st > MAX_STARS) return res.status(400).json({ error: `Maximum ${MAX_STARS} Stars` });
    const err = starsMediaError(media.map((m) => store.media[m]).filter(Boolean));
    if (err) return res.status(400).json({ error: err });
  }
  if (!visible(req.user, id)) return res.status(403).json({ error: 'Conversation non assignée' });
  if (!(p > 0) || !media.filter((m) => store.media[m]).length || !text.trim()) return res.status(400).json({ error: 'Média, prix et message requis' });
  const ent = entities.get(id);
  if (!ent) return res.status(404).json({ error: 'Conversation introuvable' });
  const locked = link || st > 0 || blur !== false; // un lien de paiement implique toujours un aperçu flouté
  const offer = { id: crypto.randomUUID().slice(0, 8), chat: id, media: media.filter((m) => store.media[m]), price: p, paid: false, emp: req.user.id, day: day(), blur: locked, proof: null };
  let msg = text.replace(/\{prix\}/g, st > 0 ? st + ' ⭐' : p + ' €'), parseMode;
  if (st > 0) {
    offer.code = newCode(); offer.stars = st;
    const html = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    msg = `${html(msg)}\n\n👉 <a href="https://t.me/${stars.username}?start=${offer.code}">Débloquer ici</a>`;
    parseMode = 'html';
  } else if (link) {
    if (!publicBase()) return res.status(400).json({ error: 'Ajoute PUBLIC_URL (adresse du serveur) dans les variables d’environnement' });
    if (!methodsOf(store.payLink).length) return res.status(400).json({ error: 'Configure au moins un moyen de paiement dans l’onglet Paiements' });
    offer.code = newCode();
    const html = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    msg = `${html(msg)}\n\n👉 <a href="${publicBase()}/p/${offer.code}">Paie-moi ici maintenant</a>`;
    parseMode = 'html';
  }
  // L'offre est enregistrée avant l'envoi pour que le lien fonctionne dès sa réception.
  store.ppv.push(offer);
  try { await sendOffer(ent, msg, offer.media, locked, parseMode); }
  catch (e) { store.ppv = store.ppv.filter((x) => x !== offer); throw e; }
  logStep(id, step);
  bump(req.user.id); saveStore(); res.json({ ok: true });
}));
const unlocking = new Set();
app.post('/api/ppv/:pid/paid', h(async (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (!o || o.paid || !visible(req.user, o.chat)) return res.status(404).json({ error: 'Offre introuvable' });
  if (o.blur !== false && !o.proof) return res.status(400).json({ error: 'Ajoute la preuve photo du paiement avant de déverrouiller' });
  const ent = entities.get(o.chat);
  if (!ent) return res.status(404).json({ error: 'Conversation introuvable' });
  // Un double clic ne doit pas envoyer le contenu deux fois.
  if (unlocking.has(o.id)) return res.status(409).json({ error: 'Validation déjà en cours' });
  unlocking.add(o.id);
  try {
    // Si l'aperçu était flouté, on envoie maintenant le contenu réel.
    if (o.blur !== false) {
      await sendOne(ent, '', o.media);
      logSent(o.chat, o.media, req.user.id);
    }
  } finally { unlocking.delete(o.id); }
  o.paid = true;
  o.paidAt = Date.now();
  o.paidBy = req.user.id;
  const method = ['stars', 'giftcard', 'iban', 'paypal'].includes(req.body.method) ? req.body.method : 'autre';
  store.sales.push({ id: crypto.randomUUID().slice(0, 8), day: day(), chat: o.chat, emp: req.user.id, amount: o.price, method, kind: 'ppv' });
  bump(req.user.id); saveStore(); res.json({ ok: true });
}));
// Preuve de paiement (photo envoyée par le client, importée par le chatteur).
async function saveProof(o, buffer, mime, by) {
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  const file = `proof-${o.id}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
  if (useSupabase) await uploadMedia(file, buffer, mime);
  else fs.writeFileSync(path.join(MEDIA, file), buffer);
  if (o.proof?.file && o.proof.file !== file) {
    if (useSupabase) await removeMedia(o.proof.file).catch(() => {});
    else fs.rmSync(path.join(MEDIA, o.proof.file), { force: true });
  }
  o.proof = { file, mime, name: 'Preuve de paiement', at: Date.now(), by };
  saveStore();
  return o.proof;
}
app.post('/api/ppv/:pid/proof', express.raw({ type: '*/*', limit: '15mb' }), h(async (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (!o || !visible(req.user, o.chat)) return res.status(404).json({ error: 'Offre introuvable' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Image vide' });
  const mime = req.get('content-type') || 'image/jpeg';
  if (!mime.startsWith('image/')) return res.status(400).json({ error: 'La preuve doit être une image' });
  res.json({ ok: true, proof: await saveProof(o, req.body, mime, req.user.id) });
}));
// Récupère directement la dernière photo reçue du client dans Telegram.
app.post('/api/ppv/:pid/proof/telegram', h(async (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (!o || !visible(req.user, o.chat)) return res.status(404).json({ error: 'Offre introuvable' });
  const ent = entities.get(o.chat);
  if (!ent) return res.status(404).json({ error: 'Conversation introuvable' });
  const msgs = await client.getMessages(ent, { limit: 30 });
  const photo = msgs.find((m) => !m.out && (m.photo || (m.document && String(m.document.mimeType || '').startsWith('image/'))));
  if (!photo) return res.status(404).json({ error: 'Aucune photo reçue du client pour l’instant' });
  const buffer = await client.downloadMedia(photo, {});
  if (!Buffer.isBuffer(buffer) || !buffer.length) return res.status(400).json({ error: 'Photo illisible' });
  res.json({ ok: true, proof: await saveProof(o, buffer, 'image/jpeg', req.user.id) });
}));
app.get('/api/ppv/:pid/proof', h(async (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (!o || !o.proof || !visible(req.user, o.chat)) return res.sendStatus(404);
  if (useSupabase) return res.redirect(302, await signedMediaUrl(o.proof.file, 3600));
  res.set('X-Content-Type-Options', 'nosniff'); res.type(o.proof.mime);
  res.sendFile(path.resolve(MEDIA, o.proof.file));
}));
app.delete('/api/ppv/:pid', h(async (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (o && visible(req.user, o.chat)) {
    if (o.proof?.file) {
      if (useSupabase) await removeMedia(o.proof.file).catch(() => {});
      else fs.rmSync(path.join(MEDIA, o.proof.file), { force: true });
    }
    store.ppv = store.ppv.filter((x) => x !== o); saveStore();
  }
  res.json({ ok: true });
}));

app.get('/api/stars', (_, res) => res.json({ enabled: !!stars }));
app.get('/api/paylink', admin, (_, res) => res.json({ ...store.payLink, publicUrl: publicBase() }));
app.put('/api/paylink', admin, (req, res) => {
  try { store.payLink = cleanPayLink(req.body); } catch (e) { return res.status(400).json({ error: e.message }); }
  saveStore(); res.json({ ok: true });
});
const fanName = (id) => cache.find((d) => d.id === id)?.name || 'Fan';
app.get('/api/claims', admin, (_, res) => res.json(store.ppv.filter((o) => !o.paid && o.claim?.status === 'pending')
  .map((o) => ({ id: o.id, chat: o.chat, name: fanName(o.chat), price: o.price, method: o.claim.method, at: o.claim.at, ref: payRef(o) }))));
app.post('/api/claims/:pid/refuse', admin, (req, res) => {
  const o = store.ppv.find((x) => x.id === req.params.pid);
  if (!o || o.paid || o.claim?.status !== 'pending') return res.status(404).json({ error: 'Paiement introuvable' });
  o.claim.status = 'refused'; saveStore(); res.json({ ok: true });
});

app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  const l = { res, user: req.user };
  listeners.add(l);
  req.on('close', () => listeners.delete(l));
});

payRoutes(app, {
  getStore: () => store,
  saveProof,
  save: saveStore,
  previewBuffer: async (id) => {
    const file = await ensurePreview(id);
    return useSupabase ? downloadMedia(file) : fs.readFileSync(path.join(MEDIA, file));
  },
  onClaim: (o) => console.log(`Paiement à vérifier : offre ${o.id}`),
});

app.use(express.static(path.join(ROOT, 'dist')));

async function migrateLocalMedia() {
  try {
    const existing = await listMediaFiles();
    let n = 0;
    const files = [];
    for (const m of Object.values(store.media || {})) {
      if (m?.file) files.push([m.file, m.mime]);
      if (m?.preview) files.push([m.preview, 'image/jpeg']);
    }
    for (const o of store.ppv || []) if (o?.proof?.file) files.push([o.proof.file, o.proof.mime]);
    for (const [file, mime] of files) {
      if (existing.has(file)) continue;
      const local = path.join(MEDIA_DIR, file);
      if (!fs.existsSync(local)) continue;
      await uploadMedia(file, fs.readFileSync(local), mime || 'application/octet-stream');
      n++;
    }
    if (n) console.log(`${n} fichier(s) local(aux) migré(s) vers Supabase Storage.`);
  } catch (e) {
    console.error('Migration des médias locaux :', e.message);
  }
}

const sessionCandidates = () => [...new Set([store.tgSession, process.env.TG_SESSION, fileSession()].filter(Boolean))];
async function connectTelegram() {
  lastAttempt = Date.now();
  const cands = sessionCandidates();
  if (!cands.length) { state = 'idle'; console.log('Telegram : aucune session, connexion par numéro requise.'); return false; }
  state = 'connecting';
  for (const sess of cands) {
    try {
      console.log('Telegram : connexion avec une session enregistrée…');
      try { await withTimeout(client.disconnect(), 5000, 'x'); } catch {}
      client = makeClient(sess);
      await withTimeout(client.connect(), 30000, 'Telegram ne répond pas (connexion)');
      if (await withTimeout(client.checkAuthorization(), 30000, 'Telegram ne répond pas (vérification de la session)')) {
        console.log('Telegram : session valide.');
        if (store.tgSession !== sess) { store.tgSession = sess; saveStore(); }
        lastError = '';
        await ready();
        return true;
      }
      console.error('Telegram : session refusée.');
      lastError = 'Session Telegram expirée.';
    } catch (e) { console.error('Telegram :', e.message); lastError = e.message; }
  }
  state = 'idle';
  return false;
}
function supervise() {
  setInterval(async () => {
    try {
      if (state === 'ready') {
        try { await withTimeout(client.getMe(), 20000, 'ping'); fails = 0; return; }
        catch (e) {
          fails++; console.error('Telegram : ping échoué (' + fails + ') :', e.message);
          if (fails < 2) return;
          fails = 0; console.log('Telegram : reconnexion…');
          try { await withTimeout(client.disconnect(), 5000, 'x'); } catch {}
          try {
            await withTimeout(client.connect(), 30000, 'connexion');
            if (await withTimeout(client.checkAuthorization(), 30000, 'vérification')) { console.log('Telegram : reconnecté.'); return; }
          } catch (x) { console.error('Telegram : reconnexion échouée :', x.message); }
          await connectTelegram();
        }
      } else if (state === 'idle' && sessionCandidates().length && Date.now() - lastLogin > 180000 && Date.now() - lastAttempt > 60000) {
        await connectTelegram();
      }
    } catch (e) { console.error('Supervision Telegram :', e.message); }
  }, 60000);
}

async function boot() {
  let raw = null;
  if (useSupabase) raw = await loadState();
  if (!raw) {
    try { raw = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch {}
  }
  store = normalizeState(raw);
  console.log(useSupabase ? 'Stockage : Supabase (état + médias).' : 'Stockage : fichiers locaux (data/).');

  // On écoute d'abord : l'hébergeur peut valider /api/health même si Telegram
  // met quelques secondes à se connecter ou si les médias migrent en arrière-plan.
  app.listen(PORT, HOST, () => console.log(`CMS prêt : http://${HOST}:${PORT} (données : ${useSupabase ? 'Supabase' : DATA_DIR})`));
  if (process.env.RENDER_EXTERNAL_URL) setInterval(() => fetch(process.env.RENDER_EXTERNAL_URL + '/api/health').catch(() => {}), 8 * 60 * 1000);

  if (useSupabase) {
    saveStore(); // crée/rafraîchit app_state et les tables miroir
    await migrateLocalMedia();
  }

  if (process.env.BOT_TOKEN) {
    startStars({
      token: process.env.BOT_TOKEN,
      getStore: () => store,
      caption: process.env.STARS_CAPTION || 'Voilà ce que je t’ai préparé 💛',
      thanks: process.env.STARS_THANKS || 'Merci 💛 Profite bien !',
      readMedia: async (mid) => {
        const m = store.media[mid];
        if (!m) return null;
        return { buffer: useSupabase ? await downloadMedia(m.file) : fs.readFileSync(path.join(MEDIA, m.file)), mime: m.mime || '' };
      },
      onPaid: (o) => {
        o.paid = true; o.paidAt = Date.now(); o.paidBy = o.emp;
        store.sales.push({ id: crypto.randomUUID().slice(0, 8), day: day(), chat: o.chat, emp: o.emp, amount: o.price, method: 'stars', kind: 'ppv' });
        saveStore();
        push({ chatId: o.chat, name: cache.find((d) => d.id === o.chat)?.name || 'Fan', text: `⭐ ${o.stars} Stars reçues, contenu débloqué`, out: false });
      },
      onError: (o, e) => {
        console.error('Stars, envoi du média :', e.message);
        push({ chatId: o.chat, name: 'Stars', text: 'Envoi impossible : ' + e.message, out: false });
      },
    }).then((s) => { stars = s; console.log(`Stars : prêt (lien t.me/${s.username})`); })
      .catch((e) => console.error('Stars : démarrage impossible, vérifie BOT_TOKEN :', e.message));
  }

  await connectTelegram();
  supervise();
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    try {
      if (useSupabase) { clearTimeout(flushTimer); await saveState(structuredClone(store)); }
    } catch (e) { console.error('Sauvegarde à l’arrêt :', e.message); }
    process.exit(0);
  });
}

boot().catch((e) => { console.error('Démarrage :', e.message); process.exit(1); });
