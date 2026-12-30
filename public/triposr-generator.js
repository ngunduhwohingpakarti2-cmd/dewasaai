import { Client } from "https://esm.sh/@gradio/client@1.15.0";

(() => {
  const imageInput = document.getElementById("triposrImage");
  const spaceInput = document.getElementById("triposrSpaceId");
  const button = document.getElementById("triposrGenerate");
  const status = document.getElementById("triposrStatus");
  const download = document.getElementById("triposrDownload");
  if (!imageInput || !spaceInput || !button || !status || !download) return;

  const say = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = error ? "true" : "false";
  };
  const fileUrl = value => value?.url || value?.path || value?.file?.url || null;

  button.addEventListener("click", async () => {
    const image = imageInput.files?.[0];
    const spaceId = spaceInput.value.trim();
    if (!image) return say("Pilih foto terlebih dahulu.", true);
    if (!/^[-\w.]+\/[-\w.]+$/.test(spaceId)) return say("Isi Space ID dengan format pemilik/nama-space.", true);
    if (!/^image\/(jpeg|png|webp)$/.test(image.type)) return say("Gunakan foto JPG, PNG, atau WebP.", true);
    if (image.size > 12 * 1024 * 1024) return say("Ukuran foto maksimal 12 MB.", true);

    button.disabled = true;
    download.hidden = true;
    try {
      say("Menghubungkan ke mesin TripoSR…");
      const client = await Client.connect(spaceId);
      say("Menghapus latar dan menyiapkan foto…");
      const prepared = await client.predict("/preprocess", [image, true, 0.85]);
      const processedImage = prepared.data?.[0];
      const preparedUrl = fileUrl(processedImage);
      if (!preparedUrl) throw new Error("Mesin tidak mengembalikan foto hasil persiapan.");
      const preparedResponse = await fetch(preparedUrl);
      if (!preparedResponse.ok) throw new Error("Foto hasil persiapan tidak dapat diambil.");
      const preparedBlob = await preparedResponse.blob();
      const preparedFile = new File([preparedBlob], "dewasaai-prepared.png", { type: preparedBlob.type || "image/png" });
      say("AI sedang membangun model 3D. Tunggu antrean GPU/komputasi Space…");
      const generated = await client.predict("/generate", [preparedFile, 256]);
      const outputs = generated.data || [];
      const glb = outputs.find(item => String(item?.path || item?.url || "").toLowerCase().includes(".glb")) || outputs[1] || outputs[0];
      const url = fileUrl(glb);
      if (!url) throw new Error("Model selesai tetapi tautan GLB tidak ditemukan pada respons mesin.");
      download.href = url;
      download.hidden = false;
      say("GLB berhasil dibuat. Mencoba memuat model ke Mesin Avatar 3D…");
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Unduhan GLB tidak dapat dibaca.");
        const blob = await response.blob();
        const glbFile = new File([blob], "Agnes-3D.glb", { type: "model/gltf-binary" });
        if (typeof window.dewasaaiLoadAvatar3D === "function") {
          await window.dewasaaiLoadAvatar3D(glbFile);
          say("Selesai. Model GLB sudah dimuat ke Mesin Avatar 3D. Anda juga dapat menyimpan salinannya melalui tautan unduh.");
        } else {
          say("GLB berhasil dibuat. Unduh berkas, lalu pilih pada menu model GLB di atas.");
        }
      } catch (loadError) {
        say("GLB berhasil dibuat. Unduh berkas, lalu pilih pada menu model GLB di atas. " + loadError.message);
      }
    } catch (error) {
      const message = String(error?.message || error);
      say("Pembuatan 3D gagal: " + message + ". Space mungkin sedang tidur, antrean penuh, atau API-nya berbeda. Coba Space ID TripoSR lain.", true);
    } finally {
      button.disabled = false;
    }
  });
})();
