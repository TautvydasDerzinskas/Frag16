// public/install.sh, the Docker one-liner on the Downloads page, run with a stand-in docker that logs what it's asked.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../public/install.sh", import.meta.url));

// Answers like Docker would; `FAIL_ON` names a first argument word list to fail on, like "info" or "compose version".
const DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case " $* " in *" $FAIL_ON "*) exit 1 ;; esac
case "$1 $2" in
  "info --format") printf '%s\\n' "\${DOCKER_ARCH:-x86_64}" ;;
  "container inspect") [ -n "\${EXISTING:-}" ] || exit 1 ;;
esac
exit 0
`;

let root: string;
let bin: string;
let log: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frag16-install-"));
  bin = join(root, "bin");
  log = join(root, "docker.log");
  mkdirSync(bin);
  mkdirSync(join(root, "empty"));
  writeFileSync(join(bin, "docker"), DOCKER);
  chmodSync(join(bin, "docker"), 0o755);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Runs the script with the stand-in docker first on PATH; `docker: false` runs it with nothing on PATH, since a real
 * docker may be in /usr/bin (it is on CI's runners) and must never run. */
function install(args: string[] = [], env: Record<string, string> = {}, docker = true) {
  const result = spawnSync("/bin/sh", [SCRIPT, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { PATH: docker ? `${bin}:/usr/bin:/bin` : join(root, "empty"), DOCKER_LOG: log, ...env },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { ...result, calls };
}

describe.skipIf(process.platform === "win32")("install.sh", () => {
  it("writes the Host page's compose.yaml into ./frag16 and starts it", () => {
    const { status, stdout, calls } = install();
    expect(status).toBe(0);
    const compose = readFileSync(join(root, "frag16", "compose.yaml"), "utf8");
    expect(compose).toContain("image: ghcr.io/tautvydasderzinskas/frag16-server:latest");
    expect(compose).toContain('- "8080:8080"');
    expect(compose).toContain('- "27015-27022:27015-27022/udp"');
    expect(compose).toContain('- "27023:27023/udp"');
    expect(compose).toContain('- "27023:27023/tcp"');
    expect(compose).not.toContain("27015-27022/tcp");
    expect(compose).toContain("- frag16-server:/data");
    expect(calls.slice(-2)).toEqual(["compose pull", "compose up -d"]);
    expect(calls.some((call) => /^compose -f \.\/frag16-compose\.\w+ config --quiet$/.test(call))).toBe(true);
    expect(stdout).toContain("http://localhost:8080/");
  });

  it("installs into the directory it's given, the control page on FRAG16_PORT", () => {
    const { status, stdout } = install(["servers"], { FRAG16_PORT: "8081" });
    expect(status).toBe(0);
    expect(readFileSync(join(root, "servers", "compose.yaml"), "utf8")).toContain('- "8081:8080"');
    expect(stdout).toContain("http://localhost:8081/");
  });

  it("leaves an existing compose file alone", () => {
    mkdirSync(join(root, "frag16"));
    writeFileSync(join(root, "frag16", "docker-compose.yml"), "mine\n");
    const { status, stderr, calls } = install();
    expect(status).toBe(1);
    expect(stderr).toContain("Found docker-compose.yml");
    expect(existsSync(join(root, "frag16", "compose.yaml"))).toBe(false);
    expect(calls).not.toContain("compose up -d");
  });

  it("stops when a frag16-server container is already there", () => {
    const { status, stderr } = install([], { EXISTING: "1" });
    expect(status).toBe(1);
    expect(stderr).toContain("frag16-server is already here");
    expect(existsSync(join(root, "frag16"))).toBe(false);
  });

  it.each(["abc", "0", "080", "65536", "80 80"])("refuses FRAG16_PORT=%j", (port) => {
    const { status, stderr } = install([], { FRAG16_PORT: port });
    expect(status).toBe(1);
    expect(stderr).toContain("FRAG16_PORT has to be a port number");
  });

  it("rejects the shared services port before writing Compose", () => {
    const { status, stderr } = install([], { FRAG16_PORT: "27023" });
    expect(status).toBe(1);
    expect(stderr).toContain("TCP 27023 is reserved");
    expect(existsSync(join(root, "frag16"))).toBe(false);
  });

  it("takes an empty FRAG16_PORT as unset: 8080", () => {
    const { status } = install([], { FRAG16_PORT: "" });
    expect(status).toBe(0);
    expect(readFileSync(join(root, "frag16", "compose.yaml"), "utf8")).toContain('- "8080:8080"');
  });

  it("says what's missing: Docker, its Compose plugin, or a running Docker", () => {
    const none = install([], {}, false);
    expect(none.stderr).toContain("Install Docker first");
    expect(none.calls).toEqual([]);
    expect(existsSync(join(root, "frag16"))).toBe(false);
    expect(install([], { FAIL_ON: "compose version" }).stderr).toContain("Install Docker's Compose plugin first");
    expect(install([], { FAIL_ON: "info" }).stderr).toContain("Docker isn't reachable");
  });

  it("keeps no half-written file when Compose rejects it", () => {
    const { status } = install([], { FAIL_ON: "config --quiet" });
    expect(status).not.toBe(0);
    expect(readFileSync(log, "utf8")).not.toContain("compose up -d");
    const left = spawnSync("ls", ["-A", join(root, "frag16")], { encoding: "utf8" }).stdout.trim();
    expect(left).toBe("");
  });

  it("warns that another architecture only emulates the image", () => {
    const { status, stderr } = install([], { DOCKER_ARCH: "aarch64" });
    expect(status).toBe(0);
    expect(stderr).toContain("Docker on aarch64 can only emulate it");
  });
});
