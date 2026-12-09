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
      <p>Connecte-toi avec ton nom. Le propriétaire utilise « admin ».</p>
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
  if (s !== 'ready' && status.role !== 'admin') return <div className="gate"><h1>Pas encore prêt</h1><p>L’administrateur doit d’abord connecter Telegram.</p><button onClick={logout}>Se déconnecter</button></div>;
  if (s === 'ready' && status.role !== 'admin' && status.access === 'none') return <div className="gate"><h1>Accès non accordé</h1><p>L’administrateur doit t’ouvrir l’accès au compte de la modèle. Reviens après qu’il l’ait fait.</p><button onClick={logout}>Se déconnecter</button></div>;
  if (s === 'ready') return <Shell api={api} token={token} role={status.role} name={status.name} logout={logout} />;
  if (s === 'need_code') return <Step title="Code Telegram" hint="Telegram t’a envoyé un code dans l’appli." label="Code" button="Valider" error={status.error} onSubmit={(v) => send('/tg/code', v)} />;
  if (s === 'need_password') return <Step title="Mot de passe Telegram" hint="Ton compte a une double authentification." label="Mot de passe" type="password" button="Valider" error={status.error} onSubmit={(v) => send('/tg/password', v)} />;
  if (s === 'connecting') return <div className="gate"><h1>Connexion…</h1></div>;
  return <Step title="Connecter ton compte" hint="Ton numéro Telegram, avec l’indicatif (ex. +229…)." label="+229…" button="Recevoir le code" error={status.error || err} onSubmit={(v) => send('/tg/phone', v)} />;
}

function Shell({ api, token, role, name, logout }) {
  const admin = role === 'admin';
  const [page, setPage] = useState(admin ? 'dash' : 'messages');
  const [store, setStore] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [open, setOpen] = useState(null);
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission);
  const [prefs, setPrefsS] = useState({ lang: localStorage.getItem('lang') || 'fr', auto: localStorage.getItem('auto') === '1' });
  useEffect(() => { api('/store').then(setStore); }, []);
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
    setPrefsS(n); localStorage.setItem('lang', n.lang); localStorage.setItem('auto', n.auto ? '1' : '0');
  };
  const saveCreator = (c) => { setStore((o) => ({ ...o, creator: c })); api('/creator', 'PUT', c); };
  const notify = (n) => {
    const id = uid();
    setToasts((t) => [...t.slice(-3), { ...n, id }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(n.name || 'Nouveau message', { body: n.text });
  };
  const goChat = (t) => { setPage('messages'); setOpen({ id: t.chatId, k: uid() }); setToasts((x) => x.filter((y) => y.id !== t.id)); };
  const show = (k) => ({ display: page === k ? 'block' : 'none', height: '100%' });
  const pages = admin
    ? [['dash', 'Performances'], ['messages', 'Messages'], ['cloud', 'Cloud'], ['mass', 'Mass DM'], ['pay', 'Paiements'], ['team', 'Équipe'], ['settings', 'Paramètres']]
    : [['dash', 'Performances'], ['messages', 'Messages'], ['settings', 'Paramètres']];
  return (
    <div className="shell">
      <nav>
        <div className="brand"><Logo size={30} />Elite Chatting</div>
        {pages.map(([k, l]) => <button key={k} className={page === k ? 'on' : ''} onClick={() => setPage(k)}>{l}</button>)}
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
          <div style={show('pay')}><Pay store={store} save={save} /></div>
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
const PAY = [['stars', 'Stars'], ['giftcard', 'Carte cadeau'], ['iban', 'IBAN'], ['autre', 'Autre']];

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

function Modal({ title, onClose, children }) {
  return (
    <div className="veil" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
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
        {!shown.length && <p className="mute">Aucun média. Ajoute-en dans le Cloud.</p>}
      </div>
    </>
  );
}

function PpvModal({ list, token, sentIds, onSend, onClose }) {
  const [sel, setSel] = useState([]);
  const [price, setPrice] = useState('');
  const [blur, setBlur] = useState(true);
  const [text, setText] = useState('Un média rien que pour toi, {prix}. Dis-moi dès que c’est réglé.');
  const ready = sel.length > 0 && Number(price) > 0 && text.trim();
  return (
    <Modal title="Offre PPV" onClose={onClose}>
      <p className="mute">L’aperçu part tout de suite. Le contenu réel est déverrouillé quand tu valides le paiement dans la fiche du fan (preuve photo requise).</p>
      <MediaGrid list={list} token={token} sentIds={sentIds} sel={sel} setSel={setSel} preview={blur} />
      <label className="check"><input type="checkbox" checked={blur} onChange={(e) => setBlur(e.target.checked)} /> Flouter l’aperçu envoyé au client</label>
      <input type="number" min="0" step="0.01" placeholder="Prix (€)" value={price} onChange={(e) => setPrice(e.target.value)} />
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="go" disabled={!ready} onClick={() => onSend({ media: sel, price, text, blur })}>Envoyer l’offre</button>
    </Modal>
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
      await api('/ppv/' + o.id + '/paid', 'POST', { method: pm[o.id] || 'autre' });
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
          {fan.ppv.map((o) => (
            <div className="rem ppv" key={o.id}>
              <div className="ppv-head">
                <span>{eur(o.price)}<small>{o.media.length} média(s) · {o.blur === false ? 'envoyé en clair' : 'aperçu flouté'}</small></span>
                <select value={pm[o.id] || 'autre'} onChange={(e) => setPm({ ...pm, [o.id]: e.target.value })}>{PAY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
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
  const [sq, setSq] = useState('');
  const [tab, setTab] = useState('fan');
  const [side, setSide] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [tr, setTr] = useState({});
  const [tf, setTf] = useState('');
  const asked = useRef(new Set());
  const box = useRef(null), activeRef = useRef(null), timer = useRef(null), stick = useRef(true), shownRem = useRef(new Set());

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
    activeRef.current = active; stick.current = true; setMsgs([]); setAttach([]); setFan(null); setSide(false);
    if (active) {
      loadMsgs(active.id).then(loadDialogs); loadFan(active.id);
      if (active.flag) api('/fan', 'PUT', { id: active.id, flag: false });
    }
  }, [active?.id]);
  useEffect(() => {
    const es = new EventSource(apiUrl('/api/events?t=' + token));
    es.onmessage = (e) => {
      const p = JSON.parse(e.data);
      if (!p.out && (activeRef.current?.id !== p.chatId || document.hidden)) notify(p);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { loadDialogs(); if (activeRef.current) loadMsgs(activeRef.current.id); }, 600);
    };
    return () => { es.close(); clearTimeout(timer.current); };
  }, []);
  useEffect(() => {
    const t = () => api('/reminders').then((rs) => rs.filter((r) => r.at <= Date.now() && !shownRem.current.has(r.id)).forEach((r) => {
      shownRem.current.add(r.id); notify({ chatId: r.chat, name: 'Rappel', text: r.text });
    })).catch(() => {});
    t(); const i = setInterval(t, 30000); return () => clearInterval(i);
  }, []);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs]);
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
    const t = text, md = attach.map((m) => m.id);
    setText(''); setAttach([]); stick.current = true;
    await api('/send', 'POST', { id: active.id, text: t, media: md }).catch((x) => notify({ name: 'Envoi impossible', text: x.message }));
    loadMsgs(active.id); reload();
  };
  const assign = async (employeeId) => {
    await api('/assign', 'PUT', { id: active.id, employeeId });
    setActive({ ...active, to: employeeId || null });
    loadDialogs();
  };
  const sendPpv = (p) => api('/ppv', 'POST', { id: active.id, ...p })
    .then(() => { setModal(null); loadMsgs(active.id); reload(); })
    .catch((x) => notify({ name: 'Offre impossible', text: x.message }));
  const exportChat = () => {
    const t = msgs.map((m) => `[${new Date(m.date).toLocaleString('fr-FR')}] ${m.out ? 'Moi' : active.name} : ${m.text}`).join('\n');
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
        {!active ? <p className="empty">Choisis une conversation à gauche.</p> : (<>
          <header>
            <button className="back" onClick={() => setActive(null)}>Retour</button>
            <button type="button" className="star" onClick={() => patchFan({ fav: !prof.fav })}>{prof.fav ? '★' : '☆'}</button>
            {cur.name}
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
            {msgs.map((m) => <div key={m.id} className={'b ' + (m.out ? 'out' : 'in')}>{m.text}{tr[m.id] && <div className="tr">{tr[m.id]}</div>}<small>{hhmm(m.date)}{!m.out && m.text && m.text !== '[média]' && !tr[m.id] && <button type="button" className="trl" onClick={() => translateMsg(m, true)}>Traduire</button>}</small></div>)}
          </div>
          {attach.length > 0 && (
            <div className="attach">
              {attach.map((m) => <span key={m.id}>{m.name}<button type="button" onClick={() => setAttach(attach.filter((x) => x.id !== m.id))}>×</button></span>)}
            </div>
          )}
          <div className="tbar">
            <button type="button" onClick={() => { loadMedia(); setMsel([]); setModal('media'); }}>Média</button>
            <button type="button" onClick={() => { setSq(''); setModal('script'); }}>Script</button>
            <button type="button" onClick={() => { loadMedia(); setModal('ppv'); }}>PPV</button>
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
      {modal === 'script' && (
        <Modal title="Scripts" onClose={() => setModal(null)}>
          <input placeholder="Rechercher un script" value={sq} onChange={(e) => setSq(e.target.value)} />
          {store.scripts.filter((x) => (x.title + x.text).toLowerCase().includes(sq.toLowerCase())).map((x) => (
            <button type="button" key={x.id} className="sp-item" onClick={() => { setText(x.text); setAttach(x.media || []); setModal(null); }}>
              <b>{x.title}{x.media?.length > 0 && <small> +{x.media.length} média(s)</small>}</b><span>{x.text}</span>
            </button>
          ))}
        </Modal>
      )}
      {modal === 'ppv' && <PpvModal list={media} token={token} sentIds={sentIds} onSend={sendPpv} onClose={() => setModal(null)} />}
    </div>
  );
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
  const [q, setQ] = useState('');
  const [d, setD] = useState({ title: '', text: '', media: [] });
  const [err, setErr] = useState('');
  const [lib, setLib] = useState([]);
  const [sel, setSel] = useState([]);
  const [showBlur, setShowBlur] = useState(false);
  useEffect(() => { api('/media').then(setLib).catch(() => {}); }, []);
  const delLib = async (m) => {
    await api('/media/' + m.id, 'DELETE');
    setLib((o) => o.filter((x) => x.id !== m.id));
    setSel((o) => o.filter((x) => x !== m.id));
    setD((o) => ({ ...o, media: o.media.filter((x) => x.id !== m.id) }));
    save({ ...store, scripts: store.scripts.map((s) => ({ ...s, media: (s.media || []).filter((x) => x.id !== m.id) })) });
  };
  const set = (scripts) => save({ ...store, scripts });
  const upload = async (files) => {
    const out = [];
    for (const f of files) {
      try {
        const r = await fetch(apiUrl('/api/media'), { method: 'POST', headers: { 'x-token': token, 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Envoi impossible');
        const m = await r.json(); out.push(m); setLib((o) => [...o, m]); setErr('');
      } catch (x) { setErr(x.message); }
    }
    return out;
  };
  const toggleSel = (id) => setSel((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const useSelection = () => {
    const picked = lib.filter((m) => sel.includes(m.id));
    setD((o) => ({ ...o, media: [...o.media, ...picked.filter((m) => !o.media.find((x) => x.id === m.id))] }));
    setSel([]);
  };
  const usedIn = (id) => store.scripts.filter((s) => (s.media || []).some((m) => m.id === id)).length;
  const add = () => {
    if (!d.text.trim() && !d.media.length) return;
    set([...store.scripts, { id: uid(), title: d.title || d.text.slice(0, 24) || 'Média', text: d.text, media: d.media }]);
    setD({ title: '', text: '', media: [] });
  };
  const edit = (id, p) => set(store.scripts.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const drop = (s, m) => edit(s.id, { media: (s.media || []).filter((x) => x.id !== m.id) });
  return (
    <div className="sheet">
      <h2>Cloud</h2>
      <p className="mute">La bibliothèque contient tout le contenu de l’admin, qu’il serve ou non dans un script. Sélectionne des médias pour créer un script, ou ajoute-les directement depuis un script.</p>
      {err && <p className="err">{err}</p>}
      <div className="card">
        <div className="card-head">
          <b>Bibliothèque de médias</b>
          <label className="check"><input type="checkbox" checked={showBlur} onChange={(e) => setShowBlur(e.target.checked)} /> Voir les aperçus floutés</label>
        </div>
        <div className="mgrid">
          {lib.map((m) => (
            <span key={m.id} role="button" tabIndex={0} className={'mi pick' + (sel.includes(m.id) ? ' on' : '')} onClick={() => toggleSel(m.id)} onKeyDown={(e) => e.key === 'Enter' && toggleSel(m.id)}>
              <Thumb m={m} token={token} preview={showBlur} />
              <small>{m.name}</small>
              {usedIn(m.id) > 0 && <i>{usedIn(m.id)} script(s)</i>}
              <button type="button" className="mdel" onClick={(e) => { e.stopPropagation(); delLib(m); }}>×</button>
            </span>
          ))}
          {!lib.length && <p className="mute">Aucun média pour l’instant.</p>}
        </div>
        <div className="lib-actions">
          <label className="file">Ajouter des photos, vidéos ou audios<input type="file" multiple accept="image/*,video/*,audio/*" onChange={async (e) => { await upload([...e.target.files]); e.target.value = ''; }} /></label>
          <button type="button" className="ghost" disabled={!sel.length} onClick={useSelection}>Utiliser la sélection ({sel.length})</button>
        </div>
      </div>
      <div className="card">
        <b>Nouveau script</b>
        <input placeholder="Titre du script" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        <textarea placeholder="Texte du script" value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
        <div className="medias">{d.media.map((m) => <Media key={m.id} m={m} token={token} onDel={() => setD({ ...d, media: d.media.filter((x) => x.id !== m.id) })} />)}</div>
        <label className="file">Ajouter du contenu<input type="file" multiple onChange={async (e) => { const up = await upload([...e.target.files]); e.target.value = ''; setD((o) => ({ ...o, media: [...o.media, ...up] })); }} /></label>
        <button className="go" onClick={add}>Créer le script</button>
      </div>
      <input placeholder="Rechercher dans tes scripts" value={q} onChange={(e) => setQ(e.target.value)} />
      {store.scripts.filter((s) => (s.title + s.text).toLowerCase().includes(q.toLowerCase())).map((s) => (
        <div className="card" key={s.id}>
          <input defaultValue={s.title} onBlur={(e) => edit(s.id, { title: e.target.value })} />
          <textarea defaultValue={s.text} onBlur={(e) => edit(s.id, { text: e.target.value })} />
          <div className="medias">{(s.media || []).map((m) => <Media key={m.id} m={m} token={token} onDel={() => drop(s, m)} />)}</div>
          <label className="file">Ajouter du contenu<input type="file" multiple onChange={async (e) => { const up = await upload([...e.target.files]); e.target.value = ''; edit(s.id, { media: [...(s.media || []), ...up] }); }} /></label>
          <button className="ghost" onClick={() => set(store.scripts.filter((x) => x.id !== s.id))}>Supprimer</button>
        </div>
      ))}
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
      <p className="mute">Un même message pour plusieurs conversations existantes. L’envoi est espacé de quelques secondes et limité à 100 personnes par lot, pour protéger ton compte. Écris {'{nom}'} pour insérer le prénom.</p>
      <div className="card">
        <select value="" onChange={(e) => { const sc = store.scripts.find((x) => x.id === e.target.value); if (sc) { setText(sc.text); setAttach(sc.media || []); } }}>
          <option value="">Partir d’un script du Cloud…</option>
          {store.scripts.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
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
const METH = { stars: 'Stars', giftcard: 'Carte cadeau', iban: 'IBAN', autre: 'Autre' };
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
  ['stars', 'Stars Telegram', 'Le message que tu envoies pour payer en Stars. Les paiements Stars automatiques demandent un bot : on le branchera quand tu en auras un.'],
  ['giftcard', 'Carte cadeau', 'Le message qui explique comment envoyer le code. Vérifie toujours le code avant de livrer.'],
  ['iban', 'IBAN', 'Ton message avec titulaire et IBAN. Confirme la réception du virement avant de livrer.'],
];
function Pay({ store, save }) {
  return (
    <div className="sheet">
      <h2>Paiements</h2>
      <p className="mute">Un message par moyen de paiement. Rempli, il devient un bouton « Payer » dans chaque conversation.</p>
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
      <p className="mute">Crée un compte par chatteur et choisis son accès au compte de la modèle : aucun, conversations assignées, ou toutes.</p>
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
        <b>Traduction</b>
        <p className="mute">Les textes à traduire sont envoyés à un service de traduction externe.</p>
        <label className="lbl">Ma langue de lecture
          <select value={prefs.lang} onChange={(e) => setPrefs({ lang: e.target.value })}>{LANGS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
        </label>
        <label className="chk"><input type="checkbox" checked={prefs.auto} onChange={(e) => setPrefs({ auto: e.target.checked })} />Traduire automatiquement les messages reçus</label>
      </div>
      {admin ? (
        <div className="card"><b>Mot de passe</b><p className="mute">Le mot de passe admin se change dans le fichier .env du serveur.</p></div>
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
