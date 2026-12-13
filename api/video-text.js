const BASE_URL = "https://api.json2video.com/v2";
function splitPrompt(value) {
  const sentences = value.match(/[^.!?\n]+[.!?]?/g) || [value];
  let parts = sentences.map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) {
    const words = value.trim().split(/\s+/);
    const count = Math.min(4, Math.max(2, Math.ceil(words.length / 12)));
    const size = Math.ceil(words.length / count);
    parts = [];
    for (let i = 0; i < words.length; i += size) parts.push(words.slice(i, i + size).join(" "));
  }
  if (parts.length > 5) {
    const grouped = [];
    const size = Math.ceil(parts.length / 5);
    for (let i = 0; i < parts.length; i += size) grouped.push(parts.slice(i, i + size).join(" "));
    parts = grouped;
  }
  return parts.slice(0, 5);
}
async function readJson(response) { return response.json().catch(() => ({})); }
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const apiKey = process.env.JSON2VIDEO_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "Cadangan video teks belum aktif. Tambahkan JSON2VIDEO_API_KEY di Vercel lalu deploy ulang." });
  if (req.method === "POST") {
    let body;
    try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}); }
    catch { return res.status(400).json({ error: "Format permintaan tidak valid." }); }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 8 || prompt.length > 3000) return res.status(400).json({ error: "Deskripsi video wajib 8–3000 karakter." });
    const totalSeconds = Math.max(4, Math.min(12, Number(body.seconds) || 5));
    const ratio = String(body.aspect_ratio || "9:16");
    const dimensions = ratio === "16:9" ? { width: 1280, height: 720 } : ratio === "1:1" ? { width: 720, height: 720 } : ratio === "3:4" ? { width: 720, height: 960 } : { width: 720, height: 1280 };
    const parts = splitPrompt(prompt);
    const eachDuration = totalSeconds / parts.length;
    const scenes = parts.map((part, index) => ({
      duration: eachDuration,
      "background-color": index % 2 === 0 ? "#101827" : "#18243a",
      elements: [{ type: "text", text: part, style: ["001","002","003","004","005"][index], duration: eachDuration, x: "10%", y: "25%", width: "80%", height: "50%" }]
    }));
    try {
      const upstream = await fetch(BASE_URL + "/movies", { method: "POST", headers: { "x-api-key": apiKey, "Content-Type": "application/json" }, body: JSON.stringify({ resolution: "custom", ...dimensions, quality: "medium", scenes }) });
      const data = await readJson(upstream);
      if (!upstream.ok) return res.status(upstream.status).json({ error: data.message || data.error || "JSON2Video menolak permintaan.", code: data.code || null });
      if (!data.project) return res.status(502).json({ error: "JSON2Video tidak mengembalikan ID render." });
      return res.status(200).json({ project: data.project, status: "queued", mode: "text-animation" });
    } catch (error) { return res.status(502).json({ error: "Tidak dapat menghubungi JSON2Video: " + (error.message || "network error") }); }
  }
  if (req.method === "GET") {
    const project = String(req.query?.project || "").trim();
    if (!/^[a-zA-Z0-9_-]{6,80}$/.test(project)) return res.status(400).json({ error: "ID project tidak valid." });
    try {
      const upstream = await fetch(BASE_URL + "/movies?project=" + encodeURIComponent(project), { headers: { "x-api-key": apiKey } });
      const data = await readJson(upstream);
      if (!upstream.ok) return res.status(upstream.status).json({ error: data.message || data.error || "Gagal memeriksa render." });
      return res.status(200).json(data);
    } catch (error) { return res.status(502).json({ error: "Tidak dapat memeriksa render: " + (error.message || "network error") }); }
  }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Metode tidak didukung." });
}