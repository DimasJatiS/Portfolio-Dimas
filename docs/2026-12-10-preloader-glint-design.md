# Preloader pilar: kilau bronze saat mendarat (desain singkat)

Tambahan untuk rencana `plans/2026-12-10-hero-pillar-preloader.md` (pilar overlay turun a+g → b+f → c+e → d). Belum ada yang dibangun; efek ini masuk ke rencana itu sejak awal.

## Kenapa
Dimas ingin pembukaan yang **elegan dan catchy** sehingga pengunjung terdorong untuk mengeksplorasi situs. Efeknya harus meminjam bahasa visual hero yang sudah ada (glint bronze di tepi pilar, nama dari blur, petunjuk scroll), bukan gaya baru.

## Tujuan
- Tiap pasangan pilar yang mendarat "menyala" sebentar: seberkas cahaya bronze menyapu tepi atasnya.
- Setelah pilar d mendarat, nama muncul dari blur (M-01/02, sudah ada di rencana), lalu petunjuk "Scroll ↓" berdenyut sekali untuk mengajak eksplorasi.

## Bukan tujuan
- Tidak ada label scramble, counter, atau progress bar (opsi 2 tidak dipilih).
- Tidak ada partikel/canvas di preloader (opsi 3 tidak dipilih).
- Durasi total tidak bertambah dari rencana (~1,6 dtk sampai pilar d mendarat).

## Anti-tujuan (gagal walau jalan)
- Terasa ngelag di HP atau tier `lite`, atau LCP mobile lewat 2,5 dtk.
- Kilau terlihat "murahan": terlalu terang, terlalu lebar, atau berulang-ulang.
- Ada kilatan/garis yang tertinggal setelah overlay dilepas.

## Pendekatan yang dipertimbangkan
1. **Kilau bronze saat mendarat** — dipilih Dimas. Elegan, ringan (garis 1px, hanya `transform` + `opacity`), tidak menambah durasi.
2. Label scramble di tengah layar sebelum pilar turun — paling catchy, tapi menambah ~0,5 dtk sebelum hero terlihat.
3. Nama tersusun dari debu partikel — paling "wow", tapi butuh canvas siap sebelum LCP; berisiko ngelag dan LCP.

## Desain
- **Elemen:** tiap pilar overlay mendapat satu anak `.intro-glint` dengan gaya yang sama seperti `.glint` (tinggi 1px, `top: -1px`, gradien `transparent → var(--accent) → transparent`), lebar ~120px.
- **Gerak:** di timeline yang sama, saat pilar mencapai ~85% tween turunnya, glint bergerak `x` dari tepi kiri ke tepi kanan pilar (`0 → lebar pilar − lebar glint`) dengan `opacity 0 → 1 → 0`, durasi ~0,6 dtk, ease `power2.out`. Pasangan (a+g, dst.) menyala bersamaan, jadi kilau ikut bergelombang dari luar ke tengah.
- **Pilar d:** kilaunya sedikit lebih lama (~0,75 dtk) sebagai penanda akhir.
- **Petunjuk scroll:** setelah reveal nama selesai, label `Scroll ↓` (sudah ada, desktop saja) berdenyut sekali: `y 0 → 4px → 0` dan opacity 0,6 → 1, ~0,8 dtk. Di mobile tidak ada label, jadi dilewati.
- **Handoff:** glint ikut hilang bersama overlay (di dalam `.hero-intro`), jadi tidak ada yang tertinggal. Glint loop pilar asli tetap seperti sekarang.
- **Skip/percepat:** semua tween di satu timeline, jadi `progress(1)` saat user scroll/klik juga melewati kilau dan denyut. Tier `still` tidak memutar intro sama sekali.
- **Performa:** hanya `transform` dan `opacity` pada 7 garis 1px; tanpa gambar, tanpa canvas.

## Diserahkan ke pembuat
- Angka persis lebar glint, titik mulai (80–90%), dan intensitas warna, disetel lewat cek visual di Night dan Day pada lebar 375 dan 1440.
- Konstanta ditambahkan ke objek `INTRO` di `lib/motion/intro.ts`, dengan test unit untuk titik mulai kilau per grup.
