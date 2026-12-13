import { useT } from '../lib/i18n/index.js';

interface CopyFieldProps {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}

export function CopyField({ label, value, copied, onCopy }: CopyFieldProps) {
  const { t } = useT();
  return (
    <div>
      <label className="text-xs text-fg-subtle mb-1.5 block">{label}</label>
      <div
        className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-surface-raised/50 border border-border-strong/50 cursor-pointer hover:border-border-hover transition-colors group"
        onClick={onCopy}
      >
        <span className="flex-1 min-w-0 text-sm font-mono text-fg-secondary truncate">
          {value}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); onCopy(); }}
          className={`shrink-0 h-7 px-3 text-xs font-medium rounded-md transition-colors ${
            copied
              ? 'bg-success-solid/20 text-success'
              : 'bg-surface-hover/60 text-fg-secondary hover:bg-surface-active/60'
          }`}
        >
          {copied ? t.common.copied : t.common.copy}
        </button>
      </div>
    </div>
  );
}
