import { execFile } from 'node:child_process';

const COOLDOWN_MS = 10_000;

export function formatOsascriptNotificationArgs({ title, subtitle = '', body = '' }) {
  const script = [
    'on run argv',
    '  set tTitle to item 1 of argv',
    '  set tSub to item 2 of argv',
    '  set tBody to item 3 of argv',
    '  display notification tBody with title tTitle subtitle tSub',
    'end run'
  ].join('\n');
  return [
    '-e',
    script,
    '--',
    String(title || 'Codex Powertools').slice(0, 120),
    String(subtitle || '').slice(0, 120),
    String(body || '').slice(0, 240)
  ];
}

export function createNotifier({ settingsStore, platform = process.platform, execFileFn = execFile } = {}) {
  const lastSentByThread = new Map();

  function sendNotification({ title, subtitle = '', body = '', threadId = '', force = false } = {}) {
    if (platform !== 'darwin') {
      return Promise.resolve({ ok: false, skipped: 'non-darwin' });
    }
    const settings = settingsStore?.get?.() || {};
    if (!force && (settings.enabled === false || !settings.desktopNotifications)) {
      return Promise.resolve({ ok: false, skipped: 'disabled' });
    }

    const now = Date.now();
    if (!force) {
      const cooldownKey = threadId || '__global__';
      const prev = lastSentByThread.get(cooldownKey) || 0;
      if (now - prev < COOLDOWN_MS) {
        return Promise.resolve({ ok: false, skipped: 'cooldown' });
      }
      lastSentByThread.set(cooldownKey, now);
      if (lastSentByThread.size > 200) {
        const firstKey = lastSentByThread.keys().next().value;
        if (firstKey) lastSentByThread.delete(firstKey);
      }
    }

    const args = formatOsascriptNotificationArgs({ title, subtitle, body });
    return new Promise(resolve => {
      try {
        execFileFn('osascript', args, { timeout: 3000 }, err => {
          if (err) resolve({ ok: false, error: err.message });
          else resolve({ ok: true });
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || 'osascript failed' });
      }
    });
  }

  function notifyThreadFinished({ threadId, durationMs = 0, toolCount = 0 } = {}) {
    const settings = settingsStore?.get?.() || {};
    if (settings.enabled === false || !settings.desktopNotifications) {
      return Promise.resolve({ ok: false, skipped: 'disabled' });
    }
    const minSec = Math.max(0, Number(settings.notifyMinDurationSec) || 0);
    if (minSec > 0 && durationMs < minSec * 1000) {
      return Promise.resolve({ ok: false, skipped: 'below-min-duration' });
    }
    const secs = Math.max(1, Math.round(durationMs / 1000));
    return sendNotification({
      threadId,
      title: 'Codex 任务已完成',
      subtitle: threadId ? `会话 ${String(threadId).slice(0, 8)}` : '后台会话',
      body: `耗时约 ${secs}s · 累计工具调用 ${toolCount} 次`
    });
  }

  function testNotification() {
    return sendNotification({
      force: true,
      title: 'Codex Powertools 通知测试',
      subtitle: 'macOS 原生桌面通知',
      body: '后台长任务完成时将自动提醒您。'
    });
  }

  return {
    sendNotification,
    notifyThreadFinished,
    testNotification
  };
}
