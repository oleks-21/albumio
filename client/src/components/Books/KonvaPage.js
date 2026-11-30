import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Group, Line, Rect, Shape, Text, Transformer } from 'react-konva';
import { thumbUrl } from '../Album/PhotoCard';
import { PAGE_RATIO, effectMetrics, fontStack, shapePoints, snapOffset } from './pageLayout';
import { drawBackground, drawPageNumber, drawPhoto, drawStrokes, loadImage } from './drawPage';
import { moveStroke, strokeAt, strokesIn, unionBox } from './strokeHit';

// A circular-arrow cursor for the rotate handle (crosshair where SVG cursors aren't supported).
const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 0 8 8" fill="none" stroke="white" stroke-width="4"/><path d="M12 4a8 8 0 1 0 8 8" fill="none" stroke="black" stroke-width="2"/><path d="M16 1l4 4-5 2z" fill="black" stroke="white" stroke-width="1"/></svg>',
)}") 12 12, crosshair`;
const MIN_STEP = 0.0015; // skip pointer moves smaller than this (page fractions)
const MAX_POINTS = 2000; // numbers per stroke, as the server allows
const NO_STROKES = [];
const SNAP_PX = 6; // how close an edge or center must come to a line to snap to it
const SNAP_COLOR = '#d9468f';
const SELECT_COLOR = '#a65a28';
const BOX_PX = 4; // a press that moves less than this is a click, not a box

const round = (v) => Math.round(v * 10000) / 10000;
const native = (context) => context._context;

/** A library photo loaded for the canvas (CORS-enabled, so pages can also become textures). */
function useCanvasImage(url) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    let live = true;
    setImage(null);
    loadImage(url ? thumbUrl(url) : null).then((img) => live && setImage(img));
    return () => { live = false; };
  }, [url]);
  return image;
}

function PhotoItem({ item, url, W, H, common }) {
  const image = useCanvasImage(url);
  const w = item.w * W;
  const h = item.h * H;
  return (
    <Group {...common}>
      <Shape
        width={w}
        height={h}
        sceneFunc={(context) => drawPhoto(native(context), item, w, h, image, W)}
        hitFunc={(context, shape) => { context.beginPath(); context.rect(0, 0, w, h); context.closePath(); context.fillStrokeShape(shape); }}
      />
    </Group>
  );
}

const fontStyle = (t) => [t.italic && 'italic', t.bold && 'bold'].filter(Boolean).join(' ') || 'normal';

/** Konva props for a note's outline or shadow, matching drawPage's fillStyledText. */
function effectProps(item, px) {
  const m = effectMetrics(px);
  if (item.effect === 'outline') return { stroke: item.effectColor, strokeWidth: Math.max(1, m.outline), fillAfterStrokeEnabled: true, lineJoin: 'round' };
  if (item.effect === 'shadow') return { shadowColor: item.effectColor, shadowBlur: m.blur, shadowOffset: { x: m.dx, y: m.dy }, shadowOpacity: 0.55 };
  return {};
}

/** A box in px from two corners. */
const boxOf = ({ a, b }) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * A page drawn on a canvas with Konva, through the shared drawPage.js
 * functions. Read-only by default; with `editable`, items can be selected
 * (`selectedIds`; click, Shift-click, or drag a box on the paper), dragged,
 * scaled and rotated (changes come back through `onChange` as page
 * fractions), and with `drawMode` the pointer draws strokes (`onStroke`)
 * with `brush` instead: freehand, or a shape when `brush.shape` is set.
 * With `brush.select`, the pointer picks strokes instead (`selectedStrokes`,
 * by index) and drags them (`onMoveStrokes`).
 * Drawing sits above photos and notes. With `snap` ({ lines: guide
 * positions in %, grid }), dragged items snap to the page edges and
 * center, the guides, the squared paper's grid and the other items.
 * `paper(ctx, W, H)` replaces the page background (the cover editor draws the cover).
 */
export default function KonvaPage({
  page, width, photos, numbering, index = 0, editable = false, selectedIds = [], drawMode = false, brush, snap = null,
  selectedStrokes = [], paper,
  onSelect, onChange, onEditText, onPageDoubleTap, onStroke, onSelectStrokes, onMoveStrokes, stageRef,
}) {
  const W = width;
  const H = width * PAGE_RATIO;
  const transformer = useRef(null);
  const localStage = useRef(null);
  const stage = stageRef || localStage;
  const cursorLock = useRef(null);
  const [draft, setDraft] = useState(null);
  const shapeStart = useRef(null);
  const [snapped, setSnapped] = useState(null); // { x, y } lines in px while a drag is snapped
  const [box, setBox] = useState(null); // { a, b, add } px corners of a selection box being dragged
  const [moving, setMoving] = useState(null); // { from, dx, dy, ids } px while selected strokes are dragged
  const many = selectedIds.length > 1;
  const selected = many ? null : page.items.find((i) => i.id === selectedIds[0]);
  const strokes = page.strokes || NO_STROKES;
  const interactive = editable && !drawMode;
  const picking = editable && drawMode && brush?.select;

  const selectedKey = selectedIds.join(' ');
  useEffect(() => {
    const tr = transformer.current;
    if (!tr?.nodes) return;
    const nodes = interactive ? selectedKey.split(' ').filter(Boolean).map((id) => stage.current?.findOne(`#${id}`)).filter(Boolean) : [];
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedKey, page.items, stage, interactive]);

  const setCursor = (cursor) => {
    const el = stage.current?.container?.();
    if (el) el.style.cursor = cursorLock.current || cursor;
  };
  useEffect(() => { setCursor(drawMode && !picking ? 'crosshair' : ''); }, [drawMode, picking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Strokes as shown: the selected ones follow the pointer while dragged.
  const shown = useMemo(
    () => (moving ? strokes.map((s, i) => (moving.ids.includes(i) ? moveStroke(s, moving.dx / W, moving.dy / H) : s)) : strokes),
    [strokes, moving, W, H],
  );

  // The drawing layer is its own canvas so the eraser only removes strokes.
  const drawing = useMemo(() => {
    const all = draft ? [...shown, draft] : shown;
    if (!all.length || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(W);
    canvas.height = Math.ceil(H);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawStrokes(ctx, all, W, H);
    return canvas;
  }, [shown, draft, W, H]);

  const isPaper = (e) => e.target === e.target.getStage() || e.target.name() === 'paper';
  const pointer = () => {
    const pos = stage.current.getPointerPosition();
    return pos ? [round(pos.x / W), round(pos.y / H)] : null;
  };

  const startStroke = () => {
    const p = pointer();
    if (!p) return;
    shapeStart.current = brush.shape ? p : null;
    setDraft({ type: brush.type, color: brush.color, size: brush.size, opacity: brush.opacity, ...(brush.fill && { fill: true }), points: p });
  };
  const extendStroke = () => {
    if (!draft) return;
    const p = pointer();
    if (!p) return;
    if (shapeStart.current) {
      // The arrowhead grows with the brush, so thick arrows keep a visible head.
      setDraft({ ...draft, points: shapePoints(brush.shape, shapeStart.current, p, Math.max(0.03, (brush.size * 3) / 1000)) });
      return;
    }
    const pts = draft.points;
    if (Math.hypot(p[0] - pts[pts.length - 2], p[1] - pts[pts.length - 1]) < MIN_STEP) return;
    if (pts.length + 2 > MAX_POINTS) {
      // Long strokes continue as a new stroke from the last point.
      onStroke?.(draft);
      setDraft({ ...draft, points: [pts[pts.length - 2], pts[pts.length - 1], ...p] });
      return;
    }
    setDraft({ ...draft, points: [...pts, ...p] });
  };
  const endStroke = () => {
    // A shape needs a drag; a tap leaves nothing (a freehand tap leaves a dot).
    if (draft && !(shapeStart.current && draft.points.length <= 2)) onStroke?.(draft);
    shapeStart.current = null;
    setDraft(null);
  };

  /** Lines a dragged item can snap to, in px: page edges and center, guides, grid, other items. */
  const snapTargets = (id) => {
    const xs = [0, W / 2, W, ...snap.lines.map((p) => (p / 100) * W)];
    const ys = [0, H / 2, H, ...snap.lines.map((p) => (p / 100) * H)];
    if (snap.grid) {
      // The squared paper's spacing (drawPage's 'grid' pattern).
      for (let v = W / 16; v < W - 1; v += W / 16) xs.push(v);
      for (let v = W / 16; v < H - 1; v += W / 16) ys.push(v);
    }
    for (const other of page.items) {
      const node = other.id !== id && stage.current?.findOne(`#${other.id}`);
      if (!node) continue;
      const r = node.getClientRect({ relativeTo: node.getLayer(), skipShadow: true, skipStroke: true });
      xs.push(r.x, r.x + r.width / 2, r.x + r.width);
      ys.push(r.y, r.y + r.height / 2, r.y + r.height);
    }
    return { x: xs, y: ys };
  };
  const snapDrag = (e, id) => {
    if (!snap) return;
    const node = e.target;
    const box = node.getClientRect({ relativeTo: node.getLayer(), skipShadow: true, skipStroke: true });
    const { dx, dy, lines } = snapOffset(box, snapTargets(id), SNAP_PX);
    node.position({ x: node.x() + dx, y: node.y() + dy });
    setSnapped((prev) => (prev?.x === lines.x && prev?.y === lines.y ? prev : lines));
  };

  /** Click picks one item, Shift-click adds or removes it; pressing a selected item keeps the group for dragging. */
  const pick = (id, add) => {
    if (add) onSelect?.(toggle(selectedIds, id));
    else if (!selectedIds.includes(id)) onSelect?.([id]);
  };

  const at = () => stage.current.getPointerPosition();
  // Pressing empty paper starts a selection box (of items, or of strokes while picking).
  const pressDown = (e) => {
    const p = at();
    if (!p) return;
    const add = e.evt.shiftKey;
    if (interactive && isPaper(e)) {
      if (!add) onSelect?.([]);
      setBox({ a: p, b: p, add });
    } else if (picking) {
      const hit = strokeAt(strokes, p.x, p.y, W, H);
      if (hit < 0) {
        if (!add) onSelectStrokes?.([]);
        setBox({ a: p, b: p, add });
        return;
      }
      const ids = add ? toggle(selectedStrokes, hit) : selectedStrokes.includes(hit) ? selectedStrokes : [hit];
      if (ids !== selectedStrokes) onSelectStrokes?.(ids);
      if (ids.includes(hit)) setMoving({ from: p, dx: 0, dy: 0, ids });
    } else if (drawMode) startStroke();
  };
  const pressMove = () => {
    if (box || moving) {
      const p = at();
      if (!p) return;
      if (box) setBox({ ...box, b: p });
      else setMoving({ ...moving, dx: p.x - moving.from.x, dy: p.y - moving.from.y });
    } else if (drawMode && !picking) extendStroke();
  };
  const pressUp = () => {
    if (moving) {
      if (moving.dx || moving.dy) onMoveStrokes?.(moving.ids, moving.dx / W, moving.dy / H);
      setMoving(null);
    } else if (box) {
      const r = boxOf(box);
      if (r.width > BOX_PX || r.height > BOX_PX) {
        if (picking) {
          const hits = strokesIn(strokes, r, W, H);
          onSelectStrokes?.(box.add ? [...new Set([...selectedStrokes, ...hits])] : hits);
        } else {
          const hits = page.items.filter((item) => {
            const node = stage.current?.findOne(`#${item.id}`);
            return node && overlaps(node.getClientRect({ relativeTo: node.getLayer(), skipShadow: true, skipStroke: true }), r);
          }).map((item) => item.id);
          onSelect?.(box.add ? [...new Set([...selectedIds, ...hits])] : hits);
        }
      }
      setBox(null);
    } else if (drawMode && !picking) endStroke();
  };
  const selectionBox = picking && selectedStrokes.length ? unionBox(shown, selectedStrokes, W, H) : null;
  const pageDoubleTap = (e) => {
    if (!interactive || !isPaper(e)) return;
    const pos = e.target.getStage().getPointerPosition();
    const box = e.target.getStage().container().getBoundingClientRect();
    onPageDoubleTap?.({ x: pos.x / W, y: pos.y / H, top: box.top + pos.y, left: box.left + pos.x });
  };

  return (
    <Stage
      ref={stage}
      width={W}
      height={H}
      onDblClick={pageDoubleTap}
      onDblTap={pageDoubleTap}
      onPointerDown={editable ? pressDown : undefined}
      onPointerMove={editable ? pressMove : undefined}
      onPointerUp={editable ? pressUp : undefined}
      onPointerLeave={editable ? pressUp : undefined}
    >
      <Layer>
        <Shape
          name="paper"
          sceneFunc={(context) => (paper ? paper(native(context), W, H) : drawBackground(native(context), page, W, H))}
          hitFunc={(context, shape) => { context.beginPath(); context.rect(0, 0, W, H); context.closePath(); context.fillStrokeShape(shape); }}
        />
        {page.items.map((item) => {
          const common = {
            id: item.id,
            x: item.x * W,
            y: item.y * H,
            rotation: item.rotation,
            draggable: interactive,
            listening: interactive,
            onMouseDown: (e) => pick(item.id, e.evt.shiftKey),
            onTouchStart: () => pick(item.id, false),
            onMouseEnter: () => setCursor('move'),
            onMouseLeave: () => setCursor(''),
            onDragStart: () => setCursor('grabbing'),
            // A group moves together (Konva's transformer drags the rest), unsnapped.
            onDragMove: (e) => !many && snapDrag(e, item.id),
            onDragEnd: (e) => {
              setSnapped(null);
              setCursor('move');
              onChange?.(item.id, { x: e.target.x() / W, y: e.target.y() / H });
            },
            onTransformEnd: (e) => {
              const node = e.target;
              const changes = { x: node.x() / W, y: node.y() / H, rotation: node.rotation() };
              if (item.type === 'photo') {
                changes.w = item.w * node.scaleX();
                changes.h = item.h * node.scaleY();
              } else {
                changes.w = (node.width() * node.scaleX()) / W;
              }
              node.scale({ x: 1, y: 1 });
              onChange?.(item.id, changes);
            },
          };
          if (item.type === 'photo') return <PhotoItem key={item.id} item={item} url={photos.get(item.photo)} W={W} H={H} common={common} />;
          return (
            <Text
              key={item.id}
              {...common}
              width={item.w * W}
              text={item.text}
              fontFamily={fontStack(item.font)}
              fontSize={(item.size * W) / 1000}
              fontStyle={fontStyle(item)}
              fill={item.color}
              align={item.align}
              lineHeight={1.25}
              {...effectProps(item, (item.size * W) / 1000)}
              wrap="word"
              // Resize the wrap width, not the glyphs, while a side handle is dragged.
              onTransform={(e) => {
                const node = e.target;
                node.setAttrs({ width: Math.max(20, node.width() * node.scaleX()), scaleX: 1, scaleY: 1 });
              }}
              onDblClick={() => onEditText?.(item.id)}
              onDblTap={() => onEditText?.(item.id)}
            />
          );
        })}
        {interactive && (
          <Transformer
            ref={transformer}
            keepRatio={selected?.type === 'photo'}
            resizeEnabled={!many}
            enabledAnchors={selected?.type === 'text'
              ? ['middle-left', 'middle-right']
              : ['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            rotationSnaps={[0, 90, 180, 270]}
            rotateAnchorCursor={ROTATE_CURSOR}
            anchorSize={16}
            anchorCornerRadius={8}
            borderStroke="#a65a28"
            anchorStroke="#a65a28"
            boundBoxFunc={(oldBox, newBox) => (newBox.width < 12 || newBox.height < 12 ? oldBox : newBox)}
            // Keep the handle's cursor (resize or rotate) for the whole gesture, even off the handle.
            onTransformStart={() => {
              const anchor = transformer.current?.getActiveAnchor?.();
              const el = stage.current?.container?.();
              cursorLock.current = anchor === 'rotater' ? ROTATE_CURSOR : el?.style.cursor || 'move';
              setCursor('');
            }}
            onTransform={() => setCursor('')}
            onTransformEnd={() => {
              cursorLock.current = null;
              setCursor('move');
            }}
          />
        )}
      </Layer>
      <Layer listening={false}>
        {drawing && <Shape sceneFunc={(context) => native(context).drawImage(drawing, 0, 0, W, H)} />}
        {selectionBox && <Rect {...selectionBox} stroke={SELECT_COLOR} strokeWidth={1} dash={[5, 4]} />}
        {box && <Rect {...boxOf(box)} stroke={SELECT_COLOR} strokeWidth={1} dash={[5, 4]} fill="rgba(166, 90, 40, 0.08)" />}
        {snapped?.x != null && <Line points={[snapped.x, 0, snapped.x, H]} stroke={SNAP_COLOR} strokeWidth={1} dash={[4, 4]} />}
        {snapped?.y != null && <Line points={[0, snapped.y, W, snapped.y]} stroke={SNAP_COLOR} strokeWidth={1} dash={[4, 4]} />}
        {numbering?.enabled && <Shape sceneFunc={(context) => drawPageNumber(native(context), numbering, index, page.background, W, H)} />}
      </Layer>
    </Stage>
  );
}
