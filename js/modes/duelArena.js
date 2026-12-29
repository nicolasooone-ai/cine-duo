// ============================================================================
// CinéDuo — Mode "Le Duel" (Face-à-face 8 films · Respect strict des Filtres)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getBackdropUrl } from '../services/posterService.js?v=12';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import { buildTasteProfile, selectDeckWithRandomness } from '../services/recommendationEngine.js?v=12';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=12';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createBracket(movies, size = 8, state = null) {
  const targetSize = movies.length >= size ? size : (movies.length >= 4 ? 4 : Math.max(2, movies.length));
  const selected = state
    ? selectDeckWithRandomness(movies, state, targetSize)
    : shuffle(movies).slice(0, targetSize);
  const pool = shuffle(selected);
  return {
    initialSize: targetSize,
    currentRound: pool,
    nextRound: [],
    matchIndex: 0,
    completedDuels: 0,
    totalDuels: Math.max(1, targetSize - 1),
    champion: targetSize === 1 ? pool[0] : null
  };
}

export function getCurrentPair(bracket) {
  if (!bracket || bracket.champion) return null;
  const a = bracket.currentRound[bracket.matchIndex * 2];
  const b = bracket.currentRound[bracket.matchIndex * 2 + 1];
  return a && b ? [a, b] : null;
}

export function getRoundLabel(bracket) {
  const count = bracket.currentRound.length;
  const totalInRound = Math.floor(count / 2);
  const currentNum = bracket.matchIndex + 1;
  if (count === 2) return 'GRANDE FINALE';
  if (count === 4) return `Demi-finale ${currentNum} / ${totalInRound}`;
  return `Quart de finale ${currentNum} / ${totalInRound}`;
}

export function pickBracketWinner(bracket, sideIndex) {
  const pair = getCurrentPair(bracket);
  if (!pair) return bracket;
  const winner = pair[sideIndex === 1 ? 1 : 0];
  const nextRound = [...bracket.nextRound, winner];
  const completedDuels = bracket.completedDuels + 1;
  const nextMatchIndex = bracket.matchIndex + 1;

  if (nextMatchIndex * 2 >= bracket.currentRound.length) {
    if (nextRound.length === 1) {
      return { ...bracket, nextRound, completedDuels, champion: nextRound[0] };
    }
    return { ...bracket, currentRound: nextRound, nextRound: [], matchIndex: 0, completedDuels };
  }

  return { ...bracket, nextRound, matchIndex: nextMatchIndex, completedDuels };
}

export function renderDuelView(container, ctx) {
  const { filteredMovies, store, celebrateMovie, openFilters, resetFilters } = ctx;
  const jarMovies = store.getJarMovies('all');

  let sourceMode = 'infinite';
  let bracket = null;
  let animating = false;
  let loadingFresh = false;
  let winnerSide = null;
  let animTimer = null;
  let destroyed = false;

  async function startTournament(mode = sourceMode, pullFresh = false) {
    sourceMode = mode;
    const curState = store.getState();
    const activeCats = curState.filters.categories || [];
    const randomness = typeof curState.filters.randomness === 'number' ? curState.filters.randomness : DEFAULT_RANDOMNESS;
    const profile = buildTasteProfile(curState, getAllInfiniteMovies());

    if (mode === 'infinite' && (pullFresh || activeCats.length > 0 || profile.hasWatched)) {
      const catToWarm = activeCats.length > 0 ? activeCats[Math.floor(Math.random() * activeCats.length)] : null;
      if (pullFresh) {
        loadingFresh = true;
        render();
        await loadFreshInfinitePool(catToWarm, profile.topCategories, randomness);
        if (destroyed) return;
        loadingFresh = false;
      } else {
        loadFreshInfinitePool(catToWarm, profile.topCategories, randomness);
      }
    }

    let pool;
    if (mode === 'jars' && jarMovies.length >= 2) {
      const { movies: filteredJars } = getFilteredMovies(jarMovies, curState, new Date(), { allowUnknownPlatforms: true });
      pool = filteredJars.length >= 2 ? filteredJars : jarMovies;
    } else if (mode === 'infinite') {
      const combined = getFilteredMovies(getAllInfiniteMovies(), curState, new Date(), { allowUnknownPlatforms: true }).movies;
      pool = combined;
    } else {
      pool = filteredMovies;
    }

    if (pool.length < 2) {
      bracket = null;
      render();
      return;
    }

    bracket = createBracket(pool, 8, curState);
    winnerSide = null;
    animating = false;
    render();
  }

  function handleVote(sideIndex) {
    if (animating || !bracket || bracket.champion) return;
    animating = true;
    winnerSide = sideIndex;
    render();

    animTimer = setTimeout(() => {
      bracket = pickBracketWinner(bracket, sideIndex);
      winnerSide = null;
      animating = false;
      render();
      if (bracket.champion) {
        store.incrementStat('duelsCompleted');
        store.logActivity({
          type: 'duel',
          title: `« ${bracket.champion.title} » a remporté Le Duel`,
          detail: `Tournoi 1v1 en ${bracket.totalDuels} manches`,
          movie: bracket.champion
        });
        celebrateMovie(bracket.champion, 'Vainqueur du Duel.');
      }
    }, 420);
  }

  function onKeyDown(e) {
    if (document.querySelector('.modal-backdrop:not([hidden])')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); handleVote(0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); handleVote(1); }
  }

  window.addEventListener('keydown', onKeyDown);

  function renderContenderCard(movie, sideIdx) {
    const end = computeEndTime(movie.duration).formatted;
    const stateClass = winnerSide === null ? '' : (winnerSide === sideIdx ? 'is-winner' : 'is-loser');
    const sideClass = sideIdx === 0 ? 'duel-contender--left' : 'duel-contender--right';
    const backdrop = getBackdropUrl(movie);

    return `
      <div class="duel-contender ${sideClass} ${stateClass}">
        <div class="duel-contender__panel">
          ${backdrop ? `<img class="duel-contender__bg" src="${escapeHtml(backdrop)}" data-backdrop-img="1" alt="" />` : ''}
          <div class="duel-contender__poster-box">
            ${renderPosterCardHTML(movie, { inJar: store.isInJar(movie.id), clickableDetail: false })}
          </div>
          <div class="duel-contender__info">
            <h2 class="duel-contender__title" data-movie-title-id="${escapeHtml(movie.id)}">${escapeHtml(movie.title)}</h2>
            <div class="chip-row">
              <span class="meta-pill">★ ${Number(movie.rating || 7.5).toFixed(1)}</span>
              <span class="meta-pill">${movie.year} · ${formatDuration(movie.duration)}</span>
              <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Fin ${end}</span>
            </div>
            <div class="chip-row">
              ${(movie.platforms || []).slice(0, 3).map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
            </div>
            <p class="duel-contender__pitch">${escapeHtml(movie.pitch)}</p>
            <div class="duel-contender__actions">
              <button type="button" class="btn btn-primary" data-duel-pick="${sideIdx}">
                Choisir ${sideIdx === 0 ? '←' : '→'}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(movie.id)}">
                Synopsis &amp; Trailer
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const activeCats = store.getState().filters.categories || [];
    const activeCatBadges = activeCats.length > 0
      ? `<div class="inline-banner">
          <span>Filtres actifs sur ce Duel : <strong>${activeCats.map((c) => MOOD_META[c]?.label || c).join(', ')}</strong></span>
          <button type="button" id="duel-open-filters" class="btn btn-ghost btn-sm">Modifier</button>
        </div>`
      : '';

    const sourceTabs = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <button type="button" class="filter-chip ${sourceMode === 'infinite' ? 'is-active' : ''}" data-duel-source="infinite">
          <span class="chip-dot"></span>Catalogue Infini
        </button>
        <button type="button" class="filter-chip ${sourceMode === 'catalog' ? 'is-active' : ''}" data-duel-source="catalog">
          <span class="chip-dot"></span>Sélection FR
        </button>
        <button type="button" class="filter-chip ${sourceMode === 'jars' ? 'is-active' : ''}" data-duel-source="jars" ${jarMovies.length < 2 ? 'disabled title="Ajoutez au moins 2 films dans votre Bocal"' : ''}>
          <span class="chip-dot"></span>Le Bocal (${jarMovies.length})
        </button>
        <button type="button" class="btn btn-ghost btn-sm" id="duel-restart-btn" ${loadingFresh ? 'disabled' : ''}>
          ${loadingFresh ? 'Tirage…' : 'Nouveau tirage'}
        </button>
      </div>
    `;

    if (!bracket) {
      container.innerHTML = `
        <div class="view-enter">
          <div class="duel-topbar">
            <span class="eyebrow">Le Duel</span>
            ${sourceTabs}
          </div>
          ${activeCatBadges}
          <div class="curtain-panel">
            <h2 class="section-heading">Pas assez de films avec ces filtres</h2>
            <p class="lead-copy" style="text-align:center">Élargissez vos filtres (plateforme ou heure de fin) pour lancer un tournoi.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
              <button type="button" id="duel-reset-filters" class="btn btn-primary">Réinitialiser</button>
              <button type="button" id="duel-open-filters-empty" class="btn btn-secondary">Ajuster les filtres</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#duel-reset-filters')?.addEventListener('click', () => resetFilters());
      container.querySelector('#duel-open-filters-empty')?.addEventListener('click', () => openFilters());
      bindCommon();
      return;
    }

    if (bracket.champion) {
      const champ = bracket.champion;
      const end = computeEndTime(champ.duration).formatted;
      container.innerHTML = `
        <div class="view-enter">
          <div class="duel-topbar">
            <span class="eyebrow">Vainqueur du Duel</span>
            ${sourceTabs}
          </div>
          ${activeCatBadges}
          <div class="curtain-panel" style="max-width:680px">
            <div style="width:min(230px, 70%)">
              ${renderPosterCardHTML(champ, { inJar: store.isInJar(champ.id) })}
            </div>
            <h1 class="display-title" style="margin:6px 0 4px">${escapeHtml(champ.title)}</h1>
            <div class="chip-row" style="justify-content:center">
              <span class="meta-pill meta-pill--accent" data-endtime-dur="${champ.duration}">Si vous lancez maintenant : fin à ${end}</span>
              <span class="meta-pill">★ ${Number(champ.rating).toFixed(1)} · ${formatDuration(champ.duration)}</span>
            </div>
            <p class="lead-copy" style="text-align:center">${escapeHtml(champ.whyTonight)}</p>
            <div class="hub-hero__actions" style="justify-content:center;margin-top:8px">
              <button type="button" id="duel-launch-champ" class="btn btn-primary btn-lg">Regarder ce soir</button>
              <button type="button" class="btn btn-secondary" data-open-movie="${escapeHtml(champ.id)}">Bande-annonce</button>
              <button type="button" id="duel-replay-btn" class="btn btn-ghost">Rejouer</button>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#duel-launch-champ')?.addEventListener('click', () => celebrateMovie(champ, 'Le vainqueur du Duel est prêt.'));
      container.querySelector('#duel-replay-btn')?.addEventListener('click', () => startTournament(sourceMode, true));
      bindCommon();
      return;
    }

    const pair = getCurrentPair(bracket);
    const pct = Math.round((bracket.completedDuels / bracket.totalDuels) * 100);

    container.innerHTML = `
      <div class="view-enter">
        <div class="duel-topbar">
          <div>
            <span class="duel-round-pill">${escapeHtml(getRoundLabel(bracket))}</span>
            <h1 class="section-heading" style="margin-top:8px">Lequel vous donne le plus envie ?</h1>
          </div>
          ${sourceTabs}
        </div>
        ${activeCatBadges}

        <div class="duel-progress-bar" aria-label="Progression du duel">
          <div class="duel-progress-bar__fill" style="width:${pct}%"></div>
        </div>

        <div class="duel-arena-3d">
          ${renderContenderCard(pair[0], 0)}
          <div class="duel-vs-badge" aria-hidden="true">VS</div>
          ${renderContenderCard(pair[1], 1)}
        </div>

        <p class="duel-keyboard-hint">Raccourcis clavier : <strong>←</strong> et <strong>→</strong> pour voter.</p>
      </div>
    `;

    container.querySelectorAll('[data-duel-pick]').forEach((btn) => {
      btn.addEventListener('click', () => handleVote(Number(btn.dataset.duelPick)));
    });
    bindCommon();
  }

  function bindCommon() {
    container.querySelectorAll('[data-duel-source]').forEach((btn) => {
      btn.addEventListener('click', () => startTournament(btn.dataset.duelSource, btn.dataset.duelSource === 'infinite'));
    });
    container.querySelector('#duel-restart-btn')?.addEventListener('click', () => startTournament(sourceMode, true));
    container.querySelector('#duel-open-filters')?.addEventListener('click', () => openFilters());
  }

  startTournament('infinite', false);

  return () => {
    destroyed = true;
    window.removeEventListener('keydown', onKeyDown);
    if (animTimer) clearTimeout(animTimer);
  };
}
