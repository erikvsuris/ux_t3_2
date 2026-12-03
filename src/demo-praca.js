/* Praça Viva em Campo — slide 7, versão "praca": a praça em 3D ao vivo no telão.
   Mostra a mesma praça que aparece nos celulares, girando devagar; cada ação da turma
   (denúncia, apoio, inscrição, voluntário) acende o pin, entra no feed e soma nos contadores.
   Iniciado pelo módulo no fim do index.html, que carrega o three.js. */
(function () {
  'use strict';

  var started = false;

  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function fail() {
    whenReady(function () {
      var fb = document.querySelector('#pdCanvas .pd-canvas-fallback');
      if (fb) fb.textContent = 'Não foi possível carregar a praça em 3D. Use o botão “Plaquinha”.';
    });
  }

  function start(THREE, addons) {
    if (started) return;
    started = true;
    whenReady(function () {
      try { init(THREE, addons); } catch (err) { console.error('Praça 3D (telão):', err); fail(); }
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function relTime(t) {
    var diff = Date.now() / 1000 - t;
    if (diff < 50) return 'agora';
    if (diff < 3600) return 'há ' + Math.max(1, Math.round(diff / 60)) + ' min';
    return 'há ' + Math.floor(diff / 3600) + ' h';
  }

  function init(THREE, addons) {
    var CFG = window.PRACA_3D;
    var MAPA = window.PRACA_MAPA;
    var host = document.getElementById('pdCanvas');
    if (!host || !CFG || !MAPA || !window.PRACA_MAPA_TEXTURA) { fail(); return; }
    var slide = host.closest('.slide');
    var plaque = document.getElementById('pdPlaque');
    var feedList = document.getElementById('pdFeedList');
    var feedEmpty = document.getElementById('pdFeedEmpty');
    var statusEl = document.getElementById('pdStatus');
    var statusText = document.getElementById('pdStatusText');
    var kpiEls = {
      denuncias: document.getElementById('pdKpiDen'),
      apoios: document.getElementById('pdKpiUp'),
      voluntarios: document.getElementById('pdKpiVol'),
      inscricoes: document.getElementById('pdKpiIns'),
    };

    var sync = window.PracaSync.create({ server: CFG.server, topic: CFG.topic });
    var model = window.PracaModel.create(CFG, MAPA, sync);

    // ---------------------------------------------------------------- cena 3D
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    var scene3 = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 10, 20000);
    var praca = window.PracaScene.build(THREE, addons, MAPA, { lampsOff: Array.from(lampsOff()) });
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

    function lampsOff() {
      var off = new Set(CFG.denuncias.filter(function (d) { return d.problem === 'Lâmpada apagada'; }).map(function (d) { return d.obj; }));
      sync.state.reports.forEach(function (r) { if (r.prob === 'Lâmpada apagada') off.add(r.obj); });
      return off;
    }

    // ---------------------------------------------------------------- pins, contadores e lâmpadas
    var lastKpi = {};
    function refresh() {
      var list = model.pins();
      pins.set(list);
      praca.setPins(list);
      var off = lampsOff();
      MAPA.objects.forEach(function (o) { if (o.type === 'poste') praca.setLampOff(o.id, off.has(o.id)); });
      var k = model.kpis();
      Object.keys(kpiEls).forEach(function (key) {
        var el = kpiEls[key];
        if (!el) return;
        if (lastKpi[key] !== k[key]) {
          el.textContent = String(k[key]);
          if (lastKpi[key] != null && k[key] > lastKpi[key]) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
          lastKpi[key] = k[key];
        }
      });
      if (cardPin) renderCard();
    }
    var queued = false;
    function queueRefresh() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; refresh(); });
    }

    // ---------------------------------------------------------------- feed
    var feedSeen = new Set();
    function addFeed(item, time, live) {
      var li = document.createElement('li');
      li.className = 'feed-item' + (live ? ' is-new' : '');
      li.innerHTML =
        '<div class="feed-icon tone-' + item.tone + '">' + window.pracaIcon(item.icon) + '</div>' +
        '<div class="feed-body">' +
        '<div class="feed-top"><strong>' + esc(item.title) + '</strong></div>' +
        '<p class="feed-desc">' + esc(item.text) + '</p>' +
        '<span class="feed-meta" data-time="' + time + '" data-prefix="' + esc(item.meta) + '">' + esc(item.meta) + ' · ' + relTime(time) + '</span>' +
        '</div>';
      feedList.prepend(li);
      while (feedList.children.length > 30) feedList.lastElementChild.remove();
      if (live) setTimeout(function () { li.classList.remove('is-new'); }, 2600);
      feedEmpty.hidden = true;
    }

    sync.on(function (kind, p) {
      if (kind === 'status') { setStatus(p); return; }
      if (kind === 'change') { queueRefresh(); return; }
      if (kind !== 'event') return;
      var msg = p.msg;
      if (msg.t === 'reset') {
        feedList.innerHTML = '';
        feedSeen.clear();
        feedEmpty.hidden = false;
        lastKpi = {};
        return;
      }
      if (msg.t === 'tog') {
        var key = msg.k + '|' + msg.c;
        if (!msg.on || feedSeen.has(key)) return;
        feedSeen.add(key);
      }
      var item = model.feedItem(msg);
      if (!item) return;
      addFeed(item, p.time, p.live);
      if (p.live && item.pin) {
        var obj = item.obj || objOfPin(item.pin);
        if (obj) praca.ping(obj, kindOf(item.pin));
        setTimeout(function () { pins.flash(item.pin); }, 60);
      }
    });

    function kindOf(pinId) {
      if (pinId === CFG.evento.id) return 'evento';
      if (pinId === CFG.voluntariado.id) return 'voluntariado';
      if (pinId === CFG.comunidade.id) return 'comunidade';
      return 'denuncia';
    }
    function objOfPin(pinId) {
      if (pinId === CFG.evento.id) return CFG.evento.obj;
      if (pinId === CFG.voluntariado.id) return CFG.voluntariado.obj;
      if (pinId === CFG.comunidade.id) return CFG.comunidade.obj;
      return pinId.indexOf('den:') === 0 ? pinId.slice(4) : null;
    }

    function setStatus(s) {
      statusEl.className = 'feed-status is-' + s;
      statusText.textContent = s === 'live' ? 'Ao vivo' : s === 'error' ? 'Sem internet' : 'Conectando…';
    }

    document.getElementById('pdReset').addEventListener('click', function () {
      if (!window.confirm('Zerar a demonstração para todos? As denúncias, apoios e inscrições feitas agora serão apagados.')) return;
      sync.reset().catch(function () { window.alert('Não foi possível zerar agora. Verifique a internet.'); });
    });

    setInterval(function () {
      feedList.querySelectorAll('.feed-meta').forEach(function (m) {
        m.textContent = m.getAttribute('data-prefix') + ' · ' + relTime(Number(m.getAttribute('data-time')));
      });
    }, 20000);

    // ---------------------------------------------------------------- cartão de detalhes ao clicar num pin
    var card = document.createElement('div');
    card.className = 'pd-card';
    card.hidden = true;
    host.appendChild(card);
    var cardPin = null;
    function showCard(pinId) {
      cardPin = pinId;
      pins.setSelected(pinId);
      praca.setSelected(objOfPin(pinId));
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
      var kind = kindOf(cardPin);
      var lines = [];
      var title = model.pinLabel(cardPin);
      if (kind === 'evento') {
        var e = model.eventoCounts();
        lines = [CFG.evento.when + ' · ' + CFG.evento.where, e.participants + '/' + e.participantsMax + ' participantes · ' + e.volunteers + '/' + e.volunteersMax + ' voluntários'];
      } else if (kind === 'voluntariado') {
        var v = model.voluntariadoCounts();
        lines = [CFG.voluntariado.parent, v.filled + ' de ' + v.max + ' voluntários' + (v.faltam ? ' · faltam ' + v.faltam : ' · equipe completa')];
      } else if (kind === 'comunidade') {
        lines = [CFG.comunidade.about + ' · ' + CFG.comunidade.comments.length + ' comentários', '“' + CFG.comunidade.comments[0].text + '”'];
      } else {
        var objId = objOfPin(cardPin);
        var reports = model.reportsOf(objId);
        var c = model.denunciaCounts(objId);
        title = model.objFullName(objId);
        lines = reports.slice(-2).reverse().map(function (r) { return r.prob + ' · ' + (r.seeded ? r.status : 'Recebida'); });
        lines.push(c.ups + ' apoios · ' + c.helpers + ' querem ajudar a resolver');
      }
      card.className = 'pd-card pd-card--' + kind;
      card.innerHTML = '<button class="pd-card-x" type="button" aria-label="Fechar">' + window.pracaIcon('x') + '</button>' +
        '<span class="pd-card-kind">' + esc(window.PracaPins.KIND_LABEL[kind]) + '</span>' +
        '<strong>' + esc(title) + '</strong>' + lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('');
      card.querySelector('.pd-card-x').addEventListener('click', hideCard);
      card.hidden = false;
    }

    // ---------------------------------------------------------------- 3D ou plaquinha
    var view3d = true;
    document.querySelectorAll('[data-pd-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        view3d = btn.getAttribute('data-pd-view') === '3d';
        document.querySelectorAll('[data-pd-view]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        host.hidden = !view3d;
        plaque.hidden = view3d;
        if (view3d) { size.w = 0; fit(); }
      });
    });

    // ---------------------------------------------------------------- laço de desenho (só com o slide visível)
    var wasActive = false;
    function loop() {
      requestAnimationFrame(loop);
      var active = slide && slide.classList.contains('is-active');
      if (active && !wasActive) praca.grow();
      wasActive = active;
      if (!active || !view3d) return;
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

    sync.connect();
    refresh();
    requestAnimationFrame(loop);
  }

  window.PracaDeckDemo = { start: start, fail: fail };
})();
