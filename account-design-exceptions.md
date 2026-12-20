# Customer account layout

The redesign kit supersedes the former exceptions. Use design.md for the shared brand, typography, accessibility and motion. References 04–06 establish the account layout only. All account screens inherit Base navigation, the locale control and the public palette.

- /account pairs the existing hero-atelier-mobile.webp editorial still life with inline authentication. The form comes first on narrow screens.
- /account/profil uses the account sidebar, a horizontally scrollable mobile section list and the authenticated profile. Account pages are private, no-store and noindex.
- The profile editor is a native dialog with a fixed action area and a scrollable body. Discarding resets edits and returning focus preserves keyboard context. The email link sends users to the existing security flow. WhatsApp accounts do not display a phone identifier as an email address.
- Photo changes and removals use separate explicit confirmations. A temporary local preview precedes submission. The server controls the final attention-based square crop, so the final framing can differ from the preview. Avatar submissions save independently of text fields.
- The account route loads account.css, account-auth.css, account-dashboard.css, account-modal.css and account-forms.css as appropriate. Account styling aliases shared design tokens. Cards use 12px corners, dialogs 16px and inputs 8px. Native full-screen mobile editors retain square outer edges.

For local QA use a disposable database and synthetic identities. Verify keyboard dismissal, discard and reopen, invalid phone handling, save, avatar preview and cancellation, and account navigation across all three languages. Provider emails and OAuth require an approved test environment.
