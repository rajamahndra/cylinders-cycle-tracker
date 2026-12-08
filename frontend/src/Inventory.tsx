import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Cylinder as CylinderIcon,
  Eye,
  LayoutGrid,
  List,
  LogOut,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { ApiError, api, errorMessage, json, statuses, transitions, type Cylinder, type Page, type Status, type Summary } from './api';
import { CylinderForm, type FormMode } from './CylinderForm';
import { PeriodFilter } from './PeriodFilter';
import { Brand, Dialog, StatusBadge, statusLabel } from './ui';

const number = new Intl.NumberFormat('en-GB');
const share = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });
const timeZone = 'Asia/Jakarta';
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
const icons = { Empty: CylinderIcon, Filled: Package, Delivered: Truck, InMaintenance: Wrench, Retired: Archive };
const pageSize = 10;
const columns = ['Serial number', 'Gas type', 'Status', 'Recipient', 'Last updated', 'Actions'];
const tableHead = (
  <thead>
    <tr>
      {columns.map((heading) => (
        <th key={heading} scope="col">
          {heading}
        </th>
      ))}
    </tr>
  </thead>
);

function UpdatedAt({ value }: { value: string }) {
  const stamp = new Date(value);
  return (
    <time dateTime={value}>
      <span className="date">{date.format(stamp)}</span>
      <small className="time muted">{time.format(stamp)} WIB</small>
    </time>
  );
}

type Load<T> = { data: T } | { error: string } | null;

export function Inventory({ username, signedOut }: { username: string; signedOut: () => void }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Load<Page>>(null);
  const [summary, setSummary] = useState<Load<Summary>>(null);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<FormMode | null>(null);
  const [detail, setDetail] = useState<Cylinder | null>(null);
  const [guide, setGuide] = useState(false);
  const [notice, setNotice] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setList(null);
    const params = new URLSearchParams({ search, status, page: String(page), pageSize: String(pageSize) });
    if (period) {
      params.set('updatedFrom', period.from);
      params.set('updatedTo', period.to);
    }
    api<Page>(`/cylinders?${params}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setList({ data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) signedOut();
        else setList({ error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [search, status, period, page, revision, signedOut]);

  useEffect(() => {
    const controller = new AbortController();
    setSummary(null);
    api<Summary>('/cylinders/summary', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setSummary({ data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) signedOut();
        else setSummary({ error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [revision, signedOut]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function filter(value: Status | '') {
    setStatus(value);
    setPage(1);
  }
  function refresh() {
    setRevision((value) => value + 1);
  }
  async function logout() {
    setLeaving(true);
    setLogoutError('');
    try {
      await api('/auth/logout', json('POST', {}));
      signedOut();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) signedOut();
      else setLogoutError(errorMessage(error));
    } finally {
      setLeaving(false);
    }
  }

  const data = list && 'data' in list ? list.data : null;
  const counts = summary && 'data' in summary ? summary.data : null;
  const pages = Math.max(1, Math.ceil((data?.totalCount ?? 0) / pageSize));

  return (
    <>
      <div className="workspace">
        <aside className="sidebar">
          <Brand />
          <nav aria-label="Workspace">
            <p className="nav-heading">OPERATIONS</p>
            <a className="nav-item selected" href="#konten" aria-current="page">
              <LayoutGrid size={20} aria-hidden="true" /> Cylinder inventory
            </a>
            <a className="nav-item" href="#daftar-tabung">
              <List size={20} aria-hidden="true" /> Cylinder list
            </a>
            <div className="nav-divider" />
            <p className="nav-heading">WORKSPACE</p>
            <button type="button" className="nav-item" onClick={() => setGuide(true)}>
              <CircleHelp size={20} aria-hidden="true" /> Status guide
            </button>
          </nav>
          <div className="sidebar-footer">
            <span className="sidebar-symbol">
              <Boxes size={19} aria-hidden="true" />
            </span>
            <span>
              <strong>Internal workspace</strong>
              <small>Gas cylinder operations</small>
            </span>
          </div>
        </aside>
        <div className="workspace-main">
          <header className="topbar">
            <div className="breadcrumbs">
              <LayoutGrid size={17} aria-hidden="true" />
              <span>Operations</span>
              <ChevronRight size={15} aria-hidden="true" />
              <strong>Cylinder inventory</strong>
            </div>
            <div className="account">
              <span className="workspace-badge">
                <ShieldCheck size={17} aria-hidden="true" /> Operator access
              </span>
              <button className="icon-button topbar-help" type="button" onClick={() => setGuide(true)} aria-label="Status guide">
                <CircleHelp size={20} aria-hidden="true" />
              </button>
              <details
                className="account-menu"
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && event.currentTarget.open) {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary aria-label="Account menu">
                  <span className="avatar" aria-hidden="true">
                    {username.slice(0, 1).toUpperCase()}
                  </span>
                  <ChevronDown size={15} aria-hidden="true" />
                </summary>
                <div className="account-panel">
                  <div className="account-identity">
                    <strong>{username}</strong>
                    <small>Operator account</small>
                  </div>
                  <button className="icon-button logout" type="button" onClick={logout} disabled={leaving}>
                    <LogOut size={17} aria-hidden="true" /> Sign out
                  </button>
                </div>
              </details>
            </div>
          </header>
          <main className="content" id="konten" tabIndex={-1}>
            <div className="page-head" data-enter>
              <div>
                <div className="page-title">
                  <h1>Cylinder Inventory</h1>
                  <span className="tag">Cylinder lifecycle</span>
                </div>
                <p className="muted">Track cylinder status and recipients in one place.</p>
              </div>
              <button
                className="button primary"
                type="button"
                onClick={() => {
                  setNotice('');
                  setForm({ kind: 'create' });
                }}
              >
                <Plus size={18} aria-hidden="true" /> Add cylinder
              </button>
            </div>
            {logoutError && (
              <p className="form-error" role="alert">
                {logoutError}
              </p>
            )}
            <div className="filters">
              <label className="search-field">
                <Search size={18} aria-hidden="true" />
                <span className="sr-only">Search cylinders</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by serial number or recipient…" />
              </label>
              <PeriodFilter
                value={period}
                onChange={(value) => {
                  setPeriod(value);
                  setPage(1);
                }}
              />
              <label className="filter-field">
                <SlidersHorizontal size={17} aria-hidden="true" />
                <span className="sr-only">Filter by status</span>
                <select value={status} onChange={(e) => filter(e.target.value as Status | '')}>
                  <option value="">All statuses</option>
                  {statuses.map((value) => (
                    <option key={value} value={value}>
                      {statusLabel(value)}
                    </option>
                  ))}
                </select>
                <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
              </label>
            </div>
            <section className="overview" aria-labelledby="summary-title">
              <div className="overview-head">
                <h2 id="summary-title">
                  <Boxes size={17} aria-hidden="true" /> Status summary
                </h2>
                <span className="muted">All inventory</span>
              </div>
              {!summary ? (
                <div className="stats" role="status">
                  <span className="sr-only">Loading status summary…</span>
                  {['total', ...statuses].map((key) => (
                    <div className="stat" key={key} aria-hidden="true">
                      <span className="skeleton" />
                      <span className="skeleton skeleton-number" />
                      <span className="skeleton" />
                    </div>
                  ))}
                </div>
              ) : 'error' in summary ? (
                <div className="overview-error" role="alert">
                  {summary.error}{' '}
                  <button className="button" onClick={refresh}>
                    Try again
                  </button>
                </div>
              ) : (
                <div className="stats">
                  <button type="button" className="stat stat-total" aria-pressed={status === ''} onClick={() => filter('')}>
                    <span className="stat-top">
                      <span className="stat-label">Total cylinders</span>
                      <span className="stat-icon">
                        <Boxes size={18} aria-hidden="true" />
                      </span>
                    </span>
                    <strong>{counts ? number.format(counts.totalCount) : '—'}</strong>
                    <span className="stat-note">All statuses</span>
                  </button>
                  {statuses.map((value) => {
                    const Icon = icons[value];
                    return (
                      <button type="button" key={value} className={`stat status-${value}`} aria-pressed={status === value} onClick={() => filter(value)}>
                        <span className="stat-top">
                          <span className="stat-label">{statusLabel(value)}</span>
                          <span className="stat-icon">
                            <Icon size={18} aria-hidden="true" />
                          </span>
                        </span>
                        <strong>{counts ? number.format(counts.byStatus[value] ?? 0) : '—'}</strong>
                        <span className="stat-note">{counts?.totalCount ? `${share.format((counts.byStatus[value] ?? 0) / counts.totalCount)} of total` : 'Cylinders'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
            <section id="daftar-tabung" aria-labelledby="table-title">
              <div className="table-title">
                <h2 id="table-title">Cylinders{status && `: ${statusLabel(status)}`}</h2>
                <span className="table-caption">
                  <ArrowUpDown size={15} aria-hidden="true" /> Recently updated
                </span>
              </div>
              <div className="table-card">
                {!list ? (
                  <div role="status">
                    <span className="sr-only">Loading cylinder list…</span>
                    <div className="table-scroll" aria-hidden="true">
                      <table>
                        {tableHead}
                        <tbody>
                          {Array.from({ length: pageSize }, (_, index) => (
                            <tr key={index}>
                              {columns.map((column) => (
                                <td key={column}>
                                  <span className="skeleton" />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : 'error' in list ? (
                  <div className="table-state" role="alert">
                    <CircleAlert size={24} aria-hidden="true" />
                    <p>{list.error}</p>
                    <button className="button" onClick={refresh}>
                      Try again
                    </button>
                  </div>
                ) : !list.data.items.length ? (
                  <div className="table-state" role="status">
                    <Search size={25} aria-hidden="true" />
                    <strong>No cylinders found</strong>
                    <p>Try a different search term, date range, or status.</p>
                  </div>
                ) : (
                  <>
                    <p className="table-hint">Scroll horizontally to see recipients and actions.</p>
                    <div className="table-scroll" tabIndex={0} role="region" aria-label="Cylinder inventory table">
                      <table>
                        {tableHead}
                        <tbody>
                          {list.data.items.map((row) => (
                            <tr key={row.id}>
                              <th scope="row">
                                <span className="serial-cell">
                                  <span className="asset-symbol">
                                    <CylinderIcon size={16} aria-hidden="true" />
                                  </span>
                                  {row.serialNumber}
                                </span>
                              </th>
                              <td>{row.gasType}</td>
                              <td>
                                <StatusBadge status={row.status} />
                              </td>
                              <td className="customer">{row.customerName ?? '—'}</td>
                              <td>
                                <UpdatedAt value={row.lastUpdated} />
                              </td>
                              <td>
                                <span className="row-actions">
                                  <button type="button" className="icon-button" aria-label={`View details for ${row.serialNumber}`} title="View details" onClick={() => setDetail(row)}>
                                    <Eye size={16} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-button"
                                    aria-label={`Edit ${row.serialNumber}`}
                                    title="Edit cylinder"
                                    onClick={() => {
                                      setNotice('');
                                      setForm({ kind: 'edit', cylinder: row });
                                    }}
                                  >
                                    <Pencil size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-button"
                                    aria-label={`Change status ${row.serialNumber}`}
                                    title={transitions[row.status].length ? 'Change status' : 'No further changes'}
                                    disabled={!transitions[row.status].length}
                                    onClick={() => {
                                      setNotice('');
                                      setForm({ kind: 'status', cylinder: row });
                                    }}
                                  >
                                    <ArrowUpDown size={16} />
                                  </button>
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                {data && (
                  <div className="pagination">
                    <span>
                      {data.items.length
                        ? `${number.format((data.page - 1) * data.pageSize + 1)}–${number.format((data.page - 1) * data.pageSize + data.items.length)} of ${number.format(data.totalCount)} cylinders`
                        : `${number.format(data.totalCount)} cylinders`}
                    </span>
                    <div className="page-controls">
                      <button className="icon-button" type="button" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
                        <ArrowLeft size={17} />
                      </button>
                      <span>
                        Page {page} of {pages}
                      </span>
                      <button className="icon-button" type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                        <ArrowRight size={17} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </main>
        </div>
      </div>
      <div role="status" className="save-notice">
        {notice && (
          <>
            <CircleCheck size={18} aria-hidden="true" />
            <span>{notice}</span>
            <button type="button" className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice('')}>
              <X size={17} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {form && (
        <CylinderForm
          mode={form}
          close={() => setForm(null)}
          expired={signedOut}
          saved={(message) => {
            setForm(null);
            setNotice(message);
            setPage(1);
            refresh();
          }}
        />
      )}
      {detail && (
        <Dialog title="Cylinder details" close={() => setDetail(null)}>
          {(dismiss) => (
            <>
              <dl className="confirmation">
                <div>
                  <dt>Serial number</dt>
                  <dd>{detail.serialNumber}</dd>
                </div>
                <div>
                  <dt>Gas type</dt>
                  <dd>{detail.gasType}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <StatusBadge status={detail.status} />
                  </dd>
                </div>
                <div>
                  <dt>Recipient</dt>
                  <dd>{detail.customerName ?? '—'}</dd>
                </div>
                <div>
                  <dt>Last updated</dt>
                  <dd>
                    <UpdatedAt value={detail.lastUpdated} />
                  </dd>
                </div>
              </dl>
              <div className="dialog-actions">
                <button className="button" type="button" onClick={() => dismiss()}>
                  Close
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {guide && (
        <Dialog title="Cylinder status guide" close={() => setGuide(false)}>
          {(dismiss) => (
            <>
              <div className="dialog-body">
                <p className="muted">Available transitions depend on the current status. A recipient name is required for delivery.</p>
                <table className="guide-table">
                  <thead>
                    <tr>
                      <th scope="col">Current status</th>
                      <th scope="col">Available statuses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statuses.map((value) => (
                      <tr key={value}>
                        <th scope="row">
                          <StatusBadge status={value} />
                        </th>
                        <td>{transitions[value].map(statusLabel).join(', ') || 'No further changes'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dialog-actions">
                <button className="button" onClick={() => dismiss()}>
                  Close
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
