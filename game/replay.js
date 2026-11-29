// Bridgewright replay — record node positions each tick during a test,
// then play the collapse back. One clear job: capture and replay.

// A snapshot holds every point's x/y and every member's broken flag.
export function makeRecorder() {
  return {
    recording: false,
    frames: [],
    start() {
      this.recording = true;
      this.frames = [];
    },
    stop() {
      this.recording = false;
    },
    capture(world, tick) {
      if (!this.recording) return;
      // Keep every 2nd tick: half the memory, still smooth at 30 fps.
      if (tick % 2 !== 0) return;
      const positions = new Float32Array(world.points.length * 2);
      world.points.forEach((point, i) => {
        positions[i * 2] = point.x;
        positions[i * 2 + 1] = point.y;
      });
      const broken = new Uint8Array(world.members.length);
      world.members.forEach((member, i) => { broken[i] = member.broken ? 1 : 0; });
      this.frames.push({ positions, broken });
    },
  };
}

export function makeReplayer(recorder) {
  let index = 0;
  return {
    play() {
      if (!recorder.frames.length) return false;
      index = 0;
      return true;
    },
    advance() {
      if (index >= recorder.frames.length) return null;
      return recorder.frames[index++];
    },
  };
}
