import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatura',
  description: "Carica un'immagine personalizzata o torna al fotogramma generato automaticamente.",
  custom: 'Personalizzata',
  auto: 'Generata automaticamente',
  none: 'Ancora nessuna miniatura',
  newBadge: 'Nuova',
  dropHint: "Trascina un'immagine o fai clic per sfogliare",
  formats: 'JPG, PNG o WebP · max 10 MB',
  setThumbnail: 'Imposta come miniatura',
  resetToAuto: 'Ripristina automatica',
  errorType: 'Formato non supportato: usa JPG, PNG o WebP.',
  errorSize: "L'immagine è troppo grande (max 10 MB).",
  errorUpload: 'Impossibile aggiornare la miniatura.',
};

export default thumbnailModal;
