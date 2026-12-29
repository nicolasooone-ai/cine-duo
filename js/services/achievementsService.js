// ============================================================================
// CinéDuo — Système de 60 Succès Cinéma de Couple (6 Catégories, 4 Paliers, 10 Rangs)
// ============================================================================

import { MOVIES } from '../data/movies.js?v=12';

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'all', label: 'Tout' },
  { id: 'unlocked', label: '✓ Débloqués' },
  { id: 'locked', label: '⏳ À débloquer' },
  { id: 'seances', label: '🎬 Séances & Carnet' },
  { id: 'jeux', label: '🎮 Modes & Jeux' },
  { id: 'complicite', label: '💕 Complicité' },
  { id: 'genres', label: '🎭 Genres' },
  { id: 'cinephilie', label: '🎞️ Cinéphilie' },
  { id: 'secrets', label: '🌙 Style & Secrets' }
];

export const TIER_META = {
  bronze: { id: 'bronze', label: 'Bronze', badge: '🥉' },
  silver: { id: 'silver', label: 'Argent', badge: '🥈' },
  gold: { id: 'gold', label: 'Or', badge: '🥇' },
  diamond: { id: 'diamond', label: 'Diamant', badge: '💎' }
};

export const COUPLE_RANKS = [
  { min: 0, title: 'Spectateurs Curieux', badge: '🍿' },
  { min: 3, title: 'Duo Sous le Plaid', badge: '🛋️' },
  { min: 7, title: 'Complices de Séance', badge: '💕' },
  { min: 12, title: 'Habitués du 1er Rang', badge: '🎬' },
  { min: 18, title: 'Chasseurs de Pépites', badge: '🎞️' },
  { min: 25, title: 'Ciné-Club Privé', badge: '✨' },
  { min: 33, title: 'Critiques d’Or', badge: '🌟' },
  { min: 41, title: 'Palme d’Or du Couple', badge: '🏆' },
  { min: 50, title: 'Maîtres du 7e Art', badge: '💎' },
  { min: 60, title: 'Légendes Éternelles de CinéDuo', badge: '👑' }
];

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

function isLateTimestamp(ts) {
  if (!ts) return false;
  const d = new Date(ts);
  const hr = d.getHours();
  const min = d.getMinutes();
  return hr >= 23 || hr < 5 || (hr === 22 && min >= 45);
}

export const ACHIEVEMENT_DEFS = [
  // ==================== 1. SÉANCES & CARNET (12) ====================
  {
    id: 'first_tonight',
    category: 'seances',
    tier: 'bronze',
    icon: '🎬',
    title: 'Première Séance',
    desc: 'Choisir votre tout premier film ensemble pour la soirée.',
    target: 1,
    measure: (s) => Math.max(Number(s.stats?.moviesChosen) || 0, (s.watched || []).length)
  },
  {
    id: 'tonight_5',
    category: 'seances',
    tier: 'silver',
    icon: '🍿',
    title: 'Rituel du Soir',
    desc: 'Lancer 5 soirées cinéma ensemble.',
    target: 5,
    measure: (s) => Math.max(Number(s.stats?.moviesChosen) || 0, (s.watched || []).length)
  },
  {
    id: 'tonight_15',
    category: 'seances',
    tier: 'gold',
    icon: '🛋️',
    title: 'Notre Salle Privée',
    desc: 'Lancer 15 soirées cinéma ensemble.',
    target: 15,
    measure: (s) => Math.max(Number(s.stats?.moviesChosen) || 0, (s.watched || []).length)
  },
  {
    id: 'diary_5',
    category: 'seances',
    tier: 'bronze',
    icon: '📓',
    title: 'Habitués du Fauteuil',
    desc: 'Enregistrer 5 films vus ensemble dans le Carnet Ciné.',
    target: 5,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'diary_15',
    category: 'seances',
    tier: 'silver',
    icon: '🎞️',
    title: 'Ciné-Club Privé',
    desc: 'Atteindre 15 films vus ensemble dans votre Carnet Ciné.',
    target: 15,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'diary_30',
    category: 'seances',
    tier: 'gold',
    icon: '🏛️',
    title: 'Cinémathèque à Deux',
    desc: 'Atteindre 30 films enregistrés dans votre Carnet Ciné.',
    target: 30,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'diary_50',
    category: 'seances',
    tier: 'diamond',
    icon: '👑',
    title: 'Noces de Pellicule',
    desc: 'Franchir le cap mythique des 50 films vus ensemble.',
    target: 50,
    measure: (s) => (s.watched || []).length
  },
  {
    id: 'hours_10',
    category: 'seances',
    tier: 'bronze',
    icon: '⏳',
    title: '10 Heures d’Évasion',
    desc: 'Cumuler 10 heures de films vus dans le Carnet Ciné.',
    target: 10,
    unit: 'h',
    measure: (_s, h) => Math.floor(h.totalMinutes / 60)
  },
  {
    id: 'hours_25',
    category: 'seances',
    tier: 'silver',
    icon: '🌙',
    title: '25 Heures sous le Plaid',
    desc: 'Cumuler 25 heures de cinéma partagé.',
    target: 25,
    unit: 'h',
    measure: (_s, h) => Math.floor(h.totalMinutes / 60)
  },
  {
    id: 'hours_50',
    category: 'seances',
    tier: 'gold',
    icon: '🌌',
    title: '50 Heures de Grand Écran',
    desc: 'Cumuler 50 heures de cinéma ensemble.',
    target: 50,
    unit: 'h',
    measure: (_s, h) => Math.floor(h.totalMinutes / 60)
  },
  {
    id: 'hours_100',
    category: 'seances',
    tier: 'diamond',
    icon: '♾️',
    title: '100 Heures Ensemble',
    desc: 'Dépasser les 100 heures de films regardés à deux.',
    target: 100,
    unit: 'h',
    measure: (_s, h) => Math.floor(h.totalMinutes / 60)
  },
  {
    id: 'memory_writer',
    category: 'seances',
    tier: 'silver',
    icon: '✍️',
    title: 'Chroniqueurs de Soirées',
    desc: 'Écrire un mot souvenir sur 3 films via les Tickets Souvenirs.',
    target: 3,
    measure: (s) => (s.watched || []).filter((w) => String(w.memoryNote || '').trim().length >= 3).length
  },

  // ==================== 2. MODES & JEUX (12) ====================
  {
    id: 'zapping_starter',
    category: 'jeux',
    tier: 'bronze',
    icon: '▶️',
    title: 'Échauffement Zapping',
    desc: 'Regarder 3 bandes-annonces dans le mode Zapping.',
    target: 3,
    measure: (s) => Number(s.stats?.trailersZapped) || 0
  },
  {
    id: 'zapping_fan',
    category: 'jeux',
    tier: 'silver',
    icon: '🎞️',
    title: 'Zappeurs Pros',
    desc: 'Visionner 10 bandes-annonces dans le Zapping Reels.',
    target: 10,
    measure: (s) => Number(s.stats?.trailersZapped) || 0
  },
  {
    id: 'zapping_addict',
    category: 'jeux',
    tier: 'gold',
    icon: '📺',
    title: 'Marathon Bandes-Annonces',
    desc: 'Enchaîner 35 bandes-annonces dans le mode Zapping.',
    target: 35,
    measure: (s) => Number(s.stats?.trailersZapped) || 0
  },
  {
    id: 'zapping_legend',
    category: 'jeux',
    tier: 'diamond',
    icon: '⚡',
    title: 'Maîtres du Zapping',
    desc: 'Atteindre 100 bandes-annonces zappées au total.',
    target: 100,
    measure: (s) => Number(s.stats?.trailersZapped) || 0
  },
  {
    id: 'duel_first',
    category: 'jeux',
    tier: 'bronze',
    icon: '⚔️',
    title: 'Premier Verdict',
    desc: 'Terminer votre tout premier tournoi dans Le Duel 1v1.',
    target: 1,
    measure: (s) => Number(s.stats?.duelsCompleted) || 0
  },
  {
    id: 'duel_champion',
    category: 'jeux',
    tier: 'silver',
    icon: '🏆',
    title: 'Arbitres du Soir',
    desc: 'Terminer 3 tournois complets dans Le Duel 1v1.',
    target: 3,
    measure: (s) => Number(s.stats?.duelsCompleted) || 0
  },
  {
    id: 'duel_gladiator',
    category: 'jeux',
    tier: 'gold',
    icon: '🏟️',
    title: 'Gladiateurs du Ciné',
    desc: 'Couronner 10 vainqueurs dans l’arène du Duel.',
    target: 10,
    measure: (s) => Number(s.stats?.duelsCompleted) || 0
  },
  {
    id: 'mystery_detective',
    category: 'jeux',
    tier: 'bronze',
    icon: '🕵️',
    title: 'À l’Aveugle',
    desc: 'Briser le sceau et choisir un Film Mystère sans voir l’affiche.',
    target: 1,
    measure: (s) => Number(s.stats?.mysteriesSolved) || 0
  },
  {
    id: 'mystery_sherlock',
    category: 'jeux',
    tier: 'gold',
    icon: '🔍',
    title: 'Sherlock & Watson',
    desc: 'Révéler 5 Films Mystères uniquement grâce aux indices.',
    target: 5,
    measure: (s) => Number(s.stats?.mysteriesSolved) || 0
  },
  {
    id: 'custom_tailor',
    category: 'jeux',
    tier: 'silver',
    icon: '✨',
    title: 'Sur-Mesure',
    desc: 'Trouver 3 soirées cinéma avec le mode Sur-Mesure.',
    target: 3,
    measure: (s) => Number(s.stats?.moodPicks) || 0
  },
  {
    id: 'custom_couturier',
    category: 'jeux',
    tier: 'gold',
    icon: '🎩',
    title: 'Haute Couture Cinéma',
    desc: 'Composer 10 podiums dans le mode Sur-Mesure.',
    target: 10,
    measure: (s) => Number(s.stats?.moodPicks) || 0
  },
  {
    id: 'all_modes_explorer',
    category: 'jeux',
    tier: 'diamond',
    icon: '🎪',
    title: 'Grand Chelem des Modes',
    desc: 'Essayer les 6 modes : Zapping, Mystère, Sur-Mesure, Duel, Match Duo et Roue du Bocal.',
    target: 6,
    measure: (s) => {
      const st = s.stats || {};
      let n = 0;
      if ((Number(st.trailersZapped) || 0) >= 1) n++;
      if ((Number(st.mysteriesSolved) || 0) >= 1) n++;
      if ((Number(st.moodPicks) || 0) >= 1) n++;
      if ((Number(st.duelsCompleted) || 0) >= 1) n++;
      if ((Number(st.swipesCompleted) || 0) >= 1 || (Number(st.matchesFound) || 0) >= 1) n++;
      if ((Number(st.jarSpins) || 0) >= 1) n++;
      return n;
    }
  },

  // ==================== 3. COMPLICITÉ & DUO (11) ====================
  {
    id: 'first_match',
    category: 'complicite',
    tier: 'bronze',
    icon: '💕',
    title: 'Coup de Foudre',
    desc: 'Obtenir votre premier Match en commun (Match Duo ou Zapping à 2).',
    target: 1,
    measure: (s) => Number(s.stats?.matchesFound) || 0
  },
  {
    id: 'match_master',
    category: 'complicite',
    tier: 'silver',
    icon: '🔥',
    title: 'Télépathie Cinéma',
    desc: 'Cumuler 5 Matchs en commun à deux.',
    target: 5,
    measure: (s) => Number(s.stats?.matchesFound) || 0
  },
  {
    id: 'match_soulmates',
    category: 'complicite',
    tier: 'gold',
    icon: '💞',
    title: 'Âmes Sœurs d’Écran',
    desc: 'Cumuler 15 Matchs en commun à deux.',
    target: 15,
    measure: (s) => Number(s.stats?.matchesFound) || 0
  },
  {
    id: 'live_two_phones',
    category: 'complicite',
    tier: 'silver',
    icon: '📱',
    title: 'Connectés en Direct',
    desc: 'Lancer ou rejoindre un salon synchronisé à 2 téléphones.',
    target: 1,
    measure: (s) => Number(s.stats?.liveRoomsJoined) || 0
  },
  {
    id: 'swipe_sessions_3',
    category: 'complicite',
    tier: 'silver',
    icon: '🃏',
    title: 'Cartes sur Table',
    desc: 'Terminer 3 sessions complètes de Swipe dans Match Duo.',
    target: 3,
    measure: (s) => Number(s.stats?.swipesCompleted) || 0
  },
  {
    id: 'perfect_harmony',
    category: 'complicite',
    tier: 'silver',
    icon: '💛',
    title: 'Accord Parfait 5★',
    desc: 'Attribuer tous les deux 5★ au même film (Ticket ou Carnet Ciné).',
    target: 1,
    measure: (_s, h) => h.fiveStarMutualCount
  },
  {
    id: 'harmony_trio',
    category: 'complicite',
    tier: 'gold',
    icon: '🌟',
    title: 'Triple Unanimité',
    desc: 'Mettre tous les deux 5★ sur 3 films différents.',
    target: 3,
    measure: (_s, h) => h.fiveStarMutualCount
  },
  {
    id: 'friendly_debate',
    category: 'complicite',
    tier: 'silver',
    icon: '🌶️',
    title: 'Débat sur l’Oreiller',
    desc: 'Avoir au moins 2 étoiles d’écart entre vos deux notes sur un même film.',
    target: 1,
    measure: (s) => (s.watched || []).filter((w) => (
      w.herStars != null && w.hisStars != null && Math.abs(Number(w.herStars) - Number(w.hisStars)) >= 2
    )).length
  },
  {
    id: 'ticket_collector',
    category: 'complicite',
    tier: 'bronze',
    icon: '🎟️',
    title: 'Guichet Souvenir',
    desc: 'Partager ou enregistrer votre premier Ticket Souvenir CinéDuo.',
    target: 1,
    measure: (s) => Number(s.stats?.ticketsShared) || 0
  },
  {
    id: 'ticket_archivist',
    category: 'complicite',
    tier: 'gold',
    icon: '🖼️',
    title: 'Album de Billets',
    desc: 'Partager ou collectionner 5 Tickets Souvenirs.',
    target: 5,
    measure: (s) => Number(s.stats?.ticketsShared) || 0
  },
  {
    id: 'jar_collector',
    category: 'complicite',
    tier: 'bronze',
    icon: '🫙',
    title: 'Bocal Gourmand',
    desc: 'Mettre au moins 5 films de côté dans votre Bocal à Envies.',
    target: 5,
    measure: (s) => (s.jars || []).length
  },

  // ==================== 4. GENRES & UNIVERS (10) ====================
  {
    id: 'genre_explorer',
    category: 'genres',
    tier: 'silver',
    icon: '🧭',
    title: 'Tour des Genres',
    desc: 'Regarder des films issus d’au moins 5 catégories différentes.',
    target: 5,
    measure: (_s, h) => h.distinctCategories.size
  },
  {
    id: 'genre_omnivore',
    category: 'genres',
    tier: 'diamond',
    icon: '🌍',
    title: 'Omnivores du 7e Art',
    desc: 'Voir au moins un film dans chacune des 10 catégories CinéDuo.',
    target: 10,
    measure: (_s, h) => h.distinctCategories.size
  },
  {
    id: 'comedy_club',
    category: 'genres',
    tier: 'bronze',
    icon: '😂',
    title: 'Fou Rire à Deux',
    desc: 'Voir 3 Comédies ensemble dans le Carnet Ciné.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('comedie') || 0
  },
  {
    id: 'romance_lovers',
    category: 'genres',
    tier: 'silver',
    icon: '💘',
    title: 'Cœurs Tendres',
    desc: 'Voir 3 films de Romance ensemble.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('romance') || 0
  },
  {
    id: 'feelgood_plaid',
    category: 'genres',
    tier: 'silver',
    icon: '🧸',
    title: 'Rois du Cocooning',
    desc: 'Voir 5 films Feel-Good réconfortants ensemble.',
    target: 5,
    measure: (_s, h) => h.feelGoodWatchedCount
  },
  {
    id: 'thrill_seekers',
    category: 'genres',
    tier: 'silver',
    icon: '🧩',
    title: 'Sang-Froid',
    desc: 'Voir 3 Thrillers ou films de Frisson ensemble.',
    target: 3,
    measure: (_s, h) => h.thrillerOrHorrorCount
  },
  {
    id: 'scifi_voyagers',
    category: 'genres',
    tier: 'silver',
    icon: '🚀',
    title: 'Voyageurs Stellaires',
    desc: 'Voir 3 films de SF & Fantastique ensemble.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('scifi') || 0
  },
  {
    id: 'action_adrenaline',
    category: 'genres',
    tier: 'silver',
    icon: '💥',
    title: 'Duo Haute Tension',
    desc: 'Voir 3 films d’Action & Aventure ensemble.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('action') || 0
  },
  {
    id: 'animation_lovers',
    category: 'genres',
    tier: 'silver',
    icon: '🌟',
    title: 'Âme d’Enfant',
    desc: 'Voir 3 films d’Animation (Pixar, Ghibli…) ensemble.',
    target: 3,
    measure: (_s, h) => h.categoryCounts.get('animation') || 0
  },
  {
    id: 'drama_biopic',
    category: 'genres',
    tier: 'silver',
    icon: '🎭',
    title: 'Grandes Histoires',
    desc: 'Voir 3 Drames ou Histoires Vraies ensemble.',
    target: 3,
    measure: (_s, h) => h.dramaOrBiopicCount
  },

  // ==================== 5. ÉPOQUES, FORMATS & CINÉPHILIE (7) ====================
  {
    id: 'short_sweet',
    category: 'cinephilie',
    tier: 'bronze',
    icon: '⚡',
    title: 'Format Express',
    desc: 'Voir 3 films courts (1h45 ou moins) dans le Carnet Ciné.',
    target: 3,
    measure: (_s, h) => h.shortMoviesCount
  },
  {
    id: 'epic_marathon',
    category: 'cinephilie',
    tier: 'silver',
    icon: '🏔️',
    title: 'Épopée Grand Format',
    desc: 'Voir 2 grands films de plus de 2h25 ensemble.',
    target: 2,
    measure: (_s, h) => h.epicMoviesCount
  },
  {
    id: 'vintage_taste',
    category: 'cinephilie',
    tier: 'silver',
    icon: '📽️',
    title: 'Charme Rétro',
    desc: 'Voir 3 classiques sortis en 2005 ou avant.',
    target: 3,
    measure: (_s, h) => h.vintageMoviesCount
  },
  {
    id: 'fresh_releases',
    category: 'cinephilie',
    tier: 'silver',
    icon: '🆕',
    title: 'À la Page',
    desc: 'Voir 3 films récents sortis à partir de 2020.',
    target: 3,
    measure: (_s, h) => h.modernMoviesCount
  },
  {
    id: 'decade_travelers',
    category: 'cinephilie',
    tier: 'gold',
    icon: '🕰️',
    title: 'Voyageurs du Temps',
    desc: 'Voir des films issus d’au moins 4 décennies différentes.',
    target: 4,
    measure: (_s, h) => h.distinctDecades.size
  },
  {
    id: 'masterpiece_hunters',
    category: 'cinephilie',
    tier: 'gold',
    icon: '⭐',
    title: 'Chasseurs de Chefs-d’Œuvre',
    desc: 'Voir 5 films notés 8.3/10 ou plus sur IMDb.',
    target: 5,
    measure: (_s, h) => h.masterpieceCount
  },
  {
    id: 'infinite_pioneer',
    category: 'cinephilie',
    tier: 'silver',
    icon: '🌐',
    title: 'Explorateurs du Monde',
    desc: 'Lancer une recherche dans le Catalogue Mondial ou ajouter un film hors sélection.',
    target: 1,
    measure: (s, h) => Math.max(Number(s.stats?.searchesDone) || 0, h.infiniteTouchedCount)
  },

  // ==================== 6. STYLE, RITUELS & SECRETS (8) ====================
  {
    id: 'jar_treasure',
    category: 'secrets',
    tier: 'gold',
    icon: '💎',
    title: 'Coffre aux Trésors',
    desc: 'Accumuler 15 envies de films dans votre Bocal.',
    target: 15,
    measure: (s) => (s.jars || []).length
  },
  {
    id: 'wheel_spinner',
    category: 'secrets',
    tier: 'bronze',
    icon: '🎡',
    title: 'Main du Destin',
    desc: 'Faire tourner 3 fois la Roue 3D du Bocal.',
    target: 3,
    measure: (s) => Number(s.stats?.jarSpins) || 0
  },
  {
    id: 'veto_used',
    category: 'secrets',
    tier: 'bronze',
    icon: '🪙',
    title: 'Droit de Veto !',
    desc: 'Utiliser au moins une fois le jeton Veto dans Le Bocal.',
    target: 1,
    measure: (s) => Math.max(Number(s.stats?.vetosUsed) || 0, s.vetoUsedDate ? 1 : 0)
  },
  {
    id: 'surprise_leap',
    category: 'secrets',
    tier: 'bronze',
    icon: '🎲',
    title: 'Saut dans l’Inconnu',
    desc: 'Cliquer sur le bouton « Surprise » depuis l’accueil.',
    target: 1,
    measure: (s) => Number(s.stats?.surprisePicks) || 0
  },
  {
    id: 'clock_precision',
    category: 'secrets',
    tier: 'bronze',
    icon: '⏱️',
    title: 'Réglés comme une Horloge',
    desc: 'Utiliser le filtre « Pile à l’heure » pour fixer votre heure de coucher exacte.',
    target: 1,
    measure: (s) => Math.max(
      Number(s.stats?.customEndTimeUsed) || 0,
      s.filters?.maxEndMode === 'custom' ? 1 : 0
    )
  },
  {
    id: 'chaos_or_loyalty',
    category: 'secrets',
    tier: 'gold',
    icon: '⚖️',
    title: 'Les Deux Extrêmes',
    desc: 'Tester la jauge d’aléatoire à 0% (Pur Carnet) ET à 100% (Pur Hasard).',
    target: 2,
    measure: (s) => {
      const zero = (Number(s.stats?.pureCarnetUsed) || 0) >= 1 || s.filters?.randomness === 0;
      const hundred = (Number(s.stats?.pureRandomUsed) || 0) >= 1 || s.filters?.randomness === 100;
      return (zero ? 1 : 0) + (hundred ? 1 : 0);
    }
  },
  {
    id: 'theme_stylist',
    category: 'secrets',
    tier: 'silver',
    icon: '🎨',
    title: 'Décorateurs de Salle',
    desc: 'Essayer au moins 4 thèmes cinéma différents dans Paramètres.',
    target: 4,
    measure: (s) => (Array.isArray(s.triedThemes) && s.triedThemes.length > 0 ? s.triedThemes.length : 1)
  },
  {
    id: 'night_owl',
    category: 'secrets',
    tier: 'gold',
    icon: '🦉',
    title: 'Séance de Minuit',
    desc: 'Choisir ou enregistrer un film tard le soir (après 22h45).',
    target: 1,
    measure: (s, h) => Math.max(Number(s.stats?.nightOwlSessions) || 0, h.lateNightWatchedCount)
  }
];

function computeCoupleRank(unlockedCount) {
  let current = COUPLE_RANKS[0];
  let next = COUPLE_RANKS[1] || null;
  for (let i = 0; i < COUPLE_RANKS.length; i++) {
    if (unlockedCount >= COUPLE_RANKS[i].min) {
      current = COUPLE_RANKS[i];
      next = COUPLE_RANKS[i + 1] || null;
    }
  }
  return {
    title: current.title,
    badge: current.badge,
    nextTitle: next ? next.title : null,
    remainingForNext: next ? Math.max(0, next.min - unlockedCount) : 0
  };
}

/**
 * Evaluates all 60 couple achievements against current state, returning progress, tier stats & rank.
 */
export function evaluateAchievements(state, allKnownMovies = []) {
  const safeState = state || {};
  const map = buildMovieMap(allKnownMovies);

  const distinctCategories = new Set();
  const categoryCounts = new Map();
  const distinctDecades = new Set();

  let totalMinutes = 0;
  let fiveStarMutualCount = 0;
  let feelGoodWatchedCount = 0;
  let thrillerOrHorrorCount = 0;
  let dramaOrBiopicCount = 0;
  let shortMoviesCount = 0;
  let epicMoviesCount = 0;
  let vintageMoviesCount = 0;
  let modernMoviesCount = 0;
  let masterpieceCount = 0;
  let infiniteTouchedCount = 0;
  let lateNightWatchedCount = 0;

  (safeState.watched || []).forEach((w) => {
    const movie = map.get(w.movieId) || w.movieData || null;
    const cats = getMovieCategories(movie);
    cats.forEach((c) => {
      distinctCategories.add(c);
      categoryCounts.set(c, (categoryCounts.get(c) || 0) + 1);
    });

    const dur = Number(movie?.duration) || 110;
    totalMinutes += dur;
    if (dur <= 105) shortMoviesCount++;
    if (dur >= 145) epicMoviesCount++;

    const yr = Number(movie?.year) || 0;
    if (yr >= 1920) {
      distinctDecades.add(Math.floor(yr / 10) * 10);
      if (yr <= 2005) vintageMoviesCount++;
      if (yr >= 2020) modernMoviesCount++;
    }

    if ((Number(movie?.rating) || 0) >= 8.3) masterpieceCount++;
    if (movie?.feelGood || cats.includes('feelgood')) feelGoodWatchedCount++;
    if (cats.includes('thriller') || cats.includes('frisson') || movie?.isHorror) thrillerOrHorrorCount++;
    if (cats.includes('drame') || cats.includes('biopic')) dramaOrBiopicCount++;
    if (movie?.isInfinite) infiniteTouchedCount++;
    if (isLateTimestamp(w.watchedAt)) lateNightWatchedCount++;

    const her = Number(w.herStars ?? w.stars) || 0;
    const his = Number(w.hisStars ?? w.stars) || 0;
    if (her === 5 && his === 5) fiveStarMutualCount++;
  });

  (safeState.jars || []).forEach((j) => {
    if (j.movieData?.isInfinite) infiniteTouchedCount++;
  });

  const helpers = {
    distinctCategories,
    categoryCounts,
    distinctDecades,
    totalMinutes,
    fiveStarMutualCount,
    feelGoodWatchedCount,
    thrillerOrHorrorCount,
    dramaOrBiopicCount,
    shortMoviesCount,
    epicMoviesCount,
    vintageMoviesCount,
    modernMoviesCount,
    masterpieceCount,
    infiniteTouchedCount,
    lateNightWatchedCount
  };

  const unlockedMap = safeState.unlockedAchievements || {};
  const newlyUnlocked = [];
  const tierCounts = {
    bronze: { unlocked: 0, total: 0 },
    silver: { unlocked: 0, total: 0 },
    gold: { unlocked: 0, total: 0 },
    diamond: { unlocked: 0, total: 0 }
  };

  const items = ACHIEVEMENT_DEFS.map((def) => {
    const rawProgress = Math.max(0, Number(def.measure(safeState, helpers)) || 0);
    const clampedProgress = Math.min(def.target, rawProgress);
    const metNow = rawProgress >= def.target;
    const prevUnlockedAt = unlockedMap[def.id] || null;
    const unlocked = Boolean(prevUnlockedAt) || metNow;

    if (tierCounts[def.tier]) {
      tierCounts[def.tier].total += 1;
      if (unlocked) tierCounts[def.tier].unlocked += 1;
    }

    if (metNow && !prevUnlockedAt) {
      newlyUnlocked.push({
        id: def.id,
        icon: def.icon,
        title: def.title,
        desc: def.desc,
        tier: def.tier
      });
    }

    return {
      id: def.id,
      category: def.category,
      tier: def.tier,
      icon: def.icon,
      title: def.title,
      desc: def.desc,
      unit: def.unit || '',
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
    tierCounts,
    coupleRank: computeCoupleRank(unlockedCount)
  };
}
