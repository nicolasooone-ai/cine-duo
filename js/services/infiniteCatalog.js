// ============================================================================
// CinéDuo — Infinite Worldwide Cinema Engine (100% French Synopses Guaranteed)
// Cinemeta IMDb + Wikidata SPARQL FR + Wikipédia France Batch Extracts + Embedded Trailers
// ============================================================================

import { MOVIES } from '../data/movies.js?v=10';
import { getMetahubPosterUrl } from './posterService.js?v=10';

const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const FR_WIKI_API = 'https://fr.wikipedia.org/w/api.php';

export const INFINITE_CATEGORIES = [
  { id: 'popular', label: 'Populaires', mode: 'top', genre: '' },
  { id: 'top-rated', label: 'Top IMDb', mode: 'imdbRating', genre: '' },
  { id: 'comedie', label: 'Comédie', mode: 'top', genre: 'Comedy' },
  { id: 'romance', label: 'Romance', mode: 'top', genre: 'Romance' },
  { id: 'feelgood', label: 'Feel-Good', mode: 'top', genre: 'Family' },
  { id: 'thriller', label: 'Thriller & Enquête', mode: 'top', genre: 'Mystery' },
  { id: 'action', label: 'Action & Aventure', mode: 'top', genre: 'Action' },
  { id: 'scifi', label: 'SF & Fantastique', mode: 'top', genre: 'Sci-Fi' },
  { id: 'frisson', label: 'Horreur & Frisson', mode: 'top', genre: 'Horror' },
  { id: 'animation', label: 'Animation', mode: 'top', genre: 'Animation' },
  { id: 'drame', label: 'Drame & Émotion', mode: 'top', genre: 'Drama' },
  { id: 'biopic', label: 'Histoire Vraie', mode: 'top', genre: 'Biography' },
  { id: 'curated', label: 'Sélection CinéDuo (102)', mode: 'local', genre: '' }
];

const CAT_TO_CINEMETA_GENRES = {
  comedie: ['Comedy'],
  romance: ['Romance'],
  feelgood: ['Family', 'Comedy'],
  thriller: ['Mystery', 'Thriller', 'Crime'],
  action: ['Action', 'Adventure'],
  scifi: ['Sci-Fi', 'Fantasy'],
  frisson: ['Horror', 'Thriller'],
  drame: ['Drama'],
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
  Fantasy: 'Fantastique',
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
  ['#c47a83', '#2a1d20', '#e8cfc0'],
  ['#b57e8a', '#241b20', '#ecd8ce'],
  ['#8ca599', '#1f2422', '#e4d4c6'],
  ['#b38c7c', '#261e1b', '#f0dad2'],
  ['#9f8498', '#221c22', '#e8d4cc']
];

const registryById = new Map();
const registryByImdb = new Map();
const frenchHydratedSet = new Set();
const pageCache = new Map();

function seedCuratedRegistry() {
  MOVIES.forEach((m, idx) => {
    if (typeof m.popularityRank !== 'number') {
      m.popularityRank = idx;
    }
    registryById.set(m.id, m);
    if (m.imdbId) registryByImdb.set(m.imdbId, m);
  });
}
seedCuratedRegistry();

/**
 * Lightweight French language guard ensuring no English synopsis ever slips into UI text.
 */
export function isFrenchText(text) {
  const s = String(text || '').toLowerCase();
  if (s.length < 15) return false;
  const frHits = (s.match(/\b(le|la|les|un|une|des|du|de|dans|avec|pour|sur|est|son|sa|ses|qui|que|mais|par|film|sorti|histoire|vie|réalisé|noté|ce|cette|aux|entre|après|avant)\b/g) || []).length;
  const enHits = (s.match(/\b(the|and|with|from|his|her|their|when|after|into|about|where|which|that|this|story|young|must|who|lives|finds)\b/g) || []).length;
  const hasAccents = /[éèêëàâùûîïôçœ]/i.test(s);
  return (frHits >= 2 && frHits >= enHits) || (hasAccents && frHits >= 1 && enHits <= 2);
}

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

function mapRawGenresToCategories(rawGenres) {
  const cats = [];
  const add = (c) => { if (!cats.includes(c)) cats.push(c); };
  const isHorror = rawGenres.includes('Horror');

  for (const g of rawGenres) {
    if (g === 'Animation') add('animation');
    else if (g === 'Comedy') add('comedie');
    else if (g === 'Romance') add('romance');
    else if (g === 'Family' && !isHorror) add('feelgood');
    else if (g === 'Horror') add('frisson');
    else if (g === 'Thriller' || g === 'Mystery' || g === 'Crime') add('thriller');
    else if (g === 'Action' || g === 'Adventure') add('action');
    else if (g === 'Sci-Fi' || g === 'Fantasy') add('scifi');
    else if (g === 'Biography' || g === 'History') add('biopic');
    else if (g === 'Drama') add('drame');
  }
  if (cats.length === 0) cats.push('drame');
  return cats;
}

function buildFrenchPlaceholderPitch(genresFr, year, rating, director, cast) {
  const gText = genresFr.length > 0 ? genresFr.join(', ').toLowerCase() : 'cinéma';
  const dirPart = director ? `, réalisé par ${director}` : '';
  const castPart = Array.isArray(cast) && cast.length > 0 ? ` avec ${cast.slice(0, 3).join(', ')}` : '';
  return `Film (${gText}) sorti en ${year}${dirPart}${castPart}, noté ${rating.toFixed(1)}/10 sur IMDb.`;
}

function buildWhyTonightFr(genresFr, rating, year) {
  const mainGenre = genresFr[0] || 'Cinéma';
  if (rating >= 8.2) return `Noté ${rating.toFixed(1)}/10 (${year}) : un incontournable ${mainGenre.toLowerCase()} salué par le public.`;
  if (rating >= 7.4) return `Très belle note (${rating.toFixed(1)}/10) pour ce film ${mainGenre.toLowerCase()} de ${year}.`;
  return `Découverte ${mainGenre.toLowerCase()} (${year}) issue du catalogue mondial.`;
}

export function convertCinemetaToMovie(meta) {
  if (!meta || !meta.id) return null;
  const imdbId = /^tt\d+$/.test(meta.id) ? meta.id : null;

  if (imdbId && registryByImdb.has(imdbId)) {
    return registryByImdb.get(imdbId);
  }
  if (registryById.has(meta.id)) {
    return registryById.get(meta.id);
  }

  const rawGenres = Array.isArray(meta.genres) ? meta.genres : [];
  const genresFr = rawGenres.map((g) => GENRE_FR_MAP[g] || g).slice(0, 3);
  const categories = mapRawGenresToCategories(rawGenres);
  const year = parseYear(meta.releaseInfo || meta.year);
  const rating = Number(meta.imdbRating) || 7.2;
  const duration = parseRuntimeMinutes(meta.runtime);
  const isHorror = rawGenres.includes('Horror');
  const feelGood = !isHorror && (rawGenres.includes('Comedy') || rawGenres.includes('Family') || rawGenres.includes('Animation') || rawGenres.includes('Romance'));
  const posterUrl = meta.poster || getMetahubPosterUrl(imdbId);
  const hash = String(meta.id).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const ytTrailer = Array.isArray(meta.trailers) && meta.trailers[0]?.source ? meta.trailers[0].source : null;
  const director = Array.isArray(meta.director) ? meta.director.join(', ') : (meta.director || '');
  const cast = Array.isArray(meta.cast) ? meta.cast.slice(0, 5) : [];

  // STRICT 100% FRENCH RULE: NEVER copy English `meta.description` into `movie.pitch`!
  const frenchPitch = buildFrenchPlaceholderPitch(genresFr, year, rating, director, cast);

  const movie = {
    id: imdbId || meta.id,
    imdbId,
    title: meta.name || 'Sans titre',
    originalTitle: meta.name || 'Sans titre',
    year,
    duration,
    rating: Math.min(9.9, Math.max(4.0, rating)),
    categories,
    moods: categories,
    vibe: rawGenres.includes('Animation') ? 'animation' : (year >= 2016 ? 'recent' : 'classic'),
    genres: genresFr.length > 0 ? genresFr : ['Cinéma'],
    platforms: [],
    platformsUnknown: true,
    isHorror,
    feelGood,
    palette: PALETTES[hash % PALETTES.length],
    pitch: frenchPitch,
    whyTonight: buildWhyTonightFr(genresFr, rating, year),
    posterUrl,
    fallbackPosterUrl: getMetahubPosterUrl(imdbId),
    previewUrl: null,
    youtubeTrailerId: ytTrailer,
    director,
    cast,
    frWikiTitle: null,
    hasWikiFrenchPitch: false,
    isInfinite: true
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

function cleanWikiExtract(text) {
  if (!text) return '';
  return String(text)
    .replace(/\([^)]*prononciation[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fetches rich French extracts in batches of 20 titles from French Wikipedia (CORS-native `origin=*`).
 */
async function fetchFrenchWikiExtracts(wikiTitleToMovie) {
  const entries = Array.from(wikiTitleToMovie.entries());
  for (let i = 0; i < entries.length; i += 20) {
    const chunk = entries.slice(i, i + 20);
    const titlesParam = chunk.map(([t]) => t).join('|');
    try {
      const url = `${FR_WIKI_API}?action=query&prop=extracts&exintro=1&explaintext=1&exsentences=4&redirects=1&format=json&origin=*&titles=${encodeURIComponent(titlesParam)}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      const normalizedMap = new Map();
      (data?.query?.normalized || []).forEach((n) => normalizedMap.set(n.to, n.from));
      (data?.query?.redirects || []).forEach((r) => normalizedMap.set(r.to, r.from));

      for (const page of pages) {
        const extract = cleanWikiExtract(page.extract);
        if (!extract || extract.length < 40 || !isFrenchText(extract)) continue;
        const origKey = normalizedMap.get(page.title) || page.title;
        const movie = wikiTitleToMovie.get(origKey) || wikiTitleToMovie.get(page.title);
        if (movie && movie.isInfinite) {
          movie.pitch = extract;
          movie.hasWikiFrenchPitch = true;
        }
      }
    } catch {
      // keep clean French placeholder pitch
    }
  }
}

/**
 * Batch-hydrates French movie titles + French Wikipedia synopses via Wikidata SPARQL + Wikipédia FR (100% CORS `*`).
 */
async function hydrateFrenchBatch(movies) {
  if (typeof fetch !== 'function') return;
  const toHydrate = movies
    .filter((m) => m && m.isInfinite && m.imdbId && !frenchHydratedSet.has(m.imdbId))
    .slice(0, 45);
  if (toHydrate.length === 0) return;
  toHydrate.forEach((m) => frenchHydratedSet.add(m.imdbId));

  try {
    const values = toHydrate.map((m) => `"${m.imdbId}"`).join(' ');
    const sparql = `SELECT ?imdb ?frLabel ?frDesc ?frWiki WHERE {
      VALUES ?imdb { ${values} }
      ?item wdt:P345 ?imdb .
      OPTIONAL { ?item rdfs:label ?frLabel . FILTER(LANG(?frLabel) = "fr") }
      OPTIONAL { ?item schema:description ?frDesc . FILTER(LANG(?frDesc) = "fr") }
      OPTIONAL {
        ?sl schema:about ?item ;
            schema:isPartOf <https://fr.wikipedia.org/> ;
            schema:name ?frWiki .
      }
    }`;
    const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(sparql)}`;
    const res = await fetch(url, { headers: { Accept: 'application/sparql-results+json' } });
    if (!res.ok) return;
    const json = await res.json();
    const rows = json?.results?.bindings || [];
    const wikiTitleMap = new Map();

    for (const row of rows) {
      const imdb = row.imdb?.value;
      const frTitle = row.frLabel?.value;
      const frDesc = row.frDesc?.value;
      const frWiki = row.frWiki?.value;
      if (!imdb) continue;
      const movie = registryByImdb.get(imdb);
      if (!movie || !movie.isInfinite) continue;

      if (frTitle && movie.title !== frTitle) {
        movie.title = frTitle;
        if (typeof document !== 'undefined') {
          document.querySelectorAll(`[data-movie-title-id="${CSS.escape(movie.id)}"]`).forEach((el) => {
            el.textContent = frTitle;
          });
        }
      }
      if (frDesc && isFrenchText(frDesc) && !movie.hasWikiFrenchPitch) {
        const cap = frDesc.charAt(0).toUpperCase() + frDesc.slice(1);
        movie.pitch = `${cap} (${movie.year}) — noté ${Number(movie.rating).toFixed(1)}/10 sur IMDb.`;
      }
      if (frWiki) {
        movie.frWikiTitle = frWiki;
        wikiTitleMap.set(frWiki, movie);
      }
    }

    if (wikiTitleMap.size > 0) {
      await fetchFrenchWikiExtracts(wikiTitleMap);
    }
  } catch {
    // Graceful non-blocking fallback: clean French placeholder stays displayed
  }
}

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
    .map((meta, idx) => {
      const mv = convertCinemetaToMovie(meta);
      if (mv) {
        const rank = mode === 'top' ? 100 + skip + idx : 900 + skip + idx;
        if (typeof mv.popularityRank !== 'number' || (mode === 'top' && rank < mv.popularityRank)) {
          mv.popularityRank = rank;
        }
      }
      return mv;
    })
    .filter(Boolean);

  const result = {
    items,
    nextSkip: skip + metas.length,
    hasMore: metas.length >= 20
  };
  pageCache.set(key, result);

  // Progressive French titles & French Wikipedia synopses
  hydrateFrenchBatch(items);

  return result;
}

export async function fetchMovieById(id) {
  const existing = getMovieByAnyId(id);
  if (existing && existing.youtubeTrailerId && (!existing.isInfinite || existing.hasWikiFrenchPitch)) {
    return existing;
  }
  if (!id || !/^tt\d+$/.test(id)) return existing;

  try {
    const res = await fetch(`${CINEMETA_BASE}/meta/movie/${encodeURIComponent(id)}.json`);
    if (!res.ok) return existing;
    const data = await res.json();
    if (!data || !data.meta) return existing;
    const movie = convertCinemetaToMovie(data.meta);
    if (movie) {
      movie.duration = parseRuntimeMinutes(data.meta.runtime || movie.duration);
      if (Array.isArray(data.meta.trailers) && data.meta.trailers[0]?.source) {
        movie.youtubeTrailerId = data.meta.trailers[0].source;
      }
      if (Array.isArray(data.meta.cast)) movie.cast = data.meta.cast.slice(0, 5);
      if (Array.isArray(data.meta.director)) movie.director = data.meta.director.join(', ');
      if (movie.isInfinite && !movie.hasWikiFrenchPitch) {
        movie.pitch = buildFrenchPlaceholderPitch(movie.genres, movie.year, movie.rating, movie.director, movie.cast);
        await hydrateFrenchBatch([movie]);
      }
    }
    return movie;
  } catch {
    return existing;
  }
}

/**
 * Fetches complete movie metadata on modal open: exact runtime, official embedded YouTube trailer ID,
 * cast/director, AND rich French Wikipedia Synopsis section when available (NEVER English).
 */
export async function enrichMovieFullDetails(movie) {
  if (!movie) return movie;
  const tasks = [];

  // 1. Cinemeta full meta for exact runtime, cast, director & embedded YouTube trailer ID
  if (movie.imdbId && (!movie.youtubeTrailerId || !movie.cast?.length || movie.isInfinite)) {
    tasks.push(
      fetch(`${CINEMETA_BASE}/meta/movie/${encodeURIComponent(movie.imdbId)}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const meta = data?.meta;
          if (!meta) return;
          if (meta.runtime) movie.duration = parseRuntimeMinutes(meta.runtime);
          if (!movie.youtubeTrailerId && Array.isArray(meta.trailers) && meta.trailers[0]?.source) {
            movie.youtubeTrailerId = meta.trailers[0].source;
          }
          if (Array.isArray(meta.cast) && meta.cast.length) movie.cast = meta.cast.slice(0, 5);
          if (Array.isArray(meta.director) && meta.director.length) movie.director = meta.director.join(', ');
          if (movie.isInfinite && !movie.hasWikiFrenchPitch) {
            movie.pitch = buildFrenchPlaceholderPitch(movie.genres, movie.year, movie.rating, movie.director, movie.cast);
          }
        })
        .catch(() => {})
    );
  }

  // 2. French Wikipedia full intro/synopsis for infinite catalog movies
  if (movie.isInfinite && !movie.hasWikiFrenchPitch) {
    tasks.push(
      (async () => {
        if (!movie.frWikiTitle) {
          await hydrateFrenchBatch([movie]);
        }
        if (!movie.hasWikiFrenchPitch) {
          const titleGuess = movie.frWikiTitle || movie.title;
          const url = `${FR_WIKI_API}?action=query&prop=extracts&exintro=1&explaintext=1&exchars=750&redirects=1&format=json&origin=*&titles=${encodeURIComponent(titleGuess)}`;
          const res = await fetch(url);
          if (res.ok) {
            const d = await res.json();
            const page = Object.values(d?.query?.pages || {})[0];
            const ext = cleanWikiExtract(page?.extract);
            if (ext && ext.length > 50 && isFrenchText(ext)) {
              movie.pitch = ext;
              movie.hasWikiFrenchPitch = true;
            }
          }
        }
      })().catch(() => {})
    );
  }

  await Promise.allSettled(tasks);
  return movie;
}

/**
 * Wikidata French title search bridge -> finds ANY film by its French title and resolves its IMDb ID.
 */
async function searchWikidataFrenchFilms(query) {
  try {
    const searchUrl = `${WIKIDATA_API}?action=wbsearchentities&language=fr&uselang=fr&type=item&limit=8&format=json&origin=*&search=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl);
    if (!res.ok) return [];
    const data = await res.json();
    const qids = (data.search || [])
      .filter((x) => {
        const d = String(x.description || '').toLowerCase();
        return d.includes('film') || d.includes('cinéma') || d.includes('movie') || d.includes('long métrage') || d.includes('long-métrage') || d.includes('animation');
      })
      .map((x) => x.id)
      .slice(0, 6);
    if (qids.length === 0) return [];

    const entUrl = `${WIKIDATA_API}?action=wbgetentities&ids=${qids.join('|')}&props=claims|labels|sitelinks&languages=fr&format=json&origin=*`;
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
      const frWiki = ent?.sitelinks?.frwiki?.title;
      const existing = getMovieByAnyId(imdbClaim);
      if (existing) {
        movies.push(existing);
        continue;
      }
      const fetched = await fetchMovieById(imdbClaim);
      if (fetched) {
        if (frTitle && fetched.isInfinite) fetched.title = frTitle;
        if (frWiki) fetched.frWikiTitle = frWiki;
        movies.push(fetched);
      }
    }
    return movies;
  } catch {
    return [];
  }
}

/**
 * Universal search across ALL cataloged movies (Local FR + Wikidata FR + Cinemeta IMDb, 100% French pitches).
 */
export async function searchUniversalMovies(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const qLow = q.toLowerCase();

  const localMatches = getAllInfiniteMovies()
    .filter((m) =>
      m.title.toLowerCase().includes(qLow) ||
      (m.originalTitle || '').toLowerCase().includes(qLow)
    )
    .slice(0, 12);

  const [cmRes, wdRes] = await Promise.allSettled([
    fetch(buildCinemetaSearchUrl(q))
      .then((r) => (r.ok ? r.json() : { metas: [] }))
      .then((d) => (d.metas || []).slice(0, 30).map(convertCinemetaToMovie).filter(Boolean)),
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

  localMatches.forEach(addUnique);
  if (wdRes.status === 'fulfilled') wdRes.value.forEach(addUnique);
  if (cmRes.status === 'fulfilled') {
    cmRes.value.forEach(addUnique);
    hydrateFrenchBatch(cmRes.value);
  }

  return combined;
}

const catPageCursor = new Map();

export async function loadFreshInfinitePool(categoryId = null, preferredCategories = [], randomness = 35) {
  let effectiveCat = categoryId;
  if (!effectiveCat && Array.isArray(preferredCategories) && preferredCategories.length > 0) {
    const useTaste = Math.random() * 100 >= Math.max(0, Math.min(100, Number(randomness) || 0));
    if (useTaste) {
      effectiveCat = preferredCategories[Math.floor(Math.random() * Math.min(3, preferredCategories.length))];
    }
  }
  const genres = effectiveCat && CAT_TO_CINEMETA_GENRES[effectiveCat]
    ? CAT_TO_CINEMETA_GENRES[effectiveCat]
    : ['', 'Comedy', 'Romance', 'Mystery', 'Animation', 'Sci-Fi'];

  const pickedGenre = genres[Math.floor(Math.random() * genres.length)];
  const cursorKey = pickedGenre || 'top';
  const currentSkip = catPageCursor.get(cursorKey) || 0;
  const nextCursor = currentSkip >= 500 ? 0 : currentSkip + 50;
  catPageCursor.set(cursorKey, nextCursor);

  try {
    const { items } = await fetchInfinitePage({ mode: 'top', genre: pickedGenre, skip: currentSkip });
    return items;
  } catch {
    return [];
  }
}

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
