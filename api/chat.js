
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
  // A lighter, generally available Gemini model is used only if the primary model is overloaded.
  const configuredFallback = process.env.FALLBACK_MODEL || "gemini-3.5-flash-lite";
  // Never let a duplicated Vercel env value disable fallback to a distinct model.
  const FALLBACK_MODEL = configuredFallback === MODEL ? "gemini-3.5-flash-lite" : configuredFallback;

  if (!API_KEY || !MODEL) {
    return res.status(503).json({
      error: "Mesin AI belum dihubungkan. Periksa Environment Variables."
    });
  }

  let requestStartedAt = null;
  try {
    const messages = req.body?.messages;

    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({
        error: "Pesan percakapan tidak valid."
      });
    }

    const safeMessages = messages.slice(-6).map((m) => {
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

    // Keep answers responsive: retry once on the primary model, then use a
    // lighter Gemini model if Google explicitly reports temporary overload.
    // Never retry timeouts because the provider may still be processing them.
    const upstreamHost = (() => { try { return new URL(API_BASE_URL).host; } catch { return "invalid-url"; } })();
    requestStartedAt = Date.now();
    console.info("[chat] request started", { model: MODEL, upstreamHost, messageCount: safeMessages.length });

    const requestBody = {
      model: MODEL,
      temperature: 0.6,
      max_tokens: 750,
      stream: true,
      messages: [
        {
          role: "system",
          content: "Kamu adalah DewasaAI, asisten berbahasa Indonesia yang ramah, matang, dan membantu pengguna dewasa. Bahas topik sensitif dan kesehatan seksual secara bertanggung jawab, edukatif, dan tidak menghakimi. Patuhi kebijakan keselamatan penyedia model. Jangan membantu eksploitasi, kekerasan seksual, konten seksual yang melibatkan anak atau orang yang tidak dapat memberi persetujuan, atau tindakan ilegal/berbahaya."
        },
        ...safeMessages
      ]
    };

    let response;
    let activeModel = MODEL;
    const modelAttempts = upstreamHost === "generativelanguage.googleapis.com" && FALLBACK_MODEL !== MODEL
      ? [MODEL, MODEL, FALLBACK_MODEL]
      : [MODEL, MODEL];
    for (let attempt = 0; attempt < modelAttempts.length; attempt++) {
      activeModel = modelAttempts[attempt];
      requestBody.model = activeModel;
      response = await fetch(`${API_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(55000)
      });
      const retryable = [429, 500, 502, 503, 504].includes(response.status);
      if (!retryable || attempt === modelAttempts.length - 1) break;
      const nextModel = modelAttempts[attempt + 1];
      console.warn("[chat] provider busy; trying fallback", {
        status: response.status, model: activeModel, nextModel, upstreamHost,
        elapsedMs: Date.now() - requestStartedAt
      });
      try { await response.body?.cancel(); } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 900));
    }

    if (!response.ok) {
      console.error("[chat] upstream http error", { status: response.status, model: activeModel, upstreamHost, elapsedMs: Date.now() - requestStartedAt });
      const rawBody = await response.text();
      let data = {};
      try { data = JSON.parse(rawBody); } catch (_) {}
      const detail = data.error?.message || data.message || rawBody.slice(0, 500);
      const upstreamStatus = [429, 500, 502, 503, 504].includes(response.status) ? 503 : 502;
      return res.status(upstreamStatus).json({
        error: [429, 500, 502, 503, 504].includes(response.status)
          ? "Layanan AI sedang sibuk. Pesan Anda tetap ada; coba lagi sebentar."
          : `Penyedia AI HTTP ${response.status}: ${detail || "Permintaan ditolak."}`
      });
    }

    if (!response.body) {
      return res.status(502).json({ error: "Penyedia AI tidak mengirim aliran jawaban." });
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    console.info("[chat] upstream connected", { status: response.status, model: activeModel, upstreamHost, firstByteWaitMs: Date.now() - requestStartedAt });
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
    } finally {
      res.end();
      console.info("[chat] stream finished", { model: activeModel, upstreamHost, elapsedMs: Date.now() - requestStartedAt });
    }

  } catch (error) {
    console.error("[chat] upstream request failed", { model: activeModel || MODEL, elapsedMs: typeof requestStartedAt === "number" ? Date.now() - requestStartedAt : null, errorName: error?.name, errorMessage: error?.message });
    if (res.headersSent) {
      res.end();
      return;
    }
    const timedOut = error?.name === "TimeoutError" || /timed? ?out|timeout|aborted/i.test(error?.message || "");
    return res.status(timedOut ? 504 : 500).json({
      error: timedOut
        ? "Penyedia AI tidak merespons dalam 55 detik. Koneksi ke server berhasil, tetapi layanan AI belum membalas. Coba lagi sebentar."
        : (error.message || "Permintaan tidak dapat diproses.")
    });
  }
}
