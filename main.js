const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("node:path");
const { spawn } = require("node:child_process");
const ffmpegStaticPath = require("ffmpeg-static");
const ffprobeStatic = require("ffprobe-static");

let mainWindow;
const DURATION_MISMATCH_THRESHOLD_SECONDS = 0.5;
const ffmpegCommand = resolveBundledBinaryPath(ffmpegStaticPath) || "ffmpeg";
const ffprobeCommand = resolveBundledBinaryPath(ffprobeStatic?.path) || "ffprobe";

function resolveBundledBinaryPath(binaryPath) {
  if (typeof binaryPath !== "string" || binaryPath.length === 0) {
    return null;
  }

  if (!app.isPackaged) {
    return binaryPath;
  }

  return binaryPath.replace("app.asar", "app.asar.unpacked");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 650,
    minWidth: 760,
    minHeight: 560,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile("renderer/index.html");
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("select-output-path", async (_event, suggestedName = "merged_output.mp4") => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Save Merged Video",
    defaultPath: suggestedName,
    filters: [
      { name: "MP4 Video", extensions: ["mp4"] },
      { name: "All Files", extensions: ["*"] }
    ]
  });

  return result.canceled ? null : result.filePath;
});

function parseTimestampToSeconds(value) {
  const parts = value.split(":").map((piece) => Number.parseFloat(piece));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return null;
  }

  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function probeDurationSeconds(filePath) {
  return new Promise((resolve) => {
    const ffprobe = spawn(ffprobeCommand, [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath
    ]);

    let output = "";

    ffprobe.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });

    ffprobe.on("error", () => {
      resolve(null);
    });

    ffprobe.on("close", (code) => {
      if (code !== 0) {
        resolve(null);
        return;
      }

      const value = Number.parseFloat(output.trim());
      resolve(Number.isFinite(value) ? value : null);
    });
  });
}

ipcMain.handle("check-duration-mismatch", async (_event, payload) => {
  const { videoPath, audioPath } = payload || {};
  if (!videoPath || !audioPath) {
    return {
      ok: false,
      error: "Missing required file path(s).",
      mismatch: false,
      videoDurationSeconds: null,
      audioDurationSeconds: null
    };
  }

  const [videoDurationSeconds, audioDurationSeconds] = await Promise.all([
    probeDurationSeconds(videoPath),
    probeDurationSeconds(audioPath)
  ]);

  if (!Number.isFinite(videoDurationSeconds) || !Number.isFinite(audioDurationSeconds)) {
    return {
      ok: false,
      error: "Could not read one or both durations with ffprobe.",
      mismatch: false,
      videoDurationSeconds,
      audioDurationSeconds
    };
  }

  return {
    ok: true,
    mismatch:
      Math.abs(videoDurationSeconds - audioDurationSeconds) > DURATION_MISMATCH_THRESHOLD_SECONDS,
    videoDurationSeconds,
    audioDurationSeconds
  };
});

ipcMain.handle("confirm-duration-mismatch", async (_event, payload) => {
  const { videoDurationSeconds, audioDurationSeconds } = payload || {};
  const videoLabel = Number.isFinite(videoDurationSeconds)
    ? `${videoDurationSeconds.toFixed(2)}s`
    : "Unknown";
  const audioLabel = Number.isFinite(audioDurationSeconds)
    ? `${audioDurationSeconds.toFixed(2)}s`
    : "Unknown";

  const result = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: "Duration Mismatch",
    message: "Video and audio durations do not match.",
    detail: `Video: ${videoLabel}\nAudio: ${audioLabel}\n\nContinue merging anyway?`,
    buttons: ["Continue", "Cancel"],
    defaultId: 1,
    cancelId: 1
  });

  return result.response === 0;
});

ipcMain.handle("merge-media", async (_event, payload) => {
  const { videoPath, audioPath, outputPath } = payload || {};

  if (!videoPath || !audioPath || !outputPath) {
    return { ok: false, error: "Missing required file path(s)." };
  }

  const videoDurationSeconds = await probeDurationSeconds(videoPath);

  return new Promise((resolve) => {
    const ffmpegArgs = [
      "-y",
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-c",
      "copy",
      "-progress",
      "pipe:2",
      "-nostats",
      outputPath
    ];

    const ffmpeg = spawn(ffmpegCommand, ffmpegArgs);
    let stderrBuffer = "";
    let mergedDurationSeconds = 0;
    const totalSeconds = Number.isFinite(videoDurationSeconds) ? videoDurationSeconds : null;

    ffmpeg.stderr.on("data", (chunk) => {
      stderrBuffer += chunk.toString();
      const lines = stderrBuffer.split(/\r?\n/);
      stderrBuffer = lines.pop() || "";

      for (const line of lines) {
        if (line.startsWith("out_time_ms=")) {
          const outTimeMicroseconds = Number.parseInt(line.slice("out_time_ms=".length), 10);
          if (Number.isFinite(outTimeMicroseconds)) {
            mergedDurationSeconds = outTimeMicroseconds / 1000000;
          }
        } else if (line.startsWith("out_time=")) {
          const parsed = parseTimestampToSeconds(line.slice("out_time=".length));
          if (Number.isFinite(parsed)) {
            mergedDurationSeconds = parsed;
          }
        }

        if (line.startsWith("progress=") || line.startsWith("out_time")) {
          let percent = null;
          if (totalSeconds && totalSeconds > 0) {
            percent = Math.min(100, Math.max(0, (mergedDurationSeconds / totalSeconds) * 100));
          }

          mainWindow.webContents.send("merge-progress", {
            mergedDurationSeconds,
            totalSeconds,
            percent
          });
        }
      }
    });

    ffmpeg.on("error", (error) => {
      if (error.code === "ENOENT") {
        resolve({
          ok: false,
          error:
            "ffmpeg executable is unavailable. Reinstall the app or install ffmpeg on your PATH."
        });
        return;
      }

      resolve({ ok: false, error: error.message || "Failed to start ffmpeg." });
    });

    ffmpeg.on("close", (code) => {
      if (code === 0) {
        resolve({
          ok: true,
          outputPath
        });
        return;
      }

      resolve({
        ok: false,
        error: `ffmpeg exited with code ${code}.`
      });
    });
  });
});
