// The things you can use on campus (interact.js does the using): doors and gates that swing, places to sit, fountains that
// run. Whoever draws one says so here, in the coordinates it is being drawn in.
//
// A door stays part of the campus's merged geometry, so the ninety-odd of them cost nothing to draw. leaf() draws it there
// and notes which triangles are its own, and draws it a second time into a small World of its own round its hinge; only a
// door somebody opens is swapped for that one.
import * as THREE from 'three';
import { World } from './geo.js';

export const DOORS = [], SEATS = [], TAPS = [];
const at = (W) => (W.matrix ? W.matrix.clone() : new THREE.Matrix4());

// a, b: the leaf's two edges along the wall. hinge: -1 at a, 1 at b. draw(W): the leaf, flat against the wall (z out of it).
// back: how far out the opening behind it lies (in front of a door frame drawn as one slab). gate: a free-standing one,
// never merged in; it swings away from you. open: how it stands to begin with.
export function leaf(W, a, b, h, hinge, draw, { back = 0.006, gate = false, open = 0 } = {}) {
  const x = hinge < 0 ? a : b, D = new World({ chunk: 1e5 }), spans = [];
  D.bevel = W.bevel; D.matrix = new THREE.Matrix4().makeTranslation(-x, 0, 0); draw(D);
  if (!gate) {
    const was = new Map([...W.buckets].map(([k, q]) => [k, q.p.length])); draw(W);
    for (const [k, q] of W.buckets) { const n = was.get(k) || 0; if (q.p.length > n) spans.push([k, n, q.p.length]); }
  }
  DOORS.push({ D, spans, m: at(W).multiply(new THREE.Matrix4().makeTranslation(x, 0, 0)), hinge, w: b - a, h, back, gate, open });
}

// A seat: its middle (x, y, z), the way you face (fx, fz; left out: whichever side you came from), and how far you can
// slide along it either way (axis ax, az).
export function seat(W, x, y, z, f, axis, half = 0) {
  const m = at(W), dir = (v) => { const q = new THREE.Vector3(v[0], 0, v[1]).transformDirection(m); return [q.x, q.z]; };
  SEATS.push({ at: new THREE.Vector3(x, y, z).applyMatrix4(m), f: f ? dir(f) : null, axis: dir(axis), half: Math.max(0, half) });
}

// A fountain: each spout's water goes from one point to another in a low arc.
export function tap(W, arcs) {
  const m = at(W), p = (v) => new THREE.Vector3(...v).applyMatrix4(m);
  TAPS.push({ arcs: arcs.map(([a, b]) => [p(a), p(b)]), at: p(arcs[0][0]) });
}
