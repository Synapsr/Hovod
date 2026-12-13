import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Setări videoclip',
  titleLabel: 'Titlu',
  description: 'Descriere',
  descriptionPlaceholder: 'Adăugați o descriere...',
  publicPage: 'Pagină publică',
  allowDownload: 'Permite descărcarea',
  allowDownloadDesc: 'Permite spectatorilor să descarce fișierul original',
  showTranscript: 'Afișează transcrierea',
  showTranscriptDesc: 'Afișează transcrierea sub player',
  showChapters: 'Afișează capitolele',
  showChaptersDesc: 'Afișează lista de capitole lângă player',
  showComments: 'Afișează comentariile',
  showCommentsDesc: 'Permite spectatorilor să lase comentarii',
};

export default videoSettings;
