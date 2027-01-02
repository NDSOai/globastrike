// ============================================================================
// GlobaStrike — USC Gideus 3D Craft, Cockpit Interior & Edenbridge EVA Rig
// Zero-dependency WebGL2 procedural meshes + Dune/Star Wars 2020s PBR shader
// ============================================================================
(function (global) {
  'use strict';

  // Zero-GC module-level lookup tables (hoisted out of render hot paths!)
  const ZERO3 = new Float32Array(3);
  const GEAR_TINTS = [
    new Float32Array([0.24, 0.84, 0.82]), // G0 Idle — soft teal
    new Float32Array([0.18, 0.85, 0.76]), // G1 — teal (#2dd4bf)
    new Float32Array([0.22, 0.74, 1.00]), // G2 — blue (#38bdf8)
    new Float32Array([0.66, 0.34, 1.00]), // G3 — purple (#a855f7)
    new Float32Array([0.96, 0.36, 0.72]), // G4 — magenta (#f472b6)
    new Float32Array([0.24, 0.92, 0.50])  // G5 — green (#4ade80)
  ];
  const RCS_TINT = new Float32Array([0.74, 0.90, 1.00]);
  const RCS_PERMS = [[0, 2, 1], [2, 0, 1], [1, 0, 2], [1, 2, 0], [2, 1, 0], [0, 1, 2]];
  function smooth01(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
    return t * t * (3 - 2 * t);
  }
  const NAC_POS = new Float32Array([
    -20.6, -1.5,   4.0,
    -20.6, -1.5, -21.0,
     20.6, -1.5,   4.0,
     20.6, -1.5, -21.0
  ]);
  // Classic 1-5-3-6-2-4 inline-6 staggered piston firing offsets (0.00..0.35) for the 6 outer jets!
  const JET_PISTON_OFF = new Float32Array([0.00, 0.21, 0.14, 0.35, 0.07, 0.28]);
  const OUTER_JET_POS = new Float32Array([
    -10.0,  10.6,  0.0,  10.6,  10.0,  10.6,
    -10.0, -10.6,  0.0, -10.6,  10.0, -10.6
  ]);
  // 3 Main Forward EVA Backpack Rockets (steady, non-flickering aft thrusters arranged in a tight dorsal triangle!)
  const EVA_MAIN_JETS = [
    [ 0.000, 0.405, -0.158],
    [-0.044, 0.320, -0.158],
    [ 0.044, 0.320, -0.158]
  ];
  // 8 Radial Turtle-Shell EVA Backpack Stabilizer Jets (touchy solenoid chatter for turning/strafe/vertical/brake!)
  // Each entry: [px, py, pz, ex, ey, ez] where (ex,ey,ez) is the unit exhaust direction (outward + aft!)
  const EVA_SHELL_JETS = (() => {
    const arr = [];
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) * (Math.PI * 0.25); // 22.5°, 67.5°, 112.5°, ... symmetric 8-jet turtle-shell ring
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = ca * 0.148;
      const py = 0.355 + sa * 0.188;
      const pz = -0.138;
      // Exhaust shoots outward along the shell rim & slightly rearward (-Z)
      const ex = ca * 0.78, ey = sa * 0.78, ez = -0.62;
      const el = Math.hypot(ex, ey, ez) || 1;
      arr.push([px, py, pz, ex / el, ey / el, ez / el, ca, sa]);
    }
    return arr;
  })();

  // ---- Geometry Builder (pos3 + norm3 + col3 + mat4[metal, rough, emissive, alpha]) ----
  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
      this.vCount = 0;
    }

    addVertex(x, y, z, nx, ny, nz, r, g, b, metal = 0.55, rough = 0.42, emiss = 0.0, alpha = 1.0) {
      this.verts.push(x, y, z, nx, ny, nz, r, g, b, metal, rough, emiss, alpha);
      return this.vCount++;
    }

    addTri(a, b, c) {
      this.indices.push(a, b, c);
    }

    addQuad(a, b, c, d) {
      this.indices.push(a, b, c, a, c, d);
    }

    // Pill / Stadium shape along X-axis (width W including semicircular ends, height H, depth D along Z)
    addPill(cx, cy, cz, width, height, depth, segs, col, mat) {
      const r = height * 0.5;
      const straightW = Math.max(0.01, width - height);
      const halfS = straightW * 0.5;
      const [cr, cg, cb] = col;
      const [m, rg, em, al] = mat;
      // Build perimeter loop in XY (CCW)
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = -Math.PI * 0.5 + (i / segs) * Math.PI; // right semicircle
        pts.push([cx + halfS + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
      for (let i = 0; i <= segs; i++) {
        const a = Math.PI * 0.5 + (i / segs) * Math.PI;  // left semicircle
        pts.push([cx - halfS + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
      const z0 = cz - depth * 0.5, z1 = cz + depth * 0.5;
      // Side rim wall
      const ring0 = [], ring1 = [];
      for (let i = 0; i < pts.length; i++) {
        const [px, py, nx, ny] = pts[i];
        ring0.push(this.addVertex(px, py, z0, nx, ny, 0, cr, cg, cb, m, rg, em, al));
        ring1.push(this.addVertex(px, py, z1, nx, ny, 0, cr, cg, cb, m, rg, em, al));
      }
      for (let i = 0; i < pts.length; i++) {
        const ni = (i + 1) % pts.length;
        this.addQuad(ring0[i], ring0[ni], ring1[ni], ring1[i]);
      }
      // Back (-Z) & Front (+Z) caps
      const cBack = this.addVertex(cx, cy, z0, 0, 0, -1, cr, cg, cb, m, rg, em, al);
      const cFront = this.addVertex(cx, cy, z1, 0, 0, 1, cr, cg, cb, m, rg, em, al);
      const capB = [], capF = [];
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = pts[i];
        capB.push(this.addVertex(px, py, z0, 0, 0, -1, cr, cg, cb, m, rg, em, al));
        capF.push(this.addVertex(px, py, z1, 0, 0, 1, cr, cg, cb, m, rg, em, al));
      }
      for (let i = 0; i < pts.length; i++) {
        const ni = (i + 1) % pts.length;
        this.addTri(cBack, capB[ni], capB[i]);
        this.addTri(cFront, capF[i], capF[ni]);
      }
    }

    // Rotated box (euler rotX, rotY in radians — ideal for ergonomic Millennium-Falcon angled instrument consoles!)
    addRotatedBox(cx, cy, cz, sx, sy, sz, rotX, rotY, col, mat = [0.65, 0.42, 0.0, 1.0]) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const cX = Math.cos(rotX), sX = Math.sin(rotX);
      const cY = Math.cos(rotY), sY = Math.sin(rotY);
      const xform = (x, y, z) => {
        // Rotate around X (tilt toward pilot), then Y (angle inward), then translate
        const y1 = y * cX - z * sX;
        const z1 = y * sX + z * cX;
        const x2 = x * cY + z1 * sY;
        const z2 = -x * sY + z1 * cY;
        return [cx + x2, cy + y1, cz + z2];
      };
      const raw = [
        [-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz],
        [-hx, -hy, -hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [-hx,  hy, -hz]
      ];
      const p = raw.map(([x, y, z]) => xform(x, y, z));
      const faces = [
        [0, 1, 2, 3], [5, 4, 7, 6], [3, 2, 6, 7],
        [4, 5, 1, 0], [1, 5, 6, 2], [4, 0, 3, 7]
      ];
      const [r, g, b] = col;
      const [m, rg, em, al] = mat;
      for (let f = 0; f < 6; f++) {
        const [i0, i1, i2, i3] = faces[f];
        const v0 = p[i0], v1 = p[i1], v2 = p[i2], v3 = p[i3];
        const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
        const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const a  = this.addVertex(v0[0], v0[1], v0[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const bb = this.addVertex(v1[0], v1[1], v1[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const c  = this.addVertex(v2[0], v2[1], v2[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const d  = this.addVertex(v3[0], v3[1], v3[2], nx, ny, nz, r, g, b, m, rg, em, al);
        this.addQuad(a, bb, c, d);
      }
    }

    // Hard-edged axis-aligned or slanted prism/box (8 corners -> 6 flat-shaded faces)
    addBox(cx, cy, cz, sx, sy, sz, col, mat = [0.65, 0.42, 0.0, 1.0], slantFrontZ = 0.0, slantBackZ = 0.0, skipFront = false) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      // Front is +Z, Back is -Z, Up is +Y, Right is +X
      const fTopZ = cz + hz + slantFrontZ;
      const fBotZ = cz + hz - slantFrontZ;
      const bTopZ = cz - hz + slantBackZ;
      const bBotZ = cz - hz - slantBackZ;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const p = [
        [x0, y0, fBotZ], [x1, y0, fBotZ], [x1, y1, fTopZ], [x0, y1, fTopZ], // 0..3 Front (+Z)
        [x0, y0, bBotZ], [x1, y0, bBotZ], [x1, y1, bTopZ], [x0, y1, bTopZ]  // 4..7 Back (-Z)
      ];
      const faces = [
        [0, 1, 2, 3], // Front (+Z)
        [5, 4, 7, 6], // Back (-Z)
        [3, 2, 6, 7], // Top (+Y)
        [4, 5, 1, 0], // Bottom (-Y)
        [1, 5, 6, 2], // Right (+X)
        [4, 0, 3, 7]  // Left (-X)
      ];
      const [r, g, b] = col;
      const [m, rg, em, al] = mat;
      for (let f = (skipFront ? 1 : 0); f < 6; f++) {
        const [i0, i1, i2, i3] = faces[f];
        const v0 = p[i0], v1 = p[i1], v2 = p[i2], v3 = p[i3];
        const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
        const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const a = this.addVertex(v0[0], v0[1], v0[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const bb = this.addVertex(v1[0], v1[1], v1[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const c = this.addVertex(v2[0], v2[1], v2[2], nx, ny, nz, r, g, b, m, rg, em, al);
        const d = this.addVertex(v3[0], v3[1], v3[2], nx, ny, nz, r, g, b, m, rg, em, al);
        this.addQuad(a, bb, c, d);
      }
    }

    // Cylinder along axis ('x' | 'y' | 'z')
    addCylinder(cx, cy, cz, r0, r1, len, segs, axis, col, mat = [0.7, 0.38, 0.0, 1.0], cap0 = true, cap1 = true) {
      const h = len * 0.5;
      const [cr, cg, cb] = col;
      const [m, rg, em, al] = mat;
      const ring0 = [], ring1 = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        let p0x, p0y, p0z, p1x, p1y, p1z, nx, ny, nz;
        if (axis === 'y') {
          p0x = cx + ca * r0; p0y = cy - h; p0z = cz + sa * r0;
          p1x = cx + ca * r1; p1y = cy + h; p1z = cz + sa * r1;
          nx = ca; ny = (r0 - r1) / Math.max(1e-4, len); nz = sa;
        } else if (axis === 'x') {
          p0x = cx - h; p0y = cy + ca * r0; p0z = cz + sa * r0;
          p1x = cx + h; p1y = cy + ca * r1; p1z = cz + sa * r1;
          nx = (r0 - r1) / Math.max(1e-4, len); ny = ca; nz = sa;
        } else {
          p0x = cx + ca * r0; p0y = cy + sa * r0; p0z = cz - h;
          p1x = cx + ca * r1; p1y = cy + sa * r1; p1z = cz + h;
          nx = ca; ny = sa; nz = (r0 - r1) / Math.max(1e-4, len);
        }
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        ring0.push(this.addVertex(p0x, p0y, p0z, nx, ny, nz, cr, cg, cb, m, rg, em, al));
        ring1.push(this.addVertex(p1x, p1y, p1z, nx, ny, nz, cr, cg, cb, m, rg, em, al));
      }
      for (let i = 0; i < segs; i++) {
        if (axis === 'y') this.addQuad(ring0[i], ring1[i], ring1[i + 1], ring0[i + 1]);
        else this.addQuad(ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]);
      }
      if (cap0 && r0 > 1e-4) {
        const n = axis === 'y' ? [0, -1, 0] : (axis === 'x' ? [-1, 0, 0] : [0, 0, -1]);
        const cIdx = this.addVertex(
          axis === 'x' ? cx - h : cx, axis === 'y' ? cy - h : cy, axis === 'z' ? cz - h : cz,
          n[0], n[1], n[2], cr, cg, cb, m, rg, em, al
        );
        const capRing = [];
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const px = axis === 'x' ? cx - h : cx + ca * r0;
          const py = axis === 'y' ? cy - h : (axis === 'x' ? cy + ca * r0 : cy + sa * r0);
          const pz = axis === 'z' ? cz - h : cz + sa * r0;
          capRing.push(this.addVertex(px, py, pz, n[0], n[1], n[2], cr, cg, cb, m, rg, em, al));
        }
        if (axis === 'y') {
          for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i], capRing[i + 1]);
        } else {
          for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i + 1], capRing[i]);
        }
      }
      if (cap1 && r1 > 1e-4) {
        const n = axis === 'y' ? [0, 1, 0] : (axis === 'x' ? [1, 0, 0] : [0, 0, 1]);
        const cIdx = this.addVertex(
          axis === 'x' ? cx + h : cx, axis === 'y' ? cy + h : cy, axis === 'z' ? cz + h : cz,
          n[0], n[1], n[2], cr, cg, cb, m, rg, em, al
        );
        const capRing = [];
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const px = axis === 'x' ? cx + h : cx + ca * r1;
          const py = axis === 'y' ? cy + h : (axis === 'x' ? cy + ca * r1 : cy + sa * r1);
          const pz = axis === 'z' ? cz + h : cz + sa * r1;
          capRing.push(this.addVertex(px, py, pz, n[0], n[1], n[2], cr, cg, cb, m, rg, em, al));
        }
        if (axis === 'y') {
          for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i + 1], capRing[i]);
        } else {
          for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i], capRing[i + 1]);
        }
      }
    }

    // Smooth sphere (ideal for the perfectly orbular glossy black fishbowl helmet!)
    addSphere(cx, cy, cz, rx, ry, rz, rings, segs, col, mat = [0.2, 0.08, 0.0, 0.90]) {
      const [cr, cg, cb] = col;
      const [m, rg, em, al] = mat;
      const start = this.vCount;
      for (let j = 0; j <= rings; j++) {
        const v = j / rings;
        const phi = v * Math.PI;
        const sp = Math.sin(phi), cp = Math.cos(phi);
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const th = u * Math.PI * 2;
          const st = Math.sin(th), ct = Math.cos(th);
          const nx = sp * ct, ny = cp, nz = sp * st;
          this.addVertex(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, cr, cg, cb, m, rg, em, al);
        }
      }
      const stride = segs + 1;
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < segs; i++) {
          const a = start + j * stride + i;
          const b = a + stride;
          this.addQuad(a, b, b + 1, a + 1);
        }
      }
    }

    // Edenbridge-style Lofted Superellipse Segment Geometry (buildLoft(rings, { sides, sq }))
    // Each ring: { y, hx, hzF, hzB, x, z, col?, mat? } ordered TOP -> BOTTOM
    addLoft(rings, opts = {}) {
      const sides = opts.sides || 14;
      const sq = opts.sq || 2.35;
      const defCol = opts.col || [0.11, 0.12, 0.14];
      const defMat = opts.mat || [0.25, 0.58, 0.0, 1.0];
      const ox = opts.ox || 0, oy = opts.oy || 0, oz = opts.oz || 0;
      const rStart = this.vCount;
      const exp = 2.0 / sq;
      for (let r = 0; r < rings.length; r++) {
        const rg = rings[r];
        const rx = rg.hx || 0.1;
        const rzF = rg.hzF !== undefined ? rg.hzF : rx;
        const rzB = rg.hzB !== undefined ? rg.hzB : rx;
        const cx = ox + (rg.x || 0);
        const cy = oy + (rg.y || 0);
        const cz = oz + (rg.z || 0);
        const col = rg.col || defCol;
        const mat = rg.mat || defMat;
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const sx = Math.sign(ca) * Math.pow(Math.abs(ca), exp);
          const sz = Math.sign(sa) * Math.pow(Math.abs(sa), exp);
          const px = cx + sx * rx;
          const pz = cz + sz * (sa >= 0 ? rzF : rzB);
          // Smooth approximate outward normal
          const nx = ca / Math.max(0.01, rx);
          const nz = sa / Math.max(0.01, sa >= 0 ? rzF : rzB);
          let ny = 0;
          if (r > 0 && r < rings.length - 1) {
            const dr = (rings[r - 1].hx - rings[r + 1].hx);
            const dy = (rings[r - 1].y - rings[r + 1].y) || 0.01;
            ny = -dr / dy;
          }
          const nl = Math.hypot(nx, ny, nz) || 1;
          this.addVertex(px, cy, pz, nx / nl, ny / nl, nz / nl, col[0], col[1], col[2], mat[0], mat[1], mat[2], mat[3]);
        }
      }
      const stride = sides + 1;
      for (let r = 0; r < rings.length - 1; r++) {
        for (let i = 0; i < sides; i++) {
          const a = rStart + r * stride + i;
          const b = a + stride;
          this.addQuad(a, b, b + 1, a + 1);
        }
      }
    }

    // Curved Tube (for overhead swaying cockpit cables!)
    addTube(points, radius, segs, col, mat = [0.28, 0.52, 0.0, 1.0]) {
      const [cr, cg, cb] = col;
      const [m, rg, em, al] = mat;
      const start = this.vCount;
      for (let k = 0; k < points.length; k++) {
        const p = points[k];
        const prev = points[Math.max(0, k - 1)];
        const next = points[Math.min(points.length - 1, k + 1)];
        let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;
        // Orthonormal frame
        const upX = Math.abs(ty) < 0.9 ? 0 : 1, upY = Math.abs(ty) < 0.9 ? 1 : 0, upZ = 0;
        let rx = ty * upZ - tz * upY, ry = tz * upX - tx * upZ, rz = tx * upY - ty * upX;
        const rl = Math.hypot(rx, ry, rz) || 1;
        rx /= rl; ry /= rl; rz /= rl;
        const bx = ry * tz - rz * ty, by = rz * tx - rx * tz, bz = rx * ty - ry * tx;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const nx = rx * ca + bx * sa;
          const ny = ry * ca + by * sa;
          const nz = rz * ca + bz * sa;
          this.addVertex(p[0] + nx * radius, p[1] + ny * radius, p[2] + nz * radius, nx, ny, nz, cr, cg, cb, m, rg, em, al);
        }
      }
      const stride = segs + 1;
      for (let k = 0; k < points.length - 1; k++) {
        for (let i = 0; i < segs; i++) {
          const a = start + k * stride + i;
          const b = a + stride;
          this.addQuad(a, b, b + 1, a + 1);
        }
      }
    }

    upload(gl) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.verts), gl.STATIC_DRAW);
      const stride = 13 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);        // aPos
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);    // aNorm
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);    // aCol
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 9 * 4);    // aMat (metal, rough, emiss, alpha)
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      const use32 = this.vCount > 65535;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, use32 ? new Uint32Array(this.indices) : new Uint16Array(this.indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vbo, ibo, count: this.indices.length, idxType: use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    }
  }

  // ---- Brutalist Dune / Star Wars 2020s PBR + Smoked Glass Shader ----
  const SHIP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec3 aCol;
    layout(location = 3) in vec4 aMat;

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;   // Object origin relative to camera
    uniform vec3 uBasisR;      // World Right (+X)
    uniform vec3 uBasisU;      // World Up (+Y)
    uniform vec3 uBasisF;      // World Forward (+Z)
    uniform float uScale;      // Uniform scale (meters -> world units, or 1.0 in cockpit pass)
    uniform float uLogC;
    uniform float uLogF;       // 0.0 -> standard linear depth (cockpit interior pass)

    out vec3 vRelPos;
    out vec3 vWorldN;
    out vec3 vLocalNorm;
    out vec3 vLocalPos;
    out vec3 vCol;
    out vec4 vMat;
    out float vFragW;

    void main() {
      vec3 worldOff = (uBasisR * aPos.x + uBasisU * aPos.y + uBasisF * aPos.z) * uScale;
      vec3 relPos = uOriginRel + worldOff;
      vRelPos = relPos;
      vWorldN = normalize(uBasisR * aNorm.x + uBasisU * aNorm.y + uBasisF * aNorm.z);
      vLocalNorm = normalize(aNorm);
      vLocalPos = aPos;
      vCol = aCol;
      vMat = aMat;

      vec4 clip = uVPRel * vec4(relPos, 1.0);
      vFragW = clip.w;
      // Keep standard linear perspective clip.z so hardware near-plane clips cleanly at 0.20m (zero 14m hull slicing in EVA!);
      // SHIP_FS writes exact per-fragment logarithmic gl_FragDepth using perspective-interpolated vFragW!
      gl_Position = clip;
    }
  `;

  const SHIP_FS = `#version 300 es
    precision highp float;
    in vec3 vRelPos;
    in vec3 vWorldN;
    in vec3 vLocalNorm;
    in vec3 vLocalPos;
    in vec3 vCol;
    in vec4 vMat;
    in float vFragW;

    uniform vec3 uSunDir;
    uniform vec3 uPlanetUp;
    uniform vec3 uAtmoDay;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform float uSunLit;      // 0 = deep orbital umbra, 1 = direct AM0 sunlight
    uniform float uEarthDay;    // 0..1 sunlit fraction of planet below (drives nadir Earthshine!)
    uniform float uThrustGlow;  // 0..1 dynamic engine glow multiplier
    uniform float uEngineOff;   // 1 = completely powered off (EVA/parked or cooled down after 5s idle)
    uniform float uEngineCool;  // 0 = warm/lit, 1 = fully cooled dark after 5s stationary
    uniform float uIgniteT;     // 0..1 ignition ramp when turning engines on
    uniform vec3  uEngVis;      // x = center smalls, y = outer smalls, z = center big (space-only!)
    uniform vec3  uEngGear;     // Per-stage staggered gear level (x = center smalls, y = outer smalls, z = center big)
    uniform float uGearLevel;   // 0..5 (0 = idle burbling wells, 1..5 = moving/speeding plasma!)
    uniform vec3 uGearTint;     // Outer plasma tint for active gear
    uniform float uRimHeat;     // 0..1 incandescent nozzle rim heat at high speed
    uniform float uExposure;
    uniform float uIsExterior;  // 1 = exterior armor weathering, 0 = cockpit/suit micro-grain
    uniform float uInAtmo;      // 1 = inside planetary atmosphere (bottom 4 VTOL leg jets stay lit!)
    uniform vec4 uFlashPos;     // xyz = EVA short-range flashlight pos (cam-rel), w = intensity [0..1]
    uniform vec4 uFlashDir;     // xyz = EVA flashlight unit dir, w = short-range radius in world units
    uniform vec4 uEvaRefl;      // xyz = EVA astronaut position in ship-local meters (for front black-glass reflection!), w = 1 if EVA
    uniform sampler2D uReflTex; // Real live planar-mirror FBO texture (sky, planet, clouds, Sun & EVA astronaut!)
    uniform vec2 uViewport;     // Main canvas framebuffer size in pixels
    uniform float uReflValid;   // 1.0 when real planar mirror FBO is active for this frame
    uniform float uTime;
    uniform float uLogC;
    uniform float uLogF;

    out vec4 fragColor;

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float h21s(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float vNoise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21s(i), h21s(i + vec2(1.0, 0.0)), f.x),
                 mix(h21s(i + vec2(0.0, 1.0)), h21s(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    // Zero-loop O(1) AA-guarded tapered hairline scratches (matches cockpit windshield abrasion feel, zero shimmer!)
    vec3 microScratchLayer(vec2 uv, float freq, float physHalfW, float density, float seed, float uvFW) {
      float fwC = uvFW * freq;
      float visAA = smoothstep(0.75, 0.10, fwC);
      if (visAA < 0.005) return vec3(0.0);
      vec2 g = uv * freq + seed;
      vec2 id = floor(g);
      vec2 f  = fract(g);
      float r0 = h21s(id + seed);
      if (r0 > density) return vec3(0.0);
      float r1 = h21s(id * 1.37 + vec2(17.3, 41.1) + seed);
      float r2 = h21s(id * 2.11 + vec2(-23.7, 9.4) + seed);
      float r3 = h21s(id * 0.73 + vec2(5.9, -31.2) + seed);
      vec2 ctr = vec2(0.26 + r1 * 0.48, 0.26 + r2 * 0.48);
      float ang = r3 * 6.2831853;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 perp = vec2(-dir.y, dir.x);
      float halfL = 0.12 + fract(r0 * 19.7) * 0.22;
      vec2 rel = f - ctr;
      float t = clamp(dot(rel, dir) / max(halfL, 1e-4), -1.0, 1.0);
      float d = length(rel - dir * (t * halfL));
      float targetHW = physHalfW * freq;
      float hw = max(targetHW, fwC * 0.75);
      float aaAtten = pow(clamp(targetHW / hw, 0.0, 1.0), 0.72) * visAA;
      float taper = smoothstep(1.0, 0.55, abs(t));
      float mask = (1.0 - smoothstep(hw * 0.30, hw * 1.45, d)) * taper * aaAtten;
      float sgn = sign(dot(rel, perp));
      return vec3(mask, perp * (sgn * mask * 0.85));
    }

    // Zero-loop O(1) AA-guarded micrometeorite pockmarks (recessed pit + bright raised micro-lip + analytical normal!)
    vec4 microPockLayer(vec2 uv, float freq, float minR, float maxR, float density, float seed, float uvFW) {
      float fwC = uvFW * freq;
      float visAA = smoothstep(0.55, 0.07, fwC);
      if (visAA < 0.005) return vec4(0.0);
      vec2 g = uv * freq + seed;
      vec2 id = floor(g);
      vec2 f  = fract(g);
      float r0 = h21s(id + seed);
      if (r0 > density) return vec4(0.0);
      float r1 = h21s(id * 1.91 + vec2(11.7, -19.3) + seed);
      float r2 = h21s(id * 2.43 + vec2(-7.1, 29.5) + seed);
      vec2 ctr = vec2(0.24 + r1 * 0.52, 0.24 + r2 * 0.52);
      float rad = mix(minR, maxR, fract(r0 * 13.37)) * freq;
      float aaW = max(fwC * 0.85, rad * 0.22);
      float aaAtten = clamp(rad / max(rad, fwC * 1.15), 0.0, 1.0) * visAA;
      vec2 dv = f - ctr;
      float d = length(dv);
      vec2 rDir = dv / max(d, 1e-4);
      float pit = (1.0 - smoothstep(rad * 0.65, rad + aaW, d)) * aaAtten;
      float rim = smoothstep(rad * 0.72, rad * 1.05, d) * (1.0 - smoothstep(rad * 1.05, rad * 1.48 + aaW, d)) * aaAtten;
      vec2 grad = rDir * (pit * clamp(d / max(rad, 1e-4), 0.0, 1.0) * 1.10 - rim * 0.55);
      return vec4(pit, rim, grad);
    }

    vec3 filmicTM(vec3 c, float expVal) {
      c = max(vec3(0.0), c * expVal);
      return (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    }

    void main() {
      vec3 N = normalize(vWorldN);
      vec3 V = normalize(-vRelPos);
      vec3 L = normalize(uSunDir);
      vec3 U = normalize(uPlanetUp);

      float metal = vMat.x;
      float rough = clamp(vMat.y, 0.04, 0.96);
      float emiss = vMat.z;
      float alpha = vMat.w;

      // Anti-Aliased High-Texture Brushed, Beaten, Scratched & Pockmarked Metal Exterior (locked to ship-local normal vLocalNorm!)
      vec3 baseCol = vCol;
      float posFW = max(length(dFdx(vLocalPos)), length(dFdy(vLocalPos)));
      if (uIsExterior > 0.5 && metal > 0.35 && alpha > 0.92 && emiss < 0.1 && emiss > -0.5) {
        // Stable discrete triplanar projection + integer faceKey (eliminates 45-deg bevel UV flipping & chaotic hash tearing on ship sides!)
        vec3 ln = normalize(vLocalNorm);
        vec3 an = abs(ln);
        vec2 uvM;
        vec3 tanU, tanV;
        float faceKey;
        if (an.x >= an.y - 0.01 && an.x >= an.z - 0.01) {
          uvM = vLocalPos.zy; tanU = uBasisF; tanV = uBasisU;
          faceKey = ln.x >= 0.0 ? 1.0 : 2.0;
        } else if (an.y >= an.z - 0.01) {
          uvM = vLocalPos.zx; tanU = uBasisF; tanV = uBasisR;
          faceKey = ln.y >= 0.0 ? 3.0 : 4.0;
        } else {
          uvM = vLocalPos.xy; tanU = uBasisR; tanV = uBasisU;
          faceKey = ln.z >= 0.0 ? 5.0 : 6.0;
        }
        float uvFW = max(posFW, 1e-5);
        // Multi-scale Star Wars / Dune patchwork armor plating (large + medium staggered slabs with bold alloy & sheen contrast!)
        vec2 pUV = uvM * vec2(0.036, 0.048);
        vec2 pCell = floor(pUV);
        vec2 pF = fract(pUV);
        float pFW = uvFW * 0.048;
        float pAA = smoothstep(0.45, 0.05, pFW);
        float fwEdge = clamp(pFW * 1.6, 0.04, 0.40);
        vec2 sEdge = smoothstep(vec2(1.0 - fwEdge), vec2(1.0), pF);
        float r00 = hash31(vec3(pCell, faceKey));
        float r10 = hash31(vec3(pCell + vec2(1.0, 0.0), faceKey));
        float r01 = hash31(vec3(pCell + vec2(0.0, 1.0), faceKey));
        float r11 = hash31(vec3(pCell + vec2(1.0, 1.0), faceKey));
        float pRand1 = mix(0.5, mix(mix(r00, r10, sEdge.x), mix(r01, r11, sEdge.x), sEdge.y), pAA);

        // Secondary staggered medium armor patches for unmistakable patchwork masonry feel
        vec2 pUV2 = uvM * vec2(0.088, 0.072) + vec2(3.4, -2.1);
        pUV2.x += step(0.5, fract(pUV2.y * 0.5)) * 0.5;
        vec2 pC2 = floor(pUV2);
        vec2 pF2 = fract(pUV2);
        float pAA2 = smoothstep(0.45, 0.05, uvFW * 0.088);
        vec2 sE2 = smoothstep(vec2(1.0 - clamp(uvFW * 0.14, 0.05, 0.40)), vec2(1.0), pF2);
        float q00 = hash31(vec3(pC2, faceKey + 23.0));
        float q10 = hash31(vec3(pC2 + vec2(1.0, 0.0), faceKey + 23.0));
        float q01 = hash31(vec3(pC2 + vec2(0.0, 1.0), faceKey + 23.0));
        float q11 = hash31(vec3(pC2 + vec2(1.0, 1.0), faceKey + 23.0));
        float pRand2 = mix(0.5, mix(mix(q00, q10, sE2.x), mix(q01, q11, sE2.x), sE2.y), pAA2);
        float pRand = clamp(pRand1 * 0.58 + pRand2 * 0.42, 0.0, 1.0);
        float r2  = hash31(vec3(pCell + vec2(19.0, 7.0), faceKey));
        float q2  = hash31(vec3(pC2 + vec2(11.0, 5.0), faceKey + 23.0));
        float pHue = mix(0.5, r2 * 0.55 + q2 * 0.45, pAA);
        float macro  = vNoise2(uvM * 0.028 + vec2(an.x * 5.3, an.y * 11.7));
        float blotch = vNoise2(uvM * 0.085 + 4.2);

        // High-detail beaten/hammered metal dimples + directional per-panel brushed grain (AA-guarded!)
        float beatAA = smoothstep(0.55, 0.06, uvFW * 0.45);
        float dimple1 = vNoise2(uvM * 0.34 + vec2(faceKey * 1.7, -faceKey * 1.1));
        float dimple2 = vNoise2(uvM * 0.92 + vec2(-3.1, 7.4));
        float beatMask = (dimple1 * 0.62 + dimple2 * 0.38 - 0.5) * beatAA;
        float brushFlip = step(0.5, r00);
        vec2 uvBr = mix(uvM, uvM.yx, brushFlip);
        vec2 brCoord = uvBr * vec2(0.32, 3.8);
        float brAA = smoothstep(0.60, 0.08, uvFW * 3.8);
        float brushGrain = (vNoise2(brCoord + vec2(r00 * 11.0, 2.3)) - 0.5) * brAA;

        // Super-fine tapered hairline scratches + micrometeorite pockmarks (zero-loop, analytical normals, zero shimmer!)
        const mat2 R22  = mat2( 0.9272, 0.3746, -0.3746, 0.9272);
        const mat2 Rm37 = mat2( 0.7986,-0.6018,  0.6018, 0.7986);
        vec3 sc1 = microScratchLayer(R22  * uvM, 0.62, 0.014, 0.58, 13.7 + faceKey, uvFW);
        vec3 sc2 = microScratchLayer(Rm37 * uvM, 2.40, 0.004, 0.64, 47.2 - faceKey, uvFW);
        float fineScratch = clamp(sc1.x * 0.85 + sc2.x * 0.95, 0.0, 1.0) * 0.25;
        vec2 scGrad = ((transpose(R22) * sc1.yz) * 0.45 + (transpose(Rm37) * sc2.yz) * 0.35) * 0.25;

        vec4 pk1 = microPockLayer(uvM, 0.85, 0.028, 0.085, 0.34,  7.3 + faceKey, uvFW);
        vec4 pk2 = microPockLayer(uvM, 3.60, 0.007, 0.024, 0.46, 31.9 - faceKey, uvFW);
        float pockPit = clamp(pk1.x * 0.85 + pk2.x * 0.90, 0.0, 1.0) * 0.25;
        float pockRim = clamp(pk1.y * 0.85 + pk2.y * 0.90, 0.0, 1.0) * 0.25;
        vec2 pkGrad = (pk1.zw * 0.55 + pk2.zw * 0.42) * 0.25;

        // Subtle corner wear + aft exhaust patina
        float eX = smoothstep(16.8, 18.3, abs(vLocalPos.x));
        float eY = smoothstep(16.8, 18.3, abs(vLocalPos.y));
        float eZ = smoothstep(38.0, 44.0, vLocalPos.z) + smoothstep(-43.0, -45.7, vLocalPos.z);
        float edgeWear = clamp(eX * eY + (eX + eY) * eZ, 0.0, 1.0);
        float rcsSoot  = exp(-pow(vLocalPos.z - 25.4, 2.0) * 0.08) * 0.06;
        float grime    = smoothstep(5.0, -45.0, vLocalPos.z) * 0.14 + smoothstep(0.0, -18.0, vLocalPos.y) * 0.08 + rcsSoot;
        vec3 patchTint = mix(
          mix(vec3(0.58, 0.62, 0.68), vec3(1.24, 1.15, 1.02), smoothstep(0.20, 0.80, pHue)),
          mix(vec3(0.84, 0.90, 1.02), vec3(1.36, 1.38, 1.42), smoothstep(0.22, 0.82, pHue)),
          smoothstep(0.22, 0.78, pRand)
        );
        float texMod = (0.94 + 0.12 * macro) * (0.96 + 0.08 * blotch) * (1.0 + beatMask * 0.24 + brushGrain * 0.20 + fineScratch * 0.22 + pockRim * 0.15 - pockPit * 0.30);
        baseCol *= patchTint * texMod * (1.0 + edgeWear * 0.09) * (1.0 - grime);
        // Analytical normal perturbation for hairline scratches + micrometeorite pockmarks (zero 2x2 quad blockiness!)
        vec2 microG = scGrad + pkGrad;
        if (dot(microG, microG) > 1e-6) {
          N = normalize(N - (tanU * microG.x + tanV * microG.y) * 0.44);
        }
        // Distinct matte-vs-satin patchwork finish across adjacent panels (no mirror flicker!)
        float isSatin = smoothstep(0.46, 0.78, pRand);
        rough = clamp(mix(0.88, 0.34, isSatin) + (blotch - 0.5) * 0.10 - beatMask * 0.16 - brushGrain * 0.12 - fineScratch * 0.24 - pockRim * 0.10 + pockPit * 0.18 + grime * 0.10 - edgeWear * 0.06, 0.22, 0.94);
        metal = clamp(mix(0.28, 0.74, isSatin) + fineScratch * 0.20 + pockRim * 0.08 - pockPit * 0.14, 0.20, 0.90);
      }

      // Direct sunlight + calm weathered metallic/matte Blinn-Phong specular
      float ndl = max(0.0, dot(N, L));
      vec3 H = normalize(L + V);
      float ndh = max(0.0, dot(N, H));
      float ndv = max(0.0, dot(N, V));
      float f1 = 1.0 - ndv;
      float fres = f1 * f1 * f1 * f1;

      float smooth1 = 1.0 - rough;
      float shininess = mix(48.0, 10.0, rough * rough);
      float spec = pow(ndh, shininess) * mix(0.015, 0.52, smooth1 * smooth1) * (0.20 + 0.60 * metal);
      float specSatin = (uIsExterior > 0.5 && metal > 0.35) ? (pow(ndh, mix(18.0, 7.0, rough)) * 0.09 * metal) : 0.0;

      vec3 col;
      if (uIsExterior > 0.5) {
        // Physically accurate LEO Vacuum Sunlight + Nadir Earthshine + Subtle Deep-Space Galactic Starlight Fill!
        float earthFacing = smoothstep(-0.30, 0.92, -dot(N, U));
        vec3 earthCol = mix(vec3(0.68, 0.82, 1.0), uAtmoDay, 0.52);
        // Non-solar galactic plane / starfield ambient fill so the ship silhouette & 45-deg bevels stay softly readable in deep space!
        vec3 galDir = normalize(vec3(-0.42, 0.68, -0.60));
        float galNdl = 0.5 + 0.5 * dot(N, galDir);
        vec3 galFill = vec3(0.085, 0.105, 0.145) * (0.35 + 0.65 * galNdl);
        vec3 starAmb = vec3(0.048, 0.058, 0.080) + galFill;
        vec3 earthBounce = earthCol * (0.28 * earthFacing * (0.14 + 0.86 * uEarthDay));
        vec3 skyAmb = starAmb + earthBounce;
        vec3 Rref = reflect(-V, N);
        float earthRefl = smoothstep(-0.20, 0.85, dot(Rref, -U));
        float broadRim = pow(f1, 2.2);
        // Attenuate Fresnel rim by smoothness^2 so matte EVA suits stay matte fabric while beveled hull armor catches starlight!
        float rimRoughAtten = mix(0.10, 1.0, smooth1 * smooth1);
        vec3 rimAmb = mix(vec3(0.14, 0.19, 0.27), earthCol * 0.44, earthRefl * uEarthDay) * broadRim * rimRoughAtten;
        vec3 sunCol = vec3(1.62, 1.64, 1.68) * uSunLit;
        vec3 diffTerm = baseCol * (1.0 - metal * 0.50) * (sunCol * ndl + skyAmb);
        vec3 specTint = mix(vec3(1.0), baseCol * 1.35 + vec3(0.15), metal);
        vec3 specTerm = specTint * (sunCol * (spec + specSatin) + rimAmb);
        col = diffTerm + specTerm;
        // Localized Exterior Bridge Hologram & Console Light Emission (lights bridge deck, walls, chair, pilot, rear bulkhead & cables from outside/EVA!)
        if (alpha > 0.96 && vLocalPos.z > 30.8 && abs(vLocalPos.x) < 17.4 && abs(vLocalPos.y) < 17.4) {
          float brIn = smoothstep(30.8, 32.0, vLocalPos.z) * (1.0 - smoothstep(15.8, 17.4, abs(vLocalPos.x))) * (1.0 - smoothstep(16.0, 17.4, abs(vLocalPos.y)));
          if (brIn > 0.005) {
            vec3 lpB = vLocalPos;
            // 4 tool emitters: Targeting (amber), Solar System Holo (cyan-gold), Telemetry (teal), Planet Globe Holo (cyan)
            vec3 d0 = vec3(-10.2, -3.8, 36.4) - lpB;
            vec3 d1 = vec3( -4.2, -3.0, 37.8) - lpB;
            vec3 d2 = vec3(  4.2, -4.0, 37.8) - lpB;
            vec3 d3 = vec3( 10.2, -2.8, 36.2) - lpB;
            float a0 = 1.0 / (1.0 + dot(d0, d0) * 0.032);
            float a1 = 1.0 / (1.0 + dot(d1, d1) * 0.020);
            float a2 = 1.0 / (1.0 + dot(d2, d2) * 0.032);
            float a3 = 1.0 / (1.0 + dot(d3, d3) * 0.020);
            // Transform local normal into ship-local space for directional bounce on console flanks, chair & bulkhead
            vec3 nLoc = vec3(dot(N, uBasisR), dot(N, uBasisU), dot(N, uBasisF));
            float w0 = a0 * (0.28 + 0.72 * max(0.0, dot(nLoc, normalize(d0 + vec3(0.0, 1e-4, 0.0)))));
            float w1 = a1 * (0.30 + 0.70 * max(0.0, dot(nLoc, normalize(d1 + vec3(0.0, 1e-4, 0.0)))));
            float w2 = a2 * (0.28 + 0.72 * max(0.0, dot(nLoc, normalize(d2 + vec3(0.0, 1e-4, 0.0)))));
            float w3 = a3 * (0.30 + 0.70 * max(0.0, dot(nLoc, normalize(d3 + vec3(0.0, 1e-4, 0.0)))));
            float hPulse = 0.94 + 0.06 * sin(uTime * 2.4 + lpB.x * 0.2);
            vec3 holoEmit = (vec3(0.95, 0.56, 0.22) * w0 * 0.42
                           + vec3(0.42, 0.84, 1.05) * w1 * 0.78
                           + vec3(0.24, 0.86, 0.68) * w2 * 0.44
                           + vec3(0.30, 0.88, 1.00) * w3 * 0.78) * brIn * hPulse;
            col += baseCol * holoEmit * 0.95 + holoEmit * (0.09 * (1.0 - rough));
          }
        }
        // Short-range EVA suit flashlight beam illuminating hull, bridge interior & glass on the dark side!
        if (uFlashPos.w > 0.01 && uFlashDir.w > 1e-9) {
          vec3 toF = vRelPos - uFlashPos.xyz;
          float dF = length(toF);
          if (dF > 1e-8 && dF < uFlashDir.w) {
            vec3 fRay = toF / dF;
            float spotCos = dot(fRay, uFlashDir.xyz);
            float cone = smoothstep(0.76, 0.94, spotCos) * 0.45 + smoothstep(0.92, 0.985, spotCos) * 0.85;
            if (cone > 0.005) {
              float rng = 1.0 - smoothstep(uFlashDir.w * 0.12, uFlashDir.w, dF);
              float att = (rng * rng) / (1.0 + pow(dF / (uFlashDir.w * 0.22), 2.0));
              float ndlF = max(0.0, dot(N, -fRay));
              vec3 Hf = normalize(-fRay + V);
              float specF = pow(max(0.0, dot(N, Hf)), shininess) * mix(0.02, 0.55, smooth1 * smooth1);
              vec3 flCol = vec3(1.85, 1.95, 2.10) * (cone * att * uFlashPos.w);
              col += baseCol * (1.0 - metal * 0.45) * flCol * ndlF + specTint * flCol * specF;
            }
          }
        }
        if (alpha < 0.65) {
          // Huge 10ft thick slanted viewing-deck glass slab: semi-transparent mirror glass so the lit bridge interior is visible!
          vec2 uvG = vLocalPos.xy;
          float gFW = max(posFW, 1e-5);
          const mat2 RG1 = mat2(0.9272, 0.3746, -0.3746, 0.9272);
          const mat2 RG2 = mat2(0.7986,-0.6018,  0.6018, 0.7986);
          vec3 gSc1 = microScratchLayer(RG1 * uvG, 0.48, 0.013, 0.46, 19.3, gFW);
          vec3 gSc2 = microScratchLayer(RG2 * uvG, 1.85, 0.004, 0.50, 53.7, gFW);
          vec4 gPk  = microPockLayer(uvG, 1.25, 0.010, 0.036, 0.34, 29.1, gFW);
          float gMark = clamp(gSc1.x * 0.85 + gSc2.x * 0.90 + gPk.y * 0.72 + gPk.x * 0.42, 0.0, 1.0) * 0.24;
          // Uneven heavy-cast 10ft glass waviness + very subtle scratch normal warp for vague distorted reflections
          float wU = (vNoise2(uvG * 0.18 + vec2(1.3, 4.7)) - 0.5) * 0.10 + (vNoise2(uvG * 0.62 - vec2(2.1, 3.3)) - 0.5) * 0.04;
          float wV = (vNoise2(uvG * 0.18 + vec2(6.1, -1.9)) - 0.5) * 0.10 + (vNoise2(uvG * 0.62 + vec2(4.4, 1.2)) - 0.5) * 0.04;
          vec2 gScG = ((transpose(RG1) * gSc1.yz) * 0.35 + (transpose(RG2) * gSc2.yz) * 0.28 + gPk.zw * 0.32) * 0.10;
          vec3 Ng = normalize(N + uBasisR * (wU - gScG.x) + uBasisU * (wV - gScG.y));
          float ndhG = max(0.0, dot(Ng, H));
          float fG = 1.0 - max(0.0, dot(Ng, V));
          float fresG = fG * fG * fG;
          vec3 RrefG = reflect(-V, Ng);
          float earthReflG = smoothstep(-0.35, 0.85, dot(RrefG, -U));
          vec3 vagueRefl = mix(vec3(0.05, 0.07, 0.10), earthCol * 0.26 * (0.16 + 0.84 * uEarthDay), earthReflG);
          vec3 markCol = mix(vec3(0.24, 0.28, 0.34), vec3(0.78, 0.84, 0.92), 0.30 + 0.70 * max(ndl, uEarthDay * 0.55));
          float flGlint = 0.0;
          if (uFlashPos.w > 0.01 && uFlashDir.w > 1e-9) {
            vec3 toFG = vRelPos - uFlashPos.xyz;
            float dFG = length(toFG);
            if (dFG > 1e-8 && dFG < uFlashDir.w) {
              vec3 fRG = toFG / dFG;
              float cG = smoothstep(0.78, 0.96, dot(fRG, uFlashDir.xyz));
              float rngG = 1.0 - smoothstep(uFlashDir.w * 0.12, uFlashDir.w, dFG);
              flGlint = cG * rngG * rngG * uFlashPos.w;
            }
          }
          // High-Res Highlights-Only Scratched Mirror Glass (+ Live Analytical EVA Player Reflection!):
          // Crisp silver-mirror highlights (cloud crests, horizon limb, stars, sun & player rim) with ZERO muddy dark reflections + crisp micro-scratches!
          float rUp = dot(RrefG, U);
          // 1) High-res 3-octave sunlit cloud-top highlights below horizon (highlights-only: dark ocean stays clear/un-reflected!)
          float planetMask = smoothstep(0.04, -0.04, rUp);
          float cl1 = vNoise2(RrefG.xz * 7.5 + RrefG.xy * 3.8 + vec2(1.7, -2.3));
          float cl2 = vNoise2(RrefG.xz * 17.5 - RrefG.yz * 9.2 + vec2(4.1, 1.3));
          float cl3 = vNoise2(RrefG.xz * 36.0 + RrefG.xy * 18.0 - vec2(2.6, 5.1));
          float clRaw = smoothstep(0.42, 0.80, cl1 * 0.54 + cl2 * 0.30 + cl3 * 0.16);
          float clHi = pow(clRaw, 1.65); // Crisp mirror cloud highlights only!
          vec3 cloudHighlightRefl = mix(earthCol * 0.55, vec3(0.96, 0.99, 1.05), 0.82) * clHi * (0.24 + 1.15 * uEarthDay) * planetMask;
          // 2) Razor-sharp gleaming atmospheric horizon limb highlight
          float atmoLimb = exp(-pow((rUp - 0.015) * 20.0, 2.0)) * (0.28 + 1.18 * uEarthDay);
          vec3 limbReflCol = mix(earthCol, vec3(0.88, 0.96, 1.06), 0.68) * atmoLimb * 1.55;
          // 3) High-res crisp pinpoint star highlights above horizon
          vec3 starCell = floor(RrefG * 220.0);
          float starRnd = hash31(starCell);
          float starPt = smoothstep(0.9935, 0.9992, starRnd) * smoothstep(0.01, 0.10, rUp);
          vec3 starRefl = vec3(0.98, 1.00, 1.08) * starPt * 2.25;
          // 4) Blinding crisp reflected sun disc + tight optical glint
          float rSun = max(0.0, dot(RrefG, L));
          vec3 sunMirror = (vec3(1.85, 1.88, 1.95) * pow(rSun, 480.0) * 3.4 + vec3(0.98, 1.00, 1.08) * pow(rSun, 42.0) * 0.56) * uSunLit;

          // Crisp mirror-glass Fresnel curve: REAL pixel-perfect planar mirror FBO when active (EVA), procedural fallback ONLY in else branch!
          // One-way mirror / transmitted-light contrast effect: shining the EVA flashlight into the glass cuts local reflection & lowers opacity so you can peer inside!
          float beamCut = clamp(flGlint * 0.88, 0.0, 0.88);
          if (uReflValid > 0.5) {
            vec2 rUV = gl_FragCoord.xy / max(vec2(1.0), uViewport);
            // Tiny heavy-cast glass wave micro-distortion (keeps reflection crystal-clear & razor sharp!)
            rUV += vec2(wU, wV) * 0.0035;
            vec3 realRefl = texture(uReflTex, clamp(rUV, 0.002, 0.998)).rgb;
            float rLuma = dot(realRefl, vec3(0.2126, 0.7152, 0.0722));
            // Highlights-only black glass: dark space stays transparent for bridge consoles; sunlit Earth, clouds, Sun, stars & EVA astronaut reflect crystal clear!
            float hiGate = smoothstep(0.006, 0.065, rLuma);
            float mirrorW = mix(0.88, 1.00, fresG) * (1.0 - beamCut * 0.78);
            col = vec3(0.008, 0.011, 0.016)
                + realRefl * hiGate * mirrorW
                + sunMirror * 0.35 * (1.0 - beamCut * 0.55)
                + vec3(0.96, 1.00, 1.08) * pow(ndhG, 92.0) * 0.42 * uSunLit
                + markCol * gMark * (0.36 + 0.56 * max(uSunLit, uEarthDay * 0.75) + flGlint * 1.85);
            float baseAlpha = clamp(0.46 + fresG * 0.38 + clamp(rLuma * 1.25, 0.0, 0.50) * (1.0 - beamCut * 0.72) + gMark * 0.14, 0.46, 0.97);
            alpha = clamp(baseAlpha * (1.0 - beamCut * 0.52) + gMark * flGlint * 0.22, 0.18, 0.97);
          } else {
            vec3 mirrorScene = cloudHighlightRefl + limbReflCol + starRefl;
            // Fallback Analytical EVA Astronaut Reflection (only when FBO is unavailable!)
            if (uEvaRefl.w > 0.5) {
              vec3 rLoc = normalize(vec3(dot(RrefG, uBasisR), dot(RrefG, uBasisU), dot(RrefG, uBasisF)));
              vec3 toHead = (uEvaRefl.xyz + vec3(0.0, 0.54, 0.0)) - vLocalPos;
              float tH = dot(toHead, rLoc);
              float headHit = 0.0;
              vec3 headHi = vec3(0.0);
              if (tH > 0.2 && tH < 45.0) {
                vec3 dH = toHead - rLoc * tH;
                float r2H = dot(dH, dH);
                float radH = 0.26;
                if (r2H < radH * radH) {
                  float edgeH = sqrt(max(0.0, 1.0 - r2H / (radH * radH)));
                  headHit = smoothstep(0.0, 0.25, edgeH);
                  float rimH = pow(1.0 - edgeH, 2.0);
                  headHi = vec3(0.88, 0.94, 1.06) * (rimH * (0.55 + 0.85 * max(uSunLit, uEarthDay * 0.72)) + pow(max(0.0, edgeH), 5.5) * 0.48 * uSunLit);
                }
              }
              vec3 toTorso = (uEvaRefl.xyz - vec3(0.0, 0.05, 0.0)) - vLocalPos;
              float tB = dot(toTorso, rLoc);
              float bodyHit = 0.0;
              vec3 bodyHi = vec3(0.0);
              if (tB > 0.2 && tB < 45.0) {
                vec3 pB = vLocalPos + rLoc * tB - (uEvaRefl.xyz - vec3(0.0, 0.05, 0.0));
                float yClamp = clamp(pB.y, -0.78, 0.38);
                float wRad = mix(0.24, 0.17, smoothstep(0.30, -0.70, yClamp));
                float dB = length(vec3(pB.x, pB.y - yClamp, pB.z));
                if (dB < wRad) {
                  float edgeB = clamp(1.0 - dB / wRad, 0.0, 1.0);
                  bodyHit = smoothstep(0.0, 0.25, edgeB);
                  float rimB = pow(1.0 - edgeB, 2.4);
                  bodyHi = vec3(0.68, 0.78, 0.92) * rimB * (0.42 + 0.68 * max(uSunLit, uEarthDay * 0.62));
                }
              }
              float playerMask = max(headHit, bodyHit);
              if (playerMask > 0.01) {
                mirrorScene = mix(mirrorScene, vec3(0.004, 0.006, 0.010), playerMask * 0.92);
                mirrorScene += max(headHi, bodyHi) * 1.45;
              }
            }
            float mirrorW = mix(0.76, 1.00, fresG) * (1.0 - beamCut * 0.78);
            float reflLuma = clamp(length(mirrorScene) * 0.34, 0.0, 0.34);
            col = vec3(0.012, 0.016, 0.022)
                + mirrorScene * mirrorW
                + sunMirror * (1.0 - beamCut * 0.55)
                + vec3(0.96, 1.00, 1.08) * pow(ndhG, 92.0) * 0.52 * uSunLit
                + markCol * gMark * (0.44 + 0.64 * max(uSunLit, uEarthDay * 0.75) + flGlint * 1.85);
            float baseAlpha = clamp(0.56 + fresG * 0.36 + reflLuma * (1.0 - beamCut * 0.72) + atmoLimb * 0.12 + gMark * 0.16, 0.56, 0.96);
            alpha = clamp(baseAlpha * (1.0 - beamCut * 0.52) + gMark * flGlint * 0.22, 0.20, 0.96);
          }
        } else if (alpha < 0.96) {
          // Smooth vertical gradient orb helmet (EVA / exterior): 100% pitch-black on top -> ~60% black smoked sunglasses tint at bottom!
          float gradTopE = clamp((alpha - 0.66) / 0.295, 0.0, 1.0);
          vec3 visBase = mix(vec3(0.014, 0.018, 0.026), vec3(0.004, 0.005, 0.007), gradTopE);
          float visSpec = pow(max(0.0, dot(N, H)), mix(140.0, 48.0, gradTopE)) * mix(1.15, 0.35, gradTopE) * uSunLit;
          float visFres = pow(f1, 2.8);
          col = visBase + vec3(0.75, 0.85, 0.98) * (visSpec + visFres * mix(0.24, 0.12, gradTopE) * max(uSunLit, uEarthDay * 0.6));
          alpha = clamp(mix(0.60, 1.00, gradTopE) + visFres * 0.14 * (1.0 - gradTopE), 0.60, 1.00);
        }
      } else if (alpha < 0.65) {
        // COCKPIT INSIDE WINDSHIELD GLASS (3D ship-locked pane strictly BEHIND pilot, consoles, ceiling brow & cables — NEVER a camera lens overlay!)
        // High-frequency tiny hairline micro-scratches (scaled to monumental 50x100ft window -> delicate tiny hairlines, NOT giant streaks!)
        vec2 uvI = vLocalPos.xy * 6.5;
        float iFW = max(length(fwidth(uvI)), 1e-4);
        const mat2 RI1 = mat2(0.9272, 0.3746, -0.3746, 0.9272);
        const mat2 RI2 = mat2(0.7986,-0.6018,  0.6018, 0.7986);
        vec3 iSc1 = microScratchLayer(RI1 * uvI, 0.62, 0.0026, 0.34, 17.3, iFW);
        vec3 iSc2 = microScratchLayer(RI2 * uvI, 1.95, 0.0012, 0.38, 49.1, iFW);
        vec4 iPk  = microPockLayer(uvI, 1.35, 0.0032, 0.010, 0.22, 31.7, iFW);
        float iMark = clamp(iSc1.x * 0.78 + iSc2.x * 0.84 + iPk.y * 0.55 + iPk.x * 0.30, 0.0, 1.0);
        // Subtle light-reactive glint from Sun & Earth glow (tiny delicate hairlines, never distracting!)
        float sunForward = smoothstep(-0.25, 0.85, L.z) * uSunLit;
        float lightDrive = 0.22 + 0.34 * uEarthDay + 0.48 * sunForward;
        vec3 scCol = mix(vec3(0.76, 0.86, 0.96), vec3(1.00, 0.97, 0.92), sunForward * 0.65);
        // Faint corner/edge glass sheen only near the outer perimeter of the huge viewing pane
        float edgeHaze = smoothstep(0.62, 1.18, length(vec2(vLocalPos.x * 0.26, (vLocalPos.y - 1.25) * 0.85))) * 0.035 * (0.35 + 0.65 * max(uSunLit, uEarthDay));
        // Automotive-style dark sapphire-blue UV tint gradient band along the top of the windshield!
        float uvTopBand = smoothstep(1.68, 2.38, vLocalPos.y);
        vec3 uvTintCol = vec3(0.015, 0.055, 0.135);
        float scAlpha = clamp(iMark * 0.20 * lightDrive + edgeHaze, 0.0, 0.26);
        float uvAlpha = uvTopBand * uvTopBand * 0.48;
        col = mix(uvTintCol, scCol * (0.76 + 0.30 * lightDrive), clamp(scAlpha / max(0.001, scAlpha + uvAlpha), 0.0, 1.0));
        alpha = clamp(scAlpha + uvAlpha * (1.0 - scAlpha), 0.0, 0.62);
        if (alpha < 0.004) discard;
      } else if (alpha < 0.96) {
        // COCKPIT PILOT ORB HELMET: smooth vertical gradient from 100% opaque black on top -> ~60% black smoked sunglasses tint at bottom!
        float gradTopC = clamp((alpha - 0.66) / 0.295, 0.0, 1.0);
        float sunThroughV = smoothstep(-0.10, 0.55, L.z) * uSunLit;
        float visSpecC = pow(max(0.0, dot(N, H)), mix(120.0, 42.0, gradTopC)) * mix(0.95, 0.28, gradTopC) * sunThroughV;
        float visFresC = pow(f1, 2.8);
        vec3 baseC = mix(vec3(0.012, 0.016, 0.024), vec3(0.004, 0.005, 0.007), gradTopC);
        col = baseC + vec3(0.72, 0.84, 0.96) * (visSpecC + visFresC * mix(0.18, 0.08, gradTopC) * (0.45 + 0.85 * sunThroughV));
        alpha = clamp(mix(0.60, 1.00, gradTopC) + visFresC * 0.14 * (1.0 - gradTopC), 0.60, 1.00);
      } else {
        // COCKPIT INTERIOR: Soft, moody silhouette with a readable touch of interior bounce from windshield & consoles!
        float sunThroughWin = smoothstep(0.05, 0.45, L.z) * uSunLit;
        vec3 winLight = mix(vec3(0.09, 0.13, 0.19), mix(uAtmoDay * 0.78, vec3(0.92, 0.90, 0.88), 0.42), uSunLit);
        float frontFace = smoothstep(-0.22, 0.85, N.z);
        float rimWrap = pow(f1, 2.9) * smoothstep(-0.35, 0.65, N.z);
        // Localized Hologram & Console Light Emission across Cockpit Interior (Targeting amber, System Holo cyan-gold, Telemetry teal, Globe Holo cyan!)
        vec3 lpC = vLocalPos;
        vec3 cD0 = vec3(-1.42, 0.24, 0.25) - lpC;
        vec3 cD1 = vec3(-0.64, 0.30, 0.44) - lpC;
        vec3 cD2 = vec3( 0.64, 0.24, 0.44) - lpC;
        vec3 cD3 = vec3( 1.42, 0.28, 0.25) - lpC;
        float cA0 = 1.0 / (1.0 + dot(cD0, cD0) * 1.45);
        float cA1 = 1.0 / (1.0 + dot(cD1, cD1) * 0.95);
        float cA2 = 1.0 / (1.0 + dot(cD2, cD2) * 1.35);
        float cA3 = 1.0 / (1.0 + dot(cD3, cD3) * 0.95);
        float cW0 = cA0 * (0.28 + 0.72 * max(0.0, dot(N, normalize(cD0 + vec3(0.0, 1e-4, 0.0)))));
        float cW1 = cA1 * (0.30 + 0.70 * max(0.0, dot(N, normalize(cD1 + vec3(0.0, 1e-4, 0.0)))));
        float cW2 = cA2 * (0.28 + 0.72 * max(0.0, dot(N, normalize(cD2 + vec3(0.0, 1e-4, 0.0)))));
        float cW3 = cA3 * (0.30 + 0.70 * max(0.0, dot(N, normalize(cD3 + vec3(0.0, 1e-4, 0.0)))));
        float cHoloPulse = 0.95 + 0.05 * sin(uTime * 2.4 + lpC.x * 1.8);
        // Subtle moody console & hologram bounce (keeps the cockpit dark & dramatic while consoles glow brightly!)
        vec3 panelBounce = (vec3(0.42, 0.24, 0.09) * cW0 * 0.24
                          + vec3(0.20, 0.42, 0.56) * cW1 * 0.42
                          + vec3(0.12, 0.38, 0.32) * cW2 * 0.28
                          + vec3(0.16, 0.42, 0.54) * cW3 * 0.42) * cHoloPulse;
        // Whisper-subtle rear cockpit bulkhead/corridor light behind the pilot (keeps silhouette moody, never too bright!)
        vec3 rearL = normalize(vec3(0.08, 0.42, -0.90));
        float rearNdl = max(0.0, dot(N, rearL));
        vec3 rearH = normalize(rearL + V);
        float rearSpec = pow(max(0.0, dot(N, rearH)), rough < 0.12 ? 38.0 : 14.0) * (rough < 0.12 ? 0.11 : 0.032);
        vec3 rearCabinCol = vec3(0.052, 0.064, 0.086);
        vec3 rearFill = rearCabinCol * (0.16 + 0.84 * rearNdl);
        vec3 diffDark = baseCol * (vec3(0.010, 0.018, 0.030) + winLight * (frontFace * 0.09) + vec3(0.82, 0.80, 0.78) * ndl * 0.06 * sunThroughWin + panelBounce + rearFill);
        vec3 rimGlow = mix(baseCol * 1.15 + vec3(0.07), winLight, 0.72) * winLight * rimWrap * (0.48 + 0.42 * (1.0 - rough));
        // Solid obsidian helmet catches soft windshield rim + subtle rear cabin sheen + instrument-panel sheen (never flat pitch-black!)
        vec3 helmGlint = (rough < 0.12)
          ? (winLight * pow(f1, 2.9) * smoothstep(-0.30, 0.55, N.z) * 0.56 + vec3(0.92, 0.95, 1.0) * pow(ndh, 140.0) * 0.55 * sunThroughWin + vec3(0.06, 0.12, 0.18) * pow(f1, 2.2) * smoothstep(0.15, -0.55, N.y) + rearCabinCol * rearSpec * 1.35)
          : (panelBounce * 0.26 + winLight * spec * 0.12 * sunThroughWin + rearCabinCol * rearSpec);
        col = diffDark + rimGlow + helmGlint;
        // Subtle GlobaStrike signature midnight-blue/cyan cabin shadow floor (sleek, intentional dark tint instead of neutral gray or void-black!)
        vec3 cabinFloor = vec3(0.008, 0.017, 0.030) + baseCol * vec3(0.07, 0.12, 0.18);
        col = max(col, cabinFloor);
        if (alpha < 0.96) alpha = clamp(alpha + fres * 0.14, 0.82, 0.985);
      }

      // 3-Stage Engine Lighting Sequence:
      // ON:  1) Center smalls (x≈0, |y|>5.5) -> 2) Outer smalls (|x|>5, |y|>5.5) -> 3) Center big pill (|y|<=5.5, ONLY free of atmosphere!)
      // OFF: Reverse order (Center big -> Outer smalls -> Center smalls)!
      float engineVis = (abs(vLocalPos.y) <= 5.5)
        ? uEngVis.z
        : ((abs(vLocalPos.x) < 5.0) ? uEngVis.x : uEngVis.y);
      // In atmosphere, the 4 bottom VTOL leg jets NEVER turn off (keeps USC Gideus aloft in gravity!)
      if (uInAtmo > 0.5 && vLocalPos.y < -9.5 && vLocalPos.z > -10.0) {
        engineVis = max(engineVis, 0.92);
      }
      float rearAnyVis = max(uEngVis.x, max(uEngVis.y, uEngVis.z));
      // Real localized engine light bounce across the recessed rear bulkhead & nozzle barrels (colored by gear tint!)
      if (uIsExterior > 0.5 && rearAnyVis > 0.01 && emiss < 1.5 && vLocalPos.z < -43.5) {
        float aftMask = smoothstep(-43.5, -45.8, vLocalPos.z);
        vec2 qPillB = vec2(max(0.0, abs(vLocalPos.x) - 10.5), abs(vLocalPos.y));
        float dPill = length(qPillB);
        float dCtrS = length(vec2(abs(vLocalPos.x), abs(abs(vLocalPos.y) - 10.6)));
        float dOutS = length(vec2(abs(abs(vLocalPos.x) - 10.0), abs(abs(vLocalPos.y) - 10.6)));
        float nearEng = (uEngVis.z / (1.0 + dPill * dPill * 0.042))
                      + (0.38 * uEngVis.x / (1.0 + dCtrS * dCtrS * 0.085))
                      + (0.45 * uEngVis.y / (1.0 + dOutS * dOutS * 0.085));
        // Nozzle side barrels & recessed bulkhead catch real grazing/aft bounce from the active plasma plumes!
        float rearBounceFace = clamp(0.32 + 0.68 * max(0.0, -N.z * 0.65 + (1.0 - abs(N.z)) * 0.85), 0.0, 1.0);
        float bStr = (0.14 + 0.26 * clamp(uGearLevel * 0.25, 0.0, 1.0)) * aftMask * nearEng * rearBounceFace;
        col += baseCol * uGearTint * bStr * 1.65 + uGearTint * (bStr * 0.14 * (1.0 - rough));
      }
      if (emiss < -0.5) {
        // Slightest razor-thin orange heat ring STRICTLY at the inner plasma-to-metal contact lip (NEVER the whole nozzle!)
        if (engineVis > 0.01 && uRimHeat > 0.01) {
          float rearZ = smoothstep(-48.70, -48.92, vLocalPos.z);
          float contactRing = 0.0;
          if (abs(vLocalPos.y) > 5.5) {
            // 6 circular outer jets: plasma bore radius = 2.2m -> hairline contact ring strictly at r = 2.15..2.58m!
            vec2 jC = vec2((abs(vLocalPos.x) > 5.0) ? sign(vLocalPos.x) * 10.0 : 0.0, sign(vLocalPos.y) * 10.6);
            float rNoz = length(vLocalPos.xy - jC);
            contactRing = rearZ * (1.0 - smoothstep(2.22, 2.62, rNoz));
          } else {
            // Center pill jet: plasma core 24.4 x 5.8m (half-straight 9.3m, r=2.9m) -> contact hairline at r = 2.9..3.32m!
            vec2 qP = vec2(max(0.0, abs(vLocalPos.x) - 9.3), abs(vLocalPos.y));
            float rPill = length(qP);
            contactRing = rearZ * (1.0 - smoothstep(2.92, 3.34, rPill));
          }
          float vtolEdge = smoothstep(-9.95, -10.35, vLocalPos.y) * step(-10.0, vLocalPos.z);
          float lipMask = max(contactRing, vtolEdge * 0.75);
          vec3 lipGlow = vec3(1.15, 0.34, 0.06) * uRimHeat * lipMask * engineVis;
          col += lipGlow;
        }
      } else if (emiss > 1.5) {
        if (engineVis < 0.01) {
          col = baseCol * 0.04;
        } else {
          // Mechanical Iris Aperture (6 outer circles: pinhole -> full open) & Slit-to-Mouth Aperture (center pill: thin ovoid -> full pill!)
          // Each engine stage uses its own staggered uEngGear (x=center smalls, y=outer smalls, z=center big) for up/down gear cascades!
          bool isOuterJet = (abs(vLocalPos.y) > 6.0);
          float stageGear = isOuterJet
            ? ((abs(vLocalPos.x) < 5.0) ? uEngGear.x : uEngGear.y)
            : uEngGear.z;
          vec2 jCtr = vec2(0.0, 0.0);
          float apOpenMask = 1.0;
          float rimBounce = 0.0;
          float rNormAp = 0.0;
          if (isOuterJet) {
            jCtr.y = sign(vLocalPos.y) * 10.6;
            jCtr.x = (abs(vLocalPos.x) > 5.0) ? sign(vLocalPos.x) * 10.0 : 0.0;
            float rDist = length(vLocalPos.xy - jCtr);
            float gFrac = clamp(stageGear / 5.0, 0.0, 1.0);
            float rOpen = mix(0.42, 2.24, pow(gFrac, 0.88));
            apOpenMask = 1.0 - smoothstep(rOpen - 0.12, rOpen + 0.08, rDist);
            rimBounce = smoothstep(0.32, 0.0, abs(rDist - rOpen));
            rNormAp = clamp(rDist / max(0.25, rOpen), 0.0, 1.0);
          } else {
            // Center pill vent: white jet flame starts as a sleek thin OVOID at G4.1 (3.2) -> graduates smoothly notch-by-notch into the full pill mouth at G5.5 (5.0)!
            float pillAp = smoothstep(3.15, 5.0, stageGear);
            // Thin ovoid SDF (tapered rounded oval ends, never a thin rectangle!)
            float ellRx = mix(10.4, 12.2, pillAp);
            float ellRy = mix(0.36, 2.92, pillAp);
            float ellNorm = length(vLocalPos.xy / vec2(ellRx, ellRy));
            // Full pill SDF (24.4 x 5.8m capsule)
            vec2 qPill = vec2(max(0.0, abs(vLocalPos.x) - 9.3), abs(vLocalPos.y));
            float pillNorm = length(qPill) / 2.92;
            float flameNorm = mix(ellNorm, pillNorm, smoothstep(0.15, 0.95, pillAp));
            apOpenMask = 1.0 - smoothstep(0.92, 1.05, flameNorm);
            rimBounce = smoothstep(0.18, 0.0, abs(flameNorm - 1.0));
            rNormAp = clamp(flameNorm, 0.0, 1.0);
          }

          vec2 dNoz = vLocalPos.xy - jCtr;
          float ang = atan(dNoz.y, dNoz.x);
          float burble = sin(uTime * 15.0 + ang * 4.0 + jCtr.x * 0.7) * 0.34
                       + sin(uTime * 27.0 - ang * 7.0 + jCtr.y * 0.9) * 0.24
                       + cos(uTime * 43.0 + ang * 11.0 - vLocalPos.x * 1.4) * 0.16;
          float wobbleRad = clamp(rNormAp * 0.78 + pow(1.0 - ndv, 1.35) * 0.28 + burble * 0.14, 0.0, 1.0);
          float candleFlicker = 0.93 + 0.07 * sin(uTime * 19.0 + jCtr.x * 1.3 + jCtr.y * 0.8)
                              + 0.04 * cos(uTime * 37.0 + ang * 3.0);

          float isIdle = 1.0 - smoothstep(0.05, 0.45, uGearLevel);
          vec3 sunCore = vec3(3.15, 3.25, 3.45);
          vec3 idleHalo = vec3(0.46, 0.82, 1.30);
          float edgeBlend = smoothstep(0.36, 0.90, wobbleRad);
          vec3 idleCol = mix(sunCore * 0.96, idleHalo * (1.28 + 0.24 * burble), edgeBlend * 0.72) * candleFlicker;
          vec3 activeEdge = mix(vec3(0.78, 0.90, 1.05), uGearTint, 0.20);
          vec3 activeCol = mix(sunCore * (1.12 + 0.35 * uThrustGlow), activeEdge * 1.55, edgeBlend * 0.46) * candleFlicker;
          vec3 plasmaCol = mix(activeCol, idleCol, isIdle) * engineVis;
          // Dark gunmetal aperture iris blades / horizontal baffle shutters outside the open glowing slit/pinhole
          vec3 shutterCol = vec3(0.026, 0.030, 0.038) + uGearTint * (0.28 * rimBounce * engineVis);
          col = mix(shutterCol, col + plasmaCol, apOpenMask);
        }
      } else if (emiss > 0.01) {
        col += baseCol * emiss * 1.85;
      }

      fragColor = vec4(filmicTM(col, uExposure), alpha);
      // Exact per-fragment logarithmic depth (eliminates meter-scale depth bow across giant 87m hull triangles!)
      gl_FragDepth = (uLogF > 0.0)
        ? log2(max(1e-7, vFragW * uLogC + 1.0)) * uLogF
        : gl_FragCoord.z;
    }
  `;

  // ---- Dangerous Crackling 3D Plasma Exhaust Plumes (Star Destroyer / Kylo Ren / Prometheus Inspo!) ----
  const PLUME_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;   // x,y = cross-section, z = 0 (nozzle) -> -1 (plume tip)
    layout(location = 1) in vec2 aUV;    // x = radial angle [0..1], y = axial [0..1] (0=root, 1=tip)

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform vec3 uPlumeScale;  // (rx, ry, length) in meters
    uniform float uScale;      // metersToWorld
    uniform float uLogC;
    uniform float uLogF;
    uniform float uTime;
    uniform float uInstab;     // Kylo-style volatile flicker amplitude
    uniform float uG5Bar;      // 0..1 morphs tapered plumes into complete solid bars/cylinders of light at G5!
    uniform float uIsPill;     // 1 = wide central pill bar, 0 = circular cylinder

    out vec2 vUV;
    out float vAxial;
    out vec3 vRelPos;
    out vec3 vPlumeN;

    void main() {
      float ax = aUV.y;
      float th = aUV.x * 6.2831853;
      // Clean protruding plasma tongue / egg (G1-G4) -> complete straight bars/cylinders of light at G5!
      float eggProfile = 0.98 + sin(ax * 3.14159) * 0.04;
      float irreg = 1.0 + (sin(uTime * 19.0 + th * 3.0 + ax * 5.0) * 0.036 + cos(uTime * 31.0 - th * 5.0 + ax * 7.0) * 0.022) * uInstab * (1.0 - uG5Bar * 0.72);
      float lenShimmer = 1.0 + (sin(uTime * 37.0 + th * 2.0) * 0.045 + cos(uTime * 59.0 - th * 3.0) * 0.030) * uInstab * ax * (1.0 - uG5Bar * 0.55);
      float skewX = sin(uTime * 26.0 + ax * 6.5) * 0.024 * ax * uInstab * (1.0 - uG5Bar * 0.80);
      float skewY = cos(uTime * 22.0 - ax * 6.0) * 0.024 * ax * uInstab * (1.0 - uG5Bar * 0.80);
      vec2 tapXY = vec2(aPos.x * eggProfile * irreg + skewX, aPos.y * eggProfile * irreg + skewY);
      // At G5, untapered straight cylinder (outer 6 jets) or full-width straight pill bar (center jet)!
      vec2 barXY = uIsPill > 0.5
        ? vec2(clamp(cos(th) * 1.45, -1.0, 1.0), clamp(sin(th) * 1.15, -1.0, 1.0))
        : vec2(cos(th), sin(th));
      vec2 finXY = mix(tapXY, barXY * (0.96 + 0.04 * irreg), uG5Bar);
      float finZ = mix(aPos.z, -ax, uG5Bar);
      vec3 lp = vec3(finXY.x * uPlumeScale.x, finXY.y * uPlumeScale.y, finZ * uPlumeScale.z * lenShimmer);
      vec3 relPos = uOriginRel + (uBasisR * lp.x + uBasisU * lp.y + uBasisF * lp.z) * uScale;
      vUV = aUV;
      vAxial = ax;
      vRelPos = relPos;
      // Blend normal cleanly toward -uBasisF (rearward) so wide pill tongue & G5 bars stay solid & opaque from behind!
      vec3 radialN = uBasisR * (finXY.x * 0.72) + uBasisU * (finXY.y * 0.72);
      vPlumeN = normalize(radialN - uBasisF * (0.55 + ax * 0.75));
      vec4 clip = uVPRel * vec4(relPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const PLUME_FS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    in float vAxial;
    in vec3 vRelPos;
    in vec3 vPlumeN;

    uniform vec3 uGearTint;
    uniform float uPlumeAlpha;
    uniform float uTime;
    uniform float uInstab;
    uniform float uExposure;
    uniform float uG5Bar;

    out vec4 fragColor;

    void main() {
      float ax = clamp(vAxial, 0.0, 1.0);
      // G1-G4: solid vent mouth dissolving smoothly into blurry translucent tips; G5: solid bars/cylinders of light!
      vec3 V = normalize(-vRelPos);
      vec3 N = normalize(vPlumeN);
      float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
      float edgeSoft = smoothstep(mix(0.08, 0.02, uG5Bar), mix(0.48, 0.24, uG5Bar), ndv);
      float tipFade = 1.0 - smoothstep(mix(0.22, 0.84, uG5Bar), mix(0.74, 0.99, uG5Bar), ax);
      float coreOpaque = edgeSoft * tipFade;
      float tipMist = pow(ndv, mix(1.45, 0.85, uG5Bar)) * pow(1.0 - ax, mix(2.30, 0.75, uG5Bar));
      float pulse = 0.95 + 0.05 * sin(uTime * 24.0 - ax * 8.0);
      vec3 softTint = mix(vec3(0.76, 0.90, 1.0), uGearTint, 0.52);
      vec3 col = mix(softTint, vec3(1.16, 1.19, 1.24), clamp(coreOpaque * 0.92 + exp(-ax * 3.0) * 0.45 + uG5Bar * 0.22, 0.0, 1.0)) * pulse;
      float a = clamp(max(coreOpaque * 0.98, tipMist * 0.62) * uPlumeAlpha, 0.0, 0.99);
      fragColor = vec4(col, a);
    }
  `;

  // ---- 1-Draw-Call Soft Optical Jet Glow Aura (7 Camera-Facing Radial Gaussian Halos — Idle + Active!) ----
  const HALO_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aCenter; // Nozzle center in ship-local meters
    layout(location = 1) in vec2 aCorner; // (-1..1, -1..1) quad corner
    layout(location = 2) in vec2 aSize;   // (rx, ry) halo half-extents in meters

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform float uScale;
    uniform float uLogC;
    uniform float uLogF;
    uniform float uHaloScale; // Grows slightly with thrust/gear
    uniform float uTime;
    uniform vec3  uEngVis;    // x = center smalls, y = outer smalls, z = center big (space-only!)
    uniform vec3  uAperture;  // x = center smalls ap, y = outer smalls ap, z = center pill vertical mouth ap

    out vec2 vUV;
    out float vPulse;

    void main() {
      bool isCenterPill = (abs(aCenter.y) <= 5.5);
      bool isCtrSmall = (!isCenterPill && abs(aCenter.x) < 5.0);
      float stageW = isCenterPill ? uEngVis.z : (isCtrSmall ? uEngVis.x : uEngVis.y);
      vec3 centerRel = uOriginRel + (uBasisR * aCenter.x + uBasisU * aCenter.y + uBasisF * aCenter.z) * uScale;
      // Camera-facing billboard basis aligned with ship Up so wide pill halo stays horizontal!
      vec3 toCam = normalize(-centerRel);
      vec3 billR = normalize(cross(uBasisU, toCam));
      vec3 billU = cross(toCam, billR);
      float pulse = 0.94 + 0.06 * sin(uTime * 17.0 + aCenter.x * 0.9 + aCenter.y * 1.1)
                  + 0.04 * cos(uTime * 31.0 - aCenter.x * 1.7);
      vec2 apScale = isCenterPill
        ? vec2(mix(0.84, 1.0, uAperture.z), mix(0.24, 1.0, uAperture.z))
        : vec2(mix(0.36, 1.0, isCtrSmall ? uAperture.x : uAperture.y));
      vec2 sz = aSize * apScale * uHaloScale * pulse * (0.45 + 0.55 * stageW) * uScale;
      vec3 relPos = centerRel + billR * (aCorner.x * sz.x) + billU * (aCorner.y * sz.y);
      vUV = aCorner;
      vPulse = pulse * stageW;
      vec4 clip = uVPRel * vec4(relPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const HALO_FS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    in float vPulse;

    uniform vec3 uGearTint;
    uniform float uHaloAlpha;
    uniform float uExposure;

    out vec4 fragColor;

    void main() {
      float r2 = dot(vUV, vUV);
      float mask = smoothstep(1.0, 0.04, sqrt(r2));
      // Compact, focused gear-colored optical bloom (light blue at idle/G1, distinct colors per gear, hot white inner core!)
      float coreG = exp(-r2 * 8.5) * 0.42;
      float outerG = exp(-r2 * 2.35) * 0.48;
      float glow = (coreG + outerG) * mask * vPulse;
      vec3 gearCol = mix(vec3(0.38, 0.82, 1.0), uGearTint, 0.88);
      vec3 col = mix(gearCol, vec3(1.15, 1.18, 1.26), exp(-r2 * 7.8));
      fragColor = vec4(col * glow * uHaloAlpha * uExposure, 1.0);
    }
  `;

  function buildNozzleHalos(gl) {
    // 7 rear jets: focused optical bloom halos hugging each engine cleanly without flooding the hull flanks!
    const specs = [
      [  0.0,   0.0, -50.6, 30.0, 15.0],
      [-10.0,  10.6, -50.6, 10.5, 10.5],
      [  0.0,  10.6, -50.6, 10.5, 10.5],
      [ 10.0,  10.6, -50.6, 10.5, 10.5],
      [-10.0, -10.6, -50.6, 10.5, 10.5],
      [  0.0, -10.6, -50.6, 10.5, 10.5],
      [ 10.0, -10.6, -50.6, 10.5, 10.5]
    ];
    const verts = [];
    const indices = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let s = 0; s < specs.length; s++) {
      const [cx, cy, cz, sx, sy] = specs[s];
      const base = s * 4;
      for (let c = 0; c < 4; c++) {
        verts.push(cx, cy, cz, corners[c][0], corners[c][1], sx, sy);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 7 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 20);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- 1-Draw-Call True 3D Floating Tabletop Hologram Shader (Solar System Orrery / Struck Globe!) ----
  const HOLO_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;   // Local vertex offset (for orbiting planets: sphere offset around planet center)
    layout(location = 1) in vec4 aColor; // RGB + base alpha
    layout(location = 2) in vec4 aMeta;  // (orbitRadius, orbitSpeed, orbitPhase, kind: 0=static, 1=planet, 2=globe)

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform vec3 uTablePos;  // Hologram center in cockpit/ship-local meters
    uniform float uScale;    // 1.0 in cockpit view, metersToWorld in exterior bridge
    uniform float uHoloScale;// 1.0 in cockpit view, ~5.5 in exterior bridge
    uniform float uLogC;
    uniform float uLogF;
    uniform float uTime;

    out vec4 vColor;
    out float vLocalY;
    out float vRim;

    void main() {
      vec3 p = aPos * uHoloScale;
      if (aMeta.w > 1.5) {
        // Gentle slow rotation for struck 3D globe hologram
        float a = uTime * 0.14;
        float ca = cos(a), sa = sin(a);
        p = vec3(p.x * ca + p.z * sa, p.y, -p.x * sa + p.z * ca);
      } else if (aMeta.w > 0.5) {
        // Calm, glacial game-speed orbital drift on the simplified solar system hologram!
        float a = aMeta.z + uTime * aMeta.y;
        p += vec3(cos(a) * aMeta.x * uHoloScale, 0.0, sin(a) * aMeta.x * uHoloScale);
      }
      // Subtle 10° tilt toward pilot so 3D orbits & globe depth read crisply over the flat glass table
      float tX = 0.18;
      float ct = cos(tX), st = sin(tX);
      vec3 pt = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
      vec3 lp = uTablePos + pt;
      vec3 relPos = uOriginRel + (uBasisR * lp.x + uBasisU * lp.y + uBasisF * lp.z) * uScale;
      vColor = aColor;
      vLocalY = pt.y / max(0.01, uHoloScale);
      // Approximate radial silhouette Fresnel rim for volumetric hologram depth
      vec3 radial = normalize(vec3(pt.x, pt.y - 0.015 * uHoloScale, pt.z) + vec3(1e-5));
      vRim = pow(1.0 - abs(radial.z), 1.6);
      vec4 clip = uVPRel * vec4(relPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const HOLO_FS = `#version 300 es
    precision highp float;
    in vec4 vColor;
    in float vLocalY;
    in float vRim;
    uniform float uTime;
    uniform vec3 uHoloTint;
    uniform float uHoloPulse;
    out vec4 fragColor;
    void main() {
      float scan = 0.84 + 0.16 * sin(vLocalY * 320.0 - uTime * 8.5);
      float flick = 0.96 + 0.04 * sin(uTime * 19.0);
      float pulse = 1.0 + uHoloPulse * (0.16 * sin(uTime * 5.2));
      vec3 tinted = vColor.rgb * uHoloTint;
      vec3 col = tinted * (0.86 + 0.42 * vRim) * scan * flick * pulse;
      fragColor = vec4(col, min(1.0, vColor.a * (0.92 + 0.22 * vRim)));
    }
  `;

  // ---- Build 3D Floating Holographic Solar System (Projector Cone + 3D Orbits + Sun + 5 Orbiting 3D Planets!) ----
  function buildHoloSystem(gl) {
    const verts = [];
    const indices = [];
    let vc = 0;
    const addTri = (a, b, c, col, meta) => {
      for (const p of [a, b, c]) {
        verts.push(p[0], p[1], p[2], col[0], col[1], col[2], col[3], meta[0], meta[1], meta[2], meta[3]);
      }
      indices.push(vc, vc + 1, vc + 2);
      vc += 3;
    };
    const addSphere = (cx, cy, cz, r, segs, rings, col, meta) => {
      const base = vc;
      for (let j = 0; j <= rings; j++) {
        const th = (j / rings) * Math.PI;
        const st = Math.sin(th), ct = Math.cos(th);
        for (let i = 0; i <= segs; i++) {
          const ph = (i / segs) * Math.PI * 2;
          verts.push(cx + Math.cos(ph) * st * r, cy + ct * r, cz + Math.sin(ph) * st * r,
            col[0], col[1], col[2], col[3], meta[0], meta[1], meta[2], meta[3]);
          vc++;
        }
      }
      const stride = segs + 1;
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < segs; i++) {
          const a = base + j * stride + i, b = a + stride;
          indices.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
    };
    const addRing = (r, w, y, segs, col, meta) => {
      const r0 = Math.max(0.001, r - w * 0.5), r1 = r + w * 0.5;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        addTri([c0 * r0, y, s0 * r0], [c0 * r1, y, s0 * r1], [c1 * r1, y, s1 * r1], col, meta);
        addTri([c0 * r0, y, s0 * r0], [c1 * r1, y, s1 * r1], [c1 * r0, y, s1 * r0], col, meta);
      }
    };
    const S0 = [0, 0, 0, 0];
    // Ultra-minimal, calm 3D Solar System: 4 clean hairline orbits + tiny Sun dot + 4 tiny planets at glacial game-speed!
    const orbits = [
      { r: 0.052, spd: 0.012, ph: 0.6, rad: 0.0055, col: [0.76, 0.80, 0.86, 0.88] },
      { r: 0.088, spd: 0.008, ph: 2.3, rad: 0.0075, col: [0.36, 0.88, 1.00, 0.96] }, // Earth
      { r: 0.124, spd: 0.005, ph: 4.1, rad: 0.0060, col: [0.92, 0.58, 0.42, 0.88] },
      { r: 0.162, spd: 0.003, ph: 1.4, rad: 0.0095, col: [0.84, 0.78, 0.68, 0.88] }
    ];
    for (let i = 0; i < orbits.length; i++) {
      const o = orbits[i];
      addRing(o.r, i === 1 ? 0.0018 : 0.0012, 0, 40, i === 1 ? [0.34, 0.88, 1.0, 0.46] : [0.24, 0.72, 1.0, 0.22], S0);
      addSphere(0, 0, 0, o.rad, 8, 6, o.col, [o.r, o.spd, o.ph, 1]);
    }
    // Single clean tiny glowing Sun sphere at center (no busy projector cone or double corona!)
    addSphere(0, 0, 0, 0.016, 10, 7, [1.0, 0.88, 0.58, 0.96], S0);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 11 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 28);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- Build 3D Floating Holographic Struck Planet Globe (when planet is impacted!) ----
  function buildHoloGlobe(gl) {
    const verts = [];
    const indices = [];
    let vc = 0;
    const addTri = (a, b, c, col, meta) => {
      for (const p of [a, b, c]) {
        verts.push(p[0], p[1], p[2], col[0], col[1], col[2], col[3], meta[0], meta[1], meta[2], meta[3]);
      }
      indices.push(vc, vc + 1, vc + 2);
      vc += 3;
    };
    const G2 = [0, 0, 0, 2];
    // 1. Clean minimalist translucent 3D holographic globe (no noisy projector cone!)
    const R = 0.072, segs = 20, rings = 12;
    const base = vc;
    for (let j = 0; j <= rings; j++) {
      const th = (j / rings) * Math.PI;
      const st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i <= segs; i++) {
        const ph = (i / segs) * Math.PI * 2;
        verts.push(Math.cos(ph) * st * R, 0.015 + ct * R, Math.sin(ph) * st * R,
          0.22, 0.85, 0.78, 0.24, 0, 0, 0, 2);
        vc++;
      }
    }
    const strideS = segs + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segs; i++) {
        const a = base + j * strideS + i, b = a + strideS;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    // 2. Crisp minimal latitude rings
    for (const lat of [-0.55, 0.0, 0.55]) {
      const ry = 0.015 + lat * R;
      const rr = Math.sqrt(Math.max(0.001, 1 - lat * lat)) * (R + 0.0015);
      const w = 0.0016;
      for (let i = 0; i < 36; i++) {
        const a0 = (i / 36) * Math.PI * 2, a1 = ((i + 1) / 36) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        addTri([c0 * (rr - w), ry, s0 * (rr - w)], [c0 * (rr + w), ry, s0 * (rr + w)], [c1 * (rr + w), ry, s1 * (rr + w)], [0.35, 0.95, 0.86, 0.52], G2);
        addTri([c0 * (rr - w), ry, s0 * (rr - w)], [c1 * (rr + w), ry, s1 * (rr + w)], [c1 * (rr - w), ry, s1 * (rr - w)], [0.35, 0.95, 0.86, 0.52], G2);
      }
    }
    // Record baseCount before the radial impact pin so pristine planets (impacts === 0) NEVER show a fake red pin!
    const baseCount = indices.length;
    // 3. Crisp 3D Impact Pin stuck radially into the planet surface (drawn ONLY when impacts > 0!)
    const pDir = [0.62, 0.34, -0.70];
    const pLen = Math.hypot(pDir[0], pDir[1], pDir[2]) || 1;
    const nx = pDir[0] / pLen, ny = pDir[1] / pLen, nz = pDir[2] / pLen;
    // Build tangent basis (t1, t2) perpendicular to radial pin axis
    let t1x = -nz, t1y = 0, t1z = nx;
    const t1l = Math.hypot(t1x, t1y, t1z) || 1;
    t1x /= t1l; t1z /= t1l;
    const t2x = ny * t1z - nz * t1y, t2y = nz * t1x - nx * t1z, t2z = nx * t1y - ny * t1x;
    const pBase = [nx * R, 0.015 + ny * R, nz * R];
    const pTip  = [nx * (R + 0.036), 0.015 + ny * (R + 0.036), nz * (R + 0.036)];
    const shaftR = 0.0018, shaftSegs = 6;
    for (let i = 0; i < shaftSegs; i++) {
      const a0 = (i / shaftSegs) * Math.PI * 2, a1 = ((i + 1) / shaftSegs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [pBase[0] + (t1x * c0 + t2x * s0) * shaftR, pBase[1] + (t1y * c0 + t2y * s0) * shaftR, pBase[2] + (t1z * c0 + t2z * s0) * shaftR];
      const b1 = [pBase[0] + (t1x * c1 + t2x * s1) * shaftR, pBase[1] + (t1y * c1 + t2y * s1) * shaftR, pBase[2] + (t1z * c1 + t2z * s1) * shaftR];
      const u0 = [pTip[0]  + (t1x * c0 + t2x * s0) * shaftR, pTip[1]  + (t1y * c0 + t2y * s0) * shaftR, pTip[2]  + (t1z * c0 + t2z * s0) * shaftR];
      const u1 = [pTip[0]  + (t1x * c1 + t2x * s1) * shaftR, pTip[1]  + (t1y * c1 + t2y * s1) * shaftR, pTip[2]  + (t1z * c1 + t2z * s1) * shaftR];
      addTri(b0, u0, u1, [1.0, 0.42, 0.28, 0.92], G2);
      addTri(b0, u1, b1, [1.0, 0.42, 0.28, 0.92], G2);
    }
    // Tiny crisp pinhead cap right at the outer tip of the needle!
    const headR = 0.0052;
    const hBase = vc;
    for (let j = 0; j <= 5; j++) {
      const th = (j / 5) * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i <= 8; i++) {
        const ph = (i / 8) * Math.PI * 2;
        verts.push(pTip[0] + Math.cos(ph) * st * headR, pTip[1] + ct * headR, pTip[2] + Math.sin(ph) * st * headR,
          1.0, 0.32, 0.20, 0.98, 0, 0, 0, 2);
        vc++;
      }
    }
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 8; i++) {
        const a = hBase + j * 9 + i, b = a + 9;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 11 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 28);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length, baseCount };
  }

  // ---- Build 3D Tabletop Hologram: Current Projectile / Asteroid Impactor (Outer-Left Strike Console!) ----
  function buildHoloProjectile(gl) {
    const verts = [];
    const indices = [];
    let vc = 0;
    const R = 0.062, segs = 14, rings = 9;
    const base = vc;
    for (let j = 0; j <= rings; j++) {
      const th = (j / rings) * Math.PI;
      const st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i <= segs; i++) {
        const ph = (i / segs) * Math.PI * 2;
        const dx = Math.cos(ph) * st, dy = ct, dz = Math.sin(ph) * st;
        // Faceted organic asteroid lumpiness
        const lump = 1.0 + 0.16 * Math.sin(dx * 5.2 + dy * 3.7) * Math.cos(dz * 4.8) + 0.09 * Math.sin(dy * 8.1 - dx * 6.3);
        const rr = R * lump;
        verts.push(dx * rr * 1.12, 0.025 + dy * rr * 0.90, dz * rr * 1.04,
          1.00, 0.56, 0.28, 0.34, 0, 0, 0, 2);
        vc++;
      }
    }
    const strideS = segs + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segs; i++) {
        const a = base + j * strideS + i, b = a + strideS;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    // Crisp glowing target lock ring orbiting the holographic projectile
    const ringSegs = 28, rIn = 0.088, rOut = 0.094;
    const rBase = vc;
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      verts.push(ca * rIn,  0.025, sa * rIn,  1.0, 0.72, 0.38, 0.42, 0, 0, 0, 2);
      verts.push(ca * rOut, 0.025, sa * rOut, 1.0, 0.72, 0.38, 0.42, 0, 0, 0, 2);
      vc += 2;
    }
    for (let i = 0; i < ringSegs; i++) {
      const k = rBase + i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 11 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 28);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- 1-Draw-Call Live Diegetic Cockpit MFD Screen Shader (MAP / GLOBE / STRIKE / TELEMETRY!) ----
  const MFD_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec2 aUV;

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform float uScale;
    uniform float uLogC;
    uniform float uLogF;

    out vec2 vUV;

    void main() {
      vec3 relPos = uOriginRel + (uBasisR * aPos.x + uBasisU * aPos.y + uBasisF * aPos.z) * uScale;
      vUV = aUV;
      vec4 clip = uVPRel * vec4(relPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const MFD_FS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uMfdTex;
    uniform float uHoloMode;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uMfdTex, vUV);
      if (uHoloMode > 0.5) {
        // Pure floating holographic light (ZERO glass panel or rectangular border — only glowing speed, units & engine openings float in air!)
        float luma = max(c.r, max(c.g, c.b));
        float scan = 0.88 + 0.12 * sin(vUV.y * 360.0);
        float a = smoothstep(0.06, 0.34, luma);
        if (a < 0.01) discard;
        vec3 holoCol = c.rgb * 1.38 * scan;
        fragColor = vec4(holoCol, clamp(a * 0.96, 0.0, 0.98));
        return;
      }
      // Soft moody holographic scanline glow (never harsh!)
      float scan = 0.90 + 0.10 * sin(vUV.y * 220.0);
      fragColor = vec4(c.rgb * scan * 0.76, 1.0);
    }
  `;

  // ---- Crisp HiDPI Unshaded Pure-White High-Speed Engine Sparks ----
  const SPARK_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec4 aSeed; // x=jetIdx(0..6), y=phase, z=ang, w=radFrac
    layout(location = 1) in vec2 aTail; // x=0(head) or 1(tail), y=streakLenMeters

    uniform mat4 uVPRel;
    uniform vec3 uOriginRel;
    uniform vec3 uBasisR;
    uniform vec3 uBasisU;
    uniform vec3 uBasisF;
    uniform float uScale;
    uniform float uLogC;
    uniform float uLogF;
    uniform float uTime;
    uniform float uSparkStr; // 0..1 based on speed/gear
    uniform float uDpr;

    out float vAlpha;

    void main() {
      float life = fract(aSeed.y + uTime * (1.35 + aSeed.w * 2.1));
      float travel = 1.0 - pow(1.0 - life, 1.75);
      int jIdx = int(aSeed.x + 0.5);
      vec3 jOff = vec3(0.0, 0.0, -49.0);
      float rx = 11.4, ry = 2.6;
      if (jIdx == 1) { jOff = vec3(-10.0,  10.6, -49.0); rx = 1.9; ry = 1.9; }
      else if (jIdx == 2) { jOff = vec3(  0.0,  10.6, -49.0); rx = 1.9; ry = 1.9; }
      else if (jIdx == 3) { jOff = vec3( 10.0,  10.6, -49.0); rx = 1.9; ry = 1.9; }
      else if (jIdx == 4) { jOff = vec3(-10.0, -10.6, -49.0); rx = 1.9; ry = 1.9; }
      else if (jIdx == 5) { jOff = vec3(  0.0, -10.6, -49.0); rx = 1.9; ry = 1.9; }
      else if (jIdx == 6) { jOff = vec3( 10.0, -10.6, -49.0); rx = 1.9; ry = 1.9; }

      // Strictly STRAIGHT aft stream (zero lateral fanning out!)
      float rad = 0.20 + 0.78 * sqrt(aSeed.w);
      float zDist = travel * (22.0 + 58.0 * uSparkStr) + aTail.x * aTail.y * (0.45 + 0.75 * uSparkStr);
      vec3 lp = jOff + vec3(cos(aSeed.z) * rx * rad, sin(aSeed.z) * ry * rad, -zDist);
      vec3 relPos = uOriginRel + (uBasisR * lp.x + uBasisU * lp.y + uBasisF * lp.z) * uScale;

      float twinkle = 0.70 + 0.30 * sin(uTime * 38.0 + aSeed.y * 67.0);
      float headTailFade = mix(1.0, 0.12, aTail.x);
      vAlpha = smoothstep(0.0, 0.05, life) * pow(1.0 - life, 1.20) * uSparkStr * twinkle * headTailFade;
      vec4 clip = uVPRel * vec4(relPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const SPARK_FS = `#version 300 es
    precision highp float;
    in float vAlpha;
    out vec4 fragColor;
    void main() {
      // Pure unshaded crisp white tiny spark lines & specks!
      fragColor = vec4(vec3(1.55, 1.62, 1.72) * vAlpha, 1.0);
    }
  `;

  function buildEngineSparks(gl) {
    const numSparks = 14; // rare, subtle crisp white specks & straight velocity lines (3x sparser!)
    const data = new Float32Array(numSparks * 2 * 6);
    for (let i = 0; i < numSparks; i++) {
      const jIdx = (i % 10 < 4) ? 0 : (1 + (i % 6));
      const phase = Math.random();
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random();
      // Half tiny specks (0.55..1.35m), half tiny straight velocity lines (2.4..5.8m)
      const isLine = (i % 2 === 0);
      const sLen = isLine ? (2.4 + Math.random() * 3.4) : (0.55 + Math.random() * 0.80);
      const o0 = i * 12;
      data[o0 + 0] = jIdx; data[o0 + 1] = phase; data[o0 + 2] = ang; data[o0 + 3] = rad; data[o0 + 4] = 0.0; data[o0 + 5] = sLen;
      data[o0 + 6] = jIdx; data[o0 + 7] = phase; data[o0 + 8] = ang; data[o0 + 9] = rad; data[o0 + 10] = 1.0; data[o0 + 11] = sLen;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
    return { vao, count: numSparks * 2 };
  }

  function buildPlumeCone(gl, segs = 18, rings = 8) {
    const verts = [];
    const indices = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const r = (1.0 - t * 0.78) * (1.0 + Math.sin(t * Math.PI) * 0.14);
      const z = -t;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * Math.PI * 2;
        verts.push(Math.cos(a) * r, Math.sin(a) * r, z, u, t);
      }
    }
    const stride = segs + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * stride + i;
        const b = a + stride;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 5 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 5 * 4, 3 * 4);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- True Pill-Shaped Glowing Plasma Tongue Mesh (CLOSED 360° perimeter + smooth rounded tongue tip — zero missing bottom face!) ----
  function buildPillPlume(gl) {
    const verts = [];
    const indices = [];
    const halfSeg = 10;
    const rings = 9;
    // Closed pill perimeter including subdivided flat top & bottom edges (so shading & silhouette are silky smooth!)
    const pts = [];
    for (let i = 0; i <= halfSeg; i++) {
      const a = -Math.PI * 0.5 + (i / halfSeg) * Math.PI;
      pts.push([0.74 + Math.cos(a) * 0.26, Math.sin(a)]);
    }
    for (let k = 1; k <= 4; k++) {
      pts.push([0.74 - (k / 5) * 1.48, 1.0]); // top flat edge
    }
    for (let i = 0; i <= halfSeg; i++) {
      const a = Math.PI * 0.5 + (i / halfSeg) * Math.PI;
      pts.push([-0.74 + Math.cos(a) * 0.26, Math.sin(a)]);
    }
    for (let k = 1; k <= 4; k++) {
      pts.push([-0.74 + (k / 5) * 1.48, -1.0]); // bottom flat edge!
    }
    const perimN = pts.length;
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      // Sleek tapered plasma tongue: narrower on the sides, longer & pointed down the middle!
      const env = Math.cos(t * Math.PI * 0.5);
      const sx = Math.pow(Math.max(0.0, 1.0 - t), 1.38) * 0.82 + Math.pow(Math.max(0.0, env), 0.70) * 0.18;
      const sy = (1.0 - t * 0.22) * Math.pow(Math.max(0.0, env), 0.52);
      for (let i = 0; i <= perimN; i++) {
        const pi = i % perimN;
        const u = i / perimN;
        const xN = Math.min(1.0, Math.abs(pts[pi][0]));
        // Sides pull back shorter while the center extends longer like a true tongue of jet light!
        const zStretch = 0.52 + 0.48 * Math.cos(xN * Math.PI * 0.5);
        const z = -t * zStretch;
        verts.push(pts[pi][0] * sx, pts[pi][1] * sy, z, u, t);
      }
    }
    const stride = perimN + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < perimN; i++) {
        const a = j * stride + i;
        const b = a + stride;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 5 * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 5 * 4, 3 * 4);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- Build Ultra-Low-Poly USC Gideus Exterior Monolith (36.6m W x 36.6m H x 91.4m L, ~620 tris!) ----
  // Local frame: +Z = Forward (thick glass slab), +Y = Up (thin antennae), +X = Starboard
  function buildGideusHull(gl) {
    const mb = new MeshBuilder();
    const hullDark  = [0.16, 0.17, 0.185];
    const hullMid   = [0.21, 0.22, 0.24];
    const hullTrim  = [0.09, 0.095, 0.11];
    const armorMat  = [0.70, 0.44, 0.0, 1.0];
    const trimMat   = [0.78, 0.52, 0.0, 1.0];

    // 1. Chamfered Monolithic Hull (36.6m x 36.6m x 87.4m, 1.65m diagonal bevels, TOP LONGER overhanging windshield: fTopZ=45.3, fBotZ=38.1!)
    const hw = 18.3, hh = 18.3, ch = 1.65, zBack = -45.7, zRearCh = -44.3, fTopZ = 45.3, fBotZ = 38.1;
    const zFrontAt = (y) => fBotZ + (fTopZ - fBotZ) * ((y + hh) / (2.0 * hh));
    // 8-point CCW perimeter (viewed from +Z) with 45-deg diagonal corners
    const ringXY = [
      [ hw - ch,  hh], [ hw,  hh - ch],
      [ hw, -hh + ch], [ hw - ch, -hh],
      [-hw + ch, -hh], [-hw, -hh + ch],
      [-hw,  hh - ch], [-hw + ch,  hh]
    ];
    const addFlatQuad = (p0, p1, p2, p3, col, mat) => {
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const base = mb.vCount;
      for (const p of [p0, p1, p2, p3]) {
        mb.addVertex(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], mat[0], mat[1], mat[2], mat[3]);
      }
      mb.addQuad(base, base + 1, base + 2, base + 3);
    };
    const rCh = 1.35; // Rear 45-deg edge chamfer inset
    const rearRingXY = ringXY.map(([x, y]) => [
      x - Math.sign(x) * (Math.abs(x) > hw - ch - 0.1 ? rCh : rCh * 0.6),
      y - Math.sign(y) * (Math.abs(y) > hh - ch - 0.1 ? rCh : rCh * 0.6)
    ]);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const [x0, y0] = ringXY[i], [x1, y1] = ringXY[j];
      const [rx0, ry0] = rearRingXY[i], [rx1, ry1] = rearRingXY[j];
      // Main longitudinal hull wall / 45-deg diagonal bevel (from rear chamfer to slanted front)
      addFlatQuad(
        [x0, y0, zFrontAt(y0)], [x1, y1, zFrontAt(y1)],
        [x1, y1, zRearCh],      [x0, y0, zRearCh],
        hullDark, armorMat
      );
      // Rear 45-deg diagonal edge chamfer bevel
      addFlatQuad(
        [x0, y0, zRearCh], [x1, y1, zRearCh],
        [rx1, ry1, zBack], [rx0, ry0, zBack],
        hullDark, armorMat
      );
    }
    // Rear bulkhead cap (8-sided fan at z = zBack)
    {
      const cIdx = mb.addVertex(0, 0, zBack, 0, 0, -1, hullDark[0], hullDark[1], hullDark[2], armorMat[0], armorMat[1], armorMat[2], armorMat[3]);
      const pIdx = rearRingXY.map(([rx, ry]) => mb.addVertex(rx, ry, zBack, 0, 0, -1, hullDark[0], hullDark[1], hullDark[2], armorMat[0], armorMat[1], armorMat[2], armorMat[3]));
      for (let i = 0; i < 8; i++) mb.addTri(cIdx, pIdx[(i + 1) % 8], pIdx[i]);
    }

    // 1A-2. Thick Armored Perimeter Front Bezel & Deep Recessed Window Reveal framing the 10ft Viewing-Deck Glass!
    {
      const hwIn = 15.85, hhIn = 15.85, chIn = 1.45, revDepth = 1.75;
      const innerRingXY = [
        [ hwIn - chIn,  hhIn], [ hwIn,  hhIn - chIn],
        [ hwIn, -hhIn + chIn], [ hwIn - chIn, -hhIn],
        [-hwIn + chIn, -hhIn], [-hwIn, -hhIn + chIn],
        [-hwIn,  hhIn - chIn], [-hwIn + chIn,  hhIn]
      ];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        const [ox0, oy0] = ringXY[i],      [ox1, oy1] = ringXY[j];
        const [ix0, iy0] = innerRingXY[i], [ix1, iy1] = innerRingXY[j];
        // Thick 2.45m (~8ft) slanted armored front bezel face surrounding the glass
        addFlatQuad(
          [ox0, oy0, zFrontAt(oy0)], [ox1, oy1, zFrontAt(oy1)],
          [ix1, iy1, zFrontAt(iy1)], [ix0, iy0, zFrontAt(iy0)],
          hullMid, armorMat
        );
        // Deep 1.75m recessed armored window jamb / reveal stepping back to hold the glass slab
        addFlatQuad(
          [ix0, iy0, zFrontAt(iy0)],            [ix1, iy1, zFrontAt(iy1)],
          [ix1, iy1, zFrontAt(iy1) - revDepth], [ix0, iy0, zFrontAt(iy0) - revDepth],
          hullTrim, trimMat
        );
      }
    }

    // 1B. Recessed Observation Bridge Interior (matches View 1 Cockpit: 4 angled ergonomic consoles, central pilot chair, overhead draped cords & armored bulkhead!)
    const brWall  = [0.036, 0.042, 0.052];
    const brDeck  = [0.058, 0.066, 0.078];
    const brDesk  = [0.078, 0.088, 0.104];
    const brCord  = [0.042, 0.048, 0.058];
    const brMat   = [0.22, 0.82, 0.0, 1.0];
    const scrCyan = [0.22, 0.78, 0.98];
    const scrAmb  = [0.92, 0.58, 0.22];
    const scrTeal = [0.20, 0.88, 0.68];
    const scrMat  = [0.05, 0.25, 0.72, 1.0];
    const coveMat = [0.05, 0.30, 0.42, 1.0];
    // Rear armored bridge bulkhead (~22ft back at z = 31.8) + recessed blast door frame
    mb.addBox(  0.0,   0.0, 31.8, 33.0, 33.0, 0.8, brWall, brMat, 0);
    mb.addBox(  0.0,  -2.5, 32.3,  5.4,  8.4, 0.4, brDesk, brMat, 0);
    mb.addBox(  0.0,  -2.5, 32.55, 4.0,  7.2, 0.2, [0.020, 0.024, 0.032], brMat, 0);
    // Main observation bridge deck floor (stayed strictly behind downward-slanted front glass zFrontAt(-8.6)=38.86!)
    mb.addBox(  0.0,  -8.6, 34.4, 33.0,  1.0,  6.2, brDeck, brMat, 0);
    mb.addBox(  0.0,  -7.8, 34.8, 22.0,  0.5,  5.4, brDesk, brMat, 0);
    // Side architectural bridge ribs & overhead overhanging canopy ceiling beam + dim cool cove strip
    for (const px of [-13.0, 13.0]) {
      mb.addBox(px, 2.5, 34.4, 1.4, 21.0, 2.0, brDesk, brMat, 0);
    }
    mb.addBox(  0.0,  16.4, 37.8, 32.4,  1.4,  2.2, brDesk, brMat, 0);
    mb.addBox(  0.0,  15.5, 37.8, 20.0,  0.20, 0.35, [0.32, 0.64, 0.92], coveMat, 0);
    // 4 Ergonomically Angled Cockpit Console Wings (strictly behind downward-slanted front glass zFrontAt(-6.0)=39.37 -> zero glass poke-through!)
    const wingSpecs = [
      [-10.2, -5.8, 34.8, 4.6, 2.2, 2.6, 0.0, -0.34],
      [ -4.2, -6.0, 36.4, 4.8, 2.0, 2.6, 0.0, -0.14],
      [  4.2, -6.0, 36.4, 4.8, 2.0, 2.6, 0.0,  0.14],
      [ 10.2, -5.8, 34.8, 4.6, 2.2, 2.6, 0.0,  0.34]
    ];
    const scrBezel = [0.018, 0.022, 0.030];
    for (const [wx, wy, wz, sw, sh, sd, rx, ry] of wingSpecs) {
      mb.addRotatedBox(wx, wy, wz, sw, sh, sd, rx, ry, brDesk, brMat);
      mb.addRotatedBox(wx, wy + 1.08, wz + 0.16, sw * 0.84, 0.14, sd * 0.74, 0.35, ry, scrBezel, brMat);
    }
    // Central Pilot Command Chair behind the angled console wings
    mb.addBox(  0.0,  -6.8, 34.8,  1.2,  1.4,  1.2, brWall, brMat, 0);
    mb.addBox(  0.0,  -5.8, 35.0,  2.2,  0.42, 2.0, brDesk, brMat, 0);
    mb.addBox(  0.0,  -4.0, 34.0,  2.0,  3.2,  0.50, brDesk, brMat, 0);
    // Draped Overhead Cockpit/Bridge Cords hanging from the overhanging upper brow (top-left 2 cords + top-right 3 cords!)
    // + Overhead Canopy Conduit Header Bar, Ceiling Junction Boxes & Side-Wall Anchor Clamps (visibly anchored from outside!)
    const brClamp = [0.115, 0.128, 0.148];
    const clampMat = [0.48, 0.56, 0.0, 1.0];
    // Upper-canopy conduit header rail spanning across the inner brow right behind the front glass
    mb.addBox(0.0, 16.90, 42.35, 32.4, 0.55, 1.10, brDesk, brMat, 0);
    // Left & right side-wall vertical conduit risers where cords anchor cleanly into the upper side bulkheads
    mb.addBox(-16.15, 13.6, 40.9, 0.65, 6.2, 1.35, brDesk, brMat, 0);
    mb.addBox( 16.15, 14.4, 41.2, 0.65, 5.2, 1.35, brDesk, brMat, 0);
    const addBridgeCord = (x0, y0, z0, x1, y1, z1, sag, rad) => {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push([
          x0 + (x1 - x0) * t,
          y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag,
          z0 + (z1 - z0) * t
        ]);
      }
      mb.addTube(pts, rad, 5, brCord, brMat);
      // Machined grommet clamp / junction housing at BOTH endpoints so cords visibly plug into bridge hardware!
      mb.addBox(x0, y0, z0, 0.52, 0.42, 0.52, brClamp, clampMat, 0);
      mb.addBox(x1, y1, z1, 0.52, 0.42, 0.52, brClamp, clampMat, 0);
    };
    addBridgeCord(-16.1, 11.2, 40.6,  -3.6, 16.65, 42.2, 3.6, 0.14);
    addBridgeCord(-16.1, 12.6, 41.0,  -5.2, 16.65, 42.4, 2.5, 0.10);
    addBridgeCord(  4.5, 16.65, 42.2,  16.1, 12.8, 40.8, 2.2, 0.12);
    addBridgeCord(  7.2, 16.65, 42.4,  16.1, 14.0, 41.2, 1.6, 0.09);
    addBridgeCord(  9.8, 16.65, 42.6,  16.1, 15.0, 41.5, 1.1, 0.08);

    // Lowkey, Flush Top Dorsal Escape Hatch at (0.0, 18.34, 22.0) — no bright strips, blends into hull!
    mb.addBox(0.0, 18.34, 22.0, 3.2, 0.08, 3.2, hullTrim, trimMat, 0);
    // Tiny low-poly cube navigation corner strobes near overhanging top front edge
    mb.addBox(-16.8,  18.2,  43.0, 0.48, 0.48, 0.48, [1.0, 0.24, 0.18], [0.1, 0.2, 0.95, 1.0], 0);
    mb.addBox( 16.8,  18.2,  43.0, 0.48, 0.48, 0.48, [0.22, 0.95, 0.48], [0.1, 0.2, 0.95, 1.0], 0);
    mb.addBox(  0.0,  18.4, -44.2, 0.48, 0.48, 0.48, [0.90, 0.95, 1.0], [0.1, 0.2, 0.85, 1.0], 0);

    // 3. Rear 7-Jet Propulsion Block: Crisp Pill Center Engine + 6 Matching Octagonal Outer Jets (8-sided outer + 8-sided inner bore!)
    const rimHeatMat = [0.76, 0.36, -1.0, 1.0];
    mb.addBox(0, 0, -46.0, 31.8, 31.8, 1.6, hullTrim, trimMat, 0);
    mb.addPill(0, 0, -47.4, 27.0, 8.2, 2.8, 8, hullMid, rimHeatMat);
    mb.addPill(0, 0, -48.9, 24.4, 5.8, 0.8, 8, [0.46, 0.84, 1.0], [0.1, 0.1, 2.65, 1.0]);
    for (const ry of [10.6, -10.6]) {
      for (const rx of [-10.0, 0.0, 10.0]) {
        mb.addCylinder(rx, ry, -47.4, 3.5, 2.9, 3.0, 8, 'z', hullMid, rimHeatMat);
        mb.addCylinder(rx, ry, -49.0, 2.2, 2.2, 0.7, 8, 'z', [0.58, 0.88, 1.0], [0.1, 0.1, 2.45, 1.0]);
      }
    }

    // 4. Low-Poly Octagonal Side Wheel Mounting Collars (4x)
    for (const s of [-1, 1]) {
      for (const nz of [4.0, -21.0]) {
        mb.addCylinder(s * 18.45, -1.5, nz, 6.8, 6.4, 1.3, 8, 'x', hullTrim, trimMat);
      }
    }

    // 5. Twelve Flush Recessed Octagonal Forward RCS Vent Holes (ALL 8-sided octagons matching main jets!)
    const boreCol = [0.022, 0.025, 0.032];
    const boreMat = [0.18, 0.90, 0.0, 1.0];
    for (const s of [-1, 1]) {
      for (const off of [-8.4, 0.0, 8.4]) {
        mb.addCylinder(s * 18.36, off, 26.5, 0.44, 0.44, 0.20, 8, 'x', boreCol, boreMat);
        mb.addCylinder(off, s * 18.36, 26.5, 0.44, 0.44, 0.20, 8, 'y', boreCol, boreMat);
      }
    }

    return mb.upload(gl);
  }

  // ---- Recessed Single-Plane Chamfered 10ft Overhanging Viewing-Deck Glass (framed inside the thick 2.45m armored hull bezel!) ----
  function buildGideusGlass(gl) {
    const mb = new MeshBuilder();
    const hh = 18.3, fTopZ = 45.3, fBotZ = 38.1, recessZ = 1.15;
    const zFrontAt = (y) => fBotZ + (fTopZ - fBotZ) * ((y + hh) / (2.0 * hh)) - recessZ;
    const slant = fBotZ - fTopZ; // -7.2m -> outward normal tilts slightly DOWN (-Y, +Z)!
    const hyp = Math.hypot(2.0 * hh, Math.abs(slant));
    const ny = slant / hyp;
    const nz = (2.0 * hh) / hyp;
    const col = [0.006, 0.009, 0.014];
    const mat = [0.24, 0.08, 0.0, 0.50];
    const hwIn = 15.85, hhIn = 15.85, chIn = 1.45;
    const ringXY = [
      [ hwIn - chIn,  hhIn], [ hwIn,  hhIn - chIn],
      [ hwIn, -hhIn + chIn], [ hwIn - chIn, -hhIn],
      [-hwIn + chIn, -hhIn], [-hwIn, -hhIn + chIn],
      [-hwIn,  hhIn - chIn], [-hwIn + chIn,  hhIn]
    ];
    const cIdx = mb.addVertex(0, 0, (fTopZ + fBotZ) * 0.5 - recessZ, 0, ny, nz, col[0], col[1], col[2], mat[0], mat[1], mat[2], mat[3]);
    const pIdx = ringXY.map(([x, y]) => mb.addVertex(x, y, zFrontAt(y), 0, ny, nz, col[0], col[1], col[2], mat[0], mat[1], mat[2], mat[3]));
    // Outward-facing winding matching left-handed (shipR, shipU, shipF) with gl.CULL_FACE = BACK!
    for (let i = 0; i < 8; i++) mb.addTri(cIdx, pIdx[i], pIdx[(i + 1) % 8]);
    return mb.upload(gl);
  }

  // ---- Separate Articulated Needle-Thin Dorsal Antennae (pivoted at roof mount for momentum wobble!) ----
  function buildDorsalAntennae(gl) {
    const mb = new MeshBuilder();
    const antMat = [0.75, 0.38, 0.0, 1.0];
    mb.addCylinder(-1.1, 5.8,  0.6, 0.10, 0.032, 11.6, 5, 'y', [0.28, 0.29, 0.31], antMat);
    mb.addCylinder( 1.1, 4.7, -0.6, 0.08, 0.026,  9.4, 5, 'y', [0.28, 0.29, 0.31], antMat);
    return mb.upload(gl);
  }

  // ---- Ultra-Low-Poly Outboard Rotating Side Wheels / VTOL Lander Nacelles (~124 tris each vs 432!) ----
  function buildVtolNacelle(gl) {
    const mb = new MeshBuilder();
    const drumCol  = [0.21, 0.22, 0.245];
    const darkCol  = [0.09, 0.10, 0.12];
    const bladeCol = [0.28, 0.29, 0.32];
    const armorMat = [0.76, 0.38, 0.0, 1.0];
    const trimMat  = [0.82, 0.48, 0.0, 1.0];

    // Crisp octagonal side wheel drum + hub axle
    mb.addCylinder(0, 0, 0, 7.5, 7.5, 3.2, 8, 'x', drumCol, armorMat);
    mb.addCylinder(0, 0, 0, 4.6, 4.6, 3.8, 8, 'x', darkCol, trimMat);
    // Matching 8-sided octagonal vectoring thruster nozzle bell & inner glowing bore along -Y!
    mb.addCylinder(0, -8.6, 0, 2.2, 2.9, 3.4, 8, 'y', darkCol, [0.76, 0.38, -1.0, 1.0]);
    mb.addCylinder(0, -10.35, 0, 1.72, 1.72, 0.45, 8, 'y', [0.55, 0.88, 1.0], [0.1, 0.1, 2.55, 1.0]);
    // Flip-out lander blades on opposite rim
    mb.addBox(0, 8.2, 0, 2.2, 4.2, 1.9, bladeCol, armorMat, 0);
    mb.addBox(0, 10.6, 0, 3.8, 1.1, 5.8, darkCol, trimMat, 0);

    return mb.upload(gl);
  }

  // ---- EXACT Edenbridge 1.74m Character Rig (`src/engine/CharacterMesh.js` ring tables 1:1!) ----
  // Split into Torso/Arms (hip-belted!) + Neck/Head/Helmet so seatbelt keeps lower hips solid while upper torso & neck sway independently!
  function addPilotTorsoAndArms(mb, ox, oy, oz) {
    // Exact same matte charcoal-black EVA spacesuit inside cockpit AND outside on spacewalk (zero yellow accents!)
    const suitBlack = [0.042, 0.045, 0.052];
    const suitChar  = [0.058, 0.062, 0.070];
    const suitMat   = [0.08, 0.86, 0.0, 1.0];

    // Exact Edenbridge TORSO_RINGS (CharacterMesh.js:564-576, sq = 2.35, pivot at hip y = 0!)
    mb.addLoft([
      { y:  0.358, hx: 0.070, hzF: 0.060, hzB: 0.064, z: -0.002, col: suitChar,  mat: suitMat },
      { y:  0.351, hx: 0.128, hzF: 0.070, hzB: 0.074, z: -0.004, col: suitChar,  mat: suitMat },
      { y:  0.333, hx: 0.166, hzF: 0.080, hzB: 0.082, z: -0.004, col: suitBlack, mat: suitMat },
      { y:  0.295, hx: 0.162, hzF: 0.090, hzB: 0.088, z: -0.002, col: suitBlack, mat: suitMat },
      { y:  0.252, hx: 0.146, hzF: 0.104, hzB: 0.095, z:  0.002, col: suitChar,  mat: suitMat },
      { y:  0.210, hx: 0.144, hzF: 0.110, hzB: 0.097, z:  0.005, col: suitChar,  mat: suitMat },
      { y:  0.120, hx: 0.136, hzF: 0.102, hzB: 0.093, z:  0.004, col: suitBlack, mat: suitMat },
      { y:  0.020, hx: 0.132, hzF: 0.096, hzB: 0.092,            col: suitBlack, mat: suitMat },
      { y: -0.060, hx: 0.152, hzF: 0.108, hzB: 0.110,            col: suitBlack, mat: suitMat },
      { y: -0.130, hx: 0.170, hzF: 0.122, hzB: 0.124,            col: suitBlack, mat: suitMat }
    ], { sides: 14, sq: 2.35, ox, oy, oz });

    // Exact Edenbridge Arms (ARM_X = 0.148, ARM_Y = 0.324) + Blended Deltoid & Elbow Joint Caps!
    for (const s of [-1, 1]) {
      const ax = ox + s * 0.148;
      const ay = oy + 0.324;
      // Smooth blended shoulder deltoid cap tucked seamlessly into upper torso
      mb.addSphere(ax - s * 0.014, ay - 0.010, oz + 0.002, 0.056, 0.054, 0.054, 8, 10, suitBlack, suitMat);
      mb.addLoft([
        { y:  0.006, hx: 0.040, hzF: 0.040, hzB: 0.040, z:  0.000, col: suitChar,  mat: suitMat },
        { y: -0.014, hx: 0.048, hzF: 0.048, hzB: 0.048, z:  0.008, col: suitBlack, mat: suitMat },
        { y: -0.062, hx: 0.049, hzF: 0.049, hzB: 0.049, z:  0.024, col: suitBlack, mat: suitMat },
        { y: -0.160, hx: 0.045, hzF: 0.045, hzB: 0.045, z:  0.062, col: suitChar,  mat: suitMat },
        { y: -0.274, hx: 0.042, hzF: 0.042, hzB: 0.042, z:  0.108, col: suitChar,  mat: suitMat },
        { y: -0.294, hx: 0.038, hzF: 0.038, hzB: 0.038, z:  0.118, col: suitBlack, mat: suitMat }
      ], { sides: 10, sq: 2.1, ox: ax, oy: ay, oz });
      // Blended elbow cap
      mb.addSphere(ax, ay - 0.282, oz + 0.115, 0.042, 0.042, 0.042, 6, 8, suitBlack, suitMat);
      mb.addLoft([
        { y: -0.285, hx: 0.039, hzF: 0.039, hzB: 0.039, z: 0.115, col: suitBlack, mat: suitMat },
        { y: -0.270, hx: 0.042, hzF: 0.043, hzB: 0.042, z: 0.175, col: suitChar,  mat: suitMat },
        { y: -0.245, hx: 0.036, hzF: 0.037, hzB: 0.036, z: 0.285, col: suitBlack, mat: suitMat }
      ], { sides: 10, sq: 2.1, ox: ax, oy: ay, oz });
    }
  }

  function addTwoToneOrbHelmet(mb, cx, cy, cz, r, stacks, slices, topCol, topMat, botCol, botMat) {
    // Perfect spherical orb helmet with a SMOOTH vertical sunglasses gradient:
    // - Top of orb: 100% opaque jet-black (encoded at vMat.a = 0.955 -> alpha = 1.00 in SHIP_FS)
    // - Bottom of orb: ~60% black dark smoked tint (encoded at vMat.a = 0.66 -> alpha = 0.60 in SHIP_FS)
    const rings = [];
    for (let i = 0; i <= stacks; i++) {
      const phi = (i / stacks) * Math.PI; // 0 = top pole, PI = bottom pole
      const sy = Math.cos(phi), sr = Math.sin(phi); // sy = +1 at top, -1 at bottom
      const t = Math.max(0, Math.min(1, (sy + 0.42) / 0.84));
      const topGrad = t * t * (3 - 2 * t); // smoothstep(-0.42, +0.42, sy)
      const cr = botCol[0] + (topCol[0] - botCol[0]) * topGrad;
      const cg = botCol[1] + (topCol[1] - botCol[1]) * topGrad;
      const cb = botCol[2] + (topCol[2] - botCol[2]) * topGrad;
      const m0 = botMat[0] + (topMat[0] - botMat[0]) * topGrad;
      const m1 = botMat[1] + (topMat[1] - botMat[1]) * topGrad;
      const encAlpha = 0.66 + 0.295 * topGrad; // strictly inside [0.65, 0.96) helmet gradient band (zero hard seam!)
      const ring = [];
      for (let j = 0; j <= slices; j++) {
        const th = (j / slices) * Math.PI * 2;
        const nx = sr * Math.cos(th), ny = sy, nz = sr * Math.sin(th);
        ring.push(mb.addVertex(cx + nx * r, cy + ny * r, cz + nz * r, nx, ny, nz, cr, cg, cb, m0, m1, 0.0, encAlpha));
      }
      rings.push(ring);
    }
    for (let i = 0; i < stacks; i++) {
      for (let j = 0; j < slices; j++) {
        const a = rings[i][j], b = rings[i + 1][j], c = rings[i + 1][j + 1], d = rings[i][j + 1];
        if (i > 0) mb.addTri(a, d, b);
        if (i < stacks - 1) mb.addTri(b, d, c);
      }
    }
  }

  function addPilotNeckAndHelmet(mb, ox, oy, oz) {
    // Local origin = neck base (y = 0 -> NECK_Y = 0.36 on torso)
    // Sculpted Edenbridge human head INSIDE a perfect round ORB helmet:
    // - Top half of orb: 100% opaque jet-black shell (always totally obscured even in direct sunlight!)
    // - Bottom half of orb: deeply tinted smoked sunglasses visor subtly revealing the Edenbridge head in direct light!
    const collarCol = [0.075, 0.080, 0.092];
    const collarMat = [0.42, 0.54, 0.0, 1.0];
    const headCol   = [0.055, 0.050, 0.052]; // Edenbridge sculpted head silhouette inside the orb
    const headMat   = [0.10, 0.76, 0.0, 1.0];
    const topOrbCol = [0.006, 0.007, 0.009]; // 100% opaque matte/satin black upper orb
    const topOrbMat = [0.16, 0.22, 0.0, 1.0];
    const botOrbCol = [0.014, 0.018, 0.026]; // Deep smoked sunglasses lower orb (alpha 0.82 -> sunglasses branch)
    const botOrbMat = [0.68, 0.055, 0.0, 0.82];

    mb.addCylinder(ox, oy + 0.020, oz - 0.002, 0.068, 0.064, 0.050, 14, 'y', collarCol, collarMat);
    const hy = oy + 0.127; // Exact Edenbridge HEAD_Y = 0.127 above neck base

    // 1. Sculpted Edenbridge human head INSIDE the orb (cranium, temples, cheekbones, jaw & chin!)
    mb.addLoft([
      { y:  0.118, hx: 0.034, hzF: 0.040, hzB: 0.040, z: -0.008 },
      { y:  0.104, hx: 0.060, hzF: 0.071, hzB: 0.068, z: -0.006 },
      { y:  0.078, hx: 0.073, hzF: 0.086, hzB: 0.084, z: -0.004 },
      { y:  0.034, hx: 0.076, hzF: 0.092, hzB: 0.088, z: -0.002 },
      { y:  0.010, hx: 0.075, hzF: 0.091, hzB: 0.084, z: -0.001 },
      { y: -0.018, hx: 0.072, hzF: 0.092, hzB: 0.074, z:  0.002 },
      { y: -0.048, hx: 0.062, hzF: 0.085, hzB: 0.058, z:  0.008 },
      { y: -0.078, hx: 0.048, hzF: 0.072, hzB: 0.038, z:  0.020 },
      { y: -0.102, hx: 0.024, hzF: 0.030, hzB: 0.020, z:  0.052 }
    ], { sides: 12, sq: 2.2, col: headCol, mat: headMat, ox, oy: hy, oz });

    // 2. Perfect Round ORB Helmet: 100% opaque black upper hemisphere + dark smoked sunglasses lower hemisphere!
    addTwoToneOrbHelmet(mb, ox, hy + 0.018, oz + 0.004, 0.146, 16, 22, topOrbCol, topOrbMat, botOrbCol, botOrbMat);
  }

  function buildCockpitPilotTorso(gl) {
    const mb = new MeshBuilder();
    addPilotTorsoAndArms(mb, 0, 0, 0);
    return mb.upload(gl);
  }

  function buildCockpitPilotHead(gl) {
    const mb = new MeshBuilder();
    addPilotNeckAndHelmet(mb, 0, 0, 0);
    return mb.upload(gl);
  }

  // ---- Observation Deck / Cockpit Bridge Shell (Per User Sketch: Simple Chair, Compact Pilot, Widescreen Ceiling Brow, 2 Prominent Angled Displays!) ----
  function buildCockpitShell(gl) {
    const mb = new MeshBuilder();
    const seatDark   = [0.072, 0.076, 0.086];
    const dashDark   = [0.062, 0.068, 0.080];
    const bezelDark  = [0.036, 0.040, 0.048];
    const deckDeep   = [0.034, 0.038, 0.046];
    const knobGray   = [0.18, 0.20, 0.23];
    const cyanGlow   = [0.24, 0.68, 0.88];
    const amberGlow  = [0.85, 0.52, 0.14];
    const greenGlow  = [0.18, 0.78, 0.42];
    const redGlow    = [0.85, 0.22, 0.16];
    const seatMat    = [0.20, 0.72, 0.0, 1.0];
    const metalMat   = [0.68, 0.46, 0.0, 1.0];
    const ledMat     = [0.10, 0.15, 0.42, 1.0];
    const dimLedMat  = [0.10, 0.15, 0.22, 1.0];

    const addOnPanel = (px, py, pz, rotX, rotY, u, v, w, sx, sy, sz, col, mat) => {
      const cX = Math.cos(rotX), sX = Math.sin(rotX);
      const cY = Math.cos(rotY), sY = Math.sin(rotY);
      const y1 = v * cX - (-w) * sX;
      const z1 = v * sX + (-w) * cX;
      const x2 = u * cY + z1 * sY;
      const z2 = -u * sY + z1 * cY;
      mb.addRotatedBox(px + x2, py + y1, pz + z2, sx, sy, sz, rotX, rotY, col, mat);
    };
    const hDet = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

    // 1. ULTRA-SIMPLE Minimal Flight Chair Back (exact clean slab silhouette from sketch!)
    mb.addBox(0, 0.06, -0.16, 0.40, 0.42, 0.065, seatDark, seatMat, 0);

    // 2. Low Full-Width Widescreen Bridge Deck & Bulkhead Apron (anchors bottom edge-to-edge on wide & narrow screens!)
    mb.addBox(0, 0.04, 0.56, 7.2, 0.14, 0.62, dashDark, metalMat, 0.03);
    mb.addBox(0, -0.28, 0.46, 7.2, 0.52, 0.52, deckDeep, metalMat, 0);
    // Low beveled forward window-sill brow
    mb.addBox(0, 0.175, 0.78, 7.2, 0.036, 0.22, bezelDark, metalMat, 0.02);

    // 3. Monumental 50ft x 100ft Widescreen Ceiling Bulkhead (raised slightly & tall upward so banking NEVER reveals a top gap!)
    mb.addBox(0, 3.16, 0.52, 11.2, 1.64, 0.52, deckDeep, metalMat, 0);
    mb.addBox(0, 2.33, 0.58, 11.2, 0.05, 0.28, bezelDark, metalMat, 0);
    // Stepped center-left overhead avionics housing block tucked cleanly against the higher ceiling brow
    mb.addBox(-0.62, 2.28, 0.50, 0.72, 0.11, 0.28, dashDark, metalMat, 0);
    mb.addBox(-0.84, 2.25, 0.48, 0.22, 0.06, 0.22, bezelDark, metalMat, 0);

    // 4. Four Live Cockpit Displays (Outer-Left TARGETING, Inner-Left Flat Glass SYSTEM MAP, Inner-Right TELEMETRY, Outer-Right Flat Glass GLOBE VIEW!)
    const wings = [
      // [px, py, pz, pw, ph, tiltX, yawY, seedB, isPrimary]
      [-0.64, 0.145, 0.44, 0.68, 0.36, 1.32, -0.22, 20, true],   // INNER LEFT:  FLAT GLASS SYSTEM MAP HOLO-TABLE
      [ 0.64, 0.21,  0.44, 0.68, 0.34, 0.64,  0.34, 60, true],   // INNER RIGHT: PLANET TELEMETRY
      [ 0.00, 0.13,  0.54, 0.62, 0.18, 0.58,  0.00, 90, false],  // Low center desk console directly ahead of pilot
      [-1.42, 0.19,  0.25, 0.80, 0.30, 0.62, -0.46, 120, true],  // OUTER LEFT:  STRIKE TARGETING
      [ 1.42, 0.145, 0.25, 0.78, 0.36, 1.32,  0.36, 150, true]   // OUTER RIGHT: FLAT GLASS GLOBE VIEW HOLO-TABLE
    ];

    for (let p = 0; p < wings.length; p++) {
      const [px, py, pz, pw, ph, tiltX, yawY, seedB, isPrimary] = wings[p];
      if (isPrimary && p === 1) {
        // Inner-Right Console: ONLY the compact low physical Gear Bead Band housing at desk level — ZERO tall screen backing behind the floating vertical Speedometer hologram!
        addOnPanel(px, py, pz, tiltX, yawY, 0, -0.118, 0.012, pw * 0.90, ph * 0.25, 0.070, dashDark, metalMat);
        addOnPanel(px, py, pz, tiltX, yawY, 0, -0.118, 0.044, pw * 0.84, ph * 0.19, 0.014, bezelDark, metalMat);
      } else {
        mb.addRotatedBox(px, py, pz, pw, ph, 0.08, tiltX, yawY, dashDark, metalMat);
        addOnPanel(px, py, pz, tiltX, yawY, 0, ph * 0.48, 0.052, pw, 0.020, 0.055, bezelDark, metalMat);
        if (isPrimary) {
          // Large recessed display bezel for the other cockpit screens (clean minimalist bezel — zero colorful LED clutter!)
          addOnPanel(px, py, pz, tiltX, yawY, 0, 0.01, 0.044, pw * 0.84, ph * 0.72, 0.012, bezelDark, metalMat);
        } else {
          // Compact neutral dark-metallic tactile switches & rotary dials on low center desk
          const cols = 7;
          const rows = 2;
          for (let r = 0; r < rows; r++) {
            const rv = ((r / Math.max(1, rows - 1)) - 0.5) * (ph * 0.58);
            for (let c = 0; c < cols; c++) {
              const cu = ((c / Math.max(1, cols - 1)) - 0.5) * (pw * 0.80);
              addOnPanel(px, py, pz, tiltX, yawY, cu, rv, 0.048, 0.018, 0.018, 0.014, knobGray, metalMat);
            }
          }
        }
      }
    }

    return mb.upload(gl);
  }

  // ---- Build 3D Cockpit Inside Windshield Glass Pane (positioned strictly in front of consoles/pilot/cables at z=0.88!) ----
  function buildCockpitWindshieldGlass(gl) {
    const mb = new MeshBuilder();
    const x0 = -5.5, x1 = 5.5, y0 = 0.14, y1 = 2.40, zG = 0.88;
    // alpha = 0.5 (< 0.96) activates inside windshield glass branch in SHIP_FS
    const i0 = mb.addVertex(x0, y0, zG, 0, 0, -1, 0.85, 0.92, 1.0, 0.0, 0.0, 0.0, 0.5);
    const i1 = mb.addVertex(x1, y0, zG, 0, 0, -1, 0.85, 0.92, 1.0, 0.0, 0.0, 0.0, 0.5);
    const i2 = mb.addVertex(x1, y1, zG, 0, 0, -1, 0.85, 0.92, 1.0, 0.0, 0.0, 0.0, 0.5);
    const i3 = mb.addVertex(x0, y1, zG, 0, 0, -1, 0.85, 0.92, 1.0, 0.0, 0.0, 0.0, 0.5);
    mb.addTri(i0, i2, i1);
    mb.addTri(i0, i3, i2);
    return mb.upload(gl);
  }

  // ---- Build 4 Live Diegetic Display Quads (TOPOGRAPHY, SYSTEM/GLOBE, TELEMETRY, TRAJECTORY — 1 Draw Call!) ----
  function buildCockpitMfdQuads(gl) {
    const verts = [];
    const indices = [];
    const quads = [
      { px: -0.64, py: 0.145, pz: 0.44, tiltX: 1.32, yawY: -0.22, hw: 0.275, hh: 0.138, vOff:  0.010, u0: 0.00, u1: 0.25, vTop: 0.00, vBot: 1.00 }, // 0: INNER-LEFT SYSTEM MAP HOLO-TABLE
      { px: -1.42, py: 0.19,  pz: 0.25, tiltX: 0.62, yawY: -0.46, hw: 0.310, hh: 0.098, vOff:  0.010, u0: 0.50, u1: 0.75, vTop: 0.00, vBot: 1.00 }, // 1: OUTER-LEFT TARGETING
      { px:  1.42, py: 0.145, pz: 0.25, tiltX: 1.32, yawY:  0.36, hw: 0.305, hh: 0.138, vOff:  0.010, u0: 0.75, u1: 1.00, vTop: 0.00, vBot: 1.00 }, // 2: OUTER-RIGHT GLOBE VIEW HOLO-TABLE
      { px:  0.64, py: 0.21,  pz: 0.44, tiltX: 0.64, yawY:  0.34, hw: 0.265, hh: 0.028, vOff: -0.118, u0: 0.25, u1: 0.50, vTop: 0.75, vBot: 0.97 }  // 3: PHYSICAL LOWER GEAR DOME-LIGHT BAR
    ];
    const wOff = 0.056;
    for (let q = 0; q < quads.length; q++) {
      const { px, py, pz, tiltX, yawY, hw, hh, vOff, u0, u1, vTop, vBot } = quads[q];
      const v = vOff;
      const cX = Math.cos(tiltX), sX = Math.sin(tiltX);
      const cY = Math.cos(yawY),  sY = Math.sin(yawY);
      const xform = (lu, lv) => {
        const y1 = lv * cX - (-wOff) * sX;
        const z1 = lv * sX + (-wOff) * cX;
        const x2 = lu * cY + z1 * sY;
        const z2 = -lu * sY + z1 * cY;
        return [px + x2, py + y1, pz + z2];
      };
      const pBL = xform(-hw, v - hh);
      const pBR = xform( hw, v - hh);
      const pTR = xform( hw, v + hh);
      const pTL = xform(-hw, v + hh);
      const base = q * 4;
      verts.push(pBL[0], pBL[1], pBL[2], u0, vBot);
      verts.push(pBR[0], pBR[1], pBR[2], u1, vBot);
      verts.push(pTR[0], pTR[1], pTR[2], u1, vTop);
      verts.push(pTL[0], pTL[1], pTL[2], u0, vTop);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- Build Vertical Floating Hologram Pane for Speed + Units + Engine Openings (rises vertically above Inner-Right Console!) ----
  function buildVerticalSpeedoHoloQuad(gl, isExterior = false) {
    const px = isExterior ? 4.2 : 0.64;
    const py = isExterior ? -3.15 : 0.345;
    const pz = isExterior ? 36.40 : 0.44;
    const tiltX = 0.04; // Virtually vertical floating hologram plane!
    const yawY = isExterior ? 0.14 : 0.34;
    const hw = isExterior ? 1.95 : 0.270;
    const hh = isExterior ? 0.85 : 0.105;
    const u0 = 0.25, u1 = 0.50, vTop = 0.03, vBot = 0.70;
    const cX = Math.cos(tiltX), sX = Math.sin(tiltX);
    const cY = Math.cos(yawY),  sY = Math.sin(yawY);
    const xform = (lu, lv) => {
      const y1 = lv * cX;
      const z1 = lv * sX;
      const x2 = lu * cY + z1 * sY;
      const z2 = -lu * sY + z1 * cY;
      return [px + x2, py + y1, pz + z2];
    };
    const pBL = xform(-hw, -hh), pBR = xform(hw, -hh), pTR = xform(hw, hh), pTL = xform(-hw, hh);
    const verts = new Float32Array([
      pBL[0], pBL[1], pBL[2], u0, vBot,
      pBR[0], pBR[1], pBR[2], u1, vBot,
      pTR[0], pTR[1], pTR[2], u1, vTop,
      pTL[0], pTL[1], pTL[2], u0, vTop
    ]);
    const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: 6 };
  }

  // ---- 4 Live Functioning Exterior Bridge MFD Quads (1:1 atlas mapped flush onto the 4 angled bridge console desks, visible through front glass!) ----
  function buildBridgeMfdQuads(gl) {
    const verts = [];
    const indices = [];
    // Match exact wingSpecs scrBezel slope in buildGideusHull (rx = +0.35 tilts top toward pilot -Z and bottom toward glass +Z -> sits flush on desks!)
    const quads = [
      { px: -10.2, py: -4.42, pz: 34.98, tiltX: -0.35, yawY: -0.34, hw: 1.85, hh: 0.90, u0: 0.50, u1: 0.75 }, // Outer-Left: STRIKE
      { px:  -4.2, py: -4.62, pz: 36.58, tiltX: -0.35, yawY: -0.14, hw: 1.92, hh: 0.90, u0: 0.00, u1: 0.25 }, // Inner-Left: SYSTEM MAP
      { px:   4.2, py: -4.62, pz: 36.58, tiltX: -0.35, yawY:  0.14, hw: 1.92, hh: 0.24, u0: 0.25, u1: 0.50 }, // Inner-Right: PHYSICAL LOWER GEAR DOME BAR
      { px:  10.2, py: -4.42, pz: 34.98, tiltX: -0.35, yawY:  0.34, hw: 1.85, hh: 0.90, u0: 0.75, u1: 1.00 }  // Outer-Right: GLOBE VIEW
    ];
    for (let q = 0; q < quads.length; q++) {
      const { px, py, pz, tiltX, yawY, hw, hh, u0, u1 } = quads[q];
      const cX = Math.cos(tiltX), sX = Math.sin(tiltX);
      const cY = Math.cos(yawY),  sY = Math.sin(yawY);
      const xform = (lu, lv) => {
        // Desk top normal points up (+Y) & slightly aft (-Z), matching addRotatedBox(rx = +0.35)
        const y1 = 0.085 * cX + lv * sX;
        const z1 = -0.085 * sX + lv * cX;
        const x2 = lu * cY + z1 * sY;
        const z2 = -lu * sY + z1 * cY;
        return [px + x2, py + y1, pz + z2];
      };
      const pBL = xform(-hw, -hh);
      const pBR = xform( hw, -hh);
      const pTR = xform( hw,  hh);
      const pTL = xform(-hw,  hh);
      const base = q * 4;
      verts.push(pBL[0], pBL[1], pBL[2], u0, 1.0);
      verts.push(pBR[0], pBR[1], pBR[2], u1, 1.0);
      verts.push(pTR[0], pTR[1], pTR[2], u1, 0.0);
      verts.push(pTL[0], pTL[1], pTL[2], u0, 0.0);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  // ---- Top-Left 2 Thin Swaying Overhead Cockpit Cords (anchored & zip-tied harness, deep natural catenary sag!) ----
  function buildCockpitCables(gl) {
    const mb = new MeshBuilder();
    const wireCol1  = [0.045, 0.050, 0.060];
    const wireCol2  = [0.085, 0.092, 0.105];
    const clampCol  = [0.13, 0.14, 0.16];
    const tagYellow = [0.85, 0.70, 0.12];
    const wireMat   = [0.28, 0.45, 0.0, 1.0];
    const clampMat  = [0.55, 0.45, 0.0, 1.0];

    // Both cords converge tightly toward two off-screen bulkhead/canopy anchor points (well beyond camY=0.88 viewport edges!):
    //   Anchor A (left bulkhead grommet): (-2.35, 0.86, 0.34)
    //   Anchor B (upper canopy tie-down): (-0.28, 2.25, 0.34)
    const evalCord1 = (t) => {
      const x = -2.35 + t * 2.07;
      const baseY = 0.86 + t * 1.39;
      // Deep realistic gravity sag between left grommet -> mid tie-clamp -> upper canopy tie-down
      const sag = Math.sin(t * Math.PI) * 0.36 + Math.sin(t * Math.PI * 2.0) * 0.04;
      const z = 0.34 + Math.sin(t * Math.PI) * 0.025;
      return [x, baseY - sag, z];
    };
    const evalCord2 = (t) => {
      const c1 = evalCord1(t);
      // Secondary thinner cord pinches tight to Cord 1 at tie-clamps (t=0.28 and t=0.66), draping with extra slack between them!
      const pinch = Math.abs(Math.sin((t - 0.28) * Math.PI / 0.38));
      const slack = (0.014 + 0.058 * pinch) * Math.sin(t * Math.PI);
      return [c1[0] + 0.008 * Math.sin(t * Math.PI * 2.0), c1[1] - slack, c1[2] + 0.009];
    };

    const pts1 = [], pts2 = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts1.push(evalCord1(t));
      pts2.push(evalCord2(t));
    }
    mb.addTube(pts1, 0.0076, 8, wireCol1, wireMat);
    mb.addTube(pts2, 0.0048, 8, wireCol2, wireMat);

    // Physical cable-tie / bulkhead clamp sleeves binding the two cords together so they clearly look harnessed & tied!
    for (const ct of [0.28, 0.66]) {
      const p = evalCord1(ct);
      mb.addBox(p[0], p[1] - 0.006, p[2] + 0.004, 0.024, 0.026, 0.022, clampCol, clampMat, 0);
      // Tiny subtle yellow inspection zip-tie band on the upper clamp
      if (ct > 0.5) {
        mb.addBox(p[0] + 0.014, p[1] - 0.002, p[2] + 0.004, 0.006, 0.022, 0.020, tagYellow, [0.2, 0.45, 0.0, 1.0], 0);
      }
    }

    return mb.upload(gl);
  }

  // ---- Quarter-Circle Fan-Sector Glider Blade (5 overlapping curved wedge sectors form a solid quarter-circle: straight front edge, rounded back!) ----
  function buildWingBladeMesh(gl) {
    const mb = new MeshBuilder();
    const bladeBase = [0.23, 0.26, 0.31];
    const bladeEdge = [0.11, 0.13, 0.17];
    const bladeMat  = [0.64, 0.42, 0.0, 1.0];
    const edgeMat   = [0.76, 0.34, 0.0, 1.0];
    const R = 52.0;        // Full-flank quarter-circle wing radius (~52 m: nearly as long as the ship when folded!)
    const r0 = 1.4;        // Pivot hub radius
    const halfA = 0.172;   // ~19.7° sector wedge (5 sectors = ~90° solid quarter-circle with slight overlap!)
    const arcSegs = 5;
    const hT = 0.28;       // Half-thickness (0.56m solid armored metal plate)

    // Build curved pie-slice sector (top face, bottom face, curved outer rim, straight radial side ribs)
    const topIn = [], topOut = [], botIn = [], botOut = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = -halfA + (i / arcSegs) * (halfA * 2);
      const sx = Math.sin(a), cz = Math.cos(a);
      const [cr, cg, cb] = (i === 0 || i === arcSegs) ? bladeEdge : bladeBase;
      const [m, rg, em, al] = (i === 0 || i === arcSegs) ? edgeMat : bladeMat;
      topIn.push(mb.addVertex(sx * r0,  hT, cz * r0, 0,  1, 0, cr, cg, cb, m, rg, em, al));
      topOut.push(mb.addVertex(sx * R,  hT * 0.65, cz * R, 0,  1, 0, cr, cg, cb, m, rg, em, al));
      botIn.push(mb.addVertex(sx * r0, -hT, cz * r0, 0, -1, 0, cr, cg, cb, m, rg, em, al));
      botOut.push(mb.addVertex(sx * R, -hT * 0.65, cz * R, 0, -1, 0, cr, cg, cb, m, rg, em, al));
    }
    for (let i = 0; i < arcSegs; i++) {
      mb.addQuad(topIn[i], topOut[i], topOut[i + 1], topIn[i + 1]);
      mb.addQuad(botIn[i + 1], botOut[i + 1], botOut[i], botIn[i]);
      // Curved outer rim wall
      const aMid = -halfA + ((i + 0.5) / arcSegs) * (halfA * 2);
      const nx = Math.sin(aMid), nz = Math.cos(aMid);
      const a0 = -halfA + (i / arcSegs) * (halfA * 2);
      const a1 = -halfA + ((i + 1) / arcSegs) * (halfA * 2);
      const v0 = mb.addVertex(Math.sin(a0) * R,  hT * 0.65, Math.cos(a0) * R, nx, 0, nz, bladeEdge[0], bladeEdge[1], bladeEdge[2], edgeMat[0], edgeMat[1], edgeMat[2], edgeMat[3]);
      const v1 = mb.addVertex(Math.sin(a1) * R,  hT * 0.65, Math.cos(a1) * R, nx, 0, nz, bladeEdge[0], bladeEdge[1], bladeEdge[2], edgeMat[0], edgeMat[1], edgeMat[2], edgeMat[3]);
      const v2 = mb.addVertex(Math.sin(a1) * R, -hT * 0.65, Math.cos(a1) * R, nx, 0, nz, bladeEdge[0], bladeEdge[1], bladeEdge[2], edgeMat[0], edgeMat[1], edgeMat[2], edgeMat[3]);
      const v3 = mb.addVertex(Math.sin(a0) * R, -hT * 0.65, Math.cos(a0) * R, nx, 0, nz, bladeEdge[0], bladeEdge[1], bladeEdge[2], edgeMat[0], edgeMat[1], edgeMat[2], edgeMat[3]);
      mb.addQuad(v0, v3, v2, v1);
    }
    // Symmetrical dark radial seam ribs on BOTH edges so port & starboard fan wings are 100% mirror-symmetrical!
    mb.addBox(Math.sin(-halfA) * R * 0.5, 0.0, Math.cos(-halfA) * R * 0.5, 0.36, 0.50, R * 0.94, bladeEdge, edgeMat, 0);
    mb.addBox(Math.sin( halfA) * R * 0.5, 0.0, Math.cos( halfA) * R * 0.5, 0.36, 0.50, R * 0.94, bladeEdge, edgeMat, 0);
    return mb.upload(gl);
  }

  // ---- Anatomical Blended Zero-G Jointed Limb Builder (defined upper/lower segments + smooth spherical shoulder/elbow/hip/knee caps — NOT macaroni!) ----
  function addJointedLimbOn(mb, p0, pJoint, p1, r0, rJoint, r1, sides, col, mat) {
    const addTaperSeg = (a, b, ra, rb) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1e-5;
      const ax = dx / len, ay = dy / len, az = dz / len;
      const ref = Math.abs(ay) < 0.88 ? [0, 1, 0] : [1, 0, 0];
      let rx = ay * ref[2] - az * ref[1], ry = az * ref[0] - ax * ref[2], rz = ax * ref[1] - ay * ref[0];
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      const bx = ry * az - rz * ay, by = rz * ax - rx * az, bz = rx * ay - ry * ax;
      const start = mb.vCount;
      const stations = [
        [0.0, ra],
        [0.48, (ra * 0.52 + rb * 0.48) * 1.03],
        [1.0, rb]
      ];
      for (let s = 0; s < stations.length; s++) {
        const t = stations[s][0], rad = stations[s][1];
        const cx = a[0] + dx * t, cy = a[1] + dy * t, cz = a[2] + dz * t;
        for (let i = 0; i <= sides; i++) {
          const ang = (i / sides) * Math.PI * 2;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const nx = rx * ca + bx * sa, ny = ry * ca + by * sa, nz = rz * ca + bz * sa;
          mb.addVertex(cx + nx * rad, cy + ny * rad, cz + nz * rad, nx, ny, nz, col[0], col[1], col[2], mat[0], mat[1], mat[2], mat[3]);
        }
      }
      const stride = sides + 1;
      for (let s = 0; s < stations.length - 1; s++) {
        for (let i = 0; i < sides; i++) {
          const i0 = start + s * stride + i, i1 = i0 + stride;
          mb.addQuad(i0, i1, i1 + 1, i0 + 1);
        }
      }
    };
    addTaperSeg(p0, pJoint, r0, rJoint * 0.96);
    addTaperSeg(pJoint, p1, rJoint * 0.95, r1);
    mb.addSphere(p0[0], p0[1], p0[2], r0 * 1.08, r0 * 1.08, r0 * 1.08, 6, sides, col, mat);
    mb.addSphere(pJoint[0], pJoint[1], pJoint[2], rJoint * 1.06, rJoint * 1.06, rJoint * 1.06, 6, sides, col, mat);
  }

  // ---- Dedicated EVA Close-Up Hero Detail Layer (~780 tris, 1 draw call, lazy-built ONLY when entering Spacewalk!) ----
  function buildGideusEvaDetails(gl) {
    const mb = new MeshBuilder();
    const ribCol   = [0.22, 0.24, 0.27];
    const plateCol = [0.28, 0.31, 0.35];
    const trimCol  = [0.09, 0.10, 0.12];
    const hullMat  = [0.68, 0.56, 0.0, 1.0];
    const trimMat  = [0.28, 0.68, 0.0, 1.0];

    // 1. Ultra-Lowkey Flush Top Escape Hatch Seam at (0.0, 18.34, 22.0) — zero yellow/LED clutter!
    mb.addBox( 0.0, 18.36, 23.65, 3.4, 0.06, 0.12, trimCol, trimMat, 0);
    mb.addBox( 0.0, 18.36, 20.35, 3.4, 0.06, 0.12, trimCol, trimMat, 0);
    mb.addBox(-1.65, 18.36, 22.0, 0.12, 0.06, 3.4, trimCol, trimMat, 0);
    mb.addBox( 1.65, 18.36, 22.0, 0.12, 0.06, 3.4, trimCol, trimMat, 0);
    mb.addBox( 0.0, 18.38, 22.0, 3.1, 0.04, 0.06, trimCol, trimMat, 0);

    // 2. Subtle Matte-Gunmetal Recessed Grab Bars flanking the Hatch (NO bright yellow strips!)
    for (const rx of [-2.25, 2.25]) {
      mb.addBox(rx, 18.42, 22.0, 0.05, 0.05, 3.2, trimCol, trimMat, 0);
      mb.addBox(rx, 18.36, 20.5, 0.06, 0.14, 0.06, trimCol, trimMat, 0);
      mb.addBox(rx, 18.36, 23.5, 0.06, 0.14, 0.06, trimCol, trimMat, 0);
    }

    // 3. Monumental Circumferential Armor Rib Frames & Service Access Plates (tucked inside 1.65m chamfered edges!)
    for (const fz of [30.0, 16.5, -6.0, -32.0]) {
      mb.addBox( 18.38,  0.0, fz, 0.20, 32.8, 0.62, ribCol, hullMat, 0);
      mb.addBox(-18.38,  0.0, fz, 0.20, 32.8, 0.62, ribCol, hullMat, 0);
      mb.addBox(  0.0, 18.38, fz, 32.8, 0.20, 0.62, ribCol, hullMat, 0);
    }
    const hatches = [
      [18.38,  9.5, 22.0, 0.14, 4.2, 5.6],
      [18.38, -7.5, 22.0, 0.14, 4.2, 5.6],
      [18.38,  9.5, -16.0, 0.14, 4.6, 6.4],
      [ 7.5, 18.38, 19.0, 5.2, 0.14, 6.0],
      [-7.5, 18.38, -14.0, 5.2, 0.14, 6.0]
    ];
    for (const [hx, hy, hz, sx, sy, sz] of hatches) {
      mb.addBox(hx, hy, hz, sx, sy, sz, plateCol, hullMat, 0);
      mb.addBox(hx, hy, hz, sx + 0.04, sy * 0.88, sz * 0.88, trimCol, trimMat, 0);
    }

    // 4. Armored Dorsal Antenna Mast Plinth & Twin Cable Conduits at (0, 18.3, 5.0)
    mb.addCylinder(0.0, 18.58, 5.0, 1.35, 1.65, 0.56, 8, 'y', ribCol, hullMat);
    mb.addBox(0.0, 18.46, 2.2, 1.2, 0.32, 3.6, trimCol, trimMat, 0);
    mb.addBox(0.45, 18.42, -1.6, 0.18, 0.16, 4.6, ribCol, trimMat, 0);
    mb.addBox(-0.45, 18.42, -1.6, 0.18, 0.16, 4.6, ribCol, trimMat, 0);

    return mb.upload(gl);
  }

  // ---- Organic Blended Zero-G "Wobbly Little Guy" EVA Astronaut + Geometric 8-Hole Backpack (~680 tris, 0 gaps/kinks!) ----
  function buildEvaAstronautParts(gl) {
    const suitBlack = [0.042, 0.045, 0.052]; // Matte charcoal-black technical EVA fabric
    const suitSoft  = [0.052, 0.056, 0.064]; // Subtle graphite variation on cuffs/boots/collar
    const packBlack = [0.058, 0.062, 0.070]; // Matte dark-charcoal composite geometric pack
    const holeBlack = [0.005, 0.006, 0.008]; // Deep recessed dark thruster holes (NO protruding nozzles!)
    const helmBlack = [0.012, 0.014, 0.018]; // Solid obsidian orb helmet with subtle satin sheen
    const suitMat   = [0.04, 0.92, 0.0, 1.0];
    const packMat   = [0.08, 0.86, 0.0, 1.0];
    const holeMat   = [0.05, 0.96, 0.0, 1.0];
    const helmMat   = [0.12, 0.34, 0.0, 1.0];

    // 1. Soft Organic Torso + Rounded Shoulders & Blended Pelvis (10-sided smooth loft, no blocky corners!)
    const mb = new MeshBuilder();
    mb.addLoft([
      { y:  0.505, hx: 0.062, hzF: 0.056, hzB: 0.058, z:  0.028, col: suitSoft,  mat: suitMat },
      { y:  0.482, hx: 0.128, hzF: 0.076, hzB: 0.078, z:  0.026, col: suitBlack, mat: suitMat },
      { y:  0.432, hx: 0.158, hzF: 0.094, hzB: 0.092, z:  0.022, col: suitBlack, mat: suitMat },
      { y:  0.340, hx: 0.148, hzF: 0.100, hzB: 0.095, z:  0.014, col: suitBlack, mat: suitMat },
      { y:  0.215, hx: 0.128, hzF: 0.090, hzB: 0.088, z:  0.004, col: suitBlack, mat: suitMat },
      { y:  0.085, hx: 0.142, hzF: 0.094, hzB: 0.098, z: -0.004, col: suitBlack, mat: suitMat },
      { y: -0.025, hx: 0.150, hzF: 0.092, hzB: 0.102, z: -0.006, col: suitBlack, mat: suitMat },
      { y: -0.105, hx: 0.110, hzF: 0.068, hzB: 0.076, z: -0.006, col: suitBlack, mat: suitMat },
      { y: -0.142, hx: 0.048, hzF: 0.036, hzB: 0.040, z: -0.006, col: suitBlack, mat: suitMat }
    ], { sides: 10, sq: 2.0 });
    // Sculpted deltoid shoulder blend bulbs & hip socket pads so limbs blend like a continuous pressurized space suit!
    mb.addSphere(-0.132, 0.436, 0.022, 0.064, 0.060, 0.062, 6, 8, suitBlack, suitMat);
    mb.addSphere( 0.132, 0.436, 0.022, 0.064, 0.060, 0.062, 6, 8, suitBlack, suitMat);
    mb.addSphere(-0.078, -0.022, -0.005, 0.076, 0.072, 0.076, 6, 8, suitBlack, suitMat);
    mb.addSphere( 0.078, -0.022, -0.005, 0.076, 0.072, 0.076, 6, 8, suitBlack, suitMat);

    // Geometric Low-Poly Octagonal Backpack with 3 Octagonal Main Aft Rocket Ports + 8 Octagonal Recessed Radial Stabilizer Holes!
    mb.addCylinder(0, 0.345, -0.112, 0.162, 0.152, 0.092, 8, 'z', packBlack, packMat);
    mb.addBox(0, 0.345, -0.152, 0.14, 0.22, 0.024, suitBlack, packMat, 0);
    for (let m = 0; m < 3; m++) {
      const mj = EVA_MAIN_JETS[m];
      mb.addCylinder(mj[0], mj[1], mj[2], 0.018, 0.018, 0.018, 8, 'z', holeBlack, holeMat);
    }
    for (let k = 0; k < 8; k++) {
      const j = EVA_SHELL_JETS[k];
      mb.addCylinder(j[0], j[1], j[2], 0.014, 0.014, 0.022, 8, 'z', holeBlack, holeMat);
    }

    // 2. Separate Articulated Two-Tone ORB Helmet with Sculpted Edenbridge Head Inside (matches cockpit pilot 1:1!)
    const hmb = new MeshBuilder();
    const headColE = [0.055, 0.050, 0.052];
    const headMatE = [0.10, 0.76, 0.0, 1.0];
    const topOrbE  = [0.006, 0.007, 0.009];
    const topMatE  = [0.16, 0.22, 0.0, 1.0];
    const botOrbE  = [0.014, 0.018, 0.026];
    const botMatE  = [0.68, 0.055, 0.0, 0.82];
    hmb.addSphere(0, 0.015, 0.002, 0.060, 0.050, 0.058, 6, 8, suitSoft, suitMat);
    // Edenbridge sculpted human head inside the orb
    hmb.addLoft([
      { y:  0.118, hx: 0.034, hzF: 0.040, hzB: 0.040, z: -0.008 },
      { y:  0.104, hx: 0.060, hzF: 0.071, hzB: 0.068, z: -0.006 },
      { y:  0.078, hx: 0.073, hzF: 0.086, hzB: 0.084, z: -0.004 },
      { y:  0.034, hx: 0.076, hzF: 0.092, hzB: 0.088, z: -0.002 },
      { y:  0.010, hx: 0.075, hzF: 0.091, hzB: 0.084, z: -0.001 },
      { y: -0.018, hx: 0.072, hzF: 0.092, hzB: 0.074, z:  0.002 },
      { y: -0.048, hx: 0.062, hzF: 0.085, hzB: 0.058, z:  0.008 },
      { y: -0.078, hx: 0.048, hzF: 0.072, hzB: 0.038, z:  0.020 },
      { y: -0.102, hx: 0.024, hzF: 0.030, hzB: 0.020, z:  0.052 }
    ], { sides: 10, sq: 2.2, col: headColE, mat: headMatE, ox: 0, oy: 0.138, oz: 0.008 });
    // Perfect spherical two-tone orb helmet: opaque black top + smoked sunglasses lower half
    addTwoToneOrbHelmet(hmb, 0, 0.155, 0.012, 0.146, 12, 16, topOrbE, topMatE, botOrbE, botMatE);
    const head = hmb.upload(gl);

    // 3. Anatomical Blended Zero-G Limbs (defined elbows & knees with smooth spherical joint caps + organic mittens & boots!)
    const buildJointedLimb = (piv, p0, pJoint, p1, r0, rJoint, r1, handOrBoot) => {
      const lm = new MeshBuilder();
      const s = (p) => [p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]];
      const lp0 = s(p0), lpJ = s(pJoint), lp1 = s(p1);
      addJointedLimbOn(lm, lp0, lpJ, lp1, r0, rJoint, r1, 8, suitBlack, suitMat);
      if (handOrBoot === 'hand') {
        lm.addSphere(lp1[0], lp1[1], lp1[2] + 0.015, 0.044, 0.038, 0.054, 6, 8, suitSoft, suitMat);
      } else if (handOrBoot === 'boot') {
        lm.addSphere(lp1[0], lp1[1] - 0.018, lp1[2] + 0.012, 0.058, 0.054, 0.066, 6, 8, suitSoft, suitMat);
        lm.addSphere(lp1[0], lp1[1] - 0.028, lp1[2] + 0.072, 0.050, 0.042, 0.078, 6, 8, suitSoft, suitMat);
      }
      return lm.upload(gl);
    };

    const armL = buildJointedLimb(
      [-0.136, 0.436, 0.022],
      [-0.136, 0.436, 0.022], [-0.285, 0.305, 0.115], [-0.245, 0.385, 0.315],
      0.054, 0.044, 0.035, 'hand'
    );
    const armR = buildJointedLimb(
      [ 0.136, 0.436, 0.022],
      [ 0.136, 0.436, 0.022], [ 0.278, 0.275, 0.105], [ 0.225, 0.295, 0.305],
      0.054, 0.044, 0.035, 'hand'
    );
    const legL = buildJointedLimb(
      [-0.080, -0.022, -0.005],
      [-0.080, -0.022, -0.005], [-0.145, -0.340, 0.175], [-0.152, -0.665, 0.045],
      0.072, 0.058, 0.048, 'boot'
    );
    const legR = buildJointedLimb(
      [ 0.080, -0.022, -0.005],
      [ 0.080, -0.022, -0.005], [ 0.128, -0.395, 0.115], [ 0.142, -0.745, -0.025],
      0.072, 0.058, 0.048, 'boot'
    );

    return { body: mb.upload(gl), head, armL, armR, legL, legR };
  }

  // ---- Main Renderer Class (owned by GlobaStrike3D) ----
  class ShipCraftRenderer {
    constructor(gl) {
      this.gl = gl;
      this.prog = this._createProgram(gl, SHIP_VS, SHIP_FS);
      const SHIP_FS_LINEAR = SHIP_FS.replace(
        /gl_FragDepth = \(uLogF > 0\.0\)[\s\S]*?: gl_FragCoord\.z;/,
        '// Linear depth variant: preserves full hardware Early-Z/HSR in Cockpit View 1!'
      );
      this.progCockpit = this._createProgram(gl, SHIP_VS, SHIP_FS_LINEAR);
      const getShipU = (p) => ({
        uVPRel:      gl.getUniformLocation(p, 'uVPRel'),
        uOriginRel:  gl.getUniformLocation(p, 'uOriginRel'),
        uBasisR:     gl.getUniformLocation(p, 'uBasisR'),
        uBasisU:     gl.getUniformLocation(p, 'uBasisU'),
        uBasisF:     gl.getUniformLocation(p, 'uBasisF'),
        uScale:      gl.getUniformLocation(p, 'uScale'),
        uLogC:       gl.getUniformLocation(p, 'uLogC'),
        uLogF:       gl.getUniformLocation(p, 'uLogF'),
        uSunDir:     gl.getUniformLocation(p, 'uSunDir'),
        uPlanetUp:   gl.getUniformLocation(p, 'uPlanetUp'),
        uAtmoDay:    gl.getUniformLocation(p, 'uAtmoDay'),
        uSunLit:     gl.getUniformLocation(p, 'uSunLit'),
        uEarthDay:   gl.getUniformLocation(p, 'uEarthDay'),
        uThrustGlow: gl.getUniformLocation(p, 'uThrustGlow'),
        uEngineOff:  gl.getUniformLocation(p, 'uEngineOff'),
        uEngineCool: gl.getUniformLocation(p, 'uEngineCool'),
        uIgniteT:    gl.getUniformLocation(p, 'uIgniteT'),
        uEngVis:     gl.getUniformLocation(p, 'uEngVis'),
        uEngGear:    gl.getUniformLocation(p, 'uEngGear'),
        uGearLevel:  gl.getUniformLocation(p, 'uGearLevel'),
        uGearTint:   gl.getUniformLocation(p, 'uGearTint'),
        uRimHeat:    gl.getUniformLocation(p, 'uRimHeat'),
        uExposure:   gl.getUniformLocation(p, 'uExposure'),
        uIsExterior: gl.getUniformLocation(p, 'uIsExterior'),
        uInAtmo:     gl.getUniformLocation(p, 'uInAtmo'),
        uFlashPos:   gl.getUniformLocation(p, 'uFlashPos'),
        uFlashDir:   gl.getUniformLocation(p, 'uFlashDir'),
        uEvaRefl:    gl.getUniformLocation(p, 'uEvaRefl'),
        uReflTex:    gl.getUniformLocation(p, 'uReflTex'),
        uViewport:   gl.getUniformLocation(p, 'uViewport'),
        uReflValid:  gl.getUniformLocation(p, 'uReflValid'),
        uTime:       gl.getUniformLocation(p, 'uTime')
      });
      this.u = getShipU(this.prog);
      this.uCockpit = getShipU(this.progCockpit);

      this.progPlume = this._createProgram(gl, PLUME_VS, PLUME_FS);
      this.uPlume = {
        uVPRel:      gl.getUniformLocation(this.progPlume, 'uVPRel'),
        uOriginRel:  gl.getUniformLocation(this.progPlume, 'uOriginRel'),
        uBasisR:     gl.getUniformLocation(this.progPlume, 'uBasisR'),
        uBasisU:     gl.getUniformLocation(this.progPlume, 'uBasisU'),
        uBasisF:     gl.getUniformLocation(this.progPlume, 'uBasisF'),
        uPlumeScale: gl.getUniformLocation(this.progPlume, 'uPlumeScale'),
        uScale:      gl.getUniformLocation(this.progPlume, 'uScale'),
        uLogC:       gl.getUniformLocation(this.progPlume, 'uLogC'),
        uLogF:       gl.getUniformLocation(this.progPlume, 'uLogF'),
        uTime:       gl.getUniformLocation(this.progPlume, 'uTime'),
        uInstab:     gl.getUniformLocation(this.progPlume, 'uInstab'),
        uGearTint:   gl.getUniformLocation(this.progPlume, 'uGearTint'),
        uPlumeAlpha: gl.getUniformLocation(this.progPlume, 'uPlumeAlpha'),
        uExposure:   gl.getUniformLocation(this.progPlume, 'uExposure'),
        uG5Bar:      gl.getUniformLocation(this.progPlume, 'uG5Bar'),
        uIsPill:     gl.getUniformLocation(this.progPlume, 'uIsPill')
      };

      this.progHalo = this._createProgram(gl, HALO_VS, HALO_FS);
      this.uHalo = {
        uVPRel:     gl.getUniformLocation(this.progHalo, 'uVPRel'),
        uOriginRel: gl.getUniformLocation(this.progHalo, 'uOriginRel'),
        uBasisR:    gl.getUniformLocation(this.progHalo, 'uBasisR'),
        uBasisU:    gl.getUniformLocation(this.progHalo, 'uBasisU'),
        uBasisF:    gl.getUniformLocation(this.progHalo, 'uBasisF'),
        uScale:     gl.getUniformLocation(this.progHalo, 'uScale'),
        uLogC:      gl.getUniformLocation(this.progHalo, 'uLogC'),
        uLogF:      gl.getUniformLocation(this.progHalo, 'uLogF'),
        uHaloScale: gl.getUniformLocation(this.progHalo, 'uHaloScale'),
        uTime:      gl.getUniformLocation(this.progHalo, 'uTime'),
        uEngVis:    gl.getUniformLocation(this.progHalo, 'uEngVis'),
        uAperture:  gl.getUniformLocation(this.progHalo, 'uAperture'),
        uGearTint:  gl.getUniformLocation(this.progHalo, 'uGearTint'),
        uHaloAlpha: gl.getUniformLocation(this.progHalo, 'uHaloAlpha'),
        uExposure:  gl.getUniformLocation(this.progHalo, 'uExposure')
      };

      this.progSpark = this._createProgram(gl, SPARK_VS, SPARK_FS);
      this.uSpark = {
        uVPRel:     gl.getUniformLocation(this.progSpark, 'uVPRel'),
        uOriginRel: gl.getUniformLocation(this.progSpark, 'uOriginRel'),
        uBasisR:    gl.getUniformLocation(this.progSpark, 'uBasisR'),
        uBasisU:    gl.getUniformLocation(this.progSpark, 'uBasisU'),
        uBasisF:    gl.getUniformLocation(this.progSpark, 'uBasisF'),
        uScale:     gl.getUniformLocation(this.progSpark, 'uScale'),
        uLogC:      gl.getUniformLocation(this.progSpark, 'uLogC'),
        uLogF:      gl.getUniformLocation(this.progSpark, 'uLogF'),
        uTime:      gl.getUniformLocation(this.progSpark, 'uTime'),
        uSparkStr:  gl.getUniformLocation(this.progSpark, 'uSparkStr'),
        uDpr:       gl.getUniformLocation(this.progSpark, 'uDpr')
      };

      this.progMfd = this._createProgram(gl, MFD_VS, MFD_FS);
      this.uMfd = {
        uVPRel:     gl.getUniformLocation(this.progMfd, 'uVPRel'),
        uOriginRel: gl.getUniformLocation(this.progMfd, 'uOriginRel'),
        uBasisR:    gl.getUniformLocation(this.progMfd, 'uBasisR'),
        uBasisU:    gl.getUniformLocation(this.progMfd, 'uBasisU'),
        uBasisF:    gl.getUniformLocation(this.progMfd, 'uBasisF'),
        uScale:     gl.getUniformLocation(this.progMfd, 'uScale'),
        uLogC:      gl.getUniformLocation(this.progMfd, 'uLogC'),
        uLogF:      gl.getUniformLocation(this.progMfd, 'uLogF'),
        uMfdTex:    gl.getUniformLocation(this.progMfd, 'uMfdTex'),
        uHoloMode:  gl.getUniformLocation(this.progMfd, 'uHoloMode')
      };
      this.progHolo = this._createProgram(gl, HOLO_VS, HOLO_FS);
      this.uHolo = {
        uVPRel:     gl.getUniformLocation(this.progHolo, 'uVPRel'),
        uOriginRel: gl.getUniformLocation(this.progHolo, 'uOriginRel'),
        uBasisR:    gl.getUniformLocation(this.progHolo, 'uBasisR'),
        uBasisU:    gl.getUniformLocation(this.progHolo, 'uBasisU'),
        uBasisF:    gl.getUniformLocation(this.progHolo, 'uBasisF'),
        uTablePos:  gl.getUniformLocation(this.progHolo, 'uTablePos'),
        uScale:     gl.getUniformLocation(this.progHolo, 'uScale'),
        uHoloScale: gl.getUniformLocation(this.progHolo, 'uHoloScale'),
        uLogC:      gl.getUniformLocation(this.progHolo, 'uLogC'),
        uLogF:      gl.getUniformLocation(this.progHolo, 'uLogF'),
        uTime:      gl.getUniformLocation(this.progHolo, 'uTime'),
        uHoloTint:  gl.getUniformLocation(this.progHolo, 'uHoloTint'),
        uHoloPulse: gl.getUniformLocation(this.progHolo, 'uHoloPulse')
      };
      this.holoSystemMesh = buildHoloSystem(gl);
      this.holoGlobeMesh  = buildHoloGlobe(gl);
      this.holoProjMesh   = buildHoloProjectile(gl);
      this.mfdMesh = buildCockpitMfdQuads(gl);
      this.speedoHoloMesh = buildVerticalSpeedoHoloQuad(gl, false);
      this.bridgeMfdMesh = buildBridgeMfdQuads(gl);
      this.bridgeSpeedoHoloMesh = buildVerticalSpeedoHoloQuad(gl, true);
      const isMobMfd = (typeof window !== 'undefined' && (window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '')));
      this._mfdScale = isMobMfd ? 1 : 2;
      this._mfdCanvas = document.createElement('canvas');
      this._mfdCanvas.width = 1024 * this._mfdScale;
      this._mfdCanvas.height = 128 * this._mfdScale;
      this._mfdCtx = this._mfdCanvas.getContext('2d');
      this._mfdTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this._mfdTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this._mfdCanvas.width, this._mfdCanvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this._mfdLastMs = -9999;
      this._mfdLastSig = '';
      this._mfdLastDiscrete = '';

      this.hullMesh       = buildGideusHull(gl);
      this.evaDetailMesh  = null; // Lazy-built on first EVA Spacewalk entry (0 ms startup cost!)
      this.glassMesh      = buildGideusGlass(gl);
      this.wingBladeMesh  = buildWingBladeMesh(gl);
      this.antennaMesh    = buildDorsalAntennae(gl);
      this.nacelleMesh    = buildVtolNacelle(gl);
      this.plumeMesh      = buildPlumeCone(gl, 8, 8); // Matching 8-sided octagonal plasma cones (matches all octagonal jets & vents!)
      this.evaPlumeMesh   = buildPlumeCone(gl, 8, 4); // Matching 8-sided octagonal EVA jet cones!
      this.pillPlumeMesh  = buildPillPlume(gl);
      this.haloMesh       = buildNozzleHalos(gl);
      this.sparkMesh      = buildEngineSparks(gl);
      this.pilotTorsoMesh = buildCockpitPilotTorso(gl);
      this.pilotHeadMesh  = buildCockpitPilotHead(gl);
      this.cockpitMesh      = buildCockpitShell(gl);
      this.cockpitGlassMesh = buildCockpitWindshieldGlass(gl);
      this.cablesMesh       = buildCockpitCables(gl);
      this.evaParts       = buildEvaAstronautParts(gl);
      // Dynamic 3D EVA Safety Tether VBO (32-segment lush zero-G slack umbilical!)
      this.tetherVao = gl.createVertexArray();
      this.tetherVbo = gl.createBuffer();
      this._tetherPts = new Float32Array(33 * 13);
      gl.bindVertexArray(this.tetherVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tetherVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this._tetherPts.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 13 * 4, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 13 * 4, 3 * 4);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 13 * 4, 6 * 4);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 13 * 4, 9 * 4);
      gl.bindVertexArray(null);

      // Scratch buffers (0 GC per frame)
      this._vpCockpit = new Float32Array(16);
      this._tmpOrigin = new Float32Array(3);
      this._tmpR = new Float32Array(3);
      this._tmpU = new Float32Array(3);
      this._tmpF = new Float32Array(3);
      // 3-Stage Staggered Gear-Change Cascade State (Center Smalls -> Outer Smalls -> Center Big Pill on every up/down shift!)
      this._engGearPrev = 0;
      this._engGearTgt = 0;
      this._engShiftT = 1.0;
      this._engShiftDir = 1;
      this._engLastT = -1;
      this._engStageG = new Float32Array(3);
      this._tmpTint = new Float32Array(3);
      this._negR = new Float32Array(3);
      this._negU = new Float32Array(3);
      this._negF = new Float32Array(3);
      this._bodyOrigin = new Float32Array(3);
      this._bodyR = new Float32Array(3);
      this._bodyU = new Float32Array(3);
      this._bodyF = new Float32Array(3);
    }

    _createProgram(gl, vsSrc, fsSrc) {
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('ShipCraft shader compile error:', gl.getShaderInfoLog(s));
        }
        return s;
      };
      const p = gl.createProgram();
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('ShipCraft program link error:', gl.getProgramInfoLog(p));
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return p;
    }

    _drawMesh(mesh, originRel, bR, bU, bF, scale, uLocs) {
      const gl = this.gl;
      const u = uLocs || this.u;
      gl.uniform3fv(u.uOriginRel, originRel);
      gl.uniform3fv(u.uBasisR, bR);
      gl.uniform3fv(u.uBasisU, bU);
      gl.uniform3fv(u.uBasisF, bF);
      gl.uniform1f(u.uScale, scale);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, mesh.idxType, 0);
    }

    _drawPlume(baseRel, frameR, frameU, frameF, mToW, lx, ly, lz, bR, bU, bF, rx, ry, len, count) {
      const gl = this.gl;
      this._tmpOrigin[0] = baseRel[0] + (frameR[0] * lx + frameU[0] * ly + frameF[0] * lz) * mToW;
      this._tmpOrigin[1] = baseRel[1] + (frameR[1] * lx + frameU[1] * ly + frameF[1] * lz) * mToW;
      this._tmpOrigin[2] = baseRel[2] + (frameR[2] * lx + frameU[2] * ly + frameF[2] * lz) * mToW;
      gl.uniform3fv(this.uPlume.uOriginRel, this._tmpOrigin);
      gl.uniform3fv(this.uPlume.uBasisR, bR);
      gl.uniform3fv(this.uPlume.uBasisU, bU);
      gl.uniform3fv(this.uPlume.uBasisF, bF);
      gl.uniform3f(this.uPlume.uPlumeScale, rx, ry, len);
      gl.drawElements(gl.TRIANGLES, count || this.plumeMesh.count, gl.UNSIGNED_SHORT, 0);
    }

    // ---- Draw Full 3D USC Gideus Exterior (used in View 2 Exterior Chase AND Zero-G EVA!) ----
    drawExterior(opts) {
      const gl = this.gl;
      const {
        vpRelMat, logC, logF, shipRelPos, shipR, shipU, shipF,
        metersToWorld, vtolAngleRad, sunDir, planetUp, atmoDay,
        sunLit, thrustGlow, gearLevel = 0, enginesOff = false, engineCool = 0, igniteT = 1.0, exposure, time
      } = opts;

      // Continuous blended gear tint across all 25 sub-steps (G1.1 -> G5.5) with subtle incandescent core warmth per sub-step!
      const gc0 = Math.max(0, Math.min(5, gearLevel));
      const gi0 = Math.floor(gc0), gi1 = Math.min(5, gi0 + 1), gf = gc0 - gi0;
      const gtA = GEAR_TINTS[gi0], gtB = GEAR_TINTS[gi1];
      const stepWarm = gf * 0.14;
      const gTint = this._tmpTint;
      gTint[0] = Math.min(1.0, gtA[0] + (gtB[0] - gtA[0]) * gf + stepWarm);
      gTint[1] = Math.min(1.0, gtA[1] + (gtB[1] - gtA[1]) * gf + stepWarm);
      gTint[2] = Math.min(1.0, gtA[2] + (gtB[2] - gtA[2]) * gf + stepWarm);
      // Prometheus-style incandescent nozzle rim heat ramps smoothly across every sub-step from G1.4 -> G5.5!
      const rimHeat = (enginesOff || gearLevel <= 0.1) ? 0.0 : Math.max(0, Math.min(1, (gearLevel - 0.8) / 4.0));

      gl.useProgram(this.prog);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND); // Pure opaque pass for hull, antennae & nacelles (zero depth/alpha corruption!)
      gl.disable(gl.CULL_FACE);

      gl.uniformMatrix4fv(this.u.uVPRel, false, vpRelMat);
      gl.uniform1f(this.u.uLogC, logC);
      gl.uniform1f(this.u.uLogF, logF);
      gl.uniform3fv(this.u.uSunDir, sunDir);
      gl.uniform3fv(this.u.uPlanetUp, planetUp);
      gl.uniform3fv(this.u.uAtmoDay, atmoDay);
      gl.uniform1f(this.u.uSunLit, sunLit);
      gl.uniform1f(this.u.uEarthDay, opts.earthDay !== undefined ? opts.earthDay : sunLit);
      gl.uniform1f(this.u.uThrustGlow, enginesOff ? 0.0 : thrustGlow);
      gl.uniform1f(this.u.uEngineOff, enginesOff ? 1.0 : 0.0);
      // 3-Stage Sequence:
      // ON:  1) Center smalls (0..0.34) -> 2) Outer smalls (0.33..0.67) -> 3) Center big (0.66..1.00, ONLY free of atmosphere!)
      // OFF: 1) Center big (0..0.34) -> 2) Outer smalls (0.33..0.67) -> 3) Center smalls (0.66..1.00)
      const mainGate = opts.mainEngGate !== undefined ? opts.mainEngGate : 1.0;
      const visCtrSmalls = enginesOff ? 0.0 : smooth01(0.00, 0.34, igniteT) * (1.0 - smooth01(0.66, 1.00, engineCool));
      const visOutSmalls = enginesOff ? 0.0 : smooth01(0.33, 0.67, igniteT) * (1.0 - smooth01(0.33, 0.67, engineCool));
      const visCtrBig    = enginesOff ? 0.0 : smooth01(0.66, 1.00, igniteT) * (1.0 - smooth01(0.00, 0.34, engineCool)) * mainGate;

      const targetG = enginesOff ? 0.0 : gearLevel;
      const dtG = (this._engLastT >= 0 && time >= this._engLastT) ? Math.min(0.05, Math.max(0.001, time - this._engLastT)) : 0.016;
      this._engLastT = time;
      if (Math.abs(targetG - this._engGearTgt) > 0.16) {
        this._engGearPrev = this._engStageG[1];
        this._engGearTgt = targetG;
        this._engShiftDir = targetG >= this._engGearPrev ? 1 : -1;
        this._engShiftT = 0.0;
      } else {
        this._engGearTgt = targetG;
      }
      this._engShiftT = Math.min(1.0, this._engShiftT + dtG * 1.95);
      const sT = this._engShiftT;
      let wCtrS, wOutS, wCtrB;
      if (this._engShiftDir > 0) {
        // Shifting UP: 1) Center smalls -> 2) Outer smalls -> 3) Center big pill
        wCtrS = smooth01(0.00, 0.42, sT);
        wOutS = smooth01(0.24, 0.68, sT);
        wCtrB = smooth01(0.50, 1.00, sT);
      } else if (this._engGearPrev >= 3.85) {
        // Shifting DOWN from G4/G5: reverse order (Center big pill -> Outer smalls -> Center smalls!)
        wCtrB = smooth01(0.00, 0.38, sT);
        wOutS = smooth01(0.24, 0.66, sT);
        wCtrS = smooth01(0.50, 1.00, sT);
      } else {
        // Shifting DOWN below G4 (center big already off): Outer smalls -> Center smalls immediately!
        wCtrB = smooth01(0.00, 0.30, sT);
        wOutS = smooth01(0.00, 0.48, sT);
        wCtrS = smooth01(0.28, 0.84, sT);
      }
      const gCtrS = this._engGearPrev + (this._engGearTgt - this._engGearPrev) * wCtrS;
      const gOutS = this._engGearPrev + (this._engGearTgt - this._engGearPrev) * wOutS;
      const gCtrB = this._engGearPrev + (this._engGearTgt - this._engGearPrev) * wCtrB;
      this._engStageG[0] = gCtrS; this._engStageG[1] = gOutS; this._engStageG[2] = gCtrB;
      const sampleTint = (gVal, out) => {
        const gc = Math.max(0, Math.min(5, gVal));
        const i0 = Math.floor(gc), i1 = Math.min(5, i0 + 1), f = gc - i0;
        const t0 = GEAR_TINTS[i0], t1 = GEAR_TINTS[i1];
        out[0] = t0[0] + (t1[0] - t0[0]) * f;
        out[1] = t0[1] + (t1[1] - t0[1]) * f;
        out[2] = t0[2] + (t1[2] - t0[2]) * f;
        return out;
      };

      gl.uniform1f(this.u.uEngineCool, enginesOff ? 1.0 : engineCool);
      gl.uniform1f(this.u.uIgniteT, enginesOff ? 0.0 : igniteT);
      gl.uniform3f(this.u.uEngVis, visCtrSmalls, visOutSmalls, visCtrBig);
      gl.uniform3f(this.u.uEngGear, gCtrS, gOutS, gCtrB);
      gl.uniform1f(this.u.uGearLevel, enginesOff ? 0.0 : gearLevel);
      gl.uniform3fv(this.u.uGearTint, gTint);
      gl.uniform1f(this.u.uRimHeat, rimHeat);
      gl.uniform1f(this.u.uExposure, exposure);
      gl.uniform1f(this.u.uIsExterior, 1.0);
      gl.uniform1f(this.u.uInAtmo, (opts.inAtmo && !opts.isEva) ? 1.0 : 0.0);
      if (opts.flashPos && opts.flashDir) {
        gl.uniform4fv(this.u.uFlashPos, opts.flashPos);
        gl.uniform4fv(this.u.uFlashDir, opts.flashDir);
      } else {
        gl.uniform4f(this.u.uFlashPos, 0, 0, 0, 0);
        gl.uniform4f(this.u.uFlashDir, 0, 0, 1, 1);
      }
      if (opts.evaLocalPos && opts.isEva) {
        gl.uniform4f(this.u.uEvaRefl, opts.evaLocalPos[0], opts.evaLocalPos[1], opts.evaLocalPos[2], 1.0);
      } else {
        gl.uniform4f(this.u.uEvaRefl, 0, 0, 0, 0);
      }
      gl.uniform1f(this.u.uTime, time);

      // 1. Main Monolithic Hull (lean View 2 flight model + dedicated EVA close-up hero detail layer during Spacewalk!)
      this._drawMesh(this.hullMesh, shipRelPos, shipR, shipU, shipF, metersToWorld);
      if (opts.isEva) {
        if (!this.evaDetailMesh) this.evaDetailMesh = buildGideusEvaDetails(gl);
        this._drawMesh(this.evaDetailMesh, shipRelPos, shipR, shipU, shipF, metersToWorld);
      }

      // 1B. Underdamped Whippy Needle-Thin Dorsal Antennae (exact orthonormal R_x(antWZ) * R_z(antWX) basis — zero shear!)
      const antWX = (opts.antWobbleX || 0);
      const antWZ = (opts.antWobbleZ || 0);
      const cWX = Math.cos(antWX), sWX = Math.sin(antWX);
      const cWZ = Math.cos(antWZ), sWZ = Math.sin(antWZ);
      this._tmpR[0] = shipR[0] * cWX + shipU[0] * sWX;
      this._tmpR[1] = shipR[1] * cWX + shipU[1] * sWX;
      this._tmpR[2] = shipR[2] * cWX + shipU[2] * sWX;
      this._tmpU[0] = -shipR[0] * sWX * cWZ + shipU[0] * cWX * cWZ + shipF[0] * sWZ;
      this._tmpU[1] = -shipR[1] * sWX * cWZ + shipU[1] * cWX * cWZ + shipF[1] * sWZ;
      this._tmpU[2] = -shipR[2] * sWX * cWZ + shipU[2] * cWX * cWZ + shipF[2] * sWZ;
      this._tmpF[0] =  shipR[0] * sWX * sWZ - shipU[0] * cWX * sWZ + shipF[0] * cWZ;
      this._tmpF[1] =  shipR[1] * sWX * sWZ - shipU[1] * cWX * sWZ + shipF[1] * cWZ;
      this._tmpF[2] =  shipR[2] * sWX * sWZ - shipU[2] * cWX * sWZ + shipF[2] * cWZ;
      this._tmpOrigin[0] = shipRelPos[0] + (shipU[0] * 18.3 + shipF[0] * 5.0) * metersToWorld;
      this._tmpOrigin[1] = shipRelPos[1] + (shipU[1] * 18.3 + shipF[1] * 5.0) * metersToWorld;
      this._tmpOrigin[2] = shipRelPos[2] + (shipU[2] * 18.3 + shipF[2] * 5.0) * metersToWorld;
      this._drawMesh(this.antennaMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, metersToWorld);

      // 2. Four Articulated Rotating Circular VTOL / Lander Nacelles (2 Port, 2 Starboard — zero-GC flat table!)
      const cA = Math.cos(vtolAngleRad), sA = Math.sin(vtolAngleRad);
      this._tmpU[0] = shipU[0] * cA + shipF[0] * sA;
      this._tmpU[1] = shipU[1] * cA + shipF[1] * sA;
      this._tmpU[2] = shipU[2] * cA + shipF[2] * sA;
      this._tmpF[0] = -shipU[0] * sA + shipF[0] * cA;
      this._tmpF[1] = -shipU[1] * sA + shipF[1] * cA;
      this._tmpF[2] = -shipU[2] * sA + shipF[2] * cA;

      for (let i = 0; i < 4; i++) {
        const lx = NAC_POS[i * 3], ly = NAC_POS[i * 3 + 1], lz = NAC_POS[i * 3 + 2];
        this._tmpOrigin[0] = shipRelPos[0] + (shipR[0] * lx + shipU[0] * ly + shipF[0] * lz) * metersToWorld;
        this._tmpOrigin[1] = shipRelPos[1] + (shipR[1] * lx + shipU[1] * ly + shipF[1] * lz) * metersToWorld;
        this._tmpOrigin[2] = shipRelPos[2] + (shipR[2] * lx + shipU[2] * ly + shipF[2] * lz) * metersToWorld;
        this._drawMesh(this.nacelleMesh, this._tmpOrigin, shipR, this._tmpU, this._tmpF, metersToWorld);
      }

      // 2A. Atmospheric Quarter-Circle Fan Glider Wings — 100% symmetrical, emerging cleanly from the TOP-LEFT & TOP-RIGHT upper side slots!
      // (Dead-level plane, straight leading edge at 90° across the front, smooth rounded quarter-circle arc sweeping back to the rear!)
      const wingDeploy = opts.wingDeploy || 0;
      if (wingDeploy > 0.005 && this.wingBladeMesh) {
        const FAN_FINAL = [1.728, 2.042, 2.356, 2.670, 2.984];
        const STOW_ANG  = 3.1416;
        for (let side = -1; side <= 1; side += 2) {
          for (let k = 0; k < 5; k++) {
            const pk = smooth01(k * 0.10, 0.58 + k * 0.10, wingDeploy);
            if (pk <= 0.002) continue;
            const yaw = side * (STOW_ANG + (FAN_FINAL[k] - STOW_ANG) * pk);
            const cY = Math.cos(yaw), sY = Math.sin(yaw);
            // Perfectly level & mirror-symmetrical (zero asymmetric tilt bug!)
            this._tmpF[0] = shipR[0] * sY + shipF[0] * cY;
            this._tmpF[1] = shipR[1] * sY + shipF[1] * cY;
            this._tmpF[2] = shipR[2] * sY + shipF[2] * cY;
            this._tmpR[0] = shipR[0] * cY - shipF[0] * sY;
            this._tmpR[1] = shipR[1] * cY - shipF[1] * sY;
            this._tmpR[2] = shipR[2] * cY - shipF[2] * sY;
            this._tmpU[0] = shipU[0];
            this._tmpU[1] = shipU[1];
            this._tmpU[2] = shipU[2];
            // Flush top-side slot pivots on port (-X) & starboard (+X) upper flank edges (y = 17.0m, right at the top side edge!)
            const hx = side * (15.2 + 1.8 * pk);
            const hy = 17.0 + k * 0.10;
            const hz = 20.0;
            this._tmpOrigin[0] = shipRelPos[0] + (shipR[0] * hx + shipU[0] * hy + shipF[0] * hz) * metersToWorld;
            this._tmpOrigin[1] = shipRelPos[1] + (shipR[1] * hx + shipU[1] * hy + shipF[1] * hz) * metersToWorld;
            this._tmpOrigin[2] = shipRelPos[2] + (shipR[2] * hx + shipU[2] * hy + shipF[2] * hz) * metersToWorld;
            this._drawMesh(this.wingBladeMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, metersToWorld);
          }
        }
      }

      // 2A-2. 1:1 Exterior Bridge Interior Details (Seated Pilot when not on EVA + 4 LIVE Functioning MFD Screens + 2 Glowing 3D Holograms!)
      if (!opts.isEva && this.pilotTorsoMesh && this.pilotHeadMesh) {
        const pScale = metersToWorld * 4.4;
        this._tmpOrigin[0] = shipRelPos[0] + (shipU[0] * -5.4 + shipF[0] * 35.1) * metersToWorld;
        this._tmpOrigin[1] = shipRelPos[1] + (shipU[1] * -5.4 + shipF[1] * 35.1) * metersToWorld;
        this._tmpOrigin[2] = shipRelPos[2] + (shipU[2] * -5.4 + shipF[2] * 35.1) * metersToWorld;
        this._drawMesh(this.pilotTorsoMesh, this._tmpOrigin, shipR, shipU, shipF, pScale);
        this._tmpOrigin[0] += shipU[0] * 1.58 * metersToWorld;
        this._tmpOrigin[1] += shipU[1] * 1.58 * metersToWorld;
        this._tmpOrigin[2] += shipU[2] * 1.58 * metersToWorld;
        this._drawMesh(this.pilotHeadMesh, this._tmpOrigin, shipR, shipU, shipF, pScale);
      }
      // Gate exterior bridge MFD + hologram draws to front-hemisphere / EVA visibility (0 wasted draws or GPU uploads in View 2 Chase!)
      const toCamBridgeDot = -(shipRelPos[0] * shipF[0] + shipRelPos[1] * shipF[1] + shipRelPos[2] * shipF[2]);
      const bridgeFrontVis = !!(opts.isEva || toCamBridgeDot > -15.0 * metersToWorld);
      if (bridgeFrontVis && this.bridgeMfdMesh && this._mfdTex) {
        this._updateMfdAtlas(opts.mfdData, time);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.useProgram(this.progMfd);
        gl.uniformMatrix4fv(this.uMfd.uVPRel, false, vpRelMat);
        gl.uniform3fv(this.uMfd.uOriginRel, shipRelPos);
        gl.uniform3fv(this.uMfd.uBasisR, shipR);
        gl.uniform3fv(this.uMfd.uBasisU, shipU);
        gl.uniform3fv(this.uMfd.uBasisF, shipF);
        gl.uniform1f(this.uMfd.uScale, metersToWorld);
        gl.uniform1f(this.uMfd.uLogC, logC);
        gl.uniform1f(this.uMfd.uLogF, logF);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this._mfdTex);
        gl.uniform1i(this.uMfd.uMfdTex, 0);
        gl.uniform1f(this.uMfd.uHoloMode, 0.0);
        gl.bindVertexArray(this.bridgeMfdMesh.vao);
        gl.drawElements(gl.TRIANGLES, this.bridgeMfdMesh.count, gl.UNSIGNED_SHORT, 0);
        if (this.bridgeSpeedoHoloMesh) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.uniform1f(this.uMfd.uHoloMode, 1.0);
          gl.bindVertexArray(this.bridgeSpeedoHoloMesh.vao);
          gl.drawElements(gl.TRIANGLES, this.bridgeSpeedoHoloMesh.count, gl.UNSIGNED_SHORT, 0);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        gl.useProgram(this.prog);
      }
      if (bridgeFrontVis && this.holoSystemMesh && this.holoGlobeMesh) {
        const mdH = opts.mfdData || {};
        const bColH = mdH.bodyColor || [0.35, 0.95, 0.86];
        const dmgH = Math.max(0, Math.min(1, 1.0 - ((mdH.crustPct !== undefined ? mdH.crustPct : 100) / 100)));
        const matH = mdH.strikeMatKey || 'rock';
        const pTint = matH === 'ice' ? [0.52, 1.15, 1.45] : (matH === 'iron' ? [1.15, 0.98, 0.78] : (matH === 'tungsten' ? [0.95, 1.12, 1.35] : (matH === 'exotic' ? [1.35, 0.45, 1.45] : [1.05, 0.88, 0.72])));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(this.progHolo);
        gl.uniformMatrix4fv(this.uHolo.uVPRel, false, vpRelMat);
        gl.uniform3fv(this.uHolo.uOriginRel, shipRelPos);
        gl.uniform3fv(this.uHolo.uBasisR, shipR);
        gl.uniform3fv(this.uHolo.uBasisU, shipU);
        gl.uniform3fv(this.uHolo.uBasisF, shipF);
        gl.uniform1f(this.uHolo.uScale, metersToWorld);
        gl.uniform1f(this.uHolo.uHoloScale, 6.2);
        gl.uniform1f(this.uHolo.uLogC, logC);
        gl.uniform1f(this.uHolo.uLogF, logF);
        gl.uniform1f(this.uHolo.uTime, time);
        // Inner-Left Bridge Console -> Glowing 3D Solar System Hologram
        gl.uniform3f(this.uHolo.uHoloTint, 1.0, 1.0, 1.0);
        gl.uniform1f(this.uHolo.uHoloPulse, 0.25);
        gl.uniform3f(this.uHolo.uTablePos, -4.2, -3.5, 36.4);
        gl.bindVertexArray(this.holoSystemMesh.vao);
        gl.drawElements(gl.TRIANGLES, this.holoSystemMesh.count, gl.UNSIGNED_SHORT, 0);
        // Outer-Right Bridge Console -> Glowing Live 3D Planet Globe Hologram (pin ONLY when impacted!)
        gl.uniform3f(this.uHolo.uHoloTint, (0.55 + bColH[0] * 0.85) * (1 + dmgH * 0.45), (0.55 + bColH[1] * 0.75) * (1 - dmgH * 0.35), (0.55 + bColH[2] * 0.75) * (1 - dmgH * 0.45));
        gl.uniform1f(this.uHolo.uHoloPulse, (mdH.impacts || 0) > 0 ? 0.65 : 0.2);
        gl.uniform3f(this.uHolo.uTablePos, 10.2, -3.3, 34.8);
        gl.bindVertexArray(this.holoGlobeMesh.vao);
        const globeCntExt = ((mdH.impacts || 0) > 0) ? this.holoGlobeMesh.count : (this.holoGlobeMesh.baseCount || this.holoGlobeMesh.count);
        gl.drawElements(gl.TRIANGLES, globeCntExt, gl.UNSIGNED_SHORT, 0);
        // Outer-Left Bridge Console -> Glowing Live 3D Projectile Hologram (synced to material & armed pulse!)
        if (this.holoProjMesh) {
          gl.uniform3f(this.uHolo.uHoloTint, pTint[0], pTint[1], pTint[2]);
          gl.uniform1f(this.uHolo.uHoloPulse, mdH.strikeArmed ? 1.0 : 0.25);
          gl.uniform3f(this.uHolo.uTablePos, -10.2, -3.3, 34.8);
          gl.bindVertexArray(this.holoProjMesh.vao);
          gl.drawElements(gl.TRIANGLES, this.holoProjMesh.count, gl.UNSIGNED_SHORT, 0);
        }
        gl.depthMask(true);
        gl.useProgram(this.prog);
      }

      // 2B. Separate Transparent Mirror Front Glass Slab (depthMask=false, CULL_FACE=BACK -> pixel-perfect planar mirror FBO!)
      if (opts.reflTex && opts.viewportW > 0 && opts.viewportH > 0) {
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, opts.reflTex);
        gl.uniform1i(this.u.uReflTex, 5);
        gl.uniform2f(this.u.uViewport, opts.viewportW, opts.viewportH);
        gl.uniform1f(this.u.uReflValid, 1.0);
        gl.activeTexture(gl.TEXTURE0);
      } else {
        gl.uniform2f(this.u.uViewport, opts.viewportW || 1, opts.viewportH || 1);
        gl.uniform1f(this.u.uReflValid, 0.0);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      this._drawMesh(this.glassMesh, shipRelPos, shipR, shipU, shipF, metersToWorld);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(true);

      // 3. Opaque Glowing Plasma Eggs + Optical Glow Halos + Always-On Atmospheric Leg VTOL Jets + Always-Active RCS + Sparks!
      const engineVis = Math.max(visCtrSmalls, visOutSmalls, visCtrBig);
      const rotR = opts.rotRates || ZERO3;
      const hasRcs = !opts.isEva && (Math.abs(rotR[0]) > 0.04 || Math.abs(rotR[1]) > 0.04 || Math.abs(rotR[2]) > 0.04);
      const vtolLegsOn = !!(opts.inAtmo && !opts.isEva && Math.cos(vtolAngleRad) > -0.2);

      if (engineVis > 0.01 || hasRcs || vtolLegsOn) {
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.disable(gl.CULL_FACE);

        const gNorm = Math.max(0.0, Math.min(1.0, (gearLevel - 0.2) / 4.8));
        const apCtrSFrac = Math.pow(Math.max(0.0, Math.min(1.0, gCtrS / 5.0)), 0.88);
        const apOutSFrac = Math.pow(Math.max(0.0, Math.min(1.0, gOutS / 5.0)), 0.88);
        const ctrSApR = 0.44 + 1.84 * apCtrSFrac;
        const outSApR = 0.44 + 1.84 * apOutSFrac;
        const pillAp = smooth01(3.15, 5.0, gCtrB);

        // 3A. Opaque-to-Low-Opacity Glowing Plasma Eggs + Central Tongue (3-Stage Staggered Gear Cascade: Center Smalls -> Outer Smalls -> Center Pill!)
        if (engineVis > 0.01 && (gCtrS > 0.15 || gOutS > 0.15 || gCtrB > 0.15)) {
          const pStr = Math.min(1.0, 0.88 + gNorm * 0.11);
          const instab = Math.min(1.0, 0.55 + gNorm * 0.42);
          const gNormCtrS = Math.max(0.0, Math.min(1.0, (gCtrS - 1.0) / 4.0));
          const gNormOutS = Math.max(0.0, Math.min(1.0, (gOutS - 1.0) / 4.0));
          const gNormCtrB = Math.max(0.0, Math.min(1.0, (gCtrB - 1.0) / 4.0));
          const g5CtrS = Math.max(0.0, Math.min(1.0, (gCtrS - 4.0) / 1.0));
          const g5OutS = Math.max(0.0, Math.min(1.0, (gOutS - 4.0) / 1.0));
          const g5CtrB = Math.max(0.0, Math.min(1.0, (gCtrB - 4.0) / 1.0));
          const cLenFlick = 1.0 + (Math.sin(time * 29.0) * 0.075 + Math.cos(time * 47.0 + 1.3) * 0.045) * (0.72 + 0.28 * gNormCtrB);
          const centerLen = (4.9 + gNormCtrB * 6.8 + g5CtrB * 10.8) * cLenFlick * (0.35 + 0.65 * visCtrBig);
          const ctrSLenBase = 2.65 + gNormCtrS * 6.8 + g5CtrS * 9.8;
          const outSLenBase = 2.65 + gNormOutS * 6.8 + g5OutS * 9.8;
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(this.progPlume);
          gl.uniformMatrix4fv(this.uPlume.uVPRel, false, vpRelMat);
          gl.uniform1f(this.uPlume.uScale, metersToWorld);
          gl.uniform1f(this.uPlume.uLogC, logC);
          gl.uniform1f(this.uPlume.uLogF, logF);
          gl.uniform1f(this.uPlume.uTime, time);
          gl.uniform1f(this.uPlume.uExposure, exposure);
          gl.uniform1f(this.uPlume.uInstab, instab);
          gl.uniform1f(this.uPlume.uG5Bar, 0.0);
          gl.uniform1f(this.uPlume.uIsPill, 0.0);
          gl.bindVertexArray(this.plumeMesh.vao);
          for (let j = 0; j < 6; j++) {
            const isCenterSmall = (j === 1 || j === 4);
            const jVis = isCenterSmall ? visCtrSmalls : visOutSmalls;
            const jGear = isCenterSmall ? gCtrS : gOutS;
            if (jVis > 0.04 && jGear > 0.15) {
              const jApR = isCenterSmall ? ctrSApR : outSApR;
              const jLenB = isCenterSmall ? ctrSLenBase : outSLenBase;
              const jFlick = 1.0 + (Math.sin(time * 31.0 + j * 2.17) * 0.075 + Math.cos(time * 51.0 - j * 1.63) * 0.045) * (0.72 + 0.28 * (isCenterSmall ? gNormCtrS : gNormOutS));
              gl.uniform3fv(this.uPlume.uGearTint, sampleTint(jGear, this._tmpTint));
              gl.uniform1f(this.uPlume.uPlumeAlpha, pStr * jVis);
              this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, OUTER_JET_POS[j * 2], OUTER_JET_POS[j * 2 + 1], -48.55, shipR, shipU, shipF, jApR, jApR, jLenB * jFlick * (0.45 + 0.55 * jVis));
            }
          }
          // Central pill-shaped plasma tongue: initially a razor-clean thin ovoid slit (G4) -> full lit pill mouth (G5)!
          if (visCtrBig > 0.04 && gCtrB > 0.15) {
            gl.uniform1f(this.uPlume.uIsPill, 1.0);
            gl.uniform3fv(this.uPlume.uGearTint, sampleTint(gCtrB, this._tmpTint));
            gl.uniform1f(this.uPlume.uPlumeAlpha, pStr * visCtrBig);
            gl.bindVertexArray(this.pillPlumeMesh.vao);
            this._tmpOrigin[0] = shipRelPos[0] + (shipF[0] * -48.35) * metersToWorld;
            this._tmpOrigin[1] = shipRelPos[1] + (shipF[1] * -48.35) * metersToWorld;
            this._tmpOrigin[2] = shipRelPos[2] + (shipF[2] * -48.35) * metersToWorld;
            gl.uniform3fv(this.uPlume.uOriginRel, this._tmpOrigin);
            gl.uniform3fv(this.uPlume.uBasisR, shipR);
            gl.uniform3fv(this.uPlume.uBasisU, shipU);
            gl.uniform3fv(this.uPlume.uBasisF, shipF);
            const pillRx = 10.6 + 2.0 * pillAp;
            const pillRy = 0.36 + 2.84 * pillAp;
            const pillLen = centerLen * (0.58 + 0.42 * pillAp);
            gl.uniform3f(this.uPlume.uPlumeScale, pillRx, pillRy, pillLen);
            gl.drawElements(gl.TRIANGLES, this.pillPlumeMesh.count, gl.UNSIGNED_SHORT, 0);
          }
        }

        // 3A-VTOL. Bottom 4 Leg Hover Jets ALWAYS ON in atmosphere; when ROLLING, only ONE side of the main VTOL jets fires!
        const rolRateV = rotR[2] || 0;
        const rollActiveV = !opts.isEva && Math.abs(rolRateV) > 0.04;
        if (vtolLegsOn || rollActiveV) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(this.progPlume);
          gl.uniformMatrix4fv(this.uPlume.uVPRel, false, vpRelMat);
          gl.uniform1f(this.uPlume.uScale, metersToWorld);
          gl.uniform1f(this.uPlume.uLogC, logC);
          gl.uniform1f(this.uPlume.uLogF, logF);
          gl.uniform1f(this.uPlume.uTime, time);
          gl.uniform1f(this.uPlume.uExposure, exposure);
          gl.uniform3fv(this.uPlume.uGearTint, gTint);
          gl.uniform1f(this.uPlume.uInstab, 0.32);
          gl.uniform1f(this.uPlume.uG5Bar, 0.0);
          gl.uniform1f(this.uPlume.uIsPill, 0.0);
          gl.bindVertexArray(this.plumeMesh.vao);
          const vBaseLen = 3.8 + gNorm * 3.4;
          const rollBlend = rollActiveV ? Math.min(1.0, (Math.abs(rolRateV) - 0.04) / 0.12) : 0.0;
          // Rolling right (rolRateV > 0) lifts port side (lx < 0); rolling left (rolRateV < 0) lifts starboard side (lx > 0)!
          const activeRollSide = rolRateV > 0 ? -1 : 1;
          for (let i = 0; i < 4; i++) {
            const lx = NAC_POS[i * 3], ly = NAC_POS[i * 3 + 1], lz = NAC_POS[i * 3 + 2];
            const legSide = lx < 0 ? -1 : 1;
            let sideWeight = vtolLegsOn ? 1.0 : 0.0;
            if (rollActiveV) {
              if (legSide === activeRollSide) {
                sideWeight = Math.max(sideWeight, rollBlend) * (1.0 + 0.32 * rollBlend);
              } else {
                // Opposite side main VTOL jets throttle OFF while rolling so only ONE side is on!
                sideWeight *= (1.0 - rollBlend);
              }
            }
            if (sideWeight < 0.04) continue;
            const vf = 1.0 + Math.sin(time * 24.0 + i * 1.7) * 0.07;
            this._tmpOrigin[0] = shipRelPos[0] + (shipR[0] * lx + shipU[0] * ly + shipF[0] * lz - this._tmpU[0] * 10.35) * metersToWorld;
            this._tmpOrigin[1] = shipRelPos[1] + (shipR[1] * lx + shipU[1] * ly + shipF[1] * lz - this._tmpU[1] * 10.35) * metersToWorld;
            this._tmpOrigin[2] = shipRelPos[2] + (shipR[2] * lx + shipU[2] * ly + shipF[2] * lz - this._tmpU[2] * 10.35) * metersToWorld;
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.95, 0.84 * Math.min(1.0, sideWeight)));
            gl.uniform3fv(this.uPlume.uOriginRel, this._tmpOrigin);
            gl.uniform3fv(this.uPlume.uBasisR, shipR);
            gl.uniform3fv(this.uPlume.uBasisU, this._tmpF);
            gl.uniform3fv(this.uPlume.uBasisF, this._tmpU);
            gl.uniform3f(this.uPlume.uPlumeScale, 1.85, 1.85, vBaseLen * vf * Math.min(1.35, sideWeight));
            gl.drawElements(gl.TRIANGLES, this.plumeMesh.count, gl.UNSIGNED_SHORT, 0);
          }
        }

        // 3B. Focused Gear-Colored Additive Optical Glow Aura across active rear engines
        if (engineVis > 0.01) {
          gl.blendFunc(gl.ONE, gl.ONE);
          const haloAlpha = (gearLevel <= 0.15 ? 0.26 : (0.34 + gNorm * 0.16));
          const haloScale = gearLevel <= 0.15 ? 0.90 : (0.98 + gNorm * 0.22);
          gl.useProgram(this.progHalo);
          gl.uniformMatrix4fv(this.uHalo.uVPRel, false, vpRelMat);
          gl.uniform3fv(this.uHalo.uOriginRel, shipRelPos);
          gl.uniform3fv(this.uHalo.uBasisR, shipR);
          gl.uniform3fv(this.uHalo.uBasisU, shipU);
          gl.uniform3fv(this.uHalo.uBasisF, shipF);
          gl.uniform1f(this.uHalo.uScale, metersToWorld);
          gl.uniform1f(this.uHalo.uLogC, logC);
          gl.uniform1f(this.uHalo.uLogF, logF);
          gl.uniform1f(this.uHalo.uHaloScale, haloScale);
          gl.uniform1f(this.uHalo.uTime, time);
          gl.uniform3f(this.uHalo.uEngVis, visCtrSmalls, visOutSmalls, visCtrBig);
          gl.uniform3f(this.uHalo.uAperture, apCtrSFrac, apOutSFrac, pillAp);
          gl.uniform3fv(this.uHalo.uGearTint, gTint);
          gl.uniform1f(this.uHalo.uHaloAlpha, haloAlpha);
          gl.uniform1f(this.uHalo.uExposure, exposure);
          gl.bindVertexArray(this.haloMesh.vao);
          gl.drawElements(gl.TRIANGLES, this.haloMesh.count, gl.UNSIGNED_SHORT, 0);
        }

        // 3C. Live Forward RCS Stabilizing Jet Puffs (ALWAYS active on rotation/turning even when main engines are off!)
        if (hasRcs) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(this.progPlume);
          gl.uniformMatrix4fv(this.uPlume.uVPRel, false, vpRelMat);
          gl.uniform1f(this.uPlume.uScale, metersToWorld);
          gl.uniform1f(this.uPlume.uLogC, logC);
          gl.uniform1f(this.uPlume.uLogF, logF);
          gl.uniform1f(this.uPlume.uTime, time);
          gl.uniform1f(this.uPlume.uExposure, exposure);
          gl.uniform3fv(this.uPlume.uGearTint, RCS_TINT);
          gl.uniform1f(this.uPlume.uInstab, 0.25);
          gl.uniform1f(this.uPlume.uG5Bar, 0.0);
          gl.uniform1f(this.uPlume.uIsPill, 0.0);
          gl.bindVertexArray(this.plumeMesh.vao);
          const nR = this._negR, nU = this._negU, nF = this._negF;
          nR[0] = -shipR[0]; nR[1] = -shipR[1]; nR[2] = -shipR[2];
          nU[0] = -shipU[0]; nU[1] = -shipU[1]; nU[2] = -shipU[2];
          nF[0] = -shipF[0]; nF[1] = -shipF[1]; nF[2] = -shipF[2];
          // Non-repeating shuffled piston firing order across the 3 compact stabilizers (half size, higher opacity!)
          const epoch = Math.floor(time * 1.45);
          const pistonPulse = (idx, bankId) => {
            const perm = RCS_PERMS[(epoch * 5 + bankId * 3 + 1) % 6];
            const slot = perm[idx];
            const freq = 22.0 + ((epoch + bankId) % 3) * 3.5;
            const ph = slot * 2.0944 + bankId * 1.37 + epoch * 0.71;
            return 0.42 + 0.58 * Math.sin(time * freq + ph);
          };
          const yawR = rotR[0], pitR = rotR[1], rolR = rotR[2];
          if (Math.abs(pitR) > 0.04) {
            const s = Math.min(1, Math.abs(pitR));
            const bankId = pitR > 0 ? 1 : 2;
            for (let k = -1; k <= 1; k++) {
              const p = pistonPulse(k + 1, bankId);
              const len = (2.2 + 4.2 * s) * (0.62 + 0.48 * p);
              gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.95, (0.56 + 0.34 * s) * (0.48 + 0.52 * p)));
              if (pitR > 0) this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, k * 8.4, -18.54, 26.5, shipR, nF, shipU, 0.56, 0.56, len);
              else          this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, k * 8.4,  18.54, 26.5, shipR, shipF, nU, 0.56, 0.56, len);
            }
          }
          if (Math.abs(yawR) > 0.04) {
            const s = Math.min(1, Math.abs(yawR));
            const bankId = yawR > 0 ? 3 : 4;
            for (let k = -1; k <= 1; k++) {
              const p = pistonPulse(k + 1, bankId);
              const len = (2.2 + 4.2 * s) * (0.62 + 0.48 * p);
              gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.95, (0.56 + 0.34 * s) * (0.48 + 0.52 * p)));
              if (yawR > 0) this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld,  18.54, k * 8.4, 26.5, shipF, shipU, nR, 0.56, 0.56, len);
              else          this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, -18.54, k * 8.4, 26.5, nF, shipU, shipR, 0.56, 0.56, len);
            }
            // Lateral turning jets blasting straight out of the forward outboard wheels (LEFT turn -> RIGHT side pushes nose left; RIGHT turn -> LEFT side pushes nose right!)
            const wLen = (5.0 + 7.5 * s) * (0.88 + 0.12 * Math.sin(time * 28.0));
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.96, 0.68 + 0.28 * s));
            if (yawR > 0) {
              // Turning LEFT: starboard (+X) front wheel blasts RIGHT (+X) to push nose LEFT!
              this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld,  22.5, -1.5,   4.0, shipF, shipU, nR, 1.35, 1.35, wLen);
            } else {
              // Turning RIGHT: port (-X) front wheel blasts LEFT (-X) to push nose RIGHT!
              this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, -22.5, -1.5,   4.0, nF, shipU, shipR, 1.35, 1.35, wLen);
            }
          }
          if (Math.abs(rolR) > 0.04) {
            const s = Math.min(1, Math.abs(rolR));
            const sgn = rolR > 0 ? 1 : -1;
            const p0 = pistonPulse(0, 5), p1 = pistonPulse(1, 5), p2 = pistonPulse(2, 5), p3 = pistonPulse(1, 6);
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.94, (0.54 + 0.34 * s) * (0.48 + 0.52 * p0)));
            this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld,  sgn * 8.4,  18.54, 26.5, shipR, shipF, nU, 0.52, 0.52, (2.1 + 3.8 * s) * (0.62 + 0.48 * p0));
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.94, (0.54 + 0.34 * s) * (0.48 + 0.52 * p1)));
            this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, -sgn * 8.4, -18.54, 26.5, shipR, nF, shipU, 0.52, 0.52, (2.1 + 3.8 * s) * (0.62 + 0.48 * p1));
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.94, (0.54 + 0.34 * s) * (0.48 + 0.52 * p2)));
            this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld, -18.54,  sgn * 8.4, 26.5, nF, shipU, shipR, 0.52, 0.52, (2.1 + 3.8 * s) * (0.62 + 0.48 * p2));
            gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.94, (0.54 + 0.34 * s) * (0.48 + 0.52 * p3)));
            this._drawPlume(shipRelPos, shipR, shipU, shipF, metersToWorld,  18.54, -sgn * 8.4, 26.5, shipF, shipU, nR, 0.52, 0.52, (2.1 + 3.8 * s) * (0.62 + 0.48 * p3));
          }
        }

        // 3D. Straight-Trailing Tiny Unshaded Pure-White Spark Lines & Specks!
        if (engineVis > 0.01 && gearLevel >= 0.8) {
          gl.blendFunc(gl.ONE, gl.ONE);
          const sparkStr = Math.min(1.0, 0.28 + (gearLevel - 0.8) / 3.4) * engineVis;
          gl.useProgram(this.progSpark);
          gl.uniformMatrix4fv(this.uSpark.uVPRel, false, vpRelMat);
          gl.uniform3fv(this.uSpark.uOriginRel, shipRelPos);
          gl.uniform3fv(this.uSpark.uBasisR, shipR);
          gl.uniform3fv(this.uSpark.uBasisU, shipU);
          gl.uniform3fv(this.uSpark.uBasisF, shipF);
          gl.uniform1f(this.uSpark.uScale, metersToWorld);
          gl.uniform1f(this.uSpark.uLogC, logC);
          gl.uniform1f(this.uSpark.uLogF, logF);
          gl.uniform1f(this.uSpark.uTime, time);
          gl.uniform1f(this.uSpark.uSparkStr, sparkStr);
          gl.uniform1f(this.uSpark.uDpr, Math.min(2.0, Math.max(1.0, opts.dpr || 1.0)));
          gl.bindVertexArray(this.sparkMesh.vao);
          gl.drawArrays(gl.LINES, 0, this.sparkMesh.count);
        }

        gl.depthMask(true);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }

      gl.bindVertexArray(null);
    }

    // ---- Draw Full 1.78m Edenbridge EVA Astronaut in Spacewalk ----
    drawEvaAstronaut(opts) {
      const gl = this.gl;
      const {
        vpRelMat, logC, logF, evaRelPos, evaR, evaU, evaF,
        metersToWorld, sunDir, planetUp, atmoDay, sunLit, thrustGlow, exposure, time
      } = opts;

      gl.useProgram(this.prog);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND); // 100% opaque single-draw low-poly EVA mesh -> saves blend bandwidth!
      gl.disable(gl.CULL_FACE);

      gl.uniformMatrix4fv(this.u.uVPRel, false, vpRelMat);
      gl.uniform1f(this.u.uLogC, logC);
      gl.uniform1f(this.u.uLogF, logF);
      gl.uniform3fv(this.u.uSunDir, sunDir);
      gl.uniform3fv(this.u.uPlanetUp, planetUp);
      gl.uniform3fv(this.u.uAtmoDay, atmoDay);
      gl.uniform1f(this.u.uSunLit, sunLit);
      gl.uniform1f(this.u.uEarthDay, opts.earthDay !== undefined ? opts.earthDay : sunLit);
      gl.uniform1f(this.u.uThrustGlow, thrustGlow);
      gl.uniform1f(this.u.uEngineOff, 0.0);
      gl.uniform1f(this.u.uEngineCool, 0.0);
      gl.uniform1f(this.u.uIgniteT, 1.0);
      gl.uniform3f(this.u.uEngVis, 0.0, 0.0, 0.0);
      gl.uniform1f(this.u.uGearLevel, thrustGlow > 0.05 ? 1.0 : 0.0);
      gl.uniform3f(this.u.uGearTint, 0.28, 0.82, 1.0);
      gl.uniform1f(this.u.uRimHeat, 0.0);
      gl.uniform1f(this.u.uExposure, exposure);
      gl.uniform1f(this.u.uIsExterior, 1.0);
      gl.uniform1f(this.u.uHullTex, 0.0);
      gl.uniform1f(this.u.uReflValid, 0.0);
      gl.uniform1f(this.u.uInAtmo, 0.0);
      gl.uniform4f(this.u.uFlashPos, 0, 0, 0, 0);
      gl.uniform4f(this.u.uFlashDir, 0, 0, 1, 1);
      gl.uniform1f(this.u.uTime, time);

      // Multi-Stage Underdamped Zero-G "Wobbly Little Guy" Rig:
      // Stage 1: Torso Core leans/twists smoothly around center-of-mass (0, 0.24, 0) with momentum!
      const ls = opts.evaLimbSway || ZERO3;
      const tP = (ls.length >= 9 ? ls[0] : 0) + Math.sin(time * 0.85) * 0.032;
      const tR = (ls.length >= 9 ? ls[1] : 0) + Math.cos(time * 0.72) * 0.028;
      const tY = (ls.length >= 9 ? ls[2] : 0) + Math.sin(time * 0.60 + 1.1) * 0.022;
      const hP = (ls.length >= 9 ? ls[3] : 0) + Math.sin(time * 1.05 + 0.6) * 0.045;
      const hR = (ls.length >= 9 ? ls[4] : 0) + Math.cos(time * 0.90 + 0.4) * 0.040;
      const sFwd = ls.length >= 9 ? ls[6] : (ls[0] || 0);
      const sUp  = ls.length >= 9 ? ls[7] : (ls[1] || 0);
      const sLat = ls.length >= 9 ? ls[8] : (ls[2] || 0);

      // Build wobbled torso basis (_bodyR, _bodyU, _bodyF) = R_y(tY) * R_x(tP) * R_z(tR)
      const cTP = Math.cos(tP), sTP = Math.sin(tP);
      const cTR = Math.cos(tR), sTR = Math.sin(tR);
      const cTY = Math.cos(tY), sTY = Math.sin(tY);
      const brX = cTY * cTR + sTY * sTP * sTR, brY = cTP * sTR, brZ = -sTY * cTR + cTY * sTP * sTR;
      const buX = -cTY * sTR + sTY * sTP * cTR, buY = cTP * cTR, buZ = sTY * sTR + cTY * sTP * cTR;
      const bfX = sTY * cTP, bfY = -sTP, bfZ = cTY * cTP;
      const bR = this._bodyR, bU = this._bodyU, bF = this._bodyF, bO = this._bodyOrigin;
      bR[0] = evaR[0] * brX + evaU[0] * brY + evaF[0] * brZ;
      bR[1] = evaR[1] * brX + evaU[1] * brY + evaF[1] * brZ;
      bR[2] = evaR[2] * brX + evaU[2] * brY + evaF[2] * brZ;
      bU[0] = evaR[0] * buX + evaU[0] * buY + evaF[0] * buZ;
      bU[1] = evaR[1] * buX + evaU[1] * buY + evaF[1] * buZ;
      bU[2] = evaR[2] * buX + evaU[2] * buY + evaF[2] * buZ;
      bF[0] = evaR[0] * bfX + evaU[0] * bfY + evaF[0] * bfZ;
      bF[1] = evaR[1] * bfX + evaU[1] * bfY + evaF[1] * bfZ;
      bF[2] = evaR[2] * bfX + evaU[2] * bfY + evaF[2] * bfZ;
      // Rotate around center-of-mass (y = 0.24m) + gentle weightless bob
      const bobY = Math.sin(time * 1.15) * 0.022;
      bO[0] = evaRelPos[0] + (evaU[0] * (0.24 + bobY) - bU[0] * 0.24) * metersToWorld;
      bO[1] = evaRelPos[1] + (evaU[1] * (0.24 + bobY) - bU[1] * 0.24) * metersToWorld;
      bO[2] = evaRelPos[2] + (evaU[2] * (0.24 + bobY) - bU[2] * 0.24) * metersToWorld;
      this._drawMesh(this.evaParts.body, bO, bR, bU, bF, metersToWorld);

      // Helper to attach Head & Limbs seamlessly to the wobbled torso's sockets (ZERO detached joints!)
      const drawAttachedPart = (mesh, px, py, pz, pitchA, rollA) => {
        const cP = Math.cos(pitchA), sP = Math.sin(pitchA);
        const cR = Math.cos(rollA),  sR = Math.sin(rollA);
        const lrX = cR, lrY = sR * cP, lrZ = sR * sP;
        const luX = -sR, luY = cR * cP, luZ = cR * sP;
        const lfX = 0, lfY = -sP, lfZ = cP;
        const oR = this._tmpR, oU = this._tmpU, oF = this._tmpF, oP = this._tmpOrigin;
        oR[0] = bR[0] * lrX + bU[0] * lrY + bF[0] * lrZ;
        oR[1] = bR[1] * lrX + bU[1] * lrY + bF[1] * lrZ;
        oR[2] = bR[2] * lrX + bU[2] * lrY + bF[2] * lrZ;
        oU[0] = bR[0] * luX + bU[0] * luY + bF[0] * luZ;
        oU[1] = bR[1] * luX + bU[1] * luY + bF[1] * luZ;
        oU[2] = bR[2] * luX + bU[2] * luY + bF[2] * luZ;
        oF[0] = bR[0] * lfX + bU[0] * lfY + bF[0] * lfZ;
        oF[1] = bR[1] * lfX + bU[1] * lfY + bF[1] * lfZ;
        oF[2] = bR[2] * lfX + bU[2] * lfY + bF[2] * lfZ;
        oP[0] = bO[0] + (bR[0] * px + bU[0] * py + bF[0] * pz) * metersToWorld;
        oP[1] = bO[1] + (bR[1] * px + bU[1] * py + bF[1] * pz) * metersToWorld;
        oP[2] = bO[2] + (bR[2] * px + bU[2] * py + bF[2] * pz) * metersToWorld;
        this._drawMesh(mesh, oP, oR, oU, oF, metersToWorld);
      };

      // Stage 2: Phase-Lagged Bobbly Head riding on torso's neck collar
      drawAttachedPart(this.evaParts.head, 0.0, 0.495, 0.028, hP, hR);

      // Stage 3: Physically-signed zero-G limb inertia (pitch UP -> arms lag down + legs trail back; roll RIGHT -> legs lag right; yaw LEFT -> legs trail right!)
      const idleL = Math.sin(time * 0.92) * 0.065;
      const idleR = Math.cos(time * 0.84 + 0.9) * 0.065;
      drawAttachedPart(this.evaParts.armL, -0.136,  0.436,  0.022,  sFwd * 0.34 + sUp * 0.24 + idleL,       sLat * 0.28 - sUp * 0.20 + idleL * 0.55);
      drawAttachedPart(this.evaParts.armR,  0.136,  0.436,  0.022,  sFwd * 0.30 + sUp * 0.20 - idleR,       sLat * 0.26 + sUp * 0.20 - idleR * 0.55);
      drawAttachedPart(this.evaParts.legL, -0.080, -0.022, -0.005,  sFwd * 0.40 - sUp * 0.22 + idleR * 0.8, sLat * 0.34 - idleL * 0.45);
      drawAttachedPart(this.evaParts.legR,  0.080, -0.022, -0.005,  sFwd * 0.36 - sUp * 0.18 - idleL * 0.8, sLat * 0.34 + idleR * 0.45);

      // 3D Weightless Microgravity Umbilical Tether — sleek black glossy fishing-line cable (omitted in mirror reflection pass!)
      if (!opts.skipTether) {
        const bx = bO[0] + (bU[0] * 0.12 - bF[0] * 0.14) * metersToWorld;
        const by = bO[1] + (bU[1] * 0.12 - bF[1] * 0.14) * metersToWorld;
        const bz = bO[2] + (bU[2] * 0.12 - bF[2] * 0.14) * metersToWorld;
        // Trail smoothly down-left & behind the camera well past the viewport edge with generous zero-G slack
        const sR = opts.shipR || evaR;
        const sU = opts.shipU || evaU;
        const dx = (-evaR[0] * 11.5 - evaU[0] * 7.8 - evaF[0] * 6.5) * metersToWorld;
        const dy = (-evaR[1] * 11.5 - evaU[1] * 7.8 - evaF[1] * 6.5) * metersToWorld;
        const dz = (-evaR[2] * 11.5 - evaU[2] * 7.8 - evaF[2] * 6.5) * metersToWorld;
        const slackM = 3.2;
        const chLen = Math.hypot(dx, dy, dz) || 1e-12;
        const cx = dx / chLen, cy = dy / chLen, cz = dz / chLen;
        let refX = sU[0], refY = sU[1], refZ = sU[2];
        if (Math.abs(cx * refX + cy * refY + cz * refZ) > 0.92) { refX = sR[0]; refY = sR[1]; refZ = sR[2]; }
        let n1x = cy * refZ - cz * refY, n1y = cz * refX - cx * refZ, n1z = cx * refY - cy * refX;
        const n1l = Math.hypot(n1x, n1y, n1z) || 1;
        n1x /= n1l; n1y /= n1l; n1z /= n1l;
        const n2x = cy * n1z - cz * n1y, n2y = cz * n1x - cx * n1z, n2z = cx * n1y - cy * n1x;
        const buf = this._tetherPts;
        for (let i = 0; i <= 32; i++) {
          const t = i / 32;
          // Loose floating slack wave starting right at the harness and drifting offscreen
          const env = Math.sin(t * Math.PI * 0.88);
          const w1 = (0.58 * Math.sin(t * Math.PI * 2.1 + time * 0.34) + 0.28 * Math.cos(t * Math.PI * 3.1 - time * 0.20)) * env * slackM * metersToWorld;
          const w2 = (0.52 * Math.cos(t * Math.PI * 2.0 - time * 0.26) + 0.24 * Math.sin(t * Math.PI * 3.0 + time * 0.17)) * env * slackM * metersToWorld;
          const o = i * 13;
          buf[o + 0] = bx + dx * t + n1x * w1 + n2x * w2;
          buf[o + 1] = by + dy * t + n1y * w1 + n2y * w2;
          buf[o + 2] = bz + dz * t + n1z * w1 + n2z * w2;
          // Gently twisted cylindrical normal along the line so occasional curved segments catch tiny crisp glints of light like black fishing line!
          const twistA = t * 14.0 + time * 0.45;
          const cTw = Math.cos(twistA), sTw = Math.sin(twistA);
          buf[o + 3] = n1x * cTw + n2x * sTw;
          buf[o + 4] = n1y * cTw + n2y * sTw;
          buf[o + 5] = n1z * cTw + n2z * sTw;
          buf[o + 6] = 0.012;
          buf[o + 7] = 0.014;
          buf[o + 8] = 0.018;
          buf[o + 9] = 0.74; buf[o + 10] = 0.11; buf[o + 11] = 0.0; buf[o + 12] = 1.0;
        }
        gl.uniform3f(this.u.uOriginRel, 0, 0, 0);
        gl.uniform3f(this.u.uBasisR, 1, 0, 0);
        gl.uniform3f(this.u.uBasisU, 0, 1, 0);
        gl.uniform3f(this.u.uBasisF, 0, 0, 1);
        gl.uniform1f(this.u.uScale, 1.0);
        gl.bindVertexArray(this.tetherVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.tetherVbo);
        if (!this._tetherVboInit) {
          gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
          this._tetherVboInit = true;
        } else {
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);
        }
        gl.drawArrays(gl.LINE_STRIP, 0, 33);
      }

      // 3 Steady Main Aft Forward Rockets + 8 Touchy Flickering Radial Stabilizer Jets (64-tri evaPlumeMesh -> 4.5x faster!)
      const tLoc = opts.evaThrustLocal || ZERO3;
      const rLoc = opts.evaRotLocal || ZERO3;
      const hasMainFwd = tLoc[2] > 0.04;
      const hasRcsBurst = Math.abs(tLoc[0]) > 0.04 || Math.abs(tLoc[1]) > 0.04 || tLoc[2] < -0.04
                       || Math.abs(rLoc[0]) > 0.05 || Math.abs(rLoc[1]) > 0.05 || Math.abs(rLoc[2]) > 0.05;
      if (hasMainFwd || hasRcsBurst) {
        gl.useProgram(this.progPlume);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.CULL_FACE);
        gl.uniformMatrix4fv(this.uPlume.uVPRel, false, vpRelMat);
        gl.uniform1f(this.uPlume.uScale, metersToWorld);
        gl.uniform1f(this.uPlume.uLogC, logC);
        gl.uniform1f(this.uPlume.uLogF, logF);
        gl.uniform1f(this.uPlume.uTime, time);
        gl.uniform1f(this.uPlume.uG5Bar, 0.0);
        gl.uniform1f(this.uPlume.uIsPill, 0.0);
        gl.uniform1f(this.uPlume.uExposure, exposure);
        gl.bindVertexArray(this.evaPlumeMesh.vao);

        // A) 3 Main Forward Rockets on back center of pack: STEADY, non-flickering aft thrust (tracks wobbled torso!)
        if (hasMainFwd) {
          const sM = Math.min(1.0, tLoc[2]);
          gl.uniform1f(this.uPlume.uInstab, 0.06);
          gl.uniform3f(this.uPlume.uGearTint, 0.42, 0.86, 1.0);
          gl.uniform1f(this.uPlume.uPlumeAlpha, 0.84 + 0.12 * sM);
          const mLen = 0.095 + 0.115 * sM;
          for (let m = 0; m < 3; m++) {
            const mj = EVA_MAIN_JETS[m];
            this._drawPlume(bO, bR, bU, bF, metersToWorld, mj[0], mj[1], mj[2], bR, bU, bF, 0.015, 0.015, mLen, this.evaPlumeMesh.count);
          }
        }

        // B) 8 Radial Stabilizer Jets: subtle 3x calmer solenoid pulse + corrected left/right yaw sign!
        if (hasRcsBurst) {
          gl.uniform1f(this.uPlume.uInstab, 0.14);
          gl.uniform3fv(this.uPlume.uGearTint, RCS_TINT);
          const epoch = Math.floor(time * 0.85);
          const jF = this._tmpF, jR = this._tmpR, jU = this._tmpU;
          for (let k = 0; k < 8; k++) {
            const j = EVA_SHELL_JETS[k];
            const ca = j[6], sa = j[7];
            let fire = 0;
            let reverseBrake = false;
            if (tLoc[2] < -0.04 && Math.abs(ca) > 0.45) { fire += -tLoc[2] * 0.90; reverseBrake = true; } // Reverse -> forward-firing braking ports!
            if (tLoc[0] * ca < -0.04) fire += Math.abs(tLoc[0] * ca) * 0.95; // Strafe Right (+tLoc[0]) -> left-side jets (-ca)
            if (tLoc[1] * sa < -0.04) fire += Math.abs(tLoc[1] * sa) * 0.95; // Ascend (+tLoc[1]) -> bottom jets (-sa)
            if (rLoc[0] * ca > 0.05)  fire += Math.abs(rLoc[0] * ca) * 0.95; // Yaw Left (+rLoc[0]) -> right-side (+ca) aft jets swing nose left!
            if (rLoc[1] * sa < -0.05) fire += Math.abs(rLoc[1] * sa) * 0.95; // Pitch Up (+rLoc[1]) -> bottom aft jets
            if (Math.abs(rLoc[2]) > 0.05 && (rLoc[2] * ca * sa < -0.05)) fire += Math.abs(rLoc[2]) * 0.90; // Roll couple
            if (fire > 0.08) {
              const s = Math.min(1.0, fire);
              const slot = (k * 3 + epoch * 5) % 8;
              const freq = 10.0 + ((epoch + k) % 3) * 2.0;
              const rawP = 0.5 + 0.5 * Math.sin(time * freq + slot * 0.7854 + epoch * 1.13);
              const pulse = 0.65 + 0.35 * rawP;
              let lx = j[3], ly = j[4], lz = j[5];
              if (reverseBrake) {
                const bl = Math.hypot(ca * 0.55, sa * 0.24, 0.80) || 1;
                lx = (ca * 0.55) / bl; ly = (sa * 0.24) / bl; lz = 0.80 / bl;
              } else if (Math.abs(rLoc[2]) > 0.08) {
                const rxB = lx - rLoc[2] * sa * 0.45, ryB = ly + rLoc[2] * ca * 0.45, rzB = lz;
                const rlB = Math.hypot(rxB, ryB, rzB) || 1;
                lx = rxB / rlB; ly = ryB / rlB; lz = rzB / rlB;
              }
              const ex = -(bR[0] * lx + bU[0] * ly + bF[0] * lz);
              const ey = -(bR[1] * lx + bU[1] * ly + bF[1] * lz);
              const ez = -(bR[2] * lx + bU[2] * ly + bF[2] * lz);
              jF[0] = ex; jF[1] = ey; jF[2] = ez;
              let rx = bU[1] * ez - bU[2] * ey, ry = bU[2] * ex - bU[0] * ez, rz = bU[0] * ey - bU[1] * ex;
              let rl = Math.hypot(rx, ry, rz);
              if (rl < 1e-4) { rx = bR[0]; ry = bR[1]; rz = bR[2]; rl = 1; }
              jR[0] = rx / rl; jR[1] = ry / rl; jR[2] = rz / rl;
              jU[0] = ey * jR[2] - ez * jR[1]; jU[1] = ez * jR[0] - ex * jR[2]; jU[2] = ex * jR[1] - ey * jR[0];
              const pLen = (0.045 + 0.085 * s) * (0.76 + 0.24 * pulse);
              gl.uniform1f(this.uPlume.uPlumeAlpha, Math.min(0.94, (0.54 + 0.36 * s) * (0.74 + 0.26 * pulse)));
              this._drawPlume(bO, bR, bU, bF, metersToWorld, j[0], j[1], j[2], jR, jU, jF, 0.0085, 0.0085, pLen, this.evaPlumeMesh.count);
            }
          }
        }

        gl.depthMask(true);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }

      gl.bindVertexArray(null);
    }

    // ---- Render Live Cockpit & Bridge MFD Displays (Strict 120ms Throttle + Instant Discrete Flip + Zero Per-Frame Mipmap Stall!) ----
    _updateMfdAtlas(data, time) {
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : (time * 1000);
      const d = data || {};
      const discrete = `${d.bodyName}|${d.unitSystem}|${d.gear || 0}|${d.gearStep || 0}|${d.impacts}|${d.strikeDiamStr}|${d.strikeSpdStr}|${d.strikeMatName}|${d.strikeAngleDeg}|${d.strikeArmed ? 1 : 0}`;
      const sig = `${discrete}|${Math.round(d.spdMph || 0)}|${Math.round((d.mainEngGate || 0) * 10)}|${d.crustPct}|${d.oceanPct}|${d.atmoPct}|${d.corePct}`;
      const discreteChanged = discrete !== this._mfdLastDiscrete;
      if (!discreteChanged) {
        if (sig === this._mfdLastSig) return;
        if ((nowMs - (this._mfdLastMs || 0)) < 120) return;
      }
      this._mfdLastMs = nowMs;
      this._mfdLastSig = sig;
      this._mfdLastDiscrete = discrete;
      const ctx = this._mfdCtx;
      const gl = this.gl;
      if (!ctx) return;

      const scM = this._mfdScale || 2;
      ctx.save();
      ctx.setTransform(scM, 0, 0, scM, 0, 0);
      ctx.fillStyle = '#030812';
      ctx.fillRect(0, 0, 1024, 128);
      ctx.font = 'bold 11px monospace';
      ctx.textBaseline = 'top';

      const impN = (data && data.impacts) || 0;
      const projN = (data && data.projectiles) || 0;
      const bName = ((data && data.bodyName) || 'EARTH').toUpperCase().slice(0, 10);

      // --- INNER-LEFT FLAT GLASS HOLO-TABLE (0..256): SOLAR SYSTEM MAP / WARP NAV ---
      const padSys = 'rgba(72,205,255,';
      ctx.fillStyle = '#040c16';
      ctx.fillRect(4, 4, 248, 120);
      ctx.strokeStyle = padSys + '0.28)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(4, 4, 248, 120);
      ctx.strokeStyle = padSys + '0.10)';
      ctx.lineWidth = 1;
      for (let gx = 32; gx < 252; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 6); ctx.lineTo(gx, 122); ctx.stroke(); }
      for (let gy = 32; gy < 122; gy += 32) { ctx.beginPath(); ctx.moveTo(6, gy); ctx.lineTo(250, gy); ctx.stroke(); }
      const hx = 128, hy = 64;
      for (const rr of [16, 34, 52]) {
        ctx.strokeStyle = padSys + (rr === 16 ? '0.58)' : '0.24)');
        ctx.beginPath(); ctx.ellipse(hx, hy, rr * 1.45, rr * 0.92, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = padSys + '0.24)';
      ctx.beginPath(); ctx.ellipse(hx, hy, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#64dcff';
      ctx.fillText('SYSTEM · TAP GLOBE VIEW', 12, 10);
      ctx.fillStyle = 'rgba(165,220,255,0.82)';
      ctx.fillText(`LOC · ${bName}`, 12, 108);

      // --- INNER-RIGHT VERTICAL HOLOGRAM (256..512, y=4..90): PURE FLOATING BIG SPEED + UNITS + ENGINE OPENINGS (ZERO GLASS PANEL!) ---
      ctx.fillStyle = '#000000';
      ctx.fillRect(256, 0, 256, 94);

      const gearIdx = Math.max(0, Math.min(5, Math.round((data && data.gear) || 0)));
      const spdMph = (data && data.spdMph) || 0;
      const gearCols = ['#94a3b8', '#22d3ee', '#3b82f6', '#a855f7', '#ec4899', '#22c55e'];
      const actCol = gearCols[gearIdx] || '#22d3ee';

      // 1) BIGGER SPEED NUMBER on the left half with small units right next to it (respects unitSystem km/h vs mph + c!)
      const isKmU = (data && data.unitSystem === 'km');
      const spdVal = isKmU ? (spdMph * 1.60934) : spdMph;
      const baseUnit = isKmU ? 'km/h' : 'mph';
      let spdBig = '0', spdUnit = baseUnit;
      if (spdMph >= 6706166) {
        spdBig = (spdMph / 670616629).toFixed(2);
        spdUnit = 'c';
      } else if (spdVal >= 1000000) {
        spdBig = `${(spdVal / 1000000).toFixed(1)}M`;
        spdUnit = baseUnit;
      } else if (spdVal >= 10000) {
        spdBig = `${Math.round(spdVal / 1000)}K`;
        spdUnit = baseUnit;
      } else if (spdVal >= 1000) {
        spdBig = `${(spdVal / 1000).toFixed(1)}K`;
        spdUnit = baseUnit;
      } else {
        spdBig = `${Math.round(spdVal)}`;
        spdUnit = baseUnit;
      }
      ctx.save();
      ctx.textBaseline = 'alphabetic';
      ctx.font = spdBig.length >= 5 ? 'bold 34px monospace' : (spdBig.length >= 4 ? 'bold 40px monospace' : 'bold 46px monospace');
      ctx.fillStyle = '#f4fbff';
      const spdX = 262, spdY = 66;
      ctx.fillText(spdBig, spdX, spdY);
      const spdW = ctx.measureText(spdBig).width;
      ctx.font = 'bold 12px monospace';
      ctx.fillStyle = 'rgba(180,224,250,0.88)';
      ctx.fillText(spdUnit, spdX + spdW + 4, spdY);
      ctx.restore();

      // 2) LIVE GRAPHIC OF THE REAR ENGINE OPENINGS on the right half (no dark background box — pure floating nozzle rings!)
      const ex0 = 456, ey0 = 49;
      ctx.save();
      ctx.strokeStyle = 'rgba(110,195,245,0.26)';
      ctx.lineWidth = 1.0;
      ctx.strokeRect(ex0 - 40, ey0 - 27, 80, 54);

      const effG = (data && data.effGearLvl !== undefined) ? data.effGearLvl : (spdMph < 5 ? 0 : gearIdx);
      const mainGate = (data && data.mainEngGate !== undefined) ? data.mainEngGate : 1.0;
      const smallOpen = effG > 0.05 ? Math.min(1.0, 0.22 + 0.78 * Math.min(1, effG / 4.0)) : 0.0;
      const outerOpen = effG > 0.35 ? Math.min(1.0, 0.20 + 0.80 * Math.min(1, (effG - 0.25) / 3.8)) : 0.0;
      const drawNozzle = (nx, ny, openFrac) => {
        // Dark outer bore
        ctx.fillStyle = '#040912';
        ctx.strokeStyle = openFrac > 0.01 ? actCol : 'rgba(110,150,185,0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(nx, ny, 7.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (openFrac > 0.01) {
          // Dilating gear-tinted outer iris + white-hot core
          ctx.fillStyle = actCol;
          ctx.beginPath(); ctx.arc(nx, ny, 1.8 + 4.4 * openFrac, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(nx, ny, 1.0 + 2.6 * openFrac, 0, Math.PI * 2); ctx.fill();
        }
      };
      for (const ox of [-24, 0, 24]) {
        const isCtr = ox === 0;
        const nOpen = isCtr ? smallOpen : outerOpen;
        drawNozzle(ex0 + ox, ey0 - 16, nOpen);
        drawNozzle(ex0 + ox, ey0 + 16, nOpen);
      }
      // Center pill engine mouth (respects mainEngGate / exoatmosphere: thin ovoid slit at G4 -> full lit pill mouth at G5!)
      const pillOpen = (mainGate > 0.1 && effG >= 3.1) ? Math.min(1.0, (effG >= 4.1 ? 0.55 + 0.45 * Math.min(1, effG - 4.0) : 0.32 * Math.min(1, effG - 3.0)) * mainGate) : 0.0;
      ctx.fillStyle = '#040912';
      ctx.strokeStyle = pillOpen > 0.01 ? actCol : 'rgba(110,150,185,0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(ex0 - 26, ey0 - 5.5, 52, 11, 5.5);
      ctx.fill(); ctx.stroke();
      if (pillOpen > 0.01) {
        const rxP = 14 + 10 * pillOpen;
        const ryP = 1.6 + 3.2 * pillOpen;
        ctx.fillStyle = actCol;
        ctx.beginPath(); ctx.ellipse(ex0, ey0, rxP, ryP, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.ellipse(ex0, ey0, rxP * 0.72, ryP * 0.65, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // 3) SEPARATE PHYSICAL LOWER DOME-LIGHT GEAR BEAD BAR (G1 small; G2-G5 identical circular physical glass dome lights!)
      ctx.fillStyle = '#060c14';
      ctx.fillRect(260, 96, 248, 28);
      ctx.strokeStyle = 'rgba(80,140,180,0.28)';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(260, 96, 248, 28);
      ctx.save();
      ctx.font = 'bold 12px monospace';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = gearIdx > 0 ? '#ffffff' : 'rgba(165,205,235,0.78)';
      ctx.fillText(gearIdx > 0 ? `G${gearIdx}` : 'N', 274, 110);
      const beadXs = [314, 348, 384, 420, 456];
      const beadRs = [4.6, 6.8, 6.8, 6.8, 6.8];
      for (let g = 1; g <= 5; g++) {
        const bx = beadXs[g - 1];
        const by = 110;
        const rOut = beadRs[g - 1];
        const isLit = g <= gearIdx;
        const isCur = g === gearIdx;
        // Dark metallic recessed bezel collar
        ctx.fillStyle = '#090e16';
        ctx.strokeStyle = isLit ? gearCols[g] : 'rgba(130,165,195,0.38)';
        ctx.lineWidth = isCur ? 1.8 : 1.1;
        ctx.beginPath(); ctx.arc(bx, by, rOut + 1.0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Physical convex glass dome body
        const domeG = ctx.createRadialGradient(bx - rOut * 0.28, by - rOut * 0.30, rOut * 0.12, bx, by, rOut);
        if (isLit) {
          domeG.addColorStop(0.0, '#ffffff');
          domeG.addColorStop(0.45, gearCols[g]);
          domeG.addColorStop(1.0, '#091420');
        } else {
          domeG.addColorStop(0.0, 'rgba(95,125,155,0.32)');
          domeG.addColorStop(0.65, '#0c1420');
          domeG.addColorStop(1.0, '#050910');
        }
        ctx.fillStyle = domeG;
        ctx.beginPath(); ctx.arc(bx, by, rOut, 0, Math.PI * 2); ctx.fill();
        // Crisp glass dome specular pinpoint glint on top-left crown
        ctx.fillStyle = isLit ? 'rgba(255,255,255,0.92)' : 'rgba(210,235,255,0.34)';
        ctx.beginPath(); ctx.arc(bx - rOut * 0.30, by - rOut * 0.32, Math.max(1.0, rOut * 0.22), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // --- OUTER-LEFT DISPLAY (512..768): REAL LIVE STRIKE OPTIONS (Tappable -> Opens Holographic Strike Menu!) ---
      const tgtHot = (projN > 0 || impN > 0 || !!(data && data.strikeArmed));
      const tgtRgb = tgtHot ? '#ff7654' : '#38bdf8';
      ctx.fillStyle = '#040a14';
      ctx.fillRect(516, 4, 248, 120);
      ctx.strokeStyle = tgtHot ? 'rgba(255,118,84,0.38)' : 'rgba(72,195,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(516, 4, 248, 120);
      ctx.fillStyle = tgtRgb;
      ctx.fillText('STRIKE · TAP MENU', 524, 10);

      const sDiam = (data && data.strikeDiamStr) || '7.5 mi';
      const sSpd  = (data && data.strikeSpdStr)  || '12.4 mi/s';
      const sMat  = ((data && data.strikeMatName) || 'ROCK').toUpperCase().slice(0, 9);
      const sAng  = (data && data.strikeAngleDeg !== undefined) ? `${Math.round(data.strikeAngleDeg)}°` : '55°';

      const optRows = [
        ['SIZE',  sDiam, 524, 30],
        ['SPEED', sSpd,  642, 30],
        ['MAT',   sMat,  524, 58],
        ['ANGLE', sAng,  642, 58]
      ];
      for (const [kLbl, vLbl, ox, oy] of optRows) {
        ctx.fillStyle = 'rgba(22,42,66,0.65)';
        ctx.fillRect(ox, oy, 110, 22);
        ctx.strokeStyle = 'rgba(72,195,255,0.24)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox, oy, 110, 22);
        ctx.fillStyle = 'rgba(140,200,240,0.72)';
        ctx.fillText(kLbl, ox + 5, oy + 5);
        ctx.fillStyle = '#eaf6ff';
        ctx.fillText(vLbl, ox + 46, oy + 5);
      }
      // Bottom action bar inside Strike screen
      ctx.fillStyle = tgtHot ? 'rgba(255,100,66,0.26)' : 'rgba(56,189,248,0.18)';
      ctx.fillRect(524, 90, 232, 24);
      ctx.strokeStyle = tgtHot ? 'rgba(255,118,84,0.68)' : 'rgba(72,205,255,0.52)';
      ctx.strokeRect(524, 90, 232, 24);
      ctx.fillStyle = tgtHot ? '#ffd2c2' : '#9be8ff';
      const stTxt = projN > 0 ? `INBOUND: ${projN}  ·  TAP MENU`
        : ((data && data.strikeArmed) ? 'TARGET LOCKED  ·  TAP MENU' : 'OPEN STRIKE HOLOGRAM');
      ctx.fillText(stTxt, 544, 97);

      // --- OUTER-RIGHT FLAT GLASS HOLO-TABLE (768..1024): GLOBE + LIVE TELEMETRY + IMPACT PINS (Tap -> Telemetry Drawer!) ---
      const padG = (impN > 0 || projN > 0) ? 'rgba(255,115,82,' : 'rgba(72,225,185,';
      ctx.fillStyle = (impN > 0 || projN > 0) ? '#09060c' : '#040e12';
      ctx.fillRect(772, 4, 248, 120);
      ctx.strokeStyle = padG + '0.32)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(772, 4, 248, 120);
      // Left half: Holo-globe ring base + live impact pin markers
      const gx0 = 834, gy0 = 64;
      for (const rr of [14, 28, 42]) {
        ctx.strokeStyle = padG + (rr === 14 ? '0.55)' : '0.22)');
        ctx.beginPath(); ctx.ellipse(gx0, gy0, rr * 1.15, rr * 0.80, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = padG + '0.22)';
      ctx.beginPath(); ctx.ellipse(gx0, gy0, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
      if (impN > 0) {
        const pinCnt = Math.min(6, impN);
        for (let pi = 0; pi < pinCnt; pi++) {
          const pa = pi * 1.35 + 0.4;
          const pr = 10 + (pi % 3) * 9;
          ctx.fillStyle = '#ff6b4a';
          ctx.beginPath(); ctx.arc(gx0 + Math.cos(pa) * pr, gy0 + Math.sin(pa) * pr * 0.72, 2.4, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.fillStyle = (impN > 0 || projN > 0) ? '#ff8466' : '#52e8c0';
      ctx.fillText(`TELEMETRY · ${bName}`, 780, 10);
      // Right half: Live planetary telemetry bars (CRUST, OCEAN, ATMO, CORE)
      const tCrust = (data && data.crustPct !== undefined) ? data.crustPct : 100;
      const tOcean = (data && data.oceanPct !== undefined) ? data.oceanPct : 100;
      const tAtmo  = (data && data.atmoPct  !== undefined) ? data.atmoPct  : 100;
      const tCore  = (data && data.corePct  !== undefined) ? data.corePct  : 100;
      const tRows = [
        ['CRST', tCrust, '#f59e0b'],
        ['OCN ', tOcean, '#38bdf8'],
        ['ATMO', tAtmo,  '#60a5fa'],
        ['CORE', tCore,  '#fb7185']
      ];
      for (let ti = 0; ti < tRows.length; ti++) {
        const [tl, tv, tc] = tRows[ti];
        const ty = 28 + ti * 19;
        ctx.fillStyle = 'rgba(180,225,245,0.78)';
        ctx.fillText(tl, 892, ty);
        ctx.fillStyle = 'rgba(28,50,70,0.60)';
        ctx.fillRect(928, ty + 2, 54, 7);
        ctx.fillStyle = tc;
        ctx.fillRect(928, ty + 2, Math.max(2, Math.round(54 * Math.max(0, Math.min(1, tv / 100)))), 7);
        ctx.fillStyle = '#dff6ff';
        ctx.fillText(`${Math.round(tv)}%`, 986, ty);
      }
      ctx.fillStyle = (impN > 0 || projN > 0) ? 'rgba(255,175,145,0.88)' : 'rgba(155,245,220,0.84)';
      ctx.fillText(impN > 0 ? `PINS: ${impN} · TAP INFO` : 'NOMINAL · TAP INFO', 780, 108);

      ctx.restore();
      gl.bindTexture(gl.TEXTURE_2D, this._mfdTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this._mfdCanvas);
    }

    // ---- Screen-Space Hit-Test for Tappable Cockpit Panels & Holograms (View 1) ----
    pickCockpitPanel(ndcX, ndcY) {
      const m = this._vpCockpit;
      const o = this._lastCockpitOrigin, bR = this._lastCockpitR, bU = this._lastCockpitU, bF = this._lastCockpitF;
      if (!m || !o || !bR || !bU || !bF) return null;
      const panels = [
        { key: 'system', px: -0.64, py: 0.22, pz: 0.44, rx: 0.38, ry: 0.26 },
        { key: 'ship',   px:  0.64, py: 0.21, pz: 0.44, rx: 0.36, ry: 0.22 },
        { key: 'strike', px: -1.42, py: 0.19, pz: 0.25, rx: 0.42, ry: 0.22 },
        { key: 'globe',  px:  1.42, py: 0.22, pz: 0.25, rx: 0.40, ry: 0.26 }
      ];
      const proj = (lx, ly, lz) => {
        const wx = o[0] + bR[0] * lx + bU[0] * ly + bF[0] * lz;
        const wy = o[1] + bR[1] * lx + bU[1] * ly + bF[1] * lz;
        const wz = o[2] + bR[2] * lx + bU[2] * ly + bF[2] * lz;
        const cx = m[0] * wx + m[4] * wy + m[8]  * wz + m[12];
        const cy = m[1] * wx + m[5] * wy + m[9]  * wz + m[13];
        const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
        return cw > 0.05 ? [cx / cw, cy / cw] : null;
      };
      for (const p of panels) {
        const c = proj(p.px, p.py, p.pz);
        const r = proj(p.px + p.rx, p.py, p.pz);
        const u = proj(p.px, p.py + p.ry, p.pz);
        if (!c || !r || !u) continue;
        const halfW = Math.max(0.11, Math.abs(r[0] - c[0]) * 1.15);
        const halfH = Math.max(0.10, Math.abs(u[1] - c[1]) * 1.25);
        if (Math.abs(ndcX - c[0]) <= halfW && Math.abs(ndcY - c[1]) <= halfH) {
          return p.key;
        }
      }
      return null;
    }

    // ---- Draw View 1: Cockpit Interior Overlay (Behind-the-Seat Pilot + Seat + Live MFDs!) ----
    drawCockpitInterior(opts) {
      const gl = this.gl;
      const {
        aspect, fovRad, sunDirLocal, planetUpLocal, atmoDay, sunLit,
        exposure, time, swayX, swayY, swayRoll, swayPitch, isMobile
      } = opts;

      // Build clean near-camera perspective matrix (near = 0.05m, far = 12.0m, looking along +Z!)
      // Camera sits at (0, 0.72, -0.92) looking forward along +Z (right behind pilot's black orbular helmet!)
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const near = 0.05, far = 12.0;
      const nf = 1.0 / (near - far);
      const m = this._vpCockpit;
      m.fill(0);
      // Right-handed view looking along +Z: X_ndc = -x*f/aspect, Y_ndc = y*f, Z_ndc maps +Z forward
      // Actually use standard +X right, +Y up, +Z forward -> clip.x = +x*f/aspect, clip.y = +y*f, clip.w = +z
      m[0]  = f / Math.max(0.35, aspect);
      m[5]  = f;
      m[10] = (far + near) / (far - near);
      m[11] = 1.0;
      m[14] = (2.0 * far * near) * nf;

      // Clear depth ONLY so the cockpit interior draws cleanly in front of the live 3D planet/sky without clipping!
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.clearDepth(1.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);

      const uC = this.uCockpit;
      gl.useProgram(this.progCockpit);
      gl.uniformMatrix4fv(uC.uVPRel, false, m);
      gl.uniform1f(uC.uLogC, 0.0);
      gl.uniform1f(uC.uLogF, 0.0); // Standard linear depth (Early-Z active!)
      gl.uniform3fv(uC.uSunDir, sunDirLocal);
      gl.uniform3fv(uC.uPlanetUp, planetUpLocal);
      gl.uniform3fv(uC.uAtmoDay, atmoDay);
      gl.uniform1f(uC.uSunLit, sunLit);
      gl.uniform1f(uC.uEarthDay, sunLit);
      gl.uniform1f(uC.uThrustGlow, 0.4);
      gl.uniform1f(uC.uEngineOff, 0.0);
      gl.uniform1f(uC.uEngineCool, 0.0);
      gl.uniform1f(uC.uIgniteT, 1.0);
      gl.uniform3f(uC.uEngVis, 0.0, 0.0, 0.0);
      gl.uniform1f(uC.uGearLevel, 0.0);
      gl.uniform3f(uC.uGearTint, 0.22, 0.78, 1.0);
      gl.uniform1f(uC.uRimHeat, 0.0);
      gl.uniform1f(uC.uExposure, exposure);
      gl.uniform1f(uC.uIsExterior, 0.0);
      gl.uniform1f(uC.uInAtmo, 0.0);
      gl.uniform4f(uC.uFlashPos, 0, 0, 0, 0);
      gl.uniform4f(uC.uFlashDir, 0, 0, 1, 1);
      gl.uniform1f(uC.uTime, time);

      // Camera offset in cockpit meters: adaptive on narrow/portrait screens so inner consoles & holograms stay framed!
      const isPortrait = aspect < 0.85;
      const camY = isPortrait ? 1.06 : (isMobile ? 0.96 : 1.14);
      const camZ = isPortrait ? -2.95 : (isMobile ? -2.15 : -2.55);

      // 1. Tier 1: Observation Bridge / Cockpit Shell (banks INTO turns: left turn tilts room LEFT, while pilot keeps outward momentum!)
      const shX = (swayX || 0) * 0.056;
      const shY = (swayY || 0) * 0.044;
      const shZ = (opts.swayZ || 0) * 0.038;
      const shR = -(swayRoll || 0) * 0.34, shP = (swayPitch || 0) * 0.24;
      const cSR = Math.cos(shR), sSR = Math.sin(shR), cSP = Math.cos(shP), sSP = Math.sin(shP);
      this._tmpOrigin[0] = shX;
      this._tmpOrigin[1] = -camY + shY;
      this._tmpOrigin[2] = -camZ + shZ;
      this._tmpR[0] = cSR;        this._tmpR[1] = sSR;        this._tmpR[2] = 0;
      this._tmpU[0] = -sSR * cSP; this._tmpU[1] = cSR * cSP;  this._tmpU[2] = sSP;
      this._tmpF[0] = sSR * sSP;  this._tmpF[1] = -cSR * sSP; this._tmpF[2] = cSP;
      // Cache cockpit basis for interactive panel tap hit-testing (pickCockpitPanel)
      if (!this._lastCockpitOrigin) {
        this._lastCockpitOrigin = new Float32Array(3);
        this._lastCockpitR = new Float32Array(3);
        this._lastCockpitU = new Float32Array(3);
        this._lastCockpitF = new Float32Array(3);
      }
      this._lastCockpitOrigin.set(this._tmpOrigin);
      this._lastCockpitR.set(this._tmpR);
      this._lastCockpitU.set(this._tmpU);
      this._lastCockpitF.set(this._tmpF);
      // 0.9. 3D Ship Windshield Glass Pane drawn strictly BEFORE the cockpit interior (scratches sit on the ship's glass, NEVER over pilot/consoles/brow!)
      if (this.cockpitGlassMesh && !(opts.thermal)) {
        gl.depthMask(false);
        this._drawMesh(this.cockpitGlassMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, 1.0, uC);
        gl.depthMask(true);
      }
      this._drawMesh(this.cockpitMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, 1.0, uC);

      // 1B. Live Diegetic MFD Screens + Flat Glass Holo-Table Surface (1 draw call!)
      this._updateMfdAtlas(opts.mfdData, time);
      gl.useProgram(this.progMfd);
      gl.uniformMatrix4fv(this.uMfd.uVPRel, false, m);
      gl.uniform3fv(this.uMfd.uOriginRel, this._tmpOrigin);
      gl.uniform3fv(this.uMfd.uBasisR, this._tmpR);
      gl.uniform3fv(this.uMfd.uBasisU, this._tmpU);
      gl.uniform3fv(this.uMfd.uBasisF, this._tmpF);
      gl.uniform1f(this.uMfd.uScale, 1.0);
      gl.uniform1f(this.uMfd.uLogC, 0.0);
      gl.uniform1f(this.uMfd.uLogF, 0.0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._mfdTex);
      gl.uniform1i(this.uMfd.uMfdTex, 0);
      gl.uniform1f(this.uMfd.uHoloMode, 0.0);
      gl.bindVertexArray(this.mfdMesh.vao);
      gl.drawElements(gl.TRIANGLES, this.mfdMesh.count, gl.UNSIGNED_SHORT, 0);
      // 1B-2. Floating Vertical Hologram Pane for Speed + Units + Engine Openings (rises vertically above Inner-Right Console!)
      if (this.speedoHoloMesh) {
        gl.depthMask(false);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(this.uMfd.uHoloMode, 1.0);
        gl.bindVertexArray(this.speedoHoloMesh.vao);
        gl.drawElements(gl.TRIANGLES, this.speedoHoloMesh.count, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
      }

      // 1C. Live Volumetric 3D Tabletop Holograms (Solar System, Planet Globe with real-impact pin, Material-Synced Projectile!)
      const mdC = opts.mfdData || {};
      const bColC = mdC.bodyColor || [0.35, 0.95, 0.86];
      const dmgC = Math.max(0, Math.min(1, 1.0 - ((mdC.crustPct !== undefined ? mdC.crustPct : 100) / 100)));
      const matC = mdC.strikeMatKey || 'rock';
      const pTintC = matC === 'ice' ? [0.52, 1.15, 1.45] : (matC === 'iron' ? [1.15, 0.98, 0.78] : (matC === 'tungsten' ? [0.95, 1.12, 1.35] : (matC === 'exotic' ? [1.35, 0.45, 1.45] : [1.05, 0.88, 0.72])));
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.progHolo);
      gl.uniformMatrix4fv(this.uHolo.uVPRel, false, m);
      gl.uniform3fv(this.uHolo.uOriginRel, this._tmpOrigin);
      gl.uniform3fv(this.uHolo.uBasisR, this._tmpR);
      gl.uniform3fv(this.uHolo.uBasisU, this._tmpU);
      gl.uniform3fv(this.uHolo.uBasisF, this._tmpF);
      gl.uniform1f(this.uHolo.uScale, 1.0);
      gl.uniform1f(this.uHolo.uHoloScale, 1.0);
      gl.uniform1f(this.uHolo.uLogC, 0.0);
      gl.uniform1f(this.uHolo.uLogF, 0.0);
      gl.uniform1f(this.uHolo.uTime, time);
      // 1) Inner-Left Flat Glass Table -> 3D Solar System Map
      gl.uniform3f(this.uHolo.uHoloTint, 1.0, 1.0, 1.0);
      gl.uniform1f(this.uHolo.uHoloPulse, 0.25);
      gl.uniform3f(this.uHolo.uTablePos, -0.64, 0.28, 0.44);
      gl.bindVertexArray(this.holoSystemMesh.vao);
      gl.drawElements(gl.TRIANGLES, this.holoSystemMesh.count, gl.UNSIGNED_SHORT, 0);
      // 2) Outer-Right Flat Glass Table -> Live 3D Planet Globe (impact pin ONLY when impacts > 0!)
      gl.uniform3f(this.uHolo.uHoloTint, (0.55 + bColC[0] * 0.85) * (1 + dmgC * 0.45), (0.55 + bColC[1] * 0.75) * (1 - dmgC * 0.35), (0.55 + bColC[2] * 0.75) * (1 - dmgC * 0.45));
      gl.uniform1f(this.uHolo.uHoloPulse, (mdC.impacts || 0) > 0 ? 0.65 : 0.2);
      gl.uniform3f(this.uHolo.uTablePos,  1.42, 0.26, 0.25);
      gl.bindVertexArray(this.holoGlobeMesh.vao);
      const globeCntC = ((mdC.impacts || 0) > 0) ? this.holoGlobeMesh.count : (this.holoGlobeMesh.baseCount || this.holoGlobeMesh.count);
      gl.drawElements(gl.TRIANGLES, globeCntC, gl.UNSIGNED_SHORT, 0);
      // 3) Outer-Left Strike Table -> Live 3D Projectile Hologram (material-tinted + armed pulse!)
      if (this.holoProjMesh) {
        gl.uniform3f(this.uHolo.uHoloTint, pTintC[0], pTintC[1], pTintC[2]);
        gl.uniform1f(this.uHolo.uHoloPulse, mdC.strikeArmed ? 1.0 : 0.25);
        gl.uniform3f(this.uHolo.uTablePos, -1.42, 0.30, 0.25);
        gl.bindVertexArray(this.holoProjMesh.vao);
        gl.drawElements(gl.TRIANGLES, this.holoProjMesh.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.progCockpit);

      // 2. Tier 2A/2B: Seatbelt-Pinned Pilot (hips bolted to settled seat cushion; torso & phase-lagged head sway!)
      const cR = Math.cos(swayRoll), sR = Math.sin(swayRoll);
      const cP = Math.cos(swayPitch), sP = Math.sin(swayPitch);
      this._tmpR[0] = cR;        this._tmpR[1] = sR;        this._tmpR[2] = 0;
      this._tmpU[0] = -sR * cP;  this._tmpU[1] = cR * cP;   this._tmpU[2] = sP;
      this._tmpF[0] = sR * sP;   this._tmpF[1] = -cR * sP;  this._tmpF[2] = cP;
      const hipX = shX, hipY = -camY + 0.04 + shY, hipZ = -camZ + 0.02 + shZ;
      this._tmpOrigin[0] = hipX;
      this._tmpOrigin[1] = hipY;
      this._tmpOrigin[2] = hipZ;
      this._drawMesh(this.pilotTorsoMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, 1.0, uC);

      // Neck & Solid Black Orbular Helmet mounted at top of tilted torso with independent phase-lagged secondary spring!
      const neckX = hipX + this._tmpU[0] * 0.36;
      const neckY = hipY + this._tmpU[1] * 0.36;
      const neckZ = hipZ + this._tmpU[2] * 0.36;
      const hRoll = (opts.headRoll !== undefined ? opts.headRoll : swayRoll * 1.50);
      const hPitch = (opts.headPitch !== undefined ? opts.headPitch : swayPitch * 1.40);
      const cHR = Math.cos(hRoll), sHR = Math.sin(hRoll);
      const cHP = Math.cos(hPitch), sHP = Math.sin(hPitch);
      this._tmpR[0] = cHR;         this._tmpR[1] = sHR;         this._tmpR[2] = 0;
      this._tmpU[0] = -sHR * cHP;  this._tmpU[1] = cHR * cHP;   this._tmpU[2] = sHP;
      this._tmpF[0] = sHR * sHP;   this._tmpF[1] = -cHR * sHP;  this._tmpF[2] = cHP;
      this._tmpOrigin[0] = neckX;
      this._tmpOrigin[1] = neckY;
      this._tmpOrigin[2] = neckZ;
      this._drawMesh(this.pilotHeadMesh, this._tmpOrigin, this._tmpR, this._tmpU, this._tmpF, 1.0, uC);

      // (Top-left slack cockpit cables are now drawn ultra-cheap & crisp in 2D canvas overlay!)
      gl.bindVertexArray(null);
    }
  }

  global.GlobaStrikeShipCraft = { ShipCraftRenderer };
})(window);
