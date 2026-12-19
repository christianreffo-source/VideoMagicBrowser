'use client'

// Schermata di accesso della versione online, e primo avvio (creazione account).
import { ReactNode, useCallback, useEffect, useState } from 'react'
import Gestionale from './Gestionale'
import { ArchivioRemoto, Utente, chiamaApi } from './archivio'

type Me = { utente: Utente | null; primoAvvio: boolean }

const input =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900'
const btnPrimario =
  'w-full rounded-lg bg-stone-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-stone-700 disabled:opacity-50'

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</span>
      {children}
    </label>
  )
}

function Scheda({ titolo, sottotitolo, children }: { titolo: string; sottotitolo?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Gestionale scadenze</p>
        <h1 className="mb-1 text-xl font-bold text-stone-900">{titolo}</h1>
        {sottotitolo ? <p className="mb-5 text-sm text-stone-600">{sottotitolo}</p> : <div className="mb-5" />}
        {children}
      </div>
    </div>
  )
}

export default function Accesso({ api }: { api: string }) {
  const [me, setMe] = useState<Me | null>(null)
  const [errore, setErrore] = useState('')

  const verifica = useCallback(() => {
    chiamaApi<Me>(api, 'me')
      .then(setMe)
      .catch((e: Error) => setErrore(e.message))
  }, [api])

  useEffect(verifica, [verifica])

  const esci = useCallback(async () => {
    await chiamaApi(api, 'esci', {}).catch(() => undefined)
    setMe((m) => (m ? { ...m, utente: null } : m))
  }, [api])

  if (errore)
    return (
      <Scheda titolo="Server non raggiungibile">
        <p className="text-sm text-red-700">{errore}</p>
      </Scheda>
    )
  if (!me) return <div className="p-10 text-stone-500">Caricamento…</div>
  if (me.primoAvvio) return <PrimoAvvio api={api} onFatto={verifica} />
  if (!me.utente) return <Login api={api} onEntrato={(utente) => setMe({ ...me, utente })} />
  // `key` forza un archivio nuovo a ogni accesso.
  return <Gestionale key={me.utente.utente} archivio={new ArchivioRemoto(api)} api={api} utente={me.utente} onEsci={esci} />
}

function Login({ api, onEntrato }: { api: string; onEntrato: (u: Utente) => void }) {
  const [utente, setUtente] = useState('')
  const [password, setPassword] = useState('')
  const [errore, setErrore] = useState('')
  const [attesa, setAttesa] = useState(false)

  const entra = async () => {
    setAttesa(true)
    setErrore('')
    try {
      const r = await chiamaApi<{ utente: Utente }>(api, 'entra', { utente, password })
      onEntrato(r.utente)
    } catch (e) {
      setErrore((e as Error).message)
      setPassword('')
    } finally {
      setAttesa(false)
    }
  }

  return (
    <Scheda titolo="Accedi">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          entra()
        }}
      >
        <Campo label="Nome utente">
          <input className={input} autoComplete="username" autoCapitalize="none" required autoFocus value={utente} onChange={(e) => setUtente(e.target.value)} />
        </Campo>
        <Campo label="Password">
          <input className={input} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Campo>
        {errore ? <p className="text-sm text-red-700">{errore}</p> : null}
        <button className={btnPrimario} disabled={attesa}>
          {attesa ? 'Accesso…' : 'Entra'}
        </button>
      </form>
    </Scheda>
  )
}

type NuovoUtente = { utente: string; nome: string; password: string }

function PrimoAvvio({ api, onFatto }: { api: string; onFatto: () => void }) {
  const [codice, setCodice] = useState('')
  const [utenti, setUtenti] = useState<NuovoUtente[]>([
    { utente: '', nome: '', password: '' },
    { utente: '', nome: '', password: '' },
  ])
  const [errore, setErrore] = useState('')

  const cambia = (i: number, k: keyof NuovoUtente, v: string) =>
    setUtenti((u) => u.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const crea = async () => {
    setErrore('')
    try {
      await chiamaApi(api, 'installa', { codice, utenti: utenti.filter((u) => u.utente.trim()) })
      onFatto()
    } catch (e) {
      setErrore((e as Error).message)
    }
  }

  return (
    <Scheda
      titolo="Primo avvio"
      sottotitolo="Crea gli account di chi userà il gestionale. Il codice di installazione è quello che hai scritto in config.php."
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          crea()
        }}
      >
        <Campo label="Codice di installazione">
          <input className={input} type="password" required value={codice} onChange={(e) => setCodice(e.target.value)} />
        </Campo>
        {utenti.map((u, i) => (
          <fieldset key={i} className="space-y-3 rounded-xl border border-stone-200 p-4">
            <legend className="px-1 text-sm font-bold text-stone-900">Persona {i + 1}</legend>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Nome (visibile)">
                <input className={input} required={i === 0} placeholder={i === 0 ? 'Mario' : 'Michela'} value={u.nome} onChange={(e) => cambia(i, 'nome', e.target.value)} />
              </Campo>
              <Campo label="Nome utente">
                <input
                  className={input}
                  required={i === 0}
                  autoCapitalize="none"
                  placeholder={i === 0 ? 'mario' : 'michela'}
                  value={u.utente}
                  onChange={(e) => cambia(i, 'utente', e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                />
              </Campo>
            </div>
            <Campo label="Password (min. 10 caratteri)">
              <input className={input} type="password" autoComplete="new-password" minLength={10} required={i === 0 || !!u.utente} value={u.password} onChange={(e) => cambia(i, 'password', e.target.value)} />
            </Campo>
          </fieldset>
        ))}
        {errore ? <p className="text-sm text-red-700">{errore}</p> : null}
        <button className={btnPrimario}>Crea gli account</button>
      </form>
    </Scheda>
  )
}
