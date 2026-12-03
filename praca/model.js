/* Praça Viva em Campo — modelo da praça: junta o conteúdo fixo (config.js) com o estado ao vivo (sync.js).
   Usado pelo celular (praca/) e pelo telão (slide 7). */
(function () {
  'use strict';

  var KIND_ORDER = { denuncia: 0, evento: 1, voluntariado: 2, comunidade: 3 };

  function create(cfg, mapa, sync) {
    var objects = {};
    mapa.objects.forEach(function (o) { objects[o.id] = o; });

    var seeded = {};
    cfg.denuncias.forEach(function (d) { seeded[d.obj] = d; });

    function typeOf(objId) {
      var o = objects[objId];
      return o ? cfg.types[o.type] : null;
    }

    function objName(objId) {
      var o = objects[objId];
      if (!o) return 'Objeto';
      if (o.type === 'brinquedo') return (cfg.brinquedos[o.sub] || 'Brinquedo');
      return cfg.types[o.type] ? cfg.types[o.type].label : o.type;
    }

    function objFullName(objId) {
      var o = objects[objId];
      return o ? objName(objId) + ' · ' + o.code : objName(objId);
    }

    function reportsOf(objId) {
      var list = [];
      var s = seeded[objId];
      if (s) list.push({ seeded: true, prob: s.problem, status: s.status, ago: s.ago, desc: s.desc, proto: s.protocol });
      sync.state.reports.forEach(function (r) {
        if (r.obj === objId) list.push({ seeded: false, prob: r.prob, status: 'Recebida', time: r.time, desc: r.desc, proto: r.proto, mine: r.mine, e: r.e });
      });
      return list;
    }

    function denunciaPinId(objId) { return 'den:' + objId; }

    function denunciaCounts(objId) {
      var s = seeded[objId];
      var id = denunciaPinId(objId);
      return {
        ups: (s ? s.ups : 0) + sync.count('up:' + id),
        helpers: (s ? s.helpers : 0) + sync.count('help:' + id),
        upMine: sync.mine('up:' + id),
        helpMine: sync.mine('help:' + id),
      };
    }

    function eventoCounts() {
      var ev = cfg.evento;
      var p = ev.participants.base + sync.count('join:' + ev.id + ':p');
      var v = ev.volunteers.base + sync.count('join:' + ev.id + ':v');
      return {
        participants: p, participantsMax: ev.participants.max, vagas: Math.max(0, ev.participants.max - p),
        volunteers: v, volunteersMax: ev.volunteers.max,
        joinedP: sync.mine('join:' + ev.id + ':p'), joinedV: sync.mine('join:' + ev.id + ':v'),
      };
    }

    function voluntariadoCounts() {
      var vol = cfg.voluntariado;
      var filled = vol.slots.base + sync.count('help:' + vol.id);
      return { filled: filled, max: vol.slots.max, faltam: Math.max(0, vol.slots.max - filled), mine: sync.mine('help:' + vol.id) };
    }

    function commentCounts(c) {
      return {
        likes: c.likes + sync.count('like:' + c.id), likeMine: sync.mine('like:' + c.id),
        util: c.util + sync.count('util:' + c.id), utilMine: sync.mine('util:' + c.id),
      };
    }

    // Lista de pins para desenhar sobre a praça.
    function pins() {
      var list = [];
      var ev = eventoCounts();
      list.push({ id: cfg.evento.id, kind: 'evento', obj: cfg.evento.obj, label: cfg.evento.label, badge: ev.vagas + ' vagas' });
      var vol = voluntariadoCounts();
      list.push({ id: cfg.voluntariado.id, kind: 'voluntariado', obj: cfg.voluntariado.obj, label: cfg.voluntariado.label, badge: vol.faltam ? 'faltam ' + vol.faltam : 'completo' });
      list.push({ id: cfg.comunidade.id, kind: 'comunidade', obj: cfg.comunidade.obj, label: cfg.comunidade.label, badge: String(cfg.comunidade.comments.length) });

      var objsWithReports = {};
      Object.keys(seeded).forEach(function (o) { objsWithReports[o] = true; });
      sync.state.reports.forEach(function (r) { if (objects[r.obj]) objsWithReports[r.obj] = true; });
      Object.keys(objsWithReports).forEach(function (objId) {
        var reports = reportsOf(objId);
        var latest = reports[reports.length - 1];
        var counts = denunciaCounts(objId);
        var hasNew = reports.some(function (r) { return !r.seeded; });
        list.push({
          id: denunciaPinId(objId), kind: 'denuncia', obj: objId,
          label: seeded[objId] && reports.length === 1 ? seededLabel(objId) : objName(objId) + ': ' + latest.prob,
          badge: counts.ups ? '+' + counts.ups : (reports.length > 1 ? String(reports.length) : ''),
          fresh: hasNew, mine: reports.some(function (r) { return r.mine; }),
        });
      });
      list.sort(function (a, b) { return KIND_ORDER[a.kind] - KIND_ORDER[b.kind]; });
      return list;
    }

    function seededLabel(objId) {
      var o = objects[objId];
      if (!o) return 'Denúncia';
      if (o.type === 'poste') return 'Poste apagado';
      if (o.type === 'mesa') return 'Mesa rachada';
      return objName(objId) + ': ' + seeded[objId].problem;
    }

    function pinLabel(pinId) {
      if (pinId === cfg.evento.id) return cfg.evento.label;
      if (pinId === cfg.voluntariado.id) return cfg.voluntariado.label;
      if (pinId === cfg.comunidade.id) return cfg.comunidade.label;
      if (pinId.indexOf('den:') === 0) {
        var objId = pinId.slice(4);
        return seeded[objId] ? seededLabel(objId) : objFullName(objId);
      }
      return pinId;
    }

    function kpis() {
      return {
        denuncias: sync.state.reports.length,
        apoios: sync.sumPrefix('up:'),
        voluntarios: sync.sumPrefix('help:') + sync.count('join:' + cfg.evento.id + ':v'),
        inscricoes: sync.count('join:' + cfg.evento.id + ':p'),
      };
    }

    // Descreve um evento ao vivo para o feed do telão (ou null se não vale mostrar).
    function feedItem(msg) {
      if (msg.t === 'report') {
        var t = typeOf(msg.obj);
        return { tone: 'amber', icon: 'triangle-alert', title: 'Nova denúncia', text: objFullName(msg.obj) + ' · ' + msg.prob,
          meta: (t ? t.categoria + ' · ' : '') + msg.proto, obj: msg.obj, pin: denunciaPinId(msg.obj) };
      }
      if (msg.t !== 'tog' || !msg.on) return null;
      var k = msg.k;
      if (k.indexOf('up:') === 0) {
        var pid = k.slice(3);
        return { tone: 'amber', icon: 'thumbs-up', title: '+1 “Eu também vi”', text: pinLabel(pid), meta: 'Agora com ' + denunciaCounts(pid.slice(4)).ups + ' apoios', pin: pid };
      }
      if (k === 'join:' + cfg.evento.id + ':p') {
        var e1 = eventoCounts();
        return { tone: 'blue', icon: 'calendar-days', title: 'Nova inscrição', text: cfg.evento.label, meta: e1.participants + ' de ' + e1.participantsMax + ' participantes', pin: cfg.evento.id };
      }
      if (k === 'join:' + cfg.evento.id + ':v') {
        var e2 = eventoCounts();
        return { tone: 'green', icon: 'heart-handshake', title: 'Novo voluntário', text: cfg.evento.label, meta: e2.volunteers + ' de ' + e2.volunteersMax + ' voluntários', pin: cfg.evento.id };
      }
      if (k === 'help:' + cfg.voluntariado.id) {
        var v = voluntariadoCounts();
        return { tone: 'green', icon: 'sprout', title: 'Novo voluntário', text: cfg.voluntariado.label, meta: v.faltam ? 'Faltam ' + v.faltam : 'Equipe completa', pin: cfg.voluntariado.id };
      }
      if (k.indexOf('help:den:') === 0) {
        var pid2 = k.slice(5);
        return { tone: 'green', icon: 'hand-helping', title: 'Quer ajudar a resolver', text: pinLabel(pid2), meta: 'Denúncia vira mutirão', pin: pid2 };
      }
      if (k.indexOf('util:') === 0) {
        return { tone: 'violet', icon: 'message-circle', title: 'Comentário marcado como útil', text: cfg.comunidade.label, meta: cfg.comunidade.about, pin: cfg.comunidade.id };
      }
      return null;
    }

    function newProtocol() {
      return cfg.protocolPrefix + String(Math.floor(1000 + Math.random() * 9000));
    }

    return {
      objects: objects,
      objName: objName,
      objFullName: objFullName,
      typeOf: typeOf,
      reportsOf: reportsOf,
      denunciaPinId: denunciaPinId,
      denunciaCounts: denunciaCounts,
      eventoCounts: eventoCounts,
      voluntariadoCounts: voluntariadoCounts,
      commentCounts: commentCounts,
      pins: pins,
      pinLabel: pinLabel,
      kpis: kpis,
      feedItem: feedItem,
      newProtocol: newProtocol,
      isReportable: function (objId) { return !!(objects[objId] && cfg.types[objects[objId].type]); },
    };
  }

  window.PracaModel = { create: create };
})();
