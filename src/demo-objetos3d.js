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

  var started = false;
  var state = freshState();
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
    if (onChange) onChange(TARGET_OF_TYPE[d.type] || 'com-conversa');
  });
  window.addEventListener('pv:objetos-reset', function () {
    state = freshState();
    if (onChange) onChange(null);
  });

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

    onChange = function (id) {
      refresh();
      if (!id || !targets[id]) return;
      praca.ping(POINTS[id].obj, POINTS[id].kind);
      setTimeout(function () { pins.flash(id); }, 60);
    };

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
      if (!active) return;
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
