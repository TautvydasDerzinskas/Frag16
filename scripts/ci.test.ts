import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = { uses?: string; with?: Record<string, string> };
type Job = { needs?: string[]; if?: string; steps: Step[] };
const ci = parse(readFileSync(join(import.meta.dirname, "..", ".github", "workflows", "ci.yml"), "utf8")) as {
  jobs: Record<string, Job>;
};
const publish = ci.jobs.publish!;
const step = (action: string) => publish.steps.find((s) => s.uses?.startsWith(action))!;

describe("Frag16 Server's Docker image on GHCR", () => {
  it("is published only with a release, so latest is always the newest release", () => {
    expect(publish.needs).toContain("release");
    expect(publish.if).toContain("needs.release.outputs.version != ''");
  });

  it("is tagged with the release's version and latest, and nothing per commit", () => {
    const tags = step("docker/metadata-action").with!.tags!.trim().split("\n");
    const versions = tags.filter((tag) => tag.startsWith("type=semver"));
    expect(versions.every((tag) => tag.includes(",value=${{ needs.release.outputs.version }}"))).toBe(true);
    expect(tags.map((tag) => tag.split(",")[1])).toEqual([
      "pattern={{version}}",
      "pattern={{major}}.{{minor}}",
      "pattern={{major}}",
      "value=latest",
    ]);
  });

  it("gets a major tag only from 1.0, as 0.x minors may break things", () => {
    const major = step("docker/metadata-action")
      .with!.tags!.split("\n")
      .find((tag) => tag.includes("pattern={{major}},"));
    expect(major).toContain("enable=${{ !startsWith(needs.release.outputs.version, '0.') }}");
  });

  it("is one image per release, without a separate attestation entry", () => {
    expect(step("docker/build-push-action").with!.provenance).toBe(false);
  });
});
