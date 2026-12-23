'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { NoWorkspace } from '@/components/app-shell';
import { useFeedback } from '@/components/feedback';
import { useSession } from '@/components/session';
import { CopyButton, EmptyState, ErrorNote, Field, fieldAria, fieldError, formError, Loading, PageHead, useAction, useLoad } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, timeAgo } from '@/lib/format';
import type { ApiKey, NewApiKey, Webhook } from '@/lib/types';

/** The API allows http://localhost only on a development server, so the hint says so only there. */
const HOOK_HINT =
  process.env.NODE_ENV === 'production'
    ? 'An https:// address on the public internet.'
    : 'An https:// address on the public internet. While you run Kickstand on your own computer, http://localhost works too.';

/** Plain words for each event a webhook can ask for. */
const EVENT_LABEL: Record<string, string> = {
  'member.invited': 'Someone is invited',
  'member.joined': 'Someone joins',
  'member.role_changed': 'A role changes',
  'member.removed': 'Someone is removed',
  'member.left': 'Someone leaves',
  'invitation.revoked': 'An invitation is cancelled',
  'billing.plan_changed': 'The plan changes',
  'billing.cancel_scheduled': 'The plan is set to end',
  'billing.resumed': 'An ending plan is kept',
  'org.renamed': 'The workspace is renamed',
  'org.ownership_transferred': 'Ownership is handed over',
};

function ApiKeys({ orgId }: { orgId: string }) {
  const { me } = useSession();
  const { confirm, toast } = useFeedback();
  const keys = useLoad(() => api<ApiKey[]>(`/orgs/${orgId}/api-keys`), [orgId]);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<NewApiKey | null>(null);
  const create = useAction();
  const action = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    let made: NewApiKey | undefined;
    if (await create.run(async () => (made = await api<NewApiKey>(`/orgs/${orgId}/api-keys`, { body: { name: name.trim() } })))) {
      setFresh(made ?? null);
      setName('');
      await keys.reload();
    }
  }

  async function revoke(k: ApiKey) {
    const ok = await confirm({
      title: `Revoke "${k.name}"?`,
      body: 'Anything using this key stops working straight away. You can’t turn it back on, but you can make a new key.',
      confirmLabel: 'Revoke key',
      danger: true,
    });
    if (!ok) return;
    if (await action.run(() => api(`/orgs/${orgId}/api-keys/${k.id}`, { method: 'DELETE' }))) {
      if (fresh?.id === k.id) setFresh(null);
      await keys.reload();
      toast(`Revoked ${k.name}.`);
    }
  }

  const nameError = fieldError(create.error, 'name');
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  return (
    <section className="card card-flush">
      <div className="card-head">
        <h2>API keys</h2>
      </div>
      <div className="stack" style={{ gap: 14, padding: '0 20px 20px' }}>
        <p className="muted small">A key lets your own scripts read this workspace and its members. Treat it like a password.</p>
        {fresh && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="notice notice-warn" role="status">
              Copy &quot;{fresh.name}&quot; now. For your safety we only show the full key once.
            </div>
            <div className="secret">
              <code aria-label="New API key">{fresh.key}</code>
              <CopyButton text={fresh.key} label="Copy key" />
            </div>
            <details>
              <summary className="small">Try it</summary>
              <pre className="secret" style={{ whiteSpace: 'pre-wrap' }}>
                <code>{`curl -H "Authorization: Bearer ${fresh.key}" ${origin}/api/v1/members`}</code>
              </pre>
            </details>
            <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFresh(null)}>
              I&apos;ve copied it
            </button>
          </div>
        )}
        <form className="row" onSubmit={submit} noValidate style={{ alignItems: 'flex-end' }}>
          <Field label="Key name" id="key-name" error={nameError} className="grow">
            <input {...fieldAria('key-name', nameError, true)} placeholder="For example: Reporting script" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </Field>
          <button className="btn btn-primary" disabled={create.busy || !name.trim() || !me.user.emailVerified}>
            {create.busy ? 'Creating…' : 'Create key'}
          </button>
        </form>
        {!me.user.emailVerified && <p className="why-disabled">Confirm your email address before you make keys.</p>}
        <ErrorNote error={formError(create.error) ?? action.error ?? keys.error} />
      </div>
      {!keys.data ? (
        <div style={{ padding: 20 }}>
          <Loading />
        </div>
      ) : keys.data.length === 0 ? (
        <EmptyState title="No keys yet">Make one above when a script or another tool needs to read this workspace.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Key</th>
                <th scope="col">Last used</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.data.map((k) => (
                <tr key={k.id}>
                  <td className="cell-lead">
                    <b>{k.name}</b>
                    <span className="small muted" style={{ display: 'block' }}>
                      Made {formatDate(k.createdAt)}
                      {k.createdBy && ` by ${k.createdBy}`}
                    </span>
                  </td>
                  <td data-label="Key">
                    <code>{k.hint}</code>
                  </td>
                  <td className="small muted" data-label="Last used">
                    {k.lastUsedAt ? timeAgo(k.lastUsedAt) : 'Never'}
                  </td>
                  <td className="cell-actions">
                    <button className="btn btn-sm btn-danger" onClick={() => revoke(k)} disabled={action.busy}>
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EventPicker({ events, value, onChange, idPrefix }: { events: string[]; value: string[]; onChange: (v: string[]) => void; idPrefix: string }) {
  return (
    <fieldset className="stack" style={{ gap: 8, border: 'none', padding: 0, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
        Events to send <span className="muted">(none ticked sends every event)</span>
      </legend>
      <div className="checkbox-grid">
        {events.map((ev) => (
          <label key={ev} htmlFor={`${idPrefix}-${ev}`}>
            <input
              id={`${idPrefix}-${ev}`}
              type="checkbox"
              checked={value.includes(ev)}
              onChange={(e) => onChange(e.target.checked ? [...value, ev] : value.filter((x) => x !== ev))}
            />
            {EVENT_LABEL[ev] ?? ev}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function HookCard({ hook, events, orgId, onChange }: { hook: Webhook; events: string[]; orgId: string; onChange: () => Promise<void> }) {
  const { confirm, toast } = useFeedback();
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState(hook.events);
  const [showSecret, setShowSecret] = useState(false);
  const action = useAction();

  async function test() {
    let result: { ok: boolean; statusCode: number | null; error: string | null } | undefined;
    if (await action.run(async () => (result = await api(`/orgs/${orgId}/webhooks/${hook.id}/test`, { method: 'POST' })))) {
      if (result?.ok) toast(`Test sent. The endpoint answered ${result.statusCode}.`);
      else toast(`The test didn’t arrive: ${result?.error ?? `status ${result?.statusCode}`}.`, { tone: 'bad' });
      await onChange();
    }
  }

  async function save() {
    if (await action.run(() => api(`/orgs/${orgId}/webhooks/${hook.id}`, { method: 'PATCH', body: { url: hook.url, events: picked } }))) {
      setEditing(false);
      await onChange();
      toast('Events saved.');
    }
  }

  async function remove() {
    const ok = await confirm({
      title: 'Delete this webhook?',
      body: `Kickstand stops sending events to ${hook.url}.`,
      confirmLabel: 'Delete webhook',
      danger: true,
    });
    if (!ok) return;
    if (await action.run(() => api(`/orgs/${orgId}/webhooks/${hook.id}`, { method: 'DELETE' }))) await onChange();
  }

  return (
    <li className="stack" style={{ gap: 10, padding: '16px 0', borderBottom: '1px solid var(--line)' }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <code style={{ overflowWrap: 'anywhere', fontWeight: 600 }}>{hook.url}</code>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn btn-sm" onClick={test} disabled={action.busy}>
            {action.busy ? 'Sending…' : 'Send a test'}
          </button>
          <button className="btn btn-sm" onClick={() => setEditing((e) => !e)} disabled={action.busy} aria-expanded={editing}>
            {editing ? 'Close' : 'Edit events'}
          </button>
          <button className="btn btn-sm btn-danger" onClick={remove} disabled={action.busy}>
            Delete
          </button>
        </span>
      </div>
      <p className="small muted">
        {hook.events.length ? hook.events.map((e) => EVENT_LABEL[e] ?? e).join(', ') : 'Every event'}. Added {formatDate(hook.createdAt)}.
      </p>
      <div className="small">
        Signing secret:{' '}
        {showSecret ? (
          <>
            <code>{hook.secret}</code> <CopyButton text={hook.secret} />
          </>
        ) : (
          <button type="button" className="btn-link" onClick={() => setShowSecret(true)}>
            Show
          </button>
        )}
        <span className="muted"> Check the Kickstand-Signature header with it.</span>
      </div>
      <ErrorNote error={action.error} />
      {editing && (
        <div className="stack" style={{ gap: 10 }}>
          <EventPicker events={events} value={picked} onChange={setPicked} idPrefix={`edit-${hook.id}`} />
          <button className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }} onClick={save} disabled={action.busy}>
            Save events
          </button>
        </div>
      )}
      <div>
        <span className="small" style={{ fontWeight: 600 }}>
          Recent deliveries
        </span>
        {hook.deliveries.length === 0 ? (
          <p className="small muted">Nothing sent yet. Use &quot;Send a test&quot; to check the address works.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {hook.deliveries.map((d) => (
              <li key={d.id} className="delivery">
                <span className={d.ok ? 'chip chip-ok' : 'chip chip-bad'}>{d.ok ? d.statusCode : (d.statusCode ?? 'Failed')}</span>
                <code>{d.event}</code>
                <span className="muted" style={{ flex: 1 }}>
                  {d.error ?? (d.durationMs != null ? `${d.durationMs} ms` : '')}
                </span>
                <time className="muted" dateTime={d.createdAt}>
                  {timeAgo(d.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function Webhooks({ orgId }: { orgId: string }) {
  const { me } = useSession();
  const hooks = useLoad(() => api<{ events: string[]; items: Webhook[] }>(`/orgs/${orgId}/webhooks`), [orgId]);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [fresh, setFresh] = useState<{ url: string; secret: string } | null>(null);
  const create = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    let made: { url: string; secret: string } | undefined;
    if (await create.run(async () => (made = await api(`/orgs/${orgId}/webhooks`, { body: { url: url.trim(), events } })))) {
      setFresh(made ?? null);
      setUrl('');
      setEvents([]);
      await hooks.reload();
    }
  }

  const urlError = fieldError(create.error, 'url');
  return (
    <section className="card card-flush">
      <div className="card-head">
        <h2>Webhooks</h2>
      </div>
      <div className="stack" style={{ gap: 14, padding: '0 20px 20px' }}>
        <p className="muted small">Kickstand posts a signed JSON message to your address when something changes in this workspace.</p>
        {/* Only while that webhook is still there: deleting it right after adding it clears the notice too. */}
        {fresh && hooks.data?.items.some((h) => h.url === fresh.url) && (
          <div className="notice notice-ok" role="status">
            Added {fresh.url}. Its signing secret is below, under the webhook.
          </div>
        )}
        <form className="stack" onSubmit={submit} noValidate style={{ gap: 12 }}>
          <Field label="Address" id="hook-url" error={urlError} hint={urlError ? undefined : HOOK_HINT}>
            <input {...fieldAria('hook-url', urlError, true)} type="url" inputMode="url" placeholder="https://example.com/hooks/kickstand" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          {hooks.data && <EventPicker events={hooks.data.events} value={events} onChange={setEvents} idPrefix="new" />}
          <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={create.busy || !url.trim() || !me.user.emailVerified}>
            {create.busy ? 'Adding…' : 'Add webhook'}
          </button>
        </form>
        <ErrorNote error={formError(create.error) ?? hooks.error} />
      </div>
      {!hooks.data ? (
        <div style={{ padding: 20 }}>
          <Loading />
        </div>
      ) : hooks.data.items.length === 0 ? (
        <EmptyState title="No webhooks yet">Add an address above to hear about new members, role changes and plan changes as they happen.</EmptyState>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: '0 20px' }}>
          {hooks.data.items.map((h) => (
            <HookCard key={h.id} hook={h} events={hooks.data!.events} orgId={orgId} onChange={hooks.reload} />
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DevelopersPage() {
  const { workspace } = useSession();
  if (!workspace) return <NoWorkspace />;
  const canSee = workspace.role === 'owner' || workspace.role === 'admin';
  return (
    <div className="stack" style={{ gap: 24 }}>
      <PageHead eyebrow={workspace.name} title="Developers">
        Connect your own tools to {workspace.name} with API keys and webhooks.
      </PageHead>
      {canSee ? (
        <>
          <ApiKeys orgId={workspace.id} />
          <Webhooks orgId={workspace.id} />
        </>
      ) : (
        <EmptyState title="Only owners and admins can manage API keys and webhooks" action={<Link className="btn" href="/app">Back to overview</Link>} />
      )}
    </div>
  );
}
