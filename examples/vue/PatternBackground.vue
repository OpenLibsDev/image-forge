<script setup>
import { onMounted, ref, watch } from "vue";
import ImageForge from "@openlibsdev/image-forge";

const props = defineProps({
  pattern: { type: String, default: "im-bricks" },
  color: { type: String, default: "#adb5bd" },
  background: { type: String, default: "#ffffff" },
  width: { type: Number, default: 320 },
  height: { type: Number, default: 200 },
});
const box = ref(null);

// draw the pattern on a canvas (ImageMagick in WebAssembly) and show it
function draw(onCleanup) {
  const el = box.value, { pattern, color, background, width, height } = props;
  let live = true;
  onCleanup(() => { live = false; });
  ImageForge.Background.toCanvas({ type: "pattern", pattern: { name: pattern, color, background } }, width, height)
    .then(canvas => { if (live) el.replaceChildren(canvas); });
}
onMounted(() => watch(() => ({ ...props }), (_, __, onCleanup) => draw(onCleanup), { immediate: true }));
</script>

<template>
  <div ref="box" :style="{ width: width + 'px', height: height + 'px' }" />
</template>
