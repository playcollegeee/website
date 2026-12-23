// 創角畫面的 8 位元音效：用 Web Audio 直接合成，沒有音檔。只在使用者操作時發聲。
type Note = [freq: number, at: number, len: number];
const SOUNDS = {
  move: [[660, 0, 0.05]],
  pick: [[523, 0, 0.05], [784, 0.05, 0.09]],
  back: [[440, 0, 0.05], [330, 0.05, 0.08]],
  next: [[523, 0, 0.07], [659, 0.07, 0.07], [784, 0.14, 0.14]],
  item: [[659, 0, 0.09], [784, 0.09, 0.09], [988, 0.18, 0.09], [1319, 0.27, 0.3]],
  fanfare: [[523, 0, 0.12], [523, 0.14, 0.08], [523, 0.24, 0.08], [698, 0.34, 0.2], [587, 0.56, 0.12], [698, 0.7, 0.12], [784, 0.84, 0.5]],
} satisfies Record<string, Note[]>;
export type Sound = keyof typeof SOUNDS;

let ctx: AudioContext | null = null;
export function playSound(name: Sound) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const [freq, at, len] of SOUNDS[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.045, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.0005, t0 + at + len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + len + 0.02);
    }
  } catch {
    // 瀏覽器不支援就安靜地玩
  }
}
