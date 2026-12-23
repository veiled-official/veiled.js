import {
  targetType,
  toBits,
  toChanges,
  type OverwriteData,
  type OverwriteTarget,
  type OverwriteType,
  type PermissionOverwriteOptions,
} from '../rest/overwriteBody.js';
import type { Lane } from '../structures/Lane.js';
import { PermissionOverwrite } from '../structures/PermissionOverwrite.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId } from '../util/resolveId.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

export type OverwriteOptions = { type?: OverwriteType };

export class PermissionOverwriteManager extends CacheManager<PermissionOverwrite> {
  declare readonly lane: Lane;

  constructor(lane: Lane) {
    super();
    Object.defineProperty(this, 'lane', { value: lane });
  }

  fetch(target: OverwriteTarget): Promise<PermissionOverwrite>;
  fetch(): Promise<Collection<string, PermissionOverwrite>>;
  async fetch(target?: OverwriteTarget): Promise<PermissionOverwrite | Collection<string, PermissionOverwrite>> {
    const data = readObjects(await this.lane.client.rest.get(this.#path), 'overwrites');
    this.cache.clear();
    const overwrites = new Collection(data.map((item) => this.#store(item)).map((overwrite) => [overwrite.id, overwrite]));
    if (target === undefined) return overwrites;
    const id = resolveId(target);
    const overwrite = overwrites.get(id);
    if (!overwrite) throw new VeiledError('OverwriteNotFound', `The lane has no permission overwrite for ${id}.`);
    return overwrite;
  }

  async create(target: OverwriteTarget, options: PermissionOverwriteOptions, extra: OverwriteOptions = {}): Promise<PermissionOverwrite> {
    assertSupported(extra, ['type'], 'permission overwrite');
    const response = await this.lane.client.rest.put(this.#targetPath(target, extra), toBits(options));
    return this.#store(readObject(response, 'overwrite'));
  }

  async edit(target: OverwriteTarget, options: PermissionOverwriteOptions, extra: OverwriteOptions = {}): Promise<PermissionOverwrite> {
    assertSupported(extra, ['type'], 'permission overwrite');
    const response = await this.lane.client.rest.patch(this.#targetPath(target, extra), { changes: toChanges(options) });
    return this.#store(readObject(response, 'overwrite'));
  }

  async delete(target: OverwriteTarget, extra: OverwriteOptions = {}): Promise<void> {
    assertSupported(extra, ['type'], 'permission overwrite');
    await this.lane.client.rest.delete(this.#targetPath(target, extra));
    this.cache.delete(resolveId(target));
  }

  async set(overwrites: readonly OverwriteData[]): Promise<Lane> {
    const lane = await this.lane.edit({ permissionOverwrites: overwrites });
    this.cache.clear();
    return lane;
  }

  #store(data: Payload): PermissionOverwrite {
    const cached = this.cache.get(readString(data, 'targetId'));
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const overwrite = new PermissionOverwrite(this.lane, data);
    this.cache.set(overwrite.id, overwrite);
    return overwrite;
  }

  #targetPath(target: OverwriteTarget, { type }: OverwriteOptions): string {
    return `${this.#path}/${targetType(this.lane.room.roles.cache, target, type)}/${encodeURIComponent(resolveId(target))}`;
  }

  get #path(): string {
    return `lanes/${encodeURIComponent(this.lane.id)}/permission-overwrites`;
  }
}
