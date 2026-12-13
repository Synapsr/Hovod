import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'A carregar...',
  videoNotFound: 'Vídeo não encontrado',
  chapters: 'Capítulos',
  transcript: 'Transcrição',
  search: 'Pesquisar...',
  noResults: 'Sem resultados',
  poweredBy: 'Com tecnologia',
  by: 'por',
  lightMode: 'Mudar para o modo claro',
  darkMode: 'Mudar para o modo escuro',
  comments: 'Comentários',
  addComment: 'Adicionar um comentário...',
  commentingAt: 'A comentar em',
  send: 'Enviar',
  name: 'Nome',
  email: 'Email',
  noComments: 'Ainda não há comentários. Seja o primeiro!',
  showMore: 'Mostrar mais',
  showLess: 'Mostrar menos',
  commentsFailed: 'Não foi possível carregar os comentários',
  commentFailed: 'O seu comentário não foi enviado',
};

export default watch;
