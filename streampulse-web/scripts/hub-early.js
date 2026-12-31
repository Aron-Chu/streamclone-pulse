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
