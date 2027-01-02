// ============================================================================
// GlobaStrike Shared WebAudio Synthesizer & Persistent Preset Store
// Used by both index.html (GlobaStrike Simulator) and sound-studio.html
// ============================================================================
(function (global) {
  'use strict';

  const IS_MOBILE = (typeof window !== 'undefined') &&
    ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
     /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));

  function smoothstepCPU(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  const DEFAULT_ENGINE_TUNE = {
    wave: 'warm', baseHz: 43, revSpan: 24, subBass: 18, cutoff: 340, reso: 16, drive: 14,
    fiveCyl: 0, fifth: 6, upper: 0, rasp: 43, turbine: 0, chords: 0,
    chugHz: 9.05, chugMinHz: 8.1, chugMaxHz: 10, chugVar: 45,
    pitchVar: 71, cutVar: 78,
    chugAmt: 34, lope: 79, drift: 50, idleHz: 26, idleLvl: 42, vol: 59,
    // Atmospheric Wind & Cabin Space
    windVol: 18, windTone: 0, windGust: 28, crackleLvl: 100, cabinSpace: 18,
    // Roll / Yaw / Pitch Jets & Flight FX
    jetsVol: 95, jetsPunch: 72, jetsTone: 48, jetsWidth: 86, burbleLvl: 112, foleyLvl: 95,
    // Custom 6-Gear Profiles (0=N, 1=G1 .. 5=G5) baked from Diesel Continent Custom (whirring overtones tamed!)
    gearMap: [
      { custom: true, pitchHz: 26,  chugMinHz: 0.8,  chugMaxHz: 1.4,  chugAmt: 2,  cutoff: 90,  subBass: 0,  rasp: 18, turbine: 0 },
      { custom: true, pitchHz: 70,  chugMinHz: 1.3,  chugMaxHz: 3.7,  chugAmt: 9,  cutoff: 140, subBass: 17, rasp: 27, turbine: 0 },
      { custom: true, pitchHz: 38,  chugMinHz: 1.7,  chugMaxHz: 3.4,  chugAmt: 24, cutoff: 298, subBass: 61, rasp: 3,  turbine: 0 },
      { custom: true, pitchHz: 74,  chugMinHz: 5.2,  chugMaxHz: 8.5,  chugAmt: 10, cutoff: 330, subBass: 13, rasp: 62, turbine: 0 },
      { custom: true, pitchHz: 92,  chugMinHz: 11.1, chugMaxHz: 13.4, chugAmt: 24, cutoff: 285, subBass: 7,  rasp: 34, turbine: 0 },
      { custom: true, pitchHz: 112, chugMinHz: 7.5,  chugMaxHz: 8.6,  chugAmt: 2,  cutoff: 350, subBass: 7,  rasp: 9,  turbine: 0 }
    ]
  };

  function computeAutoGearProfile(tn, gearIdx) {
    const g = Math.max(0, Math.min(5, gearIdx | 0));
    const baseHz = tn.baseHz !== undefined ? tn.baseHz : 48;
    const idleHz = tn.idleHz !== undefined ? tn.idleHz : 42;
    const baseChugAmt = tn.chugAmt !== undefined ? tn.chugAmt : 48;
    const baseCutoff  = tn.cutoff  !== undefined ? tn.cutoff  : 380;
    const baseSubBass = tn.subBass !== undefined ? tn.subBass : 78;
    const baseRasp    = tn.rasp    !== undefined ? tn.rasp    : 36;
    const baseTurbine = tn.turbine !== undefined ? tn.turbine : 0;
    const cMin = tn.chugMinHz !== undefined ? tn.chugMinHz : Math.max(0.8, (tn.chugHz || 4.4) * 0.78);
    const cMax = tn.chugMaxHz !== undefined ? tn.chugMaxHz : Math.min(18.0, (tn.chugHz || 4.4) * 1.24);
    const lo = Math.min(cMin, cMax), hi = Math.max(cMin, cMax);
    if (g === 0) {
      return {
        custom: false,
        pitchHz: Math.round(idleHz),
        chugMinHz: +(Math.max(0.8, lo * 0.56)).toFixed(1),
        chugMaxHz: +(Math.max(1.4, hi * 0.68)).toFixed(1),
        chugAmt: Math.round(Math.max(0, baseChugAmt * 0.55)),
        cutoff: Math.round(Math.max(115, baseCutoff * 0.44)),
        subBass: Math.round(Math.max(0, baseSubBass * 0.78)),
        rasp: Math.round(Math.max(0, baseRasp * 0.28)),
        turbine: 0
      };
    }
    const gScale = 0.78 + (g - 1) * 0.24; // G1=0.78x .. G5=1.74x chug speed progression
    const cutScale = 0.82 + (g - 1) * 0.14;
    const chugAmtScale = g >= 4 ? (1.0 - (g - 3) * 0.10) : 1.0;
    return {
      custom: false,
      pitchHz: Math.round(Math.max(24, Math.min(160, baseHz + g * (baseHz * 0.135)))),
      chugMinHz: +(Math.max(0.8, Math.min(18.0, lo * gScale))).toFixed(1),
      chugMaxHz: +(Math.max(1.0, Math.min(18.0, hi * gScale * 1.08))).toFixed(1),
      chugAmt: Math.round(Math.max(0, Math.min(100, baseChugAmt * chugAmtScale))),
      cutoff: Math.round(Math.max(90, Math.min(2400, baseCutoff * cutScale))),
      subBass: Math.round(Math.max(0, Math.min(140, baseSubBass))),
      rasp: Math.round(Math.max(0, Math.min(120, baseRasp * (0.85 + g * 0.06)))),
      turbine: Math.round(Math.max(0, Math.min(120, baseTurbine * (0.55 + g * 0.18))))
    };
  }

  const DEFAULT_STRIKE_TUNE = {
    subWeight: 88,
    punch: 52,
    tone: 46,
    rumbleLvl: 90,
    rumbleDur: 110,
    echoAmt: 76,
    vol: 92
  };

  function normalizeEngineTune(raw) {
    const out = Object.assign({}, DEFAULT_ENGINE_TUNE, raw && typeof raw === 'object' ? raw : {});
    // Seamless migration from single scalar chugHz -> [chugMinHz .. chugMaxHz] range
    if (!raw || raw.chugMinHz === undefined || raw.chugMaxHz === undefined) {
      const cBase = Number.isFinite(out.chugHz) ? out.chugHz : 4.4;
      if (!raw || raw.chugMinHz === undefined) out.chugMinHz = +(Math.max(0.8, cBase * 0.78)).toFixed(1);
      if (!raw || raw.chugMaxHz === undefined) out.chugMaxHz = +(Math.min(18.0, cBase * 1.26)).toFixed(1);
    }
    if (out.chugMinHz > out.chugMaxHz) {
      const tmp = out.chugMinHz; out.chugMinHz = out.chugMaxHz; out.chugMaxHz = tmp;
    }
    out.chugHz = +((out.chugMinHz + out.chugMaxHz) * 0.5).toFixed(2);
    // Deep-clone and normalize 6-slot per-gear map (0=N, 1=G1..5=G5)
    const srcMap = Array.isArray(raw && raw.gearMap) ? raw.gearMap : [];
    const gm = [];
    for (let g = 0; g < 6; g++) {
      const autoG = computeAutoGearProfile(out, g);
      const sg = srcMap[g] && typeof srcMap[g] === 'object' ? srcMap[g] : null;
      if (sg && sg.custom) {
        const mn = Number.isFinite(sg.chugMinHz) ? Math.max(0.8, Math.min(18.0, sg.chugMinHz)) : autoG.chugMinHz;
        const mx = Number.isFinite(sg.chugMaxHz) ? Math.max(0.8, Math.min(18.0, sg.chugMaxHz)) : autoG.chugMaxHz;
        gm.push({
          custom: true,
          pitchHz: Number.isFinite(sg.pitchHz) ? Math.max(24, Math.min(160, sg.pitchHz)) : autoG.pitchHz,
          chugMinHz: +Math.min(mn, mx).toFixed(1),
          chugMaxHz: +Math.max(mn, mx).toFixed(1),
          chugAmt: Number.isFinite(sg.chugAmt) ? Math.max(0, Math.min(100, sg.chugAmt)) : autoG.chugAmt,
          cutoff: Number.isFinite(sg.cutoff) ? Math.max(90, Math.min(2400, sg.cutoff)) : autoG.cutoff,
          subBass: Number.isFinite(sg.subBass) ? Math.max(0, Math.min(140, sg.subBass)) : autoG.subBass,
          rasp: Number.isFinite(sg.rasp) ? Math.max(0, Math.min(120, sg.rasp)) : autoG.rasp,
          turbine: Number.isFinite(sg.turbine) ? Math.max(0, Math.min(120, sg.turbine)) : autoG.turbine
        });
      } else {
        gm.push(autoG);
      }
    }
    out.gearMap = gm;
    return out;
  }

  function normalizeStrikeTune(raw) {
    if (!raw || typeof raw !== 'object') return Object.assign({}, DEFAULT_STRIKE_TUNE);
    // Already new lean 7-key schema
    if (raw.subWeight !== undefined || raw.punch !== undefined || raw.rumbleLvl !== undefined) {
      return Object.assign({}, DEFAULT_STRIKE_TUNE, raw);
    }
    // Seamless migration from legacy 15-key strike presets saved in localStorage
    const subLvl = raw.subLvl !== undefined ? raw.subLvl : 88;
    const bodyLvl = raw.bodyLvl !== undefined ? raw.bodyLvl : 86;
    const bodyCut = raw.bodyCut !== undefined ? raw.bodyCut : 155;
    const crack = raw.crack !== undefined ? raw.crack : 24;
    const quakeLvl = raw.quakeLvl !== undefined ? raw.quakeLvl : 88;
    const aftLvl = raw.aftermathLvl !== undefined ? raw.aftermathLvl : 90;
    const quakeDur = raw.quakeDur !== undefined ? raw.quakeDur : 110;
    const aftDur = raw.aftermathDur !== undefined ? raw.aftermathDur : 110;
    const echoes = raw.echoes !== undefined ? raw.echoes : 3;
    const echoLvl = raw.echoLvl !== undefined ? raw.echoLvl : 76;
    return {
      subWeight: Math.max(0, Math.min(140, Math.round(subLvl))),
      punch: Math.max(0, Math.min(120, Math.round(crack * 0.72 + bodyLvl * 0.36))),
      tone: Math.max(0, Math.min(100, Math.round(((bodyCut - 80) / 300) * 100))),
      rumbleLvl: Math.max(0, Math.min(140, Math.round((quakeLvl + aftLvl) * 0.5))),
      rumbleDur: Math.max(40, Math.min(180, Math.round((quakeDur + aftDur) * 0.5))),
      echoAmt: echoes <= 0 ? 0 : Math.max(0, Math.min(140, Math.round(echoLvl))),
      vol: Math.max(20, Math.min(140, Math.round(raw.vol !== undefined ? raw.vol : 92)))
    };
  }

  const ENGINE_FACTORY_PRESETS = [
    { id: 'builtin:continent',   name: 'Diesel Continent', builtin: true, data: normalizeEngineTune({ wave: 'warm', baseHz: 30, revSpan: 24, subBass: 110, cutoff: 310, reso: 18, drive: 62, fiveCyl: 6, fifth: 14, upper: 4, rasp: 64, turbine: 0, chords: 0, chugHz: 2.3, chugMinHz: 1.7, chugMaxHz: 3.1, chugVar: 62, pitchVar: 34, cutVar: 42, chugAmt: 72, lope: 78, drift: 58, idleHz: 26, idleLvl: 42, vol: 82, windVol: 78, windTone: 42, windGust: 56, jetsVol: 95, jetsPunch: 72, jetsTone: 48, jetsWidth: 86, burbleLvl: 112, cabinSpace: 18 }) },
    { id: 'builtin:audi',        name: 'Inline-5 Sport',  builtin: true, data: normalizeEngineTune({ wave: 'velvet', baseHz: 48, revSpan: 42, subBass: 78,  cutoff: 400, reso: 36, drive: 48, fiveCyl: 64, fifth: 46, upper: 38, rasp: 36, turbine: 24, chords: 38, chugHz: 4.4, chugAmt: 48, lope: 46, drift: 36, idleHz: 42, idleLvl: 34, vol: 78, windVol: 75, windTone: 52, windGust: 48, jetsVol: 95, jetsPunch: 68, jetsTone: 55, jetsWidth: 85, burbleLvl: 95, cabinSpace: 34 }) },
    { id: 'builtin:podracer',    name: 'Twin-Chug',       builtin: true, data: normalizeEngineTune({ wave: 'hollow', baseHz: 40, revSpan: 36, subBass: 84,  cutoff: 540, reso: 72, drive: 66, fiveCyl: 30, fifth: 38, upper: 30, rasp: 64, turbine: 32, chords: 22, chugHz: 5.8, chugAmt: 90, lope: 82, drift: 44, idleHz: 36, idleLvl: 36, vol: 84, windVol: 88, windTone: 58, windGust: 72, jetsVol: 105, jetsPunch: 88, jetsTone: 62, jetsWidth: 92, burbleLvl: 115, cabinSpace: 28 }) },
    { id: 'builtin:v8',          name: 'Muscle V8',       builtin: true, data: normalizeEngineTune({ wave: 'warm',   baseHz: 36, revSpan: 32, subBass: 92,  cutoff: 380, reso: 46, drive: 72, fiveCyl: 16, fifth: 64, upper: 26, rasp: 56, turbine: 10, chords: 14, chugHz: 4.1, chugAmt: 76, lope: 88, drift: 48, idleHz: 34, idleLvl: 38, vol: 82, windVol: 72, windTone: 44, windGust: 54, jetsVol: 92, jetsPunch: 78, jetsTone: 46, jetsWidth: 80, burbleLvl: 120, cabinSpace: 32 }) },
    { id: 'builtin:velvet',      name: 'Velvet Sub',      builtin: true, data: normalizeEngineTune({ wave: 'hollow', baseHz: 34, revSpan: 24, subBass: 110, cutoff: 280, reso: 36, drive: 76, fiveCyl: 20, fifth: 44, upper: 16, rasp: 18, turbine: 12, chords: 50, chugHz: 2.6, chugAmt: 34, lope: 42, drift: 32, idleHz: 32, idleLvl: 36, vol: 80, windVol: 65, windTone: 38, windGust: 36, jetsVol: 86, jetsPunch: 56, jetsTone: 40, jetsWidth: 82, burbleLvl: 70, cabinSpace: 44 }) },
    { id: 'builtin:starship',    name: 'Starship Ion',    builtin: true, data: normalizeEngineTune({ wave: 'velvet', baseHz: 56, revSpan: 52, subBass: 72,  cutoff: 640, reso: 38, drive: 26, fiveCyl: 22, fifth: 74, upper: 56, rasp: 22, turbine: 78, chords: 96, chugHz: 3.0, chugAmt: 20, lope: 22, drift: 26, idleHz: 48, idleLvl: 36, vol: 76, windVol: 70, windTone: 62, windGust: 40, jetsVol: 98, jetsPunch: 64, jetsTone: 68, jetsWidth: 94, burbleLvl: 45, cabinSpace: 56 }) },
    { id: 'builtin:afterburner', name: 'Afterburner',     builtin: true, data: normalizeEngineTune({ wave: 'saw',    baseHz: 62, revSpan: 58, subBass: 68,  cutoff: 960, reso: 52, drive: 58, fiveCyl: 18, fifth: 45, upper: 68, rasp: 90, turbine: 88, chords: 38, chugHz: 7.2, chugAmt: 38, lope: 24, drift: 28, idleHz: 50, idleLvl: 32, vol: 78, windVol: 96, windTone: 74, windGust: 64, jetsVol: 102, jetsPunch: 80, jetsTone: 76, jetsWidth: 88, burbleLvl: 85, cabinSpace: 38 }) }
  ];

  const STRIKE_FACTORY_PRESETS = [
    { id: 'builtin:seismic',   name: 'Seismic Deep',   builtin: true, data: normalizeStrikeTune({ subWeight: 92,  punch: 54, tone: 44, rumbleLvl: 94,  rumbleDur: 118, echoAmt: 76,  vol: 94 }) },
    { id: 'builtin:subcannon', name: 'Sub Cannon',     builtin: true, data: normalizeStrikeTune({ subWeight: 128, punch: 38, tone: 24, rumbleLvl: 114, rumbleDur: 135, echoAmt: 58,  vol: 98 }) },
    { id: 'builtin:thunder',   name: 'Thunderclap',    builtin: true, data: normalizeStrikeTune({ subWeight: 82,  punch: 76, tone: 68, rumbleLvl: 88,  rumbleDur: 108, echoAmt: 118, vol: 94 }) },
    { id: 'builtin:crack',     name: 'Sharp Fracture', builtin: true, data: normalizeStrikeTune({ subWeight: 84,  punch: 106, tone: 86, rumbleLvl: 68, rumbleDur: 80,  echoAmt: 64,  vol: 92 }) }
  ];

  const STORAGE_KEY = 'globastrike_sound_studio_v1';

  function cloneData(obj) {
    return Object.assign({}, obj);
  }

  class SoundPresetStore {
    static get STORAGE_KEY() { return STORAGE_KEY; }
    static get ENGINE_FACTORY() { return ENGINE_FACTORY_PRESETS; }
    static get STRIKE_FACTORY() { return STRIKE_FACTORY_PRESETS; }
    static get DEFAULT_ENGINE() { return DEFAULT_ENGINE_TUNE; }
    static get DEFAULT_STRIKE() { return DEFAULT_STRIKE_TUNE; }

    static defaultState() {
      return {
        version: 4,
        activeEngineId: ENGINE_FACTORY_PRESETS[0].id,
        activeStrikeId: STRIKE_FACTORY_PRESETS[0].id,
        userEngine: [],
        userStrike: []
      };
    }

    static load() {
      try {
        const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
        if (!raw) return this.defaultState();
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return this.defaultState();
        const normEng = (p) => ({ id: p.id, name: p.name, builtin: false, data: normalizeEngineTune(p.data) });
        const normStr = (p) => ({ id: p.id, name: p.name, builtin: false, data: normalizeStrikeTune(p.data) });
        const savedVer = parsed.version || 1;
        let actEng = typeof parsed.activeEngineId === 'string' ? parsed.activeEngineId : ENGINE_FACTORY_PRESETS[0].id;
        // Migrate old factory default ('builtin:audi') cleanly to 'builtin:continent' while preserving any custom user preset!
        if (savedVer < 4 && actEng === 'builtin:audi') actEng = 'builtin:continent';
        return {
          version: 4,
          activeEngineId: actEng,
          activeStrikeId: typeof parsed.activeStrikeId === 'string' ? parsed.activeStrikeId : STRIKE_FACTORY_PRESETS[0].id,
          userEngine: Array.isArray(parsed.userEngine) ? parsed.userEngine.filter(p => p && p.id && p.name && p.data).map(normEng) : [],
          userStrike: Array.isArray(parsed.userStrike) ? parsed.userStrike.filter(p => p && p.id && p.name && p.data).map(normStr) : []
        };
      } catch (_) {
        return this.defaultState();
      }
    }

    static save(state) {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        }
      } catch (_) {}
      return state;
    }

    static list(kind, state = this.load()) {
      const factories = kind === 'strike' ? STRIKE_FACTORY_PRESETS : ENGINE_FACTORY_PRESETS;
      const users = kind === 'strike' ? state.userStrike : state.userEngine;
      const norm = kind === 'strike' ? normalizeStrikeTune : normalizeEngineTune;
      return [
        ...factories.map(p => ({ id: p.id, name: p.name, builtin: true, data: norm(p.data) })),
        ...users.map(p => ({ id: p.id, name: p.name, builtin: false, data: norm(p.data) }))
      ];
    }

    static getById(kind, id, state = this.load()) {
      const all = this.list(kind, state);
      return all.find(p => p.id === id) || all[0];
    }

    static getActive(kind, state = this.load()) {
      const id = kind === 'strike' ? state.activeStrikeId : state.activeEngineId;
      return this.getById(kind, id, state);
    }

    static select(kind, id) {
      const st = this.load();
      if (kind === 'strike') st.activeStrikeId = id;
      else st.activeEngineId = id;
      return this.save(st);
    }

    static create(kind, name, data, makeActive = true) {
      const st = this.load();
      const id = 'user:' + kind + ':' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      const norm = kind === 'strike' ? normalizeStrikeTune : normalizeEngineTune;
      const entry = { id, name: (name || 'Untitled Preset').trim().slice(0, 40), builtin: false, data: norm(data) };
      if (kind === 'strike') {
        st.userStrike.push(entry);
        if (makeActive) st.activeStrikeId = id;
      } else {
        st.userEngine.push(entry);
        if (makeActive) st.activeEngineId = id;
      }
      this.save(st);
      return entry;
    }

    static update(kind, id, data, newName = null) {
      const st = this.load();
      const arr = kind === 'strike' ? st.userStrike : st.userEngine;
      const item = arr.find(p => p.id === id);
      if (!item) return null;
      const norm = kind === 'strike' ? normalizeStrikeTune : normalizeEngineTune;
      if (data) item.data = norm(data);
      if (typeof newName === 'string' && newName.trim()) item.name = newName.trim().slice(0, 40);
      this.save(st);
      return item;
    }

    static clone(kind, id) {
      const st = this.load();
      const src = this.getById(kind, id, st);
      if (!src) return null;
      const baseName = src.name.replace(/\s*\(Copy(?:\s*\d+)?\)$/i, '');
      return this.create(kind, `${baseName} (Copy)`, src.data, true);
    }

    static remove(kind, id) {
      const st = this.load();
      const key = kind === 'strike' ? 'userStrike' : 'userEngine';
      st[key] = st[key].filter(p => p.id !== id);
      if (kind === 'strike' && st.activeStrikeId === id) st.activeStrikeId = STRIKE_FACTORY_PRESETS[0].id;
      if (kind === 'engine' && st.activeEngineId === id) st.activeEngineId = ENGINE_FACTORY_PRESETS[0].id;
      return this.save(st);
    }

    static applyToEngine(soundEngine) {
      if (!soundEngine) return;
      const st = this.load();
      const eng = this.getActive('engine', st);
      const str = this.getActive('strike', st);
      if (eng && eng.data && soundEngine.tune) {
        Object.assign(soundEngine.tune, normalizeEngineTune(eng.data));
        if (typeof soundEngine.applyTuneSettings === 'function') soundEngine.applyTuneSettings();
      }
      if (str && str.data && soundEngine.impactTune) {
        Object.assign(soundEngine.impactTune, normalizeStrikeTune(str.data));
      }
    }
  }

  class SoundEngine {
    constructor() {
      this.enabled = false;
      this.ctx = null;
      this.analyser = null;
      this.noiseBuf = null;
      this.crackleBuf = null;
      this.hissBuf = null;
      this.thunderBuf = null;
      this.fractureBuf = null;
      this.nozzleBuf = null;
      this.windBuf = null;
      this.nWaveBuf = null;
      this.jitterBuf = null;
      this.uiClickBuf = null;
      this.synthReady = false;
      this.prevGear = 0;
      this.prevSpeed = 0;
      this.prevSpeedTier = 0;
      this.lastBoomT = 0;
      this.shiftEnv = 0;
      this.shiftCut = 0;
      this.lastShiftT = 0;
      this._activeMix = 0;
      this._lastSkimT = 0;
      this._lastValveRollT = 0;
      this._lastValveYawT = 0;
      this._lastValvePitchT = 0;
      this._prevRollSign = 0;
      this._prevYawSign = 0;
      this._prevPitchSign = 0;
      this._rollBurnStartT = 0;
      this._yawBurnStartT = 0;
      this._pitchBurnStartT = 0;
      this._rollVar = { lpHz: 4400, hpHz: 28, bpMul: 1.0, bodyMul: 1.0 };
      this._yawVar  = { lpHz: 4400, hpHz: 28, bpMul: 1.0, bodyMul: 1.0 };
      this._lastImpactT = -1;
      this._lastWhooshT = -1;
      this._lastUiSfxT = 0;
      this._lastSliderTickT = 0;
      this._flightSilenced = true;
      this._warpActive = false;
      this._isSuspended = false;
      this._suspendTimer = null;
      this.revBlip = 0;
      this.revRelease = 0;
      this.nodes = null;
      this.impactTune = normalizeStrikeTune(DEFAULT_STRIKE_TUNE);
      this.tune = normalizeEngineTune(DEFAULT_ENGINE_TUNE);
      this._shaperCurve = new Float32Array(513);
      this._waves = null;
      this._lastWaveKey = '';
      this._lastDriveVal = -1;
      this._lastCabinSpace = -1;
      this._lastJetsVol = -1;
      this._vis = {
        f0: 48, vcfHz: 380, vcfQ: 1.4,
        windHz: 1800, windQ: 1.1, windLvl: 0,
        rollPan: 0, yawPan: 0, rollLvl: 0, yawLvl: 0, pitchLvl: 0,
        chugHz: 4.4, chugDepth: 0, aeroLoad: 0,
        lastImpact: null
      };
      this._varPhase = Math.random() * 100;
      // 4 uncoupled Ornstein-Uhlenbeck stochastic walkers + organic combustion micro-stutter state
      this._rwChug = 0;
      this._rwCut = 0;
      this._rwPitch = 0;
      this._rwTilt = 0;
      this._misfireTimer = 1.1 + Math.random() * 1.4;
      this._misfireEnv = 0;
      this._misfireDur = 0.055;
      this._misfireT = 0;
      // Voice-cap & multi-impact storm state
      this._activeAftermaths = [];
      this._recentImpactTs = [];
    }

    getAnalyser() {
      if (!this.ctx || !this.nodes || !this.nodes.safetyLimiter) return null;
      if (!this.analyser) {
        const an = this.ctx.createAnalyser();
        an.fftSize = 4096;
        an.smoothingTimeConstant = 0.78;
        an.minDecibels = -84;
        an.maxDecibels = -4;
        this.nodes.safetyLimiter.connect(an);
        this.analyser = an;
      }
      return this.analyser;
    }

    getVisualState() {
      this._vis.now = this.ctx ? this.ctx.currentTime : 0;
      return this._vis;
    }

    _autoDisconnect(src, ...nodes) {
      if (!src) return;
      src.onended = () => {
        src.onended = null;
        try { src.disconnect(); } catch (_) {}
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i]) {
            try { nodes[i].disconnect(); } catch (_) {}
          }
        }
      };
    }

    stopTransientVoices() {
      if (!this.ctx || !this._activeAftermaths || !this._activeAftermaths.length) return;
      const now = this.ctx.currentTime;
      for (let i = 0; i < this._activeAftermaths.length; i++) {
        const bed = this._activeAftermaths[i];
        try {
          if (bed.fadeGain) {
            bed.fadeGain.gain.cancelScheduledValues(now);
            bed.fadeGain.gain.setTargetAtTime(0.0001, now, 0.035);
          }
          if (bed.srcs) {
            for (let j = 0; j < bed.srcs.length; j++) {
              try { bed.srcs[j].stop(now + 0.14); } catch (_) {}
            }
          }
        } catch (_) {}
      }
      this._activeAftermaths.length = 0;
    }

    _registerAftermathBed(fadeGain, srcs, stopAt) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      // Prune already-finished beds
      for (let i = this._activeAftermaths.length - 1; i >= 0; i--) {
        if (this._activeAftermaths[i].stopAt <= now) this._activeAftermaths.splice(i, 1);
      }
      const maxBeds = IS_MOBILE ? 1 : 2;
      while (this._activeAftermaths.length >= maxBeds) {
        const old = this._activeAftermaths.shift();
        try {
          if (old.fadeGain) {
            old.fadeGain.gain.cancelScheduledValues(now);
            old.fadeGain.gain.setTargetAtTime(0.0001, now, 0.055);
          }
          if (old.srcs) {
            for (let j = 0; j < old.srcs.length; j++) {
              try { old.srcs[j].stop(now + 0.22); } catch (_) {}
            }
          }
        } catch (_) {}
      }
      this._activeAftermaths.push({ fadeGain, srcs, stopAt });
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
        const outNode = this.nodes.masterOut || this.nodes.master;
        if (this._isSuspended || !this.enabled) {
          this.stopTransientVoices();
          outNode.gain.setTargetAtTime(0.0001, now, 0.032);
          this._suspendTimer = setTimeout(() => {
            this._suspendTimer = null;
            if ((this._isSuspended || !this.enabled) && this.ctx && this.ctx.state === 'running') {
              this.ctx.suspend().catch(() => {});
            }
          }, 135);
        } else {
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          outNode.gain.setTargetAtTime(0.86, now, 0.075);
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

    // Instant (<0.5ms) user-gesture AudioContext unlock so heavy buffer synthesis can run behind pure black without making Play feel sticky!
    unlockContext() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      } catch (_) {}
    }

    init() {
      try {
        if (this.ctx && this.nodes) {
          if (!this._isSuspended && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          const outNode = this.nodes.masterOut || this.nodes.master;
          if (!this._isSuspended && outNode) outNode.gain.setTargetAtTime(0.86, this.ctx.currentTime, 0.10);
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = this.ctx || new AC();
        this.ctx = ctx;
        if (!this._isSuspended && ctx.state === 'suspended') ctx.resume().catch(() => {});
        const sr = ctx.sampleRate;
        const fadeLen = Math.max(64, Math.floor(sr * 0.064)); // 64 ms equal-power loop crossfade!
        const halfPi = Math.PI * 0.5;

        // =========================================================================
        // PRE-BAKED PHYSICALLY-MODELED STEREO AUDIO TEXTURE BUFFERS (~15ms once,
        // ZERO external assets, ZERO runtime noise-filter CPU overhead, ZERO static tell!)
        // =========================================================================
        const normStereo = (buf, targetRms = 0.24, maxPeak = 0.92) => {
          let sumSq = 0, peak = 1e-6, total = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const d = buf.getChannelData(ch);
            total += d.length;
            for (let i = 0; i < d.length; i++) {
              const v = d[i];
              sumSq += v * v;
              const a = Math.abs(v);
              if (a > peak) peak = a;
            }
          }
          const rms = Math.sqrt(sumSq / Math.max(1, total));
          const gain = Math.min(maxPeak / peak, targetRms / Math.max(1e-5, rms));
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * gain * 1.15) * 0.92;
          }
        };

        // 1. THUNDER & SEISMIC BEDROCK BUFFER (4.0s stereo circular loop: 56 clustered rolling pressure waves + canyon early reflections!)
        const tLen = Math.floor(sr * 4.0);
        const thunderBuf = ctx.createBuffer(2, tLen, sr);
        const tL = thunderBuf.getChannelData(0), tR = thunderBuf.getChannelData(1);
        const nClaps = 56;
        const echoTaps = [[0.0, 1.0, 0.0], [0.036, 0.56, 0.0022], [0.086, 0.36, -0.0034], [0.154, 0.22, 0.0041], [0.238, 0.13, -0.0028]];
        for (let k = 0; k < nClaps; k++) {
          const startS = Math.floor(((k + Math.random() * 0.85) / nClaps) * tLen);
          const f0 = 26 + Math.pow(Math.random(), 1.65) * 105; // 26..131 Hz seismic/thunder body modes
          const f1 = f0 * (1.42 + Math.random() * 0.55);      // inharmonic bedrock/air cavity overtone
          const durS = Math.floor(sr * (0.14 + Math.random() * 0.34));
          const amp = (0.35 + Math.pow(Math.random(), 1.4) * 0.85);
          const pan = (Math.random() - 0.5) * 1.3;
          const gL0 = Math.cos((pan * 0.5 + 0.5) * halfPi);
          const gR0 = Math.sin((pan * 0.5 + 0.5) * halfPi);
          const ph0 = Math.random() * 6.283185;
          const ph1 = Math.random() * 6.283185;
          const invSr = 1 / sr;
          for (let ti = 0; ti < echoTaps.length; ti++) {
            const tapDelay = Math.floor(echoTaps[ti][0] * sr);
            const tapAmp = amp * echoTaps[ti][1];
            const haasR = Math.floor(echoTaps[ti][2] * sr);
            const dampMul = 1.0 + ti * 0.22;
            for (let i = 0; i < durS; i++) {
              const t = i * invSr;
              const u = i / durS;
              // Asymmetric pressure wave: crisp 8ms rise, natural exponential decay + slight downward pitch sag
              const env = (1 - Math.exp(-t * 110)) * Math.exp(-u * (3.2 * dampMul));
              const pitchSag = 1.0 - 0.22 * u;
              const w = Math.sin(ph0 + 6.283185 * f0 * pitchSag * t) * 0.72
                      + Math.sin(ph1 + 6.283185 * f1 * pitchSag * t) * 0.28 * Math.exp(-u * 2.4);
              const val = w * env * tapAmp;
              const iL = (startS + tapDelay + i) % tLen;
              const iR = (startS + tapDelay + haasR + i + tLen) % tLen;
              tL[iL] += val * gL0;
              tR[iR] += val * gR0;
            }
          }
        }
        // Subtle low-passed non-stationary sub-turbulence glue between claps (never flat static!)
        for (let ch = 0; ch < 2; ch++) {
          const td = thunderBuf.getChannelData(ch);
          let lpA = 0, lpB = 0;
          const phSw = ch * 2.1;
          for (let i = 0; i < tLen; i++) {
            const w = Math.random() * 2 - 1;
            lpA = lpA * 0.965 + w * 0.035;
            lpB = lpB * 0.940 + lpA * 0.060;
            const swell = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin((i / tLen) * 6.283185 * 3 + phSw), 1.6);
            td[i] += lpB * 1.35 * swell;
          }
        }
        normStereo(thunderBuf, 0.28, 0.92);
        this.thunderBuf = thunderBuf;
        this.noiseBuf = thunderBuf;

        // 2. DRY BASALT ROCK FRACTURE & CRUNCH BUFFER (3.2s stereo circular loop: dry heavily-damped stone snaps & rubble crunch — ZERO metallic ringing!)
        const fLen = Math.floor(sr * 3.2);
        const fractureBuf = ctx.createBuffer(2, fLen, sr);
        const fL = fractureBuf.getChannelData(0), fR = fractureBuf.getChannelData(1);
        const nClusters = 28;
        for (let c = 0; c < nClusters; c++) {
          const cStart = Math.floor(Math.random() * fLen);
          const cPan = (Math.random() - 0.5) * 1.3;
          const nSnaps = 2 + Math.floor(Math.random() * 4);
          for (let s = 0; s < nSnaps; s++) {
            const sOff = cStart + Math.floor(Math.pow(Math.random(), 1.4) * sr * 0.11);
            const fBody = 75 + Math.pow(Math.random(), 1.5) * 260; // dry low-mid rock thud (75..335 Hz, never tinny metal!)
            const decayT = 0.003 + Math.random() * 0.011;          // ultra-short 3-14ms dry brittle snap!
            const nSamp = Math.min(Math.floor(sr * decayT * 4.0), 2048);
            const amp = 0.30 + Math.random() * 0.70;
            const pan = Math.max(-0.85, Math.min(0.85, cPan + (Math.random() - 0.5) * 0.35));
            const gL = Math.cos((pan * 0.5 + 0.5) * halfPi);
            const gR = Math.sin((pan * 0.5 + 0.5) * halfPi);
            const invSr = 1 / sr;
            const kBody = 1 / (decayT * 1.35);
            const kGrit = 1 / (decayT * 0.65);
            let lpS = 0, lpPrev = 0;
            const lpAlpha = 0.18 + Math.random() * 0.30;
            for (let i = 0; i < nSamp; i++) {
              const t = i * invSr;
              const atkE = i < 12 ? (i / 12) : 1.0;
              // Band-shaped dry stone grit transient + short damped low-mid thud (no ringing sine bells!)
              const raw = Math.random() * 2 - 1;
              lpS = lpS + (raw - lpS) * lpAlpha;
              const drySnap = (lpS - lpPrev * 0.55) * Math.exp(-t * kGrit) * 0.78;
              lpPrev = lpS;
              const thud = Math.sin(6.283185 * fBody * (1.0 - 0.35 * (i / nSamp)) * t) * Math.exp(-t * kBody) * 0.42;
              const val = (drySnap + thud) * atkE * amp;
              const idx = (sOff + i) % fLen;
              fL[idx] += val * gL;
              fR[idx] += val * gR;
            }
          }
        }
        normStereo(fractureBuf, 0.24, 0.90);
        this.fractureBuf = fractureBuf;
        this.crackleBuf = fractureBuf;

        // 2B. WARM EXHAUST OVERRUN BURBLE & SPARSE THERMAL POP BUFFER (2.6s stereo circular loop: soft low-pass combustion pops, ZERO clinking!)
        const ubLen = Math.floor(sr * 2.6);
        const burbleBuf = ctx.createBuffer(2, ubLen, sr);
        const uL = burbleBuf.getChannelData(0), uR = burbleBuf.getChannelData(1);
        const nPops = 26;
        for (let k = 0; k < nPops; k++) {
          const pOff = Math.floor(((k + Math.random() * 0.9) / nPops) * ubLen);
          const fPop = 68 + Math.random() * 115; // warm muffled exhaust pop (68..183 Hz!)
          const dPop = 0.008 + Math.random() * 0.018;
          const nS = Math.floor(sr * dPop * 3.5);
          const amp = 0.32 + Math.random() * 0.68;
          const pan = (Math.random() - 0.5) * 0.7;
          const gL = Math.cos((pan * 0.5 + 0.5) * halfPi);
          const gR = Math.sin((pan * 0.5 + 0.5) * halfPi);
          let lpP = 0;
          for (let i = 0; i < nS; i++) {
            const t = i / sr;
            const env = (i < 16 ? (i / 16) : 1.0) * Math.exp(-t / dPop);
            lpP = lpP * 0.78 + (Math.random() * 2 - 1) * 0.22;
            const val = (Math.sin(6.283185 * fPop * (1.0 - 0.28 * (i / nS)) * t) * 0.65 + lpP * 0.55) * env * amp;
            const idx = (pOff + i) % ubLen;
            uL[idx] += val * gL;
            uR[idx] += val * gR;
          }
        }
        normStereo(burbleBuf, 0.22, 0.88);
        this.burbleBuf = burbleBuf;

        // 4. WARM PRESSURIZED NOZZLE THRUSTER BUFFER (3.1s stereo seamless loop: damped low-Q gas chamber + 38 Hz flutter, ZERO metallic ring!)
        const zLen = Math.floor(sr * 3.1);
        const nozzleBuf = ctx.createBuffer(2, zLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const zd = nozzleBuf.getChannelData(ch);
          const zTail = new Float32Array(fadeLen);
          const d1 = Math.max(12, Math.floor(sr * (ch === 0 ? 0.00142 : 0.00158)));
          const d2 = Math.max(24, Math.floor(sr * (ch === 0 ? 0.00274 : 0.00256)));
          const d3 = Math.max(36, Math.floor(sr * (ch === 0 ? 0.00438 : 0.00462)));
          const ringLen = d3 + 4;
          const ring = new Float32Array(ringLen);
          let rIdx = 0, lp = 0, damp = 0;
          const flutHz = ch === 0 ? 37.5 : 41.2;
          const phF = ch * 1.7;
          for (let i = 0; i < zLen + fadeLen; i++) {
            const w = Math.random() * 2 - 1;
            // Warm turbulent pressurized gas core + subtle choked-nozzle flutter (37-41 Hz)
            lp = lp * 0.56 + w * 0.44;
            const flut = 0.80 + 0.20 * Math.sin(6.283185 * flutHz * (i / sr) + phF + 0.35 * Math.sin(6.283185 * 5.3 * (i / sr)));
            const c1 = ring[(rIdx - d1 + ringLen) % ringLen];
            const c2 = ring[(rIdx - d2 + ringLen) % ringLen];
            const c3 = ring[(rIdx - d3 + ringLen) % ringLen];
            // Soft damped chamber coloration (gives pressurized air body without any metallic pipe ringing!)
            const y = lp * 0.78 * flut + (c1 * 0.11 - c2 * 0.07 + c3 * 0.04);
            damp = damp * 0.65 + y * 0.35;
            ring[rIdx] = Math.max(-1.0, Math.min(1.0, damp * 0.45));
            rIdx = (rIdx + 1) % ringLen;
            if (i < zLen) zd[i] = y;
            else zTail[i - zLen] = y;
          }
          for (let i = 0; i < fadeLen; i++) {
            const ang = (i / fadeLen) * halfPi;
            zd[i] = zd[i] * Math.sin(ang) + zTail[i] * Math.cos(ang);
          }
        }
        normStereo(nozzleBuf, 0.26, 0.90);
        this.nozzleBuf = nozzleBuf;
        this.hissBuf = nozzleBuf;

        // 4B. HEAVY ROCKETSHIP SHOCK-CELL CRACKLE & COMBUSTION BURBLE BUFFER (3.4s stereo seamless loop: Saturn V / Raptor vernier rocket roar — ZERO aerosol hiss!)
        const rkLen = Math.floor(sr * 3.4);
        const rocketBuf = ctx.createBuffer(2, rkLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const rd = rocketBuf.getChannelData(ch);
          const rTail = new Float32Array(fadeLen);
          const fullR = new Float32Array(rkLen + fadeLen);
          // Layer A: Deep turbulent rocket combustion roar (38-180 Hz) modulated by ragged 9-17 Hz chamber burble
          let sub1 = 0, sub2 = 0, mid1 = 0, mid2 = 0, burbW = 0;
          const bAlpha = Math.exp(-6.283185 * 12.5 / sr);
          const bStep = Math.sqrt(Math.max(0, 1 - bAlpha * bAlpha));
          const phR = ch * 2.1;
          for (let i = 0; i < rkLen + fadeLen; i++) {
            const x = Math.random() * 2 - 1;
            const rB = (Math.random() + Math.random() - 1.0) * 1.414;
            burbW = burbW * bAlpha + bStep * rB;
            const tSec = i / sr;
            const chugR = 0.72 + 0.28 * Math.tanh(burbW * 1.45) + 0.14 * Math.sin(6.283185 * (ch === 0 ? 11.4 : 13.1) * tSec + phR);
            sub1 = sub1 * 0.972 + x * 0.028;
            sub2 = sub2 * 0.958 + sub1 * 0.042;
            mid1 = mid1 * 0.84 + x * 0.16;
            mid2 = mid2 * 0.76 + mid1 * 0.24;
            fullR[i] = (sub2 * 7.8 + mid2 * 1.55) * chugR;
          }
          // Layer B: ~440 stochastic supersonic shock-cell asymmetric N-wave crackle spikes (signature rocket tearing-canvas crackle!)
          const nCracks = 440;
          for (let k = 0; k < nCracks; k++) {
            const cOff = Math.floor(Math.random() * rkLen);
            const durS = 0.0014 + Math.pow(Math.random(), 1.8) * 0.0046;
            const nS = Math.max(18, Math.floor(sr * durS * 2.8));
            const amp = (0.34 + Math.pow(Math.random(), 1.4) * 0.86) * (Math.random() < 0.18 ? 1.45 : 1.0);
            const sgn = Math.random() < 0.72 ? 1.0 : -1.0; // high positive skewness = real rocket acoustic crackle!
            let cLp = 0;
            for (let i = 0; i < nS; i++) {
              const idx = cOff + i;
              if (idx >= fullR.length) break;
              const t = i / sr;
              const u = t / durS;
              const atk = i < 5 ? (i / 5) : 1.0;
              // Asymmetric Friedlander shock-cell spike: sharp compression -> deeper negative rarefaction tail
              const nWave = (1.0 - u * 1.15) * Math.exp(-u * 1.95) * atk * sgn;
              cLp = cLp * 0.64 + (Math.random() * 2 - 1) * 0.36;
              fullR[idx] += (nWave * 0.72 + cLp * Math.exp(-u * 1.7) * 0.42) * amp;
            }
          }
          // Layer C: ~58 heavy irregular propellant-combustion burble thumps (55-135 Hz)
          const nBurbs = 58;
          for (let k = 0; k < nBurbs; k++) {
            const bOff = Math.floor(((k + Math.random() * 0.92) / nBurbs) * rkLen);
            const fB = 54 + Math.random() * 82;
            const dB = 0.016 + Math.random() * 0.026;
            const nS = Math.floor(sr * dB * 3.2);
            const amp = 0.36 + Math.random() * 0.54;
            let bLp = 0;
            for (let i = 0; i < nS; i++) {
              const idx = bOff + i;
              if (idx >= fullR.length) break;
              const t = i / sr;
              const env = (i < 14 ? (i / 14) : 1.0) * Math.exp(-t / dB);
              bLp = bLp * 0.86 + (Math.random() * 2 - 1) * 0.14;
              fullR[idx] += (Math.sin(6.283185 * fB * (1.0 - 0.32 * (i / nS)) * t) * 0.58 + bLp * 1.25) * env * amp;
            }
          }
          // Warm asymmetric chamber saturation + gentle high-end rolloff (kills any aerosol hiss!) + seamless loop crossfade
          let rOutLp = 0;
          for (let i = 0; i < rkLen + fadeLen; i++) {
            const sat = Math.tanh(fullR[i] * 0.88 + fullR[i] * fullR[i] * 0.06);
            rOutLp = rOutLp * 0.34 + sat * 0.66;
            if (i < rkLen) rd[i] = rOutLp;
            else rTail[i - rkLen] = rOutLp;
          }
          for (let i = 0; i < fadeLen; i++) {
            const ang = (i / fadeLen) * halfPi;
            rd[i] = rd[i] * Math.sin(ang) + rTail[i] * Math.cos(ang);
          }
        }
        normStereo(rocketBuf, 0.34, 0.94);
        this.rocketBuf = rocketBuf;

        // 5. NON-TONAL AIRFRAME WIND & VORTEX BUFFER (3.6s stereo seamless loop: Karman eddies + softly damped air pressure, ZERO whine!)
        const wLen = Math.floor(sr * 3.6);
        const windBuf = ctx.createBuffer(2, wLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const wd = windBuf.getChannelData(ch);
          const wTail = new Float32Array(fadeLen);
          // 3 heavily damped, non-ringing aerodynamic air-body contours (broad warm pressure, ZERO pitched whine!)
          const fModes = ch === 0 ? [118, 280, 580] : [126, 298, 615];
          const rModes = [0.84, 0.78, 0.70];
          const gModes = [0.28, 0.16, 0.07];
          const a1 = fModes.map((f, m) => -2 * rModes[m] * Math.cos(6.283185 * f / sr));
          const a2 = rModes.map(r => r * r);
          const s1 = [0, 0, 0], s2 = [0, 0, 0];
          let edd1 = 0, edd2 = 0, shear = 0;
          const phG = ch * 2.4;
          for (let i = 0; i < wLen + fadeLen; i++) {
            const x = Math.random() * 2 - 1;
            edd1 = edd1 * 0.992 + x * 0.008;
            edd2 = edd2 * 0.920 + x * 0.080;
            shear = shear * 0.62 + x * 0.38;
            const tSec = i / sr;
            const gust = 0.58 + 0.42 * Math.sin(6.283185 * (2 / 3.6) * tSec + phG) * Math.cos(6.283185 * (1 / 3.6) * tSec + 0.8);
            const excite = (edd2 * 0.72 + shear * 0.28) * (0.55 + 0.65 * gust);
            let res = 0;
            for (let m = 0; m < 3; m++) {
              const y = excite * 0.055 - a1[m] * s1[m] - a2[m] * s2[m];
              s2[m] = s1[m]; s1[m] = y;
              res += y * gModes[m];
            }
            // Combine resonant titanium airframe body + silky laminar boundary shear + low pressure lumps
            const out = res + edd1 * 4.8 * gust + shear * 0.16 * (0.65 + 0.35 * gust);
            if (i < wLen) wd[i] = out;
            else wTail[i - wLen] = out;
          }
          for (let i = 0; i < fadeLen; i++) {
            const ang = (i / fadeLen) * halfPi;
            wd[i] = wd[i] * Math.sin(ang) + wTail[i] * Math.cos(ang);
          }
        }
        normStereo(windBuf, 0.25, 0.90);
        this.windBuf = windBuf;

        // 6. FRIEDLANDER / SUPERSONIC N-WAVE SHOCKFRONT PULSE BUFFER (0.30s mono: real compression->rarefaction N-wave + 3 sky echoes!)
        const nwLen = Math.floor(sr * 0.30);
        const nWaveBuf = ctx.createBuffer(1, nwLen, sr);
        const nwd = nWaveBuf.getChannelData(0);
        const nwTaps = [[0.0, 1.0, 0.024], [0.020, 0.42, 0.028], [0.052, 0.24, 0.036], [0.098, 0.13, 0.045]];
        for (let ti = 0; ti < nwTaps.length; ti++) {
          const t0 = Math.floor(nwTaps[ti][0] * sr);
          const amp = nwTaps[ti][1];
          const durW = nwTaps[ti][2];
          const nS = Math.floor(sr * durW * 2.4);
          for (let i = 0; i < nS && (t0 + i) < nwLen; i++) {
            const t = i / sr;
            const u = t / durW;
            // True Friedlander blast pressure curve: razor 1.5ms rise -> positive overpressure -> negative rarefaction -> damped tail
            const atkR = t < 0.0015 ? (t / 0.0015) : 1.0;
            const fried = (1.0 - u) * Math.exp(-u * 1.45) * atkR;
            // Tiny trailing tail-shock bump around u = 1.15 for authentic double-edge N-wave snap
            const tailBump = -0.35 * Math.exp(-Math.pow((u - 1.15) / 0.16, 2));
            nwd[t0 + i] += (fried + tailBump) * amp;
          }
        }
        // Soft-saturate + gentle fadeout tail for crisp speaker punch without digital clipping
        for (let i = 0; i < nwLen; i++) {
          const tailF = i > nwLen - 400 ? ((nwLen - i) / 400) : 1.0;
          nwd[i] = Math.tanh(nwd[i] * 1.35) * 0.92 * tailF;
        }
        this.nWaveBuf = nWaveBuf;

        // 7. AUDIO-RATE STOCHASTIC COMBUSTION JITTER BUFFER (2.5s mono seamless loop: ~6 Hz band-limited OU walk for cycle-to-cycle irregularity!)
        const jLen = Math.floor(sr * 2.5);
        const jitterBuf = ctx.createBuffer(1, jLen, sr);
        const jd = jitterBuf.getChannelData(0);
        const jTail = new Float32Array(fadeLen);
        let jWalk = 0, jLp = 0, jPeak = 1e-4;
        const jAlpha = Math.exp(-6.283185 * 5.8 / sr);
        const jStep = Math.sqrt(Math.max(0, 1 - jAlpha * jAlpha));
        const jRaw = new Float32Array(jLen + fadeLen);
        for (let i = 0; i < jLen + fadeLen; i++) {
          const r = (Math.random() + Math.random() + Math.random() - 1.5) * 1.1547;
          jWalk = jWalk * jAlpha + jStep * r;
          jLp = jLp * 0.996 + jWalk * 0.004;
          const v = jWalk - jLp; // zero-mean high-pass strip so average chug/pitch stays centered!
          jRaw[i] = v;
          const av = Math.abs(v);
          if (av > jPeak) jPeak = av;
        }
        const jInv = 0.95 / jPeak;
        for (let i = 0; i < jLen; i++) jd[i] = jRaw[i] * jInv;
        for (let i = 0; i < fadeLen; i++) jTail[i] = jRaw[jLen + i] * jInv;
        for (let i = 0; i < fadeLen; i++) {
          const ang = (i / fadeLen) * halfPi;
          jd[i] = jd[i] * Math.sin(ang) + jTail[i] * Math.cos(ang);
        }
        this.jitterBuf = jitterBuf;

        // 7B. PHYSICAL HEAVY MARINE-DIESEL PRIME MOVER BUFFER (4.6s stereo seamless loop: solid cast-iron compression-ignition strokes, ZERO tinny ping!)
        const dLen = Math.floor(sr * 4.6);
        const dieselBuf = ctx.createBuffer(2, dLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const dd = dieselBuf.getChannelData(ch);
          const dTail = new Float32Array(fadeLen);
          const fullD = new Float32Array(dLen + fadeLen);
          // 42 uneven heavy firing strokes across 4.6s (~9.1 Hz raw twin-bank cadence, pitched cleanly via playbackRate 0.52..2.1x!)
          const nStrokes = 42;
          for (let s = 0; s < nStrokes; s++) {
            const jitterSec = ((Math.random() - 0.5) * 0.024) + (ch === 1 ? 0.011 : 0);
            const tStart = Math.max(0, Math.floor(((s / nStrokes) * 4.6 + jitterSec) * sr));
            const amp = 0.68 + Math.random() * 0.52;
            // Solid heavy cast-iron stroke variation (zero ringing metallic sine pings!)
            const thumpHz = 34 + Math.random() * 13;
            const chestHz = 68 + Math.random() * 26;
            const strokeSamps = Math.floor(sr * 0.175);
            let kLp1 = 0, kLp2 = 0, bLp = 0, pLp = 0;
            for (let i = 0; i < strokeSamps; i++) {
              const idx = tStart + i;
              if (idx >= fullD.length) break;
              const t = i / sr;
              const atk = i < 28 ? (i / 28) : 1.0;
              // 1. Massive piston/crank pressure slam (34-47 Hz)
              const thump = Math.sin(6.283185 * thumpHz * t + 0.55 * Math.exp(-t * 24)) * Math.exp(-t / 0.064) * 0.96;
              // 2. Thick damped cast-iron manifold chest punch (68-94 Hz + low-mid air thud)
              const rawN = Math.random() * 2 - 1;
              bLp = bLp * 0.89 + rawN * 0.11;
              const chest = (Math.sin(6.283185 * chestHz * t) * 0.34 + bLp * 1.45) * Math.exp(-t / 0.032) * 0.56;
              // 3. Pure broadband mechanical diesel compression crunch (2-pole warm LP noise, ZERO hollow metal ping!)
              kLp1 = kLp1 * 0.78 + rawN * 0.22;
              kLp2 = kLp2 * 0.74 + kLp1 * 0.26;
              const crunch = kLp2 * Math.exp(-t / 0.013) * 0.92;
              // 4. Heavy exhaust stack hot-gas breath tail
              pLp = pLp * 0.945 + rawN * 0.055;
              const puff = pLp * Math.exp(-t / 0.082) * 0.74;
              fullD[idx] += (thump + chest + crunch + puff) * atk * amp;
            }
          }
          // Warm asymmetric cast-iron manifold saturation + seamless loop crossfade
          for (let i = 0; i < dLen; i++) dd[i] = Math.tanh(fullD[i] * 0.84);
          for (let i = 0; i < fadeLen; i++) dTail[i] = Math.tanh(fullD[dLen + i] * 0.84);
          for (let i = 0; i < fadeLen; i++) {
            const ang = (i / fadeLen) * halfPi;
            dd[i] = dd[i] * Math.sin(ang) + dTail[i] * Math.cos(ang);
          }
        }
        normStereo(dieselBuf, 0.34, 0.94);
        this.dieselBuf = dieselBuf;

        // 7C. TECTONIC CONTINENT HULL & SKY-DISPLACEMENT SUB-RUMBLE BUFFER (5.2s stereo seamless loop: massive non-hollow earth/sky mass!)
        const hlLen = Math.floor(sr * 5.2);
        const hullBuf = ctx.createBuffer(2, hlLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const hd = hullBuf.getChannelData(ch);
          const hTail = new Float32Array(fadeLen);
          // Heavily damped sub-tectonic body (pole radii <= 0.925: ZERO hollow steel-drum/trash-can ring!)
          const hModes = ch === 0 ? [40, 72] : [43, 76];
          const hr = [0.925, 0.885];
          const hg = [0.36, 0.16];
          const ha1 = hModes.map((f, m) => -2 * hr[m] * Math.cos(6.283185 * f / sr));
          const ha2 = hr.map(r => r * r);
          const hs1 = [0, 0], hs2 = [0, 0];
          let sub1 = 0, sub2 = 0, sub3 = 0, body1 = 0, body2 = 0, dcH = 0;
          const phH = ch * 1.9;
          for (let i = 0; i < hlLen + fadeLen; i++) {
            const x = Math.random() * 2 - 1;
            // Cascaded 3-pole ultra-deep pressure billows (30-85 Hz) + warm non-resonant sky displacement (85-190 Hz)
            sub1 = sub1 * 0.986 + x * 0.014;
            sub2 = sub2 * 0.982 + sub1 * 0.018;
            sub3 = sub3 * 0.976 + sub2 * 0.024;
            body1 = body1 * 0.945 + x * 0.055;
            body2 = body2 * 0.930 + body1 * 0.070;
            const tSec = i / sr;
            const swell = 0.70 + 0.30 * Math.sin(6.283185 * (1 / 5.2) * tSec + phH) * Math.cos(6.283185 * (2 / 5.2) * tSec + 0.7);
            let cav = 0;
            for (let m = 0; m < 2; m++) {
              const y = body2 * 0.08 - ha1[m] * hs1[m] - ha2[m] * hs2[m];
              hs2[m] = hs1[m]; hs1[m] = y;
              cav += y * hg[m];
            }
            const rawH = (sub3 * 22.0 + body2 * 3.4 + cav * 0.45) * swell;
            dcH = dcH * 0.9985 + rawH * 0.0015;
            const out = Math.tanh((rawH - dcH) * 1.12);
            if (i < hlLen) hd[i] = out;
            else hTail[i - hlLen] = out;
          }
          for (let i = 0; i < fadeLen; i++) {
            const ang = (i / fadeLen) * halfPi;
            hd[i] = hd[i] * Math.sin(ang) + hTail[i] * Math.cos(ang);
          }
        }
        normStereo(hullBuf, 0.32, 0.94);
        this.hullBuf = hullBuf;

        // 8. TACTILE MECHANICAL CARBON-SWITCH UI IMPULSE BUFFER (14ms mono: razor-crisp dry switch snap, ZERO sine bubble-pop!)
        const uiLen = Math.max(256, Math.floor(sr * 0.014));
        const uiClickBuf = ctx.createBuffer(1, uiLen, sr);
        const uid = uiClickBuf.getChannelData(0);
        let uiLp = 0, uiPrev = 0;
        for (let i = 0; i < uiLen; i++) {
          const t = i / sr;
          const atk = i < 8 ? (i / 8) : 1.0;
          // Crisp asymmetric mechanical contact transient + fast damped carbon housing click
          const raw = (Math.random() * 2 - 1);
          uiLp = uiLp * 0.42 + raw * 0.58;
          const edge = (uiLp - uiPrev * 0.72);
          uiPrev = uiLp;
          const snap = edge * Math.exp(-t / 0.0014) * 0.95;
          const body = Math.sin(6.283185 * 1680 * t) * Math.exp(-t / 0.0018) * 0.34
                     + Math.sin(6.283185 * 490 * t) * Math.exp(-t / 0.0032) * 0.24;
          uid[i] = Math.tanh((snap + body) * atk * 1.4) * 0.92;
        }
        this.uiClickBuf = uiClickBuf;

        // Local aliases for continuous flight-bus wiring below (use dry warm burbleBuf for flight crackle/overrun!)
        const nBuf = thunderBuf;
        const cBuf = burbleBuf;
        const hBuf = nozzleBuf;

        // 3. Pre-baked 0.16s Plush Insulated Bridge Cabin Impulse Response (tight non-boxy glue, ZERO hollow metal slap!)
        const irLen = Math.floor(sr * 0.16);
        const irBuf = ctx.createBuffer(2, irLen, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = irBuf.getChannelData(ch);
          let sm = 0;
          for (let i = 0; i < irLen; i++) {
            const t = i / irLen;
            const env = Math.pow(1 - t, 3.6) * (i < 180 ? (i / 180) : 1.0);
            const r = (Math.random() * 2 - 1) * env;
            sm += (r - sm) * (0.11 - t * 0.075); // plush heavily-damped bridge absorption
            d[i] = sm * 0.85;
          }
        }
        const cabinReverb = ctx.createConvolver();
        cabinReverb.buffer = irBuf;
        const reverbHP = ctx.createBiquadFilter();
        reverbHP.type = 'highpass';
        reverbHP.frequency.value = 340;
        reverbHP.Q.value = 0.707;
        const cabinWet = ctx.createGain();
        cabinWet.gain.value = 0.085;

        // 4. Studio Mastering Bus (14.5 kHz silk ceiling -> punch-preserving glue comp -> true-peak safety limiter -> post-limiter masterOut!)
        const masterLP = ctx.createBiquadFilter();
        masterLP.type = 'lowpass';
        masterLP.frequency.value = 14500;
        masterLP.Q.value = 0.65;

        const glueComp = ctx.createDynamicsCompressor();
        glueComp.threshold.value = -12;
        glueComp.knee.value = 10;
        glueComp.ratio.value = 2.2;
        glueComp.attack.value = 0.028;
        glueComp.release.value = 0.16;

        const safetyLimiter = ctx.createDynamicsCompressor();
        safetyLimiter.threshold.value = -1.0;
        safetyLimiter.knee.value = 1.5;
        safetyLimiter.ratio.value = 20.0;
        safetyLimiter.attack.value = 0.003;
        safetyLimiter.release.value = 0.14;

        const master = ctx.createGain();
        master.gain.value = 1.0; // unity summing bus into mastering chain
        const masterOut = ctx.createGain();
        masterOut.gain.value = 0.86; // calibrated post-limiter output fader & suspend gate
        master.connect(masterLP).connect(glueComp).connect(safetyLimiter).connect(masterOut).connect(ctx.destination);
        cabinReverb.connect(reverbHP).connect(cabinWet).connect(master);

        // 4A. Dedicated Dry Tactile UI Bus (95 Hz HPF -> masterOut, bypasses glueComp & cabinReverb so clicks stay crisp during impacts!)
        const uiBus = ctx.createGain();
        uiBus.gain.value = 0.85;
        const uiHP = ctx.createBiquadFilter();
        uiHP.type = 'highpass';
        uiHP.frequency.value = 95;
        uiHP.Q.value = 0.707;
        uiBus.connect(uiHP).connect(masterOut);

        // 4B. Dedicated Impact & Aftermath Bus (22 Hz HPF -> impactComp -> gentle tanh soft-saturator -> master!)
        const impactBus = ctx.createGain();
        impactBus.gain.value = 0.82;
        const aftermathBus = ctx.createGain();
        aftermathBus.gain.value = 1.0;
        const impactHP = ctx.createBiquadFilter();
        impactHP.type = 'highpass';
        impactHP.frequency.value = 22;
        impactHP.Q.value = 0.707;
        const impactComp = ctx.createDynamicsCompressor();
        impactComp.threshold.value = -8;
        impactComp.knee.value = 8;
        impactComp.ratio.value = 4.0;
        impactComp.attack.value = 0.008;
        impactComp.release.value = 0.16;
        const impactShaper = ctx.createWaveShaper();
        impactShaper.oversample = IS_MOBILE ? 'none' : '2x';
        const impCurve = new Float32Array(257);
        const impNorm = Math.tanh(1.15) || 1.0;
        for (let i = 0; i < 257; i++) {
          const x = (i - 128) / 128;
          impCurve[i] = Math.tanh(x * 1.15) / impNorm;
        }
        impactShaper.curve = impCurve;
        aftermathBus.connect(impactBus);
        impactBus.connect(impactHP).connect(impactComp).connect(impactShaper).connect(master);

        // 5. Shared Cockpit Analog Drive + Hull Body Bus (Post-Shaper Resonant VCF + Post-Shaper Chug VCA!)
        const flightBus = ctx.createGain();
        flightBus.gain.value = 0.0001;

        const flightDuck = ctx.createGain();
        flightDuck.gain.value = 1.0;
        const flightRevSend = ctx.createGain();
        flightRevSend.gain.value = 0.22; // single calibrated cabin space send (fixes 1.12x double-reverb mud!)

        // Peak-normalized asymmetric tube/exhaust saturator (reuses pre-allocated curve in applyTuneSettings!)
        const shaper = ctx.createWaveShaper();
        shaper.oversample = IS_MOBILE ? 'none' : '2x';
        const postDriveMakeup = ctx.createGain();
        postDriveMakeup.gain.value = 0.72;

        // Gentle 34 Hz sub-DC blocker (strips asymmetric shaper DC offset BEFORE VCF & VCA!)
        const dcBlock = ctx.createBiquadFilter();
        dcBlock.type = 'highpass';
        dcBlock.frequency.value = 34;
        dcBlock.Q.value = 0.707;

        // De-hummed Cockpit Exhaust EQ (64 Hz chest weight + -4.5 dB @ 285 Hz boxy-hum notch + -2.5 dB @ 2.1 kHz ear-fatigue dip + 4.6 kHz ceiling)
        const bodyEQ = ctx.createBiquadFilter();
        bodyEQ.type = 'peaking';
        bodyEQ.frequency.value = 64;
        bodyEQ.Q.value = 0.75;
        bodyEQ.gain.value = 1.4;

        const mudNotchEQ = ctx.createBiquadFilter();
        mudNotchEQ.type = 'peaking';
        mudNotchEQ.frequency.value = 310;
        mudNotchEQ.Q.value = 0.95;
        mudNotchEQ.gain.value = -5.5;

        const fatigueDipEQ = ctx.createBiquadFilter();
        fatigueDipEQ.type = 'peaking';
        fatigueDipEQ.frequency.value = 2100;
        fatigueDipEQ.Q.value = 1.20;
        fatigueDipEQ.gain.value = -2.5;

        const highCut = ctx.createBiquadFilter();
        highCut.type = 'lowpass';
        highCut.frequency.value = 4600;
        highCut.Q.value = 0.707;

        const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panner) {
          flightBus.connect(bodyEQ).connect(mudNotchEQ).connect(fatigueDipEQ).connect(highCut).connect(panner).connect(flightDuck).connect(master);
        } else {
          flightBus.connect(bodyEQ).connect(mudNotchEQ).connect(fatigueDipEQ).connect(highCut).connect(flightDuck).connect(master);
        }
        flightDuck.connect(flightRevSend).connect(cabinReverb);

        // 6. Post-Shaper Resonant Exhaust VCF + Post-Shaper Chug VCA + Wide Stereo Space Chords
        const engineMix = ctx.createGain();
        engineMix.gain.value = 0.56;

        const engineLP1 = ctx.createBiquadFilter();
        engineLP1.type = 'lowpass';
        engineLP1.frequency.value = 400;
        engineLP1.Q.value = 1.15;

        const chugVca = ctx.createGain();
        chugVca.gain.value = 0.76;
        engineMix.connect(shaper).connect(postDriveMakeup).connect(dcBlock).connect(engineLP1).connect(chugVca).connect(flightBus);

        // Clean Deep Sub-Bass Bus (34 Hz HPF; 40% mono post-panner anchor + 60% chugged so sub breathes with the engine!)
        const subHP = ctx.createBiquadFilter();
        subHP.type = 'highpass';
        subHP.frequency.value = 34;
        subHP.Q.value = 0.707;
        const subLP = ctx.createBiquadFilter();
        subLP.type = 'lowpass';
        subLP.frequency.value = 130;
        subLP.Q.value = 0.707;
        const subBus = ctx.createGain();
        subBus.gain.value = 0.74;
        const subDryGain = ctx.createGain();
        subDryGain.gain.value = 0.40;
        const subMonoEnv = ctx.createGain();
        subMonoEnv.gain.value = 0.0001; // tracks flightBus envelope while staying 100% mono post-panner!
        const subChugGain = ctx.createGain();
        subChugGain.gain.value = 0.60;
        subHP.connect(subLP).connect(subBus);
        subBus.connect(subDryGain).connect(subMonoEnv).connect(flightDuck);
        subBus.connect(subChugGain).connect(chugVca);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        oscSub.frequency.value = 48;
        const gSub = ctx.createGain(); gSub.gain.value = 0.18;
        oscSub.connect(gSub).connect(subHP);

        const oscDeepSub = ctx.createOscillator();
        oscDeepSub.type = 'sine';
        oscDeepSub.frequency.value = 32;
        const gDeepSub = ctx.createGain(); gDeepSub.gain.value = 0.22;
        oscDeepSub.connect(gDeepSub).connect(subHP);

        // 5 Rich Harmonic Waveforms ('sine' | 'velvet' | 'hollow' | 'warm' | 'saw') — mixed cos+sin partials for musical VCF sweeps
        const waves = {
          velvet: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0.15, 0.10, 0.08, 0.05, 0.04, 0.03, 0.02, 0.015, 0.01, 0.008]),
                new Float32Array([0, 1.00, 0.56, 0.34, 0.22, 0.15, 0.10, 0.07, 0.045, 0.03, 0.02])
              ) : null,
          hollow: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0.18, 0.04, 0.16, 0.03, 0.12, 0.02, 0.08, 0.015, 0.05, 0.01, 0.03, 0.008]),
                new Float32Array([0, 1.00, 0.24, 0.78, 0.16, 0.54, 0.11, 0.36, 0.07, 0.22, 0.04, 0.13, 0.02])
              ) : null,
          warm: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0.20, 0.16, 0.12, 0.10, 0.08, 0.06, 0.05, 0.04, 0.03, 0.022, 0.016, 0.012, 0.008, 0.005]),
                new Float32Array([0, 1.00, 0.76, 0.60, 0.46, 0.36, 0.28, 0.21, 0.16, 0.12, 0.09, 0.065, 0.045, 0.03, 0.02])
              ) : null,
          turbine: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0, 0, 0]),
                new Float32Array([0, 1.0, 0.35, 0.14])
              ) : null
        };
        this._waves = waves;

        // Primary Harmonic Engine Bank (ALL wave-aware via applyTuneSettings!)
        const oscRoot = ctx.createOscillator();
        if (waves.velvet) oscRoot.setPeriodicWave(waves.velvet);
        else oscRoot.type = 'triangle';
        oscRoot.frequency.value = 48;
        const gRoot = ctx.createGain(); gRoot.gain.value = 0.32;
        oscRoot.connect(gRoot).connect(engineMix);

        const oscDetune = ctx.createOscillator();
        if (waves.velvet) oscDetune.setPeriodicWave(waves.velvet);
        else oscDetune.type = 'triangle';
        oscDetune.frequency.value = 48 * 1.0032;
        const gDetune = ctx.createGain(); gDetune.gain.value = 0.20;
        oscDetune.connect(gDetune).connect(engineMix);

        const oscFiveCyl = ctx.createOscillator();
        if (waves.velvet) oscFiveCyl.setPeriodicWave(waves.velvet);
        else oscFiveCyl.type = 'triangle';
        oscFiveCyl.frequency.value = 48 * 2.50; // Authentic inline-5 2.5x half-order exhaust snarl (no organ major-third clash!)
        const gFiveCyl = ctx.createGain(); gFiveCyl.gain.value = 0.16;
        oscFiveCyl.connect(gFiveCyl).connect(engineMix);

        const oscFifth = ctx.createOscillator();
        oscFifth.type = 'triangle';
        oscFifth.frequency.value = 48 * 1.50;
        const gFifth = ctx.createGain(); gFifth.gain.value = 0.15;
        oscFifth.connect(gFifth).connect(engineMix);

        const oscExoticHi = ctx.createOscillator();
        oscExoticHi.type = 'triangle';
        oscExoticHi.frequency.value = 48 * 2.002;
        const gExoticHi = ctx.createGain(); gExoticHi.gain.value = 0.08;
        oscExoticHi.connect(gExoticHi).connect(engineMix);

        // Post-Shaper Wide-Stereo Deep-Space Hull Chords (clean 2.0x + 3.0x open octave+fifth in space, ±0.28 stereo!)
        const chordLP = ctx.createBiquadFilter();
        chordLP.type = 'lowpass';
        chordLP.frequency.value = 680;
        chordLP.Q.value = 0.707;
        chordLP.connect(flightBus);

        const oscChordA = ctx.createOscillator();
        oscChordA.type = 'triangle';
        oscChordA.frequency.value = 48 * 1.50;
        const gChordA = ctx.createGain(); gChordA.gain.value = 0.04;
        const panChordL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panChordL) {
          panChordL.pan.value = -0.28;
          oscChordA.connect(gChordA).connect(panChordL).connect(chordLP);
        } else {
          oscChordA.connect(gChordA).connect(chordLP);
        }

        const oscChordB = ctx.createOscillator();
        oscChordB.type = 'sine';
        oscChordB.frequency.value = 48 * 2.00;
        const gChordB = ctx.createGain(); gChordB.gain.value = 0.025;
        const panChordR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panChordR) {
          panChordR.pan.value = 0.28;
          oscChordB.connect(gChordB).connect(panChordR).connect(chordLP);
        } else {
          oscChordB.connect(gChordB).connect(chordLP);
        }

        // Physical Core Layer A: Heavy Marine-Diesel Prime Mover Loop (stochastic combustion strokes + iron knock -> ZERO synth buzz!)
        const dieselSrc = ctx.createBufferSource();
        dieselSrc.buffer = dieselBuf;
        dieselSrc.loop = true;
        dieselSrc.playbackRate.value = 0.95;
        const dieselLP = ctx.createBiquadFilter();
        dieselLP.type = 'lowpass';
        dieselLP.frequency.value = 640;
        dieselLP.Q.value = 0.95;
        const dieselGain = ctx.createGain();
        dieselGain.gain.value = 0.52;
        dieselSrc.connect(dieselLP).connect(dieselGain).connect(engineMix);

        // Physical Core Layer B: Tectonic Continent Hull & Sky-Displacement Mass (sub anchor + atmospheric displacement body!)
        const hullSrc = ctx.createBufferSource();
        hullSrc.buffer = hullBuf;
        hullSrc.loop = true;
        hullSrc.playbackRate.value = 0.92;
        const hullSubGain = ctx.createGain();
        hullSubGain.gain.value = 0.36;
        const hullBodyLP = ctx.createBiquadFilter();
        hullBodyLP.type = 'lowpass';
        hullBodyLP.frequency.value = 260;
        hullBodyLP.Q.value = 0.85;
        const hullBodyGain = ctx.createGain();
        hullBodyGain.gain.value = 0.34;
        hullSrc.connect(hullSubGain).connect(subHP);
        hullSrc.connect(hullBodyLP).connect(hullBodyGain).connect(engineLP1);

        // Post-VCF Combustion Exhaust Puff / Afterburner Rasp (routed direct to flightBus — no double-chug squaring!)
        const gritSrc = ctx.createBufferSource();
        gritSrc.buffer = hBuf;
        gritSrc.loop = true;
        const gritFilter = ctx.createBiquadFilter();
        gritFilter.type = 'bandpass';
        gritFilter.frequency.value = 520;
        gritFilter.Q.value = 1.4;
        const gritVca = ctx.createGain();
        gritVca.gain.value = 0.06;
        gritSrc.connect(gritFilter).connect(gritVca).connect(flightBus);

        // Skewed Fast-Attack / Exponential-Decay Combustion Ignition Pulse Wave (no symmetric wah-wah wobble!)
        const chugLfo = ctx.createOscillator();
        if (ctx.createPeriodicWave) {
          const camWave = ctx.createPeriodicWave(
            new Float32Array([0, 0.65, 0.42, 0.24, 0.14, 0.08, 0.04]),
            new Float32Array([0, 0.76, 0.52, 0.34, 0.20, 0.11, 0.05])
          );
          chugLfo.setPeriodicWave(camWave);
        } else {
          chugLfo.type = 'sawtooth';
        }
        chugLfo.frequency.value = 4.4;
        const lfoFilterGain = ctx.createGain(); lfoFilterGain.gain.value = 650; // cents on engineLP1.detune!
        const lfoAmpGain = ctx.createGain(); lfoAmpGain.gain.value = 0.24;      // real post-shaper VCA chop!
        const lfoGritGain = ctx.createGain(); lfoGritGain.gain.value = 0.05;    // pulsed tailpipe chuff!
        const lfoPitchGain = ctx.createGain(); lfoPitchGain.gain.value = 14.0;  // unified piston ignition punch!
        chugLfo.connect(lfoFilterGain).connect(engineLP1.detune);
        chugLfo.connect(lfoAmpGain).connect(chugVca.gain);
        chugLfo.connect(lfoGritGain).connect(gritVca.gain);
        chugLfo.connect(lfoPitchGain).connect(oscRoot.detune);
        lfoPitchGain.connect(oscDetune.detune);
        lfoPitchGain.connect(oscFiveCyl.detune);
        lfoPitchGain.connect(oscFifth.detune);
        lfoPitchGain.connect(oscExoticHi.detune);

        // Coupled Uneven Firing-Order Cam Lope (locks near 0.49x chugHz -> authentic V8/chopper/podracer "DUG-a-DUG" cadence!)
        const lopeLfo = ctx.createOscillator();
        lopeLfo.type = 'sine';
        lopeLfo.frequency.value = 2.15;
        const lopeFmGain = ctx.createGain(); lopeFmGain.gain.value = 0.55;      // uneven 315/405 deg cylinder spacing!
        const lopeFilterGain = ctx.createGain(); lopeFilterGain.gain.value = 280; // cents on engineLP1.detune!
        const lopeAmpGain = ctx.createGain(); lopeAmpGain.gain.value = 0.09;
        lopeLfo.connect(lopeFmGain).connect(chugLfo.frequency);
        lopeLfo.connect(lopeFilterGain).connect(engineLP1.detune);
        lopeLfo.connect(lopeAmpGain).connect(chugVca.gain);

        // Organic Non-Repeating Micro-Drift LFO (0.47 Hz: alive breath even in Neutral!)
        const driftLfo = ctx.createOscillator();
        driftLfo.type = 'sine';
        driftLfo.frequency.value = 0.47;
        const driftChugGain = ctx.createGain(); driftChugGain.gain.value = 0.16;
        const driftDetuneGain = ctx.createGain(); driftDetuneGain.gain.value = 2.6;
        const driftFiltGain = ctx.createGain(); driftFiltGain.gain.value = 95.0; // cents on engineLP1.detune!
        driftLfo.connect(driftChugGain).connect(chugLfo.frequency);
        driftLfo.connect(driftDetuneGain).connect(oscDetune.detune);
        driftLfo.connect(driftFiltGain).connect(engineLP1.detune);

        // Audio-Rate Stochastic Combustion Jitter Source (breaks metronomic LFO periodicity on EVERY firing stroke!)
        const jitterSrc = ctx.createBufferSource();
        jitterSrc.buffer = jitterBuf;
        jitterSrc.loop = true;
        jitterSrc.playbackRate.value = 1.0;
        const jitterChugGain = ctx.createGain(); jitterChugGain.gain.value = 0.55;  // Hz FM jitter on chugLfo!
        const jitterCutGain  = ctx.createGain(); jitterCutGain.gain.value  = 185.0; // cents micro-roughness on engineLP1!
        const jitterAmpGain  = ctx.createGain(); jitterAmpGain.gain.value  = 0.085; // stroke-to-stroke amplitude irregularity!
        jitterSrc.connect(jitterChugGain).connect(chugLfo.frequency);
        jitterSrc.connect(jitterCutGain).connect(engineLP1.detune);
        jitterSrc.connect(jitterAmpGain).connect(chugVca.gain);

        // Tunable 3-Harmonic Turbine / Ion Drive Spool Overtone (musical low-pass sing across Gears 1-5!)
        const strainOsc = ctx.createOscillator();
        if (waves.turbine) strainOsc.setPeriodicWave(waves.turbine);
        else strainOsc.type = 'triangle';
        strainOsc.frequency.value = 180;
        const strainLP = ctx.createBiquadFilter();
        strainLP.type = 'lowpass';
        strainLP.frequency.value = 380;
        strainLP.Q.value = 1.25;
        const strainGain = ctx.createGain();
        strainGain.gain.value = 0.0001;
        strainOsc.connect(strainLP).connect(strainGain).connect(flightBus);

        // 6B. Dedicated Independent 3-Layer Stereo Atmospheric Wind Bus (110 Hz HPF clears sub-bass -> flightDuck -> single 0.22 cabinReverb!)
        const windBus = ctx.createGain();
        windBus.gain.value = 0.0001;
        const windHP = ctx.createBiquadFilter();
        windHP.type = 'highpass';
        windHP.frequency.value = 110;
        windHP.Q.value = 0.707;
        windBus.connect(windHP).connect(flightDuck);

        // Wind Layer 1: Low Airframe Buffet / Transonic & Dense-World Body (uses resonant windBuf -> solid fuselage pressure!)
        const windBuffetSrc = ctx.createBufferSource();
        windBuffetSrc.buffer = windBuf;
        windBuffetSrc.loop = true;
        const windBuffetBP = ctx.createBiquadFilter();
        windBuffetBP.type = 'bandpass';
        windBuffetBP.frequency.value = 160;
        windBuffetBP.Q.value = 0.85;
        const windBuffetMod = ctx.createGain();
        windBuffetMod.gain.value = 0.82;
        const windBuffetGain = ctx.createGain();
        windBuffetGain.gain.value = 0.0001;
        windBuffetSrc.connect(windBuffetBP).connect(windBuffetMod).connect(windBuffetGain).connect(windBus);

        // Wind Layer 2: Wide-Stereo Resonant Canopy Slipstream Shear (3.6s stereo windBuf -> fuselage cavity formants, ZERO static hiss!)
        const windShearSrc = ctx.createBufferSource();
        windShearSrc.buffer = windBuf;
        windShearSrc.loop = true;
        windShearSrc.playbackRate.value = 1.04;
        const windShearHP = ctx.createBiquadFilter();
        windShearHP.type = 'highpass';
        windShearHP.frequency.value = 480;
        windShearHP.Q.value = 0.707;
        const windShearLP = ctx.createBiquadFilter();
        windShearLP.type = 'lowpass';
        windShearLP.frequency.value = 1800;
        windShearLP.Q.value = 0.85;
        const windShearGain = ctx.createGain();
        windShearGain.gain.value = 0.0001;
        windShearSrc.connect(windShearHP).connect(windShearLP).connect(windShearGain).connect(windBus);

        // Wind Layer 3: Broad Silky Slipstream Edge / Reentry Plasma Rush (low-Q non-tonal so it NEVER whines!)
        const windWhistleSrc = ctx.createBufferSource();
        windWhistleSrc.buffer = windBuf;
        windWhistleSrc.loop = true;
        windWhistleSrc.playbackRate.value = 0.96;
        const windWhistleBP = ctx.createBiquadFilter();
        windWhistleBP.type = 'bandpass';
        windWhistleBP.frequency.value = 1050;
        windWhistleBP.Q.value = 1.35;
        const windWhistleGain = ctx.createGain();
        windWhistleGain.gain.value = 0.0001;
        windWhistleSrc.connect(windWhistleBP).connect(windWhistleGain).connect(windBus);

        // Dual Organic Wind Gust LFOs (0.29 Hz & 0.73 Hz) + 6.5 Hz Canopy Buffet Flutter
        const gustLfo1 = ctx.createOscillator();
        gustLfo1.type = 'sine';
        gustLfo1.frequency.value = 0.29;
        const gustBuffetG1 = ctx.createGain(); gustBuffetG1.gain.value = 0.14;
        const gustShearDetune = ctx.createGain(); gustShearDetune.gain.value = 260;
        const gustWhistleDetune = ctx.createGain(); gustWhistleDetune.gain.value = 180;
        gustLfo1.connect(gustBuffetG1).connect(windBuffetMod.gain);
        gustLfo1.connect(gustShearDetune).connect(windShearLP.detune);
        gustLfo1.connect(gustWhistleDetune).connect(windWhistleBP.detune);

        const gustLfo2 = ctx.createOscillator();
        gustLfo2.type = 'sine';
        gustLfo2.frequency.value = 0.73;
        const gustBuffetG2 = ctx.createGain(); gustBuffetG2.gain.value = 0.09;
        gustLfo2.connect(gustBuffetG2).connect(windBuffetMod.gain);

        const flutterLfo = ctx.createOscillator();
        flutterLfo.type = 'sine';
        flutterLfo.frequency.value = 6.5;
        const flutterG = ctx.createGain(); flutterG.gain.value = 0.0001;
        flutterLfo.connect(flutterG).connect(windBuffetMod.gain);

        // Sparse Metallic Reentry Hull Crackle (routed direct to master + cabinReverb so titanium pops shimmer past highCut!)
        const crackleSrc = ctx.createBufferSource();
        crackleSrc.buffer = cBuf;
        crackleSrc.loop = true;
        const crackleFilter = ctx.createBiquadFilter();
        crackleFilter.type = 'bandpass';
        crackleFilter.frequency.value = 2200;
        crackleFilter.Q.value = 1.25;
        const crackleGain = ctx.createGain();
        crackleGain.gain.value = 0.0001;
        crackleSrc.connect(crackleFilter).connect(crackleGain).connect(master);
        crackleGain.connect(cabinReverb);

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

        // 8. Pre-Allocated Zero-GC Per-Maneuver Signature Buses
        // 8A. Speed Up: Deep Diesel Induction Grunt & Intake Breath (warm triangle, low-Q — ZERO mid-high whine!)
        const intakeOsc = ctx.createOscillator();
        intakeOsc.type = 'triangle';
        intakeOsc.frequency.value = 110;
        const intakeFilt = ctx.createBiquadFilter();
        intakeFilt.type = 'bandpass';
        intakeFilt.frequency.value = 260;
        intakeFilt.Q.value = 1.15;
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
        lopeBurbleGain.gain.value = 5.5;
        lopeLfo.connect(lopeBurbleGain).connect(burbleLfo.frequency);
        const burbleLfoGain = ctx.createGain();
        burbleLfoGain.gain.value = 0.0001;
        burbleSrc.connect(burbleHP).connect(burbleLP);
        burbleOsc.connect(burbleOscG).connect(burbleLP);
        burbleLP.connect(burbleVca).connect(flightBus);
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

        // 8C. Dedicated Heavy Rocketship RCS Thrusters Bus (32 Hz HPF -> warm rocket chamber saturation -> 2.4 kHz LP -> jetsBus -> flightDuck!)
        const jetsHP = ctx.createBiquadFilter();
        jetsHP.type = 'highpass';
        jetsHP.frequency.value = 32;
        jetsHP.Q.value = 0.707;
        const jetsShaper = ctx.createWaveShaper();
        jetsShaper.oversample = IS_MOBILE ? 'none' : '2x';
        const jCurve = new Float32Array(257);
        const jNorm = Math.tanh(1.85) || 1.0;
        let jSum = 0;
        for (let i = 0; i < 257; i++) {
          const x = (i - 128) / 128;
          const y = Math.tanh(x * 1.85 + x * x * 0.14) / jNorm;
          jCurve[i] = y; jSum += y;
        }
        const jMean = jSum / 257;
        for (let i = 0; i < 257; i++) jCurve[i] -= jMean;
        jetsShaper.curve = jCurve;
        const jetsLP = ctx.createBiquadFilter();
        jetsLP.type = 'lowpass';
        jetsLP.frequency.value = 2400;
        jetsLP.Q.value = 0.70;
        const jetsBus = ctx.createGain();
        jetsBus.gain.value = 1.0;
        jetsHP.connect(jetsShaper).connect(jetsLP).connect(jetsBus).connect(flightDuck);

        // Persistent zero-GC RCS ignition stereo panners (replaces per-tap StereoPannerNode + setTimeout alloc!)
        const valvePanRoll  = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const valvePanYaw   = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const valvePanPitch = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (valvePanRoll)  valvePanRoll.connect(jetsHP);
        if (valvePanYaw)   valvePanYaw.connect(jetsHP);
        if (valvePanPitch) valvePanPitch.connect(jetsHP);

        // Roll Rocket Thrusters (A/D): Wide Stereo ±0.78, heavy crackling rocket plume + deep chamber growl + 13.5 Hz combustion burble!
        const rollJetSrc = ctx.createBufferSource();
        rollJetSrc.buffer = rocketBuf;
        rollJetSrc.loop = true;
        rollJetSrc.playbackRate.value = 0.96;
        const rollBP = ctx.createBiquadFilter();
        rollBP.type = 'bandpass';
        rollBP.frequency.value = 540;
        rollBP.Q.value = 0.78;
        const rollJetG = ctx.createGain();
        rollJetG.gain.value = 1.15;

        const rollToneOsc = ctx.createOscillator();
        rollToneOsc.type = 'triangle';
        rollToneOsc.frequency.value = 64;
        const rollToneLP = ctx.createBiquadFilter();
        rollToneLP.type = 'lowpass';
        rollToneLP.frequency.value = 190;
        rollToneLP.Q.value = 0.85;
        const rollToneG = ctx.createGain();
        rollToneG.gain.value = 0.28;

        const rollBodySrc = ctx.createBufferSource();
        rollBodySrc.buffer = nBuf;
        rollBodySrc.loop = true;
        const rollBodyLP = ctx.createBiquadFilter();
        rollBodyLP.type = 'lowpass';
        rollBodyLP.frequency.value = 190;
        rollBodyLP.Q.value = 0.92;
        const rollBodyG = ctx.createGain();
        rollBodyG.gain.value = 0.92;

        const rollFlutterMod = ctx.createGain();
        rollFlutterMod.gain.value = 0.86;
        const rollFlutterLfo = ctx.createOscillator();
        rollFlutterLfo.type = 'sine';
        rollFlutterLfo.frequency.value = 13.5;
        const rollFlutterG = ctx.createGain();
        rollFlutterG.gain.value = 0.16;
        rollFlutterLfo.connect(rollFlutterG).connect(rollFlutterMod.gain);

        const rollGain = ctx.createGain();
        rollGain.gain.value = 0.0001;
        const rollVarHP = ctx.createBiquadFilter();
        rollVarHP.type = 'highpass';
        rollVarHP.frequency.value = 28;
        rollVarHP.Q.value = 0.707;
        const rollVarLP = ctx.createBiquadFilter();
        rollVarLP.type = 'lowpass';
        rollVarLP.frequency.value = 4400;
        rollVarLP.Q.value = 0.707;
        const rollPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        rollJetSrc.connect(rollBP).connect(rollJetG).connect(rollFlutterMod);
        rollToneOsc.connect(rollToneLP).connect(rollToneG).connect(rollFlutterMod);
        rollBodySrc.connect(rollBodyLP).connect(rollBodyG).connect(rollFlutterMod);
        rollFlutterMod.connect(rollGain).connect(rollVarHP).connect(rollVarLP);
        if (rollPanner) {
          rollVarLP.connect(rollPanner).connect(jetsHP);
        } else {
          rollVarLP.connect(jetsHP);
        }

        // 8D. Yaw Rocket Thrusters (Left/Right): Mid Stereo ±0.50, deeper heavy side-thruster crackle + 58 Hz chamber rumble!
        const yawJetSrc = ctx.createBufferSource();
        yawJetSrc.buffer = rocketBuf;
        yawJetSrc.loop = true;
        yawJetSrc.playbackRate.value = 0.86; // deeper, staggered playback rate prevents comb filtering!
        const yawVaneBP = ctx.createBiquadFilter();
        yawVaneBP.type = 'bandpass';
        yawVaneBP.frequency.value = 420;
        yawVaneBP.Q.value = 0.82;
        const yawVaneGain = ctx.createGain();
        yawVaneGain.gain.value = 1.12;

        const yawTorqueOsc = ctx.createOscillator();
        yawTorqueOsc.type = 'triangle';
        yawTorqueOsc.frequency.value = 58;
        const yawTorqueLP = ctx.createBiquadFilter();
        yawTorqueLP.type = 'lowpass';
        yawTorqueLP.frequency.value = 175;
        yawTorqueLP.Q.value = 0.85;
        const yawTorqueG = ctx.createGain();
        yawTorqueG.gain.value = 0.34;

        const yawBodySrc = ctx.createBufferSource();
        yawBodySrc.buffer = nBuf;
        yawBodySrc.loop = true;
        const yawLP = ctx.createBiquadFilter();
        yawLP.type = 'lowpass';
        yawLP.frequency.value = 165;
        yawLP.Q.value = 0.90;
        const yawBodyG = ctx.createGain();
        yawBodyG.gain.value = 0.94;

        const yawGain = ctx.createGain();
        yawGain.gain.value = 0.0001;
        const yawVarHP = ctx.createBiquadFilter();
        yawVarHP.type = 'highpass';
        yawVarHP.frequency.value = 28;
        yawVarHP.Q.value = 0.707;
        const yawVarLP = ctx.createBiquadFilter();
        yawVarLP.type = 'lowpass';
        yawVarLP.frequency.value = 4400;
        yawVarLP.Q.value = 0.707;
        const yawPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        yawJetSrc.connect(yawVaneBP).connect(yawVaneGain).connect(yawGain);
        yawTorqueOsc.connect(yawTorqueLP).connect(yawTorqueG).connect(yawGain);
        yawBodySrc.connect(yawLP).connect(yawBodyG).connect(yawGain);
        yawGain.connect(yawVarHP).connect(yawVarLP);
        if (yawPanner) {
          yawVarLP.connect(yawPanner).connect(jetsHP);
        } else {
          yawVarLP.connect(jetsHP);
        }

        // 8E. Pitch Up / Down Rocket Thrusters (on jetsBus!): Massive ventral/dorsal chamber sub + fiery rocket crackle!
        const pitchSubOsc = ctx.createOscillator();
        pitchSubOsc.type = 'sine';
        pitchSubOsc.frequency.value = 52;
        const pitchHarmOsc = ctx.createOscillator();
        pitchHarmOsc.type = 'triangle';
        pitchHarmOsc.frequency.value = 104;
        const pitchHarmLP = ctx.createBiquadFilter();
        pitchHarmLP.type = 'lowpass';
        pitchHarmLP.frequency.value = 200;
        const pitchHarmG = ctx.createGain();
        pitchHarmG.gain.value = 0.36;
        const pitchSubGain = ctx.createGain();
        pitchSubGain.gain.value = 0.0001;

        const pitchAirSrc = ctx.createBufferSource();
        pitchAirSrc.buffer = rocketBuf;
        pitchAirSrc.loop = true;
        pitchAirSrc.playbackRate.value = 0.94;
        const pitchAirFilt = ctx.createBiquadFilter();
        pitchAirFilt.type = 'bandpass';
        pitchAirFilt.frequency.value = 480;
        pitchAirFilt.Q.value = 0.80;
        const pitchAirGain = ctx.createGain();
        pitchAirGain.gain.value = 0.0001;

        pitchSubOsc.connect(pitchSubGain);
        pitchHarmOsc.connect(pitchHarmLP).connect(pitchHarmG).connect(pitchSubGain);
        pitchSubGain.connect(jetsHP);
        pitchAirSrc.connect(pitchAirFilt).connect(pitchAirGain).connect(jetsHP);

        // Start all continuous oscillators and staggered noise loops (zero phase/comb cancellation!)
        oscRoot.start(); oscDetune.start(); oscFiveCyl.start(); oscFifth.start(); oscSub.start(); oscDeepSub.start();
        oscExoticHi.start();
        oscChordA.start(); oscChordB.start(); gritSrc.start(0, 0.42);
        dieselSrc.start(0, Math.random() * 2.4); hullSrc.start(0, Math.random() * 2.8);
        chugLfo.start(); lopeLfo.start(); driftLfo.start(); jitterSrc.start(0, Math.random() * 2.0); strainOsc.start();
        windBuffetSrc.start(0, 0.25); windShearSrc.start(0, 0.72); windWhistleSrc.start(0, 1.88);
        gustLfo1.start(); gustLfo2.start(); flutterLfo.start();
        crackleSrc.start(0, 0.10);
        warpOsc1.start(); warpOsc2.start();
        intakeOsc.start(); intakeAirSrc.start(0, 1.15);
        burbleSrc.start(0, 0.85); burbleOsc.start(); burbleLfo.start(); brakeSrc.start(0, 2.10);
        rollJetSrc.start(0, 0.00); rollToneOsc.start(); rollFlutterLfo.start(); rollBodySrc.start(0, 0.15);
        yawJetSrc.start(0, 0.93); yawTorqueOsc.start(); yawBodySrc.start(0, 1.48);
        pitchSubOsc.start(); pitchHarmOsc.start(); pitchAirSrc.start(0, 1.87);

        this.nodes = {
          master, masterOut, safetyLimiter, uiBus, cabinReverb, reverbHP, cabinWet,
          impactBus, aftermathBus,
          flightBus, flightDuck, flightRevSend, shaper, postDriveMakeup, dcBlock, panner,
          subLP, subBus, subDryGain, subMonoEnv, subChugGain, chordLP,
          bodyEQ, mudNotchEQ, fatigueDipEQ, highCut,
          engineMix, engineLP1, chugVca,
          oscRoot, gRoot, oscDetune, gDetune, oscFiveCyl, gFiveCyl, oscFifth, gFifth, oscSub, gSub, oscDeepSub, gDeepSub,
          oscExoticHi, gExoticHi,
          oscChordA, oscChordB, gChordA, gChordB,
          dieselSrc, dieselLP, dieselGain, hullSrc, hullSubGain, hullBodyLP, hullBodyGain,
          gritFilter, gritVca, lfoGritGain,
          chugLfo, lfoFilterGain, lfoAmpGain, lfoPitchGain,
          lopeLfo, lopeFmGain, lopeFilterGain, lopeAmpGain,
          driftLfo, driftChugGain, driftDetuneGain, driftFiltGain,
          jitterSrc, jitterChugGain, jitterCutGain, jitterAmpGain,
          strainOsc, strainLP, strainGain,
          windBus, windHP, windBuffetBP, windBuffetGain, windShearHP, windShearLP, windShearGain,
          windWhistleBP, windWhistleGain, gustBuffetG1, gustBuffetG2, gustShearDetune, gustWhistleDetune, flutterG,
          crackleFilter, crackleGain,
          warpOsc1, warpOsc2, warpFilt, warpGain,
          intakeOsc, intakeFilt, intakeGain, intakeAirFilt, intakeAirGain,
          burbleOsc, burbleLP, burbleVca, burbleLfo, burbleLfoGain,
          brakeFilt, brakeGain,
          jetsHP, jetsBus, valvePanRoll, valvePanYaw, valvePanPitch,
          rollBP, rollJetG, rollToneOsc, rollToneLP, rollToneG, rollBodyLP, rollBodyG, rollFlutterG, rollGain, rollVarHP, rollVarLP, rollPanner,
          yawLP, yawVaneBP, yawVaneGain, yawTorqueOsc, yawTorqueG, yawBodyG, yawGain, yawVarHP, yawVarLP, yawPanner,
          pitchSubOsc, pitchHarmOsc, pitchHarmG, pitchSubGain, pitchAirFilt, pitchAirGain
        };
        this.applyTuneSettings();
        this.synthReady = true;
      } catch (_) {
        this.enabled = false;
      }
    }

    // Transient impact ducking on dedicated flightDuck gain node (ducks flightBus, subMonoEnv, windBus, and jetsBus cleanly!)
    _duckFlightForImpact(amount = 0.25, holdSec = 0.12, relSec = 0.35) {
      if (!this.ctx || !this.nodes || !this.nodes.flightDuck) return;
      try {
        const now = this.ctx.currentTime;
        const g = this.nodes.flightDuck.gain;
        const duckTarget = Math.max(0.30, 1.0 - Math.max(0, Math.min(0.70, amount)));
        if (typeof g.cancelAndHoldAtTime === 'function') {
          g.cancelAndHoldAtTime(now);
        } else {
          const cur = Math.max(0.30, Math.min(1.0, g.value || 1.0));
          g.cancelScheduledValues(now);
          g.setValueAtTime(cur, now);
        }
        g.linearRampToValueAtTime(duckTarget, now + 0.015);
        g.setValueAtTime(duckTarget, now + 0.015 + holdSec);
        g.exponentialRampToValueAtTime(1.0, now + 0.015 + holdSec + relSec);
      } catch (_) {}
    }

    // Auto-duck sustained aftermath rumble briefly on rapid multi-strikes so impacts never stack into mud!
    _duckAftermathForImpact() {
      if (!this.ctx || !this.nodes || !this.nodes.aftermathBus) return;
      try {
        const now = this.ctx.currentTime;
        const g = this.nodes.aftermathBus.gain;
        if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(now);
        else { g.cancelScheduledValues(now); g.setValueAtTime(Math.max(0.4, Math.min(1.0, g.value || 1.0)), now); }
        g.linearRampToValueAtTime(0.62, now + 0.018);
        g.exponentialRampToValueAtTime(1.0, now + 0.58);
      } catch (_) {}
    }

    silenceFlight() {
      if (this._flightSilenced || !this.synthReady || !this.nodes || !this.ctx) return;
      this._flightSilenced = true;
      try {
        const now = this.ctx.currentTime;
        const n = this.nodes;
        n.flightBus.gain.setTargetAtTime(0.0001, now, 0.12);
        if (n.subMonoEnv) n.subMonoEnv.gain.setTargetAtTime(0.0001, now, 0.12);
        n.windBus.gain.setTargetAtTime(0.0001, now, 0.12);
        n.rollGain.gain.setTargetAtTime(0.0001, now, 0.06);
        n.yawGain.gain.setTargetAtTime(0.0001, now, 0.06);
        n.intakeGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.intakeAirGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.burbleVca.gain.setTargetAtTime(0.0001, now, 0.08);
        n.burbleLfoGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.brakeGain.gain.setTargetAtTime(0.0001, now, 0.08);
        n.pitchSubGain.gain.setTargetAtTime(0.0001, now, 0.06);
        n.pitchAirGain.gain.setTargetAtTime(0.0001, now, 0.06);
        n.crackleGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this._prevRollSign = 0;
        this._prevYawSign = 0;
        this._prevPitchSign = 0;
        if (this._warpActive) {
          n.warpGain.gain.setTargetAtTime(0.0001, now, 0.10);
          this._warpActive = false;
        }
        if (this._evaJetGain) {
          this._evaJetGain.gain.setTargetAtTime(0.0001, now, 0.05);
        }
        if (this._evaBodyGain) {
          this._evaBodyGain.gain.setTargetAtTime(0.0001, now, 0.05);
        }
        this._evaWasFiring = false;
      } catch (_) {}
    }

    // ---- Personal EVA Jetpack Thrusters: Same Shock-Cell Crackle & Flutter Voice as Ship Stabilizers, High-Passed (Not Bassy!) ----
    updateEvaJetpack(mainLvl = 0, rcsLvl = 0) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const rBuf = this.rocketBuf || this.noiseBuf;
        if (!this._evaJetGain && rBuf) {
          // Layer 1: Same rocketBuf shock-cell crackle & combustion burble as the ship's stabilizers, pitched up & high-passed at 420 Hz (zero bass!)
          const src = ctx.createBufferSource();
          src.buffer = rBuf;
          src.loop = true;
          src.playbackRate.value = 1.65;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 380;
          hp.Q.value = 0.707;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 980;
          bp.Q.value = 0.80;
          // Gentle combustion flutter matching the ship's stabilizer character (16.5 Hz)
          const flMod = ctx.createGain();
          flMod.gain.value = 0.88;
          const flLfo = ctx.createOscillator();
          flLfo.type = 'sine';
          flLfo.frequency.value = 16.5;
          const flAmt = ctx.createGain();
          flAmt.gain.value = 0.14;
          flLfo.connect(flAmt).connect(flMod.gain);
          flLfo.start(now);
          // Warm miniature chamber saturation -> 1.65 kHz vacuum-muted suit-conducted rolloff (quiet & muted in space, still audible)
          const shaper = ctx.createWaveShaper();
          const cLen = 512, curve = new Float32Array(cLen);
          for (let i = 0; i < cLen; i++) {
            const x = (i * 2) / cLen - 1;
            curve[i] = Math.tanh(x * 1.45) * 0.90;
          }
          shaper.curve = curve;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 1650;
          lp.Q.value = 0.65;
          const g = ctx.createGain();
          g.gain.value = 0.0001;
          src.connect(hp).connect(bp).connect(flMod).connect(shaper).connect(lp).connect(g).connect(this.nodes.master);
          src.start(now);
          this._evaJetSrc = src;
          this._evaJetBp = bp;
          this._evaJetGain = g;
          this._evaJetLfo = flLfo;
        }
        if (!this._evaJetGain) return;
        const m = Math.max(0, Math.min(1, mainLvl));
        const r = Math.max(0, Math.min(1, rcsLvl));
        const firing = (m > 0.03 || r > 0.03);
        // Subtle vacuum-muted suit-conducted solenoid valve tick when thruster engages (debounced 100 ms)
        if (firing && !this._evaWasFiring && (now - (this._lastEvaValveT || -99)) > 0.10) {
          this._lastEvaValveT = now;
          const vOsc = ctx.createOscillator();
          vOsc.type = 'triangle';
          vOsc.frequency.setValueAtTime(m > r ? 480 : 600, now);
          vOsc.frequency.exponentialRampToValueAtTime(260, now + 0.018);
          const vg = ctx.createGain();
          vg.gain.setValueAtTime(0.0005, now);
          vg.gain.linearRampToValueAtTime(0.018, now + 0.002);
          vg.gain.exponentialRampToValueAtTime(0.0004, now + 0.022);
          vOsc.connect(vg).connect(this.nodes.master);
          vOsc.start(now); vOsc.stop(now + 0.026);
          this._autoDisconnect(vOsc, vg);
        }
        this._evaWasFiring = firing;

        const targetGain = firing ? Math.min(0.095, 0.0001 + m * 0.082 + r * 0.058) : 0.0001;
        const targetFreq = (m > r) ? 920 : 1280;
        const targetRate = (m > r) ? 1.48 : 1.78;
        this._evaJetBp.frequency.setTargetAtTime(targetFreq, now, 0.030);
        if (this._evaJetSrc) this._evaJetSrc.playbackRate.setTargetAtTime(targetRate, now, 0.030);
        this._evaJetGain.gain.setTargetAtTime(targetGain, now, (firing ? 0.025 : 0.050));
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

    applyTuneSettings() {
      if (!this.nodes || !this.ctx) return;
      const n = this.nodes;
      const t = this.tune;
      const now = this.ctx.currentTime;
      if (t.wave !== this._lastWaveKey) {
        this._lastWaveKey = t.wave;
        const applyW = (osc, fallbackType) => {
          if (!osc) return;
          if (t.wave === 'sine') osc.type = 'sine';
          else if (t.wave === 'saw') osc.type = 'sawtooth';
          else if (this._waves && this._waves[t.wave]) osc.setPeriodicWave(this._waves[t.wave]);
          else osc.type = fallbackType;
        };
        applyW(n.oscRoot, 'triangle');
        applyW(n.oscDetune, 'triangle');
        applyW(n.oscFiveCyl, 'triangle');
        if (n.oscFifth) n.oscFifth.type = t.wave === 'sine' ? 'sine' : (t.wave === 'saw' ? 'sawtooth' : 'triangle');
        if (n.oscExoticHi) n.oscExoticHi.type = t.wave === 'sine' ? 'sine' : (t.wave === 'saw' ? 'sawtooth' : 'triangle');
      }
      if (t.drive !== this._lastDriveVal && n.shaper) {
        this._lastDriveVal = t.drive;
        const d = Math.max(0, Math.min(1, t.drive / 100));
        const k = 1.0 + d * 4.8;
        const asym = d * 0.24;
        const norm = Math.tanh(k) || 1.0;
        const curve = this._shaperCurve || (this._shaperCurve = new Float32Array(513));
        const mid = 256;
        let sum = 0;
        for (let i = 0; i < 513; i++) {
          const x = (i - mid) / mid;
          const y = Math.tanh(x * k + x * x * asym) / norm;
          curve[i] = y;
          sum += y;
        }
        // Subtract true DC mean (not midpoint) so asymmetric saturation stays 100% DC-centered!
        const dcMean = sum / 513;
        for (let i = 0; i < 513; i++) curve[i] -= dcMean;
        n.shaper.curve = curve;
        if (n.postDriveMakeup) {
          n.postDriveMakeup.gain.setTargetAtTime(0.92 / (1.0 + d * 0.42), now, 0.03);
        }
      }
      const cab = t.cabinSpace !== undefined ? t.cabinSpace : 35;
      if (cab !== this._lastCabinSpace && n.cabinWet) {
        this._lastCabinSpace = cab;
        n.cabinWet.gain.setTargetAtTime(Math.max(0.0001, (cab / 100) * 0.34), now, 0.04);
      }
      const jv = t.jetsVol !== undefined ? t.jetsVol : 95;
      if (jv !== this._lastJetsVol && n.jetsBus) {
        this._lastJetsVol = jv;
        n.jetsBus.gain.setTargetAtTime(Math.max(0.0001, (jv / 100) * 0.78), now, 0.03);
      }
      // Refresh non-custom gearMap slots once when tune changes so updateFlightSynth is zero-GC!
      if (!Array.isArray(t.gearMap)) t.gearMap = [];
      for (let g = 0; g <= 5; g++) {
        if (!t.gearMap[g] || !t.gearMap[g].custom) {
          t.gearMap[g] = computeAutoGearProfile(t, g);
        }
      }
      // Force immediate synth update on next tick so Sound Studio drags respond with zero lag
      this._synthAccum = 0.05;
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

        // Exact 5-Gear x 5-Speed Transmission sync (G1..G5, RPM climbs cleanly across beads 1..5 and drops on shift!)
        let gear = 0, rpm = 0.08;
        if (st.gear !== undefined) {
          gear = st.gear | 0;
          const gStep = Math.max(0, Math.min(5, st.gearStep || 0));
          if (gear > 0 && spd > 0.5) {
            const stepFrac = (Math.max(1, gStep) - 0.35) / 4.65;
            const logRpm = Math.max(0, Math.min(1, (logSpd - Math.max(0, (gear - 1) * 3.32)) / 3.5));
            rpm = Math.max(0.16, Math.min(1.0, stepFrac * 0.72 + logRpm * 0.28));
          } else if (st.takeoffSpool > 0.02) {
            rpm = 0.14 + st.takeoffSpool * 0.68;
          }
        } else if (spd > 6) {
          const gFloat = Math.max(0, Math.min(5.4, (logSpd - 2.6) * 0.68));
          gear = Math.min(5, Math.floor(gFloat) + 1);
          rpm = Math.max(0.15, Math.min(1.0, gFloat - Math.floor(gFloat)));
          if (gear >= 5) rpm = Math.min(1.0, 0.35 + (logSpd - 11.4) * 0.06);
        } else if (st.takeoffSpool > 0.02) {
          rpm = 0.14 + st.takeoffSpool * 0.68;
        }

        // Glued DSG / starship gear-shift with brief torque-cut, DSG upshift brap & rev-match downshift blip!
        if (gear !== this.prevGear && now - this.lastShiftT > 0.18 && (gear > 0 || this.prevGear > 0)) {
          const dir = gear > this.prevGear ? 1 : -1;
          this.triggerGearShift(dir, inAtmo);
          // Upshift: let natural gear-base step handle pitch (zero double-drop); Downshift: crisp +20% rev-match blip!
          this.shiftEnv = dir > 0 ? 0.0 : 0.20;
          this.shiftCut = dir > 0 ? 0.42 : 0.18;
          this.lastShiftT = now;
        }
        this.prevGear = gear;
        this.shiftEnv *= Math.exp(-effDt * 6.5);
        this.shiftCut *= Math.exp(-effDt * 16.0);

        // Decoupled speed-barrier shockwave boom: fires only on major velocity-regime leaps (never collides with routine shifts!)
        const speedTier = spd >= 32 ? Math.floor(logSpd / 5.0) : 0;
        if (speedTier > this.prevSpeedTier) {
          if (now - this.lastBoomT > 0.85 && now - this.lastShiftT > 0.18) {
            this.playSpeedShockBoom(speedTier, inAtmo, bodyKind);
            this.lastBoomT = now;
          }
          this.prevSpeedTier = speedTier;
        } else if (speedTier < this.prevSpeedTier) {
          this.prevSpeedTier = speedTier;
        }

        // Signed Per-Maneuver Envelopes (+ Sound Studio Rev-Blip hold & overrun release!)
        if (this.revBlip > 0.002) {
          this.revRelease = 0;
        } else if (this.revRelease > 0.002) {
          this.revRelease *= Math.exp(-effDt * 2.6);
        } else {
          this.revRelease = 0;
        }
        const revHold = Math.max(0, Math.min(1, this.revBlip || 0));
        if (revHold > 0.01) rpm = Math.max(rpm, 0.25 + revHold * 0.72);
        const thCmd = Math.max(-1, Math.min(1, throttleDelta + accelNorm * 0.45 - this.shiftEnv * 1.4 + revHold * 0.85 - this.revRelease * 0.80));
        const thUp = Math.max(0, thCmd);
        const thDown = (spd > 2 || throttleDelta < -0.15 || this.revRelease > 0.08) ? Math.max(0, -thCmd) : 0;
        const rollMag = Math.min(1.0, Math.abs(rollRate) / 1.85);
        const yawMag  = Math.min(1.0, Math.abs(yawRate) / 1.15);
        const pitchUp   = Math.min(1.0, Math.max(0, pitchRate / 1.25));
        const pitchDown = Math.min(1.0, Math.max(0, -pitchRate / 1.25));
        const pitchMag  = Math.max(pitchUp, pitchDown);

        // Progressive sporty intensity curve across speed regimes
        const speedIntensity = Math.min(1.0, Math.max(0, (logSpd - 2.0) / 14.0));

        // Slewed Neutral <-> Gear engagement (~160ms) so Neutral feels alive and never snaps abruptly!
        const tn = this.tune;
        const isNeutral = (gear <= 0 && spd < 2.2 && (st.takeoffSpool || 0) < 0.02 && revHold < 0.02 && this.revRelease < 0.05);
        const targetActive = isNeutral ? 0.0 : Math.min(1.0, (gear > 0 ? 1.0 : 0.0) * 0.90 + Math.min(1.0, spd / 24.0) + (st.takeoffSpool || 0) + revHold * 0.95 + this.revRelease * 0.55);
        const actLerp = 1.0 - Math.exp(-effDt / 0.16);
        this._activeMix += (targetActive - this._activeMix) * actLerp;
        const activeMix = Math.max(0, Math.min(1, this._activeMix));
        const idleOnly = 1.0 - activeMix;

        // Resolve Per-Gear Profile (zero-GC read from precomputed gearMap; fallback only if slot missing)
        const gearIdx = Math.max(0, Math.min(5, gear | 0));
        const gSlot = (Array.isArray(tn.gearMap) && tn.gearMap[gearIdx])
          ? tn.gearMap[gearIdx]
          : computeAutoGearProfile(tn, gearIdx);
        const nSlot = (Array.isArray(tn.gearMap) && tn.gearMap[0])
          ? tn.gearMap[0]
          : computeAutoGearProfile(tn, 0);

        // 4 Uncoupled Ornstein-Uhlenbeck Stochastic Random Walks + Organic Combustion Stutter (ZERO metronomic LFO periodicity!)
        const stepOU = (x, tau, sigma) => {
          const a = Math.exp(-effDt / tau);
          const r = (Math.random() + Math.random() + Math.random() - 1.5) * 1.1547;
          return Math.max(-1.0, Math.min(1.0, x * a + sigma * Math.sqrt(Math.max(0, 1 - a * a)) * r));
        };
        this._rwChug  = stepOU(this._rwChug,  0.55, 0.72);
        this._rwCut   = stepOU(this._rwCut,   0.85, 0.68);
        this._rwPitch = stepOU(this._rwPitch, 1.20, 0.58);
        this._rwTilt  = stepOU(this._rwTilt,  0.42, 0.78);
        const wanderChug  = 0.5 + 0.5 * this._rwChug;
        const wanderCut   = 0.5 + 0.5 * this._rwCut;
        const wanderPitch = 0.5 + 0.5 * this._rwPitch;
        const chugVarNorm  = Math.max(0, Math.min(1, (tn.chugVar  !== undefined ? tn.chugVar  : 45) / 100.0));
        const pitchVarNorm = Math.max(0, Math.min(1, (tn.pitchVar !== undefined ? tn.pitchVar : 22) / 100.0));
        const cutVarNorm   = Math.max(0, Math.min(1, (tn.cutVar   !== undefined ? tn.cutVar   : 26) / 100.0));

        // Subtle organic uneven-firing combustion dip / stutter (every 0.9-2.8s, 35-75ms brief throat catch)
        this._misfireTimer -= effDt;
        if (this._misfireTimer <= 0) {
          this._misfireDur = 0.036 + Math.random() * 0.042;
          this._misfireT = this._misfireDur;
          this._misfireDepth = 0.18 + Math.random() * 0.22;
          const rateMul = 1.15 - chugVarNorm * 0.45;
          this._misfireTimer = (0.85 + Math.random() * 2.15) * rateMul;
        }
        if (this._misfireT > 0) {
          this._misfireT = Math.max(0, this._misfireT - effDt);
          const uM = 1.0 - (this._misfireT / Math.max(0.01, this._misfireDur));
          this._misfireEnv = Math.sin(uM * Math.PI) * (this._misfireDepth || 0.24) * (0.30 + 0.70 * chugVarNorm);
        } else {
          this._misfireEnv = 0;
        }
        const misfire = this._misfireEnv;

        const gearBase = gSlot.pitchHz;
        const bankLoad = Math.abs(st.bankRad || 0) * Math.min(1, spd / 260) * inAtmo;
        const strain = activeMix * Math.min(1.20, Math.max(0, accelNorm * 0.65) + thUp * 0.42 + bankLoad * 0.72 + turnMag * 0.34 + Math.max(0, gLoad - 1.12) * 0.20 + (st.takeoffSpool || 0) * 0.62 + speedIntensity * 0.32);
        const decelDrop = 1.0 - (thDown > 0.15 && spd > 12 ? thDown * 0.085 : 0);
        const pitchWanderMul = 1.0 + (wanderPitch - 0.5) * 0.105 * (0.28 + 0.72 * pitchVarNorm);
        const pitchBend = (1.0 + pitchUp * 0.025 - pitchDown * 0.012) * decelDrop * pitchWanderMul;
        const activeF0 = Math.max(24, (gearBase + rpm * tn.revSpan + strain * 10.5 + speedIntensity * 14) * (1 + this.shiftEnv) * pitchBend);
        const neutralF0 = Math.max(22, nSlot.pitchHz * pitchWanderMul);
        const f0 = neutralF0 * idleOnly + activeF0 * activeMix;

        // Clean Deep Sub-Bass Bus (32 Hz floor stops 24 Hz compressor pumping; per-gear subBass override!)
        const effSubPct = nSlot.subBass * idleOnly + gSlot.subBass * activeMix;
        const subScale = effSubPct / 100.0;
        n.subBus.gain.setTargetAtTime(0.84 * subScale * (idleOnly * 0.78 + activeMix), now, 0.055);
        n.oscSub.frequency.setTargetAtTime(Math.max(30, f0), now, 0.044);
        n.gSub.gain.setTargetAtTime(0.14 * (idleOnly * 0.60 + activeMix), now, 0.055);
        n.oscDeepSub.frequency.setTargetAtTime(Math.max(28, f0 * 0.50), now, 0.056);
        n.gDeepSub.gain.setTargetAtTime(0.18 * (idleOnly * 0.78 + activeMix), now, 0.055);

        // Physical Diesel Prime Mover + Tectonic Continent Hull Mass (primary organic core!)
        if (n.dieselSrc && n.dieselGain && n.dieselLP) {
          const dRate = Math.max(0.48, Math.min(2.15, (f0 / 31.0) * (0.86 + rpm * 0.34 + thUp * 0.14) * (1.0 + this._rwPitch * 0.035)));
          n.dieselSrc.playbackRate.setTargetAtTime(dRate, now, 0.055);
          n.dieselLP.frequency.setTargetAtTime(Math.max(210, Math.min(1800, 320 + (gSlot.cutoff * 0.85) + rpm * 290 + thUp * 260)), now, 0.050);
          const dLvl = (0.44 * idleOnly + (0.64 + rpm * 0.22 + thUp * 0.18 + strain * 0.14) * activeMix) * (0.72 + (tn.drive / 100.0) * 0.35);
          n.dieselGain.gain.setTargetAtTime(Math.min(0.95, dLvl), now, 0.050);
        }
        if (n.hullSrc && n.hullSubGain && n.hullBodyGain && n.hullBodyLP) {
          const hRate = Math.max(0.70, Math.min(1.55, 0.82 + speedIntensity * 0.42 + strain * 0.18 + this._rwCut * 0.04));
          n.hullSrc.playbackRate.setTargetAtTime(hRate, now, 0.085);
          n.hullBodyLP.frequency.setTargetAtTime(160 + speedIntensity * 180 + inAtmo * 120 + thUp * 90, now, 0.075);
          const hSub = (0.34 * idleOnly + (0.48 + speedIntensity * 0.30 + strain * 0.20) * activeMix) * subScale;
          const hBod = (0.18 * idleOnly + (0.36 + speedIntensity * 0.36 + inAtmo * 0.22 + thUp * 0.16) * activeMix);
          n.hullSubGain.gain.setTargetAtTime(Math.min(0.88, hSub), now, 0.070);
          n.hullBodyGain.gain.setTargetAtTime(Math.min(0.72, hBod), now, 0.070);
        }

        // Subordinate Flywheel Harmonic Reinforcement (tamed ~55% so it reinforces mechanical mass without sounding like a synth chord!)
        n.oscRoot.frequency.setTargetAtTime(f0, now, 0.038);
        n.gRoot.gain.setTargetAtTime(0.15 * (idleOnly * 0.42 + activeMix), now, 0.055);
        const detuneRatio = 1.0072 + strain * 0.0022 + pitchUp * 0.0018 + this._rwPitch * 0.0032 * (0.35 + pitchVarNorm);
        n.oscDetune.frequency.setTargetAtTime(f0 * detuneRatio, now, 0.044);
        n.gDetune.gain.setTargetAtTime(0.04 * idleOnly + 0.095 * activeMix, now, 0.055);
        n.oscFiveCyl.frequency.setTargetAtTime(f0 * (2.50 + turnMag * 0.0022 + this._rwTilt * 0.003), now, 0.044);
        n.gFiveCyl.gain.setTargetAtTime(activeMix * (tn.fiveCyl / 100.0) * 0.13, now, 0.065);
        n.oscFifth.frequency.setTargetAtTime(f0 * (1.50 + turnMag * 0.002 + pitchUp * 0.0018), now, 0.044);
        n.gFifth.gain.setTargetAtTime(activeMix * (tn.fifth / 100.0) * 0.14, now, 0.065);
        n.oscExoticHi.frequency.setTargetAtTime(f0 * (2.004 + thUp * 0.003), now, 0.040);
        const upperScale = tn.upper / 100.0;
        const exoticLvl = activeMix * upperScale * (0.055 + Math.pow(rpm, 1.1) * 0.105 + thUp * 0.065);
        n.gExoticHi.gain.setTargetAtTime(Math.max(0.0001, exoticLvl), now, 0.045);

        // Wide-Stereo Glassy Space Hull Chords (muted in Neutral & subtle in atmosphere so they never drone!)
        const chordScale = tn.chords / 100.0;
        n.chordLP.frequency.setTargetAtTime(520 + inSpace * 900, now, 0.09);
        n.oscChordA.frequency.setTargetAtTime(f0 * (1.50 + inSpace * 0.50 + pitchDown * 0.015), now, 0.09);
        n.oscChordB.frequency.setTargetAtTime(f0 * (2.00 + inSpace * 1.00 + pitchDown * 0.015), now, 0.10);
        n.gChordA.gain.setTargetAtTime(Math.max(0.0001, chordScale * activeMix * (0.018 + inSpace * 0.145 + bankLoad * 0.035)), now, 0.08);
        n.gChordB.gain.setTargetAtTime(Math.max(0.0001, chordScale * activeMix * (0.012 + inSpace * 0.105 + turnMag * 0.025)), now, 0.08);

        // Sculpted De-Hummed Cockpit Bass & Hollow-Boxiness Notch EQ
        n.bodyEQ.gain.setTargetAtTime(1.5 + pitchUp * 0.5 - pitchDown * 0.3 + inSpace * 0.5, now, 0.065);
        if (n.mudNotchEQ) n.mudNotchEQ.gain.setTargetAtTime(-5.5 - idleOnly * 1.0 + thUp * 0.6, now, 0.065);

        // Normalized Pre-Shaper Drive Headroom [0.24..0.82] so WaveShaper stays inside smooth tanh tube knee
        const driveNorm = tn.drive / 100.0;
        const mixGain = (0.32 + driveNorm * 0.42) * (idleOnly * 0.56 + activeMix * (0.88 + rpm * 0.12 + thUp * 0.10));
        n.engineMix.gain.setTargetAtTime(Math.max(0.20, Math.min(0.82, mixGain)), now, 0.045);

        // Per-Gear Range-Driven Skewed Combustion Chug + Coupled Cam Lope + Audio-Rate Stochastic Jitter!
        const effChugAmt = nSlot.chugAmt * idleOnly + gSlot.chugAmt * activeMix;
        const chugScale = Math.pow(Math.max(0, effChugAmt) / 100.0, 0.86);
        const lopeScale = tn.lope / 100.0;
        const driftScale = tn.drift / 100.0;
        const fiveCylNorm = tn.fiveCyl / 100.0;

        const lowSpdChug = 0.74 + (1.0 - Math.min(1.0, spd / 4200)) * 0.26;
        const idleChugFloor = idleOnly * (nSlot.custom ? chugScale : Math.max(0.28, chugScale * 0.65));
        const dChug = Math.min(1.0, idleChugFloor + activeMix * chugScale * (1.0 - inSpace * 0.20) * lowSpdChug);
        const dLope = Math.min(1.0, idleOnly * 0.34 * lopeScale + activeMix * lopeScale * (1.0 - inSpace * 0.24) * (1.0 - Math.min(0.32, speedIntensity * 0.42)));

        // Range-driven chug rate: RPM/throttle sweeps across [min..max] while uncoupled OU walker roams organically!
        const gLo = Math.min(gSlot.chugMinHz, gSlot.chugMaxHz);
        const gHi = Math.max(gSlot.chugMinHz, gSlot.chugMaxHz);
        const nLo = Math.min(nSlot.chugMinHz, nSlot.chugMaxHz);
        const nHi = Math.max(nSlot.chugMinHz, nSlot.chugMaxHz);
        const rpmPos = Math.max(0, Math.min(1, rpm * 0.78 + thUp * 0.22 - thDown * 0.16));
        const activeRangePos = Math.max(0, Math.min(1, rpmPos * (1.0 - chugVarNorm * 0.56) + wanderChug * (0.16 + chugVarNorm * 0.78)));
        const neutralRangePos = Math.max(0, Math.min(1, 0.20 + wanderChug * (0.45 + chugVarNorm * 0.55)));
        const idleChugHz = nLo + (nHi - nLo) * neutralRangePos;
        const activeChugHz = gLo + (gHi - gLo) * activeRangePos;
        const chugHz = Math.max(0.6, idleChugHz * idleOnly + activeChugHz * activeMix);
        n.chugLfo.frequency.setTargetAtTime(chugHz, now, 0.042);
        const lopeHz = Math.max(0.65, chugHz * (0.486 - fiveCylNorm * 0.088 + this._rwTilt * 0.035));
        n.lopeLfo.frequency.setTargetAtTime(lopeHz, now, 0.060);
        n.lopeFmGain.gain.setTargetAtTime(chugHz * 0.26 * dLope, now, 0.060);
        n.driftChugGain.gain.setTargetAtTime(chugHz * (0.095 * driftScale + 0.075 * chugVarNorm), now, 0.070);

        // Audio-rate stroke-to-stroke stochastic irregularity (makes every combustion cycle unique!)
        const irrScale = (0.32 + 0.68 * chugVarNorm) * (0.45 + 0.55 * dChug);
        if (n.jitterChugGain) n.jitterChugGain.gain.setTargetAtTime(chugHz * 0.22 * irrScale, now, 0.055);
        if (n.jitterCutGain)  n.jitterCutGain.gain.setTargetAtTime((140 + cutVarNorm * 260) * irrScale, now, 0.055);
        if (n.jitterAmpGain)  n.jitterAmpGain.gain.setTargetAtTime(0.095 * irrScale, now, 0.055);

        // Single Post-Shaper Resonant Exhaust VCF (per-gear cutoff + uncoupled OU cutVar + capped non-nasal Q!)
        const resoScale = (tn.reso !== undefined ? tn.reso : 36) / 100.0;
        const denseDark = isDenseWorld ? 0.88 : 1.0;
        const cutWanderMul = (1.0 + (wanderCut - 0.5) * 0.42 * (0.30 + 0.70 * cutVarNorm)) * (1.0 - misfire * 0.22);
        const activeCut = gSlot.cutoff * (0.76 + rpm * 0.58 + strain * 0.42 + thUp * 0.48 - thDown * 0.20) * (1.0 - inSpace * 0.22) * denseDark * cutWanderMul;
        const neutralCut = nSlot.cutoff * cutWanderMul;
        const chugCutPull = 1.0 - dChug * 0.28;
        const cut1 = neutralCut * idleOnly + activeCut * chugCutPull * activeMix;
        const safeCut = Math.max(85, Math.min(3400, cut1));
        const vcfQ = 0.68 + activeMix * (resoScale * 0.68 + dChug * 0.22 + thUp * 0.14);
        n.engineLP1.frequency.setTargetAtTime(safeCut, now, 0.040);
        n.engineLP1.Q.setTargetAtTime(vcfQ, now, 0.050);

        n.lfoFilterGain.gain.setTargetAtTime(1650 * dChug, now, 0.040);
        n.lopeFilterGain.gain.setTargetAtTime(720 * dLope, now, 0.052);
        n.driftFiltGain.gain.setTargetAtTime(210 * driftScale, now, 0.072);

        // Constant-Peak Downward Post-Shaper VCA Carve + Organic Micro-Stutter Dip!
        const cutMul = Math.max(0.24, (1.0 - this.shiftCut) * (1.0 - misfire * 0.55));
        const aChug = 0.52 * dChug;
        const aLope = 0.21 * dLope;
        const cBase = Math.max(0.12 + 0.34 * aChug + aLope, 0.92 - 0.44 * dChug - 0.13 * dLope);
        n.chugVca.gain.setTargetAtTime(cBase * cutMul, now, 0.020);
        n.lfoAmpGain.gain.setTargetAtTime(aChug * cutMul, now, 0.034);
        n.lopeAmpGain.gain.setTargetAtTime(aLope * cutMul, now, 0.045);

        // Unified Ignition Pitch-Bark across entire harmonic bank
        n.lfoPitchGain.gain.setTargetAtTime((17.0 + dLope * 8.0) * dChug, now, 0.045);

        // Post-VCF Combustion Exhaust Stack Breath (broad low-Q so it sounds like heavy diesel air, ZERO hollow pipe honk!)
        const effRaspPct = nSlot.rasp * idleOnly + gSlot.rasp * activeMix;
        const raspScale = effRaspPct / 100.0;
        n.gritFilter.frequency.setTargetAtTime(240 + rpm * 300 + strain * 180 + (gSlot.cutoff / 1600) * 320 + this._rwTilt * 75, now, 0.045);
        n.gritFilter.Q.setTargetAtTime(0.76 + resoScale * 0.30, now, 0.055);
        const gritBase = (idleOnly * 0.40 + activeMix) * raspScale * (0.155 + rpm * 0.135 + thUp * 0.13 + misfire * 0.16) * (0.52 + inAtmo * 0.48);
        n.gritVca.gain.setTargetAtTime(Math.max(0.0001, gritBase), now, 0.040);
        n.lfoGritGain.gain.setTargetAtTime(Math.max(0.0001, gritBase * 0.95 * Math.min(1.0, 0.30 + dChug * 1.1)), now, 0.040);

        // Centered Stereo Turn Imaging on Main Engine Bus (±0.14 keeps sub-bass anchored!)
        if (n.panner) {
          const pan = Math.max(-0.14, Math.min(0.14, -yawRate * 0.09 + rollRate * 0.05));
          n.panner.pan.setTargetAtTime(pan, now, 0.08);
        }

        // Tunable 3-Harmonic Turbine / Ion Spool Overtone (strictly silent when turbine=0 so zero whine!)
        const effTurbPct = nSlot.turbine * idleOnly + gSlot.turbine * activeMix;
        const turbineScale = effTurbPct / 100.0;
        const strainFreq = f0 * (3.0 + gear * 0.58) + rpm * 165 + speedIntensity * 260 + (st.takeoffSpool || 0) * 120;
        n.strainOsc.frequency.setTargetAtTime(strainFreq, now, 0.055);
        n.strainLP.frequency.setTargetAtTime(Math.min(3000, strainFreq * 1.9), now, 0.055);
        n.strainLP.Q.setTargetAtTime(1.15 + turbineScale * 0.55, now, 0.065);
        const strainLvl = turbineScale <= 0.005 ? 0.0001 : Math.max(0.0001, activeMix * Math.min(0.085, (0.020 + rpm * 0.038 + strain * 0.028 + speedIntensity * 0.025) * turbineScale * 1.15));
        n.strainGain.gain.setTargetAtTime(strainLvl, now, 0.060);

        // ---- Per-Maneuver Signature Buses ----
        // 1. Speed Up: Deep Diesel Induction Grunt & Pressurized Intake Breath (strictly low-mid grunt, ZERO high whine!)
        const intakeActive = thUp > 0.015;
        const intakeOscHz = Math.min(135, f0 * 1.0 + thUp * 26 + speedIntensity * 14);
        n.intakeOsc.frequency.setTargetAtTime(intakeOscHz, now, 0.045);
        n.intakeFilt.frequency.setTargetAtTime(160 + thUp * 140 + speedIntensity * 60, now, 0.045);
        n.intakeGain.gain.setTargetAtTime(intakeActive ? Math.min(0.032, thUp * 0.028 * (0.50 + inAtmo * 0.50)) : 0.0001, now, 0.045);
        n.intakeAirFilt.frequency.setTargetAtTime(520 + thUp * 420, now, 0.050);
        n.intakeAirGain.gain.setTargetAtTime(intakeActive ? Math.min(0.030, thUp * 0.026 * inAtmo) : 0.0001, now, 0.050);

        // 2. Speed Down / Rev Release: Exotic Exhaust Overrun Burble + Retro-Brake Sigh (tunable via burbleLvl!)
        const burbleScale = (tn.burbleLvl !== undefined ? tn.burbleLvl : 90) / 90.0;
        const decelActive = ((thDown > 0.10 && spd > 6) || this.revRelease > 0.08) && burbleScale > 0.02;
        const decelAmt = Math.max(thDown, this.revRelease);
        n.burbleOsc.frequency.setTargetAtTime(Math.max(34, f0 * 0.94), now, 0.045);
        n.burbleLP.frequency.setTargetAtTime(420 + decelAmt * 420, now, 0.045);
        n.burbleLfo.frequency.setTargetAtTime(15.5 + decelAmt * 5.0, now, 0.050);
        const burbleBase = decelActive ? Math.min(0.18, decelAmt * 0.125 * burbleScale * (0.52 + inAtmo * 0.48)) : 0.0001;
        n.burbleVca.gain.setTargetAtTime(burbleBase, now, 0.036);
        n.burbleLfoGain.gain.setTargetAtTime(decelActive ? burbleBase * 0.68 : 0.0001, now, 0.036);
        n.brakeFilt.frequency.setTargetAtTime(540 - thDown * 220, now, 0.055);
        n.brakeFilt.Q.setTargetAtTime(1.1 + inSpace * 1.5, now, 0.065);
        n.brakeGain.gain.setTargetAtTime(thDown > 0.02 && spd > 2 ? Math.min(0.072, thDown * 0.064 * (0.40 + inAtmo * 0.60)) : 0.0001, now, 0.050);

        // ---- 3, 4, 5. Dedicated RCS & Control-Surface Jets (Vacuum <-> Atmosphere Morph + Signed Hysteresis Valves!) ----
        const qPa = Math.max(0, st.qPa || 0);
        const aeroLoad = inAtmo * smoothstepCPU(30, 350, spd) * Math.min(1.0, 0.25 + qPa / 18000);
        const jetsToneScale = 0.62 + ((tn.jetsTone !== undefined ? tn.jetsTone : 55) / 100.0) * 0.78;
        const jetsWidthScale = (tn.jetsWidth !== undefined ? tn.jetsWidth : 85) / 100.0;
        const jetRelTau = 0.028 + aeroLoad * 0.062; // snappy 28ms cold-gas vac cutoff -> weighty 90ms atmo settling!

        const rollPan = Math.max(-0.82, Math.min(0.82, rollRate * 0.46 * jetsWidthScale));
        const yawPan  = Math.max(-0.58, Math.min(0.58, -yawRate * 0.44 * jetsWidthScale));

        // Signed Hysteresis Valve Triggers (catches slow ramps, instant reversals, AND fires subtle release click after >0.18s burn!)
        const nextSign = (val, prev) => {
          if (Math.abs(val) >= 0.09) return val > 0 ? 1 : -1;
          if (Math.abs(val) <= 0.04) return 0;
          return prev;
        };
        const rSign = nextSign(rollRate / 1.85, this._prevRollSign);
        const ySign = nextSign(yawRate / 1.15, this._prevYawSign);
        const pSign = nextSign(pitchRate / 1.25, this._prevPitchSign);

        if (rSign !== 0 && rSign !== this._prevRollSign) {
          this._rollVar = this._rollJetVariant();
          this.triggerRcsValve(rollPan, 0.88, 'roll', rSign, aeroLoad, this._rollVar);
          this._rollBurnStartT = now;
        } else if (rSign === 0 && this._prevRollSign !== 0 && (now - this._rollBurnStartT) > 0.18) {
          this.triggerRcsRelease(rollPan, 'roll', aeroLoad);
        }
        if (ySign !== 0 && ySign !== this._prevYawSign) {
          this._yawVar = this._rollJetVariant();
          this.triggerRcsValve(yawPan, 0.78, 'yaw', ySign, aeroLoad, this._yawVar);
          this._yawBurnStartT = now;
        } else if (ySign === 0 && this._prevYawSign !== 0 && (now - this._yawBurnStartT) > 0.18) {
          this.triggerRcsRelease(yawPan, 'yaw', aeroLoad);
        }
        if (pSign !== 0 && pSign !== this._prevPitchSign) {
          this.triggerRcsValve(0, 0.74, 'pitch', pSign, aeroLoad);
          this._pitchBurnStartT = now;
        } else if (pSign === 0 && this._prevPitchSign !== 0 && (now - this._pitchBurnStartT) > 0.18) {
          this.triggerRcsRelease(0, 'pitch', aeroLoad);
        }
        this._prevRollSign = rSign;
        this._prevYawSign = ySign;
        this._prevPitchSign = pSign;

        // 3. Roll Rocket Thrusters (A/D): Wide stereo, deep crackling rocket exhaust + subtle per-burn LP/HP nozzle variance!
        const rollActive = rollMag > 0.015;
        const rv = this._rollVar;
        const rollBaseHz = (460 + rollMag * 280) * (1.0 - aeroLoad * 0.22) * jetsToneScale * rv.bpMul;
        n.rollBP.frequency.setTargetAtTime(Math.max(200, Math.min(1350, rollBaseHz)), now, 0.032);
        n.rollBP.Q.setTargetAtTime(0.84 - aeroLoad * 0.16, now, 0.045);
        n.rollToneOsc.frequency.setTargetAtTime((58 + rollMag * 28) * (1.0 - aeroLoad * 0.10), now, 0.036);
        n.rollToneLP.frequency.setTargetAtTime(170 + rollMag * 65, now, 0.036);
        n.rollToneG.gain.setTargetAtTime((0.28 + aeroLoad * 0.10) * rv.bodyMul, now, 0.040);
        n.rollBodyLP.frequency.setTargetAtTime(155 + rollMag * 95 + aeroLoad * 65, now, 0.038);
        n.rollBodyG.gain.setTargetAtTime((0.85 + aeroLoad * 0.32) * rv.bodyMul, now, 0.045);
        n.rollFlutterG.gain.setTargetAtTime(0.18 * (1.0 - aeroLoad * 0.45), now, 0.045);
        n.rollVarHP.frequency.setTargetAtTime(rv.hpHz, now, 0.025);
        n.rollVarLP.frequency.setTargetAtTime(rv.lpHz, now, 0.025);
        n.rollGain.gain.setTargetAtTime(rollActive ? Math.min(0.118, rollMag * 0.112) : 0.0001, now, rollActive ? 0.024 : jetRelTau);
        if (n.rollPanner) n.rollPanner.pan.setTargetAtTime(rollPan, now, 0.032);

        // 4. Yaw Rocket Thrusters (Left/Right): Mid stereo, deeper heavy side-thruster crackle + subtle per-burn LP/HP nozzle variance!
        const yawActive = yawMag > 0.015;
        const yv = this._yawVar;
        const yawBaseHz = (340 + yawMag * 240) * (1.0 - aeroLoad * 0.22) * jetsToneScale * yv.bpMul;
        n.yawVaneBP.frequency.setTargetAtTime(Math.max(175, Math.min(1150, yawBaseHz)), now, 0.036);
        n.yawVaneBP.Q.setTargetAtTime(0.88 - aeroLoad * 0.18, now, 0.045);
        n.yawTorqueOsc.frequency.setTargetAtTime(52 + yawMag * 24 + aeroLoad * 8, now, 0.036);
        n.yawTorqueG.gain.setTargetAtTime((0.34 + aeroLoad * 0.12) * yv.bodyMul, now, 0.045);
        n.yawLP.frequency.setTargetAtTime(140 + yawMag * 75 + aeroLoad * 55, now, 0.040);
        n.yawBodyG.gain.setTargetAtTime((0.88 + aeroLoad * 0.32) * yv.bodyMul, now, 0.045);
        n.yawVarHP.frequency.setTargetAtTime(yv.hpHz, now, 0.025);
        n.yawVarLP.frequency.setTargetAtTime(yv.lpHz, now, 0.025);
        n.yawGain.gain.setTargetAtTime(yawActive ? Math.min(0.112, yawMag * 0.106) : 0.0001, now, yawActive ? 0.026 : jetRelTau);
        if (n.yawPanner) n.yawPanner.pan.setTargetAtTime(yawPan, now, 0.034);

        // 5. Pitch Up / Down Rocket Thrusters (on jetsBus!): Heavy ventral/dorsal rocket roar & crackle (ZERO aerosol hiss!)
        const pUpActive = pitchUp > 0.015;
        const pDownActive = pitchDown > 0.015;
        if (pUpActive && pitchUp >= pitchDown) {
          const pSubHz = 46 + pitchUp * 24;
          n.pitchSubOsc.frequency.setTargetAtTime(pSubHz, now, 0.042);
          n.pitchHarmOsc.frequency.setTargetAtTime(pSubHz * 2.0, now, 0.042);
          n.pitchHarmG.gain.setTargetAtTime(0.40 + aeroLoad * 0.22, now, 0.045);
          n.pitchSubGain.gain.setTargetAtTime(Math.min(0.145, pitchUp * (0.105 + aeroLoad * 0.038)), now, 0.038);
          const pAirHz = ((380 + pitchUp * 260) * (1.0 - aeroLoad * 0.24)) * jetsToneScale;
          n.pitchAirFilt.frequency.setTargetAtTime(Math.max(200, Math.min(1150, pAirHz)), now, 0.038);
          n.pitchAirFilt.Q.setTargetAtTime(0.84 - aeroLoad * 0.16, now, 0.048);
          n.pitchAirGain.gain.setTargetAtTime(Math.min(0.135, pitchUp * 0.125), now, 0.030);
        } else if (pDownActive) {
          const pSubHz = 66 + pitchDown * 28;
          n.pitchSubOsc.frequency.setTargetAtTime(pSubHz, now, 0.045);
          n.pitchHarmOsc.frequency.setTargetAtTime(pSubHz * 1.5, now, 0.045);
          n.pitchHarmG.gain.setTargetAtTime(0.26, now, 0.045);
          n.pitchSubGain.gain.setTargetAtTime(Math.min(0.095, pitchDown * 0.085), now, 0.042);
          const pAirHz = ((520 + pitchDown * 310) * (1.0 - aeroLoad * 0.20)) * jetsToneScale;
          n.pitchAirFilt.frequency.setTargetAtTime(Math.max(240, Math.min(1350, pAirHz)), now, 0.038);
          n.pitchAirFilt.Q.setTargetAtTime(0.86 - aeroLoad * 0.16, now, 0.048);
          n.pitchAirGain.gain.setTargetAtTime(Math.min(0.125, pitchDown * 0.115), now, 0.030);
        } else {
          n.pitchSubGain.gain.setTargetAtTime(0.0001, now, jetRelTau);
          n.pitchAirGain.gain.setTargetAtTime(0.0001, now, jetRelTau);
        }

        // ---- 6B. Independent 3-Layer Stereo Atmospheric Wind Bus (Clean Vacuum Silence + Audible Mars + Transonic Buffet!) ----
        const windVolScale = (tn.windVol !== undefined ? tn.windVol : 75) / 75.0;
        const windToneNorm = (tn.windTone !== undefined ? tn.windTone : 52) / 100.0;
        const windGustNorm = (tn.windGust !== undefined ? tn.windGust : 48) / 100.0;
        const mach = st.mach !== undefined ? st.mach : (effRho > 0.0004 ? spd / 760.0 : 0);

        // Two-stage vacuum gate: 0.0 in true vacuum (Moon/Mercury/Deep Space), clearly audible thin Martian wind, full Earth/Venus!
        const vacGate = effRho > 0.0004 ? smoothstepCPU(0.0004, 0.006, effRho) : 0.0;
        const densWeight = effRho > 0.0004 ? Math.min(1.0, Math.pow(effRho / 0.8, 0.36)) : 0.0;
        const spdWindNorm = Math.min(1.0, Math.log1p(Math.max(0, spd - 8) / 42) / Math.log1p(12000 / 42));
        const transonicPeak = (vacGate > 0.01 && mach > 0.72 && mach < 1.38)
          ? Math.exp(-Math.pow((mach - 1.0) / 0.16, 2))
          : 0.0;
        const cloudFog = Math.max(0, Math.min(1, st.cloudFog || 0));

        let windBusTarget = 0.0001;
        let buffetLvl = 0.0001, buffetHz = 155, buffetQ = 0.85;
        let shearLvl = 0.0001, shearHP = 480, shearLP = 1600;
        let whistleLvl = 0.0001, whistleHz = 1450, whistleQ = 5.0;
        let visWindHz = 1600, visWindQ = 0.9, visWindLvl = 0;

        if (isStar && windVolScale > 0.01) {
          // Solar Corona Plasma Roar (immune to standard air density gate)
          const prox = Math.max(0.28, Math.min(1.0, heat * 0.85 + inAtmo * 1.4 + 0.25));
          windBusTarget = Math.min(1.35, windVolScale);
          buffetHz = 95 + prox * 110;
          buffetQ = 0.65;
          buffetLvl = Math.min(0.28, 0.11 + prox * 0.15);
          shearHP = 380;
          shearLP = 950 + prox * 1400 + windToneNorm * 900;
          shearLvl = Math.min(0.14, 0.04 + prox * 0.09);
          whistleHz = 860 + prox * 850;
          whistleQ = 2.8;
          whistleLvl = Math.min(0.12, 0.03 + prox * 0.08);
          visWindHz = shearLP; visWindQ = 0.9; visWindLvl = buffetLvl + shearLvl;
        } else if (vacGate > 0.001 && windVolScale > 0.01) {
          const denseMul = isDenseWorld ? 1.24 : 1.0;
          const qDrive = Math.min(1.0, Math.log1p(qPa / 1800) * 0.34);
          const motionEnergy = Math.min(1.0, spdWindNorm * 0.72 + qDrive * 0.55 + bankLoad * 0.35 + cloudFog * 0.42);
          // Even stationary in atmosphere, gentle planetary breeze breathes if windGust > 0!
          const ambientBreeze = (0.045 + windGustNorm * 0.065) * densWeight * (isThinAir ? 1.2 : 1.0);
          windBusTarget = Math.min(1.5, vacGate * windVolScale);

          // Layer 1: Low Airframe Buffet (85-320 Hz, boosted on dense worlds, clouds, banks, transonic Mach 0.85-1.18!)
          buffetHz = (isDenseWorld ? 95 : 135) + spdWindNorm * 145 + transonicPeak * 55 + bankLoad * 45;
          buffetQ = 0.72 + transonicPeak * 0.55 + bankLoad * 0.25;
          buffetLvl = Math.min(0.32, (ambientBreeze * 0.65 + motionEnergy * 0.175 * densWeight * denseMul + transonicPeak * 0.14 * densWeight + cloudFog * 0.075));

          // Layer 2: Wide-Stereo Canopy Slipstream Shear (HP 420-780 Hz -> LP 650-6400 Hz!)
          const toneMul = 0.55 + windToneNorm * 1.15;
          shearHP = 420 + windToneNorm * 340;
          shearLP = Math.max(650, Math.min(6400, (720 + Math.pow(spdWindNorm, 1.15) * 4400 + qDrive * 900 + bankLoad * 520) * toneMul * (isDenseWorld ? 0.76 : 1.0)));
          shearLvl = Math.min(0.24, (ambientBreeze * 0.45 + motionEnergy * 0.155 * (0.45 + densWeight * 0.55)));

          // Layer 3: Reentry Plasma Roar ONLY (muted during normal cruise so zero high-frequency wind whine!)
          if (heat > 0.14) {
            whistleHz = 820 + heat * 1050 + windToneNorm * 280;
            whistleQ = 1.35 + heat * 0.40;
            whistleLvl = Math.min(0.14, (heat - 0.14) * 0.16);
          } else {
            whistleHz = 720;
            whistleQ = 0.90;
            whistleLvl = 0.0001;
          }

          visWindHz = shearLP;
          visWindQ = 0.85 + windToneNorm * 0.4;
          visWindLvl = Math.min(1.0, (buffetLvl + shearLvl + whistleLvl) * windVolScale * 2.4);
        }

        n.windBus.gain.setTargetAtTime(Math.max(0.0001, windBusTarget), now, 0.065);
        n.windBuffetBP.frequency.setTargetAtTime(buffetHz, now, 0.070);
        n.windBuffetBP.Q.setTargetAtTime(buffetQ, now, 0.070);
        n.windBuffetGain.gain.setTargetAtTime(Math.max(0.0001, buffetLvl), now, 0.065);
        n.windShearHP.frequency.setTargetAtTime(shearHP, now, 0.070);
        n.windShearLP.frequency.setTargetAtTime(shearLP, now, 0.065);
        n.windShearGain.gain.setTargetAtTime(Math.max(0.0001, shearLvl), now, 0.065);
        n.windWhistleBP.frequency.setTargetAtTime(whistleHz, now, 0.070);
        n.windWhistleBP.Q.setTargetAtTime(whistleQ, now, 0.070);
        n.windWhistleGain.gain.setTargetAtTime(Math.max(0.0001, whistleLvl), now, 0.065);

        // Gust & Transonic Flutter LFO depths driven by windGust slider & flight turbulence
        const gustAmt = windGustNorm * (0.55 + cloudFog * 0.45 + bankLoad * 0.45);
        n.gustBuffetG1.gain.setTargetAtTime(0.06 + gustAmt * 0.22, now, 0.08);
        n.gustBuffetG2.gain.setTargetAtTime(0.03 + gustAmt * 0.14, now, 0.08);
        n.gustShearDetune.gain.setTargetAtTime(80 + gustAmt * 340, now, 0.08);
        n.gustWhistleDetune.gain.setTargetAtTime(60 + gustAmt * 260, now, 0.08);
        n.flutterG.gain.setTargetAtTime(Math.max(0.0001, (transonicPeak * 0.22 + heat * 0.16) * (0.4 + windGustNorm * 0.8)), now, 0.06);

        // Sparse Metallic Reentry Hull Crackle (tunable via crackleLvl!)
        const crackleScale = (tn.crackleLvl !== undefined ? tn.crackleLvl : 100) / 100.0;
        const ambientHeat = isStar
          ? Math.max(heat, 0.42 + inAtmo * 0.35)
          : (baseTempK >= 650 && inAtmo > 0.15 ? Math.max(heat, 0.14 * inAtmo) : heat);
        const heatLvl = (ambientHeat > 0.03 && crackleScale > 0.01) ? Math.min(0.24, Math.pow(ambientHeat, 0.85) * 0.17 * crackleScale) : 0.0001;
        n.crackleFilter.frequency.setTargetAtTime((isStar ? 1400 : 1950) + ambientHeat * 1450, now, 0.09);
        n.crackleGain.gain.setTargetAtTime(heatLvl, now, 0.09);

        // Balanced Master Flight Mix (quiet breathing Neutral chug -> full visceral presence in Gear!)
        const volScale = tn.vol / 75.0;
        const idleGain = Math.max(0.0001, (tn.idleLvl / 100.0) * 0.48);
        const activeGain = 0.68 + inAtmo * 0.07 + strain * 0.10 + speedIntensity * 0.08;
        const busTarget = Math.min(1.22, (idleOnly * idleGain + activeMix * activeGain) * volScale);
        const safeBusTarget = Math.max(0.0001, busTarget);
        n.flightBus.gain.setTargetAtTime(safeBusTarget, now, 0.075);
        if (n.subMonoEnv) n.subMonoEnv.gain.setTargetAtTime(safeBusTarget, now, 0.075);

        // Cache lightweight visualizer telemetry for Sound Studio (zero allocations!)
        const v = this._vis;
        v.f0 = f0;
        v.vcfHz = safeCut;
        v.vcfQ = vcfQ;
        v.windHz = visWindHz;
        v.windQ = visWindQ;
        v.windLvl = visWindLvl;
        v.rollPan = rollPan;
        v.yawPan = yawPan;
        v.rollLvl = rollMag;
        v.yawLvl = yawMag;
        v.pitchLvl = pitchUp - pitchDown;
        v.chugHz = chugHz;
        v.chugDepth = dChug;
        v.aeroLoad = aeroLoad;
      } catch (_) {}
    }

    // Dual-Regime Speed Barrier Boom (major velocity-regime leaps — decoupled from routine gear shifts!)
    playSpeedShockBoom(tier = 1, inAtmo = 1.0, bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const foleyScale = (this.tune.foleyLvl !== undefined ? this.tune.foleyLvl : 95) / 95.0;
        if (foleyScale <= 0.02) return;
        const depth = Math.min(1.0, 0.58 + Math.min(6, tier) * 0.085) * foleyScale;
        const startHz = Math.max(38, 74 - tier * 4);

        if (inAtmo > 0.25) {
          // 1. Deep Atmospheric N-Wave Double-Thunk (0 ms primary + 72 ms trailing pressure wave + chest-felt punch!)
          const osc1 = ctx.createOscillator();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(startHz, now);
          osc1.frequency.exponentialRampToValueAtTime(22, now + 0.34);
          const g1 = ctx.createGain();
          g1.gain.setValueAtTime(0.0008, now);
          g1.gain.linearRampToValueAtTime(0.185 * depth, now + 0.016);
          g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.40);
          osc1.connect(g1).connect(this.nodes.master);
          osc1.start(now); osc1.stop(now + 0.42);
          this._autoDisconnect(osc1, g1);

          const p1 = ctx.createOscillator();
          p1.type = 'triangle';
          p1.frequency.setValueAtTime(112, now);
          p1.frequency.exponentialRampToValueAtTime(36, now + 0.26);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(220, now);
          pFlt.frequency.exponentialRampToValueAtTime(70, now + 0.26);
          const pg1 = ctx.createGain();
          pg1.gain.setValueAtTime(0.0008, now);
          pg1.gain.linearRampToValueAtTime(0.135 * depth, now + 0.010);
          pg1.gain.exponentialRampToValueAtTime(0.0008, now + 0.29);
          p1.connect(pFlt).connect(pg1).connect(this.nodes.master);
          pg1.connect(this.nodes.cabinReverb);
          p1.start(now); p1.stop(now + 0.31);
          this._autoDisconnect(p1, pFlt, pg1);

          const t2 = now + 0.072;
          const osc2 = ctx.createOscillator();
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(Math.max(32, startHz * 0.82), t2);
          osc2.frequency.exponentialRampToValueAtTime(21, t2 + 0.32);
          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.0008, t2);
          g2.gain.linearRampToValueAtTime(0.13 * depth, t2 + 0.020);
          g2.gain.exponentialRampToValueAtTime(0.0008, t2 + 0.36);
          osc2.connect(g2).connect(this.nodes.master);
          osc2.start(t2); osc2.stop(t2 + 0.38);
          this._autoDisconnect(osc2, g2);

          if (this.noiseBuf) {
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(bodyKind === 'gas' || bodyKind === 'ice' ? 165 : 210, now);
            flt.frequency.exponentialRampToValueAtTime(48, now + 0.42);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime(0.14 * depth * inAtmo, now + 0.024);
            ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);
            src.connect(flt).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            src.start(now, Math.random() * 1.8); src.stop(now + 0.48);
            this._autoDisconnect(src, flt, ng);
          }

          if (this.hissBuf) {
            const hSrc = ctx.createBufferSource();
            hSrc.buffer = this.hissBuf;
            const hFlt = ctx.createBiquadFilter();
            hFlt.type = 'bandpass';
            hFlt.frequency.setValueAtTime(840, now);
            hFlt.frequency.exponentialRampToValueAtTime(220, now + 0.56);
            hFlt.Q.value = 0.92;
            const hg = ctx.createGain();
            hg.gain.setValueAtTime(0.0005, now);
            hg.gain.linearRampToValueAtTime(0.095 * depth * inAtmo, now + 0.036);
            hg.gain.exponentialRampToValueAtTime(0.0004, now + 0.60);
            hSrc.connect(hFlt).connect(hg).connect(this.nodes.master);
            hg.connect(this.nodes.cabinReverb);
            hSrc.start(now, Math.random() * 2.0); hSrc.stop(now + 0.62);
            this._autoDisconnect(hSrc, hFlt, hg);
          }
        } else {
          // 2. Vacuum / Deep-Space Hull-Conducted Magnetic / Warp Field Thunk
          const oscA = ctx.createOscillator();
          oscA.type = 'triangle';
          oscA.frequency.setValueAtTime(46, now);
          oscA.frequency.exponentialRampToValueAtTime(64, now + 0.07);
          oscA.frequency.exponentialRampToValueAtTime(26, now + 0.44);
          const gA = ctx.createGain();
          gA.gain.setValueAtTime(0.0008, now);
          gA.gain.linearRampToValueAtTime(0.16 * depth, now + 0.026);
          gA.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);
          oscA.connect(gA).connect(this.nodes.master);
          oscA.start(now); oscA.stop(now + 0.50);
          this._autoDisconnect(oscA, gA);

          const oscB = ctx.createOscillator();
          oscB.type = 'sine';
          oscB.frequency.setValueAtTime(66, now);
          oscB.frequency.exponentialRampToValueAtTime(92, now + 0.08);
          oscB.frequency.exponentialRampToValueAtTime(34, now + 0.44);
          const gB = ctx.createGain();
          gB.gain.setValueAtTime(0.0008, now);
          gB.gain.linearRampToValueAtTime(0.10 * depth, now + 0.032);
          gB.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);
          oscB.connect(gB).connect(this.nodes.master);
          gB.connect(this.nodes.cabinReverb);
          oscB.start(now); oscB.stop(now + 0.48);
          this._autoDisconnect(oscB, gB);

          if (this.noiseBuf) {
            const sSrc = ctx.createBufferSource();
            sSrc.buffer = this.noiseBuf;
            const sFlt = ctx.createBiquadFilter();
            sFlt.type = 'bandpass';
            sFlt.frequency.setValueAtTime(290, now);
            sFlt.frequency.exponentialRampToValueAtTime(115, now + 0.46);
            sFlt.Q.value = 3.2;
            const sg = ctx.createGain();
            sg.gain.setValueAtTime(0.0005, now);
            sg.gain.linearRampToValueAtTime(0.075 * depth, now + 0.036);
            sg.gain.exponentialRampToValueAtTime(0.0005, now + 0.48);
            sSrc.connect(sFlt).connect(sg).connect(this.nodes.cabinReverb);
            sSrc.start(now, Math.random() * 1.8); sSrc.stop(now + 0.50);
            this._autoDisconnect(sSrc, sFlt, sg);
          }
        }
      } catch (_) {}
    }

    // Colossal House-Sized Cast-Iron Planetary Gearshift (massive chest-punch THUD + low steel-tooth KA-CHUNK + deep hydraulic vent, ZERO clink!)
    triggerGearShift(dir, inAtmo) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const foleyScale = (this.tune.foleyLvl !== undefined ? this.tune.foleyLvl : 95) / 95.0;
        if (foleyScale <= 0.02) return;
        const bodyScale = (0.65 + inAtmo * 0.35) * foleyScale;

        // 1. Primary Colossal Bulkhead Sub-Thud (pure low-frequency mass, ZERO tonal ding/doink!)
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(dir > 0 ? 58 : 48, now);
        sub.frequency.exponentialRampToValueAtTime(dir > 0 ? 20 : 17, now + 0.28);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.34 * bodyScale, now + 0.010);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
        sub.connect(sg).connect(this.nodes.master);
        sub.start(now); sub.stop(now + 0.36);
        this._autoDisconnect(sub, sg);

        // 2. Delayed Second-Stage Colossal Cast-Steel Gear-Tooth Lock (+52ms: non-tonal iron impact + deep pawl settle!)
        const tLock = now + 0.052;
        const lockSub = ctx.createOscillator();
        lockSub.type = 'sine';
        lockSub.frequency.setValueAtTime(dir > 0 ? 48 : 40, tLock);
        lockSub.frequency.exponentialRampToValueAtTime(18, tLock + 0.22);
        const lsg = ctx.createGain();
        lsg.gain.setValueAtTime(0.0008, tLock);
        lsg.gain.linearRampToValueAtTime(0.30 * bodyScale, tLock + 0.008);
        lsg.gain.exponentialRampToValueAtTime(0.0008, tLock + 0.28);
        lockSub.connect(lsg).connect(this.nodes.master);
        lockSub.start(tLock); lockSub.stop(tLock + 0.30);
        this._autoDisconnect(lockSub, lsg);

        const mechBuf = this.fractureBuf || this.noiseBuf;
        if (mechBuf) {
          const mSrc = ctx.createBufferSource();
          mSrc.buffer = mechBuf; mSrc.loop = true;
          const mBP = ctx.createBiquadFilter();
          mBP.type = 'bandpass';
          mBP.frequency.setValueAtTime(dir > 0 ? 155 : 125, tLock);
          mBP.frequency.exponentialRampToValueAtTime(62, tLock + 0.16);
          mBP.Q.setValueAtTime(0.95, tLock);
          const mLP = ctx.createBiquadFilter();
          mLP.type = 'lowpass';
          mLP.frequency.setValueAtTime(240, tLock);
          const mg = ctx.createGain();
          mg.gain.setValueAtTime(0.0008, tLock);
          mg.gain.linearRampToValueAtTime(0.46 * bodyScale, tLock + 0.006);
          mg.gain.exponentialRampToValueAtTime(0.0008, tLock + 0.22);
          mSrc.connect(mBP).connect(mLP).connect(mg).connect(this.nodes.master);
          mg.connect(this.nodes.cabinReverb);
          mSrc.start(tLock, Math.random() * 1.2, 0.25);
          this._autoDisconnect(mSrc, mBP, mLP, mg);
        }

        // 3. Cavernous Steel-Casing Impact Burst & Heavy Hydraulic Sigh (strictly low-passed <= 290 Hz)
        if (this.noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(dir > 0 ? 290 : 225, now);
          flt.frequency.exponentialRampToValueAtTime(82, now + 0.38);
          flt.Q.value = 0.95;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0008, now);
          g.gain.linearRampToValueAtTime(0.18 * bodyScale, now + 0.018);
          g.gain.linearRampToValueAtTime(0.14 * bodyScale, now + 0.075);
          g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
          src.connect(flt).connect(g).connect(this.nodes.master);
          g.connect(this.nodes.cabinReverb);
          src.start(now, Math.random() * 2.0); src.stop(now + 0.44);
          this._autoDisconnect(src, flt, g);
        }
      } catch (_) {}
    }

    // Deep damped mechanical detent thump on discrete +/-/W/S throttle steps (subtly pitched per sub-step 1..5!)
    playThrottleStep(dir, inAtmo = 0.8, step = 1) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const foleyScale = (this.tune.foleyLvl !== undefined ? this.tune.foleyLvl : 95) / 95.0;
        if (foleyScale <= 0.02) return;
        if (this._lastStepAudioT && now - this._lastStepAudioT < 0.085) return;
        if (now - this.lastShiftT < 0.14) return; // never double-stack a sub thump onto a gear shift!
        this._lastStepAudioT = now;
        const stepPitch = Math.pow(1.06, Math.max(0, Math.min(4, (step || 1) - 1)));

        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime((dir > 0 ? 54 : 44) * stepPitch, now);
        sub.frequency.exponentialRampToValueAtTime((dir > 0 ? 22 : 19) * stepPitch, now + 0.15);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.115 * foleyScale, now + 0.014);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
        sub.connect(sg).connect(this.nodes.master);
        sub.start(now); sub.stop(now + 0.20);
        this._autoDisconnect(sub, sg);

        if (this.noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime((dir > 0 ? 220 : 175) * stepPitch, now);
          flt.frequency.exponentialRampToValueAtTime(85 * stepPitch, now + 0.17);
          flt.Q.value = 0.95;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0008, now);
          ng.gain.linearRampToValueAtTime(0.055 * foleyScale * (0.45 + inAtmo * 0.55), now + 0.018);
          ng.gain.exponentialRampToValueAtTime(0.0006, now + 0.19);
          src.connect(flt).connect(ng).connect(this.nodes.master);
          src.start(now, Math.random() * 1.8); src.stop(now + 0.21);
          this._autoDisconnect(src, flt, ng);
        }
      } catch (_) {}
    }

    // Subtle dry mechanical limiter detent when pushing throttle against dense-air / gravity-well speed cap
    playThrottleCap(isAero = true) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const foleyScale = (this.tune.foleyLvl !== undefined ? this.tune.foleyLvl : 95) / 95.0;
        if (foleyScale <= 0.02) return;
        if (this._lastCapAudioT && now - this._lastCapAudioT < 0.24) return;
        this._lastCapAudioT = now;
        const dest = this.nodes.uiBus || this.nodes.master;

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isAero ? 148 : 186, now);
        osc.frequency.exponentialRampToValueAtTime(isAero ? 54 : 72, now + 0.055);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(0.055 * foleyScale, now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0006, now + 0.065);
        osc.connect(g).connect(dest);
        osc.start(now); osc.stop(now + 0.07);
        this._autoDisconnect(osc, g);

        if (this.uiClickBuf) {
          const c = ctx.createBufferSource();
          c.buffer = this.uiClickBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass'; bp.frequency.value = isAero ? 1350 : 1950; bp.Q.value = 2.4;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.042 * foleyScale, now);
          cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.028);
          c.connect(bp).connect(cg).connect(dest);
          c.start(now); c.stop(now + 0.032);
          this._autoDisconnect(c, bp, cg);
        }
      } catch (_) {}
    }

    // Organic sand/grit/ash pelting against cockpit canopy & titanium hull inside dust coronas & shockwaves
    playDustPatter(intensity = 0.5) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const dest = this.nodes.master;
        const inten = Math.max(0.12, Math.min(1.0, intensity));
        const buf = this.fractureBuf || this.hissBuf || this.noiseBuf;
        if (!buf) return;
        let outNode = dest;
        let panner = null;
        if (typeof ctx.createStereoPanner === 'function') {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime((Math.random() - 0.5) * 1.1, now);
          panner.connect(dest);
          outNode = panner;
        }
        // Crisp glass/metal grit tick (2.2-5.4 kHz bandpass, 12-26ms)
        const src = ctx.createBufferSource();
        src.buffer = buf; src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2200 + Math.random() * 3200, now);
        bp.Q.setValueAtTime(1.6 + Math.random() * 1.4, now);
        const dur = 0.012 + Math.random() * 0.018;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, now);
        g.gain.linearRampToValueAtTime((0.055 + Math.random() * 0.065) * inten, now + 0.0018);
        g.gain.exponentialRampToValueAtTime(0.0004, now + dur);
        src.connect(bp).connect(g).connect(outNode);
        src.start(now, Math.random() * 1.5, dur + 0.01);
        this._autoDisconnect(src, bp, g);

        // Occasional heavier pebble/gravel/metallic clink against titanium outer hull (~45% chance)
        if (Math.random() < 0.40 + inten * 0.32) {
          const s2 = ctx.createBufferSource();
          s2.buffer = buf; s2.loop = true;
          const bp2 = ctx.createBiquadFilter();
          bp2.type = 'bandpass';
          bp2.frequency.setValueAtTime(480 + Math.random() * 640, now);
          bp2.Q.setValueAtTime(1.8 + Math.random() * 1.4, now);
          const d2 = 0.022 + Math.random() * 0.026;
          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.0005, now);
          g2.gain.linearRampToValueAtTime((0.058 + Math.random() * 0.055) * inten, now + 0.0020);
          g2.gain.exponentialRampToValueAtTime(0.0004, now + d2);
          s2.connect(bp2).connect(g2).connect(outNode);
          s2.start(now, Math.random() * 1.5, d2 + 0.01);
          this._autoDisconnect(s2, bp2, g2);
          // Crisp resonant titanium-hull micro-ping on heavier debris impacts
          if (inten > 0.30 && Math.random() < 0.42) {
            const oPing = ctx.createOscillator();
            oPing.type = 'triangle';
            const fP = 920 + Math.random() * 1150;
            oPing.frequency.setValueAtTime(fP, now);
            oPing.frequency.exponentialRampToValueAtTime(fP * 0.78, now + 0.048);
            const gPing = ctx.createGain();
            gPing.gain.setValueAtTime(0.0004, now);
            gPing.gain.linearRampToValueAtTime((0.024 + Math.random() * 0.026) * inten, now + 0.0015);
            gPing.gain.exponentialRampToValueAtTime(0.0004, now + 0.055);
            oPing.connect(gPing).connect(outNode);
            oPing.start(now); oPing.stop(now + 0.06);
            this._autoDisconnect(oPing, gPing);
          }
        }
        if (panner) setTimeout(() => { try { panner.disconnect(); } catch (_) {} }, 120);
      } catch (_) {}
    }

    // Heavy 4-Layer Cinema Star Wars Twin Laser Cannon (impactBus + waveshaper + hissBuf/fractureBuf + cabinReverb, zero bird chirp!)
    playDrillLaser(side = 0) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const impactDest = this.nodes.impactBus || this.nodes.master;
        const reverbDest = this.nodes.cabinReverb || null;
        const pv = 0.94 + Math.random() * 0.12;

        // Stereo wing-cannon panner
        let outNode = impactDest;
        let panner = null;
        if (typeof ctx.createStereoPanner === 'function' && side !== 0) {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(Math.max(-0.35, Math.min(0.35, side * 0.26)), now);
          panner.connect(impactDest);
          outNode = panner;
        }

        // Shared asymmetric plasma waveshaper curve (cached once!)
        if (!this._blasterShaperCurve) {
          const curve = new Float32Array(257);
          const norm = Math.tanh(3.8) || 1.0;
          for (let i = 0; i < 257; i++) {
            const x = (i - 128) / 128;
            curve[i] = Math.tanh(x * 3.8 + 0.18 * x * x) / norm;
          }
          this._blasterShaperCurve = curve;
        }

        // 1. Heavy Sub-Rail Cannon Recoil Thump (deep chest punch!)
        const oSub = ctx.createOscillator();
        oSub.type = 'sine';
        oSub.frequency.setValueAtTime(92 * pv, now);
        oSub.frequency.exponentialRampToValueAtTime(26 * pv, now + 0.10);
        const gSub = ctx.createGain();
        gSub.gain.setValueAtTime(0.001, now);
        gSub.gain.linearRampToValueAtTime(0.32, now + 0.0025);
        gSub.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
        oSub.connect(gSub).connect(outNode);
        oSub.start(now); oSub.stop(now + 0.15);
        this._autoDisconnect(oSub, gSub);

        // 2. Deep Cinema Sound-Design Plasma Discharge (low-register detuned pair + tanh saturation + dark sweeping LPF, ZERO arcade pew!)
        const o1 = ctx.createOscillator();
        o1.type = 'sawtooth';
        o1.frequency.setValueAtTime(230 * pv, now);
        o1.frequency.exponentialRampToValueAtTime(95 * pv, now + 0.024);
        o1.frequency.exponentialRampToValueAtTime(52 * pv, now + 0.135);

        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(155 * pv, now);
        o2.frequency.exponentialRampToValueAtTime(38 * pv, now + 0.125);

        const shaper = ctx.createWaveShaper();
        shaper.curve = this._blasterShaperCurve;
        shaper.oversample = 'none';

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.setValueAtTime(1.35, now);
        lp.frequency.setValueAtTime(880 * pv, now);
        lp.frequency.exponentialRampToValueAtTime(135 * pv, now + 0.13);

        const gCore = ctx.createGain();
        gCore.gain.setValueAtTime(0.001, now);
        gCore.gain.linearRampToValueAtTime(0.22, now + 0.002);
        gCore.gain.exponentialRampToValueAtTime(0.055, now + 0.042);
        gCore.gain.exponentialRampToValueAtTime(0.0005, now + 0.155);

        o1.connect(shaper); o2.connect(shaper);
        shaper.connect(lp).connect(gCore).connect(outNode);
        let gRev = null;
        if (reverbDest) {
          gRev = ctx.createGain();
          gRev.gain.setValueAtTime(0.18, now);
          gCore.connect(gRev).connect(reverbDest);
        }
        o1.start(now); o2.start(now);
        o1.stop(now + 0.165); o2.stop(now + 0.165);
        this._autoDisconnect(o1, o2, shaper, lp, gCore, gRev);

        // 3. Dry Supersonic Plasma Tear (hissBuf) + Mechanical Breech Snap (fractureBuf)
        const plasmaBuf = this.hissBuf || this.noiseBuf;
        if (plasmaBuf) {
          const src = ctx.createBufferSource();
          src.buffer = plasmaBuf; src.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1250 * pv, now);
          bp.frequency.exponentialRampToValueAtTime(290 * pv, now + 0.055);
          bp.Q.setValueAtTime(0.90, now);
          const gn = ctx.createGain();
          gn.gain.setValueAtTime(0.001, now);
          gn.gain.linearRampToValueAtTime(0.24, now + 0.0015);
          gn.gain.exponentialRampToValueAtTime(0.0005, now + 0.058);
          src.connect(bp).connect(gn).connect(outNode);
          src.start(now, Math.random() * 1.5, 0.07);
          this._autoDisconnect(src, bp, gn);
        }
        if (this.fractureBuf) {
          const fSrc = ctx.createBufferSource();
          fSrc.buffer = this.fractureBuf; fSrc.loop = true;
          const bpF = ctx.createBiquadFilter();
          bpF.type = 'bandpass'; bpF.frequency.setValueAtTime(760 * pv, now); bpF.Q.setValueAtTime(0.8, now);
          const gf = ctx.createGain();
          gf.gain.setValueAtTime(0.001, now);
          gf.gain.linearRampToValueAtTime(0.16, now + 0.0015);
          gf.gain.exponentialRampToValueAtTime(0.0005, now + 0.020);
          fSrc.connect(bpF).connect(gf).connect(outNode);
          fSrc.start(now, Math.random() * 1.2, 0.026);
          this._autoDisconnect(fSrc, bpF, gf);
        }

        // 4. Star Wars Guy-Wire / Dispersive Metallic Blaster Sauce (fast high-Q resonant spring sweep into tanh saturation!)
        const oZ1 = ctx.createOscillator();
        oZ1.type = 'sawtooth';
        oZ1.frequency.setValueAtTime(1520 * pv, now);
        oZ1.frequency.exponentialRampToValueAtTime(360 * pv, now + 0.018);
        oZ1.frequency.exponentialRampToValueAtTime(155 * pv, now + 0.068);

        const oZ2 = ctx.createOscillator();
        oZ2.type = 'triangle';
        oZ2.frequency.setValueAtTime(2290 * pv, now);
        oZ2.frequency.exponentialRampToValueAtTime(235 * pv, now + 0.056);

        const bpZ = ctx.createBiquadFilter();
        bpZ.type = 'bandpass';
        bpZ.Q.setValueAtTime(5.2, now);
        bpZ.frequency.setValueAtTime(2600 * pv, now);
        bpZ.frequency.exponentialRampToValueAtTime(310 * pv, now + 0.064);

        const shaperZ = ctx.createWaveShaper();
        shaperZ.curve = this._blasterShaperCurve;
        shaperZ.oversample = 'none';

        const gZ = ctx.createGain();
        gZ.gain.setValueAtTime(0.001, now);
        gZ.gain.linearRampToValueAtTime(0.155, now + 0.0015);
        gZ.gain.exponentialRampToValueAtTime(0.042, now + 0.022);
        gZ.gain.exponentialRampToValueAtTime(0.0005, now + 0.072);

        oZ1.connect(bpZ); oZ2.connect(bpZ);
        bpZ.connect(shaperZ).connect(gZ).connect(outNode);
        let gZr = null;
        if (reverbDest) {
          gZr = ctx.createGain();
          gZr.gain.setValueAtTime(0.14, now);
          gZ.connect(gZr).connect(reverbDest);
        }
        oZ1.start(now); oZ2.start(now);
        oZ1.stop(now + 0.078); oZ2.stop(now + 0.078);
        this._autoDisconnect(oZ1, oZ2, bpZ, shaperZ, gZ, gZr);

        if (panner) setTimeout(() => { try { panner.disconnect(); } catch (_) {} }, 250);
      } catch (_) {}
    }

    // Grounded, cinematic 3D rock/debris shatter blast (unified for asteroids & satellites — zero silly arcade tones!)
    playDrillBlast(tier = 2, _isSat = false) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const dest = this.nodes.impactBus || this.nodes.master;
        const reverbDest = this.nodes.cabinReverb || null;
        const tScale = Math.max(1, Math.min(3, tier || 2));
        const dur = 0.22 + tScale * 0.095;
        const pv = 0.90 + Math.random() * 0.20;

        // 1. Deep non-tonal sub-concussion thud
        const oSub = ctx.createOscillator();
        oSub.type = 'sine';
        oSub.frequency.setValueAtTime((78 - tScale * 8) * pv, now);
        oSub.frequency.exponentialRampToValueAtTime(22, now + dur * 0.85);
        const gSub = ctx.createGain();
        gSub.gain.setValueAtTime(0.001, now);
        gSub.gain.linearRampToValueAtTime(0.16 + tScale * 0.045, now + 0.004);
        gSub.gain.exponentialRampToValueAtTime(0.0005, now + dur * 0.90);
        oSub.connect(gSub).connect(dest);
        oSub.start(now); oSub.stop(now + dur);
        this._autoDisconnect(oSub, gSub);

        // 2. Heavy low-passed debris blast roar
        const roarBuf = this.noiseBuf || this.hissBuf;
        if (roarBuf) {
          const src = ctx.createBufferSource();
          src.buffer = roarBuf; src.loop = true;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.Q.setValueAtTime(0.75, now);
          lp.frequency.setValueAtTime((1350 - tScale * 180) * pv, now);
          lp.frequency.exponentialRampToValueAtTime(150, now + dur);
          const gn = ctx.createGain();
          gn.gain.setValueAtTime(0.001, now);
          gn.gain.linearRampToValueAtTime(0.16 + tScale * 0.035, now + 0.004);
          gn.gain.exponentialRampToValueAtTime(0.0005, now + dur);
          src.connect(lp).connect(gn).connect(dest);
          let gr = null;
          if (reverbDest) {
            gr = ctx.createGain();
            gr.gain.setValueAtTime(0.18, now);
            gn.connect(gr).connect(reverbDest);
          }
          src.start(now, Math.random() * 1.5, dur + 0.04);
          this._autoDisconnect(src, lp, gn, gr);
        }

        // 3. Dry rocky fracture crackle
        if (this.fractureBuf) {
          const fs = ctx.createBufferSource();
          fs.buffer = this.fractureBuf; fs.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime((980 + Math.random() * 260) * pv, now);
          bp.Q.setValueAtTime(0.95, now);
          const gf = ctx.createGain();
          gf.gain.setValueAtTime(0.001, now);
          gf.gain.linearRampToValueAtTime(0.20, now + 0.003);
          gf.gain.exponentialRampToValueAtTime(0.0005, now + dur * 0.60);
          fs.connect(bp).connect(gf).connect(dest);
          fs.start(now, Math.random() * 1.2, dur * 0.65);
          this._autoDisconnect(fs, bp, gf);
        }
      } catch (_) {}
    }

    // Submarine-grade metallic bulkhead groan & structural creak under intense planetary crush pressure
    playHullStrain(stress = 0.6) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const s = Math.max(0.15, Math.min(1.0, stress));
        const dest = this.nodes.flightBus || this.nodes.master;
        const dur = 0.85 + Math.random() * 1.15;
        const baseF = 54 + Math.random() * 34;
        const bendDir = Math.random() < 0.65 ? -1 : 1;

        // 1. Two detuned resonant bulkhead groan oscillators swept through a tight metallic bandpass
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(7.5 + Math.random() * 5.0, now);
        const bpStart = 185 + Math.random() * 160;
        const bpEnd = Math.max(110, bpStart + bendDir * (75 + Math.random() * 110));
        bp.frequency.setValueAtTime(bpStart, now);
        bp.frequency.exponentialRampToValueAtTime(bpEnd, now + dur);

        const gMain = ctx.createGain();
        const peak = (0.048 + s * 0.068) * (0.85 + Math.random() * 0.30);
        gMain.gain.setValueAtTime(0.0005, now);
        gMain.gain.linearRampToValueAtTime(peak, now + dur * 0.24);
        gMain.gain.exponentialRampToValueAtTime(peak * 0.55, now + dur * 0.72);
        gMain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

        const o1 = ctx.createOscillator();
        o1.type = 'sawtooth';
        o1.frequency.setValueAtTime(baseF, now);
        o1.frequency.exponentialRampToValueAtTime(Math.max(32, baseF * (1 + bendDir * 0.20)), now + dur);

        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(baseF * 1.618, now);
        o2.frequency.exponentialRampToValueAtTime(Math.max(48, baseF * 1.618 * (1 + bendDir * 0.16)), now + dur);

        o1.connect(bp); o2.connect(bp);
        bp.connect(gMain).connect(dest);
        o1.start(now); o2.start(now);
        o1.stop(now + dur + 0.04); o2.stop(now + dur + 0.04);
        this._autoDisconnect(o1, o2, bp, gMain);

        // 2. Subtle structural hull rivet/plate metallic ping harmonic
        if (Math.random() < 0.75) {
          const tPing = now + dur * (0.15 + Math.random() * 0.45);
          const oP = ctx.createOscillator();
          oP.type = 'sine';
          const fP = 420 + Math.random() * 480;
          oP.frequency.setValueAtTime(fP, tPing);
          oP.frequency.exponentialRampToValueAtTime(fP * 0.88, tPing + 0.26);
          const gP = ctx.createGain();
          gP.gain.setValueAtTime(0.0004, tPing);
          gP.gain.linearRampToValueAtTime(0.016 + s * 0.024, tPing + 0.008);
          gP.gain.exponentialRampToValueAtTime(0.0004, tPing + 0.28);
          oP.connect(gP).connect(dest);
          oP.start(tPing); oP.stop(tPing + 0.30);
          this._autoDisconnect(oP, gP);
        }
      } catch (_) {}
    }

    // Crisp laminated-canopy hairline glass crack snap + micro-fracture ticks under crush pressure
    playGlassCrack(stress = 0.6) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const s = Math.max(0.2, Math.min(1.0, stress));
        const dest = this.nodes.impactBus || this.nodes.flightBus || this.nodes.master;
        const buf = this.fractureBuf || this.noiseBuf || this.hissBuf;

        // 1. Sharp crystalline crack snap + 2 staggered micro-fracture ticks
        const nTicks = 2 + (Math.random() < 0.55 ? 1 : 0);
        for (let i = 0; i < nTicks; i++) {
          const t0 = now + (i === 0 ? 0 : (0.016 + i * 0.022 + Math.random() * 0.028));
          const tickGain = (i === 0 ? 1.0 : (0.48 - i * 0.12)) * (0.075 + s * 0.075);
          if (buf) {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(2900 + Math.random() * 3400, t0);
            bp.Q.setValueAtTime(2.6 + Math.random() * 2.2, t0);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0006, t0);
            g.gain.linearRampToValueAtTime(tickGain, t0 + 0.0018);
            g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.028 + Math.random() * 0.018);
            src.connect(bp).connect(g).connect(dest);
            src.start(t0, Math.random() * 1.5, 0.06);
            this._autoDisconnect(src, bp, g);
          }
        }

        // 2. Delicate high-frequency glass stress ring
        const oR = ctx.createOscillator();
        oR.type = 'sine';
        const fR = 3400 + Math.random() * 2100;
        oR.frequency.setValueAtTime(fR, now);
        oR.frequency.exponentialRampToValueAtTime(fR * 0.94, now + 0.11);
        const gR = ctx.createGain();
        gR.gain.setValueAtTime(0.0004, now);
        gR.gain.linearRampToValueAtTime(0.020 + s * 0.024, now + 0.002);
        gR.gain.exponentialRampToValueAtTime(0.0004, now + 0.12);
        oR.connect(gR).connect(dest);
        oR.start(now); oR.stop(now + 0.13);
        this._autoDisconnect(oR, gR);
      } catch (_) {}
    }

    // Crisp, quiet upward avionics unlock tick when climbing unlocks the next gear (G2 -> G3 -> G4 -> G5)
    playGearUnlock() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (this._lastUnlockAudioT && now - this._lastUnlockAudioT < 0.45) return;
        this._lastUnlockAudioT = now;
        const dest = this.nodes.uiBus || this.nodes.master;
        const freqs = [740, 1110];
        for (let i = 0; i < 2; i++) {
          const t0 = now + i * 0.042;
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(freqs[i], t0);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0006, t0);
          g.gain.linearRampToValueAtTime(0.028, t0 + 0.007);
          g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.075);
          o.connect(g).connect(dest);
          o.start(t0); o.stop(t0 + 0.085);
          this._autoDisconnect(o, g);
        }
      } catch (_) {}
    }

    // Precision chronograph click + fixed-pitch cockpit telemetry tick for Strike Countdown (3, 2, 1, 0=INBOUND!)
    playCountdownTick(step) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const dest = this.nodes.uiBus || this.nodes.master;
        // Tactile mechanical escapement click
        if (this.uiClickBuf) {
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = this.uiClickBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = step === 0 ? 2200 : 3400;
          bp.Q.value = 1.6;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(step === 0 ? 0.075 : 0.048, now);
          cSrc.connect(bp).connect(cg).connect(dest);
          cSrc.start(now); cSrc.stop(now + 0.015);
          this._autoDisconnect(cSrc, bp, cg);
        }
        // Fixed-pitch telemetry pulse (ZERO pitch-droop bubble chirp!)
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const freq = step > 0 ? (step === 1 ? 1320 : 1040) : 660;
        osc.frequency.setValueAtTime(freq, now);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = step === 0 ? 1800 : 2800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0004, now);
        g.gain.linearRampToValueAtTime(step === 0 ? 0.042 : 0.022, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0004, now + (step === 0 ? 0.095 : 0.036));
        osc.connect(lp).connect(g).connect(dest);
        osc.start(now); osc.stop(now + (step === 0 ? 0.105 : 0.042));
        this._autoDisconnect(osc, lp, g);
        if (step === 0) {
          // Crisp relay fifth + mechanical launch latch thock
          const o2 = ctx.createOscillator();
          o2.type = 'sine';
          o2.frequency.setValueAtTime(990, now + 0.006);
          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.0004, now + 0.006);
          g2.gain.linearRampToValueAtTime(0.024, now + 0.010);
          g2.gain.exponentialRampToValueAtTime(0.0004, now + 0.085);
          o2.connect(g2).connect(dest);
          o2.start(now + 0.006); o2.stop(now + 0.095);
          this._autoDisconnect(o2, g2);

          const th = ctx.createOscillator();
          th.type = 'sine';
          th.frequency.setValueAtTime(165, now);
          const tg = ctx.createGain();
          tg.gain.setValueAtTime(0.0004, now);
          tg.gain.linearRampToValueAtTime(0.055, now + 0.003);
          tg.gain.exponentialRampToValueAtTime(0.0004, now + 0.032);
          th.connect(tg).connect(dest);
          th.start(now); th.stop(now + 0.038);
          this._autoDisconnect(th, tg);
        }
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
        osc.connect(g).connect(this.nodes.master);
        osc.start(now); osc.stop(now + 0.18);
        this._autoDisconnect(osc, g);
      } catch (_) {}
    }

    // Warm VTOL ignition starter thump + 350ms turbine spool!
    playTakeoffIgnition() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const foleyScale = (this.tune.foleyLvl !== undefined ? this.tune.foleyLvl : 95) / 95.0;
        if (foleyScale <= 0.02) return;
        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(96, now);
        thump.frequency.exponentialRampToValueAtTime(42, now + 0.22);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.0008, now);
        tg.gain.linearRampToValueAtTime(0.115 * foleyScale, now + 0.016);
        tg.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        thump.connect(tg).connect(this.nodes.master);
        thump.start(now); thump.stop(now + 0.26);
        this._autoDisconnect(thump, tg);

        const spool = ctx.createOscillator();
        spool.type = 'triangle';
        spool.frequency.setValueAtTime(86, now);
        spool.frequency.exponentialRampToValueAtTime(215, now + 0.35);
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(185, now);
        flt.frequency.exponentialRampToValueAtTime(440, now + 0.35);
        flt.Q.value = 1.4;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.072 * foleyScale, now + 0.08);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
        spool.connect(flt).connect(sg).connect(this.nodes.master);
        sg.connect(this.nodes.cabinReverb);
        spool.start(now); spool.stop(now + 0.40);
        this._autoDisconnect(spool, flt, sg);
      } catch (_) {}
    }

    // Subtle per-burn RCS nozzle timbre variance: ~40% neutral, ~30% warm low-passed, ~30% crisp high-passed
    _rollJetVariant() {
      const r = Math.random();
      if (r < 0.30) {
        return {
          lpHz: 680 + Math.random() * 440,
          hpHz: 28,
          bpMul: 0.78 + Math.random() * 0.10,
          bodyMul: 1.04 + Math.random() * 0.10
        };
      }
      if (r < 0.60) {
        return {
          lpHz: 4400,
          hpHz: 145 + Math.random() * 115,
          bpMul: 1.12 + Math.random() * 0.16,
          bodyMul: 0.76 + Math.random() * 0.12
        };
      }
      return {
        lpHz: 4400,
        hpHz: 28,
        bpMul: 0.94 + Math.random() * 0.12,
        bodyMul: 0.94 + Math.random() * 0.12
      };
    }

    // Axis-distinct hull-conducted RCS solenoid valve punch + pressurized cold-gas / aerodynamic flap burst (±7% organic pitch jitter!)
    triggerRcsValve(pan = 0, amp = 0.78, axis = 'roll', dir = 1, aeroLoad = 0, variant = null) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const tn = this.tune;
        const punchScale = (tn.jetsPunch !== undefined ? tn.jetsPunch : 68) / 68.0;
        const toneScale = 0.62 + ((tn.jetsTone !== undefined ? tn.jetsTone : 55) / 100.0) * 0.78;
        if (punchScale <= 0.02) return;
        const timerKey = axis === 'yaw' ? '_lastValveYawT' : (axis === 'pitch' ? '_lastValvePitchT' : '_lastValveRollT');
        if (now - (this[timerKey] || 0) < 0.085) return;
        this[timerKey] = now;

        const a = Math.max(0.2, Math.min(1.15, amp)) * punchScale;
        const jitter = 0.93 + Math.random() * 0.14; // ±7% organic valve variance!
        const bpMul = variant ? variant.bpMul : 1.0;
        const bodyMul = variant ? variant.bodyMul : 1.0;
        const panNode = axis === 'yaw' ? this.nodes.valvePanYaw : (axis === 'pitch' ? this.nodes.valvePanPitch : this.nodes.valvePanRoll);
        if (panNode) panNode.pan.setTargetAtTime(Math.max(-0.82, Math.min(0.82, pan)), now, 0.006);
        const dest = panNode || this.nodes.jetsHP;

        // Axis-distinct heavy hypergolic rocket ignition chamber THUMP!
        const osc = ctx.createOscillator();
        osc.type = axis === 'yaw' ? 'triangle' : 'sine';
        const fStart = (axis === 'roll' ? 96 : (axis === 'yaw' ? 78 : (dir > 0 ? 72 : 108))) * jitter;
        const fEnd   = (axis === 'roll' ? 34 : (axis === 'yaw' ? 28 : (dir > 0 ? 30 : 44))) * jitter;
        const dur = 0.062 + aeroLoad * 0.028;
        osc.frequency.setValueAtTime(fStart, now);
        osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0008, now);
        og.gain.linearRampToValueAtTime(0.082 * a * bodyMul, now + 0.006);
        og.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.024);
        osc.connect(og).connect(dest);
        osc.start(now); osc.stop(now + dur + 0.032);
        this._autoDisconnect(osc, og);

        // Gritty rocket ignition crackle snap (uses rocketBuf, broad low-mid band — ZERO whipped-cream spray!)
        const ignBuf = this.rocketBuf || this.hissBuf;
        if (ignBuf) {
          const src = ctx.createBufferSource();
          src.buffer = ignBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          const nStart = (axis === 'roll' ? 620 : (axis === 'yaw' ? 460 : (dir > 0 ? 520 : 720))) * (1.0 - aeroLoad * 0.22) * toneScale * jitter * bpMul;
          const nEnd = Math.max(170, nStart * 0.52);
          const nDur = 0.082 + aeroLoad * 0.035;
          bp.frequency.setValueAtTime(Math.min(1450, nStart), now);
          bp.frequency.exponentialRampToValueAtTime(nEnd, now + nDur);
          bp.Q.value = Math.max(0.70, 0.90 - aeroLoad * 0.18);
          const hg = ctx.createGain();
          hg.gain.setValueAtTime(0.0006, now);
          hg.gain.linearRampToValueAtTime(0.082 * a, now + 0.007);
          hg.gain.exponentialRampToValueAtTime(0.0006, now + nDur + 0.024);
          src.connect(bp).connect(hg).connect(dest);
          src.start(now, Math.random() * 2.4); src.stop(now + nDur + 0.032);
          this._autoDisconnect(src, bp, hg);
        }
      } catch (_) {}
    }

    // Heavy damped propellant-valve shutoff thud when releasing a rocket RCS burn (>0.18s)
    triggerRcsRelease(pan = 0, axis = 'roll', aeroLoad = 0) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      if (aeroLoad > 0.72) return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const punchScale = (this.tune.jetsPunch !== undefined ? this.tune.jetsPunch : 68) / 68.0;
        if (punchScale <= 0.02) return;
        const vacWeight = Math.max(0.22, 1.0 - aeroLoad * 0.95) * punchScale;
        const panNode = axis === 'yaw' ? this.nodes.valvePanYaw : (axis === 'pitch' ? this.nodes.valvePanPitch : this.nodes.valvePanRoll);
        if (panNode) panNode.pan.setTargetAtTime(Math.max(-0.82, Math.min(0.82, pan)), now, 0.006);
        const dest = panNode || this.nodes.jetsHP;
        const o = ctx.createOscillator();
        o.type = 'triangle';
        const base = (axis === 'yaw' ? 115 : 138) * (0.94 + Math.random() * 0.12);
        o.frequency.setValueAtTime(base, now);
        o.frequency.exponentialRampToValueAtTime(Math.max(36, base * 0.36), now + 0.034);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, now);
        g.gain.linearRampToValueAtTime(0.044 * vacWeight, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0005, now + 0.044);
        o.connect(g).connect(dest);
        o.start(now); o.stop(now + 0.052);
        this._autoDisconnect(o, g);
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

    // Transonic Mach-1.0 atmospheric sonic boom: authentic N-wave double-crack ("BA-BOOM!") + rolling sky thunder tail!
    playSonicBoom(intensity = 1.0, rho = 1.225) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - (this._lastMachBoomAudioT || -99) < 1.8) return;
        this._lastMachBoomAudioT = now;
        this.lastBoomT = now; // Prevent playSpeedShockBoom from double-firing right on top of Mach 1.0
        const lvl = Math.max(0.28, Math.min(1.30, intensity));
        const dtTail = 0.072 + Math.random() * 0.020; // 72-92 ms bow-to-tail N-wave separation

        const fireShockCrack = (tAt, ampScale, pitchMul) => {
          // 1. Sharp Friedlander N-wave airframe pressure crack
          if (this.nWaveBuf) {
            const nwSrc = ctx.createBufferSource();
            nwSrc.buffer = this.nWaveBuf;
            nwSrc.playbackRate.value = (0.94 + Math.random() * 0.14) * pitchMul;
            const nwLp = ctx.createBiquadFilter();
            nwLp.type = 'lowpass';
            nwLp.frequency.setValueAtTime(2200 * pitchMul, tAt);
            nwLp.frequency.exponentialRampToValueAtTime(240, tAt + 0.24);
            const nwg = ctx.createGain();
            nwg.gain.setValueAtTime(0.001, tAt);
            nwg.gain.linearRampToValueAtTime(0.34 * lvl * ampScale, tAt + 0.0025);
            nwg.gain.exponentialRampToValueAtTime(0.0008, tAt + 0.28);
            nwSrc.connect(nwLp).connect(nwg).connect(this.nodes.master);
            nwg.connect(this.nodes.cabinReverb);
            nwSrc.start(tAt); nwSrc.stop(tAt + 0.30);
            this._autoDisconnect(nwSrc, nwLp, nwg);
          }

          // 2. Deep sub-bass compression thump
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(90 * pitchMul, tAt);
          osc.frequency.exponentialRampToValueAtTime(26, tAt + 0.28);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, tAt);
          g.gain.linearRampToValueAtTime(0.26 * lvl * ampScale, tAt + 0.012);
          g.gain.exponentialRampToValueAtTime(0.001, tAt + 0.32);
          osc.connect(g).connect(this.nodes.master);
          g.connect(this.nodes.cabinReverb);
          osc.start(tAt); osc.stop(tAt + 0.34);
          this._autoDisconnect(osc, g);

          // 3. Low-passed triangle fuselage body punch
          const punch = ctx.createOscillator();
          punch.type = 'triangle';
          punch.frequency.setValueAtTime(155 * pitchMul, tAt);
          punch.frequency.exponentialRampToValueAtTime(44, tAt + 0.22);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(340, tAt);
          pFlt.frequency.exponentialRampToValueAtTime(95, tAt + 0.22);
          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0008, tAt);
          pg.gain.linearRampToValueAtTime(0.15 * lvl * ampScale, tAt + 0.006);
          pg.gain.exponentialRampToValueAtTime(0.0008, tAt + 0.24);
          punch.connect(pFlt).connect(pg).connect(this.nodes.master);
          pg.connect(this.nodes.cabinReverb);
          punch.start(tAt); punch.stop(tAt + 0.26);
          this._autoDisconnect(punch, pFlt, pg);
        };

        // Bow shock + Tail recompression shock ("BA-BOOM!")
        fireShockCrack(now, 1.0, 1.0);
        fireShockCrack(now + dtTail, 0.84, 0.90);

        // 4. Atmospheric rolling sky-thunder tail (density-scaled)
        if (this.thunderBuf && rho > 0.015) {
          const tSrc = ctx.createBufferSource();
          tSrc.buffer = this.thunderBuf;
          tSrc.playbackRate.value = 0.80 + Math.random() * 0.14;
          const tLp = ctx.createBiquadFilter();
          tLp.type = 'lowpass';
          tLp.frequency.setValueAtTime(520, now + 0.025);
          tLp.frequency.exponentialRampToValueAtTime(125, now + 1.25);
          const tg = ctx.createGain();
          tg.gain.setValueAtTime(0.0008, now + 0.025);
          tg.gain.linearRampToValueAtTime(0.20 * lvl, now + 0.085);
          tg.gain.exponentialRampToValueAtTime(0.0008, now + 1.32);
          tSrc.connect(tLp).connect(tg).connect(this.nodes.master);
          tg.connect(this.nodes.cabinReverb);
          const off = Math.random() * Math.max(0.1, (this.thunderBuf.duration || 3.0) - 1.5);
          tSrc.start(now + 0.025, off, 1.35);
          this._autoDisconnect(tSrc, tLp, tg);
        }
      } catch (_) {}
    }

    // Cinematic Multi-Stage Dorsal Wing-Blade Deployment (Bay Unlatch -> 5 Modal Titanium Knife-Draws in Stereo -> Structural Spar Lockup!)
    playWingBlades(extending = true) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const busOut = this.nodes.master;
        this._duckFlightForImpact(0.22, 0.04, 0.52);

        // STAGE 0: Heavy Magnetic/Pneumatic Dorsal Bay Unlatch (deep hull clunk + brief nitrogen release hiss)
        {
          const clunk = ctx.createOscillator();
          clunk.type = 'triangle';
          clunk.frequency.setValueAtTime(extending ? 112 : 96, now);
          clunk.frequency.exponentialRampToValueAtTime(36, now + 0.075);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.001, now);
          cg.gain.linearRampToValueAtTime(0.26, now + 0.004);
          cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.088);
          clunk.connect(cg).connect(busOut);
          clunk.start(now); clunk.stop(now + 0.095);
          this._autoDisconnect(clunk, cg);

          if (this.noiseBuf) {
            const vent = ctx.createBufferSource();
            vent.buffer = this.noiseBuf;
            const vBp = ctx.createBiquadFilter();
            vBp.type = 'bandpass';
            vBp.Q.value = 1.6;
            vBp.frequency.setValueAtTime(extending ? 1750 : 1200, now);
            vBp.frequency.exponentialRampToValueAtTime(520, now + 0.085);
            const vg = ctx.createGain();
            vg.gain.setValueAtTime(0.001, now);
            vg.gain.linearRampToValueAtTime(0.16, now + 0.006);
            vg.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
            vent.connect(vBp).connect(vg).connect(busOut);
            vent.start(now, Math.random() * 0.4, 0.10);
            this._autoDisconnect(vent, vBp, vg);
          }
        }

        // STAGE 1 & 2: 5 Interlocking Heavy Titanium Blades Drawn in Succession (accelerating fan-out / heavy draw-in!)
        // True physical Chladni cantilever blade modes (1.00x, 2.31x, 4.17x) excited by resonant steel-on-steel friction!
        const times = extending
          ? [0.042, 0.114, 0.178, 0.236, 0.288]  // Accelerating switchblade/fan whip open
          : [0.035, 0.108, 0.192, 0.282, 0.378]; // Decelerating heavy hydraulic draw-in
        const roots = extending
          ? [188, 214, 246, 282, 326]
          : [315, 274, 238, 206, 178];
        const pans  = [-0.28, 0.24, -0.20, 0.18, 0.0]; // Subtle L/R stereo alternation across dorsal tracks!

        for (let k = 0; k < 5; k++) {
          const t0 = now + times[k];
          const f0 = roots[k];
          const isLast = (k === 4);
          const dur = isLast ? 0.34 : 0.24;

          const bladeOut = ctx.createGain();
          bladeOut.gain.value = 1.0;
          if (typeof ctx.createStereoPanner === 'function') {
            const pan = ctx.createStereoPanner();
            pan.pan.value = pans[k];
            bladeOut.connect(pan).connect(busOut);
            if (this.nodes.cabinReverb) pan.connect(this.nodes.cabinReverb);
            this._autoDisconnect(bladeOut, pan);
          } else {
            bladeOut.connect(busOut);
            if (this.nodes.cabinReverb) bladeOut.connect(this.nodes.cabinReverb);
            this._autoDisconnect(bladeOut);
          }

          if (this.noiseBuf) {
            // A) Deep Resonant Steel-on-Steel Scabbard Draw (high-Q sweeping friction body)
            const s1 = ctx.createBufferSource();
            s1.buffer = this.noiseBuf;
            const bp1 = ctx.createBiquadFilter();
            bp1.type = 'bandpass';
            bp1.Q.value = 8.5;
            bp1.frequency.setValueAtTime(extending ? (f0 * 2.15) : (f0 * 4.85), t0);
            bp1.frequency.exponentialRampToValueAtTime(extending ? (f0 * 5.20) : (f0 * 1.95), t0 + dur * 0.78);
            const g1 = ctx.createGain();
            g1.gain.setValueAtTime(0.0008, t0);
            g1.gain.linearRampToValueAtTime(isLast ? 0.30 : 0.22, t0 + 0.016);
            g1.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
            s1.connect(bp1).connect(g1).connect(bladeOut);
            s1.start(t0, Math.random() * 0.5, dur + 0.03);
            this._autoDisconnect(s1, bp1, g1);

            // B) Cold Bowed-Steel Edge Sing (narrow Q=14 high-harmonic metallic whisper as blade edge clears the slot!)
            const s2 = ctx.createBufferSource();
            s2.buffer = this.noiseBuf;
            const bp2 = ctx.createBiquadFilter();
            bp2.type = 'bandpass';
            bp2.Q.value = 14.0;
            bp2.frequency.setValueAtTime(extending ? (2100 + k * 280) : (3600 - k * 320), t0);
            bp2.frequency.exponentialRampToValueAtTime(extending ? (3900 + k * 310) : (1850 - k * 160), t0 + dur * 0.70);
            const g2 = ctx.createGain();
            g2.gain.setValueAtTime(0.0006, t0);
            g2.gain.linearRampToValueAtTime(isLast ? 0.17 : 0.12, t0 + 0.022);
            g2.gain.exponentialRampToValueAtTime(0.0005, t0 + dur * 0.88);
            s2.connect(bp2).connect(g2).connect(bladeOut);
            s2.start(t0, Math.random() * 0.6, dur + 0.02);
            this._autoDisconnect(s2, bp2, g2);

            // C) Low Armored-Track Weight (110-220 Hz mechanical slide torque)
            const s3 = ctx.createBufferSource();
            s3.buffer = this.noiseBuf;
            const bp3 = ctx.createBiquadFilter();
            bp3.type = 'bandpass';
            bp3.Q.value = 2.6;
            bp3.frequency.setValueAtTime(extending ? 135 : 195, t0);
            bp3.frequency.exponentialRampToValueAtTime(extending ? 220 : 110, t0 + dur * 0.65);
            const g3 = ctx.createGain();
            g3.gain.setValueAtTime(0.0008, t0);
            g3.gain.linearRampToValueAtTime(0.19, t0 + 0.012);
            g3.gain.exponentialRampToValueAtTime(0.0006, t0 + dur * 0.70);
            s3.connect(bp3).connect(g3).connect(bladeOut);
            s3.start(t0, Math.random() * 0.5, dur);
            this._autoDisconnect(s3, bp3, g3);
          }

          // D) Physical Inharmonic Titanium Cantilever Modal Bank (1.00x body, 2.31x bend, 4.17x edge ping!)
          const modeRatios = [1.0, 2.31, 4.17];
          const modeGains  = [isLast ? 0.11 : 0.075, isLast ? 0.068 : 0.045, isLast ? 0.036 : 0.024];
          const modeDecays = [dur * 1.05, dur * 0.78, dur * 0.52];
          for (let m = 0; m < 3; m++) {
            const mo = ctx.createOscillator();
            mo.type = 'sine';
            const mf = f0 * modeRatios[m];
            mo.frequency.setValueAtTime(mf * (extending ? 0.94 : 1.05), t0);
            mo.frequency.exponentialRampToValueAtTime(mf * (extending ? 1.08 : 0.90), t0 + modeDecays[m] * 0.75);
            const mg = ctx.createGain();
            mg.gain.setValueAtTime(0.0005, t0);
            mg.gain.linearRampToValueAtTime(modeGains[m], t0 + 0.012);
            mg.gain.exponentialRampToValueAtTime(0.0004, t0 + modeDecays[m]);
            mo.connect(mg).connect(bladeOut);
            mo.start(t0); mo.stop(t0 + modeDecays[m] + 0.02);
            this._autoDisconnect(mo, mg);
          }
        }

        // STAGE 3: Final Structural Wing-Spar Double-Bolt Lockup (crisp steel pin snap + deep dorsal spine thump!)
        const tLock = now + (extending ? 0.345 : 0.445);
        const pin = ctx.createOscillator();
        pin.type = 'triangle';
        pin.frequency.setValueAtTime(extending ? 1080 : 820, tLock);
        pin.frequency.exponentialRampToValueAtTime(340, tLock + 0.022);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, tLock);
        pg.gain.linearRampToValueAtTime(0.20, tLock + 0.002);
        pg.gain.exponentialRampToValueAtTime(0.0008, tLock + 0.030);
        pin.connect(pg).connect(busOut);
        if (this.nodes.cabinReverb) pg.connect(this.nodes.cabinReverb);
        pin.start(tLock); pin.stop(tLock + 0.035);
        this._autoDisconnect(pin, pg);

        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(extending ? 76 : 64, tLock + 0.022);
        thump.frequency.exponentialRampToValueAtTime(28, tLock + 0.19);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.001, tLock + 0.022);
        tg.gain.linearRampToValueAtTime(0.30, tLock + 0.028);
        tg.gain.exponentialRampToValueAtTime(0.0008, tLock + 0.21);
        thump.connect(tg).connect(busOut);
        thump.start(tLock + 0.022); thump.stop(tLock + 0.22);
        this._autoDisconnect(thump, tg);
      } catch (_) {}
    }

    // Crisp bullwhip / sonic-boom crack when crossing into or breaking out of a planetary atmosphere!
    playAtmoWhipCrack(entering = true, intensity = 1.0) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - (this._lastAtmoWhipAudioT || -99) < 1.5) return;
        this._lastAtmoWhipAudioT = now;
        const lvl = Math.max(0.35, Math.min(1.25, intensity));
        const busOut = this.nodes.impactBus || this.nodes.master;
        this._duckFlightForImpact(0.24, 0.04, 0.26);

        // 1. Razor-sharp bullwhip supersonic crack (1.2 ms attack, tight 55 ms snap!)
        const buf = this.nWaveBuf || this.fractureBuf || this.noiseBuf;
        if (buf) {
          const wSrc = ctx.createBufferSource();
          wSrc.buffer = buf;
          wSrc.playbackRate.value = entering ? (1.18 + Math.random() * 0.14) : (0.94 + Math.random() * 0.12);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.value = 2.2;
          bp.frequency.setValueAtTime(entering ? 4600 : 3400, now);
          bp.frequency.exponentialRampToValueAtTime(entering ? 1200 : 780, now + 0.065);
          const wg = ctx.createGain();
          wg.gain.setValueAtTime(0.001, now);
          wg.gain.linearRampToValueAtTime(0.40 * lvl, now + 0.0015);
          wg.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
          wSrc.connect(bp).connect(wg).connect(busOut);
          wg.connect(this.nodes.cabinReverb);
          wSrc.start(now); wSrc.stop(now + 0.11);
          this._autoDisconnect(wSrc, bp, wg);
        }

        // 2. High-passed whip-tip transient snap (>2600 Hz)
        if (this.noiseBuf) {
          const hSrc = ctx.createBufferSource();
          hSrc.buffer = this.noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(2600, now);
          const hg = ctx.createGain();
          hg.gain.setValueAtTime(0.001, now);
          hg.gain.linearRampToValueAtTime(0.24 * lvl, now + 0.0012);
          hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
          hSrc.connect(hp).connect(hg).connect(busOut);
          hSrc.start(now, Math.random() * 0.4, 0.035);
          this._autoDisconnect(hSrc, hp, hg);
        }

        // 3. Tight air-slap pressure punch (240 -> 46 Hz in 75 ms!)
        const slap = ctx.createOscillator();
        slap.type = 'triangle';
        slap.frequency.setValueAtTime(entering ? 240 : 195, now);
        slap.frequency.exponentialRampToValueAtTime(46, now + 0.085);
        const sLp = ctx.createBiquadFilter();
        sLp.type = 'lowpass';
        sLp.frequency.setValueAtTime(620, now);
        sLp.frequency.exponentialRampToValueAtTime(110, now + 0.09);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.001, now);
        sg.gain.linearRampToValueAtTime(0.32 * lvl, now + 0.003);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
        slap.connect(sLp).connect(sg).connect(this.nodes.master);
        sg.connect(this.nodes.cabinReverb);
        slap.start(now); slap.stop(now + 0.15);
        this._autoDisconnect(slap, sLp, sg);
      } catch (_) {}
    }

    // Crisp, dry, tactile avionics-switch UI clicks, detents & rockers (routed to dry uiBus — ZERO water-drop bubble pops!)
    playUiSound(kind = 'click') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (kind === 'tick') {
          if (now - this._lastSliderTickT < 0.062) return;
          this._lastSliderTickT = now;
        } else {
          if (now - this._lastUiSfxT < 0.026) return;
          this._lastUiSfxT = now;
        }
        const jitter = 0.96 + Math.random() * 0.08;
        const dest = this.nodes.uiBus || this.nodes.master;

        const fireCarbonSnap = (tAt, bpHz, qVal, amp, rate = 1.0) => {
          if (!this.uiClickBuf) return;
          const src = ctx.createBufferSource();
          src.buffer = this.uiClickBuf;
          src.playbackRate.value = rate * jitter;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = Math.min(7200, bpHz * jitter);
          bp.Q.value = qVal;
          const g = ctx.createGain();
          g.gain.setValueAtTime(amp, tAt);
          src.connect(bp).connect(g).connect(dest);
          src.start(tAt); src.stop(tAt + 0.022);
          this._autoDisconnect(src, bp, g);
        };

        const fireFixedThock = (tAt, hz, amp, dur, type = 'triangle') => {
          const o = ctx.createOscillator();
          o.type = type;
          o.frequency.setValueAtTime(hz * jitter, tAt); // strictly fixed pitch -> dry mechanical body, NEVER bubble-pop!
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0003, tAt);
          g.gain.linearRampToValueAtTime(amp, tAt + 0.0012);
          g.gain.exponentialRampToValueAtTime(0.0003, tAt + dur);
          o.connect(g).connect(dest);
          o.start(tAt); o.stop(tAt + dur + 0.004);
          this._autoDisconnect(o, g);
        };

        if (kind === 'tick') {
          // Fine encoder wheel micro-detent (crisp dry click, speaker-audible!)
          fireCarbonSnap(now, 3900, 1.45, 0.072, 1.18);
          return;
        }

        if (kind === 'confirm') {
          // Crisp PBT mechanical switch click + dry mid-thock + subtle relay ping
          fireCarbonSnap(now, 3400, 1.25, 0.145, 1.12);
          fireCarbonSnap(now + 0.003, 1950, 1.30, 0.078, 0.96);
          fireFixedThock(now, 480, 0.062, 0.012, 'triangle');
          fireFixedThock(now + 0.004, 980, 0.044, 0.036, 'sine');
          fireFixedThock(now + 0.008, 1470, 0.028, 0.032, 'sine');
          return;
        }

        if (kind === 'cancel') {
          // Dry muted mechanical key-up clack (NO low drum thump!)
          fireCarbonSnap(now, 2300, 1.25, 0.120, 0.94);
          fireFixedThock(now, 360, 0.052, 0.011, 'triangle');
          fireCarbonSnap(now + 0.018, 1550, 1.35, 0.068, 0.82);
          return;
        }

        if (kind === 'toggleOn' || kind === 'toggleOff') {
          // Crisp 2-stage mechanical keycap switch ("click-thock", 9ms apart, speaker-clear!)
          const isOn = kind === 'toggleOn';
          fireCarbonSnap(now, isOn ? 3250 : 2600, 1.30, 0.115, isOn ? 1.08 : 0.96);
          fireCarbonSnap(now + 0.009, isOn ? 4150 : 2200, 1.35, 0.128, isOn ? 1.18 : 0.88);
          fireFixedThock(now + 0.009, isOn ? 520 : 390, 0.048, 0.011, 'triangle');
          return;
        }

        // Default 'click': crisp tactile mechanical keycap click/thock (clearly audible on speakers!)
        fireCarbonSnap(now, 3300, 1.22, 0.140, 1.10);
        fireCarbonSnap(now + 0.0025, 1850, 1.28, 0.075, 0.94);
        fireFixedThock(now, 440, 0.055, 0.011, 'triangle');
      } catch (_) {}
    }

    // Deep Cinema Planetary Impact + Stereo Rolling Seismic Aftermath (7-slider lean DSP on impactBus & aftermathBus!)
    playImpact(val, opts = null) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastImpactT < 0.045) return;
        this._lastImpactT = now;
        let logE, o;
        if (opts === null && typeof val === 'number' && val <= 1.05) {
          logE = 8.0 + Math.max(0, Math.min(1, val)) * 20.0;
          o = { distScale: Math.max(0.15, Math.min(1.0, val)) };
        } else {
          logE = Number.isFinite(val) ? val : 15;
          o = opts || {};
        }
        const isVacuum = !!o.isVacuum;
        const isOcean = !!o.isOcean;
        const isAirburst = !!o.isAirburst;
        const distScale = Math.max(0.08, Math.min(1.0, o.distScale !== undefined ? o.distScale : 1.0));
        const vacScale = isVacuum ? 0.72 : 1.0;

        // 1.5s multi-impact storm detector: scales concurrent gain by 1/sqrt(N) and thins echoes so barrages stay crisp & leak-free!
        const recent = this._recentImpactTs;
        while (recent.length && (now - recent[0]) > 1.5) recent.shift();
        recent.push(now);
        const stormCount = recent.length;
        const stormGainMul = 1.0 / Math.sqrt(Math.max(1, stormCount));

        const it = this.impactTune;
        const masterScale = ((it.vol !== undefined ? it.vol : 92) / 90.0) * distScale * vacScale * stormGainMul;
        const subScale    = (it.subWeight !== undefined ? it.subWeight : 88) / 88.0;
        const punchScale  = (it.punch !== undefined ? it.punch : 52) / 55.0;
        const toneNorm    = Math.max(0, Math.min(1, (it.tone !== undefined ? it.tone : 46) / 100.0));
        const rumbleScale = (it.rumbleLvl !== undefined ? it.rumbleLvl : 90) / 90.0;
        const durScale    = (it.rumbleDur !== undefined ? it.rumbleDur : 110) / 100.0;
        const echoScale   = (it.echoAmt !== undefined ? it.echoAmt : 76) / 76.0;

        const impactOut = this.nodes.impactBus;
        const aftOut = this.nodes.aftermathBus;

        // Continuous energy scale [0 = small meteorite .. 1 = planetary cataclysm]
        const eNorm = Math.max(0, Math.min(1, (logE - 7.5) / 17.5));
        const atk = 0.004 + eNorm * 0.010; // crisp 4-14 ms slam transient!
        const boomDur = 0.90 + eNorm * 1.75;
        const envDurMul = isVacuum ? 0.42 : (isAirburst ? 0.48 : 1.0);
        const totalDur = Math.min(24.0, Math.max(2.6, (5.8 + Math.pow(eNorm, 0.75) * 14.5) * durScale * envDurMul));

        // Duck flight audio & any lingering aftermath rumble from a previous strike so multi-strikes hit clean!
        if (eNorm > 0.12) this._duckFlightForImpact(0.18 + eNorm * 0.18, 0.10 + eNorm * 0.10, 0.35 + eNorm * 0.30);
        this._duckAftermathForImpact();

        // ---- STAGE 1: Crisp Transient Slam (4-14 ms attack, laptop-audible 65-180 Hz chest-punch + crust shear!) ----
        if (punchScale > 0.01) {
          // 1A. Chest-Punch Mid-Bass Impact (155 -> 52 Hz triangle through LP 340 -> 115 Hz — felt on ALL speakers!)
          const pOsc = ctx.createOscillator();
          pOsc.type = 'triangle';
          const pStartHz = (isAirburst ? 185 : (isOcean ? 128 : 155)) + toneNorm * 35;
          pOsc.frequency.setValueAtTime(pStartHz, now);
          pOsc.frequency.exponentialRampToValueAtTime(52, now + 0.20 + eNorm * 0.14);
          const pLp = ctx.createBiquadFilter();
          pLp.type = 'lowpass';
          pLp.frequency.setValueAtTime(260 + toneNorm * 220, now);
          pLp.frequency.exponentialRampToValueAtTime(105, now + 0.24 + eNorm * 0.14);
          pLp.Q.value = 0.95;
          const pG = ctx.createGain();
          pG.gain.setValueAtTime(0.0005, now);
          pG.gain.linearRampToValueAtTime((0.14 + eNorm * 0.12) * punchScale * masterScale, now + atk);
          pG.gain.exponentialRampToValueAtTime(0.0005, now + 0.26 + eNorm * 0.22);
          pOsc.connect(pLp).connect(pG).connect(impactOut);
          if (!isVacuum) pG.connect(this.nodes.cabinReverb);
          pOsc.start(now); pOsc.stop(now + 0.32 + eNorm * 0.24);
          this._autoDisconnect(pOsc, pLp, pG);

          // 1B. Crust Fracture / Hull Spall Shear (crackleBuf bandpass with random offset!)
          if (this.crackleBuf) {
            const spSrc = ctx.createBufferSource();
            spSrc.buffer = this.crackleBuf;
            spSrc.loop = true;
            const spBp = ctx.createBiquadFilter();
            spBp.type = 'bandpass';
            spBp.frequency.setValueAtTime(isVacuum ? 1650 : (950 + toneNorm * 1250), now);
            spBp.frequency.exponentialRampToValueAtTime(260, now + 0.30 + eNorm * 0.34);
            spBp.Q.value = isVacuum ? 1.8 : 1.1;
            const spG = ctx.createGain();
            spG.gain.setValueAtTime(0.0005, now);
            spG.gain.linearRampToValueAtTime((0.085 + eNorm * 0.085) * punchScale * masterScale * (isVacuum ? 1.25 : 1.0), now + 0.005);
            spG.gain.exponentialRampToValueAtTime(0.0005, now + 0.32 + eNorm * 0.38);
            spSrc.connect(spBp).connect(spG).connect(impactOut);
            if (!isVacuum) spG.connect(this.nodes.cabinReverb);
            spSrc.start(now, Math.random() * 2.0); spSrc.stop(now + 0.38 + eNorm * 0.40);
            this._autoDisconnect(spSrc, spBp, spG);
          }

          // 1C. Physical Friedlander N-Wave Shockfront Crack (single crack on ground/ocean, authentic DOUBLE N-Wave slap 0ms + 72ms on Airburst!)
          if (this.nWaveBuf && !isVacuum) {
            const fireCrack = (tOff, gainMul, rateMul) => {
              const tC = now + tOff;
              const cSrc = ctx.createBufferSource();
              cSrc.buffer = this.nWaveBuf;
              cSrc.playbackRate.value = Math.max(0.45, Math.min(1.65, (1.18 - eNorm * 0.45) * rateMul * (0.94 + Math.random() * 0.12)));
              const cLp = ctx.createBiquadFilter();
              cLp.type = 'lowpass';
              cLp.frequency.setValueAtTime((480 + toneNorm * 1350) * rateMul, tC);
              cLp.frequency.exponentialRampToValueAtTime(140, tC + 0.24 + eNorm * 0.18);
              cLp.Q.value = isAirburst ? 1.25 : 0.85;
              const cG = ctx.createGain();
              cG.gain.setValueAtTime(0.0005, tC);
              cG.gain.linearRampToValueAtTime((0.14 + eNorm * 0.14) * punchScale * gainMul * masterScale, tC + 0.003);
              cG.gain.exponentialRampToValueAtTime(0.0005, tC + 0.28 + eNorm * 0.22);
              cSrc.connect(cLp).connect(cG).connect(impactOut);
              cG.connect(this.nodes.cabinReverb);
              cSrc.start(tC); cSrc.stop(tC + 0.34 + eNorm * 0.24);
              this._autoDisconnect(cSrc, cLp, cG);
            };
            fireCrack(0, isAirburst ? 1.25 : 0.95, isAirburst ? 1.28 : 1.0);
            if (isAirburst) fireCrack(0.072, 0.88, 1.06); // authentic supersonic N-wave double shock!
          }
        }

        // ---- STAGE 2: Staggered Deep Sub (+10ms, floor >= 20 Hz, NO sub reverb!) + Cleared Body (80 Hz HPF!) ----
        if (subScale > 0.01) {
          const tSub = now + 0.010;
          const sub = ctx.createOscillator();
          sub.type = 'sine';
          const fStart = Math.max(36, 70 - eNorm * 18 - (subScale - 1.0) * 8);
          const fEnd = Math.max(20, 24 - eNorm * 4); // strictly >= 20 Hz so speakers never choke on DC!
          sub.frequency.setValueAtTime(fStart, tSub);
          sub.frequency.exponentialRampToValueAtTime(fEnd, tSub + boomDur * 0.88);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0005, tSub);
          sg.gain.linearRampToValueAtTime((0.16 + eNorm * 0.16) * subScale * masterScale, tSub + 0.022 + eNorm * 0.018);
          sg.gain.exponentialRampToValueAtTime(0.0005, tSub + boomDur + 0.32);
          sub.connect(sg).connect(impactOut); // ZERO sub sent to cabinReverb!
          sub.start(tSub); sub.stop(tSub + boomDur + 0.38);
          this._autoDisconnect(sub, sg);
        }

        if (this.noiseBuf) {
          // Cleared Shockwave Body (80 Hz HPF prevents sub mud -> cascaded LP sweeps smoothly via Tone slider!)
          const nSrc = ctx.createBufferSource();
          nSrc.buffer = this.noiseBuf;
          nSrc.loop = true;
          const bHp = ctx.createBiquadFilter();
          bHp.type = 'highpass';
          bHp.frequency.value = 80;
          bHp.Q.value = 0.707;
          const bCut = Math.max(95, (115 + toneNorm * 275) * (isVacuum ? 0.70 : (isOcean ? 0.88 : 1.0)));
          const lp1 = ctx.createBiquadFilter();
          lp1.type = 'lowpass';
          lp1.frequency.setValueAtTime(bCut, now);
          lp1.frequency.exponentialRampToValueAtTime(55 + toneNorm * 20, now + boomDur * 1.10);
          lp1.Q.value = 0.80;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0005, now);
          ng.gain.linearRampToValueAtTime((0.15 + eNorm * 0.13) * masterScale, now + atk * 1.8);
          ng.gain.exponentialRampToValueAtTime(0.0005, now + boomDur * 1.18 + 0.25);
          nSrc.connect(bHp).connect(lp1).connect(ng).connect(impactOut);
          if (!isVacuum) ng.connect(this.nodes.cabinReverb);
          nSrc.start(now, Math.random() * 2.0); nSrc.stop(now + boomDur * 1.18 + 0.32);
          this._autoDisconnect(nSrc, bHp, lp1, ng);

          // ---- STAGE 3: Unified Stereo Decorrelated Filter-Swept Quake -> Aftermath Bed (capped 1 mobile / 2 desktop with smooth fade-steal!) ----
          const rumbleEnvMul = isAirburst ? 0.28 : (isVacuum ? 0.45 : 1.0);
          const rPeak = (0.092 + eNorm * 0.125) * rumbleScale * rumbleEnvMul * masterScale;
          if (rumbleScale > 0.01 && totalDur > 1.2 && rPeak >= 0.002) {
            const aStart = now + 0.24;
            const aEnd = now + totalDur;
            const aRiseT = aStart + 0.65 + eNorm * 0.65;
            const aHoldT = aStart + Math.max(1.4, totalDur * 0.52);
            const rBaseCut = (68 + toneNorm * 78 + eNorm * 20) * (isVacuum ? 0.72 : 1.0);
            const rEndCut = 28 + toneNorm * 14;
            const bedFade = ctx.createGain();
            bedFade.gain.setValueAtTime(1.0, aStart);
            bedFade.connect(aftOut);
            const bedSrcs = [];

            // Left & Right decorrelated noise beds with asymmetrical filter-detune + clamped gain LFOs (ZERO phase inversion!)
            const spawnStereoBed = (panVal, f1, f2, offsetSec) => {
              const src = ctx.createBufferSource();
              src.buffer = this.noiseBuf;
              src.loop = true;
              const lp = ctx.createBiquadFilter();
              lp.type = 'lowpass';
              lp.frequency.setValueAtTime(rBaseCut, aStart);
              lp.frequency.exponentialRampToValueAtTime(rEndCut, aEnd);
              lp.Q.value = 0.95;

              // Clamped gain modulator: 0.65 + (±0.18 + ±0.12) = strictly [0.35 .. 0.95]!
              const mod = ctx.createGain();
              mod.gain.setValueAtTime(0.65, aStart);
              const lfo1 = ctx.createOscillator();
              lfo1.type = 'sine';
              lfo1.frequency.setValueAtTime(f1, aStart);
              const lfo1G = ctx.createGain(); lfo1G.gain.setValueAtTime(0.18, aStart);
              const lfo1F = ctx.createGain(); lfo1F.gain.setValueAtTime(320, aStart); // ±320 cents organic rumble sweep!
              lfo1.connect(lfo1G).connect(mod.gain);
              lfo1.connect(lfo1F).connect(lp.detune);

              const lfo2 = ctx.createOscillator();
              lfo2.type = 'sine';
              lfo2.frequency.setValueAtTime(f2, aStart);
              const lfo2G = ctx.createGain(); lfo2G.gain.setValueAtTime(0.12, aStart);
              const lfo2F = ctx.createGain(); lfo2F.gain.setValueAtTime(140, aStart);
              lfo2.connect(lfo2G).connect(mod.gain);
              lfo2.connect(lfo2F).connect(lp.detune);

              const env = ctx.createGain();
              env.gain.setValueAtTime(0.0005, aStart);
              env.gain.linearRampToValueAtTime(rPeak, aRiseT);
              if (aHoldT > aRiseT + 0.1) env.gain.exponentialRampToValueAtTime(Math.max(0.001, rPeak * 0.56), aHoldT);
              env.gain.exponentialRampToValueAtTime(0.0004, aEnd);

              const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
              if (pan) {
                pan.pan.value = panVal;
                src.connect(lp).connect(mod).connect(env).connect(pan).connect(bedFade);
              } else {
                src.connect(lp).connect(mod).connect(env).connect(bedFade);
              }
              src.start(aStart, offsetSec); src.stop(aEnd + 0.10);
              lfo1.start(aStart); lfo1.stop(aEnd + 0.10);
              lfo2.start(aStart); lfo2.stop(aEnd + 0.10);
              bedSrcs.push(src, lfo1, lfo2);
              this._autoDisconnect(src, lp, mod, env, pan, lfo1, lfo1G, lfo1F, lfo2, lfo2G, lfo2F);
            };
            const baseOff = Math.random() * 1.2;
            spawnStereoBed(-0.55, 0.21 + (1 - eNorm) * 0.08, 0.53 + (1 - eNorm) * 0.16, baseOff);
            spawnStereoBed(+0.55, 0.29 + (1 - eNorm) * 0.09, 0.67 + (1 - eNorm) * 0.18, (baseOff + 1.37) % 2.6);

            // Deep tectonic sub hum (32->20 Hz sine) + laptop-audible 2nd harmonic (64->40 Hz LP triangle @ -10 dB)!
            const tOsc = ctx.createOscillator();
            tOsc.type = 'sine';
            tOsc.frequency.setValueAtTime(32 - eNorm * 4, aStart);
            tOsc.frequency.exponentialRampToValueAtTime(20, aEnd);
            const tOsc2 = ctx.createOscillator();
            tOsc2.type = 'triangle';
            tOsc2.frequency.setValueAtTime((32 - eNorm * 4) * 2.0, aStart);
            tOsc2.frequency.exponentialRampToValueAtTime(40, aEnd);
            const tLp2 = ctx.createBiquadFilter();
            tLp2.type = 'lowpass';
            tLp2.frequency.value = 115;
            const tG2 = ctx.createGain();
            tG2.gain.value = 0.32; // -10 dB 2nd harmonic so laptops feel the earthquake tail!
            const tEnv = ctx.createGain();
            const tPeak = (0.046 + eNorm * 0.062) * rumbleScale * rumbleEnvMul * subScale * masterScale;
            tEnv.gain.setValueAtTime(0.0004, aStart);
            tEnv.gain.linearRampToValueAtTime(tPeak, aRiseT);
            if (aHoldT > aRiseT + 0.1) tEnv.gain.exponentialRampToValueAtTime(Math.max(0.0008, tPeak * 0.52), aHoldT);
            tEnv.gain.exponentialRampToValueAtTime(0.0003, aEnd);
            tOsc.connect(tEnv);
            tOsc2.connect(tLp2).connect(tG2).connect(tEnv);
            tEnv.connect(bedFade); // ZERO sub sent to cabinReverb!
            tOsc.start(aStart); tOsc.stop(aEnd + 0.10);
            tOsc2.start(aStart); tOsc2.stop(aEnd + 0.10);
            bedSrcs.push(tOsc, tOsc2);
            this._autoDisconnect(tOsc, tOsc2, tLp2, tG2, tEnv, bedFade);
            this._registerAftermathBed(bedFade, bedSrcs, aEnd + 0.12);
          }

          // ---- STAGE 4: Wide-Stereo Alternating Mountain / Sky Thunder Echoes (0 echoes in Vacuum or heavy storms!) ----
          let echoCount = 0;
          const echoSpacing = 1.15 + eNorm * 1.35;
          if (!isVacuum && echoScale > 0.02 && stormCount < 3) {
            const pans = [-0.58, 0.64, -0.44, 0.50];
            const baseEchoes = eNorm > 0.65 ? 4 : (eNorm > 0.30 ? 3 : 2);
            const desiredEchoes = stormCount === 2 ? 1 : baseEchoes;
            const echoEnvBoost = isAirburst ? 1.35 : 1.0;
            for (let ei = 0; ei < desiredEchoes; ei++) {
              const eOff = 0.72 + ei * echoSpacing;
              const eLen = Math.min(totalDur - eOff - 0.15, 1.35 + eNorm * 1.65);
              if (eLen < 0.42) continue;
              const eGain = (0.064 + eNorm * 0.056) * Math.pow(0.66, ei) * echoScale * echoEnvBoost * masterScale;
              if (eGain < 0.0015) continue;
              echoCount++;
              const tE = now + eOff;
              const eSrc = ctx.createBufferSource();
              eSrc.buffer = this.noiseBuf;
              eSrc.loop = true;
              const eHp = ctx.createBiquadFilter();
              eHp.type = 'highpass';
              eHp.frequency.value = 75;
              const eLp = ctx.createBiquadFilter();
              eLp.type = 'lowpass';
              eLp.frequency.setValueAtTime(Math.max(68, (145 + toneNorm * 185) * Math.pow(0.76, ei)), tE);
              eLp.frequency.exponentialRampToValueAtTime(46, tE + eLen);
              eLp.Q.value = 0.78;
              const eG = ctx.createGain();
              eG.gain.setValueAtTime(0.0005, tE);
              eG.gain.linearRampToValueAtTime(eGain, tE + 0.16 + ei * 0.06);
              eG.gain.exponentialRampToValueAtTime(0.0005, tE + eLen);
              const ePan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
              if (ePan) {
                ePan.pan.value = pans[ei % pans.length];
                eSrc.connect(eHp).connect(eLp).connect(eG).connect(ePan).connect(impactOut);
                ePan.connect(this.nodes.cabinReverb);
              } else {
                eSrc.connect(eHp).connect(eLp).connect(eG).connect(impactOut);
                eG.connect(this.nodes.cabinReverb);
              }
              eSrc.start(tE, Math.random() * 2.2); eSrc.stop(tE + eLen + 0.06);
              this._autoDisconnect(eSrc, eHp, eLp, eG, ePan);
            }
          }

          // Cache envelope shape for Sound Studio live playhead visualizer
          this._vis.lastImpact = {
            t: now, dur: totalDur, boomDur, atk,
            subPeak: Math.min(1.0, (0.35 + eNorm * 0.55) * subScale),
            punchPeak: Math.min(1.0, (0.30 + eNorm * 0.55) * punchScale),
            rumblePeak: Math.min(1.0, (0.28 + eNorm * 0.55) * rumbleScale * rumbleEnvMul),
            echoCount, echoSpacing
          };
        }
      } catch (_) {}
    }

    // Dedicated Planetary Disintegration Acoustics (impactBus + 8.5s wide-stereo tectonic debris aftermath tail!)
    playPlanetBreakup(bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const isFluid = bodyKind === 'gas' || bodyKind === 'star';
        const it = this.impactTune;
        const volScale = (it.vol !== undefined ? it.vol : 92) / 90.0;
        const impactOut = this.nodes.impactBus;
        const aftOut = this.nodes.aftermathBus;
        this._duckFlightForImpact(0.45, 0.30, 0.60);
        this._duckAftermathForImpact();

        // 1. Deep planetary sub heave (52 Hz -> 20 Hz, ZERO sub reverb!)
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(52, now);
        sub.frequency.exponentialRampToValueAtTime(20, now + 3.0);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.32 * volScale, now + 0.045);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 3.2);
        sub.connect(sg).connect(impactOut);
        sub.start(now); sub.stop(now + 3.25);
        this._autoDisconnect(sub, sg);

        // 2. Massive laptop-audible tectonic chest-punch & mantle tear (140 Hz -> 36 Hz)
        const mid = ctx.createOscillator();
        mid.type = 'triangle';
        mid.frequency.setValueAtTime(140, now);
        mid.frequency.exponentialRampToValueAtTime(36, now + 2.4);
        const mFlt = ctx.createBiquadFilter();
        mFlt.type = 'lowpass';
        mFlt.frequency.setValueAtTime(290, now);
        mFlt.frequency.exponentialRampToValueAtTime(84, now + 2.4);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(0.0008, now);
        mg.gain.linearRampToValueAtTime(0.28 * volScale, now + 0.010);
        mg.gain.exponentialRampToValueAtTime(0.0008, now + 2.6);
        mid.connect(mFlt).connect(mg).connect(impactOut);
        mg.connect(this.nodes.cabinReverb);
        mid.start(now); mid.stop(now + 2.65);
        this._autoDisconnect(mid, mFlt, mg);

        // 3. Crust fracture cascade (crackleBuf swept low-pass -> debris silence)
        if (this.crackleBuf) {
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = this.crackleBuf;
          cSrc.loop = true;
          const cFlt = ctx.createBiquadFilter();
          cFlt.type = 'lowpass';
          cFlt.frequency.setValueAtTime(isFluid ? 560 : 1250, now);
          cFlt.frequency.exponentialRampToValueAtTime(160, now + 2.8);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0008, now);
          cg.gain.linearRampToValueAtTime((isFluid ? 0.14 : 0.22) * volScale, now + 0.03);
          cg.gain.exponentialRampToValueAtTime(0.0008, now + 3.0);
          cSrc.connect(cFlt).connect(cg).connect(impactOut);
          cg.connect(this.nodes.cabinReverb);
          cSrc.start(now, Math.random() * 1.8); cSrc.stop(now + 3.05);
          this._autoDisconnect(cSrc, cFlt, cg);
        }

        // 4. 8.5s Wide-Stereo Tectonic Debris & Mantle Aftermath Tail (decorrelated L/R rumble + voice-capped fade!)
        const tailDur = 8.8;
        if (this.noiseBuf) {
          const bedFade = ctx.createGain();
          bedFade.gain.setValueAtTime(1.0, now);
          bedFade.connect(aftOut);
          const bedSrcs = [];
          const spawnDebrisBed = (panVal, fLfo, offSec) => {
            const nSrc = ctx.createBufferSource();
            nSrc.buffer = this.noiseBuf;
            nSrc.loop = true;
            const nFlt = ctx.createBiquadFilter();
            nFlt.type = 'lowpass';
            nFlt.frequency.setValueAtTime(220, now);
            nFlt.frequency.exponentialRampToValueAtTime(34, now + tailDur);
            nFlt.Q.value = 1.05;
            const mod = ctx.createGain();
            mod.gain.setValueAtTime(0.72, now);
            const lfo = ctx.createOscillator();
            lfo.type = 'sine';
            lfo.frequency.value = fLfo;
            const lfoG = ctx.createGain(); lfoG.gain.value = 0.22;
            const lfoF = ctx.createGain(); lfoF.gain.value = 340;
            lfo.connect(lfoG).connect(mod.gain);
            lfo.connect(lfoF).connect(nFlt.detune);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime(0.22 * volScale, now + 0.14);
            ng.gain.exponentialRampToValueAtTime(0.11 * volScale, now + 4.4);
            ng.gain.exponentialRampToValueAtTime(0.0005, now + tailDur);
            const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
            if (pan) {
              pan.pan.value = panVal;
              nSrc.connect(nFlt).connect(mod).connect(ng).connect(pan).connect(bedFade);
            } else {
              nSrc.connect(nFlt).connect(mod).connect(ng).connect(bedFade);
            }
            nSrc.start(now, offSec); nSrc.stop(now + tailDur + 0.08);
            lfo.start(now); lfo.stop(now + tailDur + 0.08);
            bedSrcs.push(nSrc, lfo);
            this._autoDisconnect(nSrc, nFlt, mod, ng, pan, lfo, lfoG, lfoF, panVal > 0 ? bedFade : null);
          };
          spawnDebrisBed(-0.62, 0.24, 0.15);
          spawnDebrisBed(+0.62, 0.33, 1.52);
          this._registerAftermathBed(bedFade, bedSrcs, now + tailDur + 0.10);
        }

        this._vis.lastImpact = {
          t: now, dur: tailDur, boomDur: 2.6, atk: 0.012,
          subPeak: 1.0, punchPeak: 0.92, rumblePeak: 0.95, echoCount: 0, echoSpacing: 1.5
        };
      } catch (_) {}
    }

    // Soft stereo atmospheric pressure-front sweep on projectile approach (uses resonant airframe windBuf, muted in vacuum!)
    playWhoosh(opts = null) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running' || !this.windBuf) return;
      if (opts && opts.isVacuum) return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastWhooshT < 0.08) return;
        this._lastWhooshT = now;
        const src = ctx.createBufferSource();
        src.buffer = this.windBuf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(110, now);
        flt.frequency.exponentialRampToValueAtTime(260, now + 0.32);
        flt.frequency.exponentialRampToValueAtTime(72, now + 0.78);
        flt.Q.value = 1.15;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0004, now);
        g.gain.linearRampToValueAtTime(0.052, now + 0.26);
        g.gain.exponentialRampToValueAtTime(0.0004, now + 0.82);
        src.connect(flt).connect(g).connect(this.nodes.impactBus);
        g.connect(this.nodes.cabinReverb);
        src.start(now, Math.random() * 2.2); src.stop(now + 0.86);
        this._autoDisconnect(src, flt, g);
      } catch (_) {}
    }

    // Physical Ship Shockwave / Blast Core Hit Acoustics (Tier 1: Airburst/Shock Knockback | Tier 2: Blinding Direct Blast Blowback!)
    playShipBlastHit(intensity = 0.6, tier = 1, opts = null) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const lastT = this._lastShipBlastSfxT || -99;
        if (tier < 2 && now - lastT < 0.14) return;
        this._lastShipBlastSfxT = now;

        const amp = Math.max(0.12, Math.min(1.0, intensity));
        const isVac = !!(opts && opts.isVacuum);
        const panVal = Math.max(-0.85, Math.min(0.85, (opts && Number.isFinite(opts.pan)) ? opts.pan : 0));
        const impactOut = this.nodes.impactBus;
        let dest = impactOut;
        let panner = null;
        if (typeof ctx.createStereoPanner === 'function' && Math.abs(panVal) > 0.04) {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(panVal, now);
          panner.connect(impactOut);
          dest = panner;
        }

        if (tier >= 2) {
          // Tier 2: Heavy blast core hit — deep sensory flight duck + massive concussive hull slam + ear-safe muffled air hush!
          this._duckFlightForImpact(0.68, 0.55, 2.20);

          // 1. Sub-bass pressure slam (62 Hz -> 21 Hz)
          const sub = ctx.createOscillator();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(62, now);
          sub.frequency.exponentialRampToValueAtTime(21, now + 1.35);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0008, now);
          sg.gain.linearRampToValueAtTime(0.36 * amp, now + 0.014);
          sg.gain.exponentialRampToValueAtTime(0.0008, now + 1.55);
          sub.connect(sg).connect(impactOut);
          sub.start(now); sub.stop(now + 1.60);
          this._autoDisconnect(sub, sg);

          // 2. Hull compression body punch (148 Hz -> 38 Hz)
          const hull = ctx.createOscillator();
          hull.type = 'triangle';
          hull.frequency.setValueAtTime(148, now);
          hull.frequency.exponentialRampToValueAtTime(38, now + 0.72);
          const hFlt = ctx.createBiquadFilter();
          hFlt.type = 'lowpass';
          hFlt.frequency.setValueAtTime(360, now);
          hFlt.frequency.exponentialRampToValueAtTime(92, now + 0.72);
          const hg = ctx.createGain();
          hg.gain.setValueAtTime(0.0008, now);
          hg.gain.linearRampToValueAtTime(0.28 * amp, now + 0.008);
          hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.85);
          hull.connect(hFlt).connect(hg).connect(dest);
          hg.connect(this.nodes.cabinReverb);
          hull.start(now); hull.stop(now + 0.90);
          this._autoDisconnect(hull, hFlt, hg);

          // 3. Friedlander overpressure shock slap + canopy shudder
          if (this.nWaveBuf && !isVac) {
            const nw = ctx.createBufferSource();
            nw.buffer = this.nWaveBuf;
            nw.playbackRate.value = 0.62;
            const nFlt = ctx.createBiquadFilter();
            nFlt.type = 'lowpass';
            nFlt.frequency.setValueAtTime(1150, now);
            nFlt.frequency.exponentialRampToValueAtTime(140, now + 0.55);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime(0.30 * amp, now + 0.004);
            ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
            nw.connect(nFlt).connect(ng).connect(dest);
            nw.start(now); nw.stop(now + 0.66);
            this._autoDisconnect(nw, nFlt, ng);
          }
          if (this.crackleBuf) {
            const cr = ctx.createBufferSource();
            cr.buffer = this.crackleBuf;
            cr.loop = true;
            const cFlt = ctx.createBiquadFilter();
            cFlt.type = 'bandpass';
            cFlt.frequency.setValueAtTime(520, now);
            cFlt.frequency.exponentialRampToValueAtTime(180, now + 1.15);
            cFlt.Q.value = 0.85;
            const cg = ctx.createGain();
            cg.gain.setValueAtTime(0.0006, now);
            cg.gain.linearRampToValueAtTime(0.16 * amp, now + 0.025);
            cg.gain.exponentialRampToValueAtTime(0.0006, now + 1.25);
            cr.connect(cFlt).connect(cg).connect(dest);
            cg.connect(this.nodes.cabinReverb);
            cr.start(now, Math.random() * 1.4); cr.stop(now + 1.30);
            this._autoDisconnect(cr, cFlt, cg);
          }
          // 4. Warm ear-safe muffled pressure recovery breath (no harsh tinnitus tone!)
          if (this.windBuf) {
            const hus = ctx.createBufferSource();
            hus.buffer = this.windBuf;
            hus.loop = true;
            const huFlt = ctx.createBiquadFilter();
            huFlt.type = 'lowpass';
            huFlt.frequency.setValueAtTime(340, now + 0.10);
            huFlt.frequency.exponentialRampToValueAtTime(115, now + 2.35);
            const hug = ctx.createGain();
            hug.gain.setValueAtTime(0.0004, now);
            hug.gain.linearRampToValueAtTime(0.042 * amp, now + 0.24);
            hug.gain.exponentialRampToValueAtTime(0.0004, now + 2.45);
            hus.connect(huFlt).connect(hug).connect(impactOut);
            hus.start(now, Math.random() * 2.0); hus.stop(now + 2.50);
            this._autoDisconnect(hus, huFlt, hug);
          }
        } else {
          // Tier 1: Airburst / shockwave knockback — sharp pressure slap + airframe groan + rattle!
          this._duckFlightForImpact(0.16 + amp * 0.22, 0.08, 0.35);

          if (this.nWaveBuf) {
            const nw = ctx.createBufferSource();
            nw.buffer = this.nWaveBuf;
            nw.playbackRate.value = isVac ? 0.55 : (0.95 - amp * 0.25);
            const nFlt = ctx.createBiquadFilter();
            nFlt.type = 'lowpass';
            nFlt.frequency.setValueAtTime(isVac ? 280 : (1150 + amp * 420), now);
            nFlt.frequency.exponentialRampToValueAtTime(160, now + 0.28);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0006, now);
            ng.gain.linearRampToValueAtTime((isVac ? 0.14 : 0.24) * amp, now + 0.004);
            ng.gain.exponentialRampToValueAtTime(0.0006, now + 0.32);
            nw.connect(nFlt).connect(ng).connect(dest);
            nw.start(now); nw.stop(now + 0.35);
            this._autoDisconnect(nw, nFlt, ng);
          }

          const groan = ctx.createOscillator();
          groan.type = 'triangle';
          groan.frequency.setValueAtTime(108, now);
          groan.frequency.exponentialRampToValueAtTime(34, now + 0.28);
          const gFlt = ctx.createBiquadFilter();
          gFlt.type = 'lowpass';
          gFlt.frequency.value = 260;
          const gg = ctx.createGain();
          gg.gain.setValueAtTime(0.0006, now);
          gg.gain.linearRampToValueAtTime(0.17 * amp, now + 0.012);
          gg.gain.exponentialRampToValueAtTime(0.0006, now + 0.34);
          groan.connect(gFlt).connect(gg).connect(dest);
          gg.connect(this.nodes.cabinReverb);
          groan.start(now); groan.stop(now + 0.38);
          this._autoDisconnect(groan, gFlt, gg);

          if (this.crackleBuf) {
            const cr = ctx.createBufferSource();
            cr.buffer = this.crackleBuf;
            const cFlt = ctx.createBiquadFilter();
            cFlt.type = 'bandpass';
            cFlt.frequency.value = 620;
            cFlt.Q.value = 1.1;
            const cg = ctx.createGain();
            cg.gain.setValueAtTime(0.0005, now);
            cg.gain.linearRampToValueAtTime(0.10 * amp, now + 0.015);
            cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.26);
            cr.connect(cFlt).connect(cg).connect(dest);
            cr.start(now, Math.random() * 1.6); cr.stop(now + 0.30);
            this._autoDisconnect(cr, cFlt, cg);
          }
        }
        if (panner) setTimeout(() => { try { panner.disconnect(); } catch (_) {} }, 2700);
      } catch (_) {}
    }
  }

  global.GlobaStrikeSound = {
    SoundEngine,
    SoundPresetStore,
    ENGINE_FACTORY_PRESETS,
    STRIKE_FACTORY_PRESETS,
    DEFAULT_ENGINE_TUNE,
    DEFAULT_STRIKE_TUNE,
    normalizeEngineTune,
    normalizeStrikeTune,
    computeAutoGearProfile
  };
})(typeof window !== 'undefined' ? window : globalThis);
