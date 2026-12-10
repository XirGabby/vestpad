//// VestPad on-chain tests: schedule math + bundle well-formedness,
//// exercised through the ContractsLibrary predicates our validator wraps.

use contracts_library/vesting/linear.{bundle_well_formed, vested_quantity}
use contracts_library/vesting/types.{VestedAsset}

test vested_zero_before_start() {
  vested_quantity(1000, 100, 200, 50) == 0
}

test vested_zero_at_start() {
  vested_quantity(1000, 100, 200, 100) == 0
}

test vested_half_at_midpoint() {
  vested_quantity(1000, 100, 200, 150) == 500
}

test vested_floors_never_over_releases() {
  // 10 * 1 / 3 = 3.33 -> 3
  vested_quantity(10, 0, 3, 1) == 3
}

test vested_full_at_end() {
  vested_quantity(1000, 100, 200, 200) == 1000
}

test vested_full_after_end() {
  vested_quantity(1000, 100, 200, 999) == 1000
}

test bundle_ada_only_well_formed() {
  bundle_well_formed([VestedAsset { policy: #"", name: #"", total: 100 }])
}

test bundle_ascending_well_formed() {
  bundle_well_formed([
    VestedAsset { policy: #"", name: #"", total: 100 },
    VestedAsset { policy: #"aa", name: #"01", total: 5 },
  ])
}

test bundle_duplicate_rejected() {
  !bundle_well_formed([
    VestedAsset { policy: #"aa", name: #"01", total: 5 },
    VestedAsset { policy: #"aa", name: #"01", total: 5 },
  ])
}

test bundle_negative_total_rejected() {
  !bundle_well_formed([VestedAsset { policy: #"", name: #"", total: -1 }])
}
