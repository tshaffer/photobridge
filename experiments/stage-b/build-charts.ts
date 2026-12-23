// E2a: random codes at decreasing sizes, on images of four sizes. Run: pnpm charts
import sharp from 'sharp';
import { code } from './tools.ts';
import { saveViews } from './views.ts';

const CAPS = [40, 28, 20, 14, 11, 9, 7, 5]; // height of a capital letter, in pixels
const items = [];
for (const width of [1000, 1500, 2000, 3000]) for (let n = 0; n < 2; n++) {
  const height = width * 0.75;
  const lines = CAPS.map((cap, i) => ({ line: i + 1, cap, text: code(6) }));
  const body = lines.map((l, i) => {
    const y = Math.round(height * (0.1 + i * 0.11)), x = Math.round(width * (0.12 + ((i * 3 + n * 2) % 5) * 0.13));
    return `<text x="20" y="${y}" font-size="26" fill="#666">${l.line}</text><text x="${x}" y="${y}" font-size="${l.cap / 0.73}">${l.text}</text>`;
  }).join('');
  items.push({ stage: 'charts' as const, image: sharp(Buffer.from(`<svg width="${width}" height="${height}"><rect width="100%" height="100%" fill="#e8e8e8"/><g font-family="Menlo" fill="#111">${body}</g></svg>`)), source: { lines } });
}
const made = await saveViews(['charts'], items);
console.log(`${made.length} charts prepared, ${made.map((v) => `${v.id} ${v.width} px`).join(', ')}`);
