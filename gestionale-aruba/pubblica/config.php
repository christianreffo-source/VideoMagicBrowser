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

// ============================================================
//  Email (promemoria automatici e avvisi di nuove richieste)
// ============================================================

// 6) Indirizzo da cui partono le email: usa una casella del vostro dominio
//    (es. segreteria@tuosito.it), altrimenti finiscono nello spam.
//    Lascialo vuoto per non inviare email.
const MITTENTE_EMAIL = '';
const MITTENTE_NOME = 'Segreteria';

// 7) A chi avvisare quando arriva una richiesta dal modulo del sito e quando si avvicina
//    la scadenza di un corso/brevetto (BLSD, tesserino tecnico…) o di un adempimento
//    (uno o più indirizzi separati da virgola). Vuoto = nessun avviso.
const NOTIFICA_EMAIL = '';

// Anti-spam: quante richieste accettare al massimo in 24 ore dal modulo del sito.
const MAX_RICHIESTE_GIORNO = 30;

// 8) Indirizzo della vostra informativa privacy, mostrato nel modulo di contatto.
const URL_PRIVACY = '';

// 9) Facoltativo: un codice segreto per far partire i promemoria da un servizio
//    esterno (es. cron-job.org) anche nei giorni in cui nessuno apre il gestionale:
//    https://tuosito.it/gestionale/api.php?azione=cron&codice=IL-CODICE
const CODICE_CRON = '';
