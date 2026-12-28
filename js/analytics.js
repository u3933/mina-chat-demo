/**
 * analytics.js — 匿名のアバター選択件数集計（GoatCounter 連携）
 * - 送信するイベントは 4 種類のみ:
 *     avatar-first-mina / avatar-first-mina2 / avatar-switch-mina / avatar-switch-mina2
 * - 会話本文・入力文字・名前・利用者ID は一切送信しない
 * - ブロッカーや通信エラーで失敗しても UI や会話進行を一切妨げない
 */

const AVATAR_LABELS = {
  mina: 'ミナ',
  mina2: 'ミナツー',
};

let firstEventQueued = false;

/**
 * テスト用の内部状態リセット
 */
export function resetAnalyticsState() {
  firstEventQueued = false;
}

/**
 * アバター選択イベントを GoatCounter に匿名送信する
 * @param {'first' | 'switch'} kind
 * @param {'mina' | 'mina2'} avatarId
 * @param {number} retry
 */
export function countAvatar(kind, avatarId, retry = 10) {
  const label = AVATAR_LABELS[avatarId];
  if (!label || (kind !== 'first' && kind !== 'switch')) return false;

  // 最初の選択は 1 回のページ表示につき 1 回だけ送る
  if (kind === 'first') {
    if (firstEventQueued) return false;
    firstEventQueued = true;
  }

  const send = (remaining) => {
    const gc = typeof globalThis !== 'undefined' ? globalThis.goatcounter : null;
    if (!gc || typeof gc.count !== 'function') {
      if (remaining > 0) {
        setTimeout(() => send(remaining - 1), 500);
      }
      return;
    }

    try {
      gc.count({
        path: `avatar-${kind}-${avatarId}`,
        title: `アバター選択（${kind === 'first' ? '最初' : '切替'}）: ${label}`,
        event: true,
      });
    } catch {
      // 集計の失敗は無視する
    }
  };

  send(retry);
  return true;
}
