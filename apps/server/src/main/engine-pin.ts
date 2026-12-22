// The engine builds this version of Frag16 Server installs. FWGS publishes a new build with every change, and only the
// latest, so an upstream change could break every new install overnight. Frag16 keeps the builds it was tested with on
// a release of its own, checked by the sizes and SHA-256 here. scripts/pin-engine.ts writes this file: update it by hand
// from time to time, for upstream's security fixes, and let CI test the new builds before they ship.

export type PinnedFile = { size: number; sha256: string }

export type EnginePin = {
  /** The release's tag on github.com/TautvydasDerzinskas/Frag16. */
  release: string
  /** The commits FWGS built the engine and the CS server module (with YaPB) from. */
  engine: string
  client: string
  files: Readonly<Record<string, PinnedFile>>
}

export const ENGINE_RELEASES = 'https://github.com/TautvydasDerzinskas/Frag16/releases/download'

export const ENGINE_PIN: EnginePin = {
  release: 'engine-2026-12-22',
  engine: 'ef0b97aaf35f786156550a3cd7aa0fe81c61640b',
  client: '78601ea8d93a2a5feac06d7c39620456d212b393',
  files: {
    'xash3d-fwgs-apple-arm64.tar.xz': {
      size: 5296296,
      sha256: 'e4be7ddb0b1f8688a4f6c2592a296e4c93b517c88d302f6d56075881a5682f24'
    },
    'xash3d-fwgs-apple-amd64.tar.xz': {
      size: 5531852,
      sha256: '43033ccf8a59ed3de935faad177bf2407bfe6b30b2a1690688eed58ae9ae0aca'
    },
    'xashds-linux-amd64.tar.gz': {
      size: 3567334,
      sha256: 'd5ef728f8c407880c1b8627d1c6e2f577e75d369b41ec5a1704d4064f20311a9'
    },
    'xash3d-fwgs-win32-amd64.7z': {
      size: 16627709,
      sha256: '41f08dd8bea4676d7b3f401884304284ea16cea8a485f38cf3a2df4442632207'
    },
    'CS16Client-macOS-arm64.zip': {
      size: 16072849,
      sha256: '35abe8254271f932d732a88003d2fd9eb624e27e858ac5e00f5860124fa544a4'
    },
    'CS16Client-macOS-x86_64.zip': {
      size: 16243096,
      sha256: '190e35495d91e8a3d9e6d686570e703db43a0a7957013479439f38900167c2a8'
    },
    'CS16Client-Linux-x86_64.tar.gz': {
      size: 27576768,
      sha256: '609da5fde1a0e49b1081105413bdbde358861a5adc7a5c398fc243b8a732b33e'
    },
    'CS16Client-Windows-x64.zip': {
      size: 41824631,
      sha256: '539caf2ade12fc17abe3a61f987bb3b770d524eb8f125ae50c6907e31dd0a309'
    }
  }
}
