export function normalizeMobileNumber(raw: string): string {
  const trimmed = raw.trim().replace(/[\s\-()]/g, '');
  if (trimmed.startsWith('00')) {
    return '+' + trimmed.slice(2);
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
