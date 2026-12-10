/**
 * VestPad off-chain flows.
 *
 * On-chain validation and transaction construction come from IOG's
 * ContractsLibrary (pre-existing, Apache-2.0, pinned submodule
 * `contracts-library` @ 9728463): `buildLockTx` / `buildClaimTx` /
 * `buildCancelTx` from `@contracts-library/meshjs`. VestPad's own work is
 * the launchpad layer around them: schedule validation, status/claimable
 * computation for the dashboard, and the lock/list/claim/cancel flows.
 */
import {
  buildCancelTx,
  buildClaimTx,
  buildLockTx,
  requiredRemainder,
  sortVestingBundle,
  vestedQuantity,
  vestingScriptAddress,
  type VestingDatum,
} from "@contracts-library/meshjs";
import type { MeshTxBuilder, SlotConfig, UTxO } from "@meshsdk/core";

export type { VestingDatum };
export { vestingScriptAddress, vestedQuantity };

export interface ScheduleInput {
  /** Beneficiary payment key hash, 56 hex chars. */
  beneficiaryKeyHash: string;
  /** Locker payment key hash, 56 hex chars. */
  lockerKeyHash: string;
  /** Lovelace to lock under the schedule. */
  lovelace: bigint;
  /** POSIX milliseconds. Must satisfy start < end < recovery. */
  startTime: number;
  endTime: number;
  recoveryTime: number;
}

const KEY_HASH = /^[0-9a-fA-F]{56}$/;

/** Validate a schedule before it ever reaches a transaction builder. */
export function validateSchedule(input: ScheduleInput): string[] {
  const errors: string[] = [];
  if (!KEY_HASH.test(input.beneficiaryKeyHash))
    errors.push("beneficiaryKeyHash must be 56 hex chars");
  if (!KEY_HASH.test(input.lockerKeyHash))
    errors.push("lockerKeyHash must be 56 hex chars");
  if (input.lovelace <= 0n) errors.push("lovelace must be positive");
  if (!(input.startTime < input.endTime))
    errors.push("startTime must be before endTime");
  if (!(input.endTime < input.recoveryTime))
    errors.push("endTime must be before recoveryTime");
  return errors;
}

export function scheduleToDatum(input: ScheduleInput): VestingDatum {
  const errors = validateSchedule(input);
  if (errors.length) throw new Error(errors.join("; "));
  return {
    beneficiary: { kind: "key", hash: input.beneficiaryKeyHash.toLowerCase() },
    locker: { kind: "key", hash: input.lockerKeyHash.toLowerCase() },
    vesting: sortVestingBundle([
      { policyId: "", assetName: "", total: input.lovelace },
    ]),
    startTime: input.startTime,
    endTime: input.endTime,
    recoveryTime: input.recoveryTime,
  };
}

export type ScheduleStatus =
  | "locked"
  | "vesting"
  | "fully-vested"
  | "recoverable";

export function scheduleStatus(datum: VestingDatum, now: number): ScheduleStatus {
  if (now > datum.recoveryTime) return "recoverable";
  if (now >= datum.endTime) return "fully-vested";
  if (now > datum.startTime) return "vesting";
  return "locked";
}

/** Per-asset amount claimable at `now` (vested minus what must stay locked). */
export function claimableNow(
  datum: VestingDatum,
  now: number,
): { policyId: string; assetName: string; quantity: bigint }[] {
  return datum.vesting.map((asset) => ({
    policyId: asset.policyId,
    assetName: asset.assetName,
    quantity: vestedQuantity(asset.total, datum.startTime, datum.endTime, now),
  }));
}

export interface LockFlowParams {
  txBuilder: MeshTxBuilder;
  schedule: ScheduleInput;
  utxos: UTxO[];
  changeAddress: string;
  networkId?: 0 | 1;
}

/** Build (unsigned) lock transaction for a new vesting schedule. */
export async function buildLock(params: LockFlowParams): Promise<string> {
  return buildLockTx({
    txBuilder: params.txBuilder,
    datum: scheduleToDatum(params.schedule),
    utxos: params.utxos,
    changeAddress: params.changeAddress,
    networkId: params.networkId ?? 0,
  });
}

export interface ClaimFlowParams {
  txBuilder: MeshTxBuilder;
  vestingUtxo: UTxO;
  datum: VestingDatum;
  now: number;
  beneficiaryAddress: string;
  collateralUtxo: UTxO;
  utxos: UTxO[];
  network?: "preview" | "preprod" | "mainnet";
  customSlotConfig?: SlotConfig;
}

/** Build (unsigned) claim transaction; partial before end, full after. */
export async function buildClaim(params: ClaimFlowParams): Promise<string> {
  if (params.now <= params.datum.startTime)
    throw new Error("nothing vested yet");
  return buildClaimTx({
    txBuilder: params.txBuilder,
    vestingUtxo: params.vestingUtxo,
    datum: params.datum,
    now: params.now,
    beneficiaryAddress: params.beneficiaryAddress,
    collateralUtxo: params.collateralUtxo,
    utxos: params.utxos,
    network: params.network ?? "preview",
    customSlotConfig: params.customSlotConfig,
  });
}

export interface CancelFlowParams {
  txBuilder: MeshTxBuilder;
  vestingUtxo: UTxO;
  datum: VestingDatum;
  now: number;
  lockerAddress: string;
  collateralUtxo: UTxO;
  utxos: UTxO[];
  network?: "preview" | "preprod" | "mainnet";
  customSlotConfig?: SlotConfig;
}

/** Build (unsigned) cancel transaction; locker recovers after recoveryTime. */
export async function buildCancel(params: CancelFlowParams): Promise<string> {
  if (params.now <= params.datum.recoveryTime)
    throw new Error("recovery time not reached");
  return buildCancelTx({
    txBuilder: params.txBuilder,
    vestingUtxo: params.vestingUtxo,
    datum: params.datum,
    now: params.now,
    lockerAddress: params.lockerAddress,
    collateralUtxo: params.collateralUtxo,
    utxos: params.utxos,
    network: params.network ?? "preview",
    customSlotConfig: params.customSlotConfig,
  });
}
