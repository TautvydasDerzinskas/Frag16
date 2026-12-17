import { expect, it, vi } from "vitest";
import { trackRows } from "./slideAnnouncements";

const row = (offsetTop: number) => ({ offsetTop, animate: vi.fn() });

it("slides the winner and awards through successive gaps when the map compacts and the kill message leaves", () => {
  const track = trackRows();
  const map = row(0);
  const kill = row(80);
  const result = row(137);
  track([map, kill, result], false);
  expect(result.animate).not.toHaveBeenCalled();
  kill.offsetTop = 30;
  result.offsetTop = 87;
  track([map, kill, result], false);
  result.offsetTop = 30;
  track([map, result], false);
  track([map, result], false);
  expect(result.animate.mock.calls.map(([frames]) => frames[0].transform)).toEqual([
    "translateY(50px)",
    "translateY(57px)",
  ]);
  expect(map.animate).not.toHaveBeenCalled();
});

it("leaves new rows, downward layout and reduced motion alone", () => {
  const track = trackRows();
  const result = row(0);
  track([result], false);
  result.offsetTop = 60;
  track([row(0), result], false);
  result.offsetTop = 0;
  track([result], true);
  track([result], false);
  expect(result.animate).not.toHaveBeenCalled();
});
