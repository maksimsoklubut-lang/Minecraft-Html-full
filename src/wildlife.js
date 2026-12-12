import * as T from '../vendor/three.js'
import {surface} from './terrain.js'

// Each meadow cell has its own repeatable pair of feeding spots. Only keep
// cells around the camera. Never mutate the terrain or add data to the save.
const CELL = 18, RANGE = 24
const coats = [0xffe7be, 0xf6f1ea, 0xcd9158, 0xbaac9e]
const wings = [0xff9533, 0xffe554, 0x55caff]
const dark = 0x282133, cream = 0xfff9ec
const clamp = x => Math.max(0, Math.min(1, x))
const colors = new Map()
const matrix = new T.Matrix4(), parent = new T.Matrix4()
const position = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3()
const angles = new T.Euler()

function box(mesh, color, x,y,z, w,h,d, tilt=0, roll=0) {
  position.set(x,y,z)
  rotation.setFromEuler(angles.set(tilt,0,roll))
  matrix.compose(position,rotation,scale.set(w,h,d)).premultiply(parent)
  if (!colors.has(color)) colors.set(color,new T.Color(color))
  mesh.setMatrixAt(mesh.count,matrix)
  mesh.setColorAt(mesh.count++,colors.get(color))
}

function pose(x,y,z,yaw,size) {
  rotation.setFromAxisAngle(position.set(0,1,0),yaw)
  parent.compose(position.set(x,y,z),rotation,scale.setScalar(size))
}

function rabbit(mesh, animal, time, size) {
  const {x,y,z,coat,dx,dz} = animal
  // Pause between hops, turn just before takeoff, tuck paws in flight.
  const leg = (time * .38) % 2
  const returning = leg >= 1
  const phase = leg % 1
  const t = clamp(phase * 5)
  const lift = 4*t*(1-t)
  const yaw = Math.atan2(dx,dz) + Math.PI * ((returning ? 1 : 0) + clamp((phase-.84)/.16))
  const travel = returning ? 1-t : t
  pose(x+dx*travel, y+lift*.32, z+dz*travel, yaw, size)
  const sniff = .018*Math.sin(time*5)
  box(mesh,coat,0,.24,-.05,.41,.32,.49,-lift*.18)
  box(mesh,cream,0,.23,-.33,.16,.17,.15)
  box(mesh,coat,0,.39+sniff,.21,.38,.32,.31)
  box(mesh,cream,0,.31+sniff,.37,.21,.12,.08)
  box(mesh,0xfc978d,0,.357+sniff,.413,.068,.054,.03)
  for(const s of [-1,1]) {
    box(mesh,coat,s*.154,.16,-.16,.154,.25,.24)
    box(mesh,cream,s*.15,.055,-.075,.14,.11,.25,lift*.5)
    box(mesh,cream,s*.11,.09,.18,.1,.18,.115,-lift*.45)
    box(mesh,dark,s*.158,.427+sniff,.349,.081,.088,.05)
    box(mesh,0xffffff,s*.146,.449+sniff,.377,.027,.027,.009)
    const lean = -s*(.14+.09*Math.sin(time*3+s))
    box(mesh,coat,s*.117,.663+sniff,.151,.117,.336,.11,-lift*.39,lean)
    box(mesh,0xf2978c,s*.117,.662+sniff,.206,.063,.234,.02,-lift*.39,lean)
  }
}

function butterfly(mesh,animal,time,size) {
  const {x,y,z,coat,dx,dz} = animal
  const u = time*1.6
  const travel = .5+.58*Math.sin(u), drift = .24*Math.sin(u*2)
  const yaw = Math.atan2(dx,dz) + Math.atan2(.48*Math.cos(u*2),.58*Math.cos(u))
  pose(x+dx*travel+dz*drift, y+1.07+.24*Math.cos(u*2.6), z+dz*travel-dx*drift, yaw,size)
  box(mesh,dark,0,0,0,.043,.045,.18)
  const flap = .47+.75*Math.sin(time*29)
  for (const s of [-1,1]) {
    const a = Math.cos(flap)*s, b = Math.sin(flap)
    box(mesh,coat,a*.102,b*.102,.036,.197,.025,.13,0,s*flap)
    box(mesh,coat,a*.074,b*.074,-.068,.14,.025,.08,0,s*flap)
    box(mesh,dark,a*.197,b*.197,.036,.027,.028,.13,0,s*flap)
    box(mesh,cream,a*.16,b*.16+.016,.065,.028,.016,.037,0,s*flap)
  }
}

export class Wildlife {
  constructor(scene,seed,flat) {
    this.seed = seed
    this.flat = flat
    this.time = 0
    this.spots = []
    const geometry = new T.BoxGeometry()
    const normal = geometry.getAttribute('normal')
    const shade = new T.BufferAttribute(new Float32Array(normal.count*3),3)
    for (let i=0;i<normal.count;i++) {
      const light = .74+.26*normal.getY(i)+.08*normal.getZ(i)
      shade.setXYZ(i,light,light,light)
    }
    geometry.setAttribute('color',shade)
    // 5x5 cells, up to 2 rabbits (19 boxes each) and a butterfly (9 boxes).
    this.mesh = new T.InstancedMesh(geometry,new T.MeshBasicMaterial({vertexColors:true}),25*47)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.setColorAt(0,new T.Color())
    this.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
  }

  populate(cx,cz) {
    this.cx = cx
    this.cz = cz
    this.spots.length = 0
    for (let i=cx-2;i<=cx+2;i++) for (let j=cz-2;j<=cz+2;j++) {
      let state = this.seed ^ Math.imul(i,73856093) ^ Math.imul(j,19349663)
      const random = () => ((state = Math.imul(state,1664525)+1013904223)>>>0)/4294967296
      const origin = i===0 && j===0
      const x = origin ? -4 : i*CELL+Math.floor(random()*10)-5
      const z = origin ? -3 : j*CELL+Math.floor(random()*10)-5
      const count = random() < .32 && !origin ? 2 : 1
      for (let k=0;k<=count;k++) {
        const insect = k===count
        const a = x+(insect ? (origin ? 7 : 3) : k*2)
        const b = z+(insect ? 0 : k*2)
        const y = surface(this.seed,a,b,this.flat)
        // Require two adjacent level blocks so the path never clips a bank.
        const first = origin ? 2 : Math.floor(random()*4)
        for(let l=0;l<4;l++) {
          const dir = (first+l)%4
          const dx = [1,0,-1,0][dir], dz = [0,1,0,-1][dir]
          if(surface(this.seed,a+dx,b+dz,this.flat)!==y) continue
          const palette = insect ? wings : coats
          this.spots.push({x:a+.5,y:y+1,z:b+.5,dx,dz,insect,offset:random()*25,
            coat:palette[Math.floor(random()*palette.length)]})
          break
        }
      }
    }
  }

  update(dt,player,get,daylight) {
    const mesh = this.mesh
    this.time += dt
    const cx = Math.round(player.x/CELL), cz = Math.round(player.z/CELL)
    if (cx!==this.cx || cz!==this.cz) this.populate(cx,cz)
    mesh.count = 0
    mesh.material.color.setScalar(.14+.86*daylight)
    for (const spot of this.spots) {
      const {x,y,z,dx,dz,insect,offset} = spot
      const distance = Math.hypot(player.x-x,player.z-z,player.y-y)
      if (distance>=RANGE) continue
      const size = clamp((RANGE-distance)/5) * (insect ? clamp((daylight-.2)*3) : 1)
      if (!size) continue
      // Check edited blocks and loaded chunks at both ends of the path.
      let clear = true
      for (let t=0;t<=1;t++) {
        const a = x-.5+dx*t, b = z-.5+dz*t
        if (get(a,y-1,b)!==1) { clear=false; break }
        const id = get(a,y,b)
        if (id!==0 && !(insect && id>=23 && id<=25) || insect && get(a,y+1,b)!==0) {
          clear=false
          break
        }
      }
      if(clear) (insect ? butterfly : rabbit)(mesh,spot,this.time+offset,size)
    }
    for (const attribute of [mesh.instanceMatrix,mesh.instanceColor]) {
      attribute.clearUpdateRanges()
      if (mesh.count) {
        attribute.addUpdateRange(0,mesh.count*attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
