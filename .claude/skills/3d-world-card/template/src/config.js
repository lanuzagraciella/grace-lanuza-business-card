// ─── Everything personal + every look-and-feel number lives here ─────────
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 900);

export const CONFIG = {
  name: 'Grace',                       // ← the word spelled in the world on the front
  links: {
    instagram: 'https://www.instagram.com/your-handle/',
    website: 'https://example.com/portfolio',
    linkedin: 'https://www.linkedin.com/in/your-profile/',
  },
  qrUrl: 'https://example.com/portfolio', // the flower QR on the back
};

export const MOBILE = mobile;
const forced = parseFloat(new URLSearchParams(location.search).get('detail'));
export const DETAIL = Number.isFinite(forced) ? forced : mobile ? 0.45 : 1;

// A real card: 3.5 × 2, and about as thick as one
export const CARD = { W: 3.5, H: 2, T: 0.006, reliefFront: 0.34, reliefBack: 0.3, edgeFalloff: 0.3 };

// Positions are in "as seen" card UV (0..1 across, 0..1 up) for whichever face they're on
export const LAYOUT = {
  lake: { c: [0.66, 0.44], r: [0.15, 0.17], depth: 0.05, bed: 0.03, bank: 0.18 },
  name: { c: [0.27, 0.25], width: 0.38 },
  peg: [0.47, 0.66],
  forests: {
    front: [
      { c: [0.84, 0.68], r: [0.95, 0.52], deg: 55, trees: 40, understory: 14, shrubs: 26, undergrowth: 18 },
      { c: [0.12, 0.83], r: [0.5, 0.33], deg: -15, trees: 15, understory: 6, shrubs: 12, undergrowth: 8 },
    ],
    back: [
      { c: [0.25, 0.78], r: [0.88, 0.42], deg: -8, trees: 28, understory: 12, shrubs: 20, undergrowth: 16 },
      { c: [0.88, 0.17], r: [0.48, 0.32], deg: 20, trees: 11, understory: 6, shrubs: 9, undergrowth: 8 },
    ],
  },
  qr: { c: [0.17, 0.3], side: 0.9 },
  // the trail of flowers + icons on the back (as-seen uv)
  trail: [[0.33, 0.16], [0.45, 0.25], [0.55, 0.34], [0.67, 0.45], [0.78, 0.53], [0.85, 0.66], [0.93, 0.74]],
  icons: [{ key: 'instagram', at: 0.2 }, { key: 'website', at: 0.52 }, { key: 'linkedin', at: 0.84 }],
};

export const LOOK = {
  background: '#f1dde6',
  sunDir: [0.6, 0.55, 0.58],
  sunColor: '#ffe9a8',
  skyColor: '#96a5ba',
  groundColor: '#5c6340',
  shadowFloor: 1.45,
  contactStrength: 0.35,
  grass: { root: '#1e2910', mid: '#495827', tip: '#8a9a4d', tipLit: '#a3b35c', warm: '#909c4a' },
  short: { root: '#1e2910', mid: '#374221', tip: '#6b7b3b', tipLit: '#7d8d45' },
  conifer: '#4f7a3a', coniferTip: '#6f9449',
  leaf: '#7b9a44', leafTip: '#aec35c',
  bark: ['#2b1d12', '#6b4a2e'],
  flowers: { yellow: '#f6c21c', purple: '#7a6fe0', blue: '#56a4f0', pink: '#ee7fb0', white: '#f7f4e4', center: '#d98a12' },
  water: { deep: '#3f6f80', shallow: '#6f9a95', shoal: '#8a9a6a', sky: '#c9d8e8', glint: '#fff6dc' },
};

export const COUNTS = {
  blades: Math.round(250000 * DETAIL),     // long blades, front
  shortBlades: Math.round(80000 * DETAIL), // short under-blades, front  (250k + 80k = 330k)
  backBlades: Math.round(130000 * DETAIL),
  backShort: Math.round(45000 * DETAIL),
  shells: mobile ? 6 : 8,
  shadowMap: mobile ? 1024 : 2048,
};
