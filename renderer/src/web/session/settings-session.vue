<template>
  <div class="flex max-w-md flex-col gap-4 p-2">
    <div class="italic text-gray-500">{{ t("session.help") }}</div>
    <HotkeysGeneric :hotkeys="hotkeys" />
    <ui-checkbox v-model="readClientLog">{{
      t("settings.read_client_log")
    }}</ui-checkbox>
    <div>
      <button class="btn" @click="clearHistory">
        {{ t("session.clear_history") }}
      </button>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "session.name",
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
} from "../settings/utils.js";
import type { SessionWidget } from "./widget";
import { useSession } from "./session";

import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import HotkeysGeneric, { HotkeySchema } from "../settings/HotkeysGeneric.vue";

const props = defineProps(configProp());

const hotkeys = computed<HotkeySchema[]>(() => [
  {
    translationKey: "session.toggle_key",
    config: _configModelValue(
      findWidget<SessionWidget>("session", props.config)!,
      "toggleKey",
    ),
  },
]);

const readClientLog = configModelValue(() => props.config, "readClientLog");

function clearHistory() {
  useSession().clearHistory();
  // settings are edited on a copy of the config
  findWidget<SessionWidget>("session", props.config)!.history = [];
}

const { t } = useI18n();
</script>
