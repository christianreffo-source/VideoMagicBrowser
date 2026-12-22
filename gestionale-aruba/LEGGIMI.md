# Gestionale scadenze – installazione sul server Aruba

Serve solo un hosting con **PHP 7.4 o più recente** (gli hosting Linux di Aruba lo hanno).
Nessun database da creare.

## Installazione (una volta sola)

1. Apri `pubblica/config.php` con un editor di testo e scrivi un **codice di installazione**
   (una frase lunga a piacere) tra gli apici:

   ```php
   const CODICE_INSTALLAZIONE = 'la-nostra-frase-segreta-2026';
   ```

2. Con un programma FTP (es. FileZilla; i dati FTP sono nel pannello Aruba) carica **il contenuto**
   della cartella `pubblica/` in una nuova cartella del sito, per esempio `/gestionale/`:

   ```
   www.tuosito.it/gestionale/
     index.html  app.js  app.css  api.php  config.php
     modulo.html  modulo.js  modulo.css  dati/
   ```

   **Sito fatto con Grav:** la cartella `gestionale/` va accanto ai file di Grav (dove ci sono
   `index.php`, `user/`, `system/`), non dentro `user/`. Grav lascia passare le cartelle che
   esistono davvero, quindi `www.tuosito.it/gestionale/` apre il gestionale e non una pagina del sito.

3. Controlla che la cartella `dati` sia **scrivibile** (permessi 755; se dà errore, 775).

4. Apri `https://www.tuosito.it/gestionale/` (con **https**: senza non funziona, per sicurezza).
   Comparirà "Primo avvio": inserisci il codice del punto 1 e crea i due account
   (tu e Michela), ognuno con la propria password di almeno 10 caratteri.

Fatto. Da quel momento il primo avvio è disattivato e si entra solo con utente e password.
Ognuno può cambiare la propria password da **Impostazioni**.

## Email: promemoria e avvisi (facoltativo ma consigliato)

In `config.php` compila:

- `MITTENTE_EMAIL`: una casella del vostro dominio Aruba (es. `segreteria@tuosito.it`), da cui partono le email;
- `NOTIFICA_EMAIL`: dove ricevere l'avviso quando qualcuno compila il modulo sul sito, e il
  promemoria 30 e 7 giorni prima che scadano corsi e brevetti (BLSD, tesserino tecnico…) o adempimenti;
- `URL_PRIVACY`: l'indirizzo della vostra informativa privacy (compare nel modulo).

Poi, nel gestionale, **Impostazioni → Promemoria automatici**: sono già attivi (togli la spunta per fermarli); controlla i testi
(già pronti: 30 giorni prima "il certificato scade", 15 giorni prima "hai portato il certificato?")
e usa **Invia prova** per verificare che le email arrivino.

I promemoria partono una volta al giorno, la prima volta che qualcuno apre il gestionale.
Per farli partire anche nei giorni in cui nessuno lo apre, scrivi un codice in `CODICE_CRON` e
crea su un servizio gratuito come cron-job.org una chiamata giornaliera a
`https://www.tuosito.it/gestionale/api.php?azione=cron&codice=IL-TUO-CODICE`.

## Modulo di contatto sul sito

In **Impostazioni → Modulo di contatto** trovi il codice da incollare nella pagina del sito al posto
del modulo HubSpot. Chiede corso (Junior/Adulti), nome, cellulare ed email; le richieste arrivano nella
sezione **Contatti**, da dove le scrivi su WhatsApp con un clic e le trasformi in soci.
Protezioni anti-spam: campo trappola, gettone firmato dal server (invii immediati rifiutati),
limite di 5 invii l'ora per indirizzo e di 30 al giorno in tutto (`MAX_RICHIESTE_GIORNO` in
`config.php`), rifiuto dei messaggi con link, doppioni ignorati per 24 ore.

### Inserirlo in una pagina Grav

Il codice è un `<iframe>`; Grav mostra l'HTML scritto dentro le pagine.

- **Dal pannello di Grav (Admin):** apri la pagina, passa all'editor in modalità testo, incolla il
  codice dove vuoi il modulo e salva. Se Grav rifiuta il salvataggio per motivi di sicurezza
  ("potenziale XSS"), vai in **Configurazione → Sicurezza** e togli `iframe` dall'elenco dei tag
  pericolosi, oppure usa il metodo FTP qui sotto.
- **Via FTP:** apri il file della pagina, per esempio `user/pages/04.contatti/default.md`, incolla il
  codice sotto l'intestazione (dopo il secondo `---`) e salva. Grav lo mostra al successivo caricamento.

Togli poi il codice del vecchio modulo HubSpot dalla stessa pagina.

## Importare l'Excel dei soci e lo storico esami

**Libro soci → Importa da Excel**. Le colonne si riconoscono da sole dalle intestazioni; i file con più
fogli (es. Junior e Adulti) si importano insieme. Vale sia "una riga per esame" sia "una riga per
allievo con una colonna per cintura". Prima di confermare vedi un'anteprima; reimportare lo stesso
file non crea doppioni.

## Estratti conto

**Bilancio → Importa estratto conto** (Excel o CSV dall'home banking). I versamenti di contanti
e i movimenti già presenti sono esclusi in automatico. Se hai solo il PDF, mandalo a Claude in chat:
te lo converte in un file da importare.

## Come funziona

- I dati sono salvati sul server Aruba, nella cartella `gestionale/dati/` (file `archivio.php`, più
  una copia al giorno, `backup-AAAA-MM-GG.php`). Non passano da Grav né da servizi esterni. I file iniziano con `<?php exit; ?>`:
  anche se qualcuno ne conoscesse l'indirizzo, dal browser riceverebbe una pagina vuota.
- Il salvataggio è automatico. Se tu e Michela lavorate nello stesso momento, le modifiche
  vengono unite; l'altra persona le vede entro 30 secondi senza ricaricare la pagina.
- Ogni modifica è firmata ("Ultima modifica: Michela, 19 dic 2026") ed è nel **Registro attività**.
- Il server tiene una **copia di sicurezza al giorno** per 60 giorni (`dati/backup-AAAA-MM-GG.php`).
- Dopo 5 password sbagliate l'utente viene bloccato per 15 minuti.

## Aggiornare il programma

Ricarica via FTP `index.html`, `app.js`, `app.css`, `api.php` e i tre file `modulo.*`.
Se il tuo `config.php` è di una versione precedente, aggiungi a mano le nuove voci 6-9 (la sezione
"Email") copiandole dal nuovo `config.php`: senza, il gestionale funziona ma non invia email.
**Non sovrascrivere** la cartella `dati/` né il tuo `config.php`.

Per gli sviluppatori: i file `app.js` e `app.css` si rigenerano con `npm run build:gestionale`
dal codice in `src/app/gestionale/`.

## Ripristinare una copia di sicurezza

Scarica via FTP il file `dati/backup-AAAA-MM-GG.php`, cancella la prima riga (`<?php exit; ?>`),
rinominalo in `.json` e caricalo da **Impostazioni → Ripristina da backup**.
Attenzione: il file contiene `{"versione":…,"dati":{…}}`; il ripristino accetta anche questo formato.
