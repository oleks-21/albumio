import { useDispatch } from 'react-redux';
import Button from '@mui/material/Button';
import { logout } from '../../store/store';
import Bookplate from '../common/Bookplate';

/**
 * Shown to a signed-in host whose browser has no event-album token yet (it
 * signed in before event albums existed) or whose token has expired. Logging
 * in again issues a new one; the personal library doesn't need it.
 */
export default function HostSignInPrompt({ onOpenAuth, feature = 'event albums' }) {
  const dispatch = useDispatch();
  return (
    <Bookplate
      className="event-message"
      title={`Log in again to use ${feature}`}
      headingComponent="h1"
      action={(
        <Button
          variant="contained"
          onClick={() => {
            dispatch(logout());
            onOpenAuth?.('login');
          }}
        >
          Log in again
        </Button>
      )}
    >
      For your security, {feature} need a fresh sign-in. Your photo library isn’t affected.
    </Bookplate>
  );
}
