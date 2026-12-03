/**
 * Unit checks formatOsmAddress — jalankan: npx tsx scripts/test-reverse-address.ts
 */
import {
  fallbackFromDisplayName,
  formatOsmAddress,
  pickOsmRoad,
} from "../lib/reverse-address";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  } else {
    console.log("ok:", msg);
  }
}

assert(
  formatOsmAddress({ village: "Banjarsari" }) === "Desa Banjarsari",
  "hanya village → Desa …",
);

assert(
  formatOsmAddress({ hamlet: "Lowokbeji", village: "Banjarsari" }) ===
    "Dusun Lowokbeji, Desa Banjarsari",
  "hamlet + village → dusun + desa",
);

assert(
  formatOsmAddress({ road: "Mawar", village: "Banjarsari" }) ===
    "Jl. Mawar, Desa Banjarsari",
  "ada road",
);

assert(
  formatOsmAddress({ road: "Jalan Melati" }) === "Jl. Melati",
  "Jalan → Jl.",
);

assert(pickOsmRoad({ pedestrian: "Trotoar A" }) === "Trotoar A", "road alt pedestrian");
assert(
  formatOsmAddress({ pedestrian: "Trotoar A", village: "X" }) ===
    "Jl. Trotoar A, Desa X",
  "pakai pedestrian sebagai jalan",
);

assert(
  fallbackFromDisplayName(
    "Lowokbeji, Banjarsari, Kec. Sumbermanjing Wetan, Kabupaten Malang, Jawa Timur, Indonesia",
  ) === "Lowokbeji, Banjarsari",
  "fallback display_name potong sebelum Kec/Kab",
);

assert(
  formatOsmAddress(
    { village: "Banjarsari" },
    "Lowokbeji, Banjarsari, Kec. Sumbermanjing Wetan, Kabupaten Malang, Jawa Timur, Indonesia",
  ).includes("Lowokbeji"),
  "tanpa road: tambah dusun dari display_name",
);

assert(
  formatOsmAddress(
    {},
    "Kampung Baru, Desa Suko, Kabupaten Malang, Jawa Timur, Indonesia",
  ) === "Kampung Baru, Desa Suko",
  "kosong address: fallback display_name",
);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall passed");
