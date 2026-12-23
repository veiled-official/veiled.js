import type { LaneType } from '../structures/Lane.js';
import { VeiledError } from './VeiledError.js';

const laneTypeIds: Partial<Record<LaneType, number>> = { TEXT: 0, VOICE: 2, CATEGORY: 4, STAGE: 13, FORUM: 15, MEDIA: 16 };

export function toLaneTypeIds(types: LaneType[]): number[] {
  return types.map((type) => {
    const id = laneTypeIds[type];
    if (id === undefined) throw new VeiledError('UnsupportedOption', `Veiled cannot filter a selection by the lane type ${type}.`);
    return id;
  });
}
