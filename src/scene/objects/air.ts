// The air in the hall: the beams of the lights that are still on, and dust drifting through them.
// Nothing here can be picked.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Mesh,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import type { SceneModule } from "../types.ts";

const DUST = 420;

export function air(): SceneModule {
  const beams: ShaderMaterial[] = [];
  let dust: ShaderMaterial;

  return {
    mount(c) {
      const up = new Vector3(0, 1, 0);
      const pts = new Float32Array(DUST * 3);
      const seeds = new Float32Array(DUST);
      c.anchors.lights.forEach((l, li) => {
        const pos = new Vector3().fromArray(l.pos);
        const dir = new Vector3().fromArray(l.target).sub(pos);
        const length = dir.length() * (l.house ? 1.15 : 1.25);
        dir.normalize();
        const radius = Math.tan(((l.angle / 2) * Math.PI) / 180) * length * 0.85;
        const geometry = new ConeGeometry(radius, length, 40, 1, true);
        geometry.translate(0, -length / 2, 0); // apex at the lamp
        const material = new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          blending: AdditiveBlending,
          uniforms: {
            uColor: { value: new Color().fromArray(l.color) },
            uStrength: { value: l.house ? 0.05 : 0.085 },
            uTime: { value: 0 },
            uSeed: { value: li * 1.7 },
          },
          vertexShader: `varying vec3 vN; varying vec3 vV; varying float vAlong;
            void main() {
              vAlong = uv.y; // 1 at the lamp, 0 at the far end
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vN = normalize(normalMatrix * normal);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `uniform vec3 uColor; uniform float uStrength; uniform float uTime; uniform float uSeed;
            varying vec3 vN; varying vec3 vV; varying float vAlong;
            void main() {
              float facing = abs(dot(normalize(vN), normalize(vV)));
              float edge = pow(facing, 2.5);                       // fades out at the silhouette
              float along = smoothstep(0.0, 0.25, vAlong) * mix(0.35, 1.0, vAlong) * smoothstep(1.0, 0.93, vAlong);
              float breathe = 0.93 + 0.07 * sin(uTime * 0.6 + uSeed);
              gl_FragColor = vec4(uColor * uStrength * edge * along * breathe, 1.0);
            }`,
        });
        const cone = new Mesh(geometry, material);
        cone.position.copy(pos);
        cone.quaternion.setFromUnitVectors(up.clone().negate(), dir);
        cone.renderOrder = 3;
        c.scene.add(cone);
        beams.push(material);
      });

      // dust: scattered inside the beams
      const lights = c.anchors.lights;
      const a = new Vector3();
      const b = new Vector3();
      for (let i = 0; i < DUST; i++) {
        const l = lights[i % lights.length];
        const pos = a.fromArray(l.pos);
        const dir = b.fromArray(l.target).sub(pos);
        const t = 0.25 + Math.random() * 0.75;
        const spread = Math.tan(((l.angle / 2) * Math.PI) / 180) * dir.length() * t * 0.8;
        pos.addScaledVector(dir, t);
        pos.x += (Math.random() * 2 - 1) * spread;
        pos.z += (Math.random() * 2 - 1) * spread;
        pos.y = Math.max(0.15, pos.y + (Math.random() * 2 - 1) * spread * 0.5);
        pos.toArray(pts, i * 3);
        seeds[i] = Math.random() * 100;
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(pts, 3));
      geometry.setAttribute("seed", new BufferAttribute(seeds, 1));
      dust = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
        vertexShader: `attribute float seed; uniform float uTime; uniform float uScale; varying float vTwinkle;
          void main() {
            vec3 p = position;
            float t = uTime * 0.07;
            p.x += sin(t * 1.3 + seed) * 0.22;
            p.y += sin(t * 0.9 + seed * 1.7) * 0.16;
            p.z += cos(t * 1.1 + seed * 0.6) * 0.22;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vTwinkle = 0.45 + 0.55 * sin(uTime * 0.8 + seed * 3.0);
            gl_PointSize = clamp(uScale * 0.006 / -mv.z, 1.0, 5.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.1, d) * 0.3 * vTwinkle;
            gl_FragColor = vec4(vec3(1.0, 0.82, 0.6) * a, 1.0);
          }`,
      });
      const points = new Points(geometry, dust);
      points.frustumCulled = false;
      points.renderOrder = 4;
      c.scene.add(points);
    },
    frame(t) {
      for (const m of beams) m.uniforms.uTime.value = t;
      dust.uniforms.uTime.value = t;
    },
    input() {},
    stop() {},
  };
}
