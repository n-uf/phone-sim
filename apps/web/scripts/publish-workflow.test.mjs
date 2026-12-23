// Structure checks on .github/workflows/publish.yml (text based). They guard what a reviewer relies on: the order of
// the build job's steps, the same key handling in push and verify-key, the guards that keep verify-key and schedule
// runs apart, no node where the key is, the key in no other step, and every action pinned to a full SHA.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const text = readFileSync(join(root, ".github/workflows/publish.yml"), "utf8");
const jobBlocks = {};
{
  const re = /^ {2}([a-z][a-z-]*):\n/gm;
  re.lastIndex = text.indexOf("\njobs:\n");
  const found = [];
  for (let m; (m = re.exec(text)); ) found.push({ name: m[1], at: m.index });
  found.forEach((f, i) => {
    jobBlocks[f.name] = text.slice(f.at, i + 1 < found.length ? found[i + 1].at : text.length);
  });
}
const code = (job) => jobBlocks[job].replace(/^ *#.*$/gm, "");
/** A job's steps, each from its `- ` line. */
const steps = (job) => code(job).split(/^ {6}- /m).slice(1);
const step = (job, name) => {
  const found = steps(job).find((s) => s.startsWith(`name: ${name}\n`));
  assert.ok(found, `${job}: step "${name}"`);
  return found;
};
const stepAt = (job, part) => {
  const at = steps(job).findIndex((s) => s.includes(part));
  assert.notEqual(at, -1, `${job}: a step with ${part}`);
  return at;
};
const checkoutWith = (job) => {
  const m = jobBlocks[job].match(/uses: actions\/checkout@[^\n]*\n {8}with:\n((?: {10}[^\n]*\n)+)/);
  assert.ok(m, `${job}: checkout with block`);
  return m[1];
};
/** The lines from the key file to GIT_SSH_COMMAND. */
const sshSetup = (job) => {
  const m = jobBlocks[job].match(/ {10}key="\$RUNNER_TEMP\/publish-key"\n[\s\S]*?export GIT_SSH_COMMAND=[^\n]*\n/);
  assert.ok(m, `${job}: ssh setup`);
  return m[0];
};
const KEYED = ["push", "verify-key"];

test("the jobs are build, push, verify-key and report, each guarded by the repository", () => {
  assert.deepEqual(Object.keys(jobBlocks), ["build", "push", "verify-key", "report"]);
  for (const job of Object.keys(jobBlocks)) assert.match(jobBlocks[job], /if: [^\n]*github\.repository == 'n-uf\/phone-sim'/, job);
});

test("the triggers, permissions, concurrency and shell", () => {
  assert.match(text, /on:\n {2}schedule:\n {4}- cron: '10 0 \* \* \*'\n {2}workflow_dispatch:\n {4}inputs:\n {6}verify-key:\n(?: {8}[^\n]*\n)*? {8}type: boolean\n {8}default: false\n/);
  assert.match(text, /^permissions:\n {2}contents: read[^\n]*\n\n/m);
  assert.match(text, /^concurrency:\n {2}group: publish\n {2}cancel-in-progress: false\n/m);
  assert.match(text, /^defaults:\n {2}run:\n {4}shell: bash\n/m);
});

test("build flips, uploads, installs and builds in that order, and only then sets `ready`", () => {
  const flip = stepAt("build", "node apps/web/scripts/publish-due.mjs");
  const upload = stepAt("build", "actions/upload-artifact@");
  const pnpm = stepAt("build", "pnpm/action-setup@");
  const install = stepAt("build", "pnpm install --frozen-lockfile");
  const ready = stepAt("build", "ready=true");
  assert.ok(flip < upload && upload < pnpm && pnpm <= install && install < ready, "flip, upload, pnpm, install, ready");
  assert.doesNotMatch(steps("build").slice(0, upload + 1).join(""), /\bpnpm\b|\bnpm\b|\bnpx\b|cache:/);
  assert.match(step("build", "Hand over the flip (patch and page list)"), /if-no-files-found: error/);
  assert.match(step("build", "Hand over the flip (patch and page list)"), /retention-days: 1\n/);
  assert.match(step("build", "Build the site"), /pnpm --filter @n-uf\/phone-sim build\n {10}pnpm --filter @n-uf\/phone-sim-web build/);
  assert.match(jobBlocks.push, /needs\.build\.outputs\.ready == 'true'/);
  assert.doesNotMatch(jobBlocks.build, /environment:|secrets\./);
});

test("push and verify-key take the same key check, checkout settings and ssh hardening", () => {
  assert.equal(step("verify-key", "Check the deploy key secret").trimEnd(), step("push", "Check the deploy key secret").trimEnd());
  assert.equal(checkoutWith("verify-key"), checkoutWith("push"));
  assert.equal(checkoutWith("push"), "          ref: ${{ github.sha }}\n          persist-credentials: false\n          fetch-depth: 0\n");
  assert.equal(sshSetup("verify-key"), sshSetup("push"));
  const setup = sshSetup("push");
  for (const part of [
    "trap 'rm -f \"$key\"' EXIT",
    '(umask 077; printf \'%s\\n\' "$KEY" > "$key")',
    "'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'",
    "/usr/bin/ssh -F /dev/null -i ",
    "-o IdentitiesOnly=yes -o IdentityAgent=none -o ProxyCommand=none -o BatchMode=yes -o StrictHostKeyChecking=yes -o GlobalKnownHostsFile=/dev/null -o UserKnownHostsFile=",
  ]) {
    assert.ok(setup.includes(part), part);
  }
});

test("no checkout takes an ssh key or keeps credentials", () => {
  assert.doesNotMatch(text, /ssh-key:/);
  const checkouts = text.match(/uses: actions\/checkout@/g).length;
  assert.equal(text.match(/persist-credentials: false/g).length, checkouts);
});

test("the key reaches only the empty-key check and the push or ls-remote step", () => {
  assert.equal(text.match(/secrets\./g).length, 4);
  for (const [job, last] of [["push", "Push to main"], ["verify-key", "List main over ssh"]]) {
    assert.match(jobBlocks[job], /environment: publish\n/);
    const withKey = steps(job).filter((s) => s.includes("secrets.PUBLISH_DEPLOY_KEY")).map((s) => s.match(/^name: ([^\n]*)/)?.[1]);
    assert.deepEqual(withKey, ["Check the deploy key secret", last]);
  }
});

test("no job that holds the key runs node, npm, pnpm or npx", () => {
  for (const job of KEYED) assert.doesNotMatch(code(job), /setup-node|pnpm\/|\bnpm\b|\bpnpm\b|\bnpx\b|\bnode\b/, job);
});

test("push checks the patch with the saved checker before applying it, then compares what is staged", () => {
  const run = step("push", "Check, apply and commit the patch");
  const checked = run.indexOf('python3 -I "$RUNNER_TEMP/check-publish-patch.py" --root "$GITHUB_WORKSPACE"');
  const applied = run.indexOf("git apply --index");
  assert.ok(checked > 0 && checked < applied);
  assert.ok(applied < run.indexOf("git diff --cached --name-only"));
  assert.match(run, /apps\/web\/src\/content\/\\1\/\\2\.md/);
  assert.match(run, /git -c core\.hooksPath=\/dev\/null commit/);
  assert.ok(stepAt("push", 'cp apps/web/scripts/check-publish-patch.py "$RUNNER_TEMP/check-publish-patch.py"') < stepAt("push", "actions/download-artifact@"));
});

test("push names the ssh URL and an explicit ref, never `origin`, never --force, and retries only when main moved", () => {
  const run = step("push", "Push to main");
  assert.match(run, /git -c core\.hooksPath=\/dev\/null push git@github\.com:n-uf\/phone-sim\.git HEAD:refs\/heads\/main 2>/);
  assert.match(run, /git -c core\.hooksPath=\/dev\/null pull --rebase git@github\.com:n-uf\/phone-sim\.git refs\/heads\/main; then/);
  assert.equal(run.split(/\bgit (?:-c \S+ )?push\b/).length - 1, 1, "one push command");
  assert.doesNotMatch(run, /push origin|pull --rebase origin|push[^\n]*(?:--force|-f\b)|\+HEAD|--force-with-lease/);
  assert.match(run, /for attempt in 1 2 3; do/);
  assert.match(run, /grep -q -E 'non-fast-forward\|fetch first'/);
  assert.match(run, /git rev-parse HEAD~1\)" = "\$\(git rev-parse FETCH_HEAD\)/);
  assert.match(run, /worktree add -q --no-checkout --detach "\$wt" HEAD~1/);
});

test("verify-key only lists main over ssh", () => {
  assert.match(jobBlocks["verify-key"], /git -c core\.hooksPath=\/dev\/null ls-remote git@github\.com:n-uf\/phone-sim\.git refs\/heads\/main/);
  for (const forbidden of [/git push/, /git apply/, /git commit/, /pull --rebase/, /download-artifact/, /upload-artifact/]) {
    assert.doesNotMatch(code("verify-key"), forbidden);
  }
});

test("verify-key runs only for a verify-key run; build, push and report never do", () => {
  assert.match(jobBlocks["verify-key"], /&& inputs\.verify-key\n/);
  for (const job of ["build", "push", "report"]) assert.match(jobBlocks[job], /if: [^\n]*!inputs\.verify-key/, job);
});

test("every action is pinned to a full commit SHA, with its version", () => {
  const uses = [...text.matchAll(/^\s*(?:- )?uses: (.+)$/gm)].map((m) => m[1]);
  assert.ok(uses.length >= 7);
  for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, u);
});
