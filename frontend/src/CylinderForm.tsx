import { useState, type FormEvent } from 'react';
import { ArrowRight, ChevronDown, CircleAlert } from 'lucide-react';
import { ApiError, api, errorMessage, gases, json, transitions, type Cylinder, type Status } from './api';
import { Dialog, StatusBadge, statusLabel } from './ui';

export type FormMode = { kind: 'create' } | { kind: 'edit' | 'status'; cylinder: Cylinder };

export function CylinderForm({ mode, close, saved, expired }: { mode: FormMode; close: () => void; saved: (message: string) => void; expired: () => void }) {
  const cylinder = 'cylinder' in mode ? mode.cylinder : undefined;
  const statusChange = mode.kind === 'status';
  const title = mode.kind === 'create' ? 'Add cylinder' : statusChange ? 'Change cylinder status' : 'Edit cylinder';
  const [serialDigits, setSerialDigits] = useState(cylinder?.serialNumber.slice(4) ?? '');
  const [gas, setGas] = useState(cylinder?.gasType ?? '');
  const [status, setStatus] = useState<Status | ''>('');
  const [customer, setCustomer] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const serialNumber = `CYL-${serialDigits}`;
  const errors = statusChange
    ? {
        'next-status': !status || !transitions[cylinder!.status].includes(status) ? 'Select a new status.' : '',
        customer: status !== 'Delivered' ? '' : !customer.trim() ? 'Recipient name is required.' : customer.trim().length > 120 ? 'Recipient name must be 120 characters or fewer.' : '',
      }
    : {
        serial: !serialDigits ? 'Serial number is required.' : !/^[0-9]{6}$/.test(serialDigits) ? 'Enter exactly six digits.' : '',
        gas: !gases.includes(gas) ? 'Select a gas type.' : '',
      };

  function fieldError(id: keyof typeof errors) {
    return attempted ? errors[id] : '';
  }

  function fieldProps(id: keyof typeof errors, hint?: string) {
    const invalid = Boolean(fieldError(id));
    return { id, name: id, required: true, 'aria-invalid': invalid, 'aria-describedby': invalid ? `${id}-error` : hint };
  }

  function errorText(id: keyof typeof errors) {
    return (
      fieldError(id) && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {fieldError(id)}
        </p>
      )
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>, dismiss: (done: () => void) => void) {
    event.preventDefault();
    if (busy || event.currentTarget.closest('dialog[data-closing]')) return;
    if (!confirming) {
      const firstError = Object.entries(errors).find(([, message]) => message);
      if (firstError) {
        setAttempted(true);
        const field = event.currentTarget.elements.namedItem(firstError[0]);
        if (field instanceof HTMLElement) field.focus();
        return;
      }
      setAttempted(false);
      setConfirming(true);
      return;
    }
    setBusy(true);
    try {
      const path = `/cylinders${cylinder ? `/${cylinder.id}` : ''}${statusChange ? '/status' : ''}`;
      await api<Cylinder>(path, json(mode.kind === 'edit' ? 'PUT' : 'POST', statusChange ? { status, customerName: status === 'Delivered' ? customer.trim() : null } : { serialNumber, gasType: gas }));
      dismiss(() => saved(mode.kind === 'create' ? 'Cylinder added.' : statusChange ? 'Cylinder status updated.' : 'Cylinder details updated.'));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expired();
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  if (failure) {
    const fieldErrors = failure instanceof ApiError ? Object.values(failure.problem?.errors ?? {}).flat() : [];
    return (
      <Dialog
        key="server-error"
        title="Changes not saved"
        close={() => {
          setFailure(null);
          setConfirming(false);
        }}
      >
        {(dismiss) => (
          <>
            <div className="dialog-body error-box" role="alert">
              <CircleAlert size={20} aria-hidden="true" />
              <div>
                <p>{errorMessage(failure)}</p>
                {fieldErrors.length > 0 && (
                  <ul>
                    {fieldErrors.map((message, index) => (
                      <li key={index}>{message}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="dialog-actions">
              <button className="button primary" type="button" onClick={() => dismiss()}>
                Return to form
              </button>
            </div>
          </>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog title={confirming ? 'Confirm changes' : title} close={close} busy={busy}>
      {(dismiss) => (
        <form noValidate onSubmit={(event) => void submit(event, dismiss)}>
          <div className="dialog-body" key={String(confirming)}>
            {confirming ? (
              <>
                <p className="muted">Review the details before saving.</p>
                <dl className="confirmation">
                  <div>
                    <dt>Serial number</dt>
                    <dd>{serialNumber}</dd>
                  </div>
                  <div>
                    <dt>Gas type</dt>
                    <dd>{gas}</dd>
                  </div>
                  {statusChange && status && (
                    <div>
                      <dt>New status</dt>
                      <dd>
                        <StatusBadge status={status} />
                      </dd>
                    </div>
                  )}
                  {status === 'Delivered' && (
                    <div>
                      <dt>Recipient</dt>
                      <dd>{customer.trim()}</dd>
                    </div>
                  )}
                </dl>
              </>
            ) : statusChange ? (
              <>
                <p className="muted">
                  {cylinder!.serialNumber} · {cylinder!.gasType}
                </p>
                <div className="current-status">
                  Current status <StatusBadge status={cylinder!.status} />
                </div>
                <label htmlFor="next-status">New status</label>
                <div className="select-field">
                  <select {...fieldProps('next-status')} value={status} onChange={(event) => setStatus(event.target.value as Status | '')}>
                    <option value="">Select a new status</option>
                    {transitions[cylinder!.status].map((next) => (
                      <option key={next} value={next}>
                        {statusLabel(next)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
                </div>
                {errorText('next-status')}
                {status === 'Delivered' && (
                  <>
                    <label htmlFor="customer">Recipient name</label>
                    <input {...fieldProps('customer')} value={customer} onChange={(event) => setCustomer(event.target.value)} maxLength={120} />
                    {errorText('customer')}
                  </>
                )}
              </>
            ) : (
              <>
                <p className="muted">{mode.kind === 'create' ? 'New cylinders start with the Empty status.' : 'Editing these details does not change the cylinder status.'}</p>
                <label htmlFor="serial">Serial number</label>
                <div className="serial-field">
                  <span aria-hidden="true">CYL-</span>
                  <input {...fieldProps('serial', 'serial-hint')} value={serialDigits} onChange={(event) => setSerialDigits(event.target.value)} inputMode="numeric" placeholder="000000" maxLength={6} />
                </div>
                {errorText('serial') || (
                  <small id="serial-hint" className="muted">
                    Enter six digits after the fixed CYL- prefix.
                  </small>
                )}
                <label htmlFor="gas">Gas type</label>
                <div className="select-field">
                  <select {...fieldProps('gas')} value={gas} onChange={(event) => setGas(event.target.value)}>
                    <option value="">Select a gas type</option>
                    {gases.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                  <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
                </div>
                {errorText('gas')}
              </>
            )}
          </div>
          <div className="dialog-actions">
            <button className="button" type="button" onClick={() => (confirming ? setConfirming(false) : dismiss())} disabled={busy}>
              {confirming ? 'Back' : 'Cancel'}
            </button>
            <button className="button primary" disabled={busy}>
              {busy ? 'Saving…' : confirming ? 'Save changes' : 'Review changes'}
              {!confirming && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
