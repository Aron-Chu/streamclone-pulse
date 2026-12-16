#!/bin/bash
# usage: run-scroll.sh SPEC
# Runs from the repo root, with RT_OUT and PULSE_EXTENSION_DIST_DIR as in run.sh.
cd "$(dirname "$0")/../../../.." || exit 1
RT_OUT="${RT_OUT:-test-results/audit/runtime}" \
env -u PULSE_BILLING_STRIPE_SECRET_KEY PULSE_EXTENSION_HEADLESS=1 PULSE_EXTENSION_BROWSER_CHANNEL=chromium \
npx playwright test --config tests/e2e/audit/runtime/playwright.config.ts "$1"
