export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  const API_KEY = process.env.API_KEY || "";
  const API_BASE_URL = (
    process.env.API_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  ).replace(/\/$/, "");
  const MODEL = "gemini-3.5-flash-lite";

  if (!API_KEY) {
    return res.status(503).json({ error: "Mesin Gemini belum dikonfigurasi." });
  }

  try {
    const prompt = String(req.body?.prompt || "").trim();
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];

    if (!prompt) {
      return res.status(400).json({ error: "Deskripsi gambar wajib diisi." });
    }
    if (prompt.length > 2048) {
      return res.status(400).json({ error: "Deskripsi gambar maksimal 2048 karakter." });
    }

    const context = messages.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").slice(0, 2000)
    }));

    const response = await fetch(`${API_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content: "You are an expert visual prompt writer for a text-to-image model. Use the conversation history only to resolve references and preferences relevant to the requested image. The latest image request is the priority and must not be contradicted. Convert it into one clear, detailed, visually coherent image prompt in English. Preserve the requested subject, action, setting, composition, clothing, mood, and visual details. Do not invent a different subject or add unrelated objects. Add useful photographic or artistic details only when they support the request. Return only the final image prompt, with no explanation, headings, or quotation marks."
          },
          ...context,
          { role: "user", content: `Create an image from this request: ${prompt}` }
        ]
      }),
      signal: AbortSignal.timeout(30000)
    });

    const rawBody = await response.text();
    let data = {};
    try { data = JSON.parse(rawBody); } catch (_) {}

    if (!response.ok) {
      const detail = data.error?.message || data.message || rawBody.slice(0, 400);
      return res.status(502).json({
        error: `Gemini HTTP ${response.status}: ${detail || "Gagal menyusun deskripsi gambar."}`
      });
    }

    const imagePrompt = data.choices?.[0]?.message?.content?.trim();
    if (!imagePrompt) {
      return res.status(502).json({ error: "Gemini tidak menghasilkan deskripsi gambar." });
    }

    return res.status(200).json({ prompt: imagePrompt.slice(0, 4000) });
  } catch (error) {
    return res.status(500).json({
      error: error.message || "Gagal menyiapkan deskripsi gambar."
    });
  }
}
