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
  const btnClose  = document.getElementById('btnSysMapClose');
  const hoverTip  = document.getElementById('sysMapHoverTip');

  if (!overlay || !canvas) return;
  const ctx = canvas.getContext('2d');

  let open = false;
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
    dpr = Math.min(2, window.devicePixelRatio || 1);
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
      if (titleEl) titleEl.textContent = 'System Map';
      const legCount = data.legs.length;
      const totalStrikes = data.bodies.reduce((sum, b) => sum + (b.sites ? b.sites.length : 0), 0);
      if (subEl) subEl.textContent = `${totalStrikes} strike${totalStrikes === 1 ? '' : 's'} · ${legCount} transit${legCount === 1 ? '' : 's'}`;
    } else {
      const b = data.bodies.find(x => x.key === focusedBodyKey);
      if (b) {
        const moons = data.bodies.filter(x => x.parent === b.key);
        if (titleEl) titleEl.textContent = `${b.name} System`;
        if (subEl) {
          const mStr = moons.length > 0 ? `${moons.length} moon${moons.length === 1 ? '' : 's'}` : b.subtitle;
          const sStr = `${b.sites.length} strike${b.sites.length === 1 ? '' : 's'}`;
          const fStr = b.flightPath.length > 1 ? `${b.flightPath.length} flight pts` : 'no flight log';
          subEl.textContent = `${mStr} · ${sStr} · ${fStr}`;
        }
      }
    }
  }

  // 3D Perspective Hologram Projection (world unit radius ~1.0 fits cleanly in viewport)
  function makeProjector() {
    const cy = Math.cos(camYaw), sy = Math.sin(camYaw);
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const camDist = 3.15 / Math.max(0.45, Math.min(2.8, camZoom));
    const focal = Math.min(w, h) * 1.12;
    const cx = w * 0.5, cyS = h * 0.52;
    return (x, y, z) => {
      // Yaw around Y, then Pitch around X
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

  // Draw a glowing 3D holographic wireframe + translucent sphere globe!
  function drawHoloGlobe3D(proj, radius, tintHex, spin) {
    const pC = proj(0, 0, 0);
    if (!pC) return;
    const rPx = radius * pC.sc;

    // Translucent holographic core glow
    const g = ctx.createRadialGradient(pC.sx - rPx * 0.25, pC.sy - rPx * 0.25, rPx * 0.08, pC.sx, pC.sy, rPx);
    g.addColorStop(0.0, 'rgba(130, 234, 255, 0.28)');
    g.addColorStop(0.62, 'rgba(32, 130, 195, 0.20)');
    g.addColorStop(1.0, 'rgba(88, 226, 255, 0.44)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pC.sx, pC.sy, rPx, 0, Math.PI * 2);
    ctx.fill();

    // Subtle tinted body aura
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = tintHex;
    ctx.beginPath();
    ctx.arc(pC.sx, pC.sy, rPx * 0.96, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3D Latitude wireframe rings
    ctx.strokeStyle = 'rgba(116, 232, 255, 0.22)';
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

    // Crisp holographic outer Fresnel rim
    ctx.strokeStyle = 'rgba(156, 240, 255, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pC.sx, pC.sy, rPx, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawSolarSystem3D(data, proj, nowSec) {
    hitNodes = [];
    drawHoloGrid(proj, 1.05);

    const majors = data.bodies.filter(b => !b.parent);
    const posByKey = Object.create(null);

    const auTo3D = (au) => {
      if (au <= 0.01) return 0;
      const t = Math.log(1 + au * 3.8) / Math.log(1 + 42 * 3.8);
      return 0.14 + t * 0.90;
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
          b.key === shipMajorKey ? 'rgba(116, 236, 255, 0.44)' : 'rgba(110, 214, 255, 0.18)',
          b.key === shipMajorKey ? 1.35 : 0.95,
          b.kind === 'dwarf'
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

    // 3. Depth-sorted 3D Holographic Planets, Vertical Stems & Beacons
    renderList.sort((a, b) => b.p.depth - a.p.depth);
    for (let i = 0; i < renderList.length; i++) {
      const { b, x, y, z, p } = renderList[i];
      const isSun = b.key === 'sun';
      const baseR = isSun ? 0.055 : (b.kind === 'gas-giant' ? 0.032 : (b.kind === 'ice-giant' ? 0.025 : (b.kind === 'dwarf' ? 0.015 : 0.020)));
      const dotR = Math.max(isSun ? 12 : 4.2, baseR * p.sc);
      const isHov = hoveredKey === b.key;

      // Vertical holographic drop-stem to ecliptic plane
      if (Math.abs(y) > 0.005) {
        const pFloor = proj(x, 0, z);
        if (pFloor) {
          ctx.strokeStyle = 'rgba(104, 224, 255, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(pFloor.sx, pFloor.sy);
          ctx.stroke();
        }
      }

      const childMoons = data.bodies.filter(m => m.parent === b.key);
      const strikeCnt = b.sites.length + childMoons.reduce((s, m) => s + m.sites.length, 0);

      if (isSun) {
        const sg = ctx.createRadialGradient(p.sx, p.sy, 2, p.sx, p.sy, dotR * 2.2);
        sg.addColorStop(0.0, '#fffdf0');
        sg.addColorStop(0.40, 'rgba(255, 200, 92, 0.85)');
        sg.addColorStop(1.0, 'rgba(255, 140, 42, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, dotR * 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        if (b.hasRings) {
          ctx.save();
          ctx.strokeStyle = b.key === 'uranus' ? 'rgba(130, 214, 240, 0.55)' : 'rgba(235, 222, 185, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(p.sx, p.sy, dotR * 2.15, dotR * 0.74, -0.32, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        const pg = ctx.createRadialGradient(p.sx - dotR * 0.3, p.sy - dotR * 0.3, 1, p.sx, p.sy, dotR);
        pg.addColorStop(0.0, '#e8fbff');
        pg.addColorStop(0.45, b.navColor);
        pg.addColorStop(1.0, 'rgba(10, 40, 72, 0.85)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isHov ? '#ffffff' : 'rgba(150, 236, 255, 0.65)';
        ctx.lineWidth = isHov ? 1.8 : 0.9;
        ctx.stroke();
      }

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

    drawHoloGrid(proj, 1.02);

    // 1. 3D Holographic Rings (Saturn / Uranus)
    if (b.hasRings) {
      const tiltDeg = b.key === 'uranus' ? 84.0 : 26.7;
      for (let k = 0; k < 4; k++) {
        const rr = planetR * (b.ringInner + (b.ringOuter - b.ringInner) * (k / 3));
        drawOrbit3D(proj, Math.min(0.92, rr), tiltDeg, 0, b.key === 'uranus' ? 'rgba(128, 212, 240, 0.30)' : 'rgba(225, 220, 190, 0.34)', 1.2);
      }
    }

    // 2. 3D Inclined Moon Orbits & Moons
    for (let i = 0; i < moons.length; i++) {
      const m = moons[i];
      const frac = (i + 1) / (moons.length + 0.35);
      const mOrbR = planetR * (b.hasRings ? 1.65 : 1.40) + frac * (0.98 - planetR * (b.hasRings ? 1.65 : 1.40));
      const mInclDeg = m.key === 'triton' ? 156.8 : (m.key === 'iapetus' ? 15.5 : (m.key === 'moon' ? 5.14 : (b.key === 'uranus' ? 84.0 : (4.0 + i * 2.5))));
      const mNodeDeg = i * 48.0;
      const isHov = hoveredKey === m.key;
      drawOrbit3D(proj, mOrbR, mInclDeg, mNodeDeg, isHov || data.currentBodyKey === m.key ? 'rgba(124, 240, 255, 0.50)' : 'rgba(116, 216, 255, 0.20)', isHov ? 1.4 : 0.95);

      // Exact Keplerian moon orbital velocity driven by authoritative SI physTime!
      const mOmega = m.key === 'moon' ? 2.6617e-6 : (m.key === 'phobos' ? 2.280e-4 : (m.key === 'triton' ? -1.237e-5 : (2.66e-6 * (1.8 / (1 + i * 0.45)))));
      const mAng = (i * 2.15 + 0.6) + (data.physTime || 0) * mOmega;
      const [lx, my, mz] = orbitalPos3D(mOrbR, mAng, mInclDeg, mNodeDeg);
      const pm = proj(lx, my, mz);
      if (pm) {
        const mR = Math.max(4.5, 0.018 * pm.sc);
        ctx.fillStyle = m.navColor || '#d4ecff';
        ctx.beginPath(); ctx.arc(pm.sx, pm.sy, mR, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = isHov ? '#ffffff' : 'rgba(156, 240, 255, 0.72)';
        ctx.lineWidth = 1; ctx.stroke();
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
          key: m.key, name: m.name, x: pm.sx, y: pm.sy, r: Math.max(15, mR + 9),
          meta: `${m.subtitle} · ${m.sites.length} strike${m.sites.length === 1 ? '' : 's'} · Click to inspect`
        });
      }
    }

    // 3. Rotating 3D Holographic Planet Wireframe Globe
    drawHoloGlobe3D(proj, planetR, b.navColor, nowSec * 0.08);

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

  function renderLoop(now) {
    if (!open) return;
    // Smooth 3D camera damping + gentle holographic idle drift when not dragging
    if (!dragging) tgtYaw += 0.0008;
    camYaw   += (tgtYaw - camYaw) * 0.14;
    camPitch += (tgtPitch - camPitch) * 0.14;
    camZoom  += (tgtZoom - camZoom) * 0.14;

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
    rafId = requestAnimationFrame(renderLoop);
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

  const endPtr = (e) => {
    activePointers.delete(e.pointerId);
    if (!dragging) return;
    dragging = false;
    if (dragMoved < 7 && e.type === 'pointerup') {
      const node = pickNode(e.clientX, e.clientY);
      if (node) {
        setView(node.key);
        window.__globastrikeSound?.playUiSound?.('click');
      }
    }
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);

  canvas.addEventListener('wheel', (e) => {
    if (!open) return;
    e.preventDefault();
    tgtZoom = Math.max(0.55, Math.min(2.4, tgtZoom * (e.deltaY > 0 ? 0.90 : 1.11)));
  }, { passive: false });

  function openMap(initialBodyKey = null) {
    if (open) return;
    open = true;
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
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    overlay.classList.add('hidden');
    hoverTip?.classList.add('hidden');
  }

  btnBack?.addEventListener('click', () => setView(null));
  btnClose?.addEventListener('click', closeMap);
  window.addEventListener('resize', () => { if (open) resize(); }, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMap(); }
  }, true);

  window.__globastrikeOpenSystemMap = openMap;
  window.__globastrikeCloseSystemMap = closeMap;
})();
