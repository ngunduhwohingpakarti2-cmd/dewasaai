
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  const API_KEY = process.env.API_KEY || "";
  const API_BASE_URL = (
    process.env.API_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  ).replace(/\/$/, "");
  const MODEL = process.env.MODEL || "";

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

    // Kirim konteks terbaru secukupnya agar permintaan lebih ringan.
    const safeMessages = messages.slice(-10).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").slice(0, 5000)
    }));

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
          temperature: 0.5,
          max_tokens: 600,
          messages: [
            {
              role: "system",
              content: "Kamu adalah DewasaAI, asisten berbahasa Indonesia yang ramah, matang, dan membantu pengguna dewasa. Jawab langsung, jelas, dan ringkas kecuali pengguna meminta penjelasan panjang. Bahas topik sensitif dan kesehatan seksual secara bertanggung jawab, edukatif, dan tidak menghakimi. Patuhi kebijakan keselamatan penyedia model. Jangan membantu eksploitasi, kekerasan seksual, konten seksual yang melibatkan anak atau orang yang tidak dapat memberi persetujuan, atau tindakan ilegal/berbahaya."
            },
            ...safeMessages
          ]
        }),
        signal: AbortSignal.timeout(45000)
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(502).json({
        error: data.error?.message || "Penyedia AI sedang bermasalah. Periksa konfigurasi dan kuota."
      });
    }

    return res.status(200).json({
      reply: data.choices?.[0]?.message?.content || "Maaf, belum ada jawaban."
    });

  } catch (error) {
    return res.status(500).json({
      error: error.message || "Permintaan tidak dapat diproses."
    });
  }
}
