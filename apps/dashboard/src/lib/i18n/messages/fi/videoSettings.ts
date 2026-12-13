import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videon asetukset',
  titleLabel: 'Otsikko',
  description: 'Kuvaus',
  descriptionPlaceholder: 'Lisää kuvaus...',
  publicPage: 'Julkinen sivu',
  allowDownload: 'Salli lataus',
  allowDownloadDesc: 'Anna katsojien ladata alkuperäinen tiedosto',
  showTranscript: 'Näytä litterointi',
  showTranscriptDesc: 'Näytä litterointi soittimen alla',
  showChapters: 'Näytä luvut',
  showChaptersDesc: 'Näytä lukuluettelo soittimen vieressä',
  showComments: 'Näytä kommentit',
  showCommentsDesc: 'Anna katsojien kommentoida',
};

export default videoSettings;
