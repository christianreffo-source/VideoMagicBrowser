'use client'

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  Adempimento,
  CATEGORIE_ADEMPIMENTO,
  CATEGORIE_ENTRATA,
  CATEGORIE_USCITA,
  Corso,
  Contatto,
  Dati,
  ETICHETTA_CORSO,
  ETICHETTA_QUALIFICA,
  ETICHETTA_STATO_CONTATTO,
  Esame,
  Firma,
  PROMEMORIA_PREDEFINITI,
  QualificaSocio,
  RegolaPromemoria,
  StatoContatto,
  attivo,
  esamiDi,
  eta,
  gradoAttualeDi,
  CINTURA_BIANCA,
  ETICHETTA_GRUPPO,
  Gruppo,
  gruppoDi,
  prossimoGrado,
  scalaGradi,
  prossimoNumero,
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
  oggettoPromemoria,
  testoPromemoria,
  NOTA_MINORENNI,
  agonisticaPerEta,
  tipoCertificatoDi,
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
import { ImportaMovimenti, Importazione } from './Importa'
import { Archivio, ArchivioLocale, ErroreApi, Utente, VoceRegistro, chiamaApi } from './archivio'

type Sezione = 'scadenzario' | 'contatti' | 'soci' | 'esami' | 'corsi' | 'movimenti' | 'adempimenti' | 'impostazioni'

const SEZIONI: { id: Sezione; label: string }[] = [
  { id: 'scadenzario', label: 'Scadenzario' },
  { id: 'contatti', label: 'Contatti' },
  { id: 'soci', label: 'Libro soci' },
  { id: 'esami', label: 'Esami e gradi' },
  { id: 'corsi', label: 'Corsi e brevetti' },
  { id: 'movimenti', label: 'Bilancio' },
  { id: 'adempimenti', label: 'Adempimenti' },
  { id: 'impostazioni', label: 'Impostazioni' },
]

// Sezioni nascoste finché non si attivano nelle impostazioni.
const SEZIONI_EXTRA: Sezione[] = ['movimenti']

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
  const nuoviContatti = dati.contatti.filter((c) => c.stato === 'nuovo').length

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
    <div className="min-h-screen bg-stone-50 print:bg-white">
      <header className="border-b border-stone-200 bg-white print:hidden">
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
          {SEZIONI.filter((s) => dati.impostazioni.sezioniExtra || !SEZIONI_EXTRA.includes(s.id)).map((s) => (
            <button
              key={s.id}
              onClick={() => setSezione(s.id)}
              className={`whitespace-nowrap border-b-[3px] px-3 py-2.5 text-sm font-semibold ${
                sezione === s.id ? 'border-stone-900 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {s.label}
              {s.id === 'contatti' && nuoviContatti > 0 ? (
                <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] text-white">{nuoviContatti}</span>
              ) : null}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        {sezione === 'scadenzario' && <Scadenzario dati={dati} scadenze={scadenze} aggiorna={aggiorna} vai={setSezione} api={archivio.remoto ? api : undefined} />}
        {sezione === 'contatti' && <SezioneContatti dati={dati} aggiorna={aggiorna} remoto={archivio.remoto} />}
        {sezione === 'soci' && <SezioneSoci dati={dati} aggiorna={aggiorna} />}
        {sezione === 'esami' && <SezioneEsami dati={dati} aggiorna={aggiorna} />}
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
  api,
}: PropsSezione & { scadenze: Scadenza[]; vai: (s: Sezione) => void; api?: string }) {
  const [invii, setInvii] = useState<Record<string, 'invio' | 'inviata'>>({})
  // Sul server l'email parte direttamente; nella demo si apre il programma di posta.
  const inviaEmail = async (s: Scadenza, associazione: string) => {
    if (!api || !confirm(`Inviare a ${s.dettaglio} (${s.email}) questa email?\n\n${testoPromemoria(s, associazione)}`)) return
    setInvii((p) => ({ ...p, [s.chiave]: 'invio' }))
    try {
      await chiamaApi(api, 'inviaPromemoria', { socioId: s.riferimentoId, oggetto: oggettoPromemoria(s), testo: testoPromemoria(s, associazione) })
      setInvii((p) => ({ ...p, [s.chiave]: 'inviata' }))
    } catch (e) {
      setInvii((p) => {
        const resto = { ...p }
        delete resto[s.chiave]
        return resto
      })
      alert((e as Error).message)
    }
  }
  const [filtro, setFiltro] = useState<TipoScadenza | 'tutte'>('tutte')
  const [orizzonte, setOrizzonte] = useState<number>(90)
  const { giorniPreavviso: preavviso, nomeAssociazione } = dati.impostazioni

  const visibili = scadenze.filter(
    (s) => (filtro === 'tutte' || s.tipo === filtro) && giorniA(s.data) <= orizzonte,
  )
  const conta = (u: Urgenza) => scadenze.filter((s) => urgenza(s.data, preavviso) === u).length

  const extra = !!dati.impostazioni.sezioniExtra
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
      <div className={`grid grid-cols-2 gap-3 ${extra ? 'lg:grid-cols-5' : 'sm:grid-cols-3'}`}>
        <Tile label="Scadute" valore={conta('scaduto')} tono="text-red-700" />
        <Tile label="Entro 7 giorni" valore={conta('imminente')} tono="text-orange-700" />
        <Tile label={`Entro ${preavviso} giorni`} valore={conta('prossimo')} tono="text-amber-700" />
        {extra ? (
          <>
            <Tile label={`Entrate ${anno}`} valore={formattaEuro(entrate)} tono="text-emerald-700" />
            <Tile label={`Saldo ${anno}`} valore={formattaEuro(entrate - uscite)} tono={entrate - uscite < 0 ? 'text-red-700' : 'text-stone-900'} />
          </>
        ) : null}
      </div>

      <div>
        <Barra>
          <select className={select} value={filtro} onChange={(e) => setFiltro(e.target.value as TipoScadenza | 'tutte')}>
            <option value="tutte">Tutte le scadenze</option>
            {Object.entries(ETICHETTA_TIPO)
              .filter(([k]) => extra || (k !== 'pagamento' && k !== 'incasso'))
              .map(([k, v]) => (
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
                    {!s.email ? null : api ? (
                      <button className={btnPiccolo} disabled={!!invii[s.chiave]} onClick={() => inviaEmail(s, nomeAssociazione)}>
                        {invii[s.chiave] === 'inviata' ? '✓ Inviata' : invii[s.chiave] === 'invio' ? 'Invio…' : '✉️ Invia email'}
                      </button>
                    ) : (
                      <a className={btnPiccolo} href={linkEmail(s, nomeAssociazione)}>
                        ✉️ Email
                      </a>
                    )}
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

// ---------- Contatti (richieste dal sito) ----------

const contattoVuoto = (): Contatto => ({
  id: '',
  data: new Date().toISOString(),
  nome: '',
  cognome: '',
  email: '',
  telefono: '',
  corso: '',
  messaggio: '',
  stato: 'nuovo',
  note: '',
  origine: 'manuale',
})

const STILE_STATO: Record<StatoContatto, string> = {
  nuovo: 'bg-red-100 text-red-800',
  contattato: 'bg-amber-100 text-amber-800',
  prova: 'bg-sky-100 text-sky-800',
  iscritto: 'bg-emerald-100 text-emerald-800',
  non_interessato: 'bg-stone-200 text-stone-600',
}

const whatsappContatto = (c: Contatto, associazione: string) => {
  const corso = c.corso ? ` per il corso ${c.corso === 'junior' ? 'Junior' : 'Adulti'}` : ''
  const testo = `Ciao ${c.nome}, ti scriviamo da ${associazione}: grazie per averci contattato${corso}! Ti va di venire a fare una lezione di prova?`
  return linkWhatsApp({ chiave: '', tipo: 'quota', data: '', titolo: '', dettaglio: '', riferimentoId: '', telefono: c.telefono }, associazione).replace(
    /\?text=.*$/,
    `?text=${encodeURIComponent(testo)}`,
  )
}

function SezioneContatti({ dati, aggiorna, remoto }: PropsSezione & { remoto: boolean }) {
  const [modifica, setModifica] = useState<Contatto | null>(null)
  const [daConvertire, setDaConvertire] = useState<Contatto | null>(null)
  const [filtro, setFiltro] = useState<'aperti' | 'tutti'>('aperti')
  const [corso, setCorso] = useState<'' | 'junior' | 'adulti'>('')
  const associazione = dati.impostazioni.nomeAssociazione
  const lista = dati.contatti
    .filter((c) => filtro === 'tutti' || ['nuovo', 'contattato', 'prova'].includes(c.stato))
    .filter((c) => !corso || c.corso === corso)
    .sort((a, b) => b.data.localeCompare(a.data))
  const conta = (st: StatoContatto) => dati.contatti.filter((c) => c.stato === st).length
  const imposta = (id: string, p: Partial<Contatto>) => aggiorna((d) => ({ ...d, contatti: d.contatti.map((c) => (c.id === id ? { ...c, ...p } : c)) }))
  const salva = (c: Contatto) => {
    aggiorna((d) => ({ ...d, contatti: c.id ? d.contatti.map((x) => (x.id === c.id ? c : x)) : [...d.contatti, { ...c, id: nuovoId() }] }))
    setModifica(null)
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(Object.keys(ETICHETTA_STATO_CONTATTO) as StatoContatto[]).map((st) => (
          <Tile key={st} label={ETICHETTA_STATO_CONTATTO[st]} valore={conta(st)} tono={st === 'nuovo' && conta(st) ? 'text-red-700' : 'text-stone-900'} />
        ))}
      </div>
      <div>
        <Barra>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-200/60 p-1">
            {(
              [
                ['aperti', 'Da seguire'],
                ['tutti', 'Tutti'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${filtro === k ? 'bg-white text-stone-900 shadow' : 'text-stone-600'}`}
                onClick={() => setFiltro(k)}
              >
                {l}
              </button>
            ))}
          </div>
          <select className={select} value={corso} onChange={(e) => setCorso(e.target.value as typeof corso)}>
            <option value="">Tutti i corsi</option>
            <option value="junior">Junior</option>
            <option value="adulti">Adulti</option>
          </select>
          <button className={`${btnPrimario} ml-auto`} onClick={() => setModifica(contattoVuoto())}>
            + Nuovo contatto
          </button>
        </Barra>
        {lista.length === 0 ? (
          <Vuoto
            testo={
              remoto
                ? 'Nessuna richiesta da seguire. Le richieste del modulo sul sito arrivano qui da sole (il codice da inserire nel sito è in Impostazioni).'
                : 'Nessuna richiesta. Il modulo da inserire nel sito è disponibile nella versione online del gestionale.'
            }
          />
        ) : (
          <ul className="space-y-2">
            {lista.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-stone-900">
                      {c.nome} {c.cognome}
                    </span>
                    {c.corso ? <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-semibold text-stone-700">{ETICHETTA_CORSO[c.corso]}</span> : null}
                    <span className="text-xs text-stone-500">
                      {formattaDataOra(c.data)}
                      {c.origine === 'modulo' ? ' · dal sito' : ''}
                    </span>
                  </p>
                  <p className="text-sm text-stone-600">{[c.telefono, c.email].filter(Boolean).join(' · ')}</p>
                  {c.messaggio ? <p className="mt-1 text-sm italic text-stone-700">“{c.messaggio}”</p> : null}
                  {c.note ? <p className="mt-1 text-xs text-stone-500">Note: {c.note}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    className={`rounded-md border-0 px-2 py-1 text-xs font-semibold ${STILE_STATO[c.stato]}`}
                    value={c.stato}
                    onChange={(e) => imposta(c.id, { stato: e.target.value as StatoContatto })}
                  >
                    {(Object.keys(ETICHETTA_STATO_CONTATTO) as StatoContatto[]).map((st) => (
                      <option key={st} value={st}>
                        {ETICHETTA_STATO_CONTATTO[st]}
                      </option>
                    ))}
                  </select>
                  {c.telefono ? (
                    <a
                      className={btnPiccolo}
                      href={whatsappContatto(c, associazione)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => c.stato === 'nuovo' && imposta(c.id, { stato: 'contattato' })}
                    >
                      💬 WhatsApp
                    </a>
                  ) : null}
                  {c.telefono ? (
                    <a className={btnPiccolo} href={`tel:${c.telefono.replace(/\s/g, '')}`}>
                      📞
                    </a>
                  ) : null}
                  {c.email ? (
                    <a className={btnPiccolo} href={`mailto:${encodeURIComponent(c.email)}`}>
                      ✉️
                    </a>
                  ) : null}
                  {c.socioId ? (
                    <span className="text-xs font-semibold text-emerald-700">✓ Socio</span>
                  ) : (
                    <button className={btnPiccoloScuro} onClick={() => setDaConvertire(c)}>
                      Trasforma in socio
                    </button>
                  )}
                  <button className={btnPiccolo} onClick={() => setModifica(c)}>
                    Modifica
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {modifica ? (
        <FormContatto
          iniziale={modifica}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, contatti: d.contatti.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
      {daConvertire ? (
        <FormSocio
          iniziale={{
            ...socioVuoto(prossimoNumero(dati.soci)),
            nome: daConvertire.nome,
            cognome: daConvertire.cognome,
            email: daConvertire.email,
            telefono: daConvertire.telefono,
            note: [daConvertire.corso ? `Corso ${daConvertire.corso === 'junior' ? 'Junior' : 'Adulti'}` : '', daConvertire.note].filter(Boolean).join(' · '),
          }}
          dati={dati}
          aggiorna={aggiorna}
          onChiudi={() => setDaConvertire(null)}
          onSalva={(socio) => {
            const id = nuovoId()
            aggiorna((d) => ({
              ...d,
              soci: [...d.soci, { ...socio, id }],
              contatti: d.contatti.map((x) => (x.id === daConvertire.id ? { ...x, stato: 'iscritto', socioId: id } : x)),
            }))
            setDaConvertire(null)
          }}
        />
      ) : null}
    </div>
  )
}

function FormContatto({
  iniziale,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Contatto
  onChiudi: () => void
  onSalva: (c: Contatto) => void
  onElimina?: () => void
}) {
  const [c, set] = useState(iniziale)
  const u = <K extends keyof Contatto>(k: K, v: Contatto[K]) => set((p) => ({ ...p, [k]: v }))
  return (
    <Modale titolo={iniziale.id ? 'Modifica contatto' : 'Nuovo contatto'} onChiudi={onChiudi} onSalva={() => onSalva(c)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Nome">
        <input className={input} required value={c.nome} onChange={(e) => u('nome', e.target.value)} />
      </Campo>
      <Campo label="Cognome">
        <input className={input} value={c.cognome} onChange={(e) => u('cognome', e.target.value)} />
      </Campo>
      <Campo label="Cellulare">
        <input className={input} type="tel" value={c.telefono} onChange={(e) => u('telefono', e.target.value)} />
      </Campo>
      <Campo label="Email">
        <input className={input} type="email" value={c.email} onChange={(e) => u('email', e.target.value)} />
      </Campo>
      <Campo label="Corso di interesse">
        <select className={input} value={c.corso} onChange={(e) => u('corso', e.target.value as Contatto['corso'])}>
          <option value="">—</option>
          <option value="junior">Junior (bambini)</option>
          <option value="adulti">Adulti</option>
        </select>
      </Campo>
      <Campo label="Stato">
        <select className={input} value={c.stato} onChange={(e) => u('stato', e.target.value as StatoContatto)}>
          {(Object.keys(ETICHETTA_STATO_CONTATTO) as StatoContatto[]).map((st) => (
            <option key={st} value={st}>
              {ETICHETTA_STATO_CONTATTO[st]}
            </option>
          ))}
        </select>
      </Campo>
      <Campo label="Messaggio" largo>
        <textarea className={input} rows={2} value={c.messaggio} onChange={(e) => u('messaggio', e.target.value)} />
      </Campo>
      <Campo label="Note interne" largo>
        <textarea className={input} rows={2} value={c.note} onChange={(e) => u('note', e.target.value)} placeholder="Es. prova fissata giovedì alle 18" />
      </Campo>
    </Modale>
  )
}

// ---------- Libro soci ----------

const socioVuoto = (numero: number): Socio => ({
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
  numeroIscrizione: numero,
  qualifica: 'ordinario',
  dataAmmissione: oggiISO(),
})

type FiltroSoci = 'attivi' | 'cessati' | 'tutti'

const INTESTAZIONI_LIBRO = [
  'N.',
  'Cognome',
  'Nome',
  'Data di nascita',
  'Luogo di nascita',
  'Codice fiscale',
  'Residenza',
  'Qualifica',
  'Data ammissione',
  'Data cessazione',
  'Motivo cessazione',
  'Genitore / tutore',
]

const rigaLibro = (s: Socio) => [
  String(s.numeroIscrizione ?? ''),
  s.cognome,
  s.nome,
  s.dataNascita ? formattaData(s.dataNascita) : '',
  s.luogoNascita ?? '',
  s.codiceFiscale ?? '',
  s.indirizzo ?? '',
  [s.qualifica ? ETICHETTA_QUALIFICA[s.qualifica] : '', s.consiglioDirettivo ? 'Consiglio direttivo' : ''].filter(Boolean).join(', '),
  s.dataAmmissione ? formattaData(s.dataAmmissione) : '',
  s.dataCessazione ? formattaData(s.dataCessazione) : '',
  s.motivoCessazione ?? '',
  s.tutore ?? '',
]

function SezioneSoci({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Socio | null>(null)
  const [importa, setImporta] = useState(false)
  const [cerca, setCerca] = useState('')
  const [filtro, setFiltro] = useState<FiltroSoci>('attivi')
  const [gruppo, setGruppo] = useState<Gruppo | ''>('')
  const preavviso = dati.impostazioni.giorniPreavviso
  const attivi = dati.soci.filter(attivo).length
  const lista = dati.soci
    .filter((s) => (filtro === 'tutti' ? true : filtro === 'attivi' ? attivo(s) : !attivo(s)))
    .filter((s) => !gruppo || gruppoDi(s) === gruppo)
    .filter((s) =>
      `${nomeCompleto(s)} ${s.cognome} ${s.tessera} ${s.email} ${s.codiceFiscale ?? ''} ${s.numeroIscrizione ?? ''}`
        .toLowerCase()
        .includes(cerca.toLowerCase()),
    )
    .sort((a, b) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome))
  const senzaCertificato = dati.soci.filter((s) => attivo(s) && s.tipoCertificato !== 'nessuno' && !s.scadenzaCertificato).length
  // Il libro soci si stampa in ordine di iscrizione.
  const libro = [...dati.soci].sort((a, b) => (a.numeroIscrizione ?? 1e9) - (b.numeroIscrizione ?? 1e9))

  const salva = (s: Socio) => {
    aggiorna((d) => ({
      ...d,
      soci: s.id ? d.soci.map((x) => (x.id === s.id ? s : x)) : [...d.soci, { ...s, id: nuovoId() }],
    }))
    setModifica(null)
  }

  return (
    <div>
      <div className="print:hidden">
        <Barra>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-200/60 p-1">
            {(
              [
                ['attivi', `Attivi (${attivi})`],
                ['cessati', `Storici (${dati.soci.length - attivi})`],
                ['tutti', 'Tutti'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${filtro === k ? 'bg-white text-stone-900 shadow' : 'text-stone-600'}`}
                onClick={() => setFiltro(k)}
              >
                {l}
              </button>
            ))}
          </div>
          <select className={select} value={gruppo} onChange={(e) => setGruppo(e.target.value as Gruppo | '')}>
            <option value="">Junior e adulti</option>
            <option value="junior">Solo junior</option>
            <option value="adulti">Solo adulti</option>
          </select>
          <input className={`${inputBase} w-full max-w-xs`} placeholder="Cerca per nome, CF, tessera…" value={cerca} onChange={(e) => setCerca(e.target.value)} />
          <div className="ml-auto flex flex-wrap gap-2">
            <button className={btnSecondario} onClick={() => setImporta(true)}>
              ⬆️ Importa da Excel
            </button>
            <button
              className={btnSecondario}
              onClick={() =>
                scaricaFile(
                  'libro-soci.csv',
                  generaCSV(
                    [...INTESTAZIONI_LIBRO, 'Email', 'Telefono', 'Tessera', 'Certificato', 'Scadenza certificato', 'Scadenza quota', 'Grado', 'Stage armi'],
                    libro.map((s) => [
                      ...rigaLibro(s),
                      s.email,
                      s.telefono,
                      s.tessera,
                      tipoCertificatoDi(s),
                      s.scadenzaCertificato,
                      s.scadenzaQuota,
                      gradoAttualeDi(dati, s)?.grado ?? '',
                      s.stageArmi ?? '',
                    ]),
                  ),
                  'text/csv',
                )
              }
            >
              Esporta
            </button>
            <button className={btnSecondario} onClick={() => window.print()}>
              🖨️ Stampa libro soci
            </button>
            <button className={btnPrimario} onClick={() => setModifica(socioVuoto(prossimoNumero(dati.soci)))}>
              + Nuovo socio
            </button>
          </div>
        </Barra>
        {senzaCertificato > 0 ? (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            ⚠️ {senzaCertificato} {senzaCertificato === 1 ? 'socio attivo non ha' : 'soci attivi non hanno'} la data del certificato medico.
          </p>
        ) : null}
        {lista.length === 0 ? (
          <Vuoto
            testo={cerca ? 'Nessun socio trovato.' : 'Nessun socio in questo elenco.'}
            azione={
              dati.soci.length === 0 ? (
                <button className={btnPrimario} onClick={() => setImporta(true)}>
                  Importa l&apos;elenco da Excel
                </button>
              ) : undefined
            }
          />
        ) : (
          <Tabella intestazioni={['N.', 'Socio', 'Grado', 'Certificato medico', 'Quota', '']}>
            {lista.map((s) => {
              const anni = eta(s.dataNascita)
              const attuale = gradoAttualeDi(dati, s)
              return (
                <tr key={s.id} className={`hover:bg-stone-50 ${attivo(s) ? '' : 'text-stone-500'}`}>
                  <td className="px-4 py-3 text-xs tabular-nums text-stone-500">{s.numeroIscrizione ?? '—'}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-stone-900">
                      {s.cognome} {s.nome}
                      {gruppoDi(s) === 'junior' ? (
                        <span className="ml-1.5 rounded bg-yellow-100 px-1.5 py-0.5 text-[11px] font-semibold text-yellow-800">junior</span>
                      ) : null}
                      {!attivo(s) ? (
                        <span className="ml-1.5 rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600">cessato</span>
                      ) : null}
                    </p>
                    <p className="text-xs text-stone-500">
                      {[anni != null ? `${anni} anni` : '', s.qualifica && s.qualifica !== 'ordinario' ? ETICHETTA_QUALIFICA[s.qualifica] : '', s.consiglioDirettivo ? 'Direttivo' : '', s.telefono || s.email]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {attuale ? (
                      <p>
                        <span className="font-semibold text-stone-900">{attuale.grado}</span>
                        {attuale.data ? <span className="text-xs text-stone-500"> · {formattaData(attuale.data)}</span> : null}
                      </p>
                    ) : (
                      <span className="text-xs text-stone-400">—</span>
                    )}
                    {attivo(s) && prossimoGrado(dati, s) ? (
                      <p className="text-[11px] text-stone-500">Prossimo: {prossimoGrado(dati, s)}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {!attivo(s) ? (
                      <span className="text-xs text-stone-400">—</span>
                    ) : s.tipoCertificato === 'nessuno' ? (
                      <span className="text-xs text-stone-400">Non richiesto</span>
                    ) : (
                      <div>
                        <BadgeData data={s.scadenzaCertificato} preavviso={preavviso} />
                        <p className="text-[11px] text-stone-500">{tipoCertificatoDi(s) === 'agonistico' ? 'Agonistico' : 'Non agonistico'}</p>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">{attivo(s) ? <BadgeData data={s.scadenzaQuota} preavviso={preavviso} /> : null}</td>
                  <td className="px-4 py-3 text-right">
                    <button className={btnPiccolo} onClick={() => setModifica(s)}>
                      Scheda
                    </button>
                  </td>
                </tr>
              )
            })}
          </Tabella>
        )}
      </div>

      {/* Versione per la stampa del libro soci */}
      <div className="hidden print:block">
        <h1 className="mb-1 text-lg font-bold">Libro soci – {dati.impostazioni.nomeAssociazione}</h1>
        <p className="mb-3 text-xs">Aggiornato al {formattaData(oggiISO())} · {dati.soci.length} iscritti, di cui {attivi} attivi</p>
        <table className="w-full border-collapse text-[9px]">
          <thead>
            <tr>
              {INTESTAZIONI_LIBRO.map((h) => (
                <th key={h} className="border border-stone-400 px-1 py-0.5 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {libro.map((s) => (
              <tr key={s.id}>
                {rigaLibro(s).map((c, i) => (
                  <td key={i} className="border border-stone-400 px-1 py-0.5">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modifica ? (
        <FormSocio
          iniziale={modifica}
          dati={dati}
          aggiorna={aggiorna}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={
            modifica.id
              ? () => (
                  aggiorna((d) => ({ ...d, soci: d.soci.filter((x) => x.id !== modifica.id), esami: d.esami.filter((e) => e.socioId !== modifica.id) })),
                  setModifica(null)
                )
              : undefined
          }
        />
      ) : null}
      {importa ? <Importazione dati={dati} aggiorna={aggiorna} onChiudi={() => setImporta(false)} /> : null}
    </div>
  )
}

function Sottotitolo({ children }: { children: ReactNode }) {
  return <h3 className="-mb-1 mt-2 border-b border-stone-200 pb-1 text-sm font-bold text-stone-900 sm:col-span-2">{children}</h3>
}

function FormSocio({
  iniziale,
  dati,
  aggiorna,
  onChiudi,
  onSalva,
  onElimina,
}: PropsSezione & {
  iniziale: Socio
  onChiudi: () => void
  onSalva: (s: Socio) => void
  onElimina?: () => void
}) {
  const [s, set] = useState(iniziale)
  const [esame, setEsame] = useState<Esame | null>(null)
  const c = <K extends keyof Socio>(k: K, v: Socio[K]) => set((p) => ({ ...p, [k]: v }))
  const anni = eta(s.dataNascita)
  const esami = s.id ? esamiDi(dati, s.id) : []
  const numeroDoppio = s.numeroIscrizione != null && dati.soci.some((x) => x.id !== s.id && x.numeroIscrizione === s.numeroIscrizione)

  if (esame)
    return (
      <FormEsame
        iniziale={esame}
        dati={dati}
        onChiudi={() => setEsame(null)}
        onSalva={(e) => {
          aggiorna((d) => ({ ...d, esami: e.id ? d.esami.map((x) => (x.id === e.id ? e : x)) : [...d.esami, { ...e, id: nuovoId() }] }))
          setEsame(null)
        }}
        onElimina={esame.id ? () => (aggiorna((d) => ({ ...d, esami: d.esami.filter((x) => x.id !== esame.id) })), setEsame(null)) : undefined}
      />
    )

  return (
    <Modale titolo={iniziale.id ? `${iniziale.cognome} ${iniziale.nome}` : 'Nuovo socio'} onChiudi={onChiudi} onSalva={() => onSalva(s)} onElimina={onElimina} firma={iniziale}>
      <Sottotitolo>Anagrafica</Sottotitolo>
      <Campo label="Nome">
        <input className={input} required value={s.nome} onChange={(e) => c('nome', e.target.value)} />
      </Campo>
      <Campo label="Cognome">
        <input className={input} required value={s.cognome} onChange={(e) => c('cognome', e.target.value)} />
      </Campo>
      <Campo label={`Data di nascita${anni != null ? ` (${anni} anni)` : ''}`}>
        <input className={input} type="date" value={s.dataNascita ?? ''} onChange={(e) => c('dataNascita', e.target.value)} />
      </Campo>
      <Campo label="Luogo di nascita">
        <input className={input} value={s.luogoNascita ?? ''} onChange={(e) => c('luogoNascita', e.target.value)} />
      </Campo>
      <Campo label="Codice fiscale">
        <input
          className={`${input} uppercase`}
          maxLength={16}
          value={s.codiceFiscale ?? ''}
          onChange={(e) => c('codiceFiscale', e.target.value.toUpperCase().replace(/\s/g, ''))}
        />
      </Campo>
      <Campo label="Residenza">
        <input className={input} value={s.indirizzo ?? ''} onChange={(e) => c('indirizzo', e.target.value)} />
      </Campo>
      {anni != null && anni < 18 ? (
        <Campo label="Genitore / tutore" largo>
          <input className={input} value={s.tutore ?? ''} onChange={(e) => c('tutore', e.target.value)} placeholder="Nome e cognome di chi esercita la responsabilità genitoriale" />
        </Campo>
      ) : null}

      <Sottotitolo>Contatti</Sottotitolo>
      <Campo label={anni != null && anni < 18 ? 'Email (del genitore)' : 'Email'}>
        <input className={input} type="email" value={s.email} onChange={(e) => c('email', e.target.value)} />
      </Campo>
      <Campo label="Telefono (per WhatsApp)">
        <input className={input} type="tel" value={s.telefono} onChange={(e) => c('telefono', e.target.value)} />
      </Campo>

      <Sottotitolo>Iscrizione</Sottotitolo>
      <Campo label={numeroDoppio ? '⚠️ N. iscrizione già usato' : 'N. iscrizione libro soci'}>
        <input
          className={input}
          type="number"
          min={1}
          value={s.numeroIscrizione ?? ''}
          onChange={(e) => c('numeroIscrizione', e.target.value ? Number(e.target.value) : undefined)}
        />
      </Campo>
      <Campo label="Qualifica">
        <select className={input} value={s.qualifica ?? 'ordinario'} onChange={(e) => c('qualifica', e.target.value as QualificaSocio)}>
          {Object.entries(ETICHETTA_QUALIFICA).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Campo>
      <Campo label="Data di ammissione">
        <input className={input} type="date" value={s.dataAmmissione ?? ''} onChange={(e) => c('dataAmmissione', e.target.value)} />
      </Campo>
      <Campo label="Corso">
        <select className={input} value={gruppoDi(s)} onChange={(e) => c('gruppo', e.target.value as Gruppo)}>
          <option value="junior">Junior (bambini)</option>
          <option value="adulti">Adulti</option>
        </select>
      </Campo>
      <Campo label="Grado (se non c'è la data dell'esame)">
        <select className={input} value={s.gradoDichiarato ?? ''} onChange={(e) => c('gradoDichiarato', e.target.value || undefined)}>
          <option value="">—</option>
          {[...new Set([CINTURA_BIANCA, ...scalaGradi(dati.impostazioni, 'junior'), ...scalaGradi(dati.impostazioni, 'adulti'), ...(s.gradoDichiarato ? [s.gradoDichiarato] : [])])].map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </Campo>
      <Campo label="Stage di armi">
        <input className={input} value={s.stageArmi ?? ''} onChange={(e) => c('stageArmi', e.target.value)} placeholder="es. 1 GUN, 1 DAO" />
      </Campo>
      <Campo label="Consiglio direttivo">
        <label className="flex items-center gap-2 py-2 text-sm text-stone-700">
          <input type="checkbox" className="h-4 w-4" checked={!!s.consiglioDirettivo} onChange={(e) => c('consiglioDirettivo', e.target.checked)} />
          Ne fa parte
        </label>
      </Campo>
      <Campo label="N. passaporto / tessera">
        <input className={input} value={s.tessera} onChange={(e) => c('tessera', e.target.value)} />
      </Campo>
      <Campo label="Disciplina">
        <input className={input} list="discipline" value={s.disciplina ?? ''} onChange={(e) => c('disciplina', e.target.value)} />
        <ListaDiscipline dati={dati} />
      </Campo>
      <Campo label="Data cessazione (se non è più socio)">
        <input className={input} type="date" value={s.dataCessazione ?? ''} onChange={(e) => c('dataCessazione', e.target.value)} />
      </Campo>
      <Campo label="Socio storico">
        <label className="flex items-center gap-2 py-2 text-sm text-stone-700">
          <input type="checkbox" className="h-4 w-4" checked={!!s.cessato} onChange={(e) => c('cessato', e.target.checked)} />
          Non frequenta più
        </label>
      </Campo>
      {s.dataCessazione ? (
        <Campo label="Motivo cessazione" largo>
          <input className={input} list="motivi" value={s.motivoCessazione ?? ''} onChange={(e) => c('motivoCessazione', e.target.value)} />
          <datalist id="motivi">
            {['Dimissioni', 'Mancato rinnovo della quota', 'Trasferimento', 'Esclusione', 'Decesso'].map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Campo>
      ) : null}

      <Sottotitolo>Certificato medico e quota</Sottotitolo>
      <Campo label="Tipo certificato medico">
        <select className={input} value={tipoCertificatoDi(s)} disabled={agonisticaPerEta(s)} onChange={(e) => c('tipoCertificato', e.target.value as Socio['tipoCertificato'])}>
          <option value="non_agonistico">Non agonistico</option>
          <option value="agonistico">Agonistico</option>
          <option value="nessuno">Non richiesto</option>
        </select>
      </Campo>
      {agonisticaPerEta(s) ? (
        <p className="-mt-2 text-xs text-stone-500 sm:col-span-2">Dai 10 ai 17 anni: visita agonistica, con il modulo della scuola da ritirare in segreteria.</p>
      ) : null}
      <Campo label="Scadenza certificato">
        <input className={input} type="date" value={s.scadenzaCertificato} onChange={(e) => c('scadenzaCertificato', e.target.value)} />
      </Campo>
      <Campo label="Scadenza quota associativa">
        <input className={input} type="date" value={s.scadenzaQuota} onChange={(e) => c('scadenzaQuota', e.target.value)} />
      </Campo>
      <Campo label="Note" largo>
        <textarea className={input} rows={2} value={s.note} onChange={(e) => c('note', e.target.value)} />
      </Campo>

      {s.id ? (
        <>
          <Sottotitolo>Esami e gradi</Sottotitolo>
          <div className="sm:col-span-2">
            {esami.length === 0 ? (
              <p className="text-sm text-stone-500">Nessun esame registrato.</p>
            ) : (
              <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
                {esami.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="w-24 shrink-0 text-xs text-stone-500">{formattaData(e.data)}</span>
                    <span className={`flex-1 font-semibold ${e.esito === 'superato' ? 'text-stone-900' : 'text-stone-400 line-through'}`}>
                      {e.grado}
                      {e.disciplina ? <span className="font-normal text-stone-500"> · {e.disciplina}</span> : null}
                    </span>
                    <button type="button" className={btnPiccolo} onClick={() => setEsame(e)}>
                      Modifica
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className={`${btnPiccolo} mt-2`} onClick={() => setEsame(esameVuoto(s, dati))}>
              + Aggiungi esame
            </button>
          </div>
        </>
      ) : null}
    </Modale>
  )
}

function ListaDiscipline({ dati }: { dati: Dati }) {
  const tutte = new Set([...dati.soci.map((s) => s.disciplina), ...dati.esami.map((e) => e.disciplina)].filter(Boolean) as string[])
  return (
    <datalist id="discipline">
      {[...tutte, 'Karate', 'Judo', 'Ju-jitsu', 'Aikido', 'Taekwondo', 'Kung fu', 'Kickboxing', 'Krav maga'].map((d) => (
        <option key={d} value={d} />
      ))}
    </datalist>
  )
}

// ---------- Esami e gradi ----------


const esameVuoto = (s?: Socio, dati?: Dati): Esame => ({
  id: '',
  socioId: s?.id ?? '',
  data: oggiISO(),
  disciplina: s?.disciplina ?? '',
  grado: s && dati ? prossimoGrado(dati, s) : '',
  esito: 'superato',
  esaminatore: '',
  note: '',
})

function FormEsame({
  iniziale,
  dati,
  onChiudi,
  onSalva,
  onElimina,
}: {
  iniziale: Esame
  dati: Dati
  onChiudi: () => void
  onSalva: (e: Esame) => void
  onElimina?: () => void
}) {
  const [e, set] = useState(iniziale)
  const u = <K extends keyof Esame>(k: K, v: Esame[K]) => set((p) => ({ ...p, [k]: v }))
  const allievo = dati.soci.find((x) => x.id === e.socioId)
  const scala = allievo ? scalaGradi(dati.impostazioni, gruppoDi(allievo)) : [...scalaGradi(dati.impostazioni, 'adulti'), ...scalaGradi(dati.impostazioni, 'junior')]
  const gradi = [...new Set([...scala, ...dati.esami.map((x) => x.grado)])]
  const soci = [...dati.soci].sort((a, b) => Number(attivo(b)) - Number(attivo(a)) || a.cognome.localeCompare(b.cognome))
  return (
    <Modale titolo={iniziale.id ? 'Modifica esame' : 'Nuovo esame'} onChiudi={onChiudi} onSalva={() => onSalva(e)} onElimina={onElimina} firma={iniziale}>
      <Campo label="Allievo" largo>
        <select
          className={input}
          required
          value={e.socioId}
          onChange={(ev) => {
            const s = dati.soci.find((x) => x.id === ev.target.value)
            set((p) => ({
              ...p,
              socioId: ev.target.value,
              disciplina: p.disciplina || s?.disciplina || '',
              grado: p.grado || (s ? prossimoGrado(dati, s) : ''),
            }))
          }}
        >
          <option value="">— scegli —</option>
          {soci.map((s) => (
            <option key={s.id} value={s.id}>
              {s.cognome} {s.nome}
              {attivo(s) ? '' : ' (cessato)'}
            </option>
          ))}
        </select>
      </Campo>
      <Campo label="Data esame">
        <input className={input} required type="date" value={e.data} onChange={(ev) => u('data', ev.target.value)} />
      </Campo>
      <Campo label="Disciplina">
        <input className={input} list="discipline" value={e.disciplina} onChange={(ev) => u('disciplina', ev.target.value)} />
        <ListaDiscipline dati={dati} />
      </Campo>
      <Campo label={allievo ? `Grado (scala ${ETICHETTA_GRUPPO[gruppoDi(allievo)].toLowerCase()})` : 'Grado'}>
        <select className={input} required value={e.grado} onChange={(ev) => u('grado', ev.target.value)}>
          <option value="">— scegli —</option>
          {gradi.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </Campo>
      <Campo label="Esito">
        <select className={input} value={e.esito} onChange={(ev) => u('esito', ev.target.value as Esame['esito'])}>
          <option value="superato">Superato</option>
          <option value="non_superato">Non superato</option>
        </select>
      </Campo>
      <Campo label="Esaminatore / commissione" largo>
        <input className={input} value={e.esaminatore} onChange={(ev) => u('esaminatore', ev.target.value)} />
      </Campo>
      <Campo label="Note" largo>
        <textarea className={input} rows={2} value={e.note} onChange={(ev) => u('note', ev.target.value)} />
      </Campo>
    </Modale>
  )
}

function SezioneEsami({ dati, aggiorna }: PropsSezione) {
  const [modifica, setModifica] = useState<Esame | null>(null)
  const [importa, setImporta] = useState(false)
  const [cerca, setCerca] = useState('')
  const [disciplina, setDisciplina] = useState('')
  const [filtro, setFiltro] = useState<FiltroSoci>('attivi')
  const [gruppo, setGruppo] = useState<Gruppo | ''>('')
  const perId = new Map(dati.soci.map((s) => [s.id, s]))
  const discipline = [...new Set(dati.esami.map((e) => e.disciplina).filter(Boolean))].sort()
  // Esami di allievi attivi, storici (non più attivi) o di tutti.
  const delFiltro = (e: Esame, f: FiltroSoci) => {
    const s = perId.get(e.socioId)
    if (gruppo && (!s || gruppoDi(s) !== gruppo)) return false
    return f === 'tutti' || (f === 'attivi' ? !!s && attivo(s) : !!s && !attivo(s))
  }
  const lista = dati.esami
    .filter((e) => delFiltro(e, filtro))
    .filter((e) => !disciplina || e.disciplina === disciplina)
    .filter((e) => {
      const s = perId.get(e.socioId)
      return `${s ? nomeCompleto(s) : ''} ${s?.cognome ?? ''} ${e.grado}`.toLowerCase().includes(cerca.toLowerCase())
    })
    .sort((a, b) => b.data.localeCompare(a.data))
  const quest = lista.filter((e) => e.data.startsWith(String(new Date().getFullYear())) && e.esito === 'superato').length

  const salva = (e: Esame) => {
    aggiorna((d) => ({ ...d, esami: e.id ? d.esami.map((x) => (x.id === e.id ? e : x)) : [...d.esami, { ...e, id: nuovoId() }] }))
    setModifica(null)
  }

  return (
    <div>
      <Barra>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-200/60 p-1">
          {(
            [
              ['attivi', 'Attivi'],
              ['cessati', 'Storici'],
              ['tutti', 'Tutti'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${filtro === k ? 'bg-white text-stone-900 shadow' : 'text-stone-600'}`}
              onClick={() => setFiltro(k)}
            >
              {l} ({dati.esami.filter((e) => delFiltro(e, k)).length})
            </button>
          ))}
        </div>
        <select className={select} value={gruppo} onChange={(e) => setGruppo(e.target.value as Gruppo | '')}>
          <option value="">Junior e adulti</option>
          <option value="junior">Solo junior</option>
          <option value="adulti">Solo adulti</option>
        </select>
        <input className={`${inputBase} w-full max-w-xs`} placeholder="Cerca allievo o grado…" value={cerca} onChange={(e) => setCerca(e.target.value)} />
        {discipline.length > 1 ? (
          <select className={select} value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
            <option value="">Tutte le discipline</option>
            {discipline.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        ) : null}
        <span className="text-sm text-stone-600">
          {lista.length} esami · {quest} superati quest&apos;anno
        </span>
        <div className="ml-auto flex gap-2">
          <button className={btnSecondario} onClick={() => setImporta(true)}>
            ⬆️ Importa da Excel
          </button>
          <button className={btnPrimario} onClick={() => setModifica(esameVuoto())} disabled={dati.soci.length === 0}>
            + Nuovo esame
          </button>
        </div>
      </Barra>
      {lista.length === 0 ? (
        <Vuoto
          testo={
            dati.esami.length === 0
              ? 'Nessun esame registrato. Puoi importare lo storico degli esami da un file Excel.'
              : 'Nessun esame con questi filtri.'
          }
        />
      ) : (
        <Tabella intestazioni={['Data', 'Allievo', 'Grado', 'Esito', 'Esaminatore', '']}>
          {lista.map((e) => {
            const s = perId.get(e.socioId)
            return (
              <tr key={e.id} className="hover:bg-stone-50">
                <td className="px-4 py-3 text-stone-600">{formattaData(e.data)}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-stone-900">{s ? `${s.cognome} ${s.nome}` : 'Socio eliminato'}</p>
                  {s && !attivo(s) ? <p className="text-xs text-stone-500">cessato</p> : null}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-stone-900">{e.grado}</p>
                  {e.disciplina ? <p className="text-xs text-stone-500">{e.disciplina}</p> : null}
                </td>
                <td className="px-4 py-3">
                  {e.esito === 'superato' ? (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">Superato</span>
                  ) : (
                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs font-semibold text-red-800">Non superato</span>
                  )}
                </td>
                <td className="px-4 py-3 text-stone-600">{e.esaminatore}</td>
                <td className="px-4 py-3 text-right">
                  <button className={btnPiccolo} onClick={() => setModifica(e)}>
                    Modifica
                  </button>
                </td>
              </tr>
            )
          })}
        </Tabella>
      )}
      {modifica ? (
        <FormEsame
          iniziale={modifica}
          dati={dati}
          onChiudi={() => setModifica(null)}
          onSalva={salva}
          onElimina={modifica.id ? () => (aggiorna((d) => ({ ...d, esami: d.esami.filter((x) => x.id !== modifica.id) })), setModifica(null)) : undefined}
        />
      ) : null}
      {importa ? <Importazione dati={dati} aggiorna={aggiorna} onChiudi={() => setImporta(false)} /> : null}
    </div>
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
        <Vuoto testo="Nessun corso registrato. Aggiungi ad esempio BLSD, tesserino tecnico, primo soccorso, antincendio, brevetti istruttore." />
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
          {['BLSD (defibrillatore)', 'Tesserino tecnico', 'Primo soccorso', 'Antincendio', 'Brevetto istruttore', 'Allenatore', 'Arbitro / giudice', 'HACCP', 'Sicurezza sul lavoro'].map((x) => (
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
  const [importa, setImporta] = useState(false)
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
                    ['Data', 'Tipo', 'Stato', 'Categoria', 'Descrizione', 'Controparte', 'Metodo', 'N. ricevuta', 'Importo'],
                    lista.map((m) => [m.data, m.tipo, m.stato === 'pagato' ? 'pagato' : 'da pagare', m.categoria, m.descrizione, m.controparte, m.metodo, m.ricevuta ?? '', m.tipo === 'uscita' ? -m.importo : m.importo]),
                  ),
                  'text/csv',
                )
              }
            >
              Esporta prima nota
            </button>
            <button className={btnSecondario} onClick={() => setImporta(true)}>
              ⬆️ Importa estratto conto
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
                    {m.ricevuta ? <span className="ml-1 text-stone-400">· ric. {m.ricevuta}</span> : null}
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
      {importa ? <ImportaMovimenti dati={dati} aggiorna={aggiorna} onChiudi={() => setImporta(false)} /> : null}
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
      <Campo label={m.tipo === 'entrata' ? 'Da chi' : 'A chi'}>
        <input className={input} value={m.controparte} onChange={(e) => u('controparte', e.target.value)} />
      </Campo>
      <Campo label="N. ricevuta (contanti)">
        <input className={input} value={m.ricevuta ?? ''} onChange={(e) => u('ricevuta', e.target.value)} />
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

function SezionePromemoria({ dati, setDati, api }: { dati: Dati; setDati: (d: Dati) => void; api: string }) {
  const imp = dati.impostazioni
  const regole = imp.promemoria ?? PROMEMORIA_PREDEFINITI
  const [stato, setStato] = useState<{ email: boolean; mittente: string; inviati: { il: string; a: string; oggetto: string }[] } | null>(null)
  const [prova, setProva] = useState('')
  const [esito, setEsito] = useState('')
  const set = (p: Partial<typeof imp>) => setDati({ ...dati, impostazioni: { ...imp, ...p } })
  const setRegola = (id: string, p: Partial<RegolaPromemoria>) => set({ promemoria: regole.map((r) => (r.id === id ? { ...r, ...p } : r)) })

  useEffect(() => {
    chiamaApi<NonNullable<typeof stato>>(api, 'statoPromemoria')
      .then(setStato)
      .catch(() => setStato(null))
  }, [api])

  const inviaProva = async () => {
    setEsito('')
    try {
      await chiamaApi(api, 'provaPromemoria', { email: prova, regola: regole[0] })
      setEsito('✓ Email di prova inviata: controlla la casella (anche lo spam).')
    } catch (e) {
      setEsito((e as Error).message)
    }
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="mb-1 font-bold text-stone-900">Promemoria automatici del certificato medico</h2>
      <p className="mb-4 text-sm text-stone-600">
        Il server invia da solo un&apos;email al socio (o al genitore, per i minorenni) prima della scadenza del certificato. Un promemoria per ogni regola, una sola volta per
        ogni scadenza. Segnaposto: {'{nome} {cognome} {data} {giorni} {associazione}'}.
      </p>
      {stato && !stato.email ? (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ⚠️ Per inviare le email bisogna indicare l&apos;indirizzo del mittente in <b>config.php</b> (MITTENTE_EMAIL), ad esempio una casella del vostro dominio.
        </p>
      ) : null}
      <label className="mb-4 flex items-center gap-2 text-sm font-semibold text-stone-900">
        <input type="checkbox" checked={imp.promemoriaAttivi !== false} onChange={(e) => set({ promemoriaAttivi: e.target.checked, promemoria: regole })} />
        Invia i promemoria automaticamente (togli la spunta per disattivarli)
      </label>
      <div className="mb-4">
        <Campo label="Frase aggiunta per i ragazzi dai 10 ai 17 anni (visita agonistica)">
          <textarea className={input} rows={2} value={imp.notaMinorenni ?? NOTA_MINORENNI} onChange={(e) => set({ notaMinorenni: e.target.value })} />
        </Campo>
      </div>
      <div className="space-y-4">
        {regole.map((r) => (
          <div key={r.id} className="space-y-2 rounded-lg border border-stone-200 p-3">
            <div className="flex items-center gap-2 text-sm">
              <input
                className={`${inputBase} w-20`}
                type="number"
                min={0}
                max={120}
                value={r.giorniPrima}
                onChange={(e) => setRegola(r.id, { giorniPrima: Math.max(0, Number(e.target.value) || 0) })}
              />
              <span className="text-stone-700">giorni prima della scadenza</span>
              <button
                className={`${btnPiccolo} ml-auto`}
                onClick={() => confirm('Eliminare questo promemoria?') && set({ promemoria: regole.filter((x) => x.id !== r.id) })}
              >
                Elimina
              </button>
            </div>
            <input className={input} value={r.oggetto} onChange={(e) => setRegola(r.id, { oggetto: e.target.value })} placeholder="Oggetto" />
            <textarea className={input} rows={5} value={r.testo} onChange={(e) => setRegola(r.id, { testo: e.target.value })} />
          </div>
        ))}
        <button
          className={btnSecondario}
          onClick={() => set({ promemoria: [...regole, { id: nuovoId(), giorniPrima: 7, oggetto: 'Promemoria certificato medico', testo: 'Ciao {nome},\n\n…\n\n{associazione}' }] })}
        >
          + Aggiungi promemoria
        </button>
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-2 border-t border-stone-100 pt-4">
        <Campo label="Prova: invia il primo messaggio a">
          <input className={`${inputBase} w-72`} type="email" placeholder="la-tua@email.it" value={prova} onChange={(e) => setProva(e.target.value)} />
        </Campo>
        <button className={btnSecondario} disabled={!prova.includes('@')} onClick={inviaProva}>
          Invia prova
        </button>
        {esito ? <span className="text-sm text-stone-700">{esito}</span> : null}
      </div>
      {stato?.inviati.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-stone-900">Ultimi promemoria inviati ({stato.inviati.length})</summary>
          <ul className="mt-2 max-h-60 divide-y divide-stone-100 overflow-y-auto text-sm">
            {stato.inviati.map((x, i) => (
              <li key={i} className="flex gap-3 py-1.5">
                <span className="w-36 shrink-0 text-xs text-stone-500">{formattaDataOra(x.il)}</span>
                <span className="text-stone-700">
                  {x.a} — {x.oggetto}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

function SezioneModulo({ api }: { api: string }) {
  const base = typeof window !== 'undefined' ? new URL(api, window.location.href).href.replace(/api\.php.*$/, '') : ''
  const codice = `<iframe src="${base}modulo.html" title="Richiedi informazioni" style="display:block;width:100%;max-width:560px;height:900px;margin:0 auto;border:0" loading="lazy"></iframe>`
  const [copiato, setCopiato] = useState(false)
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="mb-1 font-bold text-stone-900">Modulo di contatto per il sito</h2>
      <p className="mb-3 text-sm text-stone-600">
        Incolla questo codice nella pagina del sito dove oggi c&apos;è il modulo di HubSpot. In Grav: apri la pagina, editor in modalità testo,
        incolla e salva (se Grav lo blocca per sicurezza, guarda la guida LEGGIMI). Le richieste arrivano nella sezione Contatti.{' '}
        <a className="font-semibold underline" href={`${base}modulo.html`} target="_blank" rel="noreferrer">
          Vedi il modulo
        </a>
      </p>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{codice}</pre>
      <button
        className={`${btnSecondario} mt-2`}
        onClick={() => {
          navigator.clipboard?.writeText(codice)
          setCopiato(true)
        }}
      >
        {copiato ? '✓ Copiato' : 'Copia codice'}
      </button>
    </section>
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
        <h2 className="mb-1 font-bold text-stone-900">Gradi</h2>
        <p className="mb-4 text-sm text-stone-600">Un grado per riga, dal primo al più alto. Il gestionale propone il grado successivo quando registri un esame.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(['junior', 'adulti'] as const).map((g) => (
            <Campo key={g} label={g === 'junior' ? 'Junior (bambini)' : 'Adulti'}>
              <textarea
                className={input}
                rows={9}
                defaultValue={scalaGradi(imp, g).join('\n')}
                onBlur={(e) => {
                  const righe = e.target.value.split('\n').map((r) => r.trim()).filter(Boolean)
                  setImp({ gradi: { ...imp.gradi, [g]: righe } })
                }}
              />
            </Campo>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-1 font-bold text-stone-900">Bilancio</h2>
        <label className="flex items-start gap-3 text-sm text-stone-700">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={!!imp.sezioniExtra} onChange={(e) => setImp({ sezioniExtra: e.target.checked })} />
          <span>
            Mostra anche il Bilancio (entrate, uscite, pagamenti da fare). Se lo nascondi, i dati restano salvati ma non compaiono nello scadenzario.
          </span>
        </label>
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

      {api ? <SezionePromemoria dati={dati} setDati={setDati} api={api} /> : null}
      {api ? <SezioneModulo api={api} /> : null}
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
