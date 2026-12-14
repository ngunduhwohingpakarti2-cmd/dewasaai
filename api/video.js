
const BASE_URL = "https://apihub.agnes-ai.com";
const MODEL = "agnes-video-2.5-flash";

async function readJson(response) {
  return response.json().catch(() => ({}));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const apiKey = process.env.AGNES_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Integrasi video belum diaktifkan. Tambahkan AGNES_API_KEY pada Vercel Environment Variables, lalu deploy ulang."
    });
  }

  if (req.method === "POST") {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 8 || prompt.length > 3000) {
      return res.status(400).json({ error: "Deskripsi video wajib 8–3000 karakter." });
    }
    // Agnes accepts only these clip lengths. Automatically select the nearest
    // supported duration instead of rejecting user-entered values such as 15 seconds.
    const allowedSeconds = [4, 5, 6, 8, 10, 12];
    const requestedSeconds = Number(body.seconds);
    const requestedDuration = Number.isFinite(requestedSeconds) && requestedSeconds > 0
      ? Math.max(4, Math.min(12, requestedSeconds)) : 5;
    const seconds = String(allowedSeconds.reduce((best, value) =>
      Math.abs(value - requestedDuration) < Math.abs(best - requestedDuration) ? value : best, allowedSeconds[0]));
    const allowedRatios = new Set(["9:16", "16:9", "1:1", "3:4"]);
    const aspectRatio = allowedRatios.has(body.aspect_ratio) ? body.aspect_ratio : "9:16";
    // Use img2video for image-guided motion and text for text-only generation.
    const mode = body.mode === "img2video" ? "img2video" : "text";
    const firstFrame = typeof body.first_frame === "string" ? body.first_frame : "";
    if (mode === "img2video" && (!firstFrame.startsWith("data:image/") || firstFrame.length > 5_500_000)) {
      return res.status(400).json({ error: "Foto referensi tidak valid atau terlalu besar (maksimal sekitar 4 MB)."});
    }

    try {
      const requestBody = {
        model: MODEL,
        prompt,
        mode,
        seconds,
        size: "720P",
        ...(mode === "text" || mode === "img2video" ? { aspect_ratio: aspectRatio } : {}),
        n: 1
      };
      if (mode === "img2video") requestBody.first_frame = firstFrame;
      const upstream = await fetch(BASE_URL + "/v1/videos", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      });
      const data = await readJson(upstream);
      if (!upstream.ok) {
        const message = data.message || data.error || "Penyedia menolak permintaan video.";
        return res.status(upstream.status).json({
          error: message,
          code: data.code || data.error_code || null
        });
      }
      return res.status(200).json(data);
    } catch (error) {
      return res.status(502).json({ error: "Tidak dapat menghubungi layanan video Agnes: " + (error.message || "network error") });
    }
  }

  if (req.method === "GET") {
    const videoId = String(req.query?.video_id || "").trim();
    if (!videoId || videoId.length > 200) return res.status(400).json({ error: "video_id tidak valid." });
    try {
      const url = BASE_URL + "/agnesapi?video_id=" + encodeURIComponent(videoId) + "&model_name=" + encodeURIComponent(MODEL);
      const upstream = await fetch(url, {
        method: "GET",
        headers: { "Authorization": "Bearer " + apiKey }
      });
      const data = await readJson(upstream);
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data.message || data.error || "Gagal memeriksa status video.",
          code: data.code || null
        });
      }
      return res.status(200).json(data);
    } catch (error) {
      return res.status(502).json({ error: "Tidak dapat memeriksa status video: " + (error.message || "network error") });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Metode tidak didukung." });
}
