(() => {
  "use strict";
  const form = document.getElementById("creatorForm");
  if (!form) return;
  const topicEl = document.getElementById("creatorTopic");
  const statusEl = document.getElementById("creatorStatus");
  const outputEl = document.getElementById("creatorOutput");
  const copyBtn = document.getElementById("creatorCopyBtn");
  const generateBtn = document.getElementById("creatorGenerateBtn");
  let packageText = "";

  const makeDraft = (topic, audience, tone, platforms, revenue) => [
    "PAKET KONTEN — DRAF SIAP DIKEMBANGKAN",
    "Topik: " + topic,
    "Audiens: " + audience,
    "Gaya: " + tone,
    "Platform: " + platforms.join(", "),
    "",
    "1. IDE UTAMA",
    "Bahas " + topic + " dari sudut pandang kebutuhan " + audience + ". Berikan tiga langkah praktis, contoh yang relevan, dan manfaat yang dapat diverifikasi.",
    "",
    "2. JUDUL DAN HOOK",
    "Judul: " + topic + " — 3 hal penting yang perlu diketahui",
    "Hook: Pernah mengalami atau ingin memahami " + topic + "? Simak tiga poin berikut.",
    "",
    "3. NASKAH VIDEO (30–45 DETIK)",
    "Pembuka: Pernah bingung soal " + topic + "?",
    "Isi: Pertama, kenali masalah atau kebutuhan utamanya. Kedua, bandingkan pilihan berdasarkan informasi yang dapat dipercaya. Ketiga, terapkan langkah yang paling sesuai. Tambahkan contoh nyata dan verifikasi semua klaim.",
    "Penutup: Simpan video ini jika bermanfaat dan tulis pertanyaan Anda di komentar.",
    "",
    "4. CAPTION",
    "Mengenal " + topic + " dengan cara sederhana. Simak poin-poinnya, periksa sumber informasi, lalu pilih yang sesuai kebutuhan. Bagikan jika bermanfaat.",
    "",
    "5. FORMAT PER PLATFORM",
    ...platforms.map(p => "- " + p + ": buat versi sesuai format platform, awali dengan hook kuat, gunakan subtitle, dan akhiri dengan CTA yang relevan."),
    "",
    "6. HASHTAG",
    "#KontenIndonesia #TipsBermanfaat #Edukasi",
    "",
    "7. IDE VISUAL DAN SHOT",
    "- Shot 1: tampilkan masalah atau pertanyaan utama sebagai teks pembuka.",
    "- Shot 2: kreator menjelaskan tiga poin dengan visual pendukung.",
    "- Shot 3: rangkum poin penting dan tampilkan ajakan bertindak.",
    "Thumbnail: objek utama dengan teks singkat yang mudah dibaca.",
    "",
    "8. ARAH MONETISASI",
    revenue + ". Pilih penawaran yang relevan, jelaskan manfaat secara jujur, dan ungkapkan sponsor atau afiliasi dengan jelas.",
    "",
    "9. CHECKLIST SEBELUM TERBIT",
    "- Verifikasi fakta, angka, dan klaim produk.",
    "- Pastikan visual dan musik memiliki izin penggunaan.",
    "- Ungkapkan sponsor/afiliasi dan label AI bila diwajibkan.",
    "- Periksa subtitle, audio, dan CTA.",
    "",
    "Catatan: Draf cepat dibuat di perangkat ini. Periksa fakta dan sesuaikan sebelum dipublikasikan."
  ].join("\n");
  };

  const createPackage = async () => {
    const topic = String(topicEl?.value || "").trim();
    const platforms = [...form.querySelectorAll('input[name="creatorPlatform"]:checked')].map(el => el.value);
    if (!topic) {
      statusEl.textContent = "Tulis ide atau topik konten terlebih dahulu.";
      topicEl?.focus();
      return;
    }
    if (!platforms.length) {
      statusEl.textContent = "Pilih minimal satu platform.";
      return;
    }
    if (generateBtn.disabled) return;
    generateBtn.disabled = true;
    copyBtn.hidden = false;
    outputEl.hidden = false;
    const audience = document.getElementById("creatorAudience")?.value.trim() || "penonton umum";
    const tone = document.getElementById("creatorTone")?.value || "informatif dan ramah";
    const revenue = document.getElementById("creatorRevenue")?.value || "monetisasi konten yang legal";
    packageText = makeDraft(topic, audience, tone, platforms, revenue);
    outputEl.textContent = packageText;
    statusEl.textContent = "Draf paket konten sudah dibuat di perangkat. AI sedang mencoba menyempurnakannya…";

    const instruction = [
      "Buat paket konten orisinal berbahasa Indonesia yang praktis dan etis.",
      "TOPIK: " + topic,
      "AUDIENS: " + audience,
      "GAYA: " + tone,
      "PLATFORM: " + platforms.join(", "),
      "ARAH PENDAPATAN: " + revenue,
      "Sertakan ide unik, naskah video dengan hook/isi/CTA, caption per platform, judul, deskripsi, hashtag, ide visual dan thumbnail, serta checklist hak cipta, klaim, disclosure sponsor/affiliate dan label AI bila diwajibkan.",
      "Jangan mengarang fakta, testimoni, hasil produk, pendapatan, atau tautan. Tandai hal yang perlu diverifikasi."
    ].join("\n\n");
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: instruction }] }),
        signal: AbortSignal.timeout(25000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reply) throw new Error(data.error || "AI belum merespons.");
      packageText = data.reply;
      outputEl.textContent = packageText;
      statusEl.textContent = "Paket konten selesai. Periksa fakta dan hak penggunaan aset sebelum dipublikasikan.";
    } catch (error) {
      statusEl.textContent = "Draf cepat tetap tersedia. AI online belum merespons: " + (error.message || "gangguan sementara") + ". Anda tetap bisa menyalin draf.";
    } finally {
      copyBtn.hidden = false;
      generateBtn.disabled = false;
    }
  };

  // Prevent native form navigation even if the user presses Enter.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    createPackage();
  }, true);
  generateBtn.addEventListener("click", (event) => {
    event.preventDefault();
    createPackage();
  });
  window.dewasaaiCreatePackage = createPackage;

  copyBtn.addEventListener("click", async () => {
    if (!packageText) return;
    try {
      await navigator.clipboard.writeText(packageText);
      statusEl.textContent = "Paket konten berhasil disalin.";
    } catch {
      statusEl.textContent = "Pilih teks paket lalu salin secara manual.";
    }
  });
})();