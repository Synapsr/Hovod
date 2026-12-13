import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'upravo sada',
  minutesAgo: {
    one: 'prije {count} minutu',
    few: 'prije {count} minute',
    other: 'prije {count} minuta',
  },
  inMinutes: {
    one: 'za {count} minutu',
    few: 'za {count} minute',
    other: 'za {count} minuta',
  },
  hoursAgo: {
    one: 'prije {count} sat',
    few: 'prije {count} sata',
    other: 'prije {count} sati',
  },
  inHours: {
    one: 'za {count} sat',
    few: 'za {count} sata',
    other: 'za {count} sati',
  },
  daysAgo: {
    one: 'prije {count} dan',
    few: 'prije {count} dana',
    other: 'prije {count} dana',
  },
  inDays: {
    one: 'za {count} dan',
    few: 'za {count} dana',
    other: 'za {count} dana',
  },
  monthsAgo: {
    one: 'prije {count} mjesec',
    few: 'prije {count} mjeseca',
    other: 'prije {count} mjeseci',
  },
  inMonths: {
    one: 'za {count} mjesec',
    few: 'za {count} mjeseca',
    other: 'za {count} mjeseci',
  },
  yearsAgo: {
    one: 'prije {count} godinu',
    few: 'prije {count} godine',
    other: 'prije {count} godina',
  },
  inYears: {
    one: 'za {count} godinu',
    few: 'za {count} godine',
    other: 'za {count} godina',
  },
  yesterday: 'jučer',
  tomorrow: 'sutra',
};

export default time;
