import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Cylinder, X } from 'lucide-react';
import type { Status } from './api';

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Cylinder aria-hidden="true" size={23} />
      </span>
      <span>
        <strong>SAMATOR GROUP</strong>
        <small>Gas Cylinder Inventory</small>
      </span>
    </div>
  );
}

export const statusLabel = (status: Status) => (status === 'InMaintenance' ? 'In maintenance' : status);

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge status-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}

export function Dialog({ title, close, busy, children }: { title: string; close: () => void; busy?: boolean; children: (dismiss: (done?: () => void) => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [title]);

  async function dismiss(done = close) {
    const dialog = ref.current;
    if (!dialog?.open || dialog.dataset.closing) return;
    dialog.dataset.closing = 'true';
    await Promise.allSettled((dialog.getAnimations?.() ?? []).map((animation) => animation.finished));
    if (!dialog.isConnected) return;
    dialog.close();
    delete dialog.dataset.closing;
    done();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) void dismiss();
      }}
    >
      <div className="dialog-head">
        <h2 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={() => void dismiss()} disabled={busy}>
          <X size={21} />
        </button>
      </div>
      {children(dismiss)}
    </dialog>
  );
}
