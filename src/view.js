import { asset } from './files.js'
import * as T from '../vendor/three.js'
import { blocks } from './blocks.js'
import { LootView } from './loot-view.js'
import { WeatherView } from './weather-view.js'
import { World } from './world.js'

// The sky is a single draw. Work in rays rather than screen space so the
// clouds and the square sun stay fixed in the world as the camera turns.
function skyDome() {
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      horizon: { value: new T.Color() },
      sun: { value: new T.Vector3() },
      light: { value: 1 },
      clock: { value: 0 },
      rain: { value: 0 },
      snow: { value: 0 },
      clouds: { value: true }
    },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon, sun;
      uniform float light, clock, rain, snow;
      uniform bool clouds;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      vec2 cloud(vec2 p){
        vec2 i=floor(p);
        return vec2(hash(floor(i/vec2(6.,4.))),hash(floor((i+2.)/vec2(5.,3.))));
      }
      void main(){
        vec3 d=normalize(ray);
        float h=clamp(d.y*1.6,0.,1.);
        vec3 zenith=mix(vec3(.006,.009,.038),vec3(.056,.323,.876),light);
        vec3 c=mix(horizon,zenith,1.-pow(1.-h,2.4));
        float distanceSun=length(d-sun);
        c+=vec3(1.,.79,.4)*pow(max(0.,1.-distanceSun),8.)*.61;
        vec3 starRay=floor(d*360.);
        if(hash(starRay.xy+starRay.z*4.)>.998) c+=.7*(1.-light)*h;
        vec3 body=sun.y>0.?sun:-sun;
        vec3 axis=normalize(cross(body,vec3(0.,1.,0.)));
        vec2 p=abs(vec2(dot(d,axis),dot(d,cross(body,axis))));
        float size=max(p.x,p.y);
        if(dot(d,body)>0.){
          if(size<.068)c+=.15;
          if(size<.057)c+=.22;
          if(size<.044)c=light>.4?vec3(1.,1.,.83):vec3(.73,.85,1.);
        }
        // Reuse the two layers of cloud noise to shade the unbroken
        // cloud ceiling. A soft patch of light tracks the hidden sun.
        float cover = rain + snow;
        if(cover>0.){
          float halo=pow(max(0.,dot(d,body)),10.);
          vec3 overcast=horizon*(1.-h*(.32+.34*rain));
          overcast+=vec3(1.,.94,.83)*halo*(.02+.14*light);
          c=mix(c,overcast,cover);
        }
        if(clouds && d.y>.035){
          vec2 uv=d.xz*9./d.y + vec2(clock*.14+12.,-17.);
          vec2 upper=cloud(uv*.93),base=cloud(uv);
          vec3 color=mix(vec3(.038,.05,.101),vec3(1.,.992,.94),light);
          float fade=smoothstep(.04,.19,d.y);
          vec2 edge=vec2(.885,.92);
          if(any(greaterThanEqual(base,edge)))color*=vec3(.79,.88,1.);
          if(any(greaterThanEqual(max(upper,base),edge)))c=mix(c,color,fade*.9*(1.-cover));
          if(cover>0.){
            float layer = dot(base+upper,vec2(.29,.21));
            c*=1.+cover*fade*(layer-.5)*(.28+.29*rain);
          }
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  })
  const sky = new T.Mesh(new T.BoxGeometry(2, 2, 2), mat)
  sky.frustumCulled = false
  sky.renderOrder = -10
  return sky
}

const empty = []
export class View {
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance'
    })
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(70, 1, 0.04, 600)
    this.sky = skyDome()
    this.overcast = new T.Color()
    this.scene.add(this.sky)
    this.scene.fog = new T.Fog(0xbee9ff, 45, 95)
    this.atlas = new T.TextureLoader().load(asset('atlas.png'))
    this.atlas.colorSpace = T.SRGBColorSpace
    this.atlas.magFilter = T.NearestFilter
    this.atlas.minFilter = T.NearestMipmapLinearFilter
    this.atlas.generateMipmaps = true
    const box = new T.BoxGeometry(1.005, 1.005, 1.005)
    this.target = new T.LineSegments(
      new T.EdgesGeometry(box),
      new T.LineBasicMaterial({ color: 0x151619 })
    )
    this.scene.add(this.target)
    this.target.visible = false
    this.chips = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial({ map: this.atlas, alphaTest: 0.1 }),
      18
    )
    this.chips.frustumCulled = false
    this.chips.visible = false
    this.scene.add(this.chips)
    this.particle = new T.Object3D()
    box.dispose()
  }
  scatter(hit, clock) {
    const { x, y, z, id } = hit
    const tile = blocks[id].side
    const uv = this.chips.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        ((tile % 16) + 0.25 + (i % 2) * 0.5) / 16,
        (15 - (tile >> 4) + 0.25 + ((i >> 1) % 2) * 0.5) / 16
      )
    }
    uv.needsUpdate = true
    this.debris = Array.from({ length: this.chips.count }, () => ({
      x: x + 0.15 + Math.random() * 0.7,
      y: y + 0.2 + Math.random() * 0.7,
      z: z + 0.15 + Math.random() * 0.7,
      vx: Math.random() * 3 - 1.5,
      vy: 1 + Math.random() * 3,
      vz: Math.random() * 3 - 1.5
    }))
    this.burst = clock
    this.chips.visible = true
  }
  animateChips(clock) {
    if (!this.chips.visible) return
    const t = clock - this.burst
    if (t > 0.42) {
      this.chips.visible = false
      return
    }
    const o = this.particle
    this.debris.forEach((v, i) => {
      o.position.set(v.x + t * v.vx, v.y + t * (v.vy - 10 * t), v.z + t * v.vz)
      o.rotation.set(t * 8, i + t * 9, t * 5)
      o.scale.setScalar((0.42 - t) * 0.32)
      o.updateMatrix()
      this.chips.setMatrixAt(i, o.matrix)
    })
    this.chips.instanceMatrix.needsUpdate = true
  }
  load(record, onError) {
    this.chips.visible = false
    this.precipitation?.update(null)
    this.loot?.update([])
    this.world?.dispose()
    this.target.visible = false
    return (this.world = new World(this.scene, this.atlas, record, onError))
  }
  resize(scale, fov) {
    const ratio =
      Math.min(devicePixelRatio, 1.6, Math.sqrt(3000000 / (innerWidth * innerHeight))) * scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.fov = fov
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }
  draw(player, hit, time, clock, radius, clouds, mobs = empty, loot = empty, weather = null) {
    const { camera, scene, sky, renderer, world, target } = this
    camera.position.set(player.x, player.eyeY, player.z)
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
    if (hit) target.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5)
    target.visible = !!hit
    sky.position.copy(camera.position)
    const uniforms = sky.material.uniforms
    const angle = time * 2 * Math.PI
    const sun = uniforms.sun.value.set(-Math.cos(angle) * 0.83, Math.sin(angle), -0.89).normalize()
    const daylight = T.MathUtils.smoothstep(sun.y, -0.24, 0.32)
    const dusk = 1 - T.MathUtils.smoothstep(Math.abs(sun.y), 0, 0.29)
    uniforms.light.value = daylight
    uniforms.clock.value = clock
    uniforms.clouds.value = clouds
    const rain = player.underwater ? 0 : (weather?.rain ?? 0)
    const snow = player.underwater ? 0 : (weather?.snow ?? 0)
    uniforms.rain.value = rain
    uniforms.snow.value = snow
    const fog = scene.fog
    fog.color.setRGB(
      0.026 + 0.53 * daylight + 0.44 * dusk,
      0.043 + 0.77 * daylight - 0.13 * dusk,
      0.139 + 0.86 * daylight - 0.32 * dusk
    )
    if (rain)
      fog.color.lerp(
        this.overcast.setRGB(0.022 + 0.28 * daylight, 0.035 + 0.37 * daylight, 0.083 + 0.44 * daylight),
        rain
      )
    if (snow)
      fog.color.lerp(
        this.overcast.setRGB(0.062 + 0.62 * daylight, 0.088 + 0.71 * daylight, 0.16 + 0.77 * daylight),
        snow
      )
    uniforms.horizon.value.copy(fog.color)
    const visibility = 1 - 0.3 * rain - 0.45 * snow
    fog.near = radius * 4.8 * visibility
    fog.far = radius * 16 * visibility
    sky.visible = !player.underwater
    if (player.underwater) {
      fog.near = 0.1
      fog.far = 16
      fog.color.setHex(0x2257a1).multiplyScalar(0.4 + 0.6 * daylight)
    }
    renderer.setClearColor(fog.color)
    world.solid.color.setRGB(
      0.18 + 0.9 * daylight + 0.25 * dusk,
      0.23 + 0.84 * daylight,
      0.42 + 0.61 * daylight - 0.12 * dusk
    )
    if (rain || snow) {
      // Tint the outdoor light before the terrain shader adds local lamps.
      const shade = 0.5 + 0.5 * daylight
      world.solid.color.r *= 1 - shade * (0.42 * rain + 0.2 * snow)
      world.solid.color.g *= 1 - shade * (0.34 * rain + 0.13 * snow)
      world.solid.color.b *= 1 - shade * (0.19 * rain + 0.03 * snow)
    }
    world.water.color.copy(world.solid.color)
    world.waterFrame.value = Math.floor(clock * 10) % 32
    const sources = world.lamps.nearest(player.x, player.eyeY, player.z)
    const { lampCenters, lampCount } = world.lampUniforms
    lampCount.value = sources.length
    for (let i = 0; i < sources.length; i++) {
      lampCenters.value[i * 3] = sources[i].x
      lampCenters.value[i * 3 + 1] = sources[i].y
      lampCenters.value[i * 3 + 2] = sources[i].z
    }
    this.animateChips(clock)
    if (loot.length) this.loot ??= new LootView(scene, this.atlas)
    this.loot?.update(loot, clock, camera, daylight)
    const falling = (rain || snow) && weather.count ? weather : null
    if (falling) this.precipitation ??= new WeatherView(scene, falling.particles.length / 5)
    this.precipitation?.update(falling, camera, daylight, renderer.domElement.height)
    renderer.render(scene, camera)
    return daylight
  }
}
