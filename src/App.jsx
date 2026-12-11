import { useEffect, useMemo, useRef, useState } from 'react';

const uid = () => Math.random().toString(36).slice(2, 9);

// URL du serveur Node : vide = même origine (utile en local et si Express sert le build).
// En production, définir VITE_API_URL (ex. https://mon-api.onrender.com) au moment du build.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const apiUrl = (p) => API_BASE + p;

const call = (token) => async (path, method = 'GET', body) => {
  const r = await fetch(apiUrl('/api' + path), {
    method,
    headers: { 'content-type': 'application/json', 'x-token': token || '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status);
  return j;
};
// Son de notification : un petit « ding » généré par le navigateur (aucun fichier audio à héberger).
// Les navigateurs exigent un premier geste de l'utilisateur pour autoriser le son : on le débloque au premier clic.
let actx = null;
const unlockAudio = () => {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch {}
};
const soundOn = () => { try { return localStorage.getItem('sound') !== '0'; } catch { return true; } };
const ping = (force) => {
  if (!force && !soundOn()) return;
  try {
    unlockAudio();
    if (!actx) return;
    const t0 = actx.currentTime;
    [[880, 0], [1318, 0.14]].forEach(([f, d]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.28, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.28);
      o.connect(g); g.connect(actx.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.3);
    });
  } catch {}
};
const hhmm = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function Step({ title, hint, label, type = 'text', button, onSubmit, error }) {
  const [v, setV] = useState('');
  return (
    <form className="gate" onSubmit={(e) => { e.preventDefault(); onSubmit(v); }}>
      <h1>{title}</h1>
      <p>{hint}</p>
      <input autoFocus type={type} placeholder={label} value={v} onChange={(e) => setV(e.target.value)} />
      {error && <p className="err">{error}</p>}
      <button>{button}</button>
    </form>
  );
}

function Login({ onToken }) {
  const [f, setF] = useState({ name: '', password: '' });
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault();
    try { const { token } = await call('')('/login', 'POST', f); localStorage.setItem('t', token); onToken(token); }
    catch (x) { setErr(x.message); }
  };
  return (
    <form className="gate" onSubmit={go}>
      <div className="logo-row"><Logo size={44} /><h1>Elite Chatting</h1></div>
      <p>Connecte-toi pour accéder à ton espace.</p>
      <input autoFocus placeholder="Nom" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input type="password" placeholder="Mot de passe" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <p className="err">{err}</p>}
      <button>Entrer</button>
    </form>
  );
}

const TYPES = { timewaster: 'Timewaster', nomoney: 'NoMoney', spender: 'Spender', whale: 'Whale' };
const LANGS = [['fr', 'Français'], ['en', 'Anglais'], ['de', 'Allemand'], ['es', 'Espagnol'], ['it', 'Italien'], ['pt', 'Portugais'], ['nl', 'Néerlandais']];
const EMOJI = {
  Visages: '😀 😁 😂 🤣 😊 😍 😘 😉 😎 🥰 😏 😋 😜 🤪 🥺 😢 😭 😤 😡 🤯 😱 🥵 🥶 😴 🤔 🙄 😈 🤤 😇 🫶'.split(' '),
  Gestes: '👍 👎 👏 🙌 🙏 🤝 💪 👀 ✌️ 🤞 🤙 👋 🫡 🔥 ✨ 💥 ⭐ 🌟 💫'.split(' '),
  Cœurs: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💕 💖 💗 💘 💝 💋 😻'.split(' '),
  Fun: '🎉 🎁 🍓 🍒 🍾 🥂 🍷 🌹 🌙 ☀️ 🌴 🏖️ 🎶 📸 💎 💰 💸 👑'.split(' '),
};
const statusOf = (d) => {
  if (d.online) return 'En ligne';
  if (d.lastSeen) return 'Vu le ' + new Date(d.lastSeen).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return { Recently: 'Vu récemment', LastWeek: 'Vu cette semaine', LastMonth: 'Vu ce mois-ci' }[d.seen] || 'Hors ligne';
};

export function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4d7cff" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient></defs>
      <rect width="64" height="64" rx="16" fill="url(#lg)" />
      <path d="M16 14h32a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H32l-10 9v-9h-6a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="#fff" />
      <path d="M40 22H24v14h16M24 29h11" fill="none" stroke="#4d7cff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="46" cy="22" r="3.5" fill="#f2c230" />
    </svg>
  );
}

export function Splash() {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 2600); return () => clearTimeout(t); }, []);
  if (!on) return null;
  return (
    <div className="splash">
      <Logo size={96} />
      <h1>Bienvenue chez <b>Elite Chatting</b></h1>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('t') || '');
  const [status, setStatus] = useState({ state: 'loading', error: '' });
  const [err, setErr] = useState('');
  const api = useMemo(() => call(token), [token]);
  const logout = () => { localStorage.removeItem('t'); setToken(''); };

  useEffect(() => {
    if (!token) return;
    let on = true;
    const tick = async () => {
      try {
        const s = await api('/status');
        if (on) setStatus(s);
        if (s.state === 'ready') return;
      } catch (e) { if (e.message === 'Non autorisé') return logout(); }
      if (on) setTimeout(tick, 1500);
    };
    tick();
    return () => { on = false; };
  }, [token]);

  if (!token) return <Login onToken={setToken} />;
  const send = (path, value) => api(path, 'POST', { value, phone: value }).catch((e) => setErr(e.message));
  const s = status.state;
  if (s === 'loading') return <div className="gate"><h1>Chargement…</h1></div>;
  if (s !== 'ready' && status.role !== 'admin') return <div className="gate"><h1>Connexion en cours</h1><p>Le service se connecte à Telegram. Cette page se met à jour toute seule.</p><button onClick={logout}>Se déconnecter</button></div>;
  if (s === 'ready' && status.role !== 'admin' && status.access === 'none') return <div className="gate"><h1>Accès limité</h1><p>Ton compte n’a pas encore accès aux conversations.</p><button onClick={logout}>Se déconnecter</button></div>;
  if (s === 'ready') return <Shell api={api} token={token} role={status.role} name={status.name} logout={logout} />;
  if (s === 'need_code') return <Step title="Code Telegram" hint="Telegram t’a envoyé un code dans l’appli." label="Code" button="Valider" error={status.error} onSubmit={(v) => send('/tg/code', v)} />;
  if (s === 'need_password') return <Step title="Mot de passe Telegram" hint="Ton compte a une double authentification." label="Mot de passe" type="password" button="Valider" error={status.error} onSubmit={(v) => send('/tg/password', v)} />;
  if (s === 'connecting') return <div className="gate"><h1>Connexion…</h1></div>;
  return <Step title="Connecter ton compte" hint="Numéro du compte Telegram, avec l’indicatif du pays." label="Numéro de téléphone" button="Recevoir le code" error={status.error || err} onSubmit={(v) => send('/tg/phone', v)} />;
}

function Shell({ api, token, role, name, logout }) {
  const admin = role === 'admin';
  const [page, setPage] = useState(admin ? 'dash' : 'messages');
  const [store, setStore] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [claims, setClaims] = useState([]);
  const seenClaims = useRef(new Set());
  const loadClaims = () => api('/claims').then((list) => {
    setClaims(list);
    list.filter((c) => !seenClaims.current.has(c.id + c.at)).forEach((c) => {
      seenClaims.current.add(c.id + c.at);
      notify({ page: 'pay', name: 'Paiement à vérifier', text: `${c.name} : ${eur(c.price)} (${METH[c.method]})`, sound: true });
    });
  }).catch(() => {});
  useEffect(() => { if (!admin) return; loadClaims(); const i = setInterval(loadClaims, 15000); return () => clearInterval(i); }, []);
  const [open, setOpen] = useState(null);
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission);
  const [prefs, setPrefsS] = useState({ lang: localStorage.getItem('lang') || 'fr', auto: localStorage.getItem('auto') === '1', sound: soundOn() });
  useEffect(() => { api('/store').then(setStore); }, []);
  useEffect(() => {
    const evs = ['pointerdown', 'keydown', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, unlockAudio, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, unlockAudio));
  }, []);
  if (!store) return <div className="gate"><h1>Chargement…</h1></div>;
  const save = (p) => {
    const n = { ...store, ...p };
    setStore(n);
    api('/store', 'PUT', { scripts: n.scripts, payments: n.payments });
  };
  const saveNote = (id, p) => {
    setStore((o) => ({
      ...o,
      notes: p.notes === undefined ? o.notes : { ...o.notes, [id]: p.notes },
      tags: p.tags === undefined ? o.tags : { ...o.tags, [id]: p.tags },
    }));
    api('/note', 'PUT', { id, ...p });
  };
  const setPrefs = (p) => {
    const n = { ...prefs, ...p };
    setPrefsS(n); localStorage.setItem('lang', n.lang); localStorage.setItem('auto', n.auto ? '1' : '0'); localStorage.setItem('sound', n.sound ? '1' : '0');
  };
  const saveCreator = (c) => { setStore((o) => ({ ...o, creator: c })); api('/creator', 'PUT', c); };
  const notify = (n) => {
    const id = uid();
    if (n.sound) ping();
    setToasts((t) => [...t.slice(-3), { ...n, id }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(n.name || 'Nouveau message', { body: n.text, silent: false });
  };
  const goChat = (t) => { if (t.page) setPage(t.page); else { setPage('messages'); setOpen({ id: t.chatId, k: uid() }); } setToasts((x) => x.filter((y) => y.id !== t.id)); };
  const show = (k) => ({ display: page === k ? 'block' : 'none', height: '100%' });
  const pages = admin
    ? [['dash', 'Performances'], ['messages', 'Messages'], ['cloud', 'Cloud'], ['mass', 'Mass DM'], ['pay', 'Paiements'], ['team', 'Équipe'], ['settings', 'Paramètres']]
    : [['dash', 'Performances'], ['messages', 'Messages'], ['settings', 'Paramètres']];
  return (
    <div className="shell">
      <nav>
        <div className="brand"><Logo size={30} />Elite Chatting</div>
        {pages.map(([k, l]) => <button key={k} className={page === k ? 'on' : ''} onClick={() => setPage(k)}>{l}{k === 'pay' && claims.length > 0 && <i className="badge">{claims.length}</i>}</button>)}
        {perm === 'default' && <button className="perm" onClick={() => Notification.requestPermission().then(setPerm)}>Activer les notifications</button>}
        <button className="out" onClick={logout}>Déconnexion</button>
      </nav>
      <div className="page">
        {page === 'dash' && <div style={{ height: '100%' }}><Dash api={api} /></div>}
        {page === 'settings' && <div style={{ height: '100%' }}><Settings api={api} name={name} admin={admin} logout={logout} prefs={prefs} setPrefs={setPrefs} /></div>}
        <div style={show('messages')}><Inbox api={api} token={token} store={store} saveNote={saveNote} saveCreator={saveCreator} admin={admin} notify={notify} openReq={open} prefs={prefs} /></div>
        {admin && <>
          <div style={show('cloud')}><Cloud api={api} token={token} store={store} save={save} /></div>
          {page === 'mass' && <div style={{ height: '100%' }}><MassDM api={api} token={token} store={store} /></div>}
          <div style={show('pay')}><Pay store={store} save={save} api={api} token={token} claims={claims} reload={loadClaims} notify={notify} /></div>
          {page === 'team' && <div style={{ height: '100%' }}><Team api={api} setStore={setStore} /></div>}
        </>}
      </div>
      <div className="toasts">
        {toasts.map((t) => <button key={t.id} className="toast" onClick={() => goChat(t)}><b>{t.name || 'Nouveau message'}</b><span>{t.text}</span></button>)}
      </div>
    </div>
  );
}

const kindOf = (m) => (m.mime?.startsWith('image/') ? 'photo' : m.mime?.startsWith('video/') ? 'video' : m.mime?.startsWith('audio/') ? 'audio' : 'fichier');
const KINDS = { abo: 'Abonnement', tip: 'Tips', ppv: 'PPV', live: 'Live', autre: 'Autre' };
const PAY = [['paypal', 'PayPal'], ['stars', 'Stars'], ['giftcard', 'Carte cadeau'], ['iban', 'IBAN'], ['autre', 'Autre']];

function Menu({ items, label, up }) {
  const [o, setO] = useState(false);
  useEffect(() => { if (!o) return; const c = () => setO(false); window.addEventListener('click', c); return () => window.removeEventListener('click', c); }, [o]);
  return (
    <span className="menu">
      <button type="button" className={label ? 'tbtn' : 'dots'} aria-label="Menu" onClick={(e) => { e.stopPropagation(); setO(!o); }}>{label || '⋯'}</button>
      {o && <div className={'pop' + (up ? ' up' : '')}>{items.filter(Boolean).map(([l, f]) => <button type="button" key={l} onClick={f}>{l}</button>)}</div>}
    </span>
  );
}

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="veil" onClick={onClose}>
      <div className={'modal' + (wide ? ' wide' : '')} onClick={(e) => e.stopPropagation()}>
        <header>{title}<button type="button" className="back" style={{ display: 'inline-block', marginLeft: 'auto' }} onClick={onClose}>Fermer</button></header>
        <div className="mbody">{children}</div>
      </div>
    </div>
  );
}

function Thumb({ m, token, preview }) {
  const u = apiUrl(`/api/media/${m.id}?t=${token}${preview ? '&preview=1' : ''}`), k = kindOf(m);
  if (preview) return <img src={u} alt={m.name} />;
  return k === 'photo' ? <img src={u} alt={m.name} /> : k === 'video' ? <video src={u} preload="metadata" muted /> : <em>{k === 'audio' ? 'Audio' : m.name}</em>;
}

function MediaGrid({ list, token, sentIds, sel = [], setSel, onOne, preview }) {
  const [k, setK] = useState('all');
  const shown = list.filter((m) => k === 'all' || kindOf(m) === k);
  const toggle = (id) => (onOne ? onOne(id) : setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  return (
    <>
      <div className="seg">
        {[['all', 'Tous'], ['photo', 'Photos'], ['video', 'Vidéos'], ['audio', 'Audio']].map(([v, l]) => <button key={v} type="button" className={k === v ? 'on' : ''} onClick={() => setK(v)}>{l}</button>)}
      </div>
      <div className="mgrid">
        {shown.map((m) => (
          <button key={m.id} type="button" className={'mi' + (sel.includes(m.id) ? ' on' : '')} onClick={() => toggle(m.id)}>
            <Thumb m={m} token={token} preview={preview} /><small>{m.name}</small>{sentIds?.has(m.id) && <i>Déjà envoyé</i>}
          </button>
        ))}
        {!shown.length && <p className="mute">Aucun média.</p>}
      </div>
    </>
  );
}

function PpvModal({ list, token, sentIds, onSend, onClose, init, starsOn }) {
  const [sel, setSel] = useState(init?.sel || []);
  const [price, setPrice] = useState(init?.price ? String(init.price) : '');
  const [blur, setBlur] = useState(true);
  const [link, setLink] = useState(false);
  const [stars, setStars] = useState(false);
  const [nb, setNb] = useState('');
  const [text, setText] = useState(init?.text || 'Un média rien que pour toi, {prix}. Dis-moi dès que c’est réglé.');
  const ready = sel.length > 0 && (stars ? Number(nb) >= 1 : Number(price) > 0) && text.trim();
  return (
    <Modal title="Offre PPV" onClose={onClose}>
      <p className="mute">L’aperçu part tout de suite. Le contenu réel est déverrouillé quand tu valides le paiement dans la fiche du fan (preuve photo requise).</p>
      <MediaGrid list={list} token={token} sentIds={sentIds} sel={sel} setSel={setSel} preview={blur} />
      {starsOn && <label className="check"><input type="checkbox" checked={stars} onChange={(e) => { setStars(e.target.checked); if (e.target.checked) { setLink(false); setBlur(true); } }} /> Payer en Stars Telegram (déblocage automatique, sans capture)</label>}
      <label className="check"><input type="checkbox" checked={link} disabled={stars} onChange={(e) => { setLink(e.target.checked); if (e.target.checked) setBlur(true); }} /> Ajouter le lien « Paie-moi ici maintenant »</label>
      <label className="check"><input type="checkbox" checked={blur} disabled={link || stars} onChange={(e) => setBlur(e.target.checked)} /> Flouter l’aperçu envoyé au client</label>
      {stars
        ? <input type="number" min="1" step="1" placeholder="Prix en Stars (ex. 500)" value={nb} onChange={(e) => setNb(e.target.value)} />
        : <input type="number" min="0" step="0.01" placeholder="Prix (€)" value={price} onChange={(e) => setPrice(e.target.value)} />}
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="go" disabled={!ready} onClick={() => onSend({ media: sel, price, text, blur, link, stars: stars ? Number(nb) : undefined, step: init?.step })}>Envoyer l’offre</button>
    </Modal>
  );
}

const svgp = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const ClipIco = () => <svg {...svgp} width="13" height="13"><path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg>;
const SendIco = () => <svg {...svgp} width="17" height="17"><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4z" /></svg>;
const DocIco = () => <svg {...svgp}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>;
const stepsOf = (sc) => sc.steps || [];
const newStep = (name, media = []) => ({ id: uid(), name, text: '', media, price: 0 });

// Sélecteur de scripts : dossiers à gauche, étapes (messages) à droite, une ligne = une étape à envoyer.
function ScriptModal({ scripts, token, done, onUse, onClose }) {
  const [sel, setSel] = useState('all');
  const [rq, setRq] = useState('');
  const [q, setQ] = useState('');
  const lc = (x) => String(x || '').toLowerCase();
  const total = scripts.reduce((n, sc) => n + stepsOf(sc).length, 0);
  const cur = scripts.find((sc) => sc.id === sel);
  const rows = (cur ? [cur] : scripts)
    .flatMap((sc) => stepsOf(sc).map((st) => ({ st, sc })))
    .filter(({ st, sc }) => lc(st.name + ' ' + st.text + ' ' + sc.title).includes(lc(q)));
  return (
    <Modal title="Choisir un script" onClose={onClose} wide>
      <div className="smod">
        <aside className="srail">
          <input placeholder="Rechercher" value={rq} onChange={(e) => setRq(e.target.value)} />
          <button type="button" className={'coll' + (sel === 'all' ? ' on' : '')} onClick={() => setSel('all')}><span><DocIco /> Tous les scripts</span><small>{total}</small></button>
          {scripts.filter((sc) => lc(sc.title).includes(lc(rq))).map((sc) => (
            <button type="button" key={sc.id} className={'coll' + (sel === sc.id ? ' on' : '')} onClick={() => setSel(sc.id)}><span>{sc.title}</span><small>{stepsOf(sc).length}</small></button>
          ))}
        </aside>
        <section className="sbody">
          <div className="sbar">
            <input placeholder="Rechercher un message" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="mute">{rows.length} message{rows.length > 1 ? 's' : ''}</span>
          </div>
          <div className="stbl">
            <div className="shead"><span>Nom du message</span><span>Contenu du message</span><span>Médias</span><span>Statut</span><span /></div>
            {rows.map(({ st, sc }) => {
              const n = (st.media || []).length, when = done[st.id];
              return (
                <div className="srow" key={sc.id + st.id} onClick={() => onUse(st, sc)}>
                  <b className="sn">{st.name || '—'}{!cur && <small>{sc.title}</small>}</b>
                  <div className="sc">
                    <p>{st.text || <em>(sans texte)</em>}</p>
                    {(n > 0 || st.price > 0) && <span>{n > 0 && <i className="sclip"><ClipIco />{n}</i>}{st.price > 0 && <b className="spr">{eur(st.price)}</b>}</span>}
                  </div>
                  <div className="sm">
                    {(st.media || []).slice(0, 4).map((m) => <span className="sth" key={m.id}><Thumb m={m} token={token} /></span>)}
                    {n > 4 && <small>+{n - 4}</small>}
                  </div>
                  <span className={'spill' + (when ? ' on' : '')}>{when ? 'Envoyé le ' + new Date(when).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : 'Jamais envoyé'}</span>
                  <button type="button" className="sgo" aria-label={st.price > 0 ? 'Préparer l’offre PPV' : 'Utiliser cette étape'}><SendIco /></button>
                </div>
              );
            })}
            {!rows.length && <p className="empty">{total ? 'Aucun message ne correspond.' : 'Aucun script pour l’instant. Crée-en un dans le Cloud.'}</p>}
          </div>
        </section>
      </div>
    </Modal>
  );
}

// Édition d'un script : titre + liste d'étapes (nom, texte, prix, médias) que l'on ajoute, réordonne ou supprime.
function ScriptEditor({ script, lib, token, onChange, onDelete }) {
  const steps = stepsOf(script);
  const [pick, setPick] = useState(null);
  const [tmp, setTmp] = useState([]);
  const setSteps = (list) => onChange({ steps: list });
  const upd = (id, p) => setSteps(steps.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = () => setSteps([...steps, newStep(String(steps.length + 1))]);
  const move = (i, d) => { const l = [...steps], j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setSteps(l); };
  const dup = (i) => { const l = [...steps]; l.splice(i + 1, 0, { ...steps[i], id: uid(), name: (steps[i].name || '') + ' (copie)' }); setSteps(l); };
  const del = (st) => { if (confirm('Supprimer l’étape « ' + (st.name || 'sans nom') + ' » ?')) setSteps(steps.filter((x) => x.id !== st.id)); };
  const openPick = (st) => { setTmp((st.media || []).map((m) => m.id)); setPick(st.id); };
  const applyPick = () => {
    const st = steps.find((x) => x.id === pick);
    if (st) {
      const keep = (st.media || []).filter((m) => tmp.includes(m.id));
      const have = new Set(keep.map((m) => m.id));
      const extra = tmp.filter((id) => !have.has(id)).map((id) => lib.find((m) => m.id === id)).filter(Boolean).map(({ id, name, mime }) => ({ id, name, mime }));
      upd(pick, { media: [...keep, ...extra] });
    }
    setPick(null);
  };
  return (
    <div className="chead">
      <input key={'t' + script.id} defaultValue={script.title} placeholder="Nom du script" onBlur={(e) => onChange({ title: e.target.value })} />
      <p className="mute">Chaque étape est un message prêt à envoyer. Mets un prix pour en faire une offre PPV.</p>
      <div className="steps">
        {steps.map((st, i) => (
          <div className="card step" key={st.id}>
            <div className="step-top">
              <span className="step-n">{i + 1}</span>
              <input className="step-name" defaultValue={st.name} placeholder="Nom de l’étape" onBlur={(e) => upd(st.id, { name: e.target.value })} />
              <label className="step-price"><input type="number" min="0" step="0.01" placeholder="Prix" defaultValue={st.price || ''} onBlur={(e) => upd(st.id, { price: Number(e.target.value) || 0 })} /><span>€</span></label>
              <Menu items={[
                i > 0 && ['Monter', () => move(i, -1)],
                i < steps.length - 1 && ['Descendre', () => move(i, 1)],
                ['Dupliquer', () => dup(i)],
                ['Supprimer', () => del(st)],
              ]} />
            </div>
            <textarea defaultValue={st.text} placeholder="Message envoyé à cette étape ({nom} insère le prénom en Mass DM)" onBlur={(e) => upd(st.id, { text: e.target.value })} />
            <div className="step-foot">
              <button type="button" className="tbtn" onClick={() => openPick(st)}><ClipIco /> Médias ({(st.media || []).length})</button>
              {(st.media || []).length > 0 && (
                <div className="medias">{st.media.map((m) => <Media key={m.id} m={m} token={token} onDel={() => upd(st.id, { media: st.media.filter((x) => x.id !== m.id) })} />)}</div>
              )}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="go" onClick={add}>+ Ajouter une étape</button>
      <button type="button" className="ghost" onClick={onDelete}>Supprimer le script</button>
      {pick && (
        <Modal title="Médias de l’étape" onClose={() => setPick(null)}>
          <MediaGrid list={lib} token={token} sel={tmp} setSel={setTmp} />
          <button type="button" className="go" onClick={applyPick}>Valider ({tmp.length})</button>
        </Modal>
      )}
    </div>
  );
}

function FanTab({ active, fan, store, admin, api, token, mediaById, patchFan, saveNote, assign, reload, notify }) {
  const [sale, setSale] = useState({ amount: '', kind: 'abo', method: 'stars' });
  const [rem, setRem] = useState({ text: '', at: '' });
  const [pm, setPm] = useState({});
  if (!active) return <p className="empty">Choisis une conversation pour voir la fiche du fan.</p>;
  const prof = fan?.profile || {}, spend = fan?.spend || { total: 0, byKind: {} };
  const addSale = async (e) => {
    e.preventDefault();
    if (!(Number(sale.amount) > 0)) return;
    await api('/sales', 'POST', { id: active.id, ...sale });
    notify({ chatId: active.id, name: 'Vente enregistrée', text: sale.amount + ' €' });
    setSale({ ...sale, amount: '' }); reload();
  };
  const addRem = async (e) => {
    e.preventDefault();
    if (!rem.text.trim() || !rem.at) return;
    await api('/reminders', 'POST', { chat: active.id, ...rem });
    setRem({ text: '', at: '' }); reload();
  };
  const uploadProof = (o) => async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = await fetch(apiUrl('/api/ppv/' + o.id + '/proof'), {
        method: 'POST',
        headers: { 'x-token': token, 'content-type': f.type || 'image/jpeg' },
        body: f,
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Envoi impossible');
      notify({ chatId: active.id, name: 'Preuve ajoutée', text: 'Tu peux déverrouiller le média.' });
      reload();
    } catch (x) {
      notify({ chatId: active.id, name: 'Preuve refusée', text: x.message });
    }
  };
  const unlock = (o) => async () => {
    try {
      await api('/ppv/' + o.id + '/paid', 'POST', { method: pm[o.id] || o.claim?.method || 'autre' });
      notify({ chatId: active.id, name: 'Média déverrouillé', text: eur(o.price) });
      reload();
    } catch (x) {
      notify({ chatId: active.id, name: 'Déverrouillage impossible', text: x.message });
    }
  };
  const grabProof = (o) => async () => {
    try {
      await api('/ppv/' + o.id + '/proof/telegram', 'POST');
      notify({ chatId: active.id, name: 'Preuve récupérée', text: 'Dernière photo du client utilisée.' });
      reload();
    } catch (x) {
      notify({ chatId: active.id, name: 'Photo introuvable', text: x.message });
    }
  };
  return (
    <div className="fanbox">
      <section>
        <h4>Note</h4>
        <textarea key={'n' + active.id} defaultValue={store.notes[active.id] || ''} placeholder="Ce que tu sais de ce fan…" onBlur={(e) => saveNote(active.id, { notes: e.target.value })} />
      </section>
      <section>
        <h4>Type de fan</h4>
        <div className="types">
          {Object.entries(TYPES).map(([k, l]) => <button type="button" key={k} className={'ty ty-' + k + (prof.type === k ? ' on' : '')} onClick={() => patchFan({ type: prof.type === k ? '' : k })}>{l}</button>)}
        </div>
      </section>
      <section className="fields">
        {admin && (
          <label>Assigné à
            <select value={active.to || ''} onChange={(e) => assign(e.target.value)}>
              <option value="">Non assigné</option>
              {store.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
        )}
        <label>Acquisition
          <select value={prof.acq || ''} onChange={(e) => patchFan({ acq: e.target.value })}>
            {['', 'Instagram', 'TikTok', 'Twitter / X', 'Reddit', 'Snapchat', 'Autre'].map((o) => <option key={o} value={o}>{o || 'Choisir…'}</option>)}
          </select>
        </label>
        <label>Anniversaire
          <span className="two">
            <input key={'b' + active.id} placeholder="JJ/MM" defaultValue={prof.bday || ''} onBlur={(e) => patchFan({ bday: e.target.value })} />
            <input key={'y' + active.id} placeholder="AAAA" defaultValue={prof.byear || ''} onBlur={(e) => patchFan({ byear: e.target.value })} />
          </span>
        </label>
        <label>Tags
          <input key={'t' + active.id} defaultValue={store.tags[active.id] || ''} placeholder="vip, à relancer…" onBlur={(e) => saveNote(active.id, { tags: e.target.value })} />
        </label>
      </section>
      <section>
        <h4>Rappels</h4>
        {(fan?.reminders || []).map((r) => (
          <div className="rem" key={r.id}>
            <span>{r.text}<small>{new Date(r.at).toLocaleString('fr-FR')}</small></span>
            <button type="button" onClick={async () => { await api('/reminders/' + r.id, 'PUT'); reload(); }}>Fait</button>
          </div>
        ))}
        <form className="rf" onSubmit={addRem}>
          <input placeholder="Rappel" value={rem.text} onChange={(e) => setRem({ ...rem, text: e.target.value })} />
          <input type="datetime-local" value={rem.at} onChange={(e) => setRem({ ...rem, at: e.target.value })} />
          <button>Ajouter</button>
        </form>
      </section>
      <section>
        <h4>Dépenses du fan</h4>
        <div className="radar">
          {Object.entries(KINDS).map(([k, l]) => <div key={k}><small>{l}</small><b>{eur(spend.byKind[k])}</b></div>)}
          <div className="tot"><small>Total</small><b>{eur(spend.total)}</b></div>
        </div>
        <form className="sale" onSubmit={addSale}>
          <input type="number" min="0" step="0.01" placeholder="Montant (€)" value={sale.amount} onChange={(e) => setSale({ ...sale, amount: e.target.value })} />
          <select value={sale.kind} onChange={(e) => setSale({ ...sale, kind: e.target.value })}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select value={sale.method} onChange={(e) => setSale({ ...sale, method: e.target.value })}>{PAY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button>Ajouter la vente</button>
        </form>
      </section>
      {fan?.ppv?.length > 0 && (
        <section>
          <h4>PPV en attente</h4>
          {fan.ppv.map((o) => o.stars ? (
            <div className="rem ppv" key={o.id}>
              <div className="ppv-head"><span>{o.stars} ⭐<small>{o.media.length} média(s) · en attente de l’achat</small></span></div>
              <small className="mute">Le client paie dans Telegram, le contenu se débloque tout seul.</small>
              <div className="ppv-actions">
                <button type="button" className="ghost" onClick={async () => { await api('/ppv/' + o.id, 'DELETE'); reload(); }}>Annuler</button>
              </div>
            </div>
          ) : (
            <div className="rem ppv" key={o.id}>
              <div className="ppv-head">
                <span>{eur(o.price)}<small>{o.media.length} média(s) · {o.blur === false ? 'envoyé en clair' : 'aperçu flouté'}</small></span>
                <select value={pm[o.id] || o.claim?.method || 'autre'} onChange={(e) => setPm({ ...pm, [o.id]: e.target.value })}>{PAY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </div>
              <div className="ppv-proof">
                {o.proof
                  ? <a href={apiUrl(`/api/ppv/${o.id}/proof?t=${token}`)} target="_blank" rel="noreferrer"><img src={apiUrl(`/api/ppv/${o.id}/proof?t=${token}`)} alt="Preuve de paiement" loading="lazy" /></a>
                  : <small className="mute">Preuve photo manquante</small>}
                <div className="ppv-proof-actions">
                  <label className="file">{o.proof ? 'Remplacer la preuve' : 'Ajouter la preuve photo'}<input type="file" accept="image/*" onChange={uploadProof(o)} /></label>
                  <button type="button" className="ghost" onClick={grabProof(o)}>Dernière photo du client</button>
                </div>
              </div>
              <div className="ppv-actions">
                <button type="button" disabled={!o.proof} onClick={unlock(o)}>{o.blur === false ? 'Marquer payé' : 'Déverrouiller'}</button>
                <button type="button" className="ghost" onClick={async () => { await api('/ppv/' + o.id, 'DELETE'); reload(); }}>Annuler</button>
              </div>
            </div>
          ))}
        </section>
      )}
      <section>
        <h4>Médias déjà envoyés</h4>
        <div className="mgrid sm">
          {(fan?.sent || []).map((x, i) => mediaById[x.m] && <span className="mi" key={i}><Thumb m={mediaById[x.m]} token={token} /></span>)}
        </div>
        {!fan?.sent?.length && <p className="mute">Aucun pour l’instant.</p>}
      </section>
    </div>
  );
}

function CreatorTab({ store, admin, saveCreator, media, token, onPick }) {
  const c = store.creator || { name: '', note: '' };
  return (
    <div className="fanbox">
      <section>
        <h4>Créatrice</h4>
        <input defaultValue={c.name} readOnly={!admin} placeholder="Nom de la créatrice" onBlur={(e) => admin && saveCreator({ ...c, name: e.target.value })} />
      </section>
      <section>
        <h4>Note de la modèle</h4>
        <textarea defaultValue={c.note} readOnly={!admin} placeholder="Personnalité, ton, ce qu’il faut dire ou éviter…" onBlur={(e) => admin && saveCreator({ ...c, note: e.target.value })} />
      </section>
      <section>
        <h4>Médias de la modèle</h4>
        <p className="mute">Clique sur un média pour le joindre au message.</p>
        <MediaGrid list={media} token={token} onOne={onPick} />
      </section>
    </div>
  );
}

function Inbox({ api, token, store, saveNote, saveCreator, admin, notify, openReq, prefs }) {
  const [dialogs, setDialogs] = useState([]);
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [attach, setAttach] = useState([]);
  const [fan, setFan] = useState(null);
  const [media, setMedia] = useState([]);
  const [modal, setModal] = useState(null);
  const [msel, setMsel] = useState([]);
  const [ppvInit, setPpvInit] = useState(null);
  const [starsOn, setStarsOn] = useState(false);
  useEffect(() => { api('/stars').then((r) => setStarsOn(!!r.enabled)).catch(() => {}); }, []);
  const [tab, setTab] = useState('fan');
  const [side, setSide] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [tr, setTr] = useState({});
  const [tf, setTf] = useState('');
  const asked = useRef(new Set());
  const stepId = useRef(null), box = useRef(null), activeRef = useRef(null), timer = useRef(null), stick = useRef(true), shownRem = useRef(new Set());

  const loadDialogs = () => api('/dialogs').then((d) => setDialogs((o) => (JSON.stringify(o) === JSON.stringify(d) ? o : d))).catch(() => {});
  const loadMsgs = (id) => api('/messages/' + id).then((m) => {
    if (activeRef.current?.id !== id) return;
    setMsgs((o) => (o.length === m.length && o.at(-1)?.id === m.at(-1)?.id ? o : m));
  }).catch(() => {});
  const loadFan = (id) => api('/fan/' + id).then((f) => { if (activeRef.current?.id === id) setFan(f); }).catch(() => {});
  const loadMedia = () => api('/media').then(setMedia).catch(() => {});
  const reload = () => { if (activeRef.current) loadFan(activeRef.current.id); loadDialogs(); };
  const patchFan = (p) => {
    api('/fan', 'PUT', { id: active.id, ...p }).then(loadDialogs);
    setFan((f) => ({ ...f, profile: { ...(f?.profile || {}), ...p } }));
  };

  useEffect(() => { loadDialogs(); loadMedia(); }, []);
  useEffect(() => { const i = setInterval(loadDialogs, 30000); return () => clearInterval(i); }, []);
  useEffect(() => { if (openReq) { const d = dialogs.find((x) => x.id === openReq.id); if (d) setActive(d); } }, [openReq]);
  useEffect(() => {
    activeRef.current = active; stepId.current = null; stick.current = true; setMsgs([]); setAttach([]); setFan(null); setSide(false);
    if (active) {
      loadMsgs(active.id).then(loadDialogs); loadFan(active.id);
      if (active.flag) api('/fan', 'PUT', { id: active.id, flag: false });
    }
  }, [active?.id]);
  useEffect(() => {
    const es = new EventSource(apiUrl('/api/events?t=' + token));
    es.onmessage = (e) => {
      const p = JSON.parse(e.data);
      if (!p.out) { if (activeRef.current?.id !== p.chatId || document.hidden) notify({ ...p, sound: true }); else ping(); }
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { loadDialogs(); if (activeRef.current) { loadMsgs(activeRef.current.id); loadFan(activeRef.current.id); } }, 600);
    };
    return () => { es.close(); clearTimeout(timer.current); };
  }, []);
  useEffect(() => {
    const t = () => api('/reminders').then((rs) => rs.filter((r) => r.at <= Date.now() && !shownRem.current.has(r.id)).forEach((r) => {
      shownRem.current.add(r.id); notify({ chatId: r.chat, name: 'Rappel', text: r.text, sound: true });
    })).catch(() => {});
    t(); const i = setInterval(t, 30000); return () => clearInterval(i);
  }, []);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs]);
  const keepBottom = () => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); };
  const onScroll = (e) => { const el = e.target; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
  const translateMsg = (m, manual) => {
    if (asked.current.has(m.id)) return;
    asked.current.add(m.id);
    api('/translate', 'POST', { text: m.text, to: prefs.lang }).then((r) => setTr((o) => ({ ...o, [m.id]: r.text }))).catch((x) => {
      if (manual) { asked.current.delete(m.id); notify({ name: 'Traduction impossible', text: x.message }); }
    });
  };
  useEffect(() => { setTr({}); asked.current.clear(); }, [prefs.lang]);
  useEffect(() => { if (prefs.auto) msgs.filter((m) => !m.out && m.text && m.text !== '[média]').slice(-15).forEach((m) => translateMsg(m)); }, [msgs, prefs.auto, prefs.lang]);
  const trDraft = (to) => {
    if (!text.trim()) return;
    api('/translate', 'POST', { text, to }).then((r) => setText(r.text)).catch((x) => notify({ name: 'Traduction impossible', text: x.message }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !attach.length) return;
    const t = text, md = attach.map((m) => m.id), step = stepId.current;
    setText(''); setAttach([]); stick.current = true; stepId.current = null;
    await api('/send', 'POST', { id: active.id, text: t, media: md, step }).catch((x) => notify({ name: 'Envoi impossible', text: x.message }));
    loadMsgs(active.id); reload();
  };
  const assign = async (employeeId) => {
    await api('/assign', 'PUT', { id: active.id, employeeId });
    setActive({ ...active, to: employeeId || null });
    loadDialogs();
  };
  const sendPpv = (p) => api('/ppv', 'POST', { id: active.id, ...p })
    .then(() => { setModal(null); setPpvInit(null); loadMsgs(active.id); reload(); })
    .catch((x) => notify({ name: 'Offre impossible', text: x.message }));
  // Étape de script : sans prix, le message et ses médias vont dans la zone d'écriture ;
  // avec un prix, on ouvre l'offre PPV déjà remplie (aperçu flouté, déverrouillage après preuve de paiement).
  const useStep = (st) => {
    if (st.price > 0) {
      loadMedia();
      setPpvInit({ sel: (st.media || []).map((m) => m.id), price: st.price, text: st.text, step: st.id });
      setModal('ppv');
      return;
    }
    setText(st.text || ''); setAttach(st.media || []); stepId.current = st.id; setModal(null);
  };
  const exportChat = () => {
    const t = msgs.map((m) => `[${new Date(m.date).toLocaleString('fr-FR')}] ${m.out ? 'Moi' : active.name} : ${m.text || (m.media ? '[' + m.media + ']' : '')}`).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = active.name + '.txt'; a.click();
  };
  const pickOne = (id) => { const m = media.find((x) => x.id === id); if (m) setAttach((a) => (a.find((x) => x.id === id) ? a : [...a, m])); };

  const prof = fan?.profile || {};
  const cur = (active && dialogs.find((x) => x.id === active.id)) || active;
  const sentIds = new Set((fan?.sent || []).map((x) => x.m));
  const mediaById = Object.fromEntries(media.map((m) => [m.id, m]));
  const nameOf = (id) => store.employees.find((e) => e.id === id)?.name || '';
  const shown = dialogs.filter((d) =>
    (showHidden || !d.hidden) &&
    (!tf || d.type === tf) &&
    (filter === 'online' ? d.online : filter === 'fav' ? d.fav : filter === 'free' ? !d.to : filter === 'unread' ? d.unread > 0 || d.flag : filter === 'todo' ? !d.out && d.last : true) &&
    (!q || (d.name + ' ' + (store.tags[d.id] || '')).toLowerCase().includes(q.toLowerCase()))
  ).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  const filters = [['all', 'Tous'], ['unread', 'Non lus'], ['todo', 'Non répondus'], ['online', 'En ligne'], ['fav', 'Favoris'], ...(admin ? [['free', 'Non assignés']] : [])];

  return (
    <div className={'app' + (active ? ' open' : '')}>
      <aside className="list">
        <header>Messages
          <Menu items={[
            [showHidden ? 'Cacher les masquées' : 'Afficher les masquées', () => setShowHidden(!showHidden)],
            ['Tout marquer comme lu', async () => { for (const d of dialogs.filter((x) => x.flag)) await api('/fan', 'PUT', { id: d.id, flag: false }); loadDialogs(); }],
          ]} />
        </header>
        <div className="tools">
          <input placeholder="Rechercher un nom ou un tag" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg">{filters.map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
          <select value={tf} onChange={(e) => setTf(e.target.value)}>
            <option value="">Tous les types</option>
            {Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {shown.map((d) => (
          <button key={d.id} className={'row' + (active?.id === d.id ? ' on' : '')} onClick={() => setActive(d)}>
            <b><span className={'dot' + (d.online ? ' on' : '')} />{d.fav && '★ '}{d.name}{d.type && <em className={'ty ty-' + d.type}>{TYPES[d.type]}</em>}{admin && d.to && <em>{nameOf(d.to)}</em>}{d.flag && <em className="np">Non lu</em>}{d.spent > 0 && <em className="sp">{eur(d.spent)}</em>}</b>
            <span>{d.last}</span>{d.unread > 0 && <i>{d.unread}</i>}
          </button>
        ))}
        {!shown.length && <p className="empty">Aucune conversation ici.</p>}
      </aside>
      <main className="thread">
        {!active ? <p className="empty">Choisis une conversation.</p> : (<>
          <header>
            <button className="back" onClick={() => setActive(null)}>Retour</button>
            <button type="button" className="star" onClick={() => patchFan({ fav: !prof.fav })}>{prof.fav ? '★' : '☆'}</button>
            <span className="nm">{cur.name}</span>
            <span className={'dot' + (cur.online ? ' on' : '')} />
            <small className="st">{statusOf(cur)}</small>
            {prof.type && <em className={'ty ty-' + prof.type}>{TYPES[prof.type]}</em>}
            <span className="spent">{eur(fan?.spend.total)}</span>
            <button type="button" className="fiche" onClick={() => setSide(true)}>Fiche</button>
            <Menu items={[
              [prof.fav ? 'Retirer des favoris' : 'Ajouter aux favoris', () => patchFan({ fav: !prof.fav })],
              ['Marquer comme non lu', () => { patchFan({ flag: true }); setActive(null); }],
              ['Ajouter un rappel', () => { setTab('fan'); setSide(true); }],
              ['Exporter la conversation', exportChat],
              [prof.hidden ? 'Réafficher la conversation' : 'Masquer la conversation', () => { patchFan({ hidden: !prof.hidden }); if (!prof.hidden) setActive(null); }],
            ]} />
          </header>
          <div className="msgs" ref={box} onScroll={onScroll}>
            {msgs.map((m) => <div key={m.id} className={'b ' + (m.out ? 'out' : 'in') + (m.media ? ' has-media' : '')}>{m.media && <ChatMedia m={m} chat={active.id} token={token} onLoad={keepBottom} />}{m.text}{tr[m.id] && <div className="tr">{tr[m.id]}</div>}<small>{hhmm(m.date)}{!m.out && m.text && m.text !== '[média]' && !tr[m.id] && <button type="button" className="trl" onClick={() => translateMsg(m, true)}>Traduire</button>}</small></div>)}
          </div>
          {attach.length > 0 && (
            <div className="attach">
              {attach.map((m) => <span key={m.id}>{m.name}<button type="button" onClick={() => setAttach(attach.filter((x) => x.id !== m.id))}>×</button></span>)}
            </div>
          )}
          <div className="tbar">
            <button type="button" onClick={() => { loadMedia(); setMsel([]); setModal('media'); }}>Média</button>
            <button type="button" onClick={() => setModal('script')}>Script</button>
            <button type="button" onClick={() => { loadMedia(); setPpvInit(null); setModal('ppv'); }}>PPV</button>
            <Emoji onPick={(e) => setText((t) => t + e)} />
            <Menu label="Traduire" up items={LANGS.map(([c, l]) => [l, () => trDraft(c)])} />
          </div>
          <form className="send" onSubmit={submit}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Écrire un message" autoComplete="off" />
            <button>Envoyer</button>
          </form>
        </>)}
      </main>
      <aside className={'side' + (side ? ' show' : '')}>
        <div className="tabs">
          <button className={tab === 'fan' ? 'on' : ''} onClick={() => setTab('fan')}>Fan</button>
          <button className={tab === 'creator' ? 'on' : ''} onClick={() => setTab('creator')}>Créateur</button>
          <button className="close" onClick={() => setSide(false)}>Fermer</button>
        </div>
        {tab === 'fan'
          ? <FanTab active={active} fan={fan} store={store} admin={admin} api={api} token={token} mediaById={mediaById} patchFan={patchFan} saveNote={saveNote} assign={assign} reload={reload} notify={notify} />
          : <CreatorTab store={store} admin={admin} saveCreator={saveCreator} media={media} token={token} onPick={pickOne} />}
      </aside>
      {modal === 'media' && (
        <Modal title="Médias du Cloud" onClose={() => setModal(null)}>
          <MediaGrid list={media} token={token} sentIds={sentIds} sel={msel} setSel={setMsel} />
          <button type="button" className="go" onClick={() => { setAttach((a) => [...a, ...media.filter((m) => msel.includes(m.id) && !a.find((x) => x.id === m.id))]); setModal(null); }}>Joindre ({msel.length})</button>
        </Modal>
      )}
      {modal === 'script' && <ScriptModal scripts={store.scripts} token={token} done={fan?.steps || {}} onUse={useStep} onClose={() => setModal(null)} />}
      {modal === 'ppv' && <PpvModal key={ppvInit?.step || 'libre'} starsOn={starsOn} list={media} token={token} sentIds={sentIds} init={ppvInit} onSend={sendPpv} onClose={() => { setModal(null); setPpvInit(null); }} />}
    </div>
  );
}

// Média d'un message du chat (photo, vidéo, audio ou fichier). Les vidéos et audios ne se chargent qu'au clic sur lecture.
function ChatMedia({ m, chat, token, onLoad }) {
  const [bad, setBad] = useState(false);
  const u = apiUrl(`/api/tgmedia/${chat}/${m.id}?t=${token}`);
  if (bad) return <small className="cm-bad">Média indisponible</small>;
  if (m.media === 'photo') return <a className="cm" href={u} target="_blank" rel="noreferrer"><img src={u} alt="Photo" loading="lazy" onLoad={onLoad} onError={() => setBad(true)} /></a>;
  if (m.media === 'video') return <video className="cm cm-video" src={u} controls preload="none" playsInline onLoadedMetadata={onLoad} onError={() => setBad(true)} />;
  if (m.media === 'audio') return <audio className="cm-audio" src={u} controls preload="none" onError={() => setBad(true)} />;
  return <a className="cm-file" href={u} target="_blank" rel="noreferrer">📎 {m.fname || 'Fichier'}</a>;
}

function Media({ m, token, onDel }) {
  return (
    <span className="media">
      {m.mime?.startsWith('image/') ? <img src={apiUrl(`/api/media/${m.id}?t=${token}`)} alt={m.name} /> : <em>{m.name}</em>}
      {onDel && <button type="button" onClick={onDel}>×</button>}
    </span>
  );
}

function Cloud({ api, token, store, save }) {
  const [lib, setLib] = useState([]);
  const [view, setView] = useState('all');
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [cq, setCq] = useState('');
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);
  const [showBlur, setShowBlur] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { api('/media').then(setLib).catch(() => {}); }, []);
  useEffect(() => { setSel([]); }, [view]);
  const scripts = store.scripts;
  const cur = scripts.find((x) => x.id === view);
  const set = (list) => save({ ...store, scripts: list });
  const edit = (id, p) => set(scripts.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const metas = (ids) => ids.map((id) => lib.find((m) => m.id === id)).filter(Boolean).map(({ id, name, mime }) => ({ id, name, mime }));
  const upload = async (files) => {
    setBusy(true);
    const out = [];
    for (const f of files) {
      try {
        const r = await fetch(apiUrl('/api/media'), { method: 'POST', headers: { 'x-token': token, 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Envoi impossible');
        out.push(await r.json()); setErr('');
      } catch (x) { setErr(x.message); }
    }
    setBusy(false);
    setLib((o) => [...o, ...out]);
  };
  const newScript = (ids = []) => {
    const title = (prompt('Nom du script') || '').trim();
    if (!title) return;
    const id = uid();
    set([...scripts, { id, title, steps: [newStep('1', metas(ids))] }]);
    setView(id); setSel([]);
  };
  const addTo = (cid) => {
    const c = scripts.find((x) => x.id === cid);
    if (!c) return;
    edit(cid, { steps: [...stepsOf(c), newStep(String(stepsOf(c).length + 1), metas(sel))] });
    setSel([]);
  };
  const deleteSel = async () => {
    if (!confirm('Supprimer ' + sel.length + ' média(s) de la bibliothèque ?')) return;
    for (const id of sel) await api('/media/' + id, 'DELETE').catch(() => {});
    setLib((o) => o.filter((m) => !sel.includes(m.id)));
    set(scripts.map((x) => ({ ...x, steps: stepsOf(x).map((st) => ({ ...st, media: (st.media || []).filter((m) => !sel.includes(m.id)) })) })));
    setSel([]);
  };
  const usedIn = (id) => scripts.filter((x) => stepsOf(x).some((st) => (st.media || []).some((m) => m.id === id))).length;
  const toggle = (id) => setSel((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const items = lib
    .filter((m) => (view === 'audio' ? kindOf(m) === 'audio' : kind === 'all' || kindOf(m) === kind))
    .filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="cloud">
      <aside className="crail">
        <button className={'coll' + (view === 'all' ? ' on' : '')} onClick={() => setView('all')}><span>Tous les médias</span><small>{lib.length}</small></button>
        <button className={'coll' + (view === 'audio' ? ' on' : '')} onClick={() => setView('audio')}><span>Audios</span><small>{lib.filter((m) => kindOf(m) === 'audio').length}</small></button>
        <div className="sect"><b>Scripts</b><button type="button" className="plus" onClick={() => newScript()}>+</button></div>
        <input className="sect" placeholder="Rechercher…" value={cq} onChange={(e) => setCq(e.target.value)} />
        {scripts.filter((x) => x.title.toLowerCase().includes(cq.toLowerCase())).map((x) => (
          <button key={x.id} className={'coll' + (view === x.id ? ' on' : '')} onClick={() => setView(x.id)}><span>{x.title}</span><small>{stepsOf(x).length}</small></button>
        ))}
      </aside>
      <section className="cmain">
        {cur ? (
          <ScriptEditor key={cur.id} script={cur} lib={lib} token={token} onChange={(p) => edit(cur.id, p)}
            onDelete={() => { if (confirm('Supprimer ce script et toutes ses étapes ?')) { set(scripts.filter((x) => x.id !== cur.id)); setView('all'); } }} />
        ) : (<>
          <div className="ctool">
            <label className="imp">{busy ? 'Envoi…' : 'Importer'}<input type="file" multiple accept="image/*,video/*,audio/*" hidden onChange={async (e) => { await upload([...e.target.files]); e.target.value = ''; }} /></label>
            {view !== 'audio' && (
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="all">Tous les types</option><option value="photo">Photos</option><option value="video">Vidéos</option><option value="audio">Audios</option>
              </select>
            )}
            <input placeholder="Rechercher par nom" value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="check"><input type="checkbox" checked={showBlur} onChange={(e) => setShowBlur(e.target.checked)} /> Aperçus floutés</label>
          </div>
          {err && <p className="err">{err}</p>}
          <div className="cgrid">
            {items.map((m) => (
              <div key={m.id} className={'cell' + (sel.includes(m.id) ? ' on' : '')} onClick={() => toggle(m.id)}>
                <Thumb m={m} token={token} preview={showBlur} />
                {usedIn(m.id) > 0 && <b className="us">{usedIn(m.id)}</b>}
                <span className="ck">{sel.includes(m.id) ? '✓' : ''}</span>
                <i className="kd">{kindOf(m)}</i>
              </div>
            ))}
            {!items.length && <p className="mute">Aucun média ici.</p>}
          </div>
          {sel.length > 0 && (
            <div className="selbar">
              <b>{sel.length} sélectionné(s)</b>
              <button type="button" onClick={() => newScript(sel)}>Créer un script</button>
              <select value="" onChange={(e) => e.target.value && addTo(e.target.value)}>
                <option value="">Nouvelle étape dans…</option>
                {scripts.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select>
              <button type="button" className="ghost" onClick={deleteSel}>Supprimer</button>
              <button type="button" onClick={() => setSel([])}>Annuler</button>
            </div>
          )}
        </>)}
      </section>
    </div>
  );
}

function MassDM({ api, token, store }) {
  const [dialogs, setDialogs] = useState([]);
  const [sel, setSel] = useState(new Set());
  const [text, setText] = useState('');
  const [attach, setAttach] = useState([]);
  const [tag, setTag] = useState('');
  const [job, setJob] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/dialogs').then(setDialogs).catch(() => {}); }, []);
  useEffect(() => { const i = setInterval(() => api('/massdm').then(setJob).catch(() => {}), 2000); return () => clearInterval(i); }, []);
  const list = dialogs.filter((d) => !tag || (store.tags[d.id] || '').toLowerCase().includes(tag.toLowerCase()));
  const toggle = (id) => setSel((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pick = (f) => setSel(new Set(list.filter(f).map((d) => d.id)));
  const running = job && !job.done;
  const go = async () => {
    if (!sel.size || (!text.trim() && !attach.length)) return;
    if (!confirm('Envoyer ce message à ' + sel.size + ' conversations ?')) return;
    try { await api('/massdm', 'POST', { ids: [...sel], text, media: attach.map((m) => m.id) }); setErr(''); }
    catch (x) { setErr(x.message); }
  };
  return (
    <div className="sheet">
      <h2>Mass DM</h2>
      <p className="mute">Envoi groupé espacé, 100 conversations maximum par lot. {'{nom}'} insère le prénom.</p>
      <div className="card">
        <select value="" onChange={(e) => { const [a, b] = e.target.value.split(':'); const st = stepsOf(store.scripts.find((x) => x.id === a) || {}).find((x) => x.id === b); if (st) { setText(st.text); setAttach(st.media || []); } }}>
          <option value="">Partir d’une étape de script…</option>
          {store.scripts.map((x) => <optgroup key={x.id} label={x.title}>{stepsOf(x).map((st) => <option key={st.id} value={x.id + ':' + st.id}>{st.name || 'Sans nom'}</option>)}</optgroup>)}
        </select>
        <textarea placeholder="Ton message" value={text} onChange={(e) => setText(e.target.value)} />
        {attach.length > 0 && <div className="medias">{attach.map((m) => <Media key={m.id} m={m} token={token} onDel={() => setAttach(attach.filter((x) => x.id !== m.id))} />)}</div>}
      </div>
      <div className="card">
        <input placeholder="Filtrer par tag" value={tag} onChange={(e) => setTag(e.target.value)} />
        <div className="seg">
          <button onClick={() => pick(() => true)}>Tous</button>
          <button onClick={() => pick((d) => d.unread > 0)}>Non lus</button>
          <button onClick={() => pick((d) => !d.out && d.last)}>Non répondus</button>
          <button onClick={() => setSel(new Set())}>Aucun</button>
        </div>
        <div className="pick">
          {list.map((d) => (
            <label key={d.id}><input type="checkbox" checked={sel.has(d.id)} onChange={() => toggle(d.id)} />{d.name}<small>{store.tags[d.id]}</small></label>
          ))}
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      <button className="go" disabled={running} onClick={go}>{running ? 'Envoi en cours…' : 'Envoyer à ' + sel.size + ' conversations'}</button>
      {job && job.total > 0 && (
        <div className="card">
          <div className="progress"><i style={{ width: ((job.sent + job.failed) / job.total) * 100 + '%' }} /></div>
          <span className="mute">{job.sent} envoyés, {job.failed} échecs sur {job.total}{job.done ? ' (terminé)' : ''}</span>
          {job.error && <p className="err">{job.error}</p>}
        </div>
      )}
    </div>
  );
}

const eur = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n || 0);
const METH = { paypal: 'PayPal', stars: 'Stars', giftcard: 'Carte cadeau', iban: 'IBAN', autre: 'Autre' };
function Dash({ api }) {
  const [d, setD] = useState(null);
  useEffect(() => { const l = () => api('/dashboard').then(setD).catch(() => {}); l(); const i = setInterval(l, 20000); return () => clearInterval(i); }, []);
  if (!d) return <div className="sheet wide"><h2>Performances</h2></div>;
  const maxM = Math.max(1, ...d.week.map((w) => w.msgs));
  const tot = Object.values(d.byMethod).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="sheet wide">
      <h2>Performances</h2>
      <div className="bento">
        <div className="tile hero"><span>Ventes du mois</span><b>{eur(d.salesMonth)}</b><small>{eur(d.salesToday)} aujourd’hui</small></div>
        <div className="tile"><span>Messages envoyés</span><b>{d.msgsMonth}</b><small>{d.msgsToday} aujourd’hui</small></div>
        <div className="tile"><span>€ par message</span><b>{eur(d.msgsMonth ? d.salesMonth / d.msgsMonth : 0)}</b></div>
        <div className="tile"><span>À traiter</span><b>{d.todo}</b><small>{d.unread} non lus sur {d.chats} conversations</small></div>
        <div className="tile w2"><span>Messages, 7 derniers jours</span>
          <div className="bars">
            {d.week.map((w) => (
              <div key={w.d} title={w.msgs + ' messages, ' + eur(w.sales)}>
                <i style={{ height: Math.max(4, (w.msgs / maxM) * 90) + 'px' }} />
                <small>{new Date(w.d).toLocaleDateString('fr-FR', { weekday: 'short' })}</small>
              </div>
            ))}
          </div>
        </div>
        <div className="tile w2"><span>Ventes par moyen de paiement</span>
          {Object.keys(METH).map((k) => (
            <div className="hbar" key={k}><small>{METH[k]}</small><div><i style={{ width: ((d.byMethod[k] || 0) / tot) * 100 + '%' }} /></div><small>{eur(d.byMethod[k])}</small></div>
          ))}
        </div>
        {d.team.length > 0 && (
          <div className="tile w4"><span>Équipe ce mois-ci</span>
            {d.team.map((t) => <div className="trow" key={t.name}><b>{t.name}</b><small>{t.msgs} messages</small><small>{eur(t.sales)}</small></div>)}
          </div>
        )}
      </div>
    </div>
  );
}

const METHODS = [
  ['stars', 'Stars Telegram', 'Message envoyé pour un paiement en Stars.'],
  ['giftcard', 'Carte cadeau', 'Message expliquant comment envoyer la carte cadeau.'],
  ['iban', 'IBAN', 'Message avec le titulaire et l’IBAN.'],
];
function Claims({ api, token, claims, reload, notify }) {
  const [busy, setBusy] = useState('');
  const act = async (c, ok) => {
    if (!confirm(ok ? `As-tu bien reçu ${eur(c.price)} sur ton compte ? Le média sera envoyé.` : 'Refuser cette capture ?')) return;
    setBusy(c.id);
    try {
      if (ok) await api('/ppv/' + c.id + '/paid', 'POST', { method: c.method });
      else await api('/claims/' + c.id + '/refuse', 'POST');
    } catch (x) { notify({ page: 'pay', name: 'Action impossible', text: x.message }); }
    setBusy(''); reload();
  };
  return (
    <>
      <h3>Paiements à vérifier</h3>
      {!claims.length && <p className="mute">Aucun pour l’instant.</p>}
      {claims.map((c) => {
        const url = apiUrl(`/api/ppv/${c.id}/proof?t=${token}&v=${c.at}`);
        return (
          <div className="card claim" key={c.id}>
            <b>{c.name} : {eur(c.price)}</b>
            <p className="mute">{METH[c.method]}, référence {c.ref}, {new Date(c.at).toLocaleString('fr-FR')}</p>
            <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Capture du paiement" /></a>
            <p className="mute">Une capture peut être falsifiée. Vérifie que l’argent (ou le code) est bien arrivé avant de valider.</p>
            <div className="ppv-actions">
              <button type="button" className="go" disabled={busy === c.id} onClick={() => act(c, true)}>Argent reçu, envoyer le média</button>
              <button type="button" className="ghost" disabled={busy === c.id} onClick={() => act(c, false)}>Refuser</button>
            </div>
          </div>
        );
      })}
    </>
  );
}
function LinkSettings({ api }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/paylink').then(setF).catch((x) => setMsg(x.message)); }, []);
  if (!f) return <p className="mute">{msg || 'Chargement…'}</p>;
  const field = (k, label) => <input placeholder={label} aria-label={label} value={f[k] || ''} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setMsg(''); }} />;
  return (
    <div className="card linkset">
      <b>Page « Paie-moi ici maintenant »</b>
      <p className="mute">Seuls les moyens remplis apparaissent sur la page du fan.</p>
      {field('paypal', 'PayPal : lien paypal.me ou e-mail')}
      {field('iban', 'IBAN')}
      {field('holder', 'Titulaire du compte')}
      {field('giftUrl', 'Lien d’achat de la carte cadeau (https://…)')}
      {field('giftNote', 'Consigne carte cadeau (ex. envoie une photo avec le code visible)')}
      {!f.publicUrl && <p className="err">PUBLIC_URL n’est pas configurée sur le serveur : les liens ne peuvent pas être créés.</p>}
      <button type="button" className="go" onClick={() => api('/paylink', 'PUT', f).then(() => setMsg('Enregistré.')).catch((x) => setMsg(x.message))}>Enregistrer</button>
      {msg && <p className="mute">{msg}</p>}
    </div>
  );
}
function Pay({ store, save, api, token, claims, reload, notify }) {
  return (
    <div className="sheet">
      <h2>Paiements</h2>
      <Claims api={api} token={token} claims={claims} reload={reload} notify={notify} />
      <LinkSettings api={api} />
      <p className="mute">Messages de paiement proposés dans les conversations.</p>
      {METHODS.map(([k, label, hint]) => (
        <div className="card" key={k}>
          <b>{label}</b>
          <p className="mute">{hint}</p>
          <textarea defaultValue={store.payments[k] || ''} placeholder={'Message pour ' + label}
            onBlur={(e) => save({ ...store, payments: { ...store.payments, [k]: e.target.value } })} />
        </div>
      ))}
    </div>
  );
}

function Team({ api, setStore }) {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState({ name: '', password: '' });
  const [err, setErr] = useState('');
  const load = () => api('/employees').then((r) => {
    setRows(r);
    setStore((o) => ({ ...o, employees: r.map(({ id, name }) => ({ id, name })) }));
  }).catch(() => {});
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, []);
  const add = async (e) => {
    e.preventDefault();
    try { await api('/employees', 'POST', f); setF({ name: '', password: '' }); setErr(''); load(); }
    catch (x) { setErr(x.message); }
  };
  const del = async (r) => {
    if (confirm('Supprimer ' + r.name + ' ? Ses conversations redeviennent non assignées.')) { await api('/employees/' + r.id, 'DELETE'); load(); }
  };
  return (
    <div className="sheet">
      <h2>Équipe</h2>
      <p className="mute">Comptes des chatteurs et accès aux conversations.</p>
      <form className="card" onSubmit={add}>
        <input placeholder="Nom du chatteur" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input type="password" placeholder="Mot de passe (6 caractères minimum)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        {err && <p className="err">{err}</p>}
        <button className="go">Créer le compte</button>
      </form>
      {rows.map((r) => (
        <div className="card emp" key={r.id}>
          <b>{r.name}</b>
          <span>{r.chats} conversations</span>
          <span>{r.today} envoyés aujourd’hui</span>
          <span>{r.month} ce mois-ci</span>
          <select value={r.access} onChange={async (e) => { await api('/employees/' + r.id, 'PUT', { access: e.target.value }); load(); }}>
            <option value="none">Aucun accès</option>
            <option value="assigned">Conversations assignées</option>
            <option value="all">Toutes les conversations</option>
          </select>
          <button className="ghost" onClick={() => del(r)}>Supprimer</button>
        </div>
      ))}
      {!rows.length && <p className="mute">Aucun chatteur pour l’instant.</p>}
    </div>
  );
}

function Emoji({ onPick }) {
  const [o, setO] = useState(false);
  const [c, setC] = useState('Visages');
  useEffect(() => { if (!o) return; const f = () => setO(false); window.addEventListener('click', f); return () => window.removeEventListener('click', f); }, [o]);
  return (
    <span className="menu">
      <button type="button" className="tbtn" onClick={(e) => { e.stopPropagation(); setO(!o); }}>Emoji</button>
      {o && (
        <div className="pop up emoji" onClick={(e) => e.stopPropagation()}>
          <div className="seg">{Object.keys(EMOJI).map((k) => <button key={k} type="button" className={c === k ? 'on' : ''} onClick={() => setC(k)}>{k}</button>)}</div>
          <div className="egrid">{EMOJI[c].map((e) => <button key={e} type="button" onClick={() => onPick(e)}>{e}</button>)}</div>
        </div>
      )}
    </span>
  );
}

function Settings({ api, name, admin, logout, prefs, setPrefs }) {
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [pw, setPw] = useState({ old: '', password: '' });
  const [msg, setMsg] = useState('');
  const pick = (t) => { setTheme(t); localStorage.setItem('theme', t); document.documentElement.dataset.theme = t; };
  const change = async (e) => {
    e.preventDefault();
    try { await api('/me/password', 'PUT', pw); setMsg('Mot de passe changé.'); setPw({ old: '', password: '' }); }
    catch (x) { setMsg(x.message); }
  };
  return (
    <div className="sheet">
      <h2>Paramètres</h2>
      <div className="card"><b>{name}</b><span className="mute">{admin ? 'Administrateur' : 'Chatteur'}</span></div>
      <div className="card">
        <b>Apparence</b>
        <div className="seg">{[['dark', 'Nuit'], ['light', 'Jour']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}</div>
      </div>
      <div className="card">
        <b>Notifications</b>
        <p className="mute">Seuls les messages privés de tes fans notifient. Les canaux, groupes et bots sont ignorés.</p>
        <label className="chk"><input type="checkbox" checked={!!prefs.sound} onChange={(e) => { setPrefs({ sound: e.target.checked }); if (e.target.checked) setTimeout(() => ping(true), 50); }} />Jouer un son à chaque nouveau message</label>
        <button type="button" className="tbtn" style={{ justifySelf: 'start' }} onClick={() => ping(true)}>Tester le son</button>
      </div>
      <div className="card">
        <b>Traduction</b>
        <p className="mute">Les textes à traduire sont envoyés à un service de traduction externe.</p>
        <label className="lbl">Ma langue de lecture
          <select value={prefs.lang} onChange={(e) => setPrefs({ lang: e.target.value })}>{LANGS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
        </label>
        <label className="chk"><input type="checkbox" checked={prefs.auto} onChange={(e) => setPrefs({ auto: e.target.checked })} />Traduire automatiquement les messages reçus</label>
      </div>
      {admin ? (
        null
      ) : (
        <form className="card" onSubmit={change}>
          <b>Changer mon mot de passe</b>
          <input type="password" placeholder="Ancien mot de passe" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
          <input type="password" placeholder="Nouveau mot de passe (6 caractères minimum)" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} />
          {msg && <p className="mute">{msg}</p>}
          <button className="go">Changer</button>
        </form>
      )}
      <div className="card">
        <b>Support</b>
        <p className="mute">Un souci ou une question ? Écris-nous.</p>
        <a className="mail" href="mailto:contact.elite23@gmail.com">contact.elite23@gmail.com</a>
      </div>
      <button className="ghost" onClick={logout}>Se déconnecter</button>
    </div>
  );
}
