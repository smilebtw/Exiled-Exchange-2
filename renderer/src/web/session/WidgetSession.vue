<template>
  <Widget
    :config="config"
    :removable="false"
    :inline-edit="false"
    move-handles="corners"
  >
    <div :class="$style.panel">
      <div :class="$style.header">
        <div class="flex min-w-0 items-baseline gap-2">
          <span class="font-semibold text-gray-100">{{ t(":name") }}</span>
          <span v-if="record && isViewingLive" :class="$style.live">{{
            t(":live")
          }}</span>
          <span v-else-if="record" class="truncate text-xs text-gray-500">{{
            startedLabel
          }}</span>
        </div>
        <div class="flex items-center gap-1">
          <button
            :class="$style.iconBtn"
            :disabled="viewIdx >= history.length - 1"
            @click="viewIdx += 1"
          >
            <i class="fas fa-chevron-left"></i>
          </button>
          <button
            :class="$style.iconBtn"
            :disabled="viewIdx <= 0"
            @click="viewIdx -= 1"
          >
            <i class="fas fa-chevron-right"></i>
          </button>
        </div>
      </div>

      <div v-if="!readClientLog" :class="$style.empty">
        {{ t(":enable_log") }}
      </div>
      <div v-else-if="!record" :class="$style.empty">{{ t(":no_data") }}</div>
      <template v-else>
        <div :class="$style.stats">
          <div :class="$style.stat">
            <div :class="$style.statValue">{{ formatDuration(totalMs) }}</div>
            <div :class="$style.statLabel">{{ t(":duration") }}</div>
          </div>
          <div :class="$style.stat">
            <div :class="$style.statValue">{{ mapCount }}</div>
            <div :class="$style.statLabel">{{ t(":maps") }}</div>
          </div>
          <div :class="$style.stat">
            <div :class="$style.statValue">{{ record.areas.length }}</div>
            <div :class="$style.statLabel">{{ t(":areas") }}</div>
          </div>
          <div :class="$style.stat">
            <div
              :class="[$style.statValue, { 'text-red-400': record.deaths > 0 }]"
            >
              {{ record.deaths }}
            </div>
            <div :class="$style.statLabel">{{ t(":deaths") }}</div>
          </div>
        </div>

        <div :class="$style.rows">
          <div :class="$style.row">
            <span class="text-gray-500">{{ t(":levels") }}</span>
            <span v-if="record.levelTo != null" class="text-gray-100"
              >{{ record.levelFrom }} <i class="fas fa-arrow-right text-xs"></i>
              {{ record.levelTo }}
              <span class="text-green-400"
                >(+{{ record.levelTo - (record.levelFrom ?? 0) }})</span
              ></span
            >
            <span v-else class="text-gray-600">{{ t(":no_level_up") }}</span>
          </div>
          <div :class="$style.row">
            <span class="text-gray-500">{{ t(":avg_map") }}</span>
            <span class="text-gray-100">{{
              mapCount ? formatDuration(avgMapMs) : "—"
            }}</span>
          </div>
          <div v-if="record.character" :class="$style.row">
            <span class="text-gray-500">{{ t(":character") }}</span>
            <span class="truncate text-gray-100">{{ record.character }}</span>
          </div>
        </div>

        <div v-if="areas.length" :class="$style.list" @mousewheel.stop>
          <div
            v-for="area in areas"
            :key="area.key"
            :class="[$style.area, { [$style.current]: area.isCurrent }]"
          >
            <span class="min-w-0 flex-1 truncate">{{ area.name }}</span>
            <span v-if="area.deaths" class="text-red-400"
              ><i class="fas fa-skull text-xs"></i> {{ area.deaths }}</span
            >
            <span class="w-8 text-right text-gray-500">{{
              area.areaLevel
            }}</span>
            <span class="w-16 text-right tabular-nums">{{
              formatDuration(area.ms)
            }}</span>
          </div>
        </div>

        <div :class="$style.footer">
          <span class="text-xs text-gray-600">{{ t(":xp_note") }}</span>
          <button
            v-if="isViewingLive"
            class="btn whitespace-nowrap"
            @click="startNew"
          >
            {{ t(":new_session") }}
          </button>
        </div>
      </template>
    </div>
  </Widget>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  inject,
  onUnmounted,
  PropType,
  ref,
  watch,
} from "vue";
import { DateTime } from "luxon";
import Widget from "../overlay/Widget.vue";
import type { WidgetManager, WidgetSpec } from "../overlay/interfaces";
import { useI18nNs } from "@/web/i18n";
import { AppConfig } from "@/web/Config";
import { MainProcess } from "@/web/background/IPC";
import type { SessionWidget } from "./widget";
import { useSession, zoneDisplayName } from "./session";

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export default defineComponent({
  widget: {
    type: "session",
    instances: "single",
    initInstance: (): SessionWidget => {
      return {
        wmId: 0,
        wmType: "session",
        wmTitle: "{icon=fa-chart-bar}",
        wmWants: "hide",
        wmZorder: null,
        wmFlags: [],
        anchor: {
          pos: "cl",
          x: 1,
          y: 40,
        },
        toggleKey: "F6",
        history: [],
      };
    },
  } satisfies WidgetSpec,
  components: { Widget },
  props: {
    config: {
      type: Object as PropType<SessionWidget>,
      required: true,
    },
  },
  setup(props) {
    const wm = inject<WidgetManager>("wm")!;
    const { t } = useI18nNs("session");
    const session = useSession();
    session.load();

    const hotkeyController = MainProcess.onEvent(
      "MAIN->CLIENT::widget-action",
      (e) => {
        if (e.target !== "session-toggle") return;
        if (props.config.wmWants === "show") {
          wm.hide(props.config.wmId);
        } else {
          wm.show(props.config.wmId);
        }
      },
    );
    onUnmounted(() => {
      hotkeyController.abort();
    });

    const viewIdx = ref(0);
    const now = ref(Date.now());
    const timerId = setInterval(() => {
      if (props.config.wmWants === "show") {
        now.value = Date.now();
      }
    }, 1000);
    onUnmounted(() => {
      clearInterval(timerId);
    });
    watch(
      () => props.config.wmWants,
      (wmWants) => {
        if (wmWants === "show") {
          now.value = Date.now();
          viewIdx.value = 0;
        }
      },
    );
    watch(
      () => session.history.value.length,
      () => {
        viewIdx.value = 0;
      },
    );

    const record = computed(() => session.history.value[viewIdx.value] ?? null);
    const isViewingLive = computed(
      () => viewIdx.value === 0 && session.isLive.value,
    );

    // time spent in the area the player is in right now, not yet stored
    const liveExtraMs = computed(() => {
      if (!isViewingLive.value || session.currentAreaIdx.value == null) {
        return 0;
      }
      return Math.max(0, now.value - session.enteredAt.value);
    });

    const areas = computed(() => {
      if (!record.value) return [];
      return record.value.areas
        .map((area, idx) => {
          const isCurrent =
            isViewingLive.value && idx === session.currentAreaIdx.value;
          return {
            key: `${area.zone}:${area.seed}:${area.startedAt}`,
            name: zoneDisplayName(area.zone),
            areaLevel: area.areaLevel,
            deaths: area.deaths,
            isMap: area.isMap,
            isCurrent,
            ms: area.durationMs + (isCurrent ? liveExtraMs.value : 0),
          };
        })
        .reverse();
    });

    const mapAreas = computed(() => areas.value.filter((area) => area.isMap));

    return {
      t,
      formatDuration,
      history: session.history,
      viewIdx,
      record,
      isViewingLive,
      areas,
      readClientLog: computed(() => AppConfig().readClientLog),
      mapCount: computed(() => mapAreas.value.length),
      avgMapMs: computed(() => {
        if (!mapAreas.value.length) return 0;
        const sum = mapAreas.value.reduce((acc, area) => acc + area.ms, 0);
        return sum / mapAreas.value.length;
      }),
      totalMs: computed(() => {
        if (!record.value) return 0;
        const end = isViewingLive.value
          ? Math.max(now.value, record.value.lastEventAt)
          : record.value.lastEventAt;
        return end - record.value.startedAt;
      }),
      startedLabel: computed(() => {
        if (!record.value) return "";
        return DateTime.fromMillis(record.value.startedAt).toFormat(
          "dd/LL HH:mm",
        );
      }),
      startNew() {
        session.startNew();
      },
    };
  },
});
</script>

<style lang="postcss" module>
.panel {
  @apply flex flex-col;
  @apply w-72;
  @apply rounded-lg;
  @apply bg-gray-800 text-gray-300;
  @apply border border-gray-700;
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.6);
}

.header {
  @apply flex items-center justify-between;
  @apply px-3 py-2;
  @apply border-b border-gray-700;
}

.live {
  @apply rounded px-1.5;
  @apply text-xs leading-4;
  @apply bg-green-900 text-green-300;
}

.iconBtn {
  @apply h-6 w-6 rounded;
  @apply text-xs text-gray-400;

  &:hover:not(:disabled) {
    @apply bg-gray-700 text-gray-100;
  }

  &:disabled {
    @apply text-gray-700;
  }
}

.empty {
  @apply px-3 py-6;
  @apply text-center text-gray-500;
}

.stats {
  @apply grid grid-cols-4;
  @apply border-b border-gray-700;
}

.stat {
  @apply px-1 py-2;
  @apply text-center;
}

.statValue {
  @apply text-lg font-semibold leading-tight text-gray-100;
  font-variant-numeric: tabular-nums;
}

.statLabel {
  @apply text-xs text-gray-500;
}

.rows {
  @apply flex flex-col gap-1;
  @apply px-3 py-2;
}

.row {
  @apply flex items-baseline justify-between gap-2;
}

.list {
  @apply flex flex-col;
  @apply max-h-48 overflow-y-auto;
  @apply border-t border-gray-700;
}

.area {
  @apply flex items-baseline gap-2;
  @apply px-3 py-1;

  &:nth-child(even) {
    @apply bg-gray-900;
  }

  &.current {
    @apply text-gray-100;
    box-shadow: inset 2px 0 0 theme("colors.green.400");
  }
}

.footer {
  @apply flex items-center justify-between gap-2;
  @apply px-3 py-2;
  @apply border-t border-gray-700;
}
</style>
