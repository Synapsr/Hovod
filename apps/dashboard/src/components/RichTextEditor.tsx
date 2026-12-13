import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { useT } from '../lib/i18n/index.js';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  maxLength?: number;
  /** Id of the visible label of the field (the editor is named by it). */
  labelledBy?: string;
}

/** Only web and mail links: anything else (`javascript:`…) is refused. */
function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function RichTextEditor({ value, onChange, placeholder, maxLength, labelledBy }: RichTextEditorProps) {
  const { t } = useT();
  const effectivePlaceholder = placeholder ?? t.richText.placeholder;
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState(false);
  const linkId = useId();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        codeBlock: false,
        code: false,
        blockquote: false,
        horizontalRule: false,
        // Configured on its own below (StarterKit 3 bundles one too).
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'text-accent-text underline underline-offset-2' },
      }),
      Placeholder.configure({ placeholder: effectivePlaceholder }),
    ],
    content: value,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      // tiptap returns <p></p> for empty content
      const isEmpty = html === '<p></p>' || html === '';
      onChange(isEmpty ? '' : html);
    },
    editorProps: {
      attributes: {
        // The bordered box around the toolbar and the text shows the focus.
        'data-focus-ring': 'parent',
        role: 'textbox',
        'aria-multiline': 'true',
        ...(labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': effectivePlaceholder }),
        class: 'outline-none min-h-[80px] max-h-[200px] overflow-y-auto px-3 py-2 text-sm text-fg prose prose-sm prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5',
      },
      handleKeyDown: maxLength ? (_view, event) => {
        // Allow backspace, delete, arrows, etc.
        if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Enter'].includes(event.key)) return false;
        if (event.metaKey || event.ctrlKey) return false;
        const text = _view.state.doc.textContent;
        if (text.length >= maxLength && !_view.state.selection.empty) return false;
        if (text.length >= maxLength) return true;
        return false;
      } : undefined,
    },
  });

  // Adopt value changes coming from the parent (a reopened modal, a refetch…).
  // Guarded by a comparison so typing never re-enters this effect.
  useEffect(() => {
    if (!editor) return;
    const currentHtml = editor.getHTML();
    const current = currentHtml === '<p></p>' ? '' : currentHtml;
    if (current === value) return;
    editor.commands.setContent(value || '', { emitUpdate: false });
  }, [value, editor]);

  const openLink = useCallback(() => {
    if (!editor) return;
    setLinkDraft(editor.getAttributes('link').href || '');
    setLinkError(false);
    setLinkOpen(true);
  }, [editor]);

  const closeLink = useCallback(() => {
    setLinkOpen(false);
    editor?.commands.focus();
  }, [editor]);

  // Escape inside the link bar closes only the bar. Caught on `window` in the
  // capture phase, i.e. before the document-level listener that closes the
  // dialog the editor may sit in.
  const linkBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!linkOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !linkBarRef.current?.contains(document.activeElement)) return;
      e.preventDefault();
      e.stopPropagation();
      closeLink();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [linkOpen, closeLink]);

  const applyLink = useCallback(() => {
    if (!editor) return;
    if (!linkDraft.trim()) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = safeHref(linkDraft);
    if (!href) {
      setLinkError(true);
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setLinkOpen(false);
  }, [editor, linkDraft]);

  if (!editor) return null;

  const charCount = editor.state.doc.textContent.length;

  return (
    <div className="bg-surface border border-border-strong rounded-md focus-within:border-focus-ring focus-within:ring-1 focus-within:ring-focus-ring transition-colors">
      {/* Toolbar */}
      <div role="toolbar" aria-label={t.richText.formatting} className="flex items-center gap-0.5 px-2 py-1.5 border-b border-border-strong/40">
        <ToolbarButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title={t.richText.bold}
        >
          <span className="font-bold text-[11px]">B</span>
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title={t.richText.italic}
        >
          <span className="italic text-[11px]">I</span>
        </ToolbarButton>
        <div className="w-px h-4 bg-surface-hover/40 mx-1" />
        <ToolbarButton
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title={t.richText.bulletList}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="9" y1="6" x2="20" y2="6" /><line x1="9" y1="12" x2="20" y2="12" /><line x1="9" y1="18" x2="20" y2="18" />
            <circle cx="4" cy="6" r="1" fill="currentColor" /><circle cx="4" cy="12" r="1" fill="currentColor" /><circle cx="4" cy="18" r="1" fill="currentColor" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title={t.richText.numberedList}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="10" y1="6" x2="20" y2="6" /><line x1="10" y1="12" x2="20" y2="12" /><line x1="10" y1="18" x2="20" y2="18" />
            <text x="2" y="8" fontSize="8" fill="currentColor" stroke="none" fontFamily="system-ui">1</text>
            <text x="2" y="14" fontSize="8" fill="currentColor" stroke="none" fontFamily="system-ui">2</text>
            <text x="2" y="20" fontSize="8" fill="currentColor" stroke="none" fontFamily="system-ui">3</text>
          </svg>
        </ToolbarButton>
        <div className="w-px h-4 bg-surface-hover/40 mx-1" />
        <ToolbarButton
          active={editor.isActive('link')}
          onClick={openLink}
          title={t.richText.link}
          expanded={linkOpen}
          controls={linkId}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        </ToolbarButton>
        {maxLength && (
          <span className={`ml-auto text-[11px] tabular-nums ${charCount > maxLength * 0.9 ? 'text-warning' : 'text-fg-subtle'}`}>
            <span aria-hidden="true">{maxLength - charCount}</span>
            <span className="sr-only">{t.richText.charactersLeft.replace('{count}', String(maxLength - charCount))}</span>
          </span>
        )}
      </div>

      {linkOpen && (
        // Not a <form>: the editor often sits inside one (the settings dialog), and
        // a nested form would submit the page natively.
        <div ref={linkBarRef} id={linkId} role="group" aria-label={t.richText.link} className="flex flex-wrap items-center gap-2 px-2 py-2 border-b border-border-strong/40">
          <input
            type="text"
            inputMode="url"
            value={linkDraft}
            onChange={(e) => { setLinkDraft(e.target.value); setLinkError(false); }}
            onKeyDown={(e) => {
              // Enter applies the link without submitting an enclosing form.
              if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
            }}
            placeholder="https://"
            aria-label={t.richText.linkAddress}
            aria-invalid={linkError || undefined}
            autoFocus
            className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg placeholder:text-fg-faint aria-[invalid=true]:border-danger"
          />
          <button type="button" onClick={applyLink} className="h-8 rounded-md bg-accent px-3 text-[13px] font-semibold text-accent-foreground hover:bg-accent-hover">
            {t.richText.applyLink}
          </button>
          {editor.isActive('link') && (
            <button
              type="button"
              onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setLinkOpen(false); }}
              className="h-8 rounded-md px-2.5 text-[13px] font-semibold text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              {t.richText.removeLink}
            </button>
          )}
          <button type="button" onClick={closeLink} className="h-8 rounded-md px-2.5 text-[13px] font-semibold text-fg-muted hover:bg-surface-hover hover:text-fg">
            {t.common.cancel}
          </button>
          {linkError && <p role="alert" className="basis-full text-xs font-semibold text-danger">{t.richText.invalidLink}</p>}
        </div>
      )}

      {/* Editor */}
      <EditorContent editor={editor} />
    </div>
  );
}

/* ─── Toolbar button ──────────────────────────────────────── */

function ToolbarButton({
  active,
  onClick,
  title,
  expanded,
  controls,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  expanded?: boolean;
  controls?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      className={`w-8 h-8 flex items-center justify-center rounded transition-colors cursor-pointer ${
        active
          ? 'bg-surface-hover text-fg'
          : 'text-fg-subtle hover:text-fg hover:bg-surface-hover/50'
      }`}
    >
      {children}
    </button>
  );
}
