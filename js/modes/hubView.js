// ============================================================================
// CinéDuo — Vue Accueil Cinéma (Apple TV+ Spotlight Hero + Bento 3D + Rails)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js';
import { getBackdropUrl, getInitialPosterUrl } from '../services/posterService.js';
import { getAllInfiniteMovies } from '../services/infiniteCatalog.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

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
  const { state, filteredMovies, store, navigate, openMovieModal, celebrateMovie, openFilters } = ctx;
  const { herName, hisName } = state.couple;
  const allCurated = store.getAllKnownMovies();
  const pool = filteredMovies.length >= 12 ? filteredMovies : allCurated;
  const spotlights = pickSpotlightMovies(allCurated);

  let spotIndex = 0;
  let spotTimer = null;

  const greetingTarget = herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`;
  const jarCount = state.jars.length;
  const watchedCount = state.watched.length;

  // Mini posters for Bento 3D scenes
  const duelA = allCurated.find((m) => m.id === 'knives-out') || pool[0];
  const duelB = allCurated.find((m) => m.id === 'inception') || pool[1];
  const swipeA = allCurated.find((m) => m.id === 'amelie-poulain') || pool[2];
  const swipeB = allCurated.find((m) => m.id === 'notting-hill') || pool[3];
  const swipeC = allCurated.find((m) => m.id === 'palm-springs') || pool[4];
  const jarSample = store.getJarMovies('all').slice(0, 3);
  const jarCovers = jarSample.length >= 3 ? jarSample : pool.slice(5, 8);

  // Build 3 distinct cinema rails respecting global filters (including top categories!)
  const seed = new Date().getDate() + new Date().getHours();
  const hasTopCatFilter = Array.isArray(state.filters.categories) && state.filters.categories.length > 0;
  const coupleRail = (hasTopCatFilter ? [...filteredMovies] : [...pool].filter((m) => (m.categories || []).some((c) => c === 'romance' || c === 'feelgood' || c === 'thriller')))
    .sort((a, b) => ((a.id.charCodeAt(0) * 19 + seed) % 37) - ((b.id.charCodeAt(0) * 19 + seed) % 37))
    .slice(0, 12);

  const shortRail = [...(hasTopCatFilter ? filteredMovies : pool)]
    .filter((m) => (m.duration || 110) <= 106)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0))
    .slice(0, 12);

  function getWorldTrendingRail() {
    const infiniteOnly = getAllInfiniteMovies().filter((m) => m.isInfinite && (!state.filters.noHorror || !m.isHorror));
    return infiniteOnly.length >= 6 ? infiniteOnly.slice(0, 14) : [...allCurated].sort((a, b) => b.year - a.year).slice(0, 12);
  }

  function renderRail(id, title, subtitle, movies, extraCta = '') {
    return `
      <section class="cinema-rail-section" aria-label="${escapeHtml(title)}">
        <div class="cinema-rail__head">
          <div>
            <h2 class="section-heading" style="font-size:clamp(1.28rem,2.4vw,1.75rem)">${title}</h2>
            <p class="lead-copy" style="font-size:0.9rem">${escapeHtml(subtitle)}</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            ${extraCta}
            <div class="rail-nav-btns">
              <button type="button" class="rail-arrow-btn" data-rail-scroll="${id}" data-dir="-1" aria-label="Défiler à gauche">‹</button>
              <button type="button" class="rail-arrow-btn" data-rail-scroll="${id}" data-dir="1" aria-label="Défiler à droite">›</button>
            </div>
          </div>
        </div>
        <div id="${id}" class="cinema-rail__track">
          ${movies.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')}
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
  const worldRail = getWorldTrendingRail();

  container.innerHTML = `
    <div class="view-enter">
      <!-- Apple TV+ Widescreen Panoramic Spotlight Hero -->
      <section class="cinema-hero-wrap" aria-label="Séance du soir en vedette">
        <div class="cinema-hero__ambilight" aria-hidden="true">
          <img id="hero-ambilight-img" src="${escapeHtml(initialBg)}" data-backdrop-img="1" alt="" />
        </div>
        <div class="cinema-hero">
          <img id="hero-backdrop-img" class="cinema-hero__backdrop" src="${escapeHtml(initialBg)}" data-backdrop-img="1" alt="" />
          <div class="cinema-hero__scrim"></div>

          <div class="cinema-hero__inner">
            <div class="cinema-hero__copy">
              <span class="eyebrow">♥ Séance du soir · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
              <h1 class="display-title">Qu'est-ce qui ferait fondre <em>${escapeHtml(greetingTarget)}</em> ?</h1>
              <p class="lead-copy">
                Zéro scroll de 45 minutes. Choisissez votre ambiance ou votre jeu ci-dessous — accès au catalogue mondial infini, vraies affiches HD et heure de fin calculée en direct.
              </p>

              <div class="hub-hero__actions">
                <button type="button" class="btn btn-primary btn-lg" data-route="mood">
                  Trouver notre film ✦
                </button>
                <button type="button" id="hub-instant-pick" class="btn btn-secondary btn-lg">
                  Surprise magique 🎲
                </button>
                <button type="button" id="hub-open-filters" class="btn btn-ghost">
                  Catégories &amp; filtres
                </button>
              </div>

              <div class="cinema-hero__spotlight-bar">
                <div class="cinema-hero__spotlight-meta">
                  <span class="cinema-hero__spotlight-label">🎞️ À l'affiche en ce moment</span>
                  <span id="hero-spot-title" class="cinema-hero__spotlight-title">${escapeHtml(initialSpot.title)}</span>
                  <span id="hero-spot-sub" class="cinema-hero__spotlight-sub">★ ${Number(initialSpot.rating).toFixed(1)} · ${initialSpot.year} · ${formatDuration(initialSpot.duration)} · Fin à ${initialEnd}</span>
                </div>
                <div style="display:flex;gap:8px">
                  <button type="button" id="hero-spot-detail" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(initialSpot.id)}">Trailer</button>
                  <button type="button" id="hero-spot-watch" class="btn btn-primary btn-sm" data-spot-watch="${escapeHtml(initialSpot.id)}">Regarder ▶</button>
                </div>
              </div>

              <div class="hub-stats-row">
                <div class="hub-stat">
                  <strong>∞</strong>
                  <span>films recensés</span>
                </div>
                <div class="hub-stat">
                  <strong>${jarCount}</strong>
                  <span>dans vos bocaux</span>
                </div>
                <div class="hub-stat">
                  <strong>${store.canUseVetoTonight() ? '1 / 1' : '0 / 1'}</strong>
                  <span>jeton Veto</span>
                </div>
                <div class="hub-stat">
                  <strong>${watchedCount}</strong>
                  <span>vus ensemble</span>
                </div>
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

      <!-- Editorial Awwwards Marquee Ribbon -->
      <div class="cinema-marquee" aria-hidden="true">
        <div class="cinema-marquee__track">
          ${Array.from({ length: 2 }).map(() => `
            <span class="cinema-marquee__item">Soirée ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}<span class="cinema-marquee__sep">✦</span></span>
            <span class="cinema-marquee__item">Sur-Mesure en 3 étapes<span class="cinema-marquee__sep">✦</span></span>
            <span class="cinema-marquee__item">Le Duel face-à-face<span class="cinema-marquee__sep">✦</span></span>
            <span class="cinema-marquee__item">Match Duo à deux<span class="cinema-marquee__sep">✦</span></span>
            <span class="cinema-marquee__item">Bandes-annonces directes<span class="cinema-marquee__sep">✦</span></span>
            <span class="cinema-marquee__item">Catalogue Infini en français<span class="cinema-marquee__sep">✦</span></span>
          `).join('')}
        </div>
      </div>

      <!-- Quick Category Shortcuts (jumps directly to Step 2 of Sur-Mesure!) -->
      <div class="quick-mood-bar" aria-label="Accès rapide par catégorie">
        ${Object.values(MOOD_META).map((m) => `
          <button type="button" class="quick-mood-pill" data-quick-mood="${m.id}">
            <span>${m.emoji}</span>
            <span>${escapeHtml(m.label)}</span>
          </button>
        `).join('')}
      </div>

      <!-- Visual 3D Bento Mode Cards -->
      <section aria-label="Choisir votre expérience du soir">
        <div class="hub-section__head">
          <div>
            <h2 class="section-heading">Quatre expériences pour choisir ce soir</h2>
            <p class="lead-copy">Changez d'approche selon votre envie du moment.</p>
          </div>
        </div>

        <div class="bento-modes-grid">
          <button type="button" class="bento-card" data-route="mood" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-amber)">
              <div class="bento-art">
                <div class="bento-orbs" aria-hidden="true">
                  <span class="bento-orb">🛋️</span>
                  <span class="bento-orb">💕</span>
                  <span class="bento-orb">🧩</span>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Sur-Mesure</h3>
                <span class="mode-card__tag">3 étapes</span>
              </div>
              <p class="mode-card__desc">Catégorie, ambiance et époque → 3 pépites choisies pour vous + le Destin pour trancher.</p>
              <span class="mode-card__cta">Créer notre sélection →</span>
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
              <p class="mode-card__desc">8 films filtrés selon vos choix, opposés deux par deux à l'instinct jusqu'au grand gagnant.</p>
              <span class="mode-card__cta">Entrer dans l'arène →</span>
            </div>
          </button>

          <button type="button" class="bento-card" data-route="swipe" data-tilt3d data-tilt-max="6">
            <div class="bento-card__surface" style="--card-aura: var(--aura-rose)">
              <div class="bento-art">
                <div class="bento-swipe-stage" aria-hidden="true">
                  <div class="bento-swipe-card bento-swipe-card--1"><img src="${escapeHtml(getInitialPosterUrl(swipeA))}" data-poster-id="${escapeHtml(swipeA.id)}" alt="" /></div>
                  <div class="bento-swipe-card bento-swipe-card--2"><img src="${escapeHtml(getInitialPosterUrl(swipeB))}" data-poster-id="${escapeHtml(swipeB.id)}" alt="" /></div>
                  <div class="bento-swipe-card bento-swipe-card--3"><img src="${escapeHtml(getInitialPosterUrl(swipeC))}" data-poster-id="${escapeHtml(swipeC.id)}" alt="" /></div>
                  <span class="bento-match-stamp">MATCH ♥</span>
                </div>
              </div>
              <div class="bento-card__head">
                <h3 class="mode-card__title">Match Duo</h3>
                <span class="mode-card__tag">À deux</span>
              </div>
              <p class="mode-card__desc">Chacun glisse les mêmes films (ici ou sur deux téléphones) pour révéler vos envies communes.</p>
              <span class="mode-card__cta">Jouer à deux →</span>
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
                <span class="mode-card__tag">Tirage &amp; Veto</span>
              </div>
              <p class="mode-card__desc">Vos propres films mis de côté, tirés au sort dans un carrousel 3D avec un jeton Veto unique.</p>
              <span class="mode-card__cta">Ouvrir le bocal →</span>
            </div>
          </button>
        </div>
      </section>

      <!-- 3 Lush Horizontal Cinema Rails -->
      ${renderRail(
        'rail-couple',
        `✨ Pépites parfaites pour ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}`,
        'Romance, cosy sous le plaid et enquêtes malignes avec heure de fin en direct.',
        coupleRail
      )}

      ${renderRail(
        'rail-short',
        '⚡ Courts &amp; efficaces (&lt; 1h45)',
        'Idéal quand il est déjà tard et que personne ne veut s\'endormir avant le générique.',
        shortRail
      )}

      ${renderRail(
        'rail-world',
        '🌍 Tendances Mondiales du Catalogue Infini',
        'Chargé en direct depuis la base cinéma mondiale — cliquez sur Explorer pour défiler à l\'infini.',
        worldRail,
        `<button type="button" class="btn btn-ghost btn-sm" data-route="explorer">Tout explorer (∞) →</button>`
      )}

      ${state.watched.length > 0 ? `
        <section class="hub-section" aria-label="Vos dernières séances">
          <div class="hub-section__head">
            <div>
              <h2 class="section-heading">Votre Carnet Ciné</h2>
              <p class="lead-copy">Les derniers films vus ensemble.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-route="explorer">Ouvrir le carnet (${state.watched.length})</button>
          </div>
          <div class="chip-row">
            ${state.watched.slice(0, 6).map((w) => {
              const m = store.findMovieById(w.movieId);
              return `
                <button type="button" class="filter-chip is-active" ${m ? `data-open-movie="${escapeHtml(m.id)}"` : ''}>
                  <span>♥ ${escapeHtml(w.title)}</span>
                  <span style="opacity:0.75">${'★'.repeat(w.stars || 5)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;

  // Bind spotlight thumbs & auto-rotation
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

  const spotWatchBtn = container.querySelector('#hero-spot-watch');
  if (spotWatchBtn) {
    spotWatchBtn.addEventListener('click', () => {
      const m = spotlights[spotIndex];
      if (m) celebrateMovie(m, 'Le film à l\'affiche est lancé pour ce soir !');
    });
  }

  const instantBtn = container.querySelector('#hub-instant-pick');
  if (instantBtn) {
    instantBtn.addEventListener('click', () => {
      const source = getAllInfiniteMovies().filter((m) => !m.isHorror);
      const pick = source[Math.floor(Math.random() * source.length)] || allCurated[0];
      if (pick) openMovieModal(pick);
    });
  }

  const filterBtn = container.querySelector('#hub-open-filters');
  if (filterBtn) filterBtn.addEventListener('click', () => openFilters());

  // Horizontal rail arrows
  container.querySelectorAll('[data-rail-scroll]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const track = container.querySelector(`#${btn.dataset.railScroll}`);
      if (!track) return;
      const dir = Number(btn.dataset.dir) || 1;
      track.scrollBy({ left: dir * Math.max(360, track.clientWidth * 0.72), behavior: 'smooth' });
    });
  });

  // Live refresh the Worldwide Trending rail once background bootstrap populates infiniteCatalog
  function onCatalogGrown() {
    const worldTrack = container.querySelector('#rail-world');
    if (!worldTrack) return;
    const freshWorld = getWorldTrendingRail();
    worldTrack.innerHTML = freshWorld.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('');
  }
  window.addEventListener('cineduo:catalog-grown', onCatalogGrown);

  return () => {
    if (spotTimer) clearInterval(spotTimer);
    window.removeEventListener('cineduo:catalog-grown', onCatalogGrown);
  };
}
