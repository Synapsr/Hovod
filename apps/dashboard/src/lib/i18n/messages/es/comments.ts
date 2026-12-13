import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Comentarios',
  count: {
    one: '{count} comentario',
    other: '{count} comentarios',
  },
  sort: 'Ordenar comentarios',
  sortNewest: 'Más recientes primero',
  sortOldest: 'Más antiguos primero',
  sortTimeline: 'Según el momento del vídeo',
  placeholder: 'Añadir un comentario…',
  send: 'Enviar comentario',
  attachTime: 'Adjuntar el momento {time}',
  detachTime: 'Quitar el momento {time}',
  seekTo: 'Reproducir desde {time}',
  commentingAs: 'Comentas como {name}',
  changeIdentity: 'Cambiar',
  empty: 'Todavía no hay comentarios',
  emptyHint: 'Inicia la conversación. Tu comentario puede señalar un momento del vídeo.',
  loadFailed: 'No se pudieron cargar los comentarios',
  sendFailed: 'Tu comentario no se envió. Tu texto sigue aquí.',
  sent: 'Comentario publicado',
  shortcutHint: 'Ctrl + Intro para enviar',
  name: 'Nombre',
  email: 'Correo electrónico',
  invalidEmail: 'Introduce un correo electrónico válido.',
  markers: {
    one: '{count} comentario aquí',
    other: '{count} comentarios aquí',
  },
  subset: {
    one: 'Se muestran los {shown} comentarios más recientes de {count}. El orden se aplica a estos.',
    other: 'Se muestran los {shown} comentarios más recientes de {count}. El orden se aplica a estos.',
  },
};

export default comments;
