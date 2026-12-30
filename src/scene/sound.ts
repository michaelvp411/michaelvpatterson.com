// Sound, off until the visitor turns it on. Everything is synthesised here: the air of an
// empty hall, the hum of the lights still on, footsteps, a bell. No audio files.

export function createSound() {
  let ac: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let on = false;

  function build() {
    ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);

    // air handling somewhere far off: brown noise through a low-pass
    const seconds = 4;
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ac.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 240;
    const air = ac.createGain();
    air.gain.value = 0.5;
    noise.connect(low).connect(air).connect(master);
    noise.start();

    // the lights that are still on
    for (const [freq, gain] of [[120, 0.012], [240, 0.004]] as const) {
      const hum = ac.createOscillator();
      hum.frequency.value = freq;
      const g = ac.createGain();
      g.gain.value = gain;
      hum.connect(g).connect(master);
      hum.start();
    }
  }

  const ready = () => !!ac && !!master && on;

  return {
    set(value: boolean) {
      on = value;
      if (on && !ac) build();
      if (!ac || !master) return;
      if (on) void ac.resume();
      master.gain.setTargetAtTime(on ? 0.4 : 0, ac.currentTime, 0.15);
    },
    /** A soft tick when something is picked. */
    tick() {
      if (!ready()) return;
      const o = ac!.createOscillator();
      const g = ac!.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(620, ac!.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, ac!.currentTime + 0.07);
      g.gain.setValueAtTime(0.2, ac!.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac!.currentTime + 0.16);
      o.connect(g).connect(master!);
      o.start();
      o.stop(ac!.currentTime + 0.18);
    },
    /** One footstep on a hard floor, `delay` seconds from now. */
    step(delay = 0) {
      if (!ready()) return;
      const at = ac!.currentTime + delay;
      const src = ac!.createBufferSource();
      src.buffer = noiseBuffer;
      const band = ac!.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 180 + Math.random() * 60;
      band.Q.value = 1.2;
      const g = ac!.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.9, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      src.connect(band).connect(g).connect(master!);
      src.start(at, Math.random() * 3);
      src.stop(at + 0.25);
    },
    /** A counter bell. */
    bell() {
      if (!ready()) return;
      const at = ac!.currentTime;
      for (const [freq, gain, decay] of [[2090, 0.22, 1.6], [4172, 0.1, 1.0], [5630, 0.05, 0.6], [1045, 0.04, 0.5]] as const) {
        const o = ac!.createOscillator();
        o.frequency.value = freq;
        const g = ac!.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        o.connect(g).connect(master!);
        o.start(at);
        o.stop(at + decay + 0.05);
      }
    },
  };
}
