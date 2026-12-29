// ============================================================================
// CinéDuo — Vue Explorer : Catalogue Infini Mondial (Infinite Scroll) + Carnet Ciné
// ============================================================================

import {
  INFINITE_CATEGORIES,
  fetchInfinitePage,
  getInfiniteLoadedCount,
  searchUniversalMovies
} from '../services/infiniteCatalog.js';
import { getFilteredMovies } from '../services/state.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

export function renderExplorerView(container, ctx) {
  const { state, filteredMovies, store, showToast } = ctx;

  let activeTab = 'catalog'; // 'catalog' | 'diary'
  const topCat = Array.isArray(state.filters.categories) && state.filters.categories.length === 1
    ? state.filters.categories[0]
    : null;
  let activeCategory = topCat && INFINITE_CATEGORIES.some((c) => c.id === topCat) ? topCat : 'popular';
  let query = '';
  let searchResults = null; // null when not searching, array when searching
  let searching = false;
  let debounceTimer = null;

  // Infinite scroll state per category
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

  async function loadNextInfinitePage() {
    const cat = getCategoryObj();
    if (cat.mode === 'local' || stream.loading || !stream.hasMore) return;
    stream.loading = true;
    stream.error = false;
    updateLoaderFooter();

    try {
      const page = await fetchInfinitePage({
        mode: cat.mode,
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
      appendItemsOrRender(fresh);
    } catch {
      if (destroyed) return;
      stream.loading = false;
      stream.error = true;
      updateLoaderFooter();
    }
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
      sentinel.innerHTML = `<div class="infinite-loader"><span class="spinner-dot"></span> Chargement de nouveaux films du catalogue mondial…</div>`;
    } else if (stream.error) {
      sentinel.innerHTML = `<button type="button" id="infinite-retry-btn" class="btn btn-secondary">Réessayer de charger la suite</button>`;
      sentinel.querySelector('#infinite-retry-btn')?.addEventListener('click', loadNextInfinitePage);
    } else if (stream.hasMore) {
      sentinel.innerHTML = `<button type="button" id="infinite-more-btn" class="btn btn-ghost">Charger plus de films (${stream.items.length} affichés) ↓</button>`;
      sentinel.querySelector('#infinite-more-btn')?.addEventListener('click', loadNextInfinitePage);
    } else {
      sentinel.innerHTML = `<p class="lead-copy" style="text-align:center;font-size:0.86rem">Fin de cette catégorie (${stream.items.length} films) — utilisez la recherche pour accéder à n'importe quel film recensé !</p>`;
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

  function appendItemsOrRender(fresh) {
    const grid = container.querySelector('#explorer-catalog-grid');
    const countEl = container.querySelector('#explorer-grid-heading');
    if (!grid || fresh.length === 0) {
      render();
      return;
    }
    const { movies: filteredFresh } = getFilteredMovies(fresh, store.getState(), new Date(), { allowUnknownPlatforms: true });
    if (filteredFresh.length > 0) {
      grid.insertAdjacentHTML(
        'beforeend',
        filteredFresh.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')
      );
    }
    const totalShown = grid.children.length;
    if (countEl) {
      countEl.textContent = `${getCategoryObj().label} · ${totalShown} films chargés (défilez à l'infini)`;
    }
    updateLoaderFooter();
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

  function switchCategory(catId) {
    activeCategory = catId;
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

  function render() {
    disconnectObserver();

    if (activeTab === 'diary') {
      const watched = state.watched || [];
      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">♥ Historique ${escapeHtml(state.couple.herName)} &amp; ${escapeHtml(state.couple.hisName)}</span>
              <h1 class="display-title" style="margin-top:8px">Notre Carnet Ciné</h1>
              <p class="lead-copy">Tous les films que vous avez marqués comme vus (automatiquement masqués des prochains tirages).</p>
            </div>
            <div class="chip-row">
              <button type="button" class="filter-chip" data-exp-tab="catalog">🌍 Catalogue Infini</button>
              <button type="button" class="filter-chip is-active" data-exp-tab="diary">Carnet Ciné (${watched.length})</button>
            </div>
          </div>

          ${watched.length === 0 ? `
            <div class="curtain-panel">
              <h2 class="section-heading">Votre carnet est encore vierge</h2>
              <p class="lead-copy" style="text-align:center">
                Dès que vous cliquez sur « On regarde ça ! » ou « Marquer comme vu », le film s'enregistre ici avec votre note complice.
              </p>
              <button type="button" class="btn btn-primary" data-exp-tab="catalog">Explorer le catalogue infini</button>
            </div>
          ` : `
            <div class="podium-grid">
              ${watched.map((entry) => {
                const m = store.findMovieById(entry.movieId);
                const dateStr = new Date(entry.watchedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
                return `
                  <article class="podium-card-wrap">
                    <div class="podium-rank">
                      <span class="podium-rank-label">Vu le ${escapeHtml(dateStr)}</span>
                      <button type="button" class="btn btn-ghost btn-sm" data-unwatch="${escapeHtml(entry.movieId)}">Remettre en jeu</button>
                    </div>
                    ${m ? renderPosterCardHTML(m, { inJar: store.isInJar(m.id), showEndTime: false }) : `<h3>${escapeHtml(entry.title)}</h3>`}
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px">
                      <span style="font-size:0.82rem;color:var(--text-secondary)">Votre note :</span>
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
        </div>
      `;

      bindCommon();
      container.querySelectorAll('[data-unwatch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.unmarkWatched(btn.dataset.unwatch);
          showToast('Film remis dans les propositions !');
          render();
        });
      });
      container.querySelectorAll('[data-rate-movie]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.setWatchedStars(btn.dataset.rateMovie, Number(btn.dataset.rateStars));
          render();
        });
      });
      return;
    }

    const cat = getCategoryObj();
    const isSearching = query.trim().length >= 2;
    let displayList = [];
    let headingText = '';

    if (isSearching) {
      displayList = Array.isArray(searchResults) ? searchResults : [];
      headingText = searching
        ? `Recherche dans tous les films recensés pour « ${query} »…`
        : `${displayList.length} film${displayList.length > 1 ? 's' : ''} trouvé${displayList.length > 1 ? 's' : ''} pour « ${query} »`;
    } else if (cat.mode === 'local') {
      displayList = filteredMovies;
      headingText = `Sélection CinéDuo FR · ${displayList.length} pépites`;
    } else {
      displayList = getFilteredMovies(stream.items, store.getState(), new Date(), {
        allowUnknownPlatforms: true,
        ignoreCategoryFilter: activeCategory !== 'popular' && activeCategory !== 'top-rated'
      }).movies;
      headingText = `${cat.label} · ${displayList.length} films chargés (défilez à l'infini)`;
    }

    container.innerHTML = `
      <div class="view-enter">
        <div class="mood-header">
          <div>
            <span class="eyebrow">🌍 Base mondiale 100 % française · ${getInfiniteLoadedCount()}+ films chargés</span>
            <h1 class="display-title" style="margin-top:8px">Le <em>Catalogue</em></h1>
            <p class="lead-copy">Tous les films recensés à portée de scroll ou de recherche, avec résumés en français, vraies affiches HD et bandes-annonces intégrées.</p>
          </div>
          <div class="chip-row">
            <button type="button" class="filter-chip is-active" data-exp-tab="catalog">🌍 Catalogue Infini</button>
            <button type="button" class="filter-chip" data-exp-tab="diary">Carnet Ciné (${state.watched.length})</button>
          </div>
        </div>

        <form id="exp-search-form" class="search-bar">
          <div class="search-input-wrap">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="exp-search-input" class="search-input" type="search" value="${escapeHtml(query)}" placeholder="Tapez N'IMPORTE QUEL film au monde (ex. Titanic, Harry Potter, Oldboy, Shrek…)" autocomplete="off" />
          </div>
          ${isSearching ? `<button type="button" id="exp-clear-search" class="btn btn-ghost">Effacer</button>` : ''}
          <button type="submit" class="btn btn-primary" ${searching ? 'disabled' : ''}>
            ${searching ? 'Recherche…' : 'Chercher'}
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

        <section>
          <h2 id="explorer-grid-heading" class="section-heading" style="font-size:1.3rem">${escapeHtml(headingText)}</h2>
          ${searching && displayList.length === 0 ? `
            <div class="infinite-loader" style="padding:36px 0"><span class="spinner-dot"></span> Exploration de la base cinéma mondiale…</div>
          ` : displayList.length === 0 && !stream.loading ? `
            <p class="lead-copy">Aucun résultat pour le moment. Essayez un autre mot-clé ou changez de catégorie !</p>
          ` : `
            <div id="explorer-catalog-grid" class="catalog-grid">
              ${displayList.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')}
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

    const clearBtn = container.querySelector('#exp-clear-search');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        query = '';
        searchResults = null;
        searching = false;
        render();
      });
    }

    const form = container.querySelector('#exp-search-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (debounceTimer) clearTimeout(debounceTimer);
        runUniversalSearch(query);
      });
    }

    container.querySelectorAll('[data-inf-cat]').forEach((btn) => {
      btn.addEventListener('click', () => switchCategory(btn.dataset.infCat));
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
  loadNextInfinitePage();

  return () => {
    destroyed = true;
    disconnectObserver();
    if (debounceTimer) clearTimeout(debounceTimer);
  };
}
