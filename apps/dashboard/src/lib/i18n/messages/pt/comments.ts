import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Comentários',
  count: {
    one: '{count} comentário',
    other: '{count} comentários',
  },
  sort: 'Ordenar comentários',
  sortNewest: 'Mais recentes primeiro',
  sortOldest: 'Mais antigos primeiro',
  sortTimeline: 'Pelo tempo do vídeo',
  placeholder: 'Adicionar um comentário…',
  send: 'Enviar comentário',
  attachTime: 'Associar ao momento {time}',
  detachTime: 'Remover o momento {time}',
  seekTo: 'Reproduzir a partir de {time}',
  commentingAs: 'A comentar como {name}',
  changeIdentity: 'Alterar',
  empty: 'Ainda não há comentários',
  emptyHint: 'Comece a conversa. O seu comentário pode apontar para um momento do vídeo.',
  loadFailed: 'Não foi possível carregar os comentários',
  sendFailed: 'O seu comentário não foi enviado. O texto continua aqui.',
  sent: 'Comentário publicado',
  shortcutHint: 'Ctrl + Enter para enviar',
  name: 'Nome',
  email: 'Email',
  invalidEmail: 'Introduza um endereço de email válido.',
  markers: {
    one: '{count} comentário aqui',
    other: '{count} comentários aqui',
  },
  subset: {
    one: 'A mostrar os {shown} comentários mais recentes de {count}. A ordenação aplica-se a estes.',
    other: 'A mostrar os {shown} comentários mais recentes de {count}. A ordenação aplica-se a estes.',
  },
};

export default comments;
