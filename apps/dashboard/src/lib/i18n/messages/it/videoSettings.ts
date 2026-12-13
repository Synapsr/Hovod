import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Impostazioni del video',
  titleLabel: 'Titolo',
  description: 'Descrizione',
  descriptionPlaceholder: 'Aggiungi una descrizione...',
  publicPage: 'Pagina pubblica',
  allowDownload: 'Consenti il download',
  allowDownloadDesc: 'Permetti agli spettatori di scaricare il file originale',
  showTranscript: 'Mostra trascrizione',
  showTranscriptDesc: 'Mostra la trascrizione sotto il player',
  showChapters: 'Mostra capitoli',
  showChaptersDesc: "Mostra l'elenco dei capitoli accanto al player",
  showComments: 'Mostra commenti',
  showCommentsDesc: 'Permetti agli spettatori di lasciare commenti',
};

export default videoSettings;
