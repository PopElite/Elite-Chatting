// Génération des aperçus "verrouillés" envoyés aux clients avant paiement.
// - Photos : flou fort (l'image reste reconnaissable mais inutilisable).
// - Vidéos : une vraie image de la vidéo, floutée (ffmpeg), avec repli sur un visuel cadenas.
// - Audios / fichiers : visuel générique avec cadenas.
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';

const LABELS = { photo: 'PHOTO', video: 'VIDÉO', audio: 'AUDIO', autre: 'FICHIER' };
const VIDEO_EXT = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpeg',
  'video/3gpp': '3gp',
};

export function kindOfMime(mime = '') {
  if (mime.startsWith('image/')) return 'photo';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'autre';
}

function placeholderSvg(kind) {
  const label = LABELS[kind] || LABELS.autre;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#141420"/>
      <stop offset="1" stop-color="#2a1a2e"/>
    </linearGradient>
  </defs>
  <rect width="720" height="960" fill="url(#g)"/>
  <g fill="none" stroke="#8b7bb8" stroke-width="14" stroke-linecap="round">
    <rect x="250" y="430" width="220" height="170" rx="18" fill="#3a2f52"/>
    <path d="M300 430 v-45 a60 60 0 0 1 120 0 v45"/>
  </g>
  <circle cx="360" cy="505" r="18" fill="#c9bde8"/>
  <rect x="352" y="515" width="16" height="42" rx="8" fill="#c9bde8"/>
  <text x="360" y="672" text-anchor="middle" fill="#e2d9f5" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="bold">CONTENU VERROUILLÉ</text>
  <text x="360" y="718" text-anchor="middle" fill="#9a8fbd" font-family="Arial, Helvetica, sans-serif" font-size="25">${label} — paiement requis</text>
</svg>`;
}

async function ffmpegCandidates() {
  const list = [];
  if (process.env.FFMPEG_PATH) list.push(process.env.FFMPEG_PATH);
  try {
    const mod = await import('ffmpeg-static');
    const p = mod?.default ?? mod;
    if (p && !list.includes(p)) list.push(p);
  } catch {}
  if (!list.includes('ffmpeg')) list.push('ffmpeg'); // repli sur le PATH système
  return list;
}

function grabFrame(bin, input, seek) {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-ss', String(seek), '-i', input,
      '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
    ];
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const out = [], err = [];
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error('ffmpeg : délai dépassé'));
    }, 10000);
    p.stdout.on('data', (c) => out.push(c));
    p.stderr.on('data', (c) => err.push(c));
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(out);
      if (code === 0 && buf.length) resolve(buf);
      else reject(new Error((Buffer.concat(err).toString() || `ffmpeg code ${code}`).slice(0, 200)));
    });
  });
}

async function videoFrame(buffer, mime) {
  const ext = VIDEO_EXT[mime] || 'mp4';
  const input = path.join(os.tmpdir(), `tg-vid-${crypto.randomUUID()}.${ext}`);
  fs.writeFileSync(input, buffer);
  try {
    let last;
    for (const bin of await ffmpegCandidates()) {
      // 1 s évite souvent une première frame noire ; 0 s pour les vidéos très courtes.
      for (const seek of [1, 0]) {
        try { return await grabFrame(bin, input, seek); }
        catch (e) {
          last = e;
          // Binaire absent/verrouillé : inutile de réessayer un autre seek.
          if (e.code === 'ENOENT' || e.code === 'EBUSY') break;
        }
      }
    }
    throw last;
  } finally {
    fs.rmSync(input, { force: true });
  }
}

export async function makePreview(buffer, mime) {
  const kind = kindOfMime(mime);
  if (kind === 'photo') {
    try {
      const out = await sharp(buffer, { failOn: 'none' })
        .rotate()
        .resize({ width: 900, height: 1200, fit: 'inside', withoutEnlargement: true })
        .blur(28)
        .jpeg({ quality: 72 })
        .toBuffer();
      return { buffer: out, mime: 'image/jpeg', ext: 'jpg' };
    } catch (e) {
      console.error('Aperçu photo impossible :', e.message);
    }
  }
  if (kind === 'video') {
    try {
      const frame = await videoFrame(buffer, mime);
      const out = await sharp(frame, { failOn: 'none' })
        .resize({ width: 900, height: 1200, fit: 'inside', withoutEnlargement: true })
        .blur(28)
        .jpeg({ quality: 72 })
        .toBuffer();
      return { buffer: out, mime: 'image/jpeg', ext: 'jpg' };
    } catch (e) {
      console.error('Vignette vidéo impossible, repli sur le cadenas :', e.message);
    }
  }
  const out = await sharp(Buffer.from(placeholderSvg(kind))).jpeg({ quality: 82 }).toBuffer();
  return { buffer: out, mime: 'image/jpeg', ext: 'jpg' };
}
