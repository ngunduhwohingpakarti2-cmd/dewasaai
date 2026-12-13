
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

// Tampilan awal
if (sessionStorage.getItem("dewasaai-adult") === "yes") {
  gate.style.display = "none";
}

// Tombol persetujuan usia
ageCheck.addEventListener("change", () => {
  enterBtn.disabled = !ageCheck.checked;
});

// Tombol masuk
enterBtn.addEventListener("click", () => {
  if (!ageCheck.checked) return;

  sessionStorage.setItem("dewasaai-adult", "yes");

  gate.style.display = "none";
  app.style.display = "flex";
});

// Membuat pesan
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

// Memeriksa koneksi AI
async function refreshStatus() {
  const status = document.querySelector("#status");
  const side = document.querySelector("#sideStatus");

  try {
    const response = await fetch("/api/status");
    const data = await response.json();

    status.textContent = data.configured
      ? "AI terhubung"
      : "AI belum diatur";

    side.textContent = data.configured
      ? `Model aktif: ${data.model}`
      : "Menunggu konfigurasi mesin AI";

  } catch (error) {
    status.textContent = "Server tidak terhubung";
    side.textContent = "Server tidak terhubung";
  }
}

// Status tombol Kirim
function updateSendButton() {
  sendBtn.disabled = !input.value.trim() || sending;
}

// Mengirim pesan ke AI
async function send(text) {
  const message = text.trim();
  if (!message || sending) return;

  sending = true;
  updateSendButton();

  history.push({
    role: "user",
    content: message
  });

  bubble("user", message);

  input.value = "";
  input.style.height = "auto";

  const waiting = bubble(
    "assistant",
    "Sedang terhubung ke AI…"
  );

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: history
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Terjadi kesalahan.");
    }

    waiting.textContent = data.reply;

    history.push({
      role: "assistant",
      content: data.reply
    });

  } catch (error) {
    waiting.textContent =
      "Belum dapat menjawab: " + error.message;

  } finally {
    sending = false;
    updateSendButton();
    input.focus();
    messages.scrollTop = messages.scrollHeight;
  }
}

// Form percakapan
form.addEventListener("submit", (event) => {
  event.preventDefault();
  send(input.value);
});

// Ukuran kotak pesan dan status tombol
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height =
    Math.min(input.scrollHeight, 180) + "px";
  updateSendButton();
});

// Pastikan tombol sesuai dengan isi kotak saat halaman dibuka
updateSendButton();

// Tombol saran percakapan
document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    send(button.dataset.prompt);
  });
});

// Percakapan baru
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

// Service worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .catch(() => {});
  });
}

refreshStatus();
