import * as THREE from 'three';

/**
 * Custom GLSL shaders for astral water, volcanic lava, and the Brahmastra cosmic beam.
 */
export class MythicShaders {
  static createWaterMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color('#0c4a6e') },
        uShallowColor: { value: new THREE.Color('#38bdf8') },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.z += sin(pos.x * 0.4 + uTime * 2.0) * 0.14 + cos(pos.y * 0.35 + uTime * 1.6) * 0.12;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        varying vec2 vUv;
        void main() {
          float wave = sin(vUv.x * 26.0 + uTime * 2.2) * cos(vUv.y * 26.0 - uTime * 1.7);
          float foam = smoothstep(0.55, 0.95, wave);
          vec3 col = mix(uDeepColor, uShallowColor, 0.45 + 0.35 * wave);
          col += vec3(0.45, 0.8, 1.0) * foam * 0.35;
          gl_FragColor = vec4(col, 0.78);
        }
      `,
    });
  }

  static createLavaMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float n = sin(vUv.x * 16.0 + uTime * 1.5) * cos(vUv.y * 16.0 + uTime * 1.1);
          float pulse = 0.5 + 0.5 * sin(uTime * 3.0 + n * 4.0);
          vec3 crust = vec3(0.22, 0.04, 0.02);
          vec3 magma = mix(vec3(1.0, 0.25, 0.0), vec3(1.0, 0.82, 0.2), pulse);
          vec3 col = mix(crust, magma, smoothstep(-0.2, 0.65, n));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  static createCosmicBeamMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float core = 1.0 - abs(vUv.x - 0.5) * 2.0;
          core = pow(max(0.0, core), 2.0);
          float spiral = 0.5 + 0.5 * sin(vUv.y * 30.0 - uTime * 14.0);
          vec3 col = mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.96, 0.72), core);
          col += vec3(0.4, 0.7, 1.0) * spiral * 0.35;
          gl_FragColor = vec4(col, core * uAlpha);
        }
      `,
    });
  }

  static createSlashRibbonMaterial(colorHex = '#fde047') {
    return new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uProgress: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uProgress;
        varying vec2 vUv;
        void main() {
          float edge = smoothstep(0.0, 0.3, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x));
          float radial = sin(vUv.y * 3.14159);
          float alpha = edge * radial * (1.0 - uProgress);
          vec3 col = mix(uColor, vec3(1.0), 0.35 * radial);
          gl_FragColor = vec4(col, alpha * 0.95);
        }
      `,
    });
  }

  static createShockwaveMaterial(colorHex = '#fbbf24') {
    return new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uAlpha: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float ring = smoothstep(0.6, 0.88, d) * (1.0 - smoothstep(0.88, 1.0, d));
          float cracks = step(0.45, sin(atan(vUv.y - 0.5, vUv.x - 0.5) * 12.0));
          float a = (ring + cracks * 0.25 * (1.0 - d)) * uAlpha;
          gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
        }
      `,
    });
  }
}
