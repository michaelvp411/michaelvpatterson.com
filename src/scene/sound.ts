// Sound, off until the visitor turns it on. Everything is synthesised here: the hum of
// an empty hall and a soft tick when something is picked. No audio files.

export function createSound() {
  let ac: AudioContext | null = null;
  let master: GainNode | null = null;

  function build() {
    ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);

    // air handling somewhere far off: brown noise through a low-pass
    const seconds = 4;
    const buffer = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 240;
    const air = ac.createGain();
    air.gain.value = 0.5;
    noise.connect(low).connect(air).connect(master);
    noise.start();

    // the one light that is still on
    const hum = ac.createOscillator();
    hum.frequency.value = 120;
    const humGain = ac.createGain();
    humGain.gain.value = 0.012;
    hum.connect(humGain).connect(master);
    hum.start();
  }

  return {
    set(on: boolean) {
      if (on && !ac) build();
      if (!ac || !master) return;
      if (on) void ac.resume();
      master.gain.setTargetAtTime(on ? 0.35 : 0, ac.currentTime, 0.15);
    },
    tick() {
      if (!ac || !master || master.gain.value < 0.01) return;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(620, ac.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, ac.currentTime + 0.07);
      g.gain.setValueAtTime(0.25, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.16);
      o.connect(g).connect(master);
      o.start();
      o.stop(ac.currentTime + 0.18);
    },
  };
}
