import { db, uid } from './db.js';
import { iaSearch, musicQuery, filmQuery, iaAlbum, iaFilm, radioSearch, ytTrending, ytNewReleases, ytSearch, ytStyle, ytCategory, ytForYou, ytRadio, ytFindOne, ytTheme, ytDetails, looksAI, ytDiagnostic, getYtApiKey, getUserYtApiKey, hasBuiltInYtKey, setYtApiKey, ytMode } from './api.js';
import { ytMedia } from './youtube-player.js';
import { getSettings, setSetting, markSettingsChanged, settingsChangedAt, SETTINGS_TS_KEY, dataSaverActive } from './settings.js';
import { fetchLyrics } from './lyrics.js';
import { recordListen, recap, tastes, drawRecap, statsData, setStatsData, musicProfile, drawCloud } from './recap.js';
import { encodePlaylist, decodePlaylist, parseTrackList } from './share.js';
import { podcastSearch, podcastTop, podcastLookup, podcastFeed, getSubscriptions, setSubscriptions, isSubscribed, toggleSubscription, getPosition, setPosition } from './podcasts.js';
import { initRooms, createRoom, joinRoom, leaveRoom, pushState, currentRoom, onRoom, guestCan, sendRequest, setRoomPerm } from './rooms.js';
import { applyLanguage, tr, LANGS } from './i18n.js';
import qrcode from './qrcode.js';
import { canVote, knownVotes, getVotes, vote as voteAI } from './aivotes.js';
import { newCode, cleanCode, myId, hostWrite, hostClose, hostPlayers, readParty, playerWrite, playerLeave } from './party.js';
import { getProfile, getProfileName, setProfileName, cleanName, randomName, ensureProfileName } from './profile.js';
import { audiusTrending, audiusSearch, audiusMood } from './audius.js';
import * as cloud from './cloud.js';
import { BUILD } from './build-info.js';
import { I, ic } from './icons.js';
import { checkForUpdate, skipVersion, currentVersion } from './updates.js';
import { player, videoElement, EQ_PRESETS, setAudioEffects } from './player.js';
import { platform, isMobile, openYouTubeNative, openWebNative } from './platform.js';

/* =========================================================================
   Outils
   ========================================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (s) => {
  if (!isFinite(s) || s <= 0) return '0:00';
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const fmtSize = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' Go' : b > 1e6 ? (b / 1e6).toFixed(1) + ' Mo' : Math.max(1, Math.round(b / 1e3)) + ' Ko');
const FALLBACK_AUDIO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2c2c2e"/><g fill="none" stroke="#8e8e93" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M42 66V36l24-5v30"/><circle cx="36" cy="66" r="6"/><circle cx="60" cy="61" r="6"/></g></svg>');
const FALLBACK_VIDEO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#2c2c2e"/><g fill="none" stroke="#8e8e93" stroke-width="4" stroke-linejoin="round"><rect x="26" y="32" width="48" height="36" rx="6"/><path d="M45 43l12 7-12 7z" fill="#8e8e93"/></g></svg>');

let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

function modal(html) {
  $('#modal-card').className = 'modal-card';
  $('#modal-card').innerHTML = html;
  $('#modal').classList.remove('hidden');
  return $('#modal-card');
}
let modalCancel = null;
function closeModal() {
  $('#modal').classList.add('hidden');
  const c = modalCancel; modalCancel = null;
  if (c) c();
}
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

/** Boîte de saisie (window.prompt n'existe pas dans toutes les plateformes). */
function ask(title, placeholder = '', value = '') {
  return new Promise((resolve) => {
    const card = modal(`<h3>${esc(title)}</h3><input id="ask-in" placeholder="${esc(placeholder)}" value="${esc(value)}" />
      <div class="modal-actions"><button class="btn ghost" id="ask-no">Annuler</button><button class="btn" id="ask-ok">OK</button></div>`);
    const input = $('#ask-in', card);
    setTimeout(() => input.focus(), 50);
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; modalCancel = null; closeModal(); resolve(v); };
    modalCancel = () => { if (!settled) { settled = true; resolve(null); } };
    $('#ask-ok', card).onclick = () => done(input.value.trim() || null);
    $('#ask-no', card).onclick = () => done(null);
    input.onkeydown = (e) => { if (e.key === 'Enter') done(input.value.trim() || null); if (e.key === 'Escape') done(null); };
  });
}

function confirmBox(title, okLabel = 'Supprimer') {
  return new Promise((resolve) => {
    const card = modal(`<h3>${esc(title)}</h3><div class="modal-actions"><button class="btn ghost" id="c-no">Annuler</button><button class="btn" id="c-ok">${esc(okLabel)}</button></div>`);
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; modalCancel = null; closeModal(); resolve(v); };
    modalCancel = () => { if (!settled) { settled = true; resolve(false); } };
    $('#c-ok', card).onclick = () => done(true);
    $('#c-no', card).onclick = () => done(false);
  });
}

/* =========================================================================
   État local : médias hors-ligne, favoris, playlists
   ========================================================================= */
const state = {
  media: [],          // infos des fichiers hors-ligne
  favs: new Map(),    // key -> {key, type, data}
  playlists: [],
  coverUrls: new Map(),
  downloading: new Set(),
};

async function loadState() {
  const [media, favs, playlists] = await Promise.all([db.all('media'), db.all('favs'), db.all('playlists')]);
  state.media = media.sort((a, b) => b.addedAt - a.addedAt);
  state.favs = new Map(favs.map((f) => [f.key, f]));
  state.playlists = playlists.sort((a, b) => a.createdAt - b.createdAt);
  player.offlineIndex = new Map(state.media.filter((m) => m.sourceKey).map((m) => [m.sourceKey, m.id]));
}

function coverOf(m) {
  if (m.coverBlob) {
    if (!state.coverUrls.has(m.id)) state.coverUrls.set(m.id, URL.createObjectURL(m.coverBlob));
    return state.coverUrls.get(m.id);
  }
  return m.cover || (m.kind === 'video' ? FALLBACK_VIDEO : FALLBACK_AUDIO);
}

/** Transforme un média hors-ligne en piste jouable. */
const mediaToTrack = (m) => ({
  key: m.sourceKey || `local:${m.id}`,
  mediaId: m.id,
  title: m.title,
  artist: m.artist,
  album: m.album || '',
  cover: coverOf(m),
  kind: m.kind,
  origin: m.origin,
  src: m.src || '',
});

const isOffline = (t) => !!(t.mediaId || player.offlineIndex.has(t.key));

/* ---------- Import de fichiers locaux ---------- */
const fileInput = $('#file-input');
fileInput.addEventListener('change', async () => {
  const files = [...fileInput.files];
  fileInput.value = '';
  if (files.length) await importFiles(files);
});

function guessKind(file) {
  if (/\.(lrc|txt)$/i.test(file.name)) return null;
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return /\.(mp4|m4v|mov|webm|mkv)$/i.test(file.name) ? 'video' : /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(file.name) ? 'audio' : null;
}

/** Paroles synchronisées (format .lrc) ou texte simple : [{ t: secondes, text }] */
function parseLyrics(raw) {
  const lines = [];
  let timed = false;
  for (const line of String(raw || '').split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2}(?:[.:]\d{1,3})?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    if (stamps.length) {
      timed = true;
      for (const m of stamps) lines.push({ t: +m[1] * 60 + parseFloat(m[2].replace(':', '.')), text });
    } else if (text && !/^\[[a-z]+:/i.test(line)) lines.push({ t: null, text });
  }
  return { timed, lines: timed ? lines.filter((l) => l.t != null).sort((a, b) => a.t - b.t) : lines };
}
const baseName = (n) => n.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim().toLowerCase();

async function importFiles(files) {
  let ok = 0;
  // Fichiers de paroles (.lrc / .txt) déposés avec la musique : associés par nom de fichier
  const lyricFiles = new Map();
  for (const f of files) if (/\.(lrc|txt)$/i.test(f.name)) lyricFiles.set(baseName(f.name), f);
  let lyricsAdded = 0;
  for (const [key, f] of lyricFiles) {
    const m = state.media.find((x) => baseName(x.fileName || '') === key || `${x.artist} - ${x.title}`.toLowerCase() === key || x.title.toLowerCase() === key);
    if (m && !files.some((x) => !/\.(lrc|txt)$/i.test(x.name) && baseName(x.name) === key)) { m.lyrics = await f.text(); await db.put('media', m); lyricsAdded++; }
  }
  for (const file of files) {
    const kind = guessKind(file);
    if (!kind) continue;
    const base = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
    let artist = kind === 'video' ? 'Vidéo locale' : 'Artiste inconnu';
    let title = base;
    const parts = base.split(' - ');
    if (parts.length >= 2) { artist = parts.shift().trim(); title = parts.join(' - ').trim(); }
    const id = uid();
    try {
      await db.put('blobs', { id, blob: file });
      const lrc = lyricFiles.get(baseName(file.name));
      await db.put('media', { id, title, artist, kind, origin: 'local', size: file.size, addedAt: Date.now(), fileName: file.name, lyrics: lrc ? await lrc.text() : '' });
      if (lrc) lyricsAdded++;
      ok++;
    } catch (e) {
      console.error(e);
      toast(`Erreur d'import : ${file.name}`);
    }
  }
  await loadState();
  toast(ok || lyricsAdded ? [ok ? `${ok} fichier(s) ajouté(s)` : '', lyricsAdded ? `paroles ajoutées à ${lyricsAdded} titre(s)` : ''].filter(Boolean).join(' · ') : 'Aucun fichier audio/vidéo reconnu');
  if (current.name === 'library') render();
}

/* ---------- Téléchargement pour écoute hors-ligne ---------- */
async function downloadTrack(track) {
  if (isOffline(track)) { toast('Déjà disponible hors-ligne'); return; }
  if (state.downloading.has(track.key)) return;
  if (isMobile && (track.size || 0) > 700e6) { toast('Film trop volumineux pour être téléchargé sur le téléphone (regardez-le en streaming).', 4000); return; }
  state.downloading.add(track.key);
  toast(`Téléchargement : ${track.title}…`, 0);
  try {
    const res = await fetch(track.dlSrc || track.src);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let blob;
    const total = parseInt(res.headers.get('content-length') || '0', 10) || track.size || 0;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0, lastShown = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (Date.now() - lastShown > 400) {
          lastShown = Date.now();
          toast(`Téléchargement : ${track.title} — ${total ? Math.round((got / total) * 100) + ' %' : fmtSize(got)}`, 0);
        }
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || (track.kind === 'video' ? 'video/mp4' : 'audio/mpeg') });
    } else {
      blob = await res.blob();
    }
    let coverBlob = null;
    if (track.cover && /^https?:/.test(track.cover)) {
      try { const c = await fetch(track.cover); if (c.ok) coverBlob = await c.blob(); } catch (_) {}
    }
    const id = uid();
    await db.put('blobs', { id, blob });
    await db.put('media', {
      id, title: track.title, artist: track.artist, album: track.album || '', kind: track.kind, origin: track.origin || 'archive',
      sourceKey: track.key, src: track.src, cover: track.cover, coverBlob, size: blob.size, addedAt: Date.now(),
    });
    await loadState();
    toast(`« ${track.title} » est disponible hors ligne`);
    render(true);
  } catch (e) {
    console.error(e);
    toast(`Échec du téléchargement (${e.message})`);
  } finally {
    state.downloading.delete(track.key);
  }
}

async function deleteMedia(id) {
  const m = state.media.find((x) => x.id === id);
  if (!m || !(await confirmBox(`Supprimer « ${m.title} » de l'appareil ?`))) return;
  await db.del('blobs', id);
  await db.del('media', id);
  if (state.coverUrls.has(id)) { URL.revokeObjectURL(state.coverUrls.get(id)); state.coverUrls.delete(id); }
  await loadState();
  toast('Supprimé');
  render(true);
}

/* ---------- Favoris ---------- */
const isFav = (key) => state.favs.has(key);
async function toggleFav(type, key, data) {
  if (isFav(key)) {
    await db.del('favs', key);
    cloud.markDeleted('favs', key);
    state.favs.delete(key);
    toast('Retiré des favoris');
  } else {
    const clean = { ...data };
    if (clean.cover && clean.cover.startsWith('blob:')) delete clean.cover;
    const f = { key, type, data: clean, addedAt: Date.now(), updatedAt: Date.now() };
    await db.put('favs', f);
    cloud.touch();
    state.favs.set(key, f);
    toast('Ajouté aux favoris');
  }
  updateNowPlaying();
}

/* ---------- Playlists ---------- */
async function savePlaylist(p) {
  p.updatedAt = Date.now();
  await db.put('playlists', p);
  cloud.touch();
}
const storableTrack = (t) => {
  const c = { ...t };
  if (c.cover && c.cover.startsWith('blob:')) delete c.cover;
  return c;
};

async function addToPlaylist(track) {
  const list = state.playlists.map((p) => `<button class="pl-pick" data-pl="${p.id}">${esc(p.name)} <span class="muted small">(${p.tracks.length})</span></button>`).join('');
  const card = modal(`<h3>Ajouter à une playlist</h3>${list || '<p class="muted">Aucune playlist pour le moment.</p>'}
    <button class="pl-pick" id="pl-new">Nouvelle playlist…</button>
    <div class="modal-actions"><button class="btn ghost" id="pl-cancel">Fermer</button></div>`);
  $('#pl-cancel', card).onclick = closeModal;
  card.querySelectorAll('[data-pl]').forEach((b) => {
    b.onclick = async () => {
      const p = state.playlists.find((x) => x.id === b.dataset.pl);
      if (p.tracks.some((t) => t.key === track.key)) { closeModal(); toast('Déjà dans cette playlist'); return; }
      p.tracks.push(storableTrack(track));
      await savePlaylist(p);
      closeModal();
      toast(`Ajouté à « ${p.name} »`);
    };
  });
  $('#pl-new', card).onclick = async () => {
    const name = await ask('Nom de la playlist', 'Ma playlist');
    if (!name) return;
    const p = { id: uid(), name, tracks: [storableTrack(track)], createdAt: Date.now() };
    await savePlaylist(p);
    state.playlists.push(p);
    toast(`Playlist « ${name} » créée`);
  };
}

/** Restaure la pochette locale si la piste d'une playlist est hors-ligne. */
/** Piste reçue d'un autre appareil (salon, partie, lien) : on ne garde que des champs connus, aux bons types. */
function safeTrack(t) {
  if (!t || typeof t !== 'object') return null;
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  const http = (v) => (/^https?:\/\//i.test(str(v, 2000)) ? str(v, 2000) : '');
  const kind = ['youtube', 'audio', 'video'].includes(t.kind) ? t.kind : 'audio';
  const out = {
    key: str(t.key, 200), title: str(t.title) || '—', artist: str(t.artist), album: str(t.album), cover: http(t.cover), kind,
    origin: str(t.origin, 20), duration: Math.max(0, +t.duration || 0), plays: Math.max(0, +t.plays || 0), year: Math.max(0, Math.floor(+t.year || 0)),
    genre: str(t.genre, 60), mood: str(t.mood, 60), style: str(t.style, 60), live: t.live === true, link: http(t.link),
  };
  if (kind === 'youtube') { if (!/^[A-Za-z0-9_-]{6,20}$/.test(str(t.ytId, 30))) return null; out.ytId = t.ytId; }
  else { out.src = http(t.src); if (!out.src) return null; }
  if (t.ai === 'declared' || t.ai === 'probable') out.ai = t.ai;
  return out.key ? out : null;
}

function hydrate(t) {
  const id = t.mediaId || player.offlineIndex.get(t.key);
  if (id) {
    const m = state.media.find((x) => x.id === id);
    if (m) return { ...t, mediaId: m.id, cover: coverOf(m) };
  }
  return { ...t, cover: t.cover || (t.kind === 'video' ? FALLBACK_VIDEO : FALLBACK_AUDIO) };
}

/* =========================================================================
   Rendu des listes de pistes (utilisé partout)
   ========================================================================= */
let rowTracks = [];   // pistes affichées dans la vue courante

function trackRows(tracks, { removable = false, playlistId = null, numbered = false, ranked = false, hideable = false, rankStart = 0, meta = false } = {}) {
  const base = rowTracks.length;
  rowTracks.push(...tracks);
  if (!tracks.length) return '';
  return `<div class="list">${tracks.map((t, j) => {
    const i = base + j;
    const playing = player.current && player.current.key === t.key;
    const offline = isOffline(t);
    const canDl = !t.live && (t.origin === 'archive' || t.origin === 'podcast' || (t.origin === 'audius' && t.downloadable)) && !offline;
    const cover = t.cover || (t.kind === 'video' ? FALLBACK_VIDEO : FALLBACK_AUDIO);
    return `<div class="row ${playing ? 'playing' : ''}">${ranked ? `<span class="rank${rankStart + j < 3 ? ' top' : ''}">${rankStart + j + 1}</span>` : ''}
      <div class="rc${t.kind === 'youtube' ? ' wide' : ''}">${numbered ? `<span class="muted small">${j + 1}</span>` : `<img src="${esc(cover)}" loading="lazy" onerror="this.src='${t.kind === 'video' ? FALLBACK_VIDEO : FALLBACK_AUDIO}'">`}</div>
      <div class="ri" data-act="play" data-i="${i}">
        <div class="rt ellipsis">${esc(t.title)}${t.live ? '<span class="badge">EN DIRECT</span>' : ''}${t.kind === 'video' ? '<span class="badge">VIDÉO</span>' : ''}${offline ? '<span class="badge ok">HORS-LIGNE</span>' : ''}${t.quality === 'Sans perte' ? '<span class="badge">SANS PERTE</span>' : ''}${(() => { const cv = knownVotes(t.key); return cv && cv.up > cv.down ? `<span class="badge ai" title="Nombre de signalements « créé par IA » par les utilisateurs d'Enora">IA · ${cv.up}</span>` : ''; })()}${t.ai && !(knownVotes(t.key)?.up > knownVotes(t.key)?.down) ? `<span class="badge ai" title="${t.ai === 'declared' ? 'Titre déclaré comme créé avec une IA' : 'Mention d\'une IA dans le titre ou le nom de la chaîne'}">${t.ai === 'declared' ? 'IA' : 'IA ?'}</span>` : ''}</div>
        <div class="ra ellipsis">${esc(t.sub || t.artist || '')}${t.duration ? ' · ' + fmtTime(t.duration) : ''}${meta && +t.year ? ' · ' + (+t.year) : ''}${meta && t.plays ? ` · ${fmtCount(t.plays)} écoutes` : ''}</div>
      </div>
      <div class="acts">
        <button class="icon-btn ${isFav(t.key) ? 'on' : ''}" data-act="fav" data-i="${i}" title="Favori">${isFav(t.key) ? I.heartFill : I.heart}</button>
        ${canDl ? `<button class="icon-btn" data-act="dl" data-i="${i}" title="Télécharger pour écouter hors ligne">${I.download}</button>` : ''}
        ${t.live ? '' : `<button class="icon-btn info-btn" data-act="info" data-i="${i}" title="Infos du titre">${I.info}</button>`}
        <button class="icon-btn" data-act="queue" data-i="${i}" title="Lire ensuite">${I.queue}</button>
        ${t.live ? '' : `<button class="icon-btn" data-act="addpl" data-i="${i}" title="Ajouter à une playlist">${I.plus}</button>`}
        ${removable && t.mediaId ? `<button class="icon-btn" data-act="del" data-i="${i}" title="Supprimer">${I.trash}</button>` : ''}
        ${playlistId ? `<button class="icon-btn" data-act="plrm" data-i="${i}" data-pl="${playlistId}" title="Retirer de la playlist">${I.close}</button>` : ''}
        ${hideable ? `<button class="icon-btn hide-btn" data-act="hide" data-i="${i}" title="Retirer ce titre des résultats">${I.minus}</button>` : ''}
      </div>
    </div>`;
  }).join('')}</div>`;
}

/** Liste lue quand on clique sur une piste : les pistes du même bloc. */
function siblingList(i) {
  const el = view.querySelector(`[data-act="play"][data-i="${i}"]`);
  const list = el?.closest('.list');
  if (!list) return { tracks: [rowTracks[i]], start: 0 };
  const idx = [...list.querySelectorAll('[data-act="play"]')].map((n) => +n.dataset.i);
  return { tracks: idx.map((k) => rowTracks[k]), start: idx.indexOf(i) };
}

view.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const t = rowTracks[+el.dataset.i];
  switch (act) {
    case 'play': {
      if (roomGuest()) { roomAsk(guestCan('play') ? 'play' : guestCan('next') ? 'next' : 'add', t); break; }
      const { tracks, start } = siblingList(+el.dataset.i);
      if (ytDirect(tracks, start)) break;
      await player.playList(tracks, start);
      if (tracks[start].kind === 'video' || (tracks[start].kind === 'youtube' && !getAudioOnly())) openNowPlaying();
      break;
    }
    case 'fav': await toggleFav(t.live ? 'radio' : 'track', t.key, t); render(true); break;
    case 'dl': downloadTrack(t); break;
    case 'info': openTrackInfo(t); break;
    case 'queue':
      if (roomGuest()) { roomAsk(guestCan('next') ? 'next' : 'add', t); break; }
      player.addToQueue(t); toast('Sera lu ensuite'); roomPush(); break;
    case 'addpl': addToPlaylist(t); break;
    case 'del': deleteMedia(t.mediaId); break;
    case 'hide': {
      hideTrack(t);
      const undo = () => { unhideTrack(t.ytId || t.key); refreshMusicList(); };
      toastAction(`« ${t.title} » retiré des résultats`, 'Annuler', undo);
      refreshMusicList();
      break;
    }
    case 'plrm': {
      const p = state.playlists.find((x) => x.id === el.dataset.pl);
      p.tracks = p.tracks.filter((x) => x.key !== t.key);
      await savePlaylist(p);
      render(true);
      break;
    }
    default: break;
  }
});

/* =========================================================================
   Recherche globale (Ctrl+K / ⌘K) : bibliothèque, favoris, playlists, sites, historique
   ========================================================================= */
function openGlobalSearch() {
  const card = modal(`<div class="gs"><div class="gs-in">${I.search}<input id="gs-q" placeholder="Rechercher dans Enora…" autocomplete="off" /></div><div id="gs-res" class="gs-res"></div>
    <p class="muted small" style="margin:10px 2px 0">Entrée : chercher le titre en ligne dans Musique · Échap : fermer</p></div>`);
  card.classList.add('gs-card');
  const input = $('#gs-q', card);
  const res = $('#gs-res', card);
  let items = [];
  const run = () => {
    const q = fold(input.value.trim());
    if (!q) { res.innerHTML = ''; items = []; return; }
    const hit = (txt) => fold(txt).includes(q);
    const tracks = [
      ...state.media.map(mediaToTrack),
      ...[...state.favs.values()].filter((f) => f.type === 'track' || f.type === 'radio').map((f) => hydrate(f.data)),
      ...getHistory().map((x) => hydrate(x.track)),
    ];
    const seen = new Set();
    const t = tracks.filter((x) => hit(`${x.title} ${x.artist}`) && !seen.has(x.key) && seen.add(x.key)).slice(0, 8);
    const pls = state.playlists.filter((p) => hit(p.name)).slice(0, 4);
    const sites = [...builtInSites(), ...loadSites()].filter((x) => hit(`${x.name} ${x.url}`)).slice(0, 4);
    items = [...t.map((x) => ({ type: 'track', x })), ...pls.map((x) => ({ type: 'pl', x })), ...sites.map((x) => ({ type: 'site', x }))];
    res.innerHTML = items.length ? items.map((it, i) => {
      if (it.type === 'track') return `<button class="gs-item" data-g="${i}"><span class="gs-ic">${I.music}</span><span><b>${esc(it.x.title)}</b><small>${esc(it.x.artist || '')}</small></span></button>`;
      if (it.type === 'pl') return `<button class="gs-item" data-g="${i}"><span class="gs-ic">${I.list}</span><span><b>${esc(it.x.name)}</b><small>Playlist · ${it.x.tracks.length} titre(s)</small></span></button>`;
      return `<button class="gs-item" data-g="${i}"><span class="gs-ic">${I.globe}</span><span><b>${esc(it.x.name)}</b><small>Site · ${esc(hostOf(it.x.url))}</small></span></button>`;
    }).join('') : `<p class="muted" style="padding:10px 4px">Rien dans votre bibliothèque. Appuyez sur Entrée pour chercher « ${esc(input.value.trim())} » en ligne.</p>`;
  };
  const choose = (it) => {
    closeModal();
    if (it.type === 'track') { player.playTrack(it.x); if (it.x.kind === 'video' || (it.x.kind === 'youtube' && !getAudioOnly())) openNowPlaying(); }
    else if (it.type === 'pl') go('playlist', { id: it.x.id, tab: 'library' });
    else openSite(it.x.url);
  };
  input.oninput = run;
  input.onkeydown = (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Enter') {
      const q = input.value.trim();
      if (!q) return;
      closeModal();
      const m = cache.music || (cache.music = {});
      const y = m.yt || (m.yt = { mode: 'trend', region: 'FR', genre: '', term: '', items: null });
      const pq = parseQuery(q);
      Object.assign(y, { mode: 'search', term: pq.query || q, raw: q, exclude: pq.exclude, items: null, showAll: false });
      go('music');
    }
  };
  res.onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) choose(items[+b.dataset.g]); };
  setTimeout(() => input.focus(), 30);
}

/* =========================================================================
   Sauvegarde et restauration (fichier JSON)
   ========================================================================= */
async function exportBackup() {
  const data = {
    app: 'Enora', version: currentVersion(), date: new Date().toISOString(),
    favs: await db.all('favs'), playlists: await db.all('playlists'), sites: loadSites(),
    settings: getSettings(), audioOnly: getAudioOnly(), hidden: getHidden(), history: getHistory(),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `enora-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Sauvegarde enregistrée');
}
async function importBackup(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'Enora' && d.app !== 'Sonora') throw new Error('ce fichier n\'est pas une sauvegarde Enora');
    for (const f of d.favs || []) await db.put('favs', f);
    for (const p of d.playlists || []) await db.put('playlists', p);
    if (Array.isArray(d.sites)) {
      const mine = loadSites();
      const ids = new Set(mine.map((x) => x.id));
      saveSites([...mine, ...d.sites.filter((x) => !ids.has(x.id))]);
    }
    if (d.settings) { try { localStorage.setItem('sonora.settings', JSON.stringify({ ...getSettings(), ...d.settings })); } catch (_) {} markSettingsChanged(); }
    if (d.hidden) setHidden({ ...getHidden(), ...d.hidden });
    if (Array.isArray(d.history)) { try { localStorage.setItem(HISTORY_KEY, JSON.stringify([...d.history, ...getHistory()].sort((a, b) => b.t - a.t).slice(0, 300))); } catch (_) {} }
    await loadState();
    cloud.touch();
    toast(`Sauvegarde restaurée : ${(d.favs || []).length} favori(s), ${(d.playlists || []).length} playlist(s)`);
    render(true);
  } catch (e) { toast('Restauration impossible : ' + e.message, 5000); }
}

/* =========================================================================
   Historique d'écoute et statistiques
   ========================================================================= */
const HISTORY_KEY = 'sonora.history';
function getHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (_) { return []; } }
function addToHistory(t) {
  if (!t) return;
  const h = getHistory().filter((x) => !(x.track.key === t.key && Date.now() - x.t < 60000));
  const track = { ...t };
  if (track.cover && track.cover.startsWith('blob:')) delete track.cover;
  h.unshift({ track, t: Date.now() });
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 300))); } catch (_) {}
  recordListen(t, t.style || '');
}
function historyStats() {
  const h = getHistory();
  const byArtist = new Map();
  for (const x of h) { const a = x.track.artist || 'Inconnu'; byArtist.set(a, (byArtist.get(a) || 0) + 1); }
  const top = [...byArtist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const weekAgo = Date.now() - 7 * 86400000;
  return { total: h.length, week: h.filter((x) => x.t > weekAgo).length, top };
}
// Un titre compte comme écouté après 15 secondes de lecture
let listenTimer = null;

/* =========================================================================
   Titres retirés des résultats (bouton « − ») et recherche « -mot »
   ========================================================================= */
const HIDDEN_KEY = 'sonora.hidden';
function getHidden() { try { return JSON.parse(localStorage.getItem(HIDDEN_KEY)) || {}; } catch (_) { return {}; } }
function setHidden(h) { try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(h)); } catch (_) {} markSettingsChanged(); cloud.touch(); }
function hideTrack(t) { const h = getHidden(); h[t.ytId || t.key] = { title: t.title, artist: t.artist || '', t: Date.now() }; setHidden(h); }
function unhideTrack(id) { const h = getHidden(); delete h[id]; setHidden(h); }

/** Sépare « afro -live -remix » en { query: 'afro', exclude: ['live', 'remix'] } */
function parseQuery(raw) {
  const words = String(raw || '').trim().split(/\s+/).filter(Boolean);
  const exclude = words.filter((w) => w.length > 1 && w.startsWith('-')).map((w) => w.slice(1).toLowerCase());
  const query = words.filter((w) => !(w.length > 1 && w.startsWith('-'))).join(' ');
  return { query, exclude };
}
const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Applique les titres retirés et les mots exclus à une liste de résultats. */
function filterResults(items, exclude = []) {
  const h = getHidden();
  const ex = exclude.map(fold);
  return items.filter((t) => !h[t.ytId || t.key] && !ex.some((w) => fold(`${t.title} ${t.artist}`).includes(w)));
}

let refreshMusicList = () => {};

/** Message avec un bouton (ex. « Annuler »). */
function toastAction(msg, label, fn, ms = 5000) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span> <button class="toast-btn" id="toast-act">${esc(label)}</button>`;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  $('#toast-act').onclick = () => { t.classList.add('hidden'); fn(); };
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

/* =========================================================================
   Navigation
   ========================================================================= */
let current = { name: 'library', params: {} };
const cache = { music: null, films: null, radio: null, pod: null, feeds: null };

function go(name, params = {}) {
  if (name === 'about') { settingsTab = 'about'; name = 'settings'; } // Infos fait partie des Réglages
  if (game && name !== 'game') { if (game.mode === 'guest' || (game.mode === 'host' && game.phase !== 'end')) { if (!window.confirm(tr('Quitter la partie en cours ?'))) return; } abortGame(); } // quitter l'onglet arrête la partie
  current = { name, params };
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === (params.tab || name)));
  render();
}

document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
// Le logo et le nom « Enora » ramènent à la Bibliothèque
$('.brand').addEventListener('click', () => { libTab = 'offline'; go('library'); });

let renderSeq = 0;
const stale = (seq) => seq !== renderSeq;

/* Films (sites ouverts dans l'application) et musique ne jouent jamais en même temps :
   quand la musique démarre, les sites sont mis en pause et rendus muets ; ils retrouvent le son quand on y revient. */
let musicWasPlaying = false;
function quietWebviews() {
  document.querySelectorAll('webview').forEach((wv) => {
    try {
      wv.setAudioMuted(true);
      wv.executeJavaScript("document.querySelectorAll('video,audio').forEach(function(m){try{m.pause()}catch(e){}})").catch(() => {});
    } catch (_) {}
  });
}
function unquietWebview(container) {
  const wv = $(container)?.querySelector('webview');
  if (!wv) return;
  try { if (wv.isAudioMuted()) wv.setAudioMuted(false); if (wv.isCurrentlyAudible() && player.playing) player.el.pause(); } catch (_) {}
}
player.addEventListener('state', () => {
  if (player.playing && !musicWasPlaying) quietWebviews();
  musicWasPlaying = player.playing;
});

async function render(keepScroll = false) {
  const seq = ++renderSeq;
  const scroll = view.scrollTop;
  rowTracks = [];
  const isYt = current.name === 'youtube' && platform === 'electron';
  const isWebPanel = current.name === 'web' && platform === 'electron' && !!webOpen;
  $('#yt-container').classList.toggle('hidden', !isYt);
  $('#web-container').classList.toggle('hidden', !isWebPanel);
  view.classList.toggle('hidden', isYt || isWebPanel);
  if (isYt) unquietWebview('#yt-container');
  if (isWebPanel) unquietWebview('#web-container');
  const views = { library: viewLibrary, music: viewMusic, album: viewAlbum, films: viewFilms, film: viewFilm, radio: viewRadio, youtube: viewYouTube, playlist: viewPlaylist, podcast: viewPodcast, game: viewGame, web: viewWeb, settings: viewSettings, about: viewAbout };
  await views[current.name](current.params, seq);
  if (stale(seq)) return;
  if (keepScroll) view.scrollTop = scroll; else view.scrollTop = 0;
}

/* =========================================================================
   Vue : Bibliothèque (hors-ligne, favoris, playlists)
   ========================================================================= */
let libTab = 'offline';
let libFilter = 'all';

async function viewLibrary() {
  const seg = `<div class="seg">
    <button data-lib="offline" class="${libTab === 'offline' ? 'active' : ''}">Hors-ligne</button>
    <button data-lib="favs" class="${libTab === 'favs' ? 'active' : ''}">Favoris</button>
    <button data-lib="playlists" class="${libTab === 'playlists' ? 'active' : ''}">Playlists</button>
    <button data-lib="history" class="${libTab === 'history' ? 'active' : ''}">Historique</button></div>`;
  let body = '';

  if (libTab === 'offline') {
    const items = state.media.filter((m) => libFilter === 'all' || m.kind === libFilter);
    const total = state.media.reduce((s, m) => s + (m.size || 0), 0);
    body = `
      <div class="drop" id="drop">
        <div class="drop-ic">${I.upload}</div>
        <div style="margin:6px 0 12px">Importez votre musique et vos vidéos pour les écouter <b>sans internet</b>.</div>
        <button class="btn" id="import-btn">Importer des fichiers</button>
        <div class="small" style="margin-top:10px">${platform === 'electron' ? 'Vous pouvez aussi glisser-déposer des fichiers ici.' : 'MP3, M4A, WAV, FLAC, MP4, MOV…'}</div>
      </div>
      <div class="chips">
        ${[['all', 'Tout'], ['audio', 'Musique'], ['video', 'Vidéos']].map(([k, l]) => `<button class="chip ${libFilter === k ? 'active' : ''}" data-filter="${k}">${l}</button>`).join('')}
      </div>
      ${items.length ? `<p class="muted small">${items.length} élément(s) · ${fmtSize(total)} utilisés</p>${trackRows(items.map(mediaToTrack), { removable: true })}`
        : '<div class="empty"><div class="big">${I.note}</div>Rien ici pour l\'instant.<br>Importez des fichiers ou téléchargez des titres depuis l\'onglet Films &amp; TV.</div>'}`;
  } else if (libTab === 'history') {
    const h = getHistory();
    const st = historyStats();
    // Récemment écoutés : un seul exemplaire par titre
    const seen = new Set();
    const recent = h.filter((x) => !seen.has(x.track.key) && seen.add(x.track.key)).slice(0, 50).map((x) => hydrate(x.track));
    const recapBtns = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 6px"><button class="btn" id="open-recap">${ic('chart', 'Ma rétrospective')}</button><button class="btn ghost" id="open-cloud">${ic('cloud', 'Mon nuage musical')}</button></div>`;
    body = !h.length ? `${Object.keys(statsData()).length ? recapBtns : ''}<div class="empty"><div class="big">${I.clock}</div>Aucune écoute pour l'instant.<br>Les titres écoutés plus de 15 secondes apparaîtront ici.</div>` : `
      <div class="stats">
        <div class="stat"><b>${st.week}</b><span>écoutes cette semaine</span></div>
        <div class="stat"><b>${st.total}</b><span>écoutes au total</span></div>
        <div class="stat wide"><span>Artistes les plus écoutés</span><b class="small-b">${st.top.map(([a, n]) => `${esc(a)} <i>${n}</i>`).join(' · ')}</b></div>
      </div>
      ${recapBtns}
      <div class="h2row"><h2>Récemment écoutés</h2><button class="btn ghost" id="hist-clear">Effacer l'historique</button></div>
      ${trackRows(recent)}`;
  } else if (libTab === 'favs') {
    const favs = [...state.favs.values()].sort((a, b) => b.addedAt - a.addedAt);
    const tracks = favs.filter((f) => f.type === 'track' || f.type === 'radio').map((f) => hydrate(f.data));
    const albums = favs.filter((f) => f.type === 'album');
    const films = favs.filter((f) => f.type === 'film');
    body = !favs.length ? `<div class="empty"><div class="big">${I.heart}</div>Aucun favori.<br>Touchez le cœur à côté d'un titre, d'une radio, d'un album ou d'un film.</div>` : `
      ${tracks.length ? `<h2>Titres et radios</h2>${trackRows(tracks)}` : ''}
      ${albums.length ? `<h2>Albums</h2><div class="grid">${albums.map((f) => card(f.data, 'album')).join('')}</div>` : ''}
      ${films.length ? `<h2>Films</h2><div class="grid">${films.map((f) => card(f.data, 'film')).join('')}</div>` : ''}`;
  } else {
    body = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn" id="new-pl">Nouvelle playlist</button><button class="btn ghost" id="imp-pl">${ic('download', 'Importer')}</button></div>
      ${state.playlists.length ? `<div class="list">${state.playlists.map((p) => `
        <div class="row"><div class="rc">${I.music}</div>
          <div class="ri" data-open-pl="${p.id}"><div class="rt">${esc(p.name)}</div><div class="ra">${p.tracks.length} titre(s)</div></div>
          <div class="acts"><button class="icon-btn" data-play-pl="${p.id}" title="Lire">${I.play}</button><button class="icon-btn" data-del-pl="${p.id}" title="Supprimer">${I.trash}</button></div>
        </div>`).join('')}</div>` : `<div class="empty"><div class="big">${I.music}</div>Créez votre première playlist.</div>`}`;
  }

  view.innerHTML = `<div class="h1row"><h1>Bibliothèque</h1><span style="display:flex;gap:4px"><button class="icon-btn" id="open-search" title="Rechercher (Ctrl+K)">${I.search}</button></span></div><p class="sub">Votre musique, vos vidéos, vos favoris — toujours sans publicité.</p>${seg}${body}`;

  view.querySelectorAll('[data-lib]').forEach((b) => (b.onclick = () => { libTab = b.dataset.lib; render(); }));
  const hc = $('#hist-clear');
  if (hc) hc.onclick = async () => { if (await confirmBox('Effacer tout l\'historique d\'écoute ?', 'Effacer')) { try { localStorage.removeItem(HISTORY_KEY); } catch (_) {} render(true); } };
  $('#open-search').onclick = openGlobalSearch;
  const rc = $('#open-recap'); if (rc) rc.onclick = () => openRecap();
  const oc = $('#open-cloud'); if (oc) oc.onclick = () => openRecap('month', 'cloud');
  const ip = $('#imp-pl'); if (ip) ip.onclick = () => openImportModal();
  view.querySelectorAll('[data-filter]').forEach((b) => (b.onclick = () => { libFilter = b.dataset.filter; render(true); }));
  bindCards();
  const imp = $('#import-btn', view);
  if (imp) imp.onclick = () => fileInput.click();
  const drop = $('#drop', view);
  if (drop) {
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); };
  }
  const np = $('#new-pl', view);
  if (np) np.onclick = async () => {
    const name = await ask('Nom de la playlist', 'Ma playlist');
    if (!name) return;
    const p = { id: uid(), name, tracks: [], createdAt: Date.now() };
    await savePlaylist(p);
    state.playlists.push(p);
    render(true);
  };
  view.querySelectorAll('[data-open-pl]').forEach((b) => (b.onclick = () => go('playlist', { id: b.dataset.openPl, tab: 'library' })));
  view.querySelectorAll('[data-play-pl]').forEach((b) => (b.onclick = () => {
    const p = state.playlists.find((x) => x.id === b.dataset.playPl);
    if (p.tracks.length) player.playList(p.tracks.map(hydrate)); else toast('Playlist vide');
  }));
  view.querySelectorAll('[data-del-pl]').forEach((b) => (b.onclick = async () => {
    const p = state.playlists.find((x) => x.id === b.dataset.delPl);
    if (!(await confirmBox(`Supprimer la playlist « ${p.name} » ?`))) return;
    await db.del('playlists', p.id);
    cloud.markDeleted('playlists', p.id);
    state.playlists = state.playlists.filter((x) => x.id !== p.id);
    render(true);
  }));
}

async function viewPlaylist({ id }) {
  const p = state.playlists.find((x) => x.id === id);
  if (!p) { libTab = 'playlists'; return go('library'); }
  const tracks = p.tracks.map(hydrate);
  view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Playlists</span></button>
    <div class="detail"><div class="dc" style="display:grid;place-items:center;background:var(--bg3);color:var(--accent)">${I.note}</div>
      <div class="di"><div class="muted small">PLAYLIST</div><h1>${esc(p.name)}</h1><div class="muted">${tracks.length} titre(s)</div>
        <div class="actions"><button class="btn" id="pl-play" ${tracks.length ? '' : 'disabled'}>${ic('play', 'Tout lire')}</button>
        <button class="btn ghost" id="pl-shuffle" ${tracks.length ? '' : 'disabled'}>Aléatoire</button>
        <button class="btn ghost" id="pl-rename">Renommer</button>
        <button class="btn ghost" id="pl-share" ${tracks.length ? '' : 'disabled'}>${ic('share', 'Partager')}</button></div></div></div>
    ${tracks.length ? trackRows(tracks, { playlistId: p.id }) : '<div class="empty">Ajoutez des titres avec le bouton « Ajouter à une playlist ».</div>'}`;
  $('#back').onclick = () => { libTab = 'playlists'; go('library'); };
  $('#pl-play').onclick = () => player.playList(tracks);
  $('#pl-shuffle').onclick = () => { player.shuffle = true; player.playList(tracks, Math.floor(Math.random() * tracks.length)); };
  $('#pl-share').onclick = () => sharePlaylist(p);
  $('#pl-rename').onclick = async () => {
    const name = await ask('Renommer la playlist', '', p.name);
    if (!name) return;
    p.name = name;
    await savePlaylist(p);
    render(true);
  };
}

/* =========================================================================
   Jeu : blind test — seul, ou en soirée (l'hôte diffuse le son, les joueurs répondent sur leur téléphone)
   ========================================================================= */
const GAME_BEST = 'sonora.game.best';
const GAME_CFG = 'sonora.game.cfg';
const GAME_DEFAULT = { rounds: 10, time: 15, options: 4, guess: 'title', teams: 0, sound: 'host', mode: 'points' };
const HOST_ID = 'host';
const TEAMS = [['Rouge', '#ff453a'], ['Bleu', '#0a84ff'], ['Vert', '#30d158'], ['Jaune', '#ffd60a']];
let game = null;          // partie en cours
let gamePool = 'trend';   // catégorie choisie
let partyPrefill = '';    // code reçu par lien / QR code
const gameCfg = () => { try { return { ...GAME_DEFAULT, ...(JSON.parse(localStorage.getItem(GAME_CFG)) || {}) }; } catch (_) { return { ...GAME_DEFAULT }; } };
const setGameCfg = (k, v) => { const c = gameCfg(); c[k] = v; try { localStorage.setItem(GAME_CFG, JSON.stringify(c)); } catch (_) {} };
const guestSound = () => game?.mode === 'guest' && game.st?.cfg?.sound === 'all';
// « Partie en cours » : pas d'historique, pas de paroles, pas de radio automatique pendant les extraits
const gameActive = () => !!game && (game.mode === 'guest' ? guestSound() && game.st.phase !== 'end' && game.st.phase !== 'lobby' : ['load', 'play', 'reveal'].includes(game.phase));
const gameBest = () => { try { return JSON.parse(localStorage.getItem(GAME_BEST)) || {}; } catch (_) { return {}; } };
const shuffled = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const gamePools = () => [['trend', 'Tendances'], ['lib', 'Ma bibliothèque'], ...MUSIC_CATEGORIES.map(([c]) => [`cat:${c}`, c]), ...THEMES.era[1].map(([n]) => [`era:${n}`, n])];
const poolName = (id) => (gamePools().find((p) => p[0] === id) || gamePools()[0])[1];
const multOf = (streak) => (streak >= 5 ? 3 : streak >= 3 ? 2 : 1);
const pointsFor = (leftRatio, streak) => (100 + Math.round(Math.max(0, Math.min(1, leftRatio)) * 100)) * multOf(streak);

async function loadGamePool(id) {
  let list;
  if (id === 'lib') {
    const favs = [...state.favs.values()].filter((f) => f.type === 'track').map((f) => f.data);
    const pls = state.playlists.flatMap((p) => p.tracks);
    const local = state.media.filter((m) => m.kind === 'audio').map(mediaToTrack);
    list = [...favs, ...pls, ...local].map(hydrate);
  } else if (id.startsWith('cat:')) list = await ytCategory(id.slice(4), subsOf(id.slice(4)));
  else if (id.startsWith('era:')) { const th = themeOf('era', id.slice(4)); list = await ytTheme(`era.${th[0]}`, th[1]); }
  else list = await ytTrending('WW');
  const seen = new Set();
  return list.filter((t) => t && !t.live && t.kind !== 'video' && t.origin !== 'podcast' && isSingle(t) && (t.duration || 200) >= 45
    && !seen.has(fold(t.title)) && seen.add(fold(t.title)));
}

function stopGameAudio() {
  clearInterval(game?.tick); clearTimeout(game?.wait); clearTimeout(game?.nextT); clearInterval(game?.poll); clearInterval(game?.clipTick);
  player.stop();
}
function abortGame() {
  if (!game) return;
  const g = game;
  const playing = gameActive(); // une partie finie (ou en salle d'attente) ne coupe pas la musique lancée depuis
  clearInterval(g.tick); clearTimeout(g.wait); clearTimeout(g.nextT); clearInterval(g.poll); clearInterval(g.clipTick);
  if (playing) player.stop();
  if (g.mode === 'host' && g.code) hostClose(g.code);
  if (g.mode === 'guest' && g.code && g.me && !g.gone) playerLeave(g.code, g.me.id);
  game = null;
  document.body.classList.remove('game-on');
}

/** Prépare les manches : titres, nombre de manches, réponses proposées. */
async function prepareGame() {
  const cfg = game.cfg;
  const pool = shuffled(await loadGamePool(game.pool));
  if (!game) return false;
  if (pool.length < cfg.options) throw new Error(game.pool === 'lib' ? `Il faut au moins ${cfg.options} titres dans vos favoris, playlists ou fichiers pour jouer avec votre bibliothèque.` : 'Pas assez de titres pour cette catégorie. Essayez-en une autre.');
  game.tracks = pool;
  game.rounds = Math.min(cfg.rounds, pool.length);
  game.cursor = 0;
  return true;
}
/** Tire le titre de la manche et les fausses réponses (titres ou artistes différents). */
function drawRound() {
  const g = game;
  const answer = g.tracks[g.cursor++];
  const byArtist = g.cfg.guess === 'artist';
  const label = (t) => fold(byArtist ? t.artist : t.title);
  const seen = new Set([label(answer)]);
  const others = shuffled(g.tracks.filter((t) => t.key !== answer.key)).filter((t) => !seen.has(label(t)) && seen.add(label(t))).slice(0, g.cfg.options - 1);
  g.answer = answer;
  g.options = shuffled([answer, ...others]);
  g.picked = null;
  g.phase = 'load';
}
/** Lance l'extrait ; appelle onStart quand le son démarre, onFail si le titre est indisponible. */
function playClip(answer, onStart, onTick, onFail) {
  player.shuffle = false; player.repeat = 'off';
  // L'extrait démarre directement vers le tiers du titre (avant : début du titre puis saut, donc deux chargements)
  const known = answer.duration || 0;
  const target = known > 90 ? Math.floor(known * 0.35) : 0;
  player.startAt = target;
  player.playList([answer], 0).catch(() => {});
  const t0 = Date.now();
  let seeked = !!target;
  clearInterval(game.tick);
  game.tick = setInterval(() => {
    if (!game || game.answer !== answer) return;
    const el = player.el;
    if (game.phase === 'load') {
      // 15 s : une publicité YouTube peut passer avant l'extrait (une vraie erreur, elle, passe tout de suite au suivant)
      if (game.failed || Date.now() - t0 > 15000) { game.failed = false; clearInterval(game.tick); onFail(); return; }
      if (player.current?.key === answer.key && !el.paused && el.currentTime > 0.2) {
        const dur = answer.duration || (isFinite(el.duration) ? el.duration : 0);
        game.clipStart = target;
        if (target && el.currentTime < target - 3) { try { el.currentTime = target; } catch (_) {} } // lecteur qui ignore le départ demandé
        if (!seeked && dur > 90) { seeked = true; game.clipStart = Math.floor(dur * 0.35); try { el.currentTime = game.clipStart; } catch (_) {} }
        game.phase = 'play'; game.t0 = Date.now(); game.skips = 0;
        onStart();
      }
      return;
    }
    if (game.phase === 'play') {
      const left = game.cfg.time - (Date.now() - game.t0) / 1000;
      const n = $('#g-count'); if (n) n.textContent = Math.max(0, Math.ceil(left));
      onTick(left);
    }
  }, 200);
}
function clipFailed(next) {
  if (++game.skips > 4) { const m = (game.pool === 'lib' ? 'Les extraits de votre bibliothèque ne démarrent pas. Vérifiez que les titres sont toujours disponibles.' : 'Les extraits ne démarrent pas. Vérifiez votre connexion internet, puis relancez la partie.'); abortGame(); renderGame(m); return; }
  next();
}

/* ---------- Partie seul ---------- */
async function startGame() {
  game = { mode: 'solo', phase: 'load', pool: gamePool, cfg: gameCfg(), i: 0, score: 0, streak: 0, bestStreak: 0, good: 0, played: [], skips: 0 };
  document.body.classList.add('game-on');
  closeNowPlaying();
  renderGame();
  try { if (await prepareGame()) nextRound(); }
  catch (e) { const msg = e.message || String(e); abortGame(); renderGame(msg); }
}
function nextRound() {
  if (!game) return;
  if (game.i >= game.rounds || game.cursor >= game.tracks.length) return endGame();
  drawRound();
  renderGame();
  playClip(game.answer, renderGame, (left) => { if (left <= 0) answerGame(null); }, () => clipFailed(nextRound));
}
function answerGame(key) {
  if (!game || game.phase !== 'play' || game.mode !== 'solo') return;
  clearInterval(game.tick);
  const left = Math.max(0, game.cfg.time - (Date.now() - game.t0) / 1000);
  const ok = key === game.answer.key;
  let gained = 0;
  if (ok) {
    game.streak++; game.good++;
    gained = pointsFor(left / game.cfg.time, game.streak);
    game.score += gained;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
  } else game.streak = 0;
  game.picked = key; game.gained = gained; game.ok = ok;
  game.played.push(game.answer);
  game.phase = 'reveal';
  game.i++;
  renderGame();
  game.nextT = setTimeout(nextRound, 2200);
}
function endGame() {
  const g = game;
  stopGameAudio();
  g.phase = 'end';
  document.body.classList.remove('game-on');
  const best = gameBest();
  g.record = g.score > (best[g.pool] || 0);
  if (g.record) { best[g.pool] = g.score; try { localStorage.setItem(GAME_BEST, JSON.stringify(best)); } catch (_) {} }
  renderGame();
}
function gameRank(g) {
  const r = g.rounds ? g.good / g.rounds : 0;
  return r >= 0.9 ? 'Oreille absolue' : r >= 0.7 ? 'Mélomane confirmé' : r >= 0.5 ? 'Bonne oreille' : r >= 0.3 ? 'En rodage' : 'Touriste du son';
}

/* ---------- Mode soirée : hôte ---------- */
const partyLink = (code) => `${webAppUrl()}#party=${code}`;
const optLabels = (g) => g.options.map((o) => (g.cfg.guess === 'artist' ? { t: o.artist || '—', a: '' } : { t: o.title, a: o.artist || '' }));
function hostState(extra = {}) {
  const g = game;
  return { v: 1, gno: g.gno, host: getProfileName() || 'Hôte', cfg: g.cfg, pool: poolName(g.pool), phase: g.phase === 'load' ? 'wait' : g.phase, i: g.i, rounds: g.rounds || g.cfg.rounds, n: ++g.seq, board: partyBoard(), ...extra };
}
function partyBoard() {
  return Object.values(game.players).map((p) => ({ id: p.id, name: p.name, team: p.team || 0, score: p.score || 0, last: p.last || 0, ok: !!p.ok, late: !!p.late })).sort((a, b) => b.score - a.score);
}
async function refreshPlayers() {
  const list = await hostPlayers(game.code);
  const teams = game.cfg.teams || 0;
  for (const p of list) {
    if (p.id === HOST_ID) continue; // l'organisateur ne passe jamais par le réseau
    const cur = game.players[p.id] || (game.players[p.id] = { id: p.id, score: 0, streak: 0 });
    cur.name = cleanName(p.name) || 'Joueur';
    cur.team = teams ? Math.min(teams, Math.max(1, Math.floor(+p.team) || 1)) : 0;
    // Une réponse ne compte que pour la partie en cours (pas celle d'une partie précédente), avec un temps plausible
    const valid = p.g === game.gno && Number.isInteger(p.i) && Number.isInteger(p.pick);
    cur.i = valid ? p.i : -1; cur.pick = valid ? p.pick : null;
    cur.ms = Math.min(game.cfg.time * 1000, Math.max(300, +p.ms || 0));
  }
  // Un joueur qui a quitté la partie disparaît de la salle d'attente (l'hôte, lui, reste)
  if (game.phase === 'lobby') { const ids = new Set(list.map((p) => p.id)); for (const id of Object.keys(game.players)) if (id !== HOST_ID && !ids.has(id)) delete game.players[id]; }
  return list;
}
/** Salle d'attente de l'hôte : arrivées, départs et équipes, à chaque retour dans la salle. */
function startLobbyPoll() {
  const g = game;
  clearInterval(g.poll);
  g.poll = setInterval(async () => {
    if (game !== g) { clearInterval(g.poll); return; }
    if (g.phase !== 'lobby') return;
    try {
      const sig = () => Object.values(g.players).map((p) => `${p.id}:${p.name}:${p.team}`).join('|');
      const before = sig();
      await refreshPlayers();
      if (game === g && sig() !== before) { hostWrite(g.code, hostState()).catch(() => {}); renderGame(); }
    } catch (_) {}
  }, 2000);
}
async function startParty() {
  const cfg = gameCfg();
  game = { mode: 'host', phase: 'lobby', pool: gamePool, cfg, code: newCode(), players: {}, seq: 0, i: 0, played: [], skips: 0, gno: 1 };
  // L'organisateur joue aussi : il répond sur cet appareil
  game.players[HOST_ID] = { id: HOST_ID, name: getProfileName() || ensureProfileName(), team: cfg.teams ? 1 : 0, score: 0, streak: 0 };
  renderGame();
  try {
    await hostWrite(game.code, hostState());
    startLobbyPoll();
  } catch (e) {
    const msg = e.code === 'PERMISSION_DENIED' || e.status === 403 ? 'Le mode soirée a besoin de la règle Firestore des salons (voir le README, « Compte et synchronisation »).' : (e.message || String(e));
    game = null; renderGame(msg);
  }
}
async function launchParty() {
  if (!game || game.mode !== 'host') return;
  clearInterval(game.poll);
  game.phase = 'load';
  for (const p of Object.values(game.players)) { p.score = 0; p.streak = 0; p.last = 0; p.i = -1; p.pick = null; }
  game.i = 0; game.played = []; game.skips = 0; game.options = null;
  document.body.classList.add('game-on');
  closeNowPlaying();
  renderGame();
  try { if (await prepareGame()) hostRound(); }
  catch (e) { const msg = e.message || String(e); if (game) { game.phase = 'lobby'; document.body.classList.remove('game-on'); player.stop(); startLobbyPoll(); hostWrite(game.code, hostState()).catch(() => {}); } renderGame(msg); }
}
function hostRound() {
  if (!game) return;
  if (game.i >= game.rounds || game.cursor >= game.tracks.length) return hostEnd();
  drawRound();
  game.answers = 0; game.winner = '';
  renderGame();
  let lastPoll = 0;
  playClip(game.answer, () => {
    // Jeu à distance : chaque téléphone joue l'extrait lui-même
    const clip = game.cfg.sound === 'all' ? { t: clipTrack(game.answer), start: game.clipStart || 0 } : null;
    hostWrite(game.code, hostState({ opts: optLabels(game), ...(clip ? { clip } : {}) })).catch(() => {});
    renderGame();
  }, async (left) => {
    if (Date.now() - lastPoll < (game.cfg.mode === 'first' ? 800 : 1200) || game.polling) return;
    const g = game;
    lastPoll = Date.now(); g.polling = true;
    try {
      await refreshPlayers();
      if (game === g) checkRoundEnd(left);
    } catch (_) { if (game === g && left <= -4 && g.phase === 'play') hostReveal(); } finally { g.polling = false; }
  }, () => clipFailed(hostRound));
}
/** L'organisateur répond sur son propre écran. */
function hostPick(key) {
  const g = game;
  const me = g?.players[HOST_ID];
  if (!g || g.mode !== 'host' || g.phase !== 'play' || !me || me.i === g.i) return;
  me.i = g.i; me.pick = g.options.findIndex((o) => o.key === key); me.ms = Date.now() - g.t0;
  g.picked = key;
  checkRoundEnd();
  if (game === g && g.phase === 'play') renderGame();
}
/** Fin de manche : tout le monde a répondu, ou (mode « premier qui trouve ») quelqu'un a la bonne réponse. */
function checkRoundEnd(left = 1) {
  const g = game;
  if (!g || g.phase !== 'play') return;
  const all = Object.values(g.players);
  const answered = all.filter((p) => p.i === g.i && p.pick != null);
  g.answers = answered.length;
  const el = $('#g-answers'); if (el) el.textContent = `${g.answers}/${all.length}`;
  const right = g.options.indexOf(g.answer);
  const found = g.cfg.mode === 'first' && answered.some((p) => p.pick === right);
  if (found || (all.length && answered.length === all.length) || left <= -1.5) hostReveal();
}
function hostReveal() {
  const g = game;
  clearInterval(g.tick);
  const right = g.options.indexOf(g.answer);
  const first = g.cfg.mode === 'first';
  // Mode « premier qui trouve » : seul le plus rapide parmi les bonnes réponses marque
  const winner = first ? Object.values(g.players).filter((p) => p.i === g.i && p.pick === right).sort((a, b) => (a.ms || 0) - (b.ms || 0))[0] : null;
  for (const p of Object.values(g.players)) {
    const good = p.i === g.i && p.pick === right;
    const ok = first ? p === winner : good;
    if (ok) { p.streak = (p.streak || 0) + 1; p.last = first ? 100 * multOf(p.streak) : pointsFor(1 - (p.ms || 0) / (g.cfg.time * 1000), p.streak); p.score = (p.score || 0) + p.last; }
    else { p.streak = 0; p.last = 0; }
    p.ok = ok; p.late = first && good && !ok;
  }
  g.winner = winner ? winner.name : '';
  g.played.push(g.answer);
  g.phase = 'reveal';
  hostWrite(g.code, hostState({ opts: optLabels(g), answer: right, winner: g.winner, reveal: { title: g.answer.title, artist: g.answer.artist || '', cover: /^https?:/.test(g.answer.cover || '') ? g.answer.cover : '' } })).catch(() => {});
  g.i++;
  renderGame();
  g.nextT = setTimeout(hostRound, 6000);
}
function hostEnd() {
  const g = game;
  stopGameAudio();
  g.phase = 'end';
  document.body.classList.remove('game-on');
  hostWrite(g.code, hostState()).catch(() => {});
  renderGame();
}

/** Extrait envoyé aux joueurs à distance : de quoi le lire, sans le titre ni l'artiste. */
function clipTrack(t) {
  if (t.kind === 'youtube') return { key: t.key, ytId: t.ytId, kind: 'youtube', origin: 'youtube', duration: t.duration || 0, title: '…', artist: '' };
  if (/^https?:/.test(t.src || '')) return { key: t.key, src: t.src, kind: 'audio', origin: t.origin || '', duration: t.duration || 0, title: '…', artist: '' };
  return null; // fichier de l'appareil de l'hôte : impossible à lire ailleurs
}
/** Joueur à distance : lit l'extrait sur son propre appareil. */
function guestPlayClip(clip) {
  const g = game;
  clearInterval(g.clipTick);
  g.needTap = false; g.noClip = !clip?.t;
  if (!clip?.t) { g.t0 = Date.now(); return; }
  const track = hydrate(clip.t);
  player.shuffle = false; player.repeat = 'off';
  player.startAt = clip.start > 1 ? Math.floor(clip.start) : 0; // départ directement au bon moment
  player.playList([track], 0).catch(() => {});
  const t0 = Date.now();
  let started = false;
  g.t0 = Date.now() + 4000; // le chrono du joueur démarre quand le son démarre (4 s au plus tard)
  g.clipTick = setInterval(() => {
    if (!game || game !== g || g.st.phase === 'end') { clearInterval(g.clipTick); return; }
    const el = player.el;
    if (!started && player.current?.key === track.key && !el.paused && el.currentTime > 0.2) {
      started = true; g.needTap = false; g.t0 = Date.now();
      if (clip.start > 1 && el.currentTime < clip.start - 3) { try { el.currentTime = clip.start; } catch (_) {} }
      renderGame();
    } else if (!started && Date.now() - t0 > 3000 && !g.needTap) { g.needTap = true; g.t0 = Math.min(g.t0, Date.now()); renderGame(); } // le téléphone attend un geste pour lancer le son
  }, 250);
}

/** État de la partie reçu de l'hôte : types vérifiés avant tout affichage (nombres, textes courts, valeurs connues). */
function cleanPartyState(s) {
  if (!s || typeof s !== 'object' || !s.cfg || typeof s.cfg !== 'object') return null;
  const int = (v, min, max, d) => { const n = Math.floor(+v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const cfg = {
    rounds: int(s.cfg.rounds, 1, 50, 10), time: int(s.cfg.time, 5, 60, 15), options: int(s.cfg.options, 2, 8, 4), teams: int(s.cfg.teams, 0, TEAMS.length, 0),
    guess: s.cfg.guess === 'artist' ? 'artist' : 'title', sound: s.cfg.sound === 'all' ? 'all' : 'host', mode: s.cfg.mode === 'first' ? 'first' : 'points',
  };
  const out = {
    cfg, gno: int(s.gno, 0, 1e6, 0), n: int(s.n, 0, 1e9, 0), i: int(s.i, 0, 50, 0), rounds: int(s.rounds, 1, 50, cfg.rounds),
    phase: ['lobby', 'wait', 'play', 'reveal', 'end'].includes(s.phase) ? s.phase : 'wait', host: str(s.host, 20), pool: str(s.pool, 40), winner: str(s.winner, 20),
    board: (Array.isArray(s.board) ? s.board : []).slice(0, 80).map((p) => ({ id: str(p?.id, 60), name: str(p?.name, 20) || 'Joueur', team: int(p?.team, 0, cfg.teams, 0), score: int(p?.score, 0, 1e7, 0), last: int(p?.last, 0, 1e5, 0), ok: p?.ok === true, late: p?.late === true })),
    opts: (Array.isArray(s.opts) ? s.opts : []).slice(0, 8).map((o) => ({ t: str(o?.t, 200), a: str(o?.a, 200) })),
  };
  if (s.reveal && typeof s.reveal === 'object') out.reveal = { title: str(s.reveal.title, 200), artist: str(s.reveal.artist, 200) };
  if (s.clip && typeof s.clip === 'object') { const t = safeTrack({ ...s.clip.t, title: '…', artist: '' }); out.clip = { t, start: int(s.clip.start, 0, 36000, 0) }; }
  return out;
}

/* ---------- Mode soirée : joueur ---------- */
async function joinParty(codeRaw, name, team) {
  const code = cleanCode(codeRaw);
  if (code.length !== 5) throw new Error('Le code de la partie comporte 5 caractères.');
  const st = cleanPartyState(await readParty(code));
  if (!st) throw new Error('Aucune partie avec ce code. Vérifiez-le sur l\'écran de l\'hôte.');
  const id = await myId();
  const me = { id, name, team: st.cfg.teams ? team || 1 : 0 };
  await playerWrite(code, id, { name: me.name, team: me.team });
  game = { mode: 'guest', code, me, st, seenN: -1, picked: null };
  const onState = (s) => {
    if (!game || game.mode !== 'guest') return;
    if (!s) { const m = 'La partie est terminée ou a été fermée par l\'hôte.'; game.gone = true; abortGame(); renderGame(m); return; }
    s = cleanPartyState(s);
    if (!s) return;
    if (game.seenN !== -1 && s.n <= game.st.n) return; // état déjà vu, ou réponse réseau en retard
    const fresh = s.phase === 'play' && (game.st.phase !== 'play' || game.st.i !== s.i || game.seenN === -1);
    if (fresh) { game.t0 = Date.now(); game.picked = null; }
    game.st = s; game.seenN = s.n;
    if (s.cfg.sound === 'all') {
      document.body.classList.toggle('game-on', s.phase !== 'end' && s.phase !== 'lobby');
      if (fresh) { closeNowPlaying(); guestPlayClip(s.clip); }
      else if (s.phase === 'end' || s.phase === 'lobby') { clearInterval(game.clipTick); if (player.current) player.stop(); }
    }
    renderGame();
  };
  onState(st);
  game.poll = setInterval(async () => { try { onState(await readParty(code)); } catch (_) {} }, 1200);
}
async function guestPick(idx) {
  const g = game;
  if (!g || g.mode !== 'guest' || g.st.phase !== 'play' || g.picked != null) return;
  g.picked = idx;
  renderGame();
  try { await playerWrite(g.code, g.me.id, { name: g.me.name, team: g.me.team, g: g.st.gno, i: g.st.i, pick: idx, ms: Math.max(0, Date.now() - g.t0) }); }
  catch (e) { toast('Réponse non envoyée : ' + (e.message || e)); g.picked = null; renderGame(); }
}

/** Classement (joueurs, et équipes si la partie se joue en équipes : moyenne des points par joueur). */
function boardHtml(board, cfg, meId = '', max = 12) {
  if (!board.length) return '<p class="muted">Aucun joueur pour le moment.</p>';
  let teams = '';
  if (cfg.teams) {
    const t = TEAMS.slice(0, cfg.teams).map(([n, c], k) => { const m = board.filter((p) => p.team === k + 1); return { n, c, size: m.length, score: m.length ? Math.round(m.reduce((a, p) => a + p.score, 0) / m.length) : 0 }; })
      .filter((x) => x.size).sort((a, b) => b.score - a.score);
    teams = `<div class="g-teams">${t.map((x, k) => `<div class="g-team" style="--tc:${x.c}"><span>${k + 1}</span><b>${x.n}</b><i>${x.score} pts · ${x.size} joueur(s)</i></div>`).join('')}</div>`;
  }
  return `${teams}<div class="g-board">${board.slice(0, max).map((p, k) => `<div class="g-line ${p.id === meId ? 'me' : ''}"><span class="g-pos">${k + 1}</span>${cfg.teams && p.team ? `<i class="g-dot" style="background:${TEAMS[p.team - 1]?.[1] || 'transparent'}"></i>` : ''}<b data-notr>${esc(p.name)}</b>${p.last ? `<em>+${p.last}</em>` : ''}<span class="g-sc">${p.score}</span></div>`).join('')}</div>`;
}

function renderGame(error = '') {
  if (current.name !== 'game') return;
  const best = gameBest();
  const cfg = game?.cfg || gameCfg();
  /* ----- Accueil : catégorie, réglages, lancement ----- */
  if (!game || error && (!game || game.phase !== 'lobby')) {
    const row = (label, key, list) => `<div class="g-cfg"><span>${label}</span><div class="seg">${list.map(([v, l]) => `<button data-gc="${key}" data-gv="${v}" class="${String(cfg[key]) === String(v) ? 'active' : ''}">${l}</button>`).join('')}</div></div>`;
    view.innerHTML = `<div class="game">
      <div class="g-hero"><span class="g-tag">${ic('bolt', 'Blind test')}</span><h1>Tu reconnais le son ?</h1>
        <p class="sub">Un extrait, plusieurs réponses, un chrono. Plus tu réponds vite, plus ça rapporte. Trois bonnes réponses d'affilée : points doublés. Cinq : triplés.</p></div>
      ${error ? `<div class="error">${esc(error)}</div>` : ''}
      <h2>Choisis ta catégorie</h2>
      <div class="chips catchips">${gamePools().map(([id, l]) => `<button class="chip ${gamePool === id ? 'active' : ''}" data-gp="${esc(id)}">${esc(l)}${best[id] ? ` <span class="g-best">${best[id]}</span>` : ''}</button>`).join('')}</div>
      <h2>Réglages de la partie</h2>
      <div class="g-cfgs">
        ${row('Extraits', 'rounds', [[5, '5'], [10, '10'], [15, '15'], [20, '20']])}
        ${row('Temps par extrait', 'time', [[10, '10 s'], [15, '15 s'], [20, '20 s'], [30, '30 s']])}
        ${row('Réponses proposées', 'options', [[3, '3'], [4, '4'], [6, '6']])}
        ${row('À deviner', 'guess', [['title', 'Le titre'], ['artist', 'L\'artiste']])}
        ${row('Équipes (mode soirée)', 'teams', [[0, 'Chacun pour soi'], [2, '2 équipes'], [3, '3 équipes'], [4, '4 équipes']])}
        ${row('Règle (mode soirée)', 'mode', [['points', 'Compétition : points de rapidité'], ['first', 'Le premier qui trouve']])}
        ${row('Son (mode soirée)', 'sound', [['host', 'Sur cet appareil'], ['all', 'Sur chaque téléphone (à distance)']])}
      </div>
      <div class="g-modes">
        <button class="btn g-start" id="g-start">${ic('play', 'Jouer seul')}</button>
        <button class="btn g-start g-party" id="g-party">${ic('users', 'Mode soirée')}</button>
      </div>
      <p class="muted small">Mode soirée : cet appareil affiche un QR code et chacun répond sur son téléphone. Ensemble dans la même pièce, le son sort de cet appareil ; à distance, choisissez « Sur chaque téléphone ».${best[gamePool] ? ` Ton record en ${esc(poolName(gamePool))} : ${best[gamePool]} points.` : ''}</p>
      <h2>Rejoindre une partie</h2>
      <form class="searchbar g-join" id="g-join">
        <input id="gj-code" placeholder="Code (5 caractères)" maxlength="6" autocomplete="off" style="text-transform:uppercase" value="${esc(partyPrefill)}" />
        <input id="gj-name" placeholder="Ton nom" maxlength="20" value="${esc(getProfileName() || ensureProfileName())}" />
        <button class="btn ghost">Rejoindre</button></form>
    </div>`;
    view.querySelectorAll('[data-gp]').forEach((b) => (b.onclick = () => { gamePool = b.dataset.gp; renderGame(); }));
    view.querySelectorAll('[data-gc]').forEach((b) => (b.onclick = () => { setGameCfg(b.dataset.gc, ['guess', 'sound', 'mode'].includes(b.dataset.gc) ? b.dataset.gv : +b.dataset.gv); renderGame(); }));
    $('#g-start').onclick = startGame;
    $('#g-party').onclick = startParty;
    $('#g-join').onsubmit = async (e) => {
      e.preventDefault();
      const name = cleanName($('#gj-name').value);
      if (!name) { toast('Choisis un nom de 3 à 20 caractères.'); return; }
      const btn = e.target.querySelector('button'); btn.disabled = true;
      try { await joinParty($('#gj-code').value, name, 0); partyPrefill = ''; } catch (err) { btn.disabled = false; renderGame(err.message || String(err)); }
    };
    return;
  }
  const g = game;

  /* ----- Joueur d'une partie en soirée ----- */
  if (g.mode === 'guest') {
    const s = g.st;
    const mine = (s.board || []).find((p) => p.id === g.me.id);
    const rank = (s.board || []).findIndex((p) => p.id === g.me.id) + 1;
    const head = `<div class="g-top"><span class="g-tag">${s.phase === 'lobby' ? 'Partie ' + esc(g.code) : `Manche ${Math.min(s.i + 1, s.rounds)}/${s.rounds}`}</span><span class="g-pts">${mine?.score || 0} pts</span><button class="btn ghost g-quit" id="g-quit">Quitter</button></div>`;
    let body;
    if (s.phase === 'lobby') {
      body = `<div class="g-wait"><h1>Tu es dans la partie</h1><p class="muted">En attente du lancement par <b data-notr>${esc(s.host)}</b>. Garde cet écran ouvert.</p>
        ${s.cfg.teams ? `<h2>Ton équipe</h2><div class="g-teampick">${TEAMS.slice(0, s.cfg.teams).map(([n, c], k) => `<button class="g-tbtn ${g.me.team === k + 1 ? 'on' : ''}" style="--tc:${c}" data-team="${k + 1}">${n}</button>`).join('')}</div>` : ''}
        <h2>Joueurs</h2>${boardHtml(s.board || [], s.cfg, g.me.id, 40)}</div>`;
    } else if (s.phase === 'play') {
      body = g.picked != null
        ? `<div class="g-wait"><div class="g-sent">${I.check}</div><h1>Réponse envoyée</h1><p class="muted">Résultat à la fin de l'extrait.</p></div>`
        : `${g.needTap ? `<button class="btn g-start" id="g-tap" style="display:flex;margin:10px auto">${ic('play', 'Toucher pour écouter l\'extrait')}</button>` : ''}${s.cfg.sound === 'all' && g.noClip ? '<p class="muted small" style="text-align:center">Cet extrait ne peut être écouté que sur l\'appareil de l\'hôte.</p>' : ''}
           <p class="muted g-hint">${s.cfg.guess === 'artist' ? 'Qui chante ?' : 'Quel est ce titre ?'}</p><div class="g-opts big">${(s.opts || []).map((o, k) => `<button class="g-opt" data-pick="${k}"><b data-notr>${esc(o.t)}</b><span data-notr>${esc(o.a)}</span></button>`).join('')}</div>`;
    } else if (s.phase === 'reveal') {
      body = `<div class="g-wait"><div class="g-verdict static ${mine?.ok ? 'ok' : 'ko'}">${mine?.ok ? `+${mine.last}` : mine?.late ? 'Trop tard' : 'Raté'}</div>
        ${s.cfg.mode === 'first' ? `<p class="muted">${s.winner ? `<b data-notr>${esc(s.winner)}</b> a trouvé en premier` : 'Personne n\'a trouvé'}</p>` : ''}
        <h1 data-notr>${esc(s.reveal?.title || '')}</h1><p class="muted" data-notr>${esc(s.reveal?.artist || '')}</p>
        <p class="g-rank">${rank ? `${rank}<sup>e</sup> sur ${s.board.length}` : ''}</p>${boardHtml(s.board || [], s.cfg, g.me.id, 5)}</div>`;
    } else if (s.phase === 'end') {
      body = `<div class="g-wait"><span class="g-tag">Partie terminée</span><div class="g-score">${mine?.score || 0}</div><div class="muted">points</div><h1>${rank === 1 ? 'Victoire' : rank ? `${rank}<sup>e</sup> sur ${s.board.length}` : ''}</h1>${boardHtml(s.board || [], s.cfg, g.me.id, 40)}</div>`;
    } else body = '<div class="g-wait"><div class="loader"></div><p class="muted">L\'extrait arrive…</p></div>';
    view.innerHTML = `<div class="game g-round g-guest">${head}${body}</div>`;
    $('#g-quit').onclick = () => { abortGame(); renderGame(); };
    view.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => guestPick(+b.dataset.pick)));
    const tap = $('#g-tap');
    if (tap) tap.onclick = () => { player.el.play().catch(() => {}); g.needTap = false; tap.remove(); };
    view.querySelectorAll('[data-team]').forEach((b) => (b.onclick = async () => { g.me.team = +b.dataset.team; renderGame(); try { await playerWrite(g.code, g.me.id, { name: g.me.name, team: g.me.team }); } catch (_) {} }));
    return;
  }

  /* ----- Hôte : salle d'attente avec QR code ----- */
  if (g.mode === 'host' && g.phase === 'lobby') {
    let qr = '';
    try { const q = qrcode(0, 'M'); q.addData(partyLink(g.code)); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (_) {}
    const n = Object.keys(g.players).length;
    view.innerHTML = `<div class="game g-lobby">
      ${error ? `<div class="error">${esc(error)}</div>` : ''}
      <div class="g-lobby-grid"><div class="qr g-qr">${qr}</div>
        <div><span class="g-tag">${ic('users', 'Mode soirée')}</span><h1>Scannez pour jouer</h1>
          <p class="muted">Chaque joueur scanne le QR code avec son téléphone, ou ouvre Enora → Jeu → « Rejoindre une partie » et saisit ce code :</p>
          <div class="room-code">${esc(g.code)}</div>
          <p class="muted small">${esc(poolName(g.pool))} · ${cfg.rounds} extraits · ${cfg.time} s · ${cfg.teams ? `${cfg.teams} équipes` : 'chacun pour soi'} · ${cfg.mode === 'first' ? 'le premier qui trouve' : 'compétition'} · ${cfg.sound === 'all' ? 'son sur chaque téléphone' : 'son sur cet appareil'}</p></div></div>
      ${cfg.teams ? `<h2>Votre équipe</h2><div class="g-teampick">${TEAMS.slice(0, cfg.teams).map(([nm, c], k) => `<button class="g-tbtn ${g.players[HOST_ID]?.team === k + 1 ? 'on' : ''}" style="--tc:${c}" data-hteam="${k + 1}">${nm}</button>`).join('')}</div>` : ''}
      <h2>${n} joueur(s)</h2>${boardHtml(partyBoard(), cfg, HOST_ID, 60)}
      <div class="g-actions"><button class="btn g-start" id="g-launch" ${n ? '' : 'disabled'}>${ic('play', 'Lancer la partie')}</button><button class="btn ghost" id="g-copy">Copier le lien</button><button class="btn ghost" id="g-quit">Annuler</button></div>
    </div>`;
    $('#g-launch').onclick = launchParty;
    view.querySelectorAll('[data-hteam]').forEach((b) => (b.onclick = () => { g.players[HOST_ID].team = +b.dataset.hteam; hostWrite(g.code, hostState()).catch(() => {}); renderGame(); }));
    $('#g-copy').onclick = () => copyText(partyLink(g.code), 'Lien copié');
    $('#g-quit').onclick = () => { abortGame(); renderGame(); };
    return;
  }

  /* ----- Fin de partie ----- */
  if (g.phase === 'end') {
    const solo = g.mode === 'solo';
    view.innerHTML = `<div class="game g-end">
      <span class="g-tag">${esc(poolName(g.pool))}</span>
      ${solo ? `<div class="g-score">${g.score}</div><div class="muted">points</div><h1>${gameRank(g)}</h1>
        ${g.record ? '<div class="g-record">Nouveau record</div>' : ''}
        <div class="stats"><div class="stat"><b>${g.good}/${g.rounds}</b><span>bonnes réponses</span></div><div class="stat"><b>${g.bestStreak}</b><span>meilleure série</span></div></div>`
        : `<h1>Classement final</h1>${boardHtml(partyBoard().map((p) => ({ ...p, last: 0 })), cfg, '', 60)}`}
      <div class="g-actions"><button class="btn" id="g-again">${ic('reload', solo ? 'Rejouer' : 'Nouvelle partie, mêmes joueurs')}</button><button class="btn ghost" id="g-menu">${solo ? 'Changer de catégorie' : 'Terminer'}</button>
        ${solo ? `<button class="btn ghost" id="g-share">${ic('share', 'Partager mon score')}</button>` : ''}<button class="btn ghost" id="g-save">Garder les titres en playlist</button></div>
      <h2>Les titres de la partie</h2>${(() => { rowTracks = []; return trackRows(g.played, { meta: true }); })()}
    </div>`;
    $('#g-again').onclick = solo ? startGame : () => {
      g.phase = 'lobby'; g.gno++; g.options = null; g.winner = '';
      for (const p of Object.values(g.players)) { p.score = 0; p.streak = 0; p.last = 0; p.ok = false; p.late = false; p.i = -1; p.pick = null; }
      hostWrite(g.code, hostState()).catch(() => {});
      startLobbyPoll();
      renderGame();
    };
    $('#g-menu').onclick = () => { abortGame(); renderGame(); };
    const sh = $('#g-share');
    if (sh) sh.onclick = () => {
      const text = `${getProfileName() || 'Moi'} : ${g.score} points au blind test Enora (${g.good}/${g.rounds}, ${poolName(g.pool)}). À toi de jouer : ${webAppUrl()}`;
      if (navigator.share) navigator.share({ text }).catch(() => {}); else copyText(text, 'Score copié : collez-le où vous voulez');
    };
    $('#g-save').onclick = async () => {
      const p = { id: uid(), name: `Blind test · ${poolName(g.pool)}`, tracks: g.played.map(storableTrack), createdAt: Date.now() };
      await savePlaylist(p); state.playlists.push(p);
      toast(`Playlist « ${p.name} » créée`);
    };
    return;
  }

  /* ----- Manche en cours (seul ou hôte) ----- */
  if (!g.options) { // préparation de la partie
    view.innerHTML = `<div class="game g-round"><div class="g-stage load"><svg class="g-ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="run" cx="60" cy="60" r="52"/></svg></div><p class="muted g-hint">Préparation de la partie…</p></div>`;
    return;
  }
  const host = g.mode === 'host';
  const mult = host ? 1 : multOf(g.streak);
  const reveal = g.phase === 'reveal';
  const byArtist = cfg.guess === 'artist';
  view.innerHTML = `<div class="game g-round ${host ? 'g-host' : ''}">
    <div class="g-top"><span class="g-tag">Manche ${Math.min(g.i + (reveal ? 0 : 1), g.rounds)}/${g.rounds}</span>${host ? `<span class="g-pts">Réponses : <span id="g-answers">${g.answers || 0}/${Object.keys(g.players).length}</span></span>` : `<span class="g-pts">${g.score} pts</span>`}${mult > 1 ? `<span class="g-combo">Série ×${mult}</span>` : ''}
      <button class="btn ghost g-quit" id="g-quit">Quitter</button></div>
    <div class="g-stage ${g.phase}">
      ${reveal ? `<img class="g-cover" src="${esc(g.answer.cover || FALLBACK_AUDIO)}" alt="" onerror="this.src='${FALLBACK_AUDIO}'">${host ? '' : `<div class="g-verdict ${g.ok ? 'ok' : 'ko'}">${g.ok ? `+${g.gained}` : g.picked ? 'Raté' : 'Temps écoulé'}</div>`}`
        : `<svg class="g-ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="run" cx="60" cy="60" r="52" style="animation-duration:${cfg.time}s"/></svg>
           <div class="g-count" id="g-count">${g.phase === 'play' ? cfg.time : ''}</div><div class="g-bars"><i></i><i></i><i></i><i></i><i></i></div>`}
    </div>
    <p class="muted g-hint">${g.phase === 'load' ? 'Chargement de l\'extrait…' : reveal ? (host ? `<b data-notr>${esc(g.answer.title)}</b> · <span data-notr>${esc(g.answer.artist || '')}</span>${g.cfg.mode === 'first' ? ` — ${g.winner ? `<b data-notr>${esc(g.winner)}</b> a trouvé en premier` : 'personne n\'a trouvé'}` : ''}` : '') : host ? (g.picked ? 'Réponse enregistrée' : cfg.mode === 'first' ? 'Le premier qui trouve marque le point' : 'Répondez : ici ou sur vos téléphones') : byArtist ? 'Qui chante ?' : 'Quel est ce titre ?'}</p>
    <div class="g-opts n${g.options.length}">${g.options.map((o) => `<button class="g-opt ${reveal ? (o.key === g.answer.key ? 'ok' : o.key === g.picked ? 'ko' : 'dim') : host && g.picked ? (o.key === g.picked ? 'sel' : 'dim') : ''}" data-go="${esc(o.key)}" ${g.phase === 'play' && !(host && g.picked) ? '' : 'disabled'}><b data-notr>${esc(byArtist ? o.artist || '—' : o.title)}</b><span data-notr>${esc(byArtist ? '' : o.artist || '')}</span></button>`).join('')}</div>
    ${host && reveal ? `<h2>Classement</h2>${boardHtml(partyBoard(), cfg, HOST_ID, 8)}` : ''}
  </div>`;
  $('#g-quit').onclick = () => { abortGame(); renderGame(); };
  view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => (host ? hostPick(b.dataset.go) : answerGame(b.dataset.go))));
}

async function viewGame() { renderGame(); }

/* =========================================================================
   Partage d'une playlist (lien + QR code) et import (lien, liste de titres, CSV)
   ========================================================================= */
const webAppUrl = () => { const [owner, name] = (BUILD.repo || 'Geld237/sonora').split('/'); return `https://${owner.toLowerCase()}.github.io/${name}/`; };

async function sharePlaylist(p) {
  const { code, count, skipped } = await encodePlaylist(p);
  if (!count) { toast('Cette playlist ne contient que des fichiers de votre appareil : ils ne peuvent pas être partagés par lien.', 5000); return; }
  const link = `${webAppUrl()}#pl=${code}`;
  let qr = '';
  if (link.length <= 2200) {
    try { const q = qrcode(0, 'L'); q.addData(link); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (_) {}
  }
  const c = modal(`<h3>Partager « ${esc(p.name)} »</h3>
    <p class="muted">${count} titre(s). La personne ouvre le lien (ou scanne le code) et la playlist s'ajoute dans son Enora.${skipped ? ` ${skipped} fichier(s) de votre appareil ne sont pas inclus.` : ''}</p>
    ${qr ? `<div class="qr">${qr}</div>` : '<p class="muted small">Playlist trop longue pour un QR code : utilisez le lien.</p>'}
    <input id="sh-link" readonly value="${esc(link)}" />
    <div class="modal-actions"><button class="btn ghost" id="sh-close">Fermer</button>${navigator.share ? '<button class="btn ghost" id="sh-native">Partager…</button>' : ''}<button class="btn" id="sh-copy">Copier le lien</button></div>`);
  $('#sh-close', c).onclick = closeModal;
  $('#sh-copy', c).onclick = () => copyText(link, 'Lien copié');
  $('#sh-link', c).onclick = (e) => e.target.select();
  const nat = $('#sh-native', c);
  if (nat) nat.onclick = () => navigator.share({ title: `Playlist ${p.name}`, text: `Ma playlist « ${p.name} » sur Enora`, url: link }).catch(() => {});
}

async function addSharedPlaylist(input) {
  const d = await decodePlaylist(input);
  if (!d.tracks.length) throw new Error('Cette playlist est vide.');
  const p = { id: uid(), name: d.name, tracks: d.tracks.map(storableTrack), createdAt: Date.now() };
  await savePlaylist(p);
  state.playlists.push(p);
  return p;
}

const looksLikeShare = (t) => /[#&?]pl=[zj][A-Za-z0-9_-]+/.test(t) || /^[zj][A-Za-z0-9_-]{24,}$/.test(t.trim());

function openImportModal(prefill = '') {
  const c = modal(`<h3>Importer une playlist</h3>
    <p class="muted">Collez un <b>lien de partage Enora</b>, ou une <b>liste de titres</b> (un par ligne, « Artiste - Titre »). Vous pouvez aussi choisir un fichier texte ou CSV exporté d'un autre service : Enora retrouve chaque titre.</p>
    <textarea id="imp-text" rows="7" placeholder="Fally Ipupa - Eloko Oyo&#10;Charlotte Dipanda - Coucou&#10;…">${esc(prefill)}</textarea>
    <input id="imp-name" placeholder="Nom de la playlist (pour une liste de titres)" />
    <div id="imp-prog" class="muted small" style="min-height:18px;margin-top:8px"></div>
    <div class="modal-actions"><button class="btn ghost" id="imp-file">Choisir un fichier</button><button class="btn ghost" id="imp-cancel">Annuler</button><button class="btn" id="imp-go">Importer</button></div>`);
  let cancelled = false;
  const close = () => { cancelled = true; closeModal(); };
  $('#imp-cancel', c).onclick = close;
  const fi = $('#list-input');
  $('#imp-file', c).onclick = () => fi.click();
  fi.onchange = async () => {
    const f = fi.files[0]; fi.value = '';
    if (!f) return;
    $('#imp-text', c).value = await f.text();
    if (!$('#imp-name', c).value) $('#imp-name', c).value = f.name.replace(/\.[^.]+$/, '');
  };
  $('#imp-go', c).onclick = async () => {
    const raw = $('#imp-text', c).value.trim();
    const prog = $('#imp-prog', c);
    if (!raw) { prog.textContent = 'Collez un lien ou une liste de titres.'; return; }
    const btn = $('#imp-go', c);
    btn.disabled = true;
    try {
      if (looksLikeShare(raw)) {
        const p = await addSharedPlaylist(raw);
        closeModal(); toast(`Playlist « ${p.name} » ajoutée (${p.tracks.length} titres)`, 4000);
        libTab = 'playlists'; go('library');
        return;
      }
      const wanted = parseTrackList(raw);
      if (!wanted.length) throw new Error('Aucun titre reconnu dans cette liste.');
      const max = platform === 'web' ? 30 : 200; // version web : chaque recherche consomme le quota de la clé YouTube
      const list = wanted.slice(0, max);
      const found = [];
      const seen = new Set();
      let missed = 0;
      for (let i = 0; i < list.length && !cancelled; i++) {
        prog.textContent = `Recherche ${i + 1} / ${list.length} : ${list[i].artist ? list[i].artist + ' - ' : ''}${list[i].title}`;
        try {
          const t = await ytFindOne(`${list[i].artist} ${list[i].title}`.trim());
          if (t && !seen.has(t.key)) { seen.add(t.key); found.push(t); } else if (!t) missed++;
        } catch (e) { missed++; if (i === 0 && /clé API/.test(e.message)) throw e; }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (cancelled) return;
      if (!found.length) throw new Error('Aucun titre n\'a été retrouvé.');
      const p = { id: uid(), name: $('#imp-name', c).value.trim() || 'Playlist importée', tracks: found.map(storableTrack), createdAt: Date.now() };
      await savePlaylist(p);
      state.playlists.push(p);
      closeModal();
      toast(`Playlist « ${p.name} » créée : ${found.length} titre(s)${missed ? `, ${missed} introuvable(s)` : ''}${wanted.length > max ? ` (limité à ${max})` : ''}`, 6000);
      libTab = 'playlists'; go('library');
    } catch (e) { prog.textContent = e.message || String(e); btn.disabled = false; }
  };
}

/** Lien de partage ouvert dans la version web : …/#pl=CODE */
async function importFromHash() {
  // Lien ou QR code d'une partie de blind test : …/#party=CODE
  const pm = location.hash.match(/[#&]party=([A-Za-z0-9]{5})/);
  if (pm) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    partyPrefill = pm[1].toUpperCase();
    go('game');
    return;
  }
  const m = location.hash.match(/[#&]pl=([zj][A-Za-z0-9_-]+)/);
  if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  try {
    const d = await decodePlaylist(m[1]);
    if (!(await confirmBox(`Ajouter la playlist partagée « ${d.name} » (${d.tracks.length} titres) ?`, 'Ajouter'))) return;
    const p = await addSharedPlaylist(m[1]);
    toast(`Playlist « ${p.name} » ajoutée`);
    go('playlist', { id: p.id, tab: 'library' });
  } catch (e) { toast(e.message || 'Lien de playlist invalide', 4000); }
}

/* =========================================================================
   Fiche « Infos du titre » : année, écoutes, source, création par IA
   ========================================================================= */
const SOURCE_NAMES = { youtube: 'YouTube (lecteur officiel)', audius: 'Audius (artistes indépendants)', archive: 'Internet Archive', podcast: 'Podcast', radio: 'Radio en direct' };
function myPlays(key) {
  let n = 0;
  for (const m of Object.values(statsData())) n += m.t?.[key]?.[2] || 0;
  return n;
}
function openTrackInfo(t) {
  if (!t) return;
  const local = !!(t.mediaId || String(t.key).startsWith('local:'));
  const info = { year: t.year || 0, date: '', plays: t.plays || 0, likes: t.likes || 0, ai: t.ai || '', category: '' };
  const aiText = () => (info.ai === 'declared' ? 'Oui, déclaré par l\'artiste'
    : info.ai === 'probable' ? 'Probable : une IA est mentionnée dans le titre, la chaîne ou la description'
    : t.kind === 'youtube' ? 'Non signalé' : t.origin === 'audius' ? 'Non déclaré' : 'Inconnu');
  const rows = () => [
    ['Source', local ? 'Fichier de votre appareil' : SOURCE_NAMES[t.live ? 'radio' : t.origin] || SOURCE_NAMES[t.kind] || 'En ligne'],
    [info.date ? 'Date de sortie' : 'Année', info.date ? new Date(info.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : (info.year || '')],
    ['Écoutes', info.plays ? `${info.plays.toLocaleString('fr-FR')}` : ''],
    ['Mentions J\'aime', info.likes ? info.likes.toLocaleString('fr-FR') : ''],
    ['Durée', t.duration ? fmtTime(t.duration) : ''],
    ['Style', t.genre || t.style || info.category || ''],
    ['Humeur', t.mood || ''],
    ['Album', t.album && t.album !== t.artist ? t.album : ''],
    ['Vos écoutes', myPlays(t.key) ? String(myPlays(t.key)) : ''],
    ['Créé avec une IA', aiText()],
  ].filter((r) => r[1]).map(([k, v]) => `<div class="info-row"><span>${k}</span><b${k === 'Style' || k === 'Humeur' || k === 'Album' ? ' data-notr' : ''}>${esc(v)}</b></div>`).join('');
  const c = modal(`<div class="info-head"><img src="${esc(t.cover || FALLBACK_AUDIO)}" alt="" onerror="this.src='${FALLBACK_AUDIO}'"><div><h3 data-notr>${esc(t.title)}</h3><div class="muted" data-notr>${esc(t.artist || '')}</div></div></div>
    <div id="info-rows" class="info-rows">${rows()}</div>
    ${canVote(t) ? `<div class="ai-vote" id="ai-vote"><div class="ai-q"><b>Ce titre est-il créé par IA ?</b><span class="muted small" id="ai-status">Chargement des avis…</span></div>
      <div class="ai-btns"><button class="vote up" id="ai-up" disabled title="Oui, c'est de l'IA">${I.arrowUp}<b>–</b></button><button class="vote down" id="ai-down" disabled title="Non, ce n'est pas de l'IA">${I.arrowDown}<b>–</b></button></div></div>` : ''}
    <p class="muted small" id="info-note">${t.kind === 'youtube' ? 'Chargement des détails…' : ''}</p>
    <div class="modal-actions">${t.link ? '<button class="btn ghost" id="info-link">Voir la page de l\'artiste</button>' : ''}<button class="btn" id="info-close">Fermer</button></div>`);
  $('#info-close', c).onclick = closeModal;
  if (canVote(t)) {
    const paint = (v) => {
      const up = $('#ai-up'), down = $('#ai-down'), st = $('#ai-status');
      if (!up) return;
      up.disabled = down.disabled = false;
      up.querySelector('b').textContent = v.up; down.querySelector('b').textContent = v.down;
      up.classList.toggle('on', v.mine === 1); down.classList.toggle('on', v.mine === -1);
      st.textContent = v.up + v.down === 0 ? 'Aucun avis pour le moment. Votez avec les flèches.'
        : `Signalé ${v.up} fois comme créé par IA · ${v.down} avis contraire(s)${v.mine ? ' · votre vote est compté' : ''}`;
    };
    const fail = (e) => {
      const st = $('#ai-status'); if (!st) return;
      st.textContent = e.code === 'PERMISSION_DENIED' || e.status === 403 ? 'Les votes ne sont pas encore activés (règle Firestore « aivotes » à ajouter, voir le README).' : (e.message || String(e));
    };
    getVotes(t.key).then(paint).catch(fail);
    const cast = (v) => async () => {
      $('#ai-up').disabled = $('#ai-down').disabled = true;
      try { paint(await voteAI(t.key, v)); refreshMusicList(); } catch (e) { fail(e); $('#ai-up').disabled = $('#ai-down').disabled = false; }
    };
    $('#ai-up', c).onclick = cast(1);
    $('#ai-down', c).onclick = cast(-1);
  }
  const lk = $('#info-link', c);
  if (lk) lk.onclick = () => { if (/^https?:\/\//i.test(t.link)) window.open(t.link, '_blank', 'noopener'); };
  if (t.kind !== 'youtube') return;
  const note = 'Année et écoutes : chiffres publics de YouTube. YouTube ne fournit pas d\'indicateur fiable pour les titres créés par IA : Enora repère seulement les mentions écrites.';
  ytDetails(t.ytId).then((d) => {
    if (d.plays) info.plays = d.plays;
    if (d.likes) info.likes = d.likes;
    if (d.date) info.date = d.date;
    if (d.category) info.category = d.category;
    if (!info.ai && looksAI(d.description.slice(0, 3000), d.channel)) info.ai = 'probable';
    if (d.plays) t.plays = d.plays;
    if (d.date) t.year = new Date(d.date).getFullYear();
  }).catch(() => {}).finally(() => {
    const box = $('#info-rows');
    if (box && !$('#modal').classList.contains('hidden')) { box.innerHTML = rows(); $('#info-note').textContent = note; }
  });
}

/* =========================================================================
   Rétrospective : bilan d'écoute en image
   ========================================================================= */
function openRecap(period = 'month', mode = 'recap') {
  const r = recap(period);
  const prof = mode === 'cloud' ? musicProfile(period, getHistory(), tr) : null;
  const canvas = mode === 'cloud' ? drawCloud(prof, tr) : drawRecap(r, tr);
  const c = modal(`<h3>${mode === 'cloud' ? 'Mon nuage musical' : 'Ma rétrospective'}</h3>
    <div class="seg" style="margin-bottom:8px"><button data-rm="recap" class="${mode === 'recap' ? 'active' : ''}">Bilan</button><button data-rm="cloud" class="${mode === 'cloud' ? 'active' : ''}">Nuage de mots</button></div>
    <div class="seg" style="margin-bottom:12px">${[['month', 'Ce mois-ci'], ['year', 'Cette année'], ['all', 'Depuis le début']].map(([k, l]) => `<button data-rp="${k}" class="${k === period ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div class="recap-wrap ${mode}" id="recap-wrap"></div>
    ${prof?.headline ? `<p class="cloud-head" data-notr>${esc(prof.headline)}</p>` : ''}
    ${mode === 'cloud' ? '<p class="muted small">Votre humeur musicale, déduite sur cet appareil de vos styles, de leur rythme, de vos heures et de votre temps d\'écoute.</p>' : ''}
    ${r.listens ? '' : '<p class="muted small">Pas encore d\'écoute sur cette période.</p>'}
    <div class="modal-actions"><button class="btn ghost" id="rc-close">Fermer</button>${navigator.canShare ? '<button class="btn ghost" id="rc-share">Partager…</button>' : ''}<button class="btn" id="rc-save">Enregistrer l'image</button></div>`);
  c.classList.add('recap-card');
  $('#recap-wrap', c).appendChild(canvas);
  c.querySelectorAll('[data-rp]').forEach((b) => (b.onclick = () => openRecap(b.dataset.rp, mode)));
  c.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => openRecap(period, b.dataset.rm)));
  const done = () => { c.classList.remove('recap-card'); closeModal(); };
  $('#rc-close', c).onclick = done;
  const blob = () => new Promise((res) => canvas.toBlob(res, 'image/png'));
  const name = `Enora-${mode === 'cloud' ? 'nuage' : 'retrospective'}-${period}.png`;
  $('#rc-save', c).onclick = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await blob()); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Image enregistrée');
  };
  const sh = $('#rc-share', c);
  if (sh) sh.onclick = async () => {
    const file = new File([await blob()], name, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: 'Enora' }).catch(() => {}); else $('#rc-save', c).click();
  };
}

/* =========================================================================
   Cartes (albums / films)
   ========================================================================= */
function card(item, type) {
  return `<div class="card ${type === 'film' ? 'poster' : ''}" data-open="${type}" data-id="${esc(item.id)}">
    <div class="thumb"><img src="${esc(item.cover)}" loading="lazy" alt="" onerror="this.src='${type === 'film' ? FALLBACK_VIDEO : FALLBACK_AUDIO}'"></div>
    <div class="t ellipsis">${esc(item.title)}</div>
    <div class="a ellipsis">${esc(type === 'film' ? item.year || item.creator : item.creator || 'Artiste inconnu')}</div></div>`;
}

function bindCards() {
  view.querySelectorAll('[data-open]').forEach((c) => (c.onclick = () => {
    const type = c.dataset.open;
    go(type, { id: c.dataset.id, tab: type === 'album' ? 'music' : 'films', from: current.name });
  }));
}

function loadingHtml() { return '<div class="loader"></div>'; }
function errorHtml(e) {
  return `<div class="error">Impossible de charger le contenu en ligne. Vérifiez votre connexion internet.<br><span class="small">(${esc(e.message || e)})</span></div>`;
}

/* =========================================================================
   Vue : Musique en ligne (Internet Archive)
   ========================================================================= */
const GENRES = [['', 'Populaires'], ['electronic', 'Électro'], ['hip hop', 'Hip-hop'], ['rock', 'Rock'], ['jazz', 'Jazz'], ['ambient', 'Ambient'], ['classical', 'Classique'], ['reggae', 'Reggae'], ['afro', 'Afro'], ['pop', 'Pop'], ['lofi', 'Lo-fi'], ['metal', 'Metal']];

// Styles musicaux propres à chaque pays (affichés quand on choisit le pays)
const STYLES_BY_COUNTRY = {
  WW: ['Pop', 'Hip-hop', 'Afrobeats', 'Latino', 'Reggaeton', 'K-pop', 'R&B', 'Électro', 'Amapiano', 'Rock', 'Gospel'],
  FR: ['Rap français', 'Variété française', 'Pop française', 'Afro trap', 'Électro française', 'R&B français', 'Zouk', 'Drill française'],
  CI: ['Coupé-décalé', 'Zouglou', 'Rap ivoire', 'Afrobeats', 'Gospel ivoirien', 'Ambiance facile'],
  SN: ['Mbalax', 'Rap sénégalais', 'Afrobeats', 'Musique mandingue', 'Gospel'],
  CM: ['Makossa', 'Bikutsi', 'Mbolé', 'Rap camerounais', 'Afrobeats', 'Gospel camerounais'],
  CD: ['Rumba congolaise', 'Ndombolo', 'Afrobeats', 'Rap congolais', 'Gospel congolais'],
  BE: ['Rap belge', 'Pop belge', 'Électro', 'Variété'],
  CA: ['Musique québécoise', 'Rap québécois', 'Pop', 'Country', 'Folk'],
  MA: ['Raï', 'Chaabi', 'Rap marocain', 'Gnaoua', 'Pop arabe'],
  ML: ['Musique mandingue', 'Wassoulou', 'Rap malien', 'Blues touareg', 'Afrobeats'],
  NG: ['Afrobeats', 'Amapiano', 'Highlife', 'Fuji', 'Afro gospel', 'Street pop'],
  HT: ['Kompa', 'Rabòday', 'Rap kreyòl', 'Twoubadou', 'Zouk'],
  US: ['Hip-hop', 'R&B', 'Pop', 'Country', 'Rock', 'Latino', 'Gospel'],
  GB: ['UK rap', 'UK drill', 'Pop britannique', 'Grime', 'Rock britannique', 'House'],
  KM: ['Twarab', 'Musique comorienne', 'M\'godro', 'Rap comorien', 'Afrobeats', 'Gospel'],
  TG: ['Musique togolaise', 'Rap togolais', 'Afrobeats', 'Agbadja', 'Gospel togolais', 'Coupé-décalé'],
};
const YT_MUSIC_CHIPS = STYLES_BY_COUNTRY.FR;

// Musique organisée par style : catégories puis sous-catégories
const MUSIC_CATEGORIES = [
  ['Afro', ['Afrobeats', 'Amapiano', 'Makossa', 'Bikutsi', 'Coupé-décalé', 'Zouglou', 'Ndombolo', 'Rumba congolaise', 'Mbalax', 'Afro pop', 'Highlife']],
  ['Rap & Hip-hop', ['Rap français', 'Rap africain', 'Afro trap', 'Drill', 'Trap', 'Rap US', 'Rap belge', 'Rap québécois']],
  ['Pop & Variété', ['Pop française', 'Variété française', 'Pop internationale', 'K-pop', 'Chanson française']],
  ['R&B & Soul', ['R&B', 'R&B français', 'Soul', 'Neo soul', 'Afro R&B']],
  ['Caraïbes', ['Zouk', 'Kompa', 'Dancehall', 'Reggae', 'Shatta', 'Soca']],
  ['Latino', ['Reggaeton', 'Salsa', 'Bachata', 'Latin pop']],
  ['Électro', ['Afro house', 'House', 'Techno', 'EDM', 'Lo-fi']],
  ['Gospel', ['Gospel africain', 'Gospel francophone', 'Louange et adoration', 'Gospel US']],
  ['Musiques du monde', ['Raï', 'Chaabi', 'Gnaoua', 'Twarab', 'Musique mandingue', 'Musique arabe', 'Musique indienne']],
  ['Jazz, Blues & Classique', ['Jazz', 'Blues', 'Musique classique', 'Piano', 'Musique de film']],
  ['Rock & Métal', ['Rock', 'Rock français', 'Métal', 'Indie']],
];
const subsOf = (cat) => (MUSIC_CATEGORIES.find((c) => c[0] === cat) || [null, []])[1];
const stylesFor = (region) => STYLES_BY_COUNTRY[region] || STYLES_BY_COUNTRY.FR;

const YT_REGIONS = [['WW', 'Monde'], ['FR', 'France'], ['CI', "Côte d'Ivoire"], ['SN', 'Sénégal'], ['CM', 'Cameroun'], ['CD', 'RD Congo'], ['BE', 'Belgique'], ['CA', 'Canada'], ['MA', 'Maroc'], ['ML', 'Mali'], ['NG', 'Nigeria'], ['HT', 'Haïti'], ['KM', 'Comores'], ['TG', 'Togo'], ['US', 'États-Unis'], ['GB', 'Royaume-Uni']];


/** Onglet Musique : YouTube (titres récents, streaming) + Musique libre (albums téléchargeables) réunis. */
// Autres façons de parcourir : humeur, moment de la journée, activité, époque.
// Chaque thème = [nom, recherches YouTube, humeurs Audius correspondantes]
const Y = new Date().getFullYear();
const THEMES = {
  mood: ['Humeur', [
    ['Joyeux', ['chansons bonne humeur', 'feel good songs', 'happy hits ' + Y], ['Upbeat', 'Excited', 'Easygoing']],
    ['Calme', ['chansons calmes relaxantes', 'chill songs', 'acoustic chill songs'], ['Peaceful', 'Tender', 'Easygoing']],
    ['Triste', ['chansons tristes', 'sad songs', 'chansons mélancoliques'], ['Melancholy', 'Sentimental', 'Yearning', 'Brooding']],
    ['Romantique', ['chansons d\'amour', 'love songs', 'slow romantique'], ['Romantic', 'Sensual', 'Tender']],
    ['Motivation', ['musique motivation', 'motivation songs', 'pump up songs'], ['Empowering', 'Energizing', 'Fiery', 'Defiant']],
    ['Fête', ['musique de fête', 'party hits ' + Y, 'ambiance soirée dansante'], ['Rowdy', 'Excited', 'Energizing']],
    ['Nostalgie', ['tubes nostalgie', 'throwback hits', 'chansons souvenirs'], ['Sentimental', 'Yearning']],
    ['Concentration', ['musique pour se concentrer', 'focus music instrumental', 'lofi study beats'], ['Peaceful', 'Sophisticated', 'Cool']],
    ['Colère', ['chansons énervées rap rock', 'angry songs', 'rage workout songs'], ['Aggressive', 'Fiery', 'Defiant', 'Gritty']],
  ]],
  moment: ['Moment', [
    ['Réveil', ['chansons pour bien se réveiller', 'wake up songs', 'morning acoustic'], ['Easygoing', 'Peaceful', 'Upbeat']],
    ['Matin', ['musique du matin bonne humeur', 'morning motivation songs', 'good morning hits'], ['Upbeat', 'Energizing', 'Empowering']],
    ['Après-midi', ['hits de l\'après-midi', 'afternoon vibes songs', 'feel good afrobeats pop'], ['Cool', 'Easygoing', 'Upbeat']],
    ['Soirée', ['musique de soirée', 'evening chill songs', 'apéro playlist chansons'], ['Sensual', 'Cool', 'Excited']],
    ['Nuit', ['musique de nuit', 'late night songs', 'night drive songs'], ['Brooding', 'Sensual', 'Peaceful', 'Melancholy']],
  ]],
  activity: ['Activité', [
    ['Sport', ['musique sport motivation', 'workout songs ' + Y, 'gym rap'], ['Energizing', 'Fiery', 'Aggressive', 'Empowering']],
    ['Travail et révisions', ['musique pour travailler', 'study songs', 'deep focus instrumental'], ['Peaceful', 'Sophisticated', 'Cool']],
    ['En voiture', ['chansons pour la route', 'road trip songs', 'driving hits'], ['Upbeat', 'Cool', 'Excited']],
    ['Cuisine', ['musique pour cuisiner', 'cooking songs', 'bossa soul funk hits'], ['Easygoing', 'Upbeat', 'Sophisticated']],
    ['Détente', ['musique détente', 'relaxing songs', 'acoustic covers'], ['Peaceful', 'Tender', 'Easygoing']],
    ['Danse', ['chansons pour danser', 'dance hits ' + Y, 'afro dance'], ['Excited', 'Rowdy', 'Energizing']],
    ['Sommeil', ['musique douce pour dormir', 'sleep songs calm', 'berceuse piano'], ['Peaceful', 'Tender']],
  ]],
  era: ['Époque', [
    ['Années 70', ['tubes années 70', '70s hits', 'disco funk 70s'], []],
    ['Années 80', ['tubes années 80', '80s hits', 'années 80 français'], []],
    ['Années 90', ['tubes années 90', '90s hits', 'rap rnb 90s'], []],
    ['Années 2000', ['tubes années 2000', '2000s hits', 'rnb 2000'], []],
    ['Années 2010', ['tubes années 2010', '2010s hits', 'afrobeats 2010s'], []],
    ['Années 2020', ['tubes 2020 2024', '2020s hits', 'hits ' + (Y - 1)], []],
  ]],
};
const themeOf = (group, name) => (THEMES[group]?.[1] || []).find((t) => t[0] === name);
/** Moment correspondant à l'heure qu'il est. */
function momentNow() {
  const h = new Date().getHours();
  return h < 5 ? 'Nuit' : h < 9 ? 'Réveil' : h < 12 ? 'Matin' : h < 18 ? 'Après-midi' : h < 23 ? 'Soirée' : 'Nuit';
}

/* ---------- Compilations et mix : masqués par défaut, affichables en option ---------- */
const MIX_RE = /\b(mix|megamix|mixtape|compilation|compil|best of|non[- ]?stop|medley|playlist|full album|album complet|album entier|full ep|greatest hits|top hits|jukebox|dj set|live set|collection|enchaîn[ée]s?|sélection|selection)\b|\b\d+ ?(h|heures?|hours?|min|minutes)\b|\btop ?\d{2,}\b|\b(les )?\d{2,} (meilleur|plus gros|plus grand|best|titres|tubes|chansons|songs|hits|sons)|\b(meilleur(e)?s|best|top) (chansons|titres|sons|tubes|songs|hits|musiques)\b|\bhits? (19|20)\d\d\b|\b(19|20)\d\d hits\b|\bvol(ume)?\.? ?\d+\b|24\/7|\blive (radio|stream)\b/i;
const isMix = (t) => t.kind === 'youtube' && ((t.duration || 0) > 600 || MIX_RE.test(t.title));
/** Blind test : uniquement des titres à l'unité (durée connue et courte, aucun titre de compilation). */
const isSingle = (t) => t.kind !== 'youtube' || (!isMix(t) && (t.duration || 0) >= 60 && t.duration <= 420);
const showMixes = () => getSettings().showMixes === 'on';

/** « 1,2 M », « 345 k » */
function fmtCount(n) {
  if (!n) return '';
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace('.0', '').replace('.', ',') + ' Md';
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '').replace('.', ',') + ' M';
  if (n >= 1e3) return Math.round(n / 1e3) + ' k';
  return String(n);
}

/* Musique : les clips (YouTube) et les artistes indépendants (Audius) sont mélangés dans les mêmes listes.
   La fiche « Infos du titre » indique la source de chaque titre. */
const AUDIUS_FOR_CAT = {
  'Afro': [null, 'afro'], 'Rap & Hip-hop': ['Hip-Hop/Rap'], 'Pop & Variété': ['Pop'], 'R&B & Soul': ['R&B/Soul'], 'Caraïbes': ['Reggae'],
  'Latino': ['Latin'], 'Électro': ['Electronic'], 'Gospel': [null, 'gospel'], 'Musiques du monde': ['World'], 'Jazz, Blues & Classique': ['Jazz'], 'Rock & Métal': ['Rock'],
};
/** Titres indépendants correspondant à ce qui est affiché (rien pour « Pour vous » et les époques). */
function audiusFor(y, th) {
  if (y.mode === 'search') return audiusSearch(y.term);
  if (y.mode === 'trend') return audiusTrending('', 'month');
  if (y.mode === 'new') return audiusTrending('', 'week');
  if (y.mode === 'genre') return audiusSearch(y.genre);
  if (y.mode === 'cat') { const [g, q] = AUDIUS_FOR_CAT[y.cat] || [null, y.cat]; return g ? audiusTrending(g, 'month') : audiusSearch(q); }
  if (y.mode === 'theme' && th?.[2]?.length) return audiusMood(th[2], th[1][1]);
  return Promise.resolve([]);
}
/** Un titre indépendant tous les 4 titres ; s'il n'y a plus de clips, les titres indépendants restants suivent. */
function mixSources(yt, au) {
  const out = [];
  let i = 0, j = 0;
  const audius = au.slice(0, 24);
  while (i < yt.length || j < audius.length) {
    if (((out.length + 1) % 4 === 0 && j < audius.length) || i >= yt.length) out.push(audius[j++]);
    else out.push(yt[i++]);
  }
  return out;
}

async function viewMusic(_p, seq) {
  const s = cache.music || (cache.music = {});
  const y = s.yt || (s.yt = { mode: 'trend', group: 'style', cat: '', genre: '', theme: '', term: '', items: null, error: null });
  y.region = 'WW'; // la musique est organisée par style, plus par pays
  const a = getAudioOnly();
  const title = { foryou: 'Pour vous', trend: 'Tendances', new: 'Nouveautés', cat: y.cat, genre: y.genre, theme: y.theme, search: `Résultats pour « ${y.term} »` }[y.mode];
  const subs = subsOf(y.cat);
  const browsing = ['cat', 'genre', 'theme'].includes(y.mode);
  const groups = [['style', 'Style'], ['mood', 'Humeur'], ['moment', 'Moment'], ['activity', 'Activité'], ['era', 'Époque']];
  const groupChips = y.group === 'style'
    ? MUSIC_CATEGORIES.map(([c]) => `<button class="chip ${y.cat === c && (y.mode === 'cat' || y.mode === 'genre') ? 'active' : ''}" data-yc="${esc(c)}">${esc(c)}</button>`).join('')
    : THEMES[y.group][1].map(([n]) => `<button class="chip ${y.mode === 'theme' && y.theme === n ? 'active' : ''}" data-yt="${esc(n)}">${esc(n)}${y.group === 'moment' && n === momentNow() ? ' <span class="now-dot" title="En ce moment"></span>' : ''}</button>`).join('');
  view.innerHTML = `<h1>Musique</h1>
    <p class="sub">Les titres récents et populaires, clips et artistes indépendants, par style, humeur ou moment de la journée, sans publicité.</p>
    <form class="searchbar" id="ysf">
      <input id="ysq" placeholder="Titre, artiste… (ajoutez -mot pour exclure)" value="${esc(y.raw || (y.mode === 'search' ? y.term : ''))}" />
      <button class="btn">Rechercher</button></form>
    ${platform === 'web' && !localStorage.getItem(AD_TIP_KEY) ? `<div class="ad-tip"><div><b>Publicités des clips</b><p class="muted small">Dans un navigateur, Enora ne peut pas retirer les publicités de YouTube. Les titres d'artistes indépendants n'en ont aucune (leur fiche « Infos » l'indique).</p>${webAdTipHtml()}</div><button class="icon-btn" id="ad-tip-close" title="Fermer">${I.close || '×'}</button></div>` : ''}
    <div class="chips catchips">
      <button class="chip ${y.mode === 'foryou' ? 'active' : ''}" data-ym="foryou">${ic('sparkle', 'Pour vous')}</button>
      <button class="chip ${y.mode === 'trend' ? 'active' : ''}" data-ym="trend">Tendances</button>
      <button class="chip ${y.mode === 'new' ? 'active' : ''}" data-ym="new">Nouveautés</button>
      <span class="chip-sep"></span>
      ${groups.map(([g, l]) => `<button class="chip group ${browsing && y.group === g ? 'active' : ''}" data-grp="${g}">${l}</button>`).join('')}
    </div>
    ${browsing ? `<div class="chips subchips">${groupChips}</div>` : ''}
    ${subs.length && (y.mode === 'cat' || y.mode === 'genre') ? `<div class="chips subchips">
      <button class="chip ${y.mode === 'cat' ? 'active' : ''}" data-yc="${esc(y.cat)}">Tout ${esc(y.cat)}</button>
      ${subs.map((g) => `<button class="chip ${y.mode === 'genre' && y.genre === g ? 'active' : ''}" data-yg="${esc(g)}">${esc(g)}</button>`).join('')}
    </div>` : ''}
    <h2 style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span>${esc(title)}</span>
      <button class="btn" id="yt-playall" style="font-size:14px" disabled>${ic('play', 'Tout lire')}</button><button class="btn ghost" id="yt-shuffle" style="font-size:14px" disabled>${ic('shuffle', 'Aléatoire')}</button></h2>
    <div id="res">${y.items ? '' : loadingHtml()}</div>
`;

  const reload = () => { y.items = null; y.page = 0; render(true); };
  const atc = $('#ad-tip-close');
  if (atc) atc.onclick = () => { try { localStorage.setItem(AD_TIP_KEY, '1'); } catch (_) {} atc.parentElement.remove(); };
  view.querySelectorAll('[data-ym]').forEach((b) => (b.onclick = () => { y.mode = b.dataset.ym; reload(); }));
  view.querySelectorAll('[data-grp]').forEach((b) => (b.onclick = () => {
    y.group = b.dataset.grp;
    if (y.group === 'style') { y.mode = y.genre && subsOf(y.cat).includes(y.genre) ? 'genre' : 'cat'; if (!y.cat) y.cat = MUSIC_CATEGORIES[0][0]; }
    else {
      y.mode = 'theme';
      const list = THEMES[y.group][1];
      if (!list.some((t) => t[0] === y.theme)) y.theme = y.group === 'moment' ? momentNow() : list[0][0];
    }
    reload();
  }));
  view.querySelectorAll('[data-yt]').forEach((b) => (b.onclick = () => { y.mode = 'theme'; y.theme = b.dataset.yt; reload(); }));
  view.querySelectorAll('[data-yc]').forEach((b) => (b.onclick = () => { y.mode = 'cat'; y.group = 'style'; y.cat = b.dataset.yc; reload(); }));
  view.querySelectorAll('[data-yg]').forEach((b) => (b.onclick = () => { y.mode = 'genre'; y.genre = b.dataset.yg; reload(); }));
  $('#ysf').onsubmit = (e) => {
    e.preventDefault();
    const q = $('#ysq').value.trim();
    const pq = parseQuery(q);
    y.exclude = pq.exclude;
    if (pq.query) { y.mode = 'search'; y.term = pq.query; y.raw = q; } else if (y.mode === 'search' || pq.exclude.length) { if (!pq.exclude.length) y.mode = 'trend'; }
    reload();
  };

  const th = themeOf(y.group, y.theme);
  const ytLoad = y.mode === 'foryou' ? forYou()
    : y.mode === 'trend' ? ytTrending(y.region)
    : y.mode === 'new' ? ytNewReleases(y.region)
    : y.mode === 'genre' ? ytStyle('WW', y.genre)
    : y.mode === 'cat' ? ytCategory(y.cat, subsOf(y.cat))
    : y.mode === 'theme' && th ? ytTheme(`${y.group}.${y.theme}`, th[1])
    : ytSearch(y.term, y.region);
  // Les deux sources en parallèle : si l'une ne répond pas, l'autre suffit
  const loadYt = y.items ? Promise.resolve(y.items) : Promise.allSettled([ytLoad, audiusFor(y, th)]).then(([yr, ar]) => {
    const yt = yr.status === 'fulfilled' ? yr.value : [];
    const au = ar.status === 'fulfilled' ? ar.value : [];
    if (!yt.length && !au.length && yr.status === 'rejected') throw yr.reason;
    y.ytDown = yr.status === 'rejected';
    return mixSources(yt, au);
  });

  const showYt = (all) => {
    const res = $('#res');
    if (!res) return;
    let items = filterResults(all, y.exclude || []);
    // Compilations et mix masqués, sauf si l'option est activée ou si l'on en cherche explicitement
    let hiddenMixes = 0;
    if (!showMixes() && !(y.mode === 'search' && MIX_RE.test(y.term))) {
      const kept = items.filter((t) => !isMix(t));
      hiddenMixes = items.length - kept.length;
      if (kept.length >= 5 || !items.length) items = kept; else hiddenMixes = 0;
    }
    refreshMusicList = () => showYt(all);
    const styleNow = y.mode === 'genre' ? y.genre : y.mode === 'cat' ? y.cat : y.mode === 'theme' ? y.theme : '';
    if (styleNow) for (const t of all) if (t.kind === 'youtube') t.style = styleNow; // sert aux suggestions et à la radio d'un titre
    if (!items.length) {
      res.innerHTML = y.mode === 'foryou'
        ? `<div class="empty"><div class="big">${I.sparkle}</div>Écoutez quelques titres : vos suggestions apparaîtront ici.<br>Elles sont calculées sur cet appareil, à partir de votre historique et de vos favoris.</div>`
        : '<div class="empty">Aucun titre trouvé pour le moment. Réessayez dans quelques minutes ou choisissez une autre catégorie.</div>';
      return;
    }
    // Classement en pages de 20 titres, numérotées
    const PER = 20;
    const pages = Math.max(1, Math.ceil(items.length / PER));
    y.page = Math.min(Math.max(0, y.page || 0), pages - 1);
    const start = y.page * PER;
    const shown = items.slice(start, start + PER);
    rowTracks = [];
    const pager = pages > 1 ? `<nav class="pager" aria-label="Pages de résultats">
        <button class="pg" data-pg="${y.page - 1}" ${y.page === 0 ? 'disabled' : ''} title="Page précédente">${I.chevronLeft}</button>
        ${Array.from({ length: pages }, (_, i) => `<button class="pg ${i === y.page ? 'on' : ''}" data-pg="${i}">${i + 1}</button>`).join('')}
        <button class="pg" data-pg="${y.page + 1}" ${y.page === pages - 1 ? 'disabled' : ''} title="Page suivante">${I.chevronRight}</button>
        <span class="pg-info">${start + 1}–${start + shown.length} sur ${items.length}</span></nav>` : '';
    res.innerHTML = (y.ytDown ? '<p class="muted small">Les clips YouTube ne répondent pas pour le moment : seuls les titres d\'artistes indépendants sont affichés.</p>' : '') + trackRows(shown, { ranked: true, hideable: true, rankStart: start, meta: true }) + pager
      + (hiddenMixes ? `<p class="muted small mix-note">${hiddenMixes} compilation(s) ou mix masqué(s). <button class="linklike" id="mix-show">Les afficher</button></p>`
        : showMixes() ? '<p class="muted small mix-note">Compilations et mix affichés. <button class="linklike" id="mix-hide">Les masquer</button></p>' : '');
    const ms = $('#mix-show');
    if (ms) ms.onclick = () => { setSetting('showMixes', 'on'); cloud.touch(); render(true); };
    const mh = $('#mix-hide');
    if (mh) mh.onclick = () => { setSetting('showMixes', 'off'); cloud.touch(); render(true); };
    res.querySelectorAll('[data-pg]').forEach((b) => (b.onclick = () => {
      y.page = +b.dataset.pg;
      showYt(all);
      $('h2', view)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));
    $('#yt-playall').disabled = false;
    $('#yt-shuffle').disabled = false;
    $('#yt-playall').onclick = () => { player.shuffle = false; if (ytDirect(items, 0)) return; player.playList(items, 0); if (items[0].kind === 'youtube' && !getAudioOnly()) openNowPlaying(); };
    $('#yt-shuffle').onclick = () => { player.shuffle = true; const r = Math.floor(Math.random() * items.length); if (ytDirect(items, r)) return; player.playList(items, r); if (items[r].kind === 'youtube' && !getAudioOnly()) openNowPlaying(); };
  };

  await Promise.all([
    loadYt.then((items) => { if (stale(seq)) return; y.items = items; showYt(items); })
      .catch((e) => { if (stale(seq)) return; y.items = null; const r = $('#res'); if (r) r.innerHTML = errorHtml(e); }),
  ]);
}

async function viewAlbum({ id, from }, seq) {
  view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>${loadingHtml()}`;
  $('#back').onclick = () => go(from === 'library' ? 'library' : 'music');
  try {
    const a = await iaAlbum(id);
    if (stale(seq)) return;
    const favData = { id: a.id, title: a.title, creator: a.artist, cover: a.cover };
    view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>
      <div class="detail"><div class="dc" style="background-image:url('${esc(a.cover)}')"></div>
        <div class="di"><div class="muted small">ALBUM</div><h1>${esc(a.title)}</h1><div class="muted">${esc(a.artist)}${a.year ? ' · ' + esc(a.year) : ''} · ${a.tracks.length} titre(s)</div>
          <div class="actions">
            <button class="btn" id="a-play" ${a.tracks.length ? '' : 'disabled'}>▶ Lire</button>
            <button class="btn ghost" id="a-dl" ${a.tracks.length ? '' : 'disabled'}>${ic('download', 'Tout télécharger')}</button>
            <button class="btn ghost" id="a-fav">${isFav('album:' + a.id) ? ic('heartFill', 'Favori') : ic('heart', 'Favori')}</button>
          </div>
          ${a.description ? `<div class="desc">${esc(a.description)}</div>` : ''}</div></div>
      ${a.tracks.length ? trackRows(a.tracks, { numbered: true }) : '<div class="empty">Aucune piste MP3 dans cet album.</div>'}`;
    $('#back').onclick = () => go(from === 'library' ? 'library' : 'music');
    $('#a-play').onclick = () => player.playList(a.tracks);
    $('#a-dl').onclick = async () => { for (const t of a.tracks) await downloadTrack(t); };
    $('#a-fav').onclick = async () => { await toggleFav('album', 'album:' + a.id, favData); render(true); };
  } catch (e) {
    if (stale(seq)) return;
    view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>${errorHtml(e)}`;
    $('#back').onclick = () => go('music');
  }
}

/* =========================================================================
   Vue : Films (domaine public, Internet Archive)
   ========================================================================= */
const FILM_CATS = [
  ['collection:feature_films', 'Longs-métrages'],
  ['collection:classic_cartoons', 'Dessins animés'],
  ['collection:short_films', 'Courts-métrages'],
  ['collection:feature_films AND subject:(horror)', 'Horreur'],
  ['collection:feature_films AND subject:(comedy)', 'Comédie'],
  ['collection:feature_films AND subject:(science fiction)', 'Science-fiction'],
  ['collection:feature_films AND subject:(western)', 'Western'],
  ['collection:film_noir', 'Film noir'],
];

async function viewFilms(_p, seq) {
  const s = cache.films || (cache.films = { term: '', cat: FILM_CATS[0][0], items: null });
  view.innerHTML = `<h1>Films, séries et TV en direct</h1>
    <p class="sub">Vos sites de films, de séries et de TV en direct, ouverts dans Enora avec le bloqueur de publicités et de pop-ups, et des films classiques gratuits.</p>
    <h2>Mes sites : films, séries et TV en direct</h2>
    ${sitesSectionHtml()}
    <h2>Films classiques <span class="badge ok">GRATUITS · TÉLÉCHARGEABLES</span></h2>
    <form class="searchbar" id="sf"><input id="sq" placeholder="Titre, réalisateur, acteur…" value="${esc(s.term)}" /><button class="btn">Rechercher</button></form>
    <div class="chips">${FILM_CATS.map(([q, l]) => `<button class="chip ${s.cat === q && !s.term ? 'active' : ''}" data-c="${esc(q)}">${l}</button>`).join('')}</div>
    <div id="res">${s.items ? '' : loadingHtml()}</div>`;
  bindSites();
  $('#sf').onsubmit = (e) => { e.preventDefault(); s.term = $('#sq').value.trim(); s.items = null; render(true); };
  view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { s.cat = b.dataset.c; s.term = ''; s.items = null; render(true); }));
  const res = $('#res');
  try {
    if (!s.items) {
      const items = await iaSearch(filmQuery(s.term, s.term ? 'collection:(feature_films OR short_films OR classic_cartoons OR film_noir)' : s.cat));
      if (stale(seq)) return;
      s.items = items;
    }
    res.innerHTML = s.items.length ? `<div class="grid">${s.items.map((it) => card(it, 'film')).join('')}</div>` : '<div class="empty">Aucun résultat.</div>';
    bindCards();
  } catch (e) {
    if (stale(seq)) return;
    s.items = null;
    res.innerHTML = errorHtml(e);
  }
}

async function viewFilm({ id, from }, seq) {
  view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>${loadingHtml()}`;
  $('#back').onclick = () => go(from === 'library' ? 'library' : 'films');
  try {
    const f = await iaFilm(id);
    if (stale(seq)) return;
    const t = f.track;
    const offline = t && isOffline(t);
    view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>
      <div class="detail film"><div class="dc" style="background-image:url('${esc(f.cover)}')"></div>
        <div class="di"><div class="muted small">FILM</div><h1>${esc(f.title)}</h1>
          <div class="muted">${[f.year, f.creator, f.runtime].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="actions">
            <button class="btn" id="f-play" ${t ? '' : 'disabled'}>▶ Regarder</button>
            ${t ? `<button class="btn ghost" id="f-dl" ${offline ? 'disabled' : ''}>${offline ? ic('check', 'Hors ligne') : ic('download', 'Télécharger' + (t.size ? ' (' + fmtSize(t.size) + ')' : ''))}</button>` : ''}
            <button class="btn ghost" id="f-fav">${isFav('film:' + f.id) ? ic('heartFill', 'Favori') : ic('heart', 'Favori')}</button>
          </div>
          ${t ? '' : '<p class="error" style="margin-top:12px">Ce film n\'a pas de version MP4 compatible.</p>'}
          ${f.description ? `<div class="desc">${esc(f.description)}</div>` : ''}</div></div>`;
    $('#back').onclick = () => go(from === 'library' ? 'library' : 'films');
    if (t) {
      $('#f-play').onclick = async () => { await player.playTrack(t); openNowPlaying(); };
      const dl = $('#f-dl');
      if (dl && !offline) dl.onclick = () => downloadTrack(t);
    }
    $('#f-fav').onclick = async () => { await toggleFav('film', 'film:' + f.id, { id: f.id, title: f.title, year: f.year, creator: f.creator, cover: f.cover }); render(true); };
  } catch (e) {
    if (stale(seq)) return;
    view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Retour</span></button>${errorHtml(e)}`;
    $('#back').onclick = () => go('films');
  }
}

/* =========================================================================
   Vue : Radio
   ========================================================================= */
const COUNTRIES = [['', 'Monde'], ['FR', 'France'], ['BE', 'Belgique'], ['CH', 'Suisse'], ['CA', 'Canada'], ['CI', "Côte d'Ivoire"], ['SN', 'Sénégal'], ['CM', 'Cameroun'],
  ['CD', 'RD Congo'], ['ML', 'Mali'], ['BF', 'Burkina Faso'], ['MA', 'Maroc'], ['DZ', 'Algérie'], ['TN', 'Tunisie'], ['HT', 'Haïti'], ['US', 'États-Unis'], ['GB', 'Royaume-Uni'], ['NG', 'Nigeria'], ['JM', 'Jamaïque']];
const RADIO_TAGS = [['', 'Tout'], ['pop', 'Pop'], ['hip hop', 'Hip-hop'], ['afrobeats', 'Afrobeats'], ['jazz', 'Jazz'], ['classical', 'Classique'], ['rock', 'Rock'], ['electronic', 'Électro'], ['news', 'Info'], ['zouk', 'Zouk'], ['reggae', 'Reggae']];

/** Suggestions personnelles : calculées sur l'appareil (historique, statistiques, favoris), sans serveur. */
function forYou() {
  const t = tastes();
  const favArtists = [...state.favs.values()].filter((f) => f.type === 'track' && f.data?.kind !== 'video').map((f) => f.data?.artist).filter((a) => a && !/^(youtube|inconnu|artiste inconnu|vidéo locale|fichier local)$/i.test(a));
  const artists = [...new Set([...t.artists, ...favArtists])].slice(0, 6);
  return ytForYou(artists, t.styles);
}

/** Radio d'un titre : la file d'attente est remplie de titres proches, sans couper la lecture en cours. */
let radioBusy = false;
async function startRadio(track, { auto = false } = {}) {
  if (!track || track.live || track.origin === 'podcast' || track.kind === 'video' || radioBusy) return;
  radioBusy = true;
  if (!auto) toast('Création de la radio…', 0);
  try {
    const list = await ytRadio(track, track.style || '');
    if (!list.length) { if (!auto) toast('Aucun titre proche trouvé pour le moment.'); return; }
    if (player.current?.key === track.key && !auto) {
      player.queue = [player.current, ...list];
      player.index = 0;
      player.emit('change');
      toast(`Radio lancée : ${list.length} titres à suivre`);
    } else {
      if (ytDirect(list, 0)) return;
      await player.playList(auto ? list : [track, ...list], 0);
      if (!auto) toast(`Radio lancée : ${list.length} titres à suivre`);
    }
  } catch (e) { if (!auto) toast('Radio indisponible : ' + (e.message || e)); } finally { radioBusy = false; }
}

let radioTab = 'radio';
const radioSeg = () => `<div class="seg"><button data-rt="radio" class="${radioTab === 'radio' ? 'active' : ''}">Radios</button><button data-rt="podcasts" class="${radioTab === 'podcasts' ? 'active' : ''}">Podcasts</button></div>`;
const bindRadioSeg = () => view.querySelectorAll('[data-rt]').forEach((b) => (b.onclick = () => { radioTab = b.dataset.rt; render(); }));

let podCards = [];
function podCard(p) {
  podCards.push(p);
  return `<div class="card" data-pod="${podCards.length - 1}">
    <div class="thumb"><img src="${esc(p.cover)}" loading="lazy" alt="" onerror="this.src='${FALLBACK_AUDIO}'"></div>
    <div class="t ellipsis">${esc(p.title)}</div><div class="a ellipsis">${esc(p.author || 'Podcast')}</div></div>`;
}
const bindPodCards = () => view.querySelectorAll('[data-pod]').forEach((c) => (c.onclick = () => go('podcast', { pod: podCards[+c.dataset.pod], tab: 'radio' })));

async function viewPodcasts(seq) {
  const s = cache.pod || (cache.pod = { term: '', items: null });
  const subs = getSubscriptions();
  podCards = [];
  view.innerHTML = `<h1>Radio</h1><p class="sub">Des milliers de podcasts, avec reprise là où vous vous étiez arrêté.</p>${radioSeg()}
    <form class="searchbar" id="pf"><input id="pq" placeholder="Nom du podcast, sujet…" value="${esc(s.term)}" /><button class="btn">Rechercher</button></form>
    ${subs.length ? `<h2>Mes abonnements</h2><div class="grid">${subs.map(podCard).join('')}</div>` : ''}
    <h2>${s.term ? `Résultats pour « ${esc(s.term)} »` : 'Les plus écoutés'}</h2>
    <div id="res">${s.items ? '' : loadingHtml()}</div>`;
  bindRadioSeg();
  $('#pf').onsubmit = (e) => { e.preventDefault(); s.term = $('#pq').value.trim(); s.items = null; render(); };
  bindPodCards();
  try {
    if (!s.items) {
      const items = s.term ? await podcastSearch(s.term) : await podcastTop();
      if (stale(seq)) return;
      s.items = items;
    }
    $('#res').innerHTML = s.items.length ? `<div class="grid">${s.items.map(podCard).join('')}</div>` : '<div class="empty">Aucun podcast trouvé.</div>';
    bindPodCards();
  } catch (e) {
    if (stale(seq)) return;
    s.items = null;
    $('#res').innerHTML = errorHtml(e);
  }
}

async function viewPodcast({ pod }, seq) {
  if (!pod) { radioTab = 'podcasts'; return go('radio'); }
  view.innerHTML = `<button class="back" id="back">${I.chevronLeft}<span>Podcasts</span></button>
    <div class="detail"><div class="dc"><img src="${esc(pod.cover)}" alt="" onerror="this.src='${FALLBACK_AUDIO}'"></div>
      <div class="di"><div class="muted small">PODCAST</div><h1>${esc(pod.title)}</h1><div class="muted">${esc(pod.author || '')}</div>
        <div class="actions"><button class="btn" id="pod-play" disabled>${ic('play', 'Dernier épisode')}</button><button class="btn ghost" id="pod-sub" disabled>S'abonner</button></div></div></div>
    <div id="res">${loadingHtml()}</div>`;
  $('#back').onclick = () => { radioTab = 'podcasts'; go('radio'); };
  try {
    if (!pod.feed) { const full = await podcastLookup(pod.id); if (!full?.feed) throw new Error('Flux du podcast introuvable'); Object.assign(pod, { feed: full.feed, cover: pod.cover || full.cover }); }
    const cached = cache.feeds?.[pod.feed];
    const f = cached || await podcastFeed(pod.feed);
    (cache.feeds || (cache.feeds = {}))[pod.feed] = f;
    if (stale(seq)) return;
    const eps = f.episodes.map((e) => {
      const pos = getPosition(e.key);
      const date = e.date ? new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      return hydrate({ ...e, cover: e.cover || pod.cover, sub: [date, pos > 10 ? `reprise à ${fmtTime(pos)}` : ''].filter(Boolean).join(' · ') });
    });
    rowTracks = [];
    $('#res').innerHTML = `${f.description ? `<p class="muted pod-desc">${esc(f.description)}</p>` : ''}<h2>${eps.length} épisode(s)</h2>${eps.length ? trackRows(eps) : '<div class="empty">Aucun épisode.</div>'}`;
    const sub = $('#pod-sub');
    const paint = () => { const on = isSubscribed(pod.feed); sub.textContent = on ? 'Abonné' : 'S\'abonner'; sub.classList.toggle('on', on); };
    sub.disabled = false; paint();
    sub.onclick = () => { const on = toggleSubscription({ ...pod, title: pod.title || f.title, cover: pod.cover || f.cover }); markSettingsChanged(); cloud.touch(); paint(); toast(on ? 'Abonnement ajouté' : 'Abonnement retiré'); };
    const pl = $('#pod-play');
    pl.disabled = !eps.length;
    pl.onclick = () => player.playList([eps[0]], 0);
  } catch (e) {
    if (stale(seq)) return;
    $('#res').innerHTML = `<div class="error">Impossible de lire ce podcast pour le moment.${platform === 'web' ? ' Certains podcasts ne sont lisibles que dans l\'application (ordinateur ou téléphone).' : ''}<br><span class="small">(${esc(e.message || e)})</span></div>`;
  }
}

async function viewRadio(_p, seq) {
  if (radioTab === 'podcasts') return viewPodcasts(seq);
  const s = cache.radio || (cache.radio = { name: '', country: 'FR', tag: '', items: null });
  view.innerHTML = `<h1>Radio</h1><p class="sub">Plus de 40 000 radios du monde entier, en direct.</p>${radioSeg()}
    <form class="searchbar" id="sf">
      <input id="sq" placeholder="Nom de la radio…" value="${esc(s.name)}" />
      <select id="sc">${COUNTRIES.map(([c, l]) => `<option value="${c}" ${s.country === c ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn">Rechercher</button></form>
    <div class="chips">${RADIO_TAGS.map(([t, l]) => `<button class="chip ${s.tag === t ? 'active' : ''}" data-t="${t}">${l}</button>`).join('')}</div>
    <div id="res">${s.items ? '' : loadingHtml()}</div>`;
  bindRadioSeg();
  $('#sf').onsubmit = (e) => { e.preventDefault(); s.name = $('#sq').value.trim(); s.country = $('#sc').value; s.items = null; render(); };
  $('#sc').onchange = () => { s.country = $('#sc').value; s.items = null; render(); };
  view.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { s.tag = b.dataset.t; s.items = null; render(); }));
  const res = $('#res');
  try {
    if (!s.items) {
      const items = await radioSearch({ name: s.name, country: s.country, tag: s.tag });
      if (stale(seq)) return;
      s.items = items;
    }
    res.innerHTML = s.items.length ? trackRows(s.items) : '<div class="empty">Aucune radio trouvée.</div>';
  } catch (e) {
    if (stale(seq)) return;
    s.items = null;
    res.innerHTML = errorHtml(e);
  }
}

/* =========================================================================
   Vue : YouTube avec bloqueur de publicités
   ========================================================================= */
let ytBuilt = false;
let ytPending = null;   // adresse à ouvrir quand le panneau est créé
const YT_AUDIO_KEY = 'sonora.ytAudioOnly';
const storedAudioOnly = () => { try { return localStorage.getItem(YT_AUDIO_KEY) === '1'; } catch (_) { return false; } };
// En économie de données (réseau mobile), le clip n'est pas affiché : le lecteur reste petit, donc en basse qualité
const getAudioOnly = () => dataSaverActive() || storedAudioOnly();
const setAudioOnly = (v) => { try { localStorage.setItem(YT_AUDIO_KEY, v ? '1' : '0'); } catch (_) {} markSettingsChanged(); cloud.touch(); };

// « Audio seul » : la vidéo est masquée (le son continue), via le lecteur officiel de YouTube.
const AUDIO_ONLY_CSS = 'video { opacity: 0 !important; } .html5-video-player, #movie_player, #player-container-inner, #song-video, ytm-player, .player-container { background: linear-gradient(135deg, #8b5cf6, #ec4899) !important; }';
const audioOnlyScript = (on) => `(function(){var id='sonora-audio-only';var s=document.getElementById(id);
  if(${on ? 'true' : 'false'}){ if(!s){ s=document.createElement('style'); s.id=id; s.textContent=${JSON.stringify(AUDIO_ONLY_CSS)}; (document.head||document.documentElement).appendChild(s);} }
  else if(s){ s.remove(); } })(); 1`;

const YT_HOME = 'https://www.youtube.com/';
const YTM_HOME = 'https://music.youtube.com/';
const ytSearchUrl = (q, music) => (music ? `${YTM_HOME}search?q=${encodeURIComponent(q)}` : `${YT_HOME}results?search_query=${encodeURIComponent(q)}`);

/** Ouvre une adresse dans le panneau YouTube (Windows). */
function ytOpen(url) {
  if (ytBuilt) {
    const wv = $('#yt-container webview');
    wv.loadURL(url).catch(() => {});
  } else {
    ytPending = url;
  }
}

function buildElectronYouTube() {
  if (ytBuilt) return;
  ytBuilt = true;
  const c = $('#yt-container');
  c.innerHTML = `<div class="yt-bar">
      <button class="icon-btn" id="yt-back" title="Retour">${I.chevronLeft}</button>
      <button class="icon-btn" id="yt-fwd" title="Suivant">→</button>
      <button class="icon-btn" id="yt-reload" title="Recharger">⟳</button>
      <div class="seg" style="margin:0"><button id="yt-site-yt">YouTube</button><button id="yt-site-ytm">YT Music</button></div>
      <form id="yt-form" style="flex:1;display:flex"><input id="yt-q" placeholder="Rechercher…" /></form>
      <button class="pill" id="yt-audio" title="Masquer la vidéo et garder le son">Audio seul</button>
      <span class="yt-shield">${I.shield}<span>Sans publicité</span></span>
    </div>`;
  const wv = document.createElement('webview');
  wv.setAttribute('partition', 'persist:youtube');
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('src', ytPending || YT_HOME);
  ytPending = null;
  c.appendChild(wv);

  const isMusic = () => { try { return wv.getURL().startsWith(YTM_HOME); } catch (_) { return false; } };
  const syncUi = () => {
    const m = isMusic();
    $('#yt-site-yt').classList.toggle('active', !m);
    $('#yt-site-ytm').classList.toggle('active', m);
    $('#yt-q').placeholder = m ? 'Rechercher un titre, un artiste…' : 'Rechercher sur YouTube…';
    const a = getAudioOnly();
    $('#yt-audio').textContent = a ? 'Audio seul' : 'Vidéo';
    $('#yt-audio').classList.toggle('on', a);
  };
  const applyAudio = () => { try { wv.executeJavaScript(audioOnlyScript(getAudioOnly())).catch(() => {}); } catch (_) {} };

  $('#yt-back').onclick = () => { try { if (wv.canGoBack()) wv.goBack(); } catch (_) {} };
  $('#yt-fwd').onclick = () => { try { if (wv.canGoForward()) wv.goForward(); } catch (_) {} };
  $('#yt-reload').onclick = () => { try { wv.reload(); } catch (_) {} };
  $('#yt-site-yt').onclick = () => wv.loadURL(YT_HOME).catch(() => {});
  $('#yt-site-ytm').onclick = () => wv.loadURL(YTM_HOME).catch(() => {});
  $('#yt-audio').onclick = () => { setAudioOnly(!getAudioOnly()); applyAudio(); syncUi(); toast(getAudioOnly() ? 'Audio seul : la vidéo est masquée' : 'Vidéo affichée'); };
  $('#yt-form').onsubmit = (e) => {
    e.preventDefault();
    const q = $('#yt-q').value.trim();
    if (q) wv.loadURL(ytSearchUrl(q, isMusic())).catch(() => {});
  };
  wv.addEventListener('dom-ready', () => { applyAudio(); syncUi(); });
  wv.addEventListener('did-navigate', syncUi);
  wv.addEventListener('did-navigate-in-page', () => { applyAudio(); syncUi(); });
  wv.addEventListener('did-fail-load', (e) => {
    if (e.isMainFrame && e.errorCode !== -3) toast('YouTube ne répond pas. Vérifiez votre connexion internet puis touchez ⟳.', 5000);
  });
  // Quand une vidéo YouTube démarre, on met en pause la musique de l'appli.
  wv.addEventListener('media-started-playing', () => { if (wv.isAudioMuted && wv.isAudioMuted()) return; if (player.playing) player.el.pause(); });
  syncUi();
}

/** Ouvre YouTube / YouTube Music, sur Windows (panneau intégré) ou iPhone (navigateur natif). */
async function openYouTubeAt({ query = '', music = false } = {}) {
  if (platform === 'electron') {
    ytOpen(query ? ytSearchUrl(query, music) : music ? YTM_HOME : YT_HOME);
    go('youtube', { tab: music ? 'music' : 'youtube' });
    return;
  }
  // iPhone : version mobile de YouTube (YouTube Music web n'est pas fiable dans Safari mobile)
  const url = query ? `https://m.youtube.com/results?search_query=${encodeURIComponent(query)}` : 'https://m.youtube.com/';
  if (isMobile) {
    if (player.playing) player.toggle();
    if (player.playing) player.el.pause();
    try { await openYouTubeNative(url, { audioOnly: getAudioOnly(), adblock: !isStoreBuild }); } catch (e) { toast('Erreur : ' + e.message); }
  } else {
    window.open(url, '_blank');
  }
}

async function viewYouTube() {
  if (platform === 'electron') { buildElectronYouTube(); return; }
  const a = getAudioOnly();
  view.innerHTML = `<div class="yt-card">
      <div class="big">${I.youtube}</div><h1>YouTube sans pub</h1>
      <p class="sub">Regardez YouTube avec le bloqueur de publicités intégré à Enora.</p>
      <form class="searchbar" id="yt-form"><input id="yt-q" placeholder="Rechercher une vidéo, un clip…" /><button class="btn">Rechercher</button></form>
      <div class="seg"><button data-mode="video" class="${a ? '' : 'active'}">${ic('video', 'Vidéo')}</button><button data-mode="audio" class="${a ? 'active' : ''}">${ic('headphones', 'Audio seul')}</button></div>
      <button class="btn ghost" id="yt-open" style="width:100%">Ouvrir YouTube</button>
      ${platform === 'web' ? '<p class="muted" style="margin-top:16px">Version web : YouTube s\'ouvre dans un nouvel onglet. Le bloqueur de publicités est disponible dans les applications Windows, Android et iPhone.</p>' : ''}
    </div>`;
  view.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { setAudioOnly(b.dataset.mode === 'audio'); render(true); }));
  $('#yt-open').onclick = () => openYouTubeAt();
  $('#yt-form').onsubmit = (e) => { e.preventDefault(); openYouTubeAt({ query: $('#yt-q').value.trim() }); };
}

/* =========================================================================
   Vue : Sites de streaming (liens ajoutés par l'utilisateur)
   ========================================================================= */
const SITES_KEY = 'sonora.sites';
const DEFAULT_SITES = [
  { id: 'arte', name: 'Arte.tv — films, séries, documentaires', url: 'https://www.arte.tv/fr/' },
  { id: 'archive', name: 'Internet Archive — films classiques', url: 'https://archive.org/details/feature_films' },
];
let webOpen = null;     // adresse du site ouvert (Windows)
let webBuilt = false;
let webLoaded = null;

function loadSites() {
  try {
    const s = JSON.parse(localStorage.getItem(SITES_KEY));
    if (Array.isArray(s)) return s;
  } catch (_) {}
  return DEFAULT_SITES.map((x) => ({ ...x }));
}
/** Sites préconfigurés par la publication (GitHub : SONORA_SITES). Toujours affichés, non modifiables. */
function builtInSites() {
  const mine = new Set(loadSites().map((x) => hostOf(x.url)));
  return (BUILD.sites || []).map((x, i) => ({ id: `builtin-${i}`, name: x.name, url: x.url, builtIn: true })).filter((x) => !mine.has(hostOf(x.url)));
}

function saveSites(list, { fromCloud = false } = {}) {
  if (!fromCloud) {
    const before = new Map(loadSites().map((x) => [x.id, x]));
    const now = Date.now();
    list = list.map((x) => {
      const old = before.get(x.id);
      const changed = !old || old.url !== x.url || old.name !== x.name;
      return changed ? { ...x, createdAt: x.createdAt || old?.createdAt || now, updatedAt: now } : { ...x, createdAt: x.createdAt || old?.createdAt || 0, updatedAt: x.updatedAt || old?.updatedAt || 0 };
    });
    const ids = new Set(list.map((x) => x.id));
    for (const id of before.keys()) if (!ids.has(id)) cloud.markDeleted('sites', id);
    cloud.touch();
  }
  try { localStorage.setItem(SITES_KEY, JSON.stringify(list)); } catch (_) {}
}
function normalizeUrl(u) {
  u = String(u || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try { const url = new URL(u); return url.hostname.includes('.') ? url.href : null; } catch (_) { return null; }
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };

function siteForm(site = null) {
  return new Promise((resolve) => {
    const card = modal(`<h3>${site ? 'Modifier le site' : 'Ajouter un site'}</h3>
      <div class="site-form">
        <label>Lien du site</label><input id="s-url" placeholder="https://…" value="${esc(site?.url || '')}" />
        <label>Nom (facultatif)</label><input id="s-name" placeholder="Mon site de films" value="${esc(site?.name || '')}" />
      </div>
      <div class="modal-actions"><button class="btn ghost" id="s-no">Annuler</button><button class="btn" id="s-ok">Enregistrer</button></div>`);
    setTimeout(() => $('#s-url', card).focus(), 50);
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; modalCancel = null; closeModal(); resolve(v); };
    modalCancel = () => { if (!settled) { settled = true; resolve(null); } };
    $('#s-no', card).onclick = () => done(null);
    $('#s-ok', card).onclick = () => {
      const url = normalizeUrl($('#s-url', card).value);
      if (!url) { toast('Lien invalide'); return; }
      done({ id: site?.id || uid(), url, name: $('#s-name', card).value.trim() || hostOf(url) });
    };
  });
}

async function openSite(url) {
  if (player.playing && player.current?.kind !== 'audio') player.toggle();
  if (platform === 'electron') { webOpen = url; go('web', { tab: 'films' }); return; }
  if (isMobile) {
    if (player.playing) player.el.pause(); // le film s'ouvre par-dessus l'application : la musique s'arrête
    try { await openWebNative(url); } catch (e) { toast('Erreur : ' + e.message); }
    return;
  }
  window.open(url, '_blank');
}

/** Plein écran d'une vidéo (films classiques, vidéos du téléphone). Sur iPhone, lecteur vidéo plein écran d'Apple. */
function videoFullscreen() {
  const v = videoElement;
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  if (v.requestFullscreen) v.requestFullscreen().catch(() => { try { v.webkitEnterFullscreen?.(); } catch (_) {} });
  else if (v.webkitEnterFullscreen) { try { v.webkitEnterFullscreen(); } catch (_) {} }
}
$('#np-fs').onclick = videoFullscreen;
videoElement.addEventListener('dblclick', videoFullscreen);

/** Site ouvert en plein écran (ordinateur) : la page occupe tout l'écran, Échap pour revenir. */
function webFullscreen(on) {
  document.body.classList.toggle('web-full', on);
  if (on) {
    document.documentElement.requestFullscreen?.().catch(() => {});
    toast('Plein écran : appuyez sur Échap pour revenir', 3000);
  } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('web-full')) document.body.classList.remove('web-full'); });

function showWebPanel(url) {
  const c = $('#web-container');
  if (!webBuilt) {
    webLoaded = url;
    webBuilt = true;
    c.innerHTML = `<div class="yt-bar">
        <button class="icon-btn" id="w-sites" title="Mes sites">${I.list}</button>
        <button class="icon-btn" id="w-back" title="Retour">${I.chevronLeft}</button>
        <button class="icon-btn" id="w-fwd" title="Suivant">→</button>
        <button class="icon-btn" id="w-reload" title="Recharger">⟳</button>
        <form id="w-form" style="flex:1;display:flex"><input id="w-addr" placeholder="Adresse du site" /></form>
        <button class="icon-btn" id="w-save" title="Ajouter à mes sites">${I.star}</button>
        <button class="icon-btn" id="w-full" title="Plein écran">${I.expand}</button>
        <span class="yt-shield">${I.shield}<span>Publicités et pop-ups bloquées</span></span>
      </div>`;
    const wv = document.createElement('webview');
    wv.setAttribute('partition', 'persist:web');
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', url);
    c.appendChild(wv);
    $('#w-sites').onclick = () => { webOpen = null; go('films'); };
    $('#w-back').onclick = () => { try { if (wv.canGoBack()) wv.goBack(); } catch (_) {} };
    $('#w-fwd').onclick = () => { try { if (wv.canGoForward()) wv.goForward(); } catch (_) {} };
    $('#w-reload').onclick = () => wv.reload();
    $('#w-full').onclick = () => webFullscreen(true);
    $('#w-form').onsubmit = (e) => {
      e.preventDefault();
      const u = normalizeUrl($('#w-addr').value);
      if (u) { webLoaded = u; wv.loadURL(u).catch(() => {}); } else toast('Adresse invalide');
    };
    $('#w-save').onclick = () => {
      let u = '', title = '';
      try { u = wv.getURL(); title = wv.getTitle(); } catch (_) { return; }
      if (!/^https?:/.test(u)) return;
      const list = loadSites();
      if (list.some((x) => hostOf(x.url) === hostOf(u))) { toast('Déjà dans vos sites'); return; }
      list.push({ id: uid(), url: u, name: title || hostOf(u) });
      saveSites(list);
      toast('Ajouté à vos sites');
    };
    $('#w-addr').value = url;
    const syncAddr = () => { try { if (document.activeElement !== $('#w-addr')) $('#w-addr').value = wv.getURL(); } catch (_) {} };
    wv.addEventListener('did-navigate', syncAddr);
    wv.addEventListener('did-navigate-in-page', syncAddr);
    wv.addEventListener('did-fail-load', (e) => {
      if (e.isMainFrame && e.errorCode !== -3) toast('Le site ne répond pas. Vérifiez le lien ou votre connexion.', 5000);
    });
    wv.addEventListener('media-started-playing', () => { if (wv.isAudioMuted && wv.isAudioMuted()) return; if (player.playing) player.el.pause(); });
  }
  if (webLoaded !== url) {
    webLoaded = url;
    $('#w-addr').value = url;
    c.querySelector('webview').loadURL(url).catch(() => {});
  }
}

/** Section « Mes sites de streaming » (affichée dans l'onglet Films). */
function sitesSectionHtml() {
  const sites = [...builtInSites(), ...loadSites()];
  return `
    <form class="searchbar" id="web-go"><input id="web-url" placeholder="Coller un lien : https://…" /><button class="btn">Ouvrir</button></form>
    <button class="btn ghost" id="web-add" style="margin-bottom:16px">${ic('plus', 'Ajouter un site')}</button>
    ${sites.length ? `<div class="list">${sites.map((st) => `
      <div class="row">
        <div class="rc"><img src="https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(hostOf(st.url))}" alt="" onerror="this.remove()"></div>
        <div class="ri" data-site="${esc(st.id)}"><div class="rt ellipsis">${esc(st.name)}${st.builtIn ? '<span class="badge">SONORA</span>' : ''}</div><div class="ra ellipsis">${esc(st.url)}</div></div>
        <div class="acts">
          <button class="icon-btn" data-site-open="${esc(st.id)}" title="Ouvrir">▶</button>
          ${st.builtIn ? '' : `<button class="icon-btn" data-site-edit="${esc(st.id)}" title="Modifier">${I.edit}</button>
          <button class="icon-btn" data-site-del="${esc(st.id)}" title="Supprimer">${I.trash}</button>`}
        </div>
      </div>`).join('')}</div>` : `<div class="empty"><div class="big">${I.globe}</div>Aucun site. Ajoutez un lien avec « Ajouter un site ».</div>`}
`;
}

function bindSites() {
  const byId = (id) => [...builtInSites(), ...loadSites()].find((x) => x.id === id);
  $('#web-go').onsubmit = (e) => {
    e.preventDefault();
    const u = normalizeUrl($('#web-url').value);
    if (u) openSite(u); else toast('Lien invalide');
  };
  $('#web-add').onclick = async () => {
    const site = await siteForm();
    if (!site) return;
    saveSites([...loadSites(), site]);
    render(true);
  };
  view.querySelectorAll('[data-site], [data-site-open]').forEach((b) => (b.onclick = () => {
    const st = byId(b.dataset.site || b.dataset.siteOpen);
    if (st) openSite(st.url);
  }));
  view.querySelectorAll('[data-site-edit]').forEach((b) => (b.onclick = async () => {
    const st = byId(b.dataset.siteEdit);
    const upd = await siteForm(st);
    if (!upd) return;
    saveSites(loadSites().map((x) => (x.id === upd.id ? upd : x)));
    render(true);
  }));
  view.querySelectorAll('[data-site-del]').forEach((b) => (b.onclick = async () => {
    const st = byId(b.dataset.siteDel);
    if (!(await confirmBox(`Retirer « ${st.name} » de vos sites ?`, 'Retirer'))) return;
    saveSites(loadSites().filter((x) => x.id !== st.id));
    render(true);
  }));
}

/** Panneau du site ouvert (Windows) ; sinon retour à l'onglet Films. */
async function viewWeb() {
  if (platform === 'electron' && webOpen) { showWebPanel(webOpen); return; }
  go('films');
}

/* =========================================================================
   Synchronisation du compte (voir cloud.js)
   ========================================================================= */
function localSettingsSnapshot() {
  // updatedAt = 0 sur un appareil où l'on n'a jamais touché aux réglages : ceux du compte s'appliquent alors.
  return { updatedAt: settingsChangedAt(), values: { settings: getSettings(), audioOnly: storedAudioOnly(), ytKey: getUserYtApiKey(), hidden: getHidden(), podcasts: getSubscriptions(), stats: statsData(), profile: getProfile() } };
}

cloud.init({
  async exportLocal() {
    const [favs, pls] = await Promise.all([db.all('favs'), db.all('playlists')]);
    return {
      favs: Object.fromEntries(favs.map((f) => [f.key, { ...f, updatedAt: f.updatedAt || f.addedAt || 0 }])),
      playlists: Object.fromEntries(pls.map((p) => [p.id, { ...p, updatedAt: p.updatedAt || p.createdAt || 0 }])),
      sites: Object.fromEntries(loadSites().map((x) => [x.id, { ...x, updatedAt: x.updatedAt || 0 }])),
      settings: localSettingsSnapshot(),
    };
  },
  async applyLocal(data) {
    const [favs, pls] = await Promise.all([db.all('favs'), db.all('playlists')]);
    for (const f of favs) if (!data.favs[f.key]) await db.del('favs', f.key);
    for (const f of Object.values(data.favs)) await db.put('favs', f);
    for (const p of pls) if (!data.playlists[p.id]) await db.del('playlists', p.id);
    for (const p of Object.values(data.playlists)) await db.put('playlists', p);
    saveSites(Object.values(data.sites).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)), { fromCloud: true });
    const local = localSettingsSnapshot();
    if (data.settings && (data.settings.updatedAt || 0) > (local.updatedAt || 0) && data.settings.values) {
      const v = data.settings.values;
      try {
        localStorage.setItem('sonora.settings', JSON.stringify(v.settings || {}));
        localStorage.setItem(YT_AUDIO_KEY, v.audioOnly ? '1' : '0');
        if (typeof v.ytKey === 'string') setYtApiKey(v.ytKey, { silent: true });
        if (v.hidden && typeof v.hidden === 'object') localStorage.setItem(HIDDEN_KEY, JSON.stringify(v.hidden));
        if (Array.isArray(v.podcasts)) setSubscriptions(v.podcasts);
        if (v.profile?.name && cleanName(v.profile.name)) setProfileName(cleanName(v.profile.name), v.profile.at || 0);
        if (v.stats && typeof v.stats === 'object' && !Object.keys(statsData()).length) setStatsData(v.stats);
        applyEffects();
        localStorage.setItem(SETTINGS_TS_KEY, String(data.settings.updatedAt));
      } catch (_) {}
    }
    await loadState();
    if (!['youtube', 'web'].includes(current.name) && !document.querySelector('#modal:not(.hidden)')) render(true);
  },
});

cloud.onCloud((type, detail) => {
  if (type === 'error' && current.name === 'settings') toast('Synchronisation : ' + (detail?.message || 'erreur'), 4000);
  if (current.name === 'settings' && (type === 'synced' || type === 'status')) render(true);
});

function accountBlockHtml() {
  const fmtDate = (t) => (t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais');
  if (!cloud.isConfigured()) {
    return `<div class="set-block"><h3>Compte et synchronisation</h3>
      <p class="muted">Bientôt : un compte Enora pour retrouver vos favoris, playlists, sites et réglages sur l'ordinateur, Android et l'iPhone.</p>
      <p class="muted small">Le compte n'est pas encore activé dans cette version.</p></div>`;
  }
  const sess = cloud.getSession();
  if (!sess) {
    return `<div class="set-block"><h3>Compte et synchronisation</h3>
      <p class="muted">Connectez-vous avec le même compte sur l'ordinateur, Android et l'iPhone pour retrouver partout vos favoris, playlists, sites et réglages.</p>
      <input class="set-input" id="ac-email" type="email" placeholder="Adresse e-mail" autocomplete="email" />
      <input class="set-input" id="ac-pass" type="password" placeholder="Mot de passe (6 caractères minimum)" autocomplete="current-password" />
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="ac-login">Se connecter</button>
        <button class="btn ghost" id="ac-signup">Créer un compte</button>
        <button class="btn ghost" id="ac-reset">Mot de passe oublié</button>
      </div>
      </div>`;
  }
  return `<div class="set-block"><h3>Compte et synchronisation</h3>
    <p class="muted">Connecté : <b style="color:var(--text)" data-notr>${esc(ensureProfileName())}</b><br><span class="small">Adresse du compte (visible par vous seul) : <span data-notr>${esc(sess.email)}</span></span><br>Dernière synchronisation : ${fmtDate(cloud.lastSync())}</p>
    <p class="muted small">Synchronisés : favoris, playlists, sites de streaming et réglages. Les fichiers hors-ligne restent sur chaque appareil.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" id="ac-sync">${ic('sync', 'Synchroniser maintenant')}</button>
      <button class="btn ghost" id="ac-logout">Se déconnecter</button>
    </div></div>`;
}

function profileBlockHtml() {
  return `<div class="set-block"><h3>Profil</h3>
    <p class="muted">Votre nom d'utilisateur est le seul nom montré aux autres (écoute à plusieurs, partage de score). Votre adresse e-mail n'est jamais affichée. Gardez le nom tiré au hasard, ou choisissez le vôtre.</p>
    <div class="searchbar"><input id="pf-name" maxlength="20" placeholder="Nom d'utilisateur (3 à 20 caractères)" value="${esc(getProfileName())}" autocomplete="off" />
      <button class="btn ghost" id="pf-rand" type="button">${ic('shuffle', 'Au hasard')}</button><button class="btn" id="pf-save" type="button">Enregistrer</button></div>
  </div>`;
}
function bindProfileBlock() {
  const input = $('#pf-name');
  if (!input) return;
  $('#pf-rand').onclick = () => { input.value = randomName(); };
  $('#pf-save').onclick = () => {
    const n = cleanName(input.value);
    if (!n || /@/.test(input.value)) { toast('Choisissez un nom de 3 à 20 caractères (lettres, chiffres), sans adresse e-mail.', 4500); return; }
    setProfileName(n);
    markSettingsChanged(); cloud.touch();
    toast(`Nom d'utilisateur enregistré : ${n}`);
    render(true);
  };
}

function bindAccountBlock() {
  const val = (id) => ($('#' + id)?.value || '').trim();
  const busy = (btn, on) => { if (btn) { btn.disabled = on; } };
  const fbSave = $('#fb-save');
  if (fbSave) fbSave.onclick = () => {
    if (!val('fb-key') || !val('fb-pid')) { toast('Renseignez les deux champs'); return; }
    cloud.setConfig(val('fb-key'), val('fb-pid'));
    toast('Configuration enregistrée');
    render(true);
  };
  const fbReset = $('#fb-reset');
  if (fbReset) fbReset.onclick = (e) => { e.preventDefault(); cloud.setConfig('', ''); render(true); };
  const run = async (btn, fn, okMsg) => {
    busy(btn, true);
    try {
      await fn();
      if (okMsg) toast(okMsg);
      render(true);
    } catch (e) {
      toast(e.message || 'Erreur', 4500);   // on garde le formulaire tel quel pour corriger
      busy(btn, false);
    }
  };
  const login = $('#ac-login');
  if (login) login.onclick = () => run(login, () => cloud.signIn(val('ac-email'), $('#ac-pass').value), 'Connecté : vos données sont synchronisées');
  const signup = $('#ac-signup');
  if (signup) signup.onclick = () => run(signup, () => cloud.signUp(val('ac-email'), $('#ac-pass').value), 'Compte créé et synchronisé');
  const reset = $('#ac-reset');
  if (reset) reset.onclick = () => {
    if (!val('ac-email')) { toast('Entrez votre adresse e-mail'); return; }
    run(reset, () => cloud.resetPassword(val('ac-email')), 'E-mail de réinitialisation envoyé');
  };
  const sync = $('#ac-sync');
  if (sync) sync.onclick = () => run(sync, () => cloud.syncNow(), 'Synchronisé');
  const logout = $('#ac-logout');
  if (logout) logout.onclick = async () => {
    if (!(await confirmBox('Se déconnecter ? Vos données restent sur cet appareil.', 'Se déconnecter'))) return;
    cloud.signOut();
    render(true);
  };
}

/* =========================================================================
   Mises à jour
   ========================================================================= */
const isStoreBuild = BUILD.channel === 'play';
let pendingUpdate = null;   // { version, url } ou { version, ready: true } (Windows automatique)

function updateBanner() {
  let bar = $('#update-bar');
  if (!pendingUpdate) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'update-bar';
    bar.className = 'update-bar';
    document.body.appendChild(bar);
  }
  const u = pendingUpdate;
  bar.innerHTML = u.web
    ? `<span>Une nouvelle version d'Enora est disponible.</span><button class="btn" id="up-go">Recharger</button><button class="icon-btn" id="up-x" title="Plus tard">${I.close}</button>`
    : u.ready
    ? `<span>Enora ${esc(u.version)} est prête.</span><button class="btn" id="up-go">Redémarrer et installer</button><button class="icon-btn" id="up-x" title="Plus tard">${I.close}</button>`
    : u.downloading
      ? `<span>Téléchargement d'Enora ${esc(u.version)}…</span><button class="icon-btn" id="up-x" title="Masquer">${I.close}</button>`
      : `<span>Nouvelle version : Enora ${esc(u.version)}</span><button class="btn" id="up-go">Mettre à jour</button><button class="icon-btn" id="up-x" title="Plus tard">${I.close}</button>`;
  const go = $('#up-go', bar);
  if (go) go.onclick = () => {
    if (u.ready) { window.sonora.installUpdate(); return; }
    if (u.web) { u.worker?.postMessage('skipWaiting'); return; }
    window.open(u.url, '_blank');
    toast(platform === 'android' ? 'Ouvrez le fichier téléchargé pour installer la mise à jour.' : platform === 'ios' ? 'Téléchargez Enora.ipa puis réinstallez-le avec Sideloadly.' : 'Téléchargement de la nouvelle version…', 6000);
  };
  $('#up-x', bar).onclick = () => { if (!u.ready && !u.downloading) skipVersion(u.version); pendingUpdate = null; updateBanner(); };
  makeDraggable(bar);
}

/** Le bandeau peut être déplacé en le faisant glisser (sauf sur ses boutons). */
function makeDraggable(el) {
  if (el.dataset.drag) return;
  el.dataset.drag = '1';
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    const move = (ev) => {
      const x = Math.min(window.innerWidth - r.width - 4, Math.max(4, ev.clientX - dx));
      const y = Math.min(window.innerHeight - r.height - 4, Math.max(4, ev.clientY - dy));
      Object.assign(el.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
    };
    const up = () => { el.classList.remove('dragging'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

/** Version web (PWA) : service worker pour l'installation et les mises à jour. */
function registerServiceWorker() {
  if (platform !== 'web' || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (worker) => { pendingUpdate = { web: true, worker }; updateBanner(); };
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 3600 * 1000);
  }).catch(() => {});
}

async function startUpdateChecks() {
  registerServiceWorker();
  if (platform === 'electron' && window.sonora?.onUpdate) {
    window.sonora.onUpdate((info) => {
      pendingUpdate = { version: info.version, ready: info.state === 'ready', downloading: info.state === 'downloading' };
      updateBanner();
    });
    const infoApp = await window.sonora.appInfo().catch(() => ({}));
    if (infoApp.autoUpdate) return; // l'installateur se met à jour tout seul
  }
  const run = async () => {
    try { const u = await checkForUpdate(); if (u) { pendingUpdate = u; updateBanner(); } } catch (_) {}
  };
  setTimeout(run, 6000);
  setInterval(run, 6 * 3600 * 1000);
}

function updatesBlockHtml() {
  const releases = BUILD.repo ? `https://github.com/${BUILD.repo}/releases/latest` : '';
  const others = platform === 'web' && releases
    ? `<p class="muted" style="margin-top:10px">Applications à installer : <a href="${releases}" target="_blank" rel="noopener" style="color:var(--accent2)">Windows, Android et iPhone sur GitHub</a>.</p>`
    : '';
  const where = platform === 'web' ? 'Version web : mise à jour automatique à chaque ouverture.' : isStoreBuild ? 'Les mises à jour arrivent automatiquement par le Play Store.'
    : !BUILD.repo ? 'Mises à jour : publiez Enora sur GitHub pour les activer (voir README).'
      : platform === 'electron' ? 'Les nouvelles versions publiées sur GitHub sont téléchargées et installées automatiquement (version installée).'
        : 'Enora vérifie GitHub et vous propose les nouvelles versions.';
  return `<div class="set-block"><h3>Version et mises à jour</h3>
    <p class="muted">Enora ${esc(currentVersion())} · ${esc(where)}</p>
    ${!isStoreBuild && BUILD.repo && platform !== 'web' ? '<button class="btn ghost" id="up-check">Rechercher une mise à jour</button>' : ''}${others}</div>`;
}

function bindUpdatesBlock() {
  const b = $('#up-check');
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    try {
      if (platform === 'electron') {
        const r = await window.sonora.checkUpdate();
        if (r.auto) { toast(r.version && r.version !== currentVersion() ? `Téléchargement de la version ${r.version}…` : 'Enora est à jour'); return; }
      }
      const u = await checkForUpdate({ force: true });
      if (u) { pendingUpdate = u; updateBanner(); } else toast('Enora est à jour');
    } catch (e) { toast('Vérification impossible : ' + e.message); } finally { b.disabled = false; }
  };
}

/* =========================================================================
   Vue : Réglages
   ========================================================================= */
const QUALITY_OPTS = [
  ['low', 'Économie', '64 kbit/s · peu de données'],
  ['normal', 'Normale', 'MP3 VBR · 128 à 256 kbit/s'],
  ['high', 'Très haute', 'Sans perte (FLAC) si disponible'],
];

/** Version web : le bon bloqueur à installer selon l'appareil (Enora ne peut pas bloquer elle-même dans un navigateur). */
function webAdTipHtml() {
  const ua = navigator.userAgent;
  const repo = `https://github.com/${BUILD.repo || 'Geld237/sonora'}/releases/latest`;
  if (/iPhone|iPad|iPod/.test(ua)) return `<p>Sur iPhone : installez <a href="https://apps.apple.com/app/ublock-origin-lite/id6745342698" target="_blank" rel="noopener">uBlock Origin Lite</a> (gratuit), activez-le dans Réglages → Apps → Safari → Extensions, puis ouvrez Enora dans Safari.</p>`;
  if (/Android/.test(ua)) return `<p>Sur Android : installez <a href="${repo}" target="_blank" rel="noopener">l'application Enora</a> (bloqueur intégré), ou ouvrez ce site dans Firefox avec l'extension uBlock Origin.</p>`;
  return `<p>Sur ordinateur : installez <a href="${repo}" target="_blank" rel="noopener">l'application Enora</a> (bloqueur intégré), ou ajoutez l'extension uBlock Origin à votre navigateur.</p>`;
}
const AD_TIP_KEY = 'sonora.adtip.closed';

let settingsTab = 'account';
const SETTINGS_TABS = [['account', 'Compte'], ['look', 'Apparence'], ['play', 'Lecture'], ['sources', 'Sources'], ['data', 'Données'], ['about', 'Infos']];
const settingsTabsHtml = () => `<div class="seg set-tabs">${SETTINGS_TABS.map(([k, l]) => `<button data-stab="${k}" class="${settingsTab === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
const SETTINGS_BLOCKS = {
  'Compte et synchronisation': 'account', 'Profil': 'account',
  'Apparence et langue': 'look',
  'Lecture': 'play', 'Qualité audio': 'play', 'Égaliseur': 'play', 'Films': 'play',
  'Musique': 'sources', 'Bloqueur de publicités': 'sources', 'YouTube': 'sources', 'Mes sites (Films & TV)': 'sources',
};
function viewSettings() {
  if (settingsTab === 'about') { viewAbout(); return; }
  const st = getSettings();
  const opts = (name, list) => `<div class="opts">${list.map(([v, l, d]) => `<button class="opt ${st[name] === v ? 'active' : ''}" data-set="${name}" data-val="${v}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>`;
  const used = state.media.reduce((n, m) => n + (m.size || 0), 0);
  view.innerHTML = `<h1>Réglages</h1><p class="sub">Les réglages sont enregistrés sur cet appareil et synchronisés avec votre compte.</p>
    ${settingsTabsHtml()}
    ${accountBlockHtml()}
    ${profileBlockHtml()}

    <div class="set-block"><h3>Apparence et langue</h3>
      <div class="set-row">Thème</div>
      ${opts('theme', [['auto', 'Automatique', 'Suit le réglage de l\'appareil'], ['dark', 'Sombre', ''], ['light', 'Clair', '']])}
      <div class="set-row">Langue</div>
      <select id="set-lang" class="set-input" style="max-width:340px">
        <option value="auto" ${st.lang === 'auto' ? 'selected' : ''}>Automatique (langue de l'appareil)</option>
        ${LANGS.map(([c, n]) => `<option value="${c}" ${st.lang === c ? 'selected' : ''} data-notr>${n}</option>`).join('')}
      </select>
      <p class="muted small" style="margin-top:8px">Dix langues. Les traductions peuvent être améliorées par tous : voir les fichiers i18n du projet.</p>
    </div>

    <div class="set-block"><h3>Lecture</h3>
      <div class="set-row">Lecture continue</div>
      ${opts('autoRadio', [['on', 'Activée', 'À la fin d\'une liste, des titres proches s\'enchaînent'], ['off', 'Désactivée', 'La lecture s\'arrête à la fin de la liste']])}
      <div class="set-row">Paroles automatiques</div>
      ${opts('autoLyrics', [['on', 'Activées', 'Affichées et synchronisées quand elles existent (LRCLIB)'], ['off', 'Désactivées', 'Seulement vos fichiers .lrc']])}
      <div class="set-row">Précharger les titres suivants</div>
      <p class="muted small">Évite les coupures : les prochains titres Audius, Internet Archive et podcasts sont chargés pendant l'écoute, gardés en mémoire puis effacés. Désactivé en économie de données. Impossible pour YouTube, dont les règles l'interdisent.</p>
      ${opts('prefetch', [['0', 'Désactivé', ''], ['2', '2 titres', ''], ['3', '3 titres', ''], ['5', '5 titres', '']])}
      <div class="set-row">Économie de données</div>
      ${opts('dataSaver', [['auto', 'Automatique', 'Sur réseau mobile : audio seul et qualité légère'], ['on', 'Toujours', 'Audio seul et qualité légère'], ['off', 'Jamais', '']])}
      ${dataSaverActive() ? '<p class="muted small" style="margin-top:10px">Économie de données active en ce moment.</p>' : ''}
    </div>

    <div class="set-block"><h3>Mes sites (Films &amp; TV)</h3>
      <p class="muted">Ajoutez, modifiez ou supprimez les sites qui apparaissent dans l'onglet Films &amp; TV. Ils sont synchronisés avec votre compte.</p>
      ${sitesSectionHtml()}
    </div>

    <div class="set-block"><h3>Qualité audio</h3>
      <p class="muted">Pour la musique libre. Une qualité plus haute utilise plus de données et d'espace.</p>
      <div class="set-row">Streaming</div>${opts('streamQuality', QUALITY_OPTS)}
      <div class="set-row">Téléchargements (hors-ligne)</div>${opts('downloadQuality', QUALITY_OPTS)}
      <p class="muted small" style="margin-top:12px">Les titres déjà téléchargés gardent leur qualité. Supprimez-les puis retéléchargez-les pour changer.</p>
    </div>

    <div class="set-block"><h3>Musique</h3>
      <div class="set-row">Compilations et mix</div>
      ${opts('showMixes', [['off', 'Masqués', 'Seulement les titres à l\'unité'], ['on', 'Affichés', 'Compilations, mix et vidéos de plus de 10 minutes']])}
      <p class="muted small" style="margin-top:12px">Sources de l'onglet Musique : les clips (lecteur officiel de YouTube) et les artistes indépendants (Audius).</p>
    </div>

    <div class="set-block"><h3>Bloqueur de publicités</h3>
      ${platform === 'web'
        ? `<p class="muted">Un site web n'a pas le droit de bloquer les publicités d'un autre site : dans cette version web, celles de YouTube et des sites de films ne peuvent pas être retirées par Enora.</p>${webAdTipHtml()}`
        : `<p class="muted">Actif dans l'application pour YouTube et vos sites de films : serveurs publicitaires bloqués, emplacements masqués, pop-ups refusées.${platform === 'ios' ? '' : ' Il s\'appuie sur les listes de filtres EasyList et uBlock Origin, mises à jour automatiquement.'}</p>
           <p class="muted small" id="adblock-status"></p>`}
    </div>

    <div class="set-block"><h3>YouTube</h3>
      <p class="muted">La qualité des titres YouTube est réglée automatiquement par le lecteur officiel de YouTube selon votre connexion. Vous pouvez la changer pendant la lecture avec l'icône Réglages du lecteur, en mode vidéo.</p>
      <div class="set-row">Affichage par défaut</div>
      ${(() => { const a = storedAudioOnly(); return `<div class="opts"><button class="opt ${a ? '' : 'active'}" data-yt-audio="0"><b>Vidéo</b><span>Le clip est affiché</span></button><button class="opt ${a ? 'active' : ''}" data-yt-audio="1"><b>Audio seul</b><span>Seulement le son</span></button></div>`; })()}
      <div class="set-row">Source des titres</div>
      <p class="muted">${getUserYtApiKey() ? 'API officielle YouTube (votre clé).' : hasBuiltInYtKey() ? 'API officielle YouTube.' : 'Mode sans clé.'}</p>
      <details class="yt-settings" style="margin-top:8px">
        <summary>Utiliser ma propre clé API YouTube (facultatif)</summary>
        <input id="yt-key" placeholder="Collez votre clé API YouTube (AIza…)" value="${esc(getUserYtApiKey())}" />
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="yt-key-save">Enregistrer</button><button class="btn ghost" id="yt-key-del">Supprimer ma clé</button></div>
        <ol>
          <li>console.cloud.google.com → créez un projet.</li>
          <li>« API et services » → « Bibliothèque » → « YouTube Data API v3 » → « Activer ».</li>
          <li>« Identifiants » → « Créer des identifiants » → « Clé API », puis collez-la ici.</li>
        </ol>
      </details>
      <div class="set-row">Navigateur YouTube</div>
      <p class="muted small">YouTube complet, avec le bloqueur de publicités.</p>
      <button class="btn ghost" id="open-yt">${ic('youtube', 'Ouvrir YouTube sans publicité')}</button>
      <div class="set-row">Diagnostic</div>
      <p class="muted">Si la musique en ligne ne se charge pas, lancez ce test et envoyez une capture d'écran du résultat.</p>
      <button class="btn ghost" id="yt-diag">Diagnostic YouTube</button>
      <div id="yt-diag-out" class="diag"></div>
    </div>

    <div class="set-block"><h3>Égaliseur</h3>
      <p class="muted">Pour vos fichiers et les titres téléchargés. Les radios et YouTube gardent leur son d'origine : les navigateurs ne permettent pas de modifier le son des autres sites.</p>
      <div class="opts">${Object.entries(EQ_PRESETS).map(([k, p]) => `<button class="opt ${st.eq === k ? 'active' : ''}" data-set="eq" data-val="${k}"><b>${p.label}</b></button>`).join('')}</div>
      <div class="set-row">Normalisation du volume</div>
      ${opts('normalize', [['off', 'Désactivée', 'Son d\'origine'], ['on', 'Activée', 'Tous les titres au même niveau']])}
      <div class="set-row">Fondu enchaîné</div>
      <p class="muted small">Le titre suivant commence pendant que le précédent se termine (fichiers de votre appareil).</p>
      ${opts('crossfade', [['0', 'Désactivé', ''], ['3', '3 secondes', ''], ['6', '6 secondes', ''], ['10', '10 secondes', '']])}
    </div>

    <div class="set-block"><h3>Sauvegarde</h3>
      <p class="muted">Enregistrez vos favoris, playlists, sites, réglages et historique dans un fichier, pour les garder ou les transférer sans compte.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="bk-export">Exporter une sauvegarde</button><button class="btn ghost" id="bk-import">Restaurer une sauvegarde</button></div>
      <input id="bk-file" type="file" accept=".json,application/json" class="hidden" />
    </div>

    <div class="set-block"><h3>Films</h3>
      <div class="set-row">Téléchargements</div>
      ${opts('filmDownload', [['light', 'Légère', 'Fichier plus petit (recommandé sur iPhone)'], ['high', 'Haute', 'Meilleure image, fichier plus gros']])}
    </div>

    ${(() => { const n = Object.keys(getHidden()).length; return `<div class="set-block"><h3>Titres retirés</h3>
      <p class="muted">${n ? `${n} titre(s) retiré(s) des résultats avec le bouton « − ».` : 'Aucun titre retiré. Le bouton « − » à côté d\'un titre le retire des résultats.'} Astuce : dans la recherche, ajoutez <b>-mot</b> pour exclure un mot (ex. <i>makossa -live</i>).</p>
      ${n ? '<button class="btn ghost" id="unhide-all">Tout réafficher</button>' : ''}</div>`; })()}

    <div class="set-block"><h3>Stockage</h3>
      <p class="muted">${state.media.length} élément(s) hors-ligne · ${fmtSize(used)} utilisés sur cet appareil.</p>
      <button class="btn ghost" id="set-lib">Gérer dans la Bibliothèque</button>
    </div>

    ${updatesBlockHtml()}

    <div class="set-block"><h3>À propos</h3>
      <p class="muted">Enora ${esc(currentVersion())} · Sans publicité · Sources : YouTube (lecteur officiel), Internet Archive, Radio Browser, vos fichiers.</p>
    </div>`;

  const back = $('#back');
  if (back) back.onclick = () => go('library');
  bindAccountBlock();
  bindProfileBlock();
  bindUpdatesBlock();
  // Onglets : chaque bloc est rangé d'après son titre
  view.querySelectorAll('.set-block').forEach((b) => { b.classList.toggle('hidden', (SETTINGS_BLOCKS[b.querySelector('h3')?.textContent.trim()] || 'data') !== settingsTab); });
  view.querySelectorAll('[data-stab]').forEach((b) => (b.onclick = () => { settingsTab = b.dataset.stab; render(); }));
  $('#open-yt').onclick = () => go('youtube');
  window.sonora?.adblockInfo?.().then((i) => {
    const el = $('#adblock-status');
    if (!el || !i) return;
    el.textContent = i.engine === 'listes'
      ? `Listes de filtres à jour du ${new Date(i.updatedAt).toLocaleDateString('fr-FR')} · ${i.blocked} publicité(s) bloquée(s) depuis le lancement`
      : `Liste intégrée active (les listes complètes se chargent à la prochaine connexion) · ${i.blocked} publicité(s) bloquée(s) depuis le lancement`;
  }).catch(() => {});
  $('#set-lang').onchange = (e) => { setSetting('lang', e.target.value); cloud.touch(); applyEffects(); render(true); };
  $('#bk-export').onclick = exportBackup;
  $('#bk-import').onclick = () => $('#bk-file').click();
  $('#bk-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); };
  const ua = $('#unhide-all');
  if (ua) ua.onclick = () => { setHidden({}); toast('Tous les titres sont réaffichés'); render(true); };
  bindSites();
  const afterKey = () => { if (cache.music?.yt) cache.music.yt.items = null; cloud.touch(); render(true); };
  $('#yt-key-save').onclick = () => { setYtApiKey($('#yt-key').value); toast(getUserYtApiKey() ? 'Clé enregistrée : API officielle activée' : 'Clé vide'); afterKey(); };
  $('#yt-key-del').onclick = () => { setYtApiKey(''); toast('Clé supprimée'); afterKey(); };
  $('#yt-diag').onclick = async () => {
    const out = $('#yt-diag-out'), btn = $('#yt-diag');
    btn.disabled = true; out.innerHTML = '<p class="muted">Test en cours (jusqu\'à 30 secondes)…</p>';
    try {
      const rows = await ytDiagnostic();
      out.innerHTML = `<p class="muted">Enora ${esc(currentVersion())} · ${esc(navigator.platform || '')}</p>` + rows.map((r) =>
        `<div class="diag-row ${r.ok ? 'ok' : r.ok === false ? 'ko' : ''}"><b>${r.ok ? 'OK' : r.ok === false ? 'Échec' : '—'}</b><span>${esc(r.name)}</span><small>${esc(r.detail)}</small></div>`).join('');
    } catch (e) { out.innerHTML = `<p class="muted">Erreur : ${esc(e.message || e)}</p>`; }
    btn.disabled = false;
  };
  view.querySelectorAll('[data-set]').forEach((b) => (b.onclick = () => {
    setSetting(b.dataset.set, b.dataset.val);
    applyEffects();
    if (b.dataset.set === 'dataSaver') updateNowPlaying();
    cloud.touch();
    // Les albums déjà affichés seront rechargés avec la nouvelle qualité
    toast('Réglage enregistré');
    render(true);
  }));
  view.querySelectorAll('[data-yt-audio]').forEach((b) => (b.onclick = () => { setAudioOnly(b.dataset.ytAudio === '1'); updateNowPlaying(); render(true); }));
  $('#set-lib').onclick = () => { libTab = 'offline'; go('library'); };
}

/* =========================================================================
   Vue : Infos (le projet et son auteur)
   ========================================================================= */
function viewAbout() {
  const repo = BUILD.repo || 'Geld237/sonora';
  view.innerHTML = `<h1>Réglages</h1>${settingsTabsHtml()}
    <div class="about-hero"><span class="logo">${I.logo}</span>
      <div><h1>Enora</h1><div class="muted">Version ${esc(currentVersion())} · Musique, films et radio, sans publicité</div></div>
    </div>

    <div class="set-block about-block"><h3>D'où vient le nom Enora ?</h3>
      <p>Enora est un prénom breton. C'est la forme bretonne d'Honora, du latin « honor » : l'honneur. Il a été porté par sainte Enora, au VIe siècle, épouse de saint Efflam, présente dans les récits et les chants traditionnels de Bretagne.</p>
      <p>Le nom a été choisi pour sa sonorité claire et musicale, et pour ce qu'il dit du projet : faire honneur à la musique et à celles et ceux qui la créent. Le logo est une note de musique dont la tête dessine un « e », l'initiale d'Enora.</p>
    </div>

    <div class="set-block about-block"><h3>Pourquoi Enora ?</h3>
      <p>Écouter de la musique et regarder des films ne devrait pas se faire au milieu des publicités, ni dépendre d'un seul appareil.
      Enora réunit en une seule application la musique récente de chaque pays et de chaque style, les films, des milliers de radios
      et vos propres fichiers, sur l'ordinateur, Android et l'iPhone.</p>
      <p>Le projet s'appuie uniquement sur des sources légales : le lecteur officiel de YouTube, les œuvres du domaine public d'Internet Archive,
      les flux publics des radios, et vos fichiers personnels. Les artistes restent ainsi rémunérés par les plateformes qui diffusent leurs œuvres.</p>
    </div>

    <div class="about-grid">
      <div class="set-block about-block"><h3>Ce que fait l'application</h3>
        <ul>
          <li>Tendances, nouveautés, styles musicaux et suggestions « Pour vous »</li>
          <li>Paroles synchronisées, radio d'un titre et écoute à plusieurs</li>
          <li>Podcasts avec reprise de lecture</li>
          <li>Blind test musical</li>
          <li>Films classiques gratuits et vos sites de streaming</li>
          <li>Plus de 40 000 radios du monde entier</li>
          <li>Bibliothèque hors-ligne, favoris et playlists</li>
          <li>Compte pour tout synchroniser entre vos appareils</li>
          <li>Bloqueur de publicités et de pop-ups</li>
        </ul>
      </div>
      <div class="set-block about-block"><h3>Comment elle est faite</h3>
        <ul>
          <li>Un seul code (HTML, CSS, JavaScript) pour toutes les plateformes</li>
          <li>Windows : Electron · Android et iPhone : Capacitor</li>
          <li>Version web installable (PWA) sur GitHub Pages</li>
          <li>Compte et synchronisation : Firebase</li>
          <li>Publication et mises à jour automatiques avec GitHub Actions</li>
        </ul>
      </div>
    </div>

    <div class="set-block about-block" style="margin-top:14px"><h3>Auteur</h3>
      <div class="author"><div class="av">G</div>
        <div><b style="color:var(--text)">Geld237</b><br>
          <a href="https://github.com/Geld237" target="_blank" rel="noopener">github.com/Geld237</a> ·
          <a href="https://github.com/${esc(repo)}" target="_blank" rel="noopener">code source du projet</a></div>
      </div>
    </div>

    <div class="set-block about-block"><h3>Sources et remerciements</h3>
      <p>YouTube (lecteur officiel et API YouTube Data) · Internet Archive (films et musique du domaine public) · Audius (artistes indépendants) · Radio Browser (annuaire libre des radios) · LRCLIB (paroles) · annuaire de podcasts d'Apple · Firebase (comptes).
      Enora n'est affiliée à aucun de ces services.</p>
    </div>`;
  view.querySelectorAll('[data-stab]').forEach((b) => (b.onclick = () => { settingsTab = b.dataset.stab; render(); }));
}

/* =========================================================================
   Mini-lecteur et lecteur plein écran
   ========================================================================= */
const npSheet = $('#np');
function openNowPlaying() { if (player.current) { npSheet.classList.remove('hidden'); updateNowPlaying(); setTimeout(placeYtHost, 320); } }
function closeNowPlaying() { npSheet.classList.add('hidden'); placeYtHost(); }

/** Le lecteur YouTube reste toujours dans la page (pour continuer à jouer) : on le place sur l'emplacement du lecteur plein écran, sinon hors de l'écran. */
function placeYtHost() {
  const host = $('#yt-host');
  const slot = $('#np-yt-slot');
  const show = !npSheet.classList.contains('hidden') && !slot.classList.contains('hidden');
  if (show) {
    const r = slot.getBoundingClientRect();
    host.classList.remove('offscreen');
    Object.assign(host.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  } else {
    host.classList.add('offscreen');
    host.removeAttribute('style');
  }
}
npSheet.addEventListener('scroll', placeYtHost);
npSheet.addEventListener('animationend', placeYtHost);
window.addEventListener('resize', placeYtHost);
// Clip YouTube : vidéo ou audio seul, au choix dans le lecteur
document.querySelectorAll('[data-npm]').forEach((b) => (b.onclick = () => {
  const audio = b.dataset.npm === 'audio';
  if (!audio && dataSaverActive()) { toast('Économie de données active : audio seul. Changez-la dans Réglages → Lecture.', 4500); return; }
  if (audio === getAudioOnly()) return;
  setAudioOnly(audio);
  updateNowPlaying();
  toast(audio ? 'Audio seul' : 'Vidéo affichée');
}));

$('#mini-open').onclick = () => { if (Date.now() - swipedAt > 500) openNowPlaying(); }; // pas d'ouverture juste après un glissement
$('#np-close').onclick = closeNowPlaying;
// Dans un salon, les commandes d'un invité deviennent des demandes à l'hôte (si celui-ci l'a autorisé)
const roomGuest = () => { const r = currentRoom(); return !!r && !r.host; };
const ROOM_SAID = { add: 'Ajouté à la file du salon', next: 'Sera joué ensuite dans le salon', play: 'Demande envoyée : lecture dans le salon', toggle: 'Demande envoyée à l\'hôte', skip: 'Demande envoyée : titre suivant' };
async function roomAsk(type, track = null) {
  if (!guestCan(type)) { toast(type === 'toggle' || type === 'skip' ? 'Dans ce salon, seul l\'hôte pilote la lecture.' : 'Dans ce salon, seul l\'hôte choisit les titres.', 3500); return; }
  try { await sendRequest(type, track); toast(ROOM_SAID[type]); } catch (e) { toast(e.message || String(e), 3500); }
}
const ctl = (type, fn) => () => (roomGuest() ? roomAsk(type) : fn());
$('#mini-play').onclick = ctl('toggle', () => player.toggle());
$('#np-play').onclick = ctl('toggle', () => player.toggle());
$('#mini-next').onclick = ctl('skip', () => player.next());
$('#np-next').onclick = ctl('skip', () => player.next());
$('#mini-prev').onclick = () => player.prev();
$('#np-prev').onclick = () => player.prev();
/** Glisser vers la gauche = titre suivant, vers la droite = titre précédent (barre de lecture et lecteur plein écran). */
function swipeToSkip(el) {
  let x0 = 0, y0 = 0, t0 = 0, moved = false;
  el.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); moved = false; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const dx = e.touches[0].clientX - x0;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.touches[0].clientY - y0)) { moved = true; el.style.transform = `translateX(${Math.max(-70, Math.min(70, dx * 0.5))}px)`; el.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 300)); }
  }, { passive: true });
  const end = (e) => {
    el.style.transform = ''; el.style.opacity = '';
    if (!moved) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(t.clientY - y0) * 1.5 || Date.now() - t0 > 900 || !player.current) return;
    swipedAt = Date.now();
    if (dx < 0) ctl('skip', () => player.next())(); else if (!roomGuest()) player.prev();
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', () => { el.style.transform = ''; el.style.opacity = ''; });
}
let swipedAt = 0;
for (const sel of ['#mini-open', '.np-meta', '#np-cover']) { const el = $(sel); if (el) swipeToSkip(el); }
$('#np-shuffle').onclick = () => player.toggleShuffle();
$('#np-repeat').onclick = () => player.cycleRepeat();
$('#mini-vol').oninput = (e) => player.setVolume(+e.target.value);
$('#np-range').oninput = (e) => player.seek(+e.target.value / 1000);
$('#np-sleep').onchange = (e) => {
  player.setSleep(e.target.value);
  if (e.target.value !== '0') toast(e.target.value === 'end' ? 'Arrêt à la fin du titre' : `Arrêt dans ${e.target.value} min`);
};
$('#np-fav').onclick = () => { const t = player.current; if (t) toggleFav(t.live ? 'radio' : 'track', t.key, t).then(() => current.name === 'library' && render(true)); };
$('#np-addpl').onclick = () => { const t = player.current; if (t && !t.live) addToPlaylist(t); };
$('#np-radio').onclick = () => startRadio(player.current);
$('#np-info').onclick = () => openTrackInfo(player.current);
$('#np-room').onclick = openRoomModal;
$('#np-queue').addEventListener('click', (e) => { const r = e.target.closest('[data-q]'); if (r) player.jump(+r.dataset.q); });

function updateNowPlaying() {
  const t = player.current;
  const mini = $('#mini');
  mini.classList.toggle('hidden', !t);
  document.body.classList.toggle('no-mini', !t);
  if (!t) return;
  const cover = t.cover || (t.kind === 'video' ? FALLBACK_VIDEO : FALLBACK_AUDIO);
  $('#mini-cover').src = cover;
  $('#mini-cover').onerror = function () { this.src = FALLBACK_AUDIO; };
  $('#mini-title').textContent = t.title;
  $('#mini-artist').textContent = t.artist || '';
  $('#np-cover').src = cover;
  $('#np-cover').onerror = function () { this.src = FALLBACK_AUDIO; };
  $('#np-title').textContent = t.title;
  $('#np-artist').textContent = t.artist || '';
  const isVideo = t.kind === 'video';
  const isYt = t.kind === 'youtube';
  const showYt = isYt && !getAudioOnly();
  videoElement.classList.toggle('hidden', !isVideo);
  $('#np-fs').classList.toggle('hidden', !isVideo); // vidéos YouTube : le bouton plein écran est dans leur lecteur
  $('#np-yt-slot').classList.toggle('hidden', !showYt);
  $('#np-cover').classList.toggle('hidden', isVideo || showYt);
  $('#np-mode').classList.toggle('hidden', !isYt);
  $('#np-mode').previousElementSibling.classList.toggle('hidden', isYt);
  document.querySelectorAll('[data-npm]').forEach((b) => b.classList.toggle('active', (b.dataset.npm === 'audio') === getAudioOnly()));
  requestAnimationFrame(placeYtHost);
  $('#np-shuffle').classList.toggle('on', player.shuffle);
  $('#np-repeat').classList.toggle('on', player.repeat !== 'off');
  $('#np-repeat').innerHTML = player.repeat === 'one' ? I.repeatOne : I.repeat;
  $('#np-fav').innerHTML = isFav(t.key) ? ic('heartFill', 'Favori') : ic('heart', 'Favori');
  $('#np-fav').classList.toggle('on', isFav(t.key));
  $('#np-addpl').classList.toggle('hidden', !!t.live);
  $('#np-radio').classList.toggle('hidden', !!t.live || t.origin === 'podcast' || t.kind === 'video');
  $('#np-info').classList.toggle('hidden', !!t.live);
  $('#np-queue').innerHTML = player.queue.map((q, i) => `
    <div class="row ${i === player.index ? 'playing' : ''}" data-q="${i}" style="cursor:pointer">
      <div class="rc"><img src="${esc(q.cover || FALLBACK_AUDIO)}" onerror="this.src='${FALLBACK_AUDIO}'"></div>
      <div class="ri"><div class="rt ellipsis">${esc(q.title)}</div><div class="ra ellipsis">${esc(q.artist || '')}</div></div>
    </div>`).join('');
  updateState();
  updateTime();
}

function updateState() {
  const icon = player.playing ? I.pause : I.play;
  $('#mini-play').innerHTML = icon;
  $('#np-play').innerHTML = icon;
}

/* ---------- Paroles (fichiers .lrc de l'utilisateur) ---------- */
let lyricsState = { key: null, timed: false, lines: [], active: -1 };
function currentMedia() {
  const t = player.current;
  const id = t && (t.mediaId || player.offlineIndex.get(t.key));
  return id ? state.media.find((m) => m.id === id) : null;
}
const lyricsOn = () => getSettings().lyricsShow !== 'off';
/** Place des paroles sur grand écran : à droite du lecteur (side) ou en dessous (below). */
function applyLyricsLayout() {
  const box = $('#np-lyrics');
  const visible = lyricsOn() && !box.classList.contains('hidden');
  npSheet.classList.toggle('lyr-side', visible && getSettings().lyricsPos !== 'below');
  const b = $('#np-lyr-toggle');
  b.classList.toggle('on', lyricsOn());
  b.innerHTML = `${lyricsOn() ? I.check : ''}<span>Paroles</span>`;
  setTimeout(placeYtHost, 0);
}
function setLyrics(key, raw, source = '') {
  const box = $('#np-lyrics');
  const p = parseLyrics(raw);
  lyricsState = { key, timed: p.timed, lines: p.lines, active: -1, raw, source };
  const side = getSettings().lyricsPos !== 'below';
  box.innerHTML = `<div class="lyr-head"><h3 class="np-qh">Paroles${p.timed ? '' : ' (non synchronisées)'}${source ? ` <span class="muted small lyr-src">· ${esc(source)}</span>` : ''}</h3>
      <span class="lyr-tools"><button class="icon-btn lyr-pos" data-lyr="pos" title="${side ? 'Afficher les paroles sous le lecteur' : 'Afficher les paroles à droite du lecteur'}">${side ? I.chevronDown : I.chevronRight}</button>
      <button class="icon-btn" data-lyr="full" title="Paroles en plein écran">${I.expand}</button><button class="icon-btn lyr-exit" data-lyr="exit" title="Quitter le plein écran">${I.close}</button></span></div>
    <div class="lyr-lines">` + p.lines.map((l, i) => `<p data-l="${i}"${l.t != null ? ` data-t="${l.t}"` : ''}>${esc(l.text) || '&nbsp;'}</p>`).join('') + '</div>';
  box.classList.toggle('hidden', !lyricsOn());
  applyLyricsLayout();
}
function renderLyrics() {
  const box = $('#np-lyrics');
  const addBtn = $('#np-addlrc');
  const t = player.current;
  const m = currentMedia();
  addBtn.style.display = m && !m.lyrics && t.kind === 'audio' ? 'flex' : 'none';
  if (!t || !lyricsOn()) { exitLyricsFull(); box.classList.add('hidden'); lyricsState = { key: null, timed: false, lines: [], active: -1 }; applyLyricsLayout(); return; }
  // 1. Paroles ajoutées par l'utilisateur (fichier .lrc)
  if (m && m.lyrics) { if (lyricsState.key !== `m:${m.id}`) setLyrics(`m:${m.id}`, m.lyrics); return; }
  if (gameActive()) { exitLyricsFull(); box.classList.add('hidden'); lyricsState = { key: null, timed: false, lines: [], active: -1 }; applyLyricsLayout(); return; }
  if (lyricsState.key === t.key) return; // déjà affichées ou recherche en cours
  exitLyricsFull(); // le nouveau titre n'a peut-être pas de paroles : on ne reste pas sur un plein écran vide
  box.classList.add('hidden');
  applyLyricsLayout();
  lyricsState = { key: t.key, timed: false, lines: [], active: -1 };
  // 2. Paroles automatiques (LRCLIB), cherchées une fois la lecture lancée
  if (getSettings().autoLyrics !== 'on' || navigator.onLine === false) return;
  const key = t.key;
  setTimeout(async () => {
    if (player.current?.key !== key) return;
    const d = player.el.duration;
    const r = await fetchLyrics(t, Math.round(t.duration || (isFinite(d) ? d : 0))).catch(() => null);
    if (!r || player.current?.key !== key || currentMedia()?.lyrics) return;
    setLyrics(key, r.text, 'LRCLIB');
  }, 1500);
}
function syncLyrics(time) {
  if (!lyricsState.timed || !lyricsState.lines.length) return;
  let i = -1;
  for (let k = 0; k < lyricsState.lines.length; k++) { if (lyricsState.lines[k].t <= time + 0.2) i = k; else break; }
  if (i === lyricsState.active) return;
  lyricsState.active = i;
  const box = $('#np-lyrics');
  box.querySelectorAll('p.on').forEach((p) => p.classList.remove('on'));
  const el = box.querySelector(`p[data-l="${i}"]`);
  if (!el) return;
  el.classList.add('on');
  // On fait défiler les paroles dans leur propre cadre, jamais la page ; et pas pendant que l'on fait défiler soi-même
  const lines = box.querySelector('.lyr-lines');
  if (lines && Date.now() - lyrTouched > 4000) lines.scrollTo({ top: el.offsetTop - lines.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
}
let lyrTouched = 0;
for (const ev of ['wheel', 'touchmove', 'pointerdown']) $('#np-lyrics').addEventListener(ev, () => { lyrTouched = Date.now(); }, { passive: true });
function exitLyricsFull() {
  const box = $('#np-lyrics');
  if (!box.classList.contains('lyr-full')) return false;
  box.classList.remove('lyr-full');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  lyrTouched = 0; lyricsState.active = -2; // recentre la ligne en cours
  return true;
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exitLyricsFull(); });
$('#np-lyrics').addEventListener('click', (e) => {
  const tool = e.target.closest('[data-lyr]');
  if (tool) {
    const box = $('#np-lyrics');
    if (tool.dataset.lyr === 'pos') { setSetting('lyricsPos', getSettings().lyricsPos === 'below' ? 'side' : 'below'); cloud.touch(); if (lyricsState.key) setLyrics(lyricsState.key, lyricsState.raw, lyricsState.source); }
    else if (tool.dataset.lyr === 'full') { box.classList.add('lyr-full'); box.requestFullscreen?.().catch(() => {}); lyrTouched = 0; lyricsState.active = -2; }
    else exitLyricsFull();
    return;
  }
  const p = e.target.closest('p[data-t]');
  if (p) { player.el.currentTime = +p.dataset.t; lyrTouched = 0; }
});
$('#np-lyr-toggle').onclick = () => {
  setSetting('lyricsShow', lyricsOn() ? 'off' : 'on'); cloud.touch();
  exitLyricsFull();
  lyricsState.key = null;
  renderLyrics();
  applyLyricsLayout();
  toast(lyricsOn() ? 'Paroles affichées' : 'Paroles masquées');
};
$('#np-addlrc').onclick = () => $('#lrc-input').click();
$('#lrc-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  const m = currentMedia();
  if (!f || !m) return;
  m.lyrics = await f.text();
  await db.put('media', m);
  lyricsState.key = null;
  renderLyrics();
  toast('Paroles ajoutées');
});

/* ---------- File d'attente -> playlist ---------- */
$('#np-saveq').onclick = async () => {
  if (!player.queue.length) return;
  const name = await ask('Nom de la playlist', 'Ma sélection', player.current?.artist ? `Sélection ${player.current.artist}` : 'Ma sélection');
  if (!name) return;
  const p = { id: uid(), name, tracks: player.queue.filter((t) => !t.live).map(storableTrack), createdAt: Date.now() };
  await savePlaylist(p);
  state.playlists.push(p);
  toast(`Playlist « ${name} » créée (${p.tracks.length} titres)`);
};

function updateTime() {
  const el = player.el;
  const t = player.current;
  const live = !!t?.live || el.duration === Infinity;
  const frac = !live && el.duration > 0 ? el.currentTime / el.duration : 0;
  $('#mini-bar').style.width = live ? '100%' : `${frac * 100}%`;
  $('#mini-time').textContent = live ? `● EN DIRECT · ${fmtTime(el.currentTime)}` : `${fmtTime(el.currentTime)} / ${fmtTime(el.duration)}`;
  $('#np-cur').textContent = fmtTime(el.currentTime);
  $('#np-dur').textContent = live ? 'DIRECT' : fmtTime(el.duration);
  const range = $('#np-range');
  range.disabled = live;
  if (document.activeElement !== range) range.value = Math.round(frac * 1000);
}

player.addEventListener('change', () => {
  renderLyrics();
  resumePodcast();
  roomPush();
  clearTimeout(listenTimer);
  const t = player.current;
  if (t && !gameActive()) listenTimer = setTimeout(() => { if (player.current?.key === t.key && !gameActive()) addToHistory(t); }, 15000);
  updateNowPlaying();
  // Met à jour la piste surlignée sans recharger la page
  view.querySelectorAll('.row').forEach((r) => {
    const i = r.querySelector('[data-act="play"]')?.dataset.i;
    if (i != null) r.classList.toggle('playing', rowTracks[+i]?.key === player.current?.key);
  });
});
player.addEventListener('state', () => {
  updateState();
  roomPush();
  // Une seule source à la fois : si l'appli joue, on met en pause YouTube / les sites
  if (player.playing && platform === 'electron') {
    document.querySelectorAll('webview').forEach((w) => {
      try { w.executeJavaScript('document.querySelectorAll("video,audio").forEach(function(m){m.pause()})').catch(() => {}); } catch (_) {}
    });
  }
});
player.addEventListener('time', () => { updateTime(); if (lyricsState.timed) syncLyrics(player.el.currentTime || 0); savePodcastPosition(); });
/* ---------- Lecture en arrière-plan et écran verrouillé (téléphones) ----------
   Titres indépendants, radios, podcasts et fichiers continuent quand l'écran est verrouillé, avec les commandes sur l'écran
   de verrouillage. Le lecteur YouTube, lui, n'a pas le droit de jouer en arrière-plan (règles de YouTube) : il se met en pause,
   et la lecture automatique passe aux titres suivants qui peuvent jouer. */
const phoneLike = isMobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
player.canPlayHidden = (t) => !(phoneLike && document.hidden && t?.kind === 'youtube');
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !phoneLike) return;
  if (player.current?.kind === 'youtube' && player.playing) player.el.pause();
  syncBackgroundService();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBackgroundService(); });
// Android : service de lecture (notification, écran de verrouillage, casque Bluetooth) pour que le système ne coupe pas le son
const bgPlugin = platform === 'android' && window.Capacitor?.registerPlugin ? window.Capacitor.registerPlugin('YouTubeAdblock') : null;
let bgSig = '';
function syncBackgroundService() {
  if (!bgPlugin) return;
  const t = player.current;
  // Un clip YouTube ne garde pas le service actif, sauf pendant la pause automatique écran verrouillé (pour enchaîner ensuite)
  const yt = t?.kind === 'youtube';
  const active = !!t && !gameActive() && (!yt || document.hidden);
  const playing = active && !yt && player.playing;
  const sig = JSON.stringify([active, playing, t?.title, t?.artist]);
  if (sig === bgSig) return;
  bgSig = sig;
  const call = active ? bgPlugin.setNowPlaying({ title: t.title || 'Enora', artist: t.artist || '', playing }) : bgPlugin.stopPlayback();
  call.catch(() => {});
}
bgPlugin?.addListener('mediaAction', ({ action }) => {
  if (action === 'play' && player.current?.kind === 'youtube' && document.hidden) player.next(true); // passe au titre suivant qui peut jouer
  else if (action === 'play' && player.el.paused) player.toggle();
  else if (action === 'pause' && !player.el.paused) player.toggle();
  else if (action === 'next') player.next();
  else if (action === 'prev') player.prev();
});
player.addEventListener('state', syncBackgroundService);
player.addEventListener('change', syncBackgroundService);

// Lecture continue : à la fin de la file d'attente, on enchaîne sur une radio du dernier titre
player.addEventListener('queueend', () => {
  const t = player.current;
  if (gameActive() || (phoneLike && document.hidden) || getSettings().autoRadio !== 'on' || !t || t.kind !== 'youtube' || navigator.onLine === false || (currentRoom() && !currentRoom().host)) return;
  startRadio(t, { auto: true });
});

/* ---------- Podcasts : reprise là où l'on s'était arrêté ---------- */
let podSaved = 0;
function resumePodcast() {
  const t = player.current;
  if (!t || t.origin !== 'podcast') return;
  const pos = getPosition(t.key);
  if (pos < 10) return;
  const el = player.el;
  const jump = () => { if (player.current?.key === t.key && el === player.el) { try { el.currentTime = pos; } catch (_) {} toast(`Reprise à ${fmtTime(pos)}`); } };
  if (el.readyState >= 1) jump(); else el.addEventListener('loadedmetadata', jump, { once: true });
}
function savePodcastPosition() {
  const t = player.current;
  if (!t || t.origin !== 'podcast' || Date.now() - podSaved < 5000) return;
  podSaved = Date.now();
  const el = player.el;
  if (el.currentTime > 5) setPosition(t.key, el.currentTime, isFinite(el.duration) ? el.duration : 0);
}

/* ---------- Écoute à plusieurs ---------- */
let roomPushTimer = null;
function roomPush() {
  if (!currentRoom()?.host || gameActive()) return;
  clearTimeout(roomPushTimer);
  roomPushTimer = setTimeout(() => pushState(true), 350);
}
let roomQueueSig = '';
initRooms({
  getState: () => ({ track: player.current, position: player.el.currentTime || 0, playing: player.playing, queue: player.queue.slice(player.index + 1, player.index + 26) }),
  onStatus: (msg) => toast(msg, 4000),
  // Invité : suit l'hôte (titre, position, lecture/pause) et reprend la file d'attente du salon
  async apply({ track: rawTrack, playing, position, queue: rawQueue = [] }) {
    const track = safeTrack(rawTrack);
    const queue = (Array.isArray(rawQueue) ? rawQueue : []).map(safeTrack).filter(Boolean);
    position = Math.max(0, +position || 0);
    if (!track) { if (player.playing) player.el.pause(); return; }
    const sig = `${track.key}|${queue.map((t) => t.key).join(',')}`;
    if (player.current?.key !== track.key) { roomQueueSig = sig; await player.playList([track, ...queue].map(hydrate), 0); return; } // la position est recalée au prochain passage
    if (sig !== roomQueueSig) { roomQueueSig = sig; player.queue = [player.current, ...queue.map(hydrate)]; player.index = 0; player.emit('change'); }
    const el = player.el;
    if (!track.live && isFinite(el.duration) && el.duration > 0 && Math.abs((el.currentTime || 0) - position) > 2.5) el.currentTime = Math.min(position, Math.max(0, el.duration - 1));
    if (playing && el.paused) el.play().catch(() => {}); else if (!playing && !el.paused) el.pause();
  },
  // Hôte : applique la demande d'un invité
  async request({ type, track }, name) {
    const clean = track ? safeTrack(track) : null;
    const t = clean ? hydrate(clean) : null;
    if (type === 'toggle') player.toggle();
    else if (type === 'skip') player.next();
    else if (!t) return;
    else if (!player.current) await player.playList([t], 0);
    else if (type === 'add') { player.queue.push(t); player.emit('change'); toast(`${name} a ajouté « ${t.title} »`, 3500); }
    else if (type === 'next') { player.addToQueue(t); toast(`${name} a choisi le prochain titre : « ${t.title} »`, 3500); }
    else if (type === 'play') { player.addToQueue(t); player.next(); toast(`${name} a lancé « ${t.title} »`, 3500); }
    roomPush();
  },
});
onRoom((r) => {
  $('#np-room').innerHTML = r ? `<b>Salon ${esc(r.code)}</b>${r.host ? (r.members ? ` · ${r.members}` : '') : ' · invité'}` : 'Écouter à plusieurs';
  $('#np-room').classList.toggle('on', !!r);
  document.body.classList.toggle('in-room', !!r);
});
$('#np-range').addEventListener('change', roomPush);

const FIRESTORE_ROOM_RULE = 'match /rooms/{room} {\n  allow read, write: if request.auth != null;\n}';
function openRoomModal() {
  const r = currentRoom();
  if (!cloud.isLoggedIn()) {
    const c = modal(`<h3>Écouter à plusieurs</h3><p class="muted">Plusieurs personnes écoutent le même titre au même moment, chacune sur son appareil. Il faut être connecté à son compte Enora.</p>
      <div class="modal-actions"><button class="btn ghost" id="rm-close">Fermer</button><button class="btn" id="rm-login">Se connecter</button></div>`);
    $('#rm-close', c).onclick = closeModal;
    $('#rm-login', c).onclick = () => { closeModal(); closeNowPlaying(); settingsTab = 'account'; go('settings'); };
    return;
  }
  const fail = (e) => {
    const denied = e.code === 'PERMISSION_DENIED' || e.status === 403;
    const box = $('#rm-err');
    if (!box) return;
    box.innerHTML = denied
      ? `Le salon n'a pas pu être ouvert : la base du projet n'autorise pas encore les salons. Dans Firebase → Firestore → Règles, ajoutez :<pre>${esc(FIRESTORE_ROOM_RULE)}</pre>`
      : esc(e.message || String(e));
    box.classList.remove('hidden');
  };
  const PERMS = [['none', 'Écouter', 'L\'hôte choisit tout'], ['add', 'Ajouter', 'Les invités ajoutent des titres à la file'], ['next', 'Choisir la suite', 'Ils ajoutent des titres et choisissent le prochain'], ['dj', 'DJ', 'Ils lancent un titre, mettent en pause et passent au suivant']];
  if (r) {
    const perm = PERMS.find((x) => x[0] === (r.perm || 'none')) || PERMS[0];
    const c = modal(`<h3>${r.host ? 'Votre salon' : 'Salon rejoint'}</h3>
      <div class="room-code">${esc(r.code)}</div>
      <p class="muted">${r.host ? 'Donnez ce code à vos amis : ils entendent ce que vous écoutez, au même moment. Les fichiers de votre appareil ne sont pas partagés, seulement les titres en ligne.' : `Vous écoutez la même chose que ${esc(r.hostName || 'l\'hôte')}.`}</p>
      ${r.host ? `<div class="set-row" style="margin-top:4px">Ce que les invités peuvent faire</div>
        <div class="opts">${PERMS.map(([k, l, d]) => `<button class="opt ${perm[0] === k ? 'active' : ''}" data-perm="${k}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>`
        : `<p><b>Vos droits : ${perm[1]}.</b> <span class="muted">${{ none: 'C\'est l\'hôte qui choisit les titres.', add: 'Vous pouvez ajouter des titres à la file du salon.', next: 'Vous pouvez ajouter des titres et choisir le prochain.', dj: 'Vous pouvez lancer un titre, mettre en pause et passer au suivant.' }[perm[0]]}${perm[0] === 'none' ? '' : ' Touchez un titre dans Enora pour le proposer.'}</span></p>
           ${r.queue?.length ? `<div class="set-row">À suivre dans le salon</div><ol class="room-queue">${r.queue.slice(0, 8).map((t) => `<li data-notr>${esc(t.title)} <span class="muted">· ${esc(t.artist || '')}</span></li>`).join('')}</ol>` : ''}`}
      ${r.error ? `<p class="error small">${esc(r.error)}</p>` : ''}
      <div class="modal-actions"><button class="btn ghost" id="rm-leave">${r.host ? 'Fermer le salon' : 'Quitter le salon'}</button>${r.host ? '<button class="btn ghost" id="rm-copy">Copier le code</button>' : ''}<button class="btn" id="rm-close">OK</button></div>`);
    $('#rm-close', c).onclick = closeModal;
    $('#rm-leave', c).onclick = async () => { await leaveRoom(); closeModal(); toast('Salon quitté'); };
    const cp = $('#rm-copy', c);
    if (cp) cp.onclick = () => copyText(r.code, 'Code copié');
    c.querySelectorAll('[data-perm]').forEach((b) => (b.onclick = async () => { await setRoomPerm(b.dataset.perm); openRoomModal(); }));
    return;
  }
  const c = modal(`<h3>Écouter à plusieurs</h3>
    <p class="muted">Créez un salon et partagez son code, ou rejoignez celui d'un ami. Tout le monde entend le même titre au même moment, chacun sur son appareil.</p>
    <button class="btn" id="rm-create" style="width:100%">Créer un salon</button>
    <form id="rm-join" class="searchbar" style="margin-top:14px"><input id="rm-code" placeholder="Code du salon (6 caractères)" maxlength="8" autocomplete="off" style="text-transform:uppercase" /><button class="btn ghost">Rejoindre</button></form>
    <div id="rm-err" class="error small hidden" style="margin-top:12px"></div>
    <div class="modal-actions"><button class="btn ghost" id="rm-close">Fermer</button></div>`);
  $('#rm-close', c).onclick = closeModal;
  $('#rm-create', c).onclick = async (e) => {
    e.target.disabled = true;
    try { await createRoom(); openRoomModal(); } catch (err) { e.target.disabled = false; fail(err); }
  };
  $('#rm-join', c).onsubmit = async (e) => {
    e.preventDefault();
    try { await joinRoom($('#rm-code', c).value); closeModal(); toast('Salon rejoint : la lecture suit celle de l\'hôte', 4000); } catch (err) { fail(err); }
  };
}

async function copyText(text, msg = 'Copié') {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Copie impossible'); }
    ta.remove();
  }
}
let ytEmbedBlocked = false;
/** Si le lecteur intégré a été refusé sur cet appareil, les titres YouTube s'ouvrent directement dans YouTube. */
function ytDirect(tracks, start) {
  if (!ytEmbedBlocked || tracks[start]?.kind !== 'youtube') return false;
  const ids = tracks.slice(start).filter((q) => q.kind === 'youtube').slice(0, 50).map((q) => q.ytId);
  openYouTubeUrl(`https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`);
  return true;
}
player.addEventListener('error', () => {
  if (gameActive()) { game.failed = true; return; } // blind test : on passe simplement à un autre extrait
  const t = player.current;
  if (t?.kind === 'youtube') {
    const code = ytMedia.lastError;
    if (code === 152 || code === 153) {
      // Le lecteur intégré est refusé sur cet appareil : on lit la file d'attente directement sur YouTube (avec le bloqueur)
      ytEmbedBlocked = true;
      const ids = player.queue.slice(player.index).filter((q) => q.kind === 'youtube').slice(0, 50).map((q) => q.ytId);
      player.queue = [];
      player.index = -1;
      ytMedia.stop();
      updateNowPlaying();
      closeNowPlaying();
      toast('Lecture dans YouTube (bloqueur de pub actif)');
      openYouTubeUrl(`https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`);
      return;
    }
    if (code === 100 || code === 101 || code === 150) { toast('Ce titre ne peut pas être lu hors de YouTube : titre suivant…'); return; }
    toast('Lecteur YouTube indisponible : vérifiez votre connexion internet.');
    return;
  }
  toast(t?.live ? 'Cette radio ne répond pas, essayez-en une autre.' : 'Impossible de lire ce média.');
});

/** Ouvre une adresse YouTube dans le panneau (Windows) ou le navigateur natif (iPhone / Android). */
async function openYouTubeUrl(url) {
  if (isStoreBuild) { window.open(url, '_blank'); return; } // version Play Store : appli YouTube officielle
  if (platform === 'electron') { ytOpen(url); go('youtube'); return; }
  if (isMobile) { try { await openYouTubeNative(url.replace('https://www.', 'https://m.'), { audioOnly: getAudioOnly(), adblock: !isStoreBuild }); } catch (e) { toast('Erreur : ' + e.message); } return; }
  window.open(url, '_blank');
}
player.addEventListener('sleep', () => { $('#np-sleep').value = '0'; toast('Minuterie terminée : lecture arrêtée'); });

/* Raccourcis clavier (Windows) */
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openGlobalSearch(); return; }
  if (e.target.matches('input, select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
  if (e.code === 'ArrowRight' && e.ctrlKey) player.next();
  if (e.code === 'ArrowLeft' && e.ctrlKey) player.prev();
  if (e.code === 'Escape') { if (exitLyricsFull()) return; closeNowPlaying(); closeModal(); }
});

/* Glisser-déposer de fichiers n'importe où dans la fenêtre */
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files?.length) importFiles([...e.dataTransfer.files]);
});

/* =========================================================================
   Démarrage
   ========================================================================= */
// Icônes de la barre d'onglets et du lecteur
document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = I[el.dataset.icon] || ''; });
document.body.classList.add('no-mini', `platform-${platform}`);
if (window.sonora?.frameless) document.body.classList.add('frameless', `os-${window.sonora.os}`);
if (isStoreBuild) document.body.classList.add('store-build');
startUpdateChecks();
const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
function applyTheme() {
  const t = getSettings().theme;
  const light = t === 'light' || (t === 'auto' && !!lightQuery?.matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f5f5f7' : '#000000');
  window.sonora?.setTheme?.(light);
}
if (lightQuery) (lightQuery.addEventListener ? lightQuery.addEventListener('change', applyTheme) : lightQuery.addListener(applyTheme));
function applyEffects() {
  const st = getSettings();
  setAudioEffects({ preset: st.eq, normalize: st.normalize === 'on' });
  player.crossfade = parseInt(st.crossfade, 10) || 0;
  player.prefetchCount = parseInt(st.prefetch, 10) || 0;
  player.prefetchAllowed = () => !dataSaverActive();
  player.refreshPrefetch();
  applyTheme();
  applyLanguage(st.lang);
}
applyEffects();
// Passage du Wi-Fi au réseau mobile (ou l'inverse) : le préchargement suit l'économie de données
(navigator.connection || navigator.webkitConnection)?.addEventListener?.('change', () => player.refreshPrefetch());

/* ---------- Ordinateur : mini-lecteur flottant et touches multimédia du clavier ---------- */
if (platform === 'electron' && window.sonora?.setMini) {
  const btn = $('#mini-compact');
  btn.classList.remove('hidden');
  let compact = false;
  const set = (on) => {
    compact = on;
    if (on) closeNowPlaying();
    document.body.classList.toggle('compact', on);
    btn.innerHTML = on ? I.expand : I.pip;
    btn.title = on ? 'Revenir à la fenêtre complète' : 'Mini-lecteur flottant';
    window.sonora.setMini(on);
  };
  btn.onclick = (e) => { e.stopPropagation(); set(!compact); };
  $('#mini-open').addEventListener('click', (e) => { if (compact) { e.stopImmediatePropagation(); set(false); } }, true);
}
window.sonora?.onMedia?.((action) => { if (action === 'toggle') player.toggle(); else if (action === 'next') player.next(); else if (action === 'prev') player.prev(); });

// Première utilisation des statistiques : on reprend l'historique déjà enregistré
if (!Object.keys(statsData()).length) { for (const x of getHistory().slice().reverse()) recordListen(x.track, ''); }
loadState()
  .then(() => { go('library'); importFromHash(); })
  .catch((e) => { console.error(e); view.innerHTML = errorHtml(e); });
