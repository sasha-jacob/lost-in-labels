This folder holds the 10 dataset images of the session.

  image_01.jpg ... image_06.jpg -> your own photos (kept as-is)
  image_07.png ... image_10.png -> generated placeholder scenes,
    each a busy blocky picture with 8-11 objects to annotate

To use more of your own photos, add them as
image_07.jpg ... image_10.jpg (or .png) and the app will pick
them up on the next page load. Delete placeholders you replace.
(If you swap a slot, also bump ASSET_VERSION in sketch.js and
remove that slot from PLACEHOLDER_SLOTS in make_placeholders.py
so it is never overwritten.)

Regenerate the remaining placeholder scenes with:
    python3 make_placeholders.py
