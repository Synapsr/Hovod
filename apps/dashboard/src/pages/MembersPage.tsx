import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { getUser } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { useServerConfig } from '../lib/server-config.js';
import type { OrgInvitation, OrgMember } from '../lib/types.js';
import { useSubscription } from '../components/SubscriptionGate.js';
import { PlanUsage, QueryBlock, useExpiryClock } from '../components/team/Controls.js';
import { InviteDialog, type CreatedInvite, type InviteAction } from '../components/team/InviteDialog.js';
import { MemberList, RoleBadge } from '../components/team/MemberList.js';
import { canAssignRole } from '../components/team/permissions.js';
import { Badge, Button, ConfirmDialog, EmptyState, IconPlus, IconUsers } from '../components/ui/index.js';

// The API replaces all open invitations for the address, even on a fresh invite.
export function updateLinks(links: Record<string, CreatedInvite>, email: string, created?: CreatedInvite) {
  const next = Object.fromEntries(Object.entries(links).filter(([, link]) => link.email !== email));
  if (created) next[created.id] = created;
  return next;
}

export function MembersPage() {
  const user = getUser();
  return <OrganizationMembers key={user?.org} user={user} />;
}

function OrganizationMembers({ user }: { user: ReturnType<typeof getUser> }) {
  const { t, fmt } = useT();
  const m = t.members;
  const client = useQueryClient();
  const orgId = user?.org;
  const { me, cloud, entitlement } = useSubscription();
  const { emailEnabled } = useServerConfig();
  const heading = useRef<HTMLHeadingElement>(null);
  const [action, setAction] = useState<InviteAction | null>(null);
  const [revoke, setRevoke] = useState<OrgInvitation | null>(null);
  // Only POST returns the raw link. Keep it in memory for this page visit.
  const [links, setLinks] = useState<Record<string, CreatedInvite>>({});
  const url = `/v1/orgs/${orgId}`;
  const members = useQuery({
    queryKey: ['members', orgId], enabled: !!orgId,
    queryFn: () => api<OrgMember[]>(`${url}/members`),
  });
  const role = members.data?.find(member => member.userId === user?.sub)?.role ?? me?.org.role ?? 'member';
  const canView = role === 'owner' || role === 'admin';
  const canManage = canView && entitlement !== 'readonly';
  const invitationsKey = ['invitations', orgId];
  const invitations = useQuery({
    queryKey: invitationsKey, enabled: !!orgId && canView,
    queryFn: () => api<OrgInvitation[]>(`${url}/invitations`),
  });
  // Cloud only: the plan's seat count, `null` when the plan sets no member limit.
  const limits = cloud ? me?.limits : undefined;
  const limit = limits ? limits.members : undefined;
  const usage = useQuery({
    queryKey: ['seat-usage', orgId], enabled: !!orgId && !canView && limit !== undefined,
    queryFn: () => api<{ usage: { members: number; pendingInvitations: number } }>(`${url}/usage`),
  });
  const now = useExpiryClock(invitations.data);
  const pending = invitations.data?.filter(invite => Date.parse(invite.expiresAt) > now);
  const seats = members.data && pending ? members.data.length + pending.length : undefined;
  const full = limit != null && seats != null && seats >= limit;
  const count = members.data?.length;
  const refresh = () => client.invalidateQueries({ queryKey: invitationsKey });
  const plan = (used: number) => limit !== undefined && (
    <PlanUsage count={used} limit={limit} label={m.seats} openLabel={m.seatsNoLimit}
      warning={t.billing.limitMembers} testId="members-limit" />
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page-title" ref={heading} tabIndex={-1}>{m.title}</h1>
          {count != null && <p className="mt-1 text-sm text-fg-muted">
            {fmt.plural(count, m.subtitle)}
          </p>}
        </div>
        {canManage && <Button variant="primary" icon={<IconPlus />} disabled={full || (limit != null && seats == null)}
          onClick={() => setAction({ type: 'create' })}>{m.inviteMember}</Button>}
      </header>
      {limit !== undefined && (canView
        ? seats != null && plan(seats)
        : <QueryBlock query={usage} error={t.common.failedToLoad}>{data => plan(data.usage.members + data.usage.pendingInvitations)}</QueryBlock>)}
      <QueryBlock query={members} error={m.failedLoad}>{list => list.length
        ? <MemberList members={list} actor={canManage ? role : 'member'} afterRemove={() => heading.current?.focus()} />
        : <EmptyState title={m.noMembers} icon={<IconUsers />} />}
      </QueryBlock>

      {canView && (
        <section className="mt-9 space-y-3" data-testid="pending-invitations">
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            {m.pendingInvitations} {pending && <Badge mono>{fmt.integer(pending.length)}</Badge>}
          </h2>
          <QueryBlock query={invitations} error={m.failedLoadInvitations}>{() => !pending?.length
            ? <EmptyState title={m.noPendingInvitations} />
            : <ul className="divide-y divide-border rounded-lg border border-border">
              {pending.map(invite => {
                const link = links[invite.id];
                const canResend = canManage && canAssignRole(role, invite.role);
                return (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold [overflow-wrap:anywhere]">{invite.email}</span>
                        <RoleBadge role={invite.role} />
                      </div>
                      <time className="block text-xs text-fg-muted" dateTime={invite.expiresAt} title={fmt.date(invite.expiresAt)}>
                        {Date.parse(invite.expiresAt) - now < 60_000
                          ? m.expiresSoon
                          : m.invitationExpires.replace('{when}', fmt.relativeTime(invite.expiresAt))}
                      </time>
                    </div>
                    {canManage && <div className="flex flex-wrap gap-2">
                      {link && <Button size="sm" aria-label={`${m.inviteLink} ${invite.email}`}
                        onClick={() => setAction({ type: 'link', invite: link })}>{m.inviteLink}</Button>}
                      {canResend && <Button size="sm" aria-label={`${emailEnabled ? m.resend : m.replaceLink} ${invite.email}`}
                        onClick={() => setAction({ type: 'resend', invite })}>
                        {emailEnabled ? m.resend : m.replaceLink}
                      </Button>}
                      <Button variant="ghost" size="sm" className="text-danger!"
                        aria-label={`${m.revokeInvitation} ${invite.email}`} onClick={() => setRevoke(invite)}>{m.revokeInvitation}</Button>
                    </div>}
                  </li>
                );
              })}
            </ul>}
          </QueryBlock>
        </section>
      )}

      {action && canManage && <InviteDialog action={action} actor={role} url={`${url}/members/invite`}
        onClose={() => {
          if (action.type === 'link') heading.current?.focus();
          setAction(null);
        }}
        onCreated={invite => {
          setLinks(previous => updateLinks(previous, invite.email, invite));
          setAction({ type: 'link', invite });
          void refresh();
        }} />}
      {revoke && canManage && <ConfirmDialog title={m.revokeInvitation} confirmLabel={m.revokeInvitation}
        description={<span className="[overflow-wrap:anywhere]">{m.revokeInvitationConfirm.replace('{email}', () => revoke.email)}</span>}
        onClose={() => setRevoke(null)} onConfirm={async () => {
          try {
            await api(`${url}/invitations/${revoke.id}`, { method: 'DELETE' });
          } catch {
            throw new Error(m.failedRevokeInvite);
          }
          setLinks(previous => updateLinks(previous, revoke.email));
          await refresh();
          setRevoke(null);
          heading.current?.focus();
        }} />}
    </div>
  );
}
