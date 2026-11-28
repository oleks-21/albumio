import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { thumbUrl } from '../Album/PhotoCard';

/** Choose one library photo to place on a page. */
export default function PhotoPicker({ open, images, onPick, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth aria-labelledby="photo-picker-title">
      <DialogTitle id="photo-picker-title">Add a photo</DialogTitle>
      <DialogContent>
        {images.length === 0 ? (
          <Typography color="text.secondary">Your library has no photos yet. Upload some in My library first.</Typography>
        ) : (
          <ul className="photo-picker">
            {images.map((photo) => (
              <li key={photo.name}>
                <button type="button" className="photo-picker__item" onClick={() => onPick(photo)} aria-label={photo.name}>
                  <img src={thumbUrl(photo.url)} alt="" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Cancel</Button></DialogActions>
    </Dialog>
  );
}
