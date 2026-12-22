// Importazione da Excel / CSV: riconosce da solo le colonne dalle intestazioni.
// Supporta sia "una riga per esame" (Allievo | Data | Grado…) sia
// "una riga per allievo" con una colonna per ogni cintura e la data dentro.
import { CINTURA_BIANCA, Dati, Esame, PRIMO_DUAN, Socio, nuovoId, prossimoNumero, toISO } from './lib'

export type Campo =
  | 'ignora'
  | 'cognome'
  | 'nome'
  | 'nominativo'
  | 'dataNascita'
  | 'luogoNascita'
  | 'codiceFiscale'
  | 'indirizzo'
  | 'email'
  | 'telefono'
  | 'tessera'
  | 'numeroIscrizione'
  | 'dataAmmissione'
  | 'dataCessazione'
  | 'attivo'
  | 'disciplina'
  | 'tutore'
  | 'scadenzaCertificato'
  | 'note'
  | 'dataEsame'
  | 'grado'
  | 'esito'
  | 'esaminatore'
  | 'cap'
  | 'citta'
  | 'provincia'
  | 'qualifica'
  | 'tesseraEnte'
  | 'gradoVerde'
  | 'gradoGiallo'
  | 'stageArmi'
  | 'colonnaGrado' // intestazione = grado, cella = data dell'esame

export const ETICHETTE_CAMPI: Record<Campo, string> = {
  ignora: '— non importare —',
  cognome: 'Cognome',
  nome: 'Nome',
  nominativo: 'Cognome e nome (insieme)',
  dataNascita: 'Data di nascita',
  luogoNascita: 'Luogo di nascita',
  codiceFiscale: 'Codice fiscale',
  indirizzo: 'Residenza / indirizzo',
  email: 'Email',
  telefono: 'Telefono',
  tessera: 'N. tessera',
  numeroIscrizione: 'N. iscrizione libro soci',
  dataAmmissione: 'Data iscrizione / ammissione',
  dataCessazione: 'Data cessazione',
  attivo: 'Attivo (sì/no)',
  disciplina: 'Disciplina',
  tutore: 'Genitore / tutore',
  scadenzaCertificato: 'Scadenza certificato medico',
  note: 'Note',
  dataEsame: 'Data esame',
  grado: 'Grado / cintura ottenuta',
  esito: 'Esito esame',
  esaminatore: 'Esaminatore',
  cap: 'CAP',
  citta: 'Città',
  provincia: 'Provincia',
  qualifica: 'Qualifica (ATSO / DIR / TEC)',
  tesseraEnte: 'Tessera ente di promozione',
  gradoVerde: 'Livello attuale Ji verde',
  gradoGiallo: 'Livello attuale Ji giallo',
  stageArmi: 'Stage di armi (X)',
  colonnaGrado: 'Data esame di questo grado',
}

// Sinonimi già normalizzati (minuscole, senza accenti né punteggiatura).
const SINONIMI: [Campo, string[]][] = [
  ['nominativo', ['nominativo', 'allievo', 'allieva', 'atleta', 'socio', 'iscritto', 'nome e cognome', 'cognome e nome', 'nome cognome', 'cognome nome']],
  ['cognome', ['cognome', 'surname']],
  ['nome', ['nome', 'name']],
  ['dataNascita', ['data di nascita', 'data nascita', 'nato il', 'nata il', 'nascita', 'dn']],
  ['luogoNascita', ['luogo di nascita', 'luogo nascita', 'nato a', 'nata a', 'comune di nascita']],
  ['codiceFiscale', ['codice fiscale', 'cod fiscale', 'cf', 'c f']],
  ['indirizzo', ['indirizzo', 'residenza', 'residente a', 'via']],
  ['email', ['email', 'e mail', 'mail', 'posta elettronica']],
  ['telefono', ['telefono', 'cellulare', 'cell', 'tel', 'recapito']],
  ['tesseraEnte', ['tessera ente promozione', 'tessera ente di promozione']],
  ['tessera', ['tessera', 'n tessera', 'numero tessera', 'tesserino', 'n° passaporto', 'n passaporto', 'passaporto']],
  ['cap', ['cap']],
  ['citta', ['citta', 'comune']],
  ['provincia', ['prov', 'provincia']],
  ['qualifica', ['qualifica']],
  ['gradoVerde', ['grado verde']],
  ['gradoGiallo', ['grado giallo']],
  ['stageArmi', ['1 gun', '2 gun', '1 dao', '2 dao', '1 shuan je gun', '2 shuan je gun']],
  ['numeroIscrizione', ['n iscrizione', 'numero iscrizione', 'matricola', 'n socio', 'numero socio', 'n libro soci']],
  ['dataAmmissione', ['data iscrizione', 'data ammissione', 'ammissione', 'iscritto dal', 'data tesseramento', 'data associazione', 'data inizio', 'iscrizione']],
  ['dataCessazione', ['data cessazione', 'cessazione', 'dimissioni', 'data uscita']],
  ['attivo', ['attivo', 'attiva', 'stato', 'frequenta']],
  ['disciplina', ['disciplina', 'arte marziale', 'stile', 'sport', 'specialita']],
  ['tutore', ['genitore', 'tutore', 'genitore tutore', 'esercente la responsabilita genitoriale']],
  ['scadenzaCertificato', ['scadenza certificato', 'scad certificato', 'certificato medico', 'certificato']],
  ['dataEsame', ['data esame', 'data passaggio', 'data del passaggio', 'data']],
  ['grado', ['grado conseguito', 'cintura conseguita', 'grado ottenuto', 'cintura ottenuta', 'grado', 'cintura', 'esame']],
  ['esito', ['esito', 'risultato', 'promosso']],
  ['esaminatore', ['esaminatore', 'commissione', 'commissario', 'maestro']],
  ['note', ['note', 'annotazioni', 'osservazioni']],
]

const PAROLE_GRADO = /\b(cintura|kyu|dan|ji|giallo|bianca|gialla|arancio|arancione|verde|blu|azzurra|viola|marrone|nera|rossa|grigia|grado)\b|\d\s*(°|o|º)?\s*(kyu|dan|ji)/

export const normalizza = (t: unknown) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9°]+/g, ' ')
    .trim()

export type Cella = string | number | boolean | Date | null | undefined
export type Foglio = { nome: string; righe: Cella[][] }

// ---------- Lettura del file ----------

export const leggiFile = async (file: File): Promise<Foglio[]> => {
  if (/\.(csv|txt)$/i.test(file.name)) {
    return [{ nome: file.name, righe: leggiCSV(await file.text()) }]
  }
  if (/\.xls$/i.test(file.name)) {
    throw new Error('Il formato .xls (Excel 97-2003) non è supportato: da Excel usa "Salva con nome" → "Cartella di lavoro Excel (.xlsx)"')
  }
  const { default: leggiExcel } = await import('read-excel-file/browser')
  const fogli = await leggiExcel(file)
  return fogli.map((f) => ({ nome: f.sheet, righe: f.data as Cella[][] }))
}

const leggiCSV = (testo: string): Cella[][] => {
  testo = testo.replace(/^\uFEFF/, '')
  const primaRiga = testo.split(/\r?\n/, 1)[0] ?? ''
  const sep = [';', ',', '\t'].reduce((a, b) => (primaRiga.split(b).length > primaRiga.split(a).length ? b : a))
  const righe: Cella[][] = []
  let riga: string[] = []
  let cella = ''
  let virgolette = false
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i]
    if (virgolette) {
      if (c === '"' && testo[i + 1] === '"') {
        cella += '"'
        i++
      } else if (c === '"') virgolette = false
      else cella += c
    } else if (c === '"') virgolette = true
    else if (c === sep) {
      riga.push(cella)
      cella = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && testo[i + 1] === '\n') i++
      riga.push(cella)
      righe.push(riga)
      riga = []
      cella = ''
    } else cella += c
  }
  if (cella || riga.length) {
    riga.push(cella)
    righe.push(riga)
  }
  return righe
}

// ---------- Riconoscimento colonne ----------

// La riga di intestazione è la prima con almeno due celle di testo non numerico.
export const trovaIntestazione = (righe: Cella[][]) => {
  // Se c'è una riga con "Cognome" è quella, anche sotto titoli e legende.
  const conCognome = righe.slice(0, 30).findIndex((r) => r.some((c) => ['cognome', 'nominativo', 'cognome e nome'].includes(normalizza(c))))
  if (conCognome >= 0) return conCognome
  for (let i = 0; i < Math.min(righe.length, 20); i++) {
    const testi = (righe[i] ?? []).filter((c) => typeof c === 'string' && c.trim() && !/^\d+([.,]\d+)?$/.test(c.trim()))
    if (testi.length >= 2) return i
  }
  return 0
}

export const indovinaCampo = (intestazione: string, valori: Cella[]): Campo => {
  const h = normalizza(intestazione)
  if (!h) return 'ignora'
  if (h.includes('previsione') || h.includes('stage estiv')) return 'ignora'
  if (/^(data |date )?esame .*(\bji\b|cintura)/.test(h)) return 'colonnaGrado'
  for (const [campo, sin] of SINONIMI) if (sin.includes(h)) return campo
  // Colonna che ha come titolo un grado e contiene date → formato "una colonna per cintura".
  const date = valori.filter((v) => v != null && v !== '' && leggiData(v)).length
  const pieni = valori.filter((v) => v != null && v !== '').length
  if (PAROLE_GRADO.test(h) && pieni > 0 && date / pieni > 0.6) return 'colonnaGrado'
  for (const [campo, sin] of SINONIMI) {
    if (sin.some((s) => s.length > 3 && (` ${h} `.includes(` ${s} `) || h.startsWith(s)))) return campo
  }
  return 'ignora'
}

// Mappa intestazione normalizzata → campo, per tutti i fogli scelti.
export type Mappa = Record<string, Campo>

export const mappaAutomatica = (fogli: Foglio[]): { mappa: Mappa; titoli: Record<string, string> } => {
  const mappa: Mappa = {}
  const titoli: Record<string, string> = {}
  for (const f of fogli) {
    const r = trovaIntestazione(f.righe)
    const intest = f.righe[r] ?? []
    // Ogni campo una volta sola per foglio (fogli diversi possono chiamarlo in modo diverso).
    const usati = new Set(intest.map((t) => mappa[normalizza(t)]).filter(Boolean))
    intest.forEach((t, col) => {
      const chiave = normalizza(t)
      if (!chiave || chiave in mappa) return
      const valori = f.righe.slice(r + 1, r + 60).map((riga) => riga[col])
      let campo = indovinaCampo(String(t), valori)
      // Un campo "semplice" va assegnato una volta sola (tranne le colonne-grado).
      if (campo !== 'colonnaGrado' && campo !== 'stageArmi' && campo !== 'ignora' && usati.has(campo)) campo = 'ignora'
      mappa[chiave] = campo
      titoli[chiave] = String(t).trim()
      usati.add(campo)
    })
  }
  return { mappa, titoli }
}

// ---------- Conversione valori ----------

export const leggiData = (v: Cella): string | null => {
  if (v == null || v === '') return null
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null
    // read-excel-file restituisce le date di Excel a mezzanotte UTC.
    return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`
  }
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) {
      // numero seriale di Excel
      const d = new Date(Date.UTC(1899, 11, 30) + v * 86_400_000)
      return leggiData(d)
    }
    if (v >= 1950 && v <= 2100) return `${v}-01-01` // solo l'anno
    return null
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return componi(+m[1]!, +m[2]!, +m[3]!)
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/)
  if (m) {
    let a = +m[3]!
    if (a < 100) a += a > 40 ? 1900 : 2000
    return componi(a, +m[2]!, +m[1]!)
  }
  m = s.match(/^(\d{1,2})[-/.](\d{4})$/) // mese/anno
  if (m) return componi(+m[2]!, +m[1]!, 1)
  m = s.match(/^(\d{4})$/)
  if (m && +m[1]! >= 1950 && +m[1]! <= 2100) return `${m[1]}-01-01`
  return null
}

const componi = (a: number, m: number, g: number) => {
  if (m < 1 || m > 12 || g < 1 || g > 31) return null
  const d = new Date(a, m - 1, g)
  return d.getMonth() === m - 1 ? toISO(d) : null
}

const testo = (v: Cella) => (v == null ? '' : v instanceof Date ? (leggiData(v) ?? '') : String(v).trim())

const siNo = (v: Cella): boolean | null => {
  if (typeof v === 'boolean') return v
  const t = normalizza(v)
  if (!t) return null
  if (/^(si|s|x|yes|y|1|vero|true|attivo|attiva|ok|superato|promosso|promossa)$/.test(t)) return true
  if (/^(no|n|0|falso|false|non attivo|non attiva|cessato|cessata|ritirato|ritirata|non superato|bocciato|bocciata|respinto|respinta)$/.test(t)) return false
  return null
}

// Riporta i gradi scritti nel file ("5JI", "2jiG", "CB", "CG", "2 DUAN") alla forma del gestionale.
export const titoloGrado = (t: string, gruppo?: 'junior' | 'adulti') => {
  const pulito = t.trim().replace(/\s+/g, ' ')
  const n = normalizza(pulito)
  const ji = n.match(/(\d)\s*°?\s*ji/) ?? n.match(/\bji\s*(\d)/)
  if (ji) {
    if (/verd/.test(n)) return `${ji[1]}° Ji verde`
    const giallo = /giall|ji\s*g\b|\dg\b/.test(n) || gruppo === 'junior'
    if (giallo && ji[1] === '4') return 'Cintura gialla'
    return `${ji[1]}° Ji${giallo ? ' giallo' : ''}`
  }
  const duan = n.match(/(\d)\s*°?\s*(duan|dan)\b/)
  if (duan) return duan[1] === '1' ? PRIMO_DUAN : `${duan[1]}° Duan`
  if (n === 'cb' || n === 'cintura bianca') return CINTURA_BIANCA
  if (n === 'c' || n === 'cg' || /cint\w* g(ialla)?\b/.test(n)) return 'Cintura gialla'
  if (/\bnera\b/.test(n)) return gruppo === 'adulti' ? PRIMO_DUAN : 'Cintura nera'
  return pulito.replace(/^./, (c) => c.toUpperCase())
}

// "333… P", "333… M 334… P": M = mamma, P = papà.
export const leggiTelefoni = (t: string): { numero: string; di: string }[] =>
  [...t.matchAll(/(\+?\d[\d ./-]{5,}\d)\s*([MP])?(?![\p{L}\d])/giu)].map((m) => ({
    numero: m[1]!.replace(/[ ./-]/g, ''),
    di: m[2]?.toUpperCase() === 'M' ? 'mamma' : m[2]?.toUpperCase() === 'P' ? 'papà' : '',
  }))

const gruppoDelFoglio = (nome: string) => (/junior|bambin|ragazz|kids|piccol/i.test(nome) ? 'junior' : /adult|senior/i.test(nome) ? 'adulti' : undefined)

// ---------- Applicazione ----------

export type Riepilogo = {
  sociNuovi: number
  sociAggiornati: number
  esamiNuovi: number
  esamiDoppi: number
  righeScartate: { foglio: string; riga: number; motivo: string }[]
}

const chiaveNome = (cognome: string, nome: string) => normalizza(`${cognome} ${nome}`)

export const applicaImportazione = (dati: Dati, fogli: Foglio[], mappa: Mappa): { dati: Dati; riepilogo: Riepilogo } => {
  const soci = dati.soci.map((s) => ({ ...s }))
  const esami = [...dati.esami]
  const riepilogo: Riepilogo = { sociNuovi: 0, sociAggiornati: 0, esamiNuovi: 0, esamiDoppi: 0, righeScartate: [] }
  const aggiornati = new Set<string>()

  const perCF = new Map(soci.filter((s) => s.codiceFiscale).map((s) => [s.codiceFiscale!.toUpperCase(), s]))
  const perNome = new Map<string, Socio>()
  for (const s of soci) {
    perNome.set(chiaveNome(s.cognome, s.nome), s)
    perNome.set(chiaveNome(s.nome, s.cognome), s)
  }
  const esamiVisti = new Set(esami.map((e) => `${e.socioId}|${e.data}|${normalizza(e.grado)}`))
  let numero = prossimoNumero(soci)
  const creati = new Set<Socio>()
  const stato = new Map<Socio, boolean>() // attivo in almeno un foglio

  // Prima gli adulti: per chi è passato da junior valgono i dati più recenti.
  const ordinati = [...fogli].sort((a, b) => Number(gruppoDelFoglio(a.nome) === 'junior') - Number(gruppoDelFoglio(b.nome) === 'junior'))
  for (const f of ordinati) {
    const r0 = trovaIntestazione(f.righe)
    const colonne = (f.righe[r0] ?? []).map((t) => ({ campo: mappa[normalizza(t)] ?? 'ignora', titolo: String(t ?? '') }))

    const gruppoFoglio = gruppoDelFoglio(f.nome)
    // Titoli ripetuti nei junior: la prima serie di Ji è verde, la seconda gialla.
    const visti = new Map<string, number>()
    const gradiTitolo = colonne.map(({ campo, titolo }) => {
      if (campo !== 'colonnaGrado') return ''
      const t = normalizza(titolo).replace(/^(data |date )?(esame )?/, '')
      const volta = (visti.get(t) ?? 0) + 1
      visti.set(t, volta)
      const ripetuto = colonne.filter((c) => normalizza(c.titolo).replace(/^(data |date )?(esame )?/, '') === t).length > 1
      return titoloGrado(ripetuto && volta === 1 ? `${t} verde` : t, gruppoFoglio)
    })
    f.righe.slice(r0 + 1).forEach((riga, i) => {
      const numeroRiga = r0 + i + 2
      if (!riga.some((c) => testo(c))) return // riga vuota
      const v: Partial<Record<Campo, Cella>> = {}
      const gradiColonna: { grado: string; data: string }[] = []
      const armi: string[] = []
      colonne.forEach(({ campo, titolo }, col) => {
        const cella = riga[col]
        if (campo === 'ignora' || cella == null || cella === '') return
        if (campo === 'colonnaGrado') {
          const data = leggiData(cella)
          if (data) gradiColonna.push({ grado: gradiTitolo[col]!, data })
        } else if (campo === 'stageArmi') {
          if (testo(cella) && siNo(cella) !== false) armi.push(titolo.replace(/\s+/g, ' ').trim())
        } else if (v[campo] == null) v[campo] = cella
      })

      let cognome = testo(v.cognome)
      let nome = testo(v.nome)
      if ((!cognome || !nome) && v.nominativo) {
        // "Rossi Mario": l'ultima parola è il nome (gestisce cognomi doppi come "De Luca Anna").
        const parti = testo(v.nominativo).split(/\s+/)
        nome = nome || (parti.length > 1 ? parti.pop()! : '')
        cognome = cognome || parti.join(' ')
      }
      const cf = testo(v.codiceFiscale).toUpperCase().replace(/\s/g, '')
      // Righe vuote con solo formule (età, contatori): si saltano in silenzio.
      if (!cognome && !nome && !cf && !testo(v.dataNascita) && !testo(v.email) && !testo(v.telefono)) return
      if (!cognome && !cf) {
        riepilogo.righeScartate.push({ foglio: f.nome, riga: numeroRiga, motivo: 'manca il nome dell\'allievo' })
        return
      }

      let socio = (cf && perCF.get(cf)) || perNome.get(chiaveNome(cognome, nome)) || null
      if (!socio && nome) {
        // Forse il nominativo era "Mario Rossi": prova l'ordine inverso.
        socio = perNome.get(chiaveNome(nome, cognome)) ?? null
      }
      const nuovo = !socio
      if (!socio) {
        socio = {
          id: nuovoId(),
          nome: capitalizza(nome),
          cognome: capitalizza(cognome),
          email: '',
          telefono: '',
          tessera: '',
          tipoCertificato: 'non_agonistico',
          scadenzaCertificato: '',
          scadenzaQuota: '',
          note: '',
          qualifica: 'ordinario',
        }
        soci.push(socio)
        creati.add(socio)
        perNome.set(chiaveNome(socio.cognome, socio.nome), socio)
        riepilogo.sociNuovi++
      }

      // Riempie solo i campi vuoti: non sovrascrive quello che hai già inserito a mano.
      const prima = JSON.stringify(socio)
      const metti = <K extends keyof Socio>(k: K, val: Socio[K] | null | undefined) => {
        if (val != null && val !== '' && (socio![k] == null || socio![k] === '')) socio![k] = val
      }
      metti('gruppo', gruppoFoglio)
      metti('codiceFiscale', cf || undefined)
      metti('dataNascita', leggiData(v.dataNascita ?? null))
      metti('luogoNascita', testo(v.luogoNascita))
      const luogo = [testo(v.cap), capitalizza(testo(v.citta)), testo(v.provincia) ? `(${testo(v.provincia).toUpperCase()})` : ''].filter(Boolean).join(' ')
      metti('indirizzo', [testo(v.indirizzo), luogo].filter(Boolean).join(', '))
      metti('email', testo(v.email).toLowerCase())
      const annota = (nota: string) => {
        if (!socio!.note.includes(nota)) socio!.note = [socio!.note, nota].filter(Boolean).join(' · ')
      }
      const numeriTel = leggiTelefoni(testo(v.telefono))
      if (!socio.telefono && numeriTel[0]) {
        socio.telefono = numeriTel[0].numero
        if (numeriTel[0].di) annota(`Cellulare: ${numeriTel[0].di}`)
        for (const t of numeriTel.slice(1)) annota(`Altro cellulare${t.di ? ` (${t.di})` : ''}: ${t.numero}`)
      } else metti('telefono', testo(v.telefono))
      if (/dir/i.test(testo(v.qualifica))) socio.consiglioDirettivo = true
      if (/tec/i.test(testo(v.qualifica)) && socio.qualifica === 'ordinario') socio.qualifica = 'istruttore'
      if (testo(v.tesseraEnte)) annota('Tessera ente di promozione: sì')
      if (armi.length) socio.stageArmi = [...new Set([...(socio.stageArmi ?? '').split(', ').filter(Boolean), ...armi])].join(', ')
      // Livello attuale senza data: junior dalle colonne verde/giallo.
      const verde = testo(v.gradoVerde)
      const giallo = testo(v.gradoGiallo)
      const livello = giallo && giallo !== '0' ? (/^\d+$/.test(giallo) ? `${giallo} ji giallo` : giallo) : verde && verde !== '0' ? `${verde} ji verde` : ''
      if (livello) metti('gradoDichiarato', titoloGrado(livello, 'junior'))
      metti('tessera', testo(v.tessera))
      metti('tutore', testo(v.tutore))
      metti('disciplina', testo(v.disciplina))
      metti('scadenzaCertificato', leggiData(v.scadenzaCertificato ?? null))
      let ammissione = leggiData(v.dataAmmissione ?? null)
      // Errore di battitura sul secolo (1925 per 2025): prima della nascita non si può iscrivere.
      if (ammissione && socio.dataNascita && ammissione < socio.dataNascita) ammissione = `${Number(ammissione.slice(0, 4)) + 100}${ammissione.slice(4)}`
      if (ammissione && (!socio.dataAmmissione || (creati.has(socio) && ammissione < socio.dataAmmissione))) socio.dataAmmissione = ammissione
      metti('note', testo(v.note))
      const n = Number(testo(v.numeroIscrizione))
      if (n > 0 && !soci.some((s) => s !== socio && s.numeroIscrizione === n)) metti('numeroIscrizione', n)
      metti('dataCessazione', leggiData(v.dataCessazione ?? null))
      const eAttivo = siNo(v.attivo ?? null)
      if (eAttivo != null) stato.set(socio, eAttivo || !!stato.get(socio))
      if (cf) perCF.set(cf, socio)
      if (!nuovo && prima !== JSON.stringify(socio) && !aggiornati.has(socio.id)) {
        aggiornati.add(socio.id)
        riepilogo.sociAggiornati++
      }

      // Esami: dalla coppia data+grado e/o dalle colonne-grado.
      const disciplina = testo(v.disciplina) || socio.disciplina || ''
      const daAggiungere = [...gradiColonna]
      // Senza una colonna "data esame" la colonna Grado è il grado attuale.
      if (testo(v.grado) && !colonne.some((c) => c.campo === 'dataEsame')) metti('gradoDichiarato', titoloGrado(testo(v.grado), gruppoFoglio))
      else if (testo(v.grado)) {
        const data = leggiData(v.dataEsame ?? null)
        if (data) daAggiungere.push({ grado: titoloGrado(testo(v.grado), gruppoFoglio), data })
        else riepilogo.righeScartate.push({ foglio: f.nome, riga: numeroRiga, motivo: `esame "${testo(v.grado)}" senza una data valida` })
      }
      const esito = siNo(v.esito ?? null) === false ? 'non_superato' : 'superato'
      for (const { grado, data } of daAggiungere) {
        const chiave = `${socio.id}|${data}|${normalizza(grado)}`
        if (esamiVisti.has(chiave)) {
          riepilogo.esamiDoppi++
          continue
        }
        esamiVisti.add(chiave)
        const e: Esame = { id: nuovoId(), socioId: socio.id, data, disciplina, grado, esito, esaminatore: testo(v.esaminatore), note: '' }
        esami.push(e)
        riepilogo.esamiNuovi++
      }
    })
  }

  // Chi non è attivo in nessun foglio va tra gli storici (solo i nuovi: non si toccano le schede già gestite).
  for (const [s, eAttivo] of stato) if (creati.has(s) && !eAttivo) s.cessato = true

  // Numero d'iscrizione ai nuovi soci, in ordine di data di ammissione.
  soci
    .filter((s) => !s.numeroIscrizione)
    .sort((a, b) => (a.dataAmmissione || '9999').localeCompare(b.dataAmmissione || '9999'))
    .forEach((s) => (s.numeroIscrizione = numero++))

  return { dati: { ...dati, soci, esami }, riepilogo }
}

const capitalizza = (t: string) =>
  t
    .toLowerCase()
    .replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase())

// ---------- Estratto conto → movimenti ----------

export type CampoMov = 'ignora' | 'data' | 'descrizione' | 'importo' | 'entrata' | 'uscita' | 'categoria' | 'controparte' | 'metodo' | 'ricevuta'

export const ETICHETTE_MOV: Record<CampoMov, string> = {
  ignora: '— non importare —',
  data: 'Data',
  descrizione: 'Descrizione / causale',
  importo: 'Importo (con segno − per le uscite)',
  entrata: 'Entrate / Avere',
  uscita: 'Uscite / Dare',
  categoria: 'Categoria',
  controparte: 'Controparte',
  metodo: 'Metodo',
  ricevuta: 'N. ricevuta',
}

const SINONIMI_MOV: [CampoMov, string[]][] = [
  ['data', ['data contabile', 'data operazione', 'data registrazione', 'data movimento', 'data']],
  ['descrizione', ['descrizione', 'causale', 'descrizione operazione', 'dettagli', 'operazione', 'motivo']],
  ['importo', ['importo', 'importo eur', 'importo euro', 'ammontare', 'valore']],
  ['entrata', ['avere', 'entrate', 'entrata', 'accrediti', 'accredito', 'incassi']],
  ['uscita', ['dare', 'uscite', 'uscita', 'addebiti', 'addebito', 'pagamenti']],
  ['categoria', ['categoria', 'voce', 'voce di bilancio', 'capitolo']],
  ['controparte', ['controparte', 'beneficiario', 'ordinante', 'fornitore', 'cliente', 'da a']],
  ['metodo', ['metodo', 'metodo di pagamento', 'tipo pagamento', 'modalita']],
  ['ricevuta', ['ricevuta', 'n ricevuta', 'numero ricevuta']],
]

export const mappaMovimenti = (fogli: Foglio[]) => {
  const mappa: Record<string, CampoMov> = {}
  const titoli: Record<string, string> = {}
  for (const f of fogli) {
    const intest = f.righe[trovaIntestazione(f.righe)] ?? []
    const usati = new Set(intest.map((t) => mappa[normalizza(t)]).filter(Boolean))
    for (const t of intest) {
      const h = normalizza(t)
      if (!h || h in mappa) continue
      // "data valuta" la ignoriamo se c'è già un'altra data
      let campo: CampoMov = SINONIMI_MOV.find(([, sin]) => sin.includes(h))?.[0] ?? 'ignora'
      if (campo === 'ignora') campo = SINONIMI_MOV.find(([, sin]) => sin.some((x) => x.length > 3 && h.includes(x)))?.[0] ?? 'ignora'
      if (campo !== 'ignora' && usati.has(campo)) campo = 'ignora'
      mappa[h] = campo
      titoli[h] = String(t).trim()
      usati.add(campo)
    }
  }
  return { mappa, titoli }
}

export const leggiImporto = (v: Cella): number | null => {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v
  let t = String(v).replace(/[€\s]|EUR/gi, '')
  const negativo = /^-|-$|^\(.*\)$/.test(t)
  t = t.replace(/[()+-]/g, '')
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.') // 1.234,56
  else t = t.replace(/,/g, '') // 1,234.56
  const n = Number(t)
  return isNaN(n) ? null : negativo ? -n : n
}

const REGOLE_CATEGORIA: [RegExp, string, 'entrata' | 'uscita' | 'entrambi'][] = [
  [/5 ?x ?1000|cinque per mille|5 per mille|donazion|erogazione liberale/, 'Donazioni / 5x1000', 'entrata'],
  [/contribut|regione|ministero|dipartimento sport/, 'Contributi pubblici', 'entrata'],
  [/sponsor/, 'Sponsor', 'entrata'],
  [/quota|tesseram|iscrizione annuale|rinnovo/, 'Quote associative', 'entrata'],
  [/corso|lezion|mensilit|retta|stage|seminario/, 'Iscrizione corsi', 'entrata'],
  [/affitto|locazione|palestra|impianto|canone sala/, 'Affitto impianti', 'uscita'],
  [/assicuraz|polizza|unipol|generali|allianz|reale mutua|cattolica/, 'Assicurazione', 'uscita'],
  [/federaz|fijlkam|fik|csen|uisp|aics|opes|asi|libertas|affiliaz|coni|sport e salute/, 'Affiliazioni / tesseramenti', 'uscita'],
  [/enel|hera|a2a|iren|acea|edison|eni plenitude|telecom|tim|vodafone|fastweb|wind|iliad|bolletta/, 'Utenze', 'uscita'],
  [/compens|istruttor|rimborso spese|maestro/, 'Compensi istruttori', 'uscita'],
  [/commission|canone conto|spese tenuta|imposta di bollo|bollo|competenze|spese bancarie/, 'Spese bancarie', 'uscita'],
  [/amazon|decathlon|attrezz|tatami|kimono|judogi|karategi|protezion/, 'Attrezzatura', 'uscita'],
  [/corso di formazione|aggiornamento|formazione/, 'Formazione', 'uscita'],
]

export const indovinaCategoria = (descrizione: string, tipo: 'entrata' | 'uscita') => {
  const d = normalizza(descrizione)
  for (const [re, cat, t] of REGOLE_CATEGORIA) if ((t === 'entrambi' || t === tipo) && re.test(d)) return cat
  return 'Altro'
}

const indovinaMetodo = (descrizione: string) => {
  const d = normalizza(descrizione)
  if (/\bpos\b|carta|bancomat|pagobancomat/.test(d)) return 'POS / Carta'
  if (/paypal/.test(d)) return 'PayPal'
  if (/satispay/.test(d)) return 'Satispay'
  if (/contant|versamento/.test(d)) return 'Contanti'
  return 'Bonifico'
}

export type RigaMovimento = {
  chiave: string
  data: string
  tipo: 'entrata' | 'uscita'
  importo: number
  descrizione: string
  categoria: string
  controparte: string
  metodo: string
  ricevuta: string
  includi: boolean
  avviso: string // perché è esclusa di default
}

export const preparaMovimenti = (dati: Dati, fogli: Foglio[], mappa: Record<string, CampoMov>): { righe: RigaMovimento[]; scartate: number } => {
  const righe: RigaMovimento[] = []
  let scartate = 0
  const esistenti = dati.movimenti.filter((m) => m.stato === 'pagato')
  for (const f of fogli) {
    const r0 = trovaIntestazione(f.righe)
    const colonne = (f.righe[r0] ?? []).map((t) => mappa[normalizza(t)] ?? 'ignora')
    f.righe.slice(r0 + 1).forEach((riga, i) => {
      const v: Partial<Record<CampoMov, Cella>> = {}
      colonne.forEach((c, col) => {
        if (c !== 'ignora' && v[c] == null && riga[col] != null && riga[col] !== '') v[c] = riga[col]
      })
      const data = leggiData(v.data ?? null)
      let importo = leggiImporto(v.importo ?? null)
      if (importo == null) {
        const e = leggiImporto(v.entrata ?? null)
        const u = leggiImporto(v.uscita ?? null)
        if (e) importo = Math.abs(e)
        else if (u) importo = -Math.abs(u)
      }
      if (!data || importo == null || importo === 0) {
        if (riga.some((c) => testo(c))) scartate++
        return
      }
      const tipo = importo > 0 ? 'entrata' : 'uscita'
      const descrizione = testo(v.descrizione) || '(senza descrizione)'
      const valore = Math.round(Math.abs(importo) * 100) / 100
      const d = normalizza(descrizione)
      let avviso = ''
      if (/versamento contant|versamento in contant|versamento\b/.test(d) && tipo === 'entrata')
        avviso = 'Versamento di contanti: probabilmente già registrato con le ricevute'
      else if (/prelievo|prelevamento/.test(d)) avviso = 'Prelievo di contanti: non è una spesa, ma un passaggio di cassa'
      else if (/giroconto|trasferimento tra conti/.test(d)) avviso = 'Giroconto tra conti dell\'associazione'
      const t0 = new Date(data).getTime()
      const doppio = esistenti.find(
        (m) => m.tipo === tipo && Math.abs(m.importo - valore) < 0.005 && Math.abs(new Date(m.data).getTime() - t0) <= 3 * 86_400_000,
      )
      if (!avviso && doppio) avviso = `Già presente: "${doppio.descrizione}" del ${doppio.data.split('-').reverse().join('/')}`
      if (!avviso && righe.some((r) => r.data === data && r.importo === valore && r.descrizione === descrizione))
        avviso = 'Riga ripetuta nel file'
      righe.push({
        chiave: `${f.nome}-${i}`,
        data,
        tipo,
        importo: valore,
        descrizione,
        categoria: testo(v.categoria) || indovinaCategoria(descrizione, tipo),
        controparte: testo(v.controparte),
        metodo: testo(v.metodo) || indovinaMetodo(descrizione),
        ricevuta: testo(v.ricevuta),
        includi: !avviso,
        avviso,
      })
    })
  }
  return { righe: righe.sort((a, b) => a.data.localeCompare(b.data)), scartate }
}
