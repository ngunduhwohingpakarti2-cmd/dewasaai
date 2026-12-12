# DewasaAI MVP 1.2

Aplikasi web responsif/PWA untuk Android dan website. Backend Node.js menghubungkan chat ke Gemini API melalui antarmuka OpenAI-compatible.

## Mesin AI yang dipilih

Default konfigurasi diarahkan ke Google Gemini API: `https://generativelanguage.googleapis.com/v1beta/openai`, model `gemini-3.8-flash`. Google menyediakan tingkat gratis untuk model tertentu dengan batas pemakaian dan ketentuan yang dapat berubah. Kelayakan akun/proyek juga dapat berbeda. Konten dari tingkat gratis dapat digunakan Google untuk meningkatkan produknya; jangan kirim data rahasia atau data pribadi sensitif.

Dokumentasi: https://ai.google.dev/gemini-api/docs/openai dan https://ai.google.dev/gemini-api/docs/pricing

## Setup pertama (perlu dilakukan pemilik aplikasi)

1. Buka https://aistudio.google.com/apikey dan masuk dengan akun Google.
2. Buat API key Gemini. Jangan bagikan key ini kepada siapa pun, termasuk melalui chat.
3. Di lingkungan server/hosting, atur `API_KEY` dengan key tersebut. Jangan menaruhnya di file frontend atau repositori publik.
4. Atur `API_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai` dan `MODEL=gemini-3.8-flash`. Jika model tidak tersedia pada akun, pilih model yang ditampilkan sebagai tersedia di AI Studio dan memiliki harga gratis.
5. Jalankan `npm start`, lalu buka URL aplikasi.

## Jalankan lokal

Membutuhkan Node.js 18 atau lebih baru. Salin `.env.example` ke `.env` (jika hosting mendukung dotenv, gunakan; server bawaan membaca environment variables dari sistem/hosting). Atur variabel di terminal, lalu jalankan `npm start`.

Contoh Linux/macOS:

```bash
API_KEY="KEY_ANDA" API_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai" MODEL="gemini-3.8-flash" npm start
```

Contoh PowerShell:

```powershell
$env:API_KEY="KEY_ANDA"
$env:API_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai"
$env:MODEL="gemini-3.8-flash"
npm start
```

## Status dan keamanan

- Antarmuka chat responsif, gerbang pernyataan usia 18+, PWA/service worker.
- Endpoint `/api/status` menunjukkan apakah API key dan model sudah dikonfigurasi.
- Endpoint `/api/chat` meneruskan percakapan ke model AI; key hanya berada di server.
- Pembatasan awal 15 permintaan per menit per IP (memori proses; perlu limiter terdistribusi untuk skala produksi).
- Batas ukuran pesan, riwayat maksimal 16 pesan, dan timeout upstream 45 detik.
- Gerbang 18+ saat ini hanya pernyataan mandiri, bukan verifikasi usia yang kuat. Sebelum rilis publik perlu verifikasi usia sesuai hukum, autentikasi, kebijakan privasi, syarat penggunaan, moderasi, pelaporan, logging aman, rate limit produksi, dan penghapusan data.
- Model/provider tetap menerapkan kebijakan keselamatan sendiri; aplikasi tidak dapat menjamin semua permintaan dewasa akan diizinkan.
- Belum ada login, database/riwayat lintas perangkat, hosting publik, atau APK native. PWA dapat dipasang dari Chrome Android setelah website HTTPS tersedia.
