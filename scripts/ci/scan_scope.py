"""Git-only delta scoping for the self-contained traditional-scanner CI bundle.

This is the stdlib-only subset of ``harness.oneshot.scope`` that
``traditional_scan.py`` needs (issue #879): the CI bundle is copied into
other repositories and must run with no harness package, no database and no
third-party dependency, so it cannot import the harness.

Behaviour is deliberately identical to the harness module (same
``Thresholds`` defaults, same git commands, same numstat parsing). The
harness keeps its copy because one-shot mode needs the import-graph closure
too; keep the shared decisions (auto-mode thresholds) in step if either
moves.
"""

from __future__ import annotations

import subprocess
from dataclasses import dataclass, field
from pathlib import Path

GIT_TIMEOUT = 120


@dataclass
class Thresholds:
    """Escalation triggers for auto mode; also the weekly-full-scan backstop."""

    stale_days: float = 8.0
    max_changed_files: int = 150
    max_changed_ratio: float = 0.25
    max_changed_lines: int = 1000
    max_reverify_alerts: int = 20


@dataclass
class ModeDecision:
    mode: str  # "delta" | "full"
    reasons: list[str] = field(default_factory=list)


@dataclass
class Scope:
    head_sha: str
    base_sha: str | None
    changed_files: dict[str, int]  # path -> added+deleted lines
    changed_lines: int
    total_files: int
    impact_files: set[str] = field(default_factory=set)


def _git(repo: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True, text=True, timeout=GIT_TIMEOUT, check=False,
    )


def head_sha(repo: Path) -> str | None:
    result = _git(repo, "rev-parse", "HEAD")
    return result.stdout.strip() if result.returncode == 0 else None


def merge_base(repo: Path, base_ref: str) -> str | None:
    result = _git(repo, "merge-base", base_ref, "HEAD")
    return result.stdout.strip() if result.returncode == 0 else None


def total_tracked_files(repo: Path) -> int:
    result = _git(repo, "ls-files")
    if result.returncode != 0:
        return 0
    return len([line for line in result.stdout.splitlines() if line.strip()])


def changed_files(repo: Path, base_sha: str) -> dict[str, int]:
    """Path -> added+deleted lines from ``base_sha..HEAD`` (git numstat)."""
    result = _git(repo, "diff", "--numstat", base_sha, "HEAD", "--")
    if result.returncode != 0:
        raise RuntimeError(f"git diff failed: {result.stderr.strip()[:300]}")
    changes: dict[str, int] = {}
    for line in result.stdout.splitlines():
        parts = line.split("\t")
        if len(parts) != 3:
            continue
        added, deleted, path = parts
        if path.startswith('"'):
            try:
                path = path.strip('"').encode().decode("unicode_escape")
            except (UnicodeDecodeError, ValueError):
                pass
        count = sum(
            int(value) for value in (added, deleted) if value.isdigit()
        )
        changes[path] = changes.get(path, 0) + count
    return changes


def decide_mode(
    requested: str,
    *,
    has_baseline: bool,
    baseline_age_days: float | None,
    scope: Scope,
    reverify_count: int = 0,
    thresholds: Thresholds | None = None,
) -> ModeDecision:
    """Resolve the effective scan mode. Auto rules (agreed design, #6):

    full when there is no baseline, the baseline is stale, or the diff is
    too large for delta scoping to pay for itself; delta otherwise.
    """
    thresholds = thresholds or Thresholds()
    reasons: list[str] = []
    if requested == "full":
        return ModeDecision("full", ["requested:full"])
    if requested not in {"auto", "delta"}:
        raise ValueError(f"unknown scan mode: {requested}")
    if not has_baseline:
        return ModeDecision("full", ["no prior analysis on base branch"])
    if baseline_age_days is not None and baseline_age_days > thresholds.stale_days:
        reasons.append(
            f"baseline stale ({baseline_age_days:.1f}d > {thresholds.stale_days}d)"
        )
    changed = len(scope.changed_files)
    if changed > thresholds.max_changed_files:
        reasons.append(f"changed files {changed} > {thresholds.max_changed_files}")
    if scope.total_files > 0:
        ratio = changed / scope.total_files
        if ratio > thresholds.max_changed_ratio:
            reasons.append(
                f"changed ratio {ratio:.2f} > {thresholds.max_changed_ratio}"
            )
    if scope.changed_lines > thresholds.max_changed_lines:
        reasons.append(
            f"changed lines {scope.changed_lines} > {thresholds.max_changed_lines}"
        )
    if reverify_count > thresholds.max_reverify_alerts:
        reasons.append(
            f"re-verify set {reverify_count} > {thresholds.max_reverify_alerts}"
        )
    if reasons:
        return ModeDecision("full", reasons)
    return ModeDecision("delta", ["diff within thresholds"])
