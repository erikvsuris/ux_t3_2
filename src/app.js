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

  // Slide 7: mostra a versão da demonstração escolhida em ../demo-mode.js ('praca' ou 'ar')
  const demoMode = window.PRACA_DEMO_MODE_RESOLVED || 'praca';
  document.querySelectorAll('[data-demo-variant]').forEach((el) => {
    el.hidden = el.getAttribute('data-demo-variant') !== demoMode;
  });
  if (demoMode === 'ar') setupLiveFeed();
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
