import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_SHOTS,
  computeCameraShakeOffset,
  computeSceneDirectives,
  createInitialRigState,
  dampScalar,
  getDesiredShotPose,
  stepCameraRig,
} from './cameraRig';

describe('cameraRig pure choreography & scene directives', () => {
  it('converges smoothly via frame-rate independent exponential damping', () => {
    let rig = createInitialRigState('overview');
    const targetShot = CAMERA_SHOTS.gcp;

    for (let i = 0; i < 120; i++) {
      rig = stepCameraRig(rig, 'gcp', false, 1 / 60);
    }

    assert.ok(Math.abs(rig.position.x - targetShot.position.x) < 0.05);
    assert.ok(Math.abs(rig.position.y - targetShot.position.y) < 0.05);
    assert.ok(Math.abs(rig.position.z - targetShot.position.z) < 0.05);
    assert.ok(Math.abs(rig.target.x - targetShot.target.x) < 0.05);
    assert.ok(Math.abs(rig.fov - targetShot.fov) < 0.05);
  });

  it('shifts camera framing rightward when drawer is open so hero stays in open left viewport', () => {
    const closedPose = getDesiredShotPose('rulesets', false, 0);
    const openPose = getDesiredShotPose('rulesets', true, 0);

    assert.ok(openPose.target.x > closedPose.target.x);
    assert.ok(openPose.position.x > closedPose.position.x);
  });

  it('decays fovKick and trauma cleanly over time', () => {
    let rig = createInitialRigState('overview');
    rig = { ...rig, fovKick: 5, trauma: 0.7 };

    for (let i = 0; i < 90; i++) {
      rig = stepCameraRig(rig, 'overview', false, 1 / 60);
    }

    assert.ok(rig.fovKick < 0.02);
    assert.equal(rig.trauma, 0);
    const zeroShake = computeCameraShakeOffset(rig.trauma, 1.5);
    assert.deepEqual(zeroShake, { x: 0, y: 0, z: 0 });
  });

  it('advances continuous cinematic orbit angle smoothly', () => {
    const initial = createInitialRigState('cinematic');
    const next = stepCameraRig(initial, 'cinematic', false, 0.05);
    assert.ok(next.orbitAngle > initial.orbitAngle);
    assert.equal(dampScalar(10, 20, 4, 0), 10);
  });

  it('computes active 3D branches accurately across all 4 route policies', () => {
    const split = computeSceneDirectives('connected', 'split', true, true, 54);
    assert.equal(split.activeBranches.coreToTyty, true);
    assert.equal(split.activeBranches.tytyToGcp, true);
    assert.equal(split.activeBranches.coreToDirect, true);
    assert.ok(split.packetSpeedMultiplier > 0.9);

    const chain = computeSceneDirectives('connected', 'chain', true, true, 54);
    assert.equal(chain.activeBranches.coreToTyty, true);
    assert.equal(chain.activeBranches.tytyToGcp, true);
    assert.equal(chain.activeBranches.coreToDirect, false);

    const tytyOnly = computeSceneDirectives('connected', 'tyty', false, true, 54);
    assert.equal(tytyOnly.activeBranches.coreToTyty, true);
    assert.equal(tytyOnly.activeBranches.tytyToGcp, false);
    assert.equal(tytyOnly.activeBranches.coreToDirect, false);

    const directOnly = computeSceneDirectives('disconnected', 'direct', false, true, 54);
    assert.equal(directOnly.activeBranches.coreToTyty, false);
    assert.equal(directOnly.activeBranches.tytyToGcp, false);
    assert.equal(directOnly.activeBranches.coreToDirect, true);
    assert.ok(directOnly.packetSpeedMultiplier < 0.3);
  });
});
