#!/usr/bin/env python3
"""Re-capture only the FAILED entries recorded in manifest.json and merge results.

Usage (from this folder, with the frontend/backend running):

    python capture_errors_only.py
    python capture_errors_only.py --headless --base-url http://localhost:4200

The script reads manifest.json, retries every entry whose status is FAILED, and
replaces those entries by key. OK and SKIPPED entries are preserved exactly as
recorded, so the manifest and DOCX never contain duplicates. Rate limiting (HTTP
429) stops the whole re-run immediately.
"""

from __future__ import annotations

import argparse
import os
import sys
from typing import Optional

from capture_screenshots import (
    CaptureConfig,
    MANIFEST_JSON,
    REPORT_DOCX,
    SCRIPT_DIR,
    _ensure_contact_message,
    build_docx,
    iso_now,
    load_manifest,
    load_manifest_payload,
    merge_entries,
    resolve_accounts,
    run_recapture,
    status_counts,
    write_csv,
    write_manifest,
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Re-capture only FAILED DevPortal screenshots and merge the manifest."
    )
    parser.add_argument(
        "--base-url",
        default=os.environ.get("DEVPORTAL_BASE_URL", "http://localhost:4200"),
        help="Frontend URL (default: http://localhost:4200)",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run without a visible browser window.",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    config = CaptureConfig(base_url=args.base_url.rstrip("/"), headless=bool(args.headless))

    if not MANIFEST_JSON.exists():
        print(f"Manifest not found: {MANIFEST_JSON}")
        print("Run capture_screenshots.py first.")
        return 1

    previous = load_manifest(MANIFEST_JSON)
    manifest_payload = load_manifest_payload(MANIFEST_JSON)
    registration_done = bool(manifest_payload.get("registrationCompleted"))
    forgot_password_sent = bool(manifest_payload.get("forgotPasswordSent"))
    failed = [entry for entry in previous if entry.get("status") == "FAILED"]
    if not failed:
        print("No FAILED entries in manifest.json. Nothing to re-capture.")
        return 0

    print(f"Re-capturing {len(failed)} failed entr{'y' if len(failed) == 1 else 'ies'}.")
    print("Only FAILED routes are revisited; OK and SKIPPED entries are preserved.")

    accounts = resolve_accounts()
    updated, rate_limited = run_recapture(config, failed, accounts=accounts)

    # Mark anything that could not be retried honestly instead of dropping it.
    retried_keys = {entry.get("key") for entry in updated}
    for entry in failed:
        if entry.get("key") not in retried_keys:
            leftover = dict(entry)
            leftover["status"] = "FAILED"
            leftover["note"] = (
                (leftover.get("note") or "")
                + " Re-capture did not run for this entry."
            ).strip()
            leftover["capturedAt"] = iso_now()
            updated.append(leftover)

    merged = merge_entries(previous, updated)

    write_manifest(
        merged,
        base_url=config.base_url,
        rate_limited=rate_limited,
        registration_done=registration_done,
        forgot_password_sent=forgot_password_sent,
    )
    write_csv(merged)
    build_docx(merged, REPORT_DOCX)

    counts = status_counts(merged)
    print(
        f"Done. OK={counts['OK']} FAILED={counts['FAILED']} SKIPPED={counts['SKIPPED']} "
        f"-> {SCRIPT_DIR}"
    )
    if rate_limited:
        print("Re-run stopped early because the server returned HTTP 429.")
        return 2
    return 0 if counts["FAILED"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
