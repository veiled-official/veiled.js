import type { BitFieldResolvable } from './BitField.js';

export const MessageFlags = Object.freeze({ Ephemeral: 64, IsComponentsV2: 32768 });

export type MessageFlagsResolvable = BitFieldResolvable<keyof typeof MessageFlags, number>;
