"""Copies the circuits Undercut uses out of F1-Driver-Performance-Indicator's data.

python tools/tracks.py <path to F1-Driver-Performance-Indicator/docs/data>
"""
import json, sys

PICK = ["silverstone", "monaco", "monza", "spa", "suzuka", "interlagos", "marina_bay",
        "catalunya", "villeneuve", "bahrain", "zandvoort", "albert_park"]
SHORT = {"silverstone": "Silverstone", "monaco": "Monaco", "monza": "Monza", "spa": "Spa", "suzuka": "Suzuka",
         "interlagos": "Interlagos", "marina_bay": "Singapore", "catalunya": "Barcelona",
         "villeneuve": "Montreal", "bahrain": "Bahrain", "zandvoort": "Zandvoort", "albert_park": "Melbourne"}
src = sys.argv[1]
stats = json.load(open(f"{src}/tracks.json", encoding="utf8"))["tracks"]
shapes = json.load(open(f"{src}/circuits.json", encoding="utf8"))["circuits"]
out = []
for k in PICK:
    t, c = stats[k], shapes[k]
    out.append(dict(id=k, name=SHORT[k], country=t["country"], laps=t["laps"], baseLap=round(t["base_lap"], 2),
                    pitLoss=round(t["pit_loss"], 1), passing=round(t["overtaking_rho"], 3),
                    wear=round(t["tyre_wear"], 3), incidents=round(t["incident_rate"], 2),
                    rain=round(t["rain_chance"], 3), street=t["street"], w=c["w"], h=c["h"], points=c["points"][::2]))
json.dump(out, open("src/tracks.json", "w", encoding="utf8"), separators=(",", ":"))
print(len(out), "circuits")
