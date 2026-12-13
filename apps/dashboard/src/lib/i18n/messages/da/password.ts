import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Nulstil din adgangskode',
  forgotBody: 'Angiv din e-mailadresse, så sender vi dig et link til nulstilling.',
  sendLink: 'Send nulstillingslink',
  sending: 'Sender...',
  sentTitle: 'Tjek din indbakke',
  sentBody: 'Hvis der findes en konto for {email}, er et nulstillingslink på vej.',
  noEmailTitle: 'E-mail er ikke konfigureret på denne server',
  noEmailHint: 'En administrator kan oprette et engangslink til nulstilling på serveren med: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
