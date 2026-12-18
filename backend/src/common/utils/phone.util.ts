import { CountryCode, parsePhoneNumberFromString } from 'libphonenumber-js';

export interface ParsedE164Phone {
  e164: string;
  digits: string;
  country?: CountryCode;
}

/**
 * Strictly parses and normalizes a phone number into E.164 (`+919876543210`)
 * and digits (`919876543210`) using libphonenumber-js.
 * Never guesses a country code when an international `+` prefix is absent unless
 * an explicit ISO country code is supplied by the country selector.
 */
export function parseE164Phone(
  raw: string,
  defaultCountry?: CountryCode,
): ParsedE164Phone | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const cleaned = trimmed.startsWith('00') ? `+${trimmed.slice(2)}` : trimmed;
  if (!cleaned.startsWith('+') && !defaultCountry) {
    return null;
  }

  const parsed = parsePhoneNumberFromString(
    cleaned,
    cleaned.startsWith('+') ? undefined : defaultCountry,
  );
  if (!parsed || !parsed.isValid()) {
    return null;
  }

  const e164 = parsed.number;
  return {
    e164,
    digits: e164.slice(1),
    country: parsed.country,
  };
}

/**
 * Validates a WhatsApp Cloud API `messages[].from` sender value strictly as
 * an international phone number. Rejects Business-Scoped User IDs (BSUIDs like
 * `IN.12345...`) and arbitrary non-phone strings.
 */
export function metaSenderToDigits(rawFrom: unknown): string | null {
  if (typeof rawFrom !== 'string') return null;
  const trimmed = rawFrom.trim().replace(/^\+/, '');
  if (!/^[1-9][0-9]{7,14}$/.test(trimmed)) {
    return null;
  }
  const parsed = parsePhoneNumberFromString(`+${trimmed}`);
  if (!parsed || !parsed.isValid()) {
    return null;
  }
  return parsed.number.slice(1);
}

/** Redacts all but the country/prefix and last 2 digits for safe operational logging. */
export function redactPhone(raw: string): string {
  const clean = (raw || '').trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}****${clean.slice(-2)}`;
}

export function normalizeMobileNumber(raw: string): string {
  const trimmed = raw.trim().replace(/[\s\-()]/g, '');
  if (trimmed.startsWith('00')) {
    return '+' + trimmed.slice(2);
  }
  if (trimmed.startsWith('+')) {
    const parsed = parsePhoneNumberFromString(trimmed);
    if (parsed && parsed.isValid()) {
      return parsed.number;
    }
  }
  return trimmed;
}

export function calculateWorkerProfileCompletion(profile: {
  fullName?: string | null;
  profileImageUrl?: string | null;
  dateOfBirth?: Date | null;
  age?: number | null;
  currentLocation?: string | null;
  city?: string | null;
  address?: string | null;
  previousExperience?: string | null;
  languagesKnown?: string[] | null;
  categoryCount?: number;
}): number {
  let score = 0;
  const total = 8;
  if (profile.fullName?.trim()) score++;
  if (profile.profileImageUrl?.trim()) score++;
  if (profile.dateOfBirth || (profile.age && profile.age > 0)) score++;
  if (profile.currentLocation?.trim() && profile.city?.trim()) score++;
  if (profile.address?.trim()) score++;
  if (profile.previousExperience?.trim()) score++;
  if (profile.languagesKnown && profile.languagesKnown.length > 0) score++;
  if ((profile.categoryCount ?? 0) > 0) score++;
  return Math.round((score / total) * 100);
}
