// Couche de persistance : Supabase (état + médias) avec repli sur les fichiers locaux.
// Si SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY sont absents, l'application fonctionne
// exactement comme avant (data/store.json + data/media).
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export const useSupabase = Boolean(URL && KEY);
export const supabase = useSupabase
  ? createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const STATE_ID = process.env.SUPABASE_STATE_ID || 'main';
const BUCKET = process.env.SUPABASE_BUCKET || 'media';

// --- État complet de l'application (document JSONB) ---
export async function loadState() {
  if (!useSupabase) return null;
  const { data, error } = await supabase
    .from('app_state')
    .select('data')
    .eq('id', STATE_ID)
    .maybeSingle();
  if (error) {
    console.error('Supabase (lecture app_state) :', error.message);
    return null;
  }
  return data?.data && typeof data.data === 'object' ? data.data : null;
}

export async function saveState(state) {
  if (!useSupabase) return;
  const { error } = await supabase
    .from('app_state')
    .upsert({ id: STATE_ID, data: state, updated_at: new Date().toISOString() });
  if (error) throw error;
  await mirror(state).catch((e) => console.error('Supabase (miroir tables) :', e.message));
}

// --- Miroir best-effort vers les tables normalisées (pour le reporting SQL) ---
async function syncTable(table, key, rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: key });
    if (error) throw error;
  }
  const ids = rows.map((r) => r[key]);
  let del = supabase.from(table).delete();
  del = ids.length ? del.not(key, 'in', `(${ids.map((v) => JSON.stringify(v)).join(',')})`) : del.not(key, 'is', null);
  const { error } = await del;
  if (error) throw error;
}

async function mirror(state) {
  const employees = (state.employees || []).map((e) => ({
    id: e.id, name: e.name, access: e.access ?? 'assigned', salt: e.salt, hash: e.hash,
  }));
  const notes = Object.entries(state.notes || {}).map(([chat_id, text]) => ({
    chat_id, notes: text ?? '', tags: state.tags?.[chat_id] ?? [], updated_at: new Date().toISOString(),
  }));
  const scripts = (state.scripts || []).map((s, i) => ({
    id: s.id, title: s.title ?? '',
    // Les scripts sont maintenant faits d'étapes : on met le texte des étapes bout à bout et la liste de leurs médias.
    text: Array.isArray(s.steps) ? s.steps.map((st) => st.text || '').join('\n---\n') : (s.text ?? ''),
    media: Array.isArray(s.steps) ? s.steps.flatMap((st) => st.media || []) : (s.media ?? []), position: i,
  }));
  const sales = (state.sales || []).map((s) => ({
    id: s.id, day: s.day, chat_id: s.chat, employee_id: s.emp ?? null,
    amount: s.amount, method: s.method ?? 'autre', kind: s.kind ?? 'autre',
  }));
  const media = Object.entries(state.media || {}).map(([id, m]) => ({
    id, name: m.name ?? '', mime: m.mime ?? 'application/octet-stream', storage_path: m.file, preview_path: m.preview ?? null, size_bytes: m.size ?? null,
  }));

  const tables = [
    ['employees', 'id', employees],
    ['notes', 'chat_id', notes],
    ['scripts', 'id', scripts],
    ['sales', 'id', sales],
    ['media', 'id', media],
  ];
  for (const [table, key, rows] of tables) {
    try {
      await syncTable(table, key, rows);
    } catch (e) {
      console.error(`Supabase (miroir ${table}) :`, e.message);
    }
  }
}

// --- Médias (bucket Storage privé) ---
export async function uploadMedia(file, buffer, mime) {
  if (!useSupabase) return;
  const { error } = await supabase.storage.from(BUCKET).upload(file, buffer, {
    contentType: mime || 'application/octet-stream',
    upsert: true,
    cacheControl: '3600',
  });
  if (error) throw error;
}

export async function downloadMedia(file) {
  const { data, error } = await supabase.storage.from(BUCKET).download(file);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

export async function removeMedia(file) {
  if (!useSupabase) return;
  const { error } = await supabase.storage.from(BUCKET).remove([file]);
  if (error) throw error;
}

export async function signedMediaUrl(file, expires = 3600) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file, expires);
  if (error) throw error;
  return data.signedUrl;
}

export async function listMediaFiles() {
  const names = new Set();
  let offset = 0;
  for (;;) {
    const { data, error } = await supabase.storage.from(BUCKET).list('', { limit: 1000, offset });
    if (error) throw error;
    (data || []).forEach((f) => names.add(f.name));
    if (!data || data.length < 1000) break;
    offset += data.length;
  }
  return names;
}
