// design/docker-admin-lock.html, B. The browser only gets the prompt and eight images.
import { admin, Cooldown } from './admin-api.ts'
import { $, element, errorMessage } from './dom.ts'
import { passwordField } from './password.ts'

const password = passwordField('adminPassword', 'Admin password')
$('#password').append(password.field)
const error = $('#loginError')
const tiles = $('#tiles')
const refresh = $<HTMLButtonElement>('#refresh')
const submit = $<HTMLButtonElement>('#unlock')
let id = ''
let picks: number[] = []

function report(reason: unknown) {
  error.textContent = errorMessage(reason)
  error.hidden = false
}

function cooldown() {
  const until = Date.now() + 60000
  id = ''
  refresh.disabled = submit.disabled = true
  error.hidden = true
  const label = Array.from(submit.childNodes)
  const count = () => {
    const seconds = Math.ceil((until - Date.now()) / 1000)
    if (seconds > 0) {
      submit.textContent = `Try again in ${seconds}s`
      setTimeout(count, 1000)
    } else {
      submit.replaceChildren(...label)
      void load()
    }
  }
  count()
}

function select(index: number) {
  if (picks.includes(index)) picks = picks.filter(n => n !== index)
  else picks = picks.length === 2 ? [index] : [...picks, index]
  Array.from(tiles.children).forEach((button, i) => {
    const number = picks.indexOf(i) + 1
    button.setAttribute('aria-pressed', String(number > 0))
    $('small', button).textContent = number ? String(number) : ''
  })
}

async function load() {
  refresh.disabled = submit.disabled = true
  tiles.replaceChildren()
  picks = []
  id = ''
  try {
    const { challenge } = await admin({ action: 'challenge' })
    if (!challenge) throw Error('Missing challenge. Try again.')
    id = challenge.id
    const [first, second] = challenge.prompt
    $('#prompt').replaceChildren('Select ', element('b', first), ', then ', element('b', second), '.')
    challenge.images.forEach((src, i) => {
      const button = element('button', undefined, 'btn')
      button.type = 'button'
      button.setAttribute('aria-label', `Symbol ${i + 1}`)
      button.setAttribute('aria-pressed', 'false')
      const image = element('img')
      image.alt = ''
      image.src = src
      button.append(image, element('small'))
      button.onclick = () => select(i)
      tiles.append(button)
    })
    submit.disabled = false
  } catch (reason) {
    if (reason instanceof Cooldown) {
      $('#prompt').textContent = 'Too many attempts.'
      cooldown()
      return
    }
    $('#prompt').textContent = 'Refresh to try again.'
    report(reason)
  }
  refresh.disabled = false
}

refresh.onclick = async () => {
  error.hidden = true
  await load()
  tiles.querySelector('button')?.focus()
}
$('#login').onsubmit = async event => {
  event.preventDefault()
  if (submit.disabled || !id) return
  if (picks.length !== 2) return report('Select both symbols in order.')
  refresh.disabled = submit.disabled = true
  try {
    await admin({ action: 'login', id, picks, password: password.input.value })
    location.reload()
  } catch (reason) {
    if (reason instanceof Cooldown) return cooldown()
    report(reason)
    await load()
    password.input.select()
  }
}
void load()
