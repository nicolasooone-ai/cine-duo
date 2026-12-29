// ============================================================================
// CinéDuo — Reactive Persistent Store, 10 Themes, Global Randomness & Activity
// ============================================================================

import { MOVIES, formatDuration, getMinutesUntilTarget, matchMovieCategory } from '../data/movies.js?v=12';

const STATE_KEY = 'cineduo_state_v1';
const THEME_KEY = 'cineduo_theme';
const JARS_CLEARED_KEY = 'cineduo_jars_cleared_v7';

export const VALID_THEMES = [
  'warm-dark',
  'obsidian',
  'rose-night',
  'bordeaux-velvet',
  'emerald-club',
  'midnight-blue',
  'sunset-dune',
  'warm-light',
  'matcha-linen',
  'rose-daylight'
];

export const THEME_META_COLORS = {
  'warm-dark': '#0e0b0a',
  obsidian: '#09090b',
  'rose-night': '#140f12',
  'bordeaux-velvet': '#16090c',
  'emerald-club': '#0a1310',
  'midnight-blue': '#080d17',
  'sunset-dune': '#150f0b',
  'warm-light': '#faf5ef',
  'matcha-linen': '#f3f6f1',
  'rose-daylight': '#fbf3f4'
};

export const DEFAULT_RANDOMNESS = 35;

export function normalizeTheme(theme) {
  if (theme === 'dark') return 'warm-dark';
  if (theme === 'light') return 'warm-light';
  return VALID_THEMES.includes(theme) ? theme : 'warm-dark';
}

function clampRandomness(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return DEFAULT_RANDOMNESS;
  return Math.max(0, Math.min(100, Math.round(val)));
}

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
  if (item.movieId === targetId || item.imdbId === targetId) return true;
  if (item.movieData && (item.movieData.id === targetId || item.movieData.imdbId === targetId)) return true;
  const builtin = MOVIES.find((m) => m.id === item.movieId);
  return Boolean(builtin && (builtin.id === targetId || builtin.imdbId === targetId));
}

const DEFAULT_STATS = {
  moviesChosen: 0,
  duelsCompleted: 0,
  swipesCompleted: 0,
  matchesFound: 0,
  moodPicks: 0,
  jarSpins: 0,
  vetosUsed: 0,
  trailersZapped: 0,
  mysteriesSolved: 0,
  ticketsShared: 0,
  surprisePicks: 0,
  searchesDone: 0,
  liveRoomsJoined: 0,
  pureCarnetUsed: 0,
  pureRandomUsed: 0,
  customEndTimeUsed: 0,
  nightOwlSessions: 0
};

function normalizeCustomEndTime(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '23:15';
  const hh = Math.max(0, Math.min(23, Number(m[1]) || 0));
  const mm = Math.max(0, Math.min(59, Number(m[2]) || 0));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function buildDefaultState() {
  const storage = safeStorage();
  const savedTheme = storage.getItem(THEME_KEY);

  return {
    theme: savedTheme ? normalizeTheme(savedTheme) : 'warm-dark',
    couple: {
      herName: 'Cassandre',
      hisName: 'Nicolas'
    },
    filters: {
      randomness: DEFAULT_RANDOMNESS,
      categories: [],
      platforms: [],
      maxEndMode: 'any',
      customEndTime: '23:15',
      noHorror: true,
      feelGoodOnly: false,
      highRatedOnly: false,
      hideWatched: true
    },
    jars: [],
    watched: [],
    vetoUsedDate: null,
    unlockedAchievements: {},
    triedThemes: [savedTheme ? normalizeTheme(savedTheme) : 'warm-dark'],
    stats: { ...DEFAULT_STATS },
    activityLog: []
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
            randomness: clampRandomness(parsed.filters?.randomness),
            customEndTime: normalizeCustomEndTime(parsed.filters?.customEndTime),
            categories: Array.isArray(parsed.filters?.categories) ? parsed.filters.categories : []
          },
          jars: Array.isArray(parsed.jars) ? parsed.jars : [],
          watched: Array.isArray(parsed.watched) ? parsed.watched : [],
          unlockedAchievements: parsed.unlockedAchievements && typeof parsed.unlockedAchievements === 'object'
            ? { ...parsed.unlockedAchievements }
            : {},
          triedThemes: Array.isArray(parsed.triedThemes) && parsed.triedThemes.length > 0
            ? [...new Set(parsed.triedThemes)]
            : [state.theme],
          stats: { ...DEFAULT_STATS, ...(parsed.stats || {}) },
          activityLog: Array.isArray(parsed.activityLog) ? parsed.activityLog.slice(0, 80) : []
        };
        if (state.couple.herName === 'Elle' && state.couple.hisName === 'Toi') {
          state.couple = { herName: 'Cassandre', hisName: 'Nicolas' };
        }
      }
    }

    if (storage.getItem(JARS_CLEARED_KEY) !== '1') {
      state.jars = [];
      storage.setItem(JARS_CLEARED_KEY, '1');
      storage.setItem(STATE_KEY, JSON.stringify(state));
    }

    const savedTheme = storage.getItem(THEME_KEY);
    state.theme = savedTheme ? normalizeTheme(savedTheme) : 'warm-dark';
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

  function pushActivityInternal({ type = 'info', title = '', detail = '', movie = null }) {
    if (!title) return;
    const now = Date.now();
    const movieId = movie?.id || null;
    const movieTitle = movie?.title || null;
    const top = state.activityLog[0];
    if (
      top &&
      top.type === type &&
      top.title === title &&
      top.movieId === movieId &&
      Math.abs(now - (top.ts || 0)) < 3000
    ) {
      return;
    }
    const entry = {
      id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      detail: String(detail || ''),
      movieId,
      movieTitle,
      ts: now
    };
    state = {
      ...state,
      activityLog: [entry, ...state.activityLog].slice(0, 80)
    };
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
      const next = normalizeTheme(theme);
      const prevTried = Array.isArray(state.triedThemes) ? state.triedThemes : [state.theme];
      const nextTried = prevTried.includes(next) ? prevTried : [...prevTried, next];
      state = { ...state, theme: next, triedThemes: nextTried };
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = next;
        const meta = document.getElementById('meta-theme-color');
        if (meta) meta.setAttribute('content', THEME_META_COLORS[next] || '#0e0b0a');
      }
      notify();
    },

    toggleTheme() {
      const idx = VALID_THEMES.indexOf(state.theme);
      const next = VALID_THEMES[(idx + 1) % VALID_THEMES.length];
      this.setTheme(next);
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
      const nextFilters = { ...state.filters, ...partial };
      if ('randomness' in partial) {
        nextFilters.randomness = clampRandomness(Number(partial.randomness));
      }
      if ('customEndTime' in partial) {
        nextFilters.customEndTime = normalizeCustomEndTime(partial.customEndTime);
      }
      const nextStats = { ...DEFAULT_STATS, ...state.stats };
      if (nextFilters.randomness === 0) {
        nextStats.pureCarnetUsed = Math.max(1, Number(nextStats.pureCarnetUsed) || 0);
      }
      if (nextFilters.randomness === 100) {
        nextStats.pureRandomUsed = Math.max(1, Number(nextStats.pureRandomUsed) || 0);
      }
      if (nextFilters.maxEndMode === 'custom') {
        nextStats.customEndTimeUsed = Math.max(1, Number(nextStats.customEndTimeUsed) || 0);
      }
      state = {
        ...state,
        filters: nextFilters,
        stats: nextStats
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
          randomness: DEFAULT_RANDOMNESS,
          categories: [],
          platforms: [],
          maxEndMode: 'any',
          customEndTime: '23:15',
          noHorror: true,
          feelGoodOnly: false,
          highRatedOnly: false,
          hideWatched: true
        }
      };
      notify();
    },

    incrementStat(key, delta = 1) {
      if (!key) return;
      const cur = Number(state.stats?.[key]) || 0;
      state = {
        ...state,
        stats: {
          ...DEFAULT_STATS,
          ...state.stats,
          [key]: Math.max(0, cur + delta)
        }
      };
      notify();
    },

    logActivity(entry) {
      pushActivityInternal(entry || {});
      notify();
    },

    clearActivityLog() {
      state = { ...state, activityLog: [] };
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
              imdbId: movie.imdbId || null,
              jar,
              addedAt: Date.now(),
              movieData: isBuiltin ? null : movie
            },
            ...state.jars
          ]
        };
        pushActivityInternal({
          type: 'jar',
          title: `« ${movie.title} » ajouté au Bocal`,
          detail: 'Mis de côté pour une prochaine séance',
          movie
        });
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

    getWatchedEntry(movieId) {
      if (!movieId) return null;
      return state.watched.find((w) => w.movieId === movieId || w.movieData?.imdbId === movieId) || null;
    },

    markWatched(movie, stars = 5, extra = {}) {
      if (!movie || !movie.id) return;
      const isBuiltin = MOVIES.some((m) => m.id === movie.id);
      const prev = state.watched.find((w) => w.movieId === movie.id) || null;
      const others = state.watched.filter((w) => w.movieId !== movie.id);
      const clampedBase = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
      const herStars = Math.max(1, Math.min(5, Math.round(Number(extra.herStars ?? prev?.herStars ?? clampedBase) || 5)));
      const hisStars = Math.max(1, Math.min(5, Math.round(Number(extra.hisStars ?? prev?.hisStars ?? clampedBase) || 5)));
      const avgStars = Math.max(1, Math.min(5, Math.round((herStars + hisStars) / 2)));
      const memoryNote = String(extra.memoryNote ?? prev?.memoryNote ?? '').trim().slice(0, 140);

      const now = new Date();
      const hr = now.getHours();
      const mins = now.getMinutes();
      const isLateNight = hr >= 23 || hr < 5 || (hr === 22 && mins >= 45);
      const nextStats = isLateNight
        ? { ...DEFAULT_STATS, ...state.stats, nightOwlSessions: (Number(state.stats?.nightOwlSessions) || 0) + 1 }
        : state.stats;

      state = {
        ...state,
        stats: nextStats,
        watched: [
          {
            movieId: movie.id,
            title: movie.title,
            watchedAt: prev?.watchedAt || Date.now(),
            stars: avgStars,
            herStars,
            hisStars,
            memoryNote,
            movieData: isBuiltin ? null : movie
          },
          ...others
        ]
      };
      pushActivityInternal({
        type: 'watched',
        title: `« ${movie.title} » enregistré dans le Carnet Ciné`,
        detail: `${'★'.repeat(avgStars)} · Vu ensemble`,
        movie
      });
      notify();
    },

    setWatchedStars(movieId, stars) {
      const clamped = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
      state = {
        ...state,
        watched: state.watched.map((w) => (
          w.movieId === movieId
            ? { ...w, stars: clamped, herStars: clamped, hisStars: clamped }
            : w
        ))
      };
      notify();
    },

    updateWatchedDetails(movieId, patch = {}) {
      if (!movieId) return;
      const existing = state.watched.find((w) => w.movieId === movieId || w.movieData?.imdbId === movieId);
      if (!existing) {
        if (patch.markIfMissing && patch.movie) {
          this.markWatched(patch.movie, patch.stars || 5, patch);
        }
        return;
      }
      const nextHer = Math.max(1, Math.min(5, Math.round(Number(patch.herStars ?? existing.herStars ?? existing.stars ?? 5) || 5)));
      const nextHis = Math.max(1, Math.min(5, Math.round(Number(patch.hisStars ?? existing.hisStars ?? existing.stars ?? 5) || 5)));
      const nextAvg = Math.max(1, Math.min(5, Math.round((nextHer + nextHis) / 2)));
      const nextNote = String(patch.memoryNote ?? existing.memoryNote ?? '').trim().slice(0, 140);

      state = {
        ...state,
        watched: state.watched.map((w) => (
          w === existing
            ? { ...w, herStars: nextHer, hisStars: nextHis, stars: nextAvg, memoryNote: nextNote }
            : w
        ))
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
      state = {
        ...state,
        vetoUsedDate: getTodayIso(now),
        stats: {
          ...DEFAULT_STATS,
          ...state.stats,
          vetosUsed: (Number(state.stats?.vetosUsed) || 0) + 1
        }
      };
      notify();
    },

    resetVeto() {
      state = { ...state, vetoUsedDate: null };
      notify();
    },

    recordUnlockedAchievements(entries = [], silent = false) {
      if (!Array.isArray(entries) || entries.length === 0) return false;
      const existing = state.unlockedAchievements || {};
      const fresh = entries.filter((e) => e && e.id && !existing[e.id]);
      if (fresh.length === 0) return false;

      const now = Date.now();
      const nextMap = { ...existing };
      fresh.forEach((e) => {
        nextMap[e.id] = now;
      });
      state = {
        ...state,
        unlockedAchievements: nextMap
      };
      if (!silent) {
        fresh.forEach((e) => {
          pushActivityInternal({
            type: 'achievement',
            title: `Succès débloqué : ${e.title}`,
            detail: 'Nouveau trophée cinéma à deux'
          });
        });
      }
      notify();
      return true;
    },

    getAllKnownMovies,
    findMovieById
  };
}

/**
 * Pure filtering engine applying global evening settings to every mode.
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
  } else if (f.maxEndMode === 'custom') {
    const [hh, mm] = normalizeCustomEndTime(f.customEndTime).split(':').map((n) => Number(n) || 0);
    const labelTime = `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}`;
    const remaining = getMinutesUntilTarget(hh, mm, now);
    if (remaining < 70) {
      maxDuration = 100;
      note = `L'heure choisie (${labelTime}) est très proche — on privilégie les films courts (≤ 1h40).`;
    } else {
      maxDuration = remaining;
      note = `⏱️ Pile à l'heure : durée max ${formatDuration(remaining)} pour finir avant ${labelTime}.`;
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
  if (typeof f.randomness === 'number' && f.randomness !== DEFAULT_RANDOMNESS) n += 1;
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
