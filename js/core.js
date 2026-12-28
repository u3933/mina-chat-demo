/**
 * core.js — 文章の正規化、意図の判定、名前と話題の抽出（仕様書 §9 準拠）
 */

export const normalize = (s) => s.normalize('NFKC').toLowerCase()
  .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)) // カタカナ→ひらがな
  .replace(/[^\p{L}\p{N}]/gu, '').replace(/ー/g, '')   // 記号・絵文字・長音を除去
  .replace(/w+$/, '')                                    // 語尾の「www」
  .replace(/(.)\1{2,}/gu, '$1$1');                        // 3連続以上は2文字に

const bigrams = (s) => {
  const t = `^${s}$`, out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
};

export const similarity = (a, b) => {
  const A = bigrams(a), B = bigrams(b), rest = [...B];
  let hit = 0;
  for (const x of A) {
    const i = rest.indexOf(x);
    if (i >= 0) { hit++; rest.splice(i, 1); }
  }
  return (2 * hit) / (A.length + B.length);
};

const NEGATION = /(じゃない|ではない|じゃなかった|くない|くなかった|なくはない|てない)/;

export function classify(text, intents, threshold = 0.5) {
  const s = normalize(text);
  if (!s) return { id: 'empty', score: 1 };
  const hits = [];
  for (const it of intents) {
    if ((it.exclude || []).some(w => s.includes(normalize(w)))) continue;
    let score = Math.max(0, ...it.examples.map(e => similarity(s, normalize(e))));
    if (it.keywords.some(w => s.includes(normalize(w)))) score = Math.max(score, 0.8);
    if ((it.exact || []).some(w => s === normalize(w))) score = 1;
    if (score >= threshold) hits.push({ id: it.id, score, priority: it.priority || 0, polar: !!it.polar });
  }
  // 確実な一致(0.8以上)を、文字の近さだけの一致より必ず優先する
  const sure = h => (h.score >= 0.8 ? 1 : 0);
  hits.sort((a, b) => sure(b) - sure(a) || b.priority - a.priority || b.score - a.score);
  const top = hits[0];
  if (!top) return { id: 'unknown', score: 0 };
  if (top.polar && NEGATION.test(s)) return { id: 'negated', score: top.score };
  return { id: top.id, score: top.score };
}

// 名前の聞き取り。「僕は疲れた」を名前と誤解しないよう、はっきりした言い方だけを拾う
export function extractName(text, waitingForName = false) {
  const t = text.normalize('NFKC').trim().replace(/[。、！!？?\s]+$/u, '');
  const m = t.match(/(?:名前は|なまえは)(.{1,12}?)(?:です|だよ|だ|っていう|と言います|といいます)?$/u)
    || t.match(/^(?:僕|ぼく|私|わたし|俺|おれ)?は?(.{1,12}?)(?:って呼んで|と呼んで)/u)
    || (waitingForName && t.match(/^(?:僕は|ぼくは|私は|わたしは|俺は|おれは)?(.{1,12}?)(?:です|だよ|だ|っていう|と言います|といいます)?$/u));
  const name = m && m[1].trim();
  if (!name || /[はがをの、。]|ない|教えて|何|なに|誰|だれ|秘密|ひみつ|うん|はい|いいえ|いや/u.test(name)) return null;
  return name;
}

// 「昨日ラーメン食べたよ」→ { noun: 'ラーメン', verb: '食べた' }
export function extractTopic(text) {
  const t = text.normalize('NFKC').replace(/(昨日|今日|さっき|今朝|今|この前|先週|友達と|家族と)(は|も)?、?/gu, '');
  const m = t.match(/([\p{L}\p{N}ー]{1,10}?)(?:を|に|へ|で)?(食べた|飲んだ|見た|観た|行った|買った|読んだ|遊んだ)/u);
  return m ? { noun: m[1], verb: m[2] } : null;
}
