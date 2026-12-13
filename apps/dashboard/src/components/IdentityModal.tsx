import { useState, type FormEvent } from 'react';
import { Button, Input, Modal } from './ui/index.js';
import { useT } from '../lib/i18n/index.js';

export interface UserIdentity {
  name: string;
  email: string;
}

const LS_NAME_KEY = 'hovod_comment_name';
const LS_EMAIL_KEY = 'hovod_comment_email';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getSavedIdentity(): UserIdentity | null {
  try {
    const name = localStorage.getItem(LS_NAME_KEY);
    const email = localStorage.getItem(LS_EMAIL_KEY);
    if (name && email) return { name, email };
  } catch { /* storage unavailable */ }
  return null;
}

export function saveIdentity(identity: UserIdentity) {
  try {
    localStorage.setItem(LS_NAME_KEY, identity.name);
    localStorage.setItem(LS_EMAIL_KEY, identity.email);
  } catch { /* storage unavailable — the identity stays for this page only */ }
}

export function clearIdentity() {
  try {
    localStorage.removeItem(LS_NAME_KEY);
    localStorage.removeItem(LS_EMAIL_KEY);
  } catch { /* ignore */ }
}

interface IdentityModalProps {
  open: boolean;
  /** Prefills the fields when the viewer changes a saved identity. */
  initial?: UserIdentity | null;
  onConfirm: (identity: UserIdentity) => void;
  onClose: () => void;
}

/**
 * Name and email asked once, before a first comment (reactions never ask).
 * Mounted only while open so the fields start from `initial` each time.
 */
export function IdentityModal({ open, ...props }: IdentityModalProps) {
  if (!open) return null;
  return <IdentityForm {...props} />;
}

function IdentityForm({ initial, onConfirm, onClose }: Omit<IdentityModalProps, 'open'>) {
  const { t } = useT();
  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [emailError, setEmailError] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimName = name.trim();
    const trimEmail = email.trim();
    if (!trimName || !trimEmail) return;
    if (!EMAIL_RE.test(trimEmail)) {
      setEmailError(true);
      return;
    }
    const identity = { name: trimName, email: trimEmail };
    saveIdentity(identity);
    onConfirm(identity);
  };

  return (
    <Modal title={t.identity.beforeContinue} description={t.identity.emailHint} onClose={onClose} align="center" size="sm">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 px-6 pb-6 pt-4">
        <Input
          autoFocus
          label={t.comments.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          maxLength={100}
          required
        />
        <Input
          type="email"
          label={t.comments.email}
          value={email}
          onChange={(e) => { setEmail(e.target.value); setEmailError(false); }}
          autoComplete="email"
          maxLength={255}
          required
          aria-invalid={emailError || undefined}
          error={emailError ? t.comments.invalidEmail : undefined}
        />
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || !email.trim()}>
            {t.identity.continue}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
