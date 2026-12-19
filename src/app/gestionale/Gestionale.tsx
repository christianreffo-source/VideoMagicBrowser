'use client'

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  Adempimento,
  CATEGORIE_ADEMPIMENTO,
  CATEGORIE_ENTRATA,
  CATEGORIE_USCITA,
  Corso,
  Dati,
  Firma,
  METODI,
  Movimento,
  Scadenza,
  Socio,
  TipoScadenza,
  Urgenza,
  aggiungiMesi,
  datiEsempio,
  datiVuoti,
  descriviGiorni,
  formattaData,
  formattaEuro,
  generaCSV,
  generaICS,
  giorniA,
  linkEmail,
  linkWhatsApp,
  mesiRicorrenza,
  nomeCompleto,
  normalizza,
  nuovoId,
  oggiISO,
  scaricaFile,
  tutteLeScadenze,
  unisci,
  urgenza,
} from './lib'
import { Archivio, ArchivioLocale, ErroreApi, Utente, VoceRegistro, chiamaApi } from './archivio'

type Sezione = 'scadenzario' | 'soci' | 'corsi' | 'movimenti' | 'adempimenti' | 'impostazioni'

const SEZIONI: { id: Sezione; label: string }[] = [
  { id: 'scadenzario', label: 'Scadenzario' },
  { id: 'soci', label: 'Soci e certificati' },
  { id: 'corsi', label: 'Corsi e brevetti' },
  { id: 'movimenti', label: 'Pagamenti' },
  { id: 'adempimenti', label: 'Adempimenti' },
  { id: 'impostazioni', label: 'Impostazioni' },
]

const ETICHETTA_TIPO: Record<TipoScadenza, string> = {
  certificato: 'Certificato medico',
  quota: 'Quota associativa',
  corso: 'Corso / brevetto',
  pagamento: 'Pagamento da fare',
  incasso: 'Incasso atteso',
  adempimento: 'Adempimento',
}

const STILE_URGENZA: Record<Urgenza, { badge: string; bordo: string; label: string }> = {
  scaduto: { badge: 'bg-red-100 text-red-800', bordo: 'border-l-red-600', label: 'Scaduto' },
  imminente: { badge: 'bg-orange-100 text-orange-800', bordo: 'border-l-orange-500', label: 'Entro 7 giorni' },
  prossimo: { badge: 'bg-amber-50 text-amber-800', bordo: 'border-l-amber-400', label: 'In scadenza' },
  ok: { badge: 'bg-emerald-50 text-emerald-800', bordo: 'border-l-emerald-500', label: 'In regola' },
}

// ---------- Componenti di base ----------

const btn =
  'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimario = `${btn} bg-stone-900 text-white hover:bg-stone-700`
const btnSecondario = `${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-100`
const btnPiccoloBase = 'rounded-md border px-2 py-1 text-xs font-semibold'
const btnPiccolo = `${btnPiccoloBase} border-stone-300 bg-white text-stone-700 hover:bg-stone-100`
const btnPiccoloScuro = `${btnPiccoloBase} border-stone-900 bg-stone-900 text-white hover:bg-stone-700`
const inputBase =
  'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900'
const input = `${inputBase} w-full`
const select = `${inputBase} w-auto`

function Campo({ label, children, largo }: { label: string; children: ReactNode; largo?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 ${largo ? 'sm:col-span-2' : ''}`}>
      <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</span>
      {children}
    </label>
  )
}

function Modale({
  titolo,
  onChiudi,
  onSalva,
  onElimina,
  firma,
  children,
}: {
  titolo: string
  onChiudi: () => void
  onSalva: () => void
  onElimina?: () => void
  firma?: Firma
  children: ReactNode
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onChiudi()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onChiudi])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4" onClick={onChiudi}>
      <form
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onSalva()
        }}
      >
        <h2 className="text-lg font-bold text-stone-900">{titolo}</h2>
        <p className="mb-4 text-xs text-stone-500">
          {firma?._da && firma._il ? `Ultima modifica: ${firma._da}, ${formattaDataOra(firma._il)}` : '\u00a0'}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          {onElimina ? (
            <button
              type="button"
              className={`${btn} text-red-700 hover:bg-red-50`}
              onClick={() => confirm('Eliminare definitivamente?') && onElimina()}
            >
              Elimina
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className={btnSecondario} onClick={onChiudi}>
              Annulla
            </button>
            <button type="submit" className={btnPrimario}>
              Salva
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function Vuoto({ testo, azione }: { testo: string; azione?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">
      <p>{testo}</p>
      {azione ? <div className="mt-4">{azione}</div> : null}
    </div>
  )
}

function BadgeData({ data, preavviso }: { data: string; preavviso: number }) {
  if (!data) return <span className="text-stone-400">—</span>
  const u = urgenza(data, preavviso)
  return (
    <span className="inline-flex flex-col">
      <span className="text-sm text-stone-900">{formattaData(data)}</span>
      <span className={`mt-0.5 w-fit rounded px-1.5 py-0.5 text-[11px] font-semibold ${STILE_URGENZA[u].badge}`}>
        {descriviGiorni(data)}
      </span>
    </span>
  )
}

function Tabella({ intestazioni, children }: { intestazioni: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
          <tr>
            {intestazioni.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
    </div>
  )
}

function Barra({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>
}

// ---------- App ----------

export type PropsGestionale = {
  archivio?: Archivio
  utente?: Utente
  api?: string // indirizzo di api.php (solo versione online)
  onEsci?: () => void
}

type StatoSalvataggio = 'salvato' | 'in_corso' | 'errore'

export default function Gestionale({ archivio: archivioProp, utente, api, onEsci }: PropsGestionale) {
  const [archivio] = useState<Archivio>(() => archivioProp ?? new ArchivioLocale())
  const [dati, setDati] = useState<Dati>(datiVuoti)
  const [pronto, setPronto] = useState(false)
  const [errore, setErrore] = useState('')
  const [stato, setStato] = useState<StatoSalvataggio>('salvato')
  const [sezione, setSezione] = useState<Sezione>('scadenzario')
  // L'ultima versione che sappiamo essere uguale a quella salvata.
  const salvati = useRef<Dati | null>(null)

  useEffect(() => {
    archivio
      .carica()
      .then((d) => {
        salvati.current = d
        setDati(d)
        setPronto(true)
      })
      .catch((e: Error) => setErrore(e.message))
  }, [archivio])

  // Salvataggio automatico, poco dopo l'ultima modifica.
  useEffect(() => {
    if (!pronto || dati === salvati.current) return
    setStato('in_corso')
    const t = setTimeout(async () => {
      const inviato = dati
      try {
        const risposta = await archivio.salva(inviato)
        setDati((attuale) => {
          // Se nel frattempo hai modificato altro, lo riapplichiamo sopra.
          const nuovo = attuale === inviato ? risposta : unisci(inviato, attuale, risposta)
          if (attuale === inviato) {
            salvati.current = nuovo
            setStato('salvato')
          }
          return nuovo
        })
      } catch (e) {
        setStato('errore')
        if (e instanceof ErroreApi && e.stato === 401) onEsci?.()
      }
    }, 700)
    return () => clearTimeout(t)
  }, [dati, pronto, archivio, onEsci])

  // Versione online: ogni 30 secondi (e quando torni sulla scheda) controlla
  // se l'altra persona ha fatto modifiche.
  useEffect(() => {
    if (!pronto || !archivio.remoto) return
    const controlla = async () => {
      try {
        const nuovi = await archivio.novita()
        if (!nuovi) return
        setDati((attuale) => {
          const base = salvati.current
          if (!base || attuale === base) {
            salvati.current = nuovi
            return nuovi
          }
          return unisci(base, attuale, nuovi) // ci sono modifiche tue non ancora salvate
        })
      } catch (e) {
        if (e instanceof ErroreApi && e.stato === 401) onEsci?.()
      }
    }
    const intervallo = setInterval(controlla, 30_000)
    const visibile = () => document.visibilityState === 'visible' && controlla()
    document.addEventListener('visibilitychange', visibile)
    return () => {
      clearInterval(intervallo)
      document.removeEventListener('visibilitychange', visibile)
    }
  }, [pronto, archivio, onEsci])

  // Avvisa se chiudi la pagina con modifiche non ancora salvate.
  useEffect(() => {
    const avvisa = (e: BeforeUnloadEvent) => {
      if (salvati.current !== dati) e.preventDefault()
    }
    window.addEventListener('beforeunload', avvisa)
    return () => window.removeEventListener('beforeunload', avvisa)
  }, [dati])

  const aggiorna = (f: (d: Dati) => Dati) => setDati((d) => f(d))
  const scadenze = useMemo(() => tutteLeScadenze(dati), [dati])
  const preavviso = dati.impostazioni.giorniPreavviso
  const daGestire = scadenze.filter((s) => giorniA(s.data) <= preavviso).length

  if (errore)
    return (
      <div className="p-10 text-red-700">
        Impossibile caricare i dati: {errore}.{' '}
        <button className="underline" onClick={() => location.reload()}>
          Riprova
        </button>
      </div>
    )
  if (!pronto) return <div className="p-10 text-stone-500">Caricamento…</div>

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Gestionale scadenze</p>
            <h1 className="text-xl font-bold text-stone-900">{dati.impostazioni.nomeAssociazione}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {daGestire > 0 ? (
              <button
                className="rounded-full bg-red-600 px-3 py-1 text-sm font-semibold text-white"
                onClick={() => setSezione('scadenzario')}
              >
                {daGestire} da gestire
              </button>
            ) : null}
            {archivio.remoto ? (
              <span
                className={`text-xs font-semibold ${stato === 'errore' ? 'text-red-700' : 'text-stone-500'}`}
                title={stato === 'errore' ? 'Controlla la connessione: riproverò alla prossima modifica' : undefined}
              >
                {stato === 'salvato' ? '✓ Salvato' : stato === 'in_corso' ? 'Salvataggio…' : '⚠️ Non salvato'}
              </span>
            ) : null}
            {utente ? (
              <span className="flex items-center gap-2 text-sm text-stone-700">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-900 text-xs font-bold text-white">
                  {utente.nome.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline">{utente.nome}</span>
                <button className={btnPiccolo} onClick={onEsci}>
                  Esci
                </button>
              </span>
            ) : null}
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
          {SEZIONI.map((s) => (
            <button
              key={s.id}
              onClick={() => setSezione(s.id)}
              className={`whitespace-nowrap border-b-[3px] px-3 py-2.5 text-sm font-semibold ${
                sezione === s.id ? 'border-stone-900 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {s.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {sezione === 'scadenzario' && <Scadenzario dati={dati} scadenze={scadenze} aggiorna={aggiorna} vai={setSezione} />}
        {sezione === 'soci' && <SezioneSoci dati={dati} aggiorna={aggiorna} />}
        {sezione === 'corsi' && <SezioneCorsi dati={dati} aggiorna={aggiorna} />}
        {sezione === 'movimenti' && <SezioneMovimenti dati={dati} aggiorna={aggiorna} />}
        {sezione === 'adempimenti' && <SezioneAdempimenti dati={dati} aggiorna={aggiorna} />}
        {sezione === 'impostazioni' && <SezioneImpostazioni dati={dati} setDati={setDati} api={archivio.remoto ? api : undefined} />}
      </main>
    </div>
  )
}

type PropsSezione = { dati: Dati; aggiorna: (f: (d: Dati) => Dati) => void }

// ---------- Scadenzario ----------

// Rinnovo rapido: sposta la scadenza di 12 mesi a partire dalla vecchia data
// (o da oggi, se era già scaduta).
const rinnova = (data: string) => aggiungiMesi(data < oggiISO() ? oggiISO() : data, 12)

function Scadenzario({
  dati,
  scadenze,
  aggiorna,
  vai,
}: PropsSezione & { scadenze: Scadenza[]; vai: (s: Sezione) => void }) {
  const [filtro, setFiltro] = useState<TipoScadenza | 'tutte'>('tutte')
  const [orizzonte, setOrizzonte] = useState<number>(90)
  const { giorniPreavviso: preavviso, nomeAssociazione } = dati.impostazioni

  const visibili = scadenze.filter(
    (s) => (filtro === 'tutte' || s.tipo === filtro) && giorniA(s.data) <= orizzonte,
  )
  const conta = (u: Urgenza) => scadenze.filter((s) => urgenza(s.data, preavviso) === u).length

  const anno = new Date().getFullYear().toString()
  const pagati = dati.movimenti.filter((m) => m.stato === 'pagato' && m.data.startsWith(anno))
  const entrate = pagati.filter((m) => m.tipo === 'entrata').reduce((a, m) => a + m.importo, 0)
  const uscite = pagati.filter((m) => m.tipo === 'uscita').reduce((a, m) => a + m.importo, 0)

  const segnaFatto = (s: Scadenza) => {
    aggiorna((d) => {
      switch (s.tipo) {
        case 'certificato':
          return { ...d, soci: d.soci.map((x) => (x.id === s.riferimentoId ? { ...x, scadenzaCertificato: rinnova(x.scadenzaCertificato) } : x)) }
        case 'quota':
          return { ...d, soci: d.soci.map((x) => (x.id === s.riferimentoId ? { ...x, scadenzaQuota: rinnova(x.scadenzaQuota) } : x)) }
        case 'corso':
          return { ...d, corsi: d.corsi.map((x) => (x.id === s.riferimentoId ? { ...x, dataConseguimento: oggiISO(), scadenza: rinnova(x.scadenza) } : x)) }
        case 'pagamento':
        case 'incasso':
          return { ...d, movimenti: d.movimenti.map((x) => (x.id === s.riferimentoId ? { ...x, stato: 'pagato', data: oggiISO() } : x)) }
        case 'adempimento':
          return completaAdempimento(d, s.riferimentoId)
      }
    })
  }

  const etichettaFatto: Record<TipoScadenza, string> = {
    certificato: 'Rinnovato +1 anno',
    quota: 'Rinnovata +1 anno',
    corso: 'Rinnovato +1 anno',
    pagamento: 'Segna pagato',
    incasso: 'Segna incassato',
    adempimento: 'Fatto',
  }

  if (scadenze.length === 0 && dati.soci.length === 0 && dati.movimenti.length === 0) {
    return (
      <Vuoto
        testo="Nessun dato ancora. Inizia aggiungendo i soci, oppure carica dei dati di esempio per vedere come funziona."
        azione={
          <div className="flex flex-wrap justify-center gap-2">
            <button className={btnPrimario} onClick={() => vai('soci')}>
              Aggiungi il primo socio
            </button>
            <button className={btnSecondario} onClick={() => aggiorna(() => datiEsempio())}>
              Carica dati di esempio
            </button>
          </div>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Scadute" valore={conta('scaduto')} tono="text-red-700" />
        <Tile label="Entro 7 giorni" valore={conta('imminente')} tono="text-orange-700" />
        <Tile label={`Entro ${preavviso} giorni`} valore={conta('prossimo')} tono="text-amber-700" />
        <Tile label={`Entrate ${anno}`} valore={formattaEuro(entrate)} tono="text-emerald-700" />
        <Tile label={`Saldo ${anno}`} valore={formattaEuro(entrate - uscite)} tono={entrate - uscite < 0 ? 'text-red-700' : 'text-stone-900'} />
      </div>

      <div>
        <Barra>
          <select className={select} value={filtro} onChange={(e) => setFiltro(e.target.value as TipoScadenza | 'tutte')}>
            <option value="tutte">Tutte le scadenze</option>
            {Object.entries(ETICHETTA_TIPO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select className={select} value={orizzonte} onChange={(e) => setOrizzonte(Number(e.target.value))}>
            <option value={30}>Prossimi 30 giorni</option>
            <option value={90}>Prossimi 90 giorni</option>
            <option value={365}>Prossimo anno</option>
            <option value={100000}>Tutte</option>
          </select>
          <div className="ml-auto flex gap-2">
            <button
              className={btnSecondario}
              title="Scarica un file da importare in Google Calendar, iPhone o Outlook: riceverai gli avvisi sul telefono"
              onClick={() =>
                scaricaFile(
                  'scadenze-associazione.ics',
                  generaICS(scadenze.filter((s) => giorniA(s.data) >= -30), nomeAssociazione, preavviso),
                  'text/calendar',
                )
              }
            >
              📅 Esporta su calendario
            </button>
          </div>
        </Barra>

        {visibili.length === 0 ? (
          <Vuoto testo="Nessuna scadenza in questo periodo. 🎉" />
        ) : (
          <ul className="space-y-2">
            {visibili.map((s) => {
              const u = urgenza(s.data, preavviso)
              return (
                <li
                  key={s.chiave}
                  className={`flex flex-col gap-3 rounded-xl border border-l-4 border-stone-200 bg-white p-4 sm:flex-row sm:items-center ${STILE_URGENZA[u].bordo}`}
                >
                  <div className="w-32 shrink-0">
                    <BadgeData data={s.data} preavviso={preavviso} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{ETICHETTA_TIPO[s.tipo]}</p>
                    <p className="font-semibold text-stone-900">{s.titolo}</p>
                    <p className="text-sm text-stone-600">
                      {s.dettaglio}
                      {s.importo != null ? ` · ${formattaEuro(s.importo)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {s.email ? (
                      <a className={btnPiccolo} href={linkEmail(s, nomeAssociazione)}>
                        ✉️ Email
                      </a>
                    ) : null}
                    {s.telefono ? (
                      <a className={btnPiccolo} href={linkWhatsApp(s, nomeAssociazione)} target="_blank" rel="noreferrer">
                        💬 WhatsApp
                      </a>
                    ) : null}
                    <button className={btnPiccoloScuro} onClick={() => segnaFatto(s)}>
                      ✓ {etichettaFatto[s.tipo]}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

function Tile({ label, valore, tono }: { label: string; valore: ReactNode; tono: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tono}`}>{valore}</p>
    </div>
  )
}

const completaAdempimento = (d: Dati, id: string): Dati => {
  const a = d.adempimenti.find((x) => x.id === id)
  if (!a) return d
  const lista = d.adempimenti.map((x) => (x.id === id ? { ...x, completato: true } : x))
  const mesi = mesiRicorrenza[a.ricorrenza]
  if (mesi > 0) lista.push({ ...a, id: nuovoId(), completato: false, data: aggiungiMesi(a.data, mesi) })
  return { ...d, adempimenti: lista }
}

// ---------- Soci ----------

const socioVuoto = (): Socio => ({
  id: '',
  nome: '',
  cognome: '',
  email: '',
  telefono: '',
  tessera: '',
  tipoCertificato: 'non_agonistico',
  scadenzaCertificato: '',
  scadenzaQuota: '',
  note: '',
})

function SezioneSoci({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Socio | null>(null)
  const [cerca, setCerca] = useState('')
  const preavviso = dati.impostazioni.giorniPreavviso
  const lista = dati.soci
    .filter((s) => `${nomeCompleto(s)} ${s.tessera} ${s.email}`.toLowerCase().includes(cerca.toLowerCase()))
    .sort((a, b) => a.cognome.localeCompare(b.cognome))
  const senzaCertificato = dati.soci.filter((s) => s.tipoCertificato !== 'nessuno' && !s.scadenzaCertificato).length

  const salva = (s: Socio) => {
    aggiorna((d) => ({
      ...d,
      soci: s.id ? d.soci.map((x) => (x.id === s.id ? s : x)) : [...d.soci, { ...s, id: nuovoId() }],
    }))
    setModifica(null)
  }

  return (
    <div>
      <Barra>
        <input className={`${inputBase} w-full max-w-xs`} placeholder="Cerca socio…" value={cerca} onChange={(e) => setCerca(e.target.value)} />
        <div className="ml-auto flex gap-2">
          <button
            className={btnSecondario}
            onClick={() =>
              scaricaFile(
                'soci.csv',
                generaCSV(
                  ['Cognome', 'Nome', 'Tessera', 'Email', 'Telefono', 'Certificato', 'Scadenza certificato', 'Scadenza quota'],
                  dati.soci.map((s) => [s.cognome, s.nome, s.tessera, s.email, s.telefono, s.tipoCertificato, s.scadenzaCertificato, s.scadenzaQuota]),
                ),
                'text/csv',
              )
            }
          >
            Esporta CSV
          </button>
          <button className={btnPrimario} onClick={() => setModifica(socioVuoto())}>
            + Nuovo socio
          </button>
        </div>
      </Barra>
      {senzaCertificato > 0 ? (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ⚠️ {senzaCertificato} {senzaCertificato === 1 ? 'socio non ha' : 'soci non hanno'} la data del certificato medico.
        </p>
      ) : null}
      {lista.length === 0 ? (
        <Vuoto testo={cerca ? 'Nessun socio trovato.' : 'Nessun socio registrato.'} />
      ) : (
        <Tabella intestazioni={['Socio', 'Contatti', 'Certificato medico', 'Quota associativa', '']}>
          {lista.map((s) => (
            <tr key={s.id} className="hover:bg-stone-50">
              <td className="px-4 py-3">
                <p className="font-semibold text-stone-900">{nomeCompleto(s)}</p>
                {s.tessera ? <p className="text-xs text-stone-500">Tessera {s.tessera}</p> : null}
              </td>
              <td className="px-4 py-3 text-xs text-stone-600">
                <p>{s.email}</p>
                <p>{s.telefono}</p>
              </td>
              <td className="px-4 py-3">
                {s.tipoCertificato === 'nessuno' ? (
                  <span className="text-xs text-stone-400">Non richiesto</span>
                ) : (
                  <div>
                    <BadgeData data={s.scadenzaCertificato} preavviso={preavviso} />
                    <p className="text-[11px] text-stone-500">{s.tipoCertificato === 'agonistico' ? 'Agonistico' : 'Non agonistico'}</p>
                  </div>
                )}
              </td>
              <td className="px-4 py-3">
                <BadgeData data={s.scadenzaQuota} preavviso={preavviso} />
              </td>
              <td className="px-4 py-3 text-right">
                <button className={btnPiccolo} onClick={() => setModifica(s)}>
                  Modifica
                </button>
              </td>
            </tr>
          ))}
        </Tabella>
      )}
      {modifica ? (
        <FormSocio
          iniziale={modifica}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, soci: d.soci.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
    </div>
  )
}

function FormSocio({
  iniziale,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Socio
  onChiudi: () => void
  onSalva: (s: Socio) => void
  onElimina?: () => void
}) {
  const [s, set] = useState(iniziale)
  const c = <K extends keyof Socio>(k: K, v: Socio[K]) => set((p) => ({ ...p, [k]: v }))
  return (
    <Modale titolo={iniziale.id ? 'Modifica socio' : 'Nuovo socio'} onChiudi={onChiudi} onSalva={() => onSalva(s)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Nome">
        <input className={input} required value={s.nome} onChange={(e) => c('nome', e.target.value)} />
      </Campo>
      <Campo label="Cognome">
        <input className={input} required value={s.cognome} onChange={(e) => c('cognome', e.target.value)} />
      </Campo>
      <Campo label="Email">
        <input className={input} type="email" value={s.email} onChange={(e) => c('email', e.target.value)} />
      </Campo>
      <Campo label="Telefono (per WhatsApp)">
        <input className={input} type="tel" value={s.telefono} onChange={(e) => c('telefono', e.target.value)} />
      </Campo>
      <Campo label="N. tessera">
        <input className={input} value={s.tessera} onChange={(e) => c('tessera', e.target.value)} />
      </Campo>
      <Campo label="Tipo certificato medico">
        <select className={input} value={s.tipoCertificato} onChange={(e) => c('tipoCertificato', e.target.value as Socio['tipoCertificato'])}>
          <option value="non_agonistico">Non agonistico</option>
          <option value="agonistico">Agonistico</option>
          <option value="nessuno">Non richiesto</option>
        </select>
      </Campo>
      <Campo label="Scadenza certificato">
        <input className={input} type="date" value={s.scadenzaCertificato} onChange={(e) => c('scadenzaCertificato', e.target.value)} />
      </Campo>
      <Campo label="Scadenza quota associativa">
        <input className={input} type="date" value={s.scadenzaQuota} onChange={(e) => c('scadenzaQuota', e.target.value)} />
      </Campo>
      <Campo label="Note" largo>
        <textarea className={input} rows={2} value={s.note} onChange={(e) => c('note', e.target.value)} />
      </Campo>
    </Modale>
  )
}

// ---------- Corsi ----------

const corsoVuoto = (): Corso => ({ id: '', titolo: '', partecipante: '', ente: '', dataConseguimento: '', scadenza: '', note: '' })

function SezioneCorsi({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Corso | null>(null)
  const preavviso = dati.impostazioni.giorniPreavviso
  const lista = [...dati.corsi].sort((a, b) => (a.scadenza || '9999').localeCompare(b.scadenza || '9999'))
  const salva = (c: Corso) => {
    aggiorna((d) => ({ ...d, corsi: c.id ? d.corsi.map((x) => (x.id === c.id ? c : x)) : [...d.corsi, { ...c, id: nuovoId() }] }))
    setModifica(null)
  }
  return (
    <div>
      <Barra>
        <p className="text-sm text-stone-600">Brevetti, abilitazioni e formazione obbligatoria di istruttori e volontari.</p>
        <button className={`${btnPrimario} ml-auto`} onClick={() => setModifica(corsoVuoto())}>
          + Nuovo corso
        </button>
      </Barra>
      {lista.length === 0 ? (
        <Vuoto testo="Nessun corso registrato. Aggiungi ad esempio BLSD, primo soccorso, antincendio, brevetti istruttore." />
      ) : (
        <Tabella intestazioni={['Corso / brevetto', 'Persona', 'Conseguito', 'Scadenza', '']}>
          {lista.map((c) => (
            <tr key={c.id} className="hover:bg-stone-50">
              <td className="px-4 py-3">
                <p className="font-semibold text-stone-900">{c.titolo}</p>
                {c.ente ? <p className="text-xs text-stone-500">{c.ente}</p> : null}
              </td>
              <td className="px-4 py-3">{c.partecipante}</td>
              <td className="px-4 py-3 text-stone-600">{formattaData(c.dataConseguimento)}</td>
              <td className="px-4 py-3">
                <BadgeData data={c.scadenza} preavviso={preavviso} />
              </td>
              <td className="px-4 py-3 text-right">
                <button className={btnPiccolo} onClick={() => setModifica(c)}>
                  Modifica
                </button>
              </td>
            </tr>
          ))}
        </Tabella>
      )}
      {modifica ? (
        <FormCorso
          iniziale={modifica}
          persone={dati.soci.map(nomeCompleto)}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, corsi: d.corsi.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
    </div>
  )
}

function FormCorso({
  iniziale,
  persone,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Corso
  persone: string[]
  onChiudi: () => void
  onSalva: (c: Corso) => void
  onElimina?: () => void
}) {
  const [c, set] = useState(iniziale)
  const u = <K extends keyof Corso>(k: K, v: Corso[K]) => set((p) => ({ ...p, [k]: v }))
  return (
    <Modale titolo={iniziale.id ? 'Modifica corso' : 'Nuovo corso'} onChiudi={onChiudi} onSalva={() => onSalva(c)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Corso / brevetto" largo>
        <input className={input} required list="corsi-comuni" value={c.titolo} onChange={(e) => u('titolo', e.target.value)} />
        <datalist id="corsi-comuni">
          {['BLSD (defibrillatore)', 'Primo soccorso', 'Antincendio', 'Brevetto istruttore', 'Allenatore', 'Arbitro / giudice', 'HACCP', 'Sicurezza sul lavoro'].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </Campo>
      <Campo label="Persona">
        <input className={input} required list="persone" value={c.partecipante} onChange={(e) => u('partecipante', e.target.value)} />
        <datalist id="persone">
          {persone.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </Campo>
      <Campo label="Ente formatore">
        <input className={input} value={c.ente} onChange={(e) => u('ente', e.target.value)} />
      </Campo>
      <Campo label="Data conseguimento">
        <input className={input} type="date" value={c.dataConseguimento} onChange={(e) => u('dataConseguimento', e.target.value)} />
      </Campo>
      <Campo label="Scadenza / rinnovo">
        <input className={input} type="date" value={c.scadenza} onChange={(e) => u('scadenza', e.target.value)} />
        {c.dataConseguimento ? (
          <span className="flex gap-1">
            {[12, 24, 36].map((m) => (
              <button key={m} type="button" className={btnPiccolo} onClick={() => u('scadenza', aggiungiMesi(c.dataConseguimento, m))}>
                +{m / 12} {m === 12 ? 'anno' : 'anni'}
              </button>
            ))}
          </span>
        ) : null}
      </Campo>
      <Campo label="Note" largo>
        <textarea className={input} rows={2} value={c.note} onChange={(e) => u('note', e.target.value)} />
      </Campo>
    </Modale>
  )
}

// ---------- Movimenti ----------

const movimentoVuoto = (): Movimento => ({
  id: '',
  tipo: 'entrata',
  stato: 'pagato',
  data: oggiISO(),
  categoria: CATEGORIE_ENTRATA[0] ?? '',
  descrizione: '',
  controparte: '',
  metodo: 'Bonifico',
  importo: 0,
})

function SezioneMovimenti({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Movimento | null>(null)
  const [filtro, setFiltro] = useState<'tutti' | 'entrata' | 'uscita' | 'da_pagare'>('tutti')
  const anni = Array.from(new Set(dati.movimenti.map((m) => m.data.slice(0, 4)))).sort().reverse()
  const [anno, setAnno] = useState<string>(new Date().getFullYear().toString())

  const delAnno = dati.movimenti.filter((m) => anno === 'tutti' || m.data.startsWith(anno))
  const lista = delAnno
    .filter((m) => (filtro === 'tutti' ? true : filtro === 'da_pagare' ? m.stato === 'da_pagare' : m.tipo === filtro))
    .sort((a, b) => b.data.localeCompare(a.data))
  const somma = (t: Movimento['tipo'], s: Movimento['stato']) =>
    delAnno.filter((m) => m.tipo === t && m.stato === s).reduce((a, m) => a + m.importo, 0)
  const entrate = somma('entrata', 'pagato')
  const uscite = somma('uscita', 'pagato')

  // Riepilogo per categoria (utile per il rendiconto annuale)
  const perCategoria = useMemo(() => {
    const mappa = new Map<string, { entrate: number; uscite: number }>()
    for (const m of delAnno.filter((x) => x.stato === 'pagato')) {
      const v = mappa.get(m.categoria) ?? { entrate: 0, uscite: 0 }
      if (m.tipo === 'entrata') v.entrate += m.importo
      else v.uscite += m.importo
      mappa.set(m.categoria, v)
    }
    return [...mappa.entries()].sort((a, b) => b[1].entrate + b[1].uscite - (a[1].entrate + a[1].uscite))
  }, [delAnno])

  const salva = (m: Movimento) => {
    aggiorna((d) => ({ ...d, movimenti: m.id ? d.movimenti.map((x) => (x.id === m.id ? m : x)) : [...d.movimenti, { ...m, id: nuovoId() }] }))
    setModifica(null)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Entrate ricevute" valore={formattaEuro(entrate)} tono="text-emerald-700" />
        <Tile label="Uscite effettuate" valore={formattaEuro(uscite)} tono="text-red-700" />
        <Tile label="Saldo" valore={formattaEuro(entrate - uscite)} tono={entrate - uscite < 0 ? 'text-red-700' : 'text-stone-900'} />
        <Tile
          label="Da incassare / da pagare"
          valore={
            <span className="text-lg">
              <span className="text-emerald-700">+{formattaEuro(somma('entrata', 'da_pagare'))}</span>{' '}
              <span className="text-red-700">−{formattaEuro(somma('uscita', 'da_pagare'))}</span>
            </span>
          }
          tono=""
        />
      </div>

      <div>
        <Barra>
          <select className={select} value={anno} onChange={(e) => setAnno(e.target.value)}>
            {Array.from(new Set([new Date().getFullYear().toString(), ...anni])).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            <option value="tutti">Tutti gli anni</option>
          </select>
          <select className={select} value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="tutti">Tutti i movimenti</option>
            <option value="entrata">Solo entrate</option>
            <option value="uscita">Solo uscite</option>
            <option value="da_pagare">Da pagare / incassare</option>
          </select>
          <div className="ml-auto flex gap-2">
            <button
              className={btnSecondario}
              onClick={() =>
                scaricaFile(
                  `prima-nota-${anno}.csv`,
                  generaCSV(
                    ['Data', 'Tipo', 'Stato', 'Categoria', 'Descrizione', 'Controparte', 'Metodo', 'Importo'],
                    lista.map((m) => [m.data, m.tipo, m.stato === 'pagato' ? 'pagato' : 'da pagare', m.categoria, m.descrizione, m.controparte, m.metodo, m.tipo === 'uscita' ? -m.importo : m.importo]),
                  ),
                  'text/csv',
                )
              }
            >
              Esporta prima nota
            </button>
            <button className={btnPrimario} onClick={() => setModifica(movimentoVuoto())}>
              + Nuovo movimento
            </button>
          </div>
        </Barra>
        {lista.length === 0 ? (
          <Vuoto testo="Nessun movimento in questo periodo." />
        ) : (
          <Tabella intestazioni={['Data', 'Descrizione', 'Categoria', 'Metodo', 'Importo', '']}>
            {lista.map((m) => (
              <tr key={m.id} className="hover:bg-stone-50">
                <td className="px-4 py-3">
                  {m.stato === 'da_pagare' ? <BadgeData data={m.data} preavviso={dati.impostazioni.giorniPreavviso} /> : formattaData(m.data)}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-stone-900">{m.descrizione}</p>
                  <p className="text-xs text-stone-500">
                    {m.controparte}
                    {m.stato === 'da_pagare' ? (
                      <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        {m.tipo === 'entrata' ? 'da incassare' : 'da pagare'}
                      </span>
                    ) : null}
                  </p>
                </td>
                <td className="px-4 py-3 text-stone-600">{m.categoria}</td>
                <td className="px-4 py-3 text-stone-600">{m.metodo}</td>
                <td className={`px-4 py-3 font-semibold tabular-nums ${m.tipo === 'entrata' ? 'text-emerald-700' : 'text-red-700'}`}>
                  {m.tipo === 'entrata' ? '+' : '−'}
                  {formattaEuro(m.importo)}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="flex justify-end gap-1">
                    {m.stato === 'da_pagare' ? (
                      <button
                        className={btnPiccolo}
                        onClick={() => salva({ ...m, stato: 'pagato', data: oggiISO() })}
                      >
                        ✓ {m.tipo === 'entrata' ? 'Incassato' : 'Pagato'}
                      </button>
                    ) : null}
                    <button className={btnPiccolo} onClick={() => setModifica(m)}>
                      Modifica
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </Tabella>
        )}
      </div>

      {perCategoria.length > 0 ? (
        <div>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-stone-500">Riepilogo per categoria ({anno === 'tutti' ? 'tutti gli anni' : anno})</h2>
          <Tabella intestazioni={['Categoria', 'Entrate', 'Uscite']}>
            {perCategoria.map(([cat, v]) => (
              <tr key={cat}>
                <td className="px-4 py-2">{cat}</td>
                <td className="px-4 py-2 tabular-nums text-emerald-700">{v.entrate ? formattaEuro(v.entrate) : '—'}</td>
                <td className="px-4 py-2 tabular-nums text-red-700">{v.uscite ? formattaEuro(v.uscite) : '—'}</td>
              </tr>
            ))}
          </Tabella>
        </div>
      ) : null}

      {modifica ? (
        <FormMovimento
          iniziale={modifica}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, movimenti: d.movimenti.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
    </div>
  )
}

function FormMovimento({
  iniziale,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Movimento
  onChiudi: () => void
  onSalva: (m: Movimento) => void
  onElimina?: () => void
}) {
  const [m, set] = useState(iniziale)
  const u = <K extends keyof Movimento>(k: K, v: Movimento[K]) => set((p) => ({ ...p, [k]: v }))
  const categorie = m.tipo === 'entrata' ? CATEGORIE_ENTRATA : CATEGORIE_USCITA
  return (
    <Modale titolo={iniziale.id ? 'Modifica movimento' : 'Nuovo movimento'} onChiudi={onChiudi} onSalva={() => onSalva(m)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Tipo">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
          {(['entrata', 'uscita'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`rounded-md py-1.5 text-sm font-semibold ${m.tipo === t ? 'bg-white text-stone-900 shadow' : 'text-stone-500'}`}
              onClick={() => set((p) => ({ ...p, tipo: t, categoria: (t === 'entrata' ? CATEGORIE_ENTRATA : CATEGORIE_USCITA)[0] ?? '' }))}
            >
              {t === 'entrata' ? 'Entrata' : 'Uscita'}
            </button>
          ))}
        </div>
      </Campo>
      <Campo label="Stato">
        <select className={input} value={m.stato} onChange={(e) => u('stato', e.target.value as Movimento['stato'])}>
          <option value="pagato">{m.tipo === 'entrata' ? 'Ricevuto' : 'Pagato'}</option>
          <option value="da_pagare">{m.tipo === 'entrata' ? 'Da incassare' : 'Da pagare'}</option>
        </select>
      </Campo>
      <Campo label="Descrizione" largo>
        <input className={input} required value={m.descrizione} onChange={(e) => u('descrizione', e.target.value)} />
      </Campo>
      <Campo label="Importo (€)">
        <input
          className={input}
          required
          type="number"
          min="0"
          step="0.01"
          value={m.importo || ''}
          onChange={(e) => u('importo', Number(e.target.value))}
        />
      </Campo>
      <Campo label={m.stato === 'pagato' ? 'Data' : 'Scadenza'}>
        <input className={input} required type="date" value={m.data} onChange={(e) => u('data', e.target.value)} />
      </Campo>
      <Campo label="Categoria">
        <select className={input} value={m.categoria} onChange={(e) => u('categoria', e.target.value)}>
          {[...new Set([...categorie, m.categoria])].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </Campo>
      <Campo label="Metodo">
        <select className={input} value={m.metodo} onChange={(e) => u('metodo', e.target.value)}>
          {METODI.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </Campo>
      <Campo label={m.tipo === 'entrata' ? 'Da chi' : 'A chi'} largo>
        <input className={input} value={m.controparte} onChange={(e) => u('controparte', e.target.value)} />
      </Campo>
    </Modale>
  )
}

// ---------- Adempimenti ----------

const adempimentoVuoto = (): Adempimento => ({
  id: '',
  titolo: '',
  categoria: CATEGORIE_ADEMPIMENTO[0] ?? '',
  data: '',
  ricorrenza: 'annuale',
  completato: false,
  note: '',
})

function SezioneAdempimenti({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Adempimento | null>(null)
  const [mostraCompletati, setMostraCompletati] = useState(false)
  const lista = dati.adempimenti
    .filter((a) => mostraCompletati || !a.completato)
    .sort((a, b) => a.data.localeCompare(b.data))
  const salva = (a: Adempimento) => {
    aggiorna((d) => ({ ...d, adempimenti: a.id ? d.adempimenti.map((x) => (x.id === a.id ? a : x)) : [...d.adempimenti, { ...a, id: nuovoId() }] }))
    setModifica(null)
  }
  return (
    <div>
      <Barra>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          <input type="checkbox" checked={mostraCompletati} onChange={(e) => setMostraCompletati(e.target.checked)} />
          Mostra completati
        </label>
        <button className={`${btnPrimario} ml-auto`} onClick={() => setModifica(adempimentoVuoto())}>
          + Nuovo adempimento
        </button>
      </Barra>
      {lista.length === 0 ? (
        <Vuoto testo="Nessun adempimento. Esempi: rinnovo assicurazione, riaffiliazione, bilancio RUNTS, assemblea soci, 5x1000, rinnovo convenzione palestra." />
      ) : (
        <Tabella intestazioni={['Scadenza', 'Adempimento', 'Ricorrenza', '']}>
          {lista.map((a) => (
            <tr key={a.id} className={`hover:bg-stone-50 ${a.completato ? 'opacity-50' : ''}`}>
              <td className="px-4 py-3">{a.completato ? formattaData(a.data) : <BadgeData data={a.data} preavviso={dati.impostazioni.giorniPreavviso} />}</td>
              <td className="px-4 py-3">
                <p className={`font-semibold text-stone-900 ${a.completato ? 'line-through' : ''}`}>{a.titolo}</p>
                <p className="text-xs text-stone-500">{a.categoria}</p>
              </td>
              <td className="px-4 py-3 capitalize text-stone-600">{a.ricorrenza}</td>
              <td className="px-4 py-3 text-right">
                <span className="flex justify-end gap-1">
                  {!a.completato ? (
                    <button className={btnPiccolo} onClick={() => aggiorna((d) => completaAdempimento(d, a.id))}>
                      ✓ Fatto
                    </button>
                  ) : null}
                  <button className={btnPiccolo} onClick={() => setModifica(a)}>
                    Modifica
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </Tabella>
      )}
      <p className="mt-3 text-xs text-stone-500">Quando segni come fatto un adempimento ricorrente, viene creata automaticamente la scadenza successiva.</p>
      {modifica ? (
        <FormAdempimento
          iniziale={modifica}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, adempimenti: d.adempimenti.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
    </div>
  )
}

function FormAdempimento({
  iniziale,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Adempimento
  onChiudi: () => void
  onSalva: (a: Adempimento) => void
  onElimina?: () => void
}) {
  const [a, set] = useState(iniziale)
  const u = <K extends keyof Adempimento>(k: K, v: Adempimento[K]) => set((p) => ({ ...p, [k]: v }))
  return (
    <Modale titolo={iniziale.id ? 'Modifica adempimento' : 'Nuovo adempimento'} onChiudi={onChiudi} onSalva={() => onSalva(a)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Adempimento" largo>
        <input className={input} required value={a.titolo} onChange={(e) => u('titolo', e.target.value)} />
      </Campo>
      <Campo label="Categoria">
        <select className={input} value={a.categoria} onChange={(e) => u('categoria', e.target.value)}>
          {CATEGORIE_ADEMPIMENTO.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </Campo>
      <Campo label="Scadenza">
        <input className={input} required type="date" value={a.data} onChange={(e) => u('data', e.target.value)} />
      </Campo>
      <Campo label="Si ripete">
        <select className={input} value={a.ricorrenza} onChange={(e) => u('ricorrenza', e.target.value as Adempimento['ricorrenza'])}>
          <option value="nessuna">Una volta sola</option>
          <option value="mensile">Ogni mese</option>
          <option value="trimestrale">Ogni 3 mesi</option>
          <option value="annuale">Ogni anno</option>
        </select>
      </Campo>
      <Campo label="Stato">
        <label className="flex items-center gap-2 py-2 text-sm">
          <input type="checkbox" checked={a.completato} onChange={(e) => u('completato', e.target.checked)} /> Completato
        </label>
      </Campo>
      <Campo label="Note" largo>
        <textarea className={input} rows={2} value={a.note} onChange={(e) => u('note', e.target.value)} />
      </Campo>
    </Modale>
  )
}

// ---------- Impostazioni ----------

const formattaDataOra = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function SezioneAccount({ api }: { api: string }) {
  const [vecchia, setVecchia] = useState('')
  const [nuova, setNuova] = useState('')
  const [conferma, setConferma] = useState('')
  const [messaggio, setMessaggio] = useState<{ ok: boolean; testo: string } | null>(null)
  const [registro, setRegistro] = useState<VoceRegistro[] | null>(null)

  useEffect(() => {
    chiamaApi<{ voci: VoceRegistro[] }>(api, 'registro')
      .then((r) => setRegistro(r.voci))
      .catch(() => setRegistro([]))
  }, [api])

  const cambia = async () => {
    if (nuova !== conferma) return setMessaggio({ ok: false, testo: 'Le due password nuove non coincidono.' })
    try {
      await chiamaApi(api, 'password', { vecchia, nuova })
      setMessaggio({ ok: true, testo: 'Password cambiata.' })
      setVecchia('')
      setNuova('')
      setConferma('')
    } catch (e) {
      setMessaggio({ ok: false, testo: (e as Error).message })
    }
  }

  return (
    <>
      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-4 font-bold text-stone-900">La tua password</h2>
        <form
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault()
            cambia()
          }}
        >
          <Campo label="Password attuale">
            <input className={input} type="password" autoComplete="current-password" required value={vecchia} onChange={(e) => setVecchia(e.target.value)} />
          </Campo>
          <Campo label="Nuova (min. 10 caratteri)">
            <input className={input} type="password" autoComplete="new-password" required minLength={10} value={nuova} onChange={(e) => setNuova(e.target.value)} />
          </Campo>
          <Campo label="Ripeti la nuova">
            <input className={input} type="password" autoComplete="new-password" required value={conferma} onChange={(e) => setConferma(e.target.value)} />
          </Campo>
          <div className="flex items-center gap-3 sm:col-span-3">
            <button type="submit" className={btnPrimario}>
              Cambia password
            </button>
            {messaggio ? <span className={`text-sm ${messaggio.ok ? 'text-emerald-700' : 'text-red-700'}`}>{messaggio.testo}</span> : null}
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-1 font-bold text-stone-900">Registro attività</h2>
        <p className="mb-4 text-sm text-stone-600">Chi ha modificato cosa, dalle più recenti.</p>
        {registro === null ? (
          <p className="text-sm text-stone-500">Caricamento…</p>
        ) : registro.length === 0 ? (
          <p className="text-sm text-stone-500">Nessuna attività registrata.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto text-sm">
            {registro.map((v, i) => (
              <li key={i} className="flex gap-3 py-2">
                <span className="w-36 shrink-0 text-xs text-stone-500">{formattaDataOra(v.il)}</span>
                <span className="w-24 shrink-0 font-semibold text-stone-900">{v.da}</span>
                <span className="text-stone-700">{v.azione}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function SezioneImpostazioni({ dati, setDati, api }: { dati: Dati; setDati: (d: Dati) => void; api?: string }) {
  const file = useRef<HTMLInputElement>(null)
  const imp = dati.impostazioni
  const setImp = (p: Partial<typeof imp>) => setDati({ ...dati, impostazioni: { ...imp, ...p } })

  const importa = async (f: File) => {
    try {
      const nuovi = normalizza(JSON.parse(await f.text()))
      if (confirm(`Sostituire i dati attuali con il backup (${nuovi.soci.length} soci, ${nuovi.movimenti.length} movimenti)?`)) setDati(nuovi)
    } catch {
      alert('Il file non è un backup valido.')
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-4 font-bold text-stone-900">Associazione</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Nome associazione">
            <input className={input} value={imp.nomeAssociazione} onChange={(e) => setImp({ nomeAssociazione: e.target.value })} />
          </Campo>
          <Campo label="Preavviso scadenze (giorni)">
            <input
              className={input}
              type="number"
              min={1}
              max={365}
              value={imp.giorniPreavviso}
              onChange={(e) => setImp({ giorniPreavviso: Math.max(1, Number(e.target.value) || 30) })}
            />
          </Campo>
        </div>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-1 font-bold text-stone-900">Backup dei dati</h2>
        <p className="mb-4 text-sm text-stone-600">
          {api
            ? 'I dati sono sul server, che ne conserva anche una copia al giorno. Puoi comunque scaricare un backup da tenere sul tuo computer.'
            : 'I dati sono salvati solo in questo browser. Scarica un backup regolarmente e usalo per spostarli su un altro computer.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimario} onClick={() => scaricaFile(`backup-associazione-${oggiISO()}.json`, JSON.stringify(dati, null, 2), 'application/json')}>
            Scarica backup
          </button>
          <button className={btnSecondario} onClick={() => file.current?.click()}>
            Ripristina da backup
          </button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importa(e.target.files[0])} />
        </div>
      </section>

      {api ? <SezioneAccount api={api} /> : null}

      <section className="rounded-xl border border-red-200 bg-white p-5">
        <h2 className="mb-4 font-bold text-red-800">Zona pericolosa</h2>
        <div className="flex flex-wrap gap-2">
          <button className={btnSecondario} onClick={() => confirm('Sostituire tutti i dati con quelli di esempio?') && setDati(datiEsempio())}>
            Carica dati di esempio
          </button>
          <button
            className={`${btn} border border-red-300 text-red-700 hover:bg-red-50`}
            onClick={() => confirm('Cancellare TUTTI i dati? Operazione irreversibile.') && setDati({ ...datiVuoti(), impostazioni: imp })}
          >
            Cancella tutti i dati
          </button>
        </div>
      </section>
    </div>
  )
}
