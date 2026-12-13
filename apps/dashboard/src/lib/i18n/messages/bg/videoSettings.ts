import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Настройки на видеоклипа',
  titleLabel: 'Заглавие',
  description: 'Описание',
  descriptionPlaceholder: 'Добавете описание...',
  publicPage: 'Публична страница',
  allowDownload: 'Разрешаване на изтегляне',
  allowDownloadDesc: 'Позволява на зрителите да изтеглят оригиналния файл',
  showTranscript: 'Показване на транскрипцията',
  showTranscriptDesc: 'Показва транскрипцията под плейъра',
  showChapters: 'Показване на главите',
  showChaptersDesc: 'Показва списъка с глави до плейъра',
  showComments: 'Показване на коментарите',
  showCommentsDesc: 'Позволява на зрителите да оставят коментари',
};

export default videoSettings;
