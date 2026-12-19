'use client'

// Schermate di importazione: libro soci / esami, ed estratto conto.
import { ReactNode, useMemo, useState } from 'react'
import { CATEGORIE_ENTRATA, CATEGORIE_USCITA, Dati, Movimento, formattaData, formattaEuro, nuovoId } from './lib'
import {
  Campo,
  CampoMov,
  ETICHETTE_CAMPI,
  ETICHETTE_MOV,
  Foglio,
  Mappa,
  Riepilogo,
  RigaMovimento,
  applicaImportazione,
  leggiFile,
  mappaAutomatica,
  mappaMovimenti,
  preparaMovimenti,
} from './logica-importazione'

const btn = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimario = `${btn} bg-stone-900 text-white hover:bg-stone-700`
const btnSecondario = `${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-100`
const select = 'rounded-md border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900'

function Finestra({ titolo, children, piede, onChiudi }: { titolo: string; children: ReactNode; piede: ReactNode; onChiudi: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 sm:items-center sm:p-4" onClick={onChiudi}>
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="border-b border-stone-200 px-5 py-4 text-lg font-bold text-stone-900">{titolo}</h2>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 px-5 py-3">{piede}</div>
      </div>
    </div>
  )
}

function SceltaFile({ testo, onFile, errore }: { testo: ReactNode; onFile: (f: File) => void; errore: string }) {
  return (
    <div className="space-y-4">
      <div className="text-sm text-stone-700">{testo}</div>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 p-10 text-center hover:border-stone-500 hover:bg-stone-50">
        <span className="text-3xl">📄</span>
        <span className="font-semibold text-stone-900">Scegli il file Excel (.xlsx) o CSV</span>
        <span className="text-xs text-stone-500">Il file viene letto nel tuo browser: non viene caricato da nessuna parte finché non confermi.</span>
        <input type="file" accept=".xlsx,.csv,.txt" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </label>
      {errore ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{errore}</p> : null}
    </div>
  )
}

function SceltaFogli({ fogli, scelti, setScelti }: { fogli: Foglio[]; scelti: string[]; setScelti: (s: string[]) => void }) {
  if (fogli.length < 2) return null
  return (
    <div className="mb-4 rounded-lg bg-stone-50 p-3">
      <p className="mb-2 text-sm font-semibold text-stone-900">Il file ha {fogli.length} fogli: quali importo?</p>
      <div className="flex flex-wrap gap-3">
        {fogli.map((f) => (
          <label key={f.nome} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={scelti.includes(f.nome)}
              onChange={(e) => setScelti(e.target.checked ? [...scelti, f.nome] : scelti.filter((x) => x !== f.nome))}
            />
            {f.nome} <span className="text-xs text-stone-500">({Math.max(0, f.righe.length - 1)} righe)</span>
          </label>
        ))}
      </div>
    </div>
  )
}

// ---------- Libro soci ed esami ----------

export function Importazione({ dati, aggiorna, onChiudi }: { dati: Dati; aggiorna: (f: (d: Dati) => Dati) => void; onChiudi: () => void }) {
  const [fogli, setFogli] = useState<Foglio[] | null>(null)
  const [scelti, setScelti] = useState<string[]>([])
  const [mappa, setMappa] = useState<Mappa>({})
  const [titoli, setTitoli] = useState<Record<string, string>>({})
  const [errore, setErrore] = useState('')
  const [fatto, setFatto] = useState<Riepilogo | null>(null)

  const carica = async (f: File) => {
    setErrore('')
    try {
      const letti = (await leggiFile(f)).filter((x) => x.righe.length > 1)
      if (!letti.length) throw new Error('Il file sembra vuoto')
      const auto = mappaAutomatica(letti)
      setFogli(letti)
      setScelti(letti.map((x) => x.nome))
      setMappa(auto.mappa)
      setTitoli(auto.titoli)
    } catch (e) {
      setErrore((e as Error).message || 'File non leggibile')
    }
  }

  const fogliScelti = useMemo(() => (fogli ?? []).filter((f) => scelti.includes(f.nome)), [fogli, scelti])
  const anteprima = useMemo(() => (fogliScelti.length ? applicaImportazione(dati, fogliScelti, mappa) : null), [dati, fogliScelti, mappa])
  const haNome = Object.values(mappa).some((c) => c === 'cognome' || c === 'nominativo' || c === 'codiceFiscale')

  if (fatto)
    return (
      <Finestra titolo="Importazione completata" onChiudi={onChiudi} piede={<button className={btnPrimario} onClick={onChiudi}>Chiudi</button>}>
        <RiepilogoVista r={fatto} />
      </Finestra>
    )

  return (
    <Finestra
      titolo="Importa soci ed esami da Excel"
      onChiudi={onChiudi}
      piede={
        <>
          <button className={btnSecondario} onClick={onChiudi}>
            Annulla
          </button>
          {fogli ? (
            <button
              className={btnPrimario}
              disabled={!anteprima || !haNome || (anteprima.riepilogo.sociNuovi + anteprima.riepilogo.sociAggiornati + anteprima.riepilogo.esamiNuovi === 0)}
              onClick={() => {
                if (!anteprima) return
                aggiorna((d) => applicaImportazione(d, fogliScelti, mappa).dati)
                setFatto(anteprima.riepilogo)
              }}
            >
              Importa
            </button>
          ) : null}
        </>
      }
    >
      {!fogli ? (
        <SceltaFile
          errore={errore}
          onFile={carica}
          testo={
            <>
              <p>Puoi importare l&apos;elenco dei soci (attivi e storici) e lo storico degli esami. Le colonne vengono riconosciute in automatico dalle intestazioni.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
                <li>Funziona sia con <b>una riga per esame</b> (Allievo, Data, Grado…) sia con <b>una riga per allievo</b> e una colonna per ogni cintura con la data dentro.</li>
                <li>Se il file ha più fogli (es. Junior e Adulti) puoi importarli tutti insieme.</li>
                <li>Gli allievi già presenti vengono riconosciuti per codice fiscale o per nome: i dati già inseriti non vengono sovrascritti e gli esami non vengono duplicati.</li>
              </ul>
            </>
          }
        />
      ) : (
        <div>
          <SceltaFogli fogli={fogli} scelti={scelti} setScelti={setScelti} />
          <h3 className="mb-2 text-sm font-bold text-stone-900">Colonne riconosciute</h3>
          <p className="mb-3 text-xs text-stone-500">Controlla e correggi solo se serve.</p>
          <div className="mb-5 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {Object.keys(mappa).map((k) => (
              <label key={k} className="flex items-center justify-between gap-2 border-b border-stone-100 pb-1.5 text-sm">
                <span className={`truncate ${mappa[k] === 'ignora' ? 'text-stone-400' : 'font-semibold text-stone-900'}`}>{titoli[k]}</span>
                <select className={select} value={mappa[k]} onChange={(e) => setMappa({ ...mappa, [k]: e.target.value as Campo })}>
                  {(Object.keys(ETICHETTE_CAMPI) as Campo[]).map((c) => (
                    <option key={c} value={c}>
                      {c === 'colonnaGrado' ? `Data esame "${titoli[k]}"` : ETICHETTE_CAMPI[c]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {!haNome ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Indica almeno quale colonna contiene il cognome (o cognome e nome insieme).</p>
          ) : anteprima ? (
            <RiepilogoVista r={anteprima.riepilogo} anteprima />
          ) : null}
        </div>
      )}
    </Finestra>
  )
}

function RiepilogoVista({ r, anteprima }: { r: Riepilogo; anteprima?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['Nuovi soci', r.sociNuovi],
            ['Soci completati', r.sociAggiornati],
            ['Esami', r.esamiNuovi],
            ['Esami già presenti', r.esamiDoppi],
          ] as const
        ).map(([l, n]) => (
          <div key={l} className="rounded-xl border border-stone-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{l}</p>
            <p className="text-2xl font-bold tabular-nums text-stone-900">{n}</p>
          </div>
        ))}
      </div>
      {anteprima ? <p className="text-sm text-stone-600">Questa è un&apos;anteprima: non è ancora stato salvato nulla.</p> : null}
      {r.righeScartate.length ? (
        <details className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <summary className="cursor-pointer font-semibold">{r.righeScartate.length} righe non importate</summary>
          <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-xs">
            {r.righeScartate.map((x, i) => (
              <li key={i}>
                {x.foglio}, riga {x.riga}: {x.motivo}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

// ---------- Estratto conto ----------

export function ImportaMovimenti({ dati, aggiorna, onChiudi }: { dati: Dati; aggiorna: (f: (d: Dati) => Dati) => void; onChiudi: () => void }) {
  const [fogli, setFogli] = useState<Foglio[] | null>(null)
  const [scelti, setScelti] = useState<string[]>([])
  const [mappa, setMappa] = useState<Record<string, CampoMov>>({})
  const [titoli, setTitoli] = useState<Record<string, string>>({})
  const [righe, setRighe] = useState<RigaMovimento[]>([])
  const [scartate, setScartate] = useState(0)
  const [errore, setErrore] = useState('')
  const [fatto, setFatto] = useState<number | null>(null)

  const prepara = (f: Foglio[], m: Record<string, CampoMov>) => {
    const p = preparaMovimenti(dati, f, m)
    setRighe(p.righe)
    setScartate(p.scartate)
  }

  const carica = async (file: File) => {
    setErrore('')
    try {
      const letti = (await leggiFile(file)).filter((x) => x.righe.length > 1)
      if (!letti.length) throw new Error('Il file sembra vuoto')
      const auto = mappaMovimenti(letti)
      setFogli(letti)
      setScelti(letti.map((x) => x.nome))
      setMappa(auto.mappa)
      setTitoli(auto.titoli)
      prepara(letti, auto.mappa)
    } catch (e) {
      setErrore((e as Error).message || 'File non leggibile')
    }
  }

  const cambiaMappa = (m: Record<string, CampoMov>, s = scelti) => {
    setMappa(m)
    prepara((fogli ?? []).filter((f) => s.includes(f.nome)), m)
  }

  const inclusi = righe.filter((r) => r.includi)
  const entrate = inclusi.filter((r) => r.tipo === 'entrata').reduce((a, r) => a + r.importo, 0)
  const uscite = inclusi.filter((r) => r.tipo === 'uscita').reduce((a, r) => a + r.importo, 0)
  const cambia = (k: string, p: Partial<RigaMovimento>) => setRighe((rr) => rr.map((r) => (r.chiave === k ? { ...r, ...p } : r)))

  if (fatto != null)
    return (
      <Finestra titolo="Importazione completata" onChiudi={onChiudi} piede={<button className={btnPrimario} onClick={onChiudi}>Chiudi</button>}>
        <p className="text-sm text-stone-700">Aggiunti {fatto} movimenti alla prima nota.</p>
      </Finestra>
    )

  return (
    <Finestra
      titolo="Importa estratto conto o storico movimenti"
      onChiudi={onChiudi}
      piede={
        <>
          <button className={btnSecondario} onClick={onChiudi}>
            Annulla
          </button>
          {fogli ? (
            <button
              className={btnPrimario}
              disabled={!inclusi.length}
              onClick={() => {
                const nuovi: Movimento[] = inclusi.map((r) => ({
                  id: nuovoId(),
                  tipo: r.tipo,
                  stato: 'pagato',
                  data: r.data,
                  categoria: r.categoria,
                  descrizione: r.descrizione,
                  controparte: r.controparte,
                  metodo: r.metodo,
                  importo: r.importo,
                  ...(r.ricevuta ? { ricevuta: r.ricevuta } : {}),
                }))
                aggiorna((d) => ({ ...d, movimenti: [...d.movimenti, ...nuovi] }))
                setFatto(nuovi.length)
              }}
            >
              Importa {inclusi.length} movimenti
            </button>
          ) : null}
        </>
      }
    >
      {!fogli ? (
        <SceltaFile
          errore={errore}
          onFile={carica}
          testo={
            <>
              <p>Carica l&apos;estratto conto scaricato dall&apos;home banking (Excel o CSV) o un file di movimenti degli anni passati.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
                <li>Data, descrizione e importo (o Dare/Avere) vengono riconosciuti da soli, e la categoria viene proposta in base alla descrizione.</li>
                <li>I movimenti già presenti (stesso importo, entro 3 giorni) e i versamenti di contanti già registrati con le ricevute sono esclusi in automatico.</li>
                <li>Hai solo il PDF? Mandalo in chat a Claude: te lo converte in un file da importare qui.</li>
              </ul>
            </>
          }
        />
      ) : (
        <div>
          <SceltaFogli
            fogli={fogli}
            scelti={scelti}
            setScelti={(s) => {
              setScelti(s)
              cambiaMappa(mappa, s)
            }}
          />
          <details className="mb-4 rounded-lg border border-stone-200 px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-stone-900">Colonne riconosciute</summary>
            <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {Object.keys(mappa).map((k) => (
                <label key={k} className="flex items-center justify-between gap-2 text-sm">
                  <span className={mappa[k] === 'ignora' ? 'text-stone-400' : 'font-semibold'}>{titoli[k]}</span>
                  <select className={select} value={mappa[k]} onChange={(e) => cambiaMappa({ ...mappa, [k]: e.target.value as CampoMov })}>
                    {(Object.keys(ETICHETTE_MOV) as CampoMov[]).map((c) => (
                      <option key={c} value={c}>
                        {ETICHETTE_MOV[c]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
          <p className="mb-2 text-sm text-stone-700">
            Selezionati {inclusi.length} di {righe.length}: <span className="font-semibold text-emerald-700">+{formattaEuro(entrate)}</span>{' '}
            <span className="font-semibold text-red-700">−{formattaEuro(uscite)}</span>
            {scartate ? <span className="text-stone-500"> · {scartate} righe senza data o importo ignorate</span> : null}
          </p>
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-stone-50 text-stone-500">
                <tr>
                  <th className="px-2 py-2"></th>
                  <th className="px-2 py-2">Data</th>
                  <th className="px-2 py-2">Descrizione</th>
                  <th className="px-2 py-2">Categoria</th>
                  <th className="px-2 py-2 text-right">Importo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {righe.map((r) => (
                  <tr key={r.chiave} className={r.includi ? '' : 'bg-stone-50 text-stone-400'}>
                    <td className="px-2 py-1.5">
                      <input type="checkbox" checked={r.includi} onChange={(e) => cambia(r.chiave, { includi: e.target.checked })} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">{formattaData(r.data)}</td>
                    <td className="px-2 py-1.5">
                      <p className="line-clamp-2">{r.descrizione}</p>
                      {r.avviso ? <p className="font-semibold text-amber-700">⚠️ {r.avviso}</p> : null}
                    </td>
                    <td className="px-2 py-1.5">
                      <select className={select} value={r.categoria} onChange={(e) => cambia(r.chiave, { categoria: e.target.value })}>
                        {[...new Set([...(r.tipo === 'entrata' ? CATEGORIE_ENTRATA : CATEGORIE_USCITA), r.categoria])].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className={`whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums ${r.tipo === 'entrata' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {r.tipo === 'entrata' ? '+' : '−'}
                      {formattaEuro(r.importo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Finestra>
  )
}
