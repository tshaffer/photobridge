// Gradient masks, calculated exactly and imported into Photoshop as a channel. (Photoshop's own radial gradient is
// circular only.) Positions are percentages of the image, like every other PhotoBridge coordinate.
import sharp from 'sharp';

export type Gradient =
  | { type: 'linear'; from: { x: number; y: number }; to: { x: number; y: number }; smooth: boolean; invert: boolean }
  | { type: 'radial'; center: { x: number; y: number }; w: number; h: number; solid: number; smooth: boolean; invert: boolean };

/** Mask strength 0 to 1 at a pixel centre. Linear: full at `from` and before it, none at `to` and beyond. Radial: full in the middle `solid` % of the ellipse, none at its edge. */
export function strength(g: Gradient, W: number, H: number): (x: number, y: number) => number {
  const ease = (v: number) => { const t = Math.max(0, Math.min(1, v)), s = g.smooth ? t * t * (3 - 2 * t) : t; return g.invert ? 1 - s : s; };
  if (g.type === 'linear') {
    const x0 = g.from.x * W / 100, y0 = g.from.y * H / 100, dx = g.to.x * W / 100 - x0, dy = g.to.y * H / 100 - y0, n = dx * dx + dy * dy;
    return (x, y) => ease(1 - ((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / n);
  }
  const cx = g.center.x * W / 100, cy = g.center.y * H / 100, rx = g.w * W / 200, ry = g.h * H / 200, s = g.solid / 100;
  return (x, y) => ease((1 - Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)) / (1 - s));
}
/** A 16-bit greyscale TIFF of the gradient, the size of the document. */
export async function writeGradient(g: Gradient, W: number, H: number, file: string): Promise<void> {
  const f = strength(g, W, H), b = new Uint16Array(W * H);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) b[i] = Math.round(65535 * f(x, y));
  await sharp(b, { raw: { width: W, height: H, channels: 1 } }).toColourspace('grey16').tiff({ compression: 'none' }).toFile(file);
}
