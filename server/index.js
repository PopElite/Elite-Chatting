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
const defaultState = () => ({ notes: {}, tags: {}, payments: {}, employees: [], assign: {}, stats: {}, sales: [], media: {}, creator: { name: '', note: '' }, fans: {}, reminders: [], sent: {}, ppv: [], scriptSent: {} });

function normalizeScripts(rawScripts, rawReplies) {
  const base = Array.isArray(rawScripts) && rawScripts.length
    ? rawScripts
    : (rawReplies || ['Salut ! Comment puis-je t’aider ?']).map((t) => ({ id: crypto.randomUUID().slice(0, 7), title: t.slice(0, 24), text: t }));
  return base.map((sc) => {
    const id = sc.id || crypto.randomUUID().slice(0, 7);
    const title = String(sc.title || 'Script').slice(0, 80);
    const rawSteps = Array.isArray(sc.steps) && sc.steps.length
      ? sc.steps
      : [{ id: crypto.randomUUID().slice(0, 7), label: 'Message principal', text: sc.text || '', price: Number(sc.price) || 0, media: sc.media || [] }];
    const steps = rawSteps.map((st, idx) => ({
      id: st.id || crypto.randomUUID().slice(0, 7),
      label: String(st.label || `Étape ${idx + 1}`).slice(0, 80),
      text: String(st.text || ''),
      price: Math.max(0, Number(st.price) || 0),
      media: Array.isArray(st.media) ? st.media : [],
    }));
    return {
      id,
      title,
      steps,
      text: sc.text ?? steps[0]?.text ?? '',
      media: sc.media ?? steps.flatMap((s) => s.media || []),
    };
  });
}

function normalizeState(raw) {
  const s = { ...defaultState(), ...(raw || {}) };
  s.scripts = normalizeScripts(s.scripts, s.replies);
  s.scriptSent ||= {};
  return s;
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
    retryDelay = 5000;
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
async function ready() {
  state = 'ready';
  await listDialogs().catch((e) => console.error('Telegram (conversations) :', e.message));
  client.addEventHandler((ev) => {
    const m = ev.message;
    cacheAt = 0;
    const cid = String(ev.chatId);
    push({ chatId: cid, name: cache.find((d) => d.id === cid)?.name || '', text: m.message || '[média]', out: m.out });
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
async function sendItems(ent, text, items) {
  if (!items.length) return client.sendMessage(ent, { message: text });
  try {
    for (const [i, it] of items.entries()) {
      await client.sendFile(ent, {
        file: it.buffer ?? it.path,
        fileSize: it.buffer?.length,
        caption: i === 0 ? text : '',
      });
    }
  } finally {
    for (const it of items) if (it.cleanup) fs.rmSync(it.path, { force: true });
  }
}
async function sendOne(ent, text, media = []) {
  const mediaIds = (media || []).map((x) => (typeof x === 'string' ? x : x?.id)).filter((id) => id && store.media[id]);
  const items = (await Promise.all(mediaIds.map(mediaItem))).filter(Boolean);
  return sendItems(ent, text, items);
}
async function sendOffer(ent, text, media, blur) {
  const ids = (media || []).map((x) => (typeof x === 'string' ? x : x?.id)).filter((id) => id && store.media[id]);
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
  return sendItems(ent, text, items);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bump = (id) => { const st = (store.stats[id] ||= {}); st[day()] = (st[day()] || 0) + 1; };
const logSent = (chat, media, by) => {
  const l = (store.sent[chat] ||= []);
  (media || []).map((x) => (typeof x === 'string' ? x : x?.id)).filter((m) => m && store.media[m]).forEach((m) => l.push({ m, t: Date.now(), by }));
};
let job = null;

const app = express();
app.set('trust proxy', 1);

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

app.get('/api/health', (_, res) => res.json({ ok: true, state, uptime: process.uptime() }));

app.post('/api/login', (req, res) => {
  const { name = '', password = '' } = req.body;
  const n = name.trim().toLowerCase();
  let user = null;
  if (n === 'admin' && password === APP_PASSWORD) user = { id: 'admin', role: 'admin', name: 'Admin' };
  else {
    const e = store.employees.find((x) => x.name.toLowerCase() === n);
    if (e && hash(
