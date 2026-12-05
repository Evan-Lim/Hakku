"use client";

// Short sounds so people know the mic heard their tap: a rising "ding-ding" when it starts listening,
// a falling one when it stops. Made with Web Audio (no sound files); phones also get a tiny vibration.

let ctx: AudioContext | null = null;

function tone(ac: AudioContext, freq: number, start: number, dur: number, vol = 0.18) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

export function chime(kind: "start" | "stop" | "error") {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime + 0.01;
    if (kind === "start") {
      tone(ctx, 660, t, 0.12);
      tone(ctx, 990, t + 0.1, 0.16);
    } else if (kind === "stop") {
      tone(ctx, 880, t, 0.1, 0.14);
      tone(ctx, 587, t + 0.09, 0.16, 0.14);
    } else {
      tone(ctx, 330, t, 0.22, 0.12);
    }
    navigator.vibrate?.(kind === "start" ? 30 : kind === "stop" ? [20, 40, 20] : 80);
  } catch {
    /* sound is a nice-to-have */
  }
}
