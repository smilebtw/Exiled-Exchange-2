import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import type { ClientLogEvent } from "@ipc/types";
import {
  isMapZone,
  isSafeZone,
  useSession,
  zoneDisplayName,
} from "@/web/session/session";

const MINUTE = 60 * 1000;

function zone(ts: number, name: string, seed: number): ClientLogEvent {
  return {
    type: "load-zone",
    ts,
    ms: 0,
    zone: name.toLowerCase(),
    areaLevel: 80,
    seed,
  };
}

describe("session zone helpers", () => {
  it("recognizes towns and hideouts", () => {
    expect(isSafeZone("g1_town")).toBe(true);
    expect(isSafeZone("hideoutsummit")).toBe(true);
    expect(isSafeZone("mapcrypt")).toBe(false);
  });

  it("recognizes maps", () => {
    expect(isMapZone("mapcrypt")).toBe(true);
    expect(isMapZone("g2_1")).toBe(false);
    expect(isMapZone("maphideoutfelled")).toBe(false);
  });

  it("makes readable names", () => {
    expect(zoneDisplayName("mapaugury_noboss")).toBe("Augury");
    expect(zoneDisplayName("g1_4")).toBe("G1 4");
  });
});

describe("useSession", () => {
  const session = useSession();
  let t0 = 0;

  beforeEach(() => {
    setupTests();
    vi.useFakeTimers();
    session.clearHistory();
    // far enough from the previous test to never resume its session
    t0 = Date.now() + 1000;
  });

  it("ignores lines replayed from an old log", () => {
    session.handleEvent(zone(Date.now() - 60 * MINUTE, "MapCrypt", 10));
    expect(session.history.value).toHaveLength(0);
  });

  it("counts maps, merging a re-entered instance", () => {
    session.handleEvent(zone(t0, "MapCrypt", 10));
    session.handleEvent(zone(t0 + 2 * MINUTE, "HideoutSummit", 1));
    session.handleEvent(zone(t0 + 3 * MINUTE, "MapCrypt", 10));
    session.handleEvent(zone(t0 + 4 * MINUTE, "HideoutSummit", 1));
    session.handleEvent(zone(t0 + 5 * MINUTE, "MapAugury", 11));
    session.handleEvent(zone(t0 + 6 * MINUTE, "G1_4", 12));

    const record = session.history.value[0];
    expect(record.areas).toHaveLength(3);
    expect(record.areas.filter((area) => area.isMap)).toHaveLength(2);
    expect(record.areas[0].durationMs).toBe(3 * MINUTE);
    expect(record.areas[1].durationMs).toBe(1 * MINUTE);
    expect(session.currentAreaIdx.value).toBe(2);
    expect(session.isLive.value).toBe(true);
  });

  it("tracks levels and deaths of the character", () => {
    session.handleEvent(zone(t0, "MapCrypt", 10));
    session.handleEvent({
      type: "level-up",
      ts: t0 + 1000,
      ms: 0,
      charName: "Hero",
      charClass: "Deadeye",
      level: 91,
    });
    session.handleEvent({
      type: "level-up",
      ts: t0 + 2000,
      ms: 0,
      charName: "Hero",
      charClass: "Deadeye",
      level: 92,
    });
    session.handleEvent({
      type: "player-death",
      ts: t0 + 3000,
      ms: 0,
      charName: "Hero",
    });
    session.handleEvent({
      type: "player-death",
      ts: t0 + 4000,
      ms: 0,
      charName: "PartyMember",
    });

    const record = session.history.value[0];
    expect(record.character).toBe("Hero");
    expect(record.levelFrom).toBe(90);
    expect(record.levelTo).toBe(92);
    expect(record.deaths).toBe(1);
    expect(record.areas[0].deaths).toBe(1);
  });

  it("starts a new session when the game is restarted", () => {
    session.handleEvent(zone(t0, "MapCrypt", 10));
    session.handleEvent(zone(t0 + 5 * MINUTE, "MapAugury", 11));
    session.handleEvent({ type: "game-start", ts: t0 + 6 * MINUTE, ms: 0 });
    expect(session.isLive.value).toBe(false);
    // closed with the time of the last thing seen in the log
    expect(session.history.value[0].areas[1].durationMs).toBe(0);
    expect(session.history.value[0].areas[0].durationMs).toBe(5 * MINUTE);

    session.handleEvent(zone(t0 + 50 * MINUTE, "MapSeepage", 12));
    expect(session.history.value).toHaveLength(2);
    expect(session.history.value[0].areas).toHaveLength(1);
    expect(session.history.value[1].areas).toHaveLength(2);
  });

  it("resumes the last session when the app is restarted mid game", () => {
    session.handleEvent(zone(t0, "MapCrypt", 10));
    session.startNew();
    session.handleEvent(zone(t0 + 5 * MINUTE, "MapAugury", 11));
    expect(session.history.value).toHaveLength(1);
    expect(session.history.value[0].areas).toHaveLength(2);
  });
});
