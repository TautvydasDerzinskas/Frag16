// Runs right after the title bar (index.html), before the first paint: on a festive day the title bar's mark dresses
// up for it, with the card that names the day, and so does the tab icon of the page the Docker image serves
// (design/festive-logo.html, option B). Built as its own small script (scripts/build.ts), so app.js stays deferred.
import { dressForToday } from '@frag16/theme/src/festive/dress.ts'

const host = document.getElementById('brandMark')
if (host) dressForToday({ host, icon: document.querySelector<HTMLLinkElement>('link[rel="icon"]'), size: 26 })
