const gate = document.querySelector("#ageGate");
const ageCheck = document.querySelector("#ageCheck");
const enterBtn = document.querySelector("#enterBtn");
const app = document.querySelector(".app");

const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");
const messages = document.querySelector("#messages");
const sendBtn = document.querySelector("#sendBtn");
const imageBtn = document.querySelector("#imageBtn");

const IMAGE_API = "https://dewasaai-image.ngunduhwohingpakarti2.workers.dev";

let history = [];
let sending = false;
let generatingImage = false;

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

async function generateImage(text) {
  const prompt = String(text || "").trim();
  if (!prompt || generatingImage) {
    if (!prompt) bubble("assistant", "Tulis deskripsi gambar terlebih dahulu.");
    return;
  }

  generatingImage = true;
  updateButtons();
  input.value = "";
  input.style.height = "auto";
  bubble("user", "Buat gambar: " + prompt);
  const resultBox = bubble("assistant", "Sedang membuat gambar. Mohon tunggu…");

  try {
    resultBox.textContent = "Sedang memahami perintah dan konteks percakapan…";

    const promptResponse = await fetch("/api/image-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, messages: history.slice(-8) }),
      signal: AbortSignal.timeout(35000)
    });
    const promptData = await promptResponse.json().catch(() => ({}));
    if (!promptResponse.ok || !promptData.prompt) {
      throw new Error(promptData.error || "Gagal memahami perintah gambar.");
    }

    resultBox.textContent = "Deskripsi siap. Sedang membuat gambar…";
    const response = await fetch(IMAGE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: promptData.prompt }),
      signal: AbortSignal.timeout(240000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Worker merespons kode ${response.status}.`);
    if (!data.image) throw new Error("Worker tidak mengirimkan gambar.");

    resultBox.textContent = "";
    const img = document.createElement("img");
    img.src = data.image;
    img.alt = "Gambar hasil generasi DewasaAI";
    img.loading = "lazy";
    img.style.display = "block";
    img.style.width = "100%";
    img.style.maxWidth = "640px";
    img.style.height = "auto";
    img.style.borderRadius = "12px";
    resultBox.append(img);
  } catch (error) {
    resultBox.textContent = "Gagal membuat gambar: " + (error.message || "Periksa Worker Cloudflare.");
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

imageBtn.addEventListener("click", () => generateImage(input.value));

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
