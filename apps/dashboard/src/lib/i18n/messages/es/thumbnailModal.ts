import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatura',
  description: 'Sube una imagen personalizada o vuelve a la generada automáticamente.',
  custom: 'Personalizada',
  auto: 'Automática',
  none: 'Sin miniatura',
  newBadge: 'Nueva',
  dropHint: 'Suelta una imagen o haz clic para explorar',
  formats: 'JPG, PNG o WebP · máx. 10 MB',
  setThumbnail: 'Establecer como miniatura',
  uploading: 'Subiendo...',
  resetToAuto: 'Restablecer',
  resetting: 'Restableciendo...',
  errorType: 'Formato no admitido — usa JPG, PNG o WebP.',
  errorSize: 'La imagen es demasiado grande (máx. 10 MB).',
  errorUpload: 'No se pudo actualizar la miniatura.',
};

export default thumbnailModal;
