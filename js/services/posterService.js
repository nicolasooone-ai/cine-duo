// ============================================================================
// CinéDuo — Poster & Trailer Service (Direct Covers + Cross-Origin JSONP + Fallback)
// ============================================================================

const MEDIA_CACHE_KEY = 'cineduo_media_cache_v2';
const ITUNES_ENDPOINT = 'https://itunes.apple.com/search';

const memoryCache = new Map();
const trailerResolutionPromises = new Map();
let cacheLoaded = false;
let jsonpCounter = 0;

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
      if (count >= 240) break;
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
 * Generates an instant luxury editorial SVG poster Data URL as offline/broken-image safety net.
 */
export function createEditorialPosterDataUrl(movie) {
  const [c1, c2, c3] = Array.isArray(movie?.palette) && movie.palette.length === 3
    ? movie.palette
    : ['#c47a83', '#2a1d20', '#e8cfc0'];

  const lines = wrapTitleLines(movie?.title || 'Film', 15, 4);
  const genre = (movie?.genres && movie.genres[0]) || 'Cinéma';
  const year = movie?.year || '';
  const hash = String(movie?.id || movie?.title || '0').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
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
  </g>
  <rect x="20" y="20" width="360" height="560" rx="14" fill="none" stroke="rgba(255,250,240,0.18)" stroke-width="1"/>
  <rect width="400" height="600" fill="url(#fade)"/>
  <text x="36" y="52" font-family="sans-serif" font-size="12" font-weight="700" letter-spacing="2.8" fill="${escapeXml(c3)}" opacity="0.92">${escapeXml(genre.toUpperCase())}</text>
  <text x="364" y="52" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="1.5" fill="rgba(250,246,239,0.75)">${escapeXml(year)}</text>
  ${titleSvg}
  <text x="36" y="564" font-family="sans-serif" font-size="11" font-weight="600" letter-spacing="2.4" fill="rgba(250,246,239,0.56)">CINÉDUO</text>
</svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function getMetahubPosterUrl(imdbId) {
  if (!imdbId || !/^tt\d+$/.test(imdbId)) return null;
  return `https://images.metahub.space/poster/medium/${imdbId}/img`;
}

export function getBackdropUrl(movie) {
  if (!movie) return null;
  if (movie.backdropUrl) return movie.backdropUrl;
  const imdb = movie.imdbId || (String(movie.id || '').startsWith('tt') ? movie.id : null);
  if (!imdb || !/^tt\d+$/.test(imdb)) return null;
  return `https://images.metahub.space/background/medium/${imdb}/img`;
}

export function getLogoUrl(movie) {
  if (!movie) return null;
  const imdb = movie.imdbId || (String(movie.id || '').startsWith('tt') ? movie.id : null);
  if (!imdb || !/^tt\d+$/.test(imdb)) return null;
  return `https://images.metahub.space/logo/medium/${imdb}/img`;
}

export function upgradeArtworkUrl(url) {
  if (!url) return null;
  return String(url).replace(/\d+x\d+bb/i, '600x900bb');
}

/**
 * Returns immediately usable real movie cover URL (0ms direct cover if available,
 * metahub IMDb poster if imdbId present, editorial SVG only if offline/unlisted).
 */
export function getInitialPosterUrl(movie) {
  loadCache();
  if (!movie) return createEditorialPosterDataUrl({ title: 'Film' });
  if (movie.posterUrl) return movie.posterUrl;
  const cached = memoryCache.get(movie.id);
  if (cached && cached.posterUrl) return cached.posterUrl;
  const metahub = getMetahubPosterUrl(movie.imdbId || (String(movie.id).startsWith('tt') ? movie.id : null));
  if (metahub) return metahub;
  return createEditorialPosterDataUrl(movie);
}

export function getCachedMedia(movie) {
  loadCache();
  if (!movie) return null;
  const cached = memoryCache.get(movie.id);
  return {
    posterUrl: movie.posterUrl || cached?.posterUrl || getMetahubPosterUrl(movie.imdbId) || null,
    previewUrl: movie.previewUrl || cached?.previewUrl || null,
    frenchPitch: cached?.frenchPitch || null,
    frenchTitle: cached?.frenchTitle || null
  };
}

/**
 * Cross-origin safe Apple iTunes Search API call via JSONP (`<script>&callback=...`).
 * Works seamlessly on GitHub Pages without CORS rejection.
 */
export function itunesJsonp(params, timeoutMs = 8000) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve({ results: [] });
  }
  return new Promise((resolve, reject) => {
    const cbName = `__cineduo_itunes_cb_${Date.now()}_${++jsonpCounter}`;
    const qs = new URLSearchParams({
      country: 'FR',
      media: 'movie',
      entity: 'movie',
      ...params,
      callback: cbName
    });
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      try { delete window[cbName]; } catch { window[cbName] = undefined; }
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('iTunes JSONP timeout'));
    }, timeoutMs);

    window[cbName] = (data) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(data || { results: [] });
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('iTunes JSONP error'));
    };

    script.async = true;
    script.src = `${ITUNES_ENDPOINT}?${qs.toString()}`;
    document.head.appendChild(script);
  });
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function pickBestItunesResult(results, movie) {
  if (!Array.isArray(results) || results.length === 0) return null;
  const targetTitle = normalizeText(movie.title);
  const targetOrig = normalizeText(movie.originalTitle || movie.title);
  let best = null;
  let bestScore = -1;

  for (const item of results) {
    const name = normalizeText(item.trackName);
    const releaseYear = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) : 0;
    let score = 0;
    if (name === targetTitle || name === targetOrig) score += 65;
    else if (name.includes(targetTitle) || targetTitle.includes(name) || name.includes(targetOrig)) score += 35;
    if (movie.year && releaseYear) {
      const diff = Math.abs(releaseYear - movie.year);
      if (diff === 0) score += 35;
      else if (diff <= 1) score += 24;
      else if (diff <= 2) score += 10;
      else score -= 25;
    }
    if (item.artworkUrl100) score += 5;
    if (item.previewUrl) score += 4;
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore >= 30 ? best : null;
}

const pendingCallbacks = new Map();
const fetchQueue = [];
let activeFetches = 0;
const MAX_CONCURRENT = 2;

async function processQueue() {
  if (activeFetches >= MAX_CONCURRENT || fetchQueue.length === 0) return;
  const movie = fetchQueue.shift();
  if (!movie) return;

  activeFetches++;
  try {
    const query = movie.title || movie.originalTitle;
    const data = await itunesJsonp({ term: query, limit: '6' });
    const match = pickBestItunesResult(data.results, movie);
    if (match) {
      const media = {
        posterUrl: upgradeArtworkUrl(match.artworkUrl100) || movie.posterUrl || null,
        previewUrl: match.previewUrl || movie.previewUrl || null,
        frenchPitch: match.longDescription || match.shortDescription || null,
        frenchTitle: match.trackName || null,
        duration: match.trackTimeMillis ? Math.max(65, Math.round(match.trackTimeMillis / 60000)) : null,
        ts: Date.now()
      };
      memoryCache.set(movie.id, media);
      saveCache();
      notifyMediaReady(movie.id, media);
    } else {
      memoryCache.set(movie.id, { posterUrl: movie.posterUrl || null, previewUrl: movie.previewUrl || null, ts: Date.now() });
    }
  } catch {
    // Graceful offline / timeout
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
    const preload = new Image();
    preload.onload = () => {
      document.querySelectorAll(`img[data-poster-id="${CSS.escape(movieId)}"]`).forEach((img) => {
        if (img.src.startsWith('data:image/svg') || img.dataset.needsCover === '1') {
          img.src = media.posterUrl;
          delete img.dataset.needsCover;
        }
      });
    };
    preload.src = media.posterUrl;
  }
}

/**
 * Triggers non-blocking JSONP enrichment (FR cover + FR trailer MP4 + FR pitch) when missing.
 */
export function hydrateMovieMedia(movie, onReady) {
  loadCache();
  if (!movie || !movie.id) return;
  const cached = memoryCache.get(movie.id);
  if (cached && (cached.previewUrl || cached.frenchPitch || cached.posterUrl)) {
    if (onReady) onReady(cached);
    return;
  }
  if (movie.posterUrl && movie.previewUrl && !movie.needsFrenchDetails) {
    if (onReady) onReady({ posterUrl: movie.posterUrl, previewUrl: movie.previewUrl });
    return;
  }

  if (!pendingCallbacks.has(movie.id)) {
    pendingCallbacks.set(movie.id, []);
    fetchQueue.push(movie);
  }
  if (onReady) pendingCallbacks.get(movie.id).push(onReady);
  processQueue();
}

export function hydrateMovieList(movies) {
  if (!Array.isArray(movies)) return;
  // Only queue movies that actually lack a direct posterUrl
  movies.filter((m) => m && !m.posterUrl && !getMetahubPosterUrl(m.imdbId)).slice(0, 12).forEach((m) => hydrateMovieMedia(m));
}

/**
 * Global capture-phase fallback handler so no movie poster ever displays a broken image icon.
 */
export function initPosterFallbackHandler(resolveMovieFn) {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.dataset) return;

    // Gracefully hide missing widescreen backdrops (CSS palette gradient shines through)
    if (img.dataset.backdropImg === '1') {
      img.style.display = 'none';
      return;
    }
    if (img.dataset.logoImg === '1') {
      img.style.display = 'none';
      return;
    }

    if (!img.dataset.posterId) return;
    const movieId = img.dataset.posterId;
    const movie = resolveMovieFn ? resolveMovieFn(movieId) : { id: movieId, title: img.alt || 'Film' };
    const step = Number(img.dataset.fbStep || '0');

    if (step === 0) {
      img.dataset.fbStep = '1';
      const backup = movie?.fallbackPosterUrl || getMetahubPosterUrl(movie?.imdbId);
      if (backup && backup !== img.src) {
        img.src = backup;
        return;
      }
    }

    if (step <= 1) {
      img.dataset.fbStep = '2';
      img.dataset.needsCover = '1';
      img.src = createEditorialPosterDataUrl(movie || { id: movieId, title: img.alt || 'Film' });
      if (movie) {
        hydrateMovieMedia(movie, (media) => {
          if (media && media.posterUrl && media.posterUrl !== img.src) {
            img.src = media.posterUrl;
            delete img.dataset.needsCover;
          }
        });
      }
    }
  }, true);
}

/**
 * Convert an Apple iTunes Movies FR result to a unified CinéDuo movie object.
 */
export function convertItunesToMovie(item) {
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

  const id = `itunes-${item.trackId}`;
  const posterUrl = upgradeArtworkUrl(item.artworkUrl100);
  if (posterUrl) {
    memoryCache.set(id, { posterUrl, previewUrl: item.previewUrl || null, ts: Date.now() });
  }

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
    platforms: [],
    platformsUnknown: true,
    isHorror: gLow.includes('horr') || gLow.includes('épouv'),
    feelGood: !gLow.includes('horr') && !gLow.includes('épouv'),
    palette: ['#c47a83', '#2a1d20', '#e8cfc0'],
    pitch: item.longDescription || item.shortDescription || 'Film issu du catalogue cinéma France.',
    whyTonight: `Catalogue cinéma France · ${duration} min — idéal pour découvrir autre chose ce soir.`,
    posterUrl,
    previewUrl: item.previewUrl || null,
    isLive: true
  };
}

export async function searchLiveMovies(query, limit = 24) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];
  const data = await itunesJsonp({ term: trimmed, limit: String(limit) });
  const list = Array.isArray(data.results) ? data.results : [];
  return list.filter((item) => item.trackName && item.artworkUrl100).map(convertItunesToMovie);
}

/**
 * Resolves a direct VF MP4/M4V trailer via Apple iTunes Movies FR (JSONP) with deduplication & caching.
 * Safe in non-DOM environments (Node tests).
 */
export async function resolveTrailerMedia(movie, timeoutMs = 3500) {
  loadCache();
  if (!movie || !movie.id) {
    return { previewUrl: null, youtubeTrailerId: null };
  }

  const cached = memoryCache.get(movie.id);
  const existingPreview = movie.previewUrl || cached?.previewUrl || null;
  if (existingPreview) {
    movie.previewUrl = existingPreview;
    return { previewUrl: existingPreview, youtubeTrailerId: movie.youtubeTrailerId || null };
  }

  if (cached?.trailerChecked) {
    return { previewUrl: null, youtubeTrailerId: movie.youtubeTrailerId || null };
  }

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { previewUrl: movie.previewUrl || null, youtubeTrailerId: movie.youtubeTrailerId || null };
  }

  if (trailerResolutionPromises.has(movie.id)) {
    return trailerResolutionPromises.get(movie.id);
  }

  const promise = (async () => {
    let match = null;
    try {
      const primaryTerm = String(movie.title || movie.originalTitle || '').trim();
      if (primaryTerm) {
        const data = await itunesJsonp({ term: primaryTerm, limit: '6' }, timeoutMs);
        match = pickBestItunesResult(data.results, movie);
      }
      if ((!match || !match.previewUrl) && movie.originalTitle && movie.originalTitle !== movie.title) {
        const fallbackData = await itunesJsonp({ term: String(movie.originalTitle).trim(), limit: '6' }, timeoutMs);
        const altMatch = pickBestItunesResult(fallbackData.results, movie);
        if (altMatch && (altMatch.previewUrl || !match)) {
          match = altMatch;
        }
      }
    } catch {
      // Non-blocking fallback to YouTube embed
    }

    const prev = memoryCache.get(movie.id) || {};
    const nextPreview = match?.previewUrl || prev.previewUrl || movie.previewUrl || null;
    const nextMedia = {
      ...prev,
      posterUrl: upgradeArtworkUrl(match?.artworkUrl100) || prev.posterUrl || movie.posterUrl || null,
      previewUrl: nextPreview,
      frenchPitch: match?.longDescription || match?.shortDescription || prev.frenchPitch || null,
      frenchTitle: match?.trackName || prev.frenchTitle || null,
      trailerChecked: true,
      ts: Date.now()
    };
    memoryCache.set(movie.id, nextMedia);
    saveCache();

    if (nextPreview) {
      movie.previewUrl = nextPreview;
    }

    return {
      previewUrl: nextPreview,
      youtubeTrailerId: movie.youtubeTrailerId || null
    };
  })().finally(() => {
    trailerResolutionPromises.delete(movie.id);
  });

  trailerResolutionPromises.set(movie.id, promise);
  return promise;
}

/**
 * Direct YouTube trailer link (exact watch URL when YouTube ID is known, else VF search).
 */
export function getYouTubeTrailerUrl(movie) {
  if (movie && movie.youtubeTrailerId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(movie.youtubeTrailerId)}`;
  }
  const q = `${movie.title} ${movie.year || ''} bande annonce VF`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q.trim())}`;
}
