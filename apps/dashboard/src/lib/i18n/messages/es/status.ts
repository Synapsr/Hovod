import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Creado',
  uploaded: 'Subido',
  queued: 'En cola',
  processing: 'Procesando',
  ready: 'Listo',
  error: 'Error',
  deleted: 'Eliminado',
};

export default status;
