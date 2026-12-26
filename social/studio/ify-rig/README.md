# Ify talking Reels
One command per episode, no paid credits. Episodes (lines, screens, themes) live in `eps.py`.
1. `pip install kokoro-onnx soundfile opencv-python scipy`; put `kokoro-v1.0.onnx` and `voices-v1.0.bin` (kokoro-onnx GitHub release model-files-v1.0) in `../voice/`.
2. Beside these files: `ify-felt.png`, `aify-logo.svg` (social/studio/img), Geist-500/600/700.ttf (converted from the woff2 files), `scene.jpg` + `smask.png` (shop scene, only for desk shots), `drip/` frames (burst pipe opener).
3. `python3 prep.py <name>` records the voice and lines up the sounds, then `bash make.sh <name>` animates, films and mixes to `<name>/reel.mp4`.
`lips.py` is the mouth: lips must close on m/b/p and rest in a closed smile. Avoid interjections (Aww, Ooh, Ugh, Hmm): the voice says them badly.
Setup gotchas: rig.py reads `scene.jpg` and `../voice/env.npy` + `wide.npy` when imported, even for felt-only episodes. With no desk shots, any placeholder works (a blank 1080x1920 `scene.jpg`, and copies of an episode's `env.npy`/`wide.npy`). To check the words offline, sherpa-onnx's Whisper base.en (GitHub release `asr-models`) transcribes `reel.mp4` without Hugging Face.
