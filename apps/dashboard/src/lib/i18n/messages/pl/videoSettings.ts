import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Ustawienia filmu',
  titleLabel: 'Tytuł',
  description: 'Opis',
  descriptionPlaceholder: 'Dodaj opis...',
  publicPage: 'Strona publiczna',
  allowDownload: 'Zezwól na pobieranie',
  allowDownloadDesc: 'Pozwól widzom pobrać oryginalny plik',
  showTranscript: 'Pokaż transkrypcję',
  showTranscriptDesc: 'Wyświetlaj transkrypcję pod odtwarzaczem',
  showChapters: 'Pokaż rozdziały',
  showChaptersDesc: 'Wyświetlaj listę rozdziałów obok odtwarzacza',
  showComments: 'Pokaż komentarze',
  showCommentsDesc: 'Pozwól widzom dodawać komentarze',
};

export default videoSettings;
