import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Laden...',
  videoNotFound: 'Video niet gevonden',
  chapters: 'Hoofdstukken',
  transcript: 'Transcript',
  search: 'Zoeken...',
  noResults: 'Geen resultaten gevonden',
  poweredBy: 'Mogelijk gemaakt door',
  by: 'door',
  lightMode: 'Naar lichte modus',
  darkMode: 'Naar donkere modus',
  comments: 'Reacties',
  addComment: 'Voeg een reactie toe...',
  commentingAt: 'Reactie op',
  send: 'Versturen',
  name: 'Naam',
  email: 'E-mail',
  noComments: 'Nog geen reacties. Wees de eerste!',
  showMore: 'Meer tonen',
  showLess: 'Minder tonen',
  commentsFailed: 'Reacties konden niet worden geladen',
  commentFailed: 'Je reactie is niet verstuurd',
};

export default watch;
