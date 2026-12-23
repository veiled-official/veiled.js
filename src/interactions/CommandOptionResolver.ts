import { ApplicationCommandOptionType } from '../builders/commandOptions.js';
import type { Lane } from '../structures/Lane.js';
import type { Member } from '../structures/Member.js';
import type { Role } from '../structures/Role.js';
import type { User } from '../structures/User.js';
import { VeiledError } from '../util/VeiledError.js';
import type { CommandAttachment, ResolvedData } from './ResolvedData.js';

export type CommandOption = {
  name: string;
  type: ApplicationCommandOptionType;
  value?: string | number | boolean;
  focused?: boolean;
  options?: CommandOption[];
};

const { Subcommand, SubcommandGroup, String: Text, Integer, Boolean: Flag, User: UserType, Lane: LaneOption, Role: RoleType, Mentionable, Number: Decimal, Attachment } =
  ApplicationCommandOptionType;

export class CommandOptionResolver {
  readonly data: readonly CommandOption[];
  readonly #resolved: ResolvedData;
  readonly #group: string | null;
  readonly #subcommand: string | null;
  readonly #options: readonly CommandOption[];

  constructor(options: readonly CommandOption[], resolved: ResolvedData) {
    this.data = options;
    this.#resolved = resolved;
    const group = options.find(({ type }) => type === SubcommandGroup);
    const outer = group?.options ?? options;
    const subcommand = outer.find(({ type }) => type === Subcommand);
    this.#group = group?.name ?? null;
    this.#subcommand = subcommand?.name ?? null;
    this.#options = subcommand ? subcommand.options ?? [] : outer;
  }

  get(name: string, required: true): CommandOption;
  get(name: string, required?: boolean): CommandOption | null;
  get(name: string, required = false): CommandOption | null {
    const option = this.#options.find((candidate) => candidate.name === name) ?? null;
    if (!option && required) throw notFound(name);
    return option;
  }

  getSubcommand(required?: true): string;
  getSubcommand(required: boolean): string | null;
  getSubcommand(required = true): string | null {
    if (this.#subcommand === null && required) throw notFound('subcommand');
    return this.#subcommand;
  }

  getSubcommandGroup(required: true): string;
  getSubcommandGroup(required?: boolean): string | null;
  getSubcommandGroup(required = false): string | null {
    if (this.#group === null && required) throw notFound('subcommand group');
    return this.#group;
  }

  getString(name: string, required: true): string;
  getString(name: string, required?: boolean): string | null;
  getString(name: string, required = false): string | null {
    return this.#value<string>(name, required, Text);
  }

  getInteger(name: string, required: true): number;
  getInteger(name: string, required?: boolean): number | null;
  getInteger(name: string, required = false): number | null {
    return this.#value<number>(name, required, Integer);
  }

  getNumber(name: string, required: true): number;
  getNumber(name: string, required?: boolean): number | null;
  getNumber(name: string, required = false): number | null {
    return this.#value<number>(name, required, Decimal);
  }

  getBoolean(name: string, required: true): boolean;
  getBoolean(name: string, required?: boolean): boolean | null;
  getBoolean(name: string, required = false): boolean | null {
    return this.#value<boolean>(name, required, Flag);
  }

  getUser(name: string, required: true): User;
  getUser(name: string, required?: boolean): User | null;
  getUser(name: string, required = false): User | null {
    return this.#entity(name, required, (id) => this.#resolved.users.get(id), UserType, Mentionable);
  }

  getMember(name: string): Member | null {
    const id = this.#value<string>(name, false, UserType, Mentionable);
    return id === null ? null : this.#resolved.members.get(id) ?? null;
  }

  getRole(name: string, required: true): Role;
  getRole(name: string, required?: boolean): Role | null;
  getRole(name: string, required = false): Role | null {
    return this.#entity(name, required, (id) => this.#resolved.roles.get(id), RoleType, Mentionable);
  }

  getLane(name: string, required: true): Lane;
  getLane(name: string, required?: boolean): Lane | null;
  getLane(name: string, required = false): Lane | null {
    return this.#entity(name, required, (id) => this.#resolved.lanes.get(id), LaneOption);
  }

  getMentionable(name: string, required: true): Member | User | Role;
  getMentionable(name: string, required?: boolean): Member | User | Role | null;
  getMentionable(name: string, required = false): Member | User | Role | null {
    const { members, users, roles } = this.#resolved;
    return this.#entity<Member | User | Role>(name, required, (id) => members.get(id) ?? users.get(id) ?? roles.get(id), Mentionable);
  }

  getAttachment(name: string, required: true): CommandAttachment;
  getAttachment(name: string, required?: boolean): CommandAttachment | null;
  getAttachment(name: string, required = false): CommandAttachment | null {
    return this.#entity(name, required, (id) => this.#resolved.attachments.get(id), Attachment);
  }

  getFocused(full: true): CommandOption;
  getFocused(full?: false): string;
  getFocused(full = false): CommandOption | string {
    const option = this.#options.find(({ focused }) => focused === true);
    if (!option) throw notFound('focused option');
    return full ? option : String(option.value ?? '');
  }

  #value<T>(name: string, required: boolean, ...types: number[]): T | null {
    const option = this.get(name, required);
    if (!option) return null;
    if (!types.includes(option.type)) throw new VeiledError('OptionTypeMismatch', `The command option "${name}" has a different type.`);
    return option.value as T;
  }

  #entity<T>(name: string, required: boolean, find: (id: string) => T | undefined, ...types: number[]): T | null {
    const id = this.#value<string>(name, required, ...types);
    if (id === null) return null;
    const entity = find(id);
    if (entity === undefined) throw new VeiledError('OptionUnresolved', `The client could not find the item in the command option "${name}": ${id}.`);
    return entity;
  }
}

function notFound(name: string): VeiledError {
  return new VeiledError('OptionNotFound', `The command has no value for "${name}".`);
}
