// Versione dimostrativa: dati di esempio, salvati solo in questo browser.
import { createRoot } from 'react-dom/client'
import Gestionale from '../../src/app/gestionale/Gestionale'
import { Archivio } from '../../src/app/gestionale/archivio'
import { Dati, datiEsempio, normalizza } from '../../src/app/gestionale/lib'

const CHIAVE = 'gestionale-demo-2'
// Nella cornice della demo le finestre di conferma sono bloccate: si conferma sempre.
window.confirm = () => true
window.alert = (m?: unknown) => console.log(m)

class ArchivioDemo implements Archivio {
  readonly remoto = false
  async carica(): Promise<Dati> {
    try {
      const raw = localStorage.getItem(CHIAVE)
      if (raw) return normalizza(JSON.parse(raw))
    } catch {}
    return datiEsempio()
  }
  async salva(d: Dati) {
    try { localStorage.setItem(CHIAVE, JSON.stringify(d)) } catch {}
    return d
  }
  async novita() { return null }
}

const radice = document.getElementById('app')
if (radice) createRoot(radice).render(<Gestionale archivio={new ArchivioDemo()} />)
