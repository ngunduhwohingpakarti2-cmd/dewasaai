// Text-to-image via Agnes AI. FAL is intentionally not called because its account balance is exhausted.
const BASE_URL = "https://apihub.agnes-ai.com";
const MODEL = "agnes-image-2.0-flash";
// Fast mode: request a lighter portrait output to reduce generation and transfer time.

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin) {
    try {
      if (new URL(origin).host !== host) {
        return res.status(403).json({ error: "Asal permintaan tidak diizinkan." });
      }
    } catch {
      return res.status(403).json({ error: "Asal permintaan tidak valid." });
    }
  }

  const key = process.env.AGNES_API_KEY;
  if (!key) {
    return res.status(503).json({
      error: "Generator gambar Agnes belum dikonfigurasi. Periksa AGNES_API_KEY di Vercel."
    });
  }

  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "Tulis deskripsi gambar terlebih dahulu." });
  if (prompt.length > 3000) {
    return res.status(400).json({ error: "Deskripsi terlalu panjang. Maksimal 3.000 karakter." });
  }

  try {
    const upstream = await fetch(BASE_URL + "/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        size: "512x768",
        n: 1,
        return_base64: true
      }),
      signal: AbortSignal.timeout(90000)
    });

    const raw = await upstream.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}

    if (!upstream.ok) {
      const detail = data.error?.message || data.message || data.detail || raw.slice(0, 400);
      const status = upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status;
      return res.status(status).json({
        error: "Agnes menolak permintaan gambar (HTTP " + upstream.status + "): " + String(detail || "Periksa akses model dan kuota Agnes.")
      });
    }

    const item = data.data?.[0] || data.images?.[0] || {};
    const imageUrl = item.url || item.image_url || item.image?.url;
    const base64 = item.b64_json || item.base64 || item.image_base64;
    let imageBuffer;
    let contentType = "image/png";

    // Prefer direct Base64 output so the server does not need a second
    // network request to download the generated image from a temporary URL.
    if (typeof base64 === "string" && base64.length) {
      imageBuffer = Buffer.from(base64.replace(/^data:image\/[^;]+;base64,/i, ""), "base64");
    } else if (typeof imageUrl === "string" && /^https:\/\//i.test(imageUrl)) {
      // Keep URL handling as a compatibility fallback if the provider ignores return_base64.
      const imageResponse = await fetch(imageUrl, { signal: AbortSignal.timeout(30000) });
      if (!imageResponse.ok) {
        return res.status(502).json({ error: "Agnes selesai membuat gambar, tetapi hasilnya gagal diunduh." });
      }
      contentType = imageResponse.headers.get("content-type") || "image/png";
      if (!contentType.startsWith("image/")) {
        return res.status(502).json({ error: "Agnes mengembalikan format yang bukan gambar." });
      }
      imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
    } else {
      return res.status(502).json({ error: "Agnes tidak mengembalikan URL atau data gambar yang valid." });
    }

    if (!imageBuffer?.length || imageBuffer.length > 15 * 1024 * 1024) {
      return res.status(502).json({ error: "Ukuran gambar tidak valid atau melebihi 15 MB." });
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(imageBuffer.length));
    res.setHeader("X-DewasaAI-Image-Model", MODEL);
    res.setHeader("X-DewasaAI-Image-Size", "512x768");
    return res.status(200).send(imageBuffer);
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timeout ? 504 : 502).json({
      error: timeout
        ? "Pembuatan gambar Agnes terlalu lama. Coba lagi beberapa saat."
        : (error?.message || "Tidak dapat menghubungi layanan Agnes.")
    });
  }
}
