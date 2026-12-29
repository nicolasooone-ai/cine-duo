// ============================================================================
// CinéDuo — Vue Catalogue Infini (Tri "Pour nous" + 7 Tris + Carnet Ciné Express)
// ============================================================================

import { MOVIES } from '../data/movies.js?v=12';
import { getInitialPosterUrl } from '../services/posterService.js?v=12';
import {
  INFINITE_CATEGORIES,
  fetchInfinitePage,
  getAllInfiniteMovies,
  getInfiniteLoadedCount,
  searchUniversalMovies
} from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import { buildTasteProfile, rankWithRandomness } from '../services/recommendationEngine.js?v=12';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=12';

export const CATALOG_SORTS = [
  { id: 'for-us', label: '🎯 Pour nous' },
  { id: 'popular', label: '🔥 Plus vus' },
  { id: 'rating', label: '⭐ Mieux notés' },
  { id: 'couple', label: '💕 Soirée à deux' },
  { id: 'recent', label: '🆕 Plus récents' },
  { id: 'short', label: '⚡ Plus courts' },
  { id: 'gems', label: '💎 Pépites' },
  { id: 'classic', label: '🎞️ Classiques' }
];

const QUICK_DIARY_IDS = [
  'intouchables',
  'inception',
  'la-la-land',
  'knives-out',
  'interstellar',
  'amelie-poulain',
  'shutter-island',
  'ratatouille',
  'dune-part-one',
  'parasite',
  'your-name',
  'le-comte-de-monte-cristo',
  'pride-and-prejudice',
  'spider-verse',
  'grand-budapest-hotel',
  'palm-springs'
];

function computeCoupleScore(movie) {
  const cats = Array.isArray(movie.categories) ? movie.categories : [];
  let s = (Number(movie.rating) || 7.0) * 10;
  if (cats.some((c) => c === 'romance' || c === 'comedie' || c === 'feelgood' || c === 'thriller')) s += 14;
  if (movie.feelGood) s += 10;
  const dur = Number(movie.duration) || 110;
  if (dur >= 90 && dur <= 128) s += 8;
  if (movie.isHorror) s -= 30;
  return s;
}

function computeGemScore(movie) {
  const r = Number(movie.rating) || 7.0;
  const pop = typeof movie.popularityRank === 'number' ? movie.popularityRank : 500;
  const discoveryBonus = pop > 25 ? Math.min(18, Math.log10(pop) * 7) : -12;
  return r * 12 + discoveryBonus + (movie.feelGood ? 3 : 0);
}

export function sortCatalogMovies(movies, sortId = 'popular', state = null, seed = 1) {
  const list = Array.isArray(movies) ? [...movies] : [];
  const rankOf = (m, idx) => (typeof m.popularityRank === 'number' ? m.popularityRank : 800 + idx);

  if (sortId === 'for-us' && state) {
    return rankWithRandomness(list, state, { seed }).map((x) => x.movie);
  }
  if (sortId === 'rating') {
    return list.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (a.popularityRank ?? 999) - (b.popularityRank ?? 999));
  }
  if (sortId === 'couple') {
    return list.sort((a, b) => computeCoupleScore(b) - computeCoupleScore(a) || (b.rating || 0) - (a.rating || 0));
  }
  if (sortId === 'recent') {
    return list.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0) || (Number(b.rating) || 0) - (Number(a.rating) || 0));
  }
  if (sortId === 'short') {
    return list.sort((a, b) => (Number(a.duration) || 115) - (Number(b.duration) || 115) || (Number(b.rating) || 0) - (Number(a.rating) || 0));
  }
  if (sortId === 'gems') {
    return list.sort((a, b) => computeGemScore(b) - computeGemScore(a));
  }
  if (sortId === 'classic') {
    const scoreClassic = (m) => ((Number(m.year) || 2020) <= 2013 ? 100 : 0) + (Number(m.rating) || 7) * 10 - ((Number(m.year) || 2020) - 1950) * 0.15;
    return list.sort((a, b) => scoreClassic(b) - scoreClassic(a));
  }
  return list
    .map((m, i) => ({ m, r: rankOf(m, i) }))
    .sort((a, b) => a.r - b.r || (Number(b.m.rating) || 0) - (Number(a.m.rating) || 0))
    .map((x) => x.m);
}

export function renderExplorerView(container, ctx) {
  const { state, filteredMovies, store, showToast, initialExplorerTab, clearInitialExplorerTab } = ctx;

  let activeTab = initialExplorerTab === 'diary' ? 'diary' : 'catalog';
  if (initialExplorerTab && clearInitialExplorerTab) clearInitialExplorerTab();

  const topCat = Array.isArray(state.filters.categories) && state.filters.categories.length === 1
    ? state.filters.categories[0]
    : null;
  let activeCategory = topCat && INFINITE_CATEGORIES.some((c) => c.id === topCat) ? topCat : 'popular';
  let activeSort = (state.watched || []).length > 0 ? 'for-us' : 'popular';
  let query = '';
  let searchResults = null;
  let searching = false;
  let debounceTimer = null;

  const stream = {
    items: [],
    skip: 0,
    hasMore: true,
    loading: false,
    error: false
  };

  let observer = null;
  let destroyed = false;

  function disconnectObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function getCategoryObj() {
    return INFINITE_CATEGORIES.find((c) => c.id === activeCategory) || INFINITE_CATEGORIES[0];
  }

  function getEffectiveFetchMode(cat) {
    if (cat.mode === 'local') return 'local';
    if (activeSort === 'rating') return 'imdbRating';
    return cat.mode;
  }

  async function loadNextInfinitePage() {
    const cat = getCategoryObj();
    const fetchMode = getEffectiveFetchMode(cat);
    if (fetchMode === 'local' || stream.loading || !stream.hasMore) return;
    stream.loading = true;
    stream.error = false;
    updateLoaderFooter();

    try {
      const page = await fetchInfinitePage({
        mode: fetchMode,
        genre: cat.genre,
        skip: stream.skip
      });
      if (destroyed) return;
      const existingIds = new Set(stream.items.map((m) => m.id));
      const fresh = page.items.filter((m) => !existingIds.has(m.id));
      stream.items.push(...fresh);
      stream.skip = page.nextSkip;
      stream.hasMore = page.hasMore;
      stream.loading = false;
      refreshCatalogGrid();
    } catch {
      if (destroyed) return;
      stream.loading = false;
      stream.error = true;
      updateLoaderFooter();
    }
  }

  function getCurrentDisplayEntries() {
    const curState = store.getState();
    const cat = getCategoryObj();
    const isSearching = query.trim().length >= 2;
    let base;
    if (isSearching) {
      base = Array.isArray(searchResults) ? searchResults : [];
    } else if (cat.mode === 'local') {
      base = filteredMovies;
    } else {
      base = getFilteredMovies(stream.items, curState, new Date(), {
        allowUnknownPlatforms: true,
        ignoreCategoryFilter: activeCategory !== 'popular' && activeCategory !== 'top-rated'
      }).movies;
    }

    const rand = typeof curState.filters.randomness === 'number' ? curState.filters.randomness : DEFAULT_RANDOMNESS;
    const seed = new Date().getDate() * 17 + rand * 5;

    if (activeSort === 'for-us') {
      const profile = buildTasteProfile(curState, getAllInfiniteMovies());
      return rankWithRandomness(base, curState, { profile, allKnownMovies: getAllInfiniteMovies(), seed });
    }
    return sortCatalogMovies(base, activeSort, curState, seed).map((movie) => ({ movie, reason: '' }));
  }

  function refreshCatalogGrid() {
    const grid = container.querySelector('#explorer-catalog-grid');
    const countEl = container.querySelector('#explorer-grid-heading');
    if (!grid) {
      render();
      return;
    }
    const entries = getCurrentDisplayEntries();
    grid.innerHTML = entries
      .map((e) => renderPosterCardHTML(e.movie, { inJar: store.isInJar(e.movie.id), affinityHint: e.reason || '' }))
      .join('');
    if (countEl) {
      const sortLabel = CATALOG_SORTS.find((s) => s.id === activeSort)?.label || '';
      const rand = store.getState().filters.randomness ?? DEFAULT_RANDOMNESS;
      const isSearching = query.trim().length >= 2;
      const extra = activeSort === 'for-us' ? ` (Aléatoire ${rand}%)` : '';
      countEl.textContent = isSearching
        ? `${entries.length} film${entries.length > 1 ? 's' : ''} pour « ${query} » · ${sortLabel}${extra}`
        : `${getCategoryObj().label} · ${entries.length} films · ${sortLabel}${extra}`;
    }
    updateLoaderFooter();
  }

  function updateLoaderFooter() {
    const sentinel = container.querySelector('#infinite-sentinel');
    if (!sentinel) return;
    const cat = getCategoryObj();
    if (cat.mode === 'local' || query.trim().length >= 2) {
      sentinel.innerHTML = '';
      return;
    }
    if (stream.loading) {
      sentinel.innerHTML = `<div class="infinite-loader"><span class="spinner-dot"></span> Chargement de nouveaux films…</div>`;
    } else if (stream.error) {
      sentinel.innerHTML = `<button type="button" id="infinite-retry-btn" class="btn btn-secondary">Réessayer</button>`;
      sentinel.querySelector('#infinite-retry-btn')?.addEventListener('click', loadNextInfinitePage);
    } else if (stream.hasMore) {
      sentinel.innerHTML = `<button type="button" id="infinite-more-btn" class="btn btn-ghost">Charger plus (${stream.items.length} affichés) ↓</button>`;
      sentinel.querySelector('#infinite-more-btn')?.addEventListener('click', loadNextInfinitePage);
    } else {
      sentinel.innerHTML = `<p class="lead-copy" style="text-align:center;font-size:0.84rem">Fin de cette catégorie (${stream.items.length} films) — utilisez la recherche pour accéder à tous les films recensés.</p>`;
    }
  }

  function attachInfiniteObserver() {
    disconnectObserver();
    const sentinel = container.querySelector('#infinite-sentinel');
    const cat = getCategoryObj();
    if (!sentinel || cat.mode === 'local' || query.trim().length >= 2 || typeof IntersectionObserver === 'undefined') {
      return;
    }
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadNextInfinitePage();
        }
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(sentinel);
  }

  async function runUniversalSearch(term) {
    const q = term.trim();
    if (q.length < 2) {
      searchResults = null;
      searching = false;
      render();
      return;
    }
    searching = true;
    store.incrementStat('searchesDone', 1);
    render();
    try {
      const results = await searchUniversalMovies(q);
      if (destroyed || query.trim() !== q) return;
      searchResults = results;
      searching = false;
      render();
    } catch {
      if (destroyed) return;
      searching = false;
      showToast('Recherche mondiale momentanément indisponible.');
      render();
    }
  }

  function resetStreamAndLoad() {
    stream.items = [];
    stream.skip = 0;
    stream.hasMore = true;
    stream.loading = false;
    stream.error = false;
    render();
    if (getCategoryObj().mode !== 'local') {
      loadNextInfinitePage();
    }
  }

  function switchCategory(catId) {
    activeCategory = catId;
    resetStreamAndLoad();
  }

  function switchSort(sortId) {
    const prevMode = getEffectiveFetchMode(getCategoryObj());
    activeSort = sortId;
    const nextMode = getEffectiveFetchMode(getCategoryObj());

    if (query.trim().length < 2 && prevMode !== nextMode && getCategoryObj().mode !== 'local') {
      resetStreamAndLoad();
      return;
    }

    render();
    if (query.trim().length < 2 && getCategoryObj().mode !== 'local' && stream.items.length < 60 && stream.hasMore && !stream.loading) {
      loadNextInfinitePage();
    }
  }

  function renderQuickDiaryShelf(watchedIds) {
    const candidates = QUICK_DIARY_IDS
      .map((id) => MOVIES.find((m) => m.id === id))
      .filter((m) => m && !watchedIds.has(m.id));
    if (candidates.length === 0) return '';

    return `
      <section class="diary-quick-shelf" aria-label="Ajout express de films déjà vus">
        <span class="eyebrow">Ajout express (1 clic)</span>
        <h2 class="section-heading" style="margin-top:8px;font-size:1.18rem">Cochez les films que vous avez déjà vus ensemble</h2>
        <p class="lead-copy" style="font-size:0.86rem">
          Plus votre Carnet Ciné est rempli, plus « Sélection pour ${escapeHtml(store.getState().couple.herName)} &amp; ${escapeHtml(store.getState().couple.hisName)} », Le Duel et Match Duo visent juste quand la jauge d'aléatoire est basse !
        </p>
        <div class="diary-quick-grid">
          ${candidates.map((m) => `
            <button type="button" class="diary-quick-card" data-quick-watch="${escapeHtml(m.id)}">
              <img src="${escapeHtml(getInitialPosterUrl(m))}" data-poster-id="${escapeHtml(m.id)}" alt="" loading="lazy" />
              <span class="diary-quick-card__info">
                <span class="diary-quick-card__title">${escapeHtml(m.title)}</span>
                <span class="diary-quick-card__meta">+ Déjà vu (★★★★★)</span>
              </span>
            </button>
          `).join('')}
        </div>
      </section>
    `;
  }

  function render() {
    disconnectObserver();
    const curState = store.getState();

    if (activeTab === 'diary') {
      const watched = curState.watched || [];
      const watchedIdSet = new Set(watched.map((w) => w.movieId));
      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">Historique · ${escapeHtml(curState.couple.herName)} &amp; ${escapeHtml(curState.couple.hisName)}</span>
              <h1 class="display-title" style="margin-top:8px">Carnet Ciné</h1>
              <p class="lead-copy">Tous les films vus ensemble — ils alimentent directement vos recommandations selon la jauge d'aléatoire.</p>
            </div>
            <div class="chip-row">
              <button type="button" class="filter-chip" data-exp-tab="catalog">Catalogue</button>
              <button type="button" class="filter-chip is-active" data-exp-tab="diary">Carnet Ciné (${watched.length})</button>
            </div>
          </div>

          ${watched.length === 0 ? `
            <div class="curtain-panel" style="margin-bottom:18px">
              <h2 class="section-heading">Votre carnet est encore vierge</h2>
              <p class="lead-copy" style="text-align:center">
                Cochez ci-dessous quelques films que vous avez déjà vus &amp; aimés, ou marquez n'importe quel film du Catalogue comme vu !
              </p>
            </div>
          ` : `
            <div class="podium-grid">
              ${watched.map((entry) => {
                const m = store.findMovieById(entry.movieId);
                const dateStr = new Date(entry.watchedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
                const herS = Number(entry.herStars ?? entry.stars ?? 5);
                const hisS = Number(entry.hisStars ?? entry.stars ?? 5);
                const hasDualNote = entry.herStars != null || entry.hisStars != null;
                return `
                  <article class="podium-card-wrap">
                    <div class="podium-rank">
                      <span class="podium-rank-label">Vu le ${escapeHtml(dateStr)}</span>
                      <div style="display:flex;gap:6px">
                        ${m ? `<button type="button" class="btn btn-secondary btn-sm" data-share-ticket="${escapeHtml(entry.movieId)}">🎟️ Partager</button>` : ''}
                        <button type="button" class="btn btn-ghost btn-sm" data-unwatch="${escapeHtml(entry.movieId)}">Retirer</button>
                      </div>
                    </div>
                    ${m ? renderPosterCardHTML(m, { inJar: store.isInJar(m.id), showEndTime: false }) : `<h3>${escapeHtml(entry.title)}</h3>`}
                    ${hasDualNote ? `
                      <div class="diary-dual-notes">
                        <span>${escapeHtml(curState.couple.herName)} : <strong>${'★'.repeat(herS)}</strong></span>
                        <span>${escapeHtml(curState.couple.hisName)} : <strong>${'★'.repeat(hisS)}</strong></span>
                      </div>
                    ` : ''}
                    ${entry.memoryNote ? `<p class="diary-memory-quote">« ${escapeHtml(entry.memoryNote)} »</p>` : ''}
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px">
                      <span style="font-size:0.82rem;color:var(--text-secondary)">Note globale :</span>
                      <div style="display:flex;gap:4px">
                        ${[1, 2, 3, 4, 5].map((s) => `
                          <button
                            type="button"
                            class="btn btn-ghost btn-sm"
                            style="min-height:30px;padding:0 8px;color:${s <= (entry.stars || 5) ? 'var(--accent-amber)' : 'var(--text-muted)'}"
                            data-rate-movie="${escapeHtml(entry.movieId)}"
                            data-rate-stars="${s}"
                            aria-label="Noter ${s} sur 5"
                          >★</button>
                        `).join('')}
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          `}

          ${renderQuickDiaryShelf(watchedIdSet)}
        </div>
      `;

      bindCommon();
      container.querySelectorAll('[data-share-ticket]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = store.findMovieById(btn.dataset.shareTicket);
          if (m && ctx.openShareTicket) ctx.openShareTicket(m);
        });
      });
      container.querySelectorAll('[data-unwatch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.unmarkWatched(btn.dataset.unwatch);
          showToast('Film retiré du Carnet Ciné.');
          render();
        });
      });
      container.querySelectorAll('[data-rate-movie]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.setWatchedStars(btn.dataset.rateMovie, Number(btn.dataset.rateStars));
          showToast('Note mise à jour — vos recommandations s\'affinent !');
          render();
        });
      });
      container.querySelectorAll('[data-quick-watch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = MOVIES.find((x) => x.id === btn.dataset.quickWatch);
          if (!m) return;
          store.markWatched(m, 5);
          showToast(`« ${m.title} » ajouté au Carnet Ciné (★★★★★) !`);
          render();
        });
      });
      return;
    }

    const cat = getCategoryObj();
    const isSearching = query.trim().length >= 2;
    const displayEntries = getCurrentDisplayEntries();
    const sortLabel = CATALOG_SORTS.find((s) => s.id === activeSort)?.label || '';
    const rand = curState.filters.randomness ?? DEFAULT_RANDOMNESS;
    const extra = activeSort === 'for-us' ? ` (Aléatoire ${rand}%)` : '';
    const headingText = isSearching
      ? (searching ? `Recherche pour « ${query} »…` : `${displayEntries.length} film${displayEntries.length > 1 ? 's' : ''} pour « ${query} » · ${sortLabel}${extra}`)
      : `${cat.label} · ${displayEntries.length} films · ${sortLabel}${extra}`;

    container.innerHTML = `
      <div class="view-enter">
        <div class="mood-header">
          <div>
            <span class="eyebrow">Base mondiale 100 % française · ${getInfiniteLoadedCount()}+ films en mémoire</span>
            <h1 class="display-title" style="margin-top:8px">Catalogue <em>Infini</em></h1>
            <p class="lead-copy">Tous les films recensés à trier selon vos goûts du Carnet Ciné ou vos envies du soir.</p>
          </div>
          <div class="chip-row">
            <button type="button" class="filter-chip is-active" data-exp-tab="catalog">Catalogue</button>
            <button type="button" class="filter-chip" data-exp-tab="diary">Carnet Ciné (${curState.watched.length})</button>
          </div>
        </div>

        <form id="exp-search-form" class="search-bar">
          <div class="search-input-wrap">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="exp-search-input" class="search-input" type="search" value="${escapeHtml(query)}" placeholder="Rechercher n'importe quel film (ex. Titanic, Harry Potter, Shrek…)" autocomplete="off" />
          </div>
          ${isSearching ? `<button type="button" id="exp-clear-search" class="btn btn-ghost">Effacer</button>` : ''}
          <button type="submit" class="btn btn-primary" ${searching ? 'disabled' : ''}>
            ${searching ? '…' : 'Chercher'}
          </button>
        </form>

        ${!isSearching ? `
          <div class="jar-tabs" role="tablist" aria-label="Catégories du catalogue infini">
            ${INFINITE_CATEGORIES.map((c) => `
              <button type="button" role="tab" aria-selected="${activeCategory === c.id}" class="filter-chip ${activeCategory === c.id ? 'is-active' : ''}" data-inf-cat="${c.id}">
                ${escapeHtml(c.label)}
              </button>
            `).join('')}
          </div>
        ` : ''}

        <!-- Rich Catalogue Sort System -->
        <div class="sort-toolbar" role="group" aria-label="Trier les films">
          <span class="sort-toolbar__label">Trier par</span>
          <div class="sort-pills-row">
            ${CATALOG_SORTS.map((s) => `
              <button type="button" class="sort-pill ${activeSort === s.id ? 'is-active' : ''}" data-cat-sort="${s.id}" aria-pressed="${activeSort === s.id}">
                ${escapeHtml(s.label)}
              </button>
            `).join('')}
          </div>
        </div>

        <section>
          <h2 id="explorer-grid-heading" class="section-heading" style="font-size:1.15rem">${escapeHtml(headingText)}</h2>
          ${searching && displayEntries.length === 0 ? `
            <div class="infinite-loader" style="padding:36px 0"><span class="spinner-dot"></span> Exploration de la base cinéma mondiale…</div>
          ` : displayEntries.length === 0 && !stream.loading ? `
            <p class="lead-copy">Aucun résultat pour le moment. Essayez un autre titre ou changez de catégorie.</p>
          ` : `
            <div id="explorer-catalog-grid" class="catalog-grid">
              ${displayEntries.map((e) => renderPosterCardHTML(e.movie, { inJar: store.isInJar(e.movie.id), affinityHint: e.reason || '' })).join('')}
            </div>
          `}
          <div id="infinite-sentinel" class="infinite-sentinel"></div>
        </section>
      </div>
    `;

    bindCommon();
    updateLoaderFooter();
    attachInfiniteObserver();

    const inp = container.querySelector('#exp-search-input');
    if (inp) {
      inp.addEventListener('input', (e) => {
        query = e.target.value;
        if (debounceTimer) clearTimeout(debounceTimer);
        if (query.trim().length < 2) {
          searchResults = null;
          searching = false;
          render();
          const fresh = container.querySelector('#exp-search-input');
          if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
          return;
        }
        debounceTimer = setTimeout(() => runUniversalSearch(query), 340);
      });
    }

    container.querySelector('#exp-clear-search')?.addEventListener('click', () => {
      query = '';
      searchResults = null;
      searching = false;
      render();
    });

    container.querySelector('#exp-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (debounceTimer) clearTimeout(debounceTimer);
      runUniversalSearch(query);
    });

    container.querySelectorAll('[data-inf-cat]').forEach((btn) => {
      btn.addEventListener('click', () => switchCategory(btn.dataset.infCat));
    });

    container.querySelectorAll('[data-cat-sort]').forEach((btn) => {
      btn.addEventListener('click', () => switchSort(btn.dataset.catSort));
    });
  }

  function bindCommon() {
    container.querySelectorAll('[data-exp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.expTab;
        render();
        if (activeTab === 'catalog' && stream.items.length === 0 && getCategoryObj().mode !== 'local') {
          loadNextInfinitePage();
        }
      });
    });
  }

  render();
  if (activeTab === 'catalog') {
    loadNextInfinitePage();
  }

  return () => {
    destroyed = true;
    disconnectObserver();
    if (debounceTimer) clearTimeout(debounceTimer);
  };
}
