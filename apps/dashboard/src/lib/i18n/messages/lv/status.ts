import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Izveidots',
  uploaded: 'Augšupielādēts',
  queued: 'Rindā',
  processing: 'Apstrādē',
  ready: 'Gatavs',
  error: 'Kļūda',
  deleted: 'Dzēsts',
};

export default status;
