---
title: DewasaAI TripoSR 3D Studio
emoji: 🧊
colorFrom: blue
colorTo: purple
sdk: gradio
sdk_version: 4.44.1
python_version: 3.10
app_file: app.py
pinned: false
license: mit
---
# DewasaAI TripoSR 3D Studio

Komponen mesin 3D sumber terbuka untuk proyek DewasaAI, berbasis [TripoSR](https://github.com/VAST-AI-Research/TripoSR) (MIT).

## Menyiapkan Space
1. Buat Space baru di Hugging Face dengan SDK **Gradio** dan hardware **ZeroGPU** (jika akun memenuhi syarat gratis).
2. Salin file di folder ini ke repo Space tersebut.
3. Tambahkan dependensi TripoSR dan torchmcubes sesuai petunjuk instalasi upstream bila build meminta dependensi tambahan.
4. Setelah Space aktif, masukkan Space ID `pemilik/nama-space` ke kolom Mesin AI di DewasaAI.

Catatan kuota: ZeroGPU gratis tidak tanpa batas. Pengguna akun gratis memiliki kuota GPU harian sekitar 5 menit dan dapat mengalami antrean atau batas waktu pemakaian. CPU Basic tidak diasumsikan tersedia gratis untuk akun baru. Model TripoSR membutuhkan sekitar 6 GB VRAM pada pengaturan upstream; pemrosesan CPU dapat sangat lambat.

## Privasi
Foto yang dipilih dikirim ke Hugging Face Space yang dipakai. Gunakan Space privat/yang Anda kendalikan bila foto harus tetap privat.
