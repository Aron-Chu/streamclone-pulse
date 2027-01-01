/*
 * The Hub document's first script (scripts/prerender.mjs writes it to assets/). It asks for the live numbers while the
 * page's code still downloads; src/lib/hubEarlyFetch.ts takes the answer over, or ends the request when it is not the
 * one the page needs. tests/hubEarlyScript.test.ts holds the two to the same address.
 */
(function () {
  var script = document.currentScript
  var api = script && script.getAttribute('data-api')
  if (!api || !window.fetch || !window.AbortController || !window.URLSearchParams) return
  if (!/^\/analytics\/*$/.test(location.pathname)) return
  var query = new URLSearchParams(location.search)
  var asked = query.get('window') || query.get('activityWindow')
  var range = ['30m', '24h', '7d', '1m', '3m', '1y'].indexOf(asked) < 0 ? '24h' : asked
  var control = new AbortController()
  var early = { url: api + '/v1/public/hub?activityWindow=' + range, receivedAt: 0, abort: function () { control.abort() } }
  early.response = fetch(early.url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: control.signal })
    .then(function (response) {
      early.receivedAt = Date.now()
      // read at once, so a full buffer never holds the download back until the page's code runs
      early.text = response.text()
      early.text.catch(function () {})
      return response
    })
  early.response.catch(function () {})
  window.__spHubEarly = early
})()

/*
 * The Hub's buttons are on screen before the page's code runs, and React draws them anew when it takes over, so a press
 * in between did nothing. The last one is kept here and passed to the same button once React has drawn it.
 */
;(function () {
  if (!document.addEventListener || !window.MutationObserver || !/^\/analytics\/*$/.test(location.pathname)) return
  var kept, watch, giveUp
  // React marks every element it draws with a key of its own
  function live(el) { return Object.keys(el).some(function (key) { return key.indexOf('__react') === 0 }) }
  function name(button) {
    return [button.className, button.getAttribute('data-hub-window'), button.getAttribute('data-sort'), button.getAttribute('aria-label'), button.textContent].join('|')
  }
  function stop() {
    document.removeEventListener('click', press, true)
    clearTimeout(giveUp)
    if (watch) watch.disconnect()
  }
  function pass() {
    var drawn = [].filter.call(document.querySelectorAll('#root button'), live)
    var same = drawn.filter(function (button) { return name(button) === kept })[0]
    if (same) { stop(); same.click() } else if (drawn.length && !giveUp) giveUp = setTimeout(stop, 3000)
  }
  function press(event) {
    var button = event.target.closest && event.target.closest('#root button')
    // a submit or a menu works, or is kept, without this
    if (!button || button.type === 'submit' || button.hasAttribute('popovertarget')) return
    if (live(button)) { stop(); return }
    kept = name(button)
    if (button.hasAttribute('data-hub-window')) {
      [].forEach.call(button.parentNode.querySelectorAll('[data-hub-window]'), function (each) { each.setAttribute('aria-pressed', String(each === button)) })
    }
    if (watch) return
    watch = new MutationObserver(pass)
    watch.observe(document.documentElement, { childList: true, subtree: true })
  }
  document.addEventListener('click', press, true)
})()
