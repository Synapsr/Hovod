import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Načítání...',
  videoNotFound: 'Video nenalezeno',
  chapters: 'Kapitoly',
  transcript: 'Přepis',
  search: 'Hledat...',
  noResults: 'Nenalezeny žádné shody',
  poweredBy: 'Běží na',
  by: 'od',
  lightMode: 'Přepnout na světlý režim',
  darkMode: 'Přepnout na tmavý režim',
  comments: 'Komentáře',
  addComment: 'Přidat komentář...',
  commentingAt: 'Komentář v čase',
  send: 'Odeslat',
  name: 'Jméno',
  email: 'E-mail',
  noComments: 'Zatím žádné komentáře. Buďte první!',
  showMore: 'Zobrazit více',
  showLess: 'Zobrazit méně',
  commentsFailed: 'Komentáře se nepodařilo načíst',
  commentFailed: 'Váš komentář nebyl odeslán',
};

export default watch;
