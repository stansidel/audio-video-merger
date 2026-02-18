# Audio + Video Merger

Electron desktop app that wraps:

```bash
ffmpeg -i video_in.mp4 -i audio_in.mp4 -c copy merged_out.mp4
```

## Requirements

- Node.js 18+ (or current LTS)
- `ffmpeg` available on your shell `PATH`
- Optional: `ffprobe` on `PATH` for duration checks

## Run

```bash
npm install
npm start
```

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
