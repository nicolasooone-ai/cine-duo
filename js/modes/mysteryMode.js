// ============================================================================
// CinéDuo — Mode « Film Mystère / À l'aveugle » (Idée 2)
// 3 Dossiers scellés sans titre ni affiche : indices d'ambiance + accroche caviardée
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import {
  buildTasteProfile,
  selectDeckWithRandomness,
  scoreMovieAffinity
} from '../services/recommendationEngine.js?v=12';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=12';

const STOP_WORDS = new Set([
  'dans', 'avec', 'pour', 'sous', 'sans', 'plus', 'tout', 'tous', 'toute', 'toutes',
  'leur', 'leurs', 'cette', 'comme', 'etre', 'avoir', 'faire', 'film', 'histoire',
  'nuit', 'jour', 'jours', 'monde', 'petit', 'petite', 'grand', 'grande', 'dernier',
  'derniere', 'amour', 'coeur', 'maison', 'homme', 'femme', 'jeune', 'deux', 'trois',
  'from', 'with', 'that', 'this', 'into', 'about', 'over', 'after', 'night', 'love',
  'story', 'last', 'life', 'time', 'world', 'little', 'great', 'good', 'part', 'movie'
]);

function normalizeForMatch(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Redacts the movie's title, originalTitle, and distinctive title words from a pitch
 * so Cassandre & Nicolas never get spoiled before breaking the mystery seal.
 */
export function redactMysteryText(text, movie) {
  let out = String(text || '').trim();
  if (!out || !movie) return out;

  const titles = [movie.title, movie.originalTitle]
    .map((t) => String(t || '').trim())
    .filter((t) => t.length >= 2);

  // 1. Replace full title occurrences directly (case-insensitive)
  for (const t of titles) {
    const rx = new RegExp(escapeRegExp(t), 'gi');
    out = out.replace(rx, '███');
  }

  // 2. Collect distinctive title tokens (>= 4 chars, not generic stop words)
  const tokenNorms = new Set();
  for (const t of titles) {
    t.split(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+/).forEach((tok) => {
      const norm = normalizeForMatch(tok);
      if (norm.length >= 4 && !STOP_WORDS.has(norm) && !/^\d+$/.test(norm)) {
        tokenNorms.add(norm);
      }
    });
  }

  if (tokenNorms.size > 0) {
    out = out.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]{4,}/g, (word) => {
      const norm = normalizeForMatch(word);
      return tokenNorms.has(norm) ? '███' : word;
    });
  }

  // Collapse adjacent redaction blocks cleanly
  return out.replace(/(?:███(?:\s+de|\s+du|\s+la|\s+le|\s+d')?\s*)+███/gi, '███');
}

function describeDecade(year) {
  const y = Number(year) || 2015;
  if (y >= 2020) return 'Sortie récente (2020+)';
  if (y >= 2010) return 'Années 2010';
  if (y >= 2000) return 'Années 2000';
  if (y >= 1990) return 'Années 90';
  return 'Classique culte';
}

function describeMoodClue(movie) {
  const cats = Array.isArray(movie?.categories) ? movie.categories : [];
  const main = MOOD_META[cats[0]];
  if (main) return `${main.emoji} ${main.label}`;
  return (movie?.genres && movie.genres[0]) ? movie.genres[0] : 'Cinéma';
}

/**
 * Pure testable batch selector honoring filters, Carnet Ciné & global randomness gauge.
 */
export function buildMysteryBatch(allMovies, state, count = 3, excludeIds = new Set()) {
  const list = Array.isArray(allMovies) ? allMovies : [];
  if (list.length === 0) return [];

  const profile = buildTasteProfile(state, list);
  const { movies: filtered } = getFilteredMovies(list, state, new Date(), {
    allowUnknownPlatforms: true
  });
  const base = filtered.length >= count ? filtered : list;
  const freshPool = base.filter((m) => !excludeIds.has(m.id));
  const pool = freshPool.length >= count ? freshPool : base;

  return selectDeckWithRandomness(pool, state, count, {
    profile,
    allKnownMovies: list
  });
}

export function renderMysteryView(container, ctx) {
  const {
    state,
    store,
    openMovieModal,
    celebrateMovie,
    showToast,
    openFilters,
    registerTransientMovies
  } = ctx;

  const { herName, hisName } = state.couple;
  const randomness = typeof state.filters.randomness === 'number'
    ? state.filters.randomness
    : DEFAULT_RANDOMNESS;

  const seenIds = new Set();
  let dossiers = [];
  let bonusOpen = new Set();
  let revealedIds = new Set();

  function drawNewBatch() {
    const allKnown = getAllInfiniteMovies();
    const curState = store.getState();
    dossiers = buildMysteryBatch(allKnown, curState, 3, seenIds);
    dossiers.forEach((m) => seenIds.add(m.id));
    registerTransientMovies(dossiers);
    bonusOpen = new Set();
    revealedIds = new Set();

    // Gently grow infinite pool in background for next draws
    const profile = buildTasteProfile(curState, allKnown);
    loadFreshInfinitePool(null, profile.topCategories, curState.filters.randomness ?? DEFAULT_RANDOMNESS).catch(() => {});
  }

  drawNewBatch();

  function render() {
    const curState = store.getState();
    const curRand = typeof curState.filters.randomness === 'number'
      ? curState.filters.randomness
      : DEFAULT_RANDOMNESS;
    const profile = buildTasteProfile(curState, getAllInfiniteMovies());

    container.innerHTML = `
      <div class="view-enter mystery-shell">
        <div class="mood-header">
          <div>
            <span class="eyebrow">🕵️ Mode À l’Aveugle · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
            <h1 class="display-title" style="margin-top:8px">Film <em>Mystère</em></h1>
            <p class="lead-copy">
              Aucun titre, aucune affiche : fiez-vous uniquement aux 3 indices et à l’accroche caviardée avant de briser le sceau !
            </p>
          </div>
          <div class="chip-row">
            <button type="button" id="mystery-filters-btn" class="btn btn-ghost btn-sm">🎯 Filtres (${curRand}%)</button>
            <button type="button" id="mystery-redraw-btn" class="btn btn-primary btn-sm">🔀 3 nouveaux dossiers</button>
          </div>
        </div>

        <div class="mystery-grid">
          ${dossiers.map((movie, idx) => {
            const isRevealed = revealedIds.has(movie.id);
            const hasBonus = bonusOpen.has(movie.id);
            const end = computeEndTime(movie.duration).formatted;
            const [c1, c2] = Array.isArray(movie.palette) && movie.palette.length >= 2
              ? movie.palette
              : ['#c47a83', '#2a1d20'];
            const { reason } = scoreMovieAffinity(movie, profile);
            const safePitch = redactMysteryText(movie.pitch, movie);
            const safeWhy = redactMysteryText(movie.whyTonight, movie);
            const inJar = store.isInJar(movie.id);

            if (isRevealed) {
              return `
                <article class="mystery-card is-revealed" style="--m-c1:${escapeHtml(c1)};--m-c2:${escapeHtml(c2)}">
                  <div class="mystery-card__top">
                    <span class="mystery-dossier-tag">✦ DOSSIER #0${idx + 1} RÉVÉLÉ</span>
                    <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Fin à ${end}</span>
                  </div>

                  <div class="mystery-revealed-poster">
                    ${renderPosterCardHTML(movie, { inJar, affinityHint: reason || '' })}
                  </div>

                  <p class="mystery-revealed-pitch">${escapeHtml(movie.pitch)}</p>

                  <div class="mystery-card__actions">
                    <button type="button" class="btn btn-primary" data-mystery-watch="${escapeHtml(movie.id)}">🎬 Regarder ce soir !</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-open-movie="${escapeHtml(movie.id)}">▶ Bande-annonce</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-mystery-share="${escapeHtml(movie.id)}">🎟️ Ticket</button>
                  </div>
                </article>
              `;
            }

            const clueAura = movie.feelGood ? '☀️ Ambiance lumineuse / feel-good' : '🌙 Tension & intensité';
            const directorClue = movie.director ? `Réal. ${movie.director}` : 'Réalisateur reconnu';
            const castClue = Array.isArray(movie.cast) && movie.cast.length > 0 ? `Avec ${movie.cast.slice(0, 2).join(', ')}` : '';

            return `
              <article class="mystery-card is-sealed" style="--m-c1:${escapeHtml(c1)};--m-c2:${escapeHtml(c2)}">
                <div class="mystery-card__top">
                  <span class="mystery-dossier-tag">DOSSIER SECRET #0${idx + 1}</span>
                  <span class="mystery-seal" aria-hidden="true">?</span>
                </div>

                <div class="mystery-clues-list">
                  <div class="mystery-clue">
                    <span class="mystery-clue__num">Indice 1</span>
                    <span class="mystery-clue__val">${escapeHtml(describeMoodClue(movie))} · ${clueAura}</span>
                  </div>
                  <div class="mystery-clue">
                    <span class="mystery-clue__num">Indice 2</span>
                    <span class="mystery-clue__val">
                      ${formatDuration(movie.duration)} · <strong data-endtime-dur="${movie.duration}">Fin à ${end}</strong> · ${escapeHtml(describeDecade(movie.year))} · ★ ${Number(movie.rating || 7.5).toFixed(1)}
                    </span>
                  </div>
                  <div class="mystery-clue">
                    <span class="mystery-clue__num">Indice 3</span>
                    <span class="mystery-clue__val">
                      ${movie.platforms?.length ? `Dispo : ${escapeHtml(movie.platforms.join(', '))}` : 'Catalogue cinéma mondial'}
                      ${reason && curRand <= 80 ? ' · 🎯 Compatible avec votre Carnet Ciné' : ''}
                    </span>
                  </div>
                </div>

                <div class="mystery-redacted-box">
                  <span class="mystery-redacted-box__label">Accroche caviardée</span>
                  <p class="mystery-redacted-text">${escapeHtml(safePitch)}</p>
                  ${safeWhy ? `<p class="mystery-redacted-why">« ${escapeHtml(safeWhy)} »</p>` : ''}
                </div>

                ${hasBonus ? `
                  <div class="mystery-bonus-box">
                    <strong>🔎 Indice bonus débloqué</strong>
                    <span>Sorti en <strong>${movie.year || '—'}</strong> · ${escapeHtml(directorClue)}${castClue ? ` · ${escapeHtml(castClue)}` : ''}${reason ? ` · ✦ ${escapeHtml(reason)}` : ''}</span>
                  </div>
                ` : ''}

                <div class="mystery-card__actions">
                  <button type="button" class="btn btn-primary" data-mystery-reveal="${escapeHtml(movie.id)}">
                    🎭 Briser le sceau &amp; Choisir
                  </button>
                  ${!hasBonus ? `
                    <button type="button" class="btn btn-ghost btn-sm" data-mystery-bonus="${escapeHtml(movie.id)}">
                      🔎 Indice bonus
                    </button>
                  ` : ''}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelector('#mystery-filters-btn')?.addEventListener('click', () => openFilters());
    container.querySelector('#mystery-redraw-btn')?.addEventListener('click', () => {
      drawNewBatch();
      render();
      showToast('3 nouveaux dossiers secrets scellés !');
    });

    container.querySelectorAll('[data-mystery-bonus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        bonusOpen.add(btn.dataset.mysteryBonus);
        render();
      });
    });

    container.querySelectorAll('[data-mystery-reveal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.mysteryReveal;
        const movie = dossiers.find((m) => m.id === id);
        if (!movie) return;
        if (!revealedIds.has(id)) {
          revealedIds.add(id);
          store.incrementStat('mysteriesSolved', 1);
          store.logActivity({
            type: 'mystery',
            title: `Film Mystère révélé : « ${movie.title} »`,
            detail: 'Choisi à l’aveugle sur indices',
            movie
          });
          showToast(`🎭 Le mystère est levé : « ${movie.title} » !`);
        }
        render();
      });
    });

    container.querySelectorAll('[data-mystery-watch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const movie = dossiers.find((m) => m.id === btn.dataset.mysteryWatch);
        if (movie) celebrateMovie(movie, 'Choisi à l’aveugle dans le mode Film Mystère !');
      });
    });

    container.querySelectorAll('[data-mystery-share]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const movie = dossiers.find((m) => m.id === btn.dataset.mysteryShare);
        if (movie && ctx.openShareTicket) ctx.openShareTicket(movie);
      });
    });
  }

  render();
  return () => {};
}
