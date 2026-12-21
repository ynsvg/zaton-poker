/* Набор SVG-иконок интерфейса Zaton Poker. Все иконки наследуют цвет текста. */

const P = {
  menu: '<path d="M4 7h16M4 12h11M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  sound: '<path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4z"/><path d="M15 9a4.6 4.6 0 010 6M17.6 6.4a8.2 8.2 0 010 11.2"/>',
  mute: '<path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor" stroke="none"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6.8a2.3 2.3 0 00-2.3-2.3H6.8a2.3 2.3 0 00-2.3 2.3v6.4a2.3 2.3 0 002.3 2.3h1.7"/>',
  share: '<path d="M12 15V4M8 7.5L12 3.5l4 4"/><path d="M5 12.5v5.2A2.3 2.3 0 007.3 20h9.4a2.3 2.3 0 002.3-2.3v-5.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.2c.4-3.1 2.6-5 5.5-5s5.1 1.9 5.5 5"/><path d="M15.5 5.8a3 3 0 010 5.6M17 14.6c2 .5 3.2 2.1 3.5 4.6"/>',
  bot: '<rect x="4" y="8" width="16" height="11" rx="3.2"/><path d="M12 8V4.8M9 4.8h6"/><circle cx="9" cy="13.2" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="13.2" r="1" fill="currentColor" stroke="none"/><path d="M9.5 16.3h5M2.5 12v3M21.5 12v3"/>',
  crown: '<path d="M3.5 8.2l4.2 3.3L12 5l4.3 6.5 4.2-3.3-1.6 9.3H5.1L3.5 8.2z" fill="currentColor" stroke="none"/>',
  arrowRight: '<path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5"/>',
  arrowLeft: '<path d="M19 12H5M10.5 6.5L5 12l5.5 5.5"/>',
  chevronRight: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
  chevronDown: '<path d="M5.5 9L12 15.5 18.5 9"/>',
  check: '<path d="M5 12.8l4.4 4.4L19 6.8"/>',
  cards: '<rect x="6.2" y="4.2" width="10.8" height="15" rx="2.2" transform="rotate(-9 6.2 4.2)"/><rect x="9.4" y="5.2" width="10.8" height="15" rx="2.2" transform="rotate(7 9.4 5.2)"/><path d="M14.8 10.2l2.3 2.5-2.3 2.4-2.3-2.4 2.3-2.5z" fill="currentColor" stroke="none"/>',
  spade: '<path d="M12 2.6c2.8 3 7.6 6.2 7.6 10.1 0 2.4-1.8 4.1-4 4.1-1.4 0-2.5-.5-3.2-1.3.2 2.4 1.1 4.1 2.7 5.6H8.9c1.6-1.5 2.5-3.2 2.7-5.6-.7.8-1.8 1.3-3.2 1.3-2.2 0-4-1.7-4-4.1C4.4 8.8 9.2 5.6 12 2.6z" fill="currentColor" stroke="none"/>',
  trophy: '<path d="M8 4h8v5.2a4 4 0 01-8 0V4z"/><path d="M8 5.5H5v1.3A3.2 3.2 0 008.2 10M16 5.5h3v1.3A3.2 3.2 0 0115.8 10M12 13.2V17M8.5 20h7M9.5 17h5v3h-5z"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.2 2"/>',
  link: '<path d="M10.2 13.8a4 4 0 005.7 0l2.6-2.6a4 4 0 00-5.7-5.7l-1.1 1.1"/><path d="M13.8 10.2a4 4 0 00-5.7 0l-2.6 2.6a4 4 0 005.7 5.7l1.1-1.1"/>',
  send: '<path d="M20.5 3.5L3.6 10.2l6.4 2.3 2.3 6.4 8.2-15.4z"/><path d="M10 12.5l4.8-4.8"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.6h5V7M6.5 7l.8 12.2h9.4L17.5 7M10 10.5v5M14 10.5v5"/>',
  refresh: '<path d="M19.2 8.2A8 8 0 105.5 17.7"/><path d="M19.5 4.2v4.4h-4.4"/>',
  edit: '<path d="M4.5 19.5l1-4.2L16.2 4.6a2 2 0 012.8 0l.4.4a2 2 0 010 2.8L8.7 18.5l-4.2 1z"/><path d="M14.5 6.3l3.2 3.2"/>',
  logout: '<path d="M10 4.5H6.5a2 2 0 00-2 2v11a2 2 0 002 2H10"/><path d="M9.5 12H20M16 8l4 4-4 4"/>',
  smile: '<circle cx="12" cy="12" r="8.7"/><path d="M8.4 13.6a4.3 4.3 0 007.2 0"/><circle cx="9" cy="9.6" r=".7" fill="currentColor" stroke="none"/><circle cx="15" cy="9.6" r=".7" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2.8 12S6.3 5.8 12 5.8 21.2 12 21.2 12 17.7 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 018 0v2.7"/><circle cx="12" cy="15.2" r="1.1" fill="currentColor" stroke="none"/>',
  zap: '<path d="M13 2.8L5.2 13.4h5.6L10 21.2l8-10.9h-5.7L13 2.8z"/>',
  heart: '<path d="M12 20.2S4.2 15.5 4.2 9.6A4.2 4.2 0 0112 7.3a4.2 4.2 0 017.8 2.3c0 5.9-7.8 10.6-7.8 10.6z"/>',
};

export function icon(name, size = 20, extraClass = '') {
  const body = P[name] || P.info;
  const filled = name === 'crown' || name === 'spade';
  return `<svg class="ico ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="${filled ? 'none' : 'currentColor'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

let zGradientCounter = 0;

/** Фирменный знак Zaton: стилизованная Z в огранённом ромбе. */
export function zMark(size = 40, extraClass = '') {
  const id = `zg${++zGradientCounter}`;
  return `<svg class="zmark ${extraClass}" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${id}" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
        <stop stop-color="#fff3cf"/><stop offset=".45" stop-color="#f3cc78"/><stop offset="1" stop-color="#b88032"/>
      </linearGradient>
    </defs>
    <path d="M32 3.2L58.8 32 32 60.8 5.2 32 32 3.2z" stroke="currentColor" stroke-opacity=".28" stroke-width="1.4"/>
    <path d="M32 8.4L53.6 32 32 55.6 10.4 32 32 8.4z" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"/>
    <path d="M21 21.5h22L24.5 42.5H43" stroke="url(#${id})" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="1.4" fill="currentColor" fill-opacity=".55"/>
  </svg>`;
}
