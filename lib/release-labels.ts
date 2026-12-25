import type { Release } from './model';

/** Shared user-facing language. Storage/API confidence values remain unchanged. */
export const releaseLabels = {
  available: 'Available',
  soon: 'Coming Soon',
  unknown: 'TBA',
  unconfirmed: 'Unconfirmed',
} as const;

/** How a release is watched, when no service is named. */
export const releaseServices: Record<Release['kind'], string> = {
  Digital: 'Rent or buy',
  PVOD: 'Premium rent or buy',
  Subscription: 'Subscription',
};
export const releaseService = (release: { kind: Release['kind']; platform?: string | null }) =>
  release.platform || releaseServices[release.kind];
