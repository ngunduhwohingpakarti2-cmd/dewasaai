// Text-only generator for fictional adult characters. No reference-photo input.
const BASE = "https://eroq.ai/v1";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.EROQ_API_KEY;
  if (!key) return res.status(503).json({error:"EROQ_API_KEY belum dikonfigurasi di Vercel."});
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({error:"Asal permintaan tidak diizinkan."}); } catch { return res.status(403).json({error:"Asal permintaan tidak valid."}); } }
  if (req.method === "POST") {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) return res.status(400).json({error:"Tulis deskripsi karakter fiksi dewasa."});
    if (prompt.length > 2000) return res.status(400).json({error:"Deskripsi maksimal 2.000 karakter."});
    if (/\b(?:anak-anak?|di bawah umur|minor|underage|schoolgirl|schoolboy|teen(?:ager)?|remaja|selebritas|artis|public figure|politisi|tokoh nyata)\b/i.test(prompt)) return res.status(400).json({error:"Gunakan karakter fiksi dewasa, bukan anak di bawah umur atau orang nyata yang dapat dikenali."});
    try {
      const upstream = await fetch(BASE + "/images/generations", {method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:"eroq-phone-uncensored",prompt:"A wholly fictional adult woman, age 25 or older. Invented character, not based on any real person. Anatomically accurate, natural human proportions. If the full body is visible, show exactly two separate natural legs and exactly two feet, with each leg attached correctly to the pelvis and each foot attached to one ankle. Clean, coherent silhouette; realistic skeletal structure and joints. No extra limbs, no duplicated legs or feet, no branching limbs, no fused legs, no malformed anatomy, no distorted joints. "+prompt,aspect:"3:4",private:true,batch:1}),signal:AbortSignal.timeout(30000)});
      const raw = await upstream.text(); let data={}; try{data=JSON.parse(raw)}catch{}
      if(!upstream.ok) return res.status(upstream.status===402?402:502).json({error:"Eroq menolak tugas (HTTP "+upstream.status+"): "+String(data.error?.message||data.message||data.error||raw.slice(0,250))});
      const job=data.jobs?.[0]; if(!job?.id) return res.status(502).json({error:"Eroq tidak memberikan ID tugas."});
      return res.status(202).json({jobId:job.id,creditsSpent:data.usage?.credits_spent??null,creditsRemaining:data.usage?.credits_remaining??null});
    } catch(e){return res.status(502).json({error:e?.message||"Tidak dapat menghubungi Eroq."})}
  }
  if (req.method === "GET") {
    const id=String(req.query?.job_id||""); if(!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) return res.status(400).json({error:"ID tugas tidak valid."});
    try {
      const upstream=await fetch(BASE+"/images/generations/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+key},signal:AbortSignal.timeout(25000)});
      const raw=await upstream.text(); let data={}; try{data=JSON.parse(raw)}catch{}
      if(!upstream.ok) return res.status(502).json({error:data.error?.message||data.message||"Gagal memeriksa tugas Eroq."});
      if(data.status==="failed") return res.status(502).json({status:"failed",error:data.error?.message||data.error?.detail||"Eroq gagal membuat gambar; tugas gagal seharusnya dikembalikan kreditnya."});
      if(data.status!=="succeeded") return res.status(200).json({status:data.status||"processing",phase:data.phase||"queued"});
      const item=data.data?.[0]||{}; let base64=item.b64_json||item.base64||item.image_base64; let mimeType=item.content_type||"image/webp";
      if(!base64&&typeof item.url==="string"&&/^https:\/\//i.test(item.url)){const ir=await fetch(item.url,{signal:AbortSignal.timeout(25000)});if(!ir.ok)return res.status(502).json({error:"Gambar selesai tetapi gagal diunduh."});mimeType=ir.headers.get("content-type")||mimeType;if(!mimeType.startsWith("image/"))return res.status(502).json({error:"Format hasil bukan gambar."});base64=Buffer.from(await ir.arrayBuffer()).toString("base64")}
      if(!base64)return res.status(502).json({error:"Eroq menyelesaikan tugas tanpa data gambar."});
      return res.status(200).json({status:"succeeded",imageBase64:base64,mimeType,creditsSpent:data.usage?.credits_spent??null});
    }catch(e){return res.status(502).json({error:e?.message||"Gagal mengambil hasil gambar Eroq."})}
  }
  res.setHeader("Allow","GET, POST"); return res.status(405).json({error:"Metode tidak diizinkan."});
}