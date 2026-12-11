import { API_BASE } from '../../api';
import { useEffect, useState } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuIcon from '@mui/icons-material/Menu';
import CloseIcon from '@mui/icons-material/Close';
import Drawer from '@mui/material/Drawer';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Divider from '@mui/material/Divider';
import Avatar from '@mui/material/Avatar';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import LogoutIcon from '@mui/icons-material/Logout';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CastIcon from '@mui/icons-material/Cast';
import CastConnectedIcon from '@mui/icons-material/CastConnected';
import { disconnectScreens, forgetScreen, isStillPaired, pairedScreen, useCastConnection } from '../Cast/cast';
import Tooltip from '@mui/material/Tooltip';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../../store/store';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined';
import CelebrationOutlinedIcon from '@mui/icons-material/CelebrationOutlined';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import { tokens, HEADER_HEIGHT } from '../../theme';
import './TopBar.css';
import BrandMark from '../common/BrandMark';
import ColorModeToggle from '../common/ColorModeToggle';

const LIBRARY_PATH = '/album_display';
const EVENTS_PATH = '/events';
const SHELF_PATH = '/shelf';
const MAP_PATH = '/map';

// The current page gets a cloth ribbon bookmark hanging from the header's top edge.
const navLinkSx = (active) => ({
  position: 'relative',
  color: active ? tokens.text : tokens.textSecondary,
  fontWeight: active ? 600 : 500,
  px: 1.75,
  minHeight: 40,
  '&:hover': { color: tokens.text, backgroundColor: tokens.surfaceSubtle },
});

// Phones get a shorter header call-to-action so the menu button never gets pushed off-screen.
const ctaSx = { whiteSpace: 'nowrap', flexShrink: 0, px: { xs: 2, sm: 2.25 } };
const wideLabel = { display: { xs: 'none', sm: 'inline' } };
const narrowLabel = { display: { xs: 'inline', sm: 'none' } };

export default function TopBar({ onOpenAuth }) {
  const email = useSelector(state => state.user.email);
  const isLoggedIn = useSelector(state => state.user.isLoggedIn);
  const eventAlbums = useSelector(state => state.user.features.eventAlbums);
  const books = useSelector(state => state.user.features.books);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const cast = useCastConnection(); // { role: 'phone' | 'display', code } while connected

  // The phone learns about a disconnect made on the display when it next changes page.
  useEffect(() => {
    if (cast?.role !== 'phone') return undefined;
    let alive = true;
    isStillPaired(cast.code).then((paired) => {
      if (alive && !paired && pairedScreen() === cast.code) forgetScreen();
    }, () => {}); // offline: keep the pairing
    return () => { alive = false; };
  }, [cast?.role, cast?.code, location.pathname]);
  const [name, setName] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState(null);

  useEffect(() => {
    const fetchName = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/user-name?email=${encodeURIComponent(email)}`);
        const data = await response.json();
        setName(response.ok && data.name ? data.name : email);
      } catch (err) {
        setName(email);
      }
    };

    if (isLoggedIn && email) {
      fetchName();
    }
  }, [isLoggedIn, email]);

  const displayName = name || email;
  const onLibrary = location.pathname === LIBRARY_PATH;
  const onEvents = location.pathname.startsWith(EVENTS_PATH);
  const onShelf = location.pathname.startsWith(SHELF_PATH);
  const onMap = location.pathname.startsWith(MAP_PATH);
  // Workspace pages use the full window width; marketing pages are centered.
  const wide = onLibrary || onEvents || onShelf || onMap || location.pathname === '/edit';
  // Guests arriving from an invitation see no account or library navigation.
  const guestChrome = !isLoggedIn && (location.pathname === '/join' || onEvents);

  const handleLogout = () => {
    setAccountAnchor(null);
    setDrawerOpen(false);
    dispatch(logout());
    navigate('/');
  };

  // Close any open menu before showing the auth dialog so it never sits on top.
  const openAuth = (mode) => {
    setAccountAnchor(null);
    setDrawerOpen(false);
    onOpenAuth?.(mode);
  };

  const links = guestChrome ? [] : isLoggedIn
    ? [
        { label: 'Home', to: '/' },
        { label: 'My library', short: 'Library', to: LIBRARY_PATH, icon: PhotoLibraryOutlinedIcon, tab: true },
        ...(eventAlbums ? [{ label: 'Event albums', short: 'Events', to: EVENTS_PATH, icon: CelebrationOutlinedIcon, tab: true }] : []),
        // The stacks: books and where they were made.
        ...(books ? [
          { label: 'Photo books', short: 'Books', to: SHELF_PATH, icon: MenuBookOutlinedIcon, tab: true, stacks: true },
          { label: 'Book map', short: 'Map', to: MAP_PATH, icon: MapOutlinedIcon, tab: true },
        ] : []),
        { label: 'About', to: '/about', stacks: true },
      ]
    : [
        { label: 'How it works', to: { pathname: '/', hash: '#how-it-works' } },
        { label: 'About', to: '/about' },
      ];
  // Signed-in phones get a bottom tab bar instead of hunting through the menu (not in the editor or on a cast screen).
  const tabs = links.filter((link) => link.tab);
  const showTabs = isLoggedIn && tabs.length > 0 && location.pathname !== '/edit' && location.pathname !== '/screen';
  const isActive = (to) => typeof to === 'string' && (location.pathname === to || (to === EVENTS_PATH && onEvents) || (to === SHELF_PATH && onShelf) || (to === MAP_PATH && onMap));

  return (
    <>
      <AppBar
        position="fixed"
        elevation={0}
        color="inherit"
        component="header"
        sx={{
          backgroundColor: 'transparent',
          color: tokens.text,
          height: { xs: HEADER_HEIGHT.xs, md: HEADER_HEIGHT.md },
          px: { xs: 1, sm: 1.5 },
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        {/* A floating capsule inside the fixed header band */}
        <Box
          sx={{
            pointerEvents: 'auto',
            width: '100%',
            maxWidth: wide ? 'none' : 1200 + 2 * 24,
            mx: 'auto',
            pl: { xs: 1.5, md: 2.5 },
            pr: { xs: 0.75, md: 1 },
            height: { xs: HEADER_HEIGHT.xs - 12, md: HEADER_HEIGHT.md - 14 },
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1, sm: 2 },
            borderRadius: 999,
            backgroundColor: tokens.headerBg,
            border: `1px solid ${tokens.border}`,
            boxShadow: '0 6px 24px rgba(var(--shadow-rgb), 0.08)',
          }}
        >
          <Box
            component={RouterLink}
            to="/"
            aria-label="Albumio home"
            sx={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', borderRadius: 1, minHeight: 44 }}
          >
            <BrandMark />
          </Box>

          {/* Desktop page navigation */}
          <Box component="nav" aria-label="Main" sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.5, ml: 2 }}>
            {links.map((link) => [
              link.stacks && <Box key={`${link.label}-rule`} component="span" aria-hidden="true" className="nav-rule" />,
              <Button
                key={link.label}
                component={RouterLink}
                to={link.to}
                aria-current={isActive(link.to) ? 'page' : undefined}
                sx={navLinkSx(isActive(link.to))}
              >
                {isActive(link.to) && <span className="nav-ribbon" aria-hidden="true" />}
                {link.label}
              </Button>,
            ])}
          </Box>

          <Box sx={{ flexGrow: 1 }} />

          {/* Actions */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <ColorModeToggle sx={{ display: guestChrome ? 'inline-flex' : { xs: 'none', md: 'inline-flex' } }} />
            {!guestChrome && (
              <Tooltip title={cast ? 'Disconnect screens' : 'Connect a screen'}>
                {cast ? (
                  <IconButton
                    onClick={disconnectScreens}
                    aria-label="Disconnect screens"
                    sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: tokens.text, width: 44, height: 44 }}
                  >
                    <CastConnectedIcon />
                  </IconButton>
                ) : (
                  <IconButton
                    component={RouterLink}
                    to="/screen"
                    aria-label="Connect a screen"
                    sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: tokens.text, width: 44, height: 44 }}
                  >
                    <CastIcon />
                  </IconButton>
                )}
              </Tooltip>
            )}
            {guestChrome ? null : isLoggedIn ? (
              <>
                {!onLibrary && !onEvents && !onShelf && !onMap && (
                  <Button variant="contained" component={RouterLink} to={LIBRARY_PATH} sx={{ ...ctaSx, display: showTabs ? { xs: 'none', md: 'inline-flex' } : undefined }}>
                    <Box component="span" sx={wideLabel}>Open library</Box>
                    <Box component="span" sx={narrowLabel}>Library</Box>
                  </Button>
                )}
                <Button
                  onClick={(e) => setAccountAnchor(e.currentTarget)}
                  aria-label={`Account menu for ${displayName}`}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(accountAnchor)}
                  sx={{ display: { xs: 'none', md: 'inline-flex' }, color: tokens.text, gap: 1, px: 1, minHeight: 44 }}
                >
                  <Avatar sx={{ width: 32, height: 32, fontSize: 14, fontWeight: 600, bgcolor: tokens.sand, color: tokens.onSand }}>
                    {(displayName || '?').charAt(0).toUpperCase()}
                  </Avatar>
                  <Box component="span" sx={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                    {displayName}
                  </Box>
                  <ExpandMoreIcon fontSize="small" sx={{ color: tokens.textSecondary }} />
                </Button>
              </>
            ) : (
              <>
                <Button
                  onClick={() => openAuth('login')}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: tokens.text, minHeight: 44 }}
                >
                  Log in
                </Button>
                <Button variant="contained" onClick={() => openAuth('register')} sx={ctaSx}>
                  <Box component="span" sx={wideLabel}>Create account</Box>
                  <Box component="span" sx={narrowLabel}>Sign up</Box>
                </Button>
              </>
            )}
            {!guestChrome && (
              <IconButton
                aria-label="Open menu"
                aria-controls={drawerOpen ? 'site-menu' : undefined}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
                sx={{ display: showTabs ? 'none' : { md: 'none' }, color: tokens.text, width: 44, height: 44 }}
              >
                <MenuIcon />
              </IconButton>
            )}
          </Box>
        </Box>
      </AppBar>

      <Menu
        anchorEl={accountAnchor}
        open={Boolean(accountAnchor)}
        onClose={() => setAccountAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, minWidth: 220, border: `1px solid ${tokens.border}`, borderRadius: 2 } } }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography sx={{ fontWeight: 600 }} noWrap>{displayName}</Typography>
          {name && name !== email && (
            <Typography variant="body2" color="text.secondary" noWrap>{email}</Typography>
          )}
        </Box>
        <Divider />
        <MenuItem onClick={handleLogout} sx={{ minHeight: 44 }}>
          <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
          Log out
        </MenuItem>
      </Menu>

      {/* Phone/tablet menu */}
      <Drawer
        id="site-menu"
        anchor={showTabs ? 'bottom' : 'right'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        slotProps={{ paper: { sx: showTabs
          ? { backgroundColor: tokens.page, borderRadius: '20px 20px 0 0', pb: 'env(safe-area-inset-bottom)', maxHeight: '85vh' }
          : { width: 'min(320px, 86vw)', backgroundColor: tokens.page } } }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, height: HEADER_HEIGHT.xs }}>
          <Typography sx={{ fontWeight: 600 }}>{showTabs ? 'Account' : 'Menu'}</Typography>
          <IconButton aria-label="Close menu" onClick={() => setDrawerOpen(false)} sx={{ width: 44, height: 44 }}>
            <CloseIcon />
          </IconButton>
        </Box>
        <Divider />
        <List component="nav" aria-label="Main">
          {links.filter((link) => !(showTabs && link.tab)).map((link) => (
            <ListItemButton
              key={link.label}
              component={RouterLink}
              to={link.to}
              selected={isActive(link.to)}
              aria-current={isActive(link.to) ? 'page' : undefined}
              onClick={() => setDrawerOpen(false)}
              sx={{ minHeight: 48 }}
            >
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
          {cast ? (
            <ListItemButton onClick={() => { disconnectScreens(); setDrawerOpen(false); }} sx={{ minHeight: 48 }}>
              <ListItemText primary="Disconnect screens" />
            </ListItemButton>
          ) : (
            <ListItemButton component={RouterLink} to="/screen" onClick={() => setDrawerOpen(false)} sx={{ minHeight: 48 }}>
              <ListItemText primary="Connect a screen" />
            </ListItemButton>
          )}
        </List>
        <Divider />
        <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <ColorModeToggle variant="button" sx={{ mb: 1 }} />
          {isLoggedIn ? (
            <>
              <Typography variant="body2" color="text.secondary" noWrap>
                Signed in as <strong>{displayName}</strong>
              </Typography>
              <Button variant="outlined" startIcon={<LogoutIcon />} onClick={handleLogout} sx={{ minHeight: 44 }}>
                Log out
              </Button>
            </>
          ) : (
            <>
              <Button variant="contained" onClick={() => openAuth('register')} sx={{ minHeight: 44 }}>
                Create account
              </Button>
              <Button variant="outlined" onClick={() => openAuth('login')} sx={{ minHeight: 44 }}>
                Log in
              </Button>
            </>
          )}
        </Box>
      </Drawer>

      {showTabs && (
        <nav className="tab-bar" aria-label="Sections">
          {tabs.map(({ label, short, to, icon: Icon }) => (
            <RouterLink key={to} to={to} className={`tab-bar__tab${isActive(to) ? ' is-active' : ''}`} aria-current={isActive(to) ? 'page' : undefined} aria-label={label}>
              <Icon aria-hidden="true" />
              <span>{short}</span>
            </RouterLink>
          ))}
          <button
            type="button"
            className="tab-bar__tab"
            onClick={() => setDrawerOpen(true)}
            aria-label="Account and settings"
            aria-controls={drawerOpen ? 'site-menu' : undefined}
            aria-expanded={drawerOpen}
          >
            <PersonOutlineIcon aria-hidden="true" />
            <span>Account</span>
          </button>
        </nav>
      )}
    </>
  );
}
