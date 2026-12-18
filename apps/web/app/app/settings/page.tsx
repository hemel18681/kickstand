'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useSession } from '@/components/session';
import { ErrorNote, PageHead, useAction } from '@/components/ui';
import { api } from '@/lib/api';
import type { Workspace } from '@/lib/types';

function Saved({ show }: { show: boolean }) {
  return show ? (
    <span className="small" role="status" style={{ color: 'var(--ok)', alignSelf: 'center' }}>
      Saved
    </span>
  ) : null;
}

export default function SettingsPage() {
  const { me, workspace, refresh, selectWorkspace } = useSession();
  const router = useRouter();

  const [name, setName] = useState(me.user.name);
  const profile = useAction();
  const [profileSaved, setProfileSaved] = useState(false);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const password = useAction();
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [orgName, setOrgName] = useState(workspace?.name ?? '');
  const org = useAction();
  const [orgSaved, setOrgSaved] = useState(false);
  useEffect(() => setOrgName(workspace?.name ?? ''), [workspace?.id, workspace?.name]);

  const [newOrg, setNewOrg] = useState('');
  const create = useAction();
  const everywhere = useAction();

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileSaved(false);
    if (await profile.run(() => api('/auth/me', { method: 'PATCH', body: { name } }))) {
      await refresh();
      setProfileSaved(true);
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordSaved(false);
    if (await password.run(() => api('/auth/change-password', { body: { currentPassword: current, newPassword: next } }))) {
      setCurrent('');
      setNext('');
      setPasswordSaved(true);
    }
  }

  async function saveOrg(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setOrgSaved(false);
    if (await org.run(() => api(`/orgs/${workspace.id}`, { method: 'PATCH', body: { name: orgName } }))) {
      await refresh();
      setOrgSaved(true);
    }
  }

  async function createOrg(e: FormEvent) {
    e.preventDefault();
    let created: Workspace | undefined;
    const ok = await create.run(async () => {
      created = await api<Workspace>('/orgs', { body: { name: newOrg } });
    });
    if (ok && created) {
      setNewOrg('');
      await refresh();
      selectWorkspace(created.id);
      router.push('/app');
    }
  }

  async function signOutEverywhere() {
    if (!confirm('Sign out on every device, including this one?')) return;
    if (await everywhere.run(() => api('/auth/sign-out-everywhere', { method: 'POST' }))) router.replace('/sign-in');
  }

  const canRename = workspace && workspace.role !== 'member';

  return (
    <div className="stack" style={{ gap: 24, maxWidth: 720 }}>
      <PageHead title="Settings">Your profile, your password and your workspaces.</PageHead>

      <form className="card stack" onSubmit={saveProfile} style={{ gap: 14 }}>
        <h2>Profile</h2>
        <ErrorNote error={profile.error} />
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </label>
        <label className="field">
          Email
          <input value={me.user.email} disabled />
          <span className="small muted">{me.user.emailVerified ? 'Confirmed.' : 'Not confirmed yet. Use the link we emailed you.'}</span>
        </label>
        <div className="row">
          <button className="btn btn-primary" disabled={profile.busy || name === me.user.name}>
            Save profile
          </button>
          <Saved show={profileSaved} />
        </div>
      </form>

      <form className="card stack" onSubmit={savePassword} style={{ gap: 14 }}>
        <h2>Password</h2>
        <ErrorNote error={password.error} />
        <label className="field">
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </label>
        <label className="field">
          New password
          <input type="password" autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} required />
          <span className="small muted">At least 10 characters. Other devices will be signed out.</span>
        </label>
        <div className="row">
          <button className="btn btn-primary" disabled={password.busy || !current || !next}>
            Change password
          </button>
          <Saved show={passwordSaved} />
        </div>
      </form>

      {workspace && (
        <form className="card stack" onSubmit={saveOrg} style={{ gap: 14 }}>
          <h2>Workspace</h2>
          <ErrorNote error={org.error} />
          <label className="field">
            Workspace name
            <input value={orgName} onChange={(e) => setOrgName(e.target.value)} disabled={!canRename} required />
            {!canRename && <span className="small muted">Only owners and admins can rename the workspace.</span>}
          </label>
          {canRename && (
            <div className="row">
              <button className="btn btn-primary" disabled={org.busy || orgName === workspace.name}>
                Rename workspace
              </button>
              <Saved show={orgSaved} />
            </div>
          )}
        </form>
      )}

      <form className="card stack" onSubmit={createOrg} style={{ gap: 14 }}>
        <h2>New workspace</h2>
        <p className="muted">Each workspace has its own members, plan and activity log. You&apos;ll be its owner.</p>
        <ErrorNote error={create.error} />
        <div className="row">
          <label className="field" style={{ flex: '1 1 280px' }}>
            Name
            <input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} placeholder="Acme Inc." required />
          </label>
          <button className="btn" disabled={create.busy || !newOrg.trim()}>
            Create workspace
          </button>
        </div>
      </form>

      <section className="card stack" style={{ gap: 12 }}>
        <h2>Sessions</h2>
        <p className="muted">Lost a device or signed in somewhere public? Sign out everywhere at once.</p>
        <ErrorNote error={everywhere.error} />
        <button className="btn btn-danger" style={{ alignSelf: 'flex-start' }} onClick={signOutEverywhere} disabled={everywhere.busy}>
          Sign out everywhere
        </button>
      </section>
    </div>
  );
}
