import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'akkurat nå',
  minutesAgo: {
    one: 'for {count} minutt siden',
    other: 'for {count} minutter siden',
  },
  inMinutes: {
    one: 'om {count} minutt',
    other: 'om {count} minutter',
  },
  hoursAgo: {
    one: 'for {count} time siden',
    other: 'for {count} timer siden',
  },
  inHours: {
    one: 'om {count} time',
    other: 'om {count} timer',
  },
  daysAgo: {
    one: 'for {count} døgn siden',
    other: 'for {count} døgn siden',
  },
  inDays: {
    one: 'om {count} døgn',
    other: 'om {count} døgn',
  },
  monthsAgo: {
    one: 'for {count} måned siden',
    other: 'for {count} måneder siden',
  },
  inMonths: {
    one: 'om {count} måned',
    other: 'om {count} måneder',
  },
  yearsAgo: {
    one: 'for {count} år siden',
    other: 'for {count} år siden',
  },
  inYears: {
    one: 'om {count} år',
    other: 'om {count} år',
  },
  yesterday: 'i går',
  tomorrow: 'i morgen',
};

export default time;
