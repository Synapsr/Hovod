import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Criado',
  uploaded: 'Enviado',
  queued: 'Em fila',
  processing: 'Em processamento',
  ready: 'Pronto',
  error: 'Erro',
  deleted: 'Eliminado',
};

export default status;
