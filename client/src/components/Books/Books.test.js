import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import App from '../../App';
import store, { login, logout } from '../../store/store';
import { titleColorFor } from './bookApi';

// jsdom has no canvas: the editor's Konva page renders nothing, and the
// tests drive it through its toolbar and item list instead.
jest.mock('react-konva', () => {
  const { createElement } = require('react');
  const pass = ({ children }) => children ?? null;
  const none = () => null;
  return {
    Stage: ({ children }) => createElement('div', { 'data-testid': 'konva-stage' }, children),
    Layer: pass, Group: pass, Rect: none, Image: none, Text: none, Shape: none, Line: none, Transformer: none,
  };
});

const HOST_TOKEN = 'albh_payload.signature';

const json = (body, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, headers: new Headers(), json: () => Promise.resolve(body) });
const apiError = (status, code, message) => json({ error: { code, message } }, status);

const title = (text) => ({ text, font: 'Fraunces', size: 120, color: '#fbf6ee', bold: false, italic: false, align: 'center' });
const page = (id, items = []) => ({ id, background: '#fbf6ee', items });
const makeBook = (extra = {}) => {
  const book = { id: 'book1234', title: title('Summer'), coverColor: '#8a4b2d', order: 0, createdAt: 1, updatedAt: 1, version: 1, pages: [page('page0001')], ...extra };
  return { ...book, pageCount: book.pages.length };
};

/** Fake API: `routes` maps "METHOD /path" to handlers; features say books are on. */
function mockApi(routes) {
  const calls = [];
  global.fetch = jest.fn((url, options = {}) => {
    const { pathname } = new URL(url);
    const method = options.method || 'GET';
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    calls.push({ method, pathname, body });
    const key = `${method} ${pathname}`;
    if (routes[key]) return routes[key](body);
    if (key === 'GET /api/features') return json({ eventAlbums: false, books: true });
    if (key === 'GET /api/user-name') return json({ name: 'Bea' });
    if (key === 'GET /api/my-images') return json([{ name: 'lake.jpg', url: 'https://img.test/lake.jpg' }]);
    return apiError(404, 'not_found', 'Not found.');
  });
  return calls;
}

const renderAt = (path) => render(
  <Provider store={store}>
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>
  </Provider>
);

beforeAll(() => {
  // eslint-disable-next-line no-undef
  if (!global.Headers) global.Headers = class { get() { return null; } };
  // jsdom has no 2D canvas; pages draw nothing here (drawPage has its own tests).
  HTMLCanvasElement.prototype.getContext = () => null;
  // Photos "load" as 800×600 so placement uses their shape.
  window.Image = class {
    constructor() { this.naturalWidth = 800; this.naturalHeight = 600; }
    set src(value) { this._src = value; setTimeout(() => this.onload?.(), 0); }
    get src() { return this._src; }
  };
});

const chooseOption = async (scope, label, option) => {
  fireEvent.mouseDown(within(scope).getByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
};

afterEach(() => {
  store.dispatch(logout());
  jest.restoreAllMocks();
});

test('titleColorFor picks readable title text for light and dark covers', () => {
  expect(titleColorFor('#3b2a20')).toBe('#fbf6ee');
  expect(titleColorFor('#e9dcc4')).toBe('#3b2a20');
});

describe('signed-in host', () => {
  beforeEach(() => {
    store.dispatch(login({ email: 'bea@example.com', token: HOST_TOKEN, expiresAt: Date.now() + 3600000 }));
  });

  test('creates a book from an empty shelf and lands in it', async () => {
    let created = null;
    const calls = mockApi({
      'GET /api/books': () => json({ books: [] }),
      'POST /api/books': (body) => { created = makeBook({ title: body.title, coverColor: body.coverColor }); return json({ book: created }, 201); },
      'GET /api/books/book1234': () => json({ book: created }),
    });
    renderAt('/shelf');
    expect(await screen.findByText('Make your first photo book')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New book' }));
    const dialog = await screen.findByRole('dialog', { name: 'New book' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create book' }));
    expect(await within(dialog).findByText('Give the book a title.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Title/), { target: { value: 'Lake days' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Linen' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create book' }));

    expect(await screen.findByRole('heading', { name: 'Lake days' })).toBeInTheDocument();
    // A book opens closed, on its cover.
    expect(screen.getByText('Front cover')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit cover' })).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST' && c.pathname === '/api/books');
    expect(post.body).toMatchObject({ coverColor: '#e9dcc4', title: { text: 'Lake days', color: '#3b2a20' } });
  });

  test('lists books on the shelf with page counts', async () => {
    mockApi({ 'GET /api/books': () => json({ books: [makeBook(), makeBook({ id: 'book5678', title: title('Winter'), pages: [page('p1'), page('p2')] })] }) });
    renderAt('/shelf');
    const shelf = await screen.findByRole('list', { name: 'Your books' });
    expect(within(shelf).getByRole('link', { name: 'Summer, 1 page' })).toHaveAttribute('href', '/shelf/book1234');
    expect(within(shelf).getByRole('link', { name: 'Winter, 2 pages' })).toBeInTheDocument();
  });

  test('pages through a book, adds and deletes pages, and shows photos and notes', async () => {
    const note = { id: 'note0001', type: 'text', text: 'Swim at noon', font: 'Caveat', size: 28, color: '#3b2a20', bold: false, italic: false, align: 'left', x: 0.1, y: 0.7, w: 0.6, rotation: 0 };
    const pic = (id, name) => ({ id, type: 'photo', photo: name, x: 0.1, y: 0.1, w: 0.5, h: 0.3, rotation: 5 });
    let book = makeBook({ pages: [page('page0001', [pic('ph000001', 'lake.jpg'), pic('ph000002', 'gone.jpg'), note])] });
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'POST /api/books/book1234/pages': () => {
        book = { ...book, version: book.version + 1, pages: [...book.pages, page('page0002')], pageCount: 2 };
        return json({ book }, 201);
      },
      'DELETE /api/books/book1234/pages/page0002': () => {
        book = { ...book, version: book.version + 1, pages: book.pages.slice(0, 1), pageCount: 1 };
        return json({ book });
      },
    });
    renderAt('/shelf/book1234');

    fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
    // One turn opens the book on the inside cover and page 1, side by side.
    expect(screen.getByText('Inside cover and page 1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Inside cover' })).toBeInTheDocument();
    const first = screen.getByRole('img', { name: 'Page 1 of 1' });
    // The page is a canvas; screen readers get its contents as a description.
    expect(first).toHaveAccessibleDescription('Photo: lake.jpg. Photo: gone.jpg. Note: Swim at noon');
    expect(screen.getByRole('button', { name: 'Delete page 1' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Add page after 1' }));
    expect(await screen.findByRole('img', { name: 'Page 2 of 2, empty' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ version: 1, after: 'page0001' });

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByRole('img', { name: 'Page 1 of 2' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));

    fireEvent.click(screen.getByRole('button', { name: 'Delete page 2' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete page 2?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete page' }));
    expect(await screen.findByRole('img', { name: 'Page 1 of 1' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE').body).toEqual({ version: 2 });
  });

  test('a change from a stale tab loads the latest book, and trying again works', async () => {
    let book = makeBook();
    let conflicted = false;
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'POST /api/books/book1234/pages': (body) => {
        if (!conflicted) {
          conflicted = true;
          // Another tab added a page meanwhile.
          book = makeBook({ version: 5, pages: [page('page0001'), page('page0009')] });
          return apiError(409, 'version_conflict', 'This book changed in another tab. Reload to continue.');
        }
        book = { ...book, version: 6, pages: [book.pages[0], page('page0002'), book.pages[1]], pageCount: 3 };
        return json({ book }, 201);
      },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add page after 1' }));
    expect(await screen.findByText('This book was changed in another tab, so we loaded the latest version. Try again.')).toBeInTheDocument();
    expect(await screen.findByText('Inside cover and page 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add page after 1' }));
    expect(await screen.findByText('Pages 2 and 3 of 3')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body.version)).toEqual([1, 5]);
  });

  test('edits the cover and deletes the book', async () => {
    let book = makeBook();
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PATCH /api/books/book1234': (body) => { book = { ...book, ...body, version: book.version + 1 }; return json({ book }); },
      'DELETE /api/books/book1234': () => json(null, 204),
      'GET /api/books': () => json({ books: [] }),
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit book' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit book' });
    fireEvent.change(within(dialog).getByLabelText(/Title/), { target: { value: 'Summer 2026' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Summer 2026' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH').body).toMatchObject({ version: 1, title: { text: 'Summer 2026', font: 'Fraunces' } });

    fireEvent.click(screen.getByRole('button', { name: 'Delete book' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete “Summer 2026”?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete book' }));
    expect(await screen.findByText('Make your first photo book')).toBeInTheDocument();
  });

  test('draws on the front cover', async () => {
    const scribble = { type: 'round', color: '#000000', size: 6, opacity: 1, points: [0.1, 0.1, 0.2, 0.2] };
    let book = makeBook({ coverStrokes: [scribble] });
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PATCH /api/books/book1234': (body) => { book = { ...book, ...body, version: book.version + 1 }; return json({ book }); },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Draw on cover' }));
    const editor = await screen.findByRole('dialog', { name: 'Draw on the cover' });
    // Only drawing: no photos, notes or paper on the cover.
    expect(within(editor).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Draw']);
    expect(within(editor).queryByRole('button', { name: 'Add photo' })).not.toBeInTheDocument();
    fireEvent.click(within(editor).getByRole('button', { name: 'Clear drawing' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Draw on the cover' })).not.toBeInTheDocument());
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ version: 1, coverStrokes: [] });
  });

  describe('page editor', () => {
    let book;
    let calls;
    beforeEach(() => {
      book = makeBook();
      calls = mockApi({
        'GET /api/books/book1234': () => json({ book }),
        'PUT /api/books/book1234/pages/page0001': (body) => {
          book = { ...book, version: book.version + 1, pages: [{ id: 'page0001', background: body.background, items: body.items }] };
          return json({ book });
        },
      });
    });

    const openEditor = async () => {
      renderAt('/shelf/book1234');
      fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
      fireEvent.click(screen.getByRole('button', { name: 'Edit page 1' }));
      return screen.findByRole('dialog', { name: 'Edit page 1' });
    };

    test('adds a styled note and saves the page', async () => {
      const editor = await openEditor();
      expect(within(editor).getByRole('button', { name: 'Save' })).toBeDisabled();
      fireEvent.click(within(editor).getByRole('button', { name: 'Add text' }));
      const popup = await screen.findByRole('dialog', { name: 'Add text' });
      fireEvent.click(within(popup).getByRole('button', { name: 'Done' }));
      expect(await within(popup).findByText('Type some text first.')).toBeInTheDocument();

      fireEvent.change(within(popup).getByLabelText('Text'), { target: { value: 'Swim at noon\nthen lunch' } });
      await chooseOption(popup, 'Font', 'Kalam');
      fireEvent.click(within(popup).getByRole('button', { name: 'Bold' }));
      fireEvent.click(within(popup).getByRole('button', { name: 'Align center' }));
      fireEvent.click(within(popup).getByRole('radio', { name: 'Slate' }));
      fireEvent.click(within(popup).getByRole('button', { name: 'Outline' }));
      fireEvent.change(within(popup).getByLabelText('Outline color'), { target: { value: '#ffeedd' } });
      fireEvent.click(within(popup).getByRole('button', { name: 'Done' }));

      // The new note is selected, and the side panel shows the page's layers.
      const item = await within(editor).findByRole('button', { name: 'Note: Swim at noon' });
      expect(item).toHaveAttribute('aria-pressed', 'true');
      expect(within(editor).getByRole('tab', { name: 'Layers (1)' })).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(within(editor).getByRole('button', { name: 'Duplicate' }));
      expect(within(editor).getAllByRole('button', { name: 'Note: Swim at noon' })).toHaveLength(2);
      fireEvent.click(within(editor).getByRole('button', { name: 'Remove from page' }));
      fireEvent.click(within(editor).getByRole('tab', { name: 'Page' }));
      fireEvent.click(within(editor).getByRole('radio', { name: 'White' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit page 1' })).not.toBeInTheDocument());
      const put = calls.find((c) => c.method === 'PUT');
      expect(put.body.version).toBe(1);
      expect(put.body.background).toBe('#ffffff');
      expect(put.body.items).toHaveLength(1);
      expect(put.body.items[0]).toMatchObject({
        type: 'text', text: 'Swim at noon\nthen lunch', font: 'Kalam', bold: true, italic: false, align: 'center', color: '#2f4858', x: 0.1, y: 0.45, rotation: 0,
        effect: 'outline', effectColor: '#ffeedd',
      });
      expect(put.body.items[0].id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
      expect(await screen.findByRole('img', { name: 'Page 1 of 1' })).toHaveAccessibleDescription('Note: Swim at noon\nthen lunch');
    });

    test('places, nudges, restacks and removes photos', async () => {
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('button', { name: 'Add photo' }));
      const picker = await screen.findByRole('dialog', { name: 'Add a photo' });
      fireEvent.click(within(picker).getByRole('button', { name: 'lake.jpg' }));
      const photoItem = await within(editor).findByRole('button', { name: 'Photo: lake.jpg' });
      expect(photoItem).toHaveAttribute('aria-pressed', 'true');

      fireEvent.keyDown(photoItem, { key: 'ArrowRight' });
      fireEvent.keyDown(photoItem, { key: 'ArrowDown', shiftKey: true });

      fireEvent.click(within(editor).getByRole('button', { name: 'Add text' }));
      const popup = await screen.findByRole('dialog', { name: 'Add text' });
      fireEvent.change(within(popup).getByLabelText('Text'), { target: { value: 'Top note' } });
      fireEvent.click(within(popup).getByRole('button', { name: 'Done' }));
      await within(editor).findByRole('button', { name: 'Note: Top note' });

      // The list shows the top of the stack first.
      const order = () => within(editor).getAllByRole('button', { name: /^(Photo|Note):/ }).map((b) => b.textContent);
      expect(order()).toEqual(['Note: Top note', 'Photo: lake.jpg']);
      fireEvent.click(within(editor).getByRole('button', { name: 'Photo: lake.jpg' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Bring forward' }));
      expect(order()).toEqual(['Photo: lake.jpg', 'Note: Top note']);

      fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      // Stacking order: the photo was brought forward, so it's last (on top).
      const [note, photo] = calls.find((c) => c.method === 'PUT').body.items;
      expect(note.text).toBe('Top note');
      const placed = { x: 0.25, y: (1 - (0.5 * 0.75) / 1.414) / 2 };
      expect(photo).toMatchObject({ type: 'photo', photo: 'lake.jpg', w: 0.5, rotation: 0 });
      expect(photo.x).toBeCloseTo(placed.x + 0.01, 3);
      expect(photo.y).toBeCloseTo(placed.y + 0.05, 3);
      expect(photo.h).toBeCloseTo((0.5 * 0.75) / 1.414, 3);
    });

    test('styles the paper, borders a photo, shows guides and opens the drawing tools', async () => {
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('radio', { name: 'Mist' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Lines' }));
      expect(document.querySelector('.guides')).toBeNull();
      fireEvent.click(within(within(editor).getByRole('group', { name: 'Guides' })).getByRole('button', { name: 'Grid' }));
      expect(within(editor).getByRole('button', { name: 'Squares' })).toBeInTheDocument();
      expect(document.querySelectorAll('.guide')).toHaveLength(6);
      expect(within(editor).getByRole('checkbox', { name: 'Snap to guides and items' })).toBeChecked();

      fireEvent.click(within(editor).getByRole('button', { name: 'Add photo' }));
      fireEvent.click(within(await screen.findByRole('dialog', { name: 'Add a photo' })).getByRole('button', { name: 'lake.jpg' }));
      await within(editor).findByRole('button', { name: 'Photo: lake.jpg' });
      const border = within(editor).getByRole('group', { name: 'Photo border' });
      fireEvent.click(within(border).getByRole('button', { name: 'Tape' }));
      expect(within(border).getByRole('button', { name: 'Tape' })).toHaveAttribute('aria-pressed', 'true');

      const draw = within(editor).getByRole('button', { name: 'Draw' });
      fireEvent.click(draw);
      expect(draw).toHaveAttribute('aria-pressed', 'true');
      const tools = within(editor).getByRole('tabpanel', { name: 'Draw' });
      for (const shape of ['Brush', 'Line', 'Arrow', 'Rectangle', 'Ellipse']) expect(within(tools).getByRole('button', { name: shape })).toBeInTheDocument();
      fireEvent.click(within(tools).getByRole('button', { name: 'Rectangle' }));
      expect(within(tools).getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(tools).getByLabelText('Brush color')).toBeInTheDocument();
      expect(within(tools).getByRole('button', { name: 'Eraser' })).toBeInTheDocument();
      expect(within(tools).getByRole('button', { name: 'Dotted' })).toBeInTheDocument();
      expect(within(tools).getByRole('button', { name: 'Undo' })).toBeDisabled();
      // Arranging is paused while drawing.
      expect(within(editor).queryByRole('group', { name: 'Photo border' })).not.toBeInTheDocument();

      fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      const { body } = calls.find((c) => c.method === 'PUT');
      expect(body).toMatchObject({ background: '#e4ebf2', pattern: 'ruled', strokes: [] });
      expect(body.items[0]).toMatchObject({ type: 'photo', frame: 'tape' });
    }, 10000); // heavy Konva interaction; near 5s on its own, over it under full-suite load

    test('selects several items at once and removes them together', async () => {
      const note = (id, text) => ({ id, type: 'text', text, font: 'Caveat', size: 48, color: '#3b2a20', bold: false, italic: false, align: 'left', x: 0.1, y: 0.1, w: 0.6, rotation: 0 });
      book = makeBook({ pages: [page('page0001', [note('note0001', 'One'), note('note0002', 'Two'), note('note0003', 'Three')])] });
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('tab', { name: 'Layers (3)' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Note: One' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Note: Two' }), { shiftKey: true });
      const group = within(editor).getByRole('group', { name: '2 selected items' });
      // Single-item actions step aside for a group.
      expect(within(group).queryByRole('button', { name: 'Edit text' })).not.toBeInTheDocument();
      expect(within(group).queryByRole('button', { name: 'Bring forward' })).not.toBeInTheDocument();
      fireEvent.click(within(group).getByRole('button', { name: 'Remove from page' }));
      expect(within(editor).getAllByRole('button', { name: /^Note:/ }).map((b) => b.textContent)).toEqual(['Note: Three']);
    });

    test('the drawing tools pick strokes, fill closed shapes and offer quick colors', async () => {
      book = makeBook({ pages: [{ ...page('page0001'), strokes: [{ type: 'round', color: '#000000', size: 6, opacity: 1, points: [0.1, 0.1, 0.2, 0.2] }] }] });
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('button', { name: 'Draw' }));
      const tools = within(editor).getByRole('tabpanel', { name: 'Draw' });
      fireEvent.click(within(tools).getByRole('button', { name: 'Select' }));
      expect(within(tools).getByText(/Click a stroke, or drag a box around several/)).toBeInTheDocument();
      expect(within(tools).queryByRole('checkbox', { name: 'Fill the shape' })).not.toBeInTheDocument();
      fireEvent.click(within(tools).getByRole('button', { name: 'Star' }));
      expect(within(tools).getByRole('checkbox', { name: 'Fill the shape' })).not.toBeChecked();
      fireEvent.click(within(tools).getByRole('radio', { name: 'Blue' }));
      expect(within(tools).getByLabelText('Brush color')).toHaveValue('#2f6db5');

      // Clearing can be undone.
      fireEvent.click(within(tools).getByRole('button', { name: 'Clear drawing' }));
      expect(within(tools).getByRole('button', { name: 'Clear drawing' })).toBeDisabled();
      fireEvent.click(within(tools).getByRole('button', { name: 'Undo' }));
      expect(within(tools).getByRole('button', { name: 'Clear drawing' })).toBeEnabled();
      expect(within(editor).getByRole('button', { name: 'Save' })).toBeDisabled();
    });

    test('edits and deletes an existing note', async () => {
      const note = { id: 'note0001', type: 'text', text: 'Old words', font: 'Caveat', size: 48, color: '#3b2a20', bold: false, italic: false, align: 'left', x: 0.1, y: 0.1, w: 0.6, rotation: 0 };
      book = makeBook({ pages: [page('page0001', [note])] });
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('tab', { name: 'Layers (1)' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Note: Old words' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Edit text' }));
      let popup = await screen.findByRole('dialog', { name: 'Edit text' });
      expect(within(popup).getByLabelText('Text')).toHaveValue('Old words');
      fireEvent.change(within(popup).getByLabelText('Text'), { target: { value: 'New words' } });
      fireEvent.click(within(popup).getByRole('button', { name: 'Done' }));
      expect(await within(editor).findByRole('button', { name: 'Note: New words' })).toBeInTheDocument();

      fireEvent.click(within(editor).getByRole('button', { name: 'Edit text' }));
      popup = await screen.findByRole('dialog', { name: 'Edit text' });
      fireEvent.click(within(popup).getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(within(editor).queryByRole('button', { name: /^Note:/ })).not.toBeInTheDocument());
    });

    test('closing with unsaved changes asks first; a failed save keeps the editor open', async () => {
      const editor = await openEditor();
      fireEvent.click(within(editor).getByRole('radio', { name: 'Sand' }));
      fireEvent.click(within(editor).getByRole('button', { name: 'Close editor' }));
      const confirm = await screen.findByRole('dialog', { name: 'Discard your changes?' });
      fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).not.toBeInTheDocument());

      global.fetch.mockImplementationOnce(() => apiError(409, 'version_conflict', 'This book changed in another tab. Reload to continue.'));
      fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
      expect(await within(editor).findByText('This book was changed in another tab. Save again to keep your version of this page.')).toBeInTheDocument();

      fireEvent.click(within(editor).getByRole('button', { name: 'Close editor' }));
      fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Discard' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit page 1' })).not.toBeInTheDocument());
      expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
    });
  });

  test('saving again after a conflict still saves the page being edited, even if pages moved', async () => {
    let book = makeBook({ pages: [page('page0001'), page('page0002')] });
    let conflicted = false;
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PUT /api/books/book1234/pages/page0002': (body) => {
        if (!conflicted) {
          conflicted = true;
          // Another tab inserted a page in front, so page0002 is now third.
          book = makeBook({ version: 7, pages: [page('page0001'), page('page0099'), page('page0002')] });
          return apiError(409, 'version_conflict', 'Stale.');
        }
        return json({ book: { ...book, version: 8 } });
      },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit page 2' }));
    const editor = await screen.findByRole('dialog', { name: 'Edit page 2' });
    fireEvent.click(within(editor).getByRole('radio', { name: 'Sand' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    expect(await within(editor).findByText(/Save again to keep your version/)).toBeInTheDocument();
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit page 2' })).not.toBeInTheDocument());
    const puts = calls.filter((c) => c.method === 'PUT');
    expect(puts.map((c) => [c.pathname, c.body.version, c.body.background])).toEqual([
      ['/api/books/book1234/pages/page0002', 1, '#efe4d3'],
      ['/api/books/book1234/pages/page0002', 7, '#efe4d3'],
    ]);
  });

  test('an empty page says how to fill it', async () => {
    mockApi({ 'GET /api/books/book1234': () => json({ book: makeBook() }) });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
    expect(screen.getByText('This page is empty. Choose Edit page to add photos, notes and drawings.')).toBeInTheDocument();
  });

  test('the inside of the front cover is edited like a page and saved on its own', async () => {
    let book = makeBook();
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PUT /api/books/book1234/inside': (body) => {
        book = { ...book, version: 2, inside: { id: 'inside', ...body } };
        return json({ book });
      },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Next pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit inside cover' }));
    const editor = await screen.findByRole('dialog', { name: 'Edit inside cover' });
    expect(within(editor).getByRole('radio', { name: 'Sand' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(editor).getByRole('radio', { name: 'White' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit inside cover' })).not.toBeInTheDocument());
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ pathname: '/api/books/book1234/inside', body: { version: 1, background: '#ffffff' } });
  });

  test('turns on page numbers for the book', async () => {
    let book = makeBook();
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PATCH /api/books/book1234': (body) => { book = { ...book, ...body, version: book.version + 1 }; return json({ book }); },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit book' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit book' });
    expect(within(dialog).queryByRole('combobox', { name: 'Position' })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Page numbers' }));
    await chooseOption(dialog, 'Position', 'Bottom, outer corner');
    await chooseOption(dialog, 'Style', 'Page 3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH').body.numbering).toEqual({ enabled: true, position: 'bottom-outside', format: 'page' });
  });

  test('styles the cover title with the text popup', async () => {
    let book = makeBook();
    const calls = mockApi({
      'GET /api/books/book1234': () => json({ book }),
      'PATCH /api/books/book1234': (body) => { book = { ...book, ...body, version: book.version + 1 }; return json({ book }); },
    });
    renderAt('/shelf/book1234');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit book' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit book' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Style' }));
    const popup = await screen.findByRole('dialog', { name: 'Title style' });
    await chooseOption(popup, 'Font', 'Lora');
    fireEvent.click(within(popup).getByRole('button', { name: 'Italic' }));
    fireEvent.click(within(popup).getByRole('button', { name: 'Shadow' }));
    fireEvent.click(within(popup).getByRole('button', { name: 'Done' }));
    // The title moves on the cover; arrow keys nudge it.
    const place = within(dialog).getByRole('group', { name: /Move the title/ });
    fireEvent.keyDown(place, { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown(place, { key: 'ArrowRight' });
    fireEvent.keyDown(place, { key: 'ArrowRight' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH').body.title).toMatchObject({ text: 'Summer', font: 'Lora', italic: true, bold: false, effect: 'shadow', x: 0.54, y: 0.6 });
  });

  test('the header links to photo books when the feature is on', async () => {
    mockApi({ 'GET /api/books': () => json({ books: [] }) });
    renderAt('/shelf');
    const tabs = await screen.findByRole('navigation', { name: 'Sections' });
    expect(within(tabs).getByRole('link', { name: 'Photo books' })).toHaveAttribute('href', '/shelf');
    expect(within(tabs).getByRole('link', { name: 'Photo books' })).toHaveAttribute('aria-current', 'page');
    // The header's main nav carries the same link.
    expect(screen.getAllByRole('link', { name: 'Photo books' })).toHaveLength(2);
  });
});

test('a signed-in user without a fresh token is asked to log in again', async () => {
  store.dispatch(login('bea@example.com'));
  mockApi({});
  renderAt('/shelf');
  expect(await screen.findByText('Log in again to use photo books')).toBeInTheDocument();
});
