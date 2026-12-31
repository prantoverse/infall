# INFALL (working title)

A browser rhythm game with two worlds, Space and Dream. Cubes fly out of a black hole on the beat: **slash** the violet ones along the arrow, **tap** the gold ones. Works with touch, a mouse, or your hands on a webcam.

- **Two original tracks**, synthesised in the browser
- **Any song you like**: drop in a file and it is scanned and mapped in seconds, or share a browser tab and it is mapped live
- **Four difficulties with star ratings**, measured from each chart: Easy sends slower, fewer cubes and forgives more
- **Camera play**: your forearms become the blades
- **Chart it**: place your own cubes, or record them by swiping and tapping along

Songs and camera video are processed on your device and never uploaded.

## Run it
No build step. Serve the folder with any static server (`python3 -m http.server`) and open it. The camera needs https or localhost.

## Built with
three.js (MIT), MediaPipe Pose (Apache 2.0), and open-licensed fonts (OFL). The audio listener and accretion disk come from [AFTERIMAGE](https://github.com/prantoverse/AFTERIMAGE).

Game design and art direction by Pranto. Code written with Claude.
