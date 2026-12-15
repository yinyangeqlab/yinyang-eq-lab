#!/usr/bin/env python3
"""Check the exact files staged for a public release."""

from pathlib import Path
import hashlib
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
blocked_parts = {
    "node_modules", ".git", ".next", ".vinext", ".wrangler",
    ".sites-checkout", ".sites-runtime", ".agents", ".codex",
    "infra", "local", "curated", "music library", "dist", "artifacts",
    "outputs", "work", "__pycache__",
}
blocked_names = {
    ".owner-research-token", ".owner-token", "shootout.sqlite3",
}
blocked_suffixes = {
    ".pem", ".key", ".p12", ".pfx", ".sqlite", ".sqlite3",
    ".db", ".mp3", ".flac", ".wav", ".ogg", ".m4a",
}
patterns = {
    "private key": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "GitHub token": re.compile(rb"\b(?:gh[oprsu]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"),
    "AWS access key": re.compile(rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    "target seed data": re.compile(rb"(?i)INSERT(?:\s+OR\s+IGNORE)?\s+INTO\s+[`\"]?targets\b"),
    "assigned credential": re.compile(
        rb"(?i)(?:api[_-]?key|api[_-]?token|client[_-]?secret|access[_-]?token|"
        rb"owner[_-]?analytics[_-]?token|private[_-]?access[_-]?password)"
        rb"\s*[=:]\s*['\"][^'\"\r\n]{16,}['\"]"
    ),
}

result = subprocess.run(
    ["git", "ls-files", "--stage", "-z"], cwd=ROOT, capture_output=True, check=True
)
changed = subprocess.run(
    ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMRTU", "-z"],
    cwd=ROOT, capture_output=True, check=True,
)
staged_paths = set(changed.stdout.split(b"\0")) - {b""}
# ls-files lists the entire index, including unchanged published source. Check
# only staged additions/changes; new fixture files still receive every guard.
entries = [
    entry.split(b"\t", 1) for entry in result.stdout.split(b"\0")
    if entry and entry.split(b"\t", 1)[1] in staged_paths
]
paths = [Path(path.decode()) for _, path in entries]
if not paths:
    sys.exit("No staged files to check. Run git add -A first.")

# Only these reviewed source files may cross the infrastructure exclusion.
public_infra = {
    "infra/pulumi/" + name for name in (
        "index.ts", "private-gate.mjs", "shootout-failure-logger.mjs", "abuse-controls.mjs", "abuse-controls.d.mts",
        "public-assets.mjs", "public-assets.d.mts", "package.json", "package-lock.json",
        "tsconfig.json", "Pulumi.yaml",
    )
} | {"infra/cost-guard/worker.mjs", "infra/cost-guard/policy.mjs"}
# This release evidence contains disposable, erased fixture IDs, never credentials.
public_evidence_root = Path("docs/verification/continue-button-release")
public_evidence = {
    (public_evidence_root / name).as_posix() for name in (
        "REPORT.md", "assets.log", "build.log", "deployment.log", "erasure-verification.json",
        "live-desktop.png", "live-flow-events.json", "live-mobile.png", "live-verification.json",
        "no-drift.log", "source-scope.json", "types.log",
    )
}


# Reviewed in-memory SQLite fixtures contain synthetic target rows,
# not private numerical target seeds. Only these exact blobs waive that one rule;
# every credential/path guard still applies, and any edited/new fixture fails closed.
reviewed_synthetic_target_fixtures = {
    "scripts/checks/access-and-data/check_audit_privacy.mjs": "7f9a887dce3f2ec50e6982a58f65aa2d9203be9f7835f8626aac7e1f770805e5",
    "scripts/check_ranked_runs.mjs": "fef9178529a39359e2206a96b50870cfaf1e3bb0cec601d25dc01fa8fa39410d",
    "scripts/checks/research/check_personal_research.mjs": "0912f5452eb92893e0ad8b320ef0b7fbfa16bae4889c8a7c61f332be2272f705",
    "scripts/checks/research/check_community_reference.mjs": "c273ac50fa9d636a0ef67d18bc41d89961e19814ac24ee4ec06a1d04d0de16e9",
    "scripts/checks/research/check_community_eligibility.mjs": "b54d0ee8cd7b65728eb02c27e00f9d8b452f51f81dace395b30c581db417cc6a",
    "scripts/checks/research/check_community_v2_report.mjs": "60f283f59e315ac027cf296d069ce8bf0ed79aed27d4db208e85715d7b82f42e",
    "scripts/checks/research/check_community_v2_coverage.mjs": "453be836e664b5d4b828ca1cdc3b55437ef64ac0b806fb0bf7b70abfeedeb0a9",
    "scripts/checks/research/check_community_v2_scope.mjs": "3feaba1e4e39c2996e6876893adb3b860bc7bee47425edff84e08cd5e2dffb69",
    "scripts/checks/application/check_target_context_and_changes.mjs": "8a461b0ec764ef1c31d3d0e2d4bec0f1b96f9a59f8723a55b065e86b90cde2ae",
    "scripts/checks/application/check_yinyangeq_history.mjs": "f2483f1b9642069fce1d9a88ebaf3d8d3df02e86dd985c25d1be433d61e0c37a",
    "scripts/checks/research/check_guided_research.mjs": "ce97dcceeae5730e11857b5f053d6643879785618510f3cdb59a03e8a9dfe2c1",
}

issues = []
for (metadata, _), rel in zip(entries, paths):
    if metadata.startswith(b"120000 "):
        issues.append(f"{rel}: symlink")
        continue
    name = rel.name.lower()
    parts = {part.lower() for part in rel.parts}
    if (
        (parts & blocked_parts and rel.as_posix() not in public_infra)
        or (rel.is_relative_to(public_evidence_root) and rel.as_posix() not in public_evidence)
        or rel.parts[0] in {"private", "archive", "recovery-inputs", ".recovery-local"}
        or name in blocked_names
        or name.startswith(".env")
        or name.startswith(".dev.vars")
        or (name.startswith("pulumi.") and name.endswith(".yaml") and rel.as_posix() != "infra/pulumi/Pulumi.yaml")
        or rel.suffix.lower() in blocked_suffixes
        or any(word in name for word in ("credential", "token", "secret"))
    ):
        issues.append(f"{rel}: blocked path")
        continue
    staged = subprocess.run(
        ["git", "show", f":{rel.as_posix()}"],
        cwd=ROOT, capture_output=True,
    )
    if staged.returncode:
        issues.append(f"{rel}: cannot read staged content")
        continue
    data = staged.stdout
    for label, pattern in patterns.items():
        if pattern.search(data):
            if (label == "target seed data"
                and reviewed_synthetic_target_fixtures.get(rel.as_posix()) == hashlib.sha256(data).hexdigest()):
                continue
            issues.append(f"{rel}: possible {label}")

if issues:
    print("Release check failed:")
    for issue in issues:
        print(" -", issue)
    sys.exit(1)
print(f"Release check passed for {len(paths)} staged files.")
