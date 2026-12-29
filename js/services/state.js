// ============================================================================
// CinéDuo — Reactive Persistent Store, Dark Default, Global Category Filters
// ============================================================================

import { MOVIES, getMinutesUntilTarget, matchMovieCategory } from '../data/movies.js?v=7';

const STATE_KEY = 'cineduo_state_v1';
const THEME_KEY = 'cineduo_theme';
const JARS_CLEARED_KEY = 'cineduo_jars_cleared_v7';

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

function matchesJarItem(item, targetId) {
  if (!item || !targetId) return false;
  return item.movieId === targetId || (item.movieData && (item.movieData.id === targetId || item.movieData.imdbId === targetId));
}

// Empty by default per Cassandre & Nicolas request
const DEFAULT_JAR_SEEDS = [];

function buildDefaultState() {
  const storage = safeStorage();
  const savedTheme = storage.getItem(THEME_KEY);

  return {
    theme: savedTheme === 'light' ? 'light' : 'dark',
    couple: {
      herName: 'Cassandre',
      hisName: 'Nicolas'
    },
    filters: {
      categories: [], // empty = all categories
      platforms: [],  // empty = all platforms
      maxEndMode: 'any',
      noHorror: true,
      feelGoodOnly: false,
      highRatedOnly: false,
      hideWatched: true
    },
    jars: [...DEFAULT_JAR_SEEDS],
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
          filters: {
            ...state.filters,
            ...(parsed.filters || {}),
            categories: Array.isArray(parsed.filters?.categories) ? parsed.filters.categories : []
          },
          jars: Array.isArray(parsed.jars) ? parsed.jars : [],
          watched: Array.isArray(parsed.watched) ? parsed.watched : []
        };
        if (state.couple.herName === 'Elle' && state.couple.hisName === 'Toi') {
          state.couple = { herName: 'Cassandre', hisName: 'Nicolas' };
        }
      }
    }

    // One-time v7 migration: clear legacy cached jars cleanly
    if (storage.getItem(JARS_CLEARED_KEY) !== '1') {
      state.jars = [];
      storage.setItem(JARS_CLEARED_KEY, '1');
      storage.setItem(STATE_KEY, JSON.stringify(state));
    }

    const savedTheme = storage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      state.theme = savedTheme;
    } else {
      state.theme = 'dark';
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
    if (!id) return null;
    const builtin = MOVIES.find((m) => m.id === id || m.imdbId === id);
    if (builtin) return builtin;
    const fromJar = state.jars.find((j) => matchesJarItem(j, id) && j.movieData);
    if (fromJar) return fromJar.movieData;
    const fromWatched = state.watched.find((w) => (w.movieId === id || w.movieData?.imdbId === id) && w.movieData);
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
        if (meta) meta.setAttribute('content', next === 'light' ? '#fafafa' : '#09090b');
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

    toggleCategory(catId) {
      const current = state.filters.categories || [];
      if (catId === 'ALL') {
        this.setFilter({ categories: [] });
        return;
      }
      const exists = current.includes(catId);
      const next = exists ? current.filter((c) => c !== catId) : [...current, catId];
      const patch = { categories: next };
      if (!exists && catId === 'frisson') {
        patch.noHorror = false;
      }
      this.setFilter(patch);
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
          categories: [],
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
      if (!movieId) return false;
      return state.jars.some((item) => matchesJarItem(item, movieId));
    },

    getJarEntry(movieId) {
      if (!movieId) return null;
      return state.jars.find((item) => matchesJarItem(item, movieId)) || null;
    },

    addToJar(movie, jar = 'must') {
      if (!movie || !movie.id) return false;
      const existing = state.jars.find((j) => matchesJarItem(j, movie.id) || (movie.imdbId && matchesJarItem(j, movie.imdbId)));
      if (existing) {
        state = {
          ...state,
          jars: state.jars.map((j) => (j === existing ? { ...j, jar } : j))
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
      if (!movieId) return;
      state = {
        ...state,
        jars: state.jars.filter((j) => !matchesJarItem(j, movieId))
      };
      notify();
    },

    clearJar(jarId = 'all') {
      state = {
        ...state,
        jars: jarId === 'all' ? [] : state.jars.filter((j) => j.jar !== jarId)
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
      return state.watched.some((w) => w.movieId === movieId || w.movieData?.imdbId === movieId);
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
 * Pure filtering engine applying global evening settings (including global film categories!) to every mode.
 */
export function getFilteredMovies(allMovies, state, now = new Date(), options = {}) {
  const f = state.filters;
  const allowUnknownPlatforms = Boolean(options.allowUnknownPlatforms);
  const ignoreCategoryFilter = Boolean(options.ignoreCategoryFilter);
  const activeCats = Array.isArray(f.categories) ? f.categories : [];
  const wantsFrisson = activeCats.includes('frisson');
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
    if (!ignoreCategoryFilter && activeCats.length > 0) {
      const catMatch = activeCats.some((c) => matchMovieCategory(m, c) >= 1);
      if (!catMatch) return false;
    }
    if (f.noHorror && !wantsFrisson && m.isHorror) return false;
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
  if (Array.isArray(f.categories) && f.categories.length > 0) n += f.categories.length;
  if (f.platforms.length > 0) n += 1;
  if (f.maxEndMode !== 'any') n += 1;
  if (f.noHorror) n += 1;
  if (f.feelGoodOnly) n += 1;
  if (f.highRatedOnly) n += 1;
  if (f.hideWatched) n += 1;
  return n;
}

export const store = createStore();
