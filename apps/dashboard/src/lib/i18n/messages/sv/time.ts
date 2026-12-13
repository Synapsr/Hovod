import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'nyss',
  minutesAgo: {
    one: 'för {count} minut sedan',
    other: 'för {count} minuter sedan',
  },
  inMinutes: {
    one: 'om {count} minut',
    other: 'om {count} minuter',
  },
  hoursAgo: {
    one: 'för {count} timme sedan',
    other: 'för {count} timmar sedan',
  },
  inHours: {
    one: 'om {count} timme',
    other: 'om {count} timmar',
  },
  daysAgo: {
    one: 'för {count} dag sedan',
    other: 'för {count} dagar sedan',
  },
  inDays: {
    one: 'om {count} dag',
    other: 'om {count} dagar',
  },
  monthsAgo: {
    one: 'för {count} månad sedan',
    other: 'för {count} månader sedan',
  },
  inMonths: {
    one: 'om {count} månad',
    other: 'om {count} månader',
  },
  yearsAgo: {
    one: 'för {count} år sedan',
    other: 'för {count} år sedan',
  },
  inYears: {
    one: 'om {count} år',
    other: 'om {count} år',
  },
  yesterday: 'i går',
  tomorrow: 'i morgon',
};

export default time;
