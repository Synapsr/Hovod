import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { useServerConfig } from '../../lib/server-config.js';
import type { OrgInvitation, InviteResult } from '../../lib/types.js';
import { Button, CopyField, Input, Modal, ModalBody, ModalFooter } from '../ui/index.js';
import { RadioCards } from './Controls.js';
import { canAssignRole } from './permissions.js';

export type CreatedInvite = InviteResult & { id: string; email: string };
export type InviteAction = { type: 'create' } | { type: 'resend'; invite: OrgInvitation } | { type: 'link'; invite: CreatedInvite };

export function InviteDialog({ action, url, actor, onCreated, onClose }: {
  action: InviteAction;
  url: string;
  actor: string;
  onCreated: (invite: CreatedInvite) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const m = t.members;
  const { emailEnabled } = useServerConfig();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const existing = action.type === 'resend' ? action.invite : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const email = existing?.email ?? String(fields.get('email')).trim();
    const role = existing?.role ?? String(fields.get('role'));
    if (!canAssignRole(actor, role)) return setError(m.onlyOwners);
    setPending(true);
    setError('');
    try {
      const result = await api<CreatedInvite>(url, { method: 'POST', body: JSON.stringify({ email, role }) });
      onCreated(result);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'members_limit') setError(t.billing.limitMembers);
      else if (err instanceof ApiError && err.status === 409) setError(m.alreadyMember);
      else setError(m.failedInvite);
    } finally {
      setPending(false);
    }
  }

  if (action.type === 'link') {
    const { email, emailSent, inviteUrl } = action.invite;
    return (
      <Modal key="link" align="center" title={emailSent ? m.inviteSent : m.linkCreated} onClose={onClose}
        description={<span className="[overflow-wrap:anywhere]">{(emailSent ? m.inviteEmailed : m.inviteNotEmailed).replace('{email}', () => email)}</span>}>
        <ModalBody><div data-testid="invite-sent"><CopyField label={m.inviteLink} value={inviteUrl} /></div></ModalBody>
        <ModalFooter><Button variant="primary" onClick={onClose}>{t.common.close}</Button></ModalFooter>
      </Modal>
    );
  }

  const submitLabel = existing ? (emailEnabled ? m.resend : m.replaceLink) : (emailEnabled ? m.sendInvite : m.createLink);
  return (
    <Modal title={existing ? submitLabel : m.inviteMember} align="center" onClose={onClose} dismissible={!pending}
      description={existing
        ? <span className="[overflow-wrap:anywhere]">{m.replaceHint.replace('{email}', () => existing.email)}</span>
        : m.inviteMemberDesc}>
      <form onSubmit={submit}>
        {(!existing || error) && <ModalBody className="space-y-5">
          {!existing && <>
            <Input type="email" name="email" label={t.auth.email} placeholder={m.emailPlaceholder} maxLength={255} required data-autofocus />
            <RadioCards legend={m.role} name="role" choices={[
              { value: 'member', label: m.member, detail: m.memberHint },
              { value: 'admin', label: m.admin, detail: m.adminHint, disabled: actor !== 'owner' },
            ]} />
            {actor !== 'owner' && <p className="text-xs text-fg-muted">{m.onlyOwners}</p>}
          </>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </ModalBody>}
        <ModalFooter>
          <Button variant="ghost" disabled={pending} onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" variant="primary" loading={pending}>{submitLabel}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
