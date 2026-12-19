// Dove vivono i dati: nel browser (demo locale) o sul server PHP (versione online).
import { Dati, caricaDati, normalizza, salvaDati, unisci } from './lib'

export type Utente = { utente: string; nome: string }

export type VoceRegistro = { il: string; da: string; azione: string }

export interface Archivio {
  readonly remoto: boolean
  carica(): Promise<Dati>
  // Salva e restituisce la versione definitiva (con timbri e modifiche altrui).
  salva(d: Dati): Promise<Dati>
  // Se qualcun altro ha salvato nel frattempo, restituisce i dati nuovi.
  novita(): Promise<Dati | null>
}

export class ArchivioLocale implements Archivio {
  readonly remoto = false
  async carica() {
    return caricaDati()
  }
  async salva(d: Dati) {
    salvaDati(d)
    return d
  }
  async novita() {
    return null
  }
}

export class ErroreApi extends Error {
  constructor(
    public stato: number,
    messaggio: string,
    public corpo: Record<string, unknown> = {},
  ) {
    super(messaggio)
  }
}

export const chiamaApi = async <T = Record<string, unknown>>(
  api: string,
  azione: string,
  corpo?: unknown,
): Promise<T> => {
  const r = await fetch(`${api}?azione=${azione}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Gestionale': '1' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  let json: Record<string, unknown> = {}
  try {
    json = await r.json()
  } catch {
    // risposta non JSON (es. errore del server)
  }
  if (!r.ok) throw new ErroreApi(r.status, String(json.errore ?? `Errore del server (${r.status})`), json)
  return json as T
}

type Risposta = { dati: unknown; versione: number }

export class ArchivioRemoto implements Archivio {
  readonly remoto = true
  private base: Dati | null = null // ultima versione ricevuta dal server
  private versione = 0
  private coda: Promise<unknown> = Promise.resolve() // un salvataggio alla volta

  constructor(private api: string) {}

  private ricevi(r: Risposta) {
    this.base = normalizza(r.dati)
    this.versione = r.versione
    return this.base
  }

  async carica() {
    return this.ricevi(await chiamaApi<Risposta>(this.api, 'carica'))
  }

  salva(locale: Dati): Promise<Dati> {
    const lavoro = this.coda.then(() => this.salvaOra(locale))
    this.coda = lavoro.catch(() => undefined)
    return lavoro
  }

  private async salvaOra(locale: Dati): Promise<Dati> {
    let daInviare = locale
    for (let tentativo = 0; tentativo < 4; tentativo++) {
      try {
        return this.ricevi(
          await chiamaApi<Risposta>(this.api, 'salva', { dati: daInviare, versione: this.versione }),
        )
      } catch (e) {
        // 409: l'altra persona ha salvato prima di noi → uniamo e riproviamo.
        if (!(e instanceof ErroreApi) || e.stato !== 409 || !this.base) throw e
        const vecchiaBase = this.base
        const server = this.ricevi(e.corpo as Risposta)
        daInviare = unisci(vecchiaBase, daInviare, server)
      }
    }
    throw new Error('Impossibile salvare: troppe modifiche contemporanee. Riprova.')
  }

  async novita() {
    const { versione } = await chiamaApi<{ versione: number }>(this.api, 'versione')
    if (versione === this.versione) return null
    return this.carica()
  }
}
