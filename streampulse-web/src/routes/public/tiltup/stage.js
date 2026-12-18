// Stage sample. All event handlers belong to this instance except visibilitychange.
export function mountStage(root) {
  const $ = (q, el = root) => el.querySelector(q)
  const all = (q, el = root) => [...el.querySelectorAll(q)]
  const desk = $('#sample.desk')
  if (!desk || !window.HTMLCanvasElement) return

  const VIDEO = '/samples/tiltup/media/sample-1080.mp4'
  const END = 8
  const result = $('#result'),
    source = $('#source'),
    box = $('#cropBox'),
    cam = $('#camBox')
  const picker = $('.fill-picker'),
    explain = $('#explain'),
    note = $('#note')
  const dialog = $('dialog.review'),
    big = dialog && $('.review__canvas', dialog)

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))

  // The words for each fill come from the static HTML, so there is one copy.
  const words = {},
    labels = {}
  for (const s of all('[data-fill]', explain))
    words[s.dataset.fill] = s.textContent
  for (const img of all('.still[data-fill]', result))
    labels[img.dataset.fill] = img.alt
  const sourceLabel = $('.still', source).alt

  const checked = () => $('input[name="fill"]:checked', picker)
  const data = { mode: (checked() || {}).value || 'camera', pan: 73, split: 42 }
  let time = 1.67,
    playing = false,
    ready = false,
    raf = 0,
    last = 0,
    video = null,
    live = false

  // ---- Canvases ----
  const canvas = (w, h, cls) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    if (cls) c.className = cls
    return c
  }
  const tall = canvas(540, 960, 'live'),
    wide = canvas(1280, 720, 'live'),
    face = canvas(348, 258),
    low = canvas(80, 142)
  tall.setAttribute('role', 'img')
  wide.setAttribute('role', 'img')
  wide.setAttribute('aria-label', sourceLabel)
  const poster = new Image()
  poster.decoding = 'async'
  // The portrait enlarges the small camera inset. Keep its source at native resolution.
  poster.src = '/samples/tiltup/stills/scene-1920.webp'

  const rect = (mode) => {
    const h = mode === 'camera' ? 1 - data.split / 100 : 1
    const w = 81 / 256 / h
    return [((1 - w) * data.pan) / 100, w]
  }
  // Source rectangles are in 1920 x 1080 sample space.
  const frame = (ctx, img, sx, sy, sw, sh, x, y, w, h) => {
    const k = (img.videoWidth || img.naturalWidth) / 1920
    ctx.drawImage(img, sx * k, sy * k, sw * k, sh * k, x, y, w, h)
  }
  function render(cv, img, mode) {
    const c = cv.getContext('2d'),
      W = cv.width,
      H = cv.height
    const top = mode === 'camera' ? Math.round((H * data.split) / 100) : 0
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    if (mode === 'whole') {
      frame(low.getContext('2d'), img, 656, 0, 608, 1080, 0, 0, 80, 142)
      c.save()
      if ('filter' in c) c.filter = 'blur(' + W * 0.055 + 'px) brightness(.65)'
      c.drawImage(low, -W * 0.12, -H * 0.12, W * 1.24, H * 1.24)
      c.restore()
      if (!('filter' in c)) {
        c.fillStyle = '#00000059'
        c.fillRect(0, 0, W, H)
      }
      const h = (W * 9) / 16
      c.drawImage(img, 0, (H - h) / 2, W, h)
    } else {
      const [x, w] = rect(mode)
      frame(c, img, x * 1920, 0, w * 1920, 1080, 0, top, W, H - top)
      if (top) {
        const sw = Math.min(348, (258 * W) / top),
          sh = (sw * top) / W
        frame(c, img, 292 - sw / 2, 873 - sh / 2, sw, sh, 0, 0, W, top)
        c.fillStyle = '#0f0c17'
        c.fillRect(0, top - 1, W, 3)
      }
    }
  }
  function draw() {
    const img = ready && video && video.readyState >= 2 ? video : poster
    if (!img.videoWidth && !img.naturalWidth) return
    wide.getContext('2d').drawImage(img, 0, 0, 1280, 720)
    frame(face.getContext('2d'), img, 112, 737, 361, 272, 0, 0, 348, 258)
    render(tall, img, data.mode)
    if (big && dialog.open) big.getContext('2d').drawImage(tall, 0, 0)
  }

  // ---- Time, play, scrub ----
  const clock = (t) => {
    const n = Math.round(t * 10)
    return '0:' + String(Math.floor(n / 10)).padStart(2, '0') + '.' + (n % 10)
  }
  function refreshTime() {
    const ended = !playing && time >= END - 0.04
    for (const el of all('.time')) el.textContent = clock(time)
    for (const el of all('.seek')) {
      el.value = time
      el.style.setProperty('--progress', (time / END) * 100 + '%')
      el.setAttribute('aria-valuetext', clock(time) + ' of ' + clock(END))
    }
    for (const b of all('.play')) {
      b.setAttribute(
        'aria-label',
        playing ? 'Pause sample' : ended ? 'Replay sample' : 'Play sample',
      )
      $('use', b).setAttribute(
        'href',
        playing ? '#i-pause' : ended ? '#i-replay' : '#i-play',
      )
    }
  }
  function getVideo() {
    if (video) return video
    video = document.createElement('video')
    video.muted = true
    video.defaultMuted = true
    video.playsInline = true
    video.setAttribute('playsinline', '')
    video.setAttribute('aria-hidden', 'true')
    video.preload = 'auto'
    video.className = 'feed'
    video.tabIndex = -1
    video.addEventListener('loadedmetadata', () => {
      video.currentTime = Math.min(time, END - 0.001)
    })
    video.addEventListener('seeked', () => {
      ready = true
      draw()
    })
    video.addEventListener('waiting', () => {
      if (playing) busy(true)
    })
    video.addEventListener('playing', () => busy(false))
    video.addEventListener('ended', () => {
      time = END
      stop()
      draw()
    })
    video.addEventListener('error', fail)
    video.src = VIDEO
    source.append(video)
    return video
  }
  function go(t) {
    time = clamp(t, 0, END)
    const v = getVideo()
    if (v.readyState >= 1) v.currentTime = Math.min(time, END - 0.001)
    refreshTime()
  }
  function busy(pending) {
    for (const el of all('.play')) el.setAttribute('aria-busy', String(pending))
  }
  function stop() {
    playing = false
    busy(false)
    if (video) video.pause()
    cancelAnimationFrame(raf)
    refreshTime()
  }
  function tick(t) {
    if (!playing) return
    if (video.currentTime >= END - 0.012) {
      time = END
      stop()
      draw()
      return
    }
    if (t - last > 29 && !video.seeking) {
      last = t
      time = video.currentTime
      ready = video.readyState >= 2
      draw()
      refreshTime()
    }
    raf = requestAnimationFrame(tick)
  }
  let noteTimer = 0
  function say(text) {
    clearTimeout(noteTimer)
    note.textContent = text
    noteTimer = setTimeout(() => {
      note.textContent = ''
    }, 4500)
  }
  function fail() {
    stop()
    ready = false
    draw()
    say('Playback is unavailable. You can still try the layouts.')
  }
  function toggle() {
    if (playing) return stop()
    const v = getVideo()
    if (time >= END - 0.04) time = 0
    if (v.readyState >= 1 && Math.abs(v.currentTime - time) > 0.05)
      v.currentTime = time
    playing = true
    busy(v.readyState < 3)
    refreshTime()
    v.play()
      .then(() => {
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(tick)
      })
      .catch((e) => {
        if (e.name !== 'AbortError') fail()
      })
  }

  // ---- Fill and crop frame ----
  function sync() {
    const mode = data.mode,
      camera = mode === 'camera',
      whole = mode === 'whole'
    const [x, w] = rect(mode)
    box.style.left = x * 100 + '%'
    box.style.width = w * 100 + '%'
    box.hidden = whole
    cam.hidden = !camera
    box.setAttribute('aria-label', camera ? 'Game position' : 'Crop position')
    box.setAttribute('aria-valuenow', data.pan)
    box.setAttribute('aria-valuetext', data.pan + '% from the left')
    tall.setAttribute('aria-label', labels[mode] || '')
    if (live) explain.textContent = words[mode] || ''
    const hint = $('.drag-hint')
    if (hint) hint.textContent = whole ? 'Full frame in view' : 'Drag to frame'
    draw()
  }
  function setMode(mode) {
    if (mode in words) {
      data.mode = mode
      sync()
    }
  }
  function setPan(p) {
    data.pan = Math.round(clamp(p, 0, 100))
    sync()
  }

  picker.addEventListener('change', (e) => {
    if (e.target.name === 'fill') setMode(e.target.value)
  })

  box.addEventListener('keydown', (e) => {
    const step = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
      PageUp: 10,
      PageDown: -10,
    }[e.key]
    const next =
      step !== undefined
        ? data.pan + step
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? 100
            : undefined
    if (next === undefined) return
    e.preventDefault()
    setPan(next)
  })
  let drag = null
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return
    box.setPointerCapture(e.pointerId)
    drag = { pointer: e.pointerId, x: e.clientX, start: data.pan }
    box.focus({ preventScroll: true })
  })
  box.addEventListener('pointermove', (e) => {
    if (drag?.pointer !== e.pointerId) return
    const room = source.clientWidth - box.offsetWidth
    if (room > 0) setPan(drag.start + (100 * (e.clientX - drag.x)) / room)
  })
  const endDrag = (e) => {
    if (drag?.pointer === e.pointerId) drag = null
  }
  box.addEventListener('lostpointercapture', endDrag)
  box.addEventListener('pointercancel', endDrag)

  for (const b of all('.play')) b.addEventListener('click', toggle)
  for (const el of all('.seek')) {
    el.addEventListener('input', () => {
      const target = el.valueAsNumber
      stop()
      go(target)
    })
    el.addEventListener('keydown', (e) => {
      const step = {
        ArrowRight: 0.25,
        ArrowUp: 0.25,
        ArrowLeft: -0.25,
        ArrowDown: -0.25,
        PageUp: 1,
        PageDown: -1,
      }[e.key]
      const next =
        step !== undefined
          ? time + step
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? END
              : undefined
      if (next === undefined) return
      e.preventDefault()
      stop()
      go(next)
    })
  }

  // Enlarged result.
  const zoom = $('.zoom', result)
  if (dialog && big && dialog.showModal) {
    zoom.hidden = false
    zoom.addEventListener('click', () => {
      stop()
      $('#review-title').textContent =
        'Sample result · ' + checked().closest('label').textContent.trim()
      dialog.showModal()
      draw()
    })
    $('.review__close', dialog).addEventListener('click', () => dialog.close())
    dialog.addEventListener('close', () => {
      stop()
      zoom.focus()
    })
    for (const t of all('.transport', dialog)) t.hidden = false
  }

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting && playing) stop()
        })
  observer?.observe(desk)
  const hide = () => {
    if (document.hidden) stop()
  }
  document.addEventListener('visibilitychange', hide)

  // ---- Go live once the poster is decoded ----
  function goLive() {
    if (live) return
    live = true
    result.prepend(tall)
    source.prepend(wide)
    cam.style.background = 'none'
    cam.append(face)
    result.closest('.output').classList.add('is-live')
    $('.still', source).hidden = true
    explain.setAttribute('aria-live', 'polite')
    box.setAttribute('role', 'slider')
    box.tabIndex = 0
    box.removeAttribute('aria-hidden')
    box.setAttribute('aria-valuemin', '0')
    box.setAttribute('aria-valuemax', '100')
    box.setAttribute('aria-controls', 'result')
    const hint = $('.drag-hint')
    if (hint) hint.hidden = false
    $('.mini.transport').hidden = false
    sync()
    refreshTime()
  }
  poster.addEventListener('load', goLive)
  if (poster.complete && poster.naturalWidth) goLive()
  return () => {
    stop()
    clearTimeout(noteTimer)
    observer?.disconnect()
    document.removeEventListener('visibilitychange', hide)
    poster.removeEventListener('load', goLive)
    if (video) {
      video.removeEventListener('error', fail)
      video.removeAttribute('src')
      video.load()
    }
  }
}
