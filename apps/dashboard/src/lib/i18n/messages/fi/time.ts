import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'juuri nyt',
  minutesAgo: {
    one: '{count} minuutti sitten',
    other: '{count} minuuttia sitten',
  },
  inMinutes: {
    one: '{count} minuutin päästä',
    other: '{count} minuutin päästä',
  },
  hoursAgo: {
    one: '{count} tunti sitten',
    other: '{count} tuntia sitten',
  },
  inHours: {
    one: '{count} tunnin päästä',
    other: '{count} tunnin päästä',
  },
  daysAgo: {
    one: '{count} päivä sitten',
    other: '{count} päivää sitten',
  },
  inDays: {
    one: '{count} päivän päästä',
    other: '{count} päivän päästä',
  },
  monthsAgo: {
    one: '{count} kuukausi sitten',
    other: '{count} kuukautta sitten',
  },
  inMonths: {
    one: '{count} kuukauden päästä',
    other: '{count} kuukauden päästä',
  },
  yearsAgo: {
    one: '{count} vuosi sitten',
    other: '{count} vuotta sitten',
  },
  inYears: {
    one: '{count} vuoden päästä',
    other: '{count} vuoden päästä',
  },
  yesterday: 'eilen',
  tomorrow: 'huomenna',
};

export default time;
