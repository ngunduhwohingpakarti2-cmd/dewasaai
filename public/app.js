const gate = document.querySelector("#ageGate");
const ageCheck = document.querySelector("#ageCheck");
const enterBtn = document.querySelector("#enterBtn");
const app = document.querySelector(".app");

const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");
const messages = document.querySelector("#messages");
const sendBtn = document.querySelector("#sendBtn");
const imageBtn = document.querySelector("#imageBtn");
const editBtn = document.querySelector("#editBtn");

const IMAGE_API = "https://dewasaai-image.ngunduhwohingpakarti2.workers.dev";

let history = [];
let sending = false;
let generatingImage = false;
let lastImageBase64 = null;
let lastImageMimeType = "image/jpeg";

if (sessionStorage.getItem("dewasaai-adult") === "yes") {
  gate.style.display = "none";
}

ageCheck.addEventListener("change", () => {
  enterBtn.disabled = !ageCheck.checked;
});

enterBtn.addEventListener("click", () => {
  if (!ageCheck.checked) return;
  sessionStorage.setItem("dewasaai-adult", "yes");
  gate.style.display = "none";
  app.style.display = "flex";
});

function bubble(role, text) {
  const welcome = messages.querySelector(".welcome");
  if (welcome) welcome.remove();

  const wrap = document.createElement("div");
  wrap.className = `bubble ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "K" : "D";

  const content = document.createElement("div");
  content.className = "content";
  content.textContent = text;

  wrap.append(avatar, content);
  messages.append(wrap);
  messages.scrollTop = messages.scrollHeight;
  return content;
}

async function refreshStatus() {
  const status = document.querySelector("#status");
  const side = document.querySelector("#sideStatus");
  try {
    const response = await fetch("/api/status");
    const data = await response.json();
    status.textContent = data.configured ? "AI terhubung" : "AI belum diatur";
    side.textContent = data.configured
      ? `Model aktif: ${data.model}`
      : "Menunggu konfigurasi mesin AI";
  } catch {
    status.textContent = "Server tidak terhubung";
    side.textContent = "Server tidak terhubung";
  }
}

function updateButtons() {
  sendBtn.disabled = sending;
  imageBtn.disabled = generatingImage;
  editBtn.disabled = generatingImage || !lastImageBase64;
}

async function send(text) {
  const message = String(text || "").trim();
  if (!message || sending) return;

  sending = true;
  updateButtons();

  let waiting = null;
  try {
    history.push({ role: "user", content: message });
    bubble("user", message);

    input.value = "";
    input.style.height = "auto";
    waiting = bubble("assistant", "Sedang menghubungi AI…");

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
      signal: AbortSignal.timeout(50000)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Server merespons dengan kode ${response.status}.`);
    }
    if (!data.reply) throw new Error("AI belum mengirim jawaban.");

    waiting.textContent = data.reply;
    history.push({ role: "assistant", content: data.reply });

  } catch (error) {
    const message = error.name === "TimeoutError" || error.name === "AbortError"
      ? "Permintaan terlalu lama. Coba kirim lagi."
      : "Gagal mengirim: " + (error.message || "Periksa koneksi internet.");
    if (waiting) waiting.textContent = message;
    else bubble("assistant", message);

  } finally {
    sending = false;
    updateButtons();
    input.focus();
    messages.scrollTop = messages.scrollHeight;
  }
}

async function blobToReference(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 480 / bitmap.width, 480 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/jpeg", 0.88);
  return { base64: data.split(",")[1], mimeType: "image/jpeg" };
}

async function runImageAction(mode) {
  const prompt = String(input.value || "").trim();
  if (!prompt || generatingImage) {
    if (!prompt) bubble("assistant", "Tulis deskripsi gambar atau perubahan yang diinginkan.");
    return;
  }
  if (mode === "edit" && !lastImageBase64) {
    bubble("assistant", "Buat gambar terlebih dahulu sebelum mengeditnya.");
    return;
  }

  generatingImage = true;
  updateButtons();
  input.value = "";
  input.style.height = "auto";
  bubble("user", (mode === "edit" ? "Edit foto terakhir: " : "Buat potret: ") + prompt);
  const resultBox = bubble("assistant", mode === "edit" ? "Sedang mengedit foto sebelumnya…" : "Sedang membuat potret…");

  try {
    const payload = { prompt: mode === "edit" ? `Use reference image 0 as the source image. Edit the existing image according to this instruction: ${prompt}. Preserve the same person identity, recognizable face, hairstyle, clothing, background, lighting, and camera framing unless the requested change requires otherwise. IMPORTANT: if the request asks to change the pose or body position, change that pose as requested; do not keep the original pose. Keep all body parts anatomically natural and proportional. Make only the requested changes and avoid unrelated scene changes.` : prompt, mode, aspectRatio: "portrait" };
    if (mode === "edit") {
      payload.imageBase64 = lastImageBase64;
      payload.imageMimeType = lastImageMimeType;
    }
    const response = await fetch(IMAGE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(240000)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Worker merespons kode ${response.status}.`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error("Worker tidak mengirimkan gambar.");
    const ref = await blobToReference(blob);
    lastImageBase64 = ref.base64;
    lastImageMimeType = ref.mimeType;

    resultBox.textContent = "";
    const img = document.createElement("img");
    img.src = URL.createObjectURL(blob);
    img.alt = "Gambar hasil DewasaAI";
    img.loading = "lazy";
    img.style.display = "block";
    img.style.width = "100%";
    img.style.maxWidth = "640px";
    img.style.height = "auto";
    img.style.borderRadius = "12px";
    resultBox.append(img);
  } catch (error) {
    resultBox.textContent = (mode === "edit" ? "Gagal mengedit foto: " : "Gagal membuat gambar: ") + (error.message || "Periksa Worker Cloudflare.");
  } finally {
    generatingImage = false;
    updateButtons();
    messages.scrollTop = messages.scrollHeight;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  send(input.value);
});

imageBtn.addEventListener("click", () => runImageAction("generate"));
editBtn.addEventListener("click", () => runImageAction("edit"));

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
});

updateButtons();

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => send(button.dataset.prompt));
});

document.querySelector("#newChat").addEventListener("click", () => {
  history = [];
  lastImageBase64 = null;
  updateButtons();
  messages.innerHTML = `
    <div class="welcome">
      <div class="welcome-icon">✦</div>
      <h1>Ada yang ingin kamu bahas?</h1>
      <p>Mulai percakapan baru dengan DewasaAI.</p>
    </div>
  `;
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

refreshStatus();
