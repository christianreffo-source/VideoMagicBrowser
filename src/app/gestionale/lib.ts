// Modello dati e utilità del gestionale scadenze dell'associazione.
// I dati vivono nel browser (localStorage): nessun server, nessun account.

// Timbro messo dal server su ogni record creato o modificato (versione online).
export type Firma = { _da?: string; _il?: string }

export type TipoCertificato = 'non_agonistico' | 'agonistico' | 'nessuno'

export type Socio = Firma & {
  id: string
  nome: string
  cognome: string
  email: string
  telefono: string
  tessera: string
  tipoCertificato: TipoCertificato
  scadenzaCertificato: string // YYYY-MM-DD, vuoto se assente
  scadenzaQuota: string // rinnovo quota associativa
  note: string
}

export type Corso = Firma & {
  id: string
  titolo: string // es. BLSD, Primo soccorso, Brevetto istruttore
  partecipante: string // nome della persona
  ente: string
  dataConseguimento: string
  scadenza: string
  note: string
}

export type TipoMovimento = 'entrata' | 'uscita'
export type StatoMovimento = 'pagato' | 'da_pagare'

export type Movimento = Firma & {
  id: string
  tipo: TipoMovimento
  stato: StatoMovimento
  data: string // data pagamento, o data di scadenza se da pagare
  categoria: string
  descrizione: string
  controparte: string // socio, fornitore, ente
  metodo: string
  importo: number
}

export type Ricorrenza = 'nessuna' | 'mensile' | 'trimestrale' | 'annuale'

export type Adempimento = Firma & {
  id: string
  titolo: string // es. Rinnovo assicurazione, Bilancio RUNTS, 5x1000
  categoria: string
  data: string
  ricorrenza: Ricorrenza
  completato: boolean
  note: string
}

export type Impostazioni = {
  nomeAssociazione: string
  giorniPreavviso: number // soglia "in scadenza"
}

export type Dati = {
  versione: 1
  soci: Socio[]
  corsi: Corso[]
  movimenti: Movimento[]
  adempimenti: Adempimento[]
  impostazioni: Impostazioni
}

export const CATEGORIE_ENTRATA = [
  'Quote associative',
  'Iscrizione corsi',
  'Contributi pubblici',
  'Donazioni / 5x1000',
  'Sponsor',
  'Eventi',
  'Altro',
]

export const CATEGORIE_USCITA = [
  'Affitto impianti',
  'Compensi istruttori',
  'Assicurazione',
  'Affiliazioni / tesseramenti',
  'Attrezzatura',
  'Utenze',
  'Formazione',
  'Altro',
]

export const CATEGORIE_ADEMPIMENTO = [
  'Assicurazione',
  'Fiscale',
  'RUNTS / Registro',
  'Affiliazione',
  'Assemblea',
  'Contratti',
  'Sicurezza',
  'Altro',
]

export const METODI = ['Bonifico', 'Contanti', 'POS / Carta', 'PayPal', 'Satispay', 'Altro']

const CHIAVE = 'gestionale-associazione-v1'

export const datiVuoti = (): Dati => ({
  versione: 1,
  soci: [],
  corsi: [],
  movimenti: [],
  adempimenti: [],
  impostazioni: { nomeAssociazione: 'La mia associazione', giorniPreavviso: 30 },
})

export const caricaDati = (): Dati => {
  if (typeof window === 'undefined') return datiVuoti()
  try {
    const raw = window.localStorage.getItem(CHIAVE)
    if (!raw) return datiVuoti()
    return normalizza(JSON.parse(raw))
  } catch {
    return datiVuoti()
  }
}

export const salvaDati = (dati: Dati) => {
  window.localStorage.setItem(CHIAVE, JSON.stringify(dati))
}

// Accetta un backup importato, riempiendo i campi mancanti.
export const normalizza = (input: unknown): Dati => {
  const base = datiVuoti()
  if (!input || typeof input !== 'object') throw new Error('File non valido')
  // Le copie giornaliere del server hanno la forma { versione, dati: {...} }.
  const grezzo = input as { dati?: unknown; soci?: unknown }
  if (!grezzo.soci && grezzo.dati && typeof grezzo.dati === 'object') return normalizza(grezzo.dati)
  const o = input as Partial<Dati>
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  return {
    versione: 1,
    soci: arr<Socio>(o.soci),
    corsi: arr<Corso>(o.corsi),
    movimenti: arr<Movimento>(o.movimenti).map((m) => ({ ...m, importo: Number(m.importo) || 0 })),
    adempimenti: arr<Adempimento>(o.adempimenti),
    impostazioni: { ...base.impostazioni, ...(o.impostazioni ?? {}) },
  }
}

export const nuovoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)

// ---------- Date ----------

export const oggiISO = () => toISO(new Date())

export const toISO = (d: Date) => {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const g = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${g}`
}

const parseISO = (s: string) => {
  const [a, m, g] = s.split('-').map(Number)
  return new Date(a ?? 1970, (m ?? 1) - 1, g ?? 1)
}

export const giorniA = (iso: string): number => {
  const oggi = parseISO(oggiISO())
  return Math.round((parseISO(iso).getTime() - oggi.getTime()) / 86_400_000)
}

export const aggiungiMesi = (iso: string, mesi: number) => {
  const d = parseISO(iso)
  d.setMonth(d.getMonth() + mesi)
  return toISO(d)
}

export const formattaData = (iso: string) =>
  iso ? parseISO(iso).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const formattaEuro = (n: number) =>
  n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })

export type Urgenza = 'scaduto' | 'imminente' | 'prossimo' | 'ok'

export const urgenza = (iso: string, preavviso: number): Urgenza => {
  const g = giorniA(iso)
  if (g < 0) return 'scaduto'
  if (g <= Math.min(7, preavviso)) return 'imminente'
  if (g <= preavviso) return 'prossimo'
  return 'ok'
}

export const descriviGiorni = (iso: string) => {
  const g = giorniA(iso)
  if (g === 0) return 'oggi'
  if (g === 1) return 'domani'
  if (g === -1) return 'ieri'
  if (g < 0) return `scaduto da ${-g} gg`
  return `tra ${g} gg`
}

export const mesiRicorrenza: Record<Ricorrenza, number> = {
  nessuna: 0,
  mensile: 1,
  trimestrale: 3,
  annuale: 12,
}

// ---------- Scadenzario unificato ----------

export type TipoScadenza = 'certificato' | 'quota' | 'corso' | 'pagamento' | 'incasso' | 'adempimento'

export type Scadenza = {
  chiave: string
  tipo: TipoScadenza
  data: string
  titolo: string
  dettaglio: string
  riferimentoId: string
  email?: string
  telefono?: string
  importo?: number
}

export const nomeCompleto = (s: Pick<Socio, 'nome' | 'cognome'>) => `${s.nome} ${s.cognome}`.trim()

export const tutteLeScadenze = (dati: Dati): Scadenza[] => {
  const out: Scadenza[] = []
  for (const s of dati.soci) {
    if (s.scadenzaCertificato && s.tipoCertificato !== 'nessuno') {
      out.push({
        chiave: `cert-${s.id}`,
        tipo: 'certificato',
        data: s.scadenzaCertificato,
        titolo: `Certificato medico ${s.tipoCertificato === 'agonistico' ? 'agonistico' : 'non agonistico'}`,
        dettaglio: nomeCompleto(s),
        riferimentoId: s.id,
        email: s.email,
        telefono: s.telefono,
      })
    }
    if (s.scadenzaQuota) {
      out.push({
        chiave: `quota-${s.id}`,
        tipo: 'quota',
        data: s.scadenzaQuota,
        titolo: 'Rinnovo quota associativa',
        dettaglio: nomeCompleto(s),
        riferimentoId: s.id,
        email: s.email,
        telefono: s.telefono,
      })
    }
  }
  for (const c of dati.corsi) {
    if (c.scadenza) {
      out.push({
        chiave: `corso-${c.id}`,
        tipo: 'corso',
        data: c.scadenza,
        titolo: `Rinnovo ${c.titolo}`,
        dettaglio: c.partecipante,
        riferimentoId: c.id,
      })
    }
  }
  for (const m of dati.movimenti) {
    if (m.stato === 'da_pagare') {
      out.push({
        chiave: `mov-${m.id}`,
        tipo: m.tipo === 'uscita' ? 'pagamento' : 'incasso',
        data: m.data,
        titolo: m.tipo === 'uscita' ? `Pagare: ${m.descrizione}` : `Incassare: ${m.descrizione}`,
        dettaglio: m.controparte,
        riferimentoId: m.id,
        importo: m.importo,
      })
    }
  }
  for (const a of dati.adempimenti) {
    if (!a.completato) {
      out.push({
        chiave: `adem-${a.id}`,
        tipo: 'adempimento',
        data: a.data,
        titolo: a.titolo,
        dettaglio: a.categoria,
        riferimentoId: a.id,
      })
    }
  }
  return out.sort((x, y) => x.data.localeCompare(y.data))
}

// ---------- Promemoria ----------

export const testoPromemoria = (s: Scadenza, associazione: string) => {
  const quando = giorniA(s.data) < 0 ? `è scaduto il ${formattaData(s.data)}` : `scade il ${formattaData(s.data)}`
  const nome = s.dettaglio.split(' ')[0] ?? ''
  if (s.tipo === 'certificato')
    return `Ciao ${nome}, ti ricordiamo che il tuo certificato medico ${quando}. Per continuare a partecipare alle attività ti chiediamo di consegnarne uno nuovo. Grazie! — ${associazione}`
  if (s.tipo === 'quota')
    return `Ciao ${nome}, ti ricordiamo che la tua quota associativa ${quando}. Puoi rinnovarla in segreteria o con bonifico. Grazie! — ${associazione}`
  return `Promemoria: ${s.titolo} ${quando}. — ${associazione}`
}

export const linkEmail = (s: Scadenza, associazione: string) =>
  `mailto:${encodeURIComponent(s.email ?? '')}?subject=${encodeURIComponent(
    `Promemoria: ${s.titolo.toLowerCase()}`,
  )}&body=${encodeURIComponent(testoPromemoria(s, associazione))}`

export const linkWhatsApp = (s: Scadenza, associazione: string) => {
  let tel = (s.telefono ?? '').replace(/[^\d+]/g, '')
  if (tel.startsWith('+')) tel = tel.slice(1)
  else if (tel.startsWith('00')) tel = tel.slice(2)
  else if (tel.length === 10 && tel.startsWith('3')) tel = `39${tel}` // cellulare italiano
  return `https://wa.me/${tel}?text=${encodeURIComponent(testoPromemoria(s, associazione))}`
}

// ---------- Esportazioni ----------

const escICS = (t: string) => t.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')

// Calendario .ics: ogni scadenza diventa un evento di un giorno con avviso
// il giorno stesso e N giorni prima. Importabile in Google Calendar, iPhone, Outlook.
export const generaICS = (scadenze: Scadenza[], associazione: string, preavviso: number) => {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gestionale Associazione//IT',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escICS(`Scadenze ${associazione}`)}`,
  ]
  for (const s of scadenze) {
    const inizio = s.data.replace(/-/g, '')
    const fine = aggiungiGiorno(s.data).replace(/-/g, '')
    righe.push(
      'BEGIN:VEVENT',
      `UID:${s.chiave}@gestionale-associazione`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${inizio}`,
      `DTEND;VALUE=DATE:${fine}`,
      `SUMMARY:${escICS(`${s.titolo}${s.dettaglio ? ` – ${s.dettaglio}` : ''}`)}`,
      `DESCRIPTION:${escICS(s.importo != null ? `Importo: ${formattaEuro(s.importo)}` : associazione)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escICS(s.titolo)}`,
      `TRIGGER:-P${Math.max(1, preavviso)}D`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escICS(s.titolo)}`,
      'TRIGGER:-PT0M',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  righe.push('END:VCALENDAR')
  return righe.join('\r\n')
}

const aggiungiGiorno = (iso: string) => {
  const d = parseISO(iso)
  d.setDate(d.getDate() + 1)
  return toISO(d)
}

export const generaCSV = (intestazioni: string[], righe: (string | number)[][]) => {
  const cella = (v: string | number) => {
    const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : v
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // Punto e virgola + BOM: Excel in italiano lo apre correttamente.
  return '\uFEFF' + [intestazioni, ...righe].map((r) => r.map(cella).join(';')).join('\r\n')
}

export const scaricaFile = (nome: string, contenuto: string, tipo: string) => {
  const url = URL.createObjectURL(new Blob([contenuto], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Dati di esempio ----------

export const datiEsempio = (): Dati => {
  const t = (giorni: number) => {
    const d = new Date()
    d.setDate(d.getDate() + giorni)
    return toISO(d)
  }
  const soci: Socio[] = [
    ['Giulia', 'Rossi', 'agonistico', -5, 120, '3331234567'],
    ['Marco', 'Bianchi', 'non_agonistico', 4, -10, '3479876543'],
    ['Sara', 'Colombo', 'non_agonistico', 22, 200, '3401112233'],
    ['Luca', 'Ferrari', 'agonistico', 95, 15, '3355556677'],
    ['Elena', 'Ricci', 'non_agonistico', 300, 250, '3398887766'],
  ].map(([nome, cognome, tipo, cert, quota, tel], i) => ({
    id: nuovoId(),
    nome: nome as string,
    cognome: cognome as string,
    email: `${String(nome).toLowerCase()}.${String(cognome).toLowerCase()}@esempio.it`,
    telefono: tel as string,
    tessera: `2026-${String(i + 1).padStart(3, '0')}`,
    tipoCertificato: tipo as TipoCertificato,
    scadenzaCertificato: t(cert as number),
    scadenzaQuota: t(quota as number),
    note: '',
  }))
  return {
    versione: 1,
    soci,
    corsi: [
      { id: nuovoId(), titolo: 'BLSD (defibrillatore)', partecipante: 'Luca Ferrari', ente: 'IRC', dataConseguimento: t(-700), scadenza: t(30), note: '' },
      { id: nuovoId(), titolo: 'Primo soccorso', partecipante: 'Sara Colombo', ente: 'Croce Rossa', dataConseguimento: t(-1000), scadenza: t(-3), note: '' },
      { id: nuovoId(), titolo: 'Brevetto istruttore 1° livello', partecipante: 'Giulia Rossi', ente: 'Federazione', dataConseguimento: t(-300), scadenza: t(430), note: '' },
    ],
    movimenti: [
      { id: nuovoId(), tipo: 'entrata', stato: 'pagato', data: t(-40), categoria: 'Quote associative', descrizione: 'Quote settembre', controparte: 'Soci', metodo: 'Bonifico', importo: 1250 },
      { id: nuovoId(), tipo: 'entrata', stato: 'pagato', data: t(-12), categoria: 'Iscrizione corsi', descrizione: 'Corso autunnale', controparte: 'Iscritti', metodo: 'POS / Carta', importo: 840 },
      { id: nuovoId(), tipo: 'uscita', stato: 'pagato', data: t(-20), categoria: 'Affitto impianti', descrizione: 'Palestra ottobre', controparte: 'Comune', metodo: 'Bonifico', importo: 600 },
      { id: nuovoId(), tipo: 'uscita', stato: 'pagato', data: t(-8), categoria: 'Attrezzatura', descrizione: 'Palloni e coni', controparte: 'Sport Shop', metodo: 'POS / Carta', importo: 185.5 },
      { id: nuovoId(), tipo: 'uscita', stato: 'da_pagare', data: t(6), categoria: 'Affitto impianti', descrizione: 'Palestra dicembre', controparte: 'Comune', metodo: 'Bonifico', importo: 600 },
      { id: nuovoId(), tipo: 'entrata', stato: 'da_pagare', data: t(-2), categoria: 'Contributi pubblici', descrizione: 'Contributo regionale', controparte: 'Regione', metodo: 'Bonifico', importo: 1500 },
    ],
    adempimenti: [
      { id: nuovoId(), titolo: 'Rinnovo polizza RC', categoria: 'Assicurazione', data: t(18), ricorrenza: 'annuale', completato: false, note: '' },
      { id: nuovoId(), titolo: 'Riaffiliazione federazione', categoria: 'Affiliazione', data: t(45), ricorrenza: 'annuale', completato: false, note: '' },
      { id: nuovoId(), titolo: 'Approvazione bilancio in assemblea', categoria: 'Assemblea', data: t(110), ricorrenza: 'annuale', completato: false, note: '' },
    ],
    impostazioni: { nomeAssociazione: 'ASD Esempio', giorniPreavviso: 30 },
  }
}

// ---------- Unione di modifiche concorrenti ----------

const COLLEZIONI = ['soci', 'corsi', 'movimenti', 'adempimenti'] as const
const uguali = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Unione a tre vie: applica sulla versione `server` le modifiche fatte in
// `locale` rispetto a `base` (l'ultima versione comune). Se due persone
// toccano record diversi non si perde nulla; sullo stesso record vince
// l'ultima modifica.
export const unisci = (base: Dati, locale: Dati, server: Dati): Dati => {
  const out: Dati = { ...server }
  for (const k of COLLEZIONI) {
    const b = new Map<string, unknown>(base[k].map((x) => [x.id, x]))
    const l = new Map<string, unknown>(locale[k].map((x) => [x.id, x]))
    const r = new Map<string, unknown>(server[k].map((x) => [x.id, x]))
    for (const id of b.keys()) if (!l.has(id)) r.delete(id)
    for (const [id, x] of l) if (!b.has(id) || !uguali(b.get(id), x)) r.set(id, x)
    ;(out as Record<string, unknown>)[k] = [...r.values()]
  }
  out.impostazioni = uguali(base.impostazioni, locale.impostazioni) ? server.impostazioni : locale.impostazioni
  return out
}
