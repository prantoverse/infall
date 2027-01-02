# INFALL (working title)

A browser rhythm game with three worlds: Space, Dream and Afterimage. Cubes fly out of a black hole on the beat: **slash** the violet ones along the arrow, **tap** the gold ones. Works with touch, a mouse, or your hands on a webcam.

- **Two original tracks**, synthesised in the browser
- **Any song you like**: drop in a file and it is scanned and mapped in seconds, or share a browser tab and it is mapped live
- **Your songs get their own world**: a triangular black hole between two cities where every building is a frequency, in colours picked from the song (based on [AFTERIMAGE](https://github.com/prantoverse/AFTERIMAGE))
- **Four difficulties with star ratings**, measured from each chart: Easy sends slower, fewer cubes and forgives more
- **Camera play**: your forearms become the blades
- **Chart it**: place your own cubes, or record them by swiping and tapping along

- **Fits your device**: the loading scene flies through the heaviest worlds, times them, and picks Ultra, High, Medium or Low. Change it any time in Settings

Songs and camera video are processed on your device and never uploaded.

## Run it
No build step. Serve the folder with any static server (`python3 -m http.server`) and open it. The camera needs https or localhost.

## Add a song
1. Put the music in `songs/<id>.mp3` and a square cover in `art/<id>.jpg`. Only use music you made or have permission to use.
2. Optional: load the song in the game, make a chart, press **Save file**, and store it as `songs/<id>.json`. One chart becomes all four difficulties.
3. Add an entry to the list in `song.js` with its `world` (`space`, `dream`, or `after` with a `hue` from 0 to 1; or `tale` with a `scene` from `tales.js`, a whole place built from the cover). Set `chart: true` if you made a chart, or leave it out to have the song mapped automatically.
4. Run `python3 release.py` and push.

## Built with
Lady Blue, Take Me Away, AEON, Decision and Bundle Bundle (ft. Shadhokinz) are by **Syed The General**, used with his permission. All rights to those songs stay with the artists.

three.js (MIT), MediaPipe Pose (Apache 2.0), and open-licensed fonts (OFL). The audio listener and accretion disk come from [AFTERIMAGE](https://github.com/prantoverse/AFTERIMAGE).

Game design and art direction by Pranto. Code written with Claude.

The product page is `index.html`, the game is `play.html`. Scores and play history stay in the player's browser.

## Ownership
© 2027 Mutakabbirul Islam (Pranto). All rights reserved. See [LICENSE](LICENSE). Songs by Syed The General belong to the artists.
