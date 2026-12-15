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

console.log(`\nHasil: ${passed.length} lulus, ${failures.length} gagal.`);
if (failures.length) process.exitCode = 1;
