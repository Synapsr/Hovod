import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from '../lib/api.js';
import { getUser } from '../lib/auth.js';
import { timeAgo } from '../lib/helpers.js';
import { Modal } from '../components/Modal.js';
import { CopyField } from '../components/CopyField.js';
import { useSubscription } from '../components/SubscriptionGate.js';
import { useT } from '../lib/i18n/index.js';
import type { Translations } from '../lib/i18n/index.js';
import type { InviteResult, OrgInvitation, OrgMember } from '../lib/types.js';

/* ─── Role Helpers ───────────────────────────────────────── */

const ROLE_STYLE: Record<string, string> = {
  owner:  'text-warning bg-warning-subtle border-warning-border',
  admin:  'text-accent-text bg-accent/10 border-accent-emphasis/20',
  member: 'text-fg-muted bg-surface-raised border-border-strong/60',
};

function RoleBadge({ role, t }: { role: string; t: Translations }) {
  const className = ROLE_STYLE[role] ?? ROLE_STYLE.member!;
  const labels: Record<string, string> = {
    owner: t.members.owner,
    admin: t.members.admin,
    member: t.members.member,
  };
  const label = labels[role] ?? labels.member;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${className}`}>
      {label}
    </span>
  );
}

function MemberAvatar({ name, email }: { name: string | null; email: string }) {
  const initial = (name ?? email).charAt(0).toUpperCase();
  return (
    <div className="w-8 h-8 rounded-full bg-accent/20 border border-accent-emphasis/30 flex items-center justify-center shrink-0">
      <span className="text-xs font-semibold text-accent-text">{initial}</span>
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────── */

export function MembersPage() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const currentUser = getUser();
  const orgId = currentUser?.org;

  const { me, cloud } = useSubscription();

  const [actionError, setActionError] = useState('');
  /** Set when the API answers 402 { code: 'members_limit' } — the plan is full. */
  const [limitReached, setLimitReached] = useState(false);

  // Invite dialog
  const [showAdd, setShowAdd] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState<'admin' | 'member'>('member');
  /** The invitation that was just created — its link stays on screen to be copied. */
  const [sentInvite, setSentInvite] = useState<InviteResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Invitation revoke confirmation
  const [revokeInvite, setRevokeInvite] = useState<OrgInvitation | null>(null);
  const [invitedEmail, setInvitedEmail] = useState('');

  // Remove confirmation
  const [removeTarget, setRemoveTarget] = useState<OrgMember | null>(null);

  // Role change
  const [roleMenuOpen, setRoleMenuOpen] = useState<string | null>(null);

  const queryKey = ['members', orgId];
  const invitationsKey = ['invitations', orgId];

  const { data: members, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: () => api<OrgMember[]>(`/v1/orgs/${orgId}/members`),
    enabled: !!orgId,
  });

  const { data: invitations, isError: invitationsError } = useQuery({
    queryKey: invitationsKey,
    queryFn: () => api<OrgInvitation[]>(`/v1/orgs/${orgId}/invitations`),
    enabled: !!orgId,
  });
  const pending = invitations ?? [];

  const myRole = members?.find((m) => m.userId === currentUser?.sub)?.role ?? 'member';
  const canManage = myRole === 'owner' || myRole === 'admin';

  const roleLabels: Record<string, string> = {
    owner: t.members.owner,
    admin: t.members.admin,
    member: t.members.member,
  };

  const addMutation = useMutation({
    mutationFn: (vars: { email: string; role: string }) => api<InviteResult>(
      `/v1/orgs/${orgId}/members/invite`,
      { method: 'POST', body: JSON.stringify(vars) },
    ),
    onSuccess: (result, vars) => {
      setSentInvite({ ...result, invitation: result.invitation ?? undefined });
      setInvitedEmail(vars.email);
      setAddEmail('');
      setAddRole('member');
      setShowAdd(false);
      setActionError('');
      setLimitReached(false);
      queryClient.invalidateQueries({ queryKey: invitationsKey });
    },
    onError: (err) => {
      // 402 members_limit is a plan answer, not a failure to explain away.
      if (err instanceof ApiError && err.status === 402 && err.code === 'members_limit') {
        setLimitReached(true);
        setShowAdd(false);
        return;
      }
      setActionError(err instanceof Error ? err.message : t.members.failedInvite);
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: string) => api(`/v1/orgs/${orgId}/invitations/${inviteId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRevokeInvite(null);
      setActionError('');
      queryClient.invalidateQueries({ queryKey: invitationsKey });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : t.members.failedRevokeInvite),
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) => api(`/v1/orgs/${orgId}/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRemoveTarget(null);
      setActionError('');
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : t.members.failedRemove),
  });

  const roleMutation = useMutation({
    mutationFn: (vars: { memberId: string; role: string }) => api(`/v1/orgs/${orgId}/members/${vars.memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: vars.role }),
    }),
    onSuccess: () => {
      setRoleMenuOpen(null);
      setActionError('');
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : t.members.failedChangeRole),
  });

  // Close role dropdown when clicking outside
  useEffect(() => {
    if (!roleMenuOpen) return;
    const close = () => setRoleMenuOpen(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [roleMenuOpen]);

  /* Loading skeleton */
  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto" aria-busy="true">
        <div className="flex items-center justify-between mb-8">
          <div>
            <div className="h-6 w-32 bg-surface-raised rounded animate-pulse" />
            <div className="h-4 w-48 bg-surface-raised/60 rounded animate-pulse mt-2" />
          </div>
          <div className="h-9 w-32 bg-surface-raised rounded-lg animate-pulse" />
        </div>
        <div className="bg-surface/60 border border-border/60 rounded-xl overflow-hidden">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-5 py-4 border-b border-border/20 last:border-b-0 animate-pulse">
              <div className="w-8 h-8 rounded-full bg-surface-raised" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-32 bg-surface-raised rounded" />
                <div className="h-3 w-48 bg-surface-raised/60 rounded" />
              </div>
              <div className="h-5 w-16 bg-surface-raised rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* Load failure — an error is not an org without members */
  if (isError || !members) {
    return (
      <div className="max-w-3xl mx-auto py-20 text-center" role="alert">
        <p className="text-sm text-fg-secondary">{t.members.failedLoad}</p>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="mt-4 h-9 px-4 text-sm font-medium rounded-lg bg-surface-raised text-fg-body hover:bg-surface-hover transition-colors disabled:opacity-50"
        >
          {isFetching ? t.common.loading : t.common.retry}
        </button>
      </div>
    );
  }

  const closeAdd = () => { setShowAdd(false); setAddEmail(''); setAddRole('member'); };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-semibold text-fg">{t.members.title}</h1>
          <p className="text-sm text-fg-subtle mt-1">
            {t.members.subtitle.replace('{count}', String(members.length))}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowAdd(true)}
            className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors flex items-center gap-2"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t.members.inviteMember}
          </button>
        )}
      </div>

      {/* Plan limit (cloud only) */}
      {limitReached && (
        <div className="text-xs text-warning-emphasis bg-warning-subtle border border-warning-border rounded-lg px-3 py-2 mb-6" role="alert" data-testid="members-limit">
          {t.billing.limitMembers}
          {me?.limits ? ' ' + t.members.membersLimit.replace('{limit}', String(me.limits.members)) : ''}
        </div>
      )}

      {/* Invitation just created — the link is the fallback when email is off */}
      {sentInvite && (
        <div className="p-4 bg-success-subtle border border-success-border rounded-xl mb-6" data-testid="invite-sent">
          <p className="text-sm font-medium text-success mb-1">{t.members.inviteSent}</p>
          <p className="text-xs text-success/70 mb-3">
            {sentInvite.emailSent === false
              ? t.members.inviteNotEmailed
              : t.members.inviteEmailed.replace('{email}', invitedEmail)}
          </p>
          <CopyField
            label={t.members.inviteLink}
            value={sentInvite.inviteUrl}
            copied={copied}
            onCopy={() => {
              navigator.clipboard.writeText(sentInvite.inviteUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          />
          <button
            onClick={() => { setSentInvite(null); setCopied(false); }}
            className="text-xs text-fg-subtle hover:text-fg-muted mt-3 transition-colors"
          >
            {t.common.dismiss}
          </button>
        </div>
      )}

      {/* Error */}
      {actionError && (
        <div className="flex items-center justify-between text-xs text-danger bg-danger-subtle border border-danger-border rounded-lg px-3 py-2 mb-6" role="alert">
          <span>{actionError}</span>
          <button onClick={() => setActionError('')} className="text-danger-solid hover:text-danger ml-3">{t.common.dismiss}</button>
        </div>
      )}

      {/* Members list — Desktop */}
      <div className="hidden sm:block bg-surface/60 border border-border/60 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[1fr_100px_100px_80px] px-5 py-3 border-b border-border/40 bg-surface/40">
          <span className="text-[11px] font-medium text-fg-subtle uppercase tracking-wider">{t.members.member}</span>
          <span className="text-[11px] font-medium text-fg-subtle uppercase tracking-wider">{t.members.role}</span>
          <span className="text-[11px] font-medium text-fg-subtle uppercase tracking-wider">{t.members.joined}</span>
          <span />
        </div>
        {members.map((member) => {
          const isOwner = member.role === 'owner';
          const isMe = member.userId === currentUser?.sub;

          return (
            <div
              key={member.id}
              className="grid grid-cols-[1fr_100px_100px_80px] items-center px-5 py-3 border-b border-border/20 last:border-b-0 hover:bg-surface-raised/20 transition-colors"
            >
              {/* User info */}
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar name={member.name} email={member.email} />
                <div className="min-w-0">
                  <p className="text-sm text-fg-body truncate">
                    {member.name ?? member.email.split('@')[0]}
                    {isMe && <span className="text-fg-faint ml-1.5">{t.common.you}</span>}
                  </p>
                  <p className="text-xs text-fg-subtle truncate">{member.email}</p>
                </div>
              </div>

              {/* Role badge with optional dropdown */}
              <div className="relative">
                {canManage && !isOwner && !isMe ? (
                  <button
                    onClick={(e) => { e.stopPropagation(); setRoleMenuOpen(roleMenuOpen === member.id ? null : member.id); }}
                    className="group flex items-center gap-1"
                    aria-expanded={roleMenuOpen === member.id}
                    disabled={roleMutation.isPending}
                  >
                    <RoleBadge role={member.role} t={t} />
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-fg-faint group-hover:text-fg-muted transition-colors">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                ) : (
                  <RoleBadge role={member.role} t={t} />
                )}

                {/* Role dropdown */}
                {roleMenuOpen === member.id && (
                  <div className="absolute z-20 top-full left-0 mt-1 w-32 bg-surface border border-border rounded-lg shadow-xl overflow-hidden">
                    {['admin', 'member'].map((role) => (
                      <button
                        key={role}
                        onClick={(e) => { e.stopPropagation(); roleMutation.mutate({ memberId: member.id, role }); }}
                        disabled={roleMutation.isPending || member.role === role}
                        className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors ${
                          member.role === role
                            ? 'text-fg-faint cursor-default'
                            : 'text-fg-secondary hover:bg-surface-raised'
                        }`}
                      >
                        {roleLabels[role] ?? role}
                        {member.role === role && <span className="text-fg-disabled ml-1">{t.common.current}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Join date */}
              <span className="text-xs text-fg-subtle">{timeAgo(member.joinedAt, t.time)}</span>

              {/* Actions */}
              <div className="text-right">
                {canManage && !isOwner && !isMe && (
                  <button
                    onClick={() => setRemoveTarget(member)}
                    className="text-xs text-danger-solid/70 hover:text-danger transition-colors"
                  >
                    {t.common.remove}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Members list — Mobile */}
      <div className="sm:hidden space-y-3">
        {members.map((member) => {
          const isOwner = member.role === 'owner';
          const isMe = member.userId === currentUser?.sub;

          return (
            <div key={member.id} className="p-4 bg-surface/60 border border-border/60 rounded-xl">
              <div className="flex items-start gap-3">
                <MemberAvatar name={member.name} email={member.email} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-fg-body truncate">
                      {member.name ?? member.email.split('@')[0]}
                      {isMe && <span className="text-fg-faint ml-1">{t.common.you}</span>}
                    </p>
                    <RoleBadge role={member.role} t={t} />
                  </div>
                  <p className="text-xs text-fg-subtle truncate mt-0.5">{member.email}</p>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[11px] text-fg-faint">{t.members.joined} {timeAgo(member.joinedAt, t.time)}</span>
                    {canManage && !isOwner && !isMe && (
                      <button
                        onClick={() => setRemoveTarget(member)}
                        className="text-xs text-danger-solid/70 hover:text-danger transition-colors"
                      >
                        {t.common.remove}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Pending invitations ─── */}
      {canManage && (
        <section className="mt-8" data-testid="pending-invitations">
          <h2 className="text-sm font-semibold text-fg-secondary mb-3">{t.members.pendingInvitations}</h2>
          {invitationsError ? (
            <p className="text-xs text-fg-subtle">{t.members.failedLoadInvitations}</p>
          ) : pending.length === 0 ? (
            <p className="text-xs text-fg-faint">{t.members.noPendingInvitations}</p>
          ) : (
            <div className="bg-surface/60 border border-border/60 rounded-xl overflow-hidden">
              {pending.map((invite) => (
                <div
                  key={invite.id}
                  className="flex items-center gap-3 px-5 py-3 border-b border-border/20 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg-body truncate">{invite.email}</p>
                    <p className="text-[11px] text-fg-faint">
                      {t.members.invitationExpires.replace('{when}', timeAgo(invite.expiresAt, t.time))}
                    </p>
                  </div>
                  <RoleBadge role={invite.role} t={t} />
                  <button
                    onClick={() => setRevokeInvite(invite)}
                    className="text-xs text-danger-solid/70 hover:text-danger transition-colors"
                  >
                    {t.members.revokeInvitation}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ─── Revoke invitation dialog ─── */}
      {revokeInvite && (
        <Modal
          title={t.members.revokeInvitation}
          onClose={() => setRevokeInvite(null)}
          dismissible={!revokeInviteMutation.isPending}
          align="center"
          size="sm"
          showHeader={false}
        >
          <div className="p-6">
            <h2 className="text-base font-semibold text-fg-soft text-center mb-1">{t.members.revokeInvitation}</h2>
            <p className="text-xs text-fg-subtle text-center mb-5">
              {t.members.revokeInvitationConfirm.replace('{email}', revokeInvite.email)}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRevokeInvite(null)}
                disabled={revokeInviteMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg text-fg-muted hover:text-fg-body hover:bg-surface-raised transition-colors"
              >
                {t.common.cancel}
              </button>
              <button
                onClick={() => revokeInviteMutation.mutate(revokeInvite.id)}
                disabled={revokeInviteMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg bg-danger-solid text-danger-foreground hover:bg-danger-hover transition-colors disabled:opacity-40"
              >
                {revokeInviteMutation.isPending ? t.members.revokingInvitation : t.members.revokeInvitation}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ─── Invite dialog ─── */}
      {showAdd && (
        <Modal
          title={t.members.inviteMember}
          onClose={closeAdd}
          dismissible={!addMutation.isPending}
          align="center"
          showHeader={false}
        >
          <div className="p-6">
            <h2 className="text-base font-semibold text-fg-soft mb-1">{t.members.inviteMember}</h2>
            <p className="text-xs text-fg-subtle mb-5">{t.members.inviteMemberDesc}</p>
            {cloud && me?.limits && (
              <p className="text-[11px] text-fg-faint -mt-4 mb-5">
                {t.members.membersLimit.replace('{limit}', String(me.limits.members))}
              </p>
            )}

            <label className="text-xs font-medium text-fg-muted block mb-1.5" htmlFor="add-member-email">{t.auth.email}</label>
            <input
              id="add-member-email"
              type="email"
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && addEmail.trim()) addMutation.mutate({ email: addEmail.trim(), role: addRole }); }}
              placeholder={t.members.emailPlaceholder}
              autoFocus
              className="w-full h-10 px-3 text-sm bg-surface-raised/60 border border-border-strong/60 rounded-lg text-fg-body placeholder-fg-faint outline-none focus:border-focus-ring/60 transition-colors"
              disabled={addMutation.isPending}
            />

            <label className="text-xs font-medium text-fg-muted block mt-4 mb-1.5">{t.members.role}</label>
            <div className="flex gap-2">
              {(['member', 'admin'] as const).map((role) => (
                <button
                  key={role}
                  onClick={() => setAddRole(role)}
                  disabled={addMutation.isPending || (role === 'admin' && myRole !== 'owner')}
                  aria-pressed={addRole === role}
                  className={`flex-1 h-10 text-sm font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    addRole === role
                      ? 'bg-accent/20 border-accent-emphasis/40 text-accent-text'
                      : 'bg-surface-raised/40 border-border-strong/60 text-fg-muted hover:text-fg-secondary hover:border-border-hover'
                  }`}
                >
                  {roleLabels[role] ?? role}
                </button>
              ))}
            </div>
            {myRole !== 'owner' && (
              <p className="text-[11px] text-fg-faint mt-1.5">{t.members.onlyOwners}</p>
            )}

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={closeAdd}
                disabled={addMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg text-fg-muted hover:text-fg-body hover:bg-surface-raised transition-colors"
              >
                {t.common.cancel}
              </button>
              <button
                onClick={() => addMutation.mutate({ email: addEmail.trim(), role: addRole })}
                disabled={!addEmail.trim() || addMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {addMutation.isPending ? t.members.sendingInvite : t.members.sendInvite}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ─── Remove confirmation dialog ─── */}
      {removeTarget && (
        <Modal
          title={t.members.removeMember}
          onClose={() => setRemoveTarget(null)}
          dismissible={!removeMutation.isPending}
          align="center"
          size="sm"
          showHeader={false}
        >
          <div className="p-6">
            <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-danger-subtle border border-danger-border flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-danger" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <line x1="18" y1="8" x2="23" y2="13" />
                <line x1="23" y1="8" x2="18" y2="13" />
              </svg>
            </div>
            <h2 className="text-base font-semibold text-fg-soft text-center mb-1">{t.members.removeMember}</h2>
            <p className="text-xs text-fg-subtle text-center mb-5">
              {t.members.removeConfirm.replace('{name}', removeTarget.name ?? removeTarget.email)}{' '}
              {t.members.removeWarning}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRemoveTarget(null)}
                disabled={removeMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg text-fg-muted hover:text-fg-body hover:bg-surface-raised transition-colors"
              >
                {t.common.cancel}
              </button>
              <button
                onClick={() => removeMutation.mutate(removeTarget.id)}
                disabled={removeMutation.isPending}
                className="h-9 px-4 text-sm font-medium rounded-lg bg-danger-solid text-danger-foreground hover:bg-danger-hover transition-colors disabled:opacity-40"
              >
                {removeMutation.isPending ? t.members.removing : t.members.removeMember}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
