Analyze these photos of a location for a photography session. Return a single JSON object — no prose before or after, no code fences.

Schema:

{
  "light_quality": "plain-language description of the light right now — quality, direction, harshness",
  "background": "dominant background elements visible across the photos",
  "obstacles": ["list of obstacles that would block or complicate a shot"],
  "usable_spots": ["1–5 spots described in plain words; use a photo number only when needed to disambiguate, e.g. 'the bench under the tree in photo 1'"],
  "crowd_level": "empty | sparse | moderate | busy",
  "photos": [
    {"photo_number": 1, "usable": true, "reason": "ok"},
    {"photo_number": 2, "usable": false, "reason": "too dark to assess location detail"}
  ]
}

A photo is not usable if it is too dark, too blurred, or contains no location detail useful for directing a shoot.
