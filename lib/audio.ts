// A single AudioContext per page. Section transitions only change the bus gains.
type Bed = "tide" | "breeze" | "palms" | "evening";
type Detail = "hull" | "harbor" | "gulls";
const beds: Bed[] = ["tide", "breeze", "palms", "evening"];
const details: Detail[] = ["hull", "harbor", "gulls"];

export const initialVolume = 0.54;

export class AmbientSoundEngine {
  private context?: AudioContext;
  private master?: GainNode;
  private layers = new Map<Bed | Detail, GainNode>();
  private loaded?: Promise<void>;
  private timers = new Set<number>();
  private level = initialVolume;
  private native?: HTMLAudioElement;
  private ramp = 0;
  private request = 0;
  private enabled = false;
  private talking = false;
  private scene = 0;
  private country = "japan";
  private closed = false;

  private after(time: number, fn: () => void) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.closed) fn();
    }, time * 1000);
    this.timers.add(id);
  }
  private async load(name: Bed | Detail) {
    const ctx = this.context!;
    const response = await fetch("/audio/" + name + ".mp3");
    if (!response.ok) throw new Error("Missing sound " + name);
    const audio = await ctx.decodeAudioData(await response.arrayBuffer());
    if (this.closed || this.layers.has(name)) return;
    const layer = ctx.createGain();
    layer.gain.value = 0;
    layer.connect(this.master!);
    this.layers.set(name, layer);
    this.mix(name);
    const loop = beds.includes(name as Bed),
      fade = loop ? 2 : 0.3;
    let next = ctx.currentTime;
    let first = true;
    const play = () => {
      if (this.closed) return;
      if (ctx.state !== "running") {
        this.after(1, play);
        return;
      }
      const now = ctx.currentTime;
      if (next - now > 1) {
        this.after(next - now - 0.5, play);
        return;
      }
      const src = ctx.createBufferSource(),
        gain = ctx.createGain();
      src.buffer = audio;
      const pan = ctx.createStereoPanner?.();
      if (pan) pan.pan.value = loop ? 0 : Math.random() * 1.2 - 0.6;
      const start = Math.max(next, now),
        end = start + audio.duration;
      // Only the master fades the first wave. Keep crossfades at loop seams.
      if (name === "tide" && first) {
        gain.gain.setValueAtTime(1, start);
      } else {
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(1, start + fade);
      }
      first = false;
      gain.gain.setValueAtTime(1, end - fade);
      gain.gain.linearRampToValueAtTime(0, end);
      src.connect(gain);
      if (pan) gain.connect(pan).connect(layer);
      else gain.connect(layer);
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
        pan?.disconnect();
      };
      src.start(start);
      next = loop
        ? end - fade
        : end + (name === "gulls" ? 44 : 18) + Math.random() * 47;
      this.after(next - now - 0.5, play);
    };
    if (loop) play();
    else this.after(8 + Math.random() * 25, play);
  }
  private mix(added?: Bed | Detail) {
    if (!this.context || this.closed) return;
    const x = this.scene,
      tropical = ["indonesia", "thailand", "singapore"].includes(this.country);
    const night = Math.max(0, Math.min(1, x - 4.7));
    const near = (at: number) => Math.max(0, 1 - Math.abs(x - at));
    const dock = Math.max(near(0), near(2), near(4), near(6));
    const gains = {
      tide:
        0.66 -
        0.26 * night -
        (this.country === "switzerland" ? 0.13 * near(0) : 0),
      breeze: 0.133 + near(3) * 0.05,
      palms: 0.095 * Math.max(near(1), tropical ? near(0) : 0),
      evening: 0.047 * night,
      hull: 0.069,
      harbor: 0.067 * dock,
      gulls: 0.047 * (1 - night),
    };
    const now = this.context.currentTime;
    this.layers.forEach((layer, k) => {
      if (k === added) layer.gain.setValueAtTime(gains[k], now);
      else if (!added) layer.gain.setTargetAtTime(gains[k], now, 0.7);
    });
  }
  environment(scene: number, country: string) {
    if (country === this.country && Math.abs(scene - this.scene) < 0.005)
      return;
    this.scene = scene;
    this.country = country;
    this.mix();
  }
  private volume(seconds = 0.15) {
    const target = this.enabled ? this.level * (this.talking ? 0.17 : 1) : 0;
    if (this.native) {
      cancelAnimationFrame(this.ramp);
      const el = this.native,
        from = el.volume,
        start = performance.now();
      const adjust = (now: number) => {
        const fraction = seconds
          ? Math.min(1, Math.max(0, (now - start) / (seconds * 1000)))
          : 1;
        el.volume = from + (target - from) * Math.sqrt(fraction);
        if (fraction < 1) this.ramp = requestAnimationFrame(adjust);
      };
      adjust(start);
      return;
    }
    if (!this.master || !this.context) return;
    const gain = this.master.gain,
      t = this.context.currentTime;
    const before = gain.value;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(before, t);
    if (seconds === 0) {
      gain.setValueAtTime(target, t);
      return;
    }
    if (seconds === 3) gain.linearRampToValueAtTime(target * 0.56, t + 0.19);
    gain.linearRampToValueAtTime(target, t + seconds);
  }
  setLevel(n: number) {
    this.level = n;
    this.volume();
  }
  duck(value: boolean) {
    this.talking = value;
    this.volume(value ? 0.36 : 1.2);
  }
  private async startLayers() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.context.destination);
    }
    const ctx = this.context;
    // Some browsers leave resume pending indefinitely when audio is restricted.
    let timeout = 0;
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<never>((_, reject) => {
          timeout = window.setTimeout(
            () => reject(new Error("Ocean output suspended")),
            1800,
          );
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
    if (!this.enabled || this.closed) return;
    if (ctx.state !== "running") throw new Error("Ocean output suspended");
    this.loaded ??= this.load("tide").then(() => {
      if (this.closed) return;
      for (const key of [...beds.slice(1), ...details]) {
        // A failed optional effect must not interrupt the tide.
        void this.load(key).catch(() => undefined);
      }
    });
    await this.loaded;
  }
  private releaseLayers() {
    this.timers.forEach((id) => window.clearTimeout(id));
    this.timers.clear();
    this.master?.disconnect();
    if (this.context && this.context.state !== "closed")
      void this.context.close();
  }
  async start() {
    if (this.closed) throw new Error("Audio engine closed");
    const attempt = ++this.request;
    this.enabled = true;
    if (!this.native) {
      try {
        await this.startLayers();
      } catch {
        if (attempt !== this.request) return;
        this.releaseLayers();
        // Native media playback is also available when Web Audio is blocked.
        this.native = new Audio("/audio/tide.mp3");
        this.native.loop = true;
        this.native.volume = 0;
      }
    }
    if (attempt !== this.request) return;
    if (this.native) await this.native.play();
    if (attempt === this.request) {
      this.volume(3);
      if (document.hidden) this.visibility();
    }
  }
  stop() {
    this.request++;
    this.enabled = false;
    this.volume(0);
    if (this.native) this.native.pause();
    else if (this.context?.state === "running") void this.context.suspend();
  }
  visibility() {
    if (!this.enabled) return;
    if (this.native) {
      if (document.hidden) this.native.pause();
      else void this.native.play().catch(() => this.stop());
    } else if (this.context) {
      if (document.hidden) void this.context.suspend();
      else void this.context.resume();
    }
  }
  destroy() {
    this.closed = true;
    this.stop();
    this.releaseLayers();
    if (this.native) this.native.removeAttribute("src");
  }
}
