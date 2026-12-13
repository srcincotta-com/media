const dialog = document.querySelector('dialog')
const pane = dialog.querySelector('.pane')
const photo = pane.querySelector('img')
const label = dialog.querySelector('output')
let scale = 1
function zoom(next) {
  if (!photo.naturalWidth) return
  const center = (axis, size) => (axis + size / 2) / scale
  const x = center(pane.scrollLeft, pane.clientWidth)
  const y = center(pane.scrollTop, pane.clientHeight)
  scale = Math.max(.01, Math.min(16, next))
  photo.style.width = photo.naturalWidth * scale + 'px'
  pane.scrollTo(x * scale - pane.clientWidth / 2, y * scale - pane.clientHeight / 2)
  label.textContent = Math.round(scale * 100) + '%'
}
function fit() {
  zoom(Math.min(pane.clientWidth / photo.naturalWidth, pane.clientHeight / photo.naturalHeight))
}
for (const shot of document.querySelectorAll('.shot')) {
  shot.onclick = () => {
    const image = shot.querySelector('img')
    dialog.querySelector('b').textContent = photo.alt = image.alt
    dialog.querySelector('a').href = image.src
    label.textContent = 'Loading…'
    photo.onload = () => { zoom(1); pane.scrollTo(0, 0) }
    photo.onerror = () => { label.textContent = 'Unavailable' }
    dialog.showModal()
    photo.src = image.src
  }
}
dialog.querySelector('.fit').onclick = fit
dialog.querySelector('.actual').onclick = () => zoom(1)
dialog.querySelector('.plus').onclick = () => zoom(scale * 1.5)
dialog.querySelector('.minus').onclick = () => zoom(scale / 1.5)
dialog.querySelector('.close').onclick = () => dialog.close()
dialog.onclose = () => photo.removeAttribute('src')
pane.onpointerdown = e => {
  if (e.pointerType !== 'mouse') return
  pane.setPointerCapture(e.pointerId)
  const x = e.clientX + pane.scrollLeft, y = e.clientY + pane.scrollTop
  pane.onpointermove = ev => pane.scrollTo(x - ev.clientX, y - ev.clientY)
}
pane.onlostpointercapture = () => pane.onpointermove = null
