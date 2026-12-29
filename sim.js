/* ============================================================================
 * GLOBASTRIKE 3D — Audit-Hardened WebGL2 Solar System Collision & Flight Simulator
 * CGI-grade procedural shading + real orbital/seismic physics + ultra-low heat
 * ============================================================================ */

(() => {
  'use strict';

  // ---- Physical Constants & Presets ----
  const C_LIGHT_KMS  = 299792.458;
  const C_LIGHT_MS   = 299792458;
  const E_BIND_EARTH = 2.24e32; // Earth gravitational binding energy (J)
  const R_EARTH_KM   = 6371;
  const G_SURFACE    = 9.81;
  const IS_MOBILE    = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
    !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  // ---- Full Navigable & Affectable Solar System Catalog (Sun, All 8 Planets, 21 Major Moons, Dwarf Planets & Asteroid Belt!) ----
  const SOLAR_ORDER = [
    'sun',
    'mercury', 'venus', 'earth', 'moon', 'mars', 'phobos', 'deimos',
    'ceres', 'vesta', 'pallas',
    'jupiter', 'io', 'europa', 'ganymede', 'callisto',
    'saturn', 'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus',
    'uranus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon',
    'neptune', 'proteus', 'triton',
    'pluto', 'charon', 'eris'
  ];

  // Compact factory for rocky/icy/volcanic moons & dwarf planets (id: 10 universal GPU moon shader)
  function makeWorld(o) {
    const isIcy = !!o.isIcy;
    const hasAtmo = !!o.hasAtmo;
    return Object.assign({
      id: 10, kind: isIcy ? 'icy-moon' : 'terrestrial',
      hasSolidSurface: true, hasOcean: false, hasAtmo, atmoDens: hasAtmo ? (o.atmoDens || 0.3) : 0.0,
      hasClouds: !!o.hasClouds, cloudAlpha: o.cloudAlpha || 0.0,
      rho0: o.rho0 || 0.0, scaleH_km: o.scaleH_km || 0.0, karmanKm: o.karmanKm || 0,
      soundCoeff: o.soundCoeff || 0.0, sgK: o.sgK || 0.0, flightFloorKm: 0,
      coreR: o.coreR || (isIcy ? 0.38 : 0.22), outerCoreR: o.outerCoreR || (isIcy ? 0.72 : 0.44),
      coreColor: o.coreColor || (isIcy ? [0.92, 0.84, 0.76] : [1.34, 0.92, 0.48]),
      hasShearInterior: true,
      dSC_m: o.dSC_m || Math.max(1800, Math.min(28000, Math.round(31400 / Math.max(0.08, o.gravity || 0.5)))),
      impactArchetype: isIcy ? 'icy' : 'regolith',
      isBrightWorld: !!o.isBrightWorld,
      telemetryLabels: o.telemetryLabels || { primary: isIcy ? 'Ice Shell' : 'Regolith', secondary: isIcy ? 'Sub-Ocean' : 'Exosphere' },
      hasRings: false,
      atmoDay: o.atmoDay || [0.46, 0.48, 0.54], atmoNight: o.atmoNight || [0.02, 0.03, 0.05],
      cloudTint: o.cloudTint || [0.90, 0.88, 0.85],
      surfColA: o.surfColA || [0.30, 0.30, 0.32],
      surfColB: o.surfColB || [0.64, 0.64, 0.66],
      surfColC: o.surfColC || [0.85, 0.88, 0.92],
      surfFeat: o.surfFeat || [0.75, 0.0, 0.0, isIcy ? 0.8 : 0.0], // [craterAmt, lineae/grooves, volcano/heart/spot, twoTone/iceSheen]
      isIcy,
      inAsteroidBelt: !!o.inAsteroidBelt,
      parent: o.parent || null,
      orbitDistR: o.orbitDistR || 0,
      orbitPhase: o.orbitPhase || 0,
      orbitSpeed: o.orbitSpeed || 0.015,
      orbitIncl: o.orbitIncl || 0.06,
      layers: o.layers || (isIcy ? [
        ['radial-gradient(circle,#d8cfc4,#7c7268)', 'Silicate Core', 'Rocky Interior'],
        ['#2a628f', 'Water-Ice Mantle', 'Warm Convecting Ice'],
        ['#b8d2e6', 'Cryogenic Ice Crust', `${o.baseTempK || 100} K · H₂O Ice`]
      ] : [
        ['radial-gradient(circle,#f2c882,#a66424)', 'Metallic-Silicate Core', 'Dense Interior'],
        ['#5c483c', 'Silicate Mantle', 'Rigid Rock'],
        ['#7a7672', 'Regolith Crust', 'Heavily Cratered']
      ])
    }, o);
  }

  const SOLAR_BODIES = {
    sun: {
      id: 0, key: 'sun', name: 'Sun', group: 'Star', subtitle: 'G2V Star', kind: 'star',
      radiusKm: 696340, gravity: 274.0, eBind: 2.28e41,
      hasSolidSurface: false, hasOcean: false, hasAtmo: true, atmoDens: 0.90, hasClouds: false, cloudAlpha: 0.0,
      rho0: 0.0002, scaleH_km: 24000.0, karmanKm: 38000, soundCoeff: 128.0, sgK: 6.0e-4, flightFloorKm: 1800,
      coreR: 0.25, outerCoreR: 0.70, coreColor: [2.20, 2.35, 2.75], hasShearInterior: false, dSC_m: 0,
      impactArchetype: 'star', isBrightWorld: true, telemetryLabels: { primary: 'Photosphere', secondary: 'Corona' },
      hasRings: false, atmoDay: [1.0, 0.72, 0.22], atmoNight: [1.0, 0.50, 0.12], cloudTint: [1.0, 0.88, 0.56],
      baseTempK: 5778, coreTempK: 15000000, orbitAU: 0.0, orbitAng: 0.0, navColor: '#ffd978',
      layers: [
        ['radial-gradient(circle,#fff,#cfe6ff)', 'Fusion Core', '15M K · H→He'],
        ['#ffe680', 'Radiative Zone', '7M–2M K · Photons'],
        ['#ff8c1a', 'Convective Zone', '2M–6000 K · Plasma'],
        ['#ffb833', 'Photosphere', '5,778 K · Granules'],
        ['linear-gradient(135deg,#ffd56b,#ff6a00)', 'Corona', 'Solar Wind Halo']
      ]
    },
    mercury: {
      id: 1, key: 'mercury', name: 'Mercury', group: 'Inner Planets', subtitle: 'Iron-Core World', kind: 'terrestrial',
      radiusKm: 2440, gravity: 3.70, eBind: 1.80e30,
      hasSolidSurface: true, hasOcean: false, hasAtmo: false, atmoDens: 0.0, hasClouds: false, cloudAlpha: 0.0,
      rho0: 0.0, scaleH_km: 0.0, karmanKm: 0, soundCoeff: 0.0, sgK: 0.0, flightFloorKm: 0,
      coreR: 0.40, outerCoreR: 0.80, coreColor: [1.52, 1.18, 0.54], hasShearInterior: true, dSC_m: 8480,
      impactArchetype: 'regolith', isBrightWorld: false, telemetryLabels: { primary: 'Regolith', secondary: 'Exosphere' },
      hasRings: false, atmoDay: [0.45, 0.45, 0.48], atmoNight: [0.03, 0.03, 0.04], cloudTint: [0.8, 0.8, 0.8],
      baseTempK: 440, coreTempK: 2000, orbitAU: 0.39, orbitAng: 0.9, navColor: '#b8b0a8',
      layers: [
        ['radial-gradient(circle,#fff2cc,#e6a84c)', 'Solid Core', 'Iron · 40% R'],
        ['#d96c1f', 'Liquid Outer Core', 'Molten Fe · 82% R'],
        ['#7a311c', 'Silicate Mantle', 'Thin Mantle'],
        ['#6c6864', 'Regolith Crust', 'Heavily Cratered']
      ]
    },
    venus: {
      id: 2, key: 'venus', name: 'Venus', group: 'Inner Planets', subtitle: 'Greenhouse World', kind: 'terrestrial',
      radiusKm: 6052, gravity: 8.87, eBind: 1.60e32,
      hasSolidSurface: true, hasOcean: false, hasAtmo: true, atmoDens: 1.30, hasClouds: true, cloudAlpha: 0.90,
      rho0: 65.0, scaleH_km: 15.9, karmanKm: 250, soundCoeff: 15.6, sgK: 1.896e-4, flightFloorKm: 0,
      coreR: 0.24, outerCoreR: 0.48, coreColor: [1.62, 1.44, 0.96], hasShearInterior: true, dSC_m: 3540,
      impactArchetype: 'terrestrial', isBrightWorld: true, telemetryLabels: { primary: 'Basalt Crust', secondary: 'Cloud Deck' },
      hasRings: false, atmoDay: [0.98, 0.78, 0.40], atmoNight: [0.22, 0.13, 0.05], cloudTint: [0.96, 0.84, 0.56],
      baseTempK: 737, coreTempK: 5100, orbitAU: 0.72, orbitAng: 2.2, navColor: '#f0c878',
      layers: [
        ['radial-gradient(circle,#fffbe0,#ffd25a)', 'Iron-Nickel Core', '5,100 K · Metallic'],
        ['#c43414', 'Silicate Mantle', 'Hot Convecting'],
        ['#5c3d28', 'Basalt Crust', '737 K · Volcanic'],
        ['linear-gradient(135deg,#f5d27a,#a66c24)', 'CO₂ / H₂SO₄ Deck', '92 bar Super-Rot.']
      ]
    },
    earth: {
      id: 3, key: 'earth', name: 'Earth', group: 'Inner Planets', subtitle: 'Oceanic World', kind: 'terrestrial',
      radiusKm: 6371, gravity: 9.81, eBind: 2.24e32,
      hasSolidSurface: true, hasOcean: true, hasAtmo: true, atmoDens: 1.0, hasClouds: true, cloudAlpha: 0.80,
      rho0: 1.225, scaleH_km: 7.6, karmanKm: 100, soundCoeff: 20.05, sgK: 1.7415e-4, flightFloorKm: 0,
      coreR: 0.242, outerCoreR: 0.48, coreColor: [1.65, 1.48, 1.02], hasShearInterior: true, dSC_m: 3200,
      impactArchetype: 'terrestrial', isBrightWorld: false, telemetryLabels: { primary: 'Crust', secondary: 'Oceans' },
      hasRings: false, atmoDay: [0.26, 0.66, 1.0], atmoNight: [0.05, 0.14, 0.36], cloudTint: [0.97, 0.98, 1.0],
      baseTempK: 288, coreTempK: 5700, orbitAU: 1.0, orbitAng: 0.0, navColor: '#6ec4ff',
      layers: [
        ['radial-gradient(circle,#fffbe0,#ffd25a)', 'Inner Core', 'Solid · vP 11.2'],
        ['#ff8c1a', 'Outer Core', 'Liquid · vS 0.0'],
        ['#c43414', 'Lower Mantle', 'vP 12.6 / vS 6.8'],
        ['#7a1f16', 'Upper Mantle', 'vP 8.5 / vS 4.6'],
        ['linear-gradient(135deg,#3e8046,#6e675e)', 'Crust', 'vP 6.2 / vS 3.6'],
        ['#1677c2', 'Oceans', '288 K · Liquid'],
        ['#eef5fc', 'Clouds', 'Troposphere'],
        ['linear-gradient(135deg,#38a1ff,#102a63)', 'Atmosphere', 'Rayleigh Rim']
      ]
    },
    moon: {
      id: 4, key: 'moon', name: 'Moon', selectLabel: '↳ Moon', group: 'Inner Planets', parent: 'earth',
      subtitle: 'Earth Satellite', kind: 'terrestrial',
      radiusKm: 1737, gravity: 1.62, eBind: 1.24e29,
      hasSolidSurface: true, hasOcean: false, hasAtmo: false, atmoDens: 0.0, hasClouds: false, cloudAlpha: 0.0,
      rho0: 0.0, scaleH_km: 0.0, karmanKm: 0, soundCoeff: 0.0, sgK: 0.0, flightFloorKm: 0,
      coreR: 0.14, outerCoreR: 0.24, coreColor: [1.32, 0.88, 0.44], hasShearInterior: true, dSC_m: 19370,
      impactArchetype: 'regolith', isBrightWorld: false, telemetryLabels: { primary: 'Regolith', secondary: 'Maria' },
      hasRings: false, atmoDay: [0.45, 0.45, 0.48], atmoNight: [0.02, 0.02, 0.03], cloudTint: [0.85, 0.85, 0.88],
      baseTempK: 220, coreTempK: 1600, orbitAU: 1.0026, orbitAng: 0.025, navColor: '#d8dce2',
      orbitDistR: 14.5, orbitPhase: 0.85, orbitSpeed: 0.014, orbitIncl: 0.11,
      layers: [
        ['radial-gradient(circle,#ffdf9e,#c97a28)', 'Lunar Core', 'Small Fe Core'],
        ['#8e321a', 'Partial Melt', 'Deep Silicate'],
        ['#544038', 'Olivine Mantle', 'Rigid Silicate'],
        ['#8a8c90', 'Anorthosite Crust', 'Highlands & Maria']
      ]
    },
    mars: {
      id: 5, key: 'mars', name: 'Mars', group: 'Inner Planets', subtitle: 'Red Planet', kind: 'terrestrial',
      radiusKm: 3390, gravity: 3.72, eBind: 4.90e30,
      hasSolidSurface: true, hasOcean: false, hasAtmo: true, atmoDens: 0.34, hasClouds: true, cloudAlpha: 0.22,
      rho0: 0.020, scaleH_km: 11.1, karmanKm: 125, soundCoeff: 15.6, sgK: 1.898e-4, flightFloorKm: 0,
      coreR: 0.22, outerCoreR: 0.46, coreColor: [1.46, 0.96, 0.42], hasShearInterior: true, dSC_m: 8440,
      impactArchetype: 'terrestrial', isBrightWorld: false, telemetryLabels: { primary: 'Crust', secondary: 'Polar Ice' },
      hasRings: false, atmoDay: [0.88, 0.50, 0.34], atmoNight: [0.16, 0.06, 0.04], cloudTint: [0.95, 0.72, 0.58],
      baseTempK: 210, coreTempK: 2200, orbitAU: 1.52, orbitAng: 3.8, navColor: '#e27b52',
      layers: [
        ['radial-gradient(circle,#ffe19c,#d96b1f)', 'Liquid Fe-S Core', '2,200 K · Alloy'],
        ['#9c3318', 'Silicate Mantle', 'Dormant Mantle'],
        ['#a84b2c', 'Iron-Oxide Crust', 'Basalt & Polar Ice'],
        ['linear-gradient(135deg,#e08056,#3b160d)', 'CO₂ Atmosphere', '0.006 bar Dusty']
      ]
    },
    phobos: makeWorld({
      key: 'phobos', name: 'Phobos', selectLabel: '↳ Phobos', group: 'Inner Planets', parent: 'mars',
      subtitle: 'Inner Martian Moon', radiusKm: 11.3, gravity: 0.0057, eBind: 4.5e15,
      baseTempK: 233, coreTempK: 280, orbitAU: 1.5201, orbitAng: 3.802, navColor: '#a6988c',
      orbitDistR: 2.9, orbitPhase: 0.6, orbitSpeed: 0.036, orbitIncl: 0.04,
      surfColA: [0.22, 0.19, 0.17], surfColB: [0.42, 0.37, 0.33], surfColC: [0.56, 0.50, 0.44],
      surfFeat: [0.95, 0.22, 0.0, 0.0]
    }),
    deimos: makeWorld({
      key: 'deimos', name: 'Deimos', selectLabel: '↳ Deimos', group: 'Inner Planets', parent: 'mars',
      subtitle: 'Outer Martian Moon', radiusKm: 6.2, gravity: 0.003, eBind: 3.6e14,
      baseTempK: 233, coreTempK: 260, orbitAU: 1.5202, orbitAng: 3.805, navColor: '#b5a899',
      orbitDistR: 5.4, orbitPhase: 2.8, orbitSpeed: 0.018, orbitIncl: 0.06,
      surfColA: [0.28, 0.24, 0.21], surfColB: [0.48, 0.43, 0.38], surfColC: [0.60, 0.55, 0.48],
      surfFeat: [0.72, 0.0, 0.0, 0.0]
    }),

    // ---- Main Asteroid Belt (2.2 – 3.3 AU, Live 3D Asteroid Belt Field!) ----
    ceres: makeWorld({
      key: 'ceres', name: 'Ceres', selectLabel: 'Ceres · Asteroid Belt', group: 'Asteroid Belt',
      subtitle: 'Asteroid Belt Dwarf Planet', radiusKm: 473, gravity: 0.28, eBind: 4.8e25,
      isIcy: true, inAsteroidBelt: true, baseTempK: 168, coreTempK: 420, orbitAU: 2.77, orbitAng: 4.42, navColor: '#b8b4aa',
      surfColA: [0.20, 0.20, 0.21], surfColB: [0.40, 0.40, 0.41], surfColC: [0.92, 0.94, 0.96],
      surfFeat: [0.92, 0.0, 0.55, 0.15], // bright Occator salt faculae spots
      layers: [
        ['#6c665e', 'Hydrated Rock Core', 'Muddy Silicate'],
        ['#4a7090', 'Briny Ice Mantle', 'Water-Ice & Salts'],
        ['#585654', 'Carbonaceous Crust', 'Occator Salt Spots']
      ]
    }),
    vesta: makeWorld({
      key: 'vesta', name: 'Vesta', selectLabel: 'Vesta · Asteroid Belt', group: 'Asteroid Belt',
      subtitle: 'Belt Protoplanet', radiusKm: 263, gravity: 0.25, eBind: 1.5e25,
      inAsteroidBelt: true, baseTempK: 175, coreTempK: 480, orbitAU: 2.36, orbitAng: 4.32, navColor: '#cfc8be',
      surfColA: [0.30, 0.28, 0.26], surfColB: [0.58, 0.55, 0.51], surfColC: [0.76, 0.72, 0.66],
      surfFeat: [0.94, 0.30, 0.0, 0.0],
      layers: [
        ['#d99848', 'Metallic Fe-Ni Core', 'Differentiated Core'],
        ['#6e5642', 'Olivine Mantle', 'Rocky Interior'],
        ['#7a746c', 'Basaltic Crust', 'Rheasilvia Basin']
      ]
    }),
    pallas: makeWorld({
      key: 'pallas', name: 'Pallas', selectLabel: 'Pallas · Asteroid Belt', group: 'Asteroid Belt',
      subtitle: 'Belt Protoplanet', radiusKm: 256, gravity: 0.21, eBind: 1.0e25,
      inAsteroidBelt: true, baseTempK: 164, coreTempK: 360, orbitAU: 2.77, orbitAng: 4.56, navColor: '#a6a49e',
      surfColA: [0.18, 0.18, 0.19], surfColB: [0.36, 0.37, 0.39], surfColC: [0.56, 0.58, 0.60],
      surfFeat: [0.96, 0.0, 0.0, 0.0]
    }),

    // ---- Jupiter System ----
    jupiter: {
      id: 6, key: 'jupiter', name: 'Jupiter', group: 'Jupiter System', subtitle: 'Gas Giant', kind: 'gas',
      radiusKm: 69911, gravity: 24.79, eBind: 2.00e36,
      hasSolidSurface: false, hasOcean: false, hasAtmo: true, atmoDens: 1.15, hasClouds: true, cloudAlpha: 0.24,
      rho0: 0.16, scaleH_km: 27.0, karmanKm: 420, soundCoeff: 72.0, sgK: 6.55e-5, flightFloorKm: 85,
      coreR: 0.18, outerCoreR: 0.76, coreColor: [1.45, 1.38, 1.28], hasShearInterior: false, dSC_m: 0,
      impactArchetype: 'gas', isBrightWorld: false, telemetryLabels: { primary: 'Cloud Bands', secondary: 'Metallic H₂' },
      hasRings: false, atmoDay: [0.88, 0.74, 0.54], atmoNight: [0.16, 0.11, 0.07], cloudTint: [0.96, 0.88, 0.76],
      baseTempK: 165, coreTempK: 24000, orbitAU: 5.2, orbitAng: 5.1, navColor: '#e6b888',
      layers: [
        ['radial-gradient(circle,#fff5e0,#9bb8e8)', 'Fuzzy Rock-Ice Core', '24,000 K · Dense'],
        ['#6a90c4', 'Metallic Hydrogen', 'Liquid Dynamo'],
        ['#b8824c', 'Molecular H₂ / He', 'Supercritical Fluid'],
        ['linear-gradient(135deg,#e4c49c,#a65532)', 'Ammonia Bands', 'Zonal Jet Streams']
      ]
    },
    io: makeWorld({
      key: 'io', name: 'Io', selectLabel: '↳ Io', group: 'Jupiter System', parent: 'jupiter',
      subtitle: 'Volcanic Jovian Moon', radiusKm: 1821, gravity: 1.80, eBind: 1.5e29,
      baseTempK: 130, coreTempK: 1800, orbitAU: 5.2028, orbitAng: 5.101, navColor: '#f5d25c',
      orbitDistR: 3.4, orbitPhase: 0.55, orbitSpeed: 0.028, orbitIncl: 0.02,
      surfColA: [0.68, 0.34, 0.10], surfColB: [0.94, 0.86, 0.38], surfColC: [1.0, 0.38, 0.06],
      surfFeat: [0.15, 0.0, 0.95, 0.0], // volcanic sulfur calderas & glowing silicate lava!
      coreR: 0.28, outerCoreR: 0.54, coreColor: [1.65, 1.15, 0.45],
      layers: [
        ['#f5b842', 'Fe-FeS Core', 'Tidally Heated'],
        ['#c83a14', 'Magma Ocean Mantle', 'Silicate Partial Melt'],
        ['#e8c642', 'Sulfur-Silicate Crust', '400+ Active Volcanoes']
      ]
    }),
    europa: makeWorld({
      key: 'europa', name: 'Europa', selectLabel: '↳ Europa', group: 'Jupiter System', parent: 'jupiter',
      subtitle: 'Subsurface Ocean Moon', radiusKm: 1561, gravity: 1.31, eBind: 6.4e28,
      isIcy: true, baseTempK: 102, coreTempK: 1400, orbitAU: 5.2045, orbitAng: 5.103, navColor: '#d9e3ec',
      orbitDistR: 4.9, orbitPhase: 2.1, orbitSpeed: 0.020, orbitIncl: 0.03,
      surfColA: [0.62, 0.56, 0.48], surfColB: [0.88, 0.87, 0.84], surfColC: [0.58, 0.32, 0.20],
      surfFeat: [0.12, 0.95, 0.0, 0.85], // crisscrossing reddish tectonic lineae on bright ice!
      layers: [
        ['#c88440', 'Iron-Silicate Core', 'Metallic Core'],
        ['#6a584e', 'Rocky Mantle', 'Tidal Heating'],
        ['#1870b8', 'Global Salt Ocean', '100 km Deep Liquid'],
        ['#e2e8ee', 'Fractured Ice Shell', 'Lineae & Chaos']
      ]
    }),
    ganymede: makeWorld({
      key: 'ganymede', name: 'Ganymede', selectLabel: '↳ Ganymede', group: 'Jupiter System', parent: 'jupiter',
      subtitle: 'Largest Solar Moon', radiusKm: 2634, gravity: 1.43, eBind: 3.2e29,
      isIcy: true, baseTempK: 110, coreTempK: 1650, orbitAU: 5.2072, orbitAng: 5.106, navColor: '#b8afa2',
      orbitDistR: 6.9, orbitPhase: 3.85, orbitSpeed: 0.014, orbitIncl: 0.025,
      surfColA: [0.34, 0.30, 0.26], surfColB: [0.68, 0.65, 0.60], surfColC: [0.82, 0.84, 0.86],
      surfFeat: [0.76, 0.52, 0.0, 0.45],
      layers: [
        ['#e8b058', 'Liquid Iron Core', 'Intrinsic Magnetosphere'],
        ['#685446', 'Silicate Mantle', 'Rocky Shell'],
        ['#2066a4', 'Subsurface Ocean', 'Deep Salty Layer'],
        ['#9c9488', 'Grooved Ice Crust', 'Dark & Light Sulci']
      ]
    }),
    callisto: makeWorld({
      key: 'callisto', name: 'Callisto', selectLabel: '↳ Callisto', group: 'Jupiter System', parent: 'jupiter',
      subtitle: 'Ancient Cratered Moon', radiusKm: 2410, gravity: 1.24, eBind: 1.9e29,
      isIcy: true, baseTempK: 134, coreTempK: 950, orbitAU: 5.2126, orbitAng: 5.110, navColor: '#8c867e',
      orbitDistR: 9.6, orbitPhase: 5.3, orbitSpeed: 0.009, orbitIncl: 0.03,
      surfColA: [0.22, 0.20, 0.19], surfColB: [0.44, 0.41, 0.38], surfColC: [0.86, 0.88, 0.90],
      surfFeat: [0.98, 0.0, 0.32, 0.25] // ancient dark crust with bright fresh ice crater rays!
    }),

    // ---- Saturn System ----
    saturn: {
      id: 7, key: 'saturn', name: 'Saturn', group: 'Saturn System', subtitle: 'Ringed Giant', kind: 'gas',
      radiusKm: 58232, gravity: 10.44, eBind: 2.20e35,
      hasSolidSurface: false, hasOcean: false, hasAtmo: true, atmoDens: 1.05, hasClouds: true, cloudAlpha: 0.18,
      rho0: 0.19, scaleH_km: 59.5, karmanKm: 620, soundCoeff: 72.0, sgK: 6.55e-5, flightFloorKm: 110,
      coreR: 0.20, outerCoreR: 0.62, coreColor: [1.48, 1.40, 1.26], hasShearInterior: false, dSC_m: 0,
      impactArchetype: 'gas', isBrightWorld: false, telemetryLabels: { primary: 'Cloud Bands', secondary: 'Ring System' },
      hasRings: true, ringInner: 1.24, ringOuter: 2.34, ringTilt: 0.44,
      atmoDay: [0.92, 0.84, 0.62], atmoNight: [0.16, 0.14, 0.08], cloudTint: [0.96, 0.90, 0.74],
      baseTempK: 134, coreTempK: 12000, orbitAU: 9.5, orbitAng: 1.45, navColor: '#f2d99b',
      layers: [
        ['radial-gradient(circle,#fff4dc,#a8bedc)', 'Rock-Ice Core', '12,000 K · Dense'],
        ['#7898c0', 'Metallic Hydrogen', 'Conductive Layer'],
        ['#caa468', 'Liquid H₂ / He', 'Deep Envelope'],
        ['linear-gradient(135deg,#f0dca4,#b6985e)', 'Cloud Bands & Rings', '3D Water-Ice Rocks']
      ]
    },
    mimas: makeWorld({
      key: 'mimas', name: 'Mimas', selectLabel: '↳ Mimas', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Herschel Crater Moon', radiusKm: 198, gravity: 0.064, eBind: 1.9e23,
      isIcy: true, baseTempK: 64, coreTempK: 260, orbitAU: 9.5012, orbitAng: 1.451, navColor: '#d0d2d6',
      orbitDistR: 2.85, orbitPhase: 0.35, orbitSpeed: 0.030, orbitIncl: 0.04,
      surfColA: [0.46, 0.47, 0.49], surfColB: [0.78, 0.80, 0.82], surfColC: [0.90, 0.92, 0.95],
      surfFeat: [0.96, 0.0, 0.0, 0.55]
    }),
    enceladus: makeWorld({
      key: 'enceladus', name: 'Enceladus', selectLabel: '↳ Enceladus', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Cryovolcanic Ice Moon', radiusKm: 252, gravity: 0.113, eBind: 1.1e24,
      isIcy: true, isBrightWorld: true, baseTempK: 75, coreTempK: 340, orbitAU: 9.5016, orbitAng: 1.452, navColor: '#eef8ff',
      orbitDistR: 3.45, orbitPhase: 1.55, orbitSpeed: 0.024, orbitIncl: 0.02,
      surfColA: [0.76, 0.82, 0.88], surfColB: [0.96, 0.98, 1.00], surfColC: [0.32, 0.72, 0.96],
      surfFeat: [0.22, 0.88, 0.0, 0.95], // luminous snow-white ice + blue tiger stripes!
      layers: [
        ['#7a7066', 'Porous Rocky Core', 'Hydrothermal Vents'],
        ['#1e7ec8', 'Global Liquid Ocean', 'Plume Reservoir'],
        ['#f0f6fc', 'Fresh Water-Ice Shell', 'Tiger Stripe Geysers']
      ]
    }),
    tethys: makeWorld({
      key: 'tethys', name: 'Tethys', selectLabel: '↳ Tethys', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Bright Icy Moon', radiusKm: 531, gravity: 0.146, eBind: 1.6e25,
      isIcy: true, baseTempK: 86, coreTempK: 280, orbitAU: 9.502, orbitAng: 1.453, navColor: '#e2e6ea',
      orbitDistR: 4.15, orbitPhase: 2.7, orbitSpeed: 0.019, orbitIncl: 0.03,
      surfColA: [0.58, 0.60, 0.62], surfColB: [0.88, 0.90, 0.92], surfColC: [0.94, 0.96, 0.98],
      surfFeat: [0.82, 0.35, 0.0, 0.75]
    }),
    dione: makeWorld({
      key: 'dione', name: 'Dione', selectLabel: '↳ Dione', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Ice-Cliff Moon', radiusKm: 561, gravity: 0.232, eBind: 4.4e25,
      isIcy: true, baseTempK: 87, coreTempK: 340, orbitAU: 9.5025, orbitAng: 1.454, navColor: '#d4d8de',
      orbitDistR: 4.95, orbitPhase: 3.9, orbitSpeed: 0.015, orbitIncl: 0.02,
      surfColA: [0.42, 0.44, 0.46], surfColB: [0.82, 0.84, 0.86], surfColC: [0.96, 0.97, 1.00],
      surfFeat: [0.74, 0.56, 0.0, 0.65]
    }),
    rhea: makeWorld({
      key: 'rhea', name: 'Rhea', selectLabel: '↳ Rhea', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Second-Largest Saturn Moon', radiusKm: 764, gravity: 0.264, eBind: 1.4e26,
      isIcy: true, baseTempK: 76, coreTempK: 360, orbitAU: 9.5035, orbitAng: 1.456, navColor: '#cfd2d6',
      orbitDistR: 6.1, orbitPhase: 5.0, orbitSpeed: 0.012, orbitIncl: 0.03,
      surfColA: [0.44, 0.45, 0.46], surfColB: [0.78, 0.79, 0.80], surfColC: [0.92, 0.94, 0.96],
      surfFeat: [0.90, 0.24, 0.0, 0.55]
    }),
    titan: makeWorld({
      key: 'titan', name: 'Titan', selectLabel: '↳ Titan', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Methane-Haze World', radiusKm: 2575, gravity: 1.35, eBind: 2.8e29,
      isIcy: true, hasAtmo: true, atmoDens: 1.25, hasClouds: true, cloudAlpha: 0.62,
      rho0: 5.3, scaleH_km: 21.0, karmanKm: 280, soundCoeff: 19.6, sgK: 1.65e-4,
      atmoDay: [0.94, 0.62, 0.24], atmoNight: [0.18, 0.09, 0.03], cloudTint: [0.95, 0.68, 0.30],
      baseTempK: 94, coreTempK: 1200, orbitAU: 9.508, orbitAng: 1.460, navColor: '#f0a850',
      orbitDistR: 8.6, orbitPhase: 0.95, orbitSpeed: 0.0085, orbitIncl: 0.04,
      surfColA: [0.22, 0.16, 0.10], surfColB: [0.68, 0.46, 0.22], surfColC: [0.06, 0.10, 0.14], // dark methane lakes!
      surfFeat: [0.20, 0.15, 0.0, 0.30],
      telemetryLabels: { primary: 'Ice Crust', secondary: 'N₂ / CH₄ Haze' },
      layers: [
        ['#7a6a5c', 'Hydrous Silicate Core', 'Rocky Interior'],
        ['#2a628e', 'Subsurface Water Ocean', 'Liquid H₂O-NH₃'],
        ['#a47238', 'Water-Ice Bedrock', '94 K · Methane Seas'],
        ['linear-gradient(135deg,#f2a648,#7a3e10)', 'Nitrogen-Methane Haze', '1.45 bar Dense Air']
      ]
    }),
    iapetus: makeWorld({
      key: 'iapetus', name: 'Iapetus', selectLabel: '↳ Iapetus', group: 'Saturn System', parent: 'saturn',
      subtitle: 'Two-Tone Saturn Moon', radiusKm: 735, gravity: 0.223, eBind: 9.1e25,
      isIcy: true, baseTempK: 110, coreTempK: 320, orbitAU: 9.524, orbitAng: 1.470, navColor: '#c4b8a8',
      orbitDistR: 13.0, orbitPhase: 2.3, orbitSpeed: 0.0055, orbitIncl: 0.22,
      surfColA: [0.12, 0.10, 0.09], surfColB: [0.84, 0.85, 0.86], surfColC: [0.92, 0.92, 0.94],
      surfFeat: [0.76, 0.0, 0.0, -0.95] // negative w triggers iconic two-tone Cassini Regio hemisphere dichotomy!
    }),

    // ---- Uranus System ----
    uranus: {
      id: 8, key: 'uranus', name: 'Uranus', group: 'Uranus System', subtitle: 'Ice Giant', kind: 'ice',
      radiusKm: 25362, gravity: 8.69, eBind: 1.20e34,
      hasSolidSurface: false, hasOcean: false, hasAtmo: true, atmoDens: 0.95, hasClouds: true, cloudAlpha: 0.14,
      rho0: 0.42, scaleH_km: 27.7, karmanKm: 320, soundCoeff: 64.0, sgK: 7.2e-5, flightFloorKm: 60,
      coreR: 0.22, outerCoreR: 0.78, coreColor: [1.12, 0.90, 0.68], hasShearInterior: false, dSC_m: 0,
      impactArchetype: 'ice', isBrightWorld: false, telemetryLabels: { primary: 'Methane Deck', secondary: 'Ice Mantle' },
      hasRings: true, ringInner: 1.48, ringOuter: 1.88, ringTilt: 1.48,
      atmoDay: [0.56, 0.88, 0.94], atmoNight: [0.06, 0.18, 0.24], cloudTint: [0.76, 0.94, 0.96],
      baseTempK: 76, coreTempK: 5000, orbitAU: 19.2, orbitAng: 4.35, navColor: '#8ee6f0',
      layers: [
        ['radial-gradient(circle,#e2dcd2,#7c766e)', 'Silicate Core', '5,000 K · Rocky'],
        ['#1e6a8a', 'Ionic Ice Mantle', 'H₂O / NH₃ / CH₄'],
        ['#7ad6e2', 'Methane Haze', '98° Axial Tilt']
      ]
    },
    miranda: makeWorld({
      key: 'miranda', name: 'Miranda', selectLabel: '↳ Miranda', group: 'Uranus System', parent: 'uranus',
      subtitle: 'Patchwork Cliff Moon', radiusKm: 236, gravity: 0.079, eBind: 5.3e23,
      isIcy: true, baseTempK: 60, coreTempK: 220, orbitAU: 19.201, orbitAng: 4.351, navColor: '#c4cdd4',
      orbitDistR: 3.1, orbitPhase: 0.4, orbitSpeed: 0.025, orbitIncl: 1.48,
      surfColA: [0.36, 0.38, 0.40], surfColB: [0.70, 0.72, 0.75], surfColC: [0.88, 0.90, 0.94],
      surfFeat: [0.65, 0.85, 0.0, 0.55]
    }),
    ariel: makeWorld({
      key: 'ariel', name: 'Ariel', selectLabel: '↳ Ariel', group: 'Uranus System', parent: 'uranus',
      subtitle: 'Icy Canyon Moon', radiusKm: 579, gravity: 0.249, eBind: 6.5e25,
      isIcy: true, baseTempK: 60, coreTempK: 300, orbitAU: 19.2015, orbitAng: 4.352, navColor: '#d0d8e0',
      orbitDistR: 4.3, orbitPhase: 1.7, orbitSpeed: 0.019, orbitIncl: 1.48,
      surfColA: [0.46, 0.48, 0.50], surfColB: [0.78, 0.80, 0.83], surfColC: [0.92, 0.95, 0.98],
      surfFeat: [0.58, 0.72, 0.0, 0.65]
    }),
    umbriel: makeWorld({
      key: 'umbriel', name: 'Umbriel', selectLabel: '↳ Umbriel', group: 'Uranus System', parent: 'uranus',
      subtitle: 'Dark Ancient Moon', radiusKm: 585, gravity: 0.250, eBind: 6.0e25,
      isIcy: true, baseTempK: 61, coreTempK: 290, orbitAU: 19.202, orbitAng: 4.353, navColor: '#8a9098',
      orbitDistR: 5.6, orbitPhase: 3.1, orbitSpeed: 0.014, orbitIncl: 1.48,
      surfColA: [0.16, 0.17, 0.19], surfColB: [0.34, 0.36, 0.39], surfColC: [0.78, 0.82, 0.86],
      surfFeat: [0.92, 0.0, 0.22, 0.25]
    }),
    titania: makeWorld({
      key: 'titania', name: 'Titania', selectLabel: '↳ Titania', group: 'Uranus System', parent: 'uranus',
      subtitle: 'Largest Uranian Moon', radiusKm: 788, gravity: 0.379, eBind: 2.6e26,
      isIcy: true, baseTempK: 70, coreTempK: 380, orbitAU: 19.203, orbitAng: 4.355, navColor: '#cbc4bc',
      orbitDistR: 7.4, orbitPhase: 4.4, orbitSpeed: 0.010, orbitIncl: 1.48,
      surfColA: [0.40, 0.38, 0.36], surfColB: [0.68, 0.66, 0.64], surfColC: [0.84, 0.86, 0.88],
      surfFeat: [0.74, 0.50, 0.0, 0.50]
    }),
    oberon: makeWorld({
      key: 'oberon', name: 'Oberon', selectLabel: '↳ Oberon', group: 'Uranus System', parent: 'uranus',
      subtitle: 'Outer Uranian Moon', radiusKm: 761, gravity: 0.354, eBind: 2.0e26,
      isIcy: true, baseTempK: 70, coreTempK: 360, orbitAU: 19.204, orbitAng: 4.357, navColor: '#b5a8a0',
      orbitDistR: 9.4, orbitPhase: 5.6, orbitSpeed: 0.008, orbitIncl: 1.48,
      surfColA: [0.30, 0.26, 0.25], surfColB: [0.58, 0.53, 0.50], surfColC: [0.82, 0.80, 0.78],
      surfFeat: [0.88, 0.20, 0.0, 0.40]
    }),

    // ---- Neptune System ----
    neptune: {
      id: 9, key: 'neptune', name: 'Neptune', group: 'Neptune System', subtitle: 'Ice Giant', kind: 'ice',
      radiusKm: 24622, gravity: 11.15, eBind: 1.70e34,
      hasSolidSurface: false, hasOcean: false, hasAtmo: true, atmoDens: 1.0, hasClouds: true, cloudAlpha: 0.22,
      rho0: 0.45, scaleH_km: 19.7, karmanKm: 260, soundCoeff: 64.0, sgK: 7.2e-5, flightFloorKm: 55,
      coreR: 0.24, outerCoreR: 0.78, coreColor: [1.15, 0.92, 0.72], hasShearInterior: false, dSC_m: 0,
      impactArchetype: 'ice', isBrightWorld: false, telemetryLabels: { primary: 'Storm Bands', secondary: 'Ice Mantle' },
      hasRings: false, atmoDay: [0.24, 0.50, 0.98], atmoNight: [0.04, 0.09, 0.28], cloudTint: [0.68, 0.84, 1.0],
      baseTempK: 72, coreTempK: 5400, orbitAU: 30.1, orbitAng: 2.85, navColor: '#568eff',
      layers: [
        ['radial-gradient(circle,#e2dcd2,#76747a)', 'Silicate Core', '5,400 K · Rocky'],
        ['#164488', 'Superionic Mantle', 'Water-Ammonia Ice'],
        ['#2c64d8', 'Methane Storms', '2,100 km/h Winds']
      ]
    },
    proteus: makeWorld({
      key: 'proteus', name: 'Proteus', selectLabel: '↳ Proteus', group: 'Neptune System', parent: 'neptune',
      subtitle: 'Inner Neptunian Moon', radiusKm: 210, gravity: 0.07, eBind: 2.4e23,
      baseTempK: 51, coreTempK: 200, orbitAU: 30.101, orbitAng: 2.851, navColor: '#8e929a',
      orbitDistR: 3.4, orbitPhase: 1.1, orbitSpeed: 0.024, orbitIncl: 0.04,
      surfColA: [0.16, 0.16, 0.18], surfColB: [0.34, 0.35, 0.38], surfColC: [0.50, 0.52, 0.56],
      surfFeat: [0.92, 0.0, 0.0, 0.15]
    }),
    triton: makeWorld({
      key: 'triton', name: 'Triton', selectLabel: '↳ Triton', group: 'Neptune System', parent: 'neptune',
      subtitle: 'Retrograde Nitrogen Moon', radiusKm: 1353, gravity: 0.78, eBind: 1.0e28,
      isIcy: true, hasAtmo: true, atmoDens: 0.16, rho0: 0.00014, scaleH_km: 15.0, karmanKm: 120, soundCoeff: 12.0, sgK: 1.5e-4,
      atmoDay: [0.68, 0.80, 0.96], atmoNight: [0.06, 0.10, 0.18],
      baseTempK: 38, coreTempK: 950, orbitAU: 30.103, orbitAng: 2.853, navColor: '#e2ccd2',
      orbitDistR: 6.4, orbitPhase: 3.6, orbitSpeed: -0.015, orbitIncl: 0.38, // retrograde inclined orbit!
      surfColA: [0.58, 0.48, 0.46], surfColB: [0.88, 0.80, 0.78], surfColC: [0.94, 0.96, 1.00],
      surfFeat: [0.32, 0.62, 0.0, 0.80]
    }),

    // ---- Kuiper Belt Dwarf Worlds ----
    pluto: makeWorld({
      key: 'pluto', name: 'Pluto', group: 'Kuiper Belt',
      subtitle: 'Kuiper Dwarf Planet', radiusKm: 1188, gravity: 0.62, eBind: 5.0e27,
      isIcy: true, hasAtmo: true, atmoDens: 0.18, rho0: 0.0001, scaleH_km: 50.0, karmanKm: 200, soundCoeff: 12.0, sgK: 1.4e-4,
      atmoDay: [0.52, 0.74, 0.98], atmoNight: [0.04, 0.09, 0.18],
      baseTempK: 44, coreTempK: 750, orbitAU: 39.5, orbitAng: 0.55, navColor: '#d8bca6',
      surfColA: [0.42, 0.22, 0.15], surfColB: [0.78, 0.68, 0.58], surfColC: [0.96, 0.94, 0.90],
      surfFeat: [0.42, 0.18, 0.78, 0.60], // bright Tombaugh Regio nitrogen heart!
      layers: [
        ['#6c5e54', 'Rocky Silicate Core', '70% Radius'],
        ['#2a5c88', 'Water-Ice Mantle', 'Possible Deep Ocean'],
        ['#d4baa2', 'N₂ / CH₄ / CO Ice', '44 K · Tombaugh Regio']
      ]
    }),
    charon: makeWorld({
      key: 'charon', name: 'Charon', selectLabel: '↳ Charon', group: 'Kuiper Belt', parent: 'pluto',
      subtitle: 'Pluto Binary Companion', radiusKm: 606, gravity: 0.29, eBind: 8.0e25,
      isIcy: true, baseTempK: 53, coreTempK: 380, orbitAU: 39.5005, orbitAng: 0.551, navColor: '#b8b2ae',
      orbitDistR: 6.2, orbitPhase: 1.4, orbitSpeed: 0.016, orbitIncl: 0.08,
      surfColA: [0.40, 0.39, 0.40], surfColB: [0.68, 0.68, 0.70], surfColC: [0.52, 0.24, 0.18], // reddish polar cap Mordor Macula
      surfFeat: [0.68, 0.42, 0.0, 0.45]
    }),
    eris: makeWorld({
      key: 'eris', name: 'Eris', group: 'Kuiper Belt',
      subtitle: 'Scattered-Disc Dwarf', radiusKm: 1163, gravity: 0.82, eBind: 8.4e27,
      isIcy: true, isBrightWorld: true, baseTempK: 42, coreTempK: 720, orbitAU: 67.7, orbitAng: 2.15, navColor: '#e8eef5',
      surfColA: [0.68, 0.70, 0.74], surfColB: [0.94, 0.95, 0.98], surfColC: [0.84, 0.89, 0.96],
      surfFeat: [0.55, 0.15, 0.0, 0.92]
    })
  };

  // Precompute parent -> children moon lists for instant zero-GC system lookups!
  const SOLAR_CHILDREN = {};
  for (const k of SOLAR_ORDER) {
    const b = SOLAR_BODIES[k];
    if (b.parent) {
      if (!SOLAR_CHILDREN[b.parent]) SOLAR_CHILDREN[b.parent] = [];
      SOLAR_CHILDREN[b.parent].push(k);
    }
  }

  const IMPACTOR_MATS = {
    ice:      { name: 'Icy Comet',   density: 900,   strength: 0.35, color: [0.72, 0.89, 1.00], penetrator: 0.6 },
    rock:     { name: 'Silicate',    density: 3000,  strength: 1.0,  color: [0.58, 0.54, 0.49], penetrator: 1.0 },
    iron:     { name: 'Iron-Nickel', density: 7900,  strength: 3.4,  color: [0.68, 0.72, 0.78], penetrator: 1.5 },
    tungsten: { name: 'Tungsten',    density: 19300, strength: 8.0,  color: [0.48, 0.54, 0.62], penetrator: 2.6 },
    exotic:   { name: 'Degenerate',  density: 5e11,  strength: 999,  color: [0.78, 0.56, 1.00], penetrator: 5.0 }
  };

  const IMPACTOR_SHAPES = {
    sphere:   { name: 'Sphere',   scale: [1.0, 1.0, 1.0],      areaHead: 1.00, areaSide: 1.00, stretchSide: 1.00, lumpy: 0.08 },
    rod:      { name: 'Rod',      scale: [0.46, 0.46, 3.15],   areaHead: 0.24, areaSide: 2.40, stretchSide: 2.05, lumpy: 0.0  },
    cube:     { name: 'Cube',     scale: [0.806, 0.806, 0.806], areaHead: 1.24, areaSide: 1.24, stretchSide: 1.12, lumpy: 0.0  },
    disc:     { name: 'Disc',     scale: [1.26, 1.26, 0.42],   areaHead: 0.42, areaSide: 2.65, stretchSide: 1.45, lumpy: 0.0  },
    fragment: { name: 'Fragment', scale: [1.18, 0.80, 1.06],   areaHead: 1.06, areaSide: 1.26, stretchSide: 1.22, lumpy: 0.85 }
  };

  const IMPACTOR_ORIENTS = {
    headon:    { name: 'Head-On',  pitchRad: 0.0,            sideFrac: 0.0,  tumble: false },
    angled:    { name: '45°',      pitchRad: Math.PI * 0.25, sideFrac: 0.5,  tumble: false },
    broadside: { name: 'Sideways', pitchRad: Math.PI * 0.50, sideFrac: 1.0,  tumble: false },
    tumbling:  { name: 'Tumble',   pitchRad: 0.0,            sideFrac: 0.55, tumble: true  }
  };

  const PRESETS = {
    chelyabinsk:  { diam: 20,      speed: 19,     angle: 18, mat: 'rock',     shape: 'fragment', orient: 'tumbling' },
    tunguska:     { diam: 65,      speed: 25,     angle: 35, mat: 'ice',      shape: 'fragment', orient: 'tumbling' },
    chicxulub:    { diam: 12000,   speed: 20,     angle: 55, mat: 'rock',     shape: 'sphere',   orient: 'headon' },
    tungsten:     { diam: 8,       speed: 14,     angle: 82, mat: 'tungsten', shape: 'rod',      orient: 'headon' },
    relativistic: { diam: 0.14,    speed: 269813, angle: 48, mat: 'rock',     shape: 'sphere',   orient: 'headon' },
    ceres:        { diam: 940000,  speed: 18,     angle: 60, mat: 'rock',     shape: 'sphere',   orient: 'headon' },
    moon:         { diam: 3474000, speed: 14,     angle: 45, mat: 'rock',     shape: 'sphere',   orient: 'headon' },
    neutron:      { diam: 2.5,     speed: 45,     angle: 85, mat: 'exotic',   shape: 'sphere',   orient: 'headon' }
  };

  const SIZE_MIN_LOG = Math.log10(0.01);
  const SIZE_MAX_LOG = Math.log10(3500000);
  const SPD_MIN_LOG  = Math.log10(3);
  const SPD_MAX_LOG  = Math.log10(0.95 * C_LIGHT_KMS);

  const sliderToDiam  = (v) => Math.pow(10, SIZE_MIN_LOG + (v / 100) * (SIZE_MAX_LOG - SIZE_MIN_LOG));
  const diamToSlider  = (d) => ((Math.log10(Math.max(0.01, Math.min(3500000, d))) - SIZE_MIN_LOG) / (SIZE_MAX_LOG - SIZE_MIN_LOG)) * 100;
  const sliderToSpeed = (v) => Math.pow(10, SPD_MIN_LOG + (v / 100) * (SPD_MAX_LOG - SPD_MIN_LOG));
  const speedToSlider = (s) => ((Math.log10(Math.max(3, Math.min(0.95 * C_LIGHT_KMS, s))) - SPD_MIN_LOG) / (SPD_MAX_LOG - SPD_MIN_LOG)) * 100;

  function formatDiam(m) {
    if (m < 0.01) return `${(m * 1000).toFixed(1)} mm`;
    if (m < 1) {
      const cm = m * 100;
      return cm < 10 ? `${cm.toFixed(1)} cm` : `${Math.round(cm)} cm`;
    }
    if (m < 1000) return `${m < 10 ? m.toFixed(1) : Math.round(m)} m`;
    const km = m / 1000;
    return km < 100 ? `${km < 10 ? km.toFixed(1) : Math.round(km)} km` : `${Math.round(km).toLocaleString()} km`;
  }

  function formatSpeed(kms) {
    const beta = kms / C_LIGHT_KMS;
    if (beta >= 0.05) return `${beta.toFixed(2)}c`;
    if (kms >= 1000) return `${Math.round(kms).toLocaleString()} km/s`;
    return kms >= 100 ? `${Math.round(kms)} km/s` : `${kms.toFixed(1)} km/s`;
  }

  // ---- Universal Impact Physics Scaling (Relativistic KE + Shape/Attitude Aero-Drag + Holsapple/Melosh Crater for ANY Solar Body!) ----
  function computeImpactPhysics(diamM, speedKms, angleDeg, matKey, shapeKey = 'sphere', orientKey = 'headon', bodyDef = SOLAR_BODIES.earth) {
    const mat = IMPACTOR_MATS[matKey] || IMPACTOR_MATS.rock;
    const shp = IMPACTOR_SHAPES[shapeKey] || IMPACTOR_SHAPES.sphere;
    const ori = IMPACTOR_ORIENTS[orientKey] || IMPACTOR_ORIENTS.headon;
    const b = bodyDef || SOLAR_BODIES.earth;

    const r = diamM * 0.5;
    const massKg = (4 / 3) * Math.PI * r * r * r * mat.density;
    const vMs = speedKms * 1000;
    const beta = Math.min(0.99999, vMs / C_LIGHT_MS);
    const gamma = beta < 0.01 ? 1.0 : 1.0 / Math.sqrt(1.0 - beta * beta);
    const energyJ = beta < 0.01
      ? 0.5 * massKg * vMs * vMs
      : (gamma - 1.0) * massKg * C_LIGHT_MS * C_LIGHT_MS;
    const tonsTNT = energyJ / 4.184e9;
    const bindPct = (energyJ / (b.eBind || E_BIND_EARTH)) * 100;

    // Effective aerodynamic cross-sectional area ratio (head-on Rod slices cleanly; broadside Rod/Disc slams wide!)
    const areaRatio = shp.areaHead + (shp.areaSide - shp.areaHead) * ori.sideFrac;
    const depthMod  = Math.pow(1.0 / Math.max(0.22, areaRatio), 0.36);
    const widthMod  = Math.pow(Math.max(0.22, areaRatio), 0.18);
    const craterStretch = 1.0 + (shp.stretchSide - 1.0) * ori.sideFrac;

    const sinA = Math.max(0.17, Math.sin((angleDeg * Math.PI) / 180));
    const effBreakDiam = diamM / Math.sqrt(Math.max(0.3, areaRatio));
    const rho0Air = b.rho0 || 0;
    const scaleHAir = b.scaleH_km || 0;
    const hasAir = b.hasAtmo && b.hasSolidSurface !== false && rho0Air > 0.001 && scaleHAir > 0.5;
    const isRelGroundBeam = beta >= 0.08 && energyJ > 1e14;
    // Analytic ram-pressure pancake breakup from real rho0 & scaleH_km (Mars 0.006 bar rarely airbursts; Venus 92 bar destroys <2 km rocks; Sun never airbursts!)
    const colMassKgM2 = rho0Air * (scaleHAir * 1000);
    const impColMass = mat.density * Math.max(0.01, effBreakDiam) * sinA;
    const colRatio = colMassKgM2 / Math.max(1e-3, impColMass);
    const yieldPa = mat.strength * 2.2e6 * (areaRatio > 1.5 ? 0.55 : 1.0);
    const ramSurfPa = rho0Air * vMs * vMs;
    const isAirburst = hasAir && !isRelGroundBeam && (
      (colRatio >= 0.22 && ramSurfPa > yieldPa && mat.strength <= 3.5 && speedKms >= 10) ||
      (diamM < 2.0 && beta >= 0.08)
    );

    let airburstKm = 0;
    if (isAirburst) {
      // Analytic breakup altitude z_b = H * ln(rho0 * v^2 / Y_i) adjusted for entry angle & body scale height
      const zbKm = scaleHAir * Math.log(Math.max(1.2, (ramSurfPa * Math.max(0.25, Math.min(4.0, colRatio))) / Math.max(1e5, yieldPa)));
      const matOffset = matKey === 'ice' ? scaleHAir * 0.85 : 0;
      const minBurst = Math.max(2.0, scaleHAir * 0.45);
      const maxBurst = Math.max(24.0, scaleHAir * 7.8);
      airburstKm = Math.max(minBurst, Math.min(maxBurst, zbKm * 0.68 + matOffset + Math.log(1 / sinA) * scaleHAir * 0.55));
    }

    const rhoT = b.kind === 'gas' ? 1200 : (b.kind === 'ice' ? 1500 : (b.kind === 'star' ? 1400 : 2750));
    const gSurf = b.gravity || G_SURFACE;
    const vCap = Math.min(vMs, 1e7);
    const dGravity = 1.161 * Math.pow(mat.density / rhoT, 1 / 3) *
      Math.pow(diamM, 0.78) * Math.pow(vCap, 0.44) *
      Math.pow(gSurf, -0.22) * Math.pow(sinA, 1 / 3) * widthMod;
    // Holsapple strength-regime limit for small 1 cm - 10 m projectiles on solid rocky/regolith targets (smooth harmonic blend!)
    let dTransient = dGravity;
    if (b.hasSolidSurface !== false && diamM < 500) {
      const Yt = b.impactArchetype === 'regolith' ? 0.5e6 : 2.0e6;
      const dStrength = 1.03 * Math.pow(mat.density / rhoT, 1 / 3) *
        diamM * Math.pow((rhoT * vCap * vCap) / Yt, 0.205) *
        Math.pow(sinA, 1 / 3) * widthMod;
      dTransient = Math.pow(Math.pow(Math.max(1e-4, dGravity), -2) + Math.pow(Math.max(1e-4, dStrength), -2), -0.5);
    }
    const dSC = (b.dSC_m && b.dSC_m > 0) ? b.dSC_m : Math.max(800, 3200 * (G_SURFACE / gSurf));
    let craterM = dTransient > dSC
      ? 1.17 * Math.pow(dTransient, 1.13) / Math.pow(dSC, 0.13)
      : dTransient * 1.25;
    if (beta >= 0.008) {
      // Gravity- & target-density-aware relativistic kinetic-energy crater continuation!
      const relT = Math.max(0, Math.min(1, (beta - 0.008) / 0.022));
      const relBlend = relT * relT * (3 - 2 * relT);
      const relM = 18.5 * Math.pow(Math.max(1, tonsTNT), 1 / 3.4) * Math.pow(G_SURFACE / gSurf, 0.22) * Math.pow(2750 / rhoT, 0.28) * Math.pow(sinA, 1 / 3) * widthMod;
      craterM = Math.max(craterM, craterM + (relM - craterM) * relBlend);
    }

    return {
      massKg, energyJ, tonsTNT, beta, gamma, bindPct,
      isAirburst, airburstKm, isRelGroundBeam,
      craterKm: Math.min(b.radiusKm * 1.9, craterM / 1000),
      subEscape: speedKms < Math.sqrt(2 * gSurf * (b.radiusKm * 1000)) / 1000,
      areaRatio, depthMod, widthMod, craterStretch
    };
  }

  // Shared 1:1 Crater Visual Radius & Melosh/Pike Simple-to-Complex Depth Curve (Exact physical scale from 10 cm to 3,500 km!)
  function computeCraterVisuals(phys, angleDeg, isAirburst = false, isSkip = false, bodyDef = SOLAR_BODIES.earth) {
    const b = bodyDef || SOLAR_BODIES.earth;
    const rKm = b.radiusKm || R_EARTH_KM;
    const sinA = Math.max(0.18, Math.sin((angleDeg * Math.PI) / 180));
    const depthMod = phys.depthMod || 1.0;
    const physRad = Math.min(0.85, (phys.craterKm * 0.5) / rKm);
    const isRelSurface = !!(phys.isRelGroundBeam || (phys.beta >= 0.08 && phys.energyJ > 1e14));
    const suppressBowl = (isAirburst && !isRelSurface) || isSkip;
    const craterRad = suppressBowl
      ? Math.max(4e-7, Math.min(0.65, physRad * 0.65))
      : Math.max(4e-7, Math.min(0.85, physRad));
    const dSC_km = ((b && b.dSC_m) ? b.dSC_m : 3200) / 1000;
    const D = Math.max(1e-4, phys.craterKm);
    const sinPow = Math.pow(sinA, 0.35);
    const depthKm = D <= dSC_km
      ? (0.20 * D * sinPow)
      : Math.max(D * 0.045, 0.20 * dSC_km * Math.pow(D / dSC_km, 0.35) * sinPow);
    const craterDepth = suppressBowl
      ? (isSkip ? Math.min(0.015, craterRad * 0.16) : 0.0)
      : Math.max(1.5e-7, Math.min(0.48, (depthKm / rKm) * depthMod));
    return { craterRad, craterDepth, physRad };
  }

  function formatEnergy(j) {
    if (j < 1e3) return `${j.toFixed(0)} J`;
    if (j < 1e6) return `${(j / 1e3).toFixed(1)} kJ`;
    if (j < 1e9) return `${(j / 1e6).toFixed(1)} MJ`;
    if (j < 1e12) return `${(j / 1e9).toFixed(1)} GJ`;
    const exp = Math.floor(Math.log10(j));
    return `${(j / Math.pow(10, exp)).toFixed(2)} × 10^${exp} J`;
  }

  function formatTNT(tons) {
    if (tons < 0.001) return `${Math.max(1, Math.round(tons * 1e6))} g TNT`;
    if (tons < 1) return `${(tons * 1000).toFixed(tons < 0.01 ? 1 : 0)} kg TNT`;
    if (tons < 1e3) return `${tons.toFixed(1)} t TNT`;
    if (tons < 1e6) return `${(tons / 1e3).toFixed(1)} kt TNT`;
    if (tons < 1e9) return `${(tons / 1e6).toFixed(2)} Mt TNT`;
    if (tons < 1e12) return `${(tons / 1e9).toFixed(2)} Gt TNT`;
    if (tons < 1e15) return `${(tons / 1e12).toFixed(2)} Tt TNT`;
    const exp = Math.floor(Math.log10(tons));
    return `${(tons / Math.pow(10, exp)).toFixed(1)}×10^${exp} t`;
  }

  // ---- Zero-Allocation 3D Math Helpers ----
  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy * 0.5);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }

  function mat4LookAt(out, eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  const _projOut = new Float32Array(3);
  const _projOut2 = new Float32Array(3);
  const VEC_ZERO = new Float32Array([0, 0, 0]);
  const VEC_UP = new Float32Array([0, 1, 0]);
  const VEC_HORIZON_TGT = new Float32Array([0, -0.18, 0]);
  const DEFAULT_ATMO_DAY = new Float32Array([0.26, 0.66, 1.0]);
  const DEFAULT_ATMO_NIGHT = new Float32Array([0.05, 0.14, 0.36]);
  const DEFAULT_CLOUD_TINT = new Float32Array([0.97, 0.98, 1.0]);
  function project3D(vp, x, y, z, w, h, out = _projOut) {
    const cx = vp[0] * x + vp[4] * y + vp[8]  * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9]  * z + vp[13];
    const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw <= 0.001) return null;
    out[0] = ((cx / cw) * 0.5 + 0.5) * w;
    out[1] = (0.5 - (cy / cw) * 0.5) * h;
    out[2] = cz / cw;
    return out;
  }

  // CPU 3D noise matching GLSL continents, ridges & biome fields 1:1
  function fract(v) { return v - Math.floor(v); }
  function hash3(x, y, z) { return fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123); }
  function noise3CPU(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const n000 = hash3(ix, iy, iz),         n100 = hash3(ix + 1, iy, iz);
    const n010 = hash3(ix, iy + 1, iz),     n110 = hash3(ix + 1, iy + 1, iz);
    const n001 = hash3(ix, iy, iz + 1),     n101 = hash3(ix + 1, iy, iz + 1);
    const n011 = hash3(ix, iy + 1, iz + 1), n111 = hash3(ix + 1, iy + 1, iz + 1);
    const nx00 = n000 + (n100 - n000) * ux, nx10 = n010 + (n110 - n010) * ux;
    const nx01 = n001 + (n101 - n001) * ux, nx11 = n011 + (n111 - n011) * ux;
    return (nx00 + (nx10 - nx00) * uy) * (1 - uz) + (nx01 + (nx11 - nx01) * uy) * uz;
  }
  function fbm3CPU(x, y, z) {
    let v = 0, a = 0.54, f = 1.0;
    for (let i = 0; i < 3; i++) {
      v += a * noise3CPU(x * f, y * f, z * f);
      f *= 2.12; a *= 0.46;
    }
    return v;
  }
  function continentHeightCPU(nx, ny, nz) {
    const px = nx * 2.15 + 1.3, py = ny * 2.15 - 0.7, pz = nz * 2.15 + 2.1;
    let v = 0, a = 0.52, f = 1.0;
    for (let i = 0; i < 4; i++) {
      v += a * noise3CPU(px * f, py * f, pz * f);
      f *= 2.08; a *= 0.48;
    }
    return v;
  }
  function ridgedMountainCPU(nx, ny, nz) {
    const v = fbm3CPU(nx * 9.5 - 1.4, ny * 9.5 + 2.1, nz * 9.5 + 0.7);
    const rRaw = v * 2.0 - 1.0;
    const r = 1.0 - Math.sqrt(rRaw * rRaw + 0.018);
    return r * r;
  }
  function smoothstepCPU(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  // Shared 2002-Era Inner-Atmosphere Sculpted Hills, Alpine Peaks, Canyons, Close-Ground Knolls & Winding Rivers (matches GLSL 1:1!)
  function evalInnerReliefCPU(nx, ny, nz, baseH, seaLevel, mRidgeSq, innerAtmo, closeBlend = 0, allowRivers = true) {
    if (innerAtmo < 0.001 || (allowRivers && baseH <= seaLevel)) return { localH: 0, riverMask: 1, rv: 1 };
    const inland = allowRivers ? smoothstepCPU(seaLevel, seaLevel + 0.025, baseH) : 1.0;
    const mtnAmp = 0.45 + mRidgeSq * 2.6;

    // 1. Towering sculpted mountain ranges & ridges (~26 km wavelength, 18-28 deg slopes!)
    const h1 = fbm3CPU(nx * 240.0 + 2.3, ny * 240.0 - 1.7, nz * 240.0 + 3.1);
    const r1Raw = h1 * 2.0 - 1.0;
    const r1 = 1.0 - Math.sqrt(r1Raw * r1Raw + 0.020);
    const mountains = (h1 - 0.34) * 0.00018 + (r1 * r1) * 0.00044 * mtnAmp;

    // 2. Sculpted midground foothills, valleys & escarpments (~5.8 km wavelength, 14-22 deg slopes!)
    const h2 = fbm3CPU(nx * 1100.0 - 3.1, ny * 1100.0 + 4.2, nz * 1100.0 + 1.9);
    const r2Raw = h2 * 2.0 - 1.0;
    const r2 = 1.0 - Math.sqrt(r2Raw * r2Raw + 0.028);
    const foothills = (h2 - 0.42) * 0.000085 + (r2 * r2) * 0.000095 * (0.65 + Math.sqrt(mRidgeSq) * 1.15);

    // 3. Local rolling 3D hills, bluffs & gullies (~1.8 km wavelength, 12-18 deg slopes!)
    const h3 = noise3CPU(nx * 3400.0 + 1.7, ny * 3400.0 - 2.9, nz * 3400.0 + 0.8);
    const localHills = (h3 - 0.46) * 0.000038 * (0.75 + Math.sqrt(mRidgeSq) * 0.9);

    // 4. Close-proximity varying micro-terrain height (ramps in smoothly as player flies < 1.5 mi to ground!)
    let closeHills = 0;
    if (closeBlend > 0.001) {
      const rough = 0.25 + 0.95 * smoothstepCPU(0.24, 0.78, noise3CPU(nx * 820.0 + 5.1, ny * 820.0 - 3.4, nz * 820.0 + 2.2));
      const c1 = noise3CPU(nx * 9200.0 - 1.3, ny * 9200.0 + 2.6, nz * 9200.0 - 4.1) - 0.48;
      const c2 = noise3CPU(nx * 23500.0 + 3.7, ny * 23500.0 - 1.8, nz * 23500.0 + 2.9) - 0.50;
      closeHills = (c1 * 0.000011 + c2 * 0.0000048) * rough * closeBlend;
    }

    let totalH = Math.max(0, (mountains + foothills + localHills + closeHills) * inland);
    let riverMask = 1.0, rv = 1.0;
    if (allowRivers) {
      // 5. Frequent winding meandering RIVERS carving dramatic V-shaped valleys & canyon banks (Earth only!)
      const wX = noise3CPU(nx * 95.0 + 1.1, ny * 95.0 + 2.7, nz * 95.0 - 1.4) - 0.5;
      const wZ = noise3CPU(nx * 95.0 - 2.4, ny * 95.0 + 1.3, nz * 95.0 + 3.8) - 0.5;
      const rNoise = fbm3CPU(nx * 145.0 + wX * 1.65, ny * 145.0 + wZ * 1.65, nz * 145.0 - wX * 1.35);
      rv = Math.abs(rNoise - 0.50);
      const riverAllowed = inland * (1.0 - smoothstepCPU(0.68, 0.82, Math.abs(ny)));
      const valleyCarve = (1.0 - smoothstepCPU(0.0, 0.095, rv)) * riverAllowed;
      const channelCarve = (1.0 - smoothstepCPU(0.0, 0.014, rv)) * riverAllowed;
      totalH = totalH * (1.0 - valleyCarve * 0.88) - channelCarve * 0.000028;
      riverMask = 1.0 + (smoothstepCPU(0.008, 0.022, rv) - 1.0) * riverAllowed;
    }
    return { localH: totalH * innerAtmo, riverMask, rv };
  }

  // ---- Studio-Glued Audi-TT Inline-5 / Chopper Starship Synthesizer & Foley Engine (Zero Per-Frame Alloc!) ----
  class SoundEngine {
    constructor() {
      this.enabled = false;
      this.ctx = null;
      this.noiseBuf = null;
      this.crackleBuf = null;
      this.hissBuf = null;
      this.synthReady = false;
      this.prevGear = 0;
      this.prevSpeed = 0;
      this.prevSpeedTier = 0; // tracks 5-doubling speed shockwave booms (32, 1024, 32768, 1M, 33M mph!)
      this.lastBoomT = 0;
      this.shiftEnv = 0;
      this.shiftCut = 0;     // brief DSG torque-cut dip for authentic glued gear shifts
      this.lastShiftT = 0;
      this._lastSkimT = 0;
      this._lastValveT = 0;
      this._prevRollMag = 0;
      this._prevYawMag = 0;
      this._prevPitchMag = 0;
      this._lastImpactT = -1;
      this._lastWhooshT = -1;
      this._flightSilenced = true;
      this._warpActive = false;
      this._isSuspended = false;
      this._suspendTimer = null;
      this.nodes = null;
    }

    _autoDisconnect(src, n1, n2, n3) {
      if (!src) return;
      src.onended = () => {
        try {
          src.disconnect();
          if (n1) n1.disconnect();
          if (n2) n2.disconnect();
          if (n3) n3.disconnect();
        } catch (_) {}
      };
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.init();
        this.setSuspended(false);
      } else {
        this.setSuspended(true);
      }
      return this.enabled;
    }

    setSuspended(shouldSuspend) {
      this._isSuspended = !!shouldSuspend;
      if (this._suspendTimer) {
        clearTimeout(this._suspendTimer);
        this._suspendTimer = null;
      }
      if (!this.ctx || !this.nodes) return;
      try {
        const now = this.ctx.currentTime;
        if (this._isSuspended || !this.enabled) {
          this.nodes.master.gain.setTargetAtTime(0.0001, now, 0.032);
          this._suspendTimer = setTimeout(() => {
            this._suspendTimer = null;
            if ((this._isSuspended || !this.enabled) && this.ctx && this.ctx.state === 'running') {
              this.ctx.suspend().catch(() => {});
            }
          }, 135);
        } else {
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          this.nodes.master.gain.setTargetAtTime(0.62, now, 0.075);
        }
      } catch (_) {}
    }

    resetFlightState(speedMph = 0) {
      const spd = Math.max(0, speedMph || 0);
      const logSpd = Math.log2(Math.max(1, spd));
      let gear = 0;
      if (spd > 6) {
        const gFloat = Math.max(0, Math.min(6.4, (logSpd - 2.6) * 0.68));
        gear = Math.min(6, Math.floor(gFloat) + 1);
      }
      this.prevSpeed = spd;
      this.prevGear = gear;
      this.prevSpeedTier = spd >= 2 ? Math.floor(logSpd / 5.0) : 0;
      this.shiftEnv = 0;
      this.shiftCut = 0;
      const now = this.ctx ? this.ctx.currentTime : 0;
      this.lastBoomT = now;
      this.lastShiftT = now;
    }

    init() {
      try {
        if (this.ctx) {
          if (!this._isSuspended && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          if (!this._isSuspended && this.nodes) this.nodes.master.gain.setTargetAtTime(0.62, this.ctx.currentTime, 0.10);
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.ctx = ctx;
        const sr = ctx.sampleRate;
        const fadeLen = Math.max(64, Math.floor(sr * 0.064)); // 64 ms equal-power loop crossfade!
        const halfPi = Math.PI * 0.5;

        // 1. Pre-baked deep brown-pink airframe/distant-boom noise buffer (2.8s seamless equal-power loop)
        const nLen = Math.floor(sr * 2.8);
        const nBuf = ctx.createBuffer(1, nLen, sr);
        const nd = nBuf.getChannelData(0);
        const nTail = new Float32Array(fadeLen);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
        // Pre-roll 0.15s so b0..b3 start at steady-state RMS instead of 0
        const preRoll = Math.floor(sr * 0.15);
        for (let i = 0; i < preRoll; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.025;
          b1 = 0.985 * b1 + w * 0.030;
          b2 = 0.945 * b2 + w * 0.042;
          b3 = 0.860 * b3 + w * 0.055;
        }
        for (let i = 0; i < nLen + fadeLen; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.025;
          b1 = 0.985 * b1 + w * 0.030;
          b2 = 0.945 * b2 + w * 0.042;
          b3 = 0.860 * b3 + w * 0.055;
          const s = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3) * 1.45));
          if (i < nLen) nd[i] = s;
          else nTail[i - nLen] = s;
        }
        for (let i = 0; i < fadeLen; i++) {
          const ang = (i / fadeLen) * halfPi;
          nd[i] = nd[i] * Math.sin(ang) + nTail[i] * Math.cos(ang);
        }
        this.noiseBuf = nBuf;

        // 2. Pre-baked warm ceramic/metal heat-shield expansion crackle buffer (2.6s seamless equal-power loop)
        const cLen = Math.floor(sr * 2.6);
        const cBuf = ctx.createBuffer(1, cLen, sr);
        const cd = cBuf.getChannelData(0);
        const cTail = new Float32Array(fadeLen);
        let decay = 0, lp = 0;
        for (let i = 0; i < cLen + fadeLen; i++) {
          if (Math.random() < 0.0028) decay = (Math.random() < 0.5 ? 1 : -1) * (0.28 + Math.random() * 0.72);
          const raw = decay + (Math.random() * 2 - 1) * 0.018;
          lp += (raw - lp) * 0.32; // warm damped metallic tick instead of harsh digital click
          if (i < cLen) cd[i] = lp;
          else cTail[i - cLen] = lp;
          decay *= 0.89;
        }
        for (let i = 0; i < fadeLen; i++) {
          const ang = (i / fadeLen) * halfPi;
          cd[i] = cd[i] * Math.sin(ang) + cTail[i] * Math.cos(ang);
        }
        this.crackleBuf = cBuf;

        // 2B. Pre-baked silky pink-white aerodynamic pressure hiss buffer (0.9s seamless equal-power loop!)
        const hLen = Math.floor(sr * 0.9);
        const hBuf = ctx.createBuffer(1, hLen, sr);
        const hd = hBuf.getChannelData(0);
        const hTail = new Float32Array(fadeLen);
        let hp = 0;
        for (let i = 0; i < hLen + fadeLen; i++) {
          const w = Math.random() * 2 - 1;
          hp = hp * 0.58 + w * 0.42;
          if (i < hLen) hd[i] = hp;
          else hTail[i - hLen] = hp;
        }
        for (let i = 0; i < fadeLen; i++) {
          const ang = (i / fadeLen) * halfPi;
          hd[i] = hd[i] * Math.sin(ang) + hTail[i] * Math.cos(ang);
        }
        this.hissBuf = hBuf;

        // 3. Pre-baked 0.18s Dark Cockpit Cabin Impulse Response (tight hull glue, lower CPU!)
        const irLen = Math.floor(sr * 0.18);
        const irBuf = ctx.createBuffer(2, irLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = irBuf.getChannelData(ch);
          let sm = 0;
          for (let i = 0; i < irLen; i++) {
            const t = i / irLen;
            const env = Math.pow(1 - t, 3.2) * (i < 160 ? (i / 160) : 1.0);
            const r = (Math.random() * 2 - 1) * env;
            sm += (r - sm) * (0.16 - t * 0.10); // warm dark cockpit absorption
            d[i] = sm * 0.9;
          }
        }
        const cabinReverb = ctx.createConvolver();
        cabinReverb.buffer = irBuf;
        const reverbHP = ctx.createBiquadFilter();
        reverbHP.type = 'highpass';
        reverbHP.frequency.value = 155;
        reverbHP.Q.value = 0.707;
        const cabinWet = ctx.createGain();
        cabinWet.gain.value = 0.16;

        // 4. Master Glue Bus (warm 7.2 kHz air-rolloff + gentle glue compressor + true-peak safety limiter -> zero harshness or clipping!)
        const masterLP = ctx.createBiquadFilter();
        masterLP.type = 'lowpass';
        masterLP.frequency.value = 7200;
        masterLP.Q.value = 0.65;

        const glueComp = ctx.createDynamicsCompressor();
        glueComp.threshold.value = -10;
        glueComp.knee.value = 14;
        glueComp.ratio.value = 2.8;
        glueComp.attack.value = 0.012;
        glueComp.release.value = 0.16;

        const safetyLimiter = ctx.createDynamicsCompressor();
        safetyLimiter.threshold.value = -1.5;
        safetyLimiter.knee.value = 3.0;
        safetyLimiter.ratio.value = 20.0;
        safetyLimiter.attack.value = 0.002;
        safetyLimiter.release.value = 0.065;

        const master = ctx.createGain();
        master.gain.value = 0.72;
        master.connect(masterLP).connect(glueComp).connect(safetyLimiter).connect(ctx.destination);
        cabinReverb.connect(reverbHP).connect(cabinWet).connect(master);

        // 5. Shared Cockpit Analog Drive + Hull Body Bus (Split-Band Zero-IMD Architecture + Impact Ducking Bus!)
        const flightBus = ctx.createGain();
        flightBus.gain.value = 0.0001;

        const flightDuck = ctx.createGain();
        flightDuck.gain.value = 1.0;

        // Gentle warm asymmetric tube/exhaust soft-clipper curve centered strictly at 0 (odd 513-point table, 2x oversampled!)
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(513);
        const mid = 256;
        for (let i = 0; i < 513; i++) {
          const x = (i - mid) / mid;
          curve[i] = Math.tanh(x * 1.45 + x * x * 0.07);
        }
        const cZero = curve[mid];
        for (let i = 0; i < 513; i++) curve[i] -= cZero;
        shaper.curve = curve;
        shaper.oversample = '2x';

        // Persistent 38 Hz high-pass DC/sub-mud blocker directly after asymmetric WaveShaper
        const dcBlock = ctx.createBiquadFilter();
        dcBlock.type = 'highpass';
        dcBlock.frequency.value = 38;
        dcBlock.Q.value = 0.707;

        // Balanced musical hull sculpting (85 Hz chest body + 235 Hz throaty bark + 460 Hz boxiness scoop + 3 kHz silk rolloff)
        const bodyEQ = ctx.createBiquadFilter();
        bodyEQ.type = 'peaking';
        bodyEQ.frequency.value = 85;
        bodyEQ.Q.value = 0.85;
        bodyEQ.gain.value = 1.6;

        const growlEQ = ctx.createBiquadFilter();
        growlEQ.type = 'peaking';
        growlEQ.frequency.value = 235;
        growlEQ.Q.value = 0.90;
        growlEQ.gain.value = 1.2;

        const scoopEQ = ctx.createBiquadFilter();
        scoopEQ.type = 'peaking';
        scoopEQ.frequency.value = 460;
        scoopEQ.Q.value = 1.15;
        scoopEQ.gain.value = -2.6;

        const highCut = ctx.createBiquadFilter();
        highCut.type = 'lowpass';
        highCut.frequency.value = 3000;
        highCut.Q.value = 0.707;

        const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panner) {
          flightBus.connect(bodyEQ).connect(growlEQ).connect(scoopEQ).connect(highCut).connect(panner).connect(flightDuck).connect(master);
          flightDuck.connect(cabinReverb);
        } else {
          flightBus.connect(bodyEQ).connect(growlEQ).connect(scoopEQ).connect(highCut).connect(flightDuck).connect(master);
          flightDuck.connect(cabinReverb);
        }

        // 6. Split-Band Zero-IMD Muscle-Car / Audi TT 2.5L Inline-5 Engine + Lush Post-Shaper Space Chords
        const engineMix = ctx.createGain();
        engineMix.gain.value = 0.56;

        const engineLP1 = ctx.createBiquadFilter();
        engineLP1.type = 'lowpass';
        engineLP1.frequency.value = 195;
        engineLP1.Q.value = 0.82;

        const engineLP2 = ctx.createBiquadFilter();
        engineLP2.type = 'lowpass';
        engineLP2.frequency.value = 325;
        engineLP2.Q.value = 0.707;

        const chugVca = ctx.createGain();
        chugVca.gain.value = 0.86;
        engineMix.connect(shaper).connect(dcBlock).connect(engineLP1).connect(engineLP2).connect(chugVca).connect(flightBus);

        // Clean Mono Sub-Bass Bus (BYPASSES WaveShaper -> 100% zero intermodulation distortion & rock-solid mono foundation!)
        const subLP = ctx.createBiquadFilter();
        subLP.type = 'lowpass';
        subLP.frequency.value = 160;
        subLP.Q.value = 0.707;
        const subBus = ctx.createGain();
        subBus.gain.value = 0.72;
        subLP.connect(subBus).connect(chugVca);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        oscSub.frequency.value = 46 * 0.75;
        const gSub = ctx.createGain(); gSub.gain.value = 0.18;
        oscSub.connect(gSub).connect(subLP);

        const oscDeepSub = ctx.createOscillator();
        oscDeepSub.type = 'sine';
        oscDeepSub.frequency.value = 32;
        const gDeepSub = ctx.createGain(); gDeepSub.gain.value = 0.22;
        oscDeepSub.connect(gDeepSub).connect(subLP);

        // Warm Analog Sub-Saw ("Igor's Theme" swell locked exactly at f0*0.50 + 65 Hz HP -> zero phase cancellation!)
        const oscIgorSaw = ctx.createOscillator();
        oscIgorSaw.type = 'sawtooth';
        oscIgorSaw.frequency.value = 46 * 0.50;
        const igorHP = ctx.createBiquadFilter();
        igorHP.type = 'highpass';
        igorHP.frequency.value = 65;
        igorHP.Q.value = 0.707;
        const gIgorSaw = ctx.createGain(); gIgorSaw.gain.value = 0.12;
        oscIgorSaw.connect(igorHP).connect(gIgorSaw).connect(engineMix);

        // Exotic Upper-Rev Harmonic Snarl (Porsche flat-6 / McLaren / Aston / Audi V10 accel bite!)
        const oscExoticHi = ctx.createOscillator();
        oscExoticHi.type = 'sawtooth';
        oscExoticHi.frequency.value = 46 * 2.004;
        const gExoticHi = ctx.createGain(); gExoticHi.gain.value = 0.0001;
        oscExoticHi.connect(gExoticHi).connect(engineMix);

        // Core Fundamental + Symmetrical Mono Twin-Exhaust Detune + Inline-5 1.25x Growl + Baritone Fifth
        const oscRoot = ctx.createOscillator();
        oscRoot.type = 'sawtooth';
        oscRoot.frequency.value = 46;
        const gRoot = ctx.createGain(); gRoot.gain.value = 0.22;
        oscRoot.connect(gRoot).connect(engineMix);

        const oscDetune = ctx.createOscillator();
        oscDetune.type = 'sawtooth';
        oscDetune.frequency.value = 46 * 1.0045; // Organic mono twin-exhaust phase-beating texture (zero L/R shaper imbalance!)
        const gDetune = ctx.createGain(); gDetune.gain.value = 0.16;
        oscDetune.connect(gDetune).connect(engineMix);

        const oscFiveCyl = ctx.createOscillator();
        oscFiveCyl.type = 'sawtooth';
        oscFiveCyl.frequency.value = 46 * 1.251; // Signature 2.5-order inline-5 throatiness!
        const gFiveCyl = ctx.createGain(); gFiveCyl.gain.value = 0.14;
        oscFiveCyl.connect(gFiveCyl).connect(engineMix);

        const oscFifth = ctx.createOscillator();
        oscFifth.type = 'triangle';
        oscFifth.frequency.value = 46 * 1.498;
        const gFifth = ctx.createGain(); gFifth.gain.value = 0.14;
        oscFifth.connect(gFifth).connect(engineMix);

        // Post-Shaper Glassy Deep-Space Hull Chords (bypasses shaper & 180 Hz LP so vacuum hull harmonics stay pure & lush!)
        const chordLP = ctx.createBiquadFilter();
        chordLP.type = 'lowpass';
        chordLP.frequency.value = 520;
        chordLP.Q.value = 0.707;
        chordLP.connect(flightBus);

        const oscChordA = ctx.createOscillator();
        oscChordA.type = 'triangle';
        oscChordA.frequency.value = 46 * 1.50;
        const gChordA = ctx.createGain(); gChordA.gain.value = 0.04;
        oscChordA.connect(gChordA).connect(chordLP);

        const oscChordB = ctx.createOscillator();
        oscChordB.type = 'sine';
        oscChordB.frequency.value = 46 * 2.00;
        const gChordB = ctx.createGain(); gChordB.gain.value = 0.025;
        oscChordB.connect(gChordB).connect(chordLP);

        // Deep Combustion Exhaust Puff / Rasp (pulsed by cam-lobe chug LFO -> real tactile cylinder strokes!)
        const gritSrc = ctx.createBufferSource();
        gritSrc.buffer = nBuf;
        gritSrc.loop = true;
        const gritFilter = ctx.createBiquadFilter();
        gritFilter.type = 'bandpass';
        gritFilter.frequency.value = 210;
        gritFilter.Q.value = 1.25;
        const gritVca = ctx.createGain();
        gritVca.gain.value = 0.11;
        gritSrc.connect(gritFilter).connect(gritVca).connect(engineMix);

        // Custom 4-Harmonic Cam-Lobe Combustion Pulse Wave (rounded punchy engine chug, zero clicks!)
        const chugLfo = ctx.createOscillator();
        if (ctx.createPeriodicWave) {
          const camWave = ctx.createPeriodicWave(
            new Float32Array([0, 0.0, 0.24, 0.12, 0.04]),
            new Float32Array([0, 1.0, 0.50, 0.22, 0.07])
          );
          chugLfo.setPeriodicWave(camWave);
        } else {
          chugLfo.type = 'triangle';
        }
        chugLfo.frequency.value = 4.4;
        const lfoFilterGain = ctx.createGain(); lfoFilterGain.gain.value = 48;
        const lfoAmpGain = ctx.createGain(); lfoAmpGain.gain.value = 0.10;
        const lfoGritGain = ctx.createGain(); lfoGritGain.gain.value = 0.09;
        const lfoPitchGain = ctx.createGain(); lfoPitchGain.gain.value = 12; // Sebulba podracer pulse pitch bite!
        chugLfo.connect(lfoFilterGain).connect(engineLP1.frequency);
        chugLfo.connect(lfoAmpGain).connect(chugVca.gain);
        chugLfo.connect(lfoGritGain).connect(gritVca.gain);
        chugLfo.connect(lfoPitchGain).connect(oscRoot.detune);

        // Subtle Uneven 5-Cyl Cam Lope (slow organic breathing rhythm + overrun burble irregularity!)
        const lopeLfo = ctx.createOscillator();
        lopeLfo.type = 'sine';
        lopeLfo.frequency.value = 1.65;
        const lopeFilterGain = ctx.createGain(); lopeFilterGain.gain.value = 16;
        const lopeAmpGain = ctx.createGain(); lopeAmpGain.gain.value = 0.038;
        lopeLfo.connect(lopeFilterGain).connect(engineLP1.frequency);
        lopeLfo.connect(lopeAmpGain).connect(chugVca.gain);

        // Irrational-Ratio Organic Drift LFO (0.29 Hz) cross-modulating chug rate, analog detunes & filter -> NEVER sounds like a loop!
        const driftLfo = ctx.createOscillator();
        driftLfo.type = 'sine';
        driftLfo.frequency.value = 0.29;
        const driftChugGain = ctx.createGain(); driftChugGain.gain.value = 0.55;
        const driftDetuneGain = ctx.createGain(); driftDetuneGain.gain.value = 9.0;
        const driftIgorGain = ctx.createGain(); driftIgorGain.gain.value = 11.0;
        const driftFiltGain = ctx.createGain(); driftFiltGain.gain.value = 18.0;
        driftLfo.connect(driftChugGain).connect(chugLfo.frequency);
        driftLfo.connect(driftDetuneGain).connect(oscDetune.detune);
        driftLfo.connect(driftIgorGain).connect(oscIgorSaw.detune);
        driftLfo.connect(driftFiltGain).connect(engineLP1.frequency);

        // Deep Baritone Turbine / Engine Strain Overtone (routed post-shaper into flightBus -> zero shaper crowding!)
        const strainOsc = ctx.createOscillator();
        strainOsc.type = 'triangle';
        strainOsc.frequency.value = 132;
        const strainLP = ctx.createBiquadFilter();
        strainLP.type = 'bandpass';
        strainLP.frequency.value = 215;
        strainLP.Q.value = 1.25;
        const strainGain = ctx.createGain();
        strainGain.gain.value = 0.0001;
        strainOsc.connect(strainLP).connect(strainGain).connect(flightBus);

        // Body-Aware Airframe Wind / Dusty Mars Whistle / Dense Venus-Giant Buffet / Solar Plasma Rumble (zero-click bandpass!)
        const airSrc = ctx.createBufferSource();
        airSrc.buffer = nBuf;
        airSrc.loop = true;
        const airFilter = ctx.createBiquadFilter();
        airFilter.type = 'bandpass';
        airFilter.frequency.value = 240;
        airFilter.Q.value = 0.65;
        const airGain = ctx.createGain();
        airGain.gain.value = 0.0001;
        airSrc.connect(airFilter).connect(airGain).connect(flightBus);

        // Warm Ceramic Thermal Hull Crackle / Venus Heat / Solar Magnetic Crackle
        const crackleSrc = ctx.createBufferSource();
        crackleSrc.buffer = cBuf;
        crackleSrc.loop = true;
        const crackleFilter = ctx.createBiquadFilter();
        crackleFilter.type = 'bandpass';
        crackleFilter.frequency.value = 1200;
        crackleFilter.Q.value = 1.1;
        const crackleGain = ctx.createGain();
        crackleGain.gain.value = 0.0001;
        crackleSrc.connect(crackleFilter).connect(crackleGain).connect(flightBus);

        // 7. Zero-Alloc Continuous Interplanetary Supercruise / Warp Harmonic Bed (used by updateWarpAudio!)
        const warpOsc1 = ctx.createOscillator();
        warpOsc1.type = 'triangle';
        warpOsc1.frequency.value = 55;
        const warpOsc2 = ctx.createOscillator();
        warpOsc2.type = 'sine';
        warpOsc2.frequency.value = 82.5;
        const warpFilt = ctx.createBiquadFilter();
        warpFilt.type = 'bandpass';
        warpFilt.frequency.value = 220;
        warpFilt.Q.value = 2.2;
        const warpGain = ctx.createGain();
        warpGain.gain.value = 0.0001;
        warpOsc1.connect(warpFilt);
        warpOsc2.connect(warpFilt);
        warpFilt.connect(warpGain).connect(master);
        warpGain.connect(cabinReverb);

        // 8. Pre-Allocated Zero-GC Per-Maneuver Signature Buses (Speed Up / Speed Down / Barrel Roll / Yaw Turn / Pitch G-Load!)
        // 8A. Speed Up: Sporty Intake Valve & Induction / Turbo Spool Overtone
        const intakeOsc = ctx.createOscillator();
        intakeOsc.type = 'sawtooth';
        intakeOsc.frequency.value = 180;
        const intakeFilt = ctx.createBiquadFilter();
        intakeFilt.type = 'bandpass';
        intakeFilt.frequency.value = 420;
        intakeFilt.Q.value = 2.5;
        const intakeAirSrc = ctx.createBufferSource();
        intakeAirSrc.buffer = hBuf;
        intakeAirSrc.loop = true;
        const intakeAirFilt = ctx.createBiquadFilter();
        intakeAirFilt.type = 'bandpass';
        intakeAirFilt.frequency.value = 1150;
        intakeAirFilt.Q.value = 1.4;
        const intakeAirGain = ctx.createGain();
        intakeAirGain.gain.value = 0.0001;
        const intakeGain = ctx.createGain();
        intakeGain.gain.value = 0.0001;
        intakeOsc.connect(intakeFilt).connect(intakeGain).connect(flightBus);
        intakeAirSrc.connect(intakeAirFilt).connect(intakeAirGain).connect(flightBus);

        // 8B. Speed Down: Irregular Exotic Exhaust Overrun Crackle/Burble (13-23 Hz) + Muffled Retro-Brake Sigh
        const burbleSrc = ctx.createBufferSource();
        burbleSrc.buffer = cBuf;
        burbleSrc.loop = true;
        const burbleHP = ctx.createBiquadFilter();
        burbleHP.type = 'highpass';
        burbleHP.frequency.value = 320;
        const burbleOsc = ctx.createOscillator();
        burbleOsc.type = 'triangle';
        burbleOsc.frequency.value = 52;
        const burbleOscG = ctx.createGain();
        burbleOscG.gain.value = 0.42;
        const burbleLP = ctx.createBiquadFilter();
        burbleLP.type = 'lowpass';
        burbleLP.frequency.value = 520;
        burbleLP.Q.value = 1.15;
        const burbleVca = ctx.createGain();
        burbleVca.gain.value = 0.0001;
        const burbleLfo = ctx.createOscillator();
        burbleLfo.type = 'triangle';
        burbleLfo.frequency.value = 17.5;
        const lopeBurbleGain = ctx.createGain();
        lopeBurbleGain.gain.value = 5.5; // irregular 13-23 Hz supercar overrun pops!
        lopeLfo.connect(lopeBurbleGain).connect(burbleLfo.frequency);
        const burbleLfoGain = ctx.createGain();
        burbleLfoGain.gain.value = 0.0001;
        burbleSrc.connect(burbleHP).connect(burbleLP);
        burbleOsc.connect(burbleOscG).connect(burbleLP);
        burbleLP.connect(burbleVca).connect(shaper); // glued right inside the SAME exhaust pipe!
        burbleLfo.connect(burbleLfoGain).connect(burbleVca.gain);

        const brakeSrc = ctx.createBufferSource();
        brakeSrc.buffer = hBuf;
        brakeSrc.loop = true;
        const brakeFilt = ctx.createBiquadFilter();
        brakeFilt.type = 'bandpass';
        brakeFilt.frequency.value = 420;
        brakeFilt.Q.value = 1.2;
        const brakeGain = ctx.createGain();
        brakeGain.gain.value = 0.0001;
        brakeSrc.connect(brakeFilt).connect(brakeGain).connect(flightBus);

        // 8C. Stereo Cold-Gas Roll Jets (Pressurized Nozzle Hiss + Low Pneumatic Valve Body, Stereo ±0.68, bypasses shaper!)
        const rollJetSrc = ctx.createBufferSource();
        rollJetSrc.buffer = hBuf;
        rollJetSrc.loop = true;
        const rollJetHP = ctx.createBiquadFilter();
        rollJetHP.type = 'highpass';
        rollJetHP.frequency.value = 950;
        const rollBP = ctx.createBiquadFilter();
        rollBP.type = 'bandpass';
        rollBP.frequency.value = 2400;
        rollBP.Q.value = 1.7;
        const rollJetG = ctx.createGain();
        rollJetG.gain.value = 0.92;

        const rollBodySrc = ctx.createBufferSource();
        rollBodySrc.buffer = nBuf;
        rollBodySrc.loop = true;
        const rollBodyLP = ctx.createBiquadFilter();
        rollBodyLP.type = 'lowpass';
        rollBodyLP.frequency.value = 210;
        rollBodyLP.Q.value = 1.1;
        const rollBodyG = ctx.createGain();
        rollBodyG.gain.value = 0.58;

        const rollGain = ctx.createGain();
        rollGain.gain.value = 0.0001;
        const rollPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        rollJetSrc.connect(rollJetHP).connect(rollBP).connect(rollJetG).connect(rollGain);
        rollBodySrc.connect(rollBodyLP).connect(rollBodyG).connect(rollGain);
        if (rollPanner) {
          rollGain.connect(rollPanner).connect(master);
          rollPanner.connect(cabinReverb);
        } else {
          rollGain.connect(master);
          rollGain.connect(cabinReverb);
        }

        // 8D. Stereo Cold-Gas RCS Yaw Thrusters (A/D) + Subtle Hull Actuator Body (±0.45 stereo, bypasses shaper!)
        const yawJetSrc = ctx.createBufferSource();
        yawJetSrc.buffer = hBuf;
        yawJetSrc.loop = true;
        const yawVaneBP = ctx.createBiquadFilter();
        yawVaneBP.type = 'bandpass';
        yawVaneBP.frequency.value = 2200;
        yawVaneBP.Q.value = 1.9;
        const yawVaneGain = ctx.createGain();
        yawVaneGain.gain.value = 0.85;

        const yawBodySrc = ctx.createBufferSource();
        yawBodySrc.buffer = nBuf;
        yawBodySrc.loop = true;
        const yawLP = ctx.createBiquadFilter();
        yawLP.type = 'lowpass';
        yawLP.frequency.value = 240;
        yawLP.Q.value = 1.0;
        const yawBodyG = ctx.createGain();
        yawBodyG.gain.value = 0.45;

        const yawGain = ctx.createGain();
        yawGain.gain.value = 0.0001;
        const yawPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        yawJetSrc.connect(yawVaneBP).connect(yawVaneGain).connect(yawGain);
        yawBodySrc.connect(yawLP).connect(yawBodyG).connect(yawGain);
        if (yawPanner) {
          yawGain.connect(yawPanner).connect(master);
          yawPanner.connect(cabinReverb);
        } else {
          yawGain.connect(master);
          yawGain.connect(cabinReverb);
        }

        // 8E. Pitch Up / Down: RCS Pitch Nozzle + Signed G-Load Hull Pressure (Pull-Up) vs Lighter Canopy Tension (Pitch-Down)
        const pitchSubOsc = ctx.createOscillator();
        pitchSubOsc.type = 'sine';
        pitchSubOsc.frequency.value = 58;
        const pitchSubGain = ctx.createGain();
        pitchSubGain.gain.value = 0.0001;
        const pitchAirSrc = ctx.createBufferSource();
        pitchAirSrc.buffer = hBuf;
        pitchAirSrc.loop = true;
        const pitchAirFilt = ctx.createBiquadFilter();
        pitchAirFilt.type = 'bandpass';
        pitchAirFilt.frequency.value = 1650;
        pitchAirFilt.Q.value = 1.9;
        const pitchAirGain = ctx.createGain();
        pitchAirGain.gain.value = 0.0001;
        pitchSubOsc.connect(pitchSubGain).connect(flightBus);
        pitchAirSrc.connect(pitchAirFilt).connect(pitchAirGain).connect(master);
        pitchAirGain.connect(cabinReverb);

        oscRoot.start(); oscDetune.start(); oscFiveCyl.start(); oscFifth.start(); oscSub.start(); oscDeepSub.start();
        oscIgorSaw.start(); oscExoticHi.start();
        oscChordA.start(); oscChordB.start(); gritSrc.start();
        chugLfo.start(); lopeLfo.start(); driftLfo.start(); strainOsc.start(); airSrc.start(); crackleSrc.start();
        warpOsc1.start(); warpOsc2.start();
        intakeOsc.start(); intakeAirSrc.start();
        burbleSrc.start(); burbleOsc.start(); burbleLfo.start(); brakeSrc.start();
        rollJetSrc.start(); rollBodySrc.start();
        yawJetSrc.start(); yawBodySrc.start();
        pitchSubOsc.start(); pitchAirSrc.start();

        this.nodes = {
          master, safetyLimiter, cabinReverb, reverbHP, flightBus, flightDuck, shaper, dcBlock, panner,
          subLP, subBus, igorHP, chordLP,
          bodyEQ, growlEQ,
          engineMix, engineLP1, engineLP2, chugVca,
          oscRoot, oscDetune, oscFiveCyl, oscFifth, oscSub, oscDeepSub, gFiveCyl,
          oscIgorSaw, gIgorSaw, oscExoticHi, gExoticHi,
          oscChordA, oscChordB, gChordA, gChordB,
          gritFilter, gritVca, lfoGritGain,
          chugLfo, lfoFilterGain, lfoAmpGain, lfoPitchGain,
          lopeLfo, lopeFilterGain, lopeAmpGain,
          driftLfo, driftChugGain, driftDetuneGain, driftIgorGain, driftFiltGain,
          strainOsc, strainLP, strainGain,
          airFilter, airGain, crackleFilter, crackleGain,
          warpOsc1, warpOsc2, warpFilt, warpGain,
          intakeOsc, intakeFilt, intakeGain, intakeAirFilt, intakeAirGain,
          burbleOsc, burbleLP, burbleVca, burbleLfo, burbleLfoGain,
          brakeFilt, brakeGain,
          rollBP, rollJetG, rollBodyG, rollGain, rollPanner,
          yawLP, yawVaneBP, yawVaneGain, yawBodyG, yawGain, yawPanner,
          pitchSubOsc, pitchSubGain, pitchAirFilt, pitchAirGain
        };
        this.synthReady = true;
      } catch (_) {
        this.enabled = false;
      }
    }

    // Transient impact ducking on dedicated flightDuck gain node (never fights updateFlightSynth!)
    _duckFlightForImpact(amount = 0.25, holdSec = 0.12, relSec = 0.35) {
      if (!this.ctx || !this.nodes || !this.nodes.flightDuck) return;
      try {
        const now = this.ctx.currentTime;
        const g = this.nodes.flightDuck.gain;
        const duckTarget = Math.max(0.45, 1.0 - Math.max(0, Math.min(0.55, amount)));
        if (typeof g.cancelAndHoldAtTime === 'function') {
          g.cancelAndHoldAtTime(now);
        } else {
          const cur = Math.max(0.45, Math.min(1.0, g.value || 1.0));
          g.cancelScheduledValues(now);
          g.setValueAtTime(cur, now);
        }
        g.linearRampToValueAtTime(duckTarget, now + 0.015);
        g.setValueAtTime(duckTarget, now + 0.015 + holdSec);
        g.exponentialRampToValueAtTime(1.0, now + 0.015 + holdSec + relSec);
      } catch (_) {}
    }

    silenceFlight() {
      if (this._flightSilenced || !this.synthReady || !this.nodes || !this.ctx) return;
      this._flightSilenced = true;
      try {
        const now = this.ctx.currentTime;
        const n = this.nodes;
        n.flightBus.gain.setTargetAtTime(0.0001, now, 0.12);
        n.rollGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.yawGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.intakeGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.intakeAirGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.burbleVca.gain.setTargetAtTime(0.0001, now, 0.08);
        n.burbleLfoGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.brakeGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.pitchSubGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.pitchAirGain.gain.setTargetAtTime(0.0001, now, 0.08);
        if (this._warpActive) {
          n.warpGain.gain.setTargetAtTime(0.0001, now, 0.10);
          this._warpActive = false;
        }
      } catch (_) {}
    }

    // ---- Zero-Alloc Continuous Interplanetary Supercruise / Warp Harmonic Sweep ----
    updateWarpAudio(phase, progress = 0, streakAmt = 0) {
      if (!this.enabled || !this.synthReady || !this.nodes || !this.ctx || this.ctx.state !== 'running') return;
      try {
        const n = this.nodes;
        const now = this.ctx.currentTime;
        const active = phase && phase !== 'idle';
        if (!active) {
          if (this._warpActive) {
            n.warpGain.gain.setTargetAtTime(0.0001, now, 0.12);
            this._warpActive = false;
          }
          return;
        }
        this._warpActive = true;
        const p = Math.max(0, Math.min(1, progress || 0));
        const s = Math.max(0, Math.min(1, streakAmt || 0));
        let baseHz = 55, filtHz = 240, lvl = 0.04;
        if (phase === 'charge' || phase === 'slew' || phase === 'accel' || phase === 'depart') {
          baseHz = 52 + p * 98 + s * 28;
          filtHz = 210 + p * 920 + s * 320;
          lvl = 0.032 + p * 0.068;
        } else if (phase === 'cruise') {
          baseHz = 135 + Math.sin(p * Math.PI) * 48 + s * 32;
          filtHz = 780 + Math.sin(p * Math.PI) * 580 + s * 240;
          lvl = 0.075 + s * 0.032;
        } else { // 'decel' / arrival glide
          baseHz = 152 - p * 96;
          filtHz = 1120 - p * 860;
          lvl = Math.max(0.0005, (1.0 - p) * 0.082);
        }
        n.warpOsc1.frequency.setTargetAtTime(Math.max(38, baseHz), now, 0.045);
        n.warpOsc2.frequency.setTargetAtTime(Math.max(57, baseHz * (1.498 + s * 0.502)), now, 0.055);
        n.warpFilt.frequency.setTargetAtTime(Math.max(140, filtHz), now, 0.050);
        n.warpFilt.Q.setTargetAtTime(1.8 + s * 1.4, now, 0.065);
        n.warpGain.gain.setTargetAtTime(Math.min(0.11, lvl), now, 0.055);
      } catch (_) {}
    }

    // ---- Continuous Glued Starship Synthesizer Modulation + 5 Per-Maneuver Signatures ----
    updateFlightSynth(dt, st, throttleDeltaOpt, rollRateOpt, yawRateOpt, pitchRateOpt) {
      if (!this.enabled || !this.synthReady || !this.nodes || !this.ctx || this.ctx.state !== 'running') return;
      // Throttle continuous 60-param setTargetAtTime modulation to ~28 Hz (params already use 42-110ms smoothing!)
      this._synthAccum = (this._synthAccum || 0) + (dt || 0.016);
      const spdCheck = Math.max(0, st.speedMph || 0);
      const bigStep = Math.abs(spdCheck - (this.prevSpeed || 0)) > Math.max(35, spdCheck * 0.18);
      if (this._synthAccum < 0.035 && !bigStep && !this._flightSilenced) return;
      const effDt = Math.max(0.016, this._synthAccum);
      this._synthAccum = 0;
      try {
        this._flightSilenced = false;
        const n = this.nodes;
        const now = this.ctx.currentTime;
        const spd = spdCheck;
        const logSpd = Math.log2(Math.max(1, spd));
        const effRho = Math.max(0, st.rho || 0);
        // Soft-saturating physical atmosphere blend: 0 on Moon/Mercury, ~0.043 on Mars, ~0.93 on Earth, 1.0 on Venus!
        const inAtmo = 1.0 - Math.exp(-effRho * 2.2);
        const inSpace = 1.0 - inAtmo;
        const bodyKind = st.bodyKind || 'terrestrial';
        const baseTempK = st.baseTempK || 288;
        const isStar = bodyKind === 'star';
        const isGiant = bodyKind === 'gas' || bodyKind === 'ice';
        const isThinAir = bodyKind === 'terrestrial' && effRho > 0.0005 && effRho < 0.08;
        const isDenseWorld = effRho > 1.8 || isGiant;
        const heat = Math.max(0, Math.min(1, st.heat || 0));
        const gLoad = Math.max(0, st.gLoad || 1);
        const throttleDelta = Math.max(-1, Math.min(1, throttleDeltaOpt !== undefined ? throttleDeltaOpt : (st.throttleDelta || 0)));
        const rollRate  = rollRateOpt  !== undefined ? rollRateOpt  : (st.rollRate  || 0);
        const yawRate   = yawRateOpt   !== undefined ? yawRateOpt   : (st.yawRate   || 0);
        const pitchRate = pitchRateOpt !== undefined ? pitchRateOpt : (st.pitchRate || 0);
        const turnMag = Math.min(1.4, Math.abs(pitchRate) * 0.72 + Math.abs(yawRate) * 0.62 + Math.abs(rollRate) * 0.50);
        const accel = (spd - this.prevSpeed) / Math.max(0.016, effDt);
        this.prevSpeed = spd;
        const accelNorm = Math.max(-1, Math.min(1, accel / Math.max(85, spd * 0.65 + 45)));

        // Virtual 6-Gear Transmission across atmospheric & supersonic regimes
        let gear = 0, rpm = 0.08;
        if (spd > 6) {
          const gFloat = Math.max(0, Math.min(6.4, (logSpd - 2.6) * 0.68));
          gear = Math.min(6, Math.floor(gFloat) + 1);
          rpm = Math.max(0.15, Math.min(1.0, gFloat - Math.floor(gFloat)));
          if (gear >= 6) rpm = Math.min(1.0, 0.35 + (logSpd - 11.4) * 0.06);
        } else if (st.takeoffSpool > 0.02) {
          rpm = 0.14 + st.takeoffSpool * 0.68;
        }

        // Glued DSG / starship gear-shift with brief 55ms torque-cut & unified exhaust burble!
        if (gear !== this.prevGear && now - this.lastShiftT > 0.34 && (gear > 0 || this.prevGear > 1)) {
          const dir = gear > this.prevGear ? 1 : -1;
          this.triggerGearShift(dir, inAtmo);
          this.shiftEnv = dir > 0 ? -0.15 : 0.13;
          this.shiftCut = dir > 0 ? 0.42 : 0.20;
          this.lastShiftT = now;
        }
        this.prevGear = gear;
        this.shiftEnv *= Math.exp(-effDt * 6.5);
        this.shiftCut *= Math.exp(-effDt * 16.0);

        // Subtle dual-regime shockwave boom every 5 doublings of speed (32, 1024, 32768, 1M, 33M mph) with downward hysteresis!
        const speedTier = spd >= 2 ? Math.floor(logSpd / 5.0) : 0;
        if (speedTier > this.prevSpeedTier) {
          if (now - this.lastBoomT > 0.45) {
            this.playSpeedShockBoom(speedTier, inAtmo, bodyKind);
            this.lastBoomT = now;
          }
          this.prevSpeedTier = speedTier;
        } else if (speedTier < this.prevSpeedTier && logSpd < (this.prevSpeedTier * 5.0) - 0.85) {
          this.prevSpeedTier = speedTier;
        }

        // Signed Per-Maneuver Envelopes (completely silent/settled at steady straight cruise!)
        const thCmd = Math.max(-1, Math.min(1, throttleDelta + accelNorm * 0.45 - this.shiftEnv * 1.6));
        const thUp = Math.max(0, thCmd);
        const thDown = (spd > 2 || throttleDelta < -0.15) ? Math.max(0, -thCmd) : 0;
        const rollMag = Math.min(1.0, Math.abs(rollRate) / 1.85);
        const yawMag  = Math.min(1.0, Math.abs(yawRate) / 1.15);
        const pitchUp   = Math.min(1.0, Math.max(0, pitchRate / 1.25));
        const pitchDown = Math.min(1.0, Math.max(0, -pitchRate / 1.25));

        // Progressive sporty intensity curve across speed regimes (keeps building as you rev up!)
        const speedIntensity = Math.min(1.0, Math.max(0, (logSpd - 2.0) / 14.0));

        // Deeper Baritone Sebulba / Igor's Theme / Exotic Supercar fundamental (44 Hz velvety chug -> 112 Hz snarl!)
        const gearBase = 44 + gear * 4.9;
        const bankLoad = Math.abs(st.bankRad || 0) * Math.min(1, spd / 260) * inAtmo;
        const strain = Math.min(1.15, Math.max(0, accelNorm * 0.65) + thUp * 0.38 + bankLoad * 0.72 + turnMag * 0.34 + Math.max(0, gLoad - 1.12) * 0.20 + (st.takeoffSpool || 0) * 0.62 + speedIntensity * 0.28);
        const decelDrop = 1.0 - (thDown > 0.15 && spd > 12 ? thDown * 0.085 : 0);
        const pitchBend = (1.0 + pitchUp * 0.032 - pitchDown * 0.012) * decelDrop;
        const f0 = Math.max(36, (gearBase + rpm * 31 + strain * 8.5 + speedIntensity * 11.5) * (1 + this.shiftEnv) * pitchBend);

        // Split-Band Zero-IMD Voicing: clean mono sub-bass + warm saturated mid-harmonics + glassy post-shaper space chords!
        n.oscSub.frequency.setTargetAtTime(f0 * 0.75, now, 0.048);
        n.oscDeepSub.frequency.setTargetAtTime(Math.max(28, f0 * 0.50), now, 0.065);
        n.oscIgorSaw.frequency.setTargetAtTime(Math.max(26, f0 * 0.50), now, 0.055);
        n.gIgorSaw.gain.setTargetAtTime(0.11 + Math.min(0.08, thUp * 0.05 + strain * 0.04 + inSpace * 0.04), now, 0.075);
        n.oscExoticHi.frequency.setTargetAtTime(f0 * (2.004 + thUp * 0.004), now, 0.042);
        const exoticLvl = Math.min(0.11, Math.pow(rpm, 1.6) * (0.35 + 0.65 * thUp) * 0.12 * (0.30 + inAtmo * 0.70));
        n.gExoticHi.gain.setTargetAtTime(Math.max(0.0001, exoticLvl), now, 0.050);

        n.oscRoot.frequency.setTargetAtTime(f0, now, 0.042);
        n.oscDetune.frequency.setTargetAtTime(f0 * (1.0045 + strain * 0.003 + pitchUp * 0.0035), now, 0.048);
        n.oscFiveCyl.frequency.setTargetAtTime(f0 * (1.251 + turnMag * 0.004), now, 0.048);
        n.gFiveCyl.gain.setTargetAtTime(0.14 * (0.45 + inAtmo * 0.55), now, 0.09);
        n.oscFifth.frequency.setTargetAtTime(f0 * (1.498 + turnMag * 0.005 + pitchUp * 0.004), now, 0.048);

        // Glassy post-shaper starship hull chords (whisper-subtle in atmo -> lush Millennium Falcon harmonic bed in vacuum!)
        n.oscChordA.frequency.setTargetAtTime(f0 * (1.50 + inSpace * 0.50 + pitchDown * 0.03), now, 0.10);
        n.oscChordB.frequency.setTargetAtTime(f0 * (2.00 + inSpace * 0.25 + pitchDown * 0.02), now, 0.11);
        n.gChordA.gain.setTargetAtTime(0.03 + inSpace * 0.11 + bankLoad * 0.025 + pitchDown * 0.025, now, 0.09);
        n.gChordB.gain.setTargetAtTime(0.02 + inSpace * 0.07 + turnMag * 0.02 + pitchDown * 0.02, now, 0.09);

        // Balanced Hull Body & Midrange Growl EQ (max +3.3 dB / +2.6 dB -> zero mud or compressor pinning!)
        n.bodyEQ.gain.setTargetAtTime(1.6 + pitchUp * 0.9 - pitchDown * 0.8 + inSpace * 0.8, now, 0.065);
        n.growlEQ.gain.setTargetAtTime(1.2 + thUp * 1.4 - thDown * 0.8, now, 0.055);

        // Silky 24 dB/oct Analog Filter Sweep (smooth Q <= 1.45 -> zero honky formant peaks!)
        const throttleCutBias = thUp * 180 - thDown * 110;
        const denseDark = isDenseWorld ? 0.86 : 1.0;
        const spaceCut = 175 + speedIntensity * 105 + thUp * 70 - thDown * 30;
        const atmoCut  = 175 + rpm * 310 + strain * 210 + speedIntensity * 200 + turnMag * 70 + throttleCutBias;
        const cut1 = (inSpace * spaceCut + inAtmo * atmoCut) * denseDark;
        const safeCut = Math.max(125, Math.min(1280, cut1));
        n.engineLP1.frequency.setTargetAtTime(safeCut, now, 0.045);
        n.engineLP1.Q.setTargetAtTime(0.78 + thUp * 0.32 + turnMag * 0.20 + bankLoad * 0.15, now, 0.065);
        n.engineLP2.frequency.setTargetAtTime(safeCut * 1.65, now, 0.055);

        // Non-Looping Tri-LFO Sebulba Cam-Lobe Cylinder Chug + Irrational Organic Drift (clamped to prevent filter slams!)
        const chugHz = 4.4 + rpm * 10.5 + gear * 1.15;
        n.chugLfo.frequency.setTargetAtTime(chugHz, now, 0.052);
        const lowSpdChug = 0.54 + (1.0 - Math.min(1.0, spd / 950)) * 0.58;
        const chugDepth = (1.0 - inSpace * 0.52) * lowSpdChug;
        const chugDepthClamped = Math.min(1.0, chugDepth);
        const chugFiltMod = Math.min(safeCut * 0.28, 72 * chugDepthClamped * (0.62 + rpm * 0.38));
        n.lfoFilterGain.gain.setTargetAtTime(chugFiltMod, now, 0.055);
        n.lfoAmpGain.gain.setTargetAtTime(0.11 * chugDepthClamped, now, 0.055);
        n.lfoPitchGain.gain.setTargetAtTime(13.0 * chugDepthClamped * (0.65 + thUp * 0.35), now, 0.055);
        n.driftChugGain.gain.setTargetAtTime(chugHz * 0.10, now, 0.08);
        n.driftFiltGain.gain.setTargetAtTime(Math.min(safeCut * 0.10, 20.0), now, 0.08);
        n.chugVca.gain.setTargetAtTime(Math.max(0.32, (0.86 + speedIntensity * 0.08) * (1 - this.shiftCut)), now, 0.024);

        // Slow breathing uneven cam lope at idle & cruise
        const lopeAmt = (1.0 - inSpace * 0.65) * (1.0 - Math.min(0.75, speedIntensity * 0.9));
        n.lopeLfo.frequency.setTargetAtTime(1.65 + rpm * 2.4 + gear * 0.25, now, 0.08);
        const lopeFiltMod = Math.min(safeCut * 0.10, 20 * lopeAmt);
        n.lopeFilterGain.gain.setTargetAtTime(lopeFiltMod, now, 0.08);
        n.lopeAmpGain.gain.setTargetAtTime(0.04 * lopeAmt, now, 0.08);

        // Calibrated pre-shaper headroom (0.52..0.84 -> musical warm knee, zero rail clipping!) + tactile exhaust puff
        n.engineMix.gain.setTargetAtTime(0.52 + rpm * 0.10 + strain * 0.09 + thUp * 0.07 + speedIntensity * 0.06, now, 0.055);
        n.gritFilter.frequency.setTargetAtTime(190 + rpm * 270 + strain * 185 + speedIntensity * 125, now, 0.055);
        const gritBase = (0.11 + rpm * 0.07 + strain * 0.08 + speedIntensity * 0.04) * (0.30 + inAtmo * 0.70);
        n.gritVca.gain.setTargetAtTime(gritBase, now, 0.055);
        n.lfoGritGain.gain.setTargetAtTime(gritBase * 0.65 * chugDepthClamped, now, 0.055);

        // Centered Stereo Turn Imaging on Main Engine Bus (±0.14 keeps sub-bass anchored!)
        if (n.panner) {
          const pan = Math.max(-0.14, Math.min(0.14, -yawRate * 0.09 + rollRate * 0.05));
          n.panner.pan.setTargetAtTime(pan, now, 0.08);
        }

        // Deep Baritone Turbine / Magnetic-Drive Strain Overtone (post-shaper, clean headroom!)
        const strainFreq = 112 + f0 * 1.45 + strain * 145 + speedIntensity * 105 + (st.takeoffSpool || 0) * 95;
        n.strainOsc.frequency.setTargetAtTime(strainFreq, now, 0.065);
        n.strainLP.frequency.setTargetAtTime(strainFreq * 1.12, now, 0.065);
        n.strainGain.gain.setTargetAtTime(Math.min(0.09, (strain * 0.068 + speedIntensity * 0.022) * (0.42 + inAtmo * 0.58)), now, 0.075);

        // ---- 5 Distinct Per-Maneuver Signature Buses (Silent at steady cruise!) ----
        // 1. Speed Up: Sporty Intake Valve Opening & Induction / Turbo Spool Overtone
        const intakeActive = thUp > 0.015;
        const intakeOscHz = f0 * 3.0 + thUp * 165 + speedIntensity * 75;
        n.intakeOsc.frequency.setTargetAtTime(intakeOscHz, now, 0.045);
        n.intakeFilt.frequency.setTargetAtTime(380 + thUp * 640 + speedIntensity * 240, now, 0.045);
        n.intakeGain.gain.setTargetAtTime(intakeActive ? Math.min(0.072, thUp * 0.062 * (0.50 + inAtmo * 0.50)) : 0.0001, now, 0.045);
        n.intakeAirFilt.frequency.setTargetAtTime(960 + thUp * 1150, now, 0.050);
        n.intakeAirGain.gain.setTargetAtTime(intakeActive ? Math.min(0.048, thUp * 0.042 * inAtmo) : 0.0001, now, 0.050);

        // 2. Speed Down: Irregular Supercar Overrun Crackle/Burble (13-23 Hz, trimmed so shaper never clips!) + Retro-Brake Sigh
        const decelActive = thDown > 0.10 && spd > 6;
        n.burbleOsc.frequency.setTargetAtTime(Math.max(34, f0 * 0.94), now, 0.045);
        n.burbleLP.frequency.setTargetAtTime(340 + thDown * 260, now, 0.045);
        n.burbleLfo.frequency.setTargetAtTime(15.5 + thDown * 5.0, now, 0.050);
        const burbleBase = decelActive ? Math.min(0.14, thDown * 0.13 * (0.48 + inAtmo * 0.52)) : 0.0001;
        n.burbleVca.gain.setTargetAtTime(burbleBase, now, 0.038);
        n.burbleLfoGain.gain.setTargetAtTime(decelActive ? burbleBase * 0.65 : 0.0001, now, 0.038);
        n.brakeFilt.frequency.setTargetAtTime(540 - thDown * 220, now, 0.055);
        n.brakeFilt.Q.setTargetAtTime(1.1 + inSpace * 1.5, now, 0.065);
        n.brakeGain.gain.setTargetAtTime(thDown > 0.02 && spd > 2 ? Math.min(0.072, thDown * 0.064 * (0.40 + inAtmo * 0.60)) : 0.0001, now, 0.050);

        // Hull-Conducted Solenoid Valve Thump on RCS Axis Onset Edges (Roll / Yaw / Pitch — audible in vacuum too!)
        const pitchMag = Math.max(pitchUp, pitchDown);
        if (rollMag > 0.14 && this._prevRollMag <= 0.06) {
          this.triggerRcsValve(Math.max(-0.68, Math.min(0.68, rollRate * 0.45)), 0.85);
        } else if (yawMag > 0.14 && this._prevYawMag <= 0.06) {
          this.triggerRcsValve(Math.max(-0.45, Math.min(0.45, -yawRate * 0.40)), 0.72);
        } else if (pitchMag > 0.16 && this._prevPitchMag <= 0.06) {
          this.triggerRcsValve(0, 0.65);
        }
        this._prevRollMag = rollMag;
        this._prevYawMag = yawMag;
        this._prevPitchMag = pitchMag;

        // 3. Stereo Cold-Gas Roll Jets (Pressurized Nozzle Hiss + Low Pneumatic Valve Body, ±0.68 Stereo!)
        const rollActive = rollMag > 0.015;
        n.rollBP.frequency.setTargetAtTime(2100 + rollMag * 1100, now, 0.038);
        n.rollBP.Q.setTargetAtTime(1.65 + inSpace * 0.45, now, 0.055);
        n.rollGain.gain.setTargetAtTime(rollActive ? Math.min(0.115, rollMag * 0.11) : 0.0001, now, 0.032);
        if (n.rollPanner) {
          const rollPan = Math.max(-0.68, Math.min(0.68, rollRate * 0.42));
          n.rollPanner.pan.setTargetAtTime(rollPan, now, 0.038);
        }

        // 4. Stereo Cold-Gas RCS Yaw Thrusters (A/D, ±0.45 Stereo!)
        const yawActive = yawMag > 0.015;
        n.yawVaneBP.frequency.setTargetAtTime(2150 + yawMag * 480, now, 0.042);
        n.yawLP.frequency.setTargetAtTime(200 + yawMag * 95, now, 0.045);
        n.yawGain.gain.setTargetAtTime(yawActive ? Math.min(0.088, yawMag * 0.082) : 0.0001, now, 0.035);
        if (n.yawPanner) {
          const yawPan = Math.max(-0.45, Math.min(0.45, -yawRate * 0.40));
          n.yawPanner.pan.setTargetAtTime(yawPan, now, 0.040);
        }

        // 5. Pitch Up / Down: RCS Pitch Thruster Nozzle + Signed G-Load Hull Pressure (Pull-Up) vs Airy Canopy Lift (Pitch-Down)
        const pUpActive = pitchUp > 0.015;
        const pDownActive = pitchDown > 0.015;
        if (pUpActive && pitchUp >= pitchDown) {
          n.pitchSubOsc.frequency.setTargetAtTime(52 + pitchUp * 24, now, 0.050);
          n.pitchSubGain.gain.setTargetAtTime(Math.min(0.090, pitchUp * 0.080), now, 0.048);
          n.pitchAirFilt.frequency.setTargetAtTime(1600 + pitchUp * 380, now, 0.045);
          n.pitchAirFilt.Q.setTargetAtTime(1.85, now, 0.055);
          n.pitchAirGain.gain.setTargetAtTime(Math.min(0.058, pitchUp * 0.052), now, 0.040);
        } else if (pDownActive) {
          n.pitchSubOsc.frequency.setTargetAtTime(92 + pitchDown * 30, now, 0.050);
          n.pitchSubGain.gain.setTargetAtTime(Math.min(0.024, pitchDown * 0.022), now, 0.052);
          n.pitchAirFilt.frequency.setTargetAtTime(2650 + pitchDown * 420, now, 0.045);
          n.pitchAirFilt.Q.setTargetAtTime(1.95, now, 0.055);
          n.pitchAirGain.gain.setTargetAtTime(Math.min(0.052, pitchDown * 0.046), now, 0.040);
        } else {
          n.pitchSubGain.gain.setTargetAtTime(0.0001, now, 0.050);
          n.pitchAirGain.gain.setTargetAtTime(0.0001, now, 0.045);
        }

        // Minor Atmospheric Airflow Strictly Vacuum-Gated (atmoMask = 0 when rho <= 0.005!) + Mars Dust / Solar Corona Bed
        const qPa = Math.max(0, st.qPa || 0);
        const atmoMask = effRho > 0.005 ? smoothstepCPU(0.005, 0.045, effRho) : 0.0;
        let airLvl = 0.0001;
        let airFreq = 220;
        let airQ = 0.75;
        if (isStar) {
          const prox = Math.max(0.28, Math.min(1.0, heat * 0.85 + inAtmo * 1.4 + 0.25));
          airLvl = Math.min(0.22, 0.090 + prox * 0.12 + Math.min(0.035, spd / 24000));
          airFreq = 105 + prox * 115 + Math.min(120, spd * 0.015);
          airQ = 0.55;
        } else if (isThinAir && atmoMask > 0.001) {
          airLvl = Math.min(0.095, atmoMask * (Math.log1p(qPa / 2400) * 0.045 + Math.min(1, spd / 720) * 0.042 + bankLoad * 0.025));
          airFreq = 480 + Math.min(580, qPa * 0.03 + spd * 0.32) + bankLoad * 120;
          airQ = 1.45;
        } else if (atmoMask > 0.001) {
          const denseBoost = isDenseWorld ? 1.18 : 1.0;
          const baseAir = Math.log1p(qPa / 2800) * 0.062 + Math.min(1, spd / 900) * 0.052 + bankLoad * 0.036 + (st.cloudFog || 0) * 0.052;
          airLvl = atmoMask * Math.min(0.16 * denseBoost, baseAir * denseBoost);
          airFreq = isDenseWorld
            ? (185 + Math.min(340, qPa * 0.012 + spd * 0.18) + bankLoad * 75)
            : (340 + Math.min(810, qPa * 0.025 + spd * 0.38) + bankLoad * 95);
          airQ = isDenseWorld ? 0.62 : 0.70;
        }
        n.airFilter.frequency.setTargetAtTime(airFreq, now, 0.085);
        n.airFilter.Q.setTargetAtTime(airQ, now, 0.085);
        n.airGain.gain.setTargetAtTime(Math.max(0.0001, airLvl), now, 0.085);

        // Warm Ceramic Thermal Hull Crackle (reentry heat + Venus 737K ambient tick + Sun magnetic crackle bed!)
        const ambientHeat = isStar
          ? Math.max(heat, 0.42 + inAtmo * 0.35)
          : (baseTempK >= 650 && inAtmo > 0.15 ? Math.max(heat, 0.14 * inAtmo) : heat);
        const heatLvl = ambientHeat > 0.03 ? Math.min(0.19, Math.pow(ambientHeat, 0.85) * 0.16) : 0.0001;
        n.crackleFilter.frequency.setTargetAtTime((isStar ? 820 : 1050) + ambientHeat * 850, now, 0.09);
        n.crackleGain.gain.setTargetAtTime(heatLvl, now, 0.09);

        // Balanced Master Flight Mix (10+ dB clean headroom so glueComp breathes at 0-2 dB GR and impacts hit hard!)
        const busTarget = st.state === 'landed'
          ? (0.48 + (st.takeoffSpool || 0) * 0.28)
          : (0.66 + inAtmo * 0.08 + strain * 0.10 + speedIntensity * 0.08);
        n.flightBus.gain.setTargetAtTime(busTarget, now, 0.08);
      } catch (_) {}
    }

    // Dual-Regime Speed Barrier Boom every 5 doublings (32, 1024, 32768, 1M, 33M mph!):
    // Atmosphere -> N-wave double-thump + silky pressure hiss | Vacuum -> hull-conducted magnetic/warp pulse (zero air hiss!)
    playSpeedShockBoom(tier = 1, inAtmo = 1.0, bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const depth = Math.min(1.0, 0.55 + Math.min(6, tier) * 0.09);
        const startHz = Math.max(46, 90 - tier * 4);

        if (inAtmo > 0.25) {
          // 1. Atmospheric N-Wave Double-Thump (0 ms primary + 65 ms trailing pressure wave + laptop-audible 140->46 Hz triangle punch!)
          const osc1 = ctx.createOscillator();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(startHz, now);
          osc1.frequency.exponentialRampToValueAtTime(26, now + 0.28);
          const g1 = ctx.createGain();
          g1.gain.setValueAtTime(0.0008, now);
          g1.gain.linearRampToValueAtTime(0.165 * depth, now + 0.015);
          g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
          osc1.connect(g1).connect(this.nodes.master);
          g1.connect(this.nodes.cabinReverb);
          osc1.start(now); osc1.stop(now + 0.36);
          this._autoDisconnect(osc1, g1);

          const p1 = ctx.createOscillator();
          p1.type = 'triangle';
          p1.frequency.setValueAtTime(140, now);
          p1.frequency.exponentialRampToValueAtTime(46, now + 0.22);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(290, now);
          pFlt.frequency.exponentialRampToValueAtTime(95, now + 0.22);
          const pg1 = ctx.createGain();
          pg1.gain.setValueAtTime(0.0008, now);
          pg1.gain.linearRampToValueAtTime(0.11 * depth, now + 0.008);
          pg1.gain.exponentialRampToValueAtTime(0.0008, now + 0.25);
          p1.connect(pFlt).connect(pg1).connect(this.nodes.master);
          pg1.connect(this.nodes.cabinReverb);
          p1.start(now); p1.stop(now + 0.27);
          this._autoDisconnect(p1, pFlt, pg1);

          const t2 = now + 0.065;
          const osc2 = ctx.createOscillator();
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(Math.max(38, startHz * 0.85), t2);
          osc2.frequency.exponentialRampToValueAtTime(22, t2 + 0.28);
          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.0008, t2);
          g2.gain.linearRampToValueAtTime(0.115 * depth, t2 + 0.018);
          g2.gain.exponentialRampToValueAtTime(0.0008, t2 + 0.32);
          osc2.connect(g2).connect(this.nodes.master);
          g2.connect(this.nodes.cabinReverb);
          osc2.start(t2); osc2.stop(t2 + 0.34);
          this._autoDisconnect(osc2, g2);

          if (this.noiseBuf) {
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(bodyKind === 'gas' || bodyKind === 'ice' ? 195 : 245, now);
            flt.frequency.exponentialRampToValueAtTime(48, now + 0.36);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime(0.125 * depth * inAtmo, now + 0.022);
            ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.40);
            src.connect(flt).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            src.start(now); src.stop(now + 0.42);
            this._autoDisconnect(src, flt, ng);
          }

          // Subtle silky aerodynamic pressure hiss scaled strictly by inAtmo
          if (this.hissBuf) {
            const hSrc = ctx.createBufferSource();
            hSrc.buffer = this.hissBuf;
            const hFlt = ctx.createBiquadFilter();
            hFlt.type = 'bandpass';
            hFlt.frequency.setValueAtTime(2250, now);
            hFlt.frequency.exponentialRampToValueAtTime(860, now + 0.48);
            hFlt.Q.value = 0.78;
            const hg = ctx.createGain();
            hg.gain.setValueAtTime(0.0005, now);
            hg.gain.linearRampToValueAtTime(0.062 * depth * inAtmo, now + 0.036);
            hg.gain.exponentialRampToValueAtTime(0.0004, now + 0.52);
            hSrc.connect(hFlt).connect(hg).connect(this.nodes.master);
            hg.connect(this.nodes.cabinReverb);
            hSrc.start(now); hSrc.stop(now + 0.55);
            this._autoDisconnect(hSrc, hFlt, hg);
          }
        } else {
          // 2. Vacuum / Deep-Space Hull-Conducted Magnetic / Warp Field Pulse (ZERO external air hiss!)
          const oscA = ctx.createOscillator();
          oscA.type = 'triangle';
          oscA.frequency.setValueAtTime(48, now);
          oscA.frequency.exponentialRampToValueAtTime(68, now + 0.08);
          oscA.frequency.exponentialRampToValueAtTime(28, now + 0.42);
          const gA = ctx.createGain();
          gA.gain.setValueAtTime(0.0008, now);
          gA.gain.linearRampToValueAtTime(0.135 * depth, now + 0.030);
          gA.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);
          oscA.connect(gA).connect(this.nodes.master);
          gA.connect(this.nodes.cabinReverb);
          oscA.start(now); oscA.stop(now + 0.48);
          this._autoDisconnect(oscA, gA);

          const oscB = ctx.createOscillator();
          oscB.type = 'sine';
          oscB.frequency.setValueAtTime(72, now);
          oscB.frequency.exponentialRampToValueAtTime(102, now + 0.09);
          oscB.frequency.exponentialRampToValueAtTime(42, now + 0.42);
          const gB = ctx.createGain();
          gB.gain.setValueAtTime(0.0008, now);
          gB.gain.linearRampToValueAtTime(0.082 * depth, now + 0.038);
          gB.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
          oscB.connect(gB).connect(this.nodes.master);
          gB.connect(this.nodes.cabinReverb);
          oscB.start(now); oscB.stop(now + 0.48);
          this._autoDisconnect(oscB, gB);

          if (this.noiseBuf) {
            const sSrc = ctx.createBufferSource();
            sSrc.buffer = this.noiseBuf;
            const sFlt = ctx.createBiquadFilter();
            sFlt.type = 'bandpass';
            sFlt.frequency.setValueAtTime(380, now);
            sFlt.frequency.exponentialRampToValueAtTime(165, now + 0.44);
            sFlt.Q.value = 4.2;
            const sg = ctx.createGain();
            sg.gain.setValueAtTime(0.0005, now);
            sg.gain.linearRampToValueAtTime(0.058 * depth, now + 0.040);
            sg.gain.exponentialRampToValueAtTime(0.0005, now + 0.46);
            sSrc.connect(sFlt).connect(sg).connect(this.nodes.cabinReverb);
            sSrc.start(now); sSrc.stop(now + 0.48);
            this._autoDisconnect(sSrc, sFlt, sg);
          }
        }
      } catch (_) {}
    }

    // Glued DSG / Starship Gear-Shift (routed straight through the SAME shaper & cabin EQ!)
    triggerGearShift(dir, inAtmo) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        // Warm low exhaust brap/pop inside the engine manifold (muted softly in pure vacuum)
        const pop = ctx.createOscillator();
        pop.type = 'triangle';
        pop.frequency.setValueAtTime(dir > 0 ? 115 : 88, now);
        pop.frequency.exponentialRampToValueAtTime(dir > 0 ? 54 : 44, now + 0.11);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.linearRampToValueAtTime(0.085 * (0.28 + inAtmo * 0.72), now + 0.014);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        pop.connect(pg).connect(this.nodes.flightBus);
        pop.start(now); pop.stop(now + 0.14);
        this._autoDisconnect(pop, pg);

        // Subtle soft wastegate intake sigh on upshift in atmosphere (strictly zero in vacuum!)
        if (dir > 0 && inAtmo > 0.15 && this.noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.setValueAtTime(680, now);
          flt.frequency.exponentialRampToValueAtTime(280, now + 0.15);
          flt.Q.value = 2.0;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.048 * inAtmo, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
          src.connect(flt).connect(g).connect(this.nodes.flightBus);
          src.start(now); src.stop(now + 0.18);
          this._autoDisconnect(src, flt, g);
        }
      } catch (_) {}
    }

    // Subtle glass-like cockpit telemetry chime for Strike Countdown (3, 2, 1, 0=INBOUND!)
    playCountdownTick(step) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const freq = step > 0 ? (step === 1 ? 660 : 520) : 390;
        osc.frequency.setValueAtTime(freq, now);
        if (step === 0) osc.frequency.exponentialRampToValueAtTime(260, now + 0.28);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(step === 0 ? 0.055 : 0.036, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, now + (step === 0 ? 0.30 : 0.16));
        osc.connect(g).connect(this.nodes.master);
        g.connect(this.nodes.cabinReverb);
        osc.start(now); osc.stop(now + 0.32);
        this._autoDisconnect(osc, g);
      } catch (_) {}
    }

    // Smooth 5ms linear attack ramp -> zero-click landing gear touchdown!
    playTouchdown(str = 0.5) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(74, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(0.08 * Math.max(0.3, Math.min(1.0, str)), now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(this.nodes.flightBus);
        osc.start(now); osc.stop(now + 0.18);
        this._autoDisconnect(osc, g);
      } catch (_) {}
    }

    // Warm VTOL ignition starter thump + 350ms turbine spool routed cleanly post-shaper into flightBus!
    playTakeoffIgnition() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(96, now);
        thump.frequency.exponentialRampToValueAtTime(42, now + 0.22);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.0008, now);
        tg.gain.linearRampToValueAtTime(0.11, now + 0.016);
        tg.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        thump.connect(tg).connect(this.nodes.flightBus);
        thump.start(now); thump.stop(now + 0.26);
        this._autoDisconnect(thump, tg);

        const spool = ctx.createOscillator();
        spool.type = 'triangle';
        spool.frequency.setValueAtTime(86, now);
        spool.frequency.exponentialRampToValueAtTime(210, now + 0.35);
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(180, now);
        flt.frequency.exponentialRampToValueAtTime(420, now + 0.35);
        flt.Q.value = 1.4;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.065, now + 0.08);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
        spool.connect(flt).connect(sg).connect(this.nodes.flightBus);
        spool.start(now); spool.stop(now + 0.40);
        this._autoDisconnect(spool, flt, sg);
      } catch (_) {}
    }

    // Crisp hull-conducted RCS solenoid valve thump + 45ms pressurized burst on roll/yaw/pitch onset (audible in vacuum too!)
    triggerRcsValve(pan = 0, amp = 0.75) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastValveT < 0.095) return;
        this._lastValveT = now;
        const a = Math.max(0.2, Math.min(1.0, amp));

        const out = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (out) {
          out.pan.value = Math.max(-0.75, Math.min(0.75, pan));
          out.connect(this.nodes.master);
          out.connect(this.nodes.cabinReverb);
        }
        const dest = out || this.nodes.master;

        // 32ms mechanical solenoid valve thump (135 -> 48 Hz)
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(135, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.032);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0008, now);
        og.gain.linearRampToValueAtTime(0.068 * a, now + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
        osc.connect(og).connect(dest);
        osc.start(now); osc.stop(now + 0.048);
        this._autoDisconnect(osc, og);

        // 45ms pressurized cold-gas nozzle puff
        if (this.hissBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.hissBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2800, now);
          bp.frequency.exponentialRampToValueAtTime(1650, now + 0.045);
          bp.Q.value = 1.6;
          const hg = ctx.createGain();
          hg.gain.setValueAtTime(0.0006, now);
          hg.gain.linearRampToValueAtTime(0.048 * a, now + 0.006);
          hg.gain.exponentialRampToValueAtTime(0.0006, now + 0.052);
          src.connect(bp).connect(hg).connect(dest);
          src.start(now); src.stop(now + 0.060);
          this._autoDisconnect(src, bp, hg, out);
        } else if (out) {
          setTimeout(() => { try { out.disconnect(); } catch (_) {} }, 90);
        }
      } catch (_) {}
    }

    // Soft upward thruster-cushion sweep when Terrain-Following Skim-Orbit engages (zero impact clunk!)
    playSkimSweep(urgency = 0.5) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastSkimT < 0.65) return;
        this._lastSkimT = now;
        const u = Math.max(0.25, Math.min(1.0, urgency || 0.5));

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(62, now);
        osc.frequency.exponentialRampToValueAtTime(98, now + 0.24);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0008, now);
        og.gain.linearRampToValueAtTime(0.055 * u, now + 0.045);
        og.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
        osc.connect(og).connect(this.nodes.flightBus);
        osc.start(now); osc.stop(now + 0.30);
        this._autoDisconnect(osc, og);

        if (this.hissBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.hissBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(340, now);
          bp.frequency.exponentialRampToValueAtTime(920, now + 0.24);
          bp.Q.value = 1.4;
          const hg = ctx.createGain();
          hg.gain.setValueAtTime(0.0006, now);
          hg.gain.linearRampToValueAtTime(0.036 * u, now + 0.040);
          hg.gain.exponentialRampToValueAtTime(0.0006, now + 0.26);
          src.connect(bp).connect(hg).connect(this.nodes.master);
          hg.connect(this.nodes.cabinReverb);
          src.start(now); src.stop(now + 0.28);
          this._autoDisconnect(src, bp, hg);
        }
      } catch (_) {}
    }

    // Interplanetary Warp Drop-Out / Planetary Arrival Resonant Chime!
    playWarpArrival(bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const isHeavy = bodyKind === 'star' || bodyKind === 'gas' || bodyKind === 'ice';
        const topHz = isHeavy ? 180 : 220;
        const endHz = isHeavy ? 44 : 55;

        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(topHz, now);
        osc1.frequency.exponentialRampToValueAtTime(endHz, now + 0.60);
        const g1 = ctx.createGain();
        g1.gain.setValueAtTime(0.0008, now);
        g1.gain.linearRampToValueAtTime(0.062, now + 0.028);
        g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.64);
        osc1.connect(g1).connect(this.nodes.master);
        g1.connect(this.nodes.cabinReverb);
        osc1.start(now); osc1.stop(now + 0.66);
        this._autoDisconnect(osc1, g1);

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(topHz * 1.498, now);
        osc2.frequency.exponentialRampToValueAtTime(endHz * 1.498, now + 0.56);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0008, now);
        g2.gain.linearRampToValueAtTime(0.036, now + 0.032);
        g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.60);
        osc2.connect(g2).connect(this.nodes.master);
        g2.connect(this.nodes.cabinReverb);
        osc2.start(now); osc2.stop(now + 0.62);
        this._autoDisconnect(osc2, g2);

        if (this.hissBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.hissBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.setValueAtTime(1600, now);
          flt.frequency.exponentialRampToValueAtTime(240, now + 0.62);
          flt.Q.value = 1.6;
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0005, now);
          sg.gain.linearRampToValueAtTime(0.030, now + 0.04);
          sg.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
          src.connect(flt).connect(sg).connect(this.nodes.master);
          sg.connect(this.nodes.cabinReverb);
          src.start(now); src.stop(now + 0.68);
          this._autoDisconnect(src, flt, sg);
        }
      } catch (_) {}
    }

    // Transonic Mach-1 boom (suppressed within 1.2s of a 5-doubling speed shockwave to prevent double-fire!)
    playSonicBoom() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this.lastBoomT < 1.2) return;
        this.lastBoomT = now;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(30, now + 0.28);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.185, now + 0.016);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.connect(g).connect(this.nodes.master);
        g.connect(this.nodes.cabinReverb);
        osc.start(now); osc.stop(now + 0.34);
        this._autoDisconnect(osc, g);

        const punch = ctx.createOscillator();
        punch.type = 'triangle';
        punch.frequency.setValueAtTime(140, now);
        punch.frequency.exponentialRampToValueAtTime(46, now + 0.22);
        const pFlt = ctx.createBiquadFilter();
        pFlt.type = 'lowpass';
        pFlt.frequency.setValueAtTime(280, now);
        pFlt.frequency.exponentialRampToValueAtTime(95, now + 0.22);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.0008, now);
        pg.gain.linearRampToValueAtTime(0.11, now + 0.008);
        pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        punch.connect(pFlt).connect(pg).connect(this.nodes.master);
        pg.connect(this.nodes.cabinReverb);
        punch.start(now); punch.stop(now + 0.26);
        this._autoDisconnect(punch, pFlt, pg);
      } catch (_) {}
    }

    // Scale-Accurate 4-Layer Visceral Impact Acoustics (laptop-audible chest punch + sub boom + crack + rolling rumble!)
    // Accepts (logE, { isVacuum, isOcean, isAirburst, distScale }) OR legacy (0..1 float)!
    playImpact(val, opts = null) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastImpactT < 0.045) return;
        this._lastImpactT = now;
        let logE, o;
        if (opts === null && typeof val === 'number' && val <= 1.05) {
          logE = 8.0 + Math.max(0, Math.min(1, val)) * 20.0;
          o = { distScale: Math.max(0.25, Math.min(1.0, val)) };
        } else {
          logE = Number.isFinite(val) ? val : 15;
          o = opts || {};
        }
        const isVacuum = !!o.isVacuum;
        const isOcean = !!o.isOcean;
        const isAirburst = !!o.isAirburst;
        const distScale = Math.max(0.25, Math.min(1.0, o.distScale !== undefined ? o.distScale : 1.0));

        if (logE < 10.0) {
          // Tier 1 (1 cm - 1 m Pebble / Meteorite): crisp punchy impact thud + crackle (audible on laptops, ZERO 2.5s nuke rumble!)
          const scale01 = Math.max(0.20, Math.min(1.0, (logE - 3.5) / 6.5));
          const punch = ctx.createOscillator();
          punch.type = 'triangle';
          punch.frequency.setValueAtTime(260 - scale01 * 45, now);
          punch.frequency.exponentialRampToValueAtTime(78, now + 0.11);
          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0005, now);
          pg.gain.linearRampToValueAtTime((0.11 + scale01 * 0.09) * distScale, now + 0.003);
          pg.gain.exponentialRampToValueAtTime(0.0005, now + 0.13);
          punch.connect(pg).connect(this.nodes.master);
          pg.connect(this.nodes.cabinReverb);
          punch.start(now); punch.stop(now + 0.15);
          this._autoDisconnect(punch, pg);

          const sub = ctx.createOscillator();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(110, now);
          sub.frequency.exponentialRampToValueAtTime(46, now + 0.14);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0005, now);
          sg.gain.linearRampToValueAtTime((0.09 + scale01 * 0.07) * distScale, now + 0.005);
          sg.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
          sub.connect(sg).connect(this.nodes.master);
          sg.connect(this.nodes.cabinReverb);
          sub.start(now); sub.stop(now + 0.18);
          this._autoDisconnect(sub, sg);

          if (this.crackleBuf) {
            const src = ctx.createBufferSource();
            src.buffer = this.crackleBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'bandpass';
            flt.frequency.setValueAtTime(1500, now);
            flt.frequency.exponentialRampToValueAtTime(520, now + 0.12);
            flt.Q.value = 1.1;
            const cg = ctx.createGain();
            cg.gain.setValueAtTime(0.0005, now);
            cg.gain.linearRampToValueAtTime((0.09 * scale01) * distScale * (isVacuum ? 0.60 : 1.0), now + 0.004);
            cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
            src.connect(flt).connect(cg).connect(this.nodes.master);
            src.start(now); src.stop(now + 0.16);
            this._autoDisconnect(src, flt, cg);
          }
        } else if (logE < 18.0 || isAirburst) {
          // Tier 2 (10 m - 1 km Regional / Tunguska / Airburst): 4-layer chest-punch + sub boom + shock crack + rolling thunder!
          const t = Math.max(0, Math.min(1, (logE - 10.0) / 8.0));
          const vacScale = isVacuum ? 0.76 : 1.0;
          const dur = 0.95 + t * 0.65;
          this._duckFlightForImpact(0.18 + t * 0.14, 0.09, 0.28);

          // Layer 1: Deep Sub Boom
          const sub = ctx.createOscillator();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(82 - t * 16, now);
          sub.frequency.exponentialRampToValueAtTime(28, now + dur);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0008, now);
          sg.gain.linearRampToValueAtTime((0.20 + t * 0.14) * distScale * vacScale, now + 0.012);
          sg.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.10);
          sub.connect(sg).connect(this.nodes.master);
          sg.connect(this.nodes.cabinReverb);
          sub.start(now); sub.stop(now + dur + 0.14);
          this._autoDisconnect(sub, sg);

          // Layer 2: Laptop/Phone-Audible Chest-Punch Triangle (185->54 Hz through warm LP!)
          const punch = ctx.createOscillator();
          punch.type = 'triangle';
          punch.frequency.setValueAtTime(185 - t * 30, now);
          punch.frequency.exponentialRampToValueAtTime(54 - t * 8, now + 0.42 + t * 0.18);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(320, now);
          pFlt.frequency.exponentialRampToValueAtTime(110, now + 0.45 + t * 0.18);
          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0008, now);
          pg.gain.linearRampToValueAtTime((0.20 + t * 0.12) * distScale * vacScale, now + 0.005);
          pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.50 + t * 0.22);
          punch.connect(pFlt).connect(pg).connect(this.nodes.master);
          pg.connect(this.nodes.cabinReverb);
          punch.start(now); punch.stop(now + 0.78);
          this._autoDisconnect(punch, pFlt, pg);

          // Layer 3: t=0 Transient Shock Crack (atmospheric hiss crack OR vacuum crust-fracture crack!)
          const crackBuf = isVacuum ? this.crackleBuf : this.hissBuf;
          if (crackBuf) {
            const hSrc = ctx.createBufferSource();
            hSrc.buffer = crackBuf;
            const hFlt = ctx.createBiquadFilter();
            hFlt.type = 'bandpass';
            hFlt.frequency.setValueAtTime(isVacuum ? 620 : (isAirburst ? 1800 : 1250), now);
            hFlt.frequency.exponentialRampToValueAtTime(isVacuum ? 160 : 260, now + 0.32);
            hFlt.Q.value = 0.95;
            const hg = ctx.createGain();
            hg.gain.setValueAtTime(0.0008, now);
            hg.gain.linearRampToValueAtTime((0.14 + t * 0.09) * distScale * (isVacuum ? 0.78 : 1.0), now + 0.005);
            hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
            hSrc.connect(hFlt).connect(hg).connect(this.nodes.master);
            hg.connect(this.nodes.cabinReverb);
            hSrc.start(now); hSrc.stop(now + 0.40);
            this._autoDisconnect(hSrc, hFlt, hg);
          }

          // Layer 4: Rolling Seismic / Thunder Body
          if (this.noiseBuf) {
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(isVacuum ? 185 : (280 + t * 60), now);
            flt.frequency.exponentialRampToValueAtTime(62, now + dur);
            flt.Q.value = 1.15;
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime((0.18 + t * 0.14) * distScale * vacScale, now + 0.032);
            ng.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.12);
            src.connect(flt).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            src.start(now); src.stop(now + dur + 0.16);
            this._autoDisconnect(src, flt, ng);
          }
        } else {
          // Tier 3 (10 km+ Chicxulub / Cataclysm): visceral 4-layer tectonic arrival + massive chest punch + wide rumble roll!
          const t = Math.max(0, Math.min(1, (logE - 18.0) / 10.0));
          const vacScale = isVacuum ? 0.80 : 1.0;
          const dur = 1.85 + t * 1.05;
          this._duckFlightForImpact(0.30 + t * 0.12, 0.16, 0.42);

          // Layer 1: Deep Tectonic Sub Sine
          const sub = ctx.createOscillator();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(64 - t * 10, now);
          sub.frequency.exponentialRampToValueAtTime(22, now + dur);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0008, now);
          sg.gain.linearRampToValueAtTime(Math.min(0.42, (0.28 + t * 0.14) * distScale * vacScale), now + 0.014);
          sg.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.22);
          sub.connect(sg).connect(this.nodes.master);
          sg.connect(this.nodes.cabinReverb);
          sub.start(now); sub.stop(now + dur + 0.26);
          this._autoDisconnect(sub, sg);

          // Layer 2: Massive Laptop-Audible Chest-Punch Triangle (155->42 Hz through LP 290->95 Hz!)
          const punch = ctx.createOscillator();
          punch.type = 'triangle';
          punch.frequency.setValueAtTime(155 - t * 22, now);
          punch.frequency.exponentialRampToValueAtTime(42, now + 0.72 + t * 0.30);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(290, now);
          pFlt.frequency.exponentialRampToValueAtTime(95, now + 0.78 + t * 0.30);
          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0008, now);
          pg.gain.linearRampToValueAtTime(Math.min(0.36, (0.24 + t * 0.12) * distScale * vacScale), now + 0.006);
          pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.85 + t * 0.35);
          punch.connect(pFlt).connect(pg).connect(this.nodes.master);
          pg.connect(this.nodes.cabinReverb);
          punch.start(now); punch.stop(now + 1.25);
          this._autoDisconnect(punch, pFlt, pg);

          // Layer 3: t=0 Mantle / Shockwave Crack
          const crackBuf = isVacuum ? this.crackleBuf : (this.crackleBuf || this.hissBuf);
          if (crackBuf) {
            const cSrc = ctx.createBufferSource();
            cSrc.buffer = crackBuf;
            const cFlt = ctx.createBiquadFilter();
            cFlt.type = 'bandpass';
            cFlt.frequency.setValueAtTime(isVacuum ? 540 : 1100, now);
            cFlt.frequency.exponentialRampToValueAtTime(140, now + 0.48);
            cFlt.Q.value = 0.9;
            const cg = ctx.createGain();
            cg.gain.setValueAtTime(0.0008, now);
            cg.gain.linearRampToValueAtTime((0.18 + t * 0.09) * distScale * vacScale, now + 0.005);
            cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.54);
            cSrc.connect(cFlt).connect(cg).connect(this.nodes.master);
            cg.connect(this.nodes.cabinReverb);
            cSrc.start(now); cSrc.stop(now + 0.58);
            this._autoDisconnect(cSrc, cFlt, cg);
          }

          // Layer 4: Delayed Wide Seismic / Atmospheric Rumble Roll
          if (this.noiseBuf) {
            const tRoll = now + (isVacuum ? 0.03 : 0.16);
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(isVacuum ? 175 : (260 + t * 70), tRoll);
            flt.frequency.exponentialRampToValueAtTime(55, tRoll + dur);
            flt.Q.value = 1.20;
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, tRoll);
            ng.gain.linearRampToValueAtTime(Math.min(0.38, (0.24 + t * 0.14) * distScale * vacScale), tRoll + 0.075);
            ng.gain.exponentialRampToValueAtTime(0.0008, tRoll + dur + 0.18);
            src.connect(flt).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            src.start(tRoll); src.stop(tRoll + dur + 0.22);
            this._autoDisconnect(src, flt, ng);
          }
        }

        // Audible LP ocean water-column cavitation whump layered on oceanic impacts
        if (isOcean && logE >= 8.0 && this.hissBuf) {
          const wDur = 0.65 + Math.min(0.75, (logE - 8.0) * 0.045);
          const wSrc = ctx.createBufferSource();
          wSrc.buffer = this.hissBuf;
          const wFlt = ctx.createBiquadFilter();
          wFlt.type = 'lowpass';
          wFlt.frequency.setValueAtTime(720, now);
          wFlt.frequency.exponentialRampToValueAtTime(150, now + wDur);
          wFlt.Q.value = 0.85;
          const wg = ctx.createGain();
          wg.gain.setValueAtTime(0.0005, now);
          wg.gain.linearRampToValueAtTime(Math.min(0.18, (0.07 + (logE - 8.0) * 0.008) * distScale), now + 0.024);
          wg.gain.exponentialRampToValueAtTime(0.0005, now + wDur + 0.06);
          wSrc.connect(wFlt).connect(wg).connect(this.nodes.master);
          wg.connect(this.nodes.cabinReverb);
          wSrc.start(now); wSrc.stop(now + wDur + 0.10);
          this._autoDisconnect(wSrc, wFlt, wg);
        }
      } catch (_) {}
    }

    // Dedicated Planetary Disintegration Acoustics (ducked flight + chest-punch tear + tectonic heave + crust fracture!)
    playPlanetBreakup(bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const isFluid = bodyKind === 'gas' || bodyKind === 'star';
        this._duckFlightForImpact(0.45, 0.30, 0.60);

        // 1. Deep planetary sub heave (52 Hz -> 18 Hz)
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(52, now);
        sub.frequency.exponentialRampToValueAtTime(18, now + 2.8);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.36, now + 0.055);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 3.0);
        sub.connect(sg).connect(this.nodes.master);
        sg.connect(this.nodes.cabinReverb);
        sub.start(now); sub.stop(now + 3.05);
        this._autoDisconnect(sub, sg);

        // 2. Massive laptop-audible tectonic chest-punch & mantle groan (135 Hz -> 36 Hz through LP 260->80 Hz)
        const mid = ctx.createOscillator();
        mid.type = 'triangle';
        mid.frequency.setValueAtTime(135, now);
        mid.frequency.exponentialRampToValueAtTime(36, now + 2.2);
        const mFlt = ctx.createBiquadFilter();
        mFlt.type = 'lowpass';
        mFlt.frequency.setValueAtTime(260, now);
        mFlt.frequency.exponentialRampToValueAtTime(80, now + 2.2);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(0.0008, now);
        mg.gain.linearRampToValueAtTime(0.32, now + 0.012);
        mg.gain.exponentialRampToValueAtTime(0.0008, now + 2.4);
        mid.connect(mFlt).connect(mg).connect(this.nodes.master);
        mg.connect(this.nodes.cabinReverb);
        mid.start(now); mid.stop(now + 2.45);
        this._autoDisconnect(mid, mFlt, mg);

        // 3. Crispy-crust fracture cascade (crackleBuf swept low-pass -> space silence)
        if (this.crackleBuf) {
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = this.crackleBuf;
          const cFlt = ctx.createBiquadFilter();
          cFlt.type = 'lowpass';
          cFlt.frequency.setValueAtTime(isFluid ? 520 : 1100, now);
          cFlt.frequency.exponentialRampToValueAtTime(150, now + 2.1);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0008, now);
          cg.gain.linearRampToValueAtTime(isFluid ? 0.14 : 0.22, now + 0.04);
          cg.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);
          cSrc.connect(cFlt).connect(cg).connect(this.nodes.master);
          cg.connect(this.nodes.cabinReverb);
          cSrc.start(now); cSrc.stop(now + 2.25);
          this._autoDisconnect(cSrc, cFlt, cg);
        }

        // 4. Deep planetary body roll (240->48 Hz, Q 1.15)
        if (this.noiseBuf) {
          const nSrc = ctx.createBufferSource();
          nSrc.buffer = this.noiseBuf;
          const nFlt = ctx.createBiquadFilter();
          nFlt.type = 'lowpass';
          nFlt.frequency.setValueAtTime(240, now);
          nFlt.frequency.exponentialRampToValueAtTime(48, now + 2.7);
          nFlt.Q.value = 1.15;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0008, now);
          ng.gain.linearRampToValueAtTime(0.32, now + 0.08);
          ng.gain.exponentialRampToValueAtTime(0.0008, now + 2.85);
          nSrc.connect(nFlt).connect(ng).connect(this.nodes.master);
          ng.connect(this.nodes.cabinReverb);
          nSrc.start(now); nSrc.stop(now + 2.9);
          this._autoDisconnect(nSrc, nFlt, ng);
        }
      } catch (_) {}
    }

    playWhoosh() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running' || !this.noiseBuf) return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastWhooshT < 0.045) return;
        this._lastWhooshT = now;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(420, now);
        flt.frequency.exponentialRampToValueAtTime(125, now + 0.48);
        flt.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.038, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.50);
        src.connect(flt).connect(g).connect(this.nodes.master);
        g.connect(this.nodes.cabinReverb);
        src.start(now); src.stop(now + 0.52);
        this._autoDisconnect(src, flt, g);
      } catch (_) {}
    }
  }

// ============================================================================
  // GLSL SHADERS (CGI Master + Dual P/S Seismic Waves + Umbra + ACES Tone Map)
// ============================================================================
  const NOISE_GLSL = `
    float hash3(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }
    // Sin-free polynomial hash for purely cosmetic noise (clouds, rock grain, biome patches -> 2-3x faster on Apple Silicon!)
    float fastHash3(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float fastNoise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(fastHash3(i + vec3(0,0,0)), fastHash3(i + vec3(1,0,0)), u.x),
            mix(fastHash3(i + vec3(0,1,0)), fastHash3(i + vec3(1,1,0)), u.x), u.y),
        mix(mix(fastHash3(i + vec3(0,0,1)), fastHash3(i + vec3(1,0,1)), u.x),
            mix(fastHash3(i + vec3(0,1,1)), fastHash3(i + vec3(1,1,1)), u.x), u.y),
        u.z
      );
    }
    float fastFbm2(vec3 p) {
      return 0.54 * fastNoise3(p) + 0.2484 * fastNoise3(p * 2.12);
    }
    float fastFbm3(vec3 p) {
      float v = 0.0, a = 0.54;
      for (int i = 0; i < 3; i++) {
        v += a * fastNoise3(p);
        p *= 2.12;
        a *= 0.46;
      }
      return v;
    }
    float noise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      vec3 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), u.x),
            mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), u.x), u.y),
        mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), u.x),
            mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), u.x), u.y),
        u.z
      );
    }
    float fbm2(vec3 p) {
      return 0.54 * noise3(p) + 0.2484 * noise3(p * 2.12);
    }
    float fbm3(vec3 p) {
      float v = 0.0, a = 0.54;
      for (int i = 0; i < 3; i++) {
        v += a * noise3(p);
        p *= 2.12;
        a *= 0.46;
      }
      return v;
    }
    float fbm4(vec3 p) {
      float v = 0.0, a = 0.52;
      for (int i = 0; i < 4; i++) {
        v += a * noise3(p);
        p *= 2.08;
        a *= 0.48;
      }
      return v;
    }
    vec3 blackbody(float tempK) {
      if (tempK < 850.0) return vec3(0.0);
      if (tempK < 1600.0) {
        float t = (tempK - 850.0) / 750.0;
        return mix(vec3(0.55, 0.04, 0.01), vec3(1.15, 0.30, 0.04), t);
      }
      if (tempK < 3200.0) {
        float t = (tempK - 1600.0) / 1600.0;
        return mix(vec3(1.15, 0.30, 0.04), vec3(1.45, 0.98, 0.32), t);
      }
      float t = clamp((tempK - 3200.0) / 4200.0, 0.0, 1.0);
      return mix(vec3(1.45, 0.98, 0.32), vec3(1.70, 1.75, 1.85), t);
    }
    vec3 acesTone(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 filmicTonemap(vec3 lit, float expGain) {
      vec3 c = max(vec3(0.0), lit * expGain - vec3(0.004)) * 1.045;
      return acesTone(c);
    }
    vec4 applyLogDepth(vec4 clip, float logC, float logF) {
      if (logF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * logC + 1.0)) * logF - 1.0) * clip.w;
      }
      return clip;
    }
    vec3 thermalFLIR(float tempK) {
      float v = clamp((log(max(200.0, tempK)) / log(10.0) - 2.3) / 1.75, 0.0, 1.0);
      if (v < 0.25) return mix(vec3(0.05, 0.07, 0.28), vec3(0.26, 0.14, 0.70), v * 4.0);
      if (v < 0.50) return mix(vec3(0.26, 0.14, 0.70), vec3(0.80, 0.12, 0.52), (v - 0.25) * 4.0);
      if (v < 0.75) return mix(vec3(0.80, 0.12, 0.52), vec3(1.00, 0.62, 0.06), (v - 0.50) * 4.0);
      return mix(vec3(1.00, 0.62, 0.06), vec3(1.00, 1.00, 0.96), (v - 0.75) * 4.0);
    }
    // Shared 2002-Era Inner-Atmosphere Sculpted Hills, Alpine Peaks, Canyons, Close-Ground Knolls & Winding Rivers (Nyquist band-limited!)
    // Returns vec3(localElevDelta, riverMask [0=water..1=land], rawRiverDist)
    vec3 evalInnerReliefBand(vec3 d, float baseH, float seaLevel, float mRidge, float innerAtmo, float closeBlend, bool allowRivers, float cellAng) {
      if (innerAtmo < 0.001 || (allowRivers && baseH <= seaLevel)) return vec3(0.0, 1.0, 1.0);
      float inland = allowRivers ? smoothstep(seaLevel, seaLevel + 0.025, baseH) : 1.0;
      float mRidgeSq = mRidge * mRidge;
      float mtnAmp = 0.45 + mRidgeSq * 2.6;

      // Nyquist band-limiting by clipmap vertex spacing (eliminates dancing spiky mid-ground triangles while preserving 1-ft nadir parity!)
      float bw2 = cellAng > 0.0 ? smoothstep(0.00045, 0.00018, cellAng) : 1.0;
      float bw3 = cellAng > 0.0 ? smoothstep(0.00015, 0.00006, cellAng) : 1.0;
      float bwc1 = cellAng > 0.0 ? smoothstep(0.000055, 0.000020, cellAng) : 1.0;
      float bwc2 = cellAng > 0.0 ? smoothstep(0.000022, 0.000008, cellAng) : 1.0;

      float h1 = fbm3(d * 240.0 + vec3(2.3, -1.7, 3.1));
      float r1Raw = h1 * 2.0 - 1.0;
      float r1 = 1.0 - sqrt(r1Raw * r1Raw + 0.020);
      float mountains = (h1 - 0.34) * 0.00018 + (r1 * r1) * 0.00044 * mtnAmp;

      float foothills = 0.0;
      if (bw2 > 0.005) {
        float h2 = fbm3(d * 1100.0 + vec3(-3.1, 4.2, 1.9));
        float r2Raw = h2 * 2.0 - 1.0;
        float r2 = 1.0 - sqrt(r2Raw * r2Raw + 0.028);
        foothills = ((h2 - 0.42) * 0.000085 + (r2 * r2) * 0.000095 * (0.65 + mRidge * 1.15)) * bw2;
      }

      float localHills = 0.0;
      if (bw3 > 0.005) {
        float h3 = noise3(d * 3400.0 + vec3(1.7, -2.9, 0.8));
        localHills = (h3 - 0.46) * 0.000038 * (0.75 + mRidge * 0.9) * bw3;
      }

      float closeHills = 0.0;
      if (closeBlend > 0.001 && bwc1 > 0.005) {
        float rough = 0.25 + 0.95 * smoothstep(0.24, 0.78, noise3(d * 820.0 + vec3(5.1, -3.4, 2.2)));
        float c1 = (noise3(d * 9200.0 + vec3(-1.3, 2.6, -4.1)) - 0.48) * bwc1;
        float c2 = bwc2 > 0.005 ? (noise3(d * 23500.0 + vec3(3.7, -1.8, 2.9)) - 0.50) * bwc2 : 0.0;
        closeHills = (c1 * 0.000011 + c2 * 0.0000048) * rough * closeBlend;
      }

      float totalH = max(0.0, (mountains + foothills + localHills + closeHills) * inland);
      float riverMask = 1.0;
      float rv = 1.0;
      if (allowRivers) {
        float wX = noise3(d * 95.0 + vec3(1.1, 2.7, -1.4)) - 0.5;
        float wZ = noise3(d * 95.0 + vec3(-2.4, 1.3, 3.8)) - 0.5;
        float rNoise = fbm3(d * 145.0 + vec3(wX * 1.65, wZ * 1.65, -wX * 1.35));
        rv = abs(rNoise - 0.50);
        float riverAllowed = inland * (1.0 - smoothstep(0.68, 0.82, abs(d.y)));
        float valleyCarve = (1.0 - smoothstep(0.0, 0.095, rv)) * riverAllowed;
        float channelCarve = (1.0 - smoothstep(0.0, 0.014, rv)) * riverAllowed;
        totalH = totalH * (1.0 - valleyCarve * 0.88) - channelCarve * 0.000028;
        riverMask = mix(1.0, smoothstep(0.008, 0.022, rv), riverAllowed);
      }
      return vec3(totalH * innerAtmo, riverMask, rv);
    }
    vec3 evalInnerRelief(vec3 d, float baseH, float seaLevel, float mRidge, float innerAtmo, float closeBlend, bool allowRivers) {
      return evalInnerReliefBand(d, baseH, seaLevel, mRidge, innerAtmo, closeBlend, allowRivers, 0.0);
    }
    float expSegAvg(float aKm, float bKm, float H) {
      float x0 = max(0.0, aKm) / max(0.25, H);
      float x1 = max(0.0, bKm) / max(0.25, H);
      float dx = x0 - x1;
      return abs(dx) < 0.01 ? exp(-0.5 * (x0 + x1)) : (exp(-x1) - exp(-x0)) / dx;
    }
    // Unified 2-Segment Curved-Planet Slant-Path Atmospheric Perspective (exact integral along sightline -> matches SKY_FS at all altitudes!)
    // atmoParams = vec3(camTrueAltKm, rBodyKm, scaleHKm)
    vec3 applySurveyAtmo(vec3 lit, float distUnits, float surfAltKm, vec3 surfDir, vec3 VtoCam, vec3 L, vec3 atmoParams, float atmoHealth, float cloudFog, vec3 atmoDay, float selfEmissive) {
      float h0 = max(0.0, atmoParams.x);
      float rBodyKm = max(1.0, atmoParams.y);
      float H_R = max(0.5, atmoParams.z);
      float H_M = max(0.25, H_R * 0.30);
      float ndl = dot(surfDir, L);
      float day = smoothstep(-0.16, 0.22, ndl);
      float term = exp(-pow((ndl - 0.02) / 0.14, 2.0));
      if (atmoHealth > 0.005 && atmoParams.z > 0.05 && h0 < 2400.0) {
        float distKm = distUnits * rBodyKm;
        float h1 = max(0.0, surfAltKm);
        float r1 = 1.0 + h1 / rBodyKm;
        vec3 pSurf = surfDir * r1;
        vec3 pMid = pSurf + VtoCam * (distUnits * 0.5);
        float hMid = max(0.0, (length(pMid) - 1.0) * rBodyKm);
        float avgR = 0.5 * (expSegAvg(h0, hMid, H_R) + expSegAvg(hMid, h1, H_R));
        float avgM = 0.5 * (expSegAvg(h0, hMid, H_M) + expSegAvg(hMid, h1, H_M));
        float effDistKm = max(0.0, distKm - 0.16);
        float tauR = effDistKm * (0.0122 * avgR) * atmoHealth;
        float tauM = effDistKm * (0.0205 * avgM) * atmoHealth;
        float hazeAmt = (1.0 - exp(-(tauR + tauM))) * (1.0 - clamp(selfEmissive, 0.0, 0.80));
        float luma = dot(lit, vec3(0.299, 0.587, 0.114));
        vec3 atmoTint = mix(atmoDay, vec3(0.92, 0.94, 0.98), 0.24);
        lit = mix(lit, vec3(luma * 0.78 + 0.12) * mix(vec3(0.88), atmoTint * 1.12, 0.62), clamp(hazeAmt * 0.65, 0.0, 0.65));
        float sunFwd = pow(max(0.0, dot(-VtoCam, L)), 4.5);
        float altDark = smoothstep(14.0, 95.0, h0) * 0.42;
        vec3 lowHor = mix(atmoDay * 0.86, vec3(0.88, 0.92, 0.97), 0.28);
        vec3 highHor = mix(atmoDay * 0.62, vec3(0.45, 0.66, 0.92), 0.25);
        vec3 dayHor = mix(lowHor, highHor, altDark);
        vec3 horCol = mix(vec3(0.012, 0.026, 0.064), mix(dayHor, vec3(1.04, 0.58, 0.28), term * 0.72), day);
        horCol += vec3(0.56, 0.46, 0.34) * sunFwd * day * (0.24 + 0.32 * clamp(avgM * 1.5, 0.0, 1.0));
        lit = mix(lit, horCol, clamp(hazeAmt * 0.985, 0.0, 0.985));
      }
      if (cloudFog > 0.005) {
        vec3 mistCol = mix(vec3(0.10, 0.14, 0.22), mix(mix(vec3(0.92, 0.95, 1.0), atmoDay * 1.12, 0.35), vec3(1.0, 0.68, 0.42), term * 0.55), day);
        lit = mix(lit, mistCol, clamp(cloudFog * 0.92, 0.0, 0.92));
      }
      return lit;
    }
    // Shared Deterministic Warped 3D Voronoi Tectonic Plates (~12-14 interlocking lithospheric plates)
    // Returns vec2(edgeDist [0 at plate boundary], plateId [0..1])
    vec2 tectonicPlate(vec3 worldP) {
      vec3 warp = vec3(
        noise3(worldP * 4.2 + vec3(1.2, 4.1, 0.7)),
        noise3(worldP * 4.2 + vec3(5.4, 1.9, 3.3)),
        noise3(worldP * 4.2 + vec3(2.7, 6.2, 8.1))
      ) - 0.5;
      vec3 p = (worldP + warp * 0.22) * 2.6;
      vec3 ip = floor(p - 0.5);
      vec3 fp = p - ip;
      float d1 = 8.0, d2 = 8.0;
      vec3 bestCell = vec3(0.0);
      for (int z = 0; z <= 1; z++) {
        for (int y = 0; y <= 1; y++) {
          for (int x = 0; x <= 1; x++) {
            vec3 nb = vec3(float(x), float(y), float(z));
            vec3 cell = ip + nb;
            vec3 rnd = vec3(
              hash3(cell + vec3(1.1, 2.3, 3.7)),
              hash3(cell + vec3(5.2, 1.7, 9.1)),
              hash3(cell + vec3(8.3, 4.1, 2.5))
            );
            vec3 diff = nb + 0.1 + rnd * 0.8 - fp;
            float d = dot(diff, diff);
            if (d < d1) { d2 = d1; d1 = d; bestCell = cell; }
            else if (d < d2) { d2 = d; }
          }
        }
      }
      return vec2(sqrt(d2) - sqrt(d1), hash3(bestCell + vec3(13.7, 7.3, 4.9)));
    }
  `;

  const MAX_IMPACTS = 16;

  // 1. EARTH SURFACE & CUTAWAY INTERIOR SHADER (Fast 2x2x2 Voronoi + Sculpted Normals + Dual P/S Seismic)
  const EARTH_VS = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in float aFaceType; // 0 = outer surface, 1 = cutaway wall, 2 = inner core sphere

    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform float uBreakage;
    uniform float uCrustDamage;
    uniform float uDSCRad;
    uniform float uIsHorizon;
    uniform float uShowShock;
    uniform float uOceanHealth;
    uniform int uBodyId;
    uniform float uCoreR;
    uniform float uOuterCoreR;
    uniform vec3 uCoreColor;
    uniform vec4 uImpPos[${MAX_IMPACTS}];   // xyz = unit impact dir (or horizon/cutaway xyz), w = angular/world crater radius
    uniform vec4 uImpData[${MAX_IMPACTS}];  // x = depth, y = age, z = heat, w = shockRad
    uniform vec4 uImpAxis[${MAX_IMPACTS}];  // xyz = unit elongation axis, w = elliptical stretch (>= 1.0, or < 0.0 for Cutaway interior crater!)
    uniform int uImpCount;

    out vec3 vPos;
    out vec3 vNorm;
    out float vFaceType;
    out float vCraterDepth;
    out float vCraterRim;
    out float vCrack;

    ${NOISE_GLSL}

    void main() {
      vec3 pos = aPos;
      vec3 norm = aNorm;
      float craterD = 0.0;
      float craterR = 0.0;
      float crackAmt = 0.0;
      bool isSolid = (uBodyId >= 1 && uBodyId <= 5) || (uBodyId >= 10);

      if (uIsHorizon > 0.5) {
        // 3D WIDE HORIZON SLAB MODE (yArch curve + high-detail surface + vertical strata craters!)
        float yArch = -0.055 * pos.x * pos.x;
        float topY = 0.24 + yArch;
        float depthNorm = clamp((topY - pos.y) / 1.18, 0.0, 1.0); // 0 at surface, 1 at inner core

        if (isSolid) for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          vec3 impP = uImpPos[i].xyz;
          float cRad = uImpPos[i].w * 1.45;
          float cDepth = uImpData[i].x * 1.15;
          float age = uImpData[i].y;
          if (cRad <= 0.001 || cDepth <= 0.001) continue;
          // Heavy critically-damped crater excavation (one crisp slump, zero trampoline wobbling!)
          float tExc = clamp(0.42 + cRad * 1.15, 0.42, 1.15);
          float uE = clamp(age / tExc, 0.0, 1.0);
          float curRad = cRad * (0.16 + 0.84 * (1.0 - pow(1.0 - uE, 2.6)));
          float ringT = max(0.0, age - tExc * 0.65);
          float ring = age > tExc * 0.65 ? sin(ringT * 6.5) * exp(-ringT * 5.2) * 0.025 : 0.0;
          float curDepth = cDepth * max(0.0, (1.0 - pow(1.0 - uE, 2.4)) + sin(uE * 3.14159) * 0.08 + ring);
          float rimAnim = smoothstep(0.04, 0.72, uE) * (1.0 + 0.10 * sin(uE * 3.14159) + ring * 0.2);

          float dXZ = length(pos.xz - impP.xz);
          if (dXZ < curRad * 1.48) {
            float wallFade = aFaceType > 0.5 ? smoothstep(0.65, 0.0, depthNorm) : 1.0;
            if (dXZ < curRad) {
              float t = dXZ / curRad;
              float bowl = (1.0 - t * t) * (1.0 - t * t) * curDepth;
              float peakProg = smoothstep(0.55, 1.35, age / tExc);
              float peakShape = 1.0 - smoothstep(0.0, 0.36, t);
              float peakLift = peakProg * peakShape * peakShape * cDepth * 0.30 * smoothstep(0.05, 0.16, cRad);
              craterD += max(0.0, bowl - peakLift) * wallFade;
            } else {
              float t = (dXZ - curRad) / (curRad * 0.48);
              craterR = max(craterR, sin((1.0 - t) * 3.14159) * cDepth * 0.28 * rimAnim * wallFade);
            }
          }
        }
        craterD = min(0.75, craterD);

        if (isSolid && (uBreakage > 0.04 || uCrustDamage > 0.04) && depthNorm < 0.72) {
          vec2 pb = tectonicPlate(pos * 1.2);
          float dmg = max(uBreakage, uCrustDamage * 0.65);
          float faultW = 0.025 + dmg * 0.05;
          crackAmt = smoothstep(faultW, 0.0, pb.x) * smoothstep(0.04, 0.34, dmg);
        }

        if (aFaceType < 0.5) {
          float elev = 0.0;
          if (isSolid) {
            vec3 sampleP = vec3(pos.x * 1.15 + 1.3, 0.65, pos.z * 1.15 + 2.1);
            float landH = fbm4(sampleP);
            elev = max(0.0, (landH - 0.485) * 0.22);
          }
          pos.y += elev + craterR - craterD;
        } else if (depthNorm < 0.55) {
          // Deform upper cutaway rim smoothly with craters
          pos.y += (craterR - craterD) * smoothstep(0.55, 0.0, depthNorm);
        }

        vPos = pos;
        vNorm = norm;
        vFaceType = aFaceType;
        vCraterDepth = craterD;
        vCraterRim = craterR;
        vCrack = crackAmt;
        gl_Position = uVP * vec4(pos, 1.0);
        return;
      }

      float r = length(pos);
      vec3 dir = r > 0.0001 ? pos / r : vec3(0.0, 1.0, 0.0);
      // Dynamic per-body cutaway wall inner edge remap (0.238..1.0 -> uCoreR..1.0) with ZERO mesh rebuilds!
      if (aFaceType > 0.5 && aFaceType < 1.15 && uCoreR > 0.01) {
        float tWall = clamp((r - 0.238) / (1.0 - 0.238), 0.0, 1.0);
        r = mix(max(0.05, uCoreR * 0.985), 1.0, tWall);
        pos = dir * r;
      }

      // Precompute macro land/ocean mask once before impact loop (zero extra fbm4 calls -> enables ocean cavity refill in EARTH_VS!)
      float landHV = 0.55;
      float seaLevelV = uBodyId == 3 ? (0.505 - (1.0 - uOceanHealth) * 0.24) : 0.505;
      bool needElevV = isSolid && (aFaceType < 0.5 || (aFaceType < 1.5 && r > 0.88));
      if (needElevV) {
        landHV = fbm4(dir * 2.15 + vec3(1.3, -0.7, 2.1));
      }
      bool isEarthOceanV = (uBodyId == 3) && (aFaceType < 0.5) && (landHV <= seaLevelV);

      // Cumulative 3D crater carving (solid worlds only!) + ocean cavity bore refill + dispersive waves + basin stress!
      float shockHeave = 0.0;
      float stressProx = 0.0;
      bool isBrittleReg = (uBodyId == 1 || uBodyId == 4 || uBodyId >= 10);
      float dscR = max(0.0002, uDSCRad);
      if (aFaceType < 1.5 && r > max(0.32, uCoreR + 0.04)) {
        for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          if (uImpAxis[i].w < 0.0) continue; // cutaway-wall interior melt crater handled in fragment pass
          vec3 impDir = uImpPos[i].xyz;
          float cRad = uImpPos[i].w;
          float cDepth = uImpData[i].x;
          float age = uImpData[i].y;
          float heatLvl = uImpData[i].z;
          float shockR = uImpData[i].w;
          float stretch = max(1.0, uImpAxis[i].w);

          // Fast chord-squared early reject (saves expensive trig on 90%+ of vertices!)
          vec3 dChord = dir - impDir;
          float ch2 = dot(dChord, dChord);
          bool shockActive = (uShowShock > 0.5 && aFaceType < 0.5 && shockR > 0.008 && age < clamp(4.8 + cRad * 16.0, 4.8, 11.5));
          float stressRange = max(0.24, cRad * 4.8);
          float needAng = max(cRad * stretch * (isEarthOceanV ? 1.90 : 1.52), (uBreakage > 0.03 || uCrustDamage > 0.03) ? stressRange : 0.0);
          if (!shockActive && ch2 > needAng * needAng * 1.06) continue;

          float cosA = dot(dir, impDir);
          float ang = 2.0 * asin(clamp(sqrt(ch2) * 0.5, 0.0, 1.0));
          if (isSolid && cDepth > 1e-7) {
            stressProx = max(stressProx, exp(-ang / max(0.18, cRad * 4.5)) * smoothstep(0.004, 0.045, cRad));
          }

          if (isSolid && cRad > 1e-7 && cDepth > 1e-7) {
            // Critically-damped heavy plastic-rock excavation (slumps once decisively and locks dead-solid!)
            float tExc = clamp(0.42 + cRad * 1.15, 0.42, 1.15);
            float uE = clamp(age / tExc, 0.0, 1.0);
            float curRad = cRad * (0.16 + 0.84 * (1.0 - pow(1.0 - uE, 2.6)));
            float ringT = max(0.0, age - tExc * 0.65);
            float ringFreq = clamp(10.5 / sqrt(max(0.001, cRad * 25.0)), 3.0, 12.0);
            float ringAmp = isBrittleReg ? 0.012 : 0.028;
            float ring = age > tExc * 0.65 ? sin(ringT * ringFreq) * exp(-ringT * 5.2) * ringAmp : 0.0;
            float curDepth = cDepth * max(0.0, (1.0 - pow(1.0 - uE, 2.4)) + sin(uE * 3.14159) * 0.08 + ring);
            float rimAnim = smoothstep(0.04, 0.72, uE) * (1.0 + 0.10 * sin(uE * 3.14159) + ring * 0.2);

            float maxAng = curRad * stretch * (isEarthOceanV ? 1.85 : 1.48);
            if (ang < maxAng) {
              float effAng = ang;
              if (stretch > 1.04 && ang > 0.0001) {
                vec3 tang = dir - impDir * cosA;
                float tLen = length(tang);
                if (tLen > 0.0001) {
                  vec3 tUnit = tang / tLen;
                  float along = dot(tUnit, uImpAxis[i].xyz);
                  float perp = sqrt(max(0.0, 1.0 - along * along));
                  effAng = ang * sqrt((along * along) / (stretch * stretch) + perp * perp * (stretch * 0.72));
                }
              }
              if (isEarthOceanV) {
                // Real-speed ocean displacement cavity + inward shallow-water bore wall (c = sqrt(g*H) ~ 198 m/s)
                float rCavMax = curRad * 1.28;
                float tHold = clamp(0.35 + cRad * 32.0, 0.35, 3.2);
                float cBore = 3.14e-5 * sqrt(clamp(uOceanHealth, 0.04, 1.0));
                float refillFrac = clamp(cBore * max(0.0, age - tHold) / max(1e-7, rCavMax), 0.0, 1.0);
                float dryFloor = smoothstep(0.42, 0.12, uOceanHealth);
                float activeCavFrac = max(dryFloor, 1.0 - refillFrac);
                float rCav = rCavMax * activeCavFrac;
                float cavVis = smoothstep(0.0, 0.08, activeCavFrac);
                if (rCav > 1e-7 && effAng < rCav) {
                  float tc = effAng / rCav;
                  float cavDepth = max(curDepth, 0.00063 * smoothstep(0.0002, 0.0018, cRad));
                  craterD += (1.0 - tc * tc) * cavDepth * cavVis;
                } else if (rCav > 1e-7 && effAng < rCav * 1.42) {
                  float tr = (effAng - rCav) / max(1e-7, rCav * 0.42);
                  float boreH = sin((1.0 - tr) * 3.14159) * min(0.0018, max(cDepth * 0.28, curRad * 0.07)) * rimAnim * cavVis;
                  craterR = max(craterR, boreH);
                }
              } else {
                float wallFade = aFaceType > 0.5 ? smoothstep(0.49, 0.92, r) : 1.0;
                if (effAng < curRad) {
                  float t = effAng / curRad;
                  float bowl = (1.0 - t * t) * (1.0 - t * t) * curDepth;
                  // True 1:1 dSC simple-to-complex elastic rebound: central peak -> multi-ring peak ring on giant basins!
                  float peakProg = smoothstep(0.55, 1.35, age / tExc);
                  float complexM = smoothstep(dscR * 1.2, dscR * 3.5, cRad);
                  float ringMorph = smoothstep(dscR * 10.0, dscR * 22.0, cRad);
                  float cPeak = pow(1.0 - smoothstep(0.0, 0.36, t), 2.0);
                  float pRing = exp(-pow((t - 0.42) / 0.10, 2.0));
                  float peakLift = peakProg * mix(cPeak, pRing * 0.85 + cPeak * 0.22, ringMorph) * cDepth * 0.34 * complexM;
                  craterD += max(0.0, bowl - peakLift) * wallFade;
                } else if (effAng < curRad * 1.48) {
                  float t = (effAng - curRad) / (curRad * 0.48);
                  float rim = sin((1.0 - t) * 3.14159) * cDepth * 0.28 * rimAnim;
                  craterR = max(craterR, rim * wallFade);
                }
              }
            }
          }

          // Crisp solitary compression wave pulse (single passing ridge, fast clean dissipation!)
          if (shockActive) {
            float maxAgeV = clamp(4.8 + cRad * 16.0, 4.8, 11.5);
            float waveFade = exp(-age * 0.62) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeV, maxAgeV * 0.68, age) / (1.0 + shockR * 1.15);
            float antipodeAmp = 1.0 + 0.35 * smoothstep(2.65, 3.10, shockR) * smoothstep(2.75, 3.14, ang);
            float dAng = ang - shockR;
            float bandW = 0.018 + shockR * 0.009;
            if (abs(dAng) < bandW * 2.6) {
              float q = dAng / bandW;
              float pulse = exp(-0.5 * q * q) * (1.0 - 0.32 * q) * waveFade;
              float amp = min(0.0030, 0.0009 + heatLvl * 0.0009) * (isSolid ? 1.0 : 0.75) * antipodeAmp;
              shockHeave += pulse * amp;
            }
          }
        }
      }
      craterD = min(0.72, craterD);

      // Shared Tectonic Plate Network: pre-existing plate orogeny + impact-stress-localized brittle plate unzipping!
      float plateSep = 0.0;
      float plateEdge = 1.0;
      if (isSolid && aFaceType < 1.5 && r > 0.46) {
        vec2 pb = tectonicPlate(dir * min(1.0, r));
        plateEdge = pb.x;
        float pid = pb.y;
        float localDmg = clamp(max(uBreakage, uCrustDamage * 0.72), 0.0, 1.0);
        // Unzip tectonic plates first around struck impact basins, spreading globally as breakage rises!
        float stressMask = clamp(mix(stressProx, 1.0, smoothstep(0.28, 0.78, localDmg)), 0.0, 1.0);
        float effBreak = localDmg * (0.28 + 0.72 * stressMask);
        if (effBreak > 0.03) {
          float faultW = 0.020 + effBreak * 0.052;
          crackAmt = smoothstep(faultW, 0.0, plateEdge) * smoothstep(0.03, 0.30, effBreak);
          if (effBreak > 0.26) {
            float shatter = (effBreak - 0.26) / 0.74;
            float rMask = smoothstep(0.48, 0.92, r);
            plateSep = shatter * (0.012 + pid * 0.048) * rMask - crackAmt * shatter * 0.075 * rMask;
          }
        }
      }

      float elev = 0.0;
      if (needElevV) {
        float rRawE = fbm3(dir * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0;
        float mRidge = 1.0 - sqrt(rRawE * rRawE + 0.018);
        // Tectonic orogeny: subtle mountain range uplift along convergent plate boundaries!
        float plateOrog = (1.0 - smoothstep(0.0, 0.14, plateEdge)) * 0.0011;
        float mMask = smoothstep(seaLevelV, seaLevelV + 0.09, landHV);
        elev = max(0.0, (landHV - seaLevelV) * 0.0072) + mMask * ((mRidge * mRidge) * 0.0024 + plateOrog);
      }

      if (aFaceType < 0.5) {
        float newR = max(0.24, r + elev + craterR - craterD + plateSep + shockHeave);
        pos = dir * newR;
      } else if (aFaceType < 1.5) {
        float minWallR = aFaceType < 1.15 ? max(0.05, uCoreR * 0.985) : 0.0;
        // Seamlessly lift cutaway outer-rim vertices to match continental surface elevation (ZERO rim gap!)
        float rimElev = elev * smoothstep(0.90, 1.0, r);
        float newR = max(minWallR, r + rimElev + craterR - craterD + plateSep * 0.8);
        pos = dir * newR;
      } else if (uCoreR > 0.01) {
        pos = dir * max(0.05, uCoreR);
      }

      vPos = pos;
      vNorm = norm;
      vFaceType = aFaceType;
      vCraterDepth = craterD;
      vCraterRim = craterR;
      vCrack = crackAmt;
      gl_Position = applyLogDepth(uVP * vec4(pos, 1.0), uLogC, uLogF);
    }
  `;

  const EARTH_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vPos;
    in vec3 vNorm;
    in float vFaceType;
    in float vCraterDepth;
    in float vCraterRim;
    in float vCrack;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uThermal;
    uniform float uShowShock;
    uniform float uBreakage;
    uniform float uDisintegrate;
    uniform float uOceanHealth;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;    // (camTrueAltKm, rBodyKm, scaleHKm) -> Survey slant-path aerial perspective!
    uniform float uIsHorizon;
    uniform int uBodyId;         // 0=Sun, 1=Mercury, 2=Venus, 3=Earth, 4=Moon, 5=Mars, 6=Jupiter, 7=Saturn, 8=Uranus, 9=Neptune
    uniform float uCoreR;
    uniform float uOuterCoreR;
    uniform vec3 uCoreColor;
    uniform vec3 uAtmoDay;
    uniform vec3 uMoonColA;
    uniform vec3 uMoonColB;
    uniform vec3 uMoonColC;
    uniform vec4 uMoonFeat;      // x=craterAmt, y=lineae/grooves, z=volcano/spot, w=iceSheen/twoTone
    uniform float uExposure;
    uniform vec4 uTargetMarker;  // xyz = unit target dir (or horizon xyz), w = angular/world radius
    uniform float uTargetActive;
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform vec4 uImpAxis[${MAX_IMPACTS}];
    uniform int uImpCount;

    out vec4 fragColor;

    ${NOISE_GLSL}

    // Analytic test: does segment from impPt to pt pass through body's liquid Outer Core?
    // Used to cast a real geophysical S-wave shadow zone on solid terrestrial worlds!
    bool blockedByOuterCore(vec3 impPt, vec3 pt, float outerR) {
      vec3 ab = pt - impPt;
      float ab2 = dot(ab, ab);
      if (ab2 < 0.0001) return false;
      float t = clamp(-dot(impPt, ab) / ab2, 0.0, 1.0);
      vec3 closest = impPt + ab * t;
      return length(closest) < max(0.02, outerR - 0.005);
    }

    // Cheap 2x2x2 spherical cellular crater field -> vec2(bowlDepth, brightEjectaRim)
    vec2 craterCell(vec3 p) {
      vec3 fi = floor(p - 0.5);
      float minD = 9.0;
      for (int dz = 0; dz <= 1; dz++) {
        for (int dy = 0; dy <= 1; dy++) {
          for (int dx = 0; dx <= 1; dx++) {
            vec3 c = fi + vec3(float(dx), float(dy), float(dz));
            vec3 j = vec3(hash3(c), hash3(c + vec3(17.3, 31.7, 5.1)), hash3(c + vec3(43.1, 11.9, 27.4)));
            vec3 dv = (c + 0.18 + j * 0.64) - p;
            minD = min(minD, dot(dv, dv));
          }
        }
      }
      float d = sqrt(minD);
      float bowl = smoothstep(0.32, 0.10, d);
      float rim  = exp(-pow((d - 0.34) / 0.055, 2.0));
      return vec2(bowl, rim);
    }

    void main() {
      float yArch = -0.055 * vPos.x * vPos.x;
      float r = uIsHorizon > 0.5 ? clamp(1.0 - (0.24 + yArch - vPos.y) / 1.18, 0.04, 1.0) : length(vPos);
      vec3 dir = uIsHorizon > 0.5
        ? normalize(vec3(vPos.x * 0.45, 0.85, vPos.z * 0.45))
        : (r > 0.0001 ? vPos / r : vec3(0.0, 1.0, 0.0));
      vec3 V = normalize(uCamPos - vPos);
      vec3 L = normalize(uSunDir);
      bool isSolid = (uBodyId >= 1 && uBodyId <= 5) || (uBodyId >= 10);
      bool isSun = (uBodyId == 0);
      bool isGas = (uBodyId == 6 || uBodyId == 7);
      bool isIce = (uBodyId == 8 || uBodyId == 9);
      bool isAirless = (uBodyId == 1 || uBodyId == 4);

      // ---- MODE A: PROTRUDING 3D INNER CORE SPHERE (Matches ALL 10 Solar Bodies!) ----
      if (vFaceType > 1.5) {
        float dissRim = 0.0;
        if (uDisintegrate > 0.01) {
          float coreNoise = fbm3(dir * 5.0 + vec3(1.7));
          float coreDiss = smoothstep(0.35, 0.98, uDisintegrate);
          if (coreDiss > coreNoise * 0.95) discard;
          dissRim = smoothstep(coreNoise * 0.95 - 0.12, coreNoise * 0.95, coreDiss);
        }
        float gran = fbm3(dir * 7.5 + vec3(uTime * 0.06, -uTime * 0.04, 0.0));
        float baseCoreT = isSun ? 15000000.0 : (uBodyId == 6 ? 24000.0 : (uBodyId == 7 ? 12000.0 : (uBodyId == 8 ? 5000.0 : (uBodyId == 9 ? 5400.0 : (uBodyId == 1 ? 2000.0 : (uBodyId == 2 ? 5100.0 : (uBodyId == 4 ? 1600.0 : (uBodyId == 5 ? 2200.0 : 5700.0))))))));
        float tempK = baseCoreT + gran * min(650.0, baseCoreT * 0.12) + uDisintegrate * 3500.0;
        if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(tempK), 1.0); return; }
        vec3 N = normalize(vNorm);
        float ndlC = max(0.0, dot(N, L));
        float fres = pow(1.0 - max(0.0, dot(N, V)), 2.2);
        vec3 baseCore = uCoreColor * (0.76 + gran * 0.34);
        vec3 rimGlow = isSun ? vec3(0.95, 1.15, 1.55) : (isGas ? vec3(0.55, 0.78, 1.15) : (isIce ? vec3(0.28, 0.64, 0.86) : vec3(1.25, 0.68, 0.20)));
        float coreEmiss = isSun ? 1.0 : (isIce ? 0.62 : (uBodyId == 4 ? 0.60 : 0.90));
        vec3 col = baseCore * mix(0.42 + 0.65 * ndlC, 1.0, coreEmiss);
        col += rimGlow * fres * (isSun ? 0.65 : 0.42) + vec3(1.8, 1.4, 0.8) * dissRim;
        fragColor = vec4(filmicTonemap(col, uExposure), 1.0);
        return;
      }

      // Progressive disintegration dissolution with bright molten edge rim!
      float dissRim = 0.0;
      if (uDisintegrate > 0.01) {
        float cellDiss = fbm3(vPos * 3.2 + vec3(2.4, -1.1, 0.8));
        float layerBias = (1.0 - r) * 0.42;
        float dissThresh = uDisintegrate * 1.45 - layerBias;
        if (dissThresh > cellDiss) discard;
        dissRim = smoothstep(cellDiss - 0.09, cellDiss, dissThresh);
      }

      // Back-face shading (FIXES hollow paper-shell eggshell illusion on open rifts & disintegration!)
      if (!gl_FrontFacing && vFaceType < 0.5) {
        float slag = fbm3(vPos * 9.0);
        vec3 innerSlag = mix(vec3(0.08, 0.04, 0.04), blackbody(1450.0 + slag * 1800.0 + uBreakage * 900.0), 0.45 + 0.5 * slag);
        innerSlag += blackbody(3200.0) * dissRim;
        fragColor = vec4(uThermal > 0.5 ? thermalFLIR(2200.0) : filmicTonemap(innerSlag, uExposure), 1.0);
        return;
      }

      // Compute impact thermal glow, crater bowls, ray-streaked ejecta, airburst footprints, ocean calderas, land rupture fissures & dual P/S seismic waves!
      float impactHeat = 0.0;
      float scorch = 0.0;
      float shockRing = 0.0;
      float giantScar = 0.0;
      float plumeGlow = 0.0;
      float solarFlare = 0.0;
      float ejectaRays = 0.0;
      float bowlMask = 0.0;
      float bowlDepthNorm = 0.0;
      float ejectaMask = 0.0;
      float outerSinge = 0.0;
      float airburstFootprint = 0.0;
      float airburstHeat = 0.0;
      float ruptureMask = 0.0;
      float ruptureHeat = 0.0;
      float oceanCavity = 0.0;
      float oceanCaldera = 0.0;
      float oceanFoam = 0.0;
      float glacierMoat = 0.0;
      vec3 craterNormPush = vec3(0.0);
      vec3 ruptureNormPush = vec3(0.0);
      vec3 shockDisp = vec3(0.0);
      vec3 shockNormPush = vec3(0.0);
      float pWave = 0.0;
      float sWave = 0.0;
      float coreR = max(0.08, uCoreR);
      float outerCoreR = max(coreR + 0.04, uOuterCoreR);

      if (uImpCount > 0) for (int i = 0; i < ${MAX_IMPACTS}; i++) {
        if (i >= uImpCount) break;
        vec3 impDir = uImpPos[i].xyz;
        float cRad = uImpPos[i].w;
        float cDepth = uImpData[i].x;
        float age = uImpData[i].y;
        float heatLvl = uImpData[i].z;
        float shockR = uImpData[i].w;
        // Scale magma cooling rate to crater size (tiny pits cool in seconds; Chicxulub basins glow for minutes!)
        float coolRate = clamp(0.18 / sqrt(max(0.0005, cRad) * 30.0), 0.008, 0.35);
        float cooling = exp(-age * coolRate);

        if (uIsHorizon > 0.5) {
          float cRadH = cRad * 1.45;
          float d3 = length(vPos - impDir);
          float dXZ = length(vPos.xz - impDir.xz);
          float tExcH = clamp(0.65 + cRadH * 1.95, 0.65, 1.85);
          float uEH = clamp(age / tExcH, 0.0, 1.0);
          float curRadH = cRadH * (0.20 + 0.80 * (1.0 - pow(1.0 - uEH, 2.4)));
          float depthFade = vFaceType > 0.5 ? smoothstep(0.55, 1.0, r) : 1.0;
          if (curRadH > 1e-6 && dXZ < curRadH * 3.6) {
            float rRatioH = dXZ / max(1e-6, curRadH);
            float rayAngH = dXZ > 1e-5 ? atan(vPos.z - impDir.z, vPos.x - impDir.x) : 0.0;
            if (isSolid) {
              if (cDepth > 1e-7) {
                float excMaskH = smoothstep(0.03, 0.42, uEH);
                if (vFaceType < 0.5 && rRatioH < 1.05) {
                  float bmH = smoothstep(1.04, 0.86, rRatioH) * excMaskH;
                  bowlMask = max(bowlMask, bmH);
                  float bDepthH = clamp((1.0 - rRatioH * rRatioH) * clamp(cDepth / max(curRadH * 0.35, 1e-6), 0.35, 1.5), 0.0, 1.0);
                  bowlDepthNorm = max(bowlDepthNorm, bDepthH * bmH);
                }
                if (vFaceType < 0.5 && rRatioH < 2.85) {
                  float rayModH = 0.5 + 0.5 * cos(rayAngH * 9.0 + sin(rayAngH * 4.0 + impDir.x * 19.0) * 1.3);
                  ejectaMask = max(ejectaMask, (1.0 - smoothstep(0.92, 2.25 + 0.45 * rayModH, rRatioH)) * excMaskH);
                  outerSinge = max(outerSinge, (1.0 - smoothstep(1.25, 2.85, rRatioH)) * excMaskH);
                }
                if (rRatioH < 1.65) {
                  float f = max(0.0, 1.0 - rRatioH / 1.65);
                  scorch = max(scorch, smoothstep(0.0, 0.72, f) * depthFade);
                  impactHeat = max(impactHeat, f * f * heatLvl * (0.03 + 0.97 * cooling) * depthFade);
                }
                // Branching radial fissures & concentric terrace slumps on Horizon slab!
                if (vFaceType < 0.5 && rRatioH > 0.52 && rRatioH < 2.55 && dXZ > 1e-5) {
                  float nFreqH = clamp(18.0 / max(cRadH, 0.0005), 24.0, 4800.0);
                  float fWarpH = (noise3(vPos * nFreqH + impDir * 7.3) - 0.5) * 1.45;
                  float nRaysH = 7.0 + floor(fract(abs(impDir.x * 17.3 + impDir.z * 31.7)) * 5.0);
                  float phaseRH = (rayAngH + fWarpH * 0.24) * (nRaysH * 0.5) + impDir.y * 9.0;
                  float crackWH = mix(0.085, 0.028, smoothstep(0.78, 2.45, rRatioH));
                  float radCrackH = (1.0 - smoothstep(0.0, crackWH, abs(sin(phaseRH))))
                                  * smoothstep(0.68, 0.92, rRatioH) * (1.0 - smoothstep(1.95, 2.48, rRatioH));
                  float rSH = rRatioH + fWarpH * 0.055;
                  float slumpH = max(1.0 - smoothstep(0.0, 0.048, abs(rSH - 0.95)), (1.0 - smoothstep(0.0, 0.052, abs(rSH - 1.22))) * 0.78);
                  float rupH = clamp(max(radCrackH, slumpH * 0.82) * smoothstep(0.06, 0.52, uEH), 0.0, 1.0);
                  if (rupH > 0.005) {
                    ruptureMask = max(ruptureMask, rupH);
                    ruptureHeat = max(ruptureHeat, rupH * heatLvl * cooling);
                    vec3 rDirH = vec3((vPos.x - impDir.x) / dXZ, 0.0, (vPos.z - impDir.z) / dXZ);
                    vec3 tOrthoH = vec3(-rDirH.z, 0.0, rDirH.x);
                    float sgnH = sin(phaseRH) >= 0.0 ? 1.0 : -1.0;
                    ruptureNormPush += (tOrthoH * (radCrackH * sgnH * 0.45) - rDirH * (slumpH * 0.50)) * smoothstep(0.06, 0.52, uEH);
                  }
                }
                if (uBodyId == 3 && vFaceType < 0.5 && rRatioH < 3.6) {
                  float rCavMaxH = curRadH * 1.28;
                  float tHoldH = clamp(0.35 + cRad * 32.0, 0.35, 3.2);
                  float cBoreH = 4.55e-5 * sqrt(clamp(uOceanHealth, 0.04, 1.0));
                  float refillFracH = clamp(cBoreH * max(0.0, age - tHoldH) / max(1e-7, rCavMaxH), 0.0, 1.0);
                  float dryFloorH = smoothstep(0.42, 0.12, uOceanHealth);
                  float activeCavH = max(dryFloorH, 1.0 - refillFracH);
                  float rCavH = rCavMaxH * activeCavH;
                  float wallWarpH = (noise3(vPos * 26.0 + vec3(uTime * 0.14)) - 0.5) * 0.10;
                  float rCavNoisyH = rCavH * (1.0 + wallWarpH);
                  float cavEdgeH = max(rCavMaxH * 0.065, 1.5e-6);
                  float cavHereH = (rCavH > 1e-7)
                    ? (1.0 - smoothstep(max(0.0, rCavNoisyH - cavEdgeH), rCavNoisyH + cavEdgeH, dXZ)) * excMaskH * smoothstep(0.0, 0.06, activeCavH)
                    : 0.0;
                  oceanCavity = max(oceanCavity, cavHereH);
                  float boreWH = max(rCavMaxH * 0.13, 2.5e-6);
                  float boreRimH = exp(-pow((dXZ - rCavNoisyH * 1.03) / boreWH, 2.0)) * excMaskH * smoothstep(0.0, 0.04, activeCavH) * (0.55 + 0.45 * smoothstep(0.0, 0.12, refillFracH));
                  float tCloseH = tHoldH + rCavMaxH / max(1e-7, cBoreH);
                  float closeAgeH = max(0.0, age - tCloseH);
                  float closeDecH = clamp(0.45 / sqrt(max(0.0005, cRad) * 20.0), 0.02, 0.65);
                  float closeSplashH = smoothstep(0.88, 1.0, refillFracH) * (1.0 - dryFloorH) * (1.0 - smoothstep(0.0, rCavMaxH * 0.55, dXZ)) * exp(-closeAgeH * closeDecH);
                  oceanCaldera = max(oceanCaldera, (1.0 - smoothstep(0.65, 1.38, rRatioH)) * smoothstep(0.15, 0.95, refillFracH) * (1.0 - dryFloorH) * exp(-closeAgeH * 0.025));
                  oceanFoam = max(oceanFoam, clamp(boreRimH + closeSplashH * 0.85, 0.0, 1.0));
                  if (rRatioH > 0.88 && rRatioH < 1.40) {
                    glacierMoat = max(glacierMoat, smoothstep(0.88, 1.00, rRatioH) * (1.0 - smoothstep(1.12, 1.38, rRatioH)) * excMaskH);
                  }
                }
              } else if (vFaceType < 0.5 && rRatioH < 2.55) {
                float abLobeH = 0.76 + 0.24 * cos(rayAngH * 7.0 + sin(rayAngH * 3.0 + impDir.z * 13.0) * 1.4);
                float abMH = (1.0 - smoothstep(0.12, 1.0, rRatioH / max(0.25, 2.5 * abLobeH))) * smoothstep(0.03, 0.35, uEH);
                airburstFootprint = max(airburstFootprint, abMH);
                airburstHeat = max(airburstHeat, abMH * abMH * heatLvl * exp(-age * 0.42));
              }
            } else if (isSun && rRatioH < 2.2) {
              float f = max(0.0, 1.0 - rRatioH / 2.2);
              solarFlare = max(solarFlare, f * f * heatLvl * exp(-age * 0.28) * depthFade);
            } else if (rRatioH < 1.8) {
              float f = max(0.0, 1.0 - rRatioH / 1.8);
              giantScar = max(giantScar, smoothstep(0.0, 0.78, f) * exp(-age * 0.012) * depthFade);
              plumeGlow = max(plumeGlow, f * f * heatLvl * exp(-age * 0.24) * depthFade);
            }
          }
          float maxAgeH = clamp(4.8 + cRad * 16.0, 4.8, 10.5);
          if (uShowShock > 0.5 && shockR > 0.005 && age < maxAgeH) {
            float waveFade = exp(-age * 0.62) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeH, maxAgeH * 0.68, age) / (1.0 + shockR * 1.15);
            if (vFaceType < 0.5) {
              float dW = dXZ - shockR * 1.35;
              float band = exp(-pow(dW / 0.032, 2.0));
              vec2 rDirXZ = dXZ > 0.001 ? (vPos.xz - impDir.xz) / dXZ : vec2(1.0, 0.0);
              shockNormPush += vec3(rDirXZ.x, 0.0, rDirXZ.y) * (band * waveFade * min(0.14, heatLvl * 0.07));
              shockRing = max(shockRing, band * waveFade * min(0.85, 0.32 + heatLvl * 0.28));
            } else {
              float pSpeed = (isSolid && r < outerCoreR && r > coreR) ? 0.78 : 1.0;
              // Synced 1.35 front with surface shockwave so P-wave connects seamlessly at the top cutaway rim!
              pWave = max(pWave, exp(-pow((d3 - shockR * 1.35 * pSpeed) / 0.042, 2.0)) * waveFade * min(0.95, heatLvl * 0.48));
              if (isSolid && r >= outerCoreR) {
                sWave = max(sWave, exp(-pow((d3 - shockR * 0.76) / 0.036, 2.0)) * waveFade * min(0.88, heatLvl * 0.44));
              }
            }
          }
          continue;
        }

        // Direct Cutaway / Slice wall viscoplastic melt crater (flagged via uImpAxis[i].w < 0.0!)
        if (uImpAxis[i].w < 0.0) {
          if (vFaceType > 0.5) {
            float dCut = length(vPos - impDir);
            float meltRad = max(0.018, cRad * 1.45);
            if (dCut < meltRad * 2.2) {
              // Viscoplastic mantle/core melt pool slowly heals over ~35s!
              float heal = exp(-age * 0.028);
              float mf = max(0.0, 1.0 - dCut / (meltRad * 1.85)) * heal;
              impactHeat = max(impactHeat, mf * mf * heatLvl * 1.35 * (0.25 + 0.75 * cooling));
              scorch = max(scorch, smoothstep(0.15, 0.85, mf) * 0.45);
            }
            if (uShowShock > 0.5 && shockR > 0.005 && age < 9.5) {
              float waveFade = exp(-age * 0.34) * smoothstep(0.0, 0.08, age) * smoothstep(9.5, 6.8, age) / (1.0 + shockR * 0.85);
              float pSpeedMod = isSolid ? ((r < outerCoreR && r > coreR) ? 0.78 : (r <= coreR ? 0.94 : 1.0)) : 0.92;
              pWave = max(pWave, exp(-pow((dCut - shockR * 0.96 * pSpeedMod) / 0.036, 2.0)) * waveFade * min(0.95, heatLvl * 0.48));
              if (isSolid && r >= outerCoreR && !blockedByOuterCore(impDir, vPos, outerCoreR)) {
                sWave = max(sWave, exp(-pow((dCut - shockR * 0.56) / 0.032, 2.0)) * waveFade * min(0.88, heatLvl * 0.44));
              }
            }
          }
          continue;
        }

        // Fast Float32 chord-squared early reject (mirrors SURVEY_FS — saves 16x trig/exp on distant pixels!)
        float stretch = max(1.0, uImpAxis[i].w);
        vec3 dChordE = dir - impDir;
        float ch2E = dot(dChordE, dChordE);
        float maxAgeE = clamp(4.8 + cRad * 16.0, 4.8, 11.5);
        bool shockOnE = (uShowShock > 0.5 && shockR > 0.005 && age < maxAgeE);
        float maxRangeE = isSolid ? (cRad * stretch * 3.65) : (isSun ? cRad * 2.65 : cRad * 9.5);
        if (!shockOnE && vFaceType < 0.5 && ch2E > maxRangeE * maxRangeE * 1.04) continue;

        float cosA = dot(dir, impDir);
        float ang = 2.0 * asin(clamp(sqrt(ch2E) * 0.5, 0.0, 1.0));
        float tExcS = clamp(0.65 + cRad * 1.95, 0.65, 1.85);
        float uES = clamp(age / tExcS, 0.0, 1.0);
        float curRadS = cRad * (0.20 + 0.80 * (1.0 - pow(1.0 - uES, 2.4)));

        if (isGas || isIce) {
          // Shoemaker-Levy 9 sheared dark stratospheric aerosol/soot scar & cooling plume core along zonal jet winds!
          float shearW = 1.0 + min(3.4, age * 0.09 * (0.45 + 0.55 * abs(sin(impDir.y * 12.0))));
          float maxGiant = curRadS * shearW * 2.1;
          if (vFaceType < 0.5 && ang < maxGiant) {
            vec3 eastDir = abs(impDir.y) < 0.98 ? normalize(vec3(-impDir.z, 0.0, impDir.x)) : vec3(1.0, 0.0, 0.0);
            vec3 northDir = cross(impDir, eastDir);
            vec3 tang = dir - impDir * cosA;
            float alongE = dot(tang, eastDir);
            float alongN = dot(tang, northDir);
            // Zonal wind shear tilts and stretches the dark cloud scar longitudinally over time!
            float windShift = age * 0.06 * sin(dir.y * 12.0);
            float shE = (alongE - alongN * clamp(windShift, -1.8, 1.8)) / shearW;
            float shR = length(vec2(shE, alongN * 1.15));
            float scarF = max(0.0, 1.0 - shR / max(0.004, curRadS * 1.75));
            float scarFade = exp(-age * 0.008);
            giantScar = max(giantScar, smoothstep(0.0, 0.78, scarF) * scarFade);
            float coreF = max(0.0, 1.0 - ang / max(0.003, curRadS * 1.15));
            plumeGlow = max(plumeGlow, coreF * coreF * heatLvl * exp(-age * 0.22));
          }
        } else if (isSun) {
          // Solar magnetic reconnection flare bloom + helioseismic excitation
          if (vFaceType < 0.5 && ang < curRadS * 2.6) {
            float fSun = max(0.0, 1.0 - ang / max(0.005, curRadS * 2.6));
            solarFlare = max(solarFlare, fSun * fSun * heatLvl * exp(-age * 0.26));
          }
        } else {
          // Solid terrestrial worlds: scale-independent bowls, grass-stripped ray ejecta, airburst footprints, ocean calderas & land rupture fissures!
          if (curRadS > 1e-7 && ang < curRadS * stretch * 3.6) {
            vec3 tang = dir - impDir * cosA;
            float tLen = length(tang);
            vec3 tUnit = tLen > 1e-6 ? (tang / tLen) : vec3(0.0, 1.0, 0.0);
            float effAng = ang;
            if (stretch > 1.04 && tLen > 0.0001) {
              float along = dot(tUnit, uImpAxis[i].xyz);
              float perp = sqrt(max(0.0, 1.0 - along * along));
              effAng = ang * sqrt((along * along) / (stretch * stretch) + perp * perp * (stretch * 0.72));
            }
            float rRatio = effAng / max(1e-7, curRadS);
            vec3 rRef = abs(impDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 rX = normalize(cross(rRef, impDir));
            vec3 rY = cross(impDir, rX);
            float rayAng = tLen > 1e-6 ? atan(dot(tang, rY), dot(tang, rX)) : 0.0;

            if (cDepth > 1e-7) {
              float excMask = smoothstep(0.03, 0.42, uES);
              if (vFaceType < 0.5 && rRatio < 1.05) {
                float bm = smoothstep(1.04, 0.86, rRatio) * excMask;
                bowlMask = max(bowlMask, bm);
                float bDepth = clamp((1.0 - rRatio * rRatio) * clamp(cDepth / max(curRadS * 0.35, 1e-7), 0.35, 1.5), 0.0, 1.0);
                bowlDepthNorm = max(bowlDepthNorm, bDepth * bm);
              }
              if (vFaceType < 0.5 && rRatio < 2.85) {
                float rayMod = 0.5 + 0.5 * cos(rayAng * 9.0 + sin(rayAng * 4.0 + impDir.x * 19.0) * 1.3);
                ejectaMask = max(ejectaMask, (1.0 - smoothstep(0.92, 2.25 + 0.45 * rayMod, rRatio)) * excMask);
                outerSinge = max(outerSinge, (1.0 - smoothstep(1.25, 2.85, rRatio)) * excMask);
              }
              if (rRatio < 1.65) {
                float f = max(0.0, 1.0 - rRatio / 1.65);
                scorch = max(scorch, smoothstep(0.0, 0.72, f));
                impactHeat = max(impactHeat, f * f * heatLvl * (0.03 + 0.97 * cooling));
              }
              // Analytic fragment-level 3D crater bowl & rim normal perturbation for sub-vertex small/medium craters on Globe!
              if (vFaceType < 0.5 && curRadS < 0.055 && curRadS > 1e-6 && tLen > 1e-5 && rRatio < 1.48) {
                float slopeMag = 0.0;
                if (rRatio < 1.0) {
                  slopeMag = -4.0 * rRatio * (1.0 - rRatio * rRatio) * min(0.85, (cDepth / curRadS) * 1.65);
                } else {
                  float rt = (rRatio - 1.0) / 0.48;
                  slopeMag = sin(rt * 3.14159) * min(0.45, (cDepth / curRadS) * 0.95);
                }
                float subFade = 1.0 - smoothstep(0.032, 0.055, curRadS);
                craterNormPush += tUnit * (clamp(slopeMag, -0.78, 0.78) * subFade * 0.65);
              }
              // Land Rupture: branching radial fault fissures (0.78..2.45 R) + scalloped concentric terrace slumps!
              if (vFaceType < 0.5 && rRatio > 0.52 && rRatio < 2.55 && tLen > 1e-6) {
                float nFreq = clamp(18.0 / max(cRad, 0.00001), 24.0, 24000.0);
                float fWarp = (noise3(dir * nFreq + impDir * 7.3) - 0.5) * 1.45;
                float fWarp2 = (noise3(dir * (nFreq * 2.3) - impDir * 4.1) - 0.5) * 0.65;
                float nRays = 7.0 + floor(fract(abs(impDir.x * 17.3 + impDir.z * 31.7)) * 5.0);
                float phaseR = (rayAng + fWarp * 0.24 + fWarp2 * 0.12) * (nRays * 0.5) + impDir.y * 9.0;
                float radWave = abs(sin(phaseR));
                float crackW = mix(0.085, 0.028, smoothstep(0.78, 2.45, rRatio));
                float radCrack = (1.0 - smoothstep(0.0, crackW, radWave))
                               * smoothstep(0.68, 0.92, rRatio) * (1.0 - smoothstep(1.95, 2.48, rRatio));
                float slump = 0.0;
                if (cRad > 0.00025) {
                  float rS = rRatio + fWarp * 0.055;
                  float s1 = 1.0 - smoothstep(0.0, 0.042, abs(rS - 0.72));
                  float s2 = 1.0 - smoothstep(0.0, 0.048, abs(rS - 0.95));
                  float s3 = 1.0 - smoothstep(0.0, 0.052, abs(rS - 1.22));
                  slump = max(s1 * 0.85, max(s2, s3 * 0.78)) * smoothstep(0.00025, 0.0009, cRad);
                }
                float rup = clamp(max(radCrack, slump * 0.88) * smoothstep(0.06, 0.52, uES), 0.0, 1.0);
                if (rup > 0.005) {
                  ruptureMask = max(ruptureMask, rup);
                  ruptureHeat = max(ruptureHeat, rup * heatLvl * cooling);
                  vec3 tangOrtho = normalize(cross(impDir, tUnit));
                  float sideSgn = sin(phaseR) >= 0.0 ? 1.0 : -1.0;
                  ruptureNormPush += (tangOrtho * (radCrack * sideSgn * 0.48) - tUnit * (slump * 0.54)) * smoothstep(0.06, 0.52, uES);
                }
              }
              // Earth Deep Ocean Displacement Cavity, Real-Speed Shallow-Water Bore Refill (~198 m/s) & Polar Glacier Moat!
              if (uBodyId == 3 && vFaceType < 0.5 && rRatio < 3.6) {
                float rCavMax = curRadS * 1.28;
                float tHold = clamp(0.35 + cRad * 32.0, 0.35, 3.2);
                float cBore = 3.14e-5 * sqrt(clamp(uOceanHealth, 0.04, 1.0));
                float refillFrac = clamp(cBore * max(0.0, age - tHold) / max(1e-7, rCavMax), 0.0, 1.0);
                float dryFloor = smoothstep(0.42, 0.12, uOceanHealth);
                float activeCavFrac = max(dryFloor, 1.0 - refillFrac);
                float rCav = rCavMax * activeCavFrac;
                float excW = smoothstep(0.02, 0.35, uES);
                float wNFreq = clamp(28.0 / max(cRad, 1e-5), 28.0, 18000.0);
                float wallWarp = (noise3(dir * wNFreq + vec3(uTime * 0.14)) - 0.5) * 0.10;
                float rCavNoisy = rCav * (1.0 + wallWarp);
                float cavEdgeW = max(rCavMax * 0.065, 1.5e-6);
                float cavHere = (rCav > 1e-7)
                  ? (1.0 - smoothstep(max(0.0, rCavNoisy - cavEdgeW), rCavNoisy + cavEdgeW, effAng)) * excW * smoothstep(0.0, 0.06, activeCavFrac)
                  : 0.0;
                oceanCavity = max(oceanCavity, cavHere);
                float boreW = max(rCavMax * 0.13, 2.5e-6);
                float boreRim = exp(-pow((effAng - rCavNoisy * 1.03) / boreW, 2.0)) * excW * smoothstep(0.0, 0.04, activeCavFrac) * (0.55 + 0.45 * smoothstep(0.0, 0.12, refillFrac));
                float tClose = tHold + rCavMax / max(1e-7, cBore);
                float closeAge = max(0.0, age - tClose);
                float closeDecay = clamp(0.45 / sqrt(max(0.0005, cRad) * 20.0), 0.02, 0.65);
                float closeSplash = smoothstep(0.88, 1.0, refillFrac) * (1.0 - dryFloor) * (1.0 - smoothstep(0.0, rCavMax * 0.55, effAng)) * exp(-closeAge * closeDecay);
                float cald = (1.0 - smoothstep(0.65, 1.38, rRatio)) * smoothstep(0.15, 0.95, refillFrac) * (1.0 - dryFloor) * exp(-closeAge * 0.025);
                oceanCaldera = max(oceanCaldera, cald);
                oceanFoam = max(oceanFoam, clamp(boreRim + closeSplash * 0.85, 0.0, 1.0));
                if (rRatio > 0.88 && rRatio < 1.40) {
                  float gM = smoothstep(0.88, 1.00, rRatio) * (1.0 - smoothstep(1.12, 1.38, rRatio)) * excMask;
                  glacierMoat = max(glacierMoat, gM);
                }
              }
              // Airless Rocky Worlds (Moon & Mercury): bright radial crushed-regolith ejecta ray streaks!
              if (isAirless && vFaceType < 0.5 && curRadS > 0.002 && ang > curRadS * 0.85 && ang < curRadS * 3.6 && tLen > 0.0001) {
                float rayFreq = cos(rayAng * 11.0 + sin(rayAng * 5.0 + impDir.x * 23.0) * 1.4);
                float rayStreak = pow(max(0.0, 0.5 + 0.5 * rayFreq), 5.0) * (0.65 + 0.35 * sin(rayAng * 23.0 + impDir.z * 17.0));
                float radEnv = smoothstep(curRadS * 0.85, curRadS * 1.25, ang) * (1.0 - smoothstep(curRadS * 1.5, curRadS * 3.6, ang));
                ejectaRays = max(ejectaRays, rayStreak * radEnv * smoothstep(0.05, 0.55, uES) * 0.72);
              }
            } else if (vFaceType < 0.5 && ang < curRadS * 2.55) {
              // Airburst radial-lobed flash-scorch footprint (ZERO rock bowl, ZERO lava!)
              float abLobe = 0.76 + 0.24 * cos(rayAng * 7.0 + sin(rayAng * 3.0 + impDir.z * 13.0) * 1.4);
              float abR = ang / max(1e-7, curRadS * 2.5 * abLobe);
              float abM = (1.0 - smoothstep(0.12, 1.0, abR)) * smoothstep(0.03, 0.35, uES);
              airburstFootprint = max(airburstFootprint, abM);
              airburstHeat = max(airburstHeat, abM * abM * heatLvl * exp(-age * 0.42));
            }
          }
        }

        if (shockOnE) {
          float waveFade = exp(-age * 0.62) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeE, maxAgeE * 0.68, age) / (1.0 + shockR * 1.15);
          if (vFaceType < 0.5) {
            float antipodeAmp = 1.0 + 0.35 * smoothstep(2.65, 3.10, shockR) * smoothstep(2.75, 3.14, ang);
            float dW = ang - shockR;
            float bandW = max(0.016, 0.018 + shockR * 0.008);
            if (abs(dW) < bandW * 2.8) {
              float q = dW / bandW;
              float pulse = exp(-0.5 * q * q);
              float env = pulse * waveFade * min(1.05, 0.35 + heatLvl * 0.34) * antipodeAmp;
              vec3 wTang = dir - impDir * cosA;
              float wLen = length(wTang);
              vec3 wDir = wLen > 0.0001 ? wTang / wLen : vec3(0.0, 1.0, 0.0);
              // Zero lateral UV sliding on solid rock (prevents jello continents!); subtle shear only on fluid gas/ice giants!
              if (!isSolid) shockDisp += wDir * (env * 0.0040);
              shockNormPush += wDir * (cos(clamp(q, -2.2, 2.2) * 1.4) * env * 0.11);
              shockRing = max(shockRing, env * 0.52);
            }
          } else {
            vec3 impPt = impDir * 1.0;
            float d3 = length(vPos - impPt);
            float pSpeedMod = isSolid ? ((r < outerCoreR && r > coreR) ? 0.78 : (r <= coreR ? 0.94 : 1.0)) : 0.92;
            float pFront = shockR * 0.96 * pSpeedMod;
            float pBand = exp(-pow((d3 - pFront) / 0.034, 2.0));
            pWave = max(pWave, pBand * waveFade * min(0.95, heatLvl * 0.48));

            // Real geophysical shear-wave physics: ZERO S-waves in fluid/plasma interiors (Sun, Gas/Ice Giants) or blocked by liquid Outer Core!
            if (isSolid && r >= outerCoreR && !blockedByOuterCore(impPt, vPos, outerCoreR)) {
              float sFront = shockR * 0.56;
              float sBand = exp(-pow((d3 - sFront) / 0.030, 2.0));
              sWave = max(sWave, sBand * waveFade * min(0.88, heatLvl * 0.44));
            }
          }
        }
      }

      // ---- MODE B: SMOOTH GEOTHERMAL INTERIOR CUTAWAY CROSS-SECTION WALLS (ALL 10 SOLAR BODIES!) ----
      if (vFaceType > 0.5) {
        vec3 N = normalize(vNorm);
        // Organic mantle/plasma convection plumes + subtle radial turbulence
        vec3 convP = vec3(dir.xy * 4.2, r * 6.0 - uTime * 0.045);
        float swirl = fbm3(convP);
        float fine  = noise3(vPos * 18.0);
        // Smooth organic geothermal boundary undulation (eliminates harsh flat CAD stripes!)
        float rS = clamp(r + (swirl - 0.5) * 0.022, 0.0, 1.0);
        vec3 col;
        float tempK = 290.0;
        float emissive = 0.0;

        if (uBodyId == 0) {
          // SUN: Smooth continuous nuclear fusion core -> radiative zone -> boiling convective plasma!
          vec3 cCore = uCoreColor;
          vec3 cRad  = vec3(1.85, 1.48, 0.72);
          vec3 cConv = mix(vec3(1.55, 0.72, 0.12), vec3(1.90, 1.15, 0.34), swirl);
          vec3 cPhot = mix(vec3(1.70, 1.05, 0.25), vec3(2.15, 1.65, 0.65), fine);
          col = mix(cCore, cRad, smoothstep(coreR - 0.04, coreR + 0.10, rS));
          col = mix(col, cConv, smoothstep(outerCoreR - 0.08, outerCoreR + 0.08, rS));
          col = mix(col, cPhot, smoothstep(0.92, 0.99, rS));
          tempK = mix(15000000.0, 5778.0, smoothstep(0.0, 1.0, r));
          emissive = 1.0;
        } else if (uBodyId == 6 || uBodyId == 7) {
          // GAS GIANTS (Jupiter / Saturn): Dense rock-ice core -> liquid metallic H2 -> supercritical molecular H2 -> cloud envelope
          vec3 cCore = uCoreColor;
          vec3 cMetH = mix(vec3(0.46, 0.66, 0.98), vec3(0.76, 0.88, 1.12), swirl);
          vec3 cMolH = uBodyId == 6
            ? mix(vec3(0.68, 0.42, 0.22), vec3(0.86, 0.62, 0.36), swirl)
            : mix(vec3(0.76, 0.60, 0.34), vec3(0.92, 0.78, 0.48), swirl);
          vec3 cTop  = uBodyId == 6 ? vec3(0.84, 0.68, 0.50) : vec3(0.90, 0.82, 0.60);
          float mEnd = outerCoreR;
          col = mix(cCore, cMetH, smoothstep(coreR - 0.03, coreR + 0.09, rS));
          col = mix(col, cMolH, smoothstep(mEnd - 0.08, mEnd + 0.08, rS));
          col = mix(col, cTop, smoothstep(0.90, 0.99, rS));
          tempK = mix(uBodyId == 6 ? 24000.0 : 12000.0, uBodyId == 6 ? 165.0 : 134.0, smoothstep(0.0, 1.0, r));
          emissive = mix(0.88, 0.14, smoothstep(0.15, 0.92, r));
        } else if (uBodyId == 8 || uBodyId == 9) {
          // ICE GIANTS (Uranus / Neptune): Silicate core -> superionic water-ammonia-methane mantle -> cyan/cobalt atmosphere
          vec3 cCore = uCoreColor;
          vec3 cIce  = uBodyId == 8
            ? mix(vec3(0.10, 0.42, 0.56), vec3(0.24, 0.62, 0.74), swirl)
            : mix(vec3(0.08, 0.26, 0.62), vec3(0.18, 0.44, 0.84), swirl);
          vec3 cAtm  = uBodyId == 8 ? vec3(0.58, 0.88, 0.94) : vec3(0.22, 0.48, 0.92);
          col = mix(cCore, cIce, smoothstep(coreR - 0.03, coreR + 0.09, rS));
          col = mix(col, cAtm, smoothstep(outerCoreR - 0.06, outerCoreR + 0.10, rS));
          tempK = mix(uBodyId == 8 ? 5000.0 : 5400.0, uBodyId == 8 ? 76.0 : 72.0, smoothstep(0.0, 1.0, r));
          emissive = mix(0.65, 0.12, smoothstep(0.18, 0.86, r));
        } else {
          // TERRESTRIAL WORLDS (Earth, Moon, Mars, Mercury, Venus) — Oceanic Basalt vs Thick Continental Granite Crust!
          float innerR = coreR;
          float outerR = outerCoreR;
          float lowMR  = uBodyId == 1 ? 0.88 : 0.74;
          float earthLandC = 0.5;
          float earthSeaC  = 0.505;
          bool isContCut = false;
          if (uBodyId == 3) {
            earthLandC = fbm4(dir * 2.15 + vec3(1.3, -0.7, 2.1));
            earthSeaC = 0.505 - (1.0 - uOceanHealth) * 0.24;
            isContCut = earthLandC > earthSeaC;
          }
          // Real Moho crustal thickness contrast: thin dense oceanic basalt (~7 km) vs thick buoyant continental granite (~45 km)!
          float upMR = uBodyId == 1 ? 0.94 : (uBodyId == 3 ? (isContCut ? 0.916 : 0.958) : 0.895);

          vec3 cInner = mix(uCoreColor, uCoreColor * vec3(0.82, 0.66, 0.42), clamp(r / max(0.05, innerR), 0.0, 1.0));
          vec3 cOuter = mix(vec3(1.32, 0.68, 0.12), vec3(1.04, 0.34, 0.05), clamp((r - innerR) / max(0.05, outerR - innerR), 0.0, 1.0)) * (0.88 + swirl * 0.26);
          vec3 cLowM  = mix(vec3(0.84, 0.22, 0.05), vec3(0.46, 0.10, 0.04), clamp((r - outerR) / max(0.05, lowMR - outerR), 0.0, 1.0)) + vec3(0.20, 0.06, 0.01) * (swirl - 0.45);
          vec3 cUpM   = mix(vec3(0.38, 0.10, 0.06), vec3(0.22, 0.09, 0.08), clamp((r - lowMR) / max(0.05, upMR - lowMR), 0.0, 1.0)) + vec3(0.10, 0.03, 0.02) * (swirl - 0.45);
          vec3 earthCrustCol = isContCut ? vec3(0.38, 0.34, 0.30) : vec3(0.18, 0.20, 0.23);
          vec3 cCrust = (uBodyId == 4 ? vec3(0.46, 0.46, 0.48) : (uBodyId == 5 ? vec3(0.56, 0.28, 0.18) : (uBodyId == 1 ? vec3(0.38, 0.36, 0.34) : (uBodyId == 3 ? earthCrustCol : vec3(0.32, 0.29, 0.26))))) * (0.84 + fine * 0.30);

          // Cool muted mantle on geologically quieter Moon/Mercury/Mars/Moons; icy subsurface ocean on icy moons!
          if (uBodyId == 4) { cLowM *= 0.62; cUpM = mix(cUpM, vec3(0.26, 0.23, 0.22), 0.55); }
          else if (uBodyId == 5) { cLowM *= 0.80; }
          else if (uBodyId >= 10) {
            if (uMoonFeat.w > 0.35 || uMoonFeat.w < -0.2) {
              cOuter = mix(vec3(0.42, 0.36, 0.32), vec3(0.30, 0.26, 0.24), swirl);
              cLowM  = mix(vec3(0.10, 0.36, 0.62), vec3(0.18, 0.54, 0.78), swirl);
              cUpM   = mix(vec3(0.30, 0.58, 0.78), vec3(0.68, 0.80, 0.88), swirl);
            } else if (uMoonFeat.z > 0.85) {
              cLowM  = mix(vec3(1.15, 0.34, 0.06), vec3(0.82, 0.20, 0.04), swirl);
              cUpM   = mix(vec3(0.75, 0.26, 0.06), vec3(0.48, 0.16, 0.05), swirl);
            } else {
              cLowM *= 0.50; cUpM = mix(cUpM, vec3(0.24, 0.22, 0.21), 0.65);
            }
            cCrust = mix(uMoonColA, uMoonColB, 0.55) * (0.84 + fine * 0.30);
          }

          vec3 cSurf = cCrust;
          if (uBodyId == 3) {
            cSurf = isContCut ? vec3(0.22, 0.44, 0.24) : vec3(0.06, 0.38, 0.72);
          }

          // Smooth overlapping geothermal transition bands (no jagged step edges!)
          col = cInner;
          col = mix(col, cOuter, smoothstep(innerR - 0.032, innerR + 0.038, rS));
          col = mix(col, cLowM,  smoothstep(outerR - 0.038, outerR + 0.044, rS));
          col = mix(col, cUpM,   smoothstep(lowMR  - 0.048, lowMR  + 0.048, rS));
          col = mix(col, cCrust, smoothstep(upMR   - 0.026, upMR   + 0.024, rS));
          col = mix(col, cSurf,  smoothstep(0.962, 0.990, r));

          float bodyCoreT = uBodyId == 1 ? 2000.0 : (uBodyId == 2 ? 5100.0 : (uBodyId == 4 ? 1600.0 : (uBodyId == 5 ? 2200.0 : (uBodyId >= 10 ? (uMoonFeat.z > 0.85 ? 1800.0 : 650.0) : 5700.0))));
          float bodySurfT = uBodyId == 1 ? 440.0  : (uBodyId == 2 ? 737.0  : (uBodyId == 4 ? 220.0  : (uBodyId == 5 ? 210.0  : (uBodyId >= 10 ? 110.0 : 288.0))));
          tempK = mix(bodyCoreT, bodySurfT, smoothstep(0.05, 0.96, r));
          emissive = mix(0.98, 0.05, smoothstep(outerR * 0.7, upMR + 0.04, rS));
          if (uBodyId == 4 || (uBodyId >= 10 && uMoonFeat.z < 0.85)) emissive *= 0.42;
        }

        // Gentle velvet Cutaway AO scaled to the body's real core radius!
        float socketAO = smoothstep(coreR * 0.82, coreR * 1.38, r) * 0.14 + 0.86;
        float rimBevel = 1.0 - smoothstep(0.955, 1.0, r) * 0.14;
        float cornerAO = smoothstep(0.0, 0.14, max(abs(vPos.x), abs(vPos.z))) * 0.12 + 0.88;

        float totalTemp = tempK + impactHeat * 4000.0 + (pWave + sWave) * 650.0;
        if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(totalTemp), 1.0); return; }

        float ndl = max(0.0, dot(N, L));
        float shade = mix(0.36 + 0.68 * ndl, 1.0, emissive) * socketAO * rimBevel * cornerAO;
        col *= shade;

        if (impactHeat > 0.08) {
          float cracks = pow(1.0 - abs(noise3(vPos * 18.0) * 2.0 - 1.0), 2.8);
          vec3 bb = blackbody(1050.0 + impactHeat * 1850.0 + cracks * 1500.0);
          col = mix(col, bb, clamp(impactHeat * (0.40 + 0.65 * cracks), 0.0, 0.92));
        }

        // Crisp dark-lipped magma fault fissures
        if (isSolid && vCrack > 0.06 && r > 0.46) {
          float fCr = 0.65 + 0.35 * noise3(vPos * 22.0);
          float cStr = vCrack * fCr;
          if (uBreakage > 0.72 && cStr > 0.70 && r > 0.56) discard;
          vec3 scorchLip = vec3(0.06, 0.04, 0.04);
          vec3 lavaCore = blackbody(1650.0 + cStr * 2500.0 + uBreakage * 800.0);
          col = mix(col, scorchLip, smoothstep(0.06, 0.32, cStr) * 0.75);
          col = mix(col, lavaCore, smoothstep(0.28, 0.78, cStr) * 0.95);
        }

        // Molten dissolution rim + Dual Seismic Waves (P-wave cyan-white, S-wave warm amber-magenta!)
        col += blackbody(3400.0) * dissRim;
        col += vec3(0.55, 0.90, 1.25) * pWave * 0.72;
        col += vec3(1.25, 0.58, 0.22) * sWave * 0.68;
        fragColor = vec4(filmicTonemap(col, uExposure), 1.0);
        return;
      }

      // ---- MODE C: 3D OUTER PLANETARY / SOLAR SURFACE (ALL 10 SOLAR BODIES!) ----
      vec3 dirDisp = uIsHorizon > 0.5 ? dir : normalize(dir + shockDisp);
      vec3 terrainCoord = uIsHorizon > 0.5
        ? vec3((vPos.x + shockDisp.x) * 1.15 + 1.3, 0.65, (vPos.z + shockDisp.z) * 1.15 + 2.1)
        : (dirDisp * 2.15 + vec3(1.3, -0.7, 2.1));
      // Gate solid-continent FBM & skip 8 wasted noise3 calls on Earth's 71% ocean!
      float landH = (isSolid && !isAirless) ? fbm4(terrainCoord) : 0.55;
      float lat = uIsHorizon > 0.5 ? 0.35 : abs(dirDisp.y);
      float seaBase = uIsHorizon > 0.5 ? 0.485 : 0.505;
      float seaLevel = seaBase - (1.0 - uOceanHealth) * 0.24;
      bool isOcean = (uBodyId == 3) && (landH <= seaLevel);
      bool needSurfaceNoise = (!isSun && (!isOcean || oceanCavity > 0.01 || lat > 0.76));
      float detail = needSurfaceNoise ? fbm3(terrainCoord * 4.6 + vec3(-2.1, 1.4, 0.6)) : 0.5;
      float ridgeM = (isSolid && !isOcean) ? (1.0 - abs(fbm3(dirDisp * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0)) : 0.0;
      float fineH  = (isSolid && (!isOcean || oceanCavity > 0.01))
        ? (0.65 * noise3(terrainCoord * 22.0 + vec3(3.1, -1.9, 2.4)) + 0.35 * noise3(terrainCoord * 54.0 + vec3(-1.2, 4.3, -2.7)))
        : 0.5;

      // Sculpted 3D geometric normal + fast screen-space derivative mountain relief + orbital ocean capillary glitter + sub-vertex crater relief!
      vec3 smoothN = normalize(vNorm);
      vec3 dPdxE = dFdx(vPos);
      vec3 dPdyE = dFdy(vPos);
      vec3 geomN = normalize(cross(dPdxE, dPdyE));
      if (dot(geomN, smoothN) < 0.0) geomN = -geomN;
      bool hasRelief = isSolid && !isOcean;
      vec3 microBump = vec3(0.0);
      if (hasRelief) {
        float mH0 = ridgeM * ridgeM * 0.14 + detail * 0.05 + fineH * 0.022;
        float dhx = clamp(dFdx(mH0), -0.14, 0.14);
        float dhy = clamp(dFdy(mH0), -0.14, 0.14);
        float pxInv = 1.0 / max(1e-5, length(dPdxE) + length(dPdyE));
        microBump = clamp(-(dPdxE * dhx + dPdyE * dhy) * pxInv * 1.15, vec3(-0.34), vec3(0.34));
      } else if (isOcean) {
        // Subtle NASA/ISS-style wind-roughened capillary wave micro-ripple so orbital sun-glint glitters naturally!
        float wH0 = fbm2(dirDisp * 44.0 + vec3(uTime * 0.035, -uTime * 0.025, 0.0)) * 0.055;
        float wdx = clamp(dFdx(wH0), -0.06, 0.06);
        float wdy = clamp(dFdy(wH0), -0.06, 0.06);
        float pxInvW = 1.0 / max(1e-5, length(dPdxE) + length(dPdyE));
        microBump = clamp(-(dPdxE * wdx + dPdyE * wdy) * pxInvW * 0.90, vec3(-0.14), vec3(0.14));
      }

      float reliefWeight = clamp((vCraterDepth + vCraterRim) * 8.5 + (isOcean || !isSolid ? 0.12 : (uIsHorizon > 0.5 ? 0.76 : 0.44)), 0.0, 0.90);
      vec3 surfN = normalize(mix(smoothN, geomN, reliefWeight) + microBump + (isOcean ? vec3(0.0) : (craterNormPush + ruptureNormPush)) - shockNormPush);

      float ndlRaw = dot(smoothN, L);
      float ndl = dot(surfN, L);
      float day = (uIsHorizon > 0.5 || isSun) ? 1.0 : smoothstep(-0.14, 0.22, ndlRaw);
      float diff = max(0.0, ndl);

      // Cheap 1-tap sun-offset cloud shadow on Earth's sunlit surface!
      float clSh = 0.0;
      if (uBodyId == 3) {
        float rotC = uTime * 0.022;
        float ca = cos(rotC), sa = sin(rotC);
        vec3 shDir = normalize(dir + L * 0.024);
        vec3 rSh = vec3(shDir.x * ca - shDir.z * sa, shDir.y, shDir.x * sa + shDir.z * ca);
        clSh = smoothstep(0.52, 0.74, fbm3(rSh * 3.6 + vec3(0.0, rSh.y * 1.1, 0.0))) * day * (1.0 - uBreakage);
        diff *= (1.0 - clSh * 0.34);
      }

      // Analytic planetary ring shadow cast onto Saturn (7) and Uranus (8) sunlit cloud tops!
      if ((uBodyId == 7 || uBodyId == 8) && uIsHorizon < 0.5 && day > 0.01) {
        float rTilt = uBodyId == 7 ? 0.44 : 1.48;
        float rIn   = uBodyId == 7 ? 1.24 : 1.48;
        float rOut  = uBodyId == 7 ? 2.34 : 1.88;
        vec3 rN = vec3(0.0, cos(rTilt), sin(rTilt));
        float denomR = dot(L, rN);
        if (abs(denomR) > 0.001) {
          float tR = -dot(vPos, rN) / denomR;
          if (tR > 0.0) {
            float rHit = length(vPos + L * tR);
            if (rHit >= rIn && rHit <= rOut) {
              float rr = (rHit - rIn) / (rOut - rIn);
              float rOp;
              if (uBodyId == 8) {
                rOp = (0.16 + 0.24 * smoothstep(0.35, 0.85, sin(rr * 42.0) * 0.5 + 0.5)) * 0.65;
              } else {
                float cR = smoothstep(0.0, 0.18, rr) * 0.36;
                float bR = smoothstep(0.18, 0.24, rr) * (1.0 - smoothstep(0.56, 0.60, rr)) * 0.88;
                float aR = smoothstep(0.66, 0.70, rr) * (1.0 - smoothstep(0.94, 0.98, rr)) * 0.68;
                float encke = 1.0 - 0.75 * exp(-pow((rr - 0.86) / 0.012, 2.0));
                rOp = max(cR, max(bR, aR * encke)) * (0.78 + 0.22 * sin(rr * 135.0));
              }
              diff *= (1.0 - clamp(rOp * 0.78, 0.0, 0.82));
            }
          }
        }
      }

      vec3 col;
      float specStr = 0.0;
      float tempK = 288.0;
      float polarIceG = 0.0;
      float desertG = 0.0;

      if (uBodyId == 0) {
        // SUN: Boiling convective photosphere granules + magnetic sunspots + limb darkening!
        float gran = fbm4(dirDisp * 14.0 + vec3(uTime * 0.08, -uTime * 0.05, uTime * 0.06));
        float cell = fbm3(dirDisp * 32.0 - vec3(uTime * 0.12));
        float spot = smoothstep(0.76, 0.86, fbm3(dirDisp * 5.2 + vec3(1.7, -0.8, 2.3)));
        float limbDark = pow(max(0.12, dot(smoothN, V)), 0.48);
        vec3 plasma = mix(vec3(1.55, 0.58, 0.08), vec3(2.35, 1.72, 0.55), clamp(gran * 0.72 + cell * 0.45, 0.0, 1.0));
        plasma = mix(plasma, vec3(0.28, 0.09, 0.02), spot * 0.82);
        col = plasma * (0.65 + 0.48 * limbDark);
        tempK = 5778.0 - spot * 1800.0;
      } else if (uBodyId == 4 || uBodyId == 1) {
        // MOON & MERCURY: Bright anorthosite highlands, dark basalt maria & crisp 2-scale cellular Voronoi craters!
        float maria = smoothstep(0.46, 0.62, fbm4(dirDisp * 2.4 + vec3(uBodyId == 4 ? 0.5 : 3.2, -1.1, 1.9)));
        vec2 cBig = craterCell(dirDisp * (uBodyId == 4 ? 7.2 : 8.6) + vec3(uBodyId == 4 ? 1.4 : 4.2));
        vec2 cSml = craterCell(dirDisp * (uBodyId == 4 ? 17.5 : 21.0) + vec3(-2.3, 3.1, 1.7));
        float cBowl = clamp(cBig.x * 0.72 + cSml.x * 0.45, 0.0, 1.0);
        float cRim  = clamp(cBig.y * 0.75 + cSml.y * 0.50, 0.0, 1.0);
        vec3 hiCol = uBodyId == 4 ? vec3(0.66, 0.67, 0.69) : vec3(0.56, 0.52, 0.48);
        vec3 maCol = uBodyId == 4 ? vec3(0.25, 0.26, 0.29) : vec3(0.32, 0.29, 0.27);
        col = mix(maCol, hiCol, maria) * (0.78 + detail * 0.36 + fineH * 0.10);
        // Darken recessed circular crater bowls & brighten raised ejecta rims!
        col = mix(col, col * 0.66, cBowl * 0.58);
        col = mix(col, hiCol * 1.24, cRim * 0.42);
        // Bright crushed-regolith impact crater ejecta ray streaks!
        col = mix(col, hiCol * 1.32, ejectaRays * 0.68);
        tempK = uBodyId == 4 ? 220.0 : 440.0;
      } else if (uBodyId == 2) {
        // VENUS: Volcanic sulfur-ochre basalt plains + lowland glowing lava fissure veins (matches SURVEY_FS!)
        vec3 vDark = vec3(0.38, 0.22, 0.10);
        vec3 vOchre = vec3(0.76, 0.54, 0.26);
        col = mix(vDark, vOchre, smoothstep(0.32, 0.72, landH)) * (0.78 + detail * 0.40);
        float vLow = smoothstep(0.50, 0.36, landH);
        float vCrackE = pow(1.0 - abs(fbm3(dirDisp * 34.0 + vec3(2.1, -1.3, 4.4)) * 2.0 - 1.0), 5.0);
        col += blackbody(1350.0 + vCrackE * 1100.0) * vLow * vCrackE * 0.42;
        tempK = 737.0 + vLow * vCrackE * 420.0;
      } else if (uBodyId == 5) {
        // MARS: Rusty iron-oxide deserts, dark Syrtis basalt basins, Valles-style canyon rifts & polar ice caps!
        vec3 rust   = vec3(0.72, 0.31, 0.16);
        vec3 ochre  = vec3(0.86, 0.50, 0.28);
        vec3 basalt = vec3(0.30, 0.15, 0.11);
        float darkBasin = smoothstep(0.56, 0.76, fbm3(dirDisp * 3.2 + vec3(-1.8, 0.9, 2.5)));
        float riftBand = (1.0 - smoothstep(0.0, 0.065, abs(fbm3(dirDisp * 4.8 + vec3(2.1, -0.4, 1.3)) - 0.50))) * (1.0 - smoothstep(0.18, 0.44, lat));
        col = mix(basalt, rust, smoothstep(0.34, 0.62, landH));
        col = mix(col, ochre, smoothstep(0.45, 0.78, detail) * 0.65);
        col = mix(col, basalt * 0.82, clamp(darkBasin * 0.58 + riftBand * 0.62, 0.0, 0.78));
        col *= (0.82 + ridgeM * 0.28);
        float cap = smoothstep(0.87 + (detail - 0.5) * 0.06, 0.93, lat);
        col = mix(col, vec3(0.92, 0.93, 0.96), cap);
        tempK = 210.0 - cap * 60.0;
      } else if (uBodyId == 6 || uBodyId == 7) {
        // JUPITER & SATURN: Turbulent sheared zonal jet streams + storms (Great Red Spot & white ovals on Jupiter!)
        float shear = (fbm3(dirDisp * 5.5 + vec3(uTime * 0.015, 0.0, 0.0)) - 0.5) * 0.24;
        float yBand = dirDisp.y * (uBodyId == 6 ? 11.5 : 14.0) + shear * (uBodyId == 6 ? 3.2 : 1.4);
        float b1 = 0.5 + 0.5 * sin(yBand * 3.14159);
        float b2 = 0.5 + 0.5 * cos(yBand * 6.28318 + detail * 2.2);
        if (uBodyId == 6) {
          vec3 cream = vec3(0.90, 0.84, 0.74);
          vec3 rust  = vec3(0.72, 0.40, 0.24);
          vec3 ochre = vec3(0.82, 0.64, 0.42);
          col = mix(rust, cream, smoothstep(0.22, 0.78, b1));
          col = mix(col, ochre, b2 * 0.42);
          // Anticyclonic white storm ovals along southern temperate jet stream
          float ovalLat = exp(-pow((dirDisp.y + 0.48) / 0.045, 2.0));
          float ovalWave = smoothstep(0.74, 0.94, sin(atan(dirDisp.z, dirDisp.x) * 6.0 + uTime * 0.04 + shear * 4.0) * 0.5 + 0.5);
          col = mix(col, vec3(0.96, 0.94, 0.90), ovalLat * ovalWave * 0.68);
          // Poleward dusky blue-slate darkening
          col = mix(col, vec3(0.46, 0.48, 0.54), smoothstep(0.68, 0.96, lat) * 0.52);
          vec3 grsP = normalize(vec3(0.72, -0.36, 0.59));
          vec3 dv = dirDisp - grsP;
          float dSpot = length(vec3(dv.x * 0.65, dv.y * 1.45, dv.z * 0.65));
          float spotM = 1.0 - smoothstep(0.06, 0.16, dSpot);
          col = mix(col, vec3(0.86, 0.30, 0.18) * (0.85 + 0.3 * sin(dSpot * 55.0)), spotM * 0.92);
          tempK = 165.0;
        } else {
          vec3 paleGold = vec3(0.92, 0.86, 0.68);
          vec3 warmTan  = vec3(0.78, 0.68, 0.48);
          vec3 polarTeal = vec3(0.56, 0.62, 0.58);
          col = mix(warmTan, paleGold, smoothstep(0.25, 0.75, b1 * 0.7 + b2 * 0.3));
          col = mix(col, polarTeal, smoothstep(0.78, 0.96, lat) * 0.55);
          tempK = 134.0;
        }
        // Shoemaker-Levy 9 sheared dark stratospheric aerosol/soot scar!
        col = mix(col, vec3(0.09, 0.06, 0.05) * (0.75 + detail * 0.4), clamp(giantScar * 0.88, 0.0, 0.88));
      } else if (uBodyId == 8 || uBodyId == 9) {
        // URANUS & NEPTUNE: Serene cyan-aquamarine / deep cobalt banded methane worlds!
        float shear = (fbm3(dirDisp * 4.5 + vec3(uTime * 0.02, 0.0, 0.0)) - 0.5) * 0.18;
        float band = 0.5 + 0.5 * sin((dirDisp.y * 9.0 + shear * 2.5) * 3.14159);
        if (uBodyId == 8) {
          col = mix(vec3(0.46, 0.80, 0.86), vec3(0.66, 0.92, 0.95), band * 0.6 + detail * 0.3);
          tempK = 76.0;
        } else {
          col = mix(vec3(0.11, 0.28, 0.76), vec3(0.26, 0.52, 0.96), band * 0.65 + detail * 0.25);
          float cirrus = smoothstep(0.72, 0.88, fbm3(dirDisp * vec3(4.0, 18.0, 4.0) + vec3(uTime * 0.03)));
          col = mix(col, vec3(0.78, 0.88, 1.0), cirrus * 0.48);
          tempK = 72.0;
        }
        // Dark sheared methane storm vortex scar!
        vec3 vortexCol = uBodyId == 8 ? vec3(0.07, 0.20, 0.28) : vec3(0.04, 0.09, 0.28);
        col = mix(col, vortexCol, clamp(giantScar * 0.85, 0.0, 0.85));
      } else if (uBodyId >= 10) {
        // UNIVERSAL MOONS & DWARF PLANETS (Io, Europa, Ganymede, Callisto, Titan, Enceladus, Iapetus, Pluto, Ceres, etc.!)
        float tMix = smoothstep(0.34, 0.68, landH);
        if (uMoonFeat.w < -0.2) {
          // Iconic two-tone Cassini Regio hemisphere dichotomy (Iapetus!)
          float hemi = smoothstep(-0.22, 0.26, dirDisp.x + (detail - 0.5) * 0.35);
          tMix = mix(tMix, hemi, clamp(-uMoonFeat.w, 0.0, 1.0));
        }
        col = mix(uMoonColA, uMoonColB, tMix) * (0.80 + detail * 0.34 + fineH * 0.08);
        if (uMoonFeat.x > 0.05) {
          vec2 cBig = craterCell(dirDisp * 7.8 + vec3(2.1, -1.3, 3.4));
          vec2 cSml = craterCell(dirDisp * 19.0 + vec3(-1.7, 2.8, 0.9));
          float cBowl = clamp(cBig.x * 0.70 + cSml.x * 0.42, 0.0, 1.0) * uMoonFeat.x;
          float cRim  = clamp(cBig.y * 0.72 + cSml.y * 0.45, 0.0, 1.0) * uMoonFeat.x;
          col = mix(col, col * 0.62, cBowl * 0.56);
          col = mix(col, mix(uMoonColB, uMoonColC, 0.45) * 1.18, cRim * 0.44);
        }
        if (uMoonFeat.y > 0.05) {
          // Crisscrossing icy tectonic lineae, sulci grooves & Enceladus blue tiger stripes!
          float l1 = 1.0 - smoothstep(0.0, 0.048, abs(fbm3(dirDisp * 7.5 + vec3(1.2, -2.4, 0.8)) - 0.50));
          float l2 = 1.0 - smoothstep(0.0, 0.040, abs(fbm3(dirDisp * 13.5 + vec3(-3.1, 0.7, 2.2)) - 0.50));
          float lineae = clamp(max(l1, l2 * 0.82), 0.0, 1.0) * uMoonFeat.y;
          col = mix(col, uMoonColC, lineae * 0.74);
        }
        if (uMoonFeat.z > 0.85) {
          // Io: dark volcanic silicate calderas + glowing orange-hot lava plumes!
          float cald = smoothstep(0.70, 0.83, fbm3(dirDisp * 9.5 + vec3(3.4, -1.2, 2.1)));
          col = mix(col, vec3(0.08, 0.05, 0.04), cald * 0.82);
          float vent = smoothstep(0.79, 0.87, fbm3(dirDisp * 9.5 + vec3(3.4, -1.2, 2.1)));
          col += blackbody(1550.0 + vent * 1200.0) * vent * 0.95;
          tempK = 130.0 + vent * 950.0;
        } else if (uMoonFeat.z > 0.65) {
          // Pluto: bright smooth Tombaugh Regio nitrogen-ice heart basin!
          vec3 heartP = normalize(vec3(0.62, 0.06, 0.78));
          float dH = length(dirDisp - heartP);
          float heartM = 1.0 - smoothstep(0.28, 0.44, dH + (detail - 0.5) * 0.12);
          col = mix(col, uMoonColC, heartM * 0.92);
          tempK = 44.0;
        } else if (uMoonFeat.z > 0.15) {
          // Ceres / Callisto / Umbriel: bright Occator salt faculae / fresh icy crater rays!
          float spotM = smoothstep(0.76, 0.85, fbm3(dirDisp * 12.0 + vec3(1.1, 2.3, -1.7))) * uMoonFeat.z;
          col = mix(col, uMoonColC * 1.15, spotM * 0.85);
          tempK = 145.0;
        } else if (uMoonFeat.w > 0.25 && uMoonFeat.w < 0.35 && landH < 0.41) {
          // Titan: dark specular hydrocarbon/methane polar & lowland seas!
          col = mix(col, uMoonColC, smoothstep(0.41, 0.34, landH) * 0.88);
          specStr = 0.52;
          tempK = 94.0;
        } else {
          tempK = uMoonFeat.w > 0.35 ? 85.0 : 180.0;
        }
        col = mix(col, uMoonColB * 1.28, ejectaRays * 0.65);
        if (uMoonFeat.w > 0.35) specStr = max(specStr, 0.14 * uMoonFeat.w);
      } else if (lat > 0.84 + (detail - 0.5) * 0.09 && uOceanHealth > 0.45) {
        col = vec3(0.88, 0.93, 0.97);
        specStr = 0.10;
        tempK = 248.0;
        polarIceG = 1.0;
      } else if (isOcean) {
        float shallow = smoothstep(seaLevel - 0.14, seaLevel, landH);
        vec3 deepCol = vec3(0.022, 0.13, 0.34);
        vec3 midCol  = vec3(0.042, 0.27, 0.55);
        vec3 shoal   = vec3(0.078, 0.53, 0.68);
        col = mix(deepCol, midCol, smoothstep(seaLevel - 0.22, seaLevel - 0.04, landH));
        col = mix(col, shoal, pow(shallow, 3.0));
        if (oceanCavity > 0.01) {
          vec3 seabedCol = mix(vec3(0.055, 0.062, 0.068), vec3(0.14, 0.13, 0.12), detail) * (0.72 + 0.35 * fineH);
          col = mix(col, seabedCol, oceanCavity);
        }
        if (oceanCaldera > 0.01 || oceanFoam > 0.01) {
          col = mix(col, vec3(0.10, 0.62, 0.72), clamp(oceanCaldera * 0.82 * (1.0 - oceanCavity), 0.0, 0.82));
          col = mix(col, vec3(0.92, 0.96, 1.0), clamp(oceanFoam * 0.85, 0.0, 0.90));
        }
        specStr = mix(0.72 * (1.0 - clSh * 0.65), 0.22, oceanCavity) * (1.0 - clamp(oceanFoam * 0.78, 0.0, 0.78));
        tempK = 286.0 + oceanCaldera * 115.0 + oceanCavity * 160.0;
      } else {
        float elev = clamp((landH - seaBase) / 0.26, 0.0, 1.0);
        float slope = clamp(1.0 - dot(surfN, smoothN), 0.0, 1.0);
        if (landH <= seaBase) {
          col = mix(vec3(0.22, 0.18, 0.15), vec3(0.36, 0.28, 0.20), detail);
          tempK = 480.0;
        } else {
          vec3 sand   = vec3(0.66, 0.58, 0.42);
          vec3 forest = mix(vec3(0.10, 0.31, 0.14), vec3(0.22, 0.42, 0.17), detail);
          vec3 dirt   = mix(vec3(0.46, 0.35, 0.23), vec3(0.60, 0.48, 0.32), detail);
          vec3 stone  = mix(vec3(0.36, 0.34, 0.32), vec3(0.56, 0.54, 0.51), detail);
          vec3 ice    = vec3(0.90, 0.94, 0.98);
          float desertMask = smoothstep(0.45, 0.12, lat) * smoothstep(0.38, 0.68, detail);
          desertG = desertMask;
          col = mix(sand, forest, smoothstep(0.02, 0.10, elev));
          col = mix(col, dirt, desertMask * 0.75 + smoothstep(0.30, 0.58, elev) * 0.45);
          col = mix(col, stone, clamp(smoothstep(0.45, 0.78, elev) + smoothstep(0.06, 0.24, slope), 0.0, 1.0));
          float alpIce = smoothstep(0.76, 0.94, elev) * (1.0 - smoothstep(0.14, 0.30, slope)) * clamp(uOceanHealth * 1.4, 0.0, 1.0);
          col = mix(col, ice, alpIce);
          polarIceG = alpIce;
          col = mix(col, vec3(0.14, 0.11, 0.10), smoothstep(0.20, 0.75, uBreakage) * 0.85);
          tempK = 294.0 + uBreakage * 850.0;
        }
        specStr = 0.04;
      }

      // Scale-independent Solid Land Biome Destruction, Normalized Crater Bowls & Land Rupture Scars (Globe + Horizon!)
      if (isSolid && !isOcean) {
        if (uBodyId == 3 && outerSinge > 0.01) {
          col = mix(col, vec3(0.30, 0.23, 0.15) * (0.75 + detail * 0.4), clamp(outerSinge * 0.72 * (1.0 - polarIceG * 0.65), 0.0, 0.72));
        }
        if (ejectaMask > 0.01) {
          vec3 rawEj = uBodyId == 3
            ? mix(vec3(0.32, 0.26, 0.21), vec3(0.42, 0.38, 0.35), detail)
            : (uBodyId == 5 ? vec3(0.46, 0.24, 0.16) : vec3(0.34, 0.32, 0.30)) * (0.76 + detail * 0.44);
          if (uBodyId == 3 && desertG > 0.35) rawEj = mix(rawEj, vec3(0.68, 0.52, 0.33) * (0.80 + detail * 0.35), smoothstep(0.35, 0.72, desertG) * 0.80);
          if (uBodyId == 3 && polarIceG > 0.45) rawEj = mix(rawEj, vec3(0.68, 0.84, 0.94), smoothstep(0.45, 0.75, polarIceG) * 0.75);
          col = mix(col, rawEj, clamp(ejectaMask * 0.92, 0.0, 0.92));
        }
        if (uBodyId == 3 && polarIceG > 0.45 && glacierMoat > 0.01) {
          float moatW = glacierMoat * smoothstep(0.45, 0.75, polarIceG);
          col = mix(col, vec3(0.04, 0.16, 0.30), clamp(moatW * 0.84, 0.0, 0.84));
          specStr = max(specStr, moatW * 0.72);
        }
        if (airburstFootprint > 0.01) {
          col = mix(col, vec3(0.16, 0.12, 0.09) * (0.75 + detail * 0.4), clamp(airburstFootprint * 0.86 * (1.0 - polarIceG * 0.55), 0.0, 0.86));
        }
        float effBowlG = clamp(max(bowlMask, vCraterDepth > 0.015 ? 1.0 : 0.0), 0.0, 1.0);
        if (effBowlG > 0.01) {
          float depthNorm = clamp(max(vCraterDepth / 0.42, bowlDepthNorm * 0.55), 0.0, 1.0);
          vec3 bCol;
          float bTemp;
          if (vCraterDepth > 0.44) {
            bCol = mix(vec3(1.10, 0.42, 0.06), vec3(1.45, 1.05, 0.42), clamp((vCraterDepth - 0.44) / 0.28, 0.0, 1.0));
            bTemp = 4200.0;
          } else {
            bCol = mix(vec3(0.18, 0.16, 0.15), vec3(0.62, 0.15, 0.05), depthNorm) * (0.75 + detail * 0.5);
            bTemp = 450.0 + depthNorm * 2200.0;
          }
          if (uBodyId == 3 && desertG > 0.42) {
            // Vitrified olive-emerald desert trinitite glass floor sheen!
            float trinitite = smoothstep(0.42, 0.75, desertG) * (1.0 - smoothstep(0.40, 0.75, depthNorm));
            bCol = mix(bCol, vec3(0.32, 0.44, 0.30) * (0.78 + detail * 0.42), trinitite * 0.58);
          }
          if (uBodyId == 3 && polarIceG > 0.45) {
            vec3 glacG = vec3(0.45, 0.78, 0.96) * (0.76 + detail * 0.38);
            bCol = mix(bCol, glacG, smoothstep(0.45, 0.75, polarIceG) * (1.0 - smoothstep(0.28, 0.55, depthNorm)));
          }
          col = mix(col, bCol, effBowlG);
          tempK = mix(tempK, bTemp, effBowlG);
          specStr = max(specStr * (1.0 - effBowlG * 0.85), effBowlG * smoothstep(0.42, 0.75, desertG) * 0.45);
        }
        col = mix(col, vec3(0.08, 0.07, 0.07), scorch * 0.65);
        col = mix(col, vec3(0.042, 0.038, 0.038), clamp(ruptureMask * 0.88, 0.0, 0.88));
      }
      float totalTemp = tempK + (isOcean ? (impactHeat * 4600.0 * oceanCavity) : (impactHeat * 4600.0 + ruptureHeat * 2600.0 + airburstHeat * 1400.0)) + plumeGlow * 2800.0 + solarFlare * 9500.0 + vCrack * 2600.0 + shockRing * 450.0;

      vec3 lit;
      if (uThermal > 0.5) {
        // THERMAL (FLIR) MODE + Crisp Zero-Extra-Tap Topographic Elevation Contours!
        lit = thermalFLIR(totalTemp);
        if (isSolid) {
          float topoElev = (isOcean ? 0.0 : (max(0.0, (landH - seaLevel)) + ridgeM * ridgeM * 0.12)) + vCraterRim * 0.55 - vCraterDepth * 0.65;
          float tPhase = topoElev * 42.0;
          float tFw = max(0.024, fwidth(tPhase) * 1.25);
          float tMinor = 1.0 - smoothstep(0.0, tFw, abs(fract(tPhase) - 0.5));
          float tMajor = 1.0 - smoothstep(0.0, tFw * 0.45, abs(fract(tPhase * 0.20) - 0.5));
          float coastLine = (uBodyId == 3) ? (1.0 - smoothstep(0.0, max(0.004, fwidth(landH) * 1.6), abs(landH - seaLevel))) : 0.0;
          float limbCalm = smoothstep(0.12, 0.36, max(0.0, dot(smoothN, V)));
          float cMask = (isOcean ? 0.0 : clamp(tMinor * 0.18 + tMajor * 0.52, 0.0, 0.70) * limbCalm) + coastLine * 0.62;
          float flirLuma = dot(lit, vec3(0.299, 0.587, 0.114));
          vec3 contourInk = mix(vec3(0.42, 0.96, 1.00), vec3(0.06, 0.08, 0.16), smoothstep(0.52, 0.84, flirLuma));
          lit = mix(lit, contourInk, clamp(cMask * 0.54, 0.0, 0.62));
        }
      } else {
        // Real Orbital Sunlight + Dual Wind-Sheen & Glitter Ocean Specular + Deep Night Contrast!
        vec3 H = normalize(L + V);
        float ndh = max(0.0, dot(surfN, H));
        float spec = isOcean
          ? (pow(ndh, 14.0) * 0.24 + pow(ndh, 110.0) * 0.95) * specStr * day
          : pow(ndh, 48.0) * specStr * day;
        float terminator = exp(-pow((ndlRaw - 0.02) / 0.13, 2.0));
        vec3 sunTint = mix(vec3(1.06, 1.02, 0.98), vec3(1.25, 0.58, 0.24), terminator * 0.65);
        vec3 ambient = col * vec3(0.028, 0.045, 0.085);
        lit = isSun ? col : (ambient + col * diff * sunTint * 1.15 + vec3(0.92, 0.96, 1.0) * spec);

        // Procedural Night-Side City Lights (Earth only — obliterated inside crater, ejecta & airburst footprints!)
        if (uBodyId == 3 && !isOcean && landH > 0.505 && lat < 0.72 && ndlRaw < 0.04) {
          float nightMask = smoothstep(0.04, -0.16, ndlRaw) * (1.0 - clamp(scorch + bowlMask + ejectaMask + airburstFootprint * 0.65, 0.0, 1.0)) * (1.0 - smoothstep(0.05, 0.45, uBreakage));
          float coastal = smoothstep(0.64, 0.51, landH);
          float cCluster = smoothstep(0.62, 0.76, fbm3(dir * 26.0 + vec3(3.1)));
          float cPin = smoothstep(0.68, 0.88, noise3(dir * 95.0));
          lit += vec3(1.15, 0.82, 0.36) * cCluster * cPin * (0.45 + 0.55 * coastal) * nightMask * 0.95;
        }

        // Rayleigh horizon rim scattering (tinted per Solar System body!)
        float rim = pow(1.0 - max(0.0, dot(smoothN, V)), 3.2);
        vec3 rimCol = isSun ? vec3(1.2, 0.72, 0.22) : mix(uAtmoDay, vec3(1.0, 0.46, 0.16), terminator * 0.55);
        float rimStrength = isAirless ? 0.05 : (isSun ? 0.95 : 1.0);
        lit += rimCol * rim * (0.12 + 0.75 * day) * rimStrength * clamp(uOceanHealth + 0.45, 0.25, 1.0);

        // Sharp dark-lipped global tectonic magma fissures + open fracture rifts (solid worlds only!)
        if (isSolid && vCrack > 0.05) {
          float crRidge = 0.62 + 0.38 * noise3(vPos * 24.0);
          float cStr = vCrack * crRidge;
          if (uBreakage > 0.72 && cStr > 0.70) discard;
          lit = mix(lit, vec3(0.05, 0.04, 0.04), smoothstep(0.05, 0.32, cStr) * 0.78);
          vec3 faultGlow = blackbody(1600.0 + cStr * 2500.0 + uBreakage * 950.0);
          lit = mix(lit, faultGlow, smoothstep(0.26, 0.78, cStr) * 0.96);
        }

        if (isSolid && vCraterDepth > 0.34) {
          vec3 deepGlow = blackbody(1900.0 + (vCraterDepth - 0.34) * 5600.0);
          lit = mix(lit, deepGlow, clamp((vCraterDepth - 0.34) / 0.25, 0.0, 0.95));
        }

        // Cracked molten impact magma with cooling dark crust plates (solid land + parted ocean cavity seabed!)
        if (isSolid && (!isOcean || oceanCavity > 0.05) && impactHeat > 0.04) {
          float ridge = 1.0 - abs(fbm3(dir * 18.0 + vec3(0.4, 1.2, -0.8)) * 2.0 - 1.0);
          float veins = pow(clamp(ridge, 0.0, 1.0), 2.8);
          vec3 lavaCol = blackbody(950.0 + impactHeat * 1650.0 + veins * 2300.0);
          vec3 crustCol = vec3(0.07, 0.06, 0.06) * (0.35 + 0.65 * diff);
          vec3 craterMat = mix(crustCol, lavaCol, clamp(veins * 0.85 + impactHeat * 0.28, 0.0, 1.0));
          lit = mix(lit, craterMat, clamp(impactHeat * 0.92 * (isOcean ? oceanCavity : 1.0), 0.0, 0.96));
        }
        // Incandescent molten crustal rupture fissures (cool permanently into dark charcoal scars!)
        if (isSolid && !isOcean && ruptureHeat > 0.03) {
          vec3 rupGlow = blackbody(1450.0 + min(1.5, ruptureHeat) * 2400.0);
          lit += rupGlow * clamp(ruptureHeat * 0.95, 0.0, 1.35);
        }

        // Gas / Ice Giant glowing cooling plume core & Solar magnetic reconnection flare!
        if ((isGas || isIce) && plumeGlow > 0.04) {
          vec3 pCol = isIce ? mix(vec3(0.52, 0.92, 1.25), vec3(1.55, 1.75, 1.95), clamp(plumeGlow, 0.0, 1.0))
                            : blackbody(1400.0 + plumeGlow * 2600.0);
          lit += pCol * clamp(plumeGlow * 0.85, 0.0, 1.35);
        }
        if (isSun && solarFlare > 0.03) {
          lit += vec3(1.85, 1.95, 2.25) * clamp(solarFlare * 1.15, 0.0, 2.4);
        }

        lit += blackbody(3400.0) * dissRim;
        vec3 shockTint = isSun ? vec3(1.15, 0.92, 0.48) : (isIce ? vec3(0.62, 0.84, 0.96) : vec3(0.84, 0.88, 0.92));
        float shockLight = isSun ? 1.0 : (0.16 + 0.84 * day);
        lit += shockTint * shockRing * 0.30 * shockLight;
      }

      // Ground-hugging 3D Topographic Strike Target Reticle (visible in BOTH standard AND Thermal FLIR modes!)
      if (uTargetActive > 0.5) {
        float tRad = max(0.004, uTargetMarker.w);
        float tDist = uIsHorizon > 0.5
          ? length(vPos.xz - uTargetMarker.xz)
          : (2.0 * asin(clamp(length(dir - uTargetMarker.xyz) * 0.5, 0.0, 1.0)));
        if (tDist < tRad * 1.45) {
          float normR = tDist / tRad;
          float fwR = max(0.004, fwidth(normR) * 1.35);
          // Outer blast-zone ring + crisp inner bullseye ring
          float outerRing = 1.0 - smoothstep(0.0, fwR * 1.8 + 0.032, abs(normR - 1.0));
          float innerRing = 1.0 - smoothstep(0.0, fwR * 1.6 + 0.028, abs(normR - 0.24));
          float centerDot = 1.0 - smoothstep(0.04, 0.09 + fwR, normR);

          // 4 surface-tangent crosshair ticks aligned on the terrain surface
          vec3 tUp = uIsHorizon > 0.5 ? vec3(0.0, 1.0, 0.0) : uTargetMarker.xyz;
          vec3 tRef = abs(tUp.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 tX = normalize(cross(tRef, tUp));
          vec3 tZ = cross(tUp, tX);
          vec3 relT = uIsHorizon > 0.5 ? (vPos - uTargetMarker.xyz) : (dir - uTargetMarker.xyz * dot(dir, uTargetMarker.xyz));
          float lx = dot(relT, tX), lz = dot(relT, tZ);
          float tickBand = smoothstep(0.42, 0.48, normR) * (1.0 - smoothstep(1.26, 1.34, normR));
          float tickX = 1.0 - smoothstep(0.0, tRad * 0.032 + fwidth(lx) * 1.2, abs(lz));
          float tickZ = 1.0 - smoothstep(0.0, tRad * 0.032 + fwidth(lz) * 1.2, abs(lx));
          float ticks = max(tickX, tickZ) * tickBand;

          // Live Topographic Elevation Contour Lines inside the selected strike footprint!
          float topoVal = (landH - seaLevel) * 1.0 + (isOcean ? 0.0 : ridgeM * ridgeM * 0.06) + vCraterRim * 0.45 - vCraterDepth * 0.55;
          float cFreq = clamp(24.0 / max(0.035, tRad * 2.2), 18.0, 140.0);
          float cPhase = topoVal * cFreq;
          float cFw = max(0.025, fwidth(cPhase) * 1.15);
          float cMinor = 1.0 - smoothstep(0.0, cFw, abs(fract(cPhase) - 0.5));
          float cMajor = 1.0 - smoothstep(0.0, cFw * 0.45, abs(fract(cPhase * 0.25) - 0.5));
          float insideMask = 1.0 - smoothstep(0.92, 1.02, normR);
          float contourVis = (cMinor * 0.34 + cMajor * 0.62) * insideMask;

          float pulse = 0.88 + 0.12 * sin(uTime * 5.2);
          vec3 ringCol = uThermal > 0.5 ? vec3(0.40, 0.98, 1.0) * pulse : vec3(1.0, 0.78, 0.46) * pulse;
          vec3 topoCol = uThermal > 0.5
            ? vec3(0.45, 0.98, 1.0)
            : mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.72, 0.36), clamp((topoVal + 0.05) * 4.5, 0.0, 1.0));
          float wash = insideMask * (0.08 + 0.10 * smoothstep(0.55, 1.0, normR));
          if (uThermal > 0.5) {
            float lineM = clamp(outerRing + innerRing + ticks + centerDot + contourVis, 0.0, 1.0);
            lit = mix(lit, lit * 0.45, clamp(lineM * 0.55, 0.0, 0.55));
            lit = mix(lit, topoCol, clamp(contourVis * 0.82, 0.0, 0.85));
            lit = mix(lit, ringCol, clamp((outerRing * 0.95 + innerRing * 0.85 + ticks * 0.72 + centerDot), 0.0, 0.98));
          } else {
            lit = mix(lit, lit + topoCol * 0.35, wash);
            lit += topoCol * contourVis * 0.68;
            lit += ringCol * (outerRing * 0.95 + innerRing * 0.82 + ticks * 0.65 + centerDot * 1.1);
          }
        }
      }
      // Unified Survey slant-path atmospheric perspective on base sphere (zero distant ocean/mountain haze skip!)
      if (uThermal <= 0.5 && uIsHorizon < 0.5 && uAtmoParams.x < 2400.0 && (uAtmoHealth > 0.005 || uCloudFog > 0.005)) {
        vec3 toCamE = uCamPos - vPos;
        float dCamE = length(toCamE);
        float surfAltE = max(0.0, (length(vPos) - 1.0) * uAtmoParams.y);
        lit = applySurveyAtmo(lit, dCamE, surfAltE, dir, toCamE / max(1e-6, dCamE), L, uAtmoParams, uAtmoHealth, uCloudFog, uAtmoDay, 0.0);
      }
      fragColor = vec4(uThermal > 0.5 ? clamp(lit, 0.0, 1.0) : filmicTonemap(lit, uExposure), 1.0);
    }
  `;

  // 2. 3D VOLUMETRIC CLOUD SHELL SHADER (Optimized 3-octave FBM + Sunset Terminator Tint)
  const CLOUD_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    out vec3 vPos;
    out vec3 vNorm;
    ${NOISE_GLSL}
    void main() {
      vPos = aPos;
      vNorm = aNorm;
      gl_Position = applyLogDepth(uVP * vec4(aPos, 1.0), uLogC, uLogF);
    }
  `;

  const CLOUD_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vPos;
    in vec3 vNorm;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uThermal;
    uniform float uShowShock;
    uniform float uCloudAlpha;
    uniform vec3 uCloudTint;
    uniform int uBodyId;
    uniform float uExposure;
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform int uImpCount;
    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      // Real Shockwave Cloud-Texture Ripple & Blast Clearing!
      vec3 dir = normalize(vPos);
      vec3 cloudDisp = vec3(0.0);
      float shockCollar = 0.0;
      float blastFire = 0.0;
      float holeMask = 1.0;

      for (int i = 0; i < ${MAX_IMPACTS}; i++) {
        if (i >= uImpCount) break;
        vec3 impDir = uImpPos[i].xyz;
        float cRad = uImpPos[i].w;
        float age = uImpData[i].y;
        float heat = uImpData[i].z;
        float shockR = uImpData[i].w;

        float cosA = dot(dir, impDir);
        // Atmospheric Lamb/acoustic blast wave trails ground seismic shockR (~0.42x seismic speed)!
        float atmoShockR = shockR * 0.42;
        float maxCheck = max(cRad * 2.8, atmoShockR + 0.22);
        vec3 dChC = dir - impDir;
        float ch2C = dot(dChC, dChC);
        if (maxCheck < 3.05 && ch2C > maxCheck * maxCheck * 1.04) continue;

        float ang = 2.0 * asin(clamp(sqrt(ch2C) * 0.5, 0.0, 1.0));
        float clearR = max(cRad * 1.35, min(atmoShockR * 0.92, cRad * 2.8));
        float hole = smoothstep(clearR * 0.65, clearR * 1.15, ang);
        holeMask *= mix(1.0, hole, exp(-age * 0.04));

        float maxAgeC = clamp(4.8 + cRad * 14.0, 4.8, 10.5);
        if (uShowShock > 0.5 && atmoShockR > 0.006 && age < maxAgeC) {
          float fade = exp(-age * 0.58) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeC, maxAgeC * 0.66, age) / (1.0 + atmoShockR * 1.45);
          float dW = ang - atmoShockR;
          float env = exp(-pow(dW / 0.024, 2.0)) * fade;
          vec3 wTang = dir - impDir * cosA;
          float wLen = length(wTang);
          vec3 wDir = wLen > 0.0001 ? wTang / wLen : vec3(0.0, 1.0, 0.0);
          // Single subtle outward atmospheric push + delicate sunlit Wilson condensation collar!
          cloudDisp += wDir * (env * 0.014 * min(1.2, 0.45 + heat * 0.38));
          shockCollar = max(shockCollar, env * 0.48 * min(1.1, 0.35 + heat * 0.38));
        }
        if (ang < cRad * 2.4) {
          float f = 1.0 - ang / (cRad * 2.4);
          blastFire = max(blastFire, f * f * heat * exp(-age * 0.22));
        }
      }

      vec3 sDir = normalize(dir + cloudDisp);
      float rot = uTime * 0.022;
      float ca = cos(rot), sa = sin(rot);
      vec3 rDir = vec3(sDir.x * ca - sDir.z * sa, sDir.y, sDir.x * sa + sDir.z * ca);

      float w1 = fastFbm3(rDir * 3.0 + vec3(0.0, 2.3, 1.1));
      float cloudAlpha;
      float selfSh = 1.0;
      vec3 cloudBaseTint = uCloudTint;
      if (uBodyId == 2) {
        // Venus super-rotating chevron / Y-wave sulfuric acid cloud shroud (never snaps during orbCloudFade!)
        float lonV = atan(rDir.z, rDir.x) + uTime * 0.055;
        float chev = sin(lonV * 2.0 - abs(rDir.y) * 5.4 + w1 * 1.6);
        float streak = fastFbm3(vec3(rDir.x * 2.5, rDir.y * 8.5 + chev * 0.42, rDir.z * 2.5) + vec3(w1 * 0.45));
        float bandV = clamp(0.52 + 0.26 * chev + (streak - 0.5) * 0.55, 0.0, 1.0);
        cloudAlpha = (0.78 + 0.20 * bandV) * holeMask;
        cloudBaseTint = mix(uCloudTint * vec3(0.84, 0.70, 0.44), uCloudTint * vec3(1.06, 1.02, 0.88), bandV);
      } else {
        float c = fastFbm3(rDir * 3.7 + vec3(w1 * 0.7, rDir.y * 1.15, -w1 * 0.5));
        cloudAlpha = smoothstep(0.49, 0.74, c) * 0.78 * holeMask;
        if (cloudAlpha > 0.02) {
          vec3 lRot = vec3(uSunDir.x * ca - uSunDir.z * sa, uSunDir.y, uSunDir.x * sa + uSunDir.z * ca);
          float cSun = fastFbm2((rDir + lRot * 0.018) * 3.7 + vec3(w1 * 0.7, rDir.y * 1.15, -w1 * 0.5));
          selfSh = exp(-max(0.0, cSun - c) * 2.8);
        }
      }

      float totalAlpha = clamp((cloudAlpha + shockCollar * 0.28) * uCloudAlpha, 0.0, 0.92);
      if (totalAlpha < 0.01) discard;

      if (uThermal > 0.5) {
        fragColor = vec4(thermalFLIR(255.0 + blastFire * 2400.0 + shockCollar * 750.0), totalAlpha * 0.55);
        return;
      }

      float ndl = dot(normalize(vNorm), normalize(uSunDir));
      float lit = smoothstep(-0.18, 0.30, ndl);
      float term = exp(-pow((ndl - 0.01) / 0.14, 2.0));
      vec3 col = mix(vec3(0.05, 0.08, 0.14) * cloudBaseTint, cloudBaseTint * (0.76 + 0.32 * selfSh), lit);
      col = mix(col, vec3(1.0, 0.52, 0.22), term * 0.45);
      col = mix(col, vec3(1.0, 0.56, 0.22), clamp(blastFire * 0.85, 0.0, 0.9));
      col += vec3(0.86, 0.90, 0.94) * shockCollar * 0.22 * (0.18 + 0.82 * lit);
      fragColor = vec4(filmicTonemap(col, uExposure), totalAlpha);
    }
  `;

  // 3. 3D RAYLEIGH ATMOSPHERE HALO SHADER (Log-Depth Safe for Globe & Orbital Survey!)
  const ATMO_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    out vec3 vPos;
    out vec3 vNorm;
    void main() {
      vPos = aPos;
      vNorm = aNorm;
      vec4 clip = uVP * vec4(aPos, 1.0);
      if (uLogF > 0.0 && clip.w > 0.0) {
        clip.z = (2.0 * log2(max(1e-7, clip.w * uLogC + 1.0)) * uLogF - 1.0) * clip.w;
      }
      gl_Position = clip;
    }
  `;

  const ATMO_FS = `#version 300 es
    precision highp float;
    in vec3 vPos;
    in vec3 vNorm;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform float uThermal;
    uniform float uAtmoHealth;
    uniform vec3 uAtmoDay;
    uniform vec3 uAtmoNight;
    uniform float uIsSun;
    uniform float uExposure;
    out vec4 fragColor;

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vPos);
      float ndv = dot(-N, V);
      float limb = pow(clamp(1.0 - abs(ndv), 0.0, 1.0), uIsSun > 0.5 ? 2.2 : 3.0);
      float innerFade = smoothstep(0.02, 0.58, ndv);
      float intensity = limb * innerFade * (0.20 + 0.80 * uAtmoHealth);

      float ndl = dot(N, normalize(uSunDir));
      float sunSide = uIsSun > 0.5 ? 1.0 : smoothstep(-0.30, 0.52, ndl);
      float term = exp(-pow((ndl - 0.0) / 0.18, 2.0));
      vec3 dayCol = uIsSun > 0.5 ? uAtmoDay : mix(uAtmoDay, vec3(1.0, 0.50, 0.20), term * 0.42);
      vec3 col = uThermal > 0.5 ? vec3(0.18, 0.24, 0.65) : mix(uAtmoNight, dayCol, sunSide);

      float expScale = uThermal > 0.5 ? 1.0 : clamp(uExposure, 0.55, 1.55);
      vec3 hdrCol = col * intensity * (uIsSun > 0.5 ? 1.85 : 1.38) * expScale;
      // Soft-shoulder HDR roll-off prevents harsh banding on bright Solar corona & planetary limbs!
      vec3 softCol = hdrCol / (vec3(1.0) + hdrCol * 0.45);
      fragColor = vec4(softCol, intensity * 0.88);
    }
  `;

  // 3B. 3D PROCEDURAL PLANETARY RING SHADER (Saturn Cassini Division + Uranus Icy Rings + Analytic Planet Shadow!)
  const RING_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos; // unit annulus polar coords: x = r01 (0..1), y = angle
    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform float uInnerR;
    uniform float uOuterR;
    uniform float uTilt;
    uniform vec3 uRingCenter;
    uniform float uRingScale;
    out vec3 vWorldPos;
    out float vR01;
    ${NOISE_GLSL}
    void main() {
      float rad = mix(uInnerR, uOuterR, aPos.x) * max(0.001, uRingScale);
      float x = cos(aPos.y) * rad;
      float z = sin(aPos.y) * rad;
      float ct = cos(uTilt), st = sin(uTilt);
      vec3 world = uRingCenter + vec3(x, -z * st, z * ct);
      vWorldPos = world;
      vR01 = aPos.x;
      gl_Position = applyLogDepth(uVP * vec4(world, 1.0), uLogC, uLogF);
    }
  `;

  const RING_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in float vR01;
    uniform vec3 uSunDir;
    uniform vec3 uCamPos;
    uniform float uIsUranus;
    uniform float uThermal;
    uniform float uExposure;
    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      float r = vR01;
      float fw = fwidth(r);
      float edgeFade = smoothstep(0.0, 0.025, r) * (1.0 - smoothstep(0.985, 1.0, r));
      // Band-limited multi-frequency concentric icy ringlet striations (zero distance Moire shimmer!)
      float bl490  = clamp(1.0 - fw * 490.0  * 0.28, 0.0, 1.0);
      float bl860  = clamp(1.0 - fw * 860.0  * 0.28, 0.0, 1.0);
      float bl1380 = clamp(1.0 - fw * 1380.0 * 0.28, 0.0, 1.0);
      float ringlets = 0.72
        + 0.12 * sin(r * 92.0 + 0.4)
        + 0.09 * cos(r * 228.0 - 0.8)
        + 0.06 * sin(r * 490.0 + 1.3) * bl490
        + 0.04 * cos(r * 860.0) * bl860;
      float microGrain = 0.94 + 0.06 * sin(r * 1380.0 + dot(vWorldPos.xz, vec2(19.0, -17.0))) * bl1380;
      float alpha;
      vec3 col;
      if (uIsUranus > 0.5) {
        float bands = smoothstep(0.32, 0.86, sin(r * 44.0) * 0.5 + 0.5);
        float epsilon = exp(-pow((r - 0.84) / 0.028, 2.0)) * 0.44;
        alpha = edgeFade * max((0.12 + 0.22 * bands) * ringlets, epsilon);
        col = mix(vec3(0.46, 0.78, 0.89), vec3(0.78, 0.95, 1.00), clamp(bands + epsilon, 0.0, 1.0));
      } else {
        // 1. C-Ring (translucent smoky crepe ring + Maxwell Gap at r ~ 0.165)
        float maxwell = 1.0 - 0.72 * exp(-pow((r - 0.165) / 0.008, 2.0));
        float cRing = smoothstep(0.01, 0.055, r) * (1.0 - smoothstep(0.195, 0.218, r)) * 0.34 * maxwell;

        // 2. B-Ring (bright dense creamy-gold core with dramatic internal ringlet bands)
        float bBand = 0.84 + 0.16 * sin((r - 0.21) * 46.0) * cos((r - 0.21) * 19.0);
        float bRing = smoothstep(0.205, 0.232, r) * (1.0 - smoothstep(0.562, 0.580, r)) * 0.96 * bBand;

        // 3. Cassini Division (crisp dark gap r = 0.58..0.648 + delicate Huygens ringlet whisper at 0.596)
        float cassiniFloor = smoothstep(0.575, 0.590, r) * (1.0 - smoothstep(0.640, 0.655, r)) * 0.055;
        float huygens = exp(-pow((r - 0.596) / 0.0045, 2.0)) * 0.18;

        // 4. A-Ring (silvery-ivory with crisp Encke Gap at 0.858 & Keeler Gap at 0.922)
        float encke  = 1.0 - 0.90 * exp(-pow((r - 0.858) / 0.0085, 2.0));
        float keeler = 1.0 - 0.75 * exp(-pow((r - 0.922) / 0.0055, 2.0));
        float aRing = smoothstep(0.644, 0.664, r) * (1.0 - smoothstep(0.928, 0.946, r)) * 0.76 * encke * keeler;

        // 5. F-Ring (delicate braided outer hairline thread at r ~ 0.968)
        float fRing = exp(-pow((r - 0.968) / 0.0058, 2.0)) * 0.42;

        alpha = edgeFade * max(max(cRing, max(bRing, aRing)), max(cassiniFloor + huygens, fRing)) * ringlets;

        // Physically distinct ring-band ice & tholin color palette
        vec3 cCol = vec3(0.56, 0.53, 0.50);
        vec3 bInner = vec3(0.86, 0.76, 0.60);
        vec3 bPeak  = vec3(1.00, 0.94, 0.80);
        vec3 bCol = mix(bInner, bPeak, clamp(0.45 + 0.55 * sin((r - 0.22) * 14.0) + (ringlets - 0.72) * 1.4, 0.0, 1.0));
        vec3 aCol = mix(vec3(0.80, 0.78, 0.74), vec3(0.92, 0.90, 0.86), clamp((r - 0.65) * 3.0 + (ringlets - 0.72), 0.0, 1.0));
        vec3 fCol = vec3(0.94, 0.92, 0.88);

        col = mix(cCol, bCol, smoothstep(0.19, 0.23, r));
        col = mix(col, aCol, smoothstep(0.60, 0.66, r));
        col = mix(col, fCol, smoothstep(0.94, 0.965, r));
        col *= microGrain;
      }
      if (alpha < 0.015) discard;
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      float proj = dot(vWorldPos, L);
      float perp = length(vWorldPos - L * proj);
      float shadow = proj < 0.0 ? smoothstep(0.972, 1.022, perp) : 1.0;
      float penumbra = proj < 0.0 ? exp(-pow((perp - 1.0) / 0.025, 2.0)) : 0.0;

      if (uThermal > 0.5) {
        fragColor = vec4(thermalFLIR(85.0 + shadow * 18.0), clamp(alpha * 0.72, 0.0, 0.72));
        return;
      }

      // Henyey-Greenstein icy forward-scatter sheen (C & F rings glow backlit!) + opposition backscatter surge
      float cosPhi = dot(-V, L);
      float fwdScatter = pow(max(0.0, cosPhi), 3.4) * (0.58 * (1.0 - alpha * 0.45));
      float backSurge  = pow(max(0.0, -cosPhi), 2.2) * 0.30;
      float phase = 0.90 + fwdScatter + backSurge;
      vec3 shadowTint = col * vec3(0.075, 0.082, 0.105);
      vec3 sunLit = col * (1.06 * phase) + vec3(0.28, 0.14, 0.05) * penumbra;
      vec3 lit = mix(shadowTint, sunLit, shadow);
      // Dissolve far-field translucent optical scatter sheet cleanly near camera so close-up rings are 100% real 3D tumbling rocks!
      float camRingD = length(uCamPos - vWorldPos);
      float farSheetFade = smoothstep(0.04, 0.42, camRingD) * (0.42 + 0.36 * smoothstep(0.8, 3.2, camRingD));
      float outA = clamp(alpha * farSheetFade, 0.0, 0.78);
      if (outA < 0.008) discard;
      fragColor = vec4(filmicTonemap(lit, uExposure), outA);
    }
  `;

  // 3C. GPU-INSTANCED 3D ROCK FIELD SHADER (Saturn & Uranus Actual 3D Ring Rocks + Close-Up Ring Flythrough + 3D Asteroid Belt!)
  const ROCKFIELD_VS = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;

    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform int uFieldMode;     // 0 = Macro 3D Ring Rocks, 1 = Survey Close-Up Ring Boulders (camera-rel), 2 = 3D Asteroid Belt
    uniform float uInnerR;
    uniform float uOuterR;
    uniform float uTilt;
    uniform float uTime;
    uniform float uIsUranus;
    uniform vec3 uCamPos;
    uniform vec3 uSnapOrigin;   // Mode 1: snapped ring-local camera center (u, h, v)
    uniform vec3 uSnapFrac;     // Mode 1: exact sub-cell offset
    uniform float uCellStep;    // Mode 1: lattice cell spacing

    out vec3 vNorm;
    out vec3 vWorldPos;
    out vec3 vCol;
    out float vIcy;
    out vec3 vLocalP;

    ${NOISE_GLSL}

    uint pcg(uint v) {
      uint s = v * 747796405u + 2891336453u;
      uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
      return (w >> 22u) ^ w;
    }
    float h01(uint v) { return float(pcg(v) & 65535u) * (1.0 / 65536.0); }

    mat3 rotEuler(float ax, float ay, float az) {
      float cx = cos(ax), sx = sin(ax), cy = cos(ay), sy = sin(ay), cz = cos(az), sz = sin(az);
      return mat3(
        cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz,
        cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz,
        -sy,     sx * cy,                cx * cy
      );
    }

    // Saturn ring band radial density profile (rejects Cassini Division, Encke & Keeler gaps!)
    float saturnRingDensity(float r01, float isU) {
      if (isU > 0.5) {
        float bands = smoothstep(0.30, 0.85, sin(r01 * 44.0) * 0.5 + 0.5);
        float eps = exp(-pow((r01 - 0.84) / 0.028, 2.0)) * 0.95;
        return max(0.18 + 0.40 * bands, eps);
      }
      if (r01 < 0.015 || r01 > 0.985) return 0.0;
      if (r01 > 0.576 && r01 < 0.646) {
        return abs(r01 - 0.596) < 0.0045 ? 0.22 : 0.015; // Cassini Division + Huygens ringlet
      }
      if (abs(r01 - 0.858) < 0.008) return 0.02; // Encke Gap
      if (abs(r01 - 0.922) < 0.005) return 0.05; // Keeler Gap
      if (r01 < 0.205) return 0.34;              // C-Ring
      if (r01 < 0.576) return 0.96;              // Dense B-Ring
      if (r01 < 0.942) return 0.78;              // A-Ring
      if (abs(r01 - 0.968) < 0.008) return 0.68; // Braided F-Ring
      return 0.0;
    }

    vec3 ringBandColor(float r01, float hTint, float isU) {
      if (isU > 0.5) {
        return mix(vec3(0.48, 0.76, 0.88), vec3(0.84, 0.95, 1.00), hTint);
      }
      vec3 cCol = vec3(0.54, 0.50, 0.47);
      vec3 bCol = mix(vec3(0.82, 0.72, 0.56), vec3(1.00, 0.94, 0.82), hTint);
      vec3 aCol = mix(vec3(0.76, 0.74, 0.70), vec3(0.94, 0.92, 0.88), hTint);
      vec3 fCol = vec3(0.94, 0.92, 0.88);
      vec3 c = mix(cCol, bCol, smoothstep(0.19, 0.23, r01));
      c = mix(c, aCol, smoothstep(0.60, 0.66, r01));
      return mix(c, fCol, smoothstep(0.94, 0.965, r01));
    }

    void main() {
      uint id = uint(gl_InstanceID) + 1u;
      float h1 = h01(id * 11u + 3u);
      float h2 = h01(id * 23u + 7u);
      float h3 = h01(id * 37u + 13u);
      float h4 = h01(id * 53u + 29u);
      float h5 = h01(id * 71u + 41u);
      float ct = cos(uTilt), st = sin(uTilt);

      vec3 worldCenter;
      vec3 rockScale;
      vec3 rockCol;
      float icy = 0.0;

      if (uFieldMode == 0) {
        // MODE 0: Macro 3D Orbiting Ring Rocks around Saturn & Uranus!
        float r01 = h1;
        float dens = saturnRingDensity(r01, uIsUranus);
        if (h2 > dens) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float rad = mix(uInnerR, uOuterR, r01);
        float omega = 0.055 * pow(max(1.0, rad), -1.5);
        float ang = h3 * 6.2831853 + uTime * omega;
        float thick = (uIsUranus > 0.5 ? 0.0028 : 0.0052) * (0.45 + 0.55 * dens);
        float yLoc = (h4 - 0.5) * 2.0 * thick;
        float lx = cos(ang) * rad;
        float lz = sin(ang) * rad;
        worldCenter = vec3(lx, yLoc * ct - lz * st, yLoc * st + lz * ct);
        // Power-law boulder size distribution: thousands of tiny pebbles + occasional larger icebergs
        float camD = length(worldCenter - uCamPos);
        float baseSz = (0.0026 + pow(h5, 3.2) * 0.0095) * (uIsUranus > 0.5 ? 0.65 : 1.0);
        // Keep rocks crisp & legible at orbital distances without inflating into giant balloons up close!
        float visSz = baseSz * clamp(0.42 + camD * 0.16, 0.35, 1.35);
        rockScale = vec3(visSz * (0.72 + h2 * 0.68), visSz * (0.58 + h4 * 0.62), visSz * (0.72 + h3 * 0.68));
        rockCol = ringBandColor(r01, h4, uIsUranus) * (0.76 + 0.36 * h5);
        icy = uIsUranus > 0.5 ? 0.85 : 0.72;
      } else if (uFieldMode == 1) {
        // MODE 1: Close-Up Survey Ring-Plane Flythrough (World-Locked 3D Tumbling Ring Boulders around Cockpit!)
        int gx = (gl_InstanceID % 24) - 12;
        int gy = ((gl_InstanceID / 24) % 7) - 3;
        int gz = (gl_InstanceID / (24 * 7)) - 12;
        ivec3 cell = ivec3(uSnapOrigin) + ivec3(gx, gy, gz);
        uint ch = pcg(uint(cell.x) * 374761393u ^ uint(cell.y) * 668265263u ^ uint(cell.z) * 2147483647u);
        float c1 = h01(ch + 11u), c2 = h01(ch + 29u), c3 = h01(ch + 47u), c4 = h01(ch + 67u), c5 = h01(ch + 89u);
        vec3 rLoc = (vec3(cell) + vec3(c1, c2, c3) - 0.5) * uCellStep;
        float rad = length(rLoc.xz);
        float r01 = (rad - uInnerR) / max(0.001, uOuterR - uInnerR);
        float dens = saturnRingDensity(r01, uIsUranus);
        float planeFade = exp(-pow(rLoc.y / (uIsUranus > 0.5 ? 0.006 : 0.011), 2.0));
        if (r01 < 0.0 || r01 > 1.0 || c4 > dens * planeFade * 0.92) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 worldP = vec3(rLoc.x, rLoc.y * ct - rLoc.z * st, rLoc.y * st + rLoc.z * ct);
        // Zero-cancellation camera-relative ring lattice offset using uSnapFrac!
        vec3 rLocRel = (vec3(float(gx), float(gy), float(gz)) + vec3(c1, c2, c3) - 0.5) * uCellStep + uSnapFrac;
        vec3 relP = vec3(rLocRel.x, rLocRel.y * ct - rLocRel.z * st, rLocRel.y * st + rLocRel.z * ct);
        float dCam = length(relP);
        float maxD = uCellStep * 11.2;
        float edgeFade = 1.0 - smoothstep(maxD * 0.62, maxD, dCam);
        if (edgeFade < 0.02 || dCam < uCellStep * 0.16) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float bSz = uCellStep * (0.045 + pow(c5, 2.6) * 0.22) * edgeFade;
        rockScale = vec3(bSz * (0.68 + c1 * 0.72), bSz * (0.55 + c2 * 0.68), bSz * (0.68 + c3 * 0.72));
        mat3 rm = rotEuler(c1 * 6.28 + uTime * (0.18 + c4 * 0.35), c2 * 6.28 + uTime * 0.22, c3 * 6.28);
        vec3 localV = rm * (aPos * rockScale);
        vNorm = normalize(rm * aNorm);
        vWorldPos = worldP + localV;
        vCol = ringBandColor(r01, c2, uIsUranus) * (0.72 + 0.42 * c5);
        vIcy = 0.78;
        vLocalP = aPos;
        gl_Position = applyLogDepth(uVP * vec4(relP + localV, 1.0), uLogC, uLogF);
        return;
      } else {
        // MODE 2: 3D Main Asteroid Belt Field (Sweeping Toroidal Rocky & Metallic Asteroids!)
        float r01 = pow(h1, 0.72);
        float rad = mix(uInnerR, uOuterR, r01);
        float ang = h2 * 6.2831853 + uTime * (0.012 / pow(max(1.5, rad * 0.25), 1.5));
        float beltH = (h3 - 0.5) * 2.0 * (1.2 + rad * 0.18);
        float lx = cos(ang) * rad;
        float lz = sin(ang) * rad;
        worldCenter = vec3(lx, beltH * ct - lz * st, beltH * st + lz * ct);
        float aSz = (0.022 + pow(h5, 3.6) * 0.24) * (0.65 + 0.45 * r01);
        rockScale = vec3(aSz * (0.62 + h2 * 0.85), aSz * (0.52 + h4 * 0.72), aSz * (0.62 + h3 * 0.85));
        // C-type dark carbonaceous, S-type warm stony silicate, M-type bright nickel-iron asteroids!
        vec3 cType = vec3(0.24, 0.23, 0.22);
        vec3 sType = vec3(0.56, 0.49, 0.42);
        vec3 mType = vec3(0.68, 0.70, 0.74);
        rockCol = h4 < 0.55 ? mix(cType, sType, h4 / 0.55) : mix(sType, mType, (h4 - 0.55) / 0.45);
        rockCol *= (0.72 + 0.44 * h5);
        icy = h4 > 0.82 ? 0.35 : 0.05;
      }

      mat3 rm = rotEuler(h1 * 6.28 + uTime * (0.14 + h4 * 0.35), h2 * 6.28 + uTime * (0.11 + h5 * 0.28), h3 * 6.28);
      vec3 localV = rm * (aPos * rockScale);
      vec3 wp = worldCenter + localV;
      vNorm = normalize(rm * aNorm);
      vWorldPos = wp;
      vCol = rockCol;
      vIcy = icy;
      vLocalP = aPos;
      gl_Position = applyLogDepth(uVP * vec4(wp, 1.0), uLogC, uLogF);
    }
  `;

  const ROCKFIELD_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vNorm;
    in vec3 vWorldPos;
    in vec3 vCol;
    in float vIcy;
    in vec3 vLocalP;

    uniform vec3 uSunDir;
    uniform vec3 uCamPos;
    uniform int uFieldMode;
    uniform float uThermal;
    uniform float uExposure;

    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      // Craggy procedural stone/ice grain + softer beveled facets (eliminates plastic gem look up close!)
      vec3 fN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
      vec3 sN = normalize(vNorm);
      if (dot(fN, sN) < 0.0) fN = -fN;
      vec3 N = normalize(mix(sN, fN, 0.52));
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      float g = fastFbm2(vLocalP * 5.5 + vCol * 7.0);
      vec3 rockAlb = vCol * (0.76 + 0.44 * g);

      // Analytic planetary umbra shadow for Saturn/Uranus ring rocks (modes 0 & 1)!
      float sunVis = 1.0;
      if (uFieldMode <= 1) {
        float proj = dot(vWorldPos, L);
        if (proj < 0.0) {
          float perp = length(vWorldPos - L * proj);
          sunVis = smoothstep(0.972, 1.022, perp);
        }
      }

      if (uThermal > 0.5) {
        fragColor = vec4(thermalFLIR(uFieldMode == 2 ? (145.0 + sunVis * 55.0) : (82.0 + sunVis * 22.0)), 1.0);
        return;
      }

      float diff = max(0.0, dot(N, L)) * sunVis;
      vec3 H = normalize(L + V);
      float spec = pow(max(0.0, dot(N, H)), 32.0) * vIcy * smoothstep(0.40, 0.80, g) * 0.48 * sunVis;
      float backSurge = pow(max(0.0, dot(V, L)), 2.5) * 0.20 * sunVis;
      vec3 amb = rockAlb * vec3(0.055, 0.062, 0.080);
      vec3 lit = amb + rockAlb * (diff * 1.18 + backSurge) + vec3(0.96, 0.98, 1.0) * spec;
      fragColor = vec4(filmicTonemap(lit, uExposure), 1.0);
    }
  `;

  // 4. 3D IMPACTOR & TUMBLING PLANETARY CHUNK SHADER ("Wet Orange with a Crispy Crust" Rheology + Umbra + ACES)
  const BODY_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uOffset;
    uniform vec3 uScaleVec;
    uniform mat3 uRot;
    uniform float uLumpy;
    uniform float uSeed;
    uniform float uViscous;
    uniform float uTime;
    out vec3 vLocal;
    out vec3 vNorm;
    out vec3 vWorldPos;
    ${NOISE_GLSL}
    void main() {
      // Only apply organic lumpiness to spheres/impactors (crust slabs & faceted core shards already carry exact fracture geometry!)
      vec3 localP;
      if (uViscous > 0.10 && uViscous < 0.85) {
        // Subtle per-instance polygonal shear/asymmetry on curved crust plates & faceted core nuggets (NO blobby potato sine warp!)
        float asymX = 1.0 + 0.16 * sin(uSeed * 2.3 + aPos.z * 2.1);
        float asymZ = 1.0 + 0.16 * cos(uSeed * 1.9 + aPos.x * 2.1);
        localP = vec3(aPos.x * asymX, aPos.y, aPos.z * asymZ) * uScaleVec;
      } else {
        float b1 = sin(aPos.x * 4.3 + uSeed) * cos(aPos.y * 3.9 - uSeed * 0.7) * sin(aPos.z * 4.7 + uSeed * 1.3);
        float b2 = sin((aPos.x + aPos.y) * 7.5 + uSeed * 2.1) * 0.35;
        float bump = 1.0 + uLumpy * (0.28 * b1 + 0.14 * b2);
        localP = (aPos * bump) * uScaleVec;
      }
      if (uViscous > 0.85) {
        // Heavy viscous molten undulation strictly on fluid mantle / cryo-slush lobes!
        float wob = 0.13 * sin(aPos.x * 2.9 + uTime * 1.40 + uSeed) * cos(aPos.y * 2.5 - uTime * 1.15)
                  + 0.08 * sin(aPos.z * 3.2 + uTime * 1.65 + uSeed * 1.3);
        localP *= (1.0 + wob);
      }
      vec3 worldOff = uRot * localP;
      if (uViscous > 0.85) {
        float offLen = length(uOffset);
        if (offLen > 0.05) {
          vec3 flowDir = uOffset / offLen;
          float align = dot(worldOff, flowDir);
          float stretchAmt = clamp(offLen * 0.42, 0.08, 0.52);
          worldOff += flowDir * (align * stretchAmt);
          worldOff -= (worldOff - flowDir * align) * (stretchAmt * 0.28);
        }
      }
      vec3 world = uOffset + worldOff;
      vLocal = aPos;
      vNorm = normalize(uRot * aNorm);
      vWorldPos = world;
      gl_Position = applyLogDepth(uVP * vec4(world, 1.0), uLogC, uLogF);
    }
  `;

  const BODY_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vLocal;
    in vec3 vNorm;
    in vec3 vWorldPos;
    uniform vec3 uSunDir;
    uniform vec3 uColor;
    uniform float uHeat;
    uniform float uRelativistic;
    uniform float uThermal;
    uniform float uSeed;
    uniform float uEarthExists; // 1.0 = casts Earth umbra shadow, 0.0 = disintegrated
    uniform vec3 uCamPos;
    uniform float uTrueAltKm;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;
    uniform vec3 uAtmoDay;
    uniform float uExposure;
    uniform float uStarVis;
    uniform int uBodyId;
    uniform int uBodyMode;      // 0 = impactor/chunk, 1 = Moon, 2 = Earth, 3 = generic Solar System companion (planet/moon/giant)
    uniform vec3 uMoonColB;
    uniform vec3 uMoonColC;
    uniform vec4 uMoonFeat;
    uniform float uViscous;     // 0 = solid impactor, 0.25 = crispy crust peel slab, 1.0 = viscous molten interior lobe
    uniform float uTime;
    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      vec3 smoothN = normalize(vNorm);
      // When viewing planets orbiting the Sun (uBodyId == 0), light radiates outward from the Sun at origin!
      vec3 L = (uBodyId == 0 && uBodyMode > 0) ? normalize(-vWorldPos) : normalize(uSunDir);
      vec3 Vb = normalize(uCamPos - vWorldPos);

      // Real planet cylindrical umbra shadow on orbiting/incoming bodies (Sun itself never casts a shadow!)
      float sunVis = 1.0;
      if (uEarthExists > 0.5 && uBodyId != 0) {
        float proj = dot(vWorldPos, L);
        if (proj < 0.0) {
          float perp = length(vWorldPos - L * proj);
          sunVis = smoothstep(0.95, 1.08, perp);
        }
      }

      // ---- PHOTOREAL COMPANION MOON & APOLLO EARTHRISE MODE (0 extra draw calls!) ----
      if (uBodyMode > 0) {
        vec3 nLoc = normalize(vLocal);
        float ndl = dot(smoothN, L);
        float diffC = max(0.0, ndl) * sunVis;
        float dayC = smoothstep(-0.14, 0.22, ndl) * sunVis;
        if (uBodyMode == 1) {
          // Companion Moon: smooth lunar sphere, anorthosite highlands, dark basalt maria & subtle craters!
          float maria = smoothstep(0.46, 0.62, fbm4(nLoc * 2.4 + vec3(0.5, -1.1, 1.9)));
          float det = fbm3(nLoc * 10.5 + vec3(-1.4, 2.1, 0.7));
          vec3 fi = floor(nLoc * 8.0 - 0.5);
          float minD = 9.0;
          for (int dz = 0; dz <= 1; dz++) {
            for (int dy = 0; dy <= 1; dy++) {
              for (int dx = 0; dx <= 1; dx++) {
                vec3 c = fi + vec3(float(dx), float(dy), float(dz));
                vec3 j = vec3(hash3(c), hash3(c + vec3(17.3, 31.7, 5.1)), hash3(c + vec3(43.1, 11.9, 27.4)));
                vec3 dv = (c + 0.18 + j * 0.64) - nLoc * 8.0;
                minD = min(minD, dot(dv, dv));
              }
            }
          }
          float dC = sqrt(minD);
          float cBowl = smoothstep(0.32, 0.12, dC);
          float cRim  = exp(-pow((dC - 0.34) / 0.06, 2.0));
          vec3 mCol = mix(vec3(0.25, 0.26, 0.29), vec3(0.68, 0.69, 0.71), maria) * (0.80 + det * 0.34);
          mCol = mix(mCol, mCol * 0.68, cBowl * 0.52);
          mCol = mix(mCol, vec3(0.84, 0.85, 0.88), cRim * 0.36);
          if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(120.0 + diffC * 270.0), 1.0); return; }
          vec3 litM = mCol * (0.03 + 1.15 * diffC);
          if (uAtmoHealth > 0.01 && uTrueAltKm < 85.0) {
            // Photoreal daytime atmospheric extinction & seamless blue-sky veiling (zero dark shadow cutout!)
            vec3 camNad = normalize(uCamPos);
            vec3 viewDir = normalize(vWorldPos - uCamPos);
            float atmoDens = exp(-max(0.0, uTrueAltKm) / 11.5) * uAtmoHealth;
            float dayCam = smoothstep(-0.14, 0.24, dot(camNad, L));
            float elevSin = max(0.06, dot(viewDir, camNad));
            float airmass = clamp(1.0 / max(0.14, elevSin + 0.08), 1.0, 9.0);
            float trans = exp(-0.22 * airmass * atmoDens * (0.45 + 0.55 * dayCam));
            float daySky = dayCam * atmoDens;
            float skyVeil = daySky * clamp(0.65 + 0.35 * (1.0 - elevSin), 0.0, 1.0);
            vec3 horTint = mix(vec3(1.10, 0.88, 0.68), vec3(0.92, 0.97, 1.05), smoothstep(0.08, 0.48, elevSin));
            // Blend skyWash in linear space BEFORE filmicTonemap so exposure shifts never corrupt contrast!
            vec3 skyWashLin = mix(uAtmoDay, vec3(0.86, 0.93, 1.0), 0.38) * (0.58 + 0.42 * elevSin);
            vec3 moonLin = litM * (0.64 + 0.48 * trans) * horTint;
            vec3 finalM = filmicTonemap(mix(moonLin, mix(moonLin, skyWashLin, 0.24), skyVeil), uExposure);
            // Keep dark disc opaque enough to occlude Pass 4 stars whenever twilight/night stars are visible!
            float darkOcc = max(1.0 - smoothstep(0.06, 0.38, daySky), smoothstep(0.02, 0.14, uStarVis));
            float crescentVis = smoothstep(0.015, 0.36, diffC) * (0.20 + 0.62 * trans) * mix(1.0, 0.78, daySky * (1.0 - elevSin));
            float moonAlpha = clamp(max(darkOcc, crescentVis), 0.0, 1.0);
            if (moonAlpha < 0.004) discard;
            fragColor = vec4(finalM, moonAlpha);
            return;
          }
          fragColor = vec4(filmicTonemap(litM, uExposure), 1.0);
          return;
        } else if (uBodyMode == 2) {
          // Companion Earth (Apollo Earthrise in Moon's sky & Jewel-like Pale Blue Dot from Sun!)
          float landH = fbm4(nLoc * 2.15 + vec3(1.3, -0.7, 2.1));
          float det = fbm3(nLoc * 9.5 + vec3(-2.1, 1.4, 0.6));
          float lat = abs(nLoc.y);
          bool isOc = landH <= 0.505;
          vec3 surfC;
          float specC = 0.0;
          if (lat > 0.84 + (det - 0.5) * 0.08) {
            surfC = vec3(0.90, 0.94, 0.98);
          } else if (isOc) {
            surfC = mix(vec3(0.025, 0.15, 0.38), vec3(0.06, 0.36, 0.64), smoothstep(0.34, 0.505, landH));
            specC = 0.65;
          } else {
            float elev = clamp((landH - 0.505) / 0.24, 0.0, 1.0);
            vec3 veg = mix(vec3(0.11, 0.32, 0.15), vec3(0.26, 0.44, 0.18), det);
            vec3 arid = vec3(0.62, 0.50, 0.32);
            surfC = mix(veg, arid, smoothstep(0.45, 0.12, lat) * smoothstep(0.42, 0.70, det) * 0.75 + smoothstep(0.45, 0.82, elev) * 0.45);
          }
          // Swirling Earth clouds
          float rotC = uTime * 0.022;
          float ca = cos(rotC), sa = sin(rotC);
          vec3 rC = vec3(nLoc.x * ca - nLoc.z * sa, nLoc.y, nLoc.x * sa + nLoc.z * ca);
          float cl = smoothstep(0.49, 0.72, fbm3(rC * 3.7 + vec3(0.0, rC.y * 1.1, 0.0)));
          surfC = mix(surfC, vec3(0.97, 0.98, 1.0), cl * 0.78);
          specC *= (1.0 - cl * 0.85);
          if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(284.0 - cl * 28.0 + diffC * 25.0), 1.0); return; }
          vec3 Hc = normalize(L + Vb);
          float spec = pow(max(0.0, dot(smoothN, Hc)), 42.0) * specC * dayC;
          float term = exp(-pow((ndl - 0.02) / 0.14, 2.0));
          vec3 sunTint = mix(vec3(1.06, 1.02, 0.98), vec3(1.25, 0.58, 0.24), term * 0.62);
          float rim = pow(1.0 - max(0.0, dot(smoothN, Vb)), 3.0);
          vec3 rimCol = mix(vec3(0.28, 0.68, 1.0), vec3(1.0, 0.48, 0.18), term * 0.5);
          vec3 litE = surfC * vec3(0.028, 0.045, 0.085) + surfC * diffC * sunTint * 1.18 + vec3(0.95, 0.98, 1.0) * spec;
          litE += rimCol * rim * (0.18 + 0.95 * dayC);
          fragColor = vec4(filmicTonemap(litE, uExposure), 1.0);
          return;
        } else if (uBodyMode == 3) {
          // Universal Solar System Companion Sphere (Jupiter/Saturn/Uranus/Neptune/Mars/Venus/Mercury & all 21 Moons/Dwarfs!)
          float det = fbm3(nLoc * 9.0 + vec3(uSeed, -1.3, 1.9));
          vec3 cS;
          if (uMoonFeat.w > 1.5) {
            // Gas/Ice Giant or Venus cloud-shrouded companion (banded atmosphere + limb rim!)
            float shear = (fbm3(nLoc * 5.0 + vec3(uTime * 0.015, 0.0, 0.0)) - 0.5) * 0.22;
            float b1 = 0.5 + 0.5 * sin((nLoc.y * 12.0 + shear * 2.5) * 3.14159);
            cS = mix(uColor, uMoonColB, smoothstep(0.22, 0.78, b1));
            cS = mix(cS, uMoonColC, det * 0.28);
          } else {
            float lH = fbm4(nLoc * 2.2 + vec3(1.3 + uSeed * 0.2, -0.7, 2.1));
            float tM = smoothstep(0.34, 0.68, lH);
            if (uMoonFeat.w < -0.2) tM = mix(tM, smoothstep(-0.22, 0.26, nLoc.x), clamp(-uMoonFeat.w, 0.0, 1.0));
            cS = mix(uColor, uMoonColB, tM) * (0.80 + det * 0.34);
            if (uMoonFeat.x > 0.2) {
              vec3 fi = floor(nLoc * 7.5 - 0.5);
              float minD = 9.0;
              for (int dz = 0; dz <= 1; dz++) {
                for (int dy = 0; dy <= 1; dy++) {
                  for (int dx = 0; dx <= 1; dx++) {
                    vec3 c = fi + vec3(float(dx), float(dy), float(dz));
                    vec3 j = vec3(hash3(c + uSeed), hash3(c + vec3(17.3, 31.7, 5.1)), hash3(c + vec3(43.1, 11.9, 27.4)));
                    vec3 dv = (c + 0.18 + j * 0.64) - nLoc * 7.5;
                    minD = min(minD, dot(dv, dv));
                  }
                }
              }
              float dC = sqrt(minD);
              cS = mix(cS, cS * 0.65, smoothstep(0.30, 0.12, dC) * uMoonFeat.x * 0.52);
              cS = mix(cS, uMoonColC * 1.15, exp(-pow((dC - 0.33) / 0.06, 2.0)) * uMoonFeat.x * 0.32);
            }
            if (uMoonFeat.y > 0.1) {
              float l1 = 1.0 - smoothstep(0.0, 0.055, abs(fbm3(nLoc * 7.5 + vec3(1.2)) - 0.50));
              cS = mix(cS, uMoonColC, l1 * uMoonFeat.y * 0.72);
            }
            if (uMoonFeat.z > 0.85) {
              float vent = smoothstep(0.76, 0.86, fbm3(nLoc * 9.5 + vec3(3.4)));
              cS += blackbody(1550.0 + vent * 1200.0) * vent * 0.95;
            } else if (uMoonFeat.z > 0.65) {
              float hM = 1.0 - smoothstep(0.28, 0.44, length(nLoc - normalize(vec3(0.62, 0.06, 0.78))));
              cS = mix(cS, uMoonColC, hM * 0.90);
            }
          }
          if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(120.0 + diffC * 240.0), 1.0); return; }
          float rim = pow(1.0 - max(0.0, dot(smoothN, Vb)), 3.0);
          vec3 litC = cS * (0.04 + 1.15 * diffC) + uMoonColC * rim * (uMoonFeat.w > 1.5 ? 0.55 : 0.16) * dayC;
          fragColor = vec4(filmicTonemap(litC, uExposure), 1.0);
          return;
        }
      }

      // Silky smooth normals for viscous fluid lobes, crisp planar facets for crust plates & metallic core nuggets!
      vec3 facetN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
      if (dot(facetN, smoothN) < 0.0) facetN = -facetN;
      float facetW = uViscous > 0.85 ? 0.08 : (uViscous > 0.65 ? 0.94 : (uViscous > 0.10 ? 0.72 : 0.70));
      vec3 N = normalize(mix(smoothN, facetN, facetW));

      float grain = fbm3(vLocal * 4.8 + vec3(uSeed * 0.7, uSeed * 1.1, 0.5));
      float cracks = pow(1.0 - abs(fbm3(vLocal * 6.5 + vec3(uSeed)) * 2.0 - 1.0), 2.4);
      float diff = max(0.0, dot(N, L)) * sunVis;
      vec3 col = uColor * (0.68 + grain * 0.52) * (0.06 + 1.08 * diff);

      float tempK = 240.0 + uHeat * 5200.0 + cracks * uHeat * 2200.0;
      if (uThermal > 0.5) { fragColor = vec4(thermalFLIR(tempK), 1.0); return; }

      if (uRelativistic > 0.5) {
        col = mix(col, vec3(0.85, 1.15, 1.6), 0.80);
      } else if (uViscous > 0.85) {
        // 4. VISCOUS MOLTEN MANTLE / CRYO-SLUSH LOBE: glossy liquid skin + cooling veins + Fresnel glow!
        float fres = pow(1.0 - max(0.0, dot(N, Vb)), 2.8);
        vec3 H = normalize(L + Vb);
        float wetSpec = pow(max(0.0, dot(N, H)), 56.0) * (0.35 + 0.65 * sunVis);
        float skinFlow = fbm3(vLocal * 3.6 + vec3(uTime * 0.10, -uTime * 0.08, uSeed));
        float skinVein = pow(1.0 - abs(skinFlow * 2.0 - 1.0), 2.2);
        bool isCryoSlush = (uBodyId == 8 || uBodyId == 9 || (uBodyId >= 10 && uColor.b > uColor.r * 1.15));
        if (isCryoSlush) {
          vec3 iceCore = mix(uColor * 0.65, vec3(0.58, 0.94, 1.20), skinFlow);
          col = iceCore * (0.45 + 0.65 * diff) + vec3(0.55, 0.95, 1.25) * fres * 0.75 + vec3(0.95, 0.98, 1.0) * wetSpec * 0.55;
        } else {
          vec3 lavaBase = blackbody(1380.0 + uHeat * 1950.0 + skinVein * 1450.0);
          vec3 darkSkin = vec3(0.08, 0.04, 0.03) * (0.4 + 0.6 * diff);
          float skinMask = smoothstep(0.32, 0.76, skinFlow) * (1.0 - smoothstep(1.35, 1.75, uHeat)) * 0.55;
          col = mix(lavaBase, darkSkin, skinMask);
          col += blackbody(2400.0 + uHeat * 1400.0) * fres * 0.65 + vec3(1.15, 0.88, 0.55) * wetSpec * 0.48;
        }
      } else if (uViscous > 0.65) {
        // 3. FACETED DENSE CORE SHRAPNEL / METALLIC FE-NI NUGGET (crisp metallic specular + incandescent core seams!)
        vec3 H = normalize(L + Vb);
        float metSpec = pow(max(0.0, dot(N, H)), 44.0) * (0.35 + 0.65 * sunVis);
        float fresC = pow(1.0 - max(0.0, dot(N, Vb)), 2.6);
        vec3 metalBase = uColor * (0.52 + 0.68 * grain) * (0.14 + 1.05 * diff) + mix(uColor, vec3(1.0), 0.55) * metSpec * 0.85;
        if (uHeat > 0.35) {
          vec3 coreGlow = blackbody(1600.0 + uHeat * 2100.0 + cracks * 1400.0);
          float gAmt = clamp((uHeat - 0.35) * 0.72 + cracks * 0.45, 0.0, 0.92);
          col = mix(metalBase, coreGlow, gAmt) + coreGlow * fresC * 0.45;
        } else {
          col = metalBase;
        }
      } else if (uViscous > 0.40) {
        // 2. CRYSTALLINE ICY CRUST SLAB (Europa/Enceladus/Pluto/Triton: glossy ice top, translucent cyan fractured cliff walls!)
        vec3 H = normalize(L + Vb);
        float iceSpec = pow(max(0.0, dot(N, H)), 52.0) * (0.25 + 0.75 * sunVis);
        float fresI = pow(1.0 - max(0.0, dot(N, Vb)), 2.4);
        float sideCliff = smoothstep(0.45, -0.30, vLocal.y);
        vec3 topIce = uColor * (0.76 + 0.34 * grain) * (0.12 + 1.10 * diff);
        vec3 fracIce = mix(vec3(0.32, 0.72, 0.96), vec3(0.76, 0.95, 1.05), grain) * (0.35 + 0.85 * diff);
        col = mix(topIce, fracIce, sideCliff * 0.82) + vec3(0.90, 0.97, 1.0) * iceSpec * 0.68 + vec3(0.45, 0.85, 1.05) * fresI * 0.42;
      } else if (uViscous > 0.10) {
        // 1. CURVED LITHOSPHERIC CRUST PLATE: dark fractured crust top (vLocal.y > 0) + sheared incandescent basalt cliffs & molten underside (vLocal.y < 0)!
        float underMask = smoothstep(0.16, -0.30, vLocal.y);
        float cliffBand = smoothstep(0.42, 0.12, abs(vLocal.y)) * (1.0 - smoothstep(0.12, 0.48, abs(vLocal.y)));
        float fissureMask = pow(cracks, 1.7) * clamp(uHeat * 1.15, 0.0, 1.0);
        vec3 topCrust = col * (0.48 + 0.68 * diff);
        vec3 magmaUnder = blackbody(1450.0 + uHeat * 2100.0 + cracks * 1650.0);
        col = mix(topCrust, magmaUnder, clamp(max(underMask * 0.92, max(fissureMask * 0.86, cliffBand * uHeat * 0.55)), 0.0, 0.96));
        float edgeGlow = pow(1.0 - max(0.0, dot(N, Vb)), 2.4) * (0.35 + 0.65 * underMask);
        col += blackbody(2600.0) * edgeGlow * clamp(uHeat * 0.65, 0.0, 0.95);
      } else if (uHeat > 0.05) {
        // Dark charred volcanic rock outside, blazing fiery magma strictly inside cracked seams (core chunks glow fully!)
        float coreMode = smoothstep(1.30, 1.60, uHeat);
        float fissureMask = pow(cracks, 1.8) * clamp(uHeat * 1.15, 0.0, 1.0);
        vec3 bb = blackbody(1000.0 + uHeat * 1400.0 + cracks * 1950.0);
        vec3 rockLit = col * (0.38 + 0.62 * diff);
        col = mix(rockLit, bb, clamp(fissureMask * 0.92 + coreMode * 0.88, 0.0, 0.98));
        // Incandescent atmospheric bow-shock plasma rim during high-speed entry!
        float bowRim = pow(1.0 - max(0.0, dot(N, Vb)), 2.2);
        col += blackbody(2400.0 + uHeat * 2600.0) * bowRim * clamp(uHeat * 0.95, 0.0, 1.35);
      }

      // Unified 2-segment slant-path atmospheric perspective + cloud mist on bodies viewed in Survey mode!
      if (uAtmoParams.x < 2400.0 && (uAtmoHealth > 0.005 || uCloudFog > 0.005)) {
        vec3 toCamB = uCamPos - vWorldPos;
        float bDist = length(toCamB);
        float bAltKm = max(0.0, (length(vWorldPos) - 1.0) * uAtmoParams.y);
        col = applySurveyAtmo(col, bDist, bAltKm, normalize(vWorldPos), toCamB / max(1e-6, bDist), L, uAtmoParams, uAtmoHealth, uCloudFog, uAtmoDay, clamp(uHeat * 0.55, 0.0, 0.72));
      }
      fragColor = vec4(filmicTonemap(col, uExposure), 1.0);
    }
  `;

  // 5. 3D GPU PARTICLE CLOUD SHADER (Real 3D Sun Lighting + Earth Umbra + Jagged Shards + Volumetric Plumes)
  const PARTICLE_VS = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aColor;
    layout(location = 2) in float aSize;
    layout(location = 3) in float aKind; // 0 = jagged rock shard, 1 = billowing ash/steam cloud, 2 = additive ember/flash, 3 = star
    layout(location = 4) in float aSeed;

    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform float uPointScale;
    uniform float uMaxPtScale;
    uniform float uTime;
    uniform float uTrueAltKm;

    out vec4 vColor;
    out float vKind;
    out float vSeed;
    out vec3 vWorldPos;
    out float vSize;

    ${NOISE_GLSL}

    void main() {
      vec4 clip = uVP * vec4(aPos, 1.0);
      gl_Position = aKind > 2.5 ? vec4(clip.xy, clip.w, clip.w) : applyLogDepth(clip, uLogC, uLogF);
      float minW = uTrueAltKm < 300.0 ? 0.00006 : 0.012;
      float invW = 1.0 / max(minW, clip.w);
      float maxPt = min(${IS_MOBILE ? '340.0' : '460.0'}, max(180.0, uPointScale * ${IS_MOBILE ? '0.44' : '0.55'})) * max(0.45, uMaxPtScale);
      float ptSz = aKind > 2.5 ? aSize : clamp(aSize * uPointScale * invW, 1.4, maxPt);
      gl_PointSize = ptSz;
      vColor = aColor;
      vKind = aKind;
      vSeed = aSeed;
      vWorldPos = aPos;
      vSize = ptSz;
    }
  `;

  const PARTICLE_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec4 vColor;
    in float vKind;
    in float vSeed;
    in vec3 vWorldPos;
    in float vSize;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uEarthExists;
    uniform float uStarVis; // 0 in bright daytime troposphere, 1 in stratosphere/space/night!
    uniform vec3 uCamNad;
    uniform vec3 uCamPos;
    uniform float uTrueAltKm;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;
    uniform float uExposure;
    uniform vec2 uSunScreen; // screen-space Sun direction: vec2(dot(sunDir, camRight), dot(sunDir, camUp))
    uniform vec3 uAtmoDay;
    uniform int uBodyId;
    out vec4 fragColor;

    vec3 acesToneP(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 filmicTonemapP(vec3 lit, float expGain) {
      vec3 c = max(vec3(0.0), lit * expGain - vec3(0.004)) * 1.045;
      return acesToneP(c);
    }

    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x),
                 mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    float expSegAvgP(float aKm, float bKm, float H) {
      float x0 = max(0.0, aKm) / max(0.25, H);
      float x1 = max(0.0, bKm) / max(0.25, H);
      float dx = x0 - x1;
      return abs(dx) < 0.01 ? exp(-0.5 * (x0 + x1)) : (exp(-x1) - exp(-x0)) / dx;
    }
    vec3 applySurveyAtmoP(vec3 lit, float distUnits, vec3 wp, vec3 VtoCam, vec3 L, float selfEm) {
      float h0 = max(0.0, uAtmoParams.x);
      float rB = max(1.0, uAtmoParams.y);
      float H_R = max(0.5, uAtmoParams.z);
      float H_M = max(0.25, H_R * 0.30);
      vec3 sDir = normalize(wp);
      float ndl = dot(sDir, L);
      float day = smoothstep(-0.16, 0.22, ndl);
      float term = exp(-pow((ndl - 0.02) / 0.14, 2.0));
      if (uAtmoHealth > 0.005 && uAtmoParams.z > 0.05 && h0 < 2400.0) {
        float h1 = max(0.0, (length(wp) - 1.0) * rB);
        float hMid = max(0.0, (length(wp + VtoCam * (distUnits * 0.5)) - 1.0) * rB);
        float avgR = 0.5 * (expSegAvgP(h0, hMid, H_R) + expSegAvgP(hMid, h1, H_R));
        float avgM = 0.5 * (expSegAvgP(h0, hMid, H_M) + expSegAvgP(hMid, h1, H_M));
        float effKm = max(0.0, distUnits * rB - 0.16);
        float hazeAmt = (1.0 - exp(-(effKm * (0.0122 * avgR + 0.0205 * avgM) * uAtmoHealth))) * (1.0 - clamp(selfEm, 0.0, 0.80));
        float sunFwd = pow(max(0.0, dot(-VtoCam, L)), 4.5);
        vec3 dayHor = mix(mix(uAtmoDay * 0.86, vec3(0.88, 0.92, 0.97), 0.28), mix(uAtmoDay * 0.62, vec3(0.45, 0.66, 0.92), 0.25), smoothstep(14.0, 95.0, h0) * 0.42);
        vec3 horCol = mix(vec3(0.012, 0.026, 0.064), mix(dayHor, vec3(1.04, 0.58, 0.28), term * 0.72), day) + vec3(0.56, 0.46, 0.34) * sunFwd * day * 0.30;
        lit = mix(lit, horCol, clamp(hazeAmt * 0.94, 0.0, 0.94));
      }
      if (uCloudFog > 0.005) {
        vec3 mistCol = mix(vec3(0.10, 0.14, 0.22), mix(mix(vec3(0.92, 0.95, 1.0), uAtmoDay * 1.12, 0.35), vec3(1.0, 0.68, 0.42), term * 0.55), day);
        lit = mix(lit, mistCol, clamp(uCloudFog * 0.88, 0.0, 0.88));
      }
      return lit;
    }

    float sunShadowFactor(vec3 wp, vec3 L) {
      if (uEarthExists < 0.5) return 1.0;
      float proj = dot(wp, L);
      if (proj >= 0.0) return 1.0;
      float perp = length(wp - L * proj);
      return smoothstep(0.94, 1.12, perp);
    }

    void main() {
      vec2 uv = gl_PointCoord * 2.0 - 1.0;
      float r2 = dot(uv, uv);
      if (r2 > 1.0) discard;

      if (vKind > 2.5) {
        // Astronomical Pinpoint Starfield (horizon dimming & twinkling strictly gated to real atmosphere!)
        vec3 sDir = normalize(vWorldPos);
        float atmoExt = exp(-max(0.0, uTrueAltKm) / 24.0) * uAtmoHealth;
        float zen = max(0.0, dot(sDir, uCamNad));
        float horizAtten = mix(1.0, 0.45 + 0.55 * smoothstep(0.05, 0.55, zen), atmoExt);
        float vis = clamp(uStarVis * horizAtten, 0.0, 1.0);
        if (vis < 0.01) discard;
        float twk = mix(1.0, 0.94 + 0.06 * sin(uTime * (2.2 + fract(vSeed) * 3.5) + vSeed * 19.0), atmoExt);
        float hero = smoothstep(2.9, 4.6, vSize);
        float core = exp(-r2 * mix(16.0, 34.0, hero));
        float halo = exp(-r2 * 5.8) * (0.12 + hero * 0.20);
        // Delicate 4-point optical diffraction cross ONLY on rare bright 1st-magnitude hero stars!
        float crossX = exp(-abs(uv.y) * 18.0 - abs(uv.x) * 3.2);
        float crossY = exp(-abs(uv.x) * 18.0 - abs(uv.y) * 3.2);
        float glint = (crossX + crossY) * hero * 0.34;
        float a = clamp((core + halo + glint) * vColor.a * vis * twk, 0.0, 1.0);
        if (a < 0.01) discard;
        vec3 sCol = mix(vColor.rgb, vec3(1.0), core * 0.65);
        fragColor = vec4(sCol, a);
        return;
      }

      if (vKind > 1.5) {
        // Crisp anisotropic incandescent molten sparks / flash cores (true cockpit clearance 25m..160m!)
        float nearFade = uTrueAltKm < 120.0 ? smoothstep(0.000004, 0.000025, length(vWorldPos - uCamPos)) : 1.0;
        if (nearFade < 0.01) discard;
        float isFlash = smoothstep(28.0, 75.0, vSize);
        float angS = vSeed * 2.13;
        float cs = cos(angS), ss = sin(angS);
        vec2 suv = mat2(cs, -ss, ss, cs) * uv;
        // Small sparks stretch into sharp 3:1 incandescent embers; large blast flashes stay soft radial bloom!
        vec2 stre = mix(vec2(suv.x * 2.6, suv.y * 0.9), uv, isFlash);
        float sr2 = dot(stre, stre);
        float core = exp(-sr2 * mix(9.5, 4.8, isFlash));
        float halo = exp(-r2 * 3.6) * mix(0.22, 0.42, isFlash);
        float a = (core + halo) * vColor.a * nearFade * mix(0.82, 0.68, isFlash) * (1.0 - uCloudFog * 0.78);
        if (a < 0.008) discard;
        fragColor = vec4(vColor.rgb * (0.85 + core * 1.05) * clamp(uExposure, 0.55, 1.35), a);
        return;
      }

      // True cockpit clearance fade (75m..540m) — keeps massive PyroCb, base surges & airburst clouds visible right in front of the ship!
      float pDist = length(vWorldPos - uCamPos);
      float cockpitNearFade = uTrueAltKm < 120.0 ? smoothstep(0.000012, 0.000085, pDist) : 1.0;
      if (cockpitNearFade < 0.01) discard;

      vec3 L = normalize(uSunDir);
      float umbra = sunShadowFactor(vWorldPos, L);
      float ndlP = dot(normalize(vWorldPos + vec3(0.0001)), L);
      float daySide = smoothstep(-0.25, 0.35, ndlP) * umbra;
      float termP = exp(-pow((ndlP - 0.02) / 0.15, 2.0));
      float selfLit = clamp((vColor.r - vColor.b) * 1.4, 0.0, 0.85);
      float lightFactor = mix(0.18 + 0.88 * daySide, 1.0, selfLit);
      vec2 sunScr = vec2(uSunScreen.x, -uSunScreen.y);

      if (vKind > 0.5) {
        // Volumetric Pyrocumulonimbus (PyroCb) Cohesive Billowing Smoke & Glaciated Ice Anvil Clouds!
        float pyroHeat = clamp((vKind - 0.60) / 0.80, 0.0, 1.0);
        float rot = vSeed * 0.73 + uTime * (0.030 * (fract(vSeed * 1.9) - 0.5));
        float ca = cos(rot), sa = sin(rot);
        vec2 ruv = mat2(ca, -sa, sa, ca) * uv;
        // Subtle natural cumulus fullness (1.0..1.28 instead of stretched ribbons!)
        float aspect = 1.0 + fract(vSeed * 3.71) * 0.28;
        vec2 suv = vec2(ruv.x * aspect, ruv.y) * 1.02;
        float rad = length(suv);
        if (rad > 1.0) discard;

        // Rotated multi-octave curl FBM (golden rotation matrix eliminates square/blocky grid chunkiness completely!)
        const mat2 mRot = mat2(0.80, 0.60, -0.60, 0.80);
        vec2 p = suv * (1.85 + fract(vSeed * 2.13) * 0.85) + vec2(vSeed * 1.7, vSeed * 0.9);
        vec2 drift = vec2(uTime * 0.075, -uTime * 0.055);
        vec2 q = vec2(n2(p + drift), n2(mRot * p + vec2(5.2, 1.3) - drift * 0.8));
        vec2 p2 = mRot * (p * 1.95) + q * 0.85;
        vec2 rW = (${IS_MOBILE ? 'false' : 'vSize > 48.0'})
          ? vec2(n2(p2 + vec2(1.7, 9.2)), n2(mRot * p2 + vec2(8.3, 2.8)))
          : q;
        float f1 = n2(p + rW * 0.78);
        float f2 = n2(mRot * (p * 2.35) - q * 0.65 + 3.1);
        float f3Atten = smoothstep(28.0, 150.0, vSize);
        float f3 = f3Atten > 0.01 ? mix(0.5, n2(mRot * (p * 4.6) + 7.4), f3Atten) : 0.5;
        float f = f1 * 0.52 + f2 * 0.32 + f3 * 0.16;

        // Continuous unbroken cloud body + organically feathered billowing rim (ZERO Swiss-cheese holes or jagged fragments!)
        float rimNoise = (f - 0.5) * 0.34 * smoothstep(0.14, 0.88, rad);
        float rEff = clamp(rad + rimNoise, 0.0, 1.0);
        float softCore = pow(max(0.0, 1.0 - rEff * rEff), 1.80);
        float billowTex = 0.78 + 0.22 * smoothstep(0.20, 0.82, f);
        float density = clamp(softCore * billowTex, 0.0, 1.0);
        if (density < 0.010) discard;

        // Cohesive volumetric shading (gentle per-puff gradient so overlapping puffs melt into one unified cloud mass!)
        vec3 Vp = normalize(vWorldPos - uCamPos);
        float cosTh = dot(Vp, L);
        float hg = 0.60 / (12.566 * pow(max(0.18, 1.38 - 1.18 * cosTh), 1.5));
        float sunGrad = clamp(dot(uv, sunScr) * 0.28 + (f - 0.48) * 0.54 - uv.y * 0.14, -0.45, 0.55);
        float cloudLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vColor.rgb * mix(vec3(0.64, 0.67, 0.75), vec3(0.72, 0.76, 0.84), smoothstep(0.35, 0.85, cloudLuma));
        vec3 litTint = vColor.rgb * (0.94 + 0.28 * max(0.0, sunGrad));
        vec3 cloudCol = mix(shadowTint, litTint, smoothstep(-0.45, 0.48, sunGrad)) * lightFactor;
        // Soft sunlit silver-white cumulus rim & forward scatter
        float silverRim = (0.20 + clamp(hg * 0.38, 0.0, 0.52)) * (1.0 - density * 0.52) * smoothstep(0.04, 0.45, density) * daySide;
        cloudCol += mix(vec3(0.24, 0.22, 0.20), vec3(0.46, 0.48, 0.52), smoothstep(0.32, 0.82, cloudLuma)) * silverRim;

        // Crater fire under-glow illuminating the underside of dark lower PyroCb stem clouds!
        if (pyroHeat > 0.12) {
          float underGlow = smoothstep(0.42, -0.68, uv.y) * smoothstep(0.12, 0.82, pyroHeat) * (0.52 + 0.48 * f);
          cloudCol += vec3(1.15, 0.40, 0.08) * underGlow * (1.02 - cloudLuma * 0.42);
        }

        // Subtle, sporadic Pyrogenic Dry Lightning micro-flashes deep inside dense turbulent convective columns!
        if (pyroHeat > 0.22 && pyroHeat < 0.92 && density > 0.20) {
          float boltGate = step(0.82, fract(vSeed * 4.713));
          float pulseA = pow(max(0.0, sin(uTime * (3.7 + fract(vSeed * 2.3) * 4.5) + vSeed * 13.7)), 48.0);
          float pulseB = pow(max(0.0, sin(uTime * 11.3 + vSeed * 29.1)), 6.0);
          float boltFlash = boltGate * pulseA * (0.45 + 0.55 * pulseB)
                          * smoothstep(0.22, 0.58, pyroHeat) * (1.0 - smoothstep(0.78, 0.94, pyroHeat))
                          * smoothstep(0.20, 0.55, density);
          cloudCol += vec3(0.76, 0.86, 1.38) * boltFlash * 1.65;
        }

        if (uAtmoParams.x < 2400.0 && (uAtmoHealth > 0.005 || uCloudFog > 0.005)) {
          cloudCol = applySurveyAtmoP(cloudCol, pDist, vWorldPos, -Vp, L, max(selfLit, pyroHeat * 0.65) * 0.72);
        }
        // Subtle proximity alpha thinning + smooth multi-layer optical build-up (no harsh billboard edges!)
        float proxThin = uTrueAltKm < 120.0 ? mix(0.42, 1.0, smoothstep(0.00008, 0.0014, pDist)) : 1.0;
        fragColor = vec4(filmicTonemapP(cloudCol, uExposure), clamp(density * vColor.a * 0.72 * cockpitNearFade * proxThin, 0.0, 0.88));
        return;
      }

      // Convex chiseled 3D basalt/crust rock chunk (rigidly tumbling sheared stone planes -> ZERO star points!)
      float rotR = vSeed + uTime * (1.8 + fract(vSeed) * 3.0);
      float ca = cos(rotR), sa = sin(rotR);
      vec2 ruv = mat2(ca, -sa, sa, ca) * uv;
      float aspectR = 0.72 + fract(vSeed * 4.17) * 0.78;
      vec2 qv = vec2(ruv.x * aspectR, ruv.y) * 1.38;
      float s0 = fract(vSeed * 1.37) * 6.283;
      float idSeed = floor(vSeed * 11.0);
      float dMax = -10.0;
      vec2 bestN = vec2(0.0, 1.0);
      for (int k = 0; k < 5; k++) {
        float fk = float(k);
        float a = fk * 1.256637 + s0 + (h2(vec2(fk, idSeed)) - 0.5) * 0.52;
        vec2 pn = vec2(cos(a), sin(a));
        float distOff = 0.60 + h2(vec2(fk + 3.7, idSeed)) * 0.28;
        float d = dot(qv, pn) - distOff;
        if (d > dMax) { dMax = d; bestN = pn; }
      }
      if (dMax > 0.0) discard;
      float edgeAA = smoothstep(0.0, -0.09, dMax);
      float grainR = n2(qv * 5.2 + vec2(vSeed * 2.3, vSeed * 1.1));
      vec3 rockN = normalize(vec3(bestN * smoothstep(-0.34, -0.02, dMax) * 0.85 + (grainR - 0.5) * 0.24, 0.78));
      vec2 sunRot = mat2(ca, sa, -sa, ca) * sunScr;
      vec3 sun2D = normalize(vec3(sunRot.x, sunRot.y, 0.65));
      float bevelLit = 0.30 + 0.88 * max(0.0, dot(rockN, sun2D));
      vec3 stoneCol = vColor.rgb * (0.72 + 0.42 * grainR) * bevelLit * lightFactor;
      if (uAtmoParams.x < 2400.0 && (uAtmoHealth > 0.005 || uCloudFog > 0.005)) {
        stoneCol = applySurveyAtmoP(stoneCol, pDist, vWorldPos, normalize(uCamPos - vWorldPos), L, selfLit * 0.68);
      }
      fragColor = vec4(filmicTonemapP(stoneCol, uExposure), vColor.a * edgeAA * cockpitNearFade);
    }
  `;

  // 6. 7-RING WORLD-LOCKED CDLOD SPHERICAL CLIPMAP + 48-BIT DEKKER 1-FT PRECISION + SHARED ATMOSPHERE SHADER
  const SURVEY_VS = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location = 0) in vec4 aRingPos; // xy = local ring grid coord [-1..1], z = ringScale (1..64), w = ringIdx (0..6)

    uniform mat4 uVPRel;       // Projection * Camera-Centered Rotation View (zero float jitter!)
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uAnchorRel;   // (uPatchCenter * (1 + uAnchorElev) - camPos) computed in 64-bit JS!
    uniform float uAnchorCraterNet; // exact crater (rim - depth) at uPatchCenter (eliminates 32-vs-64 bit drift even after impacts!)
    uniform vec3 uPatchCenter;
    uniform vec3 uPatchRight;
    uniform vec3 uPatchFwd;
    uniform float uBaseSpan;   // inner ring span (total span = 64 * uBaseSpan!)
    uniform float uShipAlt;
    uniform float uInnerAtmo;  // 0 in space -> 1 inside inner atmosphere (< 11 mi -> 4.7 mi)
    uniform float uCloseRelief; // 0 above 1.5 mi -> 1 close to ground (extra local knolls & dips!)
    uniform float uOceanHealth;
    uniform float uBreakage;
    uniform float uCrustDamage;
    uniform float uDSCRad;
    uniform int uBodyId;
    uniform float uShowShock;
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform vec4 uImpAxis[${MAX_IMPACTS}];
    uniform int uImpCount;

    out vec3 vDir;
    out vec3 vDirDelta; // exact dir - uPatchCenter for 48-bit Dekker triplanar UVs!
    out vec3 vRelPos;
    out float vOuterEdge;
    out float vCraterD;
    out float vCraterR;
    out float vBaseH;
    out float vMacroN;
    out float vMorph;
    out float vLocalH;
    out float vCrack;
    out vec3 vSmoothN;
    out float vElevU;

    ${NOISE_GLSL}

    void main() {
      // Even-index CDLOD Geomorphing: snaps odd vertices smoothly toward even parents -> ZERO pop-in & ZERO slivers!
      float ringScale = aRingPos.z;
      vec2 gp = aRingPos.xy;
      float maxC = max(abs(gp.x), abs(gp.y));
      float morph = smoothstep(0.72, 0.98, maxC) * step(aRingPos.w, 5.5);
      vec2 gridIdx = gp * 32.0;
      vec2 oddOff = mod(abs(floor(gridIdx + 0.5)), 2.0) * sign(gridIdx);
      vec2 g = gp - (oddOff / 32.0) * morph;

      // Continuous angular-distance Nyquist metric (identical on shared Ring k / Ring k+1 boundary vertices -> ZERO ridge slivers!)
      vec2 angOff = g * (uBaseSpan * ringScale);
      float distAng = length(angOff);
      float baseCellAng = uBaseSpan / 32.0;
      float cellAng = max(baseCellAng, distAng / 16.0);
      vec3 tang = uPatchRight * angOff.x + uPatchFwd * angOff.y;
      float r2 = dot(angOff, angOff);
      float sLen = sqrt(1.0 + r2);
      vec3 dir = (uPatchCenter + tang) / sLen;

      // Exact zero-cancellation spherical offset: dir - uPatchCenter accurate to sub-millimeters at 1-foot altitude!
      vec3 dirMinusCenter = (tang - uPatchCenter * (r2 / (1.0 + sLen))) / sLen;

      // Shared ridged-multifractal continental heightfield + Nyquist band-limited Inner-Atmosphere 3D Hills & Rivers!
      float baseH = 0.5;
      float nMacro = 0.5;
      vec3 locRel = vec3(0.0, 1.0, 1.0);
      float elev = 0.0;
      float cElevGPU = 0.0;
      bool isEarthOceanV = false;
      vec3 smoothN = dir;
      if ((uBodyId >= 1 && uBodyId <= 5) || uBodyId >= 10) {
        bool isEarth = (uBodyId == 3);
        float seaLevel = isEarth ? (0.505 - (1.0 - uOceanHealth) * 0.24) : 0.505;
        baseH = fbm4(dir * 2.15 + vec3(1.3, -0.7, 2.1));
        isEarthOceanV = isEarth && (baseH <= seaLevel);
        nMacro = fbm3(dir * 9.5 + vec3(-1.4, 2.1, 0.7));
        float rRaw = nMacro * 2.0 - 1.0;
        float mRidge = 1.0 - sqrt(rRaw * rRaw + 0.018);
        float mMask = smoothstep(seaLevel, seaLevel + 0.09, baseH);
        locRel = evalInnerReliefBand(dir, baseH, seaLevel, mRidge, uInnerAtmo, uCloseRelief, isEarth, cellAng);
        elev = max(0.0, (baseH - seaLevel) * 0.0072) + mMask * (mRidge * mRidge) * 0.0024 + locRel.x;

        // Analytical smooth per-vertex terrain normal (eliminates flat-triangle origami faceting at low altitude!)
        if (!isEarthOceanV) {
          float epsN = max(0.000018, cellAng * 0.85);
          vec3 dX = normalize(dir + uPatchRight * epsN);
          vec3 dZ = normalize(dir + uPatchFwd * epsN);
          float eX = elev;
          float eZ = elev;
          if (uInnerAtmo > 0.01) {
            float lX = evalInnerReliefBand(dX, baseH, seaLevel, mRidge, uInnerAtmo, uCloseRelief, isEarth, cellAng).x;
            float lZ = evalInnerReliefBand(dZ, baseH, seaLevel, mRidge, uInnerAtmo, uCloseRelief, isEarth, cellAng).x;
            eX = (elev - locRel.x) + lX;
            eZ = (elev - locRel.x) + lZ;
          }
          float mX = fastFbm2(dX * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0;
          float mZ = fastFbm2(dZ * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0;
          float rX = 1.0 - sqrt(mX * mX + 0.018);
          float rZ = 1.0 - sqrt(mZ * mZ + 0.018);
          eX += mMask * (rX * rX - mRidge * mRidge) * 0.0024;
          eZ += mMask * (rZ * rZ - mRidge * mRidge) * 0.0024;
          float dHdX = clamp((eX - elev) / epsN, -1.2, 1.2);
          float dHdZ = clamp((eZ - elev) / epsN, -1.2, 1.2);
          smoothN = normalize(dir - uPatchRight * dHdX - uPatchFwd * dHdZ);
        }

        // Evaluate anchor elevation on GPU at the exact nadir cell spacing so (elev - cElevGPU) has ZERO step or drift!
        float cBaseH = fbm4(uPatchCenter * 2.15 + vec3(1.3, -0.7, 2.1));
        float cRRaw = fbm3(uPatchCenter * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0;
        float cMRidge = 1.0 - sqrt(cRRaw * cRRaw + 0.018);
        float cMMask = smoothstep(seaLevel, seaLevel + 0.09, cBaseH);
        vec3 cLocRel = evalInnerReliefBand(uPatchCenter, cBaseH, seaLevel, cMRidge, uInnerAtmo, uCloseRelief, isEarth, baseCellAng);
        cElevGPU = max(0.0, (cBaseH - seaLevel) * 0.0072) + cMMask * (cMRidge * cMRidge) * 0.0024 + cLocRel.x;
      }

      float craterD = 0.0;
      float craterR = 0.0;
      float shockHeave = 0.0;
      float stressProx = 0.0;
      bool isBrittleRegS = (uBodyId == 1 || uBodyId == 4 || uBodyId >= 10);
      float dscRS = max(0.0002, uDSCRad);
      if (uImpCount > 0) {
        for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          if (uImpAxis[i].w < 0.0) continue;
          vec3 impDir = uImpPos[i].xyz;
          float cRad = uImpPos[i].w;
          float cDepth = uImpData[i].x;
          float age = uImpData[i].y;
          float heatLvl = uImpData[i].z;
          float shockR = uImpData[i].w;
          float stretch = max(1.0, uImpAxis[i].w);
          vec3 dCh = dir - impDir;
          float ch2 = dot(dCh, dCh);
          bool shockActS = (uShowShock > 0.5 && shockR > 0.008 && age < clamp(4.8 + cRad * 16.0, 4.8, 11.5));
          float needAngS = max(isEarthOceanV ? (cRad * 4.6) : (cRad * stretch * 1.52), (uBreakage > 0.03 || uCrustDamage > 0.03) ? max(0.24, cRad * 4.8) : 0.0);
          if (!shockActS && ch2 > needAngS * needAngS * 1.06) continue;

          float cosA = dot(dir, impDir);
          float ang = 2.0 * asin(clamp(sqrt(ch2) * 0.5, 0.0, 1.0));
          if (((uBodyId >= 1 && uBodyId <= 5) || uBodyId >= 10) && cDepth > 1e-7) {
            stressProx = max(stressProx, exp(-ang / max(0.18, cRad * 4.5)) * smoothstep(0.004, 0.045, cRad));
          }

          if (((uBodyId >= 1 && uBodyId <= 5) || uBodyId >= 10) && cRad > 1e-7 && cDepth > 1e-7) {
            float tExc = clamp(0.42 + cRad * 1.15, 0.42, 1.15);
            float uE = clamp(age / tExc, 0.0, 1.0);
            float curRad = cRad * (0.16 + 0.84 * (1.0 - pow(1.0 - uE, 2.6)));
            float ringT = max(0.0, age - tExc * 0.65);
            float ringFreq = clamp(10.5 / sqrt(max(0.001, cRad * 25.0)), 3.0, 12.0);
            float ringAmp = isBrittleRegS ? 0.012 : 0.028;
            float ring = age > tExc * 0.65 ? sin(ringT * ringFreq) * exp(-ringT * 5.2) * ringAmp : 0.0;
            float curDepth = cDepth * max(0.0, (1.0 - pow(1.0 - uE, 2.4)) + sin(uE * 3.14159) * 0.08 + ring);
            float rimAnim = smoothstep(0.04, 0.72, uE) * (1.0 + 0.10 * sin(uE * 3.14159) + ring * 0.2);

            if (ang < curRad * stretch * (isEarthOceanV ? 1.85 : 1.48)) {
              float effAng = ang;
              if (stretch > 1.04 && ang > 0.0001) {
                vec3 tV = dir - impDir * cosA;
                float tLen = length(tV);
                if (tLen > 0.0001) {
                  vec3 tUnit = tV / tLen;
                  float along = dot(tUnit, uImpAxis[i].xyz);
                  float perp = sqrt(max(0.0, 1.0 - along * along));
                  effAng = ang * sqrt((along * along) / (stretch * stretch) + perp * perp * (stretch * 0.72));
                }
              }
              if (isEarthOceanV) {
                float rCavMax = curRad * 1.28;
                float tHold = clamp(0.35 + cRad * 32.0, 0.35, 3.2);
                float cBore = 3.14e-5 * sqrt(clamp(uOceanHealth, 0.04, 1.0));
                float refillFrac = clamp(cBore * max(0.0, age - tHold) / max(1e-7, rCavMax), 0.0, 1.0);
                float dryFloor = smoothstep(0.42, 0.12, uOceanHealth);
                float activeCavFrac = max(dryFloor, 1.0 - refillFrac);
                float rCav = rCavMax * activeCavFrac;
                float cavVis = smoothstep(0.0, 0.08, activeCavFrac);
                if (rCav > 1e-7 && effAng < rCav) {
                  float tc = effAng / rCav;
                  float cavDepth = max(curDepth, 0.00063 * smoothstep(0.0002, 0.0018, cRad));
                  craterD += (1.0 - tc * tc) * cavDepth * cavVis;
                } else if (rCav > 1e-7 && effAng < rCav * 1.42) {
                  float tr = (effAng - rCav) / max(1e-7, rCav * 0.42);
                  float boreH = sin((1.0 - tr) * 3.14159) * min(0.0016, max(cDepth * 0.30, curRad * 0.08)) * rimAnim * cavVis;
                  craterR = max(craterR, boreH);
                }
              } else if (effAng < curRad) {
                float t = effAng / curRad;
                float bowl = (1.0 - t * t) * (1.0 - t * t) * curDepth;
                float peakProg = smoothstep(0.55, 1.35, age / tExc);
                float complexM = smoothstep(dscRS * 1.2, dscRS * 3.5, cRad);
                float ringMorph = smoothstep(dscRS * 10.0, dscRS * 22.0, cRad);
                float cPeak = pow(1.0 - smoothstep(0.0, 0.36, t), 2.0);
                float pRing = exp(-pow((t - 0.42) / 0.10, 2.0));
                float peakLift = peakProg * mix(cPeak, pRing * 0.85 + cPeak * 0.22, ringMorph) * cDepth * 0.34 * complexM;
                craterD += max(0.0, bowl - peakLift);
              } else if (effAng < curRad * 1.48) {
                float t = (effAng - curRad) / (curRad * 0.48);
                craterR = max(craterR, sin((1.0 - t) * 3.14159) * cDepth * 0.28 * rimAnim);
              }
            }
            // Crisp ocean tsunami swell (capped cleanly and settles promptly!)
            if (isEarthOceanV && ang < curRad * 3.8 && age > 0.25 && age < 10.5) {
              float tsFreq = clamp(24.0 / max(curRad, 0.0002), 26.0, 180.0);
              float tsEnv = smoothstep(curRad * 0.55, curRad * 1.05, ang) * (1.0 - smoothstep(curRad * 1.4, curRad * 3.8, ang)) * exp(-age * 0.34);
              shockHeave += sin((ang - curRad * (1.0 + age * 0.55)) * tsFreq) * tsEnv * min(0.0008, curRad * 0.045);
            }
          }
          if (shockActS) {
            float maxAgeSV = clamp(4.8 + cRad * 16.0, 4.8, 11.5);
            float waveFade = exp(-age * 0.62) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeSV, maxAgeSV * 0.68, age) / (1.0 + shockR * 1.15);
            float antipodeAmp = 1.0 + 0.35 * smoothstep(2.65, 3.10, shockR) * smoothstep(2.75, 3.14, ang);
            float dAng = ang - shockR;
            float bandW = 0.018 + shockR * 0.009;
            if (abs(dAng) < bandW * 2.6) {
              float q = dAng / bandW;
              float pulse = exp(-0.5 * q * q) * (1.0 - 0.32 * q) * waveFade;
              shockHeave += pulse * min(0.0012, 0.00035 + heatLvl * 0.00042) * antipodeAmp;
            }
          }
        }
      }
      craterD = min(0.72, craterD);

      // Physical Tectonic Plate Magma Rifts & Crust Slab Heave in Survey Mode (matches EARTH_VS 1:1!)
      float crackAmtS = 0.0;
      float plateSepS = 0.0;
      float localDmgS = clamp(max(uBreakage, uCrustDamage * 0.72), 0.0, 1.0);
      if (((uBodyId >= 1 && uBodyId <= 5) || uBodyId >= 10) && localDmgS > 0.03) {
        vec2 pbS = tectonicPlate(dir);
        float stressMaskS = clamp(mix(stressProx, 1.0, smoothstep(0.28, 0.78, localDmgS)), 0.0, 1.0);
        float effBreakS = localDmgS * (0.28 + 0.72 * stressMaskS);
        if (effBreakS > 0.03) {
          float faultWS = 0.020 + effBreakS * 0.052;
          crackAmtS = smoothstep(faultWS, 0.0, pbS.x) * smoothstep(0.03, 0.30, effBreakS);
          if (effBreakS > 0.26) {
            float shS = (effBreakS - 0.26) / 0.74;
            plateSepS = (shS * (0.004 + pbS.y * 0.014) - crackAmtS * shS * 0.024) * (isEarthOceanV ? 0.35 : 1.0);
          }
        }
      }

      float outerNorm = aRingPos.w > 5.5 ? maxC : 0.0;
      float bz = smoothstep(0.30, 0.46, uShipAlt);
      float lift = bz * 0.00035 * (1.0 - smoothstep(0.76, 1.0, outerNorm));
      float netH = max(-0.76, elev + craterR - craterD + shockHeave + plateSepS + lift);
      // Lock anchor height strictly in GPU float space + exact crater delta -> ZERO 1-ft jump even after strikes!
      float anchorRefH = cElevGPU + uAnchorCraterNet;
      vec3 surfDelta = dirMinusCenter * (1.0 + netH) + uPatchCenter * (netH - anchorRefH);
      vec3 relPos = uAnchorRel + surfDelta;

      vDir = dir;
      vDirDelta = dirMinusCenter;
      vRelPos = relPos;
      vOuterEdge = outerNorm;
      vCraterD = craterD;
      vCraterR = craterR;
      vBaseH = baseH;
      vMacroN = nMacro;
      vMorph = morph;
      vLocalH = locRel.x;
      vCrack = crackAmtS;
      vSmoothN = smoothN;
      vElevU = max(0.0, elev + craterR - craterD);
      gl_Position = applyLogDepth(uVPRel * vec4(relPos, 1.0), uLogC, uLogF);
    }
  `;

  const SURVEY_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vDir;
    in vec3 vDirDelta;
    in vec3 vRelPos;
    in float vOuterEdge;
    in float vCraterD;
    in float vCraterR;
    in float vBaseH;
    in float vMacroN;
    in float vMorph;
    in float vLocalH;
    in float vCrack;
    in vec3 vSmoothN;
    in float vElevU;

    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uShipAlt;
    uniform float uTrueAltKm;
    uniform float uInnerAtmo;
    uniform float uPatchBlend;
    uniform float uOceanHealth;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;
    uniform int uBodyId;
    uniform vec3 uAtmoDay;
    uniform vec3 uMoonColA;
    uniform vec3 uMoonColB;
    uniform vec3 uMoonColC;
    uniform vec4 uMoonFeat;
    uniform float uBreakage;
    uniform float uThermal;
    uniform float uShowShock;
    uniform float uExposure;
    uniform vec4 uVelBlur;      // xyz = unit ground-tangent velocity dir, w = blur strength [0..1] (>= 200 mph)
    uniform vec4 uTargetMarker; // xyz = unit target dir, w = angular footprint radius
    uniform vec3 uTargetDelta;  // exact 64-bit (targetDir - uPatchCenter) -> ZERO acos() float32 cancellation!
    uniform float uTargetActive;
    uniform vec3 uCenterHi; // 48-bit Dekker high part of pCenter
    uniform vec3 uCenterLo; // 48-bit Dekker low part of pCenter
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform vec4 uImpAxis[${MAX_IMPACTS}];
    uniform int uImpCount;

    uniform sampler2D uTexRock;
    uniform sampler2D uTexGrass;
    uniform sampler2D uTexDirt;
    uniform sampler2D uTexWater;

    out vec4 fragColor;

    ${NOISE_GLSL}

    // Cheap 2x2x2 spherical cellular crater field for Moon & Mercury Survey fidelity -> vec2(bowlDepth, brightRim)
    vec2 craterCellS(vec3 p) {
      vec3 fi = floor(p - 0.5);
      float minD = 9.0;
      for (int dz = 0; dz <= 1; dz++) {
        for (int dy = 0; dy <= 1; dy++) {
          for (int dx = 0; dx <= 1; dx++) {
            vec3 c = fi + vec3(float(dx), float(dy), float(dz));
            vec3 j = vec3(hash3(c), hash3(c + vec3(17.3, 31.7, 5.1)), hash3(c + vec3(43.1, 11.9, 27.4)));
            vec3 dv = (c + 0.18 + j * 0.64) - p;
            minD = min(minD, dot(dv, dv));
          }
        }
      }
      float d = sqrt(minD);
      float bowl = 1.0 - smoothstep(0.04, 0.30, d);
      float rim  = exp(-pow((d - 0.31) / 0.075, 2.0));
      return vec2(bowl, rim);
    }

    // 48-Bit Dekker Double-Single Power-of-Two Triplanar Lookup using explicit analytical textureGrad() (ZERO divergent mip artifacts & ZERO 90-deg axis swaps!)
    vec4 sampleTriDekker(sampler2D tex, vec3 cHi, vec3 cLo, vec3 dDelta, vec3 dDdx, vec3 dDdy, vec3 blendW, float scale, vec2 octShift, float gradMul) {
      vec3 uvP = fract(cHi * scale) + fract(cLo * scale) + dDelta * scale;
      vec3 gx = dDdx * (scale * gradMul);
      vec3 gy = dDdy * (scale * gradMul);
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      if (blendW.x > 0.05) {
        acc += textureGrad(tex, uvP.yz + octShift, gx.yz, gy.yz) * blendW.x;
        wSum += blendW.x;
      }
      if (blendW.y > 0.05) {
        acc += textureGrad(tex, uvP.zx + octShift, gx.zx, gy.zx) * blendW.y;
        wSum += blendW.y;
      }
      if (blendW.z > 0.05) {
        acc += textureGrad(tex, uvP.xy + octShift, gx.xy, gy.xy) * blendW.z;
        wSum += blendW.z;
      }
      return acc / max(0.0001, wSum);
    }

    // World-Space Seamless Water Triplanar with explicit textureGrad() (real ~1.5-4 m/s swell, ZERO 45 deg diagonal seam & ZERO mip pops!)
    vec4 sampleWaterTri(sampler2D tex, vec3 cHi, vec3 cLo, vec3 dDelta, vec3 dDdx, vec3 dDdy, vec3 sDir, float scale, vec3 flow3D, float uvSpd, vec2 uvShift, float gradMul, out vec3 outNormW) {
      vec3 w = abs(sDir);
      w = w * w;
      w /= max(0.0001, w.x + w.y + w.z);
      vec3 uvP = fract(cHi * scale) + fract(cLo * scale) + dDelta * scale;
      vec3 ph = fract(flow3D * (uTime * uvSpd));
      vec3 gx = dDdx * (scale * gradMul);
      vec3 gy = dDdy * (scale * gradMul);
      vec4 tX = textureGrad(tex, uvP.yz + ph.yz + uvShift, gx.yz, gy.yz);
      vec4 tY = textureGrad(tex, uvP.zx + ph.zx + uvShift, gx.zx, gy.zx);
      vec4 tZ = textureGrad(tex, uvP.xy + ph.xy + uvShift, gx.xy, gy.xy);
      vec2 gX = tX.rg - 0.5, gY = tY.rg - 0.5, gZ = tZ.rg - 0.5;
      vec3 nW = vec3(0.0, gX.x, gX.y) * w.x
              + vec3(gY.y, 0.0, gY.x) * w.y
              + vec3(gZ.x, gZ.y, 0.0) * w.z;
      outNormW = nW - sDir * dot(nW, sDir);
      return tX * w.x + tY * w.y + tZ * w.z;
    }

    // Continuous 2-Octave Log-2 Dekker Growing PBR Sampling (smooth Hermite fade, NO 90-deg UV flip, analytical gradients!)
    vec4 sampleGrowingPBR(sampler2D tex, vec3 cHi, vec3 cLo, vec3 dDelta, vec3 dDdx, vec3 dDdy, vec3 blendW, float basePow2, float lod0, float lodFrac, float gradMul) {
      float s0 = basePow2 * exp2(lod0);
      vec2 sh0 = vec2(0.37, 0.61) * mod(lod0, 4.0);
      vec2 sh1 = vec2(0.37, 0.61) * mod(lod0 + 1.0, 4.0);
      float f = smoothstep(0.0, 1.0, lodFrac);
      if (f < 0.02) return sampleTriDekker(tex, cHi, cLo, dDelta, dDdx, dDdy, blendW, s0, sh0, gradMul);
      if (f > 0.98) return sampleTriDekker(tex, cHi, cLo, dDelta, dDdx, dDdy, blendW, s0 * 2.0, sh1, gradMul);
      vec4 t0 = sampleTriDekker(tex, cHi, cLo, dDelta, dDdx, dDdy, blendW, s0, sh0, gradMul);
      vec4 t1 = sampleTriDekker(tex, cHi, cLo, dDelta, dDdx, dDdy, blendW, s0 * 2.0, sh1, gradMul);
      return mix(t0, t1, f);
    }

    // Zero-Extra-Tap Motion Blur Sampler via scaled analytical textureGrad()!
    vec4 sampleGrowingPBRBlur(sampler2D tex, vec3 cHi, vec3 cLo, vec3 dDelta, vec3 dDdx, vec3 dDdy, vec3 blendW, float basePow2, float lod0, float lodFrac, vec3 blurOff, float proxBlur) {
      float gradMul = 1.0 + proxBlur * 2.4;
      return sampleGrowingPBR(tex, cHi, cLo, dDelta, dDdx, dDdy, blendW, basePow2, lod0, lodFrac, gradMul);
    }

    void main() {
      float bz = smoothstep(0.30, 0.46, uShipAlt);
      float edgeFade = mix(1.0, 1.0 - smoothstep(0.76, 1.0, vOuterEdge), bz);
      float patchAlpha = edgeFade * uPatchBlend;
      if (patchAlpha < 0.01) discard;

      vec3 dir = normalize(vDir);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(-vRelPos);
      float camDist = length(vRelPos);

      vec3 geomN = normalize(cross(dFdx(vRelPos), dFdy(vRelPos)));
      if (dot(geomN, dir) < 0.0) geomN = -geomN;

      vec3 shockDisp = vec3(0.0);
      vec3 shockNormPush = vec3(0.0);
      vec3 ruptureNormPush = vec3(0.0);
      float impactHeat = 0.0, scorch = 0.0, shockGlow = 0.0;
      float giantScar = 0.0, plumeGlow = 0.0, solarFlare = 0.0, ejectaRays = 0.0;
      float bowlMask = 0.0, bowlDepthNorm = 0.0, ejectaMask = 0.0, outerSinge = 0.0;
      float airburstFootprint = 0.0, airburstHeat = 0.0;
      float ruptureMask = 0.0, ruptureHeat = 0.0;
      float oceanCavity = 0.0, oceanCaldera = 0.0, oceanFoam = 0.0, oceanRipple = 0.0, glacierMoat = 0.0;
      bool isSolid = (uBodyId >= 1 && uBodyId <= 5);
      bool isSun = (uBodyId == 0);
      bool isGas = (uBodyId == 6 || uBodyId == 7);
      bool isIce = (uBodyId == 8 || uBodyId == 9);
      bool isAirless = (uBodyId == 1 || uBodyId == 4);
      float seaLevel = (uBodyId == 3) ? (0.505 - (1.0 - uOceanHealth) * 0.24) : 0.505;
      bool likelyOcean = (uBodyId == 3) && (vBaseH <= seaLevel);
      if (uImpCount > 0) {
        for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          if (uImpAxis[i].w < 0.0) continue; // skip Cutaway-wall interior melt craters in Survey!
          vec3 impDir = uImpPos[i].xyz;
          float cRad = uImpPos[i].w;
          float cDepth = uImpData[i].x;
          float age = uImpData[i].y;
          float heatLvl = uImpData[i].z;
          float shockR = uImpData[i].w;
          float stretch = max(1.0, uImpAxis[i].w);
          // Float32-exact chord-squared early reject (avoids asin/pow/exp on distant impacts across all 1m..1000km scales!)
          float maxImpR = (isGas || isIce)
            ? (cRad * (1.0 + min(3.4, age * 0.09)) * 2.15)
            : (isSun ? (cRad * 2.65) : (cRad * stretch * 3.65));
          float shockMax = (uShowShock > 0.5 && shockR > 0.005 && age < 26.0)
            ? (shockR + max(0.032, 0.044 + shockR * 0.022) * 3.25) : 0.0;
          float maxAng = max(maxImpR, shockMax);
          vec3 dvImp = dir - impDir;
          float d2Imp = dot(dvImp, dvImp);
          if (maxAng < 3.05 && d2Imp > maxAng * maxAng * 1.02) continue;
          float cosA = dot(dir, impDir);
          float ang = 2.0 * asin(clamp(sqrt(d2Imp) * 0.5, 0.0, 1.0));
          float tExcS = clamp(0.65 + cRad * 1.95, 0.65, 1.85);
          float uES = clamp(age / tExcS, 0.0, 1.0);
          float curRadS = cRad * (0.20 + 0.80 * (1.0 - pow(1.0 - uES, 2.4)));
          float coolRate = clamp(0.18 / sqrt(max(0.0005, cRad) * 30.0), 0.008, 0.35);
          float cooling = exp(-age * coolRate);

          if (isGas || isIce) {
            float shearW = 1.0 + min(3.4, age * 0.09 * (0.45 + 0.55 * abs(sin(impDir.y * 12.0))));
            if (ang < curRadS * shearW * 2.1) {
              vec3 eastDir = abs(impDir.y) < 0.98 ? normalize(vec3(-impDir.z, 0.0, impDir.x)) : vec3(1.0, 0.0, 0.0);
              vec3 northDir = cross(impDir, eastDir);
              vec3 tang = dir - impDir * cosA;
              float alongE = dot(tang, eastDir);
              float alongN = dot(tang, northDir);
              float windShift = age * 0.06 * sin(dir.y * 12.0);
              float shE = (alongE - alongN * clamp(windShift, -1.8, 1.8)) / shearW;
              float shR = length(vec2(shE, alongN * 1.15));
              float scarF = max(0.0, 1.0 - shR / max(0.004, curRadS * 1.75));
              giantScar = max(giantScar, smoothstep(0.0, 0.78, scarF) * exp(-age * 0.008));
              float coreF = max(0.0, 1.0 - ang / max(0.003, curRadS * 1.15));
              plumeGlow = max(plumeGlow, coreF * coreF * heatLvl * exp(-age * 0.22));
            }
          } else if (isSun) {
            if (ang < curRadS * 2.6) {
              float fSun = max(0.0, 1.0 - ang / max(0.005, curRadS * 2.6));
              solarFlare = max(solarFlare, fSun * fSun * heatLvl * exp(-age * 0.26));
            }
          } else {
            // Scale-independent crater bowl, ray-streaked ejecta apron, airburst scorch, ocean caldera & land rupture (1 m to 1,000 km!)
            if (curRadS > 1e-7 && ang < curRadS * stretch * 3.6) {
              vec3 tang = dir - impDir * cosA;
              float tLen = length(tang);
              vec3 tUnit = tLen > 1e-6 ? (tang / tLen) : vec3(0.0, 1.0, 0.0);
              float effAng = ang;
              if (stretch > 1.04 && tLen > 0.0001) {
                float along = dot(tUnit, uImpAxis[i].xyz);
                float perp = sqrt(max(0.0, 1.0 - along * along));
                effAng = ang * sqrt((along * along) / (stretch * stretch) + perp * perp * (stretch * 0.72));
              }
              float rRatio = effAng / max(1e-7, curRadS);
              vec3 rRef = abs(impDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
              vec3 rX = normalize(cross(rRef, impDir));
              vec3 rY = cross(impDir, rX);
              float rayAng = tLen > 1e-6 ? atan(dot(tang, rY), dot(tang, rX)) : 0.0;

              if (cDepth > 1e-7) {
                float excMask = smoothstep(0.03, 0.42, uES);
                if (rRatio < 1.05) {
                  float bm = smoothstep(1.04, 0.86, rRatio) * excMask;
                  bowlMask = max(bowlMask, bm);
                  float bDepth = clamp((1.0 - rRatio * rRatio) * clamp(cDepth / max(curRadS * 0.35, 1e-7), 0.35, 1.5), 0.0, 1.0);
                  bowlDepthNorm = max(bowlDepthNorm, bDepth * bm);
                }
                if (rRatio < 2.85) {
                  float rayMod = 0.5 + 0.5 * cos(rayAng * 9.0 + sin(rayAng * 4.0 + impDir.x * 19.0) * 1.3);
                  float ej = (1.0 - smoothstep(0.92, 2.25 + 0.45 * rayMod, rRatio)) * excMask;
                  ejectaMask = max(ejectaMask, ej);
                  outerSinge = max(outerSinge, (1.0 - smoothstep(1.25, 2.85, rRatio)) * excMask);
                }
                if (rRatio < 1.65) {
                  float f = max(0.0, 1.0 - rRatio / 1.65);
                  scorch = max(scorch, smoothstep(0.0, 0.72, f));
                  impactHeat = max(impactHeat, f * f * heatLvl * (0.03 + 0.97 * cooling));
                }
                // Land Rupture: razor-jagged branching radial fault fissures (0.78..2.45 R) + scalloped concentric terrace slumps (skip on Earth ocean!)
                if (!likelyOcean && rRatio > 0.52 && rRatio < 2.55 && tLen > 1e-6) {
                  float nFreq = clamp(18.0 / max(cRad, 0.00001), 24.0, 24000.0);
                  float fWarp = (noise3(dir * nFreq + impDir * 7.3) - 0.5) * 1.45;
                  float fWarp2 = (noise3(dir * (nFreq * 2.6) - impDir * 4.1) - 0.5) * 0.85;
                  float fWarp3 = (noise3(dir * (nFreq * 6.4) + impDir * 11.7) - 0.5) * 0.42;
                  float nRays = 7.0 + floor(fract(abs(impDir.x * 17.3 + impDir.z * 31.7)) * 5.0);
                  float phaseR = (rayAng + fWarp * 0.24 + fWarp2 * 0.15 + fWarp3 * 0.08) * (nRays * 0.5) + impDir.y * 9.0;
                  float radWave = abs(sin(phaseR));
                  float crackW = mix(0.068, 0.020, smoothstep(0.78, 2.45, rRatio)) * (0.72 + 0.55 * abs(fWarp3 * 2.0));
                  float radCrack = (1.0 - smoothstep(0.0, crackW, radWave))
                                 * smoothstep(0.68, 0.92, rRatio) * (1.0 - smoothstep(1.95, 2.48, rRatio));
                  float slump = 0.0;
                  if (cRad > 0.00025) {
                    float rS = rRatio + fWarp * 0.055;
                    float s1 = 1.0 - smoothstep(0.0, 0.042, abs(rS - 0.72));
                    float s2 = 1.0 - smoothstep(0.0, 0.048, abs(rS - 0.95));
                    float s3 = 1.0 - smoothstep(0.0, 0.052, abs(rS - 1.22));
                    slump = max(s1 * 0.85, max(s2, s3 * 0.78)) * smoothstep(0.00025, 0.0009, cRad);
                  }
                  float rup = clamp(max(radCrack, slump * 0.88) * smoothstep(0.06, 0.52, uES), 0.0, 1.0);
                  if (rup > 0.005) {
                    ruptureMask = max(ruptureMask, rup);
                    ruptureHeat = max(ruptureHeat, rup * heatLvl * cooling);
                    vec3 tangOrtho = normalize(cross(impDir, tUnit));
                    float sideSgn = sin(phaseR) >= 0.0 ? 1.0 : -1.0;
                    ruptureNormPush += (tangOrtho * (radCrack * sideSgn * 0.52) - tUnit * (slump * 0.58)) * smoothstep(0.06, 0.52, uES);
                  }
                }
                // Earth Deep Ocean Displacement Cavity, Real-Speed Shallow-Water Bore Refill (~198 m/s), Tsunami Swells & Glacier Moat!
                if (uBodyId == 3 && rRatio < 3.6) {
                  float rCavMax = curRadS * 1.28;
                  float tHold = clamp(0.35 + cRad * 32.0, 0.35, 3.2);
                  float cBore = 3.14e-5 * sqrt(clamp(uOceanHealth, 0.04, 1.0));
                  float refillFrac = clamp(cBore * max(0.0, age - tHold) / max(1e-7, rCavMax), 0.0, 1.0);
                  float dryFloor = smoothstep(0.42, 0.12, uOceanHealth);
                  float activeCavFrac = max(dryFloor, 1.0 - refillFrac);
                  float rCav = rCavMax * activeCavFrac;
                  float excW = smoothstep(0.02, 0.35, uES);
                  float wNFreq = clamp(28.0 / max(cRad, 1e-5), 28.0, 18000.0);
                  float wallWarp = (noise3(dir * wNFreq + vec3(uTime * 0.14)) - 0.5) * 0.10;
                  float rCavNoisy = rCav * (1.0 + wallWarp);
                  float cavEdgeW = max(rCavMax * 0.065, 1.5e-6);
                  float cavHere = (rCav > 1e-7)
                    ? (1.0 - smoothstep(max(0.0, rCavNoisy - cavEdgeW), rCavNoisy + cavEdgeW, effAng)) * excW * smoothstep(0.0, 0.06, activeCavFrac)
                    : 0.0;
                  oceanCavity = max(oceanCavity, cavHere);
                  float boreW = max(rCavMax * 0.13, 2.5e-6);
                  float boreRim = exp(-pow((effAng - rCavNoisy * 1.03) / boreW, 2.0)) * excW * smoothstep(0.0, 0.04, activeCavFrac) * (0.55 + 0.45 * smoothstep(0.0, 0.12, refillFrac));
                  float tClose = tHold + rCavMax / max(1e-7, cBore);
                  float closeAge = max(0.0, age - tClose);
                  float closeDecay = clamp(0.45 / sqrt(max(0.0005, cRad) * 20.0), 0.02, 0.65);
                  float closeSplash = smoothstep(0.88, 1.0, refillFrac) * (1.0 - dryFloor) * (1.0 - smoothstep(0.0, rCavMax * 0.55, effAng)) * exp(-closeAge * closeDecay);
                  float cald = (1.0 - smoothstep(0.65, 1.38, rRatio)) * smoothstep(0.15, 0.95, refillFrac) * (1.0 - dryFloor) * exp(-closeAge * 0.025);
                  float rWave = sin((rRatio - (1.0 + age * 0.45)) * 16.0) * smoothstep(0.85, 1.25, rRatio) * (1.0 - smoothstep(1.1, 3.4, rRatio)) * exp(-age * 0.38) * (1.0 - cavHere);
                  oceanCaldera = max(oceanCaldera, cald);
                  oceanFoam = max(oceanFoam, clamp(boreRim + closeSplash * 0.85 + max(0.0, rWave) * 0.38, 0.0, 1.0));
                  oceanRipple += rWave;
                  if (rRatio > 0.88 && rRatio < 1.40) {
                    float gM = smoothstep(0.88, 1.00, rRatio) * (1.0 - smoothstep(1.12, 1.38, rRatio)) * excMask;
                    glacierMoat = max(glacierMoat, gM);
                  }
                }
                if (isAirless && curRadS > 0.00001 && ang > curRadS * 0.85 && ang < curRadS * 3.6 && tLen > 0.000001) {
                  float rayFreq = cos(rayAng * 11.0 + sin(rayAng * 5.0 + impDir.x * 23.0) * 1.4);
                  float rayStreak = pow(max(0.0, 0.5 + 0.5 * rayFreq), 5.0);
                  float radEnv = smoothstep(curRadS * 0.85, curRadS * 1.25, ang) * (1.0 - smoothstep(curRadS * 1.5, curRadS * 3.6, ang));
                  ejectaRays = max(ejectaRays, rayStreak * radEnv * smoothstep(0.05, 0.55, uES) * 0.65);
                }
              } else if (ang < curRadS * 2.55) {
                // Airburst radial-lobed flash-scorch & dead-timber footprint (ZERO rock bowl, ZERO lava!)
                float abLobe = 0.76 + 0.24 * cos(rayAng * 7.0 + sin(rayAng * 3.0 + impDir.z * 13.0) * 1.4);
                float abR = ang / max(1e-7, curRadS * 2.5 * abLobe);
                float abM = (1.0 - smoothstep(0.12, 1.0, abR)) * smoothstep(0.03, 0.35, uES);
                airburstFootprint = max(airburstFootprint, abM);
                airburstHeat = max(airburstHeat, abM * abM * heatLvl * exp(-age * 0.42));
              }
            }
          }
          float maxAgeSF = clamp(4.8 + cRad * 16.0, 4.8, 11.5);
          if (uShowShock > 0.5 && shockR > 0.005 && age < maxAgeSF) {
            float antipodeAmpS = 1.0 + 0.35 * smoothstep(2.65, 3.10, shockR) * smoothstep(2.75, 3.14, ang);
            float dW = ang - shockR;
            float bandW = max(0.016, 0.018 + shockR * 0.008);
            if (abs(dW) < bandW * 2.8) {
              float q = dW / bandW;
              float env = exp(-0.5 * q * q) * exp(-age * 0.62) * smoothstep(0.0, 0.06, age) * smoothstep(maxAgeSF, maxAgeSF * 0.68, age) / (1.0 + shockR * 1.15) * min(1.05, 0.35 + heatLvl * 0.34) * antipodeAmpS;
              vec3 wTang = dir - impDir * cosA;
              float wLen = length(wTang);
              vec3 wDir = wLen > 0.0001 ? wTang / wLen : vec3(0.0, 1.0, 0.0);
              // Zero lateral UV sliding on solid terrain (keeps rivers, coastlines & forests 100% world-locked!)
              if (!isSolid) shockDisp += wDir * (env * 0.0036);
              shockNormPush += wDir * (cos(clamp(q, -2.2, 2.2) * 1.4) * env * 0.10);
              shockGlow = max(shockGlow, env * 0.38);
            }
          }
        }
      }

      vec3 sDir = normalize(dir + shockDisp);
      vec3 dDelta = vDirDelta + shockDisp;
      // Analytical screen-space derivatives computed ONCE in uniform control flow for textureGrad() (ZERO mip pops!)
      vec3 dDdx = dFdx(dDelta);
      vec3 dDdy = dFdy(dDelta);
      vec3 blendW = pow(abs(sDir), vec3(6.0));
      blendW /= max(0.0001, blendW.x + blendW.y + blendW.z);

      // Continuous Log-2 Growing Detail Octave (48-bit Dekker precision, capped cleanly at 15.5 -> ~4.7 cm micro-texels at 4.5 ft!)
      float lodF    = clamp(-log2(max(0.0000004, camDist * 2.4)), 0.0, 15.5);
      float lod0    = floor(lodF);
      float lodFrac = fract(lodF);
      float microBlend = 1.0 - smoothstep(0.0006, 0.10, camDist);

      // Smoothly blend VS-hoisted macro continent & ridge across [0.045..0.075] -> ZERO hard biome seam at ~380 km!
      float macroBlend = smoothstep(0.045, 0.075, camDist);
      float baseH = 0.5;
      float nMacro = 0.5;
      if (uBodyId >= 1 && uBodyId <= 5) {
        baseH  = macroBlend < 0.001 ? vBaseH  : (macroBlend > 0.999 ? fbm4(sDir * 2.15 + vec3(1.3, -0.7, 2.1)) : mix(vBaseH,  fbm4(sDir * 2.15 + vec3(1.3, -0.7, 2.1)), macroBlend));
        nMacro = macroBlend < 0.001 ? vMacroN : (macroBlend > 0.999 ? fbm3(sDir * 9.5  + vec3(-1.4, 2.1, 0.7)) : mix(vMacroN, fbm3(sDir * 9.5  + vec3(-1.4, 2.1, 0.7)), macroBlend));
      } else {
        nMacro = fbm3(sDir * 9.5 + vec3(-1.4, 2.1, 0.7));
      }
      float rRaw = nMacro * 2.0 - 1.0;
      float mRidge = 1.0 - sqrt(rRaw * rRaw + 0.018);

      // Cheap shader-native directional ground motion blur (>= 200 mph, strictly nearby ground < 6 km!)
      float proxBlur = uVelBlur.w * clamp(0.00018 / max(1e-6, camDist), 0.0, 1.0) * (1.0 - smoothstep(0.00024, 0.00095, camDist));
      vec3 blurOff = uVelBlur.xyz * (proxBlur * camDist * 0.22);

      // Match EARTH_FS coastline 1:1; continuous oceanCavity + dryFloor handles partial/full ocean evaporation smoothly!
      bool isOcean  = (uBodyId == 3) && (baseH <= seaLevel);
      bool inCrater = isSolid && !isOcean && (bowlMask > 0.05 || vCraterD > 0.008);
      float inlandMask = smoothstep(seaLevel, seaLevel + 0.014, baseH);
      float pixH = baseH + inlandMask * (mRidge - 0.72) * 0.028;
      float pixElev = max(0.0, pixH - seaLevel);

      vec3 upRef = abs(sDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 T1 = normalize(cross(upRef, sDir));
      vec3 T2 = cross(sDir, T1);

      vec3 surfN;
      float specStr = 0.0;
      float specPow = 48.0;
      vec3 col;
      float tempK = 288.0;
      vec3 emissiveAdd = vec3(0.0);
      vec3 envReflCol = vec3(0.0);
      float envReflW = 0.0;

      if (isOcean) {
        // Seamless World-Space Ocean Swells (real ~1.5-4 m/s deep-water dispersion, ZERO 45 deg diagonal seam, post-lit Fresnel sky reflection!)
        const vec3 WFLOW1 = normalize(vec3( 0.78,  0.34,  0.52));
        const vec3 WFLOW2 = normalize(vec3(-0.52,  0.46,  0.72));
        float wS0 = 16.0 * exp2(lod0);
        float wS1 = wS0 * 2.0;
        float spd0 = clamp(0.08 * exp2((lod0 - 14.0) * 0.5), 0.008, 0.24);
        float spd1 = clamp(0.08 * exp2((lod0 + 1.0 - 14.0) * 0.5), 0.008, 0.24);
        vec3 nW0, nW1;
        float gMulW = 1.0 + proxBlur * 2.2;
        vec4 w0 = sampleWaterTri(uTexWater, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, sDir, wS0, WFLOW1, spd0, vec2(0.0), gMulW, nW0);
        vec4 w1 = sampleWaterTri(uTexWater, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, sDir, wS1, WFLOW2, spd1, vec2(0.37, 0.61), gMulW, nW1);
        vec4 wComb = mix(w0, w1, smoothstep(0.0, 1.0, lodFrac));
        vec3 wNormT = mix(nW0, nW1, smoothstep(0.0, 1.0, lodFrac)) * (0.34 + 0.28 * microBlend) * (1.0 - proxBlur * 0.62) * (1.0 - oceanCavity * 0.72);
        float ripKick = clamp(oceanRipple, -1.5, 1.5) * 0.20;
        surfN = normalize(dir + wNormT + (T1 - T2 * 0.6) * ripKick - shockNormPush);

        float depth = seaLevel - baseH;
        vec3 deepCol = vec3(0.022, 0.13, 0.34);
        vec3 midCol  = vec3(0.042, 0.27, 0.55);
        vec3 shoal   = vec3(0.078, 0.53, 0.68);
        col = mix(deepCol, midCol, 1.0 - smoothstep(0.018, 0.105, depth));
        col = mix(col, shoal, 1.0 - smoothstep(0.0, 0.022, depth));
        // Physical Fresnel sky reflection stored for post-lighting composition (never crushed dark by Lambertian diff!)
        float fresO = pow(1.0 - max(0.0, dot(surfN, V)), 4.0);
        float ndlO = dot(dir, L);
        float dayO = smoothstep(-0.16, 0.22, ndlO);
        float termO = exp(-pow((ndlO - 0.02) / 0.14, 2.0));
        envReflCol = mix(vec3(0.018, 0.036, 0.082), mix(uAtmoDay * 0.88, vec3(1.08, 0.56, 0.26), termO * 0.72), dayO);
        envReflW = clamp(fresO * 0.68 * uAtmoHealth * (1.0 - oceanCavity), 0.0, 0.70);
        col += vec3(0.035, 0.075, 0.105) * max(0.0, wComb.b - 0.52) * (0.5 + 0.5 * microBlend) * (1.0 - oceanCavity);

        // Exposed wet abyssal basalt seabed inside parted ocean displacement cavity!
        if (oceanCavity > 0.01) {
          vec3 seabedCol = vec3(0.055, 0.062, 0.070) * (0.68 + wComb.b * 0.65);
          col = mix(col, seabedCol, oceanCavity);
        }

        float surfWave = 0.55 + 0.45 * sin(depth * 1900.0 - uTime * 1.4 + wComb.b * 5.0);
        float lacyFoam = (1.0 - smoothstep(0.0, 0.0052, depth)) * surfWave * (0.45 + 0.80 * wComb.a) * (1.0 - oceanCavity);
        // Steaming turquoise thermal caldera + churning whitewater inward bore wall!
        if (oceanCaldera > 0.01 || oceanFoam > 0.01) {
          vec3 calderaCol = mix(vec3(0.05, 0.48, 0.60), vec3(0.24, 0.78, 0.84), 0.45 + 0.55 * wComb.b);
          col = mix(col, calderaCol, clamp(oceanCaldera * 0.84 * (1.0 - oceanCavity), 0.0, 0.84));
          lacyFoam = max(lacyFoam, oceanFoam * (0.55 + 0.45 * wComb.a));
        }
        col = mix(col, vec3(0.92, 0.96, 1.0), clamp(lacyFoam * (0.58 + 0.42 * microBlend), 0.0, 0.94));
        specStr = mix(0.86, 0.22, oceanCavity) * (1.0 - clamp(lacyFoam, 0.0, 1.0) * 0.82);
        specPow = mix(78.0, 26.0, oceanCavity);
        tempK = 286.0 + oceanCaldera * 115.0 + oceanCavity * 160.0;
      } else if (uBodyId != 3) {
        // Fast Non-Earth Solar System Survey Path: authentic planetary surfaces + ZERO Earth grassPBR/biome overhead!
        float lat = abs(sDir.y);
        specStr = 0.04;

        if (uBodyId == 0) {
          // SUN: Convective boiling photosphere granules + dark magnetic sunspots!
          surfN = dir;
          float gran = fbm4(sDir * 24.0 + vec3(uTime * 0.08, -uTime * 0.06, 0.0));
          float fineCell = fbm3(sDir * 64.0 - vec3(uTime * 0.12));
          float spot = smoothstep(0.75, 0.86, fbm3(sDir * 5.2 + vec3(1.7, -0.8, 2.3)));
          col = mix(vec3(1.55, 0.56, 0.08), vec3(2.32, 1.72, 0.55), clamp(gran * 0.68 + fineCell * 0.44, 0.0, 1.0));
          col = mix(col, vec3(0.24, 0.07, 0.02), spot * 0.84);
          emissiveAdd = col;
          tempK = 5778.0 - spot * 1800.0;
        } else if (uBodyId >= 6 && uBodyId <= 9) {
          // GAS & ICE GIANTS: Silky fluid atmosphere (ZERO rocky uTexDirt bump artifacts!)
          surfN = normalize(dir - shockNormPush);
          float detailG = fbm3(sDir * 14.0 + vec3(-2.1, 1.4, 0.6));
          if (uBodyId == 6 || uBodyId == 7) {
            // JUPITER & SATURN: Sheared turbulent multi-band zonal belts + swirling storm ovals (matches EARTH_FS!)
            float shear = (fbm3(sDir * 5.5 + vec3(uTime * 0.015, 0.0, 0.0)) - 0.5) * 0.24;
            float eddy  = (fbm3(sDir * vec3(16.0, 38.0, 16.0) + vec3(uTime * 0.02, 0.0, 0.0)) - 0.5) * 0.35;
            float yBand = sDir.y * (uBodyId == 6 ? 11.5 : 14.0) + shear * (uBodyId == 6 ? 3.2 : 1.4) + eddy * 0.65;
            float b1 = 0.5 + 0.5 * sin(yBand * 3.14159);
            float b2 = 0.5 + 0.5 * cos(yBand * 6.28318 + detailG * 2.4);
            if (uBodyId == 6) {
              vec3 cream = vec3(0.90, 0.84, 0.74);
              vec3 rust  = vec3(0.72, 0.40, 0.24);
              vec3 ochre = vec3(0.82, 0.64, 0.42);
              col = mix(rust, cream, smoothstep(0.22, 0.78, b1));
              col = mix(col, ochre, b2 * 0.42);
              vec3 grsP = normalize(vec3(0.72, -0.36, 0.59));
              vec3 dv = sDir - grsP;
              float dSpot = length(vec3(dv.x * 0.65, dv.y * 1.45, dv.z * 0.65));
              float spotM = 1.0 - smoothstep(0.06, 0.16, dSpot);
              col = mix(col, vec3(0.86, 0.30, 0.18) * (0.85 + 0.30 * sin(dSpot * 55.0 + eddy * 6.0)), spotM * 0.92);
              // Subtle secondary white anticyclonic storm ovals
              float oval = smoothstep(0.74, 0.84, fbm3(sDir * vec3(12.0, 26.0, 12.0) + vec3(2.4, -1.1, 0.9)));
              col = mix(col, vec3(0.95, 0.90, 0.82), oval * 0.45);
              tempK = 165.0;
            } else {
              vec3 paleGold  = vec3(0.92, 0.86, 0.68);
              vec3 warmTan   = vec3(0.78, 0.68, 0.48);
              vec3 polarTeal = vec3(0.56, 0.62, 0.58);
              col = mix(warmTan, paleGold, smoothstep(0.25, 0.75, b1 * 0.7 + b2 * 0.3));
              col = mix(col, polarTeal, smoothstep(0.78, 0.96, lat) * 0.55);
              tempK = 134.0;
            }
            col = mix(col, vec3(0.09, 0.06, 0.05), clamp(giantScar * 0.88, 0.0, 0.88));
          } else {
            // URANUS & NEPTUNE: Sheared methane bands + stretched bright high-altitude methane cirrus streaks!
            float shearI = (fbm3(sDir * 4.5 + vec3(uTime * 0.02, 0.0, 0.0)) - 0.5) * 0.18;
            float bandI  = 0.5 + 0.5 * sin((sDir.y * 9.5 + shearI * 2.5) * 3.14159);
            float cirrus = smoothstep(0.68, 0.86, fbm3(sDir * vec3(4.5, 22.0, 4.5) + vec3(uTime * 0.03, 0.0, shearI * 2.0)));
            if (uBodyId == 8) {
              col = mix(vec3(0.46, 0.80, 0.86), vec3(0.66, 0.92, 0.95), bandI * 0.58 + detailG * 0.25);
              col = mix(col, vec3(0.84, 0.97, 0.99), cirrus * 0.28);
              tempK = 76.0;
            } else {
              col = mix(vec3(0.11, 0.28, 0.76), vec3(0.26, 0.52, 0.96), bandI * 0.64 + detailG * 0.22);
              col = mix(col, vec3(0.82, 0.91, 1.00), cirrus * 0.56);
              tempK = 72.0;
            }
            vec3 vCol = uBodyId == 8 ? vec3(0.07, 0.20, 0.28) : vec3(0.04, 0.09, 0.28);
            col = mix(col, vCol, clamp(giantScar * 0.85, 0.0, 0.85));
          }
        } else {
          // ROCKY NON-EARTH WORLDS (Mercury, Venus, Moon, Mars, & Outer Moons / Dwarf Planets!)
          vec4 pbrA = sampleGrowingPBRBlur(uTexRock, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, blendW, 16.0, lod0, lodFrac, blurOff, proxBlur);
          vec3 baseNR = normalize(mix(normalize(vSmoothN), geomN, clamp((bowlMask + (vCraterD > 0.008 ? 1.0 : 0.0)) * 0.22, 0.0, 0.22)));
          float grazeR = smoothstep(0.06, 0.42, max(0.0, dot(baseNR, V)));
          vec3 dPdx = dFdx(vRelPos);
          vec3 dPdy = dFdy(vRelPos);
          vec3 tXR = dPdx / max(1e-12, length(dPdx));
          vec3 tYR = dPdy / max(1e-12, length(dPdy));
          float dhx = clamp(dFdx(pbrA.a), -0.10, 0.10);
          float dhy = clamp(dFdy(pbrA.a), -0.10, 0.10);
          vec3 bumpGrad = (tXR * dhx + tYR * dhy) * (0.18 + 0.20 * microBlend) * grazeR * (1.0 - proxBlur * 0.75);
          surfN = normalize(baseNR - bumpGrad - shockNormPush + ruptureNormPush);

          float hCRock = fastFbm2(sDir * 240.0 + vec3(2.3, -1.7, 3.1));
          float valleyAO = 0.78 + 0.22 * smoothstep(0.28, 0.62, hCRock);
          if (uBodyId == 4 || uBodyId == 1) {
            // MOON & MERCURY: Maria/highlands + orbital-matched procedural Voronoi craters (zero descent jump!)
            float maria = smoothstep(0.46, 0.62, baseH);
            vec2 cMacro = craterCellS(sDir * (uBodyId == 4 ? 7.2 : 8.6) + vec3(uBodyId == 4 ? 1.4 : 4.2));
            vec2 cMicro = craterCellS(sDir * 24.0 + vec3(3.1, -1.8, 2.4));
            float bowl = clamp(cMacro.x * 0.65 + cMicro.x * 0.42, 0.0, 1.0);
            float rimB = clamp(cMacro.y * 0.55 + cMicro.y * 0.35, 0.0, 1.0);
            vec3 hiC = uBodyId == 4 ? vec3(0.64, 0.65, 0.68) : vec3(0.54, 0.50, 0.46);
            vec3 maC = uBodyId == 4 ? vec3(0.26, 0.27, 0.30) : vec3(0.32, 0.30, 0.28);
            col = mix(maC, hiC, maria) * (0.66 + pbrA.a * 0.62) * valleyAO;
            col *= (1.0 - bowl * 0.32);
            col = mix(col, hiC * 1.18, rimB * 0.36);
            col = mix(col, hiC * 1.28, ejectaRays * 0.65);
            tempK = uBodyId == 4 ? 220.0 : 440.0;
          } else if (uBodyId == 2) {
            // VENUS: Volcanic sulfur-ochre basalt plains + subtle glowing lava fissure veins in dark lowlands!
            col = mix(vec3(0.40, 0.24, 0.12), vec3(0.78, 0.54, 0.26), smoothstep(0.34, 0.72, baseH)) * (0.72 + pbrA.a * 0.52) * valleyAO;
            float lowMask = smoothstep(0.50, 0.36, baseH);
            float vCrack = pow(1.0 - abs(fbm3(sDir * 68.0 + vec3(2.1, -1.3, 4.4)) * 2.0 - 1.0), 5.0);
            emissiveAdd += blackbody(1350.0 + vCrack * 1100.0) * lowMask * vCrack * 0.58;
            tempK = 737.0 + lowMask * vCrack * 420.0;
          } else if (uBodyId >= 10) {
            // UNIVERSAL MOONS & DWARF PLANETS in Survey (1:1 parity with EARTH_FS!)
            float tMix = smoothstep(0.34, 0.68, baseH);
            if (uMoonFeat.w < -0.2) {
              float hemi = smoothstep(-0.22, 0.26, sDir.x + (hCRock - 0.5) * 0.30);
              tMix = mix(tMix, hemi, clamp(-uMoonFeat.w, 0.0, 1.0));
            }
            col = mix(uMoonColA, uMoonColB, tMix) * (0.68 + pbrA.a * 0.58) * valleyAO;
            if (uMoonFeat.x > 0.05) {
              vec2 cMacro = craterCellS(sDir * 9.5 + vec3(2.1, -1.3, 3.4));
              vec2 cMicro = craterCellS(sDir * 38.0 + vec3(-1.7, 2.8, 0.9));
              float bowl = clamp(cMacro.x * 0.65 + cMicro.x * 0.42, 0.0, 1.0) * uMoonFeat.x;
              float rimB = clamp(cMacro.y * 0.55 + cMicro.y * 0.35, 0.0, 1.0) * uMoonFeat.x;
              col *= (1.0 - bowl * 0.34);
              col = mix(col, mix(uMoonColB, uMoonColC, 0.42) * 1.18, rimB * 0.38);
            }
            if (uMoonFeat.y > 0.05) {
              float l1 = 1.0 - smoothstep(0.0, 0.048, abs(fbm3(sDir * 7.5 + vec3(1.2, -2.4, 0.8)) - 0.50));
              float l2 = 1.0 - smoothstep(0.0, 0.040, abs(fbm3(sDir * 13.5 + vec3(-3.1, 0.7, 2.2)) - 0.50));
              col = mix(col, uMoonColC, clamp(max(l1, l2 * 0.82), 0.0, 1.0) * uMoonFeat.y * 0.74);
            }
            if (uMoonFeat.z > 0.85) {
              float cald = smoothstep(0.70, 0.83, fbm3(sDir * 9.5 + vec3(3.4, -1.2, 2.1)));
              col = mix(col, vec3(0.08, 0.05, 0.04), cald * 0.82);
              float vent = smoothstep(0.79, 0.87, fbm3(sDir * 9.5 + vec3(3.4, -1.2, 2.1)));
              emissiveAdd += blackbody(1550.0 + vent * 1200.0) * vent * 0.95;
              tempK = 130.0 + vent * 950.0;
            } else if (uMoonFeat.z > 0.65) {
              vec3 heartP = normalize(vec3(0.62, 0.06, 0.78));
              float heartM = 1.0 - smoothstep(0.28, 0.44, length(sDir - heartP) + (hCRock - 0.5) * 0.10);
              col = mix(col, uMoonColC, heartM * 0.92);
              tempK = 44.0;
            } else if (uMoonFeat.z > 0.15) {
              float spotM = smoothstep(0.76, 0.85, fbm3(sDir * 12.0 + vec3(1.1, 2.3, -1.7))) * uMoonFeat.z;
              col = mix(col, uMoonColC * 1.15, spotM * 0.85);
              tempK = 145.0;
            } else if (uMoonFeat.w > 0.25 && uMoonFeat.w < 0.35 && baseH < 0.41) {
              col = mix(col, uMoonColC, smoothstep(0.41, 0.34, baseH) * 0.88);
              specStr = 0.55;
              tempK = 94.0;
            } else {
              tempK = uMoonFeat.w > 0.35 ? 85.0 : 180.0;
            }
            col = mix(col, uMoonColB * 1.28, ejectaRays * 0.65);
            if (uMoonFeat.w > 0.35) specStr = max(specStr, 0.16 * uMoonFeat.w);
          } else {
            // MARS: Rusty iron-oxide dust, dark Syrtis basalt basins, Valles-style canyon rifts & polar ice caps (matches EARTH_FS!)
            vec4 dirtM = sampleGrowingPBRBlur(uTexDirt, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, blendW, 16.0, lod0, lodFrac, blurOff, proxBlur);
            float darkBasinM = smoothstep(0.56, 0.76, fbm3(sDir * 3.2 + vec3(-1.8, 0.9, 2.5)));
            float riftBandM  = (1.0 - smoothstep(0.0, 0.065, abs(fbm3(sDir * 4.8 + vec3(2.1, -0.4, 1.3)) - 0.50))) * (1.0 - smoothstep(0.18, 0.44, lat));
            vec3 rust = mix(vec3(0.34, 0.16, 0.11), vec3(0.74, 0.32, 0.16), smoothstep(0.32, 0.64, baseH));
            vec3 dust = mix(rust, vec3(0.86, 0.52, 0.30), smoothstep(0.35, 0.75, dirtM.a) * 0.55);
            dust = mix(dust, vec3(0.24, 0.12, 0.09), clamp(darkBasinM * 0.56 + riftBandM * 0.60, 0.0, 0.76));
            col = dust * (0.72 + pbrA.a * 0.50) * valleyAO;
            float mCap = smoothstep(0.87, 0.93, lat);
            col = mix(col, vec3(0.92, 0.93, 0.96), mCap);
            tempK = 210.0 - mCap * 55.0;
          }
          // Normalized scale-independent rocky crater breccia/strata bowl & ejecta scree (1 m to 1,000 km!)
          if (ejectaMask > 0.01) {
            vec3 ejCol = pbrA.rgb * (uBodyId == 5 ? vec3(0.46, 0.24, 0.16) : vec3(0.36, 0.34, 0.33));
            col = mix(col, ejCol, clamp(ejectaMask * 0.68, 0.0, 0.68));
          }
          float effBowlR = clamp(max(bowlMask, vCraterD > 0.008 ? 1.0 : 0.0), 0.0, 1.0);
          if (effBowlR > 0.01) {
            float dn = clamp(max(vCraterD / 0.34, bowlDepthNorm * 0.55), 0.0, 1.0);
            float wallStrata = 0.5 + 0.5 * sin((vCraterD * 190.0 + bowlDepthNorm * 14.0) + pbrA.a * 5.0);
            vec3 crustWall  = pbrA.rgb * mix(vec3(0.36, 0.33, 0.31), vec3(0.68, 0.58, 0.50), wallStrata);
            vec3 mantleWall = mix(vec3(0.48, 0.14, 0.05), vec3(0.86, 0.30, 0.08), wallStrata) * (0.65 + pbrA.a * 0.65);
            vec3 bCol = mix(crustWall, mantleWall, smoothstep(0.18, 0.78, dn));
            if (vCraterD > 0.38) bCol = mix(bCol, vec3(1.18, 0.48, 0.09), clamp((vCraterD - 0.38) / 0.25, 0.0, 1.0));
            col = mix(col, bCol, effBowlR);
            tempK = mix(tempK, 480.0 + dn * 2400.0, effBowlR);
          }
        }
      } else {
        // Earth Land / Crater / City / Forest / Rocky Wastes: Biome-gated Dekker PBR (~2.5x fewer texture fetches!) + Mikkelsen bump!
        float lat = abs(sDir.y);
        float effBowlE = clamp(max(bowlMask, vCraterD > 0.008 ? 1.0 : 0.0), 0.0, 1.0);
        float blastWipe = clamp(effBowlE + ejectaMask * 1.25, 0.0, 1.0);

        // 100% WORLD-LOCKED ANALYTICAL BIOME SLOPE & ELEVATION computed BEFORE texture fetches so unused materials are skipped!
        float bEps = 0.0005;
        vec3 pHill = sDir * 240.0 + vec3(2.3, -1.7, 3.1);
        float hC2 = fastFbm2(pHill);
        float hC  = hC2 + 0.114264 * fastNoise3(pHill * 4.4944);
        float hX  = fastFbm2(pHill + T1 * (bEps * 240.0));
        float hZ  = fastFbm2(pHill + T2 * (bEps * 240.0));
        float hillGrad = length(vec2(hX - hC2, hZ - hC2)) / bEps;
        float biomeSlope = clamp((hillGrad / 360.0) * (0.42 + mRidge * mRidge * 1.15) + smoothstep(0.68, 0.96, mRidge) * 0.08, 0.0, 0.55);

        float rv = 1.0, riverWater = 0.0, riverBank = 0.0, riparianLush = 0.0;
        if (uInnerAtmo > 0.02 && uOceanHealth > 0.25 && lat < 0.82 && blastWipe < 0.65) {
          float wX = noise3(sDir * 95.0 + vec3(1.1, 2.7, -1.4)) - 0.5;
          float wZ = noise3(sDir * 95.0 + vec3(-2.4, 1.3, 3.8)) - 0.5;
          float rN = fbm3(sDir * 145.0 + vec3(wX * 1.65, wZ * 1.65, -wX * 1.35));
          rv = abs(rN - 0.50);
          float rAllow = inlandMask * (1.0 - smoothstep(0.68, 0.82, lat)) * uInnerAtmo * (1.0 - clamp(scorch + blastWipe * 1.4, 0.0, 1.0));
          riverWater = (1.0 - smoothstep(0.007, 0.0115, rv)) * rAllow;
          riverBank  = smoothstep(0.007, 0.0115, rv) * (1.0 - smoothstep(0.013, 0.024, rv)) * rAllow;
          riparianLush = (1.0 - smoothstep(0.013, 0.068, rv)) * rAllow;
        }

        float elevN = clamp(pixElev / 0.20 + clamp((hC - 0.34) * 0.45, 0.0, 0.35), 0.0, 1.0);
        float biomePatch = fastNoise3(sDir * 180.0 + vec3(4.1, -2.2, 1.7));
        float arid = (1.0 - smoothstep(0.08, 0.46, lat)) * smoothstep(0.38, 0.66, nMacro);
        float rockyWaste = smoothstep(0.46, 0.72, nMacro) * smoothstep(0.10, 0.42, elevN);
        float dirtMask = clamp(arid * 0.82 + rockyWaste * 0.58 + smoothstep(0.32, 0.62, elevN) * 0.36 + smoothstep(0.06, 0.18, biomeSlope) * 0.48, 0.0, 1.0);
        float stoneMask = clamp(smoothstep(0.055, 0.18, biomeSlope) + smoothstep(0.44, 0.70, elevN) + rockyWaste * 0.30, 0.0, 1.0);
        float sandMask = 1.0 - smoothstep(0.008, 0.048, elevN);

        // Biome-gated PBR fetches (only sample textures that actually contribute to this pixel!)
        bool needRock  = (stoneMask > 0.03 || rockyWaste > 0.03 || effBowlE > 0.01 || ejectaMask > 0.01 || riverBank > 0.01 || pixElev > 0.03);
        bool needDirt  = (dirtMask > 0.03 || sandMask > 0.03 || ejectaMask > 0.01 || airburstFootprint > 0.01 || riverBank > 0.01 || lat > 0.72 || elevN > 0.64);
        bool needGrass = ((1.0 - stoneMask) * (1.0 - dirtMask) * (1.0 - sandMask) > 0.03 || outerSinge > 0.01 || pixElev < 0.10);

        vec4 rockPBR  = needRock  ? sampleGrowingPBRBlur(uTexRock,  uCenterHi, uCenterLo, dDelta, dDdx, dDdy, blendW, 16.0, lod0, lodFrac, blurOff, proxBlur) : vec4(0.45, 0.44, 0.42, 0.5);
        vec4 dirtPBR  = needDirt  ? sampleGrowingPBRBlur(uTexDirt,  uCenterHi, uCenterLo, dDelta, dDdx, dDdy, blendW, 16.0, lod0, lodFrac, blurOff, proxBlur) : vec4(0.50, 0.40, 0.28, 0.5);
        vec4 grassPBR = needGrass ? sampleGrowingPBRBlur(uTexGrass, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, blendW, 16.0, lod0, lodFrac, blurOff, proxBlur) : vec4(0.28, 0.48, 0.22, 0.5);

        // Smooth analytical per-vertex normal + grazing-damped orthonormal micro-bump (ZERO flat triangles & ZERO grazing TV static!)
        float hBump = mix(mix(grassPBR.a, dirtPBR.a, clamp(dirtMask + sandMask, 0.0, 1.0)), rockPBR.a, stoneMask);
        vec3 baseN = normalize(mix(normalize(vSmoothN), geomN, clamp(effBowlE * 0.22, 0.0, 0.22)));
        float grazeCalm = smoothstep(0.06, 0.42, max(0.0, dot(baseN, V)));
        vec3 dPdx = dFdx(vRelPos);
        vec3 dPdy = dFdy(vRelPos);
        vec3 tX = dPdx / max(1e-12, length(dPdx));
        vec3 tY = dPdy / max(1e-12, length(dPdy));
        float dhx = clamp(dFdx(hBump), -0.10, 0.10);
        float dhy = clamp(dFdy(hBump), -0.10, 0.10);
        vec3 bumpGrad = (tX * dhx + tY * dhy) * (0.18 + 0.22 * microBlend) * grazeCalm * (1.0 - proxBlur * 0.75);
        surfN = normalize(baseN - bumpGrad - shockNormPush + ruptureNormPush);

        // Calm, mean-preserving detail AO (natural cohesive ground at 0..5,000 ft without harsh contrast stacking!)
        float canopyGrow = 1.0 - smoothstep(0.0005, 0.008, camDist);
        float canopyAO = mix(1.0, 0.90 + 0.20 * smoothstep(0.20, 0.80, grassPBR.a), canopyGrow);
        vec3 deepPine   = grassPBR.rgb * vec3(0.46, 0.74, 0.38);
        vec3 lushMoss   = grassPBR.rgb * vec3(0.60, 0.86, 0.42);
        vec3 goldMeadow = grassPBR.rgb * vec3(0.82, 0.72, 0.40);
        vec3 greenCol = mix(deepPine, lushMoss, smoothstep(0.26, 0.72, biomePatch));
        greenCol = mix(greenCol, goldMeadow, smoothstep(0.62, 0.90, biomePatch) * 0.52 + smoothstep(0.22, 0.56, elevN) * 0.36);
        greenCol = mix(greenCol, deepPine * vec3(0.72, 1.08, 0.78), riparianLush * 0.72);
        greenCol *= canopyAO;

        // Calm wind-warped desert sand dunes + layered canyon strata (ZERO per-texel sin() zebra ringing!)
        float screeGrow = 1.0 - smoothstep(0.0002, 0.006, camDist);
        float boulderField = smoothstep(0.56, 0.80, rockPBR.a) * screeGrow;
        float duneWarp = arid > 0.05 ? fastFbm3(sDir * 95.0 + vec3(1.9, -2.3, 0.8)) : 0.5;
        float duneWave = 0.5 + 0.5 * sin(dot(sDir, vec3(280.0, 110.0, -220.0)) + duneWarp * 3.0 + biomePatch * 2.0);
        vec3 sandCol  = dirtPBR.rgb * mix(vec3(0.94, 0.84, 0.64), vec3(1.10, 0.98, 0.74), duneWave * 0.50 + 0.50);
        vec3 dirtCol  = mix(dirtPBR.rgb * vec3(0.76, 0.56, 0.38), rockPBR.rgb * vec3(0.70, 0.54, 0.42), rockyWaste * 0.65 + boulderField * 0.25);
        float strata  = 0.86 + 0.14 * sin(pixElev * 160.0 + hC * 6.0);
        vec3 cliffTint = mix(vec3(0.58, 0.55, 0.52), vec3(0.82, 0.60, 0.44), arid * 0.72);
        vec3 stoneCol = rockPBR.rgb * cliffTint * strata * (0.90 + 0.18 * boulderField);
        vec3 iceCol   = mix(vec3(0.88, 0.91, 0.94), vec3(0.98, 0.99, 1.00), 0.46 + dirtPBR.a * 0.54);

        // World-locked valley cavity AO (eliminates altitude-driven brightness shift!)
        float valleyAO = 0.74 + 0.26 * smoothstep(0.28, 0.62, hC);

        col = mix(sandCol, greenCol, smoothstep(0.008, 0.048, elevN));
        col = mix(col, dirtCol, dirtMask);
        // Steep hillsides, mountain ridges & river canyon walls expose world-locked layered rock cliffs!
        col = mix(col, stoneCol, stoneMask);

        // Growing Texture 3: Fixed Non-Degenerate 48-Bit City Street Grid + Obliterated Concrete Rubble (gated to eligible urban zones -> skips fbm3 on ~70% of land!)
        float cityCluster = 0.0;
        if (elevN > 0.012 && elevN < 0.34 && lat < 0.72 && uBreakage < 0.45 && biomeSlope < 0.24) {
          cityCluster = smoothstep(0.58, 0.74, fbm3(sDir * 26.0 + vec3(3.1)));
        }
        float origCityMask = cityCluster * smoothstep(0.012, 0.045, elevN) * (1.0 - smoothstep(0.18, 0.34, elevN)) * (1.0 - smoothstep(0.55, 0.72, lat)) * (1.0 - smoothstep(0.10, 0.24, biomeSlope)) * (1.0 - smoothstep(0.05, 0.45, uBreakage)) * (1.0 - clamp(riverWater + riverBank, 0.0, 1.0));
        float cityWipe = smoothstep(0.14, 0.52, clamp(effBowlE + ejectaMask * 1.25 + scorch * 0.65, 0.0, 1.0));
        float cityMask = origCityMask * (1.0 - cityWipe) * (1.0 - airburstFootprint * 0.75);
        if (cityMask > 0.02) {
          float cityGrow = 1.0 - smoothstep(0.0008, 0.018, camDist);
          vec3 cP = fract(uCenterHi * 4096.0) + fract(uCenterLo * 4096.0) + dDelta * 4096.0;
          vec2 cUV = blendW.y > max(blendW.x, blendW.z) ? cP.zx : (blendW.x > blendW.z ? cP.yz : cP.xy);
          vec2 gCell = fract(cUV);
          vec2 fwC = max(vec2(0.012), fwidth(cUV) * 1.15);
          float road = clamp(smoothstep(0.84 - fwC.x, 0.84 + fwC.x, gCell.x) + smoothstep(0.84 - fwC.y, 0.84 + fwC.y, gCell.y), 0.0, 1.0);
          float blkId = hash3(vec3(floor(cUV), 1.7));
          vec3 asphalt = vec3(0.13, 0.14, 0.16);
          vec3 roofCol = mix(vec3(0.32, 0.34, 0.38), vec3(0.58, 0.56, 0.52), blkId);
          vec3 urban = mix(roofCol, asphalt, clamp(road, 0.0, 1.0));
          col = mix(col, mix(vec3(0.40, 0.39, 0.37), urban, cityGrow), cityMask * 0.88);
          float ndlCity = dot(dir, L);
          float nightM = 1.0 - smoothstep(-0.14, 0.08, ndlCity);
          float winLit = smoothstep(0.35, 0.82, blkId) * (1.0 - clamp(road, 0.0, 1.0) * 0.4);
          emissiveAdd += vec3(1.15, 0.82, 0.38) * cityMask * winLit * nightM * (0.65 + 0.55 * cityGrow);
        }

        // Sandy/pebbly gravel riverbanks + reflective animated blue-teal flowing rivers!
        if (riverBank > 0.01) {
          vec3 bankCol = mix(dirtPBR.rgb * vec3(0.86, 0.78, 0.62), rockPBR.rgb * vec3(0.66, 0.64, 0.60), rockPBR.a);
          col = mix(col, bankCol, riverBank * 0.85);
        }
        float iceMask = clamp(smoothstep(0.68, 0.88, elevN) + smoothstep(0.76, 0.89, lat + (nMacro - 0.5) * 0.10), 0.0, 1.0);
        iceMask *= (1.0 - smoothstep(0.24, 0.46, biomeSlope)) * clamp(uOceanHealth * 1.4, 0.0, 1.0) * (1.0 - riverWater);
        col = mix(col, iceCol, iceMask);
        col *= valleyAO;

        if (riverWater > 0.01) {
          float rwLod = min(lod0, 14.0);
          float rwS = 32.0 * exp2(rwLod);
          float rSpd = clamp(0.10 * exp2((rwLod - 14.0) * 0.5), 0.015, 0.22);
          vec3 rNormT;
          sampleWaterTri(uTexWater, uCenterHi, uCenterLo, dDelta, dDdx, dDdy, sDir, rwS, normalize(vec3(0.7, 0.3, 0.6)), rSpd, vec2(0.0), 1.0 + proxBlur * 1.8, rNormT);
          vec3 rivN = normalize(dir + rNormT * 0.36 - shockNormPush);
          surfN = normalize(mix(surfN, rivN, riverWater));
          float fresR = pow(1.0 - max(0.0, dot(rivN, V)), 3.2);
          float termR = exp(-pow((dot(dir, L) - 0.02) / 0.15, 2.0));
          vec3 rivDeep = vec3(0.018, 0.12, 0.19);
          vec3 rivSky  = mix(vec3(0.16, 0.34, 0.50), vec3(0.88, 0.50, 0.24), termR * 0.72);
          vec3 rivCol  = mix(rivDeep, rivSky, clamp(fresR * 0.82 + 0.14, 0.0, 0.90));
          col = mix(col, rivCol, riverWater * 0.96);
        }

        // EARTH LAND BIOME DESTRUCTION: Outer singe -> Ray-streaked grass-stripped ejecta apron -> Concrete city rubble -> Airburst char -> Crater bowl!
        if (outerSinge > 0.01) {
          vec3 singeBrown = vec3(0.32, 0.24, 0.16) * (0.72 + grassPBR.a * 0.48);
          col = mix(col, singeBrown, clamp(outerSinge * 0.74 * (1.0 - iceMask * 0.65), 0.0, 0.74));
        }
        if (ejectaMask > 0.01) {
          vec3 rawSubsoil = mix(dirtPBR.rgb * vec3(0.42, 0.34, 0.27), rockPBR.rgb * vec3(0.38, 0.35, 0.32), 0.44 + rockPBR.a * 0.38);
          // Warm sandstone-ochre desert ejecta & pale fractured alpine granite scree on steep slopes!
          vec3 desertEj = dirtPBR.rgb * vec3(0.86, 0.66, 0.42) * (0.78 + rockPBR.a * 0.38);
          vec3 screeEj  = rockPBR.rgb * vec3(0.66, 0.64, 0.61) * (0.80 + rockPBR.a * 0.40);
          vec3 cityRubble = mix(vec3(0.42, 0.41, 0.39), rockPBR.rgb * 0.68, 0.42 + rockPBR.a * 0.24);
          vec3 iceEjecta  = mix(vec3(0.68, 0.84, 0.94), rawSubsoil, 0.32);
          vec3 ejMat = mix(rawSubsoil, desertEj, smoothstep(0.42, 0.74, arid) * 0.82);
          ejMat = mix(ejMat, screeEj, smoothstep(0.12, 0.28, biomeSlope) * 0.72);
          ejMat = mix(ejMat, cityRubble, clamp(origCityMask * 1.35, 0.0, 1.0));
          ejMat = mix(ejMat, iceEjecta, smoothstep(0.42, 0.72, iceMask));
          col = mix(col, ejMat, clamp(ejectaMask * 0.96, 0.0, 0.96));
        }
        // Dark cyan-navy refreezing meltwater moat ring around polar/glacial craters (0.95..1.35 R)!
        float moatSpec = 0.0;
        if (iceMask > 0.45 && glacierMoat > 0.01) {
          float moatW = glacierMoat * smoothstep(0.45, 0.75, iceMask);
          col = mix(col, vec3(0.035, 0.15, 0.28), clamp(moatW * 0.86, 0.0, 0.86));
          moatSpec = moatW * 0.78;
        }
        if (airburstFootprint > 0.01) {
          vec3 abCharCol = mix(dirtPBR.rgb * vec3(0.32, 0.22, 0.14), vec3(0.09, 0.075, 0.065), airburstFootprint * 0.72);
          vec3 abRubble  = mix(vec3(0.36, 0.35, 0.33), abCharCol, 0.45);
          vec3 abMat = mix(abCharCol, abRubble, clamp(origCityMask * 1.25, 0.0, 1.0));
          col = mix(col, abMat, clamp(airburstFootprint * 0.88 * (1.0 - iceMask * 0.55), 0.0, 0.88));
        }
        float trinititeSpec = 0.0;
        if (effBowlE > 0.01) {
          float dn = clamp(max(vCraterD / 0.34, bowlDepthNorm * 0.52), 0.0, 1.0);
          float wallStrata = 0.5 + 0.5 * sin((vCraterD * 190.0 + bowlDepthNorm * 14.0) + rockPBR.a * 5.0);
          vec3 crustWall  = rockPBR.rgb * mix(vec3(0.34, 0.30, 0.28), vec3(0.66, 0.56, 0.48), wallStrata);
          vec3 mantleWall = mix(vec3(0.48, 0.14, 0.05), vec3(0.86, 0.30, 0.08), wallStrata) * (0.65 + rockPBR.a * 0.65);
          vec3 bCol = mix(crustWall, mantleWall, smoothstep(0.18, 0.78, dn));
          if (vCraterD > 0.38) bCol = mix(bCol, vec3(1.18, 0.48, 0.09), clamp((vCraterD - 0.38) / 0.25, 0.0, 1.0));
          // Desert vitrified olive-emerald trinitite glass floor sheen!
          if (arid > 0.42) {
            float trinM = smoothstep(0.42, 0.74, arid) * (1.0 - smoothstep(0.38, 0.72, dn));
            vec3 trinGlass = vec3(0.32, 0.44, 0.30) * (0.72 + rockPBR.a * 0.52);
            bCol = mix(bCol, trinGlass, trinM * 0.62);
            trinititeSpec = effBowlE * trinM * 0.45;
          }
          // Fractured cyan-blue glacial ice walls when hitting polar/alpine glaciers!
          if (iceMask > 0.45) {
            vec3 glacWall = mix(vec3(0.38, 0.70, 0.92), vec3(0.74, 0.90, 0.98), wallStrata) * (0.76 + rockPBR.a * 0.38);
            bCol = mix(bCol, glacWall, smoothstep(0.45, 0.75, iceMask) * (1.0 - smoothstep(0.28, 0.55, dn)));
          }
          col = mix(col, bCol, effBowlE);
        }

        col = mix(col, vec3(0.13, 0.11, 0.10), smoothstep(0.20, 0.75, uBreakage) * 0.85);
        specStr = max(max(iceMask * 0.22 * (1.0 - ejectaMask * 0.8) + cityMask * 0.12, riverWater * 0.92) * (1.0 - effBowlE * 0.85), max(trinititeSpec, moatSpec));
        specPow = (riverWater > 0.2 || moatSpec > 0.2 || trinititeSpec > 0.15) ? 92.0 : 36.0;
        tempK = mix(290.0 - iceMask * 38.0 + uBreakage * 800.0, 480.0 + clamp(max(vCraterD / 0.34, bowlDepthNorm * 0.52), 0.0, 1.0) * 2400.0, effBowlE);
      }

      // World-locked macro albedo breakup on mid/high distances (eliminates wallpaper tiling from 15-300 km!)
      if (!isSun) {
        float macroDistW = smoothstep(0.0018, 0.018, camDist) * (1.0 - smoothstep(0.08, 0.30, camDist) * 0.45);
        float macroVar = 0.86 + 0.28 * noise3(sDir * 44.0 + vec3(1.7, -2.9, 3.3));
        col *= mix(1.0, macroVar, macroDistW * (isOcean ? 0.42 : 0.78));
      }

      if (isSolid && !isOcean) {
        col = mix(col, vec3(0.07, 0.06, 0.06), scorch * 0.62);
        // Darken fractured crustal rupture fissures & concentric slump chasms!
        col = mix(col, vec3(0.042, 0.038, 0.038), clamp(ruptureMask * 0.88, 0.0, 0.88));
      }

      float ndlRaw = dot(dir, L);
      float diff = max(0.0, dot(surfN, L));
      float day = smoothstep(-0.16, 0.22, ndlRaw);
      float terminator = exp(-pow((ndlRaw - 0.02) / 0.14, 2.0));
      float orbShW = smoothstep(0.04, 0.14, uShipAlt);
      if (orbShW > 0.005 && day > 0.01) {
        // Port EARTH_FS cloud shadow (Earth) & ring shadow (Saturn/Uranus) for seamless orbital handoff!
        if (uBodyId == 3) {
          float rotC = uTime * 0.022;
          float caC = cos(rotC), saC = sin(rotC);
          vec3 shDir = normalize(dir + L * 0.024);
          vec3 rSh = vec3(shDir.x * caC - shDir.z * saC, shDir.y, shDir.x * saC + shDir.z * caC);
          float clSh = smoothstep(0.52, 0.74, fbm3(rSh * 3.6 + vec3(0.0, rSh.y * 1.1, 0.0))) * day * (1.0 - uBreakage);
          diff *= (1.0 - clSh * 0.34 * orbShW);
        } else if (uBodyId == 7 || uBodyId == 8) {
          float rTilt = uBodyId == 7 ? 0.44 : 1.48;
          float rIn   = uBodyId == 7 ? 1.24 : 1.48;
          float rOut  = uBodyId == 7 ? 2.34 : 1.88;
          vec3 rN = vec3(0.0, cos(rTilt), sin(rTilt));
          float denomR = dot(L, rN);
          if (abs(denomR) > 0.001) {
            float tR = -dot(dir, rN) / denomR;
            if (tR > 0.0) {
              float rHit = length(dir + L * tR);
              if (rHit >= rIn && rHit <= rOut) {
                float rr = (rHit - rIn) / (rOut - rIn);
                float rOp = (uBodyId == 8)
                  ? (0.16 + 0.24 * smoothstep(0.35, 0.85, sin(rr * 42.0) * 0.5 + 0.5)) * 0.65
                  : max(smoothstep(0.0, 0.18, rr) * 0.36, max(smoothstep(0.18, 0.24, rr) * (1.0 - smoothstep(0.56, 0.60, rr)) * 0.88, smoothstep(0.66, 0.70, rr) * (1.0 - smoothstep(0.94, 0.98, rr)) * 0.68 * (1.0 - 0.75 * exp(-pow((rr - 0.86) / 0.012, 2.0))))) * (0.78 + 0.22 * sin(rr * 135.0));
                diff *= (1.0 - clamp(rOp * 0.78, 0.0, 0.82) * orbShW);
              }
            }
          }
        }
      }
      vec3 lit;

      if (uThermal > 0.5) {
        // THERMAL (FLIR) MODE + Crisp 2-Octave World-Locked Topographic Elevation Contours (zero sliding!)
        float flirTemp = tempK + (isOcean ? (impactHeat * 4500.0 * oceanCavity) : (impactHeat * 4500.0 + ruptureHeat * 2600.0 + airburstHeat * 1400.0)) + vCrack * 2600.0 + plumeGlow * 2800.0 + solarFlare * 9500.0 + shockGlow * 600.0;
        lit = thermalFLIR(flirTemp);
        if (isSolid) {
          float topoElev = (isOcean ? 0.0 : (max(0.0, (baseH - seaLevel) * 0.0072) + smoothstep(seaLevel, seaLevel + 0.09, baseH) * (mRidge * mRidge) * 0.0024 + vLocalH)) + vCraterR - vCraterD;
          float altOct = clamp(log2(max(0.25, uTrueAltKm + 0.5)), 0.0, 9.0);
          float oct0 = floor(altOct);
          float octF = fract(altOct);
          float freq0 = 65536.0 * exp2(-oct0);
          float freq1 = freq0 * 0.5;
          float p0 = topoElev * freq0;
          float p1 = topoElev * freq1;
          float fw0 = max(0.026, fwidth(p0) * 1.25);
          float fw1 = max(0.026, fwidth(p1) * 1.25);
          float c0 = (1.0 - smoothstep(0.0, fw0, abs(fract(p0) - 0.5))) * 0.28 + (1.0 - smoothstep(0.0, fw0 * 0.45, abs(fract(p0 * 0.25) - 0.5))) * 0.62;
          float c1 = (1.0 - smoothstep(0.0, fw1, abs(fract(p1) - 0.5))) * 0.28 + (1.0 - smoothstep(0.0, fw1 * 0.45, abs(fract(p1 * 0.25) - 0.5))) * 0.62;
          float cBlend = mix(c0, c1, octF);
          float coastL = (uBodyId == 3) ? (1.0 - smoothstep(0.0, max(0.0025, fwidth(baseH) * 1.6), abs(baseH - seaLevel))) : 0.0;
          float cMask = (isOcean ? 0.0 : clamp(cBlend, 0.0, 0.78)) + coastL * 0.68;
          float flirLuma = dot(lit, vec3(0.299, 0.587, 0.114));
          vec3 contourInk = mix(vec3(0.42, 0.96, 1.00), vec3(0.06, 0.08, 0.16), smoothstep(0.52, 0.84, flirLuma));
          lit = mix(lit, contourInk, clamp(cMask * 0.62, 0.0, 0.68));
        }
      } else {
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(surfN, H)), specPow) * specStr * day;
        vec3 sunTint = mix(vec3(1.06, 1.02, 0.98), vec3(1.28, 0.58, 0.24), terminator * 0.65);
        float atmoNow = exp(-max(0.0, uTrueAltKm) / 14.0) * uAtmoHealth;
        // Sky-to-Ground Hemisphere Ambient Fill (gated cleanly by atmoNow -> matches EARTH_FS orbital shadow contrast!)
        float hemiUp = 0.5 + 0.5 * dot(surfN, dir);
        vec3 hemiSky = col * mix(vec3(0.18, 0.26, 0.40), uAtmoDay * 0.52, 0.55);
        vec3 hemiGnd = col * vec3(0.07, 0.06, 0.06);
        vec3 ambient = mix(col * vec3(0.028, 0.045, 0.085), mix(hemiGnd, hemiSky, hemiUp), day * clamp(atmoNow, 0.0, 1.0));
        vec3 shockTint = isSun ? vec3(1.15, 0.92, 0.48) : (isIce ? vec3(0.62, 0.84, 0.96) : vec3(0.84, 0.88, 0.92));
        float shockLightS = isSun ? 1.0 : (0.16 + 0.84 * day);
        lit = ambient + col * diff * sunTint * 1.18 + vec3(0.95, 0.97, 1.0) * spec + shockTint * shockGlow * 0.26 * shockLightS + emissiveAdd;
        if (envReflW > 0.005) {
          lit = mix(lit, envReflCol + vec3(0.95, 0.97, 1.0) * spec, envReflW);
        }

        if (isSolid && (!isOcean || oceanCavity > 0.05) && (impactHeat > 0.04 || (!isOcean && vCraterD > 0.34))) {
          float hEff = max(impactHeat, isOcean ? 0.0 : clamp((vCraterD - 0.34) * 2.8, 0.0, 1.0));
          float crRidge = 1.0 - abs(fbm3(sDir * 45.0) * 2.0 - 1.0);
          float veins = pow(clamp(crRidge, 0.0, 1.0), 2.8);
          vec3 lava = blackbody(950.0 + hEff * 1650.0 + veins * 2300.0);
          lit = mix(lit, mix(vec3(0.06, 0.05, 0.05), lava, clamp(veins * 0.85 + hEff * 0.28, 0.0, 1.0)), clamp(hEff * 0.92 * (isOcean ? oceanCavity : 1.0), 0.0, 0.96));
        }
        // Incandescent molten crustal rupture fissures (cool permanently into dark charcoal scars!)
        if (isSolid && !isOcean && ruptureHeat > 0.03) {
          vec3 rupGlow = blackbody(1450.0 + min(1.5, ruptureHeat) * 2400.0);
          lit += rupGlow * clamp(ruptureHeat * 0.95, 0.0, 1.35);
        }
        // Tectonic plate magma rift seams in Survey mode (charcoal lip + glowing mantle core!)
        if (isSolid && vCrack > 0.05) {
          float cStrS = vCrack * (0.68 + 0.32 * noise3(sDir * 120.0));
          vec3 lavaCoreS = blackbody(1550.0 + cStrS * 2500.0 + uBreakage * 850.0);
          lit = mix(lit, vec3(0.05, 0.04, 0.04), smoothstep(0.05, 0.30, cStrS) * 0.78);
          lit = mix(lit, lavaCoreS, smoothstep(0.26, 0.78, cStrS) * 0.94);
        }
        // High-altitude orbital Rayleigh limb scatter parity with EARTH_FS during space-to-ground descent!
        float limbRayW = smoothstep(0.06, 0.28, uShipAlt) * uAtmoHealth;
        if (!isSun && limbRayW > 0.01) {
          float fresS = pow(1.0 - max(0.0, dot(dir, V)), 3.2);
          lit += mix(uAtmoDay * 0.78, vec3(1.15, 0.45, 0.14), terminator * 0.70) * fresS * (0.14 + 0.86 * day) * 0.58 * limbRayW;
        }
        if ((isGas || isIce) && plumeGlow > 0.04) {
          vec3 pCol = isIce ? mix(vec3(0.52, 0.92, 1.25), vec3(1.55, 1.75, 1.95), clamp(plumeGlow, 0.0, 1.0))
                            : blackbody(1400.0 + plumeGlow * 2600.0);
          lit += pCol * clamp(plumeGlow * 0.85, 0.0, 1.35);
        }
        if (isSun && solarFlare > 0.03) {
          lit += vec3(1.85, 1.95, 2.25) * clamp(solarFlare * 1.15, 0.0, 2.4);
        }
      }

      // Ground-hugging 3D Topographic Strike Target Reticle (visible in BOTH standard AND Thermal FLIR modes!)
      if (uTargetActive > 0.5) {
        float tRad = max(4e-7, uTargetMarker.w);
        vec3 dT = vDirDelta - uTargetDelta; // exact zero-cancellation 3D offset from locked target!
        float tAng = length(dT);
        if (tAng < tRad * 1.42) {
          float normR = tAng / tRad;
          float fwR = max(0.0025, fwidth(normR) * 1.35);
          float outerRing = 1.0 - smoothstep(0.0, fwR * 1.5 + 0.007, abs(normR - 1.0));
          float innerRing = 1.0 - smoothstep(0.0, fwR * 1.4 + 0.005, abs(normR - 0.30));
          float centerDot = 1.0 - smoothstep(0.008, 0.018 + fwR, normR);

          // 4 crisp terrain-draped compass crosshair hairlines (exact tangent projection!)
          vec3 tRef = abs(uTargetMarker.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 tX = normalize(cross(tRef, uTargetMarker.xyz));
          vec3 tZ = cross(uTargetMarker.xyz, tX);
          vec3 relT = dT - uTargetMarker.xyz * dot(dT, uTargetMarker.xyz);
          float lx = dot(relT, tX), lz = dot(relT, tZ);
          float tickBand = smoothstep(0.36, 0.40, normR) * (1.0 - smoothstep(1.24, 1.28, normR));
          float tickX = 1.0 - smoothstep(0.0, tRad * 0.0065 + fwidth(lx) * 1.3, abs(lz));
          float tickZ = 1.0 - smoothstep(0.0, tRad * 0.0065 + fwidth(lz) * 1.3, abs(lx));
          float ticks = max(tickX, tickZ) * tickBand;

          // Crisp Topographic Elevation Contour Lines draped directly over macro slopes, craters & local hills!
          vec3 topoCoord = dT / max(2e-7, tRad * 0.55);
          float localRelief = fbm3(topoCoord * 1.85 + uTargetMarker.xyz * 11.0) * 0.65 + (mRidge - 0.5) * 1.8;
          float macroElev = (max(0.0, (baseH - seaLevel) * 0.0072) + smoothstep(seaLevel, seaLevel + 0.09, baseH) * (mRidge * mRidge) * 0.0024 + vCraterR - vCraterD) * 420.0;
          float topoPhase = (macroElev + localRelief * 1.8) * 3.2;
          float cFw = max(0.032, fwidth(topoPhase) * 1.35);
          float cMinor = 1.0 - smoothstep(0.0, cFw, abs(fract(topoPhase) - 0.5));
          float cMajor = 1.0 - smoothstep(0.0, cFw * 0.48, abs(fract(topoPhase * 0.25) - 0.5));
          float insideMask = 1.0 - smoothstep(0.95, 1.01, normR);
          float contourVis = (cMinor * 0.36 + cMajor * 0.82) * insideMask;

          float pulse = 0.88 + 0.12 * sin(uTime * 5.2);
          float lineAmt = clamp(outerRing + innerRing * 0.85 + ticks * 0.72 + centerDot + contourVis * 0.75, 0.0, 1.0);
          // Subtle dark backing under hairlines so holographic topo contours stay razor-sharp over sunlit grass OR FLIR magma!
          lit = mix(lit, lit * 0.52, clamp(insideMask * 0.16 + lineAmt * 0.50, 0.0, 0.62));
          vec3 ringCol = uThermal > 0.5 ? vec3(0.42, 0.98, 1.0) * pulse : vec3(1.05, 0.78, 0.38) * pulse;
          vec3 topoCol = uThermal > 0.5
            ? vec3(0.46, 0.98, 1.0)
            : mix(vec3(0.32, 0.92, 1.08), vec3(1.05, 0.74, 0.32), clamp(fract(topoPhase * 0.12), 0.0, 1.0));
          if (uThermal > 0.5) {
            lit = mix(lit, topoCol, clamp(contourVis * 0.85, 0.0, 0.88));
            lit = mix(lit, ringCol, clamp(outerRing * 0.98 + innerRing * 0.85 + ticks * 0.75 + centerDot, 0.0, 0.98));
          } else {
            lit += topoCol * contourVis * 0.88;
            lit += ringCol * (outerRing * 1.05 + innerRing * 0.85 + ticks * 0.72 + centerDot * 1.15);
          }
        }
      }

      if (uThermal <= 0.5) {
        // Unified 2-Segment Curved-Planet Slant-Path Atmospheric Perspective (zero skipped distant oceans or mountains at ANY altitude!)
        float surfAltKm = isOcean ? 0.0 : (vElevU * uAtmoParams.y);
        lit = applySurveyAtmo(lit, camDist, surfAltKm, dir, V, L, uAtmoParams, uAtmoHealth, uCloudFog, uAtmoDay, 0.0);
      }

      fragColor = vec4(uThermal > 0.5 ? clamp(lit, 0.0, 1.0) : filmicTonemap(lit, uExposure), patchAlpha);
    }
  `;

  // 7. 100,000-INSTANCE GPU-PROCEDURAL WORLD-LOCKED MULTI-BIOME SUPER-POPULATION (gl_InstanceID, ZERO JS Loops, ZERO VBO Uploads!)
  // Single authoritative grid from 1 ft to 15 km: Pines(0), Broadleaf(1), Saguaro/Scrub(2), Boulders/Crags(3), Ice Seracs(4), Skyline Towers(5)!
  const FOREST_VS = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location = 0) in vec3 aPos; // cross-card local pos: x/z in [-0.5..0.5], y in [0..1]
    layout(location = 1) in vec2 aUV;  // u in [0..1], v in [0..1]

    uniform mat4 uVPRel;
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uAnchorRel;
    uniform float uAnchorCraterNet; // exact crater delta (matches SURVEY_VS 1:1!)
    uniform vec3 uPatchCenter;
    uniform vec3 uFaceOriginP0;    // exact unnormalized cube-sphere center P0 on dominant face
    uniform vec3 uFaceAxisU;       // cube-sphere +u basis axis
    uniform vec3 uFaceAxisV;       // cube-sphere +v basis axis
    uniform vec2 uFaceCenterUV;    // (u0, v0) at uPatchCenter
    uniform float uFaceL0;         // length(P0) computed in 64-bit JS
    uniform ivec2 uSnapIdx;        // bit-exact 32-bit snapped integer cell indices (iu0, iv0) -> ZERO jitter!
    uniform vec2 uSnapFrac;        // exact 64-bit sub-cell offset (iu0*step - u0, iv0*step - v0)
    uniform float uGridStep;       // constant world-locked cell size in cube-sphere UV units (~46m)
    uniform int uGridN;            // 316 desktop (~100k instances) / 180 mobile (~32.4k instances)
    uniform int uFaceId;           // 0..5 cube-sphere face index
    uniform vec3 uCamFwd;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform float uTanHalfFov;
    uniform float uAspect;
    uniform float uMaxDist;
    uniform float uAltFade;
    uniform float uBodyRadiusKm;
    uniform float uOceanHealth;
    uniform float uInnerAtmo;
    uniform float uCloseRelief;
    uniform float uBreakage;
    uniform int uBodyId;
    uniform vec3 uMoonColA;
    uniform vec3 uMoonColB;
    uniform vec4 uMoonFeat;
    uniform vec4 uVelBlur;         // xyz = unit ground-tangent velocity dir, w = blur strength [0..1] (>= 200 mph)
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform vec4 uImpAxis[${MAX_IMPACTS}];
    uniform int uImpCount;
    uniform vec3 uSunDir;
    uniform float uAtmoHealth;
    uniform float uTime;

    out vec2 vUV;
    out vec3 vRelPos;
    out vec3 vUp;
    out float vCloudSh;
    out vec3 vCardNorm;
    out vec3 vCol;
    out float vKind;  // 0=Pine, 1=Broadleaf, 2=Saguaro/Scrub, 3=Boulder/Crag, 4=Ice Serac, 5=Skyline Tower
    out float vSnow;
    out float vAlpha;
    out float vSeed;
    out float vBlur;

    ${NOISE_GLSL}

    void main() {
      // Early body & altitude cull (5 ALU ops)
      if (uBodyId == 0 || (uBodyId >= 6 && uBodyId <= 9) || uAltFade < 0.015) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      int halfN = uGridN >> 1;
      int ix = (gl_InstanceID % uGridN) - halfN;
      int iz = (gl_InstanceID / uGridN) - halfN;

      // Exact 32-bit integer world-locked cell coordinates & hash (ZERO mantissa drift, ZERO flickering!)
      int cellX = uSnapIdx.x + ix;
      int cellZ = uSnapIdx.y + iz;
      uint hx = uint(cellX) * 374761393u ^ uint(cellZ) * 668265263u ^ uint(uFaceId) * 2147483647u;
      hx = (hx ^ (hx >> 13u)) * 1274126177u;
      uint hA = hx ^ (hx >> 16u);
      uint hB = ((hA * 1664525u + 1013904223u) ^ (hA >> 11u)) * 2246822519u;
      hB ^= (hB >> 15u);
      uint hC = ((hB * 2246822519u + 3266489917u) ^ (hB >> 13u)) * 668265263u;
      hC ^= (hC >> 16u);
      float h1 = float(hA & 65535u) * (1.0 / 65536.0);
      bool isEarth = (uBodyId == 3);
      if (h1 > (isEarth ? 0.88 : 0.40)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float h2 = float(hB & 65535u) * (1.0 / 65536.0);
      float h3 = float(hC & 65535u) * (1.0 / 65536.0);
      float h4 = float((hA >> 16u) & 65535u) * (1.0 / 65536.0);

      // Exact zero-cancellation cube-sphere offset with organic 1.38x jitter -> wild natural clustering, zero grid rows!
      float du = uSnapFrac.x + (float(ix) + (h2 - 0.5) * 1.38) * uGridStep;
      float dv = uSnapFrac.y + (float(iz) + (h3 - 0.5) * 1.38) * uGridStep;
      vec2 cellUV = uFaceCenterUV + vec2(du, dv);
      if (abs(cellUV.x) > 1.0 || abs(cellUV.y) > 1.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      vec3 dP = uFaceAxisU * du + uFaceAxisV * dv;
      float deltaL2 = 2.0 * dot(uFaceOriginP0, dP) + dot(dP, dP);
      float L = sqrt(uFaceL0 * uFaceL0 + deltaL2);
      vec3 dirMinusCenter = dP / L - uPatchCenter * (deltaL2 / (L * (L + uFaceL0)));

      // Early horizontal-grid & cockpit near-clip + view-frustum cone cull BEFORE any 3D noise (~76% exit here!)
      float horizDist = length(dirMinusCenter);
      if (horizDist > uMaxDist) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float invBodyM = 1.0 / max(100000.0, uBodyRadiusKm * 1000.0);
      vec3 approxRel = uAnchorRel + dirMinusCenter;
      float approxDist = length(approxRel);
      if (approxDist < 3.0 * invBodyM) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float fwdDot = dot(approxRel, uCamFwd);
      if (fwdDot < -0.00025) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      // Generous vertical pad so trees & towers atop tall mountain ridges are never pre-culled!
      float padR = 0.0020 + approxDist * 0.25;
      float padU = 0.0090 + approxDist * 0.55;
      if (abs(dot(approxRel, uCamRight)) > fwdDot * uAspect * uTanHalfFov + padR ||
          abs(dot(approxRel, uCamUp)) > fwdDot * uTanHalfFov + padU) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      // Single-grid seamless cockpit near-fade (3m..12m) & ultra-gradual outer horizon dissolve (ZERO rings, ZERO swaps!)
      float nearFade = smoothstep(3.0 * invBodyM, 12.0 * invBodyM, approxDist);
      float outerFade = 1.0 - smoothstep(uMaxDist * 0.42, uMaxDist * 0.95, horizDist);
      float alpha = nearFade * outerFade * uAltFade;
      if (alpha < 0.02) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      vec3 dir = normalize(uPatchCenter + dirMinusCenter);

      // Early ocean cull ABOVE the 16-impact loop (zero trees/rocks spawn on ocean -> skips 16 impact checks over ~70% of Earth!)
      float seaLevel = isEarth ? (0.505 - (1.0 - uOceanHealth) * 0.24) : 0.505;
      float baseH = fbm4(dir * 2.15 + vec3(1.3, -0.7, 2.1));
      if (isEarth && baseH <= seaLevel + 0.006) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      // Complete Crater Obliteration, Outer Blast-Scorch Halo & Tunguska Radial Airburst Forest Blowdown (10 cm to 1,000 km!)
      float scorchEdge = 0.0;
      float blowLean = 0.0;
      vec3 blowOutDir = vec3(0.0);
      float airChar = 0.0;
      float airSnag = 0.0;
      if (uImpCount > 0) {
        for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          vec3 impDir = uImpPos[i].xyz;
          float cRad = uImpPos[i].w;
          float cDepth = uImpData[i].x;
          float age = uImpData[i].y;
          if (cRad <= 1e-7 || age <= 0.02) continue;
          float stretch = max(1.0, uImpAxis[i].w);
          float maxImpR = cRad * stretch * 2.38;
          vec3 dvI = dir - impDir;
          float d2I = dot(dvI, dvI);
          if (maxImpR < 3.05 && d2I > maxImpR * maxImpR * 1.02) continue;
          float tExc = clamp(0.65 + cRad * 1.95, 0.65, 1.85);
          float uE = clamp(age / tExc, 0.0, 1.0);
          float curRad = cRad * (0.14 + 0.86 * (1.0 - pow(1.0 - uE, 2.6)));
          float cosA = dot(dir, impDir);
          float ang = 2.0 * asin(clamp(sqrt(d2I) * 0.5, 0.0, 1.0));
          if (ang < curRad * stretch * 2.35) {
            vec3 tV = dir - impDir * cosA;
            float tLen = length(tV);
            vec3 outUnit = tLen > 1e-6 ? (tV / tLen) : vec3(0.0);
            float effAng = ang;
            if (stretch > 1.04 && tLen > 0.0001) {
              float along = dot(outUnit, uImpAxis[i].xyz);
              float perp = sqrt(max(0.0, 1.0 - along * along));
              effAng = ang * sqrt((along * along) / (stretch * stretch) + perp * perp * (stretch * 0.72));
            }
            if (cDepth > 1e-7) {
              // SURFACE CRATER: obliterate everything inside 1.48 R + thinned/charred blowdown & damaged tower halo 1.48..2.25 R!
              if (effAng < curRad * 1.48) {
                gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                return;
              }
              if (effAng < curRad * 2.25) {
                float se = 1.0 - smoothstep(curRad * 1.48, curRad * 2.25, effAng);
                scorchEdge = max(scorchEdge, se);
                float cLean = se * 0.42;
                if (cLean > blowLean && tLen > 1e-6) { blowLean = cLean; blowOutDir = outUnit; }
              }
            } else if (ang < curRad * 2.25) {
              // AIRBURST (Tunguska Physics!): stripped upright charred snags at epicenter (<0.28 R), radial flat blowdown across 0.28..2.25 R!
              float blastProg = smoothstep(0.04, 0.42, uE);
              float rRatio = ang / max(1e-7, curRad);
              if (rRatio < 0.28) {
                airChar = max(airChar, 0.96 * blastProg);
                airSnag = max(airSnag, (1.0 - smoothstep(0.10, 0.28, rRatio)) * blastProg);
              } else {
                float aLean = (1.0 - smoothstep(0.35, 2.25, rRatio)) * 0.78 * blastProg;
                if (aLean > blowLean && tLen > 1e-6) { blowLean = aLean; blowOutDir = outUnit; }
                airChar = max(airChar, (1.0 - smoothstep(0.28, 2.15, rRatio)) * 0.86 * blastProg);
              }
            }
          }
        }
      }

      float nMacro = fbm3(dir * 9.5 + vec3(-1.4, 2.1, 0.7));
      float rRaw = nMacro * 2.0 - 1.0;
      float mRidge = 1.0 - sqrt(rRaw * rRaw + 0.018);
      float mMask = smoothstep(seaLevel, seaLevel + 0.09, baseH);
      vec3 locRel = evalInnerRelief(dir, baseH, seaLevel, mRidge, uInnerAtmo, uCloseRelief, isEarth);

      // Strict 1:1 river exclusion (ZERO trees, cacti, or buildings on river water!)
      if (isEarth && locRel.y < 0.96) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      float elev = max(0.0, (baseH - seaLevel) * 0.0072) + mMask * (mRidge * mRidge) * 0.0024 + locRel.x;
      float elevN = clamp((baseH - seaLevel) / 0.20, 0.0, 1.0);
      float latAbs = abs(dir.y);

      // Multi-Biome Classification: 0=Pine, 1=Broadleaf/Oak, 2=Saguaro/Scrub, 3=Boulder/Crag, 4=Ice Serac, 5=Skyline Tower
      float kind = 3.0;
      vec3 col = vec3(0.36, 0.34, 0.32);
      float hMeters = 8.0;
      float wAspect = 1.4;

      if (isEarth) {
        bool isCity = false;
        float cityVal = 0.0;
        if (elevN > 0.012 && elevN < 0.34 && latAbs < 0.70 && uBreakage < 0.45) {
          cityVal = fbm3(dir * 26.0 + vec3(3.1));
          isCity = (cityVal > 0.57);
        }

        if (isCity) {
          // 5: Earth Metropolis Skyline Towers & Urban Blocks (25-145 m tall!)
          if (h1 > 0.76) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          kind = 5.0;
          float cityCore = smoothstep(0.57, 0.74, cityVal);
          hMeters = 25.0 + (h4 * h4 * 120.0) * (0.35 + 0.65 * cityCore);
          wAspect = clamp((16.0 + h2 * 22.0) / hMeters, 0.22, 0.88);
          float shade = 0.28 + h2 * 0.32;
          col = vec3(shade * 0.92, shade * 0.97, shade * 1.08);
        } else if ((latAbs > 0.78 || elevN > 0.68) && uOceanHealth > 0.25) {
          // 4: Polar / Glacial Ice Seracs & Snow Pressure Ridges
          if (h1 > 0.38) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          kind = 4.0;
          hMeters = 4.5 + h4 * h4 * 14.5;
          wAspect = 1.35 + h2 * 0.70;
          col = mix(vec3(0.54, 0.78, 0.96), vec3(0.92, 0.97, 1.00), h2);
        } else {
          float arid = (1.0 - smoothstep(0.08, 0.46, latAbs)) * smoothstep(0.40, 0.68, nMacro);
          float rockyWaste = smoothstep(0.54, 0.76, nMacro) * smoothstep(0.20, 0.48, elevN);
          if (arid > 0.42) {
            // 2: Desert Saguaro Cacti & Arid Scrub + 3: Warm Terracotta Desert Rocks
            if (h1 > 0.34) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }
            if (h4 < 0.64 && uBreakage < 0.55) {
              kind = 2.0;
              bool isSaguaro = (h3 < 0.68);
              hMeters = isSaguaro ? (7.5 + h2 * 9.5) : (3.0 + h2 * 4.5);
              wAspect = isSaguaro ? (0.58 + h4 * 0.22) : (1.35 + h4 * 0.45);
              col = isSaguaro
                ? vec3(0.20 + h2 * 0.12, 0.44 + h2 * 0.16, 0.18 + h2 * 0.08)
                : vec3(0.36 + h2 * 0.14, 0.40 + h2 * 0.12, 0.24 + h2 * 0.08);
            } else {
              kind = 3.0;
              hMeters = 3.8 + h4 * h4 * 10.5;
              wAspect = 1.48 + h3 * 0.55;
              float bBase = 0.30 + h2 * 0.24;
              col = vec3(bBase * 1.24, bBase * 0.90, bBase * 0.64);
            }
          } else if (elevN > 0.58 || rockyWaste > 0.42 || uBreakage > 0.62) {
            // 3: Earth Rocky Wastes, Alpine Granite Boulders & Jagged Scree Crags
            if (h1 > 0.34) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }
            kind = 3.0;
            hMeters = 4.0 + h4 * h4 * 12.5;
            wAspect = 1.45 + h3 * 0.58;
            float bBase = 0.26 + h2 * 0.24;
            col = vec3(bBase * 0.96, bBase * 0.93, bBase * 0.90);
          } else {
            // Wild natural forest groves & sunlit clearings: 0=Evergreen Pine + 1=Broadleaf Oak/Tropical Canopy!
            float glade = sin(dir.x * 1450.0 + sin(dir.z * 980.0) * 1.7) * cos(dir.y * 1320.0 + cos(dir.x * 860.0) * 1.5);
            float grove = 0.54 + 0.34 * smoothstep(-0.35, 0.55, glade) + 0.14 * smoothstep(0.24, 0.66, nMacro) - smoothstep(0.46, 0.60, elevN) * 0.22;
            if (h1 > grove) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }
            float broadProb = clamp(
              smoothstep(0.56, 0.20, latAbs) * 0.72 +
              smoothstep(0.32, 0.06, elevN) * 0.44 +
              smoothstep(-0.10, 0.42, glade) * 0.22 -
              smoothstep(0.30, 0.52, elevN) * 0.68,
              0.06, 0.88
            );
            if (h4 < broadProb) {
              kind = 1.0;
              hMeters = 12.0 + h2 * h2 * 24.0;
              wAspect = 0.90 + h3 * 0.38;
              vec3 lushOak = vec3(0.14 + h2 * 0.14, 0.36 + h2 * 0.20, 0.10 + h2 * 0.08);
              vec3 goldOak = vec3(0.34 + h2 * 0.14, 0.46 + h2 * 0.14, 0.12 + h2 * 0.06);
              col = mix(lushOak, goldOak, smoothstep(0.58, 0.94, fract(h3 * 5.7)));
            } else {
              kind = 0.0;
              hMeters = 11.0 + h4 * h4 * 29.0;
              wAspect = 0.64 + h2 * 0.34;
              float gVar = 0.13 + h4 * 0.19;
              vec3 pineCol = vec3(gVar * 0.40, gVar * 0.86, gVar * 0.34);
              vec3 oliveCol = vec3(gVar * 0.66, gVar * 0.98, gVar * 0.36);
              col = mix(pineCol, oliveCol, h2 * 0.65);
            }
            col = mix(col, vec3(0.14, 0.11, 0.09), smoothstep(0.22, 0.62, uBreakage) * 0.85);
          }
        }
      } else {
        // 3: Non-Earth Solid Worlds (Moon grey regolith, Mars rust, Mercury silicate, Venus dark basalt, icy moon crags!)
        bool isIcyMoonF = (uBodyId >= 10 && uMoonFeat.w > 0.55);
        kind = isIcyMoonF ? 4.0 : 3.0;
        hMeters = 3.5 + h4 * h4 * 12.0;
        wAspect = isIcyMoonF ? (0.85 + h3 * 0.45) : (1.48 + h3 * 0.58);
        float bBase = 0.26 + h2 * 0.28;
        if (uBodyId == 5)      col = vec3(bBase * 1.24, bBase * 0.72, bBase * 0.52);
        else if (uBodyId == 2) col = vec3(bBase * 1.12, bBase * 0.78, bBase * 0.44);
        else if (uBodyId == 4) col = vec3(bBase * 1.02, bBase * 1.03, bBase * 1.06);
        else if (uBodyId >= 10) col = mix(uMoonColA, uMoonColB, 0.35 + h2 * 0.55) * (0.75 + h3 * 0.45);
        else                   col = vec3(bBase * 0.96, bBase * 0.92, bBase * 0.88);
      }

      // Outer blast-scorch / blowdown halo around impact craters + Tunguska airburst radial forest flattening & char!
      if (scorchEdge > 0.01) {
        if (kind < 2.5 && h1 > (1.0 - scorchEdge * 0.72)) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        if (kind > 4.5) {
          // Earth metropolis skyline towers in 1.48..2.25 R crater blast halo: truncate, crumble & ember-scorch!
          if (h1 > (1.0 - scorchEdge * 0.45)) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          hMeters *= mix(1.0, 0.34 + h4 * 0.36, scorchEdge);
          col = mix(col, mix(vec3(0.24, 0.21, 0.19), vec3(0.55, 0.20, 0.06), smoothstep(0.45, 0.92, scorchEdge) * h2), scorchEdge * 0.88);
        } else {
          col = mix(col, vec3(0.08, 0.07, 0.06), scorchEdge * 0.85);
        }
      }
      if (airChar > 0.01 && (kind < 2.5 || kind > 4.5)) {
        if (kind < 2.5) {
          // Strip greenery to dark brown-black charred timber; shrink width to bare snags directly under detonation!
          col = mix(col, vec3(0.085, 0.058, 0.042), airChar * 0.90);
          wAspect *= mix(1.0, 0.42, airSnag);
          hMeters *= mix(1.0, 0.72, airSnag);
        } else {
          // Shockwave-battered urban towers under an airburst
          hMeters *= mix(1.0, 0.58 + h4 * 0.28, airChar * 0.65);
          col = mix(col, vec3(0.22, 0.20, 0.19), airChar * 0.72);
        }
      }

      // Evaluate anchor elevation ONLY for surviving visible instances (after all biome, density & crater culls -> ~50% less ALU!)
      float cBaseH = fbm4(uPatchCenter * 2.15 + vec3(1.3, -0.7, 2.1));
      float cRRaw = fbm3(uPatchCenter * 9.5 + vec3(-1.4, 2.1, 0.7)) * 2.0 - 1.0;
      float cMRidge = 1.0 - sqrt(cRRaw * cRRaw + 0.018);
      float cMMask = smoothstep(seaLevel, seaLevel + 0.09, cBaseH);
      vec3 cLocRel = evalInnerRelief(uPatchCenter, cBaseH, seaLevel, cMRidge, uInnerAtmo, uCloseRelief, isEarth);
      float cElevGPU = max(0.0, (cBaseH - seaLevel) * 0.0072) + cMMask * (cMRidge * cMRidge) * 0.0024 + cLocRel.x;

      float netH = max(-0.76, elev);
      float anchorRefH = cElevGPU + uAnchorCraterNet;
      vec3 baseRel = uAnchorRel + dirMinusCenter * (1.0 + netH) + uPatchCenter * (netH - anchorRefH);

      // Orthonormal tangent basis + Tunguska radial outward blowdown tilt (trees & damaged towers lean away from ground zero!)
      vec3 up = dir;
      if (blowLean > 0.01 && (kind < 2.5 || kind > 4.5)) {
        float kLean = kind > 4.5 ? (blowLean * 0.48) : blowLean;
        up = normalize(mix(dir, blowOutDir, clamp(kLean, 0.0, 0.84)));
      }
      vec3 ref = abs(up.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 t1Base = normalize(cross(ref, up));
      vec3 t2Base = cross(up, t1Base);
      float yawA = h3 * 6.2831853;
      float cy = cos(yawA), sy = sin(yawA);
      vec3 t1 = t1Base * cy + t2Base * sy;
      vec3 t2 = -t1Base * sy + t2Base * cy;

      float distBoost = kind > 4.5 ? (1.0 + smoothstep(0.0005, 0.0020, approxDist) * 0.35) : (1.0 + smoothstep(0.00025, 0.0014, approxDist) * 0.75);
      float hScale = hMeters * invBodyM * distBoost;
      float wScale = hScale * wAspect;
      float rootSink = hScale * (kind > 4.5 ? 0.08 : 0.14);
      vec3 relPos = baseRel + t1 * (aPos.x * wScale) + up * (aPos.y * hScale - rootSink) + t2 * (aPos.z * wScale);

      // Cheap shader-native velocity stretch & soften for nearby passing props at >= 200 mph!
      float instBlur = 0.0;
      if (uVelBlur.w > 0.005) {
        float sideFactor = 1.0 - abs(dot(approxRel / max(1e-7, approxDist), uCamFwd)) * 0.58;
        instBlur = uVelBlur.w * (1.0 - smoothstep(14.0 * invBodyM, 240.0 * invBodyM, approxDist)) * sideFactor;
        relPos += uVelBlur.xyz * ((aPos.x + aPos.z) * wScale * instBlur * 0.68);
      }

      // Pass raw geometric card normal so edgeFace tests true plane grazing angle (dome normal built symmetrically in FS!)
      vec3 planeN = abs(aPos.x) > 0.05 ? t2 : t1;
      vCardNorm = planeN;

      // Hoist 1-tap orbital cloud shadow to VS (eliminates per-pixel fbm2 across all foliage/boulder fragments!)
      float clShV = 0.0;
      if (isEarth && uAtmoHealth > 0.05) {
        vec3 Lv = normalize(uSunDir);
        float dayV = smoothstep(-0.16, 0.22, dot(up, Lv));
        if (dayV > 0.01) {
          float rotCV = uTime * 0.022;
          float caV = cos(rotCV), saV = sin(rotCV);
          vec3 shDirV = normalize(up + Lv * 0.024);
          vec3 rShV = vec3(shDirV.x * caV - shDirV.z * saV, shDirV.y, shDirV.x * saV + shDirV.z * caV);
          clShV = smoothstep(0.52, 0.74, fastFbm2(rShV * 3.6 + vec3(0.0, rShV.y * 1.1, 0.0))) * dayV * uAtmoHealth;
        }
      }
      vCloudSh = clShV;

      vUV = aUV;
      vRelPos = relPos;
      vUp = up;
      vCol = col;
      vKind = kind;
      vSnow = (isEarth && uOceanHealth > 0.25)
        ? clamp(smoothstep(0.54, 0.78, elevN) + smoothstep(0.72, 0.86, latAbs), 0.0, 1.0)
        : 0.0;
      vAlpha = alpha * (1.0 - instBlur * 0.40);
      vSeed = h3;
      vBlur = instBlur;
      gl_Position = applyLogDepth(uVPRel * vec4(relPos, 1.0), uLogC, uLogF);
    }
  `;

  const FOREST_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec2 vUV;
    in vec3 vRelPos;
    in vec3 vUp;
    in float vCloudSh;
    in vec3 vCardNorm;
    in vec3 vCol;
    in float vKind;
    in float vSnow;
    in float vAlpha;
    in float vSeed;
    in float vBlur;

    uniform vec3 uSunDir;
    uniform float uTrueAltKm;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;
    uniform float uThermal;
    uniform float uExposure;
    uniform float uTime;
    uniform vec3 uAtmoDay;
    uniform int uBodyId;

    out vec4 fragColor;

    ${NOISE_GLSL}

    float n2F(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = fastHash3(vec3(i, 0.0));
      float b = fastHash3(vec3(i + vec2(1.0, 0.0), 0.0));
      float c = fastHash3(vec3(i + vec2(0.0, 1.0), 0.0));
      float d = fastHash3(vec3(i + vec2(1.0, 1.0), 0.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float bayer4F(vec2 p) {
      vec2 q = mod(floor(p), 4.0);
      int idx = int(q.y) * 4 + int(q.x);
      const float m[16] = float[16](
        0.0625, 0.5625, 0.1875, 0.6875,
        0.8125, 0.3125, 0.9375, 0.4375,
        0.2500, 0.7500, 0.1250, 0.6250,
        1.0000, 0.5000, 0.8750, 0.3750
      );
      return m[idx];
    }

    void main() {
      if (vAlpha < 0.99 && vAlpha < bayer4F(gl_FragCoord.xy)) discard;

      float u = vUV.x;
      float v = vUV.y;
      vec3 upDir = normalize(vUp);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(-vRelPos);
      // Softly widen tree canopies when viewed steeply from above (200-800m AGL) so cross-cards look lush instead of X-planar!
      float nadirFill = vKind < 1.5 ? smoothstep(0.55, 0.92, abs(dot(upDir, V))) * 0.24 : 0.0;
      float dx = abs(u - 0.5) * 2.0 * (1.0 - nadirFill);
      vec3 col = vCol;
      vec3 em = vec3(0.0);
      float contactAO = mix(0.46, 1.0, smoothstep(0.0, 0.34, v));
      float treeBacklit = 0.0;
      float specBoost = 0.0;
      float thermK = 288.0;

      // Softly feather edge-on cross-card planes via Bayer dither using raw plane normal (eliminates forest-wide shimmer!)
      vec3 pN = normalize(vCardNorm);
      float edgeFace = smoothstep(0.08, 0.24, abs(dot(pN, V)));
      if (edgeFace < 0.99 && edgeFace < bayer4F(gl_FragCoord.xy + vec2(2.0, 1.0))) discard;
      float ndlRaw = dot(upDir, L);
      float day = smoothstep(-0.16, 0.22, ndlRaw);

      if (vKind < 0.5) {
        // 0: Multi-tier procedural evergreen pine / spruce silhouette with jagged boughs & trunk base
        if (v < 0.16) {
          if (dx > 0.13) discard;
          col = vec3(0.18, 0.12, 0.08);
        } else {
          float hv = clamp((v - 0.14) / 0.86, 0.0, 1.0);
          float tierPhase = fract(hv * (3.6 + vSeed * 2.2) + vSeed * 0.25);
          float coneW = (1.0 - hv) * 0.96;
          float boughW = coneW * (0.58 + 0.46 * (1.0 - tierPhase));
          float nTip = n2F(vec2(u * 14.0 + vSeed * 7.0, v * 22.0 + vSeed * 19.0));
          float jag = (nTip - 0.5) * 0.15 * (1.0 - hv * 0.5);
          if (dx > boughW + jag) discard;

          float tierAO = 0.70 + 0.36 * (1.0 - tierPhase * 0.62) * (0.45 + 0.55 * hv);
          float tipLight = smoothstep(0.12, 0.86, hv) * (0.45 + 0.55 * dx);
          col = mix(col * 0.78, col * 1.24, tipLight) * tierAO * (0.86 + 0.28 * nTip);
          if (uBodyId == 3 && vSnow > 0.05) {
            float snowTip = vSnow * smoothstep(0.32, 0.84, hv) * smoothstep(0.30, 0.85, 1.0 - tierPhase);
            col = mix(col, vec3(0.86, 0.91, 0.96), snowTip * 0.84);
            treeBacklit = 1.0 - snowTip * 0.8;
          } else {
            treeBacklit = 1.0;
          }
        }
      } else if (vKind < 1.5) {
        // 1: Lush Broadleaf / Deciduous Oak & Tropical Canopy (thick trunk + billowing multi-lobed crown!)
        float leafN = n2F(vec2(u * 18.0 + vSeed * 13.0, v * 18.0 + vSeed * 5.0));
        float lobeOff = (vSeed - 0.5) * 0.10;
        float dC = length(vec2((u - (0.50 + lobeOff * 0.5)) * 2.1, (v - 0.66) * 2.5));
        float dL = length(vec2((u - (0.30 + lobeOff)) * 2.5, (v - (0.56 - lobeOff * 0.6)) * 2.9));
        float dR = length(vec2((u - (0.70 - lobeOff * 0.8)) * 2.5, (v - (0.58 + lobeOff * 0.6)) * 2.9));
        float dT = length(vec2((u - (0.48 + (vSeed - 0.5) * 0.16)) * 2.6, (v - 0.79) * 3.1));
        float crownD = min(min(dC, dT), min(dL, dR)) + (leafN - 0.5) * 0.16;
        bool inCrown = (crownD < 0.72) && (v > 0.28);
        float trunkW = mix(0.20, 0.11, clamp(v / 0.44, 0.0, 1.0));
        bool inTrunk = (!inCrown) && (v < 0.44) && (dx < trunkW);
        if (!inCrown && !inTrunk) discard;
        if (inTrunk) {
          col = vec3(0.17, 0.12, 0.08) * (0.82 + 0.30 * leafN);
        } else {
          float crownLit = smoothstep(0.32, 0.88, v) * 0.65 + (1.0 - clamp(crownD / 0.72, 0.0, 1.0)) * 0.35;
          col = mix(col * 0.64, col * 1.32, crownLit) * (0.82 + 0.34 * leafN);
          if (uBodyId == 3 && vSnow > 0.25) {
            float frost = (vSnow - 0.25) * 1.33 * smoothstep(0.55, 0.90, v);
            col = mix(col, vec3(0.86, 0.91, 0.96), clamp(frost * 0.72, 0.0, 0.72));
          }
          treeBacklit = 1.0;
        }
      } else if (vKind < 2.5) {
        // 2: Desert Saguaro Cacti (main ribbed column + asymmetric curved arms!) & Arid Sagebrush Scrub
        if (vSeed < 0.68) {
          bool hit = false;
          // Main central Saguaro column
          float cDist = length(vec2((u - 0.5) / 0.11, max(0.0, v - 0.86) / 0.10));
          if (v < 0.96 && (v <= 0.86 ? abs(u - 0.5) < 0.11 : cDist < 1.0)) hit = true;
          // Asymmetric left curved arm
          float yL = 0.34 + fract(vSeed * 7.1) * 0.18;
          float hL = yL + 0.24 + fract(vSeed * 3.7) * 0.14;
          if (!hit && u >= 0.23 && u <= 0.50 && abs(v - yL) < 0.072) hit = true;
          if (!hit && abs(u - 0.26) < 0.082 && v >= yL && v <= hL) hit = true;
          if (!hit && length(vec2((u - 0.26) / 0.082, (v - hL) / 0.075)) < 1.0) hit = true;
          // Asymmetric right curved arm (75% of saguaros have 2 arms, 25% 1 arm for variety!)
          if (!hit && fract(vSeed * 5.3) > 0.25) {
            float yR = 0.42 + fract(vSeed * 11.3) * 0.18;
            float hR = yR + 0.22 + fract(vSeed * 9.1) * 0.12;
            if (u >= 0.50 && u <= 0.77 && abs(v - yR) < 0.070) hit = true;
            if (!hit && abs(u - 0.74) < 0.080 && v >= yR && v <= hR) hit = true;
            if (!hit && length(vec2((u - 0.74) / 0.080, (v - hR) / 0.072)) < 1.0) hit = true;
          }
          if (!hit) discard;
          float ribs = 0.84 + 0.22 * sin(u * 95.0 + vSeed * 6.0);
          col *= ribs * (0.86 + 0.24 * smoothstep(0.15, 0.90, v));
          thermK = 302.0;
        } else {
          // Low spiky arid sagebrush tuft
          vec2 sp = vec2((u - 0.5) * 2.1, (v - 0.22) * 2.4);
          float ang = atan(sp.y, sp.x);
          float twig = 0.68 + 0.22 * sin(ang * 9.0 + vSeed * 12.0) + 0.12 * cos(ang * 15.0);
          if (length(sp) > twig || v < 0.02 || v > 0.64) discard;
          col *= (0.76 + 0.42 * smoothstep(0.05, 0.52, v));
          thermK = 300.0;
        }
      } else if (vKind < 3.5) {
        // 3: Chiseled Angular Boulders, Jagged Basalt Crags & Scree Spires (Earth + Moon/Mars/Mercury/Venus!)
        vec2 bp = vec2((u - 0.5) * 2.05, (v - 0.34) * 2.45);
        float ang = atan(bp.y, bp.x);
        float polyR = 0.72 + 0.18 * sin(ang * 3.0 + vSeed * 6.283) + 0.10 * cos(ang * 5.0 - vSeed * 4.1);
        float rDist = length(bp) - polyR;
        if (rDist > 0.0 || v < 0.02) discard;
        float grain = n2F(vec2(u * 16.0 + vSeed * 11.0, v * 16.0 + vSeed * 23.0));
        float bevel = 0.72 + 0.40 * smoothstep(-0.45, 0.35, bp.y) - smoothstep(-0.18, 0.0, rDist) * 0.18;
        col *= bevel * (0.86 + 0.26 * grain);
        if (uBodyId == 3 && vSnow > 0.05) {
          float rSnow = vSnow * smoothstep(0.10, 0.52, bp.y);
          col = mix(col, vec3(0.84, 0.89, 0.95), rSnow * 0.72);
        }
      } else if (vKind < 4.5) {
        // 4: Polar / Glacial Ice Seracs & Faceted Snow Pressure Ridges
        float peak1 = 1.0 - abs(u - (0.40 + vSeed * 0.16)) * (2.25 + vSeed * 0.45) - v * 0.96;
        float peak2 = (0.78 + fract(vSeed * 3.7) * 0.14) - abs(u - (0.72 - vSeed * 0.42)) * 2.90 - v * 1.02;
        float iceH = max(peak1, peak2);
        if (iceH < 0.0 || v < 0.02) discard;
        float facet = smoothstep(0.0, 0.38, iceH);
        vec3 deepIce = vec3(0.32, 0.68, 0.94);
        col = mix(deepIce, vec3(0.94, 0.98, 1.00), clamp(0.35 + facet * 0.55 + v * 0.30, 0.0, 1.0));
        specBoost = 0.45;
        thermK = 256.0;
      } else {
        // 5: Earth Metropolis Skyline Towers & Urban Blocks (glass facade + glowing golden night windows!)
        bool hasSetback = (vSeed > 0.42);
        float bHalfW = (hasSetback && v > 0.78) ? 0.52 : 0.78;
        if (dx > bHalfW || v > 0.98) discard;
        float winCol = step(0.28, fract(u * 9.0 + vSeed * 3.0));
        float winRow = step(0.34, fract(v * 20.0));
        float isWin = winCol * winRow * step(0.06, v) * (1.0 - step(0.93, v));
        float winRnd = fract(sin(floor(u * 9.0 + vSeed * 3.0) * 127.1 + floor(v * 20.0) * 311.7 + vSeed * 71.0) * 43758.5453);
        vec3 glassCol = mix(col * 0.54, vec3(0.26, 0.42, 0.60), 0.55);
        col = mix(col * (0.82 + 0.24 * v), glassCol, isWin * 0.78);
        float nightM = 1.0 - smoothstep(-0.14, 0.08, ndlRaw);
        float winLit = isWin * step(0.38, winRnd);
        em = vec3(1.25, 0.88, 0.42) * winLit * nightM * 1.05;
        specBoost = isWin * 0.35;
        contactAO = mix(0.62, 1.0, smoothstep(0.0, 0.22, v));
        thermK = 305.0;
      }

      if (vBlur > 0.02) {
        // Soften high-frequency needle/window contrast & outer card edges during high-speed flyby (>= 200 mph)!
        col = mix(col, vCol, vBlur * 0.48);
        if (vBlur > 0.05 && (1.0 - vBlur * 0.32 * smoothstep(0.52, 1.0, dx)) < bayer4F(gl_FragCoord.xy + vec2(1.0, 2.0))) discard;
      }

      if (uThermal > 0.5) {
        fragColor = vec4(thermalFLIR(thermK), 1.0);
        return;
      }

      vec3 sideN = gl_FrontFacing ? pN : -pN;
      vec3 cardTan = normalize(cross(upDir, sideN));
      float bend = vKind > 4.5 ? 0.0 : (vUV.x - 0.5) * 0.95;
      vec3 N = vKind > 4.5
        ? normalize(sideN * 0.94 + upDir * 0.34)
        : normalize(sideN * 0.52 + cardTan * bend + upDir * mix(0.68, 0.92, vUV.y));

      float diff = max(0.0, dot(N, L) * 0.65 + 0.35 * max(0.0, ndlRaw));
      diff *= (1.0 - vCloudSh * 0.34);
      float terminator = exp(-pow((ndlRaw - 0.02) / 0.14, 2.0));
      vec3 sunTint = mix(vec3(1.06, 1.02, 0.98), vec3(1.28, 0.58, 0.24), terminator * 0.65);
      // Sky-to-Ground Hemisphere Ambient Fill (tree undersides & shadowed boughs catch planet sky-bounce!)
      float hemiUpF = 0.5 + 0.5 * dot(N, upDir);
      vec3 hemiSkyF = col * mix(vec3(0.18, 0.26, 0.40), uAtmoDay * 0.52, 0.55);
      vec3 hemiGndF = col * vec3(0.07, 0.06, 0.06);
      vec3 ambient = mix(col * vec3(0.032, 0.050, 0.088), mix(hemiGndF, hemiSkyF, hemiUpF), day);
      vec3 lit = (ambient + col * diff * sunTint * 1.15) * contactAO + em;

      if (specBoost > 0.01) {
        vec3 H = normalize(L + V);
        float sp = pow(max(0.0, dot(N, H)), 32.0) * specBoost * day;
        lit += vec3(0.95, 0.97, 1.0) * sp;
      }
      if (treeBacklit > 0.01) {
        float sss = pow(max(0.0, dot(-V, L)), 3.2) * treeBacklit * day;
        lit += vec3(0.20, 0.34, 0.11) * sunTint * sss * contactAO;
      }

      // Unified 2-segment slant-path atmospheric perspective + cloud mist (matches SURVEY_FS 1:1!)
      float camDist = length(vRelPos);
      lit = applySurveyAtmo(lit, camDist, 0.0, upDir, V, L, uAtmoParams, uAtmoHealth, uCloudFog, uAtmoDay, 0.0);
      fragColor = vec4(filmicTonemap(lit, uExposure), 1.0);
    }
  `;

  // 8. 1-PASS EARLY-Z FULLSCREEN PROCEDURAL RAYLEIGH + MIE SKY-DOME & ORBITAL LIMB SHADER!
  const SKY_VS = `#version 300 es
    precision highp float;
    out vec2 vNdc;
    void main() {
      const vec2 verts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
      vec2 p = verts[gl_VertexID];
      vNdc = p;
      gl_Position = vec4(p, 1.0, 1.0); // z = 1.0 far plane -> Early-Z skips 100% of ground/planet pixels!
    }
  `;

  const SKY_FS = `#version 300 es
    precision highp float;
    in vec2 vNdc;
    uniform vec3 uCamFwd;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform vec3 uCamNad;
    uniform float uSkyCamR;      // 1.0 + trueAltKm / uBodyRadiusKm (physical altitude!)
    uniform float uSkyAltKm;     // true altitude above surface in km
    uniform float uBodyRadiusKm; // active body radius in km
    uniform float uScaleH;       // physical atmospheric scale height in km
    uniform float uTanHalfFov;
    uniform float uAspect;
    uniform vec3 uSunDir;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform float uThermal;
    uniform float uExposure;
    uniform float uIsSun;
    uniform vec3 uAtmoDay;
    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      vec3 rd = normalize(uCamFwd + uCamRight * (vNdc.x * uAspect * uTanHalfFov) + uCamUp * (vNdc.y * uTanHalfFov));
      vec3 L = normalize(uSunDir);
      vec3 baseSpace = vec3(0.010, 0.016, 0.036);
      if (uAtmoHealth < 0.01 || uThermal > 0.5 || uScaleH < 0.01) {
        fragColor = vec4(filmicTonemap(baseSpace, uExposure), 1.0);
        return;
      }

      // Per-body atmospheric shell scaled by physical scale height (thin Mars, medium Earth, deep Venus/Corona!)
      float sNorm = clamp(uScaleH / max(1.0, uBodyRadiusKm), 0.00045, 0.0045);
      float scaleMul = clamp(sNorm / 0.001193, 0.55, 2.65);
      float R_E = 1.0;
      float R_A = 1.0 + clamp(0.036 * scaleMul, 0.022, 0.095);
      vec3 ro = uCamNad * max(1.00001, uSkyCamR);
      float b = dot(ro, rd);
      float c = dot(ro, ro) - R_A * R_A;
      float disc = b * b - c;
      if (disc <= 0.0) {
        fragColor = vec4(filmicTonemap(baseSpace, uExposure), 1.0);
        return;
      }
      float sq = sqrt(disc);
      float t0 = max(0.0, -b - sq);
      float t1 = -b + sq;
      if (t1 <= t0) {
        fragColor = vec4(filmicTonemap(baseSpace, uExposure), 1.0);
        return;
      }

      // Clamp to Earth intersection if ray looks down into planet limb
      float cE = dot(ro, ro) - R_E * R_E;
      float discE = b * b - cE;
      if (discE > 0.0) {
        float tE = -b - sqrt(discE);
        if (tE > 0.0) t1 = min(t1, tE);
      }

      // 6-step quadratically-clustered Rayleigh + Henyey-Greenstein Mie integration (denser near ground/horizon!)
      float altKm = max(0.0, uSkyAltKm);
      float altNorm = altKm / max(1.0, uScaleH * 28.0);
      float H_R = mix(0.0022, 0.0068, smoothstep(0.07, 1.0, altNorm)) * scaleMul;
      float H_M = mix(0.00055, 0.0018, smoothstep(0.07, 1.0, altNorm)) * scaleMul;
      vec3 betaR = vec3(5.8, 13.5, 33.1);
      float betaM = 5.5;

      float cosTheta = dot(rd, L);
      float phaseR = 0.05968 * (1.0 + cosTheta * cosTheta);
      float g = 0.78;
      float phaseM = 0.07958 * ((1.0 - g * g) / pow(max(0.05, 1.0 + g * g - 2.0 * g * cosTheta), 1.5));

      float spanT = t1 - t0;
      vec3 sumR = vec3(0.0);
      vec3 sumM = vec3(0.0);
      float optR = 0.0;
      float optM = 0.0;

      for (int i = 0; i < 6; i++) {
        float s0 = float(i) / 6.0;
        float s1 = float(i + 1) / 6.0;
        float tA = t0 + spanT * (s0 * s0);
        float tB = t0 + spanT * (s1 * s1);
        float dt = tB - tA;
        vec3 p = ro + rd * (0.5 * (tA + tB));
        float h = max(0.0, length(p) - R_E);
        float dR = exp(-h / H_R) * dt;
        float dM = exp(-h / H_M) * dt;
        optR += dR;
        optM += dM;

        // Sun optical depth & smooth twilight terminator scatter (360-deg self-luminous corona on the Sun!)
        vec3 pDir = normalize(p);
        float muS = dot(pDir, L);
        float sunDay = uIsSun > 0.5 ? 1.0 : smoothstep(-0.18, 0.14, muS);
        float sunAir = uIsSun > 0.5 ? 1.0 : (1.0 / max(0.10, muS + 0.18));
        vec3 tau = betaR * (optR + exp(-h / H_R) * H_R * min(12.0, sunAir)) + vec3(betaM) * (optM + exp(-h / H_M) * H_M * min(9.0, sunAir));
        vec3 atten = exp(-tau * 0.42) * sunDay;
        sumR += dR * atten;
        sumM += dM * atten;
      }

      // Vibrant sunlit daytime sky tinted per Solar System body (Earth azure, Mars peach-rust, Venus gold, Moon black vacuum!)
      vec3 skyTint = uAtmoDay / max(0.08, max(uAtmoDay.r, max(uAtmoDay.g, uAtmoDay.b)));
      vec3 earthTint = vec3(0.26, 0.66, 1.0);
      vec3 tintRatio = clamp(mix(vec3(1.0), skyTint / max(vec3(0.22), earthTint), 0.85), vec3(0.28), vec3(2.4));
      vec3 sky = (sumR * betaR * tintRatio * phaseR + sumM * betaM * skyTint * phaseM) * 26.0 * uAtmoHealth;

      // Subtle night-side airglow, crisp atmospheric-transmitted solar disk & deep space floor
      float ndlCam = dot(uCamNad, L);
      float dayCam = uIsSun > 0.5 ? 1.0 : smoothstep(-0.16, 0.22, ndlCam);
      float termCam = uIsSun > 0.5 ? 0.0 : exp(-pow((ndlCam - 0.02) / 0.15, 2.0));
      float sunDisk = uIsSun > 0.5 ? 0.0 : smoothstep(0.99982, 0.99996, cosTheta) * 14.0 * exp(-optR * 0.6 - optM * 1.2) * dayCam * (1.0 - uCloudFog);
      vec3 col = baseSpace + sky + vec3(1.0, 0.96, 0.88) * sunDisk;

      // Cloud-penetration whiteout mist tinted per planet (matches SURVEY_FS & FOREST_FS 1:1!)
      if (uCloudFog > 0.005) {
        vec3 mistCol = mix(vec3(0.10, 0.14, 0.22), mix(mix(vec3(0.92, 0.95, 1.0), uAtmoDay * 1.12, 0.35), vec3(1.0, 0.68, 0.42), termCam * 0.55), dayCam);
        col = mix(col, mistCol, clamp(uCloudFog * 0.94, 0.0, 0.94));
      }

      vec3 outCol = filmicTonemap(col, uExposure);
      // 1-LSB anti-banding triangular dither across smooth twilight sky gradients
      float dither = (fastHash3(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
      fragColor = vec4(clamp(outCol + dither, 0.0, 1.0), 1.0);
    }
  `;

  // 9. PASS-THROUGH DUAL-LAYER TROPOSPHERIC CLOUD DECK SHADER (Fly under, THROUGH with mist, and above!)
  const CLOUD_DECK_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aGridPos; // xy in [-1..1], z = layer (0 = lower deck, 1 = upper deck)

    uniform mat4 uVPRel;
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uAnchorRel;     // (uPatchCenter * rDeck0 - camPos) in 64-bit JS!
    uniform vec3 uPatchCenter;
    uniform vec3 uPatchRight;
    uniform vec3 uPatchFwd;
    uniform float uDeckSpan;
    uniform float uDeckBaseR;    // base radius of lower cloud layer
    uniform float uLayerGap;     // vertical separation between layer 0 and layer 1

    out vec3 vDir;
    out vec3 vRelPos;
    out float vEdge;
    out float vLayer;

    ${NOISE_GLSL}

    void main() {
      vec2 angOff = aGridPos.xy * uDeckSpan;
      vec3 tang = uPatchRight * angOff.x + uPatchFwd * angOff.y;
      float r2 = dot(angOff, angOff);
      float sLen = sqrt(1.0 + r2);
      vec3 dir = (uPatchCenter + tang) / sLen;
      vec3 dirMinusCenter = (tang - uPatchCenter * (r2 / (1.0 + sLen))) / sLen;

      float layerOff = aGridPos.z * uLayerGap;
      float rHere = uDeckBaseR + layerOff;
      vec3 relPos = uAnchorRel + dirMinusCenter * rHere + uPatchCenter * layerOff;

      vDir = dir;
      vRelPos = relPos;
      vEdge = length(aGridPos.xy);
      vLayer = aGridPos.z;
      gl_Position = applyLogDepth(uVPRel * vec4(relPos, 1.0), uLogC, uLogF);
    }
  `;

  const CLOUD_DECK_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vDir;
    in vec3 vRelPos;
    in float vEdge;
    in float vLayer;

    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uDeckAlpha;
    uniform float uThermal;
    uniform float uCamAbove; // 1 when camera is above cloud deck, 0 when below!
    uniform int uBodyId;
    uniform vec3 uCloudTint;
    uniform vec3 uAtmoDay;
    uniform float uExposure;
    uniform vec4 uImpPos[${MAX_IMPACTS}];
    uniform vec4 uImpData[${MAX_IMPACTS}];
    uniform int uImpCount;

    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      ${IS_MOBILE ? 'if (vLayer > 0.5 && uCamAbove < 0.25) discard;' : ''}
      float edgeFade = 1.0 - smoothstep(0.48, 1.0, vEdge);
      if (edgeFade < 0.01 || uDeckAlpha < 0.01) discard;

      vec3 dir = normalize(vDir);
      // Impact blast holes in the tropospheric cloud deck (chord-squared Float32-safe + decoupled 0.42x acoustic speed!)
      float holeMask = 1.0;
      if (uImpCount > 0) {
        for (int i = 0; i < ${MAX_IMPACTS}; i++) {
          if (i >= uImpCount) break;
          vec3 impDir = uImpPos[i].xyz;
          float cRad = uImpPos[i].w;
          float age = uImpData[i].y;
          float shockR = uImpData[i].w * 0.42;
          float clearR = max(cRad * 1.35, min(shockR * 0.92, cRad * 2.8));
          vec3 dChD = dir - impDir;
          float maxRD = clearR * 1.25;
          if (dot(dChD, dChD) < maxRD * maxRD) {
            float ang = 2.0 * asin(clamp(length(dChD) * 0.5, 0.0, 1.0));
            float hole = smoothstep(clearR * 0.65, clearR * 1.15, ang);
            holeMask *= mix(1.0, hole, exp(-age * 0.04));
          }
        }
      }

      float rot = uTime * 0.022;
      float ca = cos(rot), sa = sin(rot);
      vec3 rDir = vec3(dir.x * ca - dir.z * sa, dir.y, dir.x * sa + dir.z * ca);

      // Matches orbital CLOUD_FS macro weather systems + Venus golden shear bands + sin-free fastFbm3/2 (2.5x faster!)
      float w1 = fastFbm3(rDir * 3.0 + vec3(0.0, 2.3, 1.1));
      float wisps = fastFbm2(rDir * (34.0 + vLayer * 14.0) + vec3(vLayer * 4.2, uTime * 0.015, -vLayer * 3.1));
      float density;
      vec3 deckTint = uCloudTint;
      if (uBodyId == 2) {
        float lonV = atan(rDir.z, rDir.x) + uTime * 0.055;
        float chev = sin(lonV * 2.0 - abs(rDir.y) * 5.4 + w1 * 1.6);
        float streak = fastFbm3(vec3(rDir.x * 2.5, rDir.y * 8.5 + chev * 0.42, rDir.z * 2.5) + vec3(w1 * 0.45));
        float bandV = clamp(0.52 + 0.26 * chev + (streak - 0.5) * 0.55, 0.0, 1.0);
        density = clamp((0.72 + 0.24 * bandV + (wisps - 0.5) * 0.22 - vLayer * 0.04), 0.0, 1.0) * holeMask;
        deckTint = mix(uCloudTint * vec3(0.84, 0.70, 0.44), uCloudTint * vec3(1.06, 1.02, 0.88), bandV);
      } else {
        float macroC = fastFbm3(rDir * 3.7 + vec3(w1 * 0.7, rDir.y * 1.15, -w1 * 0.5));
        float c = macroC * 0.64 + wisps * 0.42 - vLayer * 0.025;
        density = smoothstep(0.44, 0.68, c) * holeMask;
      }
      if (density < 0.01) discard;

      // Soft distance fade right at the camera so piercing a cloud smoothly transitions into uCloudFog mist!
      float camDist = length(vRelPos);
      float nearFade = smoothstep(0.00018, 0.0014, camDist);
      float alpha = clamp(density * (0.82 - vLayer * 0.14) * edgeFade * nearFade * uDeckAlpha, 0.0, 0.90);
      if (alpha < 0.01) discard;

      if (uThermal > 0.5) {
        fragColor = vec4(thermalFLIR(252.0), alpha * 0.45);
        return;
      }

      vec3 L = normalize(uSunDir);
      vec3 V = normalize(-vRelPos);
      float ndl = dot(dir, L);
      float day = smoothstep(-0.18, 0.24, ndl);
      float term = exp(-pow((ndl - 0.02) / 0.15, 2.0));
      float silverLining = pow(max(0.0, dot(-V, L)), 4.5) * (1.0 - density * 0.5) * day;
      // 1-tap sunward volumetric self-shadowing (gives billowing 3D cumulus relief instead of flat sheets!)
      vec3 rL = vec3(L.x * ca - L.z * sa, L.y, L.x * sa + L.z * ca);
      float cSun = fastFbm2((rDir + rL * 0.024) * 3.7 + vec3(w1 * 0.7, rDir.y * 1.15, -w1 * 0.5));
      float selfSh = clamp(1.0 - smoothstep(0.46, 0.74, cSun) * 0.36 * day, 0.64, 1.0);

      // Body-tinted sunlit cloud tops & undersides (Earth crisp white, Venus golden H2SO4, Mars dusty peach!)
      vec3 topCol = mix(vec3(0.06, 0.09, 0.16) * deckTint, vec3(1.12, 1.14, 1.18) * deckTint * selfSh, day);
      vec3 botCol = mix(vec3(0.04, 0.06, 0.12) * deckTint, vec3(0.84, 0.90, 0.98) * deckTint * (0.85 + 0.15 * selfSh), day);
      vec3 col = mix(botCol, topCol, clamp(uCamAbove * 0.72 + vLayer * 0.24 + (1.0 - density) * 0.28, 0.0, 1.0));
      col = mix(col, vec3(1.05, 0.58, 0.28) * mix(vec3(1.0), deckTint, 0.45), term * 0.55);
      col += vec3(0.50, 0.45, 0.36) * deckTint * silverLining;
      // Soft body-tinted horizon cohesion matching SKY_FS & SURVEY_FS (no hardcoded Earth blue on Venus/Mars!)
      vec3 atmoHor = mix(mix(uAtmoDay * 0.92, vec3(0.90, 0.93, 0.97), 0.28), vec3(1.04, 0.58, 0.28), term * 0.65);
      vec3 horBlend = mix(vec3(0.02, 0.04, 0.09), mix(atmoHor, deckTint, 0.35), day);
      col = mix(horBlend, col, smoothstep(0.0, 0.45, edgeFade));
      fragColor = vec4(filmicTonemap(col, uExposure), alpha);
    }
  `;

  // 10. 3D SCULPTED WATER-DROPLET IMPACT SPLASH CROWN SHADER (Water / Mud / Molten Lava Worthington Coronet!)
  const CROWN_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCrownUV; // x = azimuth [0..2PI], y = vertical height [0..1]

    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uOrigin;   // exact 3D impact base on Earth surface
    uniform vec3 uNormal;   // local planet radial up vector
    uniform vec3 uDown;     // downrange tangent vector (oblique tilt!)
    uniform float uObliq;   // impact obliquity [0..1]
    uniform float uBaseR;   // starting collar radius around impactor
    uniform float uMaxH;    // peak crown height
    uniform float uProg;    // normalized life [0..1]
    uniform float uSeed;

    out vec2 vUV;
    out vec3 vWorldPos;
    out vec3 vNorm;
    out float vSpike;

    ${NOISE_GLSL}

    void main() {
      float theta = aCrownUV.x;
      float h = aCrownUV.y;

      // Fluid Worthington crown kinetics: heavy gravity-bound splash sheet hugging the atmosphere!
      float rise = smoothstep(0.0, 0.28, uProg) * (1.0 - smoothstep(0.56, 1.0, uProg) * 0.72);
      float expand = 0.72 + 1.05 * pow(uProg, 0.65);

      // Smooth organic coronet ripples around the top rim (subtle, liquid — never giant space spikes!)
      float fluting = 0.5 + 0.18 * sin(theta * 11.0 + uSeed) + 0.11 * cos(theta * 7.0 - uSeed * 1.4) + 0.06 * sin(theta * 17.0 + uSeed * 0.6);
      float spikeEnv = pow(h, 2.2) * fluting;

      // Oblique downrange asymmetry (taller & further flung downrange on angled strikes!)
      float dirBias = 1.0 + uObliq * 0.38 * cos(theta);

      // Concave flared liquid-sheet profile: tight collar at impactor -> gracefully curling gravity-bound rim!
      float flare = 1.0 + pow(h, 1.65) * (0.48 + uProg * 0.55);
      float rad = uBaseR * expand * flare * dirBias;
      float curlDrop = pow(max(0.0, h - 0.65) / 0.35, 2.0) * uProg * 0.30 * uMaxH;
      float height = (h * uMaxH * rise * dirBias) * (0.82 + 0.32 * spikeEnv) - curlDrop;

      vec3 N = normalize(uNormal);
      vec3 D = normalize(uDown);
      vec3 B = normalize(cross(N, D));
      vec3 ringDir = D * cos(theta) + B * sin(theta);

      // Sink collar slightly (-0.06 * uBaseR) into the planet so the liquid sheet emerges seamlessly out of the ground/ocean!
      vec3 worldPos = uOrigin + ringDir * rad + N * (height - uBaseR * 0.08);
      vec3 approxN = normalize(ringDir * 0.82 + N * (0.45 - h * 0.35));

      vUV = vec2(theta / 6.2831853, h);
      vWorldPos = worldPos;
      vNorm = approxN;
      vSpike = fluting;
      gl_Position = applyLogDepth(uVP * vec4(worldPos, 1.0), uLogC, uLogF);
    }
  `;

  const CROWN_FS = `#version 300 es
    precision highp float;
    precision highp int;
    in vec2 vUV;
    in vec3 vWorldPos;
    in vec3 vNorm;
    in float vSpike;

    uniform vec3 uSunDir;
    uniform vec3 uCamPos;
    uniform float uProg;
    uniform float uKind;    // 0 = Ocean Water, 1 = Land Mud/Earth+Lava root, 2 = Molten Lava/Magma
    uniform float uHeatLvl;
    uniform float uTrueAltKm;
    uniform float uAtmoHealth;
    uniform float uCloudFog;
    uniform vec3 uAtmoParams;
    uniform float uThermal;
    uniform float uSeed;
    uniform float uExposure;
    uniform vec3 uAtmoDay;
    uniform vec3 uMoonColA;
    uniform vec3 uMoonColB;
    uniform int uBodyId;

    out vec4 fragColor;

    ${NOISE_GLSL}

    void main() {
      float h = vUV.y;
      // Seamless periodic cylindrical fbm3 (ZERO vertical 0/2PI texture seam!)
      float th = vUV.x * 6.2831853;
      float nSheet = fbm3(vec3(cos(th) * 2.2 + uSeed, sin(th) * 2.2, h * 7.5 - uProg * 3.2));
      float rimCut = 0.76 + vSpike * 0.24 - uProg * 0.18;
      float rimEdge = 1.0 - smoothstep(rimCut - 0.14, rimCut + 0.04, h + (nSheet - 0.5) * 0.26);
      float rimShaped = uKind > 3.75 ? pow(max(0.0, rimEdge), 1.8) : rimEdge;
      // Liquid tearing into fine droplets late in life + smooth root ground-collar blend
      float holeTear = smoothstep(0.18 + uProg * 0.38, 0.58 + uProg * 0.24, nSheet + (1.0 - h) * 0.55);
      float lifeAlpha = smoothstep(0.0, 0.07, uProg) * (1.0 - smoothstep(0.62, 1.0, uProg));
      float rootSoft = smoothstep(0.0, 0.08, h);
      float alpha = rimShaped * holeTear * lifeAlpha * rootSoft * (0.94 - h * 0.18);
      if (alpha < 0.03) discard;

      if (uThermal > 0.5) {
        float tK = uKind < 0.5 ? (310.0 + (1.0 - h) * 320.0)
          : (uKind > 3.75 ? (6500.0 + (1.0 - h) * 8500.0)
          : (uKind > 3.25 ? (220.0 + (1.0 - h) * 1100.0)
          : (950.0 + (1.0 - h) * 2400.0 + uHeatLvl * 800.0)));
        fragColor = vec4(thermalFLIR(tK), alpha * 0.9);
        return;
      }

      vec3 N = normalize(vNorm);
      if (!gl_FrontFacing) N = -N;
      // Cheap screen-space liquid sheet surface-ripple normal detail!
      vec3 dPdxC = dFdx(vWorldPos);
      vec3 dPdyC = dFdy(vWorldPos);
      float dnX = clamp(dFdx(nSheet), -0.22, 0.22);
      float dnY = clamp(dFdy(nSheet), -0.22, 0.22);
      float cPxInv = 1.0 / max(1e-5, length(dPdxC) + length(dPdyC));
      N = normalize(N - clamp((dPdxC * dnX + dPdyC * dnY) * cPxInv * 0.62, vec3(-0.32), vec3(0.32)));
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      // Soft grazing-angle edge fade eliminates harsh double-sided self-intersection bands on splash crowns & CME arches!
      alpha *= smoothstep(0.0, 0.12, abs(dot(N, V)));
      if (alpha < 0.02) discard;
      vec3 H = normalize(L + V);
      float ndl = max(0.0, dot(N, L));
      float day = smoothstep(-0.18, 0.24, dot(normalize(vWorldPos), L));
      float spec = pow(max(0.0, dot(N, H)), 42.0) * day;
      float fres = pow(1.0 - max(0.0, dot(N, V)), 2.5);

      vec3 col;
      if (uKind < 0.5) {
        // OCEAN WATER SPLASH CROWN: deep turquoise liquid wall -> sunlit translucent cyan -> white frothy coronet rim!
        vec3 deepW = vec3(0.03, 0.22, 0.44);
        vec3 midW  = vec3(0.10, 0.48, 0.64);
        vec3 foam  = vec3(0.94, 0.97, 1.00);
        float foamMask = clamp(smoothstep(0.42, 0.88, h) * 0.85 + smoothstep(0.52, 0.78, nSheet) * 0.55, 0.0, 1.0);
        vec3 waterBase = mix(deepW, midW, h * 0.8 + fres * 0.4);
        waterBase = mix(waterBase, foam, foamMask);
        col = waterBase * (0.14 + 1.05 * ndl * day) + vec3(0.95, 0.98, 1.0) * spec * (0.95 - foamMask * 0.5);
        alpha *= (0.74 + foamMask * 0.24);
      } else if (uKind < 1.5) {
        // MUD / EARTH / REGOLITH + MOLTEN-ROOT SPLASH CROWN: body-tinted soil/regolith curtain with glowing lava root!
        vec3 mudDark = uBodyId >= 10 ? (uMoonColA * 0.75) : (uBodyId == 4 ? vec3(0.24, 0.25, 0.27) : (uBodyId == 5 ? vec3(0.32, 0.14, 0.08) : (uBodyId == 1 ? vec3(0.24, 0.22, 0.20) : vec3(0.15, 0.11, 0.08))));
        vec3 mudWarm = uBodyId >= 10 ? (uMoonColB * 0.95) : (uBodyId == 4 ? vec3(0.56, 0.57, 0.60) : (uBodyId == 5 ? vec3(0.68, 0.34, 0.18) : (uBodyId == 1 ? vec3(0.48, 0.44, 0.40) : vec3(0.32, 0.23, 0.15))));
        vec3 mudCol = mix(mudDark, mudWarm, nSheet);
        float moltenBase = pow(max(0.0, 1.0 - h * 1.45), 1.8) * clamp(0.45 + uHeatLvl * 0.40, 0.0, 1.2) * (1.0 - uProg * 0.45);
        vec3 lavaGlow = blackbody(1350.0 + moltenBase * 2400.0 + nSheet * 900.0);
        col = mudCol * (0.12 + 1.05 * ndl * day) + vec3(0.45, 0.40, 0.34) * spec * 0.35;
        col = mix(col, lavaGlow, clamp(moltenBase * (0.55 + nSheet * 0.65), 0.0, 0.95));
      } else if (uKind < 2.5) {
        // CATACLYSMIC MOLTEN LAVA SPLASH CROWN: blinding white-gold magma root -> roaring orange sheet -> dark slag tips!
        float heatGrad = clamp((1.0 - h * 0.72) * (1.0 - uProg * 0.35) + (nSheet - 0.35) * 0.45, 0.0, 1.0);
        vec3 slag = vec3(0.11, 0.08, 0.07) * (0.15 + 0.95 * ndl * day);
        vec3 magma = blackbody(1250.0 + heatGrad * 2900.0 + uHeatLvl * 650.0);
        col = mix(slag, magma, smoothstep(0.12, 0.68, heatGrad));
      } else if (uKind < 3.25) {
        // GAS GIANT INCANDESCENT PLUME MUSHROOM (Jupiter / Saturn): glowing shock-heated ammonia base -> dark soot-rimmed billowing collar!
        float plumeHeat = clamp((1.0 - h * 0.85) * (1.0 - uProg * 0.45) + (nSheet - 0.35) * 0.35, 0.0, 1.0);
        vec3 cloudCol = mix(vec3(0.18, 0.12, 0.09), vec3(0.92, 0.80, 0.62), smoothstep(0.25, 0.85, nSheet)) * (0.18 + 0.95 * ndl * day);
        vec3 shockGlowC = blackbody(1650.0 + plumeHeat * 2800.0 + uHeatLvl * 500.0);
        col = mix(cloudCol, shockGlowC, smoothstep(0.15, 0.72, plumeHeat));
        alpha *= 0.88;
      } else if (uKind < 3.75) {
        // ICE GIANT CRYO-GEYSER PLUME (Uranus / Neptune): electric-cyan shock root -> towering icy water/methane vapor fountain!
        float cryoHeat = clamp((1.0 - h * 0.85) * (1.0 - uProg * 0.45), 0.0, 1.0);
        vec3 iceMist = mix(vec3(0.22, 0.58, 0.84), vec3(0.86, 0.97, 1.00), smoothstep(0.25, 0.85, h * 0.6 + nSheet * 0.5));
        vec3 shockBlue = vec3(0.85, 1.35, 1.85) * (0.7 + 0.6 * cryoHeat);
        col = mix(iceMist * (0.20 + 0.95 * ndl * day), shockBlue, smoothstep(0.25, 0.85, cryoHeat)) + vec3(0.6, 0.9, 1.0) * fres * 0.35;
        alpha *= 0.86;
      } else {
        // SOLAR CME CORONAL PLASMA ARCH (Sun): blinding white-gold fusion plasma -> roaring amber coronal filaments!
        float plasmaG = clamp((1.0 - h * 0.62) + (nSheet - 0.35) * 0.40, 0.0, 1.0);
        vec3 corEdge = vec3(1.55, 0.52, 0.08);
        vec3 corCore = vec3(2.40, 2.25, 1.85);
        col = mix(corEdge, corCore, smoothstep(0.15, 0.82, plasmaG)) * (1.0 + fres * 0.45);
      }

      // Unified 2-segment slant-path atmospheric perspective + cloud mist in Survey mode!
      if (uAtmoParams.x < 2400.0 && (uAtmoHealth > 0.005 || uCloudFog > 0.005)) {
        vec3 toCamC = uCamPos - vWorldPos;
        float cDist = length(toCamC);
        float cAltKm = max(0.0, (length(vWorldPos) - 1.0) * uAtmoParams.y);
        float selfGlow = uKind > 1.5 ? 0.68 : (uKind > 0.5 ? 0.25 : 0.0);
        col = applySurveyAtmo(col, cDist, cAltKm, normalize(vWorldPos), toCamC / max(1e-6, cDist), L, uAtmoParams, uAtmoHealth, uCloudFog, uAtmoDay, selfGlow);
      }

      fragColor = vec4(filmicTonemap(col, uExposure), clamp(alpha, 0.0, 0.96));
    }
  `;

  // 11. 3D SOFT-GLOWING VERTICAL IMPACT SILHOUETTE CURTAIN WALL SHADER (3-250 mi tall, glowing base -> transparent top!)
  const WALL_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aWallUV; // x = azimuth [0..2PI], y = vertical height [0..1] (reuses 96x14 crownVao!)

    uniform mat4 uVP;
    uniform float uLogC;
    uniform float uLogF;
    uniform vec3 uTargetDir;  // unit direction on sphere (or world xyz in Horizon mode)
    uniform vec3 uOriginRel;  // exact 64-bit (targetDir * uBaseR - camPos) for Survey mode!
    uniform vec3 uTargetAxis; // downrange elongation axis (matches crater stretch 1:1!)
    uniform float uStretch;   // elliptical stretch >= 1.0 (broadside rods/discs!)
    uniform float uRad;       // exact predicted crater angular radius (or world radius in Horizon mode)
    uniform float uWallH;     // camera-distance-scaled vertical height (3 mi up close -> 250 mi from orbit!)
    uniform float uBaseR;     // surface radius at target
    uniform float uIsHorizon;
    uniform float uIsSurvey;

    out vec2 vUV;
    out vec3 vWorldPos;
    out vec3 vCylN;

    ${NOISE_GLSL}

    void main() {
      float theta = aWallUV.x;
      float h = aWallUV.y;
      vec3 posOut;
      vec3 cylN;

      // Exact elliptical boundary matching triggerImpact/EARTH_VS/SURVEY_VS: (cos^2 / s^2) + (sin^2 * s * 0.72) = 1
      float ca = cos(theta), sa = sin(theta);
      float denom = sqrt((ca * ca) / (uStretch * uStretch) + (sa * sa) * (uStretch * 0.72));
      float angR = uRad / max(0.25, denom);

      if (uIsHorizon > 0.5) {
        vec3 baseP = uTargetDir + vec3(ca * angR, 0.0, sa * angR);
        baseP.y = (0.24 - 0.055 * baseP.x * baseP.x) - 0.008;
        posOut = baseP + vec3(0.0, h * uWallH, 0.0);
        cylN = normalize(vec3(ca, 0.0, sa));
      } else {
        vec3 N = normalize(uTargetDir);
        vec3 A = uTargetAxis - N * dot(uTargetAxis, N);
        float aL = length(A);
        vec3 T1 = aL > 0.001 ? (A / aL) : normalize(cross(abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), N));
        vec3 T2 = cross(N, T1);
        vec3 tang = T1 * ca + T2 * sa;
        cylN = normalize(tang);
        float radR = (uBaseR - min(0.00025, uWallH * 0.03)) + h * uWallH;
        if (uIsSurvey > 0.5) {
          // Exact zero-cancellation spherical displacement from 64-bit uOriginRel -> razor-sharp at 1 ft AGL!
          float sinR = sin(angR), oneMinusCos = 2.0 * sin(angR * 0.5) * sin(angR * 0.5);
          vec3 pMinusN = tang * sinR - N * oneMinusCos;
          posOut = uOriginRel + pMinusN * radR + N * (radR - uBaseR);
        } else {
          vec3 pDir = normalize(N * cos(angR) + tang * sin(angR));
          posOut = pDir * radR;
        }
      }

      vUV = vec2(theta / 6.2831853, h);
      vWorldPos = posOut;
      vCylN = cylN;
      gl_Position = applyLogDepth(uVP * vec4(posOut, 1.0), uLogC, uLogF);
    }
  `;

  const WALL_FS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    in vec3 vWorldPos;
    in vec3 vCylN;

    uniform float uTime;
    uniform float uArmed; // 1.0 = locked armed/countdown target (warmer brighter pulse), 0.0 = hover preview
    uniform vec3 uCamPos;
    uniform float uIsSurvey;
    uniform float uExposure;

    out vec4 fragColor;

    void main() {
      float h = clamp(vUV.y, 0.0, 1.0);
      // Soft glowing base right on the ground silhouette -> fades smoothly to 100% transparent at top!
      float baseRim = pow(1.0 - h, 10.0) * 1.35;
      float bodyGlow = pow(1.0 - h, 2.0) * 0.52;
      float topFade = smoothstep(1.0, 0.72, h);
      float shimmer = 0.88 + 0.12 * sin(vUV.x * 62.8318 - uTime * 2.4) * (1.0 - h * 0.5);
      float pulse = 0.90 + 0.10 * sin(uTime * (uArmed > 0.5 ? 5.6 : 3.2));

      vec3 V = uIsSurvey > 0.5 ? normalize(-vWorldPos) : normalize(uCamPos - vWorldPos);
      float graze = 0.55 + 0.45 * abs(dot(normalize(vCylN), V));
      float expMod = mix(0.76, 1.18, clamp((uExposure - 0.55) / 0.85, 0.0, 1.0));

      vec3 colBot = mix(vec3(1.05, 0.80, 0.42), vec3(1.22, 0.64, 0.28), uArmed);
      vec3 colTop = mix(vec3(0.45, 0.84, 1.08), vec3(1.08, 0.76, 0.36), uArmed);
      vec3 col = mix(colBot, colTop, smoothstep(0.0, 0.55, h));

      float alpha = clamp((baseRim + bodyGlow) * topFade * shimmer * pulse * graze * mix(0.75, 0.95, uArmed), 0.0, 0.95);
      if (alpha < 0.006) discard;
      fragColor = vec4(col * (1.0 + baseRim * 0.85) * expMod, alpha);
    }
  `;

  // ---- 3D Annular Planetary Ring Mesh (Saturn & Uranus, 1 tiny draw call!) ----
  function buildRingMesh(radSegs = 96) {
    const verts = [];
    const indices = [];
    for (let i = 0; i <= radSegs; i++) {
      const a = (i / radSegs) * Math.PI * 2;
      verts.push(0.0, a, 1.0, a);
    }
    for (let i = 0; i < radSegs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- 3D Fluted Impact Splash Crown Mesh (Water/Mud/Lava Worthington Coronet, 1 tiny draw call!) ----
  function buildImpactCrownMesh(radSegs = 36, heightSegs = 10) {
    const verts = [];
    const indices = [];
    for (let j = 0; j <= heightSegs; j++) {
      const h = j / heightSegs;
      for (let i = 0; i <= radSegs; i++) {
        const theta = (i / radSegs) * Math.PI * 2;
        verts.push(theta, h);
      }
    }
    const stride = radSegs + 1;
    for (let j = 0; j < heightSegs; j++) {
      for (let i = 0; i < radSegs; i++) {
        const a = j * stride + i;
        indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Safe WebGL2 Helpers (Proper shader deletion + null checks) ----
  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  // ---- 3D Mesh Builders ----
  function buildEarthGeometry(mode) {
    const verts = [];
    const indices = [];
    let vCount = 0;
    const pushV = (x, y, z, nx, ny, nz, ft) => { verts.push(x, y, z, nx, ny, nz, ft); return vCount++; };

    let phiStart = 0, phiEnd = Math.PI * 2, hasCut = false, showInnerCore3D = false;
    if (mode === 'cutaway') { phiStart = Math.PI * 0.5; phiEnd = Math.PI * 2.0; hasCut = true; showInnerCore3D = true; }
    else if (mode === 'hemi') { phiStart = Math.PI; phiEnd = Math.PI * 2.0; hasCut = true; }

    const stacks = 128, slices = mode === 'globe' ? 224 : mode === 'cutaway' ? 168 : 128;
    const baseOuter = vCount;
    for (let st = 0; st <= stacks; st++) {
      const theta = (st / stacks) * Math.PI, sinT = Math.sin(theta), cosT = Math.cos(theta);
      for (let sl = 0; sl <= slices; sl++) {
        const phi = phiStart + (sl / slices) * (phiEnd - phiStart);
        const x = sinT * Math.cos(phi), y = cosT, z = sinT * Math.sin(phi);
        pushV(x, y, z, x, y, z, 0.0);
      }
    }
    const ringStride = slices + 1;
    for (let st = 0; st < stacks; st++) {
      for (let sl = 0; sl < slices; sl++) {
        const a = baseOuter + st * ringStride + sl, b = a + ringStride;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }

    if (hasCut) {
      const rMin = showInnerCore3D ? 0.238 : 0.0, rSteps = 64, tSteps = 96;
      const buildWall = (phi, flipNormal) => {
        const cP = Math.cos(phi), sP = Math.sin(phi);
        const nx = (flipNormal ? -1 : 1) * (-sP), nz = (flipNormal ? -1 : 1) * cP;
        const baseW = vCount;
        const wallFaceType = showInnerCore3D ? 1.0 : 1.25;
        for (let ri = 0; ri <= rSteps; ri++) {
          const r = rMin + (ri / rSteps) * (1.0 - rMin);
          for (let ti = 0; ti <= tSteps; ti++) {
            const theta = (ti / tSteps) * Math.PI;
            pushV(r * Math.sin(theta) * cP, r * Math.cos(theta), r * Math.sin(theta) * sP, nx, 0, nz, wallFaceType);
          }
        }
        const stride = tSteps + 1;
        for (let ri = 0; ri < rSteps; ri++) {
          for (let ti = 0; ti < tSteps; ti++) {
            const a = baseW + ri * stride + ti, b = a + stride;
            if (!flipNormal) indices.push(a, b, a + 1, a + 1, b, b + 1);
            else indices.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      };
      buildWall(phiStart, true);
      buildWall(phiEnd, false);
    }

    if (showInnerCore3D) {
      const cStacks = 24, cSlices = 36, rCore = 0.242, baseC = vCount;
      for (let st = 0; st <= cStacks; st++) {
        const theta = (st / cStacks) * Math.PI, sinT = Math.sin(theta), cosT = Math.cos(theta);
        for (let sl = 0; sl <= cSlices; sl++) {
          const phi = (sl / cSlices) * Math.PI * 2;
          const nx = sinT * Math.cos(phi), ny = cosT, nz = sinT * Math.sin(phi);
          pushV(nx * rCore, ny * rCore, nz * rCore, nx, ny, nz, 2.0);
        }
      }
      const cStride = cSlices + 1;
      for (let st = 0; st < cStacks; st++) {
        for (let sl = 0; sl < cSlices; sl++) {
          const a = baseC + st * cStride + sl, b = a + cStride;
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint32Array(indices) };
  }

  function buildSphereShell(radius, stacks, slices, phiStart = 0, phiEnd = Math.PI * 2) {
    const verts = [], indices = [];
    for (let st = 0; st <= stacks; st++) {
      const theta = (st / stacks) * Math.PI, sinT = Math.sin(theta), cosT = Math.cos(theta);
      for (let sl = 0; sl <= slices; sl++) {
        const phi = phiStart + (sl / slices) * (phiEnd - phiStart);
        const nx = sinT * Math.cos(phi), ny = cosT, nz = sinT * Math.sin(phi);
        verts.push(nx * radius, ny * radius, nz * radius, nx, ny, nz);
      }
    }
    const stride = slices + 1;
    for (let st = 0; st < stacks; st++) {
      for (let sl = 0; sl < slices; sl++) {
        const a = st * stride + sl, b = a + stride;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function buildHorizonGeometry() {
    const verts = [];
    const indices = [];
    let vCount = 0;
    const pushV = (x, y, z, nx, ny, nz, ft) => { verts.push(x, y, z, nx, ny, nz, ft); return vCount++; };

    const W = 1.95, D = 0.62, yBot = -0.94;
    const archY = (x) => 0.24 - 0.055 * x * x;

    // 1. Top High-Detail Terrain Surface (160 x 48)
    const nx = 160, nz = 48;
    const baseTop = vCount;
    for (let iz = 0; iz <= nz; iz++) {
      const z = -D + (iz / nz) * (D * 2);
      for (let ix = 0; ix <= nx; ix++) {
        const x = -W + (ix / nx) * (W * 2);
        const y = archY(x);
        const slopeX = 0.11 * x;
        const nLen = Math.hypot(slopeX, 1);
        pushV(x, y, z, slopeX / nLen, 1 / nLen, 0, 0.0);
      }
    }
    const tStride = nx + 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = baseTop + iz * tStride + ix, b = a + tStride;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }

    // 2. Front Cross-Section Cutaway Wall (z = +D, 160 x 64) showing Crust -> Mantle -> Outer/Inner Core!
    const ny = 64;
    const baseFront = vCount;
    for (let iy = 0; iy <= ny; iy++) {
      const ty = iy / ny; // 0 = top, 1 = bottom core
      for (let ix = 0; ix <= nx; ix++) {
        const x = -W + (ix / nx) * (W * 2);
        const yTop = archY(x);
        const y = yTop * (1 - ty) + yBot * ty;
        pushV(x, y, D, 0, 0, 1, 1.0);
      }
    }
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = baseFront + iy * tStride + ix, b = a + tStride;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }

    // 3. Left & Right Side Walls (solid 3D geological block when orbiting slightly)
    const buildSide = (xSide, nDir) => {
      const baseS = vCount;
      const yTop = archY(xSide);
      for (let iy = 0; iy <= 16; iy++) {
        const y = yTop * (1 - iy / 16) + yBot * (iy / 16);
        for (let iz = 0; iz <= 8; iz++) {
          const z = -D + (iz / 8) * (D * 2);
          pushV(xSide, y, z, nDir, 0, 0, 1.0);
        }
      }
      for (let iy = 0; iy < 16; iy++) {
        for (let iz = 0; iz < 8; iz++) {
          const a = baseS + iy * 9 + iz, b = a + 9;
          if (nDir > 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
          else indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    };
    buildSide(-W, -1);
    buildSide(W, 1);

    return { verts: new Float32Array(verts), indices: new Uint32Array(indices) };
  }

  function buildHorizonCloudSheet() {
    const verts = [], indices = [];
    const W = 2.05, D = 0.64, nx = 64, nz = 18;
    for (let iz = 0; iz <= nz; iz++) {
      const z = -D + (iz / nz) * (D * 2);
      for (let ix = 0; ix <= nx; ix++) {
        const x = -W + (ix / nx) * (W * 2);
        const y = 0.44 - 0.055 * x * x;
        verts.push(x, y, z, 0, 1, 0);
      }
    }
    const stride = nx + 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * stride + ix, b = a + stride;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- 3D Impactor Shape Mesh Builders (Cylinder Rod / Flat Disc / Monolithic Cube) ----
  function buildCylinderMesh(segs = 24) {
    const verts = [], indices = [];
    let vc = 0;
    const pushV = (x, y, z, nx, ny, nz) => { verts.push(x, y, z, nx, ny, nz); return vc++; };
    // Barrel along local Z (-1 .. +1)
    const bStart = vc;
    for (let r = 0; r <= 1; r++) {
      const z = r === 0 ? -1 : 1;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        pushV(c, s, z, c, s, 0);
      }
    }
    const stride = segs + 1;
    for (let i = 0; i < segs; i++) {
      const a = bStart + i, b = a + stride;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
    // Front (+Z) & Back (-Z) caps
    for (const dirZ of [-1, 1]) {
      const cIdx = pushV(0, 0, dirZ, 0, 0, dirZ);
      const rIdx = vc;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pushV(Math.cos(a), Math.sin(a), dirZ, 0, 0, dirZ);
      }
      for (let i = 0; i < segs; i++) {
        if (dirZ > 0) indices.push(cIdx, rIdx + i, rIdx + i + 1);
        else indices.push(cIdx, rIdx + i + 1, rIdx + i);
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function buildCubeMesh() {
    const verts = [], indices = [];
    const faces = [
      [[ 0, 0, 1], [[-1,-1, 1],[ 1,-1, 1],[ 1, 1, 1],[-1, 1, 1]]],
      [[ 0, 0,-1], [[ 1,-1,-1],[-1,-1,-1],[-1, 1,-1],[ 1, 1,-1]]],
      [[ 1, 0, 0], [[ 1,-1, 1],[ 1,-1,-1],[ 1, 1,-1],[ 1, 1, 1]]],
      [[-1, 0, 0], [[-1,-1,-1],[-1,-1, 1],[-1, 1, 1],[-1, 1,-1]]],
      [[ 0, 1, 0], [[-1, 1, 1],[ 1, 1, 1],[ 1, 1,-1],[-1, 1,-1]]],
      [[ 0,-1, 0], [[-1,-1,-1],[ 1,-1,-1],[ 1,-1, 1],[-1,-1, 1]]]
    ];
    let vc = 0;
    for (const [n, pts] of faces) {
      const b = vc;
      for (const p of pts) { verts.push(p[0], p[1], p[2], n[0], n[1], n[2]); vc++; }
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Tiny 2-Quad Cross-Card Mesh for 100,000-Instance GPU-Procedural Forest & Boulder Field (8 verts, 4 tris!) ----
  function buildForestCardMesh() {
    // Interleaved: aPos (3 floats) + aUV (2 floats) = 5 floats / vertex
    const verts = new Float32Array([
      // Quad 1 (along X plane)
      -0.5, 0.0,  0.0,  0.0, 0.0,
       0.5, 0.0,  0.0,  1.0, 0.0,
       0.5, 1.0,  0.0,  1.0, 1.0,
      -0.5, 1.0,  0.0,  0.0, 1.0,
      // Quad 2 (along Z plane)
       0.0, 0.0, -0.5,  0.0, 0.0,
       0.0, 0.0,  0.5,  1.0, 0.0,
       0.0, 1.0,  0.5,  1.0, 1.0,
       0.0, 1.0, -0.5,  0.0, 1.0
    ]);
    const indices = new Uint16Array([
      0, 1, 2,  0, 2, 3,
      4, 5, 6,  4, 6, 7
    ]);
    return { verts, indices };
  }

  // ---- Low-Poly Craggy 3D Rock / Ice Boulder Mesh (12 verts, 20 tris -> 18,000+ instanced Saturn ring rocks & Asteroid Belt at 60 FPS!) ----
  function buildTinyRockMesh() {
    const t = (1 + Math.sqrt(5)) * 0.5;
    const raw = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const verts = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      const nx = p[0] / l, ny = p[1] / l, nz = p[2] / l;
      // Organic angular rock crag perturbation (deterministic per vertex!)
      const crag = 0.84 + 0.30 * Math.abs(Math.sin(i * 3.7 + 1.1));
      verts.push(nx * crag, ny * crag, nz * crag, nx, ny, nz);
    }
    const indices = new Uint16Array([
      0,11,5, 0,5,1, 0,1,7, 0,7,10, 0,10,11,
      1,5,9, 5,11,4, 11,10,2, 10,7,6, 7,1,8,
      3,9,4, 3,4,2, 3,2,6, 3,6,8, 3,8,9,
      4,9,5, 2,4,11, 6,2,10, 8,6,7, 9,8,1
    ]);
    return { verts: new Float32Array(verts), indices };
  }

  // ---- 7-Ring Concentric CDLOD Spherical Clipmap Mesh (Zero Pop-In, 64x Horizon Reach, Single Draw Call!) ----
  function buildCDLODClipmapRings(N = 64, numRings = 7) {
    const verts = [];
    const indices = [];
    const half = N / 2;
    const qtr  = N / 4;
    for (let ring = 0; ring < numRings; ring++) {
      const scale = Math.pow(2, ring);
      const vMap = new Int32Array((N + 1) * (N + 1)).fill(-1);
      const getV = (i, j) => {
        const key = j * (N + 1) + i;
        if (vMap[key] !== -1) return vMap[key];
        const idx = verts.length / 4;
        verts.push((i - half) / half, (j - half) / half, scale, ring);
        vMap[key] = idx;
        return idx;
      };
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          if (ring > 0) {
            const cx = i - half + 0.5, cy = j - half + 0.5;
            if (Math.abs(cx) < qtr && Math.abs(cy) < qtr) continue;
          }
          const a = getV(i, j), b = getV(i, j + 1), c = getV(i + 1, j), d = getV(i + 1, j + 1);
          indices.push(a, b, c, c, b, d);
        }
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Curved Spherical-Cap Polygonal Crust Plate Mesh (Flat curved outer shell + torn underside + hard fracture cliffs!) ----
  function buildCrustSlabMesh() {
    const verts = [], indices = [];
    const N = 10;
    const rads = [1.05, 0.84, 1.14, 0.92, 0.78, 1.12, 0.96, 0.82, 1.08, 0.90];
    const rimTop = [], rimBot = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + (i % 2 === 0 ? 0.08 : -0.06);
      const r = rads[i];
      const x = Math.cos(a) * r * 1.08;
      const z = Math.sin(a) * r * 0.92;
      const curve = 0.24 * (x * x + z * z);
      const crag = 0.14 * Math.sin(i * 3.1 + 0.7);
      rimTop.push([x, 0.52 - curve, z]);
      rimBot.push([x * 0.94, -0.48 - curve - Math.abs(crag), z * 0.94]);
    }
    const pushV = (px, py, pz, nx, ny, nz) => {
      const idx = verts.length / 6;
      const l = Math.hypot(nx, ny, nz) || 1;
      verts.push(px, py, pz, nx / l, ny / l, nz / l);
      return idx;
    };
    // Convex top crust cap (+Y outward shell)
    const topC = pushV(0, 0.56, 0, 0, 1, 0);
    const topRing = rimTop.map(p => pushV(p[0], p[1], p[2], p[0] * 0.35, 1.0, p[2] * 0.35));
    for (let i = 0; i < N; i++) indices.push(topC, topRing[(i + 1) % N], topRing[i]);

    // Torn molten/crystalline underside cap (-Y inward)
    const botC = pushV(0, -0.56, 0, 0, -1, 0);
    const botRing = rimBot.map(p => pushV(p[0], p[1], p[2], p[0] * 0.2, -1.0, p[2] * 0.2));
    for (let i = 0; i < N; i++) indices.push(botC, botRing[i], botRing[(i + 1) % N]);

    // Crisp flat-shaded vertical fracture cliff walls around perimeter
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = rimTop[i], b = rimTop[j], c = rimBot[j], d = rimBot[i];
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = d[0] - a[0], e2y = d[1] - a[1], e2z = d[2] - a[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      if (nx * (a[0] + b[0]) + nz * (a[2] + b[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const i0 = pushV(a[0], a[1], a[2], nx, ny, nz);
      const i1 = pushV(b[0], b[1], b[2], nx, ny, nz);
      const i2 = pushV(c[0], c[1], c[2], nx, ny, nz);
      const i3 = pushV(d[0], d[1], d[2], nx, ny, nz);
      indices.push(i0, i1, i2, i0, i2, i3);
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Flat-Shaded Faceted Angular Core Nugget / Shrapnel Polyhedron (20 crisp metallic/rock facets!) ----
  function buildCoreShardMesh() {
    const t = (1 + Math.sqrt(5)) * 0.5;
    const raw = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ].map((p, idx) => {
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      const sc = 0.78 + 0.36 * Math.abs(Math.sin(idx * 4.3 + 0.9));
      return [(p[0] / l) * sc, (p[1] / l) * sc, (p[2] / l) * sc];
    });
    const tris = [
      [0,11,5], [0,5,1], [0,1,7], [0,7,10], [0,10,11],
      [1,5,9], [5,11,4], [11,10,2], [10,7,6], [7,1,8],
      [3,9,4], [3,4,2], [3,2,6], [3,6,8], [3,8,9],
      [4,9,5], [2,4,11], [6,2,10], [8,6,7], [9,8,1]
    ];
    const verts = [], indices = [];
    for (let f = 0; f < tris.length; f++) {
      const [ia, ib, ic] = tris[f];
      const a = raw[ia], b = raw[ib], c = raw[ic];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const base = verts.length / 6;
      verts.push(a[0], a[1], a[2], nx, ny, nz, b[0], b[1], b[2], nx, ny, nz, c[0], c[1], c[2], nx, ny, nz);
      indices.push(base, base + 1, base + 2);
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Build Sphere-Tangent 3x3 Column-Major Orientation Matrix (local +Y = outward radial normal n!) ----
  function makeTangentRotMat3(nx, ny, nz, yaw = 0) {
    const nl = Math.hypot(nx, ny, nz) || 1;
    const uy = nx / nl, vy = ny / nl, wy = nz / nl;
    let rx = Math.abs(vy) < 0.9 ? 0 : 1, ry = Math.abs(vy) < 0.9 ? 1 : 0, rz = 0;
    let tx = ry * wy - rz * vy, ty = rz * uy - rx * wy, tz = rx * vy - ry * uy;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const bx = vy * tz - wy * ty, by = wy * tx - uy * tz, bz = uy * ty - vy * tx;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x0 = tx * cy + bx * sy, x1 = ty * cy + by * sy, x2 = tz * cy + bz * sy;
    const z0 = -tx * sy + bx * cy, z1 = -ty * sy + by * cy, z2 = -tz * sy + bz * cy;
    return new Float32Array([x0, x1, x2, uy, vy, wy, z0, z1, z2]);
  }

  // ---- Rotate a Column-Major 3x3 Matrix In-Place Around World Unit Axis (ax, ay, az) by Angle ang ----
  function rotateMat3Axis(m, ax, ay, az, ang) {
    if (Math.abs(ang) < 1e-6) return;
    const c = Math.cos(ang), s = Math.sin(ang), oc = 1 - c;
    for (let col = 0; col < 3; col++) {
      const o = col * 3;
      const vx = m[o], vy = m[o + 1], vz = m[o + 2];
      const d = (ax * vx + ay * vy + az * vz) * oc;
      const cx = ay * vz - az * vy, cy = az * vx - ax * vz, cz = ax * vy - ay * vx;
      m[o]     = vx * c + cx * s + ax * d;
      m[o + 1] = vy * c + cy * s + ay * d;
      m[o + 2] = vz * c + cz * s + az * d;
    }
  }

  // ---- Dual-Layer Curved Tropospheric Cloud Deck Mesh (24x24 x 2 layers, ~2,300 tris, 1 draw call!) ----
  function buildCloudDeckMesh(N = 24) {
    const verts = [], indices = [];
    const stride = N + 1;
    for (let layer = 0; layer < 2; layer++) {
      const base = verts.length / 3;
      for (let j = 0; j <= N; j++) {
        const v = (j / N) * 2 - 1;
        for (let i = 0; i <= N; i++) {
          const u = (i / N) * 2 - 1;
          verts.push(u, v, layer);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = base + j * stride + i, b = a + stride;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // ---- Startup-Baked Seamless Tileable GPU PBR Detail Textures (Rock, Greenery, Dirt/Sand, Ocean Waves/Foam) ----
  function buildTerrainDetailTextures(gl) {
    const S = 256;
    const pHash = (ix, iy, p, seed) => {
      const x = ((ix % p) + p) % p;
      const y = ((iy % p) + p) % p;
      const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
      return h - Math.floor(h);
    };
    const pNoise = (u, v, p, seed) => {
      const x = u * p, y = v * p;
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = pHash(ix, iy, p, seed), b = pHash(ix + 1, iy, p, seed);
      const c = pHash(ix, iy + 1, p, seed), d = pHash(ix + 1, iy + 1, p, seed);
      return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
    };
    const pFbm = (u, v, baseP, octs, seed) => {
      let sum = 0, amp = 0.52, p = baseP, norm = 0;
      for (let o = 0; o < octs; o++) {
        sum += amp * pNoise(u, v, p, seed + o * 13.7);
        norm += amp;
        p *= 2;
        amp *= 0.5;
      }
      return sum / norm;
    };
    const pVoronoi = (u, v, cells, seed) => {
      const x = u * cells, y = v * cells;
      const ix = Math.floor(x), iy = Math.floor(y);
      let d1 = 9, d2 = 9, cid = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = ix + dx, cy = iy + dy;
          const rx = pHash(cx, cy, cells, seed + 1.1);
          const ry = pHash(cx, cy, cells, seed + 7.3);
          const px = cx + 0.12 + rx * 0.76 - x;
          const py = cy + 0.12 + ry * 0.76 - y;
          const d = Math.hypot(px, py);
          if (d < d1) { d2 = d1; d1 = d; cid = rx; }
          else if (d < d2) { d2 = d; }
        }
      }
      return { edge: Math.min(1, d2 - d1), id: cid };
    };

    const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    const maxAniso = anisoExt ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

    const upload = (data) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (anisoExt && maxAniso > 1) gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      return tex;
    };

    const rockBuf  = new Uint8Array(S * S * 4);
    const grassBuf = new Uint8Array(S * S * 4);
    const dirtBuf  = new Uint8Array(S * S * 4);
    const waterBuf = new Uint8Array(S * S * 4);
    const waterH   = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const o = (y * S + x) * 4;

        // 1. Rock & Stratified Fractured Cliff Texture (calm, natural cohesive luminance!)
        const vor = pVoronoi(u, v, 8, 3.1);
        const fR = pFbm(u, v, 6, 4, 11.4);
        const strata = 0.5 + 0.5 * Math.sin((v * 6.0 + u * 2.0 + fR * 3.2) * Math.PI * 2);
        const crack = Math.min(1, vor.edge * 4.2);
        const rockH = Math.max(0, Math.min(1, (0.36 + 0.36 * fR + 0.12 * strata + 0.10 * vor.id) * (0.68 + 0.32 * crack)));
        const rBase = 0.30 + rockH * 0.32;
        rockBuf[o]     = Math.min(255, Math.round((rBase * 1.03) * 255));
        rockBuf[o + 1] = Math.min(255, Math.round((rBase * 0.99) * 255));
        rockBuf[o + 2] = Math.min(255, Math.round((rBase * 0.95) * 255));
        rockBuf[o + 3] = Math.min(255, Math.round(rockH * 255));

        // 2. Organic Cohesive Greenery & Meadow/Canopy Texture (soft micro-variation, zero binary cutout!)
        const fG1 = pFbm(u, v, 6, 4, 27.3);
        const fG2 = pFbm(u, v, 16, 3, 41.9);
        const clump = Math.max(0, Math.min(1, fG1 * 0.62 + fG2 * 0.38));
        grassBuf[o]     = Math.min(255, Math.round((0.20 + clump * 0.20) * 255));
        grassBuf[o + 1] = Math.min(255, Math.round((0.39 + clump * 0.28) * 255));
        grassBuf[o + 2] = Math.min(255, Math.round((0.15 + clump * 0.14) * 255));
        grassBuf[o + 3] = Math.min(255, Math.round(clump * 255));

        // 3. Wind-Rippled Sand / Alluvial Dirt / Scree Texture (soft natural grain, zero harsh stripes!)
        const fD = pFbm(u, v, 6, 4, 73.5);
        const grit = pNoise(u, v, 32, 88.1);
        const dune = 0.5 + 0.5 * Math.sin(((u * 6.0 + v * 4.0) + fD * 3.8 + pFbm(v, u, 4, 3, 91.3) * 1.8) * Math.PI * 2);
        const dirtH = Math.max(0, Math.min(1, fD * 0.58 + dune * 0.18 + grit * 0.24));
        dirtBuf[o]     = Math.min(255, Math.round((0.38 + dirtH * 0.28) * 255));
        dirtBuf[o + 1] = Math.min(255, Math.round((0.29 + dirtH * 0.24) * 255));
        dirtBuf[o + 2] = Math.min(255, Math.round((0.19 + dirtH * 0.18) * 255));
        dirtBuf[o + 3] = Math.min(255, Math.round(dirtH * 255));

        // 4. Seamless Isotropic 4-Angle Ocean Swell Heightfield + Multi-Octave Chop (unclipped, zero herringbone seam!)
        const w1 = Math.sin((u *  5 + v *  2 + fD  * 0.85) * Math.PI * 2) * 0.13;
        const w2 = Math.sin((u * -2 + v *  5 + fG1 * 0.95) * Math.PI * 2) * 0.12;
        const w3 = Math.sin((u *  7 - v *  6 + fG2 * 0.80) * Math.PI * 2) * 0.09;
        const w4 = Math.sin((u * -6 - v *  7 + fR  * 0.85) * Math.PI * 2) * 0.08;
        const wChop = (pFbm(u, v, 16, 3, 103.7) - 0.5) * 0.44;
        waterH[y * S + x] = Math.max(0, Math.min(1, 0.5 + w1 + w2 + w3 + w4 + wChop));
      }
    }

    // Compute exact periodic wave normal derivatives (unclipped * 1.45 gain) & lacy cellular foam for waterBuf
    for (let y = 0; y < S; y++) {
      const v = y / S;
      const ym = (y - 1 + S) % S, yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const xm = (x - 1 + S) % S, xp = (x + 1) % S;
        const dx = (waterH[y * S + xp] - waterH[y * S + xm]) * 1.45;
        const dy = (waterH[yp * S + x] - waterH[ym * S + x]) * 1.45;
        const vf = pVoronoi(u, v, 14, 131.5);
        const lacy = Math.max(0, Math.min(1, (1.0 - vf.edge * 3.8) * 0.85 + pNoise(u, v, 48, 149.2) * 0.35));
        const o = (y * S + x) * 4;
        waterBuf[o]     = Math.max(0, Math.min(255, Math.round((0.5 + dx) * 255)));
        waterBuf[o + 1] = Math.max(0, Math.min(255, Math.round((0.5 + dy) * 255)));
        waterBuf[o + 2] = Math.max(0, Math.min(255, Math.round(waterH[y * S + x] * 255)));
        waterBuf[o + 3] = Math.max(0, Math.min(255, Math.round(lacy * 255)));
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, null);
    return {
      rock: upload(rockBuf),
      grass: upload(grassBuf),
      dirt: upload(dirtBuf),
      water: upload(waterBuf)
    };
  }

// ============================================================================
  // MAIN 3D GLOBASTRIKE ENGINE
// ============================================================================

  // Helper: rotate vector v around unit axis k by angle (Rodrigues formula, 64-bit precision; optional out avoids GC!)
  function rotateAroundAxis(v, k, ang, out) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const dot = v[0] * k[0] + v[1] * k[1] + v[2] * k[2];
    const cx = k[1] * v[2] - k[2] * v[1];
    const cy = k[2] * v[0] - k[0] * v[2];
    const cz = k[0] * v[1] - k[1] * v[0];
    const omc = 1 - c;
    const rx = v[0] * c + cx * s + k[0] * dot * omc;
    const ry = v[1] * c + cy * s + k[1] * dot * omc;
    const rz = v[2] * c + cz * s + k[2] * dot * omc;
    if (out) { out[0] = rx; out[1] = ry; out[2] = rz; return out; }
    return [rx, ry, rz];
  }

  function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    v[0] /= l; v[1] /= l; v[2] /= l;
    return v;
  }

  function formatShipSpeed(mph) {
    if (mph < 0.25) return '0 mph';
    if (mph < 10) return `${mph.toFixed(1)} mph`;
    if (mph < 10000) return `${Math.round(mph).toLocaleString()} mph`;
    if (mph < 1e6) return `${(mph / 1000).toFixed(1)}k mph`;
    const cFrac = mph / 670616629;
    if (cFrac >= 0.02) return `${cFrac.toFixed(2)}c`;
    return `${(mph / 1e6).toFixed(2)}M mph`;
  }

  function formatAltitude(altUnits, isLanded = false, rBodyKm = R_EARTH_KM) {
    if (isLanded) return '0 ft';
    const miles = Math.max(0, altUnits * rBodyKm * 0.621371);
    if (miles < 0.25) return `${Math.max(1, Math.round(miles * 5280)).toLocaleString()} ft`;
    if (miles < 100) return `${miles.toFixed(1)} mi`;
    return formatSpaceDistMiles(miles);
  }

  function formatSpaceDistMiles(miles) {
    const m = Math.max(0, miles);
    if (m < 0.25) return `${Math.max(1, Math.round(m * 5280)).toLocaleString()} ft`;
    if (m < 100) return `${m.toFixed(1)} mi`;
    if (m < 10000) return `${Math.round(m).toLocaleString()} mi`;
    if (m < 1e6) return `${(m / 1000).toFixed(m < 1e5 ? 1 : 0)}k mi`;
    if (m < 2.5e7) return `${(m / 1e6).toFixed(2)}M mi`;
    return `${(m / 92955807.3).toFixed(2)} AU`;
  }

  // Cube-sphere mapping for 100% camera-invariant 3D prop placement (zero N/S sliding, zero polar distortion!)
  function dirToCubeSphere(x, y, z) {
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    if (ax >= ay && ax >= az) {
      return x > 0 ? { face: 0, u: -z / ax, v: y / ax } : { face: 1, u: z / ax, v: y / ax };
    }
    if (ay >= ax && ay >= az) {
      return y > 0 ? { face: 2, u: x / ay, v: -z / ay } : { face: 3, u: x / ay, v: z / ay };
    }
    return z > 0 ? { face: 4, u: x / az, v: y / az } : { face: 5, u: -x / az, v: y / az };
  }

  const MAX_PARTICLES = IS_MOBILE ? 2400 : 5500;
  const MIN_SURVEY_AGL = 4.78e-8; // ~1.00 ft above terrain / ocean / crater floor!
  const GEAR_EYE_AGL = 1.65e-7;   // ~3.4 ft parked cockpit eye height on landing gear
  const NUM_STARS = 1800;
  const G_EARTH = 0.72; // v_orb = sqrt(0.72) = 0.849 (7.9 km/s), v_esc = sqrt(1.44) = 1.20 (11.2 km/s)

  class GlobaStrike3D {
    constructor(canvas, hudCanvas) {
      this.canvas = canvas;
      this.hudCanvas = hudCanvas;
      this.hudCtx = hudCanvas.getContext('2d');
      this.sound = new SoundEngine();
      // Zero-GC scratch telemetry payload for SoundEngine.updateFlightSynth
      this._soundTelemetry = {
        speedMph: 0, rho: 0, qPa: 0, heat: 0, gLoad: 1,
        pitchRate: 0, yawRate: 0, rollRate: 0, bankRad: 0,
        takeoffSpool: 0, cloudFog: 0, state: 'landed',
        bodyKind: 'terrestrial', baseTempK: 288,
        throttleDelta: 0
      };
      this.shipThrottlePulse = 0;

      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
      if (!gl) {
        const fb = document.getElementById('webglFallback');
        if (fb) fb.classList.remove('hidden');
        throw new Error('WebGL2 unsupported');
      }
      this.gl = gl;
      this.contextLost = false;

      // Active Solar System Body & Per-Body Persistent State Cache (Every world keeps its own craters, damage & sites!)
      this.bodyKey = 'earth';
      this.body = SOLAR_BODIES.earth;
      this.bodyStates = {};
      this.damagedBodyKey = null;
      this._horizonSavedState = null;
      this._navBeaconsCache = null;
      this._navBeaconsKey = '';
      this._compBody = { key: '', name: '', pos: [0, 0, 0], radius: 0.27, color: [0.68, 0.69, 0.72], heat: 0.0 };
      this._frameSil = null;
      this._lastAgl = 0;
      this._lastNad = new Float64Array([0, 1, 0]);
      this.onBodyChange = null;
      this._warpCooldown = 0;
      this.warpLockEnabled = false; // OFF by default — never forces automatic planet jumping!
      this.showPlanetTags = false;  // OFF by default — toggled in Pause Preferences or auto-shown while warpLockEnabled is ON!
      this.shipWarpLockKey = '';
      this.shipWarpLockTimer = 0;
      this.shipSafetyAlert = '';
      // Pre-allocated Zero-GC 5-Phase Continuous Interplanetary Supercruise / Warp Transit State!
      this.warpState = {
        active: false,
        phase: 'idle', // 'idle' | 'slew' | 'depart' | 'cruise' | 'approach' | 'capture'
        t: 0,
        fromKey: 'earth',
        toKey: 'mars',
        targetDir: new Float64Array([0, 0, -1]),
        startFwd: new Float64Array([0, 0, -1]),
        startUp: new Float64Array([0, 1, 0]),
        departOrigin: new Float64Array([0, 0, 2]),
        approachDir: new Float64Array([0, 0, 1]),
        totalDistKm: 0,
        remDistKm: 0,
        streakAmt: 0,
        fovBoostDeg: 0,
        swapped: false,
        flash: 0
      };

      // View & simulation state (Start cleanly on full 360° Globe, zoomed out comfortably on desktop & mobile!)
      this.mode = 'globe';
      this.prevNonSurveyMode = 'globe';
      this.surveyPickMode = false;
      this.spawnBeaconDir = null;
      this.spawnHoverDir = null;
      this.spawnHoverSiteId = null;
      this.spawnSelectedSiteId = null;
      this.spawnAltMiles = 0; // Default to Surface (0 ft, Parked Takeoff!) for the full takeoff-to-space sequence!
      this.impactSites = [];  // Up to 100 deduplicated (>= 10 mi apart) planet impact points offered in Survey landing picker
      this._impactSiteSeq = 0;
      this.paused = false;
      this.timeScale = 1.0;
      this.showShockwaves = true;
      this.showThermal = false;
      this.showTrails = true;
      this.needsRender = true;

      // Orbit camera & interactive Sun direction (responsive zoomed-out framing for desktop & narrow mobile portrait!)
      const initDist = this.getDefaultCamDist('globe');
      this.yaw = 0.72;
      this.pitch = 0.28;
      this.dist = initDist;
      this.targetYaw = 0.72;
      this.targetPitch = 0.28;
      this.targetDist = initDist;
      this.shake = 0;

      this.sunAz = 0.58;
      this.sunEl = 0.42;
      this.sunDir = [0.76, 0.41, 0.50];
      this.updateSunDir();

      // Matrices & cached canvas bounds
      this.projMat = new Float32Array(16);
      this.viewMat = new Float32Array(16);
      this.vpMat   = new Float32Array(16);
      this.camPos  = [0, 0, initDist];
      this.canvasRect = { left: 0, top: 0, width: window.innerWidth || 1, height: window.innerHeight || 1 };

      // Impactor configuration & hover target preview
      this.cfg = { diam: 12000, speed: 20, angle: 55, mat: 'rock', shape: 'sphere', orient: 'headon' };
      this.hoverTarget = null; // { x, y, z } on Earth surface for live reticle + trajectory arc

      // Hybrid Aerospace Survey Craft State (Landed -> Takeoff -> VTOL/Hover -> Atmo Jet -> Orbital Space!)
      this.shipPos = [0.78, 0.42, 0.50]; // initialized properly in initSurveyShip()
      this.shipFwd = [0, 0, -1];
      this.shipVelDir = [0, 0, -1]; // separate true flight-path velocity direction (AoA + FPM!)
      this.shipRight = [1, 0, 0];
      this.shipUp = [0, 1, 0];
      this.shipState = 'landed'; // 'landed' | 'takeoff' | 'hover' | 'atmo' | 'space'
      this.shipSpeedMph = 0;
      this.shipTargetMph = 0;
      this._lastCruiseMph = 240;
      this.shipVtolVel = 0; // vertical VTOL thrust speed (Earth-radii/sec)
      this.shipTakeoffSpool = 0; // 0..1 takeoff thruster spool-up
      this.shipTakeoffT = 0;     // 0..1.85s 3-stage smooth liftoff clock
      this.shipGearCompress = 0; // damped touchdown gear spring compression
      this.shipGearVel = 0;      // damped touchdown gear spring velocity
      this.shipSkimActive = false; // smooth terrain-following skim-orbit hold
      this.shipSkimTimer = 0;
      this.shipFlareActive = false; // auto-flare landing cushion active
      this.shipFov = 54; // dynamic FOV breathing (51 deg parked -> 68 deg pulse boost/reentry!)
      this.shipMachFlash = 0; // brief Prandtl-Glauert transonic vapor ring intensity
      this.shipRollRate = 0;
      this.shipPitchRate = 0;
      this.shipYawRate = 0;
      this.shipAutoLevel = false;
      this.shipHeat = 0;       // 0..1 Sutton-Graves thermal intensity
      this.shipPlasma = 0;     // 0..1 violet-magenta N2+/O2+ mesosphere ionization glow
      this.shipBlackout = false;
      this.shipHullK = 288;
      this.shipQPa = 0;        // dynamic pressure (Pa)
      this.shipGLoad = 1.0;
      this.shipMach = 0;
      this.shipAtmoZone = 'TROPOSPHERE';
      this.shipTrueAltKm = 0;
      this.shipCloudFog = 0;   // 0..1 volumetric cloud-penetration mist!
      this.shipBufPitch = 0;   // angular micro-buffet (replaces world-pos shake -> zero 1-ft clip!)
      this.shipBufRoll = 0;
      this.shipSwayPitch = 0;  // subtle weighted cockpit/viewfinder G-inertia sway!
      this.shipSwayYaw = 0;
      this.shipSwayRoll = 0;
      this.shipSteerDrag = { active: false, dx: 0, dy: 0 };
      // Zero-GC mobile touch flight pad state (#mobileFlightPad)
      this.touchStickX = 0;
      this.touchStickY = 0;
      this.touchRollL = false;
      this.touchRollR = false;
      this.onTouchReset = null;
      // Damped shockwave / touchdown camera jolt (no ground pinball bounce!)
      this.shipBouncePitch = 0;
      this.shipBounceRoll = 0;
      this.shipBounceShake = 0;
      // Pre-allocated zero-GC 64-particle 3D depth-parallax supercruise/slipstream pool
      this._warpParts = [];
      for (let wi = 0; wi < 64; wi++) {
        let wx = (Math.random() * 2 - 1) * 1.55;
        let wy = (Math.random() * 2 - 1) * 1.55;
        if (Math.hypot(wx, wy) < 0.22) { wx += (wx >= 0 ? 0.26 : -0.26); }
        this._warpParts.push({
          x: wx, y: wy,
          z: 0.10 + Math.random() * 1.90,
          tint: Math.random(),
          sz: 0.72 + Math.random() * 0.58
        });
      }
      this._warpPartLastT = 0;
      this.keys = {};
      this.surveyAimTarget = null;
      this.companionHover = false;
      this._compScreen = { x: 0, y: 0, rPx: 0 };
      // Anti-spam Ground/Survey Strike Confirmation & 3-2-1 Countdown State Machine
      this.surveyStrikeState = 'idle'; // 'idle' | 'targeting' | 'armed' | 'countdown' | 'inbound' | 'cooldown'
      this.lockedStrikeTarget = null;
      this.strikeCountdown = 0;
      this.strikeLastTick = 0;
      this.strikeCooldown = 0;
      this.onStrikeStateChange = null;
      this.viewRelMat = new Float32Array(16);
      this.vpRelMat   = new Float32Array(16);
      // Pre-allocated zero-GC 64-bit scratch vectors (Float64Array prevents 25-ft Float32 truncation at 1-ft altitude!)
      this._nad       = new Float64Array(3);
      this._pFwd      = new Float64Array(3);
      this._pCenter   = new Float64Array(3);
      this._pRight    = new Float64Array(3);
      this._pCenter32 = new Float32Array(3);
      this._pCenterLo = new Float32Array(3);
      this._pFwd32    = new Float32Array(3);
      this._pRight32  = new Float32Array(3);
      this._anchorRel = new Float32Array(3);
      this._deckAncRel = new Float32Array(3);
      this._camNad32  = new Float32Array(3);
      this._lookTgt   = [0, 0, 0];
      // 100,000-Instance GPU-Procedural Forest & Boulder Field budget (316^2 = 99,856 desktop / 180^2 = 32,400 mobile)
      this.forestGridN = IS_MOBILE ? 180 : 316;
      this._forestOriginP0 = new Float32Array(3);
      this._forestAxisU    = new Float32Array(3);
      this._forestAxisV    = new Float32Array(3);
      this._forestCenterUV = new Float32Array(2);
      this._forestSnapIdx  = new Float32Array(2);
      this._forestSnapFrac = new Float32Array(2);
      this._forestCamFwd   = new Float32Array(3);
      this._forestCamRight = new Float32Array(3);
      this._forestCamUp    = new Float32Array(3);
      this._velBlur4       = new Float32Array(4); // [vx, vy, vz, blurAmt] for >= 200 mph shader-native motion blur
      this.camExposure     = 1.0;                 // dynamic impact auto-iris exposure [0.62..1.0]
      this._camFwdTmp      = [0, 0, -1];
      this._camUpTmp       = [0, 1, 0];
      this._camRightTmp    = [1, 0, 0];
      this._lastSurf       = null;
      this._biomeCacheStr  = 'TEMPERATE';
      this._biomeCacheTime = -999;
      this._biomeCacheBody = '';
      this._vigGrad        = null;
      this._vigKey         = '';

      // Impacts, projectiles & free-flying disintegrated 3D slabs
      this.impacts = [];
      this.impPosBuf  = new Float32Array(MAX_IMPACTS * 4);
      this.impDataBuf = new Float32Array(MAX_IMPACTS * 4);
      this.impAxisBuf = new Float32Array(MAX_IMPACTS * 4);
      this.projectiles = [];
      this.crowns = []; // Active 3D sculpted water/mud/lava impact splash crowns!
      this.planetChunks = [];
      this.rotMat3 = new Float32Array(9);

      // 3D Particle System (SoA + depth-sort scratch buffer)
      this.pCount = 0;
      this.pX = new Float32Array(MAX_PARTICLES);
      this.pY = new Float32Array(MAX_PARTICLES);
      this.pZ = new Float32Array(MAX_PARTICLES);
      this.vX = new Float32Array(MAX_PARTICLES);
      this.vY = new Float32Array(MAX_PARTICLES);
      this.vZ = new Float32Array(MAX_PARTICLES);
      this.pR = new Float32Array(MAX_PARTICLES);
      this.pG = new Float32Array(MAX_PARTICLES);
      this.pB = new Float32Array(MAX_PARTICLES);
      this.pA = new Float32Array(MAX_PARTICLES);
      this.pSize = new Float32Array(MAX_PARTICLES);
      this.pKind = new Float32Array(MAX_PARTICLES);
      this.pLife = new Float32Array(MAX_PARTICLES);
      this.pMaxLife = new Float32Array(MAX_PARTICLES);
      this.pTemp = new Float32Array(MAX_PARTICLES);
      this.pBuoy = new Float32Array(MAX_PARTICLES);
      this.pSeed = new Float32Array(MAX_PARTICLES);
      this.pOrbitTag = new Uint8Array(MAX_PARTICLES); // 0=suborbital, 1=bound orbit, 2=escaping
      this.alphaIdx = new Int32Array(MAX_PARTICLES);
      this.alphaDepth = new Float32Array(MAX_PARTICLES);
      this.alphaDepthU32 = new Uint32Array(this.alphaDepth.buffer); // IEEE-754 monotonic bit view for O(N) 256-bucket radix sort!
      this._sortCounts = new Int32Array(256);
      this._sortOffsets = new Int32Array(256);
      this._sortBucket = new Uint8Array(MAX_PARTICLES);
      this.gpuParticles = new Float32Array((NUM_STARS + MAX_PARTICLES) * 10);
      this.particlesDirty = true;

      // Telemetry state
      this.simTime = 0;
      this.crustIntact = 100;
      this.oceanLiquid = 100;
      this.atmoHealth = 100;
      this.coreIntegrity = 100;
      this.peakTemp = 5700;
      this.bindingPctTotal = 0;
      this.orbitalCount = 0;
      this.escapedCount = 0;
      this.impactCount = 0;
      this.breakage = 0;
      this.targetBreakage = 0;
      this.disintegrated = false;
      this.disintegrateProg = 0;

      // Handle WebGL context loss/restore cleanly (null stale GPU handles so restore never deletes dead-context VAOs!)
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.earthVao = null;
        this.earthVbo = null;
        this.earthEbo = null;
        this.cloudVao = null;
        this.terrainTex = null;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (this.gl.isContextLost()) return;
        this.contextLost = false;
        this.initGL();
        if (this.gl.isContextLost()) return;
        this.initStars();
        this.rebuildEarthMeshes();
        this.particlesDirty = true;
        this.needsRender = true;
      });

      this.initSurveyShip(false);
      this.initGL();
      this.initStars();
      this.rebuildEarthMeshes();
    }

    getBodyRadiusKm() {
      return (this.body && this.body.radiusKm) || R_EARTH_KM;
    }

    getBodyGravity() {
      return (this.body && this.body.gravity) || G_SURFACE;
    }

    getBodyG() {
      const ratio = (this.getBodyGravity() / G_SURFACE) * (this.getBodyRadiusKm() / R_EARTH_KM);
      return Math.max(0.12, Math.min(8.5, G_EARTH * Math.sqrt(Math.max(0.01, ratio))));
    }

    // Time-dilated hyperbolic gravity for incoming interplanetary impactors (strictly v > v_esc so projectiles
    // curve naturally around high-gravity worlds without ever stalling below escape speed & hitting the wrong side!)
    getProjectileG(visSpd, speedKms = 20) {
      const vEscKms = Math.sqrt(2 * this.getBodyGravity() * this.getBodyRadiusKm() * 1000) / 1000;
      const muRatio = Math.min(0.28, 0.5 * Math.pow(vEscKms / Math.max(vEscKms * 1.35, speedKms || 20), 2));
      return muRatio * visSpd * visSpd;
    }

    getMinSurveyAgl() {
      return Math.max(2.0e-7, MIN_SURVEY_AGL * 4.5 * (R_EARTH_KM / this.getBodyRadiusKm()));
    }

    getGearEyeAgl() {
      return Math.max(1.2e-7, GEAR_EYE_AGL * (R_EARTH_KM / this.getBodyRadiusKm()));
    }

    updateSunDir() {
      const ce = Math.cos(this.sunEl);
      this.sunDir[0] = ce * Math.cos(this.sunAz);
      this.sunDir[1] = Math.sin(this.sunEl);
      this.sunDir[2] = ce * Math.sin(this.sunAz);
      this.needsRender = true;
    }

    initGL() {
      const gl = this.gl;
      if (gl.isContextLost()) return;
      this.progEarth    = createProgram(gl, EARTH_VS, EARTH_FS);
      this.progCloud    = createProgram(gl, CLOUD_VS, CLOUD_FS);
      this.progAtmo     = createProgram(gl, ATMO_VS, ATMO_FS);
      this.progBody     = createProgram(gl, BODY_VS, BODY_FS);
      this.progParticle  = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
      this.progSurvey    = createProgram(gl, SURVEY_VS, SURVEY_FS);
      this.progForest    = createProgram(gl, FOREST_VS, FOREST_FS);
      this.progSky       = createProgram(gl, SKY_VS, SKY_FS);
      this.progCloudDeck = createProgram(gl, CLOUD_DECK_VS, CLOUD_DECK_FS);
      this.progCrown     = createProgram(gl, CROWN_VS, CROWN_FS);
      this.progWall      = createProgram(gl, WALL_VS, WALL_FS);
      this.progRing      = createProgram(gl, RING_VS, RING_FS);
      this.progRockField = createProgram(gl, ROCKFIELD_VS, ROCKFIELD_FS);
      if (gl.isContextLost()) return;
      if (!this.progEarth || !this.progCloud || !this.progAtmo || !this.progBody || !this.progParticle || !this.progSurvey || !this.progForest || !this.progSky || !this.progCloudDeck || !this.progCrown || !this.progWall || !this.progRing || !this.progRockField) {
        throw new Error('WebGL2 shader initialization failed');
      }

      const u = (p, names) => { const o = {}; for (const n of names) o[n] = gl.getUniformLocation(p, n); return o; };
      this.uEarth  = u(this.progEarth, ['uVP', 'uLogC', 'uLogF', 'uCamPos', 'uSunDir', 'uTime', 'uThermal', 'uShowShock', 'uBreakage', 'uCrustDamage', 'uDSCRad', 'uDisintegrate', 'uOceanHealth', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uIsHorizon', 'uBodyId', 'uCoreR', 'uOuterCoreR', 'uCoreColor', 'uAtmoDay', 'uMoonColA', 'uMoonColB', 'uMoonColC', 'uMoonFeat', 'uTargetMarker', 'uTargetActive', 'uImpPos', 'uImpData', 'uImpAxis', 'uImpCount', 'uExposure']);
      this.uCloud  = u(this.progCloud, ['uVP', 'uLogC', 'uLogF', 'uSunDir', 'uTime', 'uThermal', 'uShowShock', 'uCloudAlpha', 'uCloudTint', 'uBodyId', 'uExposure', 'uImpPos', 'uImpData', 'uImpCount']);
      this.uAtmo   = u(this.progAtmo,  ['uVP', 'uLogC', 'uLogF', 'uCamPos', 'uSunDir', 'uThermal', 'uAtmoHealth', 'uAtmoDay', 'uAtmoNight', 'uIsSun', 'uExposure']);
      this.uRing   = u(this.progRing,  ['uVP', 'uLogC', 'uLogF', 'uInnerR', 'uOuterR', 'uTilt', 'uRingCenter', 'uRingScale', 'uSunDir', 'uCamPos', 'uIsUranus', 'uThermal', 'uExposure']);
      this.uRockField = u(this.progRockField, ['uVP', 'uLogC', 'uLogF', 'uFieldMode', 'uInnerR', 'uOuterR', 'uTilt', 'uTime', 'uIsUranus', 'uCamPos', 'uSnapOrigin', 'uSnapFrac', 'uCellStep', 'uSunDir', 'uThermal', 'uExposure']);
      this.uBody   = u(this.progBody,  ['uVP', 'uLogC', 'uLogF', 'uOffset', 'uScaleVec', 'uRot', 'uLumpy', 'uSeed', 'uSunDir', 'uColor', 'uHeat', 'uRelativistic', 'uThermal', 'uEarthExists', 'uCamPos', 'uTrueAltKm', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uAtmoDay', 'uBodyId', 'uBodyMode', 'uMoonColB', 'uMoonColC', 'uMoonFeat', 'uViscous', 'uTime', 'uExposure', 'uStarVis']);
      this.uPart   = u(this.progParticle, ['uVP', 'uLogC', 'uLogF', 'uPointScale', 'uMaxPtScale', 'uTime', 'uSunDir', 'uSunScreen', 'uEarthExists', 'uStarVis', 'uCamNad', 'uCamPos', 'uTrueAltKm', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uAtmoDay', 'uExposure', 'uBodyId']);
      this.uSurvey = u(this.progSurvey, ['uVPRel', 'uLogC', 'uLogF', 'uAnchorRel', 'uAnchorCraterNet', 'uPatchCenter', 'uPatchRight', 'uPatchFwd', 'uCenterHi', 'uCenterLo', 'uBaseSpan', 'uTime', 'uOceanHealth', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uBodyId', 'uAtmoDay', 'uMoonColA', 'uMoonColB', 'uMoonColC', 'uMoonFeat', 'uSunDir', 'uShipAlt', 'uTrueAltKm', 'uInnerAtmo', 'uCloseRelief', 'uPatchBlend', 'uBreakage', 'uCrustDamage', 'uDSCRad', 'uThermal', 'uShowShock', 'uTargetMarker', 'uTargetDelta', 'uTargetActive', 'uImpPos', 'uImpData', 'uImpAxis', 'uImpCount', 'uTexRock', 'uTexGrass', 'uTexDirt', 'uTexWater', 'uExposure', 'uVelBlur']);
      this.uForest = u(this.progForest, ['uVPRel', 'uLogC', 'uLogF', 'uAnchorRel', 'uAnchorCraterNet', 'uPatchCenter', 'uFaceOriginP0', 'uFaceAxisU', 'uFaceAxisV', 'uFaceCenterUV', 'uFaceL0', 'uSnapIdx', 'uSnapFrac', 'uGridStep', 'uGridN', 'uFaceId', 'uCamFwd', 'uCamRight', 'uCamUp', 'uTanHalfFov', 'uAspect', 'uMaxDist', 'uAltFade', 'uBodyRadiusKm', 'uOceanHealth', 'uInnerAtmo', 'uCloseRelief', 'uBreakage', 'uBodyId', 'uMoonColA', 'uMoonColB', 'uMoonFeat', 'uImpPos', 'uImpData', 'uImpAxis', 'uImpCount', 'uSunDir', 'uTrueAltKm', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uThermal', 'uAtmoDay', 'uVelBlur', 'uExposure', 'uTime']);
      this.uSky    = u(this.progSky,    ['uCamFwd', 'uCamRight', 'uCamUp', 'uCamNad', 'uSkyCamR', 'uSkyAltKm', 'uBodyRadiusKm', 'uScaleH', 'uTanHalfFov', 'uAspect', 'uSunDir', 'uAtmoHealth', 'uCloudFog', 'uThermal', 'uAtmoDay', 'uExposure', 'uIsSun']);
      this.uDeck   = u(this.progCloudDeck, ['uVPRel', 'uLogC', 'uLogF', 'uAnchorRel', 'uPatchCenter', 'uPatchRight', 'uPatchFwd', 'uDeckSpan', 'uDeckBaseR', 'uLayerGap', 'uSunDir', 'uTime', 'uDeckAlpha', 'uThermal', 'uCamAbove', 'uBodyId', 'uCloudTint', 'uAtmoDay', 'uExposure', 'uImpPos', 'uImpData', 'uImpCount']);
      this.uCrown  = u(this.progCrown,     ['uVP', 'uLogC', 'uLogF', 'uOrigin', 'uNormal', 'uDown', 'uObliq', 'uBaseR', 'uMaxH', 'uProg', 'uSeed', 'uSunDir', 'uCamPos', 'uKind', 'uHeatLvl', 'uTrueAltKm', 'uAtmoHealth', 'uCloudFog', 'uAtmoParams', 'uThermal', 'uExposure', 'uAtmoDay', 'uMoonColA', 'uMoonColB', 'uBodyId']);
      this.uWall   = u(this.progWall,      ['uVP', 'uLogC', 'uLogF', 'uTargetDir', 'uOriginRel', 'uTargetAxis', 'uStretch', 'uRad', 'uWallH', 'uBaseR', 'uIsHorizon', 'uIsSurvey', 'uTime', 'uArmed', 'uCamPos', 'uExposure']);

      // 3D Planetary Ring VAO (Saturn & Uranus)
      const rGeo = buildRingMesh(96);
      this.ringVao = gl.createVertexArray();
      gl.bindVertexArray(this.ringVao);
      const rvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rvbo);
      gl.bufferData(gl.ARRAY_BUFFER, rGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      const rebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rGeo.indices, gl.STATIC_DRAW);
      this.ringIdxCount = rGeo.indices.length;
      gl.bindVertexArray(null);

      // 3D Instanced Rock Field VAO (Actual 3D Saturn/Uranus Ring Rocks + Close-Up Ring Boulders + 3D Asteroid Belt!)
      const rkGeo = buildTinyRockMesh();
      this.rockFieldVao = gl.createVertexArray();
      gl.bindVertexArray(this.rockFieldVao);
      const rkvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rkvbo);
      gl.bufferData(gl.ARRAY_BUFFER, rkGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      const rkebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rkebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rkGeo.indices, gl.STATIC_DRAW);
      this.rockFieldIdxCount = rkGeo.indices.length;
      gl.bindVertexArray(null);

      // 3D Sculpted Water/Mud/Lava Impact Splash Crown VAO (96 radial segments -> silky-smooth liquid coronet!)
      const crGeo = buildImpactCrownMesh(96, 14);
      this.crownVao = gl.createVertexArray();
      gl.bindVertexArray(this.crownVao);
      const crvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, crvbo);
      gl.bufferData(gl.ARRAY_BUFFER, crGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      const crebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, crebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, crGeo.indices, gl.STATIC_DRAW);
      this.crownIdxCount = crGeo.indices.length;
      gl.bindVertexArray(null);

      // Empty VAO for 1-pass Early-Z fullscreen Rayleigh+Mie Sky-Dome triangle
      this.skyVao = gl.createVertexArray();

      // Dual-Layer Pass-Through Tropospheric Cloud Deck VAO
      const dGeo = buildCloudDeckMesh(24);
      this.deckVao = gl.createVertexArray();
      gl.bindVertexArray(this.deckVao);
      const dvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, dvbo);
      gl.bufferData(gl.ARRAY_BUFFER, dGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      const debo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, debo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, dGeo.indices, gl.STATIC_DRAW);
      this.deckIdxCount = dGeo.indices.length;
      gl.bindVertexArray(null);

      // Tiny 2-Quad Cross-Card VAO for 100,000-Instance GPU-Procedural Forest & Boulder Field (1 draw call!)
      const fGeo = buildForestCardMesh();
      this.forestVao = gl.createVertexArray();
      gl.bindVertexArray(this.forestVao);
      const fvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, fvbo);
      gl.bufferData(gl.ARRAY_BUFFER, fGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
      const febo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, febo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fGeo.indices, gl.STATIC_DRAW);
      this.forestIdxCount = fGeo.indices.length;
      gl.bindVertexArray(null);

      // 7-Ring Concentric CDLOD Spherical Clipmap VAO + 4 Seamless Startup-Baked 256x256 PBR Detail Textures!
      this.terrainTex = buildTerrainDetailTextures(gl);
      const sGeo = buildCDLODClipmapRings(64, 7);
      this.surveyVao = gl.createVertexArray();
      gl.bindVertexArray(this.surveyVao);
      const svbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, svbo);
      gl.bufferData(gl.ARRAY_BUFFER, sGeo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
      const sebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sGeo.indices, gl.STATIC_DRAW);
      this.surveyIdxCount = sGeo.indices.length;
      gl.bindVertexArray(null);

      const atmoGeo = buildSphereShell(1.16, 48, 80);
      this.atmoVao = this.makePosNormVAO(atmoGeo.verts, atmoGeo.indices, gl.UNSIGNED_SHORT);
      this.atmoIdxCount = atmoGeo.indices.length;

      // Dedicated 3D Shape Meshes for Impactors + Layer-Specific Planetary Fragments (Crust Slabs, Faceted Core Shards, Viscous Mantle!)
      const bodyGeo = buildSphereShell(1.0, 24, 32);
      const rodGeo  = buildCylinderMesh(22);
      const cubeGeo = buildCubeMesh();
      const discGeo = buildCylinderMesh(32);
      const slabGeo = buildCrustSlabMesh();
      const coreGeo = buildCoreShardMesh();
      this.bodyVao = this.makePosNormVAO(bodyGeo.verts, bodyGeo.indices, gl.UNSIGNED_SHORT);
      this.bodyIdxCount = bodyGeo.indices.length;
      this.crustSlabVao = this.makePosNormVAO(slabGeo.verts, slabGeo.indices, gl.UNSIGNED_SHORT);
      this.crustSlabIdxCount = slabGeo.indices.length;
      this.coreShardVao = this.makePosNormVAO(coreGeo.verts, coreGeo.indices, gl.UNSIGNED_SHORT);
      this.coreShardIdxCount = coreGeo.indices.length;
      this.shapeMeshes = {
        sphere:   { vao: this.bodyVao, idxCount: bodyGeo.indices.length },
        fragment: { vao: this.coreShardVao, idxCount: coreGeo.indices.length },
        rod:      { vao: this.makePosNormVAO(rodGeo.verts,  rodGeo.indices,  gl.UNSIGNED_SHORT), idxCount: rodGeo.indices.length },
        cube:     { vao: this.makePosNormVAO(cubeGeo.verts, cubeGeo.indices, gl.UNSIGNED_SHORT), idxCount: cubeGeo.indices.length },
        disc:     { vao: this.makePosNormVAO(discGeo.verts, discGeo.indices, gl.UNSIGNED_SHORT), idxCount: discGeo.indices.length }
      };

      this.partVao = gl.createVertexArray();
      gl.bindVertexArray(this.partVao);
      this.partVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.gpuParticles.byteLength, gl.DYNAMIC_DRAW);
      const stride = 10 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 28);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 36);
      gl.bindVertexArray(null);
    }

    makePosNormVAO(verts, indices, idxType) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vbo, ebo, idxType };
    }

    rebuildEarthMeshes() {
      const gl = this.gl;
      if (this.earthVao) { gl.deleteVertexArray(this.earthVao); gl.deleteBuffer(this.earthVbo); gl.deleteBuffer(this.earthEbo); }
      if (this.cloudVao) { gl.deleteVertexArray(this.cloudVao.vao); gl.deleteBuffer(this.cloudVao.vbo); gl.deleteBuffer(this.cloudVao.ebo); }

      const geoMode = this.mode === 'survey' ? 'globe' : this.mode;
      const geo = geoMode === 'horizon' ? buildHorizonGeometry() : buildEarthGeometry(geoMode);
      this.earthVao = gl.createVertexArray();
      gl.bindVertexArray(this.earthVao);
      this.earthVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.earthVbo);
      gl.bufferData(gl.ARRAY_BUFFER, geo.verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
      this.earthEbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.earthEbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
      this.earthIdxCount = geo.indices.length;
      gl.bindVertexArray(null);

      let cGeo;
      if (geoMode === 'horizon') {
        cGeo = buildHorizonCloudSheet();
      } else {
        let phiStart = 0, phiEnd = Math.PI * 2;
        if (geoMode === 'cutaway') { phiStart = Math.PI * 0.5; phiEnd = Math.PI * 2.0; }
        else if (geoMode === 'hemi') { phiStart = Math.PI; phiEnd = Math.PI * 2.0; }
        cGeo = buildSphereShell(1.016, 64, 112, phiStart, phiEnd);
      }
      this.cloudVao = this.makePosNormVAO(cGeo.verts, cGeo.indices, gl.UNSIGNED_SHORT);
      this.cloudIdxCount = cGeo.indices.length;
      this.needsRender = true;
    }

    // ---- Find a scenic sunlit temperate coastal plain facing mountains (ideal for Surface Parked Takeoff!) ----
    findScenicCoastalSpawn() {
      let bestDir = norm3([-0.028, 0.333, 0.943]);
      let bestFwd = null, bestPeak = -99;
      for (let k = 0; k < 360; k++) {
        const a = (k / 360) * Math.PI * 2;
        const b = Math.sin(k * 0.43) * 0.52;
        const cand = norm3([Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)]);
        const sunDot = cand[0] * this.sunDir[0] + cand[1] * this.sunDir[1] + cand[2] * this.sunDir[2];
        if (sunDot < 0.38) continue;
        const h0 = continentHeightCPU(cand[0], cand[1], cand[2]);
        // Pick solid temperate coastal forest/meadow right above sea level so Surface spawn starts solidly parked on land!
        if (h0 < 0.514 || h0 > 0.548) continue;
        let tA = norm3([-cand[2], 0.1, cand[0]]);
        const dA = tA[0] * cand[0] + tA[1] * cand[1] + tA[2] * cand[2];
        tA = norm3([tA[0] - cand[0] * dA, tA[1] - cand[1] * dA, tA[2] - cand[2] * dA]);
        const tB = norm3([
          cand[1] * tA[2] - cand[2] * tA[1],
          cand[2] * tA[0] - cand[0] * tA[2],
          cand[0] * tA[1] - cand[1] * tA[0]
        ]);
        for (let m = 0; m < 8; m++) {
          const ang = (m * Math.PI) / 4;
          const fx = tA[0] * Math.cos(ang) + tB[0] * Math.sin(ang);
          const fy = tA[1] * Math.cos(ang) + tB[1] * Math.sin(ang);
          const fz = tA[2] * Math.cos(ang) + tB[2] * Math.sin(ang);
          const p1 = norm3([cand[0] + fx * 0.025, cand[1] + fy * 0.025, cand[2] + fz * 0.025]);
          const p2 = norm3([cand[0] + fx * 0.068, cand[1] + fy * 0.068, cand[2] + fz * 0.068]);
          const h1 = continentHeightCPU(p1[0], p1[1], p1[2]);
          const h2 = continentHeightCPU(p2[0], p2[1], p2[2]);
          if (h1 > 0.512 && h2 > bestPeak) {
            bestPeak = h2;
            bestDir = cand;
            bestFwd = [fx, fy, fz];
          }
        }
      }
      return { dir: bestDir, fwd: bestFwd };
    }

    // ---- Physical Per-Body Atmosphere + Sutton-Graves Reentry & Solar Coronal Radiative Helper ----
    getAtmoState(shipAgl, surf, speedMph, nad) {
      const b = this.body || SOLAR_BODIES.earth;
      const rBodyKm = this.getBodyRadiusKm();
      const gRatio = this.getBodyGravity() / G_SURFACE;
      const atmoFrac = (this.disintegrated || !b.hasAtmo) ? 0 : Math.max(0, Math.min(1, this.atmoHealth / 100));
      const trueTerrainKm = (surf && b.hasSolidSurface !== false) ? Math.min(8.85 * (rBodyKm / R_EARTH_KM), Math.max(0, surf.elev) * 710.0 * (rBodyKm / R_EARTH_KM)) : 0;
      const trueAltKm = Math.max(0, shipAgl * rBodyKm + trueTerrainKm);
      const speedMps = speedMph * 0.44704;
      const ndl = nad ? (nad[0] * this.sunDir[0] + nad[1] * this.sunDir[1] + nad[2] * this.sunDir[2]) : 0.5;
      const rNorm = Math.max(1.0, 1.0 + shipAgl);

      // 1. Per-Body Physical Atmospheric Density rho(h) [kg/m^3] (strictly 0 on vacuum Moon & Mercury!)
      const rho0 = b.rho0 || 0;
      const scaleH = b.scaleH_km || 0;
      const karmanKm = b.karmanKm || 0;
      let rho = 0;
      if (b.hasAtmo && rho0 > 0 && scaleH > 0 && atmoFrac > 0.001) {
        const cutoffKm = Math.max(165, karmanKm * 1.9);
        if (trueAltKm < cutoffKm) {
          if (b.id === 3) {
            if (trueAltKm <= 50) rho = rho0 * Math.exp(-trueAltKm / 7.6);
            else rho = rho0 * Math.exp(-50 / 7.6) * Math.exp(-(trueAltKm - 50) / 6.5);
          } else {
            rho = rho0 * Math.exp(-trueAltKm / scaleH);
          }
          rho *= atmoFrac;
        }
      }

      // 2. Per-Body Ambient / Radiative Equilibrium Temperature [K]
      let ambK = b.baseTempK || 288.15;
      if (b.kind === 'star') {
        // Inverse-square photosphere/corona radiative equilibrium (~5,778 K at surface -> ~1,800 K at 5 R_sun)
        ambK = Math.max(320, b.baseTempK / Math.sqrt(Math.max(1.0, 2.0 * rNorm - 1.0)));
      } else if (!b.hasAtmo) {
        // Airless vacuum worlds (Mercury 105..700 K, Moon 100..390 K diurnal swing -> orbital equilibrium)
        const surfSwing = b.id === 1
          ? (ndl > 0 ? 180 + 520 * Math.pow(ndl, 0.45) : 105)
          : (ndl > 0 ? 120 + 270 * Math.pow(ndl, 0.45) : 100);
        const orbEq = ndl > 0 ? (b.id === 1 ? 430 : 255) : 135;
        const orbBlend = Math.min(1, trueAltKm / Math.max(120, rBodyKm * 0.35));
        ambK = surfSwing + (orbEq - surfSwing) * orbBlend;
      } else if (b.id === 3) {
        if (trueAltKm < 11)      ambK = 288.15 - 6.5 * trueAltKm;
        else if (trueAltKm < 20) ambK = 216.65;
        else if (trueAltKm < 47) ambK = 216.65 + 2.0 * (trueAltKm - 20);
        else if (trueAltKm < 85) ambK = Math.max(180, 270.65 - 2.4 * (trueAltKm - 47));
        else ambK = ndl > 0 ? 255 : 165;
      } else if (b.id === 2) {
        // Venus 92-bar crushing CO2 greenhouse lapse (737 K surface -> 257 K H2SO4 deck @ 60 km -> 195 K upper)
        if (trueAltKm < 60)       ambK = 737.0 - 8.0 * trueAltKm;
        else if (trueAltKm < 110) ambK = Math.max(185, 257.0 - 1.44 * (trueAltKm - 60));
        else ambK = ndl > 0 ? 315 : 175;
      } else if (b.id === 5) {
        // Mars thin dusty CO2 atmosphere (diurnal surface 175..265 K -> cold stratosphere)
        if (trueAltKm < 55) ambK = Math.max(135, (215 + ndl * 48) - 1.8 * trueAltKm);
        else ambK = ndl > 0 ? 215 : 135;
      } else {
        // Gas & Ice Giants (H2/He/CH4 envelopes: cold cloud tops, warmer deep supercritical pressure!)
        const floorKm = b.flightFloorKm || 80;
        const deepWarm = trueAltKm < floorKm ? (floorKm - trueAltKm) * 2.2 : 0;
        ambK = Math.max(55, (b.baseTempK || 120) - Math.min(45, trueAltKm * 0.25) + deepWarm);
      }

      // 3. Body Speed of Sound, Mach, Dynamic Pressure (q), Gravity-Scaled G-Load & Sutton-Graves Heating
      const soundCoeff = b.soundCoeff || 0;
      const soundMps = (b.hasAtmo && soundCoeff > 0) ? soundCoeff * Math.sqrt(Math.max(55, ambK)) : 0;
      const inContinuum = b.hasAtmo && soundMps > 1 && trueAltKm < Math.max(85, karmanKm * 1.05) && rho > 1e-6;
      const mach = inContinuum ? speedMps / soundMps : 0;
      const qPa = 0.5 * rho * speedMps * speedMps;
      const isSupportedG = (this.shipState === 'landed' || this.shipState === 'hover' || this.shipState === 'takeoff');
      const turnG = (speedMps * Math.hypot(this.shipPitchRate || 0, this.shipYawRate || 0)) / G_SURFACE;
      const gLoad = Math.min(28, (isSupportedG ? (gRatio / (rNorm * rNorm)) : 0.0) + (this.shipAeroBrakeG || 0) + Math.min(2.5, qPa / 180000.0) + turnG);

      const vEff = Math.min(speedMps, 26000);
      const sgK = b.sgK || 1.7415e-4;
      const qDot = (b.hasAtmo && rho > 1e-9) ? sgK * Math.sqrt(rho / 1.5) * vEff * vEff * vEff : 0;
      const hullK = Math.pow(Math.pow(ambK, 4) + qDot / (0.85 * 5.67e-8), 0.25);

      const heatNorm = b.kind === 'star'
        ? Math.min(1.0, Math.max(0.0, (hullK - 1150) / 3600))
        : Math.min(1.0, Math.max(0.0, (hullK - 480) / 1750));

      let plasma = 0;
      if (b.kind === 'star') {
        plasma = rNorm < 1.24 ? Math.min(1.0, Math.max(0, (1.24 - rNorm) / 0.20) * 0.88) : 0;
      } else if (mach > 7.5 && trueAltKm > Math.max(10, scaleH * 2.0) && trueAltKm < Math.max(105, karmanKm * 1.1) && rho > 1e-7) {
        plasma = Math.min(1.0, ((mach - 7.5) / 12.0) * Math.min(1.0, heatNorm * 1.45));
      }
      const blackout = b.hasAtmo && b.kind !== 'star' && trueAltKm >= karmanKm * 0.35 && trueAltKm <= karmanKm * 0.90 && speedMps > 3200 && atmoFrac > 0.1;

      // 4. Authentic Per-Body Atmospheric / Orbital Zone Classification
      let zone;
      const bName = b.name.toUpperCase();
      if (b.kind === 'star') {
        zone = trueAltKm < 28000 ? 'PHOTOSPHERE LIMIT'
          : trueAltKm < 90000 ? 'CHROMOSPHERE'
          : trueAltKm < 420000 ? 'SOLAR CORONA'
          : trueAltKm < 1800000 ? 'INNER HELIOSPHERE'
          : 'DEEP SPACE';
      } else if (!b.hasAtmo) {
        zone = trueAltKm < 5 ? 'VACUUM · SURFACE'
          : trueAltKm < 140 ? (b.id === 4 ? 'LOW LUNAR SPACE' : 'MERCURIAN EXOSPHERE')
          : trueAltKm < Math.max(1600, rBodyKm * 0.85) ? `LOW ${bName} ORBIT`
          : 'DEEP SPACE';
      } else if (b.id === 2) {
        zone = trueAltKm < 45 ? 'SUPERCRITICAL CO₂'
          : trueAltKm < 78 ? 'H₂SO₄ CLOUD DECK'
          : trueAltKm < 145 ? 'UPPER MESOSPHERE'
          : trueAltKm < 250 ? 'VENUSIAN THERMOSPHERE'
          : trueAltKm < 2400 ? 'LOW VENUS ORBIT'
          : 'DEEP SPACE';
      } else if (b.id === 5) {
        zone = trueAltKm < 22 ? 'DUSTY TROPOSPHERE'
          : trueAltKm < 65 ? 'CO₂ STRATOSPHERE'
          : trueAltKm < 125 ? 'MARTIAN EXOSPHERE'
          : trueAltKm < 1800 ? 'LOW MARS ORBIT'
          : 'DEEP SPACE';
      } else if (b.kind === 'gas') {
        zone = trueAltKm < (b.flightFloorKm || 90) * 1.8 ? (b.id === 6 ? 'JOVIAN CLOUD BELT' : 'SATURNIAN CLOUD DECK')
          : trueAltKm < karmanKm ? 'H₂ STRATOSPHERE'
          : trueAltKm < rBodyKm * 0.55 ? `LOW ${bName} ORBIT`
          : 'DEEP SPACE';
      } else if (b.kind === 'ice') {
        zone = trueAltKm < (b.flightFloorKm || 60) * 2.0 ? 'METHANE CLOUD DECK'
          : trueAltKm < karmanKm ? 'CRYO STRATOSPHERE'
          : trueAltKm < rBodyKm * 0.65 ? `LOW ${bName} ORBIT`
          : 'DEEP SPACE';
      } else {
        zone = trueAltKm < 12 ? 'TROPOSPHERE'
          : trueAltKm < 50 ? 'STRATOSPHERE'
          : trueAltKm < 85 ? 'MESOSPHERE'
          : trueAltKm < 160 ? 'THERMOSPHERE'
          : trueAltKm < 2000 ? `LOW ${bName} ORBIT`
          : 'DEEP SPACE';
      }

      return { trueAltKm, rho, ambK, soundMps, mach, inContinuum, qPa, gLoad, qDot, hullK, heatNorm, plasma, blackout, zone, atmoFrac };
    }

    // ---- Evaluate 3D Cloud Density at Craft Position (Strictly gated on body.hasClouds -> ZERO fog on Sun/Moon/Mercury!) ----
    getCloudImmersionAt(shipR, nad) {
      if (this.disintegrated || this.atmoHealth < 5 || !this.body || !this.body.hasClouds) return 0;
      const isNonSolid = this.body.hasSolidSurface === false;
      const rBot = isNonSolid ? 1.0032 : 1.0052;
      const rTop = isNonSolid ? 1.0050 : 1.0072;
      const mid = (rBot + rTop) * 0.5;
      const halfThick = (rTop - rBot) * 0.5 + 0.00045;
      const dR = Math.abs(shipR - mid);
      if (dR >= halfThick) return 0;
      const band = Math.pow(1 - dR / halfThick, 1.5);

      const rot = this.simTime * 0.022;
      const ca = Math.cos(rot), sa = Math.sin(rot);
      const rx = nad[0] * ca - nad[2] * sa;
      const ry = nad[1];
      const rz = nad[0] * sa + nad[2] * ca;
      const w1 = fbm3CPU(rx * 3.0, ry * 3.0 + 2.3, rz * 3.0 + 1.1);
      const c = fbm3CPU(rx * 3.7 + w1 * 0.7, ry * 3.7 + ry * 1.15, rz * 3.7 - w1 * 0.5);
      const dens = Math.max(0, Math.min(1, (c - 0.46) / 0.24));
      const bodyCloudBase = this.body.cloudAlpha || 0.8;
      return band * dens * (this.atmoHealth / 100) * bodyCloudBase;
    }

    // ---- Initialize Hybrid Aerospace Survey Craft (Supports Surface 0-ft Parked Takeoff through Orbit + Non-Solid Cloud/Corona Cruise!) ----
    initSurveyShip(highOrbit = false, dirOverride = null, altMilesOverride = null, targetSite = null) {
      const b = this.body || SOLAR_BODIES.earth;
      const isSolid = b.hasSolidSurface !== false;
      const rBodyKm = this.getBodyRadiusKm();
      if (!targetSite && this.spawnSelectedSiteId != null && this.impactSites.length > 0) {
        const matched = this.impactSites.find(s => s.id === this.spawnSelectedSiteId);
        if (matched && (!dirOverride || Math.hypot(dirOverride[0] - matched.dir[0], dirOverride[1] - matched.dir[1], dirOverride[2] - matched.dir[2]) < 0.02)) {
          targetSite = matched;
        }
      }
      let bestDir, bestFwd = null, lookingAtCrater = false, craterOffAng = 0;
      if (targetSite && targetSite.dir && isSolid) {
        // Offset gently outside the crater rim and orient craft directly toward the impact crater!
        const cDir = norm3([targetSite.dir[0], targetSite.dir[1], targetSite.dir[2]]);
        let tA = norm3([-cDir[2], 0.1, cDir[0]]);
        const dA = tA[0] * cDir[0] + tA[1] * cDir[1] + tA[2] * cDir[2];
        tA = norm3([tA[0] - cDir[0] * dA, tA[1] - cDir[1] * dA, tA[2] - cDir[2] * dA]);
        const tB = norm3([
          cDir[1] * tA[2] - cDir[2] * tA[1],
          cDir[2] * tA[0] - cDir[0] * tA[2],
          cDir[0] * tA[1] - cDir[1] * tA[0]
        ]);
        // Pick a dry/sunlit approach side around the rim when possible
        craterOffAng = Math.min(0.42, Math.max((targetSite.craterRad || 0.00001) * 2.2, 0.000018));
        let pickDir = null, pickScore = -99;
        for (let m = 0; m < 8; m++) {
          const ang = (m * Math.PI) / 4;
          const ox = tA[0] * Math.cos(ang) + tB[0] * Math.sin(ang);
          const oy = tA[1] * Math.cos(ang) + tB[1] * Math.sin(ang);
          const oz = tA[2] * Math.cos(ang) + tB[2] * Math.sin(ang);
          const cand = norm3([cDir[0] + ox * craterOffAng, cDir[1] + oy * craterOffAng, cDir[2] + oz * craterOffAng]);
          const hC = continentHeightCPU(cand[0], cand[1], cand[2]);
          const sunS = cand[0] * this.sunDir[0] + cand[1] * this.sunDir[1] + cand[2] * this.sunDir[2];
          const sc = (b.id === 3 && hC > 0.508 ? 2.0 : 0.0) + sunS * 0.5 + hC;
          if (sc > pickScore) { pickScore = sc; pickDir = cand; }
        }
        bestDir = pickDir || cDir;
        const toX = cDir[0] - bestDir[0], toY = cDir[1] - bestDir[1], toZ = cDir[2] - bestDir[2];
        const dotN = toX * bestDir[0] + toY * bestDir[1] + toZ * bestDir[2];
        const tfx = toX - bestDir[0] * dotN, tfy = toY - bestDir[1] * dotN, tfz = toZ - bestDir[2] * dotN;
        if (Math.hypot(tfx, tfy, tfz) > 1e-9) {
          bestFwd = norm3([tfx, tfy, tfz]);
          lookingAtCrater = true;
        }
      } else if (dirOverride && Number.isFinite(dirOverride[0])) {
        bestDir = norm3([dirOverride[0], dirOverride[1], dirOverride[2]]);
        let tA = norm3([-bestDir[2], 0.1, bestDir[0]]);
        const dA = tA[0] * bestDir[0] + tA[1] * bestDir[1] + tA[2] * bestDir[2];
        tA = norm3([tA[0] - bestDir[0] * dA, tA[1] - bestDir[1] * dA, tA[2] - bestDir[2] * dA]);
        const tB = norm3([
          bestDir[1] * tA[2] - bestDir[2] * tA[1],
          bestDir[2] * tA[0] - bestDir[0] * tA[2],
          bestDir[0] * tA[1] - bestDir[1] * tA[0]
        ]);
        let bestScore = -99;
        for (let m = 0; m < 8; m++) {
          const ang = (m * Math.PI) / 4;
          const fx = tA[0] * Math.cos(ang) + tB[0] * Math.sin(ang);
          const fy = tA[1] * Math.cos(ang) + tB[1] * Math.sin(ang);
          const fz = tA[2] * Math.cos(ang) + tB[2] * Math.sin(ang);
          const pAhead = norm3([bestDir[0] + fx * 0.055, bestDir[1] + fy * 0.055, bestDir[2] + fz * 0.055]);
          const sc = continentHeightCPU(pAhead[0], pAhead[1], pAhead[2]);
          if (sc > bestScore) { bestScore = sc; bestFwd = [fx, fy, fz]; }
        }
      } else {
        const sc = this.findScenicCoastalSpawn();
        bestDir = sc.dir;
        bestFwd = sc.fwd;
      }

      // Elevate Saturn spawns near the ring equator to ~26 deg north above the ring plane so rings sweep dramatically in view!
      if (b.key === 'saturn') {
        const tilt = b.ringTilt || 0.44;
        const nrY = Math.cos(tilt), nrZ = Math.sin(tilt);
        const curElev = bestDir[1] * nrY + bestDir[2] * nrZ;
        if (!dirOverride || Math.abs(curElev) < 0.30) {
          // Project chosen (or sunlit) direction onto Saturn's ring plane, then lift to ~26 deg north latitude!
          const px = !dirOverride ? (this.sunDir[0] * 0.82 - this.sunDir[2] * 0.46) : bestDir[0];
          const py = !dirOverride ? (this.sunDir[1] * 0.65) : bestDir[1];
          const pz = !dirOverride ? (this.sunDir[2] * 0.82 + this.sunDir[0] * 0.46) : bestDir[2];
          const dN = py * nrY + pz * nrZ;
          const hx = px, hy = py - nrY * dN, hz = pz - nrZ * dN;
          const hl = Math.hypot(hx, hy, hz) || 1;
          const cos26 = Math.cos(26 * Math.PI / 180), sin26 = Math.sin(26 * Math.PI / 180);
          bestDir = norm3([
            (hx / hl) * cos26,
            (hy / hl) * cos26 + nrY * sin26,
            (hz / hl) * cos26 + nrZ * sin26
          ]);
          // Aim prograde along the glowing ring arc
          const tangX = nrY * bestDir[2] - nrZ * bestDir[1];
          const tangY = nrZ * bestDir[0];
          const tangZ = -nrY * bestDir[0];
          if (Math.hypot(tangX, tangY, tangZ) > 1e-6) bestFwd = norm3([tangX, tangY, tangZ]);
        }
      }

      let miles = altMilesOverride !== null ? altMilesOverride : (highOrbit ? 800 : this.spawnAltMiles);
      // Never spawn parked on dirt on Gas Giants, Ice Giants, or the Sun!
      if (!isSolid) {
        const minMiles = b.kind === 'star'
          ? Math.max(26000, (b.flightFloorKm || 1800) * 14.0 / 1.60934)
          : Math.max(95, (b.flightFloorKm || 85) * 1.45 / 1.60934);
        if (miles < minMiles) miles = minMiles;
      }
      this.shipInnerAtmo = isSolid ? smoothstepCPU(18.0, 7.5, miles * 1.60934) : 0;
      this.shipCloseRelief = isSolid ? smoothstepCPU(2.5, 0.08, miles * 1.60934) : 0;
      this.shipTakeoffAuto = 0;
      this.shipTakeoffT = 0;
      this.shipGearVel = 0;
      this.shipSkimActive = false;
      this.shipSkimTimer = 0;
      this.shipFlareActive = false;
      this.shipCaptureActive = false;
      this.shipSafetyAlert = '';
      const surf = this.getTerrainAndCraterAt(bestDir[0], bestDir[1], bestDir[2]);
      const isSurfaceSpawn = isSolid && miles <= 0.01;
      const isLandHere = isSolid && (b.id !== 3 || surf.baseH > surf.seaLevel);

      let altUnits;
      if (isSurfaceSpawn) {
        altUnits = isLandHere ? this.getGearEyeAgl() : Math.max(2.5e-6, 0.0000025 * (R_EARTH_KM / rBodyKm)); // Parked on land gear OR hovering ~50 ft above water!
      } else if (!isSolid) {
        const minFloorUnits = b.kind === 'star' ? 0.068 : 0.0052;
        altUnits = Math.max(minFloorUnits, (miles * 1.60934) / rBodyKm);
      } else {
        altUnits = Math.max(0.00025, (miles * 1.60934) / rBodyKm);
      }

      const r = surf.radius + altUnits;
      this.shipPos = [bestDir[0] * r, bestDir[1] * r, bestDir[2] * r];
      this.shipUp = [bestDir[0], bestDir[1], bestDir[2]];
      let f = bestFwd ? norm3(bestFwd) : norm3([-bestDir[2], 0.1, bestDir[0]]);
      const df = f[0] * this.shipUp[0] + f[1] * this.shipUp[1] + f[2] * this.shipUp[2];
      f = norm3([f[0] - this.shipUp[0] * df, f[1] - this.shipUp[1] * df, f[2] - this.shipUp[2] * df]);
      this.shipRight = norm3([
        f[1] * this.shipUp[2] - f[2] * this.shipUp[1],
        f[2] * this.shipUp[0] - f[0] * this.shipUp[2],
        f[0] * this.shipUp[1] - f[1] * this.shipUp[0]
      ]);

      let pitchInit = isSurfaceSpawn ? 0.025 : (!isSolid ? -0.05 : (miles > 200 ? -0.26 : (miles < 3 ? -0.04 : -0.11)));
      if (lookingAtCrater) {
        pitchInit = isSurfaceSpawn ? -0.015 : Math.max(-0.42, Math.min(-0.05, -Math.atan2(altUnits, Math.max(1e-5, craterOffAng))));
      }
      this.shipFwd = norm3(rotateAroundAxis(f, this.shipRight, pitchInit));
      this.shipUp  = norm3(rotateAroundAxis(this.shipUp, this.shipRight, pitchInit));
      this.shipVelDir = [this.shipFwd[0], this.shipFwd[1], this.shipFwd[2]];

      const vOrbSpawnMph = Math.sqrt(this.getBodyGravity() * rBodyKm * 1000) * 2.236936;
      if (isSurfaceSpawn) {
        this.shipState = isLandHere ? 'landed' : 'hover';
        this.shipTargetMph = 0;
        this.shipSpeedMph = 0;
        this.shipFov = 49;
      } else if (!isSolid) {
        this.shipState = (b.kind === 'star' || miles * 1.60934 >= (b.karmanKm || 300)) ? 'space' : 'atmo';
        const cruiseMph = b.kind === 'star' ? 28000 : Math.max(1200, Math.min(8500, vOrbSpawnMph * 0.22));
        this.shipTargetMph = cruiseMph;
        this.shipSpeedMph = cruiseMph;
        this.shipFov = 48;
      } else if (!b.hasAtmo) {
        this.shipState = miles < 1.5 ? 'hover' : 'space';
        const vacMph = miles > 100 ? Math.max(550, Math.min(42000, vOrbSpawnMph * 0.85)) : (miles < 3 ? 280 : Math.max(420, Math.min(1800, vOrbSpawnMph * 0.35)));
        this.shipTargetMph = vacMph;
        this.shipSpeedMph = vacMph;
        this.shipFov = miles > 100 ? 47 : 51;
      } else if (miles > 200) {
        this.shipState = 'space';
        const orbMph = Math.max(600, Math.min(42000, vOrbSpawnMph * 0.85));
        this.shipTargetMph = orbMph;
        this.shipSpeedMph = orbMph;
        this.shipFov = 46.5;
      } else if (miles < 3) {
        this.shipState = 'atmo';
        this.shipTargetMph = 360;
        this.shipSpeedMph = 360;
        this.shipFov = 51.5;
      } else {
        this.shipState = 'atmo';
        this.shipTargetMph = 1024;
        this.shipSpeedMph = 1024;
        this.shipFov = 50.5;
      }

      this.shipVtolVel = 0;
      this.shipTakeoffSpool = 0;
      this.shipTakeoffT = 0;
      this.shipGearCompress = 0;
      this.shipGearVel = 0;
      this.shipMassLockActive = false;
      this.shipAeroLimitActive = false;
      this.shipAeroBrakeG = 0;
      this.shipTerrainWarn = false;
      this.shipRepulsorFlash = 0;
      this.shipRepulsorTimer = 0;
      this.shipFlareActive = false;
      this.shipMachFlash = 0;
      this.shipRollRate = this.shipPitchRate = this.shipYawRate = 0;
      this.shipBouncePitch = this.shipBounceRoll = this.shipBounceShake = 0;
      this.shipHeat = 0;
      this.shipPlasma = 0;
      this.shipBlackout = false;
      this.shipCloudFog = 0;
      this.shipBlastFlash = 0; // blinding white-gold thermal flash on nearby ground strike
      this.shipBlastDust = 0;  // engulfing pyroclastic whiteout cloud (stays until settled or flown out of!)
      this.shipThrottlePulse = 0;
      this.sound.resetFlightState(this.shipSpeedMph);
    }

    // ---- 100,000-Instance GPU-Procedural Forest & Boulder Field (1 Draw Call, ZERO JS Loop, ZERO Buffer Uploads!) ----
    renderSurveyForest(nad, shipAgl, totalSpan, logC, logF, trueAltKm, cloudFog, anchorRel, anchorCraterNet, camFwdV, camRightV, camUpV, tanHalfFov, aspect) {
      const bId = this.body ? this.body.id : 3;
      if (bId === 0 || (bId >= 6 && bId <= 9)) return;
      const rBodyKm = this.getBodyRadiusKm();
      const altScale = R_EARTH_KM / rBodyKm;
      // Physical visibility cutoff (~9-24 km on Earth; scales by R_EARTH_KM / rBodyKm on Moon/Mars/Mercury/Venus!)
      const altFade = 1.0 - smoothstepCPU(0.0014 * altScale, 0.0038 * altScale, shipAgl);
      if (altFade < 0.015) return;

      const gl = this.gl;
      const cs = dirToCubeSphere(nad[0], nad[1], nad[2]);
      const face = cs.face;
      const u0 = cs.u, v0 = cs.v;
      // World-locked ~46m cell spacing on Earth (scales cleanly by R_EARTH_KM / rBodyKm on Moon/Mars/Mercury/Venus)
      const step = 0.0000072 * (R_EARTH_KM / rBodyKm);
      const iu0 = Math.round(u0 / step);
      const iv0 = Math.round(v0 / step);
      const fracU = iu0 * step - u0;
      const fracV = iv0 * step - v0;
      const L0 = Math.hypot(1.0, u0, v0);

      const p0 = this._forestOriginP0;
      const axU = this._forestAxisU;
      const axV = this._forestAxisV;
      if (face === 0)      { p0[0] =  1; p0[1] =  v0; p0[2] = -u0; axU[0] =  0; axU[1] = 0; axU[2] = -1; axV[0] = 0; axV[1] = 1; axV[2] =  0; }
      else if (face === 1) { p0[0] = -1; p0[1] =  v0; p0[2] =  u0; axU[0] =  0; axU[1] = 0; axU[2] =  1; axV[0] = 0; axV[1] = 1; axV[2] =  0; }
      else if (face === 2) { p0[0] = u0; p0[1] =   1; p0[2] = -v0; axU[0] =  1; axU[1] = 0; axU[2] =  0; axV[0] = 0; axV[1] = 0; axV[2] = -1; }
      else if (face === 3) { p0[0] = u0; p0[1] =  -1; p0[2] =  v0; axU[0] =  1; axU[1] = 0; axU[2] =  0; axV[0] = 0; axV[1] = 0; axV[2] =  1; }
      else if (face === 4) { p0[0] = u0; p0[1] =  v0; p0[2] =   1; axU[0] =  1; axU[1] = 0; axU[2] =  0; axV[0] = 0; axV[1] = 1; axV[2] =  0; }
      else                 { p0[0] = -u0; p0[1] = v0; p0[2] =  -1; axU[0] = -1; axU[1] = 0; axU[2] =  0; axV[0] = 0; axV[1] = 1; axV[2] =  0; }

      this._forestCenterUV[0] = u0;    this._forestCenterUV[1] = v0;
      this._forestSnapFrac[0] = fracU; this._forestSnapFrac[1] = fracV;
      this._forestCamFwd[0]   = camFwdV[0];   this._forestCamFwd[1]   = camFwdV[1];   this._forestCamFwd[2]   = camFwdV[2];
      this._forestCamRight[0] = camRightV[0]; this._forestCamRight[1] = camRightV[1]; this._forestCamRight[2] = camRightV[2];
      this._forestCamUp[0]    = camUpV[0];    this._forestCamUp[1]    = camUpV[1];    this._forestCamUp[2]    = camUpV[2];

      const gridN = IS_MOBILE
        ? (shipAgl > 0.00025 ? 136 : 172)
        : (shipAgl > 0.00025 ? 200 : 280);
      const halfN = gridN >> 1;
      // Radial outer limit strictly inscribed inside the snapped square grid even at cube-sphere corners!
      const maxDist = Math.min(totalSpan * 0.92, (halfN * step * 0.94) / L0);

      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.progForest);
      gl.uniformMatrix4fv(this.uForest.uVPRel, false, this.vpRelMat);
      gl.uniform1f(this.uForest.uLogC, logC);
      gl.uniform1f(this.uForest.uLogF, logF);
      gl.uniform3fv(this.uForest.uAnchorRel, anchorRel);
      gl.uniform1f(this.uForest.uAnchorCraterNet, anchorCraterNet);
      gl.uniform3fv(this.uForest.uPatchCenter, this._pCenter32);
      gl.uniform3fv(this.uForest.uFaceOriginP0, p0);
      gl.uniform3fv(this.uForest.uFaceAxisU, axU);
      gl.uniform3fv(this.uForest.uFaceAxisV, axV);
      gl.uniform2fv(this.uForest.uFaceCenterUV, this._forestCenterUV);
      gl.uniform1f(this.uForest.uFaceL0, L0);
      gl.uniform2i(this.uForest.uSnapIdx, iu0 | 0, iv0 | 0);
      gl.uniform2fv(this.uForest.uSnapFrac, this._forestSnapFrac);
      gl.uniform1f(this.uForest.uGridStep, step);
      gl.uniform1i(this.uForest.uGridN, gridN);
      gl.uniform1i(this.uForest.uFaceId, face);
      gl.uniform3fv(this.uForest.uCamFwd, this._forestCamFwd);
      gl.uniform3fv(this.uForest.uCamRight, this._forestCamRight);
      gl.uniform3fv(this.uForest.uCamUp, this._forestCamUp);
      gl.uniform1f(this.uForest.uTanHalfFov, tanHalfFov);
      gl.uniform1f(this.uForest.uAspect, aspect);
      gl.uniform1f(this.uForest.uMaxDist, maxDist);
      gl.uniform1f(this.uForest.uAltFade, altFade);
      gl.uniform1f(this.uForest.uBodyRadiusKm, rBodyKm);
      gl.uniform1f(this.uForest.uOceanHealth, this.oceanLiquid / 100.0);
      gl.uniform1f(this.uForest.uInnerAtmo, this.shipInnerAtmo || 0.0);
      gl.uniform1f(this.uForest.uCloseRelief, this.shipCloseRelief || 0.0);
      gl.uniform1f(this.uForest.uBreakage, this.breakage);
      gl.uniform1i(this.uForest.uBodyId, bId);
      const mbF = this.body || SOLAR_BODIES.earth;
      gl.uniform3fv(this.uForest.uMoonColA, mbF.surfColA || DEFAULT_ATMO_DAY);
      gl.uniform3fv(this.uForest.uMoonColB, mbF.surfColB || DEFAULT_ATMO_DAY);
      gl.uniform4fv(this.uForest.uMoonFeat, mbF.surfFeat || [0, 0, 0, 0]);
      if (this.impacts.length > 0) {
        gl.uniform4fv(this.uForest.uImpPos, this.impPosBuf);
        gl.uniform4fv(this.uForest.uImpData, this.impDataBuf);
        gl.uniform4fv(this.uForest.uImpAxis, this.impAxisBuf);
      }
      gl.uniform1i(this.uForest.uImpCount, this.impacts.length);
      gl.uniform3fv(this.uForest.uSunDir, this.sunDir);
      gl.uniform1f(this.uForest.uTrueAltKm, trueAltKm);
      gl.uniform1f(this.uForest.uAtmoHealth, this.atmoHealth / 100.0);
      gl.uniform1f(this.uForest.uCloudFog, cloudFog);
      gl.uniform3f(this.uForest.uAtmoParams, trueAltKm, rBodyKm, (mbF.hasAtmo ? (mbF.scaleH_km || 7.6) : 0.0));
      gl.uniform1f(this.uForest.uThermal, this.showThermal ? 1.0 : 0.0);
      gl.uniform3fv(this.uForest.uAtmoDay, (this.body && this.body.atmoDay) || DEFAULT_ATMO_DAY);
      gl.uniform4fv(this.uForest.uVelBlur, this._velBlur4);
      gl.uniform1f(this.uForest.uExposure, this.camExposure);
      gl.uniform1f(this.uForest.uTime, this.simTime);

      gl.bindVertexArray(this.forestVao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.forestIdxCount, gl.UNSIGNED_SHORT, 0, gridN * gridN);
      gl.bindVertexArray(null);
    }

    // Crisp musical/sqrt(2) tap throttle steps + full 0 mph stop!
    throttleStepUp() {
      if (this.shipTargetMph < 1) this.shipTargetMph = 15;
      else if (this.shipTargetMph < 45) this.shipTargetMph = Math.min(60, this.shipTargetMph + 15);
      else this.shipTargetMph = Math.min(134217728, this.shipTargetMph * 1.5);
      this.shipThrottlePulse = Math.min(1.0, Math.max(0.58, this.shipThrottlePulse + 0.65));
      this.needsRender = true;
    }

    throttleStepDown() {
      const hadSpd = this.shipSpeedMph > 1.5 || this.shipTargetMph > 1.5;
      if (this.shipTargetMph <= 15) this.shipTargetMph = 0;
      else if (this.shipTargetMph <= 60) this.shipTargetMph = Math.max(0, this.shipTargetMph - 15);
      else this.shipTargetMph = Math.max(0, this.shipTargetMph / 1.5);
      if (hadSpd) this.shipThrottlePulse = Math.max(-1.0, Math.min(-0.58, this.shipThrottlePulse - 0.65));
      this.needsRender = true;
    }

    throttleDouble() { this.throttleStepUp(); }
    throttleHalve()  { this.throttleStepDown(); }

    engageAirbrakeStop() {
      if (this.shipTargetMph > 10) {
        this._lastCruiseMph = Math.max(120, Math.min(20000, this.shipTargetMph));
      }
      if (this.shipSpeedMph > 1.5 || this.shipTargetMph > 1.5) this.shipThrottlePulse = -1.0;
      this.shipTargetMph = 0;
      this.needsRender = true;
    }

    resumeFlightCruise() {
      if (this.shipState === 'landed') {
        this.initiateTakeOff();
        return;
      }
      this.shipTargetMph = this._lastCruiseMph || 240;
      this.shipThrottlePulse = 0.7;
      this.needsRender = true;
    }

    // One-click / Space 3-stage smooth VTOL Take Off from parked surface stance!
    initiateTakeOff() {
      if (this.shipState !== 'landed') return;
      this.shipTakeoffT = 0.001;
      this.shipTakeoffAuto = 1.85;
      this.shipTakeoffSpool = Math.max(this.shipTakeoffSpool, 0.12);
      this.shipGearCompress = Math.max(this.shipGearCompress, 0.35);
      this.shipGearVel = 0;
      this.shipState = 'takeoff';
      this.shipVtolVel = 0; // smooth cubic climb starts after 0.35s spool-up (zero pop!)
      this.sound.playTakeoffIgnition();
      this.needsRender = true;
    }

    // Shared exact macro surface + ridged mountains + Inner-Atmosphere 3D hills/rivers + directional crater bowl (matches SURVEY_VS 1:1!)
    getTerrainAndCraterAt(nx, ny, nz) {
      const bId = this.body ? this.body.id : 3;
      const isSolid = (bId >= 1 && bId <= 5) || bId >= 10;
      const isEarth = bId === 3;
      const seaLevel = isEarth ? (0.505 - (1.0 - this.oceanLiquid / 100) * 0.24) : 0.505;
      let baseH = 0.5, elev = 0, loc = { localH: 0, riverMask: 1, rv: 1 };
      if (isSolid) {
        baseH = continentHeightCPU(nx, ny, nz);
        const mMask = Math.max(0, Math.min(1, (baseH - seaLevel) / 0.09));
        const mSmooth = mMask * mMask * (3 - 2 * mMask);
        const mRidgeSq = ridgedMountainCPU(nx, ny, nz);
        const innerAtmo = this.mode === 'survey' ? (this.shipInnerAtmo || 0) : 0;
        const closeRel  = this.mode === 'survey' ? (this.shipCloseRelief || 0) : 0;
        loc = evalInnerReliefCPU(nx, ny, nz, baseH, seaLevel, mRidgeSq, innerAtmo, closeRel, isEarth);
        elev = Math.max(0, (baseH - seaLevel) * 0.0072) + mSmooth * mRidgeSq * 0.0024 + loc.localH;
      }
      let craterD = 0, craterR = 0;
      const isBrittleCPU = (bId === 1 || bId === 4 || bId >= 10);
      const dscRCPU = Math.max(0.0002, ((this.body && this.body.dSC_m) ? this.body.dSC_m : 3200) / 2000 / this.getBodyRadiusKm());
      if (isSolid) for (let i = 0; i < this.impacts.length; i++) {
        const im = this.impacts[i];
        if (im.stretch < 0) continue;
        const cRad = im.craterRad, cDepth = im.craterDepth;
        if (cRad <= 1e-7 || cDepth <= 1e-7) continue;
        const age = im.age || 0.01;
        // Exact 1:1 mirror of SURVEY_VS critically-damped crater excavation & dSC central peak -> ZERO CPU/GPU anchor beat!
        const tExc = Math.max(0.42, Math.min(1.15, 0.42 + cRad * 1.15));
        const uE = Math.max(0, Math.min(1, age / tExc));
        const curRad = cRad * (0.16 + 0.84 * (1 - Math.pow(1 - uE, 2.6)));
        const ringT = Math.max(0, age - tExc * 0.65);
        const ringFreq = Math.max(3.0, Math.min(12.0, 10.5 / Math.sqrt(Math.max(0.001, cRad * 25.0))));
        const ringAmp = isBrittleCPU ? 0.012 : 0.028;
        const ring = age > tExc * 0.65 ? Math.sin(ringT * ringFreq) * Math.exp(-ringT * 5.2) * ringAmp : 0;
        const curDepth = cDepth * Math.max(0, (1 - Math.pow(1 - uE, 2.4)) + Math.sin(uE * Math.PI) * 0.08 + ring);
        const rimT0 = Math.max(0, Math.min(1, (uE - 0.04) / 0.68));
        const rimAnim = rimT0 * rimT0 * (3 - 2 * rimT0) * (1 + 0.10 * Math.sin(uE * Math.PI) + ring * 0.2);

        const stretch = im.stretch || 1.0;
        const isEarthOceanCPU = isEarth && baseH <= seaLevel;
        const maxAng = curRad * stretch * (isEarthOceanCPU ? 1.85 : 1.48);
        const ch = Math.hypot(nx - im.nx, ny - im.ny, nz - im.nz);
        const ang = 2.0 * Math.asin(Math.min(1, ch * 0.5));
        if (ang > maxAng) continue;
        const cosA = nx * im.nx + ny * im.ny + nz * im.nz;
        let effAng = ang;
        if (stretch > 1.04 && ang > 0.0001) {
          const tx = nx - im.nx * cosA, ty = ny - im.ny * cosA, tz = nz - im.nz * cosA;
          const tl = Math.hypot(tx, ty, tz);
          if (tl > 0.0001) {
            const along = (tx * im.axX + ty * im.axY + tz * im.axZ) / tl;
            const perp2 = Math.max(0, 1 - along * along);
            effAng = ang * Math.sqrt((along * along) / (stretch * stretch) + perp2 * (stretch * 0.72));
          }
        }
        if (isEarthOceanCPU) {
          const oceanHFrac = Math.max(0.04, Math.min(1.0, this.oceanLiquid / 100.0));
          const rCavMax = curRad * 1.28;
          const tHold = Math.max(0.35, Math.min(3.2, 0.35 + cRad * 32.0));
          const cBore = 3.14e-5 * Math.sqrt(oceanHFrac);
          const refillFrac = Math.max(0, Math.min(1, (cBore * Math.max(0, age - tHold)) / Math.max(1e-7, rCavMax)));
          const dryFloor = smoothstepCPU(0.42, 0.12, this.oceanLiquid / 100.0);
          const activeCavFrac = Math.max(dryFloor, 1.0 - refillFrac);
          const rCav = rCavMax * activeCavFrac;
          const cavVis = smoothstepCPU(0.0, 0.08, activeCavFrac);
          if (rCav > 1e-7 && effAng < rCav) {
            const tc = effAng / rCav;
            const cavDepth = Math.max(curDepth, 0.00063 * smoothstepCPU(0.0002, 0.0018, cRad));
            craterD += (1 - tc * tc) * cavDepth * cavVis;
          } else if (rCav > 1e-7 && effAng < rCav * 1.42) {
            const tr = (effAng - rCav) / Math.max(1e-7, rCav * 0.42);
            const boreH = Math.sin((1 - tr) * Math.PI) * Math.min(0.0016, Math.max(cDepth * 0.30, curRad * 0.08)) * rimAnim * cavVis;
            craterR = Math.max(craterR, boreH);
          }
        } else if (effAng < curRad) {
          const t = effAng / curRad;
          const bowl = (1 - t * t) * (1 - t * t) * curDepth;
          const p0 = Math.max(0, Math.min(1, (age / tExc - 0.55) / 0.80));
          const peakProg = p0 * p0 * (3 - 2 * p0);
          const cm0 = Math.max(0, Math.min(1, (cRad - dscRCPU * 1.2) / (dscRCPU * 2.3)));
          const complexM = cm0 * cm0 * (3 - 2 * cm0);
          const rm0 = Math.max(0, Math.min(1, (cRad - dscRCPU * 10.0) / (dscRCPU * 12.0)));
          const ringMorph = rm0 * rm0 * (3 - 2 * rm0);
          const ps0 = Math.max(0, Math.min(1, t / 0.36));
          const cPeak = Math.pow(1 - ps0 * ps0 * (3 - 2 * ps0), 2);
          const pRing = Math.exp(-Math.pow((t - 0.42) / 0.10, 2));
          const peakLift = peakProg * (cPeak + (pRing * 0.85 + cPeak * 0.22 - cPeak) * ringMorph) * cDepth * 0.34 * complexM;
          craterD += Math.max(0, bowl - peakLift);
        } else if (effAng < curRad * 1.48) {
          const t = (effAng - curRad) / (curRad * 0.48);
          craterR = Math.max(craterR, Math.sin((1 - t) * Math.PI) * cDepth * 0.28 * rimAnim);
        }
      }
      craterD = Math.min(0.72, craterD);
      const radius = Math.max(0.24, 1.0 + elev + craterR - craterD);
      return { radius, elev, localH: loc.localH, riverMask: loc.riverMask, rv: loc.rv, craterD, craterR, baseH, seaLevel };
    }

    getShipBiome(dir) {
      if (this.disintegrated) return 'Debris Void';
      const surf = this.getTerrainAndCraterAt(dir[0], dir[1], dir[2]);
      let overExitCrater = false;
      if (this.impacts && this.impacts.length > 0) {
        for (let i = 0; i < this.impacts.length; i++) {
          const im = this.impacts[i];
          if (!im.isExit || im.stretch < 0) continue;
          const ch = Math.hypot(dir[0] - im.nx, dir[1] - im.ny, dir[2] - im.nz);
          const ang = 2.0 * Math.asin(Math.min(1, ch * 0.5));
          if (ang <= Math.max(im.craterRad * 1.08, 1.5e-6)) { overExitCrater = true; break; }
        }
      }
      if (surf.craterD > 1e-6) {
        if (overExitCrater) return surf.craterD > 0.30 ? 'Molten Exit Crater' : 'Exit Crater';
        return surf.craterD > 0.30 ? 'Molten Crater' : 'Impact Crater';
      }
      if (this.impactSites && this.impactSites.length > 0) {
        for (let i = 0; i < this.impactSites.length; i++) {
          const s = this.impactSites[i];
          if (s.isAirburst) continue;
          const d = s.dir;
          const ch = Math.hypot(dir[0] - d[0], dir[1] - d[1], dir[2] - d[2]);
          const ang = 2.0 * Math.asin(Math.min(1, ch * 0.5));
          if (ang <= Math.max(s.craterRad * 1.05, 1.5e-6)) return s.isExit ? 'Exit Crater' : 'Impact Crater';
        }
      }
      const bId = this.body ? this.body.id : 3;
      if (bId !== 3) {
        const latAbs = Math.abs(dir[1]);
        if (bId === 0) return 'Solar Photosphere';
        if (bId === 1) return surf.baseH > 0.52 ? 'Mercurian Highlands' : 'Mercurian Basin';
        if (bId === 2) return surf.baseH > 0.54 ? 'Volcanic Highlands' : 'Cytherean Plains';
        if (bId === 4) return surf.baseH > 0.54 ? 'Lunar Highlands' : 'Lunar Mare';
        if (bId === 5) return latAbs > 0.85 ? 'Martian Polar Cap' : (surf.baseH > 0.52 ? 'Martian Highlands' : 'Rust Basin');
        if (bId === 6) return 'Jovian Cloud Belt';
        if (bId === 7) return 'Saturnian Cloud Deck';
        if (bId === 8) return 'Uranian Methane Haze';
        if (bId === 9) return 'Neptunian Storm Band';
        const bn = this.body ? this.body.name : 'Moon';
        if (this.body && this.body.key === 'titan') return surf.baseH < 0.41 ? 'Methane Sea' : 'Titan Dunes';
        if (this.body && this.body.key === 'io') return 'Sulfur Volcanic Plains';
        if (this.body && this.body.isIcy) return surf.baseH > 0.54 ? `${bn} Ice Highlands` : `${bn} Cryo-Plains`;
        return surf.baseH > 0.54 ? `${bn} Highlands` : `${bn} Crater Basin`;
      }
      const h = surf.baseH, seaLevel = surf.seaLevel;
      if (h <= seaLevel) return (seaLevel - h) < 0.012 ? 'Coastal Surf' : 'Ocean';
      if (this.shipInnerAtmo > 0.15 && surf.rv < 0.014 && Math.abs(dir[1]) < 0.78) return 'River Valley';
      const elev = h - seaLevel;
      const elevN = Math.min(1, elev / 0.18 + Math.min(0.55, (surf.localH || 0) * 1450) * 0.42);
      const latAbs = Math.abs(dir[1]);
      if (latAbs > 0.80 || elevN > 0.78) return 'Glacial Ice';
      if (elevN < 0.03) return 'Shoreline Sand';
      const cityVal = fbm3CPU(dir[0] * 26.0 + 3.1, dir[1] * 26.0 + 3.1, dir[2] * 26.0 + 3.1);
      if (cityVal > 0.57 && elevN < 0.34 && latAbs < 0.70 && this.breakage < 0.45) return 'Metropolis';
      const nMacro = fbm3CPU(dir[0] * 9.5 - 1.4, dir[1] * 9.5 + 2.1, dir[2] * 9.5 + 0.7);
      if (elevN > 0.46) return 'Alpine Peaks';
      if (nMacro > 0.54 && elevN > 0.14) return 'Rocky Wastes';
      if (latAbs < 0.44 && nMacro > 0.52) return 'Arid Desert';
      return 'Forest';
    }

    initStars() {
      // Astronomical Power-Law Starfield + Subtle Tilted Milky Way Galactic Plane + Planckian Spectral Colors!
      const dprScale = Math.min(IS_MOBILE ? 1.25 : 1.5, window.devicePixelRatio || 1);
      const tiltA = 0.96, cT = Math.cos(tiltA), sT = Math.sin(tiltA);
      const tiltB = 0.42, cB = Math.cos(tiltB), sB = Math.sin(tiltB);
      for (let i = 0; i < NUM_STARS; i++) {
        let sx, sy, sz;
        const inGalacticBand = i < NUM_STARS * 0.36;
        if (inGalacticBand) {
          // Gaussian-concentrated galactic plane (Milky Way star belt!)
          const gLat = ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 0.52;
          const gLon = Math.random() * Math.PI * 2;
          const cl = Math.cos(gLat);
          const x0 = cl * Math.cos(gLon), y0 = Math.sin(gLat), z0 = cl * Math.sin(gLon);
          const y1 = y0 * cT - z0 * sT, z1 = y0 * sT + z0 * cT;
          sx = x0 * cB - y1 * sB; sy = x0 * sB + y1 * cB; sz = z1;
        } else {
          const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
          sx = s * Math.cos(a); sy = u; sz = s * Math.sin(a);
        }
        const r = 48 + Math.random() * 14, o = i * 10;
        this.gpuParticles[o]     = sx * r;
        this.gpuParticles[o + 1] = sy * r;
        this.gpuParticles[o + 2] = sz * r;

        // Authentic Planckian blackbody spectral star palette (O/B blue, A white, F/G cream, K gold, M coral)
        const spec = Math.random();
        let cr, cg, cb;
        if (spec < 0.16)      { cr = 0.72; cg = 0.84; cb = 1.00; } // O/B ice-blue
        else if (spec < 0.48) { cr = 0.94; cg = 0.97; cb = 1.00; } // A crisp white
        else if (spec < 0.76) { cr = 1.00; cg = 0.96; cb = 0.86; } // F/G solar cream
        else if (spec < 0.92) { cr = 1.00; cg = 0.85; cb = 0.64; } // K warm gold
        else                  { cr = 1.00; cg = 0.70; cb = 0.50; } // M faint amber-red
        this.gpuParticles[o + 3] = cr;
        this.gpuParticles[o + 4] = cg;
        this.gpuParticles[o + 5] = cb;

        // True apparent-magnitude power-law distribution: 85% faint pinpoints, 12% crisp mid, 3% rare hero stars!
        const mag = Math.pow(Math.random(), 4.4);
        const alpha = inGalacticBand ? (0.14 + mag * 0.72) : (0.18 + mag * 0.82);
        const szPx = (mag > 0.82 ? (3.2 + (mag - 0.82) * 11.0) : (1.1 + mag * 1.75)) * dprScale;
        this.gpuParticles[o + 6] = Math.min(1.0, alpha);
        this.gpuParticles[o + 7] = Math.min(5.8 * dprScale, szPx);
        this.gpuParticles[o + 8] = 3.0;
        this.gpuParticles[o + 9] = Math.random() * 10.0;
      }
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuParticles.subarray(0, NUM_STARS * 10));
    }

    getDefaultCamDist(forMode = this.mode) {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const isNarrow = vw <= 768 || (vw / Math.max(1, vh)) < 0.85;
      const hasRings = !!(this.body && this.body.hasRings);
      if (forMode === 'horizon') return isNarrow ? 4.45 : 3.35;
      if (hasRings) return isNarrow ? 6.60 : 5.15;
      return isNarrow ? 5.75 : 4.25;
    }

    setMode(m, spawnDir = null, spawnMiles = null, spawnSite = null) {
      if (this.mode === m && !spawnDir) return;
      const prev = this.mode;
      this.companionHover = false;
      if (m !== 'survey') {
        this.prevNonSurveyMode = m;
        if (this.warpState && this.warpState.active) {
          this.warpState.active = false;
          this.warpState.phase = 'idle';
          this.warpState.streakAmt = 0;
          this.warpState.fovBoostDeg = 0;
          this.sound.updateWarpAudio('idle', 0, 0);
        }
        this.shipWarpLockKey = '';
        this.shipWarpLockTimer = 0;
      }
      this.mode = m;
      document.body.classList.toggle('survey-mode', m === 'survey');
      const sd = document.getElementById('surveyDock');
      if (sd) sd.classList.toggle('hidden', m !== 'survey');

      if ((prev === 'horizon') !== (m === 'horizon')) {
        if (m === 'horizon') {
          this._horizonSavedState = {
            bodyKey: this.bodyKey,
            impacts: this.impacts.map(im => ({ ...im })),
            impactSites: this.impactSites.map(s => ({ ...s, dir: [...s.dir] })),
            impactSiteSeq: this._impactSiteSeq
          };
          this.impacts.length = 0;
          this.impactSites.length = 0;
          this._impactSiteSeq = 0;
        } else if (this._horizonSavedState && this._horizonSavedState.bodyKey === this.bodyKey) {
          this.impacts = this._horizonSavedState.impacts.map(im => ({ ...im }));
          this.impactSites = this._horizonSavedState.impactSites.map(s => ({ ...s, dir: [...s.dir] }));
          this._impactSiteSeq = this._horizonSavedState.impactSiteSeq || this.impactSites.length;
          this._horizonSavedState = null;
        } else {
          this.impacts.length = 0;
          this.impactSites.length = 0;
          this._impactSiteSeq = 0;
          this._horizonSavedState = null;
        }
        this.projectiles.length = 0;
        this.crowns.length = 0;
        this.pCount = 0;
        this.syncImpactUniforms();
      }

      this.rebuildEarthMeshes();
      const defDist = this.getDefaultCamDist(m);
      if (m === 'hemi') {
        this.targetYaw = Math.PI * 0.5; this.targetPitch = 0.08; this.targetDist = defDist;
      } else if (m === 'cutaway' || m === 'globe') {
        this.targetYaw = 0.72; this.targetPitch = 0.28; this.targetDist = defDist;
      } else if (m === 'horizon') {
        this.targetYaw = Math.PI * 0.5; this.targetPitch = 0.22; this.targetDist = defDist;
      } else if (m === 'survey') {
        this.initSurveyShip(false, spawnDir, spawnMiles, spawnSite);
        this.hoverTarget = null;
      }
      if (m !== 'survey') {
        this.sound.silenceFlight();
        this.sound.resetFlightState(0);
        this.resetTouchControls();
      }
      this.cancelSurveyStrike(true);
      this.needsRender = true;
    }

    resetTouchControls() {
      this.touchStickX = 0;
      this.touchStickY = 0;
      this.touchRollL = false;
      this.touchRollR = false;
      this.shipSteerDrag.active = false;
      this.shipSteerDrag.dx = 0;
      this.shipSteerDrag.dy = 0;
      if (this.onTouchReset) this.onTouchReset();
    }

    // ---- Save & Switch Active Solar System Body (Every Body Preserves Its Own Craters, Breakage, Chunks & Impact Sites!) ----
    saveCurrentBodyState() {
      const impSrc = (this.mode === 'horizon' && this._horizonSavedState && this._horizonSavedState.bodyKey === this.bodyKey)
        ? this._horizonSavedState.impacts : this.impacts;
      const hasDmg = impSrc.length > 0 || this.impactCount > 0 || this.disintegrated;
      if (!hasDmg) {
        delete this.bodyStates[this.bodyKey];
        if (this.damagedBodyKey === this.bodyKey) this.damagedBodyKey = null;
        return;
      }
      const siteSrc = (this.mode === 'horizon' && this._horizonSavedState && this._horizonSavedState.bodyKey === this.bodyKey)
        ? this._horizonSavedState.impactSites : this.impactSites;
      const seqSrc = (this.mode === 'horizon' && this._horizonSavedState && this._horizonSavedState.bodyKey === this.bodyKey)
        ? this._horizonSavedState.impactSiteSeq : this._impactSiteSeq;
      this.bodyStates[this.bodyKey] = {
        impacts: impSrc.map(im => ({ ...im })),
        impactSites: siteSrc.map(s => ({ ...s, dir: [...s.dir] })),
        impactSiteSeq: seqSrc,
        planetChunks: this.planetChunks.map(ch => ({ ...ch, color: [...ch.color] })),
        crustIntact: this.crustIntact,
        oceanLiquid: this.oceanLiquid,
        atmoHealth: this.atmoHealth,
        coreIntegrity: this.coreIntegrity,
        peakTemp: this.peakTemp,
        bindingPctTotal: this.bindingPctTotal,
        impactCount: this.impactCount,
        breakage: this.breakage,
        targetBreakage: this.targetBreakage,
        disintegrated: this.disintegrated,
        disintegrateProg: this.disintegrateProg
      };
    }

    setBody(key, opts = false) {
      const def = SOLAR_BODIES[key];
      if (!def || key === this.bodyKey) return;
      const fromFlight = (opts === true) || !!(opts && opts.fromFlight);
      const silentTransit = !!(opts && opts.silentTransit);
      const preserveFlight = !!(opts && opts.preserveFlight);
      this.saveCurrentBodyState();
      this.bodyKey = key;
      this.body = def;
      this._horizonSavedState = null;
      this._navBeaconsKey = '';
      this._frameSil = null;
      this._lastSurf = null;
      this._biomeCacheBody = '';
      this._sunApproachTimer = 0;

      const saved = this.bodyStates[key];
      this.projectiles.length = 0;
      this.crowns.length = 0;
      this.planetChunks.length = 0;
      this.pCount = 0;
      this.shake = 0;
      this.hoverTarget = null;
      this.companionHover = false;
      this.companionHoverKey = '';
      this.spawnBeaconDir = null;
      this.spawnHoverDir = null;
      this.spawnSelectedSiteId = null;
      this.spawnHoverSiteId = null;

      if (saved) {
        this.impacts = saved.impacts.map(im => ({ ...im }));
        this.impactSites = saved.impactSites.map(s => ({ ...s, dir: [...s.dir] }));
        this._impactSiteSeq = saved.impactSiteSeq || this.impactSites.length;
        this.planetChunks = saved.planetChunks ? saved.planetChunks.map(ch => ({ ...ch, color: [...ch.color] })) : [];
        this.crustIntact = saved.crustIntact;
        this.oceanLiquid = saved.oceanLiquid;
        this.atmoHealth = saved.atmoHealth;
        this.coreIntegrity = saved.coreIntegrity;
        this.peakTemp = saved.peakTemp;
        this.bindingPctTotal = saved.bindingPctTotal;
        this.impactCount = saved.impactCount;
        this.breakage = saved.breakage;
        this.targetBreakage = saved.targetBreakage;
        this.disintegrated = saved.disintegrated;
        this.disintegrateProg = saved.disintegrateProg;
      } else {
        this.impacts.length = 0;
        this.impactSites.length = 0;
        this._impactSiteSeq = 0;
        this.crustIntact = 100;
        this.oceanLiquid = def.hasOcean ? 100 : 0;
        this.atmoHealth = def.hasAtmo ? Math.round(Math.min(100, def.atmoDens * 100)) : 0;
        this.coreIntegrity = 100;
        this.peakTemp = def.coreTempK || 5700;
        this.bindingPctTotal = 0;
        this.impactCount = 0;
        this.breakage = 0;
        this.targetBreakage = 0;
        this.disintegrated = false;
        this.disintegrateProg = 0;
      }
      this.orbitalCount = 0;
      this.escapedCount = 0;
      this.syncImpactUniforms();
      this.cancelSurveyStrike(true);
      if (!silentTransit && !preserveFlight) {
        if (this.mode === 'survey') {
          const arriveMi = fromFlight ? 420 : (def.hasSolidSurface !== false ? this.spawnAltMiles : 180);
          this.initSurveyShip(false, null, arriveMi);
          if (fromFlight) {
            this.shipSpeedMph = 12000;
            this.shipTargetMph = 8000;
            this._warpCooldown = 2.5;
            this.sound.resetFlightState(this.shipSpeedMph);
            this.sound.playWarpArrival(def.kind);
          }
        } else if (def.hasRings) {
          this.targetDist = Math.max(this.targetDist, this.getDefaultCamDist(this.mode));
          this.sound.resetFlightState(0);
        } else {
          this.sound.resetFlightState(0);
        }
      }
      this.particlesDirty = true;
      this.needsRender = true;
      if (this.onBodyChange) this.onBodyChange(def);
      if (!silentTransit && this.onImpactEvent) this.onImpactEvent(`ARRIVED AT ${def.name.toUpperCase()} · ${def.subtitle.toUpperCase()}`);
    }

    // ---- Multi-Body Local Orbital System (Planets -> All Moons, Moons -> Parent Planet + Siblings, Belt <-> Belt, Sun -> Inner Planets!) ----
    _fillCompVisual(c, def) {
      c.key = def.key;
      c.name = def.name;
      c.radiusKm = def.radiusKm;
      c.hasRings = !!def.hasRings;
      c.ringInner = def.ringInner || 1.24;
      c.ringOuter = def.ringOuter || 2.34;
      c.ringTilt = def.ringTilt || 0.44;
      c.heat = 0.0;
      c.seed = (def.orbitPhase || 1.3) * 3.1 + (def.radiusKm % 17) * 0.2;
      if (def.key === 'moon') {
        c.bodyMode = 1;
        c.color[0] = 0.68; c.color[1] = 0.69; c.color[2] = 0.72;
        c.colB[0] = 0.68; c.colB[1] = 0.69; c.colB[2] = 0.72;
        c.colC[0] = 0.85; c.colC[1] = 0.86; c.colC[2] = 0.88;
        c.feat[0] = 0.8; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 0;
      } else if (def.key === 'earth') {
        c.bodyMode = 2;
        c.color[0] = 0.22; c.color[1] = 0.52; c.color[2] = 0.88;
        c.colB[0] = 0.22; c.colB[1] = 0.52; c.colB[2] = 0.88;
        c.colC[0] = 0.28; c.colC[1] = 0.68; c.colC[2] = 1.00;
        c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 0;
      } else {
        c.bodyMode = 3;
        if (def.key === 'jupiter') {
          c.color[0] = 0.72; c.color[1] = 0.42; c.color[2] = 0.24;
          c.colB[0] = 0.90; c.colB[1] = 0.84; c.colB[2] = 0.74;
          c.colC[0] = 0.88; c.colC[1] = 0.72; c.colC[2] = 0.52;
          c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 2.0;
        } else if (def.key === 'saturn') {
          c.color[0] = 0.78; c.color[1] = 0.68; c.color[2] = 0.48;
          c.colB[0] = 0.93; c.colB[1] = 0.87; c.colB[2] = 0.68;
          c.colC[0] = 0.94; c.colC[1] = 0.86; c.colC[2] = 0.64;
          c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 2.0;
        } else if (def.key === 'uranus') {
          c.color[0] = 0.46; c.color[1] = 0.80; c.color[2] = 0.86;
          c.colB[0] = 0.68; c.colB[1] = 0.92; c.colB[2] = 0.96;
          c.colC[0] = 0.64; c.colC[1] = 0.92; c.colC[2] = 0.98;
          c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 2.0;
        } else if (def.key === 'neptune') {
          c.color[0] = 0.12; c.color[1] = 0.28; c.color[2] = 0.76;
          c.colB[0] = 0.28; c.colB[1] = 0.54; c.colB[2] = 0.96;
          c.colC[0] = 0.40; c.colC[1] = 0.66; c.colC[2] = 1.00;
          c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 2.0;
        } else if (def.key === 'mars') {
          c.color[0] = 0.36; c.color[1] = 0.16; c.color[2] = 0.11;
          c.colB[0] = 0.82; c.colB[1] = 0.40; c.colB[2] = 0.22;
          c.colC[0] = 0.90; c.colC[1] = 0.54; c.colC[2] = 0.36;
          c.feat[0] = 0.4; c.feat[1] = 0.2; c.feat[2] = 0; c.feat[3] = 0;
        } else if (def.key === 'venus') {
          c.color[0] = 0.78; c.color[1] = 0.60; c.color[2] = 0.32;
          c.colB[0] = 0.96; c.colB[1] = 0.84; c.colB[2] = 0.56;
          c.colC[0] = 0.98; c.colC[1] = 0.82; c.colC[2] = 0.46;
          c.feat[0] = 0; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 2.0;
        } else if (def.key === 'mercury') {
          c.color[0] = 0.32; c.color[1] = 0.30; c.color[2] = 0.28;
          c.colB[0] = 0.58; c.colB[1] = 0.54; c.colB[2] = 0.50;
          c.colC[0] = 0.68; c.colC[1] = 0.65; c.colC[2] = 0.62;
          c.feat[0] = 0.85; c.feat[1] = 0; c.feat[2] = 0; c.feat[3] = 0;
        } else {
          const ca = def.surfColA || [0.35, 0.35, 0.37];
          const cb = def.surfColB || [0.72, 0.72, 0.74];
          const cc = def.surfColC || [0.88, 0.90, 0.92];
          const ft = def.surfFeat || [0.7, 0, 0, 0];
          c.color[0] = ca[0]; c.color[1] = ca[1]; c.color[2] = ca[2];
          c.colB[0] = cb[0]; c.colB[1] = cb[1]; c.colB[2] = cb[2];
          c.colC[0] = cc[0]; c.colC[1] = cc[1]; c.colC[2] = cc[2];
          c.feat[0] = ft[0]; c.feat[1] = ft[1]; c.feat[2] = ft[2]; c.feat[3] = ft[3];
        }
      }
    }

    getSystemCompanions() {
      if (!this._sysComps) {
        this._sysComps = [];
        for (let i = 0; i < 10; i++) {
          this._sysComps.push({
            key: '', name: '', radius: 0.2, radiusKm: 1000, bodyMode: 3, seed: 1,
            hasRings: false, ringInner: 1.24, ringOuter: 2.34, ringTilt: 0.44,
            pos: [0, 0, 0], color: [0.5, 0.5, 0.5], colB: [0.7, 0.7, 0.7], colC: [0.9, 0.9, 0.9],
            feat: [0, 0, 0, 0], heat: 0
          });
        }
      }
      const cur = this.body || SOLAR_BODIES.earth;
      const list = this._sysComps;
      let n = 0;
      const t = this.simTime;

      const addOrbital = (def, dist, ang, incl, visR, offX = 0, offY = 0, offZ = 0) => {
        if (n >= list.length) return;
        const c = list[n++];
        this._fillCompVisual(c, def);
        c.radius = visR;
        const lx = Math.cos(ang) * dist;
        const lz = Math.sin(ang) * dist;
        const ci = Math.cos(incl), si = Math.sin(incl);
        c.pos[0] = offX + lx;
        c.pos[1] = offY - lz * si;
        c.pos[2] = offZ + lz * ci;
      };

      const children = SOLAR_CHILDREN[this.bodyKey];
      if (children && children.length > 0) {
        // Parent Planet -> render ALL its moons in orbit (Earth->Moon exact 14.5 / 0.2727!)
        const baseTilt = cur.hasRings ? (cur.ringTilt || 0.44) : 0;
        for (let i = 0; i < children.length; i++) {
          const ch = SOLAR_BODIES[children[i]];
          const ang = (ch.orbitPhase || i * 1.4) + t * (ch.orbitSpeed || 0.015);
          const dist = ch.orbitDistR || (4.0 + i * 2.2);
          const visR = (cur.key === 'earth' && ch.key === 'moon')
            ? 0.2727
            : Math.max(0.085, Math.min(0.42, (ch.radiusKm / cur.radiusKm) * (ch.radiusKm < 600 ? 1.8 : 1.0)));
          const incl = cur.hasRings ? baseTilt : (ch.orbitIncl || 0.08);
          addOrbital(ch, dist, ang, incl, visR);
          if (cur.key === 'earth' && ch.key === 'moon') list[n - 1].pos[1] = 1.65;
        }
      } else if (cur.parent) {
        // Moon -> render Parent Planet looming in sky + up to 4 sibling moons orbiting around the parent!
        const par = SOLAR_BODIES[cur.parent];
        if (par) {
          const isEarthMoon = (cur.key === 'moon' && par.key === 'earth');
          const parVisR = isEarthMoon ? 3.668 : Math.min(9.2, Math.max(2.2, Math.pow(par.radiusKm / Math.max(50, cur.radiusKm), 0.52) * 1.9));
          const parDist = isEarthMoon ? 53.0 : Math.max(parVisR * 3.8, Math.min(44.0, parVisR * 4.4));
          const parAng = -1.1 + t * 0.008;
          const parIncl = isEarthMoon ? 0.0 : (par.hasRings ? 0.14 : 0.10);
          addOrbital(par, parDist, parAng, parIncl, parVisR);
          const pRef = list[n - 1];
          if (isEarthMoon) pRef.pos[1] = 5.8;

          // Sibling moons orbiting around the parent planet!
          const sibs = SOLAR_CHILDREN[par.key] || [];
          let addedSib = 0;
          for (let i = 0; i < sibs.length && addedSib < 4; i++) {
            const sk = sibs[i];
            if (sk === cur.key) continue;
            const sd = SOLAR_BODIES[sk];
            const sDist = Math.max(parVisR * (par.hasRings ? 2.6 : 1.8), (sd.orbitDistR || 4.0) * (parVisR * 0.48));
            const sAng = (sd.orbitPhase || i * 1.7) + t * (sd.orbitSpeed || 0.014);
            const sVisR = Math.max(0.28, Math.min(1.6, sd.radiusKm / Math.max(120, cur.radiusKm)));
            const sIncl = par.hasRings ? (par.ringTilt || 0.44) : (sd.orbitIncl || 0.08);
            addOrbital(sd, sDist, sAng, sIncl, sVisR, pRef.pos[0], pRef.pos[1], pRef.pos[2]);
            addedSib++;
          }
        }
      } else if (cur.inAsteroidBelt) {
        // Asteroid Belt -> show sibling Belt dwarf worlds across the live 3D Asteroid Belt!
        const beltSibs = ['ceres', 'vesta', 'pallas'].filter(k => k !== cur.key);
        for (let i = 0; i < beltSibs.length; i++) {
          const bd = SOLAR_BODIES[beltSibs[i]];
          const dist = 14.0 + i * 8.5;
          const ang = 0.7 + i * 2.5 + t * 0.01;
          const visR = Math.max(0.42, Math.min(1.4, bd.radiusKm / Math.max(180, cur.radiusKm)));
          addOrbital(bd, dist, ang, 0.12 * (i + 1), visR);
        }
      } else if (cur.key === 'sun') {
        // Sun -> show Mercury, Venus, Earth & Mars at realistic petite jewel-like proportions relative to the giant Sun!
        const inner = [
          ['mercury', 16.0, 0.45, 0.022, 0.065],
          ['venus',   24.0, 2.05, 0.016, 0.110],
          ['earth',   33.0, 3.65, 0.012, 0.120],
          ['mars',    43.0, 5.10, 0.009, 0.078]
        ];
        for (let i = 0; i < inner.length; i++) {
          const [ik, dist, ph, sp, vr] = inner[i];
          addOrbital(SOLAR_BODIES[ik], dist, ph + t * sp, 0.05 * (i % 2 ? 1 : -1), vr);
        }
      }
      this._sysCompCount = n;
      return { list, count: n };
    }

    getCompanionBody() {
      const { list, count } = this.getSystemCompanions();
      return count > 0 ? list[0] : null;
    }

    getCompanionScreenInfos(w, h, dpr) {
      if (this.disintegrated || this.mode === 'horizon' || this.mode === 'survey') return [];
      const { list, count } = this.getSystemCompanions();
      const out = [];
      const tanH = Math.tan((21 * Math.PI) / 180);
      for (let i = 0; i < count; i++) {
        const comp = list[i];
        const cp = project3D(this.vpMat, comp.pos[0], comp.pos[1], comp.pos[2], w, h, _projOut2);
        if (!cp || cp[2] > 1.0) continue;
        const dCam = Math.hypot(comp.pos[0] - this.camPos[0], comp.pos[1] - this.camPos[1], comp.pos[2] - this.camPos[2]);
        const projR = (comp.radius / Math.max(0.1, dCam * tanH)) * (h * 0.5);
        out.push({ x: cp[0], y: cp[1], rPx: Math.max(16 * dpr, projR), comp });
      }
      return out;
    }

    getCompanionScreenInfo(w, h, dpr) {
      const infos = this.getCompanionScreenInfos(w, h, dpr);
      return infos.length > 0 ? infos[0] : null;
    }

    // ---- 3D Heliocentric Nav Beacons Aligned 1:1 with Live Sky Objects (Sun -> sunDir, System Companions -> Exact 3D Positions!) ----
    getSolarNavBeacons() {
      if (!this._navBeaconsCache || this._navBeaconsKey !== this.bodyKey) {
        const cur = this.body || SOLAR_BODIES.earth;
        const cx = cur.orbitAU * Math.cos(cur.orbitAng);
        const cz = cur.orbitAU * Math.sin(cur.orbitAng);
        const out = [];
        // Keep space nav clean: show primary planets, Sun, Ceres (Asteroid Belt), Pluto, PLUS all local moons/parent/siblings!
        const localSet = new Set();
        const { list: sysL, count: sysN } = this.getSystemCompanions();
        for (let j = 0; j < sysN; j++) localSet.add(sysL[j].key);
        for (let i = 0; i < SOLAR_ORDER.length; i++) {
          const k = SOLAR_ORDER[i];
          if (k === this.bodyKey) continue;
          const b = SOLAR_BODIES[k];
          const isMajor = !b.parent || localSet.has(k);
          if (!isMajor) continue;
          const bx = b.orbitAU * Math.cos(b.orbitAng) - cx;
          const bz = b.orbitAU * Math.sin(b.orbitAng) - cz;
          const by = Math.sin((i + 1) * 1.37) * 0.08 * Math.max(0.25, Math.hypot(bx, bz));
          const auDist = Math.hypot(bx, bz);
          const l = Math.hypot(bx, by, bz) || 1;
          out.push({
            key: k, name: b.inAsteroidBelt && k === 'ceres' ? 'Ceres (Belt)' : b.name, color: b.navColor,
            dir: [bx / l, by / l, bz / l],
            auDist,
            isLocal: localSet.has(k)
          });
        }
        this._navBeaconsCache = out;
        this._navBeaconsKey = this.bodyKey;
      }
      // Dynamically lock SUN beacon onto live sunDir and all local 3D companions onto their live orbital positions!
      const out = this._navBeaconsCache;
      const { list: sysL, count: sysN } = this.getSystemCompanions();
      const isSurvey = this.mode === 'survey';
      for (let i = 0; i < out.length; i++) {
        const bc = out[i];
        if (bc.key === 'sun') {
          bc.dir[0] = this.sunDir[0];
          bc.dir[1] = this.sunDir[1];
          bc.dir[2] = this.sunDir[2];
        } else if (bc.isLocal) {
          for (let j = 0; j < sysN; j++) {
            const comp = sysL[j];
            if (comp.key === bc.key) {
              const dx = comp.pos[0] - (isSurvey ? this.shipPos[0] : 0);
              const dy = comp.pos[1] - (isSurvey ? this.shipPos[1] : 0);
              const dz = comp.pos[2] - (isSurvey ? this.shipPos[2] : 0);
              const l = Math.hypot(dx, dy, dz) || 1;
              bc.dir[0] = dx / l;
              bc.dir[1] = dy / l;
              bc.dir[2] = dz / l;
              break;
            }
          }
        }
      }
      return out;
    }

    // ---- Zero-Teleport 5-Phase Continuous Interplanetary Supercruise / Warp Transit! ----
    startWarpTransit(toKey) {
      const dest = SOLAR_BODIES[toKey];
      if (!dest || toKey === this.bodyKey) return;
      if (this.mode !== 'survey') {
        this.setBody(toKey, false);
        return;
      }
      this.cancelSurveyStrike(true);
      this.shipWarpLockKey = '';
      this.shipWarpLockTimer = 0;
      this.shipSafetyAlert = '';
      this.shipCaptureActive = false;
      this.shipAutoLevel = false;
      this.shipTakeoffAuto = 0;

      const ws = this.warpState;
      ws.active = true;
      ws.phase = 'slew';
      ws.t = 0;
      ws.fromKey = this.bodyKey;
      ws.toKey = toKey;
      ws.swapped = false;
      ws.streakAmt = 0;
      ws.fovBoostDeg = 0;
      ws.flash = 0;

      // Resolve exact destination direction from live sky-aligned beacons
      let tx = this.shipFwd[0], ty = this.shipFwd[1], tz = this.shipFwd[2];
      let auDist = 1.0;
      const beacons = this.getSolarNavBeacons();
      for (let i = 0; i < beacons.length; i++) {
        if (beacons[i].key === toKey) {
          tx = beacons[i].dir[0]; ty = beacons[i].dir[1]; tz = beacons[i].dir[2];
          auDist = beacons[i].auDist;
          break;
        }
      }
      // If departing from low altitude and target sits behind the planet, climb cleanly above local horizon!
      const rNow = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
      const rx = this.shipPos[0] / rNow, ry = this.shipPos[1] / rNow, rz = this.shipPos[2] / rNow;
      const dotUp = tx * rx + ty * ry + tz * rz;
      if (rNow < 1.8 && dotUp < 0.22) {
        const bx = tx + rx * (0.45 - dotUp);
        const by = ty + ry * (0.45 - dotUp);
        const bz = tz + rz * (0.45 - dotUp);
        const bl = Math.hypot(bx, by, bz) || 1;
        tx = bx / bl; ty = by / bl; tz = bz / bl;
      }
      ws.targetDir[0] = tx; ws.targetDir[1] = ty; ws.targetDir[2] = tz;
      ws.startFwd[0] = this.shipFwd[0]; ws.startFwd[1] = this.shipFwd[1]; ws.startFwd[2] = this.shipFwd[2];
      ws.startUp[0]  = this.shipUp[0];  ws.startUp[1]  = this.shipUp[1];  ws.startUp[2]  = this.shipUp[2];
      ws.departOrigin[0] = this.shipPos[0]; ws.departOrigin[1] = this.shipPos[1]; ws.departOrigin[2] = this.shipPos[2];

      const isEarthMoon = (this.bodyKey === 'earth' && toKey === 'moon') || (this.bodyKey === 'moon' && toKey === 'earth');
      ws.totalDistKm = isEarthMoon ? 384400 : Math.max(1500000, auDist * 149597870.7);
      ws.remDistKm = ws.totalDistKm;

      if (this.shipState === 'landed' || rNow < 1.05) {
        this.sound.playTakeoffIgnition();
      }
      this.shipState = 'space';
      this.shipRollRate = this.shipPitchRate = this.shipYawRate = 0;
      this.needsRender = true;
    }

    stepWarpTransit(realDt) {
      const ws = this.warpState;
      if (!ws.active) return;
      const dt = Math.min(0.05, realDt);
      ws.t += dt;
      if (ws.flash > 0.002) ws.flash *= Math.exp(-dt * 4.5);
      else ws.flash = 0;

      const sm = (x) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };

      const setLookBasis = (fx, fy, fz, refUpX, refUpY, refUpZ) => {
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl; fy /= fl; fz /= fl;
        this.shipFwd[0] = fx; this.shipFwd[1] = fy; this.shipFwd[2] = fz;
        this.shipVelDir[0] = fx; this.shipVelDir[1] = fy; this.shipVelDir[2] = fz;
        let ux = refUpX, uy = refUpY, uz = refUpZ;
        let d = fx * ux + fy * uy + fz * uz;
        if (Math.abs(d) > 0.96) { ux = 0; uy = 1; uz = 0; d = fy; if (Math.abs(d) > 0.96) { ux = 1; uy = 0; uz = 0; d = fx; } }
        ux -= fx * d; uy -= fy * d; uz -= fz * d;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        this.shipUp[0] = ux; this.shipUp[1] = uy; this.shipUp[2] = uz;
        let rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
        const rl = Math.hypot(rx, ry, rz) || 1;
        this.shipRight[0] = rx / rl; this.shipRight[1] = ry / rl; this.shipRight[2] = rz / rl;
      };

      if (ws.phase === 'slew') {
        const p = Math.min(1, ws.t / 0.35);
        const e = sm(p);
        const fx = ws.startFwd[0] + (ws.targetDir[0] - ws.startFwd[0]) * e;
        const fy = ws.startFwd[1] + (ws.targetDir[1] - ws.startFwd[1]) * e;
        const fz = ws.startFwd[2] + (ws.targetDir[2] - ws.startFwd[2]) * e;
        setLookBasis(fx, fy, fz, ws.startUp[0], ws.startUp[1], ws.startUp[2]);
        // Gently lift clear of ground if departing from low altitude
        const r0 = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        if (r0 < 1.18) {
          const lift = (1.18 - r0) * Math.min(1, dt * 4.5);
          this.shipPos[0] += (this.shipPos[0] / r0) * lift;
          this.shipPos[1] += (this.shipPos[1] / r0) * lift;
          this.shipPos[2] += (this.shipPos[2] / r0) * lift;
        }
        ws.streakAmt = e * 0.14;
        ws.fovBoostDeg = e * 3.0;
        this.shipSpeedMph = Math.max(this.shipSpeedMph, 12000 + e * 55000);
        this.sound.updateWarpAudio('slew', p, ws.streakAmt);
        if (ws.t >= 0.35) {
          ws.phase = 'depart';
          ws.t = 0;
          ws.departOrigin[0] = this.shipPos[0];
          ws.departOrigin[1] = this.shipPos[1];
          ws.departOrigin[2] = this.shipPos[2];
        }
      } else if (ws.phase === 'depart') {
        const p = Math.min(1, ws.t / 0.80);
        const e = p * p * p;
        const travel = 22.5 * e;
        this.shipPos[0] = ws.departOrigin[0] + ws.targetDir[0] * travel;
        this.shipPos[1] = ws.departOrigin[1] + ws.targetDir[1] * travel;
        this.shipPos[2] = ws.departOrigin[2] + ws.targetDir[2] * travel;
        ws.fovBoostDeg = 3.0 + sm(p) * 23.0; // 58 -> 84 deg
        ws.streakAmt = 0.14 + sm(p) * 0.86;  // -> 1.0
        ws.remDistKm = ws.totalDistKm * (1.0 - 0.18 * p * p);
        this.shipSpeedMph = 67000 + Math.pow(p, 2.2) * 1.25e8;
        this.sound.updateWarpAudio('depart', p, ws.streakAmt);
        if (ws.t >= 0.80) {
          ws.phase = 'cruise';
          ws.t = 0;
        }
      } else if (ws.phase === 'cruise') {
        const p = Math.min(1, ws.t / 0.45);
        ws.fovBoostDeg = 26.0;
        ws.streakAmt = 1.0;
        ws.remDistKm = ws.totalDistKm * (0.82 - 0.58 * p);
        this.shipSpeedMph = 1.34e8;
        if (p >= 0.45 && !ws.swapped) {
          ws.swapped = true;
          ws.flash = 0.52;
          this.setBody(ws.toKey, { silentTransit: true });
          const dest = this.body || SOLAR_BODIES.earth;
          // Choose scenic sunlit 3/4 approach vector (exact 26 deg north above Saturn's ring plane!)
          let ax, ay, az;
          let upRefX = 0, upRefY = 1, upRefZ = 0;
          if (dest.kind === 'star') {
            ax = 0.72; ay = 0.26; az = 0.64;
          } else if (dest.key === 'saturn') {
            const tilt = dest.ringTilt || 0.44;
            const nrY = Math.cos(tilt), nrZ = Math.sin(tilt);
            const sx = this.sunDir[0], sy = this.sunDir[1], sz = this.sunDir[2];
            const sideX = -sz, sideZ = sx;
            const sl = Math.hypot(sideX, sideZ) || 1;
            const px = sx * 0.80 + (sideX / sl) * 0.46;
            const py = sy * 0.60;
            const pz = sz * 0.80 + (sideZ / sl) * 0.46;
            const dN = py * nrY + pz * nrZ;
            const hx = px, hy = py - nrY * dN, hz = pz - nrZ * dN;
            const hl = Math.hypot(hx, hy, hz) || 1;
            const cos26 = Math.cos(26 * Math.PI / 180), sin26 = Math.sin(26 * Math.PI / 180);
            ax = (hx / hl) * cos26;
            ay = (hy / hl) * cos26 + nrY * sin26;
            az = (hz / hl) * cos26 + nrZ * sin26;
            upRefX = 0; upRefY = nrY; upRefZ = nrZ;
          } else {
            const sx = this.sunDir[0], sy = this.sunDir[1], sz = this.sunDir[2];
            const sideX = -sz, sideZ = sx;
            const sl = Math.hypot(sideX, sideZ) || 1;
            const ringElev = dest.hasRings ? 0.36 : 0.18;
            ax = sx * 0.78 + (sideX / sl) * 0.42;
            ay = sy * 0.55 + ringElev;
            az = sz * 0.78 + (sideZ / sl) * 0.42;
          }
          const al = Math.hypot(ax, ay, az) || 1;
          ws.approachDir[0] = ax / al; ws.approachDir[1] = ay / al; ws.approachDir[2] = az / al;
          this.shipPos[0] = ws.approachDir[0] * 24.0;
          this.shipPos[1] = ws.approachDir[1] * 24.0;
          this.shipPos[2] = ws.approachDir[2] * 24.0;
          setLookBasis(-ws.approachDir[0], -ws.approachDir[1], -ws.approachDir[2], upRefX, upRefY, upRefZ);
        } else if (ws.swapped) {
          const subP = (p - 0.45) / 0.55;
          const rCur = 24.0 - subP * 3.5; // 24.0 -> 20.5
          this.shipPos[0] = ws.approachDir[0] * rCur;
          this.shipPos[1] = ws.approachDir[1] * rCur;
          this.shipPos[2] = ws.approachDir[2] * rCur;
        }
        this.sound.updateWarpAudio('cruise', p, 1.0);
        if (ws.t >= 0.45) {
          ws.phase = 'approach';
          ws.t = 0;
        }
      } else if (ws.phase === 'approach') {
        const p = Math.min(1, ws.t / 1.05);
        const dest = this.body || SOLAR_BODIES.earth;
        const rTarget = dest.key === 'saturn' ? 3.45 : (dest.hasRings ? 3.25 : (dest.kind === 'star' ? 2.85 : 2.25));
        const rCur = rTarget + (20.5 - rTarget) * Math.pow(1.0 - p, 2.75);
        this.shipPos[0] = ws.approachDir[0] * rCur;
        this.shipPos[1] = ws.approachDir[1] * rCur;
        this.shipPos[2] = ws.approachDir[2] * rCur;
        const upY = dest.key === 'saturn' ? Math.cos(dest.ringTilt || 0.44) : 1;
        const upZ = dest.key === 'saturn' ? Math.sin(dest.ringTilt || 0.44) : 0;
        setLookBasis(-ws.approachDir[0], -ws.approachDir[1], -ws.approachDir[2], 0, upY, upZ);
        const easeOut = sm(Math.max(0, (p - 0.30) / 0.70));
        ws.streakAmt = 1.0 - easeOut * 0.65;
        ws.fovBoostDeg = 26.0 - easeOut * 12.0;
        ws.remDistKm = Math.max(0, ws.totalDistKm * 0.24 * Math.pow(1.0 - p, 3.0) + (rCur - 1.0) * this.getBodyRadiusKm());
        this.shipSpeedMph = 6500 + 8.5e7 * Math.pow(1.0 - p, 3.2);
        this.sound.updateWarpAudio('approach', p * 0.72, ws.streakAmt);
        if (ws.t >= 1.05) {
          ws.phase = 'capture';
          ws.t = 0;
          this.sound.playWarpArrival(dest.kind);
          if (this.onImpactEvent) this.onImpactEvent(`ARRIVED AT ${dest.name.toUpperCase()} · ${dest.subtitle.toUpperCase()}`);
        }
      } else if (ws.phase === 'capture') {
        const p = Math.min(1, ws.t / 0.40);
        const e = sm(p);
        const dest = this.body || SOLAR_BODIES.earth;
        const rTarget = dest.key === 'saturn' ? 3.45 : (dest.hasRings ? 3.25 : (dest.kind === 'star' ? 2.85 : 2.25));
        const rCur = rTarget - 0.08 * e;
        this.shipPos[0] = ws.approachDir[0] * rCur;
        this.shipPos[1] = ws.approachDir[1] * rCur;
        this.shipPos[2] = ws.approachDir[2] * rCur;
        ws.fovBoostDeg = 14.0 * (1.0 - e);
        ws.streakAmt = 0.35 * (1.0 - e);
        ws.remDistKm = Math.max(0, (rCur - 1.0) * this.getBodyRadiusKm());
        const vOrbArr = Math.sqrt(this.getBodyGravity() * this.getBodyRadiusKm() * 1000) * 2.236936;
        const arriveMph = Math.max(550, Math.min(28000, vOrbArr * 0.65));
        this.shipSpeedMph = arriveMph;
        this.sound.updateWarpAudio('capture', 0.72 + 0.28 * p, ws.streakAmt);
        if (ws.t >= 0.40) {
          ws.active = false;
          ws.phase = 'idle';
          ws.streakAmt = 0;
          ws.fovBoostDeg = 0;
          ws.remDistKm = 0;
          this.shipSpeedMph = arriveMph;
          this.shipTargetMph = arriveMph;
          this.shipState = 'space';
          this.shipFov = 48;
          this._warpCooldown = 2.5;
          this.sound.updateWarpAudio('idle', 0, 0);
          this.sound.resetFlightState(this.shipSpeedMph);
        }
      }

      // Keep live atmosphere & telemetry cleanly synced during supercruise
      const rNow = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
      const nadW = [this.shipPos[0] / rNow, this.shipPos[1] / rNow, this.shipPos[2] / rNow];
      const atmoW = this.getAtmoState(Math.max(0, rNow - 1.0), null, this.shipSpeedMph, nadW);
      this.shipTrueAltKm = atmoW.trueAltKm;
      this.shipAtmoZone = atmoW.zone;
      this.shipHeat *= Math.exp(-dt * 4.0);
      this.shipPlasma *= Math.exp(-dt * 4.0);
      this.shipHullK += (atmoW.ambK - this.shipHullK) * (1 - Math.exp(-dt * 3.0));
      this.shipCloudFog *= Math.exp(-dt * 6.0);
      this.needsRender = true;
    }

    resetEarth() {
      const def = this.body || SOLAR_BODIES.earth;
      this.impacts.length = 0;
      this.impactSites.length = 0;
      this._impactSiteSeq = 0;
      this.spawnSelectedSiteId = null;
      this.spawnHoverSiteId = null;
      this.projectiles.length = 0;
      this.crowns.length = 0;
      this.planetChunks.length = 0;
      this.pCount = 0;
      this.crustIntact = 100;
      this.oceanLiquid = def.hasOcean ? 100 : 0;
      this.atmoHealth = def.hasAtmo ? Math.round(Math.min(100, def.atmoDens * 100)) : 0;
      this.coreIntegrity = 100;
      this.peakTemp = def.coreTempK || 5700;
      this.bindingPctTotal = 0;
      this.orbitalCount = 0;
      this.escapedCount = 0;
      this.impactCount = 0;
      this.breakage = 0;
      this.targetBreakage = 0;
      this.disintegrated = false;
      this.disintegrateProg = 0;
      this.shake = 0;
      this.particlesDirty = true;
      this.needsRender = true;
      this.syncImpactUniforms();
      this.cancelSurveyStrike(true);
      if (this.damagedBodyKey === this.bodyKey) this.damagedBodyKey = null;
      delete this.bodyStates[this.bodyKey];
    }

    needsResetOtherBodyConfirm() {
      if (!this.damagedBodyKey || this.damagedBodyKey === this.bodyKey) return null;
      const prev = SOLAR_BODIES[this.damagedBodyKey];
      const cur = this.body || SOLAR_BODIES.earth;
      if (!prev) { this.damagedBodyKey = null; return null; }
      return { prevKey: this.damagedBodyKey, prevName: prev.name, curName: cur.name };
    }

    clearDamagedBodyState() {
      if (this.damagedBodyKey && this.damagedBodyKey !== this.bodyKey) {
        delete this.bodyStates[this.damagedBodyKey];
        this.damagedBodyKey = null;
      }
    }

    // ---- Closest Planet / Moon / Sun Metrics for Reframed Orbital & Deep-Space Altitude (> 100 mi!) ----
    getClosestBodyMetrics(agl, rBodyKm) {
      const b = this.body || SOLAR_BODIES.earth;
      const curMiles = Math.max(0, agl * rBodyKm * 0.621371);
      let bestKey = b.key;
      let bestName = b.name;
      let bestMiles = curMiles;
      let bestSurfUnits = agl;
      let isCurrent = true;
      let isStar = b.kind === 'star';

      if (curMiles > 100 && !this.disintegrated) {
        const { list, count } = this.getSystemCompanions();
        for (let i = 0; i < count; i++) {
          const c = list[i];
          const dx = this.shipPos[0] - c.pos[0];
          const dy = this.shipPos[1] - c.pos[1];
          const dz = this.shipPos[2] - c.pos[2];
          const surfUnits = Math.max(0, Math.hypot(dx, dy, dz) - c.radius);
          // Only switch reference to a companion when physically closer to its surface in 3D space (prevents distant tiny moons overriding Saturn/Sun!)
          if (surfUnits < bestSurfUnits * 0.92) {
            bestSurfUnits = surfUnits;
            bestMiles = surfUnits * rBodyKm * 0.621371;
            bestKey = c.key;
            bestName = c.name;
            isCurrent = false;
            isStar = c.key === 'sun';
          }
        }
      }
      return { key: bestKey, name: bestName, miles: bestMiles, curMiles, isCurrent, isStar };
    }

    spawnParticle(x, y, z, vx, vy, vz, r, g, b, a, size, kind, life, temp = 300, buoy = 0) {
      const i = this.pCount < MAX_PARTICLES ? this.pCount++ : ((Math.random() * MAX_PARTICLES) | 0);
      this.pX[i] = x; this.pY[i] = y; this.pZ[i] = z;
      this.vX[i] = vx; this.vY[i] = vy; this.vZ[i] = vz;
      this.pR[i] = r; this.pG[i] = g; this.pB[i] = b; this.pA[i] = a;
      this.pSize[i] = size; this.pKind[i] = kind;
      this.pLife[i] = life; this.pMaxLife[i] = life;
      this.pTemp[i] = temp; this.pBuoy[i] = buoy;
      this.pSeed[i] = Math.random() * 24.0;
      this.pOrbitTag[i] = 0;
      this.particlesDirty = true;
    }

    // Monumental Planetary-Scale Visual Speed Curve (default 1x now feels heavy, realistic & planetary — like old 0.15x!)
    computeVisualSpeed(speedKms) {
      const s = Math.max(2, speedKms || 20);
      if (s <= 100) return 0.36 * Math.pow(s / 20, 0.54);
      return Math.min(16.0, 0.86 * Math.pow(s / 100, 0.42));
    }

    // ---- Exact Ballistic Horizon Parabola (Shared 1:1 by Preview Line & Launch!) ----
    computeHorizonTrajectory(tx, ty, tz, angleDeg, visSpd) {
      const G_HORIZ = 0.45;
      const hx = Math.max(-1.90, Math.min(1.90, Number.isFinite(tx) ? tx : 0));
      const hz = Math.max(-0.56, Math.min(0.56, Number.isFinite(tz) ? tz : 0.12));
      const hy = 0.24 - 0.055 * hx * hx;
      const rad = (angleDeg * Math.PI) / 180;
      const travel = 1.45 / Math.max(0.28, Math.sin(rad));
      const T = travel / Math.max(0.15, visSpd);
      const sx = hx - Math.cos(rad) * travel;
      const sy = hy + Math.sin(rad) * travel;
      const vx = (hx - sx) / T;
      const vy = (hy - sy + 0.5 * G_HORIZ * T * T) / T;
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const t = (k / 16) * T;
        pts.push([sx + vx * t, sy + vy * t - 0.5 * G_HORIZ * t * t, hz]);
      }
      return { hx, hy, hz, sx, sy, sz: hz, vx, vy, vz: 0, T, pts };
    }

    // ---- Exact Open-Octant Interior Cutaway / Slice Trajectory (Never Clips Solid Crust!) ----
    computeCutawayTrajectory(tx, ty, tz, cutN, angleDeg, visSpd) {
      const rad = (Math.max(12, Math.min(90, angleDeg)) * Math.PI) / 180;
      const sinA = Math.sin(rad), cosA = Math.cos(rad);
      let ax, ay, az;
      if (this.mode === 'hemi') {
        // Approach cleanly from open +Z hemisphere (always az > 0 so zero back-hemisphere clip!)
        ax = cosA * 0.58;
        ay = cosA * 0.81;
        az = Math.max(0.24, sinA);
      } else {
        // Cutaway open +X/+Z octant bisector (0.707, 0.25, 0.707), tilted cleanly by entry angle
        const ob = norm3([0.707, 0.25, 0.707]);
        ax = ob[0] * sinA + 0.36 * cosA;
        ay = ob[1] * sinA + 0.86 * cosA;
        az = ob[2] * sinA + 0.36 * cosA;
      }
      const al = Math.hypot(ax, ay, az) || 1;
      ax /= al; ay /= al; az /= al;
      const dist = 1.72;
      const sx = tx + ax * dist, sy = ty + ay * dist, sz = tz + az * dist;
      const vx = -ax * visSpd, vy = -ay * visSpd, vz = -az * visSpd;
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const f = k / 14;
        pts.push([tx + (sx - tx) * f, ty + (sy - ty) * f, tz + (sz - tz) * f]);
      }
      let cnx = cutN ? cutN[0] : ax, cny = cutN ? cutN[1] : ay, cnz = cutN ? cutN[2] : az;
      const cl = Math.hypot(cnx, cny, cnz) || 1;
      cnx /= cl; cny /= cl; cnz /= cl;
      return { tx, ty, tz, sx, sy, sz, vx, vy, vz, dist, cutN: [cnx, cny, cnz], pts };
    }

    // ---- Compute Reverse-Integrated Curved Hyperbolic Approach from Target & Entry Angle ----
    computeApproachTrajectory(tx, ty, tz, angleDeg, visSpd, speedKms = 20, steps = 28) {
      // Orthonormal tangent (downrange direction across local horizon)
      let ux = -tz, uy = 0.25, uz = tx;
      const d = tx * ux + ty * uy + tz * uz;
      ux -= tx * d; uy -= ty * d; uz -= tz * d;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;

      const rad = (angleDeg * Math.PI) / 180;
      const sinA = Math.sin(rad), cosA = Math.cos(rad);
      // Desired impact velocity vector at exact local surface radius
      let vx = (-tx * sinA + ux * cosA) * visSpd;
      let vy = (-ty * sinA + uy * cosA) * visSpd;
      let vz = (-tz * sinA + uz * cosA) * visSpd;
      const rSurf = this.getTerrainAndCraterAt(tx, ty, tz).radius;
      let x = tx * rSurf, y = ty * rSurf, z = tz * rSurf;

      // Speed-adaptive reverse RK2 hyperbolic gravity integration (exact dual of forward RK2 in step() -> 0.0° hit at all angles & speeds!)
      const gProj = this.getProjectileG(visSpd, speedKms);
      const pts = [[x, y, z]];
      const dt = Math.min(0.22, 0.075 / Math.max(0.12, visSpd));
      const maxSteps = Math.max(steps, 140);
      for (let k = 0; k < maxSteps; k++) {
        const r = Math.hypot(x, y, z) || 1;
        const g = gProj / (r * r * r);
        const ax = -x * g, ay = -y * g, az = -z * g;
        const mx = x - vx * dt * 0.5, my = y - vy * dt * 0.5, mz = z - vz * dt * 0.5;
        const rm = Math.hypot(mx, my, mz) || 1;
        const gm = gProj / (rm * rm * rm);
        x -= (vx - ax * dt * 0.5) * dt;
        y -= (vy - ay * dt * 0.5) * dt;
        z -= (vz - az * dt * 0.5) * dt;
        vx -= -mx * gm * dt;
        vy -= -my * gm * dt;
        vz -= -mz * gm * dt;
        pts.push([x, y, z]);
        if (Math.hypot(x, y, z) > 2.55) break;
      }
      return { sx: x, sy: y, sz: z, vx, vy, vz, ux, uy, uz, rSurf, gProj, pts };
    }

    // ---- Exact Predicted Impact Silhouette & Entry Trajectory (Matches launchImpactor & triggerImpact 1:1!) ----
    getPredictedImpactSilhouette(tx, ty, tz, isSurveyMode = false, rightRef = null, isCutTarget = false, cutN = null) {
      const { diam, speed, angle, mat, shape = 'sphere', orient = 'headon' } = this.cfg;
      // Enforce single damaged world at a time: clear any prior damaged world's saved state
      if (this.damagedBodyKey && this.damagedBodyKey !== this.bodyKey) {
        delete this.bodyStates[this.damagedBodyKey];
      }
      this.damagedBodyKey = this.bodyKey;
      const phys = computeImpactPhysics(diam, speed, angle, mat, shape, orient, this.body);
      const stretch = phys.craterStretch || 1.0;
      const { craterRad: globeCraterRad } = computeCraterVisuals(phys, angle, phys.isAirburst, false, this.body);
      const rBodyKm = (this.body && this.body.radiusKm) || R_EARTH_KM;
      // 1:1 exact predicted final crater radius in Survey (10 cm to 1,000+ km); slim laser-ring floor only from orbit on Globe
      const craterRad = isSurveyMode
        ? Math.max(4e-7, globeCraterRad)
        : Math.max(0.0045, globeCraterRad);

      if (this.mode === 'horizon') {
        const visSpd = this.computeVisualSpeed(speed);
        const hTraj = this.computeHorizonTrajectory(tx, ty, tz, angle, visSpd);
        return {
          craterRad: craterRad * 1.45, stretch: 1.0, axX: 1, axY: 0, axZ: 0,
          hx: hTraj.hx, hy: hTraj.hy, hz: hTraj.hz,
          sx: hTraj.sx, sy: hTraj.sy, sz: hTraj.sz,
          vx: hTraj.vx, vy: hTraj.vy, vz: hTraj.vz,
          pts: hTraj.pts
        };
      }

      if (isCutTarget && !isSurveyMode && (this.mode === 'cutaway' || this.mode === 'hemi')) {
        const visSpd = this.computeVisualSpeed(speed);
        const cTraj = this.computeCutawayTrajectory(tx, ty, tz, cutN, angle, visSpd);
        return {
          craterRad, stretch, axX: 1, axY: 0, axZ: 0,
          isCutTarget: true, cutN: cTraj.cutN, dist: cTraj.dist,
          tx: cTraj.tx, ty: cTraj.ty, tz: cTraj.tz,
          sx: cTraj.sx, sy: cTraj.sy, sz: cTraj.sz,
          vx: cTraj.vx, vy: cTraj.vy, vz: cTraj.vz,
          pts: cTraj.pts
        };
      }

      const tl = Math.hypot(tx, ty, tz) || 1;
      const nx = tx / tl, ny = ty / tl, nz = tz / tl;
      if (isSurveyMode) {
        const surfT = this.getTerrainAndCraterAt(nx, ny, nz);
        const rT = surfT.radius;
        const rr = rightRef || this.shipRight;
        const rDot = rr[0] * nx + rr[1] * ny + rr[2] * nz;
        let ux = rr[0] - nx * rDot, uy = rr[1] - ny * rDot, uz = rr[2] - nz * rDot;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        const radA = (Math.max(12, Math.min(89, angle)) * Math.PI) / 180;
        const sA = Math.sin(radA), cA = Math.cos(radA);

        // Accurate scale-aware Survey entry corridor: 12-110 km for cm/meter meteors -> 0.08-0.45 R_body for km/planetoid killers!
        const altKm = Math.max(0, this.shipTrueAltKm || 0);
        const bodyAtmoScale = Math.max(0.45, Math.min(2.2, rBodyKm / R_EARTH_KM));
        let entryAltKm;
        if (diam <= 500) {
          const logD = Math.log10(Math.max(0.01, diam)); // -2 (1 cm) .. 2.7 (500 m)
          entryAltKm = (12.0 + Math.pow(Math.max(0, logD + 2.0) / 4.7, 1.15) * 98.0) * Math.min(1.0, bodyAtmoScale);
        } else {
          const kmT = Math.max(0, Math.min(1, Math.log10(diam / 500) / Math.log10(3500000 / 500)));
          const loAlt = 110.0 * Math.min(1.0, bodyAtmoScale);
          const hiAlt = Math.max(loAlt + 200, rBodyKm * 0.45);
          entryAltKm = loAlt + Math.pow(kmT, 0.85) * (hiAlt - loAlt);
        }
        // Always start cleanly above camera altitude and airburst detonation altitude
        entryAltKm = Math.max(entryAltKm, altKm * 1.45, (phys.airburstKm || 0) * 1.65);
        const entryDist = Math.max(0.0018, Math.min(0.55, (entryAltKm / Math.max(0.42, sA)) / rBodyKm));

        // Physically faithful approach speed (~speedKms / rBodyKm) with smooth compression only for long km-scale waits & 0.9c readability!
        const impScaleNow = 0.18 + 0.18 * Math.min(1, Math.max(0, (altKm - 35) / 2200));
        const rawRealT = (entryDist * rBodyKm) / Math.max(1.0, speed);
        let desiredRealT;
        if (rawRealT < 0.16) desiredRealT = 0.16;
        else if (rawRealT <= 4.5) desiredRealT = rawRealT;
        else desiredRealT = 4.5 + Math.log1p((rawRealT - 4.5) * 0.28) * 1.45;
        const desiredSimT = Math.max(0.025, desiredRealT * impScaleNow);
        const locSpd = entryDist / desiredSimT;

        const vx = (-nx * sA + ux * cA) * locSpd;
        const vy = (-ny * sA + uy * cA) * locSpd;
        const vz = (-nz * sA + uz * cA) * locSpd;
        const sx = nx * rT - vx * desiredSimT, sy = ny * rT - vy * desiredSimT, sz = nz * rT - vz * desiredSimT;
        const pts = [];
        for (let k = 0; k <= 14; k++) {
          const f = k / 14;
          pts.push([nx * rT + (sx - nx * rT) * f, ny * rT + (sy - ny * rT) * f, nz * rT + (sz - nz * rT) * f]);
        }
        return { craterRad, stretch, axX: ux, axY: uy, axZ: uz, sx, sy, sz, vx, vy, vz, rT, entryDist, pts };
      } else {
        const visSpd = this.computeVisualSpeed(speed);
        const traj = this.computeApproachTrajectory(nx, ny, nz, angle, visSpd, speed, 28);
        return { craterRad, stretch, axX: traj.ux, axY: traj.uy, axZ: traj.uz, sx: traj.sx, sy: traj.sy, sz: traj.sz, vx: traj.vx, vy: traj.vy, vz: traj.vz, pts: traj.pts };
      }
    }

    // ---- Survey / Ground Strike Confirmation + 03-02-01 Countdown (Strict Anti-Spam!) ----
    notifyStrikeState() {
      if (this.onStrikeStateChange) this.onStrikeStateChange(this.surveyStrikeState, this.strikeCountdown);
    }

    armSurveyStrike() {
      if (this.warpState && this.warpState.active) return false;
      if (this.disintegrated) {
        const bName = (this.body ? this.body.name : 'Earth').toUpperCase();
        if (this.onImpactEvent) this.onImpactEvent(`${bName} DISINTEGRATED · PRESS RESET (R) TO REBUILD`);
        return false;
      }
      if (this.surveyStrikeState !== 'idle') return false;
      this.resetTouchControls();
      this.lockedStrikeTarget = null;
      this.surveyAimTarget = null;
      this.surveyStrikeState = 'targeting';
      this.notifyStrikeState();
      this.needsRender = true;
      return true;
    }

    pickSurveyStrikeTarget(targetObj) {
      if (this.disintegrated) {
        const bName = (this.body ? this.body.name : 'Earth').toUpperCase();
        if (this.onImpactEvent) this.onImpactEvent(`${bName} DISINTEGRATED · PRESS RESET (R) TO REBUILD`);
        return false;
      }
      if (this.surveyStrikeState !== 'targeting' && this.surveyStrikeState !== 'armed') return false;
      if (!targetObj) return false;
      const rightRef = [this.shipRight[0], this.shipRight[1], this.shipRight[2]];
      this.lockedStrikeTarget = {
        x: targetObj.x, y: targetObj.y, z: targetObj.z, r: targetObj.r || 1.0,
        rightRef
      };
      this.surveyStrikeState = 'armed';
      this.notifyStrikeState();
      this.needsRender = true;
      return true;
    }

    confirmSurveyStrike() {
      if (this.surveyStrikeState !== 'armed' || !this.lockedStrikeTarget) return false;
      this.surveyStrikeState = 'countdown';
      this.strikeCountdown = 3.0;
      this.strikeLastTick = 4;
      this.sound.playCountdownTick(3);
      this.strikeLastTick = 3;
      this.notifyStrikeState();
      this.needsRender = true;
      return true;
    }

    cancelSurveyStrike(force = false) {
      if (!force && this.surveyStrikeState === 'inbound') return false;
      this.surveyStrikeState = 'idle';
      this.lockedStrikeTarget = null;
      this.surveyAimTarget = null;
      this.strikeCountdown = 0;
      this.strikeCooldown = 0;
      this.notifyStrikeState();
      this.needsRender = true;
      return true;
    }

    // ---- Launch 3D Impactor (Supports Shapes, Attitude/Rotation, Spherical + Cutaway/Slice Interior + Exact Horizon!) ----
    launchImpactor(targetDir, fromSurveyCountdown = false, isCutTarget = false, cutN = null) {
      if (this.disintegrated) {
        const bName = (this.body ? this.body.name : 'Earth').toUpperCase();
        if (this.onImpactEvent) this.onImpactEvent(`${bName} DISINTEGRATED · PRESS RESET (R) TO REBUILD`);
        return null;
      }
      // In Survey mode, force Arm -> Pick Spot -> Confirm -> 3s Countdown flow (never direct spam!)
      if (this.mode === 'survey' && !fromSurveyCountdown) {
        if (this.surveyStrikeState === 'idle') {
          this.armSurveyStrike();
        } else if ((this.surveyStrikeState === 'targeting' || this.surveyStrikeState === 'armed') && targetDir && Number.isFinite(targetDir[0])) {
          const rT = this.getTerrainAndCraterAt(targetDir[0], targetDir[1], targetDir[2]).radius;
          this.pickSurveyStrikeTarget({ x: targetDir[0], y: targetDir[1], z: targetDir[2], r: rT });
        } else if (this.surveyStrikeState === 'armed') {
          this.confirmSurveyStrike();
        }
        return null;
      }
      const { diam, speed, angle, mat, shape = 'sphere', orient = 'headon' } = this.cfg;
      // Enforce single damaged world at a time: clear any prior damaged world's saved state
      if (this.damagedBodyKey && this.damagedBodyKey !== this.bodyKey) {
        delete this.bodyStates[this.damagedBodyKey];
      }
      this.damagedBodyKey = this.bodyKey;
      const matDef = IMPACTOR_MATS[mat];
      const shapeDef = IMPACTOR_SHAPES[shape] || IMPACTOR_SHAPES.sphere;
      const orientDef = IMPACTOR_ORIENTS[orient] || IMPACTOR_ORIENTS.headon;
      const phys = computeImpactPhysics(diam, speed, angle, mat, shape, orient, this.body);
      const logE = Math.log10(Math.max(1e4, phys.energyJ));

      const rBodyKmL = this.getBodyRadiusKm();
      const trueRadUnits = (diam * 0.5) / (rBodyKmL * 1000);
      // True physical 1:1 projectile radius (up to 1.25 R_body so Moon-sized Theia is never crushed!) with subtle pinpoint floor for tiny bolides!
      const minPinpoint = Math.min(0.0065, Math.max(0.0022, (this.dist || 4.0) * 0.0014));
      let visR = Math.max(minPinpoint, Math.min(1.25, trueRadUnits));
      const visSpd = this.computeVisualSpeed(speed);

      // 3D Horizon Slab exact ballistic parabola trajectory (1:1 with preview dotted line!)
      if (this.mode === 'horizon') {
        const rawX = targetDir ? targetDir[0] : ((Math.random() - 0.5) * 1.4);
        const rawZ = targetDir ? targetDir[2] : 0.15;
        const hTraj = this.computeHorizonTrajectory(rawX, 0, rawZ, angle, visSpd);
        this.projectiles.push({
          x: hTraj.sx, y: hTraj.sy, z: hTraj.sz,
          vx: hTraj.vx, vy: hTraj.vy, vz: 0,
          tx: hTraj.hx, ty: hTraj.hy, tz: hTraj.hz,
          tRem: hTraj.T,
          downX: 1, downY: 0, downZ: 0,
          angle, visR, diam, speed, mat, matDef, shape, shapeDef, orient, orientDef, phys, logE,
          airburstRisk: phys.isAirburst,
          airburstR: hTraj.hy + 0.16 + (phys.airburstKm / 60) * 0.25,
          heat: 0, pierceMode: mat === 'exotic', piercedEntry: false, skipped: false, age: 0,
          isHorizon: true, isCutTarget: false
        });
        this.impactCount++;
        this.needsRender = true;
        this.sound.playWhoosh();
        return phys;
      }

      // Direct interior Cutaway / Slice wall strike (NEVER normalized out to r=1.0!)
      if (isCutTarget && this.mode !== 'survey' && (this.mode === 'cutaway' || this.mode === 'hemi') && targetDir && Number.isFinite(targetDir[0])) {
        const cTraj = this.computeCutawayTrajectory(targetDir[0], targetDir[1], targetDir[2], cutN, angle, visSpd);
        this.projectiles.push({
          x: cTraj.sx, y: cTraj.sy, z: cTraj.sz,
          vx: cTraj.vx, vy: cTraj.vy, vz: cTraj.vz,
          tx: cTraj.tx, ty: cTraj.ty, tz: cTraj.tz,
          cutN: cTraj.cutN,
          remDist: cTraj.dist,
          downX: 1, downY: 0, downZ: 0,
          angle, visR, diam, speed, mat, matDef, shape, shapeDef, orient, orientDef, phys, logE,
          airburstRisk: false, airburstR: 0,
          heat: 0, pierceMode: false, piercedEntry: false, skipped: false, age: 0,
          isHorizon: false, isSurveyEntry: false, isCutTarget: true
        });
        this.impactCount++;
        this.needsRender = true;
        this.sound.playWhoosh();
        return phys;
      }

      let tx, ty, tz;
      if (targetDir && Number.isFinite(targetDir[0])) {
        [tx, ty, tz] = targetDir;
      } else if (this.mode === 'survey') {
        const aim = this.lockedStrikeTarget || this.raycastSurveyPoint(null, null);
        tx = aim.x; ty = aim.y; tz = aim.z;
      } else {
        const aYaw = this.mode === 'hemi' ? Math.PI * 1.15 : Math.PI * 0.68 + (Math.random() - 0.5) * 0.35;
        const aLat = 0.42 + (Math.random() - 0.5) * 0.35;
        tx = Math.cos(aLat) * Math.cos(aYaw);
        ty = Math.sin(aLat);
        tz = Math.cos(aLat) * Math.sin(aYaw);
      }
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;

      let sx, sy, sz, vx, vy, vz, ux, uy, uz;
      let isSurveyEntry = false;
      let entryDist = 0.25;
      let rSurf = 1.0;
      let gProj = this.getProjectileG(visSpd, speed);
      let airburstR = phys.isAirburst ? (1.0 + Math.min(0.06, Math.max(0.003, phys.airburstKm / rBodyKmL))) : 0;
      if (this.mode === 'survey') {
        // Recompute exact trajectory using the locked target & rightRef so any option tweaked in the panel matches 1:1!
        isSurveyEntry = true;
        // True 1:1 physical projectile radius in Survey mode (10 cm to Moon-sized Theia; tiny <50m bolides get a glowing plasma sheath!)
        visR = Math.max(5e-9, Math.min(1.25, trueRadUnits));
        const lk = this.lockedStrikeTarget;
        const sil = this.getPredictedImpactSilhouette(tx, ty, tz, true, (lk && lk.rightRef) || this.shipRight);
        sx = sil.sx; sy = sil.sy; sz = sil.sz;
        vx = sil.vx; vy = sil.vy; vz = sil.vz;
        ux = sil.axX; uy = sil.axY; uz = sil.axZ;
        entryDist = sil.entryDist || 0.02;
        rSurf = sil.rT || 1.0;
        if (phys.isAirburst) airburstR = rSurf + (phys.airburstKm / rBodyKmL);
      } else {
        const traj = this.computeApproachTrajectory(tx, ty, tz, angle, visSpd, speed, 28);
        sx = traj.sx; sy = traj.sy; sz = traj.sz;
        vx = traj.vx; vy = traj.vy; vz = traj.vz;
        ux = traj.ux; uy = traj.uy; uz = traj.uz;
        rSurf = traj.rSurf || 1.0;
        gProj = traj.gProj;
      }

      this.projectiles.push({
        x: sx, y: sy, z: sz,
        vx, vy, vz,
        tx, ty, tz,
        rSurf,
        gProj,
        downX: ux, downY: uy, downZ: uz,
        angle, visR, diam, speed, mat, matDef, shape, shapeDef, orient, orientDef, phys, logE,
        airburstRisk: phys.isAirburst,
        airburstR,
        heat: 0,
        pierceMode: mat === 'exotic',
        piercedEntry: false,
        skipped: false,
        age: 0,
        isHorizon: false,
        isSurveyEntry,
        entryDist
      });

      this.impactCount++;
      this.needsRender = true;
      this.sound.playWhoosh();
      return phys;
    }

    // ---- Total Planetary Disintegration ("Wet Molten Orange with a Crispy Crust", NOT a dry exploding cookie!) ----
    triggerPlanetaryDisintegration(hitX, hitY, hitZ) {
      if (this.disintegrated) return;
      this.disintegrated = true;
      this.cancelSurveyStrike(true);
      if (this.surveyPickMode) {
        this.surveyPickMode = false;
        this.spawnHoverDir = null;
        this.spawnHoverSiteId = null;
      }
      this.projectiles.length = 0;
      if (this.onDisintegrate) this.onDisintegrate();
      this.disintegrateProg = 0.01;
      this.crustIntact = 0;
      this.oceanLiquid = 0;
      this.atmoHealth = 0;
      this.coreIntegrity = 0;
      this.hoverTarget = null;
      this.peakTemp = Math.max(this.peakTemp, 68000);
      this.shake = 0.14;
      this.sound.playPlanetBreakup(this.body ? this.body.kind : 'terrestrial');

      const b = this.body || SOLAR_BODIES.earth;
      const isIceGiant = b.kind === 'ice';
      const isGasOrStar = b.kind === 'gas' || b.kind === 'star';
      const isIcyMoon = !!(b.isIcy || b.kind === 'icy-moon');
      const coreShare = isIceGiant ? 0.22 : (b.coreR >= 0.36 ? 0.34 : 0.24);

      // Gas Giants & Sun have NO solid rock crust — spawn billowing gas/plasma clouds only (0 solid rock chunks)!
      if (!isGasOrStar) {
        const nChunks = isIceGiant ? 34 : 52;
        for (let k = 0; k < nChunks; k++) {
          const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
          const dx = s * Math.cos(a), dy = u, dz = s * Math.sin(a);
          const layerRoll = k / nChunks;
          let r0, sx, sy, sz, col, heat, speed, lumpy, viscous, chunkMesh, rotM = null, hingeAxis = null, hingeRate = 0;

          if (layerRoll < coreShare) {
            // INNER CORE SHRAPNEL: dense faceted metallic Fe-Ni nuggets (or rocky core shards for icy moons/ice giants)!
            r0 = 0.05 + Math.random() * Math.max(0.18, (b.coreR || 0.24) * 0.85);
            const bSz = 0.08 + Math.random() * 0.095;
            sx = bSz * (0.85 + Math.random() * 0.45); sy = bSz * (0.78 + Math.random() * 0.42); sz = bSz * (0.85 + Math.random() * 0.45);
            col = isIceGiant ? [0.46, 0.56, 0.66] : (isIcyMoon ? [0.54, 0.50, 0.46] : [0.95, 0.78, 0.48]);
            heat = (isIceGiant || isIcyMoon) ? 0.28 : 1.55;
            speed = 0.022 + Math.random() * 0.068;
            lumpy = 0.15;
            viscous = 0.75; // Faceted metallic/rocky core shard shader path!
            chunkMesh = 'core';
          } else if (isIceGiant || layerRoll < 0.66) {
            // MANTLE LOBES: viscous molten silicate magma (rocky worlds) OR glossy cyan cryo-slush (ice giants & icy moons)!
            r0 = 0.28 + Math.random() * 0.42;
            const bSz = 0.11 + Math.random() * 0.13;
            sx = bSz * (0.85 + Math.random() * 0.45); sy = bSz * (0.78 + Math.random() * 0.35); sz = bSz * (0.85 + Math.random() * 0.45);
            col = (isIceGiant || isIcyMoon) ? [0.18, 0.54, 0.86] : [0.84, 0.24, 0.06];
            heat = (isIceGiant || isIcyMoon) ? 0.45 : 1.35;
            speed = 0.045 + Math.random() * 0.115;
            lumpy = 0.24;
            viscous = 1.0; // Viscous fluid lobe shader path!
            chunkMesh = 'mantle';
          } else {
            // OUTER SHELL CRUST PLATES: curved polygonal spherical-cap plates aligned TANGENT to the shell, peeling & hinging outward!
            r0 = 0.80 + Math.random() * 0.18;
            const bSz = 0.13 + Math.random() * 0.14;
            sx = bSz * (1.15 + Math.random() * 0.75);
            sy = bSz * (0.16 + Math.random() * 0.12);
            sz = bSz * (1.05 + Math.random() * 0.65);
            if (isIcyMoon) {
              col = b.surfColB ? [b.surfColB[0], b.surfColB[1], b.surfColB[2]] : [0.78, 0.86, 0.94];
              heat = 0.15;
              viscous = 0.50; // Crystalline icy crust slab shader path!
            } else {
              if (b.id === 3) col = Math.random() < 0.35 ? [0.18, 0.32, 0.26] : [0.34, 0.28, 0.22];
              else if (b.id === 4) col = [0.54, 0.55, 0.58];
              else if (b.id === 5) col = [0.58, 0.28, 0.16];
              else if (b.id === 2) col = [0.56, 0.38, 0.20];
              else if (b.surfColB) col = [b.surfColB[0], b.surfColB[1], b.surfColB[2]];
              else col = [0.36, 0.34, 0.32];
              heat = 0.65 + Math.random() * 0.35;
              viscous = 0.25; // Curved lithospheric rocky crust plate shader path!
            }
            speed = 0.085 + Math.random() * 0.17;
            lumpy = 0.2;
            chunkMesh = 'crust';
            rotM = makeTangentRotMat3(dx, dy, dz, Math.random() * Math.PI * 2);
            // Tangent hinge axis perpendicular to radial outward peel direction!
            const hx = dy * hitZ - dz * hitY, hy = dz * hitX - dx * hitZ, hz = dx * hitY - dy * hitX;
            const hl = Math.hypot(hx, hy, hz);
            hingeAxis = hl > 1e-4 ? [hx / hl, hy / hl, hz / hl] : [rotM[0], rotM[1], rotM[2]];
            hingeRate = (0.18 + Math.random() * 0.38) * (Math.random() < 0.5 ? 1 : -1);
          }

          const awayX = dx - hitX * 0.42, awayY = dy - hitY * 0.42, awayZ = dz - hitZ * 0.42;
          const al = Math.hypot(awayX, awayY, awayZ) || 1;
          this.planetChunks.push({
            x: dx * r0, y: dy * r0, z: dz * r0,
            vx: (awayX / al) * speed, vy: (awayY / al) * speed, vz: (awayZ / al) * speed,
            sx, sy, sz, lumpy, viscous, chunkMesh, rotM, hingeAxis, hingeRate,
            rx: Math.random() * 6.28, ry: Math.random() * 6.28, rz: Math.random() * 6.28,
            vrx: (Math.random() - 0.5) * (viscous > 0.85 ? 0.16 : 0.42),
            vry: (Math.random() - 0.5) * (viscous > 0.85 ? 0.16 : 0.42),
            vrz: (Math.random() - 0.5) * (viscous > 0.85 ? 0.16 : 0.42),
            color: col, heat, seed: Math.random() * 25.0
          });
        }
      }

      // Slow-drifting incandescent molten magma mist / gas clouds / cryo vapor tendrils (monumental heavy planetary pace!)
      const isIce = isIceGiant || isIcyMoon;
      for (let k = 0; k < 200; k++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const dx = s * Math.cos(a), dy = u, dz = s * Math.sin(a);
        const awayX = dx - hitX * 0.35, awayY = dy - hitY * 0.35, awayZ = dz - hitZ * 0.35;
        const al = Math.hypot(awayX, awayY, awayZ) || 1;
        const sp = 0.055 + Math.pow(Math.random(), 1.45) * 0.26;
        const fiery = Math.random() < 0.62;
        const sz = 0.065 + Math.pow(Math.random(), 1.75) * 0.36;
        const r0 = 0.22 + Math.random() * 0.72;
        this.spawnParticle(
          dx * r0, dy * r0, dz * r0,
          (awayX / al) * sp, (awayY / al) * sp, (awayZ / al) * sp,
          fiery ? (isIce ? 0.45 : 0.98) : (0.28 + Math.random() * 0.14),
          fiery ? (isIce ? 0.82 : (0.40 + Math.random() * 0.32)) : (0.24 + Math.random() * 0.12),
          fiery ? (isIce ? 1.00 : 0.10) : (0.22 + Math.random() * 0.10),
          fiery ? (0.24 + Math.random() * 0.16) : (0.24 + Math.random() * 0.16),
          sz, 1.0, 14.0 + Math.random() * 14.0, fiery ? 2600 : 750, 0.0
        );
      }
      // Cohesive molten droplets & glowing crust embers (restrained count & heavy slow drift!)
      for (let k = 0; k < 240; k++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const dx = s * Math.cos(a), dy = u, dz = s * Math.sin(a), sp = 0.06 + Math.random() * 0.30;
        const isEmber = k > 80;
        this.spawnParticle(
          dx * (0.12 + Math.random() * 0.84), dy * (0.12 + Math.random() * 0.84), dz * (0.12 + Math.random() * 0.84),
          dx * sp, dy * sp, dz * sp,
          isEmber ? 1.0 : 0.42, isEmber ? (0.56 + Math.random() * 0.34) : 0.32, isEmber ? 0.16 : 0.26,
          0.92, 0.007 + Math.pow(Math.random(), 2.2) * 0.018, isEmber ? 2.0 : 0.0,
          14.0 + Math.random() * 14.0, isEmber ? 4600 : 1800, 0.0
        );
      }
      for (let k = 0; k < 28; k++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = 0.04 + Math.random() * 0.16;
        this.spawnParticle(0, 0, 0, s * Math.cos(a) * sp, u * sp, s * Math.sin(a) * sp, 1.0, 0.82, 0.45, 0.80, 0.32 + Math.random() * 0.28, 2.0, 2.6 + Math.random() * 1.8, 7200, 0.0);
      }
      if (this.onImpactEvent) this.onImpactEvent(`${b.name.toUpperCase()} DISINTEGRATED · BINDING ENERGY EXCEEDED`);
    }

    // ---- Record Up to 100 Planet Impact / Exit Sites (Deduplicated: Never Two Spots Within 10 Miles!) ----
    recordImpactSite(nx, ny, nz, craterKm, craterRad, diam, tonsTNT, isOcean, isAirburst, isExit = false) {
      const MAX_SITES = 100;
      const MIN_SEP_RAD = (10.0 * 1.60934) / this.getBodyRadiusKm(); // 10 miles great-circle minimum spacing
      let merged = null;
      for (let i = 0; i < this.impactSites.length; i++) {
        const s = this.impactSites[i];
        const ch = Math.hypot(nx - s.dir[0], ny - s.dir[1], nz - s.dir[2]);
        const ang = 2.0 * Math.asin(Math.min(1.0, ch * 0.5));
        if (ang < MIN_SEP_RAD) {
          merged = s;
          break;
        }
      }
      if (merged) {
        merged.hits = (merged.hits || 1) + 1;
        if (craterKm > merged.craterKm) {
          merged.dir = [nx, ny, nz];
          merged.craterKm = craterKm;
          merged.craterRad = craterRad;
          merged.diam = diam;
          merged.tonsTNT = tonsTNT;
          merged.isAirburst = isAirburst;
          merged.isExit = !!isExit;
        }
        return merged;
      }
      const site = {
        id: ++this._impactSiteSeq,
        dir: [nx, ny, nz],
        craterKm,
        craterRad,
        diam,
        tonsTNT,
        isOcean,
        isAirburst,
        isExit: !!isExit,
        biome: this.getShipBiome([nx, ny, nz]),
        hits: 1
      };
      if (this.impactSites.length >= MAX_SITES) {
        // Evict smallest/oldest impact site to keep the 100 most notable distinct landing spots
        let evictIdx = 0, lowest = Infinity;
        for (let i = 0; i < this.impactSites.length; i++) {
          const s = this.impactSites[i];
          const score = Math.log10(Math.max(1e-4, s.craterKm) + 1e-4) + i * 0.015;
          if (score < lowest) { lowest = score; evictIdx = i; }
        }
        this.impactSites.splice(evictIdx, 1);
      }
      this.impactSites.push(site);
      return site;
    }

    // ---- Smoothly Rotate Globe Camera to Face Any Unit Surface Direction ----
    focusGlobeOnDir(dir) {
      if (!dir) return;
      const [nx, ny, nz] = dir;
      this.targetPitch = Math.max(-1.32, Math.min(1.32, Math.asin(Math.max(-1, Math.min(1, ny)))));
      const rawYaw = Math.atan2(nz, nx);
      const TWO_PI = Math.PI * 2;
      let delta = ((rawYaw - this.targetYaw + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
      this.targetYaw += delta;
      this.needsRender = true;
    }

    // ---- Find Closest Front-Facing Impact Site Pin Near Screen Pointer (Survey Pick Mode) ----
    pickImpactSiteAtScreen(clientX, clientY, maxPx = 22) {
      if (!this.impactSites.length) return null;
      const rect = this.canvas.getBoundingClientRect();
      const dpr = this.canvas.width / Math.max(1, rect.width);
      const sx = (clientX - rect.left) * dpr;
      const sy = (clientY - rect.top) * dpr;
      const thresh = maxPx * dpr;
      let best = null, bestD = thresh;
      for (let i = 0; i < this.impactSites.length; i++) {
        const s = this.impactSites[i];
        const d = s.dir;
        const toCam = d[0] * this.camPos[0] + d[1] * this.camPos[1] + d[2] * this.camPos[2];
        if (toCam < 0.12) continue;
        const surf = this.getTerrainAndCraterAt(d[0], d[1], d[2]);
        const pt = project3D(this.vpMat, d[0] * surf.radius, d[1] * surf.radius, d[2] * surf.radius, this.canvas.width, this.canvas.height);
        if (!pt || pt[2] > 1.0) continue;
        const distPx = Math.hypot(pt[0] - sx, pt[1] - sy);
        if (distPx < bestD) { bestD = distPx; best = s; }
      }
      return best;
    }

    // ---- Trigger 3D Impact / Airburst / Grazing Skip (Oblique Downrange Ejecta + Interior Cutaway Support!) ----
    triggerImpact(px, py, pz, proj, isAirburst, isAntipode = false, isSkip = false) {
      const isHoriz = !!proj.isHorizon;
      const isCut = !!proj.isCutTarget;
      const len = Math.hypot(px, py, pz) || 1;
      let nx, ny, nz;
      if (isHoriz) {
        nx = 0; ny = 1; nz = 0;
      } else if (isCut && proj.cutN) {
        nx = proj.cutN[0]; ny = proj.cutN[1]; nz = proj.cutN[2];
      } else {
        nx = px / len; ny = py / len; nz = pz / len;
      }
      const E = proj.logE;
      const sinA = Math.max(0.18, Math.sin((proj.angle * Math.PI) / 180));
      const obliquity = isAntipode ? 0 : Math.cos((proj.angle * Math.PI) / 180);

      const b = this.body || SOLAR_BODIES.earth;
      const isSolidBody = b.hasSolidSurface !== false;
      const arch = b.impactArchetype || 'terrestrial';
      const landH = isHoriz
        ? continentHeightCPU((px * 1.15 + 1.3 - 1.3) / 2.15, (0.65 + 0.7) / 2.15, (pz * 1.15 + 2.1 - 2.1) / 2.15)
        : continentHeightCPU(nx, ny, nz);
      const seaLevel = (isHoriz ? 0.485 : 0.505) - (1.0 - this.oceanLiquid / 100) * 0.24;
      const isOcean = !!b.hasOcean && landH <= seaLevel && !isAirburst && !isAntipode;

      // Layer Hardness & Material Response Physics:
      // - Deep Ocean: hydrostatic water cushioning (reduces crustal shatter on <1 km impacts, boosts supersonic water crown & steam!)
      // - Polar/Glacial Ice: lower shear strength -> 1.32x wider, shallower bright fractured ice crater + cryo-steam!
      // - Cutaway Interior (Mantle / Liquid Outer Core): ductile plastic melt & viscous core splash instead of dry rock shatter!
      // - Gas / Ice Giants: zero solid crust -> fluid atmospheric cloud deformation & sheared vortex storms!
      const latAbsPre = Math.abs(ny);
      const elevNPre = Math.max(0, Math.min(1, (landH - seaLevel) / 0.20));
      const isGlacierPre = (b.id === 3 && !isOcean && !isAirburst && (latAbsPre > 0.78 || elevNPre > 0.68));
      const hitRadPre = isCut ? Math.hypot(px, py, pz) : 1.0;
      const outerCoreRPre = b.outerCoreR || 0.48;
      const cutLayer = !isCut ? 'crust' : (hitRadPre < outerCoreRPre ? 'core' : (hitRadPre < 0.90 ? 'mantle' : 'crust'));
      const waterCushion = (isOcean && this.oceanLiquid > 25) ? (proj.diam < 800 ? 0.42 : (proj.diam < 6000 ? 0.72 : 0.92)) : 1.0;

      // True physical crater radius & depth modulated by target layer hardness!
      let stretch = proj.phys.craterStretch || 1.0;
      if (proj.orient === 'tumbling' && proj.shapeDef && proj.shapeDef.stretchSide > 1.05) {
        const liveSide = Math.abs(Math.sin(proj.age * 4.2));
        stretch = 1.0 + (proj.shapeDef.stretchSide - 1.0) * liveSide;
      }
      const rawCrater = computeCraterVisuals(proj.phys, proj.angle, isAirburst, isSkip, this.body);
      const craterRad = isGlacierPre ? Math.min(0.85, rawCrater.craterRad * 1.32) : rawCrater.craterRad;
      const craterDepth = !isSolidBody
        ? 0.0
        : (isOcean ? rawCrater.craterDepth * waterCushion : (isGlacierPre ? rawCrater.craterDepth * 0.78 : rawCrater.craterDepth));
      const heatLvl = Math.max(0.04, Math.min(3.5, Math.max(0, E - 9.0) * 0.165)) * (cutLayer === 'core' ? 1.45 : (cutLayer === 'mantle' ? 1.25 : 1.0));
      // Normalized visual effect scale (0.006 for 1 cm pebble -> 1.0 for Chicxulub / continent-killers!)
      const fxScale = Math.max(0.006, Math.min(1.0, Math.pow(craterRad / 0.045, 0.62)));
      const hasGlobalShock = (E >= 16.0 || (!isSolidBody && E >= 15.0)) && !isSkip;
      // Majestic planetary-scale shockwave (~4x slower: 0.068-0.160 rad/s on Earth, scaled gently by body radius!)
      const rBodyKmS = this.getBodyRadiusKm();
      const bodyRadScale = Math.max(0.45, Math.min(1.65, Math.pow(R_EARTH_KM / rBodyKmS, 0.35)));
      const shockSpeed = hasGlobalShock ? (0.068 + Math.min(0.092, Math.max(0, E - 14) * 0.0046)) * bodyRadScale * (isSolidBody ? 1.0 : 0.78) : 0.0;
      const maxShockRad = hasGlobalShock ? Math.min(Math.PI * 1.08, 0.14 + Math.max(0, E - 16.0) * 0.28) : 0.0;
      const impSurfR = (isHoriz || isCut) ? 1.0 : this.getTerrainAndCraterAt(nx, ny, nz).radius;

      // Compute impact tangent elongation axis for directional craters (broadside rods/discs)
      const vDotN0 = proj.vx * nx + proj.vy * ny + proj.vz * nz;
      let axX = proj.vx - nx * vDotN0, axY = proj.vy - ny * vDotN0, axZ = proj.vz - nz * vDotN0;
      const axL = Math.hypot(axX, axY, axZ);
      if (axL > 0.001) { axX /= axL; axY /= axL; axZ /= axL; }
      else { const fallback = norm3([-nz, 0.1, nx]); axX = fallback[0]; axY = fallback[1]; axZ = fallback[2]; }

      // Record impact / antipodal exit site for Survey landing spot picker (up to 100 deduplicated sites >= 10 miles apart!)
      if (!isHoriz && !isCut && !isSkip) {
        this.recordImpactSite(nx, ny, nz, proj.phys.craterKm, craterRad, proj.diam, proj.phys.tonsTNT, isOcean, isAirburst, isAntipode);
      }

      // Smart eviction when > MAX_IMPACTS (now also records Cutaway interior mantle/core melt craters via stretch = -1.0!)
      if (this.impacts.length >= MAX_IMPACTS) {
        let evictIdx = 0, lowestScore = 1e9;
        for (let i = 0; i < this.impacts.length; i++) {
          const im = this.impacts[i];
          const score = im.craterRad * 4.0 + im.craterDepth * 8.0 + Math.exp(-im.age * 0.15);
          if (score < lowestScore) { lowestScore = score; evictIdx = i; }
        }
        this.impacts.splice(evictIdx, 1);
      }
      this.impacts.push({
        nx: (isHoriz || isCut) ? px : nx,
        ny: (isHoriz || isCut) ? py : ny,
        nz: (isHoriz || isCut) ? pz : nz,
        axX, axY, axZ,
        stretch: isCut ? -1.0 : stretch,
        craterRad, craterDepth: isCut ? 0.0 : craterDepth, age: 0.01, heatLvl,
        shockRad: hasGlobalShock ? 0.01 : 0.0, shockSpeed, maxShockRad,
        rSurf: impSurfR,
        isExit: !!isAntipode,
        shipHitShock: false,
        antipodeTriggered: false
      });
      this.syncImpactUniforms();

      // Release locked Survey strike marker into a clean anti-spam cooldown once impactor hits!
      if (proj.isSurveyEntry || (this.mode === 'survey' && this.surveyStrikeState === 'inbound')) {
        this.lockedStrikeTarget = null;
        this.surveyStrikeState = 'cooldown';
        this.strikeCooldown = 2.4;
        this.notifyStrikeState();
      }

      // Blinding thermal flash + engulfing pyroclastic cloud whiteout scaled to true impact size!
      if (this.mode === 'survey' && !this.disintegrated && !isHoriz) {
        const sr = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        const blastBodyKm = this.getBodyRadiusKm();
        const angShip = 2.0 * Math.asin(Math.min(1, Math.hypot(this.shipPos[0] / sr - nx, this.shipPos[1] / sr - ny, this.shipPos[2] / sr - nz) * 0.5));
        const flashRange = Math.max(0.00020, Math.min(1.2, craterRad * 4.5));
        const dustRange  = Math.min(0.65, craterRad * 2.1);
        const maxFlashAltKm = Math.max(1.5, Math.min(140, craterRad * blastBodyKm * 12.0));
        if (angShip < flashRange && this.shipTrueAltKm < maxFlashAltKm) {
          const prox = Math.pow(1.0 - angShip / flashRange, 1.35) * Math.max(0.25, 1.0 - this.shipTrueAltKm / maxFlashAltKm) * Math.min(1.0, 0.25 + fxScale * 0.9);
          this.shipBlastFlash = Math.min(1.0, Math.max(this.shipBlastFlash || 0, prox * (0.65 + Math.min(0.45, heatLvl * 0.22))));
          if (angShip < dustRange && this.shipTrueAltKm < Math.max(0.15, craterRad * blastBodyKm * 4.5)) {
            const dProx = Math.pow(1.0 - angShip / Math.max(1e-6, dustRange), 1.2);
            this.shipBlastDust = Math.min(1.0, Math.max(this.shipBlastDust || 0, dProx * Math.min(1.0, 0.35 + fxScale)));
          }
          this.shipBounceShake = Math.min(1.0, (this.shipBounceShake || 0) + prox * 0.52);
        }
      }

      // Update Telemetry & Cumulative Binding Energy
      const peakT = Math.min(55000, Math.pow(10, Math.min(4.74, 2.5 + Math.max(0, E - 9) * 0.145)));
      if (peakT > this.peakTemp) this.peakTemp = peakT;
      this.bindingPctTotal += proj.phys.bindPct;

      if (!isAirburst && !isSkip) {
        const dmgScale = Math.pow(craterRad, 1.55) * 44;
        // Deep water cushions seafloor crust from small/medium impacts; gas/ice giants absorb energy into atmosphere!
        const crustCushion = isOcean ? (0.32 + 0.38 * waterCushion) : (cutLayer === 'crust' ? 1.0 : 0.35);
        this.crustIntact = Math.max(0, this.crustIntact - dmgScale * crustCushion);
        // Physical ocean vaporization vs Earth's ~3.6e27 J total ocean boil-off energy (+ small local caldera loss)
        const oceanBoilPct = (proj.phys.energyJ / 3.6e27) * 100.0 + (isOcean ? Math.min(8.0, craterRad * 18.0) : 0.0);
        this.oceanLiquid = Math.max(0, this.oceanLiquid - oceanBoilPct);
        this.atmoHealth  = Math.max(0, this.atmoHealth  - Math.max(0, (E - 20.5) * 4.8));
        if (craterDepth > 0.25 || proj.mat === 'exotic' || cutLayer === 'core') {
          this.coreIntegrity = Math.max(0, this.coreIntegrity - (proj.mat === 'exotic' ? 16 : (cutLayer === 'core' ? Math.max(6, dmgScale * 0.85) : (craterDepth - 0.22) * 145)));
        }
        // Physically conserved cumulative binding-energy disintegration (100% E_bind required; regional tectonic plates crack earlier via crustIntact!)
        this.targetBreakage = Math.min(1.25, this.bindingPctTotal / 100.0);

        if (this.bindingPctTotal >= 100.0 && !this.disintegrated && !isHoriz) {
          this.triggerPlanetaryDisintegration(nx, ny, nz);
          return;
        }
      } else if (E > 15.5) {
        this.atmoHealth = Math.max(0, this.atmoHealth - Math.min(1.5, (E - 15.5) * 0.25));
      }

      const shakeAmt = E > 14.2 ? Math.min(0.09, (E - 14.2) * 0.0045) : 0.0;
      this.shake = Math.min(0.09, this.shake + shakeAmt);
      let impactDistScale = Math.max(0.62, Math.min(1.0, 1.85 / Math.max(1.2, this.dist || 3.0)));
      if (this.mode === 'survey') {
        const srI = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        const angShipI = 2.0 * Math.asin(Math.min(1, Math.hypot(this.shipPos[0] / srI - nx, this.shipPos[1] / srI - ny, this.shipPos[2] / srI - nz) * 0.5));
        impactDistScale = Math.max(0.48, Math.min(1.0, 0.48 + 0.52 * Math.exp(-angShipI * 2.2)));
      }
      this.sound.playImpact(E, {
        isVacuum: !(this.body && this.body.hasAtmo),
        isOcean,
        isAirburst,
        distScale: impactDistScale
      });

      // Project projectile velocity onto impact tangent plane -> true DOWNRANGE vector D!
      const vDotN = proj.vx * nx + proj.vy * ny + proj.vz * nz;
      let t1x = proj.vx - nx * vDotN;
      let t1y = proj.vy - ny * vDotN;
      let t1z = proj.vz - nz * vDotN;
      let l1 = Math.hypot(t1x, t1y, t1z);
      if (l1 < 0.001) {
        t1x = -nz; t1y = 0; t1z = nx;
        l1 = Math.hypot(t1x, t1y, t1z) || 1;
        if (l1 < 0.01) { t1x = 1; t1y = 0; t1z = 0; l1 = 1; }
      }
      t1x /= l1; t1y /= l1; t1z /= l1; // t1 = unit DOWNRANGE vector!
      const t2x = ny * t1z - nz * t1y;
      const t2y = nz * t1x - nx * t1z;
      const t2z = nx * t1y - ny * t1x;

      // Helper: sample azimuth biased downrange on oblique impacts (creates real uprange forbidden zone!)
      const sampleAzimuth = () => {
        if (obliquity < 0.2) return Math.random() * Math.PI * 2;
        const spread = Math.PI * (1.0 - obliquity * 0.62);
        return (Math.random() - 0.5) * 2.0 * spread;
      };

      // 0. Sculpted 3D Viscous Molten / Water / Gas-Plume / Cryo-Geyser / Solar-CME Splash Crown!
      if (!isAirburst && !isSkip && craterRad >= 0.00004) {
        let crownKind;
        if (arch === 'star') crownKind = 4.0;
        else if (arch === 'gas') crownKind = 3.0;
        else if (arch === 'ice') crownKind = 3.5;
        else if (isOcean) crownKind = 0.0;
        else if (b.id === 2 || E >= 19.5 || craterDepth > 0.10) crownKind = 2.0;
        else crownKind = 1.0;

        const surfR = impSurfR;
        const cBaseR = Math.max(proj.visR * 0.95, craterRad * (isSolidBody ? (isOcean ? 0.54 : 0.46) : 0.62));
        const atmoCap = !isSolidBody
          ? Math.min(0.28, 0.14 + craterRad * 0.48)
          : (proj.diam >= 150000 ? Math.min(0.20, 0.095 + (proj.diam / 3500000) * 0.10) : 0.095);
        // Water & fluid gas/ice giants form taller hydraulic/fluid plume crowns than stiff solid rock!
        const hMult = arch === 'star' ? 1.38 : (!isSolidBody ? 1.34 : (isOcean ? 1.25 : (cutLayer !== 'crust' ? 1.15 : 0.85)));
        const cMaxH = Math.min(atmoCap, Math.max(craterRad * hMult, proj.visR * 1.05));
        if (this.crowns.length >= 6) this.crowns.shift();
        this.crowns.push({
          ox: (isHoriz || isCut) ? px : nx * surfR,
          oy: (isHoriz || isCut) ? py : ny * surfR,
          oz: (isHoriz || isCut) ? pz : nz * surfR,
          nx, ny, nz,
          dx: t1x, dy: t1y, dz: t1z,
          obliquity,
          baseR: cBaseR,
          maxH: cMaxH,
          age: 0,
          dur: Math.min(2.6, (isSolidBody ? 0.95 : 1.75) + craterRad * 1.6),
          kind: isCut ? 2.0 : crownKind,
          heatLvl,
          seed: Math.random() * 25.0
        });
      }

      const velScale = Math.max(0.015, Math.min(1.0, Math.pow(fxScale, 0.72)));
      const szScale  = Math.max(0.008, fxScale);
      const spawnR   = isCut ? 0 : (impSurfR + Math.min(0.0008, Math.max(0.000004, craterRad * 0.04)));
      const baseX    = isCut ? (px + nx * 0.014) : (isHoriz ? px : nx * spawnR);
      const baseY    = isCut ? (py + ny * 0.014) : (isHoriz ? py + 0.005 : ny * spawnR);
      const baseZ    = isCut ? (pz + nz * 0.014) : (isHoriz ? pz : nz * spawnR);

      // 1. Impact Fireball Core Flash (Additive, scaled cleanly for cm-scale pebbles up to planetoids!)
      const nFlash = Math.max(3, Math.min(44, Math.floor(3 + Math.max(0, E - 10) * 2.0 * fxScale)));
      for (let k = 0; k < nFlash; k++) {
        const a = sampleAzimuth();
        const sp = (0.04 + Math.random() * (0.20 + craterRad * 0.6)) * velScale;
        const up = (0.08 + Math.random() * 0.38) * velScale;
        const downBias = obliquity * 0.25;
        const vx = (t1x * (Math.cos(a) + downBias) + t2x * Math.sin(a)) * sp + nx * up;
        const vy = (t1y * (Math.cos(a) + downBias) + t2y * Math.sin(a)) * sp + ny * up;
        const vz = (t1z * (Math.cos(a) + downBias) + t2z * Math.sin(a)) * sp + nz * up;
        const isRel = proj.phys.beta > 0.05;
        const flashSz = this.mode === 'survey'
          ? Math.max(0.00002, (0.08 + craterRad * 0.28 + Math.random() * 0.06) * szScale)
          : Math.max(0.009, (0.10 + craterRad * 0.26 + Math.random() * 0.08) * szScale);
        const fR = (isRel || arch === 'ice') ? 0.72 : 1.0;
        const fG = isRel ? 0.90 : (arch === 'ice' ? 0.94 : (arch === 'star' ? 0.92 : 0.72));
        const fB = (isRel || arch === 'ice') ? 1.0 : (arch === 'star' ? 0.62 : 0.34);
        this.spawnParticle(
          baseX, baseY, baseZ, vx, vy, vz,
          fR, fG, fB, 0.85,
          flashSz,
          2.0, (0.22 + Math.random() * 0.45) * (0.4 + 0.6 * fxScale), 6500, 0.15 * szScale
        );
      }

      // 2. Volumetric 3-Layer Biome-Aware PyroCb + Base Surge Plumes OR Airburst 20-40s Vortex Torus & Ionized Contrail!
      const hasPyroAtmo = !!(b.hasAtmo && this.atmoHealth > 8 && isSolidBody && !isSkip);
      const latAbsI = Math.abs(ny);
      const elevNI = Math.max(0, Math.min(1, (landH - seaLevel) / 0.20));
      const nMacroI = (b.id === 3 && !isOcean) ? fbm3CPU(nx * 9.5 - 1.4, ny * 9.5 + 2.1, nz * 9.5 + 0.7) : 0.5;
      const cityValI = (b.id === 3 && !isOcean && elevNI > 0.012 && elevNI < 0.34 && latAbsI < 0.70 && this.breakage < 0.45)
        ? fbm3CPU(nx * 26.0 + 3.1, ny * 26.0 + 3.1, nz * 26.0 + 3.1) : 0.0;
      const isGlacierI = b.id === 3 && !isOcean && (latAbsI > 0.76 || elevNI > 0.68) && this.oceanLiquid > 25;
      const isCityI = b.id === 3 && !isOcean && !isGlacierI && cityValI > 0.58;
      const isDesertI = b.id === 3 && !isOcean && !isGlacierI && !isCityI && latAbsI < 0.42 && nMacroI > 0.54;

      if (isAirburst && b.hasAtmo) {
        // AIRBURST: Energy-scaled 3D Rotating Expanding Stratospheric Vapor Torus (22-40s) + Luminous Ionized Contrail (18-32s)!
        const airFx = Math.max(0.26, Math.min(1.0, (E - 11.5) / 8.0));
        const vLenA = Math.hypot(proj.vx, proj.vy, proj.vz) || 1;
        const vdx = proj.vx / vLenA, vdy = proj.vy / vLenA, vdz = proj.vz / vLenA;
        let u1x = Math.abs(vdy) < 0.9 ? -vdz : 0, u1y = Math.abs(vdy) < 0.9 ? 0 : -vdz, u1z = Math.abs(vdy) < 0.9 ? vdx : vdy;
        const u1L = Math.hypot(u1x, u1y, u1z) || 1;
        u1x /= u1L; u1y /= u1L; u1z /= u1L;
        const u2x = vdy * u1z - vdz * u1y, u2y = vdz * u1x - vdx * u1z, u2z = vdx * u1y - vdy * u1x;
        const torusR = Math.max(0.00028, Math.min(0.018, 0.00035 + airFx * airFx * 0.012));
        const airSzBase = Math.max(0.00035, torusR * 0.85);

        // 44-64 puffs arranged in a rotating 3D expanding vortex torus perpendicular to entry velocity!
        const nTorus = Math.round(44 + airFx * 20);
        for (let k = 0; k < nTorus; k++) {
          const th = (k / nTorus) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
          const ct = Math.cos(th), st = Math.sin(th);
          const rx = u1x * ct + u2x * st, ry = u1y * ct + u2y * st, rz = u1z * ct + u2z * st;
          const swx = -u1x * st + u2x * ct, swy = -u1y * st + u2y * ct, swz = -u1z * st + u2z * ct;
          const jitterR = torusR * (0.78 + Math.random() * 0.44);
          const axOff = (Math.random() - 0.5) * torusR * 0.45;
          const ox = px + rx * jitterR + vdx * axOff;
          const oy = py + ry * jitterR + vdy * axOff;
          const oz = pz + rz * jitterR + vdz * axOff;
          const expSpd = (0.0008 + airFx * 0.0045) * (0.7 + Math.random() * 0.6);
          const swirlSpd = expSpd * 0.65;
          const fwdDrift = expSpd * (0.28 + Math.random() * 0.24);
          const vx = rx * expSpd + swx * swirlSpd + vdx * fwdDrift + nx * (0.0004 + airFx * 0.0012);
          const vy = ry * expSpd + swy * swirlSpd + vdy * fwdDrift + ny * (0.0004 + airFx * 0.0012);
          const vz = rz * expSpd + swz * swirlSpd + vdz * fwdDrift + nz * (0.0004 + airFx * 0.0012);
          const warmCore = Math.random() < 0.42;
          const cr = warmCore ? (0.94 + Math.random() * 0.06) : (0.76 + Math.random() * 0.14);
          const cg = warmCore ? (0.86 + Math.random() * 0.08) : (0.80 + Math.random() * 0.12);
          const cb = warmCore ? (0.78 + Math.random() * 0.10) : (0.86 + Math.random() * 0.12);
          const pSz = airSzBase * (0.75 + Math.random() * 1.15);
          const life = 22.0 + Math.random() * 18.0;
          const buoy = 0.004 + airFx * 0.008;
          this.spawnParticle(ox, oy, oz, vx, vy, vz, cr, cg, cb, 0.44 + Math.random() * 0.14, pSz, 1.0, life, warmCore ? (980 + Math.random() * 340) : (640 + Math.random() * 220), buoy);
        }

        // 18-26 luminous ionized contrail puffs trailing back along -proj.v from detonation altitude!
        const nTrail = Math.round(18 + airFx * 8);
        for (let k = 0; k < nTrail; k++) {
          const frac = (k + Math.random() * 0.7) / nTrail;
          const distBack = torusR * (0.55 + frac * 10.5);
          const spread = torusR * (0.14 + frac * 0.36);
          const angT = Math.random() * Math.PI * 2;
          const ox = px - vdx * distBack + (u1x * Math.cos(angT) + u2x * Math.sin(angT)) * spread;
          const oy = py - vdy * distBack + (u1y * Math.cos(angT) + u2y * Math.sin(angT)) * spread;
          const oz = pz - vdz * distBack + (u1z * Math.cos(angT) + u2z * Math.sin(angT)) * spread;
          const drift = (0.00025 + airFx * 0.0010) * (0.5 + Math.random());
          const vx = (u1x * Math.cos(angT) + u2x * Math.sin(angT)) * drift + nx * 0.0002;
          const vy = (u1y * Math.cos(angT) + u2y * Math.sin(angT)) * drift + ny * 0.0002;
          const vz = (u1z * Math.cos(angT) + u2z * Math.sin(angT)) * drift + nz * 0.0002;
          const pSz = airSzBase * (0.48 + (1.0 - frac * 0.45) * 0.65);
          const life = 18.0 + Math.random() * 14.0;
          this.spawnParticle(ox, oy, oz, vx, vy, vz, 0.86 + Math.random() * 0.10, 0.90 + Math.random() * 0.08, 0.95 + Math.random() * 0.05, 0.36 + (1.0 - frac) * 0.14, pSz, 1.0, life, 720 - frac * 220, 0.003);
        }
      } else {
        const atmoPlumeScale = b.hasAtmo ? (arch === 'gas' || arch === 'ice' ? 1.15 : 1.0) : 0.18;
        const nPlumesRaw = isSkip
          ? Math.max(5, Math.floor(50 * fxScale))
          : Math.max(6, Math.min(240, Math.floor((14 + Math.max(0, E - 11) * 15) * fxScale)));
        const nPlumes = Math.max(b.hasAtmo ? 6 : 3, Math.floor(nPlumesRaw * atmoPlumeScale));
        // Physical crater-proportioned plume ascent speed (distinct dark stem + towering white cauliflower cap visible by +3-5s!)
        const plumeVel = hasPyroAtmo ? Math.min(velScale, Math.max(0.0012, craterRad * 18.0)) : velScale;
        const buoyScale = hasPyroAtmo ? Math.min(Math.max(0.10, szScale), Math.max(0.0014, craterRad * 7.8)) : Math.max(0.10, szScale);
        const survLifeM = this.mode === 'survey' ? 0.45 : 1.0;
        for (let k = 0; k < nPlumes; k++) {
          const a = sampleAzimuth();
          const ringFrac = Math.random();
          // 3 Distinct Atmospheric Layers: 35% Ground-Hugging Base Surge | 40% PyroCb Stem & LCL Crown | 25% Stratospheric Anvil!
          const layerFrac = k / Math.max(1, nPlumes);
          const isBaseSurge = hasPyroAtmo && !isSkip && layerFrac < 0.35;
          const isStemLayer = hasPyroAtmo && !isSkip && layerFrac >= 0.35 && layerFrac < 0.75;
          const isAnvilLayer = hasPyroAtmo && !isSkip && layerFrac >= 0.75;

          const downKick = obliquity * (isSkip ? 0.85 : 0.48);
          let sp, up, rOff, hOff = 0;
          if (isBaseSurge) {
            // Low-angle tangent pyroclastic density current hugging ground out to ~3.2x crater radius!
            sp = (0.14 + ringFrac * (0.34 + craterRad * 0.85)) * plumeVel * 0.78;
            up = (0.008 + Math.random() * 0.024) * plumeVel;
            rOff = (0.35 + ringFrac * 0.85) * craterRad;
          } else if (isStemLayer) {
            sp = (0.018 + Math.random() * (0.06 + craterRad * 0.16)) * plumeVel * 0.62;
            up = (0.22 + Math.random() * (0.40 + craterRad * 0.46)) * plumeVel * 0.94;
            rOff = ringFrac * craterRad * 0.28;
          } else if (isAnvilLayer) {
            sp = (0.04 + ringFrac * (0.14 + craterRad * 0.30)) * plumeVel * 0.72;
            up = (0.34 + Math.random() * (0.48 + craterRad * 0.56)) * plumeVel * 1.02;
            rOff = ringFrac * craterRad * 0.36;
            // Seed rising thermal crown head slightly elevated above crater so billowing cap separates cleanly from dark stem!
            hOff = Math.min(0.045, craterRad * (0.35 + Math.random() * 0.70));
          } else {
            sp = (0.14 + ringFrac * (0.32 + craterRad * 0.62)) * velScale * 0.78;
            up = (0.14 + (1.0 - ringFrac * 0.5) * (0.28 + craterRad * 0.38)) * velScale * 0.76;
            rOff = ringFrac * craterRad * 0.50;
          }

          const vx = (t1x * (Math.cos(a) + downKick) + t2x * Math.sin(a)) * sp + nx * up;
          const vy = (t1y * (Math.cos(a) + downKick) + t2y * Math.sin(a)) * sp + ny * up;
          const vz = (t1z * (Math.cos(a) + downKick) + t2z * Math.sin(a)) * sp + nz * up;
          const ox = baseX + (t1x * Math.cos(a) + t2x * Math.sin(a)) * rOff + nx * hOff;
          const oy = baseY + (t1y * Math.cos(a) + t2y * Math.sin(a)) * rOff + ny * hOff;
          const oz = baseZ + (t1z * Math.cos(a) + t2z * Math.sin(a)) * rOff + nz * hOff;

          let cr, cg, cb, alpha, pTempInit = 600;
          if (arch === 'star') {
            cr = 1.0; cg = 0.68 + Math.random() * 0.25; cb = 0.18 + Math.random() * 0.18; alpha = 0.44; pTempInit = 5800;
          } else if (arch === 'ice') {
            cr = 0.68 + Math.random() * 0.22; cg = 0.90 + Math.random() * 0.10; cb = 1.0; alpha = 0.40; pTempInit = 420;
          } else if (arch === 'gas') {
            const hotP = Math.random() < 0.45;
            cr = hotP ? 0.96 : 0.44; cg = hotP ? 0.62 : 0.30; cb = hotP ? 0.26 : 0.20; alpha = 0.44; pTempInit = hotP ? 1400 : 520;
          } else if (isOcean || isGlacierI || proj.mat === 'ice') {
            const steamy = Math.random() < 0.78;
            cr = steamy ? (0.88 + Math.random() * 0.10) : 0.62;
            cg = steamy ? (0.93 + Math.random() * 0.06) : 0.76;
            cb = steamy ? (0.98 + Math.random() * 0.02) : 0.88;
            alpha = isBaseSurge ? 0.48 : 0.42;
            pTempInit = isBaseSurge ? 620 : (steamy ? 820 : 580);
          } else if (isSkip) {
            cr = 0.92; cg = 0.82; cb = 0.72; alpha = 0.34; pTempInit = 920;
          } else if (hasPyroAtmo) {
            if (b.id === 5) {
              // Mars: rusty iron-oxide ochre dust surge & salmon-ochre column!
              cr = 0.76 + Math.random() * 0.12; cg = 0.42 + Math.random() * 0.10; cb = 0.25 + Math.random() * 0.08;
              alpha = isBaseSurge ? 0.50 : 0.44;
              pTempInit = isBaseSurge ? 540 : (isStemLayer ? 880 : 720);
            } else if (b.id === 2) {
              // Venus: dense sulfurous golden-charcoal volcanic ash!
              cr = 0.48 + Math.random() * 0.14; cg = 0.36 + Math.random() * 0.10; cb = 0.20 + Math.random() * 0.07;
              alpha = 0.52;
              pTempInit = isBaseSurge ? 820 : 1240;
            } else if (isDesertI) {
              // Earth Desert: warm ochre sandstone base surge & dusty tan-soot column!
              cr = isBaseSurge ? (0.74 + Math.random() * 0.14) : (0.48 + Math.random() * 0.16);
              cg = isBaseSurge ? (0.56 + Math.random() * 0.12) : (0.37 + Math.random() * 0.13);
              cb = isBaseSurge ? (0.36 + Math.random() * 0.10) : (0.25 + Math.random() * 0.09);
              alpha = isBaseSurge ? 0.54 : 0.48;
              pTempInit = isBaseSurge ? 580 : (isStemLayer ? (1020 + Math.random() * 520) : (780 + Math.random() * 380));
            } else if (isCityI) {
              // Earth City: pale pulverized concrete dust cloud!
              cr = isBaseSurge ? (0.66 + Math.random() * 0.12) : (0.42 + Math.random() * 0.16);
              cg = isBaseSurge ? (0.65 + Math.random() * 0.12) : (0.40 + Math.random() * 0.15);
              cb = isBaseSurge ? (0.63 + Math.random() * 0.11) : (0.39 + Math.random() * 0.14);
              alpha = isBaseSurge ? 0.56 : 0.50;
              pTempInit = isBaseSurge ? 640 : (isStemLayer ? (1080 + Math.random() * 540) : (820 + Math.random() * 380));
            } else {
              // Earth Forest / Land: dark charcoal-earth base surge & glowing hot soot PyroCb stem!
              const litBase = isStemLayer && Math.random() < 0.36;
              cr = litBase ? (0.42 + Math.random() * 0.18) : (isBaseSurge ? (0.24 + Math.random() * 0.12) : (0.16 + Math.random() * 0.12));
              cg = litBase ? (0.24 + Math.random() * 0.14) : (isBaseSurge ? (0.20 + Math.random() * 0.10) : (0.15 + Math.random() * 0.11));
              cb = litBase ? (0.14 + Math.random() * 0.08) : (isBaseSurge ? (0.16 + Math.random() * 0.08) : (0.15 + Math.random() * 0.11));
              alpha = isBaseSurge ? 0.54 : (isStemLayer ? 0.54 : 0.46);
              pTempInit = isBaseSurge ? (580 + Math.random() * 260) : (isStemLayer ? (1050 + Math.random() * 620) : (760 + Math.random() * 440));
            }
          } else {
            // Airless Moon / Mercury: pale-grey ballistic vacuum regolith ejecta curtain!
            cr = 0.56 + Math.random() * 0.16; cg = 0.55 + Math.random() * 0.15; cb = 0.54 + Math.random() * 0.14;
            alpha = 0.36; pTempInit = 420;
          }

          const sizeRoll = Math.pow(Math.random(), 1.75);
          let size;
          if (hasPyroAtmo) {
            // Strictly crater-proportioned cohesive puffs with generous overlap (seamless volumetric columns, zero choppy gaps!)
            if (isBaseSurge)      size = Math.max(0.000035, Math.min(0.18, craterRad * (0.42 + sizeRoll * 0.62)));
            else if (isStemLayer) size = Math.max(0.000030, Math.min(0.14, craterRad * (0.34 + sizeRoll * 0.50)));
            else                  size = Math.max(0.000048, Math.min(0.22, craterRad * (0.58 + sizeRoll * 0.82)));
          } else {
            const basePuff = (0.048 + sizeRoll * (0.22 + craterRad * 0.30)) * szScale * (b.hasAtmo ? 1.0 : 0.48);
            size = Math.max(0.000025, basePuff);
          }
          const alphaAdj = alpha * (0.68 + 0.32 * (1.0 - sizeRoll * 0.35)) * (b.hasAtmo ? 1.0 : 0.62);

          // 25-58 s majestic atmospheric dissipation across all 3 layers (real-time-normalized for Survey 0.18x slow-mo!)
          let lifeDur, buoyVal;
          if (!b.hasAtmo) {
            lifeDur = (1.6 + Math.random() * 4.2) * (0.40 + 0.60 * fxScale) * 0.55;
            buoyVal = 0.0;
          } else if (isBaseSurge) {
            lifeDur = (26.0 + Math.random() * 18.0) * (0.72 + 0.28 * fxScale) * survLifeM;
            buoyVal = -0.025; // Negative tag = Ground-Hugging Base Surge!
          } else if (isStemLayer) {
            lifeDur = (32.0 + Math.random() * 20.0) * (0.72 + 0.28 * fxScale) * survLifeM;
            buoyVal = (0.12 + sizeRoll * 0.09) * buoyScale;
          } else if (isAnvilLayer) {
            lifeDur = (38.0 + Math.random() * 20.0) * (0.75 + 0.25 * fxScale) * survLifeM;
            buoyVal = (0.20 + sizeRoll * 0.12) * buoyScale;
          } else {
            lifeDur = (10.0 + Math.random() * 14.0) * (0.55 + 0.45 * fxScale);
            buoyVal = (0.09 + sizeRoll * 0.08) * buoyScale;
          }
          this.spawnParticle(ox, oy, oz, vx, vy, vz, cr, cg, cb, alphaAdj, size, 1.0, lifeDur, pTempInit, buoyVal);
        }
      }

      // 3. Layer-Hardness Ballistic Ejecta: Brittle Crust shatters into angular rock shards; velocity scales with impactSpeed / v_esc!
      const shardLayerMult = !isSolidBody ? 0.0 : (cutLayer === 'core' ? 0.15 : (cutLayer === 'mantle' ? 0.45 : (isOcean ? waterCushion * 0.55 : (isGlacierPre ? 0.72 : 1.15))));
      const vEscBodyKms = Math.sqrt(2 * this.getBodyGravity() * this.getBodyRadiusKm() * 1000) / 1000;
      const escSpdRatio = Math.max(0.45, Math.min(2.6, Math.sqrt(Math.max(1, proj.speed || 20) / Math.max(1.5, vEscBodyKms))));
      const nShards = shardLayerMult <= 0.01 ? 0 : ((isAirburst || isSkip)
        ? Math.max(3, Math.floor(18 * fxScale * shardLayerMult))
        : Math.max(3, Math.min(165, Math.floor((8 + Math.max(0, E - 13) * 9.5) * fxScale * shardLayerMult))));
      for (let k = 0; k < nShards; k++) {
        const a = sampleAzimuth();
        const coneElev = isSkip ? 0.06 + Math.random() * 0.18 : (isAirburst ? (Math.random() - 0.1) * 0.45 : 0.32 + Math.random() * 0.55);
        const megaBoost = E > 25.5 ? Math.min(0.85, (E - 25.5) * 0.14) : 0.0;
        const baseSpd = (isAirburst ? 0.10 + Math.random() * 0.20 : (0.11 + Math.random() * (0.28 + megaBoost))) * velScale * escSpdRatio;

        const tangentialBoost = (E > 27.5 && Math.random() < 0.34) ? 1.18 : 0.58;
        const downKick = obliquity * (isSkip ? 0.90 : 0.50);
        const vx = (t1x * (Math.cos(a) + downKick) + t2x * Math.sin(a)) * baseSpd * tangentialBoost + nx * baseSpd * coneElev;
        const vy = (t1y * (Math.cos(a) + downKick) + t2y * Math.sin(a)) * baseSpd * tangentialBoost + ny * baseSpd * coneElev;
        const vz = (t1z * (Math.cos(a) + downKick) + t2z * Math.sin(a)) * baseSpd * tangentialBoost + nz * baseSpd * coneElev;

        const rOff = Math.random() * craterRad * 0.42;
        const ox = baseX + (t1x * Math.cos(a) + t2x * Math.sin(a)) * rOff;
        const oy = baseY + (t1y * Math.cos(a) + t2y * Math.sin(a)) * rOff;
        const oz = baseZ + (t1z * Math.cos(a) + t2z * Math.sin(a)) * rOff;

        const size = Math.max(0.000012, (0.006 + Math.pow(Math.random(), 2.4) * (0.015 + craterRad * 0.014)) * Math.max(0.02, szScale));
        const hot = Math.random() < 0.72; // predominantly glowing molten interior droplets + dark crispy crust chips
        const temp = hot ? (1900 + Math.random() * 3200) : (340 + Math.random() * 300);
        const cr = hot ? 1.0 : (0.26 + Math.random() * 0.14);
        const cg = hot ? (0.44 + Math.random() * 0.34) : (0.23 + Math.random() * 0.12);
        const cb = hot ? (0.10 + Math.random() * 0.12) : (0.21 + Math.random() * 0.10);
        this.spawnParticle(ox, oy, oz, vx, vy, vz, cr, cg, cb, 0.92, size, 0.0, (2.6 + Math.random() * 5.2) * (0.45 + 0.55 * fxScale), temp, 0.0);
      }

      // 3B. True 3D Curved Crust Spall Plates peeling tangentially off mega-impact rims (world-authentic crust/ice!)
      if (isSolidBody && !isHoriz && !isCut && !isAirburst && !isSkip && E >= 24.5 && this.planetChunks.length < 18) {
        const isIcySpall = !!(b.isIcy || b.kind === 'icy-moon');
        const spallCol = isIcySpall
          ? (b.surfColB ? [b.surfColB[0], b.surfColB[1], b.surfColB[2]] : [0.78, 0.86, 0.94])
          : (b.id === 5 ? [0.54, 0.26, 0.16]
            : (b.id === 4 ? [0.52, 0.53, 0.56]
            : (b.id === 2 ? [0.54, 0.38, 0.22]
            : (b.surfColB ? [b.surfColB[0], b.surfColB[1], b.surfColB[2]] : [0.28, 0.26, 0.22]))));
        const nSlabs = Math.min(8, Math.max(3, Math.floor((E - 23.5) * 1.6)));
        for (let s = 0; s < nSlabs && this.planetChunks.length < 22; s++) {
          const sa = (s / nSlabs) * Math.PI * 2 + Math.random() * 0.6;
          const rSp = Math.max(0.03, craterRad * 0.85);
          const dirX = t1x * Math.cos(sa) + t2x * Math.sin(sa);
          const dirY = t1y * Math.cos(sa) + t2y * Math.sin(sa);
          const dirZ = t1z * Math.cos(sa) + t2z * Math.sin(sa);
          const spSpd = (0.14 + Math.random() * 0.26) * escSpdRatio;
          const slabW = Math.min(0.11, Math.max(0.025, craterRad * (0.22 + Math.random() * 0.18)));
          const sxPos = baseX + dirX * rSp, syPos = baseY + dirY * rSp, szPos = baseZ + dirZ * rSp;
          const rotM = makeTangentRotMat3(sxPos, syPos, szPos, sa);
          // Hinge outward over the crater rim (axis = cross(up, radialOut))
          const hx = ny * dirZ - nz * dirY, hy = nz * dirX - nx * dirZ, hz = nx * dirY - ny * dirX;
          const hl = Math.hypot(hx, hy, hz) || 1;
          this.planetChunks.push({
            x: sxPos, y: syPos, z: szPos,
            vx: dirX * spSpd * 0.72 + nx * spSpd * 0.82,
            vy: dirY * spSpd * 0.72 + ny * spSpd * 0.82,
            vz: dirZ * spSpd * 0.72 + nz * spSpd * 0.82,
            rotM, hingeAxis: [hx / hl, hy / hl, hz / hl], hingeRate: 0.65 + Math.random() * 0.85,
            rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0,
            sx: slabW, sy: slabW * 0.20, sz: slabW * (0.75 + Math.random() * 0.45),
            seed: Math.random() * 20, lumpy: 0.2,
            color: spallCol,
            heat: isIcySpall ? 0.15 : (0.72 + Math.random() * 0.42),
            viscous: isIcySpall ? 0.50 : 0.25,
            chunkMesh: 'crust',
            spallAge: 0
          });
        }
      }

      // 4. Molten Spray Droplets & Ocean Mist (Cohesive heavy ballistic splash, NOT wild hypervelocity scatter!)
      const nEmbers = isAirburst
        ? Math.max(6, Math.floor(60 * fxScale))
        : Math.max(6, Math.min(340, Math.floor((12 + Math.max(0, E - 12) * 18) * fxScale)));
      for (let k = 0; k < nEmbers; k++) {
        const a = sampleAzimuth();
        const megaSp = E > 26.5 ? Math.min(0.65, (E - 26.5) * 0.12) : 0.0;
        const sp = (0.10 + Math.random() * (0.34 + megaSp)) * velScale;
        const up = (0.14 + Math.random() * 0.44) * velScale;
        const downKick = obliquity * 0.55;
        const vx = (t1x * (Math.cos(a) + downKick) + t2x * Math.sin(a)) * sp + nx * up;
        const vy = (t1y * (Math.cos(a) + downKick) + t2y * Math.sin(a)) * sp + ny * up;
        const vz = (t1z * (Math.cos(a) + downKick) + t2z * Math.sin(a)) * sp + nz * up;
        const isSpray = isOcean && Math.random() < 0.45;
        this.spawnParticle(
          baseX, baseY, baseZ, vx, vy, vz,
          isSpray ? 0.55 : 1.0, isSpray ? 0.86 : (0.52 + Math.random() * 0.42), isSpray ? 1.0 : (0.14 + Math.random() * 0.28),
          0.88, Math.max(0.000015, (0.005 + Math.pow(Math.random(), 2.2) * 0.014) * Math.max(0.03, szScale)), 2.0, (0.8 + Math.random() * 2.8) * (0.35 + 0.65 * fxScale), isSpray ? 290 : 3400, 0.0
        );
      }

      // 5. Extra Towering Slow-Rising Ground-Scale PyroCb Mushroom Stem, Base Surge & Fireball Dome in Survey Mode!
      if (this.mode === 'survey' && b.hasAtmo && !isAirburst && !isSkip && craterRad >= 0.00002) {
        const nMush = Math.max(18, Math.floor(68 * fxScale));
        const mushVel = Math.min(velScale, Math.max(0.0012, craterRad * 18.0));
        const mushBuoy = Math.min(Math.max(0.08, szScale), Math.max(0.0014, craterRad * 7.2));
        for (let k = 0; k < nMush; k++) {
          const a = Math.random() * Math.PI * 2;
          const isSurgeM = k >= nMush * 0.72;
          const isCap = !isSurgeM && k >= nMush * 0.36;
          const rOff = (isSurgeM ? (0.35 + Math.random() * 0.75) : (isCap ? 0.22 * Math.random() : 0.08 * Math.random())) * craterRad;
          const hOffM = isCap ? Math.min(0.045, craterRad * (0.35 + Math.random() * 0.70)) : 0;
          const ox = baseX + (t1x * Math.cos(a) + t2x * Math.sin(a)) * rOff + nx * hOffM;
          const oy = baseY + (t1y * Math.cos(a) + t2y * Math.sin(a)) * rOff + ny * hOffM;
          const oz = baseZ + (t1z * Math.cos(a) + t2z * Math.sin(a)) * rOff + nz * hOffM;
          const upV = (isSurgeM ? (0.008 + Math.random() * 0.022) : (isCap ? (0.28 + Math.random() * 0.38) : (0.12 + Math.random() * 0.26))) * mushVel;
          const outV = (isSurgeM ? (0.14 + Math.random() * 0.26) : (isCap ? (0.06 + Math.random() * 0.14) : (0.015 + Math.random() * 0.035))) * mushVel;
          const vx = (t1x * Math.cos(a) + t2x * Math.sin(a)) * outV + nx * upV;
          const vy = (t1y * Math.cos(a) + t2y * Math.sin(a)) * outV + ny * upV;
          const vz = (t1z * Math.cos(a) + t2z * Math.sin(a)) * outV + nz * upV;
          const hotCore = k < nMush * 0.16;
          const sR = Math.pow(Math.random(), 1.6);
          const sz = isSurgeM
            ? Math.max(0.00003,  Math.min(0.16, craterRad * (0.34 + sR * 0.52)))
            : (isCap
              ? Math.max(0.00004,  Math.min(0.20, craterRad * (0.48 + sR * 0.72)))
              : Math.max(0.000025, Math.min(0.12, craterRad * (0.28 + sR * 0.42))));
          let mr = isCap ? 0.34 : 0.18, mg = isCap ? 0.32 : 0.16, mb = isCap ? 0.31 : 0.15;
          if (isOcean || isGlacierI) { mr = 0.90; mg = 0.95; mb = 0.99; }
          else if (b.id === 5) { mr = 0.80; mg = 0.46; mb = 0.28; }
          else if (isDesertI) { mr = 0.74; mg = 0.56; mb = 0.36; }
          else if (isCityI) { mr = 0.68; mg = 0.67; mb = 0.65; }
          this.spawnParticle(
            ox, oy, oz, vx, vy, vz,
            hotCore ? 1.0 : mr,
            hotCore ? (0.58 + Math.random() * 0.28) : mg,
            hotCore ? 0.16 : mb,
            hotCore ? 0.70 : 0.68,
            sz, hotCore ? 2.0 : 1.0,
            hotCore ? (1.8 + Math.random() * 1.6) : (isSurgeM ? (12.0 + Math.random() * 8.0) : (15.0 + Math.random() * 11.0)),
            hotCore ? 4800 : (isSurgeM ? 560 : (isCap ? 960 : 1420)),
            isSurgeM ? -0.025 : (isCap ? 0.20 : 0.26) * mushBuoy
          );
        }
      }

      if (this.onImpactEvent) {
        let title;
        if (isAntipode) title = 'ANTIPODAL EXIT CRATER · CORE BREACH';
        else if (isSkip) title = 'GRAZING ATMOSPHERIC SKIP';
        else if (isAirburst) title = `AIRBURST AT ${Math.round(proj.phys.airburstKm)} KM`;
        else if (cutLayer === 'core') title = 'LIQUID CORE PLASMA SURGE';
        else if (cutLayer === 'mantle') title = 'MANTLE DUCTILE MELT IMPACT';
        else if (arch === 'star') title = 'SOLAR CME FLARE · HELIOSEISMIC RIPPLE';
        else if (arch === 'gas') title = b.id === 6 ? 'JOVIAN FLUID PLUME · CLOUD DEFORMATION' : 'SATURNIAN FLUID PLUME · CLOUD DEFORMATION';
        else if (arch === 'ice') title = `${b.name.toUpperCase()} FLUID CRYO-GEYSER`;
        else if (isOcean) title = proj.diam < 800 ? 'OCEAN HYDRO-CUSHION · STEAM CALDERA' : 'OCEAN IMPACT · TSUNAMI & STEAM';
        else if (isGlacierPre) title = 'GLACIAL ICE SHATTER · CRYO-PLUME';
        else if (E > 28) title = 'PLANETARY CATACLYSM';
        else if (E > 22) title = 'EXTINCTION-CLASS IMPACT';
        else if (b.id === 4) title = 'LUNAR IMPACT · RAY EJECTA';
        else if (b.id === 1) title = 'MERCURIAN IMPACT · REGOLITH EJECTA';
        else if (b.id === 5) title = 'MARTIAN CRUSTAL SHATTER';
        else if (b.id === 2) title = 'CYTHEREAN VOLCANIC IMPACT';
        else title = 'CRUSTAL SHATTER & RUPTURE';
        const extra = (isAirburst || !isSolidBody)
          ? formatTNT(proj.phys.tonsTNT)
          : `${formatTNT(proj.phys.tonsTNT)} · Ø ${formatDiam(proj.phys.craterKm * 1000)}`;
        this.onImpactEvent(`${title} · ${extra}`);
      }
    }

    syncImpactUniforms() {
      this.impPosBuf.fill(0);
      this.impDataBuf.fill(0);
      this.impAxisBuf.fill(0);
      for (let i = 0; i < this.impacts.length; i++) {
        const im = this.impacts[i], o = i * 4;
        this.impPosBuf[o]  = im.nx; this.impPosBuf[o + 1]  = im.ny; this.impPosBuf[o + 2]  = im.nz; this.impPosBuf[o + 3]  = im.craterRad;
        this.impDataBuf[o] = im.craterDepth; this.impDataBuf[o + 1] = im.age; this.impDataBuf[o + 2] = im.heatLvl; this.impDataBuf[o + 3] = im.shockRad;
        this.impAxisBuf[o] = im.axX || 1; this.impAxisBuf[o + 1] = im.axY || 0; this.impAxisBuf[o + 2] = im.axZ || 0; this.impAxisBuf[o + 3] = im.stretch || 1.0;
      }
    }

    isCameraMoving() {
      return Math.abs(this.yaw - this.targetYaw) > 0.0007 ||
             Math.abs(this.pitch - this.targetPitch) > 0.0007 ||
             Math.abs(this.dist - this.targetDist) > 0.001 ||
             this.shake > 0.0004;
    }

    isActiveWork() {
      if (this.warpState && this.warpState.active) return true;
      if (this.isCameraMoving()) return true;
      if (this.paused) return false;
      if (this.projectiles.length > 0 || this.crowns.length > 0 || this.pCount > 0 || this.planetChunks.length > 0) return true;
      if (Math.abs(this.breakage - Math.min(1.0, this.targetBreakage)) > 0.002) return true;
      for (let i = 0; i < this.impacts.length; i++) {
        if (this.impacts[i].age < 12.5) return true;
      }
      if (this.mode === 'survey') {
        const k = this.keys;
        if (k['KeyW'] || k['KeyS'] || k['KeyA'] || k['KeyD'] || k['KeyX'] || k['Space'] ||
            k['ArrowUp'] || k['ArrowDown'] || k['ArrowLeft'] || k['ArrowRight']) return true;
        if (this.shipSteerDrag.active || this.touchRollL || this.touchRollR ||
            Math.abs(this.touchStickX) > 0.01 || Math.abs(this.touchStickY) > 0.01) return true;
        if (this.shipSpeedMph > 0.25 || this.shipTargetMph > 0.25) return true;
        if (Math.abs(this.shipVtolVel) > 1e-9 || this.shipTakeoffAuto > 0 || this.shipTakeoffT > 0) return true;
        if (Math.abs(this.shipRollRate) > 0.001 || Math.abs(this.shipPitchRate) > 0.001 || Math.abs(this.shipYawRate) > 0.001) return true;
        if (this.shipBounceShake > 0.002 || this.shipGearCompress > 0.002 || Math.abs(this.shipGearVel) > 0.002 || (this.shipRepulsorTimer || 0) > 0.01 || (this.shipRepulsorFlash || 0) > 0.01 || this.shipHeat > 0.01 || this.shipBlastFlash > 0.01 || this.shipWarpLockTimer > 0.01) return true;
        if (this.surveyStrikeState === 'countdown' || this.surveyStrikeState === 'inbound') return true;
        return false; // Parked/hovering stationary in Survey -> 30 FPS Eco Idle!
      }
      return false;
    }

    // ---- Hybrid Aerospace Survey Flight Model (Per-Body Gravity, Vacuum RCS, Dense-Air Venus, Gas/Star Floors!) ----
    stepSurveyFlight(dt) {
      const k = this.keys;
      const b = this.body || SOLAR_BODIES.earth;
      const rBodyKm = this.getBodyRadiusKm();
      const gRatio = this.getBodyGravity() / G_SURFACE;
      const isSolidWorld = b.hasSolidSurface !== false;
      const isEarthWorld = b.id === 3;
      const isStarWorld = b.kind === 'star';
      const karmanKm = b.karmanKm || 95;

      const r0 = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
      const radUp = [this.shipPos[0] / r0, this.shipPos[1] / r0, this.shipPos[2] / r0];
      const surf0 = !this.disintegrated ? this.getTerrainAndCraterAt(radUp[0], radUp[1], radUp[2]) : { radius: 0, elev: 0, baseH: 0, seaLevel: 0.5 };
      const agl0 = Math.max(0, r0 - surf0.radius);
      const aglFt0 = agl0 * rBodyKm * 3280.84;

      const atmo = this.getAtmoState(agl0, surf0, this.shipSpeedMph, radUp);
      const hasAir = !!(b.hasAtmo && atmo.rho > 0.005);
      const prevMach = this.shipMach;
      this.shipTrueAltKm = atmo.trueAltKm;
      // Inner-Atmosphere Sculpted Terrain Trigger (solid worlds only!)
      this.shipInnerAtmo = (!this.disintegrated && isSolidWorld) ? smoothstepCPU(18.0, 7.5, atmo.trueAltKm) : 0;
      this.shipCloseRelief = (!this.disintegrated && isSolidWorld) ? smoothstepCPU(2.5, 0.08, atmo.trueAltKm) : 0;
      this.shipAtmoZone  = atmo.zone;
      this.shipMach      = atmo.mach;
      this.shipQPa       = atmo.qPa;
      this.shipGLoad     = atmo.gLoad;
      this.shipBlackout  = atmo.blackout;
      const heatRate = atmo.heatNorm > this.shipHeat ? 2.8 : 1.4;
      this.shipHeat   += (atmo.heatNorm - this.shipHeat) * (1 - Math.exp(-dt * heatRate));
      this.shipPlasma += (atmo.plasma - this.shipPlasma) * (1 - Math.exp(-dt * 3.0));
      this.shipHullK  += (atmo.hullK - this.shipHullK) * (1 - Math.exp(-dt * 2.5));
      if (this.shipHeat < 0.002) this.shipHeat = 0;

      // Transonic Mach 1 barrier: audio-only subtle boom (strictly requires real atmospheric density!)
      if (atmo.rho > 0.015 && ((prevMach < 0.98 && atmo.mach >= 0.98) || (prevMach > 1.02 && atmo.mach <= 1.02))) {
        this.sound.playSonicBoom();
      }
      // Subtle Prandtl-Glauert transonic Mach-1 vapor cone pulse when crossing M=1 in real atmosphere!
      if (hasAir && atmo.rho > 0.04 && ((prevMach < 1.0 && atmo.mach >= 1.0) || (prevMach > 1.0 && atmo.mach <= 1.0))) {
        this.shipMachFlash = 0.85;
      } else if (this.shipMachFlash > 0.005) {
        this.shipMachFlash *= Math.exp(-dt * 5.2);
      } else {
        this.shipMachFlash = 0;
      }

      // Cloud-deck volumetric whiteout mist (0 on Sun/Moon/Mercury) + impact blast flash & pyroclastic cloud whiteout!
      const targetFog = this.getCloudImmersionAt(r0, radUp);
      this.shipCloudFog += (targetFog - this.shipCloudFog) * (1 - Math.exp(-dt * 4.5));
      if (this.shipCloudFog < 0.003) this.shipCloudFog = 0;

      // Blinding thermal flash decays smoothly over ~1.4s
      if (this.shipBlastFlash > 0.002) this.shipBlastFlash *= Math.exp(-dt * 1.95);
      else this.shipBlastFlash = 0;

      // Engulfing impact cloud whiteout: strictly scaled to true impact crater & plume size (never 542 km for a 1 m meteor!)
      let insideBlastCloud = 0;
      if (!this.disintegrated && !this.showThermal) {
        const dustBodyKm = this.getBodyRadiusKm();
        for (let i = 0; i < this.impacts.length; i++) {
          const im = this.impacts[i];
          const maxDustAge = Math.max(3.5, Math.min(11.0, 3.5 + im.craterRad * 48.0));
          if (im.age > maxDustAge) continue;
          const cloudR = Math.min(0.65, im.craterRad * 1.95);
          if (cloudR < 1e-6) continue;
          const cloudTopKm = Math.max(0.12, Math.min(55.0, im.craterRad * dustBodyKm * 4.5));
          if (this.shipTrueAltKm >= cloudTopKm) continue;
          const ang = 2.0 * Math.asin(Math.min(1, Math.hypot(radUp[0] - im.nx, radUp[1] - im.ny, radUp[2] - im.nz) * 0.5));
          if (ang < cloudR) {
            const ageFade = Math.max(0, 1.0 - im.age / maxDustAge);
            const altFade = Math.max(0, 1.0 - this.shipTrueAltKm / cloudTopKm);
            const radFade = 1.0 - (ang / cloudR) * 0.78;
            insideBlastCloud = Math.max(insideBlastCloud, Math.min(1.0, ageFade * altFade * radFade * 1.15));
          }
        }
      }
      if (insideBlastCloud > (this.shipBlastDust || 0)) {
        this.shipBlastDust += (insideBlastCloud - (this.shipBlastDust || 0)) * (1 - Math.exp(-dt * 2.8));
      } else if (this.shipBlastDust > 0.003) {
        const clearRate = insideBlastCloud > 0.08 ? 0.16 : (0.58 + Math.min(0.95, this.shipSpeedMph / 450));
        this.shipBlastDust *= Math.exp(-dt * clearRate);
      } else {
        this.shipBlastDust = 0;
      }

      // Continuous Exponential Hold-Throttle (W / S) + Airbrake / Hover Stop (X) + Takeoff / VTOL / Pulse Boost (Space)!
      const wHeld = !!k['KeyW'];
      const sHeld = !!k['KeyS'];
      const xHeld = !!k['KeyX'];
      const spaceHeld = !!k['Space'];

      if (xHeld) {
        // Airbrakes / Retro-Thrusters -> smoothly brakes down to 0 mph VTOL hover or full ground stop (pilot keeps full bank control!)
        const brakeRate = 2.8 + Math.min(2.6, Math.log1p(atmo.rho * 2.2) * 1.25);
        this.shipTargetMph *= Math.exp(-dt * brakeRate);
        if (this.shipTargetMph < 1.5) this.shipTargetMph = 0;
      } else if (wHeld && !sHeld) {
        if (this.shipTargetMph < 45) this.shipTargetMph = Math.min(45, this.shipTargetMph + 42 * dt);
        else this.shipTargetMph = Math.min(134217728, this.shipTargetMph * Math.exp(1.38 * dt));
      } else if (sHeld && !wHeld) {
        if (this.shipTargetMph <= 45) this.shipTargetMph = Math.max(0, this.shipTargetMph - 45 * dt);
        else this.shipTargetMph = Math.max(0, this.shipTargetMph * Math.exp(-1.45 * dt));
      }

      // ---- Non-Solid Physical Buoyancy / Corona Floors (Zero forced auto-level or pitch hijack!) ----
      this.shipSafetyAlert = '';
      let floorBuoyVel = 0;
      let floorTurbulence = 0;
      let capturePullUp = 0;
      const sinPitch0 = this.shipFwd[0] * radUp[0] + this.shipFwd[1] * radUp[1] + this.shipFwd[2] * radUp[2];
      const sinVel0   = this.shipVelDir[0] * radUp[0] + this.shipVelDir[1] * radUp[1] + this.shipVelDir[2] * radUp[2];

      if (!this.disintegrated && !isSolidWorld) {
        if (isStarWorld) {
          const sunFloorR = 1.028;
          if (r0 < sunFloorR + 0.018) {
            const pen = Math.max(0, Math.min(1, (sunFloorR + 0.018 - r0) / 0.018));
            this.shipSafetyAlert = 'CORONA THERMAL LIMIT';
            this.shipHeat = Math.max(this.shipHeat, 0.72 + pen * 0.28);
            this.shipPlasma = Math.max(this.shipPlasma, 0.65 + pen * 0.35);
            floorTurbulence = 0.004 + pen * 0.006;
            if (r0 < sunFloorR) floorBuoyVel = Math.max(0.0012, (sunFloorR - r0) * 3.8);
          }
        } else {
          // Gas & Ice Giants: deep supercritical pressure-buoyancy cushion (pilot keeps full attitude control!)
          const gasFloorR = 1.0012;
          if (r0 < gasFloorR + 0.0018) {
            const pen = Math.max(0, Math.min(1, (gasFloorR + 0.0018 - r0) / 0.0018));
            this.shipSafetyAlert = 'CRUSH PRESSURE  ·  BUOYANCY LIMIT';
            floorTurbulence = 0.0025 + pen * 0.0055;
            if (r0 < gasFloorR) floorBuoyVel = Math.max(0.00018, (gasFloorR - r0) * 4.2);
          }
        }
      }

      // ---- LAYER A: Relativistic / Supercruise Gravity-Well Mass-Lock (Respects Relativity & 2.4s Human Reaction Time, ZERO Attitude Hijack!) ----
      const C_MAX_MPH = 134217728;
      const safeFloorR = !isSolidWorld ? (isStarWorld ? 1.028 : 1.0012) : surf0.radius;
      const safeClearance = Math.max(0, r0 - safeFloorR);
      const clearKm = safeClearance * rBodyKm;
      const closingUnitsSec = Math.max(0, -sinVel0) * ((this.shipSpeedMph * 0.00044704) / rBodyKm);
      const tToGround = closingUnitsSec > 1e-9 ? (safeClearance / closingUnitsSec) : 9999;

      const vOrbMph = Math.sqrt(this.getBodyGravity() * rBodyKm * 1000) * 2.236936;
      const vSubMph = Math.max(450, Math.min(4500, 320 + 0.18 * vOrbMph + 0.65 * Math.min(rBodyKm, 2500)));
      const rWellKm = Math.max(800, rBodyKm);
      const vWellTanMph = Math.min(C_MAX_MPH, vSubMph + 360.0 * clearKm + 1.8e6 * Math.pow(clearKm / rWellKm, 2.6));
      const closingFrac = Math.max(0, -sinVel0);
      const vRadScaleMph = vSubMph + (clearKm / (2.4 * 0.00044704));
      const vWellRadMph = closingFrac > 0.05 ? (vRadScaleMph / closingFrac) : C_MAX_MPH;
      const vDriveMaxMph = this.disintegrated ? C_MAX_MPH : Math.min(vWellTanMph, vWellRadMph);

      // Gravity-scaled 3-Stage Smooth Liftoff, VTOL Hover & Tightened Deliberate Landing Auto-Flare!
      const gravBoost = 1.0 / Math.max(0.38, Math.pow(gRatio, 0.40));
      const vtolScale = gravBoost * Math.max(0.15, Math.min(3.2, R_EARTH_KM / rBodyKm));
      const rollRight0 = this.shipRight[0] * radUp[0] + this.shipRight[1] * radUp[1] + this.shipRight[2] * radUp[2];
      const rollUp0    = this.shipUp[0] * radUp[0] + this.shipUp[1] * radUp[1] + this.shipUp[2] * radUp[2];
      const rollRad0   = Math.atan2(rollRight0, rollUp0);
      const rollDeg0   = Math.abs(rollRad0 * 180 / Math.PI);
      const isLand0    = isSolidWorld && (!isEarthWorld || surf0.baseH > surf0.seaLevel);
      const sinkFps0   = Math.max(0, -sinVel0 * this.shipSpeedMph * 1.46667 - Math.min(0, this.shipVtolVel) * rBodyKm * 3280.84);
      let boostMult = 1.0;

      // 3-Stage Smooth Liftoff Sequence (0-0.35s spool/unload -> 0.35-1.10s cubic climb & flare -> 1.10-1.85s clean transition)
      if (this.shipTakeoffT > 0) {
        this.shipTakeoffT += dt;
        this.shipTakeoffAuto = Math.max(0, 1.85 - this.shipTakeoffT);
        const tkT = this.shipTakeoffT;
        if (tkT < 0.35) {
          const u = tkT / 0.35;
          const sm = u * u * (3 - 2 * u);
          this.shipTakeoffSpool = Math.max(this.shipTakeoffSpool, 0.12 + sm * 0.88);
          this.shipGearCompress = 0.35 * (1.0 - sm);
          this.shipVtolVel = 0;
        } else if (tkT < 1.10) {
          const u = (tkT - 0.35) / 0.75;
          const ease = u * u * (3 - 2 * u);
          const cubic = u * u * u;
          this.shipTakeoffSpool = 1.0 - u * 0.25;
          this.shipVtolVel = (9.5e-6 * vtolScale) * ease;
          const desiredPitch = 0.14 * ease; // soft +8 deg nose-up flare
          if (sinPitch0 < desiredPitch) {
            capturePullUp = Math.max(capturePullUp, Math.min(0.95, (desiredPitch - sinPitch0) * 2.2));
          }
          const rampMph = 165 * (0.25 * ease + 0.75 * cubic);
          if (this.shipTargetMph < rampMph) this.shipTargetMph = rampMph;
        } else if (tkT < 1.85 && aglFt0 < 165) {
          const u = (tkT - 1.10) / 0.75;
          this.shipTakeoffSpool = Math.max(0, 0.75 * (1 - u));
          this.shipVtolVel *= Math.exp(-dt * 2.6);
          if (this.shipTargetMph < 175) this.shipTargetMph = Math.min(175, this.shipTargetMph + 90 * dt);
        } else {
          this.shipTakeoffT = 0;
          this.shipTakeoffAuto = 0;
          if (this.shipState === 'takeoff') {
            this.shipState = !b.hasAtmo ? (this.shipSpeedMph < 85 ? 'hover' : 'space') : (this.shipSpeedMph < 65 ? 'hover' : 'atmo');
          }
        }
      }

      if (spaceHeld) {
        if (this.shipState === 'landed' && isSolidWorld) {
          this.initiateTakeOff();
        } else if (this.shipState === 'takeoff' || (this.shipState === 'hover' && aglFt0 < 2000 && this.shipSpeedMph < 160)) {
          if (this.shipTakeoffT <= 0 || this.shipTakeoffT >= 0.35) {
            this.shipVtolVel = Math.min(0.000014 * vtolScale, this.shipVtolVel + 0.000016 * vtolScale * dt);
            if (this.shipTargetMph < 220) this.shipTargetMph = Math.min(220, this.shipTargetMph + 115 * dt);
          }
        } else {
          const altBoostFloor = atmo.trueAltKm > Math.max(80, karmanKm * 0.8) ? 18000 : (atmo.trueAltKm > 12 ? 3200 : 850);
          if (this.shipTargetMph < altBoostFloor) this.shipTargetMph = Math.min(altBoostFloor, this.shipTargetMph + altBoostFloor * dt * 0.9);
          boostMult = 1.65;
        }
      } else if (this.shipTakeoffT <= 0) {
        this.shipTakeoffSpool *= Math.exp(-dt * 3.5);
        this.shipVtolVel *= Math.exp(-dt * (3.6 * Math.max(0.45, Math.pow(gRatio, 0.35))));
      }

      // Angular Controls (A/D = Roll, ArrowLeft/ArrowRight = Turn/Yaw, ArrowUp/ArrowDown = Pitch + Mouse Drag & Touch!)
      const dragYaw   = this.shipSteerDrag.active ? -this.shipSteerDrag.dx : 0;
      const dragPitch = this.shipSteerDrag.active ? -this.shipSteerDrag.dy : 0;
      let rollIn  = (k['KeyD'] || this.touchRollR ? 1 : 0) - (k['KeyA'] || this.touchRollL ? 1 : 0);
      let pitchIn = (k['ArrowUp'] ? 1 : 0) - (k['ArrowDown'] ? 1 : 0) + dragPitch + this.touchStickY;
      let yawIn   = (k['ArrowLeft'] ? 1 : 0) - (k['ArrowRight'] ? 1 : 0) + dragYaw - this.touchStickX;
      pitchIn = Math.max(-1.2, Math.min(1.2, pitchIn));
      yawIn   = Math.max(-1.2, Math.min(1.2, yawIn));

      // ---- Deliberate Auto-Flare Landing Cushion + Non-Intrusive Terrain Pull-Up Caution (ZERO Skim Lock / Auto-Level Hijack!) ----
      this.shipFlareActive = false;
      this.shipTerrainWarn = false;
      if (this.shipRepulsorTimer > 0) this.shipRepulsorTimer = Math.max(0, this.shipRepulsorTimer - dt);
      if (this.shipRepulsorFlash > 0.005) this.shipRepulsorFlash *= Math.exp(-dt * 7.5);
      else this.shipRepulsorFlash = 0;

      const safeSinkFps = 32 / Math.sqrt(Math.max(0.25, gRatio));
      let inLandingIntent = false;
      if (!this.disintegrated && isSolidWorld && this.shipState !== 'landed' && this.shipState !== 'takeoff') {
        inLandingIntent = isLand0 && aglFt0 < 140 && this.shipSpeedMph < 160 && rollDeg0 < 22 &&
          Math.abs(pitchIn) < 0.35 && rollIn === 0 &&
          (sinVel0 < -0.008 || xHeld || sHeld || this.shipState === 'hover');

        if (inLandingIntent) {
          this.shipFlareActive = true;
          this.shipAutoLevel = true;
          const targetSinkFps = Math.max(4.0, aglFt0 * 0.12);
          if (sinkFps0 > targetSinkFps) {
            const excess = sinkFps0 - targetSinkFps;
            const flarePull = Math.min(1.15, (excess / Math.max(18, targetSinkFps + 12)) * 0.95);
            if (sinPitch0 < 0.035) capturePullUp = Math.max(capturePullUp, Math.min(1.15, (0.035 - sinPitch0) * 2.6 + flarePull * 0.35));
            const dampLiftU = Math.min(0.000012 * vtolScale, (excess / (rBodyKm * 3280.84)) * 0.85);
            this.shipVtolVel = Math.max(this.shipVtolVel, dampLiftU);
          } else if (sinPitch0 < 0.035 && aglFt0 < 95) {
            capturePullUp = Math.max(capturePullUp, Math.min(0.65, (0.035 - sinPitch0) * 2.2));
          }
        } else if (aglFt0 < 3500 && this.shipSpeedMph > 90) {
          // Purely informational TERRAIN · PULL UP caution (direct dive TTC + 1-point forward ridge check -> zero autopilot!)
          let ridgeWarn = false;
          if (this.shipSpeedMph > 120) {
            const velDotR = this.shipVelDir[0] * radUp[0] + this.shipVelDir[1] * radUp[1] + this.shipVelDir[2] * radUp[2];
            const hvx = this.shipVelDir[0] - radUp[0] * velDotR;
            const hvy = this.shipVelDir[1] - radUp[1] * velDotR;
            const hvz = this.shipVelDir[2] - radUp[2] * velDotR;
            const hvLen = Math.hypot(hvx, hvy, hvz);
            if (hvLen > 1e-4) {
              const horizUnitsSec = ((this.shipSpeedMph * 0.00044704) / rBodyKm) * Math.min(1, hvLen);
              const angAhead = Math.min(0.02, horizUnitsSec * 0.9);
              if (angAhead > 1e-5) {
                const px = radUp[0] + (hvx / hvLen) * angAhead;
                const py = radUp[1] + (hvy / hvLen) * angAhead;
                const pz = radUp[2] + (hvz / hvLen) * angAhead;
                const pl = Math.hypot(px, py, pz) || 1;
                const rAhead = this.getTerrainAndCraterAt(px / pl, py / pl, pz / pl).radius;
                const rProj = r0 + sinVel0 * ((this.shipSpeedMph * 0.00044704) / rBodyKm) * 0.9;
                if (rProj < rAhead + (120 / (rBodyKm * 3280.84))) ridgeWarn = true;
              }
            }
          }
          if ((tToGround < 1.8 && sinkFps0 > safeSinkFps * 1.15) || ridgeWarn) {
            this.shipTerrainWarn = true;
          }
        }
      }

      // Flight State classification (Airless Moon/Mercury stay RCS hover/space; Non-solid worlds never 'landed'!)
      if (!isSolidWorld && this.shipState === 'landed') {
        this.shipState = isStarWorld ? 'space' : 'atmo';
      }
      if (this.shipState === 'takeoff' && aglFt0 > 140 && this.shipTakeoffT >= 1.10) {
        this.shipState = !b.hasAtmo ? (this.shipSpeedMph < 85 ? 'hover' : 'space') : (this.shipSpeedMph < 65 ? 'hover' : 'atmo');
      } else if (this.shipState !== 'landed' && this.shipState !== 'takeoff') {
        if (this.disintegrated || isStarWorld) this.shipState = 'space';
        else if (!b.hasAtmo) this.shipState = (aglFt0 < 1600 && this.shipSpeedMph < 85) ? 'hover' : 'space';
        else if (atmo.trueAltKm >= Math.max(95, karmanKm)) this.shipState = 'space';
        else if (isSolidWorld && this.shipSpeedMph < 60 && aglFt0 < 1600) this.shipState = 'hover';
        else this.shipState = 'atmo';
      }

      // Lock roll when parked/taxiing on landing gear; low-G Moon/Mercury rotate & liftoff easily via RCS!
      const rotateMph = !hasAir ? 42 : Math.max(55, Math.min(110, 85 * Math.sqrt(Math.max(0.35, gRatio / Math.max(0.25, Math.min(3.0, atmo.rho))))));
      if (this.shipState === 'landed') {
        rollIn = 0;
        if (this.shipSpeedMph < rotateMph) pitchIn = 0;
        else if (pitchIn > 0.15) {
          this.shipState = 'takeoff';
          this.shipVtolVel = Math.max(this.shipVtolVel, 0.0000024 * vtolScale);
        } else {
          pitchIn = 0;
        }
      }

      // Soft-saturated atmospheric blend (0 on Moon/Mercury -> crisp 6-DOF vacuum RCS; dense & weighted on 92-bar Venus!)
      const atmoBlend = (this.shipState === 'space' || !hasAir) ? 0 : Math.min(1, 1.0 - Math.exp(-atmo.rho * 1.8));
      const denseDrag = atmo.rho > 2.5 ? Math.min(0.32, Math.log10(atmo.rho / 2.5) * 0.22) : 0;
      const qStiff = atmoBlend > 0.05 ? Math.max(0.45, 1.0 - Math.min(0.45, atmo.qPa / 95000) - denseDrag * 0.45) : 1.0;
      const rollDamp  = Math.exp(-dt * (rollIn  !== 0 ? 5.2 : 4.2));
      const pitchDamp = Math.exp(-dt * (pitchIn !== 0 ? 5.6 : 4.6));
      const yawDamp   = Math.exp(-dt * (yawIn   !== 0 ? 6.0 : 4.8));
      const effPitchCmd = capturePullUp > 0.01 ? Math.max(pitchIn, capturePullUp) : pitchIn;
      this.shipRollRate  = this.shipRollRate  * rollDamp  + rollIn  * (2.15 * qStiff) * (1 - rollDamp);
      this.shipPitchRate = this.shipPitchRate * pitchDamp + effPitchCmd * (1.42 * qStiff) * (1 - pitchDamp);
      this.shipYawRate   = this.shipYawRate   * yawDamp   + yawIn   * (this.shipState === 'landed' ? 1.1 : 1.25) * (1 - yawDamp);

      // Subtle weighted cockpit / viewfinder head-sway
      const swayLerp = 1 - Math.exp(-dt * 4.8);
      const speedAccN = Math.max(-1, Math.min(1, (this.shipTargetMph * boostMult - this.shipSpeedMph) / Math.max(120, this.shipSpeedMph * 0.6 + 60)));
      const tgtSwayPitch = Math.max(-0.038, Math.min(0.038, -this.shipPitchRate * 0.018 + speedAccN * 0.014 - this.shipGearCompress * 0.024));
      const tgtSwayYaw   = Math.max(-0.032, Math.min(0.032, -this.shipYawRate * 0.020));
      const tgtSwayRoll  = Math.max(-0.052, Math.min(0.052, -this.shipRollRate * 0.026));
      this.shipSwayPitch += (tgtSwayPitch - this.shipSwayPitch) * swayLerp;
      this.shipSwayYaw   += (tgtSwayYaw   - this.shipSwayYaw)   * swayLerp;
      this.shipSwayRoll  += (tgtSwayRoll  - this.shipSwayRoll)  * swayLerp;

      if (Math.abs(this.shipRollRate) > 0.0005) {
        const ang = this.shipRollRate * dt;
        this.shipRight = norm3(rotateAroundAxis(this.shipRight, this.shipFwd, ang));
        this.shipUp    = norm3(rotateAroundAxis(this.shipUp, this.shipFwd, ang));
        this.shipAutoLevel = false;
      }
      if (Math.abs(this.shipPitchRate) > 0.0005) {
        const ang = this.shipPitchRate * dt;
        this.shipFwd = norm3(rotateAroundAxis(this.shipFwd, this.shipRight, ang));
        this.shipUp  = norm3(rotateAroundAxis(this.shipUp, this.shipRight, ang));
      }
      if (Math.abs(this.shipYawRate) > 0.0005) {
        const yawAxis = this.shipState === 'landed' ? radUp : this.shipUp;
        const ang = this.shipYawRate * dt;
        this.shipFwd   = norm3(rotateAroundAxis(this.shipFwd, yawAxis, ang));
        this.shipRight = norm3(rotateAroundAxis(this.shipRight, yawAxis, ang));
        if (this.shipState === 'landed') this.shipUp = norm3(rotateAroundAxis(this.shipUp, yawAxis, ang));
      }

      // Bank-to-Turn Aerodynamic Coupling + Dihedral Stability (strictly gated on real atmosphere rho >= 0.005!)
      const rollRightNow = this.shipRight[0] * radUp[0] + this.shipRight[1] * radUp[1] + this.shipRight[2] * radUp[2];
      const rollUpNow    = this.shipUp[0] * radUp[0] + this.shipUp[1] * radUp[1] + this.shipUp[2] * radUp[2];
      const rollRadNow   = Math.atan2(rollRightNow, rollUpNow);
      if (this.shipState === 'atmo' && hasAir && atmoBlend > 0.06 && this.shipSpeedMph > 65 && this.shipSpeedMph < 6500) {
        const clampedBank = Math.max(-1.12, Math.min(1.12, rollRadNow));
        const turnRate = -Math.tan(clampedBank) * 0.34 * atmoBlend * Math.min(1, (this.shipSpeedMph - 65) / 280);
        if (Math.abs(turnRate) > 0.001) {
          const tAng = turnRate * dt;
          this.shipFwd   = norm3(rotateAroundAxis(this.shipFwd, radUp, tAng));
          this.shipRight = norm3(rotateAroundAxis(this.shipRight, radUp, tAng));
          this.shipUp    = norm3(rotateAroundAxis(this.shipUp, radUp, tAng));
        }
        if (rollIn === 0 && Math.abs(rollRadNow) < 0.22 && Math.abs(this.shipRollRate) < 0.05) {
          const stabAng = -rollRadNow * 0.75 * atmoBlend * dt;
          this.shipRight = norm3(rotateAroundAxis(this.shipRight, this.shipFwd, stabAng));
          this.shipUp    = norm3(rotateAroundAxis(this.shipUp, this.shipFwd, stabAng));
        }
      }

      // Auto-Level Wings ONLY when explicitly requested (L key / Level button / deliberate landing flare / landed stance / slow hover)
      if (this.shipAutoLevel || this.shipState === 'landed' || (this.shipState === 'hover' && rollIn === 0 && Math.abs(pitchIn) < 0.05)) {
        const df = radUp[0] * this.shipFwd[0] + radUp[1] * this.shipFwd[1] + radUp[2] * this.shipFwd[2];
        const desUp = norm3([radUp[0] - this.shipFwd[0] * df, radUp[1] - this.shipFwd[1] * df, radUp[2] - this.shipFwd[2] * df]);
        const rate = this.shipState === 'landed' ? 9.0 : (this.shipAutoLevel ? 5.5 : 2.2);
        const lerp = Math.min(1, dt * rate);
        this.shipUp = norm3([
          this.shipUp[0] + (desUp[0] - this.shipUp[0]) * lerp,
          this.shipUp[1] + (desUp[1] - this.shipUp[1]) * lerp,
          this.shipUp[2] + (desUp[2] - this.shipUp[2]) * lerp
        ]);
        if (this.shipState === 'landed') {
          const fTang = norm3([this.shipFwd[0] - radUp[0] * df, this.shipFwd[1] - radUp[1] * df, this.shipFwd[2] - radUp[2] * df]);
          const desFwd = norm3([fTang[0] + radUp[0] * 0.025, fTang[1] + radUp[1] * 0.025, fTang[2] + radUp[2] * 0.025]);
          this.shipFwd = norm3([
            this.shipFwd[0] + (desFwd[0] - this.shipFwd[0]) * lerp,
            this.shipFwd[1] + (desFwd[1] - this.shipFwd[1]) * lerp,
            this.shipFwd[2] + (desFwd[2] - this.shipFwd[2]) * lerp
          ]);
        }
        if (this.shipAutoLevel && Math.abs(this.shipUp[0] * desUp[0] + this.shipUp[1] * desUp[1] + this.shipUp[2] * desUp[2]) > 0.9997) {
          this.shipAutoLevel = false;
        }
      }

      // Damped shockwave rotational jolt + critically-damped landing gear spring (zeta=0.75, omega=11)!
      const bRotDamp = Math.exp(-dt * 4.4);
      if (Math.abs(this.shipBouncePitch) > 0.001) {
        const bAng = this.shipBouncePitch * dt;
        this.shipFwd = norm3(rotateAroundAxis(this.shipFwd, this.shipRight, bAng));
        this.shipUp  = norm3(rotateAroundAxis(this.shipUp, this.shipRight, bAng));
        this.shipBouncePitch *= bRotDamp;
      } else this.shipBouncePitch = 0;

      if (Math.abs(this.shipBounceRoll) > 0.001) {
        const rAng = this.shipBounceRoll * dt;
        this.shipRight = norm3(rotateAroundAxis(this.shipRight, this.shipFwd, rAng));
        this.shipUp    = norm3(rotateAroundAxis(this.shipUp, this.shipFwd, rAng));
        this.shipBounceRoll *= bRotDamp;
      } else this.shipBounceRoll = 0;

      if (this.shipBounceShake > 0.002) this.shipBounceShake *= Math.exp(-dt * 9.0);
      else this.shipBounceShake = 0;

      if (this.shipTakeoffT <= 0 && (this.shipGearCompress > 0.001 || Math.abs(this.shipGearVel) > 0.001)) {
        const sprAcc = -121.0 * this.shipGearCompress - 16.5 * this.shipGearVel;
        this.shipGearVel += sprAcc * dt;
        this.shipGearCompress += this.shipGearVel * dt;
        if (this.shipGearCompress < 0) { this.shipGearCompress = 0; this.shipGearVel *= -0.25; }
        else if (this.shipGearCompress > 1) { this.shipGearCompress = 1; this.shipGearVel = 0; }
        if (this.shipGearCompress < 0.001 && Math.abs(this.shipGearVel) < 0.005) {
          this.shipGearCompress = 0;
          this.shipGearVel = 0;
        }
      }

      // Re-orthogonalize basis cleanly
      this.shipFwd = norm3(this.shipFwd);
      this.shipRight = norm3([
        this.shipFwd[1] * this.shipUp[2] - this.shipFwd[2] * this.shipUp[1],
        this.shipFwd[2] * this.shipUp[0] - this.shipFwd[0] * this.shipUp[2],
        this.shipFwd[0] * this.shipUp[1] - this.shipFwd[1] * this.shipUp[0]
      ]);
      this.shipUp = norm3([
        this.shipRight[1] * this.shipFwd[2] - this.shipRight[2] * this.shipFwd[1],
        this.shipRight[2] * this.shipFwd[0] - this.shipRight[0] * this.shipFwd[2],
        this.shipRight[0] * this.shipFwd[1] - this.shipRight[1] * this.shipFwd[0]
      ]);

      // ---- LAYER B: Real Quadratic Atmospheric Aerodynamic Drag (q = 0.5*rho*v^2) + Layer A Mass-Lock Envelope ----
      const cdMach = (hasAir && atmo.mach > 0.4)
        ? (1.0 + 0.38 * Math.exp(-Math.pow((atmo.mach - 1.08) / 0.28, 2)))
        : 1.0;
      const qMaxPa = spaceHeld ? 950000 : 380000;
      const betaCraft = 6909.0;
      const vAeroEqMph = (b.hasAtmo && atmo.rho > 1e-6)
        ? Math.sqrt((2.0 * qMaxPa) / (atmo.rho * cdMach)) * 2.236936
        : C_MAX_MPH;
      const vEnvMph = Math.min(vDriveMaxMph, vAeroEqMph);
      const desiredMph = Math.min(this.shipTargetMph * boostMult, vEnvMph);

      // Keep W-throttle headroom responsive when bumping gravity-well or dense-air ceilings
      this.shipMassLockActive = !this.disintegrated && (this.shipTargetMph * boostMult > vDriveMaxMph * 1.03 || this.shipSpeedMph > vDriveMaxMph * 1.04);
      if (!this.disintegrated && this.shipTargetMph > vDriveMaxMph) {
        this.shipTargetMph = vDriveMaxMph + (this.shipTargetMph - vDriveMaxMph) * Math.exp(-dt * 4.5);
      }
      if (b.hasAtmo && atmo.rho > 0.01 && this.shipTargetMph > vAeroEqMph * 1.05 && !xHeld) {
        this.shipTargetMph = vAeroEqMph * 1.05 + (this.shipTargetMph - vAeroEqMph * 1.05) * Math.exp(-dt * 4.0);
      }
      this.shipAeroLimitActive = !!(b.hasAtmo && atmo.rho > 0.005 && (this.shipTargetMph * boostMult > vAeroEqMph * 0.98 || this.shipSpeedMph > vAeroEqMph * 1.03));

      if (!this.disintegrated && this.shipSpeedMph > vDriveMaxMph) {
        // Smooth Alcubierre metric braking entering a planetary gravity well
        const overRatio = (this.shipSpeedMph - vDriveMaxMph) / Math.max(500, vDriveMaxMph);
        const mlRate = 3.2 + Math.min(10.0, overRatio * 6.5);
        this.shipSpeedMph = vDriveMaxMph + (this.shipSpeedMph - vDriveMaxMph) * Math.exp(-dt * mlRate);
        this.shipAeroBrakeG = 0;
      } else if (this.shipSpeedMph > vAeroEqMph && b.hasAtmo && atmo.rho > 1e-6) {
        // Authentic quadratic aerodynamic reentry / high-Q deceleration!
        const aDragMps2 = (atmo.qPa * cdMach) / betaCraft;
        const maxStepMph = (this.shipSpeedMph - vAeroEqMph) * 0.72;
        const dvDragMph = Math.min(maxStepMph, aDragMps2 * 2.236936 * dt);
        this.shipSpeedMph = Math.max(vAeroEqMph, this.shipSpeedMph - dvDragMph);
        this.shipAeroBrakeG = aDragMps2 / G_SURFACE;
      } else {
        const accelRate = xHeld ? 5.2 : (desiredMph > this.shipSpeedMph
          ? (this.shipState === 'atmo' ? (3.0 * (1.0 - denseDrag * 0.55)) : 5.8)
          : (4.0 + denseDrag * 3.0));
        this.shipSpeedMph += (desiredMph - this.shipSpeedMph) * (1 - Math.exp(-dt * accelRate));
        this.shipAeroBrakeG = 0;
      }
      if (this.shipSpeedMph < 0.08 && desiredMph < 0.1) this.shipSpeedMph = 0;

      // Separate true Flight-Path Velocity Direction (real AoA lag in dense air, instant RCS tracking in vacuum/hover!)
      const velLagRate = (this.shipState === 'atmo' && hasAir && atmoBlend > 0.05 && this.shipSpeedMph > 80)
        ? Math.max(1.8, (6.0 - Math.min(3.2, this.shipSpeedMph / 1200)) * (1.0 - denseDrag * 0.5))
        : 12.0;
      const vLerp = 1 - Math.exp(-dt * velLagRate);
      this.shipVelDir = norm3([
        this.shipVelDir[0] + (this.shipFwd[0] - this.shipVelDir[0]) * vLerp,
        this.shipVelDir[1] + (this.shipFwd[1] - this.shipVelDir[1]) * vLerp,
        this.shipVelDir[2] + (this.shipFwd[2] - this.shipVelDir[2]) * vLerp
      ]);

      // Ground Effect aerodynamic cushion (< 120 ft AGL): strictly requires atmosphere (rho >= 0.005) & solid surface!
      if (this.shipState === 'atmo' && isSolidWorld && hasAir && aglFt0 < 120 && this.shipSpeedMph > 45) {
        const ge = Math.pow(1 - aglFt0 / 120, 2) * atmoBlend;
        const vDotU = this.shipVelDir[0] * radUp[0] + this.shipVelDir[1] * radUp[1] + this.shipVelDir[2] * radUp[2];
        if (vDotU < -0.01) {
          const liftBias = -vDotU * ge * 1.4 * dt;
          this.shipVelDir = norm3([
            this.shipVelDir[0] + radUp[0] * liftBias,
            this.shipVelDir[1] + radUp[1] * liftBias,
            this.shipVelDir[2] + radUp[2] * liftBias
          ]);
        }
      }

      // Telephoto Orbital-to-Surface FOV Curve (46.5 deg orbital makes planets feel colossal -> 51.5 deg surface, 61 deg max!)
      const orbFovBias = -5.0 * smoothstepCPU(15.0, 220.0, atmo.trueAltKm);
      const speedFov = Math.min(4.8, Math.log10(Math.max(1, this.shipSpeedMph / 120)) * 1.45);
      const targetFov = this.shipState === 'landed'
        ? 49.0
        : (51.5 + orbFovBias + speedFov + (spaceHeld ? 4.2 : 0) + this.shipHeat * 2.2);
      this.shipFov += (Math.min(61.0, targetFov) - this.shipFov) * (1 - Math.exp(-dt * 4.2));

      // Angular cockpit micro-buffet (Max-Q transonic + Sutton-Graves reentry + gas/corona floor turbulence!)
      const transonicBuf = atmo.rho > 0.02 ? Math.exp(-Math.pow((atmo.mach - 1.0) / 0.14, 2)) * Math.min(1, atmo.qPa / 28000) : 0;
      const totalBuf = this.shipHeat * 0.0045 + transonicBuf * 0.0032 + this.shipBounceShake * 0.012 + this.shipTakeoffSpool * 0.0022 + this.shipCloudFog * 0.0012 + floorTurbulence;
      this.shipBufPitch = totalBuf > 0.0001 ? (Math.random() - 0.5) * totalBuf : 0;
      this.shipBufRoll  = totalBuf > 0.0001 ? (Math.random() - 0.5) * totalBuf * 1.4 : 0;

      // Advance 64-bit position along true velocity direction + VTOL vertical thrust + non-solid buoyancy!
      const unitsPerSec = (this.shipSpeedMph * 0.00044704) / rBodyKm;
      const totalDist = unitsPerSec * dt;
      const subSteps = !this.disintegrated && totalDist > 0.002 ? Math.min(10, Math.ceil(totalDist / 0.002)) : 1;
      const subDist = totalDist / subSteps;
      const subDt = dt / subSteps;
      const minAglBody = this.getMinSurveyAgl();
      const gearAglBody = this.getGearEyeAgl();

      for (let s = 0; s < subSteps; s++) {
        // Real Orbital Gravity Curvature in Space (> 150 mph in space/vacuum curves smoothly into genuine Keplerian orbits; < 85 mph uses gentle station-keeping hover!)
        if (!this.disintegrated && this.shipState === 'space' && this.shipSpeedMph > 150 && this.shipSpeedMph < 250000) {
          const rCur = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
          const vCurU = Math.max(1e-7, unitsPerSec);
          const gU = (this.getBodyGravity() / (rBodyKm * 1000)) / (rCur * rCur);
          const gravBend = Math.min(0.45, (gU * subDt) / vCurU);
          this.shipVelDir = norm3([
            this.shipVelDir[0] - (this.shipPos[0] / rCur) * gravBend,
            this.shipVelDir[1] - (this.shipPos[1] / rCur) * gravBend,
            this.shipVelDir[2] - (this.shipPos[2] / rCur) * gravBend
          ]);
        }
        this.shipPos[0] += this.shipVelDir[0] * subDist;
        this.shipPos[1] += this.shipVelDir[1] * subDist;
        this.shipPos[2] += this.shipVelDir[2] * subDist;

        // VTOL hover/takeoff vertical climb or Hold-X auto-touchdown descent when slow over solid land!
        let vertVel = this.shipVtolVel + floorBuoyVel;
        if (this.shipState === 'hover' && !spaceHeld && this.shipSpeedMph < 20) {
          if (k['ArrowUp'] || this.touchStickY > 0.25) vertVel += 0.0000035 * vtolScale;
          else if (k['ArrowDown'] || this.touchStickY < -0.25) vertVel -= 0.0000028 * vtolScale;
          else if (xHeld && aglFt0 < 700 && isSolidWorld && (!isEarthWorld || surf0.baseH > surf0.seaLevel)) {
            vertVel -= Math.min(0.0000035 * vtolScale, Math.max(0.0000007 * vtolScale, agl0 * 1.4));
          }
        }
        if (Math.abs(vertVel) > 1e-10) {
          const rV = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
          const dV = vertVel * subDt;
          this.shipPos[0] += (this.shipPos[0] / rV) * dV;
          this.shipPos[1] += (this.shipPos[1] / rV) * dV;
          this.shipPos[2] += (this.shipPos[2] / rV) * dV;
        }

        if (!this.disintegrated) {
          const r = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
          const dirX = this.shipPos[0] / r, dirY = this.shipPos[1] / r, dirZ = this.shipPos[2] / r;

          if (!isSolidWorld) {
            const hardFloorR = isStarWorld ? 1.024 : 1.0008;
            if (r < hardFloorR) {
              this.shipPos[0] = dirX * hardFloorR;
              this.shipPos[1] = dirY * hardFloorR;
              this.shipPos[2] = dirZ * hardFloorR;
              const vDotU = this.shipVelDir[0] * dirX + this.shipVelDir[1] * dirY + this.shipVelDir[2] * dirZ;
              if (vDotU < 0.04) {
                const push = (0.06 - vDotU);
                this.shipVelDir = norm3([
                  this.shipVelDir[0] + dirX * push,
                  this.shipVelDir[1] + dirY * push,
                  this.shipVelDir[2] + dirZ * push
                ]);
              }
            }
          } else {
            const surf = this.getTerrainAndCraterAt(dirX, dirY, dirZ);
            const isLand = !isEarthWorld || surf.baseH > surf.seaLevel;
            let effSurfR = surf.radius;
            if (isLand && (r - surf.radius) < 0.000014 && this.shipState !== 'landed') {
              // 3-point cockpit envelope clearance (±4.5 m around nose/wings) prevents near-plane clipping into steep Alpine slopes when banked!
              const probeAng = Math.max(1.2e-6, 4.5 / (rBodyKm * 1000.0));
              const fProbe = this.shipFwd;
              const rProbe = this.shipRight;
              const sF = this.getTerrainAndCraterAt(dirX + fProbe[0] * probeAng, dirY + fProbe[1] * probeAng, dirZ + fProbe[2] * probeAng).radius;
              const sL = this.getTerrainAndCraterAt(dirX - rProbe[0] * probeAng, dirY - rProbe[1] * probeAng, dirZ - rProbe[2] * probeAng).radius;
              const sR = this.getTerrainAndCraterAt(dirX + rProbe[0] * probeAng, dirY + rProbe[1] * probeAng, dirZ + rProbe[2] * probeAng).radius;
              effSurfR = Math.max(effSurfR, sF, sL, sR);
            }
            const floorAgl = this.shipState === 'landed'
              ? gearAglBody * (1 - this.shipGearCompress * 0.22)
              : minAglBody;
            const minR = effSurfR + floorAgl;

            if (this.shipState === 'landed') {
              const unstickMph = !hasAir ? 95 : Math.max(105, Math.min(185, 145 * Math.sqrt(Math.max(0.35, gRatio))));
              if (this.shipSpeedMph > unstickMph && isLand) {
                this.shipState = 'takeoff';
                this.shipVtolVel = 0.0000025 * vtolScale;
              } else if (!isLand) {
                this.shipState = 'hover';
              } else {
                this.shipPos[0] = dirX * minR;
                this.shipPos[1] = dirY * minR;
                this.shipPos[2] = dirZ * minR;
              }
            } else if (this.shipState === 'takeoff' && this.shipTakeoffT < 0.35) {
              const padR = surf.radius + gearAglBody * (1 - this.shipGearCompress * 0.22);
              this.shipPos[0] = dirX * padR;
              this.shipPos[1] = dirY * padR;
              this.shipPos[2] = dirZ * padR;
            } else {
              const velDotUp = this.shipVelDir[0] * dirX + this.shipVelDir[1] * dirY + this.shipVelDir[2] * dirZ;
              const sinkFps = Math.max(0, -velDotUp * this.shipSpeedMph * 1.46667 - Math.min(0, vertVel) * rBodyKm * 3280.84);
              const rollDegAbs = Math.abs(rollRadNow * 180 / Math.PI);
              const canSafeLand = this.shipState !== 'takeoff' && isLand && sinkFps < safeSinkFps && rollDegAbs < 25 &&
                (this.shipSpeedMph < 165 || this.shipState === 'hover') &&
                (this.shipSpeedMph < 140 || xHeld || sHeld || this.shipState === 'hover');

              if (canSafeLand && r <= surf.radius + gearAglBody) {
                this.shipState = 'landed';
                this.shipGearVel = Math.min(6.5, 1.8 + sinkFps * 0.16);
                this.shipGearCompress = Math.min(0.65, 0.12 + sinkFps * 0.015);
                this.shipBounceShake = Math.min(0.32, 0.08 + sinkFps * 0.008);
                this.sound.playTouchdown(Math.min(1, 0.28 + sinkFps * 0.026));
                this.shipVtolVel = 0;
                this.shipTargetMph = Math.min(this.shipTargetMph, this.shipSpeedMph * 0.38);
                const landR = surf.radius + gearAglBody * (1 - this.shipGearCompress * 0.22);
                this.shipPos[0] = dirX * landR;
                this.shipPos[1] = dirY * landR;
                this.shipPos[2] = dirZ * landR;
              } else if (!canSafeLand && this.shipState !== 'takeoff') {
                // LAYER C: Tight 2-15 ft Physical Surface Repulsor Deflection (ZERO forced auto-level, ZERO 140 ft skim lock, ZERO bounce!)
                const cushionFt = Math.max(2.0, Math.min(15.0, 2.0 + sinkFps * 0.022));
                const cushionR = surf.radius + Math.max(minAglBody, cushionFt / (rBodyKm * 3280.84));
                if (r < cushionR) {
                  // Evaluate true local slope normal only during actual contact (zero cost in normal flight!)
                  const epsS = Math.max(1e-6, 4.0 / (rBodyKm * 1000.0));
                  const refX = Math.abs(dirY) < 0.9 ? 0 : 1, refY = Math.abs(dirY) < 0.9 ? 1 : 0;
                  let t1x = refY * dirZ, t1y = -refX * dirZ, t1z = refX * dirY - refY * dirX;
                  const t1l = Math.hypot(t1x, t1y, t1z) || 1;
                  t1x /= t1l; t1y /= t1l; t1z /= t1l;
                  const t2x = dirY * t1z - dirZ * t1y, t2y = dirZ * t1x - dirX * t1z, t2z = dirX * t1y - dirY * t1x;
                  const sA = this.getTerrainAndCraterAt(dirX + t1x * epsS, dirY + t1y * epsS, dirZ + t1z * epsS).radius;
                  const sB = this.getTerrainAndCraterAt(dirX + t2x * epsS, dirY + t2y * epsS, dirZ + t2z * epsS).radius;
                  const g1 = Math.max(-1.2, Math.min(1.2, (sA - surf.radius) / epsS));
                  const g2 = Math.max(-1.2, Math.min(1.2, (sB - surf.radius) / epsS));
                  const surfNorm = norm3([dirX - t1x * g1 - t2x * g2, dirY - t1y * g1 - t2y * g2, dirZ - t1z * g1 - t2z * g2]);

                  if (r < minR) {
                    this.shipPos[0] = dirX * minR;
                    this.shipPos[1] = dirY * minR;
                    this.shipPos[2] = dirZ * minR;
                  }
                  const vDotN = this.shipVelDir[0] * surfNorm[0] + this.shipVelDir[1] * surfNorm[1] + this.shipVelDir[2] * surfNorm[2];
                  if (vDotN < 0) {
                    const pen = Math.max(0, Math.min(1, (cushionR - r) / Math.max(1e-9, cushionR - minR)));
                    const push = -vDotN * (1.0 + 0.04 * pen);
                    this.shipVelDir = norm3([
                      this.shipVelDir[0] + surfNorm[0] * push,
                      this.shipVelDir[1] + surfNorm[1] * push,
                      this.shipVelDir[2] + surfNorm[2] * push
                    ]);
                    const impFrac = Math.min(1, -vDotN);
                    const speedLoss = Math.min(0.48, impFrac * impFrac * 0.52 + 0.04 * pen);
                    this.shipSpeedMph *= (1.0 - speedLoss);
                    this.shipTargetMph = Math.min(this.shipTargetMph, this.shipSpeedMph);
                    this.shipBounceShake = Math.max(this.shipBounceShake, Math.min(0.60, 0.12 + impFrac * 0.48));
                    this.shipRepulsorFlash = Math.max(this.shipRepulsorFlash || 0, Math.min(1.0, 0.35 + impFrac * 0.65));
                    this.shipRepulsorTimer = 0.42;
                    if (this.simTime - (this._lastRepulsorSfxT || -9) > 0.35) {
                      this._lastRepulsorSfxT = this.simTime;
                      this.sound.playTouchdown(Math.min(1.0, 0.42 + impFrac * 0.58));
                    }
                    const fwdDotN = this.shipFwd[0] * surfNorm[0] + this.shipFwd[1] * surfNorm[1] + this.shipFwd[2] * surfNorm[2];
                    if (r <= minR * 1.0000002 && fwdDotN < -0.04) {
                      const fNudge = (-fwdDotN + 0.02) * Math.min(1, subDt * 6.0 + 0.15);
                      this.shipFwd = norm3([
                        this.shipFwd[0] + surfNorm[0] * fNudge,
                        this.shipFwd[1] + surfNorm[1] * fNudge,
                        this.shipFwd[2] + surfNorm[2] * fNudge
                      ]);
                    }
                  }
                }
              } else if (r < minR) {
                this.shipPos[0] = dirX * minR;
                this.shipPos[1] = dirY * minR;
                this.shipPos[2] = dirZ * minR;
              }
            }
          }
        }
      }

      if (!this.disintegrated) {
        const rNow = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        // Wide 95-radius local orbital arena so player can fly freely Moon <-> Parent Planet <-> Sibling Moons <-> Sun!
        if (rNow > 95.0) {
          const invR = 95.0 / rNow;
          this.shipPos[0] *= invR; this.shipPos[1] *= invR; this.shipPos[2] *= invR;
        }
      }
      // Smooth per-maneuver throttle delta envelope (captures W/S/X/Space holds, discrete +/- clicks & scroll throttle!)
      const pulseLerp = 1 - Math.exp(-dt * 8.5);
      if (xHeld && this.shipSpeedMph > 2) {
        this.shipThrottlePulse += (-1.0 - this.shipThrottlePulse) * pulseLerp;
      } else if (spaceHeld && boostMult > 1.05) {
        this.shipThrottlePulse += (1.0 - this.shipThrottlePulse) * pulseLerp;
      } else if (wHeld && !sHeld) {
        this.shipThrottlePulse += (0.88 - this.shipThrottlePulse) * pulseLerp;
      } else if (sHeld && !wHeld && this.shipSpeedMph > 1.5) {
        this.shipThrottlePulse += (-0.85 - this.shipThrottlePulse) * pulseLerp;
      } else {
        this.shipThrottlePulse *= Math.exp(-dt * 4.5);
        if (Math.abs(this.shipThrottlePulse) < 0.003) this.shipThrottlePulse = 0;
      }
      const throttleDelta = (this.shipState === 'landed' && this.shipSpeedMph < 1 && this.shipTargetMph < 1)
        ? Math.max(0, this.shipThrottlePulse)
        : Math.max(-1, Math.min(1, this.shipThrottlePulse + speedAccN * 0.45));

      // Feed live physics telemetry into the organic Igor/Sebulba/Exotic starship synthesizer (zero-GC scratch!)
      const st = this._soundTelemetry;
      st.speedMph = this.shipSpeedMph;
      st.rho = atmo.rho;
      st.qPa = atmo.qPa;
      st.heat = this.shipHeat;
      st.gLoad = this.shipGLoad;
      st.pitchRate = this.shipPitchRate;
      st.yawRate = this.shipYawRate;
      st.rollRate = this.shipRollRate;
      st.bankRad = rollRadNow;
      st.takeoffSpool = this.shipTakeoffSpool;
      st.cloudFog = this.shipCloudFog;
      st.state = this.shipState;
      st.bodyKind = b.kind;
      st.baseTempK = b.baseTempK || 288;
      st.throttleDelta = throttleDelta;
      this.sound.updateFlightSynth(dt, st, throttleDelta, this.shipRollRate, this.shipYawRate, this.shipPitchRate);
      this.needsRender = true;
    }

    // ---- Step 3D Physics ----
    step(realDt) {
      if (this.mode !== 'survey') {
        this.sound.silenceFlight();
        const camLerp = 1 - Math.exp(-realDt * 12);
        if (this.isCameraMoving()) {
          this.yaw   += (this.targetYaw - this.yaw) * camLerp;
          this.pitch += (this.targetPitch - this.pitch) * camLerp;
          this.dist  += (this.targetDist - this.dist) * camLerp;
          this.shake *= Math.pow(0.03, realDt);
          if (this.shake < 0.0004) this.shake = 0;
          this.needsRender = true;
        }
      }

      if (this.paused) return;

      if (this.mode === 'survey') {
        if (this.warpState && this.warpState.active) {
          this.stepWarpTransit(Math.min(0.05, realDt));
        } else {
          this.stepSurveyFlight(Math.min(0.05, realDt));
        }
      }

      // Dynamic Impact Auto-Iris Exposure: smoothly stops down toward 0.62 on peak blast flashes / fresh fireballs (< 0.6s) and recovers over ~2.2s
      {
        const expDt = Math.min(0.05, Math.max(0.0, realDt || 0));
        let flashStim = Math.min(1.0, (this.shipBlastFlash || 0) * 1.15);
        for (let i = 0; i < this.impacts.length; i++) {
          const im = this.impacts[i];
          if (im.age < 0.6 && im.heatLvl > 0.35) {
            let stim = (1.0 - im.age / 0.6) * Math.min(1.0, im.heatLvl * 0.45);
            if (this.mode === 'survey') {
              const sLen = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
              const dDot = (this.shipPos[0] * im.nx + this.shipPos[1] * im.ny + this.shipPos[2] * im.nz) / sLen;
              stim *= Math.max(0.0, Math.min(1.0, (dDot - 0.80) / 0.19));
            }
            if (stim > flashStim) flashStim = stim;
          }
        }
        const tgtExp = 1.0 - Math.min(0.38, flashStim * 0.38);
        const irisRate = tgtExp < this.camExposure ? 10.5 : 1.15;
        this.camExposure += (tgtExp - this.camExposure) * (1.0 - Math.exp(-expDt * irisRate));
        if (Math.abs(1.0 - this.camExposure) < 0.0005 && tgtExp > 0.999) this.camExposure = 1.0;
      }

      const dt = Math.min(0.035, realDt) * this.timeScale;
      if (!Number.isFinite(dt) || dt <= 0) return;

      // Survey Strike 3-2-1 Countdown & Anti-Spam Cooldown (runs in crisp real time!)
      if (this.mode === 'survey') {
        if (this.surveyStrikeState === 'countdown') {
          this.strikeCountdown -= Math.min(0.05, realDt);
          const ceilSec = Math.ceil(this.strikeCountdown);
          if (ceilSec < this.strikeLastTick && ceilSec > 0) {
            this.strikeLastTick = ceilSec;
            this.sound.playCountdownTick(ceilSec);
            this.notifyStrikeState();
          }
          if (this.strikeCountdown <= 0) {
            this.strikeCountdown = 0;
            this.surveyStrikeState = 'inbound';
            this.sound.playCountdownTick(0);
            this.notifyStrikeState();
            const tgt = this.lockedStrikeTarget;
            if (tgt) this.launchImpactor([tgt.x, tgt.y, tgt.z], true);
            else { this.surveyStrikeState = 'idle'; this.notifyStrikeState(); }
          }
        } else if (this.surveyStrikeState === 'inbound' && this.projectiles.length === 0) {
          this.surveyStrikeState = 'cooldown';
          this.strikeCooldown = 1.6;
          this.lockedStrikeTarget = null;
          this.notifyStrikeState();
        } else if (this.surveyStrikeState === 'cooldown') {
          this.strikeCooldown -= Math.min(0.05, realDt);
          if (this.strikeCooldown <= 0) {
            this.strikeCooldown = 0;
            this.surveyStrikeState = 'idle';
            this.notifyStrikeState();
          }
        }
      }

      // Monumental Planetary-Scale Impact Tempo (default 1x now feels heavy, stately & realistic like old 0.15x!)
      const impTimeScale = this.mode === 'survey'
        ? (0.18 + 0.18 * Math.min(1, Math.max(0, (this.shipTrueAltKm - 35) / 2200)))
        : 0.36;
      const dtImp = dt * impTimeScale;

      this.simTime += dt;
      this.needsRender = true;
      if (this._warpCooldown > 0) this._warpCooldown = Math.max(0, this._warpCooldown - realDt);

      // ---- 1. Free-Flight Physical Proximity Hand-Off (Moons <-> Planets <-> Belt <-> Sun — ALWAYS active, zero glitches/ping-pong!) ----
      if (this.mode === 'survey' && !this.disintegrated && !this.warpState.active && this._warpCooldown <= 0) {
        const { list: sysList, count: sysCnt } = this.getSystemCompanions();
        let handedOff = false;
        for (let ci = 0; ci < sysCnt; ci++) {
          const comp = sysList[ci];
          const dx = this.shipPos[0] - comp.pos[0];
          const dy = this.shipPos[1] - comp.pos[1];
          const dz = this.shipPos[2] - comp.pos[2];
          const dComp = Math.hypot(dx, dy, dz);
          if (dComp < 1e-6) continue;
          const invD = 1.0 / dComp;
          const ux = dx * invD, uy = dy * invD, uz = dz * invD;
          // Require positive closing velocity toward companion -> mathematically prevents ping-pong oscillation!
          const closing = -(this.shipVelDir[0] * ux + this.shipVelDir[1] * uy + this.shipVelDir[2] * uz);
          if (closing < 0.10 || this.shipSpeedMph < 8) continue;
          const sinApp = Math.min(0.95, comp.radius / dComp);
          const thetaApp = Math.asin(sinApp);
          if (thetaApp >= 0.18 || dComp <= Math.max(comp.radius * 4.2, 1.4)) {
            const targetDef = SOLAR_BODIES[comp.key];
            const minSafeR = targetDef && targetDef.kind === 'star' ? 2.45 : (targetDef && targetDef.hasRings ? 2.85 : 2.15);
            const dNew = Math.max(minSafeR, Math.min(14.0, 1.0 / Math.max(0.08, sinApp)));
            this.setBody(comp.key, { silentTransit: true, preserveFlight: true });
            this.shipPos[0] = ux * dNew;
            this.shipPos[1] = uy * dNew;
            this.shipPos[2] = uz * dNew;
            // Scale extreme cruise speeds cleanly to target world radius so tiny moons like Phobos never zip past in 1 frame!
            const maxArriveMph = Math.max(1200, Math.min(55000, (targetDef ? targetDef.radiusKm : 1737) * 28));
            if (this.shipSpeedMph > maxArriveMph) {
              this.shipSpeedMph = maxArriveMph;
              this.shipTargetMph = Math.min(this.shipTargetMph, maxArriveMph * 0.78);
            }
            this._warpCooldown = 2.6;
            this.shipWarpLockKey = '';
            this.shipWarpLockTimer = 0;
            this.sound.playWarpArrival(this.body ? this.body.kind : 'terrestrial');
            if (this.onImpactEvent) this.onImpactEvent(`ENTERING ${this.body.name.toUpperCase()} ORBIT · ${this.body.subtitle.toUpperCase()}`);
            handedOff = true;
            break;
          }
        }
        // Direct high-speed free flight toward the Sun from ANY planet or moon!
        if (!handedOff && this.bodyKey !== 'sun') {
          const rCurSun = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
          const sunAlign = this.shipFwd[0] * this.sunDir[0] + this.shipFwd[1] * this.sunDir[1] + this.shipFwd[2] * this.sunDir[2];
          if (rCurSun > 7.5 && this.shipSpeedMph > 120000 && sunAlign > 0.955) {
            this._sunApproachTimer = (this._sunApproachTimer || 0) + Math.min(0.05, realDt);
            if (this._sunApproachTimer >= 0.75) {
              this._sunApproachTimer = 0;
              this.startWarpTransit('sun');
            }
          } else if (this._sunApproachTimer > 0) {
            this._sunApproachTimer = Math.max(0, this._sunApproachTimer - Math.min(0.05, realDt) * 2.0);
          }
        }
      }

      // ---- 2. Sustained 1.15s Nav-Beacon Warp Lock -> 5-Phase Continuous Supercruise (Guarded behind warpLockEnabled!) ----
      if (this.warpLockEnabled && this.mode === 'survey' && !this.warpState.active && this._warpCooldown <= 0) {
        const srW = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        let bestKey = '';
        let bestAlign = 0.96;
        if (srW > 1.35 && this.shipSpeedMph > 65000) {
          const beacons = this.getSolarNavBeacons();
          for (let bi = 0; bi < beacons.length; bi++) {
            const bc = beacons[bi];
            const align = this.shipFwd[0] * bc.dir[0] + this.shipFwd[1] * bc.dir[1] + this.shipFwd[2] * bc.dir[2];
            if (align > bestAlign) {
              bestAlign = align;
              bestKey = bc.key;
            }
          }
        }
        if (bestKey) {
          if (this.shipWarpLockKey !== bestKey) {
            this.shipWarpLockKey = bestKey;
            this.shipWarpLockTimer = 0;
          }
          this.shipWarpLockTimer += Math.min(0.05, realDt);
          const lockFrac = Math.min(1, this.shipWarpLockTimer / 1.15);
          this.sound.updateWarpAudio('charge', lockFrac * 0.65, lockFrac * 0.35);
          if (this.shipWarpLockTimer >= 1.15) {
            this.startWarpTransit(bestKey);
          }
        } else if (this.shipWarpLockTimer > 0) {
          this.shipWarpLockTimer = Math.max(0, this.shipWarpLockTimer - Math.min(0.05, realDt) * 2.5);
          if (this.shipWarpLockTimer <= 0.001) {
            this.shipWarpLockTimer = 0;
            this.shipWarpLockKey = '';
            this.sound.updateWarpAudio('idle', 0, 0);
          }
        }
      } else if (!this.warpLockEnabled && this.shipWarpLockTimer > 0) {
        this.shipWarpLockTimer = 0;
        this.shipWarpLockKey = '';
        if (!this.warpState.active) this.sound.updateWarpAudio('idle', 0, 0);
      }

      if (this.breakage < Math.min(1.0, this.targetBreakage)) {
        this.breakage = Math.min(1.0, this.breakage + (Math.min(1.0, this.targetBreakage) - this.breakage) * Math.min(1, dtImp * 1.15) + dtImp * 0.02);
      }
      if (this.disintegrated && this.disintegrateProg < 1.05) {
        this.disintegrateProg = Math.min(1.05, this.disintegrateProg + dtImp * 0.34);
      }

      if (this.impacts.length > 0) {
        const isSrv = this.mode === 'survey' && !this.disintegrated;
        let sNx = 0, sNy = 1, sNz = 0;
        if (isSrv) {
          const sr = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
          sNx = this.shipPos[0] / sr; sNy = this.shipPos[1] / sr; sNz = this.shipPos[2] / sr;
        }
        for (let i = 0; i < this.impacts.length; i++) {
          const im = this.impacts[i];
          im.age += dtImp;
          if (im.shockSpeed > 0) {
            // Never stall at a small maxShockRad — expand smoothly and retire once faded out!
            im.shockRad = Math.min(Math.PI * 1.18, im.shockRad + im.shockSpeed * dtImp);
            const maxWaveAge = Math.max(5.2, Math.min(12.2, 5.2 + im.craterRad * 16.0));
            if (im.age > maxWaveAge || im.shockRad >= Math.PI * 1.17) {
              im.shockSpeed = 0;
            }
            // Basin-scale Antipodal Seismic Focusing: when converging Rayleigh/P-waves focus at ang ~ pi, shatter antipodal crust!
            if (!im.antipodeTriggered && im.craterRad > 0.08 && im.stretch >= 0 && im.shockRad >= 3.04 && this.body && this.body.hasSolidSurface !== false && this.mode !== 'horizon') {
              im.antipodeTriggered = true;
              const ax = -im.nx, ay = -im.ny, az = -im.nz;
              const aRad = Math.min(0.16, im.craterRad * 0.42);
              const aSurfR = this.getTerrainAndCraterAt(ax, ay, az).radius;
              this.recordImpactSite(ax, ay, az, aRad * this.getBodyRadiusKm() * 2.0, aRad, 0, 0, false, false, true);
              if (this.impacts.length < MAX_IMPACTS) {
                this.impacts.push({
                  nx: ax, ny: ay, nz: az,
                  axX: 1, axY: 0, axZ: 0, stretch: 1.0,
                  craterRad: aRad, craterDepth: 0.0001, age: 0.02, heatLvl: Math.min(1.6, im.heatLvl * 0.68),
                  shockRad: 0.0, shockSpeed: 0.0, maxShockRad: 0.0,
                  rSurf: aSurfR, isExit: true, shipHitShock: true, antipodeTriggered: true
                });
              }
              for (let ap = 0; ap < 18; ap++) {
                const sp = 0.06 + Math.random() * 0.14;
                this.spawnParticle(
                  ax * aSurfR, ay * aSurfR, az * aSurfR,
                  ax * sp + (Math.random() - 0.5) * 0.08, ay * sp + (Math.random() - 0.5) * 0.08, az * sp + (Math.random() - 0.5) * 0.08,
                  0.62, 0.48, 0.36, 0.46, Math.max(0.015, aRad * 0.45), 1.0, 12 + Math.random() * 10, 950, 0.04
                );
              }
              if (this.onImpactEvent) this.onImpactEvent('ANTIPODAL EXIT BREAKOUT · SEISMIC FOCUSING');
            }
          }
          // Physical delayed shockwave airblast arrival at ship in Survey mode (gated on real atmosphere or landed ground tremor!)
          const canFeelBlast = !!((this.body && this.body.hasAtmo && this.atmoHealth > 5) || this.shipState === 'landed');
          if (isSrv && canFeelBlast && im.shockSpeed > 0 && !im.shipHitShock && this.shipTrueAltKm < 90 && im.age < 28.0) {
            const angToShip = Math.acos(Math.max(-1, Math.min(1, sNx * im.nx + sNy * im.ny + sNz * im.nz)));
            if (im.shockRad >= angToShip && angToShip < 0.75) {
              im.shipHitShock = true;
              const prox = Math.exp(-angToShip * 4.5);
              const blast = Math.min(1.0, (0.28 + im.heatLvl * 0.22) * prox);
              if (blast > 0.05) {
                this.shipBounceShake = Math.min(1.0, this.shipBounceShake + blast * 0.65);
                this.shipBouncePitch += (Math.random() - 0.3) * blast * 0.45;
                this.shipBounceRoll  += (Math.random() - 0.5) * blast * 0.65;
                this.sound.playImpact(Math.max(11, 14 + (im.heatLvl || 0.5) * 8), {
                  isVacuum: !(this.body && this.body.hasAtmo),
                  distScale: Math.min(0.85, blast * 0.85)
                });
              }
            }
          }
        }
        this.syncImpactUniforms();
      }

      // Step 3D Water/Mud/Lava Impact Splash Crowns (slow-motion in ground view via dtImp!)
      for (let i = this.crowns.length - 1; i >= 0; i--) {
        const cr = this.crowns[i];
        cr.age += dtImp;
        if (cr.age >= cr.dur) this.crowns.splice(i, 1);
      }

      // Heavy Cohesive Layer-Derived Fragments (Curved Crust Plates, Faceted Core Shards & Viscous Mantle Lobes!)
      for (let i = this.planetChunks.length - 1; i >= 0; i--) {
        const ch = this.planetChunks[i];
        const r = Math.hypot(ch.x, ch.y, ch.z) || 0.01;
        const isFluidLobe = ch.viscous > 0.85;
        const gSelf = this.disintegrated
          ? ((isFluidLobe ? 0.16 : (ch.viscous > 0.65 ? 0.20 : 0.075)) / (r * r * r + 0.42))
          : (this.getBodyG() / (r * r * r + 0.05));
        ch.vx -= ch.x * gSelf * dtImp; ch.vy -= ch.y * gSelf * dtImp; ch.vz -= ch.z * gSelf * dtImp;
        if (isFluidLobe) {
          const viscDrag = Math.exp(-dtImp * 0.14);
          ch.vx *= viscDrag; ch.vy *= viscDrag; ch.vz *= viscDrag;
        }
        ch.x += ch.vx * dtImp; ch.y += ch.vy * dtImp; ch.z += ch.vz * dtImp;
        if (ch.rotM && ch.hingeAxis) {
          rotateMat3Axis(ch.rotM, ch.hingeAxis[0], ch.hingeAxis[1], ch.hingeAxis[2], ch.hingeRate * dtImp);
        } else {
          ch.rx += ch.vrx * dtImp; ch.ry += ch.vry * dtImp; ch.rz += ch.vrz * dtImp;
        }
        ch.heat = Math.max(0.18, ch.heat - dtImp * 0.025);
        if (ch.spallAge !== undefined) {
          ch.spallAge += dtImp;
          const rNew = Math.hypot(ch.x, ch.y, ch.z);
          const vRad = (ch.x * ch.vx + ch.y * ch.vy + ch.z * ch.vz) / Math.max(0.01, rNew);
          if (!this.disintegrated && ch.spallAge > 0.35 && rNew < 0.996 && vRad < 0) {
            // Spall plate slams back onto the intact planet surface -> small dust/ember burst & cull (never ghosts inside!)
            const snx = ch.x / rNew, sny = ch.y / rNew, snz = ch.z / rNew;
            for (let p = 0; p < 4; p++) {
              this.spawnParticle(
                snx * 1.005, sny * 1.005, snz * 1.005,
                (snx + (Math.random() - 0.5) * 0.6) * 0.08,
                (sny + (Math.random() - 0.5) * 0.6) * 0.08,
                (snz + (Math.random() - 0.5) * 0.6) * 0.08,
                ch.color[0] * 1.2, ch.color[1] * 1.2, ch.color[2] * 1.2, 0.55,
                Math.max(0.012, ch.sx * 0.55), 1.0, 2.2 + Math.random() * 1.8, 420, 0.0
              );
            }
            this.planetChunks.splice(i, 1);
            continue;
          }
        }
        if (r > 18.0) this.planetChunks.splice(i, 1);
      }

      // Flying 3D projectiles (2-Phase Pacing: Snappy Cruise -> Monumental Atmospheric Entry & Impact!)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        if (!pr) continue;

        if (pr.isHorizon) {
          if (pr.penetrating) {
            pr.age += dtImp;
            pr.penAge += dtImp;
            const brake = Math.exp(-dtImp * (3.2 + (1.0 - Math.min(0.80, pr.diam / 2500000)) * 3.4));
            pr.vx *= brake; pr.vy *= brake; pr.vz *= brake;
            pr.x += pr.vx * dtImp; pr.y += pr.vy * dtImp; pr.z += pr.vz * dtImp;
            pr.heat = Math.min(2.1, pr.heat + dtImp * 4.5);
            if (pr.penAge >= pr.penDur) this.projectiles.splice(i, 1);
            continue;
          }
          const surfYPre = 0.24 - 0.055 * pr.x * pr.x;
          const rawHDt = (pr.y > surfYPre + 0.55)
            ? (Math.min(0.035, realDt) * this.timeScale * 0.90)
            : dtImp;
          const hDt = (Number.isFinite(pr.tRem) && pr.tRem > 0) ? Math.min(rawHDt, pr.tRem) : rawHDt;
          pr.age += hDt;
          const oldVy = pr.vy;
          pr.vy -= 0.45 * hDt;
          pr.x += pr.vx * hDt;
          pr.y += 0.5 * (oldVy + pr.vy) * hDt;
          pr.z += pr.vz * hDt;
          if (Number.isFinite(pr.tRem)) pr.tRem -= hDt;
          const surfY = 0.24 - 0.055 * pr.x * pr.x;
          if (pr.y < surfY + 0.45) {
            pr.heat = Math.min(1.6, pr.heat + hDt * 3.5);
            if (this.showTrails) {
              this.spawnParticle(pr.x, pr.y, pr.z, -pr.vx * 0.12, -pr.vy * 0.12, 0, 1.0, 0.65, 0.25, 0.85, Math.max(0.028, pr.visR * 1.3), 2.0, 0.35, 5500, 0.04);
            }
            if (pr.airburstRisk && pr.y <= pr.airburstR) {
              this.triggerImpact(pr.x, pr.y, pr.z, pr, true, false, false);
              this.projectiles.splice(i, 1);
              continue;
            }
          }
          if ((Number.isFinite(pr.tRem) && pr.tRem <= 1e-4) || pr.y <= surfY) {
            pr.x = pr.tx; pr.y = pr.ty; pr.z = pr.tz;
            this.triggerImpact(pr.tx, pr.ty, pr.tz, pr, false, false, false);
            pr.penetrating = true;
            pr.penAge = 0;
            pr.penDur = Math.min(1.05, 0.45 + pr.visR * 2.2);
            continue;
          }
          if (pr.age > 16 || pr.y < -1.5) this.projectiles.splice(i, 1);
          continue;
        }

        // Direct interior Cutaway / Slice wall strike (constant velocity along exact open-octant line -> hits exact clicked mantle/core point!)
        if (pr.isCutTarget) {
          if (pr.penetrating) {
            pr.age += dtImp;
            pr.penAge += dtImp;
            const brake = Math.exp(-dtImp * 5.2);
            pr.vx *= brake; pr.vy *= brake; pr.vz *= brake;
            pr.x += pr.vx * dtImp; pr.y += pr.vy * dtImp; pr.z += pr.vz * dtImp;
            pr.heat = Math.min(2.15, pr.heat + dtImp * 6.5);
            if (pr.penAge >= pr.penDur) this.projectiles.splice(i, 1);
            continue;
          }
          const cDt = pr.remDist > 0.38 ? (Math.min(0.035, realDt) * this.timeScale * 0.90) : dtImp;
          pr.age += cDt;
          const spd = Math.hypot(pr.vx, pr.vy, pr.vz) || 0.1;
          const stepDist = spd * cDt;
          if (pr.remDist < 0.48) {
            pr.heat = Math.min(1.85, pr.heat + cDt * 4.2);
            if (this.showTrails) {
              this.spawnParticle(pr.x, pr.y, pr.z, -pr.vx * 0.08, -pr.vy * 0.08, -pr.vz * 0.08, 1.0, 0.70, 0.28, 0.90, Math.max(0.016, pr.visR * 1.25), 2.0, 0.30, 5800, 0.02);
            }
          }
          if (stepDist >= pr.remDist - pr.visR * 0.45) {
            pr.x = pr.tx; pr.y = pr.ty; pr.z = pr.tz;
            pr.remDist = 0;
            this.triggerImpact(pr.tx, pr.ty, pr.tz, pr, false, false, false);
            pr.penetrating = true;
            pr.penAge = 0;
            pr.penDur = Math.max(0.08, Math.min(0.75, (pr.visR * 2.2) / Math.max(0.25, spd)));
            continue;
          }
          pr.x += pr.vx * cDt; pr.y += pr.vy * cDt; pr.z += pr.vz * cDt;
          pr.remDist -= stepDist;
          if (pr.age > 24) this.projectiles.splice(i, 1);
          continue;
        }

        // Physical Contact & Planetary Deceleration Penetration Phase (Melosh contact/compression timescale tau ~ D / v!)
        if (pr.penetrating) {
          pr.age += dtImp;
          pr.penAge += dtImp;
          const massKeep = Math.min(0.84, pr.diam / 2500000);
          const vNow = Math.hypot(pr.vx, pr.vy, pr.vz) || 0.5;
          const brake = Math.exp(-dtImp * (3.4 + (1.0 - massKeep) * 4.5 + Math.min(6.0, vNow * 0.45)));
          pr.vx *= brake; pr.vy *= brake; pr.vz *= brake;
          pr.x += pr.vx * dtImp; pr.y += pr.vy * dtImp; pr.z += pr.vz * dtImp;
          pr.heat = Math.min(2.15, pr.heat + dtImp * 6.5);
          if (pr.penAge >= pr.penDur) this.projectiles.splice(i, 1);
          continue;
        }

        // 2-Phase Pacing: snappy cruise through empty space (r > 1.24), handing smoothly into heavy monumental dtImp on atmospheric entry!
        const rPre = Math.hypot(pr.x, pr.y, pr.z);
        const prDt = (!pr.isSurveyEntry && rPre > 1.24)
          ? (Math.min(0.035, realDt) * this.timeScale * 0.90)
          : dtImp;
        pr.age += prDt;

        // Adaptive sub-stepping so fast/relativistic OR meter-scale Survey impactors leave continuous wakes & NEVER tunnel!
        const stepSpd = Math.hypot(pr.vx, pr.vy, pr.vz);
        const maxSubStep = pr.isSurveyEntry ? Math.max(0.0004, Math.min(0.025, (pr.entryDist || 0.02) * 0.08)) : 0.018;
        const nSub = Math.min(40, Math.max(1, Math.ceil((stepSpd * prDt) / maxSubStep)));
        const subDt = prDt / nSub;
        let removedProj = false;

        const gProj = (pr.gProj !== undefined) ? pr.gProj : this.getBodyG();
        const bCur = this.body || SOLAR_BODIES.earth;
        const rBodyKmP = this.getBodyRadiusKm();
        const hasAirP = !!(bCur.hasAtmo && bCur.hasSolidSurface !== false && (bCur.rho0 || 0) > 0.001 && this.atmoHealth > 4);
        const atmoTopKm = Math.max(85, (bCur.karmanKm || 100) * 1.25);
        const atmoEntryR = 1.0 + Math.min(0.06, atmoTopKm / rBodyKmP);

        for (let sub = 0; sub < nSub; sub++) {
          const prevX = pr.x, prevY = pr.y, prevZ = pr.z;
          const r = Math.hypot(prevX, prevY, prevZ) || 0.001;
          if (!pr.piercedEntry && !this.disintegrated && !pr.isSurveyEntry) {
            // Exact forward RK2 midpoint hyperbolic gravity (exact time-reversal dual of computeApproachTrajectory -> 0.0° hit at all angles/speeds!)
            const invR3 = gProj / (r * r * r);
            const ax = -pr.x * invR3, ay = -pr.y * invR3, az = -pr.z * invR3;
            const mx = pr.x + pr.vx * subDt * 0.5;
            const my = pr.y + pr.vy * subDt * 0.5;
            const mz = pr.z + pr.vz * subDt * 0.5;
            const rm = Math.hypot(mx, my, mz) || 0.001;
            const gm = gProj / (rm * rm * rm);
            pr.x += (pr.vx + ax * subDt * 0.5) * subDt;
            pr.y += (pr.vy + ay * subDt * 0.5) * subDt;
            pr.z += (pr.vz + az * subDt * 0.5) * subDt;
            pr.vx += -mx * gm * subDt;
            pr.vy += -my * gm * subDt;
            pr.vz += -mz * gm * subDt;
          } else {
            pr.x += pr.vx * subDt; pr.y += pr.vy * subDt; pr.z += pr.vz * subDt;
          }
          const rNew = Math.hypot(pr.x, pr.y, pr.z);

          // Atmospheric entry plasma, bolide ionization sheath, aerodynamic deceleration & angle-dependent airburst (ZERO air heating/skip on vacuum Moon/Mercury!)
          const isRelProj = pr.phys.beta > 0.05;
          if (!this.disintegrated && (hasAirP || isRelProj) && rNew < atmoEntryR && rNew > 0.98) {
            const altDepth = Math.max(0, Math.min(1, (atmoEntryR - rNew) / Math.max(0.002, atmoEntryR - 1.0)));
            const heatInc = pr.isSurveyEntry
              ? (hasAirP ? (2.2 + altDepth * 7.5) : 0.6)
              : (isRelProj ? 12.0 : 3.4);
            pr.heat = Math.min(2.05, pr.heat + subDt * heatInc);
            // Gentle aerodynamic deceleration for meter-scale meteors plunging into dense lower atmosphere
            if (pr.isSurveyEntry && hasAirP && pr.diam < 500 && pr.phys.beta < 0.02) {
              const sizeDrag = Math.max(0.05, 1.0 - Math.log10(Math.max(0.01, pr.diam) / 0.01) / 4.7);
              const dragK = altDepth * altDepth * sizeDrag * 0.32 * Math.min(1.8, bCur.atmoDens);
              const brake = Math.exp(-subDt * dragK);
              pr.vx *= brake; pr.vy *= brake; pr.vz *= brake;
            }
            if (this.showTrails && (sub === 0 || nSub > 2)) {
              const isRel = isRelProj;
              let trailSz;
              if (pr.isSurveyEntry) {
                // Real bolide ionized plasma sheath makes 1 cm - 50 m fireballs vividly visible streaking across the sky without bloating their crater!
                const dCamPr = Math.hypot(pr.x - this.camPos[0], pr.y - this.camPos[1], pr.z - this.camPos[2]);
                const bolideHalo = pr.diam < 50 ? Math.min(0.0014, Math.max(0.000018, dCamPr * 0.011)) : 0.0;
                trailSz = Math.min(0.012, Math.max(bolideHalo, pr.visR * (1.8 + altDepth * 1.4)));
              } else {
                trailSz = Math.max(0.016, pr.visR * 1.25);
              }
              if (hasAirP || isRel) {
                this.spawnParticle(
                  pr.x + (Math.random() - 0.5) * trailSz * 0.30, pr.y + (Math.random() - 0.5) * trailSz * 0.30, pr.z + (Math.random() - 0.5) * trailSz * 0.30,
                  -pr.vx * 0.06 + (Math.random() - 0.5) * trailSz * 0.6, -pr.vy * 0.06 + (Math.random() - 0.5) * trailSz * 0.6, -pr.vz * 0.06 + (Math.random() - 0.5) * trailSz * 0.6,
                  isRel ? 0.70 : 1.0, isRel ? 0.90 : (0.68 + altDepth * 0.26), isRel ? 1.0 : (0.30 + altDepth * 0.42), 0.94,
                  trailSz, 2.0, pr.isSurveyEntry ? (0.55 + Math.random() * 0.55) : (0.32 + Math.random() * 0.25), 5800, 0.02
                );
                if (pr.isSurveyEntry && hasAirP && altDepth > 0.08 && Math.random() < 0.64) {
                  this.spawnParticle(
                    pr.x, pr.y, pr.z,
                    -pr.vx * 0.02 + (Math.random() - 0.5) * trailSz * 0.4, -pr.vy * 0.02 + (Math.random() - 0.5) * trailSz * 0.4, -pr.vz * 0.02 + (Math.random() - 0.5) * trailSz * 0.4,
                    0.88, 0.86, 0.84, 0.24,
                    trailSz * 1.15, 1.0, 2.2 + Math.random() * 2.0, 650, 0.008
                  );
                }
              }
            }
            if (hasAirP && pr.airburstRisk && rNew <= pr.airburstR) {
              this.triggerImpact(pr.x, pr.y, pr.z, pr, true, false, false);
              this.projectiles.splice(i, 1);
              removedProj = true;
              break;
            }
            if (hasAirP && !pr.skipped && !pr.isSurveyEntry && pr.angle <= 14 && pr.diam < 50000 && !pr.pierceMode && rNew <= 1.018) {
              pr.skipped = true;
              const nx = pr.x / rNew, ny = pr.y / rNew, nz = pr.z / rNew;
              const vn = pr.vx * nx + pr.vy * ny + pr.vz * nz;
              if (vn < 0) {
                pr.vx -= 1.65 * vn * nx; pr.vy -= 1.65 * vn * ny; pr.vz -= 1.65 * vn * nz;
                pr.vx *= 0.86; pr.vy *= 0.86; pr.vz *= 0.86;
              }
              this.triggerImpact(pr.x, pr.y, pr.z, pr, false, false, true);
              break;
            }
          }

          if (!this.disintegrated) {
            const prSurfR = pr.rSurf || 1.0;
            const hitSurfaceR = pr.isSurveyEntry
              ? this.getTerrainAndCraterAt(pr.x / rNew, pr.y / rNew, pr.z / rNew).radius + pr.visR * 0.45
              : (prSurfR + 0.002);
            if (!pr.piercedEntry && rNew <= hitSurfaceR) {
              // Interpolate exact sub-step surface crossing so even shallow 15° or 0.9c impacts land dead-center!
              const frac = (r > hitSurfaceR && r > rNew + 1e-7)
                ? Math.max(0, Math.min(1, (r - hitSurfaceR) / (r - rNew)))
                : 1.0;
              let hitX = prevX + (pr.x - prevX) * frac;
              let hitY = prevY + (pr.y - prevY) * frac;
              let hitZ = prevZ + (pr.z - prevZ) * frac;
              const rHit = Math.hypot(hitX, hitY, hitZ) || 1.0;
              if (!pr.isSurveyEntry && !pr.pierceMode && Number.isFinite(pr.tx)) {
                const pNx = hitX / rHit, pNy = hitY / rHit, pNz = hitZ / rHit;
                if (pNx * pr.tx + pNy * pr.ty + pNz * pr.tz > 0.985) {
                  hitX = pr.tx * prSurfR;
                  hitY = pr.ty * prSurfR;
                  hitZ = pr.tz * prSurfR;
                }
              }
              pr.x = hitX; pr.y = hitY; pr.z = hitZ;
              if (pr.pierceMode && !pr.isSurveyEntry) {
                pr.piercedEntry = true;
                this.triggerImpact(hitX, hitY, hitZ, pr, false, false, false);
                // Core-transit drag & energy dissipation (~0.68x exit velocity!)
                pr.vx *= 0.68; pr.vy *= 0.68; pr.vz *= 0.68;
              } else {
                this.triggerImpact(hitX, hitY, hitZ, pr, false, false, false);
                // Melosh contact & compression duration tau_c ~ D / v (crisp & fast for small/fast, heavy & slow for giant planetoids!)
                const vHit = Math.max(0.05, Math.hypot(pr.vx, pr.vy, pr.vz));
                pr.penetrating = true;
                pr.penAge = 0;
                pr.penDur = pr.isSurveyEntry
                  ? Math.max(0.06, Math.min(0.55, (pr.visR * 6.0) / vHit))
                  : Math.max(0.05, Math.min(0.85, (pr.visR * 2.2) / vHit));
                break;
              }
            } else if (pr.piercedEntry && rNew > 1.01) {
              this.triggerImpact(pr.x, pr.y, pr.z, pr, false, true, false);
              this.projectiles.splice(i, 1);
              removedProj = true;
              break;
            }
          }
        }

        if (!removedProj && (pr.age > 32 || Math.hypot(pr.x, pr.y, pr.z) > 9.0)) this.projectiles.splice(i, 1);
      }

      // 3D Ballistic Particles + 3-Stage Pyrocumulonimbus (PyroCb) Convective Cloud Physics + Specific Orbital Energy!
      const gBodyP = this.getBodyG();
      const bBodyP = this.body || SOLAR_BODIES.earth;
      const hasAtmoP = !!(bBodyP.hasAtmo && this.atmoHealth > 8);
      const hasPyroAtmoP = hasAtmoP && bBodyP.hasSolidSurface !== false;
      const cTintP = bBodyP.cloudTint || DEFAULT_CLOUD_TINT;
      const impLenP = this.impacts.length;
      const impStartP = Math.max(0, impLenP - 6);
      // Hoist per-frame exponential drag factors once outside the particle loop (saves up to 5,500 Math.exp/frame!)
      const dragP    = Math.exp(-dtImp * 0.76);
      const dragB    = Math.exp(-dtImp * 0.38);
      const dragBRad = Math.exp(-dtImp * 2.2);
      const dragCap  = Math.exp(-dtImp * 4.5);
      const dragH    = Math.exp(-dtImp * 0.82);
      const dragBH   = Math.exp(-dtImp * 0.36);
      const dragBVH  = Math.exp(-dtImp * 1.4);
      let orbCnt = 0, escCnt = 0;
      for (let i = this.pCount - 1; i >= 0; i--) {
        this.pLife[i] -= dtImp;
        if (this.pLife[i] <= 0) { this.removeParticleSwap(i); continue; }

        let x = this.pX[i], y = this.pY[i], z = this.pZ[i];
        let vx = this.vX[i], vy = this.vY[i], vz = this.vZ[i];
        const r = Math.hypot(x, y, z) || 0.001;
        const kind = this.pKind[i];

        if (this.mode === 'horizon') {
          const surfYH = 0.24 - 0.055 * x * x;
          if (kind === 1.0) {
            const hRelH = Math.max(0, y - surfYH);
            const buoyH = this.pBuoy[i];
            if (hasPyroAtmoP && buoyH < 0) {
              // Layer 1 Ground-Hugging Base Surge in Horizon mode
              vx *= dragBH; vz *= dragBH;
              vy = (vy - 0.03 * dtImp) * dragBVH;
              this.pSize[i] += dtImp * 0.016;
            } else if (hasPyroAtmoP && buoyH > 0) {
              const lclH = 0.09, tropoH = 0.24;
              const isEarthAtmo = (bBodyP.id === 3);
              const isMarsAtmo = (bBodyP.id === 5);
              if (hRelH < lclH) {
                vy += buoyH * 1.15 * dtImp;
                this.pSize[i] += dtImp * 0.022;
              } else if (hRelH < tropoH) {
                vy += buoyH * 1.05 * dtImp;
                const cBlend = Math.min(1, dtImp * 0.85);
                const tR = isEarthAtmo ? cTintP[0] * 0.93 : (isMarsAtmo ? 0.78 : 0.68);
                const tG = isEarthAtmo ? cTintP[1] * 0.94 : (isMarsAtmo ? 0.44 : 0.54);
                const tB = isEarthAtmo ? cTintP[2] * 0.96 : (isMarsAtmo ? 0.28 : 0.32);
                this.pR[i] += (tR - this.pR[i]) * cBlend;
                this.pG[i] += (tG - this.pG[i]) * cBlend;
                this.pB[i] += (tB - this.pB[i]) * cBlend;
                this.pSize[i] += dtImp * 0.036;
              } else {
                vy *= dragCap;
                vy -= Math.max(0, hRelH - tropoH) * 1.6 * dtImp;
                const spreadSgn = (this.pSeed[i] % 2.0 > 1.0) ? 1.0 : -1.0;
                vx += (spreadSgn * buoyH * 1.2 + 0.025) * dtImp;
                const iBlend = Math.min(1, dtImp * 0.70);
                const aR = isEarthAtmo ? 0.94 : (isMarsAtmo ? 0.82 : 0.70);
                const aG = isEarthAtmo ? 0.96 : (isMarsAtmo ? 0.50 : 0.56);
                const aB = isEarthAtmo ? 0.99 : (isMarsAtmo ? 0.34 : 0.36);
                this.pR[i] += (aR - this.pR[i]) * iBlend;
                this.pG[i] += (aG - this.pG[i]) * iBlend;
                this.pB[i] += (aB - this.pB[i]) * iBlend;
                this.pSize[i] += dtImp * 0.044;
              }
              vx *= dragH; vy *= dragH; vz *= dragH;
            } else {
              vy += (buoyH * 0.65) * dtImp;
              const drag = Math.max(0, 1 - dtImp * 0.9);
              vx *= drag; vy *= drag; vz *= drag;
              if (hasAtmoP) this.pSize[i] += dtImp * 0.032;
            }
          } else {
            vy -= 0.55 * dtImp;
          }
          x += vx * dtImp; y += vy * dtImp; z += vz * dtImp;
          const surfY = 0.24 - 0.055 * x * x;
          if (kind === 1.0 && hasPyroAtmoP && this.pBuoy[i] < 0) {
            const minYH = surfY + Math.min(0.05, this.pSize[i] * 0.28);
            if (y < minYH) { y = minYH; if (vy < 0) vy = 0; }
          } else if (y < surfY && kind < 1.5) {
            y = surfY + 0.005; vy *= -0.25; vx *= 0.5; this.pLife[i] -= dtImp * 2.5;
          }
          if (this.pTemp[i] > 350) this.pTemp[i] -= (this.pTemp[i] - 320) * dtImp * 0.26;
          this.pX[i] = x; this.pY[i] = y; this.pZ[i] = z;
          this.vX[i] = vx; this.vY[i] = vy; this.vZ[i] = vz;
          continue;
        }

        if (kind === 1.0) {
          if (this.disintegrated) {
            // Post-disintegration vacuum physics: ZERO fake air drag, ZERO buoyancy, soft core pull -> smooth outward nebula!
            const gVac = 0.022 / (r * r * r + 0.45);
            vx -= x * gVac * dtImp; vy -= y * gVac * dtImp; vz -= z * gVac * dtImp;
            this.pSize[i] += dtImp * 0.022;
          } else if (hasPyroAtmoP && this.pBuoy[i] < 0) {
            // LAYER 1: Ground-Hugging Pyroclastic Base Surge (slides outward along local terrain height without bloating into 100 km fog!)
            const invR = 1.0 / r;
            const ux = x * invR, uy = y * invR, uz = z * invR;
            let baseSurfR = 1.0;
            for (let k = impLenP - 1; k >= impStartP; k--) {
              const im = this.impacts[k];
              if (ux * im.nx + uy * im.ny + uz * im.nz > 0.92 && im.rSurf) { baseSurfR = im.rSurf; break; }
            }
            let vRad = vx * ux + vy * uy + vz * uz;
            let vtx = vx - ux * vRad, vty = vy - uy * vRad, vtz = vz - uz * vRad;
            const hRelB = r - baseSurfR;
            const targetH = Math.min(0.018, this.pSize[i] * 0.28);
            // Gently settle toward ground skirt without burrowing below terrain!
            vRad -= (hRelB - targetH) * 1.45 * dtImp;
            vRad *= dragBRad;
            vx = ux * vRad + vtx * dragB;
            vy = uy * vRad + vty * dragB;
            vz = uz * vRad + vtz * dragB;
            this.pSize[i] += dtImp * Math.min(0.008, this.pSize[i] * 0.14);
          } else if (hasPyroAtmoP && this.pBuoy[i] > 0) {
            // 3-Stage Convective Pyrocumulonimbus (PyroCb) Physics: Entrainment Stem -> LCL Cauliflower Crown -> Glaciated Ice Anvil!
            const invR = 1.0 / r;
            const ux = x * invR, uy = y * invR, uz = z * invR;
            const buoy = this.pBuoy[i];
            const isEarthAtmo = (bBodyP.id === 3);
            const isMarsAtmo  = (bBodyP.id === 5);

            // Match to nearest recent impact stem (0 allocations; checks at most 6 recent impacts)
            let stemIm = null, bestDot = 0.90;
            for (let k = impLenP - 1; k >= impStartP; k--) {
              const im = this.impacts[k];
              const d = ux * im.nx + uy * im.ny + uz * im.nz;
              if (d > bestDot) { bestDot = d; stemIm = im; }
            }
            const stemSurfR = (stemIm && stemIm.rSurf) ? stemIm.rSurf : 1.0;
            const hRel = Math.max(0, r - stemSurfR);
            const cR = stemIm ? stemIm.craterRad : 0.018;
            const hLvl = stemIm ? stemIm.heatLvl : 0.8;
            const maxStratH = Math.max(0.0025, ((bBodyP.scaleH_km || 7.6) * 3.8) / this.getBodyRadiusKm());
            const lclH   = Math.max(0.00022, Math.min(maxStratH * 0.45, cR * 1.45));
            const tropoH = Math.max(0.0009, Math.min(maxStratH, cR * 5.2 + Math.max(0, hLvl - 1.2) * 0.004));

            let vRad = vx * ux + vy * uy + vz * uz;
            let vtx = vx - ux * vRad, vty = vy - uy * vRad, vtz = vz - uz * vRad;

            // Horizontal offset vector from impact stem axis
            let dxS = 0, dyS = 0, dzS = 0, dHor = 0;
            if (stemIm) {
              dxS = x - stemIm.nx * r;
              dyS = y - stemIm.ny * r;
              dzS = z - stemIm.nz * r;
              const offDot = dxS * ux + dyS * uy + dzS * uz;
              dxS -= ux * offDot; dyS -= uy * offDot; dzS -= uz * offDot;
              dHor = Math.hypot(dxS, dyS, dzS);
            }

            if (hRel < lclH) {
              // STAGE 1: Turbulent Base Inflow & Entrainment Stem (sucks air inward + vortex curl + hot dark soot rise!)
              vRad += buoy * 1.42 * dtImp;
              if (dHor > Math.max(0.0005, cR * 0.22)) {
                const invH = 1.0 / dHor;
                const ox = dxS * invH, oy = dyS * invH, oz = dzS * invH;
                const pull = Math.min(0.24, buoy * 1.65) * dtImp;
                vtx -= ox * pull; vty -= oy * pull; vtz -= oz * pull;
                // Subtle vortex swirl around rising stem axis: cross(u, o)
                const sw = pull * 0.42;
                vtx += (uy * oz - uz * oy) * sw;
                vty += (uz * ox - ux * oz) * sw;
                vtz += (ux * oy - uy * ox) * sw;
              }
              this.pSize[i] += dtImp * Math.min(0.010, this.pSize[i] * 0.15 + buoy * 0.04);
            } else if (hRel < tropoH) {
              // STAGE 2: Lifting Condensation Level (LCL) — Wet white cumulus ONLY on Earth; Mars stays dusty salmon-ochre!
              const innerCore = !stemIm || dHor < Math.max(0.004, cR * 0.85);
              vRad += buoy * (innerCore ? 1.52 : 0.88) * dtImp;
              const condRate = Math.min(1, dtImp * 0.72);
              if (isEarthAtmo) {
                this.pR[i] += (cTintP[0] * 0.92 - this.pR[i]) * condRate;
                this.pG[i] += (cTintP[1] * 0.93 - this.pG[i]) * condRate;
                this.pB[i] += (cTintP[2] * 0.95 - this.pB[i]) * condRate;
              } else if (isMarsAtmo) {
                this.pR[i] += (0.78 - this.pR[i]) * condRate;
                this.pG[i] += (0.44 - this.pG[i]) * condRate;
                this.pB[i] += (0.28 - this.pB[i]) * condRate;
              } else {
                this.pR[i] += (0.68 - this.pR[i]) * condRate;
                this.pG[i] += (0.54 - this.pG[i]) * condRate;
                this.pB[i] += (0.32 - this.pB[i]) * condRate;
              }
              this.pSize[i] += dtImp * Math.min(0.014, this.pSize[i] * 0.18 + buoy * 0.07);
            } else {
              // STAGE 3: Tropopause Inversion Cap & Anvil Outflow (+ overshooting top & eastward zonal jet-stream shear!)
              const overshoot = (hLvl > 1.3 && this.pTemp[i] > 650 && hRel < tropoH * 1.24);
              if (overshoot) {
                vRad += buoy * 0.42 * dtImp;
              } else {
                vRad *= dragCap;
                if (hRel > tropoH * 1.04) vRad -= (hRel - tropoH) * 1.75 * dtImp;
              }
              // Convert vertical momentum into dramatic flat-topped radial anvil outflow
              const outBoost = (Math.abs(vRad) * 0.72 + buoy * 1.18) * dtImp;
              if (dHor > 1e-5) {
                const invH = 1.0 / dHor;
                vtx += dxS * invH * outBoost;
                vty += dyS * invH * outBoost;
                vtz += dzS * invH * outBoost;
              } else {
                const az = this.pSeed[i] * 2.39996;
                const refX = Math.abs(uy) < 0.9 ? -uz : 1.0, refZ = Math.abs(uy) < 0.9 ? ux : 0.0;
                const rl = Math.hypot(refX, refZ) || 1;
                const e1x = refX / rl, e1z = refZ / rl;
                const e2x = uy * e1z, e2y = uz * e1x - ux * e1z, e2z = -uy * e1x;
                const ca = Math.cos(az), sa = Math.sin(az);
                vtx += (e1x * ca + e2x * sa) * outBoost;
                vty += (e2y * sa) * outBoost;
                vtz += (e1z * ca + e2z * sa) * outBoost;
              }
              // Planetary zonal jet-stream wind shear scaled realistically to plume scale (gentle drift on km craters, planetary shear on mega-impacts!)
              const eqL = Math.hypot(x, z);
              if (eqL > 0.02) {
                const wind = Math.min(0.018, tropoH * 0.14) * dtImp;
                vtx += (-z / eqL) * wind;
                vtz += ( x / eqL) * wind;
              }
              // Glaciated icy silver-white anvil ONLY on wet Earth; Mars spreads thin salmon-ochre dust haze!
              const iceRate = Math.min(1, dtImp * 0.55);
              if (isEarthAtmo) {
                this.pR[i] += (0.94 - this.pR[i]) * iceRate;
                this.pG[i] += (0.96 - this.pG[i]) * iceRate;
                this.pB[i] += (0.99 - this.pB[i]) * iceRate;
              } else if (isMarsAtmo) {
                this.pR[i] += (0.82 - this.pR[i]) * iceRate;
                this.pG[i] += (0.50 - this.pG[i]) * iceRate;
                this.pB[i] += (0.34 - this.pB[i]) * iceRate;
              } else {
                this.pR[i] += (0.72 - this.pR[i]) * iceRate;
                this.pG[i] += (0.58 - this.pG[i]) * iceRate;
                this.pB[i] += (0.36 - this.pB[i]) * iceRate;
              }
              this.pSize[i] += dtImp * Math.min(0.016, this.pSize[i] * 0.20 + buoy * 0.08);
            }

            vx = (ux * vRad + vtx) * dragP;
            vy = (uy * vRad + vty) * dragP;
            vz = (uz * vRad + vtz) * dragP;
          } else if (!hasAtmoP) {
            // Airless vacuum worlds (Moon, Mercury): ZERO air buoyancy/drag/expansion — pure crisp ballistic ejecta curtain!
            const gVacD = gBodyP / (r * r * r);
            vx -= x * gVacD * dtImp; vy -= y * gVacD * dtImp; vz -= z * gVacD * dtImp;
          } else {
            // Gas Giants, Ice Giants & Solar convective fluid plumes
            const b = this.pBuoy[i] / r;
            vx += x * b * dtImp; vy += y * b * dtImp; vz += z * b * dtImp;
            const gPlume = (gBodyP * 0.22) / (r * r * r + 0.05);
            vx -= x * gPlume * dtImp; vy -= y * gPlume * dtImp; vz -= z * gPlume * dtImp;
            const drag = Math.max(0, 1 - dtImp * 0.88);
            vx *= drag; vy *= drag; vz *= drag;
            this.pSize[i] += dtImp * 0.028;
          }
        } else {
          const inOpenCutP = (this.mode === 'hemi' && z >= -0.02) || (this.mode === 'cutaway' && x >= -0.02 && z >= -0.02);
          const gEff = this.disintegrated ? gBodyP * 0.08 : gBodyP;
          const g = gEff / (r * r * r + (this.disintegrated ? 0.3 : (inOpenCutP && r < 0.96 ? 0.55 : 0.0)));
          vx -= x * g * dtImp; vy -= y * g * dtImp; vz -= z * g * dtImp;
          if (!this.disintegrated && hasAtmoP && r < 1.10) {
            const drag = Math.max(0, 1 - dtImp * 0.30);
            vx *= drag; vy *= drag; vz *= drag;
          }
          // Classify rock shards (kind 0) by true orbital mechanics: specific energy & periapsis!
          if (kind === 0.0 && !this.disintegrated && r > 1.06) {
            const v2 = vx * vx + vy * vy + vz * vz;
            const eps = 0.5 * v2 - gBodyP / r;
            if (eps >= 0) {
              this.pOrbitTag[i] = 2; // Escaping!
              escCnt++;
            } else {
              const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx;
              const h2 = hx * hx + hy * hy + hz * hz;
              const aSemi = -gBodyP / (2 * eps);
              const ecc2 = Math.max(0, 1 + (2 * eps * h2) / (gBodyP * gBodyP));
              const rPeri = aSemi * (1 - Math.sqrt(ecc2));
              if (rPeri >= 1.02) {
                this.pOrbitTag[i] = 1; // Persistent bound orbital debris ring!
                orbCnt++;
                if (this.pMaxLife[i] < 40) { this.pLife[i] = Math.max(this.pLife[i], 38); this.pMaxLife[i] = 45; }
              } else {
                this.pOrbitTag[i] = 0;
              }
            }
          } else if (kind === 0.0 && this.disintegrated) {
            escCnt++;
          }
        }

        x += vx * dtImp; y += vy * dtImp; z += vz * dtImp;
        const r2 = Math.hypot(x, y, z);

        const inOpenCut = (this.mode === 'hemi' && z >= -0.02) || (this.mode === 'cutaway' && x >= -0.02 && z >= -0.02);
        if (!this.disintegrated && !inOpenCut && kind === 1.0 && hasPyroAtmoP && this.pBuoy[i] < 0) {
          // Base Surge puffs hug actual terrain/mountain height rSurf (never sink under continental highlands!)
          let surfRClamp = 1.0;
          if (r2 > 1e-5) {
            const inv2 = 1.0 / r2;
            const uxC = x * inv2, uyC = y * inv2, uzC = z * inv2;
            for (let k = impLenP - 1; k >= impStartP; k--) {
              const im = this.impacts[k];
              if (uxC * im.nx + uyC * im.ny + uzC * im.nz > 0.92 && im.rSurf) { surfRClamp = im.rSurf; break; }
            }
          }
          const minBaseR = surfRClamp + Math.min(0.020, this.pSize[i] * 0.28);
          if (r2 < minBaseR && r2 > 1e-5) {
            const sc = minBaseR / r2;
            x *= sc; y *= sc; z *= sc;
            const ux2 = x / minBaseR, uy2 = y / minBaseR, uz2 = z / minBaseR;
            const vr2 = vx * ux2 + vy * uy2 + vz * uz2;
            if (vr2 < 0) { vx -= ux2 * vr2; vy -= uy2 * vr2; vz -= uz2 * vr2; }
          }
        } else if (!this.disintegrated && r2 < 1.015 && !inOpenCut && kind < 1.5) {
          // True terrain-radius burial (shards collide with mountains rather than falling through to r = 1.0!)
          const gndR = r2 < 0.992 ? 1.0 : this.getTerrainAndCraterAt(x / Math.max(1e-5, r2), y / Math.max(1e-5, r2), z / Math.max(1e-5, r2)).radius;
          if (r2 < gndR) {
            this.removeParticleSwap(i);
            continue;
          }
        }
        if (this.pTemp[i] > 350) this.pTemp[i] -= (this.pTemp[i] - 320) * dtImp * 0.24;

        this.pX[i] = x; this.pY[i] = y; this.pZ[i] = z;
        this.vX[i] = vx; this.vY[i] = vy; this.vZ[i] = vz;
      }

      this.orbitalCount = orbCnt;
      this.escapedCount = escCnt + this.planetChunks.length;
      if (this.pCount > 0) this.particlesDirty = true;
    }

    removeParticleSwap(i) {
      const last = this.pCount - 1;
      if (i !== last) {
        this.pX[i] = this.pX[last]; this.pY[i] = this.pY[last]; this.pZ[i] = this.pZ[last];
        this.vX[i] = this.vX[last]; this.vY[i] = this.vY[last]; this.vZ[i] = this.vZ[last];
        this.pR[i] = this.pR[last]; this.pG[i] = this.pG[last]; this.pB[i] = this.pB[last]; this.pA[i] = this.pA[last];
        this.pSize[i] = this.pSize[last]; this.pKind[i] = this.pKind[last];
        this.pLife[i] = this.pLife[last]; this.pMaxLife[i] = this.pMaxLife[last];
        this.pTemp[i] = this.pTemp[last]; this.pBuoy[i] = this.pBuoy[last];
        this.pSeed[i] = this.pSeed[last]; this.pOrbitTag[i] = this.pOrbitTag[last];
      }
      this.pCount--;
      this.particlesDirty = true;
    }

    buildRotMat3(rx, ry, rz) {
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
      const m = this.rotMat3;
      m[0] = cy * cz;                m[1] = cy * sz;                m[2] = -sy;
      m[3] = sx * sy * cz - cx * sz; m[4] = sx * sy * sz + cx * cz; m[5] = sx * cy;
      m[6] = cx * sy * cz + sx * sz; m[7] = cx * sy * sz - sx * cz; m[8] = cx * cy;
      return m;
    }

    // Orient 3D projectile mesh (Rod / Disc / Cube / Sphere / Fragment) along live velocity vector + attitude!
    buildProjectileRotMat3(pr) {
      const ori = pr.orientDef || IMPACTOR_ORIENTS.headon;
      if (ori.tumble) {
        return this.buildRotMat3(pr.age * 4.2, pr.age * 2.9, pr.age * 1.7);
      }
      // Orthonormal velocity frame: Z = velocity direction
      const vl = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
      let zx = pr.vx / vl, zy = pr.vy / vl, zz = pr.vz / vl;
      let ux = Math.abs(zy) < 0.9 ? 0 : 1, uy = Math.abs(zy) < 0.9 ? 1 : 0, uz = 0;
      let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      const xl = Math.hypot(xx, xy, xz) || 1;
      xx /= xl; xy /= xl; xz /= xl;
      let yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;

      // Apply attitude pitch (for Disc, local flat face is along Z so head-on = 90° edge-on and broadside = 0° flat!)
      let pitch = ori.pitchRad;
      if (pr.shape === 'disc') pitch = Math.PI * 0.5 - ori.pitchRad;
      const c = Math.cos(pitch), s = Math.sin(pitch);
      const nyx = yx * c + zx * s, nyy = yy * c + zy * s, nyz = yz * c + zz * s;
      const nzx = zx * c - yx * s, nzy = zy * c - yy * s, nzz = zz * c - yz * s;

      // Column-major 3x3 basis [X, Y', Z']
      const m = this.rotMat3;
      m[0] = xx;  m[1] = xy;  m[2] = xz;
      m[3] = nyx; m[4] = nyy; m[5] = nyz;
      m[6] = nzx; m[7] = nzy; m[8] = nzz;
      return m;
    }

    // ---- Raycast Terrain Point in Survey Mode (for Click-to-Strike & Crosshair Strike!) ----
    raycastSurveyPoint(clientX, clientY) {
      const [ex, ey, ez] = this.camPos;
      const shipR = Math.hypot(ex, ey, ez) || 1;
      const nadX = ex / shipR, nadY = ey / shipR, nadZ = ez / shipR;
      const shipSurf = this.getTerrainAndCraterAt(nadX, nadY, nadZ);
      const agl = Math.max(this.getMinSurveyAgl(), shipR - shipSurf.radius);

      let dx = this.shipFwd[0], dy = this.shipFwd[1], dz = this.shipFwd[2];
      if (clientX !== null && clientY !== null) {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width > 1 && rect.height > 1) {
          const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
          const aspect = rect.width / rect.height;
          const tanHalf = Math.tan(((this.shipFov || 54) * Math.PI) / 360);
          const m = this.viewMat;
          const rx = -m[2] + m[0] * (ndcX * aspect * tanHalf) + m[1] * (ndcY * tanHalf);
          const ry = -m[6] + m[4] * (ndcX * aspect * tanHalf) + m[5] * (ndcY * tanHalf);
          const rz = -m[10] + m[8] * (ndcX * aspect * tanHalf) + m[9] * (ndcY * tanHalf);
          const rl = Math.hypot(rx, ry, rz) || 1;
          dx = rx / rl; dy = ry / rl; dz = rz / rl;
        }
      }

      // Ray-sphere intersection refined against local terrain radius
      const b = ex * dx + ey * dy + ez * dz;
      const rEst = shipSurf.radius;
      const c = ex * ex + ey * ey + ez * ez - rEst * rEst;
      const disc = b * b - c;
      if (disc >= 0) {
        let t = -b - Math.sqrt(disc);
        if (t > 0 && t < 3.0) {
          let hx = ex + dx * t, hy = ey + dy * t, hz = ez + dz * t;
          let hl = Math.hypot(hx, hy, hz) || 1;
          hx /= hl; hy /= hl; hz /= hl;
          // 2-step surface elevation refinement
          for (let it = 0; it < 2; it++) {
            const sR = this.getTerrainAndCraterAt(hx, hy, hz).radius;
            const d2 = b * b - (ex * ex + ey * ey + ez * ez - sR * sR);
            if (d2 >= 0) {
              const t2 = -b - Math.sqrt(d2);
              if (t2 > 0) {
                hx = ex + dx * t2; hy = ey + dy * t2; hz = ez + dz * t2;
                hl = Math.hypot(hx, hy, hz) || 1;
                hx /= hl; hy /= hl; hz /= hl;
              }
            }
          }
          const finalSurf = this.getTerrainAndCraterAt(hx, hy, hz);
          return { x: hx, y: hy, z: hz, r: finalSurf.radius };
        }
      }

      // Fallback (if aiming above the horizon): strike on ground ahead of craft along forward tangent!
      const fDot = dx * nadX + dy * nadY + dz * nadZ;
      let fx = dx - nadX * fDot, fy = dy - nadY * fDot, fz = dz - nadZ * fDot;
      const fl = Math.hypot(fx, fy, fz);
      if (fl > 0.001) { fx /= fl; fy /= fl; fz /= fl; }
      else { fx = -nadZ; fy = 0; fz = nadX; const l2 = Math.hypot(fx, fy, fz) || 1; fx /= l2; fz /= l2; }
      const aheadAng = Math.min(0.28, Math.max(0.003, Math.sqrt(2 * agl) * 0.65));
      const tx = nadX + fx * aheadAng, ty = nadY + fy * aheadAng, tz = nadZ + fz * aheadAng;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const ux = tx / tl, uy = ty / tl, uz = tz / tl;
      return { x: ux, y: uy, z: uz, r: this.getTerrainAndCraterAt(ux, uy, uz).radius };
    }

    // ---- Pixel-Perfect 3D Raycast (Exact viewMat camera basis -> 1:1 cursor alignment in all modes!) ----
    raycastEarth(clientX, clientY) {
      if (this.disintegrated) return null;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return null;

      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
      const aspect = rect.width / rect.height;
      const tanHalfFov = Math.tan((42 * Math.PI) / 360);

      // Extract exact orthonormal camera basis directly from this.viewMat (matches WebGL2 projection 100%!)
      const m = this.viewMat;
      const xx = m[0],  xy = m[4],  xz = m[8];   // camera right
      const yx = m[1],  yy = m[5],  yz = m[9];   // camera up
      const fx = -m[2], fy = -m[6], fz = -m[10]; // camera forward
      const [ex, ey, ez] = this.camPos;

      const rx = fx + xx * (ndcX * aspect * tanHalfFov) + yx * (ndcY * tanHalfFov);
      const ry = fy + xy * (ndcX * aspect * tanHalfFov) + yy * (ndcY * tanHalfFov);
      const rz = fz + xz * (ndcX * aspect * tanHalfFov) + yz * (ndcY * tanHalfFov);
      const rl = Math.hypot(rx, ry, rz) || 1;
      const dx = rx / rl, dy = ry / rl, dz = rz / rl;

      // Raycast 3D Horizon Slab (exact curved top arch y = 0.24 - 0.055*x^2 OR front cutaway wall z = 0.62)
      if (this.mode === 'horizon') {
        let bestT = 1e9, bestHit = null;
        if (Math.abs(dy) > 1e-4) {
          let t = (0.20 - ey) / dy;
          if (t > 0) {
            for (let it = 0; it < 4; it++) {
              const hx = ex + dx * t;
              const archY = 0.24 - 0.055 * hx * hx;
              const fVal = (ey + dy * t) - archY;
              const dfDt = dy + 0.11 * hx * dx;
              if (Math.abs(dfDt) < 1e-5) break;
              t -= fVal / dfDt;
            }
            if (t > 0 && t < bestT) {
              const hx = ex + dx * t, hz = ez + dz * t;
              if (Math.abs(hx) <= 1.92 && Math.abs(hz) <= 0.58) {
                bestT = t;
                bestHit = { x: hx, y: 0.24 - 0.055 * hx * hx, z: hz, r: 1.0, onCut: false };
              }
            }
          }
        }
        if (Math.abs(dz) > 1e-4) {
          const tz = (0.62 - ez) / dz;
          if (tz > 0 && tz < bestT) {
            const hx = ex + dx * tz, hy = ey + dy * tz;
            const yTop = 0.24 - 0.055 * hx * hx;
            if (Math.abs(hx) <= 1.95 && hy <= yTop && hy >= -0.94) {
              const rEq = Math.max(0.05, Math.min(1.0, 1.0 - (yTop - hy) / 1.18));
              bestT = tz;
              bestHit = { x: hx, y: hy, z: 0.62, r: rEq, onCut: true };
            }
          }
        }
        return bestHit;
      }

      const b = ex * dx + ey * dy + ez * dz;
      const c = ex * ex + ey * ey + ez * ez - 1.0;
      const disc = b * b - c;
      if (disc < 0) return null;
      const t = -b - Math.sqrt(disc);
      if (t < 0) return null;

      let hx = ex + dx * t, hy = ey + dy * t, hz = ez + dz * t;
      let phi = Math.atan2(hz, hx);
      if (phi < 0) phi += Math.PI * 2;

      const inCut = (this.mode === 'cutaway' && phi >= 0 && phi <= Math.PI * 0.5) ||
                    (this.mode === 'hemi' && phi >= 0 && phi <= Math.PI);
      if (!inCut) {
        // Refine ray intersection against actual terrain elevation/crater radius for dead-center cursor alignment!
        const surf = this.getTerrainAndCraterAt(hx, hy, hz);
        const rSurf = surf.radius;
        const c2 = ex * ex + ey * ey + ez * ez - rSurf * rSurf;
        const disc2 = b * b - c2;
        if (disc2 >= 0) {
          const t2 = -b - Math.sqrt(disc2);
          if (t2 > 0) {
            hx = ex + dx * t2; hy = ey + dy * t2; hz = ez + dz * t2;
            const len = Math.hypot(hx, hy, hz) || 1;
            return { x: hx / len, y: hy / len, z: hz / len, r: rSurf, onCut: false };
          }
        }
        return { x: hx, y: hy, z: hz, r: 1.0, onCut: false };
      }

      let bestT = 1e9, bestHit = null;
      if (this.mode === 'cutaway') {
        const coreR = (this.body && this.body.coreR) || 0.242;
        const dCore = b * b - (ex * ex + ey * ey + ez * ez - coreR * coreR);
        if (dCore >= 0) {
          const tc = -b - Math.sqrt(dCore);
          if (tc > 0 && tc < bestT) {
            bestT = tc;
            const cx = ex + dx * tc, cy = ey + dy * tc, cz = ez + dz * tc;
            const cl = Math.hypot(cx, cy, cz) || 1;
            bestHit = { x: cx, y: cy, z: cz, r: coreR * 0.96, onCut: true, cutN: [cx / cl, cy / cl, cz / cl] };
          }
        }
      }
      if (Math.abs(dz) > 1e-4) {
        const tp = -ez / dz;
        if (tp > 0 && tp < bestT) {
          const px = ex + dx * tp, py = ey + dy * tp, pr = Math.hypot(px, py);
          if (pr <= 1.0 && (this.mode !== 'cutaway' || px >= 0)) {
            bestT = tp; bestHit = { x: px, y: py, z: 0, r: pr, onCut: true, cutN: [0, 0, 1] };
          }
        }
      }
      if (this.mode === 'cutaway' && Math.abs(dx) > 1e-4) {
        const tp = -ex / dx;
        if (tp > 0 && tp < bestT) {
          const py = ey + dy * tp, pz = ez + dz * tp, pr = Math.hypot(py, pz);
          if (pr <= 1.0 && pz >= 0) {
            bestT = tp; bestHit = { x: 0, y: py, z: pz, r: pr, onCut: true, cutN: [1, 0, 0] };
          }
        }
      }
      return bestHit;
    }

    // ---- Multi-Body Geophysical & Astrophysical Hover Probe (All 10 Solar System Worlds!) ----
    probeAt(clientX, clientY) {
      const hit = this.raycastEarth(clientX, clientY);
      if (!hit) return null;
      const b = this.body || SOLAR_BODIES.earth;
      const bId = b.id;
      const rKm = this.getBodyRadiusKm();
      const coreR = b.coreR || 0.242;
      const outerCoreR = b.outerCoreR || 0.48;

      if (hit.onCut) {
        const r = Math.max(0.0, Math.min(1.0, hit.r));
        const depthKm = Math.round((1.0 - r) * rKm);
        const depthStr = `Depth ${depthKm.toLocaleString()} km`;
        const interpT = Math.round(b.coreTempK + (b.baseTempK - b.coreTempK) * Math.min(1, Math.max(0, r)));

        if (bId === 0) {
          // SUN
          if (r < coreR)      return { layer: 'Solar Fusion Core (H→He)', temp: 15000000, state: 'Thermonuclear Plasma', extraLabel: 'Zone', extraVal: `r ${(r * 100).toFixed(0)}% R☉`, hit };
          if (r < outerCoreR) return { layer: 'Radiative Zone', temp: Math.round(7000000 - (r - coreR) / Math.max(0.05, outerCoreR - coreR) * 5000000), state: 'Photon Diffusion', extraLabel: 'Seismic', extraVal: 'Helioseismic p-mode', hit };
          if (r < 0.94)       return { layer: 'Convective Zone', temp: Math.round(2000000 * Math.pow(1 - (r - outerCoreR) / (0.94 - outerCoreR), 1.6) + 6000), state: 'Boiling Plasma', extraLabel: 'Depth', extraVal: depthStr, hit };
          return { layer: 'Solar Photosphere', temp: 5778, state: 'Granulated Plasma', extraLabel: 'Gravity', extraVal: '274 m/s²', hit };
        }
        if (bId === 6 || bId === 7) {
          // JUPITER & SATURN
          if (r < coreR)      return { layer: bId === 6 ? 'Fuzzy Rock-Ice Core' : 'Dense Rock-Ice Core', temp: b.coreTempK, state: 'Super-Dense Core', extraLabel: 'Interior', extraVal: 'Fluid · vS 0.0', hit };
          if (r < outerCoreR) return { layer: 'Metallic Hydrogen', temp: Math.round(b.coreTempK * (0.75 - 0.45 * ((r - coreR) / Math.max(0.05, outerCoreR - coreR)))), state: 'Liquid Metal Dynamo', extraLabel: 'Depth', extraVal: depthStr, hit };
          if (r < 0.92)       return { layer: 'Molecular H₂ / He Envelope', temp: Math.max(b.baseTempK, Math.round(interpT * 0.45)), state: 'Supercritical Fluid', extraLabel: 'Depth', extraVal: depthStr, hit };
          return { layer: bId === 6 ? 'Ammonia Cloud Bands' : 'Saturnian Cloud Deck', temp: b.baseTempK, state: 'Zonal Jet Streams', extraLabel: 'Gravity', extraVal: `${b.gravity} m/s²`, hit };
        }
        if (bId === 8 || bId === 9) {
          // URANUS & NEPTUNE
          if (r < coreR)      return { layer: 'Silicate-Iron Core', temp: b.coreTempK, state: 'Dense Rocky Core', extraLabel: 'Interior', extraVal: 'High-P Silicate', hit };
          if (r < outerCoreR) return { layer: bId === 8 ? 'Ionic Ice Mantle' : 'Superionic Ice Mantle', temp: Math.round(b.coreTempK * 0.55 * (1 - (r - coreR) / Math.max(0.05, outerCoreR - coreR)) + 900), state: 'H₂O · NH₃ · CH₄ Ice', extraLabel: 'Depth', extraVal: depthStr, hit };
          return { layer: bId === 8 ? 'Methane Haze Envelope' : 'Neptunian Storm Layer', temp: b.baseTempK, state: 'Cryogenic Gas', extraLabel: 'Depth', extraVal: depthStr, hit };
        }
        if (bId === 1) {
          // MERCURY
          if (r < coreR)      return { layer: 'Solid Iron Inner Core', temp: 2000, state: 'Solid Fe · 40% R', extraLabel: 'Seismic', extraVal: 'vP 10.4 / vS 3.4', hit };
          if (r < outerCoreR) return { layer: 'Liquid Fe Outer Core', temp: 1650, state: 'Molten Fe · 80% R', extraLabel: 'Seismic', extraVal: 'vP 8.2 / vS 0.0', hit };
          if (r < 0.94)       return { layer: 'Thin Silicate Mantle', temp: 1120, state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 7.8 / vS 4.4', hit };
          return { layer: 'Mercurian Regolith Crust', temp: 440, state: 'Cratered Silicate', extraLabel: 'Gravity', extraVal: '3.70 m/s²', hit };
        }
        if (bId === 2) {
          // VENUS
          if (r < coreR)      return { layer: 'Metallic Fe-Ni Core', temp: 5100, state: 'Hot Metallic Core', extraLabel: 'Seismic', extraVal: 'vP 10.8 / vS 3.4', hit };
          if (r < outerCoreR) return { layer: 'Liquid Fe-Ni Outer Core', temp: 4100, state: 'Molten Metal', extraLabel: 'Seismic', extraVal: 'vP 9.1 / vS 0.0', hit };
          if (r < 0.89)       return { layer: 'Convecting Silicate Mantle', temp: Math.round(2900 - (r - outerCoreR) * 3200), state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 11.4 / vS 6.1', hit };
          return { layer: 'Volcanic Basalt Crust', temp: 737, state: '92 bar Greenhouse', extraLabel: 'Gravity', extraVal: '8.87 m/s²', hit };
        }
        if (bId === 4) {
          // MOON
          if (r < coreR)      return { layer: 'Solid Lunar Iron Core', temp: 1600, state: 'Small Fe Core', extraLabel: 'Seismic', extraVal: 'vP 7.8 / vS 3.2', hit };
          if (r < outerCoreR) return { layer: 'Partial-Melt Outer Core', temp: 1420, state: 'Fluid Fe-S Layer', extraLabel: 'Seismic', extraVal: 'vP 6.4 / vS 0.0', hit };
          if (r < 0.89)       return { layer: 'Olivine Silicate Mantle', temp: Math.round(1180 - (r - outerCoreR) * 1100), state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 7.7 / vS 4.5', hit };
          return { layer: 'Anorthosite Crust', temp: 220, state: 'Rigid Regolith', extraLabel: 'Gravity', extraVal: '1.62 m/s²', hit };
        }
        if (bId === 5) {
          // MARS
          if (r < outerCoreR) return { layer: 'Liquid Fe-S Core', temp: 2200, state: 'Molten Fe-S Alloy', extraLabel: 'Seismic', extraVal: 'vP 5.9 / vS 0.0', hit };
          if (r < 0.89)       return { layer: 'Martian Silicate Mantle', temp: Math.round(1650 - (r - outerCoreR) * 2400), state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 8.1 / vS 4.5', hit };
          return { layer: 'Iron-Oxide Basalt Crust', temp: 210, state: 'Solid Basalt', extraLabel: 'Gravity', extraVal: '3.72 m/s²', hit };
        }
        if (bId >= 10) {
          if (r < coreR)      return { layer: `${b.name} Core`, temp: b.coreTempK || 600, state: b.isIcy ? 'Silicate Core' : 'Dense Core', extraLabel: 'Depth', extraVal: depthStr, hit };
          if (r < outerCoreR) return { layer: b.isIcy ? 'Subsurface Ice / Ocean' : 'Silicate Mantle', temp: Math.max(b.baseTempK || 80, Math.round(interpT * 0.65)), state: b.isIcy ? 'H₂O Ice / Brine' : 'Rigid Rock', extraLabel: 'Depth', extraVal: depthStr, hit };
          return { layer: b.isIcy ? `${b.name} Ice Shell` : `${b.name} Regolith`, temp: b.baseTempK || 120, state: b.isIcy ? 'Cryogenic Ice' : 'Cratered Rock', extraLabel: 'Gravity', extraVal: `${b.gravity} m/s²`, hit };
        }
        // EARTH (PREM)
        if (r < coreR + 0.005) return { layer: 'Inner Core (Solid Fe-Ni)', temp: 5720, state: 'Solid Iron', extraLabel: 'Seismic', extraVal: 'vP 11.2 / vS 3.6', hit };
        if (r < outerCoreR)    return { layer: 'Outer Core (Liquid Fe-Ni)', temp: 4420, state: 'Liquid Metal', extraLabel: 'Seismic', extraVal: 'vP 9.5 / vS 0.0', hit };
        if (r < 0.74)          return { layer: 'Lower Mantle (Silicate)', temp: 2840, state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 12.6 / vS 6.8', hit };
        if (r < 0.89)          return { layer: 'Upper Mantle (Asthenosphere)', temp: 1510, state: depthStr, extraLabel: 'Seismic', extraVal: 'vP 8.5 / vS 4.6', hit };
        if (r < 0.965)         return { layer: 'Crust (Lithosphere)', temp: 460, state: 'Solid Rock', extraLabel: 'Seismic', extraVal: 'vP 6.2 / vS 3.6', hit };
      }

      // Outer Planetary / Solar Surface Probe (All 10 Bodies!)
      let extraT = 0;
      let hitIsExit = false;
      let inExitBowl = false;
      let inImpactBowl = false;
      for (const im of this.impacts) {
        if (im.stretch < 0) continue;
        const ang = Math.acos(Math.max(-1, Math.min(1, hit.x * im.nx + hit.y * im.ny + hit.z * im.nz)));
        if (ang < im.craterRad * 1.4) {
          const coolRate = Math.max(0.008, Math.min(0.35, 0.18 / Math.sqrt(Math.max(0.0005, im.craterRad) * 30.0)));
          const tHere = (1 - ang / (im.craterRad * 1.4)) * im.heatLvl * 3200 * Math.exp(-im.age * coolRate);
          if (tHere > extraT) {
            extraT = tHere;
            hitIsExit = !!im.isExit;
          }
          if (ang < im.craterRad * 1.08 && im.craterDepth > 1e-6) {
            if (im.isExit) inExitBowl = true;
            else inImpactBowl = true;
          }
        }
      }

      if (bId !== 3) {
        const temp = Math.round((b.baseTempK || 288) + extraT);
        let layer, state;
        if (bId === 0) {
          layer = extraT > 400 ? 'Active Solar Flare Region' : 'Solar Photosphere';
          state = extraT > 400 ? 'CME Plasma Eruption' : 'Convective Plasma';
        } else if (bId === 6 || bId === 7) {
          layer = extraT > 250 ? 'Impact Plume Scar' : (bId === 6 ? 'Jovian Ammonia Bands' : 'Saturnian Cloud Bands');
          state = extraT > 250 ? 'Shock-Heated Plume' : 'Supercritical H₂/He';
        } else if (bId === 8 || bId === 9) {
          layer = extraT > 200 ? 'Cryo-Impact Vortex' : (bId === 8 ? 'Uranian Methane Haze' : 'Neptunian Storm Bands');
          state = extraT > 200 ? 'Heated Cryo-Vortex' : 'Methane Ice Clouds';
        } else {
          const landH = continentHeightCPU(hit.x, hit.y, hit.z);
          if (extraT > 900) { layer = hitIsExit || inExitBowl ? 'Antipodal Exit Crater Melt' : 'Impact Crater Melt'; state = 'Molten Silicate'; }
          else if (inExitBowl) { layer = 'Antipodal Exit Crater'; state = 'Core Breach / Ejecta'; }
          else if (inImpactBowl) { layer = 'Impact Crater'; state = 'Fractured Basin'; }
          else if (bId === 4) { layer = landH > 0.54 ? 'Lunar Highlands' : 'Lunar Basalt Mare'; state = 'Vacuum Regolith'; }
          else if (bId === 1) { layer = landH > 0.52 ? 'Mercurian Highlands' : 'Cratered Plains'; state = 'Vacuum Regolith'; }
          else if (bId === 2) { layer = landH > 0.54 ? 'Volcanic Highlands' : 'Cytherean Basalt Plains'; state = '737 K · 92 bar CO₂'; }
          else { layer = Math.abs(hit.y) > 0.86 ? 'Martian Polar Ice Cap' : 'Martian Iron-Oxide Crust'; state = Math.abs(hit.y) > 0.86 ? 'CO₂ / Water Ice' : '0.006 bar Dusty'; }
        }
        return { layer, temp, state, extraLabel: 'Click', extraVal: `Target ${this.cfg.angle}°`, hit };
      }

      const landH = continentHeightCPU(hit.x, hit.y, hit.z);
      const seaLevel = 0.505 - (1.0 - this.oceanLiquid / 100) * 0.24;
      const isOcean = landH <= seaLevel;
      const temp = Math.round((isOcean ? 286 : 294) + extraT);
      const state = extraT > 1200 ? 'Molten Lava' : extraT > 350 ? 'Scorched' : (inExitBowl ? 'Core Breach / Ejecta' : (isOcean ? 'Liquid Water' : 'Solid Crust'));
      const layer = extraT > 900
        ? (hitIsExit || inExitBowl ? 'Antipodal Exit Crater Melt' : 'Impact Crater Melt')
        : (inExitBowl ? 'Antipodal Exit Crater' : (inImpactBowl ? 'Impact Crater' : (isOcean ? 'Ocean (Hydrosphere)' : 'Continental Crust')));
      return {
        layer,
        temp, state,
        extraLabel: 'Click', extraVal: `Target ${this.cfg.angle}°`,
        hit
      };
    }

    // ---- WebGL2 Render Frame ----
    render() {
      if (this.contextLost) return;
      const gl = this.gl;
      const w = this.canvas.width, h = this.canvas.height;
      if (w < 1 || h < 1) return;

      gl.viewport(0, 0, w, h);

      // Compute camera matrices (6-DOF Survey Ship OR Orbit Camera!)
      const b = this.body || SOLAR_BODIES.earth;
      const bId = b.id;
      const rBodyKm = this.getBodyRadiusKm();
      const bodyAtmoDay = b.atmoDay || DEFAULT_ATMO_DAY;
      const bodyAtmoNight = b.atmoNight || DEFAULT_ATMO_NIGHT;
      const bodyCloudTint = b.cloudTint || DEFAULT_CLOUD_TINT;
      const isSurvey = this.mode === 'survey';
      const isHorizon = this.mode === 'horizon';
      let shipAlt = 2.0;
      let shipAgl = 2.0;
      let shipSurf = null;
      let shipR = 3.0;
      let logC = 0.0, logF = 0.0;
      let camFwdV = this.shipFwd, camRightV = this.shipRight, camUpV = this.shipUp;
      let tanHalfFov = Math.tan((42 * Math.PI) / 360);
      let trueAltKm = 12000;
      let starVis = 1.0;

      if (isSurvey) {
        shipR = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
        const nad = this._nad;
        nad[0] = this.shipPos[0] / shipR; nad[1] = this.shipPos[1] / shipR; nad[2] = this.shipPos[2] / shipR;
        this._camNad32[0] = nad[0]; this._camNad32[1] = nad[1]; this._camNad32[2] = nad[2];
        shipSurf = this.getTerrainAndCraterAt(nad[0], nad[1], nad[2]);
        this._lastSurf = shipSurf;
        shipAlt = shipR - 1.0;
        shipAgl = Math.max(this.getMinSurveyAgl(), shipR - shipSurf.radius);
        this._lastAgl = shipAgl;
        this._lastNad[0] = nad[0]; this._lastNad[1] = nad[1]; this._lastNad[2] = nad[2];
        const trueTerrainKm = b.hasSolidSurface !== false ? Math.min(8.85 * (rBodyKm / R_EARTH_KM), Math.max(0, shipSurf.elev) * 710.0 * (rBodyKm / R_EARTH_KM)) : 0;
        trueAltKm = Math.max(0, shipAgl * rBodyKm + trueTerrainKm);

        // Exact 64-bit camera pos (angular micro-buffet applied to view vectors -> ZERO ground clipping at 1 ft!)
        this.camPos[0] = this.shipPos[0];
        this.camPos[1] = this.shipPos[1];
        this.camPos[2] = this.shipPos[2];

        const totPitch = this.shipBufPitch + this.shipSwayPitch;
        const totRoll  = this.shipBufRoll  + this.shipSwayRoll;
        const totYaw   = this.shipSwayYaw;
        if (Math.abs(totPitch) > 1e-5 || Math.abs(totRoll) > 1e-5 || Math.abs(totYaw) > 1e-5) {
          camFwdV = norm3(rotateAroundAxis(this.shipFwd, this.shipRight, totPitch, this._camFwdTmp));
          camUpV  = norm3(rotateAroundAxis(this.shipUp, this.shipRight, totPitch, this._camUpTmp));
          if (Math.abs(totYaw) > 1e-5) {
            camFwdV = norm3(rotateAroundAxis(camFwdV, camUpV, totYaw, this._camFwdTmp));
          }
          camUpV  = norm3(rotateAroundAxis(camUpV, camFwdV, totRoll, this._camUpTmp));
          const cr = this._camRightTmp;
          cr[0] = camFwdV[1] * camUpV[2] - camFwdV[2] * camUpV[1];
          cr[1] = camFwdV[2] * camUpV[0] - camFwdV[0] * camUpV[2];
          cr[2] = camFwdV[0] * camUpV[1] - camFwdV[1] * camUpV[0];
          camRightV = norm3(cr);
        }

        // Logarithmic depth + adaptive near plane: crystal-clear depth from 6 inches to 380,000 km with zero steep-slope clipping!
        const nearP = Math.max(4.0e-9, Math.min(0.04, shipAgl * 0.14));
        const farP  = Math.max(12.0, shipR + 48.0);
        logC = 2.0e7;
        logF = 1.0 / Math.log2(farP * logC + 1.0);

        const effFov = Math.min(92, this.shipFov + (this.warpState && this.warpState.active ? this.warpState.fovBoostDeg : 0));
        const fovRad = (effFov * Math.PI) / 180;
        tanHalfFov = Math.tan(fovRad * 0.5);
        mat4Perspective(this.projMat, fovRad, w / h, nearP, farP);
        this._lookTgt[0] = this.camPos[0] + camFwdV[0];
        this._lookTgt[1] = this.camPos[1] + camFwdV[1];
        this._lookTgt[2] = this.camPos[2] + camFwdV[2];
        mat4LookAt(this.viewMat, this.camPos, this._lookTgt, camUpV);
        mat4Mul(this.vpMat, this.projMat, this.viewMat);

        mat4LookAt(this.viewRelMat, VEC_ZERO, camFwdV, camUpV);
        mat4Mul(this.vpRelMat, this.projMat, this.viewRelMat);

        // Daytime star extinction: stars vanish in bright blue troposphere and emerge naturally in stratosphere/night/space!
        const ndlCam = nad[0] * this.sunDir[0] + nad[1] * this.sunDir[1] + nad[2] * this.sunDir[2];
        const dayCam = Math.max(0, Math.min(1, (ndlCam + 0.16) / 0.34));
        const atmoSky = Math.exp(-trueAltKm / 18.0) * (this.atmoHealth / 100) * (this.disintegrated ? 0 : 1);
        starVis = Math.max(0, Math.min(1, 1.0 - dayCam * atmoSky * 1.45 - this.shipCloudFog * 1.2));
        gl.clearColor(0.0015, 0.003, 0.010, 1.0);
      } else {
        const shX = (Math.random() - 0.5) * this.shake;
        const shY = (Math.random() - 0.5) * this.shake;
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
        const cy = Math.cos(this.yaw),   sy = Math.sin(this.yaw);
        this.camPos[0] = this.dist * cp * cy + shX;
        this.camPos[1] = this.dist * sp + shY;
        this.camPos[2] = this.dist * cp * sy;
        this._camNad32[0] = 0; this._camNad32[1] = 1; this._camNad32[2] = 0;
        mat4Perspective(this.projMat, (42 * Math.PI) / 180, w / h, 0.08, 80.0);
        mat4LookAt(this.viewMat, this.camPos, isHorizon ? VEC_HORIZON_TGT : VEC_ZERO, VEC_UP);
        mat4Mul(this.vpMat, this.projMat, this.viewMat);
        gl.clearColor(0.0015, 0.003, 0.010, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const earthExists = this.disintegrateProg < 0.7 ? 1.0 : 0.0;
      const atmoHealth01 = this.atmoHealth / 100.0;
      const cloudFog = isSurvey ? Math.min(1.0, Math.max(this.shipCloudFog || 0, this.shipBlastDust || 0)) : 0.0;
      const scaleHNow = (b && b.hasAtmo) ? (b.scaleH_km || 7.6) : 0.0;
      const atmoAltParam = isSurvey ? trueAltKm : 9999.0;

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);

      // Compute active 3D ground-hugging Topographic Silhouette + Glowing Curtain Wall (exact crater footprint 1:1!)
      this._frameSil = null;
      let tgtActive = 0.0, tgtX = 0, tgtY = 1, tgtZ = 0, tgtR = 0.05;
      let wallAxX = 1, wallAxY = 0, wallAxZ = 0, wallStretch = 1.0, wallBaseR = 1.0, wallH = 0.01, wallArmed = 0.0;
      if (!this.disintegrated) {
        if (isSurvey) {
          // Only show strike silhouette & glowing wall after the user arms Strike!
          const stTgt = this.lockedStrikeTarget || (this.surveyStrikeState === 'targeting' && !this.shipSteerDrag.active ? this.surveyAimTarget : null);
          if (stTgt) {
            const tl = Math.hypot(stTgt.x, stTgt.y, stTgt.z) || 1;
            tgtX = stTgt.x / tl; tgtY = stTgt.y / tl; tgtZ = stTgt.z / tl;
            const sil = this.getPredictedImpactSilhouette(tgtX, tgtY, tgtZ, true, stTgt.rightRef || this.shipRight);
            this._frameSil = sil;
            tgtR = sil.craterRad;
            wallStretch = sil.stretch;
            wallAxX = sil.axX;
            wallAxY = sil.axY;
            wallAxZ = sil.axZ;
            wallBaseR = stTgt.r || sil.rT || 1.0;
            const dCamTgtKm = Math.hypot(tgtX * wallBaseR - this.camPos[0], tgtY * wallBaseR - this.camPos[1], tgtZ * wallBaseR - this.camPos[2]) * rBodyKm;
            const minWallKm = Math.max(0.015, Math.min(4.8, tgtR * rBodyKm * 2.2));
            const wallKm = Math.max(minWallKm, Math.min(400.0, dCamTgtKm * 0.14));
            wallH = wallKm / rBodyKm;
            wallArmed = this.lockedStrikeTarget ? 1.0 : 0.0;
            tgtActive = 1.0;
          }
        } else if (this.hoverTarget && this.showTrails && !this.surveyPickMode) {
          const ht = this.hoverTarget;
          const isCut = !!ht.onCut && !isHorizon;
          const sil = this.getPredictedImpactSilhouette(ht.x, ht.y, ht.z, false, null, isCut, ht.cutN || null);
          this._frameSil = sil;
          if (isHorizon) {
            tgtX = sil.hx; tgtY = sil.hy; tgtZ = sil.hz;
            tgtR = sil.craterRad;
            wallBaseR = 1.0;
            wallH = Math.max(0.08, Math.min(0.45, this.dist * 0.09));
            wallStretch = sil.stretch;
            wallAxX = sil.axX; wallAxY = sil.axY; wallAxZ = sil.axZ;
            wallArmed = 0.0;
            tgtActive = 1.0;
          } else if (!isCut) {
            const tl = Math.hypot(ht.x, ht.y, ht.z) || 1;
            tgtX = ht.x / tl; tgtY = ht.y / tl; tgtZ = ht.z / tl;
            tgtR = sil.craterRad;
            wallBaseR = ht.r || 1.0;
            const dCamTgtKm = Math.hypot(tgtX * wallBaseR - this.camPos[0], tgtY * wallBaseR - this.camPos[1], tgtZ * wallBaseR - this.camPos[2]) * rBodyKm;
            const wallMiles = Math.max(3.0, Math.min(250.0, dCamTgtKm * 0.042));
            wallH = (wallMiles * 1.60934) / rBodyKm;
            wallStretch = sil.stretch;
            wallAxX = sil.axX; wallAxY = sil.axY; wallAxZ = sil.axZ;
            wallArmed = 0.0;
            tgtActive = 1.0;
          }
        }
      }

      // 1. Opaque 3D Layered Earth (In Survey mode, base sphere stays solid down to shipAlt = 0.28 so zero limb hole!)
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      const cullGlobeBack = this.mode === 'globe' && this.breakage <= 0.72 && this.disintegrateProg <= 0.01;
      if (cullGlobeBack) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
      } else {
        gl.disable(gl.CULL_FACE);
      }
      const useOnlySurveyPatch = isSurvey && !this.disintegrated && shipAlt < 0.28;
      if (this.disintegrateProg < 1.0 && !useOnlySurveyPatch) {
        gl.useProgram(this.progEarth);
        gl.uniformMatrix4fv(this.uEarth.uVP, false, this.vpMat);
        gl.uniform1f(this.uEarth.uLogC, logC);
        gl.uniform1f(this.uEarth.uLogF, logF);
        gl.uniform3fv(this.uEarth.uCamPos, this.camPos);
        gl.uniform3fv(this.uEarth.uSunDir, this.sunDir);
        gl.uniform1f(this.uEarth.uTime, this.simTime);
        gl.uniform1f(this.uEarth.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uEarth.uShowShock, this.showShockwaves ? 1.0 : 0.0);
        gl.uniform1f(this.uEarth.uBreakage, this.breakage);
        gl.uniform1f(this.uEarth.uCrustDamage, Math.max(0, Math.min(1, 1.0 - this.crustIntact / 100.0)));
        const dscRadNow = ((b.dSC_m || 3200) / 2000) / rBodyKm;
        gl.uniform1f(this.uEarth.uDSCRad, dscRadNow);
        gl.uniform1f(this.uEarth.uDisintegrate, this.disintegrateProg);
        gl.uniform1f(this.uEarth.uOceanHealth, this.oceanLiquid / 100.0);
        gl.uniform1f(this.uEarth.uAtmoHealth, isSurvey ? atmoHealth01 : 0.0);
        gl.uniform1f(this.uEarth.uCloudFog, cloudFog);
        gl.uniform3f(this.uEarth.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
        gl.uniform1f(this.uEarth.uIsHorizon, isHorizon ? 1.0 : 0.0);
        gl.uniform1i(this.uEarth.uBodyId, bId);
        gl.uniform1f(this.uEarth.uCoreR, b.coreR || 0.242);
        gl.uniform1f(this.uEarth.uOuterCoreR, b.outerCoreR || 0.48);
        gl.uniform3fv(this.uEarth.uCoreColor, b.coreColor || SOLAR_BODIES.earth.coreColor);
        gl.uniform3fv(this.uEarth.uAtmoDay, bodyAtmoDay);
        gl.uniform3fv(this.uEarth.uMoonColA, b.surfColA || [0.3, 0.3, 0.32]);
        gl.uniform3fv(this.uEarth.uMoonColB, b.surfColB || [0.64, 0.64, 0.66]);
        gl.uniform3fv(this.uEarth.uMoonColC, b.surfColC || [0.85, 0.88, 0.92]);
        gl.uniform4fv(this.uEarth.uMoonFeat, b.surfFeat || [0.75, 0.0, 0.0, 0.0]);
        gl.uniform4f(this.uEarth.uTargetMarker, tgtX, tgtY, tgtZ, tgtR);
        gl.uniform1f(this.uEarth.uTargetActive, tgtActive);
        if (this.impacts.length > 0) {
          gl.uniform4fv(this.uEarth.uImpPos, this.impPosBuf);
          gl.uniform4fv(this.uEarth.uImpData, this.impDataBuf);
          gl.uniform4fv(this.uEarth.uImpAxis, this.impAxisBuf);
        }
        gl.uniform1i(this.uEarth.uImpCount, this.impacts.length);
        gl.uniform1f(this.uEarth.uExposure, this.camExposure);
        gl.bindVertexArray(this.earthVao);
        gl.drawElements(gl.TRIANGLES, this.earthIdxCount, gl.UNSIGNED_INT, 0);
      }
      if (cullGlobeBack) gl.disable(gl.CULL_FACE);

      // 1B. 7-Ring World-Locked CDLOD Spherical Clipmap + 48-Bit Dekker UVs + Cube-Sphere Dual-Ring 3D Props!
      let surveyTotalSpan = 0.05;
      if (!isHorizon && !this.disintegrated && this.disintegrateProg < 0.1) {
        if (isSurvey && shipAlt < 0.84) {
          const nad = this._nad;
          const effAlt = Math.max(shipAgl, this.getMinSurveyAgl());
          // Stretch clipmap horizon from sea-level altitude too -> standing atop an 8 km mountain NEVER clips the horizon!
          const horAlt = Math.max(effAlt, Math.max(0, shipR - 1.0));
          // 7 rings (64x span) keep ~6m inner vertices at 1 ft while stretching 4x wider to distant mountain ranges!
          let totalSpan = Math.sqrt(Math.max(1e-9, 2.0 * horAlt + horAlt * horAlt)) * 3.8;
          for (let i = 0; i < this.impacts.length; i++) {
            const im = this.impacts[i];
            const ang = Math.acos(Math.max(-1, Math.min(1, nad[0] * im.nx + nad[1] * im.ny + nad[2] * im.nz)));
            if (ang < im.craterRad * 2.4) totalSpan = Math.max(totalSpan, im.craterRad * 2.8);
          }
          totalSpan = Math.max(0.0024, Math.min(1.55, totalSpan));
          surveyTotalSpan = totalSpan;
          const baseSpan = totalSpan / 64.0;

          // World-locked East/North clipmap basis -> ZERO yaw-induced terrain crawling!
          const pCenter = this._pCenter;
          pCenter[0] = nad[0]; pCenter[1] = nad[1]; pCenter[2] = nad[2];
          const pRight = this._pRight;
          if (Math.abs(pCenter[1]) < 0.96) {
            pRight[0] = -pCenter[2]; pRight[1] = 0; pRight[2] = pCenter[0];
          } else {
            pRight[0] = 1; pRight[1] = 0; pRight[2] = 0;
            const dR = pRight[0] * pCenter[0] + pRight[1] * pCenter[1] + pRight[2] * pCenter[2];
            pRight[0] -= pCenter[0] * dR; pRight[1] -= pCenter[1] * dR; pRight[2] -= pCenter[2] * dR;
          }
          norm3(pRight);
          const pFwd = this._pFwd;
          pFwd[0] = pCenter[1] * pRight[2] - pCenter[2] * pRight[1];
          pFwd[1] = pCenter[2] * pRight[0] - pCenter[0] * pRight[2];
          pFwd[2] = pCenter[0] * pRight[1] - pCenter[1] * pRight[0];
          norm3(pFwd);

          // Exact 64-bit elevated surface anchor + 48-bit Dekker Hi/Lo split -> ZERO 1-ft pixelation or drift!
          const pSurf = shipSurf;
          const anchorR = pSurf.radius;
          const anchorCraterNet = pSurf.craterR - pSurf.craterD;
          const anchorRel = this._anchorRel;
          anchorRel[0] = pCenter[0] * anchorR - this.camPos[0];
          anchorRel[1] = pCenter[1] * anchorR - this.camPos[1];
          anchorRel[2] = pCenter[2] * anchorR - this.camPos[2];

          this._pCenter32[0] = Math.fround(pCenter[0]);
          this._pCenter32[1] = Math.fround(pCenter[1]);
          this._pCenter32[2] = Math.fround(pCenter[2]);
          this._pCenterLo[0] = pCenter[0] - this._pCenter32[0];
          this._pCenterLo[1] = pCenter[1] - this._pCenter32[1];
          this._pCenterLo[2] = pCenter[2] - this._pCenter32[2];
          this._pRight32[0]  = pRight[0]; this._pRight32[1] = pRight[1]; this._pRight32[2] = pRight[2];
          this._pFwd32[0]    = pFwd[0];   this._pFwd32[1]   = pFwd[1];   this._pFwd32[2]   = pFwd[2];

          // Smooth global crossfade over orbital Earth sphere (0 at 0.84 -> 1 at 0.44; base sphere stays on until 0.28!)
          const patchT = Math.max(0, Math.min(1, (0.84 - shipAlt) / 0.40));
          const patchBlend = patchT * patchT * (3 - 2 * patchT);

          if (patchBlend < 0.995) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
          } else {
            gl.disable(gl.BLEND);
            gl.depthMask(true);
          }
          gl.useProgram(this.progSurvey);
          gl.uniformMatrix4fv(this.uSurvey.uVPRel, false, this.vpRelMat);
          gl.uniform1f(this.uSurvey.uLogC, logC);
          gl.uniform1f(this.uSurvey.uLogF, logF);
          gl.uniform3fv(this.uSurvey.uAnchorRel, anchorRel);
          gl.uniform1f(this.uSurvey.uAnchorCraterNet, anchorCraterNet);
          gl.uniform3fv(this.uSurvey.uPatchCenter, this._pCenter32);
          gl.uniform3fv(this.uSurvey.uPatchRight, this._pRight32);
          gl.uniform3fv(this.uSurvey.uPatchFwd, this._pFwd32);
          gl.uniform3fv(this.uSurvey.uCenterHi, this._pCenter32);
          gl.uniform3fv(this.uSurvey.uCenterLo, this._pCenterLo);
          gl.uniform1f(this.uSurvey.uBaseSpan, baseSpan);
          gl.uniform1f(this.uSurvey.uTime, this.simTime);
          gl.uniform1f(this.uSurvey.uOceanHealth, this.oceanLiquid / 100.0);
          gl.uniform1f(this.uSurvey.uAtmoHealth, atmoHealth01);
          gl.uniform1f(this.uSurvey.uCloudFog, cloudFog);
          gl.uniform3f(this.uSurvey.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
          gl.uniform1i(this.uSurvey.uBodyId, bId);
          gl.uniform3fv(this.uSurvey.uAtmoDay, bodyAtmoDay);
          gl.uniform3fv(this.uSurvey.uMoonColA, b.surfColA || [0.3, 0.3, 0.32]);
          gl.uniform3fv(this.uSurvey.uMoonColB, b.surfColB || [0.64, 0.64, 0.66]);
          gl.uniform3fv(this.uSurvey.uMoonColC, b.surfColC || [0.85, 0.88, 0.92]);
          gl.uniform4fv(this.uSurvey.uMoonFeat, b.surfFeat || [0.75, 0.0, 0.0, 0.0]);
          gl.uniform3fv(this.uSurvey.uSunDir, this.sunDir);
          gl.uniform1f(this.uSurvey.uShipAlt, shipAlt);
          gl.uniform1f(this.uSurvey.uTrueAltKm, trueAltKm);
          gl.uniform1f(this.uSurvey.uInnerAtmo, this.shipInnerAtmo || 0.0);
          gl.uniform1f(this.uSurvey.uCloseRelief, this.shipCloseRelief || 0.0);
          gl.uniform1f(this.uSurvey.uPatchBlend, patchBlend);
          gl.uniform1f(this.uSurvey.uBreakage, this.breakage);
          gl.uniform1f(this.uSurvey.uCrustDamage, Math.max(0, Math.min(1, 1.0 - this.crustIntact / 100.0)));
          gl.uniform1f(this.uSurvey.uDSCRad, ((b.dSC_m || 3200) / 2000) / rBodyKm);
          gl.uniform1f(this.uSurvey.uThermal, this.showThermal ? 1.0 : 0.0);
          gl.uniform1f(this.uSurvey.uShowShock, this.showShockwaves ? 1.0 : 0.0);
          gl.uniform4f(this.uSurvey.uTargetMarker, tgtX, tgtY, tgtZ, tgtR);
          gl.uniform3f(this.uSurvey.uTargetDelta, tgtX - pCenter[0], tgtY - pCenter[1], tgtZ - pCenter[2]);
          gl.uniform1f(this.uSurvey.uTargetActive, tgtActive);
          if (this.impacts.length > 0) {
            gl.uniform4fv(this.uSurvey.uImpPos, this.impPosBuf);
            gl.uniform4fv(this.uSurvey.uImpData, this.impDataBuf);
            gl.uniform4fv(this.uSurvey.uImpAxis, this.impAxisBuf);
          }
          gl.uniform1i(this.uSurvey.uImpCount, this.impacts.length);
          gl.uniform1f(this.uSurvey.uExposure, this.camExposure);
          // Angular-velocity ground motion blur (v / h -> razor-sharp stately continents from orbit, visceral rush at 20 ft!)
          const omegaGnd = ((this.shipSpeedMph || 0) * 0.44704) / Math.max(12.0, shipAgl * rBodyKm * 1000.0);
          const blurAmt = smoothstepCPU(0.55, 6.5, omegaGnd);
          if (blurAmt > 0.001) {
            const vd = this.shipVelDir || this.shipFwd;
            const dN = vd[0] * nad[0] + vd[1] * nad[1] + vd[2] * nad[2];
            let vx = vd[0] - nad[0] * dN;
            let vy = vd[1] - nad[1] * dN;
            let vz = vd[2] - nad[2] * dN;
            let vLen = Math.hypot(vx, vy, vz);
            if (vLen < 1e-4) {
              const fd = this.shipFwd;
              const fN = fd[0] * nad[0] + fd[1] * nad[1] + fd[2] * nad[2];
              vx = fd[0] - nad[0] * fN;
              vy = fd[1] - nad[1] * fN;
              vz = fd[2] - nad[2] * fN;
              vLen = Math.hypot(vx, vy, vz);
            }
            if (vLen > 1e-5) {
              this._velBlur4[0] = vx / vLen;
              this._velBlur4[1] = vy / vLen;
              this._velBlur4[2] = vz / vLen;
              this._velBlur4[3] = blurAmt;
            } else {
              this._velBlur4[0] = 0; this._velBlur4[1] = 0; this._velBlur4[2] = 0; this._velBlur4[3] = 0;
            }
          } else {
            this._velBlur4[0] = 0; this._velBlur4[1] = 0; this._velBlur4[2] = 0; this._velBlur4[3] = 0;
          }
          gl.uniform4fv(this.uSurvey.uVelBlur, this._velBlur4);

          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.terrainTex.rock);  gl.uniform1i(this.uSurvey.uTexRock, 0);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.terrainTex.grass); gl.uniform1i(this.uSurvey.uTexGrass, 1);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.terrainTex.dirt);  gl.uniform1i(this.uSurvey.uTexDirt, 2);
          gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.terrainTex.water); gl.uniform1i(this.uSurvey.uTexWater, 3);
          gl.activeTexture(gl.TEXTURE0);

          gl.bindVertexArray(this.surveyVao);
          gl.drawElements(gl.TRIANGLES, this.surveyIdxCount, gl.UNSIGNED_SHORT, 0);
          gl.disable(gl.BLEND);
          gl.depthMask(true);

          // 1C. Single Authoritative 100,000-Instance World-Locked GPU Multi-Biome Field (1 ft to ~24 km physical cutoff, ZERO LOD swaps!)
          if (shipAgl < 0.0040 * (R_EARTH_KM / rBodyKm)) {
            this.renderSurveyForest(nad, shipAgl, totalSpan, logC, logF, trueAltKm, cloudFog, anchorRel, anchorCraterNet, camFwdV, camRightV, camUpV, tanHalfFov, w / h);
          }
        }
      }

      // 2. Flying 3D Impactors, Disintegrated Planetary Slabs/Magma Lobes, Cracking-Crust Inner Molten Mantle & Multi-Body Orbital Companions!
      const sysCompData = (!isHorizon && !this.disintegrated) ? this.getSystemCompanions() : { list: [], count: 0 };
      const drawCompInPass2 = sysCompData.count > 0 && !isSurvey;
      const drawInnerMantle = !isHorizon && !this.disintegrated && this.breakage > 0.45 && b.hasSolidSurface !== false;
      if (this.projectiles.length > 0 || this.planetChunks.length > 0 || drawCompInPass2 || drawInnerMantle) {
        gl.useProgram(this.progBody);
        gl.uniformMatrix4fv(this.uBody.uVP, false, this.vpMat);
        gl.uniform1f(this.uBody.uLogC, logC);
        gl.uniform1f(this.uBody.uLogF, logF);
        gl.uniform3fv(this.uBody.uSunDir, this.sunDir);
        gl.uniform1f(this.uBody.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uBody.uEarthExists, earthExists);
        gl.uniform3fv(this.uBody.uCamPos, this.camPos);
        gl.uniform1f(this.uBody.uTrueAltKm, isSurvey ? trueAltKm : 999.0);
        gl.uniform1f(this.uBody.uAtmoHealth, isSurvey ? atmoHealth01 : 0.0);
        gl.uniform1f(this.uBody.uCloudFog, isSurvey ? cloudFog : 0.0);
        gl.uniform3f(this.uBody.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
        gl.uniform3fv(this.uBody.uAtmoDay, bodyAtmoDay);
        gl.uniform1i(this.uBody.uBodyId, bId);
        gl.uniform1f(this.uBody.uTime, this.simTime);
        gl.uniform1f(this.uBody.uExposure, this.camExposure);
        gl.uniform1f(this.uBody.uStarVis, 0.0);

        if (drawInnerMantle) {
          // Churning viscous molten interior sphere visible through discarding tectonic crust rifts (0.45 < uBreakage < 1.0 -> 1 draw call!)
          gl.bindVertexArray(this.bodyVao.vao);
          gl.uniform3f(this.uBody.uOffset, 0, 0, 0);
          gl.uniform3f(this.uBody.uScaleVec, 0.94, 0.94, 0.94);
          gl.uniformMatrix3fv(this.uBody.uRot, false, this.buildRotMat3(0, this.simTime * 0.06, 0));
          gl.uniform1f(this.uBody.uLumpy, 0.06);
          gl.uniform1f(this.uBody.uSeed, 7.7);
          gl.uniform3f(this.uBody.uColor, 0.95, 0.34, 0.08);
          gl.uniform1f(this.uBody.uHeat, 0.85 + this.breakage * 0.55);
          gl.uniform1f(this.uBody.uRelativistic, 0.0);
          gl.uniform1i(this.uBody.uBodyMode, 0);
          gl.uniform1f(this.uBody.uViscous, 1.0);
          gl.drawElements(gl.TRIANGLES, this.bodyIdxCount, this.bodyVao.idxType, 0);
        }

        if (drawCompInPass2) {
          gl.bindVertexArray(this.bodyVao.vao);
          for (let ci = 0; ci < sysCompData.count; ci++) {
            const cb = sysCompData.list[ci];
            gl.uniform3f(this.uBody.uOffset, cb.pos[0], cb.pos[1], cb.pos[2]);
            gl.uniform3f(this.uBody.uScaleVec, cb.radius, cb.radius, cb.radius);
            gl.uniformMatrix3fv(this.uBody.uRot, false, this.buildRotMat3(0, this.simTime * 0.04 + ci * 0.7, 0));
            gl.uniform1f(this.uBody.uLumpy, 0.0);
            gl.uniform1f(this.uBody.uSeed, cb.seed || 4.1);
            gl.uniform3fv(this.uBody.uColor, cb.color);
            gl.uniform3fv(this.uBody.uMoonColB, cb.colB);
            gl.uniform3fv(this.uBody.uMoonColC, cb.colC);
            gl.uniform4fv(this.uBody.uMoonFeat, cb.feat);
            gl.uniform1f(this.uBody.uHeat, cb.heat);
            gl.uniform1f(this.uBody.uRelativistic, 0.0);
            gl.uniform1i(this.uBody.uBodyMode, cb.bodyMode);
            gl.uniform1f(this.uBody.uViscous, 0.0);
            gl.drawElements(gl.TRIANGLES, this.bodyIdxCount, this.bodyVao.idxType, 0);
          }
        }

        gl.uniform1i(this.uBody.uBodyMode, 0);
        for (const pr of this.projectiles) {
          const shpKey = pr.shape || 'sphere';
          const shpDef = pr.shapeDef || IMPACTOR_SHAPES.sphere;
          const mesh = this.shapeMeshes[shpKey] || this.shapeMeshes.sphere;
          gl.bindVertexArray(mesh.vao.vao);
          gl.uniform3f(this.uBody.uOffset, pr.x, pr.y, pr.z);
          // Subtle compression & vaporization shrink during final planetary impact burial!
          const penFrac = pr.penetrating ? Math.max(0, Math.min(1, pr.penAge / Math.max(0.05, pr.penDur))) : 0;
          const buryScale = penFrac > 0.35 ? Math.max(0.08, 1.0 - ((penFrac - 0.35) / 0.65) * 0.88) : 1.0;
          const squashZ = penFrac > 0 ? Math.max(0.35, 1.0 - penFrac * 0.55) : 1.0;
          gl.uniform3f(this.uBody.uScaleVec, pr.visR * shpDef.scale[0] * buryScale, pr.visR * shpDef.scale[1] * buryScale, pr.visR * shpDef.scale[2] * buryScale * squashZ);
          gl.uniformMatrix3fv(this.uBody.uRot, false, this.buildProjectileRotMat3(pr));
          gl.uniform1f(this.uBody.uLumpy, shpDef.lumpy);
          gl.uniform1f(this.uBody.uSeed, 2.3);
          gl.uniform3fv(this.uBody.uColor, pr.matDef.color);
          gl.uniform1f(this.uBody.uHeat, pr.heat);
          gl.uniform1f(this.uBody.uRelativistic, pr.phys.beta > 0.05 ? 1.0 : 0.0);
          gl.uniform1f(this.uBody.uViscous, 0.0);
          gl.drawElements(gl.TRIANGLES, mesh.idxCount, mesh.vao.idxType, 0);
        }

        if (this.planetChunks.length > 0) {
          let boundMesh = '';
          for (const ch of this.planetChunks) {
            const mKey = ch.chunkMesh || (ch.viscous > 0.85 ? 'mantle' : (ch.viscous > 0.65 ? 'core' : 'crust'));
            let idxCnt = this.bodyIdxCount;
            let idxTp = this.bodyVao.idxType;
            if (mKey === 'crust') {
              if (boundMesh !== 'crust') { gl.bindVertexArray(this.crustSlabVao.vao); boundMesh = 'crust'; }
              idxCnt = this.crustSlabIdxCount; idxTp = this.crustSlabVao.idxType;
            } else if (mKey === 'core') {
              if (boundMesh !== 'core') { gl.bindVertexArray(this.coreShardVao.vao); boundMesh = 'core'; }
              idxCnt = this.coreShardIdxCount; idxTp = this.coreShardVao.idxType;
            } else {
              if (boundMesh !== 'mantle') { gl.bindVertexArray(this.bodyVao.vao); boundMesh = 'mantle'; }
            }
            gl.uniform3f(this.uBody.uOffset, ch.x, ch.y, ch.z);
            gl.uniform3f(this.uBody.uScaleVec, ch.sx, ch.sy, ch.sz);
            gl.uniformMatrix3fv(this.uBody.uRot, false, ch.rotM || this.buildRotMat3(ch.rx, ch.ry, ch.rz));
            gl.uniform1f(this.uBody.uLumpy, ch.lumpy !== undefined ? ch.lumpy : 0.25);
            gl.uniform1f(this.uBody.uSeed, ch.seed);
            gl.uniform3fv(this.uBody.uColor, ch.color);
            gl.uniform1f(this.uBody.uHeat, ch.heat);
            gl.uniform1f(this.uBody.uRelativistic, 0.0);
            gl.uniform1f(this.uBody.uViscous, typeof ch.viscous === 'number' ? ch.viscous : (ch.viscous ? 1.0 : 0.25));
            gl.drawElements(gl.TRIANGLES, idxCnt, idxTp, 0);
          }
        }
      }

      // 3. 1-Pass Early-Z Fullscreen Rayleigh + Mie Sky-Dome & Orbital Atmospheric Limb (Survey Mode!)
      if (isSurvey && !this.disintegrated) {
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.disable(gl.BLEND);
        gl.useProgram(this.progSky);
        gl.uniform3f(this.uSky.uCamFwd, camFwdV[0], camFwdV[1], camFwdV[2]);
        gl.uniform3f(this.uSky.uCamRight, camRightV[0], camRightV[1], camRightV[2]);
        gl.uniform3f(this.uSky.uCamUp, camUpV[0], camUpV[1], camUpV[2]);
        gl.uniform3fv(this.uSky.uCamNad, this._camNad32);
        gl.uniform1f(this.uSky.uSkyCamR, 1.0 + trueAltKm / rBodyKm);
        gl.uniform1f(this.uSky.uSkyAltKm, trueAltKm);
        gl.uniform1f(this.uSky.uBodyRadiusKm, rBodyKm);
        gl.uniform1f(this.uSky.uScaleH, b.hasAtmo ? (b.scaleH_km || 7.6) : 0.0);
        gl.uniform1f(this.uSky.uTanHalfFov, tanHalfFov);
        gl.uniform1f(this.uSky.uAspect, w / h);
        gl.uniform3fv(this.uSky.uSunDir, this.sunDir);
        gl.uniform1f(this.uSky.uAtmoHealth, atmoHealth01);
        gl.uniform1f(this.uSky.uCloudFog, cloudFog);
        gl.uniform1f(this.uSky.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform3fv(this.uSky.uAtmoDay, bodyAtmoDay);
        gl.uniform1f(this.uSky.uExposure, this.camExposure);
        gl.uniform1f(this.uSky.uIsSun, this.bodyKey === 'sun' ? 1.0 : 0.0);
        gl.bindVertexArray(this.skyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.depthFunc(gl.LESS);
      }

      // 3.5 Survey Companion Bodies (Parent Planet + Moons / Apollo Earthrise / Saturn Rings in Titan Sky!): drawn AFTER Sky-Dome & BEFORE Stars/Clouds!
      if (isSurvey && sysCompData.count > 0) {
        gl.depthFunc(gl.LESS);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.useProgram(this.progBody);
        gl.uniformMatrix4fv(this.uBody.uVP, false, this.vpMat);
        gl.uniform1f(this.uBody.uLogC, logC);
        gl.uniform1f(this.uBody.uLogF, logF);
        gl.uniform3fv(this.uBody.uSunDir, this.sunDir);
        gl.uniform1f(this.uBody.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uBody.uEarthExists, earthExists);
        gl.uniform3fv(this.uBody.uCamPos, this.camPos);
        gl.uniform1f(this.uBody.uTrueAltKm, trueAltKm);
        gl.uniform1f(this.uBody.uAtmoHealth, atmoHealth01);
        gl.uniform1f(this.uBody.uCloudFog, cloudFog);
        gl.uniform3f(this.uBody.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
        gl.uniform3fv(this.uBody.uAtmoDay, bodyAtmoDay);
        gl.uniform1i(this.uBody.uBodyId, bId);
        gl.uniform1f(this.uBody.uTime, this.simTime);
        gl.uniform1f(this.uBody.uExposure, this.camExposure);
        gl.uniform1f(this.uBody.uStarVis, starVis);
        gl.bindVertexArray(this.bodyVao.vao);
        for (let ci = 0; ci < sysCompData.count; ci++) {
          const cb = sysCompData.list[ci];
          const skyVeiledMoon = cb.key === 'moon' && atmoHealth01 > 0.01 && trueAltKm < 85.0 && !this.showThermal;
          gl.depthMask(!skyVeiledMoon || starVis > 0.02);
          if (skyVeiledMoon) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          } else {
            gl.disable(gl.BLEND);
          }
          gl.uniform3f(this.uBody.uOffset, cb.pos[0], cb.pos[1], cb.pos[2]);
          gl.uniform3f(this.uBody.uScaleVec, cb.radius, cb.radius, cb.radius);
          gl.uniformMatrix3fv(this.uBody.uRot, false, this.buildRotMat3(0, this.simTime * 0.04 + ci * 0.7, 0));
          gl.uniform1f(this.uBody.uLumpy, 0.0);
          gl.uniform1f(this.uBody.uSeed, cb.seed || 4.1);
          gl.uniform3fv(this.uBody.uColor, cb.color);
          gl.uniform3fv(this.uBody.uMoonColB, cb.colB);
          gl.uniform3fv(this.uBody.uMoonColC, cb.colC);
          gl.uniform4fv(this.uBody.uMoonFeat, cb.feat);
          gl.uniform1f(this.uBody.uHeat, cb.heat);
          gl.uniform1f(this.uBody.uRelativistic, 0.0);
          gl.uniform1i(this.uBody.uBodyMode, cb.bodyMode);
          gl.uniform1f(this.uBody.uViscous, 0.0);
          gl.drawElements(gl.TRIANGLES, this.bodyIdxCount, this.bodyVao.idxType, 0);
        }
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }

      // 3B. 3D Sculpted Water-Droplet Splash Crowns (Ocean Water / Mud & Earth / Molten Lava Coronets!)
      if (this.crowns.length > 0 && !this.disintegrated) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(this.progCrown);
        gl.uniformMatrix4fv(this.uCrown.uVP, false, this.vpMat);
        gl.uniform1f(this.uCrown.uLogC, logC);
        gl.uniform1f(this.uCrown.uLogF, logF);
        gl.uniform3fv(this.uCrown.uSunDir, this.sunDir);
        gl.uniform3fv(this.uCrown.uCamPos, this.camPos);
        gl.uniform1f(this.uCrown.uTrueAltKm, isSurvey ? trueAltKm : 999.0);
        gl.uniform1f(this.uCrown.uAtmoHealth, isSurvey ? atmoHealth01 : 0.0);
        gl.uniform1f(this.uCrown.uCloudFog, isSurvey ? cloudFog : 0.0);
        gl.uniform3f(this.uCrown.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
        gl.uniform1f(this.uCrown.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uCrown.uExposure, this.camExposure);
        gl.uniform3fv(this.uCrown.uAtmoDay, bodyAtmoDay);
        gl.uniform3fv(this.uCrown.uMoonColA, b.surfColA || [0.3, 0.3, 0.32]);
        gl.uniform3fv(this.uCrown.uMoonColB, b.surfColB || [0.64, 0.64, 0.66]);
        gl.uniform1i(this.uCrown.uBodyId, bId);
        gl.bindVertexArray(this.crownVao);
        for (let i = 0; i < this.crowns.length; i++) {
          const cr = this.crowns[i];
          const prog = Math.max(0, Math.min(1, cr.age / Math.max(0.05, cr.dur)));
          gl.uniform3f(this.uCrown.uOrigin, cr.ox, cr.oy, cr.oz);
          gl.uniform3f(this.uCrown.uNormal, cr.nx, cr.ny, cr.nz);
          gl.uniform3f(this.uCrown.uDown, cr.dx, cr.dy, cr.dz);
          gl.uniform1f(this.uCrown.uObliq, cr.obliquity);
          gl.uniform1f(this.uCrown.uBaseR, cr.baseR);
          gl.uniform1f(this.uCrown.uMaxH, cr.maxH);
          gl.uniform1f(this.uCrown.uProg, prog);
          gl.uniform1f(this.uCrown.uSeed, cr.seed);
          gl.uniform1f(this.uCrown.uKind, cr.kind);
          gl.uniform1f(this.uCrown.uHeatLvl, cr.heatLvl);
          gl.drawElements(gl.TRIANGLES, this.crownIdxCount, gl.UNSIGNED_SHORT, 0);
        }
        gl.bindVertexArray(null);
      }

      // 3C. 3D Soft-Glowing Vertical Impact Silhouette Curtain Wall (glows bright at ground -> transparent at top, 3-250 mi tall!)
      if (tgtActive > 0.5 && !this.disintegrated) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(this.progWall);
        gl.uniformMatrix4fv(this.uWall.uVP, false, isSurvey ? this.vpRelMat : this.vpMat);
        gl.uniform1f(this.uWall.uLogC, logC);
        gl.uniform1f(this.uWall.uLogF, logF);
        gl.uniform3f(this.uWall.uTargetDir, tgtX, tgtY, tgtZ);
        gl.uniform3f(this.uWall.uOriginRel, tgtX * wallBaseR - this.camPos[0], tgtY * wallBaseR - this.camPos[1], tgtZ * wallBaseR - this.camPos[2]);
        gl.uniform3f(this.uWall.uTargetAxis, wallAxX, wallAxY, wallAxZ);
        gl.uniform1f(this.uWall.uStretch, wallStretch);
        gl.uniform1f(this.uWall.uRad, tgtR);
        gl.uniform1f(this.uWall.uWallH, wallH);
        gl.uniform1f(this.uWall.uBaseR, wallBaseR);
        gl.uniform1f(this.uWall.uIsHorizon, isHorizon ? 1.0 : 0.0);
        gl.uniform1f(this.uWall.uIsSurvey, isSurvey ? 1.0 : 0.0);
        gl.uniform1f(this.uWall.uTime, this.simTime);
        gl.uniform1f(this.uWall.uArmed, wallArmed);
        gl.uniform3fv(this.uWall.uCamPos, this.camPos);
        gl.uniform1f(this.uWall.uExposure, this.camExposure);
        gl.bindVertexArray(this.crownVao);
        gl.drawElements(gl.TRIANGLES, this.crownIdxCount, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
      }

      // 4. 3D Starfield (Early-Z behind Earth/terrain + daytime atmospheric extinction in Survey Mode!)
      if (starVis > 0.01) {
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(this.progParticle);
        gl.uniformMatrix4fv(this.uPart.uVP, false, isSurvey ? this.vpRelMat : this.vpMat);
        gl.uniform1f(this.uPart.uLogC, 0.0);
        gl.uniform1f(this.uPart.uLogF, 0.0);
        gl.uniform1f(this.uPart.uPointScale, h * 1.15);
        gl.uniform1f(this.uPart.uMaxPtScale, 1.0);
        gl.uniform1f(this.uPart.uTime, this.simTime);
        gl.uniform3fv(this.uPart.uSunDir, this.sunDir);
        gl.uniform1f(this.uPart.uEarthExists, earthExists);
        gl.uniform1f(this.uPart.uStarVis, starVis);
        gl.uniform1f(this.uPart.uTrueAltKm, isSurvey ? trueAltKm : 999.0);
        gl.uniform1f(this.uPart.uAtmoHealth, isSurvey ? atmoHealth01 : 0.0);
        gl.uniform3fv(this.uPart.uCamNad, this._camNad32);
        gl.uniform1i(this.uPart.uBodyId, bId);
        gl.bindVertexArray(this.partVao);
        gl.drawArrays(gl.POINTS, 0, NUM_STARS);
      }
      gl.depthFunc(gl.LESS);

      // 4B. 3D Planetary Rings (ACTUAL 3D Tumbling Ice-Rocks + Close-Up Ring Flythrough + Far-Field Optical Scatter!)
      if (this.body && this.body.hasRings && !isHorizon && !this.disintegrated) {
        const rIn = this.body.ringInner || 1.24;
        const rOut = this.body.ringOuter || 2.34;
        const rTilt = this.body.ringTilt || 0.44;
        const isU = this.bodyKey === 'uranus' ? 1.0 : 0.0;

        // 4B-1: Opaque Depth-Tested 3D Orbiting Ring Rocks (18,000 desktop / 7,500 mobile — 1 instanced draw call!)
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.useProgram(this.progRockField);
        gl.uniformMatrix4fv(this.uRockField.uVP, false, this.vpMat);
        gl.uniform1f(this.uRockField.uLogC, logC);
        gl.uniform1f(this.uRockField.uLogF, logF);
        gl.uniform1i(this.uRockField.uFieldMode, 0);
        gl.uniform1f(this.uRockField.uInnerR, rIn);
        gl.uniform1f(this.uRockField.uOuterR, rOut);
        gl.uniform1f(this.uRockField.uTilt, rTilt);
        gl.uniform1f(this.uRockField.uTime, this.simTime);
        gl.uniform1f(this.uRockField.uIsUranus, isU);
        gl.uniform3fv(this.uRockField.uCamPos, this.camPos);
        gl.uniform3fv(this.uRockField.uSunDir, this.sunDir);
        gl.uniform1f(this.uRockField.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uRockField.uExposure, this.camExposure);
        gl.bindVertexArray(this.rockFieldVao);
        gl.drawElementsInstanced(gl.TRIANGLES, this.rockFieldIdxCount, gl.UNSIGNED_SHORT, 0, IS_MOBILE ? 7500 : 18000);

        // 4B-2: Close-Up Survey Ring-Plane Flythrough Boulders (Camera-Relative 3D Lattice when flying near/inside rings!)
        if (isSurvey) {
          const ct = Math.cos(rTilt), st = Math.sin(rTilt);
          // Transform camPos into ring-local coordinates (x, y_normal, z_plane)
          const rLocX = this.camPos[0];
          const rLocY = this.camPos[1] * ct + this.camPos[2] * st;
          const rLocZ = -this.camPos[1] * st + this.camPos[2] * ct;
          const camRadPlane = Math.hypot(rLocX, rLocZ);
          if (Math.abs(rLocY) < 0.28 && camRadPlane > rIn - 0.22 && camRadPlane < rOut + 0.22) {
            const cellStep = Math.max(0.0025, Math.min(0.018, 0.0032 + Math.abs(rLocY) * 0.055));
            const sx = Math.round(rLocX / cellStep);
            const sy = Math.round(rLocY / cellStep);
            const sz = Math.round(rLocZ / cellStep);
            gl.uniformMatrix4fv(this.uRockField.uVP, false, this.vpRelMat);
            gl.uniform1i(this.uRockField.uFieldMode, 1);
            gl.uniform3f(this.uRockField.uSnapOrigin, sx, sy, sz);
            gl.uniform3f(this.uRockField.uSnapFrac, sx * cellStep - rLocX, sy * cellStep - rLocY, sz * cellStep - rLocZ);
            gl.uniform1f(this.uRockField.uCellStep, cellStep);
            gl.drawElementsInstanced(gl.TRIANGLES, this.rockFieldIdxCount, gl.UNSIGNED_SHORT, 0, 24 * 7 * 24);
          }
        }
        gl.disable(gl.CULL_FACE);

        // 4B-3: Translucent Far-Field Optical Scattering Sheet (fades out cleanly near camera so close-up is 100% 3D rocks!)
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(this.progRing);
        gl.uniformMatrix4fv(this.uRing.uVP, false, this.vpMat);
        gl.uniform1f(this.uRing.uLogC, logC);
        gl.uniform1f(this.uRing.uLogF, logF);
        gl.uniform1f(this.uRing.uInnerR, rIn);
        gl.uniform1f(this.uRing.uOuterR, rOut);
        gl.uniform1f(this.uRing.uTilt, rTilt);
        gl.uniform3f(this.uRing.uRingCenter, 0, 0, 0);
        gl.uniform1f(this.uRing.uRingScale, 1.0);
        gl.uniform3fv(this.uRing.uSunDir, this.sunDir);
        gl.uniform3fv(this.uRing.uCamPos, this.camPos);
        gl.uniform1f(this.uRing.uIsUranus, isU);
        gl.uniform1f(this.uRing.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uRing.uExposure, this.camExposure);
        gl.bindVertexArray(this.ringVao);
        gl.drawElements(gl.TRIANGLES, this.ringIdxCount, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
      }

      // 4B-4: Companion Ringed Planet Rings in the Sky (See Saturn's & Uranus's rings looming from Titan, Enceladus, Miranda, etc.!)
      if (sysCompData.count > 0 && !isHorizon && !this.disintegrated) {
        for (let ci = 0; ci < sysCompData.count; ci++) {
          const cb = sysCompData.list[ci];
          if (!cb.hasRings) continue;
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.disable(gl.CULL_FACE);
          gl.useProgram(this.progRing);
          gl.uniformMatrix4fv(this.uRing.uVP, false, this.vpMat);
          gl.uniform1f(this.uRing.uLogC, logC);
          gl.uniform1f(this.uRing.uLogF, logF);
          gl.uniform1f(this.uRing.uInnerR, cb.ringInner);
          gl.uniform1f(this.uRing.uOuterR, cb.ringOuter);
          gl.uniform1f(this.uRing.uTilt, cb.ringTilt);
          gl.uniform3f(this.uRing.uRingCenter, cb.pos[0], cb.pos[1], cb.pos[2]);
          gl.uniform1f(this.uRing.uRingScale, cb.radius);
          gl.uniform3fv(this.uRing.uSunDir, this.sunDir);
          gl.uniform3fv(this.uRing.uCamPos, this.camPos);
          gl.uniform1f(this.uRing.uIsUranus, cb.key === 'uranus' ? 1.0 : 0.0);
          gl.uniform1f(this.uRing.uThermal, this.showThermal ? 1.0 : 0.0);
          gl.uniform1f(this.uRing.uExposure, this.camExposure);
          gl.bindVertexArray(this.ringVao);
          gl.drawElements(gl.TRIANGLES, this.ringIdxCount, gl.UNSIGNED_SHORT, 0);
          gl.bindVertexArray(null);
        }
      }

      // 4C. 3D Main Asteroid Belt Field (Sweeping Tumbling Rocky & Metallic Asteroids around Ceres, Vesta & Pallas!)
      if (this.body && this.body.inAsteroidBelt && !isHorizon) {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.useProgram(this.progRockField);
        gl.uniformMatrix4fv(this.uRockField.uVP, false, this.vpMat);
        gl.uniform1f(this.uRockField.uLogC, logC);
        gl.uniform1f(this.uRockField.uLogF, logF);
        gl.uniform1i(this.uRockField.uFieldMode, 2);
        gl.uniform1f(this.uRockField.uInnerR, 3.6);
        gl.uniform1f(this.uRockField.uOuterR, 26.0);
        gl.uniform1f(this.uRockField.uTilt, 0.16);
        gl.uniform1f(this.uRockField.uTime, this.simTime);
        gl.uniform1f(this.uRockField.uIsUranus, 0.0);
        gl.uniform3fv(this.uRockField.uCamPos, this.camPos);
        gl.uniform3fv(this.uRockField.uSunDir, this.sunDir);
        gl.uniform1f(this.uRockField.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uRockField.uExposure, this.camExposure);
        gl.bindVertexArray(this.rockFieldVao);
        gl.drawElementsInstanced(gl.TRIANGLES, this.rockFieldIdxCount, gl.UNSIGNED_SHORT, 0, IS_MOBILE ? 1800 : 4500);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(null);
      }

      // 5A. Orbital 3D Volumetric Cloud Shell (Unity-sum crossfade with CLOUD_DECK_FS -> zero double stacking!)
      const orbCloudFade = isSurvey ? smoothstepCPU(0.032, 0.068, shipAlt) : 1.0;
      const deckFade = 1.0 - orbCloudFade;
      const bodyCloudBase = (this.body && this.body.hasClouds) ? (this.body.cloudAlpha || 0.8) : 0.0;
      const cloudVis = Math.max(0, atmoHealth01 * bodyCloudBase * (1.0 - this.disintegrateProg * 2.2) * orbCloudFade);
      if (cloudVis > 0.015) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.useProgram(this.progCloud);
        gl.uniformMatrix4fv(this.uCloud.uVP, false, this.vpMat);
        gl.uniform1f(this.uCloud.uLogC, logC);
        gl.uniform1f(this.uCloud.uLogF, logF);
        gl.uniform3fv(this.uCloud.uSunDir, this.sunDir);
        gl.uniform1f(this.uCloud.uTime, this.simTime);
        gl.uniform1f(this.uCloud.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uCloud.uShowShock, this.showShockwaves ? 1.0 : 0.0);
        gl.uniform1f(this.uCloud.uCloudAlpha, cloudVis);
        gl.uniform3fv(this.uCloud.uCloudTint, bodyCloudTint);
        gl.uniform1i(this.uCloud.uBodyId, bId);
        gl.uniform1f(this.uCloud.uExposure, this.camExposure);
        if (this.impacts.length > 0) {
          gl.uniform4fv(this.uCloud.uImpPos, this.impPosBuf);
          gl.uniform4fv(this.uCloud.uImpData, this.impDataBuf);
        }
        gl.uniform1i(this.uCloud.uImpCount, this.impacts.length);
        gl.bindVertexArray(this.cloudVao.vao);
        gl.drawElements(gl.TRIANGLES, this.cloudIdxCount, this.cloudVao.idxType, 0);
        gl.disable(gl.CULL_FACE);
      }

      // 5B. Pass-Through Dual-Layer Tropospheric Cloud Deck (Safely above solid peaks, smooth orbital radius blend, 1-layer draw outside band!)
      if (isSurvey && !this.disintegrated && deckFade > 0.01 && atmoHealth01 > 0.02 && b.hasClouds) {
        const deckBaseR = (b.hasSolidSurface === false ? 1.0032 : 1.0052) + orbCloudFade * 0.0095;
        const deckGap = 0.0018;
        const deckSpan = Math.max(0.032, Math.min(0.26, surveyTotalSpan * 0.95));
        const pC = this._pCenter;
        this._deckAncRel[0] = pC[0] * deckBaseR - this.camPos[0];
        this._deckAncRel[1] = pC[1] * deckBaseR - this.camPos[1];
        this._deckAncRel[2] = pC[2] * deckBaseR - this.camPos[2];

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE); // double-sided: sunlit tops from above, soft cloud ceiling from below!
        gl.useProgram(this.progCloudDeck);
        gl.uniformMatrix4fv(this.uDeck.uVPRel, false, this.vpRelMat);
        gl.uniform1f(this.uDeck.uLogC, logC);
        gl.uniform1f(this.uDeck.uLogF, logF);
        gl.uniform3fv(this.uDeck.uAnchorRel, this._deckAncRel);
        gl.uniform3fv(this.uDeck.uPatchCenter, this._pCenter32);
        gl.uniform3fv(this.uDeck.uPatchRight, this._pRight32);
        gl.uniform3fv(this.uDeck.uPatchFwd, this._pFwd32);
        gl.uniform1f(this.uDeck.uDeckSpan, deckSpan);
        gl.uniform1f(this.uDeck.uDeckBaseR, deckBaseR);
        gl.uniform1f(this.uDeck.uLayerGap, deckGap);
        gl.uniform3fv(this.uDeck.uSunDir, this.sunDir);
        gl.uniform1f(this.uDeck.uTime, this.simTime);
        gl.uniform1f(this.uDeck.uDeckAlpha, deckFade * atmoHealth01 * bodyCloudBase);
        gl.uniform1f(this.uDeck.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uDeck.uCamAbove, smoothstepCPU(deckBaseR - 0.0004, deckBaseR + deckGap + 0.0004, shipR));
        gl.uniform1i(this.uDeck.uBodyId, bId);
        gl.uniform3fv(this.uDeck.uCloudTint, bodyCloudTint);
        gl.uniform3fv(this.uDeck.uAtmoDay, bodyAtmoDay);
        gl.uniform1f(this.uDeck.uExposure, this.camExposure);
        if (this.impacts.length > 0) {
          gl.uniform4fv(this.uDeck.uImpPos, this.impPosBuf);
          gl.uniform4fv(this.uDeck.uImpData, this.impDataBuf);
        }
        gl.uniform1i(this.uDeck.uImpCount, this.impacts.length);
        gl.bindVertexArray(this.deckVao);
        // Outside cloud deck altitude band (< 1.8 km or > 14.5 km), draw only the nearer single layer (50% less cloud fill-rate!)
        if (trueAltKm < 1.8 || trueAltKm > 14.5) {
          const halfDeck = this.deckIdxCount >> 1;
          const byteOff = shipR > deckBaseR + deckGap * 0.5 ? halfDeck * 2 : 0;
          gl.drawElements(gl.TRIANGLES, halfDeck, gl.UNSIGNED_SHORT, byteOff);
        } else {
          gl.drawElements(gl.TRIANGLES, this.deckIdxCount, gl.UNSIGNED_SHORT, 0);
        }
      }

      // 6. 3D Rayleigh Atmosphere / Solar Corona Halo (Log-depth safe: blends smoothly into orbital Survey above shipAlt > 0.35!)
      const surveyAtmoFade = isSurvey ? smoothstepCPU(0.35, 1.20, shipAlt) : 1.0;
      const atmoVis = (isHorizon || !(this.body && this.body.hasAtmo)) ? 0 : Math.max(0, atmoHealth01 * (1.0 - this.disintegrateProg * 1.8) * surveyAtmoFade);
      if (atmoVis > 0.02) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(this.progAtmo);
        gl.uniformMatrix4fv(this.uAtmo.uVP, false, this.vpMat);
        gl.uniform1f(this.uAtmo.uLogC, logC);
        gl.uniform1f(this.uAtmo.uLogF, logF);
        gl.uniform3fv(this.uAtmo.uCamPos, this.camPos);
        gl.uniform3fv(this.uAtmo.uSunDir, this.sunDir);
        gl.uniform1f(this.uAtmo.uThermal, this.showThermal ? 1.0 : 0.0);
        gl.uniform1f(this.uAtmo.uAtmoHealth, atmoVis);
        gl.uniform3fv(this.uAtmo.uAtmoDay, bodyAtmoDay);
        gl.uniform3fv(this.uAtmo.uAtmoNight, bodyAtmoNight);
        gl.uniform1f(this.uAtmo.uIsSun, this.bodyKey === 'sun' ? 1.0 : 0.0);
        gl.uniform1f(this.uAtmo.uExposure, this.camExposure);
        gl.bindVertexArray(this.atmoVao.vao);
        gl.drawElements(gl.TRIANGLES, this.atmoIdxCount, this.atmoVao.idxType, 0);
        gl.disable(gl.CULL_FACE);
      } else {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
      }

      // 7. Active 3D Physics Particles (Single-Pass Partition + Back-to-Front Depth Sort on Alpha Plumes/Shards!)
      if (this.pCount > 0) {
        if (this.particlesDirty || this.isCameraMoving()) {
          const [ex, ey, ez] = this.camPos;
          const aIdx = this.alphaIdx, aDep = this.alphaDepth;
          let alphaCount = 0;
          let addSlot = NUM_STARS + this.pCount;

          for (let i = 0; i < this.pCount; i++) {
            if (this.pKind[i] < 1.5) {
              const dx = this.pX[i] - ex, dy = this.pY[i] - ey, dz = this.pZ[i] - ez;
              aIdx[alphaCount] = i;
              aDep[alphaCount] = dx * dx + dy * dy + dz * dz;
              alphaCount++;
            } else {
              addSlot--;
              this.packParticle(addSlot, i);
            }
          }

          // Zero-allocation O(N) 256-bucket IEEE-754 float32 radix sort (back-to-front across all active alpha particles, ZERO cutoff pop!)
          if (alphaCount > 1) {
            const counts = this._sortCounts;
            const offsets = this._sortOffsets;
            const bucket = this._sortBucket;
            const u32 = this.alphaDepthU32;
            counts.fill(0);
            for (let k = 0; k < alphaCount; k++) {
              let bIdx = (u32[k] >>> 21) - 340;
              if (bIdx < 0) bIdx = 0;
              else if (bIdx > 255) bIdx = 255;
              bucket[k] = bIdx;
              counts[bIdx]++;
            }
            let acc = 0;
            for (let bIdx = 255; bIdx >= 0; bIdx--) {
              offsets[bIdx] = acc;
              acc += counts[bIdx];
            }
            for (let k = 0; k < alphaCount; k++) {
              this.packParticle(NUM_STARS + offsets[bucket[k]]++, aIdx[k]);
            }
          } else if (alphaCount === 1) {
            this.packParticle(NUM_STARS, aIdx[0]);
          }

          this._alphaCount = alphaCount;
          this._addStart = addSlot;
          this._addCount = (NUM_STARS + this.pCount) - addSlot;

          gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, NUM_STARS * 10 * 4, this.gpuParticles.subarray(NUM_STARS * 10, (NUM_STARS + this.pCount) * 10));
          this.particlesDirty = false;
        }

        gl.useProgram(this.progParticle);
        gl.uniformMatrix4fv(this.uPart.uVP, false, this.vpMat);
        gl.uniform1f(this.uPart.uLogC, logC);
        gl.uniform1f(this.uPart.uLogF, logF);
        gl.uniform1f(this.uPart.uPointScale, h * 1.15);
        const overdrawScale = this._alphaCount > 1200 ? Math.max(0.56, 1.0 - (this._alphaCount - 1200) / 3600) : 1.0;
        gl.uniform1f(this.uPart.uMaxPtScale, overdrawScale);
        gl.uniform1f(this.uPart.uTime, this.simTime);
        gl.uniform3fv(this.uPart.uSunDir, this.sunDir);
        const vmP = this.viewMat;
        const sunScrX = this.sunDir[0] * vmP[0] + this.sunDir[1] * vmP[4] + this.sunDir[2] * vmP[8];
        const sunScrY = this.sunDir[0] * vmP[1] + this.sunDir[1] * vmP[5] + this.sunDir[2] * vmP[9];
        gl.uniform2f(this.uPart.uSunScreen, sunScrX, sunScrY);
        gl.uniform1f(this.uPart.uEarthExists, earthExists);
        gl.uniform1f(this.uPart.uStarVis, 1.0);
        gl.uniform3fv(this.uPart.uCamNad, this._camNad32);
        gl.uniform3fv(this.uPart.uCamPos, this.camPos);
        gl.uniform1f(this.uPart.uTrueAltKm, isSurvey ? trueAltKm : 999.0);
        gl.uniform1f(this.uPart.uAtmoHealth, isSurvey ? atmoHealth01 : 0.0);
        gl.uniform1f(this.uPart.uCloudFog, cloudFog);
        gl.uniform3f(this.uPart.uAtmoParams, atmoAltParam, rBodyKm, scaleHNow);
        gl.uniform3fv(this.uPart.uAtmoDay, bodyAtmoDay);
        gl.uniform1f(this.uPart.uExposure, this.camExposure);
        gl.uniform1i(this.uPart.uBodyId, bId);
        gl.bindVertexArray(this.partVao);

        if (this._alphaCount > 0) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.drawArrays(gl.POINTS, NUM_STARS, this._alphaCount);
        }
        if (this._addCount > 0) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.drawArrays(gl.POINTS, this._addStart, this._addCount);
        }
      }

      gl.depthMask(true);
      gl.bindVertexArray(null);
      this.renderHUDOverlay();
      this.needsRender = false;
    }

    packParticle(slot, i) {
      const o = slot * 10;
      let fade;
      if (this.pKind[i] === 1.0) {
        // Fast real-time emergence (~1.0s in Survey slow-mo, ~0.3-0.5s in Globe!) + smooth gradual dissipation!
        const maxL = Math.max(0.25, this.pMaxLife[i]);
        const ageSim = Math.max(0, maxL - this.pLife[i]);
        const ageFrac = Math.max(0, Math.min(1, ageSim / maxL));
        const fi = Math.min(1.0, ageSim / 0.18);
        const sIn = fi * fi * (3.0 - 2.0 * fi);
        fade = sIn * Math.pow(Math.max(0, 1.0 - ageFrac), 0.72);
      } else {
        fade = Math.min(1.0, this.pLife[i] / Math.max(0.25, this.pMaxLife[i] * 0.42));
      }
      this.gpuParticles[o]     = this.pX[i];
      this.gpuParticles[o + 1] = this.pY[i];
      this.gpuParticles[o + 2] = this.pZ[i];
      if (this.pKind[i] === 0.0 && this.pTemp[i] > 800) {
        const ht = Math.min(1, (this.pTemp[i] - 800) / 3000);
        this.gpuParticles[o + 3] = 0.34 + ht * 0.66;
        this.gpuParticles[o + 4] = 0.24 + ht * 0.56;
        this.gpuParticles[o + 5] = 0.18 + ht * ht * 0.42;
      } else {
        this.gpuParticles[o + 3] = this.pR[i];
        this.gpuParticles[o + 4] = this.pG[i];
        this.gpuParticles[o + 5] = this.pB[i];
      }
      this.gpuParticles[o + 6] = this.pA[i] * fade;
      this.gpuParticles[o + 7] = this.pSize[i];
      if (this.pKind[i] === 1.0) {
        // Pack convective PyroCb thermal intensity [0..1] into fractional kind [0.60..1.40] (zero extra VBO attributes!)
        const pyroHeat = Math.max(0, Math.min(1, (this.pTemp[i] - 360) / 1250));
        this.gpuParticles[o + 8] = 0.60 + pyroHeat * 0.80;
      } else {
        this.gpuParticles[o + 8] = this.pKind[i];
      }
      this.gpuParticles[o + 9] = this.pSeed[i];
    }

    // ---- 2D HUD Overlay: 3D Sun & Optical Lens Flare + Target Reticle + Projected 3D Labels ----
    renderHUDOverlay() {
      const ctx = this.hudCtx;
      const w = this.hudCanvas.width, h = this.hudCanvas.height;
      ctx.clearRect(0, 0, w, h);

      // 0. Physically Occluded 3D Sun & Cinematic Optical Lens Flare (always visible, including Cinema Mode!)
      this.renderSunAndFlare(ctx, w, h);

      const dpr = w / Math.max(1, window.innerWidth);
      const hudHidden = document.body.classList.contains('hud-hidden');

      // 0B. Minimal Sci-Fi Cockpit Flight Reticle & Optical FX (In Cinema Mode, still draw vignette, reentry plasma, Mach ring & blast whiteout!)
      if (this.mode === 'survey') {
        this.renderSurveyHUD(ctx, w, h, dpr, hudHidden);
        return;
      }

      if (hudHidden) return;

      // 0C. 3D Orbital Survey Spawn Beacon + All Recorded Planet Impact Sites (up to 100, >= 10 mi apart!)
      if (this.surveyPickMode && !this.disintegrated) {
        // Draw interactive amber impact pins for all front-facing recorded impact points on this planet
        let hovSite = null, hovIdx = -1, hovX = 0, hovY = 0, hovR = 0;
        if (this.impactSites.length > 0) {
          for (let i = 0; i < this.impactSites.length; i++) {
            const site = this.impactSites[i];
            const dir = site.dir;
            const toCam = dir[0] * this.camPos[0] + dir[1] * this.camPos[1] + dir[2] * this.camPos[2];
            if (toCam < -0.04) continue;
            const limbFade = toCam < 0.22 ? Math.max(0.22, (toCam + 0.04) / 0.26) : 1.0;
            const surf = this.getTerrainAndCraterAt(dir[0], dir[1], dir[2]);
            const p = project3D(this.vpMat, dir[0] * surf.radius, dir[1] * surf.radius, dir[2] * surf.radius, w, h);
            if (!p || p[2] > 1.0) continue;
            const isSel = this.spawnSelectedSiteId === site.id;
            const isHov = this.spawnHoverSiteId === site.id;
            const isExitPin = !!site.isExit;
            ctx.save();
            ctx.globalAlpha = limbFade;
            const rPin = (isSel ? 9.5 : (isHov ? 8.2 : 5.8)) * dpr;
            // Subtle animated concentric drop-zone pulse ring (coral-rose for Antipodal Exit Craters, amber for Impact Craters!)
            const pPhase = (this.simTime * (isSel ? 1.15 : 0.72) + i * 0.31) % 1.0;
            const rPulse = rPin + pPhase * (isSel ? 15 : 10) * dpr;
            ctx.strokeStyle = isExitPin
              ? (isSel ? `rgba(255, 168, 198, ${((1 - pPhase) * 0.62).toFixed(3)})` : `rgba(255, 128, 168, ${((1 - pPhase) * 0.42).toFixed(3)})`)
              : (isSel ? `rgba(255, 214, 142, ${((1 - pPhase) * 0.62).toFixed(3)})` : `rgba(255, 166, 98, ${((1 - pPhase) * 0.38).toFixed(3)})`);
            ctx.lineWidth = (isSel ? 1.4 : 1.0) * dpr;
            ctx.beginPath();
            ctx.arc(p[0], p[1], rPulse, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = isExitPin
              ? (isSel ? 'rgba(255, 186, 212, 0.98)' : (isHov ? 'rgba(255, 156, 190, 0.95)' : 'rgba(255, 128, 168, 0.86)'))
              : (isSel ? 'rgba(255, 212, 138, 0.98)' : (isHov ? 'rgba(255, 192, 118, 0.95)' : 'rgba(255, 152, 86, 0.84)'));
            ctx.lineWidth = (isSel || isHov ? 1.8 : 1.25) * dpr;
            ctx.beginPath();
            ctx.arc(p[0], p[1], rPin, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = isExitPin
              ? (isSel ? '#ffe2ee' : 'rgba(255, 156, 190, 0.94)')
              : (isSel ? '#fff0d0' : 'rgba(255, 174, 108, 0.92)');
            ctx.beginPath();
            ctx.arc(p[0], p[1], (isSel ? 2.8 : 2.1) * dpr, 0, Math.PI * 2);
            ctx.fill();
            if (isHov) {
              hovSite = site; hovIdx = i; hovX = p[0]; hovY = p[1]; hovR = rPin;
            } else if (isSel || this.impactSites.length <= 16) {
              ctx.font = `600 ${Math.round(9.5 * dpr)}px ui-monospace, "SF Mono", Menlo, monospace`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = isExitPin
                ? (isSel ? 'rgba(255, 214, 232, 0.96)' : 'rgba(255, 166, 198, 0.86)')
                : (isSel ? 'rgba(255, 236, 205, 0.96)' : 'rgba(255, 198, 148, 0.78)');
              ctx.fillText(isExitPin ? `EXIT #${i + 1}` : `#${i + 1}`, p[0] + (rPin + 4 * dpr), p[1]);
            }
            ctx.restore();
          }
          // Crisp 1-line glass-backed callout beside hovered impact / exit crater pin
          if (hovSite) {
            ctx.save();
            const diamStr = hovSite.isAirburst ? 'Airburst' : `Ø ${formatDiam(hovSite.craterKm * 1000)}`;
            const hitsStr = hovSite.hits > 1 ? ` · ${hovSite.hits}×` : '';
            const kindTag = hovSite.isExit ? 'Exit Crater · ' : '';
            const callout = `#${hovIdx + 1} · ${kindTag}${diamStr} · ${hovSite.biome}${hitsStr}`;
            ctx.font = `600 ${Math.round(10 * dpr)}px ui-monospace, "SF Mono", Menlo, monospace`;
            const tw = ctx.measureText(callout).width;
            const padX = 8 * dpr, boxH = 22 * dpr, boxW = tw + padX * 2;
            let bx = hovX + hovR + 8 * dpr;
            if (bx + boxW > w - 12 * dpr) bx = hovX - hovR - 8 * dpr - boxW;
            bx = Math.max(12 * dpr, bx);
            const by = Math.max(12 * dpr, Math.min(h - boxH - 12 * dpr, hovY - boxH * 0.5));
            const rr = 7 * dpr;
            ctx.fillStyle = 'rgba(10, 17, 28, 0.88)';
            ctx.strokeStyle = 'rgba(255, 198, 140, 0.54)';
            ctx.lineWidth = 1.1 * dpr;
            ctx.beginPath();
            ctx.moveTo(bx + rr, by);
            ctx.lineTo(bx + boxW - rr, by);
            ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + rr);
            ctx.lineTo(bx + boxW, by + boxH - rr);
            ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - rr, by + boxH);
            ctx.lineTo(bx + rr, by + boxH);
            ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - rr);
            ctx.lineTo(bx, by + rr);
            ctx.quadraticCurveTo(bx, by, bx + rr, by);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255, 236, 208, 0.96)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(callout, bx + padX, by + boxH * 0.5 + 0.5 * dpr);
            ctx.restore();
          }
        }

        const rBodyKm = this.getBodyRadiusKm();
        const drawBeacon = (dir, isLocked) => {
          if (!dir) return;
          const surf = this.getTerrainAndCraterAt(dir[0], dir[1], dir[2]);
          const r0 = surf.radius;
          const rTop = r0 + Math.min(0.28, Math.max(0.06, (this.spawnAltMiles * 1.60934) / rBodyKm * 3.5));
          const pBase = project3D(this.vpMat, dir[0] * r0, dir[1] * r0, dir[2] * r0, w, h, _projOut);
          const pTop  = project3D(this.vpMat, dir[0] * rTop, dir[1] * rTop, dir[2] * rTop, w, h, _projOut2);
          if (!pBase || pBase[2] > 1.0) return;
          // Hide beacon if on far back side of Earth
          const toCam = dir[0] * this.camPos[0] + dir[1] * this.camPos[1] + dir[2] * this.camPos[2];
          if (toCam < 0.15) return;

          ctx.save();
          const pulse = isLocked ? (0.75 + 0.25 * Math.sin(this.simTime * 5.2)) : 0.55;
          if (pTop && pTop[2] <= 1.0) {
            ctx.strokeStyle = isLocked ? `rgba(130, 224, 255, ${0.82 * pulse})` : 'rgba(175, 232, 255, 0.42)';
            ctx.lineWidth = (isLocked ? 1.8 : 1.2) * dpr;
            ctx.beginPath();
            ctx.moveTo(pBase[0], pBase[1]);
            ctx.lineTo(pTop[0], pTop[1]);
            ctx.stroke();

            // Ship chevron marker at spawn altitude
            ctx.fillStyle = isLocked ? '#9ee2ff' : 'rgba(180, 232, 255, 0.65)';
            ctx.beginPath();
            ctx.arc(pTop[0], pTop[1], (isLocked ? 4.2 : 2.8) * dpr, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.strokeStyle = isLocked ? `rgba(130, 224, 255, ${0.95 * pulse})` : 'rgba(175, 232, 255, 0.52)';
          ctx.lineWidth = (isLocked ? 1.8 : 1.2) * dpr;
          ctx.beginPath();
          ctx.arc(pBase[0], pBase[1], (isLocked ? 11 + pulse * 4 : 8) * dpr, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = isLocked ? '#d6f4ff' : 'rgba(195, 238, 255, 0.72)';
          ctx.beginPath();
          ctx.arc(pBase[0], pBase[1], (isLocked ? 3.2 : 2.2) * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };
        if (this.spawnHoverDir) drawBeacon(this.spawnHoverDir, false);
        if (this.spawnBeaconDir) drawBeacon(this.spawnBeaconDir, true);
        return;
      }

      // 0D. Interactive clickable tags & hover rings for all orbiting 3D companion moons & parent planets!
      const compInfos = this.getCompanionScreenInfos(w, h, dpr);
      for (let ci = 0; ci < compInfos.length; ci++) {
        const { x: cpx, y: cpy, rPx, comp } = compInfos[ci];
        if (cpx <= 24 * dpr || cpx >= w - 24 * dpr || cpy <= 48 * dpr || cpy >= h - 48 * dpr) continue;
        const isHov = this.companionHover && this.companionHoverKey === comp.key;
        ctx.save();
        if (isHov) {
          ctx.strokeStyle = 'rgba(165, 226, 255, 0.78)';
          ctx.lineWidth = 1.45 * dpr;
          ctx.beginPath();
          ctx.arc(cpx, cpy, rPx + 4 * dpr, 0, Math.PI * 2);
          ctx.stroke();
        }
        const lblY = cpy + Math.max(18 * dpr, rPx + 6 * dpr);
        const nameTxt = comp.name.toUpperCase();
        ctx.font = `600 ${Math.round(9.0 * dpr)}px ui-monospace, "SF Mono", Menlo, monospace`;
        const tw = ctx.measureText(nameTxt).width;
        const padX = 6.5 * dpr;
        const pillH = (isHov ? 25 : 15) * dpr;
        const pillW = Math.max(tw + padX * 2, isHov ? 78 * dpr : 0);
        ctx.fillStyle = isHov ? 'rgba(6, 12, 22, 0.80)' : 'rgba(6, 12, 22, 0.52)';
        ctx.strokeStyle = isHov ? 'rgba(170, 228, 255, 0.52)' : 'rgba(195, 224, 255, 0.20)';
        ctx.lineWidth = 1.0 * dpr;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(cpx - pillW * 0.5, lblY - 2.5 * dpr, pillW, pillH, 7 * dpr);
        else ctx.rect(cpx - pillW * 0.5, lblY - 2.5 * dpr, pillW, pillH);
        ctx.fill();
        ctx.stroke();

        ctx.shadowColor = 'rgba(2, 6, 14, 0.90)';
        ctx.shadowBlur = 5 * dpr;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isHov ? 'rgba(238, 248, 255, 0.98)' : 'rgba(222, 238, 255, 0.86)';
        ctx.fillText(nameTxt, cpx, lblY);
        if (isHov) {
          ctx.font = `600 ${Math.round(7.8 * dpr)}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
          ctx.fillStyle = 'rgba(155, 224, 255, 0.94)';
          ctx.fillText('CLICK TO VISIT', cpx, lblY + 11.5 * dpr);
        }
        ctx.restore();
      }

      // 1. Live 3D Pre-Launch Trajectory Preview (Hidden during active strike so only physical plasma/smoke trail shows!)
      if (this.hoverTarget && !this.disintegrated && this.showTrails && this.projectiles.length === 0) {
        const ht = this.hoverTarget;
        const isCut = !!ht.onCut && this.mode !== 'horizon';
        const sil = this._frameSil || this.getPredictedImpactSilhouette(ht.x, ht.y, ht.z, false, null, isCut, ht.cutN || null);
        const pts = sil.pts || [];

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 194, 126, 0.78)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.setLineDash([4 * dpr, 5 * dpr]);
        ctx.beginPath();
        let started = false;
        for (let k = 0; k < pts.length; k++) {
          const pt = project3D(this.vpMat, pts[k][0], pts[k][1], pts[k][2], w, h);
          if (!pt || pt[2] > 1.0) continue;
          if (!started) { ctx.moveTo(pt[0], pt[1]); started = true; }
          else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp glowing 2D amber target crosshair right on the interior Cutaway / Slice wall point!
        if (isCut) {
          const cp = project3D(this.vpMat, ht.x, ht.y, ht.z, w, h);
          if (cp && cp[2] <= 1.0) {
            const rx = cp[0], ry = cp[1], rOuter = 11 * dpr, rInner = 4 * dpr;
            ctx.shadowColor = 'rgba(255, 148, 64, 0.85)';
            ctx.shadowBlur = 8 * dpr;
            ctx.strokeStyle = 'rgba(255, 206, 136, 0.94)';
            ctx.lineWidth = 1.45 * dpr;
            ctx.beginPath();
            ctx.arc(rx, ry, rOuter, 0, Math.PI * 2);
            ctx.moveTo(rx - rOuter - 4 * dpr, ry); ctx.lineTo(rx - rInner, ry);
            ctx.moveTo(rx + rInner, ry); ctx.lineTo(rx + rOuter + 4 * dpr, ry);
            ctx.moveTo(rx, ry - rOuter - 4 * dpr); ctx.lineTo(rx, ry - rInner);
            ctx.moveTo(rx, ry + rInner); ctx.lineTo(rx, ry + rOuter + 4 * dpr);
            ctx.stroke();
            ctx.fillStyle = '#fff0d4';
            ctx.beginPath();
            ctx.arc(rx, ry, 2.2 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // ---- Discrete, Minimal Starfield / Elite Dangerous Style Survey Avionics Overlay ----
    renderSurveyHUD(ctx, w, h, dpr, opticsOnly = false) {
      // Subtle 2-6 px canopy/viewfinder HUD parallax sway under G-loads, turns & acceleration!
      const swayPxX = (this.shipSwayYaw || 0) * 140 * dpr;
      const swayPxY = (this.shipSwayPitch || 0) * 135 * dpr;
      const cx = w * 0.5 + swayPxX, cy = h * 0.5 + swayPxY;
      const rBodyKm = this.getBodyRadiusKm();
      const rLen = Math.hypot(this.shipPos[0], this.shipPos[1], this.shipPos[2]) || 1;
      const radUp = this._lastNad;
      radUp[0] = this.shipPos[0] / rLen; radUp[1] = this.shipPos[1] / rLen; radUp[2] = this.shipPos[2] / rLen;
      const surf = this._lastSurf || this.getTerrainAndCraterAt(radUp[0], radUp[1], radUp[2]);
      const agl = Math.max(0, rLen - surf.radius);
      const aglFt = agl * rBodyKm * 3280.84;
      const isLanded = this.shipState === 'landed';

      // Exact flight attitude (pitch, roll, heading, lat/lon, vertical velocity, Sutton-Graves hull K, Mach/orbital km/s)
      const sinPitch = Math.max(-1, Math.min(1, this.shipFwd[0] * radUp[0] + this.shipFwd[1] * radUp[1] + this.shipFwd[2] * radUp[2]));
      const sinVel   = Math.max(-1, Math.min(1, this.shipVelDir[0] * radUp[0] + this.shipVelDir[1] * radUp[1] + this.shipVelDir[2] * radUp[2]));
      const pitchRad = Math.asin(sinPitch);
      const pitchDeg = (pitchRad * 180) / Math.PI;
      const rollRight = this.shipRight[0] * radUp[0] + this.shipRight[1] * radUp[1] + this.shipRight[2] * radUp[2];
      const rollUp    = this.shipUp[0] * radUp[0] + this.shipUp[1] * radUp[1] + this.shipUp[2] * radUp[2];
      const rollRad   = Math.atan2(rollRight, rollUp);
      const rollDeg   = (rollRad * 180) / Math.PI;

      let eX = -radUp[2], eY = 0, eZ = radUp[0];
      const eL = Math.hypot(eX, eZ);
      if (eL > 0.001) { eX /= eL; eZ /= eL; } else { eX = 1; eZ = 0; }
      const nX = radUp[1] * eZ - radUp[2] * eY;
      const nY = radUp[2] * eX - radUp[0] * eZ;
      const nZ = radUp[0] * eY - radUp[1] * eX;
      const hdgN = this.shipFwd[0] * nX + this.shipFwd[1] * nY + this.shipFwd[2] * nZ;
      const hdgE = this.shipFwd[0] * eX + this.shipFwd[1] * eY + this.shipFwd[2] * eZ;
      const hdgDeg = ((Math.atan2(hdgE, hdgN) * 180) / Math.PI + 360) % 360;

      const latDeg = Math.asin(Math.max(-1, Math.min(1, radUp[1]))) * (180 / Math.PI);
      const lonDeg = Math.atan2(radUp[2], radUp[0]) * (180 / Math.PI);
      const latStr = `${Math.abs(latDeg).toFixed(2)}°${latDeg >= 0 ? 'N' : 'S'}`;
      const lonStr = `${Math.abs(lonDeg).toFixed(2)}°${lonDeg >= 0 ? 'E' : 'W'}`;
      if (this.simTime - this._biomeCacheTime >= 0.125 || this.simTime < this._biomeCacheTime || this._biomeCacheBody !== this.bodyKey) {
        this._biomeCacheStr = this.getShipBiome(radUp).toUpperCase();
        this._biomeCacheTime = this.simTime;
        this._biomeCacheBody = this.bodyKey;
      }
      const biomeStr = this._biomeCacheStr;
      const bHud = this.body || SOLAR_BODIES.earth;
      const closestM = this.getClosestBodyMetrics(agl, rBodyKm);
      const highSpaceFrame = !isLanded && (closestM.curMiles > 100 || !closestM.isCurrent || bHud.kind === 'star');
      const inRingPlaneHud = !!(bHud.hasRings && (() => {
        const tR = bHud.ringTilt || 0.44;
        const ctR = Math.cos(tR), stR = Math.sin(tR);
        const ryR = this.shipPos[1] * ctR + this.shipPos[2] * stR;
        const rzR = -this.shipPos[1] * stR + this.shipPos[2] * ctR;
        const rPl = Math.hypot(this.shipPos[0], rzR);
        return Math.abs(ryR) < 0.22 && rPl > (bHud.ringInner || 1.24) - 0.18 && rPl < (bHud.ringOuter || 2.34) + 0.18;
      })());
      let spaceZoneStr;
      if (bHud.kind === 'star') {
        spaceZoneStr = closestM.miles < 50000 ? 'SOLAR CORONA' : `HELIOSPHERE · NEAREST ${closestM.name.toUpperCase()}`;
      } else if (inRingPlaneHud) {
        spaceZoneStr = `${bHud.name.toUpperCase()} RING PLANE`;
      } else if (bHud.inAsteroidBelt && closestM.curMiles > 100) {
        spaceZoneStr = `MAIN ASTEROID BELT · NEAREST ${closestM.name.toUpperCase()}`;
      } else if (!closestM.isCurrent) {
        spaceZoneStr = `APPROACHING ${closestM.name.toUpperCase()} · ${formatSpaceDistMiles(closestM.miles)}`;
      } else if (closestM.miles > 25000) {
        spaceZoneStr = `DEEP SPACE · CLOSEST ${closestM.name.toUpperCase()}`;
      } else {
        spaceZoneStr = `${closestM.miles > 2000 ? 'HIGH' : 'LOW'} ORBIT · ${bHud.name.toUpperCase()}`;
      }
      const zoneStr = this.shipBlackout ? 'MESOSPHERE · RF BLACKOUT' : (highSpaceFrame ? spaceZoneStr : `${this.shipAtmoZone} · ${biomeStr}`);

      const heat   = Number.isFinite(this.shipHeat) ? Math.max(0, Math.min(1, this.shipHeat)) : 0;
      const plasma = Number.isFinite(this.shipPlasma) ? Math.max(0, Math.min(1, this.shipPlasma)) : 0;
      const hullK  = Math.round(Number.isFinite(this.shipHullK) ? this.shipHullK : 288);
      const vFps   = isLanded ? 0 : Math.round(this.shipSpeedMph * 1.46667 * sinVel + this.shipVtolVel * rBodyKm * 3280.84);
      const vsStr  = Math.abs(vFps) >= 5280
        ? `${vFps >= 0 ? '+' : ''}${(vFps / 5280).toFixed(1)} mi/s`
        : `${vFps >= 0 ? '+' : ''}${vFps.toLocaleString()} ft/s`;

      // Physical velocity readout: Mach + Q kPa in continuum atmosphere; switches to Orbital km/s above body Karman line (or always on vacuum worlds)!
      const gHud = this.getBodyGravity();
      const vOrbKms = Math.sqrt(gHud * rBodyKm * 1e-3);
      const vEscKms = vOrbKms * Math.SQRT2;
      const karmanHud = bHud.hasAtmo ? (bHud.karmanKm || 95) : 0;
      const speedKms = this.shipSpeedMph * 0.00044704;
      let velPrimary, velSub;
      if (this.warpState && this.warpState.active) {
        velPrimary = this.shipSpeedMph >= 6706166
          ? `${(this.shipSpeedMph / 670616629).toFixed(2)} c`
          : `${speedKms < 10 ? speedKms.toFixed(2) : Math.round(speedKms).toLocaleString()} km/s`;
        velSub = 'SUPERCRUISE';
      } else if (this.shipSpeedMph >= 6706166) {
        velPrimary = `${(this.shipSpeedMph / 670616629).toFixed(3)} c`;
        velSub = 'RELATIVISTIC';
      } else if (!bHud.hasAtmo || this.shipTrueAltKm >= karmanHud || this.shipMach <= 0.001) {
        velPrimary = `${speedKms < 10 ? speedKms.toFixed(2) : speedKms.toFixed(1)} km/s`;
        if (isLanded) velSub = 'PARKED';
        else if (!bHud.hasAtmo && this.shipSpeedMph < 85 && aglFt < 1600) velSub = 'RCS HOVER';
        else if (this.shipTrueAltKm >= karmanHud || !bHud.hasAtmo) {
          velSub = speedKms >= vEscKms * 0.98 ? 'ESCAPE VEL' : (speedKms >= vOrbKms * 0.90 ? 'ORBITAL' : (bHud.hasAtmo ? 'EXOATM' : 'VACUUM RCS'));
        } else {
          velSub = 'VTOL HOVER';
        }
      } else {
        velPrimary = `M ${this.shipMach < 10 ? this.shipMach.toFixed(2) : Math.round(this.shipMach).toLocaleString()}`;
        const qKpa = this.shipQPa / 1000;
        velSub = qKpa > 12 ? `MAX-Q ${qKpa.toFixed(0)} kPa` : (this.shipMach >= 5 ? 'HYPERSONIC' : (this.shipMach >= 1.05 ? 'SUPERSONIC' : (this.shipMach >= 0.88 ? 'TRANSONIC' : 'SUBSONIC')));
      }

      // Cohesive Glassed optical ice-cyan palette shifting to warm amber on reentry & high-contrast charcoal during whiteout!
      const blastDustHud = Number.isFinite(this.shipBlastDust) ? Math.max(0, Math.min(1, this.shipBlastDust)) : 0;
      const blastFlashHud = Number.isFinite(this.shipBlastFlash) ? Math.max(0, Math.min(1, this.shipBlastFlash)) : 0;
      const whiteout = Math.max(blastDustHud, blastFlashHud);
      const isWhiteoutHud = whiteout > 0.45;
      const isBrightHud = !!bHud.isBrightWorld;
      const warm = Math.min(1, Math.max(0, (heat - 0.12) / 0.65));
      const cR = isWhiteoutHud ? Math.round(18 + warm * 120) : Math.round(188 + warm * 67);
      const cG = isWhiteoutHud ? Math.round(28 + warm * 24)  : Math.round(230 - warm * 68);
      const cB = isWhiteoutHud ? Math.round(44 - warm * 28)  : Math.round(255 - warm * 145);
      const col = (a) => `rgba(${cR}, ${cG}, ${cB}, ${Math.min(1, isBrightHud || isWhiteoutHud ? a * 1.12 : a)})`;
      const dim = (a) => isWhiteoutHud
        ? `rgba(26, 38, 54, ${Math.min(1, a * 1.18)})`
        : `rgba(222, 240, 252, ${Math.min(1, isBrightHud ? a * 1.18 : a)})`;
      const mono = (sz) => `500 ${sz * dpr}px ui-monospace, "SF Mono", Menlo, monospace`;
      const sans = (sz) => `600 ${sz * dpr}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
      const tSafe = Number.isFinite(this.simTime) ? this.simTime : 0;

      ctx.save();

      // 00. Subtle Optical IMAX Cockpit Vignette (cached CanvasGradient keyed by size + edge opacity!)
      if (!this.showThermal && whiteout < 0.35) {
        const gStress = Math.max(0, ((this.shipGLoad || 1) - 1.2) / 5.0);
        const mStress = Math.min(0.5, (this.shipMach || 0) / 10.0);
        const vigEdge = Math.min(0.24, 0.14 + Math.min(1.0, gStress + mStress) * 0.10);
        const vigKey = `${w}x${h}x${Math.round(vigEdge * 100)}`;
        if (this._vigKey !== vigKey || !this._vigGrad) {
          const vRad = Math.hypot(w * 0.5, h * 0.5) * 1.06;
          const vGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, vRad * 0.42, w * 0.5, h * 0.5, vRad);
          vGrad.addColorStop(0.0, 'rgba(3, 6, 12, 0)');
          vGrad.addColorStop(0.68, `rgba(3, 6, 12, ${(vigEdge * 0.28).toFixed(3)})`);
          vGrad.addColorStop(1.0, `rgba(2, 4, 9, ${vigEdge.toFixed(3)})`);
          this._vigGrad = vGrad;
          this._vigKey = vigKey;
        }
        ctx.fillStyle = this._vigGrad;
        ctx.fillRect(0, 0, w, h);
      }

      // 0A. Sutton-Graves Reentry Plasma Sheath (Violet-Magenta N2+/O2+ Ionization Rim + Incandescent Amber Glow!)
      if (heat > 0.01 || plasma > 0.01) {
        const maxR = Math.hypot(cx, cy);
        const innerR = maxR * (0.94 - heat * 0.44);
        const pulse = 0.92 + 0.08 * Math.sin(tSafe * 19.0) + 0.04 * Math.cos(tSafe * 31.0);

        ctx.save();
        const baseGrad = ctx.createRadialGradient(cx, cy, Math.max(1, innerR), cx, cy, maxR * 1.06);
        baseGrad.addColorStop(0.00, 'rgba(140, 38, 195, 0)');
        if (plasma > 0.05) {
          baseGrad.addColorStop(0.32, `rgba(175, 65, 240, ${(0.11 * plasma * pulse).toFixed(4)})`);
        } else {
          baseGrad.addColorStop(0.40, `rgba(210, 42, 8, ${(0.09 * heat * pulse).toFixed(4)})`);
        }
        baseGrad.addColorStop(0.74, `rgba(235, 68, 12, ${(0.24 * heat * pulse).toFixed(4)})`);
        baseGrad.addColorStop(0.92, `rgba(255, 118, 28, ${(0.38 * heat * pulse).toFixed(4)})`);
        baseGrad.addColorStop(1.00, `rgba(255, 192, 72, ${(0.48 * Math.pow(heat, 1.1) * pulse).toFixed(4)})`);
        ctx.fillStyle = baseGrad;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2 + Math.sin(tSafe * 2.8 + i * 1.7) * 0.14;
          const reach = maxR * (0.98 - heat * (0.18 + 0.14 * (0.5 + 0.5 * Math.sin(tSafe * 10.5 + i * 2.3))));
          const px = cx + Math.cos(ang) * maxR * 0.98;
          const py = cy + Math.sin(ang) * maxR * 0.98;
          const rad = (maxR - reach) * 1.15 + 58 * dpr;
          const lg = ctx.createRadialGradient(px, py, 0, px, py, rad);
          lg.addColorStop(0.00, `rgba(255, 182, 68, ${(0.18 * heat * pulse).toFixed(4)})`);
          lg.addColorStop(0.45, plasma > 0.25 ? `rgba(215, 78, 165, ${(0.12 * plasma * pulse).toFixed(4)})` : `rgba(255, 76, 14, ${(0.11 * heat * pulse).toFixed(4)})`);
          lg.addColorStop(1.00, 'rgba(180, 20, 4, 0)');
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 0B. Prandtl-Glauert Transonic Mach 1 Vapor Shock Ring!
      if (this.shipMachFlash > 0.02) {
        const mf = this.shipMachFlash;
        const ringR = (115 + (1 - mf) * 260) * dpr;
        ctx.save();
        ctx.strokeStyle = `rgba(225, 245, 255, ${(mf * 0.42).toFixed(3)})`;
        ctx.lineWidth = (18 * mf + 2) * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 0B2. Subtle Bottom-Canopy Surface Repulsor Shimmer on low-altitude terrain deflection (zero screen obstruction!)
      if (this.shipRepulsorFlash > 0.02) {
        const rf = this.shipRepulsorFlash;
        const bh = Math.round((22 + rf * 24) * dpr);
        const rg = ctx.createLinearGradient(0, h, 0, h - bh);
        rg.addColorStop(0.0, `rgba(255, 190, 112, ${(rf * 0.36).toFixed(3)})`);
        rg.addColorStop(0.55, `rgba(128, 224, 255, ${(rf * 0.16).toFixed(3)})`);
        rg.addColorStop(1.0, 'rgba(128, 224, 255, 0)');
        ctx.save();
        ctx.fillStyle = rg;
        ctx.fillRect(0, h - bh, w, bh);
        ctx.restore();
      }

      // 0C. 3D Depth-Parallax Supercruise & Dynamic-Pressure Slipstream Particle Field (Zero-GC 64-particle pool!)
      const ws = this.warpState;
      const warpStreak = (ws && ws.active) ? ws.streakAmt : 0;
      const inAirStreak = bHud.hasAtmo && this.shipQPa > 4500 && this.shipSpeedMph > 220;
      if (inAirStreak || this.shipSpeedMph > 250000 || warpStreak > 0.02) {
        const baseStr = inAirStreak
          ? Math.min(0.75, Math.log10(this.shipSpeedMph / 450) * 0.28 + this.shipCloudFog * 0.35)
          : (this.shipSpeedMph > 250000 ? Math.min(1, Math.log10(this.shipSpeedMph / 250000) / 2.6) : 0);
        const strAmt = Math.max(baseStr, warpStreak);
        const pDt = Math.max(0.004, Math.min(0.05, this._warpPartLastT > 0 ? (tSafe - this._warpPartLastT) : 0.016));
        this._warpPartLastT = tSafe;
        const focal = Math.min(w, h) * 0.56;
        const zVel = warpStreak > 0.04 ? (1.4 + warpStreak * 3.8) : (0.95 + strAmt * 2.1);
        const tailZ = warpStreak > 0.04 ? (0.14 + warpStreak * 0.42) : (0.045 + strAmt * 0.16);
        const shiftX = -(this.shipYawRate || 0) * pDt * 0.45;
        const shiftY = (this.shipPitchRate || 0) * pDt * 0.45;
        const activeN = warpStreak > 0.04 ? 64 : Math.max(18, Math.round(20 + strAmt * 36));
        const parts = this._warpParts;

        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < activeN; i++) {
          const pt = parts[i];
          if (!this.paused) {
            pt.z -= pDt * zVel * (0.72 + pt.sz * 0.45);
            pt.x += shiftX;
            pt.y += shiftY;
            if (pt.z < 0.08 || Math.abs(pt.x) > 1.85 || Math.abs(pt.y) > 1.85) {
              let nx = (Math.random() * 2 - 1) * 1.55;
              let ny = (Math.random() * 2 - 1) * 1.55;
              if (Math.hypot(nx, ny) < 0.22) nx += (nx >= 0 ? 0.26 : -0.26);
              pt.x = nx; pt.y = ny; pt.z = 1.65 + Math.random() * 0.45;
            }
          }
          const invZ1 = 1.0 / pt.z;
          const invZ2 = 1.0 / (pt.z + tailZ * pt.sz);
          const x1 = cx + pt.x * invZ1 * focal;
          const y1 = cy + pt.y * invZ1 * focal;
          const x2 = cx + pt.x * invZ2 * focal;
          const y2 = cy + pt.y * invZ2 * focal;
          // Keep central reticle zone whisper-clear
          const rHead = Math.hypot(x1 - cx, y1 - cy);
          if (rHead < 44 * dpr) continue;
          if ((x1 < -30 && x2 < -30) || (x1 > w + 30 && x2 > w + 30) || (y1 < -30 && y2 < -30) || (y1 > h + 30 && y2 > h + 30)) continue;
          const depthFade = Math.min(1.0, (2.0 - pt.z) / 0.85) * Math.min(1.0, (pt.z - 0.08) / 0.14);
          const centerFade = Math.min(1.0, (rHead - 44 * dpr) / (68 * dpr));
          const peakA = Math.min(0.42, (warpStreak > 0.04 ? 0.36 : 0.20) * strAmt * depthFade * centerFade * pt.sz);
          if (peakA < 0.012) continue;

          // Subtle Doppler tint: cool ice-blue/white in supercruise, warm amber-gold in heated atmosphere
          let pr = 176, pg = 224, pb = 255;
          if (heat > 0.30 && warpStreak < 0.15) {
            pr = 255; pg = 216; pb = 166;
          } else if (pt.tint > 0.72) {
            pr = 236; pg = 247; pb = 255;
          } else if (pt.tint < 0.22 && warpStreak > 0.10) {
            pr = 148; pg = 208; pb = 255;
          }

          // Zero-GC 2-segment tapered streak (replaces 64 per-frame createLinearGradient allocations!)
          const lw = Math.min(2.0 * dpr, Math.max(0.65 * dpr, (0.55 + invZ1 * 0.22) * pt.sz * dpr));
          const xm = x2 + (x1 - x2) * 0.55;
          const ym = y2 + (y1 - y2) * 0.55;
          ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, ${(peakA * 0.34).toFixed(3)})`;
          ctx.lineWidth = lw * 0.72;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(xm, ym);
          ctx.stroke();

          ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, ${peakA.toFixed(3)})`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(xm, ym);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Tiny crisp pinpoint mote at leading head (gives particle depth rather than flat lines!)
          if (warpStreak < 0.45 && pt.z < 1.35) {
            ctx.fillStyle = `rgba(${pr}, ${pg}, ${pb}, ${(peakA * 0.95).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x1, y1, lw * 0.72, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else {
        this._warpPartLastT = tSafe;
      }
      // Subtle relativistic blueshift shimmer at midpoint of supercruise swap (zero hard cut!)
      if (ws && ws.flash > 0.005) {
        ctx.save();
        const wg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(w, h) * 0.68);
        wg.addColorStop(0.0, `rgba(215, 242, 255, ${(ws.flash * 0.45).toFixed(3)})`);
        wg.addColorStop(0.55, `rgba(128, 198, 255, ${(ws.flash * 0.22).toFixed(3)})`);
        wg.addColorStop(1.0, 'rgba(60, 130, 235, 0)');
        ctx.fillStyle = wg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // 0D. Engulfing Impact Pyroclastic Cloud Whiteout + Blinding Thermal Flash (clears slowly or as you fly out!)
      const blastDust = Number.isFinite(this.shipBlastDust) ? Math.max(0, Math.min(1, this.shipBlastDust)) : 0;
      const blastFlash = Number.isFinite(this.shipBlastFlash) ? Math.max(0, Math.min(1, this.shipBlastFlash)) : 0;
      if (blastDust > 0.01) {
        ctx.save();
        // Thick swirling sunlit vapor/ash whiteout blanket across the canopy
        const veilA = Math.min(0.95, Math.pow(blastDust, 0.75) * 0.94);
        const cg = ctx.createRadialGradient(
          cx + Math.sin(tSafe * 0.55) * w * 0.12,
          cy + Math.cos(tSafe * 0.42) * h * 0.10,
          w * 0.05, cx, cy, Math.hypot(w, h) * 0.65
        );
        cg.addColorStop(0.0, `rgba(246, 244, 238, ${(veilA * 0.96).toFixed(3)})`);
        cg.addColorStop(0.55, `rgba(226, 224, 218, ${(veilA * 0.90).toFixed(3)})`);
        cg.addColorStop(1.0, `rgba(198, 202, 208, ${(veilA * 0.84).toFixed(3)})`);
        ctx.fillStyle = cg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if (blastFlash > 0.01) {
        ctx.save();
        const flA = Math.min(0.96, blastFlash * 0.96);
        const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(w, h) * 0.75);
        fg.addColorStop(0.0, `rgba(255, 254, 246, ${flA.toFixed(3)})`);
        fg.addColorStop(0.6, `rgba(255, 244, 214, ${(flA * 0.88).toFixed(3)})`);
        fg.addColorStop(1.0, `rgba(255, 222, 168, ${(flA * 0.72).toFixed(3)})`);
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      if (opticsOnly) {
        ctx.restore();
        return;
      }

      // Keep ctx.shadowBlur = 0 across all hairline vector strokes (saves 30-50 Gaussian blur passes/frame at 60 FPS!)
      // Use a tiny scoped shadow helper strictly for primary text readouts so avionics stay razor-sharp over bright worlds & clouds.
      const setTextShadow = (on) => {
        if (!on) { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; return; }
        if (isWhiteoutHud) {
          ctx.shadowColor = 'rgba(255, 255, 255, 0.72)';
          ctx.shadowBlur = 2.5 * dpr;
        } else if (isBrightHud) {
          ctx.shadowColor = 'rgba(4, 8, 16, 0.92)';
          ctx.shadowBlur = 4.5 * dpr;
        } else {
          ctx.shadowColor = 'rgba(4, 10, 18, 0.80)';
          ctx.shadowBlur = 3.2 * dpr;
        }
      };
      ctx.shadowBlur = 0;

      // 1. TOP-CENTER STARFIELD COMPASS TAPE + HEADING + COORDS + ATMOSPHERIC ZONE
      const cssW = w / dpr;
      const isNarrowHud = cssW <= 680;
      const isCompactHud = cssW <= 430;
      const tapeY = (isCompactHud ? 34 : (isNarrowHud ? 30 : 26)) * dpr;
      const tapeHalfW = Math.min(w * (isNarrowHud ? 0.28 : 0.22), (isNarrowHud ? 138 : 148) * dpr);
      const pxPerDeg = 2.6 * dpr;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - tapeHalfW, tapeY - 12 * dpr, tapeHalfW * 2, 28 * dpr);
      ctx.clip();

      ctx.strokeStyle = col(0.28);
      ctx.lineWidth = 1.0 * dpr;
      ctx.beginPath();
      ctx.moveTo(cx - tapeHalfW, tapeY + 6 * dpr);
      ctx.lineTo(cx + tapeHalfW, tapeY + 6 * dpr);
      ctx.stroke();

      ctx.font = mono(8.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const baseTick = Math.floor(hdgDeg / 15) * 15;
      const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      for (let off = -75; off <= 75; off += 15) {
        const dTick = ((baseTick + off) % 360 + 360) % 360;
        let diff = dTick - hdgDeg;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        const tx = cx + diff * pxPerDeg;
        const edgeFade = Math.max(0, 1 - Math.abs(tx - cx) / tapeHalfW);
        const isCard = dTick % 45 === 0;
        ctx.strokeStyle = col((isCard ? 0.60 : 0.30) * edgeFade);
        ctx.beginPath();
        ctx.moveTo(tx, tapeY + 6 * dpr);
        ctx.lineTo(tx, tapeY + (isCard ? -2 : 2) * dpr);
        ctx.stroke();
        if (dTick % 30 === 0 || isCard) {
          ctx.fillStyle = col((isCard ? 0.85 : 0.50) * edgeFade);
          ctx.fillText(cardinals[dTick] || String(dTick).padStart(3, '0'), tx, tapeY - 2 * dpr);
        }
      }
      ctx.restore();

      ctx.fillStyle = col(0.90);
      ctx.beginPath();
      ctx.moveTo(cx, tapeY + 7 * dpr);
      ctx.lineTo(cx - 3.5 * dpr, tapeY + 12 * dpr);
      ctx.lineTo(cx + 3.5 * dpr, tapeY + 12 * dpr);
      ctx.closePath();
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setTextShadow(true);
      ctx.font = mono(10);
      ctx.fillStyle = col(0.92);
      const topLineStr = highSpaceFrame
        ? `${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°  ·  ${closestM.name.toUpperCase()}  ${formatSpaceDistMiles(closestM.miles)}`
        : `${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°  ·  ${latStr}  ${lonStr}`;
      ctx.fillText(topLineStr, cx, tapeY + 15 * dpr);
      ctx.font = sans(8.5);
      ctx.fillStyle = this.shipBlackout ? 'rgba(255, 130, 90, 0.92)' : dim(0.68);
      ctx.fillText(zoneStr, cx, tapeY + 29 * dpr);
      setTextShadow(false);

      // 2. GRAVITY-ALIGNED ARTIFICIAL HORIZON & PITCH LADDER (Fades out smoothly above 100 mi into clean deep-space framing!)
      const horizonVis = bHud.kind === 'star' ? 0.0 : (1.0 - smoothstepCPU(100, 360, closestM.curMiles));
      if (horizonVis > 0.02) {
        ctx.save();
        ctx.globalAlpha = horizonVis;
        ctx.translate(cx, cy);
        ctx.rotate(-rollRad);
        const pxPerRad = h * 0.44;
        const horizonY = pitchRad * pxPerRad;
        ctx.beginPath();
        ctx.arc(0, 0, 118 * dpr, 0, Math.PI * 2);
        ctx.clip();

        ctx.strokeStyle = col(0.36);
        ctx.lineWidth = 1.1 * dpr;
        ctx.beginPath();
        ctx.moveTo(-76 * dpr, horizonY); ctx.lineTo(-24 * dpr, horizonY);
        ctx.moveTo(24 * dpr, horizonY);  ctx.lineTo(76 * dpr, horizonY);
        ctx.stroke();

        ctx.strokeStyle = col(0.20);
        ctx.lineWidth = 1.0 * dpr;
        for (let deg = -60; deg <= 60; deg += 15) {
          if (deg === 0) continue;
          const py = horizonY - ((deg * Math.PI) / 180) * pxPerRad;
          if (Math.abs(py) > 116 * dpr) continue;
          const hw = (deg % 30 === 0 ? 30 : 18) * dpr;
          ctx.beginPath();
          ctx.moveTo(-hw, py); ctx.lineTo(-14 * dpr, py);
          ctx.moveTo(14 * dpr, py); ctx.lineTo(hw, py);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. ELITE DANGEROUS / STARFIELD CURVED FLANKING TELEMETRY ARCS
      const arcR = isCompactHud ? Math.min(w * 0.205, 160 * dpr) : Math.min(w * 0.24, 178 * dpr);
      const arcSpan = 0.50;
      const valFontSz = isCompactHud ? 12 : 13;
      const subFontSz = isCompactHud ? 8.2 : 9;
      const lblFontSz = isCompactHud ? 7.5 : 8;

      // Left Arc: Altitude / RADALT (<= 100 mi) -> Reframed Orbital / Closest Body Distance (> 100 mi!)
      ctx.strokeStyle = col(0.28);
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, Math.PI - arcSpan, Math.PI + arcSpan);
      ctx.stroke();

      // Low-Altitude RADALT Ground-Proximity Bar (< 1,500 ft AGL)
      const showRadAlt = !highSpaceFrame && aglFt < 1500 && !this.disintegrated;
      if (showRadAlt) {
        const altFrac = Math.max(0.02, Math.min(1, aglFt / 1500));
        ctx.strokeStyle = isLanded ? 'rgba(128, 240, 190, 0.82)' : (aglFt < 150 && vFps < -26 ? 'rgba(255, 118, 86, 0.90)' : col(0.68));
        ctx.lineWidth = 2.6 * dpr;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, arcR + 4.5 * dpr, Math.PI - arcSpan, Math.PI - arcSpan + altFrac * (arcSpan * 2), false);
        ctx.stroke();
        ctx.lineCap = 'butt';
      }

      const lx = cx - arcR - (isCompactHud ? 10 : 14) * dpr;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      setTextShadow(true);
      ctx.font = sans(lblFontSz);
      ctx.fillStyle = dim(0.62);
      const altHeader = highSpaceFrame
        ? (closestM.isStar ? 'CORONA · SUN' : (!closestM.isCurrent ? `CLOSEST · ${closestM.name.toUpperCase()}` : (closestM.miles >= 25000 ? `DIST · ${closestM.name.toUpperCase()}` : `ORBIT · ${closestM.name.toUpperCase()}`)))
        : (showRadAlt ? 'RADALT' : 'ALTITUDE');
      ctx.fillText(altHeader, lx, cy - 28 * dpr);
      ctx.font = mono(valFontSz);
      ctx.fillStyle = isLanded ? 'rgba(148, 245, 200, 0.96)' : col(0.96);
      const altDisplayVal = highSpaceFrame ? formatSpaceDistMiles(closestM.miles) : formatAltitude(agl, isLanded, rBodyKm);
      ctx.fillText(altDisplayVal, lx, cy - 12 * dpr);

      const isSolidHud = bHud.hasSolidSurface !== false;
      const safeSinkHud = 32 / Math.sqrt(Math.max(0.25, gHud / G_SURFACE));
      const sinkWarn = isSolidHud && showRadAlt && !isLanded && aglFt < 400 && vFps < -safeSinkHud;
      ctx.font = mono(subFontSz);
      ctx.fillStyle = sinkWarn ? 'rgba(255, 128, 92, 0.96)' : dim(0.72);
      if (highSpaceFrame) {
        const radKms = speedKms * sinVel;
        const radStr = Math.abs(radKms) < 0.05 ? 'RAD 0.0 km/s' : `RAD ${radKms >= 0 ? '+' : ''}${Math.abs(radKms) < 10 ? radKms.toFixed(1) : Math.round(radKms)} km/s`;
        ctx.fillText(radStr, lx, cy + 4 * dpr);
      } else {
        ctx.fillText(`V/S ${vsStr}`, lx, cy + 4 * dpr);
      }

      // Flight State / Landing Envelope Tag (or Orbital Region tag above 100 mi!)
      let stateTag = highSpaceFrame
        ? (inRingPlaneHud ? 'RING FIELD' : (bHud.inAsteroidBelt ? 'BELT FIELD' : (!closestM.isCurrent ? `SOI · ${closestM.name.toUpperCase()}` : '')))
        : (this.shipState === 'landed' ? 'LANDED · GEAR'
          : this.shipState === 'takeoff' ? 'TAKEOFF'
          : this.shipFlareActive ? 'AUTO FLARE'
          : this.shipState === 'hover' ? (!bHud.hasAtmo ? 'RCS HOVER' : 'VTOL HOVER')
          : (this.shipTerrainWarn || sinkWarn ? 'PULL UP' : (isSolidHud && showRadAlt && this.shipSpeedMph < 160 && Math.abs(rollDeg) < 22 ? 'LAND OK' : '')));
      if (stateTag) {
        ctx.font = sans(lblFontSz);
        ctx.fillStyle = (this.shipTerrainWarn || sinkWarn) ? 'rgba(255, 118, 86, 0.96)' : (stateTag === 'LAND OK' || stateTag === 'AUTO FLARE' || isLanded ? 'rgba(138, 242, 195, 0.94)' : col(0.82));
        ctx.fillText(stateTag, lx, cy + 18 * dpr);
      }

      ctx.font = mono(subFontSz);
      ctx.fillStyle = dim(0.66);
      ctx.fillText(`PCH ${pitchDeg >= 0 ? '+' : ''}${pitchDeg.toFixed(1)}°`, lx, cy + 34 * dpr);
      ctx.fillText(`BNK ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°`, lx, cy + 47 * dpr);
      setTextShadow(false);

      // Right Arc: Sutton-Graves Hull Heat Gauge & Physical Velocity / Mach / Orbital km/s
      ctx.strokeStyle = col(0.28);
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, -arcSpan, arcSpan);
      ctx.stroke();

      const heatFill = Math.max(0.06, Math.min(1, heat * 0.92 + 0.08));
      ctx.strokeStyle = heat > 0.55 ? 'rgba(255, 118, 56, 0.90)' : (plasma > 0.15 ? 'rgba(215, 112, 255, 0.85)' : (heat > 0.16 ? 'rgba(255, 185, 96, 0.80)' : col(0.62)));
      ctx.lineWidth = 2.6 * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, arcR + 4.5 * dpr, arcSpan, arcSpan - heatFill * (arcSpan * 2), true);
      ctx.stroke();
      ctx.lineCap = 'butt';

      const rx = cx + arcR + (isCompactHud ? 10 : 14) * dpr;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      setTextShadow(true);
      ctx.font = sans(lblFontSz);
      ctx.fillStyle = dim(0.62);
      ctx.fillText('HULL HEAT', rx, cy - 28 * dpr);
      ctx.font = mono(valFontSz);
      ctx.fillStyle = heat > 0.55 ? 'rgba(255, 138, 82, 0.96)' : col(0.96);
      ctx.fillText(`${hullK.toLocaleString()} K`, rx, cy - 12 * dpr);
      ctx.font = mono(subFontSz);
      ctx.fillStyle = this.shipBlackout ? 'rgba(255, 138, 92, 0.95)' : dim(0.72);
      ctx.fillText(this.shipBlackout ? 'RF BLACKOUT' : (heat > 0.55 ? 'PEAK HEATING' : (heat > 0.16 ? 'HEATING' : 'NOMINAL')), rx, cy + 4 * dpr);

      ctx.font = sans(lblFontSz);
      ctx.fillStyle = dim(0.56);
      ctx.fillText(velSub, rx, cy + 26 * dpr);
      ctx.font = mono(isCompactHud ? 9.5 : 10);
      ctx.fillStyle = col(0.92);
      ctx.fillText(velPrimary, rx, cy + 40 * dpr);
      setTextShadow(false);

      // 4. CENTRAL BORESIGHT CHEVRON + TRUE FLIGHT PATH MARKER (-o- Prograde Vector!)
      ctx.strokeStyle = col(0.84);
      ctx.lineWidth = 1.25 * dpr;
      ctx.beginPath();
      ctx.moveTo(cx - 16 * dpr, cy); ctx.lineTo(cx - 5.5 * dpr, cy);
      ctx.lineTo(cx, cy + 4.5 * dpr); ctx.lineTo(cx + 5.5 * dpr, cy);
      ctx.lineTo(cx + 16 * dpr, cy);
      ctx.stroke();

      if (!isLanded && this.shipSpeedMph > 15) {
        const fpm = project3D(this.vpRelMat, this.shipVelDir[0], this.shipVelDir[1], this.shipVelDir[2], w, h);
        if (fpm && fpm[2] <= 1.0) {
          let fx = fpm[0], fy = fpm[1];
          const fdx = fx - cx, fdy = fy - cy, fd = Math.hypot(fdx, fdy);
          const maxOff = 98 * dpr;
          if (fd > maxOff) { fx = cx + (fdx / fd) * maxOff; fy = cy + (fdy / fd) * maxOff; }
          ctx.strokeStyle = col(0.78);
          ctx.lineWidth = 1.15 * dpr;
          ctx.beginPath();
          ctx.arc(fx, fy, 4.2 * dpr, 0, Math.PI * 2);
          ctx.moveTo(fx - 10 * dpr, fy); ctx.lineTo(fx - 4.2 * dpr, fy);
          ctx.moveTo(fx + 4.2 * dpr, fy); ctx.lineTo(fx + 10 * dpr, fy);
          ctx.moveTo(fx, fy - 4.2 * dpr); ctx.lineTo(fx, fy - 8 * dpr);
          ctx.stroke();
        }
      }

      // 4B. Whisper-Minimal Virtual Drag-Steer Tether (Anchored to swayed boresight (cx, cy)!)
      if (this.shipSteerDrag.active && !this.paused && !(ws && ws.active)) {
        const tx = cx + this.shipSteerDrag.dx * 88 * dpr;
        const ty = cy + this.shipSteerDrag.dy * 88 * dpr;
        ctx.save();
        ctx.strokeStyle = col(0.24);
        ctx.lineWidth = 1.0 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, 14 * dpr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = col(0.46);
        ctx.lineWidth = 1.15 * dpr;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = col(0.84);
        ctx.beginPath();
        ctx.arc(tx, ty, 3.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. DIEGETIC TAKEOFF PROMPT WHEN PARKED ON THE SURFACE
      if (isLanded) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9.5);
        ctx.fillStyle = 'rgba(170, 245, 215, 0.92)';
        ctx.fillText('PRESS [SPACE] OR CLICK TAKEOFF', cx, cy + 48 * dpr);
        setTextShadow(false);
      }

      // 5A. Subtle Amber Diamond HUD Waypoints for Nearby Recorded Impact Craters (< 50 km when below 200 km alt!)
      if (!this.disintegrated && !(ws && ws.active) && this.impactSites.length > 0 && this.shipTrueAltKm < 200) {
        ctx.save();
        ctx.font = mono(8.2);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        for (let si = 0; si < this.impactSites.length; si++) {
          const site = this.impactSites[si];
          const sd = site.dir;
          const ch = Math.hypot(radUp[0] - sd[0], radUp[1] - sd[1], radUp[2] - sd[2]);
          const distKm = 2.0 * Math.asin(Math.min(1, ch * 0.5)) * rBodyKm;
          if (distKm >= 50.0) continue;
          const cR = this.getTerrainAndCraterAt(sd[0], sd[1], sd[2]).radius;
          const rxC = sd[0] * cR - this.camPos[0];
          const ryC = sd[1] * cR - this.camPos[1];
          const rzC = sd[2] * cR - this.camPos[2];
          const sp = project3D(this.vpRelMat, rxC, ryC, rzC, w, h, _projOut);
          if (!sp || sp[2] > 1.0) continue;
          if (sp[0] < 32 * dpr || sp[0] > w - 32 * dpr || sp[1] < 48 * dpr || sp[1] > h - 64 * dpr) continue;
          const fade = Math.max(0.28, 0.84 * (1.0 - distKm / 50.0));
          ctx.globalAlpha = fade;
          const ds = 4.2 * dpr;
          const isExitW = !!site.isExit;
          ctx.strokeStyle = isExitW ? 'rgba(255, 154, 190, 0.96)' : 'rgba(255, 190, 122, 0.96)';
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath();
          ctx.moveTo(sp[0], sp[1] - ds); ctx.lineTo(sp[0] + ds, sp[1]);
          ctx.lineTo(sp[0], sp[1] + ds); ctx.lineTo(sp[0] - ds, sp[1]);
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = isExitW ? 'rgba(255, 196, 218, 0.96)' : 'rgba(255, 214, 165, 0.94)';
          const distStr = distKm < 1.0 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`;
          ctx.fillText(`${isExitW ? 'EXIT #' : '#'}${si + 1} · ${distStr}`, sp[0] + (ds + 5 * dpr), sp[1]);
        }
        ctx.restore();
      }

      // 5B. Minimal 3D Solar System Nav Beacons in Space (Only when showPlanetTags || warpLockEnabled, or active warp destination!)
      const shipAltHud = Math.max(0, rLen - 1.0);
      const showAnyTags = this.showPlanetTags || this.warpLockEnabled;
      const showWarpDestTag = !!(ws && ws.active && !ws.swapped);
      if (!isLanded && (showAnyTags || showWarpDestTag) && shipAltHud > 0.06) {
        const navAlpha = Math.min(1.0, (shipAltHud - 0.06) / 0.16);
        const beacons = this.getSolarNavBeacons();
        ctx.save();
        ctx.font = mono(8.5);
        ctx.textBaseline = 'middle';
        for (let bi = 0; bi < beacons.length; bi++) {
          const bc = beacons[bi];
          if (ws && ws.active && bc.key !== ws.toKey) continue;
          const bp = project3D(this.vpRelMat, bc.dir[0] * 10, bc.dir[1] * 10, bc.dir[2] * 10, w, h);
          if (!bp || bp[2] > 1.0) continue;
          if (bp[0] < 36 * dpr || bp[0] > w - 36 * dpr || bp[1] < 54 * dpr || bp[1] > h - 64 * dpr) continue;
          const align = this.shipFwd[0] * bc.dir[0] + this.shipFwd[1] * bc.dir[1] + this.shipFwd[2] * bc.dir[2];
          const isLocking = this.warpLockEnabled && this.shipWarpLockKey === bc.key && this.shipWarpLockTimer > 0.02;
          const lockPct = isLocking ? Math.min(100, Math.round((this.shipWarpLockTimer / 1.15) * 100)) : 0;
          const alignedNav = align > 0.96;
          ctx.globalAlpha = navAlpha * (isLocking || showWarpDestTag ? 0.98 : (alignedNav ? 0.88 : 0.56));
          ctx.strokeStyle = bc.color;
          ctx.lineWidth = (isLocking || showWarpDestTag ? 1.65 : (alignedNav ? 1.35 : 1.0)) * dpr;
          const ds = (isLocking || showWarpDestTag ? 6.2 : (alignedNav ? 5.0 : 3.8)) * dpr;
          ctx.beginPath();
          ctx.moveTo(bp[0], bp[1] - ds); ctx.lineTo(bp[0] + ds, bp[1]);
          ctx.lineTo(bp[0], bp[1] + ds); ctx.lineTo(bp[0] - ds, bp[1]);
          ctx.closePath();
          ctx.stroke();
          if (isLocking) {
            ctx.beginPath();
            ctx.arc(bp[0], bp[1], ds + 4.5 * dpr, -Math.PI * 0.5, -Math.PI * 0.5 + (lockPct / 100) * Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = bc.color;
          ctx.textAlign = 'left';
          const distStr = bc.auDist < 0.01 ? '0.003 AU' : `${bc.auDist.toFixed(bc.auDist < 2 ? 2 : 1)} AU`;
          const labelStr = isLocking
            ? `WARP LOCK · ${bc.name.toUpperCase()} ${lockPct}%`
            : (this.warpLockEnabled && alignedNav && this.shipSpeedMph <= 65000 && shipAltHud > 0.35
              ? `${bc.name.toUpperCase()} · ACCEL > 65k MPH`
              : `${bc.name.toUpperCase()} · ${distStr}`);
          ctx.fillText(labelStr, bp[0] + (ds + 7 * dpr), bp[1]);
        }
        ctx.restore();
      }

      // 6. EXACT 3D DOTTED STRIKE ENTRY LINE (Hidden during active strike or countdown!)
      if (!this.disintegrated && this.showTrails && this.projectiles.length === 0 && this.surveyStrikeState !== 'countdown') {
        const lineTgt = this.lockedStrikeTarget || (this.surveyStrikeState === 'targeting' && !this.shipSteerDrag.active ? this.surveyAimTarget : null);
        if (lineTgt) {
          const sil = this._frameSil || this.getPredictedImpactSilhouette(lineTgt.x, lineTgt.y, lineTgt.z, true, lineTgt.rightRef || this.shipRight);
          const pts = sil.pts;
          if (pts && pts.length > 1) {
            ctx.save();
            ctx.strokeStyle = this.lockedStrikeTarget ? 'rgba(255, 200, 132, 0.85)' : 'rgba(255, 190, 125, 0.54)';
            ctx.lineWidth = (this.lockedStrikeTarget ? 1.65 : 1.25) * dpr;
            ctx.setLineDash([4 * dpr, 5 * dpr]);
            ctx.beginPath();
            let started = false;
            for (let k = 0; k < pts.length; k++) {
              const pt = project3D(this.vpMat, pts[k][0], pts[k][1], pts[k][2], w, h);
              if (!pt || pt[2] > 1.0) continue;
              if (!started) { ctx.moveTo(pt[0], pt[1]); started = true; }
              else ctx.lineTo(pt[0], pt[1]);
            }
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }
      }

      const pauseEl = this._pauseOverlayEl || (this._pauseOverlayEl = document.getElementById('pauseOverlay'));
      const pauseModalOpen = !!(pauseEl && !pauseEl.classList.contains('hidden'));
      if (this.paused && !pauseModalOpen) {
        const stY = tapeY + 50 * dpr;
        const pauseTxt = 'SIM PAUSED  ·  PRESS [P] TO RESUME';
        ctx.save();
        ctx.font = sans(9.5);
        const pw = ctx.measureText(pauseTxt).width + 22 * dpr;
        const ph = 22 * dpr;
        const px = cx - pw * 0.5;
        const pr = 11 * dpr;
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(10, 17, 28, 0.80)';
        ctx.strokeStyle = 'rgba(165, 224, 255, 0.44)';
        ctx.lineWidth = 1.1 * dpr;
        ctx.beginPath();
        ctx.moveTo(px + pr, stY);
        ctx.lineTo(px + pw - pr, stY);
        ctx.quadraticCurveTo(px + pw, stY, px + pw, stY + pr);
        ctx.lineTo(px + pw, stY + ph - pr);
        ctx.quadraticCurveTo(px + pw, stY + ph, px + pw - pr, stY + ph);
        ctx.lineTo(px + pr, stY + ph);
        ctx.quadraticCurveTo(px, stY + ph, px, stY + ph - pr);
        ctx.lineTo(px, stY + pr);
        ctx.quadraticCurveTo(px, stY, px + pr, stY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(218, 244, 255, 0.96)';
        ctx.fillText(pauseTxt, cx, stY + ph * 0.5 + 0.5 * dpr);
        ctx.restore();
      } else if (ws && ws.active) {
        const destDef = SOLAR_BODIES[ws.toKey] || bHud;
        const remKm = Math.max(0, ws.remDistKm || 0);
        const remStr = remKm >= 14959787 ? `${(remKm / 149597870.7).toFixed(2)} AU`
          : (remKm >= 10000 ? `${Math.round(remKm).toLocaleString()} km`
          : `${Math.round(remKm).toLocaleString()} km`);
        const phaseTag = ws.phase === 'approach' || ws.phase === 'capture' ? 'APPROACHING' : 'SUPERCRUISE →';
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = mono(10);
        ctx.fillStyle = 'rgba(175, 236, 255, 0.96)';
        ctx.fillText(`${phaseTag} ${destDef.name.toUpperCase()}  ·  ${remStr}`, cx, tapeY + 52 * dpr);
        setTextShadow(false);
      } else if (this.surveyStrikeState !== 'idle' && !this.disintegrated) {
        const stY = tapeY + 52 * dpr;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        if (this.surveyStrikeState === 'targeting') {
          setTextShadow(true);
          ctx.font = sans(9.5);
          ctx.fillStyle = 'rgba(255, 212, 152, 0.96)';
          ctx.fillText('TAP OR CLICK SURFACE TO LOCK TARGET  ·  [F] LOCK  ·  [×] CANCEL', cx, stY);
          setTextShadow(false);
        } else if (this.surveyStrikeState === 'armed') {
          setTextShadow(true);
          ctx.font = sans(9.5);
          ctx.fillStyle = 'rgba(255, 205, 138, 0.96)';
          ctx.fillText('STRIKE LOCKED  ·  CONFIRM [F] OR CANCEL [×]', cx, stY);
          setTextShadow(false);
        } else if (this.surveyStrikeState === 'countdown') {
          setTextShadow(true);
          const cd = Math.max(1, Math.ceil(this.strikeCountdown));
          ctx.font = mono(32);
          ctx.fillStyle = 'rgba(255, 228, 182, 0.98)';
          ctx.fillText(String(cd).padStart(2, '0'), cx, stY + 4 * dpr);
          setTextShadow(false);
        } else if (this.surveyStrikeState === 'inbound') {
          setTextShadow(true);
          ctx.font = sans(9.5);
          ctx.fillStyle = 'rgba(255, 152, 92, 0.96)';
          ctx.fillText('STRIKE INBOUND', cx, stY);
          setTextShadow(false);
        }
      } else if (this.shipTerrainWarn && !this.disintegrated) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9.5);
        ctx.fillStyle = 'rgba(255, 112, 82, 0.96)';
        ctx.fillText('TERRAIN  ·  PULL UP', cx, tapeY + 52 * dpr);
        setTextShadow(false);
      } else if (this.shipRepulsorTimer > 0 && !this.disintegrated) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9.5);
        ctx.fillStyle = 'rgba(255, 186, 104, 0.96)';
        ctx.fillText('SURFACE REPULSOR  ·  DEFLECTION', cx, tapeY + 52 * dpr);
        setTextShadow(false);
      } else if (this.shipSafetyAlert && !this.disintegrated) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9.5);
        ctx.fillStyle = 'rgba(255, 178, 102, 0.96)';
        ctx.fillText(this.shipSafetyAlert, cx, tapeY + 52 * dpr);
        setTextShadow(false);
      } else if (this.shipMassLockActive && !this.disintegrated) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9);
        ctx.fillStyle = 'rgba(148, 226, 255, 0.88)';
        ctx.fillText('GRAVITY WELL  ·  DRIVE LIMIT', cx, tapeY + 52 * dpr);
        setTextShadow(false);
      } else if (this.shipAeroLimitActive && !this.disintegrated) {
        setTextShadow(true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = sans(9);
        ctx.fillStyle = 'rgba(255, 198, 122, 0.90)';
        ctx.fillText('MAX-Q  ·  AERO DRAG LIMIT', cx, tapeY + 52 * dpr);
        setTextShadow(false);
      }

      ctx.restore();
    }

    // ---- Photorealistic Orbital Sun & Restrained Cinema Optical Lens Flare (Exact Ray-Sphere + Cutaway + 7-Step Terrain + Ring Occlusion!) ----
    renderSunAndFlare(ctx, w, h) {
      if (this.bodyKey === 'sun') return; // When viewing/orbiting the Sun itself, the Sun IS the central star!
      const [sx, sy, sz] = this.sunDir;
      const [ex, ey, ez] = this.camPos;
      const isSurvey = this.mode === 'survey';

      // Survey mode uses camera-centered vpRelMat at dist 10 (always inside [near<=0.04, far>=12] -> zero clip/jitter!)
      const pt = isSurvey
        ? project3D(this.vpRelMat, sx * 10, sy * 10, sz * 10, w, h)
        : project3D(this.vpMat, ex + sx * 30, ey + sy * 30, ez + sz * 30, w, h);
      if (!pt || pt[2] < -1.0 || pt[2] > 1.0) return;

      const x = pt[0], y = pt[1];
      const pad = Math.max(w, h) * 0.42;
      if (x < -pad || x > w + pad || y < -pad || y > h + pad) return;

      const bDef = this.body || SOLAR_BODIES.earth;
      let vis = 1.0;
      let limbBoost = 0.0;

      if (!this.disintegrated) {
        if (this.mode === 'horizon') {
          const tH = Math.max(0, Math.min(1, (sy - 0.01) / 0.06));
          vis = tH * tH * (3 - 2 * tH);
        } else if (isSurvey) {
          // 1. Exact Planetary Sphere Limb Test (soft 0.004 rad diamond-ring transmission, zero surface-height pop!)
          const camR = Math.hypot(ex, ey, ez) || 1;
          const bDot = ex * sx + ey * sy + ez * sz;
          const rBase = Math.min(1.0, camR * 0.999999);
          const cosToCenter = Math.max(-1, Math.min(1, -bDot / camR));
          const thetaSun = Math.acos(cosToCenter);
          const thetaPlanet = Math.asin(Math.min(1.0, rBase / camR));
          const angClearSphere = thetaSun - thetaPlanet;
          const tSph = Math.max(0, Math.min(1, (angClearSphere + 0.004) / 0.016));
          let visSphere = tSph * tSph * (3 - 2 * tSph);
          limbBoost = Math.exp(-Math.pow((angClearSphere - 0.004) / 0.011, 2)) * 0.65;

          // 2. 7-Step Terrain & Crater Rim Horizon Raymarch ONLY when Sun is near horizon (< 8 deg) & flying below shipAgl < 0.08!
          let visTerr = 1.0;
          const shipAgl = this._lastAgl !== undefined ? this._lastAgl : Math.max(0, camR - 1.0);
          if (bDef.hasSolidSurface !== false && shipAgl < 0.08 && visSphere > 0.002 && angClearSphere < 0.14) {
            let minClr = 1.0;
            // 7 logarithmically spaced raymarch steps (adaptive t0 occludes 1-20 ft low-flying crater rims cleanly!)
            const t0 = Math.max(0.000015, Math.min(0.00008, shipAgl * 2.5));
            for (let m = 0; m < 7; m++) {
              const t = m === 0 ? t0
                : m === 1 ? 0.00012
                : m === 2 ? 0.00045
                : m === 3 ? 0.00150
                : m === 4 ? 0.00500
                : m === 5 ? 0.01800
                : 0.05800;
              const px = ex + sx * t, py = ey + sy * t, pz = ez + sz * t;
              const pR = Math.hypot(px, py, pz) || 1;
              const terrR = this.getTerrainAndCraterAt(px / pR, py / pR, pz / pR).radius;
              const clrAng = (pR - terrR) / t;
              if (clrAng < minClr) minClr = clrAng;
            }
            // Smooth solar angular-radius eclipse (~0.006 rad half-width) as Sun dips behind mountains/crater rims
            const tTerr = Math.max(0, Math.min(1, (minClr + 0.0055) / 0.012));
            visTerr = tTerr * tTerr * (3 - 2 * tTerr);
            limbBoost = Math.max(limbBoost, Math.exp(-Math.pow((minClr - 0.002) / 0.008, 2)) * 0.48);
          }

          vis = Math.min(visSphere, visTerr);

          // Mute Sun cleanly when flying inside thick cloud mist!
          if (this.shipCloudFog > 0.05) {
            vis *= Math.max(0.08, 1.0 - this.shipCloudFog * 0.92);
          }
        } else {
          // Globe / Cutaway / Slice (hemi): Exact Ray-Sphere + Convex Open-Cavity & Inner Core Occlusion!
          const camR2 = ex * ex + ey * ey + ez * ez;
          const camR = Math.sqrt(camR2) || 1;
          const bDot = ex * sx + ey * sy + ez * sz;
          const rEff = 1.0;
          if (bDot < 0) {
            const d2 = Math.max(0, camR2 - bDot * bDot);
            const dMin = Math.sqrt(d2);
            const thetaSun = Math.acos(Math.max(-1, Math.min(1, -bDot / camR)));
            const thetaPlanet = Math.asin(Math.min(1.0, rEff / camR));
            const angClear = thetaSun - thetaPlanet;

            if (dMin < rEff + 0.03) {
              const tSph = Math.max(0, Math.min(1, (angClear + 0.002) / 0.016));
              const visFullSphere = tSph * tSph * (3 - 2 * tSph);
              limbBoost = Math.exp(-Math.pow((angClear - 0.006) / 0.013, 2)) * 0.65;

              if ((this.mode === 'cutaway' || this.mode === 'hemi') && dMin < rEff) {
                const sq = Math.sqrt(Math.max(0, rEff * rEff - d2));
                const tIn = Math.max(0, -bDot - sq);
                const tOut = -bDot + sq;
                const ix = ex + sx * tIn, iz = ez + sz * tIn;
                const ox = ex + sx * tOut, oz = ez + sz * tOut;

                // Open cavity is convex: {x > 0 && z > 0} in cutaway, {z > 0} in hemi (slice)!
                let cavityClear = -1.0;
                if (this.mode === 'cutaway') {
                  cavityClear = Math.min(Math.min(ix, ox), Math.min(iz, oz));
                } else {
                  cavityClear = Math.min(iz, oz);
                }

                if (cavityClear > 0) {
                  // Ray travels strictly through the carved-out open cavity — smooth bloom past cut walls!
                  const tWall = Math.max(0, Math.min(1, cavityClear / 0.028));
                  const visWall = tWall * tWall * (3 - 2 * tWall);
                  vis = Math.max(visFullSphere, visWall);

                  // In cutaway mode, test the 3D protruding solid inner core sphere (radius = coreR)
                  if (this.mode === 'cutaway') {
                    const coreR = bDef.coreR || 0.242;
                    const angCore = thetaSun - Math.asin(Math.min(1.0, coreR / camR));
                    const tCore = Math.max(0, Math.min(1, (angCore + 0.002) / 0.012));
                    const visCore = tCore * tCore * (3 - 2 * tCore);
                    vis = Math.min(vis, visCore);
                  }
                } else {
                  vis = visFullSphere;
                }
              } else {
                vis = visFullSphere;
              }
            }
          }
        }

        // 3. Subtle Planetary Ring Plane Attenuation (Saturn & Uranus: exact nRing = [0, cos(tilt), sin(tilt)])
        if (vis > 0.01 && bDef.hasRings && this.mode !== 'horizon') {
          const tilt = bDef.ringTilt || 0.44;
          const nrY = Math.cos(tilt), nrZ = Math.sin(tilt);
          const denom = sy * nrY + sz * nrZ;
          if (Math.abs(denom) > 1e-4) {
            const tRing = -(ey * nrY + ez * nrZ) / denom;
            if (tRing > 0) {
              const rx = ex + sx * tRing, ry = ey + sy * tRing, rz = ez + sz * tRing;
              const rHit = Math.hypot(rx, ry, rz);
              const innerR = bDef.ringInner || 1.24;
              const outerR = bDef.ringOuter || 2.34;
              if (rHit > innerR && rHit < outerR) {
                const r01 = (rHit - innerR) / (outerR - innerR);
                let ringTrans = 0.86;
                if (this.bodyKey === 'saturn') {
                  if (r01 < 0.20) ringTrans = 0.86;       // Translucent C-ring
                  else if (r01 < 0.58) ringTrans = 0.58;  // Dense B-ring
                  else if (r01 < 0.65) ringTrans = 0.96;  // Clear Cassini Division
                  else if (r01 < 0.94) ringTrans = 0.72;  // A-ring
                  else ringTrans = 0.92;                  // Outer F-ring gap
                }
                vis *= ringTrans;
              }
            }
          }
        }
      }
      if (vis <= 0.005) return;

      const edgeDist = Math.hypot((x - w * 0.5) / (w * 0.65), (y - h * 0.5) / (h * 0.65));
      const frameFade = Math.max(0, Math.min(1, 1.32 - edgeDist * 0.42));
      const str = vis * frameFade;
      if (str <= 0.01) return;

      const dpr = w / Math.max(1, window.innerWidth);
      const scaleR = (1.0 + limbBoost * 0.35) * dpr;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 1. Wide Gossamer Exponential Mie Scatter Veil (soft optical bloom, zero hard ring!)
      const rVeil = 230 * scaleR;
      const veilGrad = ctx.createRadialGradient(x, y, 0, x, y, rVeil);
      if (this.showThermal) {
        veilGrad.addColorStop(0, `rgba(255, 255, 240, ${0.85 * str})`);
        veilGrad.addColorStop(0.14, `rgba(255, 190, 70, ${0.35 * str})`);
        veilGrad.addColorStop(0.45, `rgba(210, 65, 95, ${0.09 * str})`);
        veilGrad.addColorStop(1, 'rgba(120, 20, 80, 0)');
      } else {
        veilGrad.addColorStop(0.00, `rgba(255, 253, 246, ${0.52 * str})`);
        veilGrad.addColorStop(0.08, `rgba(255, 238, 205, ${0.34 * str})`);
        veilGrad.addColorStop(0.22, `rgba(255, 205, 148, ${0.14 * str})`);
        veilGrad.addColorStop(0.50, `rgba(170, 204, 255, ${0.045 * str})`);
        veilGrad.addColorStop(0.78, `rgba(110, 160, 240, ${0.015 * str})`);
        veilGrad.addColorStop(1.00, 'rgba(70, 120, 220, 0)');
      }
      ctx.fillStyle = veilGrad;
      ctx.beginPath();
      ctx.arc(x, y, rVeil, 0, Math.PI * 2);
      ctx.fill();

      // 2. Intense Inner Solar Corona (smooth quadratic falloff)
      const rCorona = 46 * scaleR;
      const corGrad = ctx.createRadialGradient(x, y, 0, x, y, rCorona);
      corGrad.addColorStop(0.00, `rgba(255, 255, 252, ${0.98 * str})`);
      corGrad.addColorStop(0.24, `rgba(255, 248, 228, ${0.78 * str})`);
      corGrad.addColorStop(0.54, `rgba(255, 214, 152, ${0.26 * str})`);
      corGrad.addColorStop(1.00, 'rgba(255, 175, 95, 0)');
      ctx.fillStyle = corGrad;
      ctx.beginPath();
      ctx.arc(x, y, rCorona, 0, Math.PI * 2);
      ctx.fill();

      // 3. Blinding Crisp Solar Photosphere Core
      const rCore = 9.5 * scaleR;
      const coreGrad = ctx.createRadialGradient(x, y, 0, x, y, rCore);
      coreGrad.addColorStop(0.00, `rgba(255, 255, 255, ${str})`);
      coreGrad.addColorStop(0.60, `rgba(255, 252, 242, ${0.96 * str})`);
      coreGrad.addColorStop(0.88, `rgba(255, 236, 195, ${0.42 * str})`);
      coreGrad.addColorStop(1.00, 'rgba(255, 210, 140, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(x, y, rCore, 0, Math.PI * 2);
      ctx.fill();

      if (!this.showThermal) {
        // 4. Feathered Soft Elliptical Anamorphic Shimmer (smooth Gaussian taper in both X & Y — no flat bar!)
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1.0, 0.038);
        const rAna = (185 + limbBoost * 120) * dpr;
        const anaGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rAna);
        anaGrad.addColorStop(0.00, `rgba(255, 250, 236, ${(0.36 + limbBoost * 0.25) * str})`);
        anaGrad.addColorStop(0.28, `rgba(190, 224, 255, ${(0.12 + limbBoost * 0.10) * str})`);
        anaGrad.addColorStop(0.65, `rgba(115, 175, 255, ${0.035 * str})`);
        anaGrad.addColorStop(1.00, 'rgba(90, 150, 255, 0)');
        ctx.fillStyle = anaGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rAna, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 5. Delicate Tapered Optical Aperture Diffraction Needles (smoothly fade to 0 at tips!)
        const spikeCount = 4;
        for (let k = 0; k < spikeCount; k++) {
          const ang = (k * Math.PI) / spikeCount + 0.14;
          const len = (k % 2 === 0 ? 78 : 50) * (1 + limbBoost * 0.45) * dpr;
          const halfW = (k % 2 === 0 ? 2.1 : 1.4) * dpr;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(ang);
          const sg = ctx.createLinearGradient(-len, 0, len, 0);
          sg.addColorStop(0.00, 'rgba(255, 236, 200, 0)');
          sg.addColorStop(0.32, `rgba(255, 240, 210, ${0.06 * str})`);
          sg.addColorStop(0.50, `rgba(255, 252, 240, ${0.28 * str})`);
          sg.addColorStop(0.68, `rgba(255, 240, 210, ${0.06 * str})`);
          sg.addColorStop(1.00, 'rgba(255, 236, 200, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.lineTo(0, -halfW);
          ctx.lineTo(len, 0);
          ctx.lineTo(0, halfW);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 6. Whisper-Subtle Real Camera Lens Ghosts (3 tiny faint soft bokeh reflections + delicate halo arc)
        const cx = w * 0.5, cy = h * 0.5;
        const dx = cx - x, dy = cy - y;
        const flareAmt = str * (0.55 + limbBoost * 0.65);
        const ghosts = [
          { t: 0.42, r: 14, col: 'rgba(155, 212, 255, ', a: 0.042 },
          { t: 1.24, r: 22, col: 'rgba(255, 216, 168, ', a: 0.032 },
          { t: 1.72, r: 10, col: 'rgba(170, 224, 255, ', a: 0.048 }
        ];
        for (let i = 0; i < ghosts.length; i++) {
          const g = ghosts[i];
          const gx = x + dx * g.t, gy = y + dy * g.t, gr = g.r * dpr;
          const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
          gg.addColorStop(0.0, `${g.col}${g.a * flareAmt})`);
          gg.addColorStop(0.6, `${g.col}${g.a * 0.35 * flareAmt})`);
          gg.addColorStop(1.0, `${g.col}0)`);
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.arc(gx, gy, gr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    getTelemetry() {
      const crustPct = Math.round(this.crustIntact);
      const oceanPct = Math.round(this.oceanLiquid);
      const atmoPct  = Math.round(this.atmoHealth);
      const corePct  = Math.round(this.coreIntegrity);
      const hasOcean = !this.body || this.body.hasOcean;
      let status = 'Stable', level = 'ok';
      if (this.disintegrated) { status = 'Disintegrated'; level = 'crit'; }
      else if (corePct < 75 || crustPct < 20) { status = 'Planet Shattered'; level = 'crit'; }
      else if (crustPct < 45 || (hasOcean && oceanPct < 30)) { status = 'Magma World'; level = 'crit'; }
      else if (crustPct < 80 || (hasOcean && oceanPct < 75)) { status = 'Extinction Event'; level = 'crit'; }
      else if (this.impactCount > 0) { status = 'Regional Impact'; level = 'warn'; }
      return { crustPct, oceanPct, atmoPct, corePct, status, level };
    }
  }

// ============================================================================
  // UI WIRING, THROTTLED PROBE, CINEMA MODE & ZERO-FPS PAUSED FRAME SCHEDULER
// ============================================================================
  const simCanvas = document.getElementById('simCanvas');
  const hudCanvas = document.getElementById('hudCanvas');
  let sim;
  try {
    sim = new GlobaStrike3D(simCanvas, hudCanvas);
  } catch (err) {
    console.error(err);
    return;
  }

  let onViewportResizePanels = null;
  function resize() {
    const rawDpr = window.devicePixelRatio || 1;
    // Smart DPR Split: 36% fewer WebGL fragments on Retina Macs while keeping 2D avionics/HUD razor-sharp!
    const simDpr = Math.min(IS_MOBILE ? 1.10 : 1.20, rawDpr);
    const hudDpr = Math.min(IS_MOBILE ? 1.25 : 1.50, rawDpr);
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    simCanvas.width  = Math.floor(cssW * simDpr);
    simCanvas.height = Math.floor(cssH * simDpr);
    hudCanvas.width  = Math.floor(cssW * hudDpr);
    hudCanvas.height = Math.floor(cssH * hudDpr);
    sim.canvasRect = simCanvas.getBoundingClientRect();
    if (onViewportResizePanels) onViewportResizePanels();
    sim.needsRender = true;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  // Throttled Glassed skylight rim pointer tracking
  document.querySelectorAll('.glass-pane').forEach((pane) => {
    let lastRim = 0;
    pane.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - lastRim < 32) return;
      lastRim = now;
      const r = pane.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      pane.style.setProperty('--ptr-x', `${((e.clientX - r.left) / r.width) * 100}%`);
      pane.style.setProperty('--ptr-y', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  });

  // ---- Cached DOM References ----
  const sliderSize      = document.getElementById('sliderSize');
  const sliderSpeed     = document.getElementById('sliderSpeed');
  const sliderAngle     = document.getElementById('sliderAngle');
  const valSize         = document.getElementById('valSize');
  const valSpeed        = document.getElementById('valSpeed');
  const valAngle        = document.getElementById('valAngle');
  const valDensity      = document.getElementById('valDensity');
  const previewEnergy   = document.getElementById('previewEnergy');
  const previewTnt      = document.getElementById('previewTnt');
  const previewMeta     = document.getElementById('previewMeta');
  const impactToast     = document.getElementById('impactToast');
  const probeTooltip    = document.getElementById('probeTooltip');
  const probeLayerEl    = document.getElementById('probeLayer');
  const probeTempEl     = document.getElementById('probeTemp');
  const probeStateEl    = document.getElementById('probeState');
  const probeExtraLblEl = document.getElementById('probeExtraLabel');
  const probeExtraEl    = document.getElementById('probeExtra');

  let toastTimer = null;
  sim.onImpactEvent = (msg) => {
    impactToast.textContent = msg;
    impactToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => impactToast.classList.add('hidden'), 3400);
  };

  const presetSelect    = document.getElementById('presetSelect');
  const valShape        = document.getElementById('valShape');
  const valOrient       = document.getElementById('valOrient');
  const orientGroupEl   = document.getElementById('orientGroup');

  function syncImpactorUI() {
    valSize.textContent  = formatDiam(sim.cfg.diam);
    valSpeed.textContent = formatSpeed(sim.cfg.speed);
    valAngle.textContent = `${sim.cfg.angle}°`;
    const mat = IMPACTOR_MATS[sim.cfg.mat];
    const shp = IMPACTOR_SHAPES[sim.cfg.shape] || IMPACTOR_SHAPES.sphere;
    const ori = IMPACTOR_ORIENTS[sim.cfg.orient] || IMPACTOR_ORIENTS.headon;
    valDensity.textContent = mat.density > 1e6 ? 'Degenerate' : `${(mat.density / 1000).toFixed(1)} g/cm³`;
    if (valShape)  valShape.textContent  = shp.name;
    if (valOrient) valOrient.textContent = ori.name;
    if (orientGroupEl) orientGroupEl.classList.toggle('hidden', sim.cfg.shape === 'sphere');

    const p = computeImpactPhysics(sim.cfg.diam, sim.cfg.speed, sim.cfg.angle, sim.cfg.mat, sim.cfg.shape, sim.cfg.orient, sim.body);
    previewEnergy.textContent = formatEnergy(p.energyJ);
    previewTnt.textContent    = formatTNT(p.tonsTNT);

    const parts = [];
    if (p.isAirburst) parts.push(`Airburst ~${Math.round(p.airburstKm)} km`);
    else parts.push(`Crater Ø ${formatDiam(p.craterKm * 1000)}`);
    if (p.gamma > 1.02) parts.push(`γ ${p.gamma.toFixed(2)}`);
    else if (p.bindPct >= 0.01) parts.push(`${p.bindPct >= 100 ? p.bindPct.toFixed(0) : p.bindPct.toFixed(2)}% E_bind`);
    else if (p.subEscape) parts.push('Sub-escape');
    previewMeta.textContent = parts.join(' · ');
  }

  function setCustomPreset() {
    if (presetSelect) presetSelect.value = 'custom';
  }

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    sim.cfg.diam   = p.diam;
    sim.cfg.speed  = p.speed;
    sim.cfg.angle  = p.angle;
    sim.cfg.mat    = p.mat;
    sim.cfg.shape  = p.shape || 'sphere';
    sim.cfg.orient = p.orient || 'headon';
    sliderSize.value  = diamToSlider(p.diam);
    sliderSpeed.value = speedToSlider(p.speed);
    sliderAngle.value = p.angle;
    if (presetSelect) presetSelect.value = key;
    document.querySelectorAll('#matSelector .mat-btn').forEach(el => el.classList.toggle('is-active', el.dataset.mat === sim.cfg.mat));
    document.querySelectorAll('#shapeSelector .shape-btn').forEach(el => el.classList.toggle('is-active', el.dataset.shape === sim.cfg.shape));
    document.querySelectorAll('#orientSelector .mat-btn').forEach(el => el.classList.toggle('is-active', el.dataset.orient === sim.cfg.orient));
    syncImpactorUI();
  }

  presetSelect?.addEventListener('change', () => {
    if (presetSelect.value !== 'custom') applyPreset(presetSelect.value);
  });

  sliderSize.addEventListener('input', () => {
    sim.cfg.diam = sliderToDiam(parseFloat(sliderSize.value));
    setCustomPreset();
    syncImpactorUI();
  });
  sliderSpeed.addEventListener('input', () => {
    sim.cfg.speed = sliderToSpeed(parseFloat(sliderSpeed.value));
    setCustomPreset();
    syncImpactorUI();
  });
  sliderAngle.addEventListener('input', () => {
    sim.cfg.angle = parseInt(sliderAngle.value, 10);
    setCustomPreset();
    syncImpactorUI();
    sim.needsRender = true;
  });

  document.getElementById('matSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.mat-btn');
    if (!btn) return;
    sim.cfg.mat = btn.dataset.mat;
    document.querySelectorAll('#matSelector .mat-btn').forEach(el => el.classList.toggle('is-active', el === btn));
    setCustomPreset();
    syncImpactorUI();
  });

  document.getElementById('shapeSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.shape-btn');
    if (!btn) return;
    sim.cfg.shape = btn.dataset.shape;
    document.querySelectorAll('#shapeSelector .shape-btn').forEach(el => el.classList.toggle('is-active', el === btn));
    setCustomPreset();
    syncImpactorUI();
  });

  document.getElementById('orientSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.mat-btn');
    if (!btn) return;
    sim.cfg.orient = btn.dataset.orient;
    document.querySelectorAll('#orientSelector .mat-btn').forEach(el => el.classList.toggle('is-active', el === btn));
    setCustomPreset();
    syncImpactorUI();
  });

  // Single-Damaged-World Confirmation Guard (Only 1 damaged planet/moon allowed; reminds user previous world will reset!)
  const resetOtherConfirmEl = document.getElementById('resetOtherConfirm');
  const resetOtherTextEl    = document.getElementById('resetOtherText');
  const btnConfirmResetOther = document.getElementById('btnConfirmResetOther');
  const btnCancelResetOther  = document.getElementById('btnCancelResetOther');
  let pendingStrikeAction = null;

  function hideResetOtherConfirm() {
    pendingStrikeAction = null;
    resetOtherConfirmEl?.classList.add('hidden');
  }

  function requestStrikeWithGuard(executeFn) {
    const conflict = sim.needsResetOtherBodyConfirm();
    if (!conflict) {
      executeFn();
      return;
    }
    pendingStrikeAction = executeFn;
    if (resetOtherTextEl) {
      resetOtherTextEl.textContent = `Striking ${conflict.curName} will reset ${conflict.prevName}`;
    }
    if (btnConfirmResetOther) {
      btnConfirmResetOther.textContent = `Reset ${conflict.prevName} & Strike`;
    }
    resetOtherConfirmEl?.classList.remove('hidden');
  }

  btnConfirmResetOther?.addEventListener('click', () => {
    const fn = pendingStrikeAction;
    hideResetOtherConfirm();
    sim.clearDamagedBodyState();
    if (fn) fn();
  });
  btnCancelResetOther?.addEventListener('click', hideResetOtherConfirm);

  document.getElementById('btnLaunch').addEventListener('click', () => {
    requestStrikeWithGuard(() => sim.launchImpactor());
  });

  const btnMoreImpactor  = document.getElementById('btnMoreImpactor');
  const moreImpactorOpts = document.getElementById('moreImpactorOpts');
  btnMoreImpactor?.addEventListener('click', () => {
    const open = moreImpactorOpts?.classList.toggle('hidden') === false;
    btnMoreImpactor.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  // Solar System Body Navigator (#bodySelect & #pauseBodySelect) — Populated dynamically from SOLAR_ORDER with system <optgroup>s!
  const bodySelect = document.getElementById('bodySelect');
  const pauseBodySelect = document.getElementById('pauseBodySelect');
  function populateBodySelect(sel) {
    if (!sel) return;
    sel.innerHTML = '';
    const groups = new Map();
    for (const key of SOLAR_ORDER) {
      const def = SOLAR_BODIES[key];
      const gName = def.group || 'Solar System';
      if (!groups.has(gName)) {
        const og = document.createElement('optgroup');
        og.label = gName;
        groups.set(gName, og);
        sel.appendChild(og);
      }
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = def.selectLabel || def.name;
      if (key === 'earth') opt.selected = true;
      groups.get(gName).appendChild(opt);
    }
  }
  populateBodySelect(bodySelect);
  populateBodySelect(pauseBodySelect);
  const layerLegendEl = document.getElementById('layerLegend');
  const btnResetEl = document.getElementById('btnReset');
  const surfaceAltBtn = document.querySelector('.spawn-alt-group .speed-btn[data-spawn-mi="0"]');

  function syncSpawnAltLabels(def = sim.body) {
    if (!surfaceAltBtn || !def) return;
    if (def.kind === 'star') surfaceAltBtn.textContent = 'Corona';
    else if (def.kind === 'gas' || def.kind === 'ice') surfaceAltBtn.textContent = 'Cloud Tops';
    else surfaceAltBtn.textContent = 'Surface';
  }

  const metricPrimaryCard    = document.getElementById('metricPrimaryCard');
  const metricPrimaryLabel   = document.getElementById('metricPrimaryLabel');
  const metricOceanCard      = document.getElementById('metricOceanCard');
  const metricSecondaryLabel = document.getElementById('metricSecondaryLabel');
  const legendToggleLabel    = document.getElementById('legendToggleLabel');

  function syncBodyUI(def = sim.body) {
    if (!def) return;
    hideResetOtherConfirm();
    if (bodySelect && bodySelect.value !== def.key) bodySelect.value = def.key;
    if (pauseBodySelect && pauseBodySelect.value !== def.key) pauseBodySelect.value = def.key;
    if (btnResetEl) btnResetEl.title = `Rebuild ${def.name} (R)`;
    document.body.classList.toggle('bright-world', !!def.isBrightWorld);
    if (legendToggleLabel) {
      legendToggleLabel.textContent = def.hasSolidSurface === false ? 'Interior Layers' : 'Layers & Seismic';
    }
    if (metricPrimaryLabel) {
      metricPrimaryLabel.textContent = (def.telemetryLabels && def.telemetryLabels.primary) || 'Crust';
    }
    if (metricOceanCard) {
      metricOceanCard.classList.toggle('hidden', !def.hasOcean);
    }
    if (metricPrimaryCard) {
      metricPrimaryCard.classList.toggle('span-2', !def.hasOcean);
    }
    if (metricSecondaryLabel && def.hasOcean) {
      metricSecondaryLabel.textContent = (def.telemetryLabels && def.telemetryLabels.secondary) || 'Oceans';
    }
    if (layerLegendEl && def.layers) {
      layerLegendEl.innerHTML = def.layers.map(([sw, name, meta]) =>
        `<li><span class="swatch" style="background:${sw}"></span><b>${name}</b><span>${meta}</span></li>`
      ).join('');
    }
    syncSpawnAltLabels(def);
    syncImpactorUI();
    updateHUD();
  }
  sim.onBodyChange = syncBodyUI;

  function selectBodyByKey(destKey) {
    if (!destKey) return;
    if (bodySelect && bodySelect.value !== destKey) bodySelect.value = destKey;
    if (pauseBodySelect && pauseBodySelect.value !== destKey) pauseBodySelect.value = destKey;
    if (sim.mode === 'survey' && destKey !== sim.bodyKey) {
      sim.startWarpTransit(destKey);
    } else {
      sim.setBody(destKey, false);
    }
    if (sim.surveyPickMode) {
      if (sim.disintegrated) {
        cancelSurveyPickMode(sim.prevNonSurveyMode || 'globe');
        const bName = (sim.body ? sim.body.name : 'Planet').toUpperCase();
        sim.onImpactEvent?.(`${bName} DISINTEGRATED · PRESS RESET (R) TO REBUILD`);
        return;
      }
      if (sim.impactSites.length > 0) {
        const latest = sim.impactSites[sim.impactSites.length - 1];
        sim.spawnBeaconDir = [latest.dir[0], latest.dir[1], latest.dir[2]];
        sim.spawnSelectedSiteId = latest.id;
        if (sim.spawnAltMiles >= 500) setSpawnAltMiles(0);
        sim.focusGlobeOnDir(latest.dir);
      } else {
        const defSpawn = sim.findScenicCoastalSpawn();
        sim.spawnBeaconDir = defSpawn.dir;
        sim.spawnSelectedSiteId = null;
      }
      syncSpawnAltLabels();
      populateSpawnImpactSites();
      updateSpawnLabel();
      sim.needsRender = true;
    }
    updateZoomLabel();
  }

  bodySelect?.addEventListener('change', () => {
    selectBodyByKey(bodySelect.value);
  });

  // 3D View Mode Switcher + Interactive Survey Spawn Picker & Exit Confirmation Flow!
  const modeBtns = {
    cutaway: document.getElementById('modeCutaway'),
    hemi:    document.getElementById('modeHemi'),
    horizon: document.getElementById('modeHorizon'),
    globe:   document.getElementById('modeGlobe'),
    survey:  document.getElementById('modeSurvey')
  };
  const surveySpawnBar    = document.getElementById('surveySpawnBar');
  const spawnZoneLabel    = document.getElementById('spawnZoneLabel');
  const spawnImpactWrap   = document.getElementById('spawnImpactWrap');
  const spawnImpactSelect = document.getElementById('spawnImpactSelect');

  const pauseViewSwitch = document.getElementById('pauseViewSwitch');
  function setModePills(activeKey) {
    Object.entries(modeBtns).forEach(([k, b]) => {
      if (!b) return;
      b.classList.toggle('is-active', k === activeKey);
      b.setAttribute('aria-pressed', k === activeKey ? 'true' : 'false');
    });
    pauseViewSwitch?.querySelectorAll('.pause-view-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.viewMode === activeKey);
    });
  }

  function setSpawnAltMiles(mi) {
    sim.spawnAltMiles = Number.isFinite(mi) ? mi : 0;
    document.querySelectorAll('.spawn-alt-group .speed-btn').forEach(b => {
      const bv = parseFloat(b.dataset.spawnMi);
      b.classList.toggle('is-active', Math.abs(bv - sim.spawnAltMiles) < 0.01);
    });
  }

  function populateSpawnImpactSites() {
    if (!spawnImpactWrap || !spawnImpactSelect) return;
    const sites = sim.impactSites;
    if (!sites || sites.length === 0) {
      spawnImpactWrap.classList.add('hidden');
      return;
    }
    spawnImpactWrap.classList.remove('hidden');
    spawnImpactSelect.innerHTML = '';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = `Impact Sites (${sites.length})`;
    spawnImpactSelect.appendChild(defOpt);
    // List newest impacts first so recent craters sit immediately at the top!
    for (let i = sites.length - 1; i >= 0; i--) {
      const s = sites[i];
      const opt = document.createElement('option');
      opt.value = String(s.id);
      const diamStr = s.isAirburst ? 'Airburst' : `Ø ${formatDiam(s.craterKm * 1000)}`;
      const hitsStr = s.hits > 1 ? ` · ${s.hits}×` : '';
      const kindTag = s.isExit ? 'Exit Crater · ' : '';
      opt.textContent = `#${i + 1} · ${kindTag}${s.biome} · ${diamStr}${hitsStr}`;
      if (sim.spawnSelectedSiteId === s.id) opt.selected = true;
      spawnImpactSelect.appendChild(opt);
    }
  }

  function selectSpawnImpactSite(site, focusCamera = true) {
    if (!site) return;
    sim.spawnBeaconDir = [site.dir[0], site.dir[1], site.dir[2]];
    sim.spawnSelectedSiteId = site.id;
    if (sim.spawnAltMiles >= 500) setSpawnAltMiles(1);
    if (spawnImpactSelect) spawnImpactSelect.value = String(site.id);
    if (focusCamera) sim.focusGlobeOnDir(site.dir);
    updateSpawnLabel();
    sim.needsRender = true;
  }

  function updateSpawnLabel() {
    if (!spawnZoneLabel) return;
    const bDef = sim.body || SOLAR_BODIES.earth;
    if (sim.spawnBeaconDir) {
      const biome = sim.getShipBiome(sim.spawnBeaconDir);
      const lowAltLabel = bDef.kind === 'star' ? 'Corona' : ((bDef.kind === 'gas' || bDef.kind === 'ice') ? 'Cloud Tops' : 'Surface (0 ft)');
      const altStr = sim.spawnAltMiles <= 0.01 ? lowAltLabel : (sim.spawnAltMiles >= 500 ? 'Orbit' : `${sim.spawnAltMiles} mi`);
      const selIdx = sim.spawnSelectedSiteId != null
        ? sim.impactSites.findIndex(s => s.id === sim.spawnSelectedSiteId)
        : -1;
      const selObj = selIdx >= 0 ? sim.impactSites[selIdx] : null;
      const prefix = selObj ? `${selObj.isExit ? 'Exit' : 'Impact'} #${selIdx + 1} · ` : '';
      spawnZoneLabel.textContent = `${prefix}${biome} · ${altStr}`;
    } else {
      spawnZoneLabel.textContent = sim.impactSites.length > 0
        ? `Click strike marker or ${bDef.name}`
        : `Click ${bDef.name} to place beacon`;
    }
  }

  spawnImpactSelect?.addEventListener('change', () => {
    const val = spawnImpactSelect.value;
    if (!val) {
      sim.spawnSelectedSiteId = null;
      updateSpawnLabel();
      sim.needsRender = true;
      return;
    }
    const id = parseInt(val, 10);
    const site = sim.impactSites.find(s => s.id === id);
    if (site) selectSpawnImpactSite(site, true);
  });

  function enterSurveyPickMode() {
    if (sim.disintegrated) {
      const bName = (sim.body ? sim.body.name : 'Earth').toUpperCase();
      sim.onImpactEvent?.(`${bName} DISINTEGRATED · PRESS RESET (R) TO SURVEY`);
      return;
    }
    if (sim.mode === 'survey') return;
    sim.prevNonSurveyMode = sim.mode;
    if (sim.mode !== 'globe') sim.setMode('globe');
    sim.surveyPickMode = true;
    sim.spawnHoverDir = null;
    sim.spawnHoverSiteId = null;
    sim.companionHover = false;
    simCanvas.style.cursor = '';
    if (sim.impactSites.length > 0) {
      // Offer the most recent impact site ready to inspect, while letting user pick any of up to 100 sites or any spot!
      const latest = sim.impactSites[sim.impactSites.length - 1];
      sim.spawnBeaconDir = [latest.dir[0], latest.dir[1], latest.dir[2]];
      sim.spawnSelectedSiteId = latest.id;
      if (sim.spawnAltMiles >= 500) setSpawnAltMiles(1);
      sim.focusGlobeOnDir(latest.dir);
    } else {
      const def = sim.findScenicCoastalSpawn();
      sim.spawnBeaconDir = def.dir;
      sim.spawnSelectedSiteId = null;
    }
    document.body.classList.add('survey-pick-mode');
    surveySpawnBar?.classList.remove('hidden');
    probeTooltip.classList.add('hidden');
    sim.hoverTarget = null;
    setModePills('survey');
    syncSpawnAltLabels();
    populateSpawnImpactSites();
    updateSpawnLabel();
    sim.needsRender = true;
  }

  function cancelSurveyPickMode(restoreMode = null) {
    sim.surveyPickMode = false;
    sim.spawnHoverDir = null;
    sim.spawnHoverSiteId = null;
    document.body.classList.remove('survey-pick-mode');
    surveySpawnBar?.classList.add('hidden');
    const target = restoreMode || sim.prevNonSurveyMode || 'globe';
    sim.setMode(target);
    setModePills(target);
    updateZoomLabel();
    updateHUD();
  }

  sim.onDisintegrate = () => {
    document.body.classList.remove('survey-pick-mode');
    surveySpawnBar?.classList.add('hidden');
    setModePills(sim.mode);
    syncSurveyStrikeUI();
  };

  function confirmLaunchSurvey() {
    if (!sim.surveyPickMode) return;
    if (sim.disintegrated) {
      cancelSurveyPickMode(sim.prevNonSurveyMode || 'globe');
      const bName = (sim.body ? sim.body.name : 'Planet').toUpperCase();
      sim.onImpactEvent?.(`${bName} DISINTEGRATED · PRESS RESET (R) TO REBUILD`);
      return;
    }
    const dropDir = sim.spawnBeaconDir || sim.findScenicCoastalSpawn().dir;
    const selSite = sim.spawnSelectedSiteId != null
      ? sim.impactSites.find(s => s.id === sim.spawnSelectedSiteId) || null
      : null;
    sim.surveyPickMode = false;
    sim.spawnHoverDir = null;
    sim.spawnHoverSiteId = null;
    document.body.classList.remove('survey-pick-mode');
    surveySpawnBar?.classList.add('hidden');
    sim.setMode('survey', dropDir, sim.spawnAltMiles, selSite);
    setModePills('survey');
    updateHUD();
  }

  function exitSurveyToMode(targetMode) {
    const dest = targetMode || sim.prevNonSurveyMode || 'globe';
    sim.cancelSurveyStrike(true);
    setModePills(dest);
    sim.setMode(dest);
    updateZoomLabel();
    updateHUD();
  }

  Object.entries(modeBtns).forEach(([key, btn]) => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (key === 'survey') {
        if (sim.mode === 'survey') return;
        enterSurveyPickMode();
        return;
      }
      if (sim.surveyPickMode) {
        cancelSurveyPickMode(key);
        return;
      }
      if (sim.mode === 'survey') {
        exitSurveyToMode(key);
        return;
      }
      setModePills(key);
      sim.setMode(key);
      updateZoomLabel();
      updateHUD();
    });
  });

  // Spawn Picker Altitude Pills & Confirm/Cancel
  document.querySelectorAll('.spawn-alt-group .speed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = parseFloat(btn.dataset.spawnMi);
      sim.spawnAltMiles = Number.isFinite(v) ? v : 0;
      document.querySelectorAll('.spawn-alt-group .speed-btn').forEach(b => b.classList.toggle('is-active', b === btn));
      updateSpawnLabel();
      sim.needsRender = true;
    });
  });
  document.getElementById('btnConfirmSpawn')?.addEventListener('click', confirmLaunchSurvey);
  document.getElementById('btnCancelSpawn')?.addEventListener('click', () => cancelSurveyPickMode());

  // Exit Survey Button (Returns straight to Overview cleanly)
  document.getElementById('btnExitSurvey')?.addEventListener('click', () => {
    exitSurveyToMode(sim.prevNonSurveyMode || 'globe');
  });

  // Survey Flight Speed Pill Controls ([- / Stop] SPEED [+ / Takeoff], Flatten Horizon, Strike, Exit)
  const surveyDockEl      = document.getElementById('surveyDock');
  const fltSpeedEl        = document.getElementById('fltSpeed');
  const btnThrottleDown   = document.getElementById('btnThrottleDown');
  const btnThrottleUp     = document.getElementById('btnThrottleUp');
  const throttleDownLabel = document.getElementById('throttleDownLabel');
  const throttleUpLabel   = document.getElementById('throttleUpLabel');
  const iconTakeoffArrow  = document.getElementById('iconTakeoffArrow');
  const btnLevelEl        = document.getElementById('btnLevelShip');

  function getSpeedBtnState() {
    if (sim.shipState === 'landed') {
      return (sim.shipSpeedMph <= 2 && sim.shipTargetMph <= 1) ? 'landed-idle' : 'landed-taxi';
    }
    if (sim.shipTargetMph <= 1 && sim.shipSpeedMph <= 2) return 'air-hover';
    if (sim.shipTargetMph <= 60 && sim.shipSpeedMph <= 65) return 'air-slow';
    return 'air-fast';
  }

  function syncSpeedButtonsUI(st = getSpeedBtnState()) {
    if (btnThrottleDown) {
      const isStop = st === 'landed-taxi' || st === 'air-slow' || st === 'air-hover';
      const isParked = st === 'air-hover';
      const isDisabled = st === 'landed-idle' || st === 'air-hover';
      if (throttleDownLabel) throttleDownLabel.textContent = isStop ? 'Stop' : '\u2212';
      btnThrottleDown.classList.toggle('is-stop', isStop);
      btnThrottleDown.classList.toggle('is-parked', isParked);
      btnThrottleDown.disabled = isDisabled;
      btnThrottleDown.title = st === 'landed-idle' ? 'Parked (0 mph)'
        : st === 'landed-taxi' ? 'Brake to Stop (X)'
        : st === 'air-hover' ? 'Hovering (0 mph)'
        : st === 'air-slow' ? 'Stop / Hover Brake (X)'
        : 'Decrease Speed (S)';
      btnThrottleDown.setAttribute('aria-label', isStop ? 'Stop or Hover Brake' : 'Decrease Speed');
    }
    if (btnThrottleUp) {
      const isTakeoff = st === 'landed-idle' || st === 'landed-taxi';
      if (throttleUpLabel) throttleUpLabel.textContent = isTakeoff ? 'Takeoff' : '+';
      iconTakeoffArrow?.classList.toggle('hidden', !isTakeoff);
      btnThrottleUp.classList.toggle('is-takeoff', isTakeoff);
      btnThrottleUp.disabled = false;
      btnThrottleUp.title = isTakeoff ? 'Takeoff from Surface (Space)' : 'Increase Speed (W)';
      btnThrottleUp.setAttribute('aria-label', isTakeoff ? 'Takeoff' : 'Increase Speed');
    }
  }

  // Contextual tap + press-and-hold on [- / Stop] and [+ / Takeoff]
  if (btnThrottleDown) {
    let downHoldTimer = null;
    const stopDownHold = () => {
      if (downHoldTimer) { clearTimeout(downHoldTimer); downHoldTimer = null; }
      sim.keys['KeyS'] = false;
      sim.keys['KeyX'] = false;
    };
    btnThrottleDown.addEventListener('pointerdown', (e) => {
      if (btnThrottleDown.disabled) return;
      e.preventDefault();
      const st = getSpeedBtnState();
      const isStopMode = st === 'landed-taxi' || st === 'air-slow';
      if (isStopMode) sim.engageAirbrakeStop();
      else sim.throttleStepDown();
      syncSpeedButtonsUI();
      updateHUD();
      stopDownHold();
      downHoldTimer = setTimeout(() => { sim.keys[isStopMode ? 'KeyX' : 'KeyS'] = true; }, 190);
    });
    btnThrottleDown.addEventListener('pointerup', stopDownHold);
    btnThrottleDown.addEventListener('pointercancel', stopDownHold);
    btnThrottleDown.addEventListener('pointerleave', stopDownHold);
  }

  if (btnThrottleUp) {
    let upHoldTimer = null;
    const stopUpHold = () => {
      if (upHoldTimer) { clearTimeout(upHoldTimer); upHoldTimer = null; }
      sim.keys['KeyW'] = false;
    };
    btnThrottleUp.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const st = getSpeedBtnState();
      stopUpHold();
      if (st === 'landed-idle' || st === 'landed-taxi') {
        sim.initiateTakeOff();
        syncSpeedButtonsUI();
        updateHUD();
        return;
      }
      sim.throttleStepUp();
      syncSpeedButtonsUI();
      updateHUD();
      upHoldTimer = setTimeout(() => { sim.keys['KeyW'] = true; }, 190);
    });
    btnThrottleUp.addEventListener('pointerup', stopUpHold);
    btnThrottleUp.addEventListener('pointercancel', stopUpHold);
    btnThrottleUp.addEventListener('pointerleave', stopUpHold);
  }
  btnLevelEl?.addEventListener('click', () => { sim.shipAutoLevel = true; });
  // Survey Strike Standalone Controls Sync (Strike -> Open Options & Pick Spot -> Confirm + × to exit anytime -> 03/02/01!)
  const btnSurveyStrike    = document.getElementById('btnSurveyStrike');
  const btnSurveyCancel    = document.getElementById('btnSurveyStrikeCancel');
  const iconStrikeCross    = document.getElementById('iconStrikeCross');
  const iconStrikeCheck    = document.getElementById('iconStrikeCheck');
  const surveyStrikeLabel  = document.getElementById('surveyStrikeLabel');
  const leftPanelTitle     = document.getElementById('leftPanelTitle');
  let prevStrikeState      = 'idle';

  function syncSurveyStrikeUI(state = sim.surveyStrikeState, cd = sim.strikeCountdown) {
    if (!btnSurveyStrike) return;
    const isDisint    = !!sim.disintegrated;
    const isTargeting = !isDisint && state === 'targeting';
    const isArmed     = !isDisint && state === 'armed';
    const isCountdown = !isDisint && state === 'countdown';
    const isLocked    = !isDisint && (isCountdown || state === 'inbound' || state === 'cooldown');
    const canCancel   = isTargeting || isArmed || isCountdown;
    const showOptions = (sim.mode === 'survey') && (isTargeting || isArmed);

    document.body.classList.toggle('strike-panel-open', showOptions);
    document.body.classList.toggle('strike-targeting', showOptions);
    if (leftPanelTitle) leftPanelTitle.textContent = showOptions ? 'Strike Payload' : 'Strike';
    if (isTargeting && prevStrikeState === 'idle') {
      // On narrow/touch screens keep drawer collapsed initially so pilot can steer to look at the planet, with FAB right at top-left!
      if (window.innerWidth > 768 && !IS_MOBILE) {
        document.getElementById('leftPanel')?.classList.remove('collapsed');
      } else {
        document.getElementById('leftPanel')?.classList.add('collapsed');
      }
    }
    prevStrikeState = state;
    syncPanelFabs();

    btnSurveyStrike.classList.toggle('is-targeting', isTargeting);
    btnSurveyStrike.classList.toggle('is-armed', isArmed);
    btnSurveyStrike.classList.toggle('is-locked', isLocked);
    btnSurveyStrike.classList.toggle('danger-btn', isDisint);
    btnSurveyCancel?.classList.toggle('hidden', !canCancel);
    iconStrikeCross?.classList.toggle('hidden', isArmed || isLocked || isDisint);
    iconStrikeCheck?.classList.toggle('hidden', !isArmed);
    btnSurveyStrike.disabled = isTargeting || isLocked;
    if (surveyStrikeLabel) {
      if (isDisint) surveyStrikeLabel.textContent = 'Rebuild';
      else if (isTargeting) surveyStrikeLabel.textContent = 'Pick Spot';
      else if (isArmed) surveyStrikeLabel.textContent = 'Confirm';
      else if (isCountdown) surveyStrikeLabel.textContent = String(Math.max(1, Math.ceil(cd))).padStart(2, '0');
      else if (state === 'inbound') surveyStrikeLabel.textContent = 'Inbound';
      else if (state === 'cooldown') surveyStrikeLabel.textContent = 'Cooling';
      else surveyStrikeLabel.textContent = 'Strike';
    }
  }
  sim.onStrikeStateChange = syncSurveyStrikeUI;

  btnSurveyStrike?.addEventListener('click', () => {
    if (sim.disintegrated) {
      sim.resetEarth();
      syncSurveyStrikeUI();
      updateHUD();
      return;
    }
    if (sim.surveyStrikeState === 'idle') sim.armSurveyStrike();
    else if (sim.surveyStrikeState === 'armed') requestStrikeWithGuard(() => sim.confirmSurveyStrike());
  });
  btnSurveyCancel?.addEventListener('click', () => { sim.cancelSurveyStrike(); });

  // Top bar view toggles & Pause Screen Preferences
  const btnThermal     = document.getElementById('btnThermal');
  const btnWarpLock    = document.getElementById('btnWarpLock');
  const btnPauseMenu   = document.getElementById('btnPauseMenu');
  const pauseOverlay   = document.getElementById('pauseOverlay');
  const btnPauseClose  = document.getElementById('btnPauseClose');
  const btnPauseResume = document.getElementById('btnPauseResume');
  const btnPauseReset  = document.getElementById('btnPauseReset');
  const prefSpaceNav   = document.getElementById('prefSpaceNav');
  const pauseTabsEl    = document.getElementById('pauseTabs');
  const prefThermal    = document.getElementById('prefThermal');
  const prefSound      = document.getElementById('prefSound');
  const prefCinema     = document.getElementById('prefCinema');
  let pauseMenuOpen = false;
  let wasPausedBeforeMenu = false;

  function setActivePauseTab(tabKey) {
    pauseTabsEl?.querySelectorAll('.pause-tab').forEach(btn => {
      const act = btn.dataset.pauseTab === tabKey;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    document.querySelectorAll('[data-pause-pane]').forEach(pane => {
      pane.classList.toggle('hidden', pane.dataset.pausePane !== tabKey);
    });
  }
  pauseTabsEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('.pause-tab');
    if (btn && btn.dataset.pauseTab) setActivePauseTab(btn.dataset.pauseTab);
  });
  pauseViewSwitch?.addEventListener('click', (e) => {
    const btn = e.target.closest('.pause-view-btn');
    if (!btn || !btn.dataset.viewMode) return;
    const key = btn.dataset.viewMode;
    if (sim.surveyPickMode) cancelSurveyPickMode(key);
    else if (sim.mode === 'survey') exitSurveyToMode(key);
    else {
      setModePills(key);
      sim.setMode(key);
      updateZoomLabel();
      updateHUD();
    }
  });

  function syncSpaceNavUI() {
    const mode = sim.warpLockEnabled ? 'warp' : (sim.showPlanetTags ? 'tags' : 'off');
    prefSpaceNav?.querySelectorAll('.pref-seg-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.nav === mode);
    });
  }

  function setSpaceNavMode(mode) {
    sim.showPlanetTags = (mode === 'tags' || mode === 'warp');
    sim.warpLockEnabled = (mode === 'warp');
    document.body.classList.toggle('warp-lock-on', sim.warpLockEnabled);
    if (btnWarpLock) {
      btnWarpLock.classList.toggle('is-active', sim.warpLockEnabled);
      btnWarpLock.setAttribute('aria-pressed', sim.warpLockEnabled ? 'true' : 'false');
    }
    if (!sim.warpLockEnabled) {
      sim.shipWarpLockTimer = 0;
      sim.shipWarpLockKey = '';
      if (!(sim.warpState && sim.warpState.active)) sim.sound.updateWarpAudio('idle', 0, 0);
    }
    syncSpaceNavUI();
    sim.needsRender = true;
  }

  function setThermalView(on) {
    sim.showThermal = !!on;
    if (btnThermal) {
      btnThermal.classList.toggle('is-active', sim.showThermal);
      btnThermal.setAttribute('aria-pressed', sim.showThermal ? 'true' : 'false');
    }
    if (prefThermal) prefThermal.setAttribute('aria-checked', sim.showThermal ? 'true' : 'false');
    sim.needsRender = true;
  }

  btnThermal?.addEventListener('click', () => setThermalView(!sim.showThermal));
  btnWarpLock?.addEventListener('click', () => setSpaceNavMode(sim.warpLockEnabled ? 'tags' : 'warp'));

  // Living Starship Synth & Distant Impact Audio Toggle (M key or top-right speaker icon)
  const btnSound = document.getElementById('btnSound');
  const iconSoundOff = document.getElementById('iconSoundOff');
  const iconSoundOn  = document.getElementById('iconSoundOn');
  function syncAudioLifecycle() {
    sim.sound.setSuspended(sim.paused || document.hidden || !sim.sound.enabled);
  }
  function unlockAudioOnGesture() {
    if (sim.sound.enabled && sim.sound.ctx && sim.sound.ctx.state === 'suspended' && !sim.paused && !document.hidden) {
      sim.sound.ctx.resume().catch(() => {});
    }
  }
  function toggleAudio() {
    const on = sim.sound.toggle();
    if (btnSound) {
      btnSound.classList.toggle('is-active', on);
      btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (prefSound) prefSound.setAttribute('aria-checked', on ? 'true' : 'false');
    iconSoundOff?.classList.toggle('hidden', on);
    iconSoundOn?.classList.toggle('hidden', !on);
    syncAudioLifecycle();
  }
  btnSound?.addEventListener('click', toggleAudio);
  window.addEventListener('touchstart', unlockAudioOnGesture, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      sim.sound.silenceFlight();
      resetMobileFlightPad();
      clearCanvasPointers();
    }
    syncAudioLifecycle();
  });

  // Cinema Mode / Hide HUD (H)
  const btnCinema = document.getElementById('btnCinema');
  const btnShowHud = document.getElementById('btnShowHud');
  function toggleCinemaMode(force) {
    const hidden = force !== undefined ? force : !document.body.classList.contains('hud-hidden');
    document.body.classList.toggle('hud-hidden', hidden);
    btnCinema?.classList.toggle('is-active', hidden);
    btnCinema?.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    if (prefCinema) prefCinema.setAttribute('aria-checked', hidden ? 'true' : 'false');
    btnShowHud?.classList.toggle('hidden', !hidden);
    if (hidden) probeTooltip.classList.add('hidden');
    sim.needsRender = true;
  }
  btnCinema?.addEventListener('click', () => toggleCinemaMode());
  btnShowHud?.addEventListener('click', () => toggleCinemaMode(false));

  // Glassed Pause Screen (#pauseOverlay) Lifecycle & Preference Switches
  function syncPausePrefs() {
    syncSpaceNavUI();
    if (prefThermal)    prefThermal.setAttribute('aria-checked', sim.showThermal ? 'true' : 'false');
    if (prefSound)      prefSound.setAttribute('aria-checked', sim.sound.enabled ? 'true' : 'false');
    if (prefCinema)     prefCinema.setAttribute('aria-checked', document.body.classList.contains('hud-hidden') ? 'true' : 'false');
    if (pauseBodySelect && sim.bodyKey) pauseBodySelect.value = sim.bodyKey;
  }

  function openPauseMenu() {
    if (pauseMenuOpen) return;
    pauseMenuOpen = true;
    wasPausedBeforeMenu = sim.paused;
    const prePauseLabel = wasPausedBeforeMenu
      ? 'Paused · 0 fps'
      : `${sim.isActiveWork() ? 'Active' : 'Eco Idle'} · ${fpsVal} fps`;
    setPaused(true);
    setTxt(statPerf, 'spf', prePauseLabel);
    if (sim.mode === 'survey') sim.sound.silenceFlight();
    sim.resetTouchControls();
    clearCanvasPointers();
    syncPausePrefs();
    setModePills(sim.mode);
    setActivePauseTab('settings');
    pauseOverlay?.classList.remove('hidden');
    btnPauseMenu?.setAttribute('aria-expanded', 'true');
    sim.needsRender = true;
  }

  function closePauseMenu(forceResume = false) {
    if (!pauseMenuOpen) return;
    pauseMenuOpen = false;
    pauseOverlay?.classList.add('hidden');
    btnPauseMenu?.setAttribute('aria-expanded', 'false');
    setPaused(forceResume ? false : wasPausedBeforeMenu);
    sim.needsRender = true;
  }

  btnPauseMenu?.addEventListener('click', () => {
    if (pauseMenuOpen) closePauseMenu(true);
    else openPauseMenu();
  });
  btnPauseClose?.addEventListener('click', () => closePauseMenu(false));
  btnPauseResume?.addEventListener('click', () => closePauseMenu(true));
  pauseOverlay?.addEventListener('click', (e) => {
    if (e.target === pauseOverlay) closePauseMenu(false);
  });
  prefSpaceNav?.addEventListener('click', (e) => {
    const btn = e.target.closest('.pref-seg-btn');
    if (btn && btn.dataset.nav) setSpaceNavMode(btn.dataset.nav);
  });
  prefThermal?.addEventListener('click', () => setThermalView(!sim.showThermal));
  prefSound?.addEventListener('click', () => { toggleAudio(); syncPausePrefs(); });
  prefCinema?.addEventListener('click', () => {
    const next = !document.body.classList.contains('hud-hidden');
    toggleCinemaMode(next);
    syncPausePrefs();
    if (next) closePauseMenu(true);
  });
  pauseBodySelect?.addEventListener('change', () => {
    const destKey = pauseBodySelect.value;
    closePauseMenu(true);
    selectBodyByKey(destKey);
  });
  btnPauseReset?.addEventListener('click', () => {
    sim.resetEarth();
    syncSurveyStrikeUI();
    updateHUD();
    closePauseMenu(true);
  });

  // True Hide-to-Menu-Button Side Panels (#leftPanel/#btnOpenLeft & #rightPanel/#btnOpenRight)
  const leftPanel    = document.getElementById('leftPanel');
  const rightPanel   = document.getElementById('rightPanel');
  const btnOpenLeft  = document.getElementById('btnOpenLeft');
  const btnOpenRight = document.getElementById('btnOpenRight');

  function syncPanelFabs() {
    if (btnOpenLeft && leftPanel) {
      btnOpenLeft.classList.toggle('hidden', !leftPanel.classList.contains('collapsed'));
    }
    if (btnOpenRight && rightPanel) {
      btnOpenRight.classList.toggle('hidden', !rightPanel.classList.contains('collapsed'));
    }
  }

  document.getElementById('btnCollapseLeft')?.addEventListener('click', () => {
    const willOpen = leftPanel.classList.contains('collapsed');
    leftPanel.classList.toggle('collapsed');
    if (willOpen && window.innerWidth <= 768) rightPanel.classList.add('collapsed');
    syncPanelFabs();
    sim.needsRender = true;
  });
  document.getElementById('btnCollapseRight')?.addEventListener('click', () => {
    const willOpen = rightPanel.classList.contains('collapsed');
    rightPanel.classList.toggle('collapsed');
    if (willOpen && window.innerWidth <= 768) leftPanel.classList.add('collapsed');
    syncPanelFabs();
    sim.needsRender = true;
  });
  btnOpenLeft?.addEventListener('click', () => {
    leftPanel?.classList.remove('collapsed');
    if (window.innerWidth <= 768) rightPanel?.classList.add('collapsed');
    syncPanelFabs();
    sim.needsRender = true;
  });
  btnOpenRight?.addEventListener('click', () => {
    rightPanel?.classList.remove('collapsed');
    if (window.innerWidth <= 768) leftPanel?.classList.add('collapsed');
    syncPanelFabs();
    sim.needsRender = true;
  });
  if (window.innerWidth <= 768) {
    leftPanel?.classList.add('collapsed');
    rightPanel?.classList.add('collapsed');
  }
  syncPanelFabs();
  onViewportResizePanels = () => {
    if (window.innerWidth <= 768 && leftPanel && rightPanel &&
        !leftPanel.classList.contains('collapsed') && !rightPanel.classList.contains('collapsed')) {
      rightPanel.classList.add('collapsed');
    }
    syncPanelFabs();
  };

  const btnLegendToggle = document.getElementById('btnLegendToggle');
  const layerLegend = document.getElementById('layerLegend');
  btnLegendToggle?.addEventListener('click', () => {
    const open = layerLegend.classList.toggle('hidden') === false;
    btnLegendToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  // Playback Dock & Sun Rotation Button
  const iconPause      = document.getElementById('iconPause');
  const iconPlay       = document.getElementById('iconPlay');
  const playPauseLabel = document.getElementById('playPauseLabel');
  const btnStepEl      = document.getElementById('btnStep');
  const btnSpeedCycle  = document.getElementById('btnSpeedCycle');
  const SPEED_STEPS    = [0.15, 0.4, 1.0, 2.0];

  function setSimTimeScale(s) {
    sim.timeScale = s;
    if (btnSpeedCycle) btnSpeedCycle.textContent = `${s === 1 ? '1' : s}×`;
  }

  function setPaused(p) {
    sim.paused = p;
    iconPause?.classList.toggle('hidden', p);
    iconPlay?.classList.toggle('hidden', !p);
    btnStepEl?.classList.toggle('hidden', !p);
    if (playPauseLabel) playPauseLabel.textContent = p ? 'Play' : 'Pause';
    syncAudioLifecycle();
    sim.needsRender = true;
    updateHUD();
  }
  document.getElementById('btnPlayPause')?.addEventListener('click', () => setPaused(!sim.paused));
  btnStepEl?.addEventListener('click', () => {
    sim.paused = false; sim.step(0.018); sim.render(); setPaused(true);
  });
  btnSpeedCycle?.addEventListener('click', () => {
    const idx = SPEED_STEPS.findIndex(v => Math.abs(v - sim.timeScale) < 0.02);
    setSimTimeScale(SPEED_STEPS[(idx + 1) % SPEED_STEPS.length]);
  });

  // Prevent pointer clicks on chrome buttons from trapping keyboard Space/Enter shortcuts (keeps Tab focus intact!)
  document.addEventListener('click', (e) => {
    if (e.detail > 0) {
      const btn = e.target.closest('.top-bar button, .intent-dock button, .survey-dock button, .panel-fab');
      if (btn) btn.blur();
    }
  });

  document.getElementById('btnSunStep')?.addEventListener('click', () => {
    // Cycle through scenic lighting angles including dramatic limb eclipse & backlighting!
    sim.sunAz = (sim.sunAz + Math.PI * 0.42) % (Math.PI * 2);
    sim.sunEl = 0.24 + 0.22 * Math.sin(sim.sunAz * 1.5);
    sim.updateSunDir();
  });

  const btnResetCam = document.getElementById('btnResetCam');
  function updateZoomLabel() {
    if (!btnResetCam) return;
    const pct = Math.round((sim.getDefaultCamDist() / sim.targetDist) * 100);
    btnResetCam.textContent = `${pct}%`;
    btnResetCam.classList.toggle('hidden', Math.abs(pct - 100) <= 3);
  }
  btnResetCam?.addEventListener('click', () => {
    sim.targetDist = sim.getDefaultCamDist();
    sim.targetYaw = sim.mode === 'hemi' ? Math.PI * 0.5 : 0.72;
    sim.targetPitch = sim.mode === 'hemi' ? 0.08 : 0.28;
    sim.sunAz = 0.58; sim.sunEl = 0.42; sim.updateSunDir();
    updateZoomLabel();
  });
  document.getElementById('btnReset')?.addEventListener('click', () => { sim.resetEarth(); syncSurveyStrikeUI(); updateHUD(); });

  // Safe Keyboard Shortcuts + Continuous Hybrid Survey Craft Controls!
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;

    // Global P key toggles Pause Menu in all modes
    if (e.code === 'KeyP') {
      e.preventDefault();
      if (pauseMenuOpen) closePauseMenu(true);
      else openPauseMenu();
      return;
    }

    // Escape key priority: Close Pause -> Dismiss Reset-Other Confirm -> Cancel Spawn Picker / Armed Strike -> Open Pause Menu!
    if (e.key === 'Escape') {
      e.preventDefault();
      if (pauseMenuOpen) { closePauseMenu(false); return; }
      if (resetOtherConfirmEl && !resetOtherConfirmEl.classList.contains('hidden')) { hideResetOtherConfirm(); return; }
      if (sim.surveyPickMode) { cancelSurveyPickMode(); return; }
      if (sim.mode === 'survey') {
        if (sim.surveyStrikeState === 'targeting' || sim.surveyStrikeState === 'armed' || sim.surveyStrikeState === 'countdown') {
          sim.cancelSurveyStrike();
          return;
        }
      }
      openPauseMenu();
      return;
    }

    // Block flight/launch keys while Pause Menu modal is open
    if (pauseMenuOpen) return;

    // Hybrid Aerospace Flight Controls in Survey Mode (Space = Takeoff/VTOL/Boost, W/S = Continuous Throttle, X = Airbrake/Hover!)
    if (sim.mode === 'survey') {
      const code = e.code;
      if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' ||
          code === 'KeyA' || code === 'KeyD' || code === 'KeyW' || code === 'KeyS' || code === 'KeyX' || code === 'Space') {
        e.preventDefault();
        if (!e.repeat && code === 'KeyW') sim.throttleStepUp();
        if (!e.repeat && code === 'KeyS') sim.throttleStepDown();
        sim.keys[code] = true;
        return;
      }
      if (code === 'KeyL') {
        e.preventDefault();
        sim.shipAutoLevel = true;
        return;
      }
      if (code === 'KeyF') {
        e.preventDefault();
        if (sim.surveyStrikeState === 'idle') sim.armSurveyStrike();
        else if (sim.surveyStrikeState === 'targeting') {
          const aim = sim.raycastSurveyPoint(null, null);
          if (aim) sim.pickSurveyStrikeTarget(aim);
        }
        else if (sim.surveyStrikeState === 'armed') requestStrikeWithGuard(() => sim.confirmSurveyStrike());
        return;
      }
    }

    const onBtn = !!e.target.closest('button');
    if (e.code === 'Space' && !onBtn) { e.preventDefault(); setPaused(!sim.paused); }
    else if (e.key === 'Enter' && !onBtn) {
      if (sim.surveyPickMode) confirmLaunchSurvey();
      else if (sim.mode === 'survey') {
        if (sim.surveyStrikeState === 'idle') sim.armSurveyStrike();
        else if (sim.surveyStrikeState === 'targeting') {
          const aim = sim.raycastSurveyPoint(null, null);
          if (aim) sim.pickSurveyStrikeTarget(aim);
        } else if (sim.surveyStrikeState === 'armed') {
          requestStrikeWithGuard(() => sim.confirmSurveyStrike());
        }
      } else requestStrikeWithGuard(() => sim.launchImpactor());
    }
    else if (e.key === 'r' || e.key === 'R') {
      if (sim.mode === 'survey' && !sim.disintegrated) {
        sim.cancelSurveyStrike(true);
        sim.initSurveyShip(false, sim.spawnBeaconDir, sim.spawnAltMiles);
      } else sim.resetEarth();
      updateHUD();
    }
    else if (e.key === 'h' || e.key === 'H') { toggleCinemaMode(); }
    else if (e.key === 'm' || e.key === 'M') { toggleAudio(); }
  });

  window.addEventListener('keyup', (e) => {
    if (sim.keys[e.code]) sim.keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    sim.keys = {};
    resetMobileFlightPad();
    clearCanvasPointers();
    if (sim.mode === 'survey') sim.sound.silenceFlight();
  });

  // ---- Mobile Touch Flight Pad (#mobileFlightPad): Simultaneous Multi-Touch Thumbstick + Roll Pills via pointerId! ----
  const touchStickZone = document.getElementById('touchStickZone');
  const touchStickKnob = document.getElementById('touchStickKnob');
  const btnTouchRollL  = document.getElementById('btnTouchRollL');
  const btnTouchRollR  = document.getElementById('btnTouchRollR');
  let stickPointerId = null;
  let rollLPtrId = null;
  let rollRPtrId = null;

  function setStickVisual(dx, dy, active) {
    if (touchStickKnob) touchStickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    if (touchStickZone) {
      touchStickZone.classList.toggle('active', active);
      touchStickZone.classList.toggle('is-active', active);
    }
  }

  function setRollBtnVisual(el, active) {
    if (!el) return;
    el.classList.toggle('active', active);
    el.classList.toggle('is-active', active);
  }

  function resetMobileFlightPad() {
    stickPointerId = null;
    rollLPtrId = null;
    rollRPtrId = null;
    sim.touchStickX = 0;
    sim.touchStickY = 0;
    sim.touchRollL = false;
    sim.touchRollR = false;
    setStickVisual(0, 0, false);
    setRollBtnVisual(btnTouchRollL, false);
    setRollBtnVisual(btnTouchRollR, false);
  }
  sim.onTouchReset = resetMobileFlightPad;

  if (touchStickZone) {
    const updateStickFromEvent = (e) => {
      const rect = touchStickZone.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.min(40, Math.max(28, rect.width * 0.40));
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        const s = maxR / dist;
        dx *= s;
        dy *= s;
      }
      setStickVisual(dx, dy, true);
      const nxRaw = dx / maxR;
      const nyRaw = dy / maxR;
      const rNorm = Math.hypot(nxRaw, nyRaw);
      if (rNorm <= 0.08) {
        sim.touchStickX = 0;
        sim.touchStickY = 0;
      } else {
        const scale = ((rNorm - 0.08) / 0.92) / rNorm;
        sim.touchStickX = Math.max(-1, Math.min(1, nxRaw * scale));
        sim.touchStickY = Math.max(-1, Math.min(1, -nyRaw * scale));
      }
      sim.needsRender = true;
    };

    touchStickZone.addEventListener('pointerdown', (e) => {
      if (stickPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      unlockAudioOnGesture();
      stickPointerId = e.pointerId;
      try { touchStickZone.setPointerCapture(e.pointerId); } catch (_) {}
      updateStickFromEvent(e);
    });
    touchStickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickPointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });
    const endStick = (e) => {
      if (e.pointerId !== stickPointerId) return;
      stickPointerId = null;
      sim.touchStickX = 0;
      sim.touchStickY = 0;
      setStickVisual(0, 0, false);
      sim.needsRender = true;
    };
    touchStickZone.addEventListener('pointerup', endStick);
    touchStickZone.addEventListener('pointercancel', endStick);
    touchStickZone.addEventListener('lostpointercapture', endStick);
  }

  function wireTouchRollBtn(el, isRight) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      unlockAudioOnGesture();
      if (isRight) {
        if (rollRPtrId !== null) return;
        rollRPtrId = e.pointerId;
        sim.touchRollR = true;
      } else {
        if (rollLPtrId !== null) return;
        rollLPtrId = e.pointerId;
        sim.touchRollL = true;
      }
      setRollBtnVisual(el, true);
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      sim.needsRender = true;
    });
    const endRoll = (e) => {
      if (isRight) {
        if (e.pointerId !== rollRPtrId) return;
        rollRPtrId = null;
        sim.touchRollR = false;
      } else {
        if (e.pointerId !== rollLPtrId) return;
        rollLPtrId = null;
        sim.touchRollL = false;
      }
      setRollBtnVisual(el, false);
      sim.needsRender = true;
    };
    el.addEventListener('pointerup', endRoll);
    el.addEventListener('pointercancel', endRoll);
    el.addEventListener('lostpointercapture', endRoll);
  }
  wireTouchRollBtn(btnTouchRollL, false);
  wireTouchRollBtn(btnTouchRollR, true);

  // ---- 3D Orbit Drag, 2-Finger Pinch Zoom & Sun Drag, Survey Drag-Steer / Touch Strike Aim, Shift+Drag Sun ----
  const canvasPointers = new Map();
  let isDragging = false, primaryPointerId = null, sunDragging = false, surveyDragging = false, strikeTouchAiming = false;
  let hadMultiTouch = false, dragMoved = 0, lastX = 0, lastY = 0, downX = 0, downY = 0, lastProbeT = 0;
  let pinchDist = 0, pinchMidX = 0, pinchMidY = 0;
  let lastPickClickT = 0, lastPickClickX = 0, lastPickClickY = 0;

  function clearCanvasPointers() {
    canvasPointers.clear();
    isDragging = false;
    primaryPointerId = null;
    sunDragging = false;
    surveyDragging = false;
    strikeTouchAiming = false;
    hadMultiTouch = false;
    pinchDist = 0;
    sim.shipSteerDrag.active = false;
    sim.shipSteerDrag.dx = 0;
    sim.shipSteerDrag.dy = 0;
  }

  function initPinchFromCanvasPointers() {
    const it = canvasPointers.values();
    const p1 = it.next().value;
    const p2 = it.next().value;
    if (!p1 || !p2) return;
    pinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    pinchMidX = (p1.x + p2.x) * 0.5;
    pinchMidY = (p1.y + p2.y) * 0.5;
  }

  simCanvas.addEventListener('pointerdown', (e) => {
    unlockAudioOnGesture();
    canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { simCanvas.setPointerCapture(e.pointerId); } catch (_) {}

    if (canvasPointers.size >= 2) {
      hadMultiTouch = true;
      isDragging = true;
      sunDragging = false;
      surveyDragging = false;
      strikeTouchAiming = false;
      sim.shipSteerDrag.active = false;
      sim.shipSteerDrag.dx = 0;
      sim.shipSteerDrag.dy = 0;
      probeTooltip.classList.add('hidden');
      sim.hoverTarget = null;
      if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; }
      initPinchFromCanvasPointers();
      return;
    }

    isDragging = true;
    primaryPointerId = e.pointerId;
    hadMultiTouch = false;
    sunDragging = e.shiftKey;
    const isTouchStrikeAim = (e.pointerType === 'touch') && sim.mode === 'survey' && !sim.disintegrated &&
      (sim.surveyStrikeState === 'targeting' || sim.surveyStrikeState === 'armed');
    strikeTouchAiming = isTouchStrikeAim;
    surveyDragging = sim.mode === 'survey' && !e.shiftKey && !isTouchStrikeAim;
    dragMoved = 0;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;

    if (strikeTouchAiming) {
      const aim = sim.raycastSurveyPoint(e.clientX, e.clientY);
      if (aim) {
        sim.surveyAimTarget = aim;
        if (sim.surveyStrikeState === 'armed') sim.pickSurveyStrikeTarget(aim);
        sim.needsRender = true;
      }
    }
  });

  simCanvas.addEventListener('pointermove', (e) => {
    const tracked = canvasPointers.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
    }

    // 2-Finger Touch Gestures: Pinch-to-Zoom + 2-Finger Centroid Sun Rotation (Globe/Cutaway/Slice/Horizon/Spawn Picker)
    if (canvasPointers.size >= 2) {
      const it = canvasPointers.values();
      const p1 = it.next().value;
      const p2 = it.next().value;
      if (p1 && p2) {
        const newDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const newMidX = (p1.x + p2.x) * 0.5;
        const newMidY = (p1.y + p2.y) * 0.5;
        if (sim.mode !== 'survey') {
          if (pinchDist > 12 && newDist > 12) {
            const ratio = Math.max(0.82, Math.min(1.22, pinchDist / newDist));
            sim.targetDist = Math.max(1.55, Math.min(9.5, sim.targetDist * ratio));
            updateZoomLabel();
          }
          const mdx = newMidX - pinchMidX;
          const mdy = newMidY - pinchMidY;
          if (Math.abs(mdx) > 0.2 || Math.abs(mdy) > 0.2) {
            sim.sunAz -= mdx * 0.009;
            sim.sunEl = Math.max(-1.15, Math.min(1.15, sim.sunEl - mdy * 0.008));
            sim.updateSunDir();
          }
          sim.needsRender = true;
        }
        pinchDist = newDist;
        pinchMidX = newMidX;
        pinchMidY = newMidY;
      }
      return;
    }

    if (isDragging) {
      if (e.pointerId !== primaryPointerId) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      dragMoved += Math.hypot(dx, dy);
      lastX = e.clientX; lastY = e.clientY;
      if (strikeTouchAiming) {
        const aim = sim.raycastSurveyPoint(e.clientX, e.clientY);
        if (aim) {
          sim.surveyAimTarget = aim;
          if (sim.surveyStrikeState === 'armed') sim.pickSurveyStrikeTarget(aim);
          sim.needsRender = true;
        }
        return;
      }
      if (surveyDragging) {
        if (dragMoved > 6) {
          sim.shipSteerDrag.active = true;
          sim.shipSteerDrag.dx = Math.max(-1, Math.min(1, (e.clientX - downX) / 140));
          sim.shipSteerDrag.dy = Math.max(-1, Math.min(1, (e.clientY - downY) / 140));
        }
        return;
      }
      if (sunDragging) {
        sim.sunAz -= dx * 0.009;
        sim.sunEl = Math.max(-1.15, Math.min(1.15, sim.sunEl - dy * 0.008));
        sim.updateSunDir();
      } else {
        sim.targetYaw -= dx * 0.0068;
        sim.targetPitch = Math.max(-1.38, Math.min(1.38, sim.targetPitch + dy * 0.0068));
        sim.needsRender = true;
      }
      probeTooltip.classList.add('hidden');
      sim.hoverTarget = null;
      if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; }
      return;
    }

    // Skip hover probes for coarse touch pointers when not dragging
    if (e.pointerType === 'touch') return;

    // Throttled ~35ms hover probe (zero layout thrash!)
    const now = performance.now();
    if (now - lastProbeT < 35) return;
    lastProbeT = now;

    if (sim.surveyPickMode) {
      probeTooltip.classList.add('hidden');
      sim.hoverTarget = null;
      if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; }
      const nearSite = sim.pickImpactSiteAtScreen(e.clientX, e.clientY, 22);
      if (nearSite) {
        sim.spawnHoverSiteId = nearSite.id;
        sim.spawnHoverDir = nearSite.dir;
      } else {
        sim.spawnHoverSiteId = null;
        const hit = sim.raycastEarth(e.clientX, e.clientY);
        if (hit && !hit.onCut) {
          const l = Math.hypot(hit.x, hit.y, hit.z) || 1;
          sim.spawnHoverDir = [hit.x / l, hit.y / l, hit.z / l];
        } else {
          sim.spawnHoverDir = null;
        }
      }
      sim.needsRender = true;
      return;
    }

    if (sim.mode === 'survey') {
      probeTooltip.classList.add('hidden');
      sim.hoverTarget = null;
      if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; }
      if (sim.surveyStrikeState === 'targeting' && !document.body.classList.contains('hud-hidden') && !sim.disintegrated) {
        sim.surveyAimTarget = sim.raycastSurveyPoint(e.clientX, e.clientY);
      } else {
        sim.surveyAimTarget = null;
      }
      return;
    }

    if (document.body.classList.contains('hud-hidden') || sim.disintegrated) {
      probeTooltip.classList.add('hidden');
      sim.hoverTarget = null;
      if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; }
      return;
    }

    // Hover check for ANY orbiting 3D companion moon or parent planet!
    if (sim.mode !== 'horizon') {
      const rect = simCanvas.getBoundingClientRect();
      const dpr = simCanvas.width / Math.max(1, rect.width);
      const compInfos = sim.getCompanionScreenInfos(simCanvas.width, simCanvas.height, dpr);
      const ptrX = (e.clientX - rect.left) * dpr;
      const ptrY = (e.clientY - rect.top) * dpr;
      let hitComp = null;
      for (let ci = 0; ci < compInfos.length; ci++) {
        const ciObj = compInfos[ci];
        if (Math.hypot(ciObj.x - ptrX, ciObj.y - ptrY) <= Math.max(22 * dpr, ciObj.rPx * 1.15)) {
          hitComp = ciObj;
          break;
        }
      }
      if (hitComp) {
        if (!sim.companionHover || sim.companionHoverKey !== hitComp.comp.key) {
          sim.companionHover = true;
          sim.companionHoverKey = hitComp.comp.key;
          simCanvas.style.cursor = 'pointer';
          sim.needsRender = true;
        }
        probeTooltip.classList.add('hidden');
        if (sim.hoverTarget) { sim.hoverTarget = null; sim.needsRender = true; }
        return;
      } else if (sim.companionHover) {
        sim.companionHover = false;
        sim.companionHoverKey = '';
        simCanvas.style.cursor = '';
        sim.needsRender = true;
      }
    }

    const info = sim.probeAt(e.clientX, e.clientY);
    if (info) {
      probeLayerEl.textContent    = info.layer;
      probeTempEl.textContent     = `${info.temp.toLocaleString()} K`;
      probeStateEl.textContent    = info.state;
      probeExtraLblEl.textContent = info.extraLabel;
      probeExtraEl.textContent    = info.extraVal;
      probeTooltip.style.left = `${Math.min(window.innerWidth - 185, e.clientX + 16)}px`;
      probeTooltip.style.top  = `${Math.min(window.innerHeight - 98, e.clientY + 16)}px`;
      probeTooltip.classList.remove('hidden');
      sim.hoverTarget = info.hit;
      sim.needsRender = true;
    } else {
      probeTooltip.classList.add('hidden');
      if (sim.hoverTarget) { sim.hoverTarget = null; sim.needsRender = true; }
    }
  });

  const endDrag = (e) => {
    if (e && canvasPointers.has(e.pointerId)) {
      canvasPointers.delete(e.pointerId);
    }

    // If one finger lifts after a 2-finger pinch, smoothly re-anchor single-finger orbit with zero view jump!
    if (canvasPointers.size === 1) {
      const [remId, remPt] = canvasPointers.entries().next().value;
      primaryPointerId = remId;
      isDragging = true;
      sunDragging = false;
      strikeTouchAiming = false;
      surveyDragging = (sim.mode === 'survey');
      lastX = downX = remPt.x;
      lastY = downY = remPt.y;
      pinchDist = 0;
      return;
    }
    if (canvasPointers.size >= 2) {
      initPinchFromCanvasPointers();
      return;
    }

    if (!isDragging) return;
    const wasSun = sunDragging;
    const wasSurvey = surveyDragging;
    const wasTouchStrike = strikeTouchAiming;
    const wasMulti = hadMultiTouch;
    isDragging = false;
    primaryPointerId = null;
    sunDragging = false;
    surveyDragging = false;
    strikeTouchAiming = false;
    hadMultiTouch = false;
    pinchDist = 0;
    sim.shipSteerDrag.active = false;
    sim.shipSteerDrag.dx = 0;
    sim.shipSteerDrag.dy = 0;

    if (wasMulti) return; // Suppress accidental tap-to-impact / tap-to-spawn after any 2-finger gesture!

    if (wasTouchStrike) {
      // Lock the final finger position as the armed Strike spot (NEVER fires until user taps Confirm!)
      if (e && e.type === 'pointerup' && (sim.surveyStrikeState === 'targeting' || sim.surveyStrikeState === 'armed')) {
        const aim = sim.raycastSurveyPoint(e.clientX, e.clientY) || sim.surveyAimTarget;
        if (aim) sim.pickSurveyStrikeTarget(aim);
      }
      return;
    }

    const tapThresh = (e && e.pointerType === 'touch') ? 10 : 6;
    if (wasSurvey) {
      if (dragMoved <= tapThresh && e && e.type === 'pointerup' && (sim.surveyStrikeState === 'targeting' || sim.surveyStrikeState === 'armed')) {
        const aim = sim.raycastSurveyPoint(e.clientX, e.clientY);
        if (aim) sim.pickSurveyStrikeTarget(aim);
      }
      return;
    }
    if (!wasSun && dragMoved < tapThresh && e && e.type === 'pointerup') {
      // Allow clicking ANY orbiting 3D companion moon or parent planet in Globe/Cutaway/Slice mode to navigate!
      if (!sim.surveyPickMode && sim.mode !== 'horizon') {
        const rect = simCanvas.getBoundingClientRect();
        const dpr = simCanvas.width / Math.max(1, rect.width);
        const compInfos = sim.getCompanionScreenInfos(simCanvas.width, simCanvas.height, dpr);
        const ptrX = (e.clientX - rect.left) * dpr;
        const ptrY = (e.clientY - rect.top) * dpr;
        for (let ci = 0; ci < compInfos.length; ci++) {
          const ciObj = compInfos[ci];
          if (Math.hypot(ciObj.x - ptrX, ciObj.y - ptrY) <= Math.max(22 * dpr, ciObj.rPx * 1.15)) {
            sim.companionHover = false;
            sim.companionHoverKey = '';
            simCanvas.style.cursor = '';
            selectBodyByKey(ciObj.comp.key);
            return;
          }
        }
      }
      const hit = sim.raycastEarth(e.clientX, e.clientY);
      if (sim.surveyPickMode) {
        const nowClick = performance.now();
        const isDbl = (nowClick - lastPickClickT < 340) && Math.hypot(e.clientX - lastPickClickX, e.clientY - lastPickClickY) < 22;
        const nearSite = sim.pickImpactSiteAtScreen(e.clientX, e.clientY, 26);
        if (nearSite) {
          selectSpawnImpactSite(nearSite, false);
          if (isDbl) { lastPickClickT = 0; confirmLaunchSurvey(); return; }
          lastPickClickT = nowClick; lastPickClickX = e.clientX; lastPickClickY = e.clientY;
          return;
        }
        if (hit && !hit.onCut) {
          const l = Math.hypot(hit.x, hit.y, hit.z) || 1;
          sim.spawnBeaconDir = [hit.x / l, hit.y / l, hit.z / l];
          sim.spawnSelectedSiteId = null;
          if (spawnImpactSelect) spawnImpactSelect.value = '';
          updateSpawnLabel();
          sim.needsRender = true;
          if (isDbl) { lastPickClickT = 0; confirmLaunchSurvey(); return; }
          lastPickClickT = nowClick; lastPickClickX = e.clientX; lastPickClickY = e.clientY;
        }
        return;
      }
      if (hit) requestStrikeWithGuard(() => sim.launchImpactor([hit.x, hit.y, hit.z], false, !!hit.onCut, hit.cutN || null));
      else if (sim.disintegrated) sim.launchImpactor(); // shows helpful Reset toast
    }
  };
  simCanvas.addEventListener('pointerup', endDrag);
  simCanvas.addEventListener('pointercancel', endDrag);
  simCanvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    probeTooltip.classList.add('hidden');
    sim.surveyAimTarget = null;
    if (sim.companionHover) { sim.companionHover = false; simCanvas.style.cursor = ''; sim.needsRender = true; }
    if (sim.hoverTarget) { sim.hoverTarget = null; sim.needsRender = true; }
  });

  simCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (sim.mode === 'survey') {
      // Smooth clamped logarithmic wheel throttle (no macOS trackpad runaway!)
      const d = Math.max(-120, Math.min(120, e.deltaY));
      if (d < 0) {
        if (sim.shipTargetMph < 10) sim.shipTargetMph = Math.min(45, sim.shipTargetMph + (-d) * 0.25);
        else sim.shipTargetMph = Math.min(134217728, sim.shipTargetMph * Math.exp(-d * 0.0028));
        sim.shipThrottlePulse = Math.min(1.0, sim.shipThrottlePulse + Math.min(0.55, (-d) * 0.008));
      } else {
        if (sim.shipTargetMph <= 15) sim.shipTargetMph = Math.max(0, sim.shipTargetMph - d * 0.25);
        else sim.shipTargetMph = Math.max(0, sim.shipTargetMph * Math.exp(-d * 0.0028));
        if (sim.shipSpeedMph > 1.5) sim.shipThrottlePulse = Math.max(-1.0, sim.shipThrottlePulse - Math.min(0.55, d * 0.008));
      }
      sim.needsRender = true;
      return;
    }
    const factor = e.deltaY > 0 ? 1.1 : 1 / 1.1;
    sim.targetDist = Math.max(1.55, Math.min(9.5, sim.targetDist * factor));
    updateZoomLabel();
    sim.needsRender = true;
  }, { passive: false });

  // ---- Telemetry HUD ----
  const barCrust    = document.getElementById('barCrust');
  const barOcean    = document.getElementById('barOcean');
  const barAtmo     = document.getElementById('barAtmo');
  const barCore     = document.getElementById('barCore');
  const statCrust   = document.getElementById('statCrust');
  const statOcean   = document.getElementById('statOcean');
  const statAtmo    = document.getElementById('statAtmo');
  const statCore    = document.getElementById('statCore');
  const statPeak    = document.getElementById('statPeakTemp');
  const statBinding = document.getElementById('statBinding');
  const statOrbital = document.getElementById('statOrbital');
  const statPerf    = document.getElementById('statPerf');
  const catBadge    = document.getElementById('cataclysmBadge');

  let fpsFrames = 0, fpsLast = performance.now(), fpsVal = 30;

  const hudPrev = {};
  function setTxt(el, key, val) {
    if (el && hudPrev[key] !== val) { el.textContent = val; hudPrev[key] = val; }
  }
  function setBar(el, key, pct) {
    if (el && hudPrev[key] !== pct) { el.style.width = `${pct}%`; hudPrev[key] = pct; }
  }

  function updateHUD() {
    const t = sim.getTelemetry();
    setBar(barCrust, 'bc', t.crustPct);
    setBar(barOcean, 'bo', t.oceanPct);
    setBar(barAtmo, 'ba', t.atmoPct);
    setBar(barCore, 'bco', t.corePct);

    setTxt(statCrust, 'sc', `${t.crustPct}%`);
    setTxt(statOcean, 'so', `${t.oceanPct}%`);
    setTxt(statAtmo, 'sa', `${t.atmoPct}%`);
    setTxt(statCore, 'sco', `${t.corePct}%`);
    setTxt(statPeak, 'sp', `${Math.round(sim.peakTemp).toLocaleString()} K`);
    const bindStr = sim.bindingPctTotal >= 100
      ? `${Math.round(sim.bindingPctTotal)}%`
      : sim.bindingPctTotal >= 1 ? `${sim.bindingPctTotal.toFixed(1)}%` : `${sim.bindingPctTotal.toFixed(3)}%`;
    setTxt(statBinding, 'sb', bindStr);
    setTxt(statOrbital, 'sor', `${sim.orbitalCount} / ${sim.escapedCount}`);

    if (!pauseMenuOpen) {
      const stateStr = sim.paused ? 'Paused' : (sim.isActiveWork() ? 'Active' : 'Eco Idle');
      setTxt(statPerf, 'spf', sim.paused ? 'Paused · 0 fps' : `${stateStr} · ${fpsVal} fps`);
    }

    setTxt(catBadge, 'cb', t.status);
    const badgeCls = 'status-badge' + (t.level === 'crit' ? ' crit' : t.level === 'warn' ? ' warn' : '');
    if (hudPrev.cbc !== badgeCls) { catBadge.className = badgeCls; hudPrev.cbc = badgeCls; }

    // Update discrete Starfield/Elite Survey speed pill + accessible telemetry attributes (diff-checked, zero CPU noise!)
    if (sim.mode === 'survey' && fltSpeedEl) {
      const agl = sim._lastAgl || 0;
      const isLanded = sim.shipState === 'landed';
      btnLevelEl?.classList.toggle('hidden', isLanded);
      const spdBtnSt = getSpeedBtnState();
      if (spdBtnSt !== lastSpeedBtnState) {
        lastSpeedBtnState = spdBtnSt;
        syncSpeedButtonsUI(spdBtnSt);
      }
      const altStr = formatAltitude(agl, isLanded, sim.getBodyRadiusKm());
      const biomeStr = sim._biomeCacheStr || sim.getShipBiome(sim._lastNad);
      const hullK = Math.round(Number.isFinite(sim.shipHullK) ? sim.shipHullK : 288);
      const spdText = formatShipSpeed(sim.shipSpeedMph);
      if (spdText !== lastSpeedText) {
        fltSpeedEl.textContent = spdText;
        lastSpeedText = spdText;
      }
      const spdCol = sim.shipHeat > 0.55 ? '#ff8b4a' : (sim.shipHeat > 0.18 ? '#ffbe78' : '');
      if (hudPrev.scol !== spdCol) { fltSpeedEl.style.color = spdCol; hudPrev.scol = spdCol; }
      if (surveyDockEl) {
        if (hudPrev.da !== altStr) { surveyDockEl.dataset.alt = altStr; hudPrev.da = altStr; }
        if (hudPrev.db !== biomeStr) { surveyDockEl.dataset.biome = biomeStr; hudPrev.db = biomeStr; }
        const hStr = `${hullK} K`;
        if (hudPrev.dh !== hStr) { surveyDockEl.dataset.hullK = hStr; hudPrev.dh = hStr; }
        if (hudPrev.ds !== sim.shipState) { surveyDockEl.dataset.state = sim.shipState; hudPrev.ds = sim.shipState; }
        if (hudPrev.dz !== sim.shipAtmoZone) { surveyDockEl.dataset.zone = sim.shipAtmoZone; hudPrev.dz = sim.shipAtmoZone; }
        const cfStr = sim.shipCloudFog.toFixed(2);
        if (hudPrev.dc !== cfStr) { surveyDockEl.dataset.cloudFog = cfStr; hudPrev.dc = cfStr; }
      }
    }
  }

  let lastSpeedText = '';
  let lastSpeedBtnState = '';
  applyPreset('chicxulub');
  syncBodyUI(sim.body);
  setSpaceNavMode('off');
  syncPausePrefs();
  updateHUD();

  // ---- Adaptive Thermal-Friendly Frame Loop (Hard 60 FPS ProMotion Cap + 3-Tier Thermal Idle: 60 / 20 / 10 / 0 FPS) ----
  let lastRender = performance.now();
  let lastInteractT = performance.now();
  let hudTick = 0;

  const markInteract = () => { lastInteractT = performance.now(); };
  window.addEventListener('pointerdown', markInteract, { passive: true });
  window.addEventListener('pointermove', markInteract, { passive: true });
  window.addEventListener('keydown', markInteract, { passive: true });
  window.addEventListener('wheel', markInteract, { passive: true });

  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden || sim.contextLost) { lastRender = now; return; }

    // True 0 FPS GPU sleep when paused & camera stationary!
    if (sim.paused && !sim.isCameraMoving() && !sim.needsRender) {
      lastRender = now;
      return;
    }

    const elapsed = now - lastRender;
    // Hard 60 FPS cap (NEVER burn 120Hz ProMotion MacBook GPUs even when needsRender is set!)
    if (elapsed < 15.8) return;

    const active = sim.isActiveWork();
    const deepIdle = !active && (!document.hasFocus() || (now - lastInteractT) > 15000);
    const minInterval = active ? 15.8 : (deepIdle ? 100.0 : 48.0);
    if (elapsed < minInterval && !sim.needsRender) return;

    const dt = Math.min(0.05, elapsed / 1000);
    lastRender = now;

    sim.step(dt);
    sim.render();

    // Sync live Survey speed readout & contextual [- / Stop] [+ / Takeoff] buttons smoothly every frame (only touches DOM when changed!)
    if (sim.mode === 'survey' && fltSpeedEl) {
      const spdText = formatShipSpeed(sim.shipSpeedMph);
      if (spdText !== lastSpeedText) {
        fltSpeedEl.textContent = spdText;
        lastSpeedText = spdText;
      }
      const spdBtnSt = getSpeedBtnState();
      if (spdBtnSt !== lastSpeedBtnState) {
        lastSpeedBtnState = spdBtnSt;
        syncSpeedButtonsUI(spdBtnSt);
      }
    }

    fpsFrames++;
    if (now - fpsLast >= 600) {
      fpsVal = Math.round((fpsFrames * 1000) / (now - fpsLast));
      fpsFrames = 0;
      fpsLast = now;
    }

    hudTick++;
    if (hudTick % 10 === 0) updateHUD();
  }
  requestAnimationFrame(loop);
})();
