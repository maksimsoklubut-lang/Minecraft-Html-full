import * as T from '../vendor/three.js'
import {World} from './world.js'

// The sky is a single draw. Work in rays rather than screen space so the
// clouds and the square sun stay fixed in the world as the camera turns.
function skyDome(){
  const mat=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{horizon:{value:new T.Color()},sun:{value:new T.Vector3()},light:{value:1},clock:{value:0},clouds:{value:true}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 horizon, sun;
      uniform float light, clock;
      uniform bool clouds;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float cloud(vec2 p){
        vec2 i=floor(p);
        return step(.885,hash(floor(i/vec2(6.,4.))))+step(.92,hash(floor((i+2.)/vec2(5.,3.))));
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
        if(clouds && d.y>.035){
          vec2 uv=d.xz*9./d.y + vec2(clock*.14+12.,-17.);
          float upper=cloud(uv*.93),base=cloud(uv);
          vec3 color=mix(vec3(.038,.05,.101),vec3(1.,.992,.94),light);
          if(base>0.)color*=vec3(.79,.88,1.);
          if(max(upper,base)>0.)c=mix(c,color,smoothstep(.04,.19,d.y)*.9);
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.BoxGeometry(2,2,2),mat)
  sky.frustumCulled=false
  sky.renderOrder=-10
  return sky
}

export class View{
  constructor(canvas){
    this.renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'})
    this.scene=new T.Scene()
    this.camera=new T.PerspectiveCamera(70,1,.04,600)
    this.sky=skyDome()
    this.scene.add(this.sky)
    this.scene.fog=new T.Fog(0xbee9ff,45,95)
    this.atlas=new T.TextureLoader().load('./assets/atlas.png')
    this.atlas.colorSpace=T.SRGBColorSpace
    this.atlas.magFilter=T.NearestFilter
    this.atlas.minFilter=T.NearestMipmapLinearFilter
    this.atlas.generateMipmaps=true
    const box=new T.BoxGeometry(1.005,1.005,1.005)
    this.target=new T.LineSegments(new T.EdgesGeometry(box),new T.LineBasicMaterial({color:0x151619}))
    this.scene.add(this.target)
    this.target.visible=false
    box.dispose()
  }
  load(record,onError){
    this.world?.dispose()
    this.target.visible=false
    return this.world=new World(this.scene,this.atlas,record,onError)
  }
  resize(scale,fov){
    const ratio=Math.min(devicePixelRatio,1.6,Math.sqrt(3000000/(innerWidth*innerHeight)))*scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(innerWidth,innerHeight,false)
    this.camera.fov=fov
    this.camera.aspect=innerWidth/innerHeight
    this.camera.updateProjectionMatrix()
  }
  draw(player,hit,time,clock,radius,clouds){
    const {camera,scene,sky,renderer,world,target}=this
    camera.position.set(player.x,player.eyeY,player.z)
    camera.rotation.set(player.pitch,player.yaw,0,'YXZ')
    if(hit)target.position.set(hit.x+.5,hit.y+.5,hit.z+.5)
    target.visible=!!hit
    sky.position.copy(camera.position)
    const uniforms=sky.material.uniforms
    const angle=time*2*Math.PI
    const sun=uniforms.sun.value.set(-Math.cos(angle)*.83,Math.sin(angle),-.89).normalize()
    const daylight=T.MathUtils.smoothstep(sun.y,-.24,.32)
    const dusk=1-T.MathUtils.smoothstep(Math.abs(sun.y),0,.29)
    uniforms.light.value=daylight
    uniforms.clock.value=clock
    uniforms.clouds.value=clouds
    const fog=scene.fog
    fog.color.setRGB(.026+.53*daylight+.44*dusk,.043+.77*daylight-.13*dusk,.139+.86*daylight-.32*dusk)
    uniforms.horizon.value.copy(fog.color)
    fog.near=radius*4.8
    fog.far=radius*16
    sky.visible=!player.underwater
    if(player.underwater){
      fog.near=.1;fog.far=16;fog.color.setHex(0x2257a1).multiplyScalar(.4+.6*daylight)
    }
    renderer.setClearColor(fog.color)
    world.solid.color.setRGB(.18+.9*daylight+.25*dusk,.23+.84*daylight,.42+.61*daylight-.12*dusk)
    world.water.color.copy(world.solid.color)
    renderer.render(scene,camera)
    return daylight
  }
}
