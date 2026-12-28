// ============================================================================
// CinéDuo — Mode 1 : Mood 3 Clics (10 Envies · 4 Tons · 5 Formats) + Destin 3D
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration, matchMovieCategory } from '../data/movies.js';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js';
import { getFilteredMovies } from '../services/state.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

export const TONE_OPTIONS = [
  {
    id: 'fun',
    emoji: '🍿',
    title: 'Fun, fluide & cerveau posé',
    sub: 'Divertissant tout de suite, rythmé et facile à suivre',
    aura: 'radial-gradient(circle at 20% 18%, rgba(56, 189, 248, 0.30), rgba(46, 230, 197, 0.12) 56%, transparent 80%)'
  },
  {
    id: 'malin',
    emoji: '🧠',
    title: 'Malin, captivant & scotchant',
    sub: 'Un scénario béton où personne ne regarde son téléphone',
    aura: 'radial-gradient(circle at 20% 18%, rgba(124, 92, 255, 0.34), rgba(56, 189, 248, 0.14) 56%, transparent 80%)'
  },
  {
    id: 'doux',
    emoji: '💫',
    title: 'Doux, esthétique & enveloppant',
    sub: 'Belle image, bande-son canon et vraie atmosphère',
    aura: 'radial-gradient(circle at 20% 18%, rgba(255, 77, 141, 0.32), rgba(168, 85, 247, 0.14) 56%, transparent 80%)'
  },
  {
    id: 'intense',
    emoji: '🔥',
    title: 'Intense & claque cinéma',
    sub: 'Fort, marquant, on en reparle encore après le générique',
    aura: 'radial-gradient(circle at 20% 18%, rgba(244, 63, 94, 0.32), rgba(124, 92, 255, 0.16) 56%, transparent 80%)'
  }
];

export const FORMAT_OPTIONS = [
  {
    id: 'short-modern',
    emoji: '⚡',
    title: 'Court & récent',
    sub: 'Moins d\'1h48 · sorties modernes (2017–2026)',
    refDur: 98,
    aura: 'radial-gradient(circle at 20% 18%, rgba(46, 230, 197, 0.30), rgba(56, 189, 248, 0.12) 56%, transparent 80%)'
  },
  {
    id: 'modern',
    emoji: '🎬',
    title: 'Grand film moderne',
    sub: 'Les meilleures pépites récentes (2016–2026, toutes durées)',
    refDur: 124,
    aura: 'radial-gradient(circle at 20% 18%, rgba(124, 92, 255, 0.34), rgba(255, 77, 141, 0.12) 56%, transparent 80%)'
  },
  {
    id: 'classic',
    emoji: '🏆',
    title: 'Classique culte immanquable',
    sub: 'Valeurs sûres légendaires d\'avant 2016 à voir ou revoir',
    refDur: 118,
    aura: 'radial-gradient(circle at 20% 18%, rgba(168, 85, 247, 0.32), rgba(56, 189, 248, 0.12) 56%, transparent 80%)'
  },
  {
    id: 'short-any',
    emoji: '⏱️',
    title: 'Format court avant tout',
    sub: 'Moins d\'1h45 peu importe l\'année, pour ne pas finir tard',
    refDur: 96,
    aura: 'radial-gradient(circle at 20% 18%, rgba(56, 189, 248, 0.32), rgba(124, 92, 255, 0.12) 56%, transparent 80%)'
  },
  {
    id: 'best',
    emoji: '🎲',
    title: 'Peu importe : les 3 meilleurs !',
    sub: 'Aucune limite de date ou de durée, 100 % affinité',
    refDur: 115,
    aura: 'radial-gradient(circle at 20% 18%, rgba(255, 77, 141, 0.32), rgba(124, 92, 255, 0.14) 56%, transparent 80%)'
  }
];

/**
 * Pure weighted scoring algorithm across the 10 refined Mood categories, 4 sofa tones, and 5 formats.
 */
export function scoreMoviesForMood(movies, answers) {
  const { mood = 'doudou', tone = 'fun', format = 'best' } = answers || {};
  const list = Array.isArray(movies) ? movies : [];

  const scored = list.map((movie) => {
    let score = 30;
    const genresStr = (Array.isArray(movie.genres) ? movie.genres : []).join(' ').toLowerCase();
    const dur = movie.duration || 110;
    const yr = movie.year || 2015;
    const rating = movie.rating || 7.2;

    // 1. Category Match (strongest discriminator)
    const catLevel = matchMovieCategory(movie, mood);
    if (catLevel === 2) score += 44;
    else if (catLevel === 1) score += 26;
    else score -= 22;

    // 2. Sofa Tone Match (Clic 2)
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

    // 3. Format & Era Match (Clic 3)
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

    // 4. Quality boost
    score += Math.round((rating - 6.6) * 4);

    const pct = Math.min(99, Math.max(66, Math.round(score)));
    return { movie, score, pct, catLevel };
  });

  scored.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));
  return scored.slice(0, 3);
}

export function renderMoodView(container, ctx) {
  const { state, filteredMovies, store, celebrateMovie, resetFilters, initialMood, clearInitialMood } = ctx;
  const herName = state.couple.herName;

  const hasInitial = Boolean(initialMood && MOOD_META[initialMood]);

  const session = {
    step: hasInitial ? 1 : 0, // 0: mood (10), 1: tone (4), 2: format (5), 3: podium
    answers: {
      mood: hasInitial ? initialMood : null,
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

  if (hasInitial) {
    loadFreshInfinitePool(initialMood);
    if (clearInitialMood) clearInitialMood();
  }

  let orbitTimer = null;

  function getActivePool() {
    const rawState = store.getState();
    // If user explicitly asked for "Frisson & Tension", allow horror/dark thrillers!
    const effectiveState = session.answers.mood === 'frisson'
      ? { ...rawState, filters: { ...rawState.filters, noHorror: false, feelGoodOnly: false } }
      : rawState;

    const source = session.useInfinite ? getAllInfiniteMovies() : store.getAllKnownMovies();
    const { movies } = getFilteredMovies(source, effectiveState, new Date(), { allowUnknownPlatforms: session.useInfinite });
    return movies.length >= 3 ? movies : source;
  }

  function computePodium() {
    const basePool = getActivePool();
    const unseen = basePool.filter((m) => !session.seenIds.has(m.id));
    const pool = unseen.length >= 8 ? unseen : basePool;

    if (pool.length >= 6) {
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
    const tightWarning = !session.useInfinite && filteredMovies.length < 3 ? `
      <div class="inline-banner">
        <span>Tes filtres actifs sont très serrés (${filteredMovies.length} film${filteredMovies.length > 1 ? 's' : ''}).</span>
        <button type="button" class="btn btn-ghost btn-sm" id="mood-reset-filters">Réinitialiser les filtres</button>
      </div>
    ` : '';

    if (session.step < 3) {
      const selectedMoodObj = session.answers.mood ? MOOD_META[session.answers.mood] : null;
      const stepTitles = [
        {
          eyebrow: 'Clic 1 / 3 · L\'envie précise',
          title: `Qu'est-ce qui ferait plaisir ${herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`} ?`,
          sub: '10 catégories claires et sans fourre-tout — choisissez ce qui vous appelle vraiment.'
        },
        {
          eyebrow: `Clic 2 / 3 · ${selectedMoodObj ? `${selectedMoodObj.emoji} ${selectedMoodObj.label}` : 'Le ton'}`,
          title: 'Quel état d\'esprit sur le canapé ?',
          sub: 'Pour viser juste entre un film léger qui coule tout seul et une vraie claque cinéma.'
        },
        {
          eyebrow: 'Clic 3 / 3 · Format & époque',
          title: 'Plutôt quel format pour finir la soirée ?',
          sub: 'Dernier clic avant votre podium 3D sur-mesure.'
        }
      ][session.step];

      let gridHtml = '';
      if (session.step === 0) {
        gridHtml = Object.values(MOOD_META).map((m) => `
          <button type="button" class="mood-choice-card ${session.answers.mood === m.id ? 'is-selected' : ''}" style="--choice-aura:${m.aura}" data-pick-mood="${m.id}">
            <span class="mood-choice-emoji">${m.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(m.label)}</span>
            <span class="mood-choice-sub">${escapeHtml(m.sub)}</span>
          </button>
        `).join('');
      } else if (session.step === 1) {
        gridHtml = TONE_OPTIONS.map((t) => `
          <button type="button" class="mood-choice-card ${session.answers.tone === t.id ? 'is-selected' : ''}" style="--choice-aura:${t.aura}" data-pick-tone="${t.id}">
            <span class="mood-choice-emoji">${t.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(t.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(t.sub)}</span>
          </button>
        `).join('');
      } else {
        gridHtml = FORMAT_OPTIONS.map((f) => `
          <button type="button" class="mood-choice-card ${session.answers.format === f.id ? 'is-selected' : ''}" style="--choice-aura:${f.aura}" data-pick-format="${f.id}">
            <span class="mood-choice-emoji">${f.emoji}</span>
            <span class="mood-choice-title">${escapeHtml(f.title)}</span>
            <span class="mood-choice-sub">${escapeHtml(f.sub)}</span>
            <span class="mood-choice-meta">≈ Fin vers ${computeEndTime(f.refDur).formatted} si lancé maintenant</span>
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

    const rankLabels = ['#1 Coup de cœur absolu', '#2 L\'alternative idéale', '#3 La pépite surprise'];
    const chosenMood = MOOD_META[session.answers.mood];
    const chosenTone = TONE_OPTIONS.find((t) => t.id === session.answers.tone);

    container.innerHTML = `
      <div class="view-enter">
        ${tightWarning}
        <div class="mood-header">
          <div>
            <span class="eyebrow">${chosenMood ? `${chosenMood.emoji} ${escapeHtml(chosenMood.label)}` : '✦ Sur-mesure'}${chosenTone ? ` · ${escapeHtml(chosenTone.title.split('&')[0].trim())}` : ''}</span>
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
            <button type="button" id="mood-restart-btn" class="btn btn-ghost">Refaire les 3 clics</button>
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
