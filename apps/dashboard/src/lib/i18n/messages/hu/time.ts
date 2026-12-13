import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'épp most',
  minutesAgo: {
    one: '{count} perccel ezelőtt',
    other: '{count} perccel ezelőtt',
  },
  inMinutes: {
    one: '{count} perc múlva',
    other: '{count} perc múlva',
  },
  hoursAgo: {
    one: '{count} órával ezelőtt',
    other: '{count} órával ezelőtt',
  },
  inHours: {
    one: '{count} óra múlva',
    other: '{count} óra múlva',
  },
  daysAgo: {
    one: '{count} nappal ezelőtt',
    other: '{count} nappal ezelőtt',
  },
  inDays: {
    one: '{count} nap múlva',
    other: '{count} nap múlva',
  },
  monthsAgo: {
    one: '{count} hónappal ezelőtt',
    other: '{count} hónappal ezelőtt',
  },
  inMonths: {
    one: '{count} hónap múlva',
    other: '{count} hónap múlva',
  },
  yearsAgo: {
    one: '{count} évvel ezelőtt',
    other: '{count} évvel ezelőtt',
  },
  inYears: {
    one: '{count} év múlva',
    other: '{count} év múlva',
  },
  yesterday: 'tegnap',
  tomorrow: 'holnap',
};

export default time;
