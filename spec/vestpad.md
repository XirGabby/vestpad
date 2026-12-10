# VestPad spec

Token vesting launchpad on Cardano. A locker locks an allocation under a
linear schedule; the beneficiary claims what has vested; the locker recovers
the remainder after a grace period.

## Actors
- **Locker** — project/team wallet funding the schedule.
- **Beneficiary** — recipient; claims vested amounts.

## State
One UTxO per schedule at the linear-vesting script address, inline datum:
beneficiary + locker credentials, vesting bundle `[(policy, name, total)]`
strictly ascending, `start_time < end_time < recovery_time` (POSIX ms).
Datum is immutable; partial claims reproduce it in a continuation output.

## Transitions
- **Lock** — locker creates the UTxO (validated off-chain by `buildLockTx`).
- **Claim** — beneficiary, any time after start. Vested =
  `floor(total * (now-start)/(end-start))`, full at/after end. Partial
  claims leave `total - vested` locked under the same datum.
- **Cancel** — locker only, strictly after `recovery_time`; recovers remainder.

## Invariants
- Never over-releases (floored math, validity lower bound as `now`).
- No double satisfaction: k identical instances need k continuations.
- Malformed locks are rejected off-chain before submission.

On-chain validation: IOG ContractsLibrary linear vesting (pre-existing,
Apache-2.0, pinned 9728463). VestPad adds schedule validation, status/
claimable computation, flows, CLI and frontend.
