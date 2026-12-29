// ============================================================================
// CinéDuo — Mode "Match Duo" (Sculptural Setup + Swipe 3D + Filtres Globaux)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js';
import { getInitialPosterUrl } from '../services/posterService.js';
import { fetchMovieById, getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js';
import { getFilteredMovies } from '../services/state.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function encodeDuoPayload({ p1Name, movieIds, votes }) {
  const packed = {
    v: 1,
    n: String(p1Name || 'Cassandre').slice(0, 20),
    ids: movieIds,
    r: movieIds.map((id) => votes[id] || 0)
  };
  return utf8ToBase64Url(JSON.stringify(packed));
}

export function decodeDuoPayload(encoded) {
  try {
    if (!encoded) return null;
    const raw = base64UrlToUtf8(encoded);
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.ids) || !Array.isArray(parsed.r) || parsed.ids.length !== parsed.r.length) {
      return null;
    }
    const votes = {};
    parsed.ids.forEach((id, i) => {
      votes[id] = Number(parsed.r[i]) || 0;
    });
    return {
      p1Name: parsed.n || 'Cassandre',
      movieIds: parsed.ids,
      votes
    };
  } catch {
    return null;
  }
}

export function computeDuoMatches(movies, votes1, votes2) {
  const matches = [];
  const nearMisses = [];

  for (const movie of movies) {
    const v1 = votes1[movie.id] || 0;
    const v2 = votes2[movie.id] || 0;
    if (v1 > 0 && v2 > 0) {
      matches.push({ movie, v1, v2, score: v1 + v2 });
    } else if (v1 > 0 || v2 > 0) {
      nearMisses.push({ movie, v1, v2, score: v1 + v2 });
    }
  }

  matches.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));
  nearMisses.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));

  return {
    matches,
    compromises: nearMisses.slice(0, 3)
  };
}

function shuffle(arr) {
  const c = [...arr];
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c;
}

export function renderSwipeDuoView(container, ctx) {
  const { state, filteredMovies, store, celebrateMovie, showToast, openFilters, incomingDuoPayload, clearIncomingDuo } = ctx;
  const { herName, hisName } = state.couple;

  const session = {
    phase: 'setup', // 'setup' | 'loading' | 'p1' | 'handoff' | 'p2' | 'results'
    playMode: 'same-screen',
    deckSize: 10,
    useInfinite: true,
    p1Name: herName,
    p2Name: hisName,
    deck: [],
    p2Deck: [],
    index: 0,
    votes1: {},
    votes2: {},
    history: []
  };

  let cleanupDrag = null;
  let destroyed = false;

  async function hydrateIncomingDuo(payload) {
    session.phase = 'loading';
    session.p1Name = payload.p1Name || herName;
    session.p2Name = hisName === session.p1Name ? 'Nicolas' : hisName;
    render();

    const resolved = await Promise.all(
      payload.movieIds.map(async (id) => store.findMovieById(id) || await fetchMovieById(id))
    );
    if (destroyed) return;

    const validDeck = resolved.filter(Boolean);
    if (validDeck.length >= 2) {
      session.playMode = 'two-phones';
      session.deck = validDeck;
      session.p2Deck = shuffle(validDeck);
      session.votes1 = payload.votes;
      session.votes2 = {};
      session.index = 0;
      session.phase = 'p2';
      if (clearIncomingDuo) clearIncomingDuo();
    } else {
      session.phase = 'setup';
      showToast('Impossible de charger la sélection du lien Duo.');
    }
    render();
  }

  async function startSwipe(playMode, deckSize = session.deckSize) {
    const activeCats = store.getState().filters.categories || [];
    if (session.useInfinite) {
      session.phase = 'loading';
      render();
      const catToWarm = activeCats.length > 0 ? activeCats[Math.floor(Math.random() * activeCats.length)] : null;
      await loadFreshInfinitePool(catToWarm);
      if (destroyed) return;
    }

    const rawPool = session.useInfinite
      ? getFilteredMovies(getAllInfiniteMovies(), store.getState(), new Date(), { allowUnknownPlatforms: true }).movies
      : filteredMovies;

    if (rawPool.length < 2) {
      session.phase = 'setup';
      showToast('Pas assez de films avec ces filtres — élargissez vos filtres en haut.');
      render();
      return;
    }

    const deck = shuffle(rawPool).slice(0, Math.min(deckSize, rawPool.length));

    session.playMode = playMode;
    session.p1Name = state.couple.herName;
    session.p2Name = state.couple.hisName;
    session.deck = deck;
    session.p2Deck = shuffle(deck);
    session.votes1 = {};
    session.votes2 = {};
    session.history = [];
    session.index = 0;
    session.phase = 'p1';
    render();
  }

  function currentDeck() {
    return session.phase === 'p1' ? session.deck : session.p2Deck;
  }

  function currentVotes() {
    return session.phase === 'p1' ? session.votes1 : session.votes2;
  }

  function commitSwipe(voteValue) {
    const deck = currentDeck();
    const movie = deck[session.index];
    if (!movie) return;

    const votes = currentVotes();
    votes[movie.id] = voteValue;
    session.history.push({ movieId: movie.id, index: session.index });
    session.index += 1;

    if (session.index >= deck.length) {
      if (session.phase === 'p1') {
        session.phase = 'handoff';
        session.history = [];
      } else {
        session.phase = 'results';
      }
    }
    render();
  }

  function undoSwipe() {
    if (session.history.length === 0) return;
    const prev = session.history.pop();
    delete currentVotes()[prev.movieId];
    session.index = prev.index;
    render();
  }

  function animateCardExit(voteValue) {
    const topCard = container.querySelector('.swipe-card-3d.is-top');
    if (!topCard) {
      commitSwipe(voteValue);
      return;
    }
    topCard.classList.remove('is-dragging');
    const tx = voteValue === 0 ? -460 : (voteValue === 1 ? 460 : 0);
    const ty = voteValue === 2 ? -480 : 40;
    const rz = voteValue === 0 ? -24 : (voteValue === 1 ? 24 : 0);
    topCard.style.transition = 'transform 0.32s cubic-bezier(0.22,1,0.36,1), opacity 0.28s ease';
    topCard.style.transform = `translate3d(${tx}px, ${ty}px, 60px) rotateZ(${rz}deg)`;
    topCard.style.opacity = '0';
    setTimeout(() => commitSwipe(voteValue), 250);
  }

  function attachDragPhysics() {
    if (cleanupDrag) {
      cleanupDrag();
      cleanupDrag = null;
    }
    const card = container.querySelector('.swipe-card-3d.is-top');
    if (!card) return;

    const stampYes = card.querySelector('.swipe-stamp--yes');
    const stampNo = card.querySelector('.swipe-stamp--no');
    const stampSuper = card.querySelector('.swipe-stamp--super');
    const reactiveAura = container.querySelector('#swipe-reactive-aura');

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dy = 0;

    function onDown(e) {
      if (e.target.closest('button')) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dy = 0;
      card.classList.add('is-dragging');
      if (card.setPointerCapture) {
        try { card.setPointerCapture(e.pointerId); } catch { /* noop */ }
      }
    }

    function onMove(e) {
      if (!dragging) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      const rotZ = Math.max(-22, Math.min(22, dx * 0.08));
      const rotY = Math.max(-16, Math.min(16, dx * 0.05));
      const rotX = Math.max(-10, Math.min(10, -dy * 0.04));
      card.style.transform = `translate3d(${dx}px, ${dy}px, 20px) rotateZ(${rotZ}deg) rotateY(${rotY}deg) rotateX(${rotX}deg)`;

      const yesAlpha = Math.min(1, Math.max(0, (dx - 25) / 85));
      const noAlpha = Math.min(1, Math.max(0, (-dx - 25) / 85));
      const superAlpha = Math.min(1, Math.max(0, (-dy - 35) / 80)) * (1 - Math.max(yesAlpha, noAlpha));
      if (stampYes) stampYes.style.opacity = String(yesAlpha);
      if (stampNo) stampNo.style.opacity = String(noAlpha);
      if (stampSuper) stampSuper.style.opacity = String(superAlpha);
      if (reactiveAura) {
        if (yesAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(114, 174, 148, 0.56), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.25 + yesAlpha * 0.55));
        } else if (noAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(204, 118, 128, 0.56), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.25 + noAlpha * 0.55));
        } else if (superAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(235, 178, 188, 0.68), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.28 + superAlpha * 0.6));
        } else {
          reactiveAura.style.setProperty('--swipe-aura-opacity', '0.24');
        }
      }
    }

    function onUp() {
      if (!dragging) return;
      dragging = false;
      card.classList.remove('is-dragging');

      if (dx > 92) animateCardExit(1);
      else if (dx < -92) animateCardExit(0);
      else if (dy < -95 && Math.abs(dx) < 85) animateCardExit(2);
      else {
        card.style.transform = '';
        if (stampYes) stampYes.style.opacity = '0';
        if (stampNo) stampNo.style.opacity = '0';
        if (stampSuper) stampSuper.style.opacity = '0';
        if (reactiveAura) reactiveAura.style.setProperty('--swipe-aura-opacity', '0.24');
      }
    }

    card.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    cleanupDrag = () => {
      card.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }

  function onKeyDown(e) {
    if (session.phase !== 'p1' && session.phase !== 'p2') return;
    if (document.querySelector('.modal-backdrop:not([hidden])')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); animateCardExit(0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); animateCardExit(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); animateCardExit(2); }
  }
  window.addEventListener('keydown', onKeyDown);

  function render() {
    if (cleanupDrag) { cleanupDrag(); cleanupDrag = null; }

    if (session.phase === 'loading') {
      container.innerHTML = `
        <div class="view-enter">
          <div class="curtain-panel">
            <div class="infinite-loader"><span class="spinner-dot"></span> Préparation de votre sélection cinéma…</div>
          </div>
        </div>
      `;
      return;
    }

    if (session.phase === 'setup') {
      const activeCats = store.getState().filters.categories || [];
      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">♥ Match Duo · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
              <h1 class="display-title">Comment voulez-vous <em>jouer</em> ?</h1>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <div class="swipe-size-switch" role="group" aria-label="Nombre de films">
                <button type="button" class="swipe-size-btn ${session.deckSize === 8 ? 'is-active' : ''}" data-set-deck="8">8 films</button>
                <button type="button" class="swipe-size-btn ${session.deckSize === 10 ? 'is-active' : ''}" data-set-deck="10">10 films</button>
              </div>
              <button type="button" id="swipe-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
                <span class="chip-dot"></span>${session.useInfinite ? '🌍 Catalogue Infini' : '💎 Sélection FR'}
              </button>
            </div>
          </div>

          ${activeCats.length > 0 ? `
            <div class="inline-banner">
              <span>Catégories filtrées actives : <strong>${activeCats.map((c) => MOOD_META[c]?.label || c).join(', ')}</strong></span>
              <button type="button" id="swipe-open-filters" class="btn btn-ghost btn-sm">Modifier</button>
            </div>
          ` : ''}

          <div class="swipe-choice-grid">
            <div class="swipe-choice-tile" style="--tile-aura: var(--aura-rose)" data-start-swipe="same-screen" role="button" tabindex="0">
              <div class="swipe-visual-icon" aria-hidden="true">
                <div class="mini-phone mini-phone--solo"></div>
              </div>
              <h2 class="swipe-choice-title">Sur le même écran</h2>
              <p class="swipe-choice-sub">Chacun son tour sur le canapé</p>
              <span class="btn btn-primary" style="margin-top:6px">Commencer →</span>
            </div>

            <div class="swipe-choice-tile" style="--tile-aura: var(--aura-amber)" data-start-swipe="two-phones" role="button" tabindex="0">
              <div class="swipe-visual-icon" aria-hidden="true">
                <div class="mini-phone mini-phone--left"></div>
                <span class="phone-pulse-dot"></span>
                <div class="mini-phone mini-phone--right"></div>
              </div>
              <h2 class="swipe-choice-title">Deux téléphones</h2>
              <p class="swipe-choice-sub">Via un lien secret à partager</p>
              <span class="btn btn-secondary" style="margin-top:6px">Créer le lien →</span>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#swipe-open-filters')?.addEventListener('click', () => openFilters());
      container.querySelector('#swipe-toggle-infinite').addEventListener('click', () => {
        session.useInfinite = !session.useInfinite;
        render();
      });
      container.querySelectorAll('[data-set-deck]').forEach((btn) => {
        btn.addEventListener('click', () => {
          session.deckSize = Number(btn.dataset.setDeck) || 10;
          render();
        });
      });
      container.querySelectorAll('[data-start-swipe]').forEach((tile) => {
        tile.addEventListener('click', () => startSwipe(tile.dataset.startSwipe, session.deckSize));
        tile.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            startSwipe(tile.dataset.startSwipe, session.deckSize);
          }
        });
      });
      return;
    }

    if (session.phase === 'handoff') {
      const payload = encodeDuoPayload({
        p1Name: session.p1Name,
        movieIds: session.deck.map((m) => m.id),
        votes: session.votes1
      });
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const shareUrl = `${baseUrl}#duo=${payload}`;
      const yesCount = Object.values(session.votes1).filter((v) => v > 0).length;

      container.innerHTML = `
        <div class="view-enter">
          <div class="curtain-panel">
            <span class="eyebrow">✓ Manche de ${escapeHtml(session.p1Name)} terminée (${yesCount} oui)</span>
            <h1 class="section-heading">
              ${session.playMode === 'two-phones'
                ? `Envoyez ce lien à ${escapeHtml(session.p2Name)}`
                : `Passez l'écran à ${escapeHtml(session.p2Name)} !`}
            </h1>
            <p class="lead-copy" style="text-align:center">
              ${session.playMode === 'two-phones'
                ? `Les choix de ${escapeHtml(session.p1Name)} sont encodés dans ce lien secret.`
                : `Les choix de ${escapeHtml(session.p1Name)} sont cachés. À ${escapeHtml(session.p2Name)} de glisser les mêmes films !`}
            </p>

            ${session.playMode === 'two-phones' ? `
              <div class="share-link-box">
                <input id="duo-share-input" type="text" readonly value="${escapeHtml(shareUrl)}" aria-label="Lien Duo à partager" />
                <button type="button" id="duo-copy-btn" class="btn btn-primary btn-sm">Copier</button>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:8px">
                ${navigator.share ? `<button type="button" id="duo-native-share" class="btn btn-secondary">Partager</button>` : ''}
                <button type="button" id="duo-continue-here" class="btn btn-ghost">Continuer sur cet écran →</button>
              </div>
            ` : `
              <button type="button" id="duo-start-p2" class="btn btn-primary btn-lg" style="margin-top:8px">
                C'est parti pour ${escapeHtml(session.p2Name)} →
              </button>
            `}
          </div>
        </div>
      `;

      const startP2 = () => {
        session.phase = 'p2';
        session.index = 0;
        session.history = [];
        render();
      };

      const btnP2 = container.querySelector('#duo-start-p2') || container.querySelector('#duo-continue-here');
      if (btnP2) btnP2.addEventListener('click', startP2);

      const copyBtn = container.querySelector('#duo-copy-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            showToast('Lien Duo copié !');
          } catch {
            const inp = container.querySelector('#duo-share-input');
            if (inp) { inp.select(); document.execCommand('copy'); showToast('Lien copié !'); }
          }
        });
      }

      const nativeShare = container.querySelector('#duo-native-share');
      if (nativeShare && navigator.share) {
        nativeShare.addEventListener('click', () => {
          navigator.share({
            title: 'CinéDuo — Match Duo',
            text: `${session.p1Name} a terminé ses choix cinéma. À ton tour !`,
            url: shareUrl
          }).catch(() => {});
        });
      }
      return;
    }

    if (session.phase === 'results') {
      const { matches, compromises } = computeDuoMatches(session.deck, session.votes1, session.votes2);
      const hasMatches = matches.length > 0;

      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">${hasMatches ? `♥ ${matches.length} Match${matches.length > 1 ? 's' : ''} ce soir !` : '✦ Vos meilleurs compromis'}</span>
              <h1 class="display-title" style="margin-top:8px">
                ${hasMatches ? `C'est un <em>Match</em> entre ${escapeHtml(session.p1Name)} &amp; ${escapeHtml(session.p2Name)}` : 'Presque ! Voici les films les plus proches'}
              </h1>
            </div>
            <button type="button" id="swipe-new-round" class="btn btn-secondary">Rejouer</button>
          </div>

          <div class="podium-grid">
            ${(hasMatches ? matches.slice(0, 6) : compromises).map((item) => {
              const m = item.movie;
              const badge = item.score === 4
                ? '★★ Double Coup de cœur !'
                : item.score === 3
                  ? '★ Coup de cœur + Oui'
                  : hasMatches
                    ? '♥ Double Oui'
                    : (item.v1 > 0 ? `Aimé par ${session.p1Name}` : `Aimé par ${session.p2Name}`);
              const end = computeEndTime(m.duration).formatted;
              return `
                <article class="podium-card-wrap ${item.score >= 3 ? 'is-destiny-winner' : ''}">
                  <div class="podium-rank">
                    <span class="podium-rank-label">${escapeHtml(badge)}</span>
                    <span class="meta-pill meta-pill--accent" data-endtime-dur="${m.duration}">Fin ${end}</span>
                  </div>
                  ${renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })}
                  <p class="podium-why">${escapeHtml(m.whyTonight)}</p>
                  <div class="podium-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-swipe-watch="${escapeHtml(m.id)}">On lance celui-là !</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(m.id)}">Synopsis &amp; Trailer</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;

      container.querySelector('#swipe-new-round').addEventListener('click', () => {
        session.phase = 'setup';
        render();
      });
      container.querySelectorAll('[data-swipe-watch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = session.deck.find((x) => x.id === btn.dataset.swipeWatch);
          if (m) celebrateMovie(m, `Match validé par ${session.p1Name} & ${session.p2Name} !`);
        });
      });
      return;
    }

    const deck = currentDeck();
    const activePlayer = session.phase === 'p1' ? session.p1Name : session.p2Name;
    const visibleCards = deck.slice(session.index, session.index + 3);
    const remaining = deck.length - session.index;

    container.innerHTML = `
      <div class="view-enter">
        <div class="swipe-header">
          <div>
            <span class="eyebrow">Tour de ${escapeHtml(activePlayer)} · ${session.index + 1} / ${deck.length}</span>
            <h1 class="section-heading" style="margin-top:6px">Glissez ou cliquez à l'instinct</h1>
          </div>
          <button type="button" id="swipe-abort-btn" class="btn btn-ghost btn-sm">Changer de mode</button>
        </div>

        <div class="swipe-arena-wrap">
          <div id="swipe-reactive-aura" class="swipe-reactive-aura" aria-hidden="true"></div>
          <div class="swipe-arena-3d" aria-label="Pile de films à glisser">
            ${visibleCards.slice().reverse().map((movie, revIdx, arr) => {
              const depth = arr.length - 1 - revIdx;
              const isTop = depth === 0;
              const poster = getInitialPosterUrl(movie);
              const end = computeEndTime(movie.duration).formatted;
              return `
                <div class="swipe-card-3d ${isTop ? 'is-top' : ''}" style="--depth:${depth}">
                  <div class="swipe-card-3d__face">
                    <img class="poster-card__img" src="${escapeHtml(poster)}" data-poster-id="${escapeHtml(movie.id)}" alt="${escapeHtml(movie.title)}" draggable="false" />
                    <div class="poster-card__scrim"></div>
                  </div>
                  ${isTop ? `
                    <span class="swipe-stamp swipe-stamp--yes">OUI ♥</span>
                    <span class="swipe-stamp swipe-stamp--no">PASSER ✕</span>
                    <span class="swipe-stamp swipe-stamp--super">COUP DE CŒUR ★</span>
                    <button type="button" class="swipe-info-trigger" data-open-movie="${escapeHtml(movie.id)}">i · Synopsis &amp; Trailer</button>
                  ` : ''}
                  <div class="swipe-card-3d__info">
                    <div class="chip-row" style="margin-bottom:8px">
                      <span class="poster-score-pill">★ ${Number(movie.rating || 7.5).toFixed(1)}</span>
                      <span class="poster-endtime-pill">${formatDuration(movie.duration)} · Fin ${end}</span>
                    </div>
                    <h2 class="swipe-card-3d__title" data-movie-title-id="${escapeHtml(movie.id)}">${escapeHtml(movie.title)}</h2>
                    <p class="swipe-card-3d__why">${escapeHtml(movie.pitch)}</p>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="swipe-controls">
          <button type="button" id="swipe-undo" class="swipe-circle-btn swipe-circle-btn--sm" ${session.history.length === 0 ? 'disabled' : ''} title="Revenir en arrière" aria-label="Annuler">↺</button>
          <button type="button" id="swipe-no" class="swipe-circle-btn swipe-circle-btn--no" title="Passer (←)" aria-label="Passer">✕</button>
          <button type="button" id="swipe-super" class="swipe-circle-btn swipe-circle-btn--super" title="Coup de cœur (↑)" aria-label="Coup de cœur">★</button>
          <button type="button" id="swipe-yes" class="swipe-circle-btn swipe-circle-btn--yes" title="Oui ! (→)" aria-label="Oui">♥</button>
        </div>
        <p class="duel-keyboard-hint">${remaining} film${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''} · Cliquez sur <strong>i · Synopsis &amp; Trailer</strong> pour regarder la bande-annonce directement ici.</p>
      </div>
    `;

    container.querySelector('#swipe-abort-btn').addEventListener('click', () => { session.phase = 'setup'; render(); });
    container.querySelector('#swipe-undo').addEventListener('click', undoSwipe);
    container.querySelector('#swipe-no').addEventListener('click', () => animateCardExit(0));
    container.querySelector('#swipe-yes').addEventListener('click', () => animateCardExit(1));
    container.querySelector('#swipe-super').addEventListener('click', () => animateCardExit(2));

    attachDragPhysics();
  }

  if (incomingDuoPayload) {
    hydrateIncomingDuo(incomingDuoPayload);
  } else {
    render();
  }

  return () => {
    destroyed = true;
    window.removeEventListener('keydown', onKeyDown);
    if (cleanupDrag) cleanupDrag();
  };
}
