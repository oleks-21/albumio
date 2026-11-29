import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Bone, BoxGeometry, CanvasTexture, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, SRGBColorSpace,
  Float32BufferAttribute, Uint16BufferAttribute,
} from 'three';
import { coverTexture } from './bookTextures';
import { drawPage, loadImage } from './drawPage';
import { insideOf, leavesFor, pagesNear } from './bookSpread';
import { PAGE_RATIO, loadBookFonts } from './pageLayout';
import { thumbUrl } from '../Album/PhotoCard';
import { watchContextLoss } from './SceneBoundary';
import { Lights } from './ShelfScene';
import { BookCover } from './BookArt';

const PAGE_W = 1;
const PAGE_H = PAGE_W * PAGE_RATIO;
const SEGMENTS = 30;
const SEGMENT_W = PAGE_W / SEGMENTS;
const LEAF_DEPTH = 0.003;
const STACK_GAP = 0.0035;
const FOV = 35;
const EASE = 5;
// After the scene sat idle, the first frame's delta covers the whole idle time;
// capping it keeps that frame from jumping straight to the end of a turn.
const MAX_STEP = 1 / 30;
const damp = (from, to, dt) => MathUtils.damp(from, to, EASE, Math.min(dt, MAX_STEP));

/** Camera distance that fits an open spread in a viewport of this aspect ratio. */
function fitDistance(aspect) {
  const tan = Math.tan(MathUtils.degToRad(FOV / 2));
  return Math.max((PAGE_H + 0.15) / 2 / tan, (PAGE_W * 2 + 0.2) / 2 / (tan * aspect));
}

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
function Leaf({ geometry, index, turned, front, back, edge, reducedMotion }) {
  const mesh = useMemo(() => {
    const bones = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
      const bone = new Bone();
      bone.position.x = i === 0 ? 0 : SEGMENT_W;
      return bone;
    });
    bones.forEach((bone, i) => i > 0 && bones[i - 1].add(bone));
    const edgeMaterial = new MeshStandardMaterial({ color: edge, roughness: 0.9 });
    // Page faces are unlit and skip tone mapping, so pages show their true colors, as in the editor.
    const face = () => new MeshBasicMaterial({ toneMapped: false });
    const materials = [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, face(), face()];
    const m = new SkinnedMesh(geometry, materials);
    m.add(bones[0]);
    m.bind(new Skeleton(bones));
    return m;
  }, [geometry, edge]);
  // Materials 0–3 share one edge material, so 3–5 covers all three.
  useEffect(() => () => mesh.material.slice(3).forEach((m) => m.dispose()), [mesh]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [front, back, turned, invalidate]);

  // Swapping one texture for another needs no shader rebuild; sides always have one.
  mesh.material[4].map = front;
  mesh.material[5].map = back;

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
      root.rotation.y = damp(root.rotation.y, target, dt);
      mesh.position.z = damp(mesh.position.z, z, dt);
    }
    const progress = -root.rotation.y / Math.PI;
    // A turning sheet darkens a little mid-turn (the faces are unlit); at rest it's untouched.
    const shade = 1 - 0.14 * Math.sin(progress * Math.PI);
    mesh.material[4].color.setScalar(shade);
    mesh.material[5].color.setScalar(shade);
    const bend = Math.sin(progress * Math.PI) * (isTurned ? 1 : -1);
    for (let i = 1; i < bones.length; i += 1) {
      bones[i].rotation.y = bend * 0.05 * Math.sin((i / bones.length) * Math.PI);
    }
    if (Math.abs(root.rotation.y - target) > 1e-3 || Math.abs(mesh.position.z - z) > 1e-4) state.invalidate();
  });

  return <primitive object={mesh} />;
}

/**
 * Centers the book (closed shows the cover, finished shows the back) and
 * moves the camera in for `zoom`, looking at `pan` (kept inside the spread).
 */
function Rig({ turned, leafCount, group, zoom, pan, reducedMotion }) {
  const { camera, size, invalidate } = useThree();
  const placed = useRef(false);
  useEffect(() => { invalidate(); }, [turned, zoom, invalidate]);
  useFrame((state, dt) => {
    const p = pan.current;
    p.x = MathUtils.clamp(p.x, -PAGE_W * (1 - 1 / zoom), PAGE_W * (1 - 1 / zoom));
    p.y = MathUtils.clamp(p.y, (-PAGE_H / 2) * (1 - 1 / zoom), (PAGE_H / 2) * (1 - 1 / zoom));
    const to = [p.x, p.y, fitDistance(size.width / Math.max(1, size.height)) / zoom];
    const x = turned === 0 ? -PAGE_W / 2 : turned === leafCount ? PAGE_W / 2 : 0;
    const g = group.current;
    if (!g) return;
    const snap = reducedMotion || !placed.current;
    placed.current = true;
    to.forEach((v, i) => { camera.position.setComponent(i, snap ? v : damp(camera.position.getComponent(i), v, dt)); });
    camera.lookAt(camera.position.x, camera.position.y, 0);
    g.position.x = snap ? x : damp(g.position.x, x, dt);
    const moving = Math.abs(g.position.x - x) > 1e-3 || to.some((v, i) => Math.abs(camera.position.getComponent(i) - v) > 1e-3);
    if (moving) state.invalidate();
  });
  return null;
}

/**
 * Builds and caches textures for the sides in `sources` (side → { page,
 * index }, index null for unnumbered sides) and disposes the rest. Keys
 * include the page content, so edited pages redraw.
 */
function usePageTextures(sources, photos, width, numbering) {
  const cache = useRef(new Map());
  const mounted = useRef(true);
  const [, setVersion] = useState(0);
  // Keyed on content, position (for its number) and numbering, so any change redraws it.
  const keyOf = (side, { page, index }) => `${side}:${JSON.stringify(page)}:${index === null ? '' : JSON.stringify(numbering)}:${page.items.map((i) => photos.get(i.photo) || '').join('|')}`;

  useEffect(() => {
    const wanted = new Map([...sources].map(([side, source]) => [keyOf(side, source), source]));
    for (const [key, entry] of cache.current) {
      if (!wanted.has(key)) {
        entry.texture?.dispose();
        cache.current.delete(key);
      }
    }
    for (const [key, { page, index }] of wanted) {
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
        const options = index === null ? {} : { numbering, index };
        entry.texture = canvasTexture((ctx, w) => drawPage(ctx, page, w, images, options), width);
        setVersion((v) => v + 1);
      });
    }
    // keyOf is derived from sources/photos/numbering, which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources, photos, width, numbering]);

  useEffect(() => {
    mounted.current = true;
    const textures = cache.current;
    return () => {
      mounted.current = false;
      textures.forEach((entry) => entry.texture?.dispose());
      textures.clear();
    };
  }, []);

  return (side) => {
    const source = sources.get(side);
    return source ? cache.current.get(keyOf(side, source))?.texture || null : null;
  };
}

/**
 * The book in 3D with `turned` sheets flipped (0 is closed on the cover).
 * Tapping the right half or swiping left turns forward (`onStep(1)`), the
 * left half or swiping right turns back. Zoomed in, dragging pans instead
 * of swiping; Ctrl+wheel and trackpad pinches zoom (`onZoom`). Visual only
 * for assistive tech: the reader's buttons and counter carry the same.
 */
export default function BookScene({ book, turned, photos, onStep, zoom = 1, onZoom, reducedMotion = false, dark = false, onFail }) {
  const pages = book.pages;
  const leaves = useMemo(() => leavesFor(pages.length), [pages.length]);
  const near = useMemo(() => pagesNear(leaves, turned), [leaves, turned]);
  const inside = insideOf(book);
  const sources = useMemo(() => {
    const map = new Map([...near].map((i) => [i, { page: pages[i], index: i }]));
    if (turned <= 3) map.set('inside', { page: inside, index: null });
    return map;
  }, [near, pages, turned, inside]);
  const [width] = useState(() => (window.innerWidth < 700 ? 768 : 1024));
  const pageTexture = usePageTextures(sources, photos, width, book.numbering);
  const geometry = useMemo(() => leafGeometry(), []);
  const group = useRef(null);
  const wrap = useRef(null);
  const drag = useRef(null);
  const pan = useRef({ x: 0, y: 0 });
  const invalidate = useRef(() => {});
  // The flat cover shows until the first frame is drawn, then the canvas fades in over it.
  const [ready, setReady] = useState(false);

  const fixed = useMemo(() => ({
    cover: coverTexture(book),
    inside: plainTexture(inside.background),
    back: plainTexture(book.coverColor),
    paper: plainTexture('#fbf6ee'),
  }), [book, inside.background]);
  useEffect(() => () => Object.values(fixed).forEach((t) => t.dispose()), [fixed]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Reduced motion: no curl, a short fade when the spread changes.
  const lastTurned = useRef(turned);
  useEffect(() => {
    if (reducedMotion && lastTurned.current !== turned) wrap.current?.animate?.([{ opacity: 0.3 }, { opacity: 1 }], 200);
    lastTurned.current = turned;
  }, [turned, reducedMotion]);

  useEffect(() => {
    if (zoom === 1) pan.current = { x: 0, y: 0 };
  }, [zoom]);

  // Ctrl+wheel (and trackpad pinch, which arrives as one) zooms; needs a non-passive listener.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = wrap.current;
    if (!el || !onZoom) return undefined;
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      onZoom(zoomRef.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onZoom]);

  const side = (s) => (sources.has(s) ? pageTexture(s) || fixed.paper : fixed[s] || fixed.paper);

  // World units per screen pixel at the camera's distance, for panning.
  const unitsPerPixel = (box) => (2 * Math.tan(MathUtils.degToRad(FOV / 2)) * (fitDistance(box.width / Math.max(1, box.height)) / zoom)) / box.height;

  return (
    <div
      className={`book-scene${zoom > 1 ? ' is-zoomed' : ''}${ready ? ' is-ready' : ''}`}
      ref={wrap}
      aria-hidden="true"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, pan: { ...pan.current }, moved: false };
        if (zoom > 1) e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || zoom <= 1) return;
        const box = wrap.current.getBoundingClientRect();
        const k = unitsPerPixel(box);
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) d.moved = true;
        pan.current = { x: d.pan.x - (e.clientX - d.x) * k, y: d.pan.y + (e.clientY - d.y) * k };
        invalidate.current();
      }}
      onPointerUp={(e) => {
        const start = drag.current;
        drag.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        const box = wrap.current.getBoundingClientRect();
        if (Math.hypot(dx, dy) < 10 && !start.moved) onStep(e.clientX - box.left > box.width / 2 ? 1 : -1);
        else if (zoom <= 1 && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => { drag.current = null; }}
    >
      <BookCover book={book} className="book-cover--loading" />
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, position: [0, 0, 4] }}
        onCreated={(state) => {
          invalidate.current = state.invalidate;
          watchContextLoss(onFail)(state);
          // Two frames on, the first render (and its shader compile) is on screen.
          requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
        }}
      >
        <Lights dark={dark} sky={1} keyPosition={[0.5, 1.5, 3]} />
        <Rig turned={turned} leafCount={leaves.length} group={group} zoom={zoom} pan={pan} reducedMotion={reducedMotion} />
        <group ref={group} rotation={[-0.12, 0, 0]}>
          {leaves.map((leaf, k) => (
            <Leaf
              key={k}
              geometry={geometry}
              index={k}
              turned={turned}
              front={side(leaf.front)}
              back={side(leaf.back)}
              edge={k === 0 || k === leaves.length - 1 ? book.coverColor : '#f3ead9'}
              reducedMotion={reducedMotion}
            />
          ))}
        </group>
      </Canvas>
    </div>
  );
}
