import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'ką tik',
  minutesAgo: {
    one: 'prieš {count} minutę',
    few: 'prieš {count} minutes',
    other: 'prieš {count} minučių',
  },
  inMinutes: {
    one: 'po {count} minutės',
    few: 'po {count} minučių',
    other: 'po {count} minučių',
  },
  hoursAgo: {
    one: 'prieš {count} valandą',
    few: 'prieš {count} valandas',
    other: 'prieš {count} valandų',
  },
  inHours: {
    one: 'po {count} valandos',
    few: 'po {count} valandų',
    other: 'po {count} valandų',
  },
  daysAgo: {
    one: 'prieš {count} dieną',
    few: 'prieš {count} dienas',
    other: 'prieš {count} dienų',
  },
  inDays: {
    one: 'po {count} dienos',
    few: 'po {count} dienų',
    other: 'po {count} dienų',
  },
  monthsAgo: {
    one: 'prieš {count} mėnesį',
    few: 'prieš {count} mėnesius',
    other: 'prieš {count} mėnesių',
  },
  inMonths: {
    one: 'po {count} mėnesio',
    few: 'po {count} mėnesių',
    other: 'po {count} mėnesių',
  },
  yearsAgo: {
    one: 'prieš {count} metus',
    few: 'prieš {count} metus',
    other: 'prieš {count} metų',
  },
  inYears: {
    one: 'po {count} metų',
    few: 'po {count} metų',
    other: 'po {count} metų',
  },
  yesterday: 'vakar',
  tomorrow: 'rytoj',
};

export default time;
