import { VeiledError } from './VeiledError.js';

export type ColorResolvable = number | `#${string}` | readonly [red: number, green: number, blue: number];

export function resolveColor(color: ColorResolvable): number {
  const value = toNumber(color);
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    throw new VeiledError('InvalidColor', `Invalid color: ${String(color)}. Use a number, "#rrggbb" or [red, green, blue].`);
  }
  return value;
}

function toNumber(color: ColorResolvable): number {
  if (typeof color === 'number') return color;
  if (typeof color === 'string') return /^#[\da-f]{6}$/i.test(color) ? Number.parseInt(color.slice(1), 16) : Number.NaN;
  if (color.length !== 3 || !color.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) return Number.NaN;
  return color[0] * 0x10000 + color[1] * 0x100 + color[2];
}
