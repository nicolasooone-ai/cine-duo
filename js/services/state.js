// ============================================================================
// CinéDuo — Reactive Persistent Store & Smart Filtering Engine
// ============================================================================

import { MOVIES, getMinutesUntilTarget } from '../data/movies.js';

const STATE_KEY = 'cineduo_state_v1';
const THEME_KEY = 'cineduo_theme';

function getTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeStorage() {
  if (typeof localStorage !== 'undefined') return localStorage;
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
}

const DEFAULT_JAR_SEEDS = [
  { id: 'knives-out', jar: 'twist' },
  { id: 'about-time', jar: 'plaid' },
  { id: 'grand-budapest-hotel', jar: 'plaid' },
  { id: 'your-name', jar: 'must' },
  { id: 'game-night', jar: 'rire' },
  { id: 'palm-springs', jar: 'rire' },
  { id: 'interstellar', jar: 'must' },
  { id: 'parasite', jar: 'twist' }
];

function buildDefaultState() {
  const storage = safeStorage();
  const savedTheme = storage.getItem(THEME_KEY);
  const jars = DEFAULT_JAR_SEEDS.map((seed) => {
    const movie = MOVIES.find((m) => m.id === seed.id);
    return movie
      ? { movieId: movie.id, jar: seed.jar, addedAt: Date.now(), movieData: movie.isLive ? movie : null }
      : null;
  }).filter(Boolean);

  return {
    theme: savedTheme === 'light' ? 'light' : 'dark',
    couple: {
      herName: 'Cassandre',
      hisName: 'Nicolas'
    },
    filters: {
      platforms: [], // empty = all platforms
      maxEndMode: 'any', // 'any' | 'short' | '2330' | '0000'
      noHorror: true,
      feelGoodOnly: false,
      highRatedOnly: false,
      hideWatched: true
    },
    jars,
    watched: [],
    vetoUsedDate: null
  };
}

export function createStore() {
  const storage = safeStorage();
  const listeners = new Set();

  let state = buildDefaultState();
  try {
    const raw = storage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = {
          ...state,
          ...parsed,
          couple: { ...state.couple, ...(parsed.couple || {}) },
          filters: { ...state.filters, ...(parsed.filters || {}) },
          jars: Array.isArray(parsed.jars) ? parsed.jars : state.jars,
          watched: Array.isArray(parsed.watched) ? parsed.watched : []
        };
        // Auto-migrate previous generic defaults to Cassandre & Nicolas
        if (state.couple.herName === 'Elle' && state.couple.hisName === 'Toi') {
          state.couple = { herName: 'Cassandre', hisName: 'Nicolas' };
        }
      }
    }
    const savedTheme = storage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      state.theme = savedTheme;
    }
  } catch {
    // Fallback cleanly to defaults
  }

  function persist() {
    try {
      storage.setItem(STATE_KEY, JSON.stringify(state));
      storage.setItem(THEME_KEY, state.theme);
    } catch {
      // ignore quota errors
    }
  }

  function notify() {
    persist();
    listeners.forEach((fn) => {
      try { fn(state); } catch { /* noop */ }
    });
  }

  function getAllKnownMovies() {
    const map = new Map();
    MOVIES.forEach((m) => map.set(m.id, m));
    state.jars.forEach((entry) => {
      if (entry.movieData && !map.has(entry.movieId)) {
        map.set(entry.movieId, entry.movieData);
      }
    });
    state.watched.forEach((w) => {
      if (w.movieData && !map.has(w.movieId)) {
        map.set(w.movieId, w.movieData);
      }
    });
    return Array.from(map.values());
  }

  function findMovieById(id) {
    const builtin = MOVIES.find((m) => m.id === id);
    if (builtin) return builtin;
    const fromJar = state.jars.find((j) => j.movieId === id && j.movieData);
    if (fromJar) return fromJar.movieData;
    const fromWatched = state.watched.find((w) => w.movieId === id && w.movieData);
    if (fromWatched) return fromWatched.movieData;
    return null;
  }

  return {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    setTheme(theme) {
      const next = theme === 'light' ? 'light' : 'dark';
      state = { ...state, theme: next };
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = next;
        const meta = document.getElementById('meta-theme-color');
        if (meta) meta.setAttribute('content', next === 'light' ? '#f6f2ea' : '#09090d');
      }
      notify();
    },

    toggleTheme() {
      this.setTheme(state.theme === 'dark' ? 'light' : 'dark');
    },

    setCouple(herName, hisName) {
      const cleanHer = String(herName || '').trim() || 'Cassandre';
      const cleanHis = String(hisName || '').trim() || 'Nicolas';
      state = {
        ...state,
        couple: { herName: cleanHer, hisName: cleanHis }
      };
      notify();
    },

    setFilter(partial) {
      state = {
        ...state,
        filters: { ...state.filters, ...partial }
      };
      notify();
    },

    togglePlatform(platform) {
      const current = state.filters.platforms;
      if (platform === 'ALL') {
        this.setFilter({ platforms: [] });
        return;
      }
      const exists = current.includes(platform);
      const next = exists ? current.filter((p) => p !== platform) : [...current, platform];
      this.setFilter({ platforms: next });
    },

    resetFilters() {
      state = {
        ...state,
        filters: {
          platforms: [],
          maxEndMode: 'any',
          noHorror: true,
          feelGoodOnly: false,
          highRatedOnly: false,
          hideWatched: true
        }
      };
      notify();
    },

    isInJar(movieId) {
      return state.jars.some((item) => item.movieId === movieId);
    },

    getJarEntry(movieId) {
      return state.jars.find((item) => item.movieId === movieId) || null;
    },

    addToJar(movie, jar = 'must') {
      if (!movie || !movie.id) return false;
      const existing = state.jars.find((j) => j.movieId === movie.id);
      if (existing) {
        state = {
          ...state,
          jars: state.jars.map((j) => (j.movieId === movie.id ? { ...j, jar } : j))
        };
      } else {
        const isBuiltin = MOVIES.some((m) => m.id === movie.id);
        state = {
          ...state,
          jars: [
            {
              movieId: movie.id,
              jar,
              addedAt: Date.now(),
              movieData: isBuiltin ? null : movie
            },
            ...state.jars
          ]
        };
      }
      notify();
      return true;
    },

    removeFromJar(movieId) {
      state = {
        ...state,
        jars: state.jars.filter((j) => j.movieId !== movieId)
      };
      notify();
    },

    getJarMovies(jarId = 'all') {
      const list = jarId === 'all' ? state.jars : state.jars.filter((j) => j.jar === jarId);
      return list
        .map((entry) => {
          const m = findMovieById(entry.movieId);
          return m ? { ...m, _jar: entry.jar } : null;
        })
        .filter(Boolean);
    },

    isWatched(movieId) {
      return state.watched.some((w) => w.movieId === movieId);
    },

    markWatched(movie, stars = 5) {
      if (!movie || !movie.id) return;
      const isBuiltin = MOVIES.some((m) => m.id === movie.id);
      const others = state.watched.filter((w) => w.movieId !== movie.id);
      state = {
        ...state,
        watched: [
          {
            movieId: movie.id,
            title: movie.title,
            watchedAt: Date.now(),
            stars,
            movieData: isBuiltin ? null : movie
          },
          ...others
        ]
      };
      notify();
    },

    setWatchedStars(movieId, stars) {
      state = {
        ...state,
        watched: state.watched.map((w) => (w.movieId === movieId ? { ...w, stars } : w))
      };
      notify();
    },

    unmarkWatched(movieId) {
      state = {
        ...state,
        watched: state.watched.filter((w) => w.movieId !== movieId)
      };
      notify();
    },

    canUseVetoTonight(now = new Date()) {
      return state.vetoUsedDate !== getTodayIso(now);
    },

    consumeVeto(now = new Date()) {
      state = { ...state, vetoUsedDate: getTodayIso(now) };
      notify();
    },

    resetVeto() {
      state = { ...state, vetoUsedDate: null };
      notify();
    },

    getAllKnownMovies,
    findMovieById
  };
}

/**
 * Pure filtering engine applying global evening settings cleanly.
 * Returns { movies, note } where note explains late-night auto-adjustment if applicable.
 */
export function getFilteredMovies(allMovies, state, now = new Date(), options = {}) {
  const f = state.filters;
  const allowUnknownPlatforms = Boolean(options.allowUnknownPlatforms);
  const watchedIds = new Set((state.watched || []).map((w) => w.movieId));
  let note = '';
  let maxDuration = Infinity;

  if (f.maxEndMode === 'short') {
    maxDuration = 105;
  } else if (f.maxEndMode === '2330') {
    const remaining = getMinutesUntilTarget(23, 30, now);
    if (remaining < 85) {
      maxDuration = 105;
      note = "Il est déjà tard pour finir avant 23h30 — on privilégie automatiquement les films courts (< 1h45).";
    } else {
      maxDuration = remaining;
    }
  } else if (f.maxEndMode === '0000') {
    const remaining = getMinutesUntilTarget(0, 0, now);
    if (remaining < 85) {
      maxDuration = 105;
      note = "Minuit approche — on sélectionne automatiquement des films courts (< 1h45) pour finir vite.";
    } else {
      maxDuration = remaining;
    }
  }

  const filtered = allMovies.filter((m) => {
    if (f.noHorror && m.isHorror) return false;
    if (f.feelGoodOnly && !m.feelGood) return false;
    if (f.highRatedOnly && (m.rating || 0) < 7.5) return false;
    if (f.hideWatched && (watchedIds.has(m.id) || (m.imdbId && watchedIds.has(m.imdbId)))) return false;
    if ((m.duration || 110) > maxDuration) return false;
    if (Array.isArray(f.platforms) && f.platforms.length > 0) {
      if (allowUnknownPlatforms && m.platformsUnknown) return true;
      const mPlats = Array.isArray(m.platforms) ? m.platforms : [];
      const hasMatch = f.platforms.some((p) => mPlats.includes(p));
      if (!hasMatch) return false;
    }
    return true;
  });

  return { movies: filtered, note };
}

export function countActiveFilters(state) {
  const f = state.filters;
  let n = 0;
  if (f.platforms.length > 0) n += 1;
  if (f.maxEndMode !== 'any') n += 1;
  if (f.noHorror) n += 1;
  if (f.feelGoodOnly) n += 1;
  if (f.highRatedOnly) n += 1;
  if (f.hideWatched) n += 1;
  return n;
}

export const store = createStore();
