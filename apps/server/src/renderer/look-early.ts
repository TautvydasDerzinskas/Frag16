// The page's first script (index.html, docker.html, login.html): sets the host's look before anything is painted.
import { applyLook, currentLook } from './look.ts'

applyLook(currentLook())
