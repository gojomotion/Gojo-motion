// HDR method colour maths against reference values taken from ffmpeg/zimg running the recipe on flat colour patches.
import { createPqConverter } from '../src/pq.js';
const REF = [[[255, 255, 255], [723, 512, 512]], [[0, 0, 0], [64, 512, 512]], [[128, 128, 128], [567, 512, 512]], [[64, 64, 64], [423, 512, 512]], [[255, 0, 0], [523, 424, 620]],
  [[0, 255, 0], [677, 415, 471]], [[0, 0, 255], [385, 690, 549]], [[200, 150, 120], [615, 483, 533]], [[20, 20, 20], [233, 512, 512]], [[235, 235, 235], [704, 512, 512]]];
let worst = 0;
for (const [rgb, want] of REF) {
  const o = createPqConverter(2, 2)(new Uint8ClampedArray([1, 2, 3, 4].flatMap(() => [...rgb, 255]))), got = [o[0], o[4], o[5]];
  worst = Math.max(worst, ...got.map((v, i) => Math.abs(v - want[i])));
  console.log(rgb.join(','), 'got', got.join(' '), 'want', want.join(' '));
}
console.log('worst difference', worst, 'of 1023');
if (worst > 2) process.exit(1);
