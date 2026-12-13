export function canEditMember(actor: string, target: string, self: boolean) {
  return !self && target !== 'owner' && (actor === 'owner' || actor === 'admin');
}

export function canAssignRole(actor: string, role: string) {
  return (actor === 'owner' && role === 'admin') || (role === 'member' && (actor === 'admin' || actor === 'owner'));
}
