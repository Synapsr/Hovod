import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'proprio ora',
  minutesAgo: {
    one: '{count} minuto fa',
    other: '{count} minuti fa',
  },
  inMinutes: {
    one: 'tra {count} minuto',
    other: 'tra {count} minuti',
  },
  hoursAgo: {
    one: '{count} ora fa',
    other: '{count} ore fa',
  },
  inHours: {
    one: 'tra {count} ora',
    other: 'tra {count} ore',
  },
  daysAgo: {
    one: '{count} giorno fa',
    other: '{count} giorni fa',
  },
  inDays: {
    one: 'tra {count} giorno',
    other: 'tra {count} giorni',
  },
  monthsAgo: {
    one: '{count} mese fa',
    other: '{count} mesi fa',
  },
  inMonths: {
    one: 'tra {count} mese',
    other: 'tra {count} mesi',
  },
  yearsAgo: {
    one: '{count} anno fa',
    other: '{count} anni fa',
  },
  inYears: {
    one: 'tra {count} anno',
    other: 'tra {count} anni',
  },
  yesterday: 'ieri',
  tomorrow: 'domani',
};

export default time;
