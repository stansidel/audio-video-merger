const state = {
  videoFile: null,
  audioFile: null,
  merging: false
};

const videoDrop = document.getElementById("video-drop");
const audioDrop = document.getElementById("audio-drop");
const videoName = document.getElementById("video-name");
const audioName = document.getElementById("audio-name");
const mergeBtn = document.getElementById("merge-btn");
const statusText = document.getElementById("status-text");
const progressBar = document.getElementById("progress-bar");
const videoPicker = document.getElementById("video-picker");
const audioPicker = document.getElementById("audio-picker");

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
  return true;
}

function refreshMergeButtonState() {
  mergeBtn.disabled = !(state.videoFile && state.audioFile) || state.merging;
}

function clearProgress() {
  progressBar.style.width = "0%";
}

function resetSelectedFiles() {
  state.videoFile = null;
  state.audioFile = null;
  videoName.textContent = "No file selected";
  audioName.textContent = "No file selected";
  videoDrop.classList.remove("ready");
  audioDrop.classList.remove("ready");
  videoPicker.value = "";
  audioPicker.value = "";
  refreshMergeButtonState();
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
      statusText.classList.remove("warn");
      statusText.textContent = "Ready to merge once both files are selected.";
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
      statusText.classList.remove("warn");
      statusText.textContent = "Ready to merge once both files are selected.";
    }
  });
}

attachDropZone(videoDrop, videoPicker, "video");
attachDropZone(audioDrop, audioPicker, "audio");
refreshMergeButtonState();

mergeBtn.addEventListener("click", async () => {
  if (!state.videoFile || !state.audioFile || state.merging) {
    return;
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
  if (result.durationWarning) {
    statusText.classList.add("warn");
    statusText.textContent = `Done. ${result.durationWarning}`;
    resetSelectedFiles();
    return;
  }

  statusText.classList.remove("warn");
  statusText.textContent = `Done. Saved to ${result.outputPath}`;
  resetSelectedFiles();
});
