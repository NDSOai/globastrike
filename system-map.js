// ============================================================================
// GLOBASTRIKE TELEMETRY — FULLSCREEN 3D HOLOGRAPHIC SOLAR SYSTEM & PLANET MAP
// Interactive 3D perspective camera (drag to orbit, scroll/pinch to zoom):
// - Solar System Hologram: 3D orbits, inclined planes, glowing holographic
//   planets, arching 3D interplanetary flight paths, strike beacons & ship pin.
// - Click any planet -> 3D Planet Hologram: rotating wireframe/rim-lit 3D
//   planet globe, 3D inclined moon orbits, 3D rings, 3D flight trail & strikes!
// ============================================================================
(() => {
  'use strict';

  const overlay   = document.getElementById('systemMapOverlay');
  const canvas    = document.getElementById('systemMapCanvas');
  const titleEl   = document.getElementById('sysMapTitle');
  const subEl     = document.getElementById('sysMapSub');
  const btnBack   = document.getElementById('btnSysMapBack');
  const btnSelect = document.getElementById('btnSysMapSelect');
  const btnClose  = document.getElementById('btnSysMapClose');
  const hoverTip  = document.getElementById('sysMapHoverTip');

  if (!overlay || !canvas) return;
  const ctx = canvas.getContext('2d');

  let open = false;
  let mapMode = 'map'; // 'map' = Telemetry System Map | 'pick' = Target World Picker
  let rafId = 0;
  let focusedBodyKey = null;
  let w = 1280, h = 800, dpr = 1;
  let hitNodes = [];
  let hoveredKey = null;

  // Interactive 3D holographic orbit camera
  let camYaw = 0.55, camPitch = 0.62, camZoom = 1.0;
  let tgtYaw = 0.55, tgtPitch = 0.62, tgtZoom = 1.0;
  let dragging = false, dragMoved = 0, lastX = 0, lastY = 0;
  let activePointers = new Map();
  let pinchStartDist = 0, pinchStartZoom = 1.0;

  function resize() {
    dpr = Math.min(1.25, window.devicePixelRatio || 1);
    w = Math.max(320, window.innerWidth);
    h = Math.max(320, window.innerHeight);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }

  function setView(bodyKey) {
    focusedBodyKey = bodyKey || null;
    btnBack?.classList.toggle('hidden', !focusedBodyKey);
    if (btnSelect) {
      const data = window.__globastrikeGetMapData?.();
      const isCur = !!(data && focusedBodyKey && data.currentBodyKey === focusedBodyKey);
      btnSelect.classList.toggle('hidden', !focusedBodyKey || isCur);
    }
    hoveredKey = null;
    hoverTip?.classList.add('hidden');
    tgtZoom = 1.0;
    tgtPitch = focusedBodyKey ? 0.46 : 0.62;
    updateHeader();
  }

  function updateHeader() {
    const data = window.__globastrikeGetMapData?.();
    if (!data) return;
    if (!focusedBodyKey) {
      if (titleEl) titleEl.textContent = mapMode === 'pick' ? 'Target World' : 'System Map';
      if (mapMode === 'pick') {
        if (subEl) subEl.textContent = 'Select any planet or moon to visit';
      } else {
        const legCount = data.legs.length;
        const totalStrikes = data.bodies.reduce((sum, b) => sum + (b.sites ? b.sites.length : 0), 0);
        if (subEl) subEl.textContent = `${totalStrikes} strike${totalStrikes === 1 ? '' : 's'} · ${legCount} transit${legCount === 1 ? '' : 's'}`;
      }
    } else {
      const b = data.bodies.find(x => x.key === focusedBodyKey);
      if (b) {
        const moons = data.bodies.filter(x => x.parent === b.key);
        if (titleEl) titleEl.textContent = mapMode === 'pick' ? `Target World · ${b.name}` : `${b.name} System`;
        if (btnSelect) btnSelect.textContent = `Select ${b.name}`;
        if (subEl) {
          if (mapMode === 'pick') {
            subEl.textContent = moons.length > 0 ? `Click ${b.name} or any of its ${moons.length} moons` : b.subtitle;
          } else {
            const mStr = moons.length > 0 ? `${moons.length} moon${moons.length === 1 ? '' : 's'}` : b.subtitle;
            const sStr = `${b.sites.length} strike${b.sites.length === 1 ? '' : 's'}`;
            const fStr = b.flightPath.length > 1 ? `${b.flightPath.length} flight pts` : 'no flight log';
            subEl.textContent = `${mStr} · ${sStr} · ${fStr}`;
          }
        }
      }
    }
  }

  // 3D Perspective Hologram Projection (world unit radius ~1.25 fits cleanly in viewport)
  function getCamParams() {
    const camDist = 3.55 / Math.max(0.42, Math.min(3.2, camZoom));
    const focal = Math.min(w, h) * 1.16;
    return { camYaw, camPitch, camDist, focal, cx: w * 0.5, cyS: h * 0.52 };
  }

  function makeProjector() {
    const { camDist, focal, cx, cyS } = getCamParams();
    const cy = Math.cos(camYaw), sy = Math.sin(camYaw);
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    return (x, y, z) => {
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const depth = camDist + z2;
      if (depth < 0.25) return null;
      const sc = focal / depth;
      return { sx: cx + x1 * sc, sy: cyS - y2 * sc, z: z2, sc, depth };
    };
  }

  const _hexRgbCache = new Map();
  const _defaultRgb = [0.47, 0.88, 1.0];
  function hexToRgb01(hex) {
    if (!hex || hex[0] !== '#') return _defaultRgb;
    let c = _hexRgbCache.get(hex);
    if (c) return c;
    const n = parseInt(hex.slice(1), 16);
    if (Number.isNaN(n)) return _defaultRgb;
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    _hexRgbCache.set(hex, c);
    return c;
  }

  // ---- Lazy Low-Detail WebGL2 3D Holographic Planet & Ring Renderer (real 3D meshes + hardware Z-buffer + scanlines!) ----
  let holoGL = null;
  function initHoloGL() {
    if (holoGL) return holoGL;
    const glCanvas = document.createElement('canvas');
    const gl = glCanvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, depth: true });
    if (!gl) return null;

    const VS = `#version 300 es
      precision highp float;
      layout(location = 0) in vec3 aPos;
      layout(location = 1) in vec3 aNorm;
      uniform vec3 uPos;
      uniform float uRadius;
      uniform float uSpin;
      uniform float uTilt;
      uniform vec4 uCam;  // yaw, pitch, camDist, focal
      uniform vec4 uView; // w, h, cx, cyS
      out vec3 vLocal;
      out vec3 vWorldN;
      out vec3 vViewDir;
      void main() {
        float cs = cos(uSpin), ss = sin(uSpin);
        vec3 pS = vec3(aPos.x * cs - aPos.z * ss, aPos.y, aPos.x * ss + aPos.z * cs);
        vec3 nS = vec3(aNorm.x * cs - aNorm.z * ss, aNorm.y, aNorm.x * ss + aNorm.z * cs);
        float ct = cos(uTilt), st = sin(uTilt);
        vec3 pT = vec3(pS.x, pS.y * ct - pS.z * st, pS.y * st + pS.z * ct);
        vec3 nT = vec3(nS.x, nS.y * ct - nS.z * st, nS.y * st + nS.z * ct);
        vec3 wp = uPos + pT * uRadius;

        float cy = cos(uCam.x), sy = sin(uCam.x);
        float cp = cos(uCam.y), sp = sin(uCam.y);
        float x1 = wp.x * cy - wp.z * sy;
        float z1 = wp.x * sy + wp.z * cy;
        float y2 = wp.y * cp - z1 * sp;
        float z2 = wp.y * sp + z1 * cp;
        float depth = max(0.25, uCam.z + z2);
        float sc = uCam.w / depth;
        float sx = uView.z + x1 * sc;
        float syS = uView.w - y2 * sc;
        float ndcX = (sx / uView.x) * 2.0 - 1.0;
        float ndcY = 1.0 - (syS / uView.y) * 2.0;
        float ndcZ = clamp((depth - 0.25) / 14.0, 0.0, 1.0) * 2.0 - 1.0;

        vLocal = aPos;
        vWorldN = normalize(nT);
        // Exact world-space vector from object toward camera (inverse of yaw/pitch rotation of (0,0,-1))
        vViewDir = normalize(vec3(-sy * cp, -sp, -cy * cp));
        // Multiply by depth for true hardware perspective-correct interpolation of vLocal & vWorldN!
        gl_Position = vec4(ndcX * depth, ndcY * depth, ndcZ * depth, depth);
      }
    `;

    const FS = `#version 300 es
      precision highp float;
      in vec3 vLocal;
      in vec3 vWorldN;
      in vec3 vViewDir;
      uniform vec3 uColor;
      uniform vec3 uLightDir;
      uniform float uTime;
      uniform int uStyle; // 0=Sun, 1=Earth, 2=Gas/Ice Bands, 3=Rocky/Moon/Mars, 4=Ring
      uniform float uHover;
      out vec4 fragColor;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        return 0.58 * noise3(p) + 0.28 * noise3(p * 2.15 + 3.1) + 0.14 * noise3(p * 4.4 - 1.7);
      }

      void main() {
        float scan = 0.78 + 0.22 * sin(gl_FragCoord.y * 1.85 - uTime * 7.5);
        vec3 baseTint = uColor;
        vec3 hiTint = mix(uColor, vec3(1.0), 0.48);

        if (uStyle == 4) {
          // Real 3D Holographic Ring Disc (with subtle concentric ring bands + scanlines!)
          float rr = length(vLocal.xz);
          float bands = 0.55 + 0.45 * sin(rr * 24.0) * cos(rr * 11.0);
          float edgeFade = smoothstep(1.22, 1.38, rr) * (1.0 - smoothstep(2.05, 2.28, rr));
          float a = edgeFade * (0.28 + 0.34 * bands) * scan;
          if (a < 0.01) discard;
          vec3 rc = mix(baseTint, hiTint, bands * 0.6) * (0.85 + uHover * 0.25);
          fragColor = vec4(rc * a, a);
          return;
        }

        vec3 N = normalize(vWorldN);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        float ndv = max(0.0, dot(N, V));
        float ndl = max(0.0, dot(N, L));
        float wrap = clamp((dot(N, L) + 0.28) / 1.28, 0.0, 1.0);
        vec3 d = normalize(vLocal);

        // Low-detail procedural surface features watered down into monochrome hologram tint
        float feat = 0.5;
        if (uStyle == 0) {
          // Sun: boiling plasma granulation (opaque so orbits behind the Sun never bleed through!)
          feat = fbm(d * 5.2 + vec3(uTime * 0.18, -uTime * 0.12, uTime * 0.14));
          vec3 c = mix(baseTint * 0.85, vec3(1.0, 0.98, 0.86), 0.38 + feat * 0.52) * scan;
          fragColor = vec4(c, 1.0);
          return;
        } else if (uStyle == 1) {
          // Earth: low-detail continents & oceans
          float h = fbm(d * 2.3 + vec3(1.3, -0.7, 2.1));
          float land = smoothstep(0.49, 0.55, h);
          float poles = smoothstep(0.76, 0.90, abs(d.y));
          feat = mix(0.28, 0.88, land) + poles * 0.25;
        } else if (uStyle == 2) {
          // Gas / Ice Giants: equatorial bands & subtle storm shear
          float warp = (noise3(d * 4.0) - 0.5) * 0.35;
          feat = 0.35 + 0.55 * (0.5 + 0.5 * sin((d.y + warp) * 16.0)) * (0.75 + 0.25 * noise3(d * 7.0));
        } else {
          // Rocky planets / Moons / Dwarfs: highland & mare basins
          feat = 0.32 + 0.65 * fbm(d * 3.6 + vec3(0.4, 1.8, -0.9));
        }

        // Pure 3D holographic directional lighting (opaque alpha=1.0 so orbit rings NEVER show through planets, ZERO outlines!)
        float shade = 0.14 + 0.96 * wrap;
        float limbSoft = 0.62 + 0.38 * pow(ndv, 0.45);
        vec3 col = mix(baseTint * 0.48, hiTint, clamp(feat, 0.0, 1.0)) * shade * limbSoft * (0.95 + uHover * 0.28) * scan;
        fragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('HoloMap shader error:', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VS);
    const fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

    // Build low-detail 24x16 3D UV-sphere mesh
    const sV = [], sI = [];
    const latN = 16, lonN = 24;
    for (let y = 0; y <= latN; y++) {
      const v = y / latN, phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let x = 0; x <= lonN; x++) {
        const u = x / lonN, th = u * Math.PI * 2;
        const nx = Math.cos(th) * sp, ny = cp, nz = Math.sin(th) * sp;
        sV.push(nx, ny, nz, nx, ny, nz);
      }
    }
    for (let y = 0; y < latN; y++) {
      for (let x = 0; x < lonN; x++) {
        const a = y * (lonN + 1) + x, b = a + lonN + 1;
        // Outward-facing CCW winding in screen NDC so gl.cullFace(gl.BACK) culls the back hemisphere, never the front!
        sI.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const mkVao = (verts, idxs) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxs), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: idxs.length };
    };
    const sphere = mkVao(sV, sI);

    // Build low-detail 3D ring annulus mesh (r = 1.22..2.28 in XZ plane)
    const rV = [], rI = [];
    const rSeg = 40;
    for (let i = 0; i <= rSeg; i++) {
      const a = (i / rSeg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      rV.push(ca * 1.22, 0, sa * 1.22, 0, 1, 0);
      rV.push(ca * 2.28, 0, sa * 2.28, 0, 1, 0);
    }
    for (let i = 0; i < rSeg; i++) {
      const k = i * 2;
      rI.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const ring = mkVao(rV, rI);

    const loc = (n) => gl.getUniformLocation(prog, n);
    holoGL = {
      canvas: glCanvas, gl, prog, sphere, ring,
      uPos: loc('uPos'), uRadius: loc('uRadius'), uSpin: loc('uSpin'), uTilt: loc('uTilt'),
      uCam: loc('uCam'), uView: loc('uView'), uColor: loc('uColor'), uLightDir: loc('uLightDir'),
      uTime: loc('uTime'), uStyle: loc('uStyle'), uHover: loc('uHover')
    };
    return holoGL;
  }

  function bodyHoloStyle(b) {
    if (!b) return 3;
    if (b.key === 'sun') return 0;
    if (b.key === 'earth') return 1;
    if (b.kind === 'gas-giant' || b.kind === 'ice-giant') return 2;
    return 3;
  }

  function renderHoloModels3D(items, nowSec) {
    const hg = initHoloGL();
    if (!hg || !items || items.length === 0) return;
    const { canvas: gc, gl } = hg;
    const tw = Math.floor(w * dpr), th = Math.floor(h * dpr);
    if (gc.width !== tw || gc.height !== th) { gc.width = tw; gc.height = th; }
    gl.viewport(0, 0, tw, th);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(hg.prog);

    const cp = getCamParams();
    gl.uniform4f(hg.uCam, cp.camYaw, cp.camPitch, cp.camDist, cp.focal);
    gl.uniform4f(hg.uView, w, h, cp.cx, cp.cyS);
    gl.uniform1f(hg.uTime, nowSec);

    // 1. Draw all opaque/translucent 3D spheres with depth write ON so rings & moons occlude cleanly!
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.bindVertexArray(hg.sphere.vao);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const [cr, cg, cb] = it.isSun ? [1.0, 0.86, 0.34] : hexToRgb01(it.color);
      gl.uniform3f(hg.uPos, it.x, it.y, it.z);
      gl.uniform1f(hg.uRadius, it.r);
      gl.uniform1f(hg.uSpin, it.spin);
      gl.uniform1f(hg.uTilt, it.tilt || 0);
      gl.uniform3f(hg.uColor, cr, cg, cb);
      gl.uniform3f(hg.uLightDir, it.lx, it.ly, it.lz);
      gl.uniform1i(hg.uStyle, it.style);
      gl.uniform1f(hg.uHover, it.isHov ? 1.0 : 0.0);
      gl.drawElements(gl.TRIANGLES, hg.sphere.count, gl.UNSIGNED_SHORT, 0);
    }

    // 2. Draw all 3D rings with depth test ON & depth write OFF (back half automatically hidden behind sphere!)
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(hg.ring.vao);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.hasRings) continue;
      const [cr, cg, cb] = it.ringCol || [0.92, 0.86, 0.68];
      gl.uniform3f(hg.uPos, it.x, it.y, it.z);
      gl.uniform1f(hg.uRadius, it.r);
      gl.uniform1f(hg.uSpin, 0);
      gl.uniform1f(hg.uTilt, it.ringTilt || 0.46);
      gl.uniform3f(hg.uColor, cr, cg, cb);
      gl.uniform3f(hg.uLightDir, it.lx, it.ly, it.lz);
      gl.uniform1i(hg.uStyle, 4);
      gl.uniform1f(hg.uHover, it.isHov ? 1.0 : 0.0);
      gl.drawElements(gl.TRIANGLES, hg.ring.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);

    // Composite real 3D WebGL2 hologram models cleanly onto the 2D map canvas!
    ctx.drawImage(gc, 0, 0, w, h);
  }

  // Exact J2000 3D Heliocentric Cartesian formula (100% identical to sim.js getSolarNavBeacons!)
  function orbitalPos3D(rad, orbitAng, inclDeg, nodeDeg) {
    const inclRad = (inclDeg || 0) * (Math.PI / 180);
    const nodeRad = (nodeDeg || 0) * (Math.PI / 180);
    const u = orbitAng - nodeRad, cu = Math.cos(u), su = Math.sin(u);
    const ci = Math.cos(inclRad), cn = Math.cos(nodeRad), sn = Math.sin(nodeRad);
    return [
      rad * (cn * cu - sn * su * ci),
      rad * (su * Math.sin(inclRad)),
      rad * (sn * cu + cn * su * ci)
    ];
  }

  // Draw a true 3D J2000 inclined orbit in space (uses exact inclDeg + nodeDeg!)
  function drawOrbit3D(proj, rad, inclDeg, nodeDeg, strokeStyle, lineWidth, dashed = false, segs = 72) {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([4, 5]);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const [wx, wy, wz] = orbitalPos3D(rad, a, inclDeg, nodeDeg);
      const p = proj(wx, wy, wz);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.sx, p.sy); started = true; }
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Draw holographic 3D polar deck grid on the ecliptic plane (y = 0)
  function drawHoloGrid(proj, maxR) {
    ctx.save();
    for (let r = 0.25; r <= 1.05; r += 0.25) {
      drawOrbit3D(proj, maxR * r, 0, 0, 'rgba(84, 212, 255, 0.065)', 0.85, false, 64);
    }
    ctx.strokeStyle = 'rgba(84, 212, 255, 0.065)';
    ctx.lineWidth = 0.85;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p0 = proj(0, 0, 0);
      const p1 = proj(Math.cos(a) * maxR * 1.08, 0, Math.sin(a) * maxR * 1.08);
      if (p0 && p1) {
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Draw a glowing 3D holographic wireframe + translucent sphere globe with subtle scanlines!
  function drawHoloGlobe3D(proj, radius, tintHex, spin) {
    const pC = proj(0, 0, 0);
    if (!pC) return;
    const rPx = radius * pC.sc;
    const [r0, g0, b0] = hexToRgb(tintHex);
    const hiR = Math.min(255, Math.round(r0 + (255 - r0) * 0.55));
    const hiG = Math.min(255, Math.round(g0 + (255 - g0) * 0.55));
    const hiB = Math.min(255, Math.round(b0 + (255 - b0) * 0.55));

    // Pure 3D directional spherical lighting (no bright rim outline at edge!)
    const g = ctx.createRadialGradient(pC.sx - rPx * 0.32, pC.sy - rPx * 0.32, rPx * 0.06, pC.sx, pC.sy, rPx);
    g.addColorStop(0.0, `rgba(${hiR}, ${hiG}, ${hiB}, 0.50)`);
    g.addColorStop(0.55, `rgba(${r0}, ${g0}, ${b0}, 0.30)`);
    g.addColorStop(0.88, `rgba(${Math.round(r0 * 0.42)}, ${Math.round(g0 * 0.42)}, ${Math.round(b0 * 0.42)}, 0.20)`);
    g.addColorStop(1.0, `rgba(${Math.round(r0 * 0.30)}, ${Math.round(g0 * 0.30)}, ${Math.round(b0 * 0.30)}, 0.06)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pC.sx, pC.sy, rPx, 0, Math.PI * 2);
    ctx.fill();

    // 3D Latitude wireframe rings
    ctx.strokeStyle = `rgba(${hiR}, ${hiG}, ${hiB}, 0.26)`;
    ctx.lineWidth = 0.85;
    for (let li = -2; li <= 2; li++) {
      const lat = (li / 3) * (Math.PI * 0.45);
      const yL = Math.sin(lat) * radius;
      const rL = Math.cos(lat) * radius;
      ctx.beginPath();
      let st = false;
      for (let s = 0; s <= 40; s++) {
        const a = (s / 40) * Math.PI * 2;
        const p = proj(Math.cos(a) * rL, yL, Math.sin(a) * rL);
        if (!p || p.z > pC.z + radius * 0.35) { st = false; continue; }
        if (!st) { ctx.moveTo(p.sx, p.sy); st = true; }
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    // 3D Longitude meridians
    for (let mi = 0; mi < 6; mi++) {
      const lon = (mi / 6) * Math.PI + spin;
      const cl = Math.cos(lon), sl = Math.sin(lon);
      ctx.beginPath();
      let st = false;
      for (let s = 0; s <= 36; s++) {
        const phi = (s / 36) * Math.PI * 2;
        const x = Math.cos(phi) * cl * radius;
        const y = Math.sin(phi) * radius;
        const z = Math.cos(phi) * sl * radius;
        const p = proj(x, y, z);
        if (!p || p.z > pC.z + radius * 0.35) { st = false; continue; }
        if (!st) { ctx.moveTo(p.sx, p.sy); st = true; }
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    // Subtle cheap drifting holographic scanlines clipped to globe silhouette
    ctx.save();
    ctx.beginPath();
    ctx.arc(pC.sx, pC.sy, rPx, 0, Math.PI * 2);
    ctx.clip();
    const step = 3.2;
    const phase = (spin * 26) % step;
    ctx.fillStyle = 'rgba(4, 14, 24, 0.28)';
    for (let y = pC.sy - rPx + phase; y <= pC.sy + rPx; y += step) {
      ctx.fillRect(pC.sx - rPx, y, rPx * 2, 1.0);
    }
    ctx.restore();
  }

  function drawSolarSystem3D(data, proj, nowSec) {
    hitNodes = [];

    const majors = data.bodies.filter(b => !b.parent);
    const posByKey = Object.create(null);

    // Power-law AU spacing (au^0.54): preserves the true Solar System layout — compact inner rocky worlds (0.4-1.5 AU),
    // clean Asteroid Belt gap (2.4-2.8 AU), and progressively wider spacing out through Jupiter, Saturn, Uranus, Neptune & Pluto/Eris!
    const auTo3D = (au) => {
      if (au <= 0.01) return 0;
      const t = Math.pow(au, 0.54) / Math.pow(42.0, 0.54);
      return 0.145 + t * 1.15;
    };

    // Visually proportional radius scale (Sun huge, Jupiter/Saturn large, Uranus/Neptune mid, Earth/Venus rocky, belt dwarfs petite!)
    const bodyMapRadius = (b, sc) => {
      const rKm = b.radiusKm || 6371;
      if (b.key === 'sun') return Math.max(24, 0.098 * sc);
      const isBelt = b.key === 'ceres' || b.key === 'vesta' || b.key === 'pallas';
      const worldR = isBelt
        ? (0.0058 + Math.min(0.0024, (rKm / 500) * 0.0022))
        : (0.0068 + Math.pow(rKm / 69911, 0.36) * 0.042);
      const minPx = isBelt ? 2.6 : (b.kind === 'dwarf' ? 3.4 : (b.kind === 'gas-giant' ? 10.5 : (b.kind === 'ice-giant' ? 7.5 : 4.2)));
      return Math.max(minPx, worldR * sc);
    };

    const curBodyObj = data.bodies.find(b => b.key === data.currentBodyKey);
    const shipMajorKey = curBodyObj ? (curBodyObj.parent || curBodyObj.key) : 'earth';

    // 1. True J2000 3D Inclined Orbits & Planet World Coords (100% synced with sim.js live sky!)
    const renderList = [];
    for (let i = 0; i < majors.length; i++) {
      const b = majors[i];
      const rad = auTo3D(b.orbitAU);
      const inclDeg = b.inclDeg || 0;
      const nodeDeg = b.nodeDeg || 0;
      if (rad > 0) {
        drawOrbit3D(
          proj, rad, inclDeg, nodeDeg,
          b.key === shipMajorKey ? 'rgba(116, 236, 255, 0.22)' : 'rgba(110, 214, 255, 0.08)',
          b.key === shipMajorKey ? 1.1 : 0.8,
          false
        );
      }
      // Exact Kepler's 3rd Law angular velocity (Earth = 1.991e-7 rad/s) driven by authoritative SI physTime!
      const ang = b.orbitAng + (b.orbitAU > 0 ? (data.physTime || 0) * (1.991e-7 / Math.pow(b.orbitAU, 1.5)) : 0);
      const [lx, wy, wz] = orbitalPos3D(rad, ang, inclDeg, nodeDeg);
      const p = proj(lx, wy, wz);
      posByKey[b.key] = { x: lx, y: wy, z: wz, p, b };
      if (p) renderList.push({ b, x: lx, y: wy, z: wz, p });
    }

    // 2. 3D Arching Interplanetary Flight Path Trajectories!
    if (data.legs && data.legs.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(104, 240, 255, 0.85)';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 4]);
      for (let i = 0; i < data.legs.length; i++) {
        const leg = data.legs[i];
        const fObj = data.bodies.find(x => x.key === leg.from);
        const tObj = data.bodies.find(x => x.key === leg.to);
        const pA = posByKey[fObj ? (fObj.parent || fObj.key) : leg.from];
        const pB = posByKey[tObj ? (tObj.parent || tObj.key) : leg.to];
        if (!pA || !pB || pA === pB) continue;
        const arcH = 0.14 + 0.16 * Math.hypot(pB.x - pA.x, pB.z - pA.z);
        ctx.beginPath();
        let st = false;
        for (let s = 0; s <= 28; s++) {
          const u = s / 28;
          const x = pA.x + (pB.x - pA.x) * u;
          const z = pA.z + (pB.z - pA.z) * u;
          const y = pA.y + (pB.y - pA.y) * u + Math.sin(u * Math.PI) * arcH;
          const pp = proj(x, y, z);
          if (!pp) { st = false; continue; }
          if (!st) { ctx.moveTo(pp.sx, pp.sy); st = true; }
          else ctx.lineTo(pp.sx, pp.sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Render REAL Low-Detail 3D WebGL2 Holographic Planet Models + Hardware-Depth 3D Rings!
    renderList.sort((a, b) => b.p.depth - a.p.depth);
    const glItems = [];
    for (let i = 0; i < renderList.length; i++) {
      const { b, x, y, z, p } = renderList[i];
      const isSun = b.key === 'sun';
      const dotR = bodyMapRadius(b, p.sc);
      const effWorldR = dotR / Math.max(1, p.sc);
      const isHov = hoveredKey === b.key;
      const dSun = Math.hypot(x, y, z) || 1;
      glItems.push({
        x, y, z, r: effWorldR,
        color: b.navColor, isSun,
        style: bodyHoloStyle(b),
        spin: nowSec * (isSun ? 0.14 : 0.42) + i * 0.8,
        tilt: b.key === 'uranus' ? 1.46 : (b.key === 'saturn' ? 0.46 : 0.22),
        lx: isSun ? 0 : (-x / dSun), ly: isSun ? 1 : (-y / dSun), lz: isSun ? 0 : (-z / dSun),
        hasRings: !isSun && !!b.hasRings,
        ringTilt: b.key === 'uranus' ? 1.46 : 0.46,
        ringCol: b.key === 'uranus' ? [0.54, 0.88, 0.96] : [0.94, 0.86, 0.68],
        isHov
      });
    }
    renderHoloModels3D(glItems, nowSec);

    // 4. Crisp 2D Labels, Strike Beacons & Active Ship Pulse over the 3D Hologram Globes
    for (let i = 0; i < renderList.length; i++) {
      const { b, p } = renderList[i];
      const isSun = b.key === 'sun';
      const dotR = bodyMapRadius(b, p.sc);
      const isHov = hoveredKey === b.key;
      const childMoons = data.bodies.filter(m => m.parent === b.key);
      const strikeCnt = b.sites.length + childMoons.reduce((s, m) => s + m.sites.length, 0);

      if (strikeCnt > 0) {
        ctx.fillStyle = '#ff7e52';
        ctx.beginPath();
        ctx.arc(p.sx + dotR + 3, p.sy - dotR - 2, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (b.key === shipMajorKey) {
        const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
        ctx.strokeStyle = `rgba(116, 250, 212, ${(0.5 + 0.45 * pulse).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, dotR + 7 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.font = `${isHov || b.key === shipMajorKey ? '600' : '500'} 10.5px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = isHov || b.key === shipMajorKey ? '#e8fbff' : 'rgba(180, 230, 255, 0.78)';
      ctx.fillText(b.name, p.sx, p.sy + dotR + 14);

      hitNodes.push({
        key: b.key, name: b.name, x: p.sx, y: p.sy, r: Math.max(16, dotR + 10),
        meta: `${b.subtitle} · ${childMoons.length} moon${childMoons.length === 1 ? '' : 's'} · ${strikeCnt} strike${strikeCnt === 1 ? '' : 's'}`
      });
    }
  }

  function drawPlanetDetail3D(data, proj, nowSec) {
    hitNodes = [];
    const b = data.bodies.find(x => x.key === focusedBodyKey);
    if (!b) { setView(null); return; }

    const moons = data.bodies.filter(x => x.parent === b.key);
    const hasMoons = moons.length > 0;
    const planetR = hasMoons ? 0.30 : 0.48;

    // 1. 3D Rings are now rendered as real depth-buffered WebGL2 meshes in renderHoloModels3D()!

    // 2. 3D Inclined Moon Orbits & Collect 3D WebGL2 Hologram Models (Main Planet + Rings + Moons!)
    const detailItems = [{
      x: 0, y: 0, z: 0, r: planetR,
      color: b.navColor || '#6ec6ff',
      isSun: b.key === 'sun',
      style: bodyHoloStyle(b),
      spin: nowSec * 0.22,
      tilt: b.key === 'uranus' ? 1.46 : (b.key === 'saturn' ? 0.46 : 0.22),
      lx: 0.65, ly: 0.45, lz: 0.62,
      hasRings: !!b.hasRings,
      ringTilt: b.key === 'uranus' ? 1.46 : 0.46,
      ringCol: b.key === 'uranus' ? [0.54, 0.88, 0.96] : [0.94, 0.86, 0.68],
      isHov: false
    }];
    const moonLabels = [];
    for (let i = 0; i < moons.length; i++) {
      const m = moons[i];
      const frac = (i + 1) / (moons.length + 0.35);
      const mOrbR = planetR * (b.hasRings ? 1.65 : 1.40) + frac * (0.98 - planetR * (b.hasRings ? 1.65 : 1.40));
      const mInclDeg = m.key === 'triton' ? 156.8 : (m.key === 'iapetus' ? 15.5 : (m.key === 'moon' ? 5.14 : (b.key === 'uranus' ? 84.0 : (4.0 + i * 2.5))));
      const mNodeDeg = i * 48.0;
      const isHov = hoveredKey === m.key;
      drawOrbit3D(proj, mOrbR, mInclDeg, mNodeDeg, isHov || data.currentBodyKey === m.key ? 'rgba(124, 240, 255, 0.26)' : 'rgba(116, 216, 255, 0.09)', isHov ? 1.15 : 0.8);

      const mOmega = m.key === 'moon' ? 2.6617e-6 : (m.key === 'phobos' ? 2.280e-4 : (m.key === 'triton' ? -1.237e-5 : (2.66e-6 * (1.8 / (1 + i * 0.45)))));
      const mAng = (i * 2.15 + 0.6) + (data.physTime || 0) * mOmega;
      const [lx, my, mz] = orbitalPos3D(mOrbR, mAng, mInclDeg, mNodeDeg);
      const pm = proj(lx, my, mz);
      if (pm) {
        const mR = Math.max(5.5, 0.024 * pm.sc);
        const effMoonR = mR / Math.max(1, pm.sc);
        detailItems.push({
          x: lx, y: my, z: mz, r: effMoonR,
          color: m.navColor || '#d4ecff', isSun: false, style: 3,
          spin: nowSec * 0.55 + i * 1.1, tilt: 0.1,
          lx: 0.65, ly: 0.45, lz: 0.62, hasRings: false, isHov
        });
        moonLabels.push({ m, pm, mR, isHov });
      }
    }

    // 3. Render REAL 3D WebGL2 Hologram Planet + Rings + Moons with Hardware Depth!
    renderHoloModels3D(detailItems, nowSec);

    // Allow clicking the central 3D planet itself in BOTH System Map & Target World modes to warp (with confirmation modal)!
    {
      const pCenter = proj(0, 0, 0);
      if (pCenter) {
        const isCurCenter = data.currentBodyKey === b.key;
        hitNodes.push({
          key: b.key, name: b.name, x: pCenter.sx, y: pCenter.sy,
          r: Math.max(24, planetR * pCenter.sc),
          meta: isCurCenter ? `Current World · ${b.name}` : `Click to warp to ${b.name}`,
          isDirectPick: true
        });
      }
    }

    // Draw Moon Labels, Strike Pins & Ship Pulse cleanly over the 3D Hologram Globes
    for (let i = 0; i < moonLabels.length; i++) {
      const { m, pm, mR, isHov } = moonLabels[i];
      if (m.sites.length > 0) {
        ctx.fillStyle = '#ff7e52';
        ctx.beginPath(); ctx.arc(pm.sx + mR + 3, pm.sy - mR - 2, 2.8, 0, Math.PI * 2); ctx.fill();
      }
      if (data.currentBodyKey === m.key) {
        ctx.strokeStyle = '#74f6ce'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(pm.sx, pm.sy, mR + 5, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isHov ? '#ffffff' : 'rgba(196, 238, 255, 0.82)';
      ctx.fillText(m.name, pm.sx, pm.sy + mR + 13);
      hitNodes.push({
        key: m.key, name: m.name, parent: b.key, x: pm.sx, y: pm.sy, r: Math.max(15, mR + 9),
        meta: `${m.subtitle} · ${m.sites.length} strike${m.sites.length === 1 ? '' : 's'} · Click to warp`
      });
    }

    // Helper: scale 3D body-local position into hologram coordinates (surface = planetR, orbit smoothly compressed outside)
    const toHolo3D = (vx, vy, vz) => {
      const r3 = Math.hypot(vx, vy, vz) || 1;
      const sc = r3 <= 1.02
        ? planetR * r3
        : planetR * (1.0 + Math.log(1 + (r3 - 1.0) * 1.35) * 0.52);
      const s = sc / r3;
      return [vx * s, vy * s, vz * s];
    };

    // 4. True 3D Player Flight Path Ribbon around & above this Planet!
    const fp = b.flightPath || [];
    if (fp.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(98, 240, 255, 0.90)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let st = false;
      for (let i = 0; i < fp.length; i++) {
        const [hx, hy, hz] = toHolo3D(fp[i][0], fp[i][1], fp[i][2]);
        const pp = proj(hx, hy, hz);
        if (!pp) { st = false; continue; }
        if (!st) { ctx.moveTo(pp.sx, pp.sy); st = true; }
        else ctx.lineTo(pp.sx, pp.sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. True 3D Surface Strike Pins (rising vertically off the planet surface normal!)
    for (let i = 0; i < b.sites.length; i++) {
      const s = b.sites[i];
      if (!s.dir) continue;
      const [bx, by, bz] = toHolo3D(s.dir[0], s.dir[1], s.dir[2]);
      const pBase = proj(bx, by, bz);
      const pTip  = proj(bx * 1.18, by * 1.18, bz * 1.18);
      if (!pBase || !pTip) continue;
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.2 + i);
      ctx.strokeStyle = `rgba(255, 134, 88, ${(0.65 + 0.30 * pulse).toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pBase.sx, pBase.sy); ctx.lineTo(pTip.sx, pTip.sy); ctx.stroke();
      ctx.fillStyle = '#ff8a5c';
      ctx.beginPath(); ctx.arc(pTip.sx, pTip.sy, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255, 150, 108, ${(0.45 + 0.40 * pulse).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(pTip.sx, pTip.sy, 5.5 + pulse * 2.5, 0, Math.PI * 2); ctx.stroke();
      ctx.font = '600 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd6c2';
      ctx.fillText(`#${i + 1}`, pTip.sx + 7, pTip.sy + 3);
    }

    // 6. Live 3D USC Gideus Ship Beacon
    if (data.currentBodyKey === b.key && data.inSurvey && data.shipPos) {
      const [ux, uy, uz] = toHolo3D(data.shipPos[0], data.shipPos[1], data.shipPos[2]);
      const pShip = proj(ux, uy, uz);
      if (pShip) {
        const pulse = 0.5 + 0.5 * Math.sin(nowSec * 5.5);
        ctx.fillStyle = '#74f6ce';
        ctx.beginPath(); ctx.arc(pShip.sx, pShip.sy, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(116, 250, 212, ${(0.45 + 0.45 * pulse).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(pShip.sx, pShip.sy, 8 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  let _lastMapFrameT = 0;
  function renderLoop(now) {
    if (!open) return;
    rafId = requestAnimationFrame(renderLoop);
    // Cap to ~60 FPS on 120Hz ProMotion displays + frame-rate-independent smooth damping!
    if (_lastMapFrameT && (now - _lastMapFrameT) < 15.0) return;
    const dtSec = _lastMapFrameT ? Math.min(0.05, (now - _lastMapFrameT) * 0.001) : 0.0167;
    _lastMapFrameT = now;
    const lerp = 1.0 - Math.exp(-dtSec * 9.0);
    if (!dragging) tgtYaw += 0.048 * dtSec;
    camYaw   += (tgtYaw - camYaw) * lerp;
    camPitch += (tgtPitch - camPitch) * lerp;
    camZoom  += (tgtZoom - camZoom) * lerp;

    const data = window.__globastrikeGetMapData?.();
    if (data) {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);
      const proj = makeProjector();
      if (!focusedBodyKey) drawSolarSystem3D(data, proj, now / 1000);
      else drawPlanetDetail3D(data, proj, now / 1000);
      ctx.restore();
    }
  }

  function pickNode(clientX, clientY) {
    let best = null, bestD = Infinity;
    for (let i = 0; i < hitNodes.length; i++) {
      const n = hitNodes[i];
      const d = Math.hypot(clientX - n.x, clientY - n.y);
      if (d <= n.r && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!open) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchStartZoom = tgtZoom;
      dragging = false;
      return;
    }
    dragging = true;
    dragMoved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!open) return;
    if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const curD = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      tgtZoom = Math.max(0.55, Math.min(2.4, pinchStartZoom * (curD / pinchStartDist)));
      return;
    }
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      dragMoved += Math.hypot(dx, dy);
      tgtYaw += dx * 0.0065;
      tgtPitch = Math.max(-1.25, Math.min(1.42, tgtPitch + dy * 0.0065));
      hoverTip?.classList.add('hidden');
      return;
    }
    const node = pickNode(e.clientX, e.clientY);
    hoveredKey = node ? node.key : null;
    canvas.style.cursor = node ? 'pointer' : 'grab';
    if (node && hoverTip) {
      hoverTip.textContent = `${node.name} — ${node.meta}`;
      hoverTip.style.left = `${Math.min(w - 220, Math.max(12, e.clientX + 14))}px`;
      hoverTip.style.top  = `${Math.max(60, e.clientY - 30)}px`;
      hoverTip.classList.remove('hidden');
    } else {
      hoverTip?.classList.add('hidden');
    }
  });

  // ---- Warp Confirmation Modal inside Solar System Map ----
  let pendingWarpKey = null;
  const confirmModal = document.createElement('div');
  confirmModal.id = 'sysMapConfirmModal';
  confirmModal.className = 'sysmap-confirm-modal hidden';
  confirmModal.innerHTML = `
    <div class="sysmap-confirm-card">
      <div class="sysmap-confirm-eyebrow">WARP NAVIGATION</div>
      <h3 id="sysMapConfirmTitle">Warp to Destination?</h3>
      <p id="sysMapConfirmDesc">Engage interplanetary warp transit to this world?</p>
      <div class="sysmap-confirm-actions">
        <button id="btnSysMapConfirmCancel" type="button" class="sysmap-btn-ghost">Cancel</button>
        <button id="btnSysMapConfirmGo" type="button" class="sysmap-btn-warp">Warp</button>
      </div>
    </div>`;
  overlay.appendChild(confirmModal);
  const confirmTitleEl = confirmModal.querySelector('#sysMapConfirmTitle');
  const confirmDescEl  = confirmModal.querySelector('#sysMapConfirmDesc');
  const btnConfirmCancel = confirmModal.querySelector('#btnSysMapConfirmCancel');
  const btnConfirmGo     = confirmModal.querySelector('#btnSysMapConfirmGo');

  function closeWarpConfirm() {
    pendingWarpKey = null;
    confirmModal.classList.add('hidden');
  }
  function requestWarpConfirm(destKey) {
    if (!destKey) return;
    const data = window.__globastrikeGetMapData?.();
    const curKey = data && (data.currentBodyKey || data.currentKey);
    if (destKey === curKey) {
      closeMap();
      return;
    }
    const bodyObj = data && data.bodies ? data.bodies.find(x => x.key === destKey) : null;
    const bName = bodyObj ? bodyObj.name : destKey.toUpperCase();
    pendingWarpKey = destKey;
    if (confirmTitleEl) confirmTitleEl.textContent = `Warp to ${bName}?`;
    if (confirmDescEl) confirmDescEl.textContent = `Engage warp transit to ${bName}?`;
    confirmModal.classList.remove('hidden');
  }
  btnConfirmCancel?.addEventListener('click', () => {
    window.__globastrikeSound?.playUiSound?.('cancel');
    closeWarpConfirm();
  });
  btnConfirmGo?.addEventListener('click', () => {
    const dest = pendingWarpKey;
    closeWarpConfirm();
    if (dest) {
      window.__globastrikeSound?.playUiSound?.('confirm');
      window.__globastrikeSelectBody?.(dest);
      closeMap();
    }
  });

  const endPtr = (e) => {
    activePointers.delete(e.pointerId);
    if (!dragging) return;
    dragging = false;
    if (!confirmModal.classList.contains('hidden')) return;
    if (dragMoved < 7 && e.type === 'pointerup') {
      const node = pickNode(e.clientX, e.clientY);
      if (node) {
        window.__globastrikeSound?.playUiSound?.('click');
        const data = window.__globastrikeGetMapData?.();
        const hasMoons = !!(data && data.bodies.some(x => x.parent === node.key));
        // Allow warping from ALL Solar System Maps (with confirmation modal before proceeding!)
        if (node.isDirectPick || focusedBodyKey === node.key || (focusedBodyKey && node.parent === focusedBodyKey) || (mapMode === 'pick' && !hasMoons)) {
          requestWarpConfirm(node.key);
          return;
        }
        setView(node.key);
      }
    }
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);

  canvas.addEventListener('wheel', (e) => {
    if (!open || !confirmModal.classList.contains('hidden')) return;
    e.preventDefault();
    tgtZoom = Math.max(0.55, Math.min(2.4, tgtZoom * (e.deltaY > 0 ? 0.90 : 1.11)));
  }, { passive: false });

  function openMap(initialBodyKey = null, mode = 'map') {
    if (open) return;
    open = true;
    mapMode = mode === 'pick' ? 'pick' : 'map';
    closeWarpConfirm();
    overlay.classList.remove('hidden');
    resize();
    setView(initialBodyKey);
    rafId = requestAnimationFrame(renderLoop);
  }

  function closeMap() {
    if (!open) return;
    open = false;
    dragging = false;
    activePointers.clear();
    closeWarpConfirm();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    overlay.classList.add('hidden');
    hoverTip?.classList.add('hidden');
  }

  btnBack?.addEventListener('click', () => setView(null));
  btnSelect?.addEventListener('click', () => {
    if (focusedBodyKey) {
      window.__globastrikeSound?.playUiSound?.('click');
      requestWarpConfirm(focusedBodyKey);
    }
  });
  btnClose?.addEventListener('click', closeMap);
  window.addEventListener('resize', () => { if (open) resize(); }, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!confirmModal.classList.contains('hidden')) closeWarpConfirm();
      else closeMap();
    } else if (e.key === 'Enter' && !confirmModal.classList.contains('hidden') && pendingWarpKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      btnConfirmGo?.click();
    }
  }, true);

  window.__globastrikeOpenSystemMap = openMap;
  window.__globastrikeCloseSystemMap = closeMap;
})();
