# Wissahickon trail history

A pocket history map for walking the Wissahickon Valley in Philadelphia. It shows what happened near you, which way to look, and how sure the story is. After you've opened it once on Wi-Fi, it works without a signal.

## On the trail

1. Open the page at home and wait until the top of the screen says "Works offline."
2. On an iPhone, tap Share, then Add to Home Screen. Open it once from there while you still have a signal. Safari may clear pages you haven't opened for a week, and this keeps it.
3. At the trail, tap "Show where I am." The list shows the nearest stories first, with an arrow and a distance for each.

You can also pick any spot on the map to see what's near it, so it's useful at home too.

## What's in it

- 85 short histories, each marked documented, disputed or legend, with its sources. They cover the battles of Germantown, Whitemarsh and Barren Hill, the mills, the Lenape and early settlers, and the park's landmarks.
- Three loops from Valley Green Inn.
- A trail map, a USGS topographic map, and maps from 1777, 1778 and 1877 lined up with today's.

## Privacy

Your position is worked out on your phone and never leaves it. There are no accounts, no tracking and no ads.

## Changing it

The stories are in `data/content.json`, one to a line. After you change any file, run `python3 update-files.py` and commit the new `files.json` with it. Phones that saved the old version use that list to find out what's new.

Credits and licenses for the maps, data and software are in `LICENSES.md`.
