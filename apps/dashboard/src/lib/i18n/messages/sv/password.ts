import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Återställ ditt lösenord',
  forgotBody: 'Ange din e-postadress så skickar vi en återställningslänk.',
  sendLink: 'Skicka återställningslänk',
  sending: 'Skickar...',
  sentTitle: 'Kolla din inkorg',
  sentBody: 'Om det finns ett konto för {email} är en återställningslänk på väg.',
  noEmailTitle: 'E-post är inte konfigurerad på den här servern',
  noEmailHint: 'En administratör kan skapa en engångslänk för återställning på servern med: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Välj ett nytt lösenord',
  newPassword: 'Nytt lösenord',
  confirmPassword: 'Bekräfta lösenordet',
  mismatch: 'Lösenorden stämmer inte överens.',
  updateCta: 'Uppdatera lösenord',
  updating: 'Uppdaterar...',
  doneTitle: 'Lösenordet har uppdaterats',
  doneBody: 'Nu kan du logga in med ditt nya lösenord.',
  invalidToken: 'Återställningslänken är ogiltig eller har gått ut.',
  backToSignIn: 'Tillbaka till inloggningen',
};

export default password;
