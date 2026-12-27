// 게임 상수와 카탈로그
export const N = 48;          // 맵 한 변 타일 수
export const TS = 2;          // 타일 한 변 길이(월드 단위)
export const HU = 0.5;        // 높이 1단계(월드 단위)
export const MAXH = 60;
export const DAY_SEC = 80;    // 하루 길이(1배속 기준 초)

// k: ride | shop | scenery
export const CAT = {
  carousel: { k: 'ride', w: 3, d: 3, cost: 3500, price: 3, cap: 12, dur: 14, exc: 5.2, int: 2.1, nau: 1.2, up: 18 },
  ferris:   { k: 'ride', w: 4, d: 2, cost: 6000, price: 4, cap: 16, dur: 24, exc: 6.0, int: 1.4, nau: 0.8, up: 26 },
  swing:    { k: 'ride', w: 3, d: 3, cost: 5000, price: 4, cap: 10, dur: 16, exc: 6.4, int: 4.0, nau: 4.0, up: 24 },
  bumper:   { k: 'ride', w: 4, d: 4, cost: 4500, price: 3, cap: 14, dur: 20, exc: 5.5, int: 3.2, nau: 1.5, up: 22 },
  pirate:   { k: 'ride', w: 4, d: 3, cost: 6500, price: 5, cap: 16, dur: 18, exc: 6.8, int: 5.4, nau: 5.5, up: 30 },
  drop:     { k: 'ride', w: 2, d: 2, cost: 7500, price: 6, cap: 6, dur: 12, exc: 7.2, int: 7.5, nau: 4.5, up: 34 },
  wavepool: { k: 'ride', w: 6, d: 6, cost: 12000, price: 5, cap: 40, dur: 28, exc: 6.2, int: 2.4, nau: 1.4, up: 45, maxPrice: 40 },
  splash:   { k: 'ride', w: 4, d: 4, cost: 5000, price: 3, cap: 20, dur: 18, exc: 5.0, int: 1.2, nau: 0.5, up: 20, maxPrice: 30 },
  slidetower: { k: 'ride', w: 5, d: 5, cost: 14000, perM: 45, price: 8, cap: 6, dur: 20, exc: 7, int: 6, nau: 4, up: 40, hgt: true, defH: 120, maxPrice: 60, launcher: 'tower' },
  orb:      { k: 'ride', w: 6, d: 6, cost: 20000, perM: 60, price: 999, cap: 4, dur: 30, exc: 9, int: 7, nau: 5, up: 60, hgt: true, defH: 200, bargain: true, maxPrice: 9999, launcher: 'tower' },
  cannon:   { k: 'ride', w: 3, d: 3, cost: 6000, price: 10, cap: 2, dur: 5, exc: 8.5, int: 8, nau: 5, up: 30, maxPrice: 300, launcher: 'cannon' },
  trampoline: { k: 'ride', w: 4, d: 4, cost: 4000, price: 4, cap: 8, dur: 14, exc: 6.5, int: 5, nau: 3, up: 25, maxPrice: 100, trampoline: true },
  lake:     { k: 'scenery', w: 6, d: 6, cost: 3000, deco: 8, water: true },
  burger:   { k: 'shop', w: 2, d: 2, cost: 900, price: 4, up: 8, give: { hunger: 55 }, sell: 'food' },
  drink:    { k: 'shop', w: 2, d: 2, cost: 700, price: 2, up: 6, give: { thirst: 60 }, sell: 'drink' },
  icecream: { k: 'shop', w: 2, d: 2, cost: 850, price: 3, up: 7, give: { hunger: 15, thirst: 30, happy: 6 }, sell: 'food' },
  souvenir: { k: 'shop', w: 2, d: 2, cost: 1100, price: 7, up: 8, give: { happy: 14 }, sell: 'gift' },
  toilet:   { k: 'shop', w: 2, d: 2, cost: 600, price: 0, up: 6, give: { toilet: 100 }, sell: 'wc' },
  tree:     { k: 'scenery', w: 1, d: 1, cost: 30, deco: 1 },
  pine:     { k: 'scenery', w: 1, d: 1, cost: 30, deco: 1 },
  flower:   { k: 'scenery', w: 1, d: 1, cost: 20, deco: 1 },
  bench:    { k: 'scenery', w: 1, d: 1, cost: 50, deco: 2, rest: 1 },
  lamp:     { k: 'scenery', w: 1, d: 1, cost: 40, deco: 1 },
  bin:      { k: 'scenery', w: 1, d: 1, cost: 35, deco: 0, bin: 1 },
  fountain: { k: 'scenery', w: 2, d: 2, cost: 600, deco: 6 },
  palm:     { k: 'scenery', w: 1, d: 1, cost: 45, deco: 3 },
  parasol:  { k: 'scenery', w: 1, d: 1, cost: 60, deco: 2 },
  gate:     { k: 'gate', w: 3, d: 1, cost: 0 }
};
export const CATEGORIES = [
  { id: 'rides', items: ['carousel', 'ferris', 'swing', 'bumper', 'pirate', 'drop', 'coaster'] },
  { id: 'water', items: ['cannon', 'trampoline', 'lake', 'wavepool', 'splash', 'slidetower', 'orb'] },
  { id: 'shops', items: ['burger', 'drink', 'icecream', 'souvenir', 'toilet'] },
  { id: 'scenery', items: ['tree', 'pine', 'flower', 'bench', 'lamp', 'bin', 'fountain', 'palm', 'parasol'] }
];
export const COASTER_STATION_COST = 2500;
export const COASTER_NODE_COST = 280;
export const PATH_COST = 12;
export const STAFF = { jan: { cost: 400, wage: 40 }, mech: { cost: 600, wage: 60 } };
export const COASTER_COLORS = [0xe4572e, 0x2e86ab, 0xf2a900, 0x3fa34d, 0x8e5cc0, 0xd6457a];
export const SAVE_VERSION = 1;
