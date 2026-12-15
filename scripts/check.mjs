import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const root = process.cwd();
const failures = [];
const passed = [];
const read = (path) => {
  const full = join(root, path);
  assert.ok(existsSync(full), `File wajib tidak ditemukan: ${path}`);
  return readFileSync(full, "utf8");
};
const check = (name, fn) => {
  try {
    fn();
    passed.push(name);
    console.log("PASS  " + name);
  } catch (error) {
    failures.push(name + ": " + error.message);
    console.error("FAIL  " + name + " — " + error.message);
  }
};

function collectJavaScript(dir) {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return collectJavaScript(path);
    return entry.isFile() && path.endsWith(".js") ? [path] : [];
  });
}

check("Sintaks seluruh file JavaScript", () => {
  const files = [
    "server.js",
    ...collectJavaScript("api"),
    ...collectJavaScript("public"),
    ...collectJavaScript("cloudflare"),
    ...collectJavaScript("scripts")
  ];
  assert.ok(files.length > 0, "Tidak ada file JavaScript yang ditemukan.");
  for (const file of files) {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(result.status, 0, `${file}: ${result.stderr || result.stdout}`);
  }
});

check("Konfigurasi model chat memiliki nilai default", () => {
  const source = read("api/chat.js");
  assert.match(source, /const MODEL\s*=\s*process\.env\.MODEL\s*\|\|/);
});

check("Mode video didefinisikan sebelum dipakai", () => {
  const source = read("api/video.js");
  assert.match(source, /const mode\s*=\s*body\.mode/);
  assert.match(source, /if \(mode === "keyframe"/);
});

check("Polling Cloudinary tidak bergantung pada kunci Agnes", () => {
  const source = read("api/video.js");
  const cloudinaryBranch = source.indexOf('if (req.query?.provider === "cloudinary")');
  const agnesGuard = source.indexOf('if (!apiKey) return res.status(503)', cloudinaryBranch);
  const agnesRequest = source.indexOf('BASE_URL + "/agnesapi?video_id=', cloudinaryBranch);
  assert.ok(cloudinaryBranch >= 0, "Cabang polling Cloudinary tidak ditemukan.");
  assert.ok(agnesGuard > cloudinaryBranch && agnesGuard < agnesRequest,
    "Pemeriksaan kunci Agnes harus dilakukan hanya setelah cabang Cloudinary.");
});

check("Fallback animasi Agnes ke Cloudinary tersedia", () => {
  const source = read("public/app.js");
  assert.match(source, /force_provider:\s*"cloudinary"/);
  assert.match(source, /provider === "cloudinary"/);
  assert.match(source, /fallbackUsed/);
});

check("Foto karakter otomatis disimpan", () => {
  const source = read("public/app.js");
  assert.match(source, /localStorage\.setItem\(["']dewasaai-character["']/);
  assert.ok(source.includes("Foto karakter otomatis tersimpan di perangkat ini."));
});

check("Naskah otomatis diteruskan ke studio adegan", () => {
  const source = read("public/app.js");
  assert.match(source, /function sendVideoPackageToSceneStudio\(/);
  assert.match(source, /sendVideoPackageToSceneStudio\(latestVideoPackage\)/);
  assert.match(source, /splitScriptBtn\.click\(\)/);
});

check("Render dibatalkan jika audio narasi gagal dibaca", () => {
  const source = read("public/app.js");
  assert.ok(source.includes("Audio narasi gagal dibaca. Render dibatalkan agar video tidak menjadi bisu:"));
});

check("Service worker menggunakan versi cache yang memiliki identitas", () => {
  const source = read("public/sw.js");
  assert.match(source, /const CACHE = "dewasaai-v\d+"/);
});


check("Foto dari chat dan menu karakter sama-sama tersimpan", () => {
  const source = read("public/app.js");
  assert.match(source, /chatPhotoFile\.addEventListener\(["']change["']/);
  assert.match(source, /characterFile\.addEventListener\(["']change["']/);
  assert.ok((source.match(/localStorage\.setItem\(["']dewasaai-character["']/g) || []).length >= 3,
    "Kedua jalur unggah dan tombol simpan harus menulis referensi karakter.");
  assert.match(source, /localStorage\.getItem\(["']dewasaai-character["']/);
});

check("Naskah AI dan draf lokal sama-sama dikirim ke pemecah adegan", () => {
  const source = read("public/app.js");
  assert.match(source, /latestVideoPackage\s*=\s*data\.reply[\s\S]{0,350}sendVideoPackageToSceneStudio\(latestVideoPackage\)/);
  assert.match(source, /latestVideoPackage\s*=\s*localDraft[\s\S]{0,350}sendVideoPackageToSceneStudio\(latestVideoPackage\)/);
  assert.match(source, /sceneScript\.dispatchEvent\(new Event\(["']input["']/);
  assert.match(source, /splitScriptBtn\.click\(\)/);
});

check("Audio narasi otomatis dibuat sebelum render bila adegan memiliki narasi", () => {
  const source = read("public/app.js");
  assert.match(source, /if \(hasNarration && \(!audioInput\.files \|\| !audioInput\.files\[0\]\)\)[\s\S]{0,250}await createProductionAudio\(\)/);
  assert.match(source, /dewasaai:generate-production-audio/);
  assert.match(source, /audioInput\.files\s*=\s*transfer\.files/);
});

check("Subtitle setiap adegan digambar selama render", () => {
  const source = read("public/app.js");
  assert.match(source, /function drawCaption\(/);
  assert.match(source, /drawCaption\(ctx, scene\.caption \|\| scene\.narration/);
  assert.match(source, /sceneWeights[\s\S]{0,500}scene\.renderSeconds/);
});

check("Kegagalan audio menghentikan render dan ditampilkan ke pengguna", () => {
  const source = read("public/app.js");
  assert.ok(source.includes("Render dihentikan agar video tidak bisu."));
  assert.ok(source.includes("Audio narasi gagal dibaca. Render dibatalkan agar video tidak menjadi bisu:"));
  assert.match(source, /catch \(error\) \{[\s\S]{0,180}status\.textContent = "Render gagal:/);
});


check("Animasi foto tidak diganti video zoom lokal saat AI gagal", () => {
  const source = read("public/app.js");
  assert.ok(source.includes("Tidak dibuat video zoom pengganti."));
  const photoFailure = source.indexOf('if (selectedPhoto) {', source.indexOf('catch (submitError)'));
  const noZoom = source.indexOf("Tidak dibuat video zoom pengganti.", photoFailure);
  const localFallback = source.indexOf('status.textContent = "Layanan AI tidak tersedia. Membuat cadangan video teks lokal', photoFailure);
  assert.ok(photoFailure >= 0 && noZoom > photoFailure && localFallback > noZoom,
    "Kegagalan animasi foto harus dihentikan sebelum cadangan teks lokal.");
});

check("Polling video tahap 6 mengenali Cloudinary dan fallback setelah Agnes gagal", () => {
  const source = read("public/app.js");
  assert.match(source, /provider === "cloudinary"[\s\S]{0,180}provider=cloudinary/);
  assert.match(source, /force_provider:\s*"cloudinary"/);
  assert.match(source, /fallbackUsed = provider === "cloudinary"/);
});

check("Audio gagal dibaca menghentikan cadangan video teks", () => {
  const source = read("public/app.js");
  assert.ok(source.includes("Audio narasi gagal dibaca. Render cadangan dibatalkan agar video tidak bisu:"));
  assert.match(source, /catch \(audioError\) \{[\s\S]{0,250}throw new Error\("Audio narasi gagal dibaca/);
});

check("Petunjuk generator video menyebut fallback Cloudinary yang benar", () => {
  const source = read("public/index.html");
  assert.ok(source.includes("Cloudinary"));
  assert.ok(!source.includes("JSON2Video membuat cadangan berupa kartu teks animasi"));
  assert.ok(source.toLowerCase().includes("video zoom pengganti"));
});

check("Generator gambar menggunakan Agnes dan tidak memanggil fal", () => {
  const source = read("api/image.js");
  assert.match(source, /AGNES_API_KEY/);
  assert.ok(source.includes("agnes-image-2.1-flash"));
  assert.ok(source.includes("/v1/images/generations"));
  assert.ok(!source.includes("fal.run"));
});
check("Status gambar melaporkan model Agnes", () => {
  const source = read("api/status.js");
  assert.ok(source.includes('imageModel: IMAGE_API_KEY ? "agnes-image-2.1-flash" : null'));
});
check("Antarmuka dan cache menampilkan generator Agnes", () => {
  const app = read("public/app.js");
  const html = read("public/index.html");
  const sw = read("public/sw.js");
  assert.ok(app.includes("Menghubungi Agnes Image 2.1 Flash"));
  assert.ok(html.includes("Buat Gambar via Agnes"));
  assert.ok(sw.includes("dewasaai-v50"));
});


check("Eroq generator uses server-side key and private fictional-only requests", () => {
  const source = read("api/eroq-image.js");
  assert.match(source, /process\.env\.EROQ_API_KEY/);
  assert.match(source, /model:\s*"eroq-phone-uncensored"/);
  assert.match(source, /private:\s*true/);
  assert.match(source, /A wholly fictional adult woman, age 25 or older/);
  assert.match(source, /data\.status!==\s*"succeeded"/);
  assert.ok(!source.includes("fal.run"));
});
check("Eroq generator UI is text-only and cache refreshed", () => {
  const app = read("public/app.js");
  const html = read("public/index.html");
  const sw = read("public/sw.js");
  const status = read("api/status.js");
  assert.match(app, /runLocalCharacterPrompt/);
  assert.ok(!app.includes("fetch(\"/api/eroq-image\""));
  assert.match(html, /Susun Prompt Karakter Gratis \(Lokal\)/);
  assert.match(html, /tidak menghubungi Eroq/);
  assert.match(status, /eroqImageConfigured/);
  assert.match(sw, /dewasaai-v50/);
});

console.log(`\nHasil: ${passed.length} lulus, ${failures.length} gagal.`);
if (failures.length) process.exitCode = 1;
