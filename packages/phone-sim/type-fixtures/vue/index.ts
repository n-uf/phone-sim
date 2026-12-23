// Vue, with only vue installed.
import { defineComponent, h, ref } from "vue";
import { PhoneSim, useMouseSwipe } from "@n-uf/phone-sim/vue";

export const Demo = defineComponent({
  setup() {
    const pane = ref<HTMLElement | null>(null);
    useMouseSwipe(pane, () => ({ sink: { onStart: () => {} }, axis: "y" }));
    return () => h(PhoneSim, { active: true, preset: "iphone-notch", orientation: "landscape", finish: "sage", viewportFit: "cover", statusBar: "auto", fold: 0, class: "frame" }, { default: () => h("div", { ref: pane }, "content"), header: () => h("nav", "menu") });
  },
});
