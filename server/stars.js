// Paiement en Stars Telegram : le fan ouvre un lien « Débloquer ici », reçoit le média payant,
// paie dans Telegram, et l'achat est confirmé automatiquement par Telegram (aucune capture à vérifier).
import sharp from 'sharp';

const API = 'https://api.telegram.org/bot';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const MAX_STARS = 25000;

export function starsMediaError(list) {
  if (!list.length) return 'Choisis au moins un média';
  if (list.length > 10) return 'Maximum 10 médias par offre en Stars';
  const bad = list.find((m) => !/^(image\/(jpeg|png|webp)|video\/)/.test(m.mime || ''));
  return bad ? 'Les Stars acceptent seulement des photos (JPG, PNG, WebP) et des vidéos' : '';
}

export async function startStars({ token, getStore, readMedia, onPaid, onError, thanks, caption }) {
  const call = async (method, params = {}, files = []) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'string' ? v : JSON.stringify(v));
    for (const f of files) body.append(f.name, new Blob([f.buffer], { type: f.type }), f.filename);
    const r = await fetch(`${API}${token}/${method}`, { method: 'POST', body, signal: AbortSignal.timeout(method === 'getUpdates' ? 45000 : 180000) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(j.description || `Erreur Telegram (${r.status})`), { code: j.error_code });
    return j.result;
  };
  const say = (chat, text) => call('sendMessage', { chat_id: chat, text }).catch((e) => console.error('Stars, message :', e.message));

  const me = await call('getMe');
  await call('deleteWebhook'); // la réception par getUpdates est incompatible avec un webhook
  const state = { username: me.username, stopped: false };

  async function sendContent(o, chat) {
    const media = [], files = [];
    let i = 0;
    for (const id of o.media) {
      const m = await readMedia(id);
      if (!m) continue;
      const name = `f${i++}`;
      if (m.mime.startsWith('image/')) {
        const buffer = await sharp(m.buffer).rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
        media.push({ type: 'photo', media: `attach://${name}` });
        files.push({ name, buffer, type: 'image/jpeg', filename: `${name}.jpg` });
      } else {
        media.push({ type: 'video', media: `attach://${name}`, supports_streaming: true });
        files.push({ name, buffer: m.buffer, type: m.mime, filename: `${name}.mp4` });
      }
    }
    if (!media.length) throw new Error('Aucun média disponible pour cette offre');
    await call('sendPaidMedia', { chat_id: chat, star_count: o.stars, media, payload: o.id, caption }, files);
  }

  async function onUpdate(u) {
    const ppv = getStore().ppv;
    if (u.message?.text?.startsWith('/start')) {
      const chat = u.message.chat.id, code = u.message.text.split(/\s+/)[1] || '';
      const o = code && ppv.find((x) => x.code === code && x.stars);
      if (!o) return say(chat, code ? 'Ce lien n’est plus valable. Reviens sur notre discussion, je t’en renvoie un 💛' : 'Reviens sur notre discussion et clique sur le lien que je t’ai envoyé 💛');
      if (o.paid) return say(chat, 'Tu as déjà reçu ce contenu 💛');
      if (String(u.message.from.id) !== String(o.chat)) return say(chat, 'Ce contenu est réservé à un autre compte.');
      if ((o.botSends || 0) >= 5) return say(chat, 'Écris-moi sur notre discussion, je m’en occupe 💛');
      o.botSends = (o.botSends || 0) + 1;
      try { await sendContent(o, chat); } catch (e) { onError(o, e); say(chat, 'Un petit souci est survenu, réessaie dans un instant.'); }
    }
    if (u.purchased_paid_media) {
      const o = ppv.find((x) => x.id === u.purchased_paid_media.paid_media_payload && x.stars);
      if (!o || o.paid) return;
      onPaid(o, u.purchased_paid_media.from);
      say(u.purchased_paid_media.from.id, thanks);
    }
  }

  (async () => {
    let offset = 0;
    while (!state.stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'purchased_paid_media'] });
        for (const u of updates) {
          offset = u.update_id + 1;
          await onUpdate(u).catch((e) => console.error('Stars :', e.message));
        }
      } catch (e) {
        console.error('Stars (réception) :', e.message);
        await sleep(e.code === 409 ? 15000 : 5000);
      }
    }
  })();
  return { username: state.username, stop: () => { state.stopped = true; } };
}
