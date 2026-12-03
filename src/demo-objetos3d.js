/* Praça Viva em Campo — slide 7, versão "objetos": a praça em 3D no meio do painel do Erik.
   Cada plaquinha da sala (ra/config.js) é um ponto desta praça:
     mesa → mesa PV-0142 · parede → chafariz (mutirão) · cadeira/lixeira → canteiro · luminária → deque
   As ações chegam pelo painel ao vivo (setupObjetosFeed em app.js), que dispara o evento
   'pv:objetos' na janela; aqui só atualizamos os pins e acendemos o ponto na praça.
   Iniciado pelo módulo no fim do index.html, que carrega o three.js. */
(function () {
  'use strict';

  // alvo do Erik → objeto da praça 3D (mesmos ids de praca/config.js)
  var POINTS = {
    'mesa-pv0142': { obj: 'mesa-pv0142', kind: 'denuncia' },
    'evento-mutirao': { obj: 'chafariz', kind: 'evento' },
    'vol-canteiros': { obj: 'canteiro-3', kind: 'voluntariado' },
    'com-conversa': { obj: 'deque', kind: 'comunidade' },
  };
  var TARGET_OF_TYPE = {
    denuncia: 'mesa-pv0142', apoio: 'mesa-pv0142',
    evento: 'evento-mutirao', voluntariado: 'vol-canteiros', comunidade: 'com-conversa',
  };

  // notificações do modo tela cheia
  var MAX_TOASTS = 5;
  var TOAST = {
    denuncia: { label: 'Denúncia', icon: 'triangle-alert' },
    apoio: { label: 'Apoio', icon: 'thumbs-up' },
    evento: { label: 'Evento', icon: 'calendar-days' },
    voluntariado: { label: 'Voluntariado', icon: 'heart-handshake' },
    comunidade: { label: 'Comunidade', icon: 'message-circle' },
  };

  var started = false;
  var state = freshState();
  var recent = [];
  var onChange = null;

  function freshState() { return { ups: 0, problems: [], ins: 0, vol: 0, com: 0 }; }

  // as ações são guardadas desde já, mesmo antes de a cena 3D terminar de carregar
  window.addEventListener('pv:objetos', function (ev) {
    var d = ev.detail || {};
    if (d.type === 'apoio') state.ups += 1;
    else if (d.type === 'denuncia') state.problems.push(problemOf(d.title));
    else if (d.type === 'evento') state.ins += 1;
    else if (d.type === 'voluntariado') state.vol += 1;
    else state.com += 1;
    var item = { d: d, time: Date.now() };
    recent.push(item);
    if (recent.length > MAX_TOASTS) recent.shift();
    if (onChange) onChange(TARGET_OF_TYPE[d.type] || 'com-conversa', item);
  });
  window.addEventListener('pv:objetos-reset', function () {
    state = freshState();
    recent = [];
    if (onChange) onChange(null, null);
  });

  function relTime(ms) {
    var diff = (Date.now() - ms) / 1000;
    if (diff < 50) return 'agora';
    if (diff < 3600) return 'há ' + Math.max(1, Math.round(diff / 60)) + ' min';
    return 'há ' + Math.floor(diff / 3600) + ' h';
  }

  // "Mesa da Praça: Tampo rachado" → "Tampo rachado"
  function problemOf(title) {
    var s = String(title || '');
    var i = s.indexOf(':');
    return (i >= 0 ? s.slice(i + 1) : s).trim() || 'Nova denúncia';
  }

  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function fail() {
    whenReady(function () {
      var fb = document.querySelector('#poCanvas .pd-canvas-fallback');
      if (fb) fb.textContent = 'Não foi possível carregar a praça em 3D.';
    });
  }

  function start(THREE, addons) {
    if (started) return;
    started = true;
    whenReady(function () {
      try { init(THREE, addons); } catch (err) { console.error('Praça 3D (objetos):', err); fail(); }
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function init(THREE, addons) {
    var RA = window.PRACA_VIVA_RA;
    var MAPA = window.PRACA_MAPA;
    var host = document.getElementById('poCanvas');
    if (!host || !RA || !MAPA || !window.PRACA_MAPA_TEXTURA || !window.PracaScene || !window.PracaPins) { fail(); return; }
    var slide = host.closest('.slide');
    var variant = host.closest('[data-demo-variant]');
    var targets = {};
    RA.targets.forEach(function (t) { if (POINTS[t.id]) targets[t.id] = t; });

    // ---------------------------------------------------------------- cena 3D
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    var scene3 = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 10, 20000);
    var praca = window.PracaScene.build(THREE, addons, MAPA, { lampsOff: [] });
    scene3.add(praca.root);
    var tex = new THREE.TextureLoader().load(window.PRACA_MAPA_TEXTURA);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    praca.addBoard(tex);

    var controls = new addons.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = 1.2;
    controls.target.set(0, 0, 10);
    camera.position.set(0, Math.sin(50 * Math.PI / 180) * 1500, Math.cos(50 * Math.PI / 180) * 1500 + 10);

    var pins = window.PracaPins.create(host, { large: true, animateNew: true, onTap: function (id) { showCard(id); } });
    var tmpV = new THREE.Vector3();
    var size = { w: 0, h: 0 };

    function fit() {
      var w = host.clientWidth, h = host.clientHeight;
      if (!w || !h || (w === size.w && h === size.h)) return;
      size.w = w; size.h = h;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = w + 'px';
      renderer.domElement.style.height = h + 'px';
      camera.aspect = w / h;
      var vfov = camera.fov * Math.PI / 180;
      var hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      var d = Math.max(620 / Math.tan(hfov / 2), 560 / Math.tan(vfov / 2));
      if (isFull) d *= 1.3; // tela cheia: folga para os cantos não saírem da tela enquanto gira
      var dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1) dir.set(0, Math.sin(50 * Math.PI / 180), Math.cos(50 * Math.PI / 180));
      dir.normalize().multiplyScalar(d);
      camera.position.copy(controls.target).add(dir);
      controls.minDistance = d * 0.5;
      controls.maxDistance = d * 1.3;
      camera.updateProjectionMatrix();
    }

    // ---------------------------------------------------------------- números de cada ponto
    function info(id) {
      var t = targets[id];
      if (id === 'mesa-pv0142') {
        var rep = t.existingReport || {};
        var latest = state.problems.length ? state.problems[state.problems.length - 1] : (rep.problem || t.pinSub);
        var ups = (rep.upsBase || 0) + state.ups;
        return {
          label: t.pinTitle + ': ' + latest, badge: '+' + ups,
          lines: [
            (state.problems.length ? state.problems.length + ' nova(s) denúncia(s) agora · ' : '') + (rep.problem || '') + ' · ' + (rep.status || ''),
            ups + ' apoios · ' + t.roomHint + ' (' + t.code + ')',
          ],
          fresh: state.problems.length > 0,
        };
      }
      if (id === 'evento-mutirao') {
        var e = t.event;
        var part = Math.min(e.participantsMax, e.participantsBase + state.ins);
        var vagas = e.participantsMax - part;
        return {
          label: t.pinTitle, badge: vagas ? vagas + ' vagas' : 'lotado',
          lines: [e.when + ' · ' + e.where, part + '/' + e.participantsMax + ' participantes · ' + t.roomHint],
        };
      }
      if (id === 'vol-canteiros') {
        var v = t.volunteer;
        var filled = Math.min(v.max, v.filledBase + state.vol);
        var faltam = v.max - filled;
        return {
          label: t.pinTitle, badge: faltam ? 'faltam ' + faltam : 'completo',
          lines: [v.parent + ' · ' + v.when, filled + ' de ' + v.max + ' voluntários · ' + t.roomHint],
        };
      }
      var c = t.community;
      var n = c.comments.length + state.com;
      return {
        label: t.pinTitle, badge: String(n),
        lines: [c.about + ' · ' + n + ' comentários', '“' + c.comments[0].text + '”'],
      };
    }

    function refresh() {
      var list = Object.keys(targets).map(function (id) {
        var i = info(id);
        return { id: id, kind: POINTS[id].kind, obj: POINTS[id].obj, label: i.label, badge: i.badge, fresh: !!i.fresh };
      });
      pins.set(list);
      praca.setPins(list);
      if (cardPin) renderCard();
    }

    onChange = function (id, item) {
      refresh();
      if (item) addToast(item, true);
      else if (!id) toastList.innerHTML = '';
      updateToastEmpty();
      if (!id || !targets[id]) return;
      praca.ping(POINTS[id].obj, POINTS[id].kind);
      setTimeout(function () { pins.flash(id); }, 60);
    };

    // ---------------------------------------------------------------- modo tela cheia: só a praça + notificações
    var full = document.createElement('div');
    full.className = 'po-full';
    full.hidden = true;
    full.setAttribute('role', 'dialog');
    full.setAttribute('aria-label', 'Praça da Turma em tela cheia');
    full.innerHTML =
      '<div class="po-full-stage"></div>' +
      '<div class="po-full-top">' +
        '<span class="po-full-title"><span class="live-dot"></span>Praça da Turma · ao vivo</span>' +
        '<button class="po-full-exit" type="button">' + window.pracaIcon('x') + 'Sair <kbd>M</kbd></button>' +
      '</div>' +
      '<div class="po-full-side">' +
        '<ol class="po-toasts" aria-live="polite"></ol>' +
        '<div class="po-toasts-empty">' + window.pracaIcon('radio-tower') + '<span>Aguardando ações da turma…</span></div>' +
      '</div>';
    document.body.appendChild(full);
    var fullStage = full.querySelector('.po-full-stage');
    var toastList = full.querySelector('.po-toasts');
    var toastEmpty = full.querySelector('.po-toasts-empty');
    var marker = document.createComment('poCanvas');
    var isFull = false;

    function addToast(item, animate) {
      var d = item.d || {};
      var t = TOAST[d.type] || TOAST.comunidade;
      var kind = TOAST[d.type] ? d.type : 'comunidade';
      var li = document.createElement('li');
      li.className = 'po-toast po-toast--' + kind + (animate ? ' is-new' : '');
      li.innerHTML =
        '<span class="po-toast-ico">' + window.pracaIcon(t.icon) + '</span>' +
        '<div class="po-toast-body">' +
          '<span class="po-toast-kind">' + esc(t.label) + ' · <span class="po-toast-time" data-time="' + item.time + '">' + relTime(item.time) + '</span></span>' +
          '<strong>' + esc(d.title) + '</strong>' +
          (d.detail ? '<p>' + esc(d.detail) + '</p>' : '') +
          '<span class="po-toast-who">' + esc(d.author || 'Anônimo') + '</span>' +
        '</div>';
      toastList.prepend(li);
      while (toastList.children.length > MAX_TOASTS) toastList.lastElementChild.remove();
      if (animate) setTimeout(function () { li.classList.remove('is-new'); }, 2600);
    }
    function updateToastEmpty() { toastEmpty.hidden = toastList.children.length > 0; }

    function enterFull() {
      if (isFull) return;
      isFull = true;
      toastList.innerHTML = '';
      recent.forEach(function (item) { addToast(item, false); });
      updateToastEmpty();
      host.parentNode.insertBefore(marker, host);
      fullStage.appendChild(host);
      full.hidden = false;
      document.body.classList.add('po-full-open');
    }
    function exitFull() {
      if (!isFull) return;
      isFull = false;
      marker.parentNode.insertBefore(host, marker);
      marker.remove();
      full.hidden = true;
      document.body.classList.remove('po-full-open');
    }

    full.querySelector('.po-full-exit').addEventListener('click', exitFull);
    var fullBtn = document.getElementById('poFullBtn');
    if (fullBtn) fullBtn.addEventListener('click', enterFull);
    document.addEventListener('keydown', function (e) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].indexOf(document.activeElement.tagName) >= 0) return;
      if (e.key === 'Escape' && isFull) { exitFull(); return; }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var visible = slide && slide.classList.contains('is-active') && !(variant && variant.hidden);
        if (isFull) exitFull();
        else if (visible) enterFull();
      }
    });
    setInterval(function () {
      toastList.querySelectorAll('.po-toast-time').forEach(function (el) {
        el.textContent = relTime(Number(el.getAttribute('data-time')));
      });
    }, 20000);

    // ---------------------------------------------------------------- cartão ao clicar num pin
    var card = document.createElement('div');
    card.className = 'pd-card';
    card.hidden = true;
    host.appendChild(card);
    var cardPin = null;
    function showCard(id) {
      cardPin = id;
      pins.setSelected(id);
      praca.setSelected(POINTS[id].obj);
      controls.autoRotate = false;
      renderCard();
    }
    function hideCard() {
      cardPin = null;
      card.hidden = true;
      pins.setSelected(null);
      praca.setSelected(null);
      controls.autoRotate = true;
    }
    function renderCard() {
      var kind = POINTS[cardPin].kind;
      var i = info(cardPin);
      card.className = 'pd-card pd-card--' + kind;
      card.innerHTML = '<button class="pd-card-x" type="button" aria-label="Fechar">' + window.pracaIcon('x') + '</button>' +
        '<span class="pd-card-kind">' + esc(window.PracaPins.KIND_LABEL[kind]) + '</span>' +
        '<strong>' + esc(i.label) + '</strong>' + i.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('');
      card.querySelector('.pd-card-x').addEventListener('click', hideCard);
      card.hidden = false;
    }

    // ---------------------------------------------------------------- laço de desenho (só com o slide visível)
    var wasActive = false;
    function loop() {
      requestAnimationFrame(loop);
      var active = slide && slide.classList.contains('is-active') && !(variant && variant.hidden);
      if (active && !wasActive) praca.grow();
      wasActive = active;
      if (!active) { exitFull(); return; } // mudou de slide com a tela cheia aberta
      fit();
      controls.update();
      praca.update(performance.now());
      renderer.render(scene3, camera);
      var w = size.w, h = size.h;
      pins.update(function (pin) {
        if (!praca.pinLocalPosition(pin.obj, tmpV)) return null;
        praca.root.localToWorld(tmpV);
        tmpV.project(camera);
        if (tmpV.z > 1 || tmpV.z < -1) return null;
        return { x: (tmpV.x + 1) / 2 * w, y: (1 - tmpV.y) / 2 * h, visible: true };
      }, w);
    }

    refresh();
    requestAnimationFrame(loop);
  }

  window.PracaObjetos3D = { start: start, fail: fail };
})();
