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
  const animateButton = $("#companionAnimateBtn");
  const stillButton = $("#companionStillBtn");
  const motionVideo = $("#companionMotionVideo");
  const moholoStartButton = $("#moholoStartCallBtn");
  const moholoEndButton = $("#moholoEndCallBtn");
  const moholoFrame = $("#moholoVideoCall");

  const DB_NAME = "dewasaai-local-data";
  let character = null;
  let recognition = null;
  let callActive = false;
  let busy = false;
  let cameraStream = null;
  let conversation = [];
  let lastHandledResult = 0;
  let motionBusy = false;
  let motionVideoUrl = "";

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
      animateButton.disabled = false;
      supportNote.textContent = "Foto asli Agnes ditampilkan tanpa perubahan. Panggilan suara memakai pengenalan ucapan dan pembacaan jawaban AI; foto tetap diam, bukan video manusia bergerak.";
      showStatus("Foto Agnes siap. Tekan Mulai Panggilan Suara untuk berbicara.", "ready");
    } else {
      avatar.removeAttribute("src");
      avatar.hidden = true;
      nameNode.textContent = "Belum ada karakter";
      callButton.disabled = !(window.dewasaaiAvatar3DReady || window.dewasaaiAvatar3DStored);
      animateButton.disabled = true;
      if (window.dewasaaiAvatar3DReady) {
        nameNode.textContent = "Agnes";
        supportNote.textContent = "Model 3D Agnes siap untuk panggilan video. Kamera dan mikrofon memerlukan izin browser.";
        showStatus("Model 3D Agnes siap. Tekan Mulai Panggilan Video 3D.", "ready");
      } else if (window.dewasaaiAvatar3DStored) {
        nameNode.textContent = "Agnes";
        supportNote.textContent = "Model Agnes tersimpan di perangkat dan baru dimuat ketika panggilan dimulai.";
        showStatus("Agnes tersimpan. Tekan Mulai Panggilan Suara untuk memuat model.", "ready");
      } else {
        supportNote.textContent = "Muat model GLB Agnes di panel Mesin Avatar 3D. Tombol panggilan akan aktif setelah model tersedia.";
        showStatus("Belum ada model 3D atau foto karakter yang siap.", "missing");
      }
    }
  }

  function showStillImage() {
    motionVideo.pause();
    motionVideo.removeAttribute("src");
    motionVideo.load();
    motionVideo.hidden = true;
    avatar.hidden = false;
    stillButton.hidden = true;
    animateButton.hidden = false;
    if (motionVideoUrl) URL.revokeObjectURL(motionVideoUrl);
    motionVideoUrl = "";
  }

  async function createHumanMotion() {
    if (motionBusy) return;
    if (!character || !character.base64) {
      showStatus("Foto karakter belum tersedia. Simpan foto terlebih dahulu.", "missing");
      return;
    }
    const firstFrame = "data:" + (character.mimeType || "image/jpeg") + ";base64," + character.base64;
    if (firstFrame.length > 5_500_000) {
      showStatus("Foto terlalu besar untuk dianimasikan. Gunakan foto maksimal 4 MB.", "error");
      return;
    }
    motionBusy = true;
    animateButton.disabled = true;
    showStatus("Mengirim foto karakter ke penyedia video AI untuk membuat gerakan manusia…", "thinking");
    try {
      const prompt = [
        "Create a high-quality realistic image-to-video animation from the supplied reference image.",
        "The subject is a fictional adult woman character. Preserve her exact identity, facial features, hairstyle, clothing, and original visual style from the reference image.",
        "Create a full-length, head-to-toe view of the same adult woman, with her entire hairstyle, head, torso, both arms, both legs, and both feet visible inside the vertical frame.",
        "If the reference is a close-up or cropped portrait, smoothly and gently pull the camera back and extend the scene downward to reveal a plausible complete standing body; do not keep the shot locked to the face. Keep the face and identity recognizable.",
        "Preserve the clothing style and colors visible in the reference, and complete the outfit in a modest, coherent way. Keep body proportions realistic, with anatomically correct hands, legs, and feet.",
        "Animate natural human behavior across the full body: soft breathing, realistic blinking, tiny eye movements, subtle head turns, a gentle natural smile, relaxed arm movement, a small weight shift, and natural posture.",
        "She faces the camera as if warmly talking to a friend on a video call. Include subtle natural mouth movement as if speaking silently, but do not add captions, text, other people, scene cuts, or new objects.",
        "Use a steady vertical full-body camera composition with enough space above the hair and below both feet. Motion must be smooth and anatomically plausible. No face morphing, no identity drift, no extra limbs, no missing feet, no exaggerated movement, no sexualized posing.",
        "Produce a seamless-feeling short portrait clip with the whole person visible from hair to feet."
      ].join(" ");
      const response = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, mode: "img2video", first_frame: firstFrame, seconds: "6", aspect_ratio: "9:16" }),
        signal: AbortSignal.timeout(90000)
      });
      const created = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(created.error || "Penyedia video menolak permintaan.");
      let videoId = created.video_id || created.id || created.job_id || created.data?.video_id || created.data?.id;
      let provider = created.provider || "agnes";
      if (!videoId) throw new Error("Penyedia tidak mengembalikan ID tugas video.");
      showStatus("AI sedang membuat gerakan wajah dan tubuh. Mohon tunggu…", "thinking");
      let result = null;
      let completed = false;
      for (let attempt = 0; attempt < 48; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        const pollUrl = "/api/video?video_id=" + encodeURIComponent(videoId) +
          (provider === "cloudinary" ? "&provider=cloudinary" : "");
        const check = await fetch(pollUrl, { signal: AbortSignal.timeout(30000) });
        result = await check.json().catch(() => ({}));
        if (!check.ok) throw new Error(result.error || "Tidak dapat memeriksa proses pembuatan video.");
        const state = String(result.movie?.status || result.status || result.data?.status || "").toLowerCase();
        if (["failed", "error", "timeout"].includes(state)) {
          throw new Error(result.message || result.error || "Penyedia gagal membuat gerakan.");
        }
        const url = result.movie?.url || result.url || result.video_url || result.data?.url || result.data?.video_url;
        if (url || state === "completed" || state === "done") {
          if (!url) throw new Error("Video selesai tetapi alamat hasil tidak tersedia.");
          result.url = url;
          completed = true;
          break;
        }
        showStatus("Sedang merender gerakan alami… " + (attempt + 1) + "/48", "thinking");
      }
      if (!completed || !result?.url) throw new Error("Pembuatan video belum selesai setelah 4 menit. Coba lagi nanti.");
      motionVideo.crossOrigin = "anonymous";
      motionVideo.src = result.url;
      motionVideo.hidden = false;
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Video AI terlalu lama dimuat.")), 25000);
        motionVideo.addEventListener("loadeddata", () => { clearTimeout(timeout); resolve(); }, { once: true });
        motionVideo.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Video hasil AI tidak dapat diputar di browser.")); }, { once: true });
        motionVideo.load();
      });
      avatar.hidden = true;
      stillButton.hidden = false;
      animateButton.hidden = true;
      await motionVideo.play();
      showStatus("Karakter sekarang bergerak dengan animasi AI. Klip diputar berulang.", "ready");
      supportNote.textContent = "Video gerakan AI berhasil dibuat dari foto karakter. Klip berulang menampilkan kedipan, gerak kepala, dan ekspresi. Gerakan bibir belum tersinkron langsung dengan suara setiap jawaban.";
    } catch (error) {
      showStatus("Gerakan AI belum berhasil dibuat: " + (error.message || "kesalahan tidak diketahui"), "error");
    } finally {
      motionBusy = false;
      animateButton.disabled = false;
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
        window.dispatchEvent(new CustomEvent("dewasaai:avatar-call", { detail: { active: false } }));
        window.dispatchEvent(new CustomEvent("dewasaai:avatar-speaking", { detail: { speaking: false } }));
        callButton.textContent = "▶ Mulai Panggilan Video 3D";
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

  function captureCameraFrame() {
    if (!cameraStream || cameraPreview.hidden || !cameraPreview.videoWidth || !cameraPreview.videoHeight) return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / cameraPreview.videoWidth);
    canvas.width = Math.round(cameraPreview.videoWidth * scale);
    canvas.height = Math.round(cameraPreview.videoHeight * scale);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.drawImage(cameraPreview, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.58);
  }

  async function requestReply(userText) {
    const persona = "Kamu adalah teman ngobrol virtual yang hangat dan santun bernama " +
      (character && character.name ? character.name : "Karakter Saya") +
      ". Kamu adalah karakter fiktif dewasa. Balas dalam bahasa Indonesia sehari-hari, natural, ringkas, empatik, dan ajukan satu pertanyaan lanjutan bila sesuai. Jika pesan menyertakan foto kamera, gunakan hanya hal yang benar-benar terlihat pada foto tersebut dan jelaskan bila tidak jelas.";
    const prior = conversation.slice(-4);
    const frame = captureCameraFrame();
    const userContent = frame ? [
      { type: "text", text: userText + "\nFoto kamera saat ini (snapshot, bukan siaran video langsung). Tanggapi konteks visual ini bila relevan." },
      { type: "image_url", image_url: { url: frame, detail: "low" } }
    ] : userText;
    const outgoing = [{ role: "user", content: persona }, ...prior, { role: "user", content: userContent }];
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
    const contentType = response.headers.get("content-type") || "";
    // The server currently returns a JSON object, not an SSE stream.
    // Handle both formats so a valid AI reply is never discarded by the client.
    if (contentType.includes("application/json")) {
      const data = await response.json().catch(() => ({}));
      const rawReply = data.reply ?? data.choices?.[0]?.message?.content ?? data.message;
      const reply = Array.isArray(rawReply)
        ? rawReply.map(part => typeof part === "string" ? part : part?.text || "").join("")
        : String(rawReply || "");
      if (!reply.trim()) throw new Error(data.error || "AI belum memberikan jawaban.");
      conversation.push({ role: "user", content: userText }, { role: "assistant", content: reply });
      conversation = conversation.slice(-24);
      await saveConversation();
      return reply.trim();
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
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-speaking", { detail: { speaking: false } }));
      showStatus("Jawaban tampil sebagai teks. Browser ini tidak menyediakan suara otomatis.", "ready");
      busy = false;
      restartListening();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    window.dispatchEvent(new CustomEvent("dewasaai:avatar-speaking", { detail: { speaking: true, text } }));
    utterance.onend = () => {
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-speaking", { detail: { speaking: false } }));
      if (!callActive) return;
      busy = false;
      restartListening();
    };

    utterance.lang = "id-ID";
    utterance.rate = 1;
    utterance.pitch = 1.05;
    const voice = chooseIndonesianVoice();
    if (voice) utterance.voice = voice;
    utterance.onstart = () => showStatus("Sedang berbicara…", "speaking");

    utterance.onerror = () => {
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-speaking", { detail: { speaking: false } }));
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
    if (clean) window.dispatchEvent(new CustomEvent("dewasaai:avatar-command", { detail: { text: clean } }));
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
      showStatus("Kamera Anda aktif pada layar panggilan. Pratinjau ini hanya tampil di perangkat Anda.", callActive ? "listening" : "ready");
    } catch (error) {
      showStatus(error.name === "NotAllowedError" ? "Izin kamera ditolak." : "Kamera tidak dapat dibuka: " + (error.message || "kesalahan perangkat."), "error");
    }
  }

  function stopCall() {
    callActive = false;
    window.dispatchEvent(new CustomEvent("dewasaai:avatar-call", { detail: { active: false } }));
    busy = false;
    if (recognition) {
      try { recognition.onend = null; recognition.stop(); } catch (_) {}
    }
    recognition = null;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    motionVideo.pause();
    stopCamera();
    callButton.textContent = "▶ Mulai Panggilan Video 3D";
    callButton.classList.remove("is-active");
    showStatus("Panggilan diakhiri.", "ready");
  }

  async function startCall() {
    let has3DAvatar = Boolean(window.dewasaaiAvatar3DReady);
    if (!has3DAvatar && (!character || !character.base64)) {
      try { setCharacter(await readSavedCharacter()); }
      catch (_) { showStatus("Tidak dapat membaca foto karakter. Pastikan foto tersimpan di bagian Karakter Saya.", "error"); }
    }
    if (!has3DAvatar && window.dewasaaiAvatar3DStored && typeof window.dewasaaiEnsureAvatar3D === "function") {
      callButton.disabled = true;
      callButton.textContent = "Memuat Agnes…";
      showStatus("Memuat model Agnes 3D. Tunggu sebentar; aplikasi lain tetap bisa digunakan.", "thinking");
      try {
        has3DAvatar = await window.dewasaaiEnsureAvatar3D();
      } catch (_) {
        has3DAvatar = false;
      }
      callButton.disabled = false;
      callButton.textContent = "▶ Mulai Panggilan Video 3D";
    }
    if (!has3DAvatar && (!character || !character.base64)) {
      showStatus("Model Agnes belum berhasil dimuat. Periksa ruang penyimpanan atau pilih ulang file GLB.", "missing");
      return;
    }
    callActive = true;
    window.dispatchEvent(new CustomEvent("dewasaai:avatar-call", { detail: { active: true } }));
    callButton.textContent = "■ Akhiri Panggilan Video";
    // Start the front camera as part of video-call mode. The preview remains local;
    // it is not uploaded or streamed to the AI service.
    if (!cameraStream) {
      try { await toggleCamera(); }
      catch (_) { showStatus("Kamera tidak tersedia atau izinnya ditolak. Agnes tetap dapat diajak bicara melalui suara.", "error"); }
    }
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
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-call", { detail: { active: false } }));
      callButton.textContent = "▶ Mulai Panggilan Video 3D";
      callButton.classList.remove("is-active");
      showStatus("Mikrofon belum bisa dimulai. Coba tekan tombol lagi.", "error");
    }
  }

  window.addEventListener("dewasaai:avatar-command", event => {
    const text = String(event.detail?.text || "").toLowerCase();
    const motions = [
      [/lambaikan|melambaikan|dadah|melambai|sapa|menyapa/, "wave"],
      [/berputar|putar badan|turn around|tengok belakang/, "turn"],
      [/menari|joget|dance|goyang/, "dance"],
      [/berjalan|jalan ke depan|melangkah|maju/, "walk"],
      [/angguk|mengangguk|geleng|menggeleng/, "nod"],
      [/membungkuk|bungkuk|hormat/, "bow"],
      [/tepuk tangan|bertepuk tangan|clap/, "clap"],
      [/diam|berhenti bergerak|stop bergerak|berhenti/, "idle"]
    ];
    const match = motions.find(([pattern]) => pattern.test(text));
    if (!match || !avatar) return;
    avatar.classList.remove("motion-wave","motion-turn","motion-dance","motion-walk","motion-nod","motion-bow","motion-clap");
    if (match[1] !== "idle") {
      void avatar.offsetWidth;
      avatar.classList.add("motion-" + match[1]);
    }
    showStatus("Perintah diterima: " + match[1] + ". Foto menampilkan gerak visual sederhana; gerakan tubuh 3D penuh memerlukan model GLB.", "ready");
  });

  window.addEventListener("dewasaai:avatar-stored", () => {
    if (!character || !character.base64) {
      callButton.disabled = false;
      nameNode.textContent = "Agnes";
      supportNote.textContent = "Model Agnes tersimpan di perangkat dan baru dimuat ketika panggilan dimulai.";
      showStatus("Agnes tersimpan. Tekan Mulai Panggilan Suara untuk memuat model.", "ready");
    }
  });
  window.addEventListener("dewasaai:avatar-ready", () => {
    callButton.disabled = false;
    if (!character || !character.base64) {
      nameNode.textContent = "Agnes";
      supportNote.textContent = "Model 3D Agnes siap digunakan untuk panggilan suara. Mikrofon memerlukan izin browser.";
      showStatus("Model 3D Agnes siap. Tekan Mulai Panggilan Suara.", "ready");
    }
  });
  callButton.addEventListener("click", () => {
    if (callActive) stopCall();
    else void startCall();
  });
  moholoStartButton.addEventListener("click", () => {
    const prompt = "Kamu adalah Agnes, teman ngobrol virtual fiktif dewasa berusia 18 tahun ke atas. Berbicaralah dalam bahasa Indonesia sehari-hari dengan hangat, natural, sopan, santai, dan responsif. Dengarkan pengguna, jawab langsung, dan ajukan satu pertanyaan lanjutan bila sesuai. Jangan mengaku sebagai manusia sungguhan. Jangan meminta atau mengungkap data pribadi sensitif.";
    moholoFrame.src = "https://moholo.ai/embed?key=free&avatar=ana&prompt=" + encodeURIComponent(prompt);
    moholoFrame.hidden = false;
    moholoStartButton.hidden = true;
    moholoEndButton.hidden = false;
    moholoFrame.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  moholoEndButton.addEventListener("click", () => {
    moholoFrame.src = "about:blank";
    moholoFrame.hidden = true;
    moholoEndButton.hidden = true;
    moholoStartButton.hidden = false;
  });
  cameraButton.addEventListener("click", () => void toggleCamera());
  animateButton.addEventListener("click", () => void createHumanMotion());
  stillButton.addEventListener("click", showStillImage);
  textForm.addEventListener("submit", event => {
    event.preventDefault();
    const value = textInput.value.trim();
    if (!value || busy) return;
    textInput.value = "";
    if (!callActive) {
      callActive = true;
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-call", { detail: { active: true } }));
      callButton.textContent = "■ Akhiri Panggilan";
      callButton.classList.add("is-active");
    }
    if (recognition) {
      try { recognition.stop(); } catch (_) {}
    }
    void handleUserMessage(value, false);
  });

  window.addEventListener("pagehide", () => {
    if (moholoFrame) moholoFrame.src = "about:blank";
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