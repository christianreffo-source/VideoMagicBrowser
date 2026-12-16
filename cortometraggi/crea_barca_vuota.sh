#!/usr/bin/env bash
# Crea «La barca vuota»: short animato 2D verticale 9:16 (50 s) per Instagram Reels.
# Uso:   ./crea_barca_vuota.sh                 (video finale 1080x1920)
#        ./crea_barca_vuota.sh --anteprima     (meta' risoluzione, piu' veloce)
#        ./crea_barca_vuota.sh --voce paola    (voce femminile al posto di Riccardo)
set -e
cd "$(dirname "$0")"

# aggiorna il progetto (se e' un clone git)
if [ -d ../.git ]; then git pull --ff-only || echo "(non riesco ad aggiornare: uso la versione che c'e')"; fi

# ambiente Python 3.13 del progetto
export PATH="$HOME/.local/bin:$PATH"
[ -d .venv ] || uv venv -p 3.13 .venv
source .venv/bin/activate
uv pip install -q -r requirements.txt

# libreria grafica di sistema richiesta da Skia (di solito c'e' gia' su Ubuntu desktop)
if ! ldconfig -p | grep -q libEGL.so.1; then sudo apt install -y libegl1; fi
command -v ffmpeg >/dev/null || sudo apt install -y ffmpeg

python -m corto.anim2d -o film/barca_vuota "$@"

out="film/barca_vuota"
echo
echo "Il video e' in: $(pwd)/$out"
command -v xdg-open >/dev/null && xdg-open "$out" >/dev/null 2>&1 || true
