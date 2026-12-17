#!/usr/bin/env python3
"""Rewrites js/festival-dates.js from Google's public "Holidays in India" calendar.

The festival themes (js/festival.js) need the dates of festivals that move
every year, such as Diwali and Holi. Google publishes them about five years
ahead. Run this once a year, then commit the changed file:

    python3 tools/update-festival-dates.py
"""
import datetime
import json
import pathlib
import re
import urllib.request

FEED = "https://calendar.google.com/calendar/ical/en.indian%23holiday%40group.v.calendar.google.com/public/basic.ics"
# Theme id -> the name of the holiday in the calendar.
NAMES = {
    "diwali": r"^Diwali",
    "holi": r"^Holi$",
    "eid": r"^Ramzan Id",
    "dussehra": r"^Dussehra",
    "ganesh": r"^Ganesh Chaturthi",
    "onam": r"^Onam",
    "pongal": r"^Pongal",
    "ugadi": r"^Ugadi",
}

text = urllib.request.urlopen(FEED, timeout=30).read().decode("utf-8").replace("\r\n", "\n")
this_year = datetime.date.today().year
dates = {key: [] for key in NAMES}
for event in re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", text, re.S):
    name = re.search(r"SUMMARY:(.*)", event)
    day = re.search(r"DTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})", event)
    if not name or not day or int(day.group(1)) < this_year:
        continue
    for key, pattern in NAMES.items():
        if re.search(pattern, name.group(1).strip()):
            dates[key].append("-".join(day.groups()))

lines = [
    "// Dates of the festivals that move every year, taken from Google's public",
    '// "Holidays in India" calendar. Written by tools/update-festival-dates.py:',
    "// run it again once a year instead of editing this file.",
    f"// Last updated {datetime.date.today().isoformat()}.",
    "export const FESTIVAL_DATES = {",
]
for key in NAMES:
    found = sorted(set(dates[key]))
    if not found:
        raise SystemExit(f"No dates found for {key}: the calendar may have renamed it.")
    lines.append(f"  {key}: {json.dumps(found)},")
lines.append("};")
target = pathlib.Path(__file__).resolve().parent.parent / "js" / "festival-dates.js"
target.write_text("\n".join(lines) + "\n")
print(f"Wrote {target}")
