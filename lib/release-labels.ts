import type { Release } from './model';

/** Shared user-facing language. Storage/API confidence values remain unchanged. */
export const releaseLabels = {
  available: 'Available',
  soon: 'Coming Soon',
  unknown: 'TBA',
  unconfirmed: 'Unconfirmed',
} as const;

/** The service that streams a release. Only film details describe a rental or purchase. */
export const streamingService = (release: { kind: Release['kind']; platform?: string | null }) =>
  release.platform || (release.kind === 'Subscription' ? 'Subscription' : null);
