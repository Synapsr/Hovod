import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Du har blivit inbjuden',
  joinOrg: 'Gå med i {org} på Hovod',
  invitedAs: 'Inbjuden som {email}',
  accept: 'Acceptera inbjudan',
  accepting: 'Går med...',
  createAccountHint: 'Välj ett namn och ett lösenord för att skapa ditt konto.',
  signInHint: 'Du har redan ett Hovod-konto – när du accepterar läggs organisationen till i det.',
  invalid: 'Inbjudan är ogiltig eller har gått ut.',
  loading: 'Läser in inbjudan...',
  failedAccept: 'Det gick inte att acceptera inbjudan',
};

export default invite;
