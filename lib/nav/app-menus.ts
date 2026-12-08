import type { SessionRole } from "@/lib/session";

export type AppMenuItem = {
  id: string;
  href: string;
  label: string;
  short?: string;
  /** Roles that see this menu */
  roles: SessionRole[];
  /** Parent menu id for LPJ submenu etc. */
  parentId?: string;
  /** Extra path prefixes (pages reached via tabs) that keep this menu highlighted */
  activePrefixes?: string[];
  keywords: string[];
  /** Secondary/settings nav (Owner) */
  group?: "primary" | "secondary" | "mobile" | "lpj" | "mandor";
};

/**
 * Single source of truth for all app menus.
 * Shells + Asisten must use this — do not hardcode parallel lists.
 */
export const APP_MENUS: AppMenuItem[] = [
  // ——— OWNER ———
  {
    id: "owner-dashboard",
    href: "/dashboard",
    label: "Dashboard",
    short: "Home",
    roles: ["OWNER"],
    keywords: ["dashboard", "home", "ringkasan"],
    group: "primary",
  },
  {
    id: "owner-adminok",
    href: "/admin/lpj",
    label: "AdminOK",
    short: "Admin",
    roles: ["OWNER"],
    keywords: ["adminok", "lpj", "admin"],
    group: "primary",
  },
  {
    id: "owner-nota-kosong",
    href: "/admin/nota-kosong",
    label: "Nota kosong",
    short: "Blanko",
    roles: ["OWNER"],
    keywords: ["nota kosong", "blanko", "kecamatan", "cetak nota"],
    group: "secondary",
  },
  {
    id: "owner-projects",
    href: "/projects",
    label: "Proyek",
    short: "Proyek",
    roles: ["OWNER"],
    keywords: ["proyek", "project"],
    group: "primary",
  },
  {
    id: "owner-kas-besar",
    href: "/transactions",
    label: "Kas",
    short: "Kas",
    roles: ["OWNER"],
    activePrefixes: ["/transactions/project"],
    keywords: ["kas besar", "kas proyek", "transaksi", "tunai", "bank"],
    group: "primary",
  },
  {
    id: "owner-persetujuan",
    href: "/transactions#menunggu-owner",
    label: "Persetujuan Owner",
    short: "Setuju",
    roles: ["OWNER"],
    keywords: [
      "persetujuan",
      "setujui",
      "dibayar owner",
      "nota admin",
      "menunggu owner",
      "approval",
    ],
    group: "primary",
  },
  {
    id: "owner-pembayaran",
    href: "/pembayaran",
    label: "Pembayaran",
    short: "Bayar",
    roles: ["OWNER", "ADMIN"],
    activePrefixes: ["/pajak", "/pembayaran/tokped", "/pembayaran/shopee"],
    keywords: ["pembayaran", "bayar", "pajak", "billing", "setor", "tokped", "shopee"],
    group: "primary",
  },
  {
    id: "owner-pajak",
    href: "/pajak",
    label: "Pajak",
    short: "Pajak",
    roles: ["OWNER", "ADMIN"],
    parentId: "owner-pembayaran",
    keywords: [
      "pajak",
      "kode billing",
      "id billing",
      "billing",
      "ntpn",
      "ppn",
      "pph",
    ],
    group: "primary",
  },
  {
    id: "owner-tokped",
    href: "/pembayaran/tokped",
    label: "Tokped",
    short: "Tokped",
    roles: ["OWNER", "ADMIN"],
    parentId: "owner-pembayaran",
    keywords: ["tokped", "tokopedia", "marketplace"],
    group: "primary",
  },
  {
    id: "owner-shopee",
    href: "/pembayaran/shopee",
    label: "Shopee",
    short: "Shopee",
    roles: ["OWNER", "ADMIN"],
    parentId: "owner-pembayaran",
    keywords: ["shopee", "spopy", "marketplace"],
    group: "primary",
  },
  {
    id: "owner-foto",
    href: "/foto-proyek",
    label: "Foto",
    short: "Foto",
    roles: ["OWNER"],
    activePrefixes: ["/pengawas"],
    keywords: [
      "foto",
      "lokasi",
      "foto pekerjaan",
      "pengawas",
      "acuan",
      "sudut",
      "unit",
    ],
    group: "primary",
  },
  {
    id: "owner-reports",
    href: "/reports",
    label: "Laporan",
    short: "Lapor",
    roles: ["OWNER"],
    keywords: ["laporan", "export"],
    group: "secondary",
  },
  {
    id: "owner-users",
    href: "/users",
    label: "Pengguna",
    roles: ["OWNER"],
    keywords: ["pengguna", "user", "mandor", "assign"],
    group: "secondary",
  },
  {
    id: "owner-sources",
    href: "/sources",
    label: "Sumber Kas",
    roles: ["OWNER"],
    keywords: ["sumber kas"],
    group: "secondary",
  },
  {
    id: "owner-transfers",
    href: "/transfers",
    label: "Transfer Kas",
    roles: ["OWNER"],
    keywords: ["transfer"],
    group: "secondary",
  },
  {
    id: "owner-categories",
    href: "/categories",
    label: "Kategori",
    roles: ["OWNER"],
    keywords: ["kategori"],
    group: "secondary",
  },
  {
    id: "owner-materials",
    href: "/materials",
    label: "Referensi Material",
    roles: ["OWNER"],
    keywords: ["material", "referensi", "bahan", "satuan", "harga", "csv", "alam"],
    group: "secondary",
  },

  // ——— ADMIN (AdminOK) ———
  {
    id: "admin-lpj",
    href: "/admin/lpj",
    label: "Proyek LPJ",
    short: "LPJ",
    roles: ["ADMIN"],
    keywords: ["lpj", "proyek", "adminok"],
    group: "primary",
  },
  {
    id: "admin-nota-kosong",
    href: "/admin/nota-kosong",
    label: "Nota kosong",
    short: "Blanko",
    roles: ["ADMIN"],
    keywords: ["nota kosong", "blanko", "kecamatan", "cetak nota"],
    group: "primary",
  },
  {
    id: "admin-foto",
    href: "/foto-proyek",
    label: "Foto",
    short: "Foto",
    roles: ["ADMIN"],
    activePrefixes: ["/pengawas", "/admin/pekerjaan"],
    keywords: [
      "foto",
      "foto pekerjaan",
      "menu pekerjaan",
      "pekerjaan",
      "rehab",
      "pembangunan",
      "pengawas",
      "sudut foto",
    ],
    group: "primary",
  },

  // ——— ADMIN_PROYEK ———
  {
    id: "ap-home",
    href: "/admin-proyek",
    label: "Proyek Saya",
    short: "Proyek",
    roles: ["ADMIN_PROYEK"],
    keywords: ["proyek saya"],
    group: "primary",
  },
  {
    id: "ap-lpj",
    href: "/admin/lpj",
    label: "LPJ",
    short: "LPJ",
    roles: ["ADMIN_PROYEK"],
    keywords: ["lpj"],
    group: "primary",
  },
  {
    id: "ap-kas",
    href: "/transactions/project",
    label: "Kas Proyek",
    short: "Kas",
    roles: ["ADMIN_PROYEK"],
    keywords: ["kas proyek"],
    group: "primary",
  },
  {
    id: "ap-foto",
    href: "/foto-proyek",
    label: "Foto Proyek",
    short: "Foto",
    roles: ["ADMIN_PROYEK"],
    keywords: ["foto"],
    group: "primary",
  },

  // ——— LPJ_VIEWER ———
  {
    id: "lv-lpj",
    href: "/admin/lpj",
    label: "LPJ",
    short: "LPJ",
    roles: ["LPJ_VIEWER"],
    keywords: ["lpj"],
    group: "primary",
  },
  {
    id: "lv-foto",
    href: "/foto-proyek",
    label: "Foto Proyek",
    short: "Foto",
    roles: ["LPJ_VIEWER"],
    keywords: ["foto"],
    group: "primary",
  },

  // ——— MANDOR / PELAKSANA ———
  {
    id: "mandor-home",
    href: "/mandor",
    label: "Beranda",
    short: "Home",
    roles: ["MANDOR", "PELAKSANA"],
    keywords: ["beranda", "dana", "borongan"],
    group: "mandor",
  },
  {
    id: "mandor-upload",
    href: "/mandor/upload",
    label: "Upload",
    short: "Upload",
    roles: ["MANDOR", "PELAKSANA"],
    keywords: ["upload", "bukti", "nota"],
    group: "mandor",
  },
  {
    id: "mandor-foto",
    href: "/mandor/lokasi",
    label: "Foto Proyek",
    short: "Foto",
    roles: ["MANDOR", "PELAKSANA"],
    keywords: ["foto", "lokasi"],
    group: "mandor",
  },

  // ——— ADM_FOTO ———
  {
    id: "admfoto-home",
    href: "/mandor/lokasi",
    label: "Home",
    short: "Home",
    roles: ["ADM_FOTO"],
    keywords: ["foto", "lokasi", "home"],
    group: "mandor",
  },

  // ——— PENGAWAS ———
  {
    id: "pengawas-home",
    href: "/pengawas",
    label: "Foto Pekerjaan",
    short: "Home",
    roles: ["PENGAWAS"],
    keywords: ["pengawas", "foto", "pekerjaan", "sudut", "acuan"],
    group: "mandor",
  },

  // ——— LPJ project submenu (all LPJ-capable roles) ———
  {
    id: "lpj-spk",
    href: "spk",
    label: "Ringkasan SPK",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["spk", "pagu", "kontrak"],
    group: "lpj",
  },
  {
    id: "lpj-bank",
    href: "bank",
    label: "Pencairan & Buku Bank",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["bank", "pencairan", "70", "30"],
    group: "lpj",
  },
  {
    id: "lpj-progres",
    href: "progres",
    label: "Progres Fisik",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["progres", "fisik", "target", "deviasi", "minggu"],
    group: "lpj",
  },
  {
    id: "lpj-nota",
    href: "nota",
    label: "Review Nota Mandor",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK"],
    keywords: ["nota", "pecah", "split", "setujui", "approve"],
    group: "lpj",
  },
  {
    id: "lpj-pengelolaan",
    href: "pengelolaan",
    label: "Split Dana Pengelolaan",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK"],
    keywords: ["pengelolaan", "operasional", "split", "pecah", "bkk"],
    group: "lpj",
  },
  {
    id: "lpj-absen",
    href: "absen",
    label: "Absen & Rekap Gaji",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["absen", "gaji", "hok"],
    group: "lpj",
  },
  {
    id: "lpj-laporan-harian",
    href: "laporan-harian",
    label: "Laporan Harian",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: [
      "laporan harian",
      "harian",
      "cuaca",
      "material onsite",
      "kegiatan",
      "alat",
    ],
    group: "lpj",
  },
  {
    id: "lpj-rekap-belanja",
    href: "rekap-belanja",
    label: "Rekap Material & Upah",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["rekap", "material", "upah", "qty", "belanja", "sisa"],
    group: "lpj",
  },
  {
    id: "lpj-pembanding-harga",
    href: "pembanding-harga",
    label: "Pembanding Harga",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["pembanding", "harga", "toko", "material", "survei", "cetak"],
    group: "lpj",
  },
  {
    id: "lpj-pajak",
    href: "pajak",
    label: "Pajak",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["pajak", "ppn", "pph", "plafon", "bpp", "rekap"],
    group: "lpj",
  },
  {
    id: "lpj-dana-talangan",
    href: "dana-talangan",
    label: "Dana Talangan",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK"],
    keywords: [
      "dana talangan",
      "talangan",
      "pinjam",
      "perjanjian",
      "p2sp",
      "bku",
      "bkt",
    ],
    group: "lpj",
  },
  {
    id: "lpj-template",
    href: "template",
    label: "LPJ Template",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: [
      "template",
      "daftar transaksi",
      "bku",
      "bb",
      "bpkt",
      "bpp",
      "alt1",
      "upah",
      "mingguan",
      "excel",
      "cetak",
    ],
    group: "lpj",
  },
  {
    id: "lpj-export",
    href: "export",
    label: "Laporan LPJ",
    parentId: "lpj-project",
    roles: ["OWNER", "ADMIN", "ADMIN_PROYEK", "LPJ_VIEWER"],
    keywords: ["laporan", "cetak", "bku", "bkt", "bkk", "bpp", "export"],
    group: "lpj",
  },
];

export function menusForRole(role: SessionRole): AppMenuItem[] {
  return APP_MENUS.filter(
    (m) => m.roles.includes(role) && m.group !== "lpj",
  );
}

export function primaryMenusForRole(role: SessionRole): AppMenuItem[] {
  return menusForRole(role).filter(
    (m) =>
      (m.group === "primary" || m.group === "mandor") && !m.parentId,
  );
}

export function childMenusForParent(
  parentId: string,
  role: SessionRole,
): AppMenuItem[] {
  return APP_MENUS.filter(
    (m) => m.parentId === parentId && m.roles.includes(role),
  );
}

export function secondaryMenusForRole(role: SessionRole): AppMenuItem[] {
  return menusForRole(role).filter((m) => m.group === "secondary");
}

export function lpjSubmenusForRole(role: SessionRole): AppMenuItem[] {
  return APP_MENUS.filter(
    (m) => m.group === "lpj" && m.roles.includes(role),
  );
}

export function ownerMobileMenus(): AppMenuItem[] {
  const ids = [
    "owner-dashboard",
    "owner-projects",
    "owner-kas-besar",
    "owner-pembayaran",
    "owner-foto",
  ];
  return ids.flatMap((id) => APP_MENUS.filter((m) => m.id === id));
}
