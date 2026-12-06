const MAX_DIM = 1568;
const JPEG_QUALITY = 0.85;

export async function startCamera(videoEl) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

export function stopCamera(stream) {
  stream?.getTracks().forEach(t => t.stop());
}

export function captureFrame(videoEl, canvasEl) {
  const w = videoEl.videoWidth;
  const h = videoEl.videoHeight;
  const scale = Math.min(1, MAX_DIM / Math.max(w, h));
  canvasEl.width = Math.round(w * scale);
  canvasEl.height = Math.round(h * scale);
  canvasEl.getContext('2d').drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
  return new Promise(resolve => canvasEl.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}
