// Blend into the world image after terrain, creatures and loot. Translucent
// weather tests their shared inverse depth but never changes it.
function blend(data, depth, pixel, inv, alpha, r, g, b) {
  if (inv <= depth[pixel]) return
  const i = pixel * 4
  data[i] += (r - data[i]) * alpha
  data[i + 1] += (g - data[i + 1]) * alpha
  data[i + 2] += (b - data[i + 2]) * alpha
}

export function drawWeather(weather, player, image, focal, depth, light) {
  const { particles, count } = weather
  const { width, height, data } = image
  const a = Math.sin(player.yaw),
    b = Math.cos(player.yaw)
  const p = Math.sin(player.pitch),
    q = Math.cos(player.pitch)
  const snow = weather.snow > weather.rain
  const shade = 0.61 + 0.39 * light
  for (let i = 0; i < count * 5; i += 5) {
    const x = particles[i] - player.x,
      y = particles[i + 1] - player.eyeY,
      z = particles[i + 2] - player.z
    const forward = -a * x - b * z
    const distance = q * forward + p * y
    if (distance <= 0.35) continue
    const right = b * x - a * z,
      up = q * y - p * forward
    const size = particles[i + 3]
    if (
      Math.abs(right) > (distance * width) / (2 * focal) + size ||
      Math.abs(up) > (distance * height) / (2 * focal) + size
    )
      continue
    const opacity = particles[i + 4]
    const alpha = Math.abs(opacity) * Math.min(1, (distance - 0.35) * 2)
    if (!alpha) continue
    if (snow || opacity < 0) {
      // Square flakes and smaller glints where the rain hits a surface.
      const inv = 1 / distance
      const scale = focal * inv
      const splash = opacity < 0
      const span = Math.min(7, size * scale)
      const w = Math.max(1, Math.round(span * (splash ? 0.65 : 1)))
      const h = splash ? Math.max(1, Math.round(span * 0.38)) : w
      const left = Math.round((width - w) * 0.5 + right * scale)
      const top = Math.round((height - h) * 0.5 - up * scale)
      const x0 = Math.max(0, left),
        x1 = Math.min(width, left + w)
      const y0 = Math.max(0, top),
        y1 = Math.min(height, top + h)
      const red = (splash ? 200 : 246) * shade
      const green = (splash ? 239 : 250) * shade
      for (let row = y0; row < y1; row++) {
        for (let col = x0; col < x1; col++)
          blend(data, depth, row * width + col, inv, alpha, red, green, 255 * shade)
      }
      continue
    }

    // Project both ends of a streak so rain converges when looking up
    // or down. Inverse depth is linear along the screen-space segment.
    const half = size * 0.5
    const start = 1 / (distance + half * p),
      end = 1 / (distance - half * p)
    const x0 = width * 0.5 + focal * (right - half * 0.09) * start
    const y0 = height * 0.5 - focal * (up + half * q) * start
    const dx = width * 0.5 + focal * (right + half * 0.09) * end - x0
    const dy = height * 0.5 - focal * (up - half * q) * end - y0
    const n = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))))
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n
      const col = Math.floor(x0 + t * dx),
        row = Math.floor(y0 + t * dy)
      if (col < 0 || col >= width || row < 0 || row >= height) continue
      blend(
        data,
        depth,
        row * width + col,
        start + t * (end - start),
        alpha,
        161 * shade,
        201 * shade,
        255 * shade
      )
    }
  }
}
