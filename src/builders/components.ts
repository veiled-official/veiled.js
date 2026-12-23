import type { Encodable } from './Builder.js';

export const ComponentType = Object.freeze({
  ActionRow: 1,
  Button: 2,
  StringSelect: 3,
  TextInput: 4,
  UserSelect: 5,
  RoleSelect: 6,
  MentionableSelect: 7,
  LaneSelect: 8,
  Section: 9,
  TextDisplay: 10,
  Thumbnail: 11,
  MediaGallery: 12,
  File: 13,
  Separator: 14,
  Container: 17,
  Label: 18,
});

export const ButtonStyle = Object.freeze({ Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 });
export const TextInputStyle = Object.freeze({ Short: 1, Paragraph: 2 });
export const SeparatorSpacingSize = Object.freeze({ Small: 1, Large: 2 });

export type ButtonStyle = (typeof ButtonStyle)[keyof typeof ButtonStyle];
export type TextInputStyle = (typeof TextInputStyle)[keyof typeof TextInputStyle];
export type SeparatorSpacingSize = (typeof SeparatorSpacingSize)[keyof typeof SeparatorSpacingSize];

export type ComponentData = { type: number; [key: string]: unknown };
export type ComponentInput = Encodable<ComponentData>;
export type ComponentEmoji = { id?: string; name?: string; animated?: boolean };
