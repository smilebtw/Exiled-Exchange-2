<template>
  <div class="max-w-md p-2">
    <div class="mb-2 rounded bg-gray-700 px-2 py-1 leading-none">
      <i class="fas fa-info-circle"></i> {{ t("settings.clear_hotkey") }}
    </div>
    <div
      v-if="conflicts.length"
      class="mb-2 rounded bg-orange-900 px-2 py-1 leading-tight text-orange-100"
    >
      <i class="fas fa-exclamation-triangle"></i>
      {{ t("settings.hotkey_conflict", [conflicts.join(", ")]) }}
    </div>
    <div class="mb-8 flex flex-col gap-4">
      <HotkeysGeneric :hotkeys="hotkeys" />
    </div>
    <div class="mb-8 flex">
      <label class="flex-1">{{ t("settings.stash_scroll") }}</label>
      <div class="flex gap-x-4">
        <ui-radio v-model="stashScroll" :value="true" class="font-poe"
          >Ctrl + MouseWheel</ui-radio
        >
        <ui-radio v-model="stashScroll" :value="false">{{
          t("Disabled")
        }}</ui-radio>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "settings.hotkeys",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  configProp,
  configModelValue,
  _configModelValue,
  findWidget,
} from "./utils";
import {
  PriceCheckWidget,
  DelveGridWidget,
  StopwatchWidget,
} from "@/web/overlay/interfaces";
import { ItemCheckWidget } from "../item-check/widget.js";
import type { StashSearchWidget } from "../stash-search/widget.js";
import type { SessionWidget } from "../session/widget.js";

import UiRadio from "@/web/ui/UiRadio.vue";
import HotkeysGeneric, { HotkeySchema } from "../settings/HotkeysGeneric.vue";
import type { HotkeySchema as SingleHotkey } from "../settings/SettingsHotkey.vue";

const props = defineProps(configProp());

const { t } = useI18n();

// Every hotkey of the app in one place. Pages of individual widgets
// edit the very same config fields.
const hotkeys = computed<HotkeySchema[]>(() => {
  const priceCheckWidget = findWidget<PriceCheckWidget>(
    "price-check",
    props.config,
  )!;
  const itemCheckWidget = findWidget<ItemCheckWidget>(
    "item-check",
    props.config,
  )!;
  const delveGridWidget = findWidget<DelveGridWidget>(
    "delve-grid",
    props.config,
  )!;
  const sessionWidget = findWidget<SessionWidget>("session", props.config);

  const itemKeys: SingleHotkey[] = [
    {
      translationKey: "item.info",
      config: _configModelValue(itemCheckWidget, "hotkey"),
    },
    {
      translationKey: "item.open_on_wiki",
      config: _configModelValue(itemCheckWidget, "wikiKey"),
    },
    {
      translationKey: "item.open_on_poedb",
      config: _configModelValue(itemCheckWidget, "poedbKey"),
    },
    {
      translationKey: "item.open_on_craftofexile",
      config: _configModelValue(itemCheckWidget, "craftOfExileKey"),
    },
    {
      translationKey: "",
      label: "FilterBlade.xyz",
      config: _configModelValue(itemCheckWidget, "filterBladeKey"),
    },
    {
      translationKey: "item.find_in_stash",
      config: _configModelValue(itemCheckWidget, "stashSearchKey"),
    },
    {
      translationKey: "item.find_same_price",
      label: `${t("item.find_same_price")} ${t("item.price").toLowerCase()}`,
      config: _configModelValue(itemCheckWidget, "samePricedKey"),
    },
  ];

  const widgetKeys: SingleHotkey[] = [];
  if (sessionWidget) {
    widgetKeys.push({
      translationKey: "session.toggle_key",
      config: _configModelValue(sessionWidget, "toggleKey"),
    });
  }
  widgetKeys.push({
    translationKey: "settings.delve_grid",
    config: _configModelValue(delveGridWidget, "toggleKey"),
  });
  for (const widget of props.config.widgets) {
    if (widget.wmType !== "timer") continue;
    const stopwatch = widget as StopwatchWidget;
    const name = `${t("stopwatch.name")} #${widget.wmId}`;
    widgetKeys.push(
      {
        translationKey: "stopwatch.toggle_key",
        label: `${name}: ${t("stopwatch.toggle_key")}`,
        config: _configModelValue(stopwatch, "toggleKey"),
      },
      {
        translationKey: "stopwatch.reset_key",
        label: `${name}: ${t("stopwatch.reset_key")}`,
        config: _configModelValue(stopwatch, "resetKey"),
      },
    );
  }

  const groups: HotkeySchema[] = [
    {
      translationKey: "price_check.name",
      items: [
        {
          translationKey: "price_check.hotkey",
          config: {
            modKey: _configModelValue(priceCheckWidget, "hotkeyHold"),
            nonModKey: _configModelValue(priceCheckWidget, "hotkey"),
          },
        },
        {
          translationKey: "price_check.hotkey_locked",
          config: _configModelValue(priceCheckWidget, "hotkeyLocked"),
        },
      ],
    },
    {
      translationKey: "settings.overlay",
      config: _configModelValue(props.config, "overlayKey"),
      required: true,
    },
    { translationKey: "settings.hotkeys_item", items: itemKeys },
    { translationKey: "settings.hotkeys_widgets", items: widgetKeys },
  ];

  for (const widget of props.config.widgets) {
    if (widget.wmType !== "stash-search") continue;
    const stashSearch = widget as StashSearchWidget;
    if (!stashSearch.enableHotkeys || !stashSearch.entries.length) continue;
    groups.push({
      translationKey: "stash_search.name",
      label: stashSearch.wmTitle || t("stash_search.name"),
      items: stashSearch.entries.map((entry) => ({
        translationKey: "",
        label: entry.name || entry.text,
        config: _configModelValue(entry, "hotkey"),
      })),
    });
  }

  if (props.config.commands.length) {
    groups.push({
      translationKey: "settings.hotkeys_chat",
      items: props.config.commands.map((command) => ({
        translationKey: "",
        label: command.text,
        config: _configModelValue(command, "hotkey"),
      })),
    });
  }

  return groups;
});

const conflicts = computed(() => {
  const seen = new Map<string, number>();
  const add = (key: string | null) => {
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  };
  for (const entry of hotkeys.value) {
    const items = "items" in entry ? entry.items : [entry];
    for (const item of items) {
      if ("value" in item.config) {
        add(item.config.value);
      } else if (item.config.nonModKey.value) {
        add(`${item.config.modKey.value} + ${item.config.nonModKey.value}`);
      }
    }
  }
  return Array.from(seen)
    .filter(([, count]) => count > 1)
    .map(([key]) => key);
});

const stashScroll = configModelValue(() => props.config, "stashScroll");
</script>
