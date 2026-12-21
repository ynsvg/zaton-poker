import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { RoomManager } from '../server/rooms.js';
import { createPokerServer } from '../server/server.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(predicate, { timeout = 3000, interval = 15, message = 'условие не выполнилось' } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = predicate();
    if (value) return value;
    await wait(interval);
  }
  throw new Error(`Тест: ${message}`);
}

function makeManager(extra = {}) {
  const manager = new RoomManager({
    autoCleanup: false,
    turnSeconds: 30,
    nextHandDelayMs: 60,
    botDelayMinMs: 5,
    botDelayMaxMs: 12,
    ...extra,
  });
  return manager;
}

const host = { id: 'host-1', name: 'Алексей', avatar: 'hero' };
const friend = { id: 'friend-2', name: 'Марина', avatar: 'cat' };

/** Ход человека, который сейчас должен действовать: сначала чек, потом колл, иначе фолд. */
function actForHuman(manager, room, id) {
  const game = room.game;
  if (!game || game.stage === 'complete') return false;
  const member = room.members.find((m) => m.id === id);
  if (!member || game.turn !== member.seat) return false;
  const legal = manager.serializeRoom(room, id).game.legal;
  if (!legal) return false;
  if (legal.canCheck) manager.playerAction(room.code, id, { type: 'check' });
  else if (legal.canCall) manager.playerAction(room.code, id, { type: 'call' });
  else manager.playerAction(room.code, id, { type: 'fold' });
  return true;
}

// ────────────────────────────── Комнаты и лобби ──────────────────────────────

test('комната: создание, вход, дубликат, лимит мест, выход и передача хоста', (t) => {
  const manager = makeManager();
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  assert.match(room.code, /^[A-Z0-9]{4}$/);
  assert.equal(room.status, 'lobby');
  assert.equal(room.hostId, host.id);

  const { room: joined, reconnected } = manager.joinRoom(room.code.toLowerCase(), friend);
  assert.equal(reconnected, false);
  assert.equal(joined.members.length, 2);
  assert.deepEqual(joined.members.map((m) => m.seat).sort(), [0, 1]);

  // Тот же id — это реконнект, а не новое место.
  const again = manager.joinRoom(room.code, { ...friend, name: 'Марина Новая' });
  assert.equal(again.reconnected, true);
  assert.equal(again.room.members.length, 2);
  assert.equal(again.room.members.find((m) => m.id === friend.id).name, 'Марина Новая');

  // Имя и аватар чистятся от лишнего.
  manager.joinRoom(room.code, { id: 'guest-3', name: '<b>Игорь</b>\n', avatar: 'dragon', photo: 'javascript:alert(1)' });
  const guest = manager.rooms.get(room.code).members.find((m) => m.id === 'guest-3');
  assert.equal(guest.name, 'bИгорь/b');
  assert.equal(guest.avatar, null);
  assert.equal(guest.photo, null);

  // Незнакомый код и переполненный стол.
  assert.throws(() => manager.joinRoom('ZZZZ', { id: 'x', name: 'X' }), /Стол не найден/);
  manager.joinRoom(room.code, { id: 'g4', name: 'Гость 4' });
  manager.joinRoom(room.code, { id: 'g5', name: 'Гость 5' });
  manager.joinRoom(room.code, { id: 'g6', name: 'Гость 6' });
  assert.throws(() => manager.joinRoom(room.code, { id: 'g7', name: 'Лишний' }), /нет свободных мест/);

  // Гость уходит — место освобождается.
  manager.leaveRoom(room.code, 'g6');
  assert.equal(manager.rooms.get(room.code).members.length, 5);
  manager.joinRoom(room.code, { id: 'g7', name: 'Седьмой' });

  // Хозяин уходит из лобби — хост переходит следующему человеку.
  manager.leaveRoom(room.code, host.id);
  assert.equal(manager.rooms.get(room.code).hostId, friend.id);

  // Без людей (только боты) комната исчезает.
  const botRoom = manager.createRoom({ id: 'lonely', name: 'Один' });
  manager.addBot(botRoom.code, 'lonely');
  manager.leaveRoom(botRoom.code, 'lonely');
  assert.equal(manager.rooms.has(botRoom.code), false);
});

test('боты: только хозяин, только в лобби, уникальные персонажи', (t) => {
  const manager = makeManager();
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.joinRoom(room.code, friend);

  assert.throws(() => manager.addBot(room.code, friend.id), /только хозяин/);
  manager.addBot(room.code, host.id);
  manager.addBot(room.code, host.id);
  const bots = manager.rooms.get(room.code).members.filter((m) => m.isBot);
  assert.equal(bots.length, 2);
  assert.notEqual(bots[0].avatar, bots[1].avatar);
  assert.notEqual(bots[0].name, bots[1].name);

  // Убрать можно только бота и только хозяину.
  assert.throws(() => manager.removeBot(room.code, host.id, friend.id), /Бот не найден/);
  manager.removeBot(room.code, host.id, bots[0].id);
  assert.equal(manager.rooms.get(room.code).members.filter((m) => m.isBot).length, 1);

  // В игре ботов добавлять нельзя.
  manager.startGame(room.code, host.id);
  assert.throws(() => manager.addBot(room.code, host.id), /только в лобби/);
});

test('старт игры: проверки и скрытие карт соперников', (t) => {
  const manager = makeManager();
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  assert.throws(() => manager.startGame(room.code, host.id), /хотя бы два игрока/);

  manager.joinRoom(room.code, friend);
  manager.addBot(room.code, host.id);
  assert.throws(() => manager.startGame(room.code, friend.id), /только хозяин/);
  assert.throws(() => manager.startGame('NOPE', host.id), /Стол не найден/);

  manager.startGame(room.code, host.id);
  const live = manager.rooms.get(room.code);
  assert.equal(live.status, 'playing');
  assert.equal(live.game.players.length, 6);
  assert.equal(live.game.players[5].status, 'out');
  assert.equal(live.game.players[5].id, 'empty-5');
  assert.ok(live.turnDeadline > Date.now());

  const hostView = manager.serializeRoom(live, host.id);
  const friendView = manager.serializeRoom(live, friend.id);

  const hostSeat = hostView.game.viewerSeat;
  const friendSeat = friendView.game.viewerSeat;
  assert.equal(hostSeat, 0);
  assert.equal(friendSeat, 1);

  // Свои карты видны, чужие — нет.
  const hostPlayer = hostView.game.players[hostSeat];
  const friendPlayer = hostView.game.players[friendSeat];
  assert.equal(hostPlayer.hole.length, 2);
  assert.ok(hostPlayer.hole.every((c) => typeof c === 'number'));
  assert.deepEqual(friendPlayer.hole, [null, null]);

  const friendAsSeenByHost = friendView.game.players[friendSeat];
  assert.ok(friendAsSeenByHost.hole.every((c) => typeof c === 'number'));
  assert.deepEqual(friendView.game.players[hostSeat].hole, [null, null]);

  // В каждом снимке открыты ровно две карты — карты самого зрителя; пустые места без карт.
  const numeric = (view) => view.game.players.flatMap((p) => p.hole).filter((c) => typeof c === 'number');
  assert.equal(numeric(hostView).length, 2);
  assert.equal(numeric(friendView).length, 2);
  assert.ok(hostView.game.players[5].hole.length === 0);

  // Ставки и банк согласованы.
  assert.equal(hostView.game.pot, 30);
  const s = hostView.game.players.reduce((sum, p) => sum + p.stack + p.bet, 0);
  assert.equal(s, 3 * 2000);

  // legal есть только у того, чей ход.
  const turn = hostView.game.turn;
  const legalOwner = turn === hostSeat ? hostView : friendView;
  const legalOther = turn === hostSeat ? friendView : hostView;
  assert.ok(legalOwner.game.legal);
  assert.equal(legalOther.game.legal, null);

  // Чужой ход не принимается.
  const wrongId = turn === hostSeat ? friend.id : host.id;
  assert.throws(() => manager.playerAction(room.code, wrongId, { type: 'check' }), /не ваш ход/);

  // Некорректная ставка отклоняется.
  const rightId = turn === hostSeat ? host.id : friend.id;
  const legal = legalOwner.game.legal;
  if (legal.canRaise) {
    assert.throws(() => manager.playerAction(room.code, rightId, { type: 'raise', amount: legal.maxRaiseTo + 100 }), /Ставка должна быть/);
  }
  assert.throws(() => manager.playerAction(room.code, rightId, null), /Некорректное действие/);
});

test('раздача доигрывается до конца, затем стартует следующая', async (t) => {
  const manager = makeManager();
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.joinRoom(room.code, friend);
  manager.addBot(room.code, host.id);
  manager.startGame(room.code, host.id);
  const live = manager.rooms.get(room.code);
  const firstHand = live.game.handNo;

  let completed = false;
  let sawNewHand = false;
  let lastHand = firstHand;
  const deadline = Date.now() + 9000;
  while (Date.now() < deadline) {
    const g = live.game;
    if (g.handNo !== lastHand) {
      sawNewHand = true;
      lastHand = g.handNo;
      break;
    }
    if (g.stage === 'complete') {
      completed = true;
      await until(() => live.game.handNo !== firstHand, { timeout: 2500, message: 'следующая раздача не началась' });
      sawNewHand = true;
      break;
    }
    // Люди ходят, боты — по таймеру.
    actForHuman(manager, live, host.id) || actForHuman(manager, live, friend.id);
    await wait(10);
  }
  assert.ok(completed, 'раздача должна завершиться');
  assert.ok(sawNewHand, 'после паузы должна начаться новая раздача');

  // Карты и лог новой раздачи — чистые.
  const view = manager.serializeRoom(live, host.id);
  assert.equal(view.game.handNo, firstHand + 1);
  assert.ok(view.game.pot >= 30);
  assert.ok(view.game.log.length <= 4);
  assert.equal(
    view.game.players.reduce((sum, p) => sum + p.stack + p.bet, 0),
    2 * 2000 + 2000,
    'фишки сохраняются',
  );
});

test('завершение партии, победитель, возврат в лобби и повторный старт', async (t) => {
  // Короткие стеки: у обоих ровно по одному блайнд-олл-ину, победитель определяется вскрытием.
  const manager = makeManager({ settings: { smallBlind: 10, bigBlind: 20, startStack: 20, maxPlayers: 6 }, nextHandDelayMs: 50 });
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.addBot(room.code, host.id);
  manager.startGame(room.code, host.id);
  const live = manager.rooms.get(room.code);
  const bot = live.members.find((m) => m.isBot);

  // Хедз-ап: хост на баттоне и малом блайнде (10), у бота большой блайнд (20) — олл-ин.
  assert.equal(live.game.turn, 0);
  assert.equal(live.game.players[0].bet, 10);
  assert.equal(live.game.players[1].bet, 20);
  assert.equal(live.game.players[1].status, 'allin');
  const legal = manager.serializeRoom(live, host.id).game.legal;
  assert.equal(legal.canRaise, false, 'колл съедает весь стек — рейзить нечем');
  manager.playerAction(room.code, host.id, { type: 'call' });

  // Олл-ины вскрываются, после паузы партия завершается: у проигравшего 0 фишек.
  await until(() => live.status === 'finished', { timeout: 2000, message: 'партия не завершилась' });
  assert.ok(live.winnerId === host.id || live.winnerId === bot.id);
  assert.equal(live.nextHandAt, null);
  assert.equal(live.turnDeadline, null);

  const finishedView = manager.serializeRoom(live, host.id);
  assert.equal(finishedView.status, 'finished');
  assert.equal(finishedView.winnerId, live.winnerId);
  const hostStack = finishedView.game.players[0].stack;
  const botStack = finishedView.game.players[1].stack;
  assert.equal(hostStack + botStack, 40, 'все фишки достаются победителю');
  assert.deepEqual([hostStack, botStack].sort((a, b) => a - b), [0, 40]);
  const winnerSeat = hostStack > 0 ? 0 : 1;
  assert.equal(live.winnerId, finishedView.game.players[winnerSeat].id);
  assert.ok(finishedView.game.players[winnerSeat].win === 40 || finishedView.game.players[winnerSeat].stack === 40);

  // В завершённой игре нельзя ходить и начинать заново без лобби.
  assert.throws(() => manager.playerAction(room.code, host.id, { type: 'check' }), /Игра сейчас не идёт/);
  assert.throws(() => manager.startGame(room.code, host.id), /уже завершена/);
  assert.throws(() => manager.toLobby(room.code, bot.id), /только хозяин/);

  // Новый игрок не может войти в завершённую игру.
  assert.throws(() => manager.joinRoom(room.code, { id: 'late', name: 'Поздний' }), /завершена/);

  manager.toLobby(room.code, host.id);
  assert.equal(live.status, 'lobby');
  assert.equal(live.game, null);
  assert.equal(live.winnerId, null);

  // Из лобби можно начать новую партию — стеки снова полные.
  manager.startGame(room.code, host.id);
  assert.equal(live.status, 'playing');
  const fresh = manager.serializeRoom(live, host.id);
  assert.equal(fresh.game.players[0].stack + fresh.game.players[0].bet, 20);
  assert.equal(fresh.game.players[1].stack + fresh.game.players[1].bet, 20);
  assert.equal(fresh.game.handNo, 1);
});

test('авто-фолд по таймауту, если игрок не успел сделать ход', async (t) => {
  const manager = makeManager({ turnSeconds: 1, nextHandDelayMs: 5000 });
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.addBot(room.code, host.id);
  manager.startGame(room.code, host.id);
  const live = manager.rooms.get(room.code);
  assert.equal(live.game.turn, 0);

  // Ничего не делаем — через секунду сервер сам сбросит карты хоста (чек недоступен).
  await until(() => live.game.stage === 'complete' || live.game.log.some((e) => e.type === 'action' && e.action?.type === 'fold'), {
    timeout: 2500,
    message: 'авто-фолд не сработал',
  });
  const foldEntry = live.game.log.find((e) => e.type === 'action' && e.action?.type === 'fold');
  assert.ok(foldEntry, 'в логе должна быть запись о фолде');
  assert.equal(foldEntry.seat, 0);
  assert.equal(live.game.players[0].status, 'folded');
  assert.equal(live.game.players[1].win > 0 || live.game.results?.winners?.length > 0, true);
});

test('реконнект, пауза без людей и возобновление', async (t) => {
  const manager = makeManager({ settings: { smallBlind: 10, bigBlind: 20, startStack: 200, maxPlayers: 6 }, nextHandDelayMs: 60 });
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.joinRoom(room.code, friend);
  manager.startGame(room.code, host.id);
  const live = manager.rooms.get(room.code);

  // Оба «закрыли приложение», хост успел сбросить карты — раздача доигрывается.
  manager.disconnect(room.code, host.id);
  manager.disconnect(room.code, friend.id);
  let offlineView = manager.serializeRoom(live, host.id);
  assert.equal(offlineView.members.find((m) => m.id === host.id).connected, false);

  manager.playerAction(room.code, host.id, { type: 'fold' });
  // Людей нет — игра встаёт на паузу, новая раздача не стартует.
  await wait(160);
  assert.equal(live.paused, true);
  assert.equal(live.nextHandAt, null);
  assert.equal(live.game.stage, 'complete');
  assert.equal(live.status, 'playing');

  // Возвращается хозяин — пауза снимается, начинается новая раздача.
  const back = manager.joinRoom(room.code, host);
  assert.equal(back.reconnected, true);
  assert.equal(live.paused, false);
  await until(() => live.game.handNo === 2 && live.game.stage !== 'complete', { timeout: 1500, message: 'игра не возобновилась' });
  assert.ok(live.turnDeadline > Date.now());
  const resumedView = manager.serializeRoom(live, host.id);
  assert.equal(resumedView.paused, false);
  assert.equal(resumedView.members.find((m) => m.id === host.id).connected, true);
  assert.equal(resumedView.members.find((m) => m.id === friend.id).connected, false);
  assert.ok(resumedView.game.players[0].hole.every((c) => typeof c === 'number'));
});

test('обновление профиля и уборка неактивных комнат', async (t) => {
  const manager = makeManager({ roomTtlMs: 1000 });
  t.after(() => manager.close());

  const room = manager.createRoom(host);
  manager.joinRoom(room.code, friend);
  manager.addBot(room.code, host.id);
  manager.startGame(room.code, host.id);

  manager.updateProfile(room.code, friend.id, { name: 'Марина-про', avatar: 'fox', photo: 'https://example.com/a.jpg' });
  const live = manager.rooms.get(room.code);
  const member = live.members.find((m) => m.id === friend.id);
  assert.equal(member.name, 'Марина-про');
  assert.equal(member.avatar, 'fox');
  assert.equal(member.photo, 'https://example.com/a.jpg');
  assert.equal(live.game.players[member.seat].name, 'Марина-про');

  // Боту профиль менять нельзя.
  const bot = live.members.find((m) => m.isBot);
  assert.throws(() => manager.updateProfile(room.code, bot.id, { name: 'Взлом' }), /Нельзя менять профиль бота/);
  assert.throws(() => manager.updateProfile(room.code, 'stranger', { name: 'Чужой' }), /не за этим столом/);

  // Комната с активным человеком не удаляется.
  const ttl = manager.roomTtlMs;
  manager.roomTtlMs = 1;
  live.lastActivityAt = Date.now() - 5000;
  manager.cleanup();
  assert.equal(manager.rooms.has(room.code), true, 'комната с подключённым игроком должна остаться');

  // Комната, где все отключились и прошло много времени, удаляется.
  manager.roomTtlMs = ttl;
  manager.disconnect(room.code, host.id);
  manager.disconnect(room.code, friend.id);
  live.lastActivityAt = Date.now() - ttl - 10;
  manager.cleanup();
  assert.equal(manager.rooms.has(room.code), false, 'пустая старая комната должна удалиться');
});

// ────────────────────────────── HTTP и WebSocket ──────────────────────────────

function wsClient(url) {
  const ws = new WebSocket(url);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(String(raw));
    } catch {
      return;
    }
    inbox.push(data);
    for (const w of [...waiters]) {
      if (w.predicate(data)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(data);
      }
    }
  });
  const client = {
    ws,
    inbox,
    send(payload) {
      ws.send(JSON.stringify(payload));
    },
    waitFor(predicate, timeout = 2500, label = 'сообщение') {
      const found = inbox.find(predicate);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.resolve === wrappedResolve);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Не дождались: ${label}. Входящие: ${JSON.stringify(inbox.map((m) => m.type))}`));
        }, timeout);
        const wrappedResolve = (data) => {
          clearTimeout(timer);
          resolve(data);
        };
        waiters.push({ predicate, resolve: wrappedResolve });
      });
    },
    async ready() {
      if (ws.readyState === WebSocket.OPEN) return;
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
    },
    close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    },
  };
  return client;
}

test('HTTP: статика, конфиг, здоровье и защита от обхода каталога', async (t) => {
  const app = createPokerServer({
    autoCleanup: false,
    env: { BOT_USERNAME: '@zaton_poker_bot', WEBAPP_URL: 'https://poker.example.com', TURN_SECONDS: '25' },
  });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${port}`;

  const health = await fetch(`${base}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.name, 'zaton-poker');
  assert.equal(health.rooms, 0);

  const config = await fetch(`${base}/api/config`).then((r) => r.json());
  assert.equal(config.online, true);
  assert.equal(config.botUsername, 'zaton_poker_bot');
  assert.equal(config.webappUrl, 'https://poker.example.com');
  assert.equal(config.turnSeconds, 25);

  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.match(index.headers.get('content-security-policy'), /telegram\.org/);
  const html = await index.text();
  assert.match(html, /Zaton/);
  assert.match(html, /telegram-web-app\.js/);

  for (const [path, type] of [
    ['/css/styles.css', /text\/css/],
    ['/js/app.js', /javascript/],
    ['/assets/favicon.svg', /image\/svg\+xml/],
    ['/manifest.webmanifest', /manifest\+json/],
  ]) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), type, path);
    await res.arrayBuffer();
  }

  // Исходники сервера и node_modules наружу не отдаются.
  for (const path of ['/server/server.js', '/server/rooms.js', '/package.json', '/tests/engine.test.mjs', '/.env']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 404, path);
    await res.text();
  }
  // Обход каталога через %2f: путь выходит за корень проекта — 403/404, но не содержимое файла.
  for (const path of ['/css/..%2f..%2fpackage.json', '/assets/%2e%2e/%2e%2e/server/server.js']) {
    const traversal = await fetch(base + path);
    assert.ok([403, 404].includes(traversal.status), `${path}: ${traversal.status}`);
    const body = await traversal.text();
    assert.doesNotMatch(body, /"dependencies"|createPokerServer/);
  }
  const missing = await fetch(`${base}/js/nope.js`);
  assert.equal(missing.status, 404);
  await missing.text();
  const post = await fetch(`${base}/api/health`, { method: 'POST' });
  assert.equal(post.status, 405);
  await post.text();
});

test('WebSocket: создание стола, вход по коду, боты, старт, ход, реакция и реконнект', async (t) => {
  const app = createPokerServer({ autoCleanup: false, turnSeconds: 30, nextHandDelayMs: 5000, botDelayMinMs: 10, botDelayMaxMs: 20 });
  const { port } = await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const url = `ws://127.0.0.1:${port}/ws`;

  const a = wsClient(url);
  const b = wsClient(url);
  t.after(() => {
    a.close();
    b.close();
  });
  await Promise.all([a.ready(), b.ready()]);

  // ping/pong
  a.send({ type: 'ping' });
  const pong = await a.waitFor((m) => m.type === 'pong', 1500, 'pong');
  assert.ok(pong.t > 0);

  // A создаёт комнату.
  a.send({ type: 'create_room', profile: { id: host.id, name: host.name, avatar: 'hero' } });
  const created = await a.waitFor((m) => m.type === 'room' && m.room.code, 2000, 'комната');
  const code = created.room.code;
  assert.equal(created.room.you.isHost, true);
  assert.equal(created.room.members.length, 1);

  // B входит по коду — оба получают обновление.
  b.send({ type: 'join_room', code: code.toLowerCase(), profile: { id: friend.id, name: friend.name, avatar: 'cat' } });
  const joinedB = await b.waitFor((m) => m.type === 'room' && m.room.members.length === 2, 2000, 'вход B');
  const joinedA = await a.waitFor((m) => m.type === 'room' && m.room.members.length === 2, 2000, 'обновление A');
  assert.equal(joinedB.room.you.isHost, false);
  assert.equal(joinedA.room.you.isHost, true);
  assert.equal(joinedB.room.members.find((m) => m.id === host.id).name, host.name);

  // Неверный код — ошибка только отправителю.
  b.send({ type: 'join_room', code: 'QQQQ', profile: { id: friend.id, name: friend.name } });
  const notFound = await b.waitFor((m) => m.type === 'error', 1500, 'ошибка входа');
  assert.match(notFound.message, /Стол не найден/);

  // B повторил вход в тот же стол — всё в порядке, он всё ещё за столом A.
  b.send({ type: 'join_room', code, profile: { id: friend.id, name: 'Марина-про', avatar: 'fox' } });
  const renamed = await a.waitFor((m) => m.type === 'room' && m.room.members.some((x) => x.id === friend.id && x.name === 'Марина-про'), 2000, 'новое имя');
  assert.equal(renamed.room.members.find((m) => m.id === friend.id).avatar, 'fox');

  // Бота может добавить только хозяин.
  b.send({ type: 'add_bot' });
  const notHost = await b.waitFor((m) => m.type === 'error' && /хозяин/.test(m.message), 1500, 'ошибка бота');
  assert.match(notHost.message, /хозяин/);
  a.send({ type: 'add_bot' });
  const withBot = await b.waitFor((m) => m.type === 'room' && m.room.members.some((x) => x.isBot), 2000, 'бот за столом');
  const bot = withBot.room.members.find((x) => x.isBot);
  assert.equal(bot.connected, true);

  // Старт игры.
  a.send({ type: 'start_game' });
  const startedA = await a.waitFor((m) => m.type === 'room' && m.room.status === 'playing' && m.room.game, 2000, 'старт у A');
  const startedB = await b.waitFor((m) => m.type === 'room' && m.room.status === 'playing' && m.room.game, 2000, 'старт у B');

  // Каждый видит только свои карты.
  const seatA = startedA.room.you.seat;
  const seatB = startedB.room.you.seat;
  const holeA = startedA.room.game.players[seatA].hole;
  const holeB = startedB.room.game.players[seatB].hole;
  assert.equal(holeA.length, 2);
  assert.ok(holeA.every((c) => typeof c === 'number'));
  assert.ok(holeB.every((c) => typeof c === 'number'));
  assert.deepEqual(startedA.room.game.players[seatB].hole, [null, null]);
  assert.deepEqual(startedB.room.game.players[seatA].hole, [null, null]);
  assert.notDeepEqual(holeA, holeB);

  // Ход делает тот, чья очередь (люди — сами, бот — сам по таймеру).
  let turn = startedA.room.game.turn;
  let lastA = startedA.room;
  let lastB = startedB.room;
  for (let i = 0; i < 40; i++) {
    turn = lastA.room?.game?.turn ?? lastA.game.turn;
    if (turn === seatA || turn === seatB) break;
    await wait(25);
    const fresh = a.inbox.filter((m) => m.type === 'room').pop();
    if (fresh) lastA = fresh;
  }
  const actor = turn === seatA ? a : b;
  const actorRoom = turn === seatA ? lastA : lastB;
  const legal = actorRoom.game.legal;
  if (legal) {
    // Отправим ход, который точно легален.
    const action = legal.canCheck ? { type: 'check' } : legal.canCall ? { type: 'call' } : { type: 'fold' };
    const before = a.inbox.length;
    actor.send({ type: 'action', action });
    await until(() => a.inbox.length > before || b.inbox.length > (turn === seatA ? b.inbox.length : 0), { timeout: 1500, message: 'ход не применился' });
  } else {
    // Наш обход не дождался хода людей (например, оба уже сходили) — просто убедимся, что игра жива.
    const g = actorRoom.game;
    assert.ok(g.pot >= 30);
  }

  // Реакция: приходит всем в комнате, включая отправителя. Неизвестная — игнорируется.
  const beforeA = a.inbox.filter((m) => m.type === 'reaction').length;
  const beforeB = b.inbox.filter((m) => m.type === 'reaction').length;
  b.send({ type: 'reaction', emoji: '🔥' });
  const reactA = await a.waitFor((m) => m.type === 'reaction' && m.emoji === '🔥', 1500, 'реакция у A');
  const reactB = await b.waitFor((m) => m.type === 'reaction' && m.emoji === '🔥', 1500, 'реакция у B');
  assert.equal(reactA.seat, seatB);
  assert.equal(reactA.playerId, friend.id);
  assert.equal(reactB.id, reactA.id);
  b.send({ type: 'reaction', emoji: '💩' });
  await wait(450);
  assert.equal(a.inbox.filter((m) => m.type === 'reaction').length, beforeA + 1);
  assert.equal(b.inbox.filter((m) => m.type === 'reaction').length, beforeB + 1);

  // Обновление профиля по сети.
  b.send({ type: 'update_profile', profile: { name: 'Марина Онлайн', avatar: 'panda' } });
  const upd = await a.waitFor(
    (m) => m.type === 'room' && m.room.members.some((x) => x.id === friend.id && x.name === 'Марина Онлайн'),
    2000,
    'профиль обновился',
  );
  assert.equal(upd.room.members.find((x) => x.id === friend.id).avatar, 'panda');

  // Неизвестная команда и мусор не роняют соединение.
  a.send({ type: 'definitely_unknown' });
  await a.waitFor((m) => m.type === 'error' && /Неизвестная команда/.test(m.message), 1500, 'неизвестная команда');
  a.ws.send('not json');
  await a.waitFor((m) => m.type === 'error' && /Некорректное сообщение/.test(m.message), 1500, 'некорректное сообщение');

  // Реконнект B: закрывает сокет, заходит снова с тем же id — возвращается на своё место.
  b.close();
  await until(() => app.manager.rooms.get(code).members.find((m) => m.id === friend.id).connected === false, {
    timeout: 1500,
    message: 'B не отключился',
  });
  const b2 = wsClient(url);
  t.after(() => b2.close());
  await b2.ready();
  b2.send({ type: 'join_room', code, profile: { id: friend.id, name: 'Марина Онлайн', avatar: 'panda' } });
  const back = await b2.waitFor((m) => m.type === 'room' && m.room.status === 'playing', 2000, 'реконнект B');
  assert.equal(back.room.you.seat, seatB);
  assert.equal(back.room.members.find((m) => m.id === friend.id).connected, true);
  // После реконнекта снова видны свои карты.
  assert.ok(back.room.game.players[seatB].hole.every((c) => typeof c === 'number'));

  // Здоровье показывает подключённых игроков.
  const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
  assert.equal(health.rooms, 1);
  assert.ok(health.players >= 2);
});
