import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'právě teď',
  minutesAgo: {
    one: 'před {count} minutou',
    few: 'před {count} minutami',
    other: 'před {count} minutami',
  },
  inMinutes: {
    one: 'za {count} minutu',
    few: 'za {count} minuty',
    other: 'za {count} minut',
  },
  hoursAgo: {
    one: 'před {count} hodinou',
    few: 'před {count} hodinami',
    other: 'před {count} hodinami',
  },
  inHours: {
    one: 'za {count} hodinu',
    few: 'za {count} hodiny',
    other: 'za {count} hodin',
  },
  daysAgo: {
    one: 'před {count} dnem',
    few: 'před {count} dny',
    other: 'před {count} dny',
  },
  inDays: {
    one: 'za {count} den',
    few: 'za {count} dny',
    other: 'za {count} dní',
  },
  monthsAgo: {
    one: 'před {count} měsícem',
    few: 'před {count} měsíci',
    other: 'před {count} měsíci',
  },
  inMonths: {
    one: 'za {count} měsíc',
    few: 'za {count} měsíce',
    other: 'za {count} měsíců',
  },
  yearsAgo: {
    one: 'před {count} rokem',
    few: 'před {count} lety',
    other: 'před {count} lety',
  },
  inYears: {
    one: 'za {count} rok',
    few: 'za {count} roky',
    other: 'za {count} let',
  },
  yesterday: 'včera',
  tomorrow: 'zítra',
};

export default time;
