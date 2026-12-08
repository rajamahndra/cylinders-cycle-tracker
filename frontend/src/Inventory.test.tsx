import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Inventory } from './Inventory';
import type { Cylinder, Page } from './api';

const row: Cylinder = { id: 1, serialNumber: 'CYL-000123', status: 'Delivered', gasType: 'Oxygen', customerName: "Café O'Brien", lastUpdated: '2026-10-11T01:49:00Z' };
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

function mount() {
  const fetch = vi.fn(async (input: string, options?: RequestInit) => {
    if (input.endsWith('/summary')) return reply({ totalCount: 1, byStatus: { Delivered: 1 } });
    if (options?.method === 'POST') return reply({ title: 'Serial number already exists.' }, 409);
    const filtered = new URL(input, 'http://localhost').searchParams.get('search');
    return reply({ items: filtered ? [] : [row], page: 1, pageSize: 10, totalCount: filtered ? 0 : 1 } satisfies Page);
  });
  vi.stubGlobal('fetch', fetch);
  render(<Inventory username="operator" signedOut={vi.fn()} />);
  return fetch;
}

// jsdom has the dialog element but no native modal methods.
const dialogPrototype = HTMLDialogElement.prototype;
if (!dialogPrototype.showModal)
  Object.assign(dialogPrototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows API results and an empty state after a search', async () => {
  const fetch = mount();
  expect(screen.getByText('Loading cylinder list…')).toBeTruthy();
  expect(await screen.findByText(row.serialNumber)).toBeTruthy();
  expect(screen.getByText("Café O'Brien")).toBeTruthy();
  expect(screen.getByText('11 October 2026')).toBeTruthy();
  expect(screen.getByText('08:49 WIB')).toBeTruthy();
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search cylinders' }), 'no match');
  expect(await screen.findByText('No cylinders found')).toBeTruthy();
  expect(fetch.mock.calls.some(([url]) => url.includes('search=no+match'))).toBe(true);
});

it('selects a range across months and clears the filter', async () => {
  vi.setSystemTime(new Date('2026-08-31T12:00:00Z'));
  const fetch = mount();
  await screen.findByText(row.serialNumber);
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: /Date range:/ });
  await user.click(trigger);
  expect(screen.queryByRole('dialog')).toBeNull();
  const start = screen.getByRole('button', { name: '31 August 2026' });
  await user.click(start);
  await user.hover(screen.getByRole('button', { name: '28 August 2026' }));
  expect(screen.getByRole('button', { name: '29 August 2026' }).getAttribute('data-range')).toBe('middle');
  expect(fetch.mock.calls.at(-1)?.[0]).not.toContain('updatedFrom');
  await user.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '1 September 2026' }));
  await user.keyboard('{Enter}');
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('updatedFrom=2026-08-31&updatedTo=2026-09-01');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);

  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Last 3 months' }));
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('updatedFrom=2026-05-31&updatedTo=2026-08-31');
  await user.click(trigger);
  await user.keyboard('{Escape}');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await user.click(trigger);
  await user.click(screen.getByRole('searchbox', { name: 'Search cylinders' }));
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'All dates' }));
  expect(fetch.mock.calls.at(-1)?.[0]).not.toContain('updatedFrom');
});

it('opens read-only cylinder details with a WIB timestamp', async () => {
  mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `View details for ${row.serialNumber}` }));
  const dialog = screen.getByRole('dialog', { name: 'Cylinder details' });
  for (const value of [row.serialNumber, row.gasType, row.status, row.customerName!, '11 October 2026', '08:49 WIB']) {
    expect(within(dialog).getByText(value)).toBeTruthy();
  }
  expect(within(dialog).queryByRole('textbox')).toBeNull();
  await user.click(within(dialog).getByRole('button', { name: /^Close$/ }));
  expect(screen.queryByRole('dialog', { name: 'Cylinder details' })).toBeNull();
});

it('shows allowed choices in the change status form', async () => {
  mount();
  await userEvent.click(await screen.findByRole('button', { name: `Change status ${row.serialNumber}` }));
  const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'New status' });
  expect(Array.from(select.options, (option) => [option.value, option.text])).toEqual([
    ['', 'Select a new status'],
    ['Empty', 'Empty'],
  ]);
});

it('confirms changes and shows a 409 without discarding inputs', async () => {
  const fetch = mount();
  await screen.findByText(row.serialNumber);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Add cylinder' }));
  const serial = screen.getByLabelText('Serial number');
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
  expect(screen.getByText('Serial number is required.')).toBeTruthy();
  expect(serial.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(serial);
  expect(screen.getByText('Select a gas type.', { selector: '.field-error' })).toBeTruthy();
  expect(screen.getByText('CYL-')).toBeTruthy();
  await user.type(serial, '000123');
  expect(serial.getAttribute('aria-invalid')).toBe('false');
  await user.selectOptions(screen.getByLabelText('Gas type'), 'Oxygen');
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
  expect(screen.getByRole('dialog', { name: 'Confirm changes' })).toBeTruthy();
  expect(fetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('dialog', { name: 'Changes not saved' })).toBeTruthy();
  expect(fetch.mock.lastCall?.[1]?.body).toBe(JSON.stringify({ serialNumber: 'CYL-000123', gasType: 'Oxygen' }));
  expect(screen.getByText('Serial number already exists.')).toBeTruthy();
  const popup = screen.getByRole('dialog', { name: 'Changes not saved' });
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.assign(popup, { getAnimations: () => [{ finished }] });
  await user.click(screen.getByRole('button', { name: 'Return to form' }));
  expect(popup.hasAttribute('open')).toBe(true);
  await act(async () => finish());
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Serial number' }).value).toBe('000123');
});

it('prefills only the digits when editing a cylinder', async () => {
  mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Edit ${row.serialNumber}` }));
  const serial = screen.getByRole<HTMLInputElement>('textbox', { name: 'Serial number' });
  expect(serial.value).toBe('000123');
  await user.clear(serial);
  expect(screen.getByText('CYL-')).toBeTruthy();
  await user.type(serial, '000456');
  await user.click(screen.getByRole('button', { name: 'Review changes' }));
  expect(screen.getByText('CYL-000456')).toBeTruthy();
});
