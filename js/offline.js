/*
 * Zaton Poker — офлайн-тренировка с ботами.
 * LocalGame сам ведёт раздачу, думает за ботов и отдаёт снимок в том же формате,
 * что и серверная комната, поэтому интерфейс ничего не знает о разнице режимов.
 */
import { HoldemGame } from './engine.js';
import { BOT_PRESETS, chooseBotAction } from './bots.js';

const HERO_SEAT = 0;
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

export class LocalGame {
  constructor({ hero, onUpdate, handDelayMs = 6500, turnSeconds = 30, botMinMs = 750, botMaxMs = 1400 } = {}) {
    this.hero = { ...hero };
    this.onUpdate = typeof onUpdate === 'function' ? onUpdate : () => {};
    this.handDelayMs = handDelayMs;
    this.turnSeconds = turnSeconds;
    this.botMinMs = botMinMs;
    this.botMaxMs = botMaxMs;

    const bots = BOT_PRESETS.slice(1, 6); // fox, panda, owl, cat, bear — пять характеров
    this.botProfiles = bots;
    this.playersSeed = [
      { id: this.hero.id || 'hero', name: this.hero.name || 'Вы', stack: 2000 },
      ...bots.map((b) => ({ id: `bot-${b.key}`, name: b.name, stack: 2000 })),
    ];
    this.game = new HoldemGame({
      players: this.playersSeed,
      smallBlind: 10,
      bigBlind: 20,
      button: Math.floor(Math.random() * this.playersSeed.length),
    });
    this.turnDeadline = null;
    this.nextHandAt = null;
    this.awaitingRebuy = false;
    this.destroyed = false;
    this.turnTimer = null;
    this.nextTimer = null;
  }

  start() {
    if (this.destroyed) return;
    this._startHand();
  }

  destroy() {
    this.destroyed = true;
    this._clearTurnTimer();
    this._clearNextTimer();
  }

  _clearTurnTimer() {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
  }

  _clearNextTimer() {
    if (this.nextTimer) {
      clearTimeout(this.nextTimer);
      this.nextTimer = null;
    }
  }

  _notify() {
    if (this.destroyed) return;
    this.onUpdate(this.snapshot());
  }

  _startHand() {
    if (this.destroyed) return;
    this._clearTurnTimer();
    this._clearNextTimer();
    this.nextHandAt = null;

    // Боты докупают фишки сами, а игроку предлагаем реванш.
    for (let s = 1; s < this.game.players.length; s++) {
      if (this.game.players[s].stack <= 0) this.game.players[s].stack = 2000;
    }
    if (this.game.players[HERO_SEAT].stack <= 0) {
      this.awaitingRebuy = true;
      this.turnDeadline = null;
      this._notify();
      return;
    }
    this.awaitingRebuy = false;
    const started = this.game.startHand();
    if (!started) {
      this.awaitingRebuy = true;
      this._notify();
      return;
    }
    this._afterActionState();
  }

  _afterActionState() {
    if (this.destroyed) return;
    this._clearTurnTimer();
    if (this.game.stage === 'complete') {
      this.turnDeadline = null;
      this._afterHandComplete();
      this._notify();
      return;
    }
    this._scheduleTurn();
    this._notify();
  }

  _scheduleTurn() {
    const game = this.game;
    if (game.turn === null || !game.isHandInProgress()) {
      this.turnDeadline = null;
      return;
    }
    const seat = game.turn;
    const handNo = game.handNo;
    this.turnDeadline = Date.now() + this.turnSeconds * 1000;

    if (seat === HERO_SEAT) {
      // Страховка, если игрок задумался дольше таймера.
      this.turnTimer = setTimeout(() => {
        if (this.destroyed || this.game.handNo !== handNo || this.game.turn !== HERO_SEAT || !this.game.isHandInProgress()) return;
        const legal = this.game.legalActions(HERO_SEAT);
        if (!legal) return;
        try {
          this.game.act(HERO_SEAT, legal.canCheck ? { type: 'check' } : { type: 'fold' });
        } catch {
          return;
        }
        this._afterActionState();
      }, this.turnSeconds * 1000 + 120);
      return;
    }

    const span = Math.max(0, this.botMaxMs - this.botMinMs);
    const delay = this.botMinMs + Math.floor(Math.random() * (span + 1));
    this.turnTimer = setTimeout(() => this._botAct(handNo, seat), delay);
  }

  _botAct(handNo, seat) {
    this.turnTimer = null;
    if (this.destroyed) return;
    const game = this.game;
    if (game.handNo !== handNo || game.turn !== seat || !game.isHandInProgress()) return;
    const profile = this.botProfiles[seat - 1] || BOT_PRESETS[0];
    let action = null;
    try {
      action = chooseBotAction(game, seat, profile);
    } catch {
      action = null;
    }
    if (!action) {
      const legal = game.legalActions(seat);
      action = legal?.canCheck ? { type: 'check' } : { type: 'fold' };
    }
    try {
      const normalized = action.type === 'bet' ? { type: 'raise', amount: action.amount } : action;
      game.act(seat, normalized);
    } catch {
      const legal = game.legalActions(seat);
      if (!legal) return;
      try {
        game.act(seat, legal.canCheck ? { type: 'check' } : { type: 'fold' });
      } catch {
        return;
      }
    }
    this._afterActionState();
  }

  _afterHandComplete() {
    this._clearNextTimer();
    this.nextHandAt = Date.now() + this.handDelayMs;
    const handNo = this.game.handNo;
    this.nextTimer = setTimeout(() => {
      this.nextTimer = null;
      if (this.destroyed || this.game.handNo !== handNo || this.game.stage !== 'complete') return;
      this._startHand();
    }, this.handDelayMs);
  }

  /** Действие игрока. Бросает Error, если сейчас не его ход. */
  act(action) {
    if (this.destroyed) throw new Error('Игра остановлена');
    const game = this.game;
    if (!game.isHandInProgress()) throw new Error('Раздача уже завершена');
    if (game.turn !== HERO_SEAT) throw new Error('Сейчас не ваш ход');
    const type = String(action?.type || '').toLowerCase();
    const normalized = { type: type === 'bet' ? 'raise' : type };
    if (type === 'raise' || type === 'bet') normalized.amount = Number(action.amount);
    game.act(HERO_SEAT, normalized);
    this._afterActionState();
    return true;
  }

  /** Реванш после проигрыша всех фишек. */
  rebuy() {
    if (this.destroyed || !this.awaitingRebuy) return false;
    const hero = this.game.players[HERO_SEAT];
    hero.stack = 2000;
    this.awaitingRebuy = false;
    this._startHand();
    return true;
  }

  updateHero(hero) {
    this.hero = { ...this.hero, ...hero };
    const p = this.game.players[HERO_SEAT];
    p.id = this.hero.id || p.id;
    p.name = this.hero.name || 'Вы';
    this._notify();
  }

  snapshot() {
    const game = this.game;
    const heroMember = {
      id: game.players[HERO_SEAT].id,
      name: game.players[HERO_SEAT].name,
      seat: HERO_SEAT,
      avatar: this.hero.avatar || 'hero',
      photo: this.hero.photo || null,
      isBot: false,
      connected: true,
      isHost: true,
      role: null,
      stack: game.players[HERO_SEAT].stack,
    };
    const botMembers = this.botProfiles.map((b, idx) => {
      const seat = idx + 1;
      return {
        id: `bot-${b.key}`,
        name: b.name,
        seat,
        avatar: b.avatar,
        photo: null,
        isBot: true,
        connected: true,
        isHost: false,
        role: b.role,
        stack: game.players[seat].stack,
      };
    });
    const members = [heroMember, ...botMembers];

    const players = game.players.map((p) => {
      const isHero = p.seat === HERO_SEAT;
      const show = isHero || p.revealed;
      return {
        seat: p.seat,
        id: p.id,
        name: p.name,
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
    const legal = game.turn === HERO_SEAT ? game.legalActions(HERO_SEAT) : null;

    return {
      local: true,
      code: null,
      status: 'playing',
      hostId: heroMember.id,
      settings: { smallBlind: game.smallBlind, bigBlind: game.bigBlind, startStack: 2000, maxPlayers: 6 },
      maxPlayers: 6,
      members,
      game: {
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
        results: clone(game.results),
        log: clone(game.log),
        legal: legal ? { ...legal } : null,
        viewerSeat: HERO_SEAT,
      },
      turnDeadline: this.turnDeadline,
      nextHandAt: this.nextHandAt,
      awaitingRebuy: this.awaitingRebuy,
      winnerId: null,
      paused: false,
      you: { id: heroMember.id, isHost: true, seat: HERO_SEAT },
    };
  }
}
