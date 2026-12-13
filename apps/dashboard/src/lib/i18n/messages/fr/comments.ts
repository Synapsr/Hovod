import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Commentaires',
  count: {
    one: '{count} commentaire',
    other: '{count} commentaires',
  },
  sort: 'Trier les commentaires',
  sortNewest: 'Plus récents d’abord',
  sortOldest: 'Plus anciens d’abord',
  sortTimeline: 'Selon le moment de la vidéo',
  placeholder: 'Ajouter un commentaire…',
  send: 'Envoyer le commentaire',
  attachTime: 'Joindre le moment {time}',
  detachTime: 'Retirer le moment {time}',
  seekTo: 'Lire à partir de {time}',
  commentingAs: 'Vous commentez en tant que {name}',
  changeIdentity: 'Modifier',
  empty: 'Aucun commentaire pour l’instant',
  emptyHint: 'Lancez la discussion. Votre commentaire peut renvoyer à un moment de la vidéo.',
  loadFailed: 'Impossible de charger les commentaires',
  sendFailed: 'Votre commentaire n’a pas été envoyé. Votre texte est conservé.',
  sent: 'Commentaire publié',
  shortcutHint: 'Ctrl + Entrée pour envoyer',
  name: 'Nom',
  email: 'E-mail',
  invalidEmail: 'Saisissez une adresse e-mail valide.',
  markers: {
    one: '{count} commentaire ici',
    other: '{count} commentaires ici',
  },
  subset: {
    one: 'Affichage des {shown} derniers commentaires sur {count}. Le tri s’applique à ceux-ci.',
    other: 'Affichage des {shown} derniers commentaires sur {count}. Le tri s’applique à ceux-ci.',
  },
};

export default comments;
