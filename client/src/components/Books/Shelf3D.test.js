import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import App from '../../App';
import store, { login, logout } from '../../store/store';

// Pretend the browser has WebGL, and stand in for the three.js scene (jsdom
// can't draw it) with buttons that call its `onOpen` like a click would.
jest.mock('./webgl', () => ({ hasWebGL: () => true, prefersReducedMotion: () => false }));
jest.mock('./ShelfScene', () => ({ __esModule: true, default: ({ books, onOpen, onPick }) => (
  <div data-testid="shelf-scene" aria-hidden="true">
    {books.map((b) => <button key={b.id} type="button" onClick={() => { onPick(b.id); onOpen(b.id); }}>{`3D ${b.title.text}`}</button>)}
  </div>
) }));

jest.mock('./BookScene', () => ({ __esModule: true, default: ({ turned, zoom, onStep }) => (
  <div data-testid="book-scene" aria-hidden="true" data-turned={turned} data-zoom={zoom}>
    <button type="button" onClick={() => onStep(1)}>tap right</button>
    <button type="button" onClick={() => onStep(-1)}>tap left</button>
  </div>
) }));

const json = (body, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, headers: new Headers(), json: () => Promise.resolve(body) });
const title = (text) => ({ text, font: 'Fraunces', size: 120, color: '#fbf6ee', bold: false, italic: false, align: 'center' });
const book = (id, text, pages = 1) => ({
  id, title: title(text), coverColor: '#8a4b2d', order: 0, createdAt: 1, updatedAt: 1, version: 1, pageCount: pages,
  pages: Array.from({ length: pages }, (_, i) => ({ id: `${id}p${i}`, background: '#fbf6ee', items: [] })),
});

beforeAll(() => {
  // eslint-disable-next-line no-undef
  if (!global.Headers) global.Headers = class { get() { return null; } };
  // jsdom has no 2D canvas; pages draw nothing here (drawPage has its own tests).
  HTMLCanvasElement.prototype.getContext = () => null;
});

beforeEach(() => {
  store.dispatch(login({ email: 'bea@example.com', token: 'albh_payload.signature', expiresAt: Date.now() + 3600000 }));
  const books = [book('book1234', 'Summer', 3), book('book5678', 'Winter')];
  global.fetch = jest.fn((url, init) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/features') return json({ books: true });
    if (pathname === '/api/books/order') return json({ books: JSON.parse(init.body).ids.map((id) => books.find((b) => b.id === id)) });
    if (pathname === '/api/books') return json({ books });
    if (pathname === '/api/books/book1234') return json({ book: books[0] });
    if (pathname === '/api/my-images') return json([]);
    return json({ name: 'Bea' });
  });
});

afterEach(() => {
  localStorage.removeItem('albumio.shelfSort');
  store.dispatch(logout());
  jest.restoreAllMocks();
});

const renderShelf = () => render(
  <Provider store={store}>
    <MemoryRouter initialEntries={['/shelf']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>
  </Provider>
);

test('shows the 3D shelf with the same books as accessible links', async () => {
  renderShelf();
  expect(await screen.findByTestId('shelf-scene')).toHaveAttribute('aria-hidden', 'true');
  const list = screen.getByRole('list', { name: 'Your books' });
  expect(within(list).getByRole('link', { name: 'Summer, 3 pages' })).toHaveAttribute('href', '/shelf/book1234');
  expect(within(list).getByRole('link', { name: 'Winter, 1 page' })).toBeInTheDocument();
});

test('picking a book in the scene opens it', async () => {
  renderShelf();
  fireEvent.click(await screen.findByRole('button', { name: '3D Summer', hidden: true }));
  expect(await screen.findByText('Front cover')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Summer' })).toBeInTheDocument();
});

test('the open book is drawn in 3D and taps, buttons and keys move through it', async () => {
  renderShelf();
  fireEvent.click(await screen.findByRole('link', { name: 'Summer, 3 pages' }));
  const scene = await screen.findByTestId('book-scene');
  expect(screen.queryByRole('img', { name: /Page 1 of 3/ })).not.toBeInTheDocument();

  // It starts closed; each tap turns one sheet, whichever page was last looked at.
  expect(screen.getByText('Front cover')).toBeInTheDocument();
  expect(scene).toHaveAttribute('data-turned', '0');
  fireEvent.click(within(scene).getByRole('button', { name: 'tap right', hidden: true }));
  expect(screen.getByText('Inside cover and page 1 of 3')).toBeInTheDocument();
  expect(scene).toHaveAttribute('data-turned', '1');
  fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));
  expect(screen.getByText('Pages 2 and 3 of 3')).toBeInTheDocument();
  // The last spread is as far as it goes.
  fireEvent.click(within(scene).getByRole('button', { name: 'tap right', hidden: true }));
  expect(scene).toHaveAttribute('data-turned', '2');
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  fireEvent.click(within(scene).getByRole('button', { name: 'tap left', hidden: true }));
  expect(screen.getByText('Front cover')).toBeInTheDocument();
});

test('zooms the open book in and out', async () => {
  renderShelf();
  fireEvent.click(await screen.findByRole('link', { name: 'Summer, 3 pages' }));
  const scene = await screen.findByTestId('book-scene');
  expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(scene).toHaveAttribute('data-zoom', '2.25');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(scene).toHaveAttribute('data-zoom', '3');
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(scene).toHaveAttribute('data-zoom', '2');
});

test('while the picked book loads, its title and cover show, from one request', async () => {
  renderShelf();
  const shelfFetch = global.fetch;
  let finish;
  global.fetch = jest.fn((url) => (new URL(url).pathname === '/api/books/book1234'
    ? new Promise((resolve) => { finish = () => resolve(shelfFetch(url)); })
    : shelfFetch(url)));
  fireEvent.click(await screen.findByRole('button', { name: '3D Summer', hidden: true }));
  const loading = await screen.findByLabelText('Loading book');
  // The heading, and the title on the cover.
  expect(within(loading).getByRole('heading', { name: 'Summer' })).toBeInTheDocument();
  expect(within(loading).getAllByText('Summer')).toHaveLength(2);
  finish();
  expect(await screen.findByText('Front cover')).toBeInTheDocument();
  // The request made on the click is the one the reader used.
  expect(global.fetch.mock.calls.filter(([url]) => new URL(url).pathname === '/api/books/book1234')).toHaveLength(1);
});

test('full screen fills the window and leaves with its button or Escape', async () => {
  const requestFullscreen = jest.fn(() => Promise.resolve());
  HTMLElement.prototype.requestFullscreen = requestFullscreen;
  renderShelf();
  fireEvent.click(await screen.findByRole('link', { name: 'Summer, 3 pages' }));
  const scene = await screen.findByTestId('book-scene');
  expect(screen.getAllByRole('button', { name: 'Next pages' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  expect(requestFullscreen).toHaveBeenCalled();
  // Full screen brings its own arrows, which turn the pages.
  const [, fullNext] = screen.getAllByRole('button', { name: 'Next pages' });
  fireEvent.click(fullNext);
  expect(scene).toHaveAttribute('data-turned', '1');
  fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }));
  expect(screen.getAllByRole('button', { name: 'Next pages' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument();
  delete HTMLElement.prototype.requestFullscreen;
});

test('plays the book on the paired screen, following the page turns', async () => {
  localStorage.setItem('albumio.castScreen', 'AbCdEfGhIjKlMnOpQrStUv');
  renderShelf();
  fireEvent.click(await screen.findByRole('link', { name: 'Summer, 3 pages' }));
  await screen.findByTestId('book-scene');
  const casts = () => global.fetch.mock.calls
    // POSTs only: the top bar also checks (GET) that the screen is still paired.
    .filter(([url, init]) => new URL(url).pathname === '/api/cast/AbCdEfGhIjKlMnOpQrStUv' && init?.method === 'POST')
    .map(([, init]) => ({ body: JSON.parse(init.body), auth: init.headers?.Authorization }));

  fireEvent.click(screen.getByRole('button', { name: 'Play on screen' }));
  await waitFor(() => expect(casts()).toHaveLength(1));
  expect(casts()[0]).toEqual({ body: { book: { id: 'book1234', version: 1, turned: 0, photos: {} } }, auth: 'Bearer albh_payload.signature' });
  fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));
  await waitFor(() => expect(casts().at(-1).body.book.turned).toBe(1));

  fireEvent.click(screen.getByRole('button', { name: 'Stop playing on screen' }));
  await waitFor(() => expect(casts().at(-1).body).toEqual({ photo: null }));
  localStorage.removeItem('albumio.castScreen');
});

test('without a paired screen, it explains how to connect one', async () => {
  renderShelf();
  fireEvent.click(await screen.findByRole('link', { name: 'Summer, 3 pages' }));
  await screen.findByTestId('book-scene');
  fireEvent.click(screen.getByRole('button', { name: 'Play on screen' }));
  expect(screen.getByText(/No screen connected/)).toBeInTheDocument();
});

const shelfOrder = () => within(screen.getByRole('list', { name: 'Your books' })).getAllByRole('link').map((a) => a.getAttribute('aria-label'));

test('searches the shelf by title', async () => {
  renderShelf();
  await screen.findByTestId('shelf-scene');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search books by title' }), { target: { value: 'wint' } });
  expect(shelfOrder()).toEqual(['Winter, 1 page']);
  expect(screen.queryByRole('button', { name: '3D Summer', hidden: true })).not.toBeInTheDocument();
  expect(screen.getByText('Clear the search to rearrange books.')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search books by title' }), { target: { value: 'autumn' } });
  expect(screen.getByText('No books match “autumn”.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show all books' }));
  expect(shelfOrder()).toHaveLength(2);
});

test('sorts the shelf, remembers the choice, and only rearranges in your own order', async () => {
  renderShelf();
  await screen.findByTestId('shelf-scene');
  expect(shelfOrder()).toEqual(['Summer, 3 pages', 'Winter, 1 page']);
  // Each book says when it was made.
  expect(screen.getByRole('link', { name: 'Summer, 3 pages' })).toHaveAccessibleDescription(/^Made /);

  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sort books' }));
  fireEvent.click(screen.getByRole('option', { name: 'Recently edited' }));
  expect(localStorage.getItem('albumio.shelfSort')).toBe('edited');
  expect(screen.queryByRole('button', { name: /Move “Summer”/ })).not.toBeInTheDocument();
  expect(screen.getByText('Choose “Your order” to rearrange books.')).toBeInTheDocument();

  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sort books' }));
  fireEvent.click(screen.getByRole('option', { name: 'Your order' }));
  expect(screen.getByRole('button', { name: 'Move “Summer” earlier' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Move “Summer” later' }));
  expect(shelfOrder()).toEqual(['Winter, 1 page', 'Summer, 3 pages']);
  const put = global.fetch.mock.calls.find(([url]) => new URL(url).pathname === '/api/books/order');
  expect(put[1].method).toBe('PUT');
  expect(JSON.parse(put[1].body)).toEqual({ ids: ['book5678', 'book1234'] });
});

test('a move the server refuses puts the shelf back and says why', async () => {
  renderShelf();
  await screen.findByTestId('shelf-scene');
  const shelfFetch = global.fetch;
  global.fetch = jest.fn((url, init) => (new URL(url).pathname === '/api/books/order'
    ? json({ error: { code: 'shelf_changed', message: 'Your shelf changed in another tab. Reload to continue.' } }, 409)
    : shelfFetch(url, init)));
  fireEvent.click(screen.getByRole('button', { name: 'Move “Winter” earlier' }));
  expect(await screen.findByText('Your shelf changed in another tab. Reload to continue.')).toBeInTheDocument();
  expect(shelfOrder()).toEqual(['Summer, 3 pages', 'Winter, 1 page']);
});
