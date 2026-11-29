import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MathUtils, Vector3 } from 'three';
import { coverTexture, spineTexture, woodTexture, pageEdgeTexture } from './bookTextures';
import { BOOK_DEPTH, BOOK_HEIGHT, PLANK, ROW_HEIGHT, SHELF_DEPTH, SIDE, shelfLayout } from './shelfLayout';
import { loadBookFonts } from './pageLayout';
import { watchContextLoss } from './SceneBoundary';

/** Warm daylight, or a dimmer lamp-lit look in dark mode. Changing it redraws the scene. */
export function Lights({ dark, sky, keyPosition }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [dark, invalidate]);
  return (
    <>
      <hemisphereLight args={dark ? ['#c9b8a0', '#1d1712', sky * 0.55] : ['#fff6e8', '#5a3e2b', sky]} />
      <directionalLight position={keyPosition} intensity={dark ? 1.1 : 1.6} color={dark ? '#ffd9a8' : '#ffffff'} />
    </>
  );
}

const FOV = 35;
const OPEN_MS = 750;
// Damping rate for every eased value (higher is snappier).
const EASE = 6;

// Cap the step: after an idle spell the first frame's delta would finish the move in one jump.
const damp = (from, to, dt) => MathUtils.damp(from, to, EASE, Math.min(dt, 1 / 30));
const settled = (a, b) => Math.abs(a - b) < 1e-3;

/** The bookcase: sides, back, top and a plank under each row, in drawn wood. */
function Bookcase({ width, rows }) {
  const wood = useMemo(() => woodTexture(), []);
  useEffect(() => () => wood.dispose(), [wood]);
  const height = rows * ROW_HEIGHT + PLANK;
  const outer = width + SIDE * 2;
  const board = (key, size, position) => (
    <mesh key={key} position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial map={wood} roughness={0.8} />
    </mesh>
  );
  return (
    <group>
      {board('left', [SIDE, height + PLANK, SHELF_DEPTH], [-(width + SIDE) / 2, height / 2, 0])}
      {board('right', [SIDE, height + PLANK, SHELF_DEPTH], [(width + SIDE) / 2, height / 2, 0])}
      {board('back', [outer, height + PLANK, 0.02], [0, height / 2, -SHELF_DEPTH / 2 + 0.01])}
      {board('top', [outer, PLANK, SHELF_DEPTH], [0, height + PLANK / 2, 0])}
      {Array.from({ length: rows }, (_, r) => board(`plank${r}`, [width, PLANK, SHELF_DEPTH], [0, r * ROW_HEIGHT + PLANK / 2, 0]))}
    </group>
  );
}

/**
 * One book standing spine-out. Box faces: +x front cover, -x back cover,
 * +z spine, the rest page edges. Opening pulls it forward and turns the
 * front cover to the camera.
 */
function Book({ book, slot, base, opening, onPick, onHover }) {
  const mesh = useRef(null);
  const [hovered, setHovered] = useState(false);
  const invalidate = useThree((s) => s.invalidate);
  const textures = useMemo(
    () => ({ cover: coverTexture(book), spine: spineTexture(book, slot.thickness, BOOK_HEIGHT), edge: pageEdgeTexture() }),
    [book, slot.thickness],
  );
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  // The scene draws on demand; start the easing when a target changes.
  useEffect(() => { invalidate(); }, [opening, hovered, invalidate]);

  useFrame((state, dt) => {
    const m = mesh.current;
    if (!m) return;
    const z = base.z + (opening ? 0.55 : hovered ? 0.05 : 0);
    const y = base.y + (opening ? 0.04 : 0);
    const turn = opening ? -Math.PI / 2 : 0;
    m.position.z = damp(m.position.z, z, dt);
    m.position.y = damp(m.position.y, y, dt);
    m.rotation.y = damp(m.rotation.y, turn, dt);
    if (!settled(m.position.z, z) || !settled(m.rotation.y, turn) || !settled(m.position.y, y)) state.invalidate();
  });

  return (
    <mesh
      ref={mesh}
      position={[base.x, base.y, base.z]}
      onClick={(e) => { e.stopPropagation(); onPick(book.id); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); onHover(true); }}
      onPointerOut={() => { setHovered(false); onHover(false); }}
    >
      <boxGeometry args={[slot.thickness, BOOK_HEIGHT, BOOK_DEPTH]} />
      <meshStandardMaterial attach="material-0" map={textures.cover} roughness={0.7} />
      <meshStandardMaterial attach="material-1" color={book.coverColor} roughness={0.7} />
      <meshStandardMaterial attach="material-2" map={textures.edge} roughness={0.9} />
      <meshStandardMaterial attach="material-3" map={textures.edge} roughness={0.9} />
      <meshStandardMaterial attach="material-4" map={textures.spine} roughness={0.7} />
      <meshStandardMaterial attach="material-5" map={textures.edge} roughness={0.9} />
    </mesh>
  );
}

/** Frames the whole bookcase, or the opening book; eases between the two. */
function CameraRig({ width, height, focus }) {
  const { camera, size, invalidate } = useThree();
  const look = useRef(new Vector3(0, height / 2, 0));
  useEffect(() => { invalidate(); }, [focus, width, height, invalidate]);
  useFrame((state, dt) => {
    const aspect = size.width / Math.max(1, size.height);
    const tan = Math.tan(MathUtils.degToRad(FOV / 2));
    const fit = Math.max((height + 0.2) / 2 / tan, (width + 0.3) / 2 / (tan * aspect)) + SHELF_DEPTH / 2;
    const to = focus
      ? new Vector3(focus.x, focus.y, focus.z + 1.1)
      : new Vector3(0, height / 2, fit);
    const target = focus ? new Vector3(focus.x, focus.y, focus.z) : new Vector3(0, height / 2, 0);
    camera.position.set(damp(camera.position.x, to.x, dt), damp(camera.position.y, to.y, dt), damp(camera.position.z, to.z, dt));
    look.current.set(damp(look.current.x, target.x, dt), damp(look.current.y, target.y, dt), damp(look.current.z, target.z, dt));
    camera.lookAt(look.current);
    if (camera.position.distanceTo(to) > 1e-3 || look.current.distanceTo(target) > 1e-3) state.invalidate();
  });
  return null;
}

/**
 * The 3D bookshelf. Purely visual for assistive tech (the page lists the
 * same books as links); pointer users click a book to pull it out and open
 * it. `onPick(id)` runs on the click (to start loading the book) and `onOpen(id)` once the opening animation has played (immediately
 * with reduced motion).
 */
export default function ShelfScene({ books, onOpen, onPick, reducedMotion = false, dark = false, onFail }) {
  const [openingId, setOpeningId] = useState(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const wrap = useRef(null);

  useEffect(() => {
    let live = true;
    loadBookFonts().then(() => live && setFontsReady(true));
    return () => { live = false; };
  }, []);

  // Portrait screens get a narrower shelf with more rows.
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < entry.contentRect.height * 1.1));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = narrow ? 1.1 : 2.2;
  const { rows, slots } = useMemo(() => shelfLayout(books, width), [books, width]);
  const height = rows * ROW_HEIGHT + PLANK;
  const bases = useMemo(() => new Map(slots.map((s) => [s.id, {
    x: -width / 2 + s.x + s.thickness / 2,
    // Row 0 is the top row.
    y: (rows - 1 - s.row) * ROW_HEIGHT + PLANK + BOOK_HEIGHT / 2,
    z: SHELF_DEPTH / 2 - BOOK_DEPTH / 2 - 0.02,
  }])), [slots, rows, width]);

  const pick = (id) => {
    if (openingId) return;
    onPick?.(id);
    if (reducedMotion) {
      onOpen(id);
      return;
    }
    setOpeningId(id);
  };
  useEffect(() => {
    if (!openingId) return undefined;
    const timer = setTimeout(() => onOpen(openingId), OPEN_MS);
    return () => clearTimeout(timer);
  }, [openingId, onOpen]);

  const focusBase = openingId ? bases.get(openingId) : null;
  const focus = focusBase ? { x: focusBase.x, y: focusBase.y + 0.04, z: focusBase.z + 0.55 } : null;

  return (
    <div className="shelf-scene" ref={wrap} aria-hidden="true">
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, position: [0, height / 2, 4] }}
        onCreated={watchContextLoss(onFail)}
      >
        <Lights dark={dark} sky={0.9} keyPosition={[1.5, 3, 4]} />
        <CameraRig width={width} height={height} focus={reducedMotion ? null : focus} />
        <Bookcase width={width} rows={rows} />
        {/* Books wait for the fonts so their titles are drawn in the right face. */}
        {fontsReady && books.map((book) => {
          const slot = slots.find((s) => s.id === book.id);
          return (
            <Book
              key={book.id}
              book={book}
              slot={slot}
              base={bases.get(book.id)}
              opening={openingId === book.id}
              onPick={pick}
              onHover={(on) => { if (wrap.current) wrap.current.style.cursor = on ? 'pointer' : ''; }}
            />
          );
        })}
      </Canvas>
    </div>
  );
}
