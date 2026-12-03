/* Praça Viva em Campo — RA no navegador (MindAR + three.js) e envio da denúncia (ntfy.sh) */

const CFG = window.PRACA_VIVA_DEMO;
const $ = (id) => document.getElementById(id);
const show = (el) => { el.hidden = false; };
const hide = (el) => { el.hidden = true; };

// Pré-carrega as bibliotecas de RA enquanto a pessoa lê a tela inicial.
const libsPromise = Promise.all([import('three'), import('mindar-image-three')])
  .then(([THREE, M]) => ({ THREE, MindARThree: M.MindARThree }));
libsPromise.catch(() => {});

// O alvo é o mapa da plaquinha (1040 x 1000 px). No MindAR a largura do alvo vale 1 e a origem é o centro.
const TARGET_ASPECT = 1000 / 1040;
// Mesa destacada no mapa (858, 430 px) convertida para as coordenadas do alvo.
const MESA = { x: 858 / 1040 - 0.5, y: TARGET_ASPECT / 2 - 430 / 1040 };

const state = {
  mode: 'ar',          // 'ar' (identificada pela câmera) | 'qr' (sem câmera)
  identified: false,   // a plaquinha já foi reconhecida nesta sessão
  visible: false,      // a plaquinha está na câmera agora
  photo: null,
  category: null,
  lastReport: null,
  sending: false,
};
let ar = null;
let lastCamError = null;

/* ------------------------------------------------------------------ utilidades */
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* modo privado */ } },
};

// Pede uma resolução maior à câmera (ajuda a reconhecer a plaquinha de mais longe) e guarda o motivo de falhas.
function patchCamera() {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia || md.__pv) return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = (c = {}) => {
    const video = c.video && typeof c.video === 'object'
      ? { ...c.video, width: { ideal: 1280 }, height: { ideal: 720 } }
      : c.video;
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

/* ------------------------------------------------------------------ RA */
async function startAR() {
  hide($('camError'));
  $('loadingText').textContent = 'Abrindo a câmera…';
  show($('loading'));
  lastCamError = null;
  patchCamera();
  let libs;
  try {
    libs = await withTimeout(libsPromise, 30000);
  } catch {
    hide($('loading'));
    $('camErrorText').textContent = 'Não foi possível carregar a Realidade Aumentada. Verifique a internet e tente de novo.';
    show($('camError'));
    return;
  }
  try {
    await withTimeout(initAR(libs), 30000);
  } catch (err) {
    console.warn('Falha ao iniciar a RA', err);
    teardownAR();
    hide($('loading'));
    $('camErrorText').textContent = camErrorMessage();
    show($('camError'));
    return;
  }
  hide($('loading'));
  hide($('intro'));
  show($('hud'));
  updateHud();
}

async function initAR({ THREE, MindARThree }) {
  const container = $('arStage');
  container.innerHTML = '';
  const mindar = new MindARThree({
    container,
    imageTargetSrc: './target.mind',
    uiLoading: 'no',
    uiScanning: 'no',
    uiError: 'no',
    missTolerance: 10,
  });
  const anchor = mindar.addAnchor(0);
  ar = { THREE, mindar, anchor, renderer: mindar.renderer, scene: mindar.scene, camera: mindar.camera, raycaster: new THREE.Raycaster(), foundAt: 0 };
  Object.assign(ar, await buildScene(THREE, anchor.group));
  anchor.onTargetFound = onFound;
  anchor.onTargetLost = onLost;
  await mindar.start();
  mindar.renderer.setAnimationLoop(renderLoop);
}

function teardownAR() {
  if (!ar) return;
  const { mindar } = ar;
  try { mindar.renderer.setAnimationLoop(null); } catch { /* ignora */ }
  try { mindar.controller && mindar.controller.stopProcessVideo(); } catch { /* ignora */ }
  try { mindar.video && mindar.video.srcObject && mindar.video.srcObject.getTracks().forEach((t) => t.stop()); } catch { /* ignora */ }
  try { mindar.renderer.dispose(); } catch { /* ignora */ }
  $('arStage').innerHTML = '';
  ar = null;
  state.visible = false;
}

async function buildScene(THREE, group) {
  // Moldura de "objeto reconhecido": cantos + contorno fino ao redor do mapa.
  const frameMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0, depthTest: false });
  const frame = new THREE.Group();
  const w = 1, h = TARGET_ASPECT, pad = 0.02, L = 0.17, T = 0.024, t = 0.006;
  const bar = (bw, bh, x, y, mat = frameMat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    m.position.set(x, y, 0.001);
    m.renderOrder = 2;
    frame.add(m);
  };
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    bar(L, T, sx * (w / 2 + pad - L / 2), sy * (h / 2 + pad - T / 2));
    bar(T, L, sx * (w / 2 + pad - T / 2), sy * (h / 2 + pad - L / 2));
  }
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0, depthTest: false });
  bar(w + 2 * pad, t, 0, h / 2 + pad - t / 2, lineMat);
  bar(w + 2 * pad, t, 0, -(h / 2 + pad - t / 2), lineMat);
  bar(t, h + 2 * pad, w / 2 + pad - t / 2, 0, lineMat);
  bar(t, h + 2 * pad, -(w / 2 + pad - t / 2), 0, lineMat);
  group.add(frame);

  // Pulsos no chão, sobre a mesa do mapa.
  const rings = [0, 0.5].map((phase) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0, depthTest: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.042, 48), mat);
    ring.position.set(MESA.x, MESA.y, 0.002);
    ring.renderOrder = 3;
    ring.userData.phase = phase;
    group.add(ring);
    return ring;
  });

  // Pin com etiqueta (sprite sempre de frente para a câmera).
  await loadFonts();
  const pinTexture = new THREE.CanvasTexture(drawPinCanvas('asset'));
  pinTexture.colorSpace = THREE.SRGBColorSpace;
  const pinMat = new THREE.SpriteMaterial({ map: pinTexture, transparent: true, depthTest: false });
  const pin = new THREE.Sprite(pinMat);
  pin.center.set(PIN_TIP, 0); // a ponta do pin fica sobre a mesa; o balão abre para a esquerda (para dentro do mapa)
  pin.position.set(MESA.x, MESA.y, 0.03);
  pin.renderOrder = 4;
  pin.userData.baseScale = [0.56, 0.56 * (PIN_H / PIN_W)];
  pin.scale.set(0.0001, 0.0001, 1);
  group.add(pin);

  return { frame, frameMat, lineMat, rings, pin, pinTexture };
}

function renderLoop() {
  if (!ar) return;
  const now = performance.now();
  if (ar.anchor.group.visible) {
    const k = clamp01((now - ar.foundAt) / 380);
    ar.frameMat.opacity = 0.95 * k;
    ar.lineMat.opacity = 0.55 * k;
    const fs = 1.12 - 0.12 * easeOutCubic(k);
    ar.frame.scale.set(fs, fs, 1);

    const kp = clamp01((now - ar.foundAt - 140) / 460);
    const s = Math.max(0.0001, easeOutBack(kp));
    const [bw, bh] = ar.pin.userData.baseScale;
    ar.pin.scale.set(bw * s, bh * s, 1);
    ar.pin.position.z = 0.03 + Math.sin(now / 420) * 0.012;

    const color = state.lastReport ? 0xf59e0b : 0x4ade80;
    ar.rings.forEach((r) => {
      const p = ((now / 1600) + r.userData.phase) % 1;
      r.scale.setScalar(1 + p * 2.4);
      r.material.opacity = (1 - p) * 0.9 * k;
      r.material.color.setHex(color);
    });
  }
  ar.renderer.render(ar.scene, ar.camera);
}

function onFound() {
  state.visible = true;
  ar.foundAt = performance.now();
  if (!state.identified) {
    state.identified = true;
    state.photo = captureFrame();
    try { navigator.vibrate && navigator.vibrate(35); } catch { /* ignora */ }
  }
  updateHud();
}

function onLost() {
  state.visible = false;
  updateHud();
}

function captureFrame() {
  try {
    const v = ar && ar.mindar.video;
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

function hitPin(e) {
  if (!ar || !state.visible) return false;
  const { THREE, renderer, camera, raycaster, pin } = ar;
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.intersectObject(pin, false).length) return true;
  const p = new THREE.Vector3();
  pin.getWorldPosition(p);
  p.project(camera);
  const sx = ((p.x + 1) / 2) * rect.width + rect.left;
  const sy = ((1 - p.y) / 2) * rect.height + rect.top;
  return Math.hypot(e.clientX - sx, e.clientY - sy) < 90;
}

/* ------------------------------------------------------------------ desenho do pin */
const PIN_W = 760, PIN_H = 560, PIN_TIP = 0.78;

async function loadFonts() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await withTimeout(Promise.all([
      document.fonts.load('800 56px "Plus Jakarta Sans"'),
      document.fonts.load('500 40px Roboto'),
    ]), 2500);
  } catch { /* usa fonte do sistema */ }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitFont(ctx, text, weight, size, family, maxW) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 18);
}

function drawIcon(ctx, paths, cx, cy, size, color, lineWidth = 2.2) {
  ctx.save();
  const k = size / 24;
  ctx.translate(cx - 12 * k, cy - 12 * k);
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  paths.forEach((d) => ctx.stroke(new Path2D(d)));
  ctx.restore();
}

const ICON_PIN = ['M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0', 'M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0'];
const ICON_ALERT = ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'];

function drawPinCanvas(kind) {
  const c = document.createElement('canvas');
  c.width = PIN_W; c.height = PIN_H;
  const ctx = c.getContext('2d');
  const reported = kind === 'reported';
  const accent = reported ? '#d97706' : '#2e7d32';
  const display = '"Plus Jakarta Sans", Roboto, system-ui, sans-serif';
  const body = 'Roboto, system-ui, sans-serif';

  // Balão
  const bx = 24, by = 20, bw = PIN_W - 48, bh = 236;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, bx, by, bw, bh, 52);
  ctx.fillStyle = reported ? '#d97706' : '#ffffff';
  ctx.fill();
  ctx.restore();
  // rabicho do balão, alinhado com o pin
  const tipX = Math.round(PIN_W * PIN_TIP);
  ctx.beginPath();
  ctx.moveTo(tipX - 26, by + bh - 2);
  ctx.lineTo(tipX, by + bh + 30);
  ctx.lineTo(tipX + 26, by + bh - 2);
  ctx.closePath();
  ctx.fillStyle = reported ? '#d97706' : '#ffffff';
  ctx.fill();

  // Ícone redondo
  const icx = bx + 112, icy = by + bh / 2;
  ctx.beginPath();
  ctx.arc(icx, icy, 70, 0, Math.PI * 2);
  ctx.fillStyle = reported ? '#ffffff' : accent;
  ctx.fill();
  drawIcon(ctx, reported ? ICON_ALERT : ICON_PIN, icx, icy, 76, reported ? '#d97706' : '#ffffff');

  // Textos
  const tx = icx + 98, maxW = bx + bw - tx - 34;
  const line1 = reported ? `Denúncia #${state.lastReport.protocol}` : `${CFG.asset.name} · ${CFG.asset.code}`;
  const line2 = reported ? `${CFG.categories[state.lastReport.cat].label} · publicada agora` : 'Toque para denunciar';
  ctx.textBaseline = 'alphabetic';
  fitFont(ctx, line1, 800, 58, display, maxW);
  ctx.fillStyle = reported ? '#ffffff' : '#171c18';
  ctx.fillText(line1, tx, by + 112);
  fitFont(ctx, line2, 500, 40, body, maxW);
  ctx.fillStyle = reported ? 'rgba(255,255,255,0.92)' : '#2e7d32';
  ctx.fillText(line2, tx, by + 172);

  // Pin no chão
  const px = tipX, py = 404, r = 52;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.moveTo(px, PIN_H - 6);
  ctx.bezierCurveTo(px - 18, py + 64, px - r, py + 34, px - r, py);
  ctx.arc(px, py, r, Math.PI, 0);
  ctx.bezierCurveTo(px + r, py + 34, px + 18, py + 64, px, PIN_H - 6);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py, 19, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  return c;
}

function refreshPin() {
  if (!ar) return;
  const canvas = drawPinCanvas(state.lastReport ? 'reported' : 'asset');
  ar.pinTexture.image = canvas;
  ar.pinTexture.needsUpdate = true;
}

/* ------------------------------------------------------------------ HUD */
function updateHud() {
  $('reticle').classList.toggle('is-hidden', state.visible);
  const hint = $('scanHint');
  if (!state.identified) hint.textContent = 'Aponte para o mapa da plaquinha';
  else if (!state.visible) hint.textContent = 'Aponte de novo para o mapa para ver o pin';
  else hint.textContent = state.lastReport ? 'Sua denúncia virou um pin no local' : 'Toque no pin ou no botão abaixo';

  $('noCamHudBtn').hidden = state.identified;
  const card = $('foundCard');
  card.hidden = !state.identified;
  if (!state.identified) return;
  const rep = state.lastReport;
  card.classList.toggle('reported', !!rep);
  $('foundIcon').innerHTML = `<svg class="i"><use href="#${rep ? 'i-alert' : 'i-pin'}"/></svg>`;
  $('foundEyebrow').textContent = rep ? 'Denúncia publicada' : 'Objeto identificado';
  $('foundTitle').textContent = rep ? `#${rep.protocol} · ${CFG.categories[rep.cat].label}` : `${CFG.asset.name} · ${CFG.asset.code}`;
  $('foundSub').textContent = rep ? `${CFG.asset.name} ${CFG.asset.code} · já está no painel ao vivo` : `${CFG.asset.place} · ${CFG.asset.detail}`;
  $('reportBtnLabel').textContent = rep ? 'Registrar outra denúncia' : 'Registrar denúncia';
}

/* ------------------------------------------------------------------ folha de denúncia */
function buildChips() {
  const wrap = $('catChips');
  wrap.setAttribute('role', 'radiogroup');
  wrap.setAttribute('aria-label', 'O que aconteceu?');
  Object.entries(CFG.categories).forEach(([key, cat]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.dataset.cat = key;
    b.textContent = cat.label;
    b.addEventListener('click', () => selectCategory(key));
    wrap.appendChild(b);
  });
}

function selectCategory(key) {
  state.category = key;
  document.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cat === key)));
  $('submitBtn').disabled = false;
  $('submitLabel').textContent = 'Publicar denúncia';
}

function resetForm() {
  state.category = null;
  document.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-checked', 'false'));
  $('descInput').value = '';
  $('nameInput').value = store.get('pv-demo-name') || '';
  hide($('formError'));
  $('submitBtn').disabled = true;
  $('submitLabel').textContent = 'Escolha o que aconteceu';
}

function openSheet(mode) {
  state.mode = mode;
  $('objName').textContent = `${CFG.asset.name} · ${CFG.asset.code}`;
  $('objVia').textContent = `${mode === 'ar' ? 'Identificada pela câmera (RA)' : 'Identificada pelo QR code'} · ${CFG.asset.place}`;
  if (mode === 'ar' && state.photo) {
    $('photoImg').src = state.photo;
    show($('photoWrap'));
  } else {
    hide($('photoWrap'));
  }
  resetForm();
  show($('reportForm'));
  hide($('successView'));
  show($('backdrop'));
  show($('sheet'));
  $('sheet').scrollTop = 0;
}

function closeSheet() {
  hide($('sheet'));
  hide($('backdrop'));
  if (ar) updateHud();
}

async function submitReport(e) {
  e.preventDefault();
  if (!state.category || state.sending) return;
  state.sending = true;
  hide($('formError'));
  $('submitBtn').disabled = true;
  $('submitLabel').textContent = 'Publicando…';

  const protocol = String(Math.floor(1000 + Math.random() * 9000));
  const name = $('nameInput').value.trim().slice(0, 24);
  const payload = {
    v: 1,
    id: protocol,
    cat: state.category,
    desc: $('descInput').value.trim().slice(0, 140),
    name,
    asset: CFG.asset.code,
    via: state.mode,
    ts: Date.now(),
  };

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(`${CFG.server}/`, {
      method: 'POST',
      body: JSON.stringify({ topic: CFG.topic, message: JSON.stringify(payload) }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });

    store.set('pv-demo-name', name);
    state.lastReport = { protocol, cat: state.category };
    refreshPin();
    $('protocolText').textContent = `#${protocol}`;
    $('backToArBtn').textContent = ar ? 'Voltar para a câmera' : 'Concluir';
    $('anotherBtn').hidden = false;
    hide($('reportForm'));
    show($('successView'));
    $('sheet').scrollTop = 0;
    try { navigator.vibrate && navigator.vibrate([30, 60, 30]); } catch { /* ignora */ }
  } catch (err) {
    const el = $('formError');
    el.textContent = err.status === 429
      ? 'Muitas denúncias ao mesmo tempo. Espere alguns segundos e tente de novo.'
      : 'Não foi possível publicar. Verifique a internet e tente de novo.';
    show(el);
    $('submitBtn').disabled = false;
    $('submitLabel').textContent = 'Tentar de novo';
  } finally {
    state.sending = false;
  }
}

/* ------------------------------------------------------------------ eventos */
function closeAR() {
  teardownAR();
  state.identified = false;
  state.photo = null;
  state.lastReport = null;
  hide($('hud'));
  show($('intro'));
}

buildChips();
$('startBtn').addEventListener('click', startAR);
$('retryBtn').addEventListener('click', startAR);
$('noCamIntroBtn').addEventListener('click', () => openSheet('qr'));
$('noCamErrorBtn').addEventListener('click', () => { hide($('camError')); openSheet('qr'); });
$('noCamHudBtn').addEventListener('click', () => openSheet('qr'));
$('reportBtn').addEventListener('click', () => openSheet('ar'));
$('closeArBtn').addEventListener('click', closeAR);
$('sheetClose').addEventListener('click', closeSheet);
$('backdrop').addEventListener('click', closeSheet);
$('backToArBtn').addEventListener('click', closeSheet);
$('anotherBtn').addEventListener('click', () => {
  resetForm();
  hide($('successView'));
  show($('reportForm'));
});
$('reportForm').addEventListener('submit', submitReport);
$('arStage').addEventListener('click', (e) => { if (hitPin(e)) openSheet('ar'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
document.addEventListener('visibilitychange', () => {
  const v = ar && ar.mindar.video;
  if (document.visibilityState === 'visible' && v && v.paused) v.play().catch(() => {});
});
