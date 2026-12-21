/*
 * Zaton Poker — онлайн-комнаты поверх HoldemGame.
 * RoomManager не знает о WebSocket: он меняет состояние и вызывает onChange(room),
 * а транспорт (server.js) рассылает персонализированные снимки комнаты игрокам.
 */
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { HoldemGame } from '../js/engine.js';
import { BOT_PRESETS, chooseBotAction } from '../js/bots.js';

export const MAX_SEATS = 6;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AVATARS = ['fox', 'panda', 'owl', 'cat', 'bear', 'wolf', 'hero'];

export const DEFAULT_SETTINGS = {
  smallBlind: 10,
  bigBlind: 20,
  startStack: 2000,
  maxPlayers: MAX_SEATS,
};

function cleanCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function cleanName(name) {
  const s = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return s || 'Игрок';
}

function cleanProfile(profile) {
  const id = String(profile?.id ?? '').trim().slice(0, 64);
  if (!id) throw new Error('Не удалось определить игрока');
  const photoRaw = String(profile?.photo ?? '');
  const photo = /^https?:\/\//i.test(photoRaw) ? photoRaw.slice(0, 500) : null;
  const avatar = AVATARS.includes(profile?.avatar) ? profile.avatar : null;
  return { id, name: cleanName(profile?.name), photo, avatar };
}

function cloneJson(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

export class RoomManager {
  constructor(options = {}) {
    this.rooms = new Map();
    this.settings = { ...DEFAULT_SETTINGS, ...(options.settings || {}) };
    this.turnSeconds = options.turnSeconds ?? 30;
    this.nextHandDelayMs = options.nextHandDelayMs ?? 6000;
    this.botDelayMinMs = options.botDelayMinMs ?? 850;
    this.botDelayMaxMs = options.botDelayMaxMs ?? 1700;
    this.roomTtlMs = options.roomTtlMs ?? 30 * 60 * 1000;
    this.onChange = options.onChange || (() => {});
    this._cleanupTimer = null;
    if (options.autoCleanup !== false) {
      this._cleanupTimer = setInterval(() => this.cleanup(), 60_000);
      if (typeof this._cleanupTimer.unref === 'function') this._cleanupTimer.unref();
    }
  }

  _now() {
    return Date.now();
  }

  _changed(room) {
    room.lastActivityAt = this._now();
    try {
      this.onChange(room);
    } catch (err) {
      console.error('[RoomManager] onChange error:', err);
    }
  }

  _newCode() {
    for (let attempt = 0; attempt < 500; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    return randomBytes(4).toString('hex').toUpperCase();
  }

  _getRoom(code) {
    const room = this.rooms.get(cleanCode(code));
    if (!room) throw new Error('Стол не найден. Проверьте код.');
    return room;
  }

  _getMember(room, playerId) {
    const member = room.members.find((m) => m.id === playerId);
    if (!member) throw new Error('Вы не за этим столом');
    return member;
  }

  _requireHost(room, playerId) {
    if (room.hostId !== playerId) throw new Error('Это может сделать только хозяин стола');
  }

  memberAtSeat(room, seat) {
    return room.members.find((m) => m.seat === seat) || null;
  }

  _freeSeat(room) {
    for (let s = 0; s < room.settings.maxPlayers; s++) {
      if (!room.members.some((m) => m.seat === s)) return s;
    }
    return null;
  }

  _clearTimers(room) {
    for (const key of ['turnTimer', 'botTimer', 'nextHandTimer']) {
      if (room[key]) {
        clearTimeout(room[key]);
        room[key] = null;
      }
    }
  }

  _destroyRoom(room) {
    this._clearTimers(room);
    this.rooms.delete(room.code);
  }

  // ─────────────────────────── Комнаты и участники ───────────────────────────

  createRoom(profile) {
    const p = cleanProfile(profile);
    const code = this._newCode();
    const room = {
      code,
      createdAt: this._now(),
      lastActivityAt: this._now(),
      hostId: p.id,
      status: 'lobby', // lobby | playing | finished
      settings: { ...this.settings, maxPlayers: Math.min(this.settings.maxPlayers, MAX_SEATS) },
      members: [],
      game: null,
      turnDeadline: null,
      nextHandAt: null,
      winnerId: null,
      paused: false,
      handInProgress: false,
      timers: null,
      turnTimer: null,
      botTimer: null,
      nextHandTimer: null,
    };
    room.members.push({
      ...p,
      seat: 0,
      isBot: false,
      connected: true,
      joinedAt: this._now(),
    });
    this.rooms.set(code, room);
    this._changed(room);
    return room;
  }

  joinRoom(code, profile) {
    const room = this._getRoom(code);
    const p = cleanProfile(profile);
    const existing = room.members.find((m) => m.id === p.id);
    if (existing) {
      if (existing.isBot) throw new Error('Этот профиль занят ботом');
      existing.connected = true;
      existing.name = p.name;
      existing.photo = p.photo;
      existing.avatar = p.avatar;
      // Если игра стояла на паузе без людей — возобновляем.
      if (room.status === 'playing' && room.paused) this._resumeIfPossible(room);
      this._changed(room);
      return { room, reconnected: true };
    }

    if (room.status === 'playing') throw new Error('За этим столом уже идёт игра. Попросите новую ссылку после раздачи.');
    if (room.status === 'finished') throw new Error('Игра за этим столом завершена. Хозяин должен открыть лобби для новых игроков.');
    if (room.members.length >= room.settings.maxPlayers) throw new Error('За столом уже нет свободных мест');

    const seat = this._freeSeat(room);
    if (seat === null) throw new Error('За столом уже нет свободных мест');
    room.members.push({
      ...p,
      seat,
      isBot: false,
      connected: true,
      joinedAt: this._now(),
    });
    this._changed(room);
    return { room, reconnected: false };
  }

  /** Обновить имя/аватар/фото игрока (в лобби или по ходу игры). */
  updateProfile(code, playerId, patch = {}) {
    const room = this._getRoom(code);
    const member = this._getMember(room, playerId);
    if (member.isBot) throw new Error('Нельзя менять профиль бота');
    if (patch.name !== undefined) member.name = cleanName(patch.name);
    if (patch.avatar !== undefined) member.avatar = AVATARS.includes(patch.avatar) ? patch.avatar : null;
    if (patch.photo !== undefined) {
      const raw = String(patch.photo || '');
      member.photo = /^https?:\/\//i.test(raw) ? raw.slice(0, 500) : null;
    }
    if (room.game) {
      const gp = room.game.players[member.seat];
      if (gp && gp.id === member.id) gp.name = member.name;
    }
    this._changed(room);
    return room;
  }

  /**
   * Отключение сокета. Если у игрока остался другой активный сокет — ничего не меняем.
   */
  disconnect(code, playerId) {
    const room = this.rooms.get(cleanCode(code));
    if (!room) return;
    const member = room.members.find((m) => m.id === playerId);
    if (!member || member.isBot) return;
    member.connected = false;
    if (room.status === 'lobby') {
      // В лобби ушедший игрок освобождает место, хозяин передаётся следующему.
      this.removeFromLobby(room, playerId);
      return;
    }
    this._changed(room);
  }

  leaveRoom(code, playerId) {
    const room = this.rooms.get(cleanCode(code));
    if (!room) return;
    if (room.status !== 'lobby') throw new Error('Во время игры выйти из лобби нельзя — просто закройте мини-приложение');
    this.removeFromLobby(room, playerId);
  }

  removeFromLobby(room, playerId) {
    const idx = room.members.findIndex((m) => m.id === playerId);
    if (idx < 0) return;
    const [removed] = room.members.splice(idx, 1);
    if (room.hostId === removed.id) {
      const nextHost = room.members.find((m) => !m.isBot && m.connected) || room.members.find((m) => !m.isBot);
      if (!nextHost) {
        this._destroyRoom(room);
        return;
      }
      room.hostId = nextHost.id;
    }
    if (!room.members.some((m) => !m.isBot)) {
      this._destroyRoom(room);
      return;
    }
    this._changed(room);
  }

  addBot(code, playerId) {
    const room = this._getRoom(code);
    this._requireHost(room, playerId);
    if (room.status !== 'lobby') throw new Error('Ботов можно добавлять только в лобби');
    if (room.members.length >= room.settings.maxPlayers) throw new Error('Свободных мест нет');
    const usedAvatars = new Set(room.members.filter((m) => m.isBot).map((m) => m.avatar));
    const preset = BOT_PRESETS.find((b) => !usedAvatars.has(b.avatar)) || BOT_PRESETS[room.members.length % BOT_PRESETS.length];
    const seat = this._freeSeat(room);
    room.members.push({
      id: `bot_${randomUUID()}`,
      name: preset.name,
      photo: null,
      avatar: preset.avatar,
      seat,
      isBot: true,
      connected: true,
      joinedAt: this._now(),
      role: preset.role,
      aggression: preset.aggression,
      bluff: preset.bluff,
      tight: preset.tight,
      sims: preset.sims,
    });
    this._changed(room);
    return room;
  }

  removeBot(code, playerId, botId) {
    const room = this._getRoom(code);
    this._requireHost(room, playerId);
    if (room.status !== 'lobby') throw new Error('Убирать ботов можно только в лобби');
    const member = room.members.find((m) => m.id === botId);
    if (!member || !member.isBot) throw new Error('Бот не найден');
    room.members = room.members.filter((m) => m.id !== botId);
    this._changed(room);
    return room;
  }

  // ─────────────────────────────── Игровой цикл ──────────────────────────────

  startGame(code, playerId) {
    const room = this._getRoom(code);
    this._requireHost(room, playerId);
    if (room.status === 'playing') throw new Error('Игра уже началась');
    if (room.status === 'finished') throw new Error('Игра уже завершена. Вернитесь в лобби.');
    if (room.members.length < 2) throw new Error('Нужно хотя бы два игрока — позовите друга или добавьте бота');
    this._beginMatch(room);
    return room;
  }

  _beginMatch(room) {
    this._clearTimers(room);
    room.status = 'playing';
    room.winnerId = null;
    room.nextHandAt = null;
    room.turnDeadline = null;
    room.paused = false;

    const seats = Array.from({ length: room.settings.maxPlayers }, (_, seat) => {
      const member = this.memberAtSeat(room, seat);
      return member
        ? { id: member.id, name: member.name, stack: room.settings.startStack }
        : { id: `empty-${seat}`, name: '', stack: 0 };
    });
    const firstSeat = room.members.reduce((min, m) => Math.min(min, m.seat), room.settings.maxPlayers);
    room.game = new HoldemGame({
      players: seats,
      smallBlind: room.settings.smallBlind,
      bigBlind: room.settings.bigBlind,
      button: firstSeat,
    });
    this._startHand(room);
  }

  _playersWithChips(room) {
    if (!room.game) return [];
    return room.game.players.filter((p) => p.stack > 0 && room.members.some((m) => m.id === p.id));
  }

  _hasConnectedHumans(room) {
    return room.members.some((m) => !m.isBot && m.connected);
  }

  _startHand(room) {
    if (room.status !== 'playing' || !room.game) return;
    this._clearTimers(room);
    if (!this._hasConnectedHumans(room)) {
      room.paused = true;
      room.nextHandAt = null;
      return;
    }
    const withChips = this._playersWithChips(room);
    if (withChips.length < 2) {
      this._finishMatch(room);
      return;
    }
    room.paused = false;
    room.nextHandAt = null;
    const started = room.game.startHand();
    if (!started) {
      this._finishMatch(room);
      return;
    }
    this._afterActionState(room);
  }

  /** Вызывается после startHand или любого действия: настраивает таймеры и рассылку. */
  _afterActionState(room) {
    const game = room.game;
    if (!game) return;
    if (game.stage === 'complete') {
      this._onHandComplete(room);
      this._changed(room);
      return;
    }
    this._armTurn(room);
    this._changed(room);
  }

  _armTurn(room) {
    const game = room.game;
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (!game || !game.isHandInProgress() || game.turn === null) {
      room.turnDeadline = null;
      return;
    }
    const seat = game.turn;
    const member = this.memberAtSeat(room, seat);
    const turnMs = Math.max(1000, Math.floor(this.turnSeconds * 1000));
    room.turnDeadline = this._now() + turnMs;

    if (member?.isBot) {
      const span = Math.max(0, this.botDelayMaxMs - this.botDelayMinMs);
      const delay = Math.min(turnMs - 400, this.botDelayMinMs + Math.floor(Math.random() * (span + 1)));
      room.botTimer = setTimeout(() => this._runBotTurn(room, seat, game.handNo), Math.max(10, delay));
    }

    // Страховочный таймер: если игрок (или бот) не успел — авто-чек/фолд.
    room.turnTimer = setTimeout(() => {
      const g = room.game;
      if (!g || room.status !== 'playing' || g.turn !== seat || g.handNo !== game.handNo || !g.isHandInProgress()) return;
      const legal = g.legalActions(seat);
      if (!legal) return;
      const action = legal.canCheck ? { type: 'check' } : { type: 'fold' };
      try {
        this._applyAction(room, seat, action);
      } catch (err) {
        console.error('[RoomManager] timeout action error:', err);
      }
    }, turnMs + 250);
  }

  _runBotTurn(room, seat, handNo) {
    room.botTimer = null;
    const game = room.game;
    if (!game || room.status !== 'playing' || game.turn !== seat || game.handNo !== handNo || !game.isHandInProgress()) return;
    const member = this.memberAtSeat(room, seat);
    if (!member?.isBot) return;
    let action = null;
    try {
      action = chooseBotAction(game, seat, member);
    } catch (err) {
      console.error('[RoomManager] bot decision error:', err);
    }
    if (!action) {
      const legal = game.legalActions(seat);
      action = legal?.canCheck ? { type: 'check' } : { type: 'fold' };
    }
    try {
      this._applyAction(room, seat, action);
    } catch (err) {
      console.error('[RoomManager] bot action error:', err, action);
      const legal = room.game?.legalActions(seat);
      if (legal) {
        try {
          this._applyAction(room, seat, legal.canCheck ? { type: 'check' } : { type: 'fold' });
        } catch (err2) {
          console.error('[RoomManager] bot fallback error:', err2);
        }
      }
    }
  }

  /** Действие игрока (из сети). Бросает Error с понятным текстом при нелегальном ходе. */
  playerAction(code, playerId, action) {
    const room = this._getRoom(code);
    const member = this._getMember(room, playerId);
    if (room.status !== 'playing' || !room.game) throw new Error('Игра сейчас не идёт');
    const game = room.game;
    if (game.turn === null || !game.isHandInProgress()) throw new Error('Сейчас нельзя сделать ход');
    if (game.turn !== member.seat) throw new Error('Сейчас не ваш ход');
    if (!action || typeof action !== 'object') throw new Error('Некорректное действие');
    this._applyAction(room, member.seat, { type: action.type, amount: action.amount });
    return room;
  }

  _applyAction(room, seat, action) {
    const game = room.game;
    if (!game) throw new Error('Игра не идёт');
    // Проверяем и нормализуем действие до применения.
    const legal = game.legalActions(seat);
    if (!legal) throw new Error('Ход недоступен');
    const type = String(action?.type || '').toLowerCase();
    const cleanAction = { type };
    if (type === 'raise' || type === 'bet') {
      cleanAction.type = 'raise';
      cleanAction.amount = Number(action.amount);
    }
    game.act(seat, cleanAction);

    if (game.stage === 'complete') {
      this._onHandComplete(room);
      this._changed(room);
    } else {
      this._armTurn(room);
      this._changed(room);
    }
  }

  _onHandComplete(room) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    room.turnDeadline = null;
    if (room.nextHandTimer) {
      clearTimeout(room.nextHandTimer);
      room.nextHandTimer = null;
    }

    const withChips = this._playersWithChips(room);
    if (withChips.length < 2) {
      room.winnerId = withChips[0]?.id || null;
    } else {
      room.winnerId = null;
    }

    if (!this._hasConnectedHumans(room)) {
      if (withChips.length < 2) {
        this._finishMatch(room);
      } else {
        room.paused = true;
        room.nextHandAt = null;
      }
      return;
    }

    const delay = Math.max(50, this.nextHandDelayMs);
    room.nextHandAt = this._now() + delay;
    room.nextHandTimer = setTimeout(() => {
      room.nextHandTimer = null;
      if (room.status !== 'playing' || !room.game) return;
      room.nextHandAt = null;
      if (room.winnerId !== null || this._playersWithChips(room).length < 2) {
        this._finishMatch(room);
      } else {
        this._startHand(room);
        this._changed(room);
      }
    }, delay);
  }

  _finishMatch(room) {
    this._clearTimers(room);
    const withChips = this._playersWithChips(room);
    room.winnerId = withChips.length === 1 ? withChips[0].id : room.winnerId ?? (withChips.sort((a, b) => b.stack - a.stack)[0]?.id || null);
    room.status = 'finished';
    room.nextHandAt = null;
    room.turnDeadline = null;
    room.paused = false;
    this._changed(room);
  }

  _resumeIfPossible(room) {
    if (room.status !== 'playing' || !room.paused) return;
    if (!this._hasConnectedHumans(room)) return;
    if (room.game && room.game.isHandInProgress()) {
      room.paused = false;
      this._armTurn(room);
      return;
    }
    this._startHand(room);
  }

  /** Хозяин возвращает стол в лобби после завершённой игры. */
  toLobby(code, playerId) {
    const room = this._getRoom(code);
    this._requireHost(room, playerId);
    if (room.status !== 'finished') throw new Error('Игра ещё не завершена');
    this._clearTimers(room);
    room.status = 'lobby';
    room.game = null;
    room.winnerId = null;
    room.nextHandAt = null;
    room.turnDeadline = null;
    room.paused = false;
    // Отключившихся людей из лобби убираем, чтобы освободить места.
    room.members = room.members.filter((m) => m.isBot || m.connected);
    if (!room.members.some((m) => m.id === room.hostId)) {
      const nextHost = room.members.find((m) => !m.isBot) || room.members[0];
      room.hostId = nextHost.id;
    }
    this._changed(room);
    return room;
  }

  // ─────────────────────────────── Сериализация ──────────────────────────────

  serializeRoom(room, viewerId) {
    room = this.rooms.get(room.code) || room;
    const game = room.game;
    const viewer = room.members.find((m) => m.id === viewerId) || null;

    const members = room.members
      .map((m) => {
        const gp = game ? game.players[m.seat] : null;
        return {
          id: m.id,
          name: m.name,
          seat: m.seat,
          avatar: m.avatar || null,
          photo: m.photo || null,
          isBot: !!m.isBot,
          connected: m.isBot ? true : !!m.connected,
          isHost: m.id === room.hostId,
          role: m.role || null,
          stack: gp ? gp.stack : room.settings.startStack,
        };
      })
      .sort((a, b) => a.seat - b.seat);

    let gameState = null;
    if (game) {
      const players = game.players.map((p) => {
        const member = room.members.find((m) => m.id === p.id) || null;
        const isViewer = p.id === viewerId;
        const show = isViewer || p.revealed;
        return {
          seat: p.seat,
          id: p.id,
          name: member?.name || '',
          stack: p.stack,
          hole: p.hole.length ? (show ? p.hole.slice() : [null, null]) : [],
          status: p.status,
          bet: p.bet,
          totalBet: p.totalBet,
          lastAction: p.lastAction ? { ...p.lastAction } : null,
          win: p.win,
          handTitle: p.revealed ? p.handTitle : null,
          handKey: p.revealed ? p.handKey : null,
          best: p.revealed ? p.best.slice() : [],
          revealed: !!p.revealed,
        };
      });
      const legal = viewer && game.turn === viewer.seat ? game.legalActions(viewer.seat) : null;
      gameState = {
        handNo: game.handNo,
        stage: game.stage,
        button: game.button,
        sbSeat: game.sbSeat,
        bbSeat: game.bbSeat,
        community: game.community.slice(),
        pot: game.totalPot(),
        currentBet: game.currentBet,
        minRaise: game.minRaise,
        turn: game.turn,
        lastAggressor: game.lastAggressor,
        handStartedAt: game.handStartedAt,
        completedAt: game.completedAt,
        smallBlind: game.smallBlind,
        bigBlind: game.bigBlind,
        players,
        results: cloneJson(game.results),
        log: cloneJson(game.log),
        legal: legal ? { ...legal } : null,
        viewerSeat: viewer ? viewer.seat : null,
      };
    }

    return {
      code: room.code,
      status: room.status,
      hostId: room.hostId,
      settings: { ...room.settings },
      maxPlayers: room.settings.maxPlayers,
      members,
      game: gameState,
      turnDeadline: room.turnDeadline,
      nextHandAt: room.nextHandAt,
      winnerId: room.winnerId,
      paused: !!room.paused,
      you: { id: viewerId, isHost: viewerId === room.hostId, seat: viewer ? viewer.seat : null },
    };
  }

  cleanup() {
    const threshold = this._now() - this.roomTtlMs;
    for (const room of [...this.rooms.values()]) {
      const active = room.members.some((m) => !m.isBot && m.connected);
      if (!active && room.lastActivityAt < threshold) {
        this._destroyRoom(room);
      }
    }
  }

  close() {
    if (this._cleanupTimer) clearInterval(this._cleanupTimer);
    this._cleanupTimer = null;
    for (const room of this.rooms.values()) this._clearTimers(room);
    this.rooms.clear();
  }
}
