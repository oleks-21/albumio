import { useEffect, useRef, useState } from 'react';
import { Stage, Layer, Rect, Group, Image as KImage, Text, Transformer } from 'react-konva';
import { thumbUrl } from '../Album/PhotoCard';
import { PAGE_RATIO, coverCrop, fontStack } from './pageLayout';

/** Load an image for canvas use. CORS-enabled, so the canvas can later become a texture. */
function useCanvasImage(url) {
  const [state, setState] = useState({ image: null, failed: false });
  useEffect(() => {
    if (!url) {
      setState({ image: null, failed: true });
      return undefined;
    }
    let live = true;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => live && setState({ image: img, failed: false });
    img.onerror = () => live && setState({ image: null, failed: true });
    img.src = thumbUrl(url);
    return () => { live = false; };
  }, [url]);
  return state;
}

function PhotoItem({ item, url, W, H, common }) {
  const { image, failed } = useCanvasImage(url);
  const w = item.w * W;
  const h = item.h * H;
  return (
    <Group {...common}>
      {image
        ? <KImage image={image} width={w} height={h} crop={coverCrop(image.naturalWidth, image.naturalHeight, w, h)} />
        : <Rect width={w} height={h} fill="#efe4d3" />}
      {failed && (
        <Text text="Photo removed" width={w} height={h} align="center" verticalAlign="middle" fontSize={Math.max(10, W * 0.025)} fill="#5e5848" listening={false} />
      )}
    </Group>
  );
}

const fontStyle = (t) => [t.italic && 'italic', t.bold && 'bold'].filter(Boolean).join(' ') || 'normal';

/**
 * A page drawn on a canvas with Konva, following pageLayout.js. Read-only by
 * default; with `editable`, items can be selected, dragged, scaled and
 * rotated, and changes come back as fractions of the page through `onChange`.
 */
export default function KonvaPage({
  page, width, photos, editable = false, selectedId = null,
  onSelect, onChange, onEditText, onPageDoubleTap, stageRef,
}) {
  const W = width;
  const H = width * PAGE_RATIO;
  const transformer = useRef(null);
  const localStage = useRef(null);
  const stage = stageRef || localStage;
  const selected = page.items.find((i) => i.id === selectedId);

  useEffect(() => {
    const tr = transformer.current;
    if (!tr?.nodes) return;
    const node = selectedId ? stage.current?.findOne(`#${selectedId}`) : null;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedId, page.items, stage]);

  const isPaper = (e) => e.target === e.target.getStage() || e.target.name() === 'paper';

  const pageTap = (e) => {
    if (editable && isPaper(e)) onSelect?.(null);
  };
  const pageDoubleTap = (e) => {
    if (!editable || !isPaper(e)) return;
    const pos = e.target.getStage().getPointerPosition();
    const box = e.target.getStage().container().getBoundingClientRect();
    onPageDoubleTap?.({ x: pos.x / W, y: pos.y / H, top: box.top + pos.y, left: box.left + pos.x });
  };

  return (
    <Stage
      ref={stage}
      width={W}
      height={H}
      onMouseDown={pageTap}
      onTouchStart={pageTap}
      onDblClick={pageDoubleTap}
      onDblTap={pageDoubleTap}
    >
      <Layer>
        <Rect name="paper" width={W} height={H} fill={page.background} />
        {page.items.map((item) => {
          const common = {
            id: item.id,
            x: item.x * W,
            y: item.y * H,
            rotation: item.rotation,
            draggable: editable,
            listening: editable,
            onMouseDown: () => onSelect?.(item.id),
            onTouchStart: () => onSelect?.(item.id),
            onDragEnd: (e) => onChange?.(item.id, { x: e.target.x() / W, y: e.target.y() / H }),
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
        {editable && (
          <Transformer
            ref={transformer}
            keepRatio={selected?.type === 'photo'}
            enabledAnchors={selected?.type === 'text'
              ? ['middle-left', 'middle-right']
              : ['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            rotationSnaps={[0, 90, 180, 270]}
            anchorSize={16}
            anchorCornerRadius={8}
            borderStroke="#a65a28"
            anchorStroke="#a65a28"
            boundBoxFunc={(oldBox, newBox) => (newBox.width < 12 || newBox.height < 12 ? oldBox : newBox)}
          />
        )}
      </Layer>
    </Stage>
  );
}
