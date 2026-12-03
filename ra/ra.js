/* Praça Viva em Campo — WebAR Multi-Target (MindAR + Three.js) + Sync ao Vivo (ntfy.sh)
   Zero cenário 3D fictício: apenas camada digital (moldura, anéis e pins) sobre objetos físicos reais. */

const CFG = window.PRACA_VIVA_RA;
const $ = (id) => document.getElementById(id);
const show = (el) => { el.hidden = false; };
const hide = (el) => { el.hidden = true; };

// Pré-carrega Three.js e MindAR enquanto o usuário lê a tela inicial
const libsPromise = Promise.all([import('three'), import('mindar-image-three')])
  .then(([THREE, M]) => ({ THREE, MindARThree: M.MindARThree }));
libsPromise.catch(() => {});

const state = {
  activeTarget: null,
  visibleTargets: new Set(),
  capturedPhoto: null,
  supported: false,
  joinedEvent: false,
  joinedVolunteer: false,
  localComments: [],
  unlocked: new Set(),
};

let ar = null;
let lastCamError = null;

function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

const withTimeout = (p, ms) => Promise.race([
  p,
  new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
]);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// Mesmo patch da branch demo-praca-3d: melhora resolução da câmera e captura o motivo exato de falhas
function patchCamera() {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia || md.__pv) return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = (c = {}) => {
    const video = c.video && typeof c.video === 'object'
      ? { ...c.video, width: { ideal: 1280 }, height: { ideal: 720 } }
      : c.video;
    return orig({ ...c, video }).catch((err) => {
      lastCamError = err;
      throw err;
    });
  };
  md.__pv = true;
}

function camErrorMessage() {
  if (!window.isSecureContext || !navigator.mediaDevices) {
    return 'Este navegador só libera a câmera em HTTPS (GitHub Pages) ou localhost.';
  }
  const name = lastCamError && lastCamError.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'O acesso à câmera foi negado. Libere a câmera para este site e tente novamente.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Não encontramos uma câmera disponível neste aparelho.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'A câmera está sendo usada por outro aplicativo. Feche-o e tente novamente.';
  }
  return 'Verifique se você permitiu a câmera e se o arquivo ra/target.mind está publicado.';
}

/* ---------------- Publicação em tempo real para o Slide 7 (ntfy.sh) ---------------- */
async function publishAction(payload) {
  const body = JSON.stringify({
    ...payload,
    ts: Date.now(),
  });
  try {
    await fetch(`${CFG.server}/${encodeURIComponent(CFG.topic)}`, {
      method: 'POST',
      body,
    });
  } catch (err) {
    console.warn('Falha ao enviar para ntfy:', err);
  }
}

function showAchievement(key) {
  if (state.unlocked.has(key)) return;
  const ach = CFG.achievements[key];
  if (!ach) return;
  state.unlocked.add(key);

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <i data-lucide="award" width="24" height="24" style="color:#fde047;flex-shrink:0;"></i>
    <div>
      <strong>Conquista: ${ach.title} (+${ach.points} pts)</strong>
      <span>${ach.text}</span>
    </div>
  `;
  $('toasts').appendChild(toast);
  refreshIcons();
  setTimeout(() => toast.remove(), 4200);
}

/* ---------------- Desenho do Pin 3D flutuante (CanvasTexture) ---------------- */
function drawPinCanvas(target) {
  const w = 720;
  const h = 360;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Balão arredondado
  const bx = 24, by = 24, bw = w - 48, bh = 232, r = 36;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
  ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
  ctx.arcTo(bx, by + bh, bx, by, r);
  ctx.arcTo(bx, by, bx + bw, by, r);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 10;
  ctx.strokeStyle = target.colorHex;
  ctx.stroke();

  // Ponta do pin apontando para o objeto físico
  ctx.fillStyle = target.colorHex;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 28, by + bh - 2);
  ctx.lineTo(w / 2 + 28, by + bh - 2);
  ctx.lineTo(w / 2, h - 18);
  ctx.closePath();
  ctx.fill();

  // Badge da camada no topo
  ctx.fillStyle = target.colorHex;
  ctx.beginPath();
  ctx.roundRect(62, 54, 210, 48, 24);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(target.kindLabel.toUpperCase(), 167, 86);

  // Badge secundário à direita
  ctx.fillStyle = '#eef2ee';
  ctx.beginPath();
  ctx.roundRect(w - 246, 54, 184, 48, 24);
  ctx.fill();
  ctx.fillStyle = '#171c18';
  ctx.font = '700 23px "Roboto", sans-serif';
  ctx.fillText(target.pinBadge, w - 154, 86);

  // Título e subtítulo grandes
  ctx.textAlign = 'left';
  ctx.fillStyle = '#171c18';
  ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(target.pinTitle, 62, 166);

  ctx.fillStyle = '#525c55';
  ctx.font = '500 29px "Roboto", sans-serif';
  ctx.fillText(target.pinSub + '   •   Toque para abrir', 62, 216);

  return c;
}

/* ---------------- Inicialização WebAR (MindAR Multi-Target) ---------------- */
async function startAR() {
  hide($('camError'));
  $('loadingText').textContent = 'Abrindo a câmera…';
  show($('loading'));
  lastCamError = null;
  patchCamera();

  // Verifica se targets.mind existe antes de iniciar o MindAR
  try {
    const res = await fetch('./targets.mind', { cache: 'no-store' });
    if (!res.ok) throw new Error('missing-target');
  } catch {
    hide($('loading'));
    $('camErrorTitle').textContent = 'Falta gerar o arquivo ra/targets.mind';
    $('camErrorText').textContent =
      'Abra ra/plaquinhas.html, baixe os 4 PNGs, compile-os no Compilador MindAR (na ordem 0, 1, 2, 3) e salve como ra/targets.mind. Enquanto isso, você pode testar sem câmera abaixo!';
    show($('camError'));
    return;
  }

  let libs;
  try {
    libs = await withTimeout(libsPromise, 30000);
  } catch {
    hide($('loading'));
    $('camErrorTitle').textContent = 'Erro ao carregar bibliotecas de RA';
    $('camErrorText').textContent = 'Verifique sua conexão com a internet e tente novamente.';
    show($('camError'));
    return;
  }

  try {
    await withTimeout(initMindAR(libs.THREE, libs.MindARThree), 30000);
  } catch (err) {
    console.warn('Erro ao iniciar RA:', err);
    teardownAR();
    hide($('loading'));
    $('camErrorTitle').textContent = 'Não conseguimos abrir a câmera';
    $('camErrorText').textContent = camErrorMessage();
    show($('camError'));
    return;
  }

  hide($('loading'));
  hide($('intro'));
  show($('hud'));
  updateHud();
}

async function initMindAR(THREE, MindARThree) {
  const container = $('arStage');
  container.innerHTML = '';

  const mindar = new MindARThree({
    container,
    imageTargetSrc: `./targets.mind?v=${Date.now()}`,
    maxTrack: 2,
    warmupTolerance: 2,
    missTolerance: 10,
    uiLoading: 'no',
    uiScanning: 'no',
    uiError: 'no',
  });

  // Iluminação 3D real para os objetos holográficos projetados sobre as plaquinhas
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
  dirLight.position.set(1.5, 2, 3);
  mindar.scene.add(ambientLight, dirLight);

  const nodes = [];
  CFG.targets.forEach((target) => {
    const anchor = mindar.addAnchor(target.index);
    const node = buildTargetOverlay(THREE, anchor.group, target);
    const entry = { target, anchor, ...node, foundAt: 0 };
    nodes.push(entry);

    anchor.onTargetFound = () => {
      entry.foundAt = performance.now();
      state.visibleTargets.add(target.id);
      state.activeTarget = target;
      if (target.kind === 'denuncia' && !state.capturedPhoto) {
        state.capturedPhoto = captureVideoFrame();
      }
      try { navigator.vibrate && navigator.vibrate(30); } catch { /* ignora */ }
      updateHud();
    };

    anchor.onTargetLost = () => {
      state.visibleTargets.delete(target.id);
      if (state.activeTarget && state.activeTarget.id === target.id) {
        const remaining = CFG.targets.find((t) => state.visibleTargets.has(t.id));
        state.activeTarget = remaining || null;
      }
      updateHud();
    };
  });

  ar = {
    THREE,
    mindar,
    renderer: mindar.renderer,
    scene: mindar.scene,
    camera: mindar.camera,
    raycaster: new THREE.Raycaster(),
    nodes,
  };

  await mindar.start();
  mindar.renderer.setAnimationLoop(renderLoop);
}

function buildTargetOverlay(THREE, group, target) {
  // Tudo aqui sobe no eixo +Z (perpendicular à plaquinha: se a placa estiver na horizontal sobre a mesa, sobe verticalmente em 3D!)
  const holo = new THREE.Group();
  group.add(holo);

  // 1. Base luminosa ancorada na superfície física
  const baseDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 40),
    new THREE.MeshBasicMaterial({
      color: target.colorThree,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    })
  );
  baseDisc.position.set(0, 0, 0.004);
  holo.add(baseDisc);

  // Dois anéis pulsantes expandindo na superfície da mesa/parede
  const rings = [0, 0.5].map((phase) => {
    const mat = new THREE.MeshBasicMaterial({
      color: target.colorThree,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.175, 48), mat);
    ring.position.set(0, 0, 0.008);
    ring.userData.phase = phase;
    holo.add(ring);
    return ring;
  });

  // 2. Feixe / pedestal vertical 3D subindo perpendicularmente da plaquinha (+Z)
  const beamGeo = new THREE.CylinderGeometry(0.018, 0.055, 0.44, 24, 1, true);
  beamGeo.rotateX(Math.PI / 2); // alinha o cilindro ao eixo +Z
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: target.colorThree,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    })
  );
  beam.position.set(0, 0, 0.22);
  holo.add(beam);

  // 3. Marcador 3D volumétrico giratório (projeção 3D real visível de qualquer ângulo!)
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 0, 0.46);

  let coreGeo;
  if (target.kind === 'denuncia') coreGeo = new THREE.OctahedronGeometry(0.14, 0);
  else if (target.kind === 'evento') coreGeo = new THREE.DodecahedronGeometry(0.135, 0);
  else if (target.kind === 'voluntariado') coreGeo = new THREE.IcosahedronGeometry(0.135, 0);
  else coreGeo = new THREE.TorusKnotGeometry(0.085, 0.028, 48, 8);

  const coreMesh = new THREE.Mesh(
    coreGeo,
    new THREE.MeshStandardMaterial({
      color: target.colorThree,
      roughness: 0.25,
      metalness: 0.2,
      emissive: target.colorThree,
      emissiveIntensity: 0.35,
    })
  );
  beaconGroup.add(coreMesh);

  // Casca wireframe externa para efeito holográfico 3D
  const wireMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.19, 0),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    })
  );
  beaconGroup.add(wireMesh);

  // Anel orbital inclinado em volta do marcador 3D
  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.012, 12, 48),
    new THREE.MeshBasicMaterial({
      color: target.colorThree,
      transparent: true,
      opacity: 0.85,
    })
  );
  orbitRing.rotation.x = Math.PI / 3;
  beaconGroup.add(orbitRing);

  holo.add(beaconGroup);

  // 4. Card flutuante acima da projeção 3D (sempre voltado para a câmera)
  const tex = new THREE.CanvasTexture(drawPinCanvas(target));
  tex.colorSpace = THREE.SRGBColorSpace;
  const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  pin.center.set(0.5, 0);
  pin.position.set(0, 0, 0.68);
  pin.userData.baseScale = [0.92, 0.46];
  pin.scale.set(0.001, 0.001, 1);
  holo.add(pin);

  return { holo, rings, beaconGroup, coreMesh, wireMesh, orbitRing, pin, hitTargets: [pin, coreMesh, baseDisc], foundAt: 0 };
}

function renderLoop() {
  if (!ar) return;
  const now = performance.now();
  ar.nodes.forEach((n) => {
    if (!n.anchor.group.visible) return;
    const k = clamp01((now - n.foundAt) / 480);
    const s = Math.max(0.001, easeOutBack(k));

    // Projeção inteira "brota" verticalmente (+Z) da plaquinha
    n.holo.scale.set(s, s, s);

    // Rotação e levitação contínua do marcador 3D
    n.coreMesh.rotation.z = now * 0.0016;
    n.coreMesh.rotation.x = now * 0.0011;
    n.wireMesh.rotation.z = -now * 0.001;
    n.wireMesh.rotation.y = now * 0.0008;
    n.orbitRing.rotation.z = now * 0.0022;
    n.beaconGroup.position.z = 0.46 + Math.sin(now / 360) * 0.035;

    const [bw, bh] = n.pin.userData.baseScale;
    n.pin.scale.set(bw, bh, 1);
    n.pin.position.z = 0.70 + Math.sin(now / 360) * 0.035;

    n.rings.forEach((r) => {
      const p = ((now / 1500) + r.userData.phase) % 1;
      r.scale.setScalar(1 + p * 2.2);
      r.material.opacity = (1 - p) * 0.85;
    });
  });
  ar.renderer.render(ar.scene, ar.camera);
}

function findTappedTarget(e) {
  if (!ar) return null;
  const { THREE, renderer, camera, raycaster, nodes } = ar;
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);

  // 1. Raycast 3D direto no card flutuante, holograma ou base
  for (const n of nodes) {
    if (!n.anchor.group.visible) continue;
    if (raycaster.intersectObjects(n.hitTargets, false).length) return n.target;
  }

  // 2. Proximidade em tela (área de toque generosa para dedo no celular)
  const visibleNodes = nodes.filter((n) => n.anchor.group.visible);
  let closest = null;
  let bestDist = 140;
  const p = new THREE.Vector3();

  for (const n of visibleNodes) {
    for (const obj of [n.pin, n.beaconGroup]) {
      obj.getWorldPosition(p);
      p.project(camera);
      const sx = ((p.x + 1) / 2) * rect.width + rect.left;
      const sy = ((1 - p.y) / 2) * rect.height + rect.top;
      const d = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (d < bestDist) {
        bestDist = d;
        closest = n.target;
      }
    }
  }

  // 3. Se só 1 plaquinha está visível e o usuário tocou na cena da câmera, abre direto
  if (!closest && visibleNodes.length === 1) {
    return visibleNodes[0].target;
  }
  return closest;
}

function captureVideoFrame() {
  try {
    const v = ar && ar.mindar.video;
    if (!v || !v.videoWidth) return null;
    const w = 640;
    const h = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}

function teardownAR() {
  if (!ar) return;
  try { ar.mindar.renderer.setAnimationLoop(null); } catch { /* ignora */ }
  try { ar.mindar.controller && ar.mindar.controller.stopProcessVideo(); } catch { /* ignora */ }
  try {
    ar.mindar.video && ar.mindar.video.srcObject &&
      ar.mindar.video.srcObject.getTracks().forEach((t) => t.stop());
  } catch { /* ignora */ }
  try { ar.mindar.renderer.dispose(); } catch { /* ignora */ }
  $('arStage').innerHTML = '';
  ar = null;
  state.visibleTargets.clear();
  state.activeTarget = null;
}

/* ---------------- Atualização do HUD ---------------- */
function iconForKind(kind) {
  if (kind === 'denuncia') return 'alert-triangle';
  if (kind === 'evento') return 'calendar-heart';
  if (kind === 'voluntariado') return 'heart-handshake';
  return 'message-circle';
}

function updateHud() {
  const t = state.activeTarget;
  const reticle = $('reticle');
  const hint = $('scanHint');
  const card = $('foundCard');

  if (!t) {
    reticle.classList.remove('is-locked');
    show(hint);
    hide(card);
    return;
  }

  reticle.classList.add('is-locked');
  hide(hint);
  show(card);

  $('foundIcon').style.background = t.colorHex;
  $('foundIcon').innerHTML = `<i data-lucide="${iconForKind(t.kind)}" width="22" height="22"></i>`;
  $('foundEyebrow').style.color = t.colorHex;
  $('foundEyebrow').textContent = `${t.kindLabel} identificada (${t.code})`;
  $('foundTitle').textContent = t.pinTitle;
  $('foundSub').textContent = t.pinSub;
  $('openTargetLabel').textContent = t.ctaLabel;
  $('openTargetBtn').style.background = t.colorHex;
  $('openTargetBtn').style.borderColor = t.colorHex;
  refreshIcons();
}

/* ---------------- Folha Inferior (Bottom Sheet) ---------------- */
function openSheet(badgeText, badgeBg, badgeColor, html) {
  const badge = $('sheetBadge');
  badge.textContent = badgeText;
  badge.style.background = badgeBg;
  badge.style.color = badgeColor;
  $('sheetBody').innerHTML = html;
  show($('backdrop'));
  show($('sheet'));
  refreshIcons();
}

function closeSheet() {
  hide($('backdrop'));
  hide($('sheet'));
}

function openFallbackSelector() {
  const items = CFG.targets.map((t) => `
    <button class="fallback-item" type="button" data-pick="${t.id}">
      <span class="fallback-dot" style="background:${t.colorHex};">
        <i data-lucide="${iconForKind(t.kind)}" width="20" height="20"></i>
      </span>
      <div>
        <strong>${t.objectName} (${t.code})</strong>
        <span>${t.kindLabel} · ${t.pinTitle} (${t.roomHint})</span>
      </div>
    </button>
  `).join('');

  openSheet(
    'Objetos físicos da sala',
    '#e8f3e8',
    '#1f5e24',
    `
      <h2 id="sheetTitle" class="sheet-title">Escolha um ponto da praça</h2>
      <p class="sheet-desc">Toque em qualquer um dos 4 objetos para interagir e enviar ao painel ao vivo.</p>
      <div class="fallback-grid">${items}</div>
    `
  );

  $('sheetBody').querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = CFG.targets.find((t) => t.id === btn.dataset.pick);
      if (target) openTargetSheet(target);
    });
  });
}

function openTargetSheet(target) {
  if (target.kind === 'denuncia') renderDenunciaSheet(target);
  else if (target.kind === 'evento') renderEventoSheet(target);
  else if (target.kind === 'voluntariado') renderVoluntariadoSheet(target);
  else renderComunidadeSheet(target);
}

function renderDenunciaSheet(target) {
  const ex = target.existingReport;
  const photoHtml = state.capturedPhoto
    ? `<div class="photo-preview"><img src="${state.capturedPhoto}" alt="Foto do objeto" /><span>Foto capturada pela câmera no reconhecimento</span></div>`
    : '';

  const chipsHtml = target.problems
    .map((p) => `<button type="button" class="chip" data-prob="${p}">${p}</button>`)
    .join('');

  openSheet(
    `Denúncia (${target.code})`,
    '#fef3c7',
    '#b45309',
    `
      <h2 id="sheetTitle" class="sheet-title">${target.objectName}</h2>
      ${photoHtml}
      <div class="info-box">
        <strong>Ocorrência aberta: ${ex.problem}</strong>
        <span>Protocolo ${ex.protocol} (${ex.status})</span>
        <p>${ex.desc}</p>
        <button id="supportBtn" class="btn amber" type="button" ${state.supported ? 'disabled' : ''}>
          <i data-lucide="thumbs-up" width="17" height="17"></i>
          ${state.supported ? 'Você já apoiou esta ocorrência' : 'Também identifiquei (+1 apoio)'}
        </button>
      </div>

      <div class="divider"></div>
      <strong style="font-size:15px;">Ou registre um novo problema neste objeto:</strong>
      <div id="probChips" class="chips">${chipsHtml}</div>

      <label class="field-label">
        Detalhes (opcional)
        <textarea id="denDesc" rows="2" maxlength="120" placeholder="Ex.: está solto ou precisa de limpeza"></textarea>
      </label>
      <label class="field-label">
        Seu nome no telão (opcional)
        <input id="denName" type="text" maxlength="24" placeholder="Anônimo" />
      </label>
      <button id="sendDenBtn" class="btn primary big" type="button" disabled>Escolha o problema acima</button>
    `
  );

  let selectedProb = null;
  $('supportBtn').addEventListener('click', async () => {
    state.supported = true;
    $('supportBtn').disabled = true;
    $('supportBtn').textContent = 'Apoio registrado no telão!';
    await publishAction({
      type: 'apoio',
      title: `Apoio em ${target.objectName}`,
      detail: ex.problem,
      author: 'Morador na sala',
    });
    showAchievement('apoio');
  });

  $('probChips').querySelectorAll('.chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      $('probChips').querySelectorAll('.chip').forEach((c) => c.classList.remove('is-selected'));
      ch.classList.add('is-selected');
      selectedProb = ch.dataset.prob;
      $('sendDenBtn').disabled = false;
      $('sendDenBtn').textContent = 'Enviar denúncia para o telão';
    });
  });

  $('sendDenBtn').addEventListener('click', async () => {
    if (!selectedProb) return;
    $('sendDenBtn').disabled = true;
    $('sendDenBtn').textContent = 'Enviando…';
    const proto = CFG.protocolPrefix + String(Math.floor(100 + Math.random() * 899));
    const author = ($('denName').value || '').trim() || 'Anônimo';
    const desc = ($('denDesc').value || '').trim();
    await publishAction({
      type: 'denuncia',
      title: `${target.objectName}: ${selectedProb}`,
      detail: desc || `Protocolo ${proto}`,
      author,
      proto,
    });
    showAchievement('denuncia');
    openSheet(
      'Denúncia enviada',
      '#e8f3e8',
      '#1f5e24',
      `
        <h2 id="sheetTitle" class="sheet-title">Ocorrência publicada!</h2>
        <p class="sheet-desc">Protocolo <strong>${proto}</strong>. Olhe para o telão: sua denúncia já aparece no painel ao vivo.</p>
        <button id="doneBtn" class="btn primary big" type="button">Voltar para a RA</button>
      `
    );
    $('doneBtn').addEventListener('click', closeSheet);
  });
}

function renderEventoSheet(target) {
  const ev = target.event;
  openSheet(
    `Evento (${target.code})`,
    '#eaf2fc',
    '#1d63b8',
    `
      <h2 id="sheetTitle" class="sheet-title">${ev.title}</h2>
      <p class="sheet-desc">${ev.desc}</p>
      <div class="info-box">
        <strong>Quando: ${ev.when}</strong>
        <span>Local: ${ev.where}</span>
        <span>Organizador: ${ev.organizer}</span>
        <span>Participantes: ${ev.participantsBase}/${ev.participantsMax} · Voluntários: ${ev.volunteersBase}/${ev.volunteersMax}</span>
      </div>
      <label class="field-label">
        Seu nome no telão (opcional)
        <input id="evName" type="text" maxlength="24" placeholder="Anônimo" />
      </label>
      <button id="joinEvBtn" class="btn blue big" type="button" ${state.joinedEvent ? 'disabled' : ''}>
        ${state.joinedEvent ? 'Inscrição confirmada!' : 'Participar do evento'}
      </button>
    `
  );

  $('joinEvBtn').addEventListener('click', async () => {
    state.joinedEvent = true;
    const author = ($('evName').value || '').trim() || 'Anônimo';
    $('joinEvBtn').disabled = true;
    $('joinEvBtn').textContent = 'Inscrição confirmada!';
    await publishAction({
      type: 'evento',
      title: `Inscrição: ${ev.title}`,
      detail: ev.when,
      author,
    });
    showAchievement('evento');
  });
}

function renderVoluntariadoSheet(target) {
  const vol = target.volunteer;
  openSheet(
    `Voluntariado (${target.code})`,
    '#e8f3e8',
    '#1f5e24',
    `
      <h2 id="sheetTitle" class="sheet-title">${vol.title}</h2>
      <p class="sheet-desc">${vol.desc}</p>
      <div class="info-box">
        <strong>Vinculado a: ${vol.parent}</strong>
        <span>Horário: ${vol.when}</span>
        <span>Vagas preenchidas: ${vol.filledBase} de ${vol.max}</span>
      </div>
      <label class="field-label">
        Seu nome no telão (opcional)
        <input id="volName" type="text" maxlength="24" placeholder="Anônimo" />
      </label>
      <button id="joinVolBtn" class="btn primary big" type="button" ${state.joinedVolunteer ? 'disabled' : ''}>
        ${state.joinedVolunteer ? 'Você assumiu esta tarefa!' : 'Quero ser voluntário'}
      </button>
    `
  );

  $('joinVolBtn').addEventListener('click', async () => {
    state.joinedVolunteer = true;
    const author = ($('volName').value || '').trim() || 'Anônimo';
    $('joinVolBtn').disabled = true;
    $('joinVolBtn').textContent = 'Você assumiu esta tarefa!';
    await publishAction({
      type: 'voluntariado',
      title: `Voluntário: ${vol.title}`,
      detail: vol.parent,
      author,
    });
    showAchievement('voluntariado');
  });
}

function renderComunidadeSheet(target) {
  const com = target.community;
  const allComments = [...com.comments, ...state.localComments];
  const listHtml = allComments.map((c) => `
    <div class="comment-card">
      <div class="comment-head">
        <strong>${c.name}${c.role ? ' (' + c.role + ')' : ''}</strong>
        <span>${c.ago}</span>
      </div>
      <p>${c.text}</p>
    </div>
  `).join('');

  openSheet(
    `Comunidade (${target.code})`,
    '#f3e8ff',
    '#6d28d9',
    `
      <h2 id="sheetTitle" class="sheet-title">${com.title}</h2>
      <p class="sheet-desc">Conversa ligada ao ${com.about}.</p>
      <div id="comList" style="display:flex;flex-direction:column;gap:8px;">${listHtml}</div>
      <div class="divider"></div>
      <label class="field-label">
        Deixe sua contribuição
        <input id="comText" type="text" maxlength="100" placeholder="Ex.: levo água e luvas extras!" />
      </label>
      <label class="field-label">
        Seu nome (opcional)
        <input id="comName" type="text" maxlength="24" placeholder="Anônimo" />
      </label>
      <button id="sendComBtn" class="btn violet big" type="button">Publicar comentário</button>
    `
  );

  $('sendComBtn').addEventListener('click', async () => {
    const text = ($('comText').value || '').trim();
    if (!text) return;
    const author = ($('comName').value || '').trim() || 'Anônimo';
    state.localComments.push({ name: author, ago: 'agora', text });
    await publishAction({
      type: 'comunidade',
      title: 'Comentário na praça',
      detail: text,
      author,
    });
    showAchievement('comunidade');
    renderComunidadeSheet(target);
  });
}

/* ---------------- Eventos da Interface ---------------- */
function bindUI() {
  refreshIcons();

  $('startBtn').addEventListener('click', startAR);
  $('retryBtn').addEventListener('click', startAR);
  $('closeArBtn').addEventListener('click', () => {
    teardownAR();
    hide($('hud'));
    show($('intro'));
  });

  $('openTargetBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.activeTarget) openTargetSheet(state.activeTarget);
  });

  // Card inteiro clicável (não só o botão)
  $('foundCard').addEventListener('click', () => {
    if (state.activeTarget) openTargetSheet(state.activeTarget);
  });

  // Toque em qualquer pin/holograma 3D sobre a câmera (funciona mesmo com o HUD sobreposto)
  document.addEventListener('click', (e) => {
    if ($('hud').hidden || !$('sheet').hidden) return;
    if (e.target.closest('button, a, #foundCard, #sheet, #intro, #camError')) return;
    const hit = findTappedTarget(e);
    if (hit) openTargetSheet(hit);
  });

  $('fallbackIntroBtn').addEventListener('click', openFallbackSelector);
  $('fallbackHudBtn').addEventListener('click', openFallbackSelector);
  $('fallbackErrorBtn').addEventListener('click', openFallbackSelector);

  $('sheetClose').addEventListener('click', closeSheet);
  $('backdrop').addEventListener('click', closeSheet);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindUI);
} else {
  bindUI();
}
