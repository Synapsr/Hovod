import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatura',
  description: 'Envie uma imagem personalizada ou volte ao fotograma gerado automaticamente.',
  custom: 'Personalizada',
  auto: 'Gerada automaticamente',
  none: 'Ainda não há miniatura',
  newBadge: 'Nova',
  dropHint: 'Largue uma imagem ou clique para procurar',
  formats: 'JPG, PNG ou WebP · máx. 10 MB',
  setThumbnail: 'Definir como miniatura',
  resetToAuto: 'Repor automática',
  errorType: 'Formato não suportado: use JPG, PNG ou WebP.',
  errorSize: 'A imagem é demasiado grande (máx. 10 MB).',
  errorUpload: 'Não foi possível atualizar a miniatura.',
};

export default thumbnailModal;
