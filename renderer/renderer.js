const state = {
  videoFile: null,
  audioFile: null,
  merging: false,
  durationMismatch: null,
  durationCheckRequestId: 0,
  durationCheckInProgress: false
};

const videoDrop = document.getElementById("video-drop");
const audioDrop = document.getElementById("audio-drop");
const videoName = document.getElementById("video-name");
const audioName = document.getElementById("audio-name");
const mergeBtn = document.getElementById("merge-btn");
const statusText = document.getElementById("status-text");
const durationWarning = document.getElementById("duration-warning");
const progressBar = document.getElementById("progress-bar");
const videoPicker = document.getElementById("video-picker");
const audioPicker = document.getElementById("audio-picker");
let durationCheckTimerId = null;

const unsubscribeProgress = window.electronAPI.onMergeProgress((progress) => {
  if (!state.merging) {
    return;
  }

  if (typeof progress.percent === "number") {
    progressBar.style.width = `${progress.percent.toFixed(1)}%`;
    statusText.classList.remove("warn");
    statusText.textContent = `Merging... ${progress.percent.toFixed(1)}%`;
  } else {
    statusText.classList.remove("warn");
    statusText.textContent = `Merging... ${progress.mergedDurationSeconds.toFixed(1)}s processed`;
  }
});

window.addEventListener("beforeunload", () => {
  unsubscribeProgress();
});

window.addEventListener("dragover", (event) => {
  event.preventDefault();
});

window.addEventListener("drop", (event) => {
  event.preventDefault();
});

function formatDurationLabel(seconds) {
  return Number.isFinite(seconds) ? `${seconds.toFixed(2)}s` : "unknown";
}

function clearDurationMismatchWarning() {
  state.durationMismatch = null;
  durationWarning.classList.remove("visible");
  durationWarning.textContent = "";
}

function showDurationMismatchWarning(videoDurationSeconds, audioDurationSeconds) {
  state.durationMismatch = { videoDurationSeconds, audioDurationSeconds };
  durationWarning.classList.add("visible");
  durationWarning.textContent =
    "WARNING: Durations do not match. " +
    `Video ${formatDurationLabel(videoDurationSeconds)} vs ` +
    `audio ${formatDurationLabel(audioDurationSeconds)}.`;
}

async function runDurationCheck(requestId) {
  if (requestId !== state.durationCheckRequestId) {
    return null;
  }

  if (!state.videoFile || !state.audioFile) {
    state.durationCheckInProgress = false;
    refreshMergeButtonState();
    clearDurationMismatchWarning();
    return null;
  }

  try {
    const result = await window.electronAPI.checkDurationMismatch({
      videoPath: state.videoFile.path,
      audioPath: state.audioFile.path
    });

    if (requestId !== state.durationCheckRequestId) {
      return null;
    }

    if (result.ok && result.mismatch) {
      showDurationMismatchWarning(result.videoDurationSeconds, result.audioDurationSeconds);
    } else {
      clearDurationMismatchWarning();
    }

    return result;
  } catch (_error) {
    if (requestId !== state.durationCheckRequestId) {
      return null;
    }
    clearDurationMismatchWarning();
    return null;
  } finally {
    if (requestId === state.durationCheckRequestId) {
      state.durationCheckInProgress = false;
      refreshMergeButtonState();
      updateSelectionStatusText();
    }
  }
}

function updateSelectionStatusText() {
  if (state.merging) {
    return;
  }

  if (state.videoFile && state.audioFile && state.durationCheckInProgress) {
    statusText.classList.remove("warn");
    statusText.textContent = "Checking durations...";
    return;
  }

  if (state.videoFile && state.audioFile) {
    statusText.classList.remove("warn");
    statusText.textContent = "Ready to merge.";
    return;
  }

  statusText.classList.remove("warn");
  statusText.textContent = "Select one video and one audio file.";
}

function setFile(kind, file) {
  if (!file) {
    return false;
  }

  const resolvedPath = file.path || window.electronAPI.getPathForFile(file);
  if (!resolvedPath) {
    statusText.classList.add("warn");
    statusText.textContent = "Could not read file path for selected file.";
    return false;
  }

  const selectedFile = {
    name: file.name,
    path: resolvedPath
  };

  if (kind === "video") {
    state.videoFile = selectedFile;
    videoName.textContent = selectedFile.name;
    videoDrop.classList.add("ready");
  } else {
    state.audioFile = selectedFile;
    audioName.textContent = selectedFile.name;
    audioDrop.classList.add("ready");
  }

  refreshMergeButtonState();
  scheduleDurationCheck();
  return true;
}

function refreshMergeButtonState() {
  mergeBtn.disabled =
    !(state.videoFile && state.audioFile) || state.merging || state.durationCheckInProgress;
}

function clearProgress() {
  progressBar.style.width = "0%";
}

function resetSelectedFiles() {
  if (durationCheckTimerId !== null) {
    window.clearTimeout(durationCheckTimerId);
    durationCheckTimerId = null;
  }

  ++state.durationCheckRequestId;
  state.durationCheckInProgress = false;
  state.videoFile = null;
  state.audioFile = null;
  videoName.textContent = "No file selected";
  audioName.textContent = "No file selected";
  videoDrop.classList.remove("ready");
  audioDrop.classList.remove("ready");
  videoPicker.value = "";
  audioPicker.value = "";
  clearDurationMismatchWarning();
  refreshMergeButtonState();
}

function scheduleDurationCheck() {
  const requestId = ++state.durationCheckRequestId;

  if (!state.videoFile || !state.audioFile) {
    state.durationCheckInProgress = false;
    clearDurationMismatchWarning();
    refreshMergeButtonState();
    updateSelectionStatusText();
    return;
  }

  state.durationCheckInProgress = true;
  clearDurationMismatchWarning();
  refreshMergeButtonState();
  updateSelectionStatusText();

  if (durationCheckTimerId !== null) {
    window.clearTimeout(durationCheckTimerId);
  }

  durationCheckTimerId = window.setTimeout(() => {
    durationCheckTimerId = null;
    void runDurationCheck(requestId);
  }, 0);
}

function attachDropZone(dropZone, picker, kind) {
  dropZone.addEventListener("click", () => picker.click());
  dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      picker.click();
    }
  });

  picker.addEventListener("change", () => {
    const [file] = picker.files;
    if (file && setFile(kind, file)) {
      updateSelectionStatusText();
    }
  });

  const onDragState = (isOver) => {
    if (isOver) {
      dropZone.classList.add("drag-over");
    } else {
      dropZone.classList.remove("drag-over");
    }
  };

  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    onDragState(true);
  });

  dropZone.addEventListener("dragleave", () => {
    onDragState(false);
  });

  dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    onDragState(false);
    const [file] = event.dataTransfer.files;
    if (file && setFile(kind, file)) {
      updateSelectionStatusText();
    }
  });
}

attachDropZone(videoDrop, videoPicker, "video");
attachDropZone(audioDrop, audioPicker, "audio");
refreshMergeButtonState();
updateSelectionStatusText();

mergeBtn.addEventListener("click", async () => {
  if (!state.videoFile || !state.audioFile || state.merging || state.durationCheckInProgress) {
    return;
  }

  if (state.durationMismatch) {
    const shouldContinue = await window.electronAPI.confirmDurationMismatch({
      videoDurationSeconds: state.durationMismatch.videoDurationSeconds,
      audioDurationSeconds: state.durationMismatch.audioDurationSeconds
    });

    if (!shouldContinue) {
      statusText.classList.add("warn");
      statusText.textContent = "Merge canceled due to duration mismatch.";
      return;
    }
  }

  const suggestedName = `${state.videoFile.name.replace(/\.[^/.]+$/, "")}_merged.mp4`;
  const outputPath = await window.electronAPI.selectOutputPath(suggestedName);
  if (!outputPath) {
    statusText.classList.remove("warn");
    statusText.textContent = "Merge canceled: no output file selected.";
    return;
  }

  state.merging = true;
  refreshMergeButtonState();
  clearProgress();
  statusText.classList.remove("warn");
  statusText.textContent = "Starting ffmpeg...";

  const result = await window.electronAPI.mergeMedia({
    videoPath: state.videoFile.path,
    audioPath: state.audioFile.path,
    outputPath
  });

  state.merging = false;
  refreshMergeButtonState();

  if (!result.ok) {
    statusText.classList.add("warn");
    statusText.textContent = `Merge failed: ${result.error}`;
    return;
  }

  progressBar.style.width = "100%";
  statusText.classList.remove("warn");
  statusText.textContent = `Done. Saved to ${result.outputPath}`;
  resetSelectedFiles();
});
