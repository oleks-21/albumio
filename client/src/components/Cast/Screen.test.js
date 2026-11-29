import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Screen from './Screen';

jest.mock('qrcode', () => ({ toDataURL: async () => 'data:image/png;base64,QR' }));
jest.mock('../Books/webgl', () => ({ hasWebGL: () => true, prefersReducedMotion: () => false }));
// jsdom can't draw three.js; the stand-in shows what the scene was given.
jest.mock('../Books/BookScene', () => ({ __esModule: true, default: ({ book, turned, photos }) => (
  <div data-testid="book-scene" data-title={book.title.text} data-turned={turned} data-photo={photos.get('a.jpg')} />
) }));

test('the display retries a photo that failed to load instead of staying blank', async () => {
  jest.useFakeTimers();
  sessionStorage.setItem('albumio.screenCode', 'AbCdEfGhIjKlMnOpQrStUv'); // jsdom has no crypto.randomUUID
  const photo = { url: 'https://img.test/a.jpg', title: 'A', next: null };
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ paired: true, photo }) }));
  render(<MemoryRouter initialEntries={['/screen']}><Screen /></MemoryRouter>);

  const first = await screen.findByAltText('A');
  fireEvent.error(first);
  expect(screen.getByAltText('A')).toBe(first); // not retried yet
  await act(async () => { jest.advanceTimersByTime(3000); });
  const second = screen.getByAltText('A');
  expect(second).not.toBe(first); // remounted, so the browser requests it again
  fireEvent.load(second);
  expect(second).toHaveClass('is-loaded');
  jest.useRealTimers();
});

test('the display plays the transition the phone picked, once the photo has loaded', async () => {
  sessionStorage.setItem('albumio.screenCode', 'AbCdEfGhIjKlMnOpQrStUv');
  const photo = { url: 'https://img.test/a.jpg', title: 'A', next: null, transition: 'zoom' };
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ paired: true, photo }) }));
  render(<MemoryRouter initialEntries={['/screen']}><Screen /></MemoryRouter>);
  const img = await screen.findByAltText('A');
  // The transition is only visible as the stage's class.
  // eslint-disable-next-line testing-library/no-node-access
  const stage = img.closest('.slideshow__stage');
  expect(stage).not.toHaveClass('slideshow__stage--zoom'); // not while the photo is still invisible
  fireEvent.load(img);
  expect(stage).toHaveClass('slideshow__stage--zoom');
});

test('the display shows a cast photo book in 3D and follows the phone\u2019s page turns', async () => {
  jest.useFakeTimers();
  sessionStorage.setItem('albumio.screenCode', 'AbCdEfGhIjKlMnOpQrStUv');
  const book = { id: 'book1234', version: 3, title: { text: 'Summer' }, pages: [{ id: 'p1', items: [] }, { id: 'p2', items: [] }, { id: 'p3', items: [] }] };
  let turned = 0;
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    status: 200,
    json: async () => (url.endsWith('/book')
      ? { book, photos: { 'a.jpg': 'https://img.test/a.jpg' } }
      : { paired: true, photo: null, book: { id: 'book1234', version: 3, turned } }),
  }));
  render(<MemoryRouter initialEntries={['/screen']}><Screen /></MemoryRouter>);
  const scene = await screen.findByTestId('book-scene');
  expect(scene).toHaveAttribute('data-title', 'Summer');
  expect(scene).toHaveAttribute('data-turned', '0');
  expect(scene).toHaveAttribute('data-photo', 'https://img.test/a.jpg');

  turned = 2;
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(screen.getByTestId('book-scene')).toHaveAttribute('data-turned', '2');
  // Page turns alone don't refetch the book.
  expect(global.fetch.mock.calls.filter(([url]) => url.endsWith('/book'))).toHaveLength(1);
  jest.useRealTimers();
});

test('after a disconnect the display switches to a fresh code, so the old one stays dead', async () => {
  jest.useFakeTimers();
  sessionStorage.setItem('albumio.screenCode', 'OldCodeOldCodeOldCode1');
  global.crypto = { randomUUID: () => 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }; // jsdom has none
  let paired = true;
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ paired, photo: null }) }));
  render(<MemoryRouter initialEntries={['/screen']}><Screen /></MemoryRouter>);
  expect(await screen.findByText('Phone connected')).toBeInTheDocument();

  paired = false; // the phone (or this display) disconnected
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(await screen.findByText('Connect this screen')).toBeInTheDocument();
  expect(sessionStorage.getItem('albumio.screenCode')).toBe('aaaaaaaabbbbccccddddeeeeeeeeeeee');
  expect(global.fetch.mock.calls.at(-1)[0]).toMatch(/aaaaaaaabbbbccccddddeeeeeeeeeeee$/);
  jest.useRealTimers();
});
