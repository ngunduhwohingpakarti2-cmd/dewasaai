// OpenAI image generation and editing. API key remains server-side.
const MODEL = "gpt-image-2.6-flare";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Metode tidak diizinkan." }); }
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: "Asal permintaan tidak diizinkan." }); } catch { return res.status(403).json({ error: "Asal permintaan tidak valid." }); } }
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: "OpenAI belum diaktifkan. Tambahkan OPENAI_API_KEY di Vercel." });
  const prompt = String(req.body?.prompt || "").trim();
  const mode = req.body?.mode === "edit" ? "edit" : "generate";
  if (!prompt) return res.status(400).json({ error: "Deskripsi gambar tidak boleh kosong." });
  if (prompt.length > 4000) return res.status(400).json({ error: "Deskripsi terlalu panjang (maksimal 4.000 karakter)." });
  try {
    let endpoint = "https://api.openai.com/v1/images/generations";
    let body;
    if (mode === "edit") {
      const encoded = String(req.body?.imageBase64 || "").replace(/^data:image\\/[^;]+;base64,/i, "");
      if (!encoded) return res.status(400).json({ error: "Foto referensi untuk edit belum tersedia." });
      const image = Buffer.from(encoded, "base64");
      if (!image.length || image.length > MAX_IMAGE_BYTES) return res.status(400).json({ error: "Foto referensi kosong atau melebihi 10 MB." });
      const requestedMime = String(req.body?.imageMimeType || "image/jpeg").toLowerCase();
      const mime = ["image/jpeg", "image/png", "image/webp"].includes(requestedMime) ? requestedMime : "image/jpeg";
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      body = new FormData();
      body.append("model", MODEL); body.append("prompt", prompt); body.append("size", "1024x1536");
      body.append("quality", "low"); body.append("output_format", "png");
      body.append("image", new Blob([image], { type: mime }), "reference." + ext);
      endpoint = "https://api.openai.com/v1/images/edits";
    } else {
      body = JSON.stringify({ model: MODEL, prompt, size: "1024x1536", quality: "low", output_format: "png", n: 1 });
    }
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, ...(mode === "generate" ? { "Content-Type": "application/json" } : {}) },
      body, signal: AbortSignal.timeout(150000)
    });
    const raw = await upstream.text();
    let data = {}; try { data = JSON.parse(raw); } catch {}
    if (!upstream.ok) {
      const detail = data.error?.message || data.message || raw.slice(0, 500);
      const status = upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status;
      return res.status(status).json({ error: "OpenAI Image gagal (HTTP " + upstream.status + "): " + String(detail || "Periksa API key, saldo, dan akses model.") });
    }
    const encoded = data.data?.[0]?.b64_json;
    if (typeof encoded !== "string" || !encoded) return res.status(502).json({ error: "OpenAI tidak mengembalikan data gambar yang valid." });
    const imageBuffer = Buffer.from(encoded, "base64");
    if (!imageBuffer.length || imageBuffer.length > 20 * 1024 * 1024) return res.status(502).json({ error: "Ukuran gambar hasil tidak valid." });
    res.setHeader("Content-Type", "image/png"); res.setHeader("Content-Length", String(imageBuffer.length));
    res.setHeader("X-DewasaAI-Image-Model", MODEL);
    return res.status(200).send(imageBuffer);
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timeout ? 504 : 502).json({ error: timeout ? "Permintaan OpenAI Image melewati batas waktu. Coba lagi nanti." : (error?.message || "Tidak dapat menghubungi OpenAI.") });
  }
}