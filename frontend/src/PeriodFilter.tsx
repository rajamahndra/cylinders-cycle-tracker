import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const dayMs = 86_400_000;
const minDay = Date.parse('0001-01-01');
const maxDay = Date.parse('9999-12-31');
const isoDay = (day: number) => new Date(day).toISOString().slice(0, 10);
const todayInJakarta = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const rangeLabel = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const steps: Record<string, number | undefined> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

type Period = { from: string; to: string };

function monthStart(day: number, offset = 0) {
  const month = new Date(day);
  month.setUTCMonth(month.getUTCMonth() + offset, 1);
  return month.getTime();
}

function presets(today: string): { label: string; period: Period | null }[] {
  const stamp = Date.parse(today);
  const since = (months: number) => {
    const start = monthStart(stamp, -months);
    return isoDay(Math.min(start + (new Date(stamp).getUTCDate() - 1) * dayMs, monthStart(start, 1) - dayMs));
  };
  return [
    { label: 'Last month', period: { from: isoDay(monthStart(stamp, -1)), to: isoDay(monthStart(stamp) - dayMs) } },
    { label: 'Last 3 months', period: { from: since(3), to: today } },
    { label: 'Year to date', period: { from: `${today.slice(0, 4)}-01-01`, to: today } },
    { label: 'Last 12 months', period: { from: since(12), to: today } },
    { label: 'All dates', period: null },
  ];
}

export function PeriodFilter({ value, onChange }: { value: Period | null; onChange: (value: Period | null) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="period-filter"
      ref={root}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={trigger} className="button period-trigger" type="button" aria-controls={open ? id : undefined} aria-expanded={open} onClick={() => setOpen(!open)}>
        <CalendarDays size={17} aria-hidden="true" />
        <span>
          <span className="sr-only">Date range: </span>
          {value ? rangeLabel.formatRange(Date.parse(value.from), Date.parse(value.to)) : 'All dates'}
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <PeriodCalendar
          id={id}
          value={value}
          apply={(period) => {
            onChange(period);
            close();
          }}
        />
      )}
    </div>
  );
}

function PeriodCalendar({ id, value, apply }: { id: string; value: Period | null; apply: (value: Period | null) => void }) {
  const [today] = useState(todayInJakarta);
  const [start, setStart] = useState('');
  const [preview, setPreview] = useState('');
  const [cursor, setCursor] = useState(() => Date.parse(value?.to ?? today));
  const grid = useRef<HTMLDivElement>(null);
  const keyboardMove = useRef(false);
  const month = monthStart(cursor);
  const nextMonth = monthStart(cursor, 1);
  const firstColumn = (new Date(month).getUTCDay() + 6) % 7;
  const firstCell = month - firstColumn * dayMs;
  const [from, to] = start ? [start, preview || start].sort() : [value?.from ?? '', value?.to ?? ''];

  useLayoutEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
  }, [cursor]);

  function pick(day: string) {
    if (!start) setStart(day);
    else apply(day < start ? { from: day, to: start } : { from: start, to: day });
  }

  return (
    <div className="period-panel" id={id} role="group" aria-label="Last updated date range (WIB)">
      <div className="period-presets" role="group" aria-label="Preset date ranges">
        {presets(today).map(({ label, period }) => (
          <button key={label} type="button" aria-pressed={!start && period?.from === value?.from && period?.to === value?.to} onClick={() => apply(period)}>
            {label}
          </button>
        ))}
      </div>
      <div className="period-calendar">
        {/* ponytail: month-by-month navigation; add a month/year jump if operators need older records often. */}
        <div className="calendar-nav">
          <button type="button" className="icon-button" aria-label="Previous month" disabled={month <= minDay} onClick={() => setCursor(month - dayMs)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{monthLabel.format(month)}</strong>
          <button type="button" className="icon-button" aria-label="Next month" disabled={nextMonth > maxDay} onClick={() => setCursor(nextMonth)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="calendar-week" aria-hidden="true">
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div
          className="calendar-days"
          ref={grid}
          role="group"
          aria-label="Last updated date"
          onPointerLeave={() => setPreview('')}
          onKeyDown={(event) => {
            const step = steps[event.key];
            if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            const next = cursor + step * dayMs;
            if (next < minDay || next > maxDay) return;
            keyboardMove.current = true;
            setCursor(next);
          }}
        >
          {Array.from({ length: 42 }, (_, i) => {
            const stamp = firstCell + i * dayMs;
            const number = new Date(stamp).getUTCDate();
            if (stamp < month || stamp >= nextMonth)
              return (
                <span key={stamp} className="calendar-adjacent" aria-hidden="true">
                  {number}
                </span>
              );
            const day = isoDay(stamp);
            return (
              <button
                key={stamp}
                type="button"
                tabIndex={stamp === cursor ? 0 : -1}
                aria-label={dayLabel.format(stamp)}
                aria-current={day === today ? 'date' : undefined}
                aria-pressed={start ? day === start : day === from || day === to}
                data-range={day === from ? (day === to ? 'single' : 'start') : day === to ? 'end' : day > from && day < to ? 'middle' : undefined}
                onPointerEnter={() => {
                  if (start) setPreview(day);
                }}
                onFocus={() => {
                  if (start) setPreview(day);
                }}
                onClick={() => {
                  setCursor(stamp);
                  pick(day);
                }}
              >
                {number}
              </button>
            );
          })}
        </div>
        <p className="calendar-selection muted" aria-live="polite">
          {start ? `${dayLabel.format(Date.parse(start))} · Select an end date.` : 'Select a start date, then an end date (WIB).'}
        </p>
      </div>
    </div>
  );
}
