# Quality: performa otomatis dan QA manual

Tujuannya satu: situs tidak boleh terasa lag, termasuk di HP murah dan laptop kentang. Ada tiga lapis:

1. **Budget otomatis** (`pnpm perf`, folder `perf/`): Playwright mengukur build produksi di dua profil perangkat lemah dan gagal bila angka melewati budget. Ini gate utama, jalan di CI pada setiap PR.
2. **Benchmark** (`pnpm perf:bench` dan Lighthouse CI): angka median dari beberapa run, dibandingkan dengan baseline, plus skor Lighthouse mobile dan desktop.
3. **QA manual** di perangkat asli (checklist di bawah), karena GPU, thermal throttling, dan layar 120 Hz tidak bisa disimulasikan dengan jujur.

## Menjalankan

```bash
pnpm build                # semua perintah di bawah memakai build produksi
pnpm perf                 # budget, ±10 menit; laporan HTML di perf-report/, tabel di perf-results/summary.md
pnpm perf:bench           # 5 load per halaman, lalu bandingkan dengan baseline
pnpm perf:baseline        # simpan hasil terakhir sebagai baseline (lokal, tidak di-commit)
pnpm perf:lighthouse      # Lighthouse CI mobile, 3 run per URL, laporan di .lighthouse/mobile
pnpm perf:lighthouse:desktop
PERF_LH_URL=https://dimasjatis.dev pnpm perf:lighthouse   # ukur situs live
```

Alur membandingkan sebuah perubahan: di `main` jalankan `pnpm build && pnpm perf:bench && pnpm perf:baseline`, pindah ke branch, `pnpm build && pnpm perf:bench`. Tabel "Compared with baseline" menandai metrik yang bergeser lebih dari 10% (▲ lebih buruk, ▼ lebih baik). Baseline berlaku per mesin, jadi jangan bandingkan angka Mac dengan angka CI.

Di Linux tanpa Chrome dari Playwright, arahkan ke Chromium lain: `PERF_CHROMIUM=/path/ke/chromium pnpm perf`.

Di GitHub, workflow **Performance** (`.github/workflows/perf.yml`) jalan di setiap PR dan push ke `main`. Tabel hasil muncul di job summary, laporan lengkap ada di artifact `perf-results` dan `lighthouse`. Jalankan manual (Run workflow) untuk memilih jumlah run per halaman.

## Profil perangkat

Throttling CPU relatif terhadap mesin yang menjalankan tes, jadi profil yang sama lebih berat di MacBook cepat daripada di runner CI. Budget memberi ruang untuk itu.

| Profil | Viewport | CPU | Jaringan | Tier yang didapat |
| --- | --- | --- | --- | --- |
| `hp-kentang` | 412×823, DPR 2,625, sentuh | 4× lebih lambat (setara Lighthouse mobile) | Slow 4G: 150 ms RTT, 1,6 Mbps | `lite` (pointer kasar) |
| `laptop-kentang` | 1366×768, DPR 1, mouse | 3× lebih lambat | 10 Mbps, 40 ms | `lite` di 4 core; `full` juga diuji karena laptop 8 thread dengan iGPU lemah tetap dapat shader |

## Yang diuji

| Tes | Apa yang diukur | Budget |
| --- | --- | --- |
| `load: <halaman>` | Kunjungan pertama tanpa cache ke home (EN, ID), work, case study, activities, detail activity. LCP, FCP, CLS, TBT, JS dan total byte terkompresi. Median dari `PERF_RUNS` (default 3) | HP: LCP 2,5 dtk, FCP 1,8 dtk, TBT 500 ms. Laptop: LCP 1,2 dtk, FCP 0,9 dtk, TBT 300 ms. Keduanya: CLS 0,05, JS 320 KB, total 1000 KB |
| `scroll: whole home page` | Scroll seluruh home dengan gesture asli (touch di HP, wheel di laptop) sehingga Lenis dan ScrollTrigger menerima event yang sama dengan orang. fps rata-rata, % frame > 2 vsync (jank), CLS saat scroll | HP: ≥ 50 fps, jank ≤ 5%. Laptop: ≥ 40 fps, jank ≤ 10%. CLS 0,05 |
| `idle: page left open` | % main thread sibuk saat halaman didiamkan, di 6 posisi (hero, about, work, skills, experience, contact), untuk tier auto, `full`, dan reduced motion. Menangkap loop yang lupa berhenti (panas, kipas, baterai) | ≤ 20% per posisi (normal 5-9%, loop yang tidak berhenti terlihat 30-100%). Hero `full` dilewati bila WebGL berjalan di CPU (SwiftShader, mesin CI) |
| `taps and clicks` | Waktu respons Night/Day (lewat menu di HP), dari Event Timing API seperti INP | 200 ms |
| `no leaks` | Heap setelah GC sesudah 4 putaran ganti bahasa EN↔ID + scroll penuh; jumlah canvas WebGL | Tumbuh ≤ 5 MB, canvas ≤ 1 |
| reduced motion | Tier `still`: tidak ada canvas, CPU diam ±2% | lihat `idle (still)` |

Saat tes gagal, pesan error memuat semua metrik plus **3 frame paling lambat beserta script penyebabnya** (Long Animation Frames API), jadi langsung kelihatan siapa pelakunya.

Lighthouse CI (`lighthouserc.cjs`) menilai 5 URL, 3 run per URL, median. Skor performa, LCP, dan TBT hanya **warning** karena angkanya ikut naik turun dengan kecepatan mesin (lihat `benchmarkIndex` di laporan). Accessibility ≥ 95, best practices ≥ 95, SEO ≥ 90, CLS ≤ 0,05, dan JS ≤ 330 KB adalah **error**.

### Known gap

`knownGaps` di `perf/budgets.ts` mencatat masalah yang ditemukan suite ini dan belum diperbaiki. Tiap entri menahan angka di level hari ini (tidak boleh memburuk) sementara laporan tetap mencetak target aslinya. Setelah diperbaiki, hapus entrinya dan tes langsung memegang target.

## Temuan pertama (10 Des 2026)

Diukur di container Linux 4 core (Chrome for Testing 158 headless, tanpa GPU), build produksi `main` @ adb5680.

Angka median 3 run. Semua tes lulus kecuali yang tercatat sebagai known gap.

| Area | HP kentang | Laptop kentang | Status |
| --- | --- | --- | --- |
| LCP home | 3,3-3,9 dtk | 1,1-1,3 dtk | **Gap.** Elemen LCP adalah huruf nama di hero, yang baru tampil setelah JS hydrate dan GSAP menjalankan reveal. Halaman lain 1,0-1,7 dtk di HP |
| TBT home | 490-840 ms antar sesi ukur | 290-430 ms | **Gap.** Hydration seluruh home jadi satu task 300-650 ms (chunk React). Halaman lain 270-420 ms di HP |
| Ganti Night/Day | 620-980 ms | 410-550 ms | **Gap.** Satu long task restyle seluruh halaman; target 200 ms |
| CLS saat scroll | 0 | 0,09 (`lite`), 0,21 (`full`) | **Gap.** Baris timeline Experience membuka saat masuk viewport dan mendorong baris di bawahnya. Di HP tidak terjadi |
| Scroll home | 60 fps, 0% jank | 49 fps, 5-6% jank | Lulus |
| CPU saat diam | 5-8% (`lite`), 2% (`still`) | 6-10% (`lite`), 2% (`still`) | Lulus. GSAP ticker dan Lenis tetap jalan tiap frame di `lite`; Skills paling tinggi karena marquee JS |
| Shader `full` saat diam di hero | - | ±98% main thread | Hanya di mesin tanpa GPU (SwiftShader), tidak mewakili laptop asli; dilewati oleh tes. Cek manual di laptop iGPU |
| Memori | +0,6 MB setelah 4 putaran | +0,6 MB | Lulus, tidak ada leak |
| JS terkirim | 263-284 KB | 272-284 KB | Lulus |

Lighthouse mobile (simulated, `benchmarkIndex` ±1500): home 59, `/id` 62, `/work` 86, case study 86, activity 87. Accessibility dan best practices 100, SEO 92 lokal (canonical menunjuk domain produksi, dimatikan untuk build lokal).

Prioritas perbaikan bila mau mengejar target: (1) tampilkan nama hero sejak paint pertama dan animasikan dengan CSS atau mulai dari opacity > 0, agar LCP tidak menunggu JS; (2) pecah hydration home (section bawah lazy atau `content-visibility`); (3) Night/Day: batasi transisi warna ke elemen yang perlu; (4) timeline: sediakan tinggi baris yang terbuka sejak awal atau buka dengan `transform` agar tidak menggeser layout.

## Checklist QA manual

Lakukan sebelum rilis besar, setelah mengubah motion/shader, atau bila ada laporan "lag". Pakai build produksi (preview Vercel atau `pnpm build && pnpm start`), bukan `pnpm dev`.

### Perangkat

Minimal satu dari tiap baris. Catat model, RAM, browser, dan versi.

| Kelas | Contoh | Kenapa |
| --- | --- | --- |
| HP Android murah | Redmi 9A/10A, Samsung A0x/A1x, RAM 2-4 GB | CPU paling lemah, tier `lite` |
| HP Android menengah 90/120 Hz | Redmi Note, Samsung A5x | Layar cepat memperlihatkan jank yang tidak terlihat di 60 Hz |
| iPhone lama | iPhone 8 / SE 2 / 11 (Safari) | WebKit, Low Power Mode |
| Laptop kentang | Celeron / i3 / Ryzen 3, RAM 4-8 GB, Intel UHD | iGPU lemah, sering 8 thread sehingga dapat tier `full` |
| Laptop pakai baterai | Laptop apa pun, mode hemat daya | CPU diturunkan OS |

### Persiapan

- [ ] Cache dibersihkan (mode incognito) untuk uji kunjungan pertama.
- [ ] HP: aktifkan "Show refresh rate"/FPS meter bila ada; di Chrome desktop buka DevTools → Rendering → **Frame Rendering Stats**.
- [ ] Laptop: cek tier dengan `document.documentElement.dataset.motion` di Console. Uji juga `?motion=full`.
- [ ] Remote debugging HP Android: USB debugging aktif, buka `chrome://inspect` di laptop untuk melihat Performance panel HP.

### Saat halaman dibuka

- [ ] Nama di hero terbaca < 2,5 dtk di 4G biasa (hitung dari tap link).
- [ ] Tidak ada layar putih atau lompatan layout saat font, gambar, atau shader muncul.
- [ ] Shader (tier `full`) muncul halus dengan fade, tidak membuat scroll tersendat saat dimuat.
- [ ] Tombol dan link sudah bisa ditekan segera setelah terlihat (tap tidak "mati" beberapa detik).

### Saat scroll (atas → bawah → atas, pelan lalu cepat)

- [ ] Hero zoom: kolom turun dan teks memudar tanpa patah-patah.
- [ ] Work gallery: tile tengah membesar tanpa frame drop besar; gambar tidak berkedip.
- [ ] Kartu Work bertumpuk: tombol "Read case study" selalu di dalam layar.
- [ ] Skills marquee: tidak tersendat saat arah scroll berbalik.
- [ ] Timeline Experience: baris membuka tanpa mendorong konten secara tiba-tiba (lihat temuan CLS).
- [ ] Contact sunrise: matahari naik halus.
- [ ] Flick cepat di HP: tidak ada area kosong/putih yang terlambat digambar.
- [ ] Scroll bolak-balik 3 kali: kehalusan tetap sama (tidak memburuk karena panas/memori).

### Interaksi

- [ ] Night/Day: berganti < 0,2 dtk tanpa kedip; pilihan bertahan setelah reload.
- [ ] Menu HP: buka/tutup responsif, scroll di belakangnya terkunci.
- [ ] EN ↔ ID: pindah tanpa reload penuh, posisi dan tema tetap.
- [ ] Hover preview Work (laptop): mengikuti kursor tanpa delay, hilang saat scroll.
- [ ] Case study: strip related work bisa digeser, kartu tengah membuka halaman.
- [ ] Form kontak (bila aktif): mengetik tidak tersendat.

### Didiamkan

- [ ] Biarkan home terbuka 2 menit di hero, lalu di tengah halaman: HP/laptop tidak menghangat, kipas tidak naik. Di Chrome: Task Manager (Shift+Esc) → CPU tab < 10% saat diam.
- [ ] Pindah tab lalu kembali: animasi lanjut normal, tidak "mengejar" frame.
- [ ] Mode hemat daya / Low Power Mode: situs tetap bisa dipakai.

### Aksesibilitas gerak

- [ ] Aktifkan "Reduce motion" (iOS: Accessibility → Motion; Android: Remove animations; macOS/Windows: pengaturan sistem). Situs tampil statis, tanpa shader, semua konten terlihat.

### Mencatat hasil

Untuk setiap masalah tulis: perangkat, browser, URL + tier, langkah, apa yang terlihat, dan bila bisa rekaman Performance panel (Save profile) atau video layar. Bandingkan dengan `pnpm perf` di laptop sendiri: bila tes otomatis tidak menangkapnya, tambahkan skenarionya ke `perf/runtime.perf.ts`.
