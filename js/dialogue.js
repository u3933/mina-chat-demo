/**
 * dialogue.js — 会話の状態管理と返事の選択（仕様書 §3, §4, §5, §6, §8, §13 準拠）
 * すべての会話状態はブラウザ内メモリ上のみに保持し、永続化や外部送信は一切行わない。
 */

import { normalize, classify, extractName, extractTopic } from './core.js';

const YES_PATTERNS = ['うん', 'はい', 'そう', '好き', 'すき', 'いいよ', 'おいしかった', '大満足', '楽しかった', 'おもしろかった', '最高', 'おすすめ', 'アリ', 'あり', '賛成', 'ゆっくり', 'のんびりする', '食べたよ', 'まだ眠い', '見たよ', '行きたい', '気になる', '盛り上がった', 'またやりたい', 'ずっと欲しかった', '過ごしやすい', '気が紛れ'];
const NO_PATTERNS = ['ううん', 'いいえ', 'いや', '別に', 'べつに', '嫌い', 'きらい', 'だめ', 'ダメ', 'まだ', 'あんまり', 'あまり', '苦手', 'ナシ', 'なし', '微妙', 'まあまあ', 'ふつう', 'しない', '静かに', 'もう行く', 'もう少しだけ', 'すっきり起きた', '今はいいかな'];

export const DEFAULT_CHOICES = ['こんにちは', '何ができるの？', 'かわいいね', 'ポーズして'];

export function createInitialState() {
  return {
    userName: null,
    waitingFor: null,   // null | 'yesno' | 'name' | 'free'
    topic: null,
    recentReplyIds: [], // 直近5件
    intentCounts: {},
    unknownStreak: 0,
    askedTopics: [],    // 1回の会話で同じ steer 質問を2度しないため
    replyTurnCount: 0,  // ポーズ頻度を約3回に1回に調整するためのカウンタ
  };
}

export function getTimeBand(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h <= 10) return 'morning';
  if (h >= 11 && h <= 16) return 'day';
  if (h >= 17 && h <= 22) return 'evening';
  return 'night';
}

export function formatCurrentTime(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function detectYesNo(text) {
  const norm = normalize(text);
  if (!norm) return null;
  // 完全一致を最優先（「まだ眠い」が「まだ」に吸われるのを防ぐ）
  for (const w of NO_PATTERNS) {
    if (norm === normalize(w)) return 'no';
  }
  for (const w of YES_PATTERNS) {
    if (norm === normalize(w)) return 'yes';
  }
  // 先頭一致（否定を先にチェックして「好きじゃない」「あんまり〜」等の誤認防止）
  for (const w of NO_PATTERNS) {
    if (norm.startsWith(normalize(w))) return 'no';
  }
  for (const w of YES_PATTERNS) {
    if (norm.startsWith(normalize(w))) return 'yes';
  }
  // 話題（「昨日ラーメン食べたよ」等）を含む場合は yes/no 誤認を防ぎ通常判定へ戻す
  if (extractTopic(text)) return null;
  for (const w of NO_PATTERNS) {
    if (norm.includes(normalize(w))) return 'no';
  }
  for (const w of YES_PATTERNS) {
    if (norm.includes(normalize(w))) return 'yes';
  }
  return null;
}

function isDirectPoseRequest(text) {
  const norm = normalize(text);
  return norm === normalize('ポーズして') || norm === normalize('ポーズみせて') || norm === normalize('ぽーずして');
}

function fillTemplate(text, { userName, noun, time }) {
  return String(text || '')
    .replace(/\{name\}/g, userName ? String(userName).slice(0, 12) : '')
    .replace(/\{noun\}/g, noun ? String(noun).slice(0, 10) : '')
    .replace(/\{time\}/g, time || '');
}

/**
 * 候補集合から §5 の優先順位に従って1件選ぶ
 */
function pickReplyCandidate(candidates, state, context = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const timeBand = context.timeBand || getTimeBand(context.now || new Date());
  const intentCount = context.intentCount ?? 1;
  const hasName = Boolean(state.userName);

  // 1. 条件フィルタ
  const eligible = candidates.filter((r) => {
    const cond = r.conditions || {};
    // {name} を含む返事は名前を知っているときだけ候補にする
    if ((r.text && r.text.includes('{name}')) && !hasName) return false;
    if (cond.needsName === true && !hasName) return false;
    if (cond.time && cond.time !== timeBand) return false;
    if (typeof cond.minCount === 'number' && intentCount < cond.minCount) return false;
    return true;
  });

  if (eligible.length === 0) return null;

  // 2. recentReplyIds にあるものを除く（全滅したら除かずに使う）
  const recentSet = new Set(state.recentReplyIds || []);
  let pool = eligible.filter((r) => !recentSet.has(r.id));
  if (pool.length === 0) pool = eligible;

  // 3. 条件が付いている返事を優先（特に minCount >= 3 は最優先）
  const scoreCondition = (r) => {
    const c = r.conditions;
    if (!c) return 0;
    let s = 0;
    if (typeof c.minCount === 'number' && c.minCount >= 2 && intentCount >= c.minCount) s += 4;
    if (c.time && c.time === timeBand) s += 2;
    if (c.needsName && hasName) s += 1;
    return s;
  };

  let maxScore = -1;
  for (const r of pool) {
    const sc = scoreCondition(r);
    if (sc > maxScore) maxScore = sc;
  }
  const topPool = pool.filter((r) => scoreCondition(r) === maxScore);
  const rand = typeof context.random === 'function' ? context.random : Math.random;
  return topPool[Math.floor(rand() * topPool.length)] || topPool[0];
}

function finalizeReply(rawReply, state, meta = {}) {
  const now = meta.now || new Date();
  const timeStr = formatCurrentTime(now);
  const text = fillTemplate(rawReply.text, {
    userName: state.userName,
    noun: meta.noun,
    time: timeStr,
  });

  // recentReplyIds（直近5件）を更新
  if (rawReply.id) {
    state.recentReplyIds = [...state.recentReplyIds.filter((id) => id !== rawReply.id), rawReply.id].slice(-5);
  }

  // 待ち状態の更新（serious 以外は ask があればセット）
  if (rawReply.intent === 'serious') {
    state.waitingFor = null;
    state.topic = null;
  } else if (rawReply.ask && rawReply.ask.waitingFor) {
    state.waitingFor = rawReply.ask.waitingFor;
    state.topic = rawReply.ask.topic || null;
  } else {
    state.waitingFor = null;
    state.topic = null;
  }

  state.replyTurnCount = (state.replyTurnCount || 0) + 1;

  // §7: ポーズは毎回出さず、目安は返事の3回に1回（pose_request と welcome は例外で必ず表示）
  let effectivePose = rawReply.pose || null;
  let effectiveGesture = rawReply.gesture || null;
  const alwaysAllowPose = rawReply.intent === 'pose_request' || rawReply.intent === 'welcome' || rawReply.intent === 'name_learned';
  if (effectivePose && !alwaysAllowPose && state.replyTurnCount % 3 !== 1) {
    effectivePose = null;
    if (!effectiveGesture) effectiveGesture = 'nod';
  }

  // choices: serious は空配列、未指定時はデフォルト候補
  const choices = Array.isArray(rawReply.choices)
    ? rawReply.choices
    : DEFAULT_CHOICES;

  return {
    id: rawReply.id,
    intent: rawReply.intent,
    text,
    expression: rawReply.expression || 'smile',
    afterExpression: rawReply.afterExpression || null,
    pose: effectivePose,
    gesture: effectiveGesture,
    voice: Boolean(rawReply.voice),
    choices,
    link: rawReply.link || null,
  };
}

/**
 * §13 準拠の差し替え可能な返事取得入口
 * 戻り値: { id, intent, text, expression, afterExpression, pose, gesture, voice, choices, link }
 */
export async function getReply(rawText, state, deps = {}) {
  const intents = deps.intents || [];
  const replies = deps.replies || [];
  const now = deps.now || new Date();
  const random = deps.random || Math.random;
  const byIntent = (intentId) => replies.filter((r) => r.intent === intentId);

  // 入力200文字制限 (§8)
  const text = String(rawText ?? '').slice(0, 200);
  const timeBand = getTimeBand(now);

  const pickByIntent = (intentId, extraMeta = {}) => {
    const count = (state.intentCounts[intentId] || 0) + 1;
    state.intentCounts[intentId] = count;
    const chosen = pickReplyCandidate(byIntent(intentId), state, {
      timeBand,
      intentCount: count,
      now,
      random,
    });
    if (!chosen) return null;
    return finalizeReply(chosen, state, { ...extraMeta, now });
  };

  // 現在の待ち状態を一旦取り出して、1回限りで消費・解除する (§4)
  const prevWaiting = state.waitingFor;
  const prevTopic = state.topic;
  state.waitingFor = null;
  state.topic = null;

  // 1. 空の入力（記号や絵文字だけ）
  const norm = normalize(text);
  if (!norm) {
    return pickByIntent('empty');
  }

  // 意図判定を先に行い、serious をどの状態でも最優先にする (§3.2)
  const cls = classify(text, intents);
  if (cls.id === 'serious') {
    state.unknownStreak = 0;
    const seriousFixed = byIntent('serious')[0];
    return finalizeReply(seriousFixed, state, { now });
  }

  // §8 特別ルール: 「ポーズして」は判定を通さず直接 pose_request
  if (isDirectPoseRequest(text)) {
    state.unknownStreak = 0;
    return pickByIntent('pose_request');
  }

  // 3. 直前の質問への答え（待ち状態 §4）
  if (prevWaiting === 'yesno') {
    const yn = detectYesNo(text);
    if (yn) {
      state.unknownStreak = 0;
      const specificIntent = prevTopic ? `yesno_${yn}_${prevTopic}` : null;
      if (specificIntent && byIntent(specificIntent).length > 0) {
        return pickByIntent(specificIntent);
      }
      return pickByIntent(`yesno_${yn}`);
    }
    // どちらでもなければ通常の流れへ
  } else if (prevWaiting === 'name') {
    // 初期選択肢ボタン等のはっきりした別意図ならそちらを優先、それ以外は名前として扱う
    const clearOtherIntent = cls.id !== 'unknown' && cls.score >= 0.8;
    const extracted = extractName(text, true);
    if (extracted && !clearOtherIntent) {
      state.userName = extracted.slice(0, 12);
      state.unknownStreak = 0;
      return pickByIntent('name_learned');
    }
    if (!clearOtherIntent) {
      state.unknownStreak = 0;
      return pickByIntent('name_declined');
    }
  } else if (prevWaiting === 'free') {
    // はっきりした意図があるとき、または質問文（？付き）・短語以外の文は通常判定へ流す
    const clearIntent = cls.id !== 'unknown' && cls.score >= 0.8;
    const looksLikeNewQuestion = /[?？]$/.test(text.trim()) || norm.length > 8;
    if (!clearIntent && !looksLikeNewQuestion) {
      const topicHit = extractTopic(text);
      if (topicHit && byIntent(`echo_${topicHit.verb}`).length > 0) {
        state.unknownStreak = 0;
        return pickByIntent(`echo_${topicHit.verb}`, { noun: topicHit.noun });
      }
      state.unknownStreak = 0;
      return pickByIntent('free_reply');
    }
  }

  // 4. 名前の聞き取り（通常時）
  const explicitName = extractName(text, false);
  if (explicitName) {
    state.userName = explicitName.slice(0, 12);
    state.unknownStreak = 0;
    return pickByIntent('name_learned');
  }

  // 5. 意図の判定（food の場合は先に extractTopic を試し、取れたら 6 へ）
  if (cls.id === 'food') {
    const topicHit = extractTopic(text);
    if (topicHit && byIntent(`echo_${topicHit.verb}`).length > 0) {
      state.unknownStreak = 0;
      return pickByIntent(`echo_${topicHit.verb}`, { noun: topicHit.noun });
    }
    state.unknownStreak = 0;
    return pickByIntent('food');
  }

  if (cls.id !== 'unknown') {
    state.unknownStreak = 0;
    return pickByIntent(cls.id);
  }

  // 6. 話題を拾う
  const topicHit = extractTopic(text);
  if (topicHit && byIntent(`echo_${topicHit.verb}`).length > 0) {
    state.unknownStreak = 0;
    return pickByIntent(`echo_${topicHit.verb}`, { noun: topicHit.noun });
  }

  // 7. 分からないとき (§6)
  state.unknownStreak = (state.unknownStreak || 0) + 1;
  if (state.unknownStreak >= 3) {
    state.unknownStreak = 0;
    return pickByIntent('demo_limit');
  }

  // steer: 同じ質問（topic）を1回の会話で2度しない
  const allSteers = byIntent('steer');
  const askedSet = new Set(state.askedTopics || []);
  let freshSteers = allSteers.filter((r) => !r.ask?.topic || !askedSet.has(r.ask.topic));
  if (freshSteers.length === 0) {
    // 全質問を使い切ったら demo_limit へ
    return pickByIntent('demo_limit');
  }
  const chosenSteer = pickReplyCandidate(freshSteers, state, { timeBand, intentCount: 1, now, random });
  if (chosenSteer?.ask?.topic) {
    state.askedTopics.push(chosenSteer.ask.topic);
  }
  return finalizeReply(chosenSteer, state, { now });
}

export function getWelcomeReply(state, deps = {}) {
  const replies = deps.replies || [];
  const welcome = replies.find((r) => r.intent === 'welcome');
  if (!welcome) return null;
  return finalizeReply(welcome, state, { now: deps.now || new Date() });
}

export function getHeadpatReply(state, deps = {}) {
  const replies = deps.replies || [];
  const now = deps.now || new Date();
  const random = deps.random || Math.random;
  const count = (state.intentCounts.headpat || 0) + 1;
  state.intentCounts.headpat = count;
  const chosen = pickReplyCandidate(
    replies.filter((r) => r.intent === 'headpat'),
    state,
    { timeBand: getTimeBand(now), intentCount: count, now, random }
  );
  if (!chosen) return null;
  return finalizeReply(chosen, state, { now });
}
