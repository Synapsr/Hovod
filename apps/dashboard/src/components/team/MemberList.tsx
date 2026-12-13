import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { getUser } from '../../lib/auth.js';
import { useT } from '../../lib/i18n/index.js';
import type { OrgMember } from '../../lib/types.js';
import {
  Avatar, Badge, Button, ConfirmDialog, DropdownMenu, IconChevronDown, MenuRadioItem, useToast,
} from '../ui/index.js';
import { canAssignRole, canEditMember } from './permissions.js';

export function RoleBadge({ role }: { role: string }) {
  const { t: { members: m } } = useT();
  if (role === 'owner') return <Badge tone="accent">{m.owner}</Badge>;
  if (role === 'admin') return <Badge tone="info">{m.admin}</Badge>;
  return <Badge>{m.member}</Badge>;
}

export function MemberList({ members, actor, afterRemove }: {
  members: OrgMember[]; actor: string;
  /** Where focus goes once the removed row is gone. */
  afterRemove?: () => void;
}) {
  const { t, fmt } = useT();
  const m = t.members;
  const user = getUser();
  const client = useQueryClient();
  const { toast } = useToast();
  const [target, setTarget] = useState<OrgMember | null>(null);
  const url = `/v1/orgs/${user?.org}/members`;
  const refresh = () => client.invalidateQueries({ queryKey: ['members', user?.org] });
  const change = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      api(`${url}/${id}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
    onSuccess: refresh,
    onError: () => toast({ title: m.failedChangeRole, tone: 'danger' }),
  });

  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border lg:grid lg:grid-cols-[minmax(0,1fr)_10rem_auto] lg:gap-x-3">
        {members.map(member => {
          const self = member.userId === user?.sub;
          const editable = canEditMember(actor, member.role, self);
          const changeable = editable && canAssignRole(actor, member.role === 'admin' ? 'member' : 'admin');
          const roleLabel = member.role === 'admin' ? m.admin : m.member;
          return (
            <li key={member.id} className="grid items-center gap-3 p-4 text-sm sm:grid-cols-[minmax(0,1fr)_auto] lg:col-span-full lg:grid-cols-subgrid">
              <div className="flex items-center gap-3">
                <Avatar name={member.name || member.email} />
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="font-semibold">{member.name || member.email.split('@')[0]} {self && <span className="font-normal text-fg-subtle">{t.common.you}</span>}</p>
                  <p className="text-[13px] text-fg-muted">{member.email}</p>
                </div>
              </div>
              <p className="text-xs text-fg-subtle sm:col-start-1 lg:col-start-auto">
                {m.joined} <time dateTime={member.joinedAt} title={fmt.date(member.joinedAt)}>{fmt.relativeTime(member.joinedAt)}</time>
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-end lg:col-start-auto lg:row-auto">
                {changeable ? (
                  <DropdownMenu align="end" trigger={props => (
                    <Button {...props} size="sm" trailingIcon={<IconChevronDown size={14} />}
                      aria-label={`${m.role} · ${member.email} · ${roleLabel}`} loading={change.isPending && change.variables.id === member.id}>
                      {roleLabel}
                    </Button>
                  )}>
                    {(['member', 'admin'] as const).map(role => (
                      <MenuRadioItem key={role} checked={member.role === role} onSelect={() => {
                        if (role !== member.role && canAssignRole(actor, role)) change.mutate({ id: member.id, role });
                      }}>{m[role]}</MenuRadioItem>
                    ))}
                  </DropdownMenu>
                ) : <RoleBadge role={member.role} />}
                {editable && <Button variant="ghost" size="sm" className="text-danger!"
                  aria-label={`${t.common.remove} ${member.email}`} onClick={() => setTarget(member)}>{t.common.remove}</Button>}
              </div>
            </li>
          );
        })}
      </ul>
      {target && <ConfirmDialog title={m.removeMember} confirmLabel={m.removeMember} onClose={() => setTarget(null)}
        description={<span className="[overflow-wrap:anywhere]">{m.removeConfirm.replace('{name}', () => target.email)} {m.removeWarning}</span>}
        onConfirm={async () => {
          try {
            await api(`${url}/${target.id}`, { method: 'DELETE' });
          } catch {
            throw new Error(m.failedRemove);
          }
          void client.invalidateQueries({ queryKey: ['api-keys', user?.org] });
          await refresh();
          setTarget(null);
          afterRemove?.();
        }} />}
    </>
  );
}
