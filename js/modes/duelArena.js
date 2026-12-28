// ============================================================================
// CinéDuo — Mode 2 : Tournoi Express 1v1 (Bracket 8 films · Catalogue Infini 3D)
// ============================================================================

import { computeEndTime, formatDuration } from '../data/movies.js';
import { getBackdropUrl } from '../services/posterService.js';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js';
import { getFilteredMovies } from '../services/state.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createBracket(movies, size = 8) {
  const targetSize = movies.length >= size ? size : (movies.length >= 4 ? 4 : Math.max(2, movies.length));
  const pool = shuffle(movies).slice(0, targetSize);
  return {
    initialSize: targetSize,
    currentRound: pool,
    nextRound: [],
    matchIndex: 0,
    completedDuels: 0,
    totalDuels: targetSize - 1,
    champion: null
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
      return {
        ...bracket,
        nextRound,
        completedDuels,
        champion: nextRound[0]
      };
    }
    return {
      ...bracket,
      currentRound: nextRound,
      nextRound: [],
      matchIndex: 0,
      completedDuels
    };
  }

  return {
    ...bracket,
    nextRound,
    matchIndex: nextMatchIndex,
    completedDuels
  };
}

export function renderDuelView(container, ctx) {
  const { filteredMovies, store, celebrateMovie } = ctx;
  const jarMovies = store.getJarMovies('all');

  let sourceMode = 'infinite'; // 'infinite' | 'catalog' | 'jars'
  let bracket = null;
  let animating = false;
  let loadingFresh = false;
  let winnerSide = null;
  let animTimer = null;
  let destroyed = false;

  async function startTournament(mode = sourceMode, pullFresh = false) {
    sourceMode = mode;
    if (mode === 'infinite' && pullFresh) {
      loadingFresh = true;
      render();
      await loadFreshInfinitePool();
      if (destroyed) return;
      loadingFresh = false;
    }

    let pool;
    if (mode === 'jars' && jarMovies.length >= 4) {
      pool = jarMovies;
    } else if (mode === 'infinite') {
      const combined = getFilteredMovies(getAllInfiniteMovies(), store.getState(), new Date(), { allowUnknownPlatforms: true }).movies;
      pool = combined.length >= 8 ? combined : store.getAllKnownMovies();
      // Gently warm next fresh page in background
      loadFreshInfinitePool();
    } else {
      pool = filteredMovies.length >= 8 ? filteredMovies : store.getAllKnownMovies();
    }

    bracket = createBracket(pool, 8);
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
        celebrateMovie(bracket.champion, 'Vainqueur incontesté du Tournoi 1v1 !');
      }
    }, 460);
  }

  function onKeyDown(e) {
    if (document.querySelector('.modal-backdrop:not([hidden])')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleVote(0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleVote(1);
    }
  }

  window.addEventListener('keydown', onKeyDown);

  function renderContenderCard(movie, sideIdx) {
    const end = computeEndTime(movie.duration).formatted;
    const stateClass = winnerSide === null
      ? ''
      : (winnerSide === sideIdx ? 'is-winner' : 'is-loser');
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
                Choisir celui-là ${sideIdx === 0 ? '←' : '→'}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(movie.id)}">
                Bande-annonce
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!bracket) return;

    const sourceTabs = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <button type="button" class="filter-chip ${sourceMode === 'infinite' ? 'is-active' : ''}" data-duel-source="infinite">
          <span class="chip-dot"></span>🌍 Catalogue Infini
        </button>
        <button type="button" class="filter-chip ${sourceMode === 'catalog' ? 'is-active' : ''}" data-duel-source="catalog">
          <span class="chip-dot"></span>💎 Sélection FR
        </button>
        <button type="button" class="filter-chip ${sourceMode === 'jars' ? 'is-active' : ''}" data-duel-source="jars" ${jarMovies.length < 4 ? 'disabled title="Ajoutez au moins 4 films dans vos Bocaux"' : ''}>
          <span class="chip-dot"></span>Nos Bocaux (${jarMovies.length})
        </button>
        <button type="button" class="btn btn-ghost btn-sm" id="duel-restart-btn" ${loadingFresh ? 'disabled' : ''}>
          ${loadingFresh ? 'Tirage…' : 'Nouveau tirage'}
        </button>
      </div>
    `;

    if (bracket.champion) {
      const champ = bracket.champion;
      const end = computeEndTime(champ.duration).formatted;
      container.innerHTML = `
        <div class="view-enter">
          <div class="duel-topbar">
            <span class="eyebrow">👑 Champion du Tournoi</span>
            ${sourceTabs}
          </div>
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
              <button type="button" id="duel-launch-champ" class="btn btn-primary btn-lg">On regarde ça ce soir ! 🍿</button>
              <button type="button" class="btn btn-secondary" data-open-movie="${escapeHtml(champ.id)}">Voir la bande-annonce</button>
              <button type="button" id="duel-replay-btn" class="btn btn-ghost">Rejouer un tournoi</button>
            </div>
          </div>
        </div>
      `;

      const launchBtn = container.querySelector('#duel-launch-champ');
      if (launchBtn) launchBtn.addEventListener('click', () => celebrateMovie(champ, 'Le champion du tournoi 1v1 est lancé !'));
      const replayBtn = container.querySelector('#duel-replay-btn');
      if (replayBtn) replayBtn.addEventListener('click', () => startTournament(sourceMode, true));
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
            <h1 class="section-heading" style="margin-top:8px">Lequel vous donne le plus envie là maintenant ?</h1>
          </div>
          ${sourceTabs}
        </div>

        <div class="duel-progress-bar" aria-label="Progression du tournoi">
          <div class="duel-progress-bar__fill" style="width:${pct}%"></div>
        </div>

        <div class="duel-arena-3d">
          ${renderContenderCard(pair[0], 0)}
          <div class="duel-vs-badge" aria-hidden="true">VS</div>
          ${renderContenderCard(pair[1], 1)}
        </div>

        <p class="duel-keyboard-hint">Astuce clavier sur PC : utilisez les flèches <strong>←</strong> et <strong>→</strong> pour voter en un éclair.</p>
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
    const restart = container.querySelector('#duel-restart-btn');
    if (restart) restart.addEventListener('click', () => startTournament(sourceMode, true));
  }

  startTournament('infinite', false);

  return () => {
    destroyed = true;
    window.removeEventListener('keydown', onKeyDown);
    if (animTimer) clearTimeout(animTimer);
  };
}
