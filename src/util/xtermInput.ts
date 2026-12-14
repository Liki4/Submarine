// WebKit can commit an IME symbol as text before its trailing keydown(229).
// xterm treats that late keydown as input state and can drop following text;
// standalone Shift sends nothing, so both are stopped before reaching xterm.
type KeyDownLike = Pick<KeyboardEvent, 'key' | 'keyCode' | 'isComposing'>;
type InputLike = Pick<InputEvent, 'data' | 'inputType' | 'isComposing'>;

export function createDesktopImeGuard(
  isComposing: () => boolean,
  scheduleClear: (cb: () => void) => void = (cb) => window.setTimeout(cb, 0),
) {
  let sawKeyDown = false;
  let pendingTrailingImeKeyDown = false;
  let sawKeyDownGeneration = 0;
  let pendingTrailingImeKeyDownGeneration = 0;

  const clearSawKeyDownSoon = () => {
    const generation = ++sawKeyDownGeneration;
    scheduleClear(() => {
      if (generation === sawKeyDownGeneration) sawKeyDown = false;
    });
  };
  const clearPendingTrailingImeKeyDownSoon = () => {
    const generation = ++pendingTrailingImeKeyDownGeneration;
    scheduleClear(() => {
      if (generation === pendingTrailingImeKeyDownGeneration) pendingTrailingImeKeyDown = false;
    });
  };
  const clearFlags = () => {
    sawKeyDown = false;
    pendingTrailingImeKeyDown = false;
  };

  return {
    onKeyDown(ev: KeyDownLike): boolean {
      if (ev.key === 'Shift') return true;
      if (ev.keyCode === 229 && !ev.isComposing && !isComposing() && pendingTrailingImeKeyDown) {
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
      pendingTrailingImeKeyDown = true;
      clearPendingTrailingImeKeyDownSoon();
    },
    onKeyUp(): void {
      clearFlags();
    },
    onCompositionStart(): void {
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
  element.addEventListener('keydown', onKeyDown, true);
  element.addEventListener('input', onInput, true);
  element.addEventListener('keyup', onKeyUp, true);
  element.addEventListener('compositionstart', onCompositionStart, true);
  return () => {
    element.removeEventListener('keydown', onKeyDown, true);
    element.removeEventListener('input', onInput, true);
    element.removeEventListener('keyup', onKeyUp, true);
    element.removeEventListener('compositionstart', onCompositionStart, true);
    guard.reset();
  };
}
