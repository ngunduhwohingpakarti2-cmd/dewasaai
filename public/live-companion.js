(() => {
  "use strict";

  const root = document.querySelector("#companionStudio");
  if (!root) return;

  const $ = (selector) => root.querySelector(selector);
  const avatar = $("#companionAvatar");
  const nameNode = $("#companionName");
  const status = $("#companionStatus");
  const screen = $(".companion-screen");
  const callButton = $("#companionCallBtn");
  const cameraButton = $("#companionCameraBtn");
  const cameraPreview = $("#companionCameraPreview");
  const transcript = $("#companionTranscript");
  const textForm = $("#companionTextForm");
  const textInput = $("#companionTextInput");
  const textSend = $("#companionTextSend");
  const supportNote = $("#companionSupportNote");

  const DB_NAME = "dewasaai-local-data";
  let character = null;
  let recognition = null;
  let callActive = false;
  let busy = false;
  let cameraStream = null;
  let conversation = [];
  let lastHandledResult = 0;

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("Penyimpanan browser tidak tersedia."));
      const request = indexedDB.open(DB_NAME, 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("characters")) request.result.createObjectStore("characters");
        if (!request.result.objectStoreNames.contains("chat")) request.result.createObjectStore("chat");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Tidak dapat membuka penyimpanan karakter."));
    });
  }

  async function readSavedCharacter() {
    const db = await openDb();
    try {
      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction("characters", "readonly");
        const request = tx.objectStore("characters").get("primary");
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error("Foto karakter tidak dapat dibaca."));
      });
      if (record && record.base64) return record;
    } finally {
      db.close();
    }
    try {
      const legacy = JSON.parse(localStorage.getItem("dewasaai-character") || "null");
      if (legacy && legacy.base64) return legacy;
    } catch (_) {}
    return null;
  }

  async function loadConversation() {
    try {
      const db = await openDb();
      try {
        conversation = await new Promise((resolve, reject) => {
          const tx = db.transaction("chat", "readonly");
          const request = tx.objectStore("chat").get("companion");
          request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    } catch (_) {
      conversation = [];
    }
  }

  async function saveConversation() {
    try {
      const db = await openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction("chat", "readwrite");
          tx.objectStore("chat").put(conversation.slice(-24), "companion");
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch (error) {
      console.warn("Riwayat teman ngobrol belum tersimpan.", error);
    }
  }

  function showStatus(message, mode) {
    status.textContent = message;
    root.dataset.state = mode || "idle";
    if (screen) screen.dataset.state = mode || "idle";
  }

  function setCharacter(record) {
    character = record;
    if (record && record.base64) {
      avatar.src = "data:" + (record.mimeType || "image/jpeg") + ";base64," + record.base64;
      avatar.alt = "Foto karakter fiktif " + (record.name || "Karakter Saya");
      avatar.hidden = false;
      nameNode.textContent = record.name || "Karakter Saya";
      callButton.disabled = false;
      supportNote.textContent = "Menggunakan foto karakter yang sudah tersimpan di DewasaAI. Foto tetap di browser dan tidak dikirim ke server. Foto belum memiliki lip-sync AI; animasi visual ringan dan indikator suara tampil saat karakter berbicara.";
      showStatus("Karakter siap diajak ngobrol.", "ready");
    } else {
      avatar.removeAttribute("src");
      avatar.hidden = true;
      nameNode.textContent = "Belum ada karakter";
      callButton.disabled = true;
      supportNote.textContent = "Simpan foto terlebih dahulu melalui bagian Karakter Saya di atas. Setelah itu muat ulang bagian ini.";
      showStatus("Belum ada foto karakter tersimpan di browser ini.", "missing");
    }
  }

  function createRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return null;
    const instance = new Recognition();
    instance.lang = "id-ID";
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    instance.onstart = () => {
      if (callActive && !busy) showStatus("Mendengarkan… silakan bicara.", "listening");
    };

    instance.onresult = (event) => {
      let finalText = "";
      for (let i = Math.max(event.resultIndex, lastHandledResult); i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal && result[0] && result[0].transcript) finalText += result[0].transcript + " ";
      }
      lastHandledResult = event.results.length;
      finalText = finalText.trim();
      if (finalText && callActive && !busy) {
        try { instance.stop(); } catch (_) {}
        void handleUserMessage(finalText, true);
      }
    };

    instance.onerror = (event) => {
      if (!callActive) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        showStatus("Izin mikrofon belum diberikan. Izinkan mikrofon di browser lalu tekan Mulai Panggilan lagi.", "error");
        callActive = false;
        callButton.textContent = "▶ Mulai Panggilan";
        callButton.classList.remove("is-active");
        return;
      }
      if (event.error !== "no-speech" && event.error !== "aborted") {
        showStatus("Mikrofon mengalami kendala: " + event.error + ". Anda masih bisa mengetik.", "error");
      }
    };

    instance.onend = () => {
      if (callActive && !busy) {
        window.setTimeout(() => {
          if (!callActive || busy) return;
          try { instance.start(); } catch (_) {}
        }, 350);
      }
    };
    return instance;
  }

  function extractTextFromStreamLine(line, state) {
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const packet = JSON.parse(payload);
      const piece = packet.choices && packet.choices[0] && packet.choices[0].delta && packet.choices[0].delta.content;
      if (typeof piece === "string") state.reply += piece;
      else if (Array.isArray(piece)) state.reply += piece.map(part => part && part.text || "").join("");
    } catch (_) {}
  }

  async function requestReply(userText) {
    const persona = "Kamu adalah teman ngobrol virtual yang hangat dan santun bernama " +
      (character && character.name ? character.name : "Karakter Saya") +
      ". Kamu adalah karakter fiktif dewasa. Balas dalam bahasa Indonesia sehari-hari, natural, ringkas, empatik, dan ajukan satu pertanyaan lanjutan bila sesuai. Jangan mengaku sebagai manusia sungguhan atau menyatakan bisa melihat/mendengar di luar input yang diberikan.";
    const prior = conversation.slice(-4);
    const outgoing = [{ role: "user", content: persona }, ...prior, { role: "user", content: userText }];
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: outgoing }),
      signal: AbortSignal.timeout(65000)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Layanan percakapan tidak merespons.");
    }
    if (!response.body) throw new Error("Browser tidak mendukung aliran jawaban.");

    const state = { reply: "" };
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      buffer += decoder.decode(result.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      lines.forEach(line => extractTextFromStreamLine(line, state));
    }
    buffer += decoder.decode();
    if (buffer) extractTextFromStreamLine(buffer, state);
    if (!state.reply.trim()) throw new Error("AI belum memberikan jawaban.");
    conversation.push({ role: "user", content: userText }, { role: "assistant", content: state.reply });
    conversation = conversation.slice(-24);
    await saveConversation();
    return state.reply.trim();
  }

  function chooseIndonesianVoice() {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    return voices.find(voice => /^id(-|_)/i.test(voice.lang) && /female|wanita|google/i.test(voice.name)) ||
      voices.find(voice => /^id(-|_)/i.test(voice.lang)) || null;
  }

  function speak(text) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      showStatus("Jawaban tampil sebagai teks. Browser ini tidak menyediakan suara otomatis.", "ready");
      busy = false;
      restartListening();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "id-ID";
    utterance.rate = 1;
    utterance.pitch = 1.05;
    const voice = chooseIndonesianVoice();
    if (voice) utterance.voice = voice;
    utterance.onstart = () => showStatus("Sedang berbicara…", "speaking");
    utterance.onend = () => {
      if (!callActive) return;
      busy = false;
      restartListening();
    };
    utterance.onerror = () => {
      if (!callActive) return;
      busy = false;
      showStatus("Suara otomatis gagal diputar. Jawaban tetap tampil sebagai teks.", "ready");
      restartListening();
    };
    window.speechSynthesis.speak(utterance);
  }

  function restartListening() {
    if (!callActive || busy || !recognition) return;
    lastHandledResult = 0;
    try { recognition.start(); } catch (_) {}
  }

  function addTranscript(role, text) {
    const item = document.createElement("div");
    item.className = "companion-line " + role;
    const label = document.createElement("b");
    label.textContent = role === "user" ? "Anda" : (character && character.name || "Karakter");
    const body = document.createElement("span");
    body.textContent = text;
    item.append(label, body);
    transcript.append(item);
    transcript.scrollTop = transcript.scrollHeight;
  }

  async function handleUserMessage(text, fromVoice) {
    const clean = String(text || "").trim();
    if (!clean || busy) return;
    busy = true;
    textSend.disabled = true;
    showStatus(fromVoice ? "Mendengar pesan Anda…" : "Sedang menyiapkan jawaban…", "thinking");
    addTranscript("user", clean);
    try {
      const reply = await requestReply(clean);
      addTranscript("assistant", reply);
      speak(reply);
    } catch (error) {
      addTranscript("assistant", "Maaf, koneksi AI sedang bermasalah: " + (error.message || "coba lagi."));
      showStatus("Koneksi AI gagal. Periksa status mesin AI lalu coba lagi.", "error");
      busy = false;
      restartListening();
    } finally {
      textSend.disabled = false;
    }
  }

  function stopCamera() {
    if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
    cameraPreview.srcObject = null;
    cameraPreview.hidden = true;
    cameraButton.textContent = "▣ Tampilkan Kamera Saya";
  }

  async function toggleCamera() {
    if (cameraStream) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showStatus("Kamera tidak didukung browser ini.", "error");
      return;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      cameraPreview.srcObject = cameraStream;
      cameraPreview.hidden = false;
      await cameraPreview.play().catch(() => {});
      cameraButton.textContent = "Sembunyikan Kamera Saya";
      showStatus("Kamera lokal aktif. Video Anda tidak dikirim ke server.", callActive ? "listening" : "ready");
    } catch (error) {
      showStatus(error.name === "NotAllowedError" ? "Izin kamera ditolak." : "Kamera tidak dapat dibuka: " + (error.message || "kesalahan perangkat."), "error");
    }
  }

  function stopCall() {
    callActive = false;
    busy = false;
    if (recognition) {
      try { recognition.onend = null; recognition.stop(); } catch (_) {}
    }
    recognition = null;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    stopCamera();
    callButton.textContent = "▶ Mulai Panggilan";
    callButton.classList.remove("is-active");
    showStatus("Panggilan diakhiri.", "ready");
  }

  async function startCall() {
    if (!character || !character.base64) {
      try { setCharacter(await readSavedCharacter()); }
      catch (_) { showStatus("Tidak dapat membaca foto karakter. Pastikan foto tersimpan di bagian Karakter Saya.", "error"); }
    }
    if (!character || !character.base64) {
      showStatus("Simpan foto karakter terlebih dahulu di bagian Karakter Saya.", "missing");
      return;
    }
    callActive = true;
    callButton.textContent = "■ Akhiri Panggilan";
    callButton.classList.add("is-active");
    if (!("SpeechRecognition" in window) && !("webkitSpeechRecognition" in window)) {
      showStatus("Mode suara otomatis tidak didukung browser ini. Gunakan kolom teks di bawah; jawaban tetap dapat dibacakan jika suara tersedia.", "ready");
      return;
    }
    recognition = createRecognition();
    try {
      recognition.start();
      showStatus("Mengaktifkan mikrofon… izinkan akses jika diminta.", "listening");
    } catch (error) {
      callActive = false;
      callButton.textContent = "▶ Mulai Panggilan";
      callButton.classList.remove("is-active");
      showStatus("Mikrofon belum bisa dimulai. Coba tekan tombol lagi.", "error");
    }
  }

  callButton.addEventListener("click", () => {
    if (callActive) stopCall();
    else void startCall();
  });
  cameraButton.addEventListener("click", () => void toggleCamera());
  textForm.addEventListener("submit", event => {
    event.preventDefault();
    const value = textInput.value.trim();
    if (!value || busy) return;
    textInput.value = "";
    if (!callActive) {
      callActive = true;
      callButton.textContent = "■ Akhiri Panggilan";
      callButton.classList.add("is-active");
    }
    if (recognition) {
      try { recognition.stop(); } catch (_) {}
    }
    void handleUserMessage(value, false);
  });

  window.addEventListener("pagehide", () => {
    callActive = false;
    if (recognition) { try { recognition.stop(); } catch (_) {} }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    stopCamera();
  });

  void (async () => {
    await loadConversation();
    try {
      setCharacter(await readSavedCharacter());
    } catch (_) {
      showStatus("Penyimpanan karakter tidak dapat dibaca.", "error");
    }
    if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
      supportNote.textContent += " Dikte suara otomatis memerlukan Chrome Android/desktop yang mendukung Web Speech; mode teks tetap tersedia.";
    }
  })();
})();