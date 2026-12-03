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

  // Slide 7: mostra a versão da demonstração escolhida em ../demo-mode.js ('objetos', 'praca' ou 'ar')
  const demoMode = window.PRACA_DEMO_MODE_RESOLVED || 'objetos';
  document.querySelectorAll('[data-demo-variant]').forEach((el) => {
    el.hidden = el.getAttribute('data-demo-variant') !== demoMode;
  });
  if (demoMode === 'ar') setupLiveFeed();
  if (demoMode === 'objetos') setupObjetosFeed();
  goToSlide(0);
});

/* --------------------------------------------------------------------------
   Slide 7: painel ao vivo. As denúncias enviadas pelos celulares (página ar/)
   chegam pelo ntfy.sh via Server-Sent Events. Configuração em ../ar/config.js.
   -------------------------------------------------------------------------- */
function setupLiveFeed() {
  const cfg = window.PRACA_VIVA_DEMO;
  const list = document.getElementById('feedList');
  if (!cfg || !list) return;

  const countEl = document.getElementById('feedCount');
  const emptyEl = document.getElementById('feedEmpty');
  const statusEl = document.getElementById('feedStatus');
  const statusText = document.getElementById('feedStatusText');
  const resetBtn = document.getElementById('feedReset');

  const SINCE_KEY = `pv-demo-since:${cfg.topic}`;
  const MAX_SESSION = 3 * 60 * 60; // depois de 3 h o painel recomeça sozinho
  const seen = new Set();
  let count = 0;
  let source = null;

  const nowSec = () => Math.floor(Date.now() / 1000);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
  };

  function sessionStart() {
    const saved = Number(store.get(SINCE_KEY));
    if (saved && nowSec() - saved < MAX_SESSION) return saved;
    const start = nowSec();
    store.set(SINCE_KEY, String(start));
    return start;
  }

  function setStatus(kind, text) {
    statusEl.className = `feed-status is-${kind}`;
    statusText.textContent = text;
  }

  function relTime(t) {
    const diff = nowSec() - t;
    if (diff < 45) return 'agora';
    if (diff < 3600) return `há ${Math.max(1, Math.round(diff / 60))} min`;
    return `há ${Math.floor(diff / 3600)} h`;
  }

  function addReport(r, time) {
    const cat = cfg.categories[r.cat] || cfg.categories.outro;

    const li = document.createElement('li');
    li.className = 'feed-item is-new';

    const icon = document.createElement('div');
    icon.className = `feed-icon tone-${cat.tone}`;
    const i = document.createElement('i');
    i.setAttribute('data-lucide', cat.icon);
    i.setAttribute('width', '22');
    i.setAttribute('height', '22');
    icon.appendChild(i);

    const body = document.createElement('div');
    body.className = 'feed-body';
    const top = document.createElement('div');
    top.className = 'feed-top';
    const title = document.createElement('strong');
    title.textContent = cat.label;
    const proto = document.createElement('span');
    proto.className = 'feed-proto';
    proto.textContent = `#${String(r.id || '').replace(/\D/g, '').slice(0, 6)}`;
    top.append(title, proto);
    body.appendChild(top);

    const desc = String(r.desc || '').trim().slice(0, 140);
    if (desc) {
      const p = document.createElement('p');
      p.className = 'feed-desc';
      p.textContent = `“${desc}”`;
      body.appendChild(p);
    }

    const who = String(r.name || '').trim().slice(0, 24) || 'Anônimo';
    const meta = document.createElement('span');
    meta.className = 'feed-meta';
    meta.dataset.time = String(time);
    meta.dataset.prefix = `${cfg.asset.name} ${cfg.asset.code} · ${who} · ${r.via === 'ar' ? 'via RA' : 'via QR code'}`;
    meta.textContent = `${meta.dataset.prefix} · ${relTime(time)}`;
    body.appendChild(meta);

    li.append(icon, body);
    list.prepend(li);
    while (list.children.length > 30) list.lastElementChild.remove();
    if (window.lucide) window.lucide.createIcons();
    setTimeout(() => li.classList.remove('is-new'), 2600);

    count += 1;
    countEl.textContent = String(count);
    countEl.classList.remove('bump');
    void countEl.offsetWidth;
    countEl.classList.add('bump');
    emptyEl.hidden = true;
  }

  function handle(msg) {
    if (!msg || msg.event !== 'message' || seen.has(msg.id)) return;
    seen.add(msg.id);
    let report;
    try { report = JSON.parse(msg.message); } catch (e) { return; }
    if (!report || report.v !== 1) return;
    addReport(report, msg.time || nowSec());
  }

  function connect() {
    if (source) source.close();
    if (!('EventSource' in window)) {
      setStatus('error', 'Sem tempo real');
      return;
    }
    setStatus('connecting', 'Conectando…');
    source = new EventSource(`${cfg.server}/${encodeURIComponent(cfg.topic)}/sse?since=${sessionStart()}`);
    source.addEventListener('open', () => setStatus('live', 'Ao vivo'));
    source.onmessage = (ev) => {
      try { handle(JSON.parse(ev.data)); } catch (e) { /* mensagem inválida */ }
    };
    source.onerror = () => {
      if (navigator.onLine === false) setStatus('error', 'Sem internet');
      else setStatus('connecting', 'Reconectando…');
    };
  }

  resetBtn.addEventListener('click', () => {
    store.set(SINCE_KEY, String(nowSec()));
    seen.clear();
    count = 0;
    countEl.textContent = '0';
    list.innerHTML = '';
    emptyEl.hidden = false;
    connect();
  });

  setInterval(() => {
    list.querySelectorAll('.feed-meta').forEach((m) => {
      m.textContent = `${m.dataset.prefix} · ${relTime(Number(m.dataset.time))}`;
    });
  }, 20000);

  connect();
}

/* --------------------------------------------------------------------------
   Slide 7, versão "objetos" (Erik): painel ao vivo conectado via ntfy.sh.
   As ações chegam da página ra/ no celular. Configuração em ../ra/config.js.
   -------------------------------------------------------------------------- */
function setupObjetosFeed() {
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
    liveQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=6&color=171c18&bgcolor=ffffff&data=${encodeURIComponent(targetUrl)}`;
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

      // a praça em 3D (src/demo-objetos3d.js) acende o ponto correspondente
      window.dispatchEvent(new CustomEvent('pv:objetos', { detail: data }));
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
        window.dispatchEvent(new CustomEvent('pv:objetos-reset'));
      });
    }

    connectLive();
  }
}
