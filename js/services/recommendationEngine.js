// ============================================================================
// CinéDuo — Moteur d'Affinité Carnet Ciné & Jauge d'Aléatoire Globale (0%–100%)
// ============================================================================

import { MOVIES, MOOD_META } from '../data/movies.js?v=12';

function clamp(min, max, val) {
  return Math.max(min, Math.min(max, val));
}

function normalizeToken(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]+/g, ' ')
    .trim();
}

function extractGenreTokens(movie) {
  const out = new Set();
  const genres = Array.isArray(movie?.genres) ? movie.genres : [];
  for (const g of genres) {
    const norm = normalizeToken(g);
    if (!norm) continue;
    out.add(norm);
    norm.split(/[\s-]+/).forEach((part) => {
      if (part.length >= 4) out.add(part);
    });
  }
  return Array.from(out);
}

function extractCategories(movie) {
  if (Array.isArray(movie?.categories) && movie.categories.length > 0) {
    return movie.categories;
  }
  return Array.isArray(movie?.moods) ? movie.moods : [];
}

function starWeight(stars) {
  const s = Number(stars) || 5;
  if (s >= 5) return 2.6;
  if (s === 4) return 1.8;
  if (s === 3) return 0.8;
  if (s === 2) return -0.7;
  return -1.6;
}

/**
 * Deterministic fast hash in [0, 1) for stable UI rails while varying cleanly with seed.
 */
export function seededUnitNoise(key, seed = 1) {
  const str = `${key || ''}|${seed}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function describeRandomnessLevel(pct) {
  const v = clamp(0, 100, Math.round(Number(pct) || 0));
  if (v <= 15) return '100% fidèle à votre Carnet Ciné';
  if (v <= 40) return 'Très proche de vos films aimés';
  if (v <= 65) return 'Équilibre affinité & découverte';
  if (v <= 89) return 'Exploration large & surprises';
  return '100% aléatoire (pur hasard)';
}

function resolveMovieLookup(allKnownMovies = []) {
  const byId = new Map();
  const byImdb = new Map();
  for (const m of MOVIES) {
    byId.set(m.id, m);
    if (m.imdbId) byImdb.set(m.imdbId, m);
  }
  for (const m of allKnownMovies) {
    if (!m || !m.id) continue;
    byId.set(m.id, m);
    if (m.imdbId) byImdb.set(m.imdbId, m);
  }
  return (id, fallbackData) => byId.get(id) || byImdb.get(id) || fallbackData || null;
}

/**
 * Builds the couple's cinema taste profile from `state.watched` (Carnet Ciné) + secondary `state.jars` signal.
 */
export function buildTasteProfile(state, allKnownMovies = []) {
  const lookup = resolveMovieLookup(allKnownMovies);
  const watchedRaw = Array.isArray(state?.watched) ? state.watched : [];
  const jarsRaw = Array.isArray(state?.jars) ? state.jars : [];

  const catWeights = new Map();
  const genreWeights = new Map();
  const directorWeights = new Map();
  const castWeights = new Map();
  const likedAnchors = [];
  const watchedMovies = [];
  const jarMovies = [];

  let durSum = 0;
  let durWeight = 0;
  let feelGoodPos = 0;
  let feelGoodTotal = 0;

  function addMapWeight(map, key, delta) {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + delta);
  }

  function absorbMovie(movie, weight, isPositiveAnchor, sourceKind) {
    if (!movie) return;
    const cats = extractCategories(movie);
    cats.forEach((cat, idx) => {
      addMapWeight(catWeights, cat, weight * (idx === 0 ? 1.0 : 0.65));
    });

    const gTokens = extractGenreTokens(movie);
    gTokens.forEach((tok) => addMapWeight(genreWeights, tok, weight * 0.7));

    if (movie.director) {
      addMapWeight(directorWeights, normalizeToken(movie.director), weight * 1.4);
    }
    if (Array.isArray(movie.cast)) {
      movie.cast.forEach((actor) => addMapWeight(castWeights, normalizeToken(actor), weight * 0.8));
    }

    if (weight > 0) {
      const dur = Number(movie.duration) || 110;
      durSum += dur * weight;
      durWeight += weight;
      feelGoodTotal += weight;
      if (movie.feelGood) feelGoodPos += weight;
    }

    if (isPositiveAnchor) {
      likedAnchors.push({
        movie,
        weight,
        sourceKind,
        cats,
        genreTokens: new Set(gTokens),
        directorNorm: normalizeToken(movie.director),
        castNorms: new Set((Array.isArray(movie.cast) ? movie.cast : []).map(normalizeToken).filter(Boolean))
      });
    }
  }

  watchedRaw.forEach((entry, idx) => {
    const movie = lookup(entry.movieId, entry.movieData);
    if (!movie) return;
    watchedMovies.push(movie);
    const stars = Number(entry.stars) || 5;
    const recency = 1 + 0.2 * Math.exp(-idx / 8);
    const w = starWeight(stars) * recency;
    absorbMovie(movie, w, stars >= 4, 'watched');
  });

  // Secondary gentle signal from Bocal watchlist (never overrides Carnet Ciné)
  const watchedIdSet = new Set(watchedMovies.map((m) => m.id));
  jarsRaw.forEach((entry, idx) => {
    const movie = lookup(entry.movieId, entry.movieData);
    if (!movie || watchedIdSet.has(movie.id)) return;
    jarMovies.push(movie);
    const w = (watchedMovies.length > 0 ? 0.45 : 1.15) * (1 + 0.1 * Math.exp(-idx / 8));
    absorbMovie(movie, w, watchedMovies.length === 0, 'jar');
  });

  const maxCatPos = Math.max(1, ...Array.from(catWeights.values()).filter((v) => v > 0), 1);
  const maxGenrePos = Math.max(1, ...Array.from(genreWeights.values()).filter((v) => v > 0), 1);
  const maxDirPos = Math.max(1, ...Array.from(directorWeights.values()).filter((v) => v > 0), 1);
  const maxCastPos = Math.max(1, ...Array.from(castWeights.values()).filter((v) => v > 0), 1);

  const topCategories = Array.from(catWeights.entries())
    .filter(([, w]) => w > 0.25)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const topCategoryLabels = topCategories
    .slice(0, 3)
    .map((id) => MOOD_META[id]?.label || id);

  const anchorTitles = likedAnchors
    .filter((a) => a.sourceKind === 'watched')
    .slice(0, 3)
    .map((a) => a.movie.title);

  return {
    hasWatched: watchedMovies.length > 0,
    hasSeeds: watchedMovies.length > 0 || jarMovies.length > 0,
    watchedCount: watchedMovies.length,
    jarSeedCount: jarMovies.length,
    catWeights,
    genreWeights,
    directorWeights,
    castWeights,
    maxCatPos,
    maxGenrePos,
    maxDirPos,
    maxCastPos,
    preferredDuration: durWeight > 0 ? durSum / durWeight : 112,
    feelGoodRatio: feelGoodTotal > 0 ? feelGoodPos / feelGoodTotal : 0.6,
    likedAnchors,
    topCategories,
    topCategoryLabels,
    anchorTitles
  };
}

/**
 * Computes normalized affinity score [0..1] + concise French explanation against the couple's taste profile.
 */
export function scoreMovieAffinity(movie, profile) {
  if (!movie) return { affinity: 0.4, reason: null, anchorTitle: null };

  const rating = Number(movie.rating) || 7.2;
  const qualityPart = clamp(0, 1, (rating - 5.8) / 3.4);

  if (!profile || !profile.hasSeeds) {
    const dur = Number(movie.duration) || 110;
    const coupleDur = dur >= 90 && dur <= 132 ? 0.1 : 0.03;
    const fg = movie.feelGood ? 0.1 : 0.02;
    const baseline = clamp(0.32, 0.92, 0.35 + qualityPart * 0.38 + coupleDur + fg - (movie.isHorror ? 0.14 : 0));
    return { affinity: baseline, reason: null, anchorTitle: null };
  }

  // 1. Category alignment (0..0.48)
  const cats = extractCategories(movie);
  let catScoreRaw = 0;
  let bestSharedCat = null;
  let bestSharedCatVal = 0;
  cats.forEach((c, idx) => {
    const w = profile.catWeights.get(c) || 0;
    catScoreRaw += w * (idx === 0 ? 1.0 : 0.55);
    if (w > bestSharedCatVal) {
      bestSharedCatVal = w;
      bestSharedCat = c;
    }
  });
  const catNorm = clamp(-0.25, 1, catScoreRaw / (profile.maxCatPos * 1.25));
  const catPart = Math.max(0, catNorm) * 0.48 + Math.min(0, catNorm) * 0.25;

  // 2. Genre / theme token overlap (0..0.24)
  const gTokens = extractGenreTokens(movie);
  let gSum = 0;
  for (const tok of gTokens) {
    gSum += profile.genreWeights.get(tok) || 0;
  }
  const genreNorm = clamp(-0.2, 1, gSum / (profile.maxGenrePos * 1.8));
  const genrePart = Math.max(0, genreNorm) * 0.24;

  // 3. Director & Cast affinity (0..0.14)
  let peopleScore = 0;
  const dirNorm = normalizeToken(movie.director);
  if (dirNorm && profile.directorWeights.has(dirNorm)) {
    peopleScore += clamp(0, 1, (profile.directorWeights.get(dirNorm) || 0) / profile.maxDirPos) * 0.10;
  }
  if (Array.isArray(movie.cast)) {
    let castHits = 0;
    for (const actor of movie.cast) {
      const an = normalizeToken(actor);
      if (an && (profile.castWeights.get(an) || 0) > 0) castHits += 1;
    }
    peopleScore += Math.min(0.06, castHits * 0.03);
  }
  const peoplePart = Math.min(0.14, peopleScore);

  // 4. Feel-good & duration proximity (0..0.08)
  const dur = Number(movie.duration) || 110;
  const durProx = clamp(0, 1, 1 - Math.abs(dur - profile.preferredDuration) / 65);
  const fgMatch = movie.feelGood ? profile.feelGoodRatio : (1 - profile.feelGoodRatio);
  const vibePart = (durProx * 0.5 + fgMatch * 0.5) * 0.08;

  // 5. Quality tie-breaker (0..0.06)
  const qualPart = qualityPart * 0.06;

  const affinity = clamp(0.02, 0.99, 0.04 + catPart + genrePart + peoplePart + vibePart + qualPart);

  // 6. Find single closest liked Carnet Ciné anchor movie for human-readable explanation
  let bestAnchor = null;
  let bestPairSim = 0;
  const candGenreSet = new Set(gTokens);
  const candCastSet = new Set((Array.isArray(movie.cast) ? movie.cast : []).map(normalizeToken).filter(Boolean));

  for (const anchor of profile.likedAnchors) {
    if (anchor.movie.id === movie.id || (movie.imdbId && anchor.movie.imdbId === movie.imdbId)) continue;
    let sim = 0;
    if (cats[0] && anchor.cats[0] && cats[0] === anchor.cats[0]) sim += 3.0;
    for (const c of cats) {
      if (anchor.cats.includes(c)) sim += 1.4;
    }
    for (const tok of candGenreSet) {
      if (anchor.genreTokens.has(tok)) sim += 0.9;
    }
    if (dirNorm && anchor.directorNorm && dirNorm === anchor.directorNorm) sim += 3.2;
    for (const a of candCastSet) {
      if (anchor.castNorms.has(a)) sim += 1.5;
    }
    sim *= (0.85 + Math.min(0.4, anchor.weight * 0.1));
    if (sim > bestPairSim) {
      bestPairSim = sim;
      bestAnchor = anchor;
    }
  }

  let reason = null;
  let anchorTitle = null;
  if (bestAnchor && bestPairSim >= 3.2) {
    anchorTitle = bestAnchor.movie.title;
    const shortTitle = anchorTitle.length > 22 ? `${anchorTitle.slice(0, 21).trim()}…` : anchorTitle;
    reason = `Comme ${shortTitle}`;
  } else if (bestSharedCat && bestSharedCatVal >= 0.8 && MOOD_META[bestSharedCat]) {
    reason = MOOD_META[bestSharedCat].label;
  }

  return { affinity, reason, anchorTitle };
}

/**
 * Ranks movies continuously from 0% (strict Carnet Ciné affinity) to 100% (full random discovery).
 */
export function rankWithRandomness(movies, state, options = {}) {
  const list = Array.isArray(movies) ? movies : [];
  if (list.length === 0) return [];

  const profile = options.profile || buildTasteProfile(state, options.allKnownMovies || list);
  const pct = clamp(0, 100, Number(state?.filters?.randomness ?? 35));
  const r = pct / 100;
  const seed = options.seed ?? 1;
  const freshRandom = Boolean(options.freshRandom);

  const ranked = list.map((movie) => {
    const { affinity, reason, anchorTitle } = scoreMovieAffinity(movie, profile);
    const noise = freshRandom ? Math.random() : seededUnitNoise(movie.id || movie.title, seed);
    const finalScore = r === 0
      ? affinity
      : r === 1
        ? noise
        : (1 - r) * affinity + r * noise;

    return {
      movie,
      affinity,
      finalScore,
      reason: pct <= 80 ? reason : null,
      anchorTitle
    };
  });

  ranked.sort((a, b) =>
    b.finalScore - a.finalScore ||
    b.affinity - a.affinity ||
    (Number(b.movie.rating) || 0) - (Number(a.movie.rating) || 0)
  );

  return ranked;
}

/**
 * Draws a deck of `count` movies honoring `state.filters.randomness` (0% = deterministic top affinity, 100% = uniform random).
 */
export function selectDeckWithRandomness(movies, state, count = 8, options = {}) {
  const list = Array.isArray(movies) ? movies : [];
  if (list.length <= count) {
    return rankWithRandomness(list, state, { ...options, freshRandom: true }).map((x) => x.movie);
  }

  const profile = options.profile || buildTasteProfile(state, options.allKnownMovies || list);
  const pct = clamp(0, 100, Number(state?.filters?.randomness ?? 35));
  const r = pct / 100;

  const byAffinity = list
    .map((movie) => ({ movie, ...scoreMovieAffinity(movie, profile) }))
    .sort((a, b) => b.affinity - a.affinity || (Number(b.movie.rating) || 0) - (Number(a.movie.rating) || 0));

  if (r === 0) {
    return byAffinity.slice(0, count).map((x) => x.movie);
  }

  const windowSize = Math.min(
    byAffinity.length,
    Math.max(count, Math.round(count + Math.pow(r, 1.1) * (byAffinity.length - count)))
  );
  const windowPool = byAffinity.slice(0, windowSize);

  const weighted = windowPool
    .map((item) => ({
      movie: item.movie,
      score: r === 1 ? Math.random() : (1 - r) * item.affinity + r * Math.random()
    }))
    .sort((a, b) => b.score - a.score);

  return weighted.slice(0, count).map((x) => x.movie);
}

/**
 * Picks 1 movie honoring `state.filters.randomness` (used by Surprise button & Bocal wheel spin).
 */
export function pickOneWithRandomness(movies, state, options = {}) {
  const list = Array.isArray(movies) ? movies : [];
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];

  const pct = clamp(0, 100, Number(state?.filters?.randomness ?? 35));
  const r = pct / 100;
  if (r >= 0.99) {
    return list[Math.floor(Math.random() * list.length)];
  }

  const profile = options.profile || buildTasteProfile(state, options.allKnownMovies || list);
  const scored = list
    .map((movie) => ({ movie, ...scoreMovieAffinity(movie, profile) }))
    .sort((a, b) => b.affinity - a.affinity || (Number(b.movie.rating) || 0) - (Number(a.movie.rating) || 0));

  if (r === 0) {
    const excludeId = options.excludeId;
    const found = scored.find((x) => x.movie.id !== excludeId) || scored[0];
    return found.movie;
  }

  const topK = Math.min(scored.length, Math.max(2, Math.round(1 + r * (scored.length - 1))));
  const pool = scored.slice(0, topK);
  const exponent = (1 - r) * 5 + 0.3;
  const weights = pool.map((x) => Math.pow(Math.max(0.05, x.affinity), exponent));
  const sum = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * sum;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i].movie;
  }
  return pool[0].movie;
}
