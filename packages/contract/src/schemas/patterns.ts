// No zod import: reachable from the browser as '@hallspeak/contract/patterns', where
// the root barrel and './schemas' would both pull Hono into the bundle.

export const PIN_PATTERN = /^\d{6}$/;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

export const PASSWORD_MIN_LENGTH = 8;

// A request-size safety bound, not a checklist rule.
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_NUMBER_PATTERN = /\d/;

export const AI_TEXT_CONTEXT_MAX_LENGTH = 5000;
