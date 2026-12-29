import type { HexPosition } from "@bibliothecadao/types";
import { playSound } from "@/audio/sound-cues";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import {
  catchFish,
  getBlockTimestamp,
  caughtSpecies,
  keepFish,
  secondsBeforeBite,
  fishTier,
  type Angler,
  waitingCatch,
  type CaughtFish,
  type StandingPlot,
} from "@bibliothecadao/eternum";
import { type ActionFailure, actionFailure } from "@/ui/features/event-feed/notify";
import { words } from "@/ui/design-system/kit/words";
import type { FishingPhase, FishingScene } from "@/three/scenes/fishing-scene";

const buzz = (ms: number) => {
  if (useWorldAppearanceStore.getState().haptics) navigator.vibrate?.(ms);
};

export class FishingLine implements FishingScene {
  phase: FishingPhase = { kind: "ready" };
  elapsed = 0;
  fresh = false;
  busy = false;
  failure?: ActionFailure;
  early = false;
  private catch?: CaughtFish;
  get waiting() {
    return waitingCatch(this.angler) !== undefined;
  }
  private started = 0;
  private down?: number | "space";
  private wait = 0;
  private nibbles = 0;
  private tugs = 0;
  private plopped = false;
  private heldSince = 0;
  private active = false;

  constructor(
    readonly angler: Angler,
    readonly pond: StandingPlot,
    private readonly redraw: () => void,
    readonly leave: () => void,
  ) {}

  mount() {
    this.active = true;
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    const onControls = (event: Event) =>
      event.target instanceof Element && event.target.closest("button, [data-jetty-list]");
    window.addEventListener(
      "touchstart",
      (event) => {
        if (!onControls(event)) event.preventDefault();
      },
      { ...options, passive: false },
    );
    window.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || onControls(e)) return;
        e.stopPropagation();
        this.press(e.pointerId);
      },
      options,
    );
    window.addEventListener(
      "pointerup",
      (e) => {
        if (this.down !== e.pointerId) return;
        e.stopPropagation();
        this.release();
      },
      options,
    );
    window.addEventListener(
      "pointercancel",
      (e) => {
        if (this.down === e.pointerId) this.cancel();
      },
      options,
    );
    window.addEventListener("blur", () => this.cancel(), options);
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code !== "Space" && e.key !== "Escape") return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.key === "Escape") this.leave();
        else this.press("space");
      },
      options,
    );
    window.addEventListener(
      "keyup",
      (e) => {
        if (e.code === "Space" && this.down === "space") this.release();
      },
      options,
    );
    return () => {
      this.active = false;
      events.abort();
    };
  }

  private cancel() {
    this.down = undefined;
    if (this.phase.kind === "aiming") this.change({ kind: "ready" });
  }

  private change(phase: FishingPhase) {
    this.phase = phase;
    this.started = performance.now();
    this.elapsed = 0;
    this.redraw();
  }

  private press(id: number | "space") {
    if (this.down !== undefined || this.busy) return;
    this.down = id;
    this.heldSince = performance.now();
    const phase = this.phase;
    if (phase.kind === "ready") {
      this.failure = undefined;
      this.early = false;
      this.catch = undefined;
      this.change({ kind: "aiming", reach: 0 });
    } else if (phase.kind === "waiting" || phase.kind === "nibble") {
      this.early = true;
      this.change({ kind: "missed", reach: phase.reach });
    } else if (phase.kind === "bite") {
      if (performance.now() - this.started > 950) this.change({ kind: "missed", reach: phase.reach });
      else void this.hook(phase.reach);
    }
  }

  private remaining() {
    return secondsBeforeBite(this.angler, getBlockTimestamp().currentBlockTimestamp);
  }

  private release() {
    this.down = undefined;
    if (this.phase.kind !== "aiming") return;
    this.nibbles = 1 + Math.floor(Math.random() * 3);
    this.wait = Math.max(2 + Math.random() * 2.5, this.remaining() - this.nibbles);
    this.plopped = false;
    playSound("ui.msg_send");
    this.change({ kind: "waiting", reach: this.reach() });
  }

  private reach() {
    return Math.max(0, Math.min(1, (performance.now() - this.started - 150) / 1250));
  }

  step = (now: number) => {
    const phase = this.phase;
    this.elapsed = (now - this.started) / 1000;
    if (this.busy) return this;
    switch (phase.kind) {
      case "aiming":
        phase.reach = this.reach();
        break;
      case "waiting":
      case "nibble":
        this.watchFloat(phase.reach);
        break;
      case "bite":
        if (this.elapsed >= 0.95) this.change({ kind: "missed", reach: phase.reach });
        break;
      case "tug":
        if (phase.ring === "red" && this.elapsed >= 1.4 && this.down === undefined)
          this.change({ ...phase, ring: "green" });
        if (phase.ring === "green" && this.down !== undefined && now - this.heldSince >= 1600) this.pull(phase.reach);
        break;
      case "landed":
        if (this.elapsed >= 1.5 && !this.waiting) this.finish(true);
        break;
      case "missed":
      case "kept":
      case "released":
        if (this.elapsed >= 0.7) this.change({ kind: "ready" });
        break;
    }
    return this;
  };

  private watchFloat(reach: number) {
    if (!this.plopped && this.elapsed >= 0.35) {
      playSound("resource.collect.fish");
      this.plopped = true;
    }
    if (this.elapsed < this.wait) return;
    if (this.nibbles > 0) {
      this.nibbles--;
      this.wait = 0.9 + Math.random() * 0.7;
      this.change({ kind: "nibble", reach });
      playSound("ui.point");
      buzz(12);
    } else if (this.remaining() === 0) {
      this.change({ kind: "bite", reach });
      playSound("ui.msg_receive");
      buzz(40);
    }
  }

  private async hook(reach: number) {
    const known = caughtSpecies(this.angler);
    this.busy = true;
    this.redraw();
    try {
      const landed = await catchFish(this.angler, this.pond);
      if (!this.active) return;
      this.catch = landed;
      this.fresh = !(known & (1 << (landed.species - 1)));
      this.tugs = fishTier(landed) === 0 ? 0 : 2;
      this.pull(reach);
    } catch (error) {
      this.failure = actionFailure(error, words.fishing.failed);
      this.change({ kind: "ready" });
    } finally {
      this.busy = false;
      this.redraw();
    }
  }

  private pull(reach: number) {
    if (this.tugs > 0) {
      this.tugs--;
      playSound("ui.shovel");
      this.change({ kind: "tug", reach, ring: "red" });
      return;
    }
    const fish = this.catch!;
    playSound(this.fresh || fishTier(fish) === 2 ? "ui.levelup" : "shop.reward");
    this.change({ kind: "landed", reach, fish });
  }

  async swap(pond: HexPosition, room: number) {
    if (this.busy || !this.waiting) return;
    this.busy = true;
    this.redraw();
    try {
      await keepFish(this.angler, pond, room);
      if (this.active) this.finish(true);
    } catch (error) {
      this.failure = actionFailure(error, words.fishing.failed);
    } finally {
      this.busy = false;
      this.redraw();
    }
  }

  finish(kept: boolean) {
    this.failure = undefined;
    playSound("resource.collect.fish");
    if (kept) buzz(20);
    this.change({ kind: kept ? "kept" : "released", fish: this.catch! });
  }
}
