#!/usr/bin/env python3
"""Install the pinned traditional scanner toolchain for CI (issue #801).

Every downloaded artifact is pinned to an exact version/commit and verified
against its SHA-256 before use (`scripts/ci/scanner-pins.json`). Semgrep is
installed from a fully-hashed requirements export into its own venv so its
dependency closure cannot drift or collide with the harness runtime. No
`curl | sh`, no unpinned installs, no `:latest`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath

MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024
MAX_EXTRACTED_BYTES = 256 * 1024 * 1024
MAX_EXTRACTED_FILES = 50_000
CHUNK = 1024 * 1024
VERSION_RE = re.compile(r"^\d+\.\d+\.\d+$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
GIT_SHA_RE = re.compile(r"^[0-9a-f]{40}$")
# codeload.github.com is where GitHub serves source archive tarballs
# (github.com/<owner>/<repo>/archive/<sha>.tar.gz redirects there); the
# artifact bytes are still verified against the pinned SHA-256.
HOST_ALLOWED = {"github.com", "codeload.github.com", "objects.githubusercontent.com",
                "release-assets.githubusercontent.com"}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _require_version(value: object, label: str) -> str:
    text = str(value or "")
    if not VERSION_RE.fullmatch(text) or "latest" in text.lower():
        raise ValueError(f"{label}: not an exact version: {value!r}")
    return text


def _require_sha(value: object, label: str) -> str:
    text = str(value or "")
    if not SHA256_RE.fullmatch(text):
        raise ValueError(f"{label}: not a sha256 hex digest: {value!r}")
    return text


def _require_url(value: object, label: str) -> str:
    text = str(value or "")
    parsed = urllib.parse.urlsplit(text)
    if parsed.scheme != "https" or parsed.hostname not in HOST_ALLOWED:
        raise ValueError(f"{label}: must be an https GitHub URL: {value!r}")
    if "latest" in text.lower():
        raise ValueError(f"{label}: URL must not use 'latest': {value!r}")
    return text


def validate_pins(data: dict) -> dict:
    """Validate the pin document shape; raises ValueError on any drift."""
    if not isinstance(data, dict) or data.get("schema") != 1:
        raise ValueError("scanner pins: unsupported schema")
    if data.get("platform") != "linux-x64":
        raise ValueError(f"scanner pins: unsupported platform {data.get('platform')!r}")
    for name in ("semgrep", "gitleaks", "trivy"):
        entry = data.get(name)
        if not isinstance(entry, dict):
            raise ValueError(f"scanner pins: missing {name}")
        _require_version(entry.get("version"), f"{name}.version")
        if not str(entry.get("license") or "").strip():
            raise ValueError(f"scanner pins: {name}.license missing")
    semgrep = data["semgrep"]
    if not str(semgrep.get("requirements") or "").endswith(".txt"):
        raise ValueError("semgrep.requirements must be a hashed requirements .txt")
    _require_sha(semgrep.get("requirements_sha256"), "semgrep.requirements_sha256")
    rules = semgrep.get("rules")
    if not isinstance(rules, dict):
        raise ValueError("scanner pins: semgrep.rules missing")
    commit = str(rules.get("commit") or "")
    if not GIT_SHA_RE.fullmatch(commit):
        raise ValueError(f"semgrep.rules.commit must be a 40-hex commit: {commit!r}")
    rules_url = _require_url(rules.get("url"), "semgrep.rules.url")
    if commit not in rules_url:
        raise ValueError("semgrep.rules.url must pin the rules commit")
    _require_sha(rules.get("sha256"), "semgrep.rules.sha256")
    if not str(rules.get("license") or "").strip():
        raise ValueError("semgrep.rules.license missing")
    directories = rules.get("directories")
    if not isinstance(directories, list) or not directories:
        raise ValueError("semgrep.rules.directories must be a non-empty list")
    for directory in directories:
        _safe_relative(directory)
    for name in ("gitleaks", "trivy"):
        entry = data[name]
        version = _require_version(entry.get("version"), f"{name}.version")
        url = _require_url(entry.get("url"), f"{name}.url")
        if version not in url:
            raise ValueError(f"{name}.url must pin version {version}")
        _require_sha(entry.get("sha256"), f"{name}.sha256")
        member = str(entry.get("archive_member") or "")
        if not member or "/" in member or member in {".", ".."}:
            raise ValueError(f"{name}.archive_member invalid: {member!r}")
    actions = data.get("actions")
    if not isinstance(actions, dict) or not actions:
        raise ValueError("scanner pins: actions missing")
    for action, pin in actions.items():
        if not isinstance(pin, dict):
            raise ValueError(f"actions[{action}] invalid")
        if not str(pin.get("ref") or "").startswith("v"):
            raise ValueError(f"actions[{action}].ref must be a release tag")
        if not GIT_SHA_RE.fullmatch(str(pin.get("sha") or "")):
            raise ValueError(f"actions[{action}].sha must be a 40-hex commit")
    return data


def load_pins(path: Path) -> dict:
    return validate_pins(json.loads(Path(path).read_text(encoding="utf-8")))


def _validate_final_url(url: str) -> None:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or parsed.hostname not in HOST_ALLOWED:
        raise RuntimeError(f"refusing non-GitHub HTTPS download result: {url!r}")


def download_verified(url: str, destination: Path, expected_sha256: str) -> Path:
    """Download an https GitHub artifact while hashing; verify exact SHA-256."""
    _validate_final_url(url)
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    total = 0
    request = urllib.request.Request(
        url, headers={"User-Agent": "harness-ci-traditional-scanners/1"}
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            _validate_final_url(response.geturl())
            with destination.open("wb") as handle:
                while True:
                    chunk = response.read(CHUNK)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_DOWNLOAD_BYTES:
                        raise RuntimeError(
                            f"download exceeds {MAX_DOWNLOAD_BYTES} bytes: {url}"
                        )
                    digest.update(chunk)
                    handle.write(chunk)
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    actual = digest.hexdigest()
    if actual != expected_sha256:
        destination.unlink(missing_ok=True)
        raise RuntimeError(
            f"sha256 mismatch for {url}: expected {expected_sha256}, got {actual}"
        )
    return destination


def _safe_relative(name: str) -> PurePosixPath:
    if not name or name.startswith("/"):
        raise ValueError(f"unsafe archive path: {name!r}")
    path = PurePosixPath(name)
    if any(part in {"", ".", ".."} for part in path.parts):
        raise ValueError(f"unsafe archive path: {name!r}")
    return path


def _safe_extract_single_member(archive: Path, member_name: str, destination: Path) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    found = False
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar.getmembers():
            if member.issym() or member.islnk() or member.isdev() or member.isfifo():
                raise RuntimeError(f"refusing non-regular tar member: {member.name!r}")
            if not member.isfile():
                continue
            safe = _safe_relative(member.name)
            if safe.name != member_name:
                continue
            if len(safe.parts) != 1:
                raise RuntimeError(f"unexpected member path for {member_name}: {member.name!r}")
            if member.size > MAX_EXTRACTED_BYTES:
                raise RuntimeError(f"archive member too large: {member.name!r}")
            source = tar.extractfile(member)
            if source is None:
                raise RuntimeError(f"cannot read archive member: {member.name!r}")
            with destination.open("wb") as handle:
                shutil.copyfileobj(source, handle, CHUNK)
            found = True
            break
    if not found:
        raise RuntimeError(f"archive {archive.name} missing member {member_name!r}")
    os.chmod(destination, 0o755)
    return destination


def _safe_extract_rule_directories(
    archive: Path,
    destination: Path,
    directories: list[str],
) -> Path:
    """Extract only the pinned rule directories from the semgrep-rules tarball."""
    destination.mkdir(parents=True, exist_ok=True)
    wanted = [PurePosixPath(d) for d in directories]
    files = 0
    total_bytes = 0
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar.getmembers():
            if member.issym() or member.islnk() or member.isdev() or member.isfifo():
                raise RuntimeError(f"refusing non-regular tar member: {member.name!r}")
            safe = _safe_relative(member.name)
            # The archive has a single top-level directory (repo-commit/...).
            if len(safe.parts) < 2:
                continue
            rel = PurePosixPath(*safe.parts[1:])
            if not any(rel == d or d in rel.parents for d in wanted):
                continue
            target = destination.joinpath(*rel.parts)
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            if not member.isfile():
                continue
            files += 1
            total_bytes += member.size
            if files > MAX_EXTRACTED_FILES or total_bytes > MAX_EXTRACTED_BYTES:
                raise RuntimeError("semgrep-rules archive exceeds extraction bounds")
            target.parent.mkdir(parents=True, exist_ok=True)
            source = tar.extractfile(member)
            if source is None:
                raise RuntimeError(f"cannot read archive member: {member.name!r}")
            with target.open("wb") as handle:
                shutil.copyfileobj(source, handle, CHUNK)
            os.chmod(target, 0o644)
    for directory in directories:
        root = destination / directory
        if not root.is_dir() or not any(root.rglob("*.yaml")):
            raise RuntimeError(f"semgrep-rules missing pinned directory: {directory}")
    return destination


def verify_pinned_version(binary: Path, args: list[str], expected: str) -> str:
    """Run a binary's version command and require the exact pinned version."""
    if not binary.is_file() or not os.access(binary, os.X_OK):
        raise RuntimeError(f"scanner unavailable: {binary} is missing or not executable")
    try:
        proc = subprocess.run(
            [str(binary), *args], capture_output=True, text=True, timeout=30,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(f"scanner version check failed for {binary.name}: {exc}") from exc
    output = (proc.stdout or "") + (proc.stderr or "")
    if proc.returncode != 0:
        raise RuntimeError(
            f"scanner version check failed for {binary.name}: "
            f"exit {proc.returncode}: {' '.join(output.split())[:200]}"
        )
    if not re.search(rf"(?<![\d.]){re.escape(expected)}(?![\d.])", output):
        summary = " ".join(output.split())[:200] or "<empty>"
        raise RuntimeError(
            f"scanner version mismatch for {binary.name}: expected {expected}, got {summary}"
        )
    return expected


def install_semgrep(prefix: Path, pins: dict, repo_root: Path) -> Path:
    requirements = repo_root / pins["semgrep"]["requirements"]
    if not requirements.is_file():
        raise RuntimeError(f"semgrep requirements file missing: {requirements}")
    actual = sha256_file(requirements)
    expected = pins["semgrep"]["requirements_sha256"]
    if actual != expected:
        raise RuntimeError(
            f"semgrep requirements sha256 mismatch: expected {expected}, got {actual}"
        )
    venv = prefix / "semgrep-venv"
    if not venv.exists():
        proc = subprocess.run(
            [sys.executable, "-m", "venv", str(venv)],
            capture_output=True, text=True, timeout=180, check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"venv creation failed: {' '.join(proc.stderr.split())[:300]}"
            )
    pip = venv / "bin" / "pip"
    proc = subprocess.run(
        [
            str(pip), "install", "--disable-pip-version-check", "--no-cache-dir",
            "--no-deps", "--require-hashes", "--only-binary=:all:",
            "-r", str(requirements),
        ],
        capture_output=True, text=True, timeout=600, check=False,
    )
    if proc.returncode != 0:
        tail = " ".join((proc.stderr or proc.stdout or "").split())[-400:]
        raise RuntimeError(f"semgrep install failed (exit {proc.returncode}): {tail}")
    semgrep = venv / "bin" / "semgrep"
    verify_pinned_version(semgrep, ["--version"], pins["semgrep"]["version"])
    return semgrep


def install_tool(prefix: Path, name: str, pins: dict, api_base: Path) -> Path:
    entry = pins[name]
    binary = prefix / "bin" / name
    binary.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="download-", dir=api_base) as tmp:
        archive = download_verified(
            entry["url"], Path(tmp) / f"{name}.tar.gz", entry["sha256"]
        )
        staged = Path(tmp) / name
        _safe_extract_single_member(archive, entry["archive_member"], staged)
        os.replace(staged, binary)
    verify_pinned_version(
        binary, ["version"] if name == "gitleaks" else ["--version"],
        entry["version"],
    )
    return binary


def install_rules(prefix: Path, pins: dict, api_base: Path) -> Path:
    rules = pins["semgrep"]["rules"]
    with tempfile.TemporaryDirectory(prefix="download-", dir=api_base) as tmp:
        archive = download_verified(
            rules["url"], Path(tmp) / "semgrep-rules.tar.gz", rules["sha256"]
        )
        destination = prefix / "semgrep-rules"
        if destination.exists():
            shutil.rmtree(destination)
        staged = Path(tmp) / "semgrep-rules"
        _safe_extract_rule_directories(archive, staged, list(rules["directories"]))
        os.replace(staged, destination)
    return destination


def install(prefix: Path, pins_path: Path, repo_root: Path) -> dict[str, str]:
    pins = load_pins(pins_path)
    prefix = Path(prefix).resolve()
    repo_root = Path(repo_root).resolve()
    prefix.mkdir(parents=True, exist_ok=True)
    rules_dir = install_rules(prefix, pins, prefix)
    install_tool(prefix, "gitleaks", pins, prefix)
    install_tool(prefix, "trivy", pins, prefix)
    semgrep = install_semgrep(prefix, pins, repo_root)
    # Re-verify everything after all installs: a clobbered or wrong binary
    # fails here, never reaches a scan.
    verify_pinned_version(semgrep, ["--version"], pins["semgrep"]["version"])
    verify_pinned_version(prefix / "bin" / "gitleaks", ["version"], pins["gitleaks"]["version"])
    verify_pinned_version(prefix / "bin" / "trivy", ["--version"], pins["trivy"]["version"])
    return {
        "semgrep": pins["semgrep"]["version"],
        "semgrep_rules": pins["semgrep"]["rules"]["commit"],
        "gitleaks": pins["gitleaks"]["version"],
        "trivy": pins["trivy"]["version"],
        "rules_dir": str(rules_dir),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prefix", required=True, type=Path,
                        help="install directory (runner temp)")
    parser.add_argument("--pins", required=True, type=Path,
                        help="path to scripts/ci/scanner-pins.json")
    parser.add_argument("--repo-root", default=Path("."), type=Path)
    args = parser.parse_args(argv)
    try:
        installed = install(args.prefix, args.pins, args.repo_root)
    except (OSError, ValueError, RuntimeError, tarfile.TarError) as exc:
        print(f"::error title=Pinned scanner install failed::{exc}", file=sys.stderr)
        return 1
    print(
        "installed pinned scanners: semgrep={semgrep} "
        "semgrep_rules={semgrep_rules} gitleaks={gitleaks} trivy={trivy}".format(
            **installed
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
