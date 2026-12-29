// ============================================================================
// CinéDuo — Mode "Sur-Mesure" (Cartes Chaleureuses + Affiches Miniatures + Destin 3D)
// ============================================================================

import { MOVIES, MOOD_META, computeEndTime, formatDuration, matchMovieCategory } from '../data/movies.js?v=11';
import { getInitialPosterUrl } from '../services/posterService.js?v=11';
import { getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js?v=11';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=11';
import { buildTasteProfile, scoreMovieAffinity } from '../services/recommendationEngine.js?v=11';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=11';

export const TONE_OPTIONS = [
  {
    id: 'fun',
    emoji: '🍿',
    title: 'Fun, fluide & cerveau posé',
    sub: 'Divertissant tout de suite, rythmé et facile à suivre',
    accent: '#f5b971',
    border: 'rgba(245, 185, 113, 0.26)',
    iconBg: 'rgba(245, 185, 113, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(245, 185, 113, 0.22), transparent 72%)'
  },
  {
    id: 'malin',
    emoji: '🧠',
    title: 'Malin, captivant & scotchant',
    sub: 'Un scénario béton où personne ne regarde son téléphone',
    accent: '#d49a6a',
    border: 'rgba(212, 154, 106, 0.26)',
    iconBg: 'rgba(212, 154, 106, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(212, 154, 106, 0.22), transparent 72%)'
  },
  {
    id: 'doux',
    emoji: '🕯️',
    title: 'Doux, esthétique & enveloppant',
    sub: 'Belle image, bande-son soignée et atmosphère cosy',
    accent: '#f47294',
    border: 'rgba(244, 114, 148, 0.26)',
    iconBg: 'rgba(244, 114, 148, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(244, 114, 148, 0.22), transparent 72%)'
  },
  {
    id: 'intense',
    emoji: '🔥',
    title: 'Intense & claque cinéma',
    sub: 'Fort et marquant, on en reparle encore après le générique',
    accent: '#f07855',
    border: 'rgba(240, 120, 85, 0.26)',
    iconBg: 'rgba(240, 120, 85, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(240, 120, 85, 0.22), transparent 72%)'
  }
];

export const FORMAT_OPTIONS = [
  {
    id: 'short-modern',
    emoji: '⚡',
    title: 'Court & récent',
    sub: 'Moins d\'1h48 · sorties modernes (2017–2026)',
    refDur: 98,
    accent: '#34d399',
    border: 'rgba(52, 211, 153, 0.24)',
    iconBg: 'rgba(52, 211, 153, 0.15)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(52, 211, 153, 0.18), transparent 72%)'
  },
  {
    id: 'modern',
    emoji: '🎬',
    title: 'Grand film moderne',
    sub: 'Les meilleures pépites récentes (2016–2026, toutes durées)',
    refDur: 124,
    accent: '#f3b37a',
    border: 'rgba(243, 179, 122, 0.26)',
    iconBg: 'rgba(243, 179, 122, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(243, 179, 122, 0.22), transparent 72%)'
  },
  {
    id: 'classic',
    emoji: '🏆',
    title: 'Classique immanquable',
    sub: 'Valeurs sûres cultes d\'avant 2016 à voir ou revoir',
    refDur: 118,
    accent: '#e6b89c',
    border: 'rgba(230, 184, 156, 0.26)',
    iconBg: 'rgba(230, 184, 156, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(230, 184, 156, 0.22), transparent 72%)'
  },
  {
    id: 'short-any',
    emoji: '⏱️',
    title: 'Format court avant tout',
    sub: 'Moins d\'1h45 peu importe l\'année, pour ne pas finir tard',
    refDur: 96,
    accent: '#e89b6c',
    border: 'rgba(232, 155, 108, 0.26)',
    iconBg: 'rgba(232, 155, 108, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(232, 155, 108, 0.22), transparent 72%)'
  },
  {
    id: 'best',
    emoji: '✨',
    title: 'Les 3 meilleurs sans limite',
    sub: 'Aucune limite de date ou de durée, 100 % affinité',
    refDur: 115,
    accent: '#f47294',
    border: 'rgba(244, 114, 148, 0.26)',
    iconBg: 'rgba(244, 114, 148, 0.16)',
    aura: 'radial-gradient(circle at 12% 0%, rgba(244, 114, 148, 0.22), transparent 72%)'
  }
];

function getCategoryPreviewMovies(catId) {
  const primaries = MOVIES.filter((m) => matchMovieCategory(m, catId) === 2);
  if (primaries.length >= 2) return primaries.slice(0, 2);
  return MOVIES.filter((m) => matchMovieCategory(m, catId) >= 1).slice(0, 2);
}

/**
 * Strict category-first weighted scoring algorithm.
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

  function computePodium(shouldLog = true) {
    const basePool = getActivePool();
    const unseen = basePool.filter((m) => !session.seenIds.has(m.id));
    const pool = unseen.length >= 5 ? unseen : basePool;
    const curState = store.getState();
    const randomness = typeof curState.filters.randomness === 'number' ? curState.filters.randomness : DEFAULT_RANDOMNESS;
    const r = randomness / 100;
    const profile = buildTasteProfile(curState, getAllInfiniteMovies());

    if (pool.length >= 3) {
      const ranked = pool
        .map((m) => {
          const base = scoreMoviesForMood([m], session.answers)[0];
          const aff = scoreMovieAffinity(m, profile);
          const carnetBonus = (1 - r) * (aff.affinity * 24);
          const jitter = r * (Math.random() * 26);
          const totalScore = base.score + carnetBonus + jitter;
          const pct = Math.min(99, Math.max(68, Math.round(base.pct + (1 - r) * (aff.affinity * 8))));
          return { ...base, score: totalScore, pct, reason: randomness <= 80 ? aff.reason : null };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      ranked.sort((a, b) => b.pct - a.pct);
      session.podium = ranked;
    } else {
      session.podium = scoreMoviesForMood(pool, session.answers);
    }
    session.podium.forEach((p) => session.seenIds.add(p.movie.id));
    session.destinyWinnerId = null;

    if (shouldLog && session.podium.length > 0) {
      const chosenMood = MOOD_META[session.answers.mood];
      const chosenTone = TONE_OPTIONS.find((t) => t.id === session.answers.tone);
      store.incrementStat('moodPicks');
      store.logActivity({
        type: 'mood',
        title: `Sélection Sur-Mesure · ${chosenMood ? chosenMood.label : 'Cinéma'}`,
        detail: `${chosenTone ? chosenTone.title.split('&')[0].trim() : ''} → #1 ${session.podium[0].movie.title}`,
        movie: session.podium[0].movie
      });
    }
  }

  async function rerollInfinite() {
    if (session.useInfinite) {
      session.loadingMore = true;
      render();
      await loadFreshInfinitePool(session.answers.mood);
      session.loadingMore = false;
    }
    computePodium(false);
    render();
  }

  function render() {
    if (session.step < 3) {
      const selectedMoodObj = session.answers.mood ? MOOD_META[session.answers.mood] : null;
      const stepTitles = [
        {
          eyebrow: 'Sur-Mesure · Étape 1 / 3',
          title: `Quelle ambiance fait envie ${herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`} ?`,
          sub: 'Choisissez l\'univers de votre séance — chaque film est soigneusement classé.'
        },
        {
          eyebrow: `Sur-Mesure · ${selectedMoodObj ? `${selectedMoodObj.emoji} ${selectedMoodObj.label}` : 'Étape 2 / 3'}`,
          title: 'Quel état d\'esprit sur le canapé ?',
          sub: 'Pour viser juste entre détente fluide et grande claque cinéma.'
        },
        {
          eyebrow: 'Sur-Mesure · Étape 3 / 3',
          title: 'Quel format & quelle époque ?',
          sub: 'Dernier choix avant votre podium sur-mesure.'
        }
      ][session.step];

      let gridHtml = '';
      if (session.step === 0) {
        gridHtml = Object.values(MOOD_META).map((m) => {
          const previews = getCategoryPreviewMovies(m.id);
          const styleAttr = `--choice-aura:${m.aura};--choice-accent:${m.accent};--choice-border:${m.border};--choice-icon-bg:${m.iconBg};--choice-shadow:${m.shadow}`;
          return `
            <button type="button" class="mood-choice-card ${session.answers.mood === m.id ? 'is-selected' : ''}" style="${styleAttr}" data-pick-mood="${m.id}">
              <div class="mood-choice-top">
                <span class="mood-choice-icon" aria-hidden="true">${m.emoji}</span>
                <div class="mood-choice-posters" aria-hidden="true">
                  ${previews.map((pm) => `<img class="mood-choice-poster" src="${escapeHtml(getInitialPosterUrl(pm))}" data-poster-id="${escapeHtml(pm.id)}" alt="" loading="lazy" />`).join('')}
                </div>
              </div>
              <span class="mood-choice-title">${escapeHtml(m.label)}</span>
              <span class="mood-choice-sub">${escapeHtml(m.sub)}</span>
            </button>
          `;
        }).join('');
      } else if (session.step === 1) {
        gridHtml = TONE_OPTIONS.map((t) => {
          const styleAttr = `--choice-aura:${t.aura};--choice-accent:${t.accent};--choice-border:${t.border};--choice-icon-bg:${t.iconBg}`;
          return `
            <button type="button" class="mood-choice-card ${session.answers.tone === t.id ? 'is-selected' : ''}" style="${styleAttr}" data-pick-tone="${t.id}">
              <div class="mood-choice-top">
                <span class="mood-choice-icon" aria-hidden="true">${t.emoji}</span>
              </div>
              <span class="mood-choice-title">${escapeHtml(t.title)}</span>
              <span class="mood-choice-sub">${escapeHtml(t.sub)}</span>
            </button>
          `;
        }).join('');
      } else {
        gridHtml = FORMAT_OPTIONS.map((f) => {
          const styleAttr = `--choice-aura:${f.aura};--choice-accent:${f.accent};--choice-border:${f.border};--choice-icon-bg:${f.iconBg}`;
          return `
            <button type="button" class="mood-choice-card ${session.answers.format === f.id ? 'is-selected' : ''}" style="${styleAttr}" data-pick-format="${f.id}">
              <div class="mood-choice-top">
                <span class="mood-choice-icon" aria-hidden="true">${f.emoji}</span>
              </div>
              <span class="mood-choice-title">${escapeHtml(f.title)}</span>
              <span class="mood-choice-sub">${escapeHtml(f.sub)}</span>
              <span class="mood-choice-meta">Fin estimée vers ${computeEndTime(f.refDur).formatted}</span>
            </button>
          `;
        }).join('');
      }

      container.innerHTML = `
        <div class="view-enter mood-stage-3d">
          <div class="mood-header">
            <div class="step-dots" aria-label="Progression">
              <span class="step-dot ${session.step === 0 ? 'is-active' : 'is-done'}"></span>
              <span class="step-dot ${session.step === 1 ? 'is-active' : session.step > 1 ? 'is-done' : ''}"></span>
              <span class="step-dot ${session.step === 2 ? 'is-active' : ''}"></span>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <button type="button" class="btn btn-ghost btn-sm" data-route="mystery">🕵️ Film Mystère</button>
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
            <span class="eyebrow">${chosenMood ? `${chosenMood.emoji} ${escapeHtml(chosenMood.label)}` : 'Sur-Mesure'}${chosenTone ? ` · ${escapeHtml(chosenTone.title.split('&')[0].trim())}` : ''}</span>
            <h1 class="section-heading" style="margin-top:8px">Vos 3 meilleures options ce soir</h1>
            <p class="lead-copy">Cliquez sur une affiche pour le synopsis et la bande-annonce, ou laissez le Destin trancher.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
            <button type="button" id="mood-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
              <span class="chip-dot"></span>Catalogue Infini
            </button>
            <button type="button" id="mood-destiny-btn" class="btn btn-primary" ${session.orbiting ? 'disabled' : ''}>
              ${session.orbiting ? 'Tirage en cours…' : 'Trancher pour nous ✦'}
            </button>
            <button type="button" id="mood-reroll-btn" class="btn btn-secondary" ${session.loadingMore ? 'disabled' : ''}>
              ${session.loadingMore ? 'Chargement…' : '3 autres idées'}
            </button>
            <button type="button" id="mood-restart-btn" class="btn btn-ghost">Recommencer</button>
          </div>
        </div>

        <div id="mood-podium-grid" class="podium-grid ${session.orbiting ? 'is-orbiting' : ''}">
          ${session.podium.map(({ movie, pct, reason }, idx) => {
            const isWin = session.destinyWinnerId === movie.id;
            const isDim = Boolean(session.destinyWinnerId && !isWin);
            const end = computeEndTime(movie.duration).formatted;
            return `
              <article class="podium-card-wrap ${isWin ? 'is-destiny-winner' : ''} ${isDim ? 'is-destiny-dim' : ''}">
                <div class="podium-rank">
                  <span class="podium-rank-label">${isWin ? '👑 Choisi par le Destin' : rankLabels[idx]}</span>
                  <span class="match-score-pill">${pct}%</span>
                </div>
                ${renderPosterCardHTML(movie, { inJar: store.isInJar(movie.id), affinityHint: reason || '' })}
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
        if (session.step === 3) computePodium(false);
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
        computePodium(true);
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
