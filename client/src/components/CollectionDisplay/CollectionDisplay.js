import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import CheckIcon from '@mui/icons-material/Check';
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined';
import { tokens } from '../../theme';

/** Shared look for sidebar rows (collections and saved slideshows): the active one is the card pulled up in the catalog drawer, marked with an ink edge. */
export const rowSx = (active) => ({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 1.25,
  minHeight: 40,
  px: 1.5,
  py: 0.75,
  border: 0,
  borderRadius: '6px',
  backgroundColor: active ? tokens.selected : 'transparent',
  boxShadow: active ? `inset 3px 0 0 ${tokens.accent}` : 'none',
  color: tokens.text,
  font: 'inherit',
  fontSize: '0.9375rem',
  fontWeight: active ? 600 : 500,
  textAlign: 'left',
  cursor: 'pointer',
  transition: 'background-color var(--dur-fast), box-shadow var(--dur-base) var(--ease-paper)',
  '&:hover': { backgroundColor: active ? tokens.selected : tokens.surfaceSubtle },
  '&:focus-visible': { outline: `2px solid ${tokens.accent}`, outlineOffset: 1 },
});

// Catalog numbers in typewriter type.
const countSx = { color: tokens.textSecondary, fontFamily: 'var(--font-mono)', fontSize: '0.8125rem' };

const UNFILED = '';

/**
 * Builds [{ name, count }] from loaded photos, sorted by name. Photos without a
 * collection are grouped under an "Unfiled" row.
 */
export function collectionCounts(images) {
  const counts = new Map();
  images.forEach((img) => counts.set(img.collection || UNFILED, (counts.get(img.collection || UNFILED) || 0) + 1));
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      if (a.name === UNFILED) return 1;
      if (b.name === UNFILED) return -1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    });
}

export const collectionLabel = (name) => (name === UNFILED ? 'Unfiled' : name);

/** Builds [{ name, count }] of every tag on the loaded photos, sorted by name. */
export function tagCounts(images) {
  const counts = new Map();
  images.forEach((img) => img.tags.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

export const headingSx = { fontSize: '0.9375rem', fontWeight: 600, letterSpacing: '0.08em', fontVariant: 'small-caps', textTransform: 'lowercase', color: tokens.textSecondary };

/** A list of checkbox rows with counts, shared by collections and tags. */
function FilterList({ items, selected, onToggle, label = (name) => name }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
      {items.map(({ name, count }) => {
        const checked = selected.includes(name);
        return (
          <li key={name || '__unfiled'}>
            <Box
              component="button"
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() => onToggle(name)}
              sx={{ ...rowSx(checked), width: '100%' }}
            >
              <Box
                component="span"
                aria-hidden
                sx={{
                  width: 18,
                  height: 18,
                  flexShrink: 0,
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: '50%',
                  border: `1.5px solid ${checked ? tokens.accent : tokens.textSecondary}`,
                  backgroundColor: checked ? tokens.accent : 'transparent',
                  color: tokens.onAccent,
                }}
              >
                {checked && <CheckIcon sx={{ fontSize: 14 }} />}
              </Box>
              <Box
                component="span"
                sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontStyle: name ? 'normal' : 'italic' }}
              >
                {label(name)}
              </Box>
              <Box component="span" sx={countSx}>{count}</Box>
            </Box>
          </li>
        );
      })}
    </Box>
  );
}

/**
 * Library filter. Collections are multi-select with OR semantics; tags narrow
 * further, a photo must carry every selected tag. "All photos" clears every
 * filter (collections, tags and an applied saved slideshow).
 */
export default function CollectionDisplay({
  collections, totalCount, selectedCollections, allActive, onToggle, onShowAll, onClear,
  tags = [], selectedTags = [], onToggleTag,
}) {
  return (
    <Box component="section" aria-labelledby="collections-heading">
      <Box
        component="button"
        type="button"
        onClick={onShowAll}
        aria-pressed={allActive}
        sx={{ ...rowSx(allActive), width: '100%', mb: 1.5 }}
      >
        <PhotoLibraryOutlinedIcon fontSize="small" sx={{ color: allActive ? 'inherit' : tokens.textSecondary }} />
        <Box component="span" sx={{ flex: 1 }}>All photos</Box>
        <Box component="span" sx={countSx}>{totalCount}</Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1.5, mb: 0.5, minHeight: 32 }}>
        <Typography id="collections-heading" component="h2" sx={headingSx}>
          Collections
        </Typography>
        {selectedCollections.length + selectedTags.length > 0 && (
          <Button size="small" onClick={onClear} sx={{ minHeight: 32, py: 0, px: 1, mr: -1 }}>
            Clear filters
          </Button>
        )}
      </Box>

      {collections.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 1.5 }}>
          Collections appear here once you add photos.
        </Typography>
      ) : (
        <FilterList items={collections} selected={selectedCollections} onToggle={onToggle} label={collectionLabel} />
      )}

      {tags.length > 0 && (
        <Box component="section" aria-labelledby="tags-heading" sx={{ mt: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', px: 1.5, mb: 0.5, minHeight: 32 }}>
            <Typography id="tags-heading" component="h2" sx={headingSx}>
              Tags
            </Typography>
          </Box>
          <FilterList items={tags} selected={selectedTags} onToggle={onToggleTag} />
        </Box>
      )}
    </Box>
  );
}
