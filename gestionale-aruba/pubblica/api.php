<?php
// Backend del gestionale scadenze: accesso, salvataggio dati, registro attività.
// Funziona con PHP 7.4+ su qualsiasi hosting Linux, senza database.
declare(strict_types=1);

require __DIR__ . '/config.php';
date_default_timezone_set('Europe/Rome');
foreach (['MITTENTE_EMAIL' => '', 'MITTENTE_NOME' => 'Segreteria', 'NOTIFICA_EMAIL' => '', 'URL_PRIVACY' => '', 'CODICE_CRON' => '', 'MAX_RICHIESTE_GIORNO' => 30] as $k => $v) {
    if (!defined($k)) define($k, $v); // config.php di una versione precedente
}

const GUARDIA = "<?php exit; ?>\n"; // impedisce di scaricare i file dati dal browser
const MAX_TENTATIVI_UTENTE = 5; // per nome utente
const MAX_TENTATIVI_IP = 20; // per indirizzo: tu e Michela potreste essere sulla stessa rete
const FINESTRA_TENTATIVI = 900; // secondi
const MAX_CORPO = 10 * 1024 * 1024;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');

function rispondi(int $stato, array $corpo): void
{
    http_response_code($stato);
    echo json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
if (RICHIEDI_HTTPS && !$https) {
    rispondi(403, ['errore' => 'Per sicurezza il gestionale funziona solo con https://']);
}

// ---------- Archivio su file ----------

if (!is_dir(DIR_DATI) && !@mkdir(DIR_DATI, 0700, true)) {
    rispondi(500, ['errore' => 'Non riesco a creare la cartella dei dati: controlla i permessi']);
}
foreach (['index.html' => '', '.htaccess' => "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n"] as $f => $c) {
    if (!is_file(DIR_DATI . '/' . $f)) @file_put_contents(DIR_DATI . '/' . $f, $c);
}
if (!is_writable(DIR_DATI)) {
    rispondi(500, ['errore' => 'La cartella dei dati non è scrivibile: controlla i permessi (755 o 775)']);
}

function file_dati(string $nome): string
{
    return DIR_DATI . '/' . $nome . '.php';
}

function leggi(string $nome, $predefinito)
{
    $f = file_dati($nome);
    if (!is_file($f)) return $predefinito;
    $s = (string) file_get_contents($f);
    if (strncmp($s, GUARDIA, strlen(GUARDIA)) === 0) $s = substr($s, strlen(GUARDIA));
    $v = json_decode($s, true);
    return $v === null ? $predefinito : $v;
}

function scrivi(string $nome, $valore): void
{
    $f = file_dati($nome);
    $tmp = $f . '.' . bin2hex(random_bytes(6)) . '.tmp';
    $json = json_encode($valore, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    if ($json === false || file_put_contents($tmp, GUARDIA . $json) === false || !rename($tmp, $f)) {
        @unlink($tmp);
        rispondi(500, ['errore' => 'Salvataggio non riuscito sul server']);
    }
}

// Un'operazione di scrittura alla volta.
$blocco = fopen(DIR_DATI . '/.blocco', 'c');
function blocca(): void
{
    global $blocco;
    flock($blocco, LOCK_EX);
}

function archivio_vuoto(): array
{
    return [
        'versione' => 0,
        'dati' => [
            'versione' => 1,
            'soci' => [], 'corsi' => [], 'movimenti' => [], 'adempimenti' => [], 'esami' => [], 'contatti' => [],
            'impostazioni' => ['nomeAssociazione' => 'La mia associazione', 'giorniPreavviso' => 30],
        ],
    ];
}

function registra(array $voci): void
{
    if (!$voci) return;
    $registro = leggi('registro', []);
    array_push($registro, ...$voci);
    scrivi('registro', array_slice($registro, -1000));
}

function adesso(): string
{
    return gmdate('Y-m-d\TH:i:s\Z');
}

// ---------- Sessione ----------

$percorso = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
// Sessioni nella nostra cartella: sugli hosting condivisi quella di sistema
// viene ripulita dagli altri siti e si verrebbe disconnessi dopo pochi minuti.
$dir_sessioni = DIR_DATI . '/sessioni';
if (!is_dir($dir_sessioni)) @mkdir($dir_sessioni, 0700, true);
if (!is_file($dir_sessioni . '/index.html')) @file_put_contents($dir_sessioni . '/index.html', '');
session_save_path($dir_sessioni);
ini_set('session.gc_probability', '1');
ini_set('session.gc_divisor', '100');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
ini_set('session.gc_maxlifetime', (string) (ORE_SESSIONE * 3600));
session_name('gestionale_sid');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => $percorso,
    'secure' => $https,
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

if (isset($_SESSION['ultimo']) && time() - $_SESSION['ultimo'] > ORE_SESSIONE * 3600) {
    $_SESSION = [];
    session_regenerate_id(true);
}

$utenti = leggi('utenti', []);

function utente_corrente(): ?array
{
    global $utenti;
    $u = $_SESSION['utente'] ?? null;
    if (!is_string($u) || !isset($utenti[$u])) return null;
    $_SESSION['ultimo'] = time();
    return ['utente' => $u, 'nome' => $utenti[$u]['nome']];
}

function richiedi_utente(): array
{
    $u = utente_corrente();
    if (!$u) rispondi(401, ['errore' => 'Sessione scaduta: accedi di nuovo']);
    return $u;
}

// ---------- Richiesta ----------

$azione = $_GET['azione'] ?? '';
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$corpo = [];
if ($metodo === 'POST') {
    // Intestazione obbligatoria: un altro sito non può impostarla (protezione CSRF).
    if (($_SERVER['HTTP_X_GESTIONALE'] ?? '') !== '1') rispondi(403, ['errore' => 'Richiesta non valida']);
    $grezzo = file_get_contents('php://input', false, null, 0, MAX_CORPO + 1);
    if (strlen((string) $grezzo) > MAX_CORPO) rispondi(413, ['errore' => 'Dati troppo grandi']);
    $corpo = json_decode((string) $grezzo, true);
    if (!is_array($corpo)) rispondi(400, ['errore' => 'Richiesta non valida']);
}

$solo_post = ['installa', 'entra', 'esci', 'salva', 'password', 'contatto', 'provaPromemoria', 'inviaPromemoria'];
if (in_array($azione, $solo_post, true) && $metodo !== 'POST') rispondi(405, ['errore' => 'Metodo non consentito']);

switch ($azione) {
    case 'me':
        rispondi(200, ['utente' => utente_corrente(), 'primoAvvio' => count($utenti) === 0]);

    case 'installa':
        blocca();
        $utenti = leggi('utenti', []);
        if (count($utenti) > 0) rispondi(403, ['errore' => 'Gli account sono già stati creati']);
        if (CODICE_INSTALLAZIONE === '') {
            rispondi(403, ['errore' => 'Scrivi prima un codice di installazione in config.php']);
        }
        if (!hash_equals(CODICE_INSTALLAZIONE, (string) ($corpo['codice'] ?? ''))) {
            sleep(2);
            rispondi(403, ['errore' => 'Codice di installazione errato']);
        }
        $nuovi = $corpo['utenti'] ?? null;
        if (!is_array($nuovi) || count($nuovi) < 1 || count($nuovi) > 10) rispondi(400, ['errore' => 'Indica almeno una persona']);
        $creati = [];
        foreach ($nuovi as $n) {
            $id = strtolower(trim((string) ($n['utente'] ?? '')));
            $nome = trim((string) ($n['nome'] ?? ''));
            $pw = (string) ($n['password'] ?? '');
            if (!preg_match('/^[a-z0-9._-]{2,30}$/', $id)) rispondi(400, ['errore' => "Nome utente non valido: usa 2-30 lettere minuscole o numeri"]);
            if ($nome === '' || mb_strlen($nome) > 40) rispondi(400, ['errore' => "Indica il nome di $id"]);
            if (strlen($pw) < 10) rispondi(400, ['errore' => "La password di $nome deve avere almeno 10 caratteri"]);
            if (isset($creati[$id])) rispondi(400, ['errore' => "Il nome utente $id è ripetuto"]);
            $creati[$id] = ['nome' => $nome, 'hash' => password_hash($pw, PASSWORD_DEFAULT)];
        }
        scrivi('utenti', $creati);
        registra([['il' => adesso(), 'da' => 'Sistema', 'azione' => 'Creati gli account: ' . implode(', ', array_column($creati, 'nome'))]]);
        rispondi(200, ['ok' => true]);

    case 'entra':
        $ip = $_SERVER['REMOTE_ADDR'] ?? '?';
        $id = strtolower(trim((string) ($corpo['utente'] ?? '')));
        $pw = (string) ($corpo['password'] ?? '');
        blocca();
        $tentativi = leggi('tentativi', []);
        $ora = time();
        foreach ($tentativi as $k => $lista) {
            $tentativi[$k] = array_values(array_filter($lista, fn($t) => $ora - $t < FINESTRA_TENTATIVI));
            if (!$tentativi[$k]) unset($tentativi[$k]);
        }
        $chiavi = ['ip:' . $ip, 'u:' . $id];
        foreach ($chiavi as $k) {
            $limite = strncmp($k, 'ip:', 3) === 0 ? MAX_TENTATIVI_IP : MAX_TENTATIVI_UTENTE;
            if (count($tentativi[$k] ?? []) >= $limite) {
                scrivi('tentativi', $tentativi);
                rispondi(429, ['errore' => 'Troppi tentativi sbagliati: riprova tra 15 minuti']);
            }
        }
        $utenti = leggi('utenti', []);
        // Verifica sempre un hash, anche se l'utente non esiste, per non rivelarlo dai tempi.
        $hash = $utenti[$id]['hash'] ?? '$2y$10$rUeA7yjW1b2xc8M26xQCw.nLTxufLiGo/bkf/g9WgRomS4uHpUpjS';
        if (!isset($utenti[$id]) || !password_verify($pw, $hash)) {
            foreach ($chiavi as $k) $tentativi[$k][] = $ora;
            scrivi('tentativi', $tentativi);
            rispondi(403, ['errore' => 'Nome utente o password errati']);
        }
        foreach ($chiavi as $k) unset($tentativi[$k]);
        scrivi('tentativi', $tentativi);
        if (password_needs_rehash($hash, PASSWORD_DEFAULT)) {
            $utenti[$id]['hash'] = password_hash($pw, PASSWORD_DEFAULT);
            scrivi('utenti', $utenti);
        }
        session_regenerate_id(true);
        $_SESSION['utente'] = $id;
        $_SESSION['ultimo'] = time();
        rispondi(200, ['utente' => ['utente' => $id, 'nome' => $utenti[$id]['nome']]]);

    case 'esci':
        $_SESSION = [];
        session_destroy();
        rispondi(200, ['ok' => true]);

    case 'carica':
        richiedi_utente();
        promemoria_del_giorno();
        rispondi(200, leggi('archivio', archivio_vuoto()));

    case 'versione':
        richiedi_utente();
        promemoria_del_giorno();
        rispondi(200, ['versione' => leggi('archivio', archivio_vuoto())['versione']]);

    case 'cron':
        if (CODICE_CRON === '' || !hash_equals(CODICE_CRON, (string) ($_GET['codice'] ?? ''))) rispondi(403, ['errore' => 'Codice errato']);
        rispondi(200, ['inviati' => promemoria_del_giorno()]);

    case 'statoPromemoria':
        richiedi_utente();
        rispondi(200, [
            'email' => MITTENTE_EMAIL !== '',
            'mittente' => MITTENTE_EMAIL,
            'inviati' => array_reverse(array_slice(leggi('promemoria-registro', []), -200)),
        ]);

    case 'provaPromemoria':
        $u = richiedi_utente();
        if (MITTENTE_EMAIL === '') rispondi(400, ['errore' => 'Indica prima MITTENTE_EMAIL in config.php']);
        $a = trim((string) ($corpo['email'] ?? ''));
        if (!filter_var($a, FILTER_VALIDATE_EMAIL)) rispondi(400, ['errore' => 'Indirizzo email non valido']);
        $r = is_array($corpo['regola'] ?? null) ? $corpo['regola'] : [];
        $dati = leggi('archivio', archivio_vuoto())['dati'];
        $valori = ['nome' => $u['nome'], 'cognome' => '', 'data' => date('d/m/Y', strtotime('+30 days')), 'giorni' => '30', 'associazione' => $dati['impostazioni']['nomeAssociazione'] ?? ''];
        $ok = invia_email($a, '[PROVA] ' . sostituisci((string) ($r['oggetto'] ?? 'Prova'), $valori), sostituisci((string) ($r['testo'] ?? 'Prova'), $valori));
        if (!$ok) rispondi(500, ['errore' => 'Il server non è riuscito a inviare l\'email: verifica MITTENTE_EMAIL']);
        rispondi(200, ['ok' => true]);

    case 'inviaPromemoria':
        $u = richiedi_utente();
        if (MITTENTE_EMAIL === '') rispondi(400, ['errore' => 'Indica prima MITTENTE_EMAIL in config.php']);
        // L'indirizzo si legge dalla scheda del socio, non dal browser.
        $socio = null;
        foreach (leggi('archivio', archivio_vuoto())['dati']['soci'] ?? [] as $s) {
            if (($s['id'] ?? '') === (string) ($corpo['socioId'] ?? '')) $socio = $s;
        }
        $a = trim((string) ($socio['email'] ?? ''));
        if (!filter_var($a, FILTER_VALIDATE_EMAIL)) rispondi(400, ['errore' => 'In anagrafica non c\'è un indirizzo email valido']);
        $oggetto = mb_substr(trim((string) ($corpo['oggetto'] ?? '')), 0, 200);
        $testo = mb_substr(trim((string) ($corpo['testo'] ?? '')), 0, 5000);
        if ($oggetto === '' || $testo === '') rispondi(400, ['errore' => 'Messaggio vuoto']);
        // Le risposte del socio arrivano alla segreteria.
        $risposta = trim(explode(',', NOTIFICA_EMAIL)[0]);
        if (!invia_email($a, $oggetto, $testo, $risposta)) rispondi(500, ['errore' => 'Il server non è riuscito a inviare l\'email: verifica MITTENTE_EMAIL']);
        blocca();
        $chi = trim(($socio['nome'] ?? '') . ' ' . ($socio['cognome'] ?? ''));
        $registro = leggi('promemoria-registro', []);
        $registro[] = ['il' => adesso(), 'a' => "$chi <$a>", 'oggetto' => $oggetto];
        scrivi('promemoria-registro', array_slice($registro, -500));
        registra([['il' => adesso(), 'da' => $u['nome'], 'azione' => "Inviata email a $chi: $oggetto"]]);
        rispondi(200, ['ok' => true]);

    // ---------- Modulo di contatto pubblico (per il sito) ----------

    case 'infoModulo':
        $dati = leggi('archivio', archivio_vuoto())['dati'];
        // Gettone firmato con l'ora del server: chi invia deve aver prima aperto il modulo.
        $ora = (string) time();
        rispondi(200, ['associazione' => $dati['impostazioni']['nomeAssociazione'] ?? '', 'privacy' => URL_PRIVACY,
            'gettone' => $ora . '.' . hash_hmac('sha256', $ora, segreto_modulo())]);

    case 'contatto':
        // Trappola anti-spam: campo nascosto compilato.
        if (trim((string) ($corpo['sito'] ?? '')) !== '') rispondi(200, ['ok' => true]);
        // Il gettone deve essere firmato da noi, vecchio almeno 3 secondi e al massimo un giorno.
        [$quando, $firma] = array_pad(explode('.', (string) ($corpo['gettone'] ?? ''), 2), 2, '');
        $eta = time() - (int) $quando;
        if (!hash_equals(hash_hmac('sha256', $quando, segreto_modulo()), $firma) || $eta > 86400) {
            rispondi(400, ['errore' => 'Il modulo è scaduto: premi di nuovo Invia tra qualche secondo', 'nuovoGettone' => true]);
        }
        if ($eta < 3) rispondi(400, ['errore' => 'Invio troppo veloce: premi di nuovo Invia tra qualche secondo']);
        $campo = function (string $k, int $max) use ($corpo): string {
            return mb_substr(trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', (string) ($corpo[$k] ?? ''))), 0, $max);
        };
        $nome = $campo('nome', 60);
        $cognome = $campo('cognome', 60);
        $email = strtolower($campo('email', 120));
        $telefono = preg_replace('/[^\d+ ]/', '', $campo('telefono', 30));
        $corso = in_array($corpo['corso'] ?? '', ['junior', 'adulti'], true) ? $corpo['corso'] : '';
        $messaggio = $campo('messaggio', 1500);
        if ($nome === '') rispondi(400, ['errore' => 'Indica il tuo nome']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) rispondi(400, ['errore' => 'Indirizzo email non valido']);
        if (strlen(preg_replace('/\D/', '', $telefono)) < 8) rispondi(400, ['errore' => 'Indica un numero di cellulare valido']);
        if ($corso === '') rispondi(400, ['errore' => 'Scegli il corso che ti interessa']);
        if (($corpo['consenso'] ?? false) !== true) rispondi(400, ['errore' => 'Serve il consenso al trattamento dei dati']);
        if (contiene_link("$nome $cognome $messaggio")) rispondi(400, ['errore' => 'Togli link e indirizzi di siti dal messaggio e riprova']);

        blocca();
        $ip = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '?'); // non salviamo l'IP in chiaro
        $archivio = leggi('archivio', archivio_vuoto());
        // Doppione: stessa persona (nome e corso, con la stessa email o lo stesso cellulare) nelle ultime 24 ore.
        // Un genitore che iscrive due figli ha nomi diversi, quindi passa.
        $chi = fn(array $x): string => mb_strtolower(trim(($x['nome'] ?? '') . ' ' . ($x['cognome'] ?? ''))) . '|' . ($x['corso'] ?? '');
        $numero = fn(string $t): string => substr(preg_replace('/\D/', '', $t), -9);
        $nuovo = ['nome' => $nome, 'cognome' => $cognome, 'corso' => $corso];
        foreach ($archivio['dati']['contatti'] ?? [] as $c) {
            if (($c['origine'] ?? '') !== 'modulo' || time() - strtotime((string) ($c['data'] ?? '')) > 86400 || $chi($c) !== $chi($nuovo)) continue;
            if (($c['email'] ?? '') === $email || $numero((string) ($c['telefono'] ?? '')) === $numero($telefono)) rispondi(200, ['ok' => true]);
        }

        // Limiti: 5 richieste l'ora per indirizzo e un tetto complessivo al giorno.
        $limiti = array_values(array_filter(leggi('limiti-modulo', []), fn($t) => time() - $t[1] < 86400));
        $stesso = array_filter($limiti, fn($t) => $t[0] === $ip && time() - $t[1] < 3600);
        if (count($stesso) >= 5 || count($limiti) >= MAX_RICHIESTE_GIORNO) rispondi(429, ['errore' => 'Troppe richieste: riprova più tardi']);
        $limiti[] = [$ip, time()];
        scrivi('limiti-modulo', $limiti);

        $archivio['dati']['contatti'][] = [
            'id' => bin2hex(random_bytes(8)),
            'data' => gmdate('Y-m-d\TH:i:s\Z'),
            'nome' => $nome, 'cognome' => $cognome, 'email' => $email, 'telefono' => $telefono,
            'corso' => $corso, 'messaggio' => $messaggio, 'stato' => 'nuovo', 'note' => '', 'origine' => 'modulo',
            'consenso' => gmdate('Y-m-d\TH:i:s\Z'),
            '_da' => 'Modulo sito', '_il' => adesso(),
        ];
        $archivio['versione']++;
        scrivi('archivio', $archivio);
        registra([['il' => adesso(), 'da' => 'Modulo sito', 'azione' => "Nuova richiesta: $nome $cognome (" . ($corso === 'junior' ? 'Junior' : 'Adulti') . ')']]);
        if (NOTIFICA_EMAIL !== '' && MITTENTE_EMAIL !== '') {
            foreach (array_filter(array_map('trim', explode(',', NOTIFICA_EMAIL))) as $dest) {
                invia_email($dest, "Nuova richiesta dal sito: $nome $cognome", "Nome: $nome $cognome\nCorso: " . ($corso === 'junior' ? 'Junior' : 'Adulti') . "\nCellulare: $telefono\nEmail: $email\n\n$messaggio\n\nLa trovi nel gestionale, sezione Contatti.", $email);
            }
        }
        rispondi(200, ['ok' => true]);

    case 'registro':
        richiedi_utente();
        rispondi(200, ['voci' => array_reverse(array_slice(leggi('registro', []), -300))]);

    case 'password':
        $u = richiedi_utente();
        blocca();
        $utenti = leggi('utenti', []);
        if (!password_verify((string) ($corpo['vecchia'] ?? ''), $utenti[$u['utente']]['hash'])) {
            sleep(1);
            rispondi(403, ['errore' => 'La password attuale non è corretta']);
        }
        $nuova = (string) ($corpo['nuova'] ?? '');
        if (strlen($nuova) < 10) rispondi(400, ['errore' => 'La nuova password deve avere almeno 10 caratteri']);
        $utenti[$u['utente']]['hash'] = password_hash($nuova, PASSWORD_DEFAULT);
        scrivi('utenti', $utenti);
        registra([['il' => adesso(), 'da' => $u['nome'], 'azione' => 'Ha cambiato la propria password']]);
        rispondi(200, ['ok' => true]);

    case 'salva':
        $u = richiedi_utente();
        $nuovi = $corpo['dati'] ?? null;
        if (!is_array($nuovi)) rispondi(400, ['errore' => 'Dati non validi']);
        blocca();
        $archivio = leggi('archivio', archivio_vuoto());
        if ((int) ($corpo['versione'] ?? -1) !== (int) $archivio['versione']) {
            // Qualcun altro ha salvato prima: il browser unisce le modifiche e riprova.
            rispondi(409, ['errore' => 'Dati modificati da un altro utente', 'dati' => $archivio['dati'], 'versione' => $archivio['versione']]);
        }
        [$dati, $voci] = applica_modifiche($archivio['dati'], $nuovi, $u['nome']);
        if (!$voci) rispondi(200, $archivio); // nessuna modifica reale

        // Copia di sicurezza: la prima versione di ogni giorno.
        $oggi = gmdate('Y-m-d');
        if (!is_file(file_dati('backup-' . $oggi)) && $archivio['versione'] > 0) {
            scrivi('backup-' . $oggi, $archivio);
            foreach (glob(DIR_DATI . '/backup-*.php') ?: [] as $f) {
                if (filemtime($f) < time() - GIORNI_BACKUP * 86400) @unlink($f);
            }
        }
        $archivio = ['versione' => $archivio['versione'] + 1, 'dati' => $dati];
        scrivi('archivio', $archivio);
        registra($voci);
        rispondi(200, $archivio);

    default:
        rispondi(404, ['errore' => 'Azione sconosciuta']);
}

// Confronta i dati ricevuti con quelli salvati: timbra chi ha modificato cosa
// (il timbro lo mette il server, non il browser) e prepara le voci del registro.
function applica_modifiche(array $vecchi, array $nuovi, string $chi): array
{
    $nomi = ['soci' => 'socio', 'corsi' => 'corso', 'movimenti' => 'movimento', 'adempimenti' => 'adempimento', 'esami' => 'esame', 'contatti' => 'contatto'];
    $ora = adesso();
    $voci = [];
    $risultato = ['versione' => 1];
    $senza_firma = function (array $x): string {
        unset($x['_da'], $x['_il']);
        return json_encode($x, JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    };
    foreach ($nomi as $chiave => $nome) {
        $prima = [];
        foreach ($vecchi[$chiave] ?? [] as $x) $prima[$x['id']] = $x;
        $lista = [];
        $visti = [];
        foreach (is_array($nuovi[$chiave] ?? null) ? $nuovi[$chiave] : [] as $x) {
            if (!is_array($x) || !is_string($x['id'] ?? null) || !preg_match('/^[A-Za-z0-9-]{1,64}$/', $x['id'])) continue;
            if (isset($visti[$x['id']])) continue;
            $visti[$x['id']] = true;
            $vecchio = $prima[$x['id']] ?? null;
            if ($vecchio === null || $senza_firma($vecchio) !== $senza_firma($x)) {
                $x['_da'] = $chi;
                $x['_il'] = $ora;
                $voci[] = ['il' => $ora, 'da' => $chi, 'azione' => ($vecchio ? 'Modificato ' : 'Aggiunto ') . $nome . ': ' . etichetta($chiave, $x)];
            } else {
                $x['_da'] = $vecchio['_da'] ?? null;
                $x['_il'] = $vecchio['_il'] ?? null;
                if ($x['_da'] === null) unset($x['_da'], $x['_il']);
            }
            $lista[] = $x;
        }
        foreach ($prima as $id => $x) {
            if (!isset($visti[$id])) $voci[] = ['il' => $ora, 'da' => $chi, 'azione' => "Eliminato $nome: " . etichetta($chiave, $x)];
        }
        $risultato[$chiave] = $lista;
    }
    $imp = is_array($nuovi['impostazioni'] ?? null) ? $nuovi['impostazioni'] : ($vecchi['impostazioni'] ?? []);
    if (json_encode($imp) !== json_encode($vecchi['impostazioni'] ?? null)) {
        $voci[] = ['il' => $ora, 'da' => $chi, 'azione' => 'Modificate le impostazioni'];
    }
    $risultato['impostazioni'] = $imp;
    // Un'importazione o un ripristino generano tante voci: le riassumiamo.
    if (count($voci) > 15) {
        $voci = [['il' => $ora, 'da' => $chi, 'azione' => 'Modifica di massa (importazione o ripristino): ' . count($voci) . ' record']];
    }
    return [$risultato, $voci];
}

function etichetta(string $chiave, array $x): string
{
    $t = function ($v): string { return is_scalar($v) ? (string) $v : ''; };
    switch ($chiave) {
        case 'soci': $s = trim($t($x['nome'] ?? '') . ' ' . $t($x['cognome'] ?? '')); break;
        case 'corsi': $s = $t($x['titolo'] ?? '') . ' – ' . $t($x['partecipante'] ?? ''); break;
        case 'contatti': $s = trim($t($x['nome'] ?? '') . ' ' . $t($x['cognome'] ?? '')); break;
        case 'esami': $s = $t($x['grado'] ?? '') . ' del ' . $t($x['data'] ?? ''); break;
        case 'movimenti': $s = $t($x['descrizione'] ?? '') . ' (' . number_format((float) ($x['importo'] ?? 0), 2, ',', '.') . ' €)'; break;
        default: $s = $t($x['titolo'] ?? '');
    }
    return mb_substr($s, 0, 120);
}

// ---------- Email ----------

function segreto_modulo(): string
{
    $s = leggi('segreto-modulo', []);
    if (empty($s['chiave'])) {
        blocca();
        $s = leggi('segreto-modulo', []);
        if (empty($s['chiave'])) scrivi('segreto-modulo', $s = ['chiave' => bin2hex(random_bytes(32))]);
    }
    return $s['chiave'];
}

function contiene_link(string $testo): bool
{
    // Gli indirizzi email sono ammessi: si tolgono prima del controllo.
    $testo = preg_replace('/[\w.+-]+@[\w-]+(\.[\w-]+)+/u', ' ', $testo);
    return (bool) preg_match('~https?://|www\.|<a\s|\[url|\b[a-z0-9-]{2,}\.(com|net|org|info|biz|ru|cn|xyz|top|online|site|shop|club|io|ly)\b~i', (string) $testo);
}

function sostituisci(string $testo, array $valori): string
{
    foreach ($valori as $k => $v) $testo = str_replace('{' . $k . '}', (string) $v, $testo);
    return $testo;
}

function invia_email(string $a, string $oggetto, string $testo, string $rispondi_a = ''): bool
{
    if (MITTENTE_EMAIL === '' || !filter_var($a, FILTER_VALIDATE_EMAIL)) return false;
    $pulisci = fn(string $x): string => trim(str_replace(["\r", "\n"], ' ', $x));
    $intestazioni = [
        'From: ' . mb_encode_mimeheader($pulisci(MITTENTE_NOME), 'UTF-8') . ' <' . MITTENTE_EMAIL . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ];
    if ($rispondi_a !== '' && filter_var($rispondi_a, FILTER_VALIDATE_EMAIL)) $intestazioni[] = 'Reply-To: ' . $rispondi_a;
    return @mail($a, mb_encode_mimeheader($pulisci($oggetto), 'UTF-8'), str_replace("\n", "\r\n", $testo), implode("\r\n", $intestazioni), '-f' . MITTENTE_EMAIL);
}

// Promemoria del certificato medico: al massimo una volta al giorno.
// Parte quando qualcuno usa il gestionale, oppure dal link "cron".
function promemoria_predefiniti(): array
{
    // Stesse regole di PROMEMORIA_PREDEFINITI in lib.ts.
    return [
        ['id' => 'cert-30', 'giorniPrima' => 30, 'oggetto' => 'Il tuo certificato medico scade il {data}',
            'testo' => "Ciao {nome},\n\nti ricordiamo che il tuo certificato medico scade il {data}, tra {giorni} giorni.\nPrenota per tempo la visita, così potrai continuare ad allenarti senza interruzioni.\n\nA presto!\n{associazione}"],
        ['id' => 'cert-15', 'giorniPrima' => 15, 'oggetto' => 'Hai portato il nuovo certificato medico?',
            'testo' => "Ciao {nome},\n\nil tuo certificato medico scade il {data}: mancano {giorni} giorni.\nHai già portato il nuovo certificato a scuola? Se non l'hai ancora fatto, ricordati di consegnarlo alla prossima lezione.\n\nGrazie!\n{associazione}"],
    ];
}

function promemoria_del_giorno(): int
{
    $oggi = date('Y-m-d');
    $stato = leggi('promemoria-stato', ['giorno' => '']);
    if ($stato['giorno'] === $oggi) return 0;
    blocca();
    $stato = leggi('promemoria-stato', ['giorno' => '']);
    if ($stato['giorno'] === $oggi) return 0;
    scrivi('promemoria-stato', ['giorno' => $oggi]);

    $dati = leggi('archivio', archivio_vuoto())['dati'];
    $imp = $dati['impostazioni'] ?? [];
    if (MITTENTE_EMAIL === '') return 0;
    // Se le regole non sono mai state modificate valgono quelle predefinite (30 e 15 giorni).
    $regole = is_array($imp['promemoria'] ?? null) ? $imp['promemoria'] : promemoria_predefiniti();
    usort($regole, fn($a, $b) => (int) $a['giorniPrima'] <=> (int) $b['giorniPrima']);
    if (($imp['promemoriaAttivi'] ?? true) === false) $regole = []; // promemoria ai soci spenti

    $fatti = leggi('promemoria-inviati', []);
    $registro = leggi('promemoria-registro', []);
    $inviati = 0;
    $t_oggi = strtotime($oggi);
    foreach ($regole ? ($dati['soci'] ?? []) : [] as $s) {
        if ($inviati >= 80) break; // non esagerare in una sola volta
        $cessato = !empty($s['cessato']) || (!empty($s['dataCessazione']) && $s['dataCessazione'] <= $oggi);
        $scad = (string) ($s['scadenzaCertificato'] ?? '');
        if ($cessato || ($s['tipoCertificato'] ?? '') === 'nessuno' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $scad)) continue;
        $giorni = (int) round((strtotime($scad) - $t_oggi) / 86400);
        if ($giorni < 0) continue;
        // Regole già "scattate" (giorni rimasti <= giorniPrima) e non ancora inviate.
        $dovute = array_values(array_filter($regole, fn($r) => $giorni <= (int) $r['giorniPrima'] && !isset($fatti[$s['id'] . '|' . $scad . '|' . $r['id']])));
        if (!$dovute) continue;
        $regola = $dovute[0]; // la più vicina alla scadenza; le precedenti si saltano
        $valori = [
            'nome' => $s['nome'] ?? '', 'cognome' => $s['cognome'] ?? '', 'giorni' => $giorni,
            'data' => date('d/m/Y', strtotime($scad)), 'associazione' => $imp['nomeAssociazione'] ?? '',
        ];
        $email = trim((string) ($s['email'] ?? ''));
        $testo = sostituisci((string) $regola['testo'], $valori);
        // Dai 10 ai 17 anni la visita è agonistica e serve il modulo della scuola.
        $nascita = (string) ($s['dataNascita'] ?? '');
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $nascita)) {
            $anni = (new DateTime($nascita))->diff(new DateTime($oggi))->y;
            $nota = trim((string) ($imp['notaMinorenni'] ?? 'Per la visita agonistica serve il modulo della scuola: ritiralo in segreteria prima di andare.'));
            if ($anni >= 10 && $anni <= 17 && $nota !== '') $testo .= "\n\nP.S. " . sostituisci($nota, $valori);
        }
        $ok = invia_email($email, sostituisci((string) $regola['oggetto'], $valori), $testo);
        $registro[] = [
            'il' => adesso(),
            'a' => trim(($s['nome'] ?? '') . ' ' . ($s['cognome'] ?? '')) . ($email ? " <$email>" : ''),
            'oggetto' => $ok ? sostituisci((string) $regola['oggetto'], $valori) : ($email ? '⚠️ invio non riuscito' : '⚠️ nessuna email in anagrafica'),
        ];
        // Se l'invio non riesce si riprova domani; senza email in anagrafica non si insiste.
        if ($ok || $email === '') {
            foreach ($dovute as $r) $fatti[$s['id'] . '|' . $scad . '|' . $r['id']] = $oggi;
        }
        if ($ok) $inviati++;
    }
    // Per la segreteria: corsi/brevetti (BLSD, tesserino tecnico…) e adempimenti in scadenza,
    // un'email riassuntiva a NOTIFICA_EMAIL 30 e 7 giorni prima.
    $destinatari = array_filter(array_map('trim', explode(',', NOTIFICA_EMAIL)));
    if ($destinatari) {
        $voci = [];
        $chiavi = [];
        $elementi = [];
        foreach ($dati['corsi'] ?? [] as $c) {
            $elementi[] = ['corso-' . ($c['id'] ?? ''), (string) ($c['scadenza'] ?? ''), trim(($c['titolo'] ?? '') . ' – ' . ($c['partecipante'] ?? ''), ' –')];
        }
        foreach ($dati['adempimenti'] ?? [] as $a) {
            if (!empty($a['completato'])) continue;
            $elementi[] = ['adem-' . ($a['id'] ?? ''), (string) ($a['data'] ?? ''), (string) ($a['titolo'] ?? '')];
        }
        foreach ($elementi as [$id, $scad, $titolo]) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $scad)) continue;
            $giorni = (int) round((strtotime($scad) - $t_oggi) / 86400);
            if ($giorni < 0) continue;
            $soglie = array_values(array_filter([7, 30], fn($g) => $giorni <= $g && !isset($fatti["$id|$scad|seg$g"])));
            if (!$soglie) continue;
            $voci[] = '- ' . $titolo . ': scade il ' . date('d/m/Y', strtotime($scad)) . ($giorni === 0 ? ' (oggi)' : " (tra $giorni giorni)");
            foreach ($soglie as $g) $chiavi[] = "$id|$scad|seg$g";
            // Arrivati a 7 giorni, quella dei 30 non serve più.
            if ($soglie[0] === 7) $chiavi[] = "$id|$scad|seg30";
        }
        if ($voci) {
            $oggetto = 'Scadenze in arrivo: ' . count($voci) . (count($voci) === 1 ? ' voce' : ' voci');
            $testo = "Ciao,\n\nqueste scadenze si avvicinano:\n\n" . implode("\n", $voci) . "\n\nLe trovi nel gestionale, nella sezione Scadenzario.\n\n" . ($imp['nomeAssociazione'] ?? '');
            $tutti = true;
            foreach ($destinatari as $d) $tutti = invia_email($d, $oggetto, $testo) && $tutti;
            $registro[] = ['il' => adesso(), 'a' => implode(', ', $destinatari), 'oggetto' => $tutti ? $oggetto : '⚠️ invio non riuscito'];
            if ($tutti) foreach ($chiavi as $k) $fatti[$k] = $oggi;
        }
    }

    // Pulizia: dimentica le scadenze passate da più di un anno.
    $limite = date('Y-m-d', strtotime('-1 year'));
    $fatti = array_filter($fatti, fn($k) => (explode('|', $k)[1] ?? '') >= $limite, ARRAY_FILTER_USE_KEY);
    scrivi('promemoria-inviati', $fatti);
    scrivi('promemoria-registro', array_slice($registro, -500));
    return $inviati;
}
