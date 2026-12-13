import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Tilbakestill passordet ditt',
  forgotBody: 'Skriv inn e-postadressen din, så sender vi deg en lenke for tilbakestilling.',
  sendLink: 'Send tilbakestillingslenke',
  sending: 'Sender...',
  sentTitle: 'Sjekk innboksen din',
  sentBody: 'Hvis det finnes en konto for {email}, er en tilbakestillingslenke på vei.',
  noEmailTitle: 'E-post er ikke konfigurert på denne serveren',
  noEmailHint: 'En administrator kan lage en engangslenke for tilbakestilling på serveren med: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Velg et nytt passord',
  newPassword: 'Nytt passord',
  confirmPassword: 'Bekreft passord',
  mismatch: 'Passordene er ikke like.',
  updateCta: 'Oppdater passord',
  updating: 'Oppdaterer...',
  doneTitle: 'Passordet er oppdatert',
  doneBody: 'Du kan nå logge inn med det nye passordet ditt.',
  invalidToken: 'Denne tilbakestillingslenken er ugyldig eller utløpt.',
  backToSignIn: 'Tilbake til innlogging',
};

export default password;
