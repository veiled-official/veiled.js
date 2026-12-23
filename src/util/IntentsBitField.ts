import { BitField, resolveBits, type BitFieldResolvable } from './BitField.js';

export const GatewayIntentBits = Object.freeze({
  Rooms: 1 << 0,
  Members: 1 << 1,
  Messages: 1 << 2,
  MessageContent: 1 << 3,
  Reactions: 1 << 4,
  Presence: 1 << 5,
  Threads: 1 << 6,
  Invites: 1 << 7,
  Webhooks: 1 << 8,
  Polls: 1 << 9,
  Moderation: 1 << 10,
  VoiceStates: 1 << 11,
  ScheduledEvents: 1 << 12,
  Interactions: 1 << 13,
  Roles: 1 << 14,
  DmReactions: 1 << 15,
  DmMessages: 1 << 16,
  DmPolls: 1 << 17,
  DmTyping: 1 << 18,
});

export type GatewayIntentName = keyof typeof GatewayIntentBits;
export type IntentsResolvable = BitFieldResolvable<GatewayIntentName, number>;

export class IntentsBitField extends BitField<GatewayIntentName, number> {
  static readonly Flags = GatewayIntentBits;
  protected override readonly flags = GatewayIntentBits;

  constructor(value: IntentsResolvable = 0) {
    super(resolveBits(GatewayIntentBits, value));
  }

  override get bitfield(): number {
    return Number(this.bits);
  }
}
