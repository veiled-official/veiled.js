import type { ScheduledEventEntityType } from '../structures/ScheduledEvent.js';
import { assertSupported } from '../util/assertSupported.js';
import type { Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';

type DateResolvable = Date | number | string;

export type ScheduledEventEditOptions = {
  name?: string;
  description?: string | null;
  scheduledStartTime?: DateResolvable;
  scheduledEndTime?: DateResolvable | null;
  entityType?: ScheduledEventEntityType;
  lane?: IdResolvable;
  entityMetadata?: { location?: string };
  timezone?: string;
};

export type ScheduledEventCreateOptions = ScheduledEventEditOptions &
  Required<Pick<ScheduledEventEditOptions, 'name' | 'scheduledStartTime' | 'entityType' | 'lane'>>;

const OPTIONS = ['name', 'description', 'scheduledStartTime', 'scheduledEndTime', 'entityType', 'lane', 'entityMetadata', 'timezone'];

export function scheduledEventBody(options: ScheduledEventEditOptions): Payload {
  assertSupported(options, OPTIONS, 'scheduled event');
  const { name, description, timezone, scheduledStartTime, scheduledEndTime, entityType, lane, entityMetadata } = options;
  return {
    name,
    description,
    timezone,
    locationType: entityType,
    externalLocation: entityMetadata?.location ?? (entityType === undefined || entityType === 'EXTERNAL' ? undefined : null),
    laneId: lane === undefined ? undefined : resolveId(lane),
    scheduledStartAt: toIso(scheduledStartTime),
    scheduledEndAt: scheduledEndTime === null ? null : toIso(scheduledEndTime),
  };
}

function toIso(date: DateResolvable | undefined): string | undefined {
  return date === undefined ? undefined : new Date(date).toISOString();
}
