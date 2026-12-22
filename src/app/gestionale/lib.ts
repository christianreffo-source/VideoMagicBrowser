// Modello dati e utilità del gestionale scadenze dell'associazione.
// I dati vivono nel browser (localStorage): nessun server, nessun account.

// Timbro messo dal server su ogni record creato o modificato (versione online).
export type Firma = { _da?: string; _il?: string }

export type TipoCertificato = 'non_agonistico' | 'agonistico' | 'nessuno'

export type QualificaSocio = 'ordinario' | 'fondatore' | 'onorario' | 'istruttore'

export type Socio = Firma & {
  id: string
  nome: string
  cognome: string
  email: string
  telefono: string
  tessera: string
  // Libro soci
  numeroIscrizione?: number // progressivo, non si riusa
  dataNascita?: string
  luogoNascita?: string
  codiceFiscale?: string
  indirizzo?: string // residenza
  tutore?: string // genitore o tutore, per i minorenni
  qualifica?: QualificaSocio
  dataAmmissione?: string
  dataCessazione?: string // se valorizzata il socio non è più attivo
  motivoCessazione?: string
  disciplina?: string
  gruppo?: Gruppo // junior (bambini) o adulti: decide la scala dei gradi
  gradoDichiarato?: string // grado noto senza data d'esame
  stageArmi?: string // stage di armi frequentati
  consiglioDirettivo?: boolean
  cessato?: boolean // non più socio, anche senza data di cessazione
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

export type EsitoEsame = 'superato' | 'non_superato'

// Esame di passaggio di grado (cintura, kyu, dan…).
export type Esame = Firma & {
  id: string
  socioId: string
  data: string
  disciplina: string
  grado: string
  esito: EsitoEsame
  esaminatore: string
  note: string
}

export type StatoContatto = 'nuovo' | 'contattato' | 'prova' | 'iscritto' | 'non_interessato'
export type CorsoInteresse = 'junior' | 'adulti' | ''

// Richiesta di informazioni dal modulo sul sito (chi non è ancora socio).
export type Contatto = Firma & {
  id: string
  data: string // data e ora della richiesta (ISO)
  nome: string
  cognome: string
  email: string
  telefono: string
  corso: CorsoInteresse
  messaggio: string
  stato: StatoContatto
  note: string
  origine: 'modulo' | 'manuale'
  socioId?: string // quando diventa socio
}

export const ETICHETTA_STATO_CONTATTO: Record<StatoContatto, string> = {
  nuovo: 'Nuovo',
  contattato: 'Contattato',
  prova: 'Lezione di prova',
  iscritto: 'Iscritto',
  non_interessato: 'Non interessato',
}

export const ETICHETTA_CORSO: Record<Exclude<CorsoInteresse, ''>, string> = { junior: 'Junior (bambini)', adulti: 'Adulti' }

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
  ricevuta?: string // n. ricevuta cartacea (contanti)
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

// Promemoria email automatici al socio (versione online).
export type RegolaPromemoria = {
  id: string
  giorniPrima: number
  oggetto: string
  testo: string // segnaposto: {nome} {cognome} {data} {giorni} {associazione}
}

export type Gruppo = 'junior' | 'adulti'

export type Impostazioni = {
  nomeAssociazione: string
  giorniPreavviso: number // soglia "in scadenza"
  sezioniExtra?: boolean // mostra anche il Bilancio
  gradi?: Partial<Record<Gruppo, string[]>> // scala dei gradi, dal primo al più alto
  promemoriaAttivi?: boolean // se manca: attivi
  notaMinorenni?: string // aggiunta ai promemoria del certificato per i 10–17 anni
  promemoria?: RegolaPromemoria[]
}

const numeri = (da: number, a: number) => Array.from({ length: a - da + 1 }, (_, i) => da + i)
export const GRADI_PREDEFINITI: Record<Gruppo, string[]> = {
  // La cintura gialla è il quarto passaggio dei gradi gialli.
  junior: [
    ...numeri(1, 3).map((n) => `${n}° Ji verde`),
    ...numeri(1, 3).map((n) => `${n}° Ji giallo`),
    'Cintura gialla',
    ...numeri(5, 7).map((n) => `${n}° Ji giallo`),
    'Cintura nera',
  ],
  // Dopo il 7° Ji c'è la cintura nera, poi i nove Duan.
  adulti: [...numeri(1, 7).map((n) => `${n}° Ji`), 'Cintura nera', ...numeri(1, 9).map((n) => `${n}° Duan`)],
}
export const CINTURA_BIANCA = 'Cintura bianca'
export const ETICHETTA_GRUPPO: Record<Gruppo, string> = { junior: 'Junior', adulti: 'Adulti' }

export const PROMEMORIA_PREDEFINITI: RegolaPromemoria[] = [
  {
    id: 'cert-30',
    giorniPrima: 30,
    oggetto: 'Il tuo certificato medico scade il {data}',
    testo:
      'Ciao {nome},\n\nti ricordiamo che il tuo certificato medico scade il {data}, tra {giorni} giorni.\nPrenota per tempo la visita, così potrai continuare ad allenarti senza interruzioni.\n\nA presto!\n{associazione}',
  },
  {
    id: 'cert-15',
    giorniPrima: 15,
    oggetto: 'Hai portato il nuovo certificato medico?',
    testo:
      'Ciao {nome},\n\nil tuo certificato medico scade il {data}: mancano {giorni} giorni.\nHai già portato il nuovo certificato a scuola? Se non l\'hai ancora fatto, ricordati di consegnarlo alla prossima lezione.\n\nGrazie!\n{associazione}',
  },
]

export type Dati = {
  versione: 1
  soci: Socio[]
  corsi: Corso[]
  movimenti: Movimento[]
  adempimenti: Adempimento[]
  esami: Esame[]
  contatti: Contatto[]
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
  'Spese bancarie',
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
  esami: [],
  contatti: [],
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
    esami: arr<Esame>(o.esami),
    contatti: arr<Contatto>(o.contatti),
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
  nota?: string // frase in più da aggiungere al promemoria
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

// ---------- Libro soci ed esami ----------

export const attivo = (s: Socio) => !s.cessato && (!s.dataCessazione || s.dataCessazione > oggiISO())

export const ETICHETTA_QUALIFICA: Record<QualificaSocio, string> = {
  ordinario: 'Ordinario',
  fondatore: 'Fondatore',
  onorario: 'Onorario',
  istruttore: 'Istruttore',
}

export const eta = (nascita?: string) => {
  if (!nascita) return null
  const [a, m, g] = nascita.split('-').map(Number)
  const oggi = new Date()
  let anni = oggi.getFullYear() - (a ?? 0)
  if (oggi.getMonth() + 1 < (m ?? 1) || (oggi.getMonth() + 1 === m && oggi.getDate() < (g ?? 1))) anni--
  return anni
}

// Numero d'iscrizione al libro soci: progressivo, mai riutilizzato.
export const prossimoNumero = (soci: Socio[]) => Math.max(0, ...soci.map((s) => s.numeroIscrizione ?? 0)) + 1

// Esami di un socio, dal più recente.
export const esamiDi = (dati: Dati, socioId: string) =>
  dati.esami.filter((e) => e.socioId === socioId).sort((a, b) => b.data.localeCompare(a.data))

// Dai 10 ai 17 anni si fa la visita agonistica, con il modulo della scuola.
export const NOTA_MINORENNI = "Per la visita agonistica serve il modulo della scuola: ritiralo in segreteria prima di andare."
export const agonisticaPerEta = (s: Socio) => {
  const anni = eta(s.dataNascita)
  return s.tipoCertificato !== 'nessuno' && anni != null && anni >= 10 && anni <= 17
}
export const tipoCertificatoDi = (s: Socio): TipoCertificato => (agonisticaPerEta(s) ? 'agonistico' : s.tipoCertificato)

export const tutteLeScadenze = (dati: Dati): Scadenza[] => {
  const out: Scadenza[] = []
  for (const s of dati.soci) {
    if (!attivo(s)) continue // i soci cessati non hanno più scadenze
    if (s.scadenzaCertificato && s.tipoCertificato !== 'nessuno') {
      out.push({
        chiave: `cert-${s.id}`,
        tipo: 'certificato',
        data: s.scadenzaCertificato,
        titolo: `Certificato medico ${tipoCertificatoDi(s) === 'agonistico' ? 'agonistico' : 'non agonistico'}`,
        nota: agonisticaPerEta(s) ? (dati.impostazioni.notaMinorenni ?? NOTA_MINORENNI) : undefined,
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
  const extra = !!dati.impostazioni.sezioniExtra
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
  for (const m of extra ? dati.movimenti : []) {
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
    return `Ciao ${nome}, ti ricordiamo che il tuo certificato medico ${quando}. Per continuare a partecipare alle attività ti chiediamo di consegnarne uno nuovo.${s.nota ? ` ${s.nota}` : ''} Grazie! — ${associazione}`
  if (s.tipo === 'quota')
    return `Ciao ${nome}, ti ricordiamo che la tua quota associativa ${quando}. Puoi rinnovarla in segreteria o con bonifico. Grazie! — ${associazione}`
  return `Promemoria: ${s.titolo} ${quando}. — ${associazione}`
}

export const oggettoPromemoria = (s: Scadenza) => `Promemoria: ${s.titolo.toLowerCase()}`

export const linkEmail = (s: Scadenza, associazione: string) =>
  `mailto:${encodeURIComponent(s.email ?? '')}?subject=${encodeURIComponent(oggettoPromemoria(s))}&body=${encodeURIComponent(testoPromemoria(s, associazione))}`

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

// ---------- Gradi ----------

export const scalaGradi = (imp: Impostazioni, g: Gruppo) => (imp.gradi?.[g]?.length ? imp.gradi[g]! : GRADI_PREDEFINITI[g])

// Gruppo indicato nella scheda; se manca si deduce dall'età.
export const gruppoDi = (s: Socio): Gruppo => s.gruppo ?? ((eta(s.dataNascita) ?? 99) < 13 ? 'junior' : 'adulti')

// Grado attuale: il più alto tra gli esami superati e quello scritto in scheda.
export const gradoAttualeDi = (dati: Dati, s: Socio): { grado: string; data?: string } | null => {
  const adulti = scalaGradi(dati.impostazioni, 'adulti')
  // I gradi comuni alle due scale (cintura nera) valgono per la posizione nella scala adulti.
  const ordine = [CINTURA_BIANCA, ...scalaGradi(dati.impostazioni, 'junior').filter((g) => !adulti.includes(g)), ...adulti]
  const candidati: { grado: string; data?: string }[] = esamiDi(dati, s.id).filter((e) => e.esito === 'superato')
  if (s.gradoDichiarato) candidati.push({ grado: s.gradoDichiarato })
  let migliore: { grado: string; data?: string } | null = null
  for (const c of candidati) {
    // A parità di grado resta l'esame, che ha la data.
    if (!migliore || ordine.indexOf(c.grado) > ordine.indexOf(migliore.grado)) migliore = c
  }
  return migliore
}

// Il grado che l'allievo dovrebbe sostenere al prossimo esame.
export const prossimoGrado = (dati: Dati, s: Socio): string => {
  const lista = scalaGradi(dati.impostazioni, gruppoDi(s))
  const attuale = gradoAttualeDi(dati, s)?.grado
  if (!attuale || attuale === CINTURA_BIANCA) return lista[0] ?? ''
  const i = lista.indexOf(attuale)
  if (i >= 0) return lista[i + 1] ?? ''
  // Grado di un'altra scala (un junior passato agli adulti): si riparte dal primo.
  return scalaGradi(dati.impostazioni, 'junior').includes(attuale) ? lista[0] ?? '' : ''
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
  const nascite = ['1998-04-12', '2011-09-03', '1990-01-25', '2009-06-30', '1985-11-08']
  soci.forEach((s, i) => {
    s.numeroIscrizione = i + 1
    s.dataNascita = nascite[i]
    s.luogoNascita = 'Milano'
    s.qualifica = i === 0 ? 'istruttore' : 'ordinario'
    s.dataAmmissione = t(-365 * (5 - i))
    s.disciplina = 'Karate'
    s.gruppo = (eta(s.dataNascita) ?? 99) < 13 ? 'junior' : 'adulti'
    if ((eta(s.dataNascita) ?? 99) < 18) s.tutore = `Genitore di ${s.nome}`
  })
  const esame = (socio: Socio, giorni: number, grado: string, esito: EsitoEsame = 'superato'): Esame => ({
    id: nuovoId(),
    socioId: socio.id,
    data: t(giorni),
    disciplina: 'Karate',
    grado,
    esito,
    esaminatore: 'M° Esempio',
    note: '',
  })
  const [g, m, sa, l] = soci as [Socio, Socio, Socio, Socio, Socio]
  return {
    versione: 1,
    soci,
    contatti: [
      { id: nuovoId(), data: new Date(Date.now() - 2 * 86_400_000).toISOString(), nome: 'Paolo', cognome: 'Neri', email: 'paolo.neri@esempio.it', telefono: '3471234000', corso: 'adulti', messaggio: 'Vorrei provare una lezione', stato: 'nuovo', note: '', origine: 'modulo' },
      { id: nuovoId(), data: new Date(Date.now() - 9 * 86_400_000).toISOString(), nome: 'Chiara', cognome: 'Galli', email: 'chiara.galli@esempio.it', telefono: '3489876000', corso: 'junior', messaggio: 'Per mio figlio di 8 anni', stato: 'prova', note: 'Prova giovedì', origine: 'modulo' },
    ],
    esami: [
      esame(g, -1500, '6° Ji'),
      esame(g, -800, '7° Ji'),
      esame(g, -60, 'Cintura nera'),
      esame(m, -400, '2° Ji giallo'),
      esame(m, -150, '3° Ji giallo'),
      esame(sa, -200, '4° Ji'),
      esame(l, -300, '4° Ji giallo'),
      esame(l, -100, '5° Ji giallo', 'non_superato'),
    ],
    corsi: [
      { id: nuovoId(), titolo: 'BLSD (defibrillatore)', partecipante: 'Luca Ferrari', ente: 'IRC', dataConseguimento: t(-700), scadenza: t(30), note: '' },
      { id: nuovoId(), titolo: 'Tesserino tecnico', partecipante: 'Giulia Rossi', ente: 'Federazione', dataConseguimento: t(-340), scadenza: t(25), note: 'Rinnovo annuale' },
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

const COLLEZIONI = ['soci', 'corsi', 'movimenti', 'adempimenti', 'esami', 'contatti'] as const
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
