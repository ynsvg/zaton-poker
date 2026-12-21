/*
 * Zaton Poker — минимальная интеграция с Telegram Bot API без сторонних библиотек.
 * Бот отвечает на /start и /help и открывает мини-приложение (в личке — кнопкой web_app,
 * в группе — ссылкой на Main Mini App). Запускается только если задан BOT_TOKEN.
 */

import fs from 'node:fs';

/** Прочитать .env в process.env (не перезаписывая уже заданные переменные). */
export function loadDotEnv(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const text = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      value = value.replace(/\\n/g, '\n');
      if (process.env[key] === undefined || process.env[key] === '') process.env[key] = value;
    }
  } catch (err) {
    console.warn('[env] Не удалось прочитать .env:', err.message);
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (typeof t.unref === 'function') t.unref();
  });
}

function extractRoomCode(payload) {
  if (!payload) return '';
  const s = String(payload).trim();
  const cleaned = s.replace(/^room[_-]?/i, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(cleaned) ? cleaned : '';
}

function buildUrl(base, code) {
  if (!base) return '';
  const clean = String(base).replace(/\/+$/, '');
  return code ? `${clean}/?room=${encodeURIComponent(code)}` : clean;
}

export async function startTelegramBot({ token, botUsername = '', webappUrl = '', port = 3000, logger = console } = {}) {
  if (!token) return null;
  const apiBase = `https://api.telegram.org/bot${token}`;
  const log = (...args) => logger.log('[bot]', ...args);
  const warn = (...args) => logger.warn('[bot]', ...args);

  async function api(method, payload = {}, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${apiBase}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      let data;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok || !data?.ok) {
        const desc = data?.description || `HTTP ${res.status}`;
        throw new Error(`${method}: ${desc}`);
      }
      return data.result;
    } finally {
      clearTimeout(timer);
    }
  }

  const me = await api('getMe');
  const username = me.username || String(botUsername).replace(/^@/, '');
  const baseUrl = String(webappUrl || '').replace(/\/+$/, '');
  const hasHttps = /^https:\/\//i.test(baseUrl);

  if (!hasHttps) {
    warn('WEBAPP_URL не задан или не HTTPS — кнопка запуска Mini App в Telegram работать не будет.');
  }

  // Меню бота и список команд (не критично, если не получится).
  try {
    if (hasHttps) {
      await api('setChatMenuButton', {
        menu_button: JSON.stringify({ type: 'web_app', text: 'Zaton Poker', web_app: { url: baseUrl } }),
      });
    }
    await api('setMyCommands', {
      commands: [
        { command: 'start', description: 'Открыть стол Zaton Poker' },
        { command: 'help', description: 'Как позвать друзей' },
      ],
    });
  } catch (err) {
    warn('Не удалось настроить меню бота:', err.message);
  }

  let stopped = false;
  let polling = false;
  let offset = 0;

  async function sendMessage(chatId, text, extra = {}) {
    return api('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    });
  }

  async function handleStart(msg, code) {
    const chat = msg.chat;
    const name = msg.from?.first_name ? `, ${msg.from.first_name}` : '';
    const isPrivate = chat.type === 'private';

    if (!hasHttps) {
      await sendMessage(
        chat.id,
        `Привет${name}! 👋\n\n<b>Zaton Poker</b> — покер с друзьями.\nСервер пока не настроен для Telegram: администратору нужно указать HTTPS-адрес в <code>WEBAPP_URL</code>.`,
        { reply_to_message_id: msg.message_id },
      );
      return;
    }

    const targetUrl = buildUrl(baseUrl, code);
    const keyboard = [];

    if (isPrivate) {
      keyboard.push([
        {
          text: code ? `♠ Открыть стол ${code}` : '♠ Открыть Zaton Poker',
          web_app: { url: targetUrl },
        },
      ]);
    } else {
      // В группах web_app-кнопки недоступны: ведём по прямой ссылке на Main Mini App.
      const directLink = code ? `https://t.me/${username}?startapp=${encodeURIComponent(code)}` : `https://t.me/${username}`;
      keyboard.push([{ text: code ? `♠ Открыть стол ${code}` : '♠ Открыть Zaton Poker', url: directLink }]);
    }

    const lines = [
      `<b>Zaton Poker</b> — техасский холдем для своих.`,
      '',
      code
        ? `Вас приглашают за стол <b>${code}</b>. Нажмите кнопку ниже — имя и аватар подтянутся из Telegram.`
        : 'Создайте стол в приложении и отправьте друзьям ссылку-приглашение — они сядут за один стол с вами.',
      '',
      '<i>Блайнды 10/20 · стек 2 000 · до 6 игроков</i>',
    ];

    if (!isPrivate) {
      lines.push('', 'Совет: чтобы ссылка сразу открывала приложение, включите Main Mini App в @BotFather.');
    }

    await sendMessage(chat.id, lines.join('\n'), {
      reply_markup: { inline_keyboard: keyboard },
      reply_to_message_id: msg.message_id,
    });
  }

  async function handleHelp(msg) {
    const lines = [
      '<b>Как играть с друзьями</b>',
      '',
      '1. Откройте приложение и нажмите «Создать стол».',
      '2. Скопируйте ссылку-приглашение или отправьте её в чат друзьям.',
      '3. Друзья открывают ссылку, занимают места. Хозяин стола нажимает «Начать игру».',
      '',
      'За столом до 6 игроков. Если друзей пока нет — добавьте ботов и потренируйтесь.',
      '',
      '♠ Блайнды 10/20, стартовый стек 2 000. На ход даётся 30 секунд.',
    ];
    await sendMessage(msg.chat.id, lines.join('\n'), { reply_to_message_id: msg.message_id });
  }

  async function handleUpdate(update) {
    const msg = update.message || update.edited_message;
    if (!msg || !msg.text) return;
    const text = String(msg.text).trim();
    if (!text.startsWith('/')) return;
    const match = text.match(/^\/([a-zA-Z0-9_]+)(?:@([a-zA-Z0-9_]+))?(?:\s+([\s\S]+))?$/);
    if (!match) return;
    const command = match[1].toLowerCase();
    const mention = match[2] || '';
    const payload = (match[3] || '').trim();
    if (mention && username && mention.toLowerCase() !== username.toLowerCase()) return;

    if (command === 'start') {
      await handleStart(msg, extractRoomCode(payload));
    } else if (command === 'help') {
      await handleHelp(msg);
    } else if (command === 'app') {
      await handleStart(msg, extractRoomCode(payload));
    }
  }

  async function pollLoop() {
    polling = true;
    log(`Бот @${username} на связи. Жду команды…`);
    while (!stopped) {
      try {
        const updates = await api(
          'getUpdates',
          { offset, timeout: 25, allowed_updates: ['message'] },
          35000,
        );
        if (!stopped && Array.isArray(updates)) {
          for (const update of updates) {
            offset = Math.max(offset, update.update_id + 1);
            handleUpdate(update).catch((err) => warn('Ошибка обработки команды:', err.message));
          }
        }
      } catch (err) {
        if (stopped) break;
        const msg = err?.name === 'AbortError' ? 'таймаут long-polling' : err.message;
        warn('getUpdates:', msg);
        await sleep(3000);
      }
    }
    polling = false;
  }

  // Не блокируем запуск сервера из-за сети: поллинг идёт в фоне.
  const loopPromise = pollLoop().catch((err) => warn('Поллинг остановлен:', err.message));

  return {
    username,
    stop() {
      stopped = true;
      // Не ждём завершения долгого getUpdates: сокет закроется по таймауту.
      void loopPromise;
    },
    api,
  };
}
