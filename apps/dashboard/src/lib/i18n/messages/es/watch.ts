import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Cargando...',
  videoNotFound: 'Video no encontrado',
  chapters: 'Capítulos',
  transcript: 'Transcripción',
  search: 'Buscar...',
  noResults: 'Sin resultados',
  poweredBy: 'Desarrollado por',
  by: 'por',
  lightMode: 'Cambiar a modo claro',
  darkMode: 'Cambiar a modo oscuro',
  comments: 'Comentarios',
  addComment: 'Agregar un comentario...',
  commentingAt: 'Comentando en',
  send: 'Enviar',
  name: 'Nombre',
  email: 'Correo electrónico',
  noComments: 'Sin comentarios aún. ¡Sé el primero!',
  showMore: 'Ver más',
  showLess: 'Ver menos',
  commentsFailed: 'No se pudieron cargar los comentarios',
  commentFailed: 'Tu comentario no se envió',
};

export default watch;
