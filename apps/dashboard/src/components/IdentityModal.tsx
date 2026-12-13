import { useCallback, useState } from 'react';
import { Modal } from './Modal.js';
import { useT } from '../lib/i18n/index.js';

export interface UserIdentity {
  name: string;
  email: string;
}

const LS_NAME_KEY = 'hovod_comment_name';
const LS_EMAIL_KEY = 'hovod_comment_email';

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
  onConfirm: (identity: UserIdentity) => void;
  onClose: () => void;
  labels: { name: string; email: string };
}

/** Mounted only while open so the fields always start empty. */
export function IdentityModal({ open, ...props }: IdentityModalProps) {
  if (!open) return null;
  return <IdentityForm {...props} />;
}

function IdentityForm({ onConfirm, onClose, labels }: Omit<IdentityModalProps, 'open'>) {
  const { t } = useT();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState(false);

  const handleSubmit = useCallback(() => {
    const trimName = name.trim();
    const trimEmail = email.trim();
    if (!trimName || !trimEmail) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimEmail)) {
      setEmailError(true);
      return;
    }
    const identity = { name: trimName, email: trimEmail };
    saveIdentity(identity);
    onConfirm(identity);
  }, [name, email, onConfirm]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  }, [handleSubmit]);

  const inputClass = (invalid: boolean) => `w-full h-11 px-4 text-sm rounded-xl outline-none transition-all border ${
    invalid
      ? 'border-danger-solid/60 focus:border-danger-solid'
      : 'bg-surface-raised/80 border-border-strong/60 text-fg placeholder-fg-subtle focus:border-border-emphasis'
  }`;

  return (
    <Modal
      title={t.identity.beforeContinue}
      onClose={onClose}
      align="center"
      size="sm"
      showHeader={false}
    >
      <div className="p-6" onKeyDown={handleKeyDown}>
        <h3 className="text-base font-semibold mb-1 text-fg">
          {t.identity.beforeContinue}
        </h3>
        <p className="text-xs mb-5 text-fg-subtle">
          {t.identity.emailHint}
        </p>

        <div className="space-y-3">
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={labels.name}
            aria-label={labels.name}
            maxLength={100}
            className={inputClass(false)}
          />
          <input
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setEmailError(false); }}
            placeholder={labels.email}
            aria-label={labels.email}
            aria-invalid={emailError}
            maxLength={255}
            className={inputClass(emailError)}
          />
        </div>

        <div className="flex gap-2 mt-5">
          <button
            onClick={onClose}
            className="flex-1 h-10 rounded-md text-sm font-medium transition-colors text-fg-muted hover:bg-surface-raised"
          >
            {t.common.cancel}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!name.trim() || !email.trim()}
            className="flex-1 h-10 rounded-md text-sm font-semibold bg-accent text-accent-foreground hover:bg-accent-hover transition-all disabled:opacity-40 active:scale-[0.98]"
          >
            {t.identity.continue}
          </button>
        </div>
      </div>
    </Modal>
  );
}
