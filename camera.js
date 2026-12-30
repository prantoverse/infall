// Camera play: MediaPipe Pose finds the arms, each forearm becomes a blade. Video stays on the device.
let pose = null, stream = null, busy = false, on = false;
export const ZOOM = 1.2; // the picture and the hands are enlarged together, so the edges are easy to reach
export const hands = [null, null]; // { x, y, dx, dy, t } in 0..1 mirrored picture space
export const cam = { error: '', seen: false, fps: 0 };
const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
export async function startCamera(video, onHands) {
  cam.error = '';
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 } }, audio: false }); }
  catch (e) { cam.error = e.name === 'NotAllowedError' ? 'Camera access is off. Allow it in the browser to play with your hands.' : 'No camera found on this device.'; return false; }
  video.srcObject = stream; await video.play(); on = true; const mine = stream;
  try {
    if (!pose) { if (!window.Pose) await load('lib/pose/pose.js'); pose = new window.Pose({ locateFile: (f) => 'lib/pose/' + f }); pose.setOptions({ modelComplexity: 0, smoothLandmarks: false, enableSegmentation: false, selfieMode: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.4 }); await pose.initialize(); }
  } catch { stopCamera(video); cam.error = 'Hand tracking could not start in this browser.'; return false; }
  if (!on || stream !== mine) return false; let last = 0;
  pose.onResults((r) => {
    const L = r.poseLandmarks, now = performance.now(); if (last) cam.fps += (1000 / Math.max(1, now - last) - cam.fps) * 0.1; last = now; cam.seen = !!L; const asp = video.videoWidth / video.videoHeight || 4 / 3;
    [[13, 15, 19], [14, 16, 20]].forEach(([e, w, i], k) => {
      if (!L || (L[w].visibility ?? 1) < 0.35) { hands[k] = null; return; }
      const mx = (p) => 1 - p.x, ex = (mx(L[w]) - mx(L[e])) * asp, ey = L[w].y - L[e].y, len = Math.hypot(ex, ey) || 1, dx = ex / len, dy = ey / len, hx = (mx(L[w]) + mx(L[i])) / 2, hy = (L[w].y + L[i].y) / 2, o = hands[k], s = o ? 0.75 : 1;
      hands[k] = { x: o ? o.x + (hx - o.x) * s : hx, y: o ? o.y + (hy - o.y) * s : hy, dx: o ? o.dx + (dx - o.dx) * 0.6 : dx, dy: o ? o.dy + (dy - o.dy) * 0.6 : dy };
    }); onHands();
  });
  const step = async () => { if (!on || stream !== mine) return; if (!busy && video.readyState >= 2 && !document.hidden) { busy = true; try { await pose.send({ image: video }); } catch { /* skipped frame */ } busy = false; } if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(step); else requestAnimationFrame(step); };
  step(); return true;
}
export function stopCamera(video) { on = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; hands[0] = hands[1] = null; cam.seen = false; }
