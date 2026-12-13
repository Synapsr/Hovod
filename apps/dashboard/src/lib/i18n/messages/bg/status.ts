import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Създаден',
  uploaded: 'Качен',
  queued: 'На опашка',
  processing: 'Обработва се',
  ready: 'Готов',
  error: 'Грешка',
  deleted: 'Изтрит',
};

export default status;
