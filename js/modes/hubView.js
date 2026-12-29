// ============================================================================
// CinéDuo — Vue Accueil Cinéma (Sélection Carnet Ciné + Jauge Aléatoire + Bento)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getBackdropUrl, getInitialPosterUrl } from '../services/posterService.js?v=12';
import { getAllInfiniteMovies } from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import {
  buildTasteProfile,
  rankWithRandomness,
  pickOneWithRandomness
} from '../services/recommendationEngine.js?v=12';
import { evaluateAchievements } from '../services/achievementsService.js?v=12';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=12';

const SPOTLIGHT_IDS = [
  'la-la-land',
  'about-time',
  'your-name',
  'grand-budapest-hotel',
  'interstellar'
];

function pickSpotlightMovies(pool) {
  const picked = [];
  for (const id of SPOTLIGHT_IDS) {
    const found = pool.find((m) => m.id === id);
    if (found) picked.push(found);
  }
  for (const m of pool) {
    if (picked.length >= 5) break;
    if (!picked.some((p) => p.id === m.id)) picked.push(m);
  }
  return picked;
}

export function renderHubView(container, ctx) {
  const { state, filteredMovies, store, openMovieModal, openSettingsModal, celebrateMovie, openFilters, openDiary } = ctx;
  const { herName, hisName } = state.couple;
  const allCurated = store.getAllKnownMovies();
  const allInfinite = getAllInfiniteMovies();
  const pool = filteredMovies.length >= 8 ? filteredMovies : allCurated;
  const spotlights = pickSpotlightMovies(allCurated);
  const achSummary = evaluateAchievements(state, allInfinite);

  let spotIndex = 0;
  let spotTimer = null;

  const greetingTarget = herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`;
  const jarCount = state.jars.length;
  const watchedCount = state.watched.length;
  const randomness = typeof state.filters.randomness === 'number' ? state.filters.randomness : DEFAULT_RANDOMNESS;

  const duelA = allCurated.find((m) => m.id === 'knives-out') || pool[0];
  const duelB = allCurated.find((m) => m.id === 'inception') || pool[1];
  const zapMain = allCurated.find((m) => m.id === 'la-la-land') || pool[0];
  const zapSideL = allCurated.find((m) => m.id === 'interstellar') || pool[1];
  const zapSideR = allCurated.find((m) => m.id === 'your-name') || pool[2];
  const swipeA = allCurated.find((m) => m.id === 'amelie-poulain') || pool[2];
  const swipeB = allCurated.find((m) => m.id === 'notting-hill') || pool[3];
  const swipeC = allCurated.find((m) => m.id === 'palm-springs') || pool[4];
  const jarSample = store.getJarMovies('all').slice(0, 3);
  const jarCovers = jarSample.length >= 3 ? jarSample : pool.slice(5, 8);

  const seed = new Date().getDate() * 31 + new Date().getHours() + randomness * 7;
  const profile = buildTasteProfile(state, allInfinite);

  // Personalized "Sélection pour Cassandre & Nicolas" directly driven by Carnet Ciné + Randomness Gauge!
  const filteredUniversal = getFilteredMovies(allInfinite, state, new Date(), { allowUnknownPlatforms: true }).movies;
  const selectionSource = filteredUniversal.length >= 12 ? filteredUniversal : pool;
  const coupleRanked = rankWithRandomness(selectionSource, state, {
    profile,
    allKnownMovies: allInfinite,
    seed
  }).slice(0, 14);

  let coupleSubtitle;
  if (profile.hasWatched && randomness <= 85) {
    const anchors = profile.anchorTitles.length > 0
      ? profile.anchorTitles.join(', ')
      : (profile.topCategoryLabels.join(', ') || 'vos films vus');
    coupleSubtitle = `En lien avec votre Carnet Ciné (${anchors}) · Aléatoire ${randomness}%`;
  } else if (profile.hasWatched && randomness > 85) {
    coupleSubtitle = `Mode découverte libre (Aléatoire ${randomness}%) — baissez la jauge pour cibler votre Carnet Ciné.`;
  } else if (state.jars.length > 0) {
    coupleSubtitle = `Basé sur votre Bocal · Marquez vos films déjà vus dans le Carnet Ciné pour affiner (Aléatoire ${randomness}%).`;
  } else {
    coupleSubtitle = `Cochez quelques films déjà vus dans votre Carnet Ciné pour personnaliser cette sélection · Aléatoire ${randomness}%.`;
  }

  const shortPool = selectionSource.filter((m) => (m.duration || 110) <= 106);
  const shortRanked = rankWithRandomness(shortPool, state, {
    profile,
    allKnownMovies: allInfinite,
    seed: seed + 13
  }).slice(0, 12);

  function getWorldTrendingRanked() {
    const infiniteOnly = getFilteredMovies(
      getAllInfiniteMovies().filter((m) => m.isInfinite),
      state,
      new Date(),
      { allowUnknownPlatforms: true }
    ).movies;
    const base = infiniteOnly.length >= 6 ? infiniteOnly : [...allCurated].sort((a, b) => b.year - a.year);
    return rankWithRandomness(base, state, {
      profile,
      allKnownMovies: getAllInfiniteMovies(),
      seed: seed + 29
    }).slice(0, 14);
  }

  function renderRail(id, title, subtitle, rankedItems, extraCta = '', showAffinity = false) {
    return `
      <section class="cinema-rail-section" aria-label="${escapeHtml(title)}">
        <div class="cinema-rail__head">
          <div>
            <h2 class="section-heading" style="font-size:clamp(1.22rem,2.2vw,1.6rem)">${title}</h2>
            <p class="lead-copy" style="font-size:0.86rem">${escapeHtml(subtitle)}</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${extraCta}
            <div class="rail-nav-btns">
              <button type="button" class="rail-arrow-btn" data-rail-scroll="${id}" data-dir="-1" aria-label="Défiler à gauche">‹</button>
              <button type="button" class="rail-arrow-btn" data-rail-scroll="${id}" data-dir="1" aria-label="Défiler à droite">›</button>
            </div>
          </div>
        </div>
        <div id="${id}" class="cinema-rail__track">
          ${rankedItems.map((item) => {
            const m = item.movie || item;
            const hint = showAffinity ? (item.reason || '') : '';
            return renderPosterCardHTML(m, { inJar: store.isInJar(m.id), affinityHint: hint });
          }).join('')}
        </div>
      </section>
    `;
  }

  function updateSpotlightDom() {
    const movie = spotlights[spotIndex] || spotlights[0];
    if (!movie) return;
    const backdrop = getBackdropUrl(movie) || getInitialPosterUrl(movie);
    const end = computeEndTime(movie.duration).formatted;

    const bgImg = container.querySelector('#hero-backdrop-img');
    const ambiImg = container.querySelector('#hero-ambilight-img');
    if (bgImg && bgImg.src !== backdrop) {
      bgImg.style.opacity = '0.25';
      bgImg.style.display = 'block';
      bgImg.src = backdrop;
      bgImg.onload = () => { bgImg.style.opacity = '1'; };
    }
    if (ambiImg && ambiImg.src !== backdrop) {
      ambiImg.style.display = 'block';
      ambiImg.src = backdrop;
    }

    const titleEl = container.querySelector('#hero-spot-title');
    const subEl = container.querySelector('#hero-spot-sub');
    const detailBtn = container.querySelector('#hero-spot-detail');
    const watchBtn = container.querySelector('#hero-spot-watch');
    const floatSlot = container.querySelector('#hero-float-poster-slot');

    if (titleEl) titleEl.textContent = movie.title;
    if (subEl) subEl.textContent = `★ ${Number(movie.rating).toFixed(1)} · ${movie.year} · ${formatDuration(movie.duration)} · Fin à ${end}`;
    if (detailBtn) detailBtn.dataset.openMovie = movie.id;
    if (watchBtn) watchBtn.dataset.spotWatch = movie.id;
    if (floatSlot) {
      floatSlot.innerHTML = renderPosterCardHTML(movie, { showJarBtn: false, compact: true });
    }

    container.querySelectorAll('.hero-thumb-btn').forEach((btn, idx) => {
      btn.classList.toggle('is-active', idx === spotIndex);
    });
  }

  const initialSpot = spotlights[0];
  const initialBg = getBackdropUrl(initialSpot) || getInitialPosterUrl(initialSpot);
  const initialEnd = computeEndTime(initialSpot.duration).formatted;
  const worldRail = getWorldTrendingRanked();

  const coupleCta = `
    <button type="button" id="hub-rail-gauge-btn" class="btn btn-ghost btn-sm" title="Régler la jauge Carnet Ciné ↔ Aléatoire">🎯 Aléatoire ${randomness}%</button>
    <button type="button" id="hub-rail-diary-btn" class="btn ${watchedCount === 0 ? 'btn-primary' : 'btn-ghost'} btn-sm">${watchedCount === 0 ? '+ Remplir Carnet Ciné' : `Carnet (${watchedCount})`}</button>
  `;

  container.innerHTML = `
    <div class="view-enter">
      <!-- Apple TV+ Widescreen Panoramic Billboard -->
      <section class="cinema-hero-wrap" aria-label="Séance du soir en vedette">
        <div class="cinema-hero__ambilight" aria-hidden="true">
          <img id="hero-ambilight-img" src="${escapeHtml(initialBg)}" data-backdrop-img="1" alt="" />
        </div>
        <div class="cinema-hero">
          <img id="hero-backdrop-img" class="cinema-hero__backdrop" src="${escapeHtml(initialBg)}" data-backdrop-img="1" alt="" />
          <div class="cinema-hero__scrim"></div>

          <div class="cinema-hero__inner">
            <div class="cinema-hero__copy">
              <span class="eyebrow">Séance du soir · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
              <h1 class="display-title">Qu'est-ce qui ferait plaisir <em>${escapeHtml(greetingTarget)}</em> ?</h1>
              <p class="lead-copy">
                Choisissez votre format ci-dessous — recommandations reliées à votre Carnet Ciné, jauge d'aléatoire globale et catalogue mondial en français.
              </p>

              <div class="hub-hero__actions">
                <button type="button" class="btn btn-primary btn-lg" data-route="mood">
                  Trouver un film
                </button>
                <button type="button" class="btn btn-secondary btn-lg" data-route="zapping">
                  🎬 Zapping VF
                </button>
                <button type="button" id="hub-instant-pick" class="btn btn-secondary btn-lg">
                  Surprise
                </button>
                <button type="button" id="hub-open-filters" class="btn btn-ghost">
                  Filtres &amp; Jauge (${randomness}%)
                </button>
              </div>

              <div class="cinema-hero__spotlight-bar">
                <div class="cinema-hero__spotlight-meta">
                  <span class="cinema-hero__spotlight-label">À l'affiche</span>
                  <span id="hero-spot-title" class="cinema-hero__spotlight-title">${escapeHtml(initialSpot.title)}</span>
                  <span id="hero-spot-sub" class="cinema-hero__spotlight-sub">★ ${Number(initialSpot.rating).toFixed(1)} · ${initialSpot.year} · ${formatDuration(initialSpot.duration)} · Fin à ${initialEnd}</span>
                </div>
                <div style="display:flex;gap:8px">
                  <button type="button" id="hero-spot-detail" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(initialSpot.id)}">Trailer</button>
                  <button type="button" id="hero-spot-watch" class="btn btn-primary btn-sm" data-spot-watch="${escapeHtml(initialSpot.id)}">Regarder</button>
                </div>
              </div>

              <div class="hub-stats-row">
                <div class="hub-stat">
                  <strong>∞</strong>
                  <span>films recensés</span>
                </div>
                <div class="hub-stat">
                  <strong>${jarCount}</strong>
                  <span>dans le bocal</span>
                </div>
                <div class="hub-stat">
                  <strong>${randomness}%</strong>
                  <span>aléatoire</span>
                </div>
                <div class="hub-stat">
                  <strong>${watchedCount}</strong>
                  <span>vus (Carnet)</span>
                </div>
                <button type="button" id="hub-open-achievements" class="hub-stat hub-stat--btn" title="Voir vos succès cinéma de couple">
                  <strong>🏆 ${achSummary.unlockedCount}/${achSummary.totalCount}</strong>
                  <span>succès</span>
                </button>
              </div>
            </div>

            <div class="cinema-hero__right">
              <div id="hero-float-poster-slot" class="cinema-hero__poster-float">
                ${renderPosterCardHTML(initialSpot, { showJarBtn: false, compact: true })}
              </div>
              <div class="cinema-hero__thumbs" role="tablist" aria-label="Changer le film mis en lumière">
                ${spotlights.map((m, idx) => `
                  <button type="button" class="hero-thumb-btn ${idx === 0 ? 'is-active' : ''}" data-spot-idx="${idx}" title="${escapeHtml(m.title)}" aria-label="Afficher ${escapeHtml(m.title)}">
                    <img src="${escapeHtml(getInitialPosterUrl(m))}" data-poster-id="${escapeHtml(m.id)}" alt="${escapeHtml(m.title)}" />
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Clean Category Shortcuts -->
      <div class="quick-mood-bar" aria-label="Accès rapide par catégorie">
        ${Object.values(MOOD_META).map((m) => `
          <button type="button" class="quick-mood-pill" data-quick-mood="${m.id}">
            <span>${escapeHtml(m.label)}</span>
          </button>
        `).join('')}
      </div>

      <!-- Visual 3D Bento Mode Cards -->
      <section aria-label="Choisir votre expérience du soir">
        <div class="hub-section__head">
          <div>
            <h2 class="section-heading">Six façons de choisir ce soir</h2>
            <p class="lead-copy">Tous les modes s'adaptent à votre Carnet Ciné, à votre heure de fin et à la jauge d'aléatoire (${randomness}%).</p>
          </div>
        </div>

        <div class="bento-modes-grid">
          <button type="button" class="bento-card" data-route="zapping" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-rose)">
              <div class="bento-art">
                <div class="bento-zapping-stage" aria-hidden="true">
                  <div class="bento-zap-side bento-zap-side--l"><img src="${escapeHtml(getInitialPosterUrl(zapSideL))}" data-poster-id="${escapeHtml(zapSideL.id)}" alt="" /></div>
                  <div class="bento-zap-screen">
                    <img src="${escapeHtml(getInitialPosterUrl(zapMain))}" data-poster-id="${escapeHtml(zapMain.id)}" alt="" />
                    <span class="bento-zap-play">▶</span>
                    <span class="bento-zap-pill">REELS VF</span>
                  </div>
                  <div class="bento-zap-side bento-zap-side--r"><img src="${escapeHtml(getInitialPosterUrl(zapSideR))}" data-poster-id="${escapeHtml(zapSideR.id)}" alt="" /></div>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Zapping VF</h3>
                <span class="mode-card__tag">1 ou 2 tél.</span>
              </div>
              <p class="mode-card__desc">Bandes-annonces enchaînées plein écran, seul ou en direct à 2 téléphones avec un code.</p>
              <span class="mode-card__cta">Lancer →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="mystery" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-amber)">
              <div class="bento-art">
                <div class="bento-mystery-stage" aria-hidden="true">
                  <span class="bento-mystery-card bento-mystery-card--l"></span>
                  <span class="bento-mystery-envelope">
                    <span class="bento-mystery-seal">?</span>
                    <span class="bento-mystery-tag">SECRET</span>
                  </span>
                  <span class="bento-mystery-card bento-mystery-card--r"></span>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Film Mystère</h3>
                <span class="mode-card__tag">À l’aveugle</span>
              </div>
              <p class="mode-card__desc">Titres et affiches cachés : choisissez sur indices d’ambiance et brisez le sceau.</p>
              <span class="mode-card__cta">Découvrir →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="mood" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-amber)">
              <div class="bento-art">
                <div class="bento-orbs" aria-hidden="true">
                  <span class="bento-orb">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
                  </span>
                  <span class="bento-orb">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  </span>
                  <span class="bento-orb">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>
                  </span>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Sur-Mesure</h3>
                <span class="mode-card__tag">3 étapes</span>
              </div>
              <p class="mode-card__desc">Catégorie, ambiance et format → 3 films ciblés et le Destin pour trancher.</p>
              <span class="mode-card__cta">Lancer →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="duel" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-coral)">
              <div class="bento-art">
                <div class="bento-duel-stage" aria-hidden="true">
                  <div class="bento-mini-poster bento-mini-poster--l"><img src="${escapeHtml(getInitialPosterUrl(duelA))}" data-poster-id="${escapeHtml(duelA.id)}" alt="" /></div>
                  <span class="bento-vs-chip">VS</span>
                  <div class="bento-mini-poster bento-mini-poster--r"><img src="${escapeHtml(getInitialPosterUrl(duelB))}" data-poster-id="${escapeHtml(duelB.id)}" alt="" /></div>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Le Duel</h3>
                <span class="mode-card__tag">Face-à-face</span>
              </div>
              <p class="mode-card__desc">8 films filtrés opposés deux par deux jusqu'au vainqueur final.</p>
              <span class="mode-card__cta">Lancer →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="swipe" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-rose)">
              <div class="bento-art">
                <div class="bento-swipe-stage" aria-hidden="true">
                  <div class="bento-swipe-card bento-swipe-card--1"><img src="${escapeHtml(getInitialPosterUrl(swipeA))}" data-poster-id="${escapeHtml(swipeA.id)}" alt="" /></div>
                  <div class="bento-swipe-card bento-swipe-card--2"><img src="${escapeHtml(getInitialPosterUrl(swipeB))}" data-poster-id="${escapeHtml(swipeB.id)}" alt="" /></div>
                  <div class="bento-swipe-card bento-swipe-card--3"><img src="${escapeHtml(getInitialPosterUrl(swipeC))}" data-poster-id="${escapeHtml(swipeC.id)}" alt="" /></div>
                  <span class="bento-match-stamp">MATCH</span>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Match Duo</h3>
                <span class="mode-card__tag">En direct</span>
              </div>
              <p class="mode-card__desc">Sur 1 téléphone ou en direct à 2 en même temps pour révéler vos matchs.</p>
              <span class="mode-card__cta">Lancer →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="jars" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-mint)">
              <div class="bento-art">
                <div class="bento-veto-stage" aria-hidden="true">
                  <div class="bento-coin-preview"><strong>VETO</strong><span>×1 SOIR</span></div>
                  <div class="bento-jar-strip">
                    ${jarCovers.map((m) => `<img src="${escapeHtml(getInitialPosterUrl(m))}" data-poster-id="${escapeHtml(m.id)}" alt="" />`).join('')}
                  </div>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Le Bocal</h3>
                <span class="mode-card__tag">Roue &amp; Veto</span>
              </div>
              <p class="mode-card__desc">Vos envies mises de côté, tirées au sort avec un jeton Veto unique.</p>
              <span class="mode-card__cta">Ouvrir →</span>
            </div>
          </button>
        </div>
      </section>

      <!-- Personalized Carnet Ciné Rail -->
      ${renderRail(
        'rail-couple',
        `Sélection pour ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}`,
        coupleSubtitle,
        coupleRanked,
        coupleCta,
        true
      )}

      ${renderRail(
        'rail-short',
        'Format court (&lt; 1h45)',
        'Efficaces et rythmés, ordonnés selon votre jauge d\'aléatoire.',
        shortRanked,
        '',
        profile.hasWatched
      )}

      ${renderRail(
        'rail-world',
        'Tendances du Catalogue Infini',
        'Base mondiale enrichie en français — défilez sans limite dans le Catalogue.',
        worldRail,
        `<button type="button" class="btn btn-ghost btn-sm" data-route="explorer">Tout explorer →</button>`,
        profile.hasWatched
      )}

      ${state.watched.length > 0 ? `
        <section class="hub-section" aria-label="Vos dernières séances">
          <div class="hub-section__head">
            <div>
              <h2 class="section-heading">Carnet Ciné</h2>
              <p class="lead-copy">Vos films déjà vus qui nourrissent vos recommandations.</p>
            </div>
            <button type="button" id="hub-open-diary-bottom" class="btn btn-ghost btn-sm">Gérer le carnet (${state.watched.length})</button>
          </div>
          <div class="chip-row">
            ${state.watched.slice(0, 8).map((w) => {
              const m = store.findMovieById(w.movieId);
              return `
                <button type="button" class="filter-chip is-active" ${m ? `data-open-movie="${escapeHtml(m.id)}"` : ''}>
                  <span>${escapeHtml(w.title)}</span>
                  <span style="opacity:0.75">${'★'.repeat(w.stars || 5)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;

  function resetSpotInterval() {
    if (spotTimer) clearInterval(spotTimer);
    spotTimer = setInterval(() => {
      spotIndex = (spotIndex + 1) % spotlights.length;
      updateSpotlightDom();
    }, 6800);
  }
  resetSpotInterval();

  container.querySelectorAll('[data-spot-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      spotIndex = Number(btn.dataset.spotIdx) || 0;
      updateSpotlightDom();
      resetSpotInterval();
    });
  });

  container.querySelector('#hero-spot-watch')?.addEventListener('click', () => {
    const m = spotlights[spotIndex];
    if (m) celebrateMovie(m, 'Le film à l\'affiche est lancé pour ce soir.');
  });

  container.querySelector('#hub-instant-pick')?.addEventListener('click', () => {
    store.incrementStat('surprisePicks', 1);
    const source = selectionSource.length > 0 ? selectionSource : allCurated;
    const pick = pickOneWithRandomness(source, store.getState(), { profile, allKnownMovies: allInfinite }) || allCurated[0];
    if (pick) openMovieModal(pick);
  });

  container.querySelector('#hub-open-filters')?.addEventListener('click', () => openFilters());
  container.querySelector('#hub-open-achievements')?.addEventListener('click', () => openSettingsModal('achievements'));
  container.querySelector('#hub-rail-gauge-btn')?.addEventListener('click', () => openFilters());
  container.querySelector('#hub-rail-diary-btn')?.addEventListener('click', () => openDiary());
  container.querySelector('#hub-open-diary-bottom')?.addEventListener('click', () => openDiary());

  container.querySelectorAll('[data-rail-scroll]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const track = container.querySelector(`#${btn.dataset.railScroll}`);
      if (!track) return;
      const dir = Number(btn.dataset.dir) || 1;
      track.scrollBy({ left: dir * Math.max(360, track.clientWidth * 0.72), behavior: 'smooth' });
    });
  });

  function onCatalogGrown() {
    const worldTrack = container.querySelector('#rail-world');
    if (!worldTrack) return;
    const freshWorld = getWorldTrendingRanked();
    worldTrack.innerHTML = freshWorld
      .map((item) => renderPosterCardHTML(item.movie, { inJar: store.isInJar(item.movie.id), affinityHint: profile.hasWatched ? (item.reason || '') : '' }))
      .join('');
  }
  window.addEventListener('cineduo:catalog-grown', onCatalogGrown);

  return () => {
    if (spotTimer) clearInterval(spotTimer);
    window.removeEventListener('cineduo:catalog-grown', onCatalogGrown);
  };
}
