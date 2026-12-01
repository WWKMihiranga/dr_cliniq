import {
  BoxGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';

const C = {
  wall: '#f6f4ee',
  roof: '#0b6a8f',
  door: '#14242f',
  glass: '#9fd3e6',
  sign: '#ffc145',
  ground: '#cfe3d4',
  path: '#efe6d2',
  bench: '#a8754a',
  leaf: '#5d9a6f',
  trunk: '#8a6142',
  shade: '#14242f',
};
const PEOPLE = [
  ['#c8553d', '#c68a5e'],
  ['#3f5fc4', '#8d5a3b'],
  ['#e0a43a', '#d9a27a'],
  ['#3d7d63', '#a66f48'],
  ['#7a5a8c', '#c68a5e'],
] as const;

/** A small clinic with its queue moving. A few hundred triangles, no textures, no shadow maps. */
export function startScene(canvas: HTMLCanvasElement): () => void {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  scene.add(new HemisphereLight('#ffffff', '#b9c9c0', 2.2));
  const sun = new DirectionalLight('#fff3dc', 2.1);
  sun.position.set(-5, 9, 6);
  scene.add(sun);
  const camera = new OrthographicCamera();
  camera.position.set(9, 7.6, 11);
  camera.lookAt(0, 0.85, 0.2);

  const mat = (c: string) => new MeshLambertMaterial({ color: new Color(c) });
  const add = (geo: ConstructorParameters<typeof Mesh>[0], color: string, x: number, y: number, z: number, parent: Group | Scene = scene) => {
    const m = new Mesh(geo, mat(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const shade = (w: number, x: number, z: number, parent: Group | Scene = scene, y = 0.03) => {
    const m = new Mesh(new CircleGeometry(w, 20), new MeshBasicMaterial({ color: C.shade, transparent: true, opacity: 0.13 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    parent.add(m);
  };

  add(new CylinderGeometry(5.1, 5.1, 0.3, 64), C.ground, 0, -0.15, 0);
  add(new BoxGeometry(1.5, 0.04, 4.4), C.path, -0.7, 0.01, 2.3);
  add(new BoxGeometry(4.2, 0.04, 1.3), C.path, 1.2, 0.011, 3.3);
  shade(2.6, -0.4, -1.1);
  add(new BoxGeometry(4.6, 2.1, 2.5), C.wall, -0.7, 1.05, -1.3);
  add(new BoxGeometry(5, 0.28, 2.9), C.roof, -0.7, 2.2, -1.3);
  add(new BoxGeometry(1.9, 1.5, 2), C.wall, 2.3, 0.75, -1.5);
  add(new BoxGeometry(2.15, 0.22, 2.3), C.roof, 2.3, 1.6, -1.5);
  add(new BoxGeometry(1, 1.5, 0.06), C.door, -0.7, 0.75, -0.04);
  add(new BoxGeometry(1.9, 0.12, 0.8), C.sign, -0.7, 1.66, 0.3);
  for (const x of [-2.2, 0.85]) add(new BoxGeometry(0.95, 0.85, 0.06), C.glass, x, 1.12, -0.04);
  add(new BoxGeometry(1, 0.6, 0.06), C.glass, 2.3, 0.85, -0.48);
  add(new BoxGeometry(0.85, 0.26, 0.2), C.sign, -0.7, 2.75, -0.1);
  add(new BoxGeometry(0.26, 0.85, 0.2), C.sign, -0.7, 2.75, -0.1);
  for (const x of [-2.6, 2.6]) {
    add(new BoxGeometry(1.3, 0.12, 0.45), C.bench, x, 0.42, 1.1);
    for (const s of [-0.5, 0.5]) add(new BoxGeometry(0.1, 0.4, 0.38), C.door, x + s, 0.2, 1.1);
  }
  for (const [x, z, k] of [
    [-3.9, 1.6, 1],
    [-3.6, -1.4, 1.25],
    [3.9, 0.6, 1.1],
  ] as const) {
    shade(0.7 * k, x, z);
    add(new CylinderGeometry(0.1 * k, 0.13 * k, 0.6 * k, 8), C.trunk, x, 0.3 * k, z);
    add(new ConeGeometry(0.62 * k, 1.5 * k, 9), C.leaf, x, 1.25 * k, z);
  }

  const people = PEOPLE.map(([shirt, skin]) => {
    const g = new Group();
    add(new CapsuleGeometry(0.23, 0.42, 4, 12), shirt, 0, 0.46, 0, g);
    add(new SphereGeometry(0.2, 16, 12), skin, 0, 1.06, 0, g);
    shade(0.27, 0, 0, g, 0.07);
    scene.add(g);
    return g;
  });
  const way = new CatmullRomCurve3([
    new Vector3(3.3, 0, 3.4),
    new Vector3(1.6, 0, 3.4),
    new Vector3(-0.1, 0, 3.2),
    new Vector3(-0.7, 0, 2.4),
    new Vector3(-0.7, 0, 1),
    new Vector3(-0.7, 0, -0.2),
  ]);
  const STEP = 3.6;
  const point = new Vector3();
  const pose = (t: number) => {
    const turn = t / STEP;
    const move = Math.min(1, (turn % 1) / 0.42);
    const eased = move * move * (3 - 2 * move);
    people.forEach((p, i) => {
      const slot = (((i + Math.floor(turn)) % people.length) + eased) / people.length;
      way.getPointAt(Math.min(slot, 1), point);
      p.position.copy(point);
      p.position.y = move < 1 ? Math.abs(Math.sin(move * Math.PI * 3)) * 0.07 : 0;
      const edge = Math.min(1, slot * 9, (1 - slot) * 9);
      p.scale.setScalar(Math.max(0.001, edge));
    });
    renderer.render(scene, camera);
  };

  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const half = Math.max(3.6, (5.5 * h) / w);
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
  };

  let frame = 0;
  let last = 0;
  let clock = 1.2;
  let visible = true;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - last < 32) return; // about 30 frames a second is smooth enough here
    clock += Math.min(0.1, (now - last) / 1000);
    last = now;
    pose(clock);
  };
  const toggle = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (visible && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  };
  const seen = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    toggle();
  });
  const resized = new ResizeObserver(() => {
    size();
    pose(clock);
  });
  size();
  pose(clock);
  seen.observe(canvas);
  resized.observe(canvas);
  document.addEventListener('visibilitychange', toggle);
  return () => {
    cancelAnimationFrame(frame);
    seen.disconnect();
    resized.disconnect();
    document.removeEventListener('visibilitychange', toggle);
    scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    renderer.dispose();
  };
}
