import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'práve teraz',
  minutesAgo: {
    one: 'pred {count} minútou',
    few: 'pred {count} minútami',
    other: 'pred {count} minútami',
  },
  inMinutes: {
    one: 'o {count} minútu',
    few: 'o {count} minúty',
    other: 'o {count} minút',
  },
  hoursAgo: {
    one: 'pred {count} hodinou',
    few: 'pred {count} hodinami',
    other: 'pred {count} hodinami',
  },
  inHours: {
    one: 'o {count} hodinu',
    few: 'o {count} hodiny',
    other: 'o {count} hodín',
  },
  daysAgo: {
    one: 'pred {count} dňom',
    few: 'pred {count} dňami',
    other: 'pred {count} dňami',
  },
  inDays: {
    one: 'o {count} deň',
    few: 'o {count} dni',
    other: 'o {count} dní',
  },
  monthsAgo: {
    one: 'pred {count} mesiacom',
    few: 'pred {count} mesiacmi',
    other: 'pred {count} mesiacmi',
  },
  inMonths: {
    one: 'o {count} mesiac',
    few: 'o {count} mesiace',
    other: 'o {count} mesiacov',
  },
  yearsAgo: {
    one: 'pred {count} rokom',
    few: 'pred {count} rokmi',
    other: 'pred {count} rokmi',
  },
  inYears: {
    one: 'o {count} rok',
    few: 'o {count} roky',
    other: 'o {count} rokov',
  },
  yesterday: 'včera',
  tomorrow: 'zajtra',
};

export default time;
