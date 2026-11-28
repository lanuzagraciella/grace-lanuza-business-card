// ─── Edit everything personal here ──────────────────────────────
export const CONFIG = {
  name: 'Grace',
  handle: '@grace',
  links: {
    instagram: 'https://instagram.com/',
    website: 'https://grace-lanuza-business-card.vercel.app/',
    linkedin: 'https://www.linkedin.com/',
  },
  // The QR code on the back of the card points here
  qrUrl: 'https://grace-lanuza-business-card.vercel.app',
};

// Card dimensions (world units). Business-card ratio 3.5 : 2
export const CARD = { W: 7, H: 4, T: 0.55 };

// Pond (front face), in card coordinates
export const POND = { x: 1.25, y: 0.15, rx: 1.12, ry: 0.82 };

// Balloon tether peg (front face)
export const PEG = { x: -0.35, y: 0.85 };
