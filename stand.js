// What makes a warrior a chess piece: a turned stone body, like the ones on a tournament set, that hides the legs while the piece stands and breaks away when it fights.
import * as THREE from 'three';
import { N3 } from './noise.js';

// Height of the turned part, how far the figure is lifted, extra size while standing, and the width of foot and collar.
export const STAND = { p: [.36, .06, 1.0, .29, .175], n: [.13, .13, 1.04, .40, .33], b: [.46, .10, 1.10, .345, .215], r: [.44, .08, 1.06, .37, .26], q: [.52, .12, 1.12, .365, .215], k: [.54, .13, 1.14, .38, .235] };
export const STONE = { w: new THREE.Color(.40, .32, .215), b: new THREE.Color(.030, .040, .037) };
const BAND = { w: new THREE.Color(.85, .56, .20), b: new THREE.Color(.12, .20, .15) }, cache = {};

function shape(k) {
  if (cache[k]) return cache[k]; const [h, , , f, c] = STAND[k], low = k === 'n', w = c * .66;
  const P = low ? [[0, 0], [f, 0], [f * 1.03, .02], [f * 1.03, .04], [f * .97, .055], [f * .93, .06], [f * .95, .075], [f * .93, .09], [f * .87, .1], [f * .85, .12], [f * .83, h], [0, h]]
    : [[0, 0], [f, 0], [f * 1.03, .02], [f * 1.03, .045], [f * .97, .065], [f * .9, .07], [f * .92, .085], [f * .9, .1], [f * .8, .112], [f * .7, .13], [f * .58, .165], [w * 1.12, .22], [w, h * .55 + .05], [w * 1.02, h - .085], [w * 1.14, h - .07], [c * .98, h - .058], [c * 1.05, h - .045], [c * 1.05, h - .032], [c * .95, h - .02], [c * .86, h - .012], [c * .86, h], [0, h]];
  return cache[k] = new THREE.LatheGeometry(P.map(([x, y]) => new THREE.Vector2(x, y)), 44);
}
const ball = new THREE.SphereGeometry(1, 28, 20);

function material(s, k, round) {
  const h = STAND[k][0], m = new THREE.MeshStandardMaterial({ roughness: .42, metalness: 0 }), u = m.userData.u = { uC: { value: STONE[s] }, uBand: { value: BAND[s] }, uH: { value: round ? -1 : h }, uDim: { value: s === 'b' ? 1 : 0 }, uFade: { value: 0 }, uBlood: { value: 0 }, uBloodC: { value: new THREE.Color(0, 0, 0) } };
  m.onBeforeCompile = q => {
    Object.assign(q.uniforms, u); q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform vec3 uC, uBand, uBloodC; uniform float uH, uDim, uFade, uBlood;' + N3)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uFade > 0.0) { vec2 c = floor(mod(gl_FragCoord.xy, 4.0)); if (mod(c.x * 5.0 + c.y * 7.0, 16.0) / 16.0 < uFade) discard; }')
      .replace('#include <emissivemap_fragment>', `
        vec3 o = uH < 0.0 ? vO * .16 : vO; float a = n3(o * 7.0 + 3.0), b = n3(o * vec3(19.0, 9.0, 19.0)), v = pow(max(1.0 - abs(n3(o * vec3(9.0, 5.0, 9.0) + a * 1.6) - .5) * 2.0, 0.0), 14.0);
        diffuseColor.rgb = uC * (.62 + .5 * a + .22 * b); diffuseColor.rgb = mix(diffuseColor.rgb, uDim > .5 ? vec3(.05, .16, .10) : uC * .38, v * .6); { float gr = smoothstep(.36, .74, n3(o * vec3(8.0, 3.5, 8.0) + 20.0) * .55 + b * .25 + n3(o * 37.0) * .2), foot = smoothstep(.12, .0, o.y) * step(0.0, uH); diffuseColor.rgb *= mix(vec3(1.0), uDim > .5 ? vec3(.5, .55, .5) : vec3(.50, .40, .29), min(1.0, gr * .75 + foot * .5)) * .86; float ck = smoothstep(.014, .004, abs(n3(o * 6.5 + 40.0) - .5)) * smoothstep(.5, .62, n3(o * 3.3 + 11.0)); diffuseColor.rgb *= 1.0 - .75 * ck; } roughnessFactor = .38 + .36 * b;
        if (uH > 0.0) { float band = smoothstep(.0065, .004, abs(vO.y - .078)) + step(.2, uH) * smoothstep(.0085, .006, abs(vO.y - (uH - .038))); band = min(1.0, band); diffuseColor.rgb = mix(diffuseColor.rgb, uBand * (.6 + .5 * b), band); metalnessFactor = band; roughnessFactor = mix(roughnessFactor, .3, band); totalEmissiveRadiance += uDim * band * vec3(.03, .42, .17) * .55; diffuseColor.rgb *= .55 + .45 * smoothstep(0.0, .10, vO.y); }
        else { float slit, glow; if (uDim < .5) { slit = max(smoothstep(.085, .055, abs(vO.y - .12)) * smoothstep(.70, .62, abs(vO.x)), smoothstep(.07, .045, abs(vO.x)) * smoothstep(.62, .54, abs(vO.y + .12))) * smoothstep(.2, .4, vO.z); glow = slit * smoothstep(.5, .1, length(vec2(abs(vO.x) - .26, vO.y - .12))) * .55; float seam = smoothstep(.035, .015, abs(vO.x)) * step(vO.z, .3) + smoothstep(.03, .012, abs(vO.y - .34)); diffuseColor.rgb *= 1.0 - .6 * min(1.0, seam); }
          else { float ax = abs(vO.x), front = smoothstep(.2, .4, vO.z), ey = abs(vO.y - .02 - ax * .42) + max(0.0, .10 - ax) * .8; slit = smoothstep(.075, .045, ey) * smoothstep(.62, .54, ax); glow = slit * front * smoothstep(.62, .20, ax) * .8; float holes = smoothstep(.034, .022, length(vec2(fract(ax * 7.0) - .5, fract((vO.y + .5) * 7.0) - .5) / 7.0)) * step(.12, ax) * step(ax, .44) * step(-.62, vO.y) * step(vO.y, -.20); slit = max(slit, holes) * front;
            float rust = smoothstep(.42, .66, n3(vO * 5.0) * .6 + n3(vO * 17.0) * .4), seam = smoothstep(.05, .02, ax) * step(vO.y, .9) + smoothstep(.03, .012, abs(vO.y - .36)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.3, vec3(.085, .040, .018), rust * .85); metalnessFactor = .55 * (1.0 - rust); roughnessFactor = mix(.42, .85, rust); diffuseColor.rgb *= 1.0 - .6 * min(1.0, seam); }
          diffuseColor.rgb *= 1.0 - .97 * min(1.0, slit); totalEmissiveRadiance += glow * (uDim > .5 ? vec3(.2, 1.6, .7) : vec3(1.7, .75, .2)); }
        if (uBlood > 0.0) { float bn = n3(o * vec3(9.0, 5.0, 9.0) + 9.0) * .56 + n3(o * vec3(23.0, 12.0, 23.0)) * .3 + n3(o * 52.0) * .14, th = .80 - uBlood * .36, bl = smoothstep(th, th + .035, bn); diffuseColor.rgb = mix(diffuseColor.rgb, uBloodC * .8, bl * .95); roughnessFactor = mix(roughnessFactor, .2, bl); metalnessFactor *= 1.0 - bl; }`);
  };
  m.customProgramCacheKey = () => 'stand'; return m;
}

export class Stand {
  constructor(unit) {
    const { s, k } = unit; this.k = k; this.h = STAND[k][0]; this.mesh = new THREE.Mesh(shape(k), material(s, k)); this.mesh.castShadow = this.mesh.receiveShadow = true; unit.root.add(this.mesh); this.materials = [this.mesh.material];
    // Pawns wear the plain round head of a chess pawn, with eyes burning behind a slit.
    if (k === 'p') { this.ball = new THREE.Mesh(ball, material(s, k, true)); this.ball.castShadow = true; unit.root.add(this.ball); this.materials.push(this.ball.material); }
  }
  // m runs from 0, gone, to 1, standing.
  set(m) { const on = m > .004; this.mesh.visible = on; this.mesh.scale.set(1, Math.max(.001, m), 1); if (this.ball) this.ball.visible = m > .5; }
  dispose() { for (const m of this.materials) m.dispose(); }
}
