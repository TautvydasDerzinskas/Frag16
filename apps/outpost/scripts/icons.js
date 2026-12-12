const { Resvg } = require('@resvg/resvg-js')
const fs = require('node:fs')

function render(source, size, path) {
  const renderer = new Resvg(source, { fitTo: { mode: 'width', value: size } })
  fs.writeFileSync(path, renderer.render().asPng())
}

const mark = fs.readFileSync('src/ui/mark.svg', 'utf8')
const tray = fs.readFileSync('build/tray.svg', 'utf8')
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="slate" x1="0" y1="0" x2="0.35" y2="1">
      <stop stop-color="#323d4d"/>
      <stop offset="1" stop-color="#0b1018"/>
    </linearGradient>
  </defs>
  <rect x="76" y="82" width="872" height="872" rx="200" fill="#121621" opacity=".22"/>
  <rect x="76" y="76" width="872" height="872" rx="200" fill="url(#slate)" stroke="#414957" stroke-width="5"/>
  ${mark.replace('<svg ', '<svg x="148" y="148" width="728" height="728" ')}
</svg>`
render(icon, 1024, 'build/icon.png')
render(icon, 64, 'src/tray.png')
render(tray, 18, 'src/trayTemplate.png')
render(tray, 36, 'src/trayTemplate@2x.png')
