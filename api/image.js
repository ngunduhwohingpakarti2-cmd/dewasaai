// Server-side proxy for fal text-to-image. Keep FAL_KEY in Vercel Environment Variables.
const recentRequests = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 8;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  // Browser requests from the same site only. This is a CSRF guard, not authentication.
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

  const key = process.env.FAL_KEY;
  if (!key) {
    return res.status(503).json({
      error: "fal belum dikonfigurasi. Tambahkan FAL_KEY di Vercel Environment Variables."
    });
  }

  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "Tulis deskripsi gambar terlebih dahulu." });
  if (prompt.length > 3000) {
    return res.status(400).json({ error: "Deskripsi terlalu panjang. Maksimal 3.000 karakter." });
  }

  // Best-effort per-instance throttle to reduce accidental repeated requests.
  const forwarded = String(req.headers["x-forwarded-for"] || "");
  const ip = forwarded.split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (recentRequests.get(ip) || []).filter(time => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    return res.status(429).json({ error: "Batas sementara tercapai. Tunggu 10 menit sebelum membuat gambar lagi." });
  }
  recent.push(now);
  recentRequests.set(ip, recent);

  try {
    const falResponse = await fetch("https://fal.run/fal-ai/flux/schnell", {
      method: "POST",
      headers: {
        Authorization: `Key ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt,
        image_size: "portrait_16_9",
        num_inference_steps: 4,
        num_images: 1,
        output_format: "jpeg",
        enable_safety_checker: true
      }),
      signal: AbortSignal.timeout(50000)
    });

    const raw = await falResponse.text();
    let data = {};
    try { data = JSON.parse(raw); } catch {}

    if (!falResponse.ok) {
      const detail = Array.isArray(data.detail)
        ? data.detail.map(item => item.msg).join("; ")
        : data.detail || data.message || raw.slice(0, 400);
      const status = falResponse.status === 401 || falResponse.status === 403 ? 502 : falResponse.status;
      return res.status(status).json({
        error: `fal menolak permintaan (HTTP ${falResponse.status}): ${detail || "Periksa API key dan saldo kredit fal."}`
      });
    }

    const imageUrl = data.images?.[0]?.url;
    if (!imageUrl || !/^https:\/\//i.test(imageUrl)) {
      return res.status(502).json({ error: "fal tidak mengembalikan tautan gambar yang valid." });
    }

    const imageResponse = await fetch(imageUrl, { signal: AbortSignal.timeout(20000) });
    if (!imageResponse.ok) {
      return res.status(502).json({ error: "Gambar selesai dibuat tetapi gagal diunduh dari fal." });
    }

    const contentType = imageResponse.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return res.status(502).json({ error: "fal mengembalikan format yang bukan gambar." });
    }
    const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
    if (!imageBuffer.length || imageBuffer.length > 12 * 1024 * 1024) {
      return res.status(502).json({ error: "Ukuran gambar tidak valid atau melebihi 12 MB." });
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(imageBuffer.length));
    res.setHeader("X-DewasaAI-Image-Model", "fal-ai/flux/schnell");
    return res.status(200).send(imageBuffer);
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timeout ? 504 : 502).json({
      error: timeout
        ? "Pembuatan gambar terlalu lama. Coba lagi sebentar."
        : (error?.message || "Tidak dapat menghubungi layanan fal.")
    });
  }
}
