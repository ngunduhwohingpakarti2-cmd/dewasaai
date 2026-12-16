
export default function handler(req, res) {
  const API_KEY = process.env.API_KEY || "";
  const MODEL = process.env.MODEL || "";
  const IMAGE_API_KEY = process.env.AGNES_API_KEY || "";
  const EROQ_API_KEY = process.env.EROQ_API_KEY || "";
  const AGNES_API_KEY = process.env.AGNES_API_KEY || "";
  const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
  const JSON2VIDEO_API_KEY = process.env.JSON2VIDEO_API_KEY || "";

  res.setHeader("Cache-Control", "no-store");

  return res.status(200).json({
    configured: Boolean(API_KEY && MODEL),
    model: MODEL || null,
    mode: API_KEY && MODEL ? "connected" : "setup-required",
    imageConfigured: Boolean(IMAGE_API_KEY),
    openaiImageConfigured: Boolean(OPENAI_API_KEY),
    openaiImageModel: OPENAI_API_KEY ? "gpt-image-2.6-flare" : null,
    imageModel: IMAGE_API_KEY ? "agnes-image-2.1-flash" : null,
    eroqImageConfigured: Boolean(EROQ_API_KEY),
    eroqImageModel: EROQ_API_KEY ? "eroq-phone-uncensored" : null,
    videoConfigured: Boolean(AGNES_API_KEY),
    videoModel: AGNES_API_KEY ? "agnes-video-2.5-flash" : null,
    textVideoFallbackConfigured: Boolean(JSON2VIDEO_API_KEY),
    textVideoFallbackModel: JSON2VIDEO_API_KEY ? "json2video-text-scenes" : null
  });
}

// Ensure the latest Agnes video status fields are deployed.
