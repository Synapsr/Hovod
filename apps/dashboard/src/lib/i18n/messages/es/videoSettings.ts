import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Configuración del video',
  titleLabel: 'Título',
  description: 'Descripción',
  descriptionPlaceholder: 'Agregar una descripción...',
  publicPage: 'Página pública',
  allowDownload: 'Permitir descarga',
  allowDownloadDesc: 'Permitir a los espectadores descargar el archivo original',
  showTranscript: 'Mostrar transcripción',
  showTranscriptDesc: 'Mostrar la transcripción debajo del reproductor',
  showChapters: 'Mostrar capítulos',
  showChaptersDesc: 'Mostrar la lista de capítulos junto al reproductor',
  showComments: 'Mostrar comentarios',
  showCommentsDesc: 'Permitir a los espectadores dejar comentarios',
};

export default videoSettings;
