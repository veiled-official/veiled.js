import { assertSupported } from '../util/assertSupported.js';
import { VeiledError } from '../util/VeiledError.js';

export const ActivityType = Object.freeze({ Playing: 0, Streaming: 1, Listening: 2, Watching: 3, Custom: 4, Competing: 5 });
export type ActivityType = (typeof ActivityType)[keyof typeof ActivityType];

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type ActivityOptions = { name: string; type?: ActivityType; url?: string };
export type PresenceData = { status?: PresenceStatus; activities?: readonly ActivityOptions[] };
export type ClientPresence = { status: PresenceStatus; activities: { name: string; type: string; url?: string }[] };

const TYPE_NAMES: Partial<Record<ActivityType, string>> = {
  [ActivityType.Playing]: 'PLAYING',
  [ActivityType.Streaming]: 'STREAMING',
  [ActivityType.Listening]: 'LISTENING',
  [ActivityType.Watching]: 'WATCHING',
  [ActivityType.Competing]: 'COMPETING',
};

export function presenceBody(data: PresenceData): Record<string, unknown> {
  assertSupported(data, ['status', 'activities'], 'presence');
  return { status: data.status, activities: data.activities?.map(activityBody) };
}

function activityBody(activity: ActivityOptions): Record<string, unknown> {
  assertSupported(activity, ['name', 'type', 'url'], 'activity');
  const type = TYPE_NAMES[activity.type ?? ActivityType.Playing];
  if (!type) throw new VeiledError('UnsupportedOption', 'Veiled does not support this activity type.');
  return { name: activity.name, type, url: activity.url };
}
