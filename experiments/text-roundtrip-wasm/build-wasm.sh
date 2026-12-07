#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
# SPDX-License-Identifier: MPL-2.0
# Build the wasm shim in several profiles. Output: out/wasm/<name>.wasm
set -euo pipefail
cd "$(dirname "$0")/wasm-shim"
mkdir -p ../out/wasm
build() { # name target envs...
  local name=$1 target=$2; shift 2
  env "$@" cargo build --release --target "$target" 2>&1 | tail -1  # pipefail: a failed build stops here, so a stale .wasm is never copied
  cp "target/$target/release/tropecheck_wasm_shim.wasm" "../out/wasm/$name.wasm"
}
for T in wasm32-unknown-unknown wasm32-wasip1; do
  s=${T#wasm32-}
  build "$s-o3"          $T CARGO_PROFILE_RELEASE_OPT_LEVEL=3
  build "$s-o3-lto"      $T CARGO_PROFILE_RELEASE_OPT_LEVEL=3 CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 CARGO_PROFILE_RELEASE_PANIC=abort CARGO_PROFILE_RELEASE_STRIP=true
  build "$s-oz"          $T CARGO_PROFILE_RELEASE_OPT_LEVEL=z
  build "$s-o3-strip"    $T CARGO_PROFILE_RELEASE_OPT_LEVEL=3 CARGO_PROFILE_RELEASE_STRIP=true
  build "$s-oz-strip"    $T CARGO_PROFILE_RELEASE_OPT_LEVEL=z CARGO_PROFILE_RELEASE_STRIP=true
  build "$s-oz-lto"      $T CARGO_PROFILE_RELEASE_OPT_LEVEL=z CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 CARGO_PROFILE_RELEASE_PANIC=abort CARGO_PROFILE_RELEASE_STRIP=true
done
