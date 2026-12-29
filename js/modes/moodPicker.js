// ============================================================================
// CinéDuo — Mode "Sur-Mesure" (Catégorie stricte · Ton · Format + Destin 3D)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration, matchMovieCategory } from '../data/movies.js?v=7';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js?v=7';
import { getFilteredMovies } from '../services/state.js?v=7';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=7';

export const TONE_OPTIONS = [
  {
    id: 'fun',
    emoji: '01',
    title: 'Fun, fluide & cerveau posé',
    sub: 'Divertissant tout de suite, rythmé et facile à suivre'
  },
  {
    id: 'malin',
    emoji: '02',
    title: 'Malin, captivant & scotchant',
    sub: 'Un scénario béton où personne ne regarde son téléphone'
  },
  {
    id: 'doux',
    emoji: '03',
    title: 'Doux, esthétique & enveloppant',
    sub: 'Belle image, bande-son soignée et vraie atmosphère'
  },
  {
    id: 'intense',
    emoji: '04',
    title: 'Intense & claque cinéma',
    sub: 'Fort et marquant, on en reparle encore après le générique'
  }
];

export const FORMAT_OPTIONS = [
  {
    id: 'short-modern',
    emoji: '1h40',
    title: 'Court & récent',
    sub: 'Moins d\'1h48 · sorties modernes (2017–2026)',
    refDur: 98
  },
  {
    id: 'modern',
    emoji: '2016+',
    title: 'Grand film moderne',
    sub: 'Les meilleures pépites récentes (2016–2026, toutes durées)',
    refDur: 124
  },
  {
    id: 'classic',
    emoji: 'Culte',
    title: 'Classique immanquable',
    sub: 'Valeurs sûres d\'avant 2016 à voir ou revoir',
    refDur: 118
  },
  {
    id: 'short-any',
    emoji: '<1h45',
    title: 'Format court avant tout',
    sub: 'Moins d\'1h45 peu importe l\'année, pour ne pas finir tard',
    refDur: 96
  },
  {
    id: 'best',
    emoji: 'Top 3',
    title: 'Peu importe : les 3 meilleurs',
    sub: 'Aucune limite de date ou de durée, 100 % affinité',
    refDur: 115
  }
];

/**
 * Strict category-first weighted scoring algorithm: NEVER returns out-of-category movies when enough matches exist.
 */
export function scoreMoviesForMood(movies, answers) {
  const { mood = 'feelgood', tone = 'fun', format = 'best' } = answers || {};
  const list = Array.isArray(movies) ? movies : [];

  const inCategory = list.filter((m) => matchMovieCategory(m, mood) >= 1);
  const candidates = inCategory.length >= 3 ? inCategory : list;

  const scored = candidates.map((movie) => {
    let score = 34;
    const genresStr = (Array.isArray(movie.genres) ? movie.genres : []).join(' ').toLowerCase();
    const dur = movie.duration || 110;
    const yr = movie.year || 2015;
    const rating = movie.rating || 7.2;

    const catLevel = matchMovieCategory(movie, mood);
    if (catLevel === 2) score += 42;
    else if (catLevel === 1) score += 28;
    else score -= 35;

    if (tone === 'fun') {
      if (movie.feelGood) score += 12;
      if (genresStr.includes('comédie') || genresStr.includes('action') || genresStr.includes('aventure')) score += 8;
      if (dur <= 122) score += 6;
      if (!movie.feelGood && genresStr.includes('drame')) score -= 10;
    } else if (tone === 'malin') {
      if (genresStr.includes('enquête') || genresStr.includes('mystère') || genresStr.includes('thriller') || genresStr.includes('braquage') || genresStr.includes('science-fiction') || genresStr.includes('boucle')) score += 14;
      if (rating >= 7.8) score += 8;
    } else if (tone === 'doux') {
      if (movie.feelGood) score += 10;
      if (genresStr.includes('poétique') || genresStr.includes('romance') || genresStr.includes('musique') || genresStr.includes('animation') || genresStr.includes('esthétique') || genresStr.includes('cosy')) score += 12;
      if (movie.isHorror) score -= 18;
    } else if (tone === 'intense') {
      if (rating >= 8.0) score += 12;
      if (dur >= 115) score += 6;
      if (genresStr.includes('thriller') || genresStr.includes('drame') || genresStr.includes('épopée') || genresStr.includes('action') || genresStr.includes('horreur') || genresStr.includes('tension')) score += 10;
    }

    if (format === 'short-modern') {
      if (dur <= 108) score += 15;
      else if (dur <= 118) score += 4;
      else score -= 16;
      if (yr >= 2017) score += 14;
      else if (yr >= 2013) score += 4;
      else score -= 10;
    } else if (format === 'modern') {
      if (yr >= 2016) score += 16;
      else if (yr >= 2013) score += 5;
      else score -= 12;
    } else if (format === 'classic') {
      if (yr <= 2015) score += 16;
      else score -= 12;
    } else if (format === 'short-any') {
      if (dur <= 105) score += 18;
      else if (dur <= 114) score += 6;
      else score -= 18;
    } else {
      score += 10;
    }

    score += Math.round((rating - 6.6) * 4);
    const pct = Math.min(99, Math.max(68, Math.round(score)));
    return { movie, score, pct, catLevel };
  });

  scored.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));
  return scored.slice(0, 3);
}

export function renderMoodView(container, ctx) {
  const { state, store, celebrateMovie, initialMood, clearInitialMood } = ctx;
  const herName = state.couple.herName;

  const topCat = Array.isArray(state.filters.categories) && state.filters.categories.length === 1
    ? state.filters.categories[0]
    : null;
  const preMood = (initialMood && MOOD_META[initialMood]) ? initialMood : (topCat && MOOD_META[topCat] ? topCat : null);

  const session = {
    step: preMood ? 1 : 0,
    answers: {
      mood: preMood,
      tone: null,
      format: null
    },
    podium: [],
    destinyWinnerId: null,
    orbiting: false,
    useInfinite: true,
    loadingMore: false,
    seenIds: new Set()
  };

  if (preMood) {
    loadFreshInfinitePool(preMood);
    if (clearInitialMood) clearInitialMood();
  }

  let orbitTimer = null;

  function getActivePool() {
    const rawState = store.getState();
    const effectiveState = session.answers.mood === 'frisson'
      ? { ...rawState, filters: { ...rawState.filters, noHorror: false, feelGoodOnly: false } }
      : rawState;

    const source = session.useInfinite ? getAllInfiniteMovies() : store.getAllKnownMovies();
    const { movies } = getFilteredMovies(source, effectiveState, new Date(), {
      allowUnknownPlatforms: session.useInfinite,
      ignoreCategoryFilter: true
    });
    const strictCat = movies.filter((m) => matchMovieCategory(m, session.answers.mood) >= 1);
    return strictCat.length >= 3 ? strictCat : source.filter((m) => matchMovieCategory(m, session.answers.mood) >= 1);
  }

  function computePodium() {
    const basePool = getActivePool();
    const unseen = basePool.filter((m) => !session.seenIds.has(m.id));
    const pool = unseen.length >= 5 ? unseen : basePool;

    if (pool.length >= 5) {
      const ranked = pool
        .map((m) => scoreMoviesForMood([m], session.answers)[0])
        .sort((a, b) => (b.score + Math.random() * 6) - (a.score + Math.random() * 6))
        .slice(0, 3);
      ranked.sort((a, b) => b.pct - a.pct);
      session.podium = ranked;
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
    if (session.step < 3) {
      const selectedMoodObj = session.answers.mood ? MOOD_META[session.answers.mood] : null;
      const stepTitles = [
        {
          eyebrow: 'Sur-Mesure · Étape 1 / 3',
          title: `Quelle catégorie fait envie ${herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`} ?`,
          sub: '10 catégories cinéma nettes et vérifiées.'
        },
        {
          eyebrow: `Sur-Mesure · ${selectedMoodObj ? selectedMoodObj.label : 'Étape 2 / 3'}`,
          title: 'Quel état d\'esprit sur le canapé ?',
          sub: 'Pour viser juste entre détente fluide et grande claque cinéma.'
        },
        {
          eyebrow: 'Sur-Mesure · Étape 3 / 3',
          title: 'Quel format & quelle époque ?',
          sub: 'Dernier choix avant votre podium personnalisé.'
        }
      ][session.step];

      let gridHtml = '';
      if (session.step === 0) {
        gridHtml = Object.values(MOOD_META).map((m, idx) => `
          <button type="button" class="mood-choice-card ${session.answers.mood === m.id ? 'is-selected' : ''}" data-pick-mood="${m.id}">
            <span class="mood-choice-emoji" style="font-size:0.76rem;font-weight:700;color:var(--text-secondary)">${String(idx + 1).padStart(2, '0')}</span>
            <span class="mood-choice-title">${escapeHtml(m.label)}</span>
            <span class="mood-choice-sub">${escapeHtml(m.sub)}</span>
          </button>
        `).join('');
      } else if (session.step === 1) {
        gridHtml = TONE_OPTIONS.map((t) => `
          <button type="button" class="mood-choice-card ${session.answers.tone === t.id ? 'is-selected' : ''}" data-pick-tone="${t.id}">
            <span class="mood-choice-emoji" style="font-size:0.76rem;font-weight:700;color:var(--text-secondary)">${escapeHtml(t.emoji)}</span>
            <span class="mood-choice-title">${escapeHtml(t.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(t.sub)}</span>
          </button>
        `).join('');
      } else {
        gridHtml = FORMAT_OPTIONS.map((f) => `
          <button type="button" class="mood-choice-card ${session.answers.format === f.id ? 'is-selected' : ''}" data-pick-format="${f.id}">
            <span class="mood-choice-emoji" style="font-size:0.72rem;font-weight:700;color:var(--text-secondary);width:auto;padding:0 10px">${escapeHtml(f.emoji)}</span>
            <span class="mood-choice-title">${escapeHtml(f.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(f.sub)}</span>
            <span class="mood-choice-meta">Fin estimée vers ${computeEndTime(f.refDur).formatted}</span>
          </button>
        `).join('');
      }

      container.innerHTML = `
        <div class="view-enter mood-stage-3d">
          <div class="mood-header">
            <div class="step-dots" aria-label="Progression">
              <span class="step-dot ${session.step === 0 ? 'is-active' : 'is-done'}"></span>
              <span class="step-dot ${session.step === 1 ? 'is-active' : session.step > 1 ? 'is-done' : ''}"></span>
              <span class="step-dot ${session.step === 2 ? 'is-active' : ''}"></span>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <button type="button" id="mood-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
                <span class="chip-dot"></span>Catalogue Infini
              </button>
              ${session.step > 0 ? `<button type="button" id="mood-back-btn" class="btn btn-ghost btn-sm">← Retour</button>` : ''}
            </div>
          </div>

          <div class="mood-step-card">
            <span class="eyebrow">${escapeHtml(stepTitles.eyebrow)}</span>
            <h1 class="display-title">${escapeHtml(stepTitles.title)}</h1>
            <p class="lead-copy">${escapeHtml(stepTitles.sub)}</p>
            <div class="mood-options-grid">${gridHtml}</div>
          </div>
        </div>
      `;

      bindEvents();
      return;
    }

    const rankLabels = ['#1 Coup de cœur', '#2 Alternative idéale', '#3 Pépite surprise'];
    const chosenMood = MOOD_META[session.answers.mood];
    const chosenTone = TONE_OPTIONS.find((t) => t.id === session.answers.tone);

    container.innerHTML = `
      <div class="view-enter">
        <div class="mood-header">
          <div>
            <span class="eyebrow">${chosenMood ? escapeHtml(chosenMood.label) : 'Sur-Mesure'}${chosenTone ? ` · ${escapeHtml(chosenTone.title.split('&')[0].trim())}` : ''}</span>
            <h1 class="section-heading" style="margin-top:8px">Vos 3 meilleures options ce soir</h1>
            <p class="lead-copy">Cliquez sur une affiche pour le synopsis et la bande-annonce, ou laissez le Destin trancher.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
            <button type="button" id="mood-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
              <span class="chip-dot"></span>Catalogue Infini
            </button>
            <button type="button" id="mood-destiny-btn" class="btn btn-primary" ${session.orbiting ? 'disabled' : ''}>
              ${session.orbiting ? 'Tirage en cours…' : 'Trancher pour nous'}
            </button>
            <button type="button" id="mood-reroll-btn" class="btn btn-secondary" ${session.loadingMore ? 'disabled' : ''}>
              ${session.loadingMore ? 'Chargement…' : '3 autres idées'}
            </button>
            <button type="button" id="mood-restart-btn" class="btn btn-ghost">Recommencer</button>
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
                  <span class="podium-rank-label">${isWin ? 'Choisi par le Destin' : rankLabels[idx]}</span>
                  <span class="match-score-pill">${pct}%</span>
                </div>
                ${renderPosterCardHTML(movie, { inJar: store.isInJar(movie.id) })}
                <div class="chip-row">
                  <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Fin à ${end}</span>
                  <span class="meta-pill">${formatDuration(movie.duration)}</span>
                  ${(movie.platforms || []).slice(0, 2).map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
                </div>
                <p class="podium-why"><strong>Pourquoi ce soir :</strong> ${escapeHtml(movie.whyTonight)}</p>
                <div class="podium-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-watch-now="${escapeHtml(movie.id)}">Regarder</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(movie.id)}">Synopsis &amp; Trailer</button>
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
    const infBtn = container.querySelector('#mood-toggle-infinite');
    if (infBtn) {
      infBtn.addEventListener('click', () => {
        session.useInfinite = !session.useInfinite;
        if (session.step === 3) computePodium();
        render();
      });
    }

    const backBtn = container.querySelector('#mood-back-btn');
    if (backBtn) backBtn.addEventListener('click', () => { session.step = Math.max(0, session.step - 1); render(); });

    container.querySelectorAll('[data-pick-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.mood = btn.dataset.pickMood;
        if (session.useInfinite) loadFreshInfinitePool(session.answers.mood);
        session.step = 1;
        render();
      });
    });

    container.querySelectorAll('[data-pick-tone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.tone = btn.dataset.pickTone;
        session.step = 2;
        render();
      });
    });

    container.querySelectorAll('[data-pick-format]').forEach((btn) => {
      btn.addEventListener('click', () => {
        session.answers.format = btn.dataset.pickFormat;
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
          if (chosen) celebrateMovie(chosen.movie, 'Le Destin a tranché pour vous.');
        }, 1850);
      });
    }

    container.querySelectorAll('[data-watch-now]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = session.podium.find((p) => p.movie.id === btn.dataset.watchNow);
        if (found) celebrateMovie(found.movie, 'Bonne séance à tous les deux.');
      });
    });
  }

  render();
  return () => {
    if (orbitTimer) clearTimeout(orbitTimer);
  };
}
