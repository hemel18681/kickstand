'use client';

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface ConfirmOptions {
  title: string;
  /** What will happen, in plain words: who loses what, and whether it can be undone. */
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /**
   * Ask for a word to be typed before the button works (deleting a workspace asks for its name).
   * The typed value is passed to the caller.
   */
  typeToConfirm?: { label: string; expected: string };
}

export interface ToastOptions {
  tone?: 'ok' | 'info' | 'bad';
  /** An Undo button. The toast stays a little longer when it has one. */
  undo?: () => void | Promise<void>;
  undoLabel?: string;
}

interface Toast extends ToastOptions {
  id: number;
  message: string;
}

interface Feedback {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  toast: (message: string, options?: ToastOptions) => void;
}

const FeedbackContext = createContext<Feedback | null>(null);

/**
 * The in-app confirm dialog and the notices in the corner, used instead of the browser's
 * confirm() box: they say what will happen in the app's own words, they work with a
 * keyboard and screen readers, and removals can be undone from the notice.
 */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...options, resolve })), []);

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = next.current++;
      setToasts((all) => [...all.slice(-2), { id, message, ...options }]);
      window.setTimeout(() => dismiss(id), options.undo ? 9000 : 5000);
    },
    [dismiss],
  );

  function close(ok: boolean) {
    dialog?.resolve(ok);
    setDialog(null);
  }

  return (
    <FeedbackContext.Provider value={{ confirm, toast }}>
      {children}
      {dialog && <ConfirmDialog options={dialog} onClose={close} />}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone ?? 'ok'}`} role={t.tone === 'bad' ? 'alert' : 'status'}>
            <span>{t.message}</span>
            {t.undo && (
              <button
                type="button"
                className="btn btn-sm toast-undo"
                onClick={async () => {
                  dismiss(t.id);
                  await t.undo?.();
                }}
              >
                {t.undoLabel ?? 'Undo'}
              </button>
            )}
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog({ options, onClose }: { options: ConfirmOptions; onClose: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [typed, setTyped] = useState('');
  const ready = !options.typeToConfirm || typed.trim() === options.typeToConfirm.expected;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const before = document.activeElement as HTMLElement | null;
    // showModal keeps focus inside the dialog and makes the page behind it inert.
    if (!d.open) d.showModal();
    return () => before?.focus?.();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={options.body ? bodyId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose(false);
      }}
      onClick={(e) => {
        // A press on the dimmed area outside the box closes it, like Cancel.
        if (e.target === ref.current) onClose(false);
      }}
    >
      <form
        method="dialog"
        className="dialog-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onClose(true);
        }}
      >
        <h2 id={titleId}>{options.title}</h2>
        {options.body && (
          <div id={bodyId} className="muted dialog-body">
            {options.body}
          </div>
        )}
        {options.typeToConfirm && (
          <label className="field">
            {options.typeToConfirm.label}
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => onClose(false)} autoFocus={!options.typeToConfirm}>
            {options.cancelLabel ?? 'Cancel'}
          </button>
          <button type="submit" className={options.danger ? 'btn btn-danger-solid' : 'btn btn-primary'} disabled={!ready}>
            {options.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function useFeedback(): Feedback {
  const f = useContext(FeedbackContext);
  if (!f) throw new Error('useFeedback must be used inside FeedbackProvider');
  return f;
}
