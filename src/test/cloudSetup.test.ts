import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe.skipIf(
  process.platform !== "linux" || spawnSync("apt-config", ["--version"]).error,
)("Debian cloud setup", () => {
  let root: string;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "cloud-setup-"));
    for (const dir of ["scripts/qa", "node_modules/.bin", "bin"]) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    copyFileSync(
      "scripts/qa/cloud-setup.sh",
      join(root, "scripts/qa/cloud-setup.sh"),
    );
    function command(name: string, body: string) {
      writeFileSync(join(root, name), `#!/bin/sh\nset -eu\n${body}\n`, {
        mode: 0o755,
      });
    }
    for (const name of ["npm", "initdb", "pg_ctl", "psql"]) {
      command(`bin/${name}`, "exit 0");
    }
    for (const name of ["sudo", "flock"]) {
      command(`bin/${name}`, 'echo "privileged install attempted"; exit 1');
    }
    command(
      "node_modules/.bin/playwright",
      `
      if [ "$*" = "install chromium" ]; then echo "Chromium ready"; exit 0; fi
      exec "$PLAYWRIGHT_CLI" "$@"
    `,
    );
    command("node_modules/.bin/next", "exit 0");
    writeFileSync(join(root, "apt.conf"), 'Test::Fixture "enabled";\n');
    command(
      "bin/apt-get",
      `
      case " $* " in *" -s "*) ;; *) echo "unexpected apt install" >&2; exit 100;; esac
      upgrade=true
      eval "$(apt-config shell fixture Test::Fixture upgrade APT::Get::Upgrade/b)"
      [ "$fixture" = enabled ]
      case "$SCENARIO" in
        error) echo 'fixture apt error' >&2; exit 100;;
        upgrade|mixed) if [ "$upgrade" = true ]; then echo 'Inst bash [1] (2)'; fi;;
      esac
      case "$SCENARIO" in missing|mixed) echo 'Inst fixture-missing-lib (1)';; esac
    `,
    );
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  function setup(scenario: string) {
    return spawnSync("bash", ["scripts/qa/cloud-setup.sh"], {
      cwd: root,
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: `${root}/bin:${process.env.PATH}`,
        APT_CONFIG: join(root, "apt.conf"),
        PLAYWRIGHT_CLI: resolve("node_modules/.bin/playwright"),
        SCENARIO: scenario,
        TMPDIR: root,
      },
    });
  }

  it("finishes without privilege or apt downloads when only upgrades are available", () => {
    const { status, stdout, stderr } = setup("upgrade");
    expect(status, stdout + stderr).toBe(0);
    expect(stdout).toContain("Chromium ready");
  });

  it.each(["missing", "mixed", "error"])(
    "requires installation on a %s plan",
    (scenario) => {
      const { status, stdout, stderr } = setup(scenario);
      expect(status).toBe(1);
      expect(stdout + stderr).toMatch(
        /requires root|privileged install attempted/,
      );
      if (scenario === "error")
        expect(stdout + stderr).toContain("fixture apt error");
    },
  );
});
