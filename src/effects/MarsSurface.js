import * as THREE from 'three';

// Integrate a wind-driven dust layer along each sky ray. The shell is
// centred per camera so both players see the same sun at infinity.
export function marsSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { seconds: { value: 0 } },
    vertexShader: `
      varying vec3 direction;
      void main(){
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
      }`,
    fragmentShader: `
      uniform float seconds;
      varying vec3 direction;
      float hash(vec2 p){
        vec3 q = fract(p.xyx * .1031);
        q += dot(q,q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 ray=normalize(direction);
        float sun=max(0.,dot(ray,normalize(vec3(-6.,3.5,12.))));
        vec3 horizon=vec3(.93,.41,.19);
        vec3 sky=mix(horizon,vec3(.065,.054,.06),smoothstep(0.,.5,ray.y));
        float transmission=1.;
        for(int i=0;i<5;i++){
          float t=3.+float(i)*4.;
          float density=noise(ray.xz*t*.38+vec2(seconds*.025,0.));
          transmission*=exp(-.22*density*exp(-abs(ray.y)*t));
        }
        sky=mix(vec3(1.15,.63,.32),sky,transmission);
        sky+=vec3(1.,.83,.63)*(.65*pow(sun,18.)+3.*pow(sun,450.)+6.*smoothstep(.9995,.9998,sun));
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500,32,16),material);
  sky.frustumCulled=false;
  sky.renderOrder=-10;
  return sky;
}

export function finishRover(body, panels) {
  // Use the packed microtexture as a stable chipped-paint mask.
  body.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float grain=texture2D(roughnessMap,vRoughnessMapUv).g;
      vec2 edge=abs(fract(vRoughnessMapUv*.25)-.5);
      float wear=smoothstep(.835,.87,grain+.075*smoothstep(.43,.5,max(edge.x,edge.y)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.075,.052),wear);
    `);
  };
  panels.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 cells=vNormalMapUv*vec2(1.5,2.);
      vec2 border=abs(fract(cells)-.5);
      float grid=smoothstep(.45,.49,max(border.x,border.y));
      float tile=fract(dot(floor(cells),vec2(.37,.79)));
      diffuseColor.rgb=mix(diffuseColor.rgb*(.7+.6*tile),vec3(.35,.48,.6),grid);
    `).replace('#include <opaque_fragment>', `
      float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=vec3(.055,.12,.24)*(.22+rim);
      #include <opaque_fragment>
    `);
  };
}
