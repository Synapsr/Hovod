import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Nulstil din adgangskode',
  forgotBody: 'Angiv din e-mailadresse, så sender vi dig et link til nulstilling.',
  sendLink: 'Send nulstillingslink',
  sending: 'Sender...',
  sentTitle: 'Tjek din indbakke',
  sentBody: 'Hvis der findes en konto for {email}, er et nulstillingslink på vej.',
  noEmailTitle: 'E-mail er ikke konfigureret på denne server',
  noEmailHint: 'Kommandoen udskriver et engangslink, der gælder i en time. Kører du Hovod fra kildekoden? Brug node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Vælg en ny adgangskode',
  newPassword: 'Ny adgangskode',
  confirmPassword: 'Bekræft adgangskode',
  mismatch: 'De to adgangskoder er ikke ens.',
  updateCta: 'Opdater adgangskode',
  updating: 'Opdaterer...',
  doneTitle: 'Adgangskoden er opdateret',
  doneBody: 'Du kan nu logge ind med din nye adgangskode.',
  invalidToken: 'Nulstillingslinket er ugyldigt eller udløbet.',
  backToSignIn: 'Tilbage til login',
  noEmailBody: 'Denne server kan ikke sende e-mails, så nulstillingslinket skal komme fra serverens administrator, som kan oprette det med denne kommando:',
  noEmailYourEmail: 'Din e-mail (udfylder kommandoen)',
  noEmailCommand: 'Kommando til serveradministratoren',
  sentHelp: 'Intet efter et par minutter? Tjek din spammappe, eller prøv en anden adresse.',
  tryAnotherEmail: 'Brug en anden e-mail',
  resetBody: 'Vælg en ny adgangskode til din Hovod-konto.',
  requestNewLink: 'Anmod om et nyt link',
};

export default password;
