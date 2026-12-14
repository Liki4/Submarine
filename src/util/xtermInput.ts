// xterm treats a keydown as owning following input. WebKit can emit IME
// input(insertText) or compositionupdate/compositionend before its trailing
// keydown(229), so that late keydown is suppressed briefly. Standalone
// Shift/CapsLock send nothing; spec-ordered Chromium/Firefox keydowns pass.
type KeyDownLike = Pick<KeyboardEvent, 'key' | 'keyCode' | 'isComposing'>;
type InputLike = Pick<InputEvent, 'data' | 'inputType' | 'isComposing'>;

const TRAILING_IME_WINDOW_MS = 50;

export function createDesktopImeGuard(
  isComposing: () => boolean,
  scheduleClear: (cb: () => void, ms: number) => void = (cb, ms) => window.setTimeout(cb, ms),
) {
  let sawKeyDown = false;
  let pendingTrailingImeKeyDown = false;
  let sawKeyDownGeneration = 0;
  let pendingTrailingImeKeyDownGeneration = 0;

  const clearSawKeyDownSoon = () => {
    const generation = ++sawKeyDownGeneration;
    scheduleClear(() => {
      if (generation === sawKeyDownGeneration) sawKeyDown = false;
    }, TRAILING_IME_WINDOW_MS);
  };
  const clearPendingTrailingImeKeyDownSoon = () => {
    const generation = ++pendingTrailingImeKeyDownGeneration;
    scheduleClear(() => {
      if (generation === pendingTrailingImeKeyDownGeneration) pendingTrailingImeKeyDown = false;
    }, TRAILING_IME_WINDOW_MS);
  };
  const armTrailingImeKeyDown = () => {
    pendingTrailingImeKeyDown = true;
    clearPendingTrailingImeKeyDownSoon();
  };
  const clearFlags = () => {
    sawKeyDown = false;
    pendingTrailingImeKeyDown = false;
  };

  return {
    onKeyDown(ev: KeyDownLike): boolean {
      if (ev.key === 'Shift' || ev.key === 'CapsLock') return true;
      if (ev.keyCode === 229 && pendingTrailingImeKeyDown) {
        pendingTrailingImeKeyDown = false;
        return true;
      }
      pendingTrailingImeKeyDown = false;
      sawKeyDown = true;
      clearSawKeyDownSoon();
      return false;
    },
    onInput(ev: InputLike): void {
      if (!ev.data || ev.inputType !== 'insertText' || ev.isComposing || isComposing()) return;
      if (sawKeyDown) {
        sawKeyDown = false;
        return;
      }
      armTrailingImeKeyDown();
    },
    onCompositionStart(): void {
      pendingTrailingImeKeyDown = false;
    },
    onCompositionUpdate(): void {
      if (sawKeyDown) return;
      armTrailingImeKeyDown();
    },
    onCompositionEnd(): void {
      if (sawKeyDown) return;
      armTrailingImeKeyDown();
    },
    onKeyUp(): void {
      clearFlags();
    },
    reset(): void {
      clearFlags();
      sawKeyDownGeneration++;
      pendingTrailingImeKeyDownGeneration++;
    },
  };
}

export function attachDesktopImeGuard(element: HTMLElement, isComposing: () => boolean): () => void {
  const guard = createDesktopImeGuard(isComposing);
  const onKeyDown = (ev: KeyboardEvent) => {
    if (guard.onKeyDown(ev)) ev.stopPropagation();
  };
  const onInput = (ev: Event) => guard.onInput(ev as InputEvent);
  const onKeyUp = () => guard.onKeyUp();
  const onCompositionStart = () => guard.onCompositionStart();
  const onCompositionUpdate = () => guard.onCompositionUpdate();
  const onCompositionEnd = () => guard.onCompositionEnd();
  element.addEventListener('keydown', onKeyDown, true);
  element.addEventListener('input', onInput, true);
  element.addEventListener('keyup', onKeyUp, true);
  element.addEventListener('compositionstart', onCompositionStart, true);
  element.addEventListener('compositionupdate', onCompositionUpdate, true);
  element.addEventListener('compositionend', onCompositionEnd, true);
  return () => {
    element.removeEventListener('keydown', onKeyDown, true);
    element.removeEventListener('input', onInput, true);
    element.removeEventListener('keyup', onKeyUp, true);
    element.removeEventListener('compositionstart', onCompositionStart, true);
    element.removeEventListener('compositionupdate', onCompositionUpdate, true);
    element.removeEventListener('compositionend', onCompositionEnd, true);
    guard.reset();
  };
}
