const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  selectOutputPath: (suggestedName) => ipcRenderer.invoke("select-output-path", suggestedName),
  mergeMedia: (payload) => ipcRenderer.invoke("merge-media", payload),
  checkDurationMismatch: (payload) => ipcRenderer.invoke("check-duration-mismatch", payload),
  confirmDurationMismatch: (payload) => ipcRenderer.invoke("confirm-duration-mismatch", payload),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onMergeProgress: (listener) => {
    const wrapped = (_event, data) => listener(data);
    ipcRenderer.on("merge-progress", wrapped);
    return () => ipcRenderer.removeListener("merge-progress", wrapped);
  }
});
