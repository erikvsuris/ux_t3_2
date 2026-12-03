/* Praça Viva em Campo — a Praça da Turma em 3D (three.js, só formas simples).
   Tudo é montado em "px do mapa" (o mapa tem 1040 x 1000 px), com y para cima e o chão no plano XZ:
   o ponto (x, y) do desenho fica em (x - 520, 0, y - 500).
   - Na RA, o grupo raiz entra no âncora do MindAR girado 90° e escalado 1/1040.
   - No telão e no modo sem câmera, ele fica sobre uma "placa" com a imagem do mapa. */
(function () {
  'use strict';

  var W = 1040;
  var H = 1000;
  var PIN_H = 140;
  var DEG = Math.PI / 180;

  var COLORS = {
    evento: '#3b82f6', denuncia: '#f59e0b', voluntariado: '#22c55e', comunidade: '#a855f7',
    wood: '#c68b4e', woodDark: '#8a5a2e', iron: '#2f3a33', stone: '#d9d2c3', stoneDark: '#b9af9c',
    water: '#4aa3df', waterLight: '#9fd4f5', green: '#1f5e24', greenLight: '#3d9142',
    terracotta: '#c2683f', terracottaDark: '#a9552f', soil: '#5a3d2b',
    red: '#e53935', blue: '#1e88e5', yellow: '#fdd835', violet: '#8e24aa', white: '#ffffff', trunk: '#6b4a2b',
  };
  var CANOPY = ['#2f7d32', '#3b8e3a', '#256b2a', '#3f9142', '#4a9e3f'];
  var FLOWERS = ['#f06292', '#fdd835', '#ffffff', '#e53935', '#ba68c8'];

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  function radialTexture(THREE, inner, outer) {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function build(THREE, addons, mapa, opts) {
    opts = opts || {};
    var mergeGeometries = addons.mergeGeometries;
    var random = rng(20261203);
    var root = new THREE.Group();
    root.name = 'praca';

    var baseMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    var objects = {};           // objId -> grupo
    var interactive = [];
    var animators = [];
    var shadowGeos = [];
    var lampsOff = {};
    (opts.lampsOff || []).forEach(function (id) { lampsOff[id] = true; });

    var shadowTex = radialTexture(THREE, 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0)');
    var glowTex = radialTexture(THREE, 'rgba(255,236,160,0.95)', 'rgba(255,214,90,0)');

    // ------------------------------------------------------------------ utilidades de geometria
    var tmpMatrix = new THREE.Matrix4();
    var tmpQuat = new THREE.Quaternion();
    var tmpEuler = new THREE.Euler();
    var tmpPos = new THREE.Vector3();
    var tmpScale = new THREE.Vector3();

    function part(geo, color, t) {
      t = t || {};
      var g = geo.index ? geo.toNonIndexed() : geo.clone();
      tmpEuler.set(t.rx || 0, t.ry || 0, t.rz || 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpPos.set(t.x || 0, t.y || 0, t.z || 0);
      tmpScale.set(t.sx || 1, t.sy || 1, t.sz || 1);
      tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
      g.applyMatrix4(tmpMatrix);
      var c = new THREE.Color(color);
      var n = g.attributes.position.count;
      var arr = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      return g;
    }

    function mesh(parts) {
      var g = mergeGeometries(parts, false);
      parts.forEach(function (p) { p.dispose(); });
      g.computeBoundingSphere();
      return new THREE.Mesh(g, baseMat.clone());
    }

    var box = function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
    var cyl = function (rt, rb, h, seg) { return new THREE.CylinderGeometry(rt, rb, h, seg || 10); };
    var ico = function (r, detail) { return new THREE.IcosahedronGeometry(r, detail || 0); };

    function rod(ax, ay, az, bx, by, bz, r, color) {
      var dx = bx - ax, dy = by - ay, dz = bz - az;
      var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      var g = cyl(r, r, len, 6);
      var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
      var e = new THREE.Euler().setFromQuaternion(q);
      return part(g, color, { x: (ax + bx) / 2, y: (ay + by) / 2, z: (az + bz) / 2, rx: e.x, ry: e.y, rz: e.z });
    }

    function shadow(x, z, rx, rz, rotDeg, alpha) {
      var g = new THREE.PlaneGeometry(1, 1);
      g.rotateX(-Math.PI / 2);
      g.scale(rx * 2, 1, rz * 2);
      g.rotateY(-(rotDeg || 0) * DEG);
      g.translate(x + rx * 0.12, 0.6, z + rz * 0.16);
      if (alpha != null) {
        var n = g.attributes.position.count;
        var col = new Float32Array(n * 4);
        for (var i = 0; i < n; i++) { col[i * 4] = 1; col[i * 4 + 1] = 1; col[i * 4 + 2] = 1; col[i * 4 + 3] = alpha; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      }
      shadowGeos.push(g);
    }

    function addObject(o, group, shadowSize, localCenter) {
      group.position.set(o.x - W / 2, 0, o.y - H / 2);
      group.rotation.y = -(o.rot || 0) * DEG;
      group.userData.objId = o.id;
      group.userData.type = o.type;
      group.userData.dist = Math.hypot(o.x - 560, o.y - 430);
      root.add(group);
      objects[o.id] = group;
      interactive.push(group);
      if (shadowSize) {
        var r = (o.rot || 0) * DEG, lx = localCenter ? localCenter[0] : 0, lz = localCenter ? localCenter[1] : 0;
        var sx = o.x + lx * Math.cos(r) - lz * Math.sin(r), sz = o.y + lx * Math.sin(r) + lz * Math.cos(r);
        shadow(sx - W / 2, sz - H / 2, shadowSize[0], shadowSize[1], o.rot || 0);
      }
      return group;
    }

    // ------------------------------------------------------------------ objetos
    var builders = {
      banco: function (o) {
        var p = [];
        [-16, 16].forEach(function (x) {
          p.push(part(box(3, 7.5, 13), COLORS.iron, { x: x, y: 3.75, z: -1 }));
          p.push(part(box(3, 12, 2.4), COLORS.iron, { x: x, y: 14, z: -8.6 }));
        });
        p.push(part(box(44, 2.4, 6), COLORS.wood, { y: 8.5, z: 3.4 }));
        p.push(part(box(44, 2.4, 6), COLORS.wood, { y: 8.5, z: -3 }));
        p.push(part(box(44, 3, 2), COLORS.wood, { y: 14, z: -9.4, rx: -0.12 }));
        p.push(part(box(44, 3, 2), COLORS.wood, { y: 19, z: -10, rx: -0.12 }));
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, [26, 13]);
      },

      poste: function (o) {
        var ax = o.nx != null ? -o.nx : 0, az = o.ny != null ? -o.ny : -1;
        var p = [];
        p.push(part(cyl(5, 6, 5, 10), COLORS.iron, { y: 2.5 }));
        p.push(part(cyl(2, 2.4, 72, 8), COLORS.iron, { y: 36 }));
        p.push(rod(0, 70, 0, ax * 13, 71, az * 13, 1.2, COLORS.iron));
        p.push(part(cyl(3, 7.5, 5, 10), COLORS.iron, { x: ax * 13, y: 70.5, z: az * 13 }));
        var g = new THREE.Group();
        g.add(mesh(p));
        var off = !!lampsOff[o.id];
        var bulbMat = new THREE.MeshBasicMaterial({ color: off ? '#6b7280' : '#fff1a8' });
        var bulb = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), bulbMat);
        bulb.position.set(ax * 13, 67, az * 13);
        g.add(bulb);
        var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe9a8', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        glow.position.copy(bulb.position);
        glow.scale.set(48, 48, 1);
        glow.visible = !off;
        g.add(glow);
        g.userData.lamp = { bulb: bulb, glow: glow, off: off };
        if (off) {
          var next = 1500 + random() * 2500;
          animators.push(function (t) {
            if (!g.userData.lamp.off) return;
            if (t > next) {
              var on = (t - next) < 90 || ((t - next) > 180 && (t - next) < 240);
              bulbMat.color.set(on ? '#fff1a8' : '#6b7280');
              glow.visible = on;
              if (t - next > 260) { next = t + 2200 + random() * 3500; bulbMat.color.set('#6b7280'); glow.visible = false; }
            }
          });
        }
        addObject(o, g, [9, 9]);
      },

      mesa: function (o) {
        var p = [];
        p.push(part(box(68, 3, 24), COLORS.wood, { y: 13.5 }));
        [-26, 26].forEach(function (x) {
          p.push(part(box(3, 12, 3), COLORS.woodDark, { x: x, y: 6, z: -7 }));
          p.push(part(box(3, 12, 3), COLORS.woodDark, { x: x, y: 6, z: 7 }));
        });
        [-21.5, 21.5].forEach(function (z) {
          p.push(part(box(60, 2.5, 10), COLORS.wood, { y: 7.5, z: z }));
          p.push(part(box(3, 7, 3), COLORS.woodDark, { x: -24, y: 3.5, z: z }));
          p.push(part(box(3, 7, 3), COLORS.woodDark, { x: 24, y: 3.5, z: z }));
        });
        if (o.highlight) p.push(part(box(34, 0.8, 1.6), '#3e2a17', { x: 4, y: 15.1, z: 1, ry: 0.35 }));
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, [38, 30]);
      },

      lixeira: function (o) {
        var p = [];
        p.push(part(cyl(7, 6, 16, 14), COLORS.green, { y: 8 }));
        p.push(part(cyl(7.3, 7.3, 3, 14), COLORS.greenLight, { y: 11 }));
        p.push(part(cyl(7.8, 7.8, 1.4, 14), '#16481a', { y: 16.4 }));
        p.push(part(cyl(6.2, 6.2, 0.6, 14), '#0f1a12', { y: 16.9 }));
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, [9, 9]);
      },

      vaso: function (o) {
        var r = rng(Math.round(o.x * 7 + o.y));
        var p = [];
        p.push(part(cyl(11, 7.5, 13, 12), COLORS.terracotta, { y: 6.5 }));
        p.push(part(cyl(12, 12, 2.2, 12), COLORS.terracottaDark, { y: 13 }));
        p.push(part(cyl(10.5, 10.5, 0.6, 12), COLORS.soil, { y: 13.9 }));
        [[-3, 19, -2, 6.5], [4, 18, 3, 6], [0, 22.5, 0, 6], [-4, 17.5, 4, 5]].forEach(function (b) {
          p.push(part(ico(b[3], 0), CANOPY[Math.floor(r() * CANOPY.length)], { x: b[0], y: b[1], z: b[2] }));
        });
        for (var i = 0; i < 6; i++) {
          var a = r() * Math.PI * 2, d = 4 + r() * 4;
          p.push(part(ico(2, 0), FLOWERS[Math.floor(r() * FLOWERS.length)], { x: Math.cos(a) * d, y: 22 + r() * 4, z: Math.sin(a) * d }));
        }
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, [13, 13]);
      },

      chafariz: function (o) {
        var p = [];
        p.push(part(cyl(52, 54, 9, 40), COLORS.stone, { y: 4.5 }));
        p.push(part(cyl(47, 47, 1, 40), COLORS.water, { y: 8.6 }));
        p.push(part(cyl(5, 6.5, 22, 12), COLORS.stoneDark, { y: 11 }));
        p.push(part(cyl(16, 9, 5, 20), COLORS.stone, { y: 24.5 }));
        p.push(part(cyl(13.5, 13.5, 0.8, 20), COLORS.waterLight, { y: 26.8 }));
        p.push(part(cyl(2.6, 3.2, 7, 10), COLORS.stoneDark, { y: 30 }));
        var g = new THREE.Group();
        g.add(mesh(p));
        var jetMat = new THREE.MeshBasicMaterial({ color: '#cfeeff', transparent: true, opacity: 0.85 });
        var jet = new THREE.Mesh(cyl(1.3, 2, 1, 8), jetMat);
        jet.position.y = 33;
        g.add(jet);
        var drops = new THREE.Mesh(new THREE.RingGeometry(14, 17, 40), new THREE.MeshBasicMaterial({ color: '#e3f4ff', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
        drops.rotation.x = -Math.PI / 2;
        drops.position.y = 9.2;
        g.add(drops);
        var ripple = drops.clone();
        ripple.material = drops.material.clone();
        g.add(ripple);
        animators.push(function (t) {
          var h = 12 + Math.sin(t / 260) * 2.5;
          jet.scale.y = h;
          jet.position.y = 33 + h / 2;
          [drops, ripple].forEach(function (m, i) {
            var k = ((t / 1800) + i * 0.5) % 1;
            var s = 1 + k * 1.6;
            m.scale.set(s, s, 1);
            m.material.opacity = (1 - k) * 0.75;
          });
        });
        addObject(o, g, [56, 56]);
      },

      canteiro: function (o) {
        var r = rng(Math.round(o.x * 13 + o.y * 3));
        var p = [];
        var shape = new THREE.Shape();
        shape.absellipse(0, 0, o.rx + 3, o.ry + 3, 0, Math.PI * 2, false, 0);
        var hole = new THREE.Path();
        hole.absellipse(0, 0, o.rx - 1, o.ry - 1, 0, Math.PI * 2, true, 0);
        shape.holes.push(hole);
        var curb = new THREE.ExtrudeGeometry(shape, { depth: 4, bevelEnabled: false, curveSegments: 36 });
        curb.rotateX(-Math.PI / 2);
        p.push(part(curb, '#b8ab96'));
        var n = Math.round(o.rx / 5);
        for (var i = 0; i < n; i++) {
          var a = r() * Math.PI * 2, k = Math.sqrt(r()) * 0.75;
          var x = Math.cos(a) * o.rx * k, z = Math.sin(a) * o.ry * k;
          p.push(part(ico(3.5 + r() * 2.5, 0), CANOPY[Math.floor(r() * CANOPY.length)], { x: x, y: 3.5, z: z }));
          if (r() > 0.35) p.push(part(ico(1.8, 0), FLOWERS[Math.floor(r() * FLOWERS.length)], { x: x + 1.5, y: 7.5, z: z - 1 }));
        }
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, null);
      },

      deque: function (o) {
        var p = [];
        p.push(part(box(28, 3, 92), COLORS.wood, { y: 3.5, z: 40 }));
        for (var z = -2; z <= 82; z += 12) p.push(part(box(28.4, 0.6, 1), COLORS.woodDark, { y: 5.1, z: z }));
        [[-13, -4], [13, -4], [-13, 84], [13, 84]].forEach(function (c) {
          p.push(part(cyl(1.6, 1.6, 10, 6), COLORS.woodDark, { x: c[0], y: 5, z: c[1] }));
        });
        var g = new THREE.Group();
        g.add(mesh(p));
        addObject(o, g, null);
      },

      brinquedo: function (o) {
        var g = new THREE.Group();
        var p = [];
        if (o.sub === 'escorregador') {
          var L = Math.hypot(102, 27), ang = Math.atan2(27, 102);
          p.push(part(box(26, 3, 16), COLORS.blue, { x: 17, y: 30, z: -10 }));
          [[6, -17], [28, -17], [6, -3], [28, -3]].forEach(function (c) { p.push(part(cyl(1.5, 1.5, 30, 6), COLORS.blue, { x: c[0], y: 15, z: c[1] })); });
          p.push(part(box(2, 30, 2), COLORS.yellow, { x: 7, y: 15, z: -20 }));
          p.push(part(box(2, 30, 2), COLORS.yellow, { x: 27, y: 15, z: -20 }));
          [6, 12, 18, 24].forEach(function (y) { p.push(part(box(20, 1.5, 1.5), COLORS.yellow, { x: 17, y: y, z: -20 })); });
          p.push(part(box(28, 2, L), COLORS.red, { x: 17, y: 16.5, z: 49, rx: ang }));
          p.push(part(box(2, 4, L), '#b71c1c', { x: 4, y: 18.5, z: 49, rx: ang }));
          p.push(part(box(2, 4, L), '#b71c1c', { x: 30, y: 18.5, z: 49, rx: ang }));
          g.add(mesh(p));
          addObject(o, g, [22, 58], [17, 40]);
        } else if (o.sub === 'balanco') {
          p.push(rod(0, 0, 10, 0, 46, 28, 1.6, '#173b1a'));
          p.push(rod(0, 0, 46, 0, 46, 28, 1.6, '#173b1a'));
          p.push(rod(104, 0, 10, 104, 46, 28, 1.6, '#173b1a'));
          p.push(rod(104, 0, 46, 104, 46, 28, 1.6, '#173b1a'));
          p.push(rod(0, 46, 28, 104, 46, 28, 1.8, '#173b1a'));
          g.add(mesh(p));
          [[26, COLORS.yellow, 0], [78, COLORS.violet, 1.7]].forEach(function (s) {
            var pivot = new THREE.Group();
            pivot.position.set(s[0], 46, 28);
            var sp = [
              part(box(0.8, 34, 0.8), '#9aa3a0', { x: -5, y: -17 }),
              part(box(0.8, 34, 0.8), '#9aa3a0', { x: 5, y: -17 }),
              part(box(14, 1.8, 6), s[1], { y: -34 }),
            ];
            pivot.add(mesh(sp));
            g.add(pivot);
            animators.push(function (t) { pivot.rotation.x = Math.sin(t / 650 + s[2]) * 0.38; });
          });
          addObject(o, g, [58, 24], [52, 28]);
        } else if (o.sub === 'giragira') {
          p.push(part(cyl(4, 5, 8, 10), COLORS.iron, { y: 4 }));
          g.add(mesh(p));
          var disc = new THREE.Group();
          var dp = [part(cyl(36, 36, 3.5, 36), COLORS.blue, { y: 8.5 }), part(cyl(9, 9, 3, 14), COLORS.yellow, { y: 11.5 })];
          [0, 60, 120].forEach(function (a) { dp.push(part(box(70, 1.2, 2.2), COLORS.white, { y: 10.6, ry: a * DEG })); });
          for (var i = 0; i < 6; i++) {
            var a = i * 60 * DEG;
            dp.push(part(cyl(0.9, 0.9, 10, 6), COLORS.white, { x: Math.cos(a) * 24, y: 15, z: Math.sin(a) * 24 }));
          }
          disc.add(mesh(dp));
          g.add(disc);
          animators.push(function (t) { disc.rotation.y = t / 1600; });
          addObject(o, g, [38, 38]);
        } else {
          p.push(part(box(10, 8, 10), COLORS.red, { y: 4 }));
          g.add(mesh(p));
          var plank = new THREE.Group();
          plank.position.y = 10;
          var pp = [part(box(104, 3, 12), COLORS.yellow)];
          [-44, 44].forEach(function (x) {
            pp.push(part(cyl(1, 1, 9, 6), COLORS.white, { x: x, y: 5.5 }));
            pp.push(part(box(3, 1.2, 12), COLORS.white, { x: x, y: 10 }));
          });
          plank.add(mesh(pp));
          g.add(plank);
          animators.push(function (t) { plank.rotation.z = Math.sin(t / 900) * 0.17; });
          addObject(o, g, [54, 12]);
        }
      },
    };

    mapa.objects.forEach(function (o) {
      if (builders[o.type]) builders[o.type](o);
    });

    // ------------------------------------------------------------------ árvores (instanciadas)
    var trees = mapa.trees;
    var trunkMesh = new THREE.InstancedMesh(cyl(1, 1.25, 1, 7), new THREE.MeshLambertMaterial({ color: COLORS.trunk, flatShading: true }), trees.length);
    var canopyMesh = new THREE.InstancedMesh(ico(1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), trees.length * 3);
    var treeData = [];
    trees.forEach(function (t, i) {
      var r = t.r;
      var x = t.x - W / 2, z = t.y - H / 2;
      var h = r * 0.95;
      var tr = rng(i * 97 + 11);
      var col = new THREE.Color(CANOPY[Math.floor(tr() * CANOPY.length)]);
      var blobs = [
        { x: 0, y: h + r * 0.45, z: 0, s: r * 0.8 },
        { x: r * (0.35 + tr() * 0.2), y: h + r * 0.2, z: r * (tr() * 0.5 - 0.25), s: r * 0.55 },
        { x: -r * (0.35 + tr() * 0.2), y: h + r * 0.25, z: r * (tr() * 0.5 - 0.25), s: r * 0.55 },
      ];
      treeData.push({ x: x, z: z, h: h, tw: r * 0.12, blobs: blobs, dist: Math.hypot(t.x - 560, t.y - 430) });
      blobs.forEach(function (b, k) {
        var c = col.clone().offsetHSL(0, 0, (k === 0 ? 0.02 : -0.03) + (tr() - 0.5) * 0.04);
        canopyMesh.setColorAt(i * 3 + k, c);
      });
      shadow(x, z, r * 0.95, r * 0.9, 0);
    });
    canopyMesh.instanceColor.needsUpdate = true;
    root.add(trunkMesh);
    root.add(canopyMesh);

    function setTreeGrowth(fn) {
      treeData.forEach(function (td, i) {
        var g = Math.max(0.001, fn(td));
        tmpPos.set(td.x, td.h * g / 2, td.z);
        tmpQuat.identity();
        tmpScale.set(td.tw, td.h * g, td.tw);
        tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
        trunkMesh.setMatrixAt(i, tmpMatrix);
        td.blobs.forEach(function (b, k) {
          tmpPos.set(td.x + b.x * g, b.y * g, td.z + b.z * g);
          tmpScale.setScalar(b.s * g);
          tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
          canopyMesh.setMatrixAt(i * 3 + k, tmpMatrix);
        });
      });
      trunkMesh.instanceMatrix.needsUpdate = true;
      canopyMesh.instanceMatrix.needsUpdate = true;
    }
    trunkMesh.frustumCulled = false;
    canopyMesh.frustumCulled = false;
    setTreeGrowth(function () { return 1; });

    // ------------------------------------------------------------------ sombras (uma malha só)
    var shadowMesh = new THREE.Mesh(
      mergeGeometries(shadowGeos.map(function (g) { if (g.attributes.color) g.deleteAttribute('color'); return g; }), false),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
    );
    shadowMesh.renderOrder = -1;
    root.add(shadowMesh);

    // ------------------------------------------------------------------ luz (presa à praça)
    var hemi = new THREE.HemisphereLight('#ffffff', '#6d8f4e', 2.1);
    root.add(hemi);
    var sun = new THREE.DirectionalLight('#fff4dd', 2.4);
    sun.position.set(-320, 620, -260);
    root.add(sun);
    root.add(sun.target);

    // ------------------------------------------------------------------ centro e topo de cada objeto
    root.updateMatrixWorld(true);
    var bbox = new THREE.Box3();
    Object.keys(objects).forEach(function (id) {
      var g = objects[id];
      bbox.setFromObject(g);
      var c = new THREE.Vector3();
      bbox.getCenter(c);
      g.userData.center = new THREE.Vector3(c.x, 0, c.z);
      g.userData.top = bbox.max.y;
    });

    // ------------------------------------------------------------------ pins: hastes e pulsos no chão
    var pinParts = {};
    var pingRings = [];
    var ringGeo = new THREE.RingGeometry(9, 13, 36);
    ringGeo.rotateX(-Math.PI / 2);

    function setPins(list) {
      var keep = {};
      list.forEach(function (pin, idx) {
        keep[pin.id] = true;
        var obj = objects[pin.obj];
        if (!obj) return;
        var color = COLORS[pin.kind] || '#ffffff';
        var entry = pinParts[pin.id];
        if (!entry) {
          var lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
          var line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.95, depthTest: false }));
          line.renderOrder = 5;
          var ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
          ring.renderOrder = 4;
          root.add(line);
          root.add(ring);
          entry = pinParts[pin.id] = { line: line, ring: ring, phase: (idx * 0.37) % 1 };
        }
        entry.obj = pin.obj;
        entry.line.material.color.set(color);
        entry.ring.material.color.set(color);
        var c = obj.userData.center, top = obj.userData.top;
        var pos = entry.line.geometry.attributes.position;
        pos.setXYZ(0, c.x, top + 2, c.z);
        pos.setXYZ(1, c.x, PIN_H, c.z);
        pos.needsUpdate = true;
        entry.line.geometry.computeBoundingSphere();
        entry.ring.position.set(c.x, 1.2, c.z);
      });
      Object.keys(pinParts).forEach(function (id) {
        if (keep[id]) return;
        root.remove(pinParts[id].line);
        root.remove(pinParts[id].ring);
        pinParts[id].line.geometry.dispose();
        delete pinParts[id];
      });
    }

    function pinLocalPosition(objId, out) {
      var obj = objects[objId];
      if (!obj) return null;
      var c = obj.userData.center;
      return (out || new THREE.Vector3()).set(c.x, PIN_H, c.z);
    }

    function ping(objId, kind) {
      var obj = objects[objId];
      if (!obj) return;
      var m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: COLORS[kind] || COLORS.denuncia, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(obj.userData.center.x, 1.6, obj.userData.center.z);
      m.renderOrder = 4;
      root.add(m);
      pingRings.push({ mesh: m, start: -1 });
    }

    // ------------------------------------------------------------------ seleção
    var selectedId = null;
    var selRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 48), new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
    selRing.rotation.x = -Math.PI / 2;
    selRing.visible = false;
    selRing.renderOrder = 6;
    root.add(selRing);

    function setSelected(objId) {
      if (selectedId && objects[selectedId]) {
        objects[selectedId].traverse(function (m) { if (m.isMesh && m.material.emissive) m.material.emissive.set('#000000'); });
      }
      selectedId = objId && objects[objId] ? objId : null;
      if (!selectedId) { selRing.visible = false; return; }
      var g = objects[selectedId];
      g.traverse(function (m) { if (m.isMesh && m.material.emissive) { m.material.emissive.set('#f59e0b'); m.material.emissiveIntensity = 0.35; } });
      var box3 = new THREE.Box3().setFromObject(g);
      var size = Math.max(box3.max.x - box3.min.x, box3.max.z - box3.min.z) * 0.62 + 8;
      selRing.scale.set(size, size, 1);
      selRing.position.set(g.userData.center.x, 1.8, g.userData.center.z);
      selRing.visible = true;
      g.userData.bounceAt = performance.now();
    }

    // ------------------------------------------------------------------ poste aceso / apagado (denúncia "Lâmpada apagada")
    function setLampOff(objId, off) {
      var g = objects[objId];
      var lamp = g && g.userData.lamp;
      if (!lamp || lamp.off === !!off) return;
      lamp.off = !!off;
      lamp.bulb.material.color.set(off ? '#6b7280' : '#fff1a8');
      lamp.glow.visible = !off;
    }

    // ------------------------------------------------------------------ toque: qual objeto foi tocado
    function pick(raycaster) {
      var hits = raycaster.intersectObjects(interactive, true);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object;
        while (o && !o.userData.objId) o = o.parent;
        if (o) return o.userData.objId;
      }
      return null;
    }

    // ------------------------------------------------------------------ "a praça brota do papel"
    var growStart = -1;
    function grow() { growStart = -2; }

    function growthAt(t, dist) {
      if (growStart < 0) return 1;
      return easeOutBack(clamp01((t - growStart - dist * 1.25) / 650));
    }

    function update(t) {
      if (growStart === -2) growStart = t;
      if (growStart >= 0) {
        var done = t - growStart > 2300;
        interactive.forEach(function (g) { g.scale.y = Math.max(0.001, done ? 1 : growthAt(t, g.userData.dist)); });
        setTreeGrowth(function (td) { return done ? 1 : growthAt(t, td.dist + 60); });
        if (done) growStart = -1;
      }
      animators.forEach(function (fn) { fn(t); });
      Object.keys(pinParts).forEach(function (id) {
        var e = pinParts[id];
        var k = ((t / 1900) + e.phase) % 1;
        var s = 1 + k * 1.8;
        e.ring.scale.set(s, 1, s);
        e.ring.material.opacity = (1 - k) * 0.8;
      });
      for (var i = pingRings.length - 1; i >= 0; i--) {
        var pr = pingRings[i];
        if (pr.start < 0) pr.start = t;
        var k2 = (t - pr.start) / 1400;
        if (k2 >= 1) { root.remove(pr.mesh); pr.mesh.material.dispose(); pingRings.splice(i, 1); continue; }
        var s2 = 1 + k2 * 7;
        pr.mesh.scale.set(s2, 1, s2);
        pr.mesh.material.opacity = (1 - k2) * 0.9;
      }
      if (selectedId && objects[selectedId]) {
        var g2 = objects[selectedId];
        var kb = clamp01((performance.now() - (g2.userData.bounceAt || 0)) / 500);
        var b = 1 + Math.sin(kb * Math.PI) * 0.18;
        if (growStart < 0) g2.scale.set(b, b, b);
        selRing.material.opacity = 0.6 + Math.sin(t / 220) * 0.35;
      }
      Object.keys(objects).forEach(function (id) {
        if (id !== selectedId && objects[id].scale.x !== 1 && growStart < 0) objects[id].scale.set(1, 1, 1);
      });
    }

    // ------------------------------------------------------------------ placa com o mapa (telão / sem câmera)
    function addBoard(texture) {
      var board = new THREE.Group();
      var slab = new THREE.Mesh(new THREE.BoxGeometry(W + 44, 10, H + 44), new THREE.MeshLambertMaterial({ color: '#f4f2ea' }));
      slab.position.y = -5.2;
      board.add(slab);
      var edge = new THREE.Mesh(new THREE.BoxGeometry(W + 52, 6, H + 52), new THREE.MeshLambertMaterial({ color: '#16481a' }));
      edge.position.y = -12;
      board.add(edge);
      var map = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: texture, color: '#f2f2f2' }));
      map.rotation.x = -Math.PI / 2;
      map.position.y = 0.05;
      board.add(map);
      var under = new THREE.Mesh(new THREE.PlaneGeometry(W + 380, H + 380), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 }));
      under.rotation.x = -Math.PI / 2;
      under.position.y = -15.5;
      board.add(under);
      root.add(board);
      return board;
    }

    return {
      root: root,
      objects: objects,
      interactive: interactive,
      setPins: setPins,
      pinLocalPosition: pinLocalPosition,
      ping: ping,
      setSelected: setSelected,
      setLampOff: setLampOff,
      pick: pick,
      grow: grow,
      update: update,
      addBoard: addBoard,
      size: { w: W, h: H, pinHeight: PIN_H },
      colors: COLORS,
    };
  }

  window.PracaScene = { build: build };
})();
