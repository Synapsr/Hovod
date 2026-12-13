import { useState, type FormEvent } from 'react';
import { api, API_BASE, ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { RadioCards } from '../team/Controls.js';
import {
  Button, ConfirmDialog, CopyField, IconArrowUpRight, IconCopy, Input, Modal, ModalBody,
  ModalFooter, Select, buttonClasses, copyText,
} from '../ui/index.js';
import { MAX_EXPIRY_DATE, expiryDate, isValidCustomDate, tomorrow } from './expiry.js';

export function CreateKeyDialog({ url, readOnly, onCreated, onClose }: {
  url: string; readOnly: boolean; onCreated: () => void; onClose: () => void;
}) {
  const { t, fmt } = useT();
  const k = t.apiKeys;
  const dateHint = k.dateHint.replace('{max}', fmt.date(`${MAX_EXPIRY_DATE}T00:00:00`, { dateStyle: 'long' }));
  const [preset, setPreset] = useState('never');
  const [secret, setSecret] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [curlStatus, setCurlStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    if (!name) return setError(k.createKeyDesc);
    const custom = String(fields.get('date'));
    if (preset === 'custom' && !isValidCustomDate(custom)) return setError(dateHint);
    const scopes = fields.get('scope') === 'write' ? ['read', 'write'] : ['read'];
    setPending(true);
    setError('');
    try {
      const result = await api<{ key: string }>(url, {
        method: 'POST', body: JSON.stringify({ name, scopes, expiresAt: expiryDate(preset, custom) }),
      });
      setSecret(result.key);
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'api_keys_limit' ? k.serverLimit : k.failedCreate);
    } finally {
      setPending(false);
    }
  }

  if (!secret) return (
    <Modal title={k.createApiKey} onClose={onClose} dismissible={!pending} align="center">
      <form onSubmit={submit}>
        <ModalBody className="space-y-5">
          <Input name="name" label={k.name} placeholder={k.keyNamePlaceholder} required maxLength={255} data-autofocus />
          <RadioCards legend={k.scope} name="scope" choices={[
            { value: 'read', label: k.read, detail: k.readHint },
            { value: 'write', label: k.write, detail: k.writeHint, disabled: readOnly },
          ]} />
          {readOnly && <p className="text-xs text-fg-muted">{t.billing.readonlyBanner}</p>}
          <Select label={k.expires} value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="never">{t.common.never}</option>
            {[30, 90].map(days => <option key={days} value={days}>{fmt.plural(days, k.days)}</option>)}
            <option value="year">{fmt.plural(1, k.year)}</option>
            <option value="custom">{k.custom}</option>
          </Select>
          {preset === 'custom' && <Input label={k.custom} name="date" type="date" min={tomorrow(new Date())} max={MAX_EXPIRY_DATE} required hint={dateHint} />}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" disabled={pending} onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" type="submit" loading={pending}>{k.createKey}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );

  const endpoint = new URL(`${API_BASE.replace(/\/+$/, '')}/v1/assets`, window.location.origin);
  const command = `curl -H "X-Api-Key: ${secret}" "${endpoint}"`;
  const finish = () => copied ? onClose() : setConfirm(true);
  return (
    <>
      <Modal key="secret" title={k.keyCreated} description={k.keyCreatedHint} onClose={finish} size="lg" align="center">
        <ModalBody className="space-y-5">
          <CopyField label={k.key} value={secret} onCopy={() => setCopied(true)} />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{k.quickstart}</h3>
              <Button size="sm" icon={<IconCopy size={14} />} onClick={async () => {
                const ok = await copyText(command);
                if (ok) setCopied(true);
                setCurlStatus(ok ? t.ui.copiedToClipboard : t.ui.copyFailed);
              }}>{k.copyCurl}</Button>
            </div>
            <code dir="ltr" className="block select-all rounded-lg border border-border bg-background p-3 font-mono text-xs leading-5 [overflow-wrap:anywhere]">{command}</code>
            <p role="status" className="text-xs text-fg-muted">{curlStatus}</p>
          </div>
          <a className={buttonClasses({ variant: 'link' })} href="https://github.com/Synapsr/Hovod/blob/main/docs/api-reference.md" target="_blank" rel="noreferrer">
            {k.reference}<IconArrowUpRight size={15} /><span className="sr-only">{t.ui.opensInNewTab}</span>
          </a>
        </ModalBody>
        <ModalFooter><Button variant="primary" onClick={finish}>{k.done}</Button></ModalFooter>
      </Modal>
      {confirm && <ConfirmDialog title={k.unsaved} description={k.keyCreatedHint} confirmLabel={k.saved}
        cancelLabel={t.common.back} onClose={() => setConfirm(false)} onConfirm={onClose} />}
    </>
  );
}
