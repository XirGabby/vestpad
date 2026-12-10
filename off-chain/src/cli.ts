/**
 * VestPad CLI (read-only helpers + schedule math).
 *   npm start -- status <startMs> <endMs> <recoveryMs> [nowMs]
 *   npm start -- address [networkId]
 * Lock/claim/cancel transaction building lives in ./vesting.ts and needs a
 * wallet + provider; see README.
 */
import { scheduleStatus, vestingScriptAddress } from "./vesting.js";

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "address") {
  console.log(vestingScriptAddress(Number(args[0] ?? 0) as 0 | 1));
} else if (cmd === "status") {
  const [start, end, recovery, now] = args.map(Number);
  const datum = {
    beneficiary: { kind: "key" as const, hash: "0".repeat(56) },
    locker: { kind: "key" as const, hash: "0".repeat(56) },
    vesting: [],
    startTime: start!, endTime: end!, recoveryTime: recovery!,
  };
  console.log(scheduleStatus(datum, now ?? Date.now()));
} else {
  console.log("usage: vestpad <address|status> ...");
}
