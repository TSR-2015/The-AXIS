import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// Coastal launch site. Keep reflections local to the launch pad group so
// the second camera pass disappears when the vehicle leaves the atmosphere.
export function launchSea(renderer) {
  const lowPower = matchMedia('(pointer: coarse)').matches;
  const shader = {
    name: 'LaunchSea',
    uniforms: { ...Reflector.ReflectorShader.uniforms, seconds: {value: 0} },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 mirror;
      varying vec3 world;
      void main(){
        vec4 p=vec4(position,1.);
        world=(modelMatrix*p).xyz;
        mirror=textureMatrix*p;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float seconds;
      varying vec4 mirror;
      varying vec3 world;
      void main(){
        vec2 p=world.xz;
        float t=seconds*.8;
        vec2 wave=sin(p*.44+t)+.55*cos(p.yx*.81-t)+.22*sin(p*2.9+t);
        vec3 n=normalize(vec3(wave.x*.065,1.,wave.y*.065));
        vec3 view=normalize(cameraPosition-world);
        float fresnel=.055+.9*pow(1.-clamp(dot(n,view),0.,1.),5.);
        float shore=length(p)-82.+wave.x*.65;
        vec3 sea=mix(vec3(.025,.44,.38),vec3(.006,.072,.145),smoothstep(0.,36.,shore));
        float focus=abs(sin(p.x*.7+wave.y+t)+cos(p.y*.85+wave.x-t));
        float caustic=1.-smoothstep(0.,.14+fwidth(focus),focus);
        sea+=vec3(.11,.24,.18)*caustic*exp(-max(0.,shore)*.09);
        sea+=.36*(1.-smoothstep(0.,1.6,abs(shore)));
        vec3 sky=vec3(.35,.7,.96);
        #ifdef MIRROR_PASS
          sky=texture2D(tDiffuse,mirror.xy/mirror.w+wave*.003).rgb;
        #endif
        float light=pow(max(dot(reflect(-view,n),normalize(vec3(.4,.7,.6))),0.),120.);
        gl_FragColor=vec4(mix(sea,sky,fresnel)+light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  };
  const geometry = new THREE.CircleGeometry(420,96);
  const size = lowPower ? 192 : 512;
  let sea;
  if (renderer.extensions.has('EXT_color_buffer_float')) {
    sea = new Reflector(geometry,{shader,textureWidth:size,textureHeight:size,multisample:0,clipBias:.002});
    sea.material.defines.MIRROR_PASS = 1;
  } else {
    sea = new THREE.Mesh(geometry,new THREE.ShaderMaterial(shader));
    sea.dispose = () => sea.material.dispose();
  }
  sea.rotation.x=-Math.PI/2;
  sea.position.y=-.38;
  return sea;
}
