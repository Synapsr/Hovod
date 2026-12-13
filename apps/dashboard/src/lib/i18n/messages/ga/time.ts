import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'anois díreach',
  minutesAgo: {
    one: '{count} nóiméad ó shin',
    two: '{count} nóiméad ó shin',
    few: '{count} nóiméad ó shin',
    many: '{count} nóiméad ó shin',
    other: '{count} nóiméad ó shin',
  },
  inMinutes: {
    one: 'i gceann {count} nóiméad',
    two: 'i gceann {count} nóiméad',
    few: 'i gceann {count} nóiméad',
    many: 'i gceann {count} nóiméad',
    other: 'i gceann {count} nóiméad',
  },
  hoursAgo: {
    one: '{count} uair an chloig ó shin',
    two: '{count} uair an chloig ó shin',
    few: '{count} uair an chloig ó shin',
    many: '{count} n-uair an chloig ó shin',
    other: '{count} uair an chloig ó shin',
  },
  inHours: {
    one: 'i gceann {count} uair an chloig',
    two: 'i gceann {count} uair an chloig',
    few: 'i gceann {count} uair an chloig',
    many: 'i gceann {count} n-uair an chloig',
    other: 'i gceann {count} uair an chloig',
  },
  daysAgo: {
    one: '{count} lá ó shin',
    two: '{count} lá ó shin',
    few: '{count} lá ó shin',
    many: '{count} lá ó shin',
    other: '{count} lá ó shin',
  },
  inDays: {
    one: 'i gceann {count} lá',
    two: 'i gceann {count} lá',
    few: 'i gceann {count} lá',
    many: 'i gceann {count} lá',
    other: 'i gceann {count} lá',
  },
  monthsAgo: {
    one: '{count} mhí ó shin',
    two: '{count} mhí ó shin',
    few: '{count} mhí ó shin',
    many: '{count} mí ó shin',
    other: '{count} mí ó shin',
  },
  inMonths: {
    one: 'i gceann {count} mhí',
    two: 'i gceann {count} mhí',
    few: 'i gceann {count} mhí',
    many: 'i gceann {count} mí',
    other: 'i gceann {count} mí',
  },
  yearsAgo: {
    one: '{count} bhliain ó shin',
    two: '{count} bhliain ó shin',
    few: '{count} bliana ó shin',
    many: '{count} mbliana ó shin',
    other: '{count} bliain ó shin',
  },
  inYears: {
    one: 'i gceann {count} bliana',
    two: 'i gceann {count} bhliain',
    few: 'i gceann {count} bliana',
    many: 'i gceann {count} mbliana',
    other: 'i gceann {count} bliain',
  },
  yesterday: 'inné',
  tomorrow: 'amárach',
};

export default time;
