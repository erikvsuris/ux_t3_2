/* Praça Viva em Campo — pins clicáveis (HTML) por cima da cena 3D.
   A cada quadro recebem a posição projetada na tela; quando se sobrepõem, os de menor
   prioridade ficam só com o ícone. Usado no celular e no telão. */
(function () {
  'use strict';

  var ICON = { evento: 'calendar-days', denuncia: 'triangle-alert', voluntariado: 'heart-handshake', comunidade: 'message-circle' };
  var KIND_LABEL = { evento: 'Evento', denuncia: 'Denúncia', voluntariado: 'Voluntariado', comunidade: 'Comunidade' };
  var PRIO = { evento: 2, voluntariado: 3, comunidade: 3.5, denuncia: 4 };

  function create(container, opts) {
    opts = opts || {};
    var layer = document.createElement('div');
    layer.className = 'pv-pins' + (opts.large ? ' is-large' : '');
    container.appendChild(layer);
    var items = new Map();
    var selected = null;

    function measure(it) {
      it.w = it.body.offsetWidth || 160;
      it.h = it.body.offsetHeight || 40;
      it.compactW = (it.dot.offsetWidth || 32) + 10;
    }

    function render(it, pin) {
      var changed = it.label !== pin.label || it.badge !== pin.badge;
      it.pin = pin;
      if (it.label !== pin.label) { it.labelEl.textContent = pin.label; it.label = pin.label; }
      if (it.badge !== pin.badge) {
        it.badgeEl.textContent = pin.badge || '';
        it.badgeEl.hidden = !pin.badge;
        it.badge = pin.badge;
      }
      it.el.classList.toggle('is-mine', !!pin.mine);
      it.el.classList.toggle('is-fresh', !!pin.fresh);
      it.el.setAttribute('aria-label', KIND_LABEL[pin.kind] + ': ' + pin.label + (pin.badge ? ' (' + pin.badge + ')' : ''));
      if (changed) it.needsMeasure = true;
    }

    function set(list) {
      var keep = {};
      list.forEach(function (pin) {
        keep[pin.id] = true;
        var it = items.get(pin.id);
        if (!it) {
          var el = document.createElement('button');
          el.type = 'button';
          el.className = 'pv-pin pv-pin--' + pin.kind + ' is-hidden';
          el.innerHTML = '<span class="pv-pin-body"><span class="pv-pin-dot">' + window.pracaIcon(ICON[pin.kind], 'pv-pin-ico') +
            '</span><span class="pv-pin-text"><span class="pv-pin-label"></span><span class="pv-pin-badge" hidden></span></span></span>';
          el.addEventListener('click', function (ev) {
            ev.stopPropagation();
            if (opts.onTap) opts.onTap(pin.id);
          });
          el.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
          layer.appendChild(el);
          it = {
            el: el, body: el.firstChild, dot: el.querySelector('.pv-pin-dot'),
            labelEl: el.querySelector('.pv-pin-label'), badgeEl: el.querySelector('.pv-pin-badge'),
            label: null, badge: null, needsMeasure: true, isNew: !!opts.animateNew,
          };
          items.set(pin.id, it);
          if (it.isNew) { el.classList.add('is-pop'); setTimeout(function () { el.classList.remove('is-pop'); }, 700); }
        }
        render(it, pin);
      });
      items.forEach(function (it, id) {
        if (!keep[id]) { it.el.remove(); items.delete(id); }
      });
    }

    // Desloca o balão para dentro da tela (a ponta continua apontando para o objeto).
    function shiftFor(it, w, width) {
      if (!width) return 0;
      var margin = 6, dx = 0;
      if (it.x - w / 2 < margin) dx = margin - (it.x - w / 2);
      else if (it.x + w / 2 > width - margin) dx = (width - margin) - (it.x + w / 2);
      var lim = Math.max(0, w / 2 - 16);
      return Math.max(-lim, Math.min(lim, dx));
    }

    // project(pin) -> { x, y, visible } em px dentro do container; width = largura do container
    function update(project, width) {
      var placed = [];
      var list = [];
      items.forEach(function (it, id) {
        var p = project(it.pin);
        if (!p || !p.visible) { it.el.classList.add('is-hidden'); return; }
        it.x = p.x; it.y = p.y;
        it.el.classList.remove('is-hidden');
        if (it.needsMeasure) { it.el.classList.remove('is-compact'); measure(it); it.needsMeasure = false; }
        it.el.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0)';
        it.el.style.zIndex = String(1000 + Math.round(p.y));
        list.push({ it: it, id: id, prio: (id === selected ? 0 : it.pin.mine ? 1 : (PRIO[it.pin.kind] || 5) - (it.pin.fresh ? 0.5 : 0)) });
      });
      list.sort(function (a, b) { return a.prio - b.prio || b.it.y - a.it.y; });
      list.forEach(function (entry) {
        var it = entry.it;
        var dxFull = shiftFor(it, it.w, width);
        var full = { l: it.x - it.w / 2 + dxFull, r: it.x + it.w / 2 + dxFull, t: it.y - it.h, b: it.y };
        var overlaps = placed.some(function (q) { return full.l < q.r && full.r > q.l && full.t < q.b && full.b > q.t; });
        var compact = overlaps && entry.id !== selected;
        it.el.classList.toggle('is-compact', compact);
        var w = compact ? it.compactW : it.w;
        var dx = compact ? 0 : dxFull;
        if (it.dx !== dx) { it.body.style.setProperty('--dx', dx.toFixed(1) + 'px'); it.dx = dx; }
        placed.push({ l: it.x - w / 2 + dx, r: it.x + w / 2 + dx, t: it.y - it.h, b: it.y });
      });
    }

    function hideAll() { items.forEach(function (it) { it.el.classList.add('is-hidden'); }); }

    function setSelected(id) {
      selected = id;
      items.forEach(function (it, key) { it.el.classList.toggle('is-selected', key === id); });
    }

    function flash(id) {
      var it = items.get(id);
      if (!it) return;
      it.el.classList.remove('is-flash');
      void it.el.offsetWidth;
      it.el.classList.add('is-flash');
    }

    function remeasure() { items.forEach(function (it) { it.needsMeasure = true; }); }

    return { set: set, update: update, hideAll: hideAll, setSelected: setSelected, flash: flash, remeasure: remeasure, layer: layer };
  }

  window.PracaPins = { create: create, ICON: ICON, KIND_LABEL: KIND_LABEL };
})();
