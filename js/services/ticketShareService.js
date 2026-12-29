// ============================================================================
// CinéDuo — Générateur & Partage de Ticket Souvenir Cinéma (Canvas Retina PNG)
// Double note Cassandre / Nicolas + Mot souvenir + Web Share API / Export PNG
// ============================================================================

import { computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getInitialPosterUrl } from './posterService.js?v=12';
import { escapeHtml } from '../engine/tilt3d.js?v=12';

function loadCorsImage(url, timeoutMs = 1900) {
  if (!url || typeof Image === 'undefined' || url.startsWith('data:image/svg')) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawStarString(stars) {
  const n = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function drawFallbackPoster(ctx, x, y, w, h, movie) {
  const [c1, c2, c3] = Array.isArray(movie?.palette) && movie.palette.length >= 3
    ? movie.palette
    : ['#c47a83', '#2a1d20', '#f3b37a'];

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.65, c2);
  grad.addColorStop(1, '#0e0b0a');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x + w * 0.55, y + h * 0.4, w * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#fbf6f0';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  const lines = wrapCanvasText(ctx, movie?.title || 'CinéDuo', w - 40, 4);
  lines.forEach((line, i) => {
    ctx.fillText(line, x + 22, y + h - 42 - (lines.length - 1 - i) * 38);
  });
}

/**
 * Draws a crisp Retina vintage cinema ticket on a 900x1280 HTMLCanvasElement.
 * Safe against CORS canvas tainting so toBlob() always succeeds.
 */
export async function renderCinemaTicketCanvas(canvas, movie, options = {}) {
  const W = 900;
  const H = 1280;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const herName = options.herName || 'Cassandre';
  const hisName = options.hisName || 'Nicolas';
  const herStars = Math.max(1, Math.min(5, Math.round(Number(options.herStars) || 5)));
  const hisStars = Math.max(1, Math.min(5, Math.round(Number(options.hisStars) || 5)));
  const memoryNote = String(options.memoryNote || '').trim();
  const dateObj = options.dateTs ? new Date(options.dateTs) : new Date();
  const dateLabel = dateObj.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const endTimeLabel = computeEndTime(movie?.duration || 110).formatted;
  const [c1, c2] = Array.isArray(movie?.palette) && movie.palette.length >= 2
    ? movie.palette
    : ['#d4845a', '#241814'];

  // Outer backdrop
  ctx.fillStyle = '#0b0807';
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(W * 0.5, 220, 40, W * 0.5, 220, 620);
  glow.addColorStop(0, 'rgba(243, 179, 122, 0.22)');
  glow.addColorStop(0.6, 'rgba(244, 63, 94, 0.08)');
  glow.addColorStop(1, 'rgba(11, 8, 7, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Ticket card shape with side notches
  const tx = 56;
  const ty = 48;
  const tw = W - 112;
  const th = H - 96;
  const notchY = 930;
  const notchR = 26;

  ctx.save();
  drawRoundedRect(ctx, tx, ty, tw, th, 34);
  const cardGrad = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
  cardGrad.addColorStop(0, '#1e1613');
  cardGrad.addColorStop(0.55, '#15100e');
  cardGrad.addColorStop(1, '#221714');
  ctx.fillStyle = cardGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(243, 179, 122, 0.42)';
  ctx.stroke();

  // Inner decorative double hairline
  drawRoundedRect(ctx, tx + 16, ty + 16, tw - 32, th - 32, 24);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 232, 212, 0.14)';
  ctx.stroke();

  // Header brand strip
  ctx.fillStyle = '#f3b37a';
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CINÉDUO · BILLET OFFICIEL', tx + 46, ty + 68);

  ctx.fillStyle = 'rgba(251, 246, 240, 0.65)';
  ctx.font = '600 20px "Inter", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('SALLE PRIVÉE · N° 02', tx + tw - 46, ty + 68);

  // Top divider
  ctx.strokeStyle = 'rgba(243, 179, 122, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tx + 46, ty + 90);
  ctx.lineTo(tx + tw - 46, ty + 90);
  ctx.stroke();

  // Poster frame (left) + Movie info (right)
  const px = tx + 46;
  const py = ty + 120;
  const pw = 250;
  const ph = 375;

  ctx.save();
  drawRoundedRect(ctx, px, py, pw, ph, 18);
  ctx.clip();

  const posterUrl = getInitialPosterUrl(movie);
  const loadedImg = await loadCorsImage(posterUrl);
  let drewRealImg = false;
  if (loadedImg) {
    try {
      ctx.drawImage(loadedImg, px, py, pw, ph);
      // Verify canvas is not tainted before keeping it
      ctx.getImageData(px + 2, py + 2, 1, 1);
      drewRealImg = true;
    } catch {
      drewRealImg = false;
    }
  }
  if (!drewRealImg) {
    drawFallbackPoster(ctx, px, py, pw, ph, movie);
  }
  ctx.restore();

  // Poster border
  drawRoundedRect(ctx, px, py, pw, ph, 18);
  ctx.strokeStyle = 'rgba(255, 232, 212, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Right column details
  const ix = px + pw + 38;
  const iw = tx + tw - 46 - ix;
  let cy = py + 32;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3b37a';
  ctx.font = '700 20px "Inter", sans-serif';
  const genresText = (movie?.genres || ['Cinéma']).slice(0, 2).join(' · ').toUpperCase();
  ctx.fillText(genresText, ix, cy);
  cy += 52;

  ctx.fillStyle = '#fbf6f0';
  ctx.font = '800 44px "Plus Jakarta Sans", "Inter", sans-serif';
  const titleLines = wrapCanvasText(ctx, movie?.title || 'Séance CinéDuo', iw, 3);
  titleLines.forEach((line) => {
    ctx.fillText(line, ix, cy);
    cy += 52;
  });
  cy += 10;

  ctx.fillStyle = 'rgba(251, 246, 240, 0.78)';
  ctx.font = '600 23px "Inter", sans-serif';
  ctx.fillText(
    `${movie?.year || ''}  ·  ${formatDuration(movie?.duration || 110)}  ·  ★ ${Number(movie?.rating || 7.5).toFixed(1)}`,
    ix,
    cy
  );
  cy += 42;

  // Date & couple pill
  drawRoundedRect(ctx, ix, cy - 26, iw, 48, 12);
  ctx.fillStyle = 'rgba(243, 179, 122, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(243, 179, 122, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#f6c99e';
  ctx.font = '700 20px "Inter", sans-serif';
  const capDate = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);
  ctx.fillText(capDate, ix + 16, cy + 5);
  cy += 52;

  ctx.fillStyle = 'rgba(251, 246, 240, 0.68)';
  ctx.font = '600 19px "Inter", sans-serif';
  ctx.fillText(`Séance de ${herName} & ${hisName} · Fin estimée ${endTimeLabel}`, ix, cy);

  // Ratings Dual Card Row
  const ry = py + ph + 44;
  const rGap = 24;
  const rBoxW = (tw - 92 - rGap) / 2;
  const rBoxH = 148;

  [
    { name: herName, stars: herStars, x: tx + 46, accent: '#f47294' },
    { name: hisName, stars: hisStars, x: tx + 46 + rBoxW + rGap, accent: '#f3b37a' }
  ].forEach((person) => {
    drawRoundedRect(ctx, person.x, ry, rBoxW, rBoxH, 20);
    ctx.fillStyle = 'rgba(255, 244, 232, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 228, 205, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(251, 246, 240, 0.72)';
    ctx.font = '700 21px "Inter", sans-serif';
    ctx.fillText(`AVIS DE ${person.name.toUpperCase()}`, person.x + rBoxW / 2, ry + 42);

    ctx.fillStyle = person.accent;
    ctx.font = '700 44px "Inter", sans-serif';
    ctx.fillText(drawStarString(person.stars), person.x + rBoxW / 2, ry + 98);

    ctx.fillStyle = 'rgba(251, 246, 240, 0.62)';
    ctx.font = '600 19px "Inter", sans-serif';
    ctx.fillText(`${person.stars} / 5`, person.x + rBoxW / 2, ry + 130);
  });

  // Memory Quote Box
  const my = ry + rBoxH + 30;
  const mh = 132;
  drawRoundedRect(ctx, tx + 46, my, tw - 92, mh, 20);
  ctx.fillStyle = 'rgba(243, 179, 122, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(243, 179, 122, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3b37a';
  ctx.font = '700 17px "Inter", sans-serif';
  ctx.fillText('SOUVENIR DE LA SOIRÉE', W / 2, my + 34);

  const quote = memoryNote
    ? `« ${memoryNote} »`
    : (herStars === 5 && hisStars === 5
      ? `« Coup de cœur unanime 5★ de ${herName} & ${hisName} ! »`
      : `« Belle séance cinéma partagée entre ${herName} & ${hisName}. »`);
  ctx.fillStyle = '#fbf6f0';
  ctx.font = '600 24px "Plus Jakarta Sans", "Inter", sans-serif';
  const qLines = wrapCanvasText(ctx, quote, tw - 150, 2);
  qLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, my + 74 + idx * 34);
  });

  // Perforated Tear Line + Side Cutout Notches
  ctx.strokeStyle = 'rgba(243, 179, 122, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(tx + notchR + 12, notchY);
  ctx.lineTo(tx + tw - notchR - 12, notchY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Punch cutout circles in outer background color
  ctx.fillStyle = '#0b0807';
  ctx.beginPath();
  ctx.arc(tx, notchY, notchR, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(tx + tw, notchY, notchR, 0, Math.PI * 2);
  ctx.fill();

  // Stub Footer: Barcode + Couple Signature
  const stubTop = notchY + 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3b37a';
  ctx.font = '800 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${herName} & ${hisName}`, tx + 46, stubTop + 34);

  ctx.fillStyle = 'rgba(251, 246, 240, 0.65)';
  ctx.font = '600 19px "Inter", sans-serif';
  ctx.fillText('ADMISSION POUR DEUX · CARNET CINÉDUO', tx + 46, stubTop + 68);
  ctx.fillText(`#CINEDUO-${String(movie?.year || '2026')}`, tx + 46, stubTop + 102);

  // Decorative deterministic cinema barcode (right side of stub)
  const bxStart = tx + tw - 310;
  const byStart = stubTop + 8;
  const seedStr = `${movie?.id || 'film'}-${herStars}-${hisStars}`;
  let bx = bxStart;
  ctx.fillStyle = 'rgba(251, 246, 240, 0.85)';
  for (let i = 0; i < 42 && bx < tx + tw - 48; i++) {
    const code = seedStr.charCodeAt(i % seedStr.length) + i * 17;
    const barW = (code % 4 === 0) ? 6 : (code % 2 === 0 ? 3 : 2);
    const gapW = (code % 3 === 0) ? 5 : 3;
    ctx.fillRect(bx, byStart, barW, 96);
    bx += barW + gapW;
  }

  // Bottom color accent ribbon
  const ribGrad = ctx.createLinearGradient(tx + 46, 0, tx + tw - 46, 0);
  ribGrad.addColorStop(0, c1);
  ribGrad.addColorStop(0.5, '#f3b37a');
  ribGrad.addColorStop(1, c2);
  ctx.fillStyle = ribGrad;
  drawRoundedRect(ctx, tx + 46, ty + th - 66, tw - 92, 10, 5);
  ctx.fill();

  ctx.restore();
  return canvas;
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), 'image/png', 0.96);
    } catch {
      resolve(null);
    }
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Opens the Cinema Ticket Souvenir customization & share modal.
 */
export function openShareTicketModal(movie, ctx) {
  if (!movie || typeof document === 'undefined') return;
  const { store, showToast, onClose } = ctx;
  const modal = document.getElementById('ticket-modal');
  const body = document.getElementById('ticket-modal-body');
  if (!modal || !body) return;

  const state = store.getState();
  const { herName, hisName } = state.couple;
  const watchedEntry = store.getWatchedEntry(movie.id);

  let herStars = Number(watchedEntry?.herStars ?? watchedEntry?.stars ?? 5) || 5;
  let hisStars = Number(watchedEntry?.hisStars ?? watchedEntry?.stars ?? 5) || 5;
  let memoryNote = watchedEntry?.memoryNote || '';
  let saveToDiary = Boolean(watchedEntry);
  let sharedLogged = false;

  const safeSlug = String(movie.id || 'seance').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 32);
  const filename = `ticket-cineduo-${safeSlug}.png`;

  function buildStarsButtons(who, activeVal) {
    return [1, 2, 3, 4, 5].map((s) => `
      <button
        type="button"
        class="ticket-star-btn ${s <= activeVal ? 'is-lit' : ''}"
        data-ticket-star="${who}"
        data-val="${s}"
        aria-label="Note de ${who === 'her' ? escapeHtml(herName) : escapeHtml(hisName)} : ${s} sur 5"
      >★</button>
    `).join('');
  }

  body.innerHTML = `
    <div class="ticket-modal-head">
      <span class="eyebrow">🎟️ Ticket Souvenir · ${escapeHtml(herName)} &amp; ${escapeHtml(hisName)}</span>
      <h2 id="ticket-modal-title" class="section-heading" style="margin-top:8px">${escapeHtml(movie.title)}</h2>
      <p class="lead-copy" style="font-size:0.86rem">Personnalisez vos deux notes et un petit souvenir, puis partagez votre billet en un clic.</p>
    </div>

    <div class="ticket-modal-grid">
      <div class="ticket-preview-col">
        <canvas id="ticket-preview-canvas" class="ticket-preview-canvas" aria-label="Aperçu du ticket souvenir"></canvas>
      </div>

      <div class="ticket-controls-col">
        <div class="ticket-rating-box">
          <div class="ticket-rating-row">
            <span class="ticket-rating-name">${escapeHtml(herName)}</span>
            <div class="ticket-stars-row" id="ticket-her-stars">${buildStarsButtons('her', herStars)}</div>
          </div>
          <div class="ticket-rating-row">
            <span class="ticket-rating-name">${escapeHtml(hisName)}</span>
            <div class="ticket-stars-row" id="ticket-his-stars">${buildStarsButtons('his', hisStars)}</div>
          </div>
        </div>

        <label class="field-label">
          <span>Petit mot souvenir (optionnel)</span>
          <input
            id="ticket-memory-input"
            type="text"
            maxlength="110"
            value="${escapeHtml(memoryNote)}"
            placeholder="ex. Vu sous le plaid avec des crêpes !"
            autocomplete="off"
          />
        </label>

        ${!watchedEntry ? `
          <label class="ticket-check-row">
            <input id="ticket-save-diary" type="checkbox" checked />
            <span>Enregistrer aussi vos notes dans le Carnet Ciné</span>
          </label>
        ` : `<p style="margin:0;font-size:0.78rem;color:var(--accent-amber)">✓ Synchronisé automatiquement avec votre Carnet Ciné.</p>`}

        <div class="ticket-share-actions">
          <button type="button" id="ticket-share-btn" class="btn btn-primary btn-lg">📤 Partager le ticket</button>
          <button type="button" id="ticket-download-btn" class="btn btn-secondary">⬇ Télécharger PNG</button>
        </div>
      </div>
    </div>
  `;

  modal.hidden = false;
  document.body.style.overflow = 'hidden';

  const canvas = body.querySelector('#ticket-preview-canvas');
  const memInput = body.querySelector('#ticket-memory-input');
  const diaryCheck = body.querySelector('#ticket-save-diary');
  if (diaryCheck) saveToDiary = diaryCheck.checked;

  let redrawTimer = null;
  function scheduleRedraw() {
    if (redrawTimer) clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => {
      renderCinemaTicketCanvas(canvas, movie, {
        herName,
        hisName,
        herStars,
        hisStars,
        memoryNote,
        dateTs: watchedEntry?.watchedAt || Date.now()
      });
    }, 60);
  }

  function persistIfNeeded() {
    if (watchedEntry || saveToDiary) {
      store.updateWatchedDetails(movie.id, {
        herStars,
        hisStars,
        memoryNote,
        markIfMissing: true,
        movie
      });
    }
  }

  function bindStarClicks() {
    body.querySelectorAll('[data-ticket-star]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const who = btn.dataset.ticketStar;
        const val = Number(btn.dataset.val) || 5;
        if (who === 'her') {
          herStars = val;
          body.querySelector('#ticket-her-stars').innerHTML = buildStarsButtons('her', herStars);
        } else {
          hisStars = val;
          body.querySelector('#ticket-his-stars').innerHTML = buildStarsButtons('his', hisStars);
        }
        bindStarClicks();
        if (watchedEntry) persistIfNeeded();
        scheduleRedraw();
      });
    });
  }
  bindStarClicks();

  memInput?.addEventListener('input', () => {
    memoryNote = memInput.value;
    if (watchedEntry) persistIfNeeded();
    scheduleRedraw();
  });

  diaryCheck?.addEventListener('change', () => {
    saveToDiary = diaryCheck.checked;
  });

  function logShareOnce() {
    if (sharedLogged) return;
    sharedLogged = true;
    store.incrementStat('ticketsShared', 1);
    store.logActivity({
      type: 'ticket',
      title: `Ticket Souvenir partagé : « ${movie.title} »`,
      detail: `${herName} ${herStars}★ · ${hisName} ${hisStars}★`,
      movie
    });
  }

  body.querySelector('#ticket-share-btn')?.addEventListener('click', async () => {
    persistIfNeeded();
    await renderCinemaTicketCanvas(canvas, movie, {
      herName,
      hisName,
      herStars,
      hisStars,
      memoryNote,
      dateTs: watchedEntry?.watchedAt || Date.now()
    });
    const blob = await canvasToPngBlob(canvas);
    if (!blob) {
      showToast('Impossible de générer le ticket image.');
      return;
    }

    logShareOnce();

    const file = typeof File !== 'undefined' ? new File([blob], filename, { type: 'image/png' }) : null;
    const shareText = `🎟️ Séance CinéDuo — ${movie.title} (${herName} ${herStars}★ · ${hisName} ${hisStars}★)${memoryNote ? ` — « ${memoryNote} »` : ''}`;

    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Ticket CinéDuo — ${movie.title}`,
          text: shareText
        });
        showToast('Ticket Souvenir partagé ! 🎟️');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    // Fallback: copy image to clipboard if available + download PNG
    let copied = false;
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        copied = true;
      } catch {
        copied = false;
      }
    }
    triggerDownload(blob, filename);
    showToast(copied ? 'Ticket téléchargé et copié dans le presse-papiers ! 🎟️' : 'Ticket PNG enregistré sur votre appareil ! 🎟️');
  });

  body.querySelector('#ticket-download-btn')?.addEventListener('click', async () => {
    persistIfNeeded();
    await renderCinemaTicketCanvas(canvas, movie, {
      herName,
      hisName,
      herStars,
      hisStars,
      memoryNote,
      dateTs: watchedEntry?.watchedAt || Date.now()
    });
    const blob = await canvasToPngBlob(canvas);
    if (!blob) return;
    logShareOnce();
    triggerDownload(blob, filename);
    showToast('Ticket PNG téléchargé ! 🎟️');
  });

  // Initial render immediately
  renderCinemaTicketCanvas(canvas, movie, {
    herName,
    hisName,
    herStars,
    hisStars,
    memoryNote,
    dateTs: watchedEntry?.watchedAt || Date.now()
  });

  const closeBtn = document.getElementById('ticket-modal-close');
  const closeFn = () => {
    modal.hidden = true;
    body.innerHTML = '';
    if (typeof onClose === 'function') onClose();
  };
  if (closeBtn) closeBtn.onclick = closeFn;
  modal.onclick = (e) => {
    if (e.target === modal) closeFn();
  };
}
