import { Component } from 'react';

/**
 * Wraps a lazily loaded 3D scene. If its code fails to download or it
 * throws while rendering, `onFail` switches the screen to the 2D view
 * instead of breaking the page.
 */
export default class SceneBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Canvas `onCreated` handler that reports a lost WebGL context (e.g. GPU memory pressure on phones). */
export const watchContextLoss = (onFail) => ({ gl }) => {
  gl.setClearColor(0x000000, 0);
  gl.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onFail?.();
  }, { once: true });
};
