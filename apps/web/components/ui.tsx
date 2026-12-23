'use client';

import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import { initials, seatPercent } from '@/lib/format';
import { Mark } from './mark';

export { Mark };

export function PageHead({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="actions-row">{actions}</div>}
    </header>
  );
}

export function Meter({ used, limit, label }: { used: number; limit: number; label: string }) {
  return (
    <div className="meter" role="img" aria-label={label}>
      <span style={{ width: `${seatPercent(used, limit)}%` }} />
    </div>
  );
}

/** A photo when the person has one, their initials otherwise. Entries with no person show the Kickstand mark. */
export function Avatar({ name, src, accent = false, system = false, size }: { name: string; src?: string | null; accent?: boolean; system?: boolean; size?: number }) {
  const style = size ? { width: size, height: size, fontSize: Math.round(size * 0.38) } : undefined;
  if (system) {
    return (
      <span className="avatar avatar-system" aria-hidden="true" style={style}>
        <Mark size={size ? Math.round(size * 0.6) : 18} />
      </span>
    );
  }
  if (src && /^data:image\/(png|jpeg|webp);base64,/.test(src)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar avatar-img" src={src} alt="" aria-hidden="true" style={style} />;
  }
  return (
    <span className={accent ? 'avatar avatar-acc' : 'avatar'} aria-hidden="true" style={style}>
      {initials(name)}
    </span>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const message = error ? (error instanceof Error ? error.message : String(error)) : '';
  // An error can come from a button far down the page; bring it into view so the click doesn't look ignored.
  useEffect(() => {
    if (message) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} className="notice notice-bad" role="alert">
      {message}
    </div>
  );
}

export function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fields[field] : undefined;
}

/** The error to show above a form: field errors show under their own field instead. */
export function formError(error: unknown): unknown {
  return error instanceof ApiError && Object.keys(error.fields).length > 0 ? undefined : error;
}

/** A labelled input with its hint and error tied to it for screen readers, and room kept for the error so the form doesn't jump. */
export function Field({
  label,
  id,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  id: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <span id={`${id}-error`} className="error" role="alert">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="hint">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

/** aria props for an input inside <Field>. */
export function fieldAria(id: string, error?: string, hasHint = false) {
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : hasHint ? `${id}-hint` : undefined,
  } as const;
}

/** A password input with a Show/Hide button. */
export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="password-wrap">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button type="button" className="password-toggle" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'}>
        {shown ? 'Hide' : 'Show'}
      </button>
    </span>
  );
}

/** "Saved" next to a button for a few seconds after a change goes through. */
export function Saved({ show, label = 'Saved' }: { show: boolean; label?: string }) {
  return show ? (
    <span className="saved" role="status">
      {label}
    </span>
  ) : null;
}

/** Copies text and says so on the button for two seconds. */
export function CopyButton({ text, label = 'Copy', className = 'btn btn-sm' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt('Copy this:', text);
        }
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

/** A row of tabs. Pages keep the chosen tab in the address (?tab=) so a reload or a shared link opens the same one. */
export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string }[]; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className="tab" onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** A small spinning ring. It stops spinning for people who ask for less motion. */
export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Inline loader for a card or section while its data loads. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <Spinner />
      {label}…
    </p>
  );
}

/** Whole-page loader: the mark with a spinner under it, centred on the screen. */
export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="page-loader" role="status">
      <Mark size={44} />
      <Spinner size={22} />
      <span className="muted">{label}…</span>
    </div>
  );
}

/** What a list or table shows when there is nothing in it yet. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13l2.5-7h11L20 13" />
          <path d="M4 13v5a1 1 0 001 1h14a1 1 0 001-1v-5h-5l-1.5 2h-3L9 13z" />
        </svg>
      </span>
      <b>{title}</b>
      {children && <p className="small muted">{children}</p>}
      {action}
    </div>
  );
}

/** Loads data once and on demand. `reload` keeps the old data on screen while it refetches. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    try {
      setData(await run());
      setError(undefined);
    } catch (e) {
      setError(e);
    }
  }, [run]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}

/** Runs an action, tracking whether it is in flight and its last error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
