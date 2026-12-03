/* Praça Viva em Campo — sincronização ao vivo (celulares + telão) pelo ntfy.sh.
   Cada ação vira uma mensagem no tópico. Todo mundo assina o tópico desde o início
   (since=all), então quem entra depois recebe o histórico; a mensagem "reset" (botão
   Zerar do telão) apaga o estado de todos.
   Mensagens: { v: 3, e: id do evento, c: id do celular, t: 'report' | 'tog' | 'reset', ... } */
(function () {
  'use strict';

  var VERSION = 3;

  function randomId(bytes) {
    var a = new Uint8Array(bytes || 8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* modo privado */ } },
  };

  function create(opts) {
    var server = opts.server;
    var topic = opts.topic;
    var clientId = store.get('pv3-client');
    if (!clientId) { clientId = randomId(6); store.set('pv3-client', clientId); }

    var state = { reports: [], toggles: new Map(), seen: new Set(), resetAt: 0 };
    var touched = new Set();      // chaves que este celular mexeu nesta sessão
    var pending = new Map();      // debounce das alternâncias
    var listeners = [];
    var source = null;
    var openedAt = 0;
    var status = 'connecting';

    function emit(kind, payload) {
      listeners.forEach(function (fn) { try { fn(kind, payload); } catch (e) { console.error(e); } });
    }

    function setStatus(s) {
      if (s === status) return;
      status = s;
      emit('status', s);
    }

    function apply(msg, time, live) {
      if (!msg || msg.v !== VERSION || !msg.e || state.seen.has(msg.e)) return false;
      state.seen.add(msg.e);
      if (msg.t === 'reset') {
        state.reports = [];
        state.toggles = new Map();
        state.resetAt = time;
      } else if (msg.t === 'report') {
        if (typeof msg.obj !== 'string' || typeof msg.prob !== 'string') return false;
        state.reports.push({
          e: msg.e, c: msg.c, obj: msg.obj, prob: String(msg.prob).slice(0, 40),
          desc: String(msg.desc || '').slice(0, 140), proto: String(msg.proto || '').slice(0, 20),
          time: time, mine: msg.c === clientId,
        });
      } else if (msg.t === 'tog') {
        if (typeof msg.k !== 'string') return false;
        // O próprio celular é a fonte da verdade para o que ele mexeu nesta sessão.
        if (msg.c === clientId && touched.has(msg.k) && !msg._local) return true;
        var m = state.toggles.get(msg.k) || new Map();
        m.set(msg.c, !!msg.on);
        state.toggles.set(msg.k, m);
      } else {
        return false;
      }
      emit('event', { msg: msg, time: time, live: !!live, mine: msg.c === clientId });
      emit('change');
      return true;
    }

    function connect() {
      if (source) source.close();
      if (!('EventSource' in window)) { setStatus('error'); return; }
      setStatus('connecting');
      source = new EventSource(server + '/' + encodeURIComponent(topic) + '/sse?since=all');
      source.addEventListener('open', function () { openedAt = Date.now() / 1000; setStatus('live'); });
      source.onmessage = function (ev) {
        var data;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        if (!data || data.event !== 'message') return;
        var msg;
        try { msg = JSON.parse(data.message); } catch (e) { return; }
        var time = data.time || Date.now() / 1000;
        apply(msg, time, openedAt && time >= openedAt - 2);
      };
      source.onerror = function () { setStatus(navigator.onLine === false ? 'error' : 'connecting'); };
    }

    function post(msg) {
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
      return fetch(server + '/', {
        method: 'POST',
        body: JSON.stringify({ topic: topic, message: JSON.stringify(msg) }),
        signal: ctrl ? ctrl.signal : undefined,
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) { var err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
        return res;
      }, function (err) { if (timer) clearTimeout(timer); throw err; });
    }

    // Denúncia nova: só entra no estado depois que o servidor confirmou.
    function report(obj, prob, desc, proto) {
      var msg = { v: VERSION, e: randomId(8), c: clientId, t: 'report', obj: obj, prob: prob, desc: desc || '', proto: proto };
      return post(msg).then(function () { apply(msg, Date.now() / 1000, true); return msg; });
    }

    // Alternâncias (apoio, inscrição, voluntário, útil...): muda na hora e envia depois de 0,9 s parado.
    function toggle(key, on) {
      touched.add(key);
      apply({ v: VERSION, e: randomId(8), c: clientId, t: 'tog', k: key, on: !!on, _local: true }, Date.now() / 1000, true);
      var p = pending.get(key) || { sent: null };
      clearTimeout(p.timer);
      p.value = !!on;
      p.timer = setTimeout(function () {
        if (p.sent === p.value) return;
        var value = p.value;
        post({ v: VERSION, e: randomId(8), c: clientId, t: 'tog', k: key, on: value })
          .then(function () { p.sent = value; })
          .catch(function () { emit('publish-error', { key: key }); });
      }, 900);
      pending.set(key, p);
    }

    function reset() {
      var msg = { v: VERSION, e: randomId(8), c: clientId, t: 'reset' };
      return post(msg).then(function () { apply(msg, Date.now() / 1000, true); });
    }

    function count(key) {
      var m = state.toggles.get(key);
      if (!m) return 0;
      var n = 0;
      m.forEach(function (v) { if (v) n++; });
      return n;
    }

    function mine(key) {
      var m = state.toggles.get(key);
      return !!(m && m.get(clientId));
    }

    function sumPrefix(prefix) {
      var n = 0;
      state.toggles.forEach(function (m, k) {
        if (k.indexOf(prefix) === 0) m.forEach(function (v) { if (v) n++; });
      });
      return n;
    }

    return {
      clientId: clientId,
      state: state,
      connect: connect,
      report: report,
      toggle: toggle,
      reset: reset,
      count: count,
      mine: mine,
      sumPrefix: sumPrefix,
      status: function () { return status; },
      on: function (fn) { listeners.push(fn); },
    };
  }

  window.PracaSync = { create: create, randomId: randomId, store: store };
})();
