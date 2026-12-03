/* ==========================================================================
   Praça Viva em Campo — Controle de Apresentação e Interações (T3.2)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  const slides = Array.from(document.querySelectorAll('.slide'));
  const dots = Array.from(document.querySelectorAll('.slide-dot'));
  const progressFill = document.getElementById('progressFill');
  const slideCounter = document.getElementById('slideCounter');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');

  let current = 0;

  function goToSlide(index) {
    const clamped = Math.max(0, Math.min(slides.length - 1, index));
    current = clamped;

    slides.forEach((slide, i) => {
      slide.classList.toggle('is-active', i === current);
    });

    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', i === current);
    });

    const pct = ((current + 1) / slides.length) * 100;
    progressFill.style.width = `${pct}%`;
    slideCounter.textContent = `${current + 1} / ${slides.length}`;

    prevBtn.disabled = current === 0;
    nextBtn.disabled = current === slides.length - 1;
  }

  prevBtn.addEventListener('click', () => goToSlide(current - 1));
  nextBtn.addEventListener('click', () => goToSlide(current + 1));

  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = Number(el.getAttribute('data-goto'));
      if (!Number.isNaN(target)) {
        goToSlide(target);
      }
    });
  });

  // Atalhos de teclado: setas, espaço, 1-8, F (tela cheia)
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      goToSlide(current + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goToSlide(current - 1);
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (/^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < slides.length) {
        goToSlide(idx);
      }
    }
  });

  // Slide 2: troca animada entre telas reais do Figma
  const featureBtns = Array.from(document.querySelectorAll('.feature-pill-btn'));
  const archPreviewImg = document.getElementById('archPreviewImg');
  const archPreviewCaption = document.getElementById('archPreviewCaption');

  featureBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.classList.contains('is-active')) return;

      featureBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');

      const screenSrc = btn.getAttribute('data-screen');
      const caption = btn.getAttribute('data-caption');

      if (archPreviewImg && screenSrc) {
        archPreviewImg.classList.add('is-swapping');
        setTimeout(() => {
          archPreviewImg.src = screenSrc;
          archPreviewImg.classList.remove('is-swapping');
        }, 160);
      }

      if (archPreviewCaption && caption) {
        archPreviewCaption.textContent = caption;
      }
    });
  });

  // Cronômetro de 5 minutos (clique: iniciar/pausar · duplo clique: reiniciar)
  const timerBtn = document.getElementById('timerBtn');
  const timerDisplay = document.getElementById('timerDisplay');
  let remaining = 300;
  let intervalId = null;

  function renderTimer() {
    const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
    const secs = String(remaining % 60).padStart(2, '0');
    timerDisplay.textContent = `${mins}:${secs}`;
    timerBtn.classList.toggle('is-warning', remaining <= 60 && remaining > 0);
  }

  timerBtn.addEventListener('click', () => {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
      timerBtn.classList.remove('is-running');
      return;
    }
    if (remaining === 0) {
      remaining = 300;
      renderTimer();
    }
    timerBtn.classList.add('is-running');
    intervalId = setInterval(() => {
      if (remaining > 0) {
        remaining -= 1;
        renderTimer();
      } else {
        clearInterval(intervalId);
        intervalId = null;
        timerBtn.classList.remove('is-running');
      }
    }, 1000);
  });

  timerBtn.addEventListener('dblclick', () => {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
      timerBtn.classList.remove('is-running');
    }
    remaining = 300;
    renderTimer();
  });

  // Tela cheia
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }
  fullscreenBtn.addEventListener('click', toggleFullscreen);

  /* ======================================================================
     Slide 7: Painel ao Vivo conectado via ntfy.sh (ra/config.js)
     ====================================================================== */
  const RA_CFG = window.PRACA_VIVA_RA;
  const liveQrImg = document.getElementById('liveQrImg');
  const liveUrlLabel = document.getElementById('liveUrlLabel');
  const liveFeedList = document.getElementById('liveFeedList');
  const liveFeedEmpty = document.getElementById('liveFeedEmpty');
  const liveStatusText = document.getElementById('liveStatusText');
  const liveResetBtn = document.getElementById('liveResetBtn');
  const kpiDen = document.getElementById('kpiDen');
  const kpiEv = document.getElementById('kpiEv');
  const kpiVol = document.getElementById('kpiVol');
  const kpiCom = document.getElementById('kpiCom');

  if (RA_CFG && liveQrImg) {
    const targetUrl = RA_CFG.liveUrl;
    liveQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&color=171c18&bgcolor=ffffff&data=${encodeURIComponent(targetUrl)}`;
    if (liveUrlLabel) {
      liveUrlLabel.textContent = targetUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    }

    const counts = { den: 0, ev: 0, vol: 0, com: 0 };
    const seenIds = new Set();

    function renderKpis() {
      kpiDen.textContent = counts.den;
      kpiEv.textContent = counts.ev;
      kpiVol.textContent = counts.vol;
      kpiCom.textContent = counts.com;
    }

    function labelForType(type) {
      if (type === 'denuncia') return 'Denúncia';
      if (type === 'apoio') return 'Apoio';
      if (type === 'evento') return 'Evento';
      if (type === 'voluntariado') return 'Voluntariado';
      return 'Comunidade';
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    function pushFeedItem(id, data) {
      if (id && seenIds.has(id)) return;
      if (id) seenIds.add(id);

      if (data.type === 'denuncia') counts.den += 1;
      else if (data.type === 'evento') counts.ev += 1;
      else if (data.type === 'voluntariado') counts.vol += 1;
      else counts.com += 1;
      renderKpis();

      if (liveFeedEmpty) liveFeedEmpty.hidden = true;

      const li = document.createElement('li');
      li.className = 'feed-item';
      li.innerHTML = `
        <div>
          <span class="feed-item-tag ${escapeHtml(data.type)}">${labelForType(data.type)}</span>
          <strong>${escapeHtml(data.title)}</strong>
          ${data.detail ? `<p>${escapeHtml(data.detail)}</p>` : ''}
        </div>
        <span class="feed-item-author">${escapeHtml(data.author || 'Anônimo')}</span>
      `;
      liveFeedList.prepend(li);
    }

    let es = null;
    function connectLive() {
      if (es) es.close();
      const sseUrl = `${RA_CFG.server}/${encodeURIComponent(RA_CFG.topic)}/sse`;
      es = new EventSource(sseUrl);
      es.onopen = () => {
        if (liveStatusText) liveStatusText.textContent = 'Conectado ao vivo';
      };
      es.onmessage = (ev) => {
        try {
          const envelope = JSON.parse(ev.data);
          if (envelope.event !== 'message' || !envelope.message) return;
          const payload = JSON.parse(envelope.message);
          pushFeedItem(envelope.id, payload);
        } catch { /* ignora mensagens não JSON */ }
      };
      es.onerror = () => {
        if (liveStatusText) liveStatusText.textContent = 'Reconectando…';
      };
    }

    if (liveResetBtn) {
      liveResetBtn.addEventListener('click', () => {
        counts.den = 0;
        counts.ev = 0;
        counts.vol = 0;
        counts.com = 0;
        renderKpis();
        liveFeedList.innerHTML = '';
        if (liveFeedEmpty) liveFeedEmpty.hidden = false;
      });
    }

    connectLive();
  }

  goToSlide(0);
});
