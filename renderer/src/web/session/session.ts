import { createGlobalState } from "@vueuse/core";
import { ref } from "vue";
import type { ClientLogEvent } from "@ipc/types";
import { AppConfig, saveConfig } from "@/web/Config";
import type { SessionArea, SessionRecord, SessionWidget } from "./widget";

const MAX_HISTORY = 30;
const MAX_AREAS = 500;
// App restarted while the game keeps running: continue the same session.
const RESUME_GAP_MS = 30 * 60 * 1000;
// Lines older than this (relative to app start) come from re-parsing the
// whole Client.txt and must not be counted as play time of this session.
const STALE_EVENT_MS = 5 * 60 * 1000;
const SAVE_DELAY_MS = 2000;

export function isSafeZone(zone: string): boolean {
  return zone.includes("town") || zone.includes("hideout");
}

export function isMapZone(zone: string): boolean {
  return zone.startsWith("map") && !isSafeZone(zone);
}

/** "mapcrypt_noboss" -> "Crypt", "g1_4" -> "G1 4" */
export function zoneDisplayName(zone: string): string {
  let name = zone;
  if (isMapZone(name)) {
    name = name.slice("map".length).replace(/_noboss$/, "");
  }
  name = name.replace(/_/g, " ").trim();
  if (!name.length) return zone;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function newRecord(ts: number): SessionRecord {
  return {
    id: ts,
    startedAt: ts,
    lastEventAt: ts,
    character: null,
    levelFrom: null,
    levelTo: null,
    deaths: 0,
    areas: [],
  };
}

export const useSession = createGlobalState(() => {
  const appStartedAt = Date.now();

  /** Most recent first. `history[0]` is the running session when `isLive`. */
  const history = ref<SessionRecord[]>([]);
  const isLive = ref(false);
  /** Index into `history[0].areas` of the area the player is in right now. */
  const currentAreaIdx = ref<number | null>(null);
  const enteredAt = ref(0);

  let isLoaded = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  function widget(): SessionWidget | undefined {
    return AppConfig<SessionWidget>("session");
  }

  function load() {
    if (isLoaded) return;
    isLoaded = true;
    const stored = widget()?.history;
    if (Array.isArray(stored)) {
      history.value = JSON.parse(JSON.stringify(stored));
    }
  }

  function persist() {
    if (saveTimer != null) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const target = widget();
      if (!target) return;
      target.history = JSON.parse(JSON.stringify(history.value));
      saveConfig();
    }, SAVE_DELAY_MS);
  }

  function closeArea(ts: number) {
    const live = history.value[0];
    if (isLive.value && live && currentAreaIdx.value != null) {
      const area = live.areas[currentAreaIdx.value];
      if (area) {
        area.durationMs += Math.max(0, ts - enteredAt.value);
      }
    }
    currentAreaIdx.value = null;
  }

  function endSession() {
    if (!isLive.value) return;
    closeArea(history.value[0].lastEventAt);
    isLive.value = false;
    persist();
  }

  function liveSession(ts: number): SessionRecord {
    if (isLive.value) return history.value[0];

    const last = history.value[0];
    if (
      last &&
      ts >= last.lastEventAt &&
      ts - last.lastEventAt < RESUME_GAP_MS
    ) {
      isLive.value = true;
      return last;
    }

    history.value.unshift(newRecord(ts));
    history.value.splice(MAX_HISTORY);
    isLive.value = true;
    // reactive proxy of the record
    return history.value[0];
  }

  function enterArea(
    session: SessionRecord,
    e: { zone: string; areaLevel: number; seed: number; ts: number },
  ) {
    closeArea(e.ts);
    if (isSafeZone(e.zone)) return;

    // leaving a map through a portal and coming back is the same run
    let idx = -1;
    for (let i = session.areas.length - 1; i >= 0; i -= 1) {
      if (
        session.areas[i].zone === e.zone &&
        session.areas[i].seed === e.seed
      ) {
        idx = i;
        break;
      }
    }

    if (idx === -1) {
      if (session.areas.length >= MAX_AREAS) return;
      const area: SessionArea = {
        zone: e.zone,
        areaLevel: e.areaLevel,
        seed: e.seed,
        startedAt: e.ts,
        durationMs: 0,
        deaths: 0,
        isMap: isMapZone(e.zone),
      };
      idx = session.areas.push(area) - 1;
    }

    currentAreaIdx.value = idx;
    enteredAt.value = e.ts;
  }

  function handleEvent(e: ClientLogEvent) {
    if (e.type === "log") return;
    if (!Number.isFinite(e.ts) || e.ts < appStartedAt - STALE_EVENT_MS) return;
    load();

    if (e.type === "game-start") {
      // game was restarted, next activity belongs to a new session
      endSession();
      return;
    }

    if (e.type === "load-zone") {
      const session = liveSession(e.ts);
      enterArea(session, e);
      session.lastEventAt = e.ts;
      persist();
    } else if (e.type === "level-up") {
      const session = liveSession(e.ts);
      if (session.character !== e.charName) {
        session.character = e.charName;
        session.levelFrom = e.level - 1;
      }
      session.levelFrom ??= e.level - 1;
      session.levelTo = e.level;
      session.lastEventAt = e.ts;
      persist();
    } else if (e.type === "player-death") {
      const session = liveSession(e.ts);
      // party members dying are logged the same way
      if (session.character == null || session.character === e.charName) {
        session.deaths += 1;
        if (currentAreaIdx.value != null) {
          session.areas[currentAreaIdx.value].deaths += 1;
        }
      }
      session.lastEventAt = e.ts;
      persist();
    } else if (isLive.value) {
      // any other sign of the game being alive
      history.value[0].lastEventAt = Math.max(
        history.value[0].lastEventAt,
        e.ts,
      );
    }
  }

  function startNew() {
    load();
    endSession();
  }

  function clearHistory() {
    load();
    endSession();
    history.value = [];
    persist();
  }

  return {
    history,
    isLive,
    currentAreaIdx,
    enteredAt,
    load,
    handleEvent,
    startNew,
    clearHistory,
  };
});
