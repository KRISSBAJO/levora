/* "Ready for rehearsal?": Levora's own Rehearse screen, filmed while the band
   plays. Silent until asked; the stage lights follow the film's kick and cymbals. */
const stage = document.getElementById('download')
const film = document.getElementById('film')
const hear = document.getElementById('film-hear')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let lights, seen = false, frame = 0

const aloud = () => !film.paused && !film.muted
function show() {
  const on = aloud()
  stage.classList.toggle('aloud', on)
  hear.setAttribute('aria-label', on ? 'Turn the sound off' : 'Hear the band')
}
/** Runs silently while in view; with reduced motion it waits for a tap. */
function quiet() {
  film.muted = true
  if (seen && !calm.matches) film.play().catch(() => {})
  else film.pause()
  show()
}
hear.addEventListener('click', () => {
  if (aloud()) return quiet()
  document.dispatchEvent(new Event('film'))
  film.currentTime = 0
  film.muted = false
  film.volume = 0.85
  film.play().then(show, quiet)
  show()
})
// Only one band at a time, and Escape silences this one too.
document.addEventListener('groove', () => { if (aloud()) quiet() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aloud()) quiet() })
calm.addEventListener('change', () => { if (!aloud()) quiet() })
film.addEventListener('playing', () => { stage.classList.add('rolling'); show(); if (!frame) glow() })
film.addEventListener('pause', show)

function glow() {
  if (film.paused) {
    frame = 0
    stage.style.setProperty('--kick', 0)
    stage.style.setProperty('--shine', 0)
    return
  }
  if (lights && !calm.matches) {
    const i = Math.floor(film.currentTime * lights.rate)
    stage.style.setProperty('--kick', (lights.kick[i] || 0) / 9)
    stage.style.setProperty('--shine', (lights.shine[i] || 0) / 9)
  }
  frame = requestAnimationFrame(glow)
}

new IntersectionObserver(([e]) => {
  seen = e.isIntersecting
  if (seen && !lights) fetch('assets/rehearsal.json').then((r) => r.json()).then((l) => { lights = l }, () => {})
  // Scrolled away: the film rests, sound and all.
  quiet()
}, { threshold: 0.15 }).observe(film)

// The visitor's own computer comes first.
const agent = navigator.userAgent
const phone = /Android|iPhone|iPad|iPod/i.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1)
const mine = phone ? '' : /Windows/.test(agent) ? 'windows' : /Mac/.test(agent) ? 'mac' : /Linux|X11/.test(agent) ? 'linux' : ''
const own = mine && document.querySelector(`.platform[data-os=${mine}]`)
if (own && !own.hidden) {
  own.classList.add('mine')
  own.parentElement.prepend(own)
}
