import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Nastavenia videa',
  titleLabel: 'Názov',
  description: 'Popis',
  descriptionPlaceholder: 'Pridať popis...',
  publicPage: 'Verejná stránka',
  allowDownload: 'Povoliť stiahnutie',
  allowDownloadDesc: 'Umožniť divákom stiahnuť pôvodný súbor',
  showTranscript: 'Zobraziť prepis',
  showTranscriptDesc: 'Zobraziť prepis pod prehrávačom',
  showChapters: 'Zobraziť kapitoly',
  showChaptersDesc: 'Zobraziť zoznam kapitol vedľa prehrávača',
  showComments: 'Zobraziť komentáre',
  showCommentsDesc: 'Umožniť divákom písať komentáre',
};

export default videoSettings;
