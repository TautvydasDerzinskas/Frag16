import { expect, it } from "vitest";
import { parseTextMenu } from "./menu";
import { RACE_SKILLS } from "./war3Races";
import { SKILL_EFFECTS, war3SkillMenu } from "./war3Skills";

it("describes every selectable skill, including Chameleon's borrowed skills", () => {
  for (const [id, race] of Object.entries(RACE_SKILLS)) {
    if (id === "9") continue;
    for (const name of [...race.skills, race.ultimate]) expect(SKILL_EFFECTS[name], name).toBeTruthy();
  }
});

it("respects the server's keys, gaps, next rank and locked ultimate", () => {
  const text =
    "\\ySelect Skill:\\w\n\n1. Bash Level 3\\w\n3. Blink Level 1\\w\\d\n4. Ultimate: Teleport\\w\n\n0. Cancel";
  expect(war3SkillMenu(parseTextMenu(text), 0x205)).toMatchObject([
    { key: 1, name: "Bash", rank: "2 → 3", disabled: false },
    { key: 3, name: "Blink", rank: "0 → 1", disabled: false },
    { key: 4, name: "Teleport", rank: "Ultimate", disabled: true },
  ]);
});

it("leaves other plugin menus and unfamiliar skills alone", () => {
  for (const text of [
    "Skills\n1. Bash Level 2",
    "Select Skill:\n1. New ability Level 1",
    "Select Skill:\n1. Bash Level 2\n2. Other option",
  ])
    expect(war3SkillMenu(parseTextMenu(text + "\n0. Cancel"), 0x3ff)).toBeUndefined();
});
