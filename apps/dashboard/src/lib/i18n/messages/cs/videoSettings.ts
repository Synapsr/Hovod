import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Nastavení videa',
  titleLabel: 'Název',
  description: 'Popis',
  descriptionPlaceholder: 'Přidat popis...',
  publicPage: 'Veřejná stránka',
  allowDownload: 'Povolit stažení',
  allowDownloadDesc: 'Umožnit divákům stáhnout původní soubor',
  showTranscript: 'Zobrazit přepis',
  showTranscriptDesc: 'Zobrazit přepis pod přehrávačem',
  showChapters: 'Zobrazit kapitoly',
  showChaptersDesc: 'Zobrazit seznam kapitol vedle přehrávače',
  showComments: 'Zobrazit komentáře',
  showCommentsDesc: 'Umožnit divákům psát komentáře',
};

export default videoSettings;
