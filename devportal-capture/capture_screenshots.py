#!/usr/bin/env python3
"""Capture every unique DevPortal page and build a screenshot report.

This script never changes the application code, database, or security settings.
It logs in through the real sign-in form, navigates the real UI, fills forms with
realistic dummy data and leaves them unsubmitted, except for the explicitly gated
registration/OTP flows and one public Contact-form message that is submitted only
when the admin contact list is empty. It writes one screenshot per unique
page/feature with no duplicate copies per role:

    screenshots/<role>/<role>_<page-or-state>.png
    manifest.json
    manifest.csv
    DevPortal_Screenshots_Report.docx

Run it only after the backend and frontend are running (see the repo README):

    python capture_screenshots.py

Useful flags:

    --headless                     run without a visible browser
    --base-url http://localhost:4200
    --only-role pm                 capture a single authenticated role
    --include-states               also capture dialogs, drawers and stepper steps
    --forgot-password-send         send one reset OTP from the real form
    --reset-email you@example.com  recipient for --forgot-password-send
    --reset-otp 123456             genuine reset code, to reach reset-password
    --otp-from-queue               read that genuine code back from the backend
                                   outbound email queue (read-only) instead
    --two-factor-demo              capture the real 2FA challenge on the demo client
                                   (2FA is enabled just for the capture, then turned off)
    --register-demo                register the demo client once (needs DEVPORTAL_OTP)
    --otp 123456                   genuine 6-digit OTP for --register-demo

The script never guesses or fabricates an OTP and never edits the database. The
optional --otp-from-queue flag only reads the already-queued email so the guarded
reset-password screen can be captured; the reset form is never submitted. Likewise
--two-factor-demo drives the real security settings UI (temporary on, then off)
and never bypasses the challenge.
"""

from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import hmac
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Callable, Iterable, Optional
from urllib.parse import quote, urlparse

try:
    from PIL import Image
except ImportError:  # pragma: no cover - handled at runtime
    Image = None

try:
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Mm, Pt, RGBColor
except ImportError:  # pragma: no cover - handled at runtime
    Document = None

try:
    from playwright.sync_api import (
        Browser,
        BrowserContext,
        Page,
        TimeoutError as PlaywrightTimeoutError,
    )
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover - handled at runtime
    Browser = object  # type: ignore[assignment,misc]
    BrowserContext = object  # type: ignore[assignment,misc]
    Page = object  # type: ignore[assignment,misc]
    PlaywrightTimeoutError = TimeoutError  # type: ignore[assignment,misc]
    sync_playwright = None  # type: ignore[assignment]


SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
SCREENSHOT_DIR = SCRIPT_DIR / "screenshots"
MANIFEST_JSON = SCRIPT_DIR / "manifest.json"
MANIFEST_CSV = SCRIPT_DIR / "manifest.csv"
REPORT_DOCX = SCRIPT_DIR / "DevPortal_Screenshots_Report.docx"

TODAY = date.today()
FUTURE = TODAY + timedelta(days=45)
FUTURE_LATER = TODAY + timedelta(days=120)

DEMO_REGISTRATION = {
    "name": "Chetan Demo",
    "email": "chetanpawar1876@gmail.com",
    "password": "Demo@12345",
}

# Resolved below from backend/.env, falling back to the values in seed.ts.
ACCOUNT_DEFINITIONS: tuple[dict[str, str], ...] = (
    {
        "panelKey": "admin",
        "panel": "Admin",
        "role": "admin",
        "name": "DevPortal Admin",
        "email": "admin@devpor.com",
        "envKey": "SEED_ADMIN_PASSWORD",
        "fallback": "Admin@123",
    },
    {
        "panelKey": "pm",
        "panel": "PM",
        "role": "pm",
        "name": "Chetan Pawar",
        "email": "chetanpawar18706@gmail.com",
        "envKey": "SEED_PM_PASSWORD",
        "fallback": "Chetan@123",
    },
    {
        "panelKey": "developer",
        "panel": "Developer",
        "role": "developer",
        "name": "Raghav Shastri",
        "email": "raghavshastri@gmail.com",
        "envKey": "SEED_DEVELOPER_PASSWORD",
        "fallback": "raghav@123",
    },
    {
        "panelKey": "developer2",
        "panel": "Developer (Ishwari)",
        "role": "developer",
        "name": "Ishwari Kokankar",
        "email": "iswarikokankar@gmail.com",
        "envKey": "SEED_DEVELOPER_PASSWORD",
        "fallback": "ishwari@123",
    },
    {
        "panelKey": "client",
        "panel": "Client",
        "role": "client",
        "name": "Nikhil Sury",
        "email": "nikhilsury@gmail.com",
        "envKey": "SEED_CLIENT_PASSWORD",
        "fallback": "nikhil@123",
    },
)

GUEST_PANEL = {
    "panelKey": "guest",
    "panel": "Guest",
    "role": "guest",
    "name": "Visitor",
    "email": "",
}

PANEL_ORDER = ("guest", "admin", "pm", "developer", "developer2", "client")

# Unique-page mode keeps one screenshot per page/feature. Shared pages are taken
# from the first role that can see them (admin/pm usually have the richest data);
# role dashboards are still captured separately because they differ by role.
UNIQUE_PANEL_ORDER = ("guest", "admin", "pm", "developer", "client")

FIELD_VALUES: dict[str, str] = {
    "name": "Priya Sharma",
    "email": "priya.sharma@meridianretail.in",
    "title": "Meridian client portal rollout",
    "description": (
        "Deliver a responsive client portal for Meridian Retail Group with project "
        "tracking, document sharing, approval workflows and delivery reporting."
    ),
    "subject": "Question about the client portal rollout",
    "message": (
        "Hello team, we would like to discuss the upcoming portal rollout. Please share "
        "the delivery timeline for the approval workflow and document previews."
    ),
    "company": "Meridian Retail Group",
    "jobTitle": "Product Owner",
    "location": "Pune, Maharashtra",
    "avatar": "https://i.pravatar.cc/300?img=32",
    "website": "https://www.meridianretail.in",
    "github": "https://github.com/priyasharma-pune",
    "linkedin": "https://www.linkedin.com/in/priya-sharma-product",
    "skills": "Angular, TypeScript, Product discovery, Accessibility",
    "bio": (
        "Product owner focused on retail customer experiences, delivery visibility "
        "and accessible interfaces."
    ),
    "budget": "850000",
    "tags": "angular, portal, phase-2",
    "labels": "frontend, api, phase-2",
    "startDate": FUTURE.isoformat(),
    "dueDate": FUTURE_LATER.isoformat(),
    "date": TODAY.isoformat(),
    "estimateHours": "12",
    "hours": "4.5",
    "acceptanceCriteria": (
        "Given a signed-in client, when they open the project workspace, then they can "
        "review progress, open shared files and approve the latest deliverable."
    ),
    "stepsToReproduce": (
        "1. Sign in as a client.\n"
        "2. Open the project workspace.\n"
        "3. Select the deliverables tab and refresh the page."
    ),
    "summary": "Add a document preview step before the final approval action.",
    "feedback": (
        "The delivery looks solid overall. Please keep the document preview and "
        "approval flow in the final release."
    ),
    "note": (
        "Please review the latest build and confirm the remaining acceptance criteria "
        "before the next review call."
    ),
    "comment": (
        "Thanks for the update. The latest build looks good on our side; please keep "
        "the document preview and approval flow in the next release."
    ),
    "password": DEMO_REGISTRATION["password"],
    "confirmPassword": DEMO_REGISTRATION["password"],
}

# These fields are deliberately left blank. They are either secrets or hidden
# anti-spam fields; filling them would be dishonest or would break the form.
SECURITY_SKIP_BY_SLUG: dict[str, set[str]] = {
    "contact": {"website"},  # honeypot must stay empty
    "security": {"password", "code"},
    "verify-email": {"digits"},
    "verify-otp": {"digits"},
    "reset-password": {"password", "confirmPassword"},
}

# Dialog, drawer and stepper states keep the full-coverage mode useful, but the
# default run captures one screenshot per unique page instead.
STATE_ONLY_SLUGS: set[str] = {
    "project-new-members",
    "project-new-review",
    "requirement-versions",
    "change-request-dialog",
    "task-detail-dialog",
    "task-create-dialog",
    "issue-create-dialog",
    "add-member-dialog",
    "admin-create-user-dialog",
}

# The profile page has a legitimate public "website" field, so the honeypot skip
# is scoped to the contact page only.
FILTER_ANCESTORS = (".filter-bar", "mat-button-toggle-group", "mat-paginator")

SELECT_PREFERENCES: dict[str, tuple[str, ...]] = {
    "priority": ("high", "medium", "low", "critical"),
    "severity": ("high", "medium", "critical", "major", "minor", "low"),
    "type": ("feature", "functional", "bug", "change", "question", "improvement"),
    "status": ("in progress", "in_progress", "active", "todo", "submitted", "under review"),
    "rating": ("5", "4", "3"),
    "role": ("developer", "pm", "client", "admin"),
}

INNER_SCROLL_JS = """
() => {
  let expanded = 0;
  // Angular Material wraps authenticated pages in a fixed-height drawer shell.
  // Expand it so a single full-page screenshot reaches the real footer.
  const shells = document.querySelectorAll('.app-shell, mat-sidenav-container, .mat-drawer-container');
  for (const shell of shells) {
    shell.style.height = 'auto';
    shell.style.minHeight = '100dvh';
    shell.style.overflow = 'visible';
    expanded += 1;
  }
  const contents = document.querySelectorAll('mat-sidenav-content, .mat-drawer-content');
  for (const content of contents) {
    content.style.height = 'auto';
    content.style.overflow = 'visible';
    expanded += 1;
  }
  const navs = document.querySelectorAll('mat-sidenav, .mat-drawer');
  for (const nav of navs) {
    nav.style.height = 'auto';
    nav.style.minHeight = '100dvh';
    nav.style.overflow = 'visible';
  }

  const nodes = Array.from(document.querySelectorAll('*'));
  for (const el of nodes) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'mat-sidenav' || tag === 'body' || tag === 'html') continue;
    const style = window.getComputedStyle(el);
    const vertical = /(auto|scroll)/.test(style.overflowY);
    const horizontal = /(auto|scroll)/.test(style.overflowX);
    if (!vertical && !horizontal) continue;
    if (el.scrollHeight > el.clientHeight + 8 && el.clientHeight > 120) {
      el.style.overflowY = 'visible';
      el.style.maxHeight = 'none';
      el.style.height = 'auto';
      expanded += 1;
    }
    if (el.scrollWidth > el.clientWidth + 8 && el.clientWidth > 300) {
      el.style.overflowX = 'visible';
      el.style.maxWidth = 'none';
      expanded += 1;
    }
  }
  return expanded;
}
"""


# ---------------------------------------------------------------------------
# Manifest and small utilities
# ---------------------------------------------------------------------------


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "page"


def iso_now() -> str:
    from datetime import datetime

    return datetime.now().astimezone().isoformat(timespec="seconds")


def read_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip().strip('"').strip("'")
        values[key.strip()] = value
    return values


def resolve_accounts() -> list[dict[str, str]]:
    env_values = read_dotenv(REPO_ROOT / "backend" / ".env")
    accounts: list[dict[str, str]] = []
    for definition in ACCOUNT_DEFINITIONS:
        account = dict(definition)
        env_value = env_values.get(definition["envKey"])
        account["password"] = env_value if env_value else definition["fallback"]
        accounts.append(account)
    return accounts


def panel_by_key(accounts: Iterable[dict[str, str]]) -> dict[str, dict[str, str]]:
    panels = {"guest": dict(GUEST_PANEL)}
    for account in accounts:
        panels[account["panelKey"]] = account
    return panels


def status_counts(entries: Iterable[dict]) -> dict[str, int]:
    counts = {"OK": 0, "FAILED": 0, "SKIPPED": 0}
    for entry in entries:
        counts[entry.get("status", "FAILED")] = counts.get(entry.get("status", "FAILED"), 0) + 1
    return counts


def load_manifest_payload(path: Path = MANIFEST_JSON) -> dict:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def load_manifest(path: Path = MANIFEST_JSON) -> list[dict]:
    data = load_manifest_payload(path)
    return list(data.get("entries", []))


def write_manifest(
    entries: list[dict],
    *,
    base_url: str,
    rate_limited: bool,
    registration_done: bool,
    forgot_password_sent: bool = False,
    path: Path = MANIFEST_JSON,
) -> None:
    for index, entry in enumerate(entries, start=1):
        entry["index"] = index
    payload = {
        "generatedAt": iso_now(),
        "baseUrl": base_url,
        "rateLimited": rate_limited,
        "registrationCompleted": registration_done,
        "forgotPasswordSent": forgot_password_sent,
        "totals": status_counts(entries),
        "entries": entries,
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def write_csv(entries: list[dict], path: Path = MANIFEST_CSV) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "#",
                "Role/Panel",
                "Page/State",
                "Navigation Path",
                "Route",
                "File",
                "Status",
                "Note",
            ]
        )
        for index, entry in enumerate(entries, start=1):
            writer.writerow(
                [
                    index,
                    entry.get("panel", ""),
                    entry.get("page", ""),
                    entry.get("navPath") or navigation_path(entry),
                    entry.get("route", ""),
                    entry.get("file", ""),
                    entry.get("status", "FAILED"),
                    entry.get("note", ""),
                ]
            )


def merge_entries(previous: list[dict], updated: list[dict]) -> list[dict]:
    """Replace entries by key while preserving the original ordering."""
    merged: list[dict] = []
    updated_by_key = {entry["key"]: entry for entry in updated}
    seen: set[str] = set()
    for entry in previous:
        key = entry.get("key")
        if key in updated_by_key:
            if key not in seen:
                merged.append(updated_by_key[key])
                seen.add(key)
        else:
            if key not in seen:
                merged.append(entry)
                seen.add(key)
    for entry in updated:
        key = entry.get("key")
        if key not in seen:
            merged.append(entry)
            seen.add(key)
    return merged


# ---------------------------------------------------------------------------
# Page specifications
# ---------------------------------------------------------------------------


@dataclass
class PageSpec:
    panel_key: str
    slug: str
    page: str
    nav: str
    route: str | Callable[["Session"], Optional[str]]
    setup: Optional[str] = None
    after_fill: Optional[str] = None
    full_page: bool = True
    skip_fill: bool = False
    note: str = ""
    skip_reason: Optional[str] = None

    @property
    def key(self) -> str:
        return f"{self.panel_key}:{self.slug}"


def project_route(suffix: str) -> Callable[["Session"], Optional[str]]:
    def resolve(session: "Session") -> Optional[str]:
        project_id = session.ids.get("project")
        return f"/projects/{project_id}/{suffix}" if project_id else None

    return resolve


def requirement_route(suffix: str = "") -> Callable[["Session"], Optional[str]]:
    def resolve(session: "Session") -> Optional[str]:
        project_id = session.ids.get("project")
        requirement_id = session.ids.get("requirement")
        if not project_id or not requirement_id:
            return None
        base = f"/projects/{project_id}/requirements/{requirement_id}"
        return f"{base}/{suffix}" if suffix else base

    return resolve


def issue_route(suffix: str = "") -> Callable[["Session"], Optional[str]]:
    def resolve(session: "Session") -> Optional[str]:
        project_id = session.ids.get("project")
        issue_id = session.ids.get("issue")
        if not project_id or not issue_id:
            return None
        base = f"/projects/{project_id}/issues/{issue_id}"
        return f"{base}/{suffix}" if suffix else base

    return resolve


def user_route() -> Callable[["Session"], Optional[str]]:
    def resolve(session: "Session") -> Optional[str]:
        user_id = session.ids.get("user")
        return f"/users/{user_id}" if user_id else None

    return resolve


def guest_specs(config: "CaptureConfig") -> list[PageSpec]:
    specs = [
        PageSpec("guest", "landing", "Landing page", "Public > Home", "/", note="Public marketing page."),
        PageSpec("guest", "about", "About us", "Public > About Us", "/about"),
        PageSpec(
            "guest",
            "contact",
            "Contact us",
            "Public > Contact Us",
            "/contact",
            note="Contact honeypot field 'website' intentionally left empty.",
        ),
        PageSpec("guest", "login", "Sign in", "Auth > Sign in", "/auth/login"),
        PageSpec(
            "guest",
            "register",
            "Create account",
            "Auth > Create account",
            "/auth/register",
            note="Registration form is filled but not submitted in a normal capture run.",
        ),
        PageSpec(
            "guest",
            "forgot-password",
            "Forgot password",
            "Auth > Forgot password",
            "/auth/forgot-password",
        ),
        PageSpec(
            "guest",
            "verify-email",
            "Verify email (OTP)",
            "Auth > Verify email",
            f"/auth/verify-email?email={quote(DEMO_REGISTRATION['email'])}",
            skip_fill=True,
            note="OTP boxes left empty: a genuine emailed code is required.",
        ),
        PageSpec("guest", "forbidden", "Access denied (403)", "Errors > 403", "/403"),
        PageSpec(
            "guest",
            "not-found",
            "Page not found (404)",
            "Errors > 404 (also the wildcard route)",
            "/404",
            note="The wildcard route renders the same component; captured once.",
        ),
        PageSpec(
            "guest",
            "verify-otp",
            "Password reset OTP",
            "Auth > Verify reset OTP",
            "/auth/verify-otp",
            skip_fill=True,
            skip_reason=(
                "Requires a genuine reset code sent from the Forgot password page. "
                "Run with --forgot-password-send to request exactly one code."
            ),
        ),
        PageSpec(
            "guest",
            "reset-password",
            "Reset password",
            "Auth > Reset password",
            "/auth/reset-password",
            skip_fill=True,
            skip_reason=(
                "The route is guarded by a verified reset token. No token is fabricated "
                "and the database is never edited."
            ),
        ),
        PageSpec(
            "guest",
            "two-factor",
            "Two-factor challenge",
            "Auth > Two-factor",
            "/auth/two-factor",
            skip_fill=True,
            skip_reason=(
                "Requires an active 2FA challenge for an account with 2FA enabled. "
                "Security settings are never bypassed."
            ),
        ),
    ]
    if config.forgot_password_send:
        for spec in specs:
            if spec.slug == "forgot-password":
                spec.note = (
                    "Prefilled with the demo account email. Exactly one reset OTP is "
                    "requested afterwards, respecting the 60-second cooldown and "
                    "5-attempt limit."
                )
    return specs


def role_specs(panel_key: str, role: str) -> list[PageSpec]:
    panel = panel_key
    specs: list[PageSpec] = []

    def add(
        slug: str,
        page: str,
        nav: str,
        route: str | Callable[["Session"], Optional[str]],
        **kwargs,
    ) -> None:
        specs.append(PageSpec(panel, slug, page, nav, route, **kwargs))

    add("dashboard", "Dashboard", "Workspace > Dashboard", "/dashboard")
    add("profile", "Profile", "User menu > Profile", "/profile")
    add(
        "profile-security",
        "Security settings",
        "User menu > Security",
        "/profile/security",
        skip_fill=True,
        note="Password and OTP fields are exempt security fields and are left blank.",
    )
    add("notifications", "Notifications", "Toolbar > Notifications", "/notifications")
    add(
        "search",
        "Search workspace",
        "Toolbar > Search",
        "/search",
        after_fill="search_results",
        note="Search box filled with a broad sample query; results shown as-is.",
    )
    add("communication", "Messages", "Workspace > Messages", "/communication")
    add("projects", "Projects list", "Workspace > Projects", "/projects")

    if role in ("admin", "pm", "client"):
        add(
            "project-new-basic",
            "Create project (basic info)",
            "Projects > New project > Basic info",
            "/projects/new",
            note="Stepper step 1 filled; form is not submitted.",
        )
        add(
            "project-new-members",
            "Create project (members)",
            "Projects > New project > Members",
            "/projects/new",
            after_fill="project_step2",
            note="Stepper advanced to step 2 without submitting.",
        )
        add(
            "project-new-review",
            "Create project (review)",
            "Projects > New project > Review",
            "/projects/new",
            after_fill="project_step3",
            note="Stepper advanced to the review step without submitting.",
        )

    # Project workspace (one accessible sample project per account).
    add(
        "project-overview",
        "Project overview",
        "Projects > {project} > Overview",
        project_route("overview"),
    )
    if role in ("admin", "pm", "client"):
        add(
            "requirement-new",
            "Create requirement",
            "Projects > {project} > Requirements > New",
            project_route("requirements/new"),
            note="Requirement form filled; not submitted.",
        )
    add(
        "project-requirements",
        "Project requirements",
        "Projects > {project} > Requirements",
        project_route("requirements"),
    )
    add(
        "requirement-detail",
        "Requirement detail",
        "Projects > {project} > Requirements > {requirement}",
        requirement_route(),
    )
    add(
        "requirement-versions",
        "Requirement version history",
        "Projects > {project} > Requirements > {requirement} > Versions",
        requirement_route(),
        after_fill="versions_drawer",
        full_page=False,
        note="Version drawer opened from the requirement header.",
    )
    add(
        "change-request-dialog",
        "Change request dialog",
        "Projects > {project} > Requirements > {requirement} > Change request",
        requirement_route(),
        setup="change_request",
        full_page=False,
        note="Dialog opened; nothing submitted.",
    )
    if role in ("admin", "pm", "client"):
        add(
            "requirement-edit",
            "Edit requirement",
            "Projects > {project} > Requirements > {requirement} > Edit",
            requirement_route("edit"),
            note="Edit form filled; not submitted.",
        )

    add("project-tasks", "Project task board", "Projects > {project} > Tasks", project_route("tasks"))
    add(
        "task-detail-dialog",
        "Task detail dialog",
        "Projects > {project} > Tasks > Task",
        project_route("tasks"),
        setup="task_detail",
        full_page=False,
        note="Task dialog opened from the first card; no changes saved.",
    )
    if role in ("admin", "pm"):
        add(
            "task-create-dialog",
            "Create task dialog",
            "Projects > {project} > Tasks > New task",
            project_route("tasks"),
            setup="task_create",
            full_page=False,
            note="Create-task dialog filled; not submitted.",
        )

    add("project-issues", "Project issues", "Projects > {project} > Issues", project_route("issues"))
    add(
        "issue-create-dialog",
        "Raise issue dialog",
        "Projects > {project} > Issues > Raise issue",
        project_route("issues"),
        setup="issue_create",
        full_page=False,
        note="Raise-issue dialog filled; not submitted.",
    )
    add(
        "issue-detail",
        "Issue detail",
        "Projects > {project} > Issues > {issue}",
        issue_route(),
    )

    add("project-files", "Project files", "Projects > {project} > Files", project_route("files"))
    add(
        "project-discussion",
        "Project discussion",
        "Projects > {project} > Discussion",
        project_route("discussion"),
    )
    add("project-activity", "Project activity", "Projects > {project} > Activity", project_route("activity"))
    add("project-reports", "Project reports", "Projects > {project} > Reports", project_route("reports"))

    if role in ("admin", "pm"):
        add(
            "add-member-dialog",
            "Add project member dialog",
            "Projects > {project} > Overview > Add member",
            project_route("overview"),
            setup="add_member",
            full_page=False,
            note="Add-member dialog opened; not submitted.",
        )
    if role == "client":
        add(
            "sign-off-dialog",
            "Delivery sign-off dialog",
            "Projects > {project} > Overview > Sign off",
            project_route("overview"),
            setup="sign_off",
            full_page=False,
            note="Sign-off dialog opened for the client owner; not submitted.",
        )

    if role in ("admin", "pm", "client"):
        add(
            "global-requirements",
            "Requirements workspace",
            "Workspace > Requirements",
            "/requirements",
        )
    if role in ("admin", "pm", "developer"):
        add("global-tasks", "My tasks", "Workspace > Tasks", "/tasks")
    add("global-issues", "All issues", "Workspace > Issues", "/issues")
    add("global-files", "All files", "Workspace > Files", "/files")

    add(
        "developer-profile",
        "Team member profile",
        "Project > Members > {user}",
        user_route(),
        note="Public work profile of an accessible team member.",
    )

    if role == "admin":
        add("admin-users", "User administration", "Workspace > Users", "/admin/users")
        add(
            "admin-create-user-dialog",
            "Create user dialog",
            "Workspace > Users > New user",
            "/admin/users",
            setup="create_user",
            full_page=False,
            note="Create-user dialog filled; not submitted.",
        )
        add(
            "admin-contact-messages",
            "Contact messages",
            "Admin > Contact messages",
            "/admin/contact-messages",
        )
        add(
            "admin-contact-detail",
            "Contact message detail",
            "Admin > Contact messages > Read",
            "/admin/contact-messages",
            setup="contact_detail",
            full_page=False,
            note=(
                "First message in the admin list. If none exists, one real message is "
                "submitted through the public Contact form first."
            ),
        )

    return specs


def developer2_specs() -> list[PageSpec]:
    """The second developer demonstrates account-specific assignments."""
    return [
        PageSpec("developer2", "dashboard", "Dashboard", "Workspace > Dashboard", "/dashboard"),
        PageSpec(
            "developer2",
            "project-tasks",
            "Assigned project tasks",
            "Projects > {project} > Tasks",
            project_route("tasks"),
            note="Task board for the second developer account.",
        ),
        PageSpec(
            "developer2",
            "global-tasks",
            "My assigned tasks",
            "Workspace > Tasks",
            "/tasks",
            note="Cross-project task list for the second developer account.",
        ),
    ]


def specs_for_panel(panel_key: str, role: str, config: "CaptureConfig") -> list[PageSpec]:
    if panel_key == "guest":
        specs = guest_specs(config)
    elif panel_key == "developer2":
        specs = developer2_specs()
    else:
        specs = role_specs(panel_key, role)
    if not getattr(config, "include_states", False):
        specs = [spec for spec in specs if spec.slug not in STATE_ONLY_SLUGS]
    return specs


# ---------------------------------------------------------------------------
# Browser session
# ---------------------------------------------------------------------------


class CaptureError(RuntimeError):
    pass


class AuthLostError(CaptureError):
    pass


class RateLimitError(CaptureError):
    pass


class Session:
    def __init__(
        self,
        context: BrowserContext,
        panel: dict[str, str],
        config: "CaptureConfig",
    ) -> None:
        self.context = context
        self.panel = panel
        self.config = config
        self.page: Page = context.new_page()
        self.page.set_default_timeout(30_000)
        self.page.set_default_navigation_timeout(45_000)
        self.rate_limited = False
        self.current_spec: Optional[PageSpec] = None
        self.ids: dict[str, str] = {}
        self.fill_warnings: list[str] = []
        self.forgot_sent = False
        self.page.on("response", self._on_response)
        self.page.on("dialog", self._on_dialog)

    def _on_response(self, response) -> None:
        try:
            if response.status != 429:
                return
            # Only the application under test counts. Third-party assets such as
            # the seeded avatar CDN must never abort the whole capture run.
            hostname = urlparse(response.url or "").hostname or ""
            app_hostname = urlparse(self.config.base_url).hostname or ""
            if hostname and hostname in {app_hostname, "localhost", "127.0.0.1"}:
                self.rate_limited = True
        except Exception:
            pass

    def _on_dialog(self, dialog) -> None:
        try:
            dialog.dismiss()
        except Exception:
            pass

    def check_rate_limit(self) -> None:
        if self.rate_limited:
            raise RateLimitError("HTTP 429 / rate limit detected; the whole run was stopped.")

    def sanitize(self, message: str) -> str:
        cleaned = str(message)
        password = self.panel.get("password")
        if password:
            cleaned = cleaned.replace(password, "***")
        cleaned = cleaned.replace(DEMO_REGISTRATION["password"], "***")
        return cleaned.replace("\n", " ").strip()[:300]

    def settle(self, extra_ms: int = 450) -> None:
        self.check_rate_limit()
        try:
            self.page.wait_for_load_state("domcontentloaded", timeout=15_000)
        except PlaywrightTimeoutError:
            pass
        try:
            self.page.wait_for_function(
                """() => {
                  const busy = document.querySelector(
                    'app-loading-skeleton, mat-progress-bar[mode="indeterminate"], mat-spinner'
                  );
                  return !busy;
                }""",
                timeout=8_000,
            )
        except PlaywrightTimeoutError:
            pass
        self.page.wait_for_timeout(extra_ms)
        self.check_rate_limit()

    def navigate(self, route: str, *, allow_auth: bool = False) -> None:
        url = self.config.base_url.rstrip("/") + route
        try:
            self.page.goto(url, wait_until="domcontentloaded")
        except PlaywrightTimeoutError:
            pass
        self.settle()
        self.check_rate_limit()
        if (
            not allow_auth
            and self.panel["role"] != "guest"
            and re.search(r"/auth/(login|register)", self.page.url)
        ):
            raise AuthLostError("Session was redirected to the sign-in page.")

    def login(self) -> None:
        # The sign-in page itself is the one auth URL an authenticated session
        # is allowed to open; the guard check must not reject it.
        self.navigate("/auth/login", allow_auth=True)
        if "/auth/login" not in self.page.url:
            # A previous cookie may still be valid; treat that as logged in.
            return
        self.page.locator('input[formControlName="email"]').fill(self.panel["email"])
        self.page.locator('app-password-field input').fill(self.panel["password"])
        self.page.get_by_role("button", name=re.compile(r"^sign in$", re.I)).click()
        try:
            self.page.wait_for_url(re.compile(r"/dashboard"), timeout=25_000)
        except PlaywrightTimeoutError:
            pass
        self.settle()
        if re.search(r"/auth/two-factor", self.page.url):
            raise AuthLostError("Account requires a two-factor challenge; not bypassed.")
        if re.search(r"/auth/verify-email", self.page.url):
            raise AuthLostError("Account email is not verified; no OTP was fabricated.")
        if re.search(r"/auth/login", self.page.url):
            alert = ""
            try:
                alert = self.page.locator('[role="alert"]').first.inner_text(timeout=2_000)
            except Exception:
                pass
            raise AuthLostError(
                "Sign-in did not reach the dashboard."
                + (f" UI message: {self.sanitize(alert)}" if alert else "")
            )
        if not re.search(r"/dashboard", self.page.url):
            raise AuthLostError(f"Sign-in landed on {self.page.url} instead of the dashboard.")

    def collect_ids(self) -> None:
        """Discover real record IDs from links or row navigation in the live UI."""
        try:
            self.navigate("/projects")
            project_ids = self._wait_for_href(r"/projects/([0-9a-fA-F]{24})(?:/|$|\?)")
            if project_ids:
                self.ids["project"] = project_ids[0]
                project_id = self.ids["project"]

                self.navigate(f"/projects/{project_id}/requirements")
                requirement_ids = self._wait_for_href(r"/requirements/([0-9a-fA-F]{24})")
                if not requirement_ids:
                    found = self._click_first_row(r"/requirements/([0-9a-fA-F]{24})")
                    requirement_ids = [found] if found else []
                if requirement_ids:
                    self.ids["requirement"] = requirement_ids[0]

                self.navigate(f"/projects/{project_id}/issues")
                issue_ids = self._wait_for_href(r"/issues/([0-9a-fA-F]{24})")
                if not issue_ids:
                    found = self._click_first_row(r"/issues/([0-9a-fA-F]{24})")
                    issue_ids = [found] if found else []
                if issue_ids:
                    self.ids["issue"] = issue_ids[0]

                self.navigate(f"/projects/{project_id}/overview")
                user_ids = self._wait_for_href(r"/users/([0-9a-fA-F]{24})")
                if user_ids:
                    self.ids["user"] = user_ids[0]
        except RateLimitError:
            raise
        except Exception:
            # Discovery is best-effort; specs that depend on a record become SKIPPED.
            return

        if "issue" not in self.ids:
            try:
                self.navigate("/issues")
                issue_ids = self._wait_for_href(r"/issues/([0-9a-fA-F]{24})")
                if not issue_ids:
                    found = self._click_first_row(r"/issues/([0-9a-fA-F]{24})")
                    issue_ids = [found] if found else []
                if issue_ids:
                    self.ids["issue"] = issue_ids[0]
            except RateLimitError:
                raise
            except Exception:
                pass

        if "user" not in self.ids and self.panel["role"] == "admin":
            try:
                self.navigate("/admin/users")
                user_ids = self._wait_for_href(r"/users/([0-9a-fA-F]{24})")
                if not user_ids:
                    found = self._click_first_row(r"/users/([0-9a-fA-F]{24})")
                    user_ids = [found] if found else []
                if user_ids:
                    self.ids["user"] = user_ids[0]
            except RateLimitError:
                raise
            except Exception:
                pass

        if self.panel["role"] == "client":
            self._prefer_sign_off_project()

    def _prefer_sign_off_project(self) -> None:
        """Pick the client's own active project, where the sign-off action is shown."""
        try:
            self.navigate("/projects")
            project_ids = self._wait_for_href(r"/projects/([0-9a-fA-F]{24})(?:/|$|\?)")
        except RateLimitError:
            raise
        except Exception:
            return

        for project_id in project_ids[:8]:
            try:
                self.navigate(f"/projects/{project_id}/overview")
                button = self.page.get_by_role("button", name=re.compile(r"sign off", re.I))
                if button.count() > 0 and button.first.is_visible():
                    self.ids["project"] = project_id
                    return
            except RateLimitError:
                raise
            except Exception:
                continue

    def _hrefs(self) -> list[str]:
        return self.page.eval_on_selector_all(
            "a[href]", "els => els.map(e => e.getAttribute('href') || '')"
        )

    def _ids_from_hrefs(self, pattern: str) -> list[str]:
        return _unique(
            match.group(1)
            for href in self._hrefs()
            for match in [re.search(pattern, href)]
            if match
        )

    def _wait_for_href(self, pattern: str, timeout: int = 12_000) -> list[str]:
        """Wait until a matching link is rendered, then return the ids it contains."""
        try:
            self.page.wait_for_function(
                """(pattern) => Array.from(document.querySelectorAll('a[href]')).some(
                    (link) => new RegExp(pattern).test(link.getAttribute('href') || '')
                )""",
                arg=pattern,
                timeout=timeout,
            )
        except PlaywrightTimeoutError:
            pass
        self.settle()
        return self._ids_from_hrefs(pattern)

    def _click_first_row(self, id_pattern: str) -> Optional[str]:
        """List pages use clickable rows instead of links; read the id from the URL."""
        try:
            row = self.page.locator("tr.mat-mdc-row, tr[mat-row]").first
            if row.count() == 0 or not row.is_visible():
                return None
            row.click()
            self.settle()
            self.check_rate_limit()
            match = re.search(id_pattern, self.page.url)
            return match.group(1) if match else None
        except RateLimitError:
            raise
        except Exception:
            return None


def _unique(values: Iterable[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        if value and value not in seen:
            seen.add(value)
            result.append(value)
    return result


def launch_browser(playwright, headless: bool):
    """Prefer a headed browser, but fall back to headless when no display exists."""
    args = ["--window-size=1920,1080"]
    try:
        return playwright.chromium.launch(headless=headless, args=args)
    except Exception as exc:
        if headless:
            raise
        print(
            "Headed browser could not start "
            f"({type(exc).__name__}); falling back to headless mode."
        )
        return playwright.chromium.launch(headless=True, args=args)


# ---------------------------------------------------------------------------
# DOM interaction helpers
# ---------------------------------------------------------------------------


def _displayed_select_text(host) -> str:
    try:
        return (
            host.locator(".mat-mdc-select-value-text, .mat-select-value-text")
            .first.inner_text(timeout=1_000)
            .strip()
        )
    except Exception:
        return ""


def _inside_filter(element) -> bool:
    try:
        return bool(
            element.evaluate(
                "(el, selectors) => selectors.some((s) => el.closest(s) !== null)",
                list(FILTER_ANCESTORS),
            )
        )
    except Exception:
        return False


def _field_value(name: str) -> Optional[str]:
    return FIELD_VALUES.get(name)


def _select_option_for(page: Page, name: str) -> str:
    prefer = SELECT_PREFERENCES.get(name.lower(), ())
    try:
        options = page.locator('mat-option:not([aria-disabled="true"])')
        count = options.count()
        if count == 0:
            return ""
        texts: list[tuple[int, str]] = []
        for index in range(count):
            try:
                text = options.nth(index).inner_text(timeout=800).strip()
            except Exception:
                text = ""
            if text:
                texts.append((index, text))
        if not texts:
            return ""
        for wanted in prefer:
            for index, text in texts:
                if text.lower() == wanted:
                    options.nth(index).click()
                    return text
        for index, text in texts:
            if text.lower() not in {"select", "select...", "none", "unassigned", "anyone"}:
                options.nth(index).click()
                return text
        options.nth(texts[0][0]).click()
        return texts[0][1]
    except Exception:
        return ""


def fill_mat_select(page: Page, host, name: str) -> bool:
    try:
        if host.get_attribute("aria-disabled") == "true" or not host.is_enabled():
            return False
    except Exception:
        return False
    try:
        host.click()
        page.wait_for_timeout(350)
        chosen = _select_option_for(page, name)
        page.wait_for_timeout(200)
        if not chosen:
            page.keyboard.press("Escape")
        return bool(chosen)
    except Exception:
        try:
            page.keyboard.press("Escape")
        except Exception:
            pass
        return False


def fill_forms(session: Session) -> None:
    session.check_rate_limit()
    page = session.page
    spec = session.current_spec
    slug = spec.slug if spec else ""
    skip_names = set(SECURITY_SKIP_BY_SLUG.get(slug, set()))

    # Header global search: a navigation control, not a page form. Fill a neutral
    # query, then close the autocomplete so the screenshot stays clean.
    try:
        header_search = page.locator('mat-toolbar input[type="search"]').first
        if header_search.count() and header_search.is_visible():
            if not header_search.input_value().strip():
                header_search.fill("portal")
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
    except Exception:
        pass

    try:
        total = page.locator("[formControlName]").count()
    except Exception:
        total = 0

    for index in range(total):
        name = ""
        try:
            host = page.locator("[formControlName]").nth(index)
            name = host.get_attribute("formControlName") or ""
            if not name:
                continue
            if name in skip_names:
                continue
            if not host.is_visible() or not host.is_enabled():
                continue
            if _inside_filter(host):
                continue

            tag = host.evaluate("el => el.tagName.toLowerCase()")
            if tag == "mat-select":
                if _displayed_select_text(host):
                    continue
                if fill_mat_select(page, host, name):
                    page.wait_for_timeout(150)
                else:
                    session.fill_warnings.append(f"No selectable value for '{name}'.")
                continue

            if tag == "app-password-field":
                inner = host.locator("input").first
                if inner.count() and inner.is_visible() and not inner.input_value().strip():
                    value = _value_for(session, name)
                    if value:
                        inner.fill(value)
                continue

            if tag == "app-rich-text-editor":
                editor = host.locator(".ProseMirror").first
                if editor.count() and editor.is_visible():
                    current = editor.inner_text(timeout=1_000).strip()
                    if not current:
                        value = _value_for(session, name)
                        if value:
                            try:
                                editor.fill(value)
                            except Exception:
                                editor.click()
                                page.keyboard.type(value)
                            page.keyboard.press("Escape")
                continue

            input_type = (host.get_attribute("type") or "text").lower()
            if input_type in {"file", "hidden", "checkbox", "radio", "submit", "button", "reset"}:
                continue
            if host.get_attribute("readonly") is not None:
                continue

            try:
                current_value = host.input_value().strip()
            except Exception:
                current_value = ""
            if current_value:
                continue

            value = _value_for(session, name)
            if not value:
                continue
            host.fill(value)
            page.wait_for_timeout(40)
        except RateLimitError:
            raise
        except Exception as exc:
            session.fill_warnings.append(f"Could not fill '{name}': {session.sanitize(exc)}")

    # Comment composers are native signal-backed textareas, not form controls.
    # Fill them as discussion drafts but never post them.
    try:
        composers = page.locator(".composer-field textarea, .comment-thread textarea")
        for index in range(composers.count()):
            composer = composers.nth(index)
            if composer.is_visible() and not composer.input_value().strip():
                composer.fill(FIELD_VALUES["comment"])
    except Exception:
        pass

    # Search page uses a FormControl without formControlName; capturing the
    # results state is more useful than an empty search box.
    if slug == "search":
        try:
            search_input = page.locator(".search-field input, .search-card input").first
            if search_input.count() and search_input.is_visible():
                if not search_input.input_value().strip():
                    search_input.fill("portal")
                    page.wait_for_timeout(1_000)
        except Exception:
            pass

    session.check_rate_limit()


def _value_for(session: Session, name: str) -> Optional[str]:
    slug = session.current_spec.slug if session.current_spec else ""
    if slug == "register":
        overrides = {
            "name": DEMO_REGISTRATION["name"],
            "email": DEMO_REGISTRATION["email"],
            "password": DEMO_REGISTRATION["password"],
            "confirmPassword": DEMO_REGISTRATION["password"],
        }
        return overrides.get(name, FIELD_VALUES.get(name))
    if slug == "login":
        # Show the real PM account on the sign-in form instead of demo values.
        pm = next(
            (account for account in resolve_accounts() if account["panelKey"] == "pm"),
            None,
        )
        overrides = {
            "email": pm["email"] if pm else FIELD_VALUES["email"],
            "password": pm["password"] if pm else FIELD_VALUES["password"],
        }
        return overrides.get(name, FIELD_VALUES.get(name))
    if slug == "forgot-password" and session.config.forgot_password_send:
        if name == "email":
            return session.config.reset_email or DEMO_REGISTRATION["email"]
    if slug in {"verify-email", "verify-otp"}:
        return None
    return FIELD_VALUES.get(name)


def click_button(page: Page, pattern: str, timeout: int = 4_000) -> bool:
    try:
        button = page.get_by_role("button", name=re.compile(pattern, re.I)).first
        if button.count() == 0:
            return False
        if not button.is_visible():
            return False
        button.click(timeout=timeout)
        page.wait_for_timeout(450)
        return True
    except Exception:
        return False


def wait_for_dialog(page: Page) -> bool:
    try:
        page.locator("mat-dialog-container").first.wait_for(state="visible", timeout=6_000)
        page.wait_for_timeout(350)
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Setup hooks (open dialogs/drawers or advance steppers; never submit data)
# ---------------------------------------------------------------------------


def setup_task_create(session: Session) -> bool:
    if not click_button(session.page, r"new task|add task|create task"):
        return False
    return wait_for_dialog(session.page)


def setup_task_detail(session: Session) -> bool:
    page = session.page
    card = page.locator(".task-card").first
    try:
        if card.count() and card.is_visible():
            card.click()
            return wait_for_dialog(page)
    except Exception:
        pass
    try:
        row = page.locator("tr.mat-mdc-row, tr[mat-row]").first
        if row.count() and row.is_visible():
            row.click()
            return wait_for_dialog(page)
    except Exception:
        pass
    return False


def setup_issue_create(session: Session) -> bool:
    if not click_button(session.page, r"raise issue|new issue|create issue"):
        return False
    return wait_for_dialog(session.page)


def setup_add_member(session: Session) -> bool:
    if not click_button(session.page, r"add member"):
        return False
    return wait_for_dialog(session.page)


def setup_sign_off(session: Session) -> bool:
    if not click_button(session.page, r"sign off"):
        return False
    return wait_for_dialog(session.page)


def setup_change_request(session: Session) -> bool:
    if not click_button(session.page, r"change request"):
        return False
    return wait_for_dialog(session.page)


def setup_versions_drawer(session: Session) -> bool:
    if not click_button(session.page, r"versions"):
        return False
    try:
        session.page.locator("mat-drawer, .versions-drawer, .drawer-panel").first.wait_for(
            state="visible", timeout=5_000
        )
        session.page.wait_for_timeout(350)
        return True
    except Exception:
        return False


def setup_create_user(session: Session) -> bool:
    if not click_button(session.page, r"new user|create user|add user"):
        return False
    return wait_for_dialog(session.page)


def setup_contact_detail(session: Session) -> bool:
    page = session.page
    try:
        # The accessible name is "Read message from <name>", so match the prefix.
        button = page.get_by_role("button", name=re.compile(r"^read\b", re.I)).first
        if button.count() == 0 or not button.is_visible():
            return False
        button.scroll_into_view_if_needed()
        button.click()
        page.wait_for_timeout(600)
        detail = page.locator(".detail-card").first
        if detail.count() and detail.is_visible():
            detail.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
        return True
    except Exception:
        return False


def after_fill_project_step2(session: Session) -> bool:
    if not click_button(session.page, r"^continue$"):
        return False
    _select_first_member(session.page)
    return True


def after_fill_project_step3(session: Session) -> bool:
    if not click_button(session.page, r"^continue$"):
        return False
    _select_first_member(session.page)
    session.page.wait_for_timeout(250)
    return click_button(session.page, r"^continue$")


def _select_first_member(page: Page) -> bool:
    """Select one delivery-team member so the members/review steps look realistic."""
    try:
        option = page.locator("mat-selection-list mat-list-option, mat-list-option").first
        if option.count() and option.is_visible():
            option.click()
            page.wait_for_timeout(300)
            return True
    except Exception:
        pass
    return False


def after_fill_search_results(session: Session) -> bool:
    try:
        search_input = session.page.locator(".search-field input, .search-card input").first
        if search_input.count() and search_input.is_visible():
            if not search_input.input_value().strip():
                search_input.fill("portal")
            session.page.wait_for_timeout(1_000)
            return True
    except Exception:
        pass
    return False


def after_fill_forgot_send(session: Session) -> bool:
    """Send exactly one reset OTP, only when the operator asked for it."""
    if session.forgot_sent:
        return False
    page = session.page
    clicked = click_button(page, r"send.*(code|reset|otp)|request.*(code|reset)|^send$")
    if not clicked:
        return False
    session.forgot_sent = True
    session.settle(extra_ms=1_200)
    # Any error banner means the one allowed attempt did not succeed.
    try:
        alert = page.locator('[role="alert"]').first
        if alert.count() and alert.is_visible():
            message = alert.inner_text(timeout=1_500)
            session.fill_warnings.append(
                f"Forgot-password send returned: {session.sanitize(message)}"
            )
            return False
    except Exception:
        pass
    return True


SETUP_HOOKS: dict[str, Callable[[Session], bool]] = {
    "task_create": setup_task_create,
    "task_detail": setup_task_detail,
    "issue_create": setup_issue_create,
    "add_member": setup_add_member,
    "sign_off": setup_sign_off,
    "change_request": setup_change_request,
    "versions_drawer": setup_versions_drawer,
    "create_user": setup_create_user,
    "contact_detail": setup_contact_detail,
    "project_step2": after_fill_project_step2,
    "project_step3": after_fill_project_step3,
    "search_results": after_fill_search_results,
}

AFTER_FILL_HOOKS = {
    "project_step2",
    "project_step3",
    "search_results",
}


# ---------------------------------------------------------------------------
# Screenshot capture and validation
# ---------------------------------------------------------------------------


def capture_page(session: Session, output_path: Path, full_page: bool) -> tuple[bool, str]:
    session.check_rate_limit()
    page = session.page
    try:
        page.evaluate("window.scrollTo(0, 0)")
    except Exception:
        pass

    chosen_width = 1920
    for width in (1920, 2200, 2400, 2600):
        try:
            page.set_viewport_size({"width": width, "height": 1080})
            page.wait_for_timeout(300)
            overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - window.innerWidth"
            )
            chosen_width = width
            if overflow <= 4:
                break
        except Exception:
            chosen_width = width
            break

    try:
        page.evaluate(INNER_SCROLL_JS)
        page.wait_for_timeout(250)
    except Exception:
        pass

    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        page.screenshot(
            path=str(output_path),
            full_page=full_page,
            animations="disabled",
            caret="hide",
        )
    except Exception as exc:
        return False, f"Screenshot failed: {session.sanitize(exc)}"

    note = ""
    if chosen_width > 1920:
        note = f"Viewport widened to {chosen_width}px to avoid horizontal clipping."

    ok, quality_note = validate_image(output_path)
    if not ok:
        return False, quality_note
    if quality_note:
        note = f"{note} {quality_note}".strip()
    return True, note


def validate_image(path: Path) -> tuple[bool, str]:
    if not path.exists():
        return False, "Screenshot file was not created."
    if path.stat().st_size < 6_000:
        return False, "Screenshot file is suspiciously small."
    if Image is None:
        return True, ""
    try:
        with Image.open(path) as image:
            width, height = image.size
            if width < 1_000 or height < 300:
                return False, f"Image is too small ({width}x{height})."
            grayscale = image.convert("L")
            low, high = grayscale.getextrema()
            if high - low < 12:
                return False, "Image appears blank or nearly uniform."
    except Exception as exc:
        return False, f"Image validation failed: {exc}"
    return True, ""


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------


@dataclass
class CaptureConfig:
    base_url: str = "http://localhost:4200"
    headless: bool = False
    only_role: Optional[str] = None
    register_demo: bool = False
    forgot_password_send: bool = False
    otp_code: Optional[str] = None
    reset_email: Optional[str] = None
    reset_otp: Optional[str] = None
    read_otp_from_queue: bool = False
    two_factor_demo: bool = False
    include_states: bool = False


def _unique_spec_key(spec: PageSpec) -> str:
    """Return the stable identity of a unique page/state."""
    if spec.slug == "dashboard":
        return f"dashboard:{spec.panel_key}"
    return spec.slug


def unique_specs_by_panel(
    accounts: Iterable[dict[str, str]],
    config: CaptureConfig,
) -> dict[str, list[PageSpec]]:
    """Build one capture plan per panel with no duplicated pages across roles."""
    panels = panel_by_key(accounts)
    order = list(UNIQUE_PANEL_ORDER)
    if config.only_role:
        wanted = config.only_role.lower()
        if wanted == "developer2":
            order = ["guest", "developer2"] if "developer2" in panels else ["guest"]
        else:
            order = [
                key
                for key in order
                if key == "guest"
                or key == wanted
                or panels.get(key, {}).get("role") == wanted
            ]

    plan: dict[str, list[PageSpec]] = {}
    seen: set[str] = set()
    for panel_key in order:
        panel = panels.get(panel_key)
        if not panel:
            continue
        specs = specs_for_panel(panel_key, panel["role"], config)
        kept: list[PageSpec] = []
        for spec in specs:
            key = _unique_spec_key(spec)
            if key in seen:
                continue
            seen.add(key)
            kept.append(spec)
        if kept:
            plan[panel_key] = kept
    return plan


ROLE_DASHBOARD = {
    "guest": "Public site",
    "admin": "Admin dashboard",
    "pm": "PM dashboard",
    "developer": "Developer dashboard",
    "developer2": "Developer dashboard",
    "client": "Client dashboard",
}

GUEST_NAV_PATHS = {
    "guest:landing": "Public site → Home",
    "guest:about": "Public site → About us",
    "guest:contact": "Public site → Contact us",
    "guest:login": "Public site → Sign in",
    "guest:register": "Public site → Sign in → Create account",
    "guest:forgot-password": "Public site → Sign in → Forgot password",
    "guest:verify-email": "Public site → Create account → Verify email",
    "guest:verify-otp": "Public site → Sign in → Forgot password → Reset code",
    "guest:reset-password": (
        "Public site → Sign in → Forgot password → Reset code → Reset password"
    ),
    "guest:two-factor": "Public site → Sign in → Two-factor challenge",
    "guest:forbidden": "Direct URL /403",
    "guest:not-found": "Direct URL /404 (also the wildcard route)",
}

NAV_SEGMENT_LABELS = {
    "User menu": "Profile menu",
    "Profile": "Profile settings",
    "Project": "Projects",
}

NAV_PLACEHOLDERS = {
    "{project}": "(first project in list)",
    "{requirement}": "(selected requirement)",
    "{issue}": "(selected issue)",
    "{user}": "(selected team member)",
}

DIRECT_ONLY_PATHS = {
    "admin:admin-contact-messages": (
        "Admin dashboard → Contact messages (no sidebar link; open "
        "/admin/contact-messages directly)"
    ),
    "admin:admin-contact-detail": (
        "Admin dashboard → Contact messages (open /admin/contact-messages directly) "
        "→ Read"
    ),
    "client:sign-off-dialog": (
        "Client dashboard → Projects → (client-owned active project) → Overview → Sign off"
    ),
}


def navigation_path(entry: dict) -> str:
    """Describe the click path from the starting page to the captured page."""
    key = entry.get("key", "")
    if key in GUEST_NAV_PATHS:
        return GUEST_NAV_PATHS[key]
    if key in DIRECT_ONLY_PATHS:
        return DIRECT_ONLY_PATHS[key]

    root = ROLE_DASHBOARD.get(entry.get("panelKey", "guest"), "Dashboard")
    segments = [part.strip() for part in (entry.get("nav") or "").split(">") if part.strip()]
    if segments and segments[0] in {"Workspace", "Admin", "Public", "Auth"}:
        segments = segments[1:]

    cleaned: list[str] = []
    for segment in segments:
        for placeholder, label in NAV_PLACEHOLDERS.items():
            segment = segment.replace(placeholder, label)
        cleaned.append(NAV_SEGMENT_LABELS.get(segment, segment))

    if not cleaned or cleaned == ["Dashboard"]:
        return root
    return " → ".join([root, *cleaned])


def _entry_from_spec(
    spec: PageSpec,
    panel: dict[str, str],
    *,
    route: str,
    file_path: Path,
    status: str,
    note: str,
) -> dict:
    entry = {
        "key": spec.key,
        "panelKey": spec.panel_key,
        "panel": panel["panel"],
        "role": panel["role"],
        "page": spec.page,
        "nav": spec.nav,
        "route": route,
        "file": file_path.relative_to(SCRIPT_DIR).as_posix(),
        "status": status,
        "note": note.strip(),
        "setup": spec.setup,
        "afterFill": spec.after_fill,
        "fullPage": spec.full_page,
        "skipFill": spec.skip_fill,
        "capturedAt": iso_now(),
    }
    entry["navPath"] = navigation_path(entry)
    return entry


def _resolve_route(session: Session, spec: PageSpec) -> Optional[str]:
    if callable(spec.route):
        return spec.route(session)
    return spec.route


def _record_skipped(
    entries: list[dict],
    spec: PageSpec,
    panel: dict[str, str],
    reason: str,
) -> None:
    entries.append(
        _entry_from_spec(
            spec,
            panel,
            route=spec.route if isinstance(spec.route, str) else "",
            file_path=SCREENSHOT_DIR / spec.panel_key / f"{spec.panel_key}_{slugify(spec.slug)}.png",
            status="SKIPPED",
            note=reason,
        )
    )


def _has_contact_message(session: Session) -> bool:
    """Check the real admin list for at least one readable contact message."""
    session.navigate("/admin/contact-messages")
    session.settle()
    read_buttons = session.page.get_by_role("button", name=re.compile(r"^read\b", re.I))
    if read_buttons.count() and read_buttons.first.is_visible():
        return True
    # Give the table one controlled moment to finish its first render.
    session.page.wait_for_timeout(1_200)
    return bool(read_buttons.count() and read_buttons.first.is_visible())


def _submit_contact_message(
    browser: Browser,
    config: CaptureConfig,
) -> tuple[bool, str, bool]:
    """Submit one real message through the public Contact form.

    This is the only way to make the admin detail state available without editing
    the database. It uses a separate, signed-out context so the admin session is
    untouched. The hidden ``website`` honeypot is deliberately left empty.
    """
    context = browser.new_context(
        viewport={"width": 1920, "height": 1080},
        device_scale_factor=1,
        ignore_https_errors=True,
    )
    context.set_default_timeout(30_000)
    page = context.new_page()
    rate_limited = False

    def watch(response) -> None:
        nonlocal rate_limited
        try:
            if response.status == 429:
                rate_limited = True
        except Exception:
            pass

    page.on("response", watch)
    try:
        page.goto(config.base_url.rstrip("/") + "/contact", wait_until="domcontentloaded")
        try:
            page.wait_for_load_state("domcontentloaded", timeout=15_000)
        except PlaywrightTimeoutError:
            pass
        page.wait_for_timeout(800)
        page.locator('input[formControlName="name"]').first.fill(FIELD_VALUES["name"])
        page.locator('input[formControlName="email"]').first.fill(FIELD_VALUES["email"])
        page.locator('input[formControlName="subject"]').first.fill(FIELD_VALUES["subject"])
        page.locator('textarea[formControlName="message"]').first.fill(FIELD_VALUES["message"])
        page.get_by_role("button", name=re.compile(r"send message", re.I)).first.click()

        success = page.get_by_text(
            re.compile(r"thanks!? your message has been received", re.I)
        ).first
        try:
            success.wait_for(state="visible", timeout=15_000)
        except PlaywrightTimeoutError:
            if rate_limited:
                return (
                    False,
                    "HTTP 429 while submitting the contact message; the run was stopped.",
                    True,
                )
            error_text = ""
            try:
                snack = page.locator(
                    ".mat-mdc-snack-bar-label, .mat-simple-snackbar, simple-snack-bar"
                ).first
                if snack.count() and snack.is_visible():
                    error_text = snack.inner_text(timeout=1_500)
            except Exception:
                pass
            note = "The public Contact form did not confirm the message."
            if error_text.strip():
                note += f" UI message: {error_text.strip()[:200]}"
            return False, note, rate_limited
        return (
            True,
            "No contact message existed, so one real message was submitted through the "
            "public Contact form to make this detail view available.",
            rate_limited,
        )
    except Exception as exc:
        return False, f"Contact form submission failed: {str(exc)[:200]}", rate_limited
    finally:
        context.close()


def _ensure_contact_message(
    browser: Browser,
    session: Session,
    config: CaptureConfig,
) -> tuple[bool, str, bool]:
    """Make sure the admin contact detail can be opened without faking data."""
    if _has_contact_message(session):
        return True, "", False
    created, note, rate_limited = _submit_contact_message(browser, config)
    if not created:
        return False, note, rate_limited
    # Confirm through the real admin list before the detail capture runs.
    if _has_contact_message(session):
        return True, note, rate_limited
    return (
        False,
        note + " The admin list still showed no messages after submission.",
        rate_limited,
    )


def run_capture(
    config: CaptureConfig,
    *,
    accounts: Optional[list[dict[str, str]]] = None,
) -> tuple[list[dict], bool, bool]:
    """Capture all specs. Returns (entries, rate_limited, registration_done)."""
    if sync_playwright is None:
        raise SystemExit(
            "Playwright is not installed. Run: pip install -r requirements.txt "
            "and python -m playwright install chromium"
        )

    accounts = accounts or resolve_accounts()
    panels = panel_by_key(accounts)
    entries: list[dict] = []
    rate_limited = False
    previously_registered = bool(load_manifest_payload().get("registrationCompleted"))
    registration_done = previously_registered

    plan = unique_specs_by_panel(accounts, config)

    with sync_playwright() as playwright:
        browser = launch_browser(playwright, config.headless)
        try:
            for panel_key, specs in plan.items():
                panel = panels[panel_key]
                if not specs:
                    continue
                if rate_limited:
                    for spec in specs:
                        if not any(e["key"] == spec.key for e in entries):
                            _record_skipped(
                                entries,
                                spec,
                                panel,
                                "Run aborted after an HTTP 429 rate limit.",
                            )
                    continue
                context = browser.new_context(
                    viewport={"width": 1920, "height": 1080},
                    device_scale_factor=1,
                    ignore_https_errors=True,
                )
                context.set_default_timeout(30_000)
                session = Session(context, panel, config)
                try:
                    if panel["role"] == "guest":
                        session.navigate("/")
                    else:
                        session.login()
                        session.collect_ids()

                    contact_note = ""
                    if panel_key == "admin" and not rate_limited:
                        _contact_ready, contact_note, contact_rate_limited = (
                            _ensure_contact_message(browser, session, config)
                        )
                        if contact_rate_limited:
                            rate_limited = True
                            session.rate_limited = True

                    for spec in specs:
                        if rate_limited:
                            _record_skipped(
                                entries,
                                spec,
                                panel,
                                "Run aborted after an HTTP 429 rate limit.",
                            )
                            continue
                        entry = capture_spec(session, spec)
                        if spec.key == "admin:admin-contact-detail" and contact_note:
                            entry["note"] = " ".join(
                                part for part in (entry["note"], contact_note) if part
                            ).strip()
                        entries.append(entry)
                        if session.rate_limited:
                            rate_limited = True

                    if (
                        panel_key == "guest"
                        and config.forgot_password_send
                        and not rate_limited
                    ):
                        extras = _capture_verify_otp_after_send(session, panel, config)
                        for extra in extras:
                            entries = [e for e in entries if e["key"] != extra["key"]]
                            entries.append(extra)

                    # Registration runs last, because a successful OTP may sign
                    # the new account in and make the guest-only auth routes
                    # unreachable for the rest of this context.
                    if (
                        panel_key == "guest"
                        and config.register_demo
                        and config.otp_code
                        and not previously_registered
                        and not rate_limited
                    ):
                        registration_done = _attempt_registration(session, config)
                except RateLimitError:
                    rate_limited = True
                    for spec in specs:
                        if not any(e["key"] == spec.key for e in entries):
                            _record_skipped(
                                entries,
                                spec,
                                panel,
                                "Run aborted after an HTTP 429 rate limit.",
                            )
                except AuthLostError as exc:
                    for spec in specs:
                        if any(e["key"] == spec.key for e in entries):
                            continue
                        entries.append(
                            _entry_from_spec(
                                spec,
                                panel,
                                route=spec.route if isinstance(spec.route, str) else "",
                                file_path=SCREENSHOT_DIR
                                / spec.panel_key
                                / f"{spec.panel_key}_{slugify(spec.slug)}.png",
                                status="FAILED",
                                note=f"Login failed: {session.sanitize(exc)}",
                            )
                        )
                finally:
                    context.close()
        finally:
            browser.close()

    return entries, rate_limited, registration_done


def capture_spec(session: Session, spec: PageSpec) -> dict:
    panel = session.panel
    session.current_spec = spec
    session.fill_warnings = []
    file_name = f"{spec.panel_key}_{slugify(spec.slug)}.png"
    file_path = SCREENSHOT_DIR / spec.panel_key / file_name
    route = ""

    if spec.skip_reason:
        return _entry_from_spec(
            spec,
            panel,
            route=spec.route if isinstance(spec.route, str) else "",
            file_path=file_path,
            status="SKIPPED",
            note=spec.skip_reason,
        )

    try:
        resolved = _resolve_route(session, spec)
        if not resolved:
            return _entry_from_spec(
                spec,
                panel,
                route="",
                file_path=file_path,
                status="SKIPPED",
                note="No accessible record was found for this account.",
            )
        route = resolved
        session.navigate(route)

        expected_forbidden = route.split("?")[0].rstrip("/").endswith("/403")
        if re.search(r"/403$", session.page.url) and not expected_forbidden:
            return _entry_from_spec(
                spec,
                panel,
                route=route,
                file_path=file_path,
                status="FAILED",
                note="The role guard denied this route (redirected to /403).",
            )

        if spec.setup and spec.setup not in AFTER_FILL_HOOKS:
            opened = SETUP_HOOKS[spec.setup](session)
            if not opened:
                return _entry_from_spec(
                    spec,
                    panel,
                    route=route,
                    file_path=file_path,
                    status="SKIPPED",
                    note="The control needed for this state is not available for this account/data.",
                )

        if not spec.skip_fill:
            fill_forms(session)

        if spec.after_fill:
            advanced = SETUP_HOOKS[spec.after_fill](session)
            if not advanced:
                if spec.after_fill in {"project_step2", "project_step3"}:
                    return _entry_from_spec(
                        spec,
                        panel,
                        route=route,
                        file_path=file_path,
                        status="SKIPPED",
                        note="The form could not advance to this stepper state.",
                    )
                if spec.after_fill == "search_results":
                    session.fill_warnings.append(
                        "Search results could not be prepared; the empty search state was kept."
                    )

        session.settle()
        ok, capture_note = capture_page(session, file_path, spec.full_page)
        notes = [spec.note, capture_note, *session.fill_warnings[:3]]
        note = " ".join(part for part in notes if part).strip()
        if not ok:
            return _entry_from_spec(
                spec,
                panel,
                route=route,
                file_path=file_path,
                status="FAILED",
                note=note or "Screenshot capture failed.",
            )
        return _entry_from_spec(
            spec,
            panel,
            route=route,
            file_path=file_path,
            status="OK",
            note=note,
        )
    except RateLimitError:
        raise
    except AuthLostError as exc:
        return _entry_from_spec(
            spec,
            panel,
            route=route,
            file_path=file_path,
            status="FAILED",
            note=f"Session lost: {session.sanitize(exc)}",
        )
    except Exception as exc:
        return _entry_from_spec(
            spec,
            panel,
            route=route,
            file_path=file_path,
            status="FAILED",
            note=f"Capture error: {session.sanitize(exc)}",
        )


def _attempt_registration(session: Session, config: CaptureConfig) -> bool:
    """Register the demo client once, using a genuine operator-supplied OTP."""
    otp = (config.otp_code or "").strip()
    if not re.fullmatch(r"\d{6}", otp):
        session.fill_warnings.append(
            "Registration skipped: DEVPORTAL_OTP / --otp must be a genuine 6-digit code."
        )
        return False
    try:
        page = session.page
        session.navigate("/auth/register")
        page.locator('input[formControlName="name"]').fill(DEMO_REGISTRATION["name"])
        page.locator('input[formControlName="email"]').fill(DEMO_REGISTRATION["email"])
        page.locator('app-password-field input').first.fill(DEMO_REGISTRATION["password"])
        page.locator('app-password-field input').nth(1).fill(DEMO_REGISTRATION["password"])
        page.get_by_role("button", name=re.compile(r"create account|register|sign up", re.I)).click()
        page.wait_for_url(re.compile(r"/auth/verify-email"), timeout=20_000)
        session.settle()
        boxes = page.locator(".otp-box")
        for index, digit in enumerate(otp):
            boxes.nth(index).fill(digit)
        # The sixth digit auto-submits; only press the button if it is still enabled.
        verify_button = page.get_by_role("button", name=re.compile(r"verify email", re.I)).first
        if verify_button.count() and verify_button.is_visible() and verify_button.is_enabled():
            verify_button.click()
        page.wait_for_timeout(2_500)
        session.settle()
        if re.search(r"/auth/(login|register)", page.url):
            session.fill_warnings.append(
                "Registration submitted but the OTP was not accepted; no retry was attempted."
            )
            return False
        return True
    except RateLimitError:
        raise
    except Exception as exc:
        session.fill_warnings.append(f"Registration flow failed: {session.sanitize(exc)}")
        return False


def _latest_otp_from_queue(email: str) -> Optional[str]:
    """Read the newest genuine reset code from the outbound email queue.

    This is a read-only lookup against the backend's queued email job (the same
    code that was emailed). Nothing is written to the database and the value is
    never printed, so it cannot leak into logs.
    """
    backend_dir = REPO_ROOT / "backend"
    script = r"""
const path = require('node:path');
const fs = require('node:fs');
const backend = process.argv[1];
const email = (process.argv[2] || '').toLowerCase();
const mongoose = require(path.join(backend, 'node_modules', 'mongoose'));
const envText = fs.readFileSync(path.join(backend, '.env'), 'utf8');
const match = envText.match(/^\s*MONGO_URI\s*=\s*(.+)\s*$/m);
if (!match) process.exit(2);
const uri = match[1].trim().replace(/^["']|["']$/g, '');
(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const job = await mongoose.connection.db
    .collection('emailjobs')
    .findOne({ to: email, text: /\b\d{6}\b/ }, { sort: { createdAt: -1 } });
  if (!job) process.exit(3);
  const code = ((job.text || '').match(/\b(\d{6})\b/) || [])[1];
  if (code) process.stdout.write(code);
  await mongoose.disconnect();
  process.exit(code ? 0 : 3);
})().catch(() => process.exit(4));
"""
    try:
        completed = subprocess.run(
            ["node", "-e", script, str(backend_dir), email],
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    code = (completed.stdout or "").strip()
    return code if re.fullmatch(r"\d{6}", code) else None


def _wait_for_queue_otp(email: str, timeout_seconds: float = 25.0) -> Optional[str]:
    """Poll the read-only outbound queue until the newest genuine code appears."""
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        code = _latest_otp_from_queue(email)
        if code:
            return code
        time.sleep(2.0)
    return None


def _totp_code(secret: str) -> str:
    """Compute the current RFC 6238 code for a base32 secret (SHA1, 6 digits).

    The secret belongs to the temporary demo account and is never printed.
    """
    normalized = re.sub(r"\s+", "", secret).upper()
    padding = (-len(normalized)) % 8
    key = base64.b32decode(normalized + "=" * padding)
    counter = int(time.time() // 30)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**6).zfill(6)


def _demo_panel() -> dict[str, str]:
    panel = dict(GUEST_PANEL)
    panel["name"] = DEMO_REGISTRATION["name"]
    panel["email"] = DEMO_REGISTRATION["email"]
    panel["password"] = DEMO_REGISTRATION["password"]
    return panel


def _demo_login(session: "Session") -> str:
    """Sign in through the real form; report where the app sent the demo user."""
    page = session.page
    session.navigate("/auth/login", allow_auth=True)
    if "/auth/login" not in page.url:
        return "in-app"
    page.locator('input[formControlName="email"]').fill(DEMO_REGISTRATION["email"])
    page.locator("app-password-field input").fill(DEMO_REGISTRATION["password"])
    page.get_by_role("button", name=re.compile(r"^sign in$", re.I)).click()
    try:
        page.wait_for_url(
            re.compile(r"/dashboard|/auth/two-factor|/auth/verify-email"),
            timeout=25_000,
        )
    except PlaywrightTimeoutError:
        pass
    session.settle()
    if "/auth/two-factor" in page.url:
        return "two-factor"
    if "/auth/verify-email" in page.url:
        return "verify-email"
    if "/dashboard" in page.url:
        return "dashboard"
    return "failed"


def _verify_demo_email(session: "Session", allow_resend: bool = False) -> tuple[bool, str]:
    """Enter the genuine verification code that the backend queued for the demo."""
    page = session.page
    if "/auth/verify-email" not in page.url:
        session.navigate(
            f"/auth/verify-email?email={quote(DEMO_REGISTRATION['email'])}"
        )
        session.settle()
    boxes = page.locator(".otp-box")
    if boxes.count() < 6:
        return False, "The verification code boxes were not found."

    def submit_code() -> bool:
        for index, digit in enumerate(code):
            boxes.nth(index).fill(digit)
        verify_button = page.get_by_role(
            "button", name=re.compile(r"verify email", re.I)
        ).first
        if (
            verify_button.count()
            and verify_button.is_visible()
            and verify_button.is_enabled()
        ):
            verify_button.click()
        try:
            page.wait_for_url(re.compile(r"/dashboard"), timeout=25_000)
        except PlaywrightTimeoutError:
            pass
        session.settle()
        return "/dashboard" in page.url

    code = _wait_for_queue_otp(DEMO_REGISTRATION["email"], timeout_seconds=30.0)
    if not code:
        return False, "No verification email for the demo account was found in the queue."
    if submit_code():
        return True, ""

    if not allow_resend:
        return False, "The genuine verification code was not accepted."

    # At most one controlled resend, and only after the UI cooldown has passed.
    resend = page.get_by_role("button", name=re.compile(r"resend", re.I)).first
    try:
        deadline = time.time() + 70
        while time.time() < deadline and not (
            resend.count() and resend.is_visible() and resend.is_enabled()
        ):
            page.wait_for_timeout(2_000)
        if not (resend.count() and resend.is_visible() and resend.is_enabled()):
            return False, "The verification code was not accepted and resend stayed locked."
        resend.click()
        page.wait_for_timeout(2_000)
        session.settle()
    except Exception as exc:
        return False, f"The verification code was not accepted: {session.sanitize(exc)}"

    code = _wait_for_queue_otp(DEMO_REGISTRATION["email"], timeout_seconds=30.0)
    if not code:
        return False, "The resent verification email was not found in the queue."
    if submit_code():
        return True, ""
    return False, "The resent verification code was not accepted either."


def _register_demo_account(session: "Session") -> tuple[bool, str]:
    """Register the demo client once through the real form, then verify its email."""
    page = session.page
    session.navigate("/auth/register")
    page.locator('input[formControlName="name"]').fill(DEMO_REGISTRATION["name"])
    page.locator('input[formControlName="email"]').fill(DEMO_REGISTRATION["email"])
    page.locator("app-password-field input").first.fill(DEMO_REGISTRATION["password"])
    page.locator("app-password-field input").nth(1).fill(DEMO_REGISTRATION["password"])
    page.get_by_role(
        "button", name=re.compile(r"create account|register|sign up", re.I)
    ).first.click()
    try:
        page.wait_for_url(re.compile(r"/auth/verify-email"), timeout=25_000)
    except PlaywrightTimeoutError:
        alert = ""
        try:
            alert = page.locator('[role="alert"]').first.inner_text(timeout=2_000)
        except Exception:
            pass
        detail = f" UI message: {session.sanitize(alert)}" if alert else ""
        return False, f"Registration was rejected by the app.{detail}".strip()
    session.settle()
    return _verify_demo_email(session)


def _logout(session: "Session") -> None:
    page = session.page
    if "/auth/login" in page.url:
        return
    session.navigate("/dashboard")
    menu = page.locator('button[aria-label="Open profile menu"]').first
    if not menu.count():
        raise RuntimeError("The profile menu was not available to sign out.")
    menu.click()
    item = page.get_by_role("menuitem", name=re.compile(r"log out", re.I)).first
    item.wait_for(state="visible", timeout=10_000)
    item.click()
    try:
        page.wait_for_url(re.compile(r"/auth/login"), timeout=15_000)
    except PlaywrightTimeoutError:
        pass
    session.settle()


def _enable_demo_two_factor(session: "Session") -> tuple[bool, str, Optional[str]]:
    """Turn on 2FA for the demo account with a real setup key and generated code."""
    page = session.page
    session.navigate("/profile/security")
    if page.get_by_text("Two-factor authentication is on").count():
        return (
            False,
            "The demo account already had two-factor enabled before this run; "
            "the existing setting was left untouched.",
            None,
        )
    setup_button = page.get_by_role(
        "button", name=re.compile(r"set up authenticator app", re.I)
    ).first
    if not (setup_button.count() and setup_button.is_visible()):
        return False, "The authenticator setup button was not available.", None
    setup_button.click()
    secret_label = page.locator("code.setup-secret").first
    try:
        secret_label.wait_for(state="visible", timeout=15_000)
    except PlaywrightTimeoutError:
        return False, "The authenticator setup key did not appear.", None
    secret = secret_label.inner_text().strip()
    if not secret:
        return False, "The authenticator setup key was empty.", None
    code_input = page.locator('input[autocomplete="one-time-code"]').first
    code_input.fill(_totp_code(secret))
    page.get_by_role(
        "button", name=re.compile(r"enable two-factor authentication", re.I)
    ).first.click()
    try:
        page.get_by_text("Two-factor authentication is on").first.wait_for(timeout=20_000)
    except PlaywrightTimeoutError:
        return (
            False,
            "Two-factor authentication did not turn on after entering the generated code.",
            secret,
        )
    session.settle()
    return True, "", secret


def _revert_demo_two_factor(session: "Session", secret: Optional[str]) -> bool:
    """Turn 2FA back off, completing the login challenge first when needed."""
    if not secret:
        return False
    page = session.page
    if "/auth/two-factor" in page.url:
        boxes = page.locator(".otp-box")
        if boxes.count() < 6:
            return False
        for index, digit in enumerate(_totp_code(secret)):
            boxes.nth(index).fill(digit)
        try:
            page.wait_for_url(re.compile(r"/dashboard"), timeout=20_000)
        except PlaywrightTimeoutError:
            return False
        session.settle()
    if "/dashboard" not in page.url:
        session.navigate("/dashboard")
    session.navigate("/profile/security")
    if page.get_by_text("Two-factor authentication is off").count():
        return True
    disable_button = page.get_by_role(
        "button", name=re.compile(r"turn off two-factor authentication", re.I)
    ).first
    if not (disable_button.count() and disable_button.is_visible()):
        return False
    disable_button.click()
    page.locator("app-password-field input").first.fill(DEMO_REGISTRATION["password"])
    page.locator('input[formcontrolname="code"]').first.fill(_totp_code(secret))
    page.get_by_role("button", name=re.compile(r"^turn off 2fa$", re.I)).first.click()
    try:
        page.get_by_text("Two-factor authentication is off").first.wait_for(timeout=20_000)
    except PlaywrightTimeoutError:
        return False
    session.settle()
    return True


def _capture_two_factor_demo(config: CaptureConfig) -> dict:
    """Capture the real two-factor challenge page and restore the demo account.

    The demo client is registered/verified only when needed. Two-factor is turned
    on for that one demo account, the login challenge screen is captured, and the
    setting is then turned off again. No challenge code is entered before the
    screenshot, so the form stays empty in the image.
    """
    spec = PageSpec(
        "guest",
        "two-factor",
        "Two-factor challenge",
        "Auth > Two-factor",
        "/auth/two-factor",
        skip_fill=True,
        note=(
            "Reached after a real sign-in on an account with two-factor enabled; the "
            "challenge form is left unfilled."
        ),
    )
    panel = dict(GUEST_PANEL)
    file_path = SCREENSHOT_DIR / spec.panel_key / f"{spec.panel_key}_{slugify(spec.slug)}.png"

    def result(status: str, note: str) -> dict:
        return _entry_from_spec(
            spec,
            panel,
            route="/auth/two-factor",
            file_path=file_path,
            status=status,
            note=note,
        )

    secret: Optional[str] = None
    enabled_now = False
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=config.headless)
            context = browser.new_context(viewport={"width": 1920, "height": 1080})
            session = Session(context, _demo_panel(), config)
            try:
                state = _demo_login(session)
                if state in {"failed", "verify-email"}:
                    ok, message = _verify_demo_email(session, allow_resend=True)
                    if ok:
                        state = "dashboard"
                    elif state == "failed":
                        ok, message = _register_demo_account(session)
                        if not ok:
                            return result("SKIPPED", message)
                        state = "dashboard"
                    else:
                        return result("SKIPPED", message)

                if state == "dashboard":
                    ok, message, secret = _enable_demo_two_factor(session)
                    if not ok:
                        return result("FAILED", message)
                    enabled_now = True
                    _logout(session)
                    state = _demo_login(session)

                if state != "two-factor":
                    return result(
                        "FAILED",
                        "Signing in did not open the two-factor challenge page.",
                    )

                session.settle(extra_ms=800)
                captured, capture_note = capture_page(session, file_path, spec.full_page)
                if not captured:
                    return result("FAILED", capture_note or "Screenshot capture failed.")
                if not _revert_demo_two_factor(session, secret):
                    return result(
                        "FAILED",
                        "The screenshot was captured, but the temporary two-factor setting "
                        "could not be turned off on the demo account; turn it off manually.",
                    )
                return result(
                    "OK",
                    "Captured after a real sign-in on an account with two-factor enabled. "
                    "The setting was enabled only for this capture and turned off afterwards.",
                )
            finally:
                if enabled_now and secret:
                    try:
                        _revert_demo_two_factor(session, secret)
                    except Exception:
                        pass
                context.close()
    except RateLimitError:
        return result("SKIPPED", "Run stopped because the app returned HTTP 429.")
    except Exception as exc:
        message = str(exc).replace(DEMO_REGISTRATION["password"], "***")
        message = message.replace("\n", " ").strip()[:300]
        return result("FAILED", f"Two-factor capture failed: {message}")


def _capture_verify_otp_after_send(
    session: Session,
    panel: dict[str, str],
    config: CaptureConfig,
) -> list[dict]:
    """Send exactly one reset OTP from the real UI, then capture the OTP screen.

    The send happens here rather than during the forgot-password screenshot so the
    filled forgot-password form is captured before the app navigates away.

    When a genuine reset code is supplied (``--reset-otp``) or read back from the
    outbound email queue (``--otp-from-queue``), the code is entered so the app
    issues its in-memory reset token and the guarded reset-password page can be
    captured. The reset form itself is never submitted.
    """
    if not config.forgot_password_send:
        return []
    email = config.reset_email or DEMO_REGISTRATION["email"]
    otp_requested = bool(config.reset_otp or config.read_otp_from_queue)
    spec = PageSpec(
        "guest",
        "verify-otp",
        "Password reset OTP",
        "Auth > Verify reset OTP",
        "/auth/verify-otp",
        skip_fill=True,
        note=f"Reached after sending exactly one reset OTP to {email}.",
    )
    reset_spec = PageSpec(
        "guest",
        "reset-password",
        "Reset password",
        "Auth > Reset password",
        "/auth/reset-password",
        skip_fill=True,
    )
    file_path = SCREENSHOT_DIR / spec.panel_key / f"{spec.panel_key}_{slugify(spec.slug)}.png"
    reset_file = (
        SCREENSHOT_DIR
        / reset_spec.panel_key
        / f"{reset_spec.panel_key}_{slugify(reset_spec.slug)}.png"
    )
    page = session.page

    def skipped(reason: str) -> dict:
        return _entry_from_spec(
            spec,
            panel,
            route="/auth/forgot-password",
            file_path=file_path,
            status="SKIPPED",
            note=reason,
        )

    def reset_skipped(reason: str) -> dict:
        return _entry_from_spec(
            reset_spec,
            panel,
            route="/auth/forgot-password",
            file_path=reset_file,
            status="SKIPPED",
            note=reason,
        )

    try:
        session.navigate("/auth/forgot-password")
        email_input = page.locator('input[formControlName="email"]').first
        if email_input.count() and email_input.is_visible() and not email_input.input_value().strip():
            email_input.fill(email)
        if not after_fill_forgot_send(session):
            return [
                skipped(
                    "The single reset OTP request did not succeed; no retry was attempted."
                )
            ]
        session.settle(extra_ms=1_200)
        if "/auth/verify-otp" not in page.url:
            return [
                skipped(
                    "The reset OTP was requested but the app did not open the OTP screen."
                )
            ]
        # Do not navigate again: the reset email lives in Angular memory and a full
        # page load would drop it, so capture the screen the app already opened.
        ok, capture_note = capture_page(session, file_path, spec.full_page)
        verify_note = " ".join(part for part in (spec.note, capture_note) if part).strip()
        entries = [
            _entry_from_spec(
                spec,
                panel,
                route="/auth/verify-otp",
                file_path=file_path,
                status="OK" if ok else "FAILED",
                note=verify_note if ok else (capture_note or "Screenshot capture failed."),
            )
        ]
        if not otp_requested:
            return entries

        otp = (config.reset_otp or "").strip()
        if not otp and config.read_otp_from_queue:
            otp = _latest_otp_from_queue(email) or ""
        if not re.fullmatch(r"\d{6}", otp):
            entries.append(
                reset_skipped(
                    "No genuine reset code was available, so the guarded reset-password "
                    "page could not be opened."
                )
            )
            return entries

        boxes = page.locator(".otp-box")
        if boxes.count() < 6:
            entries.append(
                reset_skipped("The OTP boxes were not found on the verify screen.")
            )
            return entries
        for index, digit in enumerate(otp):
            boxes.nth(index).fill(digit)
        verify_button = page.get_by_role("button", name=re.compile(r"verify|reset", re.I)).first
        if verify_button.count() and verify_button.is_visible() and verify_button.is_enabled():
            verify_button.click()
        try:
            page.wait_for_url(re.compile(r"/auth/reset-password"), timeout=20_000)
        except PlaywrightTimeoutError:
            entries.append(
                reset_skipped(
                    "The genuine reset code was entered but the app did not open the "
                    "reset-password screen."
                )
            )
            return entries
        session.settle(extra_ms=600)
        reset_ok, reset_capture_note = capture_page(session, reset_file, reset_spec.full_page)
        source = (
            "a genuine code read from the outbound email queue (read-only)"
            if config.read_otp_from_queue and not config.reset_otp
            else "a genuine code"
        )
        reset_note = f"Reached after verifying {source}; the reset form is not submitted."
        if reset_capture_note:
            reset_note = f"{reset_note} {reset_capture_note}".strip()
        entries.append(
            _entry_from_spec(
                reset_spec,
                panel,
                route="/auth/reset-password",
                file_path=reset_file,
                status="OK" if reset_ok else "FAILED",
                note=reset_note if reset_ok else (reset_capture_note or "Screenshot capture failed."),
            )
        )
        return entries
    except RateLimitError:
        raise
    except AuthLostError:
        raise
    except Exception as exc:
        return [skipped(f"Reset OTP screen was not captured: {session.sanitize(exc)}")]


# ---------------------------------------------------------------------------
# Errors-only re-capture
# ---------------------------------------------------------------------------


def run_recapture(
    config: CaptureConfig,
    failed_entries: list[dict],
    *,
    accounts: Optional[list[dict[str, str]]] = None,
) -> tuple[list[dict], bool]:
    """Re-run only the given FAILED entries, reusing their recorded routes."""
    if sync_playwright is None:
        raise SystemExit(
            "Playwright is not installed. Run: pip install -r requirements.txt "
            "and python -m playwright install chromium"
        )
    accounts = accounts or resolve_accounts()
    panels = panel_by_key(accounts)
    updated: list[dict] = []
    rate_limited = False

    grouped: dict[str, list[dict]] = {}
    for entry in failed_entries:
        grouped.setdefault(entry.get("panelKey", "guest"), []).append(entry)

    with sync_playwright() as playwright:
        browser = launch_browser(playwright, config.headless)
        try:
            for panel_key, panel_entries in grouped.items():
                panel = panels.get(panel_key, dict(GUEST_PANEL))
                if rate_limited:
                    updated.extend(panel_entries)
                    continue
                context = browser.new_context(
                    viewport={"width": 1920, "height": 1080},
                    device_scale_factor=1,
                    ignore_https_errors=True,
                )
                session = Session(context, panel, config)
                try:
                    if panel["role"] != "guest":
                        session.login()
                        session.collect_ids()

                    contact_note = ""
                    if panel_key == "admin" and not rate_limited:
                        _contact_ready, contact_note, contact_rate_limited = (
                            _ensure_contact_message(browser, session, config)
                        )
                        if contact_rate_limited:
                            rate_limited = True
                            session.rate_limited = True

                    for old in panel_entries:
                        if rate_limited:
                            updated.append(old)
                            continue
                        setup_hook = old.get("setup")
                        if setup_hook not in SETUP_HOOKS:
                            setup_hook = None
                        after_fill_hook = old.get("afterFill")
                        if after_fill_hook not in SETUP_HOOKS:
                            after_fill_hook = None
                        spec = PageSpec(
                            panel_key=panel_key,
                            slug=old.get("key", "").split(":", 1)[-1],
                            page=old.get("page", "Page"),
                            nav=old.get("nav", ""),
                            route=old.get("route", ""),
                            setup=setup_hook,
                            after_fill=after_fill_hook,
                            full_page=bool(old.get("fullPage", True)),
                            skip_fill=bool(old.get("skipFill", False)),
                            note=old.get("note", ""),
                        )
                        if not spec.route:
                            failed = dict(old)
                            failed["status"] = "FAILED"
                            failed["note"] = "No route was recorded for this entry."
                            failed["capturedAt"] = iso_now()
                            updated.append(failed)
                            continue
                        entry = capture_spec(session, spec)
                        entry["key"] = old.get("key", entry["key"])
                        if spec.slug == "admin-contact-detail" and contact_note:
                            entry["note"] = " ".join(
                                part for part in (entry["note"], contact_note) if part
                            ).strip()
                        updated.append(entry)
                        if session.rate_limited:
                            rate_limited = True
                except RateLimitError:
                    rate_limited = True
                    updated.extend(panel_entries)
                except AuthLostError as exc:
                    for old in panel_entries:
                        failed = dict(old)
                        failed["status"] = "FAILED"
                        failed["note"] = f"Login failed: {session.sanitize(exc)}"
                        failed["capturedAt"] = iso_now()
                        updated.append(failed)
                finally:
                    context.close()
        finally:
            browser.close()

    return updated, rate_limited


# ---------------------------------------------------------------------------
# DOCX report
# ---------------------------------------------------------------------------


def build_docx(entries: list[dict], output_path: Path = REPORT_DOCX) -> None:
    if Document is None:
        print("python-docx is not installed; skipping DOCX report.")
        return

    document = Document()
    section = document.sections[0]
    section.orientation = WD_ORIENT.PORTRAIT
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Mm(17)
    section.bottom_margin = Mm(17)
    section.left_margin = Mm(18)
    section.right_margin = Mm(18)

    styles = document.styles
    styles["Normal"].font.name = "Calibri"
    styles["Normal"].font.size = Pt(10)

    counts = status_counts(entries)

    # Title page
    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_before = Mm(55)
    run = title.add_run("DevPortal")
    run.bold = True
    run.font.size = Pt(34)
    run.font.color.rgb = RGBColor(0x1F, 0x3A, 0x5F)

    subtitle = document.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_run = subtitle.add_run("Role-based screenshot capture report")
    sub_run.font.size = Pt(18)
    sub_run.font.color.rgb = RGBColor(0x44, 0x55, 0x66)

    meta = document.add_paragraph()
    meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    meta.paragraph_format.space_before = Mm(18)
    meta.add_run(
        f"Generated {iso_now()}\n"
        f"Pages captured: {counts.get('OK', 0)} OK, "
        f"{counts.get('FAILED', 0)} failed, "
        f"{counts.get('SKIPPED', 0)} skipped"
    ).font.size = Pt(11)

    notes = document.add_paragraph()
    notes.alignment = WD_ALIGN_PARAGRAPH.CENTER
    notes.paragraph_format.space_before = Mm(30)
    notes.add_run(
        "Every screenshot was taken from the running application through the real UI.\n"
        "Forms are filled with realistic dummy data and left unsubmitted. No passwords,\n"
        "one-time codes, database records or security settings are fabricated."
    ).italic = True
    document.add_page_break()

    # Navigation index
    document.add_heading("Navigation index", level=1)
    document.add_paragraph(
        "Each row shows the click path that leads to the captured page, starting from "
        "the public site or the role dashboard."
    )
    index_table = document.add_table(rows=1, cols=6)
    index_table.style = "Table Grid"
    index_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    index_table.autofit = False
    headers = ["#", "Panel", "Page / state", "How to reach", "Route", "Status"]
    column_widths_mm = (8, 19, 33, 62, 40, 12)
    for cell, text, width_mm in zip(index_table.rows[0].cells, headers, column_widths_mm):
        cell.text = text
        cell.width = Mm(width_mm)
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.bold = True
                run.font.size = Pt(8)
    for index, entry in enumerate(entries, start=1):
        cells = index_table.add_row().cells
        values = [
            str(index),
            entry.get("panel", ""),
            entry.get("page", ""),
            entry.get("navPath") or navigation_path(entry),
            entry.get("route", ""),
            entry.get("status", "FAILED"),
        ]
        for cell, text, width_mm in zip(cells, values, column_widths_mm):
            cell.text = text
            cell.width = Mm(width_mm)
            for paragraph in cell.paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(7.5)

    # One screenshot per page
    document.add_page_break()
    document.add_heading("Screenshots by page", level=1)
    first_image = True
    for index, entry in enumerate(entries, start=1):
        if not first_image:
            document.add_page_break()
        first_image = False
        heading = document.add_heading(level=2)
        heading.add_run(f"{index}. {entry.get('panel', '')} — {entry.get('page', '')}")
        reach_paragraph = document.add_paragraph()
        reach_run = reach_paragraph.add_run(
            f"How to reach: {entry.get('navPath') or navigation_path(entry)}"
        )
        reach_run.bold = True
        reach_run.font.size = Pt(9)
        route_paragraph = document.add_paragraph()
        route_run = route_paragraph.add_run(entry.get("route", ""))
        route_run.font.name = "Consolas"
        route_run.font.size = Pt(8)

        status = entry.get("status", "FAILED")
        if status != "OK":
            document.add_paragraph(
                f"Status: {status}. {entry.get('note', '') or 'No additional details.'}"
            )
            continue

        image_path = SCRIPT_DIR / entry.get("file", "")
        if not image_path.exists():
            document.add_paragraph("Screenshot file is missing from the output folder.")
            continue
        try:
            width_mm, height_mm = _fit_image_mm(image_path, max_width_mm=174, max_height_mm=222)
            document.add_picture(str(image_path), width=Mm(width_mm))
        except Exception:
            document.add_paragraph("Screenshot could not be embedded in the report.")
        if entry.get("note"):
            caption = document.add_paragraph(entry["note"])
            caption.runs[0].italic = True
            caption.runs[0].font.size = Pt(8)

    # Summary
    document.add_page_break()
    document.add_heading("Summary", level=1)
    summary = document.add_table(rows=1, cols=2)
    summary.style = "Table Grid"
    summary.rows[0].cells[0].text = "Status"
    summary.rows[0].cells[1].text = "Pages"
    for status in ("OK", "FAILED", "SKIPPED"):
        cells = summary.add_row().cells
        cells[0].text = status
        cells[1].text = str(counts.get(status, 0))

    by_panel: dict[str, dict[str, int]] = {}
    for entry in entries:
        panel = entry.get("panel", "Unknown")
        bucket = by_panel.setdefault(panel, {"OK": 0, "FAILED": 0, "SKIPPED": 0})
        bucket[entry.get("status", "FAILED")] = bucket.get(entry.get("status", "FAILED"), 0) + 1

    document.add_paragraph()
    panel_table = document.add_table(rows=1, cols=4)
    panel_table.style = "Table Grid"
    for cell, text in zip(panel_table.rows[0].cells, ["Panel", "OK", "Failed", "Skipped"]):
        cell.text = text
    for panel, bucket in by_panel.items():
        cells = panel_table.add_row().cells
        cells[0].text = panel
        cells[1].text = str(bucket.get("OK", 0))
        cells[2].text = str(bucket.get("FAILED", 0))
        cells[3].text = str(bucket.get("SKIPPED", 0))

    problems = [entry for entry in entries if entry.get("status") != "OK"]
    if problems:
        document.add_heading("Failed and skipped entries", level=2)
        for entry in problems:
            paragraph = document.add_paragraph(style="List Bullet")
            paragraph.add_run(
                f"{entry.get('panel', '')} — {entry.get('page', '')}: "
            ).bold = True
            paragraph.add_run(entry.get("note", "") or "No reason recorded.")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(output_path))


def _fit_image_mm(path: Path, max_width_mm: float, max_height_mm: float) -> tuple[float, float]:
    if Image is None:
        return max_width_mm, max_width_mm * 0.6
    with Image.open(path) as image:
        width_px, height_px = image.size
    if width_px <= 0 or height_px <= 0:
        return max_width_mm, max_width_mm
    ratio = height_px / width_px
    width_mm = max_width_mm
    height_mm = width_mm * ratio
    if height_mm > max_height_mm:
        height_mm = max_height_mm
        width_mm = height_mm / ratio
    return width_mm, height_mm


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Capture each unique DevPortal page once and build a screenshot report."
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
    parser.add_argument(
        "--only-role",
        default=None,
        help="Capture only one role: admin, pm, developer, developer2 or client.",
    )
    parser.add_argument(
        "--include-states",
        action="store_true",
        help=(
            "Also capture dialogs, drawers and stepper steps. By default only one "
            "screenshot per unique page is written."
        ),
    )
    parser.add_argument(
        "--forgot-password-send",
        action="store_true",
        help=(
            "Send exactly one reset OTP from the real forgot-password form. The "
            "recipient defaults to the demo account and can be set with --reset-email."
        ),
    )
    parser.add_argument(
        "--reset-email",
        default=os.environ.get("DEVPORTAL_RESET_EMAIL"),
        help="Recipient email used by --forgot-password-send.",
    )
    parser.add_argument(
        "--reset-otp",
        default=os.environ.get("DEVPORTAL_RESET_OTP"),
        help=(
            "Genuine 6-digit reset code to enter after sending, so the guarded "
            "reset-password page can be captured. Never guessed."
        ),
    )
    parser.add_argument(
        "--otp-from-queue",
        action="store_true",
        help=(
            "Read the just-generated reset code back from the backend outbound email "
            "queue (read-only; nothing is written) instead of passing --reset-otp."
        ),
    )
    parser.add_argument(
        "--two-factor-demo",
        action="store_true",
        help=(
            "Capture the real two-factor challenge page on the demo client. The demo "
            "account is registered/verified only when needed, 2FA is turned on just for "
            "this capture, and the setting is turned off again afterwards."
        ),
    )
    parser.add_argument(
        "--register-demo",
        action="store_true",
        help="Register the demo client once through the real form (requires --otp).",
    )
    parser.add_argument(
        "--otp",
        default=os.environ.get("DEVPORTAL_OTP"),
        help="Genuine 6-digit OTP for --register-demo. Never guessed.",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    config = CaptureConfig(
        base_url=args.base_url.rstrip("/"),
        headless=bool(args.headless),
        only_role=args.only_role,
        register_demo=bool(args.register_demo),
        forgot_password_send=bool(args.forgot_password_send),
        otp_code=args.otp,
        reset_email=args.reset_email,
        reset_otp=args.reset_otp,
        read_otp_from_queue=bool(args.otp_from_queue),
        two_factor_demo=bool(args.two_factor_demo),
        include_states=bool(args.include_states),
    )

    print(f"DevPortal screenshot capture -> {config.base_url}")
    print("Credentials are read from backend/.env overrides or seed.ts fallbacks.")
    print("No passwords or one-time codes are printed.")

    if config.two_factor_demo:
        payload = load_manifest_payload()
        previous = list(payload.get("entries", []))
        entry = _capture_two_factor_demo(config)
        merged = merge_entries(previous, [entry]) if previous else [entry]
        for item in merged:
            item["navPath"] = navigation_path(item)
        write_manifest(
            merged,
            base_url=config.base_url,
            rate_limited=bool(payload.get("rateLimited")),
            registration_done=bool(payload.get("registrationCompleted")),
            forgot_password_sent=bool(payload.get("forgotPasswordSent")),
        )
        write_csv(merged)
        build_docx(merged)
        counts = status_counts(merged)
        print(f"Two-factor entry: {entry['status']} - {entry['note']}")
        print(
            f"Done. OK={counts['OK']} FAILED={counts['FAILED']} SKIPPED={counts['SKIPPED']} "
            f"-> {SCRIPT_DIR}"
        )
        return 0 if entry["status"] != "FAILED" else 1

    if not config.only_role and SCREENSHOT_DIR.exists():
        shutil.rmtree(SCREENSHOT_DIR)
        print("Removed previous screenshots so the output contains only unique pages.")

    entries, rate_limited, registration_done = run_capture(config)
    forgot_password_sent = bool(
        config.forgot_password_send
        and any(
            entry.get("key") == "guest:verify-otp" and entry.get("status") == "OK"
            for entry in entries
        )
    )
    write_manifest(
        entries,
        base_url=config.base_url,
        rate_limited=rate_limited,
        registration_done=registration_done,
        forgot_password_sent=forgot_password_sent,
    )
    write_csv(entries)
    build_docx(entries)

    counts = status_counts(entries)
    print(
        f"Done. OK={counts['OK']} FAILED={counts['FAILED']} SKIPPED={counts['SKIPPED']} "
        f"-> {SCRIPT_DIR}"
    )
    if rate_limited:
        print("Run stopped early because the server returned HTTP 429.")
        return 2
    return 0 if counts["FAILED"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
