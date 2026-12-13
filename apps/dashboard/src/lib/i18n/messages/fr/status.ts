import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Créé',
  uploaded: 'Importé',
  queued: 'En file',
  processing: 'En cours',
  ready: 'Prêt',
  error: 'Erreur',
  deleted: 'Supprimé',
};

export default status;
