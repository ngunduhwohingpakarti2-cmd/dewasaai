const GENERATE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const EDIT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const ALLOWED_ORIGIN = "https://dewasaai.vercel.app";
const MAX_PROMPT_LENGTH = 4000;
const SIZES = { portrait: { width: 384, height: 576 }, square: { width: 576, height: 576 }, landscape: { width: 576, height: 384 } };
const EDIT_SIZES = { portrait: { width: 320, height: 480 }, square: { width: 480, height: 480 }, landscape: { width: 480, height: 320 } };
const MAX_IMAGE_BASE64_LENGTH = 8000000;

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
        model: GENERATE_MODEL,
        models: { generate: GENERATE_MODEL, edit: EDIT_MODEL },
        defaultImage: { width: 512, height: 768, orientation: "portrait", steps: 4, guidance: 4.5 },
        editOutput: { portrait: "320x480", square: "480x480", landscape: "480x320" },
        supportedModes: ["generate", "edit"],
        freeTier: {
          plan: "Workers Free",
          dailyNeurons: 10000,
          note: "Generation and editing both use Klein 4B to conserve the 10,000-neuron daily free allowance. Actual image count depends on output and reference-image dimensions."
        },
        usage: "POST JSON { prompt, mode?, imageBase64?, aspectRatio? }"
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
      const mode = body.mode === "edit" ? "edit" : "generate";
      const ratio = ["portrait", "square", "landscape"].includes(body.aspectRatio) ? body.aspectRatio : "portrait";
      const { width, height } = mode === "edit" ? EDIT_SIZES[ratio] : SIZES[ratio];

      if (!prompt) {
        return json({ error: "Prompt gambar wajib diisi." }, 400);
      }
      if (prompt.length > MAX_PROMPT_LENGTH) {
        return json({ error: `Prompt maksimal ${MAX_PROMPT_LENGTH} karakter.` }, 400);
      }

      // FLUX.2 Klein 4B requires multipart form data and uses a fixed 4-step process.
      const form = new FormData();
      // Send the user's prompt without automatic anatomy/pose additions.
      // Extra appended wording can change intent and may cause false-positive moderation.
      form.set("prompt", prompt);
      form.set("width", String(width));
      form.set("height", String(height));
      form.set("guidance", "4.5");

      if (mode === "edit") {
        if (typeof body.imageBase64 !== "string" || !body.imageBase64) return json({ error: "Foto referensi untuk diedit belum tersedia." }, 400);
        if (body.imageBase64.length > MAX_IMAGE_BASE64_LENGTH) return json({ error: "Foto terlalu besar untuk diedit." }, 413);
        const clean = body.imageBase64.includes(",") ? body.imageBase64.slice(body.imageBase64.indexOf(",") + 1) : body.imageBase64;
        const raw = atob(clean);
        const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
        const mime = ["image/png", "image/jpeg", "image/webp"].includes(body.imageMimeType) ? body.imageMimeType : "image/jpeg";
        form.set("input_image_0", new Blob([bytes], { type: mime }), "reference-image");
      }

      const formResponse = new Response(form);
      const model = mode === "edit" ? EDIT_MODEL : GENERATE_MODEL;
      const result = await env.AI.run(model, {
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
      const message = error && error.message ? error.message : "Gagal membuat gambar.";
      const flagged = /3030|flagged|sexual|moderation|safety/i.test(message);
      const timedOut = /signal timed out|timed out|timeout|deadline exceeded|aborted/i.test(message);
      return json({
        error: flagged
          ? "Permintaan ditolak oleh moderasi model (kode 3030). Prompt dikirim tanpa tambahan otomatis dari Worker. Coba deskripsi non-eksplisit; moderasi tidak dapat dinonaktifkan."
          : timedOut
            ? "Layanan AI melewati batas waktu saat memproses foto. Foto asli tidak diubah. Tunggu sebentar sebelum mencoba lagi."
            : message,
        code: flagged ? "MODEL_MODERATION" : timedOut ? "AI_TIMEOUT" : "IMAGE_GENERATION_ERROR"
      }, flagged ? 422 : timedOut ? 504 : 500);
    }
  }
};
