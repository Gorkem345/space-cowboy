import * as THREE from 'three/webgpu';
import {
  pass, uniform, screenUV, length, smoothstep, mix, vec3, vec4, float
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

/**
 * Multi-pass TSL post-processing pipeline (Section 3.3):
 *   Pass 1: Render scene into an offscreen HDR texture (`pass(scene, camera)`)
 *   Pass 2+: Separable mip-chain Bloom (`BloomNode`) extracting bright lasers, flames, and star
 *   Final composite: Scene + Bloom -> subtle vignette -> red damage flash uniform
 */
export function createPostProcessing(renderer, scene, camera) {
  const post = new THREE.PostProcessing(renderer);
  const hitFlash = uniform(0.0);

  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');

  // Bloom: (input, strength, radius, threshold)
  const bloomPass = bloom(sceneColor, 0.48, 0.35, 0.82);

  // Subtle frontier vignette darkening the screen corners
  const distFromCenter = length(screenUV.sub(0.5));
  const vignette = float(1.0).sub(smoothstep(0.45, 0.92, distFromCenter).mul(0.36));

  // Combine scene + bloom, apply vignette, then blend red damage flash when hit
  const lit = sceneColor.rgb.add(bloomPass.rgb).mul(vignette);
  const flashColor = vec3(1.0, 0.12, 0.06);
  const finalRgb = mix(lit, flashColor, hitFlash.mul(0.55));

  post.outputNode = vec4(finalRgb, 1.0);

  return {
    post,
    triggerHitFlash() {
      hitFlash.value = 1.0;
    },
    update(realDt) {
      if (hitFlash.value > 0) {
        hitFlash.value = Math.max(0, hitFlash.value - realDt * 2.4);
      }
    },
    render() {
      post.render();
    },
  };
}