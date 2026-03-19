export const browserFeatures = {
  get isIOS() {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent);
  },
  get supportsScreenShare() {
    if (typeof navigator === 'undefined') return false;
    return 'getDisplayMedia' in (navigator.mediaDevices ?? {});
  },
};
