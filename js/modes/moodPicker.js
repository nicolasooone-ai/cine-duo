// ============================================================================
// CinéDuo — Mode 1 : Diagnostic d'Humeur en 3 Clics + Podium 3D & Destin 3D
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js';
import { getFilteredMovies } from '../services/state.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

const TIME_OPTIONS = [
  { id: 'short', emoji: '⚡', title: 'Court & efficace', sub: 'Moins d\'1h45, parfait si la journée était longue', refDur: 98 },
  { id: 'medium', emoji: '🍿', title: 'Format cinéma idéal', sub: 'Entre 1h45 et 2h15, le juste milieu', refDur: 118 },
  { id: 'epic', emoji: '🏔️', title: 'Grande fresque', sub: 'Plus de 2h10 pour vraiment plonger dans un monde', refDur: 150 },
  { id: 'any', emoji: '🌙', title: 'Peu importe la durée', sub: 'Tant que le film est excellent', refDur: 115 }
];

const VIBE_OPTIONS = [
  { id: 'recent', emoji: '✨', title: 'Récent & moderne', sub: 'Rythme actuel, image léchée (2013–2026)' },
  { id: 'classic', emoji: '🎞️', title: 'Pépite culte', sub: 'Classiques indémodables à voir ou revoir' },
  { id: 'animation', emoji: '🎨', title: 'Animation & magie', sub: 'Ghibli, Pixar, chefs-d\'œuvre visuels' },
  { id: 'surprise', emoji: '🎲', title: 'Surprends-nous !', sub: 'Tout mélanger dans le catalogue infini' }
];

/**
 * Pure weighted scoring algorithm returning top 3 matched movies with percentage affinity.
 */
export function scoreMoviesForMood(movies, answers) {
  const { mood = 'plaid', time = 'any', vibe = 'surprise' } = answers || {};
  const list = Array.isArray(movies) ? movies : [];

  const scored = list.map((movie) => {
    let score = 40;

    const mMoods = Array.isArray(movie.moods) ? movie.moods : [];
    if (mMoods[0] === mood) score += 38;
    else if (mMoods.includes(mood)) score += 26;

    const dur = movie.duration || 110;
    if (time === 'short') {
      if (dur <= 105) score += 16;
      else if (dur <= 115) score += 7;
      else score -= 12;
    } else if (time === 'medium') {
      if (dur >= 100 && dur <= 135) score += 14;
      else score += 4;
    } else if (time === 'epic') {
      if (dur >= 130) score += 16;
      else if (dur >= 115) score += 6;
      else score -= 8;
    } else {
      score += 10;
    }

    if (vibe === 'surprise') {
      score += 8;
    } else if (movie.vibe === vibe) {
      score += 15;
    } else if (vibe === 'recent' && movie.year >= 2013) {
      score += 10;
    } else if (vibe === 'classic' && movie.year < 2013) {
      score += 10;
    } else {
      score -= 4;
    }

    score += Math.round(((movie.rating || 7.2) - 6.5) * 4);
    const pct = Math.min(99, Math.max(68, Math.round(score)));
    return { movie, score, pct };
  });

  scored.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));
  return scored.slice(0, 3);
}

export function renderMoodView(container, ctx) {
  const { state, filteredMovies, store, celebrateMovie, resetFilters } = ctx;
  const herName = state.couple.herName;

  const session = {
    step: 0,
    answers: { mood: null, time: null, vibe: null },
    podium: [],
    destinyWinnerId: null,
    orbiting: false,
    useInfinite: true,
    loadingMore: false,
    seenIds: new Set()
  };

  let orbitTimer = null;

  function getActivePool() {
    if (!session.useInfinite) {
      return filteredMovies.length >= 3 ? filteredMovies : store.getAllKnownMovies();
    }
    const combined = getFilteredMovies(getAllInfiniteMovies(), store.getState(), new Date(), { allowUnknownPlatforms: true }).movies;
    return combined.length >= 3 ? combined : store.getAllKnownMovies();
  }

  function computePodium() {
    const basePool = getActivePool();
    const unseen = basePool.filter((m) => !session.seenIds.has(m.id));
    const pool = unseen.length >= 6 ? unseen : basePool;

    if (pool.length >= 6) {
      const topRanked = pool
        .map((m) => ({ m, r: scoreMoviesForMood([m], session.answers)[0] }))
        .sort((a, b) => (b.r.score + Math.random() * 8) - (a.r.score + Math.random() * 8))
        .slice(0, 3)
        .map((x) => x.r);
      topRanked.sort((a, b) => b.pct - a.pct);
      session.podium = topRanked;
    } else {
      session.podium = scoreMoviesForMood(pool, session.answers);
    }
    session.podium.forEach((p) => session.seenIds.add(p.movie.id));
    session.destinyWinnerId = null;
  }

  async function rerollInfinite() {
    if (session.useInfinite) {
      session.loadingMore = true;
      render();
      await loadFreshInfinitePool(session.answers.mood);
      session.loadingMore = false;
    }
    computePodium();
    render();
  }

  function render() {
    const tightWarning = !session.useInfinite && filteredMovies.length < 3 ? `
      <div class="inline-banner">
        <span>Tes filtres actifs sont très serrés (${filteredMovies.length} film${filteredMovies.length > 1 ? 's' : ''}).</span>
        <button type="button" class="btn btn-ghost btn-sm" id="mood-reset-filters">Réinitialiser les filtres</button>
      </div>
    ` : '';

    if (session.step < 3) {
      const stepTitles = [
        {
          eyebrow: 'Étape 1 / 3 · L\'ambiance',
          title: `Quelle est l'énergie ${herName === 'Elle' ? 'de ce soir' : `de ${herName} ce soir`} ?`,
          sub: 'Choisissez au feeling — on pioche dans tout le catalogue mondial.'
        },
        {
          eyebrow: 'Étape 2 / 3 · Le timing',
          title: 'Combien de temps devant vous ?',
          sub: 'On calcule en direct à quelle heure le générique de fin tombera.'
        },
        {
          eyebrow: 'Étape 3 / 3 · La touche finale',
          title: 'Plutôt quelle couleur de cinéma ?',
          sub: 'Dernier clic avant votre podium personnalisé de 3 pépites.'
        }
      ][session.step];

      const moodAuras = {
        plaid: 'var(--aura-amber)',
        rire: 'var(--aura-coral)',
        twist: 'var(--aura-mint)',
        romance: 'var(--aura-rose)',
        voyage: 'radial-gradient(circle at 22% 18%, rgba(120, 191, 255, 0.30), rgba(167, 139, 250, 0.12) 55%, transparent 80%)',
        emotion: 'var(--aura-amber)'
      };
      let gridHtml = '';
      if (session.step === 0) {
        gridHtml = Object.values(MOOD_META).map((m) => `
          <button type="button" class="mood-choice-card ${session.answers.mood === m.id ? 'is-selected' : ''}" style="--choice-aura:${moodAuras[m.id] || 'var(--aura-amber)'}" data-pick-mood="${m.id}">
            <span class="mood-choice-emoji">${m.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(m.label)}</span>
            <span class="mood-choice-sub">${escapeHtml(m.sub)}</span>
          </button>
        `).join('');
      } else if (session.step === 1) {
        gridHtml = TIME_OPTIONS.map((t) => `
          <button type="button" class="mood-choice-card ${session.answers.time === t.id ? 'is-selected' : ''}" data-pick-time="${t.id}">
            <span class="mood-choice-emoji">${t.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(t.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(t.sub)}</span>
            <span class="mood-choice-meta">≈ Fin vers ${computeEndTime(t.refDur).formatted} si lancé maintenant</span>
          </button>
        `).join('');
      } else {
        gridHtml = VIBE_OPTIONS.map((v) => `
          <button type="button" class="mood-choice-card ${session.answers.vibe === v.id ? 'is-selected' : ''}" data-pick-vibe="${v.id}">
            <span class="mood-choice-emoji">${v.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(v.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(v.sub)}</span>
          </button>
        `).join('');
      }

      container.innerHTML = `
        <div class="view-enter mood-stage-3d">
          ${tightWarning}
          <div class="mood-header">
            <div class="step-dots" aria-label="Progression">
              <span class="step-dot ${session.step === 0 ? 'is-active' : 'is-done'}"></span>
              <span class="step-dot ${session.step === 1 ? 'is-active' : session.step > 1 ? 'is-done' : ''}"></span>
              <span class="step-dot ${session.step === 2 ? 'is-active' : ''}"></span>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <button type="button" id="mood-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
                <span class="chip-dot"></span>🌍 Catalogue Infini
              </button>
              ${session.step > 0 ? `<button type="button" id="mood-back-btn" class="btn btn-ghost btn-sm">← Retour</button>` : ''}
            </div>
          </div>

          <div class="mood-step-card">
            <span class="eyebrow">${stepTitles.eyebrow}</span>
            <h1 class="display-title">${escapeHtml(stepTitles.title)}</h1>
            <p class="lead-copy">${escapeHtml(stepTitles.sub)}</p>
            <div class="mood-options-grid">${gridHtml}</div>
          </div>
        </div>
      `;

      bindEvents();
      return;
    }

    const rankLabels = ['#1 Coup de cœur absolu', '#2 L\'alternative idéale', '#3 La pépite surprise'];
    const chosenMood = MOOD_META[session.answers.mood]?.label || 'Sur-mesure';

    container.innerHTML = `
      <div class="view-enter">
        ${tightWarning}
        <div class="mood-header">
          <div>
            <span class="eyebrow">✦ Podium du soir · ${escapeHtml(chosenMood)}</span>
            <h1 class="section-heading" style="margin-top:8px">Vos 3 meilleures options ce soir</h1>
            <p class="lead-copy">Cliquez sur une affiche pour la bande-annonce, ou laissez le Destin 3D trancher entre les trois.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
            <button type="button" id="mood-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
              <span class="chip-dot"></span>🌍 Catalogue Infini
            </button>
            <button type="button" id="mood-destiny-btn" class="btn btn-primary" ${session.orbiting ? 'disabled' : ''}>
              ${session.orbiting ? 'Le destin hésite…' : 'Tranche pour nous (Destin 3D) ✦'}
            </button>
            <button type="button" id="mood-reroll-btn" class="btn btn-secondary" ${session.loadingMore ? 'disabled' : ''}>
              ${session.loadingMore ? 'Chargement…' : '3 autres idées'}
            </button>
            <button type="button" id="mood-restart-btn" class="btn btn-ghost">Refaire le quiz</button>
          </div>
        </div>

        <div id="mood-podium-grid" class="podium-grid ${session.orbiting ? 'is-orbiting' : ''}">
          ${session.podium.map(({ movie, pct }, idx) => {
            const isWin = session.destinyWinnerId === movie.id;
            const isDim = Boolean(session.destinyWinnerId && !isWin);
            const end = computeEndTime(movie.duration).formatted;
            return `
              <article class="podium-card-wrap ${isWin ? 'is-destiny-winner' : ''} ${isDim ? 'is-destiny-dim' : ''}">
                <div class="podium-rank">
                  <span class="podium-rank-label">${isWin ? '👑 Choisi par le Destin' : rankLabels[idx]}</span>
                  <span class="match-score-pill">${pct}% match</span>
                </div>
                ${renderPosterCardHTML(movie, { inJar: store.isInJar(movie.id) })}
                <div class="chip-row">
                  <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Fin à ${end}</span>
                  <span class="meta-pill">${formatDuration(movie.duration)}</span>
                  ${(movie.platforms || []).slice(0, 2).map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
                </div>
                <p class="podium-why"><strong>Pourquoi ce soir :</strong> ${escapeHtml(movie.whyTonight)}</p>
                <div class="podium-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-watch-now="${escapeHtml(movie.id)}">On regarde ça !</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(movie.id)}">Bande-annonce</button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    const resetBtn = container.querySelector('#mood-reset-filters');
    if (resetBtn) resetBtn.addEventListener('click', () => resetFilters());

    const infBtn = container.querySelector('#mood-toggle-infinite');
    if (infBtn) {
      infBtn.addEventListener('click', () => {
        session.useInfinite = !session.useInfinite;
        if (session.step === 3) {
          computePodium();
        }
        render();
      });
    }

    const backBtn = container.querySelector('#mood-back-btn');
    if (backBtn) backBtn.addEventListener('click', () => { session.step = Math.max(0, session.step - 1); render(); });

    container.querySelectorAll('[data-pick-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.mood = btn.dataset.pickMood;
        if (session.useInfinite) {
          loadFreshInfinitePool(session.answers.mood);
        }
        session.step = 1;
        render();
      });
    });

    container.querySelectorAll('[data-pick-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.time = btn.dataset.pickTime;
        session.step = 2;
        render();
      });
    });

    container.querySelectorAll('[data-pick-vibe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.vibe = btn.dataset.pickVibe;
        session.step = 3;
        computePodium();
        render();
      });
    });

    const restartBtn = container.querySelector('#mood-restart-btn');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        session.step = 0;
        session.destinyWinnerId = null;
        render();
      });
    }

    const rerollBtn = container.querySelector('#mood-reroll-btn');
    if (rerollBtn) rerollBtn.addEventListener('click', rerollInfinite);

    const destinyBtn = container.querySelector('#mood-destiny-btn');
    if (destinyBtn) {
      destinyBtn.addEventListener('click', () => {
        if (session.orbiting || session.podium.length === 0) return;
        session.orbiting = true;
        session.destinyWinnerId = null;
        render();
        orbitTimer = setTimeout(() => {
          const chosen = session.podium[Math.floor(Math.random() * session.podium.length)];
          session.orbiting = false;
          session.destinyWinnerId = chosen ? chosen.movie.id : null;
          render();
          if (chosen) celebrateMovie(chosen.movie, 'Le Destin 3D a tranché pour vous !');
        }, 1850);
      });
    }

    container.querySelectorAll('[data-watch-now]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = session.podium.find((p) => p.movie.id === btn.dataset.watchNow);
        if (found) celebrateMovie(found.movie, 'Bon film à tous les deux !');
      });
    });
  }

  render();
  return () => {
    if (orbitTimer) clearTimeout(orbitTimer);
  };
}
