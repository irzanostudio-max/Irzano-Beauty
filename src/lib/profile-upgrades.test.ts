import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { isAvatarType, normalizeAvatarMime } from './avatar-image';
import { avatarUrl } from './avatar';

describe('/account/profil upgrades & 100% Turso storage invariant', () => {
  test('vercel.json allows same-origin camera permission for live viewfinder', () => {
    const cfg = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const allHeaders = cfg.headers.find((h: { source: string }) => h.source === '/(.*)')?.headers ?? [];
    const pp = allHeaders.find((h: { key: string }) => h.key === 'Permissions-Policy')?.value ?? '';
    expect(pp).toContain('camera=(self)');
    expect(pp).not.toContain('camera=()');
  });

  test('avatar mime helper accepts image/jpg alias and rejects unsupported types', () => {
    expect(normalizeAvatarMime('image/JPG')).toBe('image/jpeg');
    expect(isAvatarType('image/jpg')).toBe(true);
    expect(isAvatarType('image/png')).toBe(true);
    expect(isAvatarType('image/webp')).toBe(true);
    expect(isAvatarType('image/svg+xml')).toBe(false);
  });

  test('avatarUrl adds a stable short cache-busting version param', () => {
    const url = avatarUrl('avatars/12345678-1234-1234-1234-1234567890ab.webp');
    expect(url).toBe('/api/account/avatar?v=12345678');
    expect(avatarUrl('')).toBe('');
  });

  test('account API redirects immediately to selected preferred language and sets irzano_lang cookie', () => {
    const apiSrc = readFileSync(resolve(process.cwd(), 'src/pages/api/account.ts'), 'utf8');
    expect(apiSrc).toContain("case 'locale-save':");
    expect(apiSrc).toContain("cookies.set('irzano_lang'");
    expect(apiSrc).toContain("localePath(targetLang, '/account/profil') + '?ok=locale'");
  });

  test('ProfileSection wires live camera dialog and circular crop mask', () => {
    const profileSrc = readFileSync(resolve(process.cwd(), 'src/components/account/ProfileSection.astro'), 'utf8');
    const accountJs = readFileSync(resolve(process.cwd(), 'src/scripts/account.ts'), 'utf8');
    expect(profileSrc).toContain('data-camera-modal');
    expect(profileSrc).toContain('data-crop-stage');
    expect(accountJs).toContain('navigator.mediaDevices.getUserMedia');
    expect(accountJs).toContain('track.stop()');
    expect(accountJs).toContain('avatarStorageUnavailable');
  });

  test('zero runtime dependency on Vercel Blob in avatar-storage, storage, and avatar API', () => {
    for (const rel of [
      'src/lib/avatar-storage.ts',
      'src/lib/storage.ts',
      'src/pages/api/account/avatar.ts',
      'src/pages/media/u/[...key].ts',
    ]) {
      const content = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(content, rel).not.toContain('@vercel/blob');
      expect(content, rel).not.toContain('BLOB_READ_WRITE_TOKEN');
      expect(content, rel).not.toContain('AVATAR_BLOB_READ_WRITE_TOKEN');
    }
  });
});
