import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Video-instellingen',
  titleLabel: 'Titel',
  description: 'Beschrijving',
  descriptionPlaceholder: 'Voeg een beschrijving toe...',
  publicPage: 'Openbare pagina',
  allowDownload: 'Downloaden toestaan',
  allowDownloadDesc: 'Kijkers het originele bestand laten downloaden',
  showTranscript: 'Transcript tonen',
  showTranscriptDesc: 'Het transcript onder de speler tonen',
  showChapters: 'Hoofdstukken tonen',
  showChaptersDesc: 'De hoofdstukkenlijst naast de speler tonen',
  showComments: 'Reacties tonen',
  showCommentsDesc: 'Kijkers reacties laten plaatsen',
};

export default videoSettings;
