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

  const ENGINE_FACTORY_PRESETS = [
    { id: 'builtin:audi',        name: 'Inline-5 Sport',  builtin: true, data: { wave: 'velvet', baseHz: 48, revSpan: 42, subBass: 78,  cutoff: 380, reso: 36, drive: 48, fiveCyl: 62, fifth: 46, upper: 38, rasp: 36, turbine: 24, chords: 38, chugHz: 4.4, chugAmt: 48, lope: 46, drift: 36, idleHz: 42, idleLvl: 34, vol: 78 } },
    { id: 'builtin:podracer',    name: 'Twin-Chug',       builtin: true, data: { wave: 'hollow', baseHz: 40, revSpan: 36, subBass: 84,  cutoff: 520, reso: 76, drive: 66, fiveCyl: 28, fifth: 38, upper: 30, rasp: 64, turbine: 32, chords: 22, chugHz: 5.8, chugAmt: 92, lope: 82, drift: 44, idleHz: 36, idleLvl: 36, vol: 84 } },
    { id: 'builtin:v8',          name: 'Muscle V8',       builtin: true, data: { wave: 'warm',   baseHz: 36, revSpan: 32, subBass: 92,  cutoff: 360, reso: 48, drive: 72, fiveCyl: 14, fifth: 64, upper: 26, rasp: 56, turbine: 10, chords: 14, chugHz: 4.1, chugAmt: 76, lope: 88, drift: 48, idleHz: 34, idleLvl: 38, vol: 82 } },
    { id: 'builtin:velvet',      name: 'Velvet Sub',      builtin: true, data: { wave: 'hollow', baseHz: 34, revSpan: 24, subBass: 112, cutoff: 260, reso: 38, drive: 84, fiveCyl: 18, fifth: 44, upper: 14, rasp: 16, turbine: 12, chords: 50, chugHz: 2.6, chugAmt: 34, lope: 42, drift: 32, idleHz: 32, idleLvl: 36, vol: 80 } },
    { id: 'builtin:starship',    name: 'Starship Ion',    builtin: true, data: { wave: 'velvet', baseHz: 56, revSpan: 52, subBass: 72,  cutoff: 620, reso: 40, drive: 24, fiveCyl: 22, fifth: 74, upper: 56, rasp: 22, turbine: 78, chords: 96, chugHz: 3.0, chugAmt: 18, lope: 20, drift: 26, idleHz: 48, idleLvl: 36, vol: 76 } },
    { id: 'builtin:afterburner', name: 'Afterburner',     builtin: true, data: { wave: 'saw',    baseHz: 62, revSpan: 58, subBass: 68,  cutoff: 980, reso: 54, drive: 58, fiveCyl: 16, fifth: 45, upper: 68, rasp: 92, turbine: 90, chords: 38, chugHz: 7.4, chugAmt: 36, lope: 24, drift: 28, idleHz: 50, idleLvl: 32, vol: 78 } }
  ];

  const STRIKE_FACTORY_PRESETS = [
    { id: 'builtin:seismic',   name: 'Seismic Deep',    builtin: true, data: { subStart: 62, subEnd: 22, subLvl: 88,  bodyLvl: 86,  bodyCut: 155, crack: 24, quakeDur: 110, quakeCut: 102, quakeLvl: 88,  quakeSwell: 64, aftermathDur: 110, aftermathLvl: 90, echoes: 3, echoLvl: 76,  vol: 92 } },
    { id: 'builtin:subcannon', name: 'Sub Cannon',      builtin: true, data: { subStart: 52, subEnd: 18, subLvl: 126, bodyLvl: 72,  bodyCut: 118, crack: 12, quakeDur: 125, quakeCut: 84,  quakeLvl: 106, quakeSwell: 74, aftermathDur: 130, aftermathLvl: 112, echoes: 2, echoLvl: 62,  vol: 96 } },
    { id: 'builtin:thunder',   name: 'Thunderclap',     builtin: true, data: { subStart: 68, subEnd: 24, subLvl: 80,  bodyLvl: 112, bodyCut: 235, crack: 42, quakeDur: 105, quakeCut: 144, quakeLvl: 92,  quakeSwell: 78, aftermathDur: 100, aftermathLvl: 82, echoes: 4, echoLvl: 112, vol: 92 } },
    { id: 'builtin:crack',     name: 'Sharp Fracture',  builtin: true, data: { subStart: 76, subEnd: 26, subLvl: 84,  bodyLvl: 105, bodyCut: 350, crack: 88, quakeDur: 78,  quakeCut: 168, quakeLvl: 68,  quakeSwell: 48, aftermathDur: 75,  aftermathLvl: 64, echoes: 2, echoLvl: 65,  vol: 90 } }
  ];

  const STORAGE_KEY = 'globastrike_sound_studio_v1';

  function cloneData(obj) {
    return Object.assign({}, obj);
  }

  class SoundPresetStore {
    static get STORAGE_KEY() { return STORAGE_KEY; }
    static get ENGINE_FACTORY() { return ENGINE_FACTORY_PRESETS; }
    static get STRIKE_FACTORY() { return STRIKE_FACTORY_PRESETS; }

    static defaultState() {
      return {
        version: 1,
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
        return {
          version: 1,
          activeEngineId: typeof parsed.activeEngineId === 'string' ? parsed.activeEngineId : ENGINE_FACTORY_PRESETS[0].id,
          activeStrikeId: typeof parsed.activeStrikeId === 'string' ? parsed.activeStrikeId : STRIKE_FACTORY_PRESETS[0].id,
          userEngine: Array.isArray(parsed.userEngine) ? parsed.userEngine.filter(p => p && p.id && p.name && p.data) : [],
          userStrike: Array.isArray(parsed.userStrike) ? parsed.userStrike.filter(p => p && p.id && p.name && p.data) : []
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
      return [
        ...factories.map(p => ({ id: p.id, name: p.name, builtin: true, data: cloneData(p.data) })),
        ...users.map(p => ({ id: p.id, name: p.name, builtin: false, data: cloneData(p.data) }))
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
      const entry = { id, name: (name || 'Untitled Preset').trim().slice(0, 40), builtin: false, data: cloneData(data) };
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
      if (data) item.data = cloneData(data);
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
        Object.assign(soundEngine.tune, eng.data);
        if (typeof soundEngine.applyTuneSettings === 'function') soundEngine.applyTuneSettings();
      }
      if (str && str.data && soundEngine.impactTune) {
        Object.assign(soundEngine.impactTune, str.data);
      }
    }
  }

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
      this._lastValveRollT = 0;
      this._lastValveYawT = 0;
      this._lastValvePitchT = 0;
      this._prevRollMag = 0;
      this._prevYawMag = 0;
      this._prevPitchMag = 0;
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
      this.impactTune = {
        subStart: 62,
        subEnd: 22,
        subLvl: 88,
        bodyLvl: 86,
        bodyCut: 155,
        crack: 24,
        quakeDur: 110,
        quakeCut: 102,
        quakeLvl: 88,
        quakeSwell: 64,
        aftermathDur: 110,
        aftermathLvl: 90,
        echoes: 3,
        echoLvl: 76,
        vol: 92
      };
      this.tune = {
        wave: 'velvet',
        baseHz: 48,
        revSpan: 42,
        subBass: 78,
        cutoff: 380,
        reso: 36,
        drive: 48,
        fiveCyl: 62,
        fifth: 46,
        upper: 38,
        rasp: 36,
        turbine: 24,
        chords: 38,
        chugHz: 4.4,
        chugAmt: 48,
        lope: 46,
        drift: 36,
        idleHz: 42,
        idleLvl: 34,
        vol: 78
      };
      this._shaperCurve = null;
      this._waves = null;
      this._lastWaveKey = '';
      this._lastDriveVal = -1;
    }

    _autoDisconnect(src, ...nodes) {
      if (!src) return;
      src.onended = () => {
        try {
          src.disconnect();
          for (let i = 0; i < nodes.length; i++) {
            if (nodes[i]) nodes[i].disconnect();
          }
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
          this.nodes.master.gain.setTargetAtTime(0.68, now, 0.075);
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
          if (!this._isSuspended && this.nodes) this.nodes.master.gain.setTargetAtTime(0.68, this.ctx.currentTime, 0.10);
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

        // 2. Pre-baked sparse metallic/ceramic heat-shield expansion crackle buffer (2.6s seamless equal-power loop)
        const cLen = Math.floor(sr * 2.6);
        const cBuf = ctx.createBuffer(1, cLen, sr);
        const cd = cBuf.getChannelData(0);
        const cTail = new Float32Array(fadeLen);
        let decay = 0, lp = 0;
        for (let i = 0; i < cLen + fadeLen; i++) {
          if (Math.random() < 0.00055) decay = (Math.random() < 0.5 ? 1 : -1) * (0.42 + Math.random() * 0.58);
          const raw = decay + (Math.random() * 2 - 1) * 0.012;
          lp += (raw - lp) * 0.42; // crisp damped ceramic/titanium tick
          if (i < cLen) cd[i] = lp;
          else cTail[i - cLen] = lp;
          decay *= 0.86;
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

        // 4. Transparent Mastering Bus (7.8 kHz silk air-rolloff + punch-preserving glue comp + true-peak safety limiter)
        const masterLP = ctx.createBiquadFilter();
        masterLP.type = 'lowpass';
        masterLP.frequency.value = 7800;
        masterLP.Q.value = 0.65;

        const glueComp = ctx.createDynamicsCompressor();
        glueComp.threshold.value = -6;
        glueComp.knee.value = 10;
        glueComp.ratio.value = 2.0;
        glueComp.attack.value = 0.045; // lets 4-10 Hz chug attack punch through cleanly!
        glueComp.release.value = 0.12;

        const safetyLimiter = ctx.createDynamicsCompressor();
        safetyLimiter.threshold.value = -1.5;
        safetyLimiter.knee.value = 2.0;
        safetyLimiter.ratio.value = 20.0;
        safetyLimiter.attack.value = 0.002;
        safetyLimiter.release.value = 0.065;

        const master = ctx.createGain();
        master.gain.value = 0.68;
        master.connect(masterLP).connect(glueComp).connect(safetyLimiter).connect(ctx.destination);
        cabinReverb.connect(reverbHP).connect(cabinWet).connect(master);

        // 5. Shared Cockpit Analog Drive + Hull Body Bus (Post-Shaper Resonant VCF + Post-Shaper Chug VCA!)
        const flightBus = ctx.createGain();
        flightBus.gain.value = 0.0001;

        const flightDuck = ctx.createGain();
        flightDuck.gain.value = 1.0;

        // Peak-normalized asymmetric tube/exhaust saturator (curve rebuilt by applyTuneSettings with compensated makeup gain!)
        const shaper = ctx.createWaveShaper();
        shaper.oversample = IS_MOBILE ? 'none' : '2x';
        const postDriveMakeup = ctx.createGain();
        postDriveMakeup.gain.value = 0.64;

        // Gentle 32 Hz sub-DC blocker (strips asymmetric shaper DC offset BEFORE VCF & VCA!)
        const dcBlock = ctx.createBiquadFilter();
        dcBlock.type = 'highpass';
        dcBlock.frequency.value = 32;
        dcBlock.Q.value = 0.707;

        // Sculpted cockpit exhaust EQ (74 Hz deep chest warmth + 190 Hz growl + gentle 480 Hz decongest + 3.8 kHz air ceiling)
        const bodyEQ = ctx.createBiquadFilter();
        bodyEQ.type = 'peaking';
        bodyEQ.frequency.value = 74;
        bodyEQ.Q.value = 0.85;
        bodyEQ.gain.value = 2.2;

        const growlEQ = ctx.createBiquadFilter();
        growlEQ.type = 'peaking';
        growlEQ.frequency.value = 190;
        growlEQ.Q.value = 0.90;
        growlEQ.gain.value = 1.6;

        const scoopEQ = ctx.createBiquadFilter();
        scoopEQ.type = 'peaking';
        scoopEQ.frequency.value = 480;
        scoopEQ.Q.value = 1.40;
        scoopEQ.gain.value = -1.8;

        const highCut = ctx.createBiquadFilter();
        highCut.type = 'lowpass';
        highCut.frequency.value = 3800;
        highCut.Q.value = 0.707;

        const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panner) {
          flightBus.connect(bodyEQ).connect(growlEQ).connect(scoopEQ).connect(highCut).connect(panner).connect(flightDuck).connect(master);
          flightDuck.connect(cabinReverb);
        } else {
          flightBus.connect(bodyEQ).connect(growlEQ).connect(scoopEQ).connect(highCut).connect(flightDuck).connect(master);
          flightDuck.connect(cabinReverb);
        }

        // 6. Post-Shaper Resonant Exhaust VCF + Post-Shaper Chug VCA + Wide Stereo Space Chords
        const engineMix = ctx.createGain();
        engineMix.gain.value = 1.05;

        const engineLP1 = ctx.createBiquadFilter();
        engineLP1.type = 'lowpass';
        engineLP1.frequency.value = 380;
        engineLP1.Q.value = 1.45;

        const chugVca = ctx.createGain();
        chugVca.gain.value = 0.76;
        engineMix.connect(shaper).connect(postDriveMakeup).connect(dcBlock).connect(engineLP1).connect(chugVca).connect(flightBus);

        // Clean Deep Sub-Bass Bus (bypasses WaveShaper & VCF, feeds chugVca so sub-bass breathes with cylinder strokes!)
        const subHP = ctx.createBiquadFilter();
        subHP.type = 'highpass';
        subHP.frequency.value = 28;
        subHP.Q.value = 0.707;
        const subLP = ctx.createBiquadFilter();
        subLP.type = 'lowpass';
        subLP.frequency.value = 140;
        subLP.Q.value = 0.707;
        const subBus = ctx.createGain();
        subBus.gain.value = 0.74;
        subHP.connect(subLP).connect(subBus).connect(chugVca);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        oscSub.frequency.value = 48;
        const gSub = ctx.createGain(); gSub.gain.value = 0.18;
        oscSub.connect(gSub).connect(subHP);

        const oscDeepSub = ctx.createOscillator();
        oscDeepSub.type = 'sine';
        oscDeepSub.frequency.value = 28;
        const gDeepSub = ctx.createGain(); gDeepSub.gain.value = 0.22;
        oscDeepSub.connect(gDeepSub).connect(subHP);

        // 5 Distinct Harmonic Waveforms ('sine' | 'velvet' | 'hollow' | 'warm' | 'saw')
        const waves = {
          velvet: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0, 0, 0, 0, 0]),
                new Float32Array([0, 1.0, 0.54, 0.24, 0.10, 0.04])
              ) : null,
          hollow: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
                new Float32Array([0, 1.0, 0.26, 0.76, 0.15, 0.50, 0.10, 0.32, 0.06, 0.18])
              ) : null,
          warm: ctx.createPeriodicWave
            ? ctx.createPeriodicWave(
                new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
                new Float32Array([0, 1.0, 0.78, 0.62, 0.48, 0.36, 0.26, 0.18, 0.12, 0.08, 0.05])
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
        oscFiveCyl.frequency.value = 48 * 1.25; // Audi TT RS inline-5 vocal character
        const gFiveCyl = ctx.createGain(); gFiveCyl.gain.value = 0.18;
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

        // Post-VCF Combustion Exhaust Puff / Afterburner Rasp (uses pink-white hBuf, bypasses shaper & LP1 mud, pulsed by chugLfo!)
        const gritSrc = ctx.createBufferSource();
        gritSrc.buffer = hBuf;
        gritSrc.loop = true;
        const gritFilter = ctx.createBiquadFilter();
        gritFilter.type = 'bandpass';
        gritFilter.frequency.value = 520;
        gritFilter.Q.value = 1.4;
        const gritVca = ctx.createGain();
        gritVca.gain.value = 0.06;
        gritSrc.connect(gritFilter).connect(gritVca).connect(chugVca);

        // Positive-Stroke Cosine Cam-Lobe Combustion Pulse Wave (verified bounds [-0.334, +1.000]: punchy stroke + broad valley!)
        const chugLfo = ctx.createOscillator();
        if (ctx.createPeriodicWave) {
          const camWave = ctx.createPeriodicWave(
            new Float32Array([0, 1.0, 0.55, 0.28, 0.12]),
            new Float32Array([0, 0, 0, 0, 0])
          );
          chugLfo.setPeriodicWave(camWave);
        } else {
          chugLfo.type = 'triangle';
        }
        chugLfo.frequency.value = 4.4;
        const lfoFilterGain = ctx.createGain(); lfoFilterGain.gain.value = 650; // cents on engineLP1.detune!
        const lfoAmpGain = ctx.createGain(); lfoAmpGain.gain.value = 0.24;      // real post-shaper VCA chop!
        const lfoGritGain = ctx.createGain(); lfoGritGain.gain.value = 0.05;    // pulsed tailpipe chuff!
        const lfoPitchGain = ctx.createGain(); lfoPitchGain.gain.value = 14.0;  // crisp piston ignition punch!
        chugLfo.connect(lfoFilterGain).connect(engineLP1.detune);
        chugLfo.connect(lfoAmpGain).connect(chugVca.gain);
        chugLfo.connect(lfoGritGain).connect(gritVca.gain);
        chugLfo.connect(lfoPitchGain).connect(oscRoot.detune);
        lfoPitchGain.connect(oscDetune.detune);
        lfoPitchGain.connect(oscFiveCyl.detune);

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

        // Organic Non-Repeating Micro-Drift LFO (0.47 Hz: gentle alive breath without blurring rhythmic lock!)
        const driftLfo = ctx.createOscillator();
        driftLfo.type = 'sine';
        driftLfo.frequency.value = 0.47;
        const driftChugGain = ctx.createGain(); driftChugGain.gain.value = 0.16;
        const driftDetuneGain = ctx.createGain(); driftDetuneGain.gain.value = 2.2;
        const driftFiltGain = ctx.createGain(); driftFiltGain.gain.value = 95.0; // cents on engineLP1.detune!
        driftLfo.connect(driftChugGain).connect(chugLfo.frequency);
        driftLfo.connect(driftDetuneGain).connect(oscDetune.detune);
        driftLfo.connect(driftFiltGain).connect(engineLP1.detune);

        // Tunable Turbine / Ion Drive Spool Overtone (routed post-shaper into flightBus -> blooms cleanly across Gears 1-5!)
        const strainOsc = ctx.createOscillator();
        strainOsc.type = 'triangle';
        strainOsc.frequency.value = 180;
        const strainLP = ctx.createBiquadFilter();
        strainLP.type = 'bandpass';
        strainLP.frequency.value = 260;
        strainLP.Q.value = 2.2;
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

        // Sparse Metallic Reentry Hull Thermal Crackle (routed direct to master + cabinReverb so titanium pops shimmer past highCut!)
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
        burbleLP.connect(burbleVca).connect(flightBus); // post-VCF so 320-850 Hz overrun pops stay crisp!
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
        oscExoticHi.start();
        oscChordA.start(); oscChordB.start(); gritSrc.start();
        chugLfo.start(); lopeLfo.start(); driftLfo.start(); strainOsc.start(); airSrc.start(); crackleSrc.start();
        warpOsc1.start(); warpOsc2.start();
        intakeOsc.start(); intakeAirSrc.start();
        burbleSrc.start(); burbleOsc.start(); burbleLfo.start(); brakeSrc.start();
        rollJetSrc.start(); rollBodySrc.start();
        yawJetSrc.start(); yawBodySrc.start();
        pitchSubOsc.start(); pitchAirSrc.start();

        this.nodes = {
          master, safetyLimiter, cabinReverb, reverbHP, flightBus, flightDuck, shaper, postDriveMakeup, dcBlock, panner,
          subLP, subBus, chordLP,
          bodyEQ, growlEQ,
          engineMix, engineLP1, chugVca,
          oscRoot, gRoot, oscDetune, gDetune, oscFiveCyl, gFiveCyl, oscFifth, gFifth, oscSub, gSub, oscDeepSub, gDeepSub,
          oscExoticHi, gExoticHi,
          oscChordA, oscChordB, gChordA, gChordB,
          gritFilter, gritVca, lfoGritGain,
          chugLfo, lfoFilterGain, lfoAmpGain, lfoPitchGain,
          lopeLfo, lopeFmGain, lopeFilterGain, lopeAmpGain,
          driftLfo, driftChugGain, driftDetuneGain, driftFiltGain,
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
        this.applyTuneSettings();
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
        n.crackleGain.gain.setTargetAtTime(0.0001, now, 0.08);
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

    applyTuneSettings() {
      if (!this.nodes || !this.ctx) return;
      const n = this.nodes;
      const t = this.tune;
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
        const k = 1.0 + d * 6.5;
        const asym = d * 0.28;
        const norm = Math.tanh(k) || 1.0;
        const curve = new Float32Array(513);
        const mid = 256;
        for (let i = 0; i < 513; i++) {
          const x = (i - mid) / mid;
          curve[i] = Math.tanh(x * k + x * x * asym) / norm;
        }
        const c0 = curve[mid];
        for (let i = 0; i < 513; i++) curve[i] -= c0;
        n.shaper.curve = curve;
        this._shaperCurve = curve;
        if (n.postDriveMakeup) {
          n.postDriveMakeup.gain.setTargetAtTime(0.80 / (1.0 + d * 0.62), this.ctx.currentTime, 0.03);
        }
      }
      // Force immediate synth update on next tick so Sound Lab drags respond with zero lag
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

        // Glued DSG / starship gear-shift with brief 55ms torque-cut & unified exhaust burble!
        if (gear !== this.prevGear && now - this.lastShiftT > 0.18 && (gear > 0 || this.prevGear > 0)) {
          const dir = gear > this.prevGear ? 1 : -1;
          this.triggerGearShift(dir, inAtmo);
          this.shiftEnv = dir > 0 ? -0.16 : 0.14;
          this.shiftCut = dir > 0 ? 0.44 : 0.22;
          this.lastShiftT = now;
        }
        this.prevGear = gear;
        this.shiftEnv *= Math.exp(-effDt * 6.5);
        this.shiftCut *= Math.exp(-effDt * 16.0);

        // Subtle dual-regime shockwave boom on upshifting into Gears 2..5 (or speed-tier escalation) with downward hysteresis!
        const speedTier = st.gear !== undefined ? Math.max(0, gear - 1) : (spd >= 2 ? Math.floor(logSpd / 5.0) : 0);
        if (speedTier > this.prevSpeedTier) {
          if (now - this.lastBoomT > 0.32) {
            this.playSpeedShockBoom(speedTier, inAtmo, bodyKind);
            this.lastBoomT = now;
          }
          this.prevSpeedTier = speedTier;
        } else if (speedTier < this.prevSpeedTier) {
          this.prevSpeedTier = speedTier;
        }

        // Signed Per-Maneuver Envelopes (+ Sound Lab Rev-Blip hold & overrun release!)
        if (this.revBlip > 0.002) {
          this.revRelease = 0;
        } else if (this.revRelease > 0.002) {
          this.revRelease *= Math.exp(-effDt * 2.6);
        } else {
          this.revRelease = 0;
        }
        const revHold = Math.max(0, Math.min(1, this.revBlip || 0));
        if (revHold > 0.01) rpm = Math.max(rpm, 0.25 + revHold * 0.72);
        const thCmd = Math.max(-1, Math.min(1, throttleDelta + accelNorm * 0.45 - this.shiftEnv * 1.6 + revHold * 0.85 - this.revRelease * 0.80));
        const thUp = Math.max(0, thCmd);
        const thDown = (spd > 2 || throttleDelta < -0.15 || this.revRelease > 0.08) ? Math.max(0, -thCmd) : 0;
        const rollMag = Math.min(1.0, Math.abs(rollRate) / 1.85);
        const yawMag  = Math.min(1.0, Math.abs(yawRate) / 1.15);
        const pitchUp   = Math.min(1.0, Math.max(0, pitchRate / 1.25));
        const pitchDown = Math.min(1.0, Math.max(0, -pitchRate / 1.25));

        // Progressive sporty intensity curve across speed regimes (keeps building as you rev up!)
        const speedIntensity = Math.min(1.0, Math.max(0, (logSpd - 2.0) / 14.0));

        // Live Engine Sound Lab Parameters + Clean Neutral Basic Hum -> Full Visceral Chug & Purr in Gear!
        const tn = this.tune;
        const isNeutral = (gear <= 0 && spd < 2.2 && (st.takeoffSpool || 0) < 0.02 && revHold < 0.02 && this.revRelease < 0.05);
        const activeMix = isNeutral ? 0.0 : Math.min(1.0, (gear > 0 ? 1.0 : 0.0) * 0.90 + Math.min(1.0, spd / 24.0) + (st.takeoffSpool || 0) + revHold * 0.95 + this.revRelease * 0.55);
        const idleOnly = 1.0 - activeMix;

        const gearBase = tn.baseHz + gear * (tn.baseHz * 0.135);
        const bankLoad = Math.abs(st.bankRad || 0) * Math.min(1, spd / 260) * inAtmo;
        const strain = activeMix * Math.min(1.20, Math.max(0, accelNorm * 0.65) + thUp * 0.42 + bankLoad * 0.72 + turnMag * 0.34 + Math.max(0, gLoad - 1.12) * 0.20 + (st.takeoffSpool || 0) * 0.62 + speedIntensity * 0.32);
        const decelDrop = 1.0 - (thDown > 0.15 && spd > 12 ? thDown * 0.085 : 0);
        const pitchBend = (1.0 + pitchUp * 0.025 - pitchDown * 0.012) * decelDrop;
        const activeF0 = Math.max(26, (gearBase + rpm * tn.revSpan + strain * 10.5 + speedIntensity * 14) * (1 + this.shiftEnv) * pitchBend);
        const f0 = tn.idleHz * idleOnly + activeF0 * activeMix;

        // Clean Deep Sub-Bass Bus (quiet steady hum in Neutral; breathes cleanly with chugVca in Gear!)
        const subScale = tn.subBass / 100.0;
        n.subBus.gain.setTargetAtTime(0.74 * subScale * (idleOnly * 0.72 + activeMix), now, 0.055);
        n.oscSub.frequency.setTargetAtTime(f0, now, 0.040);
        n.gSub.gain.setTargetAtTime(0.18 * (idleOnly * 0.65 + activeMix), now, 0.055);
        n.oscDeepSub.frequency.setTargetAtTime(Math.max(24, f0 * 0.50), now, 0.052);
        n.gDeepSub.gain.setTargetAtTime(0.22 * (idleOnly * 0.90 + activeMix), now, 0.055);

        // Full Wave-Aware Harmonic Exhaust Bank (Root, Detune, Inline-5 1.25x, Sport Fifth 1.5x, Upper Rev 2.0x)
        n.oscRoot.frequency.setTargetAtTime(f0, now, 0.036);
        n.gRoot.gain.setTargetAtTime(0.32 * (idleOnly * 0.48 + activeMix), now, 0.055);
        n.oscDetune.frequency.setTargetAtTime(f0 * (1.0032 + strain * 0.0016 + pitchUp * 0.0016), now, 0.042);
        n.gDetune.gain.setTargetAtTime(activeMix * 0.20, now, 0.055);
        n.oscFiveCyl.frequency.setTargetAtTime(f0 * (1.25 + turnMag * 0.0018), now, 0.042);
        n.gFiveCyl.gain.setTargetAtTime(activeMix * (tn.fiveCyl / 100.0) * 0.34, now, 0.065);
        n.oscFifth.frequency.setTargetAtTime(f0 * (1.50 + turnMag * 0.002 + pitchUp * 0.0018), now, 0.042);
        n.gFifth.gain.setTargetAtTime(activeMix * (tn.fifth / 100.0) * 0.32, now, 0.065);
        n.oscExoticHi.frequency.setTargetAtTime(f0 * (2.002 + thUp * 0.003), now, 0.038);
        const upperScale = tn.upper / 100.0;
        const exoticLvl = activeMix * upperScale * (0.12 + Math.pow(rpm, 1.1) * 0.24 + thUp * 0.14);
        n.gExoticHi.gain.setTargetAtTime(Math.max(0.0001, exoticLvl), now, 0.045);

        // Wide-Stereo Glassy Space Hull Chords (1.5x/2.0x in atmo -> crystal-clear open 2.0x/3.0x octave+fifth in space!)
        const chordScale = tn.chords / 100.0;
        n.chordLP.frequency.setTargetAtTime(540 + inSpace * 910, now, 0.09);
        n.oscChordA.frequency.setTargetAtTime(f0 * (1.50 + inSpace * 0.50 + pitchDown * 0.015), now, 0.09);
        n.oscChordB.frequency.setTargetAtTime(f0 * (2.00 + inSpace * 1.00 + pitchDown * 0.015), now, 0.10);
        n.gChordA.gain.setTargetAtTime(chordScale * (idleOnly * 0.012 + activeMix * (0.045 + inSpace * 0.15 + bankLoad * 0.04)), now, 0.08);
        n.gChordB.gain.setTargetAtTime(chordScale * (idleOnly * 0.006 + activeMix * (0.030 + inSpace * 0.11 + turnMag * 0.03)), now, 0.08);

        // Sculpted Cockpit Bass & Growl EQ
        n.bodyEQ.gain.setTargetAtTime(2.2 + pitchUp * 0.7 - pitchDown * 0.5 + inSpace * 0.6, now, 0.065);
        n.growlEQ.gain.setTargetAtTime(activeMix * (1.6 + thUp * 1.2 - thDown * 0.6), now, 0.055);

        // Pre-Shaper Drive Headroom (drives WaveShaper meaningfully as Exhaust Drive rises; makeup gain keeps volume balanced!)
        const driveNorm = tn.drive / 100.0;
        n.engineMix.gain.setTargetAtTime((0.72 + driveNorm * 1.15) * (idleOnly * 0.48 + activeMix * (0.90 + rpm * 0.12 + thUp * 0.12)), now, 0.045);

        // Unmistakable Combustion Chug + Coupled Firing-Order Cam Lope (completely silent in Neutral -> bold, tactile, rhythmic in Gear!)
        const chugScale = Math.pow(tn.chugAmt / 100.0, 0.88);
        const lopeScale = tn.lope / 100.0;
        const driftScale = tn.drift / 100.0;
        const fiveCylNorm = tn.fiveCyl / 100.0;

        // Hull-conducted chug stays strong across all gears & altitudes (only softly eases in deep space & Mach 5+)
        const lowSpdChug = 0.68 + (1.0 - Math.min(1.0, spd / 4200)) * 0.32;
        const dChug = activeMix * chugScale * (1.0 - inSpace * 0.22) * lowSpdChug;
        const dLope = activeMix * lopeScale * (1.0 - inSpace * 0.26) * (1.0 - Math.min(0.35, speedIntensity * 0.45));

        const chugHz = tn.chugHz + rpm * (tn.chugHz * 0.72) + Math.min(4, gear) * 0.35;
        n.chugLfo.frequency.setTargetAtTime(chugHz, now, 0.045);
        // Lock lopeLfo to ~0.49x chugHz (V8/chopper paired DUG-a-DUG) shifting toward 0.40x (2:5 Audi inline-5 gallop)!
        const lopeHz = Math.max(0.75, chugHz * (0.492 - fiveCylNorm * 0.085));
        n.lopeLfo.frequency.setTargetAtTime(lopeHz, now, 0.065);
        n.lopeFmGain.gain.setTargetAtTime(chugHz * 0.24 * dLope, now, 0.065);
        n.driftChugGain.gain.setTargetAtTime(activeMix * chugHz * 0.085 * driftScale, now, 0.075);

        // Single Post-Shaper Resonant Exhaust VCF (modulated in CENTS via .detune -> zero blowup, up to +1.4 octave resonant glug!)
        const resoScale = (tn.reso !== undefined ? tn.reso : 36) / 100.0;
        const denseDark = isDenseWorld ? 0.88 : 1.0;
        const activeCut = tn.cutoff * (0.76 + rpm * 0.58 + strain * 0.42 + thUp * 0.48 - thDown * 0.20) * (1.0 - inSpace * 0.22) * denseDark;
        // Pull base cutoff down gently as chug rises so cylinder peaks flash bright while valleys slam dark!
        const chugCutPull = 1.0 - dChug * 0.28;
        const cut1 = 135 * idleOnly + activeCut * chugCutPull * activeMix;
        const safeCut = Math.max(85, Math.min(2800, cut1));
        n.engineLP1.frequency.setTargetAtTime(safeCut, now, 0.042);
        n.engineLP1.Q.setTargetAtTime(0.75 + activeMix * (resoScale * 2.55 + dChug * 0.95 + thUp * 0.45), now, 0.050);

        n.lfoFilterGain.gain.setTargetAtTime(1650 * dChug, now, 0.042);
        n.lopeFilterGain.gain.setTargetAtTime(720 * dLope, now, 0.055);
        n.driftFiltGain.gain.setTargetAtTime(activeMix * 220 * driftScale, now, 0.075);

        // Constant-Peak Downward Post-Shaper VCA Carve (0 dB @ 0%, ~5 dB @ Audi TT, ~11 dB @ V8, ~18-21 dB @ Podracer; strictly >= 0.10!)
        const cutMul = Math.max(0.25, 1.0 - this.shiftCut);
        const aChug = 0.54 * dChug;
        const aLope = 0.20 * dLope;
        const cBase = Math.max(0.10 + 0.34 * aChug + aLope, 0.94 - 0.44 * dChug - 0.12 * dLope);
        n.chugVca.gain.setTargetAtTime(cBase * cutMul, now, 0.022);
        n.lfoAmpGain.gain.setTargetAtTime(aChug * cutMul, now, 0.036);
        n.lopeAmpGain.gain.setTargetAtTime(aLope * cutMul, now, 0.048);

        // Crisp Ignition Pitch-Bark (+14..26 cents across harmonic bank on each firing stroke!)
        n.lfoPitchGain.gain.setTargetAtTime((18.0 + dLope * 8.0) * dChug, now, 0.048);

        // Post-VCF Pink-White Exhaust Puff / Afterburner Rasp (pulsed by chugLfo directly into chugVca -> zero mud!)
        const raspScale = tn.rasp / 100.0;
        n.gritFilter.frequency.setTargetAtTime(340 + rpm * 420 + strain * 240 + (tn.cutoff / 1600) * 420, now, 0.045);
        n.gritFilter.Q.setTargetAtTime(1.2 + resoScale * 0.85, now, 0.055);
        const gritBase = activeMix * raspScale * (0.14 + rpm * 0.12 + thUp * 0.12) * (0.48 + inAtmo * 0.52);
        n.gritVca.gain.setTargetAtTime(Math.max(0.0001, gritBase), now, 0.045);
        n.lfoGritGain.gain.setTargetAtTime(Math.max(0.0001, gritBase * 0.88 * Math.min(1.0, 0.30 + dChug * 1.15)), now, 0.045);

        // Centered Stereo Turn Imaging on Main Engine Bus (±0.14 keeps sub-bass anchored!)
        if (n.panner) {
          const pan = Math.max(-0.14, Math.min(0.14, -yawRate * 0.09 + rollRate * 0.05));
          n.panner.pan.setTargetAtTime(pan, now, 0.08);
        }

        // Tunable Turbine / Ion Spool Overtone (scales cleanly with Turbine slider, RPM, Gear & Space!)
        const turbineScale = (tn.turbine !== undefined ? tn.turbine : 24) / 100.0;
        const strainFreq = f0 * (3.0 + gear * 0.58) + rpm * 165 + speedIntensity * 260 + (st.takeoffSpool || 0) * 120;
        n.strainOsc.frequency.setTargetAtTime(strainFreq, now, 0.055);
        n.strainLP.frequency.setTargetAtTime(Math.min(2800, strainFreq * 1.18), now, 0.055);
        n.strainLP.Q.setTargetAtTime(1.8 + turbineScale * 1.4, now, 0.065);
        n.strainGain.gain.setTargetAtTime(Math.max(0.0001, activeMix * Math.min(0.20, (0.04 + rpm * 0.08 + strain * 0.06 + speedIntensity * 0.05) * turbineScale * 1.35)), now, 0.060);

        // ---- 5 Distinct Per-Maneuver Signature Buses (Silent at steady cruise!) ----
        // 1. Speed Up: Sporty Intake Valve Opening & Induction / Turbo Spool Overtone
        const intakeActive = thUp > 0.015;
        const intakeOscHz = f0 * 3.0 + thUp * 165 + speedIntensity * 75;
        n.intakeOsc.frequency.setTargetAtTime(intakeOscHz, now, 0.045);
        n.intakeFilt.frequency.setTargetAtTime(380 + thUp * 640 + speedIntensity * 240, now, 0.045);
        n.intakeGain.gain.setTargetAtTime(intakeActive ? Math.min(0.075, thUp * 0.065 * (0.50 + inAtmo * 0.50)) : 0.0001, now, 0.045);
        n.intakeAirFilt.frequency.setTargetAtTime(960 + thUp * 1150, now, 0.050);
        n.intakeAirGain.gain.setTargetAtTime(intakeActive ? Math.min(0.048, thUp * 0.042 * inAtmo) : 0.0001, now, 0.050);

        // 2. Speed Down / Rev Release: Crisp Post-VCF Supercar Overrun Burble/Crackle (13-23 Hz) + Retro-Brake Sigh
        const decelActive = (thDown > 0.10 && spd > 6) || this.revRelease > 0.08;
        const decelAmt = Math.max(thDown, this.revRelease);
        n.burbleOsc.frequency.setTargetAtTime(Math.max(34, f0 * 0.94), now, 0.045);
        n.burbleLP.frequency.setTargetAtTime(420 + decelAmt * 420, now, 0.045);
        n.burbleLfo.frequency.setTargetAtTime(15.5 + decelAmt * 5.0, now, 0.050);
        const burbleBase = decelActive ? Math.min(0.14, decelAmt * 0.125 * (0.52 + inAtmo * 0.48)) : 0.0001;
        n.burbleVca.gain.setTargetAtTime(burbleBase, now, 0.036);
        n.burbleLfoGain.gain.setTargetAtTime(decelActive ? burbleBase * 0.68 : 0.0001, now, 0.036);
        n.brakeFilt.frequency.setTargetAtTime(540 - thDown * 220, now, 0.055);
        n.brakeFilt.Q.setTargetAtTime(1.1 + inSpace * 1.5, now, 0.065);
        n.brakeGain.gain.setTargetAtTime(thDown > 0.02 && spd > 2 ? Math.min(0.072, thDown * 0.064 * (0.40 + inAtmo * 0.60)) : 0.0001, now, 0.050);

        // Hull-Conducted Solenoid Valve Thump on RCS Axis Onset Edges (independent per-axis debounce so multi-axis turns never drop!)
        const pitchMag = Math.max(pitchUp, pitchDown);
        if (rollMag > 0.14 && this._prevRollMag <= 0.06) {
          this.triggerRcsValve(Math.max(-0.72, Math.min(0.72, rollRate * 0.45)), 0.85, 'roll');
        }
        if (yawMag > 0.14 && this._prevYawMag <= 0.06) {
          this.triggerRcsValve(Math.max(-0.48, Math.min(0.48, -yawRate * 0.40)), 0.72, 'yaw');
        }
        if (pitchMag > 0.16 && this._prevPitchMag <= 0.06) {
          this.triggerRcsValve(0, 0.65, 'pitch');
        }
        this._prevRollMag = rollMag;
        this._prevYawMag = yawMag;
        this._prevPitchMag = pitchMag;

        // 3. Stereo Cold-Gas Roll Jets (Crisp 2.6-3.9 kHz Pressurized Nozzle Hiss + Pneumatic Body, ±0.72 Stereo!)
        const rollActive = rollMag > 0.015;
        n.rollBP.frequency.setTargetAtTime(2650 + rollMag * 1250, now, 0.036);
        n.rollBP.Q.setTargetAtTime(1.75 + inSpace * 0.45, now, 0.055);
        n.rollGain.gain.setTargetAtTime(rollActive ? Math.min(0.115, rollMag * 0.11) : 0.0001, now, 0.032);
        if (n.rollPanner) {
          const rollPan = Math.max(-0.72, Math.min(0.72, rollRate * 0.44));
          n.rollPanner.pan.setTargetAtTime(rollPan, now, 0.038);
        }

        // 4. Stereo Hollow-Duct RCS Yaw Thrusters (Distinct 900-1450 Hz Duct + 140 Hz Chassis Thud, ±0.48 Stereo!)
        const yawActive = yawMag > 0.015;
        n.yawVaneBP.frequency.setTargetAtTime(920 + yawMag * 520, now, 0.042);
        n.yawLP.frequency.setTargetAtTime(140 + yawMag * 75, now, 0.045);
        n.yawGain.gain.setTargetAtTime(yawActive ? Math.min(0.092, yawMag * 0.086) : 0.0001, now, 0.035);
        if (n.yawPanner) {
          const yawPan = Math.max(-0.48, Math.min(0.48, -yawRate * 0.42));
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

        // Sparse Metallic Reentry Hull Crackle (reentry heat + Venus 737K ambient tick + Sun magnetic crackle bed!)
        const ambientHeat = isStar
          ? Math.max(heat, 0.42 + inAtmo * 0.35)
          : (baseTempK >= 650 && inAtmo > 0.15 ? Math.max(heat, 0.14 * inAtmo) : heat);
        const heatLvl = ambientHeat > 0.03 ? Math.min(0.20, Math.pow(ambientHeat, 0.85) * 0.17) : 0.0001;
        n.crackleFilter.frequency.setTargetAtTime((isStar ? 1400 : 1950) + ambientHeat * 1450, now, 0.09);
        n.crackleGain.gain.setTargetAtTime(heatLvl, now, 0.09);

        // Balanced Master Flight Mix (quiet basic Neutral idle hum -> full live volume in Gear, scaled by Engine Volume slider!)
        const volScale = tn.vol / 75.0;
        const idleGain = Math.max(0.0001, (tn.idleLvl / 100.0) * 0.85);
        const activeGain = 0.66 + inAtmo * 0.08 + strain * 0.10 + speedIntensity * 0.08;
        const busTarget = Math.min(1.25, (idleOnly * idleGain + activeMix * activeGain) * volScale);
        n.flightBus.gain.setTargetAtTime(Math.max(0.0001, busTarget), now, 0.08);
      } catch (_) {}
    }

    // Dual-Regime Speed Barrier Boom every 5 doublings (32, 1024, 32768, 1M, 33M mph!):
    // Atmosphere -> deep N-wave double-thunk + deep pressurized rush hiss | Vacuum -> hull-conducted magnetic/warp pulse
    playSpeedShockBoom(tier = 1, inAtmo = 1.0, bodyKind = 'terrestrial') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const depth = Math.min(1.0, 0.58 + Math.min(6, tier) * 0.085);
        const startHz = Math.max(38, 74 - tier * 4);

        if (inAtmo > 0.25) {
          // 1. Deep Atmospheric N-Wave Double-Thunk (0 ms heavy primary + 72 ms trailing pressure wave + chest-felt 108->34 Hz punch!)
          const osc1 = ctx.createOscillator();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(startHz, now);
          osc1.frequency.exponentialRampToValueAtTime(21, now + 0.34);
          const g1 = ctx.createGain();
          g1.gain.setValueAtTime(0.0008, now);
          g1.gain.linearRampToValueAtTime(0.195 * depth, now + 0.016);
          g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.40);
          osc1.connect(g1).connect(this.nodes.master);
          g1.connect(this.nodes.cabinReverb);
          osc1.start(now); osc1.stop(now + 0.42);
          this._autoDisconnect(osc1, g1);

          const p1 = ctx.createOscillator();
          p1.type = 'triangle';
          p1.frequency.setValueAtTime(108, now);
          p1.frequency.exponentialRampToValueAtTime(34, now + 0.26);
          const pFlt = ctx.createBiquadFilter();
          pFlt.type = 'lowpass';
          pFlt.frequency.setValueAtTime(215, now);
          pFlt.frequency.exponentialRampToValueAtTime(68, now + 0.26);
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
          osc2.frequency.exponentialRampToValueAtTime(19, t2 + 0.32);
          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.0008, t2);
          g2.gain.linearRampToValueAtTime(0.135 * depth, t2 + 0.020);
          g2.gain.exponentialRampToValueAtTime(0.0008, t2 + 0.36);
          osc2.connect(g2).connect(this.nodes.master);
          g2.connect(this.nodes.cabinReverb);
          osc2.start(t2); osc2.stop(t2 + 0.38);
          this._autoDisconnect(osc2, g2);

          if (this.noiseBuf) {
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const flt = ctx.createBiquadFilter();
            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(bodyKind === 'gas' || bodyKind === 'ice' ? 165 : 210, now);
            flt.frequency.exponentialRampToValueAtTime(42, now + 0.42);
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0008, now);
            ng.gain.linearRampToValueAtTime(0.145 * depth * inAtmo, now + 0.024);
            ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);
            src.connect(flt).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            src.start(now); src.stop(now + 0.48);
            this._autoDisconnect(src, flt, ng);
          }

          // Deep warm aerodynamic pressure-dump hiss (low-mid rush, never shrill!)
          if (this.hissBuf) {
            const hSrc = ctx.createBufferSource();
            hSrc.buffer = this.hissBuf;
            const hFlt = ctx.createBiquadFilter();
            hFlt.type = 'bandpass';
            hFlt.frequency.setValueAtTime(820, now);
            hFlt.frequency.exponentialRampToValueAtTime(210, now + 0.56);
            hFlt.Q.value = 0.92;
            const hg = ctx.createGain();
            hg.gain.setValueAtTime(0.0005, now);
            hg.gain.linearRampToValueAtTime(0.095 * depth * inAtmo, now + 0.036);
            hg.gain.exponentialRampToValueAtTime(0.0004, now + 0.60);
            hSrc.connect(hFlt).connect(hg).connect(this.nodes.master);
            hg.connect(this.nodes.cabinReverb);
            hSrc.start(now); hSrc.stop(now + 0.62);
            this._autoDisconnect(hSrc, hFlt, hg);
          }
        } else {
          // 2. Vacuum / Deep-Space Hull-Conducted Magnetic / Warp Field Thunk
          const oscA = ctx.createOscillator();
          oscA.type = 'triangle';
          oscA.frequency.setValueAtTime(44, now);
          oscA.frequency.exponentialRampToValueAtTime(60, now + 0.07);
          oscA.frequency.exponentialRampToValueAtTime(23, now + 0.44);
          const gA = ctx.createGain();
          gA.gain.setValueAtTime(0.0008, now);
          gA.gain.linearRampToValueAtTime(0.165 * depth, now + 0.026);
          gA.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);
          oscA.connect(gA).connect(this.nodes.master);
          gA.connect(this.nodes.cabinReverb);
          oscA.start(now); oscA.stop(now + 0.50);
          this._autoDisconnect(oscA, gA);

          const oscB = ctx.createOscillator();
          oscB.type = 'sine';
          oscB.frequency.setValueAtTime(62, now);
          oscB.frequency.exponentialRampToValueAtTime(86, now + 0.08);
          oscB.frequency.exponentialRampToValueAtTime(32, now + 0.44);
          const gB = ctx.createGain();
          gB.gain.setValueAtTime(0.0008, now);
          gB.gain.linearRampToValueAtTime(0.105 * depth, now + 0.032);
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
            sSrc.start(now); sSrc.stop(now + 0.50);
            this._autoDisconnect(sSrc, sFlt, sg);
          }
        }
      } catch (_) {}
    }

    // Glued Heavy Starship / Mechanical Gear-Shift (deep chest thunk + deeper pneumatic wastegate hiss!)
    triggerGearShift(dir, inAtmo) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const bodyScale = 0.42 + inAtmo * 0.58;

        // 1. Deep sub-bass mechanical engagement thunk (heavy chest punch on both upshift & downshift!)
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(dir > 0 ? 82 : 66, now);
        sub.frequency.exponentialRampToValueAtTime(dir > 0 ? 30 : 24, now + 0.16);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.001, now);
        sg.gain.linearRampToValueAtTime(0.175 * bodyScale, now + 0.010);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
        sub.connect(sg).connect(this.nodes.master);
        sg.connect(this.nodes.cabinReverb);
        sub.start(now); sub.stop(now + 0.21);
        this._autoDisconnect(sub, sg);

        // 2. Crisp 22ms metallic dog-box / bulkhead latch click (adds mechanical definition on all speakers!)
        const pop = ctx.createOscillator();
        pop.type = 'triangle';
        pop.frequency.setValueAtTime(dir > 0 ? 1150 : 840, now);
        pop.frequency.exponentialRampToValueAtTime(dir > 0 ? 380 : 260, now + 0.024);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.linearRampToValueAtTime(0.055 * bodyScale, now + 0.003);
        pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
        pop.connect(pg).connect(this.nodes.master);
        pg.connect(this.nodes.cabinReverb);
        pop.start(now); pop.stop(now + 0.04);
        this._autoDisconnect(pop, pg);

        // 3. Pressurized pneumatic blow-off / wastegate hiss (pink-white hissBuf bypassing scoopEQ!)
        if (this.hissBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.hissBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.setValueAtTime(dir > 0 ? 1650 : 920, now);
          flt.frequency.exponentialRampToValueAtTime(dir > 0 ? 540 : 310, now + 0.22);
          flt.Q.value = 1.35;
          const g = ctx.createGain();
          const hissGain = (dir > 0 ? 0.082 : 0.068) * (0.38 + inAtmo * 0.62);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(hissGain, now + 0.016);
          g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
          src.connect(flt).connect(g).connect(this.nodes.master);
          g.connect(this.nodes.cabinReverb);
          src.start(now); src.stop(now + 0.26);
          this._autoDisconnect(src, flt, g);
        }
      } catch (_) {}
    }

    // Tactile deep pneumatic detent thunk + low hiss on discrete +/-/W/S throttle step changes!
    playThrottleStep(dir, inAtmo = 0.8) {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (this._lastStepAudioT && now - this._lastStepAudioT < 0.085) return;
        this._lastStepAudioT = now;

        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(dir > 0 ? 72 : 58, now);
        sub.frequency.exponentialRampToValueAtTime(dir > 0 ? 29 : 23, now + 0.12);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0008, now);
        sg.gain.linearRampToValueAtTime(0.115, now + 0.009);
        sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
        sub.connect(sg).connect(this.nodes.master);
        sub.start(now); sub.stop(now + 0.15);
        this._autoDisconnect(sub, sg);

        if (this.noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuf;
          const flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.setValueAtTime(dir > 0 ? 370 : 275, now);
          flt.frequency.exponentialRampToValueAtTime(dir > 0 ? 140 : 105, now + 0.17);
          flt.Q.value = 1.2;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0008, now);
          ng.gain.linearRampToValueAtTime(0.068 * (0.40 + inAtmo * 0.60), now + 0.016);
          ng.gain.exponentialRampToValueAtTime(0.0006, now + 0.18);
          src.connect(flt).connect(ng).connect(this.nodes.flightBus);
          src.start(now); src.stop(now + 0.20);
          this._autoDisconnect(src, flt, ng);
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

    // Crisp hull-conducted RCS solenoid valve thump + 45ms pressurized burst on roll/yaw/pitch onset (per-axis debounce!)
    triggerRcsValve(pan = 0, amp = 0.75, axis = 'roll') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        const timerKey = axis === 'yaw' ? '_lastValveYawT' : (axis === 'pitch' ? '_lastValvePitchT' : '_lastValveRollT');
        if (now - (this[timerKey] || 0) < 0.095) return;
        this[timerKey] = now;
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

    // Subtle, sci-fi, slightly organic UI clicks, pops, toggles & slider micro-detents (zero-GC, organic ±5% pitch variation!)
    playUiSound(kind = 'click') {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running') return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (kind === 'tick') {
          if (now - this._lastSliderTickT < 0.068) return;
          this._lastSliderTickT = now;
        } else {
          if (now - this._lastUiSfxT < 0.028) return;
          this._lastUiSfxT = now;
        }
        const jitter = 0.95 + Math.random() * 0.10; // organic imperfection so taps never feel robotic!
        const dest = this.nodes.master;

        if (kind === 'tick') {
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(590 * jitter, now);
          o.frequency.exponentialRampToValueAtTime(410 * jitter, now + 0.010);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0005, now);
          g.gain.linearRampToValueAtTime(0.016, now + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0005, now + 0.013);
          o.connect(g).connect(dest);
          o.start(now); o.stop(now + 0.016);
          this._autoDisconnect(o, g);
          return;
        }

        if (kind === 'confirm') {
          // Warm organic glass-chime pop + soft low tactile thump
          const o1 = ctx.createOscillator();
          o1.type = 'sine';
          o1.frequency.setValueAtTime(340 * jitter, now);
          o1.frequency.exponentialRampToValueAtTime(520 * jitter, now + 0.048);
          const g1 = ctx.createGain();
          g1.gain.setValueAtTime(0.0005, now);
          g1.gain.linearRampToValueAtTime(0.044, now + 0.006);
          g1.gain.exponentialRampToValueAtTime(0.0005, now + 0.085);
          o1.connect(g1).connect(dest);
          g1.connect(this.nodes.cabinReverb);
          o1.start(now); o1.stop(now + 0.095);
          this._autoDisconnect(o1, g1);

          const th = ctx.createOscillator();
          th.type = 'sine';
          th.frequency.setValueAtTime(112 * jitter, now);
          th.frequency.exponentialRampToValueAtTime(56, now + 0.042);
          const tg = ctx.createGain();
          tg.gain.setValueAtTime(0.0005, now);
          tg.gain.linearRampToValueAtTime(0.042, now + 0.004);
          tg.gain.exponentialRampToValueAtTime(0.0005, now + 0.052);
          th.connect(tg).connect(dest);
          th.start(now); th.stop(now + 0.058);
          this._autoDisconnect(th, tg);
          return;
        }

        if (kind === 'cancel') {
          // Soft descending hollow ceramic-wood tap
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.setValueAtTime(415 * jitter, now);
          o.frequency.exponentialRampToValueAtTime(225 * jitter, now + 0.024);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 920;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0005, now);
          g.gain.linearRampToValueAtTime(0.032, now + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0005, now + 0.032);
          o.connect(lp).connect(g).connect(dest);
          o.start(now); o.stop(now + 0.038);
          this._autoDisconnect(o, lp, g);
          return;
        }

        if (kind === 'toggleOn' || kind === 'toggleOff') {
          // Subtle magnetic glass switch detent (warm rise ON / gentle settle OFF)
          const isOn = kind === 'toggleOn';
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime((isOn ? 385 : 510) * jitter, now);
          o.frequency.exponentialRampToValueAtTime((isOn ? 595 : 335) * jitter, now + 0.028);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0005, now);
          g.gain.linearRampToValueAtTime(0.036, now + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0005, now + 0.038);
          o.connect(g).connect(dest);
          g.connect(this.nodes.cabinReverb);
          o.start(now); o.stop(now + 0.044);
          this._autoDisconnect(o, g);
          return;
        }

        // Default 'click': organic-glass micro-pop + tiny warm wooden-ceramic transient
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(485 * jitter, now);
        o.frequency.exponentialRampToValueAtTime(275 * jitter, now + 0.017);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, now);
        g.gain.linearRampToValueAtTime(0.034, now + 0.0025);
        g.gain.exponentialRampToValueAtTime(0.0005, now + 0.024);
        o.connect(g).connect(dest);
        o.start(now); o.stop(now + 0.028);
        this._autoDisconnect(o, g);

        if (this.hissBuf) {
          const ns = ctx.createBufferSource();
          ns.buffer = this.hissBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1750 * jitter;
          bp.Q.value = 2.4;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0004, now);
          ng.gain.linearRampToValueAtTime(0.016, now + 0.0015);
          ng.gain.exponentialRampToValueAtTime(0.0004, now + 0.011);
          ns.connect(bp).connect(ng).connect(dest);
          ns.start(now); ns.stop(now + 0.015);
          this._autoDisconnect(ns, bp, ng);
        }
      } catch (_) {}
    }

    // Deep Cinema Planetary Impact + Undulating Earthquake & Distant-Fireworks Acoustics (live-tunable via impactTune!)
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
        const vacScale = isVacuum ? 0.70 : 1.0;

        const it = this.impactTune;
        const masterScale = (it.vol / 90.0) * distScale * vacScale;
        const subScale    = it.subLvl / 85.0;
        const bodyScale   = it.bodyLvl / 85.0;
        const crackScale  = it.crack / 100.0;
        const quakeScale  = it.quakeLvl / 85.0;
        const swellScale  = it.quakeSwell / 60.0;
        const echoScale   = it.echoLvl / 75.0;
        const aftDurMul   = (it.aftermathDur !== undefined ? it.aftermathDur : 110) / 100.0;
        const aftLvlScale = (it.aftermathLvl !== undefined ? it.aftermathLvl : 90) / 85.0;

        // Continuous energy scale [0 = small meteorite .. 1 = planetary cataclysm]
        const eNorm = Math.max(0, Math.min(1, (logE - 7.5) / 17.5));
        const boomDur  = 0.95 + eNorm * 1.85;
        const quakeDur = Math.min(16.0, Math.max(1.4, (3.2 + Math.pow(eNorm, 0.85) * 11.8) * (it.quakeDur / 100.0)));
        const aftermathDur = Math.min(26.0, Math.max(4.5, (7.5 + Math.pow(eNorm, 0.72) * 14.5) * aftDurMul));
        const atk = 0.020 + eNorm * 0.036;
        if (eNorm > 0.15) this._duckFlightForImpact(0.16 + eNorm * 0.18, 0.10 + eNorm * 0.10, 0.35 + eNorm * 0.30);

        // Layer 1: Deep Distant-Fireworks Sub-Bass Pressure Boom (pure sine pitch drop, zero synth chirp!)
        if (subScale > 0.01) {
          const sub = ctx.createOscillator();
          sub.type = 'sine';
          const fStart = Math.max(24, it.subStart - eNorm * (it.subStart * 0.32));
          const fEnd = Math.max(14, Math.min(fStart - 4, it.subEnd - eNorm * 5));
          sub.frequency.setValueAtTime(fStart, now);
          sub.frequency.exponentialRampToValueAtTime(fEnd, now + boomDur * 0.90);
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.0005, now);
          sg.gain.linearRampToValueAtTime((0.14 + eNorm * 0.15) * subScale * masterScale, now + atk);
          sg.gain.exponentialRampToValueAtTime(0.0005, now + boomDur + 0.35);
          sub.connect(sg).connect(this.nodes.master);
          sg.connect(this.nodes.cabinReverb);
          sub.start(now); sub.stop(now + boomDur + 0.40);
          this._autoDisconnect(sub, sg);
        }

        // Layer 1B: Optional Organic Crust Fracture Crack / Shock Punch (tunable via Crust Crack slider!)
        if (crackScale > 0.01 && this.hissBuf) {
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = this.hissBuf;
          const cBp = ctx.createBiquadFilter();
          cBp.type = 'bandpass';
          cBp.frequency.setValueAtTime(isAirburst ? 520 : (isOcean ? 380 : 320 + crackScale * 260), now);
          cBp.frequency.exponentialRampToValueAtTime(115, now + 0.28 + eNorm * 0.25);
          cBp.Q.value = 1.15;
          const cG = ctx.createGain();
          cG.gain.setValueAtTime(0.0005, now);
          cG.gain.linearRampToValueAtTime((0.08 + eNorm * 0.11) * crackScale * masterScale, now + 0.007);
          cG.gain.exponentialRampToValueAtTime(0.0005, now + 0.30 + eNorm * 0.32);
          cSrc.connect(cBp).connect(cG).connect(this.nodes.master);
          cG.connect(this.nodes.cabinReverb);
          cSrc.start(now); cSrc.stop(now + 0.36 + eNorm * 0.34);
          this._autoDisconnect(cSrc, cBp, cG);
        }

        // Layer 2: Warm Cascaded 24 dB/oct Distant-Thunder / Shockwave Thump
        if (this.noiseBuf) {
          if (bodyScale > 0.01) {
            const nSrc = ctx.createBufferSource();
            nSrc.buffer = this.noiseBuf;
            nSrc.loop = true;
            const bCut = Math.max(60, it.bodyCut * (isVacuum ? 0.72 : (isOcean ? 0.94 : 1.0)) - eNorm * 28);
            const lp1 = ctx.createBiquadFilter();
            lp1.type = 'lowpass';
            lp1.frequency.setValueAtTime(bCut, now);
            lp1.frequency.exponentialRampToValueAtTime(34 + (1 - eNorm) * 16, now + boomDur * 1.15);
            lp1.Q.value = 0.75;
            const lp2 = ctx.createBiquadFilter();
            lp2.type = 'lowpass';
            lp2.frequency.setValueAtTime(bCut * 0.86, now);
            lp2.frequency.exponentialRampToValueAtTime(30 + (1 - eNorm) * 14, now + boomDur * 1.15);
            lp2.Q.value = 0.707;
            const ng = ctx.createGain();
            ng.gain.setValueAtTime(0.0005, now);
            ng.gain.linearRampToValueAtTime((0.16 + eNorm * 0.14) * bodyScale * masterScale, now + atk * 1.25);
            ng.gain.exponentialRampToValueAtTime(0.0005, now + boomDur * 1.25 + 0.30);
            nSrc.connect(lp1).connect(lp2).connect(ng).connect(this.nodes.master);
            ng.connect(this.nodes.cabinReverb);
            nSrc.start(now); nSrc.stop(now + boomDur * 1.25 + 0.36);
            this._autoDisconnect(nSrc, lp1, lp2, ng);
          }

          // Layer 3: Rolling Seismic Earthquake Rumble (undulating LFO-modulated sub-seismic waves!)
          if (quakeScale > 0.01) {
            const qStart = now + 0.22;
            const qEnd = now + quakeDur;
            const qSrc = ctx.createBufferSource();
            qSrc.buffer = this.noiseBuf;
            qSrc.loop = true;
            const qCut = Math.max(42, (isAirburst ? it.quakeCut * 1.12 : it.quakeCut) + eNorm * 20);
            const qLp1 = ctx.createBiquadFilter();
            qLp1.type = 'lowpass';
            qLp1.frequency.setValueAtTime(qCut, qStart);
            qLp1.frequency.exponentialRampToValueAtTime(34, qEnd);
            qLp1.Q.value = 0.85;
            const qLp2 = ctx.createBiquadFilter();
            qLp2.type = 'lowpass';
            qLp2.frequency.setValueAtTime(qCut * 0.82, qStart);
            qLp2.frequency.exponentialRampToValueAtTime(28, qEnd);
            qLp2.Q.value = 0.707;
            const qMod = ctx.createGain();
            qMod.gain.setValueAtTime(0.76, qStart);
            const lfo1 = ctx.createOscillator();
            lfo1.type = 'sine';
            lfo1.frequency.setValueAtTime(0.42 + (1 - eNorm) * 0.26, qStart);
            const lfo1G = ctx.createGain();
            lfo1G.gain.setValueAtTime(0.24 * swellScale, qStart);
            lfo1.connect(lfo1G).connect(qMod.gain);
            const lfo2 = ctx.createOscillator();
            lfo2.type = 'sine';
            lfo2.frequency.setValueAtTime(1.11 + (1 - eNorm) * 0.45, qStart);
            const lfo2G = ctx.createGain();
            lfo2G.gain.setValueAtTime(0.14 * swellScale, qStart);
            lfo2.connect(lfo2G).connect(qMod.gain);

            const qEnv = ctx.createGain();
            const qPeak = (0.095 + eNorm * 0.135) * quakeScale * masterScale * (isAirburst ? 0.78 : 1.0);
            const qPeakT = qStart + 0.45 + eNorm * 0.45;
            const qMidT = Math.min(qEnd - 0.15, qStart + Math.max(0.85, quakeDur * 0.48));
            qEnv.gain.setValueAtTime(0.0005, qStart);
            qEnv.gain.linearRampToValueAtTime(qPeak, qPeakT);
            if (qMidT > qPeakT + 0.05) qEnv.gain.exponentialRampToValueAtTime(Math.max(0.001, qPeak * 0.48), qMidT);
            qEnv.gain.exponentialRampToValueAtTime(0.0005, qEnd);

            qSrc.connect(qLp1).connect(qLp2).connect(qMod).connect(qEnv).connect(this.nodes.master);
            qEnv.connect(this.nodes.cabinReverb);
            qSrc.start(qStart); qSrc.stop(qEnd + 0.08);
            lfo1.start(qStart); lfo1.stop(qEnd + 0.08);
            lfo2.start(qStart); lfo2.stop(qEnd + 0.08);
            this._autoDisconnect(qSrc, qLp1, qLp2, qMod, qEnv, lfo1, lfo1G, lfo2, lfo2G);
          }

          // Layer 3B: Long, Low Cinematic Aftermath Seismic Rumble (deep rolling 22-72 Hz earthquake bed lasting 7-24s!)
          if (aftLvlScale > 0.01 && aftermathDur > 1.5) {
            const aStart = now + 0.35;
            const aEnd = now + aftermathDur;
            const aSrc = ctx.createBufferSource();
            aSrc.buffer = this.noiseBuf;
            aSrc.loop = true;
            const aLp1 = ctx.createBiquadFilter();
            aLp1.type = 'lowpass';
            aLp1.frequency.setValueAtTime(64 + eNorm * 18, aStart);
            aLp1.frequency.exponentialRampToValueAtTime(28, aEnd);
            aLp1.Q.value = 0.95;
            const aLp2 = ctx.createBiquadFilter();
            aLp2.type = 'lowpass';
            aLp2.frequency.setValueAtTime(52 + eNorm * 14, aStart);
            aLp2.frequency.exponentialRampToValueAtTime(24, aEnd);
            aLp2.Q.value = 0.707;
            // Slow organic dual-LFO seismic breathing so the long tail rolls like real aftershocks (never static!)
            const aMod = ctx.createGain();
            aMod.gain.setValueAtTime(0.74, aStart);
            const aLfo1 = ctx.createOscillator();
            aLfo1.type = 'sine';
            aLfo1.frequency.setValueAtTime(0.18 + (1 - eNorm) * 0.10, aStart);
            const aLfo1G = ctx.createGain();
            aLfo1G.gain.setValueAtTime(0.24 * Math.min(1.4, swellScale), aStart);
            aLfo1.connect(aLfo1G).connect(aMod.gain);
            const aLfo2 = ctx.createOscillator();
            aLfo2.type = 'sine';
            aLfo2.frequency.setValueAtTime(0.47 + (1 - eNorm) * 0.18, aStart);
            const aLfo2G = ctx.createGain();
            aLfo2G.gain.setValueAtTime(0.15 * Math.min(1.4, swellScale), aStart);
            aLfo2.connect(aLfo2G).connect(aMod.gain);

            const aEnv = ctx.createGain();
            const aPeak = (0.085 + eNorm * 0.115) * aftLvlScale * masterScale * (isAirburst ? 0.65 : 1.0);
            const aRiseT = aStart + 0.95 + eNorm * 0.85;
            const aHoldT = aStart + Math.max(2.2, aftermathDur * 0.56);
            aEnv.gain.setValueAtTime(0.0005, aStart);
            aEnv.gain.linearRampToValueAtTime(aPeak, aRiseT);
            if (aHoldT > aRiseT + 0.1) aEnv.gain.exponentialRampToValueAtTime(Math.max(0.001, aPeak * 0.58), aHoldT);
            aEnv.gain.exponentialRampToValueAtTime(0.0004, aEnd);

            aSrc.connect(aLp1).connect(aLp2).connect(aMod).connect(aEnv).connect(this.nodes.master);
            aEnv.connect(this.nodes.cabinReverb);
            aSrc.start(aStart); aSrc.stop(aEnd + 0.10);
            aLfo1.start(aStart); aLfo1.stop(aEnd + 0.10);
            aLfo2.start(aStart); aLfo2.stop(aEnd + 0.10);
            this._autoDisconnect(aSrc, aLp1, aLp2, aMod, aEnv, aLfo1, aLfo1G, aLfo2, aLfo2G);

            // Deep felt sub-harmonic tectonic hum (28 Hz -> 18 Hz) riding softly underneath the aftermath bed
            const tOsc = ctx.createOscillator();
            tOsc.type = 'sine';
            tOsc.frequency.setValueAtTime(31 - eNorm * 5, aStart);
            tOsc.frequency.exponentialRampToValueAtTime(18, aEnd);
            const tEnv = ctx.createGain();
            const tPeak = (0.042 + eNorm * 0.055) * aftLvlScale * masterScale * (isAirburst ? 0.50 : 1.0);
            tEnv.gain.setValueAtTime(0.0004, aStart);
            tEnv.gain.linearRampToValueAtTime(tPeak, aRiseT);
            if (aHoldT > aRiseT + 0.1) tEnv.gain.exponentialRampToValueAtTime(Math.max(0.0008, tPeak * 0.52), aHoldT);
            tEnv.gain.exponentialRampToValueAtTime(0.0003, aEnd);
            tOsc.connect(tEnv).connect(this.nodes.master);
            tOsc.start(aStart); tOsc.stop(aEnd + 0.10);
            this._autoDisconnect(tOsc, tEnv);
          }

          // Layer 4: Staggered Distant Fireworks / Mountain Thunder Echo Rolls (strictly <= quakeDur!)
          const maxEchoes = Math.max(0, Math.min(4, Math.round(it.echoes)));
          const nEchoes = Math.min(maxEchoes, eNorm > 0.65 ? maxEchoes : (eNorm > 0.25 ? Math.min(2, maxEchoes) : Math.min(1, maxEchoes)));
          if (echoScale > 0.01) {
            for (let ei = 0; ei < nEchoes; ei++) {
              const eOff = 0.75 + ei * (1.25 + eNorm * 1.45);
              const eLen = Math.min(quakeDur - eOff - 0.15, 1.35 + eNorm * 1.65);
              if (eLen < 0.45) continue;
              const tE = now + eOff;
              const eSrc = ctx.createBufferSource();
              eSrc.buffer = this.noiseBuf;
              eSrc.loop = true;
              const eLp = ctx.createBiquadFilter();
              eLp.type = 'lowpass';
              eLp.frequency.setValueAtTime(Math.max(48, (it.bodyCut * 0.80) - ei * 18), tE);
              eLp.frequency.exponentialRampToValueAtTime(36, tE + eLen);
              eLp.Q.value = 0.75;
              const eG = ctx.createGain();
              const eGain = (0.068 + eNorm * 0.055) * Math.pow(0.64, ei) * echoScale * masterScale;
              eG.gain.setValueAtTime(0.0005, tE);
              eG.gain.linearRampToValueAtTime(eGain, tE + 0.18 + ei * 0.08);
              eG.gain.exponentialRampToValueAtTime(0.0005, tE + eLen);
              eSrc.connect(eLp).connect(eG).connect(this.nodes.master);
              eG.connect(this.nodes.cabinReverb);
              eSrc.start(tE); eSrc.stop(tE + eLen + 0.06);
              this._autoDisconnect(eSrc, eLp, eG);
            }
          }
        }

        // Low-passed ocean water-column cavitation whump layered softly on oceanic impacts
        if (isOcean && logE >= 8.0 && this.hissBuf) {
          const wDur = 0.85 + Math.min(1.15, (logE - 8.0) * 0.06);
          const wSrc = ctx.createBufferSource();
          wSrc.buffer = this.hissBuf;
          const wFlt = ctx.createBiquadFilter();
          wFlt.type = 'lowpass';
          wFlt.frequency.setValueAtTime(420, now);
          wFlt.frequency.exponentialRampToValueAtTime(95, now + wDur);
          wFlt.Q.value = 0.78;
          const wg = ctx.createGain();
          wg.gain.setValueAtTime(0.0005, now);
          wg.gain.linearRampToValueAtTime(Math.min(0.14, (0.055 + (logE - 8.0) * 0.006) * distScale), now + 0.04);
          wg.gain.exponentialRampToValueAtTime(0.0005, now + wDur + 0.08);
          wSrc.connect(wFlt).connect(wg).connect(this.nodes.master);
          wg.connect(this.nodes.cabinReverb);
          wSrc.start(now); wSrc.stop(now + wDur + 0.12);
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

    // Whisper-subtle distant low sub-rumble on projectile approach (almost silent — zero harsh whoosh!)
    playWhoosh() {
      if (!this.enabled || !this.ctx || !this.nodes || this.ctx.state !== 'running' || !this.noiseBuf) return;
      try {
        const ctx = this.ctx, now = ctx.currentTime;
        if (now - this._lastWhooshT < 0.08) return;
        this._lastWhooshT = now;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(86, now);
        flt.frequency.exponentialRampToValueAtTime(38, now + 0.72);
        flt.Q.value = 0.707;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0004, now);
        g.gain.linearRampToValueAtTime(0.014, now + 0.18);
        g.gain.exponentialRampToValueAtTime(0.0004, now + 0.76);
        src.connect(flt).connect(g).connect(this.nodes.master);
        g.connect(this.nodes.cabinReverb);
        src.start(now); src.stop(now + 0.80);
        this._autoDisconnect(src, flt, g);
      } catch (_) {}
    }
  }

  global.GlobaStrikeSound = {
    SoundEngine,
    SoundPresetStore,
    ENGINE_FACTORY_PRESETS,
    STRIKE_FACTORY_PRESETS
  };
})(typeof window !== 'undefined' ? window : globalThis);
