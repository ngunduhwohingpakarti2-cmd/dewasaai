const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const ALLOWED_ORIGIN = "https://dewasaai.vercel.app";

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return json({
        service: "DewasaAI Image API",
        status: "ready",
        model: MODEL,
        usage: "POST JSON { \"prompt\": \"describe an image\" }"
      }, 200, origin);
    }

    if (request.method !== "POST") {
      return json({ error: "Metode tidak diizinkan." }, 405, origin);
    }

    if (!env.AI) {
      return json({ error: "Workers AI binding AI belum terhubung." }, 503, origin);
    }

    try {
      const body = await request.json();
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) return json({ error: "Prompt gambar wajib diisi." }, 400, origin);
      if (prompt.length > 2048) {
        return json({ error: "Prompt maksimal 2048 karakter." }, 400, origin);
      }

      const result = await env.AI.run(MODEL, { prompt, steps: 4 });
      if (!result || !result.image) {
        return json({ error: "Model tidak mengembalikan gambar." }, 502, origin);
      }

      return json({
        image: `data:image/jpeg;base64,${result.image}`,
        model: MODEL
      }, 200, origin);
    } catch (error) {
      return json({
        error: error && error.message ? error.message : "Gagal membuat gambar."
      }, 500, origin);
    }
  }
};
