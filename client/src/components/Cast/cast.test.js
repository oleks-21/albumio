import { renderHook, act } from '@testing-library/react';
import { disconnectScreens, pairScreen, setDisplayPaired, useCastConnection } from './cast';

beforeEach(() => {
  localStorage.clear();
  setDisplayPaired(null);
  global.fetch = jest.fn(async () => ({ ok: true, status: 204, json: async () => ({}) }));
});

test('the phone disconnects: it forgets the screen and the server is told', async () => {
  const { result } = renderHook(() => useCastConnection());
  expect(result.current).toBeNull();
  act(() => pairScreen('AbCdEfGhIjKlMnOpQrStUv'));
  expect(result.current).toEqual({ role: 'phone', code: 'AbCdEfGhIjKlMnOpQrStUv' });

  await act(() => disconnectScreens());
  expect(result.current).toBeNull();
  expect(localStorage.getItem('albumio.castScreen')).toBeNull();
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toMatch(/\/api\/cast\/AbCdEfGhIjKlMnOpQrStUv$/);
  expect(init.method).toBe('DELETE');
});

test('the display disconnects its own code', async () => {
  const { result } = renderHook(() => useCastConnection());
  act(() => setDisplayPaired('DisplayDisplayDisplay1'));
  expect(result.current).toEqual({ role: 'display', code: 'DisplayDisplayDisplay1' });
  await act(() => disconnectScreens());
  expect(result.current).toBeNull();
  expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/cast\/DisplayDisplayDisplay1$/);
});
