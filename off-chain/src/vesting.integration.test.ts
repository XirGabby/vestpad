/**
 * Devnet end-to-end: lock -> partial claim -> full claim on Yaci DevKit.
 * Runs only when INDEXER_URL is set (devnet up); otherwise skips.
 * Use CARDANO_INIT_REQUIRE_DEVNET=1 with `just test` for an honest run.
 */
import { existsSync } from "node:fs";
import { config as loadDotenv } from "dotenv";
import {
  deserializeAddress,
  MeshTxBuilder,
  MeshWallet,
  type SlotConfig,
} from "@meshsdk/core";
import { describe, expect, it } from "vitest";
import { YaciProvider } from "./yaci-provider.js";
import {
  buildClaim,
  buildLock,
  scheduleToDatum,
  vestingScriptAddress,
} from "./vesting.js";

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}
const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 90) {
  for (let i = 0; i < tries; i++) {
    try {
      const v = await fn();
      if (ok(v)) return v;
    } catch { /* not indexed yet */ }
    await wait(1000);
  }
  throw new Error("poll timed out");
}

(indexerUrl ? describe : describe.skip)("VestPad on Yaci devnet", () => {
  it("locks, partially claims, then fully claims", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const tip = await (await fetch(`${indexerUrl.replace(/\/$/, "")}/blocks/latest`)).json();
    const slotConfig: SlotConfig = {
      zeroTime: tip.time * 1000 - tip.slot * 1000,
      zeroSlot: 0,
      slotLength: 1000,
      startEpoch: 0,
      epochLength: 432000,
    };
    const chainNow = async () => {
      const t = await (await fetch(`${indexerUrl.replace(/\/$/, "")}/blocks/latest`)).json();
      return t.time * 1000;
    };

    async function fundedWallet() {
      const brewed = MeshWallet.brew();
      const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
      const wallet = new MeshWallet({
        networkId: 0, fetcher: provider, submitter: provider,
        key: { type: "mnemonic", words },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      await provider.addressTopup(address, "10");
      await provider.addressTopup(address, "10000");
      await poll(() => provider.fetchAddressUTxOs(address), (u) => u.length >= 2);
      return { wallet, address, keyHash: deserializeAddress(address).pubKeyHash };
    }

    const locker = await fundedWallet();
    const beneficiary = await fundedWallet();
    const start = (await chainNow()) - 60_000;
    const schedule = {
      beneficiaryKeyHash: beneficiary.keyHash,
      lockerKeyHash: locker.keyHash,
      lovelace: 100_000_000n,
      startTime: start,
      endTime: start + 120_000,
      recoveryTime: start + 3_600_000,
    };
    const datum = scheduleToDatum(schedule);
    const builder = () => new MeshTxBuilder({ fetcher: provider, submitter: provider, evaluator: provider });

    const lockTx = await buildLock({
      txBuilder: builder(), schedule,
      utxos: await locker.wallet.getUtxos(),
      changeAddress: locker.address, networkId: 0,
    });
    const lockHash = await locker.wallet.submitTx(await locker.wallet.signTx(lockTx));
    const scriptAddr = vestingScriptAddress(0);
    const vestingUtxo = await poll(
      () => provider.fetchUTxOs(lockHash),
      (u) => u.some((x) => x.output.address === scriptAddr),
    ).then((u) => u.find((x) => x.output.address === scriptAddr)!);
    expect(vestingUtxo).toBeDefined();

    // Partial claim at ~halfway (start+60s of 120s window, already reached).
    const claimTx = await buildClaim({
      txBuilder: builder(), vestingUtxo, datum, now: await chainNow(),
      beneficiaryAddress: beneficiary.address,
      collateralUtxo: (await beneficiary.wallet.getCollateral())[0]!,
      utxos: await beneficiary.wallet.getUtxos(),
      customSlotConfig: slotConfig,
    });
    const claimHash = await beneficiary.wallet.submitTx(
      await beneficiary.wallet.signTx(claimTx),
    );
    const continuation = await poll(
      () => provider.fetchUTxOs(claimHash),
      (u) => u.some((x) => x.output.address === scriptAddr),
    ).then((u) => u.find((x) => x.output.address === scriptAddr)!);
    const remaining = BigInt(
      continuation.output.amount.find((a) => a.unit === "lovelace")!.quantity,
    );
    expect(remaining).toBeLessThan(100_000_000n);
    expect(remaining).toBeGreaterThan(0n);

    // Full claim after end: wait for chain time to pass endTime.
    const waitMs = schedule.endTime - (await chainNow()) + 2_000;
    if (waitMs > 0) await wait(waitMs);
    const fullTx = await buildClaim({
      txBuilder: builder(), vestingUtxo: continuation, datum,
      now: schedule.endTime + 1_000,
      beneficiaryAddress: beneficiary.address,
      collateralUtxo: (await beneficiary.wallet.getCollateral())[0]!,
      utxos: await beneficiary.wallet.getUtxos(),
      customSlotConfig: slotConfig,
    });
    const fullHash = await beneficiary.wallet.submitTx(
      await beneficiary.wallet.signTx(fullTx),
    );
    expect(fullHash).toMatch(/^[0-9a-f]{64}$/);
    await poll(() => provider.fetchUTxOs(fullHash), (u) => u.length > 0);
  }, 300_000);
});
