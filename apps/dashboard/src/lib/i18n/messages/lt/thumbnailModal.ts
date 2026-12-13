import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatiūra',
  description: 'Įkelkite savo vaizdą arba grąžinkite automatiškai sukurtą kadrą.',
  custom: 'Pasirinktinė',
  auto: 'Sukurta automatiškai',
  none: 'Miniatiūros dar nėra',
  newBadge: 'Nauja',
  dropHint: 'Vilkite vaizdą čia arba spustelėkite ir pasirinkite',
  formats: 'JPG, PNG arba WebP · iki 10 MB',
  setThumbnail: 'Nustatyti kaip miniatiūrą',
  resetToAuto: 'Grąžinti automatinę',
  errorType: 'Formatas nepalaikomas. Naudokite JPG, PNG arba WebP.',
  errorSize: 'Vaizdas per didelis (iki 10 MB).',
  errorUpload: 'Nepavyko atnaujinti miniatiūros.',
};

export default thumbnailModal;
