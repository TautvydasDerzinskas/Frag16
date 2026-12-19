// The advertisement plugin's picture setting (design/plugin-advert-settings.html, layout U1): a drop zone holding the
// picture as the game draws it, a file picker and a button back to the placeholder. The page decodes the file and fits
// it to the sprite size; the server reduces the colours and stores the sprite (main/advert-store.ts).
import { ADVERT_MAX_HEIGHT, ADVERT_MAX_WIDTH, fitSize } from '../shared/advert-image.ts'
import { fromBase64, toBase64 } from '../shared/advert-picture.ts'
import type { AdvertImage, AdvertPictureInfo } from '../shared/types.ts'
import { element, errorMessage } from './dom.ts'
import { pictureFileProblem, pictureMeta } from './view.ts'

/** What the control asks of the page: the calls, and saving the setting's new value. */
export type PictureCalls = {
  preview(hash: string): Promise<AdvertPictureInfo>
  upload(image: AdvertImage): Promise<AdvertPictureInfo>
  /** Saves the setting with this hash. Rejects when the save fails. */
  choose(hash: string): Promise<void>
}

export type PictureControl = {
  root: HTMLElement
  /** Shows the picture the setting has, '' for the placeholder, and whether it can change now. */
  render(hash: string, locked: boolean): void
}

/** A file as pixels no bigger than the largest sprite: raw RGBA as base64. A GIF gives its first frame. */
export async function decodePicture(file: Blob): Promise<AdvertImage> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw Error('That file cannot be read as a picture. Use a PNG, JPG, WebP or GIF.')
  }
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height, ADVERT_MAX_WIDTH, ADVERT_MAX_HEIGHT)
    const canvas = element('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw Error('This browser cannot draw the picture.')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    const { data } = context.getImageData(0, 0, width, height)
    return { width, height, data: toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) }
  } finally {
    bitmap.close()
  }
}

function paint(canvas: HTMLCanvasElement, info: AdvertPictureInfo): void {
  canvas.width = info.width
  canvas.height = info.height
  const pixels = fromBase64(info.pixels)
  canvas
    .getContext('2d')
    ?.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer), info.width, info.height), 0, 0)
  canvas.ariaLabel = `Preview of the advertisement picture, ${info.width} by ${info.height}`
}

export function createPictureControl(calls: PictureCalls): PictureControl {
  const root = element('div', undefined, 'picture')
  const zone = element('div', undefined, 'picture-zone')
  const canvas = element('canvas', undefined, 'picture-preview')
  canvas.setAttribute('role', 'img')
  const prompt = element('p', undefined, 'picture-prompt')
  const actions = element('div', undefined, 'picture-actions')
  const pick = element('button', 'Choose file…', 'btn sm primary')
  pick.type = 'button'
  const reset = element('button', 'Use placeholder', 'btn sm')
  reset.type = 'button'
  const meta = element('span', undefined, 'picture-meta')
  const problem = element('p', undefined, 'picture-error')
  problem.setAttribute('role', 'alert')
  problem.hidden = true
  const input = element('input')
  Object.assign(input, { type: 'file', accept: 'image/*', hidden: true })
  input.tabIndex = -1
  actions.append(pick, reset)
  zone.append(canvas, prompt, actions, meta, input)
  root.append(zone, problem)

  let hash = ''
  let locked = false
  let busy = false
  /** The picture on show, or being fetched. */
  let shown: string | undefined
  let request = 0

  const refresh = () => {
    const off = locked || busy
    pick.disabled = off
    reset.disabled = off
    reset.hidden = hash === ''
    zone.classList.toggle('busy', busy)
    zone.ariaBusy = String(busy)
    prompt.textContent = hash ? 'Drop a new picture to replace it' : 'Drop a picture here, or'
  }
  const fail = (message: string | undefined) => {
    problem.hidden = !message
    problem.textContent = message ?? ''
    zone.classList.toggle('error', !!message)
  }
  const show = (info: AdvertPictureInfo) => {
    shown = info.hash
    paint(canvas, info)
    meta.textContent = info.hash ? pictureMeta(info) : 'PNG, JPG, WebP or GIF · shown at up to 256×128 (2:1 looks best)'
  }
  /** Runs a change: the control waits while it runs, and a failure shows under the zone. */
  async function run(task: () => Promise<void>): Promise<void> {
    if (locked || busy) return
    busy = true
    fail(undefined)
    refresh()
    try {
      await task()
    } catch (error) {
      fail(errorMessage(error))
    } finally {
      busy = false
      refresh()
    }
  }
  const take = (file: File | undefined) =>
    file &&
    run(async () => {
      const refused = pictureFileProblem(file)
      if (refused) throw Error(refused)
      const info = await calls.upload(await decodePicture(file))
      await calls.choose(info.hash)
      show(info)
    })

  pick.addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    void take(input.files?.[0])
    input.value = ''
  })
  reset.addEventListener('click', () => void run(() => calls.choose('')))
  zone.addEventListener('dragover', event => {
    event.preventDefault()
    if (!locked && !busy) zone.classList.add('over')
  })
  zone.addEventListener('dragleave', () => zone.classList.remove('over'))
  zone.addEventListener('drop', event => {
    event.preventDefault()
    zone.classList.remove('over')
    void take(event.dataTransfer?.files[0])
  })

  return {
    root,
    render(next, lock) {
      locked = lock
      hash = next
      refresh()
      // One look at each picture: a failed one is not asked for again at every redraw.
      if (shown === next) return
      shown = next
      const mine = ++request
      calls.preview(next).then(
        info => {
          if (mine === request) show(info)
        },
        error => {
          if (mine === request) fail(errorMessage(error))
        }
      )
    }
  }
}
