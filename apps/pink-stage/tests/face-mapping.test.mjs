import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FaceMapper } from "../web/face-mapping.mjs";

// Synthetic numeric fixtures only: no camera images, video, browser or service.
const BOUNDS = {
  ParamAngleX: [-45, 45, 0],
  ParamAngleY: [-30, 30, 0],
  ParamAngleZ: [-30, 30, 0],
  ParamBodyAngleX: [-4, 4, 0],
  ParamBodyAngleY: [-3, 3, 0],
  ParamBodyAngleZ: [-4, 4, 0],
  ParamEyeLOpen: [0, 1, 1],
  ParamEyeROpen: [0, 1, 1],
  ParamEyeBallX: [-1, 1, 0],
  ParamEyeBallY: [-1, 1, 0],
  ParamBrowLY: [-1, 1, 0],
  ParamBrowRY: [-1, 1, 0],
  ParamMouthOpenY: [0, 1, 0],
  ParamMouthForm: [-1, 1, 0],
};
const DEFAULTS = Object.fromEntries(
  Object.entries(BOUNDS).map(([id, range]) => [id, range[2]]),
);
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

function matrix({ x = 0, y = 0, z = 0, scale = 1 } = {}) {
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
      cz * cy * scale,
      sz * cy * scale,
      -sy * scale,
      0,
      (cz * sy * sx - sz * cx) * scale,
      (sz * sy * sx + cz * cx) * scale,
      cy * sx * scale,
      0,
      (cz * sy * cx + sz * sx) * scale,
      (sz * sy * cx - cz * sx) * scale,
      cy * cx * scale,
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
  const set = (index, x, y, z = 0) => {
    points[index] = { x, y, z };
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
        categories: [
          ...SHAPES,
          ...Object.keys(blends).filter((key) => !SHAPES.includes(key)),
        ].map((categoryName) => ({
          categoryName,
          score: blends[categoryName] ?? 0,
        })),
      },
    ],
    facialTransformationMatrixes: [matrix(head)],
  };
}

function settle(mapper, result, start = 0, frames = 40, step = 20) {
  let output;
  for (let i = 0; i < frames; i++)
    output = mapper.map(result, start + i * step);
  return output;
}

function close(actual, expected, tolerance = 1e-4) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    actual + " should be near " + expected,
  );
}

function bounded(output) {
  assert.deepEqual(Object.keys(output).sort(), [
    "calibrated",
    "params",
    "tracking",
  ]);
  assert.ok(["tracking", "calibrating", "lost"].includes(output.tracking));
  assert.equal(typeof output.calibrated, "boolean");
  assert.deepEqual(
    Object.keys(output.params).sort(),
    Object.keys(BOUNDS).sort(),
  );
  for (const [id, [min, max]] of Object.entries(BOUNDS)) {
    assert.ok(Number.isFinite(output.params[id]), id + " must be finite");
    assert.ok(
      output.params[id] >= min && output.params[id] <= max,
      id + " outside range",
    );
  }
}

test("neutral: returns defaults and detached snapshots without implicit calibration", () => {
  const mapper = new FaceMapper();
  const result = face();
  const output = mapper.map(result, 0);
  bounded(output);
  assert.equal(output.tracking, "tracking");
  assert.equal(output.calibrated, false);
  assert.deepEqual(output.params, DEFAULTS);
  output.params.ParamAngleX = 999;
  assert.equal(mapper.map(result, 20).params.ParamAngleX, 0);
});

test("output IDs and ranges match the original CDI and native audit; no hand/body inference channels", () => {
  const cdi = JSON.parse(
    readFileSync(
      new URL(
        "../../../models/PinkSakura/examples/pink-sakura/runtime/PinkSakura.cdi3.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const audit = JSON.parse(
    readFileSync(
      new URL(
        "./fixtures/pink-parameter-bounds.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const ownership = {
    gestures: ['handtochin', 'fingerheart', 'wave', 'handdown'].map((name) => ({
      curves: JSON.parse(readFileSync(new URL(
        '../../../models/PinkSakura/examples/pink-sakura/runtime/PinkSakura.' + name + '.motion3.json',
        import.meta.url,
      ), 'utf8')).Curves.map((curve) => curve.Id),
    })),
  };
  const ids = new Set(cdi.Parameters.map((parameter) => parameter.Id));
  for (const [id, [min, max, defaultValue]] of Object.entries(BOUNDS)) {
    assert.ok(ids.has(id), id + " absent from original CDI");
    const native = audit.parameters.find((parameter) => parameter.id === id);
    assert.ok(native);
    assert.ok(min >= native.min && max <= native.max);
    assert.equal(defaultValue, native.default);
    assert.ok(
      ownership.gestures.every((gesture) => !gesture.curves.includes(id)),
    );
  }
});

test("blink: anatomical left/right stay independent and close fast enough for a blink", () => {
  const mapper = new FaceMapper();
  mapper.map(face(), 0);
  const left = mapper.map(face({ eyeBlinkLeft: 1 }), 40);
  assert.ok(left.params.ParamEyeLOpen < 0.25);
  assert.equal(left.params.ParamEyeROpen, 1);
  const reopened = mapper.map(face(), 80);
  assert.ok(reopened.params.ParamEyeLOpen > left.params.ParamEyeLOpen);
  const right = settle(mapper, face({ eyeBlinkRight: 1 }), 100);
  close(right.params.ParamEyeLOpen, 1);
  close(right.params.ParamEyeROpen, 0);
});

test("jaw: opens the mouth continuously while a closed jaw remains neutral", () => {
  const mapper = new FaceMapper();
  const opened = settle(mapper, face({ jawOpen: 0.8 }));
  assert.ok(opened.params.ParamMouthOpenY > 0.75);
  assert.equal(opened.params.ParamMouthForm, 0);
  const closed = settle(mapper, face({ jawOpen: 0.01 }), 800);
  close(closed.params.ParamMouthOpenY, 0);
});

test("smile and frown: drive signed MouthForm without inventing jaw opening", () => {
  const mapper = new FaceMapper();
  const smile = settle(
    mapper,
    face({ mouthSmileLeft: 0.8, mouthSmileRight: 1 }),
  );
  close(smile.params.ParamMouthForm, 0.9);
  assert.equal(smile.params.ParamMouthOpenY, 0);
  const frown = settle(
    mapper,
    face({ mouthFrownLeft: 1, mouthFrownRight: 1 }),
    800,
  );
  close(frown.params.ParamMouthForm, -1);
});

test("gaze and eyebrows: preserve named blendshape directions and asymmetric brows", () => {
  const output = settle(
    new FaceMapper(),
    face({
      eyeLookOutLeft: 0.8,
      eyeLookInRight: 0.8,
      eyeLookUpLeft: 0.6,
      eyeLookUpRight: 0.6,
      browInnerUp: 0.2,
      browOuterUpLeft: 1,
      browDownRight: 0.7,
    }),
  );
  close(output.params.ParamEyeBallX, 0.8);
  close(output.params.ParamEyeBallY, 0.6);
  close(output.params.ParamBrowLY, 0.56);
  close(output.params.ParamBrowRY, -0.59);
});

test("matrix pose: column-major scale is removed; XYZ and small body proxies have known signs", () => {
  const result = face({}, { x: 20, y: -10, z: 15, scale: 1.7 });
  const output = settle(new FaceMapper(), result, 0, 100);
  close(output.params.ParamAngleX, 20);
  close(output.params.ParamAngleY, -10);
  close(output.params.ParamAngleZ, 15);
  close(output.params.ParamBodyAngleX, 2);
  close(output.params.ParamBodyAngleY, -0.8);
  close(output.params.ParamBodyAngleZ, 1.8);
});

test("landmarks: unavailable matrices/blendshapes fall back to face geometry and iris landmarks", () => {
  const result = face();
  delete result.faceBlendshapes;
  delete result.facialTransformationMatrixes;
  result.faceLandmarks[0][454].y += 0.1;
  result.faceLandmarks[0][234].z += 0.1;
  result.faceLandmarks[0][473].x += 0.015;
  result.faceLandmarks[0][468].x += 0.015;
  result.faceLandmarks[0][14].y += 0.05;
  const output = settle(new FaceMapper(), result);
  bounded(output);
  assert.equal(output.tracking, "tracking");
  assert.ok(output.params.ParamAngleX > 10);
  assert.ok(output.params.ParamAngleZ > 10);
  assert.ok(output.params.ParamEyeBallX > 0.5);
  assert.ok(output.params.ParamMouthOpenY > 0.5);
});

test("finite: corrupt optional values and degenerate matrices cannot emit NaN or Infinity", () => {
  const mapper = new FaceMapper();
  const result = face({
    eyeBlinkLeft: NaN,
    jawOpen: Infinity,
    mouthSmileLeft: -Infinity,
  });
  result.faceBlendshapes[0].categories.push(null, {
    categoryName: "__proto__",
    score: 1,
  });
  result.facialTransformationMatrixes[0].data[0] = NaN;
  bounded(settle(mapper, result));
  result.faceLandmarks[0][1].z = Infinity;
  const invalidFace = mapper.map(result, 800);
  bounded(invalidFace);
  assert.equal(invalidFace.tracking, "lost");
  for (const malformed of [
    undefined,
    {},
    { faceLandmarks: [[]] },
    { faceLandmarks: [null] },
    { faceLandmarks: [Array(478).fill(null)] },
  ]) {
    bounded(mapper.map(malformed, 820));
  }
});

test("clamp: extreme finite scores and poses stay inside Pink ranges and restricted proxy ranges", () => {
  const positive = face(
    Object.fromEntries(
      SHAPES.map((name) => [
        name,
        name.includes("Down") ||
        name.includes("Frown") ||
        name.includes("Blink") ||
        name.includes("InLeft") ||
        name.includes("OutRight")
          ? -1e308
          : 1e308,
      ]),
    ),
    { x: 80, y: 70, z: 80 },
  );
  const plus = settle(new FaceMapper(), positive, 0, 100);
  bounded(plus);
  close(plus.params.ParamAngleX, 45);
  close(plus.params.ParamAngleY, 30);
  close(plus.params.ParamAngleZ, 30);
  close(plus.params.ParamBodyAngleX, 4);
  close(plus.params.ParamBodyAngleY, 2.4);
  close(plus.params.ParamBodyAngleZ, 3.6);
  close(plus.params.ParamMouthOpenY, 1);
  const minus = settle(
    new FaceMapper(),
    face(
      { eyeBlinkLeft: 100, jawOpen: -100, browDownLeft: 100 },
      { x: -80, y: -70, z: -80 },
    ),
    0,
    100,
  );
  bounded(minus);
  close(minus.params.ParamAngleX, -45);
  close(minus.params.ParamAngleY, -30);
  close(minus.params.ParamAngleZ, -30);
  close(minus.params.ParamEyeLOpen, 0);
  close(minus.params.ParamMouthOpenY, 0);
  close(minus.params.ParamBrowLY, -1);
});

test("noFace: reports lost immediately, fades every owned channel to defaults and reacquires", () => {
  const mapper = new FaceMapper();
  assert.deepEqual(mapper.map(null, 0), {
    params: DEFAULTS,
    tracking: "lost",
    calibrated: false,
  });
  const before = settle(
    mapper,
    face({ eyeBlinkLeft: 1, jawOpen: 0.8, mouthSmileLeft: 1 }, { x: 30 }),
    20,
  );
  const lost = mapper.map({ faceLandmarks: [] }, 820);
  assert.equal(lost.tracking, "lost");
  assert.ok(
    lost.params.ParamAngleX > 0 &&
      lost.params.ParamAngleX < before.params.ParamAngleX,
  );
  assert.ok(
    lost.params.ParamEyeLOpen > before.params.ParamEyeLOpen &&
      lost.params.ParamEyeLOpen < 1,
  );
  const faded = mapper.map(null, 5820);
  assert.deepEqual(faded.params, DEFAULTS);
  assert.equal(mapper.map(face(), 5840).tracking, "tracking");
});

test("smoothing: the same elapsed time is consistent at 25fps and 50fps", () => {
  const atRate = (step) => {
    const mapper = new FaceMapper();
    mapper.map(face(), 0);
    return settle(
      mapper,
      face({ jawOpen: 0.7, eyeBlinkLeft: 0.5 }, { x: 25 }),
      step,
      1000 / step,
      step,
    ).params;
  };
  const slow = atRate(40),
    fast = atRate(20);
  for (const id of Object.keys(BOUNDS)) close(slow[id], fast[id], 1e-9);
});

test("calibration: needs both about a second and 20 samples, then centers neutral offsets", () => {
  const mapper = new FaceMapper();
  const relaxed = face(
    {
      eyeBlinkLeft: 0.2,
      eyeBlinkRight: 0.1,
      jawOpen: 0.08,
      eyeLookOutLeft: 0.1,
      eyeLookInRight: 0.1,
      browInnerUp: 0.2,
      mouthSmileLeft: 0.1,
      mouthSmileRight: 0.1,
    },
    { x: 12, y: -6, z: 4 },
  );
  mapper.beginCalibration();
  for (let i = 0; i < 20; i++) {
    const output = mapper.map(relaxed, i * 50);
    assert.equal(output.tracking, "calibrating");
    assert.equal(output.calibrated, false);
  }
  const calibrated = mapper.map(relaxed, 1000);
  assert.equal(calibrated.tracking, "tracking");
  assert.equal(calibrated.calibrated, true);
  const centered = settle(mapper, relaxed, 1050, 100);
  for (const id of Object.keys(BOUNDS))
    close(centered.params[id], DEFAULTS[id]);
  assert.equal(mapper.map(null, 3100).calibrated, true);
  const blink = settle(
    mapper,
    face({ eyeBlinkLeft: 1 }, { x: 12, y: -6, z: 4 }),
    3120,
  );
  close(blink.params.ParamEyeLOpen, 0);
});

test("calibration: high-rate samples cannot finish early, and low sample counts cannot finish late", () => {
  const fast = new FaceMapper();
  fast.beginCalibration();
  for (let i = 0; i <= 900; i++)
    assert.equal(fast.map(face(), i).calibrated, false);
  assert.equal(fast.map(face(), 1000).calibrated, true);
  const slow = new FaceMapper();
  slow.beginCalibration();
  for (let i = 0; i < 19; i++)
    assert.equal(slow.map(face(), i * 100).calibrated, false);
  assert.equal(slow.map(face(), 1900).calibrated, true);
});

test("calibration: face loss pauses accumulated valid time and robust median rejects a brief outlier", () => {
  const mapper = new FaceMapper();
  mapper.beginCalibration();
  settle(mapper, face({}, { x: 10 }), 0, 11, 50);
  assert.equal(mapper.map(null, 550).tracking, "lost");
  assert.equal(mapper.map(face({}, { x: 10 }), 10000).calibrated, false);
  for (let i = 1; i < 10; i++)
    assert.equal(
      mapper.map(face({}, { x: i === 3 ? 60 : 10 }), 10000 + i * 50).calibrated,
      false,
    );
  assert.equal(mapper.map(face({}, { x: 10 }), 10500).calibrated, true);
  close(settle(mapper, face({}, { x: 10 }), 10550, 70).params.ParamAngleX, 0);
});

test("non-monotonic timestamps: stale/invalid frames cannot change state, filters or calibration", () => {
  const mapper = new FaceMapper();
  const reference = new FaceMapper();
  const neutral = face(),
    moved = face({ jawOpen: 1 }, { x: 40 });
  mapper.map(neutral, 0);
  reference.map(neutral, 0);
  const accepted = mapper.map(moved, 100);
  reference.map(moved, 100);
  for (const time of [100, 99, -10, NaN, Infinity, undefined]) {
    assert.deepEqual(mapper.map(null, time), accepted);
  }
  assert.deepEqual(mapper.map(neutral, 120), reference.map(neutral, 120));
  mapper.beginCalibration();
  for (let i = 0; i < 20; i++) mapper.map(neutral, 200 + i * 50);
  for (let i = 0; i < 100; i++)
    assert.equal(mapper.map(neutral, 1150).calibrated, false);
  assert.equal(mapper.map(neutral, 1200).calibrated, true);
});

test("reset: clears calibration, time origin and smoothed pose for a new camera session", () => {
  const mapper = new FaceMapper();
  mapper.beginCalibration();
  settle(mapper, face({}, { x: 20 }), 10000, 25, 50);
  assert.equal(mapper.map(face(), 11300).calibrated, true);
  mapper.beginCalibration();
  assert.equal(mapper.map(face(), 11400).tracking, "calibrating");
  mapper.reset();
  assert.deepEqual(mapper.map(null, 0), {
    params: DEFAULTS,
    tracking: "lost",
    calibrated: false,
  });
  assert.deepEqual(mapper.map(face(), 20).params, DEFAULTS);
});
