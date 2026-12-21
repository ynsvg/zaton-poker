/*
 * Zaton Poker — HTTP + WebSocket сервер.
 * Отдаёт статику мини-аппа, комнаты друзей и (опционально) запускает Telegram-бота.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomManager } from './rooms.js';
import { startTelegramBot, loadDotEnv } from './telegram.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const PUBLIC_FILES = new Set(['/', '/index.html', '/manifest.webmanifest', '/favicon.ico', '/offline.html']);
const PUBLIC_DIRS = ['/css/', '/js/', '/assets/', '/vendor/'];
const REACTIONS = new Set(['😂', '🔥', '😎', '😱', '👏', '🤝', '🍀', '💎', '🤔', '🃏', '🥳', '😤']);

function isPublicPath(pathname) {
  if (PUBLIC_FILES.has(pathname)) return true;
  return PUBLIC_DIRS.some((prefix) => pathname.startsWith(prefix));
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function intEnv(value, fallback, min = 0) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

/**
 * Создать сервер (без вызова listen — это делает main() или тесты).
 */
export function createPokerServer(options = {}) {
  const env = options.env || process.env;
  const manager = new RoomManager({
    turnSeconds: options.turnSeconds ?? intEnv(env.TURN_SECONDS, 30, 5),
    nextHandDelayMs: options.nextHandDelayMs ?? intEnv(env.HAND_DELAY_MS, 6000, 100),
    botDelayMinMs: options.botDelayMinMs ?? intEnv(env.BOT_DELAY_MIN_MS, 850, 0),
    botDelayMaxMs: options.botDelayMaxMs ?? intEnv(env.BOT_DELAY_MAX_MS, 1700, 0),
    roomTtlMs: options.roomTtlMs ?? intEnv(env.ROOM_TTL_MS, 30 * 60 * 1000, 1000),
    autoCleanup: options.autoCleanup ?? true,
    onChange: (room) => broadcastRoom(room),
  });

  /** @type {Map<WebSocket, {roomCode:string|null, playerId:string|null, msgTimes:number[], lastReaction:number}>} */
  const clients = new Map();
  const startedAt = Date.now();

  function send(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch (err) {
        console.error('[ws] send error:', err);
      }
    }
  }

  function hasOtherActiveClient(roomCode, playerId, exceptWs) {
    for (const [ws, meta] of clients) {
      if (ws !== exceptWs && meta.roomCode === roomCode && meta.playerId === playerId && ws.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  function broadcastRoom(room) {
    for (const [ws, meta] of clients) {
      if (meta.roomCode !== room.code || !meta.playerId) continue;
      if (ws.readyState !== WebSocket.OPEN) continue;
      try {
        send(ws, { type: 'room', room: manager.serializeRoom(room, meta.playerId) });
      } catch (err) {
        console.error('[ws] serialize/broadcast error:', err);
      }
    }
  }

  function detach(ws, { leave = false } = {}) {
    const meta = clients.get(ws);
    if (!meta || !meta.roomCode) return;
    const { roomCode, playerId } = meta;
    meta.roomCode = null;
    meta.playerId = null;
    const room = manager.rooms.get(roomCode);
    if (!room) return;
    try {
      if (leave) {
        manager.leaveRoom(roomCode, playerId);
      } else if (!hasOtherActiveClient(roomCode, playerId, ws)) {
        manager.disconnect(roomCode, playerId);
      }
    } catch (err) {
      console.error('[ws] detach error:', err.message);
    }
  }

  function handleMessage(ws, raw) {
    const meta = clients.get(ws);
    if (!meta) return;

    // Простое ограничение частоты сообщений.
    const now = Date.now();
    meta.msgTimes = meta.msgTimes.filter((t) => now - t < 10_000);
    if (meta.msgTimes.length >= 80) {
      send(ws, { type: 'error', message: 'Слишком много запросов. Подождите пару секунд.' });
      return;
    }
    meta.msgTimes.push(now);

    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      send(ws, { type: 'error', message: 'Некорректное сообщение' });
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    try {
      switch (msg.type) {
        case 'ping':
          send(ws, { type: 'pong', t: now });
          break;

        case 'create_room': {
          const profile = msg.profile || {};
          detach(ws);
          const room = manager.createRoom(profile);
          meta.roomCode = room.code;
          meta.playerId = String(profile.id).trim().slice(0, 64);
          broadcastRoom(room);
          break;
        }

        case 'join_room': {
          const profile = msg.profile || {};
          detach(ws);
          const { room } = manager.joinRoom(msg.code, profile);
          meta.roomCode = room.code;
          meta.playerId = String(profile.id).trim().slice(0, 64);
          broadcastRoom(room);
          break;
        }

        case 'leave_room': {
          if (!meta.roomCode) break;
          manager.leaveRoom(meta.roomCode, meta.playerId);
          meta.roomCode = null;
          meta.playerId = null;
          send(ws, { type: 'left' });
          break;
        }

        case 'add_bot': {
          requireSeat(meta);
          manager.addBot(meta.roomCode, meta.playerId);
          break;
        }

        case 'remove_bot': {
          requireSeat(meta);
          manager.removeBot(meta.roomCode, meta.playerId, String(msg.botId || ''));
          break;
        }

        case 'start_game': {
          requireSeat(meta);
          manager.startGame(meta.roomCode, meta.playerId);
          break;
        }

        case 'to_lobby': {
          requireSeat(meta);
          manager.toLobby(meta.roomCode, meta.playerId);
          break;
        }

        case 'update_profile': {
          requireSeat(meta);
          manager.updateProfile(meta.roomCode, meta.playerId, msg.profile || {});
          break;
        }

        case 'action': {
          requireSeat(meta);
          manager.playerAction(meta.roomCode, meta.playerId, msg.action);
          break;
        }

        case 'reaction': {
          requireSeat(meta);
          const emoji = String(msg.emoji || '');
          if (!REACTIONS.has(emoji)) return;
          if (now - meta.lastReaction < 350) return;
          meta.lastReaction = now;
          const room = manager.rooms.get(meta.roomCode);
          if (!room) return;
          const member = room.members.find((m) => m.id === meta.playerId);
          if (!member) return;
          const payload = {
            type: 'reaction',
            id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
            playerId: member.id,
            seat: member.seat,
            emoji,
            at: now,
          };
          for (const [clientWs, clientMeta] of clients) {
            if (clientMeta.roomCode === room.code && clientWs.readyState === WebSocket.OPEN) {
              send(clientWs, payload);
            }
          }
          break;
        }

        default:
          send(ws, { type: 'error', message: 'Неизвестная команда' });
      }
    } catch (err) {
      send(ws, { type: 'error', message: err?.message || 'Что-то пошло не так' });
    }
  }

  function requireSeat(meta) {
    if (!meta.roomCode || !meta.playerId) throw new Error('Вы пока не за столом');
  }

  // ────────────────────────────── HTTP ──────────────────────────────

  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Метод не поддерживается' });
        return;
      }
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname === '/api/health') {
        let connected = 0;
        for (const ws of clients.keys()) if (ws.readyState === WebSocket.OPEN) connected++;
        sendJson(res, 200, {
          ok: true,
          name: 'zaton-poker',
          rooms: manager.rooms.size,
          players: connected,
          uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        });
        return;
      }

      if (url.pathname === '/api/config') {
        sendJson(res, 200, {
          online: true,
          botUsername: (env.BOT_USERNAME || '').replace(/^@/, '') || null,
          webappUrl: env.WEBAPP_URL || null,
          turnSeconds: manager.turnSeconds,
        });
        return;
      }

      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        sendJson(res, 400, { error: 'Некорректный путь' });
        return;
      }
      if (pathname === '/') pathname = '/index.html';
      if (!isPublicPath(pathname)) {
        sendJson(res, 404, { error: 'Не найдено' });
        return;
      }

      const filePath = path.normalize(path.join(PROJECT_ROOT, pathname));
      if (!filePath.startsWith(PROJECT_ROOT + path.sep)) {
        sendJson(res, 403, { error: 'Доступ запрещён' });
        return;
      }

      fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
          if (pathname === '/favicon.ico') {
            res.writeHead(204);
            res.end();
            return;
          }
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('404 — файл не найден');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const type = MIME[ext] || 'application/octet-stream';
        const cacheable = ['.woff2', '.woff', '.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext);
        const headers = {
          'Content-Type': type,
          'Content-Length': stat.size,
          'Cache-Control': cacheable ? 'public, max-age=604800' : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        };
        if (ext === '.html') {
          // Разрешаем встраивание в Telegram WebView.
          headers['Content-Security-Policy'] =
            "default-src 'self'; img-src 'self' data: https: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' https://telegram.org 'unsafe-inline'; font-src 'self' data:; connect-src 'self' ws: wss: https://telegram.org; media-src 'self' data: blob:; frame-ancestors *";
        }
        res.writeHead(200, headers);
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => {
          res.destroy();
        });
        stream.pipe(res);
      });
    } catch (err) {
      console.error('[http] error:', err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
      else res.destroy();
    }
  });

  // ────────────────────────────── WebSocket ──────────────────────────────

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    let ok = false;
    try {
      const url = new URL(req.url, 'http://localhost');
      ok = url.pathname === '/ws';
    } catch {
      ok = false;
    }
    if (!ok) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    clients.set(ws, { roomCode: null, playerId: null, msgTimes: [], lastReaction: 0 });
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('message', (raw) => handleMessage(ws, raw));
    ws.on('close', () => {
      detach(ws);
      clients.delete(ws);
    });
    ws.on('error', (err) => {
      console.error('[ws] client error:', err.message);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 30_000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  let closed = false;
  return {
    server,
    wss,
    manager,
    clients,
    async listen(port = 0, host = '0.0.0.0') {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
      return server.address();
    },
    async close() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      for (const ws of wss.clients) {
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
      }
      manager.close();
      await new Promise((resolve) => wss.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// ────────────────────────────── Запуск ──────────────────────────────

function printBanner(port, botInfo) {
  const url = `http://localhost:${port}`;
  const lines = [
    '',
    '  ╭──────────────────────────────────────────────╮',
    '  │            Z A T O N   P O K E R             │',
    '  ╰──────────────────────────────────────────────╯',
    `  Локальный стол:   ${url}`,
    `  Сразу за стол:    ${url}/?demo=1`,
    botInfo.botUsername ? `  Telegram-бот:     @${botInfo.botUsername}` : '  Telegram-бот:     не подключён (работает локальный режим)',
    botInfo.webappUrl ? `  Mini App URL:     ${botInfo.webappUrl}` : '  Mini App URL:     не задан (нужен HTTPS для Telegram)',
    '',
  ];
  console.log(lines.join('\n'));
}

async function main() {
  loadDotEnv(path.join(PROJECT_ROOT, '.env'));
  const port = intEnv(process.env.PORT, 3000, 0);
  const host = process.env.HOST || '0.0.0.0';
  const app = createPokerServer({ env: process.env });
  let bot = null;

  const address = await app.listen(port, host);
  const actualPort = address.port;

  if (process.env.BOT_TOKEN) {
    try {
      bot = await startTelegramBot({
        token: process.env.BOT_TOKEN,
        botUsername: process.env.BOT_USERNAME || '',
        webappUrl: process.env.WEBAPP_URL || '',
        port: actualPort,
        logger: console,
      });
    } catch (err) {
      console.warn('[bot] Не удалось запустить Telegram-бота:', err?.message || err);
      console.warn('[bot] Сервер продолжит работу без бота. Проверьте BOT_TOKEN и доступ к api.telegram.org.');
    }
  }

  printBanner(actualPort, {
    botUsername: bot?.username || (process.env.BOT_USERNAME || '').replace(/^@/, ''),
    webappUrl: process.env.WEBAPP_URL || '',
  });

  const shutdown = async () => {
    console.log('\nОстанавливаю Zaton Poker…');
    if (bot) bot.stop();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  main().catch((err) => {
    console.error('Не удалось запустить сервер:', err);
    process.exit(1);
  });
}
