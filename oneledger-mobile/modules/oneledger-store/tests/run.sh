#!/bin/bash
# Runs the StoreKit tests on a new simulator and deletes it afterwards. Needs Xcode and CocoaPods.
#
# The first launch of a newly installed app reaches StoreKit before the test configuration is saved.
# StoreKit then treats that launch as Sandbox: its first purchase asks for an Apple Account and waits
# for ever, whichever test makes it. So one test that buys nothing runs first, in its own launch.
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-.build}"; mkdir -p "$OUT"
GEM_HOME="$(brew --prefix cocoapods)/libexec" ruby generate_project.rb
xcodebuild build-for-testing -quiet -project OneLedgerStoreCheck.xcodeproj -scheme OneLedgerStoreCheck \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$OUT/dd"
RUNTIME="$(xcrun simctl list runtimes available | awk '/^iOS /{id=$NF} END{print id}')"
SIM="$(xcrun simctl create 'OneLedger StoreKit tests' 'iPhone 17' "$RUNTIME")"
trap 'xcrun simctl delete "$SIM"' EXIT
xcrun simctl bootstatus "$SIM" -b >/dev/null
check() {
  xcodebuild test-without-building -xctestrun "$(ls "$OUT"/dd/Build/Products/*.xctestrun | head -1)" \
    -destination "platform=iOS Simulator,id=$SIM" -parallel-testing-enabled NO \
    -test-timeouts-enabled YES -default-test-execution-time-allowance 60 -maximum-test-execution-time-allowance 60 "$@"
}
check -only-testing:StoreCoreTests/StoreCoreTests/testAnInvalidTokenNeverOpensTheSheet >"$OUT/warm-up.log" 2>&1
check 2>&1 | tee "$OUT/test.log" | grep -E "^Test Case.*(passed|failed|exceeded)|error:|Executed"
