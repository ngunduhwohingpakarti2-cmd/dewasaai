import { Client } from "https://esm.sh/@gradio/client@1.15.0";

(() => {
  const imageInput = document.getElementById("triposrImage");
  const spaceInput = document.getElementById("triposrSpaceId");
  const button = document.getElementById("triposrGenerate");
  const status = document.getElementById("triposrStatus");
  const download = document.getElementById("triposrDownload");
  const fallback = document.getElementById("triposrFallback");
  if (!imageInput || !spaceInput || !button || !status || !download) return;

  // Uses Tencent's currently running public Hunyuan3D-2 Space.
  // It is a shared free demo; availability and anonymous quota are controlled by Hugging Face.
  const SPACE_ID = "tencent/Hunyuan3D-2";
  spaceInput.value = SPACE_ID;
  spaceInput.readOnly = true;
  const say = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = error ? "true" : "false";
  };
  const fileUrl = value => value?.url || value?.path || value?.file?.url || null;

  button.addEventListener("click", async () => {
    const image = imageInput.files?.[0];
    if (!image) return say("Pilih foto terlebih dahulu.", true);
    if (!/^image\/(jpeg|png|webp)$/.test(image.type)) return say("Gunakan foto JPG, PNG, atau WebP.", true);
    if (image.size > 12 * 1024 * 1024) return say("Ukuran foto maksimal 12 MB.", true);

    button.disabled = true;
    download.hidden = true;
    if (fallback) fallback.hidden = true;
    try {
      say("Menghubungkan ke mesin 3D publik Hunyuan…");
      const client = await Client.connect(SPACE_ID);
      say("Foto sedang dikirim ke mesin 3D. Menunggu antrean GPU gratis…");
      const result = await client.predict("/shape_generation", [
        "", image, null, null, null, null,
        30, 5, 1234, 256, true, 8000, true
      ]);
      const outputs = result.data || [];
      const file = outputs.find(item => {
        const u = String(item?.url || item?.path || "").toLowerCase();
        return u.includes(".glb") || u.includes(".obj") || u.includes(".ply");
      }) || outputs.find(item => item && typeof item === "object" && (item.url || item.path));
      const url = fileUrl(file);
      if (!url) throw new Error("Mesin selesai tetapi tidak mengembalikan berkas model yang dapat diunduh.");
      const response = await fetch(url);
      if (!response.ok) throw new Error("Berkas model tidak dapat diambil dari server.");
      const blob = await response.blob();
      const ext = (String(file?.orig_name || url).match(/\.(glb|obj|ply)(?:$|\?)/i)?.[1] || "glb").toLowerCase();
      const modelFile = new File([blob], "Agnes-3D." + ext, { type: ext === "glb" ? "model/gltf-binary" : "application/octet-stream" });
      download.href = URL.createObjectURL(blob);
      download.download = modelFile.name;
      download.hidden = false;
      say("Model 3D berhasil dibuat. Mencoba memuatnya ke Mesin Avatar 3D…");
      if (ext === "glb" && typeof window.dewasaaiLoadAvatar3D === "function") {
        await window.dewasaaiLoadAvatar3D(modelFile);
        say("Selesai. Model GLB sudah dimuat ke Mesin Avatar 3D dan tautan unduh tersedia.");
      } else {
        say("Model berhasil dibuat. Unduh berkas, lalu unggah melalui menu model 3D. Format hasil: " + ext.toUpperCase() + ".");
      }
    } catch (error) {
      const message = String(error?.message || error);
      say("Koneksi otomatis dari browser gagal: " + message + ". Gunakan tautan mesin langsung di bawah; setelah model selesai di sana, unduh GLB lalu unggah ke Mesin Avatar 3D.", true);
      if (fallback) fallback.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
})();
