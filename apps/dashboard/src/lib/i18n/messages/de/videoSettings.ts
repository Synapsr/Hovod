import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videoeinstellungen',
  titleLabel: 'Titel',
  description: 'Beschreibung',
  descriptionPlaceholder: 'Beschreibung hinzufügen...',
  publicPage: 'Öffentliche Seite',
  allowDownload: 'Download erlauben',
  allowDownloadDesc: 'Zuschauern das Herunterladen der Originaldatei ermöglichen',
  showTranscript: 'Transkription anzeigen',
  showTranscriptDesc: 'Die Transkription unter dem Player anzeigen',
  showChapters: 'Kapitel anzeigen',
  showChaptersDesc: 'Die Kapitelliste neben dem Player anzeigen',
  showComments: 'Kommentare anzeigen',
  showCommentsDesc: 'Zuschauern erlauben, Kommentare zu hinterlassen',
};

export default videoSettings;
