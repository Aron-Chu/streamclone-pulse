#!/bin/bash
# usage: run.sh FIX THROTTLE RUN [PROFILE]
cd /c/Users/Aron/release-worktrees/pulse-str-83-chrome-preview-20261126
RT_FIX=$1 RT_THROTTLE=$2 RT_RUN=$3 RT_PROFILE=${4:-0} RT_OUT='C:\Users\Aron\streampulse-sdlc\artifacts\extension-polish-audit-20261126\runtime\raw' \
env -u PULSE_BILLING_STRIPE_SECRET_KEY PULSE_EXTENSION_HEADLESS=1 PULSE_EXTENSION_BROWSER_CHANNEL=chromium PULSE_EXTENSION_DIST_DIR='C:\Users\Aron\release-worktrees\pulse-str-83-audit-dev-dist' \
npx playwright test --config tests/e2e/audit/runtime/playwright.config.ts measure
