# Build Cloudroom from source

You need macOS on Apple Silicon, Git, Node.js 22.19+, Bun 1.4.4, pnpm 10.34.9, Python 3.11+, and Xcode Command Line Tools. Building needs no Cloudroom account.

Run these from this folder:

```sh
pnpm install --frozen-lockfile
pnpm exec turbo run build typecheck --filter=@cloudroom/app --filter=@cloudroom/server --filter=@cloudroom/desktop --concurrency=2
```

SQLite, file watching, and terminals use native modules, so their install scripts must run: `pnpm-workspace.yaml` lists the allowed ones. If your pnpm version differs, use `npx --yes pnpm@10.34.9`.

## Run in dev mode

Start the backend and browser UI, then Electron in a second terminal:

```sh
pnpm dev
pnpm exec turbo run dev --filter=@cloudroom/desktop
```

Dev mode uses its own ports and profile. Local agents need their own installed, signed-in CLIs. To use your own core for Cloud threads, see [connect the desktop app](../core/docs/setup.md#connect-the-desktop-app).

## Checks

```sh
pnpm exec turbo run test --filter=@cloudroom/scripts --filter=@cloudroom/config --concurrency=2
```

Desktop integration tests open real apps, so run them only in a test environment. The sync and preview helpers in `apps/server/src/assets/` are copies from the core, so change them there.

The build makes runnable bundles, not a signed installer.

## Offline

Cloudroom works with no network for everything local: local threads, all
locally installed agents and providers, plugins, skills, settings, and
Mac/PC-access previews over LAN. No account is required — setup opens at
"Connect an agent" and sign-in stays optional. Usage telemetry was removed:
no usage data leaves the machine.

Nothing phones home at startup. The only scheduled network touch is the
release-version check (every 5 minutes); disable it for a hard zero-request
guarantee:

```sh
ROOM_UPDATE_CHECK=0      # or CLOUDROOM_UPDATE_CHECK=0, or DO_NOT_TRACK=1
```

Needs the cloud (sign in when you want them): Cloud threads and sandboxes,
share links and Wrapped, leaderboard and referrals, phone relay, voice
transcription backup, bug-report upload, agent model ranking (Cmd+K falls back
to local ranking offline), and update downloads.
