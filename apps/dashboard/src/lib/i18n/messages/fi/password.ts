import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Nollaa salasanasi',
  forgotBody: 'Anna sähköpostiosoitteesi, niin lähetämme sinulle nollauslinkin.',
  sendLink: 'Lähetä nollauslinkki',
  sending: 'Lähetetään...',
  sentTitle: 'Tarkista saapuneet viestit',
  sentBody: 'Jos osoitteelle {email} on tili, nollauslinkki on matkalla.',
  noEmailTitle: 'Sähköpostia ei ole määritetty tällä palvelimella',
  noEmailHint: 'Ylläpitäjä voi luoda kertakäyttöisen nollauslinkin palvelimella komennolla: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Valitse uusi salasana',
  newPassword: 'Uusi salasana',
  confirmPassword: 'Vahvista salasana',
  mismatch: 'Salasanat eivät täsmää.',
  updateCta: 'Päivitä salasana',
  updating: 'Päivitetään...',
  doneTitle: 'Salasana päivitetty',
  doneBody: 'Voit nyt kirjautua sisään uudella salasanallasi.',
  invalidToken: 'Tämä nollauslinkki on virheellinen tai vanhentunut.',
  backToSignIn: 'Takaisin kirjautumiseen',
};

export default password;
