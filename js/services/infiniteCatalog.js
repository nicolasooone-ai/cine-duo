// ============================================================================
// CinéDuo — Infinite Worldwide Cinema Engine (Cinemeta IMDb + iTunes FR + Wikidata FR)
// Zero API key required · CORS-native on GitHub Pages · Hundreds of thousands of movies
// ============================================================================

import { MOVIES } from '../data/movies.js';
import { getMetahubPosterUrl, itunesJsonp, pickBestItunesResult, searchLiveMovies, upgradeArtworkUrl } from './posterService.js';

const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const FR_WIKI_SUMMARY = 'https://fr.wikipedia.org/api/rest_v1/page/summary/';

export const INFINITE_CATEGORIES = [
  { id: 'popular', label: '🔥 Populaires', mode: 'top', genre: '' },
  { id: 'top-rated', label: '⭐ Top IMDb', mode: 'imdbRating', genre: '' },
  { id: 'rire', label: '😂 Comédie', mode: 'top', genre: 'Comedy' },
  { id: 'romance', label: '💕 Romance', mode: 'top', genre: 'Romance' },
  { id: 'doudou', label: '🛋️ Doudou & Famille', mode: 'top', genre: 'Family' },
  { id: 'twist', label: '🧩 Enquête & Mystère', mode: 'top', genre: 'Mystery' },
  { id: 'action', label: '💥 Action & Aventure', mode: 'top', genre: 'Action' },
  { id: 'scifi', label: '🌌 SF & Fantastique', mode: 'top', genre: 'Sci-Fi' },
  { id: 'frisson', label: '👻 Frisson & Horreur', mode: 'top', genre: 'Horror' },
  { id: 'animation', label: '✨ Animation', mode: 'top', genre: 'Animation' },
  { id: 'emotion', label: '🥺 Drame', mode: 'top', genre: 'Drama' },
  { id: 'biopic', label: '🌍 Histoires Vraies', mode: 'top', genre: 'Biography' },
  { id: 'curated', label: '💎 Sélection FR (102)', mode: 'local', genre: '' }
];

const MOOD_TO_CINEMETA_GENRES = {
  rire: ['Comedy'],
  romance: ['Romance'],
  doudou: ['Family', 'Comedy'],
  twist: ['Mystery', 'Thriller', 'Crime'],
  action: ['Action', 'Adventure'],
  scifi: ['Sci-Fi', 'Fantasy'],
  frisson: ['Horror', 'Thriller'],
  emotion: ['Drama'],
  animation: ['Animation'],
  biopic: ['Biography', 'History']
};

const GENRE_FR_MAP = {
  Action: 'Action',
  Adventure: 'Aventure',
  Animation: 'Animation',
  Biography: 'Biographie',
  Comedy: 'Comédie',
  Crime: 'Policier',
  Documentary: 'Documentaire',
  Drama: 'Drame',
  Family: 'Famille',
  Fantasy: 'Fantaisie',
  History: 'Histoire',
  Horror: 'Horreur',
  Music: 'Musique',
  Musical: 'Comédie musicale',
  Mystery: 'Mystère',
  Romance: 'Romance',
  'Sci-Fi': 'Science-fiction',
  Sport: 'Sport',
  Thriller: 'Thriller',
  War: 'Guerre',
  Western: 'Western'
};

const PALETTES = [
  ['#4c38c9', '#0e1430', '#38bdf8'],
  ['#c92a76', '#141133', '#c084fc'],
  ['#1d78a6', '#0c152b', '#2ee6c5'],
  ['#6d28d9', '#0d1229', '#ff4d8d'],
  ['#0f766e', '#0c1829', '#7dd3fc']
];

// Global deduplicated movie registry (static 102 + infinite streamed movies)
const registryById = new Map();
const registryByImdb = new Map();
const translatedImdbSet = new Set();
const pageCache = new Map();

function seedCuratedRegistry() {
  for (const m of MOVIES) {
    registryById.set(m.id, m);
    if (m.imdbId) registryByImdb.set(m.imdbId, m);
  }
}
seedCuratedRegistry();

export function buildCinemetaCatalogUrl({ mode = 'top', genre = '', skip = 0 } = {}) {
  const safeMode = mode === 'imdbRating' ? 'imdbRating' : 'top';
  const parts = [];
  if (genre) parts.push(`genre=${encodeURIComponent(genre)}`);
  if (skip > 0) parts.push(`skip=${Math.floor(skip)}`);
  if (parts.length === 0) {
    return `${CINEMETA_BASE}/catalog/movie/${safeMode}.json`;
  }
  return `${CINEMETA_BASE}/catalog/movie/${safeMode}/${parts.join('&')}.json`;
}

export function buildCinemetaSearchUrl(query) {
  return `${CINEMETA_BASE}/catalog/movie/top/search=${encodeURIComponent(String(query || '').trim())}.json`;
}

function parseYear(val) {
  const m = String(val || '').match(/(19\d\d|20\d\d)/);
  return m ? Number(m[1]) : 2020;
}

function parseRuntimeMinutes(val) {
  if (typeof val === 'number' && val > 40) return Math.round(val);
  const m = String(val || '').match(/(\d+)\s*min/i);
  if (m) return Math.max(60, Math.min(260, Number(m[1])));
  return 112;
}

function inferMoodsFromGenres(rawGenres) {
  const moods = new Set();
  for (const g of rawGenres) {
    if (g === 'Comedy') { moods.add('rire'); moods.add('doudou'); }
    if (g === 'Family') moods.add('doudou');
    if (g === 'Romance') moods.add('romance');
    if (g === 'Thriller' || g === 'Mystery' || g === 'Crime') moods.add('twist');
    if (g === 'Action' || g === 'Adventure') moods.add('action');
    if (g === 'Sci-Fi' || g === 'Fantasy') moods.add('scifi');
    if (g === 'Horror') moods.add('frisson');
    if (g === 'Animation') moods.add('animation');
    if (g === 'Drama' || g === 'Music') moods.add('emotion');
    if (g === 'Biography' || g === 'History' || g === 'Sport') moods.add('biopic');
  }
  if (moods.size === 0) { moods.add('doudou'); moods.add('action'); }
  return Array.from(moods);
}

function buildWhyTonightFr(genresFr, rating, year) {
  const mainGenre = genresFr[0] || 'Cinéma';
  if (rating >= 8.2) return `Classé ${rating.toFixed(1)}/10 sur IMDb (${year}) : un incontournable ${mainGenre.toLowerCase()} salué dans le monde entier.`;
  if (rating >= 7.4) return `Très belle note (${rating.toFixed(1)}/10) pour ce film ${mainGenre.toLowerCase()} de ${year} issu du catalogue mondial.`;
  return `Découverte ${mainGenre.toLowerCase()} (${year}) issue du catalogue mondial — cliquez pour le synopsis et la bande-annonce.`;
}

export function convertCinemetaToMovie(meta) {
  if (!meta || !meta.id) return null;
  const imdbId = /^tt\d+$/.test(meta.id) ? meta.id : null;

  // Reuse curated French version if already in our 102 gems!
  if (imdbId && registryByImdb.has(imdbId)) {
    return registryByImdb.get(imdbId);
  }
  if (registryById.has(meta.id)) {
    return registryById.get(meta.id);
  }

  const rawGenres = Array.isArray(meta.genres) ? meta.genres : [];
  const genresFr = rawGenres.map((g) => GENRE_FR_MAP[g] || g).slice(0, 3);
  const year = parseYear(meta.releaseInfo || meta.year);
  const rating = Number(meta.imdbRating) || 7.2;
  const duration = parseRuntimeMinutes(meta.runtime);
  const isHorror = rawGenres.includes('Horror');
  const feelGood = !isHorror && (rawGenres.includes('Comedy') || rawGenres.includes('Family') || rawGenres.includes('Animation') || rawGenres.includes('Romance'));
  const posterUrl = meta.poster || getMetahubPosterUrl(imdbId);
  const hash = String(meta.id).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const ytTrailer = Array.isArray(meta.trailers) && meta.trailers[0]?.source ? meta.trailers[0].source : null;

  const movie = {
    id: imdbId || meta.id,
    imdbId,
    title: meta.name || 'Sans titre',
    originalTitle: meta.name || 'Sans titre',
    year,
    duration,
    rating: Math.min(9.9, Math.max(4.0, rating)),
    moods: inferMoodsFromGenres(rawGenres),
    vibe: rawGenres.includes('Animation') ? 'animation' : (year >= 2013 ? 'recent' : 'classic'),
    genres: genresFr.length > 0 ? genresFr : ['Cinéma'],
    platforms: [],
    platformsUnknown: true,
    isHorror,
    feelGood,
    palette: PALETTES[hash % PALETTES.length],
    pitch: meta.description || 'Chargement du résumé complet à l\'ouverture de la fiche…',
    whyTonight: buildWhyTonightFr(genresFr, rating, year),
    posterUrl,
    fallbackPosterUrl: getMetahubPosterUrl(imdbId),
    previewUrl: null,
    youtubeTrailerId: ytTrailer,
    director: Array.isArray(meta.director) ? meta.director.join(', ') : (meta.director || ''),
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 5) : [],
    isInfinite: true,
    needsFrenchDetails: true
  };

  registerMovie(movie);
  return movie;
}

export function registerMovie(movie) {
  if (!movie || !movie.id) return movie;
  if (movie.imdbId && registryByImdb.has(movie.imdbId)) {
    return registryByImdb.get(movie.imdbId);
  }
  registryById.set(movie.id, movie);
  if (movie.imdbId) registryByImdb.set(movie.imdbId, movie);
  return movie;
}

export function getMovieByAnyId(id) {
  if (!id) return null;
  return registryById.get(id) || registryByImdb.get(id) || null;
}

export function getAllInfiniteMovies() {
  return Array.from(registryById.values());
}

export function getInfiniteLoadedCount() {
  return registryById.size;
}

/**
 * Non-blocking batch French title resolution via Wikidata SPARQL (CORS-native).
 * Smoothly updates cards in-place if the official French release title differs from English.
 */
async function translateBatchToFrench(movies) {
  if (typeof fetch !== 'function') return;
  const toTranslate = movies
    .filter((m) => m && m.isInfinite && m.imdbId && !translatedImdbSet.has(m.imdbId))
    .slice(0, 45);
  if (toTranslate.length === 0) return;
  toTranslate.forEach((m) => translatedImdbSet.add(m.imdbId));

  try {
    const values = toTranslate.map((m) => `"${m.imdbId}"`).join(' ');
    const sparql = `SELECT ?imdb ?frLabel WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb . ?item rdfs:label ?frLabel . FILTER(LANG(?frLabel) = "fr") }`;
    const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(sparql)}`;
    const res = await fetch(url, { headers: { Accept: 'application/sparql-results+json' } });
    if (!res.ok) return;
    const json = await res.json();
    const rows = json?.results?.bindings || [];

    for (const row of rows) {
      const imdb = row.imdb?.value;
      const frTitle = row.frLabel?.value;
      if (!imdb || !frTitle) continue;
      const movie = registryByImdb.get(imdb);
      if (movie && movie.isInfinite && movie.title !== frTitle) {
        movie.title = frTitle;
        if (typeof document !== 'undefined') {
          document.querySelectorAll(`[data-movie-title-id="${CSS.escape(movie.id)}"]`).forEach((el) => {
            el.textContent = frTitle;
          });
        }
      }
    }
  } catch {
    // Non-blocking: original titles remain cleanly displayed
  }
}

/**
 * Fetches one infinite-scroll page (~50–100 movies) from Cinemeta IMDb catalog.
 */
export async function fetchInfinitePage({ mode = 'top', genre = '', skip = 0 } = {}) {
  const key = `${mode}|${genre}|${skip}`;
  if (pageCache.has(key)) return pageCache.get(key);

  const url = buildCinemetaCatalogUrl({ mode, genre, skip });
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const metas = Array.isArray(data.metas) ? data.metas : [];
  const items = metas
    .filter((m) => m && m.id && m.name && (m.poster || /^tt\d+$/.test(m.id)))
    .map(convertCinemetaToMovie)
    .filter(Boolean);

  const result = {
    items,
    nextSkip: skip + metas.length,
    hasMore: metas.length >= 20
  };
  pageCache.set(key, result);

  // Progressive French title upgrade in background
  translateBatchToFrench(items);

  return result;
}

/**
 * Resolves any single movie by IMDb ID (`tt...`) on demand (used by 2-phone Swipe Duo links & modals).
 */
export async function fetchMovieById(id) {
  const existing = getMovieByAnyId(id);
  if (existing && !existing.needsMetaFetch) return existing;
  if (!id || !/^tt\d+$/.test(id)) return existing;

  try {
    const res = await fetch(`${CINEMETA_BASE}/meta/movie/${encodeURIComponent(id)}.json`);
    if (!res.ok) return existing;
    const data = await res.json();
    if (!data || !data.meta) return existing;
    const movie = convertCinemetaToMovie(data.meta);
    if (movie) {
      movie.duration = parseRuntimeMinutes(data.meta.runtime || movie.duration);
      if (data.meta.description && movie.isInfinite) movie.pitch = data.meta.description;
      if (Array.isArray(data.meta.trailers) && data.meta.trailers[0]?.source) {
        movie.youtubeTrailerId = data.meta.trailers[0].source;
      }
      if (Array.isArray(data.meta.cast)) movie.cast = data.meta.cast.slice(0, 5);
      if (Array.isArray(data.meta.director)) movie.director = data.meta.director.join(', ');
      translateBatchToFrench([movie]);
    }
    return movie;
  } catch {
    return existing;
  }
}

/**
 * Enriches an opened movie detail modal with exact runtime, French synopsis, MP4 trailer & YouTube trailer.
 */
export async function enrichMovieFullDetails(movie) {
  if (!movie) return movie;
  const tasks = [];

  // 1. Cinemeta full meta (exact runtime, cast, official YouTube trailer ID)
  if (movie.imdbId) {
    tasks.push(
      fetch(`${CINEMETA_BASE}/meta/movie/${encodeURIComponent(movie.imdbId)}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const meta = data?.meta;
          if (!meta) return;
          if (meta.runtime) movie.duration = parseRuntimeMinutes(meta.runtime);
          if (Array.isArray(meta.trailers) && meta.trailers[0]?.source) {
            movie.youtubeTrailerId = meta.trailers[0].source;
          }
          if (Array.isArray(meta.cast) && meta.cast.length) movie.cast = meta.cast.slice(0, 5);
          if (Array.isArray(meta.director) && meta.director.length) movie.director = meta.director.join(', ');
          if (!movie.pitch || movie.pitch.startsWith('Chargement')) {
            movie.pitch = meta.description || movie.pitch;
          }
        })
        .catch(() => {})
    );
  }

  // 2. Apple iTunes FR JSONP (official French synopsis, French title & MP4 video trailer!)
  if (movie.needsFrenchDetails || !movie.previewUrl) {
    tasks.push(
      itunesJsonp({ term: movie.title || movie.originalTitle, limit: '6' })
        .then((data) => {
          const match = pickBestItunesResult(data.results, movie);
          if (!match) return;
          if (match.previewUrl) movie.previewUrl = match.previewUrl;
          if (match.trackTimeMillis) movie.duration = Math.max(65, Math.round(match.trackTimeMillis / 60000));
          if (movie.isInfinite) {
            if (match.trackName) movie.title = match.trackName;
            if (match.longDescription || match.shortDescription) {
              movie.pitch = match.longDescription || match.shortDescription;
              movie.needsFrenchDetails = false;
            }
            if (match.artworkUrl100) {
              movie.posterUrl = upgradeArtworkUrl(match.artworkUrl100);
            }
          }
        })
        .catch(() => {})
    );
  }

  await Promise.allSettled(tasks);

  // 3. Fallback French synopsis via French Wikipedia REST API if still needing French text
  if (movie.isInfinite && movie.needsFrenchDetails && movie.title) {
    try {
      const wikiRes = await fetch(`${FR_WIKI_SUMMARY}${encodeURIComponent(movie.title)}`);
      if (wikiRes.ok) {
        const w = await wikiRes.json();
        if (w && w.extract && w.extract.length > 60 && !String(w.type || '').includes('disambiguation')) {
          movie.pitch = w.extract;
          movie.needsFrenchDetails = false;
        }
      }
    } catch {
      // keep existing pitch
    }
  }

  return movie;
}

/**
 * Wikidata French title bridge -> resolves French film titles (including Netflix/Prime exclusives) to IMDb IDs.
 */
async function searchWikidataFrenchFilms(query) {
  try {
    const searchUrl = `${WIKIDATA_API}?action=wbsearchentities&language=fr&uselang=fr&type=item&limit=7&format=json&origin=*&search=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl);
    if (!res.ok) return [];
    const data = await res.json();
    const qids = (data.search || [])
      .filter((x) => {
        const d = String(x.description || '').toLowerCase();
        return d.includes('film') || d.includes('cinéma') || d.includes('movie') || d.includes('long métrage') || d.includes('long-métrage') || d.includes('animation');
      })
      .map((x) => x.id)
      .slice(0, 5);
    if (qids.length === 0) return [];

    const entUrl = `${WIKIDATA_API}?action=wbgetentities&ids=${qids.join('|')}&props=claims|labels|descriptions&languages=fr&format=json&origin=*`;
    const entRes = await fetch(entUrl);
    if (!entRes.ok) return [];
    const entData = await entRes.json();
    const entities = entData.entities || {};
    const movies = [];

    for (const qid of qids) {
      const ent = entities[qid];
      const imdbClaim = ent?.claims?.P345?.[0]?.mainsnak?.datavalue?.value;
      if (!imdbClaim || !/^tt\d+$/.test(imdbClaim)) continue;
      const frTitle = ent?.labels?.fr?.value;
      const existing = getMovieByAnyId(imdbClaim);
      if (existing) {
        movies.push(existing);
        continue;
      }
      const fetched = await fetchMovieById(imdbClaim);
      if (fetched) {
        if (frTitle && fetched.isInfinite) fetched.title = frTitle;
        movies.push(fetched);
      }
    }
    return movies;
  } catch {
    return [];
  }
}

/**
 * Universal live search across ALL cataloged movies worldwide (Local + Cinemeta IMDb + iTunes FR JSONP + Wikidata FR).
 */
export async function searchUniversalMovies(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const qLow = q.toLowerCase();

  // 1. Instant local matches from curated + already-loaded infinite registry
  const localMatches = getAllInfiniteMovies()
    .filter((m) =>
      m.title.toLowerCase().includes(qLow) ||
      (m.originalTitle || '').toLowerCase().includes(qLow)
    )
    .slice(0, 12);

  // 2. Parallel worldwide search across Cinemeta IMDb + iTunes FR JSONP + Wikidata FR
  const [cmRes, itRes, wdRes] = await Promise.allSettled([
    fetch(buildCinemetaSearchUrl(q))
      .then((r) => (r.ok ? r.json() : { metas: [] }))
      .then((d) => (d.metas || []).slice(0, 30).map(convertCinemetaToMovie).filter(Boolean)),
    searchLiveMovies(q, 24),
    searchWikidataFrenchFilms(q)
  ]);

  const combined = [];
  const seenKey = new Set();

  function addUnique(movie) {
    if (!movie || !movie.title) return;
    const key = movie.imdbId || `${movie.title.toLowerCase().replace(/[^a-z0-9]/g, '')}-${movie.year || ''}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    registerMovie(movie);
    combined.push(movie);
  }

  // Prioritize: Local curated FR -> Wikidata FR exact -> iTunes FR (FR titles/covers) -> Cinemeta IMDb (massive worldwide reach)
  localMatches.forEach(addUnique);
  if (wdRes.status === 'fulfilled') wdRes.value.forEach(addUnique);
  if (itRes.status === 'fulfilled') itRes.value.forEach(addUnique);
  if (cmRes.status === 'fulfilled') {
    cmRes.value.forEach(addUnique);
    translateBatchToFrench(cmRes.value);
  }

  return combined;
}

/**
 * Preloads fresh worldwide movie batches for a given mood or general discovery
 * so Mood Picker, Duel 1v1, and Swipe Duo have an inexhaustible stream of movies.
 */
const moodPageCursor = new Map();

export async function loadFreshInfinitePool(moodId = null) {
  const genres = moodId && MOOD_TO_CINEMETA_GENRES[moodId]
    ? MOOD_TO_CINEMETA_GENRES[moodId]
    : ['', 'Comedy', 'Romance', 'Thriller', 'Animation', 'Sci-Fi'];

  const pickedGenre = genres[Math.floor(Math.random() * genres.length)];
  const cursorKey = pickedGenre || 'top';
  const currentSkip = moodPageCursor.get(cursorKey) || 0;
  // Cycle smoothly across top 600 movies per genre (0 -> 50 -> 100 -> ... -> 500 -> 0)
  const nextCursor = currentSkip >= 500 ? 0 : currentSkip + 50;
  moodPageCursor.set(cursorKey, nextCursor);

  try {
    const { items } = await fetchInfinitePage({ mode: 'top', genre: pickedGenre, skip: currentSkip });
    return items;
  } catch {
    return [];
  }
}

/**
 * Gentle startup bootstrap loading initial top worldwide pages in the background.
 */
export function bootstrapInfiniteCatalog() {
  if (typeof fetch !== 'function') return;
  Promise.allSettled([
    fetchInfinitePage({ mode: 'top', genre: '', skip: 0 }),
    fetchInfinitePage({ mode: 'imdbRating', genre: '', skip: 0 })
  ]).then(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cineduo:catalog-grown', { detail: { count: getInfiniteLoadedCount() } }));
    }
  });
}
