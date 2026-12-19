<?php
// Backend del gestionale scadenze: accesso, salvataggio dati, registro attività.
// Funziona con PHP 7.4+ su qualsiasi hosting Linux, senza database.
declare(strict_types=1);

require __DIR__ . '/config.php';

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
            'soci' => [], 'corsi' => [], 'movimenti' => [], 'adempimenti' => [],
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

$solo_post = ['installa', 'entra', 'esci', 'salva', 'password'];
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
        rispondi(200, leggi('archivio', archivio_vuoto()));

    case 'versione':
        richiedi_utente();
        rispondi(200, ['versione' => leggi('archivio', archivio_vuoto())['versione']]);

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
    $nomi = ['soci' => 'socio', 'corsi' => 'corso', 'movimenti' => 'movimento', 'adempimenti' => 'adempimento'];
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
        case 'movimenti': $s = $t($x['descrizione'] ?? '') . ' (' . number_format((float) ($x['importo'] ?? 0), 2, ',', '.') . ' €)'; break;
        default: $s = $t($x['titolo'] ?? '');
    }
    return mb_substr($s, 0, 120);
}
