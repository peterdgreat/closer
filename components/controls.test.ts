import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import postcss, { type Root } from "postcss";
import tailwindcss from "tailwindcss";
import config from "../tailwind.config";

let sheet: Root;
beforeAll(async () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const result = await postcss([tailwindcss({
    ...config,
    content: [{ raw: '<input class="field"><button class="btn-primary"></button><p class="text-forest-800 bg-cream"></p>' }],
  })]).process(css, { from: undefined });
  sheet = result.root;
});

function value(selector: string, prop: string) {
  let match = "";
  sheet.walkRules(selector, rule => {
    rule.walkDecls(prop, decl => { match = decl.value; });
  });
  expect(match, selector + " " + prop).not.toBe("");
  return match;
}

function luminance(color: string) {
  const rgb = color.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ var\(--tw-[a-z-]+(?:, 1)?\))?\)$/);
  if (!rgb) throw new Error("Expected an opaque RGB token, got " + color);
  return rgb.slice(1).reduce((total, channel, index) => {
    const c = Number(channel) / 255;
    const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    return total + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
}

it.each([
  [".field::placeholder", "color", ".field", 4.5],
  [".field", "border-color", ".field", 3],
  [".btn-primary", "color", ".btn-primary", 4.5],
  [".text-forest-800", "color", ".bg-cream", 4.5],
] as const)("keeps %s %s readable against %s", (selector, property, background, minimum) => {
  const fg = luminance(value(selector, property));
  const bg = luminance(value(background, "background-color"));
  expect((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toBeGreaterThanOrEqual(minimum);
});

it("preserves the shared 48px tap target", () => {
  expect(value(".btn-primary", "min-height")).toBe("48px");
  expect(value(".btn-primary", "min-width")).toBe("48px");
});
