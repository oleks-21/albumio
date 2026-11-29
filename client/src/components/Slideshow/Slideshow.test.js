import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Slideshow from './Slideshow';

const images = ['a', 'b', 'c'].map((n) => ({ name: n, url: `https://img.test/${n}.jpg` }));

beforeEach(() => {
  localStorage.clear();
  global.fetch = jest.fn(async () => ({ ok: true, status: 204, json: async () => ({}) }));
});

test('the strip jumps to a photo, and casting sends it to the paired screen', async () => {
  localStorage.setItem('albumio.castScreen', 'AbCdEfGhIjKlMnOpQrStUv');
  const { unmount } = render(<Slideshow images={images} onClose={() => {}} />);

  fireEvent.click(screen.getByRole('button', { name: 'Photo 3: c' }));
  expect(screen.getByText('3 / 3')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Play on connected screen' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toMatch(/\/api\/cast\/AbCdEfGhIjKlMnOpQrStUv$/);
  expect(JSON.parse(init.body)).toEqual({ photo: { url: 'https://img.test/c.jpg', title: 'c', next: 'https://img.test/a.jpg', transition: 'fade' } });

  unmount();
  expect(JSON.parse(global.fetch.mock.calls.at(-1)[1].body)).toEqual({ photo: null });
});

test('without a paired screen, the cast button explains how to connect one', () => {
  render(<Slideshow images={images} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Play on connected screen' }));
  expect(screen.getByText(/No screen connected/)).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('casting to a screen that isn’t checking in says so instead of claiming success', async () => {
  localStorage.setItem('albumio.castScreen', 'AbCdEfGhIjKlMnOpQrStUv');
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ screenOnline: false }) }));
  render(<Slideshow images={images} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Play on connected screen' }));
  expect(await screen.findByText(/screen isn’t responding/)).toBeInTheDocument();
});

test('disconnect unpairs the screen without a late clear re-pairing it', async () => {
  localStorage.setItem('albumio.castScreen', 'AbCdEfGhIjKlMnOpQrStUv');
  render(<Slideshow images={images} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Play on connected screen' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
  expect(await screen.findByText('Screen disconnected.')).toBeInTheDocument();
  expect(global.fetch.mock.calls.map(([, init]) => init.method)).toEqual(['POST', 'DELETE']);
  expect(localStorage.getItem('albumio.castScreen')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
});

test('the transition menu switches the stage animation', () => {
  render(<Slideshow images={images} onClose={() => {}} />);
  expect(document.querySelector('.slideshow__stage--fade')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Transition type' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Zoom' }));
  expect(document.querySelector('.slideshow__stage--zoom')).toBeInTheDocument();
});
