/**
 * OpenLive2D-Lite / PseudoLive2D OSS Runtime SDK (v1.0.0)
 * Pure Data-Driven, Zero-Dependency, WebGL GPU-Accelerated 2.5D Avatar Engine
 *
 * - Zero PIXI.js / Zero Live2D Cubism Core dependencies
 * - 100% data-driven via `avatar.json` (no hardcoded character names or coordinates)
 * - Loads either lightweight JSON + WebP/PNG parts (HTTP) OR single-file JS bundles (`file://`)
 * - Single shared transparent canvas supporting 1 or multiple characters in independent slots
 * - Data-driven accessory plugins (`emotion_ear_pair`, `chest_ribbon`, `back_prop`, `head_prop`)
 * - 15 HD expressions + aliases, RMS audio lip-sync, VTuber aizuchi nods, 6 poses, Cubism-compatible `setParam`
 *
 * License: MIT
 */
(function (global, factory) {
  if (typeof module === 'object' && typeof module.exports === 'object') {
    module.exports = factory(typeof window !== 'undefined' ? window : global);
  } else {
    const api = factory(global);
    global.PseudoLive2D = api;
    global.AvatarStage = api.AvatarStage;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function joinUrl(base, rel) {
    if (!rel) return '';
    if (/^(?:https?:|data:|blob:|\/)/i.test(rel)) return rel;
    if (!base) return rel;
    return (base.endsWith('/') ? base : base + '/') + rel;
  }

  function dirOf(url) {
    if (!url) return '';
    const clean = url.split('?')[0].split('#')[0];
    const idx = clean.lastIndexOf('/');
    return idx >= 0 ? clean.slice(0, idx + 1) : '';
  }

  // =========================================================================
  // 1. EXPRESSIONS, ALIASES, PARAMETERS & SPRING PHYSICS
  // =========================================================================
  const EXPRESSIONS = {
    neutral:     { name: 'Neutral',    eye: 'live',        mouth: 'close', EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0,     Blush: 0.85, AngleZ: 0,  AngleY: 0  },
    smile:       { name: 'Smile',      eye: 'smile',       mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0.3,   Blush: 1.05, AngleZ: 4,  AngleY: 0  },
    smile_close: { name: 'Happy',      eye: 'smile_close', mouth: 'close', EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0.2,   Blush: 0.95, AngleZ: 3,  AngleY: 0  },
    wink:        { name: 'Wink',       eye: 'live',        mouth: 'open',  EyeLOpen: 1,    EyeROpen: 0,    BrowY: 0.2,   Blush: 0.98, AngleZ: 7,  AngleY: 0  },
    shy:         { name: 'Shy',        eye: 'shy',         mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: -0.2,  Blush: 1.25, AngleZ: -5, AngleY: 0  },
    surprised:   { name: 'Surprised',  eye: 'surprised',   mouth: 'expr',  EyeLOpen: 1.1,  EyeROpen: 1.1,  BrowY: 0.7,   Blush: 0.75, AngleZ: 0,  AngleY: 3  },
    jitome:      { name: 'Doubt',      eye: 'jitome',      mouth: 'close', EyeLOpen: 1,    EyeROpen: 1,    BrowY: -0.2,  Blush: 0.65, AngleZ: -4, AngleY: 0  },
    angry:       { name: 'Angry',      eye: 'angry',       mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: -0.4,  Blush: 0.92, AngleZ: -3, AngleY: 0  },
    sad:         { name: 'Sad',        eye: 'sad',         mouth: 'expr',  EyeLOpen: 0.9,  EyeROpen: 0.9,  BrowY: -0.3,  Blush: 0.80, AngleZ: -6, AngleY: -6 },
    suneru:      { name: 'Pout',       eye: 'suneru',      mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: -0.3,  Blush: 1.0,  AngleZ: -5, AngleY: 0  },
    kiss:        { name: 'Kiss 1',     eye: 'kiss',        mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0.1,   Blush: 1.18, AngleZ: 6,  AngleY: 0  },
    kiss2:       { name: 'Kiss 2',     eye: 'kiss2',       mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0.05,  Blush: 1.30, AngleZ: 5,  AngleY: 0  },
    kiss3:       { name: 'Kiss 3',     eye: 'kiss3',       mouth: 'expr',  EyeLOpen: 1,    EyeROpen: 1,    BrowY: 0.0,   Blush: 1.40, AngleZ: 7,  AngleY: 0  },
    sleep:       { name: 'Sleep',      eye: 'sleep',       mouth: 'expr',  EyeLOpen: 0,    EyeROpen: 0,    BrowY: -0.2,  Blush: 0.90, AngleZ: -8, AngleY: -8 },
    sleepy:      { name: 'Sleepy',     eye: 'live',        mouth: 'close', EyeLOpen: 0.34, EyeROpen: 0.34, BrowY: -0.25, Blush: 0.85, AngleZ: 6,  AngleY: -7 },
  };

  const EXPRESSION_ALIASES = {
    happy: 'smile', joy: 'smile_close', laugh: 'smile_close', cheerful: 'smile',
    surprise: 'surprised', shocked: 'surprised',
    doubt: 'jitome', thinking: 'jitome', confused: 'jitome', suspicious: 'jitome',
    grumpy: 'suneru', pout: 'suneru', annoyed: 'angry', mad: 'angry',
    embarrassed: 'shy', blush: 'shy',
    sleeping: 'sleep', asleep: 'sleep', tired: 'sleepy', drowsy: 'sleepy',
    cry: 'sad', sorry: 'sad', normal: 'neutral', default: 'neutral',
  };

  const HAND_ALIASES = { peace: 'v', wave: 'open', point: 'pointing', closed: 'fist' };

  function resolveExpressionKey(name) {
    if (!name) return 'neutral';
    const k = String(name).trim().toLowerCase();
    return EXPRESSIONS[k] ? k : (EXPRESSION_ALIASES[k] || 'neutral');
  }

  const PARAM_DEFAULTS = {
    AngleX: 0, AngleY: 0, AngleZ: 0,
    BodyAngleX: 0, BodyAngleZ: 0, Breath: 0.5,
    EyeLOpen: 1, EyeROpen: 1, EyeBallX: 0, EyeBallY: 0,
    BrowY: 0, Blush: 0.85,
    ArmLUpper: 0, ArmLLower: 0, ArmRUpper: 0, ArmRLower: 0,
  };

  class Spring {
    constructor(k = 120, d = 10) { this.x = 0; this.v = 0; this.k = k; this.d = d; }
    step(target, dt) {
      const f = (target - this.x) * this.k - this.v * this.d;
      this.v += f * dt;
      this.x += this.v * dt;
      return this.x;
    }
    impulse(dv) { this.v += dv; }
  }

  function createPhysRig() {
    return {
      hairBackX:   new Spring(75, 6.8),
      hairBackY:   new Spring(105, 8.8),
      backSideVL:  new Spring(62, 5.4),
      backSideVR:  new Spring(62, 5.4),
      sideHairVL:  new Spring(98, 6.8),
      sideHairVR:  new Spring(98, 6.8),
      bangsX:      new Spring(82, 5.4),
      bangsY:      new Spring(98, 6.2),
      ribVL:       new Spring(105, 6.2),
      ribVR:       new Spring(105, 6.2),
      tieVL:       new Spring(115, 6.8),
      tieVR:       new Spring(118, 7.0),
      skirtX:      new Spring(65, 5.8),
      skirtFlare:  new Spring(95, 5.4),
      apronX:      new Spring(78, 6.5),
      apronFlare:  new Spring(105, 6.0),
      chestY:      new Spring(195, 5.4),
      chestX:      new Spring(150, 6.4),
      chestRibVL:  new Spring(145, 7.8),
      chestRibVR:  new Spring(145, 7.8),
      chestRibY:   new Spring(165, 8.2),
      armL:        new Spring(72, 6.8),
      armR:        new Spring(72, 6.8),
      eyeHlX:      new Spring(260, 10.5),
      eyeHlY:      new Spring(260, 10.5),
      bounceY:     new Spring(175, 10.2),
      shoulderDrop:new Spring(125, 8.2),
      earL:        new Spring(120, 10),
      earR:        new Spring(120, 10),
    };
  }

  // =========================================================================
  // 2. DATA-DRIVEN AVATAR REGISTRY & LOADER (JSON+WebP OR Single-File Bundle)
  // =========================================================================
  const registry = {
    specs: new Map(),     // id -> normalized avatar.json spec
    images: new Map(),    // id -> { partKey: HTMLImageElement }
    loadPromises: new Map(),
    outfitPromises: new Map(),
  };

  function normalizeSpec(raw, sourceUrl = '') {
    const worldW = (raw.world && raw.world.width) || raw.worldW || 1530;
    const worldH = (raw.world && raw.world.height) || raw.worldH || 2720;
    const cx = (raw.pivots && raw.pivots.cx !== undefined) ? raw.pivots.cx : Math.round(worldW * 0.5);
    const defaultPivots = {
      cx,
      waistY: Math.round(worldH * 0.46),
      neckY: Math.round(worldH * 0.228),
      footY: Math.round(worldH * 0.975),
      chestY: Math.round(worldH * 0.34),
      chestRx: Math.round(worldW * 0.135),
      chestRy: Math.round(worldH * 0.055),
      chestTopY: Math.round(worldH * 0.278),
      chestBotY: Math.round(worldH * 0.405),
      shL: [Math.round(worldW * 0.375), Math.round(worldH * 0.25)],
      shR: [Math.round(worldW * 0.625), Math.round(worldH * 0.25)],
      elL: [Math.round(worldW * 0.326), Math.round(worldH * 0.388)],
      elR: [Math.round(worldW * 0.674), Math.round(worldH * 0.388)],
      elbowR: Math.round(worldW * 0.041),
      wrL: [Math.round(worldW * 0.237), Math.round(worldH * 0.50)],
      wrR: [Math.round(worldW * 0.763), Math.round(worldH * 0.50)],
      faceCy: Math.round(worldH * 0.156),
      tieKnotPy: Math.round(worldH * 0.268),
      headpatBox: [Math.round(worldW * 0.36), Math.round(worldW * 0.64), Math.round(worldH * 0.045), Math.round(worldH * 0.145)],
    };
    const defaultCameras = {
      face:  { zoom: 3.65, fx: cx, fy: Math.round(worldH * 0.162) },
      bust:  { zoom: 2.25, fx: cx, fy: Math.round(worldH * 0.232) },
      upper: { zoom: 1.48, fx: cx, fy: Math.round(worldH * 0.355) },
      full:  { zoom: 0.88, fx: cx, fy: Math.round(worldH * 0.542) },
    };
    const baseDir = raw._baseDir !== undefined ? raw._baseDir : dirOf(sourceUrl);
    const assetBase = raw.assetBase !== undefined ? joinUrl(baseDir, raw.assetBase) : baseDir;
    const parts = {};
    for (const [k, v] of Object.entries(raw.parts || {})) {
      const w = v.w || v.pw || 0, h = v.h || v.ph || 0;
      parts[k] = {
        ...v,
        w, h,
        cx: v.cx !== undefined ? v.cx : (v.x + w * 0.5),
        cy: v.cy !== undefined ? v.cy : (v.y + h * 0.5),
        opacity: v.opacity !== undefined ? v.opacity : 1.0,
      };
    }

    return {
      schemaVersion: raw.schemaVersion || '1.0',
      id: raw.id || 'avatar',
      name: raw.name || raw.id || 'Avatar',
      world: { width: worldW, height: worldH },
      _baseDir: baseDir,
      assetBase,
      parts,
      pivots: { ...defaultPivots, ...(raw.pivots || {}) },
      stacking: {
        armUpperAboveLower: false,
        skirtAboveTorso: true,
        headdressAboveHeadRibbons: true,
        foregroundLowerWhenFolded: true,
        ...(raw.stacking || {}),
      },
      portraitBox: { headTop: Math.round(worldH * 0.045), viewH: Math.round(worldH * 0.505), ...(raw.portraitBox || {}) },
      cameras: { ...defaultCameras, ...(raw.cameras || {}) },
      personality: {
        breathRate: 1.65, swayPhase: 0.0, swayAmp: 1.0, nodAmp: 1.0,
        blinkInit: 2.2, saccadeInit: 1.7,
        ...(raw.personality || {}),
      },
      accessories: Array.isArray(raw.accessories) ? raw.accessories : [],
      armAccSway: {
        upper: raw.armAccSway && raw.armAccSway.upper !== undefined ? !!raw.armAccSway.upper : true,
        lower: raw.armAccSway && raw.armAccSway.lower !== undefined ? !!raw.armAccSway.lower : true,
        lowerBack: raw.armAccSway && raw.armAccSway.lowerBack !== undefined ? !!raw.armAccSway.lowerBack : false,
      },
      outfits: Array.isArray(raw.outfits) ? raw.outfits : [{ id: 'default', label: 'Default' }],
      expressions: raw.expressions || null,
    };
  }

  function decodeImage(src) {
    return new Promise((resolve) => {
      const im = new Image();
      if (/^https?:/i.test(src)) im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => { console.warn('[PseudoLive2D] Failed to load image:', src); resolve(null); };
      im.src = src;
    });
  }

  async function decodePartsMap(spec, partsMap, targetCache, prefix = '', baseDir = null) {
    const assetRoot = baseDir !== null ? baseDir : spec.assetBase;
    const entries = Object.entries(partsMap || {});
    await Promise.all(entries.map(async ([pk, pdata]) => {
      const fullKey = prefix ? `${prefix}_${pk}` : pk;
      const w = pdata.w || pdata.pw || 0, h = pdata.h || pdata.ph || 0;
      spec.parts[fullKey] = {
        ...pdata,
        w, h,
        cx: pdata.cx !== undefined ? pdata.cx : (pdata.x + w * 0.5),
        cy: pdata.cy !== undefined ? pdata.cy : (pdata.y + h * 0.5),
        opacity: pdata.opacity !== undefined ? pdata.opacity : 1.0,
      };
      if (targetCache[fullKey]) return;
      const src = pdata.src || joinUrl(assetRoot, pdata.file || `${pk}.webp`);
      const im = await decodeImage(src);
      if (im) targetCache[fullKey] = im;
    }));
  }

  function registerAvatar(rawSpec, sourceUrl = '') {
    const spec = normalizeSpec(rawSpec, sourceUrl);
    registry.specs.set(spec.id, spec);
    registry.images.set(spec.id, {});
    const prefix = `${spec.id}:`;
    for (const k of Array.from(registry.outfitPromises.keys())) {
      if (k.startsWith(prefix)) registry.outfitPromises.delete(k);
    }
    return spec;
  }

  async function loadAvatarSource(source) {
    let spec = null;
    if (typeof source === 'string') {
      if (registry.specs.has(source)) {
        spec = registry.specs.get(source);
      } else {
        // Treat as URL to avatar.json
        const resp = await fetch(source);
        if (!resp.ok) throw new Error(`[PseudoLive2D] HTTP ${resp.status} loading ${source}`);
        const json = await resp.json();
        spec = registerAvatar(json, source);
      }
    } else if (source && typeof source === 'object') {
      if (source.url) {
        const resp = await fetch(source.url);
        if (!resp.ok) throw new Error(`[PseudoLive2D] HTTP ${resp.status} loading ${source.url}`);
        const json = await resp.json();
        if (source.id) json.id = source.id;
        spec = registerAvatar(json, source.url);
      } else if (source.data) {
        const raw = source.id ? { ...source.data, id: source.id } : source.data;
        spec = registerAvatar(raw, source.baseUrl || '');
      } else if (source.parts) {
        spec = registerAvatar(source, source.baseUrl || '');
      } else if (source.id && registry.specs.has(source.id)) {
        spec = registry.specs.get(source.id);
      }
    }
    if (!spec) throw new Error('[PseudoLive2D] Invalid avatar source (expected avatar.json URL, spec object, or registered id)');

    const cache = registry.images.get(spec.id);
    await decodePartsMap(spec, spec.parts, cache, '', spec.assetBase);
    return spec;
  }

  async function ensureOutfitLoaded(spec, outfitId) {
    if (!outfitId || outfitId === 'default' || outfitId === 'maid') return { id: 'default', meta: null };
    const q = String(outfitId).trim().toLowerCase();
    const meta = (spec.outfits || []).find(o =>
      o.id === outfitId ||
      (o.id && o.id.toLowerCase() === q) ||
      (o.label && o.label.toLowerCase().includes(q)) ||
      (o.aliases && o.aliases.some(a => a.toLowerCase() === q))
    );
    if (!meta || meta.id === 'default') return { id: 'default', meta: null };

    const key = `${spec.id}:${meta.id}`;
    if (registry.outfitPromises.has(key)) {
      const ok = await registry.outfitPromises.get(key);
      return { id: ok ? meta.id : 'default', meta: ok ? meta : null };
    }

    const p = (async () => {
      const cache = registry.images.get(spec.id);
      if (meta.parts) {
        const base = meta.assetBase ? joinUrl(spec._baseDir, meta.assetBase) : spec.assetBase;
        await decodePartsMap(spec, meta.parts, cache, meta.id, base);
        return true;
      }
      if (meta.manifest) {
        const url = joinUrl(spec._baseDir, meta.manifest);
        const resp = await fetch(url);
        if (!resp.ok) return false;
        const json = await resp.json();
        Object.assign(meta, json);
        const base = json.assetBase ? joinUrl(dirOf(url), json.assetBase) : dirOf(url);
        await decodePartsMap(spec, json.parts || {}, cache, meta.id, base);
        return true;
      }
      return false;
    })();

    registry.outfitPromises.set(key, p);
    const ok = await p;
    if (!ok) registry.outfitPromises.delete(key);
    return { id: ok ? meta.id : 'default', meta: ok ? meta : null };
  }

  // =========================================================================
  // 3. CANVAS 2D TRIANGLE FALLBACK
  // =========================================================================
  function drawTexturedTriangle(ctx, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
    const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3;
    const exp = (x, y) => {
      const dx = x - cx, dy = y - cy;
      const len = Math.hypot(dx, dy) || 1;
      return [x + (dx / len) * 0.55, y + (dy / len) * 0.55];
    };
    const [ex0, ey0] = exp(x0, y0), [ex1, ey1] = exp(x1, y1), [ex2, ey2] = exp(x2, y2);
    const denom = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
    if (Math.abs(denom) < 1e-5) return;
    const a = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / denom;
    const b = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / denom;
    const c = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / denom;
    const d = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / denom;
    const e = (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / denom;
    const f = (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / denom;
    const su0 = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 2);
    const sv0 = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 2);
    const su1 = Math.min(img.width,  Math.ceil(Math.max(u0, u1, u2)) + 2);
    const sv1 = Math.min(img.height, Math.ceil(Math.max(v0, v1, v2)) + 2);
    const sw = su1 - su0, sh = sv1 - sv0;
    if (sw <= 0 || sh <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex0, ey0); ctx.lineTo(ex1, ey1); ctx.lineTo(ex2, ey2);
    ctx.closePath(); ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(img, su0, sv0, sw, sh, su0, sv0, sw, sh);
    ctx.restore();
  }

  // =========================================================================
  // 4. ACTOR STATE
  // =========================================================================
  function createActorState(spec) {
    const ps = spec.personality;
    return {
      id: spec.id,
      spec,
      personality: ps,
      loaded: true,
      visible: true,
      p: { ...PARAM_DEFAULTS },
      paramOverrides: {},
      currentExpr: 'neutral',
      activeEyeMode: 'live',
      activeMouthOverride: null,
      sleeping: false,
      focused: true,
      targetBrightness: 1.0,
      curBrightness: 1.0,
      blushManual: null,
      blushBoost: 0,

      mouthOpen: 0,
      mouthTarget: 0,
      speaking: false,
      analyser: null,
      analyserBuf: null,
      analyserGain: 7.0,

      handL: 'normal',
      handR: 'normal',
      outfit: 'default',
      outfitMeta: null,
      accessoriesEnabled: { headdress: true, apron: true, tie: true },
      gazeTarget: null,

      exprTarget: { ...EXPRESSIONS.neutral },
      exprCurrent: { EyeLOpen: 1, EyeROpen: 1, BrowY: 0, Blush: 0.85, AngleZ: 0, AngleY: 0 },

      headpat: { energy: 0, sparkleTimer: 0 },
      phys: createPhysRig(),
      jump: { active: false, phase: 'idle', t: 0, y: 0, vy: 0, crouch: 0, delay: 0 },
      auto: {
        blinkTimer: ps.blinkInit, blinkPhase: 0, blinkVal: 1.0, doubleBlink: false,
        saccadeTimer: ps.saccadeInit, saccadeX: 0, saccadeY: 0,
        earTwitchTimer: 2.9, earTwitchT: 0, earTwitchSide: 'L', earTwitchOffL: 0, earTwitchOffR: 0,
        earPrevExpr: 'neutral', earHappyPending: false, earHappyT: 0, earHappyOffset: 0,
        motion: null,
        gesture: null,
      },
      talk: {
        nodCooldown: 0, nodTimer: 0, nodDur: 0.68, nodAmp: 1.0, nodTiltDir: 1, nodBounced: false,
        dropBodyY: 0, dropShoulderY: 0, speakTime: 0, nextAutoNod: 2.8,
      },
      prev: { HX: 0, HY: 0, HZ: 0, BZ: 0, EX: 0, EY: 0, JumpVy: 0, Breath: 0.5, ChestY: 0, ChestX: 0, DropY: 0 },
      particles: [],

      slot: null,
      slotEl: null,
      slotCamera: 'bust',
      viewPanX: 0,
      viewPanY: 0,
      viewScale: 1.0,
    };
  }

  // =========================================================================
  // 5. MAIN SDK CLASS: AvatarStage
  // =========================================================================
  class AvatarStage {
    constructor(target, options = {}) {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (!el) throw new Error('[PseudoLive2D] Target canvas or container not found');

      if (el.tagName && el.tagName.toLowerCase() === 'canvas') {
        this.canvas = el;
        this.container = el.parentElement || el;
        this._ownsCanvas = false;
      } else {
        this.container = el;
        const c = document.createElement('canvas');
        c.style.width = '100%';
        c.style.height = '100%';
        c.style.display = 'block';
        el.appendChild(c);
        this.canvas = c;
        this._ownsCanvas = true;
      }

      this.defaultCamera = options.camera || 'portrait';
      this.maxDpr = options.maxDpr || 1.5;
      this.unfocusedBrightness = options.unfocusedBrightness !== undefined ? options.unfocusedBrightness : 0.84;
      this.background = options.background || 'transparent';
      this.autoAizuchi = options.autoAizuchi !== false;
      this.debugPivots = !!options.debugPivots;

      this.config = {
        useWebGL: options.useWebGL !== false,
        idle: options.idle !== false,
        autoBlink: options.autoBlink !== false,
        physics: options.physics !== false,
        eyeJiggle: options.eyeJiggle !== false,
        gravity: options.gravity !== undefined ? options.gravity : 1.0,
        chestAmt: options.chestAmt !== undefined ? options.chestAmt : 1.0,
        skirtAmt: options.skirtAmt !== undefined ? options.skirtAmt : 1.0,
        windAmt: options.windAmt !== undefined ? options.windAmt : 0.0,
        pointerGaze: !!options.pointerGaze,
        pointerHeadpat: !!options.pointerHeadpat,
      };

      this.ctx = this._createContext(this.config.useWebGL);
      this.isWebGL = !!(this.ctx && this.ctx.isWebGL);
      this.width = 1;
      this.height = 1;
      this.dpr = 1;

      this.actors = new Map();
      this.actorOrder = [];
      this._rafId = null;
      this._active = false;
      this._destroyed = false;
      this._lastTime = 0;
      this._simTime = 0;

      this._fpsFrames = 0;
      this._fpsAccumMs = 0;
      this._fpsLastReport = performance.now();
      this.stats = { fps: 60, frameMs: 0 };

      this._ptr = { nx: 0, ny: 0, inside: false, lastX: 0 };
      this._boundHandlers = [];
      this._setupPointerListeners();

      this._ro = null;
      if (options.autoResize !== false && typeof ResizeObserver === 'function') {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.container);
      }
      this.resize();

      const initSources = options.avatars
        ? (Array.isArray(options.avatars) ? options.avatars : [options.avatars])
        : (options.avatar ? [options.avatar] : []);
      this._readyPromise = initSources.length > 0 ? this.load(initSources) : Promise.resolve([]);
      if (options.autoStart !== false) this.setActive(true);
    }

    _createContext(preferWebGL) {
      if (preferWebGL && typeof global.WebGL2DStage === 'function') {
        try { return new global.WebGL2DStage(this.canvas); } catch (err) {
          console.warn('[PseudoLive2D] WebGL2DStage unavailable, using Canvas 2D:', err);
        }
      }
      return this.canvas.getContext('2d');
    }

    _getActors(idOrAll) {
      if (!idOrAll || idOrAll === 'all' || idOrAll === 'both') {
        return this.actorOrder.map(k => this.actors.get(k)).filter(Boolean);
      }
      const a = this.actors.get(idOrAll);
      return a ? [a] : [];
    }

    async load(sourceOrSources) {
      const list = Array.isArray(sourceOrSources) ? sourceOrSources : [sourceOrSources];
      const loadedIds = [];
      for (const src of list) {
        const spec = await loadAvatarSource(src);
        let act = this.actors.get(spec.id);
        if (!act) {
          act = createActorState(spec);
          act.slotCamera = this.defaultCamera;
          this.actors.set(spec.id, act);
          this.actorOrder.push(spec.id);
        } else {
          act.spec = spec;
          act.loaded = true;
        }
        loadedIds.push(spec.id);
      }
      this.syncBoundSlots();
      return loadedIds;
    }

    removeAvatar(id) {
      this.actors.delete(id);
      this.actorOrder = this.actorOrder.filter(k => k !== id);
    }

    ready() { return this._readyPromise; }
    isLoaded(id) { return !!(this.actors.get(id)?.loaded); }
    getSpec(id) { return this.actors.get(id)?.spec || null; }

    /**
     * Live-update pivots on a loaded avatar (used by Studio visual pivot editor!)
     */
    updatePivots(id, partialPivots) {
      const act = this.actors.get(id);
      if (!act) return;
      Object.assign(act.spec.pivots, partialPivots);
    }

    /**
     * Convert screen CSS coordinates (relative to canvas) into an avatar's world coordinates.
     */
    screenToWorld(id, sx, sy) {
      const act = this.actors.get(id);
      if (!act) return null;
      const tr = this._computeSlotTransform(act, this._resolveSlot(act));
      return {
        x: (sx - tr.tx) / tr.scale + tr.ox,
        y: (sy - tr.ty) / tr.scale + tr.oy,
      };
    }

    worldToScreen(id, wx, wy) {
      const act = this.actors.get(id);
      if (!act) return null;
      const tr = this._computeSlotTransform(act, this._resolveSlot(act));
      return {
        x: (wx - tr.ox) * tr.scale + tr.tx,
        y: (wy - tr.oy) * tr.scale + tr.ty,
      };
    }

    resize(cssW, cssH, dpr) {
      if (this._destroyed) return;
      const rect = (cssW !== undefined && cssH !== undefined)
        ? { width: cssW, height: cssH }
        : this.canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || this.container.clientWidth || 300));
      const h = Math.max(1, Math.round(rect.height || this.container.clientHeight || 300));
      const useDpr = dpr !== undefined ? dpr : Math.min(global.devicePixelRatio || 1, this.maxDpr);
      this.width = w; this.height = h; this.dpr = useDpr;
      if (this.ctx && this.ctx.isWebGL) {
        this.ctx.resize(w, h, useDpr);
      } else if (this.ctx) {
        this.canvas.width = Math.max(1, Math.round(w * useDpr));
        this.canvas.height = Math.max(1, Math.round(h * useDpr));
        this.ctx.setTransform(useDpr, 0, 0, useDpr, 0, 0);
      }
      this.syncBoundSlots();
    }

    setActive(active) {
      if (this._destroyed) return;
      const want = !!active;
      if (want === this._active) return;
      this._active = want;
      if (want) {
        this._lastTime = performance.now();
        const tick = (nowMs) => {
          if (!this._active || this._destroyed) return;
          const t0 = performance.now();
          const dt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastTime) / 1000));
          this._lastTime = nowMs;
          this._simTime += dt;
          this._stepAll(dt, this._simTime);
          this._renderAll();
          const frameMs = performance.now() - t0;
          this._fpsFrames++;
          this._fpsAccumMs += frameMs;
          if (nowMs - this._fpsLastReport >= 500) {
            this.stats.fps = Math.round((this._fpsFrames * 1000) / Math.max(1, nowMs - this._fpsLastReport));
            this.stats.frameMs = this._fpsAccumMs / Math.max(1, this._fpsFrames);
            this._fpsFrames = 0; this._fpsAccumMs = 0; this._fpsLastReport = nowMs;
          }
          this._rafId = requestAnimationFrame(tick);
        };
        this._rafId = requestAnimationFrame(tick);
      } else if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    pause() { this.setActive(false); }
    resume() { this.setActive(true); }

    getStats() {
      return {
        fps: this.stats.fps,
        frameMs: Number(this.stats.frameMs.toFixed(2)),
        renderer: this.isWebGL ? 'webgl' : '2d',
        active: this._active,
        avatars: this.actorOrder.map(id => ({ id, loaded: this.isLoaded(id), visible: !!this.actors.get(id)?.visible })),
      };
    }

    destroy() {
      this._destroyed = true;
      this.setActive(false);
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
      for (const [el, ev, fn] of this._boundHandlers) el.removeEventListener(ev, fn);
      this._boundHandlers.length = 0;
      if (this.ctx && this.ctx.isWebGL && typeof this.ctx.dispose === 'function') this.ctx.dispose();
      if (this._ownsCanvas && this.canvas && this.canvas.parentElement) this.canvas.parentElement.removeChild(this.canvas);
      this.actors.clear();
      this.actorOrder.length = 0;
    }

    // -----------------------------------------------------------------------
    // SLOTS, CAMERA & VIEW
    // -----------------------------------------------------------------------
    setSlot(id, rect) {
      const act = this.actors.get(id);
      if (!act) return;
      if (!rect) { act.slot = null; act.slotEl = null; return; }
      act.slot = {
        x: rect.x || 0, y: rect.y || 0,
        w: Math.max(1, rect.w || this.width), h: Math.max(1, rect.h || this.height),
        camera: rect.camera || act.slotCamera || this.defaultCamera,
        portraitBox: rect.portraitBox || null,
        clip: rect.clip !== false,
      };
      if (rect.camera) act.slotCamera = rect.camera;
    }

    bindSlotElement(id, el, opts = {}) {
      const act = this.actors.get(id);
      if (!act) return;
      act.slotEl = el || null;
      if (opts.camera) act.slotCamera = opts.camera;
      act._slotPortraitBox = opts.portraitBox || null;
      act._slotClip = opts.clip !== false;
      this.syncBoundSlots();
    }

    syncBoundSlots() {
      const cRect = this.canvas.getBoundingClientRect();
      for (const act of this.actors.values()) {
        if (!act.slotEl) continue;
        const r = act.slotEl.getBoundingClientRect();
        act.slot = {
          x: r.left - cRect.left, y: r.top - cRect.top,
          w: Math.max(1, r.width), h: Math.max(1, r.height),
          camera: act.slotCamera || this.defaultCamera,
          portraitBox: act._slotPortraitBox || null,
          clip: act._slotClip !== false,
        };
      }
    }

    setCamera(idOrAll, cameraPreset) {
      for (const act of this._getActors(idOrAll)) {
        act.slotCamera = cameraPreset;
        if (act.slot) act.slot.camera = cameraPreset;
      }
    }

    setViewTransform(idOrAll, { panX, panY, scale } = {}) {
      for (const act of this._getActors(idOrAll)) {
        if (panX !== undefined) act.viewPanX = panX;
        if (panY !== undefined) act.viewPanY = panY;
        if (scale !== undefined) act.viewScale = Math.max(0.2, Math.min(5.0, scale));
      }
    }

    setVisible(id, visible) { const a = this.actors.get(id); if (a) a.visible = !!visible; }
    setBackground(bg) { this.background = bg || 'transparent'; }

    // -----------------------------------------------------------------------
    // EXPRESSIONS, LIP-SYNC, GESTURES, POSES, OUTFITS & PARAMS
    // -----------------------------------------------------------------------
    setExpression(idOrAll, name) {
      const key = resolveExpressionKey(name);
      const ex = EXPRESSIONS[key] || EXPRESSIONS.neutral;
      for (const act of this._getActors(idOrAll)) {
        const changed = act.currentExpr !== key;
        act.currentExpr = key;
        act.activeEyeMode = ex.eye;
        for (const k of Object.keys(act.exprCurrent)) {
          act.exprTarget[k] = ex[k] !== undefined ? ex[k] : (EXPRESSIONS.neutral[k] || 0);
        }
        if (changed) {
          act.phys.ribVL.impulse(7); act.phys.ribVR.impulse(-7); act.phys.eyeHlY.impulse(8);
          if (this._hasEarAccessory(act) && (key === 'smile' || key === 'smile_close')) {
            act.auto.earHappyPending = true;
            act.auto.earHappyT = 0;
          }
        }
      }
    }

    getExpression(id) { return this.actors.get(id)?.currentExpr || 'neutral'; }

    setBlush(idOrAll, value) {
      for (const act of this._getActors(idOrAll)) {
        act.blushManual = (value === null || value === undefined) ? null : Math.max(0, Math.min(3.0, Number(value)));
      }
    }

    setMouth(idOrAll, openValue) {
      const v = Math.max(0, Math.min(1.2, Number(openValue) || 0));
      for (const act of this._getActors(idOrAll)) act.mouthTarget = v;
    }

    setMouthShape(idOrAll, shape) {
      for (const act of this._getActors(idOrAll)) act.activeMouthOverride = shape || null;
    }

    connectAnalyser(id, analyserNode, opts = {}) {
      const act = this.actors.get(id);
      if (!act) return;
      act.analyser = analyserNode || null;
      act.analyserBuf = analyserNode ? new Float32Array(analyserNode.fftSize) : null;
      act.analyserGain = opts.gain !== undefined ? opts.gain : 7.0;
    }

    setSpeaking(id, isSpeaking) {
      const act = this.actors.get(id);
      if (!act) return;
      const was = act.speaking;
      act.speaking = !!isSpeaking;
      if (act.speaking && !was) {
        act.talk.speakTime = 0;
        act.talk.nextAutoNod = 2.0 + Math.random() * 1.8;
      } else if (!act.speaking && was) {
        act.mouthTarget = 0;
        if (this.autoAizuchi && Math.random() < 0.45) this.triggerGesture(id, 'nod', { amp: 0.78 });
      }
    }

    setSleeping(idOrAll, isSleeping) { for (const act of this._getActors(idOrAll)) act.sleeping = !!isSleeping; }

    setFocused(id, isFocused) {
      const act = this.actors.get(id);
      if (!act) return;
      act.focused = !!isFocused;
      act.targetBrightness = act.focused ? 1.0 : this.unfocusedBrightness;
    }

    setBrightness(idOrAll, b) {
      const v = Math.max(0.2, Math.min(1.2, Number(b)));
      for (const act of this._getActors(idOrAll)) act.targetBrightness = v;
    }

    lookAt(idOrAll, nx, ny) {
      for (const act of this._getActors(idOrAll)) {
        act.gazeTarget = (nx === null || nx === undefined) ? null : {
          x: Math.max(-1, Math.min(1, Number(nx) || 0)),
          y: Math.max(-1, Math.min(1, Number(ny) || 0)),
        };
      }
    }

    headpat(id, energy = 1.0) {
      const act = this.actors.get(id);
      if (!act) return;
      act.headpat.energy = Math.min(1.4, Math.max(act.headpat.energy, energy));
      act.phys.bounceY.impulse(38);
      act.phys.bangsX.impulse((Math.random() - 0.5) * 14);
    }

    triggerGesture(idOrAll, gestureName, opts = {}) {
      for (const act of this._getActors(idOrAll)) {
        if (gestureName === 'nod') {
          const talk = act.talk;
          if (opts.respectCooldown && talk.nodCooldown > 0) continue;
          const amp = (opts.amp !== undefined ? opts.amp : 1.0) * act.personality.nodAmp;
          talk.nodAmp = amp; talk.nodDur = 0.62 + Math.random() * 0.14;
          talk.nodTimer = talk.nodDur; talk.nodCooldown = 1.6;
          talk.nodTiltDir = Math.random() < 0.5 ? 1 : -1; talk.nodBounced = false;
          act.phys.shoulderDrop.impulse(85 * amp);
          act.phys.hairBackY.impulse(12 * amp);
          act.phys.bangsY.impulse(10 * amp);
        } else if (gestureName === 'tilt') {
          act.auto.gesture = { type: 'tilt', t: 0, dur: opts.duration || 1.35, dir: opts.dir || (Math.random() < 0.5 ? 1 : -1) };
        } else if (gestureName === 'bow') {
          this.playPose(act.id, 'bow');
        } else if (gestureName === 'bounce') {
          act.phys.bounceY.impulse(-150);
          act.phys.chestY.impulse(160 * this.config.chestAmt);
          act.phys.skirtFlare.impulse(28 * this.config.skirtAmt);
          act.auto.gesture = { type: 'bounce', t: 0, dur: 0.9, dir: 1 };
        }
      }
    }

    playPose(idOrAll, poseName, opts = {}) {
      for (const act of this._getActors(idOrAll)) {
        if (poseName === 'peace') {
          act.handL = 'normal'; act.handR = 'v';
          act.auto.motion = { type: 'peace', t: 0, hold: !opts.duration, dur: opts.duration || 0, releasing: false, releaseT: 0, releaseFrom: 1, env: 0 };
        } else if (poseName === 'wave') {
          act.handL = 'normal'; act.handR = 'open';
          act.auto.motion = { type: 'wave', t: 0, hold: !opts.duration, dur: opts.duration || 0, releasing: false, releaseT: 0, releaseFrom: 1, env: 0 };
        } else if (poseName === 'point') {
          act.handR = 'normal'; act.handL = 'pointing';
          act.auto.motion = { type: 'point', t: 0, hold: !opts.duration, dur: opts.duration || 0, releasing: false, releaseT: 0, releaseFrom: 1, env: 0 };
        } else if (poseName === 'bow') {
          act.handL = 'normal'; act.handR = 'normal';
          act.auto.motion = { type: 'bow', t: 0, dur: opts.duration || 1.45, hold: false };
          act.phys.bounceY.impulse(55);
        } else if (poseName === 'jump') {
          act.handL = 'normal'; act.handR = 'normal';
          act.jump = { active: true, phase: 'crouch', t: 0, y: 0, vy: 0, crouch: 0, delay: opts.delay || 0 };
          act.auto.motion = { type: 'jump', t: 0, dur: 0.9, hold: false };
        } else if (poseName === 'kiss' || poseName === 'kiss_throw') {
          act.handL = 'normal'; act.handR = 'open';
          act.auto.motion = { type: 'kiss', t: 0, dur: opts.duration || 1.6, hold: false };
          act.particles.push({ x: act.spec.pivots.cx + 75, y: act.spec.pivots.faceCy + 70, vx: 65, vy: -95, size: 46, life: 1.0, decay: 0.55, rot: -0.15, kind: 'kiss' });
        }
      }
    }

    stopPose(idOrAll) {
      for (const act of this._getActors(idOrAll)) {
        if (act.auto.motion && act.auto.motion.hold && !act.auto.motion.releasing) {
          act.auto.motion.releasing = true;
          act.auto.motion.releaseT = 0;
          act.auto.motion.releaseFrom = act.auto.motion.env || 1;
        } else {
          act.auto.motion = null;
        }
        act.handL = 'normal';
        act.handR = 'normal';
      }
    }

    setHand(idOrAll, side, handType) {
      const ht = HAND_ALIASES[handType] || handType || 'normal';
      for (const act of this._getActors(idOrAll)) {
        if (side === 'L' || side === 'both') act.handL = ht;
        if (side === 'R' || side === 'both') act.handR = ht;
      }
    }

    async setOutfit(idOrAll, outfitId) {
      const list = this._getActors(idOrAll);
      await Promise.all(list.map(async (act) => {
        const res = await ensureOutfitLoaded(act.spec, outfitId);
        act.outfit = res.id;
        act.outfitMeta = res.meta;
        act.phys.bounceY.impulse(-40);
      }));
    }

    getOutfits(id) {
      const act = this.actors.get(id);
      return act ? (act.spec.outfits || [{ id: 'default', label: 'Default' }]) : [];
    }

    setAccessory(idOrAll, key, on) {
      for (const act of this._getActors(idOrAll)) {
        act.accessoriesEnabled[key] = !!on;
      }
    }

    setArmAccessorySway(idOrAll, opts = {}) {
      for (const act of this._getActors(idOrAll)) {
        if (!act.spec.armAccSway) act.spec.armAccSway = { upper: true, lower: true, lowerBack: false };
        if (opts.upper !== undefined) act.spec.armAccSway.upper = !!opts.upper;
        if (opts.lower !== undefined) act.spec.armAccSway.lower = !!opts.lower;
        if (opts.lowerBack !== undefined) act.spec.armAccSway.lowerBack = !!opts.lowerBack;
      }
    }

    setParam(idOrAll, paramId, value) {
      for (const act of this._getActors(idOrAll)) {
        if (value === null || value === undefined) { delete act.paramOverrides[paramId]; continue; }
        const v = Number(value);
        if (Number.isNaN(v)) continue;
        switch (paramId) {
          case 'ParamAngleX': act.paramOverrides.AngleX = Math.max(-30, Math.min(30, v)); break;
          case 'ParamAngleY': act.paramOverrides.AngleY = Math.max(-30, Math.min(30, v)); break;
          case 'ParamAngleZ': act.paramOverrides.AngleZ = Math.max(-24, Math.min(24, v)); break;
          case 'ParamBodyAngleX': act.paramOverrides.BodyAngleX = Math.max(-15, Math.min(15, v * 1.5)); break;
          case 'ParamBodyAngleZ': act.paramOverrides.BodyAngleZ = Math.max(-10, Math.min(10, v)); break;
          case 'ParamBodyAngleY': act.paramOverrides.BodyDropY = Math.max(-20, Math.min(35, -v * 6)); break;
          case 'ParamBreath': act.paramOverrides.Breath = Math.max(0, Math.min(1, v)); break;
          case 'ParamShoulder': act.paramOverrides.ShoulderDropY = Math.max(-8, Math.min(24, -v * 18)); break;
          case 'ParamEyeLOpen': act.paramOverrides.EyeLOpen = Math.max(0, Math.min(1.1, v)); break;
          case 'ParamEyeROpen': act.paramOverrides.EyeROpen = Math.max(0, Math.min(1.1, v)); break;
          case 'ParamEyeBallX': act.paramOverrides.EyeBallX = Math.max(-1, Math.min(1, v)); break;
          case 'ParamEyeBallY': act.paramOverrides.EyeBallY = Math.max(-1, Math.min(1, v)); break;
          case 'ParamBrowLY':
          case 'ParamBrowRY': act.paramOverrides.BrowY = Math.max(-1, Math.min(1, v)); break;
          case 'ParamCheek': act.blushManual = Math.max(0, Math.min(3.0, 0.85 + v * 1.15)); break;
          case 'ParamMouthOpenY': act.mouthTarget = Math.max(0, Math.min(1.2, v)); break;
          case 'ParamArmLB':
            act.paramOverrides.ArmLUpper = Math.max(-5, Math.min(30, v * 0.35));
            act.paramOverrides.ArmLLower = Math.max(0, Math.min(175, Math.max(0, v) * 1.8));
            break;
          case 'ParamArmRB':
            act.paramOverrides.ArmRUpper = Math.max(-5, Math.min(30, v * 0.35));
            act.paramOverrides.ArmRLower = Math.max(0, Math.min(175, Math.max(0, v) * 1.8));
            break;
          case 'ParamHandL': act.handL = v > 0.5 ? 'open' : 'normal'; break;
          case 'ParamHandR': act.handR = v > 0.5 ? 'open' : 'normal'; break;
          case 'ParamEyeLSmile':
          case 'ParamEyeRSmile': if (v >= 0.75) this.setExpression(act.id, 'smile'); break;
          case 'ParamMouthForm': if (v <= -1.2) this.setExpression(act.id, 'sad'); break;
          default: if (paramId in PARAM_DEFAULTS) act.paramOverrides[paramId] = v; break;
        }
      }
    }

    clearParams(idOrAll) {
      for (const act of this._getActors(idOrAll)) { act.paramOverrides = {}; act.blushManual = null; }
    }

    createCubismAdapter(id) {
      const self = this;
      return {
        getParameterIndex: (pid) => pid,
        getParameterDefaultValue: () => 0,
        setParameterValueById: (pid, v) => self.setParam(id, pid, v),
      };
    }

    setPhysics(opts = {}) {
      for (const k of ['idle', 'autoBlink', 'physics', 'eyeJiggle', 'gravity', 'chestAmt', 'skirtAmt', 'windAmt', 'pointerGaze', 'pointerHeadpat']) {
        if (opts[k] !== undefined) this.config[k] = opts[k];
      }
    }

    // -----------------------------------------------------------------------
    // POINTER INTERACTION
    // -----------------------------------------------------------------------
    _setupPointerListeners() {
      const onMove = (e) => {
        if (!this.config.pointerGaze && !this.config.pointerHeadpat) return;
        const r = this.canvas.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const cx = e.clientX - r.left, cy = e.clientY - r.top;
        this._ptr.nx = Math.max(-1, Math.min(1, (cx / r.width) * 2 - 1));
        this._ptr.ny = Math.max(-1, Math.min(1, -((cy / r.height) * 2 - 1)));
        this._ptr.inside = true;
        if (this.config.pointerHeadpat && cy < r.height * 0.45) {
          const dx = Math.abs(cx - this._ptr.lastX);
          if (dx > 2 && dx < 90) {
            for (const act of this.actors.values()) {
              if (!act.visible || !act.loaded) continue;
              const slot = this._resolveSlot(act);
              if (cx >= slot.x && cx <= slot.x + slot.w && cy >= slot.y && cy <= slot.y + slot.h * 0.5) {
                act.headpat.energy = Math.min(1.4, act.headpat.energy + dx * 0.011);
                act.phys.bangsX.impulse((cx - this._ptr.lastX) * 0.14);
              }
            }
          }
        }
        this._ptr.lastX = cx;
      };
      const onLeave = () => { this._ptr.inside = false; };
      this.canvas.addEventListener('pointermove', onMove, { passive: true });
      this.canvas.addEventListener('pointerleave', onLeave, { passive: true });
      this._boundHandlers.push([this.canvas, 'pointermove', onMove], [this.canvas, 'pointerleave', onLeave]);
    }

    _hasEarAccessory(act) {
      return (act.spec.accessories || []).some(a => a.type === 'emotion_ear_pair');
    }

    // -----------------------------------------------------------------------
    // SIMULATION
    // -----------------------------------------------------------------------
    _stepAll(dt, now) {
      const visibleActors = this.actorOrder.map(id => this.actors.get(id)).filter(a => a && a.visible && a.loaded);
      for (let i = 0; i < visibleActors.length; i++) {
        const act = visibleActors[i];
        const partner = visibleActors.length === 2 ? visibleActors[1 - i] : null;
        this._stepActor(act, dt, now, partner, i);
      }
    }

    _stepActor(actor, dt, now, partner, slotIndex) {
      const { p, phys, jump, headpat, auto, prev, talk, exprCurrent, exprTarget } = actor;
      const ps = actor.personality;
      const ov = actor.paramOverrides;

      actor.curBrightness += (actor.targetBrightness - actor.curBrightness) * (1 - Math.exp(-dt * 8));

      if (actor.analyser && actor.speaking) {
        if (!actor.analyserBuf) actor.analyserBuf = new Float32Array(actor.analyser.fftSize);
        actor.analyser.getFloatTimeDomainData(actor.analyserBuf);
        let sum = 0;
        for (let i = 0; i < actor.analyserBuf.length; i++) sum += actor.analyserBuf[i] * actor.analyserBuf[i];
        actor.mouthTarget = Math.min(1.0, Math.sqrt(sum / actor.analyserBuf.length) * actor.analyserGain);
      }
      actor.mouthOpen = actor.mouthOpen * 0.52 + actor.mouthTarget * 0.48;

      const effExprKey = actor.sleeping ? 'sleep' : actor.currentExpr;
      const effEx = EXPRESSIONS[effExprKey] || EXPRESSIONS.neutral;
      const es = Math.min(1, dt * 8.5);
      for (const k of Object.keys(exprCurrent)) {
        const tgt = actor.sleeping
          ? (effEx[k] !== undefined ? effEx[k] : (EXPRESSIONS.neutral[k] || 0))
          : (exprTarget[k] !== undefined ? exprTarget[k] : (EXPRESSIONS.neutral[k] || 0));
        exprCurrent[k] += (tgt - exprCurrent[k]) * es;
      }

      let idleBreath = 0.5, iHX = 0, iHY = 0, iHZ = 0, iBX = 0, iBZ = 0;
      if (this.config.idle) {
        const ph = ps.swayPhase;
        const amp = actor.sleeping ? ps.swayAmp * 0.25 : ps.swayAmp;
        const brRate = actor.sleeping ? ps.breathRate * 0.45 : ps.breathRate;
        idleBreath = 0.5 + 0.5 * Math.sin(now * brRate + ph * 0.7);
        iHX = (Math.sin(now * 0.58 + ph) * 3.0 + Math.sin(now * 1.27 + ph * 1.4) * 1.0) * amp;
        iHY = (Math.sin(now * 0.85 + 0.7 + ph) * 2.0 + (idleBreath - 0.5) * 1.8) * amp;
        iHZ = Math.sin(now * 0.48 + 1.3 + ph * 1.1) * 2.2 * amp;
        iBX = Math.sin(now * 0.42 + ph * 0.8) * 1.8 * amp;
        iBZ = Math.sin(now * 0.48 + 1.0 + ph) * 1.4 * amp;

        if (!actor.sleeping) {
          auto.saccadeTimer -= dt;
          if (auto.saccadeTimer <= 0) {
            auto.saccadeTimer = 1.7 + Math.random() * 3.5;
            auto.saccadeX = (Math.random() - 0.5) * 0.32;
            auto.saccadeY = (Math.random() - 0.5) * 0.18;
          }
        } else {
          auto.saccadeX *= 0.9; auto.saccadeY *= 0.9;
        }
      }

      const eyesClosed = (ov.EyeLOpen !== undefined && ov.EyeLOpen <= 0.1) || (ov.EyeROpen !== undefined && ov.EyeROpen <= 0.1);
      if (this.config.autoBlink && !actor.sleeping && !eyesClosed) {
        if (auto.blinkPhase === 0) {
          auto.blinkTimer -= dt;
          if (auto.blinkTimer <= 0) { auto.blinkPhase = 0.001; auto.doubleBlink = Math.random() < 0.22; }
        }
        if (auto.blinkPhase > 0) {
          auto.blinkPhase += dt;
          const cD = 0.08, hD = 0.04, oD = 0.12, tot = cD + hD + oD;
          if (auto.blinkPhase < cD) auto.blinkVal = 1 - auto.blinkPhase / cD;
          else if (auto.blinkPhase < cD + hD) auto.blinkVal = 0;
          else if (auto.blinkPhase < tot) { const u = (auto.blinkPhase - cD - hD) / oD; auto.blinkVal = 1 - Math.pow(1 - u, 2); }
          else {
            auto.blinkVal = 1; auto.blinkPhase = 0;
            if (auto.doubleBlink) { auto.doubleBlink = false; auto.blinkTimer = 0.14; }
            else auto.blinkTimer = 2.4 + Math.random() * 4.0;
          }
        }
      } else { auto.blinkVal = 1; auto.blinkPhase = 0; }

      let mHX = 0, mHY = 0, mHZ = 0, mBZ = 0;
      let mArmLU = 0, mArmLL = 0, mArmRU = 0, mArmRL = 0;
      const isLeftInDuo = !!partner && slotIndex === 0;
      if (auto.motion) {
        auto.motion.t += dt;
        if (auto.motion.t >= 0) {
          let env = 0, done = false;
          if (auto.motion.hold) {
            if (auto.motion.releasing) {
              auto.motion.releaseT += dt;
              const ru = Math.min(1, auto.motion.releaseT / 0.35);
              env = (auto.motion.releaseFrom || 1) * (1 - smoothstep(0, 1, ru));
              if (ru >= 1) done = true;
            } else {
              env = smoothstep(0, 0.38, auto.motion.t);
              auto.motion.env = env;
            }
          } else {
            const u = Math.min(1, auto.motion.t / Math.max(0.1, auto.motion.dur));
            env = Math.sin(u * Math.PI);
            if (u >= 1) done = true;
          }
          const mt = auto.motion.t;
          if (auto.motion.type === 'peace') {
            mArmRU = env * (10 + Math.sin(mt * 1.8 + ps.swayPhase) * 0.8);
            mArmRL = env * (173.5 + Math.sin(mt * 2.1 + ps.swayPhase) * 1.5);
            mHZ = env * (isLeftInDuo ? -8 : 8);
            mBZ = env * (isLeftInDuo ? 3.0 : -3.0);
          } else if (auto.motion.type === 'wave') {
            mArmRU = env * (18 + Math.sin(mt * 3.6 + ps.swayPhase) * 1.2);
            mArmRL = Math.max(0, Math.min(175, env * (155 + Math.sin(mt * 7.2 + ps.swayPhase * 0.5) * 20)));
            mHZ = env * (isLeftInDuo ? -7 : 7);
            mBZ = env * (isLeftInDuo ? 2.8 : -2.8);
          } else if (auto.motion.type === 'point') {
            mArmLU = env * (18 + Math.sin(mt * 1.8 + ps.swayPhase) * 0.8);
            mArmLL = env * (155 + Math.sin(mt * 2.1 + ps.swayPhase) * 1.5);
            mHZ = env * (!isLeftInDuo && partner ? 7 : -7);
            mHY = env * 5;
          } else if (auto.motion.type === 'bow') {
            mHY = -env * 20; mArmLU = -env * 5; mArmRU = -env * 5;
          } else if (auto.motion.type === 'jump') {
            const u = Math.min(1, mt / Math.max(0.1, auto.motion.dur));
            mArmLU = env * 24; mArmRU = env * 24; mArmLL = env * 35; mArmRL = env * 35;
            mHZ = Math.sin(u * Math.PI * 2 + ps.swayPhase * 0.4) * 5;
          } else if (auto.motion.type === 'kiss') {
            mArmRU = env * 4; mArmRL = env * 165;
            mHZ = env * (isLeftInDuo ? -8 : 8);
          }
          if (done) { auto.motion = null; actor.handL = 'normal'; actor.handR = 'normal'; }
        }
      }

      if (auto.gesture) {
        auto.gesture.t += dt;
        const gu = auto.gesture.t / Math.max(0.1, auto.gesture.dur);
        if (gu >= 1) auto.gesture = null;
        else if (auto.gesture.type === 'tilt') mHZ += auto.gesture.dir * 12 * Math.sin(gu * Math.PI);
        else if (auto.gesture.type === 'bounce') { mHZ += 4.5 * Math.sin(gu * Math.PI * 2); mBZ += 2.2 * Math.sin(gu * Math.PI * 4); }
      }

      let talkNod = 0, talkTilt = 0, socialLookX = 0, socialHeadX = 0, socialHeadZ = 0, socialNodY = 0;
      talk.nodCooldown = Math.max(0, talk.nodCooldown - dt);
      if (actor.speaking && !actor.sleeping) {
        talk.speakTime += dt;
        const sa = Math.max(actor.mouthOpen, 0.25);
        talkNod = sa * 4.0 * ps.nodAmp * Math.sin(now * 4.2 + ps.swayPhase);
        talkTilt = sa * 3.0 * ps.nodAmp * Math.sin(now * 2.2 + ps.swayPhase);
        if (this.autoAizuchi && talk.speakTime >= talk.nextAutoNod) {
          this.triggerGesture(actor.id, 'nod', { amp: 0.85, respectCooldown: true });
          talk.nextAutoNod = talk.speakTime + 3.2 + Math.random() * 2.8;
        }
      } else if (partner && partner.speaking && !actor.sleeping) {
        const toward = slotIndex === 0 ? 1 : -1;
        socialLookX = toward * 0.42; socialHeadX = toward * 6.5; socialHeadZ = toward * 2.0;
        socialNodY = Math.sin(now * 2.2 + ps.swayPhase) * 1.2;
      }

      let aizuchiNodY = 0, aizuchiTiltZ = 0;
      if (talk.nodTimer > 0) {
        talk.nodTimer = Math.max(0, talk.nodTimer - dt);
        const u = 1 - talk.nodTimer / Math.max(0.1, talk.nodDur);
        const bodyEnv = u < 0.28 ? Math.pow(Math.sin((u / 0.28) * Math.PI * 0.5), 1.25) : Math.pow(Math.cos(((u - 0.28) / 0.72) * Math.PI * 0.5), 1.35);
        const uSh = Math.max(0, Math.min(1, (u - 0.06) / 0.94));
        const shEnv = uSh < 0.30 ? Math.pow(Math.sin((uSh / 0.30) * Math.PI * 0.5), 1.2) : Math.pow(Math.cos(((uSh - 0.30) / 0.70) * Math.PI * 0.5), 1.35);
        talk.dropBodyY = 28 * talk.nodAmp * bodyEnv;
        talk.dropShoulderY = 18 * talk.nodAmp * shEnv;
        aizuchiNodY = -12.5 * talk.nodAmp * bodyEnv;
        aizuchiTiltZ = 5.2 * talk.nodAmp * talk.nodTiltDir * bodyEnv;
        if (u >= 0.24 && !talk.nodBounced) {
          talk.nodBounced = true;
          const gFac = Math.sqrt(this.config.gravity);
          phys.chestY.impulse(310 * talk.nodAmp * this.config.chestAmt * gFac);
          phys.chestX.impulse(talk.nodTiltDir * 34 * talk.nodAmp * this.config.chestAmt);
          phys.chestRibY.impulse(88 * talk.nodAmp * this.config.chestAmt * gFac);
          phys.chestRibVL.impulse(-26 * talk.nodAmp * this.config.chestAmt);
          phys.chestRibVR.impulse(26 * talk.nodAmp * this.config.chestAmt);
          phys.skirtFlare.impulse(56 * talk.nodAmp * this.config.skirtAmt);
          phys.apronFlare.impulse(46 * talk.nodAmp * this.config.skirtAmt);
          phys.skirtX.impulse(14 * talk.nodAmp * talk.nodTiltDir * this.config.skirtAmt);
        }
      } else {
        talk.dropBodyY *= Math.max(0, 1 - dt * 14);
        talk.dropShoulderY *= Math.max(0, 1 - dt * 14);
      }
      const dropVelY = (talk.dropBodyY - (prev.DropY || 0)) / Math.max(dt, 0.004);
      prev.DropY = talk.dropBodyY;
      const dropAir = Math.min(1.0, Math.max(0, dropVelY / 230));

      headpat.energy = Math.max(0, headpat.energy - dt * 0.55);
      const pat = Math.min(1, headpat.energy);
      if (pat > 0.25) {
        headpat.sparkleTimer -= dt;
        if (headpat.sparkleTimer <= 0) {
          headpat.sparkleTimer = 0.26;
          actor.particles.push({
            x: actor.spec.pivots.cx + (Math.random() - 0.5) * 240,
            y: actor.spec.pivots.faceCy - 210 + (Math.random() - 0.5) * 60,
            vx: (Math.random() - 0.5) * 50, vy: -55 - Math.random() * 45,
            size: 28 + Math.random() * 16, life: 1.0, decay: 0.72,
            rot: (Math.random() - 0.5) * 0.5, kind: Math.random() < 0.65 ? 'heart' : 'sparkle',
          });
        }
      }

      const tx = actor.gazeTarget ? actor.gazeTarget.x : ((this.config.pointerGaze && this._ptr.inside) ? this._ptr.nx : 0);
      const ty = actor.gazeTarget ? actor.gazeTarget.y : ((this.config.pointerGaze && this._ptr.inside) ? this._ptr.ny : 0);
      const hasExternalGaze = !!(actor.gazeTarget || (this.config.pointerGaze && this._ptr.inside));

      const tgtAX = (ov.AngleX !== undefined ? ov.AngleX : 0) + tx * 18 + iHX + mHX + socialHeadX;
      const tgtAY = (ov.AngleY !== undefined ? ov.AngleY : 0) + ty * 13 + iHY + mHY + talkNod + socialNodY + aizuchiNodY + (exprCurrent.AngleY || 0) - pat * 3;
      const tgtAZ = (ov.AngleZ !== undefined ? ov.AngleZ : 0) + tx * 5.5 + iHZ + mHZ + talkTilt + socialHeadZ + aizuchiTiltZ + (exprCurrent.AngleZ || 0) + pat * 6 * Math.sin(now * 3.1);
      const tgtBX = (ov.BodyAngleX !== undefined ? ov.BodyAngleX : 0) + tx * 5.5 + iBX + socialHeadX * 0.22;
      const tgtBZ = (ov.BodyAngleZ !== undefined ? ov.BodyAngleZ : 0) + tx * 2.5 + iBZ + mBZ;
      const tgtEX = (ov.EyeBallX !== undefined ? ov.EyeBallX : 0) + (hasExternalGaze ? tx * 0.90 : auto.saccadeX) + socialLookX;
      const tgtEY = (ov.EyeBallY !== undefined ? ov.EyeBallY : 0) + (hasExternalGaze ? ty * 0.75 : auto.saccadeY);
      const baseEL = ov.EyeLOpen !== undefined ? ov.EyeLOpen : exprCurrent.EyeLOpen;
      const baseER = ov.EyeROpen !== undefined ? ov.EyeROpen : exprCurrent.EyeROpen;
      const tgtEL = Math.max(0, baseEL * auto.blinkVal);
      const tgtER = Math.max(0, baseER * auto.blinkVal);
      const tgtBrowY = (ov.BrowY !== undefined ? ov.BrowY : exprCurrent.BrowY) + ty * 0.14 + pat * 0.25;
      const baseBlush = actor.blushManual !== null ? actor.blushManual : (ov.Blush !== undefined ? ov.Blush : exprCurrent.Blush);
      const tgtBlush = Math.min(3.0, Math.max(0, baseBlush + actor.blushBoost + pat * 0.75));
      const tgtBreath = ov.Breath !== undefined ? ov.Breath : idleBreath;
      const tgtALU = Math.max(-5, Math.min(30,  (ov.ArmLUpper || 0) + mArmLU));
      const tgtALL = Math.max(0,  Math.min(175, (ov.ArmLLower || 0) + mArmLL));
      const tgtARU = Math.max(-5, Math.min(30,  (ov.ArmRUpper || 0) + mArmRU));
      const tgtARL = Math.max(0,  Math.min(175, (ov.ArmRLower || 0) + mArmRL));

      const sm = Math.min(1, dt * 12), smF = Math.min(1, dt * 22), smArm = Math.min(1, dt * 18);
      p.AngleX += (tgtAX - p.AngleX) * sm; p.AngleY += (tgtAY - p.AngleY) * sm; p.AngleZ += (tgtAZ - p.AngleZ) * sm;
      p.BodyAngleX += (tgtBX - p.BodyAngleX) * (sm * 0.72); p.BodyAngleZ += (tgtBZ - p.BodyAngleZ) * (sm * 0.72);
      p.Breath += (tgtBreath - p.Breath) * sm;
      p.EyeLOpen += (tgtEL - p.EyeLOpen) * smF; p.EyeROpen += (tgtER - p.EyeROpen) * smF;
      p.EyeBallX += (Math.max(-1, Math.min(1, tgtEX)) - p.EyeBallX) * smF;
      p.EyeBallY += (Math.max(-1, Math.min(1, tgtEY)) - p.EyeBallY) * smF;
      p.BrowY += (tgtBrowY - p.BrowY) * sm; p.Blush += (tgtBlush - p.Blush) * sm;
      p.ArmLUpper += (tgtALU - p.ArmLUpper) * sm; p.ArmLLower += (tgtALL - p.ArmLLower) * smArm;
      p.ArmRUpper += (tgtARU - p.ArmRUpper) * sm; p.ArmRLower += (tgtARL - p.ArmRLower) * smArm;

      let jumpAirFlow = 0, jumpAccY = 0;
      if (jump.active) {
        if (jump.delay > 0) jump.delay = Math.max(0, jump.delay - dt);
        else if (jump.phase === 'crouch') {
          jump.t += dt;
          jump.crouch = Math.sin(Math.min(1, jump.t / 0.11) * Math.PI * 0.5);
          jump.y = jump.crouch * 36;
          if (jump.t >= 0.11) {
            jump.phase = 'air'; jump.crouch = 0; jump.vy = -860 * Math.sqrt(this.config.gravity);
            phys.chestY.impulse(175 * this.config.chestAmt); phys.hairBackY.impulse(26); phys.bangsY.impulse(24);
          }
        } else if (jump.phase === 'air') {
          jump.vy += 2900 * this.config.gravity * dt;
          jump.y += jump.vy * dt;
          if (jump.vy > -120) jumpAirFlow = Math.min(1.4, Math.max(0, (jump.vy + 120) / 760));
          if (jump.y >= 0 && jump.vy > 0) {
            const impact = Math.min(1.3, jump.vy / 850);
            jump.y = 0; jump.vy = 0; jump.active = false; jump.phase = 'idle';
            phys.bounceY.impulse(310 * impact);
            phys.chestY.impulse(340 * impact * this.config.chestAmt);
            phys.skirtFlare.impulse(68 * impact * this.config.skirtAmt);
            phys.apronFlare.impulse(56 * impact * this.config.skirtAmt);
            phys.hairBackY.impulse(38 * impact); phys.bangsY.impulse(34 * impact);
          }
        }
        jumpAccY = (jump.vy - prev.JumpVy) / Math.max(dt, 0.004);
      } else { jump.y *= Math.max(0, 1 - dt * 16); jump.crouch *= Math.max(0, 1 - dt * 16); }
      prev.JumpVy = jump.vy;

      const vx = (p.AngleX - prev.HX) / Math.max(dt, 0.004);
      const vy = (p.AngleY - prev.HY) / Math.max(dt, 0.004);
      const vz = (p.AngleZ - prev.HZ) / Math.max(dt, 0.004);
      const vbz = (p.BodyAngleZ - prev.BZ) / Math.max(dt, 0.004);
      const vex = (p.EyeBallX - prev.EX) / Math.max(dt, 0.004);
      const vey = (p.EyeBallY - prev.EY) / Math.max(dt, 0.004);
      const vBreath = (p.Breath - prev.Breath) / Math.max(dt, 0.004);
      prev.HX = p.AngleX; prev.HY = p.AngleY; prev.HZ = p.AngleZ;
      prev.BZ = p.BodyAngleZ; prev.EX = p.EyeBallX; prev.EY = p.EyeBallY; prev.Breath = p.Breath;

      const ph = ps.swayPhase;
      const windGust = this.config.windAmt > 0.005 ? this.config.windAmt * (12 + 7 * Math.sin(now * 2.4 + ph * 0.4) + 4 * Math.sin(now * 5.7 + ph)) : 0;
      if (this.config.physics) {
        const g = this.config.gravity;
        const hDrive = -vx * 0.16 - vz * 0.28 - p.AngleZ * 0.68 * g + windGust;
        phys.hairBackX.step(hDrive * 1.15 + Math.sin(now * 1.1 + ph) * 1.2, dt);
        phys.hairBackY.step(-vy * 0.09 + (p.Breath - 0.5) * 3.5 - jumpAirFlow * 26, dt);
        phys.backSideVL.step(hDrive * 1.40 + Math.sin(now * 1.25 + 0.3 + ph) * 2.2 - jumpAirFlow * 22, dt);
        phys.backSideVR.step(hDrive * 1.40 - Math.sin(now * 1.25 + 1.1 + ph) * 2.2 + jumpAirFlow * 22, dt);
        phys.sideHairVL.step(hDrive * 1.12 + Math.sin(now * 1.45 + ph) * 1.4 - jumpAirFlow * 12, dt);
        phys.sideHairVR.step(hDrive * 1.12 - Math.sin(now * 1.45 + 0.7 + ph) * 1.4 + jumpAirFlow * 12, dt);
        phys.bangsX.step(-vx * 0.28 - vz * 0.46 - p.AngleZ * 0.85 * g + windGust * 1.45 + Math.sin(now * 1.65 + ph) * 2.4, dt);
        phys.bangsY.step(-vy * 0.14 + (p.Breath - 0.5) * 4.5 - jumpAirFlow * 24, dt);
        phys.ribVL.step(hDrive * 1.1 + Math.sin(now * 1.7 + ph) * 1.8 - jumpAirFlow * 10, dt);
        phys.ribVR.step(hDrive * 1.1 - Math.sin(now * 1.7 + 0.6 + ph) * 1.8 + jumpAirFlow * 10, dt);

        const bDrive = -vbz * 0.25 - p.BodyAngleZ * 0.60 * g + windGust * 0.85;
        phys.tieVL.step(bDrive + Math.sin(now * 1.45 + ph) * 1.2, dt);
        phys.tieVR.step(bDrive - Math.sin(now * 1.45 + 0.5 + ph) * 1.2, dt);
        phys.skirtX.step(bDrive * 1.35 + Math.sin(now * 1.0 + ph) * 1.5, dt);
        phys.apronX.step(bDrive * 1.15 + Math.sin(now * 1.1 + 0.4 + ph) * 1.2, dt);
        const flareTgt = (jumpAirFlow * 44 + dropAir * 26 + this.config.windAmt * (8 + 5 * Math.sin(now * 3.8 + ph))) * this.config.skirtAmt;
        phys.skirtFlare.step(flareTgt, dt);
        phys.apronFlare.step(flareTgt * 0.88, dt);

        phys.chestY.step((-vBreath * 2.2 - jumpAirFlow * 11 - dropAir * 8 - Math.max(-18, Math.min(18, jumpAccY * 0.004))) * this.config.chestAmt, dt);
        phys.chestX.step((-vbz * 0.14 - p.BodyAngleZ * 0.18) * this.config.chestAmt, dt);
        const vChestY = (phys.chestY.x - prev.ChestY) / Math.max(dt, 0.004);
        const vChestX = (phys.chestX.x - prev.ChestX) / Math.max(dt, 0.004);
        prev.ChestY = phys.chestY.x; prev.ChestX = phys.chestX.x;
        const chestKick = (Math.abs(phys.chestY.x) * 0.10 + Math.max(0, phys.chestY.x) * 0.14) * this.config.chestAmt;
        phys.chestRibY.step(phys.chestY.x * 0.22 - Math.max(-10, Math.min(10, vChestY * 0.032)) - jumpAirFlow * 6, dt);
        phys.chestRibVL.step(bDrive * 0.52 - vChestX * 0.05 - chestKick - jumpAirFlow * 6 + Math.sin(now * 2.1 + ph) * 0.45, dt);
        phys.chestRibVR.step(bDrive * 0.52 - vChestX * 0.05 + chestKick + jumpAirFlow * 6 - Math.sin(now * 2.1 + 0.6 + ph) * 0.45, dt);
        phys.armL.step(-vbz * 0.08 - p.BodyAngleZ * 0.18 - jumpAirFlow * 8, dt);
        phys.armR.step(-vbz * 0.08 - p.BodyAngleZ * 0.18 + jumpAirFlow * 8, dt);
        phys.bounceY.step(0, dt); phys.shoulderDrop.step(0, dt);
      }

      // Data-driven emotion ear pair muscle simulation (zero hardcoded character IDs!)
      const earAcc = (actor.spec.accessories || []).find(a => a.type === 'emotion_ear_pair');
      if (earAcc) {
        const em = earAcc.emotions || {};
        const perkList = em.perk || ['surprised', 'angry'];
        const happyList = em.happyWiggle || ['smile', 'smile_close'];
        const droopList = em.droop || ['shy', 'jitome', 'suneru', 'sleep', 'sleepy'];
        const flatList = em.flatten || ['sad', 'kiss', 'kiss2', 'kiss3'];

        const earExpr = actor.sleeping ? 'sleep' : actor.currentExpr;
        if (earExpr !== auto.earPrevExpr) {
          auto.earHappyPending = happyList.includes(earExpr);
          auto.earHappyT = 0;
          auto.earPrevExpr = earExpr;
        }
        if (auto.earHappyPending && Math.abs(phys.earL.x) < 0.06 && Math.abs(phys.earR.x) < 0.06) {
          auto.earHappyPending = false; auto.earHappyT = 0.52;
        }
        let happyWave = 0;
        if (auto.earHappyT > 0) {
          auto.earHappyT = Math.max(0, auto.earHappyT - dt);
          const hu = 1 - auto.earHappyT / 0.52;
          happyWave = Math.sin(hu * Math.PI * 4) * smoothstep(0, 0.08, hu) * (1 - smoothstep(0.92, 1.0, hu)) * 0.14;
        }
        auto.earHappyOffset = happyWave;

        let earEmotion = 0;
        if (perkList.includes(earExpr)) earEmotion = earAcc.perkAngle !== undefined ? earAcc.perkAngle : -0.22;
        else if (droopList.includes(earExpr)) earEmotion = earAcc.droopAngle !== undefined ? earAcc.droopAngle : 0.42;
        else if (flatList.includes(earExpr)) earEmotion = earAcc.flattenAngle !== undefined ? earAcc.flattenAngle : 0.78;
        const patFold = pat * 0.24;

        if (this.config.idle && !actor.sleeping && auto.earHappyT <= 0 && !auto.earHappyPending && auto.earTwitchT <= 0) {
          auto.earTwitchTimer -= dt;
          if (auto.earTwitchTimer <= 0) {
            auto.earTwitchTimer = 3.2 + Math.random() * 4.5;
            auto.earTwitchSide = Math.random() < 0.5 ? 'L' : 'R';
            auto.earTwitchT = 0.20;
          }
        }
        let twL = 0, twR = 0;
        if (auto.earTwitchT > 0) {
          auto.earTwitchT = Math.max(0, auto.earTwitchT - dt);
          const flick = Math.sin((1 - auto.earTwitchT / 0.20) * Math.PI) * 0.15;
          if (auto.earTwitchSide === 'L') twL = -flick; else twR = flick;
        }
        auto.earTwitchOffL = twL; auto.earTwitchOffR = twR;
        const earFollow = 1 - Math.exp(-15 * dt);
        phys.earL.x += (-(earEmotion + patFold) - phys.earL.x) * earFollow;
        phys.earR.x += (+(earEmotion + patFold) - phys.earR.x) * earFollow;
      }

      if (this.config.eyeJiggle) {
        phys.eyeHlX.step(-vex * 0.32 - vx * 0.025, dt);
        phys.eyeHlY.step(vey * 0.32 + vy * 0.025, dt);
      } else { phys.eyeHlX.x *= 0.8; phys.eyeHlY.x *= 0.8; }

      for (let i = actor.particles.length - 1; i >= 0; i--) {
        const pt = actor.particles[i];
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 20 * dt; pt.life -= pt.decay * dt;
        if (pt.life <= 0) actor.particles.splice(i, 1);
      }
    }

    // -----------------------------------------------------------------------
    // RENDERING
    // -----------------------------------------------------------------------
    _resolveSlot(act, visibleList) {
      if (act.slot) return act.slot;
      const list = visibleList || this.actorOrder.map(id => this.actors.get(id)).filter(a => a && a.visible && a.loaded);
      const count = Math.max(1, list.length);
      const idx = Math.max(0, list.indexOf(act));
      const sw = this.width / count;
      return { x: idx * sw, y: 0, w: sw, h: this.height, camera: act.slotCamera || this.defaultCamera, portraitBox: null, clip: count > 1 };
    }

    _computeSlotTransform(act, slot) {
      const spec = act.spec;
      const camMode = slot.camera || this.defaultCamera;
      if (camMode === 'portrait' || (typeof camMode === 'object' && camMode.viewH)) {
        const pb = (typeof camMode === 'object' && camMode.viewH) ? camMode : (slot.portraitBox || spec.portraitBox);
        const fitH = Math.min(slot.h, slot.w / 0.75);
        const scale = (fitH / pb.viewH) * act.viewScale;
        return {
          tx: slot.x + slot.w * 0.5 + act.viewPanX,
          ty: slot.y + slot.h - fitH + fitH * 0.03 + act.viewPanY,
          scale,
          ox: spec.pivots.cx,
          oy: pb.headTop,
        };
      }
      const preset = (typeof camMode === 'object' && camMode.zoom) ? camMode : (spec.cameras[camMode] || spec.cameras.bust);
      const baseFit = Math.min(slot.w / spec.world.width, slot.h / spec.world.height) * 0.98;
      const scale = baseFit * preset.zoom * act.viewScale;
      return {
        tx: slot.x + slot.w * 0.5 + act.viewPanX,
        ty: slot.y + slot.h * 0.5 + act.viewPanY,
        scale,
        ox: preset.fx,
        oy: preset.fy,
      };
    }

    _drawBackground(ctx, W, H) {
      const bg = this.background;
      if (!bg || bg === 'transparent') return;
      if (typeof bg === 'string') {
        const themes = {
          dark: [10/255, 14/255, 26/255, 1], royal: [15/255, 23/255, 42/255, 1],
          rose: [42/255, 24/255, 44/255, 1], green: [0, 177/255, 64/255, 1],
        };
        const c = themes[bg];
        if (c) {
          if (ctx.isWebGL) ctx.fillRectRGBA(0, 0, W, H, c[0], c[1], c[2], c[3]);
          else { ctx.fillStyle = `rgb(${Math.round(c[0]*255)},${Math.round(c[1]*255)},${Math.round(c[2]*255)})`; ctx.fillRect(0, 0, W, H); }
        }
        return;
      }
      if (bg.image && bg.image.complete && bg.image.naturalWidth > 0) {
        const iw = bg.image.naturalWidth, ih = bg.image.naturalHeight;
        const s = bg.fit === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
        ctx.drawImage(bg.image, (W - iw * s) * 0.5, (H - ih * s) * 0.5, iw * s, ih * s);
      }
    }

    _renderAll() {
      const ctx = this.ctx;
      if (!ctx) return;
      const W = this.width, H = this.height;
      ctx.clearRect(0, 0, W, H);
      this._drawBackground(ctx, W, H);

      const visibleActors = this.actorOrder.map(id => this.actors.get(id)).filter(a => a && a.visible && a.loaded);
      const isDuo = visibleActors.length > 1;

      for (let i = 0; i < visibleActors.length; i++) {
        const act = visibleActors[i];
        const slot = this._resolveSlot(act, visibleActors);
        const tr = this._computeSlotTransform(act, slot);

        ctx.save();
        if (slot.clip) { ctx.beginPath(); ctx.rect(slot.x, slot.y, slot.w, slot.h); ctx.clip(); }
        if (ctx.isWebGL) ctx.globalBrightness = act.curBrightness;
        else if (act.curBrightness < 0.99) ctx.filter = `brightness(${act.curBrightness.toFixed(3)})`;

        ctx.translate(tr.tx, tr.ty);
        ctx.scale(tr.scale, tr.scale);
        ctx.translate(-tr.ox, -tr.oy);

        this._renderSingleActor(ctx, act, isDuo, i);

        for (const pt of act.particles) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          const emoji = pt.kind === 'kiss' ? '💋' : (pt.kind === 'heart' ? '💗' : '✨');
          if (ctx.isWebGL) ctx.drawEmoji(emoji, pt.size);
          else { ctx.font = `${Math.round(pt.size)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(emoji, 0, 0); }
          ctx.restore();
        }

        if (!ctx.isWebGL && act.curBrightness < 0.99) ctx.filter = 'none';
        ctx.restore();
      }
    }

    _renderSingleActor(ctx, ACT, isDuo, slotIndex) {
      const spec = ACT.spec;
      const MANIFEST = spec.parts;
      const imgs = registry.images.get(spec.id);
      if (!MANIFEST || !imgs) return;

      const hasPart = (k) => !!(k && MANIFEST[k] && imgs[k]);
      const pickPart = (...keys) => { for (const k of keys) if (hasPart(k)) return k; return null; };
      const accOn = (slotKey) => ACT.accessoriesEnabled[slotKey] !== false;

      const drawLayer = (key, opts = {}) => {
        const m = MANIFEST[key], img = imgs[key];
        if (!m || !img) return;
        const alpha = opts.alpha !== undefined ? opts.alpha : m.opacity;
        if (alpha <= 0.004) return;
        const dx = opts.dx || 0, dy = opts.dy || 0, rot = opts.rot || 0;
        const sx = opts.sx !== undefined ? opts.sx : 1, sy = opts.sy !== undefined ? opts.sy : 1;
        const px = opts.px !== undefined ? opts.px : m.cx, py = opts.py !== undefined ? opts.py : m.cy;
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.translate(px + dx, py + dy);
        if (rot) ctx.rotate(rot);
        if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
        ctx.drawImage(img, m.x - px, m.y - py, m.w, m.h);
        ctx.restore();
      };

      const drawWarpedLayer = (key, cols, rows, deformFn, opts = {}) => {
        const m = MANIFEST[key], img = imgs[key];
        if (!m || !img) return;
        const alpha = opts.alpha !== undefined ? opts.alpha : m.opacity;
        if (alpha <= 0.004) return;
        if (ctx.isWebGL) { ctx.drawWarpedMesh(img, m, cols, rows, deformFn, alpha); return; }
        ctx.save();
        ctx.globalAlpha *= alpha;
        const pts = []; let maxD = 0;
        for (let r = 0; r <= rows; r++) {
          const vn = r / rows, my = m.y + vn * m.h, row = [];
          for (let c = 0; c <= cols; c++) {
            const un = c / cols, mx = m.x + un * m.w;
            const [dx, dy] = deformFn(mx, my, un, vn);
            if (Math.abs(dx) + Math.abs(dy) > maxD) maxD = Math.abs(dx) + Math.abs(dy);
            row.push({ x: mx + dx, y: my + dy, u: un * img.width, v: vn * img.height });
          }
          pts.push(row);
        }
        if (maxD < 0.25) { ctx.drawImage(img, m.x, m.y, m.w, m.h); ctx.restore(); return; }
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const tl = pts[r][c], tr = pts[r][c+1], bl = pts[r+1][c], br = pts[r+1][c+1];
            drawTexturedTriangle(ctx, img, tl.x, tl.y, tr.x, tr.y, bl.x, bl.y, tl.u, tl.v, tr.u, tr.v, bl.u, bl.v);
            drawTexturedTriangle(ctx, img, tr.x, tr.y, br.x, br.y, bl.x, bl.y, tr.u, tr.v, br.u, br.v, bl.u, bl.v);
          }
        }
        ctx.restore();
      };

      const { p, phys, jump, headpat, auto } = ACT;
      const pv = spec.pivots;
      const st = spec.stacking;
      const CX = pv.cx;
      const ax = p.AngleX / 30, ay = p.AngleY / 30;
      const azRad = (p.AngleZ * Math.PI) / 180;
      const bx = p.BodyAngleX / 15, bzRad = (p.BodyAngleZ * Math.PI) / 180;
      const breath = p.Breath, breathY = -(breath - 0.5) * 11, breathSc = 1 + (breath - 0.5) * 0.012;
      const bounce = phys.bounceY.x;
      const totalY = jump.y + bounce + (ACT.talk ? ACT.talk.dropBodyY : 0) + (ACT.paramOverrides.BodyDropY || 0);
      const pat = Math.min(1, headpat.energy);
      const nowSec = this._simTime;
      const of = ACT.outfit;
      const isDefaultOutfit = (of === 'default' || of === 'maid');
      const outfitMeta = ACT.outfitMeta;
      const inheritBase = !isDefaultOutfit && (
        (outfitMeta && outfitMeta.inheritBase) || !hasPart(`${of}_torso`) || !hasPart(`${of}_bottom`)
      );

      const pickOutfitPart = (slot, defaultKey, fallbackKey = null) => {
        if (isDefaultOutfit) return defaultKey;
        const customKey = `${of}_${slot}`;
        return hasPart(customKey) ? customKey : fallbackKey;
      };

      // 1. LEGS
      const hasOuterCoat = !isDefaultOutfit && hasPart(`${of}_outer_torso`);
      const hasShawl = !isDefaultOutfit && hasPart(`${of}_shawl`);
      const sleeveHangL = isDefaultOutfit
        ? (hasPart('sleeve_hang_vl') ? 'sleeve_hang_vl' : null)
        : (hasPart(`${of}_sleeve_hang_vl`) ? `${of}_sleeve_hang_vl` : (inheritBase && hasPart('sleeve_hang_vl') ? 'sleeve_hang_vl' : null));
      const sleeveHangR = isDefaultOutfit
        ? (hasPart('sleeve_hang_vr') ? 'sleeve_hang_vr' : null)
        : (hasPart(`${of}_sleeve_hang_vr`) ? `${of}_sleeve_hang_vr` : (inheritBase && hasPart('sleeve_hang_vr') ? 'sleeve_hang_vr' : null));
      const hasSleeveHang = !!(sleeveHangL || sleeveHangR);
      const hasOutfitSleeveHang = !isDefaultOutfit && (hasPart(`${of}_sleeve_hang_vl`) || hasPart(`${of}_sleeve_hang_vr`));
      const showOuter = hasOuterCoat && accOn('apron');
      const showShawl = hasShawl && accOn('apron');
      const showBag = !isDefaultOutfit && accOn('apron');
      const hasFullLegs = !isDefaultOutfit && hasPart(`${of}_full_legs`);
      const hasTights = !isDefaultOutfit && (hasPart(`${of}_tights`) || hasFullLegs);
      const hasInnerNeck = !isDefaultOutfit && hasPart(`${of}_inner_neck_back`);
      const clipTorsoNeck = hasInnerNeck || hasOutfitSleeveHang || hasShawl;
      const crouchSquash = Math.max(0.90, Math.min(1.04, 1 - Math.max(0, jump.y + bounce) * 0.0009));
      const legOpts = { dy: Math.min(0, jump.y), px: CX, py: pv.footY, sx: 1 / Math.sqrt(crouchSquash), sy: crouchSquash };
      if (!hasFullLegs && hasPart('legs_naked')) drawLayer('legs_naked', legOpts);
      if (!isDefaultOutfit && (hasFullLegs || hasPart(`${of}_tights`) || hasPart(`${of}_socks`) || hasPart(`${of}_boots`))) {
        if (hasFullLegs) drawLayer(`${of}_full_legs`, legOpts);
        if (hasPart(`${of}_tights`)) drawLayer(`${of}_tights`, legOpts);
        if (hasPart(`${of}_socks`)) drawLayer(`${of}_socks`, legOpts);
        if (hasPart(`${of}_boots`)) drawLayer(`${of}_boots`, legOpts);
      } else {
        const legKey = pickOutfitPart('leg', 'leg', (inheritBase || !hasPart('legs_naked')) ? 'leg' : null);
        if (legKey) drawLayer(legKey, legOpts);
      }

      // UPPER BODY ROOT
      ctx.save();
      ctx.translate(CX, pv.waistY + totalY);
      ctx.rotate(bzRad);
      ctx.translate(bx * 14, breathY * 0.5);
      ctx.translate(-CX, -pv.waistY);

      // 2. BACK HAIR & BACK PROPS (e.g. tail/wings)
      for (const acc of spec.accessories) {
        if (acc.type === 'back_prop' && accOn(acc.slot || acc.id) && hasPart(acc.part)) {
          drawWarpedLayer(acc.part, 2, 4, (mx, my, u, v) => {
            const b = v * v;
            const wag = Math.sin(nowSec * (acc.wagSpeed || 3.2)) * (acc.wagAmp || 12) * b;
            return [phys.skirtX.x * b * 1.4 + wag, breathY * 0.3];
          });
        }
      }
      ctx.save();
      ctx.translate(CX, pv.neckY); ctx.rotate(azRad * 0.9);
      ctx.translate(ax * 6, -ay * 5 + breathY * 0.45); ctx.translate(-CX, -pv.neckY);
      const centerBackKey = hasPart('hair_back_center') ? 'hair_back_center' : 'hair_back';
      drawWarpedLayer(centerBackKey, 3, 5, (mx, my, u, v) => {
        const b = v * v; return [-ax * 14 + phys.hairBackX.x * b * 2.0, ay * 9 + phys.hairBackY.x * b * 0.65];
      });
      if (hasPart('hair_back_right')) {
        drawWarpedLayer('hair_back_right', 3, 5, (mx, my, u, v) => {
          const b = v * v;
          const fl = Math.sin(v * Math.PI * 1.4 + nowSec * 4.5 + 1.1) * (this.config.windAmt * 7 + Math.abs(phys.backSideVR.x) * 0.14) * b;
          return [-ax * 12 + phys.backSideVR.x * b * 2.6 + fl, ay * 8 + phys.hairBackY.x * b * 0.85];
        });
      }
      if (hasPart('hair_back_left')) {
        drawWarpedLayer('hair_back_left', 3, 5, (mx, my, u, v) => {
          const b = v * v;
          const fl = Math.sin(v * Math.PI * 1.4 + nowSec * 4.5) * (this.config.windAmt * 7 + Math.abs(phys.backSideVL.x) * 0.14) * b;
          return [-ax * 12 + phys.backSideVL.x * b * 2.6 + fl, ay * 8 + phys.hairBackY.x * b * 0.85];
        });
      }
      ctx.restore();

      const cYMax = 34 * Math.max(0, this.config.chestAmt), cXMax = 18 * Math.max(0, this.config.chestAmt);
      const cY = cYMax > 0.01 ? Math.max(-cYMax, Math.min(cYMax, phys.chestY.x)) : 0;
      const cX = cXMax > 0.01 ? Math.max(-cXMax, Math.min(cXMax, phys.chestX.x)) : 0;
      const drawChestBounce = (key, dxBase, dyBase) => {
        if (!hasPart(key)) return;
        const brPy = pv.waistY || 1200;
        const bSc = breathSc - 1;
        if (Math.abs(cY) > 0.04 || Math.abs(cX) > 0.04) {
          const topPin = pv.chestTopY || (pv.chestY - 170), botPin = pv.chestBotY || (pv.chestY + 175);
          drawWarpedLayer(key, 8, 8, (mx, my) => {
            const dxC = (mx - CX) / pv.chestRx, dyC = (my - pv.chestY) / pv.chestRy;
            const w = Math.exp(-Math.pow(Math.abs(dxC), 2.4) * 1.15) * Math.exp(-dyC * dyC * 1.15) * smoothstep(topPin, topPin + 75, my) * (1 - smoothstep(botPin - 65, botPin, my));
            return [
              dxBase + (mx - CX) * bSc + cX * w + (mx - CX) * (cY * 0.0032) * w,
              dyBase + (my - brPy) * bSc + cY * w,
            ];
          });
        } else {
          drawLayer(key, { dx: dxBase, dy: dyBase, px: CX, py: brPy, sx: breathSc, sy: breathSc });
        }
      };

      const DEG2RAD = Math.PI / 180;
      const mirrorActionArm = (isDuo && auto.motion && (
        (slotIndex === 0 && (auto.motion.type === 'peace' || auto.motion.type === 'wave' || auto.motion.type === 'kiss')) ||
        (slotIndex === 1 && auto.motion.type === 'point')
      ));
      const aLU = Math.max(-5, Math.min(30,  mirrorActionArm ? p.ArmRUpper : p.ArmLUpper));
      const aLL = Math.max(0,  Math.min(175, mirrorActionArm ? p.ArmRLower : p.ArmLLower));
      const aRU = Math.max(-5, Math.min(30,  mirrorActionArm ? p.ArmLUpper : p.ArmRUpper));
      const aRL = Math.max(0,  Math.min(175, mirrorActionArm ? p.ArmLLower : p.ArmRLower));
      const hL  = mirrorActionArm ? ACT.handR : ACT.handL;
      const hR  = mirrorActionArm ? ACT.handL : ACT.handR;

      const shDropY = Math.max(-5, Math.min(28, phys.shoulderDrop.x * 0.55 + (ACT.talk ? ACT.talk.dropShoulderY : 0) + (ACT.paramOverrides.ShoulderDropY || 0)));
      const shRelaxRad = Math.max(0, shDropY) * 0.0028;
      const shLRot =  aLU * DEG2RAD + phys.armL.x * 0.015 + (breath - 0.5) * 0.018 - shRelaxRad;
      const elLRot =  aLL * DEG2RAD + phys.armL.x * 0.010;
      const shRRot = -aRU * DEG2RAD + phys.armR.x * 0.015 - (breath - 0.5) * 0.018 + shRelaxRad;
      const elRRot = -aRL * DEG2RAD + phys.armR.x * 0.010;

      const useOnePieceArmL = !isDefaultOutfit && hasPart(`${of}_arm_vl`) && !hasPart(`${of}_arm_upper_vl`);
      const useOnePieceArmR = !isDefaultOutfit && hasPart(`${of}_arm_vr`) && !hasPart(`${of}_arm_upper_vr`);
      const armUpL = isDefaultOutfit ? 'arm_upper_vl' : (hasPart(`${of}_arm_upper_vl`) ? `${of}_arm_upper_vl` : (inheritBase ? 'arm_upper_vl' : null));
      const armLoL = isDefaultOutfit ? 'arm_lower_vl' : (hasPart(`${of}_arm_lower_vl`) ? `${of}_arm_lower_vl` : (inheritBase ? 'arm_lower_vl' : null));
      const armUpR = isDefaultOutfit ? 'arm_upper_vr' : (hasPart(`${of}_arm_upper_vr`) ? `${of}_arm_upper_vr` : (inheritBase ? 'arm_upper_vr' : null));
      const armLoR = isDefaultOutfit ? 'arm_lower_vr' : (hasPart(`${of}_arm_lower_vr`) ? `${of}_arm_lower_vr` : (inheritBase ? 'arm_lower_vr' : null));

      const usingBaseArms = isDefaultOutfit || (inheritBase && !useOnePieceArmL && !useOnePieceArmR && !hasPart(`${of}_arm_upper_vl`) && !hasPart(`${of}_arm_lower_vl`));
      const usingBaseTorso = isDefaultOutfit || (inheritBase && !hasPart(`${of}_torso`));
      const usingBaseBottom = isDefaultOutfit || (inheritBase && !hasPart(`${of}_bottom`));
      const upperAboveLower = usingBaseArms ? !!st.armUpperAboveLower : !!(outfitMeta && outfitMeta.armUpperAboveLower);
      const skirtAboveTorso = (usingBaseTorso && usingBaseBottom) ? !!st.skirtAboveTorso : !!(outfitMeta && outfitMeta.skirtAboveTorso);
      const shawlBackY = (outfitMeta && outfitMeta.shawlBackY) ? outfitMeta.shawlBackY : 642;
      const elbowR = hasSleeveHang ? 140 : (pv.elbowR || 60);

      const armAccSway = spec.armAccSway || { upper: true, lower: true, lowerBack: false };
      const drawArmAcc = (accKey, totalArmRot, swayOn, armSpringX, phaseOff, requireAccToggle = true) => {
        if (!accKey || (requireAccToggle && !accOn('arm_acc')) || !hasPart(accKey)) return;
        if (!swayOn || !this.config.physics) {
          drawLayer(accKey);
          return;
        }
        const hm = MANIFEST[accKey];
        const hingeX = hm.cx;
        const hingeY = hm.y + Math.min(28, hm.h * 0.14);
        const gravWeight = Math.min(1.0, 0.72 * Math.sqrt(Math.max(0.25, this.config.gravity)));
        const rawCounter = -(totalArmRot + bzRad * 0.85) * gravWeight;
        const counterAng = Math.max(-0.72, Math.min(0.72, rawCounter));
        drawWarpedLayer(accKey, 2, 5, (mx, my, u, v) => {
          const b = v * v;
          const ang = counterAng * smoothstep(0.08, 0.95, v);
          const rx = mx - hingeX, ry = my - hingeY;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const gDx = (hingeX + rx * ca - ry * sa) - mx;
          const gDy = (hingeY + rx * sa + ry * ca) - my;
          const wave = Math.sin(v * Math.PI * 1.4 + nowSec * 4.4 + phaseOff) * (1.2 + this.config.windAmt * 6.5) * b;
          const inertiaX = (armSpringX * 1.35 + phys.skirtX.x * 0.85) * b;
          return [gDx + inertiaX + wave, gDy + Math.abs(inertiaX) * 0.06];
        });
      };

      const drawArmPart = (side, shPiv, elPiv, wrPiv, shRot, elRot, bendDeg, handRot, useOne, upK, loK, handType, pass, skipHand = false, cuffOnly = false) => {
        const bend = smoothstep(3, 18, bendDeg);
        const capR = elbowR + (1 - bend) * 340;
        const armSpringX = side === 'vl' ? phys.armL.x : phys.armR.x;
        const phaseOff = side === 'vr' ? 0.95 : 0.0;
        const resolveArmAcc = (baseK, slotPrefix) => {
          if (!baseK) return null;
          if (!isDefaultOutfit && !skipHand) {
            const ofAcc = `${of}_${slotPrefix}_acc_${side}`;
            if (hasPart(ofAcc)) return ofAcc;
          }
          const direct = baseK.replace(new RegExp(`${slotPrefix}_(vl|vr)$`), `${slotPrefix}_acc_$1`);
          return (direct !== baseK && hasPart(direct)) ? direct : null;
        };
        ctx.save();
        ctx.translate(shPiv[0] + bx * 5, shPiv[1] + breathY * 0.4 + shDropY);
        ctx.rotate(shRot);
        ctx.translate(-shPiv[0], -shPiv[1]);
        if (useOne) {
          if (pass !== 'lower') {
            drawLayer(`${of}_arm_${side}`);
            const hKey = pickPart(`hand_${handType}_${side}`, `hand_normal_${side}`);
            if (!skipHand && hKey) drawLayer(hKey, { px: wrPiv[0], py: wrPiv[1], rot: handRot });
          }
        } else {
          const drawUpperClipped = () => {
            if (!upK) return;
            if (bend <= 0.005) { drawLayer(upK); }
            else {
              const angUp = Math.atan2(elPiv[1] - shPiv[1], elPiv[0] - shPiv[0]);
              ctx.save(); ctx.translate(elPiv[0], elPiv[1]); ctx.rotate(angUp);
              ctx.beginPath();
              ctx.arc(0, 0, capR, -Math.PI * 0.5, Math.PI * 0.5, false);
              ctx.lineTo(-capR * 0.3, capR); ctx.lineTo(-capR * 0.3, 450); ctx.lineTo(-1100, 450);
              ctx.lineTo(-1100, -450); ctx.lineTo(-capR * 0.3, -450); ctx.lineTo(-capR * 0.3, -capR);
              ctx.closePath(); ctx.clip();
              ctx.rotate(-angUp); ctx.translate(-elPiv[0], -elPiv[1]); drawLayer(upK); ctx.restore();
            }
            const upAccK = resolveArmAcc(upK, 'arm_upper');
            if (upAccK) drawArmAcc(upAccK, shRot, armAccSway.upper, armSpringX, phaseOff);
          };
          const drawElbowGroup = () => {
            ctx.save(); ctx.translate(elPiv[0], elPiv[1]); ctx.rotate(elRot); ctx.translate(-elPiv[0], -elPiv[1]);
            const drawForearmClipped = (k) => {
              if (cuffOnly) {
                const angLo = Math.atan2(wrPiv[1] - elPiv[1], wrPiv[0] - elPiv[0]);
                const armLen = Math.hypot(wrPiv[0] - elPiv[0], wrPiv[1] - elPiv[1]);
                ctx.save(); ctx.translate(elPiv[0], elPiv[1]); ctx.rotate(angLo);
                ctx.beginPath(); ctx.rect(armLen * 0.78, -95, 220, 190); ctx.clip();
                ctx.rotate(-angLo); ctx.translate(-elPiv[0], -elPiv[1]); drawLayer(k); ctx.restore();
              } else if (bend <= 0.005) { drawLayer(k); }
              else {
                const angLo = Math.atan2(wrPiv[1] - elPiv[1], wrPiv[0] - elPiv[0]);
                ctx.save(); ctx.translate(elPiv[0], elPiv[1]); ctx.rotate(angLo);
                ctx.beginPath();
                ctx.arc(0, 0, capR, Math.PI * 0.5, -Math.PI * 0.5, false);
                ctx.lineTo(capR * 0.3, -capR); ctx.lineTo(capR * 0.3, -450); ctx.lineTo(1100, -450);
                ctx.lineTo(1100, 450); ctx.lineTo(capR * 0.3, 450); ctx.lineTo(capR * 0.3, capR);
                ctx.closePath(); ctx.clip();
                ctx.rotate(-angLo); ctx.translate(-elPiv[0], -elPiv[1]); drawLayer(k); ctx.restore();
              }
            };
            const loBackK = (loK && !cuffOnly) ? loK.replace(/arm_lower_(vl|vr)$/, 'arm_lower_back_$1') : null;
            if (loBackK && loBackK !== loK && hasPart(loBackK)) {
              if (armAccSway.lowerBack && this.config.physics) {
                drawArmAcc(loBackK, shRot + elRot, true, armSpringX, phaseOff + 0.25, false);
              } else {
                drawForearmClipped(loBackK);
              }
            }
            const hKey = pickPart(`hand_${handType}_${side}`, `hand_normal_${side}`);
            if (!skipHand && hKey) drawLayer(hKey, { px: wrPiv[0], py: wrPiv[1], rot: handRot });
            if (loK) drawForearmClipped(loK);
            if (!cuffOnly) {
              const loAccK = resolveArmAcc(loK, 'arm_lower');
              if (loAccK) drawArmAcc(loAccK, shRot + elRot, armAccSway.lower, armSpringX, phaseOff + 0.45);
            }
            ctx.restore();
          };
          if (pass === 'upper') drawUpperClipped();
          else if (pass === 'lower') drawElbowGroup();
          else if (upperAboveLower) { drawElbowGroup(); drawUpperClipped(); }
          else { drawUpperClipped(); drawElbowGroup(); }
        }
        ctx.restore();
      };

      const skMax = 95 * Math.max(0, this.config.skirtAmt);
      const skFlare = skMax > 0.01 ? Math.max(-6 * this.config.skirtAmt, Math.min(skMax, phys.skirtFlare.x)) : 0;
      const drawSkirtAndApron = () => {
        const bottomKey = pickOutfitPart('bottom', 'body_skirt', inheritBase ? 'body_skirt' : null);
        if (bottomKey && hasPart(bottomKey)) {
          const isLong = MANIFEST[bottomKey].h > 850;
          const fS = isLong ? 0.22 : 1.0, fL = isLong ? 0.25 : 1.0, fW = isLong ? 0.65 : 1.0;
          drawWarpedLayer(bottomKey, 5, 4, (mx, my, u, v) => {
            const b = v * v;
            const spreadX = (u - 0.5) * skFlare * 4.4 * fS * Math.pow(v, 1.35);
            const liftY = -Math.max(0, skFlare) * 1.45 * fL * b;
            const waveY = Math.sin(u * Math.PI * 3.0 + nowSec * 9.5) * (Math.abs(skFlare) * 0.22 * fL + this.config.windAmt * (isLong ? 3 : 7)) * b;
            return [bx * 6 * (1 - v * 0.5) + phys.skirtX.x * b * 2.2 * fW + spreadX, liftY + waveY - Math.abs(phys.skirtX.x) * b * 0.1 * fW];
          });
        }
        const hasOwnApron = !isDefaultOutfit && hasPart(`${of}_apron`);
        const inheritBaseApron = inheritBase && !hasOwnApron && !hasOuterCoat && !hasShawl && !hasPart(`${of}_torso`);
        const apronKey = isDefaultOutfit ? 'body_apron' : (hasOwnApron ? `${of}_apron` : (inheritBaseApron ? 'body_apron' : null));
        if (accOn('apron') && apronKey && hasPart(apronKey)) {
          const apMax = 82 * Math.max(0, this.config.skirtAmt);
          const apFlare = apMax > 0.01 ? Math.max(-5 * this.config.skirtAmt, Math.min(apMax, phys.apronFlare.x)) : 0;
          drawWarpedLayer(apronKey, 4, 4, (mx, my, u, v) => {
            const b = v * v;
            return [bx * 8 * (1 - v * 0.4) + phys.apronX.x * b * 2.0 + (u - 0.5) * apFlare * 3.5 * Math.pow(v, 1.35), breathY * 0.25 * (1 - v) - Math.max(0, apFlare) * 1.25 * b + Math.sin(u * Math.PI * 2.5 + nowSec * 10.2 + 0.7) * (Math.abs(apFlare) * 0.18 + this.config.windAmt * 5) * b];
          });
        }
      };

      if (showOuter && hasPart(`${of}_outer_neck_back`)) drawLayer(`${of}_outer_neck_back`, { dx: bx * 6, dy: breathY * 0.35 });
      if (hasInnerNeck) drawLayer(`${of}_inner_neck_back`, { dx: bx * 6, dy: breathY * 0.35 });
      if (showShawl) {
        ctx.save(); ctx.beginPath(); ctx.rect(CX - 102, 480, 204, Math.max(80, shawlBackY - 480)); ctx.clip();
        drawLayer(`${of}_shawl`, { dx: bx * 7, dy: breathY * 0.35 + shDropY * 0.40 }); ctx.restore();
      }
      if (clipTorsoNeck) {
        ctx.save(); ctx.beginPath(); ctx.rect(CX - 90, 480, 180, hasInnerNeck ? 175 : 265); ctx.clip();
        drawChestBounce('torso_upper', bx * 5, breathY * 0.3); ctx.restore();
      } else { drawChestBounce('torso_upper', bx * 5, breathY * 0.3); }
      if (hasPart('neck')) {
        const nm = MANIFEST.neck;
        drawLayer('neck', {
          dx: bx * 5 + ax * 2.5,
          dy: breathY * 0.38 - ay * 1.5,
          px: CX,
          py: nm ? (nm.y + nm.h * 0.92) : (pv.neckY + 40),
          rot: azRad * 0.22,
        });
      }
      if (!hasTights && hasPart('torso_lower')) drawLayer('torso_lower', { dx: bx * 5, dy: breathY * 0.2 });

      const drawHangingSleeves = () => {
        if (!hasSleeveHang) return;
        const drawOneHang = (side, key, shPiv, shRot, armSway) => {
          if (!key || !hasPart(key)) return;
          const hm = MANIFEST[key], dir = side === 'vl' ? -1 : 1;
          const isOutfitHang = hasOutfitSleeveHang && key.startsWith(`${of}_`);
          const clipTopY = isOutfitHang ? Math.round(spec.world.height * 0.375) : -500;
          const anchorY = isOutfitHang ? Math.max(clipTopY, hm.y) : hm.y;
          const hingeX = hm.cx, hingeY = anchorY + Math.min(120, hm.h * 0.18);
          const counterAng = -(shRot + bzRad * 0.85) * Math.min(1.0, 0.88 * Math.sqrt(Math.max(0.25, this.config.gravity)));
          ctx.save();
          ctx.translate(shPiv[0] + bx * 5, shPiv[1] + breathY * 0.4 + shDropY); ctx.rotate(shRot); ctx.translate(-shPiv[0], -shPiv[1]);
          if (isOutfitHang) {
            ctx.beginPath(); ctx.rect(-200, clipTopY, spec.world.width + 600, spec.world.height); ctx.clip();
          }
          drawWarpedLayer(key, 4, 8, (mx, my) => {
            const vt = Math.max(0, Math.min(1, (my - anchorY) / Math.max(1, (hm.y + hm.h) - anchorY)));
            const ang = counterAng * smoothstep(0.08, 0.92, vt);
            const rx = mx - hingeX, ry = my - hingeY, ca = Math.cos(ang), sa = Math.sin(ang);
            const b = vt * vt;
            const wave = Math.sin(vt * Math.PI * 1.5 + nowSec * 3.6 + (side === 'vr' ? 0.9 : 0)) * (1.8 + this.config.windAmt * 7.5) * b;
            const outLift = Math.max(0, skFlare) * 0.65 * b;
            return [(hingeX + rx * ca - ry * sa) - mx + (phys.skirtX.x * 1.35 + armSway * 1.2) * b + dir * outLift * 0.6 + wave, (hingeY + rx * sa + ry * ca) - my - outLift * 0.50];
          });
          ctx.restore();
        };
        drawOneHang('vl', sleeveHangL, pv.shL, shLRot, phys.armL.x);
        drawOneHang('vr', sleeveHangR, pv.shR, shRRot, phys.armR.x);
      };

      const torsoKey = pickOutfitPart('torso', 'body_torso', inheritBase ? 'body_torso' : null);
      const outerUpL = showOuter && hasPart(`${of}_outer_arm_upper_vl`) ? `${of}_outer_arm_upper_vl` : null;
      const outerLoL = showOuter && hasPart(`${of}_outer_arm_lower_vl`) ? `${of}_outer_arm_lower_vl` : null;
      const outerUpR = showOuter && hasPart(`${of}_outer_arm_upper_vr`) ? `${of}_outer_arm_upper_vr` : null;
      const outerLoR = showOuter && hasPart(`${of}_outer_arm_lower_vr`) ? `${of}_outer_arm_lower_vr` : null;
      const hideInnerUpL = !!(showOuter && outerUpL), hideInnerUpR = !!(showOuter && outerUpR);
      const cuffOnlyL = !!(showOuter && outerLoL), cuffOnlyR = !!(showOuter && outerLoR);

      const drawOuterCoatAndBag = (passL, passR) => {
        if (showOuter) {
          if (outerUpL || outerLoL) drawArmPart('vl', pv.shL, pv.elL, pv.wrL, shLRot, elLRot, aLL,  (aLL/175)*0.08, false, outerUpL, outerLoL, hL, passL, true);
          if (outerUpR || outerLoR) drawArmPart('vr', pv.shR, pv.elR, pv.wrR, shRRot, elRRot, aRL, -(aRL/175)*0.08, false, outerUpR, outerLoR, hR, passR, true);
          drawWarpedLayer(`${of}_outer_torso`, 4, 6, (mx, my, u, v) => {
            const hemW = smoothstep(0.48, 1.0, v), hb = hemW * hemW;
            const dxC = (mx - CX) / (pv.chestRx * 1.15), dyC = (my - pv.chestY) / (pv.chestRy * 1.15);
            const chestW = Math.exp(-dxC * dxC * 1.2) * Math.exp(-dyC * dyC * 1.2) * (1 - hemW) * 0.42;
            return [bx * 7 + cX * chestW + phys.skirtX.x * hb * 1.25 + (u - 0.5) * Math.max(0, skFlare) * 1.65 * hb, (1 - v) * breathY * 0.35 + cY * chestW - Math.max(0, skFlare) * 0.55 * hb];
          });
        }
        if (showShawl) {
          ctx.save(); ctx.beginPath(); ctx.rect(-500, -500, 3000, 4000); ctx.rect(CX - 102, 480, 204, Math.max(80, shawlBackY - 480)); ctx.clip('evenodd');
          drawLayer(`${of}_shawl`, { dx: bx * 7, dy: breathY * 0.35 + shDropY * 0.40 }); ctx.restore();
        }
        if (showBag && hasPart(`${of}_bag_front`)) {
          drawWarpedLayer(`${of}_bag_front`, 2, 4, (mx, my, u, v) => {
            const bb = Math.pow(smoothstep(0.45, 1.0, v), 2);
            return [bx * 7 + phys.skirtX.x * bb * 1.15, (1 - v * 0.6) * breathY * 0.35 + cY * 0.20 * (1 - bb)];
          });
        }
      };

      const foldL = st.foregroundLowerWhenFolded && aLL > 8;
      const foldR = st.foregroundLowerWhenFolded && aRL > 8;

      const showBaseLegAcc = isDefaultOutfit || (inheritBase && !hasFullLegs && !hasTights && !hasPart(`${of}_leg`) && !hasPart(`${of}_socks`) && !hasPart(`${of}_boots`));
      if (accOn('apron') && showBaseLegAcc && hasPart('leg_accessory')) drawLayer('leg_accessory', { dx: bx * 4, dy: breathY * 0.1 });
      if (!skirtAboveTorso) drawSkirtAndApron();
      drawHangingSleeves();
      if (showBag && hasPart(`${of}_bag_back`)) drawLayer(`${of}_bag_back`, { dx: bx * 7, dy: breathY * 0.35 });
      drawArmPart('vl', pv.shL, pv.elL, pv.wrL, shLRot, elLRot, aLL,  (aLL/175)*0.08, useOnePieceArmL, hideInnerUpL ? null : armUpL, armLoL, hL, foldL ? 'upper' : 'both', false, cuffOnlyL);
      drawArmPart('vr', pv.shR, pv.elR, pv.wrR, shRRot, elRRot, aRL, -(aRL/175)*0.08, useOnePieceArmR, hideInnerUpR ? null : armUpR, armLoR, hR, foldR ? 'upper' : 'both', false, cuffOnlyR);
      if (torsoKey) drawChestBounce(torsoKey, bx * 7, breathY * 0.35);
      if (skirtAboveTorso) drawSkirtAndApron();
      drawOuterCoatAndBag(foldL ? 'upper' : 'both', foldR ? 'upper' : 'both');

      // Data-driven chest_ribbon accessory
      for (const acc of spec.accessories) {
        if (acc.type !== 'chest_ribbon' || !usingBaseTorso || !accOn(acc.slot || 'tie')) continue;
        const kKnot = acc.knotPart || 'chest_rib_knot';
        const kVL = acc.leftTailPart || 'chest_rib_tail_vl';
        const kVR = acc.rightTailPart || 'chest_rib_tail_vr';
        if (!hasPart(kKnot) && !hasPart(kVL) && !hasPart(kVR)) continue;
        const knotM = MANIFEST[kKnot] || MANIFEST[kVL] || MANIFEST[kVR];
        const ancY = knotM ? (knotM.y + knotM.h * 0.18) : pv.chestY;
        const dyC = (ancY - pv.chestY) / pv.chestRy;
        const wRib = Math.exp(-dyC * dyC * 1.15);
        const brPy = pv.waistY || 1200;
        const ancDx = bx * 7 + cX * wRib;
        const ancDy = breathY * 0.35 + (ancY - brPy) * (breathSc - 1) + cY * wRib;
        const ribY = Math.max(-10, Math.min(11, phys.chestRibY.x));
        const ribVL = Math.max(-16, Math.min(16, phys.chestRibVL.x));
        const ribVR = Math.max(-16, Math.min(16, phys.chestRibVR.x));
        if (hasPart(kVL)) drawWarpedLayer(kVL, 1, 4, (mx, my, u, v) => [ancDx + ribVL * v * v * 0.68, ancDy + ribY * v * v * 0.38]);
        if (hasPart(kVR)) drawWarpedLayer(kVR, 1, 4, (mx, my, u, v) => [ancDx + ribVR * v * v * 0.68, ancDy + ribY * v * v * 0.38]);
        if (hasPart(kKnot)) drawLayer(kKnot, { dx: ancDx, dy: ancDy + ribY * 0.15 });
      }

      // 6. CHEST RIBBON TIE / COLLAR ACCESSORY
      if (accOn('tie')) {
        const tieChestY = cY * 0.42;
        if (!isDefaultOutfit && hasPart(`${of}_acc`)) {
          drawLayer(`${of}_acc`, { dx: bx * 8 + cX * 0.25, dy: breathY * 0.35 + tieChestY * 0.35, px: CX, py: pv.tieKnotPy, sx: breathSc, sy: breathSc });
        } else if (isDefaultOutfit || (inheritBase && usingBaseTorso)) {
          drawWarpedLayer('tie_tail_vl', 1, 3, (mx, my, u, v) => [bx * 8 + phys.tieVL.x * v * v * 1.8 - Math.max(0, skFlare) * 0.25 * v, breathY * 0.35 + tieChestY * (0.4 + 0.6 * v)]);
          drawWarpedLayer('tie_tail_vr', 1, 3, (mx, my, u, v) => [bx * 8 + phys.tieVR.x * v * v * 1.8 + Math.max(0, skFlare) * 0.25 * v, breathY * 0.35 + tieChestY * (0.4 + 0.6 * v)]);
          drawLayer('ribbontie_knot', { dx: bx * 8 + cX * 0.25, dy: breathY * 0.35 + tieChestY * 0.35, px: CX, py: pv.tieKnotPy, sx: breathSc, sy: breathSc });
        }
      }

      // HEAD GROUP
      ctx.save();
      ctx.translate(CX, pv.neckY + breathY * 0.6);
      ctx.rotate(azRad);
      ctx.translate(ax * 9, -ay * 7);
      ctx.translate(-CX, -pv.neckY);

      // 7. FACE BASE
      drawWarpedLayer('face_base', 3, 3, (mx, my) => {
        const nx = Math.max(-1, Math.min(1, (mx - CX) / 160));
        const ny = Math.max(-1, Math.min(1, (my - pv.faceCy) / 210));
        const w = Math.max(0, 1 - nx * nx * 0.65) * Math.max(0, 1 - ny * ny * 0.4);
        return [ax * 7 * w, -ay * 5 * w];
      });

      // 8. CHEEKS & NOSE
      const blushLv = Math.max(0, Math.min(3.0, p.Blush));
      if (blushLv > 0.01) {
        const bxOff = ax * 14, byOff = -ay * 10;
        const baseAlpha = Math.min(1.0, blushLv), extra = Math.max(0, blushLv - 1.0), spreadSc = 1.0 + extra * 0.07;
        drawLayer('cheek_vl', { dx: bxOff, dy: byOff, sx: spreadSc, sy: spreadSc, alpha: baseAlpha });
        drawLayer('cheek_vr', { dx: bxOff, dy: byOff, sx: spreadSc, sy: spreadSc, alpha: baseAlpha });
        if (extra > 0.01) {
          ctx.save(); ctx.globalCompositeOperation = 'multiply';
          drawLayer('cheek_vl', { dx: bxOff, dy: byOff, sx: spreadSc * 1.03, sy: spreadSc * 1.03, alpha: Math.min(0.95, extra * 0.62) });
          drawLayer('cheek_vr', { dx: bxOff, dy: byOff, sx: spreadSc * 1.03, sy: spreadSc * 1.03, alpha: Math.min(0.95, extra * 0.62) });
          ctx.restore();
          const glowAlpha = Math.min(0.42, Math.max(0, extra - 0.15) * 0.24);
          if (glowAlpha > 0.01 && MANIFEST.cheek_vl && MANIFEST.cheek_vr && ctx.isWebGL) {
            ctx.drawRosyGlow(MANIFEST.cheek_vl.cx + bxOff, MANIFEST.cheek_vl.cy + byOff + 2, 46, 30, glowAlpha);
            ctx.drawRosyGlow(MANIFEST.cheek_vr.cx + bxOff, MANIFEST.cheek_vr.cy + byOff + 2, 46, 30, glowAlpha);
          }
        }
      }
      drawLayer('face_nose', { dx: ax * 18, dy: -ay * 12 });

      // 9. HIGH-RES EYES & BROWS
      const effExprKey = ACT.sleeping ? 'sleep' : ACT.currentExpr;
      const effEye = (pat > 0.35) ? 'smile_close' : (ACT.sleeping ? 'sleep' : ACT.activeEyeMode);

      const drawHighResEye = (side, exprKey) => {
        const isVL = side === 'vl', open = isVL ? p.EyeLOpen : p.EyeROpen;
        const isExpr = (exprKey && exprKey !== 'live');
        const baseSclKey = isExpr ? pickPart(`expr_${exprKey}_sclera_${side}`, `eye_sclera_${side}`) : `eye_sclera_${side}`;
        const sclM = baseSclKey ? MANIFEST[baseSclKey] : null;
        if (!sclM) return;
        const isTurnSide = (isVL && ax < 0) || (!isVL && ax > 0);
        const perspX = isTurnSide ? Math.max(0.76, 1 - Math.abs(ax) * 0.22) : (1 + Math.abs(ax) * 0.04);
        const pivX = sclM.cx, pivY = sclM.y + sclM.h * 0.65;
        ctx.save(); ctx.translate(pivX + ax * 14, pivY - ay * 10); ctx.scale(perspX, 1); ctx.translate(-pivX, -pivY);
        const browDy = -p.BrowY * 8;
        const exprBrowKey = isExpr ? pickPart(`expr_${exprKey}_brow_${side}`) : null;
        if (open <= 0.18) {
          drawLayer(`eye_closed_${side}`);
          const bKey = exprBrowKey || pickPart(`brow_half_${side}`, `brow_${side}`);
          if (bKey) drawLayer(bKey, { dy: browDy });
          ctx.restore(); return;
        }
        const useHalf = (open <= 0.62);
        const sclKey  = useHalf ? pickPart(`eye_sclera_half_${side}`, baseSclKey) : baseSclKey;
        const irisKey = useHalf ? pickPart(`eye_iris_half_${side}`, isExpr ? `expr_${exprKey}_iris_${side}` : null, `eye_iris_${side}`) : pickPart(isExpr ? `expr_${exprKey}_iris_${side}` : null, `eye_iris_${side}`);
        const hlKey   = useHalf ? pickPart(`eye_hl_half_${side}`, isExpr ? `expr_${exprKey}_hl_${side}` : null, `eye_hl_${side}`) : pickPart(isExpr ? `expr_${exprKey}_hl_${side}` : null, `eye_hl_${side}`);
        const lashKey = useHalf ? pickPart(`eye_lash_half_${side}`, isExpr ? `expr_${exprKey}_lash_${side}` : null, `eye_lash_${side}`) : pickPart(isExpr ? `expr_${exprKey}_lash_${side}` : null, `eye_lash_${side}`);
        const browKey = exprBrowKey || (useHalf ? pickPart(`brow_half_${side}`, `brow_${side}`) : `brow_${side}`);
        const localSy = useHalf ? (0.72 + ((open - 0.18) / 0.44) * 0.30) : (0.85 + ((open - 0.62) / 0.38) * 0.15);
        if (sclKey) drawLayer(sclKey, { px: pivX, py: pivY, sy: localSy });
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(sclM.cx, pivY + (sclM.cy - pivY) * localSy, sclM.w * 0.47, Math.max(2, sclM.h * (useHalf ? 0.34 : 0.46) * localSy), 0, 0, Math.PI * 2);
        ctx.clip();
        const gx = p.EyeBallX * 7.5 + ax * 2.0, gy = -p.EyeBallY * 5.8 - ay * 1.5;
        if (irisKey) drawLayer(irisKey, { dx: gx, dy: gy });
        if (hlKey) drawLayer(hlKey, { dx: gx + Math.max(-2.8, Math.min(2.8, phys.eyeHlX.x * 0.45)), dy: gy + Math.max(-2.2, Math.min(2.2, phys.eyeHlY.x * 0.45)) });
        ctx.restore();
        if (lashKey) drawLayer(lashKey, { px: pivX, py: pivY, sy: localSy });
        if (browKey) drawLayer(browKey, { dy: browDy });
        ctx.restore();
      };

      const drawClosedExprEye = (side, exprKey) => {
        const isVL = side === 'vl', eyeKey = `expr_${exprKey}_eye_${side}`, eyeM = MANIFEST[eyeKey];
        if (!eyeM) return;
        const perspX = ((isVL && ax < 0) || (!isVL && ax > 0)) ? Math.max(0.76, 1 - Math.abs(ax) * 0.22) : (1 + Math.abs(ax) * 0.04);
        ctx.save(); ctx.translate(eyeM.cx + ax * 14, eyeM.cy - ay * 10); ctx.scale(perspX, 1); ctx.translate(-eyeM.cx, -eyeM.cy);
        drawLayer(eyeKey);
        const browKey = pickPart(`expr_${exprKey}_brow_${side}`, exprKey === 'smile_close' ? `expr_smile_brow_${side}` : null, `brow_${side}`);
        if (browKey) drawLayer(browKey, { dy: -p.BrowY * 8 });
        ctx.restore();
      };

      if (effEye !== 'live' && hasPart(`expr_${effEye}_eyes`)) {
        const em = MANIFEST[`expr_${effEye}_eyes`];
        drawLayer(`expr_${effEye}_eyes`, { dx: ax * 14, dy: -ay * 10, px: em.cx, py: em.cy, sx: Math.max(0.88, 1 - Math.abs(ax) * 0.08) });
      } else if (effEye !== 'live' && hasPart(`expr_${effEye}_eye_vl`)) {
        drawClosedExprEye('vl', effEye); drawClosedExprEye('vr', effEye);
      } else {
        drawHighResEye('vl', effEye); drawHighResEye('vr', effEye);
      }

      // 10. HIGH-RES MOUTH
      {
        const perspX = Math.max(0.84, 1 - Math.abs(ax) * 0.14);
        let key = 'mouth_close', openScaleY = 1.0;
        if (ACT.activeMouthOverride) key = `mouth_${ACT.activeMouthOverride}`;
        else if (ACT.mouthOpen >= 0.14) { key = 'mouth_open'; openScaleY = 0.82 + Math.min(1, ACT.mouthOpen) * 0.42; }
        else {
          const ex = EXPRESSIONS[effExprKey];
          if (ex && ex.mouth === 'expr' && hasPart(`expr_${effExprKey}_mouth`)) key = `expr_${effExprKey}_mouth`;
          else if (ex && ex.mouth === 'open') key = 'mouth_open';
        }
        const mm = MANIFEST[key];
        if (mm) drawLayer(key, { dx: ax * 15, dy: -ay * 10, px: mm.cx, py: mm.cy, sx: perspX, sy: openScaleY });
      }

      // 11. SIDE HAIR & 12. FRONT BANGS
      drawWarpedLayer('hair_side_vl', 2, 4, (mx, my, u, v) => [ax * (ax > 0 ? 7 : -5) + phys.sideHairVL.x * v * v * 2.3, -ay * 4 + phys.hairBackY.x * v * v * 0.35]);
      drawWarpedLayer('hair_side_vr', 2, 4, (mx, my, u, v) => [ax * (ax < 0 ? 7 : -5) + phys.sideHairVR.x * v * v * 2.3, -ay * 4 + phys.hairBackY.x * v * v * 0.35]);
      drawWarpedLayer('hair_front', 8, 8, (mx, my, u, v) => {
        const sideMix = smoothstep(0.16, 0.34, Math.abs(u - 0.5));
        const t = Math.max(0, Math.min(1, (v - (0.44 + sideMix * 0.20)) / (0.24 + sideMix * 0.14)));
        const b = t * t * (3 - 2 * t);
        if (b <= 0.0001) return [0, 0];
        const tipWave = Math.sin(u * Math.PI * 2.8 + nowSec * 4.2) * (0.55 + this.config.windAmt * 2.2 + Math.abs(phys.bangsX.x) * 0.06) * b;
        return [ax * 5.0 * b + phys.bangsX.x * b * 0.72 + tipWave, -ay * 3.5 * b + phys.bangsY.x * b * 0.35 - Math.abs(phys.bangsX.x) * b * 0.04];
      });

      // 12B. DATA-DRIVEN EMOTION EAR PAIR (e.g. cat/fox/bunny ears clipped along headband centerline!)
      const hasCustomHead = !isDefaultOutfit && hasPart(`${of}_head`);
      const hasHeadOverlay = !isDefaultOutfit && hasPart(`${of}_head_overlay`);
      const showBaseHead = isDefaultOutfit || (inheritBase && !hasCustomHead);
      for (const acc of spec.accessories) {
        if (acc.type !== 'emotion_ear_pair' || !showBaseHead || !accOn(acc.slot || 'headdress')) continue;
        const lPart = acc.leftPart || 'cat_ear_vl', rPart = acc.rightPart || 'cat_ear_vr';
        if (!hasPart(lPart) && !hasPart(rPart)) continue;
        const pL = acc.perkPivotL || [CX - 117, 258], pR = acc.perkPivotR || [CX + 117, 246];
        const fL = acc.foldPivotL || [pL[0] + 46, pL[1] - 28], fR = acc.foldPivotR || [pR[0] - 58, pR[1] - 26];
        const hOff = auto.earHappyOffset || 0;
        const earRotL = Math.max(-0.98, Math.min(0.40, phys.earL.x - hOff + (auto.earTwitchOffL || 0)));
        const earRotR = Math.max(-0.40, Math.min(0.98, phys.earR.x + hOff + (auto.earTwitchOffR || 0)));
        const sAbsL = Math.hypot(earRotL, 0.16) - 0.16, sAbsR = Math.hypot(earRotR, 0.16) - 0.16;
        const sFoldL = 0.5 * (sAbsL - earRotL), sFoldR = 0.5 * (sAbsR + earRotR);
        const sPerkL = 0.5 * (sAbsL + earRotL), sPerkR = 0.5 * (sAbsR - earRotR);
        const fMixL = smoothstep(0.02, 0.22, -earRotL), fMixR = smoothstep(0.02, 0.22, earRotR);
        const pxL = (pL[0] - earRotL * 18) * (1 - fMixL) + fL[0] * fMixL;
        const pyL = (pL[1] + earRotL * 24) * (1 - fMixL) + fL[1] * fMixL;
        const pxR = (pR[0] - earRotR * 18) * (1 - fMixR) + fR[0] * fMixR;
        const pyR = (pR[1] - earRotR * 24) * (1 - fMixR) + fR[1] * fMixR;
        ctx.save();
        if (acc.clipEllipse) {
          const ce = acc.clipEllipse;
          ctx.beginPath();
          ctx.rect(CX - 520, -140, 1040, 780);
          ctx.ellipse(ce.cx - ax * 4, ce.cy - ay * 6, ce.rx, ce.ry, 0, 0, Math.PI * 2);
          ctx.clip('evenodd');
        }
        drawLayer(lPart, { dx: -ax * 5 + sPerkL * 16 - sFoldL * 4, dy: -ay * 7 + sPerkL * 3 + sFoldL * 18, px: pxL, py: pyL, rot: earRotL });
        drawLayer(rPart, { dx: -ax * 5 - sPerkR * 16 + sFoldR * 5, dy: -ay * 7 + sPerkR * 3 + sFoldR * 22, px: pxR, py: pyR, rot: earRotR });
        ctx.restore();
      }

      // 13. HEAD ACCESSORY (Headband, Headdress, Ribbons, Seasonal Hat, Head Overlay, Glasses/Halo)
      if (accOn('headdress')) {
        if (hasCustomHead) {
          drawLayer(`${of}_head`, { dx: -ax * 4, dy: -ay * 6 });
        } else if (showBaseHead) {
          const drawHeadRibbons = () => {
            drawWarpedLayer('head_rib_tail_vl', 1, 3, (mx, my, u, v) => [-ax * 4 + phys.ribVL.x * v * v * 2.0, -ay * 5]);
            drawWarpedLayer('head_rib_tail_vr', 1, 3, (mx, my, u, v) => [-ax * 4 + phys.ribVR.x * v * v * 2.0, -ay * 5]);
            drawLayer('head_rib_knot_vl', { dx: -ax * 4, dy: -ay * 5, rot: phys.ribVL.x * 0.008 });
            drawLayer('head_rib_knot_vr', { dx: -ax * 4, dy: -ay * 5, rot: phys.ribVR.x * 0.008 });
          };
          if (st.headdressAboveHeadRibbons) {
            drawHeadRibbons();
            drawLayer('headdress_dress', { dx: -ax * 4, dy: -ay * 6 });
          } else {
            drawLayer('headdress_dress', { dx: -ax * 4, dy: -ay * 6 });
            drawHeadRibbons();
          }
        }
        if (hasHeadOverlay) {
          drawLayer(`${of}_head_overlay`, { dx: -ax * 4, dy: -ay * 6 });
        }
      }
      for (const acc of spec.accessories) {
        if (acc.type === 'head_prop' && accOn(acc.slot || acc.id) && hasPart(acc.part)) {
          const bob = acc.floatAmp ? Math.sin(nowSec * (acc.floatSpeed || 2.4)) * acc.floatAmp : 0;
          drawLayer(acc.part, { dx: -ax * (acc.parallaxX !== undefined ? acc.parallaxX : 4), dy: -ay * (acc.parallaxY !== undefined ? acc.parallaxY : 6) + bob });
        }
      }

      ctx.restore(); // End HEAD

      // 13B. FOREGROUND FOREARMS & HANDS
      if (foldL) {
        drawArmPart('vl', pv.shL, pv.elL, pv.wrL, shLRot, elLRot, aLL,  (aLL/175)*0.08, useOnePieceArmL, hideInnerUpL ? null : armUpL, armLoL, hL, 'lower', false, cuffOnlyL);
        if (outerLoL) drawArmPart('vl', pv.shL, pv.elL, pv.wrL, shLRot, elLRot, aLL,  (aLL/175)*0.08, false, outerUpL, outerLoL, hL, 'lower', true);
      }
      if (foldR) {
        drawArmPart('vr', pv.shR, pv.elR, pv.wrR, shRRot, elRRot, aRL, -(aRL/175)*0.08, useOnePieceArmR, hideInnerUpR ? null : armUpR, armLoR, hR, 'lower', false, cuffOnlyR);
        if (outerLoR) drawArmPart('vr', pv.shR, pv.elR, pv.wrR, shRRot, elRRot, aRL, -(aRL/175)*0.08, false, outerUpR, outerLoR, hR, 'lower', true);
      }

      ctx.restore(); // End UPPER BODY
    }
  }

  return {
    version: '1.0.0',
    AvatarStage,
    EXPRESSIONS: Object.keys(EXPRESSIONS),
    EXPRESSION_ALIASES,
    registerAvatar,
    resolveExpressionKey,
  };
});
