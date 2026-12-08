export const statuses = ['Empty', 'Filled', 'Delivered', 'InMaintenance', 'Retired'] as const;
export type Status = (typeof statuses)[number];
export const transitions: Record<Status, Status[]> = {
  Empty: ['Filled', 'InMaintenance', 'Retired'],
  Filled: ['Delivered', 'InMaintenance', 'Retired'],
  Delivered: ['Empty'],
  InMaintenance: ['Empty', 'Retired'],
  Retired: [],
};
export const gases = ['Oxygen', 'Nitrogen', 'Argon', 'Carbon Dioxide', 'Acetylene', 'Hydrogen'];

export interface Cylinder {
  id: number;
  serialNumber: string;
  gasType: string;
  status: Status;
  customerName: string | null;
  lastUpdated: string;
}
export interface Page {
  items: Cylinder[];
  page: number;
  pageSize: number;
  totalCount: number;
}
export interface Summary {
  totalCount: number;
  byStatus: Partial<Record<Status, number>>;
}
export interface Session {
  username: string;
}

type Problem = { title?: string; detail?: string; errors?: Record<string, string[]> };
const responseMessages: Record<number, string> = {
  401: 'Your session has expired. Sign in again to continue.',
  429: 'Too many attempts. Try again in a moment.',
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem?: Problem,
  ) {
    super(problem?.detail || problem?.title || responseMessages[status] || `Request failed (HTTP ${status}).`);
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new Error('Unable to connect to the server. Try again.');
  }
  if (!response.ok) {
    const problem = response.headers.get('content-type')?.includes('json') ? await response.json().catch(() => undefined) : undefined;
    throw new ApiError(response.status, problem);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function json(method: 'POST' | 'PUT', body: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
