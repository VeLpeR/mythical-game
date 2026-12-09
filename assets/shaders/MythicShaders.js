import * as THREE from 'three';

/**
 * Custom GLSL shaders for Gerstner-Fresnel astral water, flowing volcanic lava,
 * cinematic filmic post-processing, character rim-lighting, and combat VFX.
 */
export class MythicShaders {
  static createWaterMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color('#082f49') },
        uShallowColor: { value: new THREE.Color('#38bdf8') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float w1 = sin(pos.x * 0.45 + uTime * 2.1) * cos(pos.y * 0.35 + uTime * 1.5);
          float w2 = sin((pos.x + pos.y) * 0.8 - uTime * 2.7) * 0.5;
          pos.z += (w1 * 0.16 + w2 * 0.08);
          float dx = cos(pos.x * 0.45 + uTime * 2.1) * 0.16 * 0.45;
          float dy = -sin(pos.y * 0.35 + uTime * 1.5) * 0.16 * 0.35;
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vWaveNormal = normalize(vec3(-dx, 1.0, -dy));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        void main() {
          vec3 N = normalize(vWaveNormal + vec3(
            sin(vUv.x * 42.0 + uTime * 2.8) * 0.09,
            0.0,
            cos(vUv.y * 38.0 - uTime * 2.3) * 0.09
          ));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 72.0);
          float ripple = sin(vUv.x * 32.0 + uTime * 2.4) * cos(vUv.y * 32.0 - uTime * 1.9);
          float foam = smoothstep(0.62, 0.96, ripple);
          vec3 skyReflect = vec3(0.62, 0.84, 1.0);
          vec3 baseCol = mix(uDeepColor, uShallowColor, 0.35 + 0.35 * ripple);
          vec3 col = mix(baseCol, skyReflect, fresnel * 0.65);
          col += vec3(1.0, 0.93, 0.78) * spec * 1.1;
          col += vec3(0.75, 0.92, 1.0) * foam * 0.28;
          gl_FragColor = vec4(col, clamp(0.76 + fresnel * 0.2, 0.0, 0.96));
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
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        void main() {
          vec2 uv = vUv * 8.0;
          float f1 = noise(uv + vec2(uTime * 0.28, -uTime * 0.19));
          float f2 = noise(uv * 2.1 - vec2(uTime * 0.35, uTime * 0.22));
          float vein = f1 * 0.65 + f2 * 0.35;
          float heat = smoothstep(0.38, 0.78, vein);
          float pulse = 0.5 + 0.5 * sin(uTime * 3.2 + vein * 6.0);
          vec3 crust = vec3(0.14, 0.03, 0.02);
          vec3 magma = mix(vec3(0.95, 0.22, 0.02), vec3(1.0, 0.88, 0.28), heat * (0.65 + 0.35 * pulse));
          vec3 col = mix(crust, magma, heat);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  static createCinematicPassShader() {
    return {
      uniforms: {
        tDiffuse: { value: null },
        uVignette: { value: 0.34 },
        uAberration: { value: 0.0008 },
        uContrast: { value: 1.07 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uVignette;
        uniform float uAberration;
        uniform float uContrast;
        varying vec2 vUv;
        void main() {
          vec2 centered = vUv - 0.5;
          float dist = length(centered);
          vec2 offset = centered * uAberration * (0.4 + dist * 1.4);
          float r = texture2D(tDiffuse, vUv + offset).r;
          float g = texture2D(tDiffuse, vUv).g;
          float b = texture2D(tDiffuse, vUv - offset).b;
          vec3 col = vec3(r, g, b);

          // Filmic split-tone grading (cool indigo shadows, warm amber highlights)
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 shadowTint = vec3(0.92, 0.95, 1.08);
          vec3 highTint = vec3(1.06, 1.01, 0.94);
          col *= mix(shadowTint, highTint, smoothstep(0.15, 0.82, luma));
          col = (col - 0.5) * uContrast + 0.5;

          // Cinematic soft vignette
          float vig = 1.0 - smoothstep(0.42, 0.96, dist) * uVignette;
          col *= vig;

          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }
      `,
    };
  }

  static applyRimLightShader(material, colorHex = '#fbbf24', power = 3.2, strength = 0.42) {
    if (!material || material.userData?.hasRimShader) return material;
    material.userData = material.userData || {};
    material.userData.hasRimShader = true;
    const prevCompile = material.onBeforeCompile;
    const rimColor = new THREE.Color(colorHex);

    material.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(material, shader, renderer);
      shader.uniforms.uRimColor = { value: rimColor };
      shader.uniforms.uRimPower = { value: power };
      shader.uniforms.uRimStrength = { value: strength };
      shader.fragmentShader =
        'uniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;\n' +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          float rimNdotV = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          float rimFactor = pow(1.0 - rimNdotV, uRimPower) * uRimStrength;
          gl_FragColor.rgb += uRimColor * rimFactor;
          #include <dithering_fragment>
          `
        );
    };
    return material;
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
