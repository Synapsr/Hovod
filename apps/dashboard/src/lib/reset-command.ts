/*
 * The administrator command shown by "Forgot password" on a server without
 * email. The typed address is pasted into a shell by someone else, so it is
 * quoted: whatever was typed can only ever be the command's one argument.
 */

/** A plain address that needs no quoting. */
const PLAIN_ARG = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;

/** `value` as one POSIX shell word: bare when plain, otherwise single-quoted (`'` as `'\''`). */
export function shellArg(value: string): string {
  // A line break would end the command early: an address never has one.
  const clean = value.replace(/[\r\n]+/g, '').trim();
  if (PLAIN_ARG.test(clean)) return clean;
  return `'${clean.replace(/'/g, `'\\''`)}'`;
}

/** The reset command of the all-in-one image (`hovod` is the container name used by the docs). */
export function resetCommand(email: string): string {
  const typed = email.replace(/[\r\n]+/g, '').trim();
  return `docker exec hovod hovod-cli reset-password ${typed ? shellArg(typed) : '<email>'}`;
}
