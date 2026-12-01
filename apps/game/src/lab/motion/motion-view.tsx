import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { mountMotionLab, type MotionLabHandle, type MotionLabStatus } from "@/three/debug/motion-lab-renderer";
import { BIOMES_LAB_BIOMES } from "../biomes/biomes-lab-catalog";
import { ChoiceButton } from "../choice-button";
import { MOTION_SUBJECTS, readMotionSettings, writeMotionSettings, type MotionSettings } from "./motion-catalog";
import "../lab-world.css";

const STATUS_REFRESH_MS = 250;
const CASTS = [
  { kind: "troop", title: "Troops" },
  { kind: "beast", title: "Beasts" },
] as const;

declare global {
  interface Window {
    __motionLab?: { status(): MotionLabStatus | null };
  }
}

export function MotionView() {
  const [search, setSearch] = useSearchParams();
  const settings = readMotionSettings(search);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<MotionLabHandle | null>(null);
  const latestRef = useRef(settings);
  latestRef.current = settings;
  const [status, setStatus] = useState<MotionLabStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void mountMotionLab(stageRef.current!, latestRef.current, controller.signal)
      .then((handle) => {
        if (controller.signal.aborted) return handle.dispose();
        handleRef.current = handle;
        return handle.update(latestRef.current);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      });
    window.__motionLab = { status: () => handleRef.current?.status() ?? null };
    const timer = window.setInterval(() => setStatus(handleRef.current?.status() ?? null), STATUS_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      delete window.__motionLab;
      controller.abort();
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, []);

  const searchKey = search.toString();
  useEffect(() => {
    handleRef.current?.update(latestRef.current).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause));
    });
  }, [searchKey]);

  const change = (patch: Partial<MotionSettings>) =>
    setSearch(writeMotionSettings({ ...settings, ...patch }), { replace: true });
  const standing = status?.subject === settings.subject.id;

  return (
    <div
      className="lab-world"
      data-debug-route="motion"
      data-ready={standing ? "true" : "false"}
      data-subject={status?.subject ?? ""}
      data-clip={status?.clip ?? ""}
    >
      <div ref={stageRef} className="lab-world-stage" />
      <aside className="lab-world-rail" aria-label="Motion lab controls">
        {CASTS.map(({ kind, title }) => (
          <section key={kind} aria-label={title}>
            <h2>{title}</h2>
            {MOTION_SUBJECTS.filter((subject) => subject.kind === kind).map((subject) => (
              <ChoiceButton
                key={subject.id}
                pressed={settings.subject.id === subject.id}
                onClick={() => change({ subject, clip: settings.clip })}
              >
                {subject.name}
              </ChoiceButton>
            ))}
          </section>
        ))}
        <section aria-label="Animation">
          <h2>{`Animation (${standing ? status.clips.length : "…"})`}</h2>
          {standing &&
            status.clips.map((clip) => (
              <ChoiceButton
                key={clip.name}
                pressed={status.clip === clip.name}
                onClick={() => change({ clip: clip.name })}
              >
                {`${clip.name} · ${clip.seconds.toFixed(1)} s`}
              </ChoiceButton>
            ))}
        </section>
        <section aria-label="Ground">
          <h2>Ground</h2>
          {BIOMES_LAB_BIOMES.map((biome) => (
            <ChoiceButton key={biome} pressed={settings.biome === biome} onClick={() => change({ biome })}>
              {biome}
            </ChoiceButton>
          ))}
        </section>
        <section aria-label="Frame" className="lab-world-readout">
          {error && <p role="alert">{error}</p>}
          {status && <p>{`${status.drawCalls} draws · ${status.triangles} triangles · played ${status.plays}×`}</p>}
          <p>Drag orbits, right-drag pans, the wheel zooms.</p>
        </section>
      </aside>
    </div>
  );
}
