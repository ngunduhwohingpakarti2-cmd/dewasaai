
export default function handler(req, res) {
  const API_KEY = process.env.API_KEY || "";
  const MODEL = process.env.MODEL || "";

  res.setHeader("Cache-Control", "no-store");

  return res.status(200).json({
    configured: Boolean(API_KEY && MODEL),
    model: MODEL || null,
    mode: API_KEY && MODEL ? "connected" : "setup-required"
  });
}
