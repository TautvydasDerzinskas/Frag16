// The two semantic-release plugins outpost-release.ts wraps ship no types; these are the parts it calls.
declare module "@semantic-release/commit-analyzer" {
  /** The release type the commits call for ("major", "minor", "patch"), or null for none. */
  export function analyzeCommits(config: object, context: object): Promise<string | null>;
}

declare module "@semantic-release/release-notes-generator" {
  export function generateNotes(config: object, context: object): Promise<string>;
}
