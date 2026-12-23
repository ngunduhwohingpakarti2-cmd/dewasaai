export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Gunakan metode POST." });
  }

  const apiKey = process.env.API_KEY || "";
  if (!apiKey) return res.status(503).json({ error: "API_KEY belum tersedia di Vercel." });

  const text = String(req.body?.text || "").trim();
  const allowedVoices = new Set(["Achernar","Achird","Algenib","Algieba","Alnilam","Aoede","Autonoe","Callirrhoe","Charon","Despina","Enceladus","Erinome","Fenrir","Gacrux","Iapetus","Kore","Laomedeia","Leda","Orus","Puck","Pulcherrima","Rasalgethi","Sadachbia","Sadaltager","Schedar","Sulafat","Umbriel","Vindemiatrix","Zephyr","Zubenelgenubi"]);
  const voice = String(req.body?.voice || "Kore");
  const style = String(req.body?.style || "Narator");
  const delivery = style === "Anak"
    ? "Gunakan karakter suara anak kecil, polos, ceria, artikulasi ringan dan tempo sedikit lebih cepat; tetap jelas dan alami."
    : style === "Ibu"
      ? "Gunakan karakter suara ibu dewasa, wanita matang, lembut, hangat, penuh perhatian, dan tempo sedang."
      : style === "Ayah"
        ? "Gunakan karakter suara ayah dewasa, pria matang, tenang, hangat, dan tempo sedang."
        : "Gunakan suara narator yang jelas, natural, dan tempo sedang.";
  if (!allowedVoices.has(voice)) return res.status(400).json({ error: "Pilihan suara tidak dikenal." });
  if (!text) return res.status(400).json({ error: "Teks narasi masih kosong." });
  if (text.length > 6000) return res.status(413).json({ error: "Narasi maksimal 6.000 karakter. Bagi menjadi beberapa bagian." });

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Bacakan narasi berikut dalam bahasa Indonesia. " + delivery + " Jangan menambahkan kata atau komentar di luar teks.\n\n" + text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } }
        }
      }),
      signal: AbortSignal.timeout(90000)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.error?.message || "Layanan suara gratis menolak permintaan.";
      const status = response.status === 429 ? 429 : response.status === 403 ? 403 : 502;
      return res.status(status).json({ error: message + (status === 429 ? " Kuota gratis atau batas permintaan mungkin habis. Tidak ada layanan berbayar yang akan digunakan." : "") });
    }

    const part = (data.candidates?.[0]?.content?.parts || []).find(item => item.inlineData?.data);
    if (!part) return res.status(502).json({ error: "Model tidak mengembalikan audio. Coba lagi dengan narasi lebih singkat." });

    const audio = Buffer.from(part.inlineData.data, "base64");
    const mime = String(part.inlineData.mimeType || "audio/wav").toLowerCase();
    let wav = audio;
    if (mime.includes("l16") || mime.includes("pcm")) {
      const header = Buffer.alloc(44);
      header.write("RIFF", 0); header.writeUInt32LE(36 + audio.length, 4);
      header.write("WAVE", 8); header.write("fmt ", 12); header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
      header.writeUInt32LE(24000, 24); header.writeUInt32LE(48000, 28);
      header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
      header.write("data", 36); header.writeUInt32LE(audio.length, 40);
      wav = Buffer.concat([header, audio]);
    }

    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Disposition", 'attachment; filename="dewasaai-narasi.wav"');
    return res.status(200).send(wav);
  } catch (error) {
    return res.status(500).json({ error: error.name === "TimeoutError" ? "Pembuatan audio terlalu lama. Coba lagi." : "Gagal membuat audio: " + (error.message || "Kesalahan server.") });
  }
}
