import { createTheme } from '@mui/material/styles';

/*
 * "Grove" palette, a cozy reading-room feel: burnt-sienna ink and actions on
 * cream paper by day; a warm near-black study with cream type and
 * warm amber actions by night. Apricot/amber is the shared "highlighter" for active
 * states, and warm sand fills feature tiles.
 *
 * The raw values live in `palettes` (MUI needs real colors to derive hover and
 * contrast shades) and are mirrored as CSS custom properties in index.css,
 * switched by the `data-theme` attribute on <html>. Components use `tokens`,
 * which are references to those variables, so every `sx` and stylesheet color
 * follows the active scheme without re-rendering.
 */
export const palettes = {
  light: {
    page: '#FAF1E6',
    surface: '#FFFBF5',
    surfaceSubtle: '#F4E5D3',
    text: '#1F1D16',
    textSecondary: '#5E5848',
    accent: '#A65A28',
    accentHover: '#8A4820',
    onAccent: '#FBF6EA',
    highlight: '#F9DEC0',
    onHighlight: '#1F1D16',
    sand: '#F3DABD',
    onSand: '#2A2216',
    sky: '#F6E3CE',
    skySoft: '#FBF1E6',
    selected: '#F7E4CE',
    border: '#EBD9C4',
    destructive: '#B42318',
    warn: '#8A5A00',
  },
  dark: {
    page: '#15130F',
    surface: '#1D1B16',
    surfaceSubtle: '#27241D',
    text: '#F1EBDD',
    textSecondary: '#ADA592',
    accent: '#F0C08E',
    accentHover: '#F5D2AE',
    onAccent: '#24170B',
    highlight: '#F0C08E',
    onHighlight: '#24170B',
    sand: '#E3CBA8',
    onSand: '#1F1A10',
    sky: '#3D2E1F',
    skySoft: '#1A1812',
    selected: '#43301F',
    border: '#342F26',
    destructive: '#FF8A80',
    warn: '#F2C46B',
  },
  // Full-image surfaces (viewer, slideshow) are dark in both schemes.
  viewer: {
    bg: '#12110D',
    surface: '#1D1B16',
    text: '#F1EBDD',
    textSecondary: '#ADA592',
    accent: '#F0C08E',
    accentHover: '#F5D2AE',
  },
};

const v = (name) => `var(--color-${name})`;

/** Scheme-aware color references for `sx` props and inline styles. */
export const tokens = {
  page: v('page'),
  surface: v('surface'),
  surfaceSubtle: v('surface-subtle'),
  text: v('text'),
  textSecondary: v('text-secondary'),
  accent: v('accent'),
  accentHover: v('accent-hover'),
  onAccent: v('on-accent'),
  highlight: v('highlight'),
  onHighlight: v('on-highlight'),
  sand: v('sand'),
  onSand: v('on-sand'),
  sky: v('sky'),
  skySoft: v('sky-soft'),
  selected: v('selected'),
  border: v('border'),
  destructive: v('destructive'),
  warn: v('warn'),
  headerBg: v('header-bg'),
  bandStart: v('band-start'),
  bandEnd: v('band-end'),
  viewerBg: v('viewer-bg'),
  viewerSurface: v('viewer-surface'),
  viewerText: v('viewer-text'),
  viewerTextSecondary: v('viewer-text-secondary'),
};

export const radius = { control: 10, card: 18, dialog: 24, pill: 999 };

export const fonts = {
  sans: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  serif: '"Fraunces", Georgia, "Times New Roman", serif',
};

// Fixed header height per breakpoint; the spacer in App.js uses the same values.
export const HEADER_HEIGHT = { xs: 64, md: 72 };

const PHONE = '@media (max-width: 599.95px)';

const focusRing = (color) => ({ outline: `2px solid ${color}`, outlineOffset: 2 });

const typography = {
  fontFamily: fonts.sans,
  body1: { fontSize: '1rem', lineHeight: 1.55 },
  body2: { fontSize: '0.875rem', lineHeight: 1.5 },
  h1: { fontFamily: fonts.serif, fontWeight: 400, fontSize: '3.5rem', lineHeight: 1.05, letterSpacing: '-0.02em' },
  h2: { fontFamily: fonts.serif, fontWeight: 400, fontSize: '2.5rem', lineHeight: 1.1, letterSpacing: '-0.015em' },
  h3: { fontWeight: 600, fontSize: '1.5rem', lineHeight: 1.3, letterSpacing: '-0.01em' },
  h4: { fontWeight: 600, fontSize: '1.375rem', lineHeight: 1.3, letterSpacing: '-0.01em' },
  h5: { fontWeight: 600, fontSize: '1.125rem', lineHeight: 1.4 },
  h6: { fontWeight: 600, fontSize: '1rem', lineHeight: 1.4 },
  button: { fontWeight: 600, fontSize: '0.9375rem', letterSpacing: 0, textTransform: 'none' },
  caption: { fontSize: '0.875rem' },
};

const componentsFor = (ring) => ({
  MuiButton: {
    defaultProps: { disableElevation: true },
    styleOverrides: {
      root: {
        borderRadius: radius.pill,
        padding: '8px 18px',
        minHeight: 40,
        '&.Mui-focusVisible': ring,
      },
      sizeLarge: { padding: '11px 26px', minHeight: 48, fontSize: '1rem' },
      sizeSmall: { minHeight: 32 },
    },
  },
  MuiIconButton: {
    styleOverrides: { root: { '&.Mui-focusVisible': ring } },
  },
  MuiDialog: {
    styleOverrides: {
      paper: {
        borderRadius: radius.dialog,
        '&.MuiDialog-paperFullScreen': { borderRadius: 0 },
        // Phones: every dialog fills the screen, except short confirms that opt out with the `dialog-compact` paper class.
        [PHONE]: {
          '&:not(.dialog-compact)': { margin: 0, width: '100%', maxWidth: '100%', height: '100%', maxHeight: 'none', borderRadius: 0 },
        },
      },
    },
  },
  MuiDialogActions: {
    styleOverrides: {
      root: { [PHONE]: { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' } },
    },
  },
  MuiChip: {
    styleOverrides: { root: { fontWeight: 500, borderRadius: radius.pill } },
  },
  MuiMenu: {
    styleOverrides: { paper: { borderRadius: 14 } },
  },
  MuiTooltip: {
    styleOverrides: { tooltip: { fontSize: '0.8125rem' } },
  },
  MuiPaper: {
    styleOverrides: { root: { backgroundImage: 'none' } },
  },
});

const muiPalette = (p) => ({
  primary: { main: p.accent, dark: p.accentHover, contrastText: p.onAccent },
  secondary: { main: p.text },
  error: { main: p.destructive },
  background: { default: p.page, paper: p.surface },
  text: { primary: p.text, secondary: p.textSecondary },
  divider: p.border,
});

const appComponents = componentsFor(focusRing(tokens.accent));

const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'data-theme' },
  colorSchemes: {
    light: { palette: muiPalette(palettes.light) },
    dark: { palette: muiPalette(palettes.dark) },
  },
  shape: { borderRadius: radius.control },
  typography,
  components: {
    ...appComponents,
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: tokens.page, color: tokens.text },
      },
    },
    MuiButton: {
      ...appComponents.MuiButton,
      styleOverrides: {
        ...appComponents.MuiButton.styleOverrides,
        outlined: {
          borderColor: tokens.border,
          color: tokens.text,
          backgroundColor: tokens.surface,
          '&:hover': { borderColor: tokens.text, backgroundColor: tokens.surface },
        },
        containedPrimary: {
          '&:hover': { backgroundColor: tokens.accentHover },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: tokens.surface,
          borderRadius: radius.control,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: tokens.border },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: tokens.textSecondary },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: tokens.accent, borderWidth: 2 },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: { root: { color: tokens.textSecondary } },
    },
    MuiAppBar: {
      styleOverrides: { root: { backgroundImage: 'none' } },
    },
    // Dialogs are cards pulled from the catalog: grainy card stock with a punched hole (not the dark viewer).
    MuiDialog: {
      styleOverrides: {
        paper: {
          ...appComponents.MuiDialog.styleOverrides.paper,
          backgroundImage: 'var(--paper-grain)',
          border: `1px solid ${tokens.border}`,
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 9,
            left: '50%',
            width: 10,
            height: 10,
            marginLeft: -5,
            borderRadius: '50%',
            background: tokens.page,
            boxShadow: 'inset 0 1px 2px rgba(var(--shadow-rgb), 0.3)',
            pointerEvents: 'none',
          },
        },
      },
    },
  },
});

/** Dark theme for full-image surfaces: preview, slideshow (same in both schemes). */
export const viewerTheme = createTheme({
  shape: { borderRadius: radius.control },
  typography,
  palette: {
    mode: 'dark',
    primary: { main: palettes.viewer.accent, dark: palettes.viewer.accentHover, contrastText: palettes.viewer.bg },
    error: { main: '#F97066' },
    background: { default: palettes.viewer.bg, paper: palettes.viewer.surface },
    text: { primary: palettes.viewer.text, secondary: palettes.viewer.textSecondary },
    divider: 'rgba(241, 235, 221, 0.14)',
  },
  components: componentsFor(focusRing(palettes.viewer.text)),
});

export default theme;
