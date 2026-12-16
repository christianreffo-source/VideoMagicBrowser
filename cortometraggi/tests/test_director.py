"""Test rapidi del regista a regole (non richiedono Blender): python -m pytest tests"""

from corto.director import RuleDirector
from corto.schema import Film


def direct(text, **kw):
    return RuleDirector().direct(text, **kw)


def test_lighthouse_sunset():
    f = direct("Un faro solitario su uno scoglio al tramonto, mare mosso, 20 secondi")
    assert (f.world.environment, f.world.time_of_day, f.subject.kind) == ("ocean", "sunset", "lighthouse")
    assert f.world.wind > 0.6
    assert abs(f.duration - 20) < 0.5
    assert "20 secondi" not in f.logline


def test_mood_stems_do_not_trigger_weather():
    f = direct("Un monolite nero nel deserto all'alba, misterioso")
    assert f.world.weather == "clear"  # "misterioso" non e' "mist"
    assert f.mood == "mysterious"


def test_city_night_rain_tense():
    f = direct("Una strada di citta' di notte sotto la pioggia, un'auto ferma sotto i lampioni, atmosfera tesa")
    assert (f.world.environment, f.world.time_of_day, f.world.weather, f.mood) == ("city", "night", "rain", "tense")
    assert f.subject.kind == "car"


def test_english_and_duration_override():
    f = direct("A lonely sailboat in a stormy sea at dusk", duration=12)
    assert (f.world.environment, f.world.weather, f.subject.kind) == ("ocean", "storm", "sailboat")
    assert abs(f.duration - 12) < 0.5


def test_screenplay_roundtrip():
    f = direct("Una baita tra i pini in una valle di montagna, nevica all'alba")
    again = Film.model_validate_json(f.model_dump_json())
    assert again == f
    assert all(1.5 <= s.duration_s <= 15 for s in f.shots)
