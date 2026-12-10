# VestPad

Token vesting launchpad on Cardano. Lock an allocation. It vests linearly.
Beneficiaries claim as time passes. Lockers recover what's left after a grace period.

**Team:** Gabby (xirgabby) — solo. Cardano DevX Hackathon entry (token launches + vesting).

## How it works

- **Lock** — locker funds a schedule: beneficiary, amount, start / end / recovery times.
- **Claim** — beneficiary takes the vested portion, any time. Partial claims keep the rest locked under the same datum.
- **Cancel** — after `recovery_time`, locker recovers the remainder.

Spec: [`spec/vestpad.md`](spec/vestpad.md).

## Stack (mandatory hackathon stack)

| Piece | Tool |
|---|---|
| Scaffold | cardano-init 0.5.0 |
| On-chain | Aiken v1.1.24, Plutus V3 (`on-chain/`) |
| Off-chain | MeshJS + TypeScript (`off-chain/`) |
| Devnet | Yaci DevKit 0.12 (`devnet/`) |
| Contracts | IOG ContractsLibrary (see below) |
| Frontend | `app/index.html` — single file, CIP-30 connect, live vesting math |

## Pre-existing components (identified per hackathon rules)

- **IOG ContractsLibrary** — git submodule `contracts-library/`, pinned commit
  `97284637a1dde710704b211da69a3a7d28ed360e`, Apache-2.0.
  - On-chain: `on-chain/validators/linear_vesting.ak` is the library's thin
    wrapper (vendored with attribution), delegating to
    `contracts_library/vesting/linear` from the `contracts-library-aiken`
    v0.1.0 Aiken package. Our `aiken build` reproduces the library's pinned
    validator hash `22de5b9b…`.
  - Off-chain: `@contracts-library/meshjs` builders (`buildLockTx` /
    `buildClaimTx` / `buildCancelTx`), consumed from the submodule via npm
    workspaces.
- **cardano-init scaffold** — monorepo layout, Justfiles, devnet harness,
  Yaci provider compatibility shim. The scaffold's gift-card example was
  replaced, not reused.

**New work built for this hackathon:** schedule validation + status/claimable
layer and lock/claim/cancel flows (`off-chain/src/vesting.ts`), CLI, Aiken
unit tests, devnet end-to-end test (lock → partial claim → full claim),
frontend, spec.

## Run

```bash
# prerequisites: aiken v1.1.24, just, node 22+, java 21, yaci-devkit 0.12
npm install                 # workspaces: off-chain + contracts-library lib
npm run build -w @contracts-library/meshjs
just build                  # aiken build -> blueprint/plutus.json
just test                   # aiken check + vitest + devnet integration
CARDANO_INIT_REQUIRE_DEVNET=1 just test   # honest run: devnet must really run
```

Frontend: open `app/index.html` in a browser (demo schedules labelled as demo;
wallet connect via CIP-30).

CLI:

```bash
cd off-chain
npm start -- address 0
npm start -- status <startMs> <endMs> <recoveryMs>
```
