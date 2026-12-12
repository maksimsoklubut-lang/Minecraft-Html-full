// The two renderers share a pose. Coordinates are relative to the feet and
// the mask faces +Z. Keep every detail on the same local axes for the CPU path.
export function duskShape(mob, clock, box) {
  const { phase, moving, attack, hurt } = mob
  const breath = Math.sin(clock * 2.8 + phase)
  const stride = moving ? Math.sin(clock * 10 + phase) : 0
  const rush = Math.sin((attack / 0.36) * Math.PI)
  const flinch = hurt / 0.22
  const flash = hurt > 0.08
  const bob = 0.01 * breath + 0.024 * stride * stride - 0.035 * rush
  const lean = 0.1 * rush - 0.095 * flinch
  const hood = flash ? 0xb44c58 : 0x463868
  const paws = flash ? 0xe07060 : 0x65558d
  const moss = flash ? 0xff9a71 : 0x27898a
  const mint = flash ? 0xffdda4 : 0x80eebb

  // Layered leaf ruff and a small seed pendant.
  box(hood, 0, 0.42 + bob, 0, 0.44, 0.48, 0.36)
  box(moss, 0, 0.62 + bob, 0, 0.67, 0.16, 0.48)
  box(mint, 0, 0.53 + bob, 0.218, 0.21, 0.115, 0.08)
  box(0xffbb39, 0, 0.43 + bob, 0.191, 0.086, 0.099, 0.047)

  // A recessed, dark face keeps the two amber eyes readable from a distance.
  const head = 0.94 + bob + 0.012 * breath
  box(hood, 0, head, lean, 0.73, 0.52, 0.52)
  box(flash ? 0x591e44 : 0x1d1635, 0, head - 0.03, lean + 0.245, 0.635, 0.32, 0.07)
  box(moss, 0, head + 0.2, lean, 0.79, 0.135, 0.58)
  box(mint, 0, head + 0.122, lean + 0.266, 0.126, 0.1, 0.08)
  const blink = !attack && !hurt && (clock + phase) % 4.2 < 0.09
  const eye = blink ? 0.025 : 0.137 - 0.05 * rush
  for (let side = -1; side <= 1; side += 2) {
    // Alternate the feet and swing the opposite paw. Both paws reach during
    // the lunge while the feet stay planted under the body.
    const step = side * stride
    const lift = 0.08 * Math.max(0, step)
    const reach = 0.27 * rush - 0.09 * step
    box(paws, side * 0.14, 0.124 + lift, 0.02 + 0.12 * step, 0.213, 0.248, 0.288)
    box(hood, side * 0.294, 0.46 + bob, 0.05 + reach * 0.5, 0.155, 0.27, 0.21 + 0.13 * rush)
    box(paws, side * 0.315, 0.324 + bob + 0.18 * rush, 0.12 + reach, 0.185, 0.177, 0.193)
    box(moss, side * 0.368, head - 0.1, lean + 0.056, 0.122, 0.184, 0.267)

    box(attack ? 0xff5824 : 0xff9421, side * 0.18, head - 0.012, lean + 0.285, 0.16, eye, 0.024)
    box(0xffef88, side * 0.167, head - 0.012, lean + 0.3, 0.075, eye * 0.76, 0.014)

    // Forked twigs sprout a pair of mint buds above the hood.
    box(0xb67552, side * 0.216, head + 0.384, lean, 0.085, 0.264, 0.094)
    box(0xd5925b, side * 0.311, head + 0.377, lean, 0.157, 0.073, 0.081)
    box(mint, side * 0.375, head + 0.467 + 0.01 * breath, lean, 0.114, 0.153, 0.134)
  }
}
