/** Lettering and small drawings for the interface, as inline SVG. */

/** Hand-cut capitals in a 60 x 80 box: [advance, path]. */
const LETTERS: Record<string, [number, string]> = {
  Z: [50, 'M5 11 Q25 8 45 10 L7 69 Q27 66 47 69'],
  I: [20, 'M11 9 Q9 40 10 71'],
  P: [46, 'M10 71 Q9 40 11 10 Q45 5 43 27 Q42 45 11 43'],
  K: [48, 'M10 9 L10 71 M43 10 Q28 30 12 43 M23 34 Q33 52 45 70'],
  N: [52, 'M9 71 L11 10 Q28 42 43 69 L45 9'],
  H: [50, 'M10 9 L9 71 M41 9 L42 71 M10 41 Q25 37 41 39'],
  A: [54, 'M6 71 Q18 40 27 9 Q37 40 49 71 M15 50 Q27 47 40 50'],
  R: [48, 'M10 71 L11 10 Q45 6 43 26 Q42 43 11 42 M27 42 Q36 56 45 71'],
  O: [56, 'M28 9 Q50 10 49 40 Q50 70 28 71 Q6 70 7 40 Q6 10 28 9 Z'],
};

export function logo(word: string): string {
  let x = 6;
  let paths = '';
  let i = 0;
  for (const ch of word) {
    const [w, d] = LETTERS[ch]!;
    paths += `<path d="${d}" transform="translate(${x} ${[6, 1, 5, 0, 4, 2, 6][i % 7]}) rotate(${[-3, 2, -1, 3, -2, 1, -2][i % 7]} 26 40)"/>`;
    x += w + 13;
    i++;
  }
  const layer = (color: string, width: number, dx = 0, dy = 0): string =>
    `<g transform="translate(${dx} ${dy})" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
  return `<svg viewBox="-6 -6 ${x + 6} 102" role="img" aria-label="${word}">${layer('#ef7a5a', 20, 5, 6)}${layer('#163c50', 20)}${layer('#fffaf0', 12)}${layer('#ffe9b8', 3, -1.5, -2)}</svg>`;
}

const svg = (body: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
const ink = '#163c50';

export const ICONS = {
  pause: svg(`<path d="M17 12v24M31 12v24" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>`),
  bubble: svg(`<circle cx="22" cy="28" r="14" fill="#bff0e6" stroke="${ink}" stroke-width="3"/><circle cx="17" cy="23" r="4" fill="#fffaf0"/><circle cx="37" cy="11" r="6" fill="#bff0e6" stroke="${ink}" stroke-width="3"/>`),
  lungs: svg(`<path d="M21 14v14c0 8-13 13-15 9s2-22 9-23c3 0 4 0 6 0zM27 14v14c0 8 13 13 15 9s-2-22-9-23c-3 0-4 0-6 0z" fill="#ef7a5a" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M24 5v18M24 23l-6 5M24 23l6 5" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`),
  fins: svg(`<path d="M10 7c6-2 10-1 11 1l7 24c5 3 7 9 4 11-6 3-15 1-18-3z" fill="#37bdb5" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M15 12l8 24M31 12c4-1 7 0 8 2l3 18" stroke="${ink}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`),
  line: svg(`<path d="M6 40C14 22 22 44 30 24" stroke="#d8a03c" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M27 27l12-18" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M42 5l-12 6 9 7z" fill="${ink}"/>`),
  lamp: svg(`<path d="M16 16h16l3 22H13z" fill="#ffe28a" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M14 16h20l-4-6H18zM13 38h22v5H13zM20 10c0-8 8-8 8 0" fill="#d8a03c" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M24 22c5 6 3 11 0 11s-5-5 0-11z" fill="#ef7a5a"/>`),
  net: svg(`<path d="M9 14h30l-4 21c-3 9-19 9-22 0z" fill="#f2ddb0" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M13 17l18 22M22 15l13 15M35 17L17 39M26 15L13 30" stroke="#8a6a34" stroke-width="2"/><path d="M14 14c2-10 18-10 20 0" fill="none" stroke="${ink}" stroke-width="3"/>`),
  lead: svg(`<path d="M5 20c12 6 26 6 38 0v9c-12 6-26 6-38 0z" fill="#8a5f3c" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M10 24h9v12h-9zM29 24h9v12h-9z" fill="#8d9ba2" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`),
  bell: svg(`<path d="M14 34c3-4 2-16 6-20 2-3 6-3 8 0 4 4 3 16 6 20l4 4H10z" fill="#e8b04a" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M20 42c1 4 7 4 8 0M24 6v5" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`),
  star: svg(`<path d="M24 5l5.6 12 13 1.6-9.6 9 2.5 13L24 34l-11.5 6.6 2.5-13-9.6-9 13-1.6z" fill="#ffd35c" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`),
};
export type IconName = keyof typeof ICONS;
