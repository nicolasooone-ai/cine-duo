// ============================================================================
// CinéDuo — Vue Accueil ("Hub du Soir" : Choisir sa façon de choisir)
// ============================================================================

import { computeEndTime, formatDuration } from '../data/movies.js';
import { hydrateMovieList } from '../services/posterService.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

function pickFeatured(pool) {
  const preferredIds = ['about-time', 'knives-out', 'your-name', 'grand-budapest-hotel', 'interstellar', 'la-la-land'];
  const picked = [];
  for (const id of preferredIds) {
    const found = pool.find((m) => m.id === id);
    if (found) picked.push(found);
    if (picked.length === 3) break;
  }
  for (const m of pool) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === m.id)) picked.push(m);
  }
  return picked;
}

export function renderHubView(container, ctx) {
  const { state, filteredMovies, store, navigate, openMovieModal, celebrateMovie, openFilters } = ctx;
  const { herName, hisName } = state.couple;
  const pool = filteredMovies.length >= 3 ? filteredMovies : store.getAllKnownMovies();
  const featured = pickFeatured(pool);

  // Pick 6 varied flash picks rotated softly by hour/day
  const seed = new Date().getDate() + new Date().getHours();
  const flashPicks = [...pool]
    .sort((a, b) => ((a.id.charCodeAt(0) * 17 + seed) % 31) - ((b.id.charCodeAt(0) * 17 + seed) % 31))
    .slice(0, 6);

  hydrateMovieList([...featured, ...flashPicks]);

  const greetingTarget = herName === 'Elle' ? 'ce soir' : `à ${herName} ce soir`;
  const jarCount = state.jars.length;
  const watchedCount = state.watched.length;

  container.innerHTML = `
    <div class="view-enter">
      <section class="hub-hero">
        <div>
          <span class="eyebrow">✦ Zéro scroll infini · Séance ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
          <h1 class="display-title">Qu'est-ce qui ferait plaisir <em>${escapeHtml(greetingTarget)}</em> ?</h1>
          <p class="lead-copy">
            Finies les 45 minutes à parcourir Netflix sans rien lancer. Choisissez votre jeu du soir ci-dessous — en moins de 30 secondes, votre film est prêt avec son heure exacte de fin.
          </p>
          <div class="hub-hero__actions">
            <button type="button" class="btn btn-primary btn-lg" data-route="mood">
              Diagnostic 3 clics →
            </button>
            <button type="button" id="hub-instant-pick" class="btn btn-secondary btn-lg">
              Surprise immédiate ✦
            </button>
            <button type="button" id="hub-open-filters" class="btn btn-ghost">
              Régler nos plateformes
            </button>
          </div>
          <div class="hub-stats-row">
            <div class="hub-stat">
              <strong>${filteredMovies.length}</strong>
              <span>films prêts ce soir</span>
            </div>
            <div class="hub-stat">
              <strong>${jarCount}</strong>
              <span>pépites dans vos bocaux</span>
            </div>
            <div class="hub-stat">
              <strong>${store.canUseVetoTonight() ? '1 / 1' : '0 / 1'}</strong>
              <span>jeton Veto disponible</span>
            </div>
            <div class="hub-stat">
              <strong>${watchedCount}</strong>
              <span>séances dans votre carnet</span>
            </div>
          </div>
        </div>

        <div class="hero-fan-stage" aria-label="Sélection cinéma en relief">
          <div class="hero-fan">
            ${featured[0] ? `<div class="hero-fan__card hero-fan__card--left">${renderPosterCardHTML(featured[0], { showJarBtn: false, compact: true })}</div>` : ''}
            ${featured[1] ? `<div class="hero-fan__card hero-fan__card--center">${renderPosterCardHTML(featured[1], { showJarBtn: false, compact: true })}</div>` : ''}
            ${featured[2] ? `<div class="hero-fan__card hero-fan__card--right">${renderPosterCardHTML(featured[2], { showJarBtn: false, compact: true })}</div>` : ''}
          </div>
        </div>
      </section>

      <section aria-label="Choisir votre mode ce soir">
        <div class="hub-section__head">
          <div>
            <h2 class="section-heading">Choisissez votre façon de décider ce soir</h2>
            <p class="lead-copy">Quatre ambiances de jeu différentes pour varier chaque soirée.</p>
          </div>
        </div>

        <div class="mode-grid">
          <button type="button" class="mode-card" data-route="mood" data-tilt3d data-tilt-max="7">
            <div class="mode-card__surface">
              <div class="mode-card__top">
                <span class="mode-card__icon" style="--mode-color: var(--accent-amber);">
                  <svg class="icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M19 3v4"/><path d="M21 5h-4"/></svg>
                </span>
                <span class="mode-card__tag">~15 sec</span>
              </div>
              <h3 class="mode-card__title">Mood Picker 3 clics</h3>
              <p class="mode-card__desc">
                Énergie du soir, durée idéale et style : un podium 3D de 3 pépites sur-mesure + le bouton « Tranche pour nous ».
              </p>
              <span class="mode-card__cta">Lancer le diagnostic →</span>
            </div>
          </button>

          <button type="button" class="mode-card" data-route="duel" data-tilt3d data-tilt-max="7">
            <div class="mode-card__surface">
              <div class="mode-card__top">
                <span class="mode-card__icon" style="--mode-color: var(--accent-coral);">
                  <svg class="icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
                </span>
                <span class="mode-card__tag">8 films · 7 duels</span>
              </div>
              <h3 class="mode-card__title">Tournoi Express 1v1</h3>
              <p class="mode-card__desc">
                L'arme ultime contre l'indécision : choisissez à l'instinct en face-à-face jusqu'à la grande finale.
              </p>
              <span class="mode-card__cta">Ouvrir l'arène →</span>
            </div>
          </button>

          <button type="button" class="mode-card" data-route="swipe" data-tilt3d data-tilt-max="7">
            <div class="mode-card__surface">
              <div class="mode-card__top">
                <span class="mode-card__icon" style="--mode-color: var(--accent-rose);">
                  <svg class="icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="12" height="16" rx="2"/><path d="M16 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8"/></svg>
                </span>
                <span class="mode-card__tag">À deux · Match !</span>
              </div>
              <h3 class="mode-card__title">Swipe Duo</h3>
              <p class="mode-card__desc">
                Chacun swipe les mêmes 10 films sur le même écran ou sur vos 2 téléphones via un lien instantané.
              </p>
              <span class="mode-card__cta">Démarrer un Swipe Duo →</span>
            </div>
          </button>

          <button type="button" class="mode-card" data-route="jars" data-tilt3d data-tilt-max="7">
            <div class="mode-card__surface">
              <div class="mode-card__top">
                <span class="mode-card__icon" style="--mode-color: var(--accent-mint);">
                  <svg class="icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M3 12h18"/></svg>
                </span>
                <span class="mode-card__tag">Roue 3D · 1 Veto</span>
              </div>
              <h3 class="mode-card__title">Bocaux à Envies 3D</h3>
              <p class="mode-card__desc">
                Votre watchlist rangée par envies, tirée au sort dans un carrousel cylindrique 3D avec un seul jeton Veto.
              </p>
              <span class="mode-card__cta">Faire tourner le bocal →</span>
            </div>
          </button>
        </div>
      </section>

      <section class="hub-section" aria-label="Pépites prêtes ce soir">
        <div class="hub-section__head">
          <div>
            <h2 class="section-heading">Idées flash pour tout de suite</h2>
            <p class="lead-copy">Cliquer sur une affiche ouvre le pitch, les plateformes et la bande-annonce.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-route="explorer">Tout explorer →</button>
        </div>
        <div class="flash-strip">
          ${flashPicks.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')}
        </div>
      </section>

      ${state.watched.length > 0 ? `
        <section class="hub-section" aria-label="Vos dernières séances">
          <div class="hub-section__head">
            <div>
              <h2 class="section-heading">Vos dernières séances ciné</h2>
              <p class="lead-copy">Retrouvez tout votre carnet dans l'onglet Explorer.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-route="explorer">Voir le carnet (${state.watched.length})</button>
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

  const instantBtn = container.querySelector('#hub-instant-pick');
  if (instantBtn) {
    instantBtn.addEventListener('click', () => {
      const source = filteredMovies.length > 0 ? filteredMovies : store.getAllKnownMovies();
      const pick = source[Math.floor(Math.random() * source.length)];
      if (pick) openMovieModal(pick);
    });
  }

  const filterBtn = container.querySelector('#hub-open-filters');
  if (filterBtn) {
    filterBtn.addEventListener('click', () => openFilters());
  }

  return () => {};
}
