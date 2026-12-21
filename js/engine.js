/*
 * Zaton Poker — движок техасского холдема (No-Limit).
 * Чистые функции без зависимостей: работает и в браузере, и в Node.js.
 *
 * Карта — число 0..51: ранг = card % 13 (2..A), масть = Math.floor(card / 13)
 * Масти: 0 — пики, 1 — червы, 2 — бубны, 3 — трефы.
 */

export const SUITS = ['s', 'h', 'd', 'c'];
export const SUIT_SYMBOLS = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const STAGES = ['preflop', 'flop', 'turn', 'river'];
export const CATEGORY_KEYS = [
  'high_card',
  'pair',
  'two_pair',
  'three_of_a_kind',
  'straight',
  'flush',
  'full_house',
  'four_of_a_kind',
  'straight_flush',
];

const RANK_NOM = ['двойка', 'тройка', 'четвёрка', 'пятёрка', 'шестёрка', 'семёрка', 'восьмёрка', 'девятка', 'десятка', 'валет', 'дама', 'король', 'туз'];
const RANK_NOM_PL = ['двойки', 'тройки', 'четвёрки', 'пятёрки', 'шестёрки', 'семёрки', 'восьмёрки', 'девятки', 'десятки', 'валеты', 'дамы', 'короли', 'тузы'];
const RANK_GEN_PL = ['двоек', 'троек', 'четвёрок', 'пятёрок', 'шестёрок', 'семёрок', 'восьмёрок', 'девяток', 'десяток', 'валетов', 'дам', 'королей', 'тузов'];
const RANK_GEN_SG = ['двойки', 'тройки', 'четвёрки', 'пятёрки', 'шестёрки', 'семёрки', 'восьмёрки', 'девятки', 'десятки', 'валета', 'дамы', 'короля', 'туза'];

export function cardRank(card) {
  return card % 13;
}

export function cardSuit(card) {
  return Math.floor(card / 13);
}

export function cardCode(card) {
  return RANKS[card % 13] + SUITS[Math.floor(card / 13)];
}

export function cardFromCode(code) {
  const rank = RANKS.indexOf(String(code)[0].toUpperCase());
  const suit = SUITS.indexOf(String(code)[1].toLowerCase());
  if (rank < 0 || suit < 0) throw new Error(`Неверная карта: ${code}`);
  return suit * 13 + rank;
}

export function fullDeck() {
  return Array.from({ length: 52 }, (_, i) => i);
}

export function shuffle(cards, rng = Math.random) {
  const arr = cards.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatChips(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/\u00A0/g, ' ');
}

export function handTitle(category, tiebreak) {
  const [a, b] = tiebreak;
  switch (category) {
    case 8:
      return `Стрит-флеш до ${RANK_GEN_SG[a]}`;
    case 7:
      return `Каре ${RANK_GEN_PL[a]}`;
    case 6:
      return `Фулл-хаус: ${RANK_NOM_PL[a]} и ${RANK_NOM_PL[b]}`;
    case 5:
      return `Флеш до ${RANK_GEN_SG[a]}`;
    case 4:
      return `Стрит до ${RANK_GEN_SG[a]}`;
    case 3:
      return `Сет ${RANK_GEN_PL[a]}`;
    case 2:
      return `Две пары: ${RANK_NOM_PL[a]} и ${RANK_NOM_PL[b]}`;
    case 1:
      return `Пара ${RANK_GEN_PL[a]}`;
    default:
      return `Старшая карта — ${RANK_NOM[a]}`;
  }
}

/** Оценка ровно пяти карт. */
export function evaluate5(cards) {
  if (!cards || cards.length !== 5) throw new Error('evaluate5 ожидает 5 карт');
  const ranks = cards.map(cardRank).sort((x, y) => y - x);
  const suits = cards.map(cardSuit);
  const isFlush = suits.every((s) => s === suits[0]);

  const counts = new Map();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0]);

  const uniq = [...new Set(ranks)].sort((x, y) => y - x);
  let straightHigh = -1;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 12 && uniq[1] === 3) straightHigh = 3; // A-2-3-4-5, старшая — пятёрка
  }

  let category;
  let tiebreak;
  if (straightHigh >= 0 && isFlush) {
    category = 8;
    tiebreak = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    tiebreak = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = 6;
    tiebreak = [groups[0][0], groups[1][0]];
  } else if (isFlush) {
    category = 5;
    tiebreak = ranks;
  } else if (straightHigh >= 0) {
    category = 4;
    tiebreak = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    tiebreak = [groups[0][0], ...groups.slice(1).map((g) => g[0]).sort((x, y) => y - x)];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    tiebreak = [
      Math.max(groups[0][0], groups[1][0]),
      Math.min(groups[0][0], groups[1][0]),
      ...groups.slice(2).map((g) => g[0]),
    ];
  } else if (groups[0][1] === 2) {
    category = 1;
    tiebreak = [groups[0][0], ...groups.slice(1).map((g) => g[0]).sort((x, y) => y - x)];
  } else {
    category = 0;
    tiebreak = ranks;
  }

  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (tiebreak[i] ?? 0);
  return { category, tiebreak, score };
}

/** Лучшая комбинация из 5–7 карт. */
export function evaluate(cards) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) {
    throw new Error('evaluate ожидает от 5 до 7 карт');
  }
  if (cards.length === 5) {
    const r = evaluate5(cards);
    return { ...r, best: cards.slice(), title: handTitle(r.category, r.tiebreak), key: CATEGORY_KEYS[r.category] };
  }
  const n = cards.length;
  const idx = [0, 1, 2, 3, 4];
  let best = null;
  let bestCombo = null;
  while (true) {
    const combo = [cards[idx[0]], cards[idx[1]], cards[idx[2]], cards[idx[3]], cards[idx[4]]];
    const r = evaluate5(combo);
    if (!best || r.score > best.score) {
      best = r;
      bestCombo = combo;
    }
    let i = 4;
    while (i >= 0 && idx[i] === n - 5 + i) i--;
    if (i < 0) break;
    idx[i]++;
    for (let j = i + 1; j < 5; j++) idx[j] = idx[j - 1] + 1;
  }
  return { ...best, best: bestCombo, title: handTitle(best.category, best.tiebreak), key: CATEGORY_KEYS[best.category] };
}

/** Сравнение двух рук: >0 — первая сильнее. */
export function compareHands(a, b) {
  const scoreOf = (hand) => {
    if (typeof hand === 'number') return hand;
    if (hand && typeof hand.score === 'number') return hand.score;
    return evaluate(hand).score;
  };
  return scoreOf(a) - scoreOf(b);
}

/**
 * Один холдем-стол (до 6 мест). Управляет раздачами, ставками, банками и вскрытием.
 * Все методы синхронные и детерминированные (кроме перемешивания колоды).
 */
export class HoldemGame {
  constructor({ players, smallBlind = 10, bigBlind = 20, button = 0, rng = Math.random } = {}) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 9) {
      throw new Error('За столом должно быть от 2 до 9 мест');
    }
    this.smallBlind = Math.max(1, Math.floor(smallBlind));
    this.bigBlind = Math.max(this.smallBlind, Math.floor(bigBlind));
    this.rng = rng;

    this.players = players.map((p, seat) => ({
      seat,
      id: p.id ?? `seat-${seat}`,
      name: p.name ?? `Игрок ${seat + 1}`,
      stack: Math.max(0, Math.floor(Number(p.stack) || 0)),
      hole: [],
      status: 'out',
      bet: 0,
      totalBet: 0,
      acted: false,
      lastAction: null,
      win: 0,
      handTitle: null,
      handKey: null,
      best: [],
      score: 0,
      revealed: false,
    }));

    this.totalChips = this.players.reduce((s, p) => s + p.stack, 0);
    this.button = ((Math.floor(button) || 0) % this.players.length + this.players.length) % this.players.length;
    this.handNo = 0;
    this.stage = 'idle'; // idle | preflop | flop | turn | river | complete
    this.deck = [];
    this.community = [];
    this.pot = 0; // собранные ставки (без текущих bet на улице)
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.lastAggressor = null;
    this.turn = null;
    this.results = null;
    this.log = [];
    this.sbSeat = null;
    this.bbSeat = null;
    this.handStartedAt = null;
    this.completedAt = null;
  }

  /** Общий банк с учётом ставок текущей улицы. */
  totalPot() {
    return this.pot + this.players.reduce((s, p) => s + p.bet, 0);
  }

  isHandInProgress() {
    return STAGES.includes(this.stage);
  }

  player(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  _countActive() {
    return this.players.reduce((n, p) => n + (p.status === 'active' ? 1 : 0), 0);
  }

  _countInHand() {
    return this.players.reduce((n, p) => n + (p.status === 'active' || p.status === 'allin' || p.status === 'folded' ? 1 : 0), 0);
  }

  _nonFolded() {
    return this.players.filter((p) => p.status === 'active' || p.status === 'allin');
  }

  _nextEligibleFrom(start) {
    const n = this.players.length;
    for (let k = 0; k < n; k++) {
      const s = (start + k) % n;
      if (this.players[s].stack > 0) return s;
    }
    return null;
  }

  _nextEligibleAfter(seat) {
    return this._nextEligibleFrom((seat + 1) % this.players.length);
  }

  _nextActiveAfter(seat) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const s = (seat + k) % n;
      if (this.players[s].status === 'active') return s;
    }
    return null;
  }

  _awardOrder(seat) {
    const n = this.players.length;
    return (seat - this.button - 1 + n * 2) % n;
  }

  /**
   * Нужно ли действие игроку. Если за столом остался только один игрок со стеком,
   * он не может делать ставки сам себе: ему остаётся лишь уравнять короткий олл-ин.
   */
  _needsAction(seat) {
    const p = this.players[seat];
    if (!p || p.status !== 'active') return false;
    if (this._countActive() <= 1) return p.bet < this.currentBet;
    return !p.acted || p.bet < this.currentBet;
  }

  _findNextActor(start) {
    const n = this.players.length;
    for (let k = 0; k < n; k++) {
      const s = (start + k) % n;
      if (this._needsAction(s)) return s;
    }
    return null;
  }

  _makeDeck(deckOverride) {
    if (Array.isArray(deckOverride) && deckOverride.length >= 5) return deckOverride.slice();
    return shuffle(fullDeck(), this.rng);
  }

  _log(entry) {
    this.log.push(entry);
  }

  /**
   * Начать новую раздачу. Возвращает false, если играть некому.
   * @param {number[]|null} deckOverride — готовая колода (для тестов), карты снимаются с конца.
   */
  startHand(deckOverride = null) {
    const eligible = this.players.filter((p) => p.stack > 0);
    if (eligible.length < 2) {
      this.stage = 'complete';
      this.turn = null;
      return false;
    }

    this.handNo++;
    this.community = [];
    this.results = null;
    this.log = [];
    this.pot = 0;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.lastAggressor = null;
    this.turn = null;
    this.sbSeat = null;
    this.bbSeat = null;
    this.completedAt = null;
    this.handStartedAt = Date.now();

    for (const p of this.players) {
      p.hole = [];
      p.bet = 0;
      p.totalBet = 0;
      p.acted = false;
      p.lastAction = null;
      p.win = 0;
      p.handTitle = null;
      p.handKey = null;
      p.best = [];
      p.score = 0;
      p.revealed = false;
      p.status = p.stack > 0 ? 'active' : 'out';
    }

    this.button = this.handNo === 1 ? this._nextEligibleFrom(this.button) : this._nextEligibleAfter(this.button);
    this.deck = this._makeDeck(deckOverride);

    // Раздача карт по одной, начиная с игрока слева от баттона.
    const n = this.players.length;
    const dealOrder = [];
    for (let k = 1; k <= n; k++) {
      const s = (this.button + k) % n;
      if (this.players[s].status === 'active') dealOrder.push(s);
    }
    for (let round = 0; round < 2; round++) {
      for (const s of dealOrder) {
        const c = this.deck.pop();
        if (c === undefined) throw new Error('В колоде закончились карты');
        this.players[s].hole.push(c);
      }
    }

    // Блайнды. При хедз-апе баттон — это малый блайнд.
    const playingOrder = [];
    for (let k = 0; k < n; k++) {
      const s = (this.button + k) % n;
      if (this.players[s].status === 'active') playingOrder.push(s);
    }
    let sb;
    let bb;
    if (playingOrder.length === 2) {
      sb = this.button;
      bb = playingOrder[1];
    } else {
      sb = this._nextActiveAfter(this.button);
      bb = this._nextActiveAfter(sb);
    }
    this.sbSeat = sb;
    this.bbSeat = bb;
    this._postBlind(sb, this.smallBlind, 'sb');
    this._postBlind(bb, this.bigBlind, 'bb');
    this.currentBet = this.bigBlind;
    this.minRaise = this.bigBlind;
    this.stage = 'preflop';

    this._log({ type: 'hand', handNo: this.handNo, button: this.button, sb, bb });

    const firstCandidate = playingOrder.length === 2 ? this.button : (bb + 1) % n;
    const next = this._findNextActor(firstCandidate);
    if (next !== null) {
      this.turn = next;
    } else {
      this.turn = null;
      this._completeBettingRound();
    }
    return true;
  }

  _postBlind(seat, amount, kind) {
    const p = this.players[seat];
    const paid = Math.min(p.stack, amount);
    p.stack -= paid;
    p.bet += paid;
    p.totalBet += paid;
    if (p.stack === 0) p.status = 'allin';
    this._log({ type: 'blind', seat, kind, amount: paid, allin: paid < amount || p.stack === 0 });
  }

  /**
   * Доступные действия игрока в его ход. raise.bet — это итоговая ставка на улице (raiseTo).
   */
  legalActions(seat = this.turn) {
    if (!this.isHandInProgress() || seat === null || seat === undefined || this.turn !== seat) return null;
    const p = this.players[seat];
    if (!p || p.status !== 'active') return null;

    const toCall = Math.max(0, this.currentBet - p.bet);
    const canCheck = toCall === 0;
    const canCall = toCall > 0 && p.stack > 0;
    const maxRaiseTo = p.bet + p.stack;
    let minRaiseTo = this.currentBet === 0 ? this.bigBlind : this.currentBet + this.minRaise;
    if (minRaiseTo > maxRaiseTo) minRaiseTo = maxRaiseTo;
    const canRaise =
      p.stack > toCall &&
      this._countActive() > 1 &&
      !p.acted &&
      maxRaiseTo > this.currentBet;

    return {
      seat,
      toCall,
      callAmount: Math.min(toCall, p.stack),
      canFold: true,
      canCheck,
      canCall,
      canRaise,
      minRaiseTo,
      maxRaiseTo,
      currentBet: this.currentBet,
      minRaise: this.minRaise,
      bet: p.bet,
      stack: p.stack,
      pot: this.totalPot(),
      isBet: this.currentBet === 0,
    };
  }

  /**
   * Выполнить действие игрока.
   * @param {number} seat
   * @param {{type:'fold'|'check'|'call'|'raise', amount?:number}} action
   */
  act(seat, action) {
    if (!this.isHandInProgress()) throw new Error('Раздача уже завершена');
    if (this.turn === null || this.turn === undefined) throw new Error('Сейчас никто не ходит');
    if (this.turn !== seat) throw new Error('Сейчас не ваш ход');
    const legal = this.legalActions(seat);
    if (!legal) throw new Error('Ход недоступен');

    const p = this.players[seat];
    const type = String(action?.type || '').toLowerCase();

    if (type === 'fold') {
      p.status = 'folded';
      p.acted = true;
      p.lastAction = { type: 'fold' };
    } else if (type === 'check') {
      if (!legal.canCheck) throw new Error('Чек недоступен — нужно уравнять ставку');
      p.acted = true;
      p.lastAction = { type: 'check' };
    } else if (type === 'call') {
      if (!legal.canCall) throw new Error('Уравнивать нечего');
      const paid = legal.callAmount;
      p.stack -= paid;
      p.bet += paid;
      p.totalBet += paid;
      p.acted = true;
      if (p.stack === 0) p.status = 'allin';
      p.lastAction = { type: 'call', amount: paid, allin: p.stack === 0 };
    } else if (type === 'raise' || type === 'bet') {
      if (!legal.canRaise) throw new Error('Повышение сейчас недоступно');
      const raw = Number(action?.amount);
      if (!Number.isFinite(raw)) throw new Error('Не указана сумма ставки');
      const target = Math.round(raw);
      if (target < legal.minRaiseTo || target > legal.maxRaiseTo) {
        throw new Error(`Ставка должна быть от ${legal.minRaiseTo} до ${legal.maxRaiseTo}`);
      }
      const prevBet = this.currentBet;
      const wasZero = prevBet === 0;
      const diff = target - prevBet;
      const isFullRaise = diff >= this.minRaise;
      const paid = target - p.bet;
      p.stack -= paid;
      p.bet = target;
      p.totalBet += paid;
      this.currentBet = target;
      this.lastAggressor = seat;
      if (isFullRaise) {
        this.minRaise = diff;
        for (const other of this.players) {
          if (other.seat !== seat && other.status === 'active') other.acted = false;
        }
      }
      p.acted = true;
      if (p.stack === 0) p.status = 'allin';
      p.lastAction = { type: wasZero ? 'bet' : 'raise', amount: target, allin: p.stack === 0 };
    } else {
      throw new Error(`Неизвестное действие: ${type}`);
    }

    this._log({ type: 'action', seat, action: { ...p.lastAction } });

    // Все, кроме одного, сбросили карты — банк сразу забирает оставшийся игрок.
    if (this._nonFolded().length === 1) {
      this._finishByFold();
      return this;
    }

    const n = this.players.length;
    const next = this._findNextActor((seat + 1) % n);
    if (next !== null) {
      this.turn = next;
    } else {
      this.turn = null;
      this._completeBettingRound();
    }
    return this;
  }

  collectBets() {
    for (const p of this.players) {
      this.pot += p.bet;
      p.bet = 0;
    }
  }

  _nextStreetInfo() {
    if (this.stage === 'preflop') return { street: 'flop', count: 3 };
    if (this.stage === 'flop') return { street: 'turn', count: 1 };
    if (this.stage === 'turn') return { street: 'river', count: 1 };
    return null;
  }

  _dealStreetCards() {
    const info = this._nextStreetInfo();
    if (!info) return null;
    const cards = [];
    for (let i = 0; i < info.count; i++) {
      const c = this.deck.pop();
      if (c === undefined) throw new Error('В колоде закончились карты');
      cards.push(c);
      this.community.push(c);
    }
    this.stage = info.street;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.lastAggressor = null;
    for (const p of this.players) {
      p.bet = 0;
      p.acted = false;
      p.lastAction = null;
    }
    this._log({ type: 'street', street: info.street, cards });
    return info;
  }

  _completeBettingRound() {
    if (this._nonFolded().length === 1) {
      this._finishByFold();
      return;
    }
    this.collectBets();

    if (this.stage === 'river') {
      this._showdown();
      return;
    }
    // Ставок больше быть не может: играет максимум один игрок со стеком.
    if (this._countActive() <= 1) {
      this._runoutAndShowdown();
      return;
    }

    this._dealStreetCards();
    const n = this.players.length;
    const next = this._findNextActor((this.button + 1) % n);
    if (next !== null) {
      this.turn = next;
    } else {
      this.turn = null;
      this._completeBettingRound();
    }
  }

  _runoutAndShowdown() {
    this.collectBets();
    while (this.community.length < 5) {
      const info = this._dealStreetCards();
      if (!info) break;
    }
    this._showdown();
  }

  _finishByFold() {
    this.collectBets();
    const winners = this._nonFolded();
    const winner = winners[0];
    if (!winner) throw new Error('Некому отдать банк');
    winner.stack += this.pot;
    winner.win = this.pot;
    this.stage = 'complete';
    this.turn = null;
    this.completedAt = Date.now();
    this.results = {
      reason: 'fold',
      pot: this.pot,
      winners: [{ seat: winner.seat, amount: this.pot, handTitle: null }],
      pots: [{ amount: this.pot, winners: [{ seat: winner.seat, amount: this.pot }] }],
      players: [],
      board: this.community.slice(),
    };
    this._log({ type: 'complete', reason: 'fold', winners: [{ seat: winner.seat, amount: this.pot }] });
  }

  _showdown() {
    this.collectBets();
    while (this.community.length < 5) {
      const info = this._dealStreetCards();
      if (!info) break;
    }

    const contenders = this._nonFolded();
    if (contenders.length === 1) {
      this._finishByFold();
      return;
    }

    for (const p of contenders) {
      const hand = evaluate([...p.hole, ...this.community]);
      p.score = hand.score;
      p.handTitle = hand.title;
      p.handKey = hand.key;
      p.best = hand.best;
      p.revealed = true;
    }

    // Делим банк на основной и побочные с учётом олл-инов.
    const levels = [...new Set(contenders.map((p) => p.totalBet))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const level of levels) {
      let amount = 0;
      for (const p of this.players) {
        amount += Math.max(0, Math.min(p.totalBet, level) - Math.min(p.totalBet, prev));
      }
      if (amount > 0) {
        pots.push({ amount, eligible: contenders.filter((p) => p.totalBet >= level) });
      }
      prev = level;
    }
    const accounted = pots.reduce((s, pot) => s + pot.amount, 0);
    const extra = this.pot - accounted;
    if (extra > 0) {
      if (pots.length) pots[pots.length - 1].amount += extra;
      else pots.push({ amount: extra, eligible: contenders.slice() });
    }

    const wonBySeat = new Map();
    const potResults = [];
    for (const pot of pots) {
      const eligible = pot.eligible.length ? pot.eligible : contenders;
      const bestScore = Math.max(...eligible.map((p) => p.score));
      const winners = eligible
        .filter((p) => p.score === bestScore)
        .sort((a, b) => this._awardOrder(a.seat) - this._awardOrder(b.seat));
      const share = Math.floor(pot.amount / winners.length);
      let remainder = pot.amount - share * winners.length;
      const payouts = [];
      for (const w of winners) {
        const amount = share + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder--;
        wonBySeat.set(w.seat, (wonBySeat.get(w.seat) || 0) + amount);
        payouts.push({ seat: w.seat, amount });
      }
      potResults.push({ amount: pot.amount, winners: payouts });
    }

    for (const p of contenders) {
      const won = wonBySeat.get(p.seat) || 0;
      p.win = won;
      p.stack += won;
    }

    const winners = [...wonBySeat.entries()]
      .map(([seat, amount]) => ({
        seat,
        amount,
        handTitle: this.players[seat].handTitle,
      }))
      .sort((a, b) => b.amount - a.amount);

    this.stage = 'complete';
    this.turn = null;
    this.completedAt = Date.now();
    this.results = {
      reason: 'showdown',
      pot: this.pot,
      winners,
      pots: potResults,
      players: contenders.map((p) => ({
        seat: p.seat,
        handTitle: p.handTitle,
        handKey: p.handKey,
        best: p.best.slice(),
        hole: p.hole.slice(),
        score: p.score,
        won: wonBySeat.get(p.seat) || 0,
      })),
      board: this.community.slice(),
    };
    this._log({ type: 'complete', reason: 'showdown', winners: winners.map((w) => ({ seat: w.seat, amount: w.amount })) });
  }
}
