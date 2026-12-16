"""Sceneggiatura strutturata: il contratto tra il "regista" (testo -> piano) e il motore di rendering."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Environment = Literal["ocean", "desert", "mountains", "forest", "meadow", "city", "lake", "pond"]
TimeOfDay = Literal["dawn", "morning", "noon", "afternoon", "golden_hour", "sunset", "dusk", "night"]
Weather = Literal["clear", "cloudy", "overcast", "fog", "rain", "snow", "storm"]
PropKind = Literal[
    "lighthouse", "sailboat", "cabin", "monolith", "rock", "tree", "pine",
    "streetlamp", "car", "tower", "ruins", "figure", "bonfire",
    "duck", "fish", "reed", "lilypad", "fireflies",
]
Movement = Literal[
    "static", "dolly_in", "dolly_out", "orbit_left", "orbit_right",
    "pan_left", "pan_right", "crane_up", "crane_down", "flyover", "tracking",
]
Mood = Literal["serene", "melancholic", "tense", "epic", "mysterious", "hopeful"]


class World(BaseModel):
    environment: Environment = Field(description="Ambiente principale del cortometraggio.")
    time_of_day: TimeOfDay = Field(description="Momento della giornata: determina posizione del sole e colore del cielo.")
    weather: Weather = Field(description="Condizioni meteo.")
    sun_azimuth_deg: float = Field(
        default=20.0,
        description="Direzione del sole in gradi attorno al soggetto. 0 = dietro al soggetto visto dalla camera principale (controluce), 90/-90 = luce laterale, 180 = alle spalle della camera.",
    )
    fog: float = Field(default=0.0, ge=0.0, le=1.0, description="Densita' della foschia atmosferica, 0-1.")
    wind: float = Field(default=0.4, ge=0.0, le=1.0, description="Intensita' del vento: onde del mare, nuvole, pioggia/neve.")


class Prop(BaseModel):
    kind: PropKind
    x: float = Field(default=0.0, description="Posizione in metri (il soggetto principale e' di solito in 0,0).")
    y: float = Field(default=0.0)
    scale: float = Field(default=1.0, ge=0.2, le=5.0)
    rotation_deg: float = Field(default=0.0)
    count: int = Field(default=1, ge=1, le=400, description="Per rock/tree/pine/streetlamp/reed/lilypad/fish/fireflies: quanti esemplari spargere attorno alla posizione.")
    spread: float = Field(default=0.0, ge=0.0, le=800.0, description="Raggio di dispersione in metri quando count > 1.")


class Camera(BaseModel):
    movement: Movement
    lens_mm: float = Field(default=35.0, ge=14.0, le=200.0)
    distance: float = Field(default=30.0, ge=0.8, le=1500.0, description="Distanza dal soggetto in metri all'inizio dell'inquadratura.")
    height: float = Field(default=2.0, ge=0.1, le=600.0, description="Altezza della camera sopra il terreno in metri.")
    angle_deg: float = Field(default=0.0, description="Angolo attorno al soggetto: 0 = camera a sud che guarda verso nord.")
    target_height: float = Field(default=2.0, ge=0.0, le=200.0, description="Altezza del punto inquadrato sul soggetto.")
    fstop: float = Field(default=4.0, ge=1.2, le=22.0, description="Apertura: valori bassi = sfondo sfocato.")
    intensity: float = Field(default=0.5, ge=0.0, le=1.0, description="Quanto e' ampio il movimento.")


class Shot(BaseModel):
    description: str = Field(description="Cosa si vede nell'inquadratura, in una frase.")
    duration_s: float = Field(ge=1.5, le=15.0)
    camera: Camera


class Film(BaseModel):
    """Sceneggiatura completa. Il soggetto principale puo' muoversi (subject_path_m): la camera lo segue."""

    title: str
    logline: str = Field(description="Sinossi in una frase.")
    mood: Mood
    world: World
    subject: Prop = Field(description="Il soggetto principale, al centro della scena in (0,0).")
    subject_path_m: float = Field(default=0.0, ge=0.0, le=200.0,
                                  description="Metri percorsi dal soggetto durante il film (nella direzione di rotation_deg). 0 = fermo.")
    props: list[Prop] = Field(default_factory=list, description="Elementi secondari di scena.")
    shots: list[Shot] = Field(min_length=1, max_length=12)

    @property
    def duration(self) -> float:
        return sum(s.duration_s for s in self.shots)
