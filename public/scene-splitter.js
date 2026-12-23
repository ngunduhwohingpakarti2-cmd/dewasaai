/* DewasaAI standalone local scene splitter.
   Runs independently of the main app bundle and never calls an AI service. */
(() => {
  const init = () => {
    const input = document.getElementById("sceneScript");
    const button = document.getElementById("splitScriptBtn");
    const status = document.getElementById("aiSceneStatus");
    const list = document.getElementById("aiSceneList");
    if (!input || !button || !status || !list || button.dataset.localSplitterReady) return;
    button.dataset.localSplitterReady = "1";

    const splitText = text => {
      const normalized = String(text || "").replace(/\r/g, "\n").trim();
      const lines = normalized.split(/\n+/).map(x => x.trim()).filter(Boolean);
      const units = [];
      let activeSpeaker = "Narator";
      for (const raw of lines) {
        const line = raw.replace(/^\s*(?:(?:adegan|scene)\s*\d+\s*[:.)-]?|[-*•]|\d+[.)])\s*/i, "").trim();
        if (!line || /^(?:storyboard|naskah|voice.?over|daftar shot|caption|judul)\s*:?$/i.test(line)) continue;
        const match = line.match(/^(anak|bocah|putra|putri|ibu|mama|bunda|ayah|bapak|narator)\s*:\s*(.*)$/i);
        if (match) {
          activeSpeaker = /^(anak|bocah|putra|putri)$/i.test(match[1]) ? "Anak" :
            /^(ibu|mama|bunda)$/i.test(match[1]) ? "Ibu" :
            /^(ayah|bapak)$/i.test(match[1]) ? "Ayah" : "Narator";
          if (!match[2]) continue;
          const content = match[2];
          const sentences = content.match(/[^.!?]+(?:[.!?]+|$)/g) || [content];
          sentences.forEach(value => units.push({speaker:activeSpeaker,text:value.trim()}));
        } else {
          const sentences = line.match(/[^.!?]+(?:[.!?]+|$)/g) || [line];
          sentences.forEach(value => units.push({speaker:activeSpeaker,text:value.trim()}));
        }
      }
      if (!units.length) units.push({speaker:"Narator",text:normalized});
      const groups = [];
      let current = null;
      for (const unit of units) {
        const candidate = current && current.speaker === unit.speaker ? current.text + " " + unit.text : unit.text;
        if (current && (current.speaker !== unit.speaker || candidate.length > 260) && groups.length < 7) {
          groups.push(current);
          current = {speaker:unit.speaker,text:unit.text};
        } else if (!current || current.speaker !== unit.speaker) current = {speaker:unit.speaker,text:unit.text};
        else current.text = candidate;
      }
      if (current) groups.push(current);
      return groups.filter(item => item.text);
    };

    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const source = input.value.trim();
      if (!source) {
        status.textContent = "Tempel naskah video terlebih dahulu.";
        input.focus();
        return;
      }
      const scenes = splitText(source);
      if (!scenes.length) {
        status.textContent = "Naskah belum dapat dibagi. Periksa kembali teksnya.";
        return;
      }
      list.replaceChildren();
      const sceneData = scenes.map((part, index) => ({
        draftId: "browser-scene-" + Date.now() + "-" + index,
        speaker: part.speaker,
        narration: part.text.slice(0, 1200),
        caption: part.text.slice(0, 120),
        seconds: Math.max(4, Math.min(12, Math.ceil(part.text.length / 18))),
        imageBlob: null,
        imageUrl: null
      }));
      sceneData.forEach((scene, index) => {
        const card = document.createElement("article");
        card.className = "ai-scene-card";
        const heading = document.createElement("b");
        heading.textContent = "Adegan " + (index + 1) + " · " + scene.speaker;
        const narrationLabel = document.createElement("label");
        narrationLabel.textContent = "Narasi / dialog";
        const narration = document.createElement("textarea");
        narration.rows = 3;
        narration.value = scene.narration;
        narration.addEventListener("input", () => {
          scene.narration = narration.value;
          scene.caption = narration.value.slice(0, 120);
          window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", {detail:{draftId:scene.draftId,narration:scene.narration,caption:scene.caption,speaker:scene.speaker}}));
        });
        narrationLabel.append(narration);
        const promptLabel = document.createElement("label");
        promptLabel.textContent = "Panduan gambar";
        const prompt = document.createElement("textarea");
        prompt.rows = 2;
        prompt.value = "Visual: " + scene.narration.slice(0, 180) + ". Jaga karakter dan gaya visual tetap konsisten.";
        promptLabel.append(prompt);
        const uploadLabel = document.createElement("label");
        uploadLabel.className = "scene-image-upload";
        uploadLabel.textContent = "Pilih gambar untuk adegan ini";
        const upload = document.createElement("input");
        upload.type = "file";
        upload.accept = "image/*";
        const image = document.createElement("img");
        image.className = "ai-scene-image";
        image.alt = "Gambar adegan " + (index + 1);
        image.hidden = true;
        const actions = document.createElement("div");
        actions.className = "ai-scene-card-actions";
        const listen = document.createElement("button");
        listen.type = "button";
        listen.textContent = "▶ Dengarkan narasi AI";
        const listenFeedback = document.createElement("small");
        listenFeedback.className = "creator-status";
        listenFeedback.setAttribute("role", "status");
        listenFeedback.setAttribute("aria-live", "polite");
        listenFeedback.textContent = "Siap membuat audio AI.";
        listen.addEventListener("click", async () => {
          const narrationText = String(scene.narration || "").trim();
          if (!narrationText) { status.textContent = "Narasi adegan ini masih kosong."; return; }
          if (listen.dataset.loading === "true") return;
          if (window.dewasaaiPreviewAudio) {
            window.dewasaaiPreviewAudio.pause();
            window.dewasaaiPreviewAudio = null;
          }
          listen.dataset.loading = "true";
          listen.disabled = true;
          listen.textContent = "⏳ Membuat suara AI…";
          listenFeedback.textContent = "Menghubungi layanan suara AI…";
          status.textContent = "Menghubungi layanan suara AI…";
          let previewUrl = "";
          try {
            const response = await fetch("/api/tts", {
              method: "POST",
              headers: {"Content-Type":"application/json"},
              body: JSON.stringify({
                segments: [{text:narrationText, speaker:scene.speaker}],
                adultVoice: "Kore"
              }),
              signal: AbortSignal.timeout(150000)
            });
            if (!response.ok) {
              const data = await response.json().catch(() => ({}));
              throw new Error("HTTP " + response.status + ": " + (data.error || "Layanan TTS AI belum tersedia."));
            }
            const audioBlob = await response.blob();
            if (!audioBlob.size) throw new Error("Audio AI kosong.");
            if (!String(audioBlob.type).includes("audio")) throw new Error("Server tidak mengirim format audio. Tipe respons: " + (audioBlob.type || "tidak diketahui"));
            previewUrl = URL.createObjectURL(audioBlob);
            const player = new Audio(previewUrl);
            player.controls = true;
            player.preload = "auto";
            player.setAttribute("aria-label", "Putar suara narasi AI " + scene.speaker);
            player.style.width = "100%";
            player.style.marginTop = "8px";
            window.dewasaaiPreviewAudio = player;
            actions.append(player);
            player.onended = () => {
              listenFeedback.textContent = "Audio selesai diputar.";
              status.textContent = "Pratinjau suara AI " + scene.speaker + " selesai.";
            };
            player.onerror = () => {
              listenFeedback.textContent = "Audio dibuat, tetapi browser gagal membacanya.";
              status.textContent = listenFeedback.textContent;
            };
            try {
              await player.play();
              listenFeedback.textContent = "Audio AI sedang diputar.";
              status.textContent = listenFeedback.textContent;
            } catch (playError) {
              listenFeedback.textContent = "Audio AI sudah dibuat. Tekan ▶ pada pemutar audio di bawah.";
              status.textContent = listenFeedback.textContent;
            }
          } catch (error) {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            listenFeedback.textContent = "GAGAL: " + (error.message || "Periksa koneksi atau kuota Gemini TTS.");
            status.textContent = listenFeedback.textContent;
          } finally {
            listen.dataset.loading = "false";
            listen.disabled = false;
            listen.textContent = "▶ Dengarkan narasi (AI)";
          }
        });
        const send = document.createElement("button");
        send.type = "button";
        send.textContent = "↓ Kirim ke Timeline";
        send.disabled = true;
        upload.addEventListener("change", () => {
          const file = upload.files && upload.files[0];
          if (!file) return;
          if (!file.type.startsWith("image/")) { status.textContent = "Pilih file gambar yang valid."; return; }
          scene.imageBlob = file;
          if (scene.imageUrl) URL.revokeObjectURL(scene.imageUrl);
          scene.imageUrl = URL.createObjectURL(file);
          image.src = scene.imageUrl;
          image.hidden = false;
          send.disabled = false;
          window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", {detail:{draftId:scene.draftId,imageBlob:file}}));
          status.textContent = "Gambar adegan " + (index + 1) + " siap di perangkat.";
        });
        send.addEventListener("click", () => {
          window.dispatchEvent(new CustomEvent("dewasaai:update-production-scene", {detail:{
            draftId:scene.draftId,imageBlob:scene.imageBlob,caption:scene.caption,narration:scene.narration,seconds:scene.seconds,speaker:scene.speaker
          }}));
          status.textContent = "Adegan " + (index + 1) + " dikirim ke timeline Studio Produksi.";
        });
        uploadLabel.append(upload);
        actions.append(listen, listenFeedback, send);
        card.append(heading, narrationLabel, promptLabel, uploadLabel, actions, image);
        list.append(card);
        const transfer = {draftId:scene.draftId,caption:scene.caption,narration:scene.narration,seconds:scene.seconds,speaker:scene.speaker};
        const deliverToStudio = attempt => {
          const root = document.getElementById("productionScenes");
          const before = root ? root.querySelectorAll(".production-scene").length : 0;
          window.dewasaaiPendingProductionScenes = window.dewasaaiPendingProductionScenes || [];
          if (!window.dewasaaiPendingProductionScenes.some(item => item.draftId === transfer.draftId)) {
            window.dewasaaiPendingProductionScenes.push(transfer);
          }
          // Prefer the direct production bridge; CustomEvent remains a compatibility fallback.
          if (typeof window.dewasaaiImportProductionScene === "function") {
            try { window.dewasaaiImportProductionScene(transfer); }
            catch (error) { console.error("DewasaAI direct scene import failed", error); }
          } else {
            window.dispatchEvent(new CustomEvent("dewasaai:add-production-scene", {detail:transfer}));
          }
          requestAnimationFrame(() => {
            const after = root ? root.querySelectorAll(".production-scene").length : 0;
            if (root && after > before) {
              window.dewasaaiPendingProductionScenes = (window.dewasaaiPendingProductionScenes || [])
                .filter(item => item.draftId !== transfer.draftId);
              return;
            }
            if (attempt < 8) {
              setTimeout(() => deliverToStudio(attempt + 1), 150);
            } else {
              status.textContent = "Adegan " + (index + 1) + " belum terdeteksi di timeline. Muat ulang halaman lalu pecahkan naskah sekali lagi.";
            }
          });
        };
        deliverToStudio(0);
      });
      status.textContent = scenes.length + " adegan berhasil dibuat dan dikirim ke Studio Produksi Video. Lihat timeline di bawah.";
      const section = document.querySelector(".production-studio");
      if (section) section.scrollIntoView({behavior:"smooth",block:"start"});
    }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
})();