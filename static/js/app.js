const recordButton = document.getElementById("recordButton");
const recordingStatus = document.getElementById("recordingStatus");
const recordingHint = document.getElementById("recordingHint");
const recordingTag = document.getElementById("recordingTag");
const micHalo = document.getElementById("micHalo");
const liveTranscript = document.getElementById("liveTranscript");
const languageLabel = document.getElementById("languageLabel");
const saveButton = document.getElementById("saveButton");
const clearButton = document.getElementById("clearButton");
const feedback = document.getElementById("feedback");
const historyList = document.getElementById("historyList");

let isRecording = false;
let currentRecorder = null;
let segmentTimer = null;
let transcriptParts = [];
let detectedLanguages = [];
let pendingUploads = Promise.resolve();
let activeEditId = null;
const SEGMENT_MS = 5000;

function showFeedback(message, isError = false) {
  feedback.textContent = message;
  feedback.style.color = isError ? "#d94c5a" : "#7d8799";
}

function renderTranscript() {
  const text = transcriptParts.join(" ").trim();
  liveTranscript.textContent = text || "";
  if (!text)
    liveTranscript.innerHTML =
      '<span class="placeholder">Your spoken words will appear here…</span>';
  saveButton.disabled = !text || isRecording;
  clearButton.disabled = !text && !isRecording;
}

function makeRecorder() {
  if (!isRecording) return;
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : "audio/webm";
  const recorder = new MediaRecorder(window.activeStream, { mimeType });
  currentRecorder = recorder;
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size > 0) {
      pendingUploads = pendingUploads
        .then(() => uploadSegment(blob))
        .catch((err) => {
          console.error("Segment transcription error:", err);
          showFeedback("Transcription error: " + err.message, true);
        });
    }
    if (isRecording) makeRecorder();
  };
  recorder.start();
  segmentTimer = setTimeout(() => {
    if (isRecording && recorder.state === "recording") recorder.stop();
  }, SEGMENT_MS);
}

async function uploadSegment(blob) {
  const form = new FormData();
  form.append("audio", blob, "speech.webm");
  const response = await fetch("/api/transcribe", {
    method: "POST",
    body: form,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.detail || data.error || `Server error: ${response.status}`,
    );
  }
  if (data.text) {
    transcriptParts.push(data.text);
    renderTranscript();
  }
  if (data.language) {
    detectedLanguages.push(data.language);
    const unique = [...new Set(detectedLanguages)];
    languageLabel.textContent = "Detected: " + unique.join(", ");
  }
  showFeedback(data.text ? "Transcribed a new audio segment." : "Listening…");
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    showFeedback(
      "Your browser does not support microphone recording. Try the latest Chrome or Edge.",
      true,
    );
    return;
  }
  try {
    window.activeStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });
    transcriptParts = [];
    detectedLanguages = [];
    renderTranscript();
    isRecording = true;
    recordButton.innerHTML =
      '<span class="record-icon">■</span> Stop recording';
    recordButton.classList.add("stop");
    recordingStatus.textContent = "Listening to your voice…";
    recordingHint.textContent =
      "Speak clearly. Your text will appear as segments are processed.";
    recordingTag.textContent = "RECORDING";
    recordingTag.classList.add("recording");
    micHalo.classList.add("active");
    clearButton.disabled = false;
    showFeedback("Recording started.");
    makeRecorder();
  } catch (error) {
    showFeedback("Microphone permission was denied or unavailable.", true);
  }
}

async function stopRecording() {
  isRecording = false;
  clearTimeout(segmentTimer);
  let finalSegmentStopped = Promise.resolve();
  if (currentRecorder && currentRecorder.state === "recording") {
    finalSegmentStopped = new Promise((resolve) => {
      currentRecorder.addEventListener("stop", resolve, { once: true });
      currentRecorder.stop();
    });
  }
  if (window.activeStream)
    window.activeStream.getTracks().forEach((track) => track.stop());
  recordButton.innerHTML = '<span class="record-icon">●</span> Start recording';
  recordButton.classList.remove("stop");
  recordingStatus.textContent = "Finishing transcription…";
  recordingHint.textContent =
    "Please wait while the last audio segment is processed.";
  recordingTag.textContent = "PROCESSING";
  recordingTag.classList.remove("recording");
  micHalo.classList.remove("active");
  await finalSegmentStopped;
  await pendingUploads;
  recordingStatus.textContent = "Recording complete";
  recordingHint.textContent = "Review your text and save it to your history.";
  recordingTag.textContent = "READY";
  renderTranscript();
  showFeedback("Recording stopped. Review your text, then save it.");
}

recordButton.addEventListener("click", () =>
  isRecording ? stopRecording() : startRecording(),
);

clearButton.addEventListener("click", () => {
  if (isRecording) return;
  transcriptParts = [];
  detectedLanguages = [];
  languageLabel.textContent = "Language: auto-detect";
  renderTranscript();
  showFeedback("Transcript cleared.");
});

saveButton.addEventListener("click", async () => {
  const content = transcriptParts.join(" ").trim();
  if (!content) return;
  const title = `Transcription ${new Date().toLocaleString()}`;
  saveButton.disabled = true;
  try {
    const response = await fetch("/api/transcriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        content,
        language: [...new Set(detectedLanguages)].join(", ") || "auto",
      }),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || "Could not save transcription");
    showFeedback("Transcription saved successfully.");
    await loadHistory();
  } catch (error) {
    showFeedback(error.message, true);
    saveButton.disabled = false;
  }
});

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[char],
  );
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

async function loadHistory() {
  try {
    const response = await fetch("/api/transcriptions");
    const records = await response.json();
    const query = document.getElementById("searchInput").value.toLowerCase();
    const filtered = records.filter((row) =>
      (row.title + " " + row.content).toLowerCase().includes(query),
    );
    if (!filtered.length) {
      historyList.innerHTML =
        '<div class="empty-state">No saved transcriptions found.</div>';
      return;
    }
    historyList.innerHTML = filtered
      .map(
        (row) => `
      <article class="history-item">
        <div class="history-symbol">▤</div>
        <div class="history-info">
          <strong>${escapeHtml(row.title)}</strong>
          <p>${escapeHtml(row.content)}</p>
        </div>
        <span class="history-date">${escapeHtml(formatDate(row.created_at))}</span>
        <div class="item-actions">
          <button class="text-action" data-action="edit" data-id="${row.id}">Edit</button>
          <button class="text-action" data-action="delete" data-id="${row.id}">Delete</button>
        </div>
      </article>`,
      )
      .join("");
  } catch (error) {
    historyList.innerHTML =
      '<div class="empty-state">Could not load history. Check the server.</div>';
  }
}

historyList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === "delete") {
    if (!confirm("Delete this transcription permanently?")) return;
    const response = await fetch(`/api/transcriptions/${id}`, {
      method: "DELETE",
    });
    if (response.ok) loadHistory();
    else alert("Could not delete this transcription.");
  } else {
    const response = await fetch("/api/transcriptions");
    const records = await response.json();
    const record = records.find((item) => String(item.id) === String(id));
    if (!record) return;
    activeEditId = id;
    document.getElementById("editTitle").value = record.title;
    document.getElementById("editContent").value = record.content;
    document.getElementById("editFeedback").textContent = "";
    document.getElementById("editModal").classList.remove("hidden");
  }
});

async function closeEditModal() {
  document.getElementById("editModal").classList.add("hidden");
  activeEditId = null;
}
document.getElementById("closeModal").addEventListener("click", closeEditModal);
document.getElementById("cancelEdit").addEventListener("click", closeEditModal);

document.getElementById("updateButton").addEventListener("click", async () => {
  if (!activeEditId) return;
  const title = document.getElementById("editTitle").value.trim();
  const content = document.getElementById("editContent").value.trim();
  const response = await fetch(`/api/transcriptions/${activeEditId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, content }),
  });
  const data = await response.json();
  if (!response.ok) {
    document.getElementById("editFeedback").textContent =
      data.error || "Update failed.";
    return;
  }
  await closeEditModal();
  await loadHistory();
});

document.getElementById("searchInput").addEventListener("input", loadHistory);
document.getElementById("refreshButton").addEventListener("click", loadHistory);
loadHistory();
