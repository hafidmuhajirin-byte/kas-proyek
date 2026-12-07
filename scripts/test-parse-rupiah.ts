/** npx tsx scripts/test-parse-rupiah.ts */
import { parseRupiahInput } from "../lib/money";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok:", msg);
  }
}

assert(parseRupiahInput("94.594.594,59") === 94_594_595, "DPP koma desimal dibulatkan");
assert(parseRupiahInput("94.594.594,59") < 105_000_000, "DPP < nota 105jt");
assert(parseRupiahInput("105.000.000") === 105_000_000, "nota tanpa desimal");
assert(parseRupiahInput("1.500.000") === 1_500_000, "harga satuan");
assert(parseRupiahInput("5000") === 5000, "plain digits");
assert(parseRupiahInput("") === 0, "kosong");

if (!process.exitCode) console.log("\nAll parse-rupiah checks passed.");
