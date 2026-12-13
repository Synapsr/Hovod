import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Ladataan...',
  videoNotFound: 'Videota ei löytynyt',
  chapters: 'Luvut',
  transcript: 'Litterointi',
  search: 'Hae...',
  noResults: 'Ei osumia',
  poweredBy: 'Palvelun tarjoaa',
  by: 'tekijä',
  lightMode: 'Vaihda vaaleaan tilaan',
  darkMode: 'Vaihda tummaan tilaan',
  comments: 'Kommentit',
  addComment: 'Kirjoita kommentti...',
  commentingAt: 'Kommentoidaan kohtaan',
  send: 'Lähetä',
  name: 'Nimi',
  email: 'Sähköposti',
  noComments: 'Ei vielä kommentteja. Ole ensimmäinen!',
  showMore: 'Näytä lisää',
  showLess: 'Näytä vähemmän',
  commentsFailed: 'Kommentteja ei voitu ladata',
  commentFailed: 'Kommenttiasi ei lähetetty',
};

export default watch;
