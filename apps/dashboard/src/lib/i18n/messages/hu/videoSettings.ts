import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videóbeállítások',
  titleLabel: 'Cím',
  description: 'Leírás',
  descriptionPlaceholder: 'Leírás hozzáadása...',
  publicPage: 'Nyilvános oldal',
  allowDownload: 'Letöltés engedélyezése',
  allowDownloadDesc: 'A nézők letölthetik az eredeti fájlt',
  showTranscript: 'Átirat megjelenítése',
  showTranscriptDesc: 'Átirat a lejátszó alatt',
  showChapters: 'Fejezetek megjelenítése',
  showChaptersDesc: 'Fejezetlista a lejátszó mellett',
  showComments: 'Hozzászólások megjelenítése',
  showCommentsDesc: 'A nézők hozzászólhatnak',
};

export default videoSettings;
