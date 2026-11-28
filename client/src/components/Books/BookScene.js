import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Bone, BoxGeometry, CanvasTexture, Color, MathUtils, MeshStandardMaterial, Skeleton, SkinnedMesh, SRGBColorSpace,
  Float32BufferAttribute, Uint16BufferAttribute, Vector3,
} from 'three';
import { coverTexture } from './bookTextures';
import { drawPage, loadImage } from './drawPage';
import { leavesFor, pagesNear, spreadFor, turnedFor } from './bookSpread';
import { PAGE_RATIO, loadBookFonts } from './pageLayout';
import { thumbUrl } from '../Album/PhotoCard';
import { watchContextLoss } from './SceneBoundary';
import { Lights } from './ShelfScene';

const PAGE_W = 1;
const PAGE_H = PAGE_W * PAGE_RATIO;
const SEGMENTS = 30;
const SEGMENT_W = PAGE_W / SEGMENTS;
const LEAF_DEPTH = 0.003;
const STACK_GAP = 0.0035;
const FOV = 35;
const EASE = 5;
const DIM = new Color('#e4e0da');
const WHITE = new Color('#ffffff');

/**
 * One sheet's geometry: a thin box hinged at x = 0, split along its width
 * so a chain of bones can curl it. Shared by every leaf.
 */
function leafGeometry() {
  const geometry = new BoxGeometry(PAGE_W, PAGE_H, LEAF_DEPTH, SEGMENTS, 2);
  geometry.translate(PAGE_W / 2, 0, 0);
  const position = geometry.attributes.position;
  const indices = [];
  const weights = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const bone = Math.min(SEGMENTS - 1, Math.max(0, Math.floor(x / SEGMENT_W)));
    const t = (x - bone * SEGMENT_W) / SEGMENT_W;
    indices.push(bone, bone + 1, 0, 0);
    weights.push(1 - t, t, 0, 0);
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  return geometry;
}

function canvasTexture(draw, width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(width * PAGE_RATIO);
  draw(canvas.getContext('2d'), width);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const plainTexture = (color) => canvasTexture((ctx, w) => { ctx.fillStyle = color; ctx.fillRect(0, 0, w, w * PAGE_RATIO); }, 8);

/**
 * One leaf. Materials follow BoxGeometry's face order: +x, -x, +y, -y,
 * +z (front, seen while on the right) and -z (back, seen once turned).
 * Turning rotates the root bone from 0 to -π (toward the camera) and the
 * others add a curl that is strongest mid-turn and gone at rest.
 */
function Leaf({ geometry, index, turned, front, back, frontDim, backDim, edge, reducedMotion }) {
  const mesh = useMemo(() => {
    const bones = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
      const bone = new Bone();
      bone.position.x = i === 0 ? 0 : SEGMENT_W;
      return bone;
    });
    bones.forEach((bone, i) => i > 0 && bones[i - 1].add(bone));
    const edgeMaterial = new MeshStandardMaterial({ color: edge, roughness: 0.9 });
    const materials = [
      edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial,
      new MeshStandardMaterial({ roughness: 0.85 }),
      new MeshStandardMaterial({ roughness: 0.85 }),
    ];
    const m = new SkinnedMesh(geometry, materials);
    m.add(bones[0]);
    m.bind(new Skeleton(bones));
    return m;
  }, [geometry, edge]);
  // Materials 0–3 share one edge material, so 3–5 covers all three.
  useEffect(() => () => mesh.material.slice(3).forEach((m) => m.dispose()), [mesh]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [front, back, frontDim, backDim, turned, invalidate]);

  // Swapping one texture for another needs no shader rebuild; sides always have one.
  mesh.material[4].map = front;
  mesh.material[5].map = back;
  mesh.material[4].color = frontDim ? DIM : WHITE;
  mesh.material[5].color = backDim ? DIM : WHITE;

  const isTurned = index < turned;
  useFrame((state, dt) => {
    const bones = mesh.skeleton.bones;
    const root = bones[0];
    const target = isTurned ? -Math.PI : 0;
    // Stacks sit just behind the top sheet so they never z-fight.
    const depth = isTurned ? turned - 1 - index : index - turned;
    const z = -depth * STACK_GAP;
    if (reducedMotion) {
      root.rotation.y = target;
      mesh.position.z = z;
    } else {
      root.rotation.y = MathUtils.damp(root.rotation.y, target, EASE, dt);
      mesh.position.z = MathUtils.damp(mesh.position.z, z, EASE, dt);
    }
    const progress = -root.rotation.y / Math.PI;
    const bend = Math.sin(progress * Math.PI) * (isTurned ? 1 : -1);
    for (let i = 1; i < bones.length; i += 1) {
      bones[i].rotation.y = bend * 0.05 * Math.sin((i / bones.length) * Math.PI);
    }
    if (Math.abs(root.rotation.y - target) > 1e-3 || Math.abs(mesh.position.z - z) > 1e-4) state.invalidate();
  });

  return <primitive object={mesh} />;
}

/** Centers the book: closed shows the cover, finished shows the back. */
function Rig({ turned, leafCount, group }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => { invalidate(); }, [turned, invalidate]);
  useFrame((state, dt) => {
    const aspect = size.width / Math.max(1, size.height);
    const tan = Math.tan(MathUtils.degToRad(FOV / 2));
    const dist = Math.max((PAGE_H + 0.15) / 2 / tan, (PAGE_W * 2 + 0.2) / 2 / (tan * aspect));
    camera.position.set(0, 0, dist);
    camera.lookAt(new Vector3(0, 0, 0));
    const x = turned === 0 ? -PAGE_W / 2 : turned === leafCount ? PAGE_W / 2 : 0;
    const g = group.current;
    if (!g) return;
    g.position.x = MathUtils.damp(g.position.x, x, EASE, dt);
    if (Math.abs(g.position.x - x) > 1e-3) state.invalidate();
  });
  return null;
}

/**
 * Builds and caches page textures for pages near the open spread, and
 * disposes the rest. Keys include the page content, so edited pages redraw.
 */
function usePageTextures(pages, near, photos, width, numbering) {
  const cache = useRef(new Map());
  const mounted = useRef(true);
  const [, setVersion] = useState(0);
  // Keyed on content, position (for its number) and numbering, so any change redraws it.
  const keyOf = (page) => `${pages.indexOf(page)}:${JSON.stringify(page)}:${JSON.stringify(numbering)}:${page.items.map((i) => photos.get(i.photo) || '').join('|')}`;

  useEffect(() => {
    const wanted = new Map([...near].map((i) => [keyOf(pages[i]), pages[i]]));
    for (const [key, entry] of cache.current) {
      if (!wanted.has(key)) {
        entry.texture?.dispose();
        cache.current.delete(key);
      }
    }
    for (const [key, page] of wanted) {
      if (cache.current.has(key)) continue;
      const entry = { texture: null };
      cache.current.set(key, entry);
      Promise.all([
        loadBookFonts(),
        ...page.items.filter((i) => i.type === 'photo').map((i) => loadImage(thumbUrl(photos.get(i.photo))).then((img) => [i.photo, img])),
      ]).then(([, ...loaded]) => {
        // Skip pages that left the window (or the book closed) while loading.
        if (!mounted.current || cache.current.get(key) !== entry) return;
        const images = new Map(loaded.filter(([, img]) => img));
        const index = pages.indexOf(page);
        entry.texture = canvasTexture((ctx, w) => drawPage(ctx, page, w, images, { numbering, index }), width);
        setVersion((v) => v + 1);
      });
    }
    // keyOf is derived from pages/photos, which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, near, photos, width, numbering]);

  useEffect(() => {
    mounted.current = true;
    const textures = cache.current;
    return () => {
      mounted.current = false;
      textures.forEach((entry) => entry.texture?.dispose());
      textures.clear();
    };
  }, []);

  return (index) => cache.current.get(keyOf(pages[index]))?.texture || null;
}

/**
 * The open book in 3D. `current` is the page index the reader is on; the
 * spread holding it is shown and the other page of the spread is dimmed.
 * Tapping the right half or swiping left goes forward (`onStep(1)`), the
 * left half or swiping right goes back. Visual only for assistive tech:
 * the reader's buttons and page counter carry the same information.
 */
export default function BookScene({ book, current, photos, onStep, reducedMotion = false, dark = false, onFail }) {
  const pages = book.pages;
  const leaves = useMemo(() => leavesFor(pages.length), [pages.length]);
  const turned = Math.min(leaves.length - 1, turnedFor(current));
  const near = useMemo(() => pagesNear(leaves, turned), [leaves, turned]);
  const [width] = useState(() => (window.innerWidth < 700 ? 768 : 1024));
  const pageTexture = usePageTextures(pages, near, photos, width, book.numbering);
  const geometry = useMemo(() => leafGeometry(), []);
  const group = useRef(null);
  const wrap = useRef(null);
  const swipe = useRef(null);
  const [left, right] = spreadFor(current, pages.length);

  const fixed = useMemo(() => ({
    cover: coverTexture(book),
    inside: plainTexture('#efe4d3'),
    back: plainTexture(book.coverColor),
    paper: plainTexture('#fbf6ee'),
  }), [book]);
  useEffect(() => () => Object.values(fixed).forEach((t) => t.dispose()), [fixed]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Reduced motion: no curl, a short fade when the spread changes.
  const lastTurned = useRef(turned);
  useEffect(() => {
    if (reducedMotion && lastTurned.current !== turned) wrap.current?.animate?.([{ opacity: 0.3 }, { opacity: 1 }], 200);
    lastTurned.current = turned;
  }, [turned, reducedMotion]);

  const side = (s) => (Number.isInteger(s) ? pageTexture(s) || fixed.paper : fixed[s] || fixed.paper);
  // Dim the page of the spread that isn't the current one, when both are pages.
  const dimmed = (s) => Number.isInteger(s) && s !== current && left !== null && right !== null;

  return (
    <div
      className="book-scene"
      ref={wrap}
      aria-hidden="true"
      onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const start = swipe.current;
        swipe.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        const box = wrap.current.getBoundingClientRect();
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - start.y)) onStep(dx < 0 ? 1 : -1);
        else if (Math.hypot(dx, e.clientY - start.y) < 10) onStep(e.clientX - box.left > box.width / 2 ? 1 : -1);
      }}
    >
      <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, position: [0, 0, 4] }} onCreated={watchContextLoss(onFail)}>
        <Lights dark={dark} sky={1} keyPosition={[0.5, 1.5, 3]} />
        <Rig turned={turned} leafCount={leaves.length} group={group} />
        <group ref={group} rotation={[-0.12, 0, 0]}>
          {leaves.map((leaf, k) => (
            <Leaf
              key={k}
              geometry={geometry}
              index={k}
              turned={turned}
              front={side(leaf.front)}
              back={side(leaf.back)}
              frontDim={dimmed(leaf.front)}
              backDim={dimmed(leaf.back)}
              edge={k === 0 || k === leaves.length - 1 ? book.coverColor : '#f3ead9'}
              reducedMotion={reducedMotion}
            />
          ))}
        </group>
      </Canvas>
    </div>
  );
}
