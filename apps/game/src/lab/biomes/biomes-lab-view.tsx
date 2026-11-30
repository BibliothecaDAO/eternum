import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { mountBiomesLab, type BiomesLabHandle, type BiomesLabStats } from "@/three/debug/biomes-lab-renderer";
import {
  BIOMES_LAB_BEASTS,
  BIOMES_LAB_BIOMES,
  BIOMES_LAB_LAYERS,
  BIOMES_LAB_STRUCTURES,
  BIOMES_LAB_TIMES,
  BIOMES_LAB_TROOPS,
  readBiomesLabSettings,
  writeBiomesLabSettings,
  type BiomesLabSettings,
  type BiomesLabTime,
} from "./biomes-lab-catalog";
import "./biomes-lab-view.css";

const STATS_REFRESH_MS = 500;

type Toggle = "armies" | "beasts" | "structures" | "storm" | "mist" | "grid" | "check";

const SUBJECTS: readonly { toggle: Toggle; label: string }[] = [
  { toggle: "armies", label: `All armies (${BIOMES_LAB_TROOPS.length})` },
  { toggle: "beasts", label: `All beasts (${BIOMES_LAB_BEASTS.length})` },
  { toggle: "structures", label: `Structures & sites (${BIOMES_LAB_STRUCTURES.length})` },
];

const CHECKS: readonly { toggle: Toggle; label: string }[] = [
  { toggle: "storm", label: "Storm" },
  { toggle: "mist", label: "Mist border" },
  { toggle: "grid", label: "Hex overlay" },
  { toggle: "check", label: "Height-plane check" },
];

function ChoiceButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

export function BiomesLabView() {
  const [search, setSearch] = useSearchParams();
  const settings = readBiomesLabSettings(search);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<BiomesLabHandle | null>(null);
  const latestRef = useRef(settings);
  latestRef.current = settings;
  const [stats, setStats] = useState<BiomesLabStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void mountBiomesLab(stageRef.current!, latestRef.current, controller.signal)
      .then((handle) => {
        if (controller.signal.aborted) return handle.dispose();
        handleRef.current = handle;
        return handle.update(latestRef.current).then(() => setReady(true));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      });
    const timer = window.setInterval(() => setStats(handleRef.current?.stats() ?? null), STATS_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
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

  const change = (patch: Partial<BiomesLabSettings>) =>
    setSearch(writeBiomesLabSettings({ ...settings, ...patch }), { replace: true });
  const heightPlane = stats?.heightPlane;

  return (
    <div className="biomes-lab" data-debug-route="biomes" data-ready={ready ? "true" : "false"}>
      <div ref={stageRef} className="biomes-lab-stage" />
      <aside className="biomes-lab-rail" aria-label="Biomes lab controls">
        <section aria-label="Layer">
          <h2>Layer</h2>
          {BIOMES_LAB_LAYERS.map((layer) => (
            <ChoiceButton
              key={layer.depth}
              pressed={settings.layer === layer.depth}
              onClick={() => change({ layer: layer.depth })}
            >
              {layer.name}
            </ChoiceButton>
          ))}
        </section>
        <section aria-label="Biome">
          <h2>Biome</h2>
          <ChoiceButton pressed={settings.biome === "all"} onClick={() => change({ biome: "all" })}>
            {`All ${BIOMES_LAB_BIOMES.length}`}
          </ChoiceButton>
          {BIOMES_LAB_BIOMES.map((biome) => (
            <ChoiceButton key={biome} pressed={settings.biome === biome} onClick={() => change({ biome })}>
              {biome}
            </ChoiceButton>
          ))}
        </section>
        <section aria-label="Show">
          <h2>Show</h2>
          {SUBJECTS.map(({ toggle, label }) => (
            <ChoiceButton
              key={toggle}
              pressed={settings[toggle]}
              onClick={() => change({ [toggle]: !settings[toggle] })}
            >
              {label}
            </ChoiceButton>
          ))}
        </section>
        <section aria-label="Atmosphere">
          <h2>Atmosphere</h2>
          {(Object.keys(BIOMES_LAB_TIMES) as BiomesLabTime[]).map((time) => (
            <ChoiceButton key={time} pressed={settings.time === time} onClick={() => change({ time })}>
              {time}
            </ChoiceButton>
          ))}
        </section>
        <section aria-label="Checks">
          <h2>Checks</h2>
          {CHECKS.map(({ toggle, label }) => (
            <ChoiceButton
              key={toggle}
              pressed={settings[toggle]}
              onClick={() => change({ [toggle]: !settings[toggle] })}
            >
              {label}
            </ChoiceButton>
          ))}
          <ChoiceButton
            pressed={settings.camera === "ground"}
            onClick={() => change({ camera: settings.camera === "ground" ? "map" : "ground" })}
          >
            Ground camera
          </ChoiceButton>
        </section>
        <section aria-label="Frame" className="biomes-lab-readout">
          {error && <p role="alert">{error}</p>}
          {stats && <p>{`${stats.subjects} subjects · ${stats.drawCalls} draws · ${stats.triangles} triangles`}</p>}
          {heightPlane && (
            <p data-height-plane={heightPlane.pass ? "pass" : "fail"}>
              {heightPlane.worst
                ? `Height plane ${heightPlane.pass ? "PASS" : "FAIL"} · worst ${heightPlane.worst.label} ${heightPlane.worst.clearance.toFixed(2)}u over ${heightPlane.checked}`
                : "Height plane: nothing placed"}
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}
