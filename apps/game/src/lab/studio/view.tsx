import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import type { StudioKey, StudioPose } from "./camera-path";
import { createStudioBridge, STUDIO_TROOPS, type StudioBridge } from "./bridge";
import { STUDIO_DEFEAT, StudioStage } from "./stage";
import { STUDIO_FRAMES, STUDIO_LIGHTS, STUDIO_TAKES, isStudioTake, type StudioFrame, type StudioLight } from "./takes";
import { isStudioRealmKit } from "./fixture";
import { mountStudio, type MountedStudio } from "./world";
import "./view.css";

type StudioWindow = Window & { __studio?: StudioBridge };

const KEY_SPACING_SECONDS = 2;
const RISE_STEPS = [30, 60, 90, 100];

export function StudioLabView() {
  const [params, setParams] = useSearchParams();
  const clean = params.get("clean") === "1";
  const held = useRef(params.get("hold") === "1");
  const frame: StudioFrame = params.get("frame") === "portrait" ? "portrait" : "landscape";
  const stageBox = useRef<HTMLDivElement>(null);
  const studio = useRef<{ stage: StudioStage; bridge: StudioBridge } | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [take, setTake] = useState<string | null>(null);
  const [keys, setKeys] = useState<StudioKey[]>([]);
  const [fov, setFov] = useState(34);
  const [bokeh, setBokeh] = useState(0);
  const [light, setLight] = useState<StudioLight>("noon");
  const setQuery = (changes: Record<string, string | null>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) next.delete(name);
          else next.set(name, value);
        }
        return next;
      },
      { replace: true },
    );
  const setClean = (on: boolean) => setQuery({ clean: on ? "1" : null, capture: on ? "1" : null });
  const viewControls = useRef({ setClean, setTake, frame });
  viewControls.current = { setClean, setTake, frame };
  const firstTake = useRef(params.get("take"));
  const realmKit = useRef(params.get("realm"));

  useEffect(() => {
    let active = true;
    let mounted: MountedStudio | null = null;
    const stage = new StudioStage(
      (name, args) => studio.current?.bridge.trigger(name, args),
      isStudioRealmKit(realmKit.current) ? realmKit.current : "base",
    );
    void mountStudio(stageBox.current!, stage, { held: held.current })
      .then((result) => {
        mounted = result;
        if (!active) return result.dispose();
        const bridge = createStudioBridge(stage, result.world, {
          setClean: (on) => viewControls.current.setClean(on),
          setTake: (name) => {
            viewControls.current.setTake(name);
            if (name !== null) return;
            setFov(stage.pose().fov);
            setBokeh(stage.pose().bokeh ?? 0);
          },
          setLight,
          frame: () => viewControls.current.frame,
        });
        studio.current = { stage, bridge };
        (window as StudioWindow).__studio = bridge;
        setFov(stage.pose().fov);
        setReady(true);
        const opening = firstTake.current;
        firstTake.current = null;
        if (isStudioTake(opening)) void bridge.take(opening);
      })
      .catch((reason) => active && setError(String(reason)));
    return () => {
      active = false;
      studio.current = null;
      delete (window as StudioWindow).__studio;
      mounted?.dispose();
    };
  }, []);

  useStudioKeys(studio, () => setClean(!clean));
  const bridge = ready ? studio.current?.bridge : undefined;

  const markKey = () => {
    const pose = studio.current?.stage.pose();
    if (!pose) return;
    setKeys((current) => [...current, { t: current.length * KEY_SPACING_SECONDS, ...pose }]);
  };

  return (
    <main className="studio-lab" data-ready={ready} data-take={take ?? "idle"} data-frame={frame} data-studio-lab>
      <div ref={stageBox} className={`studio-frame studio-frame-${frame}`} aria-label="Studio world" />
      {!clean && (
        <aside className="studio-panel" aria-label="Studio controls">
          <h1>Studio</h1>
          <p role="status">{error ?? (!ready ? "Building the set…" : take ? `Rolling · ${take}` : "Ready to roll")}</p>

          <Section title="Frame">
            <div className="studio-row">
              {(Object.keys(STUDIO_FRAMES) as StudioFrame[]).map((name) => (
                <button
                  key={name}
                  aria-pressed={frame === name}
                  onClick={() => setQuery({ frame: name === "landscape" ? null : name })}
                >
                  {STUDIO_FRAMES[name].label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Takes">
            {Object.entries(STUDIO_TAKES).map(([name, entry]) => (
              <button
                key={name}
                className="primary"
                disabled={!bridge}
                title={entry.shot}
                onClick={() => void bridge?.take(name)}
              >
                {entry.label}
              </button>
            ))}
          </Section>

          <Section title="Moments">
            <button
              disabled={!bridge}
              onClick={() => {
                const progress = studio.current?.stage.status().hyperstructureProgress ?? 0;
                bridge?.trigger("rise", { progress: RISE_STEPS.find((step) => step > progress) ?? 100 });
              }}
            >
              Raise the Hyperstructure
            </button>
            <button disabled={!bridge} onClick={() => bridge?.trigger("attack")}>
              Attack
            </button>
            <button disabled={!bridge} onClick={() => bridge?.trigger("attack", { result: STUDIO_DEFEAT })}>
              Defender falls
            </button>
            <button disabled={!bridge} onClick={() => bridge?.trigger("realm")}>
              Realm's next tier
            </button>
            <button disabled={!bridge} onClick={() => bridge?.trigger("strike")}>
              Lightning
            </button>
            <button disabled={!bridge} onClick={() => bridge?.reset()}>
              Reset the set
            </button>
          </Section>

          <Section title="Armies">
            {(["attacker", "defender"] as const).map((side) => (
              <label key={side}>
                {side === "attacker" ? "Attacker" : "Defender"}
                <select
                  aria-label={`${side} troop`}
                  disabled={!bridge}
                  defaultValue={side === "attacker" ? "knight:1" : "archer:1"}
                  onChange={(event) => {
                    const [type, tier] = event.target.value.split(":");
                    bridge?.troops({ [side]: { type, tier: Number(tier) } } as Parameters<StudioBridge["troops"]>[0]);
                  }}
                >
                  {Object.keys(STUDIO_TROOPS).flatMap((type) =>
                    [1, 2, 3].map((tier) => (
                      <option key={`${type}:${tier}`} value={`${type}:${tier}`}>
                        {type[0].toUpperCase() + type.slice(1)} · T{tier}
                      </option>
                    )),
                  )}
                </select>
              </label>
            ))}
          </Section>

          <Section title="Camera">
            <label>
              Lens · {Math.round(fov)}°
              <input
                type="range"
                min={15}
                max={60}
                value={fov}
                disabled={!bridge}
                onChange={(event) => {
                  setFov(Number(event.target.value));
                  bridge?.pose({ fov: Number(event.target.value) });
                }}
              />
            </label>
            <label>
              Lens blur · {bokeh.toFixed(1)}
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={bokeh}
                disabled={!bridge}
                onChange={(event) => {
                  setBokeh(Number(event.target.value));
                  bridge?.pose({ bokeh: Number(event.target.value) });
                }}
              />
            </label>
            <div className="studio-row">
              <button disabled={!bridge} onClick={markKey}>
                Mark key
              </button>
              <button disabled={!bridge || keys.length < 2} onClick={() => void bridge?.path({ keys })}>
                Play {keys.length} keys
              </button>
              <button disabled={keys.length === 0} onClick={() => setKeys([])}>
                Clear
              </button>
            </div>
            <button
              disabled={keys.length === 0}
              onClick={() => void navigator.clipboard?.writeText(JSON.stringify({ keys: keys.map(roundKey) }))}
            >
              Copy the path
            </button>
          </Section>

          <Section title="Light">
            <label>
              Time of day
              <select
                aria-label="Time of day"
                disabled={!bridge}
                value={light}
                onChange={(event) => bridge?.light(event.target.value as StudioLight)}
              >
                {Object.keys(STUDIO_LIGHTS).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Weather
              <select
                aria-label="Weather"
                disabled={!bridge}
                onChange={(event) => bridge?.weather(event.target.value as Parameters<StudioBridge["weather"]>[0])}
              >
                {["sunny", "cloudy", "rainy", "stormy"].map((weather) => (
                  <option key={weather}>{weather}</option>
                ))}
              </select>
            </label>
            <label>
              World speed
              <select
                aria-label="World speed"
                disabled={!bridge}
                defaultValue="1"
                onChange={(event) => bridge?.time({ scale: Number(event.target.value) })}
              >
                {["0.25", "0.5", "1", "2"].map((scale) => (
                  <option key={scale} value={scale}>
                    {scale}×
                  </option>
                ))}
              </select>
            </label>
          </Section>

          <p className="studio-help">
            Drag orbits, right-drag pans, the wheel zooms. WASD moves, Q/E turns, R/F tilts, Z/X zooms. H hides this
            panel.
          </p>
        </aside>
      )}
    </main>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="studio-section">
    <h2>{title}</h2>
    {children}
  </section>
);

const roundKey = (key: StudioKey) =>
  Object.fromEntries(
    Object.entries(key).map(([name, value]) => [
      name,
      Array.isArray(value)
        ? value.map((part) => Number(part.toFixed(2)))
        : typeof value === "number"
          ? Number(value.toFixed(2))
          : value,
    ]),
  );

const KEY_MOVES: Record<string, (pose: StudioPose) => Partial<StudioPose>> = {
  KeyW: (pose) => ({ target: shift(pose, 0, -1) }),
  KeyS: (pose) => ({ target: shift(pose, 0, 1) }),
  KeyA: (pose) => ({ target: shift(pose, -1, 0) }),
  KeyD: (pose) => ({ target: shift(pose, 1, 0) }),
  KeyQ: (pose) => ({ turn: pose.turn - 3 }),
  KeyE: (pose) => ({ turn: pose.turn + 3 }),
  KeyR: (pose) => ({ tilt: Math.max(0, pose.tilt - 2) }),
  KeyF: (pose) => ({ tilt: Math.min(88, pose.tilt + 2) }),
  KeyZ: (pose) => ({ distance: pose.distance * 0.94 }),
  KeyX: (pose) => ({ distance: pose.distance / 0.94 }),
};

/** One step of the target across the ground, said from where the camera looks: forward is away from it. */
function shift(pose: StudioPose, right: number, back: number): [number, number, number] {
  const turn = (pose.turn * Math.PI) / 180;
  const step = Math.max(0.15, pose.distance * 0.03);
  const [x, y, z] = pose.target;
  return [
    x + (Math.cos(turn) * right - Math.sin(turn) * back) * step,
    y,
    z + (Math.sin(turn) * right + Math.cos(turn) * back) * step,
  ];
}

function useStudioKeys(
  studio: React.RefObject<{ stage: StudioStage; bridge: StudioBridge } | null>,
  toggleClean: () => void,
) {
  const toggle = useRef(toggleClean);
  toggle.current = toggleClean;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if (event.code === "KeyH") return toggle.current();
      const move = KEY_MOVES[event.code];
      const stage = studio.current?.stage;
      if (!move || !stage || stage.status().playing) return;
      studio.current?.bridge.pose(move(stage.pose()));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studio]);
}
