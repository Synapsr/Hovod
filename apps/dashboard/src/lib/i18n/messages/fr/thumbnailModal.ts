import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniature',
  description: 'Importez une image personnalisée ou revenez à l’image générée automatiquement.',
  custom: 'Personnalisée',
  auto: 'Générée auto',
  none: 'Aucune miniature',
  newBadge: 'Nouvelle',
  dropHint: 'Déposez une image ou cliquez pour parcourir',
  formats: 'JPG, PNG ou WebP · 10 Mo max',
  setThumbnail: 'Définir comme miniature',
  uploading: 'Envoi...',
  resetToAuto: 'Réinitialiser',
  resetting: 'Réinitialisation...',
  errorType: 'Format non supporté — utilisez JPG, PNG ou WebP.',
  errorSize: 'Image trop volumineuse (10 Mo max).',
  errorUpload: 'Échec de la mise à jour de la miniature.',
};

export default thumbnailModal;
