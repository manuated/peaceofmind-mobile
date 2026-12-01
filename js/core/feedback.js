// Feedback sensoriale minimale al completamento di una task (suono morbido + micro-animazione).

let sharedAudioCtx = null;

function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playTaskCompleteSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Accordo ascendente limpido e discreto (stile iOS / Notion zen chime: D5 -> A5)
    const tones = [
      { freq: 587.33, start: 0.0, dur: 0.16, peak: 0.085, type: 'sine' },
      { freq: 880.00, start: 0.065, dur: 0.24, peak: 0.095, type: 'sine' },
      { freq: 1174.66, start: 0.11, dur: 0.22, peak: 0.035, type: 'triangle' }
    ];

    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = t.type;
      osc.frequency.setValueAtTime(t.freq, now + t.start);

      gain.gain.setValueAtTime(0.0001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(t.peak, now + t.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
  } catch {
    // Audio non bloccante
  }
}

export function triggerTaskCompleteBurst(anchorEl) {
  if (typeof document === 'undefined') return;
  if (document.body?.dataset.motion === 'none') return;

  let cx = window.innerWidth / 2;
  let cy = window.innerHeight / 2;
  if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
    const r = anchorEl.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
    }
  }

  const host = document.createElement('div');
  host.className = 'task-complete-burst';
  host.style.left = `${Math.round(cx)}px`;
  host.style.top = `${Math.round(cy)}px`;

  const ring = document.createElement('span');
  ring.className = 'tcb-ring';
  host.appendChild(ring);

  for (let i = 0; i < 6; i++) {
    const spark = document.createElement('span');
    spark.className = 'tcb-spark';
    spark.style.setProperty('--ang', `${i * 60}deg`);
    host.appendChild(spark);
  }

  document.body.appendChild(host);
  setTimeout(() => host.remove(), 520);
}
