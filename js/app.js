/**
 * app.js — ミナチャット デモサイト エントリポイント
 * - すべて相対パス (./)
 * - ブラウザ内メモリのみ（永続保存・外部API通信なし）
 * - 入力文・名前・話題・返事テキストはすべて textContent で表示（安全なDOM操作）
 */

import {
  createInitialState,
  getReply,
  getWelcomeReply,
  getHeadpatReply,
  DEFAULT_CHOICES,
} from './dialogue.js';
import { DemoAvatarController, AVATAR_CATALOG } from './avatar.js';
import { countAvatar } from './analytics.js';

const EXPRESSION_LABELS = {
  neutral: '通常',
  smile: '笑顔',
  smile_close: 'にっこり',
  wink: 'ウインク',
  shy: '照れ',
  surprised: '驚き',
  jitome: 'ジト目',
  angry: '怒り',
  sad: 'しょんぼり',
  suneru: 'すねる',
  sleepy: '眠い',
  sleep: 'おやすみ',
};

class MinaDemoApp {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.dom = {
      avatarSwitcher: $('avatarSwitcher'),
      btnAvatarMina: $('btnAvatarMina'),
      btnAvatarMina2: $('btnAvatarMina2'),
      avatarPickerScreen: $('avatarPickerScreen'),
      pickerGrid: $('pickerGrid'),
      workspace: $('workspace'),
      stageCard: $('stageCard'),
      avatarCanvas: $('avatarCanvas'),
      avatarStill: $('avatarStill'),
      statusText: $('statusText'),
      btnVoiceToggle: $('btnVoiceToggle'),
      viewSwitcher: $('viewSwitcher'),
      messageList: $('messageList'),
      choicesBar: $('choicesBar'),
      composerForm: $('composerForm'),
      composerInput: $('composerInput'),
    };

    this.state = createInitialState();
    this.intents = [];
    this.replies = [];
    this._dataReadyPromise = null;
    this._initialSelected = false;
    this._previewStages = [];
    this._turnSeq = 0;
    this._waitTimer = null;
    this._thinkingRow = null;

    this.avatar = new DemoAvatarController({
      canvas: this.dom.avatarCanvas,
      stillImg: this.dom.avatarStill,
      stageEl: this.dom.stageCard,
      onStatusChange: (st) => this._renderStatus(st),
      onHeadpat: () => this._handleHeadpat(),
    });
  }

  async init() {
    this._bindEvents();

    // JSONデータは裏で先読みしつつ、先に最初の選択画面を表示する（ここでは集計イベントを送らない）
    this._dataReadyPromise = Promise.all([
      this._fetchJson('./data/intents.json'),
      this._fetchJson('./data/replies.json'),
    ]).then(([intents, replies]) => {
      this.intents = Array.isArray(intents) ? intents : [];
      this.replies = Array.isArray(replies) ? replies : [];
    });

    this._renderPickerScreen();
  }

  _renderPickerScreen() {
    const grid = this.dom.pickerGrid;
    if (!grid) return;
    grid.replaceChildren();

    // ページを開くたびに左右の並びをランダムにする（位置による偏りを減らす）
    const order = Math.random() < 0.5 ? ['mina', 'mina2'] : ['mina2', 'mina'];

    for (const key of order) {
      const info = AVATAR_CATALOG[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-card';
      btn.dataset.avatar = key;
      btn.setAttribute('aria-label', `${info.label}と話す`);

      const preview = document.createElement('div');
      preview.className = 'picker-preview';

      const bg = document.createElement('img');
      bg.className = 'picker-preview-bg';
      bg.src = './assets/backgrounds/background.jpg';
      bg.alt = '';
      bg.setAttribute('aria-hidden', 'true');

      const canvas = document.createElement('canvas');
      canvas.className = 'picker-preview-canvas';
      canvas.setAttribute('aria-hidden', 'true');

      preview.appendChild(bg);
      preview.appendChild(canvas);

      const nameEl = document.createElement('span');
      nameEl.className = 'picker-name';
      nameEl.textContent = info.label;

      btn.appendChild(preview);
      btn.appendChild(nameEl);

      btn.addEventListener('click', () => {
        this._selectInitialAvatar(key);
      });

      grid.appendChild(btn);
      this._mountPickerPreview(key, canvas);
    }
  }

  async _mountPickerPreview(key, canvas) {
    try {
      const AvatarStageCtor = globalThis.AvatarStage;
      if (typeof AvatarStageCtor !== 'function') return;
      const bundle = await this.avatar.ensureBundle(key);
      if (this._initialSelected) return;

      const previewStage = new AvatarStageCtor(canvas, {
        avatar: { data: bundle },
        camera: 'bust',
        background: 'transparent',
        useWebGL: true,
        maxDpr: Math.min(globalThis.devicePixelRatio || 1.5, 2),
        autoResize: true,
        autoStart: true,
        idle: true,
        autoBlink: true,
        physics: true,
        autoAizuchi: false,
        pointerGaze: false,
        pointerHeadpat: false,
      });

      this._previewStages.push(previewStage);
      await previewStage.ready();
      if (this._initialSelected) {
        try { previewStage.destroy(); } catch { /* ignore */ }
        return;
      }
      const actorId = (Array.isArray(previewStage.actorOrder) && previewStage.actorOrder[0]) || bundle.id || 'all';
      previewStage.setExpression?.(actorId, 'smile');
      previewStage.setArmAccessorySway?.(actorId, { upper: true, lower: true, lowerBack: false });
    } catch {
      // プレビュー描画に失敗してもボタン選択と会話開始は継続できる
    }
  }

  _destroyPickerPreviews() {
    for (const st of this._previewStages) {
      try { st.destroy(); } catch { /* ignore */ }
    }
    this._previewStages = [];
  }

  async _selectInitialAvatar(key) {
    if (this._initialSelected || !AVATAR_CATALOG[key]) return;
    this._initialSelected = true;

    // 最初の選択イベントを非同期送信（失敗しても画面遷移を待たせない）
    countAvatar('first', key);

    this._destroyPickerPreviews();

    if (this.dom.avatarPickerScreen) this.dom.avatarPickerScreen.hidden = true;
    if (this.dom.workspace) this.dom.workspace.hidden = false;
    if (this.dom.avatarSwitcher) this.dom.avatarSwitcher.hidden = false;
    this._updateAvatarSwitcherUI(key);

    this.dom.statusText.textContent = '読込中...';

    await Promise.all([
      this._dataReadyPromise,
      this.avatar.loadAvatar(key),
    ]);

    // 最初の挨拶を表示（§8）＆初回挨拶音声があれば事前プリロード（§7）
    const welcome = getWelcomeReply(this.state, { replies: this.replies });
    if (welcome) {
      if (welcome.voice) {
        this.avatar.preloadVoice(welcome.id);
      }
      this._playMinaReply(welcome, { instant: false });
    } else {
      this._renderChoices(DEFAULT_CHOICES);
    }
  }

  _updateAvatarSwitcherUI(key) {
    this.dom.btnAvatarMina.classList.toggle('active', key === 'mina');
    this.dom.btnAvatarMina2.classList.toggle('active', key === 'mina2');
    this.dom.btnAvatarMina.setAttribute('aria-selected', String(key === 'mina'));
    this.dom.btnAvatarMina2.setAttribute('aria-selected', String(key === 'mina2'));
  }

  async _fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
    return res.json();
  }

  _bindEvents() {
    // アバター切替（標準ミナ / ミナツー）
    this.dom.btnAvatarMina.addEventListener('click', () => this._switchAvatar('mina'));
    this.dom.btnAvatarMina2.addEventListener('click', () => this._switchAvatar('mina2'));

    // アバター表示ビュー切替（顔 / バスト / 上半身 / 全身）
    if (this.dom.viewSwitcher) {
      this.dom.viewSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-view]');
        if (!btn) return;
        this._switchView(btn.dataset.view);
      });
    }

    // 音声ON/OFFボタン（初期OFF、押下で AudioContext アンロック）
    this.dom.btnVoiceToggle.addEventListener('click', () => {
      const next = !this.avatar.voiceEnabled;
      this.avatar.setVoiceEnabled(next);
      this.dom.btnVoiceToggle.classList.toggle('voice-on', next);
      this.dom.btnVoiceToggle.setAttribute('aria-pressed', String(next));
      this.dom.btnVoiceToggle.textContent = next ? '🔊 音声ON' : '🔇 声を出す';
    });

    // メッセージ送信
    this.dom.composerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = this.dom.composerInput.value.slice(0, 200);
      this.dom.composerInput.value = '';
      this._handleUserMessage(raw);
    });
  }

  async _switchAvatar(key) {
    if (!this._initialSelected || !AVATAR_CATALOG[key]) return;
    if (this.avatar.avatarKey === key) return;

    // 会話中のユーザー操作による切り替えのみ送信
    countAvatar('switch', key);
    this._updateAvatarSwitcherUI(key);

    this.dom.statusText.textContent = '切替中...';
    await this.avatar.loadAvatar(key);
  }

  _switchView(view) {
    const applied = this.avatar.setView(view);
    if (!this.dom.viewSwitcher) return;
    for (const btn of this.dom.viewSwitcher.querySelectorAll('button[data-view]')) {
      const isActive = btn.dataset.view === applied;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }

  _renderStatus(st) {
    const exprLabel = EXPRESSION_LABELS[st.expression] || st.expression || '通常';
    this.dom.statusText.textContent = st.mode === 'still' ? `Still・${exprLabel}` : `Ready・${exprLabel}`;
  }

  _cancelPendingTurn() {
    this._turnSeq++;
    if (this._waitTimer) {
      clearTimeout(this._waitTimer);
      this._waitTimer = null;
    }
    if (this._thinkingRow) {
      this._thinkingRow.remove();
      this._thinkingRow = null;
    }
    this.avatar.stopCurrentAction();
  }

  async _handleUserMessage(rawText) {
    // 音声ON時のユーザー操作アンロック
    if (this.avatar.voiceEnabled) {
      this.avatar.unlockAudio();
    }

    // 連続送信時：前の待機・音声・文字送り・口パクを即座に止める（§7, §12）
    this._cancelPendingTurn();
    const myTurn = this._turnSeq;

    const clipped = String(rawText ?? '').slice(0, 200);
    if (clipped.trim()) {
      this._appendUserBubble(clipped);
    }

    // §7.1: 送信と同時にうなずくか首をかしげる
    this.avatar.onUserSend();

    // 短い間（0.26〜0.55秒）だけ「…」を表示しつつ、音声ONなら裏で先読みする
    const waitMs = Math.min(550, Math.max(260, 260 + clipped.length * 8));
    const thinkingRow = this._appendThinkingBubble();
    this._thinkingRow = thinkingRow;

    const reply = await getReply(clipped, this.state, {
      intents: this.intents,
      replies: this.replies,
    });

    if (reply && reply.voice && this.avatar.voiceEnabled) {
      this.avatar.preloadVoice(reply.id);
    }

    this._waitTimer = setTimeout(() => {
      if (myTurn !== this._turnSeq) return;
      this._waitTimer = null;
      if (this._thinkingRow) {
        this._thinkingRow.remove();
        this._thinkingRow = null;
      }
      if (reply) {
        this._playMinaReply(reply);
      }
    }, waitMs);
  }

  _handleHeadpat() {
    const reply = getHeadpatReply(this.state, { replies: this.replies });
    if (!reply) return;
    this._cancelPendingTurn();
    this._playMinaReply(reply);
  }

  _playMinaReply(reply) {
    const { bubbleEl, textEl } = this._appendAiBubble(reply.link);
    this._renderChoices(reply.choices);

    this.avatar.performReply(reply, {
      onTextUpdate: (partial) => {
        textEl.textContent = partial;
        this._scrollToBottom();
      },
      onFinish: () => {
        // 念のため最終全文を保証
        textEl.textContent = reply.text;
        this._scrollToBottom();
      },
    });
    // フォーカスを戻しやすいようスクロール追従
    bubbleEl.scrollIntoView({ block: 'nearest' });
  }

  _appendUserBubble(text) {
    const row = document.createElement('div');
    row.className = 'msg-row user';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    // §8: 入力文は必ず textContent で表示（XSS完全防止）
    bubble.textContent = text;
    row.appendChild(bubble);
    this.dom.messageList.appendChild(row);
    this._scrollToBottom();
  }

  _appendThinkingBubble() {
    const row = document.createElement('div');
    row.className = 'msg-row ai';
    const sender = document.createElement('div');
    sender.className = 'msg-sender';
    sender.textContent = 'ミナ';
    row.appendChild(sender);

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    const dots = document.createElement('span');
    dots.className = 'thinking-dots';
    dots.setAttribute('aria-label', '考え中');
    for (let i = 0; i < 3; i++) {
      dots.appendChild(document.createElement('span'));
    }
    bubble.appendChild(dots);
    row.appendChild(bubble);
    this.dom.messageList.appendChild(row);
    this._scrollToBottom();
    return row;
  }

  _appendAiBubble(linkInfo = null) {
    const row = document.createElement('div');
    row.className = 'msg-row ai';
    const sender = document.createElement('div');
    sender.className = 'msg-sender';
    sender.textContent = 'ミナ';
    row.appendChild(sender);

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    const textEl = document.createElement('div');
    textEl.textContent = '';
    bubble.appendChild(textEl);

    // §8 serious 専用の相談窓口リンク（https のみ許可）
    if (linkInfo && typeof linkInfo.url === 'string' && linkInfo.url.startsWith('https://')) {
      const a = document.createElement('a');
      a.className = 'msg-link';
      a.href = linkInfo.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = linkInfo.label || linkInfo.url;
      bubble.appendChild(a);
    }

    row.appendChild(bubble);
    this.dom.messageList.appendChild(row);
    this._scrollToBottom();
    return { row, bubbleEl: bubble, textEl };
  }

  _renderChoices(choices) {
    const bar = this.dom.choicesBar;
    bar.replaceChildren();
    if (!Array.isArray(choices) || choices.length === 0) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    for (const label of choices.slice(0, 4)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-chip';
      btn.textContent = String(label);
      btn.addEventListener('click', () => {
        this._handleUserMessage(String(label));
      });
      bar.appendChild(btn);
    }
  }

  _scrollToBottom() {
    this.dom.messageList.scrollTop = this.dom.messageList.scrollHeight;
  }
}

const app = new MinaDemoApp();
window.__MINA_DEMO__ = app;
app.init();
