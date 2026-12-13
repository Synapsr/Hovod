import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Paramètres vidéo',
  titleLabel: 'Titre',
  description: 'Description',
  descriptionPlaceholder: 'Ajouter une description...',
  publicPage: 'Page publique',
  allowDownload: 'Autoriser le téléchargement',
  allowDownloadDesc: 'Permettre aux spectateurs de télécharger le fichier original',
  showTranscript: 'Afficher la transcription',
  showTranscriptDesc: 'Afficher la transcription sous le lecteur',
  showChapters: 'Afficher les chapitres',
  showChaptersDesc: 'Afficher la liste des chapitres à côté du lecteur',
  showComments: 'Afficher les commentaires',
  showCommentsDesc: 'Permettre aux spectateurs de laisser des commentaires',
};

export default videoSettings;
