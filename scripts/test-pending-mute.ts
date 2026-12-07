/**
 * Unit checks — jalankan: npx tsx scripts/test-pending-mute.ts
 */
function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok:", msg);
  }
}

type Status = "PENDING" | "APPROVED" | "REJECTED";

function needsReview(g: {
  notifyMuted?: boolean;
  parentStatus: Status;
  bkks: Array<{ breakdownStatus: Status }>;
}): boolean {
  if (g.notifyMuted) return false;
  if (g.parentStatus === "REJECTED") return true;
  if (g.bkks.every((b) => b.breakdownStatus === "APPROVED")) return false;
  if (g.bkks.some((b) => b.breakdownStatus === "REJECTED")) return true;
  return true;
}

assert(
  needsReview({
    parentStatus: "PENDING",
    bkks: [{ breakdownStatus: "PENDING" }],
  }),
  "PENDING perlu ditinjau",
);

assert(
  !needsReview({
    notifyMuted: true,
    parentStatus: "PENDING",
    bkks: [{ breakdownStatus: "PENDING" }],
  }),
  "PENDING + mute tidak perlu ditinjau",
);

assert(
  needsReview({
    parentStatus: "REJECTED",
    bkks: [{ breakdownStatus: "REJECTED" }],
  }),
  "REJECTED tetap perlu ditinjau",
);

assert(
  !needsReview({
    parentStatus: "APPROVED",
    bkks: [{ breakdownStatus: "APPROVED" }],
  }),
  "APPROVED selesai",
);

if (!process.exitCode) console.log("\nAll pending-mute checks passed.");
