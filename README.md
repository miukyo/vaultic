<p align="center">
  <img src="./public/icon.svg" alt="Vaultic logo" width="72" height="72" />
</p>

<h1 align="center">Vaultic</h1>

<p align="center">
  A zero-knowledge, offline-first PWA vault for <strong>2FA codes</strong>, <strong>passwords</strong>, and <strong>Markdown notes</strong> — built with <strong>Solid 2</strong>, <strong><code>@ui-sdk/solid</code></strong>, <strong>Tailwind CSS v4</strong>, and <strong>Tiptap</strong>.
</p>

## Features

- **2FA Authenticator (TOTP)**
  - RFC 6238 codes (SHA-1, SHA-256, SHA-512; 6/7/8 digits; custom period) with live countdown ring and one-tap copy.
  - Add accounts via **live QR camera scan**, **QR screenshot upload**, **manual entry**, or **bulk import**:
    - **2FAS Authenticator** (`.2fas` unencrypted JSON)
    - **Google Authenticator** (`otpauth-migration://` bulk QR codes or URIs)
    - **Plaintext `otpauth://` URIs** (e.g. Ente Auth exports)
  - Automatic duplicate detection across imports.
  - Service brand logos fetched from [theSVG](https://thesvg.org) (light/dark aware) and cached locally in IndexedDB for offline use.

- **Passwords**
  - Searchable grouped list with reveal/hide (`PasswordInput`).
  - Built-in CSPRNG password generator with length slider, character toggles, and entropy strength meter.
  - Auto-clearing clipboard copy (25 s).

- **Markdown Notes**
  - Notion-like WYSIWYG Markdown editor powered by **Tiptap** (`StarterKit`, nested task lists, live shortcuts like `#`, `-`, `[ ]`, `>`, `` `code` ``).
  - Notes are stored as portable Markdown inside the encrypted vault.

- **Offline-First PWA & Sync**
  - Installable standalone PWA with service worker caching (app shell + Privacy/ToS pages).
  - Optional **Google Drive** encrypted sync using the hidden `drive.appdata` folder — OAuth tokens live strictly in memory and are never cached.
  - Export and restore encrypted `.json` backups offline.

## Security Model

- **Encryption:** `AES-256-GCM` with a fresh random 96-bit IV on every save and authenticated additional data (`vaultic:v1:aes-256-gcm`).
- **Key derivation:** `PBKDF2-SHA256` (600,000 iterations) with a random 16-byte salt from your 6-digit PIN.
- **Zero-knowledge storage:** Only the encrypted envelope is written to IndexedDB, backups, or Google Drive. Your PIN, derived key, and Google OAuth access token stay in memory only while unlocked.
- **Auto-lock:** Configurable inactivity timeout plus optional immediate lock when backgrounded.
- **No tracking:** No analytics, ads, or external font CDNs (Inter Tight Variable is self-hosted).

> **Note:** A 6-digit PIN is convenient for quick unlocking, but offers less offline brute-force entropy than a long passphrase if someone gains access to your encrypted backup or Drive file.

## Local Development

```bash
pnpm install
pnpm dev
```

Build for production:

```bash
pnpm build
pnpm preview
```

## Legal

- [Privacy Policy](./public/privacy.html)
- [Terms of Service](./public/terms.html)

## Credits

- Solar icons by 480 Design (https://www.figma.com/community/file/1166831539721848736), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modified by icons-d2.
- Service brand logos via [theSVG](https://thesvg.org).
