export class ReactionEmoji {
  readonly id: string | null;
  readonly name: string;
  readonly animated: boolean;

  constructor(text: string) {
    const custom = /^<(a?):(\w+):(\w+)>$/.exec(text);
    this.id = custom?.[3] ?? null;
    this.name = custom?.[2] ?? text;
    this.animated = custom?.[1] === 'a';
  }

  toString(): string {
    return this.id === null ? this.name : `<${this.animated ? 'a' : ''}:${this.name}:${this.id}>`;
  }
}
