#!/usr/bin/env python3
"""Traditional scanner CI driver (issue #801, epic #795 slice 6).

Runs pinned non-LLM scanners (semgrep, gitleaks, trivy fs) on a checkout:

* delta mode scans only the files changed since the merge-base, staged into a
  throwaway tree so every tool sees repo-relative paths;
* full mode scans the checkout (scheduled / push-to-main backstop);
* auto mode reuses the one-shot diff-size thresholds (``scan_scope.py``, the
  stdlib copy of the harness's delta scoping) to choose delta vs full (large
  PRs escalate to full with the reason).

Every tool emits SARIF 2.1.0 into ``<out>/sarif/`` (bounded, validated).
``upload`` probes code-scanning capability, then pushes those documents to
GitHub code scanning with the same REST calls ``GitHubProvider`` makes, using
only ``urllib`` (issue #879): this script is copied into other repositories
as part of the CI bundle and must run with no harness package, no database
and no third-party dependency. ``GITHUB_API_URL`` selects the API base
(GitHub Enterprise Server), ``GITHUB_TOKEN`` is the credential. When the
repository has no GHAS/code-scanning entitlement the probe
(and, if it passes, the upload response) returns HTTP 403 ("Advanced
Security must be enabled...") — that is reported as a neutral ``notice``
plus job summary and the SARIF still ships as a workflow artifact; it is
never treated as a failure. Any other probe/upload failure fails the job.

Stdout/summary carry bounded counts only, never finding prose or tokens.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

CI_DIR = Path(__file__).resolve().parent
if str(CI_DIR) not in sys.path:
    sys.path.insert(0, str(CI_DIR))

from install_scanners import (  # noqa: E402
    load_pins,
    verify_pinned_version,
)
from scan_scope import (  # noqa: E402
    Scope,
    Thresholds,
    changed_files as scope_changed_files,
    decide_mode,
    head_sha,
    merge_base,
    total_tracked_files,
)

TOOL_ORDER = ("semgrep", "gitleaks", "trivy")
MAX_SARIF_RESULTS = 1000
MAX_SARIF_BYTES = 8_000_000
MAX_STAGED_FILE_BYTES = 5_000_000
MAX_SKIPPED_LISTED = 25
STAGE_CONTROL_FILES = {".semgrepignore"}
FULL_EXCLUDES = (
    ".git", ".venv", "venv", "node_modules", "frontend/node_modules",
    "frontend/dist", "dist", "build", "__pycache__", ".pytest_cache", "data",
)
TRIVY_SKIP_DIRS = (
    ".git", ".venv", "venv", "node_modules", "frontend/node_modules",
    "dist", "build", "__pycache__",
)
GITLEAKS_PINNED_CONFIG = '[extend]\nuseDefault = true\n'
DEFAULT_GITHUB_API = "https://api.github.com"
GITHUB_HTTP_TIMEOUT_S = 30.0
GITHUB_SARIF_STATUS_POLLS = 5
GITHUB_SARIF_STATUS_POLL_S = 2.0
TOOL_TIMEOUTS = {"semgrep": 600, "gitleaks": 180, "trivy": 420}
SEMGREP_DELTA_TIMEOUT_S = 480
# 403 bodies that mean "this repository has no code-scanning entitlement",
# never a transient/permission failure. Checked only when the status is 403.
GHAS_403_MARKERS = (
    "advanced security must be enabled",
    "code scanning is not enabled",
    "code scanning is disabled",
)


def _utcnow() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _escape_cmd(text: str) -> str:
    return (
        str(text).replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    )


# Markdown metacharacters that could start a link/image, close a code span, or
# open a raw HTML tag/entity in the job summary.
_MD_ESCAPE_CHARS = ("\\", "`", "[", "]", "(", ")", "!", "|", "<", ">", "&")


def _escape_md(text: str | None) -> str:
    """Escape PR-controlled text for a one-line Markdown bullet/table cell.

    Newlines/CR are collapsed, never emitted, so a hostile path or tool error
    cannot forge a bullet, section header, or live image/link in the job summary.
    """
    one_line = " ".join(str(text or "").split())
    for char in _MD_ESCAPE_CHARS:
        one_line = one_line.replace(char, "\\" + char)
    return one_line


def annotate(level: str, title: str, message: str) -> None:
    print(
        f"::{level} title={_escape_cmd(title)}::{_escape_cmd(message)}",
        flush=True,
    )


def _bounded_error(stderr: str, token: str | None = None) -> str:
    text = " ".join((stderr or "").split())
    if token:
        text = text.replace(token, "***")
    return text[-240:]


def _write_github_output(path: str | None, values: dict[str, str]) -> None:
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        for key, value in values.items():
            clean = str(value).replace("\n", " ")
            handle.write(f"{key}={clean}\n")


# ---------------------------------------------------------------------------
# Delta file selection
# ---------------------------------------------------------------------------

_RENAME_BRACE_RE = re.compile(r"^(.*)\{(.*) => (.*)\}(.*)$")


def normalize_changed_path(path: str) -> str:
    """Resolve git's rename notation (``a/{old => new}`` / ``old => new``)."""
    if " => " not in path:
        return path
    match = _RENAME_BRACE_RE.match(path)
    if match:
        prefix, _old, new, suffix = match.groups()
        return f"{prefix}{new}{suffix}"
    return path.split(" => ", 1)[1]


@dataclass
class DeltaSelection:
    base_sha: str
    changed: dict[str, int]
    scannable: list[str] = field(default_factory=list)
    skipped: list[dict[str, str]] = field(default_factory=list)


def select_delta(repo: Path, base_ref: str, max_staged_file_bytes: int = MAX_STAGED_FILE_BYTES) -> DeltaSelection:
    """Changed files since merge-base, classified into scannable vs skipped.

    Reuses the one-shot scope primitives (``merge_base``/``changed_files``):
    delta applies to scan effort only, and the scheduled full scan bounds
    whatever changed-file scoping cannot see.
    """
    base_sha = merge_base(repo, base_ref)
    if not base_sha:
        raise RuntimeError(
            f"could not resolve merge-base for base ref {base_ref!r}; "
            "fetch the base branch (checkout fetch-depth: 0) or pass --mode full"
        )
    changes = scope_changed_files(repo, base_sha)
    selection = DeltaSelection(base_sha=base_sha, changed=changes)
    for raw_path, _lines in sorted(changes.items()):
        rel = normalize_changed_path(raw_path)
        parts = Path(rel).parts
        if not rel or rel.startswith("/") or any(p in {"..", ""} for p in parts):
            selection.skipped.append({"path": rel or raw_path, "reason": "unsafe_path"})
            continue
        if rel in STAGE_CONTROL_FILES:
            selection.skipped.append({"path": rel, "reason": "scanner_control_file"})
            continue
        source = repo / rel
        if source.is_symlink():
            selection.skipped.append({"path": rel, "reason": "symlink"})
            continue
        if not source.exists():
            selection.skipped.append({"path": rel, "reason": "deleted_or_missing"})
            continue
        if not source.is_file():
            selection.skipped.append({"path": rel, "reason": "not_a_file"})
            continue
        if source.stat().st_size > max_staged_file_bytes:
            selection.skipped.append(
                {"path": rel, "reason": f"larger_than_{max_staged_file_bytes}_bytes"}
            )
            continue
        selection.scannable.append(rel)
    return selection


def stage_delta(repo: Path, stage_dir: Path, files: list[str]) -> None:
    """Copy the scannable delta files into an isolated tree (no .git/config)."""
    if stage_dir.exists():
        shutil.rmtree(stage_dir)
    stage_dir.mkdir(parents=True)
    for rel in files:
        source = repo / rel
        dest = stage_dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)


# ---------------------------------------------------------------------------
# SARIF handling
# ---------------------------------------------------------------------------


def cap_sarif(
    doc: dict,
    *,
    max_results: int = MAX_SARIF_RESULTS,
    max_bytes: int = MAX_SARIF_BYTES,
) -> tuple[dict, dict]:
    """Bound one SARIF document's result count and serialized size."""
    runs = doc.get("runs")
    if not isinstance(runs, list) or not runs or not isinstance(runs[0], dict):
        raise ValueError("SARIF has no runs")
    run = runs[0]
    results = run.get("results")
    if not isinstance(results, list):
        results = []
        run["results"] = results
    original = len(results)
    kept = results
    if original > max_results:
        kept = kept[:max_results]
    truncated = False

    def _size(doc_value: dict) -> int:
        return len(json.dumps(doc_value, indent=2).encode("utf-8"))

    run["results"] = kept
    while _size(doc) > max_bytes and kept:
        truncated = True
        kept = kept[: max(0, len(kept) // 2)]
        run["results"] = kept
    if _size(doc) > max_bytes:
        raise ValueError(
            f"SARIF exceeds {max_bytes} bytes even with zero results"
        )
    info = {
        "original_results": original,
        "kept_results": len(kept),
        "truncated": truncated or len(kept) < original,
    }
    if info["truncated"]:
        run.setdefault("properties", {})["harness_ci_truncated"] = {
            "original_results": original,
            "kept_results": len(kept),
            "max_results": max_results,
            "max_bytes": max_bytes,
        }
    return doc, info


def validate_sarif(path: Path) -> tuple[dict, str, int]:
    if not path.is_file():
        raise RuntimeError(f"scanner produced no SARIF at {path.name}")
    if path.stat().st_size > MAX_SARIF_BYTES * 4:
        raise RuntimeError(f"scanner SARIF is unexpectedly large ({path.stat().st_size} bytes)")
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"scanner SARIF is not valid JSON: {exc}") from exc
    runs = doc.get("runs")
    if not isinstance(runs, list) or not runs or not isinstance(runs[0], dict):
        raise RuntimeError("scanner SARIF has no runs")
    driver = ((runs[0].get("tool") or {}).get("driver") or {})
    name = str(driver.get("name") or "").strip()
    if not name:
        raise RuntimeError("scanner SARIF has no tool.driver.name")
    results = runs[0].get("results")
    if not isinstance(results, list):
        runs[0]["results"] = []
        results = []
    return doc, name, len(results)


# ---------------------------------------------------------------------------
# Scanner invocation
# ---------------------------------------------------------------------------


def _semgrep_configs(rules_dir: Path, pins: dict) -> list[str]:
    args: list[str] = []
    for relative in pins["semgrep"]["rules"]["directories"]:
        directory = rules_dir / relative
        if not directory.is_dir():
            raise RuntimeError(f"pinned semgrep rules directory missing: {relative}")
        args.extend(["--config", str(directory)])
    return args


def build_tool_command(
    tool: str,
    *,
    prefix: Path,
    rules_dir: Path,
    pins: dict,
    out_dir: Path,
    sarif_path: Path,
    target: str,
    delta: bool,
    work_dir: Path,
) -> list[str]:
    semgrep_bin = prefix / "semgrep-venv" / "bin" / "semgrep"
    if tool == "semgrep":
        configs = _semgrep_configs(rules_dir, pins)
        cmd = [
            str(semgrep_bin), "scan", *configs,
            "--no-rewrite-rule-ids", "--sarif", "--output", str(sarif_path),
            "--metrics=off", "--disable-version-check", "--timeout", "30",
            "--max-target-bytes", "1000000", "--quiet",
        ]
        if delta:
            cmd.append("--no-git-ignore")
        else:
            for exclude in FULL_EXCLUDES:
                cmd.extend(["--exclude", exclude])
        cmd.append(target)
        return cmd
    if tool == "gitleaks":
        config = work_dir / "gitleaks.toml"
        config.write_text(GITLEAKS_PINNED_CONFIG, encoding="utf-8")
        ignore_dir = work_dir / "gitleaks-ignore-empty"
        ignore_dir.mkdir(parents=True, exist_ok=True)
        return [
            str(prefix / "bin" / "gitleaks"), "dir", target,
            "--config", str(config),
            "--report-format", "sarif", "--report-path", str(sarif_path),
            "--no-banner", "--redact", "--exit-code", "0", "--log-level", "error",
            "--max-target-megabytes", "5", "--timeout", "120",
            "--gitleaks-ignore-path", str(ignore_dir),
        ]
    if tool == "trivy":
        cmd = [
            str(prefix / "bin" / "trivy"), "fs",
            "--scanners", "vuln", "--format", "sarif", "--output", str(sarif_path),
            "--no-progress", "--disable-telemetry", "--skip-version-check",
            "--quiet", "--ignorefile", "", "--config", "",
        ]
        for directory in TRIVY_SKIP_DIRS:
            cmd.extend(["--skip-dirs", directory])
        cmd.append(target)
        return cmd
    raise ValueError(f"unknown tool: {tool}")


def _tool_version(tool: str, prefix: Path, pins: dict) -> str:
    expected = pins[tool]["version"]
    if tool == "semgrep":
        binary = prefix / "semgrep-venv" / "bin" / "semgrep"
        verify_pinned_version(binary, ["--version"], expected)
    elif tool == "gitleaks":
        verify_pinned_version(prefix / "bin" / "gitleaks", ["version"], expected)
    else:
        verify_pinned_version(prefix / "bin" / "trivy", ["--version"], expected)
    return expected


def run_tool(
    tool: str,
    *,
    prefix: Path,
    rules_dir: Path,
    pins: dict,
    out_dir: Path,
    target: str,
    cwd: Path,
    delta: bool,
    work_dir: Path,
    timeout: int,
) -> dict:
    sarif_path = out_dir / "sarif" / f"{tool}.sarif"
    sarif_path.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    record: dict = {
        "tool": tool,
        "version": pins[tool]["version"],
        "status": "failed",
        "findings": 0,
        "sarif": str(sarif_path.relative_to(out_dir)),
        "driver": None,
        "capped": None,
        "duration_s": 0.0,
        "error": None,
    }
    try:
        _tool_version(tool, prefix, pins)
        cmd = build_tool_command(
            tool, prefix=prefix, rules_dir=rules_dir, pins=pins, out_dir=out_dir,
            sarif_path=sarif_path, target=target, delta=delta, work_dir=work_dir,
        )
        try:
            proc = subprocess.run(
                cmd, cwd=str(cwd), capture_output=True, text=True,
                timeout=timeout, check=False,
                env={**os.environ, "SEMGREP_SETTINGS_FILE": str(work_dir / "semgrep-settings.yml")},
            )
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(f"{tool} timed out after {timeout}s") from exc
        except OSError as exc:
            raise RuntimeError(f"scanner unavailable: {exc}") from exc
        if proc.returncode != 0:
            raise RuntimeError(
                f"exit {proc.returncode}: {_bounded_error(proc.stderr or proc.stdout)}"
            )
        doc, driver, count = validate_sarif(sarif_path)
        capped_doc, cap_info = cap_sarif(doc)
        sarif_path.write_text(json.dumps(capped_doc, indent=2), encoding="utf-8")
        record.update(
            status="ok",
            findings=cap_info["kept_results"],
            driver=driver,
            capped=cap_info,
        )
        if cap_info["truncated"]:
            annotate(
                "warning", "SARIF result cap applied",
                f"{tool}: {cap_info['original_results']} results capped to "
                f"{cap_info['kept_results']} (max {MAX_SARIF_RESULTS} results / "
                f"{MAX_SARIF_BYTES} bytes). Not a clean result.",
            )
    except (RuntimeError, ValueError, OSError) as exc:
        record["error"] = _bounded_error(str(exc))
        sarif_path.unlink(missing_ok=True)
    record["duration_s"] = round(time.monotonic() - started, 2)
    return record


# ---------------------------------------------------------------------------
# Summary rendering
# ---------------------------------------------------------------------------


def _fmt_skipped(skipped: list[dict[str, str]]) -> list[str]:
    lines = []
    for item in skipped[:MAX_SKIPPED_LISTED]:
        lines.append(f"- {_escape_md(item['path'])} — {_escape_md(item['reason'])}")
    if len(skipped) > MAX_SKIPPED_LISTED:
        lines.append(f"- … {len(skipped) - MAX_SKIPPED_LISTED} more skipped path(s)")
    return lines


def render_summary_md(summary: dict) -> str:
    lines = [
        "## Traditional scanners (issue #801)",
        "",
        f"- **Status:** `{summary['status']}`",
        f"- **Mode:** `{summary['mode']}` (requested `{summary['requested_mode']}`; "
        f"{'; '.join(_escape_md(reason) for reason in summary['reasons']) or 'no reasons'})",
        f"- **Base:** {_escape_md(summary.get('base_ref') or '-')} @ `{(summary.get('base_sha') or '-')[:12]}` "
        f"→ HEAD `{(summary.get('head_sha') or '-')[:12]}`",
        f"- **Changed files:** {summary['changed_files']} "
        f"(staged for scan: {summary['staged_files']})",
    ]
    if summary["status"] == "no_changed_files":
        lines += [
            "",
            "> **Warning:** no scannable changed files — no tool ran for this run. "
            "This is **not** a clean scan result.",
        ]
    if summary.get("skipped"):
        lines += ["", "### Skipped paths", "", *_fmt_skipped(summary["skipped"])]
    if summary.get("tools"):
        lines += [
            "",
            "| Tool | Version | Status | Findings | Capped | Duration | SARIF |",
            "|---|---|---|---|---|---|---|",
        ]
        for tool in summary["tools"]:
            capped = tool.get("capped") or {}
            capped_text = (
                f"yes ({capped['original_results']}→{capped['kept_results']})"
                if capped.get("truncated") else "no"
            )
            lines.append(
                f"| {_escape_md(tool['tool'])} | {_escape_md(tool['version'])} | "
                f"{_escape_md(tool['status'])} | {tool['findings']} | {capped_text} | "
                f"{tool['duration_s']}s | {_escape_md(tool['sarif'])} |"
            )
        failures = [tool for tool in summary["tools"] if tool["status"] != "ok"]
        if failures:
            lines += ["", "### Tool failures", ""]
            for tool in failures:
                lines.append(
                    f"- {_escape_md(tool['tool'])}: "
                    f"{_escape_md(tool.get('error') or 'failed')}"
                )
    if summary.get("annotations"):
        lines += ["", "### Notes", ""]
        lines += [f"- {_escape_md(note)}" for note in summary["annotations"]]
    lines += [
        "",
        f"_Run duration: {summary['duration_s']}s. Scanner findings are leads, "
        "not triaged findings._",
        "",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# scan subcommand
# ---------------------------------------------------------------------------


def _resolve_mode(
    requested: str,
    repo: Path,
    base_ref: str | None,
) -> tuple[str, list[str], DeltaSelection | None]:
    if requested not in {"auto", "delta", "full"}:
        raise ValueError(f"unknown mode: {requested}")
    if requested == "full":
        return "full", ["requested:full"], None
    if not base_ref:
        raise RuntimeError(f"base ref is required for mode={requested}")
    selection = select_delta(repo, base_ref)
    if requested == "delta":
        return "delta", [f"requested:delta ({len(selection.scannable)} changed path(s))"], selection
    head = head_sha(repo) or ""
    scope = Scope(
        head_sha=head,
        base_sha=selection.base_sha,
        changed_files=selection.changed,
        changed_lines=sum(selection.changed.values()),
        total_files=total_tracked_files(repo),
    )
    decision = decide_mode(
        "auto",
        has_baseline=True,
        baseline_age_days=0.0,
        scope=scope,
        thresholds=Thresholds(),
    )
    return decision.mode, decision.reasons, selection


def cmd_scan(args: argparse.Namespace) -> int:
    started = time.monotonic()
    repo = Path(args.repo).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    prefix = Path(args.prefix).resolve()
    pins_path = Path(args.pins).resolve()
    base_ref = args.base or None
    notes: list[str] = []
    tools: list[dict] = []
    skipped: list[dict[str, str]] = []
    changed_count = 0
    staged_files = 0
    base_sha: str | None = None
    mode = args.mode
    reasons: list[str] = []
    status = "failed"

    try:
        pins = load_pins(pins_path)
        mode, reasons, selection = _resolve_mode(args.mode, repo, base_ref)
        head = head_sha(repo)
        if not head:
            raise RuntimeError(f"not a git repository with commits: {repo}")
        if mode == "full":
            target = "."
            cwd = repo
            delta = False
            if selection is not None:
                # auto escalated to full: keep the diff size visible in summary
                changed_count = len(selection.changed)
        else:
            assert selection is not None
            base_sha = selection.base_sha
            changed_count = len(selection.changed)
            skipped = list(selection.skipped)
            if not selection.scannable:
                status = "no_changed_files"
                reasons = list(reasons) + [
                    f"{changed_count} changed path(s), none scannable"
                ]
                annotate(
                    "warning", "No scannable changed files",
                    f"delta scan had {changed_count} changed path(s) and staged 0 "
                    f"files ({len(skipped)} skipped). Nothing was scanned; this is "
                    "NOT a clean scan result.",
                )
                return _finish_scan(
                    out_dir, args, status=status, mode=mode, requested_mode=args.mode,
                    reasons=reasons, base_ref=base_ref, base_sha=base_sha, head_sha=head,
                    changed_count=changed_count, staged_files=0, skipped=skipped,
                    tools=[], notes=notes, started=started,
                    github_output=args.github_output,
                )
            stage_dir = out_dir / "delta-tree"
            stage_delta(repo, stage_dir, selection.scannable)
            staged_files = len(selection.scannable)
            target = "."
            cwd = stage_dir
            delta = True
            if selection.skipped:
                annotate(
                    "notice", "Delta files skipped",
                    f"{len(selection.skipped)} changed path(s) were not staged "
                    "(deleted, symlink, oversize, or scanner control file); see summary.",
                )
        rules_dir = prefix / "semgrep-rules"
        work_dir = out_dir / "work"
        work_dir.mkdir(parents=True, exist_ok=True)
        # Deterministic invocation order + per-tool timeouts.
        for tool in TOOL_ORDER:
            timeout = TOOL_TIMEOUTS[tool]
            if tool == "semgrep" and delta:
                timeout = SEMGREP_DELTA_TIMEOUT_S
            record = run_tool(
                tool, prefix=prefix, rules_dir=rules_dir, pins=pins, out_dir=out_dir,
                target=target, cwd=cwd, delta=delta, work_dir=work_dir,
                timeout=timeout,
            )
            tools.append(record)
            if record["status"] != "ok":
                annotate(
                    "error", f"Traditional scanner failed: {tool}",
                    f"{tool} failed: {record.get('error') or 'unknown error'}",
                )
        status = "ok" if tools and all(t["status"] == "ok" for t in tools) else "failed"
    except Exception as exc:  # noqa: BLE001 - report every failure visibly, never skip
        status = "failed"
        notes.append(f"scan aborted: {_bounded_error(str(exc))}")
        annotate("error", "Traditional scanner run failed", _bounded_error(str(exc)))
    return _finish_scan(
        out_dir, args, status=status, mode=mode, requested_mode=args.mode,
        reasons=reasons, base_ref=base_ref, base_sha=base_sha,
        head_sha=head_sha(repo), changed_count=changed_count,
        staged_files=staged_files, skipped=skipped, tools=tools, notes=notes,
        started=started, github_output=args.github_output,
    )


def _finish_scan(
    out_dir: Path,
    args: argparse.Namespace,
    *,
    status: str,
    mode: str,
    requested_mode: str,
    reasons: list[str],
    base_ref: str | None,
    base_sha: str | None,
    head_sha: str | None,
    changed_count: int,
    staged_files: int,
    skipped: list[dict[str, str]],
    tools: list[dict],
    notes: list[str],
    started: float,
    github_output: str | None,
) -> int:
    summary = {
        "status": status,
        "mode": mode,
        "requested_mode": requested_mode,
        "reasons": reasons,
        "base_ref": base_ref,
        "base_sha": base_sha,
        "head_sha": head_sha,
        "changed_files": changed_count,
        "staged_files": staged_files,
        "skipped": skipped,
        "tools": tools,
        "annotations": notes,
        "duration_s": round(time.monotonic() - started, 2),
        "finished_at": _utcnow(),
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    (out_dir / "SUMMARY.md").write_text(render_summary_md(summary), encoding="utf-8")
    print(
        "traditional-scan: status={status} mode={mode} changed={changed} staged={staged} "
        "tools={tools}".format(
            status=status, mode=mode, changed=changed_count, staged=staged_files,
            tools=",".join(
                f"{t['tool']}={t['status']}:{t['findings']}" for t in tools
            ) or "none",
        ),
        flush=True,
    )
    _write_github_output(
        github_output,
        {"status": status, "mode": mode, "out": str(out_dir)},
    )
    return 0 if status in {"ok", "no_changed_files"} else 1


# ---------------------------------------------------------------------------
# upload subcommand
# ---------------------------------------------------------------------------


def classify_upload_error(message: str) -> str:
    """'unavailable' only for the repository GHAS/code-scanning entitlement 403."""
    lowered = message.lower()
    if "403" in message and any(marker in lowered for marker in GHAS_403_MARKERS):
        return "unavailable"
    return "failed"


def _scrub(message: str, token: str | None) -> str:
    text = " ".join((message or "").split())[:300]
    if token:
        text = text.replace(token, "***")
    return text


def render_upload_md(upload_result: dict) -> str:
    lines = ["### GitHub code scanning upload", ""]
    if upload_result.get("unavailable_message"):
        run_url = upload_result.get("run_url")
        link = f"{run_url}" if run_url else "the workflow run"
        lines += [
            "> **SARIF upload skipped** — GitHub code scanning (GHAS) is not "
            "enabled for this repo; SARIF artifact retained.",
            ">",
            "> Nothing was uploaded to code scanning. This is not a scan failure: "
            "the SARIF files are attached to this run as the "
            f"`traditional-scanners-sarif` workflow artifact ({link}). Enabling "
            "GitHub Advanced Security / code scanning makes the upload run "
            "without a workflow change.",
            "",
        ]
    if upload_result.get("failed"):
        lines += [
            "> **SARIF upload failed.** See the `::error` annotations in the "
            "workflow log. The SARIF files are still attached to this run as the "
            "`traditional-scanners-sarif` workflow artifact.",
            "",
        ]
    if upload_result.get("tools"):
        lines += ["| Tool | Status | SARIF id | Processing | Detail |", "|---|---|---|---|---|"]
        for item in upload_result["tools"]:
            lines.append(
                f"| {item['tool']} | {item['status']} | {item.get('sarif_id') or '-'} | "
                f"{item.get('processing_status') or '-'} | "
                f"{item.get('detail') or '-'} |"
            )
        lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# GitHub code-scanning REST client (stdlib only)
# ---------------------------------------------------------------------------


class SarifUploadError(RuntimeError):
    """A code-scanning API call failed; the message carries status + body."""


class GitHubRequestError(RuntimeError):
    """The request itself failed (DNS, TLS, timeout); no HTTP status exists."""


def _github_api_base() -> str:
    """REST base; ``GITHUB_API_URL`` is set by Actions and points GHES at
    ``https://<host>/api/v3``."""
    return (os.environ.get("GITHUB_API_URL") or DEFAULT_GITHUB_API).strip().rstrip("/")


def _gh_request(
    method: str,
    url: str,
    *,
    token: str,
    body: dict | None = None,
) -> tuple[int, dict | None, str]:
    """One GitHub REST call. Returns (status, parsed JSON or None, raw text).

    HTTP error statuses are returned, never raised: the caller classifies a
    403 against the GHAS markers and keeps every other status loud. The
    payload bytes and the token are never included in an exception.
    """
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "harness-traditional-scanners",
    }
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=GITHUB_HTTP_TIMEOUT_S) as response:
            status = int(response.status)
            text = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        status = int(exc.code)
        text = exc.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, OSError, ValueError) as exc:
        # The URL carries no credential; the token only ever travels in a header.
        raise GitHubRequestError(f"{method} {url} failed: {exc}") from exc
    parsed: dict | None = None
    if text:
        try:
            loaded = json.loads(text)
        except json.JSONDecodeError:
            loaded = None
        if isinstance(loaded, dict):
            parsed = loaded
    return status, parsed, text


def _code_scanning_probe(owner: str, repo: str, ref: str, token: str) -> None:
    """A real analyses call: 403+GHAS marker is classified by the caller;
    404 (no analyses on this ref) still proves the capability, so it passes."""
    url = (
        f"{_github_api_base()}/repos/{owner}/{repo}/code-scanning/analyses"
        f"?ref={urllib.parse.quote(ref, safe='')}&per_page=100"
    )
    status, _data, text = _gh_request("GET", url, token=token)
    if status == 404:
        return
    if status != 200:
        raise SarifUploadError(f"github analyses list failed: {status} {text[:300]}")


def _post_sarif(
    owner: str,
    repo: str,
    *,
    commit_sha: str,
    ref: str,
    sarif_gzip_b64: str,
    tool_name: str,
    token: str,
) -> str:
    """POST /repos/{owner}/{repo}/code-scanning/sarifs -> upload id."""
    url = f"{_github_api_base()}/repos/{owner}/{repo}/code-scanning/sarifs"
    status, data, text = _gh_request(
        "POST",
        url,
        token=token,
        body={
            "commit_sha": commit_sha,
            "ref": ref,
            "sarif": sarif_gzip_b64,
            "tool_name": tool_name,
        },
    )
    if status != 202:
        raise SarifUploadError(f"github sarif upload failed: {status} {text[:300]}")
    sarif_id = (data or {}).get("id")
    if not sarif_id:
        raise SarifUploadError("github sarif upload accepted without an id")
    return str(sarif_id)


def _sarif_status(owner: str, repo: str, sarif_id: str, token: str) -> dict:
    url = f"{_github_api_base()}/repos/{owner}/{repo}/code-scanning/sarifs/{sarif_id}"
    status, data, text = _gh_request("GET", url, token=token)
    if status != 200:
        raise SarifUploadError(f"github sarif status failed: {status} {text[:300]}")
    data = data or {}
    return {
        "processing_status": data.get("processing_status"),
        "analyses_url": data.get("analyses_url"),
    }


def _upload_one(
    owner: str,
    repo: str,
    *,
    token: str,
    commit_sha: str,
    ref: str,
    sarif_path: Path,
    driver_name: str,
) -> tuple[str, dict]:
    raw = json.dumps(
        json.loads(sarif_path.read_text(encoding="utf-8")), sort_keys=True
    ).encode("utf-8")
    payload = base64.b64encode(gzip.compress(raw)).decode("ascii")
    sarif_id = _post_sarif(
        owner, repo,
        commit_sha=commit_sha,
        ref=ref,
        sarif_gzip_b64=payload,
        tool_name=driver_name,
        token=token,
    )
    status: dict = {}
    for _ in range(GITHUB_SARIF_STATUS_POLLS):
        status = _sarif_status(owner, repo, sarif_id, token)
        if status.get("processing_status") == "complete":
            break
        time.sleep(GITHUB_SARIF_STATUS_POLL_S)
    return sarif_id, status


def split_github_owner_repo(url: str) -> tuple[str, str]:
    """(owner, repo) from an ``owner/repo`` slug, HTTPS or SSH clone URL."""
    text = (url or "").strip()
    if not text:
        raise ValueError("not a github owner/repo")
    if text.startswith("git@"):
        _, _, path = text.partition(":")
        parts = [part for part in path.strip("/").removesuffix(".git").split("/") if part]
    elif "://" in text:
        parts = [
            part
            for part in urllib.parse.urlsplit(text).path.strip("/").removesuffix(".git").split("/")
            if part
        ]
    else:
        parts = [part for part in text.strip("/").removesuffix(".git").split("/") if part]
    if len(parts) != 2:
        raise ValueError(f"not a github owner/repo: {url}")
    return parts[0], parts[1]


def cmd_upload(args: argparse.Namespace) -> int:
    out_dir = Path(args.out).resolve()
    summary_path = out_dir / "summary.json"
    if not summary_path.is_file():
        annotate("error", "SARIF upload failed",
                 f"summary.json missing in {out_dir}; scan did not produce results")
        return 1
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    if summary.get("status") != "ok":
        annotate("error", "SARIF upload failed",
                 f"scan status is {summary.get('status')!r}, refusing to upload")
        return 1
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        annotate("error", "SARIF upload failed", "GITHUB_TOKEN is not set")
        return 1
    try:
        owner, name = split_github_owner_repo(args.github_repo)
    except ValueError as exc:
        annotate("error", "SARIF upload failed", f"--github-repo is invalid: {_bounded_error(str(exc))}")
        return 1
    run_url = None
    server = os.environ.get("GITHUB_SERVER_URL", "")
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    if server and args.github_repo and run_id:
        run_url = f"{server}/{args.github_repo}/actions/runs/{run_id}"

    # Probe capability first: a real call against the code-scanning API, never
    # a blanket "catch every 403". Only the GHAS-entitlement 403 means the
    # upload is legitimately unavailable; anything else is a genuine failure
    # and must stay loud.
    capability_failed = False
    unavailable_message: str | None = None
    try:
        _code_scanning_probe(owner, name, args.ref, token)
    except SarifUploadError as exc:
        probe_message = _scrub(str(exc), token)
        if classify_upload_error(str(exc)) == "unavailable":
            unavailable_message = probe_message
        else:
            capability_failed = True
            annotate("error", "SARIF upload capability check failed", probe_message)
    except Exception as exc:  # noqa: BLE001 - surfaced, never silent
        capability_failed = True
        annotate(
            "error", "SARIF upload capability check failed",
            _scrub(f"{type(exc).__name__}: {exc}", token),
        )

    results: list[dict] = []
    any_failed = capability_failed
    for tool in summary.get("tools") or []:
        if tool.get("status") != "ok":
            results.append({
                "tool": tool["tool"], "status": "skipped",
                "detail": "scanner did not complete; uploaded nothing",
            })
            continue
        entry: dict = {"tool": tool["tool"], "status": "failed", "detail": None}
        if capability_failed:
            entry.update(
                status="failed",
                detail="not attempted: code scanning capability check failed",
            )
            results.append(entry)
            continue
        if unavailable_message is not None:
            entry.update(
                status="skipped",
                detail="not attempted: GitHub code scanning (GHAS) is not enabled for this repo",
            )
            results.append(entry)
            continue
        sarif_path = out_dir / tool["sarif"]
        try:
            sarif_id, status = _upload_one(
                owner, name,
                token=token,
                commit_sha=args.commit_sha,
                ref=args.ref,
                sarif_path=sarif_path,
                driver_name=tool.get("driver") or tool["tool"],
            )
            processing = status.get("processing_status")
            entry.update(
                status="uploaded", sarif_id=sarif_id,
                processing_status=processing,
                detail=None if processing == "complete"
                else "accepted; processing not confirmed as complete",
            )
            if processing != "complete":
                annotate(
                    "warning", "SARIF still processing",
                    f"{tool['tool']}: upload {sarif_id} accepted but processing_status="
                    f"{processing!r}",
                )
        except SarifUploadError as exc:
            message = _scrub(str(exc), token)
            classification = classify_upload_error(str(exc))
            if classification == "unavailable":
                unavailable_message = message
                entry.update(
                    status="skipped",
                    detail="not attempted: GitHub code scanning (GHAS) is not enabled for this repo",
                )
            else:
                any_failed = True
                entry.update(status="failed", detail=message)
                annotate("error", f"SARIF upload failed: {tool['tool']}", message)
        except Exception as exc:  # noqa: BLE001 - surfaced, never silent
            any_failed = True
            message = _scrub(f"{type(exc).__name__}: {exc}", token)
            entry.update(status="failed", detail=message)
            annotate("error", f"SARIF upload failed: {tool['tool']}", message)
        results.append(entry)

    upload_result = {
        "tools": results,
        "unavailable_message": unavailable_message,
        "run_url": run_url,
        "failed": any_failed,
        "finished_at": _utcnow(),
    }
    (out_dir / "upload.json").write_text(json.dumps(upload_result, indent=2), encoding="utf-8")
    (out_dir / "UPLOAD.md").write_text(render_upload_md(upload_result), encoding="utf-8")
    if unavailable_message:
        annotate(
            "notice", "SARIF upload skipped",
            "GitHub code scanning (GHAS) is not enabled for this repo - SARIF "
            "artifact retained as traditional-scanners-sarif"
            + (f" ({run_url})" if run_url else "")
            + "; nothing was uploaded to code scanning.",
        )
    print(
        "traditional-upload: " + ",".join(
            f"{item['tool']}={item['status']}" for item in results
        ),
        flush=True,
    )
    return 1 if any_failed else 0


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="traditional_scan.py", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    scan = sub.add_parser("scan", help="run pinned traditional scanners")
    scan.add_argument("--repo", default=".", type=Path)
    scan.add_argument("--out", required=True, type=Path)
    scan.add_argument("--prefix", required=True, type=Path,
                      help="scanner install prefix from install_scanners.py")
    scan.add_argument("--pins", required=True, type=Path)
    scan.add_argument("--mode", choices=("auto", "delta", "full"), default="auto")
    scan.add_argument("--base", default=None,
                      help="base ref (e.g. origin/main); required for auto/delta")
    scan.add_argument("--github-output", default=None)
    scan.set_defaults(func=cmd_scan)

    upload = sub.add_parser("upload", help="upload SARIF to GitHub code scanning")
    upload.add_argument("--out", required=True, type=Path)
    upload.add_argument("--github-repo", required=True)
    upload.add_argument("--ref", required=True)
    upload.add_argument("--commit-sha", required=True)
    upload.set_defaults(func=cmd_upload)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
