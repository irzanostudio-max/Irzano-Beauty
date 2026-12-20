import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('motion, scrollbar & persistent-shell stability invariants', () => {
  test('global.css reserves classic scrollbar width via scrollbar-gutter: stable', () => {
    const css = read('src/styles/global.css');
    expect(css).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable;/s);
  });

  test('scroll lock is centralized in global.css without duplicate html:has rules', () => {
    const globalCss = read('src/styles/global.css');
    const modalCss = read('src/styles/account-modal.css');
    const authCss = read('src/styles/auth.css');
    expect(globalCss).toContain("html[data-modal-open='1']");
    expect(globalCss).toContain('html:has(dialog[open])');
    expect(modalCss).not.toContain('html:has(.acct-modal[open])');
    expect(authCss).not.toContain('html:has(dialog.auth-panel[open])');
  });

  test('route transitions and dialogs animate opacity without sliding the whole viewport', () => {
    const globalCss = read('src/styles/global.css');
    expect(globalCss).toMatch(/@keyframes vt-fade-in\s*\{\s*from\s*\{\s*opacity:\s*0;\s*\}\s*to\s*\{\s*opacity:\s*1;\s*\}\s*\}/);
    expect(globalCss).toMatch(/@keyframes dialog-in\s*\{\s*from\s*\{\s*opacity:\s*0;\s*\}\s*\}/);
    expect(globalCss).toMatch(/@keyframes dialog-out\s*\{\s*to\s*\{\s*opacity:\s*0;\s*\}\s*\}/);
  });

  test('account header stays stationary on account routes and uses no raw 100vw banner leak', () => {
    const headerCss = read('src/styles/boutique-header.css');
    const accountCss = read('src/styles/account.css');
    expect(headerCss).toContain('body:has(.acct) .boutique-header.is-away { transform: none; }');
    expect(accountCss).not.toContain('100vw');
  });

  test('motion tokens match restrained commerce timing ranges', () => {
    const tokens = read('src/styles/tokens.css');
    expect(tokens).toContain('--ease-enter: cubic-bezier(0.22, 1, 0.36, 1);');
    expect(tokens).toContain('--t-page: 180ms;');
    expect(tokens).toContain('--t-dialog-in: 220ms;');
    expect(tokens).toContain('--t-toast-in: 210ms;');
  });

  test('favorites toggle prevents duplicate in-flight mutations', () => {
    const memberSrc = read('src/scripts/member.ts');
    expect(memberSrc).toContain('const inFlight = new Set<string>();');
    expect(memberSrc).toContain('if (inFlight.has(favId)) return;');
  });

  test('toast host stays on document.body and evicts stale toasts when full', () => {
    const toastSrc = read('src/scripts/toast.ts');
    expect(toastSrc).toContain('region.parentElement !== document.body');
    expect(toastSrc).toContain('while (visible.size >= cap)');
  });
});
