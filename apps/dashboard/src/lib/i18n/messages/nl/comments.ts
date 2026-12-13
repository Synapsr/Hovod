import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Reacties',
  count_one: '{count} reactie',
  count_other: '{count} reacties',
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
  markers_one: '{count} reactie hier',
  markers_other: '{count} reacties hier',
  subset: 'De laatste {shown} van {total} reacties worden getoond. Sorteren geldt voor deze.',
};

export default comments;
