import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Nastavitve videoposnetka',
  titleLabel: 'Naslov',
  description: 'Opis',
  descriptionPlaceholder: 'Dodajte opis...',
  publicPage: 'Javna stran',
  allowDownload: 'Dovoli prenos',
  allowDownloadDesc: 'Dovoli gledalcem prenos izvirne datoteke',
  showTranscript: 'Prikaži prepis',
  showTranscriptDesc: 'Prikaži prepis pod predvajalnikom',
  showChapters: 'Prikaži poglavja',
  showChaptersDesc: 'Prikaži seznam poglavij ob predvajalniku',
  showComments: 'Prikaži komentarje',
  showCommentsDesc: 'Dovoli gledalcem dodajanje komentarjev',
};

export default videoSettings;
