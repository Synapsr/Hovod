import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'pravkar',
  minutesAgo: {
    one: 'pred {count} minuto',
    two: 'pred {count} minutama',
    few: 'pred {count} minutami',
    other: 'pred {count} minutami',
  },
  inMinutes: {
    one: 'čez {count} minuto',
    two: 'čez {count} minuti',
    few: 'čez {count} minute',
    other: 'čez {count} minut',
  },
  hoursAgo: {
    one: 'pred {count} uro',
    two: 'pred {count} urama',
    few: 'pred {count} urami',
    other: 'pred {count} urami',
  },
  inHours: {
    one: 'čez {count} uro',
    two: 'čez {count} uri',
    few: 'čez {count} ure',
    other: 'čez {count} ur',
  },
  daysAgo: {
    one: 'pred {count} dnevom',
    two: 'pred {count} dnevoma',
    few: 'pred {count} dnevi',
    other: 'pred {count} dnevi',
  },
  inDays: {
    one: 'čez {count} dan',
    two: 'čez {count} dneva',
    few: 'čez {count} dni',
    other: 'čez {count} dni',
  },
  monthsAgo: {
    one: 'pred {count} mesecem',
    two: 'pred {count} mesecema',
    few: 'pred {count} meseci',
    other: 'pred {count} meseci',
  },
  inMonths: {
    one: 'čez {count} mesec',
    two: 'čez {count} meseca',
    few: 'čez {count} mesece',
    other: 'čez {count} mesecev',
  },
  yearsAgo: {
    one: 'pred {count} letom',
    two: 'pred {count} letoma',
    few: 'pred {count} leti',
    other: 'pred {count} leti',
  },
  inYears: {
    one: 'čez {count} leto',
    two: 'čez {count} leti',
    few: 'čez {count} leta',
    other: 'čez {count} let',
  },
  yesterday: 'včeraj',
  tomorrow: 'jutri',
};

export default time;
