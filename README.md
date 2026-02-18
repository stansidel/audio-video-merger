# Audio + Video Merger

Electron desktop app that wraps:

```bash
ffmpeg -i video_in.mp4 -i audio_in.mp4 -c copy merged_out.mp4
```

## Development Requirements

- Node.js 18+ (or current LTS)
- npm

## Run (Dev)

```bash
npm install
npm start
```

## Build Standalone App

The packaged app includes bundled `ffmpeg` and `ffprobe`, so end users do not need Node.js, Homebrew, or any extra dependency manager.

```bash
npm run dist
```

Build outputs are written to `dist/`:

- macOS: `.dmg` and `.zip`
- Windows: NSIS installer (`.exe`)
- Linux: `AppImage`

## macOS Signing + Notarization

The project is configured for macOS hardened runtime signing and notarization via `electron-builder` `afterSign`.

Set these environment variables before running a mac build:

```bash
export CSC_NAME="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="you@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="TEAMID"
```

Then build:

```bash
npm run dist:mac
```

Optional:

- Set `APPLE_KEYCHAIN_PROFILE` to use `notarytool` keychain credentials instead of Apple ID/app password.
- Set `APPLE_KEYCHAIN=~/Library/Keychains/login.keychain-db` if the keychain profile is not found during automated builds.
- Set `SKIP_NOTARIZE=true` to skip notarization for local test builds.

## Features

- Two drag-and-drop areas:
  - Video input file
  - Audio input file
- `Merge Files` button:
  - Disabled until both files are selected
  - Disabled while merge is running
- Save dialog for output location/file name before merge starts
- ffmpeg progress display when available (`-progress pipe:2`)
- Duration check runs after file selection changes (uses `ffprobe` if found)
- Prominent mismatch warning in UI when durations differ
- Confirmation popup before merge when durations differ
