import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatuur',
  description: 'Upload een eigen afbeelding of ga terug naar het automatisch gegenereerde beeld.',
  custom: 'Eigen',
  auto: 'Automatisch gegenereerd',
  none: 'Nog geen miniatuur',
  newBadge: 'Nieuw',
  dropHint: 'Sleep een afbeelding hierheen of klik om te bladeren',
  formats: 'JPG, PNG of WebP · max. 10 MB',
  setThumbnail: 'Als miniatuur instellen',
  resetToAuto: 'Terug naar automatisch',
  errorType: 'Niet-ondersteund formaat: gebruik JPG, PNG of WebP.',
  errorSize: 'De afbeelding is te groot (max. 10 MB).',
  errorUpload: 'De miniatuur kon niet worden bijgewerkt.',
};

export default thumbnailModal;
