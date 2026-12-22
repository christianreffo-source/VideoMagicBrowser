// Modulo di contatto pubblico: invia la richiesta al gestionale (api.php).
;(function () {
  var form = document.getElementById('modulo')
  var errore = document.getElementById('errore')
  var gettone = ''

  function leggiInfo() {
    return fetch('api.php?azione=infoModulo', { cache: 'no-store' })
      .then(function (r) { return r.json() })
      .then(function (info) {
        gettone = info.gettone || ''
        return info
      })
  }

  leggiInfo()
    .then(function (info) {
      if (info.privacy) {
        var span = document.getElementById('privacy')
        span.textContent = ' (vedi '
        var a = document.createElement('a')
        a.href = info.privacy
        a.target = '_blank'
        a.rel = 'noopener'
        a.textContent = "l'informativa privacy"
        span.appendChild(a)
        span.appendChild(document.createTextNode(')'))
      }
      if (info.associazione) document.title = 'Richiedi informazioni – ' + info.associazione
    })
    .catch(function () {})

  form.addEventListener('submit', function (e) {
    e.preventDefault()
    errore.textContent = ''
    var d = new FormData(form)
    if (!d.get('corso')) return (errore.textContent = 'Scegli il corso che ti interessa.')
    if (!String(d.get('nome') || '').trim()) return (errore.textContent = 'Scrivi il tuo nome.')
    if (String(d.get('telefono') || '').replace(/\D/g, '').length < 8) return (errore.textContent = 'Scrivi un numero di cellulare valido.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.get('email') || ''))) return (errore.textContent = "Scrivi un indirizzo email valido.")
    if (!form.consenso.checked) return (errore.textContent = 'Serve il consenso al trattamento dei dati.')
    var bottone = form.querySelector('button')
    bottone.disabled = true
    bottone.textContent = 'Invio…'
    fetch('api.php?azione=contatto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Gestionale': '1' },
      body: JSON.stringify({
        corso: d.get('corso'),
        nome: d.get('nome'),
        cognome: d.get('cognome'),
        telefono: d.get('telefono'),
        email: d.get('email'),
        messaggio: d.get('messaggio'),
        sito: d.get('sito'),
        consenso: form.consenso.checked,
        gettone: gettone,
      }),
    })
      .then(function (r) {
        return r.json().then(function (j) {
          if (j.nuovoGettone) leggiInfo().catch(function () {})
          if (!r.ok) throw new Error(j.errore || 'Errore')
        })
      })
      .then(function () {
        form.hidden = true
        document.getElementById('grazie').hidden = false
        if (window.parent !== window) window.parent.postMessage({ tipo: 'gestionale-modulo-inviato' }, '*')
      })
      .catch(function (err) {
        errore.textContent = (err && err.message) || 'Invio non riuscito: riprova tra poco.'
        bottone.disabled = false
        bottone.textContent = 'Invia richiesta'
      })
  })
})()
