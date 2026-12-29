// ============================================================================
// CinéDuo — Main Application Orchestrator (Awwwards Motion + Embedded Trailers)
// ============================================================================

import { MOOD_META, PLATFORMS, computeEndTime, formatDuration, formatClock } from './data/movies.js';
import { store, getFilteredMovies, countActiveFilters } from './services/state.js';
import { getInitialPosterUrl, getBackdropUrl, getCachedMedia, initPosterFallbackHandler } from './services/posterService.js';
import { bootstrapInfiniteCatalog, enrichMovieFullDetails, getMovieByAnyId, loadFreshInfinitePool } from './services/infiniteCatalog.js';
import { initStage3D, fireCinemaConfetti } from './engine/stage3d.js';
import { initTilt3D, escapeHtml } from './engine/tilt3d.js';
import { initAwwwardsMotion, withViewTransition } from './engine/awwwardsMotion.js';
import { renderHubView } from './modes/hubView.js';
import { renderMoodView } from './modes/moodPicker.js';
import { renderDuelView } from './modes/duelArena.js';
import { renderSwipeDuoView, decodeDuoPayload } from './modes/swipeDuo.js';
import { renderJarsView } from './modes/jarWheel3d.js';
import { renderExplorerView } from './modes/explorerView.js';

const END_TIME_MODES = [
  { id: 'any', label: 'Peu importe' },
  { id: 'short', label: 'Court (< 1h45)' },
  { id: '2330', label: 'Finir avant 23h30' },
  { id: '0000', label: 'Finir avant Minuit' }
];

const mainEl = document.getElementById('app-main');
const clockBadge = document.getElementById('clock-badge');
const couplePill = document.getElementById('couple-pill');
const couplePillLabel = document.getElementById('couple-pill-label');
const couplePopover = document.getElementById('couple-popover');
const herNameInput = document.getElementById('her-name-input');
const hisNameInput = document.getElementById('his-name-input');
const filtersToggleBtn = document.getElementById('filters-toggle-btn');
const filtersCountBadge = document.getElementById('filters-count-badge');
const filtersDrawer = document.getElementById('filters-drawer');
const categoryChipsEl = document.getElementById('category-chips');
const platformChipsEl = document.getElementById('platform-chips');
const endtimeChipsEl = document.getElementById('endtime-chips');
const endtimeNoteEl = document.getElementById('endtime-note');
const filteredCountLabel = document.getElementById('filtered-count-label');
const jarsCountBadge = document.getElementById('jars-count-badge');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const movieModal = document.getElementById('movie-modal');
const movieModalBody = document.getElementById('movie-modal-body');
const celebrationModal = document.getElementById('celebration-modal');
const celebrationBody = document.getElementById('celebration-body');
const confettiCanvas = document.getElementById('confetti-canvas');
const toastContainer = document.getElementById('toast-container');

let currentRoute = 'hub';
let currentUnmount = null;
let incomingDuoPayload = null;
let pendingInitialMood = null;
let openModalMovieId = null;
const transientMovies = new Map();

const stage3d = initStage3D(document.getElementById('stage-3d'));
initTilt3D();
initAwwwardsMotion();

function registerTransientMovies(list) {
  if (!Array.isArray(list)) return;
  list.forEach((m) => {
    if (m && m.id) transientMovies.set(m.id, m);
  });
}

function resolveMovie(movieId) {
  return store.findMovieById(movieId) || getMovieByAnyId(movieId) || transientMovies.get(movieId) || null;
}

initPosterFallbackHandler(resolveMovie);
bootstrapInfiniteCatalog();

function showToast(message) {
  if (!toastContainer) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.25s, transform 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2900);
}

function updateLiveClockAndEndTimes() {
  const now = new Date();
  if (clockBadge) {
    clockBadge.textContent = `Séance de ${formatClock(now)}`;
  }
  document.querySelectorAll('[data-endtime-dur]').forEach((el) => {
    const dur = Number(el.dataset.endtimeDur);
    if (!dur) return;
    const end = computeEndTime(dur, now).formatted;
    if (el.textContent.includes('Si vous lancez')) {
      el.textContent = `Si vous lancez maintenant : fin à ${end}`;
    } else if (el.textContent.startsWith('Fin à')) {
      el.textContent = `Fin à ${end}`;
    } else {
      el.textContent = `Fin ${end}`;
    }
  });
}

function syncHeaderAndFilters() {
  const state = store.getState();
  const { movies: filtered, note } = getFilteredMovies(store.getAllKnownMovies(), state);

  document.documentElement.dataset.theme = state.theme;
  stage3d.setTheme(state.theme);
  if (couplePillLabel) {
    couplePillLabel.textContent = `${state.couple.herName} & ${state.couple.hisName}`;
  }
  if (jarsCountBadge) {
    jarsCountBadge.textContent = String(state.jars.length);
  }
  if (filtersCountBadge) {
    filtersCountBadge.textContent = String(countActiveFilters(state));
  }

  // Global Category Chips (applied across Le Duel, Match Duo, Sur-Mesure, Accueil, Catalogue!)
  if (categoryChipsEl) {
    const activeCats = state.filters.categories || [];
    const allCatsActive = activeCats.length === 0;
    categoryChipsEl.innerHTML = [
      `<button type="button" class="filter-chip ${allCatsActive ? 'is-active' : ''}" data-cat="ALL"><span class="chip-dot"></span>Toutes</button>`,
      ...Object.values(MOOD_META).map((c) => {
        const active = activeCats.includes(c.id);
        return `<button type="button" class="filter-chip ${active ? 'is-active' : ''}" data-cat="${escapeHtml(c.id)}">${c.emoji} ${escapeHtml(c.label)}</button>`;
      })
    ].join('');
  }

  // Platforms chips
  if (platformChipsEl) {
    const allActive = state.filters.platforms.length === 0;
    platformChipsEl.innerHTML = [
      `<button type="button" class="filter-chip ${allActive ? 'is-active' : ''}" data-plat="ALL"><span class="chip-dot"></span>Toutes</button>`,
      ...PLATFORMS.map((p) => {
        const active = state.filters.platforms.includes(p);
        return `<button type="button" class="filter-chip ${active ? 'is-active' : ''}" data-plat="${escapeHtml(p)}"><span class="chip-dot"></span>${escapeHtml(p)}</button>`;
      })
    ].join('');
  }

  // End-time chips
  if (endtimeChipsEl) {
    endtimeChipsEl.innerHTML = END_TIME_MODES.map((m) => `
      <button type="button" class="filter-chip ${state.filters.maxEndMode === m.id ? 'is-active' : ''}" data-endmode="${m.id}">
        <span class="chip-dot"></span>${escapeHtml(m.label)}
      </button>
    `).join('');
  }

  if (endtimeNoteEl) {
    endtimeNoteEl.hidden = !note;
    endtimeNoteEl.textContent = note;
  }

  document.querySelectorAll('[data-filter-bool]').forEach((btn) => {
    const key = btn.dataset.filterBool;
    btn.classList.toggle('is-active', Boolean(state.filters[key]));
  });

  if (filteredCountLabel) {
    filteredCountLabel.textContent = `${filtered.length} film${filtered.length > 1 ? 's' : ''} de la sélection FR + base mondiale filtrée`;
  }

  return filtered;
}

function updateNavActive(route) {
  document.querySelectorAll('[data-route]').forEach((btn) => {
    if (btn.classList.contains('nav-tab') || btn.classList.contains('nav-mobile__item')) {
      btn.classList.toggle('is-active', btn.dataset.route === route);
    }
  });
}

function performRouteRender(route, opts = {}) {
  const validRoutes = ['hub', 'mood', 'duel', 'swipe', 'jars', 'explorer'];
  const nextRoute = validRoutes.includes(route) ? route : 'hub';
  currentRoute = nextRoute;
  updateNavActive(nextRoute);

  if (currentUnmount) {
    try { currentUnmount(); } catch { /* noop */ }
    currentUnmount = null;
  }

  const state = store.getState();
  const filteredMovies = syncHeaderAndFilters();

  const ctx = {
    state,
    filteredMovies,
    store,
    navigate: (r) => renderRoute(r, { scrollTop: true, transition: true }),
    openMovieModal,
    celebrateMovie,
    showToast,
    openFilters: () => setFiltersOpen(true),
    resetFilters: () => {
      store.resetFilters();
      showToast('Filtres du soir réinitialisés.');
    },
    registerTransientMovies,
    incomingDuoPayload,
    clearIncomingDuo: () => {
      incomingDuoPayload = null;
      if (window.location.hash.startsWith('#duo=')) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    },
    initialMood: pendingInitialMood,
    clearInitialMood: () => {
      pendingInitialMood = null;
    }
  };

  if (nextRoute === 'hub') currentUnmount = renderHubView(mainEl, ctx);
  else if (nextRoute === 'mood') currentUnmount = renderMoodView(mainEl, ctx);
  else if (nextRoute === 'duel') currentUnmount = renderDuelView(mainEl, ctx);
  else if (nextRoute === 'swipe') currentUnmount = renderSwipeDuoView(mainEl, ctx);
  else if (nextRoute === 'jars') currentUnmount = renderJarsView(mainEl, ctx);
  else if (nextRoute === 'explorer') currentUnmount = renderExplorerView(mainEl, ctx);

  if (opts.scrollTop) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  updateLiveClockAndEndTimes();
}

function renderRoute(route, opts = {}) {
  if (opts.transition) {
    withViewTransition(() => performRouteRender(route, opts));
  } else {
    performRouteRender(route, opts);
  }
}

// ---------- Movie Detail & DIRECT Embedded Trailer Modal (Zero External Link Needed!) ----------
function buildEmbeddedTrailerHTML(movie, poster, isLoading = false) {
  const media = getCachedMedia(movie);
  const mp4Url = movie.previewUrl || media?.previewUrl;

  if (mp4Url) {
    return `
      <div class="trailer-box">
        <video controls autoplay playsinline preload="metadata" poster="${escapeHtml(poster)}" src="${escapeHtml(mp4Url)}"></video>
      </div>
    `;
  }
  if (movie.youtubeTrailerId) {
    const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(movie.youtubeTrailerId)}?rel=0&modestbranding=1&playsinline=1`;
    return `
      <div class="trailer-box">
        <iframe
          class="embedded-trailer-frame"
          src="${embedSrc}"
          title="Bande-annonce de ${escapeHtml(movie.title)}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowfullscreen
        ></iframe>
      </div>
    `;
  }
  if (isLoading) {
    return `<div class="trailer-box"><div class="trailer-loading-pill"><span class="spinner-dot"></span> Chargement de la bande-annonce intégrée…</div></div>`;
  }
  return '';
}

function renderMovieModalContent(movie, isLoadingDetails = false) {
  const end = computeEndTime(movie.duration).formatted;
  const poster = getInitialPosterUrl(movie);
  const backdrop = getBackdropUrl(movie);
  const inJar = store.isInJar(movie.id);
  const watched = store.isWatched(movie.id);
  const justWatchUrl = `https://www.justwatch.com/fr/recherche?q=${encodeURIComponent(movie.title)}`;
  const [c1, c2] = Array.isArray(movie.palette) && movie.palette.length >= 2 ? movie.palette : ['#c47a83', '#2a1d20'];

  movieModalBody.innerHTML = `
    <div class="modal-backdrop-banner" style="--banner-bg: linear-gradient(135deg, ${escapeHtml(c1)} 0%, ${escapeHtml(c2)} 100%)">
      ${backdrop ? `<img src="${escapeHtml(backdrop)}" data-backdrop-img="1" alt="" />` : ''}
      <div class="modal-backdrop-banner__fade"></div>
    </div>
    <div class="modal-body-pad">
      <div class="modal-movie-layout">
        <div class="modal-movie-poster-col">
          <div class="poster-card-stage">
            <div class="poster-card" data-tilt3d data-tilt-max="8">
              <div class="poster-card__surface img-skeleton">
                <img class="poster-card__img" src="${escapeHtml(poster)}" data-poster-id="${escapeHtml(movie.id)}" alt="Affiche de ${escapeHtml(movie.title)}" />
              </div>
              <div class="poster-card__glare"></div>
            </div>
          </div>
        </div>

        <div style="padding-top:16px">
          <span class="eyebrow">${escapeHtml((movie.genres || ['Cinéma']).join(' · '))}</span>
          <h2 id="modal-movie-title" class="section-heading" style="margin-top:8px">${escapeHtml(movie.title)}</h2>
          ${movie.originalTitle && movie.originalTitle !== movie.title ? `<p style="margin:0 0 8px;font-size:0.84rem;color:var(--text-muted)">Titre original : ${escapeHtml(movie.originalTitle)}</p>` : ''}

          <div class="modal-movie-meta">
            <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Si vous lancez maintenant : fin à ${end}</span>
            <span class="meta-pill">★ ${Number(movie.rating || 7.4).toFixed(1)} / 10</span>
            <span class="meta-pill">${movie.year || ''} · ${formatDuration(movie.duration)}</span>
            ${movie.feelGood ? `<span class="meta-pill">☀ Feel-Good</span>` : ''}
          </div>

          <div class="chip-row" style="margin-bottom:12px">
            ${(movie.platforms || []).map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
            <a href="${escapeHtml(justWatchUrl)}" target="_blank" rel="noopener noreferrer" class="platform-pill">Où regarder en FR ↗</a>
          </div>

          <div class="modal-why-box" style="margin-top:10px">
            <strong>Synopsis</strong>
            <span id="modal-synopsis-text">${escapeHtml(movie.pitch)}</span>
          </div>

          ${movie.director || (movie.cast && movie.cast.length) ? `
            <p style="margin:8px 0 0;font-size:0.82rem;color:var(--text-muted)">
              ${movie.director ? `<strong>Réalisation :</strong> ${escapeHtml(movie.director)}` : ''}
              ${movie.director && movie.cast?.length ? ' · ' : ''}
              ${movie.cast?.length ? `<strong>Avec :</strong> ${escapeHtml(movie.cast.join(', '))}` : ''}
            </p>
          ` : ''}

          <div id="modal-trailer-slot">
            ${buildEmbeddedTrailerHTML(movie, poster, isLoadingDetails)}
          </div>

          <div class="modal-actions-row">
            <button type="button" id="modal-launch-tonight" class="btn btn-primary">On lance ce film ce soir ! 🍿</button>
            <button type="button" id="modal-toggle-jar" class="btn btn-secondary">
              ${inJar ? '✕ Retirer du bocal' : '♡ Ajouter au bocal'}
            </button>
            <button type="button" id="modal-toggle-watched" class="btn btn-ghost">
              ${watched ? '✓ Déjà vu (retirer)' : 'Marquer comme déjà vu'}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  movieModalBody.querySelector('#modal-launch-tonight').addEventListener('click', () => {
    closeMovieModal();
    celebrateMovie(movie, 'C\'est officiel pour ce soir !');
  });

  movieModalBody.querySelector('#modal-toggle-jar').addEventListener('click', () => {
    if (store.isInJar(movie.id)) {
      store.removeFromJar(movie.id);
      showToast(`« ${movie.title} » retiré du bocal.`);
    } else {
      store.addToJar(movie, 'must');
      showToast(`« ${movie.title} » ajouté au bocal !`);
    }
    const btn = movieModalBody.querySelector('#modal-toggle-jar');
    if (btn) btn.textContent = store.isInJar(movie.id) ? '✕ Retirer du bocal' : '♡ Ajouter au bocal';
  });

  movieModalBody.querySelector('#modal-toggle-watched').addEventListener('click', () => {
    if (store.isWatched(movie.id)) {
      store.unmarkWatched(movie.id);
      showToast(`« ${movie.title} » remis en jeu.`);
    } else {
      store.markWatched(movie, 5);
      showToast(`« ${movie.title} » ajouté à votre Carnet Ciné !`);
    }
    const btn = movieModalBody.querySelector('#modal-toggle-watched');
    if (btn) btn.textContent = store.isWatched(movie.id) ? '✓ Déjà vu (retirer)' : 'Marquer comme déjà vu';
  });
}

function openMovieModal(movie) {
  if (!movie) return;
  openModalMovieId = movie.id;
  movieModal.hidden = false;
  document.body.style.overflow = 'hidden';
  const needsEnrich = !movie.youtubeTrailerId || (movie.isInfinite && !movie.hasWikiFrenchPitch);
  renderMovieModalContent(movie, needsEnrich);

  if (needsEnrich) {
    enrichMovieFullDetails(movie).then((enriched) => {
      if (openModalMovieId !== movie.id || movieModal.hidden) return;
      const m = enriched || movie;
      const synEl = movieModalBody.querySelector('#modal-synopsis-text');
      if (synEl) synEl.textContent = m.pitch;
      const slot = movieModalBody.querySelector('#modal-trailer-slot');
      if (slot && !slot.querySelector('iframe, video')) {
        slot.innerHTML = buildEmbeddedTrailerHTML(m, getInitialPosterUrl(m), false);
      }
      updateLiveClockAndEndTimes();
    });
  }
}

function closeMovieModal() {
  openModalMovieId = null;
  // Clear iframe/video src so trailer stops playing immediately on close
  movieModalBody.innerHTML = '';
  movieModal.hidden = true;
  if (celebrationModal.hidden) document.body.style.overflow = '';
}

// ---------- Celebration Overlay ----------
function celebrateMovie(movie, subtitle = 'Bonne séance à tous les deux !') {
  if (!movie) return;
  const { herName, hisName } = store.getState().couple;
  const end = computeEndTime(movie.duration).formatted;
  const poster = getInitialPosterUrl(movie);
  const alreadyWatched = store.isWatched(movie.id);

  celebrationBody.innerHTML = `
    <span class="eyebrow">🍿 Séance confirmée · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
    <h2 class="display-title" style="font-size:clamp(1.7rem,4vw,2.5rem);margin:10px 0 6px">${escapeHtml(movie.title)}</h2>
    <p style="margin:0 0 18px;color:var(--text-secondary)">${escapeHtml(subtitle)}</p>

    <div style="width:170px;margin:0 auto 18px;border-radius:16px;overflow:hidden;border:2px solid var(--accent-soft-border);box-shadow:var(--shadow-glow)">
      <img src="${escapeHtml(poster)}" data-poster-id="${escapeHtml(movie.id)}" alt="${escapeHtml(movie.title)}" style="width:100%;display:block;aspect-ratio:2/3;object-fit:cover" />
    </div>

    <div class="chip-row" style="justify-content:center;margin-bottom:14px">
      <span class="meta-pill meta-pill--accent" data-endtime-dur="${movie.duration}">Fin estimée à ${end}</span>
      <span class="meta-pill">${formatDuration(movie.duration)}</span>
      ${(movie.platforms || []).map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
    </div>

    <p style="font-size:0.9rem;color:var(--text-secondary);margin:0 auto 20px;max-width:44ch">${escapeHtml(movie.whyTonight)}</p>

    <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">
      <button type="button" id="celeb-mark-watched" class="btn btn-primary">
        ${alreadyWatched ? '✓ Déjà dans votre Carnet Ciné' : 'Enregistrer dans notre Carnet Ciné ♥'}
      </button>
      <button type="button" id="celeb-open-trailer" class="btn btn-secondary">Voir la bande-annonce ▶</button>
      <button type="button" id="celeb-done-btn" class="btn btn-ghost">Fermer</button>
    </div>
  `;

  celebrationModal.hidden = false;
  document.body.style.overflow = 'hidden';
  fireCinemaConfetti(confettiCanvas);

  const watchBtn = celebrationBody.querySelector('#celeb-mark-watched');
  if (watchBtn) {
    watchBtn.addEventListener('click', () => {
      store.markWatched(movie, 5);
      watchBtn.textContent = '✓ Enregistré dans votre Carnet Ciné !';
      watchBtn.disabled = true;
      showToast(`« ${movie.title} » ajouté à votre Carnet Ciné !`);
    });
  }
  celebrationBody.querySelector('#celeb-open-trailer')?.addEventListener('click', () => {
    closeCelebration();
    openMovieModal(movie);
  });
  celebrationBody.querySelector('#celeb-done-btn')?.addEventListener('click', closeCelebration);
}

function closeCelebration() {
  celebrationModal.hidden = true;
  if (movieModal.hidden) document.body.style.overflow = '';
}

// ---------- Header & Filter Controls Wiring ----------
function setFiltersOpen(open) {
  filtersDrawer.hidden = !open;
  filtersToggleBtn.setAttribute('aria-expanded', String(open));
  filtersToggleBtn.classList.toggle('is-active', open);
}

filtersToggleBtn.addEventListener('click', () => setFiltersOpen(filtersDrawer.hidden));
document.getElementById('close-filters-btn').addEventListener('click', () => setFiltersOpen(false));
document.getElementById('reset-filters-btn').addEventListener('click', () => {
  store.resetFilters();
  showToast('Filtres du soir réinitialisés.');
});

categoryChipsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-cat]');
  if (!btn) return;
  const cat = btn.dataset.cat;
  store.toggleCategory(cat);
  if (cat !== 'ALL') loadFreshInfinitePool(cat);
});

platformChipsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-plat]');
  if (!btn) return;
  store.togglePlatform(btn.dataset.plat);
});

endtimeChipsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-endmode]');
  if (!btn) return;
  store.setFilter({ maxEndMode: btn.dataset.endmode });
});

document.querySelectorAll('[data-filter-bool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.filterBool;
    const curr = store.getState().filters[key];
    store.setFilter({ [key]: !curr });
  });
});

themeToggleBtn.addEventListener('click', () => {
  withViewTransition(() => {
    store.toggleTheme();
  });
  const next = store.getState().theme;
  showToast(next === 'light' ? 'Thème Pétale & Lin activé ☀' : 'Thème Velours Rosé activé 🌙');
});

// Couple popover
function setCouplePopover(open) {
  couplePopover.hidden = !open;
  couplePill.setAttribute('aria-expanded', String(open));
  if (open) {
    const { herName, hisName } = store.getState().couple;
    herNameInput.value = herName;
    hisNameInput.value = hisName;
    herNameInput.focus();
  }
}

couplePill.addEventListener('click', (e) => {
  e.stopPropagation();
  setCouplePopover(couplePopover.hidden);
});
document.getElementById('couple-cancel-btn').addEventListener('click', () => setCouplePopover(false));
document.getElementById('couple-save-btn').addEventListener('click', () => {
  store.setCouple(herNameInput.value, hisNameInput.value);
  setCouplePopover(false);
  showToast(`Bienvenue ${store.getState().couple.herName} & ${store.getState().couple.hisName} !`);
});

// Global delegated clicks (heart jar button FIRST with preventDefault & stopPropagation!)
document.addEventListener('click', (e) => {
  if (!couplePopover.hidden && !e.target.closest('.couple-pill-wrap')) {
    setCouplePopover(false);
  }

  const jarBtn = e.target.closest('[data-toggle-jar]');
  if (jarBtn) {
    e.preventDefault();
    e.stopPropagation();
    const movie = resolveMovie(jarBtn.dataset.toggleJar);
    if (!movie) return;
    if (store.isInJar(movie.id)) {
      store.removeFromJar(movie.id);
      jarBtn.classList.remove('is-in-jar');
      jarBtn.textContent = '♡';
      showToast(`« ${movie.title} » retiré du bocal.`);
    } else {
      store.addToJar(movie, 'must');
      jarBtn.classList.add('is-in-jar');
      jarBtn.textContent = '♥';
      showToast(`« ${movie.title} » ajouté au bocal !`);
    }
    return;
  }

  const quickMoodBtn = e.target.closest('[data-quick-mood]');
  if (quickMoodBtn) {
    pendingInitialMood = quickMoodBtn.dataset.quickMood;
    renderRoute('mood', { scrollTop: true, transition: true });
    return;
  }

  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn) {
    renderRoute(routeBtn.dataset.route, { scrollTop: true, transition: true });
    return;
  }

  const openBtn = e.target.closest('[data-open-movie]');
  if (openBtn) {
    const movie = resolveMovie(openBtn.dataset.openMovie);
    if (movie) openMovieModal(movie);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!movieModal.hidden) closeMovieModal();
    else if (!celebrationModal.hidden) closeCelebration();
    else if (!couplePopover.hidden) setCouplePopover(false);
    else if (!filtersDrawer.hidden) setFiltersOpen(false);
  } else if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches('[role="button"][data-open-movie]')) {
    e.preventDefault();
    const movie = resolveMovie(e.target.dataset.openMovie);
    if (movie) openMovieModal(movie);
  }
});

document.getElementById('movie-modal-close').addEventListener('click', closeMovieModal);
movieModal.addEventListener('click', (e) => { if (e.target === movieModal) closeMovieModal(); });
document.getElementById('celebration-close').addEventListener('click', closeCelebration);
celebrationModal.addEventListener('click', (e) => { if (e.target === celebrationModal) closeCelebration(); });

// Reactive re-rendering when global filters, couple names, or bocal contents change!
let lastFilterSignature = JSON.stringify(store.getState().filters);
let lastCoupleSignature = JSON.stringify(store.getState().couple);
let lastJarsSignature = JSON.stringify(store.getState().jars.map((j) => `${j.movieId}:${j.jar}`));

store.subscribe((nextState) => {
  syncHeaderAndFilters();
  const nextFilterSig = JSON.stringify(nextState.filters);
  const nextCoupleSig = JSON.stringify(nextState.couple);
  const nextJarsSig = JSON.stringify(nextState.jars.map((j) => `${j.movieId}:${j.jar}`));

  const filtersChanged = nextFilterSig !== lastFilterSignature;
  const coupleChanged = nextCoupleSig !== lastCoupleSignature;
  const jarsChanged = nextJarsSig !== lastJarsSignature;

  lastFilterSignature = nextFilterSig;
  lastCoupleSignature = nextCoupleSig;
  lastJarsSignature = nextJarsSig;

  if (jarsChanged && currentRoute === 'jars') {
    renderRoute('jars');
    return;
  }

  // Apply global top filter changes across ALL modes (including Le Duel & Match Duo!)
  if (filtersChanged || coupleChanged) {
    renderRoute(currentRoute);
  }
});

function checkDuoHash() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#duo=')) {
    const decoded = decodeDuoPayload(hash.slice(5));
    if (decoded) {
      incomingDuoPayload = decoded;
      showToast(`Lien Match Duo de ${decoded.p1Name} chargé ! À ton tour.`);
      renderRoute('swipe', { scrollTop: true });
      return true;
    }
  }
  return false;
}

window.addEventListener('hashchange', checkDuoHash);

syncHeaderAndFilters();
updateLiveClockAndEndTimes();
setInterval(updateLiveClockAndEndTimes, 30000);

if (!checkDuoHash()) {
  renderRoute('hub');
}
