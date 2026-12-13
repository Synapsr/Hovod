import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Wczytywanie...',
  videoNotFound: 'Nie znaleziono filmu',
  chapters: 'Rozdziały',
  transcript: 'Transkrypcja',
  search: 'Szukaj...',
  noResults: 'Brak wyników',
  poweredBy: 'Obsługiwane przez',
  by: 'od',
  lightMode: 'Przełącz na tryb jasny',
  darkMode: 'Przełącz na tryb ciemny',
  comments: 'Komentarze',
  addComment: 'Dodaj komentarz...',
  commentingAt: 'Komentarz w',
  send: 'Wyślij',
  name: 'Imię',
  email: 'E-mail',
  noComments: 'Brak komentarzy. Dodaj pierwszy!',
  showMore: 'Pokaż więcej',
  showLess: 'Pokaż mniej',
  commentsFailed: 'Nie udało się wczytać komentarzy',
  commentFailed: 'Nie udało się wysłać komentarza',
};

export default watch;
