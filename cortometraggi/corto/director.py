"""Il "regista": trasforma una descrizione libera in una sceneggiatura strutturata (Film).

Due modalita':
  * ClaudeDirector - usa l'API di Claude (se e' configurata una credenziale) per una regia ragionata.
  * RuleDirector   - interpretazione per parole chiave, funziona offline (italiano e inglese).
"""

from __future__ import annotations

import os
import random
import re
import unicodedata

from .schema import Camera, Film, Prop, Shot, World

# --------------------------------------------------------------------------------------------
# Regista basato su regole (offline)
# --------------------------------------------------------------------------------------------

def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


ENV_WORDS = {
    "ocean": ["mare", "oceano", "onde", "costa", "scogliera", "sea", "ocean", "waves", "coast", "faro", "lighthouse", "barca", "veliero", "boat"],
    "desert": ["deserto", "dune", "sabbia", "desert", "dunes", "sand", "sahara"],
    "mountains": ["montagna", "montagne", "vetta", "alpi", "picchi", "valle", "mountain", "mountains", "peak", "alps", "valley", "ghiacciaio"],
    "forest": ["bosco", "foresta", "alberi", "pini", "forest", "woods", "trees", "pine"],
    "meadow": ["prato", "campo", "campagna", "collina", "colline", "meadow", "field", "hills", "countryside", "grano"],
    "city": ["citta", "strada", "grattacieli", "palazzi", "metropoli", "city", "street", "skyscraper", "downtown", "urbano", "lampione"],
    "lake": ["lago", "lake", "riva del lago"],
    "pond": ["stagno", "laghetto", "palude", "pozza", "pond", "marsh"],
}
TIME_WORDS = {
    "dawn": ["alba", "dawn", "sunrise", "aurora"],
    "morning": ["mattina", "mattino", "morning"],
    "noon": ["mezzogiorno", "pieno giorno", "noon", "midday"],
    "afternoon": ["pomeriggio", "afternoon"],
    "golden_hour": ["ora d'oro", "golden hour", "luce dorata", "ora dorata"],
    "sunset": ["tramonto", "sunset", "crepuscolo dorato"],
    "dusk": ["crepuscolo", "imbrunire", "sera", "dusk", "evening", "twilight", "ora blu", "blue hour"],
    "night": ["notte", "notturno", "luna", "stelle", "mezzanotte", "night", "moon", "stars", "midnight"],
}
WEATHER_WORDS = {
    "storm": ["tempesta", "tempestoso", "temporale", "fulmini", "burrasca", "uragano", "storm", "stormy", "thunder", "lightning"],
    "rain": ["pioggia", "piove", "piovoso", "rain", "raining", "rainy"],
    "snow": ["neve", "nevica", "innevato", "snow", "snowy", "blizzard", "inverno", "winter"],
    "fog": ["nebbia", "foschia", "bruma", "fog", "mist", "misty", "haze"],
    "overcast": ["coperto", "grigio", "overcast", "grey sky", "gray sky"],
    "cloudy": ["nuvole", "nuvoloso", "cloudy", "clouds"],
    "clear": ["sereno", "limpido", "clear sky", "cielo terso"],
}
PROP_WORDS = {
    "lighthouse": ["faro", "lighthouse"],
    "sailboat": ["barca", "veliero", "barca a vela", "sailboat", "boat", "vela"],
    "cabin": ["baita", "capanna", "casa", "casetta", "rifugio", "cabin", "hut", "house", "cottage"],
    "monolith": ["monolite", "monolith", "obelisco"],
    "car": ["auto", "macchina", "automobile", "car"],
    "tower": ["torre", "tower", "campanile"],
    "ruins": ["rovine", "ruderi", "tempio", "colonne", "ruins", "temple", "columns"],
    "figure": ["uomo", "donna", "persona", "viandante", "figura", "ragazza", "ragazzo", "man", "woman", "person", "figure", "wanderer", "stranger"],
    "bonfire": ["falo", "fuoco", "bonfire", "campfire", "fire"],
    "streetlamp": ["lampione", "streetlamp", "street lamp", "lampioni"],
    "rock": ["rocce", "massi", "scogli", "rocks", "boulders"],
    "duck": ["papera", "paperella", "anatra", "anatroccolo", "germano", "duck", "duckling"],
    "fish": ["pesce", "pesci", "pesciolini", "carpe", "fish", "koi"],
    "reed": ["canne", "canneto", "giunchi", "reeds", "cattails"],
    "lilypad": ["ninfee", "ninfea", "lily", "lilypads", "water lilies"],
    "fireflies": ["insetti", "lucciole", "moscerini", "farfalle", "libellule", "fireflies", "insects", "bugs"],
}
MOOD_WORDS = {
    "melancholic": ["malinconi", "triste", "solitudine", "solitario", "nostalgi", "melanchol", "sad", "lonely", "alone"],
    "tense": ["tensione", "tesa", "teso", "angosci", "paura", "minaccia", "inquietante", "thriller", "tense", "fear", "dread", "suspense"],
    "epic": ["epico", "maestoso", "grandioso", "immenso", "epic", "majestic", "grand"],
    "mysterious": ["mistero", "misterioso", "enigma", "strano", "mysterious", "mystery", "strange", "alieno"],
    "hopeful": ["speranza", "rinascita", "gioia", "luce nuova", "hope", "hopeful", "joy", "rebirth"],
    "serene": ["pace", "sereno", "calma", "tranquill", "peace", "calm", "serene", "quiet"],
}


def _score(text: str, table: dict[str, list[str]], prefix: bool = False) -> dict[str, int]:
    """Conta le parole chiave. prefix=True accetta radici ("malinconi" -> "malinconico")."""
    scores: dict[str, int] = {}
    tail = "" if prefix else r"(?:s|i|e|a|o)?\b"
    for key, words in table.items():
        n = sum(len(re.findall(r"\b" + re.escape(_norm(w)) + tail, text)) for w in words)
        if n:
            scores[key] = n
    return scores


def _best(text: str, table: dict[str, list[str]], default: str, prefix: bool = False) -> str:
    scores = _score(text, table, prefix)
    return max(scores, key=scores.get) if scores else default


def _duration_hint(text: str) -> float | None:
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(secondi|second|sec|s\b|minut|min)", text)
    if not m:
        return None
    value = float(m.group(1).replace(",", "."))
    return value * 60 if m.group(2).startswith("min") else value


DEFAULT_SUBJECT = {
    "ocean": "lighthouse", "desert": "monolith", "mountains": "cabin", "forest": "cabin",
    "meadow": "tree", "city": "streetlamp", "lake": "cabin", "pond": "duck",
}

SUBJECT_SIZE = {  # altezza indicativa in metri, per inquadrare correttamente
    "lighthouse": 24, "sailboat": 12, "cabin": 7, "monolith": 9, "rock": 3, "tree": 11, "pine": 14,
    "streetlamp": 6, "car": 1.5, "tower": 30, "ruins": 8, "figure": 1.8, "bonfire": 1.2,
    "duck": 0.4, "fish": 0.2, "reed": 1.6, "lilypad": 0.05, "fireflies": 1.0,
}

FLOATING = {"sailboat", "duck", "lilypad"}
MOVING_SPEED = {"duck": 0.25, "sailboat": 1.2, "car": 0.0}  # m/s di default per i soggetti che si muovono


def subject_height(kind: str, scale: float = 1.0) -> float:
    return SUBJECT_SIZE.get(kind, 5) * scale


class RuleDirector:
    """Regia deterministica: dalle parole chiave a un'ambientazione e una sequenza di inquadrature classica."""

    def direct(self, description: str, duration: float | None = None, seed: int = 7) -> Film:
        rng = random.Random(seed)
        text = _norm(description)

        env = _best(text, ENV_WORDS, "meadow")
        tod = _best(text, TIME_WORDS, "golden_hour")
        weather = _best(text, WEATHER_WORDS, "clear")
        mood = _best(text, MOOD_WORDS, {"night": "mysterious"}.get(tod, "serene") if weather != "storm" else "tense", prefix=True)

        props_found = sorted(_score(text, PROP_WORDS).items(), key=lambda kv: -kv[1])
        kinds = [k for k, _ in props_found]
        ambient = ("rock", "streetlamp", "figure", "fish", "reed", "lilypad", "fireflies")
        subject_kind = next((k for k in kinds if k not in ambient), None)
        if subject_kind is None:
            subject_kind = "figure" if "figure" in kinds else DEFAULT_SUBJECT[env]
        if env == "city" and subject_kind in ("lighthouse", "sailboat", "duck"):
            subject_kind = "streetlamp"
        if subject_kind == "duck" and env not in ("pond", "lake", "ocean"):
            env = "pond"

        props: list[Prop] = []
        for k in kinds:
            if k == subject_kind:
                continue
            if k == "figure":
                props.append(Prop(kind="figure", x=4.5, y=-5.0, rotation_deg=200))
            elif k == "sailboat" and env in ("ocean", "lake"):
                props.append(Prop(kind="sailboat", x=-60, y=140, rotation_deg=70))
            elif k == "rock":
                props.append(Prop(kind="rock", count=25, spread=60 if env != "ocean" else 35))
            elif k == "streetlamp":
                props.append(Prop(kind="streetlamp", x=0, y=0, count=10, spread=120))
            elif k == "fish" and env in ("pond", "lake"):
                props.append(Prop(kind="fish", count=10, spread=9))
            elif k == "reed":
                props.append(Prop(kind="reed", count=45, spread=24))
            elif k == "lilypad" and env in ("pond", "lake"):
                props.append(Prop(kind="lilypad", count=40, spread=13))
            elif k == "fireflies":
                props.append(Prop(kind="fireflies", count=70, spread=9))
            elif k == "bonfire":
                props.append(Prop(kind="bonfire", x=5, y=-3))
            elif k in ("car", "cabin", "tower", "ruins", "monolith"):
                props.append(Prop(kind=k, x=rng.uniform(15, 25) * rng.choice([-1, 1]), y=rng.uniform(10, 30)))
        # contorno ambientale
        if env == "forest":
            props.append(Prop(kind="pine", count=220, spread=350))
        elif env == "meadow":
            props.append(Prop(kind="tree", count=14, spread=400))
        elif env == "mountains":
            props.append(Prop(kind="pine", count=90, spread=380))
            props.append(Prop(kind="rock", count=30, spread=200))
        elif env == "lake":
            props.append(Prop(kind="pine", count=110, spread=420))
        elif env == "pond":
            if "reed" not in kinds:
                props.append(Prop(kind="reed", count=40, spread=24))
            if "lilypad" not in kinds:
                props.append(Prop(kind="lilypad", count=30, spread=13))
            props.append(Prop(kind="tree", count=8, spread=90))
        elif env == "desert" and "rock" not in kinds:
            props.append(Prop(kind="rock", count=12, spread=250))
        elif env == "ocean" and "rock" not in kinds:
            props.append(Prop(kind="rock", count=18, spread=35))

        world = World(
            environment=env, time_of_day=tod, weather=weather,
            sun_azimuth_deg=rng.choice([15, 25, -20, 35]),
            fog={"fog": 0.7, "rain": 0.35, "snow": 0.4, "storm": 0.4}.get(weather, 0.05 if tod in ("dawn", "golden_hour") else 0.02),
            wind=0.8 if _score(text, {"w": ["mosso", "agitato", "vento", "ventoso", "burrasc", "rough", "windy", "wind"]}, prefix=True) and weather != "storm"
            else {"storm": 0.95, "rain": 0.55, "snow": 0.4}.get(weather, 0.3),
        )
        subject = Prop(kind=subject_kind, rotation_deg=rng.uniform(-30, 30) if subject_kind not in MOVING_SPEED else 0.0)

        total = duration or _duration_hint(text) or 20.0
        total = max(6.0, min(total, 90.0))
        shots = self._shot_list(subject_kind, env, total, rng)
        title = self._title(subject_kind, tod, weather)
        logline = re.sub(r",?\s*\d+(?:[.,]\d+)?\s*(secondi|second[io]?|sec|minuti?)\b", "", description.strip())
        path = round(MOVING_SPEED.get(subject_kind, 0.0) * sum(sh.duration_s for sh in shots), 2)
        return Film(title=title, logline=logline[:240], mood=mood, world=world,
                    subject=subject, subject_path_m=path, props=props, shots=shots)

    @staticmethod
    def _title(kind: str, tod: str, weather: str) -> str:
        subj = {
            "lighthouse": "Il faro", "sailboat": "La vela", "cabin": "La baita", "monolith": "Il monolite",
            "rock": "La pietra", "tree": "L'albero", "pine": "Il pino", "streetlamp": "Il lampione",
            "car": "L'auto", "tower": "La torre", "ruins": "Le rovine", "figure": "Il viandante", "bonfire": "Il fuoco",
            "duck": "La papera",
        }.get(kind, "Il cortometraggio")
        when = {
            "storm": "nella tempesta", "rain": "sotto la pioggia", "snow": "nella neve", "fog": "nella nebbia",
        }.get(weather) or {
            "dawn": "all'alba", "sunset": "al tramonto", "golden_hour": "nella luce d'oro", "dusk": "all'imbrunire",
            "night": "nella notte", "morning": "del mattino", "noon": "di mezzogiorno", "afternoon": "del pomeriggio",
        }[tod]
        return f"{subj} {when}"

    @staticmethod
    def _shot_list(kind: str, env: str, total: float, rng: random.Random) -> list[Shot]:
        h = subject_height(kind)
        big = max(h, 0.6)
        eye = min(1.7, max(0.25, h * 0.9))  # camera all'altezza del soggetto: rasoterra per i piccoli

        def dist(lens: float, frame_h: float) -> float:
            """Distanza alla quale un'altezza frame_h riempie il fotogramma (sensore 36 mm, formato 2.39)."""
            return frame_h * lens / (36.0 / 2.39)

        templates = [
            ("Campo lunghissimo d'apertura: il paesaggio si rivela dall'alto.",
             Camera(movement="flyover", lens_mm=24, distance=dist(24, max(big * 9, 10)), height=max(big * 2.2, 3.0), angle_deg=rng.uniform(-25, 25),
                    target_height=h * 0.3, fstop=11, intensity=0.6)),
            ("Campo lungo: il soggetto immerso nell'ambiente, lenta carrellata in avanti.",
             Camera(movement="dolly_in", lens_mm=35, distance=dist(35, big * 2.6), height=eye, angle_deg=rng.uniform(-40, -15),
                    target_height=h * 0.45, fstop=8, intensity=0.4)),
            ("Piano medio in orbita lenta attorno al soggetto.",
             Camera(movement=rng.choice(["orbit_left", "orbit_right"]), lens_mm=50, distance=dist(50, big * 1.45), height=max(eye * 0.8, h * 0.2),
                    angle_deg=rng.uniform(20, 60), target_height=h * 0.5, fstop=2.8, intensity=0.5)),
            ("Dettaglio con teleobiettivo e sfondo sfocato.",
             Camera(movement="pan_right", lens_mm=105, distance=dist(105, big * 0.55), height=max(eye * 0.7, h * 0.55), angle_deg=rng.uniform(-80, -50),
                    target_height=h * 0.78, fstop=2.0, intensity=0.25)),
            ("Gru che sale lentamente rivelando l'orizzonte.",
             Camera(movement="crane_up", lens_mm=28, distance=dist(28, big * 2.2), height=min(1.0, eye), angle_deg=rng.uniform(140, 200),
                    target_height=h * 0.5, fstop=5.6, intensity=0.5)),
            ("Chiusura: lenta carrellata all'indietro, il soggetto si fa piccolo nel paesaggio.",
             Camera(movement="dolly_out", lens_mm=40, distance=dist(40, big * 2.0), height=max(big * 0.5, eye), angle_deg=rng.uniform(-10, 10),
                    target_height=h * 0.4, fstop=8, intensity=0.6)),
        ]
        n = 3 if total < 12 else 4 if total < 18 else 5 if total < 26 else 6
        chosen = [templates[0], templates[1], templates[2], templates[3], templates[4]][: n - 1] + [templates[5]]
        if n == 3:
            chosen = [templates[0], templates[2], templates[5]]
        weights = [1.25] + [1.0] * (len(chosen) - 2) + [1.2]
        unit = total / sum(weights)
        return [Shot(description=d, duration_s=round(max(1.5, min(15.0, unit * w)), 2), camera=c)
                for (d, c), w in zip(chosen, weights)]


# --------------------------------------------------------------------------------------------
# Regista Claude
# --------------------------------------------------------------------------------------------

SYSTEM_PROMPT = """Sei un direttore della fotografia e regista di cortometraggi fotorealistici.
Ricevi una descrizione libera e la traduci in una sceneggiatura tecnica per un motore di rendering 3D (path tracing).

Il motore ha queste capacita' (non inventarne altre):
- Un solo luogo per film: ocean (mare con onde e isolotto roccioso al centro), desert (dune), mountains (valle tra picchi),
  forest (bosco di conifere), meadow (prato collinare), city (strada tra palazzi), lake (lago circondato da montagne e pini),
  pond (stagno di circa 15 m di raggio al centro di un prato, acqua limpida con fondale visibile).
- Luce fisica del cielo in base a time_of_day, meteo (nuvole, nebbia volumetrica, pioggia, neve, temporale con fulmini).
- Soggetti procedurali: lighthouse, sailboat, cabin, monolith, rock, tree, pine, streetlamp, car, tower, ruins,
  figure (sagoma umana incappucciata, adatta a inquadrature da lontano, mai primi piani), bonfire,
  duck (germano reale, galleggia; adatto anche a primi piani), fish (pesci rossi che nuotano sott'acqua, count/spread),
  reed (ciuffi di canne sulla riva), lilypad (ninfee sull'acqua), fireflies (insetti luminosi che volteggiano, count/spread).
- subject_path_m: metri percorsi dal soggetto durante il film (una papera nuota a circa 0.25 m/s); la camera lo segue.
- Il soggetto principale sta in (0,0). Gli oggetti di contorno (pine, tree, rock, streetlamp) si spargono con count e spread.
  Una sailboat va messa in acqua, ad almeno 60 m dall'origine, solo in ocean o lake.
- Camera: movimenti static, dolly_in, dolly_out, orbit_left, orbit_right, pan_left, pan_right, crane_up, crane_down,
  flyover (sorvolo alto in avvicinamento), tracking (laterale). distance e height in metri, angle_deg attorno al soggetto.

Regole di regia:
- Altezze indicative dei soggetti: faro 24 m, torre 30 m, albero 11 m, pino 14 m, baita 7 m, monolite 9 m, auto 1.5 m,
  figura 1.8 m, papera 0.4 m (per la papera camera bassa, height 0.2-0.6, distance 1.5-6). Scegli distance e target_height coerenti con la dimensione (es. una figura a 8-40 m, un faro a 40-300 m).
- Varia scala dei piani (campo lunghissimo, campo lungo, piano medio, dettaglio) e movimenti; apri con un establishing shot.
- Durata di ogni inquadratura tra 2.5 e 8 secondi; la somma deve rispettare la durata richiesta.
- Per un look cinematografico preferisci luce radente (dawn, golden_hour, sunset, dusk) e controluce (sun_azimuth_deg vicino a 0)
  se la descrizione non indica altro. Rispetta sempre cio' che la descrizione chiede.
- Titolo e testi in italiano."""


class ClaudeDirector:
    def __init__(self, model: str = "claude-opus-5-5"):
        import anthropic  # import ritardato: serve solo in questa modalita'

        self.client = anthropic.Anthropic()
        self.model = model

    def direct(self, description: str, duration: float | None = None, seed: int = 7) -> Film:
        target = duration or _duration_hint(_norm(description)) or 20.0
        response = self.client.beta.messages.parse(
            model=self.model,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium"},
            system=SYSTEM_PROMPT,
            messages=[{
                "role": "user",
                "content": f"Durata totale desiderata: circa {target:.0f} secondi.\n\nDescrizione del cortometraggio:\n{description}",
            }],
            output_format=Film,
        )
        if response.stop_reason == "refusal":
            raise RuntimeError("Claude ha rifiutato la richiesta di regia.")
        film = response.parsed_output
        if film is None:
            raise RuntimeError(f"Risposta non interpretabile (stop_reason={response.stop_reason}).")
        return film


def has_claude_credentials() -> bool:
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return True
    return os.path.isdir(os.path.expanduser("~/.config/anthropic"))


def make_film(description: str, duration: float | None = None, use_ai: bool | None = None, seed: int = 7) -> tuple[Film, str]:
    """Ritorna (film, nome_regista)."""
    if use_ai is None:
        use_ai = has_claude_credentials()
    if use_ai:
        try:
            return ClaudeDirector().direct(description, duration, seed), "claude"
        except Exception as exc:  # rete assente, credenziali non valide, ecc.
            print(f"[regia] Claude non disponibile ({type(exc).__name__}: {exc}); uso il regista a regole.")
    return RuleDirector().direct(description, duration, seed), "regole"
