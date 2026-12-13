import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Wachtwoord opnieuw instellen',
  forgotBody: 'Voer je e-mailadres in en we sturen je een link om het opnieuw in te stellen.',
  sendLink: 'Resetlink versturen',
  sending: 'Versturen...',
  sentTitle: 'Controleer je inbox',
  sentBody: 'Als er een account bestaat voor {email}, is er een resetlink onderweg.',
  noEmailTitle: 'E-mail is niet geconfigureerd op deze server',
  noEmailHint: 'De opdracht toont een eenmalige link die een uur geldig is. Draai je Hovod vanuit de broncode? Gebruik node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Kies een nieuw wachtwoord',
  newPassword: 'Nieuw wachtwoord',
  confirmPassword: 'Wachtwoord bevestigen',
  mismatch: 'De twee wachtwoorden komen niet overeen.',
  updateCta: 'Wachtwoord bijwerken',
  updating: 'Bijwerken...',
  doneTitle: 'Wachtwoord bijgewerkt',
  doneBody: 'Je kunt nu inloggen met je nieuwe wachtwoord.',
  invalidToken: 'Deze resetlink is ongeldig of verlopen.',
  backToSignIn: 'Terug naar inloggen',
  noEmailBody: 'Deze server kan geen e-mail versturen, dus de resetlink moet van de beheerder komen. Die kan hem aanmaken met deze opdracht:',
  noEmailYourEmail: 'Je e-mailadres (vult de opdracht in)',
  noEmailCommand: 'Opdracht voor de serverbeheerder',
  sentHelp: 'Na een paar minuten nog niets? Controleer je spammap of probeer een ander adres.',
  tryAnotherEmail: 'Ander e-mailadres gebruiken',
  resetBody: 'Kies een nieuw wachtwoord voor je Hovod-account.',
  requestNewLink: 'Nieuwe link aanvragen',
};

export default password;
