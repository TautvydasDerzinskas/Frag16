const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const execFile = require('node:util').promisify(require('node:child_process').execFile)

// Only the engine and game logic are installed here. Maps and other game data
// stay in a separate, read-only search path supplied by the host.
const builds = {
  'darwin-arm64': ['xash3d-fwgs-apple-arm64.tar.xz', 'CS16Client-macOS-arm64.zip', 'xash3d', 'cs_arm64.dylib'],
  'darwin-x64': ['xash3d-fwgs-apple-amd64.tar.xz', 'CS16Client-macOS-x86_64.zip', 'xash3d', 'cs_amd64.dylib'],
  'linux-x64': ['xashds-linux-amd64.tar.gz', 'CS16Client-Linux-x86_64.tar.gz', 'xash', 'cs_amd64.so'],
  'win32-x64': ['xash3d-fwgs-win32-amd64.7z', 'CS16Client-Windows-x64.zip', 'xash3d.exe', 'mp_amd64.dll']
}
const build = builds[process.platform + '-' + process.arch]

function installed(root) {
  return !!build && fs.existsSync(path.join(root, build[2])) &&
    fs.existsSync(path.join(root, 'cstrike', 'dlls', build[3]))
}

async function download(repo, file, signal) {
  const base = 'https://github.com/FWGS/' + repo + '/releases/download/continuous/'
  const metadata = await fetch('https://api.github.com/repos/FWGS/' + repo + '/releases/tags/continuous', { signal })
  if (!metadata.ok) throw Error(`Cannot read FWGS releases (HTTP ${metadata.status}).`)
  const release = await metadata.json()
  const asset = release.assets.find(item => item.name === file)
  if (!asset?.digest || asset.size > 120e6) throw Error(`No verified release found for ${file}.`)
  const response = await fetch(base + file, { signal })
  if (!response.ok) throw Error(`Cannot download ${file} (HTTP ${response.status}).`)
  const data = Buffer.from(await response.arrayBuffer())
  if ('sha256:' + createHash('sha256').update(data).digest('hex') !== asset.digest) {
    throw Error(`Download verification failed for ${file}. Try again.`)
  }
  return data
}

async function install(root, log, signal) {
  if (!build) throw Error('This OS or CPU is not supported yet.')
  const temp = await fs.promises.mkdtemp(root + '-install-')
  const target = path.join(temp, 'files')
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : '/usr/bin/tar'
  try {
    await fs.promises.mkdir(target)
    for (const [index, repo] of ['xash3d-fwgs', 'cs16-client'].entries()) {
      log('Downloading and verifying FWGS/' + repo + '…')
      const file = path.join(temp, build[index])
      await fs.promises.writeFile(file, await download(repo, build[index], signal))
      const extra = index === 1 ? ['cstrike/dlls/' + build[3], 'cstrike/cl_dlls/' + build[3].replace(/^(cs|mp)/, 'client')] :
        process.platform === 'linux' ? ['--strip-components=1'] : []
      await execFile(tar, ['-xf', file, '-C', target, ...extra], { signal, windowsHide: true })
    }
    if (!installed(target)) throw Error('Missing engine files after extraction.')
    await fs.promises.rename(target, root)
    log('Xash3D and CS server module installed.', 'success')
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}

module.exports = { build, installed, install }
