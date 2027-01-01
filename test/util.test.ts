import { describe, expect, it } from 'vitest';
import { Collection, GatewayIntentBits, IntentsBitField, PermissionFlagsBits, PermissionsBitField } from '../src/index.js';
import { restoreMentions } from '../src/util/mentionMarkup.js';

describe('Collection', () => {
  const numbers = new Collection([['a', 1], ['b', 2], ['c', 3]]);

  it('reads entries by position', () => {
    expect([numbers.first(), numbers.last(), numbers.at(1), numbers.firstKey(), numbers.lastKey()]).toEqual([1, 3, 2, 'a', 'c']);
    expect([numbers.first(2), numbers.last(2), numbers.last(0)]).toEqual([[1, 2], [2, 3], []]);
    expect(new Collection().first()).toBeUndefined();
    expect(() => numbers.first(-1)).toThrow(RangeError);
  });

  it('searches and transforms entries', () => {
    expect(numbers.find((value) => value > 1)).toBe(2);
    expect([...numbers.filter((value) => value !== 2).keys()]).toEqual(['a', 'c']);
    expect(numbers.map((value, key) => `${key}${value}`)).toEqual(['a1', 'b2', 'c3']);
    expect([numbers.some((value) => value === 3), numbers.every((value) => value < 3)]).toEqual([true, false]);
    expect(JSON.stringify(numbers)).toBe('[1,2,3]');
  });

  it('reduces with and without an initial value', () => {
    expect(numbers.reduce((sum, value) => sum + value)).toBe(6);
    expect(numbers.reduce((text, value) => text + value, '')).toBe('123');
    expect(numbers.reduce<number | undefined>((_, value) => value, undefined)).toBe(3);
    expect(() => new Collection<string, number>().reduce((sum, value) => sum + value)).toThrow(TypeError);
  });
});

describe('IntentsBitField', () => {
  it('matches the 19 gateway bits', () => {
    expect(Object.values(GatewayIntentBits)).toEqual(Array.from({ length: 19 }, (_, bit) => 1 << bit));
  });

  it('resolves names, bits and nested arrays', () => {
    const intents = new IntentsBitField(['Rooms', GatewayIntentBits.Messages, [GatewayIntentBits.Roles]]);
    expect(intents.bitfield).toBe(1 | 4 | (1 << 14));
    expect(intents.toArray()).toEqual(['Rooms', 'Messages', 'Roles']);
    expect(intents.remove('Rooms').add('Polls').has(['Messages', 'Polls'])).toBe(true);
    expect(intents.missing(['Rooms', 'Polls'])).toEqual(['Rooms']);
    expect(JSON.stringify({ intents })).toBe(`{"intents":${4 | (1 << 9) | (1 << 14)}}`);
  });

  it('rejects unknown names and invalid numbers', () => {
    for (const value of ['Guilds', 'toString', -1, 1.5, undefined]) {
      expect(() => new IntentsBitField(value === undefined ? [undefined as never] : value as never)).toThrow(/Invalid bit field/);
    }
  });
});

describe('PermissionsBitField', () => {
  it('reads the decimal strings that the API sends', () => {
    const permissions = new PermissionsBitField('3072');
    expect(permissions.toArray()).toEqual(['ViewLanes', 'SendMessages']);
    expect(permissions.has('BanMembers')).toBe(false);
    expect(permissions.missing(['SendMessages', 'BypassSlowmode'])).toEqual(['BypassSlowmode']);
    expect(JSON.stringify({ permissions })).toBe('{"permissions":"3072"}');
  });

  it('lets Administrator pass each check unless told otherwise', () => {
    const admin = new PermissionsBitField(PermissionFlagsBits.Administrator);
    expect([admin.has('BanMembers'), admin.any('BanMembers'), admin.missing('BanMembers')]).toEqual([true, true, []]);
    expect([admin.has('BanMembers', false), admin.any('BanMembers', false), admin.missing('BanMembers', false)]).toEqual([false, false, ['BanMembers']]);
  });

  it('preserves high-bit and >53-bit decimal permission bitfields without precision loss', () => {
    const highBits = PermissionFlagsBits.BypassSlowmode | PermissionFlagsBits.PinMessages | PermissionFlagsBits.SendPolls | PermissionFlagsBits.ViewLanes;
    const fromBigInt = new PermissionsBitField(highBits);
    expect(fromBigInt.bitfield).toBe(7318349394478080n);
    expect(fromBigInt.has(['BypassSlowmode', 'PinMessages', 'SendPolls', 'ViewLanes'])).toBe(true);
    expect(fromBigInt.has('Administrator')).toBe(false);
    expect(JSON.stringify({ permissions: fromBigInt })).toBe('{"permissions":"7318349394478080"}');

    const beyondSafeInt: `${bigint}` = `${(1n << 55n) | PermissionFlagsBits.BypassSlowmode | PermissionFlagsBits.CreateInvite}`;
    const parsed = new PermissionsBitField(beyondSafeInt);
    expect(parsed.bitfield.toString()).toBe(beyondSafeInt);
    expect(parsed.has(['BypassSlowmode', 'CreateInvite'])).toBe(true);
  });
});

describe('restoreMentions', () => {
  const span = (type: string, attributes: string, text: string) => `<span class="mention mention-${type}" data-type="${type}"${attributes}>${text}</span>`;

  it('turns mention markup back into the text a bot sends', () => {
    const content = [
      span('user', ' data-id="123" data-is-bot="false"', '@Name'),
      span('role', ' data-id="cm_legacy-1"', '@Mods'),
      span('everyone', '', '@everyone'),
      span('here', '', '@here'),
      span('time', ' data-timestamp="2026-01-01T17:00:00.000Z"', '@time Bob&#039;s &lt;5pm&gt; &amp;amp;'),
    ].join(' ');

    expect(restoreMentions(content)).toBe("<@123> <@&cm_legacy-1> @everyone @here @time Bob's <5pm> &amp;");
  });

  it('leaves other HTML and entities alone', () => {
    const content = 'a &lt; b <span class="x">&amp;</span> <b>c</b> <span data-type="user">@x</span>';

    expect(restoreMentions(content)).toBe(content);
  });
});
