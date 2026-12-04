import { APP_MENUS, type AppMenuItem } from "@/lib/nav/app-menus";

export type MenuHelp = {
  summary: string;
  howTo: string[];
};

/** Help text keyed by menu id — must cover every APP_MENUS entry. */
export const MENU_HELP = {
  "owner-dashboard": {
    summary: "Ringkasan kas, fee, dan status proyek Owner.",
    howTo: [
      "Buka Dashboard untuk lihat kas besar dan proyek kritis.",
      "Pakai Asisten: tanya “pengingat” atau “kas besar”.",
    ],
  },
  "owner-adminok": {
    summary: "Pintasan Owner ke modul LPJ (AdminOK).",
    howTo: [
      "Masuk AdminOK untuk pantau LPJ semua proyek.",
      "Alur LPJ: SPK → Bank → Nota → Absen → Pajak → Cetak.",
    ],
  },
  "owner-nota-kosong": {
    summary: "Pustaka contoh nota per kecamatan — cetak foto atau blanko web kosong.",
    howTo: [
      "Upload: pilih file, isi kecamatan, pilih jenis (blanko siap cetak / scan asli), Simpan.",
      "Review Nota Mandor: Cetak foto (mirip file) atau Cetak blanko kosong (form web), 4 per A4.",
    ],
  },
  "owner-projects": {
    summary: "Daftar dan detail proyek kas Owner.",
    howTo: [
      "Buat/atur proyek, checklist, fee, dan assign Mandor.",
      "Dari detail proyek bisa buka kas dan keuntungan.",
    ],
  },
  "owner-kas-besar": {
    summary: "Kas Owner: tab Kas Besar (tunai/bank) dan tab Kas Proyek (per proyek).",
    howTo: [
      "Tab Kas Besar: catat pemasukan/pengeluaran kas besar.",
      "Tab Kas Proyek: pilih proyek lalu lihat/catat mutasi kas proyek.",
    ],
  },
  "owner-persetujuan": {
    summary:
      "Antrian persetujuan Owner: setujui/bayar nota Dibayar Owner dan jasa AdminOK dari Kas Besar.",
    howTo: [
      "Buka Persetujuan Owner (menu) atau Kas → panel Menunggu Owner (#menunggu-owner).",
      "Pilih nota + sumber kas. Untuk nota: Belanja Owner (material) = potong kas tanpa Mandor; Lewat Mandor = cair+bukti.",
      "Alternatif di Review Nota: tombol Bayar dari kas Owner (mode sama).",
    ],
  },
  "owner-pembayaran": {
    summary:
      "Menu induk pembayaran Owner & AdminOK — berisi Pajak, Tokped, dan Shopee (bukan Admin Proyek).",
    howTo: [
      "Buka Pembayaran dari menu atas, lalu pilih submenu.",
      "Atau buka Ringkasan Pembayaran untuk daftar kartu submenu.",
    ],
  },
  "owner-pajak": {
    summary:
      "Lembar Kode Billing (cetak/PDF) di bawah menu Pembayaran — isi manual, untuk Owner & AdminOK.",
    howTo: [
      "Dari Pembayaran → Pajak, atau langsung /pajak.",
      "Isi ID Billing, NPWP, Nama, Alamat, Nominal, KAP-KJS, Masa Pajak, dan Uraian.",
      "Simpan ke daftar, buka cetak, atau hapus. NPWP mengisi Nama/Alamat bila pernah dipakai.",
    ],
  },
  "owner-tokped": {
    summary:
      "Bukti Penerimaan Negara Online bergaya Tokopedia — form + atur layout + cetak, untuk Owner & AdminOK.",
    howTo: [
      "Dari Pembayaran → Tokped. Kode Billing diketik manual; Isi acak untuk NTL/NTPN/STAN/invoice.",
      "Nomor Invoice mengikuti kaedah IVR/YYYYMMDD/RomawiTahun/RomawiBulan/10digit.",
      "Atur layout cetak (slider) lalu Simpan setting di browser. Tampilkan lembar → Cetak/PDF.",
    ],
  },
  "owner-shopee": {
    summary:
      "Nota Pesanan / Struk Pajak Online DJP bergaya Shopee — form + atur layout + cetak, untuk Owner & AdminOK.",
    howTo: [
      "Dari Pembayaran → Shopee. Kode Billing diketik manual; Isi acak untuk No. Pesanan/NTL/NTPN/STAN.",
      "Atur layout cetak (slider) lalu Simpan setting. Tampilkan lembar → Cetak/PDF.",
    ],
  },
  "owner-foto": {
    summary: "Foto: tab Foto Proyek (foto lokasi) dan tab Foto Pekerjaan (foto Pengawas per unit).",
    howTo: [
      "Tab Foto Proyek: filter proyek lalu tinjau/unduh foto dari Mandor/ADM Foto.",
      "Tab Foto Pekerjaan: pilih proyek lalu unit untuk melihat foto tiap sudut beserta acuannya.",
    ],
  },
  "owner-reports": {
    summary: "Laporan dan ekspor.",
    howTo: ["Unduh/lihat rekap dari menu Laporan."],
  },
  "owner-users": {
    summary: "Kelola pengguna dan assign proyek.",
    howTo: [
      "Buat Mandor / Admin Proyek / LPJ Proyek / ADM Foto.",
      "Assign proyek agar mereka hanya melihat yang ditugaskan.",
    ],
  },
  "owner-sources": {
    summary: "Sumber kas (bank/tunai).",
    howTo: ["Tambah atau ubah sumber kas yang dipakai transaksi."],
  },
  "owner-transfers": {
    summary: "Transfer antar sumber kas.",
    howTo: ["Catat perpindahan tunai ↔ bank di menu Transfer."],
  },
  "owner-categories": {
    summary: "Kategori pemasukan/pengeluaran.",
    howTo: ["Kelola kategori agar laporan konsisten."],
  },
  "owner-materials": {
    summary: "Referensi material (satuan, harga, alam/bangunan) untuk generate nota Admin LPJ.",
    howTo: [
      "Unggah CSV/XLSX material dan/atau sertakan rincian nota yang sudah ada.",
      "Klik Pratinjau, koreksi centang Alam/Sering, lalu Simpan referensi.",
      "Perbarui dari nota untuk menghitung ulang dengan nota terbaru.",
    ],
  },
  "admin-lpj": {
    summary: "Daftar proyek LPJ untuk AdminOK.",
    howTo: [
      "Pilih proyek → kerjakan urutan SPK, Bank, Nota, Absen, Pajak, Cetak.",
      "Di Review Nota: pecah isi → split jika perlu → Setujui bila total sudah pas.",
    ],
  },
  "admin-nota-kosong": {
    summary: "Pustaka contoh nota per kecamatan — cetak foto atau blanko web kosong.",
    howTo: [
      "Upload: foto + kecamatan + jenis (blanko siap cetak / scan asli). Duplikat dilewati.",
      "Edit untuk ubah label, jenis, atau tambah kecamatan.",
      "Review Nota Mandor: Cetak foto (4x gambar) atau Cetak blanko kosong (4x form web).",
    ],
  },
  "admin-foto": {
    summary: "Foto untuk AdminOK: tab Foto Proyek, Foto Pekerjaan, dan Menu Pekerjaan.",
    howTo: [
      "Tab Foto Proyek: pantau foto lokasi dari Mandor/ADM Foto.",
      "Tab Foto Pekerjaan: lihat foto Pengawas per unit dan sudut.",
      "Tab Menu Pekerjaan: kelola daftar pekerjaan dan unit per proyek (acuan sudut foto Pengawas).",
    ],
  },
  "ap-home": {
    summary: "Beranda Admin Proyek (proyek mandiri).",
    howTo: [
      "Lihat proyek yang di-assign, lalu buka LPJ atau Kas Proyek.",
      "Cukup catat dana masuk; nota Mandor langsung memotong saldo, tanpa pencairan ke pelaksana.",
    ],
  },
  "ap-lpj": {
    summary: "LPJ untuk proyek yang di-assign.",
    howTo: ["Sama seperti AdminOK tetapi terbatas proyek Anda."],
  },
  "ap-kas": {
    summary: "Kas proyek mandiri.",
    howTo: [
      "Catat dana masuk (dari Owner / pengambilan bank) dari menu ini.",
      "Nota asli Mandor langsung memotong saldo, tanpa pencairan ke pelaksana; nota Admin LPJ dan pecahan nota tidak memotong saldo.",
    ],
  },
  "ap-foto": {
    summary: "Foto proyek Anda.",
    howTo: ["Tinjau foto lokasi proyek assigned."],
  },
  "lv-lpj": {
    summary: "Akses LPJ terbatas (LPJ Proyek).",
    howTo: [
      "Buka Bank, Absen, Pajak, Laporan LPJ (edit terbatas Bank/Pajak).",
      "Absen hanya baca.",
    ],
  },
  "lv-foto": {
    summary: "Foto proyek untuk LPJ Proyek.",
    howTo: ["Lihat foto lokasi proyek yang di-assign."],
  },
  "mandor-home": {
    summary: "Beranda Mandor: dana dan estimasi borongan.",
    howTo: ["Cek dana cair, estimasi, lalu lanjut Upload bukti atau Foto."],
  },
  "mandor-upload": {
    summary: "Unggah bukti/nota belanja.",
    howTo: [
      "Foto nota jelas, isi nominal, kirim.",
      "Jika ditolak Admin, ganti bukti dari notifikasi.",
    ],
  },
  "mandor-foto": {
    summary: "Foto pekerjaan/lokasi di lapangan.",
    howTo: ["Ambil foto progres pekerjaan per proyek assigned."],
  },
  "admfoto-home": {
    summary: "Khusus ADM Foto: unggah/lihat foto lokasi.",
    howTo: ["Pilih proyek lalu unggah foto pekerjaan."],
  },
  "pengawas-home": {
    summary: "Khusus Pengawas: foto pekerjaan per sudut dengan acuan.",
    howTo: [
      "Pilih proyek lalu unit yang akan difoto.",
      "Foto pertama tiap sudut menjadi acuan; foto berikutnya memakai bayangan acuan agar sudutnya sama.",
    ],
  },
  "lpj-spk": {
    summary: "Pecah nilai kontrak ke pagu SPK.",
    howTo: [
      "Isi baris pagu (fisik, jasa, pengelolaan, dll.).",
      "Pastikan total mendekati nilai kontrak sebelum lanjut Bank/Nota.",
      "Isi pejabat tanda tangan (nama, NIP, TTD, stempel) di kotak Pejabat tanda tangan.",
    ],
  },
  "lpj-bank": {
    summary: "Pencairan 70%/30% dan Buku Bank.",
    howTo: [
      "Catat cair tahap 70% lalu 30%: cukup isi persen + tanggal, nominal otomatis dari SPK.",
      "Persen tahap 1 bisa diubah (mis. 60%) — tahap 2 otomatis jadi sisanya.",
      "Uang masuk tidak pas? Buka 'Nominal beda dari hitungan?' lalu isi nominalnya.",
      "Pantau pengambilan agar tidak melebihi dana cair.",
      "Pejabat tanda tangan Buku Bank diatur di Ringkasan SPK.",
    ],
  },
  "lpj-progres": {
    summary: "Isi target & progres fisik mingguan, bandingkan dengan keuangan.",
    howTo: [
      "Isi Target % tiap minggu sampai minggu terakhir (100%).",
      "Isi Fisik % kumulatif tiap minggu — contoh 10,55.",
      "Fisik tidak boleh melebihi keuangan; jika melebihi, tambah nota LPJ.",
    ],
  },
  "lpj-nota": {
    summary: "Review, pecah, split, dan setujui nota Mandor.",
    howTo: [
      "Pecah isi bahan/upah sampai total = nominal BKK.",
      "Nota besar: Split Nota bila perlu, lalu pecah tiap BKK.",
      "Jika total sudah pas → wajib Setujui (Approve).",
      "Pajak/plafon berlebih → split lagi agar beban pajak tersebar.",
      "Butuh semua foto nota? Klik Download nota (ZIP) di atas — nama file = nomor BKK.",
    ],
  },
  "lpj-pengelolaan": {
    summary: "Pecah nota Dana Pengelolaan jadi banyak BKK operasional (kode D).",
    howTo: [
      "Pilih nota, atur target total, jumlah nota, item per nota, dan rentang tanggal.",
      "Klik Rekomendasikan acak, lalu edit/kunci/acak ulang tiap nota atau item.",
      "Satu nota (BKK) bisa berisi beberapa item dengan volume, satuan, dan harga.",
      "Uraian boleh diketik manual; total tidak wajib sama dengan nota.",
      "Kas Owner tetap satu transaksi — pecahan hanya untuk LPJ.",
    ],
  },
  "lpj-absen": {
    summary: "Daftar hadir dan rekap gaji mingguan.",
    howTo: ["Isi/acak kehadiran, cetak daftar hadir atau rekap (A4 potret)."],
  },
  "lpj-laporan-harian": {
    summary:
      "Laporan harian revitalisasi: material/kegiatan/alat dari belanja tanggal sama, tenaga dari absen, cetak A4 potret.",
    howTo: [
      "Pilih tanggal — material onsite dikelompokkan dari belanja hari itu.",
      "Kegiatan & alat terisi otomatis dari jenis material (bisa dikoreksi).",
      "Isi cuaca & kendala, simpan, lalu Cetak / PDF (orientasi potret).",
    ],
  },
  "lpj-rekap-belanja": {
    summary:
      "Panel upah/material vs SPK, plus Buku Material (total belanja per item) yang bisa dicetak dengan TTD KS / Ketua P2SP / Bendahara.",
    howTo: [
      "Cek panel upah: basis = SPK − manajemen − mebelair; bandingkan upah aktual dengan target.",
      "Lihat Buku Material: item yang sudah dibeli beserta total qty dan nilai.",
      "Cetak Buku Material (A4 potret) — TTD Kepala Sekolah, Ketua P2SP, Bendahara.",
    ],
  },
  "lpj-pembanding-harga": {
    summary:
      "Laporan cetak pembanding harga material: 3 toko, daftar per toko, kesimpulan matriks, TTD Ketua P2SP + Pengawas.",
    howTo: [
      "Pilih tepat 3 toko dari nama vendor di pecahan MATERIAL.",
      "Centang bahan yang masuk lampiran (tidak wajib semua material).",
      "Pilih format A/B/C, simpan, lalu cetak (A4 potret).",
    ],
  },
  "lpj-pajak": {
    summary: "Plafon 3,5% SPK, rekap PPN/PPh, dan Buku Pembantu Pajak (BPP).",
    howTo: [
      "Pantau progress plafon setiap selesai nota.",
      "Bayar kewajiban pajak dari panel terhutang bila ada.",
      "Nota faktur 010/020 otomatis masuk sudah dibayar + plafon.",
      "Lihat BPP di halaman Pajak atau cetak dari Laporan LPJ.",
    ],
  },
  "lpj-dana-talangan": {
    summary:
      "Opsional: pinjaman dana talangan Ketua P2SP ↔ Kepala Sekolah (hanya BKU/BKT, net nol).",
    howTo: [
      "Buat draft 1× per bulan, isi nominal (bisa pakai Saran), cetak surat perjanjian.",
      "Centang persetujuan agar baris Dana talangan muncul di BKU & BKT.",
      "Setelah Pengambilan, pengembalian otomatis (bisa bertahap) sampai lunas.",
      "Tanpa persetujuan, buku LPJ tidak berubah.",
    ],
  },
  "lpj-template": {
    summary:
      "Template Dokumen Keuangan: Daftar Transaksi, BKU, BB, BPKT, BPP Alt1, Upah, Kalkulator Pajak — layout sederhana + unduh Excel.",
    howTo: [
      "Pilih tab Daftar Transaksi / BKU / BB / BPKT / BPP Alt1 (per bulan), Upah Mingguan, atau Kalkulator Pajak.",
      "BPP Alt1: kolom Jenis Pajak · Penerimaan · Pengeluaran · Saldo (bukan Alt2).",
      "Tampilan mengikuti Format Laporan 1–5 yang dipilih di menu LPJ (font, tanggal, nominal, label pejabat).",
      "Sidebar bulan: pilih Semua atau satu bulan — tombol Cetak semua / Cetak bulan ini mengikuti pilihan (seperti cetak LPJ asli).",
      "Daftar Transaksi punya footer TTD Kepala/Ketua/Bendahara per bulan.",
      "Centang sisip TTD/stempel sebelum cetak bila perlu (posisi & skala disimpan khusus Template, terpisah dari posisi TTD Format Laporan).",
      "Unggah nama/NIP & gambar TTD/stempel pejabat di Ringkasan SPK.",
      "Cetak: buku landscape, upah potret.",
      "Unduh Excel: Daftar Transaksi, BKU, BB, BPKT, BPP, Upah (tanpa kalkulator).",
      "Kalkulator Pajak hanya simulasi — tidak mengubah BKU/kewajiban LPJ.",
      "Kolom Dalam/Luar Desa kosong — isi manual di cetakan/Excel bila perlu.",
    ],
  },
  "lpj-export": {
    summary: "Cetak Buku Bank, BKU, BKT, BPP, kuitansi BKK.",
    howTo: [
      "Pilih Format Laporan (1–5) per proyek — berlaku untuk semua cetak & Excel; angka tetap sama.",
      "Cetak per buku (landscape) atau Kuitansi BKK (potret, Prev/Next).",
      "Di Cetak Kuitansi BKK, centang Sembunyikan dari cetak untuk menyembunyikan nota sementara di BKK, BKU, dan BKT (saldo & nomor BKK dihitung ulang; hilang saat tab ditutup).",
      "Di Cetak Kuitansi BKK, ketik nomor di Cetak BKK nomor untuk mencetak satu kuitansi saja.",
      "Format 2: kolom Catatan BKU (nama toko / keterangan kuitansi) bisa diketik langsung di pratinjau BKU.",
      "Centang sisip TTD/stempel sebelum cetak bila perlu (posisi TTD disimpan per format).",
    ],
  },
} as const satisfies Record<(typeof APP_MENUS)[number]["id"], MenuHelp>;

/** Compile-time-ish runtime check: every menu has help. */
export function assertMenuHelpComplete(): void {
  for (const m of APP_MENUS) {
    if (!(m.id in MENU_HELP)) {
      throw new Error(`Asisten: menu ${m.id} belum punya help di catalog`);
    }
  }
}

export function helpForMenu(menu: AppMenuItem): MenuHelp {
  return MENU_HELP[menu.id as keyof typeof MENU_HELP];
}

export function findMenusByQuery(
  menus: AppMenuItem[],
  query: string,
): AppMenuItem[] {
  const q = query.toLowerCase();
  return menus.filter((m) => {
    if (m.label.toLowerCase().includes(q)) return true;
    if (m.href.toLowerCase().includes(q)) return true;
    return m.keywords.some((k) => q.includes(k) || k.includes(q));
  });
}
