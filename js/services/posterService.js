// ============================================================================
// CinéDuo — Poster & Trailer Service (Instant Editorial SVG + Live iTunes FR)
// ============================================================================

const MEDIA_CACHE_KEY = 'cineduo_media_cache_v1';
const ITUNES_ENDPOINT = 'https://itunes.apple.com/search';

const memoryCache = new Map();
let cacheLoaded = false;

function loadCache() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(MEDIA_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([k, v]) => memoryCache.set(k, v));
    }
  } catch {
    // ignore storage errors
  }
}

function saveCache() {
  try {
    if (typeof localStorage === 'undefined') return;
    const obj = {};
    let count = 0;
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
      count++;
      if (count >= 180) break;
    }
    localStorage.setItem(MEDIA_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTitleLines(title, maxChars = 15, maxLines = 4) {
  const words = String(title || 'Film').split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Generates an instant luxury editorial SVG poster Data URL (0ms latency, works 100% offline).
 */
export function createEditorialPosterDataUrl(movie) {
  const [c1, c2, c3] = Array.isArray(movie.palette) && movie.palette.length === 3
    ? movie.palette
    : ['#9e4638', '#171926', '#f2b866'];

  const lines = wrapTitleLines(movie.title, 15, 4);
  const genre = (movie.genres && movie.genres[0]) || 'Cinéma';
  const year = movie.year || '';
  const hash = String(movie.id || movie.title).split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cx = 110 + (hash % 180);
  const cy = 155 + ((hash * 7) % 130);
  const ringR = 72 + (hash % 42);

  const titleYStart = 395 - (lines.length - 1) * 20;
  const titleSvg = lines
    .map((line, i) => `<text x="36" y="${titleYStart + i * 42}" font-family="Georgia, 'Times New Roman', serif" font-size="35" font-weight="700" fill="#faf6ef" letter-spacing="-0.6">${escapeXml(line)}</text>`)
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${escapeXml(c1)}"/>
      <stop offset="56%" stop-color="${escapeXml(c2)}"/>
      <stop offset="100%" stop-color="#0b0b10"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="35%" r="55%">
      <stop offset="0%" stop-color="${escapeXml(c3)}" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="${escapeXml(c3)}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0a0a0f" stop-opacity="0"/>
      <stop offset="68%" stop-color="#0a0a0f" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#0a0a0f" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <rect width="400" height="600" fill="url(#bg)"/>
  <rect width="400" height="600" fill="url(#glow)"/>
  <g opacity="0.22" stroke="${escapeXml(c3)}" fill="none">
    <circle cx="${cx}" cy="${cy}" r="${ringR}" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="${ringR + 34}" stroke-width="0.9" stroke-dasharray="4 8"/>
    <line x1="28" y1="64" x2="372" y2="64" stroke-width="0.8"/>
    <line x1="28" y1="538" x2="372" y2="538" stroke-width="0.8"/>
  </g>
  <rect x="20" y="20" width="360" height="560" rx="14" fill="none" stroke="rgba(255,250,240,0.18)" stroke-width="1"/>
  <rect width="400" height="600" fill="url(#fade)"/>
  <text x="36" y="52" font-family="sans-serif" font-size="12" font-weight="700" letter-spacing="2.8" fill="${escapeXml(c3)}" opacity="0.92">${escapeXml(genre.toUpperCase())}</text>
  <text x="364" y="52" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="1.5" fill="rgba(250,246,239,0.75)">${escapeXml(year)}</text>
  ${titleSvg}
  <text x="36" y="564" font-family="sans-serif" font-size="11" font-weight="600" letter-spacing="2.4" fill="rgba(250,246,239,0.56)">ÉDITION CINÉDUO</text>
</svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Returns immediately usable poster URL (cached HD poster if known, else instant editorial SVG).
 */
export function getInitialPosterUrl(movie) {
  loadCache();
  if (movie.posterUrl) return movie.posterUrl;
  const cached = memoryCache.get(movie.id);
  if (cached && cached.posterUrl) return cached.posterUrl;
  return createEditorialPosterDataUrl(movie);
}

/**
 * Returns cached media metadata (posterUrl + previewUrl) if available.
 */
export function getCachedMedia(movie) {
  loadCache();
  if (movie.posterUrl || movie.previewUrl) {
    return {
      posterUrl: movie.posterUrl || getInitialPosterUrl(movie),
      previewUrl: movie.previewUrl || null
    };
  }
  return memoryCache.get(movie.id) || null;
}

// Concurrency-limited live queue for resolving official 600x900 posters + MP4 trailers via iTunes FR
const pendingCallbacks = new Map();
const fetchQueue = [];
let activeFetches = 0;
const MAX_CONCURRENT = 3;

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickBestItunesResult(results, movie) {
  if (!Array.isArray(results) || results.length === 0) return null;
  const targetTitle = normalizeText(movie.title);
  const targetOrig = normalizeText(movie.originalTitle || movie.title);
  let best = results[0];
  let bestScore = -1;

  for (const item of results) {
    const name = normalizeText(item.trackName);
    const releaseYear = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) : 0;
    let score = 0;
    if (name === targetTitle || name === targetOrig) score += 60;
    else if (name.includes(targetTitle) || targetTitle.includes(name) || name.includes(targetOrig)) score += 35;
    if (movie.year && releaseYear) {
      const diff = Math.abs(releaseYear - movie.year);
      if (diff === 0) score += 30;
      else if (diff <= 1) score += 20;
      else if (diff <= 3) score += 6;
    }
    if (item.artworkUrl100) score += 5;
    if (item.previewUrl) score += 4;
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore >= 20 ? best : results[0];
}

function upgradeArtworkUrl(url) {
  if (!url) return null;
  return url.replace(/100x100bb/i, '600x900bb').replace(/60x60bb/i, '600x900bb');
}

async function processQueue() {
  if (activeFetches >= MAX_CONCURRENT || fetchQueue.length === 0) return;
  const movie = fetchQueue.shift();
  if (!movie) return;

  activeFetches++;
  try {
    const query = movie.originalTitle || movie.title;
    const url = `${ITUNES_ENDPOINT}?country=FR&media=movie&entity=movie&limit=5&term=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const match = pickBestItunesResult(data.results, movie);
    if (match && match.artworkUrl100) {
      const media = {
        posterUrl: upgradeArtworkUrl(match.artworkUrl100),
        previewUrl: match.previewUrl || null,
        ts: Date.now()
      };
      memoryCache.set(movie.id, media);
      saveCache();
      notifyMediaReady(movie.id, media);
    } else {
      memoryCache.set(movie.id, { posterUrl: null, previewUrl: null, ts: Date.now() });
    }
  } catch {
    // Offline or blocked: editorial SVG poster stays gracefully displayed
  } finally {
    activeFetches--;
    pendingCallbacks.delete(movie.id);
    processQueue();
  }
}

function notifyMediaReady(movieId, media) {
  const cbs = pendingCallbacks.get(movieId) || [];
  cbs.forEach((cb) => {
    try { cb(media); } catch { /* noop */ }
  });
  if (typeof window !== 'undefined' && media && media.posterUrl) {
    // Preload before swapping DOM images cleanly
    const preload = new Image();
    preload.onload = () => {
      document.querySelectorAll(`img[data-poster-id="${CSS.escape(movieId)}"]`).forEach((img) => {
        if (img.src !== media.posterUrl) {
          img.src = media.posterUrl;
        }
      });
      window.dispatchEvent(new CustomEvent('cineduo:media-ready', { detail: { movieId, media } }));
    };
    preload.src = media.posterUrl;
  }
}

/**
 * Triggers non-blocking background HD poster + trailer resolution for a movie.
 */
export function hydrateMovieMedia(movie, onReady) {
  loadCache();
  if (!movie || !movie.id) return;
  if (movie.posterUrl && movie.previewUrl) {
    if (onReady) onReady({ posterUrl: movie.posterUrl, previewUrl: movie.previewUrl });
    return;
  }
  const cached = memoryCache.get(movie.id);
  if (cached) {
    if (cached.posterUrl && onReady) onReady(cached);
    return;
  }

  if (!pendingCallbacks.has(movie.id)) {
    pendingCallbacks.set(movie.id, []);
    fetchQueue.push(movie);
  }
  if (onReady) pendingCallbacks.get(movie.id).push(onReady);
  processQueue();
}

/**
 * Hydrate an array of visible movies cleanly.
 */
export function hydrateMovieList(movies) {
  if (!Array.isArray(movies)) return;
  movies.slice(0, 18).forEach((m) => hydrateMovieMedia(m));
}

/**
 * Live search any movie worldwide (FR metadata, HD poster, MP4 trailer preview) via Apple iTunes Movies FR.
 */
export async function searchLiveMovies(query) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];
  const url = `${ITUNES_ENDPOINT}?country=FR&media=movie&entity=movie&limit=12&term=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Recherche indisponible');
  const data = await res.json();
  const list = Array.isArray(data.results) ? data.results : [];

  return list
    .filter((item) => item.trackName)
    .map((item) => {
      const year = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) : 2020;
      const duration = item.trackTimeMillis ? Math.max(70, Math.round(item.trackTimeMillis / 60000)) : 108;
      const genre = item.primaryGenreName || 'Cinéma';
      const gLow = genre.toLowerCase();
      const moods = [];
      if (gLow.includes('coméd') || gLow.includes('comed')) moods.push('rire', 'plaid');
      if (gLow.includes('roman')) moods.push('romance', 'plaid');
      if (gLow.includes('thril') || gLow.includes('polic') || gLow.includes('myst')) moods.push('twist');
      if (gLow.includes('anim') || gLow.includes('fant') || gLow.includes('scien') || gLow.includes('aven')) moods.push('voyage');
      if (gLow.includes('dram')) moods.push('emotion');
      if (moods.length === 0) moods.push('plaid', 'voyage');

      const id = `live-${item.trackId}`;
      const posterUrl = upgradeArtworkUrl(item.artworkUrl100);
      const media = { posterUrl, previewUrl: item.previewUrl || null, ts: Date.now() };
      memoryCache.set(id, media);

      return {
        id,
        title: item.trackName,
        originalTitle: item.trackName,
        year,
        duration,
        rating: 7.4,
        moods: [...new Set(moods)],
        vibe: gLow.includes('anim') ? 'animation' : (year >= 2013 ? 'recent' : 'classic'),
        genres: [genre],
        platforms: ['Apple TV+'],
        isHorror: gLow.includes('horr') || gLow.includes('épouv'),
        feelGood: !gLow.includes('horr') && !gLow.includes('épouv'),
        palette: ['#8a4b38', '#1b1d2b', '#f2b866'],
        pitch: item.longDescription || item.shortDescription || 'Fiche récupérée en direct depuis le catalogue cinéma France.',
        whyTonight: `Trouvé en direct via votre recherche — ${duration} min de séance.`,
        posterUrl,
        previewUrl: item.previewUrl || null,
        isLive: true
      };
    });
}

/**
 * Build safe YouTube trailer search URL (never fails with YouTube iframe Error 153).
 */
export function getYouTubeTrailerUrl(movie) {
  const q = `${movie.title} ${movie.year || ''} bande annonce VF`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q.trim())}`;
}
