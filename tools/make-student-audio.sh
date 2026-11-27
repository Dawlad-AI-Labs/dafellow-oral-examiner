#!/bin/sh
# Makes .local/audio/student.wav and silence.wav: a scripted student for headless spoken tests (macOS `say` +
# `afconvert`; on other systems record your own 16 kHz mono WAV). 14 s of silence (the examiner greets), then three
# answers about the sample deck with gaps for the examiner's questions. Pass it to the tools with AUDIO=... / FAKE_AUDIO=...
set -e
cd "$(dirname "$0")/.." && mkdir -p .local/audio && cd .local/audio
say -v Samantha -o a1.aiff "Yes, I can see my deck."
say -v Samantha -o a2.aiff "After green coffee, roasting, shipping and card fees, we keep five dollars forty eight a bag."
say -v Samantha -o a3.aiff "If shipping goes to five dollars, we lose eighty cents, so it is four sixty eight a bag, and break even moves up to about twenty eight hundred subscribers."
for f in a1 a2 a3; do afconvert -f WAVE -d LEI16@16000 -c 1 $f.aiff $f.wav; done
python3 - <<'PY'
import wave
def frames(p):
    w = wave.open(p); d = w.readframes(w.getnframes()); w.close(); return d
sil = lambda s: b'\x00\x00' * int(16000 * s)
for name, data in [('student.wav', sil(14) + frames('a1.wav') + sil(12) + frames('a2.wav') + sil(16) + frames('a3.wav') + sil(30)), ('silence.wav', sil(120))]:
    w = wave.open(name, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(data); w.close()
PY
echo "wrote .local/audio/student.wav and silence.wav"
