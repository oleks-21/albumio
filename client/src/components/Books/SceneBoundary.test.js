import { render } from '@testing-library/react';
import SceneBoundary, { watchContextLoss } from './SceneBoundary';

test('a scene that throws asks for the 2D view instead of breaking the page', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const onFail = jest.fn();
  const Boom = () => { throw new Error('no WebGL after all'); };
  const { container } = render(<SceneBoundary onFail={onFail}><Boom /></SceneBoundary>);
  expect(onFail).toHaveBeenCalledTimes(1);
  expect(container).toBeEmptyDOMElement();
  console.error.mockRestore();
});

test('a lost WebGL context asks for the 2D view', () => {
  const onFail = jest.fn();
  const canvas = document.createElement('canvas');
  watchContextLoss(onFail)({ gl: { setClearColor: jest.fn(), domElement: canvas } });
  canvas.dispatchEvent(new Event('webglcontextlost'));
  expect(onFail).toHaveBeenCalledTimes(1);
});
