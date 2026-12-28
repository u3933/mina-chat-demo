/**
 * avatar.js — デモ版アバター制御（標準ミナ / ミナツー切替・表情・ポーズ・口パク・事前音声再生）
 * 仕様書 §1, §7, §12 準拠：
 * - 外部TTS・ブラウザ標準音声は一切使用しない
 * - 事前に Irodori-TTS で生成した ./voice/<id>.mp3 のみをオンデマンド再生（1.5秒タイムアウト）
 * - 音声OFF / voice:false / 読み込み失敗時は必ず connectAnalyser(id, null) してから口パク
 * - ポーズは必ず duration（既定2.5秒）を渡す
 * - 連続送信時に前の音声・口パク・文字送りを即時停止し、声の重なりや口開きっぱなしを防ぐ
 */

export const AVATAR_CATALOG = {
  mina: {
    id: 'mina',
    label: 'ミナ',
    bundleUrl: './assets/avatars/mina/bundle.js',
    bundleKey: 'mina',
    camera: 'bust',
  },
  mina2: {
    id: 'mina2',
    label: 'ミナツー',
    bundleUrl: './assets/avatars/mina2/bundle.js',
    bundleKey: 'mira_sotai',
    camera: 'bust',
  },
};

const SUPPORTED_SDK_POSES = new Set(['peace', 'wave', 'point', 'bow', 'jump', 'kiss']);
const IDLE_RESET_MS = 60_000;
const VOICE_TIMEOUT_MS = 1500;

export class DemoAvatarController {
  constructor(options = {}) {
    this.canvas = options.canvas;
    this.stillImg = options.stillImg;
    this.stageEl = options.stageEl;
    this.onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : () => {};
    this.onHeadpat = typeof options.onHeadpat === 'function' ? options.onHeadpat : () => {};

    this.stage = null;
    this.avatarKey = null;
    this.actorId = 'mina';
    this.mode = 'loading'; // 'live' | 'still' | 'loading'
    this.currentView = 'bust'; // 'face' | 'bust' | 'upper' | 'full'
    this.currentExpression = 'neutral';
    this.voiceEnabled = false; // §1: 初期状態は必ずOFF

    // Web Audio (事前生成MP3再生用)
    this.audioCtx = null;
    this._currentSource = null;
    this._analyser = null;
    this._audioCache = new Map(); // replyId -> AudioBuffer (プリロード・再利用)
    this._audioInflight = new Map(); // replyId -> Promise<AudioBuffer | null>
    this._fetchAbort = null;

    // 進行中アニメーション管理（連続送信時の即時中断用）
    this._playbackSeq = 0;
    this._lipTimer = null;
    this._typeTimer = null;
    this._afterExprTimer = null;
    this._idleTimer = null;
    this._headpatCooldownUntil = 0;

    this._setupHeadpatListener();
  }

  /**
   * ユーザー操作イベント内で AudioContext をアンロック
   */
  unlockAudio() {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    if (!this.audioCtx) {
      this.audioCtx = new Ctor();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  setVoiceEnabled(enabled) {
    this.voiceEnabled = Boolean(enabled);
    if (this.voiceEnabled) {
      this.unlockAudio();
    } else {
      this.stopVoiceOnly();
    }
  }

  async loadAvatar(key = 'mina') {
    const info = AVATAR_CATALOG[key] || AVATAR_CATALOG.mina;
    this.avatarKey = info.id;
    this.stopCurrentAction();

    try {
      const AvatarStageCtor = globalThis.AvatarStage;
      if (typeof AvatarStageCtor !== 'function') {
        throw new Error('AvatarStage が読み込まれていません');
      }

      if (!globalThis.OPEN_LIVE2D_BUNDLES?.[info.bundleKey]) {
        await this._loadScriptOnce(info.bundleUrl);
      }
      const bundle = globalThis.OPEN_LIVE2D_BUNDLES?.[info.bundleKey];
      if (!bundle) {
        throw new Error(`アバターデータ "${info.bundleKey}" が見つかりません`);
      }

      if (this.stage) {
        try { this.stage.destroy(); } catch { /* ignore */ }
        this.stage = null;
      }

      this.stage = new AvatarStageCtor(this.canvas, {
        avatar: { data: bundle },
        camera: this.currentView || info.camera || 'bust',
        background: 'transparent',
        useWebGL: true,
        maxDpr: Math.min(globalThis.devicePixelRatio || 1.5, 2),
        autoResize: true,
        autoStart: true,
        idle: true,
        autoBlink: true,
        physics: true,
        autoAizuchi: false,
        pointerGaze: true,
        pointerHeadpat: true,
      });

      await this.stage.ready();
      this.actorId = (Array.isArray(this.stage.actorOrder) && this.stage.actorOrder[0]) || bundle.id || 'all';
      this.mode = 'live';

      if (this.canvas) this.canvas.style.display = 'block';
      if (this.stillImg) this.stillImg.style.display = 'none';

      // ミナツーなど新パーツ揺れも初期適用
      if (typeof this.stage.setArmAccessorySway === 'function') {
        this.stage.setArmAccessorySway(this.actorId, { upper: true, lower: true, lowerBack: false });
      }

      this.setView(this.currentView);
      this.setExpression(this.currentExpression || 'smile');
      this.onStatusChange({ mode: 'live', avatarKey: this.avatarKey, label: info.label, expression: this.currentExpression, view: this.currentView });
      return { ok: true, mode: 'live', avatarKey: this.avatarKey };
    } catch (err) {
      this.mode = 'still';
      if (this.canvas) this.canvas.style.display = 'none';
      if (this.stillImg) {
        this.stillImg.style.display = 'block';
        this._applyStillView(this.currentView);
      }
      this.onStatusChange({ mode: 'still', avatarKey: this.avatarKey, label: info.label, error: err?.message, view: this.currentView });
      return { ok: false, mode: 'still', error: err?.message };
    }
  }

  /**
   * アバターの表示ビュー（画角）を切り替え: 'face' | 'bust' | 'upper' | 'full'
   */
  setView(preset = 'bust') {
    const valid = ['face', 'bust', 'upper', 'full'];
    const view = valid.includes(preset) ? preset : 'bust';
    this.currentView = view;
    if (this.mode === 'live' && this.stage && typeof this.stage.setCamera === 'function') {
      try {
        this.stage.setCamera(this.actorId, view);
        this.stage.setViewTransform?.(this.actorId, { panX: 0, panY: 0, scale: 1 });
      } catch {
        // ignore
      }
    } else if (this.stillImg) {
      this._applyStillView(view);
    }
    return view;
  }

  _applyStillView(view) {
    if (!this.stillImg) return;
    const scales = { face: 1.4, bust: 1.12, upper: 1.0, full: 0.92 };
    const yOff = { face: '12%', bust: '4%', upper: '0%', full: '0%' };
    this.stillImg.style.transformOrigin = '50% 20%';
    this.stillImg.style.transform = `translateY(${yOff[view] || '0%'}) scale(${scales[view] || 1})`;
  }

  async ensureBundle(key) {
    const info = AVATAR_CATALOG[key];
    if (!info) throw new Error(`不明なアバター: ${key}`);
    if (!globalThis.OPEN_LIVE2D_BUNDLES?.[info.bundleKey]) {
      await this._loadScriptOnce(info.bundleUrl);
    }
    const bundle = globalThis.OPEN_LIVE2D_BUNDLES?.[info.bundleKey];
    if (!bundle) {
      throw new Error(`アバターデータ "${info.bundleKey}" が見つかりません`);
    }
    return bundle;
  }

  _loadScriptOnce(url) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-demo-bundle="${url}"]`);
      if (existing) {
        if (existing.dataset.loaded === 'true') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`スクリプト読込失敗: ${url}`)), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = url;
      s.dataset.demoBundle = url;
      s.onload = () => {
        s.dataset.loaded = 'true';
        resolve();
      };
      s.onerror = () => reject(new Error(`スクリプト読込失敗: ${url}`));
      document.head.appendChild(s);
    });
  }

  /**
   * 最初の挨拶など指定IDの音声だけを事前プリロード（§7）
   */
  async preloadVoice(replyId) {
    if (!replyId) return;
    try {
      await this._fetchAudioBuffer(replyId, 1500);
    } catch {
      // 失敗時は黙ってスキップ
    }
  }

  setExpression(name) {
    const expr = String(name || 'neutral');
    this.currentExpression = expr;
    if (this.mode === 'live' && this.stage) {
      try {
        if (typeof this.stage.setSleeping === 'function') {
          this.stage.setSleeping(this.actorId, expr === 'sleep');
        }
        this.stage.setExpression(this.actorId, expr);
      } catch {
        // ignore
      }
    }
    this.onStatusChange({
      mode: this.mode,
      avatarKey: this.avatarKey,
      label: AVATAR_CATALOG[this.avatarKey]?.label || 'ミナ',
      expression: expr,
    });
  }

  triggerGesture(name) {
    if (!name || this.mode !== 'live' || !this.stage) return;
    try {
      this.stage.triggerGesture(this.actorId, name);
    } catch {
      // ignore
    }
  }

  playPose(name, duration = 2.5) {
    if (!name || this.mode !== 'live' || !this.stage) return;
    try {
      if (SUPPORTED_SDK_POSES.has(name)) {
        // §7: duration を必ず渡す（目安 2.5秒）
        this.stage.playPose(this.actorId, name, { duration });
      } else if (name === 'chin') {
        this.stage.triggerGesture(this.actorId, 'tilt');
      } else if (name === 'eye') {
        this.stage.playPose(this.actorId, 'peace', { duration });
      } else if (name === 'cheek') {
        this.stage.triggerGesture(this.actorId, 'tilt');
        this.stage.setBlush?.(this.actorId, 1.8);
        setTimeout(() => this.stage?.setBlush?.(this.actorId, null), duration * 1000);
      }
    } catch {
      // ignore
    }
  }

  /**
   * §7.1: 送信と同時にうなずくか首をかしげる
   */
  onUserSend() {
    this.resetIdleTimer();
    this.triggerGesture(Math.random() < 0.55 ? 'nod' : 'tilt');
  }

  /**
   * 進行中の音声・口パク・文字送りをすべて即時停止（連続送信でも口開きっぱなしにならない §12）
   */
  stopCurrentAction() {
    this._playbackSeq++;
    if (this._fetchAbort) {
      try { this._fetchAbort.abort(); } catch { /* ignore */ }
      this._fetchAbort = null;
    }
    clearInterval(this._lipTimer);
    this._lipTimer = null;
    clearTimeout(this._typeTimer);
    this._typeTimer = null;
    clearTimeout(this._afterExprTimer);
    this._afterExprTimer = null;

    this.stopVoiceOnly();
    this._closeMouthCleanly();
  }

  stopVoiceOnly() {
    if (this._currentSource) {
      try {
        this._currentSource.onended = null;
        this._currentSource.stop();
        this._currentSource.disconnect();
      } catch { /* ignore */ }
      this._currentSource = null;
    }
    this._analyser = null;
  }

  _closeMouthCleanly() {
    if (this.mode === 'live' && this.stage) {
      try {
        this.stage.connectAnalyser?.(this.actorId, null);
        this.stage.setMouthShape?.(this.actorId, null);
        this.stage.setMouth?.(this.actorId, 0);
        this.stage.setSpeaking?.(this.actorId, false);
      } catch { /* ignore */ }
    }
  }

  resetIdleTimer() {
    clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => {
      if (this.currentExpression !== 'neutral') {
        this.setExpression('neutral');
      }
    }, IDLE_RESET_MS);
  }

  /**
   * §7 返事演出の実行（表情・ポーズ/仕草・音声再生 or 疑似口パク・1文字ずつ表示）
   */
  async performReply(reply, callbacks = {}) {
    this.stopCurrentAction();
    const mySeq = this._playbackSeq;
    const onTextUpdate = typeof callbacks.onTextUpdate === 'function' ? callbacks.onTextUpdate : () => {};
    const onFinish = typeof callbacks.onFinish === 'function' ? callbacks.onFinish : () => {};

    // 表情・ポーズ・仕草を適用
    this.setExpression(reply.expression || 'smile');
    if (reply.pose) {
      this.playPose(reply.pose, 2.5);
    } else if (reply.gesture) {
      this.triggerGesture(reply.gesture);
    }

    const fullText = String(reply.text || '');
    const chars = Array.from(fullText);
    const stepMs = 26;

    const wantVoice = Boolean(this.voiceEnabled && reply.voice && reply.id);
    let audioEnded = !wantVoice;
    let textEnded = false;
    let audioPlaying = false;

    const startFallbackLipSync = () => {
      if (this.mode !== 'live' || !this.stage || this._lipTimer) return;
      try {
        this.stage.connectAnalyser?.(this.actorId, null);
        this.stage.setMouthShape?.(this.actorId, null);
        this.stage.setSpeaking?.(this.actorId, true);
      } catch { /* ignore */ }

      const started = performance.now();
      this._lipTimer = setInterval(() => {
        if (mySeq !== this._playbackSeq) return;
        const elapsed = performance.now() - started;
        const phase = (elapsed % 280) / 280;
        const openVal = phase < 0.60 ? (0.45 + Math.sin(phase * Math.PI) * 0.55) : 0;
        try {
          this.stage?.setMouth?.(this.actorId, openVal);
        } catch { /* ignore */ }
      }, 50);
    };

    const stopFallbackLipSync = () => {
      if (this._lipTimer) {
        clearInterval(this._lipTimer);
        this._lipTimer = null;
      }
    };

    const finishIfBoth = () => {
      if (mySeq !== this._playbackSeq) return;
      if (audioEnded && textEnded) {
        stopFallbackLipSync();
        this._closeMouthCleanly();
        this._applyAfterExpression(reply, mySeq);
        this.resetIdleTimer();
        onFinish();
      }
    };

    const startAudioPlayback = (audioBuf) => {
      if (mySeq !== this._playbackSeq) return;
      if (!audioBuf || !this.voiceEnabled || !this.audioCtx) {
        audioEnded = true;
        finishIfBoth();
        return;
      }
      stopFallbackLipSync();
      this.unlockAudio();
      const source = this.audioCtx.createBufferSource();
      source.buffer = audioBuf;

      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyser.connect(this.audioCtx.destination);

      this._currentSource = source;
      this._analyser = analyser;
      audioPlaying = true;

      if (this.mode === 'live' && this.stage) {
        try {
          this.stage.setMouthShape?.(this.actorId, null);
          this.stage.connectAnalyser?.(this.actorId, analyser, { gain: 7.0 });
          this.stage.setSpeaking?.(this.actorId, true);
        } catch { /* ignore */ }
      }

      source.onended = () => {
        if (mySeq !== this._playbackSeq) return;
        if (this._currentSource === source) this._currentSource = null;
        audioPlaying = false;
        this._closeMouthCleanly();
        audioEnded = true;
        finishIfBoth();
      };

      try {
        source.start(0);
      } catch {
        audioPlaying = false;
        audioEnded = true;
        finishIfBoth();
      }
    };

    // 文字表示は音声の読み込み完了を待たず、無音時と同じテンポで即時開始する
    if (wantVoice) {
      if (this._audioCache.has(reply.id)) {
        startAudioPlayback(this._audioCache.get(reply.id));
      } else {
        startFallbackLipSync();
        this._fetchAudioBuffer(reply.id, VOICE_TIMEOUT_MS).then((buf) => {
          startAudioPlayback(buf);
        });
      }
    } else {
      startFallbackLipSync();
    }

    this._runTypewriter(chars, stepMs, mySeq, onTextUpdate, () => {
      if (mySeq !== this._playbackSeq) return;
      textEnded = true;
      if (!audioPlaying) {
        stopFallbackLipSync();
        this._closeMouthCleanly();
      }
      finishIfBoth();
    });
  }

  _runTypewriter(chars, stepMs, seq, onTextUpdate, onComplete) {
    let idx = 0;
    const step = () => {
      if (seq !== this._playbackSeq) return;
      idx++;
      onTextUpdate(chars.slice(0, idx).join(''));
      if (idx >= chars.length) {
        onComplete();
        return;
      }
      this._typeTimer = setTimeout(step, stepMs);
    };
    if (chars.length === 0) {
      onTextUpdate('');
      onComplete();
      return;
    }
    step();
  }

  _applyAfterExpression(reply, seq) {
    if (!reply.afterExpression) return;
    this._afterExprTimer = setTimeout(() => {
      if (seq !== this._playbackSeq) return;
      this.setExpression(reply.afterExpression);
    }, 650);
  }

  async _fetchAudioBuffer(replyId, timeoutMs) {
    if (this._audioCache.has(replyId)) {
      return this._audioCache.get(replyId);
    }
    if (this._audioInflight.has(replyId)) {
      return this._audioInflight.get(replyId);
    }
    this.unlockAudio();
    if (!this.audioCtx) return null;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);

    const task = (async () => {
      try {
        const res = await fetch(`./voice/${encodeURIComponent(replyId)}.mp3`, {
          signal: ctrl.signal,
          cache: 'force-cache',
        });
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await this.audioCtx.decodeAudioData(arr.slice(0));
        this._audioCache.set(replyId, buf);
        return buf;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        this._audioInflight.delete(replyId);
      }
    })();

    this._audioInflight.set(replyId, task);
    return task;
  }

  /**
   * 頭をなでる操作を検知して stage.headpat(id) + onHeadpat コールバックを発火 (§7, §8)
   */
  _setupHeadpatListener() {
    if (!this.stageEl) return;
    let accumMove = 0;
    let lastX = null;

    const triggerIfReady = () => {
      const now = Date.now();
      if (now < this._headpatCooldownUntil) return;
      this._headpatCooldownUntil = now + 4500;
      if (this.mode === 'live' && this.stage) {
        try { this.stage.headpat?.(this.actorId, 1.0); } catch { /* ignore */ }
      }
      this.onHeadpat();
    };

    this.stageEl.addEventListener('pointermove', (e) => {
      if (e.target.closest('button')) return;
      const rect = this.stageEl.getBoundingClientRect();
      const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (ry > 0.48) {
        accumMove = 0;
        lastX = null;
        return;
      }
      if (lastX !== null) {
        const dx = Math.abs(e.clientX - lastX);
        if (dx > 2 && dx < 80) {
          accumMove += dx;
          if (accumMove >= 150) {
            accumMove = 0;
            triggerIfReady();
          }
        }
      }
      lastX = e.clientX;
    }, { passive: true });

    this.stageEl.addEventListener('pointerleave', () => {
      accumMove = 0;
      lastX = null;
    }, { passive: true });
  }
}
