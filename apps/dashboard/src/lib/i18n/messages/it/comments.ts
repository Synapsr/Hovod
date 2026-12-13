import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Commenti',
  count: {
    one: '{count} commento',
    other: '{count} commenti',
  },
  sort: 'Ordina i commenti',
  sortNewest: 'Più recenti prima',
  sortOldest: 'Meno recenti prima',
  sortTimeline: 'Per minutaggio del video',
  placeholder: 'Aggiungi un commento…',
  send: 'Invia commento',
  attachTime: 'Collega al minuto {time}',
  detachTime: 'Rimuovi il minuto {time}',
  seekTo: 'Riproduci da {time}',
  commentingAs: 'Commenti come {name}',
  changeIdentity: 'Cambia',
  empty: 'Ancora nessun commento',
  emptyHint: 'Avvia la conversazione. Il tuo commento può rimandare a un momento del video.',
  loadFailed: 'Impossibile caricare i commenti',
  sendFailed: 'Il tuo commento non è stato inviato. Il testo è ancora qui.',
  sent: 'Commento pubblicato',
  shortcutHint: 'Ctrl + Invio per inviare',
  name: 'Nome',
  email: 'Email',
  invalidEmail: 'Inserisci un indirizzo email valido.',
  markers: {
    one: '{count} commento qui',
    other: '{count} commenti qui',
  },
  subset: {
    one: 'Sono mostrati gli ultimi {shown} commenti su {count}. L’ordinamento si applica a questi.',
    other: 'Sono mostrati gli ultimi {shown} commenti su {count}. L’ordinamento si applica a questi.',
  },
};

export default comments;
