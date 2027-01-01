// Camera play: MediaPipe Pose finds the arms, each forearm becomes a blade. Video stays on the device.
let pose = null, stream = null, busy = false, on = false;
export const hands = [null, null]; // { x, y, dx, dy } measured in shoulder widths from the chest, so distance does not matter
/** fit: what the player should do. shot: when the current picture was taken (ms), so hits are judged at the moment you moved. */
export const cam = { error: '', seen: false, fps: 0, fit: 'look', shot: 0, gain: 1 };
const HOLD = 220; // keep a blade alive this long when a fast swing blurs the hand
const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
export async function startCamera(video, onHands) {
  cam.error = '';
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 } }, audio: false }); }
  catch (e) { cam.error = e.name === 'NotAllowedError' ? 'Camera access is off. Allow it in the browser to play with your hands.' : 'No camera found on this device.'; return false; }
  video.srcObject = stream; await video.play(); on = true; const mine = stream;
  try {
    if (!pose) { if (!window.Pose) await load('lib/pose/pose.js'); pose = new window.Pose({ locateFile: (f) => 'lib/pose/' + f }); pose.setOptions({ modelComplexity: 0, smoothLandmarks: false, enableSegmentation: false, selfieMode: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.4 }); await pose.initialize(); }
  } catch { stopCamera(video); cam.error = 'Hand tracking could not start in this browser.'; return false; }
  if (!on || stream !== mine) return false; let last = 0, body = null, fitAt = 0, fitNew = ''; const lost = [0, 0]; cam.fit = 'look';
  pose.onResults((r) => {
    const L = r.poseLandmarks, now = performance.now(); if (last) cam.fps += (1000 / Math.max(1, now - last) - cam.fps) * 0.1; last = now; cam.seen = !!L; const asp = video.videoWidth / video.videoHeight || 4 / 3;
    if (L) { // the shoulders are the ruler: centre and size of the player, followed slowly
      const a = L[11], b = L[12], w = Math.max(0.05, Math.hypot((a.x - b.x) * asp, a.y - b.y)), m = { x: 1 - (a.x + b.x) / 2, y: (a.y + b.y) / 2, w }; if (!body) body = m; else { const k = Math.min(1, 0.06 + Math.abs(m.x - body.x) * 0.5); body.x += (m.x - body.x) * k; body.y += (m.y - body.y) * k; body.w += (m.w - body.w) * (m.w > body.w ? 0.12 : 0.03); } }
    if (body) cam.gain = Math.max(1, body.w / 0.3); // close to the camera, smaller moves are enough, so hands stay in the picture
    [[13, 15, 19, 11], [14, 16, 20, 12]].forEach(([e, w, f, sh], k) => {
      const o = hands[k]; if (!L || (L[w].visibility ?? 1) < 0.25) { lost[k] ||= now; if (now - lost[k] > HOLD) hands[k] = null; return; } lost[k] = 0;
      const px = (p) => (1 - p.x - body.x) * asp / body.w, py = (p) => (p.y - body.y) / body.w, x = (px(L[w]) + px(L[f])) / 2, y = (py(L[w]) + py(L[f])) / 2;
      const from = (L[e].visibility ?? 1) > 0.3 ? L[e] : L[sh], ex = px(L[w]) - px(from), ey = py(L[w]) - py(from), len = Math.hypot(ex, ey), dx = len > 0.12 ? ex / len : o ? o.dx : 0, dy = len > 0.12 ? ey / len : o ? o.dy : -1; // no elbow in view: point away from the shoulder
      if (!o) { hands[k] = { x, y, dx, dy }; return; } const q = Math.min(1, 0.6 + Math.hypot(x - o.x, y - o.y) * 1.5); hands[k] = { x: o.x + (x - o.x) * q, y: o.y + (y - o.y) * q, dx: o.dx + (dx - o.dx) * 0.65, dy: o.dy + (dy - o.dy) * 0.65 }; // steady at rest, instant in a swing
    });
    const fit = !L ? 'look' : body.w > 0.66 || Math.min(1 - L[11].x, 1 - L[12].x) < 0.02 || Math.max(1 - L[11].x, 1 - L[12].x) > 0.98 ? 'back' : body.w < 0.1 ? 'closer' : hands[0] && hands[1] ? 'ok' : 'hands';
    if (fit !== fitNew) { fitNew = fit; fitAt = now; } if (cam.fit !== fitNew && now - fitAt > 450) cam.fit = fitNew; onHands();
  });
  const step = async (n, meta) => { if (!on || stream !== mine) return; if (!busy && video.readyState >= 2 && !document.hidden) { busy = true; const t = performance.now(), c = meta?.captureTime; const shot = c && t - c > 0 && t - c < 500 ? c : t - 50; cam.shot = shot; try { await pose.send({ image: video }); } catch { /* skipped frame */ } busy = false; } if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(step); else requestAnimationFrame(step); };
  step(); return true;
}
export function stopCamera(video) { on = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; hands[0] = hands[1] = null; cam.seen = false; cam.fit = 'look'; }
