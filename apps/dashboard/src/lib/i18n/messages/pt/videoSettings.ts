import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Definições do vídeo',
  titleLabel: 'Título',
  description: 'Descrição',
  descriptionPlaceholder: 'Adicionar uma descrição...',
  publicPage: 'Página pública',
  allowDownload: 'Permitir transferência',
  allowDownloadDesc: 'Permitir que os espectadores transfiram o ficheiro original',
  showTranscript: 'Mostrar transcrição',
  showTranscriptDesc: 'Mostrar a transcrição por baixo do leitor',
  showChapters: 'Mostrar capítulos',
  showChaptersDesc: 'Mostrar a lista de capítulos ao lado do leitor',
  showComments: 'Mostrar comentários',
  showCommentsDesc: 'Permitir que os espectadores deixem comentários',
};

export default videoSettings;
