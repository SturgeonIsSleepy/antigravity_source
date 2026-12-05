import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDING_ROOF_ALT,
  DEFAULT_GCP_GEO,
  DEFAULT_TYTY_GEO,
  DEFAULT_USER_GEO,
  GLOBE_RADIUS,
  type Vec3,
  computeGlobeVisibility,
  computeRouteGraph,
  createInitialRememberedGeo,
  createInitialRigState,
  crossVec3,
  dotVec3,
  getGlobeCameraPose,
  groupProxyNodesByProvider,
  latLonToVec3,
  normalizeVec3,
  resolveActiveGeoAnchors,
  sampleGreatCircleArc,
  scaleVec3,
  stepGlobeCameraRig,
  subVec3,
} from './geoRoutes';
import { EXAMPLE_RULESET_YAML, parseRulesetText } from './rulesetEngine';
import { DEFAULT_GCP_IP, DEMO_LANDING_NODES, DEMO_TYTY_NODES } from './demoData';

function projectToNdc(
  worldPoint: Vec3,
  camPos: Vec3,
  camTarget: Vec3,
  fovDeg: number,
  aspect: number,
): { x: number; y: number; depth: number } {
  const forward = normalizeVec3(subVec3(camTarget, camPos));
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  const right = normalizeVec3(crossVec3(forward, worldUp));
  const up = normalizeVec3(crossVec3(right, forward));

  const rel = subVec3(worldPoint, camPos);
  const depth = dotVec3(rel, forward);
  const camX = dotVec3(rel, right);
  const camY = dotVec3(rel, up);

  const f = 1 / Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  return {
    x: (camX * (f / aspect)) / depth,
    y: (camY * f) / depth,
    depth,
  };
}

describe('geoRoutes: spherical math, exact routing links, and drawer-safe camera framing', () => {
  const exampleRuleset = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', DEFAULT_GCP_IP);

  it('places geographic coordinates onto the globe surface at exact radius', () => {
    const shanghai = latLonToVec3(DEFAULT_USER_GEO.lat, DEFAULT_USER_GEO.lon, GLOBE_RADIUS);
    const oregon = latLonToVec3(DEFAULT_GCP_GEO.lat, DEFAULT_GCP_GEO.lon, GLOBE_RADIUS);
    assert.ok(Math.abs(Math.hypot(shanghai.x, shanghai.y, shanghai.z) - GLOBE_RADIUS) < 1e-6);
    assert.ok(Math.abs(Math.hypot(oregon.x, oregon.y, oregon.z) - GLOBE_RADIUS) < 1e-6);
    assert.ok(shanghai.y > 0);
    assert.ok(oregon.y > 0);
  });

  it('elevates short regional flight arcs cleanly above skyscraper spires so buildings never hide routes', () => {
    const leg2 = sampleGreatCircleArc(
      DEFAULT_TYTY_GEO,
      DEFAULT_GCP_GEO,
      GLOBE_RADIUS,
      BUILDING_ROOF_ALT.tyty,
      BUILDING_ROOF_ALT.gcp,
      undefined,
      24,
    );
    const midR = Math.hypot(leg2[12].x, leg2[12].y, leg2[12].z);
    // Midpoint must soar cleanly above the GCP skyscraper roof altitude (1.56)
    assert.ok(midR > GLOBE_RADIUS + BUILDING_ROOF_ALT.gcp + 1.0);
  });

  it('draws zero links on direct and strictly accurate hops for chain, tyty, and split', () => {
    // 1. direct: nothing on globe ("直连就什么也没有")
    const direct = computeRouteGraph('direct', exampleRuleset, 'connected', true, 74);
    assert.equal(direct.homeToTyty, false);
    assert.equal(direct.tytyToGcp, false);
    assert.deepEqual(direct.activeOutbounds, []);

    // 2. tyty: only Home -> Tyty
    const tyty = computeRouteGraph('tyty', exampleRuleset, 'connected', true, 74);
    assert.equal(tyty.homeToTyty, true);
    assert.equal(tyty.tytyToGcp, false);
    assert.deepEqual(tyty.activeOutbounds, ['tyty']);

    // 3. chain: Home -> Tyty -> GCP
    const chain = computeRouteGraph('chain', exampleRuleset, 'connected', true, 142);
    assert.equal(chain.homeToTyty, true);
    assert.equal(chain.tytyToGcp, true);
    assert.deepEqual(chain.activeOutbounds, ['chain']);

    // 4. split with chain group disabled -> tytyToGcp turns OFF
    const noChainRuleset = {
      ...exampleRuleset,
      groups: exampleRuleset.groups.map((g) => (g.outbound === 'chain' ? { ...g, enabled: false } : g)),
    };
    const splitNoChain = computeRouteGraph('split', noChainRuleset, 'connected', true, 68);
    assert.equal(splitNoChain.homeToTyty, true);
    assert.equal(splitNoChain.tytyToGcp, false);
  });

  it('defaults to China Mainland + US and follows selected node location', () => {
    const remembered = createInitialRememberedGeo();
    const defaultAnchors = resolveActiveGeoAnchors(null, remembered);
    assert.equal(defaultAnchors.home.country, 'CN');
    assert.equal(defaultAnchors.tyty.country, 'US');
    assert.equal(defaultAnchors.gcp.country, 'US');

    const tokyoNode = DEMO_TYTY_NODES.find((n) => n.id === 'jp-tyo-01')!;
    const tokyoAnchors = resolveActiveGeoAnchors(tokyoNode, remembered);
    assert.equal(tokyoAnchors.tyty.country, 'JP');
    assert.equal(tokyoAnchors.tyty.code, 'JP-TYO');
  });

  it('frames zoomed buildings dead-center in unobstructed left viewport when drawer is open (never clipped or covered)', () => {
    const anchors = resolveActiveGeoAnchors(DEMO_TYTY_NODES[0], createInitialRememberedGeo());
    const aspect = 1440 / 900;

    const checks: Array<{ mode: 'apps' | 'tyty' | 'gcp'; geo: typeof anchors.home; midY: number }> = [
      { mode: 'apps', geo: anchors.home, midY: 0.42 },
      { mode: 'tyty', geo: anchors.tyty, midY: 0.42 },
      { mode: 'gcp', geo: anchors.gcp, midY: 0.85 },
    ];

    for (const c of checks) {
      const normal = normalizeVec3(latLonToVec3(c.geo.lat, c.geo.lon, 1));
      const buildingCenter = scaleVec3(normal, GLOBE_RADIUS + c.midY);

      // Drawer closed -> squarely centered near (0, 0)
      const closedPose = getGlobeCameraPose(c.mode, anchors, false, aspect);
      const ndcClosed = projectToNdc(buildingCenter, closedPose.position, closedPose.target, closedPose.fov, aspect);
      assert.ok(Math.abs(ndcClosed.x) < 0.05, `${c.mode} closed x=${ndcClosed.x}`);
      assert.ok(Math.abs(ndcClosed.y) < 0.05, `${c.mode} closed y=${ndcClosed.y}`);

      // Drawer open -> cleanly shifted left into unobstructed canvas [-0.55, -0.15]
      const openPose = getGlobeCameraPose(c.mode, anchors, true, aspect);
      const ndcOpen = projectToNdc(buildingCenter, openPose.position, openPose.target, openPose.fov, aspect);
      assert.ok(ndcOpen.depth > 5.0, `${c.mode} open depth=${ndcOpen.depth}`);
      assert.ok(ndcOpen.x >= -0.55 && ndcOpen.x <= -0.15, `${c.mode} open x=${ndcOpen.x} out of safe left zone`);
      assert.ok(Math.abs(ndcOpen.y) < 0.15, `${c.mode} open y=${ndcOpen.y}`);
    }
  });

  it('smoothly glides back to overview camera pose when exiting zoomed views', () => {
    const anchors = resolveActiveGeoAnchors(DEMO_TYTY_NODES[0], createInitialRememberedGeo());
    let rig = createInitialRigState('gcp', anchors, true, 1.6);
    const goal = getGlobeCameraPose('overview', anchors, false, 1.6);

    for (let i = 0; i < 150; i++) {
      rig = stepGlobeCameraRig(rig, 'overview', anchors, false, 1 / 60, 1.6);
    }

    assert.ok(Math.abs(rig.position.x - goal.position.x) < 0.08);
    assert.ok(Math.abs(rig.position.y - goal.position.y) < 0.08);
    assert.ok(Math.abs(rig.position.z - goal.position.z) < 0.08);
  });

  it('groups proxy servers cleanly by provider (归属商) before selecting concrete nodes', () => {
    const groups = groupProxyNodesByProvider(DEMO_TYTY_NODES, DEMO_LANDING_NODES);
    assert.deepEqual(
      groups.map((g) => g.provider),
      ['Tyty', 'DMIT', 'Google Cloud'],
    );
    assert.equal(groups[0].nodes.length, 5);
    assert.equal(groups[1].nodes.length, 3);
    assert.equal(groups[2].nodes.length, 3);
    assert.equal(groups[2].role, 'landing');
  });

  it('shows participating nodes in standby before connecting and activates live traffic once connected', () => {
    // Disconnected on split: shows participating nodes (home + relay + landing) in standby (isLiveTraffic=false)
    const discSplit = computeGlobeVisibility('disconnected', 'split', exampleRuleset, 'overview', false);
    assert.equal(discSplit.showHome, true);
    assert.equal(discSplit.showRelay, true);
    assert.equal(discSplit.showLanding, true);
    assert.equal(discSplit.showHomeToRelayArc, true);
    assert.equal(discSplit.showRelayToLandingArc, true);
    assert.equal(discSplit.isLiveTraffic, false);

    // Disconnected on tyty-only: shows ONLY participating home + relay (GCP excluded)
    const discTyty = computeGlobeVisibility('disconnected', 'tyty', exampleRuleset, 'overview', false);
    assert.equal(discTyty.showHome, true);
    assert.equal(discTyty.showRelay, true);
    assert.equal(discTyty.showLanding, false);
    assert.equal(discTyty.showHomeToRelayArc, true);
    assert.equal(discTyty.showRelayToLandingArc, false);
    assert.equal(discTyty.isLiveTraffic, false);

    // Disconnected on direct: nothing on globe in overview
    const discDirect = computeGlobeVisibility('disconnected', 'direct', exampleRuleset, 'overview', false);
    assert.equal(discDirect.showHome, false);
    assert.equal(discDirect.showRelay, false);
    assert.equal(discDirect.showLanding, false);
    assert.equal(discDirect.showHomeToRelayArc, false);
    assert.equal(discDirect.showRelayToLandingArc, false);
    assert.equal(discDirect.isLiveTraffic, false);

    // Connected on split: same participating nodes now have live traffic enabled
    const connSplit = computeGlobeVisibility('connected', 'split', exampleRuleset, 'overview', false);
    assert.equal(connSplit.showHome, true);
    assert.equal(connSplit.showRelay, true);
    assert.equal(connSplit.showLanding, true);
    assert.equal(connSplit.isLiveTraffic, true);

    // Inspecting a landing node while on tyty-only still renders that focused building
    const inspectGcp = computeGlobeVisibility('disconnected', 'tyty', exampleRuleset, 'gcp', true);
    assert.equal(inspectGcp.showLanding, true);
  });
});
