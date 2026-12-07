// A short two-note chime made in the browser (no sound file to download), played when
// something new arrives while the app is open. Each person can switch it off.
const KEY = 'dhara-sound';

export const soundOn = () => localStorage.getItem(KEY) !== 'off';
export const setSound = (on) => localStorage.setItem(KEY, on ? 'on' : 'off');

let context;

export async function playChime() {
  if (!soundOn()) return;
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    // Browsers keep sound paused until the person has tapped something on the page.
    if (context.state === 'suspended') await context.resume();
    const start = context.currentTime;
    [880, 1318.5].forEach((pitch, i) => {
      const tone = context.createOscillator();
      const volume = context.createGain();
      const at = start + i * 0.16;
      tone.type = 'sine';
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.4);
    });
  } catch {
    // No sound is not worth an error message.
  }
}
