// Pages de paiement publiques (/p/:code). Aucune connexion requise pour le fan.
// Rien n'est débloqué automatiquement : le fan envoie une capture, l'équipe vérifie puis valide.
import express from 'express';
import crypto from 'crypto';
import sharp from 'sharp';

export const newCode = () => crypto.randomBytes(8).toString('base64url');
export const payRef = (o) => o.code.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
export const publicBase = () => (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');

const httpsUrl = (v) => { try { const u = new URL(v); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const paypalMe = (v) => { const u = httpsUrl(v); return u && /^(www\.)?paypal\.me$/.test(new URL(u).hostname) ? u.replace(/\/$/, '') : ''; };

export function cleanPayLink(b = {}) {
  const s = (v, n) => String(v || '').trim().slice(0, n);
  const paypal = s(b.paypal, 200), giftUrl = s(b.giftUrl, 500);
  if (paypal && !paypalMe(paypal) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(paypal)) throw new Error('PayPal : mets un lien https://paypal.me/… ou une adresse e-mail');
  if (giftUrl && !httpsUrl(giftUrl)) throw new Error('Carte cadeau : le lien doit commencer par https://');
  const iban = s(b.iban, 50).replace(/\s/g, '').toUpperCase();
  if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) throw new Error('IBAN invalide');
  return { paypal, iban, holder: s(b.holder, 80), giftUrl, giftNote: s(b.giftNote, 300) };
}

export const methodsOf = (cfg = {}) => [cfg.paypal && 'paypal', cfg.iban && 'iban', cfg.giftUrl && 'giftcard'].filter(Boolean);

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euro = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
const copy = (label, shown, value = shown) => `<div class="line"><span>${label}<b>${esc(shown)}</b></span><button type="button" data-copy="${esc(value)}">Copier</button></div>`;

const ICON = {
  lock: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></g></svg>',
};

function methodBlock(m, cfg, o) {
  const ref = copy('Référence à écrire en note', payRef(o));
  if (m === 'paypal') {
    const link = paypalMe(cfg.paypal);
    return `<p class="do">Envoie <b>${euro(o.price)}</b> par PayPal.</p>${link
      ? `<a class="btn" href="${esc(link + '/' + o.price.toFixed(2) + 'EUR')}" target="_blank" rel="noopener noreferrer">Ouvrir PayPal</a>`
      : copy('Adresse PayPal', cfg.paypal)}<p class="do">Ajoute cette référence dans la note du paiement :</p>${ref}`;
  }
  if (m === 'iban') {
    return `<p class="do">Fais un virement de <b>${euro(o.price)}</b>.</p>${cfg.holder ? copy('Bénéficiaire', cfg.holder) : ''}${copy('IBAN', cfg.iban.replace(/(.{4})/g, '$1 ').trim(), cfg.iban)}<p class="do">Écris cette référence dans le motif du virement :</p>${ref}`;
  }
  return `<p class="do">Achète une carte cadeau de <b>${euro(o.price)}</b>.</p><a class="btn" href="${esc(cfg.giftUrl)}" target="_blank" rel="noopener noreferrer">Acheter la carte</a><p class="do">${esc(cfg.giftNote || 'Garde la carte et son code, tu vas en avoir besoin.')}</p>`;
}

const NAMES = { paypal: 'PayPal', iban: 'Virement', giftcard: 'Carte cadeau' };

function page(o, cfg) {
  const methods = methodsOf(cfg);
  const status = o.paid ? 'paid' : o.claim?.status === 'pending' ? 'pending' : o.claim?.status === 'refused' ? 'refused' : 'open';
  let body;
  if (status === 'paid') body = `<div class="done ok">${ICON.check}<h2>Paiement validé</h2><p>Ton contenu est dans notre conversation Telegram.</p></div>`;
  else if (status === 'pending') body = `<div class="done">${ICON.clock}<h2>Capture reçue</h2><p>Nous vérifions ton paiement. Ton contenu arrive sur Telegram dès qu’il est validé. Tu peux fermer cette page.</p></div>`;
  else if (!methods.length) body = '<p class="note">Le paiement n’est pas disponible pour le moment. Écris-nous sur Telegram.</p>';
  else body = `${status === 'refused' ? '<p class="alert">Nous n’avons pas pu confirmer ton paiement. Vérifie qu’il est bien parti, puis renvoie une capture, ou écris-nous sur Telegram.</p>' : ''}
<ol class="steps">
<li class="step"><h2>Choisis comment payer</h2>
<div class="tabs" role="radiogroup" aria-label="Moyen de paiement">${methods.map((m) => `<label><input type="radio" name="m" value="${m}"><span>${NAMES[m]}</span></label>`).join('')}</div></li>
<li class="step" id="s2" hidden><h2>Fais le paiement</h2>
${methods.map((m) => `<section data-m="${m}" hidden>${methodBlock(m, cfg, o)}</section>`).join('')}</li>
<li class="step" id="s3" hidden><h2>Envoie la capture d’écran</h2>
<p class="do">Elle doit montrer le montant${methods.includes('giftcard') ? ' (et le code pour une carte cadeau)' : ''}.</p>
<label class="drop"><input type="file" id="file" accept="image/*" class="sr"><img id="thumb" alt="" hidden><span id="fname">Choisir une image</span></label>
<button type="button" class="btn main" id="go" disabled>Envoyer ma capture</button>
<p id="msg" class="alert" role="alert" hidden></p></li>
</ol>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="dark"><title>Paiement ${euro(o.price)}</title><style>
:root{color-scheme:dark;--bg:#0b0e1c;--panel:#141833;--panel2:#1b2040;--ink:#f1f3ff;--mute:#a3a9cc;--line:#2d3360;--blue:#5b82ff;--gold:#f2c230;--bad:#ff9d9d;--ok:#6ee7a8}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;color:var(--ink);font:500 16px/1.5 ui-rounded,'Avenir Next',system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-text-size-adjust:100%}
main{max-width:440px;margin:0 auto;padding-bottom:max(28px,env(safe-area-inset-bottom))}
.hero{position:relative;height:min(62vw,280px);overflow:hidden;background:var(--panel)}
.hero img{width:100%;height:100%;object-fit:cover;display:block}
.hero::after{content:'';position:absolute;inset:0;background:linear-gradient(to top,var(--bg) 0%,rgba(11,14,28,.55) 45%,rgba(11,14,28,0) 100%)}
.tag{position:absolute;z-index:1;top:max(14px,env(safe-area-inset-top));left:14px;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;background:rgba(11,14,28,.62);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:13px;font-weight:600}
.price{position:absolute;z-index:1;left:18px;bottom:6px;font-size:46px;line-height:1;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.panel{margin:0 14px;padding:22px 18px;background:var(--panel);border:1px solid var(--line);border-radius:22px}
h2{font-size:18px;line-height:1.3;margin:0 0 10px;font-weight:700}
.steps{list-style:none;margin:0;padding:0;counter-reset:s}
.step{position:relative;padding:0 0 22px 44px;counter-increment:s}
.step:last-child{padding-bottom:0}
.step::before{content:counter(s);position:absolute;left:0;top:0;width:30px;height:30px;border-radius:50%;background:var(--gold);color:#221a00;font-weight:800;font-size:15px;display:grid;place-items:center}
.step::after{content:'';position:absolute;left:14px;top:36px;bottom:6px;width:2px;background:var(--line)}
.step:last-child::after{display:none}
.step[hidden]{display:none}
.tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}
.tabs input{position:absolute;opacity:0;pointer-events:none}
.tabs span{display:block;text-align:center;padding:12px 8px;border:2px solid var(--line);border-radius:14px;background:var(--panel2);cursor:pointer;font-weight:600}
.tabs input:checked+span{border-color:var(--blue);background:rgba(91,130,255,.18);font-weight:700}
.tabs input:focus-visible+span{outline:3px solid var(--gold);outline-offset:2px}
.do{margin:12px 0 6px;color:var(--ink)}
.do b{color:var(--gold)}
.line{display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:8px}
.line span{font-size:13px;color:var(--mute);min-width:0}
.line b{display:block;font-size:16px;color:var(--ink);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
button{font:inherit;color:inherit;cursor:pointer}
.line button{background:none;border:1px solid var(--line);border-radius:10px;padding:8px 12px;font-weight:600;white-space:nowrap}
.line button:active{background:var(--line)}
.btn{display:block;width:100%;text-align:center;text-decoration:none;color:#fff;background:var(--blue);border:0;border-radius:14px;padding:14px;margin-top:10px;font-weight:700;font-size:16px}
.btn.main{background:var(--gold);color:#221a00}
.btn:disabled{opacity:.4;cursor:default}
.btn:focus-visible,.line button:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.drop{display:flex;align-items:center;justify-content:center;gap:12px;min-height:84px;padding:12px;border:2px dashed var(--line);border-radius:14px;background:var(--panel2);cursor:pointer;text-align:center;color:var(--mute);overflow-wrap:anywhere}
.drop:focus-within{border-color:var(--gold)}
.drop img{width:60px;height:60px;object-fit:cover;border-radius:10px}
.sr{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}
.alert{margin:12px 0;color:var(--bad)}
.alert[hidden]{display:none}
.note{margin:0;color:var(--mute)}
.done{text-align:center;padding:10px 0}
.done svg{color:var(--gold)}
.done.ok svg{color:var(--ok)}
.done h2{margin:8px 0 6px}
.done p{margin:0;color:var(--mute)}
@media(prefers-reduced-motion:no-preference){.step:not([hidden]){animation:in .22s ease-out}@keyframes in{from{opacity:0;transform:translateY(6px)}}}
</style></head><body><main>
<header class="hero"><img src="/p/${esc(o.code)}/preview" alt="Aperçu flouté du contenu"><span class="tag">${ICON.lock}Contenu verrouillé</span><div class="price">${euro(o.price)}</div></header>
<div class="panel">
${body}
</div></main><script src="/p-client.js"></script></body></html>`;
}

const CLIENT = `
const $ = (s) => document.querySelector(s);
let method = '';
document.querySelectorAll('input[name=m]').forEach((r) => r.addEventListener('change', () => {
  method = r.value;
  document.querySelectorAll('section[data-m]').forEach((s) => { s.hidden = s.dataset.m !== method; });
  $('#s2').hidden = false; $('#s3').hidden = false;
  $('#s2').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}));
document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const old = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copié'; } catch { b.textContent = 'Appui long pour copier'; }
  setTimeout(() => { b.textContent = old; }, 1800);
}));
// Réduit l'image avant l'envoi (convertit aussi les photos iPhone quand le navigateur le permet).
async function shrink(f) {
  try {
    const img = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b || f), 'image/jpeg', 0.85));
  } catch { return f; }
}
$('#file')?.addEventListener('change', (e) => {
  const f = e.target.files[0], t = $('#thumb');
  $('#go').disabled = !f;
  $('#fname').textContent = f ? f.name : 'Choisir une image';
  if (f) { t.src = URL.createObjectURL(f); t.hidden = false; } else t.hidden = true;
});
$('#go')?.addEventListener('click', async () => {
  const go = $('#go'), msg = $('#msg'); go.disabled = true; go.textContent = 'Envoi en cours…'; msg.hidden = true;
  try {
    const r = await fetch(location.pathname + '/proof?method=' + method, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: await shrink($('#file').files[0]) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Envoi impossible. Réessaie.');
    location.reload();
  } catch (x) { msg.textContent = x.message; msg.hidden = false; go.disabled = false; go.textContent = 'Envoyer ma capture'; }
});
`;

export function payRoutes(app, { getStore, saveProof, previewBuffer, onClaim, save }) {
  const find = (req, res, next) => {
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    req.offer = getStore().ppv.find((o) => o.code && o.code === req.params.code);
    if (!req.offer) return res.status(404).type('text').send('Lien introuvable ou annulé. Écris-nous sur Telegram.');
    next();
  };
  app.get('/p-client.js', (_, res) => res.type('application/javascript').send(CLIENT));
  app.get('/p/:code', find, (req, res) => res.type('html').send(page(req.offer, getStore().payLink)));
  app.get('/p/:code/preview', find, async (req, res) => {
    try { res.type('image/jpeg').send(await previewBuffer(req.offer.media[0])); } catch { res.sendStatus(404); }
  });
  const busy = new Set();
  app.post('/p/:code/proof', find, express.raw({ type: () => true, limit: '8mb' }), async (req, res) => {
    const o = req.offer, method = String(req.query.method);
    if (o.paid || o.claim?.status === 'pending' || busy.has(o.id)) return res.status(409).json({ error: 'Ta capture a déjà été reçue.' });
    if ((o.tries || 0) >= 5) return res.status(429).json({ error: 'Trop d’essais. Écris-nous sur Telegram.' });
    if (!methodsOf(getStore().payLink).includes(method)) return res.status(400).json({ error: 'Choisis un moyen de paiement.' });
    busy.add(o.id);
    try {
      let jpg;
      try { jpg = await sharp(req.body).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg().toBuffer(); }
      catch { return res.status(400).json({ error: 'Envoie une image (JPG ou PNG).' }); }
      await saveProof(o, jpg, 'image/jpeg', 'fan');
      o.tries = (o.tries || 0) + 1;
      o.claim = { method, at: Date.now(), status: 'pending' };
      save(); onClaim(o);
      res.json({ ok: true });
    } catch (e) {
      console.error('Preuve (page publique) :', e.message);
      res.status(500).json({ error: 'Envoi impossible. Réessaie.' });
    } finally { busy.delete(o.id); }
  });
}
