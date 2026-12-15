// The game's score button, held while our scoreboard shows. A server sends a player everyone's pings only while that
// player holds it (Xash3D's SV_ShouldUpdatePing looks for IN_SCORE in their input), and the Tab that would hold it
// never reaches the game (keys.ts), so without this every ping reads 0. +score holds just the button: +showscores
// would open the game's own scoreboard under ours (cs16-client keeps the two apart).

export const HOLD_SCORE = "+score";
export const RELEASE_SCORE = "-score";

/** Holds the score button with `command`, which runs a console command; returns what lets it go. */
export function holdScoreButton(command: (text: string) => void): () => void {
  command(HOLD_SCORE);
  return () => {
    try {
      command(RELEASE_SCORE);
    } catch {
      // The engine stopped (it crashed, or the page is leaving): there's no button left to let go of.
    }
  };
}
