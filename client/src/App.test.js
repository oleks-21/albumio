import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import store, { login, logout } from './store/store';

const PHOTOS = [
  { name: 'beach.jpg', url: 'https://img.test/beach.jpg', collection: 'Summer', tags: ['dog', 'sea'], createdAt: '2026-03-01T10:00:00.000Z', updatedAt: '2026-03-02T10:00:00.000Z' },
  { name: 'cabin.jpg', url: 'https://img.test/cabin.jpg', collection: 'Winter', tags: ['dog'], createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z' },
  { name: 'dunes.jpg', url: 'https://img.test/dunes.jpg', collection: 'Summer', tags: ['sea'], createdAt: '2026-02-01T10:00:00.000Z', updatedAt: '2026-02-01T10:00:00.000Z' },
];

const json = (body, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });

/**
 * Minimal fake backend. `overrides` maps "METHOD /path" to a handler that
 * receives the parsed JSON body (or FormData) and returns a response promise.
 */
function mockApi(overrides = {}) {
  const calls = [];
  // Server-side state, so refetches after a mutation see the change.
  let photos = PHOTOS.map((p) => ({ ...p }));
  global.fetch = jest.fn((url, options = {}) => {
    const { pathname } = new URL(url);
    const method = options.method || 'GET';
    let body = options.body;
    if (typeof body === 'string') body = JSON.parse(body);
    calls.push({ method, pathname, search: new URL(url).search, body, authorization: options.headers?.Authorization });
    const key = `${method} ${pathname}`;
    if (overrides[key]) return overrides[key](body);
    switch (key) {
      case 'GET /api/my-images': return json(photos);
      case 'POST /api/rename-image':
        photos = photos.map((p) => (p.name === body.oldName ? { ...p, name: body.newName } : p));
        return json({ success: true });
      case 'GET /api/user-presets': return json(['Favourites']);
      case 'GET /api/user-name': return json({ name: 'Test User' });
      case 'GET /api/preset-images': return json({ imageIds: ['cabin.jpg'] });
      default: return json({ success: true });
    }
  });
  return calls;
}

function renderAt(path) {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    </Provider>
  );
}

// jsdom has no matchMedia, so the viewer renders its phone layout with
// details collapsed behind a toggle.
const openDetails = (viewer) =>
  fireEvent.click(within(viewer).getByRole('button', { name: 'Details and editing' }));

// Read the grid straight from the DOM so it still works while a dialog makes
// the page aria-hidden.
const visibleNames = () =>
  [...document.querySelectorAll('.library-grid .photo-card__open')].map((b) => b.getAttribute('data-photo-name'));

beforeAll(() => {
  global.URL.createObjectURL = jest.fn(() => 'blob:preview');
  global.URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  store.dispatch(logout());
  jest.restoreAllMocks();
});

describe('homepage', () => {
  test('shows the product promise and opens registration from the hero', async () => {
    mockApi();
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: /Your photos\. Beautifully together\./ })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Create your gallery' })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/Name/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Create account' })).toBeInTheDocument();
  });
});

describe('color mode', () => {
  afterEach(() => localStorage.removeItem('mui-mode'));

  test('the header toggle switches to dark mode and remembers the choice', async () => {
    mockApi();
    renderAt('/');
    // jsdom reports no dark-mode preference, so the app starts light.
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'));
    expect(localStorage.getItem('mui-mode')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));
  });
});

describe('library', () => {
  beforeEach(() => store.dispatch(login({ email: 'tester@example.com', token: 'albh_host-token', expiresAt: Date.now() + 3600000 })));

  test('library requests still name the account by email and never send the event token', async () => {
    const calls = mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    const images = calls.find((c) => c.pathname === '/api/my-images');
    expect(images.search).toBe('?email=tester%40example.com');
    const presets = calls.find((c) => c.pathname === '/api/user-presets');
    expect(presets.search).toBe('?email=tester%40example.com');
    calls.filter((c) => c.pathname !== '/api/features').forEach((c) => expect(c.authorization).toBeUndefined());
  });

  test('defaults to all photos and filters collections without touching the grid selection', async () => {
    mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    expect(visibleNames()).toEqual(['beach.jpg', 'cabin.jpg', 'dunes.jpg']);

    // Start a selection, then filter: selection count must not change.
    fireEvent.click(screen.getByRole('button', { name: 'Select cabin.jpg' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Summer/ }));
    expect(visibleNames()).toEqual(['beach.jpg', 'dunes.jpg']);
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(screen.getByText(/Showing 2 of 3 photos in Summer/)).toBeInTheDocument();

    // Selecting more photos never filters the library.
    fireEvent.click(screen.getByRole('button', { name: 'Select beach.jpg' }));
    expect(visibleNames()).toEqual(['beach.jpg', 'dunes.jpg']);
    expect(screen.getByText('2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel selection' }));
    expect(screen.getByRole('checkbox', { name: /Summer/ })).toHaveAttribute('aria-checked', 'true');
  });

  test('a failed slideshow save keeps the dialog and the typed name', async () => {
    mockApi({ 'POST /api/save-preset': () => json({ success: false, message: 'Error saving preset' }, 500) });
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select beach.jpg' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save slideshow' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Slideshow name/), { target: { value: 'Beach days' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save slideshow' }));
    expect(await within(dialog).findByText('Error saving preset')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Slideshow name/)).toHaveValue('Beach days');
  });

  test('applying a saved slideshow shows its context and a collection filter clears it', async () => {
    mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    fireEvent.click(await screen.findByRole('button', { name: 'Favourites' }));
    expect(await screen.findByText('Saved slideshow: Favourites')).toBeInTheDocument();
    expect(visibleNames()).toEqual(['cabin.jpg']);
    fireEvent.click(screen.getByRole('checkbox', { name: /Summer/ }));
    expect(screen.queryByText('Saved slideshow: Favourites')).not.toBeInTheDocument();
  });

  test('tags filter the library (every selected tag must match) and are edited in the viewer', async () => {
    const calls = mockApi({ 'POST /api/update-tags': (body) => json({ success: true, tags: body.tags }) });
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    const tags = within(screen.getByRole('region', { name: 'Tags' }));

    fireEvent.click(tags.getByRole('checkbox', { name: /dog/ }));
    expect(visibleNames()).toEqual(['beach.jpg', 'cabin.jpg']);
    fireEvent.click(tags.getByRole('checkbox', { name: /sea/ }));
    expect(visibleNames()).toEqual(['beach.jpg']);
    fireEvent.click(screen.getByRole('checkbox', { name: /Summer/ }));
    expect(visibleNames()).toEqual(['beach.jpg']);
    fireEvent.click(screen.getByRole('button', { name: /^All photos/ }));
    expect(visibleNames()).toEqual(['beach.jpg', 'cabin.jpg', 'dunes.jpg']);

    fireEvent.click(screen.getByRole('button', { name: 'Open cabin.jpg' }));
    const viewer = await screen.findByRole('dialog');
    openDetails(viewer);
    // A typed-but-not-entered tag is still saved.
    fireEvent.change(within(viewer).getByRole('combobox', { name: 'Tags' }), { target: { value: 'snow' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Save tags' }));
    await within(viewer).findByText('Tags saved.');
    expect(calls.find((c) => c.pathname === '/api/update-tags').body).toMatchObject({ imageName: 'cabin.jpg', tags: ['dog', 'snow'] });
    fireEvent.keyDown(viewer, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(tags.getByRole('checkbox', { name: /snow/ })).toBeInTheDocument();
  });

  test('sorts by name, date added and date modified, and shows both dates in the viewer', async () => {
    mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    const sortBy = (label) => {
      fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sort photos' }));
      fireEvent.click(screen.getByRole('option', { name: label }));
    };
    sortBy('Name Z–A');
    expect(visibleNames()).toEqual(['dunes.jpg', 'cabin.jpg', 'beach.jpg']);
    sortBy('Newest added');
    expect(visibleNames()).toEqual(['beach.jpg', 'dunes.jpg', 'cabin.jpg']);
    sortBy('Oldest added');
    expect(visibleNames()).toEqual(['cabin.jpg', 'dunes.jpg', 'beach.jpg']);
    sortBy('Recently modified');
    expect(visibleNames()).toEqual(['cabin.jpg', 'beach.jpg', 'dunes.jpg']);
    sortBy('Least recently modified');
    expect(visibleNames()).toEqual(['dunes.jpg', 'beach.jpg', 'cabin.jpg']);

    fireEvent.click(screen.getByRole('button', { name: 'Open cabin.jpg' }));
    const viewer = await screen.findByRole('dialog');
    openDetails(viewer);
    expect(within(viewer).getByText('Added')).toBeInTheDocument();
    expect(within(viewer).getByText(new Date('2026-05-01T10:00:00.000Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))).toBeInTheDocument();
  });

  test('rename updates the library and later requests use the new name', async () => {
    const calls = mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    fireEvent.click(screen.getByRole('button', { name: 'Open beach.jpg' }));
    const viewer = await screen.findByRole('dialog');
    openDetails(viewer);

    fireEvent.change(within(viewer).getByLabelText('File name'), { target: { value: 'sunset.jpg' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Save name' }));
    expect(await within(viewer).findByText(/^Name saved/)).toBeInTheDocument();
    expect(within(viewer).getByRole('heading', { name: 'sunset.jpg' })).toBeInTheDocument();

    fireEvent.change(within(viewer).getByRole('combobox', { name: 'Collection' }), { target: { value: 'Coast' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Save collection' }));
    await within(viewer).findByText('Moved to “Coast”.');

    const rename = calls.find((c) => c.pathname === '/api/rename-image');
    const move = calls.find((c) => c.pathname === '/api/update-collection');
    expect(rename.body).toMatchObject({ oldName: 'beach.jpg', newName: 'sunset.jpg' });
    expect(move.body).toMatchObject({ imageName: 'sunset.jpg', newCollection: 'Coast' });
  });

  test('viewer supports arrow navigation and Escape, returning focus to the thumbnail', async () => {
    mockApi();
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    const thumb = screen.getByRole('button', { name: 'Open beach.jpg' });
    fireEvent.click(thumb);
    const viewer = await screen.findByRole('dialog');
    expect(within(viewer).getByText('1 of 3')).toBeInTheDocument();
    fireEvent.keyDown(viewer, { key: 'ArrowRight' });
    expect(within(viewer).getByRole('heading', { name: 'cabin.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(viewer, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open beach.jpg' })).toHaveFocus());
  });

  test('a failed delete keeps the photo visible', async () => {
    mockApi({ 'DELETE /api/delete-image': () => json({ success: false, message: 'Failed to delete image.' }, 500) });
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    fireEvent.click(screen.getByRole('button', { name: 'More actions for dunes.jpg' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete photo' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText('dunes.jpg')).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete photo' }));
    expect(await within(confirm).findByText('Failed to delete image.')).toBeInTheDocument();
    expect(visibleNames()).toContain('dunes.jpg');
  });

  test('uploads report partial failure and keep the failed file for retry', async () => {
    mockApi({
      'POST /api/upload-image': (form) => {
        const name = form.get('fileName');
        return name === 'bad.jpg'
          ? json({ success: false, message: 'Failed to upload image.' }, 500)
          : json({ success: true, name, url: `https://img.test/${name}` });
      },
    });
    renderAt('/album_display');
    await screen.findByRole('list', { name: 'Photos' });
    fireEvent.click(screen.getByRole('button', { name: 'Add photos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add photos' });
    const input = dialog.querySelector('input[type=file][accept="image/*"]');
    const file = (name) => new File(['x'], name, { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file('good.jpg'), file('bad.jpg')] } });
    fireEvent.change(within(dialog).getByRole('combobox', { name: /Collection/ }), { target: { value: 'Trip' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload 2 photos' }));

    expect(await within(dialog).findByText(/1 uploaded, 1 failed/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Failed to upload image\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    // The successful upload is in the library immediately, with its collection counted.
    expect(screen.getByRole('checkbox', { name: /Trip/, hidden: true })).toBeInTheDocument();
  });
});
