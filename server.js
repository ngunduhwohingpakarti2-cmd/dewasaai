import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_BASE_URL = (process.env.API_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, "");
const API_KEY = process.env.API_KEY || "";
const MODEL = process.env.MODEL || "gemini-3.8-flash";
const requestBuckets = new Map();
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE || 15);
const mime = {".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json", ".png":"image/png", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json"};
function send(res,status,data,type="application/json; charset=utf-8") { res.writeHead(status,{"Content-Type":type,"X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","X-Frame-Options":"DENY"}); res.end(typeof data === "string" ? data : JSON.stringify(data)); }
async function readBody(req) { let raw=""; for await (const chunk of req) { raw+=chunk; if(raw.length>300_000) throw new Error("Permintaan terlalu besar."); } return JSON.parse(raw || "{}"); }
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,`http://${req.headers.host||"localhost"}`);
 if(req.method==="GET" && url.pathname==="/api/status") return send(res,200,{configured:Boolean(API_KEY&&MODEL),model:MODEL||null,mode:API_KEY&&MODEL?"connected":"setup-required"});
 if(req.method==="POST" && url.pathname==="/api/chat") {
  const ip=(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"unknown").toString().split(",")[0].trim();
  const now=Date.now(); const recent=(requestBuckets.get(ip)||[]).filter(t=>now-t<60_000);
  if(recent.length>=RATE_LIMIT) return send(res,429,{error:"Batas pesan sementara tercapai. Coba lagi sebentar."});
  recent.push(now); requestBuckets.set(ip,recent);
  try {
   const body=await readBody(req);
   if(!Array.isArray(body.messages)||!body.messages.length) return send(res,400,{error:"Pesan percakapan tidak valid."});
   if(!API_KEY||!MODEL) return send(res,503,{error:"Mesin AI belum dihubungkan. Atur API_KEY dan MODEL pada konfigurasi server; kunci API jangan dimasukkan ke aplikasi."});
   const messages=body.messages.slice(-16).map(m=>({role:m.role==="assistant"?"assistant":"user",content:String(m.content||"").slice(0,8000)}));
   const upstream=await fetch(`${API_BASE_URL}/chat/completions`,{method:"POST",headers:{"Authorization":`Bearer ${API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:MODEL,temperature:0.7,messages:[{role:"system",content:"Kamu adalah DewasaAI, asisten berbahasa Indonesia yang ramah, matang, dan membantu pengguna dewasa. Bahas topik sensitif dan kesehatan seksual secara bertanggung jawab, edukatif, dan tidak menghakimi. Patuhi kebijakan keselamatan penyedia model. Jangan membantu eksploitasi, kekerasan seksual, konten seksual yang melibatkan anak atau orang yang tidak dapat memberi persetujuan, atau tindakan ilegal/berbahaya."},...messages]}),signal:AbortSignal.timeout(45_000)});
   const data=await upstream.json().catch(()=>({}));
   if(!upstream.ok) return send(res,502,{error:data.error?.message||"Penyedia AI sedang bermasalah. Periksa konfigurasi dan kuota."});
   return send(res,200,{reply:data.choices?.[0]?.message?.content||"Maaf, belum ada jawaban."});
  } catch(e) { return send(res,400,{error:e.message||"Permintaan tidak dapat diproses."}); }
 }
 let pathname=decodeURIComponent(url.pathname); if(pathname==="/") pathname="/index.html";
 const publicDir=path.join(__dirname,"public"); const target=path.resolve(publicDir,"."+pathname);
 if(!target.startsWith(publicDir+path.sep)) return send(res,403,"Forbidden","text/plain; charset=utf-8");
 fs.readFile(target,(err,data)=>{if(err)return send(res,404,"Tidak ditemukan","text/plain; charset=utf-8");send(res,200,data,mime[path.extname(target)]||"application/octet-stream");});
});
server.listen(PORT,()=>console.log(`DewasaAI berjalan di http://localhost:${PORT}`));
