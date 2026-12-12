const { execFileSync } = require('node:child_process')

require('./icons')
if (process.platform === 'darwin' && process.arch === 'arm64') {
  execFileSync('python3', ['native/build.py'], { stdio: 'inherit' })
}
