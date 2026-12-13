
const gate = document.querySelector("#ageGate");
const ageCheck = document.querySelector("#ageCheck");
const enterBtn = document.querySelector("#enterBtn");
const app = document.querySelector(".app");

const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");
const messages = document.querySelector("#messages");
const sendBtn = document.querySelector("#sendBtn");

let history = [];
let sending = false;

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

function updateSendButton() {
  // Tombol tetap bisa ditekan; validasi pesan kosong dilakukan di fungsi send().
  sendBtn.disabled = sending;
}

async function send(text) {
  const message = String(text || "").trim();
  if (!message || sending) return;

  sending = true;
  updateSendButton();

  let waiting = null;
  try {
    history.push({ role: "user", content: message });
    bubble("user", message);

    input.value = "";
    input.style.height = "auto";
    updateSendButton();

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
    updateSendButton();
    input.focus();
    messages.scrollTop = messages.scrollHeight;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  send(input.value);
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
  updateSendButton();
});

updateSendButton();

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
