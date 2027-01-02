
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const API_BASE_URL = (
  process.env.API_BASE_URL ||
  "https://generativelanguage.googleapis.com/v1beta/openai"
).replace(/\/$/, "");

const API_KEY = process.env.API_KEY || "";
const MODEL = process.env.MODEL || "";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json"
};

function send(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff"
  });

  res.end(
    Buffer.isBuffer(data)
      ? data
      : typeof data === "string"
        ? data
        : JSON.stringify(data)
  );
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 300000) throw new Error("Permintaan terlalu besar.");
  }
  return JSON.parse(raw || "{}");
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/status") {
    return send(res, 200, {
      configured: Boolean(API_KEY && MODEL),
      model: MODEL || null,
      mode: API_KEY && MODEL ? "connected" : "setup-required"
    });
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    try {
      const body = await readBody(req);

      if (!Array.isArray(body.messages) || !body.messages.length) {
        return send(res, 400, { error: "Pesan tidak valid." });
      }

      if (!API_KEY || !MODEL) {
        return send(res, 503, { error: "API_KEY atau MODEL belum diatur." });
      }

      const messages = body.messages.slice(-16).map(m => {
        const content = typeof m.content === "string"
          ? m.content.slice(0, 8000)
          : Array.isArray(m.content)
            ? m.content.slice(0, 4).map(part => {
                if (part?.type === "text") return { type: "text", text: String(part.text || "").slice(0, 8000) };
                if (part?.type === "image_url" && typeof part.image_url?.url === "string" &&
                    /^data:image\/(jpeg|png|webp);base64,/i.test(part.image_url.url) &&
                    part.image_url.url.length <= 1_500_000) {
                  return { type: "image_url", image_url: { url: part.image_url.url, detail: "low" } };
                }
                return null;
              }).filter(Boolean)
            : "";
        return { role: m.role === "assistant" ? "assistant" : "user", content };
      });

      const response = await fetch(`${API_BASE_URL}/chat/completions`, {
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
              content: "Kamu adalah DewasaAI, asisten berbahasa Indonesia yang ramah dan membantu secara bertanggung jawab."
            },
            ...messages
          ]
        }),
        signal: AbortSignal.timeout(45000)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return send(res, 502, {
          error: data.error?.message || "Penyedia AI sedang bermasalah."
        });
      }

      return send(res, 200, {
        reply: data.choices?.[0]?.message?.content || "Belum ada jawaban."
      });

    } catch (error) {
      return send(res, 500, { error: error.message || "Terjadi kesalahan." });
    }
  }

  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";

  const publicDir = path.join(__dirname, "public");
  const target = path.resolve(publicDir, "." + pathname);

  if (!target.startsWith(publicDir + path.sep)) {
    return send(res, 403, "Forbidden", "text/plain");
  }

  fs.readFile(target, (err, data) => {
    if (err) {
      return send(res, 404, "Tidak ditemukan", "text/plain; charset=utf-8");
    }

    send(res, 200, data, mime[path.extname(target)] || "application/octet-stream");
  });
});

server.listen(PORT, () => {
  console.log(`DewasaAI berjalan di port ${PORT}`);
});
