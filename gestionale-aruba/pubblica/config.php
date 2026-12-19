<?php
// ============================================================
//  Configurazione del gestionale scadenze
// ============================================================

// 1) CODICE DI INSTALLAZIONE
//    Scrivi qui una frase lunga a piacere PRIMA di caricare i file sul server.
//    Serve una volta sola: al primo avvio il gestionale te la chiede per
//    creare gli account. Senza codice il primo avvio è bloccato, così nessun
//    altro può creare account al posto vostro.
const CODICE_INSTALLAZIONE = '';

// 2) CARTELLA DEI DATI
//    Di default è la sottocartella "dati". I file sono comunque protetti anche
//    se restano dentro il sito; se il tuo hosting lo permette puoi indicare una
//    cartella fuori dalla parte pubblica, es. dirname(__DIR__) . '/dati-gestionale'
const DIR_DATI = __DIR__ . '/dati';

// 3) Accetta solo connessioni sicure (https). Lascia true.
const RICHIEDI_HTTPS = true;

// 4) Dopo quante ore di inattività bisogna rifare l'accesso.
const ORE_SESSIONE = 12;

// 5) Per quanti giorni tenere le copie di sicurezza giornaliere.
const GIORNI_BACKUP = 60;
