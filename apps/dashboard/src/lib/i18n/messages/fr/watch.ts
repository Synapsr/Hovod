import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Chargement...',
  videoNotFound: 'Vidéo introuvable',
  chapters: 'Chapitres',
  transcript: 'Transcription',
  search: 'Rechercher...',
  noResults: 'Aucun résultat',
  poweredBy: 'Propulsé par',
  by: 'par',
  lightMode: 'Passer en mode clair',
  darkMode: 'Passer en mode sombre',
  comments: 'Commentaires',
  addComment: 'Ajouter un commentaire...',
  commentingAt: 'Commentaire à',
  send: 'Envoyer',
  name: 'Nom',
  email: 'E-mail',
  noComments: 'Aucun commentaire. Soyez le premier !',
  showMore: 'Voir plus',
  showLess: 'Voir moins',
  commentsFailed: 'Impossible de charger les commentaires',
  commentFailed: 'Votre commentaire n’a pas été envoyé',
};

export default watch;
