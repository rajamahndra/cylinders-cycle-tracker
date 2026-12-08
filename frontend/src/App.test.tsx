import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('rejects empty sign-in and shows an error for each field', async () => {
  const fetch = vi.fn(async (_url: string, _options?: RequestInit) => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  const user = userEvent.setup();
  render(<App />);
  const submit = await screen.findByRole('button', { name: 'Sign in' });
  const username = screen.getByLabelText('Username');
  const password = screen.getByLabelText('Password', { selector: 'input' });

  await user.click(submit);
  expect(screen.getByText('Username is required.').id).toBe(username.getAttribute('aria-describedby'));
  expect(screen.getByText('Password is required.').id).toBe(password.getAttribute('aria-describedby'));
  expect(document.activeElement).toBe(username);
  expect(fetch).toHaveBeenCalledTimes(1); // Session check only.

  await user.type(username, 'operator');
  expect(screen.queryByText('Username is required.')).toBeNull();
  await user.click(submit);
  expect(document.activeElement).toBe(password);
  expect(fetch).toHaveBeenCalledTimes(1);
  await user.type(password, 'test-password');
  expect(screen.queryByText('Password is required.')).toBeNull();
  await user.click(submit);
  expect(fetch.mock.lastCall?.[1]?.method).toBe('POST');
});
