// Belt colour painted onto the mascot, keyed by Belt.slug and equal to
// Belt.hex (src/lib/gamification/xp.ts), which is also the glow drawn behind
// the dog. tests/belt-dog.test.tsx fails when the two files disagree, so a
// new belt needs an entry here before `npm run generate:belt-dogs` can draw
// it.
//
// Red is null: the original art already has the red belt.
export const BELT_FILLS = {
  white: "#ffffff",
  yellow: "#ffc400",
  orange: "#ff7a00",
  green: "#12b84a",
  blue: "#1f7aff",
  purple: "#9b3dff",
  brown: "#8a4b12",
  red: null,
  black: "#2b2f36",
};
