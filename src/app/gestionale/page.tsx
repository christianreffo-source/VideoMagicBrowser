import type { Metadata } from 'next'
import Gestionale from './Gestionale'

export const metadata: Metadata = {
  title: 'Gestionale scadenze associazione',
  description: 'Certificati medici, rinnovi corsi, quote, pagamenti e adempimenti',
}

export default function Page() {
  return <Gestionale />
}
