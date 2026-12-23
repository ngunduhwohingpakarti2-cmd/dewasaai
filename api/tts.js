export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Gunakan metode POST." });
  }

  const apiKey = process.env.API_KEY || "";
  if (!apiKey) return res.status(503).json({ error: "API_KEY Gemini belum tersedia di Vercel." });

  const allowedVoices = new Set(["Achernar","Achird","Algenib","Algieba","Alnilam","Aoede","Autonoe","Callirrhoe","Charon","Despina","Enceladus","Erinome","Fenrir","Gacrux","Iapetus","Kore","Laomedeia","Leda","Orus","Puck","Pulcherrima","Rasalgethi","Sadachbia","Sadaltager","Schedar","Sulafat","Umbriel","Vindemiatrix","Zephyr","Zubenelgenubi"]);
  const adultVoice = String(req.body?.adultVoice || "Kore");
  if (!allowedVoices.has(adultVoice)) return res.status(400).json({ error: "Pilihan suara dewasa tidak dikenal." });

  let segments = Array.isArray(req.body?.segments) ? req.body.segments : null;
  if (!segments) {
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "Teks narasi masih kosong." });
    segments = [{text, speaker:String(req.body?.style || "Narator")}];
  }
  segments = segments.map(item => ({
    text: String(item?.text || "").trim(),
    speaker: String(item?.speaker || "Narator")
  })).filter(item => item.text);
  if (!segments.length) return res.status(400).json({ error: "Teks narasi masih kosong." });
  const totalLength = segments.reduce((sum, item) => sum + item.text.length, 0);
  if (totalLength > 6000) return res.status(413).json({ error: "Narasi maksimal 6.000 karakter. Ringkas naskah terlebih dahulu." });
  if (segments.length > 40) return res.status(413).json({ error: "Maksimal 40 bagian dialog dalam satu proses." });

  const hasChild = segments.some(item => /^(anak|nadin|bocah|putra|putri)$/i.test(item.speaker));
  const hasAdult = segments.some(item => !/^(anak|nadin|bocah|putra|putri)$/i.test(item.speaker));
  const voiceFor = speaker => /^(anak|nadin|bocah|putra|putri)$/i.test(speaker) ? "Anak" : "Dewasa";
  const styleFor = speaker => {
    if (/^(anak|nadin|bocah|putra|putri)$/i.test(speaker)) {
      return "Suara karakter anak perempuan fiktif yang ceria, spontan, ekspresif, ringan, artikulasi jelas, tempo alami; jangan dibuat seperti orang dewasa yang meninggikan pitch.";
    }
    if (/^(ibu|mama|bunda)$/i.test(speaker)) {
      return "Suara perempuan dewasa yang hangat, lembut, penuh perhatian, ekspresif, seperti percakapan sehari-hari bahasa Indonesia.";
    }
    if (/^(ayah|bapak)$/i.test(speaker)) {
      return "Suara laki-laki dewasa yang tenang, ramah, hangat, dan natural dalam percakapan bahasa Indonesia.";
    }
    return "Narator dewasa yang jelas, hangat, enak didengar, dengan intonasi bercerita alami bahasa Indonesia.";
  };

  const parts = segments.map(item => ({
    text: item.text,
    speechMetadata: {
      ...(hasChild && hasAdult ? {speaker: voiceFor(item.speaker)} : {}),
      style: styleFor(item.speaker)
    }
  }));
  const speechConfig = hasChild && hasAdult
    ? {multiSpeakerVoiceConfig:{speakerVoiceConfigs:[
        {speaker:"Anak",voiceConfig:{voice:"Puck"}},
        {speaker:"Dewasa",voiceConfig:{voice:adultVoice}}
      ]}}
    : {voiceConfig:{voice:hasChild ? "Puck" : adultVoice}};

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        contents: [{role:"user",parts}],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig,
          responseFormat: [{audio:{mimeType:"AUDIO_WAV",sampleRate:24000}}]
        }
      }),
      signal: AbortSignal.timeout(120000)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.error?.message || "Gemini TTS menolak permintaan.";
      const status = response.status === 429 ? 429 : response.status === 403 ? 403 : 502;
      return res.status(status).json({error:message + (status === 429 ? " Kuota atau batas permintaan TTS mungkin habis; tidak ada layanan berbayar lain yang otomatis digunakan." : "")});
    }

    const audioPart = (data.candidates?.[0]?.content?.parts || []).find(item => item.inlineData?.data);
    if (!audioPart) return res.status(502).json({error:"Model TTS tidak mengembalikan audio. Coba ringkas dialog."});
    const audio = Buffer.from(audioPart.inlineData.data,"base64");
    if (audio.length < 1000) return res.status(502).json({error:"Audio yang dihasilkan tidak lengkap."});

    res.setHeader("Content-Type","audio/wav");
    res.setHeader("Content-Disposition",'attachment; filename="dewasaai-dialog-ai.wav"');
    return res.status(200).send(audio);
  } catch (error) {
    return res.status(500).json({error:error.name === "TimeoutError" ? "Pembuatan audio terlalu lama. Coba lagi dengan naskah lebih singkat." : "Gagal membuat audio TTS: " + (error.message || "Kesalahan server.")});
  }
}
