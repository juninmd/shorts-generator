// One wireframe motif per scene (three.js), drawn as a pure function of t: pops in with popOver at the
// scene start, leaves with accelExit before the cut, turns slowly in between.
import * as THREE from 'three';
import { accelExit, f, popOver } from './eases.js';

const LINE = 0x46526a, DOT = 0x4cc2ff;
const SHAPES = {
  hook: () => new THREE.IcosahedronGeometry(2.3, 2),
  turing: () => new THREE.BoxGeometry(3.2, 2.2, 2.2, 6, 4, 4), // the machine
  dartmouth: () => new THREE.SphereGeometry(2.2, 14, 10), // a network of ideas
  deepblue: () => new THREE.OctahedronGeometry(2.4, 1), // a cut chess gem
  alexnet: null, // stacked layers, built below
  transformer: () => new THREE.TorusKnotGeometry(1.5, 0.45, 120, 10), // attention loops
  chatgpt: () => new THREE.BoxGeometry(1.7, 3.3, 0.22, 3, 6, 1), // a phone
  cta: () => new THREE.IcosahedronGeometry(2.3, 1),
};

function layers() {
  const g = new THREE.Group();
  [-1.2, 0, 1.2].forEach((z, i) => {
    const plane = new THREE.PlaneGeometry(3.4 - i * 0.7, 2.4 - i * 0.5, 6 - i, 4);
    const mesh = wire(plane);
    mesh.position.z = z;
    g.add(mesh);
  });
  return g;
}

function wire(geo) {
  const g = new THREE.Group();
  g.add(new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: LINE })));
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: DOT, size: 0.08 })));
  return g;
}

export function createMotifs(canvas, plan) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(plan.width, plan.height, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, plan.width / plan.height, 0.1, 100);
  const items = plan.scenes.map(s => {
    const obj = s.id === 'alexnet' ? layers() : wire((SHAPES[s.id] ?? SHAPES.hook)());
    obj.visible = false;
    scene.add(obj);
    return { s, obj };
  });
  return function draw(t) {
    for (const { s, obj } of items) {
      const on = t >= s.start && t < s.end;
      obj.visible = on;
      if (!on) continue;
      const age = t - s.start, left = s.end - t;
      const enter = age < f(15) ? popOver(age / f(15)) : 1;
      const exit = left < f(10) && s !== plan.scenes.at(-1) ? 1 - accelExit(1 - left / f(10)) : 1;
      obj.scale.setScalar(Math.max(0.001, 0.62 * enter * exit));
      obj.rotation.set(0.4 + 0.1 * Math.sin(t * 0.5), age * 0.35 + 0.6, 0.08 * Math.sin(t * 0.3));
      obj.position.y = -1.15; // centred ~1170 px: the band between the text block and the captions
    }
    camera.position.set(0, 0, 14.5 - 1.2 * (t / plan.duration)); // slow push over the whole short
    renderer.render(scene, camera);
  };
}
