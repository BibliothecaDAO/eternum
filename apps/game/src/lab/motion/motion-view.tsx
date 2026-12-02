import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { mountMotionLab, type MotionLabHandle, type MotionLabStatus } from "@/three/debug/motion-lab-renderer";
import { BIOMES_LAB_BIOMES } from "../biomes/biomes-lab-catalog";
import { ChoiceButton } from "../choice-button";
import {
  BEAST_REACH_RULES,
  FIGHT_PRESETS,
  MOTION_SUBJECTS,
  TROOP_SUBJECTS,
  defaultFight,
  fightKey,
  readMotionSettings,
  writeMotionSettings,
  type FightSettings,
  type MotionSettings,
} from "./motion-catalog";
import "../lab-world.css";

const STATUS_REFRESH_MS = 250;
const CASTS = [
  { kind: "troop", title: "Troops" },
  { kind: "beast", title: "Beasts" },
] as const;
const REACH_RULE_NAMES = { look: "By its look", troop: "By its guard's troop kind" } as const;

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
  const changeFight = (patch: Partial<FightSettings>) =>
    change({ fight: { ...(settings.fight ?? defaultFight()), ...patch } });
  const fight = settings.fight;
  const standing = fight ? status?.fight?.key === fightKey(fight) : status?.subject === settings.subject.id;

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
        <section aria-label="Mode">
          <h2>Mode</h2>
          <ChoiceButton pressed={!fight} onClick={() => change({ fight: null })}>
            Clips
          </ChoiceButton>
          <ChoiceButton pressed={Boolean(fight)} onClick={() => changeFight({})}>
            Fight
          </ChoiceButton>
        </section>
        {fight ? (
          <FightControls fight={fight} onChange={changeFight} />
        ) : (
          <ClipControls settings={settings} status={standing ? status : null} onChange={change} />
        )}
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
          {status && (
            <p>{`${status.drawCalls} draws · ${status.triangles} triangles · played ${status.fight?.plays ?? status.plays}×`}</p>
          )}
          <p>Drag orbits, right-drag pans, the wheel zooms.</p>
        </section>
      </aside>
    </div>
  );
}

function FightControls({
  fight,
  onChange,
}: {
  fight: FightSettings;
  onChange: (patch: Partial<FightSettings>) => void;
}) {
  return (
    <>
      <section aria-label="Attacker">
        <h2>Attacker</h2>
        {TROOP_SUBJECTS.map((subject) => (
          <ChoiceButton
            key={subject.id}
            pressed={fight.attacker.id === subject.id}
            onClick={() => onChange({ attacker: subject })}
          >
            {subject.name}
          </ChoiceButton>
        ))}
      </section>
      <section aria-label="Defender">
        <h2>Defender</h2>
        {MOTION_SUBJECTS.map((subject) => (
          <ChoiceButton
            key={subject.id}
            pressed={fight.defender.id === subject.id}
            onClick={() => onChange({ defender: subject })}
          >
            {subject.name}
          </ChoiceButton>
        ))}
      </section>
      <section aria-label="Outcome">
        <h2>Outcome</h2>
        {FIGHT_PRESETS.map((preset) => (
          <ChoiceButton key={preset.id} pressed={fight.preset.id === preset.id} onClick={() => onChange({ preset })}>
            {preset.name}
          </ChoiceButton>
        ))}
      </section>
      {fight.defender.kind === "beast" && (
        <section aria-label="Beast reach">
          <h2>Beast reach</h2>
          {BEAST_REACH_RULES.map((rule) => (
            <ChoiceButton key={rule} pressed={fight.beastReach === rule} onClick={() => onChange({ beastReach: rule })}>
              {REACH_RULE_NAMES[rule]}
            </ChoiceButton>
          ))}
          {fight.beastReach === "troop" &&
            TROOP_SUBJECTS.map((subject) => (
              <ChoiceButton
                key={subject.id}
                pressed={fight.guard === subject.troop}
                onClick={() => onChange({ guard: subject.troop })}
              >
                {`Guard: ${subject.name}`}
              </ChoiceButton>
            ))}
        </section>
      )}
    </>
  );
}

function ClipControls({
  settings,
  status,
  onChange,
}: {
  settings: MotionSettings;
  status: MotionLabStatus | null;
  onChange: (patch: Partial<MotionSettings>) => void;
}) {
  return (
    <>
      {CASTS.map(({ kind, title }) => (
        <section key={kind} aria-label={title}>
          <h2>{title}</h2>
          {MOTION_SUBJECTS.filter((subject) => subject.kind === kind).map((subject) => (
            <ChoiceButton
              key={subject.id}
              pressed={settings.subject.id === subject.id}
              onClick={() => onChange({ subject, clip: settings.clip })}
            >
              {subject.name}
            </ChoiceButton>
          ))}
        </section>
      ))}
      <section aria-label="Animation">
        <h2>{`Animation (${status ? status.clips.length : "…"})`}</h2>
        {status?.clips.map((clip) => (
          <ChoiceButton
            key={clip.name}
            pressed={status.clip === clip.name}
            onClick={() => onChange({ clip: clip.name })}
          >
            {`${clip.name} · ${clip.seconds.toFixed(1)} s`}
          </ChoiceButton>
        ))}
      </section>
    </>
  );
}
