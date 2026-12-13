import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Nollaa salasanasi',
  forgotBody: 'Anna sähköpostiosoitteesi, niin lähetämme sinulle nollauslinkin.',
  sendLink: 'Lähetä nollauslinkki',
  sending: 'Lähetetään...',
  sentTitle: 'Tarkista saapuneet viestit',
  sentBody: 'Jos osoitteelle {email} on tili, nollauslinkki on matkalla.',
  noEmailTitle: 'Sähköpostia ei ole määritetty tällä palvelimella',
  noEmailHint: 'Komento tulostaa kertakäyttöisen linkin, joka on voimassa tunnin. Ajatko Hovodia lähdekoodista? Käytä komentoa node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Tämä palvelin ei voi lähettää sähköpostia, joten nollauslinkki on saatava palvelimen ylläpitäjältä. Ylläpitäjä voi luoda sen tällä komennolla:',
  noEmailYourEmail: 'Sähköpostisi (täydentyy komentoon)',
  noEmailCommand: 'Komento palvelimen ylläpitäjälle',
  sentHelp: 'Eikö mitään tullut muutamassa minuutissa? Tarkista roskapostikansio tai kokeile toista osoitetta.',
  tryAnotherEmail: 'Käytä toista sähköpostiosoitetta',
  resetBody: 'Valitse uusi salasana Hovod-tilillesi.',
  requestNewLink: 'Pyydä uusi linkki',
};

export default password;
