const gate = document.querySelector("#ageGate");
const ageCheck = document.querySelector("#ageCheck");
const enterBtn = document.querySelector("#enterBtn");
const app = document.querySelector(".app");

const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");

// Expose the send handler immediately; later startup code may fail independently.
const messages = document.querySelector("#messages");
const sendBtn = document.querySelector("#sendBtn");
const imageBtn = document.querySelector("#imageBtn");
const imageProviderSelect = document.querySelector("#imageProvider");
const eroqImageBtn = document.querySelector("#eroqImageBtn");
const editBtn = document.querySelector("#editBtn");
const quickEditBtn = document.querySelector("#quickEditBtn");
const poseBtn = document.querySelector("#poseBtn");
const outfitBtn = document.querySelector("#outfitBtn");
const chatPhotoBtn = document.querySelector("#chatPhotoBtn");
const chatPhotoFile = document.querySelector("#chatPhotoFile");
const chatPhotoStatus = document.querySelector("#chatPhotoStatus");
const chatPhotoPreview = document.querySelector("#chatPhotoPreview");
const chatVoiceBtn = document.querySelector("#chatVoiceBtn");
const chatVoiceStatus = document.querySelector("#chatVoiceStatus");
const characterFile = document.querySelector("#characterFile");
const characterName = document.querySelector("#characterName");
const saveCharacterBtn = document.querySelector("#saveCharacterBtn");
const useCharacter = document.querySelector("#useCharacter");
const characterStatus = document.querySelector("#characterStatus");
const characterPreview = document.querySelector("#characterPreview");
const connectPuterBtn = document.querySelector("#connectPuter");
const puterStatus = document.querySelector("#puterStatus");
let puterSignedIn = false;

const IMAGE_API = "https://dewasaai-image.ngunduhwohingpakarti2.workers.dev";

let history = [];
let sending = false;
let generatingImage = false;
let lastImageBase64 = null;
let attachedChatPhoto = null;
let lastImageMimeType = "image/jpeg";
let pendingCharacter = null;
let savedCharacter = null;

let chatRecognition = null;
let chatRecognitionActive = false;
if (chatVoiceBtn) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    chatVoiceBtn.disabled = true;
    chatVoiceStatus.textContent = "Dikte suara tidak didukung browser ini. Gunakan Chrome terbaru atau ketik pesan.";
    chatVoiceBtn.title = "Browser tidak mendukung Web Speech API.";
  } else {
    chatRecognition = new SpeechRecognition();
    chatRecognition.lang = "id-ID";
    chatRecognition.continuous = true;
    chatRecognition.interimResults = true;
    let finalTranscript = "";
    let baseText = "";
    chatRecognition.onstart = () => {
      chatRecognitionActive = true;
      chatVoiceBtn.textContent = "■ Hentikan Dikte";
      chatVoiceBtn.setAttribute("aria-pressed", "true");
      chatVoiceStatus.textContent = "Mendengarkan… Tekan Hentikan Dikte setelah selesai berbicara.";
    };
    chatRecognition.onresult = event => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finalTranscript += text + " ";
        else interim += text;
      }
      const combined = (baseText ? baseText + " " : "") + finalTranscript + interim;
      if (combined.trim()) {
        input.value = combined;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    chatRecognition.onerror = event => {
      chatVoiceStatus.textContent = event.error === "not-allowed"
        ? "Izin mikrofon ditolak. Izinkan akses mikrofon pada browser."
        : event.error === "no-speech" ? "Suara belum terdeteksi. Coba bicara lebih dekat ke mikrofon."
        : "Dikte suara bermasalah (" + event.error + "). Anda tetap bisa mengetik pesan.";
    };
    chatRecognition.onend = () => {
      chatRecognitionActive = false;
      chatVoiceBtn.textContent = "🎙️ Mulai Dikte Suara";
      chatVoiceBtn.setAttribute("aria-pressed", "false");
      if (!chatVoiceStatus.textContent.startsWith("Izin mikrofon") && !chatVoiceStatus.textContent.startsWith("Dikte suara bermasalah")) {
        chatVoiceStatus.textContent = input.value.trim() ? "Hasil dikte masuk ke kolom pesan. Periksa/edit lalu tekan Kirim." : "Dikte selesai. Belum ada teks yang dikenali.";
      }
    };
    chatVoiceBtn.addEventListener("click", () => {
      if (chatRecognitionActive) {
        chatRecognition.stop();
        return;
      }
      finalTranscript = "";
      baseText = input.value.trim();
      try {
        chatRecognition.start();
      } catch (error) {
        chatVoiceStatus.textContent = "Tidak dapat memulai dikte: " + (error.message || "coba lagi.");
      }
    });
  }
}

const CHARACTER_DB_NAME = "dewasaai-local-data";
const CHARACTER_STORE_NAME = "characters";
function openCharacterDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB tidak tersedia."));
    const request = indexedDB.open(CHARACTER_DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(CHARACTER_STORE_NAME)) request.result.createObjectStore(CHARACTER_STORE_NAME);
      if (!request.result.objectStoreNames.contains("chat")) request.result.createObjectStore("chat");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Gagal membuka penyimpanan lokal."));
  });
}
async function saveCharacterRecord(record) {
  const db = await openCharacterDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readwrite");
      tx.objectStore(CHARACTER_STORE_NAME).put(record, "primary");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan foto karakter."));
      tx.onabort = () => reject(tx.error || new Error("Penyimpanan foto dibatalkan."));
    });
  } finally { db.close(); }
  try { localStorage.setItem("dewasaai-character", JSON.stringify(record)); } catch {}
}
async function readCharacterRecord() {
  const db = await openCharacterDb();
  try {
    const stored = await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readonly");
      const request = tx.objectStore(CHARACTER_STORE_NAME).get("primary");
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Gagal membaca foto karakter."));
    });
    if (stored?.base64) return stored;
  } finally { db.close(); }
  try {
    const legacy = JSON.parse(localStorage.getItem("dewasaai-character") || "null");
    if (legacy && typeof legacy.base64 === "string" && legacy.base64) {
      await saveCharacterRecord(legacy);
      return legacy;
    }
  } catch {}
  return null;
}
async function saveLatestImageRecord(record) {
  const db = await openCharacterDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readwrite");
      tx.objectStore(CHARACTER_STORE_NAME).put(record, "latest-result");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan hasil gambar."));
      tx.onabort = () => reject(tx.error || new Error("Penyimpanan hasil gambar dibatalkan."));
    });
  } finally { db.close(); }
}
async function deleteLatestImageRecord() {
  const db = await openCharacterDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readwrite");
      tx.objectStore(CHARACTER_STORE_NAME).delete("latest-result");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menghapus hasil gambar."));
      tx.onabort = () => reject(tx.error || new Error("Penghapusan hasil gambar dibatalkan."));
    });
  } finally { db.close(); }
}
async function readLatestImageRecord() {
  const db = await openCharacterDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readonly");
      const request = tx.objectStore(CHARACTER_STORE_NAME).get("latest-result");
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Gagal membaca hasil gambar."));
    });
  } finally { db.close(); }
}
async function saveChatHistory() {
  try {
    const db = await openCharacterDb();
    try {
      const snapshot = history.slice(-30);
      await new Promise((resolve, reject) => {
        const tx = db.transaction("chat", "readwrite");
        tx.objectStore("chat").put(snapshot, "primary");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan riwayat chat."));
        tx.onabort = () => reject(tx.error || new Error("Penyimpanan riwayat dibatalkan."));
      });
    } finally { db.close(); }
    return true;
  } catch (error) {
    console.warn("Riwayat chat belum dapat disimpan di perangkat.", error);
    return false;
  }
}
async function readChatHistory() {
  const db = await openCharacterDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("chat", "readonly");
      const request = tx.objectStore("chat").get("primary");
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error || new Error("Gagal membaca riwayat chat."));
    });
  } finally { db.close(); }
}

async function clearSavedChatHistory() {
  const db = await openCharacterDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("chat", "readwrite");
      tx.objectStore("chat").delete("primary");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menghapus pesan tersimpan."));
      tx.onabort = () => reject(tx.error || new Error("Penghapusan pesan dibatalkan."));
    });
  } finally { db.close(); }
}
async function deleteCharacterRecord() {
  const db = await openCharacterDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CHARACTER_STORE_NAME, "readwrite");
      tx.objectStore(CHARACTER_STORE_NAME).delete("primary");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menghapus foto karakter."));
    });
  } finally { db.close(); }
  try { localStorage.removeItem("dewasaai-character"); } catch {}
}

function renderCharacter() {
  const character = pendingCharacter || savedCharacter;
  characterStatus.textContent = pendingCharacter
    ? "Foto baru siap disimpan."
    : savedCharacter ? "Tersimpan: " + (savedCharacter.name || "Karakter Saya") : "Belum ada karakter tersimpan.";
  characterPreview.replaceChildren();
  if (character?.base64) {
    const img = document.createElement("img");
    img.src = "data:" + (character.mimeType || "image/jpeg") + ";base64," + character.base64;
    img.alt = "Referensi karakter";
    characterPreview.append(img);
  }
  useCharacter.disabled = !savedCharacter;
  if (!savedCharacter) useCharacter.checked = false;
  saveCharacterBtn.disabled = !pendingCharacter && !lastImageBase64;
}

renderCharacter();

(async () => {
  try {
    savedCharacter = await readCharacterRecord();
    if (savedCharacter?.base64) {
      lastImageBase64 = savedCharacter.base64;
      lastImageMimeType = savedCharacter.mimeType || "image/jpeg";
      const restoredImage = document.createElement("img");
      restoredImage.src = "data:" + lastImageMimeType + ";base64," + lastImageBase64;
      restoredImage.alt = "Foto karakter tersimpan";
      chatPhotoPreview.replaceChildren(restoredImage);
      chatPhotoPreview.hidden = false;
      chatPhotoStatus.textContent = "Foto karakter dipulihkan dari penyimpanan perangkat.";
    }
  } catch {
    chatPhotoStatus.textContent = "Penyimpanan foto tidak dapat dibuka. Foto yang sudah tersimpan tidak dihapus.";
  }
  try {
    history = await readChatHistory();
    if (history.length) {
      messages.replaceChildren();
      for (let index = 0; index < history.length; index++) {
        const item = history[index];
        const content = Array.isArray(item.content)
          ? (item.content.find(part => part?.type === "text")?.text || "Foto terlampir pada pesan sebelumnya.")
          : String(item.content || "");
        bubble(item.role === "assistant" ? "assistant" : "user", content, index);
      }
    }
  } catch (error) {
    console.warn("Riwayat chat tidak dapat dipulihkan.", error);
  }
  try {
    const latestImage = await readLatestImageRecord();
    if (latestImage?.base64) {
      lastImageBase64 = latestImage.base64;
      lastImageMimeType = latestImage.mimeType || "image/jpeg";
      const restoredBox = bubble("assistant", "Hasil gambar terakhir dipulihkan dari penyimpanan perangkat.");
      restoredBox.closest(".bubble").dataset.restoredLatestImage = "true";
      addRestoredImageSelection(restoredBox.closest(".bubble"));
      const restoredResult = document.createElement("img");
      restoredResult.src = "data:" + lastImageMimeType + ";base64," + lastImageBase64;
      restoredResult.alt = "Hasil gambar terakhir yang dipulihkan";
      restoredResult.loading = "lazy";
      restoredResult.style.display = "block";
      restoredResult.style.width = "100%";
      restoredResult.style.maxWidth = "640px";
      restoredResult.style.height = "auto";
      restoredResult.style.borderRadius = "12px";
      restoredBox.append(restoredResult);
    }
  } catch (error) {
    console.warn("Hasil gambar terakhir tidak dapat dipulihkan.", error);
  }
  renderCharacter();
  updateButtons();
})();

function refreshPuterStatus() {
  puterSignedIn = Boolean(window.puter?.auth?.isSignedIn?.());
  puterStatus.textContent = puterSignedIn ? "Puter terhubung — cadangan siap" : "Puter belum dihubungkan";
  connectPuterBtn.textContent = puterSignedIn ? "Akun Puter terhubung" : "Hubungkan Puter";
}

connectPuterBtn.addEventListener("click", async () => {
  if (!window.puter?.auth) {
    puterStatus.textContent = "Puter.js belum termuat. Muat ulang halaman.";
    return;
  }
  connectPuterBtn.disabled = true;
  puterStatus.textContent = "Membuka login Puter…";
  try {
    await puter.auth.signIn();
    refreshPuterStatus();
  } catch (error) {
    puterStatus.textContent = error?.msg || error?.message || "Login Puter dibatalkan atau gagal.";
  } finally {
    connectPuterBtn.disabled = false;
  }
});

if (window.puter?.auth?.isSignedIn?.()) refreshPuterStatus();
if (imageProviderSelect) imageProviderSelect.addEventListener("change", () => { imageBtn.textContent = imageProviderSelect.value === "openai" ? "✦ Buat Gambar via OpenAI" : "✦ Buat Gambar via Agnes"; });

function hasAgeConfirmation() {
  try {
    if (localStorage.getItem("dewasaai-adult") === "yes") return true;
  } catch {}
  try { return document.cookie.split(";").some(item => item.trim() === "dewasaai-adult=yes"); }
  catch { return false; }
}

function showMainApp() {
  gate.style.display = "none";
  app.style.display = "flex";
}

if (hasAgeConfirmation()) showMainApp();

ageCheck.addEventListener("change", () => {
  enterBtn.disabled = !ageCheck.checked;
});

enterBtn.addEventListener("click", () => {
  if (!ageCheck.checked) {
    alert("Centang konfirmasi usia 18+ terlebih dahulu.");
    return;
  }
  try { localStorage.setItem("dewasaai-adult", "yes"); } catch {}
  try { document.cookie = "dewasaai-adult=yes; Max-Age=31536000; Path=/; SameSite=Lax"; } catch {}
  showMainApp();
});

function addMessageSelection(wrap, historyIndex) {
  if (!Number.isInteger(historyIndex) || historyIndex < 0) return;
  wrap.dataset.historyIndex = String(historyIndex);
  const label = document.createElement("label");
  label.className = "message-select";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "message-select-checkbox";
  checkbox.setAttribute("aria-label", "Pilih pesan ini untuk dihapus");
  label.append(checkbox, document.createTextNode("Pilih"));
  wrap.append(label);
}

function addRestoredImageSelection(wrap) {
  const label = document.createElement("label");
  label.className = "message-select";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "message-select-checkbox";
  checkbox.dataset.latestImage = "true";
  checkbox.setAttribute("aria-label", "Pilih hasil gambar pulihan untuk dihapus");
  label.append(checkbox, document.createTextNode("Pilih"));
  wrap.append(label);
}
function updateSelectedDeleteButton() {
  const button = document.querySelector("#deleteSelectedMessages");
  if (!button) return;
  const count = messages.querySelectorAll(".message-select-checkbox:checked").length;
  button.disabled = count === 0;
  button.textContent = count ? `Hapus yang dipilih (${count})` : "Hapus yang dipilih";
}

messages.addEventListener("change", (event) => {
  if (event.target?.classList?.contains("message-select-checkbox")) updateSelectedDeleteButton();
});

document.querySelector("#deleteSelectedMessages")?.addEventListener("click", async () => {
  const checkedBoxes = [...messages.querySelectorAll(".message-select-checkbox:checked")];
  const selected = new Set(
    checkedBoxes.filter(box => !box.dataset.latestImage)
      .map(box => Number(box.closest(".bubble")?.dataset.historyIndex))
      .filter(index => Number.isInteger(index) && index >= 0)
  );
  const deleteLatestImage = checkedBoxes.some(box => box.dataset.latestImage === "true");
  if (!selected.size && !deleteLatestImage) return;
  const button = document.querySelector("#deleteSelectedMessages");
  button.disabled = true;
  const previousHistory = history;
  try {
    history = history.filter((_, index) => !selected.has(index));
    const saved = await saveChatHistory();
    if (!saved) {
      history = previousHistory;
      throw new Error("Riwayat tidak berhasil disimpan ke perangkat.");
    }
    if (deleteLatestImage) {
      await deleteLatestImageRecord();
      lastImageBase64 = null;
      const restoredBubble = messages.querySelector('.bubble[data-restored-latest-image="true"]');
      restoredBubble?.remove();
    }
    messages.replaceChildren();
    if (history.length) {
      history.forEach((item, index) => {
        const content = Array.isArray(item.content)
          ? (item.content.find(part => part?.type === "text")?.text || "Foto terlampir pada pesan sebelumnya.")
          : String(item.content || "");
        bubble(item.role === "assistant" ? "assistant" : "user", content, index);
      });
    } else {
      messages.innerHTML = '<div class="welcome"><div class="welcome-icon">✦</div><h1>Ada yang ingin kamu bahas?</h1><p>Mulai percakapan dengan DewasaAI.</p></div>';
    }
    updateSelectedDeleteButton();
    const hint = document.querySelector("#deleteSelectedHint");
    if (hint) hint.textContent = selected.size + " pesan berhasil dihapus.";
  } catch (error) {
    updateSelectedDeleteButton();
    const hint = document.querySelector("#deleteSelectedHint");
    if (hint) hint.textContent = "Gagal menyimpan penghapusan. Pesan dipulihkan; coba lagi.";
    console.error("Penghapusan pesan gagal.", error);
  }
});

function bubble(role, text, historyIndex = null) {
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
  addMessageSelection(wrap, historyIndex);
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
    side.textContent = (data.configured ? `Teks: ${data.model}` : "Teks AI belum diatur") + " · " + (data.openaiImageConfigured ? "OpenAI gambar siap" : data.imageConfigured ? "Agnes gambar siap" : "Mesin gambar belum diatur");
    if (imageProviderSelect) { const option = imageProviderSelect.querySelector('option[value="openai"]'); if (option) option.disabled = !data.openaiImageConfigured; if (imageProviderSelect.value === "openai" && !data.openaiImageConfigured) imageProviderSelect.value = "agnes"; }
    if (imageBtn) imageBtn.textContent = imageProviderSelect?.value === "openai" ? "✦ Buat Gambar via OpenAI" : "✦ Buat Gambar via Agnes";
  } catch {
    status.textContent = "Server tidak terhubung";
    side.textContent = "Server tidak terhubung";
  }
}

function updateButtons() {
  sendBtn.disabled = sending;
  imageBtn.disabled = generatingImage;
  if (eroqImageBtn) eroqImageBtn.disabled = generatingImage;
  editBtn.disabled = generatingImage || !lastImageBase64;
  if (quickEditBtn) quickEditBtn.disabled = generatingImage || !lastImageBase64;
  poseBtn.disabled = generatingImage || (!lastImageBase64 && !savedCharacter?.base64);
  if (outfitBtn) outfitBtn.disabled = generatingImage || (!lastImageBase64 && !savedCharacter?.base64);
}

async function send(text, retryExisting = false) {
  const message = String(text || "").trim();
  if ((!message && !attachedChatPhoto) || sending) return;

  sending = true;
  updateButtons();

  let waiting = null;
  const visibleMessage = message || "Tolong lihat dan jelaskan foto ini.";
  try {
    const photoToSend = attachedChatPhoto;
    const userContent = photoToSend ? [
      { type: "text", text: visibleMessage },
      { type: "image_url", image_url: { url: "data:" + photoToSend.mimeType + ";base64," + photoToSend.base64 } }
    ] : visibleMessage;
    if (!retryExisting) {
      history.push({ role: "user", content: userContent });
      void saveChatHistory();
      bubble("user", visibleMessage + (photoToSend ? "  📷 Foto terlampir" : ""), history.length - 1);
    }

    input.value = "";
    input.style.height = "auto";
    waiting = bubble("assistant", "Menghubungkan ke AI…");

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
      signal: AbortSignal.timeout(60000)
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Server merespons dengan kode ${response.status}.`);
    }
    if (!response.body) throw new Error("Browser tidak mendukung aliran jawaban.");

    waiting.textContent = "";
    let accumulated = "";
    let buffer = "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const packet = JSON.parse(payload);
          const piece = packet.choices?.[0]?.delta?.content;
          if (typeof piece === "string" && piece) {
            accumulated += piece;
            waiting.textContent = accumulated;
            messages.scrollTop = messages.scrollHeight;
          } else if (Array.isArray(piece)) {
            const textPiece = piece.map(part => part?.text || "").join("");
            if (textPiece) {
              accumulated += textPiece;
              waiting.textContent = accumulated;
              messages.scrollTop = messages.scrollHeight;
            }
          }
        } catch {}
      }
    }
    buffer += decoder.decode();
    if (buffer.startsWith("data:")) {
      const payload = buffer.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          const packet = JSON.parse(payload);
          const piece = packet.choices?.[0]?.delta?.content;
          if (typeof piece === "string") accumulated += piece;
        } catch {}
      }
    }
    if (!accumulated.trim()) throw new Error("AI belum mengirim jawaban.");

    waiting.textContent = accumulated;
    history.push({ role: "assistant", content: accumulated });
    const replyBubble = waiting?.closest(".bubble");
    if (replyBubble) addMessageSelection(replyBubble, history.length - 1);
    void saveChatHistory();
    if (photoToSend) {
      attachedChatPhoto = null;
      chatPhotoStatus.textContent = "Foto berhasil dikirim. Referensi karakter tetap tersimpan di perangkat.";
    }

  } catch (error) {
    const message = error.name === "TimeoutError" || error.name === "AbortError"
      ? "Permintaan terlalu lama. Coba kirim lagi."
      : "Gagal mengirim: " + (error.message || "Periksa koneksi internet.");
    if (waiting) {
      if (!waiting.textContent.trim()) waiting.textContent = message;
      else waiting.textContent += "\n\n" + message;
      if (message.startsWith("Gagal mengirim:") || message.includes("Permintaan terlalu lama")) {
        const retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.className = "secondary";
        retryButton.textContent = "↻ Coba kirim lagi";
        retryButton.addEventListener("click", () => {
          retryButton.disabled = true;
          send(visibleMessage, true);
        }, { once: true });
        waiting.append(document.createElement("br"), retryButton);
      }
    } else bubble("assistant", message);

  } finally {
    sending = false;
    updateButtons();
    input.focus();
    messages.scrollTop = messages.scrollHeight;
  }
}

window.dewasaaiSendMessage = () => send(input.value);

async function blobToReference(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 511 / bitmap.width, 511 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/jpeg", 0.88);
  return { base64: data.split(",")[1], mimeType: "image/jpeg" };
}

async function generateWithPuter(prompt, reference) {
  if (!window.puter?.ai?.txt2img) throw new Error("Puter.js belum siap. Muat ulang halaman.");
  if (!puter.auth.isSignedIn()) {
    throw new Error("Kuota Cloudflare habis. Hubungkan akun Puter melalui tombol Hubungkan Puter, lalu coba lagi.");
  }
  const hasReference = Boolean(reference?.base64);
  const options = {
    // FLUX Schnell is text-to-image oriented. Use an image-editing model
    // whenever a character/reference image is supplied.
    model: hasReference ? "gemini-nano-banana-2.1" : "replicate:black-forest-labs/flux-schnell",
    provider: hasReference ? "gemini" : "replicate",
    aspect_ratio: "2:3",
    quality: hasReference ? "2K" : undefined
  };
  if (hasReference) {
    const referenceDataUri = "data:" + (reference.mimeType || "image/jpeg") + ";base64," + reference.base64;
    options.input_images = [referenceDataUri];
    options.input_image_mime_type = reference.mimeType || "image/jpeg";
  }
  let image;
  try {
    image = await puter.ai.txt2img(prompt, options);
  } catch (error) {
    const detail = error?.message || error?.msg || error?.code || "permintaan Puter gagal";
    throw new Error("Puter gagal saat membuat gambar: " + detail);
  }
  if (!image?.src) throw new Error("Puter tidak mengembalikan gambar.");

  // Puter returns an HTMLImageElement in browsers. Some hosted image URLs
  // do not allow fetch() because of CORS, so try a CORS-enabled image/canvas
  // conversion first and retain the display URL if conversion is blocked.
  try {
    const corsImage = new Image();
    corsImage.crossOrigin = "anonymous";
    corsImage.src = image.src;
    await new Promise((resolve, reject) => {
      corsImage.onload = resolve;
      corsImage.onerror = () => reject(new Error("Gambar Puter tidak dapat dimuat untuk disimpan."));
    });
    const canvas = document.createElement("canvas");
    canvas.width = corsImage.naturalWidth;
    canvas.height = corsImage.naturalHeight;
    canvas.getContext("2d").drawImage(corsImage, 0, 0);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error("Konversi gambar gagal.")), "image/jpeg", 0.92);
    });
    return { blob, imageUrl: null };
  } catch (conversionError) {
    // The image can still be shown even if its host blocks cross-origin export.
    return { blob: null, imageUrl: image.src };
  }
}


function runLocalCharacterPrompt() {
  const raw = String(input.value || "").trim();
  if (!raw) {
    bubble("assistant", "Tulis deskripsi karakter fiksi dewasa terlebih dahulu.");
    return;
  }
  const prompt = "Karakter sepenuhnya fiksi, orang dewasa berusia 25 tahun atau lebih, bukan tiruan orang nyata. " +
    "Proporsi tubuh manusia alami dan anatomi konsisten; jika seluruh tubuh terlihat, tepat dua kaki dan dua telapak kaki, " +
    "setiap kaki tersambung wajar ke panggul dan setiap telapak kaki ke pergelangan. Hindari anggota tubuh tambahan, " +
    "anggota tubuh bercabang, duplikasi, atau sendi yang terdistorsi. " + raw;
  input.value = prompt;
  input.focus();
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
  bubble("assistant", "Prompt karakter sudah disusun secara lokal. Tidak ada gambar yang dibuat, tidak ada API yang dipanggil, dan tidak ada kredit yang digunakan. Salin atau gunakan prompt ini pada generator gambar yang Anda pilih.");
}
if (eroqImageBtn) eroqImageBtn.addEventListener("click", runLocalCharacterPrompt);



async function runLocalQuickEdit() {
  if (!lastImageBase64 || generatingImage) {
    bubble("assistant", "Unggah foto atau buat gambar terlebih dahulu untuk memakai Edit Cepat di HP.");
    return;
  }
  const request = String(input.value || "").trim().toLowerCase();
  if (!request) {
    bubble("assistant", "Tulis penyesuaian sederhana, misalnya: cerahkan, lebih tajam, hangat, hitam putih, atau warna lebih hidup.");
    return;
  }
  generatingImage = true;
  updateButtons();
  input.value = "";
  input.style.height = "auto";
  bubble("user", "Edit Cepat di HP: " + request);
  const resultBox = bubble("assistant", "Mengedit langsung di perangkat… foto tidak dikirim ke server.");
  try {
    const source = await fetch("data:" + (lastImageMimeType || "image/jpeg") + ";base64," + lastImageBase64);
    const bitmap = await createImageBitmap(await source.blob());
    const maxSide = 1800;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) { bitmap.close(); throw new Error("Canvas tidak tersedia pada browser ini."); }

    let brightness = 1, contrast = 1, saturation = 1, sepia = 0, grayscale = 0;
    if (/cerah|terang|bright/.test(request)) brightness = 1.18;
    if (/gelap|redup/.test(request)) brightness = 0.82;
    if (/kontras|tajam|jelas/.test(request)) contrast = 1.22;
    if (/warna hidup|lebih hidup|saturasi|vivid/.test(request)) saturation = 1.3;
    if (/pudar|lembut|soft/.test(request)) { contrast = 0.92; saturation = 0.88; }
    if (/hangat|warm|keemasan/.test(request)) sepia = 0.18;
    if (/hitam putih|black.?white|monokrom/.test(request)) grayscale = 1;
    if (/sejuk|dingin|cool/.test(request)) { saturation = 1.08; brightness = 1.03; }

    ctx.filter = "brightness(" + brightness + ") contrast(" + contrast + ") saturate(" + saturation + ") sepia(" + sepia + ") grayscale(" + grayscale + ")";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve, reject) => canvas.toBlob(v => v ? resolve(v) : reject(new Error("Gagal menyimpan hasil edit.")), "image/jpeg", 0.9));
    const ref = await blobToReference(blob);
    lastImageBase64 = ref.base64;
    lastImageMimeType = ref.mimeType;
    renderCharacter();
    resultBox.textContent = "Selesai — edit dasar dilakukan langsung di HP. Foto tidak diunggah dan tidak memakai kredit AI. Edit ini mengatur warna/pencahayaan; perubahan objek, pakaian, wajah, atau latar memerlukan AI server.";
    const img = document.createElement("img");
    img.src = URL.createObjectURL(blob);
    img.alt = "Hasil edit cepat lokal";
    img.style.cssText = "display:block;width:100%;max-width:640px;height:auto;border-radius:12px;margin-top:8px";
    resultBox.append(img);
  } catch (error) {
    resultBox.textContent = "Edit lokal gagal: " + (error?.message || "Browser tidak dapat memproses foto.");
  } finally {
    generatingImage = false;
    updateButtons();
    messages.scrollTop = messages.scrollHeight;
  }
}


function runTargetedEdit(kind) {
  const confirmation = document.querySelector("#fictionalAdultConfirm");
  if (!confirmation?.checked) {
    bubble("assistant", "Centang konfirmasi bahwa gambar adalah karakter fiktif dewasa (18+) sebelum melanjutkan.");
    return;
  }
  const typedDetail = String(input.value || "").trim();
  const preset = kind === "outfit" ? String(document.querySelector("#outfitPreset")?.value || "") : "";
  const detail = [preset, typedDetail].filter(Boolean).join("; ");
  if (!detail) {
    bubble("assistant", kind === "outfit"
      ? "Pilih preset pakaian atau tulis pakaian yang diinginkan pada kolom deskripsi."
      : "Tulis pose yang diinginkan, misalnya: berdiri tegak, satu tangan melambai, tubuh terlihat penuh.");
    input.focus();
    return;
  }
  const safety = " The reference must depict a fictional adult character aged 18 or older. Do not transform a real person's photo. Keep the result non-explicit and fully covered; no nudity, transparent clothing, or exposed intimate parts.";
  const instruction = kind === "outfit"
    ? "IMAGE EDIT TASK: Change ONLY the clothing/outfit to match this request: " + detail + ". Preserve the same fictional adult character's recognizable face, identity, hair, skin tone, body proportions, and original camera framing. Keep anatomy natural. Do not change pose or background unless essential to fit the clothing." + safety
    : "IMAGE EDIT TASK: Change the fictional adult character's BODY POSE to match this request: " + detail + ". Preserve the same character's recognizable face, identity, hair, skin tone, clothing style, and scene. Reposition the body and limbs naturally; do not merely zoom, crop, rotate, or add camera effects. Keep realistic anatomy and exactly one coherent body." + safety;
  input.value = instruction;
  runImageAction("edit");
}

async function runImageAction(mode, retryReference = null) {
  const prompt = String(input.value || "").trim();
  const useSavedCharacter = mode === "generate" && useCharacter.checked && savedCharacter;
  const requestMode = (mode === "edit" || useSavedCharacter) ? "edit" : "generate";
  const reference = retryReference || (useSavedCharacter ? savedCharacter : { base64: lastImageBase64, mimeType: lastImageMimeType });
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
  const label = useSavedCharacter ? "Adegan Karakter Saya: " : mode === "edit" ? "Edit foto terakhir: " : "Buat potret: ";
  bubble("user", label + prompt);
  const resultBox = bubble("assistant", useSavedCharacter ? "Sedang membuat adegan dengan karakter tersimpan…" : mode === "edit" ? "Sedang mengedit foto sebelumnya…" : "Sedang membuat potret…");

  try {
    const payload = {
      prompt: useSavedCharacter
        ? `IMAGE-TO-IMAGE CHARACTER IDENTITY TASK. The attached reference photo is the required identity source, not merely inspiration. Generate the SAME clearly adult woman shown in that reference. Preserve her exact recognizable identity: facial structure, eyes, nose, lips, skin tone, hairstyle and distinctive features. Do not substitute a different person, do not invent a new face, and do not omit the referenced woman. Change only the scene, pose, outfit and background as requested. The woman must remain the main visible subject. Requested scene and details: ${prompt}`
        : mode === "edit"
          ? `Edit image 0 (the uploaded reference image). Apply this requested change clearly and visibly: ${prompt}. Preserve identity and details not involved in the requested change.`
          : prompt,
      mode: requestMode,
      aspectRatio: "portrait"
    };
    if (requestMode === "edit") {
      // Send a smaller, browser-compressed reference to reduce upload time and
      // image-model input cost. Keep the saved original untouched on-device.
      resultBox.textContent = "Menyiapkan foto referensi di perangkat…";
      const sourceBlob = await (await fetch("data:" + (reference.mimeType || "image/jpeg") + ";base64," + reference.base64)).blob();
      const bitmap = await createImageBitmap(sourceBlob);
      // Fast edit mode: use a compact 320x480 reference for every edit.
      // This reduces upload/transfer and preprocessing time on mobile, while
      // preserving the original photo locally. Provider generation time still
      // depends on its queue and model speed.
      const maxWidth = 320;
      const maxHeight = 480;
      const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) { bitmap.close(); throw new Error("Browser tidak dapat menyiapkan foto untuk diedit."); }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const compressed = canvas.toDataURL("image/jpeg", 0.68);
      payload.imageBase64 = compressed.split(",")[1];
      payload.imageMimeType = "image/jpeg";
    }
    let blob;
    const selectedProvider = imageProviderSelect?.value || "agnes";
    if (selectedProvider === "openai") {
      resultBox.textContent = requestMode === "edit" ? "Mengirim foto referensi ke OpenAI untuk diedit…" : "Menghubungi OpenAI Image…";
      const response = await fetch("/api/openai-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: payload.prompt, mode: requestMode, imageBase64: payload.imageBase64 || undefined, imageMimeType: payload.imageMimeType || undefined }),
        signal: AbortSignal.timeout(180000)
      });
      if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Server OpenAI merespons kode ${response.status}.`); }
      blob = await response.blob();
    } else if (requestMode === "generate" && !useSavedCharacter) {
      resultBox.textContent = "Menghubungi Agnes Image 2.0 Flash (mode cepat)…";
      const response = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: payload.prompt }),
        signal: AbortSignal.timeout(60000)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Server generator Agnes merespons kode ${response.status}.`);
      }
      blob = await response.blob();
    } else if (useSavedCharacter) {
      // Character-reference generation still uses the legacy image-edit provider;
      // FLUX Schnell text-to-image does not preserve an uploaded person's identity.
      resultBox.textContent = "Mode Karakter Saya memerlukan foto referensi dan provider image-to-image.";
      const puterResult = await generateWithPuter(payload.prompt, reference);
      blob = puterResult.blob;
      if (!blob && puterResult.imageUrl) window.__dewasaaiPuterImageUrl = puterResult.imageUrl;
    } else {
      // Existing image-edit route is retained separately from fal text-to-image.
      resultBox.textContent = "Foto sudah siap. AI sedang mengedit; proses bisa memerlukan beberapa menit…";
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
      blob = await response.blob();
    }
    const puterImageUrl = window.__dewasaaiPuterImageUrl || null;
    window.__dewasaaiPuterImageUrl = null;
    if (!blob && !puterImageUrl) throw new Error("Tidak ada data gambar yang diterima.");
    if (blob?.size) {
      const ref = await blobToReference(blob);
      lastImageBase64 = ref.base64;
      lastImageMimeType = ref.mimeType;
      try {
        await saveLatestImageRecord({
          base64: ref.base64,
          mimeType: ref.mimeType || "image/jpeg",
          savedAt: Date.now()
        });
      } catch (storageError) {
        console.warn("Hasil gambar tampil tetapi gagal disimpan untuk pemulihan.", storageError);
      }
      renderCharacter();
    } else {
      characterStatus.textContent = "Gambar Puter tampil, tetapi server gambar membatasi ekspor; fitur Karakter Saya belum bisa menyimpan gambar ini.";
    }

    resultBox.replaceChildren();
    const img = document.createElement("img");
    img.src = blob ? URL.createObjectURL(blob) : puterImageUrl;
    img.alt = "Gambar hasil DewasaAI";
    img.loading = "lazy";
    img.style.display = "block";
    img.style.width = "100%";
    img.style.maxWidth = "640px";
    img.style.height = "auto";
    img.style.borderRadius = "12px";
    resultBox.append(img);
    if (requestMode === "edit" && reference?.base64) {
      const restoreButton = document.createElement("button");
      restoreButton.type = "button";
      restoreButton.textContent = "↶ Kembali ke foto asli";
      restoreButton.style.marginTop = "10px";
      restoreButton.addEventListener("click", () => {
        lastImageBase64 = reference.base64;
        lastImageMimeType = reference.mimeType || "image/jpeg";
        renderCharacter();
        bubble("assistant", "Foto referensi asli dipulihkan di perangkat. Hasil edit sebelumnya tidak menghapus file asli.");
      });
      resultBox.append(restoreButton);
    }
  } catch (error) {
    const detail = String(error?.message || "Periksa koneksi dan konfigurasi layanan gambar.");
    const moderationRejected = /(?:3030|moderation|moderasi|content policy|safety filter)/i.test(detail);
    const timedOut = /(?:signal timed out|timed out|timeout|time.?out|aborted)/i.test(detail) ||
      error?.name === "TimeoutError" || error?.name === "AbortError";
    resultBox.textContent = mode === "edit" && moderationRejected
      ? "Edit foto ditolak oleh moderasi AI. Moderasi tidak dapat dinonaktifkan. Foto asli tetap aman. Coba permintaan non-eksplisit, misalnya mengganti pakaian menjadi busana sopan, mengubah latar atau pencahayaan, atau menyesuaikan ekspresi dan pose biasa."
      : mode === "edit" && timedOut
        ? "Pengeditan melewati batas waktu layanan AI. Foto referensi asli tetap tersimpan di perangkat. Anda dapat mencoba lagi secara manual setelah menunggu; permintaan sebelumnya mungkin masih diproses penyedia."
        : (mode === "edit" ? "Gagal mengedit foto: " : "Gagal membuat gambar: ") + detail;
    if (mode === "edit" && !moderationRejected && reference?.base64) {
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = "⟳ Coba Lagi dengan Foto yang Sama";
      retryButton.style.marginTop = "10px";
      retryButton.addEventListener("click", () => {
        input.value = prompt;
        runImageAction(mode, { base64: reference.base64, mimeType: reference.mimeType || "image/jpeg" });
      }, { once: true });
      resultBox.append(retryButton);
    }
  } finally {
    generatingImage = false;
    updateButtons();
    messages.scrollTop = messages.scrollHeight;
  }
}


const creatorForm = document.querySelector("#creatorForm");
const creatorTopic = document.querySelector("#creatorTopic");
const creatorStatus = document.querySelector("#creatorStatus");
const creatorOutput = document.querySelector("#creatorOutput");
const creatorCopyBtn = document.querySelector("#creatorCopyBtn");
const creatorGenerateBtn = document.querySelector("#creatorGenerateBtn");
let latestCreatorPackage = "";
const rupiah = value => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
function loadIncomeEntries() {
  try { const rows = JSON.parse(localStorage.getItem("dewasaai-income-ledger") || "[]"); return Array.isArray(rows) ? rows : []; }
  catch { return []; }
}
function renderIncomeEntries() {
  const rows = loadIncomeEntries();
  const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  document.querySelector("#incomeSummary").textContent = "Total tercatat: " + rupiah(total) + " · " + rows.length + " transaksi";
  const list = document.querySelector("#incomeEntries");
  list.replaceChildren();
  rows.slice(-5).reverse().forEach(row => {
    const item = document.createElement("li");
    item.textContent = row.date + " · " + row.source + " · " + rupiah(row.amount);
    list.append(item);
  });
}
document.querySelector("#incomeForm").addEventListener("submit", event => {
  event.preventDefault();
  const amount = Number(document.querySelector("#incomeAmount").value);
  if (!Number.isFinite(amount) || amount <= 0) return;
  const rows = loadIncomeEntries();
  rows.push({ source: document.querySelector("#incomeSource").value, amount, date: new Date().toLocaleDateString("id-ID") });
  try {
    localStorage.setItem("dewasaai-income-ledger", JSON.stringify(rows));
    document.querySelector("#incomeAmount").value = "";
    renderIncomeEntries();
  } catch { document.querySelector("#incomeSummary").textContent = "Penyimpanan browser penuh; catatan tidak tersimpan."; }
});
renderIncomeEntries();
window.dewasaaiSubmitCreatorForm = () => {
  creatorForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};
creatorForm.addEventListener("submit", async event => {
  event.preventDefault();
  const topic = creatorTopic.value.trim();
  const platforms = [...creatorForm.querySelectorAll('input[name="creatorPlatform"]:checked')].map(el => el.value);
  if (!topic) return;
  if (!platforms.length) { creatorStatus.textContent = "Pilih minimal satu platform."; return; }
  creatorGenerateBtn.disabled = true;
  creatorCopyBtn.hidden = false;
  creatorOutput.hidden = false;

  // Build a useful starter package locally and show it immediately. The
  // remote AI can enrich it later, but a busy provider must not leave users
  // with an empty screen or a failed package.
  const audience = document.querySelector("#creatorAudience").value.trim() || "penonton umum";
  const tone = document.querySelector("#creatorTone").value;
  const revenue = document.querySelector("#creatorRevenue").value;
  const platformLines = platforms.map(platform =>
    "- " + platform + ": gunakan versi vertikal singkat, pembuka kuat dalam 2 detik, teks layar, dan CTA yang sesuai kebiasaan audiens platform."
  ).join("\n");
  latestCreatorPackage = [
    "PAKET KONTEN — DRAF SIAP DIKEMBANGKAN",
    "Topik: " + topic,
    "Audiens: " + audience,
    "Gaya: " + tone,
    "Platform: " + platforms.join(", "),
    "",
    "1. IDE UTAMA",
    "Jelaskan " + topic + " melalui masalah nyata yang dialami " + audience + ". Berikan tiga langkah praktis dan manfaat yang dapat diperiksa.",
    "",
    "2. JUDUL DAN HOOK",
    "Judul: " + topic + " — 3 hal penting yang perlu diketahui",
    'Hook: Pernah mengalami masalah terkait "' + topic + '"? Simak tiga hal ini.',
    "",
    "3. NASKAH VIDEO (30–45 DETIK)",
    "Pembuka: Pernah bingung soal " + topic + "?",
    "Isi: Pertama, kenali masalahnya. Kedua, periksa informasi dan pilihan yang tersedia. Ketiga, terapkan langkah yang paling sesuai. Berikan satu contoh konkret dan verifikasi faktanya.",
    "Penutup: Simpan video ini jika bermanfaat dan tulis pertanyaan Anda di komentar.",
    "",
    "4. CAPTION",
    "Mengenal " + topic + " dengan cara sederhana. Simak langkah-langkahnya, periksa sumber informasi, lalu pilih yang paling sesuai dengan kebutuhan Anda. Bagikan jika bermanfaat.",
    "",
    "5. FORMAT PER PLATFORM",
    platformLines,
    "",
    "6. HASHTAG",
    "#" + topic.replace(/\s+/g, "") + " #TipsIndonesia #Edukasi #KontenBermanfaat",
    "",
    "7. IDE VISUAL DAN SHOT",
    "- Shot 1: tampilkan pertanyaan atau masalah utama sebagai teks besar.",
    "- Shot 2: kreator menjelaskan tiga poin dengan visual pendukung.",
    "- Shot 3: rangkum solusi dan tampilkan ajakan bertindak.",
    'Thumbnail: objek utama dan teks pendek "3 Hal tentang ' + topic + '".',
    "",
    "8. ARAH MONETISASI",
    revenue + ". Pilih produk atau layanan yang relevan. Jelaskan sponsor atau afiliasi secara transparan dan jangan menjanjikan hasil.",
    "",
    "9. CHECKLIST SEBELUM TERBIT",
    "- Verifikasi fakta dan klaim; cantumkan sumber bila diperlukan.",
    "- Pastikan aset visual dan musik memiliki izin penggunaan.",
    "- Ungkapkan sponsor/afiliasi dan label konten AI bila diwajibkan.",
    "- Periksa subtitle, kualitas audio, dan CTA.",
    "",
    "Catatan: Draf cepat ini dibuat langsung di perangkat agar hasil awal tersedia tanpa menunggu AI online. Periksa dan sesuaikan fakta sebelum dipublikasikan."
  ].join("\n");
  creatorOutput.textContent = latestCreatorPackage;
  creatorStatus.textContent = "Draf paket sudah jadi. AI sedang mencoba membuat versi yang lebih spesifik…";

  const instruction = [
    "Bertindak sebagai editor dan konsultan konten kreator yang etis. Buat paket konten orisinal berbahasa Indonesia berdasarkan brief berikut.",
    "TOPIK: " + topic,
    "AUDIENS: " + (document.querySelector("#creatorAudience").value.trim() || "penonton umum"),
    "GAYA: " + document.querySelector("#creatorTone").value,
    "PLATFORM: " + platforms.join(", "),
    "ARAH PENDAPATAN: " + document.querySelector("#creatorRevenue").value,
    "KELUARKAN: (1) sudut pandang/ide unik dan nilai untuk audiens, (2) naskah utama/video dengan hook, isi, CTA, (3) versi caption dan format khusus tiap platform yang dipilih, (4) judul, deskripsi, hashtag, (5) ide visual/thumbnail dan daftar shot, (6) CTA dan ide funnel yang tidak menyesatkan, (7) checklist hak cipta, klaim produk, disclosure affiliate/sponsor, dan label konten AI bila diwajibkan, (8) langkah produksi dan metrik yang perlu dicatat.",
    "JANGAN mengarang fakta, testimoni, hasil produk, pendapatan, atau tautan affiliate. Tandai bagian yang perlu diverifikasi. Jangan menyarankan spam, engagement palsu, repost tanpa transformasi, atau pelanggaran kebijakan. Buat variasi substantif antarplatform; jangan menghasilkan konten massal yang repetitif.",
    "Berikan hasil praktis dengan heading yang jelas. Ingatkan bahwa AI membantu menyiapkan konten, pengguna yang memeriksa dan menerbitkan."
  ].join("\n\n");
  try {
    const response = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: instruction }] }),
      signal: AbortSignal.timeout(25000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.reply) throw new Error(data.error || "AI tidak mengembalikan paket konten.");
    latestCreatorPackage = data.reply;
    creatorOutput.textContent = latestCreatorPackage;
    creatorCopyBtn.hidden = false;
    creatorStatus.textContent = "Paket selesai. Periksa fakta, hak penggunaan aset, dan ketentuan platform sebelum dipublikasikan.";
  } catch (error) {
    // Keep the instantly generated local package available when the AI
    // provider is overloaded, times out, or temporarily unavailable.
    creatorCopyBtn.hidden = false;
    creatorStatus.textContent = "Draf cepat tetap tersedia. AI online belum merespons: " + (error.message || "gangguan sementara") + ". Anda tetap bisa menyalin dan mengedit draf.";
  } finally { creatorGenerateBtn.disabled = false; }
});
creatorCopyBtn.addEventListener("click", async () => {
  if (!latestCreatorPackage) return;
  try {
    await navigator.clipboard.writeText(latestCreatorPackage);
    creatorStatus.textContent = "Paket konten disalin.";
  } catch { creatorStatus.textContent = "Clipboard tidak tersedia di browser ini. Pilih dan salin teks hasil secara manual."; }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  send(input.value);
});

imageBtn.addEventListener("click", () => runImageAction("generate"));

editBtn.addEventListener("click", () => runImageAction("edit"));
if (outfitBtn) outfitBtn.addEventListener("click", () => runTargetedEdit("outfit"));
if (quickEditBtn) quickEditBtn.addEventListener("click", runLocalQuickEdit);

chatPhotoFile.addEventListener("change", async () => {
  const file = chatPhotoFile.files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    chatPhotoStatus.textContent = "Format tidak didukung. Pilih JPG, PNG, atau WebP.";
    chatPhotoFile.value = "";
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    chatPhotoStatus.textContent = "Ukuran foto maksimal 10 MB.";
    chatPhotoFile.value = "";
    return;
  }
  chatPhotoBtn.disabled = true;
  chatPhotoStatus.textContent = "Memuat foto…";
  try {
    const ref = await blobToReference(file);
    lastImageBase64 = ref.base64;
    lastImageMimeType = ref.mimeType;
    attachedChatPhoto = { ...ref };
    pendingCharacter = { ...ref, name: characterName.value.trim() || "Karakter Saya" };
    // Automatically persist the uploaded reference on this device.
    const record = { ...pendingCharacter };
    try {
      await saveCharacterRecord(record);
      savedCharacter = record;
      pendingCharacter = null;
    } catch {
      chatPhotoStatus.textContent = "Foto siap dipakai, tetapi penyimpanan perangkat penuh.";
    }
    chatPhotoPreview.replaceChildren();
    const img = document.createElement("img");
    img.src = "data:" + ref.mimeType + ";base64," + ref.base64;
    img.alt = "Foto referensi yang diunggah";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Hapus foto";
    remove.addEventListener("click", async () => {
      lastImageBase64 = null;
      attachedChatPhoto = null;
      pendingCharacter = null;
      savedCharacter = null;
      try { await deleteCharacterRecord(); } catch {}
      chatPhotoFile.value = "";
      chatPhotoPreview.replaceChildren();
      chatPhotoPreview.hidden = true;
      chatPhotoStatus.textContent = "Foto karakter dihapus dari perangkat.";
      updateButtons();
      renderCharacter();
    });
    chatPhotoPreview.append(img, remove);
    chatPhotoPreview.hidden = false;
    if (savedCharacter) chatPhotoStatus.textContent = "Foto siap dikirim bersama pesan. Referensi karakter juga tersimpan di perangkat.";
    updateButtons();
    renderCharacter();
  } catch (error) {
    chatPhotoStatus.textContent = "Foto tidak dapat dibaca: " + (error.message || "coba foto lain.");
  } finally {
    chatPhotoBtn.disabled = false;
  }
});

// Open a browser-based pose editor without using Puter or Cloudflare credits.
// The image stays on the user's device; the user uploads it to the editor manually.
poseBtn.addEventListener("click", () => runTargetedEdit("pose"));

characterFile.addEventListener("change", async () => {
  const file = characterFile.files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    characterStatus.textContent = "Gunakan foto JPG, PNG, atau WEBP.";
    characterFile.value = "";
    return;
  }
  try {
    const ref = await blobToReference(file);
    const record = { ...ref, name: characterName.value.trim().slice(0, 40) || "Karakter Saya" };
    // Persist the newly selected reference immediately so a reload does not
    // discard it before the user notices the separate Save button.
    try {
      await saveCharacterRecord(record);
      savedCharacter = record;
      pendingCharacter = null;
      renderCharacter();
      characterStatus.textContent = "Foto karakter otomatis tersimpan di perangkat ini.";
    } catch {
      pendingCharacter = record;
      renderCharacter();
      characterStatus.textContent = "Foto siap digunakan, tetapi belum tersimpan. Penyimpanan perangkat mungkin penuh; tekan Simpan Karakter atau gunakan foto lebih kecil.";
    }
  } catch {
    characterStatus.textContent = "Foto tidak dapat dibaca.";
  }
});

saveCharacterBtn.addEventListener("click", async () => {
  const source = pendingCharacter || (lastImageBase64
    ? { base64: lastImageBase64, mimeType: lastImageMimeType }
    : null);
  if (!source) return;
  const name = characterName.value.trim().slice(0, 40) || "Karakter Saya";
  const record = { ...source, name };
  try {
    await saveCharacterRecord(record);
    savedCharacter = record;
    pendingCharacter = null;
    renderCharacter();
  } catch {
    characterStatus.textContent = "Penyimpanan penuh. Gunakan foto yang lebih kecil.";
  }
});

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
  void saveChatHistory();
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


/* Stage 2: short-form video script and storyboard studio. */
const videoForm = document.querySelector("#videoForm");
const videoStatus = document.querySelector("#videoStatus");
const videoOutput = document.querySelector("#videoOutput");
const videoCopyBtn = document.querySelector("#videoCopyBtn");
const videoGenerateBtn = document.querySelector("#videoGenerateBtn");
let latestVideoPackage = "";

function sendVideoPackageToSceneStudio(script) {
  const sceneScript = document.querySelector("#sceneScript");
  const splitScriptBtn = document.querySelector("#splitScriptBtn");
  const sceneStudio = document.querySelector(".ai-scene-studio");
  if (!sceneScript || !splitScriptBtn || !script) return;
  sceneScript.value = String(script).slice(0, 8000);
  sceneScript.dispatchEvent(new Event("input", { bubbles: true }));
  if (sceneStudio) sceneStudio.scrollIntoView({ behavior: "smooth", block: "start" });
  splitScriptBtn.click();
}

function buildLocalVideoPackage(topic, format, duration, style, audience, platform) {
  const clean = value => String(value || "").trim();
  const subject = clean(topic);
  const target = clean(audience) || "penonton umum";
  const length = clean(duration) || "30 detik";
  const tone = clean(style) || "informatif";
  const channel = clean(platform) || "media sosial";
  const isPromo = /jual|promo|produk|jasa|diskon|affiliate|afiliasi|brand/i.test(subject);
  const hooks = [
    "Pernah bertanya-tanya tentang " + subject + "? Simak ini.",
    "Sebelum mengambil keputusan soal " + subject + ", perhatikan tiga hal berikut.",
    "Ini cara sederhana memahami " + subject + " tanpa bertele-tele."
  ];
  return [
    "PAKET NASKAH VIDEO — MODE LOKAL (tanpa AI eksternal)",
    "Topik: " + subject,
    "Format: " + format + " | Durasi target: " + length + " | Gaya: " + tone,
    "Audiens: " + target + " | Platform: " + channel,
    "",
    "A. KONSEP",
    "Video ringkas yang memperkenalkan topik, memberi konteks, lalu menawarkan satu langkah praktis kepada " + target + ". Sudut pandang: penjelasan dasar yang jelas dan tidak membuat klaim tanpa bukti.",
    "",
    "B. ALTERNATIF HOOK (pilih satu)",
    "1. " + hooks[0],
    "2. " + hooks[1],
    "3. " + hooks[2],
    "",
    "C. NASKAH VOICE-OVER",
    "[0–3 dtk | HOOK] " + hooks[0],
    "[3–10 dtk | KONTEKS] " + subject + " adalah topik yang perlu dipahami sesuai kebutuhan dan situasi masing-masing. Dalam video ini, kita fokus pada hal-hal utama yang sebaiknya diperhatikan.",
    "[10–20 dtk | ISI] Pertama, tentukan tujuanmu. Kedua, periksa informasi dan sumber yang tepercaya. Ketiga, bandingkan pilihan berdasarkan kebutuhan, bukan hanya janji atau tampilan.",
    "[20–akhir | PENUTUP] Simpan video ini sebagai pengingat. Tulis pertanyaanmu di komentar agar topik ini bisa dibahas lebih lanjut.",
    "",
    "D. STORYBOARD",
    "| Waktu | Visual/aksi | Kamera | Teks layar | Audio |",
    "|---|---|---|---|---|",
    "| 0–3 dtk | Pembuka yang langsung menampilkan konteks topik | Close-up / potongan cepat | " + subject + " | Hook |",
    "| 3–10 dtk | Tampilkan situasi atau masalah yang relevan | Medium shot | Kenali kebutuhan | Narasi |",
    "| 10–20 dtk | Tiga poin muncul satu per satu dengan visual pendukung | Cut / detail shot | Tujuan • Sumber • Perbandingan | Narasi |",
    "| 20–akhir | Ringkasan dan ajakan berdiskusi | Medium shot, tahan 1–2 dtk | Simpan & diskusikan | Musik latar berlisensi, volume rendah |",
    "",
    "E. DAFTAR SHOT / B-ROLL",
    "• Presenter atau objek yang memang kamu miliki hak untuk rekam.",
    "• Tampilan catatan/checklist buatan sendiri.",
    "• Detail aktivitas yang relevan; hindari merekam data pribadi orang lain.",
    "",
    "F. ARAHAN EDITING",
    "Gunakan subtitle yang mudah dibaca, potongan sesuai jeda kalimat, transisi sederhana, dan format vertikal 9:16 bila sesuai platform. Sesuaikan jumlah shot dengan durasi target.",
    "",
    "G. JUDUL, CAPTION, CTA",
    "Judul: Hal penting yang perlu diketahui tentang " + subject,
    "Caption: Ringkasan singkat tentang " + subject + ". Periksa sumber dan sesuaikan dengan kebutuhanmu.",
    "CTA: Apa pertanyaanmu tentang topik ini? Tulis dengan sopan di komentar.",
    "Hashtag: #" + subject.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") + " #edukasi #tips",
    "",
    "H. ASET YANG DISIAPKAN",
    "Rekaman orisinal, subtitle, dan musik/suara yang memiliki izin penggunaan.",
    "",
    "I. CHECKLIST SEBELUM TERBIT",
    "• Verifikasi semua fakta dan klaim dengan sumber tepercaya.",
    "• Jangan menambahkan harga, manfaat, testimoni, atau spesifikasi yang belum diberikan.",
    "• Pastikan izin talent, lokasi, gambar, musik, dan logo.",
    "• " + (isPromo ? "Jika ada promosi/afiliasi, ungkapkan hubungan komersial secara jelas; jangan menjanjikan hasil." : "Jika ada sponsor atau hubungan komersial, ungkapkan secara jelas."),
    "• Beri label konten sintetis bila diwajibkan platform.",
    "",
    "CATATAN: Ini draf template lokal yang dibuat tanpa layanan AI. Sesuaikan detail, contoh, dan fakta dengan materi nyata sebelum digunakan."
  ].join("\\n");
}
videoForm.addEventListener("submit", async event => {
  event.preventDefault();
  const topic = document.querySelector("#videoTopic").value.trim();
  if (!topic) return;
  videoGenerateBtn.disabled = true;
  videoCopyBtn.hidden = true;
  videoOutput.hidden = false;
  videoOutput.textContent = "Sedang menyusun naskah dan storyboard…";
  videoStatus.textContent = "Menghubungi AI DewasaAI…";
  const brief = [
    "Kamu adalah produser video pendek dan penulis naskah berbahasa Indonesia. Buat paket produksi yang praktis, orisinal, dan sesuai brief.",
    "TOPIK/PRODUK: " + topic,
    "FORMAT: " + document.querySelector("#videoFormat").value,
    "DURASI TARGET: " + document.querySelector("#videoDuration").value,
    "GAYA: " + document.querySelector("#videoStyle").value,
    "AUDIENS: " + (document.querySelector("#videoAudience").value.trim() || "penonton umum"),
    "PLATFORM: " + document.querySelector("#videoPlatform").value,
    "SUSUN OUTPUT DENGAN BAGIAN: A. konsep dan nilai unik untuk penonton; B. tiga alternatif hook 1-3 detik; C. naskah voice-over/dialog lengkap dengan perkiraan waktu; D. storyboard tabel adegan berisi waktu, visual/aksi, framing kamera, teks layar, dan audio; E. daftar shot/B-roll yang harus direkam sendiri atau dibuat dengan aset berlisensi; F. arahan editing (pacing, transisi, subtitle, rasio 9:16, dan penutup); G. judul, caption, CTA, dan hashtag yang relevan; H. daftar aset/audio yang perlu disiapkan; I. checklist verifikasi fakta, hak cipta, izin talent/lokasi, disclosure affiliate/sponsor, dan penandaan konten sintetis jika diwajibkan platform.",
    "Jangan mengarang spesifikasi, manfaat, harga, testimoni, atau hasil produk. Tandai klaim yang harus dicek. Jangan gunakan cuplikan, musik, logo, atau foto milik pihak lain tanpa hak. Jangan menyarankan engagement palsu, spam, atau produksi massal repetitif. Buat sudut pandang spesifik dan substansi yang berbeda, bukan sekadar mengganti judul pada template yang sama.",
    "Jika topik berupa promosi/affiliate, sertakan disclosure yang jelas dan hindari klaim menyesatkan. Video ini adalah rencana produksi, bukan file video final. Beri format ringkas dan siap dipakai."
  ].join("\n\n");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: brief }] }),
      signal: AbortSignal.timeout(90000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.reply) throw new Error(data.error || "AI tidak mengembalikan naskah.");
    latestVideoPackage = data.reply;
    videoOutput.textContent = latestVideoPackage;
    videoCopyBtn.hidden = false;
    videoStatus.textContent = "Naskah siap. Mengirim otomatis ke AI Pembuat Adegan dan Studio Produksi…";
    sendVideoPackageToSceneStudio(latestVideoPackage);
  } catch (error) {
    const localDraft = buildLocalVideoPackage(
      topic,
      document.querySelector("#videoFormat").value,
      document.querySelector("#videoDuration").value,
      document.querySelector("#videoStyle").value,
      document.querySelector("#videoAudience").value,
      document.querySelector("#videoPlatform").value
    );
    latestVideoPackage = localDraft;
    videoOutput.textContent = localDraft;
    videoCopyBtn.hidden = false;
    videoStatus.textContent = "Naskah cadangan lokal siap. Mengirim otomatis ke AI Pembuat Adegan dan Studio Produksi…";
    sendVideoPackageToSceneStudio(latestVideoPackage);
  } finally {
    videoGenerateBtn.disabled = false;
  }
});
videoCopyBtn.addEventListener("click", async () => {
  if (!latestVideoPackage) return;
  try {
    await navigator.clipboard.writeText(latestVideoPackage);
    videoStatus.textContent = "Naskah video disalin.";
  } catch {
    videoStatus.textContent = "Clipboard tidak tersedia. Pilih dan salin teks hasil secara manual.";
  }
});


/* Stage 3: digital product and affiliate offer builder. */
(() => {
  const form = document.querySelector("#productForm");
  if (!form) return;
  const status = document.querySelector("#productStatus");
  const output = document.querySelector("#productOutput");
  const copy = document.querySelector("#productCopyBtn");
  const generate = document.querySelector("#productGenerateBtn");
  let latest = "";

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const idea = document.querySelector("#productIdea").value.trim();
    if (!idea) return;
    const type = document.querySelector("#productType").value;
    const problem = document.querySelector("#productProblem").value.trim() || "belum ditentukan";
    const audience = document.querySelector("#productAudience").value.trim() || "belum ditentukan";
    const price = document.querySelector("#productPrice").value.trim() || "belum ditentukan";
    const link = document.querySelector("#productLink").value.trim() || "belum diberikan";
    const facts = document.querySelector("#productFacts").value.trim() || "belum diberikan";
    const prompt = [
      "Kamu adalah konsultan pengembangan produk digital dan pemasaran etis. Susun paket kerja yang konkret dalam bahasa Indonesia berdasarkan data berikut.",
      "JENIS PENAWARAN: " + type,
      "IDE/NAMA: " + idea,
      "MASALAH PELANGGAN: " + problem,
      "AUDIENS: " + audience,
      "KISARAN HARGA: " + price,
      "TAUTAN: " + link,
      "FAKTA TERSEDIA: " + facts,
      "Buat bagian: 1) ringkasan konsep dan nilai nyata bagi pembeli; 2) profil pembeli dan kebutuhan; 3) struktur/daftar isi atau ruang lingkup deliverable yang rinci; 4) langkah produksi dan daftar aset yang perlu dibuat; 5) tiga opsi nama dan tagline; 6) deskripsi produk; 7) draf halaman penjualan dengan headline, masalah, solusi, isi, manfaat yang masuk akal, harga sebagai placeholder bila belum pasti, FAQ, dan CTA; 8) tiga caption promosi berbeda untuk TikTok, Instagram, Facebook, dan YouTube; 9) ide lead magnet yang relevan; 10) rencana peluncuran organik 7 hari; 11) checklist sebelum jualan.",
      "Jika jenisnya affiliate: jangan menyatakan bahwa pengguna adalah pemilik/penjual produk. Gunakan tautan persis yang diberikan saja, jangan membuat atau mengubah URL. Jangan mengarang komisi, diskon, stok, spesifikasi, manfaat, hasil, atau pengalaman penggunaan. Tandai hal yang harus diperiksa pada laman resmi. Sertakan disclosure yang jelas seperti 'Saya dapat menerima komisi jika Anda membeli melalui tautan ini' hanya sebagai contoh untuk disesuaikan dengan program dan aturan platform.",
      "Jika detail belum tersedia, sisipkan placeholder [LENGKAPI ...] dan daftar pertanyaan yang perlu dijawab. Jangan mengarang testimoni, sertifikasi, jaminan, kelangkaan, pendapatan, atau klaim hasil. Jangan menjanjikan kesuksesan finansial. Hindari spam, manipulasi, dan klaim menyesatkan. Bedakan fakta, asumsi, dan saran. Hasil adalah draf konten, bukan toko, sistem pembayaran, atau integrasi affiliate aktif."
    ].join("\n\n");
    generate.disabled = true;
    copy.hidden = true;
    output.hidden = false;
    output.textContent = "Sedang menyusun konsep produk dan materi penjualan…";
    status.textContent = "Menghubungi AI DewasaAI…";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(90000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reply) throw new Error(data.error || "AI tidak mengembalikan paket produk.");
      latest = data.reply;
      output.textContent = latest;
      copy.hidden = false;
      status.textContent = "Draf siap. Lengkapi placeholder, cek fakta dan hak penggunaan, lalu uji penawaran sebelum dipasarkan.";
    } catch (error) {
      output.textContent = "Gagal membuat paket: " + (error.message || "Periksa koneksi AI.");
      status.textContent = "Pembuatan paket gagal.";
    } finally {
      generate.disabled = false;
    }
  });

  copy.addEventListener("click", async () => {
    if (!latest) return;
    try {
      await navigator.clipboard.writeText(latest);
      status.textContent = "Paket produk disalin.";
    } catch {
      status.textContent = "Clipboard tidak tersedia. Pilih dan salin teks hasil secara manual.";
    }
  });
})();


/* Stage 4: local browser video assembly. No cloud generation or upload. */
(() => {
  const scenesRoot = document.querySelector("#productionScenes");
  if (!scenesRoot) return;
  const addBtn = document.querySelector("#addSceneBtn");
  const renderBtn = document.querySelector("#renderVideoBtn");
  const status = document.querySelector("#productionStatus");
  const progress = document.querySelector("#productionProgress");
  const preview = document.querySelector("#productionPreview");
  const download = document.querySelector("#productionDownload");
  const audioInput = document.querySelector("#productionAudio");
  const generateAudioBtn = document.querySelector("#generateNarrationBtn");
  const ratioSelect = document.querySelector("#productionRatio");
  const startRecordBtn = document.querySelector("#startVoiceRecordBtn");
  const stopRecordBtn = document.querySelector("#stopVoiceRecordBtn");
  const clearRecordBtn = document.querySelector("#clearVoiceRecordBtn");
  const recordTimer = document.querySelector("#voiceRecordTimer");
  const recordStatus = document.querySelector("#voiceRecordStatus");
  const recordPreview = document.querySelector("#voiceRecordPreview");
  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let voiceStartedAt = 0;
  let voiceTimerInterval = null;
  let voicePreviewUrl = null;
  let scenes = [];
  let sceneCounter = 0;
  let outputUrl = null;
  let rendering = false;

  const formatRecordTime = seconds => String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  function stopVoiceTimer() {
    if (voiceTimerInterval) clearInterval(voiceTimerInterval);
    voiceTimerInterval = null;
  }
  function releaseVoiceStream() {
    if (voiceStream) voiceStream.getTracks().forEach(track => track.stop());
    voiceStream = null;
  }
  startRecordBtn?.addEventListener("click", async () => {
    if (voiceRecorder && voiceRecorder.state === "recording") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      recordStatus.textContent = "Browser ini tidak mendukung rekam mikrofon. Gunakan Chrome terbaru atau unggah file audio.";
      return;
    }
    startRecordBtn.disabled = true;
    recordStatus.textContent = "Meminta izin mikrofon…";
    try {
      voiceStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const formats = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type)) || "";
      voiceRecorder = new MediaRecorder(voiceStream, mimeType ? { mimeType } : undefined);
      voiceChunks = [];
      voiceRecorder.addEventListener("dataavailable", event => {
        if (event.data && event.data.size) voiceChunks.push(event.data);
      });
      voiceRecorder.addEventListener("error", event => {
        stopVoiceTimer();
        releaseVoiceStream();
        startRecordBtn.disabled = false;
        stopRecordBtn.disabled = true;
        recordStatus.textContent = "Perekaman gagal: " + (event.error?.message || "kesalahan mikrofon.");
      });
      voiceRecorder.addEventListener("stop", () => {
        stopVoiceTimer();
        releaseVoiceStream();
        const type = voiceRecorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(voiceChunks, { type });
        if (!blob.size) {
          recordStatus.textContent = "Rekaman kosong. Periksa mikrofon lalu coba lagi.";
          startRecordBtn.disabled = false;
          stopRecordBtn.disabled = true;
          return;
        }
        const extension = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], "dewasaai-rekaman-narasi." + extension, { type });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        audioInput.files = transfer.files;
        if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
        voicePreviewUrl = URL.createObjectURL(blob);
        recordPreview.src = voicePreviewUrl;
        recordPreview.hidden = false;
        clearRecordBtn.hidden = false;
        startRecordBtn.disabled = false;
        stopRecordBtn.disabled = true;
        recordStatus.textContent = "Rekaman siap dan akan digabung ke video saat render (" + Math.max(1, Math.round(blob.size / 1024) ) + " KB).";
        status.textContent = "Audio rekaman manual siap digunakan pada render video.";
      }, { once: true });
      voiceStartedAt = Date.now();
      recordTimer.textContent = "00:00";
      voiceRecorder.start(250);
      stopRecordBtn.disabled = false;
      clearRecordBtn.hidden = true;
      recordPreview.hidden = true;
      recordStatus.textContent = "Sedang merekam… Bicara dengan jelas, lalu tekan Hentikan.";
      voiceTimerInterval = setInterval(() => {
        const seconds = Math.floor((Date.now() - voiceStartedAt) / 1000);
        recordTimer.textContent = formatRecordTime(seconds);
        if (seconds >= 300 && voiceRecorder?.state === "recording") {
          recordStatus.textContent = "Batas rekaman 5 menit tercapai. Menyimpan rekaman…";
          voiceRecorder.stop();
        }
      }, 500);
    } catch (error) {
      releaseVoiceStream();
      startRecordBtn.disabled = false;
      stopRecordBtn.disabled = true;
      const message = error.name === "NotAllowedError" || error.name === "PermissionDeniedError"
        ? "Izin mikrofon ditolak. Izinkan akses mikrofon pada browser, lalu coba lagi."
        : error.name === "NotFoundError" ? "Mikrofon tidak ditemukan pada perangkat."
        : (error.message || "Mikrofon tidak dapat diakses.");
      recordStatus.textContent = "Tidak dapat mulai merekam: " + message;
    }
  });
  stopRecordBtn?.addEventListener("click", () => {
    if (voiceRecorder?.state === "recording") {
      stopRecordBtn.disabled = true;
      recordStatus.textContent = "Menyimpan rekaman…";
      voiceRecorder.stop();
    }
  });
  clearRecordBtn?.addEventListener("click", () => {
    if (voiceRecorder?.state === "recording") voiceRecorder.stop();
    audioInput.value = "";
    recordPreview.pause();
    recordPreview.removeAttribute("src");
    recordPreview.load();
    recordPreview.hidden = true;
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    voicePreviewUrl = null;
    voiceChunks = [];
    recordTimer.textContent = "00:00";
    clearRecordBtn.hidden = true;
    recordStatus.textContent = "Rekaman dihapus. Anda dapat merekam ulang atau mengunggah file audio.";
    status.textContent = "Audio manual dihapus.";
  });
  audioInput?.addEventListener("change", () => {
    if (!audioInput.files?.[0]) return;
    recordStatus.textContent = "File audio dipilih: " + audioInput.files[0].name;
    clearRecordBtn.hidden = false;
  });
  window.addEventListener("beforeunload", () => {
    stopVoiceTimer();
    releaseVoiceStream();
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
  });

  const automaticClipSeconds = value => {
    const length = String(value || "").trim().length || 60;
    const estimate = Math.max(4, Math.min(12, Math.ceil(length / 18)));
    return [4, 5, 6, 8, 10, 12].reduce((best, option) =>
      Math.abs(option - estimate) < Math.abs(best - estimate) ? option : best, 4);
  };

  const makeScene = (seed = {}) => {
    const id = ++sceneCounter;
    const scene = { id, draftId: seed.draftId || null, speaker: String(seed.speaker || "Narator"), file: null, image: null, caption: String(seed.caption || ""), narration: String(seed.narration || seed.caption || ""), seconds: automaticClipSeconds(seed.narration || seed.caption) };
    scenes.push(scene);
    const card = document.createElement("article");
    card.className = "production-scene";
    card.dataset.sceneId = String(id);
    const heading = document.createElement("div");
    heading.className = "production-scene-heading";
    const title = document.createElement("b");
    title.textContent = "Adegan " + id + " · " + scene.speaker;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-scene";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => {
      scenes = scenes.filter(item => item.id !== id);
      card.remove();
      updateSceneTitles();
    });
    heading.append(title, remove);

    const imageLabel = document.createElement("label");
    imageLabel.className = "studio-field";
    imageLabel.textContent = "Gambar adegan";
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/*";
    file.addEventListener("change", () => {
      const selected = file.files && file.files[0];
      if (!selected) return;
      const item = scenes.find(entry => entry.id === id);
      if (!item) return;
      if (item.image) URL.revokeObjectURL(item.image.src);
      item.file = selected;
      const image = new Image();
      image.onload = () => { item.image = image; status.textContent = "Gambar adegan " + id + " siap."; };
      image.onerror = () => { status.textContent = "Gambar adegan " + id + " tidak dapat dibaca."; };
      image.src = URL.createObjectURL(selected);
    });
    imageLabel.append(file);

    const animateBtn = document.createElement("button");
    animateBtn.type = "button";
    animateBtn.className = "image-button";
    animateBtn.textContent = "✦ Gerakkan Foto dengan AI";
    const motionStatus = document.createElement("small");
    motionStatus.className = "creator-status";
    motionStatus.setAttribute("aria-live", "polite");
    const motionPreview = document.createElement("video");
    motionPreview.controls = true;
    motionPreview.playsInline = true;
    motionPreview.hidden = true;
    motionPreview.style.width = "100%";
    motionPreview.style.maxHeight = "360px";
    motionPreview.style.borderRadius = "12px";
    const motionDownload = document.createElement("a");
    motionDownload.className = "production-download";
    motionDownload.textContent = "Unduh klip bergerak";
    motionDownload.hidden = true;
    animateBtn.addEventListener("click", async () => {
      const item = scenes.find(entry => entry.id === id);
      if (!item?.file) { motionStatus.textContent = "Pilih foto adegan terlebih dahulu."; return; }
      if (item.file.size > 4 * 1024 * 1024) { motionStatus.textContent = "Ukuran foto maksimal 4 MB untuk animasi AI."; return; }
      animateBtn.disabled = true;
      motionStatus.textContent = "Mengirim foto sebagai referensi gerakan AI…";
      try {
        const dataUri = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Foto tidak dapat dibaca."));
          reader.readAsDataURL(item.file);
        });
        const sceneText = String(item.narration || item.caption || "");
        const childCartoonScene = /upil|ipil|anak|balita|kembar|usia\\s*5|lima\\s*tahun|child|kids|toddler/i.test(sceneText);
        const prompt = childCartoonScene ? [
          "Create a gentle, wholesome image-to-video animation of clearly fictional, stylized 3D cartoon child characters, not real people.",
          "The characters are cheerful kindergarten-age cartoon siblings in fully covering, modest pajamas, in a safe, tidy bedroom on a sunny morning.",
          "Family-friendly educational scene only: waking up, sitting upright on the bed, smiling, speaking gently, and reciting a morning prayer respectfully.",
          "Keep all characters fully clothed throughout. No changing clothes, no exposed body, no suggestive poses, no adult themes, no danger, no distress, and no physical contact beyond ordinary sibling interaction.",
          "Use simple natural cartoon motion: blinking, a small yawn, gentle head movement, sitting calmly, and friendly hand gestures. Keep the camera steady.",
          "Dialogue for lip-sync and context: " + sceneText,
          "Preserve the supplied cartoon character design and colors. No realism, no scene cuts, no extra people, no text overlays."
        ].join(" ") : [
          "Animate the person in the supplied reference image into a natural realistic video.",
          "Preserve the same adult person's identity, face, hairstyle, clothing, and studio background.",
          "Natural human motion: subtle breathing, blinking, gentle head movement, expressive but restrained hand gestures that match the spoken narration.",
          "Keep the camera mostly steady, anatomically correct hands, realistic body movement.",
          "Narration/dialogue for this scene: " + sceneText,
          "No scene cuts, no identity changes, no extra people, no text overlays."
        ].join(" ");
        const create = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, mode: "img2video", first_frame: dataUri, seconds: String(automaticClipSeconds(item.narration || item.caption)), aspect_ratio: "9:16" }),
          signal: AbortSignal.timeout(90000)
        });
        const created = await create.json().catch(() => ({}));
        if (!create.ok) throw new Error(created.error || "Pembuatan video ditolak.");
        let videoId = created.video_id || created.id || created.job_id;
        let provider = created.provider || "agnes";
        let fallbackUsed = provider === "cloudinary";
        if (!videoId) throw new Error("Penyedia tidak mengembalikan ID video.");
        motionStatus.textContent = provider === "cloudinary" ? "Cadangan Cloudinary sedang membuat video…" : "Video sedang dibuat oleh Agnes AI…";
        let result = null;
        for (let attempt = 0; attempt < 60; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 5000));
          let check, pollError = "";
          try {
            check = await fetch("/api/video?video_id=" + encodeURIComponent(videoId) + "&provider=" + encodeURIComponent(provider), { signal: AbortSignal.timeout(30000) });
            result = await check.json().catch(() => ({}));
            if (!check.ok) pollError = result.error || "Gagal memeriksa proses video.";
            else if (result.status === "failed") pollError = result.error || result.message || "Penyedia gagal membuat video.";
          } catch (pollFailure) {
            pollError = pollFailure.message || "Koneksi pemeriksaan video terputus.";
          }
          if (pollError && provider === "agnes" && !fallbackUsed) {
            motionStatus.textContent = "Agnes gagal melanjutkan video. Mencoba cadangan Cloudinary otomatis…";
            const retry = await fetch("/api/video", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ prompt, mode: "img2video", first_frame: dataUri, seconds: String(automaticClipSeconds(item.narration || item.caption)), aspect_ratio: "9:16", force_provider: "cloudinary" }),
              signal: AbortSignal.timeout(90000)
            });
            const retryData = await retry.json().catch(() => ({}));
            if (!retry.ok) throw new Error(pollError + ". Cadangan Cloudinary gagal: " + (retryData.error || "permintaan ditolak."));
            videoId = retryData.video_id || retryData.id || retryData.job_id;
            if (!videoId) throw new Error("Cloudinary tidak mengembalikan ID video.");
            provider = "cloudinary";
            fallbackUsed = true;
            attempt = -1;
            result = null;
            continue;
          }
          if (pollError) throw new Error(pollError);
          if (result.status === "completed" || result.url) break;
          motionStatus.textContent = (provider === "cloudinary" ? "Cloudinary membuat gerakan…" : "Agnes membuat gerakan…") + (result.progress != null ? " " + result.progress + "%" : " menunggu hasil");
        }
        const videoUrl = result?.url || result?.video_url || result?.data?.url;
        if (!videoUrl) throw new Error("Video belum selesai setelah menunggu 4 menit. Coba periksa lagi nanti.");
        // Set CORS mode before assigning src so the AI clip can be drawn
        // into the canvas and recorded together with narration and subtitles.
        motionPreview.crossOrigin = "anonymous";
        motionPreview.preload = "auto";
        motionPreview.muted = true;
        motionPreview.src = videoUrl;
        motionPreview.hidden = false;
        item.motionElement = motionPreview;
        motionPreview.addEventListener("loadedmetadata", () => {
          item.motionDuration = Number.isFinite(motionPreview.duration) ? motionPreview.duration : 0;
        }, { once: true });
        motionDownload.href = videoUrl;
        motionDownload.download = "dewasaai-adegan-" + id + ".mp4";
        motionDownload.target = "_blank";
        motionDownload.rel = "noopener";
        motionDownload.hidden = false;
        item.motionVideoUrl = videoUrl;
        motionStatus.textContent = (provider === "cloudinary" ? "Klip gerak AI Cloudinary selesai. " : "Klip gerak AI Agnes selesai. ") + "Pratinjau dan unduh klip di bawah ini.";
      } catch (error) {
        const message = String(error.message || "Periksa koneksi dan layanan Agnes.");
        const safetyBlocked = /CHILD_SAFETY_BLOCKED|child.?safety|child safety policy|minor safety|underage/i.test(message);
        // Safety blocks must never trigger another provider or a synthetic substitute.
        motionStatus.textContent = safetyBlocked
          ? "Permintaan dihentikan oleh filter keselamatan anak penyedia AI. Tidak dialihkan ke layanan lain. Periksa foto dan deskripsi gerakan; gunakan konten yang jelas aman dan sesuai usia."
          : "Animasi tubuh AI gagal: " + message + ". Tidak dibuat video zoom pengganti. Coba lagi saat layanan AI tersedia.";
        item.motionElement = null;
        item.motionVideoUrl = null;
        motionPreview.pause();
        motionPreview.removeAttribute("src");
        motionPreview.load();
        motionPreview.hidden = true;
        motionDownload.hidden = true;
      } finally { animateBtn.disabled = false; }
    });

    const motionWrap = document.createElement("div");
    motionWrap.className = "studio-field";
    const inAppFallbackHelp = document.createElement("small");
    inAppFallbackHelp.className = "creator-status";
    inAppFallbackHelp.textContent = "Animasi tubuh membutuhkan layanan video AI. DewasaAI mencoba Agnes lalu beralih ke Cloudinary jika Agnes gagal; ketersediaan mengikuti konfigurasi dan kredit layanan. Foto dikirim ke penyedia AI hanya saat Anda menekan tombol ini.";
    motionWrap.append(animateBtn, motionStatus, motionPreview, motionDownload, inAppFallbackHelp);

    const captionLabel = document.createElement("label");
    captionLabel.className = "studio-field";
    captionLabel.textContent = "Teks layar / subtitle";
    const caption = document.createElement("textarea");
    caption.rows = 2;
    caption.maxLength = 240;
    caption.placeholder = "Tulis teks singkat untuk adegan ini…";
    caption.value = scene.caption;
    caption.addEventListener("input", () => {
      const item = scenes.find(entry => entry.id === id);
      if (item) { item.caption = caption.value; item.seconds = automaticClipSeconds(item.narration || item.caption); duration.value = String(item.seconds); }
    });
    captionLabel.append(caption);

    const durationLabel = document.createElement("label");
    durationLabel.className = "studio-field";
    durationLabel.textContent = "Durasi klip AI (otomatis, detik)";
    const duration = document.createElement("input");
    duration.type = "number";
    duration.min = "1";
    duration.max = "30";
    duration.step = "1";
    duration.value = String(scene.seconds);
    duration.readOnly = true;
    duration.title = "Dihitung otomatis dari panjang narasi adegan."; 
    durationLabel.append(duration);
    card.append(heading, imageLabel, motionWrap, captionLabel, durationLabel);
    scenesRoot.append(card);
    updateSceneTitles();
    return scene;
  };

  // Public, direct bridge: Stage 5 can import a scene without relying on CustomEvent delivery.
  window.dewasaaiImportProductionScene = seed => {
    const data = seed || {};
    const draftId = data.draftId || null;
    const existing = draftId && scenes.find(item => item.draftId === draftId);
    if (existing) {
      existing.caption = String(data.narration || data.caption || existing.caption || "");
      existing.narration = String(data.narration || data.caption || existing.narration || "");
      return existing;
    }
    const scene = makeScene({
      draftId,
      caption: data.narration || data.caption || "",
      narration: data.narration || data.caption || "",
      speaker: data.speaker || "Narator",
      seconds: data.seconds || 4
    });
    status.textContent = "Naskah berhasil diimpor ke timeline Studio Produksi.";
    return scene;
  };

  // Register the Stage 5 handoff immediately after makeScene exists,
  // before renderer setup can fail or delay initialization.
  window.addEventListener("dewasaai:add-production-scene", event => {
    const seed = event.detail || {};
    const pending = window.dewasaaiPendingProductionScenes || [];
    window.dewasaaiPendingProductionScenes = pending.filter(item => item.draftId !== seed.draftId);
    const draftId = seed.draftId || null;
    // Reuse an existing matching scene if this draft is sent again; otherwise create it.
    const existing = draftId && scenes.find(item => item.draftId === draftId);
    if (existing) {
      if (seed.caption !== undefined || seed.narration !== undefined) {
        existing.caption = String(seed.narration || seed.caption || "");
        existing.narration = String(seed.narration || seed.caption || "");
        const card = [...scenesRoot.querySelectorAll(".production-scene")]
          .find(node => Number(node.dataset.sceneId) === existing.id);
        const field = card?.querySelector("textarea");
        if (field) field.value = existing.caption;
      }
      if (seed.seconds !== undefined) {
        existing.seconds = Math.max(1, Math.min(30, Number(seed.seconds) || 4));
        const card = [...scenesRoot.querySelectorAll(".production-scene")]
          .find(node => Number(node.dataset.sceneId) === existing.id);
        const field = card?.querySelector('input[type="number"]');
        if (field) field.value = String(existing.seconds);
      }
      return;
    }
    makeScene({
      draftId,
      caption: seed.narration || seed.caption || "",
      narration: seed.narration || seed.caption || "",
      speaker: seed.speaker || "Narator",
      seconds: seed.seconds || 4
    });
    status.textContent = "Naskah dan durasi adegan otomatis masuk dari Tahap 5. Pilih gambar untuk tiap adegan.";
  });
  // Drain scene requests queued before this production timeline finished initializing.
  (window.dewasaaiPendingProductionScenes || []).slice().forEach(seed => {
    window.dispatchEvent(new CustomEvent("dewasaai:add-production-scene", { detail: seed }));
  });
  window.addEventListener("dewasaai:update-production-scene", event => syncProductionScene(event.detail || {}));


  function updateSceneTitles() {
    [...scenesRoot.querySelectorAll(".production-scene")].forEach((card, index) => {
      const title = card.querySelector(".production-scene-heading b");
      const scene = scenes.find(item => item.id === Number(card.dataset.sceneId));
      if (title) title.textContent = "Adegan " + (index + 1) + (scene?.speaker && scene.speaker !== "Narator" ? " · " + scene.speaker : "");
    });
  }

  function dimensions() {
    const ratio = ratioSelect.value;
    if (ratio === "square") return { width: 900, height: 900 };
    if (ratio === "landscape") return { width: 1280, height: 720 };
    return { width: 720, height: 1280 };
  }

  function drawCover(ctx, image, width, height, progress = 0) {
    const sourceWidth = image.videoWidth || image.naturalWidth;
    const sourceHeight = image.videoHeight || image.naturalHeight;
    if (!sourceWidth || !sourceHeight) return;
    // AI-generated video is shown as motion; still photos receive a gentle Ken Burns move.
    if (image.videoWidth) {
      const scale = Math.max(width / sourceWidth, height / sourceHeight);
      const sw = width / scale, sh = height / scale;
      ctx.drawImage(image, (sourceWidth - sw) / 2, (sourceHeight - sh) / 2, sw, sh, 0, 0, width, height);
      return;
    }
    const p = Math.max(0, Math.min(1, progress));
    const baseScale = Math.max(width / sourceWidth, height / sourceHeight);
    const zoom = 1.035 + p * 0.075;
    const sw = width / (baseScale * zoom), sh = height / (baseScale * zoom);
    const sx = Math.max(0, sourceWidth - sw) * (0.25 + p * 0.5);
    const sy = Math.max(0, sourceHeight - sh) * (0.35 + p * 0.3);
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  }

  function drawCaption(ctx, text, width, height) {
    if (!text) return;
    const maxWidth = width * 0.84;
    const fontSize = Math.max(25, Math.round(width * 0.047));
    ctx.font = "bold " + fontSize + "px Arial";
    ctx.textAlign = "center";
    const words = text.split(/\s+/);
    const lines = [];
    let line = "";
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    const lineHeight = fontSize * 1.28;
    const boxHeight = lines.length * lineHeight + 34;
    const boxY = height - boxHeight - height * 0.09;
    ctx.fillStyle = "rgba(0,0,0,.66)";
    ctx.fillRect(width * 0.06, boxY, width * 0.88, boxHeight);
    ctx.fillStyle = "#ffffff";
    lines.forEach((value, index) => ctx.fillText(value, width / 2, boxY + 22 + fontSize + index * lineHeight, maxWidth));
  }

  async function render() {
    if (rendering) return;
    const ready = scenes.filter(scene =>
      (scene.motionElement && scene.motionElement.readyState >= 2 && scene.motionElement.videoWidth > 0) ||
      (scene.image && scene.image.complete && scene.image.naturalWidth > 0)
    );
    if (!ready.length) {
      status.textContent = "Pilih gambar untuk minimal satu adegan terlebih dahulu.";
      return;
    }
    const hasNarration = ready.some(scene => String(scene.narration || scene.caption || "").trim());
    if (hasNarration && (!audioInput.files || !audioInput.files[0])) {
      status.textContent = "Membuat audio narasi otomatis sebelum render…";
      await createProductionAudio();
      if (!audioInput.files || !audioInput.files[0]) {
        status.textContent = "Render dihentikan agar video tidak bisu. Audio narasi belum berhasil dibuat; periksa kuota/layanan TTS lalu coba lagi.";
        return;
      }
    }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      status.textContent = "Browser ini belum mendukung perekaman canvas. Coba Chrome versi terbaru.";
      return;
    }
    let totalSeconds = ready.reduce((sum, scene) => sum + Math.max(1, Math.min(30, Number(scene.seconds) || 4)), 0);
    if (totalSeconds > 300) {
      status.textContent = "Durasi total maksimal 5 menit untuk menjaga kinerja perangkat.";
      return;
    }
    rendering = true;
    renderBtn.disabled = true;
    addBtn.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    preview.hidden = true;
    download.hidden = true;
    status.textContent = "Menyiapkan video…";
    let audioContext = null;
    let audioSource = null;
    try {
      const size = dimensions();
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d", { alpha: false });
      const stream = canvas.captureStream(30);
      let audioBuffer = null;
      if (audioInput.files && audioInput.files[0]) {
        try {
          audioContext = new (window.AudioContext || window.webkitAudioContext)();
          const buffer = await audioInput.files[0].arrayBuffer();
          audioBuffer = await audioContext.decodeAudioData(buffer);
          const destination = audioContext.createMediaStreamDestination();
          audioSource = audioContext.createBufferSource();
          audioSource.buffer = audioBuffer;
          audioSource.connect(destination);
          destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
        } catch (audioError) {
          if (audioContext) { await audioContext.close().catch(() => {}); audioContext = null; }
          throw new Error("Audio narasi gagal dibaca. Render dibatalkan agar video tidak menjadi bisu: " + (audioError.message || "format audio tidak didukung."));
        }
      }

      const types = [
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm"
      ];
      const mimeType = types.find(type => MediaRecorder.isTypeSupported(type)) || "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorder.addEventListener("dataavailable", event => { if (event.data && event.data.size) chunks.push(event.data); });
      const stopped = new Promise((resolve, reject) => {
        recorder.addEventListener("stop", resolve, { once: true });
        recorder.addEventListener("error", event => reject(event.error || new Error("Perekaman gagal.")), { once: true });
      });

      ctx.fillStyle = "#101827";
      ctx.fillRect(0, 0, size.width, size.height);
      recorder.start(250);
      if (audioSource && audioContext) {
        await audioContext.resume();
        audioSource.start(0); // render loop determines the matching narration/video end time
      }

      // When narration is present, distribute scene durations by narration length
      // so each subtitle/visual scene follows its matching spoken section.
      const sceneWeights = ready.map(scene => Math.max(1, String(scene.narration || scene.caption || "").trim().length));
      if (audioBuffer && sceneWeights.some(weight => weight > 1)) {
        const weightTotal = sceneWeights.reduce((sum, weight) => sum + weight, 0);
        totalSeconds = Math.min(300, audioBuffer.duration);
        ready.forEach((scene, index) => {
          scene.renderSeconds = totalSeconds * sceneWeights[index] / weightTotal;
        });
      } else {
        ready.forEach(scene => scene.renderSeconds = scene.motionDuration
          ? Math.min(30, scene.motionDuration)
          : Math.max(1, Math.min(30, Number(scene.seconds) || 4)));
        totalSeconds = ready.reduce((sum, scene) => sum + scene.renderSeconds, 0);
      }
      // Ensure generated clips can be drawn into the recording canvas.
      for (const scene of ready) {
        if (scene.motionElement) {
          const video = scene.motionElement;
          if (video.readyState < 2) await new Promise((resolve, reject) => {
            video.addEventListener("loadeddata", resolve, { once: true });
            video.addEventListener("error", () => reject(new Error("Klip AI tidak dapat dimuat untuk digabung. Pastikan penyedia mengizinkan pemutaran lintas situs.")), { once: true });
          });
        }
      }
      let elapsed = 0;
      for (let index = 0; index < ready.length; index++) {
        const scene = ready[index];
        const duration = scene.renderSeconds;
        const video = scene.motionElement || null;
        if (video) {
          try {
            if (video.readyState < 2) {
              await new Promise((resolve, reject) => {
                video.addEventListener("canplay", resolve, { once: true });
                video.addEventListener("error", () => reject(new Error("Klip AI tidak dapat dimuat atau server video menolak akses lintas situs (CORS).")) , { once: true });
              });
            }
            video.currentTime = 0;
            await video.play();
          } catch (error) {
            throw new Error("Klip AI tidak dapat digabung ke video akhir: " + (error.message || "gagal memulai video."));
          }
        }
        const start = performance.now();
        while (performance.now() - start < duration * 1000) {
          const passed = (performance.now() - start) / 1000;
          const motion = passed / duration;
          drawCover(ctx, video || scene.image, size.width, size.height, motion);
          drawCaption(ctx, scene.caption || scene.narration, size.width, size.height);
          progress.value = Math.min(99, Math.round(((elapsed + passed) / totalSeconds) * 100));
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        if (video) video.pause();
        elapsed += duration;
      }
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      if (audioContext) await audioContext.close().catch(() => {});
      const actualType = recorder.mimeType || mimeType || "video/webm";
      const blob = new Blob(chunks, { type: actualType });
      if (!blob.size) throw new Error("Hasil video kosong. Coba kurangi resolusi atau jumlah adegan.");
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputUrl = URL.createObjectURL(blob);
      preview.src = outputUrl;
      preview.hidden = false;
      const extension = actualType.includes("mp4") ? "mp4" : "webm";
      download.href = outputUrl;
      download.download = "dewasaai-video." + extension;
      download.textContent = "⬇ Unduh Video " + extension.toUpperCase();
      download.hidden = false;
      progress.value = 100;
      status.textContent = "Selesai: klip adegan, audio narasi, dan subtitle digabung menjadi " + extension.toUpperCase() + " · " + Math.round(blob.size / 1024 / 1024 * 10) / 10 + " MB · " + Math.round(totalSeconds) + " detik.";
    } catch (error) {
      status.textContent = "Render gagal: " + (error.message || "Periksa dukungan browser dan ruang perangkat.");
      if (audioSource) { try { audioSource.stop(); } catch {} }
      if (audioContext) await audioContext.close().catch(() => {});
    } finally {
      rendering = false;
      renderBtn.disabled = false;
      addBtn.disabled = false;
    }
  }

  function syncProductionScene(seed) {
    const scene = scenes.find(item => seed.draftId && item.draftId === seed.draftId);
    if (!scene) return;
    if (seed.caption !== undefined) scene.caption = String(seed.caption || "");
    if (seed.narration !== undefined) scene.narration = String(seed.narration || "");
    if (seed.speaker !== undefined) { scene.speaker = String(seed.speaker || "Narator"); const card = [...scenesRoot.querySelectorAll(".production-scene")].find(node => Number(node.dataset.sceneId) === scene.id); const heading = card?.querySelector(".production-scene-heading b"); if (heading) heading.textContent = "Adegan " + scene.id + " · " + scene.speaker; }
    if (seed.seconds !== undefined) scene.seconds = Math.max(1, Math.min(30, Number(seed.seconds) || 4));
    if (seed.imageBlob) {
      if (scene.image) URL.revokeObjectURL(scene.image.src);
      scene.file = seed.imageBlob;
      const image = new Image();
      image.onload = () => { scene.image = image; status.textContent = "Gambar adegan AI " + scene.id + " otomatis masuk ke Studio Produksi."; };
      image.onerror = () => { status.textContent = "Gambar adegan AI gagal dimuat."; };
      image.src = URL.createObjectURL(seed.imageBlob);
    }
  }
  let audioBusy = false;
  async function createProductionAudio(sourceText) {
    const segments = scenes.map((scene, index) => ({
      text: String(scene.narration || scene.caption || "").trim(),
      speaker: String(scene.speaker || "Narator"),
      index
    })).filter(item => item.text);
    if (!segments.length && sourceText) segments.push({text:String(sourceText).trim(),speaker:"Narator",index:0});
    const narrationLength = segments.reduce((sum, item) => sum + item.text.length, 0);
    if (!narrationLength) { status.textContent = "Belum ada narasi dari Tahap 5."; return; }
    if (narrationLength > 6000) { status.textContent = "Narasi lebih dari 6.000 karakter. Ringkas naskah terlebih dahulu."; return; }
    if (audioBusy) return;
    audioBusy = true;
    if (generateAudioBtn) generateAudioBtn.disabled = true;
    status.textContent = "Membuat dialog AI dalam satu proses agar suara tiap karakter lebih menyatu…";
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({
          segments: segments.map(({text, speaker}) => ({text, speaker})),
          adultVoice: document.querySelector("#productionVoice")?.value || "Kore"
        }),
        signal: AbortSignal.timeout(150000)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Layanan TTS tidak tersedia.");
      }
      const audioBlob = await response.blob();
      if (!audioBlob.size || audioBlob.size < 1000) throw new Error("Audio yang diterima kosong atau tidak lengkap.");
      const file = new File([audioBlob], "dewasaai-dialog-ai.wav", {type:"audio/wav"});
      const transfer = new DataTransfer();
      transfer.items.add(file);
      audioInput.files = transfer.files;
      status.textContent = "Audio AI selesai dibuat dalam satu proses dan siap digabung ke video. Periksa hasilnya sebelum render.";
    } catch (error) {
      status.textContent = "Audio narasi belum berhasil dibuat: " + (error.message || "Periksa koneksi atau kuota Gemini TTS.");
    } finally {
      audioBusy = false;
      if (generateAudioBtn) generateAudioBtn.disabled = false;
    }
  }

  function encodeNarrationWav(buffer) {
    const channels = buffer.numberOfChannels;
    const frames = buffer.length;
    const output = new ArrayBuffer(44 + frames * channels * 2);
    const view = new DataView(output);
    const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
    write(0,"RIFF"); view.setUint32(4,36 + frames * channels * 2,true);
    write(8,"WAVE"); write(12,"fmt "); view.setUint32(16,16,true);
    view.setUint16(20,1,true); view.setUint16(22,channels,true);
    view.setUint32(24,buffer.sampleRate,true); view.setUint32(28,buffer.sampleRate * channels * 2,true);
    view.setUint16(32,channels * 2,true); view.setUint16(34,16,true);
    write(36,"data"); view.setUint32(40,frames * channels * 2,true);
    let offset = 44;
    for (let frame = 0; frame < frames; frame++) for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1,Math.min(1,buffer.getChannelData(channel)[frame]));
      view.setInt16(offset,sample < 0 ? sample * 32768 : sample * 32767,true); offset += 2;
    }
    return output;
  }
  generateAudioBtn?.addEventListener("click", () => createProductionAudio()); 
  window.addEventListener("dewasaai:generate-production-audio", event => {
    createProductionAudio(event.detail?.text || "");
  });
  addBtn.addEventListener("click", makeScene);
  renderBtn.addEventListener("click", render);
  // Start with an empty timeline. Scenes arrive automatically from Stage 5,
  // or can be added manually with the button above.
})();


/* Stage 5: local storyboard images and optional narration audio. */
(() => {
  const scriptBox = document.querySelector("#sceneScript");
  const splitBtn = document.querySelector("#splitScriptBtn");
  const status = document.querySelector("#aiSceneStatus");
  const list = document.querySelector("#aiSceneList");
  if (!scriptBox || !splitBtn || !list) return;
  let drafts = [];
  function speak(text) {
    if (!("speechSynthesis" in window)) { status.textContent = "Text-to-speech tidak didukung browser ini."; return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "id-ID";
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
    status.textContent = "Pratinjau suara dari perangkat. Untuk memasukkan narasi ke video, unggah file audio opsional di Studio Produksi.";
  }
  function draw() {
    list.replaceChildren();
    drafts.forEach((scene, index) => {
      const card = document.createElement("article");
      card.className = "ai-scene-card";
      const title = document.createElement("b");
      title.textContent = "Adegan " + (index + 1);
      const narrationLabel = document.createElement("label");
      narrationLabel.textContent = "Narasi / dialog";
      const narration = document.createElement("textarea");
      narration.rows = 3;
      narration.value = scene.narration;
      narration.addEventListener("input", () => {
        scene.narration = narration.value;
        window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", { detail: { draftId: scene.draftId, narration: scene.narration, caption: scene.narration } }));
      });
      narrationLabel.append(narration);
      const promptLabel = document.createElement("label");
      promptLabel.textContent = "Panduan gambar (opsional)";
      const prompt = document.createElement("textarea");
      prompt.rows = 2;
      prompt.value = scene.visualPrompt;
      prompt.addEventListener("input", () => scene.visualPrompt = prompt.value);
      promptLabel.append(prompt);
      const uploadLabel = document.createElement("label");
      uploadLabel.className = "scene-image-upload";
      uploadLabel.textContent = "Pilih gambar untuk adegan ini";
      const upload = document.createElement("input");
      upload.type = "file";
      upload.accept = "image/*";
      upload.addEventListener("change", () => {
        const file = upload.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) { status.textContent = "Pilih file gambar yang valid."; return; }
        scene.imageBlob = file;
        window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", { detail: { draftId: scene.draftId, imageBlob: file } }));
        if (scene.imageUrl) URL.revokeObjectURL(scene.imageUrl);
        scene.imageUrl = URL.createObjectURL(file);
        image.src = scene.imageUrl;
        image.hidden = false;
        send.disabled = false;
        status.textContent = "Gambar adegan " + (index + 1) + " siap. File tetap diproses di browser perangkat ini.";
      });
      uploadLabel.append(upload);
      const image = document.createElement("img");
      image.className = "ai-scene-image";
      image.alt = "Gambar adegan " + (index + 1);
      image.hidden = !scene.imageUrl;
      if (scene.imageUrl) image.src = scene.imageUrl;
      const actions = document.createElement("div");
      actions.className = "ai-scene-card-actions";
      const listen = document.createElement("button");
      listen.type = "button";
      listen.textContent = "▶ Dengarkan narasi";
      listen.addEventListener("click", () => speak(scene.narration));
      const send = document.createElement("button");
      send.type = "button";
      send.textContent = "↓ Kirim ke Timeline";
      send.disabled = !scene.imageBlob;
      send.addEventListener("click", () => {
        window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", { detail: {
          draftId: scene.draftId, imageBlob: scene.imageBlob,
          caption: scene.narration || scene.caption, narration: scene.narration, seconds: scene.seconds
        }}));
        status.textContent = "Adegan " + (index + 1) + " dan gambarnya sudah tersinkron ke Studio Produksi.";
      });
      actions.append(listen, send);
      card.append(title, narrationLabel, promptLabel, uploadLabel, actions, image);
      list.append(card);
    });
  }
  splitBtn.addEventListener("click", event => {
    event.preventDefault();
    const script = scriptBox.value.trim();
    if (!script) { status.textContent = "Tempel naskah video terlebih dahulu."; return; }

    // Split locally so scene creation never depends on Gemini availability.
    const lines = script.replace(/\r/g, "\n").split("\n")
      .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/\|/g, " ").trim())
      .filter(line => line && !/^[:\-\s]+$/.test(line) && !/^waktu\s+/i.test(line));
    let units = [];
    for (const line of lines) {
      const parts = line.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [line];
      for (const part of parts) {
        const value = part.trim();
        if (value && !/^(?:storyboard|naskah|voice.?over|daftar shot|caption|judul)\s*:?$/i.test(value)) units.push(value);
      }
    }
    if (!units.length) units = [script];

    const totalChars = units.reduce((sum, value) => sum + value.length, 0);
    const targetCount = Math.max(3, Math.min(8, Math.ceil(totalChars / 190)));
    const groups = [];
    let current = [];
    let currentLength = 0;
    const targetLength = Math.max(1, Math.ceil(totalChars / targetCount));
    for (let index = 0; index < units.length; index++) {
      const unit = units[index];
      const remainingUnits = units.length - index;
      const remainingGroups = targetCount - groups.length;
      if (current.length && currentLength >= targetLength && remainingUnits >= remainingGroups) {
        groups.push(current);
        current = [];
        currentLength = 0;
      }
      current.push(unit);
      currentLength += unit.length;
    }
    if (current.length) groups.push(current);

    while (groups.length < Math.min(3, Math.max(1, units.length))) {
      const last = groups.pop();
      if (!last || last.length < 2) { if (last) groups.push(last); break; }
      const midpoint = Math.ceil(last.length / 2);
      groups.push(last.slice(0, midpoint), last.slice(midpoint));
    }

    drafts = groups.slice(0, 8).map((group, index) => {
      const narrationText = group.join(" ").replace(/\s+/g, " ").trim();
      const visualText = narrationText.length > 150 ? narrationText.slice(0, 147) + "…" : narrationText;
      return {
        draftId: "local-scene-" + Date.now() + "-" + index + "-" + Math.random().toString(36).slice(2, 7),
        narration: narrationText.slice(0, 1200),
        visualPrompt: "Visual yang menggambarkan isi narasi: " + visualText + ". Pertahankan karakter, pakaian, dan gaya visual yang sama pada semua adegan.",
        caption: narrationText.slice(0, 120),
        seconds: Math.max(4, Math.min(12, Math.ceil(narrationText.length / 18))),
        imageBlob: null,
        imageUrl: null
      };
    });

    if (!drafts.length) { status.textContent = "Naskah belum dapat dibagi. Periksa isi naskah lalu coba lagi."; return; }
    draw();

    drafts.forEach(scene => {
      window.dispatchEvent(new CustomEvent("dewasaai:add-production-scene", { detail: {
        draftId: scene.draftId, caption: scene.caption,
        narration: scene.narration, seconds: scene.seconds
      }}));
    });

    // Audio synthesis is best-effort and does not block the visible storyboard.
    const fullNarration = drafts.map((scene, index) =>
      "Adegan " + (index + 1) + ". " + scene.narration
    ).join("\n\n");
    window.dispatchEvent(new CustomEvent("dewasaai:generate-production-audio", { detail: { text: fullNarration } }));

    status.textContent = drafts.length + " adegan berhasil dipecah langsung di perangkat. Narasi dan timeline sudah dibuat; pilih gambar untuk tiap adegan.";
    const sceneStudio = document.querySelector(".ai-scene-studio");
    if (sceneStudio) sceneStudio.scrollIntoView({ behavior: "smooth", block: "start" });
  });
})();


/* Stage 6: real asynchronous Agnes AI text-to-video. No paid fallback. */
(() => {
  const form = document.querySelector("#aiVideoForm");
  if (!form) return;
  const prompt = document.querySelector("#aiVideoPrompt");
  const seconds = document.querySelector("#aiVideoSeconds");
  const ratio = document.querySelector("#aiVideoRatio");
  const photoInput = document.querySelector("#aiVideoPhoto");
  const photoPreview = document.querySelector("#aiVideoPhotoPreview");
  const button = document.querySelector("#aiVideoGenerateBtn");
  let selectedPhoto = null;
  const syncAutomaticVideoDuration = () => {
    if (!seconds) return;
    const length = String(prompt?.value || "").trim().length || 60;
    const estimate = Math.max(4, Math.min(12, Math.ceil(length / 18)));
    const allowed = [4, 5, 6, 8, 10, 12];
    seconds.value = String(allowed.reduce((best, value) =>
      Math.abs(value - estimate) < Math.abs(best - estimate) ? value : best, 4));
  };
  if (seconds) {
    seconds.disabled = true;
    const label = seconds.closest("label");
    if (label?.firstChild) label.firstChild.textContent = "Durasi otomatis ";
    syncAutomaticVideoDuration();
    prompt?.addEventListener("input", syncAutomaticVideoDuration);
  }
  photoInput?.addEventListener("change", () => {
    selectedPhoto = photoInput.files?.[0] || null;
    if (!selectedPhoto) { photoPreview.hidden = true; photoPreview.removeAttribute("src"); return; }
    if (!/^image\/(jpeg|png|webp)$/.test(selectedPhoto.type) || selectedPhoto.size > 4 * 1024 * 1024) {
      status.textContent = "Pilih foto JPG, PNG, atau WebP dengan ukuran maksimal 4 MB.";
      photoInput.value = "";
      selectedPhoto = null;
      photoPreview.hidden = true;
      return;
    }
    photoPreview.src = URL.createObjectURL(selectedPhoto);
    photoPreview.hidden = false;
  });
  const status = document.querySelector("#aiVideoStatus");
  const progress = document.querySelector("#aiVideoProgress");
  const preview = document.querySelector("#aiVideoPreview");
  const download = document.querySelector("#aiVideoDownload");
  let busy = false;

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.error || data.message || "Permintaan video gagal.";
      throw new Error(message + (data.code ? " (" + data.code + ")" : ""));
    }
    return data;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const text = prompt.value.trim();
    if (text.length < 8) { status.textContent = "Deskripsi video terlalu pendek."; return; }
    if (selectedPhoto && selectedPhoto.size > 4 * 1024 * 1024) { status.textContent = "Ukuran foto maksimal 4 MB."; return; }
    busy = true;
    button.disabled = true;
    progress.hidden = false;
    progress.value = 3;
    preview.hidden = true;
    download.hidden = true;
    status.textContent = selectedPhoto ? "Mengirim foto ke Agnes untuk dianimasikan…" : "Mengirim permintaan text-to-video ke Agnes…";
    try {
      let created;
      let fallbackUsed = false;
      let firstFrame = null;
      if (selectedPhoto) {
        firstFrame = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Foto tidak dapat dibaca."));
          reader.readAsDataURL(selectedPhoto);
        });
      }
      try {
        created = await request("/api/video", {
          method: "POST",
          body: JSON.stringify({
            prompt: text,
            seconds: seconds.value,
            aspect_ratio: ratio.value,
            ...(selectedPhoto ? { mode: "img2video", first_frame: firstFrame } : {})
          })
        });
      } catch (submitError) {
        const detail = String(submitError.message || "");
        // Never disguise a still-image zoom as AI body animation.
        if (selectedPhoto) {
          throw new Error("Animasi tubuh AI gagal: " + (detail || "layanan AI menolak permintaan.") + " Tidak dibuat video zoom pengganti. Foto asli tetap berada di perangkat.");
        }
        // With text-only prompts, keep the transparent local text-card fallback.
        status.textContent = "Layanan AI tidak tersedia. Membuat cadangan video teks lokal di DewasaAI…";
        progress.value = 12;
        const fallbackImage = null;
        if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
          throw new Error("Browser belum mendukung cadangan video lokal. Gunakan Chrome terbaru.");
        }
        const canvas = document.createElement("canvas");
        canvas.width = 720;
        canvas.height = 1280;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas lokal tidak tersedia.");
        const stream = canvas.captureStream(24);
        let audioContext = null;
        let audioSource = null;
        const audioInput = document.querySelector("#productionAudio");
        let audioBuffer = null;
        if (audioInput?.files?.[0]) {
          try {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            audioBuffer = await audioContext.decodeAudioData(await audioInput.files[0].arrayBuffer());
            const destination = audioContext.createMediaStreamDestination();
            audioSource = audioContext.createBufferSource();
            audioSource.buffer = audioBuffer;
            audioSource.connect(destination);
            destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
          } catch (audioError) {
            if (audioContext) await audioContext.close().catch(() => {});
            stream.getTracks().forEach(track => track.stop());
            throw new Error("Audio narasi gagal dibaca. Render cadangan dibatalkan agar video tidak bisu: " + (audioError.message || "format audio tidak didukung."));
          }
        }
        const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
          .find(type => MediaRecorder.isTypeSupported(type));
        if (!mimeType) throw new Error("Format video lokal tidak didukung browser ini.");
        const recorder = new MediaRecorder(stream, { mimeType });
        const chunks = [];
        recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        const finished = new Promise((resolve, reject) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
          recorder.onerror = () => reject(new Error("Perekaman cadangan lokal gagal."));
        });
        const durationMs = Math.max(4000, Math.min(300000, audioBuffer?.duration * 1000 || Number(seconds.value || 5) * 1000));
        const startAt = performance.now();
        function drawFallbackFrame(now) {
          const p = Math.min(1, (now - startAt) / durationMs);
          ctx.fillStyle = "#101827";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          if (fallbackImage) {
            const iw = fallbackImage.naturalWidth, ih = fallbackImage.naturalHeight;
            const base = Math.max(canvas.width / iw, canvas.height / ih);
            const zoom = 1 + 0.12 * p;
            const w = iw * base * zoom, h = ih * base * zoom;
            const drift = Math.sin(p * Math.PI * 2) * 20;
            ctx.drawImage(fallbackImage, (canvas.width - w) / 2 + drift, (canvas.height - h) / 2, w, h);
          } else {
            const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
            gradient.addColorStop(0, "#172554");
            gradient.addColorStop(1, "#312e81");
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = "rgba(255,255,255,.12)";
            ctx.beginPath();
            ctx.arc(360 + Math.sin(p * Math.PI * 2) * 90, 420, 210 + 25 * Math.sin(p * Math.PI), 0, Math.PI * 2);
            ctx.fill();
          }
          const caption = text.slice(0, 260);
          ctx.fillStyle = "rgba(0,0,0,.68)";
          ctx.fillRect(36, 930, 648, 280);
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.font = "bold 34px Arial";
          let line = "", y = 1000;
          for (const word of caption.split(/\s+/)) {
            const next = line ? line + " " + word : word;
            if (ctx.measureText(next).width > 580 && line) {
              ctx.fillText(line, 360, y);
              y += 48;
              line = word;
              if (y > 1140) break;
            } else line = next;
          }
          if (line && y <= 1140) ctx.fillText(line, 360, y);
          progress.value = Math.min(98, 12 + Math.round(p * 84));
          if (p < 1) requestAnimationFrame(drawFallbackFrame);
          else setTimeout(() => recorder.stop(), 180);
        }
        recorder.start(250);
        if (audioSource && audioContext) {
          await audioContext.resume();
          audioSource.start(0);
        }
        requestAnimationFrame(drawFallbackFrame);
        const blob = await finished;
        stream.getTracks().forEach(track => track.stop());
        if (audioContext) await audioContext.close().catch(() => {});
        if (!blob.size) throw new Error("Cadangan lokal menghasilkan file kosong.");
        const localUrl = URL.createObjectURL(blob);
        preview.src = localUrl;
        preview.hidden = false;
        download.href = localUrl;
        download.download = "dewasaai-cadangan-lokal.webm";
        download.hidden = false;
        download.textContent = "⬇ Unduh Video Cadangan";
        progress.value = 100;
        status.textContent = "Video cadangan berhasil dibuat di perangkat dan tetap di DewasaAI. " +
          (fallbackImage ? "Foto diberi gerak kamera dan deskripsi menjadi subtitle." : "Deskripsi dibuat menjadi video teks bergerak.") +
          (audioBuffer ? " Audio narasi dari Studio ikut disertakan." : " Belum ada audio narasi yang disertakan.");
        return;
      }
      let videoId = created.project || created.video_id || created.id || created.data?.video_id || created.data?.id;
      let provider = created.provider || "agnes";
      fallbackUsed = provider === "cloudinary";
      if (!videoId) throw new Error("Penyedia video tidak mengembalikan ID tugas.");
      status.textContent = fallbackUsed ? "Cadangan Cloudinary diterima. Sedang membuat gerakan AI…" : "Tugas Agnes diterima. Video sedang dibuat; halaman ini akan memeriksa hasil secara berkala.";
      let completed = false;
      for (let attempt = 0; attempt < 75; attempt++) {
        await wait(8000);
        progress.value = Math.min(95, 5 + Math.round((attempt + 1) / 75 * 90));
        let result;
        try {
          const pollPath = provider === "cloudinary"
            ? "/api/video?video_id=" + encodeURIComponent(videoId) + "&provider=cloudinary"
            : "/api/video?video_id=" + encodeURIComponent(videoId);
          result = await request(pollPath);
          const stateNow = String(result.status || result.data?.status || "").toLowerCase();
          if ((stateNow === "failed" || stateNow === "error" || stateNow === "timeout") && selectedPhoto && provider === "agnes" && !fallbackUsed) {
            throw new Error(result.message || result.error || "Agnes gagal menyelesaikan video.");
          }
        } catch (pollError) {
          if (selectedPhoto && provider === "agnes" && !fallbackUsed) {
            status.textContent = "Agnes gagal melanjutkan animasi. Mencoba Cloudinary sebagai cadangan…";
            const retryData = await request("/api/video", {
              method: "POST",
              body: JSON.stringify({
                prompt: text, mode: "img2video", first_frame: firstFrame,
                seconds: seconds.value, aspect_ratio: ratio.value, force_provider: "cloudinary"
              })
            });
            videoId = retryData.video_id || retryData.id || retryData.job_id;
            if (!videoId) throw new Error("Cloudinary tidak mengembalikan ID tugas.");
            provider = "cloudinary";
            fallbackUsed = true;
            attempt = -1;
            continue;
          }
          throw pollError;
        }
        const state = String(result.movie?.status || result.status || result.data?.status || "").toLowerCase();
        const videoUrl = result.movie?.url || result.url || result.data?.url || result.video_url || result.data?.video_url;
        if ((fallbackUsed ? state === "done" || state === "completed" : state === "completed") || videoUrl) {
          if (!videoUrl) throw new Error("Tugas selesai, tetapi URL video tidak tersedia dari penyedia.");
          preview.src = videoUrl;
          preview.hidden = false;
          download.href = videoUrl;
          download.hidden = false;
          download.textContent = "⬇ Buka / Unduh Video AI";
          progress.value = 100;
          status.textContent = provider === "cloudinary"
            ? "Video gerakan AI dari Cloudinary selesai. Jika unduhan tidak dimulai, buka video lalu gunakan menu browser."
            : "Video AI selesai dibuat. Jika unduhan tidak dimulai, buka video lalu gunakan menu browser.";
          completed = true;
          break;
        }
        if (state === "failed" || state === "error" || state === "timeout") {
          throw new Error(result.message || result.error || "Pembuatan video gagal di penyedia.");
        }
        status.textContent = (provider === "cloudinary" ? "Cloudinary" : "Agnes") + " masih memproses video (" + (attempt + 1) + "/75). Status: " + (state || "menunggu") + ".";
      }
      if (!completed) status.textContent = "Video belum selesai dalam 10 menit. ID tugas: " + videoId + ". Coba periksa kembali nanti.";
    } catch (error) {
      status.textContent = "Gagal membuat video: " + (error.message || "Periksa konfigurasi Agnes dan kuota gratis.");
    } finally {
      busy = false;
      button.disabled = false;
    }
  });
})();
