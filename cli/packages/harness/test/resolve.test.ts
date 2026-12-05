import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, chmod, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { resolveHarness } from "../src/resolve.ts";

async function repo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "vibeops-harness-resolve-"));
  spawnSync("git", ["init", "-q", root]);
  return root;
}

async function hook(root: string, dir: string): Promise<void> {
  await mkdir(path.join(root, dir), { recursive: true });
  const file = path.join(root, dir, "pre-commit");
  await writeFile(file, "#!/bin/sh\nexit 0\n");
  await chmod(file, 0o755);
}

// #46 — Claude Code rewrites `core.hooksPath` to an absolute path when it creates a worktree, and the
// absolute value was joined onto the repository root a second time, so a hook that runs on every commit
// was reported as `(none)`.
test("resolve: an absolute core.hooksPath inside the repository names the hook, relative to the root", async () => {
  const root = await repo();
  await hook(root, ".githooks");
  spawnSync("git", ["-C", root, "config", "core.hooksPath", path.join(root, ".githooks")]);

  const resolved = resolveHarness(root, {});
  assert.equal(resolved.hook.present, true, "the hook exists and runs; resolve must find it");
  assert.equal(resolved.hook.path, path.join(".githooks", "pre-commit"));
});

test("resolve: a relative core.hooksPath still resolves against the root", async () => {
  const root = await repo();
  await hook(root, ".githooks");
  spawnSync("git", ["-C", root, "config", "core.hooksPath", ".githooks"]);

  const resolved = resolveHarness(root, {});
  assert.equal(resolved.hook.present, true);
  assert.equal(resolved.hook.path, path.join(".githooks", "pre-commit"));
});

test("resolve: an absolute core.hooksPath outside the repository is found and printed relative, never absolute", async () => {
  const outside = await mkdtemp(path.join(tmpdir(), "vibeops-harness-hooks-"));
  await hook(outside, ".githooks");
  const root = await repo();
  spawnSync("git", ["-C", root, "config", "core.hooksPath", path.join(outside, ".githooks")]);

  const resolved = resolveHarness(root, {});
  assert.equal(resolved.hook.present, true);
  assert.equal(path.isAbsolute(resolved.hook.path), false, `a resolution never prints an absolute path: ${resolved.hook.path}`);
  assert.ok(resolved.hook.path.startsWith(".."), resolved.hook.path);
});

test("resolve: a symlinked pre-commit is named as the hook, never as its target", async () => {
  const root = await repo();
  await hook(root, "real");
  await mkdir(path.join(root, ".githooks"));
  await symlink(path.join("..", "real", "pre-commit"), path.join(root, ".githooks", "pre-commit"));
  spawnSync("git", ["-C", root, "config", "core.hooksPath", path.join(root, ".githooks")]);

  const resolved = resolveHarness(root, {});
  assert.deepEqual([resolved.hook.present, resolved.hook.path], [true, path.join(".githooks", "pre-commit")]);
});

test("resolve: a leading ~ in core.hooksPath is expanded to the home directory, as git does", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "vibeops-harness-home-"));
  await hook(home, "hooks");
  const root = await repo();
  spawnSync("git", ["-C", root, "config", "core.hooksPath", "~/hooks"]);

  const saved = process.env.HOME;
  process.env.HOME = home;
  try {
    const resolved = resolveHarness(root, {});
    assert.equal(resolved.hook.present, true, resolved.hook.path);
    assert.equal(resolved.hooksPath, "~/hooks", "HOOKS_PATH prints the value as written, never the expanded home");
  } finally {
    process.env.HOME = saved;
  }
});

// #71 — the loader accepts `.ts`, `.mjs` and `.js`; resolve checked only `.ts` and reported a configured
// repository as unconfigured.
for (const ext of ["ts", "mjs", "js"]) {
  test(`resolve: vibeops.config.${ext} and vibeops.config.local.${ext} are reported, as the loader reads them`, async () => {
    const root = await repo();
    await writeFile(path.join(root, `vibeops.config.${ext}`), "export default {};\n");
    await writeFile(path.join(root, `vibeops.config.local.${ext}`), "export default {};\n");

    const resolved = resolveHarness(root, {});
    assert.deepEqual([resolved.config.present, resolved.config.path], [true, `vibeops.config.${ext}`]);
    assert.deepEqual([resolved.configLocal.present, resolved.configLocal.path], [true, `vibeops.config.local.${ext}`]);
  });
}

test("resolve: with no config file, CONFIG still names the conventional .ts and reports it absent", async () => {
  const root = await repo();
  const resolved = resolveHarness(root, {});
  assert.deepEqual([resolved.config.present, resolved.config.path], [false, "vibeops.config.ts"]);
  assert.deepEqual([resolved.configLocal.present, resolved.configLocal.path], [false, "vibeops.config.local.ts"]);
});
