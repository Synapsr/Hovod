/* Development-only page (see App.tsx): every kit component, in both themes, for
   visual review. Section names are component names; demo copy reuses the app's
   translations. Not part of production builds. */
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import { useForcedTheme } from '../../lib/theme.js';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  CopyField,
  DropdownMenu,
  EmptyState,
  IconButton,
  IconCloudUpload,
  IconDownload,
  IconEllipsis,
  IconPencil,
  IconPlus,
  IconShare,
  IconTrash,
  IconVideo,
  Input,
  Kbd,
  MenuGroup,
  MenuItem,
  MenuLinkItem,
  MenuRadioItem,
  MenuSeparator,
  Modal,
  ModalBody,
  ModalFooter,
  ProgressBar,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  TabPanel,
  Tabs,
  Textarea,
  ThemeScope,
  Tooltip,
  useToast,
} from '../../components/ui/index.js';

const STATUSES = ['created', 'uploaded', 'queued', 'processing', 'ready', 'error'] as const;

function Section({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <Card className={wide ? 'min-w-0 md:col-span-2' : 'min-w-0'}>
      <h2 className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.085em] text-fg-subtle">{title}</h2>
      {children}
    </Card>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

function Kit({ theme, searchShortcut }: { theme: 'dark' | 'light'; searchShortcut: boolean }) {
  const { t } = useT();
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('Product launch — Q4 keynote');
  const [notes, setNotes] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [comments, setComments] = useState(true);
  const [downloads, setDownloads] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [muted, setMuted] = useState(false);
  const [tab, setTab] = useState('all');
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sort, setSort] = useState('newest');
  const [loading, setLoading] = useState(false);
  const id = (name: string) => `${theme}-${name}`;

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <Section title="Button · IconButton" wide>
        <div className="space-y-3">
          <Row>
            <Button variant="primary" icon={<IconPlus size={16} />}>{t.videos.newVideo}</Button>
            <Button variant="secondary" icon={<IconShare size={16} />}>{t.common.copy}</Button>
            <Button variant="ghost">{t.common.cancel}</Button>
            <Button variant="danger" icon={<IconTrash size={16} />}>{t.common.delete}</Button>
            <Button variant="link">{t.common.retry}</Button>
          </Row>
          <Row>
            <Button variant="primary" size="sm">{t.common.save}</Button>
            <Button variant="secondary" size="sm">{t.common.edit}</Button>
            <Button variant="ghost" size="sm">{t.common.dismiss}</Button>
            <Button variant="danger" size="sm">{t.common.remove}</Button>
            <Button
              variant="primary"
              loading={loading}
              onClick={() => { setLoading(true); window.setTimeout(() => setLoading(false), 1500); }}
            >
              {loading ? t.common.saving : t.common.saveChanges}
            </Button>
            <Button variant="secondary" disabled>{t.common.upgrade}</Button>
          </Row>
          <Row>
            <IconButton label={t.common.edit} icon={<IconPencil size={17} />} variant="secondary" />
            <IconButton label={t.common.download} icon={<IconDownload size={17} />} />
            <IconButton label={t.ui.moreActions} icon={<IconEllipsis size={18} />} size="sm" />
            <IconButton label={t.common.delete} icon={<IconTrash size={17} />} variant="danger" />
          </Row>
        </div>
      </Section>

      <Section title="Input · Textarea · Select">
        <div className="space-y-4">
          <Input label={t.videoSettings.title} value={title} onChange={(e) => setTitle(e.target.value)} hint={`${title.length}/200`} />
          <Input label={t.auth.email} type="email" defaultValue="not-an-email" error={t.auth.emailPlaceholder} />
          <Textarea label={t.videoSettings.description} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          <Select label={t.settings.publicTheme} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="public">{t.nav.themeDark}</option>
            <option value="unlisted">{t.nav.themeLight}</option>
          </Select>
        </div>
      </Section>

      <Section title="SearchInput · Kbd">
        <div className="space-y-4">
          <SearchInput
            label={t.videos.search}
            placeholder={t.videos.search}
            value={query}
            onValueChange={setQuery}
            shortcut={searchShortcut}
          />
          <Row>
            <Kbd>/</Kbd>
            <Kbd>Esc</Kbd>
            <span className="text-sm text-fg-muted">
              <Kbd>⌘</Kbd> <Kbd>K</Kbd>
            </span>
          </Row>
        </div>
      </Section>

      <Section title="Switch · Checkbox">
        <div className="space-y-4">
          <Switch label={t.videoSettings.showComments} description={t.videoSettings.showCommentsDesc} checked={comments} onCheckedChange={setComments} />
          <Switch label={t.videoSettings.allowDownload} checked={downloads} onCheckedChange={setDownloads} />
          <Switch label={t.share.loop} checked={false} onCheckedChange={() => {}} disabled size="sm" />
          <div className="flex flex-wrap gap-5 pt-1">
            <Checkbox label={t.share.autoplay} checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
            <Checkbox label={t.share.muted} checked={muted} onChange={(e) => setMuted(e.target.checked)} />
            <Checkbox label={t.share.captions} disabled />
          </div>
        </div>
      </Section>

      <Section title="Badge · Avatar">
        <div className="space-y-4">
          <Row>
            <Badge>{t.members.member}</Badge>
            <Badge tone="accent">{t.plans.pro}</Badge>
            <Badge tone="warning">{t.plans.business}</Badge>
            <Badge tone="success">{t.status.ready}</Badge>
            <Badge tone="danger">{t.status.error}</Badge>
            <Badge tone="info">{t.status.uploaded}</Badge>
            <Badge tone="accent" variant="solid" mono>7</Badge>
            <Badge mono>1080p</Badge>
          </Row>
          <Row>
            <Avatar name="Alex Martin" />
            <Avatar name="Camille" size="sm" />
            <Avatar name="Acme Studio" shape="square" size="lg" />
          </Row>
        </div>
      </Section>

      <Section title="StatusBadge" wide>
        <div className="space-y-4">
          <Row>
            {STATUSES.map((s) => (
              <StatusBadge key={s} status={s} appearance="inline" percent={s === 'processing' ? 64 : undefined} />
            ))}
          </Row>
          <Row>
            {STATUSES.map((s) => (
              <StatusBadge key={s} status={s} percent={s === 'processing' ? 64 : undefined} />
            ))}
          </Row>
          <StatusBadge status="error" appearance="inline" reason={t.common.somethingWentWrong} />
        </div>
      </Section>

      <Section title="Tabs" wide>
        <Tabs
          label={t.videos.title}
          param={theme === 'dark' ? 'status' : undefined}
          value={theme === 'dark' ? undefined : tab}
          onValueChange={setTab}
          items={[
            { value: 'all', label: t.videos.title, count: 7 },
            { value: 'ready', label: t.status.ready, count: 5 },
            { value: 'processing', label: t.status.processing, count: 1 },
            { value: 'error', label: t.status.error, count: 1 },
          ]}
          end={
            <DropdownMenu
              align="end"
              trigger={(props) => (
                <Button {...props} variant="ghost" size="sm">
                  {sort === 'newest' ? t.nav.themeDark : t.nav.themeLight}
                </Button>
              )}
            >
              <MenuRadioItem checked={sort === 'newest'} onSelect={() => setSort('newest')}>{t.nav.themeDark}</MenuRadioItem>
              <MenuRadioItem checked={sort === 'oldest'} onSelect={() => setSort('oldest')}>{t.nav.themeLight}</MenuRadioItem>
            </DropdownMenu>
          }
        >
          {['all', 'ready', 'processing', 'error'].map((v) => (
            <TabPanel key={v} value={v} className="pt-4 text-sm text-fg-muted">
              {v === 'processing'
                ? <ProgressBar label={t.status.processing} value={64} />
                : <StatusBadge status={v === 'all' ? 'ready' : v} appearance="inline" />}
            </TabPanel>
          ))}
        </Tabs>
      </Section>

      <Section title="Modal · ConfirmDialog · DropdownMenu · Tooltip · Toast" wide>
        <Row>
          <Button data-testid={id('open-modal')} onClick={() => setModal(true)}>{t.videoSettings.title}</Button>
          <Button data-testid={id('open-confirm')} variant="danger" icon={<IconTrash size={16} />} onClick={() => setConfirm(true)}>
            {t.common.delete}
          </Button>
          <DropdownMenu
            trigger={(props) => (
              <IconButton {...props} data-testid={id('open-menu')} label={t.ui.moreActions} icon={<IconEllipsis size={18} />} variant="secondary" />
            )}
          >
            <MenuItem icon={<IconPencil size={16} />} hint="E">{t.common.edit}</MenuItem>
            <MenuItem icon={<IconShare size={16} />}>{t.common.copy}</MenuItem>
            <MenuItem icon={<IconDownload size={16} />} disabled>{t.common.download}</MenuItem>
            <MenuLinkItem href="https://github.com/Synapsr/Hovod" external>GitHub</MenuLinkItem>
            <MenuSeparator />
            <MenuGroup label={t.nav.appearance}>
              <MenuRadioItem checked onSelect={() => {}}>{t.nav.themeDark}</MenuRadioItem>
              <MenuRadioItem checked={false} onSelect={() => {}}>{t.nav.themeLight}</MenuRadioItem>
            </MenuGroup>
            <MenuSeparator />
            <MenuItem icon={<IconTrash size={16} />} tone="danger">{t.common.delete}</MenuItem>
          </DropdownMenu>
          <Tooltip content={t.ui.copiedToClipboard}>
            <Button variant="ghost">{t.common.copy}</Button>
          </Tooltip>
          <Button data-testid={id('toast-success')} variant="secondary" onClick={() => toast({ tone: 'success', title: t.ui.copiedToClipboard })}>
            {t.common.save}
          </Button>
          <Button
            data-testid={id('toast-error')}
            variant="secondary"
            onClick={() => toast({ tone: 'danger', title: t.common.somethingWentWrong, description: t.ui.copyFailed, action: { label: t.common.retry, onClick: () => {} } })}
          >
            {t.common.retry}
          </Button>
        </Row>
        {modal && (
          <Modal title={t.videoSettings.title} description={t.thumbnailModal.description} onClose={() => setModal(false)}>
            <ModalBody className="space-y-4">
              <Input label={t.videoSettings.title} defaultValue={title} />
              <Switch label={t.videoSettings.showComments} checked={comments} onCheckedChange={setComments} />
            </ModalBody>
            <ModalFooter>
              <Button variant="ghost" onClick={() => setModal(false)}>{t.common.cancel}</Button>
              <Button variant="primary" onClick={() => setModal(false)}>{t.common.saveChanges}</Button>
            </ModalFooter>
          </Modal>
        )}
        {confirm && (
          <ConfirmDialog
            title={t.apiKeys.revokeApiKey}
            description={t.apiKeys.revokeWarning}
            confirmLabel={t.apiKeys.revoke}
            confirmText={title}
            onConfirm={() => new Promise((resolve) => window.setTimeout(resolve, 800)).then(() => setConfirm(false))}
            onClose={() => setConfirm(false)}
          />
        )}
      </Section>

      <Section title="Card">
        <Card padding="sm" className="bg-background">
          <CardHeader title={t.nav.analytics} meta={t.analytics.live} actions={<Button variant="link">{t.nav.analytics}</Button>} />
          <div className="mt-4 grid grid-cols-3 gap-4">
            {[['283', t.analytics.totalViews], ['1h 50m', t.analytics.watchTime], ['56.1%', t.analytics.avgWatched]].map(([value, label]) => (
              <div key={label}>
                <p className="text-xs text-fg-muted">{label}</p>
                <p className="mt-1 text-2xl font-bold tracking-[-0.04em]">{value}</p>
              </div>
            ))}
          </div>
        </Card>
      </Section>

      <Section title="ProgressBar · Skeleton">
        <div className="space-y-5">
          <ProgressBar label={t.status.processing} value={64} />
          <ProgressBar aria-label={t.common.uploading} value={null} size="sm" />
          <ProgressBar label={t.common.uploading} value={100} tone="success" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-[34px] w-[34px] rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      </Section>

      <Section title="EmptyState">
        <div className="space-y-4">
          <EmptyState
            icon={<IconVideo size={28} />}
            title={t.videos.noVideos}
            description={t.videos.noVideosHint}
            action={<Button variant="primary" icon={<IconPlus size={16} />}>{t.videos.newVideo}</Button>}
          />
          <EmptyState dashed icon={<IconCloudUpload size={26} />} title={t.videos.dropToUpload} description={t.videos.dragDrop} />
        </div>
      </Section>

      <Section title="CopyField">
        <div className="space-y-4">
          <CopyField label={t.videoDetail.playbackId} value="qSfRt2B7WPh-Lx8a" />
          <CopyField label={t.share.embedCode} value={'<iframe src="https://hovod.local/embed/qSfRt2B7WPh-Lx8a" allowfullscreen></iframe>'} />
        </div>
      </Section>
    </div>
  );
}

export function UiShowcasePage() {
  const [params] = useSearchParams();
  const only = params.get('theme');
  const single = only === 'dark' || only === 'light' ? only : null;
  useForcedTheme(single);
  const themes: Array<'dark' | 'light'> = single ? [single] : ['dark', 'light'];

  return (
    <div className="min-h-screen bg-background">
      {themes.map((theme, i) => (
        <ThemeScope key={theme} theme={theme} className="bg-background px-4 py-8 text-fg sm:px-10">
          <div className="mx-auto max-w-6xl">
            <header className="mb-6 flex flex-wrap items-baseline gap-3">
              <h1 className="text-page-title">UI kit</h1>
              <span className="font-mono text-xs uppercase tracking-[0.085em] text-fg-subtle">{theme}</span>
            </header>
            <Kit theme={theme} searchShortcut={i === 0} />
          </div>
        </ThemeScope>
      ))}
    </div>
  );
}
