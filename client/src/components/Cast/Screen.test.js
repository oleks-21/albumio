import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Screen from './Screen';

jest.mock('qrcode', () => ({ toDataURL: async () => 'data:image/png;base64,QR' }));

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
