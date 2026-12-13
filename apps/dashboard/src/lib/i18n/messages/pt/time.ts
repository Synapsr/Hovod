import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'agora mesmo',
  minutesAgo: {
    one: 'há {count} minuto',
    other: 'há {count} minutos',
  },
  inMinutes: {
    one: 'em {count} minuto',
    other: 'em {count} minutos',
  },
  hoursAgo: {
    one: 'há {count} hora',
    other: 'há {count} horas',
  },
  inHours: {
    one: 'em {count} hora',
    other: 'em {count} horas',
  },
  daysAgo: {
    one: 'há {count} dia',
    other: 'há {count} dias',
  },
  inDays: {
    one: 'em {count} dia',
    other: 'em {count} dias',
  },
  monthsAgo: {
    one: 'há {count} mês',
    other: 'há {count} meses',
  },
  inMonths: {
    one: 'em {count} mês',
    other: 'em {count} meses',
  },
  yearsAgo: {
    one: 'há {count} ano',
    other: 'há {count} anos',
  },
  inYears: {
    one: 'em {count} ano',
    other: 'em {count} anos',
  },
  yesterday: 'ontem',
  tomorrow: 'amanhã',
};

export default time;
