// ============================================================================
// CinéDuo — Système de Succès & Trophées Cinéma de Couple (16 Succès)
// ============================================================================

import { MOVIES } from '../data/movies.js?v=11';

function buildMovieMap(allKnownMovies = []) {
  const map = new Map();
  MOVIES.forEach((m) => {
    map.set(m.id, m);
    if (m.imdbId) map.set(m.imdbId, m);
  });
  (allKnownMovies || []).forEach((m) => {
    if (!m || !m.id) return;
    map.set(m.id, m);
    if (m.imdbId) map.set(m.imdbId, m);
  });
  return map;
}

function getMovieCategories(movie) {
  if (!movie) return [];
  if (Array.isArray(movie.categories) && movie.categories.length > 0) return movie.categories;
  return Array.isArray(movie.moods) ? movie.moods : [];
}

export const ACHIEVEMENT_DEFS = [
  {
    id: 'first_tonight',
    icon: '🎬',
    title: 'Première Séance',
    desc: 'Choisir votre tout premier film ensemble pour la soirée.',
    target: 1,
    measure: (s) => Math.max(Number(s.stats?.moviesChosen) || 0, (s.watched || []).length)
  },
  {
    id: 'jar_collector',
    icon: '🫙',
    title: 'Bocal Gourmand',
    desc: 'Mettre au moins 5 films de côté dans votre Bocal à Envies.',
    target: 5,
    measure: (s) => (s.jars || []).length
  },
  {
    id: 'zapping_fan',
    icon: '🎞️',
    title: 'Zappeurs Pros',
    desc: 'Visionner 10 bandes-annonces dans le mode Zapping Reels.',
    target: 10,
    measure: (s) => Number(s.stats?.trailersZapped) || 0
  },
  {
    id: 'first_match',
    icon: '💕',
    title: 'Coup de Foudre',
    desc: 'Obtenir votre premier Match en commun (Match Duo ou Zapping à 2).',
    target: 1,
    measure: (s) => Number(s.stats?.matchesFound) || 0
  },
  {
    id: 'match_master',
    icon: '🔥',
    title: 'Télépathie Cinéma',
    desc: 'Cumuler 5 Matchs en commun à deux.',
    target: 5,
    measure: (s) => Number(s.stats?.matchesFound) || 0
  },
  {
    id: 'duel_champion',
    icon: '🏆',
    title: 'Arbitres du Soir',
    desc: 'Terminer 3 tournois complets dans Le Duel 1v1.',
    target: 3,
    measure: (s) => Number(s.stats?.duelsCompleted) || 0
  },
  {
    id: 'mystery_detective',
    icon: '🕵️',
    title: 'À l’Aveugle',
    desc: 'Briser le sceau et choisir un Film Mystère sans voir l’affiche.',
    target: 1,
    measure: (s) => Number(s.stats?.mysteriesSolved) || 0
  },
  {
    id: 'custom_tailor',
    icon: '✨',
    title: 'Sur-Mesure',
    desc: 'Trouver 3 soirées cinéma avec le mode Sur-Mesure.',
    target: 3,
    measure: (s) => Number(s.stats?.moodPicks) || 0
  },
  {
    id: 'ticket_collector',
    icon: '🎟️',
    title: 'Guichet Souvenir',
    desc: 'Partager ou enregistrer votre premier Ticket Souvenir CinéDuo.',
    target: 1,
    measure: (s) => Number(s.stats?.ticketsShared) || 0
  },
  {
    id: 'diary_5',
    icon: '📓',
    title: 'Habitués du Fauteuil',
    desc: 'Enregistrer 5 films vus ensemble dans le Carnet Ciné.',
    target: 5,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'diary_15',
    icon: '🍿',
    title: 'Ciné-Club Privé',
    desc: 'Atteindre 15 films vus ensemble dans votre Carnet Ciné.',
    target: 15,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'perfect_harmony',
    icon: '💛',
    title: 'Accord Parfait 5★',
    desc: 'Attribuer tous les deux 5★ au même film (Ticket ou Carnet Ciné).',
    target: 1,
    measure: (s) => (s.watched || []).filter((w) => {
      const her = Number(w.herStars ?? w.stars) || 0;
      const his = Number(w.hisStars ?? w.stars) || 0;
      return her === 5 && his === 5;
    }).length
  },
  {
    id: 'genre_explorer',
    icon: '🧭',
    title: 'Tour des Genres',
    desc: 'Regarder des films issus d’au moins 5 catégories différentes.',
    target: 5,
    measure: (_s, h) => h.distinctCategories.size
  },
  {
    id: 'animation_lovers',
    icon: '🌟',
    title: 'Âme d’Enfant',
    desc: 'Voir 3 films d’Animation (Pixar, Ghibli…) ensemble.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('animation') || 0
  },
  {
    id: 'thrill_seekers',
    icon: '🧩',
    title: 'Sang-Froid',
    desc: 'Voir 3 Thrillers ou films de Frisson ensemble.',
    target: 3,
    measure: (_s, h) => (h.categoryCounts.get('thriller') || 0) + (h.categoryCounts.get('frisson') || 0)
  },
  {
    id: 'veto_used',
    icon: '🪙',
    title: 'Droit de Veto !',
    desc: 'Utiliser au moins une fois le jeton Veto dans Le Bocal.',
    target: 1,
    measure: (s) => Math.max(Number(s.stats?.vetosUsed) || 0, s.vetoUsedDate ? 1 : 0)
  }
];

function computeCoupleRank(unlockedCount) {
  if (unlockedCount >= 14) return { title: 'Légendes du Grand Écran', badge: '👑' };
  if (unlockedCount >= 10) return { title: 'Critiques d’Or', badge: '🌟' };
  if (unlockedCount >= 6) return { title: 'Habitués du 1er Rang', badge: '🎬' };
  if (unlockedCount >= 3) return { title: 'Duo Complice', badge: '💕' };
  return { title: 'Spectateurs Curieux', badge: '🍿' };
}

/**
 * Evaluates all 16 achievements against current state and returns unlock progress & newly unlocked items.
 */
export function evaluateAchievements(state, allKnownMovies = []) {
  const safeState = state || {};
  const map = buildMovieMap(allKnownMovies);
  const distinctCategories = new Set();
  const categoryCounts = new Map();

  (safeState.watched || []).forEach((w) => {
    const movie = map.get(w.movieId) || w.movieData;
    const cats = getMovieCategories(movie);
    cats.forEach((c) => {
      distinctCategories.add(c);
      categoryCounts.set(c, (categoryCounts.get(c) || 0) + 1);
    });
  });

  const helpers = { distinctCategories, categoryCounts };
  const unlockedMap = safeState.unlockedAchievements || {};
  const newlyUnlocked = [];

  const items = ACHIEVEMENT_DEFS.map((def) => {
    const rawProgress = Math.max(0, Number(def.measure(safeState, helpers)) || 0);
    const clampedProgress = Math.min(def.target, rawProgress);
    const metNow = rawProgress >= def.target;
    const prevUnlockedAt = unlockedMap[def.id] || null;
    const unlocked = Boolean(prevUnlockedAt) || metNow;

    if (metNow && !prevUnlockedAt) {
      newlyUnlocked.push({
        id: def.id,
        icon: def.icon,
        title: def.title,
        desc: def.desc
      });
    }

    return {
      id: def.id,
      icon: def.icon,
      title: def.title,
      desc: def.desc,
      progress: unlocked ? def.target : clampedProgress,
      target: def.target,
      unlocked,
      unlockedAt: prevUnlockedAt
    };
  });

  const unlockedCount = items.filter((i) => i.unlocked).length;

  return {
    items,
    unlockedCount,
    totalCount: items.length,
    newlyUnlocked,
    coupleRank: computeCoupleRank(unlockedCount)
  };
}
