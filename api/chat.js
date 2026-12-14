
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  const API_KEY = process.env.API_KEY || "";
  const API_BASE_URL = (
    process.env.API_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  ).replace(/\/$/, "");
  // Respect the model already configured in Vercel; fall back to the current stable Flash model.
  const MODEL = process.env.MODEL || "gemini-3.8-flash";

  if (!API_KEY || !MODEL) {
    return res.status(503).json({
      error: "Mesin AI belum dihubungkan. Periksa Environment Variables."
    });
  }

  try {
    const messages = req.body?.messages;

    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({
        error: "Pesan percakapan tidak valid."
      });
    }

    const safeMessages = messages.slice(-8).map((m) => {
      let content;
      if (Array.isArray(m.content)) {
        content = m.content.slice(0, 2).map((part) => {
          if (part?.type === "text") {
            return { type: "text", text: String(part.text || "").slice(0, 4000) };
          }
          if (part?.type === "image_url" && typeof part.image_url?.url === "string") {
            const url = part.image_url.url;
            if (url.length > 6 * 1024 * 1024 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) {
              throw new Error("Lampiran foto tidak valid atau terlalu besar.");
            }
            return { type: "image_url", image_url: { url } };
          }
          return null;
        }).filter(Boolean);
      } else {
        content = String(m.content || "").slice(0, 4000);
      }
      return {
        role: m.role === "assistant" ? "assistant" : "user",
        content
      };
    });

    const response = await fetch(
      `${API_BASE_URL}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: MODEL,
          temperature: 0.7,
          messages: [
            {
              role: "system",
              content: "Kamu adalah DewasaAI, asisten berbahasa Indonesia yang ramah, matang, dan membantu pengguna dewasa. Bahas topik sensitif dan kesehatan seksual secara bertanggung jawab, edukatif, dan tidak menghakimi. Patuhi kebijakan keselamatan penyedia model. Jangan membantu eksploitasi, kekerasan seksual, konten seksual yang melibatkan anak atau orang yang tidak dapat memberi persetujuan, atau tindakan ilegal/berbahaya."
            },
            ...safeMessages
          ]
        }),
        signal: AbortSignal.timeout(45000)
      }
    );

    const rawBody = await response.text();
    let data = {};
    try { data = JSON.parse(rawBody); } catch (_) {}

    if (!response.ok) {
      const detail = data.error?.message || data.message || rawBody.slice(0, 500);
      const upstreamStatus = [429, 500, 502, 503, 504].includes(response.status) ? 503 : 502;
      return res.status(upstreamStatus).json({
        error: response.status === 503
          ? "Layanan Gemini sedang sibuk (503). Coba lagi beberapa saat; naskah Anda tidak hilang."
          : `Gemini HTTP ${response.status}: ${detail || "Penyedia AI menolak permintaan."}`
      });
    }

    return res.status(200).json({
      reply: data.choices?.[0]?.message?.content || "Maaf, belum ada jawaban."
    });

  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || /timed? ?out|timeout|aborted/i.test(error?.message || "");
    return res.status(timedOut ? 504 : 500).json({
      error: timedOut
        ? "AI tidak merespons dalam 45 detik (timeout). Pesan Anda belum mendapat jawaban. Tunggu sebentar lalu kirim ulang."
        : (error.message || "Permintaan tidak dapat diproses.")
    });
  }
}
