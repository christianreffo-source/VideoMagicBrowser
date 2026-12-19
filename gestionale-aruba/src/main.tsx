// Punto di ingresso della versione online (cartella "pubblica" da caricare sul server).
import { createRoot } from 'react-dom/client'
import Accesso from '../../src/app/gestionale/Accesso'

const radice = document.getElementById('app')
if (radice) createRoot(radice).render(<Accesso api="api.php" />)
