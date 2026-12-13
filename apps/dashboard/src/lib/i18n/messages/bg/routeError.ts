import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Страницата не е намерена',
  notFoundBody: 'Няма страница на този адрес. Възможно е да има печатна грешка или страницата да е преместена.',
  errorTitle: 'Тази страница не можа да бъде показана',
  errorBody: 'Нещо се обърка при показването ѝ. Върнете се назад или опитайте отново.',
  goBack: 'Назад',
  goToVideos: 'Към видеоклиповете',
  signIn: 'Вход',
  tryAgain: 'Нов опит',
};

export default routeError;
