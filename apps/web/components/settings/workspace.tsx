'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { ErrorNote, Field, fieldAria, fieldError, formError, Saved, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { roleLabel, sortMembers } from '@/lib/format';
import type { Member, Workspace } from '@/lib/types';

function CreateWorkspace() {
  const { refresh, selectWorkspace } = useSession();
  const router = useRouter();
  const [name, setName] = useState('');
  const create = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    let created: Workspace | undefined;
    const ok = await create.run(async () => {
      created = await api<Workspace>('/orgs', { body: { name: name.trim() } });
    });
    if (ok && created) {
      setName('');
      await refresh();
      selectWorkspace(created.id);
      router.push('/app');
    }
  }

  const error = fieldError(create.error, 'name');
  return (
    <form className="card stack" onSubmit={submit} noValidate style={{ gap: 14 }}>
      <h2>New workspace</h2>
      <p className="muted">Each workspace has its own members, plan and activity log. You&apos;ll be its owner.</p>
      <ErrorNote error={formError(create.error)} />
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field label="Name" id="new-ws-name" error={error} className="grow">
          <input {...fieldAria('new-ws-name', error)} value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Inc." maxLength={80} />
        </Field>
        <button className="btn" disabled={create.busy || !name.trim()}>
          {create.busy ? 'Creating…' : 'Create workspace'}
        </button>
      </div>
      {!name.trim() && <p className="why-disabled">Type a name to create a workspace.</p>}
    </form>
  );
}

export function WorkspaceTab() {
  const { me, workspace, refresh, selectWorkspace } = useSession();
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const orgId = workspace?.id;
  const isOwner = workspace?.role === 'owner';
  const canRename = workspace?.role === 'owner' || workspace?.role === 'admin';
  const members = useLoad(() => (orgId ? api<Member[]>(`/orgs/${orgId}/members`) : Promise.resolve([])), [orgId]);

  const [orgName, setOrgName] = useState(workspace?.name ?? '');
  useEffect(() => setOrgName(workspace?.name ?? ''), [workspace?.id, workspace?.name]);
  const rename = useAction();
  const [saved, setSaved] = useState(false);
  const [newOwner, setNewOwner] = useState('');
  const danger = useAction();

  if (!workspace || !orgId) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <div className="notice notice-info">You&apos;re not in a workspace. Create one, or ask someone to invite you to theirs.</div>
        <CreateWorkspace />
      </div>
    );
  }
  const ws = workspace;
  const others = sortMembers(members.data ?? []).filter((m) => m.userId !== me.user.id);
  const owners = (members.data ?? []).filter((m) => m.role === 'owner').length;
  const lastOwner = isOwner && owners <= 1;

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (await rename.run(() => api(`/orgs/${orgId}`, { method: 'PATCH', body: { name: orgName.trim() } }))) {
      await refresh();
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    }
  }

  async function transfer() {
    const target = others.find((m) => m.userId === newOwner);
    if (!target) return;
    const ok = await confirm({
      title: `Make ${target.name} the owner of ${ws.name}?`,
      body: 'They get billing and every other owner power. You become an admin, and only an owner can make you an owner again.',
      confirmLabel: 'Hand over',
      danger: true,
    });
    if (!ok) return;
    if (await danger.run(() => api(`/orgs/${orgId}/transfer`, { body: { userId: target.userId } }))) {
      setNewOwner('');
      await Promise.all([refresh(), members.reload()]);
      toast(`${target.name} owns ${ws.name} now. You're an admin.`);
    }
  }

  async function leave() {
    const ok = await confirm({
      title: `Leave ${ws.name}?`,
      body: 'You lose access straight away. Someone will need to invite you again to come back.',
      confirmLabel: 'Leave workspace',
      danger: true,
    });
    if (!ok) return;
    if (await danger.run(() => api(`/orgs/${orgId}/members/${me.user.id}`, { method: 'DELETE' }))) {
      await refresh();
      router.push('/app');
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Delete ${ws.name} for good?`,
      body: 'Members lose access, the paid plan is cancelled, and pending invitations, API keys, webhooks and the activity log are deleted. This can’t be undone.',
      confirmLabel: 'Delete workspace',
      danger: true,
      typeToConfirm: { label: `Type ${ws.name} to confirm`, expected: ws.name },
    });
    if (!ok) return;
    if (await danger.run(() => api(`/orgs/${orgId}/delete`, { body: { confirmName: ws.name } }))) {
      const next = me.workspaces.find((w) => w.id !== orgId);
      if (next) selectWorkspace(next.id);
      await refresh();
      toast(`Deleted ${ws.name}.`);
      router.push('/app');
    }
  }

  const nameError = fieldError(rename.error, 'name');

  return (
    <div className="stack" style={{ gap: 16 }}>
      <form className="card stack" onSubmit={saveName} noValidate style={{ gap: 14 }}>
        <span className="eyebrow">Current workspace</span>
        <h2 style={{ marginTop: -8 }}>{ws.name}</h2>
        <ErrorNote error={formError(rename.error)} />
        <Field label="Workspace name" id="ws-name" error={nameError} hint={canRename ? undefined : 'Only owners and admins can rename the workspace.'}>
          <input
            {...fieldAria('ws-name', nameError, !canRename)}
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            readOnly={!canRename}
            maxLength={80}
          />
        </Field>
        {canRename && (
          <div className="row">
            <button className="btn btn-primary" disabled={rename.busy || !orgName.trim() || orgName.trim() === ws.name}>
              {rename.busy ? 'Saving…' : 'Rename workspace'}
            </button>
            <Saved show={saved} />
          </div>
        )}
        <p className="small muted">You&apos;re {ws.role === 'owner' ? 'an owner' : ws.role === 'admin' ? 'an admin' : 'a member'} here.</p>
      </form>

      <section className="card stack danger-zone" style={{ gap: 16 }}>
        <h2>Careful</h2>
        <ErrorNote error={danger.error} />

        {isOwner && (
          <div className="stack" style={{ gap: 8 }}>
            <b>Hand over ownership</b>
            {others.length === 0 ? (
              <p className="small muted">Invite someone first. You can only hand the workspace to a member.</p>
            ) : (
              <div className="row" style={{ alignItems: 'center', gap: 8 }}>
                <label className="sr-only" htmlFor="new-owner">
                  New owner
                </label>
                <select id="new-owner" className="select-sm" value={newOwner} onChange={(e) => setNewOwner(e.target.value)}>
                  <option value="">Choose a member</option>
                  {others.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name} ({roleLabel(m.role)})
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm" onClick={transfer} disabled={danger.busy || !newOwner}>
                  Hand over
                </button>
              </div>
            )}
          </div>
        )}

        <div className="stack" style={{ gap: 8 }}>
          <b>Leave this workspace</b>
          {lastOwner ? (
            <p className="small muted">You&apos;re the only owner. Hand it over first, or delete the workspace.</p>
          ) : (
            <button type="button" className="btn btn-sm btn-danger" style={{ alignSelf: 'flex-start' }} onClick={leave} disabled={danger.busy}>
              Leave {ws.name}
            </button>
          )}
        </div>

        {isOwner && (
          <div className="stack" style={{ gap: 8 }}>
            <b>Delete this workspace</b>
            <p className="small muted">Removes it for everyone and cancels the paid plan.</p>
            <button type="button" className="btn btn-sm btn-danger-solid" style={{ alignSelf: 'flex-start' }} onClick={remove} disabled={danger.busy}>
              Delete {ws.name}
            </button>
          </div>
        )}
      </section>

      <CreateWorkspace />
    </div>
  );
}
