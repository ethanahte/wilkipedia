// Keeping up: when frames come late, draw a few less pixels before taking anything away (Ethan 2026-12-24: smoother, as the
// campus fills up). Measured: what a frame costs is nearly all pixels, hardly at all how much is standing on the campus.
//
// tick(raw) takes each frame's real length and answers with a new scale to draw at (1 = the quality's own), 'lower' when even
// the smallest scale can't keep up, or null. A step down that brings nothing (a laptop saving its battery holds every page at
// 30 frames) is taken back and not tried again. When it has run smoothly for a while it tries one step up, waiting longer
// each time that fails.
const STEPS = [1, 0.86, 0.74, 0.63];

export class Pace {
  constructor() { this.reset(); }
  reset() { this.i = 0; this.avg = 1 / 60; this.late = 0; this.good = 0; this.rest = 1.5; this.was = 0; this.wait = 25; this.up = false; this.stuck = false; }
  tick(raw) {
    if (raw > 0.25) return null;                               // (a pause, not a slow frame)
    if (this.rest > 0) { this.rest -= raw; this.avg = raw < 0.05 ? this.avg + (raw - this.avg) * 0.1 : this.avg; return null; }
    this.avg += (raw - this.avg) * 0.06;
    if (this.was && !this.up) {                                // did the last step down help?
      const helped = this.avg < this.was * 0.95; const from = this.was; this.was = 0;
      if (!helped && from > 0.03) { this.stuck = true; this.i = 0; this.rest = 1.5; return STEPS[0]; }
    }
    if (this.avg > 0.0205) { this.late += raw; this.good = 0; } else { this.late = Math.max(0, this.late - raw); this.good += raw; }
    if (this.late > 1.2) {
      this.late = 0;
      if (this.up) { this.up = false; this.wait = Math.min(300, this.wait * 2); }
      if (this.stuck) return null;
      if (this.i < STEPS.length - 1) { this.was = this.avg; this.i++; this.rest = 0.8; return STEPS[this.i]; }
      return this.avg > 0.03 ? 'lower' : null;
    }
    if (this.good > this.wait && this.i > 0) { this.good = 0; this.up = true; this.i--; this.rest = 0.8; return STEPS[this.i]; }
    if (this.up && this.good > 6) this.up = false;
    return null;
  }
}
