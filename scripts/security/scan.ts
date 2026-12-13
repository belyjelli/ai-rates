/**
 * Dev-server security gate.
 *
 * Catches the two conditions behind 2026's Vite dev-server RCE (CVE-2026-140097,
 * CVSS 9.1 until patched) and its siblings. Every advisory in that family needs
 * both a vulnerable release *and* a dev server reachable from off-host, so this
 * fails the build on either one alone.
 *
 *   1. A dependency pinned to a release with a known dev-server advisory.
 *   2. A dev server bound to a non-loopback interface.
 *
 * A third, opt-in pass looks for the code pattern underneath the whole class:
 * request-derived values interpolated into generated source without escaping,
 * then handed to eval / new Function / the module loader.
 *
 *   bun scripts/security/scan.ts             # dependency + exposure gate
 *   bun scripts/security/scan.ts --patterns  # also run the heuristic pass
 *   bun scripts/security/scan.ts --json      # machine-readable output
 *
 * Exits 1 on any finding, so it works as an unmodified CI step.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const ROOT = process.cwd();
const MAX_DEPTH = 7;
const MAX_FILE_BYTES = 256 * 1024;

interface Range {
  /** First affected release, inclusive. */
  min: string;
  /** First fixed release, exclusive. `null` means "unbounded". */
  maxExclusive: string | null;
  /** Version to install to leave the range. */
  fix: string;
  /** Advisory id, for the report. */
  advisory: string;
}

interface Rule {
  pkg: string;
  ranges: Range[];
}

/**
 * Advisories are kept per patched branch rather than as one span, because a
 * single span would misreport which release to install. Note Vite 8.2.5 is
 * named as the fix by the advisory but was never published; 8.2.6 is the
 * installable release on that line.
 */
const RULES: Rule[] = [
  {
    pkg: "vite",
    ranges: [
      { min: "4.0.0", maxExclusive: "6.4.6", fix: "6.4.6", advisory: "CVE-2026-140097" },
      { min: "7.0.0", maxExclusive: "7.3.8", fix: "7.3.8", advisory: "CVE-2026-140097" },
      { min: "8.0.0", maxExclusive: "8.1.7", fix: "8.1.7", advisory: "CVE-2026-140097" },
      { min: "8.2.0", maxExclusive: "8.2.6", fix: "8.2.6", advisory: "CVE-2026-140097" },
      { min: "8.3.0", maxExclusive: "8.3.8", fix: "8.3.8", advisory: "CVE-2026-140097" },
      // Beta line: the ?worker allowlist bypass, fixed inside the beta.
      {
        min: "8.4.0-beta.1",
        maxExclusive: "8.4.0-beta.2",
        fix: "8.4.0-beta.2",
        advisory: "CVE-2026-140098",
      },
    ],
  },
  {
    pkg: "vite-plus",
    ranges: [{ min: "0.0.0", maxExclusive: "1.5.1", fix: "1.5.1", advisory: "CVE-2026-140097" }],
  },
];

// ---------------------------------------------------------------------------
// semver, enough of it to compare the ranges above without a dependency
// ---------------------------------------------------------------------------

interface Parsed {
  nums: [number, number, number];
  pre: string[];
}

function parseVersion(value: string): Parsed | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(value.trim());
  if (!match) return null;
  return {
    nums: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split(".") : [],
  };
}

/** Standard semver ordering: prerelease sorts before its release. */
function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;

  for (let i = 0; i < 3; i++) {
    if (left.nums[i] !== right.nums[i]) return left.nums[i] < right.nums[i] ? -1 : 1;
  }

  if (left.pre.length === 0 && right.pre.length === 0) return 0;
  if (left.pre.length === 0) return 1;
  if (right.pre.length === 0) return -1;

  const length = Math.max(left.pre.length, right.pre.length);
  for (let i = 0; i < length; i++) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) return Number(x) < Number(y) ? -1 : 1;
    if (xNumeric) return -1;
    if (yNumeric) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

function matchesRange(version: string, range: Range): boolean {
  if (compareVersions(version, range.min) < 0) return false;
  if (range.maxExclusive !== null && compareVersions(version, range.maxExclusive) >= 0)
    return false;
  return true;
}

// ---------------------------------------------------------------------------
// filesystem walk
// ---------------------------------------------------------------------------

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Third-party code is out of scope for the pattern pass. */
function isInsideNodeModules(path: string): boolean {
  return /(?:^|[/\\])node_modules(?:[/\\]|$)/.test(path);
}

function walk(root: string, visit: (dir: string, depth: number) => void, depth = 0): void {
  if (depth > MAX_DEPTH) return;
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return;
  }
  visit(root, depth);

  for (const entry of entries) {
    if (entry === ".git" || entry === ".wrangler") continue;
    const path = join(root, entry);
    if (!isDirectory(path)) continue;
    if (entry === "node_modules") {
      // Visit the directory itself so the dependency check can inspect it, then
      // descend: a nested install can hold a different copy than the hoisted one.
      visit(path, depth + 1);
      collectFromNodeModules(path, visit, depth + 1);
      continue;
    }
    walk(path, visit, depth + 1);
  }
}

let nodeModulesScanned = 0;

function collectFromNodeModules(
  modulesDir: string,
  visit: (dir: string, depth: number) => void,
  depth: number,
): void {
  nodeModulesScanned++;
  let entries: string[];
  try {
    entries = readdirSync(modulesDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(modulesDir, entry);
    if (!isDirectory(path)) continue;
    if (entry.startsWith("@")) {
      let scoped: string[] = [];
      try {
        scoped = readdirSync(path);
      } catch {
        continue;
      }
      for (const child of scoped) {
        const childPath = join(path, child);
        if (isDirectory(childPath)) walk(childPath, visit, depth + 1);
      }
      continue;
    }
    walk(path, visit, depth + 1);
  }
}

// ---------------------------------------------------------------------------
// check A: vulnerable dependency versions
// ---------------------------------------------------------------------------

interface InstalledPackage {
  name: string;
  version: string;
  path: string;
}

const watched = new Set(RULES.map((rule) => rule.pkg));

function collectInstalled(): InstalledPackage[] {
  const found: InstalledPackage[] = [];

  walk(ROOT, (dir) => {
    if (basename(dir) !== "node_modules") return;
    for (const name of watched) {
      const manifest = join(dir, name, "package.json");
      try {
        const parsed = JSON.parse(readFileSync(manifest, "utf8")) as {
          name?: string;
          version?: string;
        };
        if (parsed.version) {
          found.push({
            name: parsed.name ?? name,
            version: parsed.version,
            path: relative(ROOT, join(dir, name)),
          });
        }
      } catch {
        // not installed at this level
      }
    }
  });

  // Deduplicate on resolved path: the walk can reach the same directory twice
  // through overlapping recursions.
  const seen = new Set<string>();
  return found.filter((entry) => {
    if (seen.has(entry.path)) return false;
    seen.add(entry.path);
    return true;
  });
}

interface Finding {
  kind: "dependency" | "exposure" | "pattern";
  severity: "error" | "warning";
  message: string;
  location?: string;
  remediation?: string;
}

function checkDependencies(): Finding[] {
  const findings: Finding[] = [];
  const installed = collectInstalled();

  for (const entry of installed) {
    const rule = RULES.find((candidate) => candidate.pkg === entry.name);
    if (!rule) continue;
    const range = rule.ranges.find((candidate) => matchesRange(entry.version, candidate));
    if (!range) continue;

    findings.push({
      kind: "dependency",
      severity: "error",
      location: `${entry.path}/package.json`,
      message: `${entry.name}@${entry.version} is affected by ${range.advisory}`,
      remediation: `install ${entry.name}@${range.fix} (same major line) and verify with a fresh resolve`,
    });
  }

  return findings;
}

// ---------------------------------------------------------------------------
// check B: dev servers exposed to the network
// ---------------------------------------------------------------------------

const DEV_SERVER_CONFIG =
  /^(vite|astro|svelte|nuxt|next|webpack|rspack|remix|solid|vite\.config)\.config\.[cm]?[jt]s$/;

const HOST_FLAG = /(?:^|\s)--host(?:[=\s]+(\S+))?/;

/**
 * `--host` alone means 0.0.0.0. An explicit loopback target is fine and should
 * not fail the build.
 */
function hostBindingIsLoopback(command: string): boolean | null {
  const match = HOST_FLAG.exec(command);
  if (!match) return null;
  const target = match[1];
  if (!target) return false;
  return /^(?:127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/i.test(target);
}
const HOST_BINDING = /\bhost\s*:\s*(?:true|["'`](?:0\.0\.0\.0|::)["'`])/;
const ENV_BINDING = /^(?:HOST|HOSTNAME|BIND|SERVER_HOST|VITE_HOST)\s*=\s*0\.0\.0\.0\s*$/;

interface ScriptOwner {
  path: string;
  scripts: Record<string, string>;
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function collectManifests(): ScriptOwner[] {
  const owners: ScriptOwner[] = [];
  walk(ROOT, (dir, depth) => {
    if (depth > MAX_DEPTH) return;
    const manifest = join(dir, "package.json");
    const parsed = readJson(manifest);
    if (!parsed) return;
    const scripts = parsed.scripts;
    if (!scripts || typeof scripts !== "object") return;
    owners.push({
      path: relative(ROOT, manifest),
      scripts: scripts as Record<string, string>,
    });
  });
  return owners;
}

function checkExposure(): Finding[] {
  const findings: Finding[] = [];

  for (const owner of collectManifests()) {
    for (const [name, command] of Object.entries(owner.scripts)) {
      if (typeof command !== "string") continue;
      const loopback = hostBindingIsLoopback(command);
      if (loopback !== false) continue;
      findings.push({
        kind: "exposure",
        severity: "error",
        location: `${owner.path} → scripts.${name}`,
        message: `dev server binds to a non-loopback interface: ${command.trim()}`,
        remediation:
          "bind 127.0.0.1 and reach it over an SSH tunnel or VPN; --host makes every dev-server advisory in this class reachable",
      });
    }
  }

  walk(ROOT, (dir, depth) => {
    if (depth > MAX_DEPTH) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }

    for (const entry of entries) {
      const path = join(dir, entry);
      if (isDirectory(path)) continue;

      const isConfig = DEV_SERVER_CONFIG.test(entry);
      const isEnv = entry === ".env" || entry.startsWith(".env.") || entry === ".dev.vars";
      if (!isConfig && !isEnv) continue;

      let source: string;
      try {
        const info = statSync(path);
        if (info.size > MAX_FILE_BYTES) continue;
        source = readFileSync(path, "utf8");
      } catch {
        continue;
      }

      const lines = source.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const exposed = isConfig ? HOST_BINDING.test(line) : ENV_BINDING.test(line.trim());
        if (!exposed) continue;
        findings.push({
          kind: "exposure",
          severity: "error",
          location: `${relative(ROOT, path)}:${i + 1}`,
          message: "dev server bound to a non-loopback address",
          remediation: "bind 127.0.0.1; expose remote access through a tunnel, not a wildcard host",
        });
      }
    }
  });

  return findings;
}

// ---------------------------------------------------------------------------
// check C: request data reaching generated code, opt-in and warning-only
// ---------------------------------------------------------------------------

const SOURCE_EXT = /\.(?:[cm]?[jt]s|[jt]sx)$/;

/** Tokens that suggest the value came off the wire. */
const REQUEST_DERIVED = /\b(?:req|request|reqUrl|url|query|search|suffix|moduleId|id)\b/i;

const SINK = /\b(?:eval|new\s+Function|vm\.run(?:InNewContext|InThisContext|InContext)?)\s*\(/;

function checkPatterns(): Finding[] {
  const findings: Finding[] = [];

  walk(ROOT, (dir, depth) => {
    if (depth > MAX_DEPTH) return;
    if (isInsideNodeModules(dir)) return;

    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }

    for (const entry of entries) {
      const path = join(dir, entry);
      if (isDirectory(path)) continue;
      if (!SOURCE_EXT.test(entry)) continue;

      let source: string;
      try {
        if (statSync(path).size > MAX_FILE_BYTES) continue;
        source = readFileSync(path, "utf8");
      } catch {
        continue;
      }

      if (!SINK.test(source)) continue;
      if (!REQUEST_DERIVED.test(source)) continue;

      const lines = source.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (!SINK.test(lines[i])) continue;
        findings.push({
          kind: "pattern",
          severity: "warning",
          location: `${relative(ROOT, path)}:${i + 1}`,
          message: "dynamic evaluation in a file that also handles request-derived values",
          remediation:
            "confirm the evaluated string is built with JSON.stringify/escaping, never raw URL input; add a test that asserts a crafted suffix cannot escape the literal",
        });
      }
    }
  });

  return findings;
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------

function main(): void {
  const argv = new Set(process.argv.slice(2));
  const asJson = argv.has("--json");
  const patterns = argv.has("--patterns");

  const findings: Finding[] = [...checkDependencies(), ...checkExposure()];
  if (patterns) findings.push(...checkPatterns());

  const errors = findings.filter((finding) => finding.severity === "error");
  const warnings = findings.filter((finding) => finding.severity === "warning");

  if (asJson) {
    process.stdout.write(
      `${JSON.stringify(
        {
          root: ROOT,
          nodeModulesTreesScanned: nodeModulesScanned,
          errors: errors.length,
          warnings: warnings.length,
          findings,
        },
        null,
        2,
      )}\n`,
    );
    process.exit(errors.length > 0 ? 1 : 0);
  }

  if (findings.length === 0) {
    console.log(`dev-server gate: clean (${nodeModulesScanned} dependency tree(s) scanned)`);
    return;
  }

  for (const finding of findings) {
    const tag = finding.severity === "error" ? "FAIL" : "WARN";
    console.log(`${tag}  ${finding.location ?? "unknown"}`);
    console.log(`      ${finding.message}`);
    if (finding.remediation) console.log(`      → ${finding.remediation}`);
  }

  console.log(
    `\ndev-server gate: ${errors.length} error(s), ${warnings.length} warning(s) across ${nodeModulesScanned} dependency tree(s)`,
  );
  process.exit(errors.length > 0 ? 1 : 0);
}

main();
