const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const ALLOWED_ORIGIN = "https://dewasaai.vercel.app";
const MAX_PROMPT_LENGTH = 4000;
const IMAGE_WIDTH = 512;
const IMAGE_HEIGHT = 384;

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
        image: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, steps: 4 },
        freeTier: {
          plan: "Workers Free",
          dailyNeurons: 10000,
          estimatedImagesPerDay: 50,
          note: "Estimate based on 1024x768 output; actual usage may vary."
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

      // FLUX.2 Klein 4B requires multipart form data and uses a fixed 4-step process.
      const form = new FormData();
      form.set("prompt", prompt);
      form.set("width", String(IMAGE_WIDTH));
      form.set("height", String(IMAGE_HEIGHT));

      const formResponse = new Response(form);
      const result = await env.AI.run(MODEL, {
        multipart: {
          body: formResponse.body,
          contentType: formResponse.headers.get("content-type")
        }
      });

      if (!result || !result.image) {
        return json({ error: "Model tidak mengembalikan gambar." }, 502);
      }

      const binary = Uint8Array.from(atob(result.image), (char) => char.charCodeAt(0));
      return new Response(binary, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          ...cors()
        }
      });
    } catch (error) {
      return json({
        error: error && error.message ? error.message : "Gagal membuat gambar."
      }, 500);
    }
  }
};
