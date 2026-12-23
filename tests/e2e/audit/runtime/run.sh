#!/bin/bash
# usage: run.sh FIX THROTTLE RUN [PROFILE]
# Runs from the repo root. RT_OUT sets the output folder (default: the ignored
# test-results/audit/runtime) and PULSE_EXTENSION_DIST_DIR the built extension
# (default: dist).
cd "$(dirname "$0")/../../../.." || exit 1
RT_FIX=$1 RT_THROTTLE=$2 RT_RUN=$3 RT_PROFILE=${4:-0} RT_OUT="${RT_OUT:-test-results/audit/runtime}" \
env -u PULSE_BILLING_STRIPE_SECRET_KEY PULSE_EXTENSION_HEADLESS=1 PULSE_EXTENSION_BROWSER_CHANNEL=chromium \
npx playwright test --config tests/e2e/audit/runtime/playwright.config.ts measure
