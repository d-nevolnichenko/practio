import type { SelectOption } from '@/shared/components/select';

/**
 * Some browsers still list the old name of a renamed zone (Chrome says
 * `Europe/Kiev`), while the database and the API use the current one.
 */
const RENAMED_TIME_ZONES: Record<string, string> = {
  'Europe/Kiev': 'Europe/Kyiv',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
};

function toCurrentName(zone: string): string {
  const currentName = RENAMED_TIME_ZONES[zone];
  return currentName ?? zone;
}

/**
 * Every IANA time zone the browser knows, under its current name, sorted.
 * Some browsers leave UTC out of the list, but the API accepts it, so it is
 * added.
 */
export const TIME_ZONES: readonly string[] = [
  ...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'].map(toCurrentName)),
].sort();

// Zone ids are not translated, so the options are built once.
const TIME_ZONE_OPTIONS: SelectOption<string>[] = TIME_ZONES.map((zone) => ({
  id: zone,
  title: zone,
}));

/** Every time zone as a select option, titled by its IANA id. */
export function useSourceTimezones(): { data: SelectOption<string>[] } {
  return { data: TIME_ZONE_OPTIONS };
}
