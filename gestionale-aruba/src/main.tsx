// Punto di ingresso della versione online (cartella "pubblica" da caricare sul server).
import { createRoot } from 'react-dom/client'
import Accesso from '../../src/app/gestionale/Accesso'

const radice = document.getElementById('app')
// Il gestionale non deve mai essere mostrato dentro un altro sito (clickjacking).
if (window.top !== window.self) {
  if (radice) radice.textContent = 'Apri il gestionale in una finestra a parte.'
} else if (radice) createRoot(radice).render(<Accesso api="api.php" />)
