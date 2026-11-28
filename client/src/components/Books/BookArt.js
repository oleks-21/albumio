import BrokenImageOutlinedIcon from '@mui/icons-material/BrokenImageOutlined';
import { thumbUrl } from '../Album/PhotoCard';
import { fontStack } from './pageLayout';

/** CSS for a stored text style. Sizes are points on a 1000-unit-wide page, so they scale with the container. */
export const textStyle = (t) => ({
  fontFamily: fontStack(t.font),
  fontSize: `${t.size * 0.1}cqw`,
  color: t.color,
  fontWeight: t.bold ? 700 : 400,
  fontStyle: t.italic ? 'italic' : 'normal',
  textAlign: t.align,
});

/** A book's front cover: its color with the styled title. */
export function BookCover({ book, className = '' }) {
  return (
    <span className={`book-cover ${className}`} style={{ backgroundColor: book.coverColor }}>
      <span className="book-cover__title" style={textStyle(book.title)}>{book.title.text}</span>
    </span>
  );
}

/**
 * One page drawn in the DOM, following the geometry rules in pageLayout.js
 * (the editor draws the same page on a canvas). `photos` maps library photo
 * names to URLs.
 */
export function PageView({ page, photos, label }) {
  return (
    <div className="book-page" style={{ backgroundColor: page.background }} role="img" aria-label={label}>
      {page.items.map((item) => {
        const box = {
          left: `${item.x * 100}%`,
          top: `${item.y * 100}%`,
          width: `${item.w * 100}%`,
          transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
        };
        if (item.type === 'text') {
          return <span key={item.id} className="book-page__note" style={{ ...box, ...textStyle(item) }}>{item.text}</span>;
        }
        const url = photos.get(item.photo);
        return (
          <span key={item.id} className="book-page__photo" style={{ ...box, height: `${item.h * 100}%` }}>
            {url
              ? <img src={thumbUrl(url)} alt="" loading="lazy" />
              : <span className="book-page__missing"><BrokenImageOutlinedIcon fontSize="small" />Photo removed</span>}
          </span>
        );
      })}
    </div>
  );
}
