import { auth } from './firebase';

export async function adminRequest<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const token = await currentUser.getIdToken();
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
  return payload as T;
}

export async function trackService(reference: string, pin: string) {
  const response = await fetch('/api/public/track', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference, pin }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'We could not verify those details.');
  return payload;
}

export async function submitCustomerReview(reference: string, pin: string, rating: number, testimonial: string) {
  const response = await fetch('/api/public/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference, pin, rating, testimonial }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Your review could not be submitted.');
  return payload as { success: boolean; message: string };
}
