/* Praça Viva em Campo — praça em 3D no celular.
   Modo RA: a câmera reconhece o mapa da plaquinha (MindAR) e a praça "brota" do papel.
   Modo sem câmera: a mesma praça sobre uma placa, girando com o dedo.
   Nos dois: pins de eventos, denúncias, voluntariado e comunidade; tocar num objeto registra uma denúncia. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CFG = window.PRACA_3D;
const MAPA = window.PRACA_MAPA;
const $ = (id) => document.getElementById(id);
const show = (el) => { el.hidden = false; };
const hide = (el) => { el.hidden = true; };
const icon = (name, cls) => window.pracaIcon(name, cls);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = window.PracaSync.store;

const sync = window.PracaSync.create({ server: CFG.server, topic: CFG.topic });
const model = window.PracaModel.create(CFG, MAPA, sync);
const pins = window.PracaPins.create($('pinsHost'), { onTap: (id) => openPin(id), animateNew: true });
const stageEl = $('stage');
const raycaster = new THREE.Raycaster();
const tmpV = new THREE.Vector3();

let view = null;
let sheet = null;
let photo = null;
let lastCamError = null;
let mindarPromise = null;
let refreshQueued = false;

hydrateIcons(document);

/* ------------------------------------------------------------------ utilidades */
function hydrateIcons(rootEl) {
  rootEl.querySelectorAll('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', icon(el.getAttribute('data-icon')));
    el.removeAttribute('data-icon');
  });
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

function relTime(t) {
  const diff = Date.now() / 1000 - t;
  if (diff < 50) return 'agora';
  if (diff < 3600) return `há ${Math.max(1, Math.round(diff / 60))} min`;
  return `há ${Math.floor(diff / 3600)} h`;
}

function initials(name) { return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase(); }
function avatarColor(name) {
  const palette = ['#2e7d32', '#1d63b8', '#b45309', '#6d28d9', '#0f766e', '#be185d'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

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

function lampsOff() {
  const off = new Set(CFG.denuncias.filter((d) => d.problem === 'Lâmpada apagada').map((d) => d.obj));
  sync.state.reports.forEach((r) => { if (r.prob === 'Lâmpada apagada') off.add(r.obj); });
  return off;
}

/* ------------------------------------------------------------------ estado ao vivo */
function refresh() {
  refreshQueued = false;
  const list = model.pins();
  pins.set(list);
  if (view) {
    view.scene.setPins(list);
    const off = lampsOff();
    MAPA.objects.forEach((o) => { if (o.type === 'poste') view.scene.setLampOff(o.id, off.has(o.id)); });
  }
  if (sheet && sheet.live) renderSheet();
}

function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(refresh);
}

sync.on((kind, p) => {
  if (kind === 'status') { updateStatus(); return; }
  if (kind === 'change') { queueRefresh(); return; }
  if (kind === 'publish-error') {
    toast({ tone: 'error', icon: 'info', title: 'Sem conexão', text: 'Sua última ação ficou só no seu celular.' });
    return;
  }
  if (kind === 'event' && p.live && !p.mine && view) {
    const item = model.feedItem(p.msg);
    if (item && item.pin) {
      const obj = objOfPin(item.pin);
      if (obj) view.scene.ping(obj, kindOf(item.pin));
      setTimeout(() => pins.flash(item.pin), 60);
    }
  }
});
sync.connect();
refresh();

/* ------------------------------------------------------------------ câmera / RA */
function patchCamera() {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia || md.__pv) return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = (c = {}) => {
    const video = c.video && typeof c.video === 'object' ? { ...c.video, width: { ideal: 1280 }, height: { ideal: 720 } } : c.video;
    return orig({ ...c, video }).catch((err) => { lastCamError = err; throw err; });
  };
  md.__pv = true;
}

function camErrorMessage() {
  if (!window.isSecureContext || !navigator.mediaDevices) return 'Este navegador não liberou a câmera para a página.';
  const name = lastCamError && lastCamError.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'O acesso à câmera foi negado. Libere a câmera para este site e tente de novo.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Não encontramos uma câmera neste aparelho.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'A câmera está sendo usada por outro app. Feche-o e tente de novo.';
  return 'Verifique se você permitiu o acesso à câmera e se a internet está funcionando.';
}

function loadMindAR() {
  if (!mindarPromise) mindarPromise = import('mindar-image-three').then((m) => m.MindARThree);
  return mindarPromise;
}
setTimeout(() => { loadMindAR().catch(() => { mindarPromise = null; }); }, 800);

function captureFrame(mindar) {
  try {
    const v = mindar.video;
    if (!v || !v.videoWidth) return null;
    const w = 640, h = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}

function buildPraca() {
  return window.PracaScene.build(THREE, { mergeGeometries }, MAPA, { lampsOff: [...lampsOff()] });
}

async function startAR() {
  closeSheet();
  stopView();
  hide($('camError'));
  $('loadingText').textContent = 'Abrindo a câmera…';
  show($('loading'));
  lastCamError = null;
  patchCamera();
  let MindARThree;
  try {
    MindARThree = await withTimeout(loadMindAR(), 30000);
  } catch {
    mindarPromise = null;
    hide($('loading'));
    $('camErrorText').textContent = 'Não foi possível carregar a Realidade Aumentada. Verifique a internet e tente de novo.';
    show($('camError'));
    return;
  }
  stageEl.innerHTML = '';
  stageEl.className = 'stage is-ar';
  const mindar = new MindARThree({ container: stageEl, imageTargetSrc: './target.mind', uiLoading: 'no', uiScanning: 'no', uiError: 'no', missTolerance: 12 });
  const anchor = mindar.addAnchor(0);
  const praca = buildPraca();
  const holder = new THREE.Group();
  holder.rotation.x = Math.PI / 2;
  holder.scale.setScalar(1 / MAPA.w);
  holder.add(praca.root);
  anchor.group.add(holder);
  const v = {
    mode: 'ar', scene: praca, camera: mindar.camera, renderer: mindar.renderer, three: mindar.scene, visible: false, found: false,
    dispose() {
      try { mindar.renderer.setAnimationLoop(null); } catch { /* ignora */ }
      try { if (mindar.controller) mindar.controller.stopProcessVideo(); } catch { /* ignora */ }
      try { if (mindar.video && mindar.video.srcObject) mindar.video.srcObject.getTracks().forEach((t) => t.stop()); } catch { /* ignora */ }
      try { mindar.renderer.dispose(); } catch { /* ignora */ }
    },
  };
  anchor.onTargetFound = () => {
    v.visible = true;
    if (!v.found) {
      v.found = true;
      praca.grow();
      photo = captureFrame(mindar);
      try { if (navigator.vibrate) navigator.vibrate(30); } catch { /* ignora */ }
    }
    updateHud();
  };
  anchor.onTargetLost = () => { v.visible = false; updateHud(); };
  try {
    await withTimeout(mindar.start(), 30000);
  } catch (err) {
    console.warn('Falha ao iniciar a RA', err);
    v.dispose();
    stageEl.innerHTML = '';
    hide($('loading'));
    $('camErrorText').textContent = camErrorMessage();
    show($('camError'));
    return;
  }
  view = v;
  refresh();
  hide($('loading'));
  hide($('intro'));
  showHud();
  mindar.renderer.setAnimationLoop(frame);
}

/* ------------------------------------------------------------------ sem câmera: a praça sobre a mesa */
function loadTexture() {
  if (window.PRACA_MAPA_TEXTURA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'mapa-textura.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

function fitCamera(camera, controls) {
  const aspect = stageEl.clientWidth / stageEl.clientHeight;
  const vfov = (camera.fov * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const d = Math.min(3800, Math.max(1250, 560 / Math.tan(hfov / 2), 520 / Math.tan(vfov / 2)));
  const elev = ((aspect < 0.8 ? 63 : 55) * Math.PI) / 180;
  camera.position.set(0, Math.sin(elev) * d, Math.cos(elev) * d + 20);
  controls.minDistance = d * 0.4;
  controls.maxDistance = d * 1.35;
  camera.updateProjectionMatrix();
}

async function startBoard() {
  closeSheet();
  stopView();
  hide($('camError'));
  $('loadingText').textContent = 'Montando a praça…';
  show($('loading'));
  try {
    await loadTexture();
  } catch {
    hide($('loading'));
    toast({ tone: 'error', icon: 'info', title: 'Não foi possível carregar a praça', text: 'Verifique a internet e tente de novo.' });
    return;
  }
  stageEl.innerHTML = '';
  stageEl.className = 'stage is-board';
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);
  stageEl.appendChild(renderer.domElement);
  const three = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, stageEl.clientWidth / stageEl.clientHeight, 10, 20000);
  const praca = buildPraca();
  three.add(praca.root);
  const tex = new THREE.TextureLoader().load(window.PRACA_MAPA_TEXTURA);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  praca.addBoard(tex);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.22;
  controls.target.set(0, 0, 20);
  fitCamera(camera, controls);
  praca.grow();
  const onResize = () => {
    renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);
    camera.aspect = stageEl.clientWidth / stageEl.clientHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);
  view = {
    mode: 'board', scene: praca, camera, renderer, three, visible: true, found: true,
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
    },
  };
  refresh();
  hide($('loading'));
  hide($('intro'));
  showHud();
  renderer.setAnimationLoop(() => { controls.update(); frame(); });
}

function stopView() {
  if (!view) return;
  view.dispose();
  view = null;
  pins.hideAll();
  stageEl.innerHTML = '';
  stageEl.className = 'stage';
}

function backToIntro() {
  closeSheet();
  stopView();
  hide($('hud'));
  show($('intro'));
}

/* ------------------------------------------------------------------ quadro a quadro */
function frame() {
  const v = view;
  if (!v) return;
  v.scene.update(performance.now());
  v.renderer.render(v.three, v.camera);
  const w = stageEl.clientWidth;
  const h = stageEl.clientHeight;
  pins.update((pin) => {
    if (!v.visible) return null;
    if (!v.scene.pinLocalPosition(pin.obj, tmpV)) return null;
    v.scene.root.localToWorld(tmpV);
    tmpV.project(v.camera);
    if (tmpV.z > 1 || tmpV.z < -1) return null;
    return { x: ((tmpV.x + 1) / 2) * w, y: ((1 - tmpV.y) / 2) * h, visible: true };
  }, w);
}

/* ------------------------------------------------------------------ HUD */
function showHud() {
  const board = view && view.mode === 'board';
  show($('hud'));
  $('hud').classList.toggle('is-board', !!board);
  $('modeLabel').textContent = board ? 'Praça em 3D · ao vivo' : 'Modo RA em Campo';
  $('reticle').hidden = !!board;
  $('switchBtn').hidden = !!board;
  updateHud();
  updateStatus();
}

function updateHud() {
  if (!view) return;
  const found = view.mode === 'board' || view.visible;
  $('reticle').classList.toggle('is-hidden', found);
  $('hudLegend').hidden = !found;
  if (view.mode === 'board') $('hint').textContent = 'Arraste para girar · toque num pin ou num objeto';
  else if (found) $('hint').textContent = 'Toque num pin ou em qualquer objeto da praça';
  else $('hint').textContent = view.found ? 'Aponte de novo para o mapa da plaquinha' : 'Aponte para o mapa da plaquinha';
}

function updateStatus() {
  $('liveDot').className = `live-dot is-${sync.status()}`;
}

/* ------------------------------------------------------------------ toque nos objetos */
let down = null;
stageEl.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
stageEl.addEventListener('pointerup', (e) => {
  if (!down || !view) { down = null; return; }
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const dt = performance.now() - down.t;
  down = null;
  if (moved > 10 || dt > 600 || !view.visible) return;
  const rect = stageEl.getBoundingClientRect();
  raycaster.setFromCamera({ x: ((e.clientX - rect.left) / rect.width) * 2 - 1, y: -((e.clientY - rect.top) / rect.height) * 2 + 1 }, view.camera);
  const objId = view.scene.pick(raycaster);
  if (objId) openObject(objId);
});

function openObject(objId) {
  const list = model.pins().filter((p) => p.obj === objId);
  const den = list.find((p) => p.kind === 'denuncia');
  if (den) { openPin(den.id); return; }
  if (list.length) { openPin(list[0].id); return; }
  if (model.isReportable(objId)) openReport(objId);
}

function select(objId, pinId) {
  if (view) view.scene.setSelected(objId || null);
  pins.setSelected(pinId || null);
}

/* ------------------------------------------------------------------ folhas */
function openPin(pinId) {
  const obj = objOfPin(pinId);
  select(obj, pinId);
  sheet = { kind: kindOf(pinId), id: pinId, obj, live: true };
  renderSheet();
  showSheet();
}

function showSheet() {
  show($('backdrop'));
  show($('sheet'));
  $('sheet').scrollTop = 0;
}

function closeSheet() {
  hide($('sheet'));
  hide($('backdrop'));
  sheet = null;
  select(null, null);
}

function eyebrow(kind, text) {
  const ic = window.PracaPins.ICON[kind];
  return `<span class="sh-eyebrow sh-eyebrow--${kind}"><span class="sh-eyebrow-ico">${icon(ic)}</span>${esc(text)}</span>`;
}

function registerHere(objId) {
  return `<div class="sh-divider"></div><button class="text-btn" type="button" data-act="report-here" data-obj="${esc(objId)}">${icon('triangle-alert')}Viu algo errado no ${esc(model.objName(objId).toLowerCase())}? Registrar denúncia</button>`;
}

function htmlEvento() {
  const ev = CFG.evento;
  const c = model.eventoCounts();
  const joined = c.joinedP || c.joinedV;
  return `
    ${eyebrow('evento', `Evento · ${ev.categoria}`)}
    <h2 id="sheetTitle" class="sh-title">${esc(ev.label)}</h2>
    <p class="sh-desc">${esc(ev.desc)}</p>
    <div class="sh-meta">
      <div class="sh-meta-row">${icon('map-pin')}<span>${esc(ev.where)}</span></div>
      <div class="sh-meta-row">${icon('calendar-days')}<span>${esc(ev.when)}</span></div>
      <div class="sh-meta-row">${icon('user')}<span>Organizado por <strong>${esc(ev.organizer)}</strong> · ${esc(ev.organizerRole)}</span></div>
    </div>
    <div class="sh-stats">
      <div class="sh-stat"><b>${c.participants}/${c.participantsMax}</b><span>Participantes · ${c.vagas} vagas</span></div>
      <div class="sh-stat"><b>${c.volunteers}/${c.volunteersMax}</b><span>Voluntários · mínimo ${ev.volunteers.min}</span></div>
    </div>
    ${joined ? `<div class="sh-confirm">${icon('check')}<div><strong>${c.joinedV ? 'Você está na equipe de voluntários 💚' : 'Inscrição confirmada 💚'}</strong>${c.participants} de ${c.participantsMax} participantes · ${c.volunteers} de ${c.volunteersMax} voluntários. Encontro no chafariz às 9h.</div></div>` : ''}
    <div class="sh-actions">
      <button class="btn ${c.joinedP ? 'is-on' : 'primary'}" type="button" data-act="join-p">${c.joinedP ? icon('check') + 'Inscrito' : 'Participar'}</button>
      <button class="btn ${c.joinedV ? 'is-on' : 'blue'}" type="button" data-act="join-v">${c.joinedV ? icon('check') + 'Voluntário' : 'Voluntariar-se'}</button>
    </div>
    <p class="sh-note"><strong>Participar e voluntariar são diferentes:</strong> participantes vêm à atividade; voluntários assumem tarefas de apoio na equipe.</p>
    ${registerHere(ev.obj)}`;
}

function reportCard(r) {
  const status = r.status === 'Em análise' ? 'analise' : 'recebida';
  const when = r.seeded ? r.ago : relTime(r.time);
  return `<div class="report-card ${r.mine ? 'is-mine' : ''}">
    <div class="report-top"><strong>${esc(r.prob)}</strong><span class="status status--${status}">${esc(r.status)}</span></div>
    ${r.desc ? `<p>${esc(r.desc)}</p>` : ''}
    <span class="report-meta">${r.mine ? 'Você registrou · ' : ''}${esc(when)} · Protocolo ${esc(r.proto)}</span>
  </div>`;
}

function htmlDenuncia(objId) {
  const t = model.typeOf(objId);
  const reports = model.reportsOf(objId);
  const c = model.denunciaCounts(objId);
  return `
    ${eyebrow('denuncia', `Denúncia · ${t ? t.categoria : ''}`)}
    <h2 id="sheetTitle" class="sh-title">${esc(model.objFullName(objId))}</h2>
    <p class="sh-sub">${esc(CFG.place)} · ${reports.length} ${reports.length === 1 ? 'denúncia' : 'denúncias'}</p>
    ${reports.slice().reverse().map(reportCard).join('')}
    <div class="support">
      <div class="support-line">${icon('users')}<span><b>${c.ups}</b> ${c.ups === 1 ? 'pessoa também viu' : 'pessoas também viram'}</span></div>
      <div class="support-line">${icon('hand-helping')}<span><b>${c.helpers}</b> ${c.helpers === 1 ? 'pessoa quer' : 'pessoas querem'} ajudar a resolver</span></div>
    </div>
    <div class="sh-actions one">
      <button class="btn amber ${c.upMine ? 'is-on' : 'outline'}" type="button" data-act="up">${icon(c.upMine ? 'check' : 'thumbs-up')}${c.upMine ? 'Você também viu' : 'Eu também vi'}</button>
      <button class="btn ${c.helpMine ? 'is-on' : 'primary'}" type="button" data-act="help">${icon(c.helpMine ? 'check' : 'hand-helping')}${c.helpMine ? 'Você vai ajudar a resolver' : 'Quero ajudar a resolver'}</button>
    </div>
    <p class="sh-note"><strong>Quanto mais apoios, mais prioridade</strong> a denúncia ganha. Quem quer ajudar é chamado quando a comunidade organizar um mutirão para resolver.</p>
    <div class="sh-divider"></div>
    <button class="text-btn" type="button" data-act="report-here" data-obj="${esc(objId)}">${icon('plus')}Registrar outro problema aqui</button>`;
}

function htmlVoluntariado() {
  const vol = CFG.voluntariado;
  const c = model.voluntariadoCounts();
  const pct = Math.min(100, Math.round((c.filled / c.max) * 100));
  return `
    ${eyebrow('voluntariado', 'Voluntariado · Tarefa')}
    <h2 id="sheetTitle" class="sh-title">${esc(vol.label)}</h2>
    <p class="sh-sub">${esc(vol.parent)} · ${esc(vol.when)}</p>
    <p class="sh-desc">${esc(vol.desc)}</p>
    <div class="support">
      <div class="support-line">${icon('users')}<span><b>${c.filled} de ${c.max}</b> voluntários · ${c.faltam ? `faltam ${c.faltam}` : 'equipe completa'}</span></div>
      <div class="progress"><span style="width:${pct}%"></span></div>
    </div>
    <div class="sh-actions one">
      <button class="btn ${c.mine ? 'is-on' : 'primary'}" type="button" data-act="vol">${icon(c.mine ? 'check' : 'heart-handshake')}${c.mine ? 'Você está na equipe' : 'Quero ajudar'}</button>
    </div>
    ${registerHere(vol.obj)}`;
}

function commentHtml(cm) {
  const n = model.commentCounts(cm);
  return `<div class="comment">
    <span class="avatar" style="background:${avatarColor(cm.name)}">${esc(initials(cm.name))}</span>
    <div class="comment-body">
      <div class="comment-head"><strong>${esc(cm.name)}</strong> <span>${cm.role ? `${esc(cm.role)} · ` : ''}${esc(cm.ago)}</span></div>
      <p class="comment-text">${esc(cm.text)}</p>
      <div class="comment-actions">
        <button class="chip-btn ${n.likeMine ? 'is-on' : ''}" type="button" data-act="like" data-id="${esc(cm.id)}">${icon('heart')}Curtir · ${n.likes}</button>
        <button class="chip-btn ${n.utilMine ? 'is-on' : ''}" type="button" data-act="util" data-id="${esc(cm.id)}">${icon('thumbs-up')}Útil · ${n.util}</button>
      </div>
    </div>
  </div>`;
}

function htmlComunidade() {
  const com = CFG.comunidade;
  return `
    ${eyebrow('comunidade', 'Comunidade · Conversa')}
    <h2 id="sheetTitle" class="sh-title">${esc(com.label)}</h2>
    <p class="sh-sub">${esc(com.about)} · ${com.comments.length} comentários</p>
    <div>${com.comments.map(commentHtml).join('')}</div>
    <p class="sh-note"><strong>Comentários marcados como úteis</strong> sobem na conversa e ajudam quem chega depois.</p>
    ${registerHere(com.obj)}`;
}

function renderSheet() {
  if (!sheet) return;
  const body = $('sheetBody');
  const scroll = $('sheet').scrollTop;
  if (sheet.kind === 'evento') body.innerHTML = htmlEvento();
  else if (sheet.kind === 'denuncia') body.innerHTML = htmlDenuncia(sheet.obj);
  else if (sheet.kind === 'voluntariado') body.innerHTML = htmlVoluntariado();
  else if (sheet.kind === 'comunidade') body.innerHTML = htmlComunidade();
  $('sheet').scrollTop = scroll;
}

/* ------------------------------------------------------------------ nova denúncia (Telas 13 e 14 do T2) */
function openReport(objId) {
  const t = model.typeOf(objId);
  if (!t) return;
  select(objId, model.denunciaPinId(objId));
  sheet = { kind: 'report-form', obj: objId, live: false, category: null, sending: false };
  const problems = [...t.problems, 'Outro problema'];
  const viaAR = view && view.mode === 'ar';
  $('sheetBody').innerHTML = `
    <h2 id="sheetTitle" class="sh-title sh-title--first">Registrar denúncia</h2>
    <div class="object-row">
      <span class="object-icon">${icon('scan')}</span>
      <div><strong>${esc(model.objFullName(objId))}</strong><span class="object-via">${viaAR ? 'Identificado pela câmera (RA)' : 'Selecionado na praça em 3D'} · ${esc(CFG.place)}</span></div>
    </div>
    ${viaAR && photo ? `<figure class="photo"><img src="${photo}" alt="Foto capturada pela câmera no reconhecimento" /><figcaption>Foto do reconhecimento · fica só no seu celular</figcaption></figure>` : ''}
    <fieldset class="field">
      <legend>${esc(t.categoria)}: o que aconteceu?</legend>
      <div class="chips" role="radiogroup" aria-label="O que aconteceu?">
        ${problems.map((p) => `<button type="button" class="chip" role="radio" aria-checked="false" data-act="cat" data-value="${esc(p)}">${esc(p)}</button>`).join('')}
      </div>
    </fieldset>
    <label class="field">
      <span class="label">Descrição <em>(opcional)</em></span>
      <textarea id="descInput" maxlength="140" rows="2" placeholder="${esc(t.example || 'Conte rapidamente o que você viu')}"></textarea>
    </label>
    <p class="privacy">${icon('lock')}<span>Seu nome e e-mail não serão públicos. Evite fotos de rostos ou dados de outras pessoas.</span></p>
    <p id="formError" class="form-error" role="alert" hidden></p>
    <button id="submitBtn" class="btn primary big" type="button" data-act="submit" disabled><span id="submitLabel">Escolha o que aconteceu</span></button>`;
  showSheet();
}

function selectCategory(el) {
  if (!sheet || sheet.kind !== 'report-form') return;
  sheet.category = el.getAttribute('data-value');
  document.querySelectorAll('#sheetBody .chip').forEach((b) => b.setAttribute('aria-checked', String(b === el)));
  $('submitBtn').disabled = false;
  $('submitLabel').textContent = 'Enviar';
}

async function submitReport() {
  if (!sheet || sheet.kind !== 'report-form' || !sheet.category || sheet.sending) return;
  const current = sheet;
  current.sending = true;
  hide($('formError'));
  $('submitBtn').disabled = true;
  $('submitLabel').textContent = 'Enviando…';
  const proto = model.newProtocol();
  const desc = $('descInput').value.trim().slice(0, 140);
  try {
    await sync.report(current.obj, current.category, desc, proto);
    if (sheet !== current) return;
    showReportDone(current.obj, current.category, proto);
    if (view) view.scene.ping(current.obj, 'denuncia');
    try { if (navigator.vibrate) navigator.vibrate([30, 60, 30]); } catch { /* ignora */ }
    award('voz');
  } catch (err) {
    if (sheet !== current) return;
    const el = $('formError');
    el.textContent = err && err.status === 429
      ? 'Muitas ações ao mesmo tempo. Espere alguns segundos e tente de novo.'
      : 'Não foi possível enviar. Verifique a internet e tente de novo.';
    show(el);
    $('submitBtn').disabled = false;
    $('submitLabel').textContent = 'Tentar de novo';
  } finally {
    current.sending = false;
  }
}

function showReportDone(objId, prob, proto) {
  const t = model.typeOf(objId);
  sheet = { kind: 'report-done', obj: objId, live: false };
  select(objId, model.denunciaPinId(objId));
  $('sheetBody').innerHTML = `
    <div class="success">
      <span class="success-icon">${icon('check')}</span>
      <h2 id="sheetTitle">Denúncia enviada</h2>
      <p class="success-lead">Seu relato ajuda a cuidar da ${esc(CFG.place)}. O pin já apareceu na praça de todo mundo e no telão.</p>
      <div class="protocol-box"><strong>Protocolo ${esc(proto)}</strong>${esc(t.categoria)} · ${esc(prob)}<br />${esc(model.objFullName(objId))} · Recebida pela equipe de moderação</div>
      <button class="btn primary big" type="button" data-act="close">Entendi</button>
    </div>`;
  $('sheet').scrollTop = 0;
}

/* ------------------------------------------------------------------ ações */
function toggleKey(key) {
  const on = !sync.mine(key);
  sync.toggle(key, on);
  return on;
}

function act(name, el) {
  if (name === 'close') { closeSheet(); return; }
  if (name === 'cat') { selectCategory(el); return; }
  if (name === 'submit') { submitReport(); return; }
  if (name === 'report-here') { openReport(el.getAttribute('data-obj')); return; }
  if (!sheet) return;
  if (name === 'join-p' || name === 'join-v') {
    const role = name === 'join-p' ? 'p' : 'v';
    const key = `join:${CFG.evento.id}:${role}`;
    if (toggleKey(key)) {
      toast({ icon: 'check', title: role === 'p' ? 'Inscrição confirmada!' : 'Você entrou na equipe!', text: CFG.evento.label, action: { label: 'Desfazer', fn: () => sync.toggle(key, false) } });
      award('mutirao');
    }
    return;
  }
  if (name === 'up') { toggleKey(`up:${model.denunciaPinId(sheet.obj)}`); return; }
  if (name === 'help') { if (toggleKey(`help:${model.denunciaPinId(sheet.obj)}`)) award('mutirao'); return; }
  if (name === 'vol') { if (toggleKey(`help:${CFG.voluntariado.id}`)) award('maos'); return; }
  if (name === 'like' || name === 'util') toggleKey(`${name}:${el.getAttribute('data-id')}`);
}

$('sheetBody').addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) act(el.getAttribute('data-act'), el);
});

/* ------------------------------------------------------------------ conquistas e avisos */
function award(key) {
  let got = {};
  try { got = JSON.parse(store.get('pv3-ach') || '{}'); } catch { got = {}; }
  if (got[key]) return false;
  got[key] = Date.now();
  store.set('pv3-ach', JSON.stringify(got));
  const a = CFG.achievements[key];
  setTimeout(() => toast({ tone: 'award', icon: 'award', title: `Conquista: ${a.title}`, text: `${a.text} · +${a.points} pontos`, ms: 4200 }), 350);
  return true;
}

function toast({ tone, icon: ic, title, text, action, ms }) {
  const host = $('toasts');
  while (host.children.length >= 3) host.firstChild.remove();
  const el = document.createElement('div');
  el.className = `toast${tone ? ` toast--${tone}` : ''}`;
  el.innerHTML = `<span class="toast-ico">${icon(ic || 'info')}</span><div class="toast-text"><strong>${esc(title)}</strong>${text ? esc(text) : ''}</div>${action ? `<button class="toast-action" type="button">${esc(action.label)}</button>` : ''}`;
  const dismiss = () => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 300); };
  if (action) el.querySelector('.toast-action').addEventListener('click', () => { action.fn(); dismiss(); });
  host.appendChild(el);
  setTimeout(dismiss, ms || 3800);
}

/* ------------------------------------------------------------------ botões e eventos gerais */
$('startBtn').addEventListener('click', startAR);
$('retryBtn').addEventListener('click', startAR);
$('boardBtn').addEventListener('click', startBoard);
$('errorBoardBtn').addEventListener('click', startBoard);
$('switchBtn').addEventListener('click', startBoard);
$('closeBtn').addEventListener('click', backToIntro);
$('sheetClose').addEventListener('click', closeSheet);
$('backdrop').addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) closeSheet(); });
document.addEventListener('visibilitychange', () => {
  const v = stageEl.querySelector('video');
  if (document.visibilityState === 'visible' && v && v.paused) v.play().catch(() => {});
});

// Atalhos para testes: ?modo=3d abre direto a praça sem câmera; ?debug=1 expõe o estado no console
const params = new URLSearchParams(location.search);
if (params.get('modo') === '3d') startBoard();
if (params.get('debug') === '1') {
  window.__praca = {
    sync, model, openObject, openPin,
    view: () => view,
    screenOf(objId) {
      if (!view) return null;
      const g = view.scene.objects[objId];
      if (!g) return null;
      const v = g.userData.center.clone();
      v.y = g.userData.top * 0.6;
      view.scene.root.localToWorld(v);
      v.project(view.camera);
      const r = stageEl.getBoundingClientRect();
      return [Math.round(((v.x + 1) / 2) * r.width), Math.round(((1 - v.y) / 2) * r.height)];
    },
  };
}
