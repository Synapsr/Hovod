import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'tikko',
  minutesAgo: {
    zero: 'pirms {count} minūtēm',
    one: 'pirms {count} minūtes',
    other: 'pirms {count} minūtēm',
  },
  inMinutes: {
    zero: 'pēc {count} minūtēm',
    one: 'pēc {count} minūtes',
    other: 'pēc {count} minūtēm',
  },
  hoursAgo: {
    zero: 'pirms {count} stundām',
    one: 'pirms {count} stundas',
    other: 'pirms {count} stundām',
  },
  inHours: {
    zero: 'pēc {count} stundām',
    one: 'pēc {count} stundas',
    other: 'pēc {count} stundām',
  },
  daysAgo: {
    zero: 'pirms {count} dienām',
    one: 'pirms {count} dienas',
    other: 'pirms {count} dienām',
  },
  inDays: {
    zero: 'pēc {count} dienām',
    one: 'pēc {count} dienas',
    other: 'pēc {count} dienām',
  },
  monthsAgo: {
    zero: 'pirms {count} mēnešiem',
    one: 'pirms {count} mēneša',
    other: 'pirms {count} mēnešiem',
  },
  inMonths: {
    zero: 'pēc {count} mēnešiem',
    one: 'pēc {count} mēneša',
    other: 'pēc {count} mēnešiem',
  },
  yearsAgo: {
    zero: 'pirms {count} gadiem',
    one: 'pirms {count} gada',
    other: 'pirms {count} gadiem',
  },
  inYears: {
    zero: 'pēc {count} gadiem',
    one: 'pēc {count} gada',
    other: 'pēc {count} gadiem',
  },
  yesterday: 'vakar',
  tomorrow: 'rīt',
};

export default time;
