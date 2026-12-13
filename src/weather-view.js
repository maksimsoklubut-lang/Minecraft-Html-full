import * as T from '../vendor/three.js'

// Draw camera-facing flakes, rain streaks and splash flecks in one pass.
// The rain is foreshortened as the player looks up or down. Keeping it at
// least a pixel wide avoids twinkling at low adaptive resolutions.
const vertexShader = `
  attribute vec4 drop;
  attribute float opacitySign;
  uniform bool snow;
  uniform float light, pixelScale;
  varying vec4 tint;
  void main() {
    vec4 center = modelViewMatrix * vec4(drop.xyz, 1.);
    float pixel = -center.z * pixelScale;
    float size = drop.w;
    vec3 rgb;
    float alpha = abs(opacitySign) * smoothstep(.35, .9, -center.z);
    if (opacitySign < 0.) {
      center.xy += position.xy * max(size * vec2(.65, .38), vec2(pixel));
      rgb = vec3(.58, .86, 1.);
    } else if (snow) {
      center.xy += position.xy * max(size, pixel);
      rgb = vec3(.92, .96, 1.);
    } else {
      float height = size * max(.11, modelViewMatrix[1].y);
      center.xy += vec2(position.x * max(.013, pixel) - .09 * position.y * height, position.y * height);
      rgb = vec3(.36, .59, 1.);
    }
    tint = vec4(rgb * (.32 + .68 * light), alpha);
    gl_Position = projectionMatrix * center;
  }`

const fragmentShader = `
  varying vec4 tint;
  void main() {
    gl_FragColor = tint;
    #include <colorspace_fragment>
  }`

export class WeatherView {
  constructor(scene, capacity) {
    const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
    geometry.instanceCount = 0
    const data = (this.data = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 5), 5))
    data.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('drop', new T.InterleavedBufferAttribute(data, 4, 0))
    geometry.setAttribute('opacitySign', new T.InterleavedBufferAttribute(data, 1, 4))
    this.range = { start: 0, count: 0 }
    const material = new T.ShaderMaterial({
      uniforms: { light: { value: 1 }, snow: { value: false }, pixelScale: { value: 0 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false
    })
    const mesh = (this.mesh = new T.Mesh(geometry, material))
    mesh.frustumCulled = false
    mesh.renderOrder = 1 // After the transparent water surface
    mesh.visible = false
    scene.add(mesh)
  }

  update(weather, camera, light, height) {
    const { mesh, data } = this
    const count = Math.min(weather?.count ?? 0, data.count)
    mesh.geometry.instanceCount = count
    mesh.visible = count > 0
    if (!count) return
    const { uniforms } = mesh.material
    uniforms.light.value = light
    uniforms.snow.value = weather.snow > weather.rain
    uniforms.pixelScale.value = 2 / (height * camera.projectionMatrix.elements[5])
    mesh.position.copy(camera.position)
    const { x, y, z } = mesh.position
    const src = weather.particles
    const dst = data.array
    for (let i = 0; i < count * 5; i += 5) {
      dst[i] = src[i] - x
      dst[i + 1] = src[i + 1] - y
      dst[i + 2] = src[i + 2] - z
      dst[i + 3] = src[i + 3]
      dst[i + 4] = src[i + 4]
    }
    // Three clears the ranges after each upload. Reuse this one entry.
    this.range.count = count * 5
    data.updateRanges[0] = this.range
    data.needsUpdate = true
  }
}
