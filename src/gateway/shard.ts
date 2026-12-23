export type Shard = readonly [shardId: number, shardCount: number];

export function assertShard([shardId, shardCount]: Shard): void {
  const valid = Number.isInteger(shardId) && Number.isInteger(shardCount)
    && shardCount >= 1 && shardCount <= 1024 && shardId >= 0 && shardId < shardCount;
  if (!valid) throw new TypeError('Shard must satisfy 0 <= shardId < shardCount <= 1024.');
}
