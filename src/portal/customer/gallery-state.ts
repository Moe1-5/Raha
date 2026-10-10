export function nextPhoto(index: number, direction: number, count: number) {
  return count > 0 ? (((index + direction) % count) + count) % count : 0;
}
export function shouldAdvanceGallery(state: {
  count: number;
  paused: boolean;
  reducedMotion: boolean;
  visible: boolean;
  inView: boolean;
  interacting: boolean;
}) {
  return (
    state.count > 1 &&
    !state.paused &&
    !state.reducedMotion &&
    state.visible &&
    state.inView &&
    !state.interacting
  );
}
