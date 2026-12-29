
const BASE_URL = "https://apihub.agnes-ai.com";
const MODEL = "agnes-video-2.5-flash";
import crypto from "node:crypto";

function cloudinaryReady() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}
function cloudinaryAuth() {
  return "Basic " + Buffer.from(process.env.CLOUDINARY_API_KEY + ":" + process.env.CLOUDINARY_API_SECRET).toString("base64");
}
async function createCloudinaryVideo(firstFrame, prompt, seconds, aspectRatio) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(firstFrame);
  if (!match) throw new Error("Foto referensi Cloudinary tidak valid.");
  const mime = match[1];
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw new Error("Ukuran foto harus maksimal 4 MB.");
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = "dewasaai-" + crypto.randomBytes(10).toString("hex");
  const folder = "dewasaai-inputs";
  const signatureParams = "folder=" + folder + "&public_id=" + publicId + "&timestamp=" + timestamp;
  const signature = crypto.createHash("sha1").update(signatureParams + process.env.CLOUDINARY_API_SECRET).digest("hex");
  // Cloudinary Image-to-Video accepts prompts up to 1,000 characters.
  // Keep the fallback request within that provider limit even when the
  // primary Agnes prompt is longer.
  const cloudinaryPrompt = String(prompt || "").replace(/\\s+/g, " ").trim().slice(0, 1000);
  if (cloudinaryPrompt.length < 8) throw new Error("Instruksi animasi terlalu pendek untuk Cloudinary.");
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), "reference." + (mime.split("/")[1] || "jpg"));
  form.append("api_key", process.env.CLOUDINARY_API_KEY);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("public_id", publicId);
  form.append("signature", signature);
  const uploadResponse = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(process.env.CLOUDINARY_CLOUD_NAME) + "/image/upload", { method: "POST", body: form });
  const uploaded = await readJson(uploadResponse);
  if (!uploadResponse.ok || !uploaded.asset_id) throw new Error(uploaded.error?.message || "Cloudinary gagal menerima foto (HTTP " + uploadResponse.status + ").");
  const duration = [4, 6, 8].reduce((best, value) => Math.abs(value - Number(seconds)) < Math.abs(best - Number(seconds)) ? value : best, 4);
  const response = await fetch("https://api.cloudinary.com/v2/video/" + encodeURIComponent(process.env.CLOUDINARY_CLOUD_NAME) + "/image_to_video/generate", {
    method: "POST",
    headers: { "Authorization": cloudinaryAuth(), "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: cloudinaryPrompt, image_asset_id: uploaded.asset_id, duration, aspect_ratio: aspectRatio === "16:9" ? "16:9" : "9:16", resolution: "720p", generate_audio: false, enhance_prompt: true })
  });
  const job = await readJson(response);
  const jobData = job.data || job;
  const jobError = job.error?.message || jobData.error?.message || job.message || jobData.message;
  if (!response.ok || !jobData.job_id) throw new Error(jobError || "Cloudinary Image to Video menolak permintaan (HTTP " + response.status + ").");
  return { video_id: jobData.job_id, provider: "cloudinary", status: jobData.status || "pending" };
}
async function getCloudinaryVideo(jobId) {
  const response = await fetch("https://api.cloudinary.com/v2/video/" + encodeURIComponent(process.env.CLOUDINARY_CLOUD_NAME) + "/image_to_video/generate/" + encodeURIComponent(jobId), { method: "GET", headers: { "Authorization": cloudinaryAuth() } });
  const result = await readJson(response);
  const data = result.data || result;
  if (!response.ok) throw new Error(data.error?.message || data.message || "Cloudinary gagal memeriksa status (HTTP " + response.status + ").");
  return { ...data, status: data.status, url: data.url || data.secure_url || null, provider: "cloudinary" };
}

function isChildSafetyBlock(status, data, message) {
  const text = [message, data?.message, data?.error, data?.code, data?.error_code]
    .map(value => typeof value === "string" ? value : "")
    .join(" ")
    .toLowerCase();
  return status === 400 || status === 403 || status === 422
    ? /child.?safety|child safety policy|minor safety|underage|csam|safety policy violation/.test(text)
    : /child.?safety|child safety policy|minor safety|underage|csam|safety policy violation/.test(text);
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const apiKey = process.env.AGNES_API_KEY;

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
    const mode = body.mode === "img2video" ? "keyframe" : "text";
    const firstFrame = typeof body.first_frame === "string" ? body.first_frame : "";
    if (mode === "keyframe" && (!firstFrame.startsWith("data:image/") || firstFrame.length > 5_500_000)) {
      return res.status(400).json({ error: "Foto referensi tidak valid atau terlalu besar (maksimal sekitar 4 MB)."});
    }

    // Allow the browser to explicitly retry the same still image through
    // Cloudinary after Agnes rejects or later fails its accepted job.
    if (mode === "keyframe" && body.force_provider === "cloudinary") {
      if (!cloudinaryReady()) return res.status(503).json({ error: "Cadangan Cloudinary belum siap: periksa konfigurasi akun Cloudinary." });
      try {
        const fallback = await createCloudinaryVideo(firstFrame, prompt, Number(seconds), aspectRatio);
        return res.status(200).json({ ...fallback, fallback_from: "manual_retry", message: "Permintaan dialihkan langsung ke Cloudinary." });
      } catch (error) {
        return res.status(502).json({ error: "Cloudinary gagal membuat video: " + (error.message || "kesalahan tidak diketahui") });
      }
    }
    if (!apiKey) {
      if (mode === "keyframe" && cloudinaryReady()) {
        try {
          const fallback = await createCloudinaryVideo(firstFrame, prompt, Number(seconds), aspectRatio);
          return res.status(200).json({ ...fallback, fallback_from: "agnes_not_configured", message: "Agnes belum dikonfigurasi. Menggunakan Cloudinary." });
        } catch (error) {
          return res.status(502).json({ error: "Agnes belum dikonfigurasi dan Cloudinary gagal: " + (error.message || "kesalahan tidak diketahui") });
        }
      }
      return res.status(503).json({ error: "Integrasi video belum aktif. Periksa AGNES_API_KEY atau konfigurasi Cloudinary." });
    }

    try {
      const requestBody = {
        model: MODEL,
        prompt,
        mode,
        seconds,
        size: "720P",
        ...(mode === "text" ? { aspect_ratio: aspectRatio } : {}),
        n: 1
      };
      if (mode === "keyframe") requestBody.first_frame = firstFrame;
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
        const message = data.message || data.error?.message || data.error || "Penyedia menolak permintaan video.";
        // A child-safety block is a provider safety decision, not a transient
        // outage. Never forward the same image/prompt to another provider.
        if (mode === "keyframe" && isChildSafetyBlock(upstream.status, data, message)) {
          return res.status(422).json({
            error: "Permintaan dihentikan oleh kebijakan keselamatan anak penyedia AI. Tidak ada pengalihan ke penyedia lain. Gunakan foto dan gerakan yang jelas aman serta sesuai usia.",
            code: "CHILD_SAFETY_BLOCKED",
            fallback: "disabled_for_safety"
          });
        }
        // Other provider errors may use the configured fallback.
        if (mode === "keyframe" && cloudinaryReady()) {
          try {
            const fallback = await createCloudinaryVideo(firstFrame, prompt, Number(seconds), aspectRatio);
            return res.status(200).json({ ...fallback, fallback_from: "agnes_rejected", message: "Agnes menolak permintaan (HTTP " + upstream.status + "). Dialihkan ke Cloudinary." });
          } catch (fallbackError) {
            return res.status(502).json({ error: "Agnes menolak permintaan (HTTP " + upstream.status + "): " + String(message) + ". Cadangan Cloudinary juga gagal: " + (fallbackError.message || "kesalahan tidak diketahui"), code: data.code || data.error_code || null });
          }
        }
        return res.status(upstream.status).json({ error: String(message), code: data.code || data.error_code || null, fallback: mode === "keyframe" ? "cloudinary_not_configured" : null });
      }
      const agnesVideoId = data.video_id || data.id || data.data?.video_id || data.data?.id;
      if (mode === "keyframe" && !agnesVideoId && cloudinaryReady()) {
        try {
          const fallback = await createCloudinaryVideo(firstFrame, prompt, Number(seconds), aspectRatio);
          return res.status(200).json({ ...fallback, fallback_from: "agnes_missing_video_id", message: "Agnes tidak mengembalikan ID video. Dialihkan ke Cloudinary." });
        } catch (fallbackError) {
          return res.status(502).json({ error: "Agnes tidak mengembalikan ID video. Cadangan Cloudinary juga gagal: " + (fallbackError.message || "kesalahan tidak diketahui") });
        }
      }
      return res.status(200).json({ ...data, ...(agnesVideoId ? { video_id: agnesVideoId } : {}), provider: "agnes" });
    } catch (error) {
      if (mode === "keyframe" && cloudinaryReady()) {
        try {
          const fallback = await createCloudinaryVideo(firstFrame, prompt, Number(seconds), aspectRatio);
          return res.status(200).json({ ...fallback, fallback_from: "agnes_network_error", message: "Agnes tidak dapat dihubungi. Permintaan dialihkan ke Cloudinary." });
        } catch (fallbackError) {
          return res.status(502).json({ error: "Agnes tidak dapat dihubungi: " + (error.message || "network error") + ". Cadangan Cloudinary gagal: " + (fallbackError.message || "kesalahan tidak diketahui") });
        }
      }
      return res.status(502).json({ error: "Tidak dapat menghubungi layanan video Agnes: " + (error.message || "network error") });
    }
  }

  if (req.method === "GET") {
    const videoId = String(req.query?.video_id || "").trim();
    if (!videoId || videoId.length > 200) return res.status(400).json({ error: "video_id tidak valid." });
    if (req.query?.provider === "cloudinary") {
      if (!cloudinaryReady()) return res.status(503).json({ error: "Kredensial Cloudinary belum lengkap." });
      try { return res.status(200).json(await getCloudinaryVideo(videoId)); }
      catch (error) { return res.status(502).json({ error: error.message || "Gagal memeriksa Cloudinary." }); }
    }
    if (!apiKey) return res.status(503).json({ error: "Kunci Agnes belum dikonfigurasi. Periksa AGNES_API_KEY atau gunakan penyedia Cloudinary." });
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
