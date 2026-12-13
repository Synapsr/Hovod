import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Vaizdo įrašo nustatymai',
  titleLabel: 'Pavadinimas',
  description: 'Aprašas',
  descriptionPlaceholder: 'Pridėti aprašą...',
  publicPage: 'Viešas puslapis',
  allowDownload: 'Leisti atsisiųsti',
  allowDownloadDesc: 'Leisti žiūrovams atsisiųsti pradinį failą',
  showTranscript: 'Rodyti išklotinę',
  showTranscriptDesc: 'Rodyti išklotinę po leistuvu',
  showChapters: 'Rodyti skyrius',
  showChaptersDesc: 'Rodyti skyrių sąrašą šalia leistuvo',
  showComments: 'Rodyti komentarus',
  showCommentsDesc: 'Leisti žiūrovams komentuoti',
};

export default videoSettings;
