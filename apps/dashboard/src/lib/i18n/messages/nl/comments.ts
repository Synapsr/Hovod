import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Reacties',
  count: {
    one: '{count} reactie',
    other: '{count} reacties',
  },
  sort: 'Reacties sorteren',
  sortNewest: 'Nieuwste eerst',
  sortOldest: 'Oudste eerst',
  sortTimeline: 'Op tijd in de video',
  placeholder: 'Voeg een reactie toe…',
  send: 'Reactie versturen',
  attachTime: 'Tijdstip {time} toevoegen',
  detachTime: 'Tijdstip {time} verwijderen',
  seekTo: 'Afspelen vanaf {time}',
  commentingAs: 'Je reageert als {name}',
  changeIdentity: 'Wijzigen',
  empty: 'Nog geen reacties',
  emptyHint: 'Begin het gesprek. Je reactie kan naar een moment in de video verwijzen.',
  loadFailed: 'Reacties konden niet worden geladen',
  sendFailed: 'Je reactie is niet verstuurd. Je tekst staat er nog.',
  sent: 'Reactie geplaatst',
  shortcutHint: 'Ctrl + Enter om te versturen',
  name: 'Naam',
  email: 'E-mail',
  invalidEmail: 'Voer een geldig e-mailadres in.',
  markers: {
    one: '{count} reactie hier',
    other: '{count} reacties hier',
  },
  subset: {
    one: 'De laatste {shown} van {count} reacties worden getoond. Sorteren geldt voor deze.',
    other: 'De laatste {shown} van {count} reacties worden getoond. Sorteren geldt voor deze.',
  },
};

export default comments;
