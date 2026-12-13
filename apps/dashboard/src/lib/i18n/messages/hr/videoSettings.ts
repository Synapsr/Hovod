import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Postavke videozapisa',
  titleLabel: 'Naslov',
  description: 'Opis',
  descriptionPlaceholder: 'Dodajte opis...',
  publicPage: 'Javna stranica',
  allowDownload: 'Dopusti preuzimanje',
  allowDownloadDesc: 'Dopusti gledateljima preuzimanje izvorne datoteke',
  showTranscript: 'Prikaži transkript',
  showTranscriptDesc: 'Prikaži transkript ispod reproduktora',
  showChapters: 'Prikaži poglavlja',
  showChaptersDesc: 'Prikaži popis poglavlja pokraj reproduktora',
  showComments: 'Prikaži komentare',
  showCommentsDesc: 'Dopusti gledateljima pisanje komentara',
};

export default videoSettings;
