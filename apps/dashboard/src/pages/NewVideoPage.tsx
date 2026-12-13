import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useT } from '../lib/i18n/index.js';
import { MAX_UPLOAD_LABEL } from '../lib/upload.js';
import type { AiOptions } from '../lib/types.js';
import {
  Button,
  Card,
  IconButton,
  IconChevronRight,
  IconCloudUpload,
  IconFile,
  IconTriangleAlert,
  IconX,
  Input,
  Switch,
  TabPanel,
  Tabs,
  cn,
} from '../components/ui/index.js';
import { DropZone } from '../components/upload/DropZone.js';
import { useUploads, type FileToUpload } from '../components/upload/UploadManager.js';
import { useDefaultAiOptions } from '../components/upload/ai-defaults.js';
import { pickVideoFiles } from '../components/upload/pick-files.js';
import { isImportableUrl, isVideoSitePage } from '../components/upload/url.js';
import { MAX_TITLE_LENGTH, clampTitle, titleFromUrl } from '../components/upload/title.js';
import { plural } from '../components/library/plural.js';

type Source = 'upload' | 'import';

/**
 * Add videos: several files at once, or one public file URL. Submitting hands
 * the work to the upload queue and returns to the library, where the tray and
 * the cards follow the progress; nothing here has to stay open.
 */
export function NewVideoPage() {
  const navigate = useNavigate();
  const { t, fmt, locale } = useT();
  const uploads = useUploads();
  const defaults = useDefaultAiOptions();

  const [searchParams] = useSearchParams();
  const [source, setSource] = useState<Source>(searchParams.get('source') === 'import' ? 'import' : 'upload');
  const [files, setFiles] = useState<FileToUpload[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [url, setUrl] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [urlError, setUrlError] = useState('');
  // Untouched, the switches follow the organization defaults (which load asynchronously).
  const [aiOverride, setAiOverride] = useState<AiOptions | null>(null);
  const aiOptions = aiOverride ?? defaults.options;
  const listId = useId();

  const addFiles = (list: File[]) => {
    const { accepted, rejected: refused } = pickVideoFiles(list, t);
    setRejected(refused);
    setFiles((prev) => {
      // The same file picked twice is listed once.
      const seen = new Set(prev.map((x) => `${x.file.name}|${x.file.size}|${x.file.lastModified}`));
      return [...prev, ...accepted.filter((x) => !seen.has(`${x.file.name}|${x.file.size}|${x.file.lastModified}`))];
    });
  };

  const setAi = (change: Partial<AiOptions>) => {
    if (!aiOptions) return;
    const next = { ...aiOptions, ...change };
    setAiOverride({ ...next, transcription: next.subtitles || next.chapters });
  };

  const submitFiles = () => {
    if (files.length === 0) return;
    uploads.addFiles(files.map((x) => ({ ...x, title: clampTitle(x.title) || clampTitle(x.file.name) })), aiOptions);
    navigate('/videos');
  };

  const submitUrl = () => {
    const value = url.trim();
    if (!isImportableUrl(value)) {
      setUrlError(t.upload.urlInvalid);
      return;
    }
    if (isVideoSitePage(value)) {
      setUrlError(t.upload.urlVideoSite);
      return;
    }
    const title = clampTitle(urlTitle) || titleFromUrl(value, t.upload.importedVideo);
    uploads.addUrl({ url: value, title }, aiOptions);
    navigate('/videos');
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (source === 'upload') submitFiles();
    else submitUrl();
  };

  const totalBytes = files.reduce((sum, x) => sum + x.file.size, 0);

  return (
    <>
      <nav aria-label={t.upload.breadcrumb} className="mb-3">
        <ol className="flex items-center gap-1.5 text-[13px] font-semibold text-fg-muted">
          <li><Link to="/videos" className="rounded-sm hover:text-fg">{t.library.title}</Link></li>
          <li aria-hidden="true"><IconChevronRight size={14} /></li>
          <li aria-current="page" className="text-fg">{t.library.newVideo}</li>
        </ol>
      </nav>
      <h1 className="text-page-title text-fg">{t.library.newVideo}</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">{t.upload.intro}</p>

      <form onSubmit={onSubmit} className="mt-7 grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]" noValidate>
        <div className="min-w-0">
          <Tabs
            label={t.upload.sourceLabel}
            value={source}
            onValueChange={(v) => setSource(v as Source)}
            items={[
              { value: 'upload', label: t.upload.tabUpload, count: files.length || undefined },
              { value: 'import', label: t.upload.tabImport },
            ]}
          >
            <TabPanel value="upload" className="pt-5">
              <DropZone
                onFiles={addFiles}
                className="rounded-lg border border-dashed border-border-strong bg-surface transition-colors duration-150"
                draggingClassName="border-accent bg-accent-subtle"
              >
                {({ dragging, browse }) => (
                  <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
                    <IconCloudUpload size={28} className={cn('mb-2', dragging ? 'text-accent-text' : 'text-fg-muted')} />
                    <p className="text-[15px] font-bold text-fg">{dragging ? t.upload.dropNow : t.upload.dropTitle}</p>
                    <p className="text-[13px] text-fg-subtle">{t.upload.dropHint.replace('{max}', MAX_UPLOAD_LABEL)}</p>
                    <Button className="mt-4" icon={<IconFile size={16} />} onClick={browse}>{t.upload.chooseFiles}</Button>
                  </div>
                )}
              </DropZone>

              {rejected.length > 0 && (
                <div role="alert" className="mt-3 flex gap-2.5 rounded-md border border-danger-border bg-danger-subtle px-3.5 py-2.5 text-[13px] text-danger">
                  <IconTriangleAlert size={16} className="mt-px" />
                  <ul className="min-w-0 space-y-0.5 font-semibold">
                    {rejected.map((r) => <li key={r} className="break-words">{r}</li>)}
                  </ul>
                </div>
              )}

              {files.length > 0 && (
                <section aria-labelledby={listId} className="mt-5">
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <h2 id={listId} className="text-sm font-bold text-fg">
                      {plural(locale, files.length, { one: t.upload.selected_one, other: t.upload.selected_other })}
                    </h2>
                    <span className="font-mono text-xs text-fg-subtle">{fmt.fileSize(totalBytes)}</span>
                  </div>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                    {files.map((item, index) => (
                      <li key={`${item.file.name}|${item.file.size}|${item.file.lastModified}`} className="flex items-start gap-3 px-3.5 py-3">
                        <IconFile size={18} className="mt-2.5 text-fg-subtle" />
                        <div className="min-w-0 flex-1">
                          <Input
                            aria-label={t.upload.titleFor.replace('{name}', item.file.name)}
                            value={item.title}
                            maxLength={MAX_TITLE_LENGTH}
                            onChange={(e) => {
                              const title = e.target.value;
                              setFiles((prev) => prev.map((x, i) => (i === index ? { ...x, title } : x)));
                            }}
                          />
                          <p className="mt-1 truncate text-xs text-fg-subtle">
                            <span className="font-mono">{fmt.fileSize(item.file.size)}</span>
                            <span aria-hidden="true"> · </span>
                            {item.file.name}
                          </p>
                        </div>
                        <IconButton
                          className="mt-px"
                          label={t.upload.removeFile.replace('{name}', item.file.name)}
                          icon={<IconX size={16} />}
                          onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </TabPanel>

            <TabPanel value="import" className="pt-5">
              <div className="space-y-4 rounded-lg border border-border bg-surface px-5 py-5">
                <Input
                  label={t.upload.urlLabel}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://example.com/video.mp4"
                  value={url}
                  onChange={(e) => { setUrl(e.target.value); setUrlError(''); }}
                  hint={t.upload.urlHint}
                  error={urlError || undefined}
                />
                <Input
                  label={t.upload.titleLabel}
                  tag={t.upload.optional}
                  value={urlTitle}
                  maxLength={MAX_TITLE_LENGTH}
                  onChange={(e) => setUrlTitle(e.target.value)}
                  hint={t.upload.titleHint}
                />
              </div>
            </TabPanel>
          </Tabs>
        </div>

        <aside className="flex flex-col gap-4 lg:pt-[55px]">
          {aiOptions && (
            <Card padding="sm">
              <h2 className="text-sm font-bold text-fg">{t.upload.aiTitle}</h2>
              <p className="mt-0.5 text-xs text-fg-subtle">{t.upload.aiHint}</p>
              <div className="mt-3 space-y-3">
                <Switch
                  label={t.upload.aiSubtitles}
                  description={t.upload.aiSubtitlesHint}
                  checked={aiOptions.subtitles}
                  onCheckedChange={(v) => setAi({ subtitles: v })}
                />
                {defaults.chaptersAvailable && (
                  <Switch
                    label={t.upload.aiChapters}
                    description={t.upload.aiChaptersHint}
                    checked={aiOptions.chapters}
                    onCheckedChange={(v) => setAi({ chapters: v })}
                  />
                )}
              </div>
            </Card>
          )}
          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              variant="primary"
              disabled={source === 'upload' ? files.length === 0 : url.trim() === ''}
              icon={<IconCloudUpload size={16} />}
            >
              {source === 'upload'
                ? files.length > 1
                  ? plural(locale, files.length, { one: t.upload.submitFiles_one, other: t.upload.submitFiles_other })
                  : t.upload.submitFile
                : t.upload.submitImport}
            </Button>
            <Button variant="ghost" onClick={() => navigate('/videos')}>{t.common.cancel}</Button>
            <p className="text-xs leading-relaxed text-fg-subtle">{t.upload.keepTabOpen}</p>
          </div>
        </aside>
      </form>
    </>
  );
}
