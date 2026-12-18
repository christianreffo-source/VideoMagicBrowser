# Corto: cortometraggi fotorealistici da una descrizione

Scrivi una frase, ottieni un cortometraggio in MP4 con luce fisica, profondità di campo, motion blur, audio ambientale e titoli.

```bash
python -m corto "Un faro solitario su uno scoglio al tramonto, mare mosso, 20 secondi"
```

## Come funziona

```
descrizione ──► REGISTA ──► sceneggiatura.json ──► MOTORE 3D ──► fotogrammi ──► MONTAGGIO ──► cortometraggio.mp4
                (Claude o           (modificabile        (Blender Cycles,                  (ffmpeg: grading,
                 regole offline)     a mano)              path tracing)                     grana, titoli, audio)
```

1. **Regista** (`corto/director.py`): trasforma il testo in una sceneggiatura strutturata (`corto/schema.py`):
   ambiente, ora del giorno, meteo, mood, soggetto, oggetti di scena e lista delle inquadrature, ognuna con
   movimento di macchina, focale, distanza, apertura e durata.
   - Con le credenziali dell'API di Claude (`ANTHROPIC_API_KEY`, oppure `ant auth login`) la regia la fa Claude
     (modello `claude-opus-5-5`, output strutturato validato con Pydantic). Il fallback lato server sui rifiuti è attivo.
   - Senza credenziali usa un regista a regole (parole chiave in italiano e in inglese) che segue una grammatica
     cinematografica classica: establishing shot, campo lungo, orbita, dettaglio in tele, gru, chiusura.
2. **Motore** (`corto/engine/`): costruisce la scena in Blender, tutta procedurale, senza asset esterni:
   - terreni generati da rumore frattale per mare con isolotto, deserto, montagne, bosco, prato, lago, stagno e città;
   - oceano simulato con onde FFT e schiuma, acqua del lago con assorbimento volumetrico;
   - cielo fisico a scattering multiplo con il sole nella posizione giusta per l'ora scelta, nuvole, stelle,
     foschia volumetrica con raggi di luce, pioggia e neve come particelle, fulmini;
   - materiali PBR procedurali per roccia, sabbia, erba (anche erba vera fatta di curve), corteccia, fogliame
     con subsurface, legno, pietra, vernice auto con clearcoat, vetro, facciate con finestre accese di notte;
   - oggetti di scena: faro (con fascio rotante di notte), barca a vela che dondola, baita, monolite, rocce, alberi,
     pini, lampioni, auto, torre, rovine, figura umana, falò;
   - fauna e flora dello stagno: papera (germano reale con testa iridescente) che nuota seguita dalla camera,
     pesci rossi che girano sott'acqua, canne, ninfee con fiori, lucciole che volano e pulsano;
   - camera: carrellate, orbite, panoramiche, gru, sorvoli e carrelli laterali con easing, fuoco automatico sul
     soggetto e leggero effetto camera a mano;
   - render con **Cycles** (path tracing), tone mapping AgX con look scelto in base al mood, denoising OpenImageDenoise.
3. **Montaggio** (`corto/editor.py`, `corto/audio.py`): color grading per mood, vignettatura, grana pellicola,
   dissolvenze, cartello del titolo e colonna sonora sintetizzata (vento, mare, pioggia, tuoni, città, grilli,
   fuoco, più un tappeto musicale con accordi scelti in base al mood).

## Installazione

Serve **Python 3.13** (il modulo `bpy` di Blender 5.3 funziona solo con questa versione) e `ffmpeg`.
Il modo più semplice per avere Python 3.13 su qualunque Linux è [uv](https://docs.astral.sh/uv/), che lo scarica da sé.

```bash
sudo apt install ffmpeg git curl
```

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

```bash
git clone -b claude/serene-babbage-efakrn https://github.com/christianreffo-source/prova.git
```

```bash
cd prova/cortometraggi
```

```bash
uv venv -p 3.13 .venv
```

```bash
source .venv/bin/activate
```

```bash
uv pip install -r requirements.txt pytest
```

`bpy` è Blender intero distribuito come modulo Python (circa 400 MB): non serve installare Blender a parte.

Per la regia con Claude (facoltativo):

```bash
ant auth login   # oppure: export ANTHROPIC_API_KEY=...
```

### Rendering sulla scheda video NVIDIA

Serve il driver proprietario NVIDIA. Controlla che la scheda sia vista dal sistema:

```bash
nvidia-smi
```

Se il comando non esiste, installa il driver consigliato (Ubuntu) e riavvia:

```bash
sudo ubuntu-drivers install
```

Poi aggiungi `--gpu` a qualsiasi comando. All'avvio il programma scrive quale scheda usa (`[gpu] rendering su OPTIX: ...`)
oppure avvisa che è tornato alla CPU.

```bash
python -m corto --gpu "Una papera che nuota in uno stagno all'alba, 10 secondi, pesci, nuvole, luci e insetti"
```

## Uso

```bash
# 1. Solo la sceneggiatura, da rivedere o modificare a mano
python -m corto --solo-sceneggiatura -o film/faro "Un faro solitario su uno scoglio al tramonto, mare mosso"
```

```bash
# 2. Storyboard: un fotogramma per inquadratura (pochi minuti), utile per controllare luce e inquadrature
python -m corto --storyboard --sceneggiatura film/faro/sceneggiatura.json -o film/faro
```

```bash
# 3. Il cortometraggio completo
python -m corto --sceneggiatura film/faro/sceneggiatura.json -o film/faro --qualita standard
```

### Una storia in più scene

Scrivi la storia in un file di testo: ogni paragrafo (separato da una riga vuota) è una scena, e la prima riga
`# Titolo` è facoltativa. Ogni scena viene girata come un cortometraggio a sé, poi le scene vengono montate in
sequenza con dissolvenze incrociate di immagine e audio.

```text
# Il viaggio
Un faro solitario su uno scoglio al tramonto, mare mosso.

Una barca a vela in mezzo al mare in tempesta, di notte.

All'alba una papera nuota in uno stagno calmo tra le ninfee.
```

```bash
python -m corto --storia storia.txt --durata 8
```

`--durata` qui è la durata di ogni scena.

### Formati per Instagram

| Uso | Opzione | Risoluzione con `--qualita alta` |
|---|---|---|
| Reel e Storie | `--formato 9:16` | 1080 × 1920 |
| Post verticale nel feed | `--formato 4:5` | 1080 × 1350 |
| Post quadrato | `--formato 1:1` | 1080 × 1080 |

```bash
python -m corto --storia storia.txt --formato 9:16 --qualita alta
```

Opzioni principali:

| Opzione | Valori | Note |
|---|---|---|
| `--qualita` | `bozza` (854 px, 16 campioni), `standard` (1280 px, 64), `alta` (1920 px, 160) | più qualità, più tempo |
| `--formato` | `2.39` (cinemascope), `16:9`, `9:16`, `4:5`, `1:1` | vedi i formati Instagram |
| `--durata` | secondi | altrimenti dedotta dal testo ("20 secondi"), default 20 |
| `--regista` | `auto`, `claude`, `regole` | |
| `--fps` | default 24 | |
| `--senza-musica` | | lascia solo i suoni d'ambiente |

Nella cartella di output trovi `sceneggiatura.json`, `scena.blend` (apribile in Blender per ritocchi manuali),
`storyboard.png`, `fotogrammi/`, `colonna_sonora.wav` e `cortometraggio.mp4`.

Il rendering **riprende da dove si era fermato**: i fotogrammi già presenti non vengono ricalcolati.
Per rifare tutto, cancella la cartella `fotogrammi/` (e `storyboard/` per lo storyboard).

## Animazione 2D: «La barca vuota» (Reels 9:16)

Oltre al motore realistico c'e' un secondo motore, in `corto/anim2d/`, per animazioni 2D
minimali in stile pastello disegnate con Skia: un fotogramma richiede pochi centesimi di
secondo, quindi niente GPU e niente Blender. Il primo film e' «La barca vuota» (parabola zen,
50 s, 1080x1920, 30 fps): 7 scene con dissolvenze, voce narrante italiana (Piper, in locale),
pianoforte sintetizzato, suoni d'acqua, testi in Cormorant Garamond.

```bash
./crea_barca_vuota.sh                 # video finale: film/barca_vuota/la_barca_vuota.mp4
./crea_barca_vuota.sh --anteprima     # meta' risoluzione, piu' veloce
./crea_barca_vuota.sh --voce riccardo # voce maschile (predefinita: Paola)
python -m corto.anim2d --fotogrammi 3,22,38   # solo immagini di prova
```

La prima volta scarica la voce (30-60 MB) in `~/.cache/corto/voci`. Sceneggiatura, tempi e
testi sono in `SCENE` in `corto/anim2d/barca_vuota.py`; la musica in `score()` in `suono.py`.
Il font Cormorant Garamond e' distribuito con licenza SIL OFL (`corto/anim2d/fonts/OFL.txt`).

### «La barca vuota: i guerrieri» (anime, ~62 s, con il logo)

```bash
./crea_guerrieri.sh                          # film/guerrieri/la_barca_vuota_guerrieri.mp4
./crea_guerrieri.sh --logo ~/Immagini/logo.png   # se il logo non viene trovato da solo
./crea_guerrieri.sh --voce serena            # voce locale al posto di Isabella
```

Personaggi in stile anime (`corto/anim2d/anime.py`): contorni a china, ombre a due toni, occhi
con riflessi, ciocche, sudore, segni di rabbia, linee cinetiche e scritte da manga (font Bangers,
OFL). La voce Isabella (Microsoft, via edge-tts) richiede internet; se non risponde si usa Serena
(Piper, in locale). Il logo viene cercato tra i file della cartella home: un'immagine con "logo"
nel nome, preferendo cartelle o nomi con kung fu / Xin Dao / Lainate. Se non c'e', il finale mostra
il nome della scuola in caratteri eleganti.

### «La barca vuota: i guerrieri» con illustrazioni IA

```bash
./crea_guerrieri_ia.sh                       # film/guerrieri_ia/la_barca_vuota_guerrieri_ia.mp4
./crea_guerrieri_ia.sh --logo ~/Immagini/logo.png
```

Stessa storia, voce, musica e testi, ma le inquadrature sono 12 illustrazioni anime generate con
l'IA (Canva) e salvate in `corto/anim2d/immagini/guerrieri/` (JPG 1080x1920). Il modulo
`corto/anim2d/guerrieri_ia.py` le anima: movimenti di camera, nebbia che scorre, raggi di luce,
pulviscolo, scosse, linee cinetiche, schegge e spruzzi allo schianto, fotogramma d'impatto in
negativo e le voci scure che svaniscono. Per cambiare un'inquadratura basta sostituire il file
JPG con lo stesso nome e regolare il movimento in `shots()`.

Sottotitoli: la voce narrante e' sottotitolata in basso (sopra la zona coperta dall'interfaccia di
Instagram), divisa in battute brevi e sincronizzata con il parlato reale; accanto al video viene
salvato anche il file `.srt`. Per toglierli: `--senza-sottotitoli`.
Logo: nel finale c'e' il logo originale della scuola (design «XIN DAO» su Canva), salvato in
`corto/anim2d/immagini/logo_xin_dao.png`. Per usarne un altro: `--logo /percorso/logo.png`.

### «Le piantine tirate troppo» (anime pastello, 60 s, sottotitoli e logo)

```bash
./crea_piantine.sh                           # film/piantine/le_piantine_tirate_troppo.mp4 (+ .srt)
```

Fiaba per bambini e famiglie: il contadino Song tira le piantine di riso per farle crescere prima,
e la nonna gli insegna ad aspettare. Stesso sistema dei guerrieri IA: 12 illustrazioni in
`corto/anim2d/immagini/piantine/` animate da `corto/anim2d/piantine.py` (rugiada che scivola,
vento nell'erba, lucciole e stelle, luce della lanterna, piantine che si piegano, time-lapse del
riso che cresce), voce narrante Isabella, musica di pianoforte, archi e koto con vento e grilli
(`suono_piantine.py`), testi sullo schermo, sottotitoli e logo XIN DAO nel finale.
La prima illustrazione e' di Canva; le altre sono state generate in locale con SDXL-Turbo
(3 varianti per scena, scelta la migliore, ingrandite a 1080x1920).

### «La tigre del passo Jingyang» (anime drammatico, ~3 min, voce Paola)

```bash
./crea_tigre.sh                              # film/tigre/la_tigre_del_passo_jingyang.mp4 (+ .srt)
```

Un giovane allievo che studia il Wu Bu Quan (i «cinque passi») affronta la tigre che terrorizza il
villaggio e scopre che la tigre e' la sua paura. Sei sequenze (il dubbio, la tigre, l'allenamento,
il passo, la sfida, il ritorno) su 28 illustrazioni in `corto/anim2d/immagini/tigre/`, animate da
`corto/anim2d/tigre.py`. La tigre non e' mai un animale vero: e' sovrapposta alla nebbia in modo
«schiarisci» (classe `Spettro`), cosi' le sue parti scure spariscono e resta un'ombra d'ambra
trasparente; si fa piu' nitida quando l'allievo ha paura e svanisce quando dice «Ho paura. Ma resto.»
Effetti: battito del cuore che stringe lo schermo, occhi d'ambra nella nebbia, slow motion con bande
nere, flashback seppia, particelle di luce nel finale.
Voce: Paola per tutti i personaggi, piu' espressiva (`enfasi`), il maestro e il vecchio con la voce
abbassata di qualche semitono (`tono="-2st"`), la voce interiore con un'eco leggera.
Musica (`suono_tigre.py`): guzheng, archi, flauto, taiko nell'allenamento, vento sul passo; la tigre
non ruggisce mai, si sente solo un respiro grave.
La prima illustrazione e' di Canva, le altre sono state generate in locale con SDXL-Turbo.

## Tempi di rendering

Il path tracing è fisicamente accurato ma costoso. Su CPU a 4 core, in qualità `bozza`, servono circa 5-15 secondi
a fotogramma (dipende da nebbia volumetrica, oceano ed erba): 20 secondi di film sono 480 fotogrammi, quindi
1-2 ore. Una GPU NVIDIA (CUDA/OptiX), AMD Radeon RX 6000 o più recente (HIP) o Intel Arc (oneAPI) riduce molto
i tempi: in `corto/engine/scene.py` imposta `cy.device = "GPU"` e abilita il dispositivo nelle preferenze di Cycles.
Le grafiche integrate Intel UHD/Iris non sono supportate da Cycles: con quelle si usa la CPU.

## Esempi di descrizioni

- `Un monolite nero nel deserto all'alba, misterioso, 15 secondi`
- `Una barca a vela sola in mezzo al mare in tempesta, fulmini all'orizzonte`
- `Una baita tra i pini in una valle di montagna, nevica all'alba`
- `Una strada di città di notte sotto la pioggia, un'auto ferma sotto i lampioni, atmosfera tesa`
- `Rovine di un tempio su una collina, nebbia al mattino, malinconico`
- `Un viandante accanto a un falò sulla riva di un lago, di notte, stelle`

## Test

```bash
python -m pytest tests
```

I test coprono il regista a regole e la sceneggiatura, e non richiedono Blender.

## Limiti

- Un solo luogo per scena: per cambiare luogo usa una storia in più scene.
- Le persone sono sagome viste da lontano: niente volti, recitazione o dialoghi.
- Il catalogo di oggetti e ambienti è quello elencato sopra. Per aggiungerne uno: una funzione in
  `corto/engine/props.py` registrata in `BUILDERS`, più il nome in `PropKind` dentro `corto/schema.py`.
