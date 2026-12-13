import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Получер',
  italic: 'Курсив',
  bulletList: 'Списък с водещи знаци',
  numberedList: 'Номериран списък',
  link: 'Връзка',
  placeholder: 'Добавете описание...',
  formatting: 'Форматиране',
  linkAddress: 'Адрес на връзката',
  applyLink: 'Прилагане',
  removeLink: 'Премахване на връзката',
  invalidLink: 'Въведете уеб адрес (https://…) или имейл връзка (mailto:…).',
  charactersLeft: 'Оставащи знаци: {count}',
};

export default richText;
