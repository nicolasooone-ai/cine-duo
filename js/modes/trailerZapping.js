// ============================================================================
// CinéDuo — Mode Zapping Bandes-Annonces Plein Écran (façon Reels / TikTok Ciné)
// Priorité MP4 VF Apple TV -> Fallback YouTube Embed API -> Aperçu Ken Burns FR
// Connecté aux Filtres du haut, au Carnet Ciné & à la Jauge d'Aléatoire (0–100%)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration, matchMovieCategory } from '../data/movies.js?v=12';
import {
  getInitialPosterUrl,
  getBackdropUrl,
  getYouTubeTrailerUrl,
  resolveTrailerMedia
} from '../services/posterService.js?v=12';
import {
  getAllInfiniteMovies,
  getMovieByAnyId,
  fetchMovieById,
  enrichMovieFullDetails,
  loadFreshInfinitePool
} from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import {
  buildTasteProfile,
  selectDeckWithRandomness,
  scoreMovieAffinity
} from '../services/recommendationEngine.js?v=12';
import { createLiveDuoRoom, generateRoomCode, normalizeRoomCode } from '../services/liveDuoSync.js?v=12';
import { escapeHtml, renderHeartIconSVG } from '../engine/tilt3d.js?v=12';

const KEN_BURNS_DURATION_MS = 9000;

const TWO_PHONES_MINI_SVG = `
<svg class="zap-duo-icon" viewBox="0 0 28 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g transform="translate(8 12) rotate(-18)">
    <rect x="-4.5" y="-8.5" width="9" height="17" rx="2.2" stroke="currentColor" stroke-width="1.8" fill="currentColor" fill-opacity="0.12"/>
    <line x1="-1.5" y1="5.5" x2="1.5" y2="5.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
  </g>
  <g transform="translate(20 12) rotate(18)">
    <rect x="-4.5" y="-8.5" width="9" height="17" rx="2.2" stroke="currentColor" stroke-width="1.8" fill="currentColor" fill-opacity="0.12"/>
    <line x1="-1.5" y1="5.5" x2="1.5" y2="5.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
  </g>
</svg>
`;

async function generateZapQrSvg(url) {
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm');
    const qrcode = mod.default || mod;
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ scalable: true, margin: 0 });
  } catch {
    return '';
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAnyModalOpen() {
  if (typeof document === 'undefined') return false;
  const ids = ['movie-modal', 'settings-modal', 'celebration-modal'];
  return ids.some((id) => {
    const el = document.getElementById(id);
    return el && !el.hidden;
  });
}

/**
 * Pure testable deck builder honoring global evening filters, optional quick category,
 * Carnet Ciné taste profile, and global randomness gauge (0% -> 100%).
 */
export function buildZappingDeck(allMovies, state, count = 20, quickCat = null) {
  const list = Array.isArray(allMovies) ? allMovies : [];
  if (list.length === 0) return [];

  const profile = buildTasteProfile(state, list);
  const effectiveState = quickCat === 'frisson'
    ? { ...state, filters: { ...state.filters, noHorror: false } }
    : state;

  let { movies: filtered } = getFilteredMovies(list, effectiveState, new Date(), {
    allowUnknownPlatforms: true,
    ignoreCategoryFilter: Boolean(quickCat)
  });

  if (quickCat) {
    const catMatched = filtered.filter((m) => matchMovieCategory(m, quickCat) >= 1);
    if (catMatched.length >= 3) {
      filtered = catMatched;
    } else {
      const relaxed = list.filter((m) => matchMovieCategory(m, quickCat) >= 1);
      if (relaxed.length > 0) filtered = relaxed;
    }
  }

  const candidates = filtered.length >= 3 ? filtered : list;
  return selectDeckWithRandomness(candidates, state, count, {
    profile,
    allKnownMovies: list
  });
}

export function renderZappingView(container, ctx) {
  const {
    state,
    store,
    openMovieModal,
    celebrateMovie,
    showToast,
    openFilters,
    registerTransientMovies,
    incomingZapRoomCode,
    clearIncomingZapRoomCode
  } = ctx;

  const { herName, hisName } = state.couple;
  const randomness = typeof state.filters.randomness === 'number'
    ? state.filters.randomness
    : DEFAULT_RANDOMNESS;

  let quickCat = null;
  let feed = [];
  let seenIds = new Set();
  const countedIds = new Set();
  let currentIndex = 0;

  let soundEnabled = true;
  let autoplayBlockedMute = false;
  let autoNext = true;
  let isFullscreen = false;
  let isPaused = false;
  let synopsisExpanded = false;
  let slideToken = 0;
  let isReplenishing = false;
  let lastWheelTs = 0;
  let tapTimer = null;
  let lastTapTs = 0;

  // 2-Phone Live Zapping Duo Room State (same code principle as Match Duo)
  let liveRoom = null;
  const duo = {
    panelOpen: false,
    active: false,
    role: 'host',
    roomCode: '',
    qrSvg: '',
    myName: herName,
    partnerName: hisName,
    partnerJoined: false,
    partnerIndex: 0,
    partnerVotes: {},
    myVotes: {},
    matches: [],
    announcedMatches: new Set(),
    liveMatchBanner: null,
    waitingDeck: false
  };

  let activeVideo = null;
  let activeIframe = null;
  let activeMediaKind = 'loading'; // 'video' | 'youtube' | 'kenburns' | 'loading'
  let kenBurnsStart = 0;
  let kenBurnsRemaining = KEN_BURNS_DURATION_MS;
  let kenBurnsRaf = null;
  let slideAnimTimer = null;
  let unmounted = false;

  function getProfile() {
    return buildTasteProfile(store.getState(), getAllInfiniteMovies());
  }

  function initFeed(cat = null) {
    quickCat = cat;
    const allKnown = getAllInfiniteMovies();
    const batch = buildZappingDeck(allKnown, store.getState(), 24, quickCat);
    feed = batch;
    seenIds = new Set(feed.map((m) => m.id));
    currentIndex = 0;
    registerTransientMovies(feed);
  }

  initFeed(null);

  function getZapShareUrl(code) {
    return `${window.location.origin}${window.location.pathname}#zaproom=${encodeURIComponent(code)}`;
  }

  function teardownZapDuoRoom() {
    if (liveRoom) {
      liveRoom.destroy();
      liveRoom = null;
    }
    duo.active = false;
    duo.roomCode = '';
    duo.qrSvg = '';
    duo.partnerJoined = false;
    duo.partnerIndex = 0;
    duo.partnerVotes = {};
    duo.myVotes = {};
    duo.matches = [];
    duo.announcedMatches.clear();
    duo.liveMatchBanner = null;
    duo.waitingDeck = false;
  }

  function syncDuoTopButtonAndBar() {
    const btn = container.querySelector('#zap-duo-btn');
    if (btn) {
      btn.classList.toggle('is-active', duo.active);
      btn.innerHTML = duo.active
        ? `<span class="live-pulse-dot" aria-hidden="true"></span>${TWO_PHONES_MINI_SVG}<span class="zap-duo-code-chip">${escapeHtml(duo.roomCode)}</span>`
        : `${TWO_PHONES_MINI_SVG}<span class="hide-sm">Duo</span>`;
    }

    const bar = container.querySelector('#zap-partner-bar');
    if (bar) {
      if (!duo.active) {
        bar.hidden = true;
        bar.innerHTML = '';
      } else {
        const partnerLikes = Object.values(duo.partnerVotes || {}).filter((v) => v > 0).length;
        bar.hidden = false;
        bar.innerHTML = `
          <span class="zap-partner-pill">
            <span class="live-pulse-dot" aria-hidden="true"></span>
            ${duo.partnerJoined
              ? `${escapeHtml(duo.partnerName)} · Reel #${duo.partnerIndex + 1} · ${partnerLikes} ♥`
              : `Salon <strong>${escapeHtml(duo.roomCode)}</strong> · En attente de ${escapeHtml(duo.partnerName)}…`}
          </span>
          <div style="display:flex;align-items:center;gap:6px">
            ${duo.matches.length > 0 ? `<span class="zap-badge zap-badge--affinity">💕 ${duo.matches.length} Match${duo.matches.length > 1 ? 's' : ''}</span>` : ''}
            <button type="button" id="zap-partner-open-panel" class="btn btn-ghost btn-sm" style="min-height:28px;padding:0 9px;font-size:0.74rem">Code ${escapeHtml(duo.roomCode)}</button>
          </div>
        `;
        bar.querySelector('#zap-partner-open-panel')?.addEventListener('click', () => {
          duo.panelOpen = true;
          pauseActiveMedia(true);
          renderDuoPanel();
        });
      }
    }

    renderLiveMatchSlot();
  }

  function renderLiveMatchSlot() {
    const slot = container.querySelector('#zap-live-match-slot');
    if (!slot) return;
    if (!duo.liveMatchBanner) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }
    const m = duo.liveMatchBanner;
    slot.hidden = false;
    slot.innerHTML = `
      <div class="duo-live-match-toast zap-live-match-banner">
        <img src="${escapeHtml(getInitialPosterUrl(m))}" data-poster-id="${escapeHtml(m.id)}" alt="" />
        <div class="duo-live-match-toast__info">
          <span class="duo-live-match-toast__tag">💕 MATCH ZAPPING EN DIRECT !</span>
          <span class="duo-live-match-toast__title">${escapeHtml(m.title)}</span>
        </div>
        <button type="button" id="zap-match-launch-btn" class="btn btn-primary btn-sm">🎬 Lancer !</button>
        <button type="button" id="zap-match-dismiss-btn" class="btn btn-ghost btn-sm" aria-label="Continuer à zapper">✕</button>
      </div>
    `;
    slot.querySelector('#zap-match-launch-btn')?.addEventListener('click', () => {
      pauseActiveMedia(true);
      if (isFullscreen) setFullscreen(false);
      liveRoom?.publishState({ chosenMovieId: m.id, index: currentIndex, votes: duo.myVotes });
      celebrateMovie(m, `Match Zapping en direct entre ${duo.myName} & ${duo.partnerName} !`);
    });
    slot.querySelector('#zap-match-dismiss-btn')?.addEventListener('click', () => {
      duo.liveMatchBanner = null;
      renderLiveMatchSlot();
    });
  }

  function checkZapDuoMatches() {
    if (!duo.active) return;
    for (const movie of feed) {
      if (duo.announcedMatches.has(movie.id)) continue;
      if ((duo.myVotes[movie.id] || 0) > 0 && (duo.partnerVotes[movie.id] || 0) > 0) {
        duo.announcedMatches.add(movie.id);
        duo.matches.unshift(movie);
        duo.liveMatchBanner = movie;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate([35, 45, 50]); } catch { /* noop */ }
        }
        store.incrementStat('matchesFound', 1);
        store.logActivity({
          type: 'match',
          title: `Match Zapping en direct : « ${movie.title} »`,
          detail: `${duo.myName} & ${duo.partnerName}`,
          movie
        });
        showToast(`💕 Match Zapping sur « ${movie.title} » !`);
        syncDuoTopButtonAndBar();
        if (duo.panelOpen) renderDuoPanel();
        break;
      }
    }
  }

  function publishZapDuoVote(movie, liked) {
    if (!duo.active || !liveRoom || !movie) return;
    duo.myVotes[movie.id] = liked ? 1 : 0;
    liveRoom.publishState({
      index: currentIndex,
      votes: duo.myVotes,
      deckIds: duo.role === 'host' ? feed.slice(0, 25).map((m) => m.id) : undefined
    });
    checkZapDuoMatches();
  }

  async function hydrateGuestZapDeck(deckIds) {
    if (!Array.isArray(deckIds) || deckIds.length === 0) return;
    const resolved = await Promise.all(
      deckIds.map(async (id) => store.findMovieById(id) || getMovieByAnyId(id) || await fetchMovieById(id))
    );
    if (unmounted) return;
    const valid = resolved.filter(Boolean);
    if (valid.length >= 2) {
      feed = valid;
      seenIds = new Set(valid.map((m) => m.id));
      currentIndex = 0;
      registerTransientMovies(valid);
      duo.waitingDeck = false;
      duo.panelOpen = false;
      renderDuoPanel();
      renderSlideContent(null);
      showToast(`Connecté au Zapping de ${duo.partnerName} (${valid.length} bandes-annonces) !`);
    }
  }

  function connectZapDuoRoom(role, rawCode) {
    const cleanCode = normalizeRoomCode(rawCode) || generateRoomCode(4);
    teardownZapDuoRoom();

    duo.active = true;
    duo.role = role;
    duo.roomCode = cleanCode;
    duo.myName = role === 'host' ? herName : hisName;
    duo.partnerName = role === 'host' ? hisName : herName;
    duo.waitingDeck = role === 'guest';

    // Seed myVotes with any already-in-jar movies from current feed
    feed.forEach((m) => {
      if (store.isInJar(m.id)) duo.myVotes[m.id] = 1;
    });

    const initialDeckIds = role === 'host' ? feed.slice(0, 25).map((m) => m.id) : [];
    store.incrementStat('liveRoomsJoined', 1);

    liveRoom = createLiveDuoRoom({
      roomCode: `ZP${cleanCode}`,
      role,
      playerName: duo.myName,
      initialDeckIds,
      onPartnerUpdate: (pState) => {
        if (unmounted || !pState) return;
        const firstJoin = !duo.partnerJoined;
        duo.partnerJoined = true;
        if (pState.playerName) duo.partnerName = pState.playerName;
        duo.partnerIndex = Number(pState.index) || 0;
        duo.partnerVotes = pState.votes || {};

        if (firstJoin) {
          showToast(`🟢 ${duo.partnerName} a rejoint le Zapping Duo !`);
        }

        if (pState.chosenMovieId) {
          const chosen = feed.find((m) => m.id === pState.chosenMovieId) || store.findMovieById(pState.chosenMovieId);
          if (chosen) {
            pauseActiveMedia(true);
            if (isFullscreen) setFullscreen(false);
            celebrateMovie(chosen, `Choisi en direct par ${duo.myName} & ${duo.partnerName} !`);
          }
        }

        if (duo.role === 'guest' && duo.waitingDeck && Array.isArray(pState.deckIds) && pState.deckIds.length >= 2) {
          hydrateGuestZapDeck(pState.deckIds);
          return;
        }

        checkZapDuoMatches();
        syncDuoTopButtonAndBar();
        if (duo.panelOpen) renderDuoPanel();
      },
      onConnectionChange: () => {
        if (!unmounted) syncDuoTopButtonAndBar();
      }
    });

    if (role === 'host') {
      generateZapQrSvg(getZapShareUrl(cleanCode)).then((svg) => {
        if (unmounted || duo.roomCode !== cleanCode) return;
        duo.qrSvg = svg;
        if (duo.panelOpen) renderDuoPanel();
      });
    }

    syncDuoTopButtonAndBar();
    renderDuoPanel();
  }

  function renderDuoPanel() {
    const panel = container.querySelector('#zap-duo-panel');
    if (!panel) return;
    panel.hidden = !duo.panelOpen;
    if (!duo.panelOpen) {
      panel.innerHTML = '';
      return;
    }

    const shareUrl = duo.roomCode ? getZapShareUrl(duo.roomCode) : '';

    panel.innerHTML = `
      <div class="zap-duo-dialog" role="dialog" aria-label="Zapping à 2 téléphones">
        <div class="zap-duo-dialog__head">
          <div style="display:flex;align-items:center;gap:8px">
            ${TWO_PHONES_MINI_SVG}
            <strong>Zapping à 2 téléphones</strong>
          </div>
          <button type="button" id="zap-duo-close" class="btn btn-ghost btn-sm" aria-label="Fermer">✕</button>
        </div>

        ${!duo.active ? `
          <p class="lead-copy" style="font-size:0.84rem">
            Zappez les mêmes bandes-annonces en direct chacun sur son téléphone. Un ♥ en commun déclenche immédiatement un <strong>Match</strong> !
          </p>

          <button type="button" id="zap-duo-create" class="btn btn-primary" style="width:100%">
            Créer un salon &amp; obtenir un code
          </button>

          <div class="zap-duo-divider"><span>ou rejoindre avec le code de l’autre</span></div>

          <form id="zap-duo-join-form" class="duo-join-form" style="max-width:none;width:100%">
            <input id="zap-duo-code-input" class="duo-code-input" type="text" maxlength="6" placeholder="CODE (ex. K7M4)" autocomplete="off" />
            <button type="submit" class="btn btn-secondary">Rejoindre</button>
          </form>
        ` : `
          <div class="zap-duo-active-body">
            <div class="duo-room-code-box" style="width:100%">
              <span class="duo-room-code-label">Code du salon Zapping</span>
              <span class="duo-room-code">${escapeHtml(duo.roomCode)}</span>
            </div>

            ${duo.role === 'host' && duo.qrSvg ? `
              <div class="duo-qr-box" style="width:132px;height:132px">${duo.qrSvg}</div>
            ` : ''}

            <div class="chip-row" style="justify-content:center">
              <button type="button" class="filter-chip ${duo.myName === herName ? 'is-active' : ''}" data-zap-who="${escapeHtml(herName)}">Je suis ${escapeHtml(herName)}</button>
              <button type="button" class="filter-chip ${duo.myName === hisName ? 'is-active' : ''}" data-zap-who="${escapeHtml(hisName)}">Je suis ${escapeHtml(hisName)}</button>
            </div>

            <p style="margin:0;font-size:0.82rem;color:var(--text-secondary);text-align:center">
              ${duo.partnerJoined
                ? `🟢 Connecté avec <strong>${escapeHtml(duo.partnerName)}</strong> (Reel #${duo.partnerIndex + 1}). Vous pouvez reprendre le Zapping !`
                : `Donnez le code <strong>${escapeHtml(duo.roomCode)}</strong> à ${escapeHtml(duo.partnerName)} ou partagez le lien direct.`}
            </p>

            ${shareUrl ? `
              <div class="share-link-box">
                <input type="text" readonly value="${escapeHtml(shareUrl)}" id="zap-duo-share-url" />
                <button type="button" id="zap-duo-copy-btn" class="btn btn-secondary btn-sm">Copier</button>
              </div>
            ` : ''}

            ${duo.matches.length > 0 ? `
              <div class="zap-duo-matches-list">
                <span class="filter-group__label" style="margin:0">💕 Vos Matchs de cette session (${duo.matches.length})</span>
                ${duo.matches.map((m) => `
                  <div class="zap-duo-match-row">
                    <span>${escapeHtml(m.title)}</span>
                    <button type="button" class="btn btn-primary btn-sm" data-zap-pick-match="${escapeHtml(m.id)}">Choisir</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div style="display:flex;gap:8px;width:100%">
              <button type="button" id="zap-duo-resume" class="btn btn-primary" style="flex:1">Reprendre le Zapping</button>
              <button type="button" id="zap-duo-leave" class="btn btn-ghost">Quitter</button>
            </div>
          </div>
        `}
      </div>
    `;

    panel.querySelector('#zap-duo-close')?.addEventListener('click', () => {
      duo.panelOpen = false;
      renderDuoPanel();
    });

    panel.querySelector('#zap-duo-create')?.addEventListener('click', () => {
      connectZapDuoRoom('host', generateRoomCode(4));
      showToast(`Salon Zapping ${duo.roomCode} créé !`);
    });

    panel.querySelector('#zap-duo-join-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = panel.querySelector('#zap-duo-code-input')?.value || '';
      const code = normalizeRoomCode(raw);
      if (code.length < 4) {
        showToast('Entrez le code à 4 lettres affiché sur l’autre téléphone.');
        return;
      }
      connectZapDuoRoom('guest', code);
      showToast(`Connexion au salon Zapping ${code}…`);
    });

    panel.querySelectorAll('[data-zap-who]').forEach((btn) => {
      btn.addEventListener('click', () => {
        duo.myName = btn.dataset.zapWho;
        duo.partnerName = duo.myName === herName ? hisName : herName;
        liveRoom?.publishState({ playerName: duo.myName });
        syncDuoTopButtonAndBar();
        renderDuoPanel();
      });
    });

    panel.querySelector('#zap-duo-copy-btn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Lien du salon Zapping copié !');
      } catch {
        const inp = panel.querySelector('#zap-duo-share-url');
        inp?.select();
        showToast('Sélectionnez et copiez le lien ci-dessus.');
      }
    });

    panel.querySelector('#zap-duo-resume')?.addEventListener('click', () => {
      duo.panelOpen = false;
      renderDuoPanel();
      resumeActiveMedia(true);
    });

    panel.querySelector('#zap-duo-leave')?.addEventListener('click', () => {
      teardownZapDuoRoom();
      duo.panelOpen = false;
      syncDuoTopButtonAndBar();
      renderDuoPanel();
      showToast('Salon Zapping à 2 fermé.');
    });

    panel.querySelectorAll('[data-zap-pick-match]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = duo.matches.find((x) => x.id === btn.dataset.zapPickMatch);
        if (!m) return;
        duo.panelOpen = false;
        renderDuoPanel();
        liveRoom?.publishState({ chosenMovieId: m.id, index: currentIndex, votes: duo.myVotes });
        celebrateMovie(m, `Match Zapping choisi par ${duo.myName} & ${duo.partnerName} !`);
      });
    });

    panel.onclick = (e) => {
      if (e.target === panel) {
        duo.panelOpen = false;
        renderDuoPanel();
      }
    };
  }

  function destroyActiveMedia() {
    if (kenBurnsRaf) {
      cancelAnimationFrame(kenBurnsRaf);
      kenBurnsRaf = null;
    }
    if (tapTimer) {
      clearTimeout(tapTimer);
      tapTimer = null;
    }
    if (activeVideo) {
      try {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
      } catch { /* noop */ }
      activeVideo = null;
    }
    if (activeIframe) {
      try {
        activeIframe.src = 'about:blank';
        activeIframe.remove();
      } catch { /* noop */ }
      activeIframe = null;
    }
    activeMediaKind = 'loading';
    isPaused = false;
  }

  function sendYouTubeCommand(func, args = []) {
    if (!activeIframe || !activeIframe.contentWindow) return;
    try {
      activeIframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch { /* noop */ }
  }

  function pauseActiveMedia(silent = false) {
    if (activeMediaKind === 'video' && activeVideo && !activeVideo.paused) {
      activeVideo.pause();
      isPaused = true;
      if (!silent) flashPlayIndicator('⏸');
    } else if (activeMediaKind === 'youtube' && activeIframe) {
      sendYouTubeCommand('pauseVideo');
      isPaused = true;
    } else if (activeMediaKind === 'kenburns' && !isPaused) {
      isPaused = true;
      if (kenBurnsRaf) {
        cancelAnimationFrame(kenBurnsRaf);
        kenBurnsRaf = null;
      }
      kenBurnsRemaining = Math.max(800, kenBurnsRemaining - (performance.now() - kenBurnsStart));
    }
  }

  function resumeActiveMedia(silent = false) {
    if (activeMediaKind === 'video' && activeVideo) {
      activeVideo.muted = !soundEnabled;
      activeVideo.play().then(() => {
        isPaused = false;
        if (!silent) flashPlayIndicator('▶');
      }).catch(() => {
        if (!activeVideo) return;
        activeVideo.muted = true;
        autoplayBlockedMute = true;
        syncSoundUI();
        activeVideo.play().catch(() => {});
      });
    } else if (activeMediaKind === 'youtube' && activeIframe) {
      sendYouTubeCommand('playVideo');
      isPaused = false;
    } else if (activeMediaKind === 'kenburns' && isPaused) {
      isPaused = false;
      startKenBurnsProgress(slideToken, kenBurnsRemaining);
    }
  }

  function applySoundSetting() {
    if (activeMediaKind === 'video' && activeVideo) {
      activeVideo.muted = !soundEnabled;
      if (soundEnabled) {
        autoplayBlockedMute = false;
        if (activeVideo.paused && !isPaused) {
          activeVideo.play().catch(() => {});
        }
      }
    } else if (activeMediaKind === 'youtube' && activeIframe) {
      sendYouTubeCommand(soundEnabled ? 'unMute' : 'mute');
      if (soundEnabled) {
        autoplayBlockedMute = false;
        sendYouTubeCommand('setVolume', [100]);
      }
    }
    syncSoundUI();
  }

  function syncSoundUI() {
    const soundBtn = container.querySelector('[data-zap-sound]');
    const effectivelyMuted = !soundEnabled || autoplayBlockedMute;
    if (soundBtn) {
      soundBtn.classList.toggle('is-muted', effectivelyMuted);
      soundBtn.setAttribute('aria-label', effectivelyMuted ? 'Activer le son' : 'Couper le son');
      soundBtn.querySelector('.zap-action-btn__icon').textContent = effectivelyMuted ? '🔇' : '🔊';
      soundBtn.querySelector('.zap-action-btn__label').textContent = effectivelyMuted ? 'Muet' : 'Son';
    }
    const banner = container.querySelector('#zap-sound-banner');
    if (banner) {
      banner.hidden = !(autoplayBlockedMute && activeMediaKind === 'video');
    }
  }

  function syncAutoNextUI() {
    const btn = container.querySelector('[data-zap-autonext]');
    if (!btn) return;
    btn.classList.toggle('is-active', autoNext);
    btn.setAttribute('aria-pressed', String(autoNext));
    btn.querySelector('.zap-action-btn__label').textContent = autoNext ? 'Auto ON' : 'Auto OFF';
  }

  function syncJarUI(movie) {
    const btn = container.querySelector('[data-zap-jar]');
    if (!btn || !movie) return;
    const inJar = store.isInJar(movie.id);
    btn.classList.toggle('is-in-jar', inJar);
    btn.setAttribute('aria-pressed', String(inJar));
    btn.querySelector('.zap-action-btn__icon').innerHTML = renderHeartIconSVG(inJar);
    btn.querySelector('.zap-action-btn__label').textContent = inJar ? 'Dans le bocal' : 'Bocal';
  }

  function syncFullscreenUI() {
    const shell = container.querySelector('.zapping-shell');
    if (shell) shell.classList.toggle('is-fullscreen', isFullscreen);
    document.body.classList.toggle('is-zapping-fullscreen', isFullscreen);
    const fsBtn = container.querySelector('#zap-fullscreen-btn');
    if (fsBtn) {
      fsBtn.innerHTML = isFullscreen ? '✕ Réduire' : '⛶ Plein écran';
      fsBtn.setAttribute('aria-label', isFullscreen ? 'Quitter le plein écran' : 'Passer en plein écran');
    }
  }

  function setFullscreen(next) {
    const target = Boolean(next);
    if (target === isFullscreen) return;
    isFullscreen = target;
    syncFullscreenUI();
    const shell = container.querySelector('.zapping-shell');
    try {
      if (isFullscreen && shell && shell.requestFullscreen && !document.fullscreenElement) {
        shell.requestFullscreen().catch(() => {});
      } else if (!isFullscreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    } catch { /* CSS fixed fullscreen handles iOS/Safari seamlessly */ }
  }

  function flashPlayIndicator(symbol) {
    const el = container.querySelector('#zap-play-indicator');
    if (!el) return;
    el.textContent = symbol;
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
  }

  function triggerHeartBurst() {
    const el = container.querySelector('#zap-heart-burst');
    if (!el) return;
    el.classList.remove('is-burst');
    void el.offsetWidth;
    el.classList.add('is-burst');
  }

  function prefetchAround(index) {
    for (let offset = 1; offset <= 3; offset++) {
      const m = feed[index + offset];
      if (!m) continue;
      resolveTrailerMedia(m, 3200).catch(() => {});
      if (!m.youtubeTrailerId || (m.isInfinite && !m.hasWikiFrenchPitch)) {
        enrichMovieFullDetails(m).catch(() => {});
      }
      if (typeof Image !== 'undefined') {
        const imgUrl = getBackdropUrl(m) || getInitialPosterUrl(m);
        if (imgUrl) {
          const pre = new Image();
          pre.src = imgUrl;
        }
      }
    }
  }

  async function replenishFeedIfNeeded() {
    if (isReplenishing || currentIndex < feed.length - 5) return;
    isReplenishing = true;
    try {
      const st = store.getState();
      const profile = getProfile();
      const rand = typeof st.filters.randomness === 'number' ? st.filters.randomness : DEFAULT_RANDOMNESS;
      const freshItems = await loadFreshInfinitePool(quickCat, profile.topCategories, rand);
      if (unmounted) return;
      const unseen = freshItems.filter((m) => m && m.id && !seenIds.has(m.id));
      const { movies: filteredFresh } = getFilteredMovies(unseen, st, new Date(), {
        allowUnknownPlatforms: true,
        ignoreCategoryFilter: Boolean(quickCat)
      });
      const pool = quickCat
        ? filteredFresh.filter((m) => matchMovieCategory(m, quickCat) >= 1)
        : filteredFresh;
      const ranked = selectDeckWithRandomness(pool.length > 0 ? pool : unseen, st, 16, {
        profile,
        allKnownMovies: getAllInfiniteMovies()
      });
      ranked.forEach((m) => {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          feed.push(m);
        }
      });
      registerTransientMovies(ranked);
    } catch {
      // Keep playing existing feed gracefully
    } finally {
      isReplenishing = false;
    }
  }

  function startKenBurnsProgress(token, durationMs = KEN_BURNS_DURATION_MS) {
    kenBurnsRemaining = durationMs;
    kenBurnsStart = performance.now();
    const fill = container.querySelector('#zap-progress-fill');

    const step = (now) => {
      if (unmounted || token !== slideToken || activeMediaKind !== 'kenburns') return;
      if (isPaused || isAnyModalOpen()) return;
      const elapsed = now - kenBurnsStart;
      const totalDone = (KEN_BURNS_DURATION_MS - kenBurnsRemaining) + elapsed;
      const pct = Math.min(100, Math.max(0, (totalDone / KEN_BURNS_DURATION_MS) * 100));
      if (fill) fill.style.width = `${pct.toFixed(1)}%`;

      if (elapsed >= kenBurnsRemaining) {
        if (autoNext) {
          goToSlide(currentIndex + 1, 'next');
        }
        return;
      }
      kenBurnsRaf = requestAnimationFrame(step);
    };
    kenBurnsRaf = requestAnimationFrame(step);
  }

  function mountKenBurnsFallback(movie, token) {
    if (unmounted || token !== slideToken) return;
    destroyActiveMedia();
    activeMediaKind = 'kenburns';

    const mediaLayer = container.querySelector('#zap-media-layer');
    const sourceBadge = container.querySelector('#zap-source-badge');
    if (sourceBadge) sourceBadge.textContent = 'Aperçu Ciné';
    if (!mediaLayer) return;

    const backdrop = getBackdropUrl(movie) || getInitialPosterUrl(movie);
    const poster = getInitialPosterUrl(movie);
    const ytSearchUrl = getYouTubeTrailerUrl(movie);

    mediaLayer.innerHTML = `
      <div class="zap-kenburns-stage">
        <img class="zap-kenburns-bg" src="${escapeHtml(backdrop)}" data-backdrop-img="1" alt="" />
        <div class="zap-kenburns-center">
          <div class="zap-kenburns-poster">
            <img src="${escapeHtml(poster)}" data-poster-id="${escapeHtml(movie.id)}" alt="Affiche de ${escapeHtml(movie.title)}" />
          </div>
          <a href="${escapeHtml(ytSearchUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm zap-yt-ext-btn">
            ▶ Voir la bande-annonce VF sur YouTube ↗
          </a>
        </div>
      </div>
    `;

    syncSoundUI();
    if (autoNext) {
      startKenBurnsProgress(token, KEN_BURNS_DURATION_MS);
    }
  }

  function mountYouTubeFallback(movie, token) {
    if (unmounted || token !== slideToken) return;
    if (!movie.youtubeTrailerId) {
      mountKenBurnsFallback(movie, token);
      return;
    }

    destroyActiveMedia();
    activeMediaKind = 'youtube';

    const mediaLayer = container.querySelector('#zap-media-layer');
    const sourceBadge = container.querySelector('#zap-source-badge');
    const progressFill = container.querySelector('#zap-progress-fill');
    if (sourceBadge) sourceBadge.textContent = 'Trailer HD';
    if (progressFill) progressFill.style.width = '0%';
    if (!mediaLayer) return;

    const originParam = (typeof location !== 'undefined' && location.origin && location.origin.startsWith('http'))
      ? `&origin=${encodeURIComponent(location.origin)}`
      : '';
    const muteParam = soundEnabled ? 0 : 1;
    const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(movie.youtubeTrailerId)}?autoplay=1&playsinline=1&controls=1&rel=0&modestbranding=1&iv_load_policy=3&enablejsapi=1&mute=${muteParam}${originParam}`;

    mediaLayer.innerHTML = `
      <div class="zap-yt-wrap">
        <iframe
          class="zap-yt-frame"
          src="${src}"
          title="Bande-annonce de ${escapeHtml(movie.title)}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowfullscreen
        ></iframe>
      </div>
    `;

    const iframe = mediaLayer.querySelector('iframe');
    activeIframe = iframe;

    iframe.addEventListener('load', () => {
      if (unmounted || token !== slideToken || activeIframe !== iframe) return;
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: token }), '*');
      } catch { /* noop */ }
    });

    syncSoundUI();
  }

  function mountDirectVideo(movie, previewUrl, token) {
    if (unmounted || token !== slideToken) return;
    destroyActiveMedia();
    activeMediaKind = 'video';

    const mediaLayer = container.querySelector('#zap-media-layer');
    const sourceBadge = container.querySelector('#zap-source-badge');
    const progressFill = container.querySelector('#zap-progress-fill');
    if (sourceBadge) sourceBadge.textContent = 'VF Direct';
    if (progressFill) progressFill.style.width = '0%';
    if (!mediaLayer) return;

    const poster = getBackdropUrl(movie) || getInitialPosterUrl(movie);
    const video = document.createElement('video');
    video.className = 'zap-video';
    video.src = previewUrl;
    video.poster = poster;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    video.autoplay = true;
    video.muted = !soundEnabled;

    const tapZone = document.createElement('div');
    tapZone.className = 'zap-stage-tapzone';
    tapZone.setAttribute('aria-label', 'Toucher pour pause ou double-toucher pour ajouter au bocal');

    mediaLayer.innerHTML = '';
    mediaLayer.appendChild(video);
    mediaLayer.appendChild(tapZone);
    activeVideo = video;

    video.addEventListener('timeupdate', () => {
      if (unmounted || token !== slideToken || !video.duration) return;
      const pct = Math.min(100, (video.currentTime / video.duration) * 100);
      if (progressFill) progressFill.style.width = `${pct.toFixed(1)}%`;
    });

    video.addEventListener('ended', () => {
      if (unmounted || token !== slideToken) return;
      if (autoNext && !isAnyModalOpen()) {
        goToSlide(currentIndex + 1, 'next');
      } else {
        isPaused = true;
        flashPlayIndicator('↻');
      }
    });

    video.addEventListener('error', () => {
      if (unmounted || token !== slideToken) return;
      mountYouTubeFallback(movie, token);
    });

    tapZone.addEventListener('click', (e) => {
      e.stopPropagation();
      const now = Date.now();
      if (now - lastTapTs < 280) {
        if (tapTimer) {
          clearTimeout(tapTimer);
          tapTimer = null;
        }
        lastTapTs = 0;
        if (!store.isInJar(movie.id)) {
          store.addToJar(movie, 'must');
          showToast(`« ${movie.title} » ajouté au Bocal ♥`);
        }
        publishZapDuoVote(movie, true);
        syncJarUI(movie);
        triggerHeartBurst();
        return;
      }

      lastTapTs = now;
      tapTimer = setTimeout(() => {
        tapTimer = null;
        if (autoplayBlockedMute) {
          autoplayBlockedMute = false;
          soundEnabled = true;
          applySoundSetting();
          flashPlayIndicator('🔊');
          return;
        }
        if (video.paused) {
          resumeActiveMedia(false);
        } else {
          pauseActiveMedia(false);
        }
      }, 240);
    });

    video.play().then(() => {
      if (unmounted || token !== slideToken) return;
      autoplayBlockedMute = false;
      isPaused = false;
      syncSoundUI();
    }).catch(() => {
      if (unmounted || token !== slideToken || activeVideo !== video) return;
      video.muted = true;
      autoplayBlockedMute = true;
      syncSoundUI();
      video.play().catch(() => {
        mountYouTubeFallback(movie, token);
      });
    });
  }

  async function loadMediaForCurrentSlide(movie, token) {
    if (movie.previewUrl) {
      mountDirectVideo(movie, movie.previewUrl, token);
      return;
    }

    const tasks = [resolveTrailerMedia(movie, 2500)];
    if (!movie.youtubeTrailerId || (movie.isInfinite && !movie.hasWikiFrenchPitch)) {
      tasks.push(enrichMovieFullDetails(movie));
    }

    await Promise.race([
      Promise.allSettled(tasks),
      sleep(2600)
    ]);

    if (unmounted || token !== slideToken) return;

    // Update synopsis in case Wikipedia FR just arrived for an infinite catalog movie
    const synText = container.querySelector('#zap-synopsis-text');
    if (synText && movie.pitch) synText.textContent = movie.pitch;
    const durPill = container.querySelector('#zap-dur-pill');
    if (durPill) durPill.textContent = `${movie.year || ''} · ${formatDuration(movie.duration)}`;

    if (movie.previewUrl) {
      mountDirectVideo(movie, movie.previewUrl, token);
    } else if (movie.youtubeTrailerId) {
      mountYouTubeFallback(movie, token);
    } else {
      mountKenBurnsFallback(movie, token);
    }
  }

  function renderSlideContent(direction = null) {
    if (unmounted) return;
    destroyActiveMedia();
    synopsisExpanded = false;
    slideToken += 1;
    const token = slideToken;

    const movie = feed[currentIndex];
    if (!movie) return;

    if (!countedIds.has(movie.id)) {
      countedIds.add(movie.id);
      store.incrementStat('trailersZapped', 1);
    }

    if (duo.active && liveRoom) {
      liveRoom.publishState({ index: currentIndex, votes: duo.myVotes });
    }

    const profile = getProfile();
    const { reason } = scoreMovieAffinity(movie, profile);
    const backdrop = getBackdropUrl(movie) || getInitialPosterUrl(movie);
    const end = computeEndTime(movie.duration).formatted;
    const inJar = store.isInJar(movie.id);
    const watched = store.isWatched(movie.id);
    const currRand = typeof store.getState().filters.randomness === 'number'
      ? store.getState().filters.randomness
      : DEFAULT_RANDOMNESS;

    const viewport = container.querySelector('#zap-viewport');
    const counterEl = container.querySelector('#zap-counter-label');
    if (counterEl) {
      counterEl.textContent = `Reel #${currentIndex + 1} · Aléatoire ${currRand}%`;
    }

    if (viewport) {
      viewport.classList.remove('is-sliding-next', 'is-sliding-prev');
      if (direction === 'next' || direction === 'prev') {
        void viewport.offsetWidth;
        viewport.classList.add(direction === 'next' ? 'is-sliding-next' : 'is-sliding-prev');
        if (slideAnimTimer) clearTimeout(slideAnimTimer);
        slideAnimTimer = setTimeout(() => {
          viewport.classList.remove('is-sliding-next', 'is-sliding-prev');
        }, 320);
      }

      const ambilightImg = viewport.querySelector('#zap-ambilight-img');
      if (ambilightImg) {
        ambilightImg.style.display = 'block';
        ambilightImg.src = backdrop;
      }

      const mediaLayer = viewport.querySelector('#zap-media-layer');
      if (mediaLayer) {
        mediaLayer.innerHTML = `
          <div class="zap-loading-stage">
            <img class="zap-loading-backdrop" src="${escapeHtml(backdrop)}" data-backdrop-img="1" alt="" />
            <div class="zap-loading-pill">
              <span class="spinner-dot"></span>
              <span>Chargement de la bande-annonce VF…</span>
            </div>
          </div>
        `;
      }

      const infoEl = viewport.querySelector('#zap-info-overlay');
      if (infoEl) {
        const mainCat = Array.isArray(movie.categories) && movie.categories[0] && MOOD_META[movie.categories[0]]
          ? `${MOOD_META[movie.categories[0]].emoji} ${MOOD_META[movie.categories[0]].label}`
          : (movie.genres?.[0] || 'Cinéma');

        infoEl.innerHTML = `
          <div class="zap-meta-row">
            ${reason && currRand <= 80 ? `<span class="zap-badge zap-badge--affinity">✦ ${escapeHtml(reason)}</span>` : `<span class="zap-badge">${escapeHtml(mainCat)}</span>`}
            <span class="zap-badge zap-badge--score">★ ${Number(movie.rating || 7.4).toFixed(1)}</span>
            <span id="zap-dur-pill" class="zap-badge">${movie.year || ''} · ${formatDuration(movie.duration)}</span>
            <span class="zap-badge zap-badge--accent" data-endtime-dur="${movie.duration}">Fin à ${end}</span>
            <span id="zap-source-badge" class="zap-badge zap-badge--source">Bande-annonce</span>
          </div>

          <h2 class="zap-movie-title" data-zap-title-open>${escapeHtml(movie.title)}</h2>

          ${movie.platforms?.length ? `
            <div class="zap-platforms-row">
              ${movie.platforms.map((p) => `<span class="platform-pill" data-platform="${escapeHtml(p)}">${escapeHtml(p)}</span>`).join('')}
            </div>
          ` : ''}

          <div class="zap-synopsis-box">
            <p id="zap-synopsis-text" class="zap-synopsis">${escapeHtml(movie.pitch)}</p>
            <button type="button" id="zap-synopsis-toggle" class="zap-synopsis-toggle">Lire plus ▾</button>
          </div>
        `;

        infoEl.querySelector('[data-zap-title-open]')?.addEventListener('click', () => {
          pauseActiveMedia(true);
          openMovieModal(movie);
        });

        const synToggle = infoEl.querySelector('#zap-synopsis-toggle');
        const synText = infoEl.querySelector('#zap-synopsis-text');
        synToggle?.addEventListener('click', (e) => {
          e.stopPropagation();
          synopsisExpanded = !synopsisExpanded;
          synText?.classList.toggle('is-expanded', synopsisExpanded);
          synToggle.textContent = synopsisExpanded ? 'Réduire ▴' : 'Lire plus ▾';
        });
      }

      const prevBtn = viewport.querySelector('[data-zap-prev]');
      if (prevBtn) prevBtn.disabled = currentIndex === 0;

      const watchedBtn = viewport.querySelector('[data-zap-watched]');
      if (watchedBtn) {
        watchedBtn.classList.toggle('is-active', watched);
        watchedBtn.querySelector('.zap-action-btn__label').textContent = watched ? 'Déjà vu ✓' : 'Déjà vu';
      }

      syncJarUI(movie);
      syncSoundUI();
      syncAutoNextUI();
    }

    loadMediaForCurrentSlide(movie, token);
    prefetchAround(currentIndex);
    replenishFeedIfNeeded();
  }

  function goToSlide(nextIndex, direction = 'next') {
    if (feed.length === 0) return;
    if (nextIndex < 0) {
      showToast('Début du Zapping atteint.');
      return;
    }
    if (nextIndex >= feed.length) {
      // Loop cleanly with fresh shuffle if waiting for infinite catalog
      const allKnown = getAllInfiniteMovies();
      const extra = buildZappingDeck(allKnown, store.getState(), 16, quickCat);
      extra.forEach((m) => {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          feed.push(m);
        }
      });
      if (nextIndex >= feed.length) {
        currentIndex = 0;
      } else {
        currentIndex = nextIndex;
      }
    } else {
      currentIndex = nextIndex;
    }
    renderSlideContent(direction);
  }

  function renderShell() {
    const currRand = typeof store.getState().filters.randomness === 'number'
      ? store.getState().filters.randomness
      : DEFAULT_RANDOMNESS;

    container.innerHTML = `
      <div class="view-enter zapping-shell ${isFullscreen ? 'is-fullscreen' : ''}">
        <div class="zap-topbar">
          <div class="zap-topbar__left">
            <span class="eyebrow">🎞️ Zapping Bandes-Annonces</span>
            <span id="zap-counter-label" class="zap-counter-pill tabular">Reel #1 · Aléatoire ${currRand}%</span>
          </div>

          <div class="zap-topbar__actions">
            <button type="button" id="zap-open-filters" class="btn btn-ghost btn-sm" title="Filtres & Jauge d'aléatoire">
              🎯 Filtres (${currRand}%)
            </button>
            <button type="button" id="zap-shuffle-btn" class="btn btn-ghost btn-sm" title="Nouvelle playlist de bandes-annonces">
              🔀 Mélanger
            </button>
            <button type="button" id="zap-duo-btn" class="btn btn-secondary btn-sm zap-duo-btn" title="Zapping à 2 téléphones (avec code)">
              ${TWO_PHONES_MINI_SVG}<span class="hide-sm">Duo</span>
            </button>
            <button type="button" id="zap-fullscreen-btn" class="btn btn-primary btn-sm">
              ${isFullscreen ? '✕ Réduire' : '⛶ Plein écran'}
            </button>
          </div>
        </div>

        <div id="zap-partner-bar" class="zap-partner-bar" hidden></div>
        <div id="zap-live-match-slot" hidden></div>
        <div id="zap-duo-panel" class="zap-duo-panel" hidden></div>

        <div class="zap-cat-strip" role="tablist" aria-label="Ambiance rapide du Zapping">
          <button type="button" class="zap-cat-pill ${quickCat === null ? 'is-active' : ''}" data-zap-cat="ALL">✨ Pour nous</button>
          ${Object.values(MOOD_META).map((c) => `
            <button type="button" class="zap-cat-pill ${quickCat === c.id ? 'is-active' : ''}" data-zap-cat="${c.id}">
              ${c.emoji} ${escapeHtml(c.label)}
            </button>
          `).join('')}
        </div>

        <section id="zap-viewport" class="zap-viewport" aria-label="Lecteur Zapping Bandes-Annonces">
          <div class="zap-ambilight" aria-hidden="true">
            <img id="zap-ambilight-img" src="" data-backdrop-img="1" alt="" />
          </div>

          <div id="zap-media-layer" class="zap-media-layer"></div>
          <div class="zap-scrim" aria-hidden="true"></div>

          <button type="button" id="zap-sound-banner" class="zap-sound-banner" hidden>
            🔇 Toucher pour activer le son
          </button>

          <button type="button" id="zap-fs-exit-float" class="zap-fs-exit-float" aria-label="Quitter le plein écran">
            ✕ Réduire
          </button>

          <div id="zap-play-indicator" class="zap-play-indicator" aria-hidden="true">▶</div>
          <div id="zap-heart-burst" class="zap-heart-burst" aria-hidden="true">♥</div>

          <!-- Right Reels Action Rail -->
          <div class="zap-actions-rail" aria-label="Actions sur la bande-annonce">
            <button type="button" class="zap-action-btn zap-action-btn--tonight" data-zap-tonight title="Choisir ce film pour ce soir">
              <span class="zap-action-btn__icon">🎬</span>
              <span class="zap-action-btn__label">Ce soir !</span>
            </button>

            <button type="button" class="zap-action-btn zap-action-btn--heart" data-zap-jar aria-pressed="false" title="Ajouter ou retirer du Bocal">
              <span class="zap-action-btn__icon">${renderHeartIconSVG(false)}</span>
              <span class="zap-action-btn__label">Bocal</span>
            </button>

            <button type="button" class="zap-action-btn" data-zap-sound title="Activer ou couper le son">
              <span class="zap-action-btn__icon">🔊</span>
              <span class="zap-action-btn__label">Son</span>
            </button>

            <button type="button" class="zap-action-btn is-active" data-zap-autonext aria-pressed="true" title="Passer automatiquement à la suivante">
              <span class="zap-action-btn__icon">⏭</span>
              <span class="zap-action-btn__label">Auto ON</span>
            </button>

            <button type="button" class="zap-action-btn" data-zap-watched title="Marquer comme déjà vu et passer">
              <span class="zap-action-btn__icon">★</span>
              <span class="zap-action-btn__label">Déjà vu</span>
            </button>

            <button type="button" class="zap-action-btn" data-zap-details title="Ouvrir la fiche complète">
              <span class="zap-action-btn__icon">ℹ</span>
              <span class="zap-action-btn__label">Fiche</span>
            </button>
          </div>

          <!-- Explicit Up/Down Navigation Arrows (works seamlessly over both MP4 & YouTube) -->
          <div class="zap-nav-arrows" aria-label="Changer de bande-annonce">
            <button type="button" class="zap-nav-btn" data-zap-prev aria-label="Bande-annonce précédente" title="Précédente (↑)">↑</button>
            <button type="button" class="zap-nav-btn zap-nav-btn--next" data-zap-next aria-label="Bande-annonce suivante" title="Suivante (↓)">↓</button>
          </div>

          <!-- Bottom-Left Movie Overlay -->
          <div id="zap-info-overlay" class="zap-info-overlay"></div>

          <!-- Interactive Progress Bar -->
          <div id="zap-progress" class="zap-progress" role="progressbar" aria-label="Progression de la bande-annonce">
            <div id="zap-progress-fill" class="zap-progress__fill"></div>
          </div>
        </section>

        <p class="zap-shortcuts-hint">
          Swipez ↑ / ↓ (ou molette / flèches) pour zapper · Double-tap ♥ = Bocal · <kbd>Espace</kbd> Pause · <kbd>M</kbd> Son · <kbd>F</kbd> Plein écran
        </p>
      </div>
    `;

    bindShellEvents();
    renderSlideContent(null);
  }

  function bindShellEvents() {
    container.querySelector('#zap-open-filters')?.addEventListener('click', () => {
      if (isFullscreen) setFullscreen(false);
      openFilters();
    });

    container.querySelector('#zap-shuffle-btn')?.addEventListener('click', () => {
      initFeed(quickCat);
      if (duo.active && duo.role === 'host' && liveRoom) {
        liveRoom.publishState({ deckIds: feed.slice(0, 25).map((m) => m.id), index: 0 });
      }
      renderSlideContent('next');
      showToast('Nouvelle salve de bandes-annonces chargée.');
    });

    container.querySelector('#zap-duo-btn')?.addEventListener('click', () => {
      duo.panelOpen = !duo.panelOpen;
      if (duo.panelOpen) pauseActiveMedia(true);
      renderDuoPanel();
    });

    container.querySelector('#zap-fullscreen-btn')?.addEventListener('click', () => {
      setFullscreen(!isFullscreen);
    });

    container.querySelector('#zap-fs-exit-float')?.addEventListener('click', () => {
      setFullscreen(false);
    });

    container.querySelectorAll('[data-zap-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.zapCat;
        const nextCat = val === 'ALL' ? null : val;
        container.querySelectorAll('[data-zap-cat]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        initFeed(nextCat);
        renderSlideContent('next');
      });
    });

    container.querySelector('#zap-sound-banner')?.addEventListener('click', (e) => {
      e.stopPropagation();
      autoplayBlockedMute = false;
      soundEnabled = true;
      applySoundSetting();
      flashPlayIndicator('🔊');
    });

    container.querySelector('[data-zap-prev]')?.addEventListener('click', () => {
      goToSlide(currentIndex - 1, 'prev');
    });

    container.querySelector('[data-zap-next]')?.addEventListener('click', () => {
      goToSlide(currentIndex + 1, 'next');
    });

    container.querySelector('[data-zap-jar]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const movie = feed[currentIndex];
      if (!movie) return;
      if (store.isInJar(movie.id)) {
        store.removeFromJar(movie.id);
        publishZapDuoVote(movie, false);
        showToast(`« ${movie.title} » retiré du Bocal.`);
      } else {
        store.addToJar(movie, 'must');
        publishZapDuoVote(movie, true);
        triggerHeartBurst();
        showToast(`« ${movie.title} » ajouté au Bocal ♥`);
      }
      syncJarUI(movie);
    });

    container.querySelector('[data-zap-tonight]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const movie = feed[currentIndex];
      if (!movie) return;
      pauseActiveMedia(true);
      if (isFullscreen) setFullscreen(false);
      store.logActivity({
        type: 'zapping',
        title: `Coup de foudre en Zapping : « ${movie.title} »`,
        detail: `Trouvé après ${countedIds.size} bande${countedIds.size > 1 ? 's' : ''}-annonce${countedIds.size > 1 ? 's' : ''}`,
        movie
      });
      celebrateMovie(movie, 'Coup de foudre en plein Zapping Bandes-Annonces !');
    });

    container.querySelector('[data-zap-sound]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (autoplayBlockedMute) {
        autoplayBlockedMute = false;
        soundEnabled = true;
      } else {
        soundEnabled = !soundEnabled;
      }
      applySoundSetting();
      showToast(soundEnabled ? 'Son activé 🔊' : 'Son coupé 🔇');
    });

    container.querySelector('[data-zap-autonext]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      autoNext = !autoNext;
      syncAutoNextUI();
      showToast(autoNext ? 'Enchaînement automatique activé ⏭' : 'Enchaînement automatique en pause');
    });

    container.querySelector('[data-zap-watched]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const movie = feed[currentIndex];
      if (!movie) return;
      if (store.isWatched(movie.id)) {
        store.unmarkWatched(movie.id);
        showToast(`« ${movie.title} » retiré du Carnet Ciné.`);
        const btn = container.querySelector('[data-zap-watched]');
        if (btn) {
          btn.classList.remove('is-active');
          btn.querySelector('.zap-action-btn__label').textContent = 'Déjà vu';
        }
      } else {
        store.markWatched(movie, 5);
        showToast(`« ${movie.title} » noté vu ★ — suivant !`);
        goToSlide(currentIndex + 1, 'next');
      }
    });

    container.querySelector('[data-zap-details]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const movie = feed[currentIndex];
      if (!movie) return;
      pauseActiveMedia(true);
      if (isFullscreen) setFullscreen(false);
      openMovieModal(movie);
    });

    // Interactive seek bar for MP4 video
    container.querySelector('#zap-progress')?.addEventListener('click', (e) => {
      if (activeMediaKind !== 'video' || !activeVideo || !activeVideo.duration) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      activeVideo.currentTime = ratio * activeVideo.duration;
    });

    // Touch Vertical Swipe & Mouse Wheel Navigation on Viewport
    const viewport = container.querySelector('#zap-viewport');
    if (viewport) {
      let touchStartX = 0;
      let touchStartY = 0;
      let touchActive = false;

      viewport.addEventListener('touchstart', (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        if (e.target.closest('button, a, .zap-progress, .zap-synopsis-box.is-scrolling')) return;
        touchActive = true;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }, { passive: true });

      viewport.addEventListener('touchend', (e) => {
        if (!touchActive || !e.changedTouches || !e.changedTouches[0]) return;
        touchActive = false;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dy) >= 48 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          if (dy < 0) goToSlide(currentIndex + 1, 'next');
          else goToSlide(currentIndex - 1, 'prev');
        }
      }, { passive: true });

      viewport.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) < 24) return;
        e.preventDefault();
        const now = Date.now();
        if (now - lastWheelTs < 450) return;
        lastWheelTs = now;
        if (e.deltaY > 0) goToSlide(currentIndex + 1, 'next');
        else goToSlide(currentIndex - 1, 'prev');
      }, { passive: false });
    }
  }

  // YouTube IFrame postMessage events (auto-advance on end, auto-fallback on embed error)
  function onYouTubeMessage(e) {
    if (unmounted || activeMediaKind !== 'youtube') return;
    if (!e.origin || !e.origin.includes('youtube')) return;
    let payload = e.data;
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { return; }
    }
    if (!payload || typeof payload !== 'object') return;

    if (payload.event === 'onError') {
      const movie = feed[currentIndex];
      if (movie) mountKenBurnsFallback(movie, slideToken);
      return;
    }

    const ended =
      (payload.event === 'onStateChange' && payload.info === 0) ||
      (payload.event === 'infoDelivery' && payload.info && payload.info.playerState === 0);

    if (ended && autoNext && !isAnyModalOpen()) {
      goToSlide(currentIndex + 1, 'next');
    }
  }

  function onKeyDown(e) {
    if (unmounted || isAnyModalOpen()) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape' && isFullscreen) {
      e.preventDefault();
      e.stopPropagation();
      setFullscreen(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      goToSlide(currentIndex + 1, 'next');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      goToSlide(currentIndex - 1, 'prev');
    } else if (e.key === ' ') {
      e.preventDefault();
      if (activeMediaKind === 'video' && activeVideo) {
        if (activeVideo.paused) resumeActiveMedia(false);
        else pauseActiveMedia(false);
      } else if (activeMediaKind === 'youtube') {
        if (isPaused) resumeActiveMedia(false);
        else pauseActiveMedia(false);
      }
    } else if (e.key === 'm' || e.key === 'M') {
      soundEnabled = !soundEnabled;
      autoplayBlockedMute = false;
      applySoundSetting();
    } else if (e.key === 'l' || e.key === 'L') {
      container.querySelector('[data-zap-jar]')?.click();
    } else if (e.key === 'f' || e.key === 'F') {
      setFullscreen(!isFullscreen);
    }
  }

  function onFullscreenChange() {
    if (unmounted) return;
    if (!document.fullscreenElement && isFullscreen) {
      isFullscreen = false;
      syncFullscreenUI();
    }
  }

  // Pause active trailer automatically whenever a modal opens
  const modalObserver = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => {
      if (isAnyModalOpen()) pauseActiveMedia(true);
    })
    : null;

  if (modalObserver) {
    ['movie-modal', 'settings-modal', 'celebration-modal'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) modalObserver.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    });
  }

  window.addEventListener('message', onYouTubeMessage);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('fullscreenchange', onFullscreenChange);

  renderShell();

  if (incomingZapRoomCode) {
    const joinCode = normalizeRoomCode(incomingZapRoomCode);
    if (clearIncomingZapRoomCode) clearIncomingZapRoomCode();
    if (joinCode.length >= 4) {
      duo.panelOpen = true;
      connectZapDuoRoom('guest', joinCode);
    }
  } else {
    syncDuoTopButtonAndBar();
  }

  return () => {
    unmounted = true;
    teardownZapDuoRoom();
    destroyActiveMedia();
    if (slideAnimTimer) clearTimeout(slideAnimTimer);
    if (modalObserver) modalObserver.disconnect();
    window.removeEventListener('message', onYouTubeMessage);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.body.classList.remove('is-zapping-fullscreen');
    try {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch { /* noop */ }
  };
}
