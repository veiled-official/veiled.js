import { ReactionEmoji } from '../structures/ReactionEmoji.js';
import type { ComponentEmoji } from './components.js';

export function resolveEmoji(emoji: string | ComponentEmoji): ComponentEmoji {
  if (typeof emoji !== 'string') return emoji;
  const { id, name, animated } = new ReactionEmoji(emoji);
  return id === null ? { name } : { id, name, animated };
}
