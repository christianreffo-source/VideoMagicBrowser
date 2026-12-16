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
   - terreni generati da rumore frattale per mare con isolotto, deserto, montagne, bosco, prato, lago e città;
   - oceano simulato con onde FFT e schiuma, acqua del lago con assorbimento volumetrico;
   - cielo fisico a scattering multiplo con il sole nella posizione giusta per l'ora scelta, nuvole, stelle,
     foschia volumetrica con raggi di luce, pioggia e neve come particelle, fulmini;
   - materiali PBR procedurali per roccia, sabbia, erba (anche erba vera fatta di curve), corteccia, fogliame
     con subsurface, legno, pietra, vernice auto con clearcoat, vetro, facciate con finestre accese di notte;
   - oggetti di scena: faro (con fascio rotante di notte), barca a vela che dondola, baita, monolite, rocce, alberi,
     pini, lampioni, auto, torre, rovine, figura umana, falò;
   - camera: carrellate, orbite, panoramiche, gru, sorvoli e carrelli laterali con easing, fuoco automatico sul
     soggetto e leggero effetto camera a mano;
   - render con **Cycles** (path tracing), tone mapping AgX con look scelto in base al mood, denoising OpenImageDenoise.
3. **Montaggio** (`corto/editor.py`, `corto/audio.py`): color grading per mood, vignettatura, grana pellicola,
   dissolvenze, cartello del titolo e colonna sonora sintetizzata (vento, mare, pioggia, tuoni, città, grilli,
   fuoco, più un tappeto musicale con accordi scelti in base al mood).

## Installazione

Serve Python 3.11 o più recente e `ffmpeg` nel `PATH`.

```bash
cd cortometraggi
python -m venv .venv
```

```bash
source .venv/bin/activate
```

```bash
pip install -r requirements.txt pytest
```

`bpy` è Blender intero distribuito come modulo Python (circa 400 MB): non serve installare Blender a parte.

Per la regia con Claude (facoltativo):

```bash
ant auth login   # oppure: export ANTHROPIC_API_KEY=...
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

Opzioni principali:

| Opzione | Valori | Note |
|---|---|---|
| `--qualita` | `bozza` (854 px, 16 campioni), `standard` (1280 px, 64), `alta` (1920 px, 160) | più qualità, più tempo |
| `--formato` | `2.39` (cinemascope), `16:9`, `9:16` (verticale), `1:1` | |
| `--durata` | secondi | altrimenti dedotta dal testo ("20 secondi"), default 20 |
| `--regista` | `auto`, `claude`, `regole` | |
| `--fps` | default 24 | |
| `--senza-musica` | | lascia solo i suoni d'ambiente |

Nella cartella di output trovi `sceneggiatura.json`, `scena.blend` (apribile in Blender per ritocchi manuali),
`storyboard.png`, `fotogrammi/`, `colonna_sonora.wav` e `cortometraggio.mp4`.

Il rendering **riprende da dove si era fermato**: i fotogrammi già presenti non vengono ricalcolati.
Per rifare tutto, cancella la cartella `fotogrammi/` (e `storyboard/` per lo storyboard).

## Tempi di rendering

Il path tracing è fisicamente accurato ma costoso. Su CPU a 4 core, in qualità `bozza`, servono circa 5-15 secondi
a fotogramma (dipende da nebbia volumetrica, oceano ed erba): 20 secondi di film sono 480 fotogrammi, quindi
1-2 ore. Una GPU NVIDIA o AMD riduce molto i tempi: in `corto/engine/scene.py` imposta `cy.device = "GPU"` e
abilita il dispositivo nelle preferenze di Cycles.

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

- Un solo luogo per cortometraggio (niente cambi di scena tra le inquadrature).
- Le persone sono sagome viste da lontano: niente volti, recitazione o dialoghi.
- Il catalogo di oggetti e ambienti è quello elencato sopra. Per aggiungerne uno: una funzione in
  `corto/engine/props.py` registrata in `BUILDERS`, più il nome in `PropKind` dentro `corto/schema.py`.
