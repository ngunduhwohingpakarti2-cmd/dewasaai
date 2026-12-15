(() => {
  const checkBtn = document.querySelector("#localModelCheckBtn");
  const downloadBtn = document.querySelector("#localModelDownloadBtn");
  const cancelBtn = document.querySelector("#localModelCancelBtn");
  const status = document.querySelector("#localModelStatus");
  const progress = document.querySelector("#localModelProgress");
  if (!checkBtn || !downloadBtn || !cancelBtn || !status || !progress) return;

  const CACHE_NAME = "dewasaai-small-sd-model-v1";
  const BASE = "https://huggingface.co/danyalmalik/small-sd-ONNX-WebGPU/resolve/main/";
  const FILES = [
    { path: "text_encoder/model.onnx", size: 246_000_000 },
    { path: "unet/model.onnx", size: 1_160_000_000 },
    { path: "vae_decoder/model.onnx", size: 198_000_000 },
    { path: "tokenizer/vocab.json", size: 1_500_000 },
    { path: "tokenizer/merges.txt", size: 100_000 }
  ];
  const TOTAL = FILES.reduce((sum, file) => sum + file.size, 0);
  let controller = null;
  const formatGB = bytes => (bytes / 1_000_000_000).toFixed(2) + " GB";

  async function inspectStorage() {
    if (!navigator.storage || typeof navigator.storage.estimate !== "function") {
      throw new Error("Browser ini tidak menyediakan Storage Estimate API. Coba Chrome versi terbaru.");
    }
    if (!("caches" in window)) throw new Error("Cache Storage tidak tersedia di browser ini.");
    const estimate = await navigator.storage.estimate();
    if (!estimate || !Number.isFinite(estimate.quota)) {
      throw new Error("Browser tidak memberikan informasi kuota penyimpanan.");
    }
    const available = Math.max(0, estimate.quota - (estimate.usage || 0));
    const cache = await caches.open(CACHE_NAME);
    let cachedBytes = 0;
    let cachedCount = 0;
    for (const file of FILES) {
      const response = await cache.match(BASE + file.path);
      if (response) { cachedCount++; cachedBytes += file.size; }
    }
    return { available, quota: estimate.quota, usage: estimate.usage || 0, cachedBytes, cachedCount };
  }

  window.dewasaaiCheckLocalModel = async () => {
    checkBtn.disabled = true;
    downloadBtn.disabled = true;
    status.textContent = "Tombol berfungsi. Sedang memeriksa ruang penyimpanan browser…";
    try {
      const info = await inspectStorage();
      const remaining = Math.max(0, TOTAL - info.cachedBytes);
      const enough = info.available >= remaining + 200_000_000;
      status.textContent =
        "Kuota situs: " + formatGB(info.quota) +
        "; sudah digunakan: " + formatGB(info.usage) +
        "; tersedia: " + formatGB(info.available) +
        ". Model tersimpan: " + info.cachedCount + "/" + FILES.length +
        " berkas (" + formatGB(info.cachedBytes) + "). " +
        (enough ? "Ruang cukup untuk melanjutkan unduhan." : "Ruang browser belum cukup untuk model dan cadangan 200 MB.");
      downloadBtn.disabled = !enough || info.cachedCount === FILES.length;
      if (info.cachedCount === FILES.length) status.textContent += " Model sudah tersimpan di browser.";
    } catch (error) {
      status.textContent = "Pemeriksaan gagal: " + (error && error.message ? error.message : String(error));
      downloadBtn.disabled = true;
    } finally {
      checkBtn.disabled = false;
    }
  };

  checkBtn.addEventListener("click", () => window.dewasaaiCheckLocalModel());
  cancelBtn.addEventListener("click", () => {
    if (controller) controller.abort();
    status.textContent = "Pembatalan unduhan diminta…";
    cancelBtn.disabled = true;
  });

  downloadBtn.addEventListener("click", async () => {
    if (controller) return;
    controller = new AbortController();
    downloadBtn.disabled = true;
    checkBtn.disabled = true;
    cancelBtn.hidden = false;
    cancelBtn.disabled = false;
    progress.hidden = false;
    progress.value = 0;
    let completedBytes = 0;
    try {
      const cache = await caches.open(CACHE_NAME);
      for (let i = 0; i < FILES.length; i++) {
        const file = FILES[i];
        const url = BASE + file.path;
        if (await cache.match(url)) {
          completedBytes += file.size;
          progress.value = Math.round(completedBytes / TOTAL * 100);
          continue;
        }
        status.textContent = "Mengunduh berkas " + (i + 1) + "/" + FILES.length + ": " + file.path + ". Berkas besar mungkin memerlukan waktu lama.";
        const response = await fetch(url, { signal: controller.signal, mode: "cors", credentials: "omit" });
        if (!response.ok || response.type === "opaque") throw new Error("Server model menolak unduhan " + file.path + " (HTTP " + response.status + ").");
        await cache.put(url, response);
        completedBytes += file.size;
        progress.value = Math.min(100, Math.round(completedBytes / TOTAL * 100));
      }
      status.textContent = "Unduhan model selesai dan tersimpan. Mesin inferensi belum dipasang, jadi pembuatan gambar belum aktif.";
      progress.value = 100;
    } catch (error) {
      status.textContent = error && error.name === "AbortError" ? "Unduhan dibatalkan. Berkas yang sudah selesai tetap tersimpan." : "Unduhan gagal: " + (error && error.message ? error.message : String(error));
    } finally {
      controller = null;
      cancelBtn.hidden = true;
      cancelBtn.disabled = false;
      checkBtn.disabled = false;
      await window.dewasaaiCheckLocalModel();
    }
  });

  status.textContent = "Pemeriksa penyimpanan siap. Tekan tombol untuk mulai.";
})();