/**
 * Zero-billing Mobile Number + Password credential helpers for CivicPulse.
 *
 * Firebase Phone Auth (SMS OTP) requires a paid Blaze billing account in production.
 * To keep CivicPulse 100% free (Spark plan) while letting citizens and officers
 * register and sign in with a 10-digit Indian mobile number, mobile logins map
 * deterministically to a synthetic Firebase Email/Password identity under
 * `@phone.civicpulse.in`, while always displaying the formatted mobile number
 * in the UI and storing the real mobile number in protected PII fields.
 */

export const SYNTHETIC_PHONE_EMAIL_DOMAIN = 'phone.civicpulse.in';

/**
 * Normalizes an Indian mobile number input (supports +91, 91, leading 0, spaces, hyphens).
 * Returns the 10-digit string starting with 6-9, or null if invalid.
 */
export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9][0-9]{9}$/.test(digits)) {
    return digits;
  }
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9][0-9]{9}$/.test(digits.slice(1))) {
    return digits.slice(1);
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9][0-9]{9}$/.test(digits.slice(2))) {
    return digits.slice(2);
  }
  return null;
}

/**
 * Formats a 10-digit Indian mobile number cleanly for display, e.g. "+91 98480 12345".
 */
export function formatIndianMobileDisplay(digits10: string): string {
  const clean = normalizeIndianMobile(digits10);
  if (!clean) return digits10.trim();
  return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
}

/**
 * Converts a normalized 10-digit mobile number to its synthetic Firebase Auth email.
 */
export function mobileToSyntheticAuthEmail(digits10: string): string {
  const normalized = normalizeIndianMobile(digits10);
  if (!normalized) {
    throw new Error('Invalid 10-digit Indian mobile number.');
  }
  return `${normalized}@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`;
}

export function isSyntheticPhoneAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`);
}

export function extractMobileFromSyntheticEmail(email?: string | null): string | null {
  if (!isSyntheticPhoneAuthEmail(email)) return null;
  const localPart = email!.trim().toLowerCase().split('@')[0];
  return normalizeIndianMobile(localPart);
}

/**
 * Masks the internal synthetic email domain so users always see their mobile number.
 */
export function formatAccountIdentifierForDisplay(email?: string | null): string {
  if (!email) return '';
  const mobile = extractMobileFromSyntheticEmail(email);
  if (mobile) {
    return `${formatIndianMobileDisplay(mobile)} (Mobile Login)`;
  }
  return email;
}

export type ResolvedCredentialIdentifier =
  | {
      type: 'email';
      authEmail: string;
      displayIdentifier: string;
    }
  | {
      type: 'phone';
      authEmail: string;
      mobile10: string;
      displayIdentifier: string;
    }
  | {
      type: 'invalid';
      error: string;
    };

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Accepts either a standard email address OR a 10-digit Indian mobile number
 * for unified sign-in.
 */
export function resolveCredentialIdentifier(identifier: string): ResolvedCredentialIdentifier {
  const trimmed = identifier.trim();
  if (!trimmed) {
    return {
      type: 'invalid',
      error: 'Please enter your registered 10-digit mobile number or email address.',
    };
  }

  if (trimmed.includes('@')) {
    if (!BASIC_EMAIL_RE.test(trimmed)) {
      return {
        type: 'invalid',
        error: 'Please enter a valid email address.',
      };
    }
    return {
      type: 'email',
      authEmail: trimmed.toLowerCase(),
      displayIdentifier: trimmed.toLowerCase(),
    };
  }

  const mobile10 = normalizeIndianMobile(trimmed);
  if (mobile10) {
    return {
      type: 'phone',
      authEmail: mobileToSyntheticAuthEmail(mobile10),
      mobile10,
      displayIdentifier: formatIndianMobileDisplay(mobile10),
    };
  }

  return {
    type: 'invalid',
    error: 'Enter a valid 10-digit Indian mobile number (e.g., 9848012345) or email address.',
  };
}
