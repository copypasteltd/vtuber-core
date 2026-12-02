import test from "node:test";
import assert from "node:assert/strict";
import { FaceMapper } from "../web/face-mapping.mjs";
import {
  DEFAULT_TUNING,
  recoverTuning,
  sanitizeTuning,
} from "../web/capture-tuning.mjs";

const PARAM_IDS = [
  "ParamAngleX",
  "ParamAngleY",
  "ParamAngleZ",
  "ParamBodyAngleX",
  "ParamBodyAngleY",
  "ParamBodyAngleZ",
  "ParamEyeLOpen",
  "ParamEyeROpen",
  "ParamEyeBallX",
  "ParamEyeBallY",
  "ParamBrowLY",
  "ParamBrowRY",
  "ParamMouthOpenY",
  "ParamMouthForm",
];
const SHAPES = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "jawOpen",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "eyeLookInLeft",
  "eyeLookOutLeft",
  "eyeLookInRight",
  "eyeLookOutRight",
  "eyeLookUpLeft",
  "eyeLookDownLeft",
  "eyeLookUpRight",
  "eyeLookDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "browDownLeft",
  "browDownRight",
];

function matrix({ x = 0, y = 0, z = 0 } = {}) {
  const yaw = (x * Math.PI) / 180,
    pitch = (-y * Math.PI) / 180,
    roll = (-z * Math.PI) / 180;
  const [cx, sx, cy, sy, cz, sz] = [
    Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw),
    Math.sin(yaw),
    Math.cos(roll),
    Math.sin(roll),
  ];
  return {
    rows: 4,
    columns: 4,
    data: new Float32Array([
      cz * cy,
      sz * cy,
      -sy,
      0,
      cz * sy * sx - sz * cx,
      sz * sy * sx + cz * cx,
      cy * sx,
      0,
      cz * sy * cx + sz * sx,
      sz * sy * cx - cz * sx,
      cy * cx,
      0,
      0,
      0,
      -35,
      1,
    ]),
  };
}
function face(blends = {}, head = {}) {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const set = (i, x, y, z = 0) => {
    points[i] = { x, y, z };
  };
  set(234, 0.3, 0.53);
  set(454, 0.7, 0.53);
  set(10, 0.5, 0.26);
  set(152, 0.5, 0.84);
  set(1, 0.5, 0.54, -0.05);
  set(33, 0.35, 0.44);
  set(133, 0.45, 0.44);
  set(159, 0.4, 0.425);
  set(145, 0.4, 0.455);
  set(263, 0.65, 0.44);
  set(362, 0.55, 0.44);
  set(386, 0.6, 0.425);
  set(374, 0.6, 0.455);
  set(468, 0.4, 0.44, -0.01);
  set(473, 0.6, 0.44, -0.01);
  set(61, 0.43, 0.66);
  set(291, 0.57, 0.66);
  set(13, 0.5, 0.66);
  set(14, 0.5, 0.66);
  return {
    faceLandmarks: [points],
    faceBlendshapes: [
      {
        categories: SHAPES.map((categoryName) => ({
          categoryName,
          score: blends[categoryName] ?? 0,
        })),
      },
    ],
    facialTransformationMatrixes: [matrix(head)],
  };
}
function settle(mapper, result, start = 0, frames = 160, step = 20) {
  let output;
  for (let i = 0; i < frames; i++)
    output = mapper.map(result, start + i * step);
  return output;
}

test("tuning defaults and strict partial validation", () => {
  assert.deepEqual(DEFAULT_TUNING, {
    headGain: 1,
    mouthGain: 1,
    gazeGain: 1,
    smoothing: 1,
    mouthDeadzone: 0.015,
    targetFps: 25,
  });
  assert.deepEqual(sanitizeTuning({ headGain: 1.5, targetFps: 30 }), {
    headGain: 1.5,
    targetFps: 30,
  });
  for (const bad of [
    null,
    [],
    { unknown: 1 },
    { headGain: 0.49 },
    { mouthDeadzone: 0.21 },
    { targetFps: 25.5 },
    { gazeGain: NaN },
    { smoothing: Infinity },
    { mouthGain: "1" },
  ])
    assert.throws(() => sanitizeTuning(bad));
});

test("recoverTuning returns defaults and independently recovers valid fields", () => {
  assert.deepEqual(recoverTuning(null), DEFAULT_TUNING);
  assert.deepEqual(
    recoverTuning({
      headGain: 1.5,
      mouthGain: -1,
      gazeGain: 0.5,
      targetFps: 24.5,
      mouthDeadzone: 0.2,
    }),
    { ...DEFAULT_TUNING, headGain: 1.5, gazeGain: 0.5, mouthDeadzone: 0.2 },
  );
});

test("head, gaze, and mouth gains increase/decrease bounded channels", () => {
  const pose = face(
    { eyeLookOutLeft: 0.8, eyeLookInRight: 0.8, jawOpen: 0.8 },
    { x: 20 },
  );
  const normal = settle(new FaceMapper(), pose).params;
  const stronger = settle(
    new FaceMapper({ headGain: 2, gazeGain: 2, mouthGain: 2 }),
    pose,
  ).params;
  const weaker = settle(
    new FaceMapper({ headGain: 0.5, gazeGain: 0.5, mouthGain: 0.5 }),
    pose,
  ).params;
  assert.ok(
    stronger.ParamAngleX > normal.ParamAngleX &&
      weaker.ParamAngleX < normal.ParamAngleX,
  );
  assert.ok(
    stronger.ParamEyeBallX > normal.ParamEyeBallX &&
      weaker.ParamEyeBallX < normal.ParamEyeBallX,
  );
  assert.ok(
    stronger.ParamMouthOpenY > normal.ParamMouthOpenY &&
      weaker.ParamMouthOpenY < normal.ParamMouthOpenY,
  );
  assert.ok(
    Math.abs(stronger.ParamBodyAngleX - stronger.ParamAngleX * 0.1) < 1e-6,
  );
});

test("mouth deadzone preserves default 0.015 and suppresses near-closed movement", () => {
  const barelyOpen = face({ jawOpen: 0.02 });
  const baseline = settle(new FaceMapper(), barelyOpen).params.ParamMouthOpenY;
  const suppressed = settle(new FaceMapper({ mouthDeadzone: 0.2 }), barelyOpen)
    .params.ParamMouthOpenY;
  assert.ok(baseline > suppressed);
  assert.equal(
    settle(new FaceMapper({ mouthDeadzone: 0.015 }), face({ jawOpen: 0.8 }))
      .params.ParamMouthOpenY,
    settle(new FaceMapper(), face({ jawOpen: 0.8 })).params.ParamMouthOpenY,
  );
});

test("setTuning and reset retain tuning; smoothing changes tracked response only", () => {
  const pose = face({}, { x: 30 });
  const fast = new FaceMapper({ smoothing: 0.5 });
  const slow = new FaceMapper({ smoothing: 2 });
  fast.map(face(), 0);
  slow.map(face(), 0);
  const fastAt = fast.map(pose, 80).params.ParamAngleX;
  const slowAt = slow.map(pose, 80).params.ParamAngleX;
  assert.ok(fastAt > slowAt);
  const mapper = new FaceMapper();
  mapper.setTuning({ headGain: 2 });
  mapper.reset();
  assert.ok(
    settle(mapper, pose).params.ParamAngleX >
      settle(new FaceMapper(), pose).params.ParamAngleX,
  );
});

test("no-face recovery stays finite and does not invent channels", () => {
  const mapper = new FaceMapper({ headGain: 2, mouthGain: 2, gazeGain: 2 });
  const before = settle(
    mapper,
    face({ jawOpen: 0.8, eyeLookOutLeft: 0.8 }, { x: 25 }),
  );
  const lost = mapper.map(null, 4000);
  assert.deepEqual(Object.keys(lost.params).sort(), PARAM_IDS.sort());
  for (const value of Object.values(lost.params))
    assert.ok(Number.isFinite(value));
  assert.equal(lost.params.ParamMouthForm, before.params.ParamMouthForm);
  assert.equal(lost.params.ParamBrowLY, before.params.ParamBrowLY);
});
