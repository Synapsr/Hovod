import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Tilbakestill passordet ditt',
  forgotBody: 'Skriv inn e-postadressen din, så sender vi deg en lenke for tilbakestilling.',
  sendLink: 'Send tilbakestillingslenke',
  sending: 'Sender...',
  sentTitle: 'Sjekk innboksen din',
  sentBody: 'Hvis det finnes en konto for {email}, er en tilbakestillingslenke på vei.',
  noEmailTitle: 'E-post er ikke konfigurert på denne serveren',
  noEmailHint: 'Kommandoen skriver ut en engangslenke som gjelder i én time. Kjører du Hovod fra kildekoden? Bruk node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Denne serveren kan ikke sende e-post, så tilbakestillingslenken må komme fra serverens administrator, som kan lage den med denne kommandoen:',
  noEmailYourEmail: 'E-postadressen din (fylles inn i kommandoen)',
  noEmailCommand: 'Kommando for serveradministratoren',
  sentHelp: 'Ingenting etter noen minutter? Sjekk søppelpostmappen eller prøv en annen adresse.',
  tryAnotherEmail: 'Bruk en annen e-postadresse',
  resetBody: 'Velg et nytt passord for Hovod-kontoen din.',
  requestNewLink: 'Be om en ny lenke',
};

export default password;
