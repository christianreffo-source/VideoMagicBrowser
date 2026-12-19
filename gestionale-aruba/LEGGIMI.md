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
     index.html  app.js  app.css  api.php  config.php  dati/
   ```

3. Controlla che la cartella `dati` sia **scrivibile** (permessi 755; se dà errore, 775).

4. Apri `https://www.tuosito.it/gestionale/` (con **https**: senza non funziona, per sicurezza).
   Comparirà "Primo avvio": inserisci il codice del punto 1 e crea i due account
   (tu e Michela), ognuno con la propria password di almeno 10 caratteri.

Fatto. Da quel momento il primo avvio è disattivato e si entra solo con utente e password.
Ognuno può cambiare la propria password da **Impostazioni**.

## Come funziona

- I dati sono salvati sul server, nella cartella `dati/`. I file iniziano con `<?php exit; ?>`:
  anche se qualcuno ne conoscesse l'indirizzo, dal browser riceverebbe una pagina vuota.
- Il salvataggio è automatico. Se tu e Michela lavorate nello stesso momento, le modifiche
  vengono unite; l'altra persona le vede entro 30 secondi senza ricaricare la pagina.
- Ogni modifica è firmata ("Ultima modifica: Michela, 19 dic 2026") ed è nel **Registro attività**.
- Il server tiene una **copia di sicurezza al giorno** per 60 giorni (`dati/backup-AAAA-MM-GG.php`).
- Dopo 5 password sbagliate l'utente viene bloccato per 15 minuti.

## Aggiornare il programma

Ricarica via FTP solo `index.html`, `app.js`, `app.css` e `api.php`.
**Non sovrascrivere** la cartella `dati/` né il tuo `config.php`.

Per gli sviluppatori: i file `app.js` e `app.css` si rigenerano con `npm run build:gestionale`
dal codice in `src/app/gestionale/`.

## Ripristinare una copia di sicurezza

Scarica via FTP il file `dati/backup-AAAA-MM-GG.php`, cancella la prima riga (`<?php exit; ?>`),
rinominalo in `.json` e caricalo da **Impostazioni → Ripristina da backup**.
Attenzione: il file contiene `{"versione":…,"dati":{…}}`; il ripristino accetta anche questo formato.
