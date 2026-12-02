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

  goToSlide(0);
});
