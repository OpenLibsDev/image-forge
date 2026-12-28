<script>
  import ImageForge from "@openlibsdev/image-forge";

  let { pattern = "im-bricks", color = "#adb5bd", background = "#ffffff", width = 320, height = 200 } = $props();
  let box;

  // draw the pattern on a canvas (ImageMagick in WebAssembly) and show it
  $effect(() => {
    const el = box;
    let live = true;
    ImageForge.Background.toCanvas({ type: "pattern", pattern: { name: pattern, color, background } }, width, height)
      .then(canvas => { if (live) el.replaceChildren(canvas); });
    return () => { live = false; el.replaceChildren(); };
  });
</script>

<div bind:this={box} style:width="{width}px" style:height="{height}px"></div>
