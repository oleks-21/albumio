import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';

/**
 * The app's one toast. Successes land as an inked library stamp; warnings and
 * errors stay a plain Alert so they read as problems, not decoration.
 * `toast` is `{ message, severity }` or null.
 */
export default function StampToast({ toast, onClose, autoHideDuration = 5000 }) {
  const stamped = toast && (toast.severity || 'success') === 'success';
  return (
    <Snackbar
      open={Boolean(toast)}
      autoHideDuration={autoHideDuration}
      onClose={(_, reason) => reason !== 'clickaway' && onClose()}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ bottom: { xs: 'calc(var(--bottom-nav-height) + 16px)', sm: 24 } }}
    >
      {!toast ? <span /> : stamped ? (
        <div className="stamp-toast" role="status">
          <span className="stamp-toast__ink">{toast.message}</span>
        </div>
      ) : (
        <Alert severity={toast.severity} variant="filled" onClose={onClose}>{toast.message}</Alert>
      )}
    </Snackbar>
  );
}
