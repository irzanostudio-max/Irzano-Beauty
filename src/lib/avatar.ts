
/** Served URL for a stored avatar key (with short cache-busting version), or '' when empty. */
export function avatarUrl(key: string): string {
  if (!key.startsWith('avatars/')) return '';
  const v = key.replace(/^avatars\/|\.webp$/g, '').slice(0, 8);
  return v ? `/api/account/avatar?v=${v}` : '/api/account/avatar';
}

/** Up to two uppercase initials from the best available name, falling back to the email local part. */
export function initials(firstName: string, lastName: string, displayName: string, email: string): string {
  const letters = (first: string, second: string) =>
    (first.trim()[0] ?? '') + (second.trim()[0] ?? '');
  if (firstName.trim() || lastName.trim()) return letters(firstName, lastName).toUpperCase() || '·';
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return letters(parts[0], parts[1]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const local = email.replace(/^wa:\+?/, '').split('@')[0] ?? '';
  return (local.slice(0, 2) || '·').toUpperCase();
}
