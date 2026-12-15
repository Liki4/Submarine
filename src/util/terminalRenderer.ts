import { CanvasAddon } from '@xterm/addon-canvas';
import { WebglAddon } from '@xterm/addon-webgl';
import type { Terminal } from '@xterm/xterm';

const MAX_WEBGL_TERMINALS = 8;
let activeWebgl = 0;
let webglSupported: boolean | undefined;

function supportsWebgl(): boolean {
  if (webglSupported === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    webglSupported = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webglSupported;
}

export function terminalRenderer(term: Terminal, refit: () => void) {
  let webgl: WebglAddon | undefined;
  let fallback = false;
  let releaseTimer: number | undefined;

  const release = () => {
    if (!webgl) return;
    const addon = webgl;
    webgl = undefined;
    activeWebgl--;
    // addon-webgl 0.18 removes the canvas but leaves its context alive (xterm.js #6068).
    const gl = (addon as unknown as { _renderer?: { _gl?: WebGL2RenderingContext } })._renderer?._gl;
    addon.dispose();
    if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
  };

  const useCanvas = () => {
    fallback = true;
    const canvas = new CanvasAddon();
    try {
      term.loadAddon(canvas);
    } catch {
      canvas.dispose(); // Keep xterm's DOM renderer.
    }
  };

  return {
    setVisible(visible: boolean) {
      window.clearTimeout(releaseTimer);
      if (!visible) {
        // Keep the context through quick tab switches, not for the lifetime of a hidden session.
        if (webgl) releaseTimer = window.setTimeout(release, 750);
        return;
      }
      if (webgl || fallback) return;
      let addon: WebglAddon | undefined;
      try {
        if (activeWebgl < MAX_WEBGL_TERMINALS && supportsWebgl()) {
          addon = new WebglAddon();
          term.loadAddon(addon);
          webgl = addon;
          activeWebgl++;
          addon.onContextLoss(() => {
            if (!webgl || webgl !== addon) return;
            release();
            useCanvas();
            refit();
          });
          return;
        }
      } catch {
        addon?.dispose();
      }
      useCanvas();
    },
    dispose() {
      window.clearTimeout(releaseTimer);
      release();
    },
  };
}
