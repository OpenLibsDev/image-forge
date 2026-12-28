import { useEffect, useRef } from "react";
import ImageForge from "@openlibsdev/image-forge";

export default function PatternBackground({ pattern = "im-bricks", color = "#adb5bd", background = "#ffffff", width = 320, height = 200 }) {
  const box = useRef(null);

  // draw the pattern on a canvas (ImageMagick in WebAssembly) and show it
  useEffect(() => {
    const el = box.current;
    let live = true;
    ImageForge.Background.toCanvas({ type: "pattern", pattern: { name: pattern, color, background } }, width, height)
      .then(canvas => { if (live) el.replaceChildren(canvas); });
    return () => { live = false; el.replaceChildren(); };
  }, [pattern, color, background, width, height]);

  return <div ref={box} style={{ width, height }} />;
}
