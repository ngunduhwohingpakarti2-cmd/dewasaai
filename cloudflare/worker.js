const MODEL = "@cf/black-forest-labs/flux-2-dev";
const ALLOWED_ORIGIN = "https://dewasaai.vercel.app";
const MAX_PROMPT_LENGTH = 4000;
const IMAGE_WIDTH = 1024;
const IMAGE_HEIGHT = 768;
// FLUX.2 [dev] supports more steps for higher detail.
// 12 steps is a compromise between quality, speed, and the free daily allocation.
const IMAGE_STEPS = 12;

function cors() {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...cors()
    }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({
        service: "DewasaAI Image API",
        status: "ready",
        model: MODEL,
        image: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, steps: IMAGE_STEPS },
        freeTier: {
          plan: "Workers Free",
          dailyNeurons: 10000,
          note: "Actual image count depends on image dimensions and inference usage."
        },
        usage: "POST JSON { prompt: string }"
      });
    }

    if (request.method !== "POST") {
      return json({ error: "Metode tidak diizinkan." }, 405);
    }

    if (!env.AI) {
      return json({ error: "Workers AI binding AI belum terhubung." }, 503);
    }

    try {
      const body = await request.json();
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

      if (!prompt) {
        return json({ error: "Prompt gambar wajib diisi." }, 400);
      }
      if (prompt.length > MAX_PROMPT_LENGTH) {
        return json({ error: `Prompt maksimal ${MAX_PROMPT_LENGTH} karakter.` }, 400);
      }

      // FLUX.2 [dev] requires multipart form data, including text-only requests.
      const form = new FormData();
      form.set("prompt", prompt);
      form.set("steps", String(IMAGE_STEPS));
      form.set("width", String(IMAGE_WIDTH));
      form.set("height", String(IMAGE_HEIGHT));

      const multipartRequest = new Request("https://dewasaai-image.invalid/generate", {
        method: "POST",
        body: form
      });
      const contentType = multipartRequest.headers.get("content-type");
      const result = await env.AI.run(MODEL, {
        multipart: {
          body: multipartRequest.body,
          contentType
        }
      });

      if (!result || !result.image) {
        return json({ error: "Model tidak mengembalikan gambar." }, 502);
      }

      return json({
        image: `data:image/png;base64,${result.image}`,
        model: MODEL,
        width: IMAGE_WIDTH,
        height: IMAGE_HEIGHT
      });
    } catch (error) {
      return json({
        error: error && error.message ? error.message : "Gagal membuat gambar."
      }, 500);
    }
  }
};
