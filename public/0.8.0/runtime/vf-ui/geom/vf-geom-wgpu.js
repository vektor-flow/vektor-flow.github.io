/**
 * WebGPU renderer: packed vertex layout pos(3)+normal(3)+color(4) = 10 f32 = 40 bytes/vertex.
 * Lighting model: unified blinn_phong shading. Legacy names are normalized to
 * this single renderer path for compatibility, but the shader no longer
 * branches by model.
 * Camera and lights are passed in from mesh.camera / mesh.lights.
 * Depends: vf-geom-math.js (VfGeomMath)
 */
(function (global) {
  "use strict";

  var RUNTIME_ASSET_VERSION = String(global.__vfRuntimeAssetVersion || "");
  var GEOM_SCRIPT_URL = (global.document && global.document.currentScript && global.document.currentScript.src)
    ? String(global.document.currentScript.src)
    : "";
  var _vfGeomLastLogKey = "";
  var _vfGeomLastLogTime = 0;
  var _vfGeomSuppressedCount = 0;
  var _vfGeomLogThrottleMs = 250;
  var clusteredLightPlannerPromise = null;
  var DEFAULT_CLUSTERED_LIGHT_GRID = Object.freeze({
    xSlices: 16,
    ySlices: 9,
    depthSlices: 24,
    nearDepth: 0.05,
    farDepth: 500
  });
  var DEFAULT_CLUSTERED_LIGHT_CAP = 64;
  var MAX_INTERNAL_GEOMETRY_EMITTERS = 32;
  var MAX_INTERNAL_GEOMETRY_POINTS = 8;

  function wlog(level, text) {
    var s = "[vf-geom-wgpu] " + String(text);
    var now = Date.now();
    var key = String(level || "info") + "::" + s;
    if (key === _vfGeomLastLogKey && (now - _vfGeomLastLogTime) < _vfGeomLogThrottleMs) {
      _vfGeomSuppressedCount += 1;
      return;
    }
    if (_vfGeomSuppressedCount > 0 && global.console && global.console.warn) {
      try {
        global.console.warn("[vf-geom-wgpu] suppressed repeated log x" + String(_vfGeomSuppressedCount) + ": " + _vfGeomLastLogKey.replace(/^[^:]+::/, ""));
      } catch (_) {}
      _vfGeomSuppressedCount = 0;
    }
    _vfGeomLastLogKey = key;
    _vfGeomLastLogTime = now;
    try {
      if (!global.__vfGeomWgpuLog) { global.__vfGeomWgpuLog = []; }
      global.__vfGeomWgpuLog.push({
        level: String(level || "info"),
        message: s,
        t: Date.now()
      });
      if (global.__vfGeomWgpuLog.length > 80) {
        global.__vfGeomWgpuLog.splice(0, global.__vfGeomWgpuLog.length - 80);
      }
      global.__vfGeomWgpuLastLog = s;
      if (level === "error") {
        global.__vfGeomWgpuLastError = s;
      }
    } catch (e) {}
    try {
      if (global.console) {
        if (level === "error" && global.console.error) { global.console.error(s); }
        else if (global.console.warn) { global.console.warn(s); }
        else if (global.console.log) { global.console.log(s); }
      }
    } catch (e) {}
    try {
      if (global.chrome && global.chrome.webview && global.chrome.webview.postMessage) {
        global.chrome.webview.postMessage({ type: "vf_log", level: level, message: s, t: Date.now() });
      }
    } catch (e) {}
  }

  function failFast(message) {
    var text = String(message);
    wlog("error", text);
    throw new Error("[vf-geom-wgpu] " + text);
  }

  function failFastAsync(message) {
    var text = String(message);
    wlog("error", text);
    setTimeout(function () {
      throw new Error("[vf-geom-wgpu] " + text);
    }, 0);
  }

  function projectionMatrixAspect(matrix) {
    if (!matrix || typeof matrix.length !== "number" || matrix.length !== 16) { return 0; }
    var sx = Math.abs(Number(matrix[0] || 0));
    var sy = Math.abs(Number(matrix[5] || 0));
    if (!(sx > 1e-9) || !(sy > 1e-9)) { return 0; }
    return sy / sx;
  }

  function cameraProjectionMatrixMatchesRenderAspect(camera, renderAspect) {
    var matrixAspect = projectionMatrixAspect(camera && camera.projection_matrix);
    if (!(matrixAspect > 0)) { return false; }
    var aspect = Math.max(1e-6, Number(renderAspect || 1) || 1);
    return Math.abs(matrixAspect - aspect) <= Math.max(0.01, aspect * 0.01);
  }

  function runtimeAssetUrl(relativePath) {
    var rel = String(relativePath || "");
    if (GEOM_SCRIPT_URL) {
      return new URL(rel, GEOM_SCRIPT_URL).toString();
    }
    return rel;
  }

  function clusteredLightPlannerFrom(value) {
    if (typeof value === "function") {
      return { planClusteredLights: value, planViewClusteredLights: null };
    }
    if (value && typeof value.planClusteredLights === "function") {
      return {
        planClusteredLights: value.planClusteredLights,
        planViewClusteredLights: typeof value.planViewClusteredLights === "function"
          ? value.planViewClusteredLights
          : null
      };
    }
    return null;
  }

  function loadClusteredLightPlanner() {
    var injected = clusteredLightPlannerFrom(global.VfClusteredLightPlan);
    if (injected) { return Promise.resolve(injected); }
    if (!clusteredLightPlannerPromise) {
      clusteredLightPlannerPromise = import(runtimeAssetUrl("vf-clustered-light-plan.mjs")).then(function (moduleApi) {
        var planner = clusteredLightPlannerFrom(moduleApi);
        if (!planner) {
          throw new Error("clustered-light module does not export planClusteredLights");
        }
        return planner;
      });
    }
    return clusteredLightPlannerPromise;
  }

  function conservativeClusteredLightInputs(lights, grid) {
    var source = Array.isArray(lights) ? lights : [];
    var out = new Array(source.length);
    for (var i = 0; i < source.length; i += 1) {
      var light = source[i] || {};
      out[i] = {
        id: i,
        kind: normalizeLightKind(light.kind),
        bounds: {
          minX: -1,
          maxX: 1,
          minY: -1,
          maxY: 1,
          minDepth: Number(grid.nearDepth),
          maxDepth: Number(grid.farDepth)
        }
      };
    }
    return out;
  }

  function projectedApertureEnvelopePoints(light, position, range) {
    var aperture;
    try {
      aperture = requirePlanarPacket(light && light.projected_aperture, "clustered projected aperture");
    } catch (_) {
      return null;
    }
    var points = [position.slice()];
    for (var i = 0; i < aperture.points.length; i += 1) {
      var local = aperture.points[i];
      var corner = addVec3(
        aperture.planePoint,
        addVec3(scaleVec3(aperture.uAxis, local[0]), scaleVec3(aperture.vAxis, local[1]))
      );
      var ray = subVec3(corner, position);
      var distance = Math.sqrt(dotVec3(ray, ray));
      if (!(distance > 1e-9) || !Number.isFinite(distance)) { return null; }
      points.push(corner);
      points.push(addVec3(position, scaleVec3(ray, range / distance)));
    }
    return points;
  }

  function projectedClusteredLightInputs(lights) {
    var source = Array.isArray(lights) ? lights : [];
    var out = new Array(source.length);
    for (var i = 0; i < source.length; i += 1) {
      var light = source[i] || {};
      var isGeometry = light.kind === "geometry" && Array.isArray(light.geometry_points);
      var kind = isGeometry ? "geometry" : normalizeLightKind(light.kind);
      var range = Number(light.range);
      var position = light.pos;
      if (!Array.isArray(position) || position.length < 3 ||
          !Number.isFinite(range) || !(range > 0.0)) {
        return null;
      }
      var projected = {
        id: i,
        kind: kind,
        position: [Number(position[0]), Number(position[1]), Number(position[2])],
        radius: range,
        range: range
      };
      if (!projected.position.every(Number.isFinite)) { return null; }
      if (kind === "geometry") {
        projected.points = light.geometry_points.map(function (point) {
          return [Number(point[0]), Number(point[1]), Number(point[2])];
        });
        if (projected.points.length < 3 || !projected.points.every(function (point) {
          return point.every(Number.isFinite);
        })) { return null; }
        delete projected.position;
        delete projected.radius;
      } else if (kind === "projected") {
        projected.points = projectedApertureEnvelopePoints(light, projected.position, range);
        if (!projected.points) { return null; }
        delete projected.position;
        delete projected.radius;
        delete projected.range;
      } else if (kind === "spot") {
        projected.direction = Array.isArray(light.direction_f32)
          ? [Number(light.direction_f32[0]), Number(light.direction_f32[1]), Number(light.direction_f32[2])]
          : null;
        projected.outerConeCos = Number(light.outer_cone_cos);
        if (!projected.direction || !projected.direction.every(Number.isFinite) ||
            !Number.isFinite(projected.outerConeCos)) {
          return null;
        }
      } else if (kind !== "point") {
        return null;
      }
      out[i] = projected;
    }
    return out;
  }

  function clusteredCameraFromMatrices(viewMatrix, projectionMatrix, grid) {
    if (!viewMatrix || viewMatrix.length !== 16 || !projectionMatrix || projectionMatrix.length !== 16) {
      return null;
    }
    var nearDepth = Number(grid && grid.nearDepth);
    var farDepth = Number(grid && grid.farDepth);
    if (!Number.isFinite(nearDepth) || !(nearDepth > 0.0) ||
        !Number.isFinite(farDepth) || !(farDepth > nearDepth)) {
      return null;
    }
    return {
      viewMatrix: Array.prototype.slice.call(viewMatrix),
      projectionMatrix: Array.prototype.slice.call(projectionMatrix),
      nearDepth: nearDepth,
      farDepth: farDepth
    };
  }

  function packClusteredLightPlan(plan, grid, cap, lightCount) {
    var offsets = plan && plan.clusterOffsets ? plan.clusterOffsets : new Uint32Array(0);
    var lightIds = plan && plan.lightIds ? plan.lightIds : new Uint32Array(0);
    var packed = new Uint32Array(10 + offsets.length + lightIds.length);
    var packedFloats = new Float32Array(packed.buffer);
    packed[0] = Math.max(0, Number(grid && grid.xSlices || 0) || 0) >>> 0;
    packed[1] = Math.max(0, Number(grid && grid.ySlices || 0) || 0) >>> 0;
    packed[2] = Math.max(0, Number(grid && grid.depthSlices || 0) || 0) >>> 0;
    packed[3] = Math.max(0, Number(cap || 0) || 0) >>> 0;
    packed[4] = Math.max(0, Number(plan && plan.clusterCount || 0) || 0) >>> 0;
    packed[5] = Math.max(0, Number(plan && plan.assignmentCount || 0) || 0) >>> 0;
    packed[6] = Math.max(0, Number(plan && plan.overflowAssignmentCount || 0) || 0) >>> 0;
    packed[7] = Math.max(0, Number(lightCount || 0) || 0) >>> 0;
    packedFloats[8] = Math.max(Number.EPSILON, Number(grid && grid.nearDepth || 0.05) || 0.05);
    packedFloats[9] = Math.max(packedFloats[8] + Number.EPSILON, Number(grid && grid.farDepth || 500) || 500);
    packed.set(offsets, 10);
    packed.set(lightIds, 10 + offsets.length);
    return packed;
  }

  function packClusteredLightRecords(lights) {
    var source = Array.isArray(lights) ? lights : [];
    var recordFloats = 52;
    var packed = new Float32Array(Math.max(recordFloats, source.length * recordFloats));
    function component(values, index, fallback) {
      var value = Number(values && values[index]);
      return Number.isFinite(value) ? value : fallback;
    }
    for (var i = 0; i < source.length; i += 1) {
      var light = source[i] || {};
      var base = i * recordFloats;
      new Uint32Array(packed.buffer)[base + 48] = Number(light.emission_owner || 0) >>> 0;
      packed[base + 0] = component(light.pos, 0, 0.0);
      packed[base + 1] = component(light.pos, 1, 0.0);
      packed[base + 2] = component(light.pos, 2, 0.0);
      packed[base + 3] = Math.max(0.0, Number(light.range || 0.0) || 0.0);
      packed[base + 4] = component(light.color_f32, 0, 0.0);
      packed[base + 5] = component(light.color_f32, 1, 0.0);
      packed[base + 6] = component(light.color_f32, 2, 0.0);
      packed[base + 7] = Math.max(0.0, Number(light.intensity || 0.0) || 0.0);
      packed[base + 8] = component(light.direction_f32, 0, 0.0);
      packed[base + 9] = component(light.direction_f32, 1, 0.0);
      packed[base + 10] = component(light.direction_f32, 2, -1.0);
      packed[base + 11] = Math.max(0.0, Number(light.kind_code || 0.0) || 0.0);
      packed[base + 12] = Number(light.inner_cone_cos == null ? -1.0 : light.inner_cone_cos) || -1.0;
      packed[base + 13] = Number(light.outer_cone_cos == null ? -1.0 : light.outer_cone_cos) || -1.0;
      packed[base + 14] = Math.max(0.0, Number(light.source_radius || 0.0) || 0.0);
      packed[base + 15] = Math.max(0.0, Number(light.spread == null ? 1.0 : light.spread) || 0.0);
      if (packed[base + 11] >= 2.5) {
        packed[base + 12] = Math.max(0.0, Number(light.geometry_area || 0.0) || 0.0);
        packed[base + 13] = Math.max(0.0, Number(light.geometry_radius || 0.0) || 0.0);
        packed[base + 14] = light.geometry_two_sided === true ? 1.0 : 0.0;
        packed[base + 15] = 0.0;
      }
      if (packed[base + 11] >= 1.5 && light.projected_aperture) {
        var aperture = light.projected_aperture;
        var packet = requirePlanarPacket(aperture, "clustered projected aperture");
        var count = Math.min(MAX_LIGHT_APERTURE_POINTS, packet.points.length);
        packed[base + 16] = component(packet.planePoint, 0, 0.0);
        packed[base + 17] = component(packet.planePoint, 1, 0.0);
        packed[base + 18] = component(packet.planePoint, 2, 0.0);
        packed[base + 19] = Math.max(0.0, Number(aperture.clip_epsilon || 0.0) || 0.0);
        packed[base + 20] = component(packet.planeNormal, 0, 0.0);
        packed[base + 21] = component(packet.planeNormal, 1, 0.0);
        packed[base + 22] = component(packet.planeNormal, 2, 1.0);
        packed[base + 23] = count;
        packed[base + 24] = component(packet.uAxis, 0, 0.0);
        packed[base + 25] = component(packet.uAxis, 1, 0.0);
        packed[base + 26] = component(packet.uAxis, 2, 0.0);
        packed[base + 27] = Math.max(0.0, Number(light.source_radius || 0.0) || 0.0);
        packed[base + 28] = component(packet.vAxis, 0, 0.0);
        packed[base + 29] = component(packet.vAxis, 1, 0.0);
        packed[base + 30] = component(packet.vAxis, 2, 0.0);
        packed[base + 31] = Math.max(0.0, Number(light.spread == null ? 1.0 : light.spread) || 0.0);
        for (var pointIndex = 0; pointIndex < count; pointIndex += 1) {
          packed[base + 32 + (pointIndex * 2)] = component(packet.points[pointIndex], 0, 0.0);
          packed[base + 33 + (pointIndex * 2)] = component(packet.points[pointIndex], 1, 0.0);
        }
      }
    }
    return packed;
  }

  function nextStorageCapacity(requiredBytes) {
    var capacity = 16;
    while (capacity < requiredBytes) { capacity *= 2; }
    return capacity;
  }

  async function createChessFontAtlas(device) {
    if (!global.fetch || !global.createImageBitmap) {
      failFast("chess_board texture font requires fetch and createImageBitmap");
    }
    var atlasUrl = runtimeAssetUrl("../assets/fonts/NotoSans-Regular-chess-sdf.png");
    var response = await global.fetch(atlasUrl, { cache: "force-cache" });
    if (!response.ok) {
      failFast("chess_board font atlas failed to load: " + atlasUrl + " (" + String(response.status) + ")");
    }
    var bitmap = await global.createImageBitmap(await response.blob());
    var width = bitmap.width;
    var height = bitmap.height;
    if (width !== 512 || height !== 128) {
      failFast("chess_board font atlas has invalid dimensions: " + String(width) + "x" + String(height));
    }
    var texture = device.createTexture({
      size: { width: width, height: height, depthOrArrayLayers: 1 },
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap },
      { texture: texture },
      { width: width, height: height, depthOrArrayLayers: 1 }
    );
    return {
      texture: texture,
      view: texture.createView(),
      width: width,
      height: height,
      cell: 64
    };
  }

  function perfNowMs() {
    return global.performance && typeof global.performance.now === "function"
      ? global.performance.now()
      : Date.now();
  }

  function surfaceTargetAllocationBytes(format, width, height) {
    var formatBytes = {
      r8unorm: 1,
      rg8unorm: 2,
      rgba8unorm: 4,
      "rgba8unorm-srgb": 4,
      bgra8unorm: 4,
      "bgra8unorm-srgb": 4,
      rgb10a2unorm: 4,
      rg11b10ufloat: 4,
      rgba16float: 8,
      rgba32float: 16
    };
    var colorBytes = formatBytes[String(format || "").toLowerCase()] || 4;
    var pixels = Math.max(0, width | 0) * Math.max(0, height | 0);
    var resolvedColorBytes = pixels * colorBytes;
    var multisampledColorBytes = pixels * colorBytes * SAMPLE_COUNT;
    // depth24plus storage is implementation-defined. Track its logical
    // 32-bit attachment footprint so receipts are deterministic across GPUs.
    var multisampledDepthBytes = pixels * 4 * SAMPLE_COUNT;
    return resolvedColorBytes + multisampledColorBytes + multisampledDepthBytes;
  }

  function chessLagDebugEnabled() {
    return !!(global.__vfChessLagDebug === true || global.__vfGeomWgpuDebug === true);
  }

  function ensurePerfStats(renderer) {
    if (!renderer._perfStats) {
      renderer._perfStats = {
        frames: 0,
        metrics: Object.create(null)
      };
    }
    return renderer._perfStats;
  }

  function recordPerfMetric(stats, name, value) {
    if (!stats || !name) { return; }
    var v = Number(value);
    if (!Number.isFinite(v)) { return; }
    var metric = stats.metrics[name];
    if (!metric) {
      metric = stats.metrics[name] = { sum: 0, sumSq: 0 };
    }
    metric.sum += v;
    metric.sumSq += (v * v);
  }

  function clonePerfSample(sample) {
    var out = Object.create(null);
    if (!sample) { return out; }
    var keys = Object.keys(sample);
    for (var i = 0; i < keys.length; i += 1) {
      var name = keys[i];
      var value = Number(sample[name]);
      if (Number.isFinite(value)) {
        out[name] = value;
      }
    }
    return out;
  }

  function summarizePerfStats(stats) {
    var out = Object.create(null);
    if (!stats || !(stats.frames > 0) || !stats.metrics) { return out; }
    var keys = Object.keys(stats.metrics);
    for (var i = 0; i < keys.length; i += 1) {
      var name = keys[i];
      var metric = stats.metrics[name];
      if (!metric) { continue; }
      var mean = metric.sum / Math.max(1, stats.frames);
      var variance = Math.max(0, (metric.sumSq / Math.max(1, stats.frames)) - (mean * mean));
      out[name] = {
        mean: mean,
        std: Math.sqrt(variance)
      };
    }
    return out;
  }

  function maybeLogSlowFrame(renderer, sample) {
    if (!chessLagDebugEnabled()) { return; }
    if (!renderer || !sample) { return; }
    var total = Number(sample.total || 0);
    if (!(total > 50.0)) { return; }
    var now = Date.now();
    if ((now - Number(renderer._lastSlowFrameLogAt || 0)) < 800) { return; }
    renderer._lastSlowFrameLogAt = now;
    var order = ["total", "shadow_prepare", "shadow_submit", "scene_pass", "surface_pass", "final_pass", "flares", "pick", "submit", "upload", "get_mesh"];
    var parts = [];
    for (var i = 0; i < order.length; i += 1) {
      var name = order[i];
      if (sample[name] === undefined) { continue; }
      parts.push(name + "=" + Number(sample[name] || 0).toFixed(1) + "ms");
    }
    wlog("warn", "[slow frame " + String(renderer._frameId || "frame") + "] " + parts.join(" "));
  }

  function heaviestPerfStage(sample) {
    var bestName = "";
    var bestValue = -1.0;
    var skip = { total: true, shadow_cache_hit: true };
    var keys = Object.keys(sample || {});
    for (var i = 0; i < keys.length; i += 1) {
      var name = keys[i];
      if (skip[name]) { continue; }
      var value = Number(sample[name]);
      if (Number.isFinite(value) && value > bestValue) {
        bestName = name;
        bestValue = value;
      }
    }
    return {
      name: bestName,
      ms: Math.max(0.0, bestValue)
    };
  }

  function publishPerfSample(renderer, sample) {
    if (!renderer || !renderer._canvas || !sample) { return; }
    var heavy = heaviestPerfStage(sample);
    try {
      renderer._canvas.setAttribute("data-vf-last-perf-total-ms", Number(sample.total || 0).toFixed(2));
      renderer._canvas.setAttribute("data-vf-last-perf-heavy-stage", heavy.name);
      renderer._canvas.setAttribute("data-vf-last-perf-heavy-ms", Number(heavy.ms || 0).toFixed(2));
    } catch (_) {}
  }

  function updatePhysicsProfile(renderer, sample) {
    if (!renderer || !sample) { return; }
    var now = perfNowMs();
    var profile = renderer._physicsProfile;
    if (!profile) {
      profile = renderer._physicsProfile = {
        startedAtMs: now,
        lastAtMs: now,
        frames: 0,
        physicsSteps: 0,
        physicsMsTotal: 0.0
      };
    }
    var frameDtMs = profile.frames > 0 ? Math.max(0.0, now - Number(profile.lastAtMs || now)) : 0.0;
    profile.lastAtMs = now;
    profile.frames += 1;
    profile.physicsSteps += Math.max(0, Number(sample.physics || 0) | 0);
    profile.physicsMsTotal += Math.max(0.0, Number(sample.physics_ms || 0.0) || 0.0);
    var elapsed = Math.max(1.0e-6, (now - Number(profile.startedAtMs || now)) * 0.001);
    var particleCount = 0;
    var gridCellCount = 0;
    var cellItemsBytes = 0;
    var runtimeCount = 0;
    var gridInfo = null;
    if (Array.isArray(renderer._parts)) {
      for (var i = 0; i < renderer._parts.length; i += 1) {
        var runtime = renderer._parts[i] && renderer._parts[i].physicsRuntime;
        if (!runtime) { continue; }
        runtimeCount += 1;
        particleCount += Math.max(0, Number(runtime.particleCount || 0) || 0);
        if (runtime.gridInfo && typeof runtime.gridInfo === "object") {
          gridInfo = runtime.gridInfo;
          gridCellCount += Math.max(0, Number(runtime.gridInfo.gridCellCount || 0) || 0);
          cellItemsBytes += Math.max(0, Number(runtime.gridInfo.cellItemsBytes || 0) || 0);
        } else {
          gridCellCount += Math.max(0, Number(runtime.gridCellCount || 0) || 0);
        }
      }
    }
    renderer._lastPhysicsProfile = {
      frames: profile.frames,
      fps: profile.frames / elapsed,
      frameDtMs: frameDtMs,
      frameMs: Number(sample.total || 0.0) || 0.0,
      physicsMs: Number(sample.physics_ms || 0.0) || 0.0,
      physicsSteps: profile.physicsSteps,
      physicsStepsPerSecond: profile.physicsSteps / elapsed,
      particles: particleCount,
      physicsRuntimes: runtimeCount,
      gridCells: gridCellCount,
      cellItemsBytes: cellItemsBytes,
      grid: gridInfo,
      gpuPending: !!renderer._gpuWorkPending,
      submits: Number(renderer._debugGpuSubmitCount || 0) || 0,
      coalesced: Number(renderer._debugFrameRequestCoalesced || 0) || 0
    };
  }

  function gpuSchedulerState(renderer) {
    var owner = sharedWgpu && sharedWgpu.device === (renderer && renderer._device)
      ? sharedWgpu
      : (renderer && renderer._device ? renderer._device : null);
    if (!owner) { return null; }
    if (!owner._vfGpuFrameScheduler) {
      owner._vfGpuFrameScheduler = {
        pending: false,
        pendingStartMs: 0.0,
        submitter: null,
        queued: new Map(),
        order: []
      };
    }
    return owner._vfGpuFrameScheduler;
  }

  function queueRendererForGpuDrain(renderer, scheduler) {
    if (!renderer || typeof renderer.requestFrame !== "function") { return; }
    var state = scheduler || gpuSchedulerState(renderer);
    if (!state) { return; }
    // One ordinary Frame can own several independent renderer entries.
    if (!state.queued.has(renderer)) {
      state.queued.set(renderer, true);
      state.order.push(renderer);
    }
    renderer._renderQueuedWhileGpuPending = true;
  }

  function drainQueuedGpuRenderers(scheduler) {
    if (!scheduler) return;
    while (scheduler.order.length > 0 && !isGpuWorkPending(scheduler.order[0])) {
      var renderer = scheduler.order.shift();
      if (!scheduler.queued.delete(renderer)) { continue; }
      renderer._renderQueuedWhileGpuPending = false;
      if (!renderer._device || (!renderer._running && renderer._offscreenFrame !== true) ||
          (renderer._offscreenFrame !== true && renderer._canvas && renderer._canvas.isConnected === false)) { continue; }
      // Submit the selected live entry in this drain. Deferring it to RAF
      // lets an earlier continuous renderer steal the newly available slot.
      try { renderer._renderContent(perfNowMs()); }
      catch (error) {
        renderer._runtimeError = "frame: " + (error && error.message ? error.message : String(error));
        wlog("error", renderer._runtimeError);
        renderer.stop();
        if (typeof renderer._onFramePresentationError === "function") {
          renderer._onFramePresentationError(error);
        }
      }
    }
  }

  function isGpuWorkPending(renderer) {
    var scheduler = gpuSchedulerState(renderer);
    if (!scheduler?.pending) return false;
    // The WebGPU queue orders all uploads and draws. Permit one extra
    // presentation for the same static plot during direct manipulation.
    return !(renderer._plotGuideInteractive && scheduler.submitter === renderer &&
      scheduler.pendingCount === 1 && renderer._gpuPendingCount === 1 &&
      scheduler.order.every(entry=>entry === renderer));
  }

  function drainSubmittedCallbacks(renderer, callbacks, presented) {
    for (var i = 0; i < callbacks.length; i += 1) {
      try {
        callbacks[i](presented);
      } catch (err) {
        failFast("after submitted frame callback failed: " + (err && err.message ? err.message : String(err)));
      }
    }
  }

  function enqueueSubmittedCallback(renderer, callback) {
    if (!renderer || typeof callback !== "function") { return; }
    if (!Array.isArray(renderer._afterSubmittedWorkDoneCallbacks)) {
      renderer._afterSubmittedWorkDoneCallbacks = [];
    }
    renderer._afterSubmittedWorkDoneCallbacks.push(callback);
  }

  function markSubmittedGpuWork(renderer, presentation) {
    // Freeze both the pose and callbacks at THIS submit. A later request must
    // never complete on an earlier in-flight frame's queue fence.
    var callbacks = Array.isArray(renderer._afterSubmittedWorkDoneCallbacks)
      ? renderer._afterSubmittedWorkDoneCallbacks.splice(0) : [];
    var sequence = Number(renderer._submittedFrameSequence || 0) + 1;
    renderer._submittedFrameSequence = sequence;
    var presented = { sequence: sequence, camera: presentation.camera, view: presentation.view,
      endpoint: "gpu-queue-completed", plotCoordinate:presentation.plotCoordinate };
    // Bind readback to the pose actually submitted with this texture.
    renderer._captureFramePresentation = presented;
    function complete() {
      if (sequence <= Number(renderer._presentedFrameSequence || 0)) { return; }
      renderer._presentedFrameSequence = sequence;
      renderer._lastPresentedFrame = presented;
      renderer._markPresentedFirstFrame();
      if (typeof renderer._onFramePresented === "function") { renderer._onFramePresented(presented); }
      drainSubmittedCallbacks(renderer, callbacks, presented);
    }
    if (!renderer || !renderer._device || !renderer._device.queue || typeof renderer._device.queue.onSubmittedWorkDone !== "function") {
      renderer._runtimeError = "submitted frame has no GPU completion fence";
      if (renderer && typeof renderer._onFramePresentationError === "function") {
        renderer._onFramePresentationError(new Error(renderer._runtimeError));
      }
      return;
    }
    var scheduler = gpuSchedulerState(renderer);
    if (scheduler) {
      if (!scheduler.pending) { scheduler.pendingStartMs = perfNowMs(); }
      scheduler.pendingCount = Number(scheduler.pendingCount || 0) + 1;
      scheduler.pending = true;
      scheduler.submitter = renderer;
    }
    renderer._gpuPendingCount = Number(renderer._gpuPendingCount || 0) + 1;
    renderer._gpuWorkPending = true;
    renderer._debugGpuSubmitCount = Number(renderer._debugGpuSubmitCount || 0) + 1;
    renderer._debugGpuPendingStartMs = perfNowMs();
    var queue = renderer._device.queue;
    var completion;
    try {
      completion = renderer._frameFence = queue.onSubmittedWorkDone();
      if (!completion || typeof completion.then !== "function") {
        throw new Error("GPU completion fence did not return a promise");
      }
    }
    catch (error) { completion = Promise.reject(error); }
    presentation.readPlotCoordinate?.().then(function (value) {
      presented.plotCoordinate = value;
      // A one-pixel readback must never hold the device presentation slot.
      if (renderer._lastPresentedFrame === presented) renderer._onPlotCoordinate?.(presented);
    });
    Promise.resolve(completion).then(function () {
      var schedulerNow = gpuSchedulerState(renderer);
      var pendingMs = perfNowMs() - Number((schedulerNow && schedulerNow.pendingStartMs) || renderer._debugGpuPendingStartMs || perfNowMs());
      var queuedCount = schedulerNow && schedulerNow.order ? schedulerNow.order.length : 0;
      var queued = queuedCount > 0 || renderer._renderQueuedWhileGpuPending === true;
      if (schedulerNow) {
        schedulerNow.pendingCount = Math.max(0, Number(schedulerNow.pendingCount || 1) - 1);
        schedulerNow.pending = schedulerNow.pendingCount > 0;
        if (!schedulerNow.pending) { schedulerNow.pendingStartMs = 0.0; schedulerNow.submitter = null; }
      }
      renderer._gpuPendingCount = Math.max(0, Number(renderer._gpuPendingCount || 1) - 1);
      renderer._gpuWorkPending = renderer._gpuPendingCount > 0;
      if (!renderer._gpuWorkPending) { renderer._debugGpuPendingStartMs = 0; }
      try { complete(); }
      catch (error) {
        renderer._runtimeError = "frame presentation callback failed: " + String(error);
        wlog("error", renderer._runtimeError);
      }
      if (chessLagDebugEnabled() && (pendingMs > 80 || queued)) {
        lagDebugLog(
          renderer,
            "gpu_done pending_ms=" + pendingMs.toFixed(1) +
            " queued=" + (queued ? "1" : "0") +
            " global_queued=" + queuedCount +
            " submits=" + Number(renderer._debugGpuSubmitCount || 0) +
            " blocked=" + Number(renderer._debugGpuBlockedCount || 0) +
            " requests=" + Number(renderer._debugFrameRequestCount || 0) +
            " coalesced=" + Number(renderer._debugFrameRequestCoalesced || 0)
        );
      }
      drainQueuedGpuRenderers(schedulerNow);
    }).catch(function (error) {
      var schedulerNow = gpuSchedulerState(renderer);
      if (schedulerNow) {
        schedulerNow.pendingCount = Math.max(0, Number(schedulerNow.pendingCount || 1) - 1);
        schedulerNow.pending = schedulerNow.pendingCount > 0;
        if (!schedulerNow.pending) { schedulerNow.pendingStartMs = 0.0; schedulerNow.submitter = null; }
      }
      renderer._gpuPendingCount = Math.max(0, Number(renderer._gpuPendingCount || 1) - 1);
      renderer._gpuWorkPending = renderer._gpuPendingCount > 0;
      if (!renderer._gpuWorkPending) { renderer._debugGpuPendingStartMs = 0; }
      renderer._renderQueuedWhileGpuPending = false;
      renderer._runtimeError = "GPU frame completion failed: " + String(error);
      if (typeof renderer._onFramePresentationError === "function") {
        renderer._onFramePresentationError(error);
      }
      drainQueuedGpuRenderers(schedulerNow);
    });
  }

  function notifyLinkedTextureFrames(renderer) {
    if (!renderer || !renderer._frameId) { return; }
    if (renderer._suppressLinkedTextureNotifyOnce === true) {
      renderer._suppressLinkedTextureNotifyOnce = false;
      return;
    }
    if (!global.VfDisplay || typeof global.VfDisplay.requestLinkedMirrorTextureFrameForSource !== "function") { return; }
    try {
      global.VfDisplay.requestLinkedMirrorTextureFrameForSource(String(renderer._frameId));
    } catch (_) {}
  }

  function lagDebugLabel(renderer) {
    return String(renderer && renderer._frameId || "frame") + "/" + (renderer && renderer._offscreenFrame === true ? "offscreen" : "visible");
  }

  function lagDebugLog(renderer, text) {
    if (!chessLagDebugEnabled()) { return; }
    wlog("warn", "[DEBUG-chess-lag] " + lagDebugLabel(renderer) + " " + String(text || ""));
  }

  function flushPerfStats(renderer) {
    if (!chessLagDebugEnabled()) { return; }
    var stats = renderer && renderer._perfStats;
    if (!stats || stats.frames < 1000) { return; }
    var frameLabel = String(renderer._frameId || "frame");
    var modeLabel = renderer._offscreenFrame === true ? "offscreen" : "visible";
    var order = [
      "total",
      "get_mesh",
      "upload",
      "shadow_prepare",
      "shadow_cache_hit",
      "shadow_submit",
      "scene_pass",
      "surface_pass",
      "final_pass",
      "flares",
      "pick",
      "submit"
    ];
    var parts = [];
    for (var i = 0; i < order.length; i += 1) {
      var name = order[i];
      var metric = stats.metrics[name];
      if (!metric) { continue; }
      var mean = metric.sum / Math.max(1, stats.frames);
      var variance = Math.max(0, (metric.sumSq / Math.max(1, stats.frames)) - (mean * mean));
      var std = Math.sqrt(variance);
      parts.push(name + "=" + mean.toFixed(2) + "+/-" + std.toFixed(2) + "ms");
    }
    wlog("info", "[perf " + frameLabel + " " + modeLabel + "] avg/std over " + stats.frames + " frames: " + parts.join(" "));
    stats.frames = 0;
    stats.metrics = Object.create(null);
  }

  function maybeLogResolvedLights(renderer, label, lights) {
    if (!wgpuDebugEnabled()) { return; }
    if (!renderer) { return; }
    var now = Date.now();
    if ((now - Number(renderer._debugLastResolvedLightLogAt || 0)) < 800) {
      return;
    }
    renderer._debugLastResolvedLightLogAt = now;
    var out = [];
    for (var i = 0; i < Math.min(4, Array.isArray(lights) ? lights.length : 0); i += 1) {
      var light = lights[i];
      if (!light) { continue; }
      out.push(
        (light.id || ("light" + i)) +
        "{kind=" + String(light.kind || "") +
        ",I=" + Number(light.intensity || 0).toFixed(2) +
        ",R=" + Number(light.range || 0).toFixed(2) +
        ",shadow=" + String(light.casts_shadow !== false) +
        ",pos=[" + Number((light.pos && light.pos[0]) || 0).toFixed(2) +
        "," + Number((light.pos && light.pos[1]) || 0).toFixed(2) +
        "," + Number((light.pos && light.pos[2]) || 0).toFixed(2) + "]}"
      );
    }
    wlog("info", "[lights " + String(renderer._frameId || "frame") + " " + (renderer._offscreenFrame === true ? "offscreen" : "visible") + " " + String(label || "") + "] " + out.join(" "));
  }

  function maybeLogMirrorCamera(renderer, mesh) {
    if (!wgpuDebugEnabled()) { return; }
    if (!renderer || !mesh || !mesh.camera || !mesh.camera._mirrorDebug) { return; }
    var now = Date.now();
    if ((now - Number(renderer._debugLastMirrorCameraLogAt || 0)) < 800) {
      return;
    }
    renderer._debugLastMirrorCameraLogAt = now;
    var cam = mesh.camera || {};
    var dbg = cam._mirrorDebug || {};
    wlog(
      "warn",
      "[DEBUG-MIRROR-CAMERA-WGPU] frame=" + String(renderer._frameId || "frame") +
      " mode=" + (renderer._offscreenFrame === true ? "offscreen" : "visible") +
      " pos=" + fmtVec3(cam.pos) +
      " target=" + fmtVec3(cam.target) +
      " planePoint=" + fmtVec3(dbg.planePoint) +
      " planeNormal=" + fmtVec3(dbg.planeNormal) +
      " hasView=" + String(Array.isArray(cam.view_matrix) && cam.view_matrix.length === 16) +
      " hasProj=" + String(Array.isArray(cam.projection_matrix) && cam.projection_matrix.length === 16) +
      " clipApplied=" + String(dbg.clipApplied === true) +
      " clipReason=" + String(dbg.clipFallbackReason || "")
    );
  }

  var FRAME_BLIT_SHADER = `
struct VOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
}

@group(0) @binding(0) var blitSampler : sampler;
@group(0) @binding(1) var blitTex : texture_2d<f32>;

@vertex
fn vs_blit(@builtin(vertex_index) vid : u32) -> VOut {
  var positions = array<vec2<f32>, 4>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0,  1.0)
  );
  var uv = array<vec2<f32>, 4>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 1.0),
    vec2<f32>(0.0, 0.0),
    vec2<f32>(1.0, 0.0)
  );
  var out : VOut;
  out.pos = vec4<f32>(positions[vid], 0.0, 1.0);
  out.uv = uv[vid];
  return out;
}

@fragment
fn fs_blit(in : VOut) -> @location(0) vec4<f32> {
  return textureSampleLevel(blitTex, blitSampler, in.uv, 0.0);
}
`;

  var PLANAR_MIRROR_SEAM_MESSAGE =
    "mirror surface_system is intentionally unimplemented in vf-geom-wgpu. " +
    "Install a planar mirror adapter behind createPlanarMirrorAdapter() before rendering mirrors.";

  function liveSurfaceTargetDims(frameWidth, frameHeight) {
    var width = Math.max(64, Math.min(2048, Math.round(Number(frameWidth || 0) || 0)));
    var height = Math.max(64, Math.min(2048, Math.round(Number(frameHeight || 0) || 0)));
    return { width: width, height: height };
  }

  // See docs/architecture/planar-mirror-rendering-seam.md for the adapter Interface.
  function createPlanarMirrorAdapter() {
    return {
      name: "planar-mirror",
      targetDims: function (frameWidth, frameHeight) {
        return liveSurfaceTargetDims(frameWidth, frameHeight);
      },
      buildApertureCamera: function (args) {
        args = args && typeof args === "object" ? args : {};
        var part = args.part || null;
        var surfaceCamera = args.surfaceCamera || null;
        var viewerPos = Array.isArray(args.viewerPos) ? vec3Or(args.viewerPos, [0.0, 0.0, 0.0]) : null;
        var clipToMirrorPlane = args.clipToMirrorPlane === true;
        var timeMs = Number(args.timeMs || 0.0) || 0.0;
        var targetAspect = Math.max(1e-4, Number(args.targetAspect || 1.0) || 1.0);
        var math = args.math || getMath();
        if (!part || !part.mesh) {
          failFast("mirror aperture camera requires a host mesh part");
        }
        if (!surfaceCamera || !Array.isArray(surfaceCamera.pos) || !Array.isArray(surfaceCamera.target)) {
          failFast("mirror aperture camera requires an active camera");
        }
        var plane = derivePlanarSurfaceWorldFrame(part, timeMs, math);
        if (dotVec3(plane.normal, subVec3(surfaceCamera.pos, plane.point)) < 0.0) {
          plane.normal = scaleVec3(plane.normal, -1.0);
        }
        plane = canonicalizePlanarFrameAxes(
          plane,
          Array.isArray(plane.points) ? plane.points : [],
          normalizeVec3(surfaceCamera.up || [0, 0, 1], [0, 0, 1]),
          null
        );
        var near = 0.05;
        var far = 500.0;
        var eye = vec3Or(surfaceCamera.pos, [0.0, 0.0, 0.0]);
        var mirrorCorners = mirrorWorldCorners(plane);
        var basis = orientMirrorBasisForEye(
          mirrorCorners,
          eye,
          normalizeVec3(surfaceCamera.up || [0, 0, 1], [0, 0, 1])
        );
        var va = subVec3(basis.bottomLeft, eye);
        var vb = subVec3(basis.bottomRight, eye);
        var vc = subVec3(basis.topLeft, eye);
        var screenDistance = -dotVec3(va, basis.backward);
        if (!(screenDistance > 1e-4)) {
          failFast("mirror aperture camera lies on or behind the mirror plane");
        }
        var left = dotVec3(basis.right, va) * near / screenDistance;
        var right = dotVec3(basis.right, vb) * near / screenDistance;
        var bottom = dotVec3(basis.up, va) * near / screenDistance;
        var top = dotVec3(basis.up, vc) * near / screenDistance;
        if (!(Math.abs(right - left) > 1e-6) || !(Math.abs(top - bottom) > 1e-6)) {
          failFast("mirror aperture camera computed a collapsed off-axis frustum");
        }
        void targetAspect;
        var returnedUp = normalizeVec3(surfaceCamera.up || [0, 0, 1], [0, 0, 1]);
        var target = surfaceCamera.target ? vec3Or(surfaceCamera.target, plane.point) : plane.point.slice();
        var view = mat4FromCameraBasis(eye, basis.right, basis.up, basis.backward);
        var projection = mat4FrustumOffCenterZ01(left, right, bottom, top, near, far);
        var clipResult = { clipped: false, reason: "" };
        if (clipToMirrorPlane === true) {
          var frontNormalWorld = plane.normal.slice();
          if (viewerPos && dotVec3(frontNormalWorld, subVec3(viewerPos, plane.point)) < 0.0) {
            frontNormalWorld = scaleVec3(frontNormalWorld, -1.0);
          }
        var clipPlanePointWorld = addVec3(plane.point, scaleVec3(frontNormalWorld, relativePlaneEpsilon(plane, null, 1e-5)));
          var clipNormalWorld = frontNormalWorld.slice();
          if (dotVec3(clipNormalWorld, subVec3(eye, clipPlanePointWorld)) > 0.0) {
            clipNormalWorld = scaleVec3(clipNormalWorld, -1.0);
          }
          var clipPlaneCamera = planeEquationInCameraSpace(view, clipPlanePointWorld, clipNormalWorld);
          clipResult = tryApplyObliqueNearPlaneZ01(projection, clipPlaneCamera);
          projection = clipResult.projection;
        }
        var viewProjection = math.mat4Mul(projection, view);
        var projectionFlipU = mirrorProjectionNeedsUFlip(viewProjection, plane);
        if (projectionFlipU) {
          projection = flipProjectionMatrixX(projection);
          viewProjection = math.mat4Mul(projection, view);
        }
        return {
          pos: eye.slice(),
          target: target.slice(),
          up: returnedUp,
          fov: Number(surfaceCamera.fov == null ? 45.0 : surfaceCamera.fov) || 45.0,
          flip_x: surfaceCamera.flip_x === true,
          view_matrix: Array.prototype.slice.call(view),
          projection_matrix: Array.prototype.slice.call(projection),
          _mirrorViewProjection: Array.prototype.slice.call(viewProjection),
          _mirrorFlipU: false,
          _mirrorFlipV: false,
          _mirrorDebug: {
            planePoint: plane.point.slice(),
            planeNormal: plane.normal.slice(),
            frustum: { left: left, right: right, bottom: bottom, top: top, screenDistance: screenDistance },
            clipApplied: clipResult.clipped,
            clipFallbackReason: clipResult.reason
          }
        };
      },
      buildRenderCamera: function (args) {
        args = args && typeof args === "object" ? args : {};
        var part = args.part || null;
        var surfaceCamera = args.surfaceCamera || null;
        var timeMs = Number(args.timeMs || 0.0) || 0.0;
        var targetAspect = Math.max(1e-4, Number(args.targetAspect || 1.0) || 1.0);
        var math = args.math || getMath();
        if (!part || !part.mesh) {
          failFast("mirror surface_system requires a host mesh part");
        }
        if (!surfaceCamera || !Array.isArray(surfaceCamera.pos) || !Array.isArray(surfaceCamera.target)) {
          failFast("mirror surface_system requires an active surface camera");
        }
        var plane = derivePlanarSurfaceWorldFrame(part, timeMs, math);
        if (dotVec3(plane.normal, subVec3(surfaceCamera.pos, plane.point)) < 0.0) {
          plane.normal = scaleVec3(plane.normal, -1.0);
        }
        plane = canonicalizePlanarFrameAxes(
          plane,
          Array.isArray(plane.points) ? plane.points : [],
          normalizeVec3(surfaceCamera.up || [0, 0, 1], [0, 0, 1]),
          null
        );
        var near = 0.05;
        var far = 500.0;
        var clipEpsilon = relativePlaneEpsilon(plane, null, 1e-5);
        var reflectedPos = reflectPointAcrossPlane(surfaceCamera.pos, plane.point, plane.normal);
        var reflectedTarget = reflectPointAcrossPlane(surfaceCamera.target, plane.point, plane.normal);
        var reflectedUp = normalizeVec3(reflectDirAcrossPlane(surfaceCamera.up || [0, 0, 1], plane.normal), [0, 0, 1]);
        var mirrorCorners = mirrorWorldCorners(plane);
        var basis = orientMirrorBasisForEye(
          mirrorCorners,
          reflectedPos,
          normalizeVec3(surfaceCamera.up || [0, 0, 1], [0, 0, 1])
        );
        var va = subVec3(basis.bottomLeft, reflectedPos);
        var vb = subVec3(basis.bottomRight, reflectedPos);
        var vc = subVec3(basis.topLeft, reflectedPos);
        var screenDistance = -dotVec3(va, basis.backward);
        if (!(screenDistance > 1e-4)) {
          failFast("mirror surface_system camera lies on or behind the mirror plane");
        }
        var left = dotVec3(basis.right, va) * near / screenDistance;
        var right = dotVec3(basis.right, vb) * near / screenDistance;
        var bottom = dotVec3(basis.up, va) * near / screenDistance;
        var top = dotVec3(basis.up, vc) * near / screenDistance;
        if (!(Math.abs(right - left) > 1e-6) || !(Math.abs(top - bottom) > 1e-6)) {
          failFast("mirror surface_system computed a collapsed off-axis frustum");
        }
        void targetAspect;
        var returnedUp = basis.up.slice();
        var returnedTarget = addVec3(reflectedPos, scaleVec3(basis.backward, -1.0));
        var view = mat4FromCameraBasis(reflectedPos, basis.right, basis.up, basis.backward);
        var projection = mat4FrustumOffCenterZ01(left, right, bottom, top, near, far);
        var frontNormalWorld = plane.normal.slice();
        if (dotVec3(frontNormalWorld, subVec3(surfaceCamera.pos, plane.point)) < 0.0) {
          frontNormalWorld = scaleVec3(frontNormalWorld, -1.0);
        }
        var clipPlanePointWorld = addVec3(plane.point, scaleVec3(frontNormalWorld, clipEpsilon));
        var clipNormalWorld = frontNormalWorld.slice();
        if (dotVec3(clipNormalWorld, subVec3(reflectedPos, clipPlanePointWorld)) > 0.0) {
          clipNormalWorld = scaleVec3(clipNormalWorld, -1.0);
        }
        var clipPlaneCamera = planeEquationInCameraSpace(view, clipPlanePointWorld, clipNormalWorld);
        var clipResult = tryApplyObliqueNearPlaneZ01(projection, clipPlaneCamera);
        projection = clipResult.projection;
        var viewProjection = math.mat4Mul(projection, view);
        var projectionFlipU = mirrorProjectionNeedsUFlip(viewProjection, plane);
        if (projectionFlipU) {
          projection = flipProjectionMatrixX(projection);
          viewProjection = math.mat4Mul(projection, view);
        }
        return {
          pos: reflectedPos,
          target: returnedTarget,
          up: returnedUp,
          fov: Number(surfaceCamera.fov == null ? 45.0 : surfaceCamera.fov) || 45.0,
          flip_x: surfaceCamera.flip_x === true,
          view_matrix: Array.prototype.slice.call(view),
          projection_matrix: Array.prototype.slice.call(projection),
          _mirrorViewProjection: Array.prototype.slice.call(viewProjection),
          _mirrorFlipU: false,
          _mirrorFlipV: false,
          _mirrorDebug: {
            planePoint: plane.point.slice(),
            planeNormal: plane.normal.slice(),
            mirrorFrontNormal: frontNormalWorld.slice(),
            clipPlanePoint: clipPlanePointWorld.slice(),
            reflectedTarget: reflectedTarget.slice(),
            clipPlaneCamera: clipPlaneCamera.slice(),
            frustum: { left: left, right: right, bottom: bottom, top: top, screenDistance: screenDistance },
            clipApplied: clipResult.clipped,
            clipFallbackReason: clipResult.reason
          }
        };
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Shader — single blinn_phong lighting path. light_model stays in the
  // uniform layout only for compatibility with older packet/scene shapes.
  // Vertex layout: pos(3) + normal(3) + color(4) — 10 f32 = 40 bytes stride
  // ---------------------------------------------------------------------------
  var MAX_SHADOW_POINTS = 32;
  var MAX_SURFACE_TRIANGLES = 192;
  var MAX_LIGHT_APERTURE_POINTS = 8;

  // Clip after interpolation in the View's coordinate system. Lighting and
  // shadow passes still see the full World, including off-screen emitters.
  const VIEW_CLIP = `
struct ViewClip { lo:vec4f, hi:vec4f }
fn viewPosition(box:ViewClip,p:vec3f)->vec3f {
  if (box.hi.w == 0.) { return p; }
  let mask=vec3u(u32(box.hi.w));
  let low=select(p,max(box.lo.xyz,p),(mask & vec3u(1,2,4)) != vec3u(0));
  return select(low,min(box.hi.xyz,low),(mask & vec3u(8,16,32)) != vec3u(0));
}
fn outsideView(box:ViewClip,p:vec3f)->bool {
  if (box.lo.w==0.) { return false; }
  let q=viewPosition(box,p);
  return any(q<box.lo.xyz) || any(q>box.hi.xyz);
}
`;
  var SHADER = `
${VIEW_CLIP}
struct Scene {
  mvp        : mat4x4<f32>,   // 64 bytes  offset 0
  model      : mat4x4<f32>,   // 64 bytes  offset 64
  cam_pos    : vec3<f32>,     // 12 bytes  offset 128
  front_face_alpha : f32,    // 4 bytes   offset 140
  light0_pos : vec3<f32>,     // 12 bytes  offset 144
  back_face_alpha : f32,     // 4 bytes   offset 156
  light0_color: vec4<f32>,    // 16 bytes  offset 160
  light1_pos : vec3<f32>,     // 12 bytes  offset 176
  pixel_exposure : f32,      // 4 bytes   offset 188
  light1_color: vec4<f32>,    // 16 bytes  offset 192
  light0_dir_intensity: vec4<f32>, // 16 bytes offset 208
  light1_dir_intensity: vec4<f32>, // 16 bytes offset 224
  light0_spot_params: vec4<f32>,   // 16 bytes offset 240
  light1_spot_params: vec4<f32>,   // 16 bytes offset 256
  light_count: u32,           // 4 bytes   offset 272
  light_model: u32,           // 4 bytes   offset 276
  alpha_mul  : f32,           // 4 bytes   offset 280
  receive_shadow: u32,        // 4 bytes   offset 284
  shadow1_count: u32,         // 4 bytes   offset 288
  shadow0_softness: f32,      // 4 bytes   offset 292
  shadow1_softness: f32,      // 4 bytes   offset 296
  specular_strength: f32,     // 4 bytes   offset 300
  shadow0_pts : array<vec4<f32>, 32>, // 512 bytes offset 304
  shadow1_pts : array<vec4<f32>, 32>, // 512 bytes offset 816
  texture_color_a : vec4<f32>,        // 16 bytes offset 1328
  texture_color_b : vec4<f32>,        // 16 bytes offset 1344
  texture_params  : vec4<f32>,        // 16 bytes offset 1360
  texture_extra   : vec4<f32>,        // 16 bytes offset 1376
  surface_cam_forward_count : vec4<f32>,
  surface_cam_up_pad        : vec4<f32>,
  surface_tri_a             : array<vec4<f32>, 192>,
  surface_tri_b             : array<vec4<f32>, 192>,
  surface_tri_c             : array<vec4<f32>, 192>,
  surface_tri_color         : array<vec4<f32>, 192>,
  square_highlight          : array<vec4<f32>, 64>,
  surface_projector         : mat4x4<f32>,
  light0_aperture_plane     : vec4<f32>,
  light0_aperture_normal    : vec4<f32>,
  light0_aperture_u         : vec4<f32>,
  light0_aperture_v         : vec4<f32>,
  light0_aperture_meta      : vec4<f32>,
  light1_aperture_plane     : vec4<f32>,
  light1_aperture_normal    : vec4<f32>,
  light1_aperture_u         : vec4<f32>,
  light1_aperture_v         : vec4<f32>,
  light1_aperture_meta      : vec4<f32>,
  light0_aperture_pts       : array<vec4<f32>, 8>,
  light1_aperture_pts       : array<vec4<f32>, 8>,
  shadow_vp0                : mat4x4<f32>,
  shadow_vp1                : mat4x4<f32>,
  shadow_meta               : vec4<f32>,
  light2_pos                : vec4<f32>,
  light2_color              : vec4<f32>,
  light2_dir_intensity      : vec4<f32>,
  light2_spot_params        : vec4<f32>,
  light3_pos                : vec4<f32>,
  light3_color              : vec4<f32>,
  light3_dir_intensity      : vec4<f32>,
  light3_spot_params        : vec4<f32>,
  light2_aperture_plane     : vec4<f32>,
  light2_aperture_normal    : vec4<f32>,
  light2_aperture_u         : vec4<f32>,
  light2_aperture_v         : vec4<f32>,
  light2_aperture_meta      : vec4<f32>,
  light3_aperture_plane     : vec4<f32>,
  light3_aperture_normal    : vec4<f32>,
  light3_aperture_u         : vec4<f32>,
  light3_aperture_v         : vec4<f32>,
  light3_aperture_meta      : vec4<f32>,
  light2_aperture_pts       : array<vec4<f32>, 8>,
  light3_aperture_pts       : array<vec4<f32>, 8>,
  shadow_vp2                : mat4x4<f32>,
  shadow_vp3                : mat4x4<f32>,
  shadow_meta23             : vec4<f32>,
  shadow2_pts               : array<vec4<f32>, 32>,
  shadow3_pts               : array<vec4<f32>, 32>,
  depth_params              : vec4<f32>,
  material_optics           : vec4<f32>, // roughness(-1 legacy), reflectivity, emission, IOR metadata
  material_detail           : vec4<f32>, // roughness modulation, bump strength, frequency, ambient(-1 legacy)
  material_emission         : vec4<f32>, // authored linear RGB emission, additive and independent of base
  material_owner            : vec4<u32>, // renderer ownership, never optional authored labels
  planar_light              : vec4<f32>,
  planar_color              : vec4<f32>,
  planar_mirror             : vec4<f32>,
  planar_junctions          : vec4<f32>,
  planar_walls              : array<vec4<f32>, 16>,
  view_clip                 : ViewClip,
}
@group(0) @binding(0) var<uniform> sc: Scene;
@group(0) @binding(1) var surfaceSampler: sampler;
@group(0) @binding(2) var surfaceTex: texture_2d<f32>;
@group(0) @binding(3) var shadowSampler: sampler_comparison;
@group(0) @binding(4) var shadowTex0: texture_depth_2d;
@group(0) @binding(5) var shadowTex1: texture_depth_2d;
@group(0) @binding(6) var shadowTex2: texture_depth_2d;
@group(0) @binding(7) var shadowTex3: texture_depth_2d;
@group(0) @binding(8) var fontSampler: sampler;
@group(0) @binding(9) var fontAtlas: texture_2d<f32>;

struct ClusteredLightRecord {
  position_range: vec4<f32>,
  color_intensity: vec4<f32>,
  direction_kind: vec4<f32>,
  spot: vec4<f32>,
  aperture_plane_clip: vec4<f32>,
  aperture_normal_count: vec4<f32>,
  aperture_u_radius: vec4<f32>,
  aperture_v_spread: vec4<f32>,
  aperture_points01: vec4<f32>,
  aperture_points23: vec4<f32>,
  aperture_points45: vec4<f32>,
  aperture_points67: vec4<f32>,
  emission_owner: vec4<u32>,
}
@group(1) @binding(0) var<storage, read> clusteredLightPlan: array<u32>;
@group(1) @binding(1) var<storage, read> clusteredLightRecords: array<ClusteredLightRecord>;

struct Vin {
  @location(0) pos   : vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color : vec4<f32>,
}
struct SphereInstVin {
  @location(0) pos        : vec3<f32>,
  @location(1) normal     : vec3<f32>,
  @location(2) _baseColor : vec4<f32>,
  @location(3) centerRad  : vec4<f32>,
  @location(4) instColor  : vec4<f32>,
}
struct CylinderInstVin {
  @location(0) pos        : vec3<f32>,
  @location(1) normal     : vec3<f32>,
  @location(2) _baseColor : vec4<f32>,
  @location(3) aRad       : vec4<f32>,
  @location(4) bPad       : vec4<f32>,
  @location(5) instColor  : vec4<f32>,
}
struct Vout {
  @builtin(position) clip    : vec4<f32>,
  @location(0)       color   : vec4<f32>,
  @location(1)       world_pos: vec3<f32>,
  @location(2)       normal  : vec3<f32>,
  @location(3)       local_pos : vec3<f32>,
  @location(4)       screen_pos : vec4<f32>,
  @location(5)       surface_proj_pos : vec4<f32>,
  @location(6) @interpolate(flat) face_mask : u32,
}
struct PixelOut {
  @builtin(position) clip:vec4f,
  @location(0) color:vec4f,
}
@vertex fn vs_pixel(@location(3) center:vec4f,@location(4) color:vec4f)->PixelOut {
  if (outsideView(sc.view_clip,center.xyz)) { return PixelOut(vec4f(2,2,2,1),color); }
  var clip=sc.mvp*vec4f(viewPosition(sc.view_clip,center.xyz),1.);
  // Unresolved emitters stay one pixel wide. A forward ray may extend
  // beyond the geometric far plane. Keep foreground occlusion and near clipping.
  clip.z=min(clip.z,clip.w*(1.-1e-5));
  let scale=min(1.,sc.pixel_exposure/max(clip.w,1e-8));
  let peak=max(color.r,max(color.g,color.b));
  // Preserve hue at the last representable step of the additive UNORM target.
  let gain=min(1.,max(scale*scale,1./(255.*max(peak,1e-8))));
  return PixelOut(clip,vec4f(color.rgb*gain,color.a));
}
@fragment fn fs_pixel(v:PixelOut)->@location(0) vec4f { return v.color; }
struct PointImpostorVOut {
  @builtin(position) clip    : vec4<f32>,
  @location(0)       color   : vec4<f32>,
  @location(1)       world_pos : vec3<f32>,
  @location(2)       right   : vec3<f32>,
  @location(3)       up      : vec3<f32>,
  @location(4)       center  : vec3<f32>,
  @location(5)       local_uv : vec2<f32>,
  @location(6)       radius  : f32,
  @location(7) @interpolate(flat) vertex_id : u32,
}
struct LineImpostorVOut {
  @builtin(position) clip    : vec4<f32>,
  @location(0)       color   : vec4<f32>,
  @location(1)       world_pos : vec3<f32>,
  @location(2)       axis    : vec3<f32>,
  @location(3)       perp    : vec3<f32>,
  @location(4) @interpolate(perspective, sample) local_uv : vec2<f32>,
  @location(5)       blade_flag : f32,
  @location(6)       cap_scale : f32,
  @location(7) @interpolate(flat) edge_id : u32,
  @location(8) @interpolate(flat) startRadius : vec4f,
  @location(9) @interpolate(flat) endPoint : vec3f,
}
struct DepthFragmentOut {
  @location(0) color : vec4<f32>,
  @builtin(frag_depth) depth : f32,
}

fn applyDepthOffset(clip: vec4<f32>) -> vec4<f32> {
  var outClip = clip;
  outClip.z = outClip.z - (clip.w * sc.depth_params.x);
  return outClip;
}

fn cross2(a: vec2<f32>, b: vec2<f32>, p: vec2<f32>) -> f32 {
  return ((b.x - a.x) * (p.y - a.y)) - ((b.y - a.y) * (p.x - a.x));
}

fn shadowPoint0(idx: u32) -> vec2<f32> {
  return sc.shadow0_pts[idx].xy;
}

fn shadowPoint1(idx: u32) -> vec2<f32> {
  return sc.shadow1_pts[idx].xy;
}

fn lightAperturePoint0(idx: u32) -> vec2<f32> {
  return sc.light0_aperture_pts[idx].xy;
}

fn lightAperturePoint1(idx: u32) -> vec2<f32> {
  return sc.light1_aperture_pts[idx].xy;
}

fn lightAperturePoint2(idx: u32) -> vec2<f32> {
  return sc.light2_aperture_pts[idx].xy;
}

fn lightAperturePoint3(idx: u32) -> vec2<f32> {
  return sc.light3_aperture_pts[idx].xy;
}

fn contactOccluder0Point(idx: u32) -> vec2<f32> {
  return sc.shadow0_pts[5u + idx].xy;
}

fn contactOccluder1Point(idx: u32) -> vec2<f32> {
  return sc.shadow1_pts[5u + idx].xy;
}

fn contactOccluder2Point(idx: u32) -> vec2<f32> {
  return sc.shadow2_pts[5u + idx].xy;
}

fn contactOccluder3Point(idx: u32) -> vec2<f32> {
  return sc.shadow3_pts[5u + idx].xy;
}

fn edgeOcclusion(side: f32, edgeLen: f32, softness: f32) -> f32 {
  let sd = side / max(edgeLen, 1e-6);
  if (softness <= 1e-6) {
    return select(0.0, 1.0, sd >= 0.0);
  }
  return smoothstep(-softness, softness, sd);
}

fn lightAttenuation(dist: f32, intensity: f32, range: f32) -> f32 {
  let base = max(intensity, 0.0) / max(dist * dist, 1.0);
  if (range <= 1e-6) {
    return base;
  }
  if (dist >= range) {
    return 0.0;
  }
  let x = clamp(dist / range, 0.0, 1.0);
  let fade = 1.0 - (x * x);
  return base * (fade * fade);
}

fn spotlightFactor(coneDir: vec3<f32>, pointDir: vec3<f32>, innerCos: f32, outerCos: f32, kindCode: f32) -> f32 {
  if (kindCode < 0.5 || kindCode > 1.5) {
    return 1.0;
  }
  let c = dot(normalize(coneDir), normalize(pointDir));
  let inner = max(innerCos, outerCos);
  let outer = min(innerCos, outerCos);
  return smoothstep(outer, inner, c);
}

struct ClusteredDirectLightSum {
  diffuse: vec3<f32>,
  specular: vec3<f32>,
}

fn clusteredAperturePoint(light: ClusteredLightRecord, index: u32) -> vec2<f32> {
  if (index == 0u) { return light.aperture_points01.xy; }
  if (index == 1u) { return light.aperture_points01.zw; }
  if (index == 2u) { return light.aperture_points23.xy; }
  if (index == 3u) { return light.aperture_points23.zw; }
  if (index == 4u) { return light.aperture_points45.xy; }
  if (index == 5u) { return light.aperture_points45.zw; }
  if (index == 6u) { return light.aperture_points67.xy; }
  return light.aperture_points67.zw;
}

fn clusteredProjectedApertureFactor(worldPos: vec3<f32>, light: ClusteredLightRecord) -> f32 {
  if (light.direction_kind.w < 1.5 || light.direction_kind.w >= 2.5) {
    return 1.0;
  }
  let apertureCount = min(u32(light.aperture_normal_count.w + 0.5), 8u);
  if (apertureCount < 3u) {
    return 0.0;
  }
  let lightPos = light.position_range.xyz;
  let planePoint = light.aperture_plane_clip.xyz;
  let planeNormal = normalize(light.aperture_normal_count.xyz);
  let ray = worldPos - lightPos;
  let denom = dot(planeNormal, ray);
  if (abs(denom) <= 1e-6) {
    return 0.0;
  }
  let t = dot(planePoint - lightPos, planeNormal) / denom;
  if (t <= 1e-4 || t >= (1.0 - 1e-4)) {
    return 0.0;
  }
  let hit = lightPos + (t * ray);
  let rel = hit - planePoint;
  let local = vec2<f32>(
    dot(rel, normalize(light.aperture_u_radius.xyz)),
    dot(rel, normalize(light.aperture_v_spread.xyz))
  );
  let lightToPlane = max(abs(dot(planePoint - lightPos, planeNormal)), 1e-4);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  let receiverSide = -sign(lightSide) * pointSide;
  let clipEpsilon = light.aperture_plane_clip.w;
  if (receiverSide <= clipEpsilon) {
    return 0.0;
  }
  let receiverGap = max(0.0, receiverSide - clipEpsilon);
  let softness = light.aperture_u_radius.w * (receiverGap / lightToPlane) * light.aperture_v_spread.w;
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = clusteredAperturePoint(light, qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    let insideX = smoothstep(minX, minX + softness, local.x) * (1.0 - smoothstep(maxX - softness, maxX, local.x));
    let insideY = smoothstep(minY, minY + softness, local.y) * (1.0 - smoothstep(maxY - softness, maxY, local.y));
    return insideX * insideY;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var index: u32 = 0u; index < apertureCount; index = index + 1u) {
    let a = clusteredAperturePoint(light, index);
    let b = clusteredAperturePoint(light, (index + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let edgeLen = length(b - a);
    occPos = occPos * edgeOcclusion(side, edgeLen, softness);
    occNeg = occNeg * edgeOcclusion(-side, edgeLen, softness);
  }
  return max(occPos, occNeg);
}

fn clusteredGeometryEmitterFactor(light: ClusteredLightRecord, L: vec3<f32>) -> f32 {
  if (light.direction_kind.w < 2.5) {
    return 1.0;
  }
  let rawFacing = dot(normalize(light.direction_kind.xyz), -L);
  let facing = select(max(rawFacing, 0.0), abs(rawFacing), light.spot.z >= 0.5);
  return max(light.spot.x, 0.0) * facing;
}

fn clusteredReceiverIndex(worldPos: vec3<f32>) -> u32 {
  let xSlices = max(clusteredLightPlan[0u], 1u);
  let ySlices = max(clusteredLightPlan[1u], 1u);
  let depthSlices = max(clusteredLightPlan[2u], 1u);
  let rawClip = sc.mvp * vec4<f32>(worldPos, 1.0);
  let ndc = rawClip.xy / max(abs(rawClip.w), 1e-6);
  let x = u32(clamp(floor(((ndc.x * 0.5) + 0.5) * f32(xSlices)), 0.0, f32(xSlices - 1u)));
  let y = u32(clamp(floor(((ndc.y * 0.5) + 0.5) * f32(ySlices)), 0.0, f32(ySlices - 1u)));
  let nearDepth = max(bitcast<f32>(clusteredLightPlan[8u]), 1e-6);
  let farDepth = max(bitcast<f32>(clusteredLightPlan[9u]), nearDepth + 1e-6);
  let viewDepth = clamp(dot(worldPos - sc.cam_pos, sc.depth_params.yzw), nearDepth, farDepth);
  let logarithmicDepth = log(viewDepth / nearDepth) / max(log(farDepth / nearDepth), 1e-6);
  let z = u32(clamp(floor(logarithmicDepth * f32(depthSlices)), 0.0, f32(depthSlices - 1u)));
  return ((z * ySlices) + y) * xSlices + x;
}

// Existing Blinn shading approximation; physical Fresnel transport is VKF-owned.
fn materialSpecularExponent(worldPos: vec3<f32>) -> f32 {
  if (sc.material_optics.x < 0.0) { return 40.0; }
  let pattern = sin(worldPos.x * sc.material_detail.z) * sin(worldPos.y * sc.material_detail.z);
  let roughness = clamp(sc.material_optics.x + sc.material_detail.x * pattern, 0.0, 1.0);
  return mix(256.0, 2.0, roughness * roughness);
}

fn clusteredAdditionalDirectLights(
  base: vec3<f32>,
  alpha: f32,
  worldPos: vec3<f32>,
  N: vec3<f32>,
  V: vec3<f32>,
  specularScale: f32
) -> ClusteredDirectLightSum {
  var result: ClusteredDirectLightSum;
  result.diffuse = vec3<f32>(0.0);
  result.specular = vec3<f32>(0.0);
  let clusterCount = clusteredLightPlan[4u];
  if (clusterCount == 0u || clusteredLightPlan[7u] <= 4u) {
    return result;
  }
  let clusterIndex = min(clusteredReceiverIndex(worldPos), clusterCount - 1u);
  let offsetsBase = 10u;
  let start = clusteredLightPlan[offsetsBase + clusterIndex];
  let end = clusteredLightPlan[offsetsBase + clusterIndex + 1u];
  let retainedCount = min(end - start, clusteredLightPlan[3u]);
  let lightIdsBase = offsetsBase + clusterCount + 1u;
  for (var retainedIndex = 0u; retainedIndex < retainedCount; retainedIndex = retainedIndex + 1u) {
    let lightId = clusteredLightPlan[lightIdsBase + start + retainedIndex];
    if (lightId < 4u) {
      continue;
    }
    if (lightId >= clusteredLightPlan[7u]) {
      continue;
    }
    let light = clusteredLightRecords[lightId];
    if (light.emission_owner.x != 0u && light.emission_owner.x == sc.material_owner.x) {
      continue;
    }
    let toLight = light.position_range.xyz - worldPos;
    let distance = max(length(toLight), 1e-6);
    let L = toLight / distance;
    let attenuation = lightAttenuation(distance, light.color_intensity.w, light.position_range.w);
    let spot = spotlightFactor(light.direction_kind.xyz, -L, light.spot.x, light.spot.y, light.direction_kind.w);
    let projected = clusteredProjectedApertureFactor(worldPos, light);
    let geometry = clusteredGeometryEmitterFactor(light, L);
    let litScale = attenuation * spot * projected * geometry;
    let diffuseFactor = max(dot(N, L), 0.0);
    result.diffuse += (litScale * diffuseFactor) * light.color_intensity.rgb * base;
    if (light.direction_kind.w < 1.5) {
      let H = normalize(L + V);
      let specularFactor = pow(max(dot(N, H), 0.0), materialSpecularExponent(worldPos));
      result.specular += (litScale * specularFactor) * light.color_intensity.rgb *
        (1.8 * specularScale * alpha * sc.specular_strength);
    }
  }
  return result;
}

fn projectedApertureFactor0(worldPos: vec3<f32>, lightPos: vec3<f32>, kindCode: f32) -> f32 {
  if (kindCode < 1.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.light0_aperture_meta.z + 0.5);
  if (apertureCount < 3u) {
    return 0.0;
  }
  let planePoint = sc.light0_aperture_plane.xyz;
  let planeNormal = normalize(sc.light0_aperture_normal.xyz);
  let ray = worldPos - lightPos;
  let denom = dot(planeNormal, ray);
  if (abs(denom) <= 1e-6) {
    return 0.0;
  }
  let t = dot(planePoint - lightPos, planeNormal) / denom;
  if (t <= 1e-4 || t >= (1.0 - 1e-4)) {
    return 0.0;
  }
  let hit = lightPos + (t * ray);
  let rel = hit - planePoint;
  let local = vec2<f32>(
    dot(rel, normalize(sc.light0_aperture_u.xyz)),
    dot(rel, normalize(sc.light0_aperture_v.xyz))
  );
  let lightToPlane = max(abs(dot(planePoint - lightPos, planeNormal)), 1e-4);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  let receiverSide = -sign(lightSide) * pointSide;
  if (receiverSide <= sc.light0_aperture_meta.w) {
    return 0.0;
  }
  let receiverGap = max(0.0, receiverSide - sc.light0_aperture_meta.w);
  let softness = sc.light0_aperture_meta.x * (receiverGap / lightToPlane) * sc.light0_aperture_meta.y;
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = lightAperturePoint0(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    let insideX = smoothstep(minX, minX + softness, local.x) * (1.0 - smoothstep(maxX - softness, maxX, local.x));
    let insideY = smoothstep(minY, minY + softness, local.y) * (1.0 - smoothstep(maxY - softness, maxY, local.y));
    return insideX * insideY;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = lightAperturePoint0(i);
    let b = lightAperturePoint0((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let edgeLen = length(b - a);
    occPos = occPos * edgeOcclusion(side, edgeLen, softness);
    occNeg = occNeg * edgeOcclusion(-side, edgeLen, softness);
  }
  return max(occPos, occNeg);
}

fn projectedApertureFactor1(worldPos: vec3<f32>, lightPos: vec3<f32>, kindCode: f32) -> f32 {
  if (kindCode < 1.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.light1_aperture_meta.z + 0.5);
  if (apertureCount < 3u) {
    return 0.0;
  }
  let planePoint = sc.light1_aperture_plane.xyz;
  let planeNormal = normalize(sc.light1_aperture_normal.xyz);
  let ray = worldPos - lightPos;
  let denom = dot(planeNormal, ray);
  if (abs(denom) <= 1e-6) {
    return 0.0;
  }
  let t = dot(planePoint - lightPos, planeNormal) / denom;
  if (t <= 1e-4 || t >= (1.0 - 1e-4)) {
    return 0.0;
  }
  let hit = lightPos + (t * ray);
  let rel = hit - planePoint;
  let local = vec2<f32>(
    dot(rel, normalize(sc.light1_aperture_u.xyz)),
    dot(rel, normalize(sc.light1_aperture_v.xyz))
  );
  let lightToPlane = max(abs(dot(planePoint - lightPos, planeNormal)), 1e-4);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  let receiverSide = -sign(lightSide) * pointSide;
  if (receiverSide <= sc.light1_aperture_meta.w) {
    return 0.0;
  }
  let receiverGap = max(0.0, receiverSide - sc.light1_aperture_meta.w);
  let softness = sc.light1_aperture_meta.x * (receiverGap / lightToPlane) * sc.light1_aperture_meta.y;
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = lightAperturePoint1(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    let insideX = smoothstep(minX, minX + softness, local.x) * (1.0 - smoothstep(maxX - softness, maxX, local.x));
    let insideY = smoothstep(minY, minY + softness, local.y) * (1.0 - smoothstep(maxY - softness, maxY, local.y));
    return insideX * insideY;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = lightAperturePoint1(i);
    let b = lightAperturePoint1((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let edgeLen = length(b - a);
    occPos = occPos * edgeOcclusion(side, edgeLen, softness);
    occNeg = occNeg * edgeOcclusion(-side, edgeLen, softness);
  }
  return max(occPos, occNeg);
}

fn projectedApertureFactor2(worldPos: vec3<f32>, lightPos: vec3<f32>, kindCode: f32) -> f32 {
  if (kindCode < 1.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.light2_aperture_meta.z + 0.5);
  if (apertureCount < 3u) {
    return 0.0;
  }
  let planePoint = sc.light2_aperture_plane.xyz;
  let planeNormal = normalize(sc.light2_aperture_normal.xyz);
  let ray = worldPos - lightPos;
  let denom = dot(planeNormal, ray);
  if (abs(denom) <= 1e-6) {
    return 0.0;
  }
  let t = dot(planePoint - lightPos, planeNormal) / denom;
  if (t <= 1e-4 || t >= (1.0 - 1e-4)) {
    return 0.0;
  }
  let hit = lightPos + (t * ray);
  let rel = hit - planePoint;
  let local = vec2<f32>(
    dot(rel, normalize(sc.light2_aperture_u.xyz)),
    dot(rel, normalize(sc.light2_aperture_v.xyz))
  );
  let lightToPlane = max(abs(dot(planePoint - lightPos, planeNormal)), 1e-4);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  let receiverSide = -sign(lightSide) * pointSide;
  if (receiverSide <= sc.light2_aperture_meta.w) {
    return 0.0;
  }
  let receiverGap = max(0.0, receiverSide - sc.light2_aperture_meta.w);
  let softness = sc.light2_aperture_meta.x * (receiverGap / lightToPlane) * sc.light2_aperture_meta.y;
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = lightAperturePoint2(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    let insideX = smoothstep(minX, minX + softness, local.x) * (1.0 - smoothstep(maxX - softness, maxX, local.x));
    let insideY = smoothstep(minY, minY + softness, local.y) * (1.0 - smoothstep(maxY - softness, maxY, local.y));
    return insideX * insideY;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = lightAperturePoint2(i);
    let b = lightAperturePoint2((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let edgeLen = length(b - a);
    occPos = occPos * edgeOcclusion(side, edgeLen, softness);
    occNeg = occNeg * edgeOcclusion(-side, edgeLen, softness);
  }
  return max(occPos, occNeg);
}

fn projectedApertureFactor3(worldPos: vec3<f32>, lightPos: vec3<f32>, kindCode: f32) -> f32 {
  if (kindCode < 1.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.light3_aperture_meta.z + 0.5);
  if (apertureCount < 3u) {
    return 0.0;
  }
  let planePoint = sc.light3_aperture_plane.xyz;
  let planeNormal = normalize(sc.light3_aperture_normal.xyz);
  let ray = worldPos - lightPos;
  let denom = dot(planeNormal, ray);
  if (abs(denom) <= 1e-6) {
    return 0.0;
  }
  let t = dot(planePoint - lightPos, planeNormal) / denom;
  if (t <= 1e-4 || t >= (1.0 - 1e-4)) {
    return 0.0;
  }
  let hit = lightPos + (t * ray);
  let rel = hit - planePoint;
  let local = vec2<f32>(
    dot(rel, normalize(sc.light3_aperture_u.xyz)),
    dot(rel, normalize(sc.light3_aperture_v.xyz))
  );
  let lightToPlane = max(abs(dot(planePoint - lightPos, planeNormal)), 1e-4);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  let receiverSide = -sign(lightSide) * pointSide;
  if (receiverSide <= sc.light3_aperture_meta.w) {
    return 0.0;
  }
  let receiverGap = max(0.0, receiverSide - sc.light3_aperture_meta.w);
  let softness = sc.light3_aperture_meta.x * (receiverGap / lightToPlane) * sc.light3_aperture_meta.y;
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = lightAperturePoint3(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    let insideX = smoothstep(minX, minX + softness, local.x) * (1.0 - smoothstep(maxX - softness, maxX, local.x));
    let insideY = smoothstep(minY, minY + softness, local.y) * (1.0 - smoothstep(maxY - softness, maxY, local.y));
    return insideX * insideY;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = lightAperturePoint3(i);
    let b = lightAperturePoint3((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let edgeLen = length(b - a);
    occPos = occPos * edgeOcclusion(side, edgeLen, softness);
    occNeg = occNeg * edgeOcclusion(-side, edgeLen, softness);
  }
  return max(occPos, occNeg);
}

fn segmentHitsBox(p: vec3f, light: vec3f, lo: vec3f, hi: vec3f) -> bool {
  let d = light - p;
  let parallel = abs(d) < vec3f(1e-8);
  if (any(parallel & ((p < lo) | (p > hi)))) { return false; }
  let inv = 1.0 / select(d, vec3f(1.0), parallel);
  let a = (lo-p)*inv;
  let b = (hi-p)*inv;
  let near = select(min(a,b), vec3f(-1.0), parallel);
  let far = select(max(a,b), vec3f(2.0), parallel);
  let eps = 1e-5 / max(length(d), 1e-8);
  return max(max(near.x,near.y),max(near.z,eps)) < min(min(far.x,far.y),min(far.z,1.0));
}

fn planarContactVisibility0(worldPos: vec3<f32>, lightPos: vec3<f32>) -> f32 {
  let tag = sc.shadow0_pts[0u].w;
  if (tag < 0.0) {
    for (var j=0u; j<u32(-tag); j++) {
      if (segmentHitsBox(worldPos,lightPos,sc.shadow0_pts[1u+2u*j].xyz,sc.shadow0_pts[2u+2u*j].xyz)) { return 0.0; }
    }
    return 1.0;
  }
  let enabled = sc.shadow0_pts[4u].x;
  if (enabled < 0.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.shadow0_pts[4u].y + 0.5);
  if (apertureCount < 3u) {
    return 1.0;
  }
  let planePoint = sc.shadow0_pts[0u].xyz;
  let contactMode = sc.shadow0_pts[0u].w;
  let planeNormal = normalize(sc.shadow0_pts[1u].xyz);
  let uAxis = normalize(sc.shadow0_pts[2u].xyz);
  let vAxis = normalize(sc.shadow0_pts[3u].xyz);
  let clipEpsilon = max(0.0, sc.shadow0_pts[4u].z);
  let contactBand = max(clipEpsilon, sc.shadow0_pts[4u].w);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  if (abs(lightSide) <= clipEpsilon) {
    return 1.0;
  }
  if (abs(pointSide) > contactBand) {
    return 1.0;
  }
  if (lightSide * pointSide > 0.0 && abs(pointSide) > clipEpsilon) {
    return 1.0;
  }
  var local: vec2<f32>;
  if (contactMode > 0.5) {
    let localVec = worldPos - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  } else {
    let ray = worldPos - lightPos;
    let denom = dot(ray, planeNormal);
    if (abs(denom) <= 1e-6) {
      return 1.0;
    }
    let hitT = dot(planePoint - lightPos, planeNormal) / denom;
    if (hitT < 0.0 || hitT > 1.0) {
      return 1.0;
    }
    let hitPoint = lightPos + (ray * hitT);
    let localVec = hitPoint - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  }
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = contactOccluder0Point(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    if (local.x < minX || local.x > maxX || local.y < minY || local.y > maxY) {
      return 1.0;
    }
    let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
    return 1.0 - proximity;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = contactOccluder0Point(i);
    let b = contactOccluder0Point((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let insidePos = select(0.0, 1.0, side >= 0.0);
    let insideNeg = select(0.0, 1.0, side <= 0.0);
    occPos = occPos * insidePos;
    occNeg = occNeg * insideNeg;
  }
  let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
  return 1.0 - (max(occPos, occNeg) * proximity);
}

fn planarContactVisibility1(worldPos: vec3<f32>, lightPos: vec3<f32>) -> f32 {
  let tag = sc.shadow1_pts[0u].w;
  if (tag < 0.0) {
    for (var j=0u; j<u32(-tag); j++) {
      if (segmentHitsBox(worldPos,lightPos,sc.shadow1_pts[1u+2u*j].xyz,sc.shadow1_pts[2u+2u*j].xyz)) { return 0.0; }
    }
    return 1.0;
  }
  let enabled = sc.shadow1_pts[4u].x;
  if (enabled < 0.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.shadow1_pts[4u].y + 0.5);
  if (apertureCount < 3u) {
    return 1.0;
  }
  let planePoint = sc.shadow1_pts[0u].xyz;
  let contactMode = sc.shadow1_pts[0u].w;
  let planeNormal = normalize(sc.shadow1_pts[1u].xyz);
  let uAxis = normalize(sc.shadow1_pts[2u].xyz);
  let vAxis = normalize(sc.shadow1_pts[3u].xyz);
  let clipEpsilon = max(0.0, sc.shadow1_pts[4u].z);
  let contactBand = max(clipEpsilon, sc.shadow1_pts[4u].w);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  if (abs(lightSide) <= clipEpsilon) {
    return 1.0;
  }
  if (abs(pointSide) > contactBand) {
    return 1.0;
  }
  if (lightSide * pointSide > 0.0 && abs(pointSide) > clipEpsilon) {
    return 1.0;
  }
  var local: vec2<f32>;
  if (contactMode > 0.5) {
    let localVec = worldPos - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  } else {
    let ray = worldPos - lightPos;
    let denom = dot(ray, planeNormal);
    if (abs(denom) <= 1e-6) {
      return 1.0;
    }
    let hitT = dot(planePoint - lightPos, planeNormal) / denom;
    if (hitT < 0.0 || hitT > 1.0) {
      return 1.0;
    }
    let hitPoint = lightPos + (ray * hitT);
    let localVec = hitPoint - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  }
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = contactOccluder1Point(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    if (local.x < minX || local.x > maxX || local.y < minY || local.y > maxY) {
      return 1.0;
    }
    let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
    return 1.0 - proximity;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = contactOccluder1Point(i);
    let b = contactOccluder1Point((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let insidePos = select(0.0, 1.0, side >= 0.0);
    let insideNeg = select(0.0, 1.0, side <= 0.0);
    occPos = occPos * insidePos;
    occNeg = occNeg * insideNeg;
  }
  let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
  return 1.0 - (max(occPos, occNeg) * proximity);
}

fn planarContactVisibility2(worldPos: vec3<f32>, lightPos: vec3<f32>) -> f32 {
  let tag = sc.shadow2_pts[0u].w;
  if (tag < 0.0) {
    for (var j=0u; j<u32(-tag); j++) {
      if (segmentHitsBox(worldPos,lightPos,sc.shadow2_pts[1u+2u*j].xyz,sc.shadow2_pts[2u+2u*j].xyz)) { return 0.0; }
    }
    return 1.0;
  }
  let enabled = sc.shadow2_pts[4u].x;
  if (enabled < 0.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.shadow2_pts[4u].y + 0.5);
  if (apertureCount < 3u) {
    return 1.0;
  }
  let planePoint = sc.shadow2_pts[0u].xyz;
  let contactMode = sc.shadow2_pts[0u].w;
  let planeNormal = normalize(sc.shadow2_pts[1u].xyz);
  let uAxis = normalize(sc.shadow2_pts[2u].xyz);
  let vAxis = normalize(sc.shadow2_pts[3u].xyz);
  let clipEpsilon = max(0.0, sc.shadow2_pts[4u].z);
  let contactBand = max(clipEpsilon, sc.shadow2_pts[4u].w);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  if (abs(lightSide) <= clipEpsilon) {
    return 1.0;
  }
  if (abs(pointSide) > contactBand) {
    return 1.0;
  }
  if (lightSide * pointSide > 0.0 && abs(pointSide) > clipEpsilon) {
    return 1.0;
  }
  var local: vec2<f32>;
  if (contactMode > 0.5) {
    let localVec = worldPos - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  } else {
    let ray = worldPos - lightPos;
    let denom = dot(ray, planeNormal);
    if (abs(denom) <= 1e-6) {
      return 1.0;
    }
    let hitT = dot(planePoint - lightPos, planeNormal) / denom;
    if (hitT < 0.0 || hitT > 1.0) {
      return 1.0;
    }
    let hitPoint = lightPos + (ray * hitT);
    let localVec = hitPoint - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  }
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = contactOccluder2Point(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    if (local.x < minX || local.x > maxX || local.y < minY || local.y > maxY) {
      return 1.0;
    }
    let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
    return 1.0 - proximity;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = contactOccluder2Point(i);
    let b = contactOccluder2Point((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let insidePos = select(0.0, 1.0, side >= 0.0);
    let insideNeg = select(0.0, 1.0, side <= 0.0);
    occPos = occPos * insidePos;
    occNeg = occNeg * insideNeg;
  }
  let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
  return 1.0 - (max(occPos, occNeg) * proximity);
}

fn planarContactVisibility3(worldPos: vec3<f32>, lightPos: vec3<f32>) -> f32 {
  let tag = sc.shadow3_pts[0u].w;
  if (tag < 0.0) {
    for (var j=0u; j<u32(-tag); j++) {
      if (segmentHitsBox(worldPos,lightPos,sc.shadow3_pts[1u+2u*j].xyz,sc.shadow3_pts[2u+2u*j].xyz)) { return 0.0; }
    }
    return 1.0;
  }
  let enabled = sc.shadow3_pts[4u].x;
  if (enabled < 0.5) {
    return 1.0;
  }
  let apertureCount = u32(sc.shadow3_pts[4u].y + 0.5);
  if (apertureCount < 3u) {
    return 1.0;
  }
  let planePoint = sc.shadow3_pts[0u].xyz;
  let contactMode = sc.shadow3_pts[0u].w;
  let planeNormal = normalize(sc.shadow3_pts[1u].xyz);
  let uAxis = normalize(sc.shadow3_pts[2u].xyz);
  let vAxis = normalize(sc.shadow3_pts[3u].xyz);
  let clipEpsilon = max(0.0, sc.shadow3_pts[4u].z);
  let contactBand = max(clipEpsilon, sc.shadow3_pts[4u].w);
  let lightSide = dot(lightPos - planePoint, planeNormal);
  let pointSide = dot(worldPos - planePoint, planeNormal);
  if (abs(lightSide) <= clipEpsilon) {
    return 1.0;
  }
  if (abs(pointSide) > contactBand) {
    return 1.0;
  }
  if (lightSide * pointSide > 0.0 && abs(pointSide) > clipEpsilon) {
    return 1.0;
  }
  var local: vec2<f32>;
  if (contactMode > 0.5) {
    let localVec = worldPos - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  } else {
    let ray = worldPos - lightPos;
    let denom = dot(ray, planeNormal);
    if (abs(denom) <= 1e-6) {
      return 1.0;
    }
    let hitT = dot(planePoint - lightPos, planeNormal) / denom;
    if (hitT < 0.0 || hitT > 1.0) {
      return 1.0;
    }
    let hitPoint = lightPos + (ray * hitT);
    let localVec = hitPoint - planePoint;
    local = vec2<f32>(dot(localVec, uAxis), dot(localVec, vAxis));
  }
  if (apertureCount == 4u) {
    var minX = 1e9;
    var maxX = -1e9;
    var minY = 1e9;
    var maxY = -1e9;
    for (var qi: u32 = 0u; qi < apertureCount; qi = qi + 1u) {
      let p = contactOccluder3Point(qi);
      minX = min(minX, p.x);
      maxX = max(maxX, p.x);
      minY = min(minY, p.y);
      maxY = max(maxY, p.y);
    }
    if (local.x < minX || local.x > maxX || local.y < minY || local.y > maxY) {
      return 1.0;
    }
    let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
    return 1.0 - proximity;
  }
  var occPos = 1.0;
  var occNeg = 1.0;
  for (var i: u32 = 0u; i < apertureCount; i = i + 1u) {
    let a = contactOccluder3Point(i);
    let b = contactOccluder3Point((i + 1u) % apertureCount);
    let side = cross2(a, b, local);
    let insidePos = select(0.0, 1.0, side >= 0.0);
    let insideNeg = select(0.0, 1.0, side <= 0.0);
    occPos = occPos * insidePos;
    occNeg = occNeg * insideNeg;
  }
  let proximity = 1.0 - smoothstep(clipEpsilon, contactBand, abs(pointSide));
  return 1.0 - (max(occPos, occNeg) * proximity);
}

fn shadowMapVisibility0(worldPos: vec3<f32>, normal: vec3<f32>) -> f32 {
  if (sc.shadow_meta.x < 0.5) {
    return 1.0;
  }
  let lightDir = normalize(sc.light0_pos.xyz - worldPos);
  let n = normalize(normal);
  let cosNl = clamp(dot(n, lightDir), 0.0, 1.0);
  let normalBias = 0.012 + ((1.0 - cosNl) * 0.018);
  let clip = sc.shadow_vp0 * vec4<f32>(worldPos, 1.0);
  let biasedClip = sc.shadow_vp0 * vec4<f32>(worldPos + n * normalBias, 1.0);
  if (abs(clip.w) <= 1e-6) {
    return 1.0;
  }
  let ndc = clip.xyz / clip.w;
  let uv = vec2<f32>((ndc.x * 0.5) + 0.5, (-ndc.y * 0.5) + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) {
    return 1.0;
  }
  let dims = vec2<f32>(textureDimensions(shadowTex0));
  let texel = vec2<f32>(1.0 / max(dims.x, 1.0), 1.0 / max(dims.y, 1.0));
  let slopeBias = (1.0 - cosNl) * 0.0035;
  let biasedDepth = select(ndc.z, biasedClip.z / biasedClip.w, biasedClip.w > 1e-6);
  let refDepth = biasedDepth - (sc.shadow_meta.y + 0.002 + slopeBias);
  var vis = 0.0;
  for (var oy: i32 = -2; oy <= 2; oy = oy + 1) {
    for (var ox: i32 = -2; ox <= 2; ox = ox + 1) {
      let w = select(1.0, 2.0, abs(ox) + abs(oy) <= 1);
      let offset = vec2<f32>(f32(ox) * texel.x, f32(oy) * texel.y);
      vis = vis + (textureSampleCompareLevel(shadowTex0, shadowSampler, uv + offset, refDepth) * w);
    }
  }
  return vis / 29.0;
}

fn shadowMapVisibility1(worldPos: vec3<f32>, normal: vec3<f32>) -> f32 {
  if (sc.shadow_meta.z < 0.5) {
    return 1.0;
  }
  let lightDir = normalize(sc.light1_pos.xyz - worldPos);
  let n = normalize(normal);
  let cosNl = clamp(dot(n, lightDir), 0.0, 1.0);
  let normalBias = 0.012 + ((1.0 - cosNl) * 0.018);
  let clip = sc.shadow_vp1 * vec4<f32>(worldPos, 1.0);
  let biasedClip = sc.shadow_vp1 * vec4<f32>(worldPos + n * normalBias, 1.0);
  if (abs(clip.w) <= 1e-6) {
    return 1.0;
  }
  let ndc = clip.xyz / clip.w;
  let uv = vec2<f32>((ndc.x * 0.5) + 0.5, (-ndc.y * 0.5) + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) {
    return 1.0;
  }
  let dims = vec2<f32>(textureDimensions(shadowTex1));
  let texel = vec2<f32>(1.0 / max(dims.x, 1.0), 1.0 / max(dims.y, 1.0));
  let slopeBias = (1.0 - cosNl) * 0.0035;
  let biasedDepth = select(ndc.z, biasedClip.z / biasedClip.w, biasedClip.w > 1e-6);
  let refDepth = biasedDepth - (sc.shadow_meta.w + 0.002 + slopeBias);
  var vis = 0.0;
  for (var oy: i32 = -2; oy <= 2; oy = oy + 1) {
    for (var ox: i32 = -2; ox <= 2; ox = ox + 1) {
      let w = select(1.0, 2.0, abs(ox) + abs(oy) <= 1);
      let offset = vec2<f32>(f32(ox) * texel.x, f32(oy) * texel.y);
      vis = vis + (textureSampleCompareLevel(shadowTex1, shadowSampler, uv + offset, refDepth) * w);
    }
  }
  return vis / 29.0;
}

fn shadowMapVisibility2(worldPos: vec3<f32>, normal: vec3<f32>) -> f32 {
  if (sc.shadow_meta23.x < 0.5) {
    return 1.0;
  }
  let lightDir = normalize(sc.light2_pos.xyz - worldPos);
  let n = normalize(normal);
  let cosNl = clamp(dot(n, lightDir), 0.0, 1.0);
  let normalBias = 0.012 + ((1.0 - cosNl) * 0.018);
  let clip = sc.shadow_vp2 * vec4<f32>(worldPos, 1.0);
  let biasedClip = sc.shadow_vp2 * vec4<f32>(worldPos + n * normalBias, 1.0);
  if (abs(clip.w) <= 1e-6) {
    return 1.0;
  }
  let ndc = clip.xyz / clip.w;
  let uv = vec2<f32>((ndc.x * 0.5) + 0.5, (-ndc.y * 0.5) + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) {
    return 1.0;
  }
  let dims = vec2<f32>(textureDimensions(shadowTex2));
  let texel = vec2<f32>(1.0 / max(dims.x, 1.0), 1.0 / max(dims.y, 1.0));
  let slopeBias = (1.0 - cosNl) * 0.0035;
  let biasedDepth = select(ndc.z, biasedClip.z / biasedClip.w, biasedClip.w > 1e-6);
  let refDepth = biasedDepth - (sc.shadow_meta23.y + 0.002 + slopeBias);
  var vis = 0.0;
  for (var oy: i32 = -2; oy <= 2; oy = oy + 1) {
    for (var ox: i32 = -2; ox <= 2; ox = ox + 1) {
      let w = select(1.0, 2.0, abs(ox) + abs(oy) <= 1);
      let offset = vec2<f32>(f32(ox) * texel.x, f32(oy) * texel.y);
      vis = vis + (textureSampleCompareLevel(shadowTex2, shadowSampler, uv + offset, refDepth) * w);
    }
  }
  return vis / 29.0;
}

fn shadowMapVisibility3(worldPos: vec3<f32>, normal: vec3<f32>) -> f32 {
  if (sc.shadow_meta23.z < 0.5) {
    return 1.0;
  }
  let lightDir = normalize(sc.light3_pos.xyz - worldPos);
  let n = normalize(normal);
  let cosNl = clamp(dot(n, lightDir), 0.0, 1.0);
  let normalBias = 0.012 + ((1.0 - cosNl) * 0.018);
  let clip = sc.shadow_vp3 * vec4<f32>(worldPos, 1.0);
  let biasedClip = sc.shadow_vp3 * vec4<f32>(worldPos + n * normalBias, 1.0);
  if (abs(clip.w) <= 1e-6) {
    return 1.0;
  }
  let ndc = clip.xyz / clip.w;
  let uv = vec2<f32>((ndc.x * 0.5) + 0.5, (-ndc.y * 0.5) + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) {
    return 1.0;
  }
  let dims = vec2<f32>(textureDimensions(shadowTex3));
  let texel = vec2<f32>(1.0 / max(dims.x, 1.0), 1.0 / max(dims.y, 1.0));
  let slopeBias = (1.0 - cosNl) * 0.0035;
  let biasedDepth = select(ndc.z, biasedClip.z / biasedClip.w, biasedClip.w > 1e-6);
  let refDepth = biasedDepth - (sc.shadow_meta23.w + 0.002 + slopeBias);
  var vis = 0.0;
  for (var oy: i32 = -2; oy <= 2; oy = oy + 1) {
    for (var ox: i32 = -2; ox <= 2; ox = ox + 1) {
      let w = select(1.0, 2.0, abs(ox) + abs(oy) <= 1);
      let offset = vec2<f32>(f32(ox) * texel.x, f32(oy) * texel.y);
      vis = vis + (textureSampleCompareLevel(shadowTex3, shadowSampler, uv + offset, refDepth) * w);
    }
  }
  return vis / 29.0;
}

fn checkerValue(p: vec2<f32>) -> f32 {
  let cell = floor(p.x) + floor(p.y);
  let base = abs(cell - (2.0 * floor(cell * 0.5)));
  let fp = fract(p);
  let distToGrid = min(fp, vec2<f32>(1.0, 1.0) - fp);
  let fw = vec2<f32>(0.006, 0.006);
  let edgeBlendX = 1.0 - smoothstep(0.0, fw.x, distToGrid.x);
  let edgeBlendY = 1.0 - smoothstep(0.0, fw.y, distToGrid.y);
  let edgeBlend = clamp(max(edgeBlendX, edgeBlendY), 0.0, 1.0);
  return mix(base, 0.5, edgeBlend);
}

fn stripesValue(p: vec2<f32>) -> f32 {
  return smoothstep(0.45, 0.55, 0.5 + (0.5 * sin(6.2831853 * p.x)));
}

fn pipCircle(uv: vec2<f32>, center: vec2<f32>, radius: f32, softness: f32) -> f32 {
  let d = distance(uv, center);
  return 1.0 - smoothstep(radius - softness, radius + softness, d);
}

fn segmentDistance(uv: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let ba = b - a;
  let pa = uv - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - (ba * h));
}

fn uvUnitsPerPixel(uv: vec2<f32>) -> f32 {
  return 0.01;
}

fn graphLineMask(uv: vec2<f32>, a: vec2<f32>, b: vec2<f32>, widthPx: f32, uvPerPx: f32) -> f32 {
  if (widthPx <= 0.0) {
    return 0.0;
  }
  let halfWidth = max(0.0, widthPx * 0.5) * uvPerPx;
  let softness = max(uvPerPx * 1.2, 1e-5);
  let d = segmentDistance(uv, a, b);
  return 1.0 - smoothstep(max(0.0, halfWidth - softness), halfWidth + softness, d);
}

fn chessCoordStroke(uv: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let d = segmentDistance(uv, a, b);
  return 1.0 - smoothstep(0.070, 0.110, d);
}

fn chessCoordGlyphMask(code: i32, uv: vec2<f32>) -> f32 {
  if (abs(uv.x) > 0.55 || abs(uv.y) > 0.70) {
    return 0.0;
  }
  var m = 0.0;
  if (code == 1) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.03, -0.58), vec2<f32>(0.03, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.16, 0.36), vec2<f32>(0.03, 0.54)));
  } else if (code == 2) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, 0.50), vec2<f32>(0.30, 0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.30, 0.50), vec2<f32>(0.34, 0.10)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.34, 0.10), vec2<f32>(-0.34, -0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, -0.54), vec2<f32>(0.34, -0.54)));
  } else if (code == 3) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.32, 0.52), vec2<f32>(0.32, 0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.32, 0.52), vec2<f32>(0.22, 0.03)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.04, 0.02), vec2<f32>(0.22, 0.03)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.22, 0.03), vec2<f32>(0.34, -0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.34, -0.50), vec2<f32>(-0.34, -0.50)));
  } else if (code == 4) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.24, -0.58), vec2<f32>(0.24, 0.58)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, 0.08), vec2<f32>(0.36, 0.08)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, 0.08), vec2<f32>(0.18, 0.58)));
  } else if (code == 5) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.34, 0.52), vec2<f32>(-0.32, 0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.32, 0.52), vec2<f32>(-0.34, 0.06)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, 0.06), vec2<f32>(0.28, 0.03)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.03), vec2<f32>(0.32, -0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.32, -0.50), vec2<f32>(-0.34, -0.50)));
  } else if (code == 6) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.50), vec2<f32>(-0.28, 0.20)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.20), vec2<f32>(-0.30, -0.42)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, -0.42), vec2<f32>(0.22, -0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.22, -0.54), vec2<f32>(0.34, -0.08)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.34, -0.08), vec2<f32>(-0.28, 0.02)));
  } else if (code == 7) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, 0.52), vec2<f32>(0.34, 0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.34, 0.52), vec2<f32>(-0.10, -0.58)));
  } else if (code == 8) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.44), vec2<f32>(0.24, 0.44)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.24, 0.44), vec2<f32>(0.28, 0.05)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.05), vec2<f32>(-0.28, 0.00)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.00), vec2<f32>(-0.28, 0.44)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, -0.02), vec2<f32>(0.28, -0.05)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, -0.05), vec2<f32>(0.28, -0.48)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, -0.48), vec2<f32>(-0.28, -0.48)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, -0.48), vec2<f32>(-0.28, -0.02)));
  } else if (code == 11) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, -0.50), vec2<f32>(-0.08, 0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.30, -0.50), vec2<f32>(0.08, 0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.18, -0.02), vec2<f32>(0.18, -0.02)));
  } else if (code == 12) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, -0.54), vec2<f32>(-0.28, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.54), vec2<f32>(0.20, 0.42)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.20, 0.42), vec2<f32>(0.22, 0.06)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.22, 0.06), vec2<f32>(-0.28, 0.00)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.00), vec2<f32>(0.28, -0.10)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, -0.10), vec2<f32>(0.18, -0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.18, -0.50), vec2<f32>(-0.28, -0.54)));
  } else if (code == 13) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.44), vec2<f32>(-0.26, 0.48)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.26, 0.48), vec2<f32>(-0.34, -0.42)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, -0.42), vec2<f32>(0.24, -0.48)));
  } else if (code == 14) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, -0.54), vec2<f32>(-0.28, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.54), vec2<f32>(0.20, 0.40)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.20, 0.40), vec2<f32>(0.30, -0.38)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.30, -0.38), vec2<f32>(-0.28, -0.54)));
  } else if (code == 15) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.50), vec2<f32>(-0.30, 0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, 0.50), vec2<f32>(-0.30, -0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, 0.00), vec2<f32>(0.20, 0.00)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, -0.52), vec2<f32>(0.30, -0.52)));
  } else if (code == 16) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, -0.54), vec2<f32>(-0.28, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.54), vec2<f32>(0.30, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.28, 0.02), vec2<f32>(0.22, 0.02)));
  } else if (code == 17) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.28, 0.42), vec2<f32>(-0.24, 0.50)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.24, 0.50), vec2<f32>(-0.34, -0.40)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.34, -0.40), vec2<f32>(0.16, -0.52)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.16, -0.52), vec2<f32>(0.30, -0.08)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.30, -0.08), vec2<f32>(-0.02, -0.08)));
  } else if (code == 18) {
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, -0.54), vec2<f32>(-0.30, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(0.30, -0.54), vec2<f32>(0.30, 0.54)));
    m = max(m, chessCoordStroke(uv, vec2<f32>(-0.30, 0.02), vec2<f32>(0.30, 0.02)));
  }
  return clamp(m, 0.0, 1.0);
}

fn chessCoordCodeForFile(fileIndex: i32) -> i32 {
  return 11 + clamp(fileIndex, 0, 7);
}

fn chessCoordAtlasMask(col: i32, row: i32, uv: vec2<f32>) -> f32 {
  if (abs(uv.x) > 0.62 || abs(uv.y) > 0.72) {
    return 0.0;
  }
  let cellUv = (uv * vec2<f32>(0.5, -0.5)) + vec2<f32>(0.5, 0.5);
  if (cellUv.x < 0.0 || cellUv.x > 1.0 || cellUv.y < 0.0 || cellUv.y > 1.0) {
    return 0.0;
  }
  let atlasUv = (vec2<f32>(f32(clamp(col, 0, 7)), f32(clamp(row, 0, 1))) + cellUv) / vec2<f32>(8.0, 2.0);
  let distanceValue = textureSampleLevel(fontAtlas, fontSampler, atlasUv, 0.0).r;
  return smoothstep(0.42, 0.58, distanceValue);
}

fn chessCoordLabelMask(localPos: vec3<f32>) -> f32 {
  let p = localPos.xy;
  let innerHalf = 4.0;
  let outerHalf = 4.30;
  let labelHalf = 0.22;
  if (abs(p.x) <= innerHalf && abs(p.y) > innerHalf && abs(p.y) <= outerHalf) {
    let fileIndex = clamp(i32(floor(p.x + 4.0)), 0, 7);
    let cx = -3.5 + f32(fileIndex);
    let cy = select(-4.15, 4.15, p.y > 0.0);
    var uv = vec2<f32>((p.x - cx) / labelHalf, (p.y - cy) / labelHalf);
    if (p.y > 0.0) {
      uv = -uv;
    }
    return chessCoordAtlasMask(fileIndex, 0, uv);
  }
  if (abs(p.y) <= innerHalf && abs(p.x) > innerHalf && abs(p.x) <= outerHalf) {
    let rankIndex = clamp(i32(floor(p.y + 4.0)), 0, 7);
    let cy = -3.5 + f32(rankIndex);
    let cx = select(-4.15, 4.15, p.x > 0.0);
    var uv = vec2<f32>((p.x - cx) / labelHalf, (p.y - cy) / labelHalf);
    if (p.x > 0.0) {
      uv = -uv;
    }
    return chessCoordAtlasMask(rankIndex, 1, uv);
  }
  return 0.0;
}

fn chessBoardTextureColor(localPos: vec3<f32>, darkColor: vec3<f32>, lightColor: vec3<f32>) -> vec3<f32> {
  let p = localPos.xy;
  let innerHalf = 4.0;
  var color = darkColor * 0.55;
  if (abs(p.x) <= innerHalf && abs(p.y) <= innerHalf) {
    let boardUv = p + vec2<f32>(innerHalf, innerHalf);
    color = mix(darkColor, lightColor, checkerValue(boardUv));
  }
  let label = chessCoordLabelMask(localPos);
  return mix(color, mix(lightColor, vec3<f32>(1.0, 0.90, 0.66), 0.64), label);
}

fn diceFaceMask(faceIndex: i32, uv: vec2<f32>) -> f32 {
  let d = 0.46;
  let r = 0.16;
  let s = 0.014;
  var mask = 0.0;
  if (faceIndex == 1) {
    mask = max(mask, pipCircle(uv, vec2<f32>(0.0, 0.0), r, s));
  } else if (faceIndex == 2) {
    mask = max(mask, pipCircle(uv, vec2<f32>(-d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  d), r, s));
  } else if (faceIndex == 3) {
    mask = max(mask, pipCircle(uv, vec2<f32>(-d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( 0.0, 0.0), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  d), r, s));
  } else if (faceIndex == 4) {
    mask = max(mask, pipCircle(uv, vec2<f32>(-d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>(-d,  d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  d), r, s));
  } else if (faceIndex == 5) {
    mask = max(mask, pipCircle(uv, vec2<f32>(-d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( 0.0, 0.0), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>(-d,  d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  d), r, s));
  } else if (faceIndex == 6) {
    mask = max(mask, pipCircle(uv, vec2<f32>(-d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>(-d,  0.0), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>(-d,  d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d, -d), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  0.0), r, s));
    mask = max(mask, pipCircle(uv, vec2<f32>( d,  d), r, s));
  }
  return mask;
}

fn diceGraphMask(faceIndex: i32, uv: vec2<f32>, widthPx: f32, uvPerPx: f32) -> f32 {
  // Graph nodes must share the exact same 2D face coordinates as the pips.
  // Keep edge cleanup separate so the graph stays a true face-space system.
  let d = 0.46;
  let c = vec2<f32>(0.0, 0.0);
  let tl = vec2<f32>(-d, -d);
  let tr = vec2<f32>( d, -d);
  let bl = vec2<f32>(-d,  d);
  let br = vec2<f32>( d,  d);
  let ml = vec2<f32>(-d,  0.0);
  let mr = vec2<f32>( d,  0.0);
  var mask = 0.0;
  if (faceIndex == 2) {
    mask = max(mask, graphLineMask(uv, tl, br, widthPx, uvPerPx));
  } else if (faceIndex == 3) {
    mask = max(mask, graphLineMask(uv, tl, c, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, c, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, br, widthPx, uvPerPx));
  } else if (faceIndex == 4) {
    mask = max(mask, graphLineMask(uv, tl, tr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, br, bl, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, bl, tl, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, bl, widthPx, uvPerPx));
  } else if (faceIndex == 5) {
    mask = max(mask, graphLineMask(uv, tl, tr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, br, bl, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, bl, tl, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, c, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, c, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, bl, c, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, br, c, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, bl, widthPx, uvPerPx));
  } else if (faceIndex == 6) {
    mask = max(mask, graphLineMask(uv, tl, ml, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, ml, bl, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, mr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, mr, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, tr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, ml, mr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, bl, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tl, mr, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, tr, ml, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, ml, br, widthPx, uvPerPx));
    mask = max(mask, graphLineMask(uv, mr, bl, widthPx, uvPerPx));
  }
  let edgeProximity = max(abs(uv.x), abs(uv.y));
  let interiorMask = 1.0 - smoothstep(0.84, 0.96, edgeProximity);
  return mask * interiorMask;
}

struct DiceSurfaceSample {
  faceIndex: i32,
  uv: vec2<f32>,
};

fn diceSurface(localPos: vec3<f32>) -> DiceSurfaceSample {
  let ax = abs(localPos.x);
  let ay = abs(localPos.y);
  let az = abs(localPos.z);
  var faceIndex = 1;
  var uv = vec2<f32>(0.0, 0.0);
  if (az >= ax && az >= ay) {
    let denom = max(az, 1e-5);
    uv = vec2<f32>(localPos.x / denom, localPos.y / denom);
    faceIndex = select(6, 1, localPos.z >= 0.0);
  } else if (ay >= ax && ay >= az) {
    let denom = max(ay, 1e-5);
    uv = vec2<f32>(localPos.x / denom, localPos.z / denom);
    faceIndex = select(5, 2, localPos.y >= 0.0);
  } else {
    let denom = max(ax, 1e-5);
    uv = vec2<f32>(localPos.y / denom, localPos.z / denom);
    faceIndex = select(4, 3, localPos.x >= 0.0);
  }
  return DiceSurfaceSample(faceIndex, uv);
}

fn diceValue(localPos: vec3<f32>) -> f32 {
  let surface = diceSurface(localPos);
  let pipMask = diceFaceMask(surface.faceIndex, surface.uv);
  let uvPerPx = uvUnitsPerPixel(surface.uv);
  let graphMask = diceGraphMask(surface.faceIndex, surface.uv, max(0.0, sc.texture_params.w), uvPerPx);
  return max(pipMask, graphMask);
}

fn rotX(a: f32) -> mat3x3<f32> {
  let c = cos(a);
  let s = sin(a);
  return mat3x3<f32>(
    vec3<f32>(1.0, 0.0, 0.0),
    vec3<f32>(0.0, c, s),
    vec3<f32>(0.0, -s, c)
  );
}

fn rotY(a: f32) -> mat3x3<f32> {
  let c = cos(a);
  let s = sin(a);
  return mat3x3<f32>(
    vec3<f32>(c, 0.0, -s),
    vec3<f32>(0.0, 1.0, 0.0),
    vec3<f32>(s, 0.0, c)
  );
}

fn rotZ(a: f32) -> mat3x3<f32> {
  let c = cos(a);
  let s = sin(a);
  return mat3x3<f32>(
    vec3<f32>(c, s, 0.0),
    vec3<f32>(-s, c, 0.0),
    vec3<f32>(0.0, 0.0, 1.0)
  );
}

fn rotateEuler(v: vec3<f32>, angles: vec3<f32>) -> vec3<f32> {
  return rotZ(angles.z) * (rotY(angles.y) * (rotX(angles.x) * v));
}

fn rotateEulerInv(v: vec3<f32>, angles: vec3<f32>) -> vec3<f32> {
  return rotX(-angles.x) * (rotY(-angles.y) * (rotZ(-angles.z) * v));
}

fn rayBoxHit(ro: vec3<f32>, rd: vec3<f32>, halfExtent: f32) -> vec2<f32> {
  let inv = sign(rd) / max(abs(rd), vec3<f32>(1e-5, 1e-5, 1e-5));
  let t0 = ((vec3<f32>(-halfExtent, -halfExtent, -halfExtent) - ro) * inv);
  let t1 = ((vec3<f32>( halfExtent,  halfExtent,  halfExtent) - ro) * inv);
  let tsmaller = min(t0, t1);
  let tbigger = max(t0, t1);
  let tNear = max(max(tsmaller.x, tsmaller.y), tsmaller.z);
  let tFar = min(min(tbigger.x, tbigger.y), tbigger.z);
  return vec2<f32>(tNear, tFar);
}

fn cubeHitNormal(p: vec3<f32>) -> vec3<f32> {
  let ap = abs(p);
  if (ap.x >= ap.y && ap.x >= ap.z) {
    return vec3<f32>(sign(p.x), 0.0, 0.0);
  }
  if (ap.y >= ap.x && ap.y >= ap.z) {
    return vec3<f32>(0.0, sign(p.y), 0.0);
  }
  return vec3<f32>(0.0, 0.0, sign(p.z));
}

fn cubeFacePalette(n: vec3<f32>) -> vec3<f32> {
  if (n.x > 0.5) {
    return vec3<f32>(0.94, 0.28, 0.24);
  }
  if (n.x < -0.5) {
    return vec3<f32>(0.95, 0.64, 0.16);
  }
  if (n.y > 0.5) {
    return vec3<f32>(0.18, 0.84, 0.28);
  }
  if (n.y < -0.5) {
    return vec3<f32>(0.10, 0.78, 0.78);
  }
  if (n.z > 0.5) {
    return vec3<f32>(0.18, 0.46, 0.96);
  }
  return vec3<f32>(0.80, 0.26, 0.96);
}

fn axisRotate(v: vec3<f32>, axis: vec3<f32>, angle: f32) -> vec3<f32> {
  let n = normalize(axis);
  let c = cos(angle);
  let s = sin(angle);
  return (v * c) + (cross(n, v) * s) + (n * dot(n, v) * (1.0 - c));
}

fn axisRotateInv(v: vec3<f32>, axis: vec3<f32>, angle: f32) -> vec3<f32> {
  return axisRotate(v, axis, -angle);
}

fn screenCubeDemoColor(base: vec3<f32>, localPos: vec3<f32>) -> vec3<f32> {
  let surface = diceSurface(localPos);
  let faceUv = surface.uv / max(sc.texture_params.yz, vec2<f32>(1e-4, 1e-4));
  let maxUv = max(abs(faceUv.x), abs(faceUv.y));
  let bgAlpha = clamp(sc.texture_color_a.a, 0.0, 1.0);
  let frameAlpha = clamp(sc.texture_color_b.a, 0.0, 1.0);
  let frameTint = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, smoothstep(0.70, 0.92, maxUv) * 0.55);
  let contentBg = mix(base, frameTint, clamp(bgAlpha + frameAlpha, 0.0, 1.0));
  if (maxUv > 0.98) {
    return mix(base, sc.texture_color_b.rgb, frameAlpha);
  }
  let viewerDir = normalize(sc.cam_pos);
  let ro = viewerDir * 2.55;
  let fwd = normalize(-ro);
  var upSeed = vec3<f32>(0.0, 0.0, 1.0);
  if (abs(dot(fwd, upSeed)) > 0.97) {
    upSeed = vec3<f32>(0.0, 1.0, 0.0);
  }
  let right = normalize(cross(fwd, upSeed));
  let up = normalize(cross(right, fwd));
  let rayDir = normalize(fwd + (faceUv.x * right) + (faceUv.y * up));
  let cubeHalf = max(0.12, sc.texture_params.w * 0.5);
  let spinAxis = normalize(sc.texture_extra.xyz);
  let spinAngle = sc.texture_extra.w;
  let localOrigin = axisRotateInv(ro, spinAxis, spinAngle);
  let localDir = normalize(axisRotateInv(rayDir, spinAxis, spinAngle));
  let hit = rayBoxHit(localOrigin, localDir, cubeHalf);
  let tNear = hit.x;
  let tFar = hit.y;
  if (tFar <= max(tNear, 0.0)) {
    return contentBg;
  }
  let tHit = select(tFar, tNear, tNear > 0.0);
  let p = localOrigin + (localDir * tHit);
  let nLocal = cubeHitNormal(p);
  let nWorld = normalize(axisRotate(nLocal, spinAxis, spinAngle));
  let faceColor = cubeFacePalette(nLocal);
  let lightDir = normalize(vec3<f32>(0.52, -0.18, 1.05));
  let viewDir = normalize(-rayDir);
  let diffuse = 0.55 + (0.45 * max(dot(nWorld, lightDir), 0.0));
  let halfDir = normalize(lightDir + viewDir);
  let spec = pow(max(dot(nWorld, halfDir), 0.0), 28.0);
  var cubeColor = faceColor * diffuse;
  cubeColor = cubeColor + (vec3<f32>(1.0, 1.0, 1.0) * (0.26 * spec));
  let edgeCoord = select(abs(p.yz), select(abs(p.xz), abs(p.xy), abs(nLocal.z) > 0.5), abs(nLocal.x) > 0.5);
  let edgeMetric = max(edgeCoord.x, edgeCoord.y);
  let edgeMask = smoothstep(cubeHalf * 0.76, cubeHalf * 0.98, edgeMetric);
  cubeColor = mix(cubeColor, sc.texture_color_b.rgb, edgeMask * 0.35);
  return mix(contentBg, cubeColor, 0.98);
}

fn facePatternColor(kindCode: i32, pLocal: vec3<f32>, halfExtent: f32, baseA: vec3<f32>, baseB: vec3<f32>) -> vec3<f32> {
  let scaled = pLocal / max(halfExtent, 1e-5);
  let surface = diceSurface(scaled);
  if (kindCode == 1) {
    let uv = (surface.uv + vec2<f32>(1.0, 1.0)) * 2.2;
    let mask = checkerValue(uv);
    return mix(baseA, baseB, clamp(mask, 0.0, 1.0));
  }
  if (kindCode == 2) {
    let uv = (surface.uv + vec2<f32>(1.0, 0.0)) * 2.7;
    let mask = stripesValue(uv);
    return mix(baseA, baseB, clamp(mask, 0.0, 1.0));
  }
  if (kindCode == 3) {
    let pipMask = diceFaceMask(surface.faceIndex, surface.uv);
    return mix(baseA, baseB, clamp(pipMask, 0.0, 1.0));
  }
  return cubeFacePalette(cubeHitNormal(pLocal));
}

struct DemoHit {
  t: f32,
  color: vec3<f32>,
  hit: f32,
};

fn demoCubeHit(
  ro: vec3<f32>,
  rd: vec3<f32>,
  center: vec3<f32>,
  halfExtent: f32,
  kindCode: i32,
  baseA: vec3<f32>,
  baseB: vec3<f32>,
) -> DemoHit {
  let localRo = ro - center;
  let hit = rayBoxHit(localRo, rd, halfExtent);
  let tNear = hit.x;
  let tFar = hit.y;
  if (tFar <= max(tNear, 0.0)) {
    return DemoHit(1e9, vec3<f32>(0.0, 0.0, 0.0), 0.0);
  }
  let tHit = select(tFar, tNear, tNear > 0.0);
  let pLocal = localRo + (rd * tHit);
  let nLocal = cubeHitNormal(pLocal);
  let faceColor = facePatternColor(kindCode, pLocal, halfExtent, baseA, baseB);
  let lightDir = normalize(vec3<f32>(0.42, -0.24, 1.06));
  let viewDir = normalize(-rd);
  let diffuse = 0.50 + (0.50 * max(dot(nLocal, lightDir), 0.0));
  let halfDir = normalize(lightDir + viewDir);
  let spec = pow(max(dot(nLocal, halfDir), 0.0), 26.0);
  var cubeColor = faceColor * diffuse;
  cubeColor = cubeColor + (vec3<f32>(1.0, 1.0, 1.0) * (0.22 * spec));
  let edgeCoord = select(abs(pLocal.yz), select(abs(pLocal.xz), abs(pLocal.xy), abs(nLocal.z) > 0.5), abs(nLocal.x) > 0.5);
  let edgeMetric = max(edgeCoord.x, edgeCoord.y);
  let edgeMask = smoothstep(halfExtent * 0.76, halfExtent * 0.98, edgeMetric);
  cubeColor = mix(cubeColor, vec3<f32>(0.06, 0.06, 0.08), edgeMask * 0.28);
  return DemoHit(tHit, cubeColor, 1.0);
}

fn rayTriangleHit(ro: vec3<f32>, rd: vec3<f32>, a: vec3<f32>, b: vec3<f32>, c: vec3<f32>) -> f32 {
  let eps = 1e-5;
  let ab = b - a;
  let ac = c - a;
  let p = cross(rd, ac);
  let det = dot(ab, p);
  if (abs(det) < eps) {
    return -1.0;
  }
  let invDet = 1.0 / det;
  let tvec = ro - a;
  let u = dot(tvec, p) * invDet;
  if (u < 0.0 || u > 1.0) {
    return -1.0;
  }
  let q = cross(tvec, ab);
  let v = dot(rd, q) * invDet;
  if (v < 0.0 || (u + v) > 1.0) {
    return -1.0;
  }
  let t = dot(ac, q) * invDet;
  if (t <= eps) {
    return -1.0;
  }
  return t;
}

fn litSurfaceTriangleColor(baseColor: vec3<f32>, hitPos: vec3<f32>, a: vec3<f32>, b: vec3<f32>, c: vec3<f32>, rd: vec3<f32>) -> vec3<f32> {
  let triNormal = normalize(cross(b - a, c - a));
  let facingNormal = select(-triNormal, triNormal, dot(triNormal, -rd) >= 0.0);
  let viewDir = normalize(-rd);
  var diffuse = vec3<f32>(0.0, 0.0, 0.0);
  var specular = vec3<f32>(0.0, 0.0, 0.0);
  if (sc.light_count > 0u) {
    let toLight0 = sc.light0_pos - hitPos;
    let dist0 = max(length(toLight0), 1e-6);
    let L0 = toLight0 / dist0;
    let atten0 = lightAttenuation(dist0, sc.light0_dir_intensity.w, sc.light0_spot_params.z);
    let spot0 = select(
      spotlightFactor(sc.light0_dir_intensity.xyz, -L0, sc.light0_spot_params.x, sc.light0_spot_params.y, sc.light0_spot_params.w),
      1.0,
      sc.light0_spot_params.w >= 1.5
    );
    let proj0 = projectedApertureFactor0(hitPos, sc.light0_pos, sc.light0_spot_params.w);
    let diff0 = max(dot(facingNormal, L0), 0.0);
    diffuse += (atten0 * spot0 * proj0 * diff0) * sc.light0_color.rgb * baseColor;
    if (diff0 > 0.0 && sc.light0_spot_params.w < 1.5) {
      let half0 = normalize(L0 + viewDir);
      let spec0 = pow(max(dot(facingNormal, half0), 0.0), 28.0);
      specular += (atten0 * spot0 * proj0 * spec0) * sc.light0_color.rgb * 0.22;
    }
  }
  if (sc.light_count > 1u) {
    let toLight1 = sc.light1_pos - hitPos;
    let dist1 = max(length(toLight1), 1e-6);
    let L1 = toLight1 / dist1;
    let atten1 = lightAttenuation(dist1, sc.light1_dir_intensity.w, sc.light1_spot_params.z);
    let spot1 = select(
      spotlightFactor(sc.light1_dir_intensity.xyz, -L1, sc.light1_spot_params.x, sc.light1_spot_params.y, sc.light1_spot_params.w),
      1.0,
      sc.light1_spot_params.w >= 1.5
    );
    let proj1 = projectedApertureFactor1(hitPos, sc.light1_pos, sc.light1_spot_params.w);
    let diff1 = max(dot(facingNormal, L1), 0.0);
    diffuse += (atten1 * spot1 * proj1 * diff1) * sc.light1_color.rgb * baseColor;
    if (diff1 > 0.0 && sc.light1_spot_params.w < 1.5) {
      let half1 = normalize(L1 + viewDir);
      let spec1 = pow(max(dot(facingNormal, half1), 0.0), 28.0);
      specular += (atten1 * spot1 * proj1 * spec1) * sc.light1_color.rgb * 0.22;
    }
  }
  if (sc.light_count == 0u && sc.material_detail.w < 0.0) {
    return baseColor;
  }
  let ambient = baseColor * select(0.20, sc.material_detail.w, sc.material_detail.w >= 0.0);
  return ambient + diffuse + specular;
}

fn surfaceWorldSceneColor(base: vec3<f32>, localPos: vec3<f32>, worldPos: vec3<f32>, hostNormal: vec3<f32>, surfaceProjPos: vec4<f32>, allowDemoFallback: bool) -> vec3<f32> {
  let localPlaneU = vec2<f32>(
    dot(localPos, sc.surface_cam_forward_count.xyz),
    dot(localPos, sc.surface_cam_up_pad.xyz)
  );
  let surfaceSpan = max(sc.texture_extra.zw, vec2<f32>(1e-4, 1e-4));
  let surfaceUv = vec2<f32>(
    (localPlaneU.x - sc.texture_extra.x) / surfaceSpan.x,
    (localPlaneU.y - sc.texture_extra.y) / surfaceSpan.y
  );
  let faceUv = vec2<f32>((surfaceUv.x * 2.0) - 1.0, (surfaceUv.y * 2.0) - 1.0);
  let maxUv = max(abs(faceUv.x), abs(faceUv.y));
  let bgAlpha = clamp(sc.texture_color_a.a, 0.0, 1.0);
  let frameAlpha = clamp(sc.texture_color_b.a, 0.0, 1.0);
  let frameTint = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, smoothstep(0.70, 0.92, maxUv) * 0.55);
  let contentBg = mix(base, frameTint, clamp(bgAlpha + frameAlpha, 0.0, 1.0));
  if (maxUv > 0.995) {
    return mix(base, sc.texture_color_b.rgb, frameAlpha);
  }
  let screenFlags = i32(sc.texture_params.w + 0.5);
  var uv = vec2<f32>(
    clamp(surfaceUv.x, 0.0, 1.0),
    clamp(surfaceUv.y, 0.0, 1.0)
  );
  if ((screenFlags & 2) != 0) {
    uv.x = 1.0 - uv.x;
  }
  if ((screenFlags & 4) != 0) {
    uv.y = 1.0 - uv.y;
  }
  let sampleColor = textureSampleLevel(surfaceTex, surfaceSampler, uv, 0.0);
  let sampleAlpha = clamp(sampleColor.a, 0.0, 1.0);
  if (sc.texture_params.x > 3.5) {
    let reflectivity = clamp(sc.surface_cam_forward_count.w, 0.0, 1.0);
    let reflectedLayer = mix(contentBg, sampleColor.rgb, sampleAlpha);
    return mix(contentBg, reflectedLayer, reflectivity);
  }
  return mix(contentBg, sampleColor.rgb, sampleAlpha);
}

fn hash21(p: vec2<f32>) -> f32 {
  let q = fract(vec2<f32>(
    dot(p, vec2<f32>(127.1, 311.7)),
    dot(p, vec2<f32>(269.5, 183.3))
  ));
  return fract(sin(q.x + q.y) * 43758.5453);
}

fn valueNoise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - (2.0 * f));
  let a = hash21(i + vec2<f32>(0.0, 0.0));
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn grassFbm(p: vec2<f32>) -> f32 {
  var sum = 0.0;
  var amp = 0.5;
  var freq = 1.0;
  for (var i: i32 = 0; i < 4; i = i + 1) {
    sum += amp * valueNoise2(p * freq);
    freq *= 2.03;
    amp *= 0.52;
  }
  return clamp(sum / 0.968, 0.0, 1.0);
}

fn rotate2(p: vec2<f32>, a: f32) -> vec2<f32> {
  let c = cos(a);
  let s = sin(a);
  return vec2<f32>((c * p.x) - (s * p.y), (s * p.x) + (c * p.y));
}

fn grassFiberCell(p: vec2<f32>, bladeLength: f32, clumpDensity: f32, seed: f32) -> f32 {
  let density = max(clumpDensity, 0.25);
  let lengthScale = max(bladeLength, 0.20);
  let q = p * (5.25 * density);
  let cell = floor(q);
  let f = fract(q);
  let rnd = vec2<f32>(
    hash21(cell + vec2<f32>(11.7 + seed, 3.1)),
    hash21(cell + vec2<f32>(5.3, 19.9 + seed))
  );
  let center = mix(vec2<f32>(0.18, 0.18), vec2<f32>(0.82, 0.82), rnd);
  let angle = (hash21(cell + vec2<f32>(23.4 + seed, 91.7)) - 0.5) * 2.25;
  let rel = rotate2(f - center, angle);
  let halfLen = (0.15 + (0.24 * hash21(cell + vec2<f32>(43.1, 7.4 + seed)))) * lengthScale;
  let width = 0.030 + (0.035 * hash21(cell + vec2<f32>(2.8 + seed, 67.2)));
  let along = abs(rel.y);
  let across = abs(rel.x);
  let tapered = 1.0 - smoothstep(halfLen * 0.32, halfLen, along);
  let edge = 1.0 - smoothstep(width * 0.35, width, across);
  let broken = smoothstep(0.16, 0.84, valueNoise2((p * 2.15 * density) + vec2<f32>(seed, -seed * 0.37)));
  return pow(clamp(tapered * edge * broken, 0.0, 1.0), 0.82);
}

fn grassBladeRidge(p: vec2<f32>, bladeLength: f32, clumpDensity: f32) -> f32 {
  let a = grassFiberCell(p, bladeLength, clumpDensity, 0.0);
  let b = grassFiberCell(p + vec2<f32>(0.17, -0.11), bladeLength * 0.82, clumpDensity * 1.24, 17.0);
  return clamp(max(a, b * 0.72), 0.0, 1.0);
}

fn grassStrandField(p: vec2<f32>, bladeLength: f32, clumpDensity: f32) -> f32 {
  let density = max(clumpDensity, 0.25);
  let warpA = (valueNoise2((p * 0.83 * density) + vec2<f32>(13.0, -7.0)) - 0.5) * 0.34;
  let warpB = (valueNoise2((p * 1.37 * density) + vec2<f32>(-5.0, 19.0)) - 0.5) * 0.21;
  let q = p + vec2<f32>(warpA + warpB, (warpA * -0.37) + (warpB * 0.59));
  let a = grassFiberCell(q * 2.35, bladeLength * 0.72, density * 2.30, 101.0);
  let b = grassFiberCell(rotate2(q * 2.90 + vec2<f32>(0.19, -0.31), 0.91), bladeLength * 0.55, density * 2.85, 211.0);
  let clump = smoothstep(0.16, 0.84, valueNoise2((p * 1.72 * density) + vec2<f32>(4.0, -9.0)));
  return pow(clamp(max(a, b * 0.82) * clump, 0.0, 1.0), 0.86);
}

fn grassValue(p: vec2<f32>, bladeLength: f32, clumpDensity: f32) -> f32 {
  let density = max(clumpDensity, 0.25);
  let broad = valueNoise2((p * 0.28 * density) + vec2<f32>(2.0, -1.0));
  let clump = valueNoise2((p * 0.95 * density) + vec2<f32>(3.7, -1.9));
  let fine = valueNoise2((p * 3.10 * density) + vec2<f32>(-6.1, 4.4));
  let strands = grassStrandField(p, bladeLength, density);
  let heightDistribution = smoothstep(0.20, 0.86, (0.58 * clump) + (0.42 * fine));
  return clamp((0.36 * broad) + (0.32 * clump) + (0.20 * fine) + (0.12 * strands * heightDistribution), 0.0, 1.0);
}

fn grassMicroShadow(p: vec2<f32>, bladeLength: f32, clumpDensity: f32) -> f32 {
  let density = max(clumpDensity, 0.25);
  let rootPocket = 1.0 - valueNoise2((p * 0.82 * density) + vec2<f32>(-2.4, 4.1));
  return clamp(smoothstep(0.30, 0.82, rootPocket), 0.0, 1.0);
}

fn grassHeight(p: vec2<f32>, bladeLength: f32, clumpDensity: f32) -> f32 {
  let density = max(clumpDensity, 0.25);
  let clump = valueNoise2((p * 0.88 * density) + vec2<f32>(4.0, -2.0));
  let tuft = valueNoise2((p * 2.60 * density) + vec2<f32>(-8.0, 5.0));
  return clamp((0.56 * clump) + (0.44 * tuft), 0.0, 1.0);
}

fn grassPerturbedNormal(localPos: vec3<f32>, normal: vec3<f32>, bladeLength: f32, clumpDensity: f32, strength: f32) -> vec3<f32> {
  let N = normalize(normal);
  let scale = max(sc.texture_params.yz, vec2<f32>(1e-4, 1e-4));
  let p = localPos.xy * scale;
  let e = 0.065;
  let h0 = grassHeight(p, bladeLength, clumpDensity);
  let hx = grassHeight(p + vec2<f32>(e, 0.0), bladeLength, clumpDensity) - h0;
  let hy = grassHeight(p + vec2<f32>(0.0, e), bladeLength, clumpDensity) - h0;
  var tangent = normalize(cross(vec3<f32>(0.0, 0.0, 1.0), N));
  if (length(tangent) < 1e-4) {
    tangent = vec3<f32>(1.0, 0.0, 0.0);
  }
  let bitangent = normalize(cross(N, tangent));
  return normalize(N - ((tangent * hx) + (bitangent * hy)) * strength);
}

fn texturePatternValue(kindCode: f32, p: vec2<f32>) -> f32 {
  if (kindCode < 1.5) {
    return checkerValue(p);
  }
  if (kindCode > 3.1 && kindCode < 3.4) {
    return grassValue(p, 1.0, 1.0);
  }
  return stripesValue(p);
}

fn proceduralTexture(base: vec3<f32>, localPos: vec3<f32>, worldPos: vec3<f32>, normal: vec3<f32>, surfaceProjPos: vec4<f32>, materialFootprint: f32) -> vec3<f32> {
  let kindCode = sc.texture_params.x;
  if (kindCode == 2.5) {
    let p = localPos - sc.texture_extra.xyz;
    var plane = vec2f(dot(p,sc.surface_cam_forward_count.xyz),dot(p,sc.surface_cam_up_pad.xyz));
    if (sc.texture_extra.w > 0.0) {
      plane = vec2f(atan2(p.x,-p.y)*sc.texture_extra.w,p.z);
    }
    let uv = vec2f(0.5) + plane*vec2f(1,-1)/sc.texture_params.yz;
    if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { return base; }
    let pixel = materialFootprint / max(sc.texture_params.y, sc.texture_params.z);
    let texels = pixel * f32(textureDimensions(surfaceTex).x) / sc.texture_params.y;
    let coverage = textureSampleLevel(surfaceTex,surfaceSampler,uv,log2(max(1.0,texels))-0.4).a;
    return mix(base,sc.texture_color_a.rgb,coverage*sc.texture_color_a.a);
  }
  if (kindCode < 0.5) {
    return base;
  }
  if (kindCode > 3.5) {
    return surfaceWorldSceneColor(base, localPos, worldPos, normal, surfaceProjPos, true);
  }
  if (kindCode > 3.1 && kindCode < 3.4) {
    let scale = max(sc.texture_params.yz, vec2<f32>(1e-4, 1e-4));
    let roughness = clamp(sc.texture_extra.x, 0.0, 1.0);
    let bladeLength = max(sc.texture_extra.y, 0.20);
    let clumpDensity = max(sc.texture_extra.z, 0.25);
    let microShadowStrength = clamp(sc.texture_extra.w, 0.0, 1.0);
    let n = abs(normalize(normal));
    let p = select(
      select(vec2<f32>(localPos.y * scale.x, localPos.z * scale.y), vec2<f32>(localPos.x * scale.x, localPos.z * scale.y), n.y > n.x),
      vec2<f32>(localPos.x * scale.x, localPos.y * scale.y),
      n.z > max(n.x, n.y)
    );
    let fineDetail = 1.0 - smoothstep(0.030, 0.300, materialFootprint);
    let midDetail = 1.0 - smoothstep(0.160, 0.900, materialFootprint);
    let strandField = grassStrandField(p, bladeLength, clumpDensity);
    let broad = valueNoise2((p * 0.28 * clumpDensity) + vec2<f32>(2.0, -1.0));
    let clump = valueNoise2((p * 0.95 * clumpDensity) + vec2<f32>(3.7, -1.9));
    let fine = valueNoise2((p * 3.10 * clumpDensity) + vec2<f32>(-6.1, 4.4));
    let grassMask = clamp((0.38 * broad) + (0.34 * clump) + (0.18 * fine) + (0.10 * strandField), 0.0, 1.0);
    let bladeRidge = grassBladeRidge(p * 1.08, bladeLength * 1.42, clumpDensity * 1.16) * (0.34 + (0.46 * fineDetail) + (0.20 * midDetail));
    let strandMask = strandField * fineDetail;
    let strandShadowMask = strandField * (0.42 + (0.58 * fineDetail));
    let midBladeMass = strandField * midDetail * 0.72;
    let microShadow = grassMicroShadow(p, bladeLength, clumpDensity);
    let tipTint = sc.texture_color_b.rgb;
    let rootTint = sc.texture_color_a.rgb;
    let rootNoise = valueNoise2((worldPos.xy * scale.x * 0.15) + vec2<f32>(1.7, -3.1));
    let meadowNoise = valueNoise2((worldPos.xy * scale.x * 0.055) + vec2<f32>(-4.0, 11.0));
    let strawNoise = smoothstep(0.79, 0.99, valueNoise2((worldPos.xy * scale.x * 0.11) + vec2<f32>(9.2, 2.6)));
    let coolTint = rootTint * vec3<f32>(0.82, 1.02, 0.82);
    let litTint = tipTint * vec3<f32>(1.14, 1.08, 0.84);
    let bladeSunTint = tipTint * vec3<f32>(1.24, 1.16, 0.72);
    let strawTint = vec3<f32>(0.58, 0.55, 0.20);
    var texGrass = mix(coolTint, litTint, clamp(0.14 + (grassMask * 0.43) + (bladeRidge * 0.19) + (midBladeMass * 0.16) + (rootNoise * 0.10) + (meadowNoise * 0.08), 0.0, 1.0));
    texGrass = mix(texGrass, bladeSunTint, smoothstep(0.54, 0.92, max(grassMask, bladeRidge)) * 0.20);
    let strandHighlight = smoothstep(0.08, 0.62, strandMask);
    let strandShade = smoothstep(0.10, 0.70, strandShadowMask);
    texGrass = texGrass + (bladeSunTint * (strandHighlight * 0.025 + bladeRidge * 0.018));
    texGrass = texGrass * (1.0 - ((strandShade * 0.034) + (bladeRidge * microShadowStrength * 0.048) + (midBladeMass * microShadowStrength * 0.030)));
    texGrass = mix(texGrass, strawTint, strawNoise * 0.032);
    let roughDiffuseLift = 0.026 * roughness;
    let bladeShadow = 1.0 - (microShadowStrength * mix(0.04, 0.20, microShadow) * (0.45 + (0.55 * fineDetail)));
    let strandGroove = 1.0 - (0.012 * strandShade * (1.0 - smoothstep(0.82, 1.0, grassMask)));
    let tuftCover = smoothstep(0.18, 0.78, grassHeight(worldPos.xy * scale.x, bladeLength, clumpDensity));
    let rootOcclusion = 1.0 - (0.16 * tuftCover * microShadowStrength);
    texGrass = (texGrass * bladeShadow * strandGroove * rootOcclusion) + vec3<f32>(roughDiffuseLift);
    return clamp(texGrass, vec3<f32>(0.0), vec3<f32>(1.0)) * base;
  }
  if (kindCode > 2.5) {
    let pipMask = diceValue(localPos);
    let texDice = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, clamp(pipMask, 0.0, 1.0));
    return texDice * base;
  }
  let scale = max(sc.texture_params.yz, vec2<f32>(1e-4, 1e-4));
  let weightsRaw = pow(abs(normalize(normal)), vec3<f32>(6.0, 6.0, 6.0));
  let weightSum = max(weightsRaw.x + weightsRaw.y + weightsRaw.z, 1e-6);
  let weights = weightsRaw / weightSum;
  let px = vec2<f32>(localPos.y * scale.x, localPos.z * scale.y);
  let py = vec2<f32>(localPos.x * scale.x, localPos.z * scale.y);
  let pz = vec2<f32>(localPos.x * scale.x, localPos.y * scale.y);
  let mask =
    (weights.x * texturePatternValue(kindCode, px)) +
    (weights.y * texturePatternValue(kindCode, py)) +
    (weights.z * texturePatternValue(kindCode, pz));
  let tex = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, clamp(mask, 0.0, 1.0));
  return tex * base;
}

fn shadeLitBaseScaled(base: vec3<f32>, alpha: f32, worldPos: vec3<f32>, inputNormal: vec3<f32>, backfaceSpecularOff: bool, specularScale: f32) -> vec4f {
  let a = alpha * sc.alpha_mul;
  let V = normalize(sc.cam_pos - worldPos);
  var N = normalize(inputNormal);
  let facing = dot(N, V);
  let defaultSurfaceKey = (sc.receive_shadow & 4u) != 0u;
  if (defaultSurfaceKey && facing < 0.0) {
    N = -N;
  }
  var diffuse = vec3f(0.0, 0.0, 0.0);
  var specular = vec3f(0.0, 0.0, 0.0);
  if (sc.light_count > 0u) {
    var vis0 = 1.0;
    if ((sc.receive_shadow & 1u) != 0u && !(sc.light0_spot_params.w >= 1.5)) {
      let stable = shadowMapVisibility0(worldPos, N);
      let contact = planarContactVisibility0(worldPos, sc.light0_pos);
      vis0 = readableShadowVisibility(min(stable, contact));
    }
    let toLight0 = sc.light0_pos - worldPos;
    let dist0 = max(length(toLight0), 1e-6);
    let L0 = toLight0 / dist0;
    let lc0 = sc.light0_color.rgb;
    let atten0 = lightAttenuation(dist0, sc.light0_dir_intensity.w, sc.light0_spot_params.z);
    let spot0 = select(
      spotlightFactor(sc.light0_dir_intensity.xyz, -L0, sc.light0_spot_params.x, sc.light0_spot_params.y, sc.light0_spot_params.w),
      1.0,
      sc.light0_spot_params.w >= 1.5
    );
    let proj0 = projectedApertureFactor0(worldPos, sc.light0_pos, sc.light0_spot_params.w);
    let litScale0 = vis0 * atten0 * spot0 * proj0;
    let cosLight0 = dot(N, L0);
    let diff0 = select(max(cosLight0, 0.0), abs(cosLight0), defaultSurfaceKey);
    diffuse += (litScale0 * diff0) * lc0 * base;
    if (sc.light0_spot_params.w < 1.5) {
      let H0 = normalize(L0 + V);
      let spec0 = pow(max(dot(N, H0), 0.0), materialSpecularExponent(worldPos));
      specular += (litScale0 * spec0) * lc0 * (1.8 * specularScale * a * sc.specular_strength);
    }
  }
  if (sc.light_count > 1u) {
    var vis1 = 1.0;
    if ((sc.receive_shadow & 1u) != 0u && !(sc.light1_spot_params.w >= 1.5)) {
      let stable = shadowMapVisibility1(worldPos, N);
      let contact = planarContactVisibility1(worldPos, sc.light1_pos);
      vis1 = readableShadowVisibility(min(stable, contact));
    }
    let toLight1 = sc.light1_pos - worldPos;
    let dist1 = max(length(toLight1), 1e-6);
    let L1 = toLight1 / dist1;
    let lc1 = sc.light1_color.rgb;
    let atten1 = lightAttenuation(dist1, sc.light1_dir_intensity.w, sc.light1_spot_params.z);
    let spot1 = select(
      spotlightFactor(sc.light1_dir_intensity.xyz, -L1, sc.light1_spot_params.x, sc.light1_spot_params.y, sc.light1_spot_params.w),
      1.0,
      sc.light1_spot_params.w >= 1.5
    );
    let proj1 = projectedApertureFactor1(worldPos, sc.light1_pos, sc.light1_spot_params.w);
    let litScale1 = vis1 * atten1 * spot1 * proj1;
    let diff1 = max(dot(N, L1), 0.0);
    diffuse += (litScale1 * diff1) * lc1 * base;
    if (sc.light1_spot_params.w < 1.5) {
      let H1 = normalize(L1 + V);
      let spec1 = pow(max(dot(N, H1), 0.0), materialSpecularExponent(worldPos));
      specular += (litScale1 * spec1) * lc1 * (1.8 * specularScale * a * sc.specular_strength);
    }
  }
  if (sc.light_count > 2u) {
    var vis2 = 1.0;
    if ((sc.receive_shadow & 1u) != 0u) {
      let stable = shadowMapVisibility2(worldPos, N);
      let contact = planarContactVisibility2(worldPos, sc.light2_pos.xyz);
      vis2 = readableShadowVisibility(min(stable, contact));
    }
    let toLight2 = sc.light2_pos.xyz - worldPos;
    let dist2 = max(length(toLight2), 1e-6);
    let L2 = toLight2 / dist2;
    let lc2 = sc.light2_color.rgb;
    let atten2 = lightAttenuation(dist2, sc.light2_dir_intensity.w, sc.light2_spot_params.z);
    let spot2 = select(
      spotlightFactor(sc.light2_dir_intensity.xyz, -L2, sc.light2_spot_params.x, sc.light2_spot_params.y, sc.light2_spot_params.w),
      1.0,
      sc.light2_spot_params.w >= 1.5
    );
    let proj2 = projectedApertureFactor2(worldPos, sc.light2_pos.xyz, sc.light2_spot_params.w);
    let litScale2 = vis2 * atten2 * spot2 * proj2;
    let diff2 = max(dot(N, L2), 0.0);
    diffuse += (litScale2 * diff2) * lc2 * base;
    if (sc.light2_spot_params.w < 1.5) {
      let H2 = normalize(L2 + V);
      let spec2 = pow(max(dot(N, H2), 0.0), materialSpecularExponent(worldPos));
      specular += (litScale2 * spec2) * lc2 * (1.8 * specularScale * a * sc.specular_strength);
    }
  }
  if (sc.light_count > 3u) {
    var vis3 = 1.0;
    if ((sc.receive_shadow & 1u) != 0u) {
      let stable = shadowMapVisibility3(worldPos, N);
      let contact = planarContactVisibility3(worldPos, sc.light3_pos.xyz);
      vis3 = readableShadowVisibility(min(stable, contact));
    }
    let toLight3 = sc.light3_pos.xyz - worldPos;
    let dist3 = max(length(toLight3), 1e-6);
    let L3 = toLight3 / dist3;
    let lc3 = sc.light3_color.rgb;
    let atten3 = lightAttenuation(dist3, sc.light3_dir_intensity.w, sc.light3_spot_params.z);
    let spot3 = select(
      spotlightFactor(sc.light3_dir_intensity.xyz, -L3, sc.light3_spot_params.x, sc.light3_spot_params.y, sc.light3_spot_params.w),
      1.0,
      sc.light3_spot_params.w >= 1.5
    );
    let proj3 = projectedApertureFactor3(worldPos, sc.light3_pos.xyz, sc.light3_spot_params.w);
    let litScale3 = vis3 * atten3 * spot3 * proj3;
    let diff3 = max(dot(N, L3), 0.0);
    diffuse += (litScale3 * diff3) * lc3 * base;
    if (sc.light3_spot_params.w < 1.5) {
      let H3 = normalize(L3 + V);
      let spec3 = pow(max(dot(N, H3), 0.0), materialSpecularExponent(worldPos));
      specular += (litScale3 * spec3) * lc3 * (1.8 * specularScale * a * sc.specular_strength);
    }
  }
  if (clusteredLightPlan[7u] > 4u) {
    let clustered = clusteredAdditionalDirectLights(base, a, worldPos, N, V, specularScale);
    diffuse += clustered.diffuse;
    specular += clustered.specular;
  }
  if (sc.light_count == 0u && sc.material_detail.w < 0.0) {
    return vec4f(base, a);
  }
  var ambientStrength = 0.10;
  if (sc.texture_params.x > 3.1 && sc.texture_params.x < 3.4) {
    ambientStrength = 0.58;
  }
  ambientStrength = select(ambientStrength, sc.material_detail.w, sc.material_detail.w >= 0.0);
  let ambient = ambientStrength * base;
  if (backfaceSpecularOff && facing < 0.0) { specular = vec3f(0.0); }
  let lit = (ambient + diffuse) * a + specular;
  return vec4f(lit, a);
}

fn shadeLitBase(base: vec3<f32>, alpha: f32, worldPos: vec3<f32>, inputNormal: vec3<f32>, backfaceSpecularOff: bool) -> vec4f {
  if ((sc.receive_shadow & 2u) != 0u) {
    let opacity = alpha * sc.alpha_mul;
    return vec4f((base * (1.0 + sc.material_optics.z) + sc.material_emission.rgb) * opacity, opacity);
  }
  var specularScale = 1.0;
  if (sc.texture_params.x > 3.1 && sc.texture_params.x < 3.4) {
    let roughness = clamp(sc.texture_extra.x, 0.0, 1.0);
    specularScale = 0.34 * (1.0 - roughness) * (1.0 - roughness);
  }
  specularScale *= sc.material_optics.y;
  let shaded = shadeLitBaseScaled(base, alpha, worldPos, inputNormal, backfaceSpecularOff, specularScale);
  return vec4f(shaded.rgb + (base * sc.material_optics.z + sc.material_emission.rgb) * alpha * sc.alpha_mul, shaded.a);
}

fn readableShadowVisibility(visibility: f32) -> f32 {
  let v = clamp(visibility, 0.0, 1.0);
  let fullyLit = smoothstep(0.96, 1.0, v);
  return mix(v * 0.72, v, fullyLit);
}

fn receivedShadowVisibility(worldPos: vec3<f32>, inputNormal: vec3<f32>) -> f32 {
  if ((sc.receive_shadow & 1u) == 0u) {
    return 1.0;
  }
  var visibility = 1.0;
  let N = normalize(inputNormal);
  if (sc.light_count > 0u) {
    let stableVis0 = shadowMapVisibility0(worldPos, N);
    let contactVis0 = planarContactVisibility0(worldPos, sc.light0_pos);
    visibility = min(visibility, min(stableVis0, contactVis0));
  }
  if (sc.light_count > 1u) {
    let stableVis1 = shadowMapVisibility1(worldPos, N);
    let contactVis1 = planarContactVisibility1(worldPos, sc.light1_pos);
    visibility = min(visibility, min(stableVis1, contactVis1));
  }
  if (sc.light_count > 2u) {
    let stableVis2 = shadowMapVisibility2(worldPos, N);
    let contactVis2 = planarContactVisibility2(worldPos, sc.light2_pos.xyz);
    visibility = min(visibility, min(stableVis2, contactVis2));
  }
  if (sc.light_count > 3u) {
    let stableVis3 = shadowMapVisibility3(worldPos, N);
    let contactVis3 = planarContactVisibility3(worldPos, sc.light3_pos.xyz);
    visibility = min(visibility, min(stableVis3, contactVis3));
  }
  return visibility;
}

fn shadeAmbientBase(base: vec3<f32>, alpha: f32) -> vec4f {
  let a = alpha * sc.alpha_mul;
  if (sc.light_count == 0u) {
    return vec4f(base, a);
  }
  return vec4f((0.10 * base) * a, a);
}

fn screenSquareHighlight(localPos: vec3<f32>) -> vec4<f32> {
  let boardSpan = max(sc.texture_params.yz, vec2<f32>(1e-4, 1e-4));
  let boardHalf = boardSpan * 0.5;
  if (abs(localPos.x) > boardHalf.x || abs(localPos.y) > boardHalf.y) {
    return vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }
  let boardUv = vec2<f32>(
    clamp((localPos.x / boardSpan.x) + 0.5, 0.0, 0.9999),
    clamp((localPos.y / boardSpan.y) + 0.5, 0.0, 0.9999)
  );
  let sx = clamp(i32(floor(boardUv.x * 8.0)), 0, 7);
  let sy = clamp(i32(floor(boardUv.y * 8.0)), 0, 7);
  let squareIndex = u32((sy * 8) + sx);
  return sc.square_highlight[squareIndex];
}

fn screenSurfaceFrontMask(inputNormal: vec3<f32>) -> f32 {
  let surfaceCenter = (sc.model * vec4f(0.0, 0.0, 0.0, 1.0)).xyz;
  var rawNormal = (sc.model * vec4f(0.0, 0.0, 1.0, 0.0)).xyz;
  if (length(rawNormal) <= 1e-6) {
    rawNormal = inputNormal;
  }
  let surfaceNormal = normalize(rawNormal);
  let cameraSide = dot(surfaceNormal, sc.cam_pos - surfaceCenter);
  return select(0.0, 1.0, cameraSide > 1e-4);
}

fn screenSurfaceLayer(base: vec3<f32>, baseAlpha: f32, localPos: vec3<f32>, worldPos: vec3<f32>, hostNormal: vec3<f32>, surfaceProjPos: vec4<f32>) -> vec4<f32> {
  let localPlaneU = vec2<f32>(
    dot(localPos, sc.surface_cam_forward_count.xyz),
    dot(localPos, sc.surface_cam_up_pad.xyz)
  );
  let surfaceSpan = max(sc.texture_extra.zw, vec2<f32>(1e-4, 1e-4));
  let surfaceUv = vec2<f32>(
    (localPlaneU.x - sc.texture_extra.x) / surfaceSpan.x,
    (localPlaneU.y - sc.texture_extra.y) / surfaceSpan.y
  );
  let faceUv = vec2<f32>((surfaceUv.x * 2.0) - 1.0, (surfaceUv.y * 2.0) - 1.0);
  let maxUv = max(abs(faceUv.x), abs(faceUv.y));
  let bgAlpha = clamp(sc.texture_color_a.a, 0.0, 1.0);
  let frameAlpha = clamp(sc.texture_color_b.a, 0.0, 1.0);
  let textureScale = sc.texture_params.yz;
  let hasBaseTexture = select(0.0, 1.0, min(textureScale.x, textureScale.y) > 0.0 && max(bgAlpha, frameAlpha) > 0.001);
  let checkerMask = checkerValue(surfaceUv * max(textureScale, vec2<f32>(1.0, 1.0)));
  let frameTint = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, smoothstep(0.70, 0.92, maxUv) * 0.55);
  let surfaceAlpha = clamp(baseAlpha, 0.0, 1.0);
  let packedScreenFlags = max(sc.texture_params.w, 0.0);
  let baseTextureKind = floor(packedScreenFlags / 32.0);
  let screenFlags = i32(packedScreenFlags - (baseTextureKind * 32.0) + 0.5);
  var baseTextureMask = checkerMask;
  if (baseTextureKind > 1.5 && baseTextureKind < 2.5) {
    baseTextureMask = stripesValue(surfaceUv * max(textureScale, vec2<f32>(1.0, 1.0)));
  }
  if (baseTextureKind > 2.5 && baseTextureKind < 3.5) {
    baseTextureMask = diceValue(localPos);
  }
  var fixedTextureLayer = mix(sc.texture_color_a.rgb, sc.texture_color_b.rgb, clamp(baseTextureMask, 0.0, 1.0));
  if (baseTextureKind > 4.5 && baseTextureKind < 5.5) {
    fixedTextureLayer = chessBoardTextureColor(localPos, sc.texture_color_a.rgb, sc.texture_color_b.rgb);
  }
  let highlight = screenSquareHighlight(localPos);
  let highlightedFixedTextureLayer = mix(
    fixedTextureLayer,
    highlight.rgb,
    clamp(highlight.a, 0.0, 1.0)
  );
  let materialBase = mix(base, highlightedFixedTextureLayer, hasBaseTexture);
  let litMaterial = shadeLitBaseScaled(materialBase, max(surfaceAlpha, hasBaseTexture), worldPos, hostNormal, sc.surface_cam_up_pad.w > 0.5, 0.0);
  let baseLayer = litMaterial.rgb;
  if (maxUv > 0.995) {
    return vec4<f32>(mix(litMaterial.rgb, sc.texture_color_b.rgb, frameAlpha * (1.0 - hasBaseTexture)), litMaterial.a);
  }
  var uv = vec2<f32>(
    clamp(surfaceUv.x, 0.0, 1.0),
    clamp(surfaceUv.y, 0.0, 1.0)
  );
  if ((screenFlags & 8) != 0 && abs(surfaceProjPos.w) > 1e-6) {
    let projected = (surfaceProjPos.xy / surfaceProjPos.w) * 0.5 + vec2<f32>(0.5, 0.5);
    uv = vec2<f32>(
      clamp(projected.x, 0.0, 1.0),
      clamp(projected.y, 0.0, 1.0)
    );
  }
  if ((screenFlags & 2) != 0) {
    uv.x = 1.0 - uv.x;
  }
  if ((screenFlags & 4) != 0) {
    uv.y = 1.0 - uv.y;
  }
  let reflectionSample = textureSampleLevel(surfaceTex, surfaceSampler, uv, 0.0);
  let reflectivity = clamp(sc.surface_cam_forward_count.w, 0.0, 1.0);
  let backgroundMix = clamp((bgAlpha + frameAlpha) * (1.0 - hasBaseTexture), 0.0, 1.0);
  let reflectionAlpha = clamp(reflectionSample.a, 0.0, 1.0);
  let backgroundLayer = mix(baseLayer, frameTint, backgroundMix);
  let reflectedLayer = mix(backgroundLayer, reflectionSample.rgb, reflectionAlpha);
  let finalAlpha = max(litMaterial.a, reflectionAlpha * reflectivity);
  let mirrorComposite = mix(backgroundLayer, reflectedLayer, reflectivity);
  let windowTintStrength = select(0.0, clamp(surfaceAlpha * 0.85, 0.0, 0.85), (screenFlags & 16) != 0);
  let tintedComposite = mix(mirrorComposite, base, windowTintStrength);
  return vec4<f32>(tintedComposite, finalAlpha);
}

@vertex
fn vs(v: Vin, @builtin(instance_index) mask:u32) -> Vout {
  var o: Vout;
  o.face_mask = mask;
  let wp = viewPosition(sc.view_clip,(sc.model * vec4f(v.pos, 1.0)).xyz);
  let rawClip = sc.mvp * vec4f(wp, 1.0);
  o.clip      = applyDepthOffset(rawClip);
  o.screen_pos = rawClip;
  o.surface_proj_pos = sc.surface_projector * vec4f(wp, 1.0);
  o.color     = v.color;
  o.world_pos = wp;
  // normal in world space (assumes uniform scale)
  o.normal = normalize((sc.model * vec4f(v.normal, 0.0)).xyz);
  o.local_pos = v.pos;
  return o;
}

@vertex
fn vs_sphere_instance(v: SphereInstVin) -> Vout {
  var o: Vout;
  let radius = v.centerRad.w;
  let wp = viewPosition(sc.view_clip,v.centerRad.xyz) + (radius * v.pos);
  let rawClip = sc.mvp * vec4f(wp, 1.0);
  o.clip = applyDepthOffset(rawClip);
  o.screen_pos = rawClip;
  o.surface_proj_pos = sc.surface_projector * vec4f(wp, 1.0);
  o.color = v.instColor;
  o.world_pos = wp;
  o.normal = normalize((sc.model * vec4f(v.normal, 0.0)).xyz);
  o.local_pos = v.pos;
  return o;
}

@vertex
fn vs_cylinder_instance(v: CylinderInstVin) -> Vout {
  var o: Vout;
  let a = viewPosition(sc.view_clip,v.aRad.xyz);
  let b = viewPosition(sc.view_clip,v.bPad.xyz);
  let radius = v.aRad.w;
  let axis = b - a;
  let dir = normalize(axis);
  var refVec = vec3f(0.0, 1.0, 0.0);
  if (abs(dir.y) >= 0.92) {
    refVec = vec3f(1.0, 0.0, 0.0);
  }
  let u = normalize(cross(dir, refVec));
  let vv = cross(dir, u);
  let center = a + (axis * v.pos.z);
  let radial = (u * v.pos.x) + (vv * v.pos.y);
  let wp = center + (radius * radial);
  let wn = normalize((u * v.normal.x) + (vv * v.normal.y) + (dir * v.normal.z));
  let rawClip = sc.mvp * vec4f(wp, 1.0);
  o.clip = applyDepthOffset(rawClip);
  o.screen_pos = rawClip;
  o.surface_proj_pos = sc.surface_projector * vec4f(wp, 1.0);
  o.color = v.instColor;
  o.world_pos = wp;
  o.normal = normalize((sc.model * vec4f(wn, 0.0)).xyz);
  o.local_pos = vec3<f32>(v.pos.x, v.pos.y, v.pos.z);
  return o;
}

fn isPlanarPlotProjection() -> bool {
  return sc.mvp[2].z == -1.0 && all(sc.mvp[2].xyw == vec3f(0.0)) && sc.mvp[3].w == 1.0;
}

@vertex
fn vs_point_impostor(v: SphereInstVin, @builtin(instance_index) index: u32) -> PointImpostorVOut {
  var o: PointImpostorVOut;
  o.vertex_id = index + 1u;
  let center = viewPosition(sc.view_clip,v.centerRad.xyz);
  let radius = v.centerRad.w;
  let planar = isPlanarPlotProjection();
  let viewDir = select(normalize(sc.cam_pos - center), vec3f(0.0, 0.0, 1.0), planar);
  var refUp = vec3f(0.0, 0.0, 1.0);
  if (abs(dot(viewDir, refUp)) >= 0.92) {
    refUp = vec3f(0.0, 1.0, 0.0);
  }
  let right = normalize(cross(refUp, viewDir));
  let up = normalize(cross(viewDir, right));
  let wp = center + (right * (v.pos.x * radius)) + (up * (v.pos.y * radius));
  let clip = sc.mvp * vec4f(wp, 1.0);
  o.clip = select(clip, applyDepthOffset(clip), planar);
  o.color = v.instColor;
  o.world_pos = wp;
  o.right = right;
  o.up = up;
  o.center = center;
  o.local_uv = v.pos.xy;
  o.radius = radius;
  return o;
}

@vertex
fn vs_line_impostor(v: CylinderInstVin, @builtin(instance_index) index: u32) -> LineImpostorVOut {
  var o: LineImpostorVOut;
  o.edge_id = index + 1u;
  let a = viewPosition(sc.view_clip,v.aRad.xyz);
  let b = viewPosition(sc.view_clip,v.bPad.xyz);
  o.startRadius=vec4f(a,abs(v.aRad.w));
  o.endPoint=b;
  let t = clamp(v.pos.y, 0.0, 1.0);
  let side = v.pos.x;
  let center = a + ((b - a) * t);
  let axisRaw = b - a;
  let axisLen = max(length(axisRaw), 1e-6);
  let axis = axisRaw / axisLen;
  let width = mix(abs(v.aRad.w), abs(v.bPad.w), t);
  let roundStroke = v.aRad.w < 0.0;
  let perspective = length(vec3f(sc.mvp[0].w, sc.mvp[1].w, sc.mvp[2].w)) > 1e-6;
  let planar = isPlanarPlotProjection();
  let viewDir = select(
    select(normalize(sc.cam_pos - center), normalize(sc.depth_params.yzw), roundStroke && !perspective),
    vec3f(0.0, 0.0, 1.0), planar);
  o.cap_scale = 0.0;
  // A coincident pair with both radii tagged is a continuous stroke join.
  if (roundStroke && v.bPad.w < 0.0) {
    let upHint = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), abs(viewDir.z) > 0.95);
    let right = normalize(cross(viewDir, upHint));
    let up = cross(right, viewDir);
    let uv = vec2f(v.pos.x, v.pos.y * 2.0 - 1.0) * 1.5;
    let wp = a + (right * uv.x + up * uv.y) * width;
    o.clip = applyDepthOffset(sc.mvp * vec4f(wp, 1.0));
    o.color = v.instColor;
    o.world_pos = wp;
    o.axis = up;
    o.perp = right;
    o.local_uv = uv;
    o.blade_flag = -2.0;
    return o;
  }
  var perp = cross(viewDir, axis);
  if (length(perp) <= 1e-6) {
    perp = cross(vec3f(0.0, 0.0, 1.0), axis);
    if (length(perp) <= 1e-6) {
      perp = cross(vec3f(0.0, 1.0, 0.0), axis);
    }
  }
  perp = normalize(perp);
  if (roundStroke) {
    let along = normalize(cross(perp, viewDir));
    let projectedLength = max(dot(b - a, along), 1e-6);
    let extent = 1.5 * width;
    let endOffset = select(-extent, extent, t > 0.5);
    let wp = center + perp * (side * extent) + along * endOffset;
    o.clip = applyDepthOffset(sc.mvp * vec4f(wp, 1.0));
    o.color = v.instColor;
    o.world_pos = wp;
    o.axis = axis;
    o.perp = perp;
    o.cap_scale = width / projectedLength;
    o.local_uv = vec2f(side * 1.5, t + endOffset / projectedLength);
    o.blade_flag = -1.0;
    return o;
  }
  let curveSeed = hash21((a.xy * 13.17) + (b.xy * 0.31) + vec2<f32>(a.z, b.z));
  let curveSign = select(-1.0, 1.0, curveSeed > 0.5);
  let curveEnabled = select(0.0, 1.0, v.bPad.w < 0.0);
  let curve = curveEnabled * curveSign * sin(t * 3.14159265) * axisLen * (0.055 + (0.070 * abs(curveSeed - 0.5)));
  let wp = center + (perp * ((side * width) + curve));
  o.clip = applyDepthOffset(sc.mvp * vec4f(wp, 1.0));
  o.color = v.instColor;
  o.world_pos = wp;
  o.axis = axis;
  o.perp = perp;
  o.local_uv = vec2<f32>(side, t);
  o.blade_flag = curveEnabled;
  return o;
}

fn planarCross(a: vec2f, b: vec2f) -> f32 {
  return a.x*b.y - a.y*b.x;
}

fn planarVisibility(source: vec2f, receiver: vec2f) -> f32 {
  let ray = receiver - source;
  var visibility = 1.0;
  for (var index = 0u; index < u32(sc.planar_light.w); index++) {
    let wall = sc.planar_walls[index];
    let edge = wall.zw - wall.xy;
    let det = planarCross(ray, edge);
    if (abs(det) < 1e-8) { continue; }
    let q = wall.xy - source;
    let t = planarCross(q, edge) / det;
    let u = planarCross(q, ray) / det;
    if (t <= 1e-5 || t >= 1.0 - 1e-5) { continue; }
    let bit = 1u << index;
    let openStart = (u32(sc.planar_junctions.x) & bit) == 0u;
    let openEnd = (u32(sc.planar_junctions.y) & bit) == 0u;
    // Keep tolerance only where individual segments share an optical seam.
    if (u < select(-1e-5, 0.0, openStart) || u > select(1.0 + 1e-5, 1.0, openEnd)) { continue; }
    let distance = length(ray);
    let penumbra = max(0.002, 0.09 * sqrt(max(0.0, distance * t * (1.0 - t))));
    let edgeDistance = min(select(1.0, max(0.0,u), openStart),
      select(1.0, max(0.0,1.0-u), openEnd)) * length(edge);
    visibility = min(visibility, 1.0 - smoothstep(0.0, penumbra, edgeDistance));
  }
  return visibility;
}

fn planarIrradiance(at: vec2f) -> f32 {
  let lamp = sc.planar_light.xy;
  let ray = at - lamp;
  var light = planarVisibility(lamp, at) / (1.0 + 1.8 * dot(ray, ray));
  let a = sc.planar_mirror.xy;
  let edge = sc.planar_mirror.zw - a;
  if (length(edge) > 1e-6) {
    let normal = normalize(vec2f(-edge.y, edge.x));
    let sourceSide = dot(lamp - a, normal);
    let receiverSide = dot(at - a, normal);
    if (sourceSide * receiverSide > 0.0) {
      let image = lamp - 2.0 * sourceSide * normal;
      let reflected = at - image;
      let det = planarCross(reflected, edge);
      if (abs(det) > 1e-8) {
        let q = a - image;
        let u = planarCross(q, reflected) / det;
        if (u >= 0.0 && u <= 1.0) {
          let hit = a + u * edge;
          let aperture = smoothstep(0.0, 0.015, min(u, 1.0 - u));
          light += sc.planar_color.w * aperture * smoothstep(0.0, 0.04, abs(receiverSide)) *
            planarVisibility(lamp, hit) * planarVisibility(hit, at) / (1.0 + 1.8 * dot(reflected, reflected));
        }
      }
    }
  }
  return light * sc.planar_light.z;
}

// Screen-space coverage is independent of material, lighting and UVs.
fn faceVisible(mask:u32, position:vec2f) -> bool {
  if (mask==0u) { return true; }
  let p=vec2u(position) % vec2u(8u);
  if (mask==3u) {
    let q=vec2f(p)-vec2f(4);
    return dot(q,q)<=4.0;
  }
  return (p.x+p.y)%8u<2u || (mask==2u && (p.x+8u-p.y)%8u<2u);
}
@fragment
fn fs(i: Vout, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (!faceVisible(i.face_mask,i.clip.xy)) { discard; }
  if (outsideView(sc.view_clip,i.world_pos)) { discard; }
  return shadeSurface(i,front);
}
// MAT030 fieldstone geology from vf-rock-material-gpu.mjs (8309ba2).
struct VfRockMaterialSample {
  geology: f32,
  weathering: f32,
  base_color: vec4<f32>,
  roughness: f32,
  displacement: f32,
  derivative: vec2<f32>,
  tangent_normal: vec3<f32>,
}

// PCG permutation for interactive sampling of the MAT030 mineral fields.
fn vf_rock_corner_uniform(cell: vec2i, counter_prefix: vec2u, key: vec2u) -> f32 {
  let bits = bitcast<vec2u>(cell);
  let seed = bits.x * key.x + bits.y * key.y + counter_prefix.x * 0x85ebca6bu;
  let state = seed * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return f32((word >> 22u) ^ word) * (2.0 / 4294967296.0) - 1.0;
}

fn vf_rock_fade(value: f32) -> f32 {
  return value * value * value * (value * (value * 6.0 - 15.0) + 10.0);
}

fn vf_rock_spatial(
  position: vec2<f32>,
  wavelength: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> f32 {
  let scaled = position / wavelength;
  let cell_floor = floor(scaled);
  let cell = vec2<i32>(cell_floor);
  let fraction = scaled - cell_floor;
  let weight = vec2<f32>(vf_rock_fade(fraction.x), vf_rock_fade(fraction.y));
  let lower = mix(
    vf_rock_corner_uniform(cell, counter_prefix, key),
    vf_rock_corner_uniform(cell + vec2<i32>(1, 0), counter_prefix, key),
    weight.x,
  );
  let upper = mix(
    vf_rock_corner_uniform(cell + vec2<i32>(0, 1), counter_prefix, key),
    vf_rock_corner_uniform(cell + vec2<i32>(1, 1), counter_prefix, key),
    weight.x,
  );
  return mix(lower, upper, weight.y);
}

fn vf_rock_filter_weight(wavelength: f32, footprint: f32) -> f32 {
  if (footprint <= wavelength * 0.5) {
    return 1.0;
  }
  if (footprint >= wavelength) {
    return 0.0;
  }
  let ratio = (wavelength - footprint) / (wavelength * 0.5);
  return ratio * ratio * (3.0 - (2.0 * ratio));
}

fn vf_granite_noise3(
  position: vec3<f32>,
  wavelength: f32,
  salt: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> f32 {
  let xy = vf_rock_spatial(
    position.xy + vec2<f32>(salt, -salt * 0.37), wavelength, counter_prefix, key,
  );
  let yz = vf_rock_spatial(
    position.yz + vec2<f32>(salt * 1.7, salt * 0.61), wavelength, counter_prefix, key,
  );
  let zx = vf_rock_spatial(
    position.zx + vec2<f32>(-salt * 0.83, salt * 1.13), wavelength, counter_prefix, key,
  );
  return (xy + yz + zx) * 0.57735026919;
}

fn vf_granite_crystal2(
  position: vec2<f32>,
  wavelength: f32,
  footprint: f32,
  salt: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> vec2<f32> {
  let scaled = position / wavelength;
  let cell = vec2<i32>(floor(scaled));
  let local = fract(scaled);
  let saltCell = i32(salt * 101.0);
  var best = 1e9;
  var second = 1e9;
  // Average the two grains where a pixel straddles a mineral boundary.
  var runnerUp = vec2i(0);
  var nearest = vec2i(0);
  for (var oy: i32 = -1; oy <= 1; oy += 1) {
    for (var ox: i32 = -1; ox <= 1; ox += 1) {
      let neighbor = cell + vec2<i32>(ox, oy);
      let salted = neighbor + vec2<i32>(saltCell, -saltCell);
      let jitter = vec2<f32>(
        vf_rock_corner_uniform(salted, counter_prefix, key),
        vf_rock_corner_uniform(salted + vec2<i32>(173, -227), counter_prefix, key),
      ) * 0.5 + vec2<f32>(0.5);
      let delta = vec2<f32>(f32(ox), f32(oy)) + jitter - local;
      let distance = dot(delta, delta);
      runnerUp = select(runnerUp, select(salted,nearest,distance < best), distance < second);
      nearest = select(nearest,salted,distance < best);
      second = min(second,max(best,distance));
      best = min(best,distance);
    }
  }
  let value = vf_rock_corner_uniform(nearest + vec2i(317,419), counter_prefix, key);
  let gap = sqrt(second) - sqrt(best);
  let width = max(footprint / wavelength, 0.001);
  let other = vf_rock_corner_uniform(runnerUp + vec2i(317,419), counter_prefix, key);
  let weight = 0.5 + 0.5 * smoothstep(0.0, width, gap);
  let edge = (1.0 - smoothstep(0.005, 0.030 + width, gap)) * (0.03 / (0.03 + width));
  return vec2<f32>(mix(other, value, weight), edge) * vf_rock_filter_weight(wavelength, footprint);
}

fn vf_granite_crystal_cell(
  position: vec3<f32>,
  wavelength: f32,
  footprint: f32,
  salt: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> vec2<f32> {
  let xy = vf_granite_crystal2(
    vec2<f32>(position.x + position.z * 0.37, position.y - position.z * 0.21),
    wavelength, footprint, salt, counter_prefix, key,
  );
  let yz = vf_granite_crystal2(
    vec2<f32>(position.y + position.x * 0.29, position.z - position.x * 0.41),
    wavelength, footprint, salt + 7.9, counter_prefix, key,
  );
  return vec2<f32>((xy.x + yz.x) * 0.70710678118, max(xy.y, yz.y * 0.8));
}

fn vf_granite_granular_height(
  position: vec3<f32>,
  footprint: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> f32 {
  let broadWeight = vf_rock_filter_weight(0.052, footprint);
  let grainWeight = vf_rock_filter_weight(0.025, footprint);
  let fineWeight = vf_rock_filter_weight(0.0125, footprint);
  let broad = vf_granite_noise3(position, 0.052, 2.3, counter_prefix, key);
  let grain = vf_granite_noise3(position, 0.025, 7.1, counter_prefix, key);
  let fine = vf_granite_noise3(position, 0.0125, 13.7, counter_prefix, key);
  let micro = vf_granite_noise3(position, 0.0027, 59.9, counter_prefix, key);
  let pit = pow(max(-fine - 0.38, 0.0), 2.0) * 0.009;
  let microRim = smoothstep(0.02, 0.16, micro) - smoothstep(0.22, 0.38, micro);
  let microBowl = smoothstep(0.20, 0.62, micro);
  let microCrater = micro * 0.00016 + microRim * 0.00038
    - microBowl * microBowl * 0.00090;
  return broadWeight * broad * 0.0035
    + grainWeight * grain * 0.0032
    + fineWeight * (fine * 0.0012 - pit)
    + vf_rock_filter_weight(0.0040, footprint) * microCrater;
}

fn vf_weathered_granite_granular_sample(
  position: vec3<f32>,
  footprint: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> VfRockMaterialSample {
  let broad = vf_granite_noise3(position, 0.31, 1.1, counter_prefix, key);
  let feldsparCell = vf_granite_crystal_cell(
    position, 0.022, footprint, 23.7, counter_prefix, key,
  );
  let quartzCell = vf_granite_crystal_cell(
    position, 0.016, footprint, 31.1, counter_prefix, key,
  );
  let feldspar = smoothstep(
    -0.20, 0.25,
    (vf_granite_noise3(position, 0.038, 23.7, counter_prefix, key) * 0.55
      + feldsparCell.x * 0.45) * vf_rock_filter_weight(0.038, footprint),
  );
  let quartz = smoothstep(
    0.15, 0.48,
    (vf_granite_noise3(position, 0.026, 31.1, counter_prefix, key) * 0.58
      + quartzCell.x * 0.42) * vf_rock_filter_weight(0.026, footprint),
  );
  let mica = smoothstep(
    0.72, 0.94,
    vf_granite_noise3(position, 0.009, 47.3, counter_prefix, key)
      * vf_rock_filter_weight(0.009, footprint),
  );
  var granite = vec3<f32>(0.50, 0.485, 0.47) + broad * vec3<f32>(0.012, 0.011, 0.010);
  granite = mix(granite, vec3<f32>(0.72, 0.595, 0.53), feldspar * 0.62);
  granite = mix(granite, vec3<f32>(0.76, 0.75, 0.72), quartz * 0.66);
  granite = mix(granite, vec3<f32>(0.23, 0.24, 0.25), mica * 0.55);
  let crystalEdge = max(feldsparCell.y, quartzCell.y * 0.82);
  granite = mix(granite, vec3<f32>(0.69, 0.675, 0.65), crystalEdge * 0.075);
  let roughNoise = vf_granite_noise3(position, 0.030, 19.1, counter_prefix, key)
    * vf_rock_filter_weight(0.030, footprint);
  let height = vf_granite_granular_height(position, footprint, counter_prefix, key);
  let mineralRoughness = clamp(
    0.82 + roughNoise * 0.055 + feldspar * 0.025 - quartz * 0.15
      + mica * 0.045 + crystalEdge * 0.035,
    0.64, 0.93,
  );
  return VfRockMaterialSample(
    broad,
    clamp(0.5 + broad * 0.5, 0.0, 1.0),
    vec4<f32>(clamp(granite, vec3<f32>(0.20), vec3<f32>(0.82)), 1.0),
    mineralRoughness,
    clamp(height, -0.04, 0.04),
    vec2<f32>(0.0),
    vec3<f32>(0.0, 0.0, 1.0),
  );
}

fn vf_stone_species_sample(
  sample: VfRockMaterialSample,
  position: vec3<f32>,
  species: u32,
  footprint: f32,
  counter_prefix: vec2<u32>,
  key: vec2<u32>,
) -> VfRockMaterialSample {
  let luminance = dot(sample.base_color.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
  let grain = vf_granite_noise3(position, 0.018, 73.1, counter_prefix, key) * vf_rock_filter_weight(0.018, footprint);
  var color = sample.base_color.rgb;
  var roughness = sample.roughness;
  if (species == 0u) {
    color = mix(vec3<f32>(luminance), color, 0.18) * vec3<f32>(0.98, 1.0, 1.03);
    roughness = clamp(roughness + 0.025, 0.70, 0.94);
  } else if (species == 1u) {
    color = mix(color, vec3<f32>(0.59 + grain * 0.035, 0.34, 0.31), 0.48);
    roughness = clamp(roughness + 0.015, 0.68, 0.93);
  } else if (species == 2u) {
    color = mix(color, vec3<f32>(0.76 + grain * 0.025, 0.75, 0.72), 0.76);
    roughness = clamp(roughness - 0.035, 0.66, 0.90);
  } else if (species == 3u) {
    color = mix(vec3<f32>(0.13, 0.15, 0.16), vec3<f32>(0.27, 0.29, 0.30),
      clamp(0.5 + grain * 0.24, 0.0, 1.0));
    roughness = clamp(0.86 + grain * 0.025, 0.80, 0.94);
  } else if (species == 4u) {
    let band = 0.5 + 0.5 * sin((position.z + position.x * 0.24) * 31.0 + grain * 0.65);
    color = mix(vec3<f32>(0.38, 0.37, 0.35), vec3<f32>(0.59, 0.49, 0.39), band * 0.72);
    color += vec3<f32>(grain * 0.025);
    roughness = clamp(0.78 + (band - 0.5) * 0.08, 0.70, 0.90);
  }
  return VfRockMaterialSample(
    sample.geology,
    sample.weathering,
    vec4<f32>(clamp(color, vec3<f32>(0.07), vec3<f32>(0.84)), sample.base_color.a),
    roughness,
    sample.displacement,
    sample.derivative,
    sample.tangent_normal,
  );
}

fn waterInterface(view:vec3f,n:vec3f,index:f32)->vec4f {
    // Snell's law, with the incident medium chosen by the outward normal.
    let entering=dot(view,n)>=0.;
    let eta=select(index,1./index,entering);
    let normal=faceForward(n,-view,n);
    let ray=refract(-view,normal,eta);
    let ci=clamp(dot(view,normal),0.,1.);
    let ct=max(0.,-dot(ray,normal));
    let rs=(eta*ci-ct)/max(1e-6,eta*ci+ct);
    let rp=(ci-eta*ct)/max(1e-6,ci+eta*ct);
    return vec4f(ray,select(1.,.5*(rs*rs+rp*rp),dot(ray,ray)>0.));
}

fn shadeSurface(i: Vout,front:bool) -> vec4f {
  let faceAlpha = select(sc.back_face_alpha, sc.front_face_alpha, front);
  let materialFootprint = max(length(dpdx(i.local_pos)), length(dpdy(i.local_pos))) * max(sc.texture_params.y, sc.texture_params.z);
  // Derivatives require uniform control flow before the screen-surface early return.
  let detailPosition = i.local_pos.xy * sc.material_detail.z;
  let height = sin(detailPosition.x) * sin(detailPosition.y);
  let dp1 = dpdx(i.world_pos);
  let dp2 = dpdy(i.world_pos);
  let dh1 = dpdx(height);
  let dh2 = dpdy(height);
  if (sc.texture_params.x == 3.4375) {
    // Relative Planck radiance at red, green and blue wavelengths, referenced
    // to the red output of a 2600 K filament. The wire supplies local kelvin.
    let T = max(300.0,3695.0*i.color.r);
    let wavelengths = vec3f(650.0,550.0,460.0);
    let radiance = pow(vec3f(650.0)/wavelengths,vec3f(5.0)) *
      (exp(14387769.0/(650.0*2600.0))-1.0)/(exp(vec3f(14387769.0/T)/wavelengths)-1.0);
    let view = normalize(sc.cam_pos-i.world_pos);
    let facing = abs(dot(normalize(i.normal),view));
    var shellColor=vec4f(0.);
    if(i.color.g>.75){
      shellColor=vec4f(vec3f(.36,.29,.19)*(.35+.65*facing)+.32*pow(facing,14.),faceAlpha);
    }
    else if(i.color.g>.25){
      let rim = .04+.96*pow(1.-facing,3.);
      let glint = pow(max(0.,dot(normalize(i.normal),normalize(view+vec3f(-.6,-.1,.9)))),72.);
      shellColor=vec4f(vec3f(.78,.89,1.)+glint+vec3f(.25,.12,.02)*i.color.b,
                   clamp(rim*.64+glint,.035,.94)*faceAlpha);
    }
    let normal=faceForward(normalize(i.normal),-view,normalize(i.normal));
    let incident=normalize(select(vec3f(-3,-4,6),sc.light0_pos-i.world_pos,sc.light_count>0u));
    let diffuse=max(0.,dot(normal,incident));
    let glint=pow(max(0.,dot(normal,normalize(view+incident))),44.);
    let tungsten=vec3f(.31,.30,.29)*(.42+.58*diffuse)+.35*glint;
    let metal=1.-(1.-tungsten)*exp(-radiance*4.);
    return select(vec4f(metal*faceAlpha,faceAlpha),vec4f(shellColor.rgb*shellColor.a,shellColor.a),i.color.g>.25);
  }
  if (sc.texture_params.x == 3.40625) {
    let n = normalize(i.normal);
    let p = i.world_pos;
    let eye = normalize(sc.cam_pos-p);
    let light = normalize(select(vec3f(-3,-2,6),sc.light0_pos,sc.light_count>0u)-p);
    var ball = vec4f(0.);
    {
      let diffuse = max(dot(n,light),0.0);
      let gloss = pow(max(dot(n,normalize(light+eye)),0.0),48.0);
      let stripe = smoothstep(.16,.19,abs(n.z+.23*n.x));
      ball = vec4f(mix(vec3f(.99,.93,.74),vec3f(1,.24,.035),stripe)*(.52+.56*diffuse)+.5*gloss,1);
    }
    let depth = sc.texture_params.y;
    let planar = sc.texture_params.z < .75;
    if(planar && sc.texture_params.z<.375 && i.color.r>.5){
      let wood=vec3f((i.color.r-.51)/.49,i.color.gb);
      let local=i.normal.xy;
      let grain=sin(281.*length(local)+6.*sin(local.x*19.+local.y*13.));
      ball=vec4f(wood*(.96+.04*grain),1);
    }
    else if(planar && i.color.r>.5){
      let xy = i.normal.xy;
      let sphere = vec3f(xy,sqrt(max(0.,1.-dot(xy,xy))));
      let sun = normalize(vec3f(-.5,.8,.65));
      let band = smoothstep(.14,.17,abs(sphere.y+.34*sphere.x));
      let paint = mix(vec3f(.99,.93,.74),vec3f(1,.24,.035),band);
      let shine = pow(max(0.,dot(sphere,normalize(sun+vec3f(0,0,1)))),48.);
      ball = vec4f(paint*(.38+.66*max(0.,dot(sphere,sun)))+.65*shine,1);
    }
    let surface = !planar && abs(n.z)>.45;
    let heightAboveBed = clamp(select(p.z,p.y,planar)+depth,0.,depth*1.6);
    let view = select(eye,vec3f(0,0,1),planar);
    let index=select(1.333,sc.material_optics.w,sc.material_optics.w>=1.);
    let entering=dot(view,n)>=0.;
    let optical=waterInterface(view,n,index);
    let ray=optical.xyz;
    let fresnel=optical.w;
    let bed = p.xy + ray.xy*heightAboveBed/max(.18,abs(ray.z));
    let wall = select(p.xz,p.yz,abs(n.x)>.5);
    let uv = select(select(wall,p.xy,planar),bed,surface);
    let cell = abs(fract(uv*4.)-.5);
    let grout = smoothstep(.462,.499,max(cell.x,cell.y));
    let glaze=fract(sin(dot(floor(uv*4.),vec2f(61.27,13.13)))*5162.9);
    let tile = mix(mix(vec3f(.43,.75,.83),vec3f(.72,.91,.92),glaze),vec3f(.33,.56,.67),grout);
    let reflected=reflect(-view,n);
    let sky = mix(vec3f(.93,.97,1.),vec3f(.10,.36,.65),clamp(reflected.z,0.,1.));
    let spec = pow(max(dot(n,normalize(light+view)),0.),90.);
    let immersion = 2.*depth*i.color.b;
    var path = select(heightAboveBed/max(.001,abs(ray.z)),.45*depth+2.*immersion,planar);
    var background=tile;
    // The resolved opaque pass stores 1 - device depth in alpha. March
    // through that depth image along the transmitted world-space ray.
    let size=textureDimensions(surfaceTex);
    let refracting=!planar && all(size>vec2u(1));
    if(refracting && entering && surface && ray.z<-.001){
      var last=0.;
      for(var j=1; j<=12; j++){
        let distance=path*f32(j)/12.;
        let clip=sc.mvp*vec4f(p+ray*distance,1.);
        let uvHit=vec2f(.5)+vec2f(.5,-.5)*clip.xy/clip.w;
        if(any(uvHit<vec2f(0)) || any(uvHit>=vec2f(1))){break;}
        let hit=textureLoad(surfaceTex,vec2i(uvHit*vec2f(size)),0);
        let sceneZ=1.-hit.a;
        if(hit.a>0. && sceneZ<=clip.z/clip.w && sceneZ>i.clip.z){
          background=hit.rgb;
          path=(last+distance)*.5;
          break;
        }
        last=distance;
      }
    }
    // Oblique rays travel farther through the water. Use the refracted
    // footprint to concentrate light where neighboring rays converge.
    let transmission = exp(-vec3f(.82,.28,.16)*path);
    let sunRay=refract(-light,faceForward(n,-light,n),1./index);
    let caustic=p.xy+sunRay.xy*heightAboveBed/max(.001,abs(sunRay.z));
    let dx = dpdx(caustic);
    let dy = dpdy(caustic);
    let ux = dpdx(p.xy);
    let uy = dpdy(p.xy);
    let area = abs(ux.x*uy.y-ux.y*uy.x);
    let footprint = max(1e-8,abs(dx.x*dy.y-dx.y*dy.x));
    let focus = select(1.,clamp(area/footprint,.62,1.55),surface);
    let water = mix(vec3f(.035,.31,.42),background*focus,transmission);
    var result = mix(water,sky,fresnel)+vec3f(1,.94,.79)*(.43*spec);
    result += select(vec3f(0.),.12*sky*max(0.,dot(n,light))+.11*n.x-.08*n.y,surface);
    if(planar){
      result = mix(vec3f(.13,.72,.81),vec3f(.015,.16,.28),pow(clamp(immersion/depth,0.,1.),.6));
      result += .045*exp(-immersion/.3)*sin(11.*p.x+8.*sin(p.x+immersion*2.));
      result += vec3f(.31,.53,.56)*exp(-immersion/.015);
    }
    let froth = clamp(i.color.g,0.,1.)*select(1.,exp(-immersion/.05),planar);
    // Whitecap coverage comes from the World. Break up its edges in
    // surface coordinates so the froth stays on the wave during orbit.
    let foamUV = select(p.xy, p.xy + .12*n.xy, surface);
    let density = .65*valueNoise2(foamUV*32.) + .35*valueNoise2(foamUV*89.);
    let foam = smoothstep(.03,.46,froth*(.55+.9*density));
    let opacity = select(clamp(.24+.27*path+fresnel+foam+spec,0.,1.),1.,planar || refracting);
    return select(vec4f(mix(result,vec3f(.94,.99,1.),foam)*opacity,opacity),ball,i.color.r>0.5);
  }
  if (sc.texture_params.x == 3.375) {
    // Body-local coordinates are interpolated across the clipped mesh.
    let uv = i.color.xy * sc.texture_params.yz;
    let mask = checkerValue(uv);
    let coverage = smoothstep(.35, 1., max(fwidth(uv.x),fwidth(uv.y)));
    let paint = mix(sc.texture_color_a.rgb,sc.texture_color_b.rgb,mix(mask,.5,coverage));
    return vec4f(paint * faceAlpha, faceAlpha);
  }
  if (sc.texture_params.x == 3.5) {
    // Each rigid body has a separate tile in the interpolated rest coordinates.
    let atlas = i.color.rgb * 8.0;
    let tile = vec3u(floor(atlas));
    let stream = tile.x + tile.y * 8u + tile.z * 64u;
    // Tilt the crystal lattice away from the principal cuts of the stone.
    let cut = mat3x3f(vec3f(2,-2,1), vec3f(1,2,2), vec3f(-2,-1,2));
    let position = cut * (fract(atlas) - 0.5) * (sc.texture_params.y / 1.44);
    // Use the full pixel diagonal so rotating a grain through 45 degrees
    // cannot repeatedly turn its highest frequencies on and off.
    let dx = dpdx(position);
    let dy = dpdy(position);
    let footprint = sqrt(dot(dx,dx) + dot(dy,dy));
    let counter = vec2u(stream, 0u);
    let key = vec2u(0x9E3779B9u, 0xBB67AE85u);
    let species = select((stream ^ (stream >> 2u) ^ (stream >> 5u)) % 5u, u32(max(0.0, sc.texture_params.w)), sc.texture_params.w >= 0.0);
    let granite = vf_weathered_granite_granular_sample(position, footprint, counter, key);
    let rock = vf_stone_species_sample(granite, position, species, footprint, counter, key);
    // Differentiate the filtered relief once in the current surface frame.
    let n = normalize(i.normal);
    let tx = cross(dp2, n);
    let ty = cross(n, dp1);
    let det = dot(dp1, tx);
    let slope = dpdx(rock.displacement) * tx + dpdy(rock.displacement) * ty;
    let scale = max(length(dp1), length(dp2)) / max(footprint, 1e-6);
    let relief = sign(det) * slope * scale / max(abs(det), 1e-12);
    let normal = normalize(n - relief * inverseSqrt(1.0 + 4.0 * dot(relief, relief)));
    let ambient = 0.67 + 0.52 * dot(normal, normalize(vec3f(-0.65, -0.55, 0.84)));
    let albedo = rock.base_color.rgb * select(1.0, ambient, sc.light_count == 0u);
    return shadeLitBaseScaled(albedo, faceAlpha * i.color.a, i.world_pos, normal, false, 0.34 * (1.0 - rock.roughness) * (1.0 - rock.roughness));
  }
  if (sc.texture_params.x > 3.5) {
    let packedScreenFlags = max(sc.texture_params.w, 0.0);
    let baseTextureKind = floor(packedScreenFlags / 32.0);
    let screenFlags = i32(packedScreenFlags - (baseTextureKind * 32.0) + 0.5);
    let twoSidedSurface = (screenFlags & 16) != 0;
    let frontMask = select(screenSurfaceFrontMask(i.normal), 1.0, twoSidedSurface);
    if (frontMask < 0.5) {
      if (faceAlpha == 0.0) { discard; }
      return shadeAmbientBase(i.color.rgb, i.color.a * faceAlpha);
    }
    let composed = screenSurfaceLayer(i.color.rgb, i.color.a * faceAlpha * sc.alpha_mul, i.local_pos, i.world_pos, i.normal, i.surface_proj_pos);
    if (faceAlpha == 0.0) { discard; }
    return vec4f(composed.rgb, composed.a);
  }
  let base = proceduralTexture(i.color.rgb, i.local_pos, i.world_pos, i.normal, i.surface_proj_pos, materialFootprint);
  if (sc.planar_light.z > 0.0) {
    let light = planarIrradiance(i.world_pos.xy);
    return vec4f(base * (0.32 + 1.4 * light) + sc.planar_color.rgb * (0.28 * light), i.color.a);
  }
  var materialNormal = i.normal;
  if (sc.texture_params.x > 3.1 && sc.texture_params.x < 3.4) {
    materialNormal = grassPerturbedNormal(i.local_pos, i.normal, max(sc.texture_extra.y, 0.20), max(sc.texture_extra.z, 0.25), 0.42);
  }
  let detailStrength = sc.material_detail.y;
  let normalBase = normalize(materialNormal);
  let r1 = cross(dp2, normalBase);
  let r2 = cross(normalBase, dp1);
  let determinant = dot(dp1, r1);
  if (detailStrength > 0.0 && abs(determinant) > 1e-10) {
    materialNormal = normalize(abs(determinant) * normalBase - sign(determinant) * detailStrength * (dh1 * r1 + dh2 * r2));
  }
  if (faceAlpha == 0.0) { discard; }
  return shadeLitBase(base, i.color.a * faceAlpha, i.world_pos, materialNormal, sc.surface_cam_up_pad.w > 0.5);
}

struct PointCoverage {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
  @builtin(sample_mask) samples: u32,
}
@fragment
fn fs_point_impostor(i: PointImpostorVOut) -> PointCoverage {
  var out: PointCoverage;
  let radial = length(i.local_uv);
  let edge = max(fwidth(radial), 1e-4);
  // Only covered MSAA samples may write depth. Otherwise even the
  // transparent fringe of a front marker occludes the marker behind it.
  let dx = dpdx(i.local_uv);
  let dy = dpdy(i.local_uv);
  var coverage = 15u;
  if (radial > 1.0 - edge) {
    let offsets = array<vec2f,4>(vec2f(-1,-3), vec2f(3,-1), vec2f(-3,1), vec2f(1,3));
    coverage = 0u;
    for (var k=0u;k<4u;k++) {
      let uv=i.local_uv+(offsets[k].x*dx+offsets[k].y*dy)*0.125;
      if (dot(uv,uv)<=1.0) { coverage |= 1u<<k; }
    }
  }
  if (coverage == 0u) { discard; }
  out.samples = coverage;
  let instAlpha = abs(i.color.a);
  if ((sc.receive_shadow & 2u) != 0u || i.color.a < 0.0) {
    if (outsideView(sc.view_clip,i.world_pos)) { discard; }
    var emissive = min(vec3<f32>(1.0, 1.0, 1.0), (i.color.rgb * 1.18) + vec3<f32>(0.10, 0.08, 0.02));
    if (sc.material_optics.z > 0.0 || any(sc.material_emission.rgb > vec3<f32>(0.0))) {
      emissive = i.color.rgb * (1.0 + sc.material_optics.z) + sc.material_emission.rgb;
    }
    out.color = vec4f(emissive * (instAlpha * sc.alpha_mul), instAlpha * sc.alpha_mul);
    // Fragment builtin position.z is already viewport depth; its w is
    // reciprocal clip W. Dividing again wrongly pushes unlit points to far depth.
    out.depth = clamp(i.clip.z, 0.0, 1.0);
    return out;
  }
  let z = sqrt(max(0.0, 1.0 - min(dot(i.local_uv, i.local_uv), 1.0)));
  let planar = isPlanarPlotProjection();
  let front = select(normalize(sc.cam_pos - i.center), vec3f(0.0, 0.0, 1.0), planar);
  let normal = normalize((i.right * i.local_uv.x) + (i.up * i.local_uv.y) + (front * z));
  let sphereWorldPos = i.center + (normal * i.radius);
  if (outsideView(sc.view_clip,sphereWorldPos)) { discard; }
  let sphereClip = sc.mvp * vec4f(sphereWorldPos, 1.0);
  out.color = shadeLitBase(i.color.rgb, instAlpha, sphereWorldPos, normal, false);
  out.depth = clamp(select(sphereClip.z / max(sphereClip.w, 1.0e-6), i.clip.z, planar), 0.0, 1.0);
  return out;
}

@fragment
fn fs_pick_point_impostor(i: PointImpostorVOut) -> @location(0) vec2u {
  if (length(i.local_uv) > 1.0 || outsideView(sc.view_clip,i.world_pos)) { discard; }
  return vec2u(sc.material_owner.y, i.vertex_id);
}

@fragment
fn fs_pick_line_impostor(i: LineImpostorVOut) -> @location(0) vec2u {
  let cap = max(max(-i.local_uv.y, i.local_uv.y - 1.0), 0.0);
  let capsule = length(vec2f(i.local_uv.x, cap / max(i.cap_scale, 1e-8)));
  let radial = select(abs(i.local_uv.x), select(capsule, length(i.local_uv), i.blade_flag < -1.5), i.blade_flag < 0.0);
  if (radial > 1.0 || outsideView(sc.view_clip,i.world_pos)) { discard; }
  return vec2u(sc.material_owner.y, i.edge_id);
}

@fragment
fn fs_line_impostor(i: LineImpostorVOut) -> DepthFragmentOut {
  let x = i.local_uv.x;
  let t = clamp(i.local_uv.y, 0.0, 1.0);
  let cap = max(max(-i.local_uv.y, i.local_uv.y - 1.0), 0.0);
  let capsule = length(vec2f(x, cap / max(i.cap_scale, 1e-8)));
  let radial = select(abs(x), select(capsule, length(i.local_uv), i.blade_flag < -1.5), i.blade_flag < 0.0);
  let edge = max(fwidth(radial) * select(1.0, 0.5, i.blade_flag < 0.0), 1e-4);
  let bladeShape = select(1.0, max(0.08, 1.0 - (t * 0.82)), i.blade_flag > 0.5);
  var mask = 1.0 - smoothstep(bladeShape - edge, bladeShape + edge, radial);
  // Opaque planar rectangles use raster coverage alone so overlapping faces
  // at wall joins contribute the same samples as one continuous surface.
  if (isPlanarPlotProjection() && i.blade_flag == 0.0 && abs(i.color.a) * sc.alpha_mul >= 1.0) {
    mask = 1.0;
  } else if (i.blade_flag < 0.0 && abs(i.color.a) * sc.alpha_mul >= 1.0) {
    mask = select(0.0, 1.0, radial <= bladeShape);
  }
  if (i.blade_flag > 0.5) {
    let rootFade = smoothstep(0.0, 0.055, t);
    let tipFade = 1.0 - smoothstep(0.94, 1.015, t);
    mask = mask * rootFade * tipFade;
  }
  let cylinder = !isPlanarPlotProjection() && i.blade_flag == -1. && i.startRadius.w>0. && i.color.a>=0.;
  if (mask <= 1e-4 || (!cylinder && outsideView(sc.view_clip,i.world_pos))) {
    discard;
  }
  let instAlpha = abs(i.color.a);
  if (i.color.a < 0.0) {
    let alpha = instAlpha * mask * sc.alpha_mul;
    return DepthFragmentOut(vec4<f32>((i.color.rgb * (1.0 + sc.material_optics.z) + sc.material_emission.rgb) * alpha, alpha),i.clip.z);
  }
  // Lit spatial strokes intersect a finite cylinder and its end disks.
  // The rasterized quad supplies coverage, the hit supplies depth and normals.
  if (cylinder) {
    let a=i.startRadius.xyz;
    let r=i.startRadius.w;
    let h=length(i.endPoint-a);
    let eye=normalize(sc.cam_pos-i.world_pos);
    let ray=select(-normalize(sc.depth_params.yzw),-eye,length(vec3f(sc.mvp[0].w,sc.mvp[1].w,sc.mvp[2].w))>1e-6);
    let q=i.world_pos-a;
    let u=dot(ray,i.axis);
    let v=dot(q,i.axis);
    let transverse=ray-u*i.axis;
    let offset=q-v*i.axis;
    let A=dot(transverse,transverse);
    let B=dot(offset,transverse);
    let D=B*B-A*(dot(offset,offset)-r*r);
    var hit=1e30;
    var n=vec3f(0.);
    if(A>1e-8 && D>=0.){
      let side=(-B-sqrt(D))/A;
      let along=v+side*u;
      if(along>=0. && along<=h){hit=side;n=normalize(offset+side*transverse);}
    }
    if(abs(u)>1e-6){
      let end=(select(h,0.,u>0.)-v)/u;
      if(end<hit && length(offset+end*transverse)<=r){hit=end;n=-sign(u)*i.axis;}
    }
    if(hit==1e30){discard;}
    let p=i.world_pos+hit*ray;
    if (outsideView(sc.view_clip,p)) { discard; }
    let clip=sc.mvp*vec4f(p,1.);
    let key=normalize(select(vec3f(-3,-4,6),sc.light0_pos-p,sc.light_count>0u));
    let shine=pow(max(0.,dot(n,normalize(key+eye))),36.);
    let rgb=i.color.rgb*(.26+.74*max(0.,dot(n,key)))+.42*shine;
    let alpha=instAlpha*mask*sc.alpha_mul;
    return DepthFragmentOut(vec4f(rgb*alpha,alpha),clamp(clip.z/clip.w,0.,1.));
  }
  var front = normalize(cross(i.axis, i.perp));
  let viewDir = normalize(sc.cam_pos - i.world_pos);
  if (dot(front, viewDir) < 0.0) {
    front = -front;
  }
  let z = sqrt(max(0.0, 1.0 - min(x * x, 1.0)));
  let normal = normalize((i.perp * x) + (front * z));
  var baseColor = i.color.rgb;
  if (i.blade_flag > 0.5) {
    let centerRib = 1.0 - smoothstep(0.0, 0.36, abs(x));
    let tipLight = smoothstep(0.12, 1.0, t);
    baseColor = baseColor * (0.72 + (0.42 * tipLight)) + vec3<f32>(0.025, 0.045, 0.010) * centerRib;
  }
  return DepthFragmentOut(shadeLitBase(baseColor, instAlpha * mask, i.world_pos, normal, false),i.clip.z);
}
`;


  // ---------------------------------------------------------------------------
  // Picking shader — writes object_id to rg32uint texture.
  // ---------------------------------------------------------------------------
var PICK_SHADER = `
${VIEW_CLIP}
struct PickScene {
  mvp      : mat4x4<f32>,   // 64 bytes
  model    : mat4x4<f32>,   // 64 bytes
  object_id: u32,           // 4 bytes
  _p0: u32, _p1: u32, _p2: u32,
  view_clip: ViewClip,
}
@group(0) @binding(0) var<uniform> pk: PickScene;

struct PVin {
  @location(0) pos: vec3<f32>,
  @location(1) _n:  vec3<f32>,
  @location(2) _c:  vec4<f32>,
}
struct PickVertex { @builtin(position) clip:vec4f, @location(0) world:vec3f }
@vertex
fn vs_pick(v: PVin) -> PickVertex {
  let wp = vec4f(viewPosition(pk.view_clip,(pk.model * vec4f(v.pos, 1.0)).xyz),1.);
  return PickVertex(pk.mvp * wp,wp.xyz);
}
@fragment
fn fs_pick(v:PickVertex) -> @location(0) vec2<u32> {
  if (outsideView(pk.view_clip,v.world)) { discard; }
  return vec2<u32>(pk.object_id, 0u);
}
`;

var SHADOW_SHADER = `
struct ShadowScene {
  model      : mat4x4<f32>,
  shadow_vp0                : mat4x4<f32>,
  shadow_vp1                : mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> sc: ShadowScene;

struct Vin {
  @location(0) pos   : vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color : vec4<f32>,
}

@vertex
fn vs_shadow0(v: Vin) -> @builtin(position) vec4<f32> {
  let wp = (sc.model * vec4<f32>(v.pos, 1.0)).xyz;
  return sc.shadow_vp0 * vec4<f32>(wp, 1.0);
}

@vertex
fn vs_shadow1(v: Vin) -> @builtin(position) vec4<f32> {
  let wp = (sc.model * vec4<f32>(v.pos, 1.0)).xyz;
  return sc.shadow_vp1 * vec4<f32>(wp, 1.0);
}
`;

  var FLARE_SHADER = `
struct FlareVIn {
  @location(0) quad : vec2<f32>,
  @location(1) centerSize : vec4<f32>,
  @location(2) color : vec4<f32>,
  @location(3) params0 : vec4<f32>, // size_px, alpha, facing, edge_fade
  @location(4) axis : vec4<f32>,    // cos, sin, reserved, reserved
}
@group(0) @binding(0) var flareDepth: texture_depth_multisampled_2d;
struct FlareVOut {
  @location(5) @interpolate(flat) source : vec2f,
  @builtin(position) clip : vec4<f32>,
  @location(0) uv : vec2<f32>,
  @location(1) color : vec4<f32>,
  @location(2) params0 : vec4<f32>,
  @location(3) axis : vec2<f32>,
  @location(4) @interpolate(flat) geometryFlare : f32,
}

@vertex
fn vs_flare(v: FlareVIn) -> FlareVOut {
  var o: FlareVOut;
  o.clip = vec4<f32>(
    v.centerSize.x + (v.quad.x * v.centerSize.z),
    v.centerSize.y + (v.quad.y * v.centerSize.w),
    v.axis.z,
    1.0
  );
  o.uv = v.quad;
  o.color = v.color;
  o.params0 = v.params0;
  o.geometryFlare = v.axis.w;
  o.source = v.centerSize.xy;
  o.axis = normalize(max(vec2<f32>(1e-5, 1e-5), abs(v.axis.xy)) * sign(v.axis.xy));
  return o;
}

fn gaussian(x: f32, sigma: f32) -> f32 {
  return exp(-0.5 * (x * x) / max(1e-6, sigma * sigma));
}

fn lorentzian(x: f32, gamma: f32) -> f32 {
  let q = x / max(1e-6, gamma);
  return 1.0 / (1.0 + (q * q));
}

@fragment
fn fs_flare(i: FlareVOut) -> @location(0) vec4<f32> {
  // Lens glare is occluded at the emitter, never along a ray of the halo.
  let bounds = vec2i(textureDimensions(flareDepth));
  let center = vec2i((i.source * vec2f(0.5,-0.5) + 0.5) * vec2f(bounds));
  let pixel = select(vec2i(i.clip.xy), center, i.geometryFlare > 0.5);
  if (all(pixel >= vec2i(0)) && all(pixel < bounds) &&
      i.clip.z > textureLoad(flareDepth,pixel,0) + 0.000001) { discard; }
  let sizePx = max(i.params0.x, 1.0);
  let alpha = i.params0.y;
  let facing = i.params0.z;
  let sourceRadiusPx = max(i.params0.w, 0.0);
  let p = i.uv * sizePx;
  let r = length(p);
  if (i.geometryFlare > 0.5) {
    let major = max(1.0, i.params0.w);
    let minor = max(1.0, i.params0.z);
    let q = vec2<f32>(dot(p, i.axis), dot(p, vec2<f32>(-i.axis.y, i.axis.x)));
    let ellipse = length(q / vec2<f32>(major, minor));
    let edgeDistance = r * (1.0 - 1.0 / max(ellipse, 1.0));
    let edgeFade = 1.0 - smoothstep(sizePx * 0.74, sizePx, r);
    let envelope = gaussian(edgeDistance, 14.0);
    // Convolving a finite source with a point response softens the streaks.
    let streak = 1.0 / (1.0 + major * minor / 75.0);
    let along = lorentzian(q.y, 1.15 + 0.22 * minor) * gaussian(q.x, 33.0)
      / (1.0 + major * major / 200.0);
    let across = lorentzian(q.x, 1.15 + 0.22 * major) * gaussian(q.y, 36.0)
      / (1.0 + minor * minor / 200.0);
    let diagonal = lorentzian((p.x - p.y) * 0.70710678, 1.25)
      + lorentzian((p.x + p.y) * 0.70710678, 1.25);
    let halo = 0.33 * envelope / (1.0 + (major + minor) / 30.0);
    // Scatter continues across the approximate footprint so polygon gaps do not form a ring.
    let value = alpha * edgeFade *
      (halo + streak * (along + across + 0.18 * diagonal * gaussian(r, 21.0)));
    return vec4<f32>(i.color.rgb * value, value);
  }
  let haloRadiusPx = max(1.0, sizePx - sourceRadiusPx);
  let haloR = max(0.0, r - sourceRadiusPx);
  let flareGapPx = max(3.0, min(9.0, sourceRadiusPx * 0.16));
  let outsideSource = smoothstep(sourceRadiusPx + flareGapPx, sourceRadiusPx + (flareGapPx * 2.0), r);
  let radialFade = 1.0 - smoothstep(sizePx * 0.78, sizePx, r);
  let sigmaGlow = haloRadiusPx * 0.18;
  let ring1 = haloRadiusPx * 0.16;
  let ring2 = haloRadiusPx * 0.28;
  let ring3 = haloRadiusPx * 0.42;
  let ringW1 = max(1.8, haloRadiusPx * 0.028);
  let ringW2 = max(2.4, haloRadiusPx * 0.040);
  let ringW3 = max(3.2, haloRadiusPx * 0.052);

  let c = i.axis.x;
  let s = i.axis.y;
  let p0 = vec2<f32>((p.x * c) + (p.y * s), (-p.x * s) + (p.y * c));
  let p1 = vec2<f32>((p.x * -s) + (p.y * c), (-p.x * c) + (p.y * -s));
  let d45 = vec2<f32>(0.70710678 * (c - s), 0.70710678 * (s + c));
  let d135 = vec2<f32>(-0.70710678 * (c + s), 0.70710678 * (c - s));
  let p2 = vec2<f32>((p.x * d45.x) + (p.y * d45.y), (-p.x * d45.y) + (p.y * d45.x));
  let p3 = vec2<f32>((p.x * d135.x) + (p.y * d135.y), (-p.x * d135.y) + (p.y * d135.x));

  let ray0 = 1.00 * gaussian(p0.x, 50.0) * lorentzian(p0.y, 1.7);
  let ray1 = 0.68 * gaussian(p1.x, 34.0) * lorentzian(p1.y, 1.9);
  let ray2 = 0.34 * gaussian(p2.x, 22.0) * lorentzian(p2.y, 2.1);
  let ray3 = 0.18 * gaussian(p3.x, 16.0) * lorentzian(p3.y, 2.2);
  let rays = outsideSource * radialFade * (ray0 + ray1 + ray2 + ray3);

  let glow = outsideSource * radialFade * 0.26 * gaussian(haloR, sigmaGlow);
  let rings =
    outsideSource * radialFade * (
      0.060 * gaussian(haloR - ring1, ringW1) +
      0.038 * gaussian(haloR - ring2, ringW2) +
      0.018 * gaussian(haloR - ring3, ringW3)
    );

  let warmWhite = vec3<f32>(1.0, 0.985, 0.82);
  if (sourceRadiusPx > 0.0 && r <= sourceRadiusPx) {
    return vec4<f32>(warmWhite * alpha, alpha);
  }

  let sourceHaloRadiusPx = sourceRadiusPx + max(8.0, sourceRadiusPx * 0.32);
  let sourceHalo = select(0.0, 1.0 - smoothstep(sourceRadiusPx, sourceHaloRadiusPx, r), sourceRadiusPx > 0.0);
  let sourceHaloA = alpha * 0.72 * sourceHalo;
  let whiteA = alpha * (glow + (0.72 * rays));
  let tintA = alpha * ((0.65 * glow) + (0.35 * rings) + (0.28 * rays));
  let white = vec3<f32>(1.0, 1.0, 1.0) * whiteA;
  let tint = i.color.rgb * tintA;
  let sourceTint = warmWhite * sourceHaloA;
  return vec4<f32>(sourceTint + white + tint, max(sourceHaloA, max(whiteA, tintA)));
}
`;

  // Surface programs are generated by the bounded expression parser, never
  // by interpolating source text. All passes share the same intersection.
  function surfaceFunctions(surface) {
    if (surface.equation) return `
${surface.equation}
const lowBound = vec3f(${surface.low.map(n=>n.toExponential(10))});
const highBound = vec3f(${surface.high.map(n=>n.toExponential(10))});
fn intersectQuad(in:QuadProxy,box:ViewClip,model:mat4x4f)->QuadHit {
  let a=quadUnproject(vec3f(in.ndc,0));
  let ray=quadUnproject(vec3f(in.ndc,1))-a;
  let d=normalize(ray);
  var first=0.0;
  var last=length(ray);
  // Intersect both the authored domain and the live view before root isolation.
  for(var passIndex=0;passIndex<2;passIndex++){
    if(passIndex==1 && box.lo.w==0.0){break;}
    let origin=select(a,(model*vec4f(a,1)).xyz,passIndex==1);
    let direction=select(d,(model*vec4f(d,0)).xyz,passIndex==1);
    let low=select(lowBound,box.lo.xyz,passIndex==1);
    let high=select(highBound,box.hi.xyz,passIndex==1);
    for(var i=0;i<3;i++){
      if(abs(direction[i])<1e-20){
        if(origin[i]<low[i] || origin[i]>high[i]){return miss();}
      }else{
        let l=(low[i]-origin[i])/direction[i];
        let h=(high[i]-origin[i])/direction[i];
        first=max(first,min(l,h)); last=min(last,max(l,h));
      }
    }
  }
  if(last<first){return miss();}
  // Front-to-back subdivision. A same-sign pair can straddle two roots,
  // so only an interval excluding zero permits skipping a segment.
  var pending:array<vec2f,32>;
  pending[0]=vec2f(first,last);
  var count=1;
  // Most rays exhaust the stack quickly. Grazing rays can require many
  // subdivisions to exclude a nearer lobe before reaching the next hit.
  for(var work=0;work<2048 && count>0;work++){
    count--;
    let segment=pending[count];
    let l=segment.x; let h=segment.y;
    let u=a+l*d; let v=a+h*d;
    let range=enclosure(min(u,v),max(u,v));
    if(range.x>0 || range.y<0){continue;}
    let mid=(l+h)*0.5;
    let tolerance=max(2e-6,abs(mid)*3e-7);
    if(h-l>tolerance*16 && count<30 && mid>l && mid<h){
      pending[count]=vec2f(mid,h);
      pending[count+1]=vec2f(l,mid);
      count+=2;
      continue;
    }
    var t=mid;
    for(var j=0;j<6;j++){
      let p=a+t*d; let jet=fieldJet(p);
      if(abs(jet.x)<=tolerance*length(jet.yzw) && length(jet.yzw)>0){
        return QuadHit(p,t,vec2f(0));
      }
      let slope=dot(jet.yzw,d);
      if(abs(slope)<1e-24){break;}
      let next=t-jet.x/slope;
      if(next<l || next>h){break;}
      t=next;
    }
  }
  return miss();
}`;

    return `
${surface.height}
${surface.color??''}
const domain=vec4f(${surface.domain.map(n=>n.toExponential(10)).join(',')});
fn surfaceNormal(p:vec3f)->vec3f {return normalize(vec3f(-heightJet(p.xy).yz,1));}
fn residual(p:vec3f,d:vec3f)->vec2f {
  let j=heightJet(p.xy);
  return vec2f(p.z-j.x,d.z-dot(j.yz,d.xy));
}
fn intersectQuad(in:QuadProxy)->QuadHit {
  let a=quadUnproject(vec3f(in.ndc,0));
  let b=quadUnproject(vec3f(in.ndc,1));
  let d=normalize(b-a);
  let inv=1.0/select(d.xy,vec2f(1e-20),abs(d.xy)<vec2f(1e-20));
  let lo=(domain.xy-a.xy)*inv;
  let hi=(domain.zw-a.xy)*inv;
  let start=min(lo,hi); let end=max(lo,hi);
  let first=max(max(start.x,start.y),0.0);
  let last=min(min(end.x,end.y),length(b-a));
  if(last<first){return miss();}
  // Isolate the front root along the ray. Test stationary points as
  // well as sign changes so a grazing ray can hit twice in one interval.
  let origin=a+first*d;
  let span=last-first;
  var left=0.0;
  var prev=residual(origin,d);
  let count=clamp(i32(ceil(24.0*length(d.xy*span/(domain.zw-domain.xy)))),1,48);
  for(var k=1;k<=count;k++){
    let right=span*f32(k)/f32(count);
    let next=residual(origin+d*right,d);
    var upper=right;
    var value=next.x;
    if(prev.y*next.y<0 && prev.x*next.x>0){
      var l=left; var h=right;
      for(var j=0;j<10;j++){
        let m=(l+h)*0.5;
        if(residual(origin+d*m,d).y*prev.y<=0){h=m;}else{l=m;}
      }
      upper=(l+h)*0.5;
      value=residual(origin+d*upper,d).x;
    }
    if(prev.x*value<=0){
      var l=left; var h=upper;
      var root=0.5*(l+h);
      for(var j=0;j<18;j++){
        let f=residual(origin+d*root,d);
        if(abs(f.x)<1e-7){break;}
        if(f.x*prev.x<=0){h=root;}else{l=root;}
        let candidate=root-f.x/f.y;
        root=select(0.5*(l+h),candidate,candidate>l && candidate<h);
      }
      let p=origin+d*root;
      return QuadHit(p,first+root,(p.xy-domain.xy)/(domain.zw-domain.xy));
    }
    left=right;
    prev=next;
  }
  return miss();
}`;
  }
  function quadShader(surface) {
    const paint = rgba => {
      if (rgba?.length!==4 || !rgba.every(Number.isFinite)) throw Error("Invalid plot color");
      return `vec4f(${rgba.map(n=>n.toExponential(9))})`;
    };
    const intersection = (box,model) => surface?.equation
      ? `intersectQuad(in,${box},${model})` : "intersectQuad(in)";
    return `
struct Ray { origin: vec4f, direction: vec4f, c00: vec4f, c10: vec4f, c01: vec4f, c11: vec4f };
@group(2) @binding(0) var<storage, read> quad_vertices: array<f32>;
@group(2) @binding(1) var<storage, read> quad_cells: array<u32>;
struct QuadCamera { matrix:mat4x4f, inverse:mat4x4f, flags:vec4f };
@group(2) @binding(2) var<uniform> quad_camera:QuadCamera;
struct QuadProxy {
  @builtin(position) position:vec4f,
  @location(0) @interpolate(linear, sample) ndc:vec2f,
  @location(1) @interpolate(flat) cell:u32,
};
fn quadPosition(index:u32)->vec4f {
  let k=index*10u;
  return vec4f(quad_vertices[k],quad_vertices[k+1u],quad_vertices[k+2u],1);
}
fn quadNormal(index:u32)->vec3f {
  let k=index*10u+3u;
  return vec3f(quad_vertices[k],quad_vertices[k+1u],quad_vertices[k+2u]);
}
fn quadColor(index:u32)->vec4f {
  let k=index*10u+6u;
  return vec4f(quad_vertices[k],quad_vertices[k+1u],quad_vertices[k+2u],quad_vertices[k+3u]);
}
fn turn(a:vec2f,b:vec2f,c:vec2f)->f32 {
  let ab=b-a;
  let bc=c-b;
  return ab.x*bc.y-ab.y*bc.x;
}
fn quadProxy(vertexId:u32,cell:u32)->QuadProxy {
  ${surface ? `let xy=vec2f(f32(vertexId&1u),f32(vertexId>>1u))*2.0-1.0;
  return QuadProxy(vec4f(xy,0,1),xy,cell);` : `
  let k=cell*4u;
  let transform=quad_camera.matrix;
  var lo=vec2f(1e30);
  var hi=vec2f(-1e30);
  var behind=0u;
  var corners:array<vec2f,4>;
  for(var j=0u;j<4u;j++){
    let p=transform*quadPosition(quad_cells[k+j]);
    if(p.w<=1e-6) { behind+=1u; }
    else {
      let q=p.xy/p.w;
      corners[j]=q;
      lo=min(lo,q);
      hi=max(hi,q);
    }
  }
  if(behind==4u) { return QuadProxy(vec4f(2,2,0,1),vec2f(2),cell); }
  let orthographic = all(abs(vec3f(transform[0].w,transform[1].w,transform[2].w))<vec3f(1e-8));
  if (behind==0u && orthographic) {
    let a=corners[0]; let b=corners[1]; let c=corners[2]; let d=corners[3];
    let winding=vec4f(turn(a,b,c),turn(b,c,d),turn(c,d,a),turn(d,a,b));
    if (all(winding>vec4f(0)) || all(winding<vec4f(0))) {
      // The projection of a positive-w bilinear patch lies inside its
      // projected convex hull. Resolve shading and depth on the patch.
      let triangleCorners=array(1u,2u,0u,3u);
      let xy=corners[triangleCorners[vertexId]];
      return QuadProxy(vec4f(xy,0,1),xy,cell);
    }
  }
  if(behind!=0u) { lo=vec2f(-1); hi=vec2f(1); }
  let order=array(vec2f(1,0),vec2f(1,1),vec2f(0,0),vec2f(0,1));
  let xy=mix(clamp(lo,vec2f(-1),vec2f(1)),clamp(hi,vec2f(-1),vec2f(1)),order[vertexId]);
  return QuadProxy(vec4f(xy,0,1),xy,cell);`}
}
@vertex fn vs_quad(@builtin(vertex_index) vertexId:u32,@builtin(instance_index) cell:u32)->QuadProxy {
  return quadProxy(vertexId,cell);
}

@group(3) @binding(1) var<uniform> quad_query_region:vec4f;
@vertex fn vs_quad_coordinate(@builtin(vertex_index) vertexId:u32,@builtin(instance_index) cell:u32)->QuadProxy {
  var proxy=quadProxy(vertexId,cell);
  // Preserve the original interpolated NDC ray while mapping the queried
  // source pixel to the 1-by-1 multisampled depth attachment.
  proxy.position=vec4f((proxy.ndc-quad_query_region.xy)*quad_query_region.zw,0,1);
  return proxy;
}
fn quadUnproject(ndc:vec3f)->vec3f {
  let world=quad_camera.inverse*vec4f(ndc,1);
  return world.xyz/world.w;
}
// Permit roundoff at shared authored boundaries. The projected proxies
// still clip coverage and out-of-cell candidates remain rejected.
const QUAD_UV_EPSILON:f32=0.00002;
      fn candidate(ray: Ray, u: f32, a: vec2f, b: vec2f, c: vec2f, e: vec2f,
                   i: u32, best: vec3f) -> vec3f {
        if (u < -QUAD_UV_EPSILON || u > 1.0+QUAD_UV_EPSILON) { return best; }
        let denominator = c + u*e;
        let numerator = a + u*b;
        let j = select(0u, 1u, abs(denominator.y) > abs(denominator.x));
        if (abs(denominator[j]) < 1e-7) { return best; }
        let v = -numerator[j]/denominator[j];
        if (v < -QUAD_UV_EPSILON || v > 1.0+QUAD_UV_EPSILON) { return best; }
        let p = mix(mix(ray.c00.xyz,ray.c10.xyz,u),mix(ray.c01.xyz,ray.c11.xyz,u),v);
        let t = (p[i]-ray.origin[i])/ray.direction[i];
        return select(best,vec3f(t,clamp(vec2f(u,v),vec2f(0),vec2f(1))),t >= 0.0 && t < best.x);
      }

      fn project(p: vec3f, d: vec3f, i: u32) -> vec2f {
        let j = (i+1u)%3u;
        let k = (i+2u)%3u;
        return vec2f(p[j]-p[i]*d[j]/d[i], p[k]-p[i]*d[k]/d[i]);
      }

      fn det2(p: vec2f, q: vec2f) -> f32 { return p.x*q.y-p.y*q.x; }



fn heightfieldCandidate(o:vec2f,d:vec2f,t:f32,best:vec3f)->vec3f {
  let uv=o+t*d;
  if (t>=0 && t<best.x && all(uv>=vec2f(-QUAD_UV_EPSILON)) && all(uv<=vec2f(1.0+QUAD_UV_EPSILON))) {
    return vec3f(t,clamp(uv,vec2f(0),vec2f(1)));
  }
  return best;
}
fn intersectHeightfield(ray:Ray, swap:bool)->vec3f {
  let origin=select(ray.origin.xy,ray.origin.yx,swap);
  let direction=select(ray.direction.xy,ray.direction.yx,swap);
  let corner=select(ray.c00.xy,ray.c00.yx,swap);
  let opposite=select(ray.c11.xy,ray.c11.yx,swap);
  let span=opposite-corner;
  let o=(origin-corner)/span;
  let d=direction/span;
  let h0=ray.c00.z;
  let slope=vec2f(ray.c10.z-h0,ray.c01.z-h0);
  let twist=h0-ray.c10.z-ray.c01.z+ray.c11.z;
  let a=twist*d.x*d.y;
  let b=dot(slope,d)+twist*(o.x*d.y+o.y*d.x)-ray.direction.z;
  let c=h0+dot(slope,o)+twist*o.x*o.y-ray.origin.z;
  var hit=vec3f(1e30,0,0);
  if(abs(a)<1e-7) {
    if(abs(b)>=1e-7) { hit=heightfieldCandidate(o,d,-c/b,hit); }
  } else {
    let raw=b*b-4*a*c;
    let scale=b*b+abs(4*a*c);
    let discriminant=select(raw,0.0,abs(raw)<=2e-7*scale);
    if(discriminant>=0) {
      let q=-0.5*(b+select(-1.0,1.0,b>=0.0)*sqrt(discriminant));
      if(q==0) { hit=heightfieldCandidate(o,d,-b/(2*a),hit); }
      else {
        hit=heightfieldCandidate(o,d,q/a,hit);
        hit=heightfieldCandidate(o,d,c/q,hit);
      }
    }
  }
  return hit;
}
struct QuadHit { position:vec3f, distance:f32, uv:vec2f };
${surface ? `
fn miss()->QuadHit {return QuadHit(vec3f(0),1e30,vec2f(0));}
${surfaceFunctions(surface)}
fn quadFacing(in:QuadProxy, hit:QuadHit, clip:vec4f)->bool {
  return dot(surfaceNormal(hit.position),quadUnproject(vec3f(in.ndc,0))-hit.position)>0;
}` : `
fn intersectQuad(in:QuadProxy)->QuadHit {
  let k=in.cell*4u;
  let ia=quad_cells[k]; let ib=quad_cells[k+1u];
  let ic=quad_cells[k+3u]; let id=quad_cells[k+2u];
  let near=quadUnproject(vec3f(in.ndc,0));
  let far=quadUnproject(vec3f(in.ndc,1));
  let direction=normalize(far-near);
  let p00=quadPosition(ia); let p10=quadPosition(ib);
  let p01=quadPosition(ic); let p11=quadPosition(id);
  // A bilinear patch is inside the convex hull of its corners. Start
  // immediately before that hull to avoid cancelling large quadratic
  // coefficients when the cells are small compared to the viewing distance.
  let first=min(min(dot(p00.xyz-near,direction),dot(p10.xyz-near,direction)),
                min(dot(p01.xyz-near,direction),dot(p11.xyz-near,direction)));
  let start=near+direction*max(0.0,first-max(1e-6,abs(first)*1e-6));
  let ray=Ray(vec4f(start,1),vec4f(direction,0),p00,p10,p01,p11);
  let a=ray.c00.xy; let b=ray.c10.xy;
  let c=ray.c01.xy; let d0=ray.c11.xy;
  let regular=a.x==c.x && b.x==d0.x && a.y==b.y && c.y==d0.y;
  let swapped=a.x==b.x && c.x==d0.x && a.y==c.y && b.y==d0.y;
  let d=ray.direction.xyz;
  var hit=vec3f(1e30,0,0);
  if ((regular || swapped) && all(abs(d0-a)>vec2f(1e-5))) {
    hit=intersectHeightfield(ray,swapped);
  } else {
        var i=select(0u,1u,abs(d.y)>abs(d.x));
        i=select(i,2u,abs(d.z)>abs(d[i]));
        let origin=ray.c00.xyz;
        let a=project(origin-ray.origin.xyz,d,i);
        let b=project(ray.c10.xyz-origin,d,i);
        let c=project(ray.c01.xyz-origin,d,i);
        let e=project(ray.c11.xyz-ray.c10.xyz-ray.c01.xyz+origin,d,i);
        let A=det2(b,e);
        let B=det2(a,e)+det2(b,c);
        let C=det2(a,c);
        if (abs(A)<1e-7) {
          if (abs(B)>=1e-7) { hit=candidate(ray,-C/B,a,b,c,e,i,hit); }
        } else {
          let rawDiscriminant=B*B-4.0*A*C;
          let scale=B*B+abs(4.0*A*C);
          let discriminant=select(rawDiscriminant,0.0,abs(rawDiscriminant)<=2e-7*scale);
          if (discriminant>=0.0) {
            let q=-0.5*(B+select(-1.0,1.0,B>=0.0)*sqrt(discriminant));
            if (q==0.0) { hit=candidate(ray,-B/(2.0*A),a,b,c,e,i,hit); }
            else {
              hit=candidate(ray,q/A,a,b,c,e,i,hit);
              hit=candidate(ray,C/q,a,b,c,e,i,hit);
            }
          }
        }


  }
  return QuadHit(start+select(0.0,hit.x,hit.x<1e30)*d,hit.x,hit.yz);
}
fn quadFacing(in:QuadProxy, hit:QuadHit, clip:vec4f)->bool {
  let k=in.cell*4u;
  let a=quadPosition(quad_cells[k]).xyz;
  let b=quadPosition(quad_cells[k+1u]).xyz;
  let c=quadPosition(quad_cells[k+3u]).xyz;
  let d=quadPosition(quad_cells[k+2u]).xyz;
  let du=quad_camera.matrix*vec4f(mix(b-a,d-c,hit.uv.y),0);
  let dv=quad_camera.matrix*vec4f(mix(c-a,d-b,hit.uv.x),0);
  let u=du.xy*clip.w-clip.xy*du.w;
  let v=dv.xy*clip.w-clip.xy*dv.w;
  return u.x*v.y-u.y*v.x<0;
}

`}
@fragment fn fs_quad(in:QuadProxy)->DepthFragmentOut {
  if (quad_camera.flags.z>0) {
    let offset=(arrayLength(&quad_cells)/5u)*4u;
    if (!faceVisible(quad_cells[offset+in.cell],in.position.xy)) { discard; }
  }
  let hit=${intersection("sc.view_clip","sc.model")};
  let k=in.cell*4u;
  let ia=quad_cells[k]; let ib=quad_cells[k+1u];
  let ic=quad_cells[k+3u]; let id=quad_cells[k+2u];
  let local=hit.position;
  let world=(sc.model*vec4f(local,1)).xyz;
  if (outsideView(sc.view_clip,world)) { discard; }
  let rawClip=quad_camera.matrix*vec4f(local,1);
  let clip=applyDepthOffset(rawClip);
  let depth=clip.z/clip.w;
  let color=${surface?.face ? paint(surface.face) : surface?.color ? "surfaceColor(local.xy)" :
    "mix(mix(quadColor(ia),quadColor(ib),hit.uv.x),mix(quadColor(ic),quadColor(id),hit.uv.x),hit.uv.y)"};
  let localNormal=${surface ? "surfaceNormal(local)" :
    "mix(mix(quadNormal(ia),quadNormal(ib),hit.uv.x),mix(quadNormal(ic),quadNormal(id),hit.uv.x),hit.uv.y)"};
  let worldNormal=(sc.model*vec4f(localNormal,0)).xyz;
  let front=quadFacing(in,hit,rawClip);
  ${surface?.height ? `
  // Measure only authored closed domain edges, on the curved surface.
  let pixel=abs(vec2f(dpdx(in.ndc.x),dpdy(in.ndc.y)));
  let slope=heightJet(local.xy).yz;
  let du=quad_camera.matrix*vec4f(1,0,slope.x,0);
  let dv=quad_camera.matrix*vec4f(0,1,slope.y,0);
  let u=(du.xy*rawClip.w-rawClip.xy*du.w)/(pixel*rawClip.w*rawClip.w);
  let v=(dv.xy*rawClip.w-rawClip.xy*dv.w)/(pixel*rawClip.w*rawClip.w);
  let jac=abs(u.x*v.y-u.y*v.x);
  let scale=jac/max(vec2f(length(v),length(u)),vec2f(1e-8));
  let dist=vec4f((local.xy-domain.xy)*scale,(domain.zw-local.xy)*scale);
  let boundary=any((dist.xzyw<vec4f(1.5)) & vec4<bool>(${[...surface.edges].map(e=>e==='c').join(',')}));
  ` : ""}
  var shaded:vec4f;
  if (sc.texture_params.x==0 && sc.material_detail.y<=0 && sc.planar_light.z<=0) {
    let alpha=select(sc.back_face_alpha,sc.front_face_alpha,front);
    if(alpha==0) { discard; }
    shaded=shadeLitBase(color.rgb,color.a*alpha,world,worldNormal,sc.surface_cam_up_pad.w>0.5);
  } else {
    let normal=normalize(worldNormal);
    var surface:Vout;
    surface.clip=clip;
    surface.local_pos=local;
    surface.world_pos=world;
    surface.normal=normal;
    surface.color=color;
    surface.screen_pos=rawClip;
    surface.surface_proj_pos=sc.surface_projector*vec4f(world,1);
    shaded=shadeSurface(surface,front);
  }
  if(hit.distance==1e30 || depth<0 || depth>1 || clip.w<=0 || (!front && quad_camera.flags.x>0)) { discard; }
  ${surface?.height ? `if(boundary){shaded=${paint(surface.edge??[0.96,0.96,0.87,1])};}` : ""}
  ${surface?.equation && surface.edge ? `
    let dist=min(local-lowBound,highBound-local);
    // Derive the pixel footprint on this hit's tangent plane. Across a
    // silhouette, adjacent fragments may hit another sheet or miss entirely.
    let pixel=abs(vec2f(dpdx(in.ndc.x),dpdy(in.ndc.y)));
    let ray=normalize(quadUnproject(vec3f(in.ndc,1))-quadUnproject(vec3f(in.ndc,0)));
    let normal=normalize(localNormal);
    let incidence=dot(ray,normal);
    let dx=quadUnproject(vec3f(in.ndc+vec2f(pixel.x,0),rawClip.z/rawClip.w))-local;
    let dy=quadUnproject(vec3f(in.ndc+vec2f(0,pixel.y),rawClip.z/rawClip.w))-local;
    let den=select(-1.0,1.0,incidence>=0.0)*max(abs(incidence),1e-5);
    let sx=dx-ray*(dot(dx,normal)/den);
    let sy=dy-ray*(dot(dy,normal)/den);
    let scale=max(sqrt(sx*sx+sy*sy),vec3f(1e-8));
    // A tangent ray can cross a distant clipping plane without hitting
    // the surface there. Check the predicted edge against the equation.
    for(var axis=0;axis<3;axis++){
      if(dist[axis]>=1.5*scale[axis]){continue;}
      let delta=select(highBound[axis],lowBound[axis],local[axis]-lowBound[axis]<=highBound[axis]-local[axis])-local[axis];
      let offset=(sx*sx[axis]+sy*sy[axis])*(delta/(scale[axis]*scale[axis]));
      let atCut=fieldJet(local+offset);
      if(abs(atCut.x)<=1.5*length(atCut.yzw)*max(length(dx),length(dy))){
        shaded=${paint(surface.edge)};
        break;
      }
    }
  ` : ""}
  return DepthFragmentOut(shaded,depth);
}

struct QuadPickScene { mvp:mat4x4f, model:mat4x4f, id:vec4u, view_clip:ViewClip };
@group(3) @binding(0) var<uniform> quad_pick:QuadPickScene;
struct QuadPickResult {
  @location(0) id:vec2u,
  @builtin(frag_depth) depth:f32,
};
@fragment fn fs_pick_quad(in:QuadProxy)->QuadPickResult {
  let hit=${intersection("quad_pick.view_clip","quad_pick.model")};
  if(hit.distance==1e30) { discard; }
  let clip=quad_camera.matrix*vec4f(hit.position,1);
  let depth=clip.z/clip.w;
  if(depth<0 || depth>1 || clip.w<=0 || (!quadFacing(in,hit,clip) && quad_camera.flags.x>0)) { discard; }
  if (outsideView(quad_pick.view_clip,(quad_pick.model*vec4f(hit.position,1)).xyz)) { discard; }
  return QuadPickResult(vec2u(quad_pick.id.x,0),depth);
}

@fragment fn fs_shadow_quad(in:QuadProxy)->@builtin(frag_depth) f32 {
  let hit=${intersection("ViewClip(vec4f(0),vec4f(0))","quad_camera.matrix")};
  if(hit.distance==1e30) { discard; }
  let clip=quad_camera.matrix*vec4f(hit.position,1);
  let depth=clip.z/clip.w;
  if(depth<0 || depth>1 || clip.w<=0) { discard; }
  return depth;
}

@fragment fn fs_quad_coordinate_depth(in:QuadProxy)->@builtin(frag_depth) f32 {
  let hit=${intersection("sc.view_clip","sc.model")};
  if(hit.distance==1e30) { discard; }
  if (outsideView(sc.view_clip,(sc.model*vec4f(hit.position,1)).xyz)) { discard; }
  let raw=quad_camera.matrix*vec4f(hit.position,1);
  let clip=applyDepthOffset(raw);
  let depth=clip.z/clip.w;
  let front=quadFacing(in,hit,raw);
  let faceAlpha=select(sc.back_face_alpha,sc.front_face_alpha,front);
  if(depth<0 || depth>1 || clip.w<=0 || (!front && quad_camera.flags.x>0) || faceAlpha<=0) { discard; }
  let k=in.cell*4u;
  let low=mix(quadColor(quad_cells[k]).a,quadColor(quad_cells[k+1u]).a,hit.uv.x);
  let high=mix(quadColor(quad_cells[k+3u]).a,quadColor(quad_cells[k+2u]).a,hit.uv.x);
  if(mix(low,high,hit.uv.y)*faceAlpha*sc.alpha_mul<=0) { discard; }
  return depth;
}
`;
  }

  var PICK_UB_SIZE = 176; // two matrices, object ID and two clip bounds
  var SAMPLE_COUNT = 4;

  var M = null;
  function faceMask(styles, index) {
    const code=Array.isArray(styles) ? styles[index] : styles;
    return code==="hatch" ? 1 : code==="crosshatch" ? 2 : code==="dots" ? 3 : 0;
  }

  // Keep the vertex and index ABI intact. The first instance supplies a
  // flat mask for a contiguous run of non-instanced triangles.
  function drawFaces(pass, mesh, count, instances) {
    const styles=mesh.face_style;
    if (!styles || mesh.instance_kind || mesh.topology!=="triangle-list") {
      pass.drawIndexed(count,instances,0,0,0);
      return;
    }
    for (let start=0; start<count;) {
      const mask=faceMask(styles,start/3);
      let end=start+3;
      while (end<count && faceMask(styles,end/3)===mask) end+=3;
      pass.drawIndexed(end-start,1,start,0,mask);
      start=end;
    }
  }

  // Analytic grids draw a single instance per pair of source triangles.
  // Append one coverage code per cell, leaving the shared indices untouched.
  function quadCells(indices, styles) {
    if (!styles) return indices;
    const cells=new Uint32Array(indices.length+indices.length/4);
    cells.set(indices);
    for (let i=0;i<indices.length/4;i++) cells[indices.length+i]=faceMask(styles,2*i);
    return cells;
  }

  function getMath() {
    if (!M) { M = global.VfGeomMath; }
    if (!M) { throw new Error("VfGeomMath not loaded"); }
    return M;
  }

  function smoothstep(edge0, edge1, x) {
    var t = Math.max(0, Math.min(1, (Number(x) - Number(edge0)) / Math.max(1e-6, Number(edge1) - Number(edge0))));
    return t * t * (3 - (2 * t));
  }

  function segmentIntersectsAabb(start, end, min, max) {
    var dir = [
      Number(end[0]) - Number(start[0]),
      Number(end[1]) - Number(start[1]),
      Number(end[2]) - Number(start[2])
    ];
    var tMin = 0.0;
    var tMax = 1.0;
    for (var axis = 0; axis < 3; axis += 1) {
      var s = Number(start[axis]);
      var d = Number(dir[axis]);
      var lo = Number(min[axis]);
      var hi = Number(max[axis]);
      if (Math.abs(d) < 1e-8) {
        if (s < lo || s > hi) { return false; }
        continue;
      }
      var invD = 1.0 / d;
      var t0 = (lo - s) * invD;
      var t1 = (hi - s) * invD;
      if (t0 > t1) {
        var tmp = t0; t0 = t1; t1 = tmp;
      }
      tMin = Math.max(tMin, t0);
      tMax = Math.min(tMax, t1);
      if (tMax < tMin) { return false; }
    }
    return tMax > 1e-4 && tMin < (1.0 - 1e-4);
  }

  function lightOccludedByBoxes(cameraPos, lightPos, occluders) {
    var items = Array.isArray(occluders) ? occluders : [];
    for (var i = 0; i < items.length; i += 1) {
      var mesh = items[i];
      if (!mesh || String(mesh.kind || "") !== "cube") { continue; }
      var center = mesh.center || [0, 0, 0];
      var half = Number(mesh.size || 1.0) * 0.5;
      var min = [Number(center[0]) - half, Number(center[1]) - half, Number(center[2]) - half];
      var max = [Number(center[0]) + half, Number(center[1]) + half, Number(center[2]) + half];
      if (segmentIntersectsAabb(cameraPos, lightPos, min, max)) { return true; }
    }
    return false;
  }

  function projectWorldToNdc(mvp, point) {
    var x = Number(point[0]), y = Number(point[1]), z = Number(point[2]);
    var cx =
      (mvp[0] * x) + (mvp[4] * y) + (mvp[8] * z) + mvp[12];
    var cy =
      (mvp[1] * x) + (mvp[5] * y) + (mvp[9] * z) + mvp[13];
    var cz =
      (mvp[2] * x) + (mvp[6] * y) + (mvp[10] * z) + mvp[14];
    var cw =
      (mvp[3] * x) + (mvp[7] * y) + (mvp[11] * z) + mvp[15];
    if (!(cw > 1e-6)) { return null; }
    return [cx / cw, cy / cw, cz / cw];
  }

  // Estimate the source footprint from bounded geometry samples after camera projection.
  function projectedEmitterFootprint(mvp, light, ndc, width, height) {
    var count = 0, meanX = 0, meanY = 0, xx = 0, yy = 0, xy = 0;
    var positions = [];
    for (var point of light.flare_points || []) {
      var projected = projectWorldToNdc(mvp, point);
      if (!projected) { continue; }
      var x = (projected[0] - ndc[0]) * width * 0.5;
      var y = (projected[1] - ndc[1]) * height * 0.5;
      positions.push([x, y]);
      count++;
      var dx = x - meanX, dy = y - meanY;
      meanX += dx / count;
      meanY += dy / count;
      xx += dx * (x - meanX); yy += dy * (y - meanY); xy += dx * (y - meanY);
    }
    var spread = Math.hypot(xx - yy, 2 * xy);
    var angle = spread > 0.0001 ? 0.5 * Math.atan2(2 * xy, xx - yy) : 0;
    var padding = light.flare_radius
      ? projectedWorldRadiusPx(mvp, light.pos, light.flare_radius, width, height) : 0;
    var cos = Math.cos(angle), sin = Math.sin(angle), major = 0, minor = 0;
    for (var position of positions) {
      major = Math.max(major, Math.abs(position[0] * cos + position[1] * sin));
      minor = Math.max(minor, Math.abs(-position[0] * sin + position[1] * cos));
    }
    return {major:Math.max(1, major + padding), minor:Math.max(1, minor + padding), angle:angle};
  }

  function projectedWorldRadiusPx(mvp, center, radiusWorld, width, height) {
    var radius = Math.max(0.0, Number(radiusWorld || 0.0) || 0.0);
    if (!(radius > 0.0)) { return 0.0; }
    var base = projectWorldToNdc(mvp, center);
    if (!base) { return 0.0; }
    var axes = [
      [radius, 0.0, 0.0],
      [0.0, radius, 0.0],
      [0.0, 0.0, radius]
    ];
    var best = 0.0;
    for (var i = 0; i < axes.length; i += 1) {
      var axis = axes[i];
      var p = projectWorldToNdc(mvp, [
        Number(center[0]) + axis[0],
        Number(center[1]) + axis[1],
        Number(center[2]) + axis[2]
      ]);
      if (!p) { continue; }
      var dx = (p[0] - base[0]) * 0.5 * Number(width || 0);
      var dy = (p[1] - base[1]) * 0.5 * Number(height || 0);
      best = Math.max(best, Math.sqrt((dx * dx) + (dy * dy)));
    }
    return best;
  }

  function frameCameraMatrices(camera, aspect, mathApi) {
    var Mm = mathApi || Math3D;
    var cam = camera || {};
    var pos = cam.pos || [0, 0, 5];
    var target = cam.target || [0, 0, 0];
    var up = cam.up || [0, 1, 0];
    var projMat;
    var viewMat;
    if (cam && Array.isArray(cam.projection_matrix) && cam.projection_matrix.length === 16 && (cam._mirrorDebug || cameraProjectionMatrixMatchesRenderAspect(cam, aspect))) {
      projMat = new Float32Array(cam.projection_matrix);
    } else if (String(cam && cam.projection || "").toLowerCase() === "orthographic") {
      var orthoScale = Math.max(1e-6, Number(cam.ortho_scale || 2.5) || 2.5);
      var halfWidth = orthoScale * aspect * (Number(cam.ortho_x_factor) || 1);
      projMat = Mm.mat4OrthoZ01(-halfWidth, halfWidth, -orthoScale, orthoScale, 0.05, 500);
    } else {
      var fov = cam.fov !== undefined ? cam.fov : 45;
      projMat = Mm.mat4PerspectiveZ01((Number(fov) || 45) * Math.PI / 180, aspect, cam?.zoom_near ?? 0.05, 500);
    }
    if (cam && cam.flip_x === true) {
      projMat[0] = -projMat[0];
      projMat[4] = -projMat[4];
      projMat[8] = -projMat[8];
      projMat[12] = -projMat[12];
    }
    if (cam && Array.isArray(cam.view_matrix) && cam.view_matrix.length === 16) {
      viewMat = new Float32Array(cam.view_matrix);
    } else {
      viewMat = mat4LookAt(pos, target, up);
    }
    return {
      pos: pos,
      target: target,
      up: up,
      projection: projMat,
      view: viewMat,
      mvp: Mm.mat4Mul(projMat, viewMat)
    };
  }

  // Uniform buffer: scene + shadows + procedural texture params.
  // The WGSL Scene uniform ends after the 16 planar wall vectors.
  var UB_SIZE = 4376 * Float32Array.BYTES_PER_ELEMENT;
  var SHADOW_UB_SIZE = 192;

  // Legacy names all normalize to the single renderer lighting path.
  var LIGHT_MODELS = { flat: 2, lambert: 2, blinn_phong: 2, phong: 2 };

  // ---------------------------------------------------------------------------
  // Shared device (one per page; requestDevice() limit in WebView2)
  // ---------------------------------------------------------------------------
  var sharedWgpu = null;
  var sharedWgpuPromise = null;

  async function logShaderCompilationInfo(module, label) {
    if (!module || typeof module.getCompilationInfo !== "function") { return; }
    try {
      var info = await module.getCompilationInfo();
      if (!info || !Array.isArray(info.messages) || !info.messages.length) { return; }
      for (var i = 0; i < info.messages.length; i += 1) {
        var msg = info.messages[i] || {};
        var level = String(msg.type || "info").toLowerCase();
        var prefix = "[shader " + String(label || "module") + "] ";
        var details = prefix +
          (msg.lineNum != null ? ("line " + msg.lineNum + ":" + (msg.linePos != null ? msg.linePos : 0) + " ") : "") +
          String(msg.message || "");
        wlog(level === "error" ? "error" : (level === "warning" ? "warn" : "info"), details);
      }
    } catch (err) {
      wlog("warn", "[shader " + String(label || "module") + "] compilation info unavailable: " + (err && err.message ? err.message : String(err)));
    }
  }

  function getSharedWgpu() {
    if (sharedWgpu) { return Promise.resolve(sharedWgpu); }
    if (sharedWgpuPromise) { return sharedWgpuPromise; }
    if (!navigator.gpu) {
      wlog("error", "navigator.gpu missing — need WebView2/Chrome with --enable-unsafe-webgpu.");
      return Promise.resolve(null);
    }
    sharedWgpuPromise = (async function () {
      try {
        wlog("info", "getSharedWgpu: requestAdapter…");
        // Keep the platform instance and adapter with their device/pipelines.
        // Their owner must outlive every renderer and queued GPU operation.
        var gpu = navigator.gpu;
        var adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
        if (!adapter) { wlog("error", "requestAdapter() null"); sharedWgpuPromise = null; return null; }
        wlog("info", "getSharedWgpu: requestDevice…");
        var device = await adapter.requestDevice({requiredLimits:{
          maxBufferSize:adapter.limits.maxBufferSize,
          maxStorageBufferBindingSize:adapter.limits.maxStorageBufferBindingSize
        }});
        device.lost.then(function (info) {
          wlog("error", "GPUDevice.lost: " + (info && info.message ? info.message : String(info)));
          sharedWgpu = null; sharedWgpuPromise = null;
        });
        try {
          device.addEventListener("uncapturederror", function (ev) {
            var err = ev && ev.error;
            wlog("error", "uncapturederror: " + (err && err.message ? err.message : String(err)));
          });
        } catch (e) {}
        var format = navigator.gpu.getPreferredCanvasFormat();
        wlog("info", "format: " + format);
        var mod = device.createShaderModule({ code: SHADER, label: "vf-geom-main" });
        var flareMod = device.createShaderModule({ code: FLARE_SHADER, label: "vf-geom-flare" });
        logShaderCompilationInfo(mod, "vf-geom-main");
        logShaderCompilationInfo(flareMod, "vf-geom-flare");

        // Vertex buffer layout: stride=40, pos@0, normal@12, color@24
        var vbufDesc = {
          arrayStride: 40,
          stepMode: "vertex",
          attributes: [
            { format: "float32x3", offset:  0, shaderLocation: 0 }, // pos
            { format: "float32x3", offset: 12, shaderLocation: 1 }, // normal
            { format: "float32x4", offset: 24, shaderLocation: 2 }, // color
          ],
        };
        var sphereInstDesc = {
          arrayStride: 32,
          stepMode: "instance",
          attributes: [
            { format: "float32x4", offset:  0, shaderLocation: 3 },
            { format: "float32x4", offset: 16, shaderLocation: 4 },
          ],
        };
        var cylinderInstDesc = {
          arrayStride: 48,
          stepMode: "instance",
          attributes: [
            { format: "float32x4", offset:  0, shaderLocation: 3 },
            { format: "float32x4", offset: 16, shaderLocation: 4 },
            { format: "float32x4", offset: 32, shaderLocation: 5 },
          ],
        };
        var flareQuadDesc = {
          arrayStride: 8,
          stepMode: "vertex",
          attributes: [
            { format: "float32x2", offset: 0, shaderLocation: 0 }
          ],
        };
        var flareInstDesc = {
          arrayStride: 64,
          stepMode: "instance",
          attributes: [
            { format: "float32x4", offset:  0, shaderLocation: 1 },
            { format: "float32x4", offset: 16, shaderLocation: 2 },
            { format: "float32x4", offset: 32, shaderLocation: 3 },
            { format: "float32x4", offset: 48, shaderLocation: 4 }
          ],
        };

        var bindLayout = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
            {
              binding: 1,
              visibility: GPUShaderStage.FRAGMENT,
              sampler: { type: "filtering" },
            },
            {
              binding: 2,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "float" },
            },
            {
              binding: 3,
              visibility: GPUShaderStage.FRAGMENT,
              sampler: { type: "comparison" },
            },
            {
              binding: 4,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "depth" },
            },
            {
              binding: 5,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "depth" },
            },
            {
              binding: 6,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "depth" },
            },
            {
              binding: 7,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "depth" },
            },
            {
              binding: 8,
              visibility: GPUShaderStage.FRAGMENT,
              sampler: { type: "filtering" },
            },
            {
              binding: 9,
              visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: "float" },
            }
          ],
        });
        var clusteredLightBindLayout = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStage.FRAGMENT,
              buffer: { type: "read-only-storage" }
            },
            {
              binding: 1,
              visibility: GPUShaderStage.FRAGMENT,
              buffer: { type: "read-only-storage" }
            }
          ]
        });
        var plLayout = device.createPipelineLayout({ bindGroupLayouts: [bindLayout, clusteredLightBindLayout] });
        var shadowBindLayout = device.createBindGroupLayout({
          entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX,
            buffer: { type: "uniform" }
          }]
        });
        var shadowPlLayout = device.createPipelineLayout({ bindGroupLayouts: [shadowBindLayout] });

        var makeDesc = function (topo, cullMode, transparent, vertexEntry, buffers, blendMode, fragmentEntry, depthWriteOverride) {
          var targets = [{ format: format }];
          if (blendMode === "multiply") {
            targets = [{
              format: format,
              blend: {
                color: { srcFactor: "dst", dstFactor: "zero", operation: "add" },
                alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
              },
            }];
          } else if (blendMode === "additive") {
            targets = [{
              format: format,
              blend: {
                color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                alpha: { srcFactor: "one", dstFactor: "one", operation: "add" },
              },
            }];
          } else if (transparent) {
            targets = [{
              format: format,
              blend: {
                color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              },
            }];
          }
          var d = {
            layout: plLayout,
            vertex:   { module: mod, entryPoint: vertexEntry || "vs", buffers: buffers || [vbufDesc] },
            fragment: { module: mod, entryPoint: fragmentEntry || "fs", targets: targets },
            primitive: { topology: topo },
            multisample: { count: SAMPLE_COUNT },
            depthStencil: {
              depthWriteEnabled: depthWriteOverride === true ? true : ((transparent || blendMode === "multiply" || blendMode === "additive") ? false : true),
              depthCompare: "less",
              format: "depth24plus",
            },
          };
          if (cullMode) { d.primitive.cullMode = cullMode; }
          return d;
        };

        function createQuadPipeline(surface) {
          const layout=device.createBindGroupLayout({entries:[0,1,2].map(binding=>({
            binding,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:binding===2?"uniform":"read-only-storage"}
          }))});
          const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[bindLayout,clusteredLightBindLayout,layout]});
          const module=device.createShaderModule({code:SHADER+quadShader(surface),label:surface?"VKF symbolic surface":"VKF sampled bilinear quads"});
          function colorPipeline(transparent,blend,depthWrite) {
            const descriptor=makeDesc("triangle-strip",null,transparent,"vs_quad",[],blend,"fs_quad",depthWrite);
            descriptor.layout=pipelineLayout;
            descriptor.vertex.module=descriptor.fragment.module=module;
            return device.createRenderPipeline(descriptor);
          }
          return {layout,colorPipeline,variants:new Map(),pick(){
            return device.createRenderPipeline({
              layout:device.createPipelineLayout({bindGroupLayouts:[bindLayout,clusteredLightBindLayout,layout,pickBindLayout]}),
              vertex:{module,entryPoint:"vs_quad"},
              fragment:{module,entryPoint:"fs_pick_quad",targets:[{format:"rg32uint"}]},
              primitive:{topology:"triangle-strip"},
              depthStencil:{depthWriteEnabled:true,depthCompare:"less",format:"depth24plus"}
            });
          },coordinateDepth(){
            const region=device.createBindGroupLayout({entries:[{
              binding:1,visibility:GPUShaderStage.VERTEX,buffer:{type:"uniform"}
            }]});
            const queryLayout=device.createPipelineLayout({bindGroupLayouts:[bindLayout,clusteredLightBindLayout,
              layout,region]});
            const pipeline=device.createRenderPipeline({
              layout:queryLayout,
              vertex:{module,entryPoint:"vs_quad_coordinate"},
              fragment:{module,entryPoint:"fs_quad_coordinate_depth",targets:[]},
              primitive:{topology:"triangle-strip"},
              multisample:{count:SAMPLE_COUNT},
              depthStencil:{depthWriteEnabled:true,depthCompare:"less",format:"depth24plus"}
            });
            return {pipeline,region};
          },shadow(){
            const empty=device.createBindGroupLayout({entries:[]});
            const group=device.createBindGroup({layout:empty,entries:[]});
            const pipeline=device.createRenderPipeline({
              layout:device.createPipelineLayout({bindGroupLayouts:[empty,empty,layout]}),
              vertex:{module,entryPoint:"vs_quad"},
              fragment:{module,entryPoint:"fs_shadow_quad",targets:[]},
              primitive:{topology:"triangle-strip"},
              depthStencil:{depthWriteEnabled:true,depthCompare:"less",format:"depth32float",
                depthBias:3,depthBiasSlopeScale:1.5,depthBiasClamp:0}
            });
            return {pipeline,group};
          }};
        }
        var pipeTri, pipeTriCull, pipeLine, pipeTriAlpha, pipeTriAlphaCull, pipeTriAlphaDepth, pipeTriMultiply, pipeTriAdditive, pipeSphereInst, pipeCylinderInst, pipePointImpostor, pipePointImpostorDepth, pipeLineImpostor, pipeLineImpostorDepth, pipeFlare, pipeShadow0, pipeShadow1;
        pipeTri  = device.createRenderPipeline(makeDesc("triangle-list"));
        pipeTriCull = device.createRenderPipeline(makeDesc("triangle-list", "back"));
        pipeLine = device.createRenderPipeline(makeDesc("line-list"));
        pipeTriAlpha = device.createRenderPipeline(makeDesc("triangle-list", null, true));
        pipeTriAlphaCull = device.createRenderPipeline(makeDesc("triangle-list", "back", true));
        pipeTriMultiply = device.createRenderPipeline(makeDesc("triangle-list", null, false, null, null, "multiply"));
        pipeTriAdditive = device.createRenderPipeline(makeDesc("triangle-list", null, false, null, null, "additive"));
        pipeSphereInst = device.createRenderPipeline(
          makeDesc("triangle-list", null, false, "vs_sphere_instance", [vbufDesc, sphereInstDesc])
        );
        pipeCylinderInst = device.createRenderPipeline(
          makeDesc("triangle-list", null, false, "vs_cylinder_instance", [vbufDesc, cylinderInstDesc])
        );
        const pipePixel=device.createRenderPipeline(
          makeDesc("point-list",null,false,"vs_pixel",[{...sphereInstDesc,stepMode:"vertex"}],"additive","fs_pixel",false));
        pipePointImpostor = device.createRenderPipeline(
          makeDesc("triangle-list", null, true, "vs_point_impostor", [vbufDesc, sphereInstDesc], null, "fs_point_impostor")
        );
        pipePointImpostorDepth = device.createRenderPipeline(
          makeDesc("triangle-list", null, true, "vs_point_impostor", [vbufDesc, sphereInstDesc], null, "fs_point_impostor", true)
        );
        pipeLineImpostor = device.createRenderPipeline(
          makeDesc("triangle-list", null, true, "vs_line_impostor", [vbufDesc, cylinderInstDesc], null, "fs_line_impostor")
        );
        pipeLineImpostorDepth = device.createRenderPipeline(
          makeDesc("triangle-list", null, true, "vs_line_impostor", [vbufDesc, cylinderInstDesc], null, "fs_line_impostor", true)
        );
        pipeFlare = device.createRenderPipeline({
          layout: "auto",
          vertex: { module: flareMod, entryPoint: "vs_flare", buffers: [flareQuadDesc, flareInstDesc] },
          fragment: { module: flareMod, entryPoint: "fs_flare", targets: [{
            format: format,
            blend: {
              color: { srcFactor: "one", dstFactor: "one", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one", operation: "add" }
            }
          }]},
          primitive: { topology: "triangle-strip" },
          multisample: { count: SAMPLE_COUNT },
        });
        pipeTriAlphaDepth = device.createRenderPipeline({
          layout: plLayout,
          vertex:   { module: mod, entryPoint: "vs", buffers: [vbufDesc] },
          fragment: { module: mod, entryPoint: "fs", targets: [{
            format: format,
            blend: {
              color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            },
          }] },
          primitive: { topology: "triangle-list" },
          multisample: { count: SAMPLE_COUNT },
          depthStencil: { depthWriteEnabled: true, depthCompare: "less", format: "depth24plus" },
        });
        // Picking pipeline — writes rg32uint (object_id, prim_index)
        var pickMod = device.createShaderModule({ code: PICK_SHADER, label: "vf-geom-pick" });
        logShaderCompilationInfo(pickMod, "vf-geom-pick");
        var shadowMod = device.createShaderModule({ code: SHADOW_SHADER, label: "vf-geom-shadow" });
        logShaderCompilationInfo(shadowMod, "vf-geom-shadow");
        pipeShadow0 = device.createRenderPipeline({
          layout: shadowPlLayout,
          vertex: { module: shadowMod, entryPoint: "vs_shadow0", buffers: [vbufDesc] },
          primitive: { topology: "triangle-list", cullMode: "none" },
          depthStencil: {
            depthWriteEnabled: true,
            depthCompare: "less",
            format: "depth32float",
            depthBias: 3,
            depthBiasSlopeScale: 1.5,
            depthBiasClamp: 0.0
          }
        });
        pipeShadow1 = device.createRenderPipeline({
          layout: shadowPlLayout,
          vertex: { module: shadowMod, entryPoint: "vs_shadow1", buffers: [vbufDesc] },
          primitive: { topology: "triangle-list", cullMode: "none" },
          depthStencil: {
            depthWriteEnabled: true,
            depthCompare: "less",
            format: "depth32float",
            depthBias: 3,
            depthBiasSlopeScale: 1.5,
            depthBiasClamp: 0.0
          }
        });
        var pickBindLayout = device.createBindGroupLayout({
          entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: { type: "uniform" },
          }],
        });
        var pickPipeLayout = device.createPipelineLayout({ bindGroupLayouts: [pickBindLayout] });
        var pickPipeDesc = {
          layout: pickPipeLayout,
          vertex:   { module: pickMod, entryPoint: "vs_pick", buffers: [vbufDesc] },
          fragment: { module: pickMod, entryPoint: "fs_pick",
                      targets: [{ format: "rg32uint" }] },
          primitive: { topology: "triangle-list" },
          depthStencil: { depthWriteEnabled: true, depthCompare: "less", format: "depth24plus" },
        };
        var pipePick = device.createRenderPipeline(pickPipeDesc);
        var pipePickLineImpostor = device.createRenderPipeline({
          ...pickPipeDesc,
          layout: plLayout,
          vertex: {module:mod, entryPoint:"vs_line_impostor", buffers:[vbufDesc,cylinderInstDesc]},
          fragment: {module:mod, entryPoint:"fs_pick_line_impostor", targets:[{format:"rg32uint"}]},
        });
        var pipePickPointImpostor = device.createRenderPipeline({
          ...pickPipeDesc,
          layout: plLayout,
          vertex: {module:mod, entryPoint:"vs_point_impostor", buffers:[vbufDesc,sphereInstDesc]},
          fragment: {module:mod, entryPoint:"fs_pick_point_impostor", targets:[{format:"rg32uint"}]},
        });
        var flareQuadData = new Float32Array([
          -1, -1,
           1, -1,
          -1,  1,
           1,  1
        ]);
        var flareQuadBuf = device.createBuffer({
          size: flareQuadData.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        device.queue.writeBuffer(flareQuadBuf, 0, flareQuadData);
        var surfaceSampler = device.createSampler({
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge"
        });
        var defaultSurfaceTex = device.createTexture({
          size: { width: 1, height: 1, depthOrArrayLayers: 1 },
          format: format,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        device.queue.writeTexture(
          { texture: defaultSurfaceTex },
          new Uint8Array([255, 255, 255, 255]),
          { bytesPerRow: 4, rowsPerImage: 1 },
          { width: 1, height: 1, depthOrArrayLayers: 1 }
        );
        var defaultSurfaceView = defaultSurfaceTex.createView();
        var fontSampler = device.createSampler({
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge"
        });
        var chessFontAtlas = await createChessFontAtlas(device);
        var shadowSampler = device.createSampler({
          compare: "less-equal",
          magFilter: "linear",
          minFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge"
        });
        var defaultShadowTex = device.createTexture({
          size: { width: 1, height: 1, depthOrArrayLayers: 1 },
          format: "depth32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
        });
        var defaultShadowView = defaultShadowTex.createView();
        var frameBlitBindLayout = device.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
          ]
        });
        var frameBlitPipeLayout = device.createPipelineLayout({ bindGroupLayouts: [frameBlitBindLayout] });
        var frameBlitMod = device.createShaderModule({ code: FRAME_BLIT_SHADER, label: "vf-geom-frame-blit" });
        logShaderCompilationInfo(frameBlitMod, "vf-geom-frame-blit");
        var pipeFrameBlit = device.createRenderPipeline({
          layout: frameBlitPipeLayout,
          vertex: { module: frameBlitMod, entryPoint: "vs_blit" },
          fragment: { module: frameBlitMod, entryPoint: "fs_blit", targets: [{ format: format }] },
          primitive: { topology: "triangle-strip" }
        });
        sharedWgpu = {
          gpu, adapter, device, format, bindLayout, createQuadPipeline,
          pipeTri, pipeTriCull, pipeLine, pipeTriAlpha, pipeTriAlphaCull, pipeTriAlphaDepth, pipeTriMultiply, pipeTriAdditive,
          pipeSphereInst, pipeCylinderInst, pipePointImpostor, pipePointImpostorDepth, pipeLineImpostor, pipeLineImpostorDepth, pipePixel, pipeFlare, flareQuadBuf,
          surfaceSampler, defaultSurfaceView, fontSampler, chessFontAtlas, shadowSampler, defaultShadowView,
          clusteredLightBindLayout,
          pipeShadow0, pipeShadow1, shadowBindLayout,
          pipePick, pipePickLineImpostor, pipePickPointImpostor, pickBindLayout,
          frameBlitBindLayout, pipeFrameBlit
        };
        wlog("info", "getSharedWgpu: OK");
        return sharedWgpu;
      } catch (err) {
        var st = err && err.stack ? err.stack : "";
        wlog("error", "getSharedWgpu failed: " + (err && err.message ? err.message : err) + (st ? "\n" + st : ""));
        sharedWgpu = null; sharedWgpuPromise = null;
        throw err;
      }
    })();
    return sharedWgpuPromise;
  }

  // ---------------------------------------------------------------------------
  // Build scene uniform buffer (560 bytes)
  // ---------------------------------------------------------------------------
  function buildUniform(mvp, model, camera, lights, lightModel, alphaMul, meshLike, cameraForward, receiverMesh) {
    var buf = new ArrayBuffer(UB_SIZE);
    var f32 = new Float32Array(buf);
    var u32 = new Uint32Array(buf);

    // mvp (16 f32 @ offset 0)
    for (var i = 0; i < 16; i++) { f32[i] = mvp[i]; }
    // model (16 f32 @ offset 16)
    for (var i = 0; i < 16; i++) { f32[16 + i] = model[i]; }

    // cam_pos (3 f32 @ offset 32)
    f32[32] = camera[0]; f32[33] = camera[1]; f32[34] = camera[2];
    f32[35] = meshLike?.face_side_alpha?.front ?? 1;

    // light0_pos (3 f32 @ offset 36)
    lights = (lights || []).map(function (light) {
      return light && light.emission_owner && light.emission_owner === lightingOwnerKey(receiverMesh || meshLike)
        ? Object.assign({}, light, {intensity: 0}) : light;
    });
    var lp0 = lights && lights.length ? lights[0].pos : [0, 10, 10];
    f32[36] = lp0[0]; f32[37] = lp0[1]; f32[38] = lp0[2];
    f32[39] = meshLike?.face_side_alpha?.back ?? 1;

    // light0_color (4 f32 @ offset 40)
    var lc0 = lights && lights.length ? lights[0].color_f32 : [1, 1, 1, 1];
    f32[40] = lc0[0]; f32[41] = lc0[1]; f32[42] = lc0[2]; f32[43] = lc0[3];

    // light1_pos (3 f32 @ offset 44)
    var lp1 = lights && lights.length > 1 ? lights[1].pos : [0, 10, 10];
    f32[44] = lp1[0]; f32[45] = lp1[1]; f32[46] = lp1[2]; f32[47] = 0;

    // light1_color (4 f32 @ offset 48)
    var lc1 = lights && lights.length > 1 ? lights[1].color_f32 : [0, 0, 0, 1];
    f32[48] = lc1[0]; f32[49] = lc1[1]; f32[50] = lc1[2]; f32[51] = lc1[3];

    // light0_dir_intensity (4 f32 @ offset 52)
    var ld0 = lights && lights.length ? lights[0].direction_f32 : [0, 0, -1];
    f32[52] = ld0[0]; f32[53] = ld0[1]; f32[54] = ld0[2];
    f32[55] = lights && lights.length ? (Number(lights[0].intensity) || 0) : 0;

    // light1_dir_intensity (4 f32 @ offset 56)
    var ld1 = lights && lights.length > 1 ? lights[1].direction_f32 : [0, 0, -1];
    f32[56] = ld1[0]; f32[57] = ld1[1]; f32[58] = ld1[2];
    f32[59] = lights && lights.length > 1 ? (Number(lights[1].intensity) || 0) : 0;

    // light0_spot_params (4 f32 @ offset 60)
    f32[60] = lights && lights.length ? (Number(lights[0].inner_cone_cos) || -1) : -1;
    f32[61] = lights && lights.length ? (Number(lights[0].outer_cone_cos) || -1) : -1;
    f32[62] = lights && lights.length ? (Number(lights[0].range) || 0) : 0;
    f32[63] = lights && lights.length ? (Number(lights[0].kind_code) || 0) : 0;

    // light1_spot_params (4 f32 @ offset 64)
    f32[64] = lights && lights.length > 1 ? (Number(lights[1].inner_cone_cos) || -1) : -1;
    f32[65] = lights && lights.length > 1 ? (Number(lights[1].outer_cone_cos) || -1) : -1;
    f32[66] = lights && lights.length > 1 ? (Number(lights[1].range) || 0) : 0;
    f32[67] = lights && lights.length > 1 ? (Number(lights[1].kind_code) || 0) : 0;

    // light_count, light_model, alpha_mul
    u32[68] = Math.min(4, lights && lights.length ? lights.length : 0);
    u32[69] = lightModel;
    f32[70] = Number(alphaMul);
    if (!Number.isFinite(f32[70])) { f32[70] = 1.0; }
    var defaultSurfaceKey = meshLike?.mode3d !== false &&
      lights?.[0]?.id === "__vf_default_key";
    var receiveShadow = !defaultSurfaceKey && !(meshLike && meshLike.receives_shadow === false);
    if (meshLike && meshLike.transparent === true && meshLike.receives_shadow !== true) {
      receiveShadow = false;
    }
    var unlitMaterial = meshLike && (meshLike.receives_lighting === false || meshLike.no_lighting === true);
    u32[71] = (receiveShadow ? 1 : 0) | (unlitMaterial ? 2 : 0) | (defaultSurfaceKey ? 4 : 0);
    u32[72] = 0;
    f32[73] = 0.0;
    f32[74] = 0.0;
    var specularStrength = Number(meshLike && meshLike.specular_strength == null ? 1.0 : meshLike.specular_strength);
    f32[75] = Number.isFinite(specularStrength) ? Math.max(0.0, Math.min(4.0, specularStrength)) : 1.0;
    function writePlanarContactOccluder(base, occluder) {
      for (var clear = 0; clear < 128; clear += 1) {
        f32[base + clear] = 0.0;
      }
      if (!occluder || typeof occluder !== "object") { return; }
      // Negative tag distinguishes up to 15 min/max pairs from a planar aperture.
      if (occluder.boxes) {
        f32[base+3] = -occluder.boxes.length;
        occluder.boxes.forEach(([lo,hi],i) => {
          f32.set(lo, base+4+i*8);
          f32.set(hi, base+8+i*8);
        });
        return;
      }
      var packet = requirePlanarPacket(occluder, "planar contact occluder");
      var planePoint = packet.planePoint;
      var planeNormal = packet.planeNormal;
      var uAxis = packet.uAxis;
      var vAxis = packet.vAxis;
      var points = packet.points;
      var count = Math.min(MAX_LIGHT_APERTURE_POINTS, points.length);
      f32[base + 0] = Number(planePoint[0]) || 0.0;
      f32[base + 1] = Number(planePoint[1]) || 0.0;
      f32[base + 2] = Number(planePoint[2]) || 0.0;
      f32[base + 3] = Math.max(0.0, Number(occluder.contact_mode || 0.0) || 0.0);
      f32[base + 4] = Number(planeNormal[0]) || 0.0;
      f32[base + 5] = Number(planeNormal[1]) || 0.0;
      f32[base + 6] = Number(planeNormal[2]) || 1.0;
      f32[base + 8] = Number(uAxis[0]) || 0.0;
      f32[base + 9] = Number(uAxis[1]) || 0.0;
      f32[base + 10] = Number(uAxis[2]) || 0.0;
      f32[base + 12] = Number(vAxis[0]) || 0.0;
      f32[base + 13] = Number(vAxis[1]) || 0.0;
      f32[base + 14] = Number(vAxis[2]) || 0.0;
      f32[base + 16] = 1.0;
      f32[base + 17] = count;
      f32[base + 18] = Math.max(0.0, Number(occluder.clip_epsilon || 0.0) || 0.0);
      f32[base + 19] = Math.max(f32[base + 18], Number(occluder.contact_band || 0.08) || 0.08);
      for (var pointIndex = 0; pointIndex < count; pointIndex += 1) {
        var point = points[pointIndex];
        var pointBase = base + 20 + (pointIndex * 4);
        f32[pointBase + 0] = Number(point[0]) || 0.0;
        f32[pointBase + 1] = Number(point[1]) || 0.0;
      }
    }
    writePlanarContactOccluder(76, meshLike && meshLike.shadow_contact0);
    writePlanarContactOccluder(204, meshLike && meshLike.shadow_contact1);
    var surfaceSystem = meshLike && meshLike.surface_system && typeof meshLike.surface_system === "object"
      ? meshLike.surface_system
      : null;
    var texture = meshLike && meshLike.texture && typeof meshLike.texture === "object"
      ? meshLike.texture
      : null;
    var textureKind = 0.0;
    var fixedSurfaceTextureKind = 0.0;
    var surfaceTextureReady = textureKind > 3.5 && meshLike && meshLike._surfaceTextureReady === true;
    var screenHostIsPlanar = isPlanarScreenHost(meshLike);
    function proceduralTextureKindCode(textureSpec) {
      var rawKind = String(textureSpec && textureSpec.kind || "").toLowerCase().trim();
      if (rawKind === "checker") { return textureSpec.space === "body" ? 3.375 : 1.0; }
      if (rawKind === "stripes") { return 2.0; }
      // The geometry prepass can precede asynchronous typesetting.
      if (rawKind === "latex") { return textureSpec.ink ? 2.5 : 0.0; }
      if (rawKind === "dice") { return 3.0; }
      if (rawKind === "chess_board") { return 5.0; }
      if (rawKind === "filament") { return 3.4375; }
      if (rawKind === "water") { return 3.40625; }
      if (rawKind === "stone") { return 3.5; }
      if (rawKind === "grass") { return 3.25; }
      return 0.0;
    }
    if (surfaceSystem) {
      var surfaceKind = String(surfaceSystem.kind || "").toLowerCase().trim();
      if (surfaceKind === "screen" && screenHostIsPlanar) {
        fixedSurfaceTextureKind = texture ? proceduralTextureKindCode(texture) : 0.0;
        textureKind = 4.0;
      }
    } else if (texture) {
      textureKind = proceduralTextureKindCode(texture);
    }
    surfaceTextureReady = textureKind > 3.5 && meshLike && meshLike._surfaceTextureReady === true;
    if (textureKind > 3.5 && !surfaceTextureReady) {
      if (surfaceSystem && String(surfaceSystem.kind || "").toLowerCase().trim() === "screen" && screenHostIsPlanar) {
        surfaceTextureReady = false;
      } else {
        failFast("surface_system requires a ready offscreen surface texture");
      }
    }
    var surfaceHasBaseTexture = textureKind > 3.5 && texture && typeof texture === "object";
    var defaultScale = textureKind > 3.5 ? (surfaceHasBaseTexture ? [8.0, 8.0] : [0.0, 0.0]) : [8.0, 8.0];
    var scale = textureKind > 3.5
      ? (surfaceHasBaseTexture && Array.isArray(texture.scale)
          ? texture.scale
          : ((surfaceSystem && Array.isArray(surfaceSystem.scale)) ? surfaceSystem.scale : defaultScale))
      : ((texture && Array.isArray(texture.scale)) ? texture.scale : defaultScale);
    var sx = Number(scale[0]);
    var sy = Number(scale[1]);
    if (!(sx > 0)) { sx = defaultScale[0]; }
    if (!(sy > 0)) { sy = defaultScale[1]; }
    var systemWorld = surfaceSystem && surfaceSystem.world && typeof surfaceSystem.world === "object"
      ? surfaceSystem.world
      : null;
    var tileColorA = texture?.a_color ?? texture?.colors?.a ?? texture?.color_a;
    var tileColorB = texture?.b_color ?? texture?.colors?.b ?? texture?.color_b;
    var ca = parseColor(
      textureKind > 3.5
        ? (surfaceHasBaseTexture && tileColorA
            ? tileColorA
            : (systemWorld && systemWorld.background ? systemWorld.background : [0.0, 0.0, 0.0, 0.0]))
        : (texture && tileColorA ? tileColorA : [0.18, 0.22, 0.30, 1.0])
    );
    var cb = parseColor(
      textureKind > 3.5
        ? (surfaceHasBaseTexture && tileColorB
            ? tileColorB
            : (systemWorld && systemWorld.frame_color ? systemWorld.frame_color : [0.0, 0.0, 0.0, 0.0]))
        : (texture && tileColorB ? tileColorB : [0.90, 0.92, 0.98, 1.0])
    );
    var rotation = texture && Array.isArray(texture.rotation) ? texture.rotation : [0.0, 0.0, 0.0];
    var rx = Number(rotation[0]);
    var ry = Number(rotation[1]);
    var rz = Number(rotation[2]);
    if (!Number.isFinite(rx)) { rx = 0.0; }
    if (!Number.isFinite(ry)) { ry = 0.0; }
    if (!Number.isFinite(rz)) { rz = 0.0; }
    var graphWidthPx = texture && texture.graph_test === true
      ? Math.max(0.0, Number(texture.graph_width_px || 0.0))
      : 0.0;
    var surfaceTriangles = systemWorld && Array.isArray(systemWorld.triangles) ? systemWorld.triangles : [];
    var hasSurfaceTriangles = textureKind > 3.5 && surfaceTriangles.length > 0;
    f32[332] = ca[0]; f32[333] = ca[1]; f32[334] = ca[2]; f32[335] = ca[3];
    f32[336] = cb[0]; f32[337] = cb[1]; f32[338] = cb[2]; f32[339] = cb[3];
      f32[340] = textureKind;
      f32[341] = sx;
      f32[342] = sy;
      f32[343] = graphWidthPx;
      if (textureKind === 3.5) {
        f32[343] = ["gray-granite", "red-granite", "pale-quartzite", "dark-basalt", "warm-granite"].indexOf(texture.species);
      }
      if (textureKind > 3.5 && surfaceSystem) {
        var screenFlags = 0.0;
        if (surfaceSystem.reverse_facing === true) { screenFlags += 1.0; }
        if (surfaceSystem.flip_x === true) { screenFlags += 2.0; }
        if (surfaceSystem.flip_y === true || surfaceSystem._renderFlipV === true) { screenFlags += 4.0; }
        if (surfaceSystem._projective_texture === true) { screenFlags += 8.0; }
        if (surfaceSystem._window_surface === true) { screenFlags += 16.0; }
        screenFlags += Math.max(0.0, Math.min(7.0, fixedSurfaceTextureKind)) * 32.0;
        f32[343] = screenFlags;
      }
    var squareHighlights = surfaceSystem && Array.isArray(surfaceSystem.square_highlights)
      ? surfaceSystem.square_highlights
      : [];
    var squareHighlightBase = 356 + (MAX_SURFACE_TRIANGLES * 4 * 4);
    for (var squareHighlightIndex = 0; squareHighlightIndex < Math.min(64, squareHighlights.length); squareHighlightIndex += 1) {
      var squareHighlightColor = parseColor(squareHighlights[squareHighlightIndex] || [0.0, 0.0, 0.0, 0.0]);
      var squareHighlightOffset = squareHighlightBase + (squareHighlightIndex * 4);
      f32[squareHighlightOffset + 0] = squareHighlightColor[0];
      f32[squareHighlightOffset + 1] = squareHighlightColor[1];
      f32[squareHighlightOffset + 2] = squareHighlightColor[2];
      f32[squareHighlightOffset + 3] = squareHighlightColor[3];
    }
    if (hasSurfaceTriangles) {
      var surfaceCamera = surfaceSystem && surfaceSystem.camera && typeof surfaceSystem.camera === "object"
        ? surfaceSystem.camera
        : null;
      var surfaceCount = Math.min(MAX_SURFACE_TRIANGLES, surfaceTriangles.length);
      var surfaceCamPos = vec3Or(surfaceCamera && surfaceCamera.pos ? surfaceCamera.pos : (camera.position || [0.0, 0.0, 0.0]), [0.0, 0.0, 0.0]);
      var worldForward = normalizeVec3(
        surfaceCamera && surfaceCamera.target
          ? [
              Number(surfaceCamera.target[0] || 0.0) - Number((surfaceCamera.pos || [0, 0, 0])[0] || 0.0),
              Number(surfaceCamera.target[1] || 0.0) - Number((surfaceCamera.pos || [0, 0, 0])[1] || 0.0),
              Number(surfaceCamera.target[2] || 0.0) - Number((surfaceCamera.pos || [0, 0, 0])[2] || 0.0)
            ]
          : [0.0, 1.0, 0.0],
        [0.0, 1.0, 0.0]
      );
      var worldUp = normalizeVec3(surfaceCamera && surfaceCamera.up ? surfaceCamera.up : [0.0, 0.0, 1.0], [0.0, 0.0, 1.0]);
      var localForward = worldForward;
      var localUp = worldUp;
      f32[343] = Math.max(1e-4, Math.tan(((Number(surfaceCamera && surfaceCamera.fov || 34.0) || 34.0) * Math.PI / 180.0) * 0.5));
      f32[344] = surfaceCamPos[0];
      f32[345] = surfaceCamPos[1];
      f32[346] = surfaceCamPos[2];
      f32[347] = surfaceTextureReady ? 1.0 : 0.0;
      f32[348] = localForward[0];
      f32[349] = localForward[1];
      f32[350] = localForward[2];
      f32[351] = surfaceCount;
      f32[352] = localUp[0];
      f32[353] = localUp[1];
      f32[354] = localUp[2];
      f32[355] = meshLike && meshLike.no_backface_specular === true ? 1.0 : 0.0;
      var triABase = 356;
      var triBBase = triABase + (MAX_SURFACE_TRIANGLES * 4);
      var triCBase = triBBase + (MAX_SURFACE_TRIANGLES * 4);
      var triColorBase = triCBase + (MAX_SURFACE_TRIANGLES * 4);
      for (var mi = 0; mi < surfaceCount; mi += 1) {
        var tri = surfaceTriangles[mi] && typeof surfaceTriangles[mi] === "object" ? surfaceTriangles[mi] : {};
        var localA = vec3Or(tri.a, [0.0, 0.0, 0.0]);
        var localB = vec3Or(tri.b, [0.0, 0.0, 0.0]);
        var localC = vec3Or(tri.c, [0.0, 0.0, 0.0]);
        var triColor = parseColor(tri.color || [0.84, 0.86, 0.92, 1.0]);
        var aBase = triABase + (mi * 4);
        f32[aBase] = localA[0];
        f32[aBase + 1] = localA[1];
        f32[aBase + 2] = localA[2];
        f32[aBase + 3] = 1.0;
        var bBase = triBBase + (mi * 4);
        f32[bBase] = localB[0];
        f32[bBase + 1] = localB[1];
        f32[bBase + 2] = localB[2];
        f32[bBase + 3] = 1.0;
        var cBase = triCBase + (mi * 4);
        f32[cBase] = localC[0];
        f32[cBase + 1] = localC[1];
        f32[cBase + 2] = localC[2];
        f32[cBase + 3] = 1.0;
        var colorBase = triColorBase + (mi * 4);
        f32[colorBase] = triColor[0];
        f32[colorBase + 1] = triColor[1];
        f32[colorBase + 2] = triColor[2];
        f32[colorBase + 3] = triColor[3];
      }
    } else if (textureKind > 3.5) {
      var surfaceBounds = surfaceLocalBounds(meshLike);
      f32[344] = surfaceBounds.minX;
      f32[345] = surfaceBounds.minY;
      f32[346] = surfaceBounds.spanX;
      f32[347] = surfaceBounds.spanY;
      f32[348] = Number(surfaceBounds.uAxis && surfaceBounds.uAxis[0] || 0.0);
      f32[349] = Number(surfaceBounds.uAxis && surfaceBounds.uAxis[1] || 0.0);
      f32[350] = Number(surfaceBounds.uAxis && surfaceBounds.uAxis[2] || 0.0);
      f32[351] = surfaceTextureReady && surfaceSystem
        ? Math.max(0.0, Math.min(1.0, Number(surfaceSystem.reflectivity == null ? 1.0 : surfaceSystem.reflectivity) || 0.0))
        : 0.0;
      f32[352] = Number(surfaceBounds.vAxis && surfaceBounds.vAxis[0] || 0.0);
      f32[353] = Number(surfaceBounds.vAxis && surfaceBounds.vAxis[1] || 0.0);
      f32[354] = Number(surfaceBounds.vAxis && surfaceBounds.vAxis[2] || 0.0);
      f32[355] = meshLike && meshLike.no_backface_specular === true ? 1.0 : 0.0;
    } else {
      if (textureKind > 3.1 && textureKind < 3.4) {
        var roughness = Number(texture && texture.roughness == null ? 0.86 : texture.roughness);
        var bladeLength = Number(texture && texture.blade_length == null ? 1.18 : texture.blade_length);
        var clumpDensity = Number(texture && texture.clump_density == null ? 1.35 : texture.clump_density);
        var microShadow = Number(texture && texture.micro_shadow == null ? 0.72 : texture.micro_shadow);
        f32[344] = Number.isFinite(roughness) ? Math.max(0.0, Math.min(1.0, roughness)) : 0.86;
        f32[345] = Number.isFinite(bladeLength) ? Math.max(0.2, Math.min(4.0, bladeLength)) : 1.18;
        f32[346] = Number.isFinite(clumpDensity) ? Math.max(0.25, Math.min(6.0, clumpDensity)) : 1.35;
        f32[347] = Number.isFinite(microShadow) ? Math.max(0.0, Math.min(1.0, microShadow)) : 0.72;
      } else {
      f32[344] = rx;
      f32[345] = ry;
      f32[346] = rz;
      f32[347] = textureKind > 3.5 && systemWorld ? Math.max(0.2, Number(systemWorld.cube_size || 0.88)) : 0.0;
      var spinAxis = systemWorld && Array.isArray(systemWorld.spin_axis) ? systemWorld.spin_axis : [0.0, 1.0, 0.0];
      var spinAxisNorm = normalizeVec3(spinAxis, [0.0, 1.0, 0.0]);
      f32[344] = spinAxisNorm[0];
      f32[345] = spinAxisNorm[1];
      f32[346] = spinAxisNorm[2];
      f32[347] = surfaceTextureReady
        ? 1.0
        : (textureKind > 3.5 && systemWorld ? (Number(systemWorld.spin_angle || 0.0) || 0.0) : 0.0);
      }
    }

    if (textureKind === 2.5) {
      const mapping = latexSurfaceMapping(meshLike);
      f32.set(parseColor(texture.color || [1,1,1,1]),332);
      f32.set(mapping.size,341);
      f32.set(mapping.center,344);
      f32[347] = mapping.radius;
      f32.set(mapping.u,348);
      f32.set(mapping.v,352);
    }
    var projectorBase = 356 + (MAX_SURFACE_TRIANGLES * 4 * 4) + (64 * 4);
    for (var pi = 0; pi < 16; pi += 1) {
      f32[projectorBase + pi] = (pi % 5 === 0 ? 1.0 : 0.0);
    }
    var surfaceProjector = meshLike && Array.isArray(meshLike._surfaceProjectorMatrix)
      ? meshLike._surfaceProjectorMatrix
      : null;
    if (surfaceProjector && surfaceProjector.length === 16) {
      for (var spi = 0; spi < 16; spi += 1) {
        var spv = Number(surfaceProjector[spi]);
        f32[projectorBase + spi] = Number.isFinite(spv) ? spv : (spi % 5 === 0 ? 1.0 : 0.0);
      }
    } else if (textureKind > 3.5 && surfaceTextureReady) {
      for (var vpi = 0; vpi < 16; vpi += 1) {
        var vpv = Number(mvp && mvp[vpi]);
        f32[projectorBase + vpi] = Number.isFinite(vpv) ? vpv : (vpi % 5 === 0 ? 1.0 : 0.0);
      }
    }
    var lightApertureBase = projectorBase + 16;
    var lightApertureHeaderStride = 20;
    var lightAperturePointsStride = MAX_LIGHT_APERTURE_POINTS * 4;
    var lightAperturePointsBase = lightApertureBase + (2 * lightApertureHeaderStride);
    var shadowBase = lightAperturePointsBase + (2 * lightAperturePointsStride);
    var extraLightBase = shadowBase + 36;
    var extraLightApertureBase = extraLightBase + 32;
    var extraLightAperturePointsBase = extraLightApertureBase + (2 * lightApertureHeaderStride);
    var extraShadowBase = extraLightAperturePointsBase + (2 * lightAperturePointsStride);
    function finiteComponent(values, index, fallback) {
      var n = Number(values && values[index]);
      return Number.isFinite(n) ? n : fallback;
    }
    function writeExtraLight(lightIndex, lightValue) {
      var extraIndex = lightIndex - 2;
      var base = extraLightBase + (extraIndex * 16);
      var lp = lightValue ? lightValue.pos : [0, 10, 10];
      var lc = lightValue ? lightValue.color_f32 : [0, 0, 0, 1];
      var ld = lightValue ? lightValue.direction_f32 : [0, 0, -1];
      f32[base + 0] = finiteComponent(lp, 0, 0.0);
      f32[base + 1] = finiteComponent(lp, 1, 10.0);
      f32[base + 2] = finiteComponent(lp, 2, 10.0);
      f32[base + 3] = 0.0;
      f32[base + 4] = finiteComponent(lc, 0, 0.0);
      f32[base + 5] = finiteComponent(lc, 1, 0.0);
      f32[base + 6] = finiteComponent(lc, 2, 0.0);
      f32[base + 7] = finiteComponent(lc, 3, 1.0);
      f32[base + 8] = finiteComponent(ld, 0, 0.0);
      f32[base + 9] = finiteComponent(ld, 1, 0.0);
      f32[base + 10] = finiteComponent(ld, 2, -1.0);
      f32[base + 11] = lightValue ? (Number(lightValue.intensity) || 0.0) : 0.0;
      f32[base + 12] = lightValue ? (Number(lightValue.inner_cone_cos) || -1.0) : -1.0;
      f32[base + 13] = lightValue ? (Number(lightValue.outer_cone_cos) || -1.0) : -1.0;
      f32[base + 14] = lightValue ? (Number(lightValue.range) || 0.0) : 0.0;
      f32[base + 15] = lightValue ? (Number(lightValue.kind_code) || 0.0) : 0.0;
    }
    function writeLightAperture(lightIndex, lightValue) {
      var isExtraLight = lightIndex >= 2;
      var apertureIndex = isExtraLight ? (lightIndex - 2) : lightIndex;
      var base = (isExtraLight ? extraLightApertureBase : lightApertureBase) + (apertureIndex * lightApertureHeaderStride);
      var ptsBase = (isExtraLight ? extraLightAperturePointsBase : lightAperturePointsBase) + (apertureIndex * lightAperturePointsStride);
      for (var clear = 0; clear < lightApertureHeaderStride; clear += 1) {
        f32[base + clear] = 0.0;
      }
      for (var clearPt = 0; clearPt < lightAperturePointsStride; clearPt += 1) {
        f32[ptsBase + clearPt] = 0.0;
      }
      f32[base + 16] = Math.max(0.0, Number(lightValue && lightValue.source_radius || 0.0) || 0.0);
      f32[base + 17] = Math.max(0.0, Number(lightValue ? (lightValue.spread == null ? 1.0 : lightValue.spread) : 1.0) || 0.0);
      if (!lightValue || !lightValue.projected_aperture) {
        return;
      }
      var aperture = lightValue.projected_aperture;
      var packet = requirePlanarPacket(aperture, "projected light aperture");
      var planePoint = packet.planePoint;
      var planeNormal = packet.planeNormal;
      var uAxis = packet.uAxis;
      var vAxis = packet.vAxis;
      var points = packet.points;
      var count = Math.min(MAX_LIGHT_APERTURE_POINTS, points.length);
      f32[base + 0] = finiteComponent(planePoint, 0, 0.0);
      f32[base + 1] = finiteComponent(planePoint, 1, 0.0);
      f32[base + 2] = finiteComponent(planePoint, 2, 0.0);
      f32[base + 3] = finiteComponent(aperture.reflected_pos, 0, finiteComponent(lightValue.pos, 0, 0.0));
      f32[base + 4] = finiteComponent(planeNormal, 0, 0.0);
      f32[base + 5] = finiteComponent(planeNormal, 1, 0.0);
      f32[base + 6] = finiteComponent(planeNormal, 2, 1.0);
      f32[base + 7] = finiteComponent(aperture.reflected_pos, 1, finiteComponent(lightValue.pos, 1, 0.0));
      f32[base + 8] = finiteComponent(uAxis, 0, 0.0);
      f32[base + 9] = finiteComponent(uAxis, 1, 0.0);
      f32[base + 10] = finiteComponent(uAxis, 2, 0.0);
      f32[base + 11] = finiteComponent(aperture.reflected_pos, 2, finiteComponent(lightValue.pos, 2, 0.0));
      f32[base + 12] = finiteComponent(vAxis, 0, 0.0);
      f32[base + 13] = finiteComponent(vAxis, 1, 0.0);
      f32[base + 14] = finiteComponent(vAxis, 2, 0.0);
      f32[base + 18] = count;
      f32[base + 19] = Math.max(0.0, Number(aperture.clip_epsilon || 0.0) || 0.0);
      for (var pointIndex = 0; pointIndex < count; pointIndex += 1) {
        var point = points[pointIndex];
        var pointBase = ptsBase + (pointIndex * 4);
        f32[pointBase + 0] = finiteComponent(point, 0, 0.0);
        f32[pointBase + 1] = finiteComponent(point, 1, 0.0);
      }
    }
    writeExtraLight(2, lights && lights.length > 2 ? lights[2] : null);
    writeExtraLight(3, lights && lights.length > 3 ? lights[3] : null);
    writeLightAperture(0, lights && lights.length ? lights[0] : null);
    writeLightAperture(1, lights && lights.length > 1 ? lights[1] : null);
    writeLightAperture(2, lights && lights.length > 2 ? lights[2] : null);
    writeLightAperture(3, lights && lights.length > 3 ? lights[3] : null);
    function writeShadowMatrix(offset, matrix) {
      for (var mi = 0; mi < 16; mi += 1) {
        f32[offset + mi] = matrix && matrix.length === 16 ? Number(matrix[mi]) || 0.0 : (mi % 5 === 0 ? 1.0 : 0.0);
      }
    }
    writeShadowMatrix(shadowBase + 0, meshLike && meshLike.shadow_viewproj0);
    writeShadowMatrix(shadowBase + 16, meshLike && meshLike.shadow_viewproj1);
    f32[shadowBase + 32] = meshLike && meshLike.shadow_enabled0 ? 1.0 : 0.0;
    f32[shadowBase + 33] = Math.max(0.0, Number(meshLike && meshLike.shadow_bias0 || 0.0) || 0.0);
    f32[shadowBase + 34] = meshLike && meshLike.shadow_enabled1 ? 1.0 : 0.0;
    f32[shadowBase + 35] = Math.max(0.0, Number(meshLike && meshLike.shadow_bias1 || 0.0) || 0.0);
    writeShadowMatrix(extraShadowBase + 0, meshLike && meshLike.shadow_viewproj2);
    writeShadowMatrix(extraShadowBase + 16, meshLike && meshLike.shadow_viewproj3);
    f32[extraShadowBase + 32] = meshLike && meshLike.shadow_enabled2 ? 1.0 : 0.0;
    f32[extraShadowBase + 33] = Math.max(0.0, Number(meshLike && meshLike.shadow_bias2 || 0.0) || 0.0);
    f32[extraShadowBase + 34] = meshLike && meshLike.shadow_enabled3 ? 1.0 : 0.0;
    f32[extraShadowBase + 35] = Math.max(0.0, Number(meshLike && meshLike.shadow_bias3 || 0.0) || 0.0);
    var extraContactBase = extraShadowBase + 36;
    writePlanarContactOccluder(extraContactBase, meshLike && meshLike.shadow_contact2);
    writePlanarContactOccluder(extraContactBase + 128, meshLike && meshLike.shadow_contact3);
    var depthParamsBase = extraContactBase + 256;
    var authoredDepthOffset = Number(meshLike && meshLike.depth_offset);
    var automaticDepthOffset = Number(meshLike && meshLike._depthOrderOffset);
    var depthOffset = Number.isFinite(authoredDepthOffset)
      ? authoredDepthOffset
      : (Number.isFinite(automaticDepthOffset) ? automaticDepthOffset : 0.0);
    f32[depthParamsBase + 0] = Math.max(-0.001, Math.min(0.001, depthOffset));
    var clusteredCameraForward = normalizeVec3(cameraForward, [0.0, 0.0, -1.0]);
    f32[depthParamsBase + 1] = clusteredCameraForward[0];
    f32[depthParamsBase + 2] = clusteredCameraForward[1];
    f32[depthParamsBase + 3] = clusteredCameraForward[2];
    var materialBase = depthParamsBase + 4;
    var roughness = meshLike && meshLike.roughness;
    var reflectivity = meshLike && meshLike.reflectivity;
    var emissivity = meshLike && meshLike.emissivity;
    var emission = meshLike && meshLike.emission;
    var emitted = Array.isArray(emission) ? materialEmissionRgb(meshLike) : [0,0,0];
    f32[materialBase] = roughness == null ? -1.0 : Math.max(0, Math.min(1, Number(roughness)));
    f32[materialBase + 1] = reflectivity == null ? 1.0 : Math.max(0, Math.min(1, Number(reflectivity)));
    // Legacy gain multiplies the actual fragment's vertex/texture base, while
    // authored RGB is additive and independent of that base.
    f32[materialBase + 2] = emission == null || typeof emission === "number"
      ? Math.max(0, Number(emission == null ? emissivity : emission) || 0) : 0;
    f32[materialBase + 3] = Math.max(0, Number(meshLike && meshLike.optical_index) || 0);
    var detail = texture && typeof texture === "object" ? texture : {};
    f32[materialBase + 4] = Math.max(0, Math.min(1, Number(detail.roughness_modulation) || 0));
    f32[materialBase + 5] = Math.max(0, Math.min(1, Number(detail.bump_strength) || 0));
    f32[materialBase + 6] = Math.max(0.01, Number(detail.detail_frequency) || 8);
    var ambientLevel = meshLike && meshLike.ambient_level;
    if (ambientLevel != null && (typeof ambientLevel !== "number" || !Number.isFinite(ambientLevel) || ambientLevel < 0)) {
      failFast("ambient_level requires a finite nonnegative number");
    }
    f32[materialBase + 7] = ambientLevel ?? (defaultSurfaceKey ? 0.32 : -1);
    f32[materialBase + 8] = emitted[0];
    f32[materialBase + 9] = emitted[1];
    f32[materialBase + 10] = emitted[2];
    u32[materialBase + 12] = lightingOwnerKey(receiverMesh || meshLike);
    u32[materialBase + 13] = Number(receiverMesh?.object_id || 0) >>> 0;
    const clip = (receiverMesh || meshLike)?.viewClip;
    if (clip) f32.set(clip, materialBase + 96);
    const optics = meshLike?.planarOptics;
    if (optics) {
      f32.set(optics.light, materialBase + 16);
      f32.set(optics.color, materialBase + 20);
      f32.set(optics.mirror, materialBase + 24);
      f32.set(optics.junctions, materialBase + 28);
      optics.walls.forEach((wall, index) => f32.set(wall, materialBase + 32 + index * 4));
    }

    return f32;
  }

  function buildShadowUniform(model, shadowViewProj0, shadowViewProj1) {
    var f32 = new Float32Array(SHADOW_UB_SIZE / 4);
    for (var i = 0; i < 16; i += 1) {
      f32[i] = model && model.length === 16 ? (Number(model[i]) || 0.0) : (i % 5 === 0 ? 1.0 : 0.0);
      f32[16 + i] = shadowViewProj0 && shadowViewProj0.length === 16 ? (Number(shadowViewProj0[i]) || 0.0) : (i % 5 === 0 ? 1.0 : 0.0);
      f32[32 + i] = shadowViewProj1 && shadowViewProj1.length === 16 ? (Number(shadowViewProj1[i]) || 0.0) : (i % 5 === 0 ? 1.0 : 0.0);
    }
    return f32;
  }

  function resolveAlphaMul(meshLike) {
    if (!meshLike) { return 1.0; }
    var raw = (typeof meshLike.alpha_provider === "function")
      ? meshLike.alpha_provider()
      : (meshLike.alpha_mul == null ? meshLike.alpha : meshLike.alpha_mul);
    var alpha = Number(raw);
    if (!Number.isFinite(alpha)) { return 1.0; }
    if (alpha < 0) { return 0.0; }
    if (alpha > 1) { return 1.0; }
    return alpha;
  }

  // ---------------------------------------------------------------------------
  // lookAt: build view matrix from eye, target, up
  // ---------------------------------------------------------------------------
  function mat4LookAt(eye, target, up) {
    var Mm = getMath();
    var ex = eye[0], ey = eye[1], ez = eye[2];
    var tx = target[0], ty = target[1], tz = target[2];
    var ux = up[0], uy = up[1], uz = up[2];
    // forward = normalize(eye - target)
    var fx = ex - tx, fy = ey - ty, fz = ez - tz;
    var fl = Math.sqrt(fx*fx + fy*fy + fz*fz);
    if (fl < 1e-12) { fl = 1; }
    fx /= fl; fy /= fl; fz /= fl;
    // right = normalize(up × forward)
    var rx = uy*fz - uz*fy, ry = uz*fx - ux*fz, rz = ux*fy - uy*fx;
    var rl = Math.sqrt(rx*rx + ry*ry + rz*rz);
    if (rl < 1e-12) { rx = 1; ry = 0; rz = 0; rl = 1; }
    rx /= rl; ry /= rl; rz /= rl;
    // true up = forward × right
    var vx = fy*rz - fz*ry, vy = fz*rx - fx*rz, vz = fx*ry - fy*rx;
    // column-major mat4 (WebGPU std140)
    return new Float32Array([
      rx, vx, fx, 0,
      ry, vy, fy, 0,
      rz, vz, fz, 0,
      -(rx*ex + ry*ey + rz*ez),
      -(vx*ex + vy*ey + vz*ez),
      -(fx*ex + fy*ey + fz*ez),
      1,
    ]);
  }

  function mat4FromCameraBasis(eye, right, up, backward) {
    var ex = Number(eye[0] || 0.0);
    var ey = Number(eye[1] || 0.0);
    var ez = Number(eye[2] || 0.0);
    var rx = Number(right[0] || 0.0);
    var ry = Number(right[1] || 0.0);
    var rz = Number(right[2] || 0.0);
    var ux = Number(up[0] || 0.0);
    var uy = Number(up[1] || 0.0);
    var uz = Number(up[2] || 0.0);
    var bx = Number(backward[0] || 0.0);
    var by = Number(backward[1] || 0.0);
    var bz = Number(backward[2] || 0.0);
    return new Float32Array([
      rx, ux, bx, 0,
      ry, uy, by, 0,
      rz, uz, bz, 0,
      -((rx * ex) + (ry * ey) + (rz * ez)),
      -((ux * ex) + (uy * ey) + (uz * ez)),
      -((bx * ex) + (by * ey) + (bz * ez)),
      1,
    ]);
  }

  // Parse CSS-ish color name / #rrggbb to [r,g,b,a] f32
  var CSS_COLORS = {
    white: [1,1,1,1], black:[0,0,0,1], red:[1,0.1,0.1,1],
    green:[0.15,0.85,0.15,1], blue:[0.15,0.35,1,1],
    yellow:[1,0.9,0.1,1], cyan:[0.1,0.9,0.9,1], magenta:[0.9,0.1,0.9,1],
    orange:[1,0.5,0.05,1], gray:[0.5,0.5,0.5,1], grey:[0.5,0.5,0.5,1],
  };

  function parseColor(c) {
    if (!c) { return [0.8, 0.8, 0.8, 1]; }
    if (typeof c === "object" && c.length >= 3) {
      return [c[0], c[1], c[2], c.length >= 4 ? c[3] : 1];
    }
    var s = String(c).toLowerCase().trim();
    if (CSS_COLORS[s]) { return CSS_COLORS[s].slice(); }
    if (s.startsWith("#")) {
      var h = s.slice(1);
      if (h.length === 3) { h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; }
      var n = parseInt(h, 16);
      return [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255, 1];
    }
    return [0.8, 0.8, 0.8, 1];
  }

  function vec3Or(value, fallback) {
    if (value && typeof value === "object" && value.length >= 3) {
      return [
        Number(value[0]) || 0,
        Number(value[1]) || 0,
        Number(value[2]) || 0,
      ];
    }
    return fallback.slice();
  }

  function requireFiniteVec2(value, label) {
    if (!value || typeof value !== "object" || value.length < 2) {
      failFast(label + " requires a finite vec2");
    }
    var x = Number(value[0]);
    var y = Number(value[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      failFast(label + " requires a finite vec2");
    }
    return [x, y];
  }

  function requireFiniteVec3(value, label) {
    if (!value || typeof value !== "object" || value.length < 3) {
      failFast(label + " requires a finite vec3");
    }
    var x = Number(value[0]);
    var y = Number(value[1]);
    var z = Number(value[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      failFast(label + " requires a finite vec3");
    }
    return [x, y, z];
  }

  function requirePlanarPacket(packet, label) {
    if (!packet || typeof packet !== "object") {
      failFast(label + " requires a planar packet");
    }
    var planePoint = requireFiniteVec3(packet.plane_point, label + ".plane_point");
    var planeNormal = requireFiniteVec3(packet.plane_normal, label + ".plane_normal");
    var uAxis = requireFiniteVec3(packet.u_axis, label + ".u_axis");
    var vAxis = requireFiniteVec3(packet.v_axis, label + ".v_axis");
    var points = Array.isArray(packet.points) ? packet.points : null;
    if (!points || points.length < 3) {
      failFast(label + ".points requires at least 3 finite vec2 points");
    }
    return {
      planePoint: planePoint,
      planeNormal: planeNormal,
      uAxis: uAxis,
      vAxis: vAxis,
      points: points.map(function (point, index) {
        return requireFiniteVec2(point, label + ".points[" + index + "]");
      })
    };
  }

  function normalizeVec3(v, fallback) {
    var out = vec3Or(v, fallback);
    var len = Math.sqrt((out[0] * out[0]) + (out[1] * out[1]) + (out[2] * out[2]));
    if (!(len > 1e-9)) {
      return fallback.slice();
    }
    return [out[0] / len, out[1] / len, out[2] / len];
  }

  function subVec3(a, b) {
    return [
      Number(a[0] || 0) - Number(b[0] || 0),
      Number(a[1] || 0) - Number(b[1] || 0),
      Number(a[2] || 0) - Number(b[2] || 0)
    ];
  }

  function addVec3(a, b) {
    return [
      Number(a[0] || 0) + Number(b[0] || 0),
      Number(a[1] || 0) + Number(b[1] || 0),
      Number(a[2] || 0) + Number(b[2] || 0)
    ];
  }

  function dotVec3(a, b) {
    return (Number(a[0] || 0) * Number(b[0] || 0)) +
      (Number(a[1] || 0) * Number(b[1] || 0)) +
      (Number(a[2] || 0) * Number(b[2] || 0));
  }

  function crossVec3(a, b) {
    return [
      (Number(a[1] || 0) * Number(b[2] || 0)) - (Number(a[2] || 0) * Number(b[1] || 0)),
      (Number(a[2] || 0) * Number(b[0] || 0)) - (Number(a[0] || 0) * Number(b[2] || 0)),
      (Number(a[0] || 0) * Number(b[1] || 0)) - (Number(a[1] || 0) * Number(b[0] || 0))
    ];
  }

  function scaleVec3(v, scale) {
    var s = Number(scale || 0.0);
    return [
      (Number(v[0] || 0.0) * s),
      (Number(v[1] || 0.0) * s),
      (Number(v[2] || 0.0) * s)
    ];
  }

  function mat4FrustumOffCenterZ01(left, right, bottom, top, near, far) {
    var l = Number(left || 0.0);
    var r = Number(right || 0.0);
    var b = Number(bottom || 0.0);
    var t = Number(top || 0.0);
    var n = Number(near || 0.0);
    var f = Number(far || 0.0);
    if (!(Math.abs(r - l) > 1e-9) || !(Math.abs(t - b) > 1e-9) || !(Math.abs(n - f) > 1e-9)) {
      failFast("mirror frustum parameters are degenerate");
    }
    var nf = 1.0 / (n - f);
    return new Float32Array([
      (2.0 * n) / (r - l), 0, 0, 0,
      0, (2.0 * n) / (t - b), 0, 0,
      (r + l) / (r - l), (t + b) / (t - b), f * nf, -1,
      0, 0, n * f * nf, 0
    ]);
  }

  function transformPointMat4(m, point) {
    var x = Number(point[0]) || 0.0;
    var y = Number(point[1]) || 0.0;
    var z = Number(point[2]) || 0.0;
    return [
      (Number(m[0]) || 0.0) * x + (Number(m[4]) || 0.0) * y + (Number(m[8]) || 0.0) * z + (Number(m[12]) || 0.0),
      (Number(m[1]) || 0.0) * x + (Number(m[5]) || 0.0) * y + (Number(m[9]) || 0.0) * z + (Number(m[13]) || 0.0),
      (Number(m[2]) || 0.0) * x + (Number(m[6]) || 0.0) * y + (Number(m[10]) || 0.0) * z + (Number(m[14]) || 0.0)
    ];
  }

  function transformDirMat4(m, dir) {
    var x = Number(dir[0]) || 0.0;
    var y = Number(dir[1]) || 0.0;
    var z = Number(dir[2]) || 0.0;
    return [
      (Number(m[0]) || 0.0) * x + (Number(m[4]) || 0.0) * y + (Number(m[8]) || 0.0) * z,
      (Number(m[1]) || 0.0) * x + (Number(m[5]) || 0.0) * y + (Number(m[9]) || 0.0) * z,
      (Number(m[2]) || 0.0) * x + (Number(m[6]) || 0.0) * y + (Number(m[10]) || 0.0) * z
    ];
  }

  function transformVec4Mat4(m, v) {
    var x = Number(v[0]) || 0.0;
    var y = Number(v[1]) || 0.0;
    var z = Number(v[2]) || 0.0;
    var w = Number(v[3]) || 0.0;
    return [
      (Number(m[0]) || 0.0) * x + (Number(m[4]) || 0.0) * y + (Number(m[8]) || 0.0) * z + (Number(m[12]) || 0.0) * w,
      (Number(m[1]) || 0.0) * x + (Number(m[5]) || 0.0) * y + (Number(m[9]) || 0.0) * z + (Number(m[13]) || 0.0) * w,
      (Number(m[2]) || 0.0) * x + (Number(m[6]) || 0.0) * y + (Number(m[10]) || 0.0) * z + (Number(m[14]) || 0.0) * w,
      (Number(m[3]) || 0.0) * x + (Number(m[7]) || 0.0) * y + (Number(m[11]) || 0.0) * z + (Number(m[15]) || 0.0) * w
    ];
  }

  // Occupancy can change while an object moves. Only the axis tick generator
  // controls cell spacing. Limit scratch space around the view, never by
  // resampling all the other objects onto a coarser lattice.
  function plotGridLayout(ticks,low,high,dots) {
    const step=ticks.map(t=>Number(t?.step));
    if(step.length!==3 || step.some(s=>!Number.isFinite(s)||s<=0))return null;
    const first=[],count=[];
    for(let i=0;i<3;i++){
      const tick=ticks[i];
      const center=tick.center ?? ((tick.info?.lo+tick.info?.hi)/2 || 0);
      const anchor=Math.floor(center/step[i]);
      const start=Math.max(anchor-24,Math.ceil(low[i]/step[i]-1e-7)-1,
        tick.info ? Math.ceil(tick.info.lo/step[i]-1e-7) : -Infinity);
      const end=Math.min(anchor+23,Math.floor(high[i]/step[i]+1e-7),
        tick.info ? Math.floor(tick.info.hi/step[i]+1e-7)-1 : Infinity);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end ||
         Math.max(Math.abs(start),Math.abs(end))>=2**23)return null;
      first.push(start);
      count.push(end-start+1);
    }
    const cellCount=count.reduce((p,n)=>p*n,1);
    const nodes=count.reduce((p,n)=>p*(n+1),1);
    return {first,count,step,cellCount,strokeCount:nodes*(dots?1:3)};
  }

  function invertMat4(m) {
    var out = new Float32Array(16);
    var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    var a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    var a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    var a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    var b00 = a00 * a11 - a01 * a10;
    var b01 = a00 * a12 - a02 * a10;
    var b02 = a00 * a13 - a03 * a10;
    var b03 = a01 * a12 - a02 * a11;
    var b04 = a01 * a13 - a03 * a11;
    var b05 = a02 * a13 - a03 * a12;
    var b06 = a20 * a31 - a21 * a30;
    var b07 = a20 * a32 - a22 * a30;
    var b08 = a20 * a33 - a23 * a30;
    var b09 = a21 * a32 - a22 * a31;
    var b10 = a21 * a33 - a23 * a31;
    var b11 = a22 * a33 - a23 * a32;
    var det = (b00 * b11) - (b01 * b10) + (b02 * b09) + (b03 * b08) - (b04 * b07) + (b05 * b06);
    // A small model can have a tiny determinant even when well conditioned.
    // Test cancellation relative to the expansion, then allow mesh fallback.
    const scale = Math.abs(b00*b11) + Math.abs(b01*b10) + Math.abs(b02*b09)
                + Math.abs(b03*b08) + Math.abs(b04*b07) + Math.abs(b05*b06);
    if (!Number.isFinite(det) || Math.abs(det) <= 32 * Number.EPSILON * scale) return null;
    det = 1.0 / det;
    out[0] = ((a11 * b11) - (a12 * b10) + (a13 * b09)) * det;
    out[1] = ((a02 * b10) - (a01 * b11) - (a03 * b09)) * det;
    out[2] = ((a31 * b05) - (a32 * b04) + (a33 * b03)) * det;
    out[3] = ((a22 * b04) - (a21 * b05) - (a23 * b03)) * det;
    out[4] = ((a12 * b08) - (a10 * b11) - (a13 * b07)) * det;
    out[5] = ((a00 * b11) - (a02 * b08) + (a03 * b07)) * det;
    out[6] = ((a32 * b02) - (a30 * b05) - (a33 * b01)) * det;
    out[7] = ((a20 * b05) - (a22 * b02) + (a23 * b01)) * det;
    out[8] = ((a10 * b10) - (a11 * b08) + (a13 * b06)) * det;
    out[9] = ((a01 * b08) - (a00 * b10) - (a03 * b06)) * det;
    out[10] = ((a30 * b04) - (a31 * b02) + (a33 * b00)) * det;
    out[11] = ((a21 * b02) - (a20 * b04) - (a23 * b00)) * det;
    out[12] = ((a11 * b07) - (a10 * b09) - (a12 * b06)) * det;
    out[13] = ((a00 * b09) - (a01 * b07) + (a02 * b06)) * det;
    out[14] = ((a31 * b01) - (a30 * b03) - (a32 * b00)) * det;
    out[15] = ((a20 * b03) - (a21 * b01) + (a22 * b00)) * det;
    return out.every(Number.isFinite) ? out : null;
  }

  function reflectPointAcrossPlane(point, planePoint, planeNormal) {
    var delta = subVec3(point, planePoint);
    var dist = dotVec3(delta, planeNormal);
    return subVec3(point, scaleVec3(planeNormal, 2.0 * dist));
  }

  function reflectDirAcrossPlane(dir, planeNormal) {
    var dist = dotVec3(dir, planeNormal);
    return subVec3(dir, scaleVec3(planeNormal, 2.0 * dist));
  }

  function orthogonalUnitVector(dir) {
    var axis = Math.abs(Number(dir[2] || 0.0)) < 0.9 ? [0.0, 0.0, 1.0] : [0.0, 1.0, 0.0];
    return normalizeVec3(crossVec3(axis, dir), [1.0, 0.0, 0.0]);
  }

  function signedUnit(value) {
    return value >= 0.0 ? 1.0 : -1.0;
  }

  function planeEquationInCameraSpace(viewMatrix, planePointWorld, planeNormalWorld) {
    var pointCamera = transformPointMat4(viewMatrix, planePointWorld);
    var normalCamera = normalizeVec3(transformDirMat4(viewMatrix, planeNormalWorld), [0.0, 0.0, 1.0]);
    return [
      normalCamera[0],
      normalCamera[1],
      normalCamera[2],
      -dotVec3(normalCamera, pointCamera)
    ];
  }

  function applyObliqueNearPlaneZ01(projection, clipPlaneCamera) {
    var inverseProjection = invertMat4(projection);
    if (!inverseProjection) throw new RangeError("Mirror camera projection is singular");
    var q = transformVec4Mat4(inverseProjection, [
      signedUnit(Number(clipPlaneCamera[0] || 0.0)),
      signedUnit(Number(clipPlaneCamera[1] || 0.0)),
      1.0,
      1.0
    ]);
    var denom =
      (Number(clipPlaneCamera[0] || 0.0) * q[0]) +
      (Number(clipPlaneCamera[1] || 0.0) * q[1]) +
      (Number(clipPlaneCamera[2] || 0.0) * q[2]) +
      (Number(clipPlaneCamera[3] || 0.0) * q[3]);
    if (Math.abs(denom) <= 1e-8) {
      failFast("mirror clip plane is degenerate in camera space");
    }
    var scale = 1.0 / denom;
    var c0 = Number(clipPlaneCamera[0] || 0.0) * scale;
    var c1 = Number(clipPlaneCamera[1] || 0.0) * scale;
    var c2 = Number(clipPlaneCamera[2] || 0.0) * scale;
    var c3 = Number(clipPlaneCamera[3] || 0.0) * scale;
    var out = new Float32Array(projection);
    out[2] = c0;
    out[6] = c1;
    out[10] = c2;
    out[14] = c3;
    return out;
  }

  function tryApplyObliqueNearPlaneZ01(projection, clipPlaneCamera) {
    try {
      return {
        projection: applyObliqueNearPlaneZ01(projection, clipPlaneCamera),
        clipped: true,
        reason: ""
      };
    } catch (error) {
      return {
        projection: new Float32Array(projection),
        clipped: false,
        reason: error && error.message ? String(error.message) : "unknown mirror clip failure"
      };
    }
  }

  function planarPointsFromMeshVertices(meshLike, modelMatrix) {
    var verts = meshLike && meshLike.vertices;
    if (!verts || verts.length < 30) {
      failFast("mirror surface_system host mesh requires at least 3 vertices");
    }
    var points = [];
    for (var i = 0; i + 9 < verts.length; i += 10) {
      var local = [Number(verts[i] || 0.0), Number(verts[i + 1] || 0.0), Number(verts[i + 2] || 0.0)];
      if (!Number.isFinite(local[0]) || !Number.isFinite(local[1]) || !Number.isFinite(local[2])) { continue; }
      points.push(modelMatrix ? transformPointMat4(modelMatrix, local) : local);
    }
    if (points.length < 3) {
      failFast("mirror surface_system host mesh has no usable planar vertices");
    }
    return points;
  }

  function planarPointsFromQuadSpec(meshLike, modelMatrix) {
    var kind = String(meshLike && meshLike.kind || "").toLowerCase().trim();
    var hasSurfaceSystem = !!(meshLike && meshLike.surface_system);
    var rawSize = meshLike && meshLike.size;
    var quadLike = kind === "quad" || (hasSurfaceSystem && rawSize != null);
    if (!meshLike || !quadLike) {
      return null;
    }
    var size = rawSize;
    var sx = 0.0;
    var sy = 0.0;
    if (Array.isArray(size) && size.length >= 2) {
      sx = Number(size[0] || 0.0);
      sy = Number(size[1] || 0.0);
    } else {
      sx = Number(size || 0.0);
      sy = Number(size || 0.0);
    }
    if (!(sx > 1e-8) || !(sy > 1e-8)) {
      wlog("warn", "quad planar seam collapsed id=" + String(meshLike.id || "") + " size=" + JSON.stringify(size) + " keys=" + JSON.stringify(Object.keys(meshLike || {})));
      failFast("mirror surface_system host quad has collapsed size");
    }
    var halfX = sx * 0.5;
    var halfY = sy * 0.5;
    var locals = [
      [-halfX, -halfY, 0.0],
      [ halfX, -halfY, 0.0],
      [ halfX,  halfY, 0.0],
      [-halfX,  halfY, 0.0]
    ];
    var points = new Array(locals.length);
    for (var i = 0; i < locals.length; i += 1) {
      points[i] = modelMatrix ? transformPointMat4(modelMatrix, locals[i]) : locals[i].slice();
    }
    return points;
  }

  function derivePlanarFrameFromPoints(points) {
    var p0 = null;
    var p1 = null;
    var p2 = null;
    for (var i = 0; i < points.length; i += 1) {
      if (!p0) {
        p0 = points[i];
        continue;
      }
      if (!p1) {
        var firstEdge = subVec3(points[i], p0);
        if (dotVec3(firstEdge, firstEdge) > 1e-10) {
          p1 = points[i];
        }
        continue;
      }
      var edgeA = subVec3(p1, p0);
      var edgeB = subVec3(points[i], p0);
      var cross = crossVec3(edgeA, edgeB);
      if (dotVec3(cross, cross) > 1e-12) {
        p2 = points[i];
        break;
      }
    }
    if (!p0 || !p1 || !p2) {
      failFast("mirror surface_system host mesh must be planar with non-collinear vertices");
    }
    var uAxis = normalizeVec3(subVec3(p1, p0), [1.0, 0.0, 0.0]);
    var normal = normalizeVec3(crossVec3(subVec3(p1, p0), subVec3(p2, p0)), [0.0, 0.0, 1.0]);
    var vAxis = normalizeVec3(crossVec3(normal, uAxis), orthogonalUnitVector(uAxis));
    var minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    var maxPlaneDist = 0.0;
    for (var pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
      var rel = subVec3(points[pointIndex], p0);
      var planeDist = Math.abs(dotVec3(rel, normal));
      if (planeDist > maxPlaneDist) { maxPlaneDist = planeDist; }
      var u = dotVec3(rel, uAxis);
      var v = dotVec3(rel, vAxis);
      if (u < minU) { minU = u; }
      if (u > maxU) { maxU = u; }
      if (v < minV) { minV = v; }
      if (v > maxV) { maxV = v; }
    }
    var spanU = maxU - minU;
    var spanV = maxV - minV;
    var planarScale = Math.max(1.0, spanU, spanV);
    if (maxPlaneDist > (planarScale * 1e-4)) {
      failFast("mirror surface_system host mesh is not planar within tolerance");
    }
    if (!(spanU > 1e-6) || !(spanV > 1e-6)) {
      failFast("mirror surface_system host mesh has collapsed planar bounds");
    }
    return {
      point: p0.slice(),
      normal: normal.slice(),
      uAxis: uAxis.slice(),
      vAxis: vAxis.slice(),
      minU: minU,
      minV: minV,
      maxU: maxU,
      maxV: maxV,
      spanU: spanU,
      spanV: spanV
    };
  }

  function projectVectorOntoPlane(vector, planeNormal) {
    return subVec3(vector, scaleVec3(planeNormal, dotVec3(vector, planeNormal)));
  }

  function canonicalizePlanarFrameAxes(frame, points, preferredUp, preferredForward) {
    if (!frame || !Array.isArray(points) || points.length < 3) { return frame; }
    var upCandidate = preferredUp ? projectVectorOntoPlane(preferredUp, frame.normal) : [0.0, 0.0, 0.0];
    var upLen = Math.sqrt(dotVec3(upCandidate, upCandidate));
    if (!(upLen > 1e-8)) {
      upCandidate = frame.vAxis.slice();
      upLen = Math.sqrt(dotVec3(upCandidate, upCandidate));
    }
    if (!(upLen > 1e-8) && preferredForward) {
      upCandidate = projectVectorOntoPlane(preferredForward, frame.normal);
      upLen = Math.sqrt(dotVec3(upCandidate, upCandidate));
    }
    var vAxis = upLen > 1e-8 ? scaleVec3(upCandidate, 1.0 / upLen) : frame.vAxis.slice();
    var uAxis = normalizeVec3(crossVec3(vAxis, frame.normal), frame.uAxis);
    vAxis = normalizeVec3(crossVec3(frame.normal, uAxis), vAxis);
    var minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (var pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
      var rel = subVec3(points[pointIndex], frame.point);
      var u = dotVec3(rel, uAxis);
      var v = dotVec3(rel, vAxis);
      if (u < minU) { minU = u; }
      if (u > maxU) { maxU = u; }
      if (v < minV) { minV = v; }
      if (v > maxV) { maxV = v; }
    }
    return {
      point: frame.point.slice(),
      normal: frame.normal.slice(),
      uAxis: uAxis.slice(),
      vAxis: vAxis.slice(),
      minU: minU,
      minV: minV,
      maxU: maxU,
      maxV: maxV,
      spanU: maxU - minU,
      spanV: maxV - minV
    };
  }

  function mirrorWorldCorners(frame) {
    var minU = Number(frame.minU || 0.0);
    var minV = Number(frame.minV || 0.0);
    var maxU = Number(frame.maxU == null ? (minU + Number(frame.spanU || 0.0)) : frame.maxU);
    var maxV = Number(frame.maxV == null ? (minV + Number(frame.spanV || 0.0)) : frame.maxV);
    return {
      bottomLeft: addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, minU), scaleVec3(frame.vAxis, minV))),
      bottomRight: addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, maxU), scaleVec3(frame.vAxis, minV))),
      topLeft: addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, minU), scaleVec3(frame.vAxis, maxV))),
      topRight: addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, maxU), scaleVec3(frame.vAxis, maxV)))
    };
  }

  function projectClipPoint(m, p) {
    return [
      (m[0] * p[0]) + (m[4] * p[1]) + (m[8] * p[2]) + m[12],
      (m[1] * p[0]) + (m[5] * p[1]) + (m[9] * p[2]) + m[13],
      (m[2] * p[0]) + (m[6] * p[1]) + (m[10] * p[2]) + m[14],
      (m[3] * p[0]) + (m[7] * p[1]) + (m[11] * p[2]) + m[15]
    ];
  }

  function mirrorProjectionNeedsUFlip(viewProjection, frame) {
    if (!viewProjection || !frame || !(Math.abs(Number(frame.spanU || 0.0)) > 1e-8)) {
      return false;
    }
    var minU = Number(frame.minU || 0.0);
    var maxU = Number(frame.maxU == null ? (minU + Number(frame.spanU || 0.0)) : frame.maxU);
    var midV = (Number(frame.minV || 0.0) + Number(frame.maxV == null ? (Number(frame.minV || 0.0) + Number(frame.spanV || 0.0)) : frame.maxV)) * 0.5;
    var p0 = addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, minU), scaleVec3(frame.vAxis, midV)));
    var p1 = addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, maxU), scaleVec3(frame.vAxis, midV)));
    var c0 = projectClipPoint(viewProjection, p0);
    var c1 = projectClipPoint(viewProjection, p1);
    if (!(Math.abs(c0[3]) > 1e-8) || !(Math.abs(c1[3]) > 1e-8)) {
      return false;
    }
    return (c1[0] / c1[3]) < (c0[0] / c0[3]);
  }

  function flipProjectionMatrixX(projection) {
    projection[0] = -projection[0];
    projection[4] = -projection[4];
    projection[8] = -projection[8];
    projection[12] = -projection[12];
    return projection;
  }

  function planarFrameExtent(frame) {
    return Math.max(
      1e-6,
      Math.abs(Number(frame && frame.spanU || 0.0) || 0.0),
      Math.abs(Number(frame && frame.spanV || 0.0) || 0.0)
    );
  }

  function relativePlaneEpsilon(frame, ratioValue, fallbackRatio) {
    var extent = planarFrameExtent(frame);
    var ratio = Number(ratioValue);
    if (!Number.isFinite(ratio) || !(ratio > 0.0)) {
      ratio = Number(fallbackRatio);
    }
    if (!Number.isFinite(ratio) || !(ratio > 0.0)) {
      ratio = 1e-5;
    }
    ratio = Math.max(1e-8, Math.min(1e-3, ratio));
    return extent * ratio;
  }

  function resolvePlanarMirrorGeometry(meshLike, t, context) {
    var label = String(context || "planar mirror");
    if (!meshLike || typeof meshLike !== "object") {
      failFast(label + " requires a rendered mirror mesh");
    }
    var frame = mirrorFrameForLightMesh(meshLike, t);
    if (!frame) {
      failFast(label + ' mirror mesh "' + String(meshLike.id || "") + '" did not produce a canonical planar frame');
    }
    var center = planarFrameCenter(frame);
    var corners = mirrorWorldCorners(frame);
    var extent = planarFrameExtent(frame);
    return {
      mesh: meshLike,
      frame: frame,
      center: center,
      corners: corners,
      extent: extent,
      epsilon: function (ratioValue, fallbackRatio) {
        return relativePlaneEpsilon(frame, ratioValue, fallbackRatio);
      }
    };
  }

  function createPlanarMirrorRuntime(meshLike, t, context) {
    var geometry = resolvePlanarMirrorGeometry(meshLike, t, context);
    var frame = geometry.frame;
    var center = geometry.center;
    var corners = geometry.corners;
    function localPointFromCenter(worldPoint) {
      var rel = subVec3(worldPoint, center);
      return [
        dotVec3(rel, frame.uAxis),
        dotVec3(rel, frame.vAxis)
      ];
    }
    function aperturePacket(meshId, planeNormal, ratioValue, fallbackRatio) {
      return {
        mesh_id: String(meshId || (meshLike && meshLike.id) || ""),
        plane_point: center.slice(),
        plane_normal: normalizeVec3(planeNormal || frame.normal, frame.normal).slice(),
        u_axis: frame.uAxis.slice(),
        v_axis: frame.vAxis.slice(),
        points: [
          localPointFromCenter(corners.bottomLeft),
          localPointFromCenter(corners.bottomRight),
          localPointFromCenter(corners.topRight),
          localPointFromCenter(corners.topLeft)
        ],
        clip_epsilon: geometry.epsilon(ratioValue, fallbackRatio)
      };
    }
    function debugSnapshot() {
      return {
        mesh_id: String(meshLike && meshLike.id || ""),
        center: center.slice(),
        normal: frame.normal.slice(),
        u_axis: frame.uAxis.slice(),
        v_axis: frame.vAxis.slice(),
        corners: {
          bottomLeft: corners.bottomLeft.slice(),
          bottomRight: corners.bottomRight.slice(),
          topRight: corners.topRight.slice(),
          topLeft: corners.topLeft.slice()
        },
        extent: geometry.extent
      };
    }
    return {
      mesh: meshLike,
      geometry: geometry,
      frame: frame,
      center: center,
      corners: corners,
      extent: geometry.extent,
      epsilon: geometry.epsilon,
      aperturePacket: aperturePacket,
      debugSnapshot: debugSnapshot
    };
  }

  function orientMirrorBasisForEye(corners, eye, preferredUp) {
    void preferredUp;
    var bottomLeft = corners.bottomLeft;
    var bottomRight = corners.bottomRight;
    var topLeft = corners.topLeft;
    function buildBasis() {
      var rightLocal = normalizeVec3(subVec3(bottomRight, bottomLeft), [1.0, 0.0, 0.0]);
      var upLocal = normalizeVec3(subVec3(topLeft, bottomLeft), [0.0, 1.0, 0.0]);
      var backwardLocal = normalizeVec3(crossVec3(rightLocal, upLocal), [0.0, 0.0, 1.0]);
      return { right: rightLocal, up: upLocal, backward: backwardLocal };
    }
    var basis = buildBasis();
    if (dotVec3(basis.backward, subVec3(eye, bottomLeft)) < 0.0) {
      bottomLeft = corners.bottomRight;
      bottomRight = corners.bottomLeft;
      topLeft = corners.topRight;
      basis = buildBasis();
    }
    return {
      bottomLeft: bottomLeft,
      bottomRight: bottomRight,
      topLeft: topLeft,
      right: basis.right,
      up: basis.up,
      backward: basis.backward
    };
  }

  function derivePlanarSurfaceLocalFrame(meshLike) {
    if (meshLike && meshLike.vertices && meshLike.vertices.length >= 30) {
      return derivePlanarFrameFromPoints(planarPointsFromMeshVertices(meshLike, null));
    }
    var quadPoints = planarPointsFromQuadSpec(meshLike, null);
    if (Array.isArray(quadPoints) && quadPoints.length >= 3) {
      return derivePlanarFrameFromPoints(quadPoints);
    }
    failFast("mirror surface_system host mesh requires planar vertices or a quad spec");
  }

  function isPlanarScreenHost(meshLike) {
    var surfaceKind = String(meshLike && meshLike.surface_system && meshLike.surface_system.kind || "")
      .toLowerCase().trim();
    if (surfaceKind !== "screen") { return false; }
    try {
      return !!derivePlanarSurfaceLocalFrame(meshLike);
    } catch (_) {
      return false;
    }
  }

  function derivePlanarSurfaceWorldFrame(part, timeMs, MmLocal) {
    var meshLike = part && part.mesh;
    var modelMatrix = resolveAnimatedModelMatrix(
      meshLike,
      timeMs,
      meshLike && meshLike.center ? meshLike.center : [0, 0, 0],
      meshLike && meshLike.rotation ? meshLike.rotation : [0, 0, 0],
      meshLike && meshLike.scale ? meshLike.scale : [1, 1, 1],
      MmLocal || getMath()
    ) || ((meshLike && meshLike._modelMatrix) ? meshLike._modelMatrix : (MmLocal || getMath()).mat4Identity());
    var runtime = createPlanarMirrorRuntime(meshLike, timeMs, "mirror surface_system host");
    var frame = runtime.frame;
    var points = planarShadowPointsForMesh(meshLike, timeMs);
    if (!Array.isArray(points) || points.length < 3) {
      failFast("mirror surface_system host mesh requires planar vertices or a quad spec");
    }
    frame.modelMatrix = Array.prototype.slice.call(modelMatrix);
    frame.points = points.map(function (point) { return point.slice(); });
    return frame;
  }

  function inverseRigidPointMat4(m, point) {
    var px = Number(point[0]) || 0.0;
    var py = Number(point[1]) || 0.0;
    var pz = Number(point[2]) || 0.0;
    var tx = Number(m[12]) || 0.0;
    var ty = Number(m[13]) || 0.0;
    var tz = Number(m[14]) || 0.0;
    var x = px - tx;
    var y = py - ty;
    var z = pz - tz;
    return [
      ((Number(m[0]) || 0.0) * x) + ((Number(m[1]) || 0.0) * y) + ((Number(m[2]) || 0.0) * z),
      ((Number(m[4]) || 0.0) * x) + ((Number(m[5]) || 0.0) * y) + ((Number(m[6]) || 0.0) * z),
      ((Number(m[8]) || 0.0) * x) + ((Number(m[9]) || 0.0) * y) + ((Number(m[10]) || 0.0) * z)
    ];
  }

  function inverseRigidDirMat4(m, dir) {
    var dx = Number(dir[0]) || 0.0;
    var dy = Number(dir[1]) || 0.0;
    var dz = Number(dir[2]) || 0.0;
    return [
      ((Number(m[0]) || 0.0) * dx) + ((Number(m[1]) || 0.0) * dy) + ((Number(m[2]) || 0.0) * dz),
      ((Number(m[4]) || 0.0) * dx) + ((Number(m[5]) || 0.0) * dy) + ((Number(m[6]) || 0.0) * dz),
      ((Number(m[8]) || 0.0) * dx) + ((Number(m[9]) || 0.0) * dy) + ((Number(m[10]) || 0.0) * dz)
    ];
  }

  function clampPositiveNumber(value, fallback) {
    var n = Number(value);
    if (!Number.isFinite(n)) { return fallback; }
    return Math.max(0, n);
  }

  function projectMirrorWorldPointToUv(viewProjection, point, flipU) {
    if (!Array.isArray(viewProjection) && !(viewProjection instanceof Float32Array)) { return null; }
    if (!Array.isArray(point) || point.length < 3) { return null; }
    var x = Number(point[0]) || 0.0;
    var y = Number(point[1]) || 0.0;
    var z = Number(point[2]) || 0.0;
    var clipX = (Number(viewProjection[0]) * x) + (Number(viewProjection[4]) * y) + (Number(viewProjection[8]) * z) + Number(viewProjection[12] || 0.0);
    var clipY = (Number(viewProjection[1]) * x) + (Number(viewProjection[5]) * y) + (Number(viewProjection[9]) * z) + Number(viewProjection[13] || 0.0);
    var clipZ = (Number(viewProjection[2]) * x) + (Number(viewProjection[6]) * y) + (Number(viewProjection[10]) * z) + Number(viewProjection[14] || 0.0);
    var clipW = (Number(viewProjection[3]) * x) + (Number(viewProjection[7]) * y) + (Number(viewProjection[11]) * z) + Number(viewProjection[15] || 0.0);
    if (Math.abs(clipW) <= 1e-8) {
      return { clip: [clipX, clipY, clipZ, clipW], ndc: null, uv: null };
    }
    var ndcX = clipX / clipW;
    var ndcY = clipY / clipW;
    var ndcZ = clipZ / clipW;
    var uvX = (ndcX * 0.5) + 0.5;
    var uvY = 1.0 - ((ndcY * 0.5) + 0.5);
    if (flipU === true) { uvX = 1.0 - uvX; }
    return {
      clip: [clipX, clipY, clipZ, clipW],
      ndc: [ndcX, ndcY, ndcZ],
      uv: [uvX, uvY]
    };
  }

  function normalizeLightKind(kind) {
    var raw = String(kind == null ? "point" : kind).toLowerCase().trim();
    if (raw === "spotlight") { return "spot"; }
    if (raw !== "point" && raw !== "spot" && raw !== "projected") { return "point"; }
    return raw;
  }

  function normalizeInternalGeometryEmitter(emitter, index) {
    if (!emitter || typeof emitter !== "object") { return null; }
    var sourcePoints = Array.isArray(emitter.points) ? emitter.points : [];
    if (sourcePoints.length < 3 || sourcePoints.length > MAX_INTERNAL_GEOMETRY_POINTS) { return null; }
    var points = [];
    for (var pointIndex = 0; pointIndex < sourcePoints.length; pointIndex += 1) {
      var sourcePoint = sourcePoints[pointIndex];
      if (!Array.isArray(sourcePoint) || sourcePoint.length < 3) { return null; }
      var point = [Number(sourcePoint[0]), Number(sourcePoint[1]), Number(sourcePoint[2])];
      if (!point.every(Number.isFinite)) { return null; }
      points.push(point);
    }
    var center = [0.0, 0.0, 0.0];
    for (var centerIndex = 0; centerIndex < points.length; centerIndex += 1) {
      center[0] += points[centerIndex][0];
      center[1] += points[centerIndex][1];
      center[2] += points[centerIndex][2];
    }
    center = center.map(function (value) { return value / points.length; });
    var newell = [0.0, 0.0, 0.0];
    for (var normalIndex = 0; normalIndex < points.length; normalIndex += 1) {
      var current = points[normalIndex];
      var next = points[(normalIndex + 1) % points.length];
      newell[0] += (current[1] - next[1]) * (current[2] + next[2]);
      newell[1] += (current[2] - next[2]) * (current[0] + next[0]);
      newell[2] += (current[0] - next[0]) * (current[1] + next[1]);
    }
    var newellLength = Math.sqrt(dotVec3(newell, newell));
    if (!(newellLength > 1e-9) || !Number.isFinite(newellLength)) { return null; }
    var normal = scaleVec3(newell, 1.0 / newellLength);
    var area = 0.0;
    for (var triangleIndex = 1; triangleIndex + 1 < points.length; triangleIndex += 1) {
      var edgeA = subVec3(points[triangleIndex], points[0]);
      var edgeB = subVec3(points[triangleIndex + 1], points[0]);
      var triangleCross = crossVec3(edgeA, edgeB);
      area += 0.5 * Math.sqrt(dotVec3(triangleCross, triangleCross));
    }
    var radius = 0.0;
    for (var radiusIndex = 0; radiusIndex < points.length; radiusIndex += 1) {
      var offset = subVec3(points[radiusIndex], center);
      radius = Math.max(radius, Math.sqrt(dotVec3(offset, offset)));
    }
    var range = Number(emitter.range);
    var intensity = Number(emitter.intensity);
    var colorInput = Array.isArray(emitter.color_f32) ? emitter.color_f32 : [];
    var color = [Number(colorInput[0]), Number(colorInput[1]), Number(colorInput[2]), Number(colorInput[3])];
    if (!(area > 1e-9) || !Number.isFinite(area) ||
        !(range > 0.0) || !Number.isFinite(range) ||
        !(intensity >= 0.0) || !Number.isFinite(intensity) ||
        !color.slice(0, 3).every(Number.isFinite)) {
      return null;
    }
    if (!Number.isFinite(color[3])) { color[3] = 1.0; }
    return {
      id: String(emitter.id || ("geometry-emitter-" + String(index))),
      kind: "geometry",
      kind_code: 3.0,
      pos: center,
      direction_f32: normal,
      color_f32: color,
      intensity: intensity,
      range: range,
      inner_cone_cos: -1.0,
      outer_cone_cos: -1.0,
      source_radius: 0.0,
      spread: 1.0,
      casts_shadow: false,
      show_marker: false,
      geometry_points: points,
      geometry_area: area,
      geometry_radius: radius,
      geometry_two_sided: emitter.two_sided === true
    };
  }

  function appendInternalGeometryEmitters(lights, meshLike) {
    var source = Array.isArray(lights) ? lights : [];
    var emitters = Array.isArray(meshLike && meshLike._geometry_emitters)
      ? meshLike._geometry_emitters
      : [];
    if (!emitters.length) { return source; }
    var out = source.slice();
    while (out.length < 4) {
      out.push({
        id: "", kind: "point", kind_code: 0.0, pos: [0, 0, 0],
        direction_f32: [0, 0, -1], color_f32: [0, 0, 0, 1],
        intensity: 0.0, range: 0.0, inner_cone_cos: -1.0, outer_cone_cos: -1.0
      });
    }
    var retained = Math.min(MAX_INTERNAL_GEOMETRY_EMITTERS, emitters.length);
    for (var i = 0; i < retained; i += 1) {
      var normalized = normalizeInternalGeometryEmitter(emitters[i], i);
      if (normalized) { out.push(normalized); }
    }
    return out;
  }

  function radiansFromDegrees(value, fallbackDeg) {
    var deg = Number(value);
    if (!Number.isFinite(deg)) { deg = fallbackDeg; }
    return deg * (Math.PI / 180.0);
  }

  function resolveLightDirection(light, pos) {
    light = light || {};
    if (Array.isArray(light.direction) && light.direction.length >= 3) {
      return normalizeVec3(light.direction, [0, 0, -1]);
    }
    if (Array.isArray(light.dir) && light.dir.length >= 3) {
      return normalizeVec3(light.dir, [0, 0, -1]);
    }
    if (Array.isArray(light.target) && light.target.length >= 3) {
      return normalizeVec3([
        Number(light.target[0]) - Number(pos[0]),
        Number(light.target[1]) - Number(pos[1]),
        Number(light.target[2]) - Number(pos[2])
      ], [0, 0, -1]);
    }
    return [0, 0, -1];
  }

  function resolveLightPosition(light, t) {
    light = light || {};
    var target = vec3Or(light.target, [0, 0, 0]);
    if (Array.isArray(light.pos) && light.pos.length >= 3) {
      return vec3Or(light.pos, [0, 10, 10]);
    }
    var hasOrbit = light.orbit === true ||
      String(light.motion || "").toLowerCase().trim() === "orbit" ||
      String(light.motion || "").toLowerCase().trim() === "oscillate" ||
      light.orbit_radius !== undefined ||
      light.radius !== undefined ||
      light.angular_velocity !== undefined ||
      light.theta !== undefined;
    if (!hasOrbit) {
      return vec3Or(light.pos, [0, 10, 10]);
    }
    var radius = Number(light.orbit_radius != null ? light.orbit_radius : light.radius);
    if (!(radius > 0)) { radius = 4; }
    var height = Number(light.height);
    if (!isFinite(height)) { height = 3; }
    var theta = Number(light.theta);
    if (!isFinite(theta)) { theta = 0; }
    var angularVelocity = Number(light.angular_velocity);
    if (!isFinite(angularVelocity)) { angularVelocity = 0; }
    var seconds = Number(t || 0) * 0.001;
    var angle = theta + angularVelocity * seconds;
    return [
      target[0] + Math.cos(angle) * radius,
      target[1] + Math.sin(angle) * radius,
      target[2] + height,
    ];
  }

  function wgpuDebugEnabled() {
    return !!(
      global.__vfGeomDebug === true ||
      global.__vfMirrorDebug === true ||
      global.__vfLightDebug === true
    );
  }

  function planarFrameCenter(frame) {
    if (!frame) { return [0.0, 0.0, 0.0]; }
    var midU = 0.5 * (Number(frame.minU || 0.0) + Number(frame.maxU == null ? (Number(frame.minU || 0.0) + Number(frame.spanU || 0.0)) : frame.maxU));
    var midV = 0.5 * (Number(frame.minV || 0.0) + Number(frame.maxV == null ? (Number(frame.minV || 0.0) + Number(frame.spanV || 0.0)) : frame.maxV));
    return addVec3(frame.point, addVec3(scaleVec3(frame.uAxis, midU), scaleVec3(frame.vAxis, midV)));
  }

  function fmtVec3(v) {
    return "[" +
      Number(v && v[0] || 0.0).toFixed(4) + "," +
      Number(v && v[1] || 0.0).toFixed(4) + "," +
      Number(v && v[2] || 0.0).toFixed(4) + "]";
  }

  function debugMirrorPlane(label, meshLike, frame, extra) {
    if (!wgpuDebugEnabled()) { return; }
    var meshId = String(meshLike && meshLike.id || "");
    if (meshId !== "back_mirror" && String(meshLike && meshLike.surface_system && meshLike.surface_system.kind || "").toLowerCase().trim() !== "screen") {
      return;
    }
    var now = Date.now();
    var key = String(label || "") + "::" + meshId;
    if (!global.__vfMirrorPlaneDebugLast) {
      global.__vfMirrorPlaneDebugLast = Object.create(null);
    }
    if ((now - Number(global.__vfMirrorPlaneDebugLast[key] || 0)) < 650) {
      return;
    }
    global.__vfMirrorPlaneDebugLast[key] = now;
    var center = frame ? planarFrameCenter(frame) : null;
    var parts = [
      "[DEBUG-MIRROR-PLANE]",
      "label=" + String(label || ""),
      "mesh=" + meshId,
      "center=" + fmtVec3(center),
      "normal=" + fmtVec3(frame && frame.normal),
      "point=" + fmtVec3(frame && frame.point),
      "meshCenter=" + fmtVec3(meshLike && meshLike.center),
      "rev=" + String(meshReverseFacing(meshLike)),
      "surface=" + String(meshLike && meshLike.surface_system && meshLike.surface_system.kind || ""),
      "verts=" + String(meshLike && meshLike.vertices && meshLike.vertices.length || 0)
    ];
    if (extra) {
      parts.push(String(extra));
    }
    wlog("warn", parts.join(" "));
  }

  function debugSurfaceBind(label, meshLike, extra) {
    if (!wgpuDebugEnabled()) { return; }
    var meshId = String(meshLike && meshLike.id || "");
    if (meshId !== "back_mirror" && String(meshLike && meshLike.surface_system && meshLike.surface_system.kind || "").toLowerCase().trim() !== "screen") {
      return;
    }
    var now = Date.now();
    var key = String(label || "") + "::" + meshId;
    if (!global.__vfSurfaceBindDebugLast) {
      global.__vfSurfaceBindDebugLast = Object.create(null);
    }
    if ((now - Number(global.__vfSurfaceBindDebugLast[key] || 0)) < 650) {
      return;
    }
    global.__vfSurfaceBindDebugLast[key] = now;
    var MmLocal = getMath();
    var modelMatrix = resolveAnimatedModelMatrix(
      meshLike,
      0,
      meshLike && meshLike.center || [0, 0, 0],
      meshLike && meshLike.rotation || [0, 0, 0],
      meshLike && meshLike.scale || [1, 1, 1],
      MmLocal
    ) || (MmLocal && MmLocal.mat4Identity ? MmLocal.mat4Identity() : null);
    var rawNormal = modelMatrix ? normalizeVec3(transformDirMat4(modelMatrix, [0, 0, 1]), [0, 0, 1]) : [0, 0, 1];
    var reverseNormal = meshReverseFacing(meshLike) ? scaleVec3(rawNormal, -1.0) : rawNormal;
    wlog(
      "warn",
      "[DEBUG-MIRROR-SURFACE] label=" + String(label || "") +
      " mesh=" + meshId +
      " rawNormal=" + fmtVec3(rawNormal) +
      " flaggedNormal=" + fmtVec3(reverseNormal) +
      " center=" + fmtVec3(meshLike && meshLike.center) +
      " flags=" + String(meshLike && meshLike.surface_system && meshLike.surface_system.reverse_facing === true ? 1 : 0) +
      (extra ? " " + String(extra) : "")
    );
  }

  function tryDerivePlanarFrameFromPoints(points) {
    try {
      return derivePlanarFrameFromPoints(points);
    } catch (_) {
      return null;
    }
  }

  function visiblePlanarPointsForMesh(meshLike, t, modelMatrix) {
    void t;
    if (!meshLike || typeof meshLike !== "object") { return null; }
    if (meshLike.vertices && meshLike.vertices.length >= 30) {
      var visiblePoints = planarPointsFromMeshVertices(meshLike, modelMatrix);
      if (Array.isArray(visiblePoints) && visiblePoints.length >= 3) {
        return visiblePoints;
      }
    }
    var authoredPoints = planarPointsFromQuadSpec(meshLike, modelMatrix);
    if (Array.isArray(authoredPoints) && authoredPoints.length >= 3) {
      return authoredPoints;
    }
    return null;
  }

  function frameFromQuadLikePoints(points) {
    if (!Array.isArray(points) || points.length < 4) {
      return null;
    }
    var p0 = points[0];
    var p1 = points[1];
    var p3 = points[3];
    var uAxis = normalizeVec3(subVec3(p1, p0), [1.0, 0.0, 0.0]);
    var normal = normalizeVec3(crossVec3(subVec3(p1, p0), subVec3(p3, p0)), [0.0, 0.0, 1.0]);
    var vAxis = normalizeVec3(crossVec3(normal, uAxis), orthogonalUnitVector(uAxis));
    var minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (var i = 0; i < points.length; i += 1) {
      var rel = subVec3(points[i], p0);
      var u = dotVec3(rel, uAxis);
      var v = dotVec3(rel, vAxis);
      if (u < minU) { minU = u; }
      if (u > maxU) { maxU = u; }
      if (v < minV) { minV = v; }
      if (v > maxV) { maxV = v; }
    }
    return {
      point: p0.slice(),
      normal: normal.slice(),
      uAxis: uAxis.slice(),
      vAxis: vAxis.slice(),
      minU: minU,
      minV: minV,
      maxU: maxU,
      maxV: maxV,
      spanU: maxU - minU,
      spanV: maxV - minV
    };
  }

  function meshReverseFacing(meshLike) {
    return !!(
      (meshLike && meshLike.reverse_facing === true) ||
      (meshLike && meshLike.surface_system && meshLike.surface_system.reverse_facing === true)
    );
  }

  function mirrorFrameForLightMesh(meshLike, t) {
    if (!meshLike) { return null; }
    var modelMatrix = resolveAnimatedModelMatrix(
      meshLike,
      t,
      meshLike.center || [0, 0, 0],
      meshLike.rotation || [0, 0, 0],
      meshLike.scale || [1, 1, 1],
      getMath()
    ) || (meshLike._modelMatrix || getMath().mat4Identity());
    var points = visiblePlanarPointsForMesh(meshLike, t, modelMatrix);
    if (!Array.isArray(points) || points.length < 3) { return null; }
    var frame = meshLike.vertices && meshLike.vertices.length === 40 && points.length >= 4
      ? frameFromQuadLikePoints(points)
      : tryDerivePlanarFrameFromPoints(points);
    if (!frame) { return null; }
    return frame;
  }

  function resolveLinkedMirrorLight(lightSpec, sourceLightsById, meshById, t) {
    var reflectOfId = String(lightSpec && lightSpec.reflect_of_light_id || "").trim();
    var mirrorMeshId = String(lightSpec && lightSpec.reflect_mirror_mesh_id || "").trim();
    if (!reflectOfId && !mirrorMeshId) { return lightSpec; }
    if (reflectOfId && !mirrorMeshId) {
      failFast("reflected light requires both reflect_of_light_id and reflect_mirror_mesh_id");
    }
    var sourceLight = reflectOfId ? sourceLightsById && sourceLightsById[reflectOfId] : lightSpec;
    var mirrorMesh = meshById && meshById[mirrorMeshId];
    if (reflectOfId && !sourceLight) {
      failFast('reflected light source "' + reflectOfId + '" was not found');
    }
    if (!mirrorMesh) {
      failFast('reflected light mirror mesh "' + mirrorMeshId + '" was not found in rendered scene parts');
    }
    var runtime = createPlanarMirrorRuntime(mirrorMesh, t, "reflected light");
    var frame = runtime.frame;
    var planePoint = runtime.center;
    var planeNormal = normalizeVec3(frame.normal, [0.0, 1.0, 0.0]);
    var clipEpsilon = runtime.epsilon(lightSpec.clip_epsilon_ratio, 1e-5);
    var sourceSide = dotVec3(subVec3(sourceLight.pos, planePoint), planeNormal);
    debugMirrorPlane(
      "light-reflect",
      mirrorMesh,
      frame,
      "source=" + fmtVec3(sourceLight.pos) +
      " reflectNormal=" + fmtVec3(planeNormal) +
      " sourceSide=" + Number(sourceSide || 0.0).toFixed(4) +
      " epsilon=extent*" + Number(lightSpec.clip_epsilon_ratio || 1e-5).toFixed(8) + "=" + clipEpsilon.toFixed(8) +
      " aperturePlanePoint=" + fmtVec3(planePoint)
    );
    var surfaceReflectivity = mirrorMesh.surface_system && mirrorMesh.surface_system.reflectivity;
    var authoredReflectivity = mirrorMesh.reflectivity == null ? surfaceReflectivity : mirrorMesh.reflectivity;
    var reflectivity = Math.max(0.0, Math.min(1.0, Number(authoredReflectivity == null ? 1.0 : authoredReflectivity) || 0.0));
    var reflectedPos = reflectPointAcrossPlane(sourceLight.pos, planePoint, planeNormal);
    var reflectedTarget = reflectPointAcrossPlane(sourceLight.target, planePoint, planeNormal);
    if (!reflectOfId && normalizeLightKind(lightSpec.kind) !== "projected") {
      var directResolved = Object.assign({}, lightSpec, {
        reflect_mirror_mesh_id: "",
        casts_shadow: lightSpec.mirror_source_direct_casts_shadow === false ? false : lightSpec.casts_shadow
      });
      if (sourceSide > clipEpsilon && reflectivity > 1e-4) {
        var solkattAperture = runtime.aperturePacket(mirrorMeshId, planeNormal, lightSpec.clip_epsilon_ratio, 1e-5);
        var solkatt = Object.assign({}, lightSpec, {
          id: String(lightSpec.id || "") + "::solkatt",
          kind: "projected",
          kind_code: 2.0,
          pos: reflectedPos,
          target: reflectedTarget,
          direction_f32: normalizeVec3(subVec3(reflectedTarget, reflectedPos), [0.0, 0.0, -1.0]),
          intensity: clampPositiveNumber(lightSpec.intensity, 0.0) * reflectivity,
          power: clampPositiveNumber(lightSpec.power, 0.0) * reflectivity,
          casts_shadow: lightSpec.casts_shadow !== false,
          show_marker: false,
          reflect_mirror_mesh_id: mirrorMeshId,
          projected_aperture: solkattAperture,
          motion: "mirror_solkatt"
        });
        return [directResolved, solkatt];
      }
      return [directResolved];
    }
    var resolved = Object.assign({}, lightSpec, {
      pos: reflectedPos,
      target: reflectedTarget,
      motion: "linked_reflection"
    });
    if (resolved.intensity != null) {
      resolved.intensity = clampPositiveNumber(resolved.intensity, 0.0) * reflectivity;
    }
    if (resolved.power != null) {
      resolved.power = clampPositiveNumber(resolved.power, 0.0) * reflectivity;
    }
    if (!(sourceSide > clipEpsilon)) {
      resolved.intensity = 0.0;
      resolved.power = 0.0;
      resolved.casts_shadow = false;
    }
    if (!(reflectivity > 1e-4)) {
      resolved.intensity = 0.0;
      resolved.power = 0.0;
      resolved.casts_shadow = false;
    }
    if (!resolved.aperture_mesh_id) {
      resolved.aperture_mesh_id = mirrorMeshId;
    }
    if (normalizeLightKind(resolved.kind) === "projected") {
      resolved.projected_aperture = runtime.aperturePacket(mirrorMeshId, planeNormal, lightSpec.clip_epsilon_ratio, 1e-5);
    }
    return resolved;
  }

  function resolveProjectedLightFromMeshId(lightSpec, meshById, t) {
    if (!lightSpec || normalizeLightKind(lightSpec.kind) !== "projected") { return lightSpec; }
    if (lightSpec.projected_aperture && typeof lightSpec.projected_aperture === "object") { return lightSpec; }
    var apertureMeshId = String(lightSpec.aperture_mesh_id || "").trim();
    if (!apertureMeshId) {
      failFast("projected light requires aperture_mesh_id or projected_aperture");
    }
    var apertureMesh = meshById && meshById[apertureMeshId];
    if (!apertureMesh) {
      failFast('projected light aperture mesh "' + apertureMeshId + '" was not found in rendered scene parts');
    }
    var runtime = createPlanarMirrorRuntime(apertureMesh, t, "projected light aperture");
    debugMirrorPlane("light-aperture", apertureMesh, runtime.frame, "apertureCenter=" + fmtVec3(runtime.center));
    return Object.assign({}, lightSpec, {
      projected_aperture: runtime.aperturePacket(apertureMeshId, runtime.frame.normal, lightSpec.clip_epsilon_ratio, 1e-5)
    });
  }

  function planarShadowPointsForMesh(meshLike, t) {
    if (!meshLike || typeof meshLike !== "object") { return null; }
    var meshKind = String(meshLike.kind || "").toLowerCase().trim();
    var isQuadLike = meshKind === "quad" || (meshLike.surface_system && meshLike.size != null);
    var isRenderQuad = !!(meshLike.vertices && meshLike.vertices.length === 40);
    if (!isQuadLike && !isRenderQuad) {
      return null;
    }
    var modelMatrix = resolveAnimatedModelMatrix(
      meshLike,
      t,
      meshLike.center || [0, 0, 0],
      meshLike.rotation || [0, 0, 0],
      meshLike.scale || [1, 1, 1],
      getMath()
    ) || (meshLike._modelMatrix || getMath().mat4Identity());
    return visiblePlanarPointsForMesh(meshLike, t, modelMatrix);
  }

  function planarFrameForShadowMesh(meshLike, t) {
    if (!meshLike || typeof meshLike !== "object") { return null; }
    if (meshLike.visible === false || meshLike.casts_shadow === false) { return null; }
    var points = planarShadowPointsForMesh(meshLike, t);
    if (!Array.isArray(points) || points.length < 3) { return null; }
    var runtime = createPlanarMirrorRuntime(meshLike, t, "planar shadow frame");
    var frame = runtime.frame;
    debugMirrorPlane("shadow-frame", meshLike, frame, "");
    var extent = 0.0;
    for (var i = 0; i < points.length; i += 1) {
      var rel = subVec3(points[i], frame.point);
      extent = Math.max(extent, Math.sqrt(dotVec3(rel, rel)));
      if (Math.abs(dotVec3(rel, frame.normal)) > Math.max(1e-3, extent * 1e-3)) {
        return null;
      }
    }
    return frame;
  }

  function buildPlanarContactOccluder(meshLike, t) {
    var frame = planarFrameForShadowMesh(meshLike, t);
    if (!frame) { return null; }
    var isScreenSurface = isPlanarScreenShadowSurface(meshLike);
    if (isScreenSurface) { return null; }
    debugMirrorPlane("analytic-shadow", meshLike, frame, "");
    var runtime = createPlanarMirrorRuntime(meshLike, t, "planar contact occluder");
    var packet = runtime.aperturePacket(meshLike && meshLike.id, frame.normal, null, 1e-5);
    if (isScreenSurface) {
      var cornerValues = [
        runtime.corners.bottomLeft,
        runtime.corners.bottomRight,
        runtime.corners.topRight,
        runtime.corners.topLeft
      ].map(function (worldPoint) {
        var rel = subVec3(worldPoint, runtime.center);
        return {
          world: worldPoint,
          local: [dotVec3(rel, frame.uAxis), dotVec3(rel, frame.vAxis)],
          z: Number(worldPoint && worldPoint[2] || 0.0) || 0.0
        };
      }).sort(function (a, b) {
        return a.z - b.z;
      });
      var bottomA = cornerValues[0];
      var bottomB = cornerValues[1];
      var worldUpInPlane = subVec3([0.0, 0.0, 1.0], scaleVec3(frame.normal, dotVec3([0.0, 0.0, 1.0], frame.normal)));
      var upLen = Math.sqrt(dotVec3(worldUpInPlane, worldUpInPlane));
      if (!(upLen > 1e-6)) {
        return null;
      }
      worldUpInPlane = scaleVec3(worldUpInPlane, 1.0 / upLen);
      var stripHeight = Math.max(packet.clip_epsilon || 0.0, runtime.extent * 0.018);
      var stripLocal = [
        bottomA.local,
        bottomB.local
      ];
      for (var stripIndex = 1; stripIndex >= 0; stripIndex -= 1) {
        var raisedWorld = addVec3(cornerValues[stripIndex].world, scaleVec3(worldUpInPlane, stripHeight));
        var raisedRel = subVec3(raisedWorld, runtime.center);
        stripLocal.push([
          dotVec3(raisedRel, frame.uAxis),
          dotVec3(raisedRel, frame.vAxis)
        ]);
      }
      packet.points = stripLocal;
      packet.contact_mode = 1.0;
      packet.contact_band = Math.max(packet.clip_epsilon || 0.0, runtime.extent * 0.012);
      return packet;
    }
    packet.contact_band = Math.max(packet.clip_epsilon || 0.0, runtime.extent * 0.025);
    return packet;
  }

  function resolvePlanarContactOccluderForLight(parts, light, t) {
    if (!Array.isArray(parts) || !light) {
      return null;
    }
    var best = null;
    var bestScore = Infinity;
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var meshLike = part && part.mesh;
      var occluder = buildPlanarContactOccluder(meshLike, t);
      if (!occluder) {
        continue;
      }
      var surfaceKind = String(meshLike && meshLike.surface_system && meshLike.surface_system.kind || "").toLowerCase().trim();
      if (surfaceKind !== "screen" && !(meshLike && meshLike.planar_contact_shadow === true)) {
        continue;
      }
      var normal = normalizeVec3(occluder.plane_normal, [0.0, 0.0, 1.0]);
      var horizontalScore = Math.abs(dotVec3(normal, [0.0, 0.0, 1.0]));
      if (horizontalScore > 0.75) {
        continue;
      }
      var score = horizontalScore;
      if (surfaceKind === "screen") {
        score -= 1.0;
      }
      if (score < bestScore) {
        bestScore = score;
        best = occluder;
      }
    }
    return best;
  }

  // Normal ADD emission uses the same linear RGB controls in 2D and 3D.
  // Emissivity is the legacy dimensionless base-colour gain. RGB emission is
  // additive radiance in the existing display-light scale, never ambient/GI.
  var lightingOwners = new WeakMap();
  var nextLightingOwner = 1;
  function lightingOwnerKey(mesh) {
    if (!mesh || typeof mesh !== "object") { return 0; }
    if (!lightingOwners.has(mesh)) {
      if (nextLightingOwner > 0xffffffff) { failFast("renderer lighting owner identity exhausted"); }
      lightingOwners.set(mesh, nextLightingOwner++);
    }
    return lightingOwners.get(mesh);
  }

  function materialEmissionRgb(mesh) {
    mesh = mesh || {};
    var value = mesh.emission;
    if (value == null || typeof value === "number") {
      var gain = Number(value == null ? mesh.emissivity || 0 : value);
      if (!Number.isFinite(gain) || gain < 0) { failFast("invalid material emission gain"); }
      var base = parseColor(mesh.color || "white");
      return [base[0] * gain, base[1] * gain, base[2] * gain];
    }
    if (!Array.isArray(value) || value.length !== 3 || value.some(function (x) { return typeof x !== "number" || !Number.isFinite(x) || x < 0; })) {
      failFast("renderer emission requires linear RGB; spectral transport is not implemented");
    }
    return value.slice();
  }

  function emissiveSceneLights(meshLike, t, includeInactive) {
    var parts = Array.isArray(meshLike && meshLike.parts) ? meshLike.parts : [meshLike];
    var out = [];
    parts.forEach(function (mesh) {
      if (!mesh || (mesh.visible === false && !includeInactive)) { return; }
      if (mesh.emission == null && mesh.emissivity == null) { return; }
      var rgb = materialEmissionRgb(mesh);
      var gain = Math.max(rgb[0], rgb[1], rgb[2]);
      if (!(gain > 0) && !includeInactive) { return; }
      var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      var flarePoints = mesh.show_glare === true ? [] : null;
      var flareRadius = 0;
      var surfaceArea = 0, surfaceMoment = [0, 0, 0];
      function includePoint(point, radius) {
        if (!point.every(Number.isFinite) || !Number.isFinite(radius)) { failFast("emitter requires finite rendered geometry"); }
        for (var k = 0; k < 3; k += 1) {
          lo[k] = Math.min(lo[k], point[k] - radius);
          hi[k] = Math.max(hi[k], point[k] + radius);
        }
      }
      var instanceStride = mesh.instance_kind === "point-impostor" ? 8 : mesh.instance_kind === "line-impostor" ? 12 : 0;
      if (instanceStride) {
        // These shaders consume WORLD-space centers/endpoints and radii, not
        // the shared quad or sc.model. Keep one existing bounds point proxy
        // per part, enclosing every drawn instance (including endpoint widths).
        var instances = mesh.instances || [];
        var instanceCount = Number(mesh.instance_count || 0);
        if (!Number.isSafeInteger(instanceCount) || instanceCount < 0 || instanceCount * instanceStride > instances.length) {
          failFast("emitter instance count exceeds rendered geometry");
        }
        var sampleStride = Math.max(1, Math.ceil(instanceCount / 16));
        for (var ii = 0; ii < instanceCount; ii += 1) {
          var base = ii * instanceStride;
          var start = [Number(instances[base]), Number(instances[base + 1]), Number(instances[base + 2])];
          var startRadius = Math.abs(Number(instances[base + 3]));
          includePoint(start, startRadius);
          var sample = flarePoints && ii % sampleStride === 0;
          if (sample) {
            flarePoints.push(start);
            flareRadius = Math.max(flareRadius, startRadius);
          }
          if (instanceStride === 12) {
            var end = [Number(instances[base + 4]), Number(instances[base + 5]), Number(instances[base + 6])];
            var endRadius = Math.abs(Number(instances[base + 7]));
            includePoint(end, endRadius);
            if (sample) {
              flarePoints.push(end);
              flareRadius = Math.max(flareRadius, endRadius);
            }
          }
        }
        if (!instanceCount) {
          if (!includeInactive) { return; }
          // A linked descriptor cannot keep emitting after the last instance
          // disappears. Retain only its owner/material binding with zero power.
          gain = 0; lo = [0,0,0]; hi = [0,0,0];
        }
      } else {
        var vertices = mesh.vertices;
        if (!vertices || vertices.length < 10) { return; }
        var matrix = resolveAnimatedModelMatrix(mesh, t, mesh.center || [0,0,0], mesh.rotation || [0,0,0], mesh.scale || [1,1,1], getMath());
        var indices = mesh.indices && mesh.indices.length ? mesh.indices : null;
        var count = indices ? indices.length : vertices.length / 10;
        var triangle = mesh.topology === "triangle-list" ? [] : null;
        for (var i = 0; i < count; i += 1) {
          var index = indices ? Number(indices[i]) : i;
          var at = index * 10;
          if (mesh.texture?.kind === "filament" && vertices[at+7] > 0) continue;
          var point = transformPointMat4(matrix, [Number(vertices[at]), Number(vertices[at + 1]), Number(vertices[at + 2])]);
          includePoint(point, 0);
          if (!triangle) continue;
          triangle.push(point);
          if (triangle.length === 3) {
            var a = triangle[0], b = triangle[1], c = triangle[2];
            var cross = crossVec3(subVec3(b, a), subVec3(c, a));
            var area = Math.hypot(cross[0], cross[1], cross[2]);
            surfaceArea += area;
            for (var axis = 0; axis < 3; axis += 1) {
              surfaceMoment[axis] += area * (a[axis] + b[axis] + c[axis]) / 3;
            }
            triangle.length = 0;
          }
        }
        if (flarePoints) {
          var vertexCount = vertices.length / 10;
          // Glass and metal carry material tags and do not emit glare.
          if(mesh.texture?.kind === "filament"){
            let count=0;
            while(count<vertexCount && vertices[count*10+7]===0)count++;
            vertexCount=count;
          }
          var vertexStride = Math.max(1, Math.ceil(vertexCount / 32));
          for (var v = 0; v < vertexCount; v += vertexStride) {
            var offset = v * 10;
            flarePoints.push(transformPointMat4(matrix,
              [Number(vertices[offset]), Number(vertices[offset + 1]), Number(vertices[offset + 2])]));
          }
        }
      }
      // Uniform emissivity weights the point approximation by emitted surface area.
      var center = surfaceArea > 0 ? surfaceMoment.map(value => value / surfaceArea)
        : lo.map((value, axis) => (value + hi[axis]) * 0.5);
      var radii = center.map((value, axis) => Math.max(value - lo[axis], hi[axis] - value));
      var radius = Math.hypot(radii[0], radii[1], radii[2]);
      var authoredId = Object.prototype.hasOwnProperty.call(mesh, "_authored_id") ? mesh._authored_id : mesh.id;
      var owner = lightingOwnerKey(mesh);
      out.push({id: String(authoredId || "emitter") + "::emission:" + owner,
        emission_mesh_id: String(authoredId || ""), emission_owner: owner,
        kind: "point", pos: center, color: [rgb[0]/Math.max(gain,1e-30), rgb[1]/Math.max(gain,1e-30), rgb[2]/Math.max(gain,1e-30), 1],
        intensity: mesh.visible === false ? 0 : gain, range: 0, source_radius: radius,
        casts_shadow: mesh.show_shadows !== false, show_marker: false,
        show_glare: mesh.show_glare === true && !center.some((x,i) =>
          mesh.viewClip && (x < mesh.viewClip[i] || x > mesh.viewClip[i+4])),
        flare_points: flarePoints, flare_radius: flareRadius});
    });
    return out;
  }

  function defaultSceneLight(meshLike) {
    var standalone = !Array.isArray(meshLike?.parts);
    var parts = !standalone ? meshLike.parts :
      meshLike?.mode3d !== false && meshLike?.vertices ? [meshLike] : [];
    var bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    var found = false;
    for (var partIndex = 0; partIndex < parts.length; partIndex += 1) {
      var mesh = parts[partIndex];
      if (!mesh || String(mesh.topology || "") !== "triangle-list" ||
          mesh.visible === false || mesh.no_lighting === true || mesh.receives_lighting === false) {
        continue;
      }
      var vertices = mesh.lightBounds || mesh.vertices;
      if (!vertices || vertices.length < 3) { continue; }
      var stride = vertices.length % 10 === 0 ? 10 : 3;
      for (var vertexIndex = 0; vertexIndex + 2 < vertices.length; vertexIndex += stride) {
        var x = Number(vertices[vertexIndex]);
        var y = Number(vertices[vertexIndex + 1]);
        var z = Number(vertices[vertexIndex + 2]);
        if (![x, y, z].every(Number.isFinite)) { continue; }
        bounds[0] = Math.min(bounds[0], x); bounds[3] = Math.max(bounds[3], x);
        bounds[1] = Math.min(bounds[1], y); bounds[4] = Math.max(bounds[4], y);
        bounds[2] = Math.min(bounds[2], z); bounds[5] = Math.max(bounds[5], z);
        found = true;
      }
    }
    if (!found) { return null; }
    var center = [
      (bounds[0] + bounds[3]) * 0.5,
      (bounds[1] + bounds[4]) * 0.5,
      (bounds[2] + bounds[5]) * 0.5
    ];
    var span = Math.max(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2], 1e-6);
    return {
      id: "__vf_default_key",
      pos: [center[0] + span * 1.5, center[1] - span * 1.5, center[2] + span * 2.0],
      target: center,
      color: "white",
      // Grouping surfaces in one pass must preserve the scale of the key light.
      intensity: 6 * Math.max(1, span * span),
      range: span * 8,
      casts_shadow: false,
      show_marker: false
    };
  }

  function resolveSceneLights(rawLights, meshLike, t) {
    var authored = Array.isArray(rawLights) ? rawLights : [];
    // A same-authored-id descriptor controls shape/range/cones, while the
    // actual emitting object remains authoritative for position/RGB/power and
    // visibility. Repeated/absent labels never implicitly select an object.
    var states = emissiveSceneLights(meshLike, t, true);
    var byId = Object.create(null), linkedOwners = Object.create(null);
    states.forEach(function (state) {
      if (!state.emission_mesh_id) { return; }
      (byId[state.emission_mesh_id] || (byId[state.emission_mesh_id] = [])).push(state);
    });
    var sourceLights = authored.map(function (descriptor) {
      var matches = descriptor && byId[String(descriptor.id || "")];
      if (!matches || matches.length !== 1) { return descriptor; }
      var state = matches[0];
      linkedOwners[state.emission_owner] = true;
      return Object.assign({}, descriptor, {pos:state.pos, color:state.color,
        intensity:state.intensity, power:state.intensity,
        emission_owner:state.emission_owner, emission_mesh_id:state.emission_mesh_id,
        source_radius:descriptor.source_radius == null ? state.source_radius : descriptor.source_radius});
    });
    sourceLights = sourceLights.concat(states.filter(function (state) {
      return state.intensity > 0 && !linkedOwners[state.emission_owner];
    }));
    if (!sourceLights.length && !(meshLike && meshLike.ambient_level != null)) {
      var fallbackLight = defaultSceneLight(meshLike);
      if (fallbackLight) { sourceLights = [fallbackLight]; }
    }
    var baseLights = sourceLights.map(function (l) { return normalizeLight(l, t); });
    var sourceLightsById = Object.create(null);
    for (var i = 0; i < baseLights.length; i += 1) {
      var sourceLight = baseLights[i];
      if (sourceLight && sourceLights[i] && sourceLights[i].id) {
        sourceLightsById[String(sourceLights[i].id)] = sourceLight;
      }
    }
    var meshById = Object.create(null);
    var partSpecs = Array.isArray(meshLike && meshLike.parts) ? meshLike.parts : [];
    for (var pi = 0; pi < partSpecs.length; pi += 1) {
      var partMesh = partSpecs[pi];
      if (partMesh && partMesh.id) {
        meshById[String(partMesh.id)] = partMesh;
      }
    }
    var directLights = [];
    var apertureLights = [];
    baseLights.forEach(function (lightSpec) {
      var resolved = resolveLinkedMirrorLight(lightSpec, sourceLightsById, meshById, t);
      var items = Array.isArray(resolved) ? resolved : [resolved];
      for (var ri = 0; ri < items.length; ri += 1) {
        var resolvedItem = resolveProjectedLightFromMeshId(items[ri], meshById, t);
        if (resolvedItem && resolvedItem.motion === "mirror_solkatt") {
          apertureLights.push(resolvedItem);
        } else {
          directLights.push(resolvedItem);
        }
      }
    });
    return directLights.concat(apertureLights);
  }

  function sceneMeshForLightResolution(meshLike, parts, authoredPartsForResolution) {
    if (!meshLike) {
      return meshLike;
    }
    var runtimeParts = [];
    var seen = Object.create(null);
    if (Array.isArray(parts)) {
      for (var i = 0; i < parts.length; i += 1) {
        var renderedMesh = parts[i] && parts[i].mesh ? parts[i].mesh : null;
        if (!renderedMesh) { continue; }
        runtimeParts.push(renderedMesh);
        if (renderedMesh.id) { seen[String(renderedMesh.id)] = true; }
      }
    }
    var authoredParts = [];
    if (Array.isArray(meshLike.parts)) {
      authoredParts = authoredParts.concat(meshLike.parts);
    }
    if (Array.isArray(meshLike.optical_parts)) {
      authoredParts = authoredParts.concat(meshLike.optical_parts);
    }
    if (Array.isArray(authoredPartsForResolution)) {
      authoredParts = authoredParts.concat(authoredPartsForResolution);
    }
    for (var j = 0; j < authoredParts.length; j += 1) {
      var authoredMesh = authoredParts[j];
      if (!authoredMesh) { continue; }
      var authoredId = authoredMesh.id ? String(authoredMesh.id) : "";
      if (authoredId && seen[authoredId]) { continue; }
      runtimeParts.push(authoredMesh);
      if (authoredId) { seen[authoredId] = true; }
    }
    if (!runtimeParts.length) {
      return meshLike;
    }
    return Object.assign({}, meshLike, { parts: runtimeParts });
  }

  function lightsForRenderer(rawLights, offscreenFrame) {
    if (!Array.isArray(rawLights)) { return []; }
    if (offscreenFrame !== true) { return rawLights; }
    var filtered = [];
    for (var i = 0; i < rawLights.length; i += 1) {
      var light = rawLights[i];
      if (light && String(light.reflect_of_light_id || "").trim()) {
        continue;
      }
      if (light && String(light.reflect_mirror_mesh_id || "").trim()) {
        var directOnly = Object.assign({}, light);
        directOnly.mirror_source_direct_casts_shadow = false;
        filtered.push(directOnly);
        continue;
      }
      filtered.push(light);
    }
    return filtered;
  }

  function lightsForMesh(rawLights, offscreenFrame, meshLike) {
    var rendererLights = lightsForRenderer(rawLights, offscreenFrame);
    var meshId = String(meshLike && meshLike.id || "").trim();
    if (!meshId) { return rendererLights; }
    var out = [];
    for (var i = 0; i < rendererLights.length; i += 1) {
      var light = rendererLights[i];
      var kind = normalizeLightKind(light && light.kind);
      var apertureMeshId = String(light && (light.aperture_mesh_id || light.aperture_face_id) || "").trim();
      var mirrorMeshId = String(light && light.reflect_mirror_mesh_id || "").trim();
      if (kind === "projected" && (apertureMeshId === meshId || mirrorMeshId === meshId)) {
        continue;
      }
      out.push(light);
    }
    return out;
  }

  function normalizeLight(light, t) {
    light = light || {};
    if (light.clip_epsilon != null && light.clip_epsilon_ratio == null) {
      failFast("native_scene light clip_epsilon is absolute; use clip_epsilon_ratio");
    }
    var pos = resolveLightPosition(light, t);
    var kind = normalizeLightKind(light.kind);
    var defaultShowMarker = kind === "projected" ? false : true;
    var intensity = clampPositiveNumber(light.intensity != null ? light.intensity : light.power, 24.0);
    var range = clampPositiveNumber(light.range, 0.0);
    var innerRad = radiansFromDegrees(light.inner_cone_deg, 14.0);
    var outerRad = radiansFromDegrees(light.outer_cone_deg, 22.0);
    return {
      id: String(light.id || ""),
      emission_mesh_id: String(light.emission_mesh_id || ""),
      emission_owner: Number(light.emission_owner || 0) >>> 0,
      pos: pos,
      target: vec3Or(light.target, [0, 0, 0]),
      color_f32: parseColor(light.color || "white"),
      marker_color_f32: parseColor(light.marker_color || light.source_color || light.color || "white"),
      model: light.model || "blinn_phong",
      intensity: intensity,
      direction_f32: resolveLightDirection(light, pos),
      kind: kind,
      kind_code: kind === "spot" ? 1.0 : (kind === "projected" ? 2.0 : 0.0),
      inner_cone_cos: Math.cos(Math.min(innerRad, outerRad)),
      outer_cone_cos: Math.cos(Math.max(innerRad, outerRad)),
      range: range,
      casts_shadow: light.casts_shadow !== false,
      show_marker: light.show_marker !== undefined ? light.show_marker !== false : defaultShowMarker,
      show_glare: light.show_glare === true,
      flare_points: light.flare_points,
      flare_radius: light.flare_radius,
      source_radius: clampPositiveNumber(light.source_radius, 0.0),
      spread: clampPositiveNumber(light.spread, 1.0),
      aperture_mesh_id: String(light.aperture_mesh_id || light.aperture_face_id || ""),
      reflect_of_light_id: String(light.reflect_of_light_id || ""),
      reflect_mirror_mesh_id: String(light.reflect_mirror_mesh_id || ""),
      mirror_source_direct_casts_shadow: light.mirror_source_direct_casts_shadow === false ? false : true,
      clip_epsilon_ratio: clampPositiveNumber(light.clip_epsilon_ratio, 1e-5),
      projected_aperture: light && light.projected_aperture && typeof light.projected_aperture === "object"
        ? light.projected_aperture
        : null,
    };
  }

  function chooseShadowUp(direction) {
    var dir = normalizeVec3(direction, [0.0, 0.0, -1.0]);
    var worldUp = [0.0, 0.0, 1.0];
    if (Math.abs(dotVec3(dir, worldUp)) > 0.95) {
      worldUp = [0.0, 1.0, 0.0];
    }
    return normalizeVec3(worldUp, [0.0, 0.0, 1.0]);
  }

  function shadowCasterParts(parts, includeScreens) {
    if (!Array.isArray(parts)) { return []; }
    var allowScreenCasters = includeScreens !== false;
    var out = [];
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var mesh = part && part.mesh;
      if (!mesh || part.topology !== "triangle-list") { continue; }
      if (mesh.visible === false) { continue; }
      if (mesh.casts_shadow === false) { continue; }
      if (!allowScreenCasters && isPlanarScreenShadowSurface(mesh)) { continue; }
      if (mesh.pickable === false && mesh.no_lighting === true) { continue; }
      if (String(mesh.blend_mode || "") === "additive") { continue; }
      out.push(part);
    }
    return out;
  }

  function planarContactParts(parts) {
    if (!Array.isArray(parts)) { return []; }
    var out = [];
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var mesh = part && part.mesh;
      if (!mesh || part.topology !== "triangle-list") { continue; }
      if (mesh.visible === false) { continue; }
      if (mesh.casts_shadow === false) { continue; }
      if (mesh.pickable === false && mesh.no_lighting === true) { continue; }
      if (String(mesh.blend_mode || "") === "additive") { continue; }
      out.push(part);
    }
    return out;
  }

  function shadowFitParts(casterParts, parts) {
    var out = [];
    var seen = {};
    function addPart(part) {
      if (!part || typeof part !== "object") { return; }
      var mesh = part.mesh;
      if (!mesh || part.topology !== "triangle-list") { return; }
      var id = String(mesh.id || "") || ("part@" + String(out.length));
      if (seen[id]) { return; }
      seen[id] = true;
      out.push(part);
    }
    if (Array.isArray(casterParts)) {
      for (var ci = 0; ci < casterParts.length; ci += 1) {
        addPart(casterParts[ci]);
      }
    }
    if (Array.isArray(parts)) {
      for (var pi = 0; pi < parts.length; pi += 1) {
        var part = parts[pi];
        var mesh = part && part.mesh;
        if (!mesh || mesh.visible === false) { continue; }
        if (mesh.receives_shadow === false) { continue; }
        if (mesh.pickable === false && mesh.no_lighting === true) { continue; }
        if (String(mesh.blend_mode || "") === "additive") { continue; }
        addPart(part);
      }
    }
    return out;
  }

  function modelMatrixSignature(model) {
    var sig = "";
    for (var i = 0; i < 16; i += 1) {
      if (i > 0) { sig += ","; }
      sig += String(Number(model && model[i] || 0));
    }
    return sig;
  }

  function buildShadowCasterSignature(parts, t, MmLocal) {
    if (!Array.isArray(parts) || !parts.length) { return ""; }
    var chunks = [];
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var mesh = part && part.mesh;
      if (!mesh) { continue; }
      var model = resolveAnimatedModelMatrix(
        mesh,
        t,
        mesh.center || [0, 0, 0],
        mesh.rotation || [0, 0, 0],
        mesh.scale || [1, 1, 1],
        MmLocal
      ) || (mesh._modelMatrix || MmLocal.mat4Identity());
      var modelSig = modelMatrixSignature(model);
      chunks.push(
        String(mesh.id || "") + ":" +
        String(mesh.kind || "") + ":" +
        String((mesh.vertices && mesh.vertices.length) || 0) + ":" +
        String((part && part.ibCount) || 0) + ":" +
        modelSig
      );
    }
    return chunks.join("|");
  }

  function collectShadowWorldPoints(parts, t, MmLocal) {
    var points = [];
    if (!Array.isArray(parts)) { return points; }
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i];
      var mesh = part && part.mesh;
      if (!mesh || part.topology !== "triangle-list") { continue; }
      if (mesh.visible === false) { continue; }
      if (mesh.pickable === false && mesh.no_lighting === true) { continue; }
      if (String(mesh.blend_mode || "") === "additive") { continue; }
      var model = resolveAnimatedModelMatrix(
        mesh,
        t,
        mesh.center || [0, 0, 0],
        mesh.rotation || [0, 0, 0],
        mesh.scale || [1, 1, 1],
        MmLocal
      ) || (mesh._modelMatrix || MmLocal.mat4Identity());
      var modelSig = modelMatrixSignature(model);
      var verts = mesh.vertices;
      if (!verts || verts.length < 30) { continue; }
      if (part._shadowWorldPointsModelSig === modelSig && Array.isArray(part._shadowWorldPointsCache) && part._shadowWorldPointsCache.length) {
        Array.prototype.push.apply(points, part._shadowWorldPointsCache);
        continue;
      }
      var transformedPoints = [];
      for (var vi = 0; vi + 9 < verts.length; vi += 10) {
        transformedPoints.push(transformPointMat4(model, [verts[vi], verts[vi + 1], verts[vi + 2]]));
      }
      part._shadowWorldPointsModelSig = modelSig;
      part._shadowWorldPointsCache = transformedPoints;
      Array.prototype.push.apply(points, transformedPoints);
    }
    return points;
  }

  // A single perspective shadow map cannot cover all directions from an
  // interior point light. Use exact segments for closed axis-aligned boxes.
  function shadowBox(part, t, math) {
    const indices = part.mesh.indices;
    if (indices?.length !== 36 || part.mesh.transparent || part.mesh.instances) return null;
    const points = collectShadowWorldPoints([part], t, math);
    const axes = [0,1,2].map(k => [...new Set(points.map(p => p[k]))].sort((a,b) => a-b));
    if (axes.some(axis => axis.length !== 2)) return null;
    const corners = points.map(p => axes.reduce((v,axis,k) => v | ((p[k] === axis[1]) << k), 0));
    // Each face must have two complementary triangles sharing its diagonal.
    const faces = new Map();
    for (let i=0; i<36; i+=3) {
      const a=corners[indices[i]], b=corners[indices[i+1]], c=corners[indices[i+2]];
      if (a===b || b===c || a===c) return null;
      const span = (a^b) | (a^c);
      if (![3,5,6].includes(span)) return null;
      const face = (span << 3) | (a & b & c);
      const missing = a^b^c;
      if (!faces.has(face)) faces.set(face, missing);
      else if ((faces.get(face)^missing) === span) faces.set(face, -1);
      else return null;
    }
    return faces.size === 6 ? [axes.map(a=>a[0]), axes.map(a=>a[1])] : null;
  }

  function shadowCasterPartsForLight(casterParts, light, t) {
    var out = [];
    if (!Array.isArray(casterParts) || !light) { return out; }
    var excludeApertureCaster = normalizeLightKind(light.kind) === "projected";
    var apertureCasterId = excludeApertureCaster && light && light.projected_aperture && light.projected_aperture.mesh_id
      ? String(light.projected_aperture.mesh_id)
      : "";
    for (var cpi = 0; cpi < casterParts.length; cpi += 1) {
      var casterPart = casterParts[cpi];
      var casterMesh = casterPart && casterPart.mesh;
      if (!casterMesh) { continue; }
      if (light.emission_owner && lightingOwnerKey(casterMesh) === light.emission_owner) { continue; }
      if (apertureCasterId && String(casterMesh.id || "") === apertureCasterId) {
        continue;
      }
      if (canPlanarSurfaceCastShadowForLight(casterMesh, light, t)) {
        out.push(casterPart);
      }
    }
    return out;
  }

  function isPlanarScreenShadowSurface(meshLike) {
    if (!meshLike || typeof meshLike !== "object") {
      return false;
    }
    var surfaceKind = String(meshLike.surface_system && meshLike.surface_system.kind || "").toLowerCase().trim();
    if (surfaceKind === "screen") {
      return true;
    }
    var meshKind = String(meshLike.kind || "").toLowerCase().trim();
    var isPlanar = meshKind === "quad" || meshLike.size != null || (meshLike.vertices && meshLike.vertices.length === 40);
    return isPlanar && meshLike.no_backface_specular === true && meshLike.receives_shadow === false;
  }

  function canPlanarSurfaceCastShadowForLight(meshLike, light, t) {
    if (!isPlanarScreenShadowSurface(meshLike) || !light || normalizeLightKind(light.kind) === "projected") {
      return true;
    }
    var lightKind = normalizeLightKind(light.kind);
    var runtime = createPlanarMirrorRuntime(meshLike, t, "planar shadow light gate");
    var frame = runtime.frame;
    var planePoint = runtime.center;
    var planeNormal = normalizeVec3(frame.normal, [0.0, 1.0, 0.0]);
    var lightSide = dotVec3(subVec3(vec3Or(light.pos, [0.0, 0.0, 0.0]), planePoint), planeNormal);
    if (lightKind === "point") {
      return Math.abs(lightSide) > 1e-4;
    }
    var targetSide = dotVec3(subVec3(vec3Or(light.target, planePoint), planePoint), planeNormal);
    if (Math.abs(lightSide) <= 1e-4 || Math.abs(targetSide) <= 1e-4) {
      return true;
    }
    debugMirrorPlane(
      "shadow-gate",
      meshLike,
      frame,
      "light=" + fmtVec3(light.pos) +
      " target=" + fmtVec3(light.target) +
      " lightSide=" + Number(lightSide || 0.0).toFixed(4) +
      " targetSide=" + Number(targetSide || 0.0).toFixed(4) +
      " casts=" + String(lightSide * targetSide < 0.0)
    );
    return lightSide * targetSide < 0.0;
  }

  function fitShadowViewProjection(light, worldPoints, MmLocal) {
    if (!light || !Array.isArray(worldPoints) || !worldPoints.length) { return null; }
    var eye = vec3Or(light.pos, [0.0, 0.0, 0.0]);
    var aperture = normalizeLightKind(light.kind) === "projected" && light && light.projected_aperture && typeof light.projected_aperture === "object"
      ? light.projected_aperture
      : null;
    if (aperture) {
      var aperturePacket = requirePlanarPacket(aperture, "projected shadow aperture");
      var planePoint = aperturePacket.planePoint;
      var planeNormal = normalizeVec3(aperturePacket.planeNormal, [0.0, 0.0, 1.0]);
      var uAxis = normalizeVec3(aperturePacket.uAxis, [1.0, 0.0, 0.0]);
      var vAxis = normalizeVec3(aperturePacket.vAxis, [0.0, 1.0, 0.0]);
      var aperturePts = aperturePacket.points;
      var clipEpsilon = Math.max(0.0, Number(aperture.clip_epsilon || 0.0) || 0.0);
      var lightSide = dotVec3(subVec3(eye, planePoint), planeNormal);
      var targetProj = subVec3(planePoint, scaleVec3(planeNormal, lightSide));
      var target = addVec3(targetProj, scaleVec3(planeNormal, -Math.max(1.0, Math.abs(lightSide))));
      var forwardA = normalizeVec3(subVec3(target, eye), [0.0, 0.0, -1.0]);
      var upA = chooseShadowUp(forwardA);
      var viewA = mat4LookAt(eye, target, upA);
      function localSide(a, b, p) {
        return ((b[0] - a[0]) * (p[1] - a[1])) - ((b[1] - a[1]) * (p[0] - a[0]));
      }
      function pointInApertureLocal(local) {
        if (!Array.isArray(aperturePts) || aperturePts.length < 3) { return false; }
        var sign = 0.0;
        for (var ai = 0; ai < aperturePts.length; ai += 1) {
          var a = aperturePts[ai];
          var b = aperturePts[(ai + 1) % aperturePts.length];
          var side = localSide(a, b, local);
          if (Math.abs(side) <= 1e-6) { continue; }
          if (sign === 0.0) {
            sign = side > 0.0 ? 1.0 : -1.0;
            continue;
          }
          if ((side > 0.0 ? 1.0 : -1.0) !== sign) { return false; }
        }
        return true;
      }
      function projectedPointAccepted(worldPoint) {
        var pointSide = dotVec3(subVec3(worldPoint, planePoint), planeNormal);
        var receiverSide = (-Math.sign(lightSide || 1.0)) * pointSide;
        if (!(receiverSide > clipEpsilon)) { return false; }
        var ray = subVec3(worldPoint, eye);
        var denom = dotVec3(planeNormal, ray);
        if (Math.abs(denom) <= 1e-6) { return false; }
        var tHit = dotVec3(subVec3(planePoint, eye), planeNormal) / denom;
        if (!(tHit > 1e-4 && tHit < (1.0 - 1e-4))) { return false; }
        var hit = addVec3(eye, scaleVec3(ray, tHit));
        var rel = subVec3(hit, planePoint);
        var local = [dotVec3(rel, uAxis), dotVec3(rel, vAxis)];
        return pointInApertureLocal(local);
      }
      var candidatePoints = [];
      for (var pi = 0; pi < aperturePts.length; pi += 1) {
        var apt = aperturePts[pi];
        candidatePoints.push(addVec3(planePoint, addVec3(scaleVec3(uAxis, Number(apt[0]) || 0.0), scaleVec3(vAxis, Number(apt[1]) || 0.0))));
      }
      for (var wi = 0; wi < worldPoints.length; wi += 1) {
        if (projectedPointAccepted(worldPoints[wi])) {
          candidatePoints.push(worldPoints[wi]);
        }
      }
      var minDistA = Infinity;
      var maxDistA = 0.0;
      var maxTanXA = 0.0;
      var maxTanYA = 0.0;
      for (var ci = 0; ci < candidatePoints.length; ci += 1) {
        var pViewA = transformPointMat4(viewA, candidatePoints[ci]);
        var distA = -Number(pViewA[2] || 0.0);
        if (!(distA > 1e-4)) { continue; }
        if (distA < minDistA) { minDistA = distA; }
        if (distA > maxDistA) { maxDistA = distA; }
        maxTanXA = Math.max(maxTanXA, Math.abs(Number(pViewA[0] || 0.0)) / distA);
        maxTanYA = Math.max(maxTanYA, Math.abs(Number(pViewA[1] || 0.0)) / distA);
      }
      if (!(maxDistA > 1e-3) || !(minDistA < Infinity)) { return null; }
      var nearA = Math.max(0.05, minDistA * 0.98);
      var farA = Math.max(nearA + 1.0, maxDistA * 1.04);
      maxTanXA = Math.max(maxTanXA, 1e-3);
      maxTanYA = Math.max(maxTanYA, 1e-3);
      var aspectA = Math.max(1e-3, maxTanXA / maxTanYA);
      var fovYA = 2.0 * Math.atan(maxTanYA);
      var projA = MmLocal.mat4PerspectiveZ01(fovYA, aspectA, nearA, farA);
      return {
        view: viewA,
        projection: projA,
        viewProjection: MmLocal.mat4Mul(projA, viewA),
        bias: Math.max(0.0008, Math.min(0.0035, 0.0010 + ((farA - nearA) * 0.00002)))
      };
    }
    var target;
    if (normalizeLightKind(light.kind) === "point") {
      target = [0.0, 0.0, 0.0];
      for (var centerIndex = 0; centerIndex < worldPoints.length; centerIndex += 1) {
        target = addVec3(target, worldPoints[centerIndex]);
      }
      target = scaleVec3(target, 1.0 / Math.max(1, worldPoints.length));
    } else {
      target = Array.isArray(light.target) ? vec3Or(light.target, [0.0, 0.0, 0.0]) : addVec3(eye, vec3Or(light.direction_f32, [0.0, 0.0, -1.0]));
    }
    var forward = normalizeVec3(subVec3(target, eye), [0.0, 0.0, -1.0]);
    var up = chooseShadowUp(forward);
    var view = mat4LookAt(eye, target, up);
    var minDist = Infinity;
    var maxDist = 0.0;
    var maxTanX = 0.0;
    var maxTanY = 0.0;
    for (var i = 0; i < worldPoints.length; i += 1) {
      var pView = transformPointMat4(view, worldPoints[i]);
      var dist = -Number(pView[2] || 0.0);
      if (!(dist > 1e-4)) { continue; }
      if (dist < minDist) { minDist = dist; }
      if (dist > maxDist) { maxDist = dist; }
      maxTanX = Math.max(maxTanX, Math.abs(Number(pView[0] || 0.0)) / dist);
      maxTanY = Math.max(maxTanY, Math.abs(Number(pView[1] || 0.0)) / dist);
    }
    if (!(maxDist > 1e-3) || !(minDist < Infinity)) { return null; }
    var near = Math.max(0.05, minDist * 0.8);
    var far = Math.max(near + 1.0, maxDist * 1.1);
    maxTanX = Math.max(maxTanX, 1e-3);
    maxTanY = Math.max(maxTanY, 1e-3);
    var aspect = Math.max(1e-3, maxTanX / maxTanY);
    var fovY = 2.0 * Math.atan(maxTanY);
    var proj = MmLocal.mat4PerspectiveZ01(fovY, aspect, near, far);
    return {
      view: view,
      projection: proj,
      viewProjection: MmLocal.mat4Mul(proj, view),
      bias: Math.max(0.0008, Math.min(0.0035, 0.0010 + ((far - near) * 0.00002)))
    };
  }

  function meshTiming(meshLike) {
    var timing = meshLike && meshLike.animation_timing && typeof meshLike.animation_timing === "object"
      ? meshLike.animation_timing
      : {};
    var fps = Math.max(1, Number(timing.fps || 30) | 0);
    var durationSeconds = Math.max(0.001, Number(timing.duration_seconds || 10.0));
    var boundary = String(timing.boundary || "repeat");
    var frameCount = Math.max(1, Math.round(fps * durationSeconds));
    return {
      fps: fps,
      duration_seconds: durationSeconds,
      boundary: boundary,
      frameCount: frameCount
    };
  }

  function resolveMeshFramePosition(framePos, timing) {
    timing = timing || meshTiming(null);
    var frameCount = Math.max(1, Number(timing.frameCount || 1) | 0);
    var boundary = String(timing.boundary || "repeat");
    if (frameCount <= 1) { return 0.0; }
    var step = Math.max(0.0, Number(framePos) || 0.0);
    if (boundary === "stop") {
      return Math.min(step, frameCount - 1);
    }
    if (boundary === "reset") {
      return step >= frameCount ? 0.0 : step;
    }
    if (boundary === "mirror") {
      var span = frameCount - 1;
      var period = span * 2;
      if (period <= 0) { return 0.0; }
      var mirrored = step % period;
      if (mirrored < 0) { mirrored += period; }
      if (mirrored > span) { mirrored = period - mirrored; }
      return mirrored;
    }
    var repeated = step % frameCount;
    return repeated < 0 ? repeated + frameCount : repeated;
  }

  function resolveMeshTrackSample(t, count, timing) {
    if (!(count > 0)) { return { index0: 0, index1: 0, mix: 0.0 }; }
    if (count <= 1) { return { index0: 0, index1: 0, mix: 0.0 }; }
    timing = timing || meshTiming(null);
    var framePos = Math.max(0.0, Number(t || 0) * 0.001 * timing.fps);
    var resolved = resolveMeshFramePosition(framePos, timing);
    var scaled;
    var index0;
    var mix;
    if (timing.boundary === "repeat" || timing.boundary === "reset") {
      scaled = (resolved / Math.max(1e-6, timing.frameCount)) * count;
      index0 = Math.floor(scaled);
      mix = scaled - index0;
      index0 = ((index0 % count) + count) % count;
      return { index0: index0, index1: (index0 + 1) % count, mix: mix };
    }
    scaled = (resolved / Math.max(1e-6, timing.frameCount - 1)) * (count - 1);
    if (scaled <= 0.0) { return { index0: 0, index1: 0, mix: 0.0 }; }
    if (scaled >= (count - 1)) { return { index0: count - 1, index1: count - 1, mix: 0.0 }; }
    index0 = Math.floor(scaled);
    mix = scaled - index0;
    return { index0: index0, index1: index0 + 1, mix: mix };
  }

  function sampleMeshVec3Track(track, t, fallback, timing) {
    if (!Array.isArray(track) || !track.length) { return vec3Or(fallback, [0, 0, 0]); }
    var sample = resolveMeshTrackSample(t, track.length, timing);
    var a = vec3Or(track[sample.index0], vec3Or(fallback, [0, 0, 0]));
    var b = vec3Or(track[sample.index1], vec3Or(fallback, [0, 0, 0]));
    return [
      a[0] + ((b[0] - a[0]) * sample.mix),
      a[1] + ((b[1] - a[1]) * sample.mix),
      a[2] + ((b[2] - a[2]) * sample.mix),
    ];
  }

  function meshMatrix4FromValue(value) {
    if (value && value.length === 16) {
      return value;
    }
    if (Array.isArray(value) && value.length === 4) {
      return [
        Number(value[0][0]), Number(value[1][0]), Number(value[2][0]), Number(value[3][0]),
        Number(value[0][1]), Number(value[1][1]), Number(value[2][1]), Number(value[3][1]),
        Number(value[0][2]), Number(value[1][2]), Number(value[2][2]), Number(value[3][2]),
        Number(value[0][3]), Number(value[1][3]), Number(value[2][3]), Number(value[3][3]),
      ];
    }
    return null;
  }

  function sampleMeshMatrixTrack(track, t, timing) {
    if (!Array.isArray(track) || !track.length) { return null; }
    var sample = resolveMeshTrackSample(t, track.length, timing);
    return meshMatrix4FromValue(track[sample.index0]);
  }

  // Coordinates live in the mesh, so text follows the same transform,
  // clipping, light and depth tests as the printed surface.
  function latexSurfaceMapping(mesh) {
    const {texture,vertices} = mesh;
    if (mesh._latexMap?.vertices === vertices && mesh._latexMap.texture === texture) return mesh._latexMap;
    const points = planarPointsFromMeshVertices(mesh,null);
    let center, width, height, radius=0, u=[1,0,0], v=[0,0,1];
    if (texture.mapping === "cylinder") {
      const low = points[0].slice(), high = low.slice();
      for (const p of points) for (let i=0;i<3;i++) {
        low[i]=Math.min(low[i],p[i]); high[i]=Math.max(high[i],p[i]);
      }
      center = low.map((x,i)=>(x+high[i])/2);
      radius = (high[0]-low[0]+high[1]-low[1])/4;
      width = 2.45*radius;
      height = high[2]-low[2];
    } else {
      const frame = derivePlanarFrameFromPoints(points);
      u=frame.uAxis; v=frame.vAxis;
      width=frame.spanU; height=frame.spanV;
      center=frame.point.map((x,i)=>x+u[i]*(frame.minU+width/2)+v[i]*(frame.minV+height/2));
    }
    const ink=texture.ink;
    const scale=0.86*Math.min(width/ink.width,height/ink.height);
    return mesh._latexMap = {vertices,texture,center,u,v,radius,size:[ink.width*scale,ink.height*scale]};
  }

  function surfaceLocalBounds(meshLike) {
    if (meshLike) {
      var localKind = String(meshLike.kind || "").toLowerCase().trim();
      var localHasSurfaceSystem = !!meshLike.surface_system;
      if (localKind === "quad" || (localHasSurfaceSystem && meshLike.size != null)) {
        var quadFrame = derivePlanarSurfaceLocalFrame(meshLike);
        var quadPoints = planarPointsFromQuadSpec(meshLike, null);
        if (Array.isArray(quadPoints) && quadPoints.length >= 3) {
          var qMinX = Infinity, qMinY = Infinity, qMaxX = -Infinity, qMaxY = -Infinity;
          for (var qi = 0; qi < quadPoints.length; qi += 1) {
            var qPoint = quadPoints[qi];
            var qU = dotVec3(qPoint, quadFrame.uAxis);
            var qV = dotVec3(qPoint, quadFrame.vAxis);
            if (qU < qMinX) { qMinX = qU; }
            if (qU > qMaxX) { qMaxX = qU; }
            if (qV < qMinY) { qMinY = qV; }
            if (qV > qMaxY) { qMaxY = qV; }
          }
          return {
            minX: qMinX,
            minY: qMinY,
            spanX: Math.max(1e-4, qMaxX - qMinX),
            spanY: Math.max(1e-4, qMaxY - qMinY),
            uAxis: quadFrame.uAxis,
            vAxis: quadFrame.vAxis
          };
        }
      }
    }
    var frame = derivePlanarSurfaceLocalFrame(meshLike);
    var points = planarPointsFromMeshVertices(meshLike, null);
    // Field-mesh packets flatten the inner/rightmost grid axis first
    // (edge 0 -> 1). Surface U is the outer/leftmost axis, so the texture
    // basis is the reverse of the packet's first/second planar edge order.
    var textureUAxis = frame.vAxis;
    var textureVAxis = frame.uAxis;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < points.length; i += 1) {
      var point = points[i];
      var u = dotVec3(point, textureUAxis);
      var v = dotVec3(point, textureVAxis);
      if (u < minX) { minX = u; }
      if (u > maxX) { maxX = u; }
      if (v < minY) { minY = v; }
      if (v > maxY) { maxY = v; }
    }
    return {
      minX: minX,
      minY: minY,
      spanX: maxX - minX,
      spanY: maxY - minY,
      uAxis: textureUAxis,
      vAxis: textureVAxis
    };
  }

  function resolveAnimatedModelMatrix(meshLike, t, fallbackCenter, fallbackRotation, fallbackScale, MmLocal) {
    var tracks = meshLike && meshLike.tracks && typeof meshLike.tracks === "object" ? meshLike.tracks : null;
    var timing = meshTiming(meshLike);
    if (tracks && tracks.transform) {
      var trackedMatrix = sampleMeshMatrixTrack(tracks.transform, t, timing);
      if (trackedMatrix) { return trackedMatrix; }
    }
    if (shouldUseUploadedModelMatrix(meshLike)) {
      return meshLike._modelMatrix;
    }
    var center = fallbackCenter;
    var rotation = fallbackRotation;
    var scale = fallbackScale;
    if (tracks && tracks.center) {
      center = sampleMeshVec3Track(tracks.center, t, fallbackCenter, timing);
    }
    if (tracks && tracks.rotation) {
      rotation = sampleMeshVec3Track(tracks.rotation, t, fallbackRotation, timing);
    }
    if (tracks && tracks.scale) {
      scale = sampleMeshVec3Track(tracks.scale, t, fallbackScale, timing);
    }
    if (MmLocal && typeof MmLocal.mat4ModelTRS === "function") {
      return MmLocal.mat4ModelTRS(center, rotation, scale);
    }
    return meshLike && meshLike._modelMatrix ? meshLike._modelMatrix : (MmLocal && typeof MmLocal.mat4Identity === "function" ? MmLocal.mat4Identity() : null);
  }

  function isIdentityMat4(m) {
    if (!Array.isArray(m) || m.length !== 16) { return false; }
    for (var i = 0; i < 16; i += 1) {
      var expected = (i % 5 === 0) ? 1.0 : 0.0;
      if (Math.abs((Number(m[i]) || 0.0) - expected) > 1e-7) {
        return false;
      }
    }
    return true;
  }

  function vecHasNonDefault(value, fallback) {
    if (!Array.isArray(value)) { return false; }
    for (var i = 0; i < Math.min(value.length, fallback.length); i += 1) {
      if (Math.abs((Number(value[i]) || 0.0) - Number(fallback[i])) > 1e-7) {
        return true;
      }
    }
    return false;
  }

  function shouldUseUploadedModelMatrix(meshLike) {
    var matrix = meshLike && meshLike._modelMatrix;
    if (!Array.isArray(matrix) || matrix.length !== 16) { return false; }
    if (!isIdentityMat4(matrix)) { return true; }
    return !(
      vecHasNonDefault(meshLike.center, [0.0, 0.0, 0.0]) ||
      vecHasNonDefault(meshLike.rotation, [0.0, 0.0, 0.0]) ||
      vecHasNonDefault(meshLike.scale, [1.0, 1.0, 1.0])
    );
  }

  function resolveSceneMeshById(sceneMesh, meshId) {
    var wantedId = String(meshId || "").trim();
    if (!wantedId || !sceneMesh || !Array.isArray(sceneMesh.parts)) {
      return null;
    }
    for (var i = 0; i < sceneMesh.parts.length; i += 1) {
      var candidate = sceneMesh.parts[i];
      if (String(candidate && candidate.id || "").trim() === wantedId) {
        return candidate;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // VfGeomWgpu — one renderer per canvas
  // ---------------------------------------------------------------------------
  function VfGeomWgpu(canvas, getMeshFn) {
    this._canvas     = canvas;
    this._getMesh    = getMeshFn;
    this._device     = null;
    this._ctx        = null;
    this._format     = null;
    this._pipeTri    = null;
    this._pipeLine   = null;
    this._pipeTriAlpha = null;
    this._pipeTriMultiply = null;
    this._pipeTriAdditive = null;
    this._pipeSphereInst = null;
    this._pipeCylinderInst = null;
    this._pipePointImpostor = null;
    this._pipeLineImpostor = null;
    this._bindLayout = null;
    this._depthTex   = null;
    this._msaaTex    = null;
    this._frameColorTex = null;
    this._frameColorView = null;
    this._frameColorW = 0;
    this._frameColorH = 0;
    this._frameSceneColorTex = null;
    this._frameSceneColorView = null;
    this._frameSceneColorW = 0;
    this._frameSceneColorH = 0;
    this._frameBlitBindGroup = null;
    this._frameBlitSourceView = null;
    this._uniformBuf = null;
    this._bindGroup  = null;
    this._vb         = null;
    this._ib         = null;
    this._ibCount    = 0;
    this._topology   = "triangle-list";
    this._parts      = null;
    this._scenePartSpecsForLightResolution = null;
    this._lastMesh   = null;
    this._lastMeshRevision = -1;
    this._lastFrameViewProj = null;
    this._lastFrameFlipU = false;
    this._lastFrameFlipV = false;
    this._depthW     = 0;
    this._depthH     = 0;
    this._msaaW      = 0;
    this._msaaH      = 0;
    this._running    = false;
    this._raf        = 0;
    this._renderOnDemand = false;
    this._renderPending = false;
    this._gpuWorkPending = false;
    this._renderQueuedWhileGpuPending = false;
    this._resizeRaf  = 0;
    this._presentedFirstFrame = false;
    // Picking
    this._objectId      = 0;       // set by display.js before init
    this._pickTex       = null;    // rg32uint render target
    this._pickDepthTex  = null;
    this._pickUb        = null;    // picking uniform buffer (PICK_UB_SIZE bytes)
    this._pickBG        = null;    // picking bind group
    this._pickReadBuf   = null;    // mapAsync readback buffer for small pick neighborhood
    this._pickW         = 0;
    this._pickH         = 0;
    this._pickPending   = false;   // readback in flight
    this._pickCallback  = null;    // fn(object_id, simplex_id, x, y) called after readback
    this._renderEvidenceSequence = 0;
    this._lastSurfacePassCount = 0;
    this._lastShadowDrawCount = 0;
    this._lastShadowCacheHitCount = 0;
    this._lastActiveLightCount = 0;
    this._clusteredLightPlanner = clusteredLightPlannerFrom(global.VfClusteredLightPlan);
    this._clusteredLightGrid = Object.assign({}, DEFAULT_CLUSTERED_LIGHT_GRID);
    this._clusteredLightMaxLightsPerCluster = DEFAULT_CLUSTERED_LIGHT_CAP;
    this._clusteredLightPlan = null;
    this._lastPlannedLightCount = 0;
    this._clusteredLightBindLayout = null;
    this._clusteredLightBindGroup = null;
    this._clusteredLightClusterBuffer = null;
    this._clusteredLightRecordBuffer = null;
    this._clusteredLightClusterCapacity = 0;
    this._clusteredLightRecordCapacity = 0;
    this._clusteredLightStorageBytes = 0;
    this._clusteredLightRecordStorageBytes = 0;
  }

  VfGeomWgpu.prototype = {
    _debugRenderEvidence: function () {
      var targetPixels = 0;
      var targetBytes = 0;
      var parts = Array.isArray(this._parts) ? this._parts : [];
      for (var i = 0; i < parts.length; i += 1) {
        var part = parts[i];
        if (!part || !part.surfaceColorTex) { continue; }
        targetPixels += Math.max(0, Number(part.surfaceAllocatedPixels || 0) || 0);
        targetBytes += Math.max(0, Number(part.surfaceAllocatedBytes || 0) || 0);
      }
      return {
        schema: "vf-render-evidence/1",
        frameId: String(this._frameId || ""),
        frameSequence: Math.max(0, Number(this._renderEvidenceSequence || 0) || 0),
        width: Math.max(0, Number(this._canvas && this._canvas.width || 0) || 0),
        height: Math.max(0, Number(this._canvas && this._canvas.height || 0) || 0),
        format: String(this._format || ""),
        sampleCount: SAMPLE_COUNT,
        surfacePasses: Math.max(0, Number(this._lastSurfacePassCount || 0) || 0),
        surfaceTargetPixels: targetPixels,
        surfaceTargetBytes: targetBytes,
        shadowDraws: Math.max(0, Number(this._lastShadowDrawCount || 0) || 0),
        shadowCacheHits: Math.max(0, Number(this._lastShadowCacheHitCount || 0) || 0),
        activeLights: Math.max(0, Number(this._lastActiveLightCount || 0) || 0),
        plannedLights: Math.max(0, Number(this._lastPlannedLightCount || 0) || 0),
        lightClusters: Math.max(0, Number(this._clusteredLightPlan && this._clusteredLightPlan.clusterCount || 0) || 0),
        lightClusterAssignments: Math.max(0, Number(this._clusteredLightPlan && this._clusteredLightPlan.assignmentCount || 0) || 0),
        lightClusterOverflowAssignments: Math.max(0, Number(this._clusteredLightPlan && this._clusteredLightPlan.overflowAssignmentCount || 0) || 0),
        lightClusterOverflowClusters: Math.max(0, Number(this._clusteredLightPlan && this._clusteredLightPlan.overflowClusterCount || 0) || 0),
        lightClusterCap: Math.max(0, Number(this._clusteredLightMaxLightsPerCluster || 0) || 0),
        lightClusterStorageBytes: Math.max(0, Number(this._clusteredLightStorageBytes || 0) || 0),
        lightRecordStorageBytes: Math.max(0, Number(this._clusteredLightRecordStorageBytes || 0) || 0)
      };
    },

    _clusteredLightsForScene: function (lights, meshLike) {
      return appendInternalGeometryEmitters(lights, meshLike);
    },

    _planClusteredLightsForFrame: function (lights, camera) {
      var planner = this._clusteredLightPlanner || clusteredLightPlannerFrom(global.VfClusteredLightPlan);
      if (!planner || typeof planner.planClusteredLights !== "function") {
        this._clusteredLightPlan = null;
        this._lastPlannedLightCount = 0;
        return null;
      }
      this._clusteredLightPlanner = planner;
      var grid = this._clusteredLightGrid || DEFAULT_CLUSTERED_LIGHT_GRID;
      var capacity = this._clusteredLightMaxLightsPerCluster || DEFAULT_CLUSTERED_LIGHT_CAP;
      // Up to four lights use ordinary uniforms in the plot material shader.
      if (this._renderOnDemand && this._collectPlotGuides && (lights?.length ?? 0)<=4) {
        this._lastPlannedLightCount = lights?.length ?? 0;
        this._clusteredLightPlan = null;
        if(!this._plotEmptyClusters || !this._clusteredLightBindGroup) {
          this._uploadClusteredLightStorage(null,[]);
          this._plotEmptyClusters = true;
        }
        return null;
      }
      this._plotEmptyClusters = false;
      var inputs = conservativeClusteredLightInputs(lights, grid);
      var projectedInputs = camera && typeof planner.planViewClusteredLights === "function"
        ? projectedClusteredLightInputs(lights)
        : null;
      var plan = null;
      if (projectedInputs) {
        try {
          plan = planner.planViewClusteredLights({
            grid: grid,
            camera: camera,
            lights: projectedInputs,
            maxLightsPerCluster: capacity
          });
        } catch (_) {
          plan = null;
        }
      }
      if (!plan) {
        plan = planner.planClusteredLights({
          grid: grid,
          lights: inputs,
          maxLightsPerCluster: capacity
        });
      }
      this._clusteredLightPlan = plan;
      this._lastPlannedLightCount = inputs.length;
      if (this._device) {
        this._uploadClusteredLightStorage(plan, lights);
      }
      return plan;
    },

    _uploadClusteredLightStorage: function (plan, lights) {
      if (!this._device || !this._clusteredLightBindLayout) { return; }
      var grid = this._clusteredLightGrid || DEFAULT_CLUSTERED_LIGHT_GRID;
      var cap = this._clusteredLightMaxLightsPerCluster || DEFAULT_CLUSTERED_LIGHT_CAP;
      var lightCount = Array.isArray(lights) ? lights.length : 0;
      var clusterData = packClusteredLightPlan(plan, grid, cap, lightCount);
      var recordData = packClusteredLightRecords(lights);
      var clusterBytes = clusterData.byteLength;
      var recordBytes = recordData.byteLength;
      var rebuilt = false;
      if (!this._clusteredLightClusterBuffer || this._clusteredLightClusterCapacity < clusterBytes) {
        if (this._clusteredLightClusterBuffer) { try { this._clusteredLightClusterBuffer.destroy(); } catch (_) {} }
        this._clusteredLightClusterCapacity = nextStorageCapacity(clusterBytes);
        this._clusteredLightClusterBuffer = this._device.createBuffer({
          label: "vf-clustered-light-plan",
          size: this._clusteredLightClusterCapacity,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        });
        rebuilt = true;
      }
      if (!this._clusteredLightRecordBuffer || this._clusteredLightRecordCapacity < recordBytes) {
        if (this._clusteredLightRecordBuffer) { try { this._clusteredLightRecordBuffer.destroy(); } catch (_) {} }
        this._clusteredLightRecordCapacity = nextStorageCapacity(recordBytes);
        this._clusteredLightRecordBuffer = this._device.createBuffer({
          label: "vf-clustered-light-records",
          size: this._clusteredLightRecordCapacity,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        });
        rebuilt = true;
      }
      this._device.queue.writeBuffer(this._clusteredLightClusterBuffer, 0, clusterData);
      this._device.queue.writeBuffer(this._clusteredLightRecordBuffer, 0, recordData);
      this._clusteredLightStorageBytes = clusterBytes;
      this._clusteredLightRecordStorageBytes = recordBytes;
      if (rebuilt || !this._clusteredLightBindGroup) {
        this._clusteredLightBindGroup = this._device.createBindGroup({
          layout: this._clusteredLightBindLayout,
          entries: [
            { binding: 0, resource: { buffer: this._clusteredLightClusterBuffer } },
            { binding: 1, resource: { buffer: this._clusteredLightRecordBuffer } }
          ]
        });
      }
    },

    _bindClusteredLightStorage: function (pass) {
      if (pass && this._clusteredLightBindGroup && typeof pass.setBindGroup === "function") {
        pass.setBindGroup(1, this._clusteredLightBindGroup);
      }
    },

    _markPresentedFirstFrame: function () {
      var canvas = this._canvas;
      if (canvas && canvas.style) {
        canvas.style.visibility = "";
      }
      if (this._presentedFirstFrame) { return; }
      this._presentedFirstFrame = true;
      var host = canvas && canvas.parentElement;
      if (host && host.getAttribute && host.getAttribute("data-vf-geom-present-pending") === "1") {
        host.style.visibility = "";
        host.removeAttribute("data-vf-geom-present-pending");
      }
      try {
        if (typeof CustomEvent === "function") {
          canvas.dispatchEvent(new CustomEvent("vf-geom-first-frame", { bubbles: true }));
        }
      } catch (_) {}
    },

    _ensurePickTextures: function () {
      if (!this._device || !sharedWgpu) { return; }
      var c = this._canvas;
      var w = Math.max(1, c.width);
      var h = Math.max(1, c.height);
      if (this._pickTex && this._pickW === w && this._pickH === h) { return; }
      // Destroy old
      if (this._pickTex)      { try { this._pickTex.destroy(); }      catch(_){} }
      if (this._pickDepthTex) { try { this._pickDepthTex.destroy(); } catch(_){} }
      this._pickW = w; this._pickH = h;
      this._pickTex = this._device.createTexture({
        size: [w, h, 1],
        format: "rg32uint",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      this._pickDepthTex = this._device.createTexture({
        size: [w, h, 1], format: "depth24plus",
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      // Read back a tiny exact rg32uint neighborhood from the GPU pick buffer.
      // This reduces false background samples on moving edges without inventing
      // a larger hover radius in JS.
      if (this._pickReadBuf) { try { this._pickReadBuf.destroy(); } catch(_){} }
      this._pickPending = false;
      this._pickCallback = null;
      this._pendingPickPx = null;
      this._pickReadBuf = this._device.createBuffer({
        size: 256 * 31,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
    },

    _buildPickUniform: function (mvp, model, mesh) {
      var buf = new ArrayBuffer(PICK_UB_SIZE);
      var f32 = new Float32Array(buf);
      var u32 = new Uint32Array(buf);
      for (var i = 0; i < 16; i++) { f32[i]      = mvp[i]; }
      for (var i = 0; i < 16; i++) { f32[16 + i] = model[i]; }
      if (mesh?.viewClip) f32.set(mesh.viewClip,36);
      u32[32] = this._objectId >>> 0;  // offset 128
      return new Uint8Array(buf);
    },

    /** Ask for the object_id + simplex_id at canvas pixel (cx, cy). */
    pickAt: function (cx, cy, cb, radius = 1) {
      if (!this._device) {
        failFast("pickAt called before GPU device initialization completed");
      }
      if (!this._pickTex || !this._pickDepthTex || !this._pickReadBuf) {
        failFast("pickAt called before GPU pick textures were initialized");
      }
      if (this._pickPending) {
        wlog("warn", "pickAt skipped while previous GPU pick is pending");
        if (typeof cb === "function") {
          try { cb(0, 0); } catch (_) {}
        }
        return;
      }
      var self = this;
      var px = Math.max(0, Math.min(this._pickW - 1, Math.floor(cx)));
      var py = Math.max(0, Math.min(this._pickH - 1, Math.floor(cy)));
      const sampleRadius = Math.min(15, Math.max(1, Math.ceil(radius) || 1));
      var ox = Math.max(0, px - sampleRadius);
      var oy = Math.max(0, py - sampleRadius);
      var sampleW = Math.min(this._pickW - ox, (sampleRadius * 2) + 1);
      var sampleH = Math.min(this._pickH - oy, (sampleRadius * 2) + 1);
      var centerSX = px - ox;
      var centerSY = py - oy;
      var buf = this._pickReadBuf;
      this._pickPending = true;
      var safetyTimer = setTimeout(function () {
        if (self._pickReadBuf === buf && self._pickPending) {
          wlog("warn", "GPU pick readback timed out; dropping pending pick");
          self._pickPending = false;
          self._pickCallback = null;
          self._pendingPickPx = null;
        }
      }, 2500);
      // Schedule readback on a freshly rendered GPU pick pass.
      this._pickCallback = function() {
        buf.mapAsync(GPUMapMode.READ).then(function() {
          clearTimeout(safetyTimer);
          if (self._pickReadBuf !== buf) return;
          var u32 = new Uint32Array(buf.getMappedRange(0, 256 * sampleH));
          var u32PerRow = 256 / 4;
          var bestOid = 0;
          var bestSid = 0;
          var bestCount = 0;
          var nearestOid = 0;
          var nearestSid = 0;
          var nearestDistanceSq = Number.POSITIVE_INFINITY;
          var counts = Object.create(null);
          var sampleCount = 0;
          for (var sy = 0; sy < sampleH; sy += 1) {
            var rowOffset = sy * u32PerRow;
            for (var sx = 0; sx < sampleW; sx += 1) {
              var pixelOffset = rowOffset + (sx * 2);
              var sampleOid = u32[pixelOffset] >>> 0;
              var sampleSid = u32[pixelOffset + 1] >>> 0;
              if (!(sampleOid > 0)) { continue; }
              sampleCount += 1;
              var key = String(sampleOid);
              var nextCount = (counts[key] || 0) + 1;
              counts[key] = nextCount;
              if (nextCount > bestCount) {
                bestCount = nextCount;
                bestOid = sampleOid;
                bestSid = sampleSid;
              }
              var dx = sx - centerSX;
              var dy = sy - centerSY;
              var distSq = (dx * dx) + (dy * dy);
              if (distSq < nearestDistanceSq) {
                nearestDistanceSq = distSq;
                nearestOid = sampleOid;
                nearestSid = sampleSid;
              }
            }
          }
          var oid = nearestOid || bestOid || 0;
          var sid = nearestOid ? nearestSid : (bestOid ? bestSid : 0);
          var pickMeta = {
            occupiedHint: sampleCount > 0,
            bestOid: bestOid,
            bestCount: bestCount,
            sampleCount: sampleCount,
            nearestOid: nearestOid,
            nearestDistanceSq: nearestOid ? nearestDistanceSq : -1
          };
          buf.unmap();
          self._pickPending = false;
          if (cb) {
            cb(oid, sid, cx, cy, Object.assign({}, pickMeta, {
              _sample_count: sampleCount,
              _best_oid: bestOid,
              _nearest_oid: nearestOid
            }));
          }
        }).catch(function(e) {
          clearTimeout(safetyTimer);
          if (self._pickReadBuf !== buf) return;
          wlog("warn", "GPU pick readback failed: " + (e && e.message ? e.message : e));
          self._pickPending = false;
          self._pickCallback = null;
          self._pendingPickPx = null;
        });
        self._pickCallback = null;
      };
      this._pendingPickPx = [ox, oy, sampleW, sampleH];
      var now = global.performance && typeof global.performance.now === "function"
        ? global.performance.now()
        : Date.now();
      this._renderContent(now);
    },

    _ensureDepth: function () {
      var c = this._canvas;
      var w = Math.max(1, c.width);
      var h = Math.max(1, c.height);
      if (this._depthTex && this._depthW === w && this._depthH === h) { return; }
      this._depthW = w; this._depthH = h;
      if (this._depthTex) { this._depthTex.destroy(); }
      this._depthTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: "depth24plus",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        sampleCount: SAMPLE_COUNT,
      });
      this._depthView = this._depthTex.createView();
    },

    _preparePlotGuides: function (encoder, presentation, width, height) {
      if (!this._collectPlotGuides || !presentation.view) return;
      var guides = this._collectPlotGuides(presentation,width,height);
      if (!guides) return;
      presentation.plotCoordinateQuery=guides.query;
      presentation.plotCoordinate=guides.coordinate;
      const grid=guides.grid && this._plotGridInputs(guides.grid);
      const gridCount=grid?.strokeCount ?? 0;
      const count=gridCount+guides.count;
      if(!count)return;
      var device = this._device;
      if (!this._plotGuidePipeline) {
        var module = device.createShaderModule({label:"VKF 3D plot guides",code:`
struct Stroke { a:vec4f, b:vec4f, color:vec4f };
struct Out {
  @builtin(position) position:vec4f,
  @location(0) local:vec2f,
  @location(1) @interpolate(flat) color:vec4f,
  @location(2) @interpolate(flat) halfWidth:f32,
  @location(3) @interpolate(flat) lengthPx:f32
};
@group(0) @binding(0) var<storage,read> strokes:array<Stroke>;
@group(0) @binding(1) var<uniform> viewport:vec4f;
@vertex fn vertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Out {
  let stroke=strokes[i];
  let dims=viewport.xy;
  let a=stroke.a.xy*dims;
  let b=stroke.b.xy*dims;
  let delta=b-a;
  let distance=length(delta);
  let tangent=select(vec2f(1,0),delta/max(distance,0.0001),distance>0.0001);
  let normal=vec2f(-tangent.y,tangent.x);
  let radius=stroke.a.w;
  let padding=select(0.0,radius,distance<0.0001);
  let corner=array<vec2f,6>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1),vec2f(0,1),vec2f(1,-1),vec2f(1,1))[v];
  let u=mix(-padding,distance+padding,corner.x);
  let side=corner.y*(radius+0.5);
  let p=(a+tangent*u+normal*side)/dims;
  var out:Out;
  let depth=clamp(mix(stroke.a.z,stroke.b.z,corner.x)-0.00001,0,1);
  out.position=select(vec4f(2,2,0.5,1),vec4f(p.x*2-1,1-p.y*2,depth,1),stroke.color.a>0);
  out.local=vec2f(u,side);
  out.color=stroke.color;
  out.halfWidth=radius;
  out.lengthPx=distance;
  return out;
}
fn paint(in:Out, alpha:f32)->vec4f {
  let dist=select(abs(in.local.y),length(in.local),in.lengthPx<0.0001);
  let coverage=clamp(in.halfWidth+0.5-dist,0,1);
  return vec4f(in.color.rgb,in.color.a*coverage*alpha);
}
@fragment fn front(in:Out)->@location(0) vec4f {return paint(in,1);}
@fragment fn behind(in:Out)->@location(0) vec4f {return paint(in,0.25);}
`});
        var layout=device.createBindGroupLayout({entries:[
          {binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:"read-only-storage"}},
          {binding:1,visibility:GPUShaderStage.VERTEX,buffer:{type:"uniform"}}
        ]});
        var pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
        var pipeline=(entryPoint,depthCompare)=>device.createRenderPipeline({
          label:"VKF plot guide "+entryPoint, layout:pipelineLayout,
          vertex:{module:module,entryPoint:"vertex"},
          fragment:{module:module,entryPoint,targets:[{format:this._format,blend:{
            color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
            alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}
          }}]},
          primitive:{topology:"triangle-list"},
          multisample:{count:SAMPLE_COUNT},
          depthStencil:{format:"depth24plus",depthWriteEnabled:false,depthCompare}
        });
        this._plotGuideViewport=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        this._plotGuidePipeline=pipeline("front","less-equal");
        this._plotGuideBehind=pipeline("behind","greater");
      }
      var data = new Float32Array(guides.data);
      const size=count*48;
      if (!this._plotGuideBuffer || this._plotGuideBuffer.size < size) {
        this._plotGuideBuffer?.destroy();
        this._plotGuideBuffer = device.createBuffer({size:Math.max(4096,2**Math.ceil(Math.log2(size))),
          usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
        this._plotGuideBindGroup = null;
      }
      if (!this._plotGuideBindGroup) {
        this._plotGuideBindGroup = device.createBindGroup({layout:this._plotGuidePipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:this._plotGuideBuffer}},{binding:1,resource:{buffer:this._plotGuideViewport}}
        ]});
      }
      if(data.length)device.queue.writeBuffer(this._plotGuideBuffer,gridCount*48,data);
      if(grid)this._encodePlotGuideGrid(encoder,guides.grid,grid);
      if(this._plotGuideWidth!==width||this._plotGuideHeight!==height){
        this._plotGuideWidth=width;this._plotGuideHeight=height;
        device.queue.writeBuffer(this._plotGuideViewport,0,new Float32Array([width,height,0,0]));
      }
      return count;
    },

    _drawPlotGuides: function(pass,count) {
      if(!count)return;
      pass.setPipeline(this._plotGuideBehind);
      pass.setBindGroup(0,this._plotGuideBindGroup);
      pass.draw(6,count);
      pass.setPipeline(this._plotGuidePipeline);
      pass.draw(6,count);
    },

    _plotGridInputs: function (grid) {
      const meshes=[];
      const low=[Infinity,Infinity,Infinity], high=[-Infinity,-Infinity,-Infinity];
      this._plotGridMeshes ??= new WeakMap();
      for (const {mesh,model} of grid.meshes) {
        if (mesh.visible===false || mesh.mode3d!==true || (mesh.axis3d_helper_lines || mesh.plot_topology_overlay) || !mesh.vertices?.length) continue;
        const key=model.join(",");
        let input=this._plotGridMeshes.get(mesh.vertices);
        if (!input || input.indices!==mesh.indices || input.key!==key || input.topology!==mesh.topology) {
          input?.verticesBuffer.destroy();
          input?.indexBuffer.destroy();
          input?.params.destroy();
          this._plotGridInputsOwned?.delete(input);
          const positions=Float32Array.from(mesh.vertices);
          const indices=Uint32Array.from(mesh.indices ?? []);
          const minimum=[Infinity,Infinity,Infinity], maximum=[-Infinity,-Infinity,-Infinity];
          const count=indices.length || Math.floor(positions.length/10);
          for (let i=0;i<count;i++){
            const start=(indices.length?indices[i]:i)*10;
            const x=positions[start], y=positions[start+1], z=positions[start+2];
            for(let axis=0;axis<3;axis++){
              const value=model[axis]*x+model[axis+4]*y+model[axis+8]*z+model[axis+12];
              minimum[axis]=Math.min(minimum[axis],value);
              maximum[axis]=Math.max(maximum[axis],value);
            }
          }
          if (!minimum.every(Number.isFinite) || !maximum.every(Number.isFinite)) continue;
          const verticesBuffer=this._device.createBuffer({size:positions.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
          const indexBuffer=this._device.createBuffer({size:Math.max(4,indices.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
          this._device.queue.writeBuffer(verticesBuffer,0,positions);
          if(indices.length)this._device.queue.writeBuffer(indexBuffer,0,indices);
          const params=this._device.createBuffer({size:128,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
          input={verticesBuffer,indexBuffer,params,count,indexed:indices.length>0,indices:mesh.indices,
            key,model,source:mesh.vertices,topology:mesh.topology,stride:mesh.topology==="triangle-list"?3:mesh.topology==="line-list"?2:1,minimum,maximum};
          this._plotGridMeshes.set(mesh.vertices,input);
          this._plotGridInputsOwned ??= new Set();
          this._plotGridInputsOwned.add(input);
        }
        for(let axis=0;axis<3;axis++){
          low[axis]=Math.min(low[axis],input.minimum[axis]);
          high[axis]=Math.max(high[axis],input.maximum[axis]);
        }
        meshes.push(input);
      }
      for (const previous of this._plotGridInputsOwned ?? []) {
        if (meshes.includes(previous)) continue;
        previous.verticesBuffer.destroy();previous.indexBuffer.destroy();previous.params.destroy();
        this._plotGridMeshes.delete(previous.source);
        this._plotGridInputsOwned.delete(previous);
      }
      if(!meshes.length) return null;
      const layout=plotGridLayout(grid.ticks,low,high,grid.dots);
      return layout && {meshes,...layout};
    },

    _encodePlotGuideGrid: function (encoder, grid, input) {
      const device=this._device;
      const common=`
struct Grid {
  matrix:mat4x4f,
  first:vec4i,
  cells:vec4u,
  step:vec4f,
  counts:vec4u,
};
fn cellIndex(p:vec3i,g:Grid)->u32 {
  let q=vec3u(p-g.first.xyz);
  return q.x+g.cells.x*(q.y+g.cells.y*q.z);
}
fn insideGrid(p:vec3i,g:Grid)->bool {
  let q=p-g.first.xyz;
  return all(q>=vec3i(0)) && all(q<vec3i(g.cells.xyz));
}
`;
      if(!this._plotGridOccupy){
        const occupancy=device.createShaderModule({label:"VKF occupied grid cells",code:common+`
@group(0) @binding(0) var<uniform> g:Grid;
@group(0) @binding(1) var<storage,read> vertices:array<f32>;
@group(0) @binding(2) var<storage,read> indices:array<u32>;
@group(0) @binding(3) var<storage,read_write> cells:array<atomic<u32>>;
fn point(i:u32)->vec3f {
  let offset=select(i,indices[min(i,arrayLength(&indices)-1)],g.counts.z!=0u)*10u;
  return (g.matrix*vec4f(vertices[offset],vertices[offset+1u],vertices[offset+2u],1)).xyz/g.step.xyz;
}
fn separated(axis:vec3f,a:vec3f,b:vec3f,c:vec3f)->bool {
  let bound=0.5000001*dot(abs(axis),vec3f(1));
  let p=vec3f(dot(a,axis),dot(b,axis),dot(c,axis));
  return min(p.x,min(p.y,p.z))>bound || max(p.x,max(p.y,p.z))< -bound;
}
fn overlaps(a:vec3f,b:vec3f,c:vec3f)->bool {
  let edges=array<vec3f,3>(b-a,c-b,a-c);
  if(separated(cross(edges[0],edges[1]),a,b,c)) {return false;}
  for(var i=0u;i<3u;i++){
    let e=edges[i];
    if(separated(vec3f(0,e.z,-e.y),a,b,c) ||
       separated(vec3f(-e.z,0,e.x),a,b,c) ||
       separated(vec3f(e.y,-e.x,0),a,b,c)){return false;}
  }
  return true;
}
@compute @workgroup_size(64) fn occupy(@builtin(global_invocation_id) id:vec3u) {
  let start=id.x*g.counts.y;
  if(start+g.counts.y>g.counts.x){return;}
  let a=point(start);
  let b=point(start+min(1u,g.counts.y-1u));
  let c=point(start+g.counts.y-1u);
  let low=max(g.first.xyz,vec3i(ceil(min(a,min(b,c))-vec3f(0.0000001)))-vec3i(1));
  let high=min(g.first.xyz+vec3i(g.cells.xyz)-vec3i(1),vec3i(floor(max(a,max(b,c))+vec3f(0.0000001))));
  for(var z=low.z;z<=high.z;z++){
    for(var y=low.y;y<=high.y;y++){
      for(var x=low.x;x<=high.x;x++){
        let cell=vec3i(x,y,z);
        let index=cellIndex(cell,g);
        if(atomicLoad(&cells[index])!=0u){continue;}
        let center=vec3f(cell)+vec3f(0.5);
        if(overlaps(a-center,b-center,c-center)){atomicStore(&cells[index],1u);}
      }
    }
  }
}`});
        this._plotGridOccupy=device.createComputePipeline({layout:"auto",compute:{module:occupancy,entryPoint:"occupy"}});
        const emit=device.createShaderModule({label:"VKF occupied grid edges",code:common+`
struct Stroke { a:vec4f,b:vec4f,color:vec4f };
struct Draw { grid:Grid,color:vec4f,style:vec4f };
@group(0) @binding(0) var<uniform> d:Draw;
@group(0) @binding(1) var<storage,read> cells:array<u32>;
@group(0) @binding(2) var<storage,read_write> strokes:array<Stroke>;
fn occupied(p:vec3i)->bool {
  if(!insideGrid(p,d.grid)){return false;}
  return cells[cellIndex(p,d.grid)]!=0u;
}
@compute @workgroup_size(64) fn emit(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=d.grid.counts.x){return;}
  let byAxis=d.grid.counts.y;
  let index=id.x/byAxis;
  let axis=id.x%byAxis;
  let nodes=d.grid.cells.xyz+vec3u(1);
  let node=vec3i(vec3u(index%nodes.x,index/nodes.x%nodes.y,index/(nodes.x*nodes.y)))+d.grid.first.xyz;
  var end=node;
  if(byAxis==3u){end[axis]+=1;}
  var visible=false;
  for(var i=0u;i<8u;i++){
    if(byAxis==3u && ((i>>axis)&1u)!=0u){continue;}
    let offset=vec3i(vec3u(i&1u,(i>>1u)&1u,(i>>2u)&1u));
    visible=visible||occupied(node-offset);
  }
  var stroke:Stroke;
  if(visible){
    var a=d.grid.matrix*vec4f(vec3f(node)*d.grid.step.xyz,1);
    var b=d.grid.matrix*vec4f(vec3f(end)*d.grid.step.xyz,1);
    if(a.w>0.000001 && b.w>0.000001) {
      a/=a.w;b/=b.w;
      stroke=Stroke(vec4f(0.5+0.5*a.x,0.5-0.5*a.y,a.z,d.style.x),
                    vec4f(0.5+0.5*b.x,0.5-0.5*b.y,b.z,0),d.color);
    }
  }
  strokes[id.x]=stroke;
}`});
        this._plotGridEmit=device.createComputePipeline({layout:"auto",compute:{module:emit,entryPoint:"emit"}});
        this._plotGridDrawParams=device.createBuffer({size:160,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      }
      const bytes=input.cellCount*4;
      if(!this._plotGridOccupied || this._plotGridOccupied.size<bytes){
        this._plotGridOccupied?.destroy();
        this._plotGridOccupied=device.createBuffer({size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
        this._plotGridSignature=null;
      }
      const layout=[...input.first,...input.count,...input.step].join(",");
      const last=this._plotGridSignature;
      const params=(matrix,counts,size)=>{
        const data=new ArrayBuffer(size || 128);
        new Float32Array(data,0,16).set(matrix);
        new Int32Array(data,64,3).set(input.first);
        new Uint32Array(data,80,3).set(input.count);
        new Float32Array(data,96,3).set(input.step);
        new Uint32Array(data,112,counts.length).set(counts);
        return data;
      };
      if(!last||last.layout!==layout||last.meshes.length!==input.meshes.length||
          input.meshes.some((mesh,i)=>mesh!==last.meshes[i])){
        encoder.clearBuffer(this._plotGridOccupied,0,bytes);
        const occupy=encoder.beginComputePass({label:"VKF grid occupancy"});
        occupy.setPipeline(this._plotGridOccupy);
        for(const mesh of input.meshes){
          device.queue.writeBuffer(mesh.params,0,params(mesh.model,[mesh.count,mesh.stride,Number(mesh.indexed)]));
          const group=device.createBindGroup({layout:this._plotGridOccupy.getBindGroupLayout(0),entries:[
            {binding:0,resource:{buffer:mesh.params}},{binding:1,resource:{buffer:mesh.verticesBuffer}},
            {binding:2,resource:{buffer:mesh.indexBuffer}},{binding:3,resource:{buffer:this._plotGridOccupied}}
          ]});
          occupy.setBindGroup(0,group);
          occupy.dispatchWorkgroups(Math.ceil(mesh.count/mesh.stride/64));
        }
        occupy.end();
        this._plotGridSignature={layout,meshes:input.meshes};
      }
      const instanceParams=params(grid.matrix,[input.strokeCount,grid.dots?1:3],160);
      new Float32Array(instanceParams,128,4).set(grid.color);
      new Float32Array(instanceParams,144,1)[0]=grid.radius;
      device.queue.writeBuffer(this._plotGridDrawParams,0,instanceParams);
      const emit=encoder.beginComputePass({label:"VKF grid edge projection"});
      const emitGroup=device.createBindGroup({layout:this._plotGridEmit.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:this._plotGridDrawParams}},{binding:1,resource:{buffer:this._plotGridOccupied}},
        {binding:2,resource:{buffer:this._plotGuideBuffer}}
      ]});
      emit.setPipeline(this._plotGridEmit);
      emit.setBindGroup(0,emitGroup);
      emit.dispatchWorkgroups(Math.ceil(input.strokeCount/64));
      emit.end();
    },

    // Pointer motion over a stationary scene only needs the depth at one pixel.
    // Reuse the same matrix and sample positions as the completed render.
    samplePresentedCoordinate: function(serial,uv,point) {
      const frame = this._lastPresentedFrame;
      const sample = this._plotDepthSample;
      if (!sample || sample.frame !== frame || frame !== this._captureFramePresentation ||
          frame.view?.serial !== serial || sample.depth !== this._depthTex || !this._device ||
          !uv.every(value=>value>=0 && value<1)) return false;
      const encoder = this._device.createCommandEncoder();
      const request = {};
      this._encodePlotCoordinate(encoder,request,{...sample.query,uv,point});
      if (!request.readPlotCoordinate) return false;
      this._device.queue.submit([encoder.finish()]);
      const sequence = ++sample.sequence;
      request.readPlotCoordinate().then(plotCoordinate => {
        if (!plotCoordinate || this._plotDepthSample !== sample ||
            this._captureFramePresentation !== frame || sequence <= sample.accepted) return;
        sample.accepted = sequence;
        this._onPlotCoordinate?.({view:frame.view,plotCoordinate});
      });
      return true;
    },

    _encodePlotCoordinate: function(encoder, presentation, query) {
      if(!query)return;
      const device=this._device;
      if(!sharedWgpu.plotSampleOffsets){
        const target=device.createTexture({size:[1,1],format:"rgba16float",sampleCount:SAMPLE_COUNT,
          usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
        const shader=device.createShaderModule({label:"VKF multisample positions",code:`
struct Varying {
  @builtin(position) clip:vec4f,
  @location(0) @interpolate(linear,sample) xy:vec2f,
};
@vertex fn vertex(@builtin(vertex_index) index:u32)->Varying {
  let points=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  let p=points[index];
  return Varying(vec4f(p,0,1),p*vec2f(.5,-.5)+vec2f(.5));
}
@fragment fn fragment(in:Varying)->@location(0) vec4f {
  return vec4f(in.xy,0,1);
}`});
        const pipeline=device.createRenderPipeline({layout:"auto",vertex:{module:shader,entryPoint:"vertex"},
          fragment:{module:shader,entryPoint:"fragment",targets:[{format:"rgba16float"}]},
          multisample:{count:SAMPLE_COUNT}});
        const view=target.createView();
        const render=encoder.beginRenderPass({label:"VKF measure multisample positions",
          colorAttachments:[{view,loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]}]});
        render.setPipeline(pipeline);
        render.draw(3);
        render.end();
        sharedWgpu.plotSampleOffsets={target,view};
      }
      if(!this._plotCoordinatePipeline){
        const module=device.createShaderModule({label:"VKF plot coordinate from scene depth",code:`
struct Query { matrix:mat4x4f, uv:vec4f };
@group(0) @binding(0) var<uniform> query:Query;
@group(0) @binding(1) var depth:texture_depth_multisampled_2d;
@group(0) @binding(2) var<storage,read_write> hit:vec4f;
@group(0) @binding(3) var offsets:texture_multisampled_2d<f32>;
@group(0) @binding(4) var transparentDepth:texture_depth_multisampled_2d;
@compute @workgroup_size(1) fn sampleCoordinate(){
  let dims=vec2f(textureDimensions(depth));
  let p=vec2i(query.uv.xy*dims);
  var z=1.0;
  var nearest=0;
  for(var sample=0;sample<4;sample++){
    let sampleDepth=min(textureLoad(depth,p,sample),textureLoad(transparentDepth,min(p,vec2i(textureDimensions(transparentDepth))-vec2i(1)),sample));
    if(sampleDepth<z){z=sampleDepth;nearest=sample;}
  }
  let found=z<1.0;
  if(!found){z=0.5;}
  hit=vec4f(0);
  let measured=textureLoad(offsets,vec2i(0),nearest).xy;
  let offset=measured;
  let uv=(vec2f(p)+select(vec2f(0.5),offset,found))/dims;
  let ndc=vec3f(uv.x*2-1,1-uv.y*2,z);
  let rows=transpose(query.matrix);
  let a=rows[0]-ndc.x*rows[3];
  let b=rows[1]-ndc.y*rows[3];
  let c=rows[2]-ndc.z*rows[3];
  let u=cross(b.xyz,c.xyz);
  let determinant=dot(a.xyz,u);
  if(abs(determinant)<1e-12){return;}
  let world=-(a.w*u+b.w*cross(c.xyz,a.xyz)+c.w*cross(a.xyz,b.xyz))/determinant;
  hit=vec4f(world,select(2.0,1.0,found));
}`});
        this._plotCoordinatePipeline=device.createComputePipeline({layout:"auto",compute:{module,entryPoint:"sampleCoordinate"}});
        this._plotCoordinateUniform=device.createBuffer({size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        this._plotCoordinateValue=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
        this._plotCoordinateReadback=[];
      }
      let slot=this._plotCoordinateReadback.find(slot=>!slot.busy);
      if(!slot){
        if(this._plotCoordinateReadback.length>=2)return;
        slot={buffer:device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),busy:false};
        this._plotCoordinateReadback.push(slot);
      }
      slot.busy=true;
      const data=new Float32Array(20);
      data.set(query.matrix);
      data.set(query.uv,16);
      device.queue.writeBuffer(this._plotCoordinateUniform,0,data);
      const transparentDepth=this._encodeTranslucentQuadDepth(encoder,query);
      if(this._plotCoordinateDepth!==this._depthTex || this._plotCoordinateTransparentDepth!==transparentDepth){
        this._plotCoordinateDepth=this._depthTex;
        this._plotCoordinateTransparentDepth=transparentDepth;
        this._plotCoordinateGroup=device.createBindGroup({layout:this._plotCoordinatePipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:this._plotCoordinateUniform}},
          {binding:1,resource:this._depthView},
          {binding:2,resource:{buffer:this._plotCoordinateValue}},
          {binding:3,resource:sharedWgpu.plotSampleOffsets.view},
          {binding:4,resource:transparentDepth.createView()}
        ]});
      }
      const pass=encoder.beginComputePass({label:"VKF plot coordinate query"});
      pass.setPipeline(this._plotCoordinatePipeline);
      pass.setBindGroup(0,this._plotCoordinateGroup);
      pass.dispatchWorkgroups(1);
      pass.end();
      encoder.copyBufferToBuffer(this._plotCoordinateValue,0,slot.buffer,0,16);
      presentation.readPlotCoordinate=()=>slot.buffer.mapAsync(GPUMapMode.READ).then(()=>{
        const value=new Float32Array(slot.buffer.getMappedRange());
        const reference=value[3] ? Array.from(value.slice(0,3)) : null;
        return {values:value[3]===1?reference:null,reference,point:query.point,
          forward:query.forward,ortho:query.ortho,vertices:query.vertices};
      },()=>null).finally(()=>{
        if(slot.buffer.mapState==="mapped")slot.buffer.unmap();
        slot.busy=false;
      });
    },

    _ensureMsaaColor: function () {
      var c = this._canvas;
      var w = Math.max(1, c.width);
      var h = Math.max(1, c.height);
      if (this._msaaTex && this._msaaW === w && this._msaaH === h) { return; }
      this._msaaW = w; this._msaaH = h;
      if (this._msaaTex) { this._msaaTex.destroy(); }
      this._msaaTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this._format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        sampleCount: SAMPLE_COUNT,
      });
      this._msaaView = this._msaaTex.createView();
    },

    _destroyParts: function () {
      if (!this._parts || !this._parts.length) { this._parts = null; return; }
      for (var i = 0; i < this._parts.length; i++) {
        var p = this._parts[i];
        this._destroyPart(p);
      }
      this._parts = null;
    },

    _destroyPart: function (part) {
      if (!part) { return; }
      if (part.physicsRuntime && typeof part.physicsRuntime.destroy === "function") {
        try { part.physicsRuntime.destroy(); } catch(_) {}
      }
      part.tracers?.destroy();
      part.density?.uniform.destroy();
      part.density?.bins.destroy();
      part.quadDraw?.vertexBuffer.destroy();
      part.quadDraw?.indexBuffer.destroy();
      part.quadDraw?.cameraBuffer.destroy();
      for(const binding of part.quadDraw?.shadowBindings??[]) binding?.cameraBuffer.destroy();
      for(const binding of part.quadDraw?.linkedViews??[]) {
        binding.cameraBuffer.destroy();
        binding.uniformBuf.destroy();
      }
      if (part.vb) { try { part.vb.destroy(); } catch(_){} }
      if (part.ib) { try { part.ib.destroy(); } catch(_){} }
      if (part.instanceBuf) { try { part.instanceBuf.destroy(); } catch(_){} }
      if (part.uniformBuf) { try { part.uniformBuf.destroy(); } catch(_){} }
      if (part.shadowUniformBuf0) { try { part.shadowUniformBuf0.destroy(); } catch(_){} }
      if (part.shadowUniformBuf1) { try { part.shadowUniformBuf1.destroy(); } catch(_){} }
      if (part.shadowUniformBuf2) { try { part.shadowUniformBuf2.destroy(); } catch(_){} }
      if (part.shadowUniformBuf3) { try { part.shadowUniformBuf3.destroy(); } catch(_){} }
      if (part.shadowUniformBuf &&
          part.shadowUniformBuf !== part.shadowUniformBuf0 &&
          part.shadowUniformBuf !== part.shadowUniformBuf1 &&
          part.shadowUniformBuf !== part.shadowUniformBuf2 &&
          part.shadowUniformBuf !== part.shadowUniformBuf3) {
        try { part.shadowUniformBuf.destroy(); } catch(_){}
      }
      part.inkTexture?.destroy();
      if (part.pickUb) { try { part.pickUb.destroy(); } catch(_){} }
      if (part.surfaceColorTex) { try { part.surfaceColorTex.destroy(); } catch(_){} }
      if (part.surfaceDepthTex) { try { part.surfaceDepthTex.destroy(); } catch(_){} }
      if (part.surfaceMsaaTex) { try { part.surfaceMsaaTex.destroy(); } catch(_){} }
    },

    _ensureFrameColorTarget: function () {
      var c = this._canvas;
      var w = Math.max(1, c.width);
      var h = Math.max(1, c.height);
      if (this._frameColorTex && this._frameColorW === w && this._frameColorH === h) { return; }
      this._frameColorW = w; this._frameColorH = h;
      if (this._frameColorTex) { try { this._frameColorTex.destroy(); } catch(_){} }
      this._frameColorTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this._format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST
      });
      this._frameColorView = this._frameColorTex.createView();
      this._frameBlitBindGroup = null;
      this._frameBlitSourceView = null;
    },

    _ensureFrameSceneColorTarget: function () {
      var c = this._canvas;
      var w = Math.max(1, c.width);
      var h = Math.max(1, c.height);
      if (this._frameSceneColorTex && this._frameSceneColorW === w && this._frameSceneColorH === h) { return; }
      this._frameSceneColorW = w; this._frameSceneColorH = h;
      if (this._frameSceneColorTex) { try { this._frameSceneColorTex.destroy(); } catch(_){} }
      this._frameSceneColorTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this._format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC
      });
      this._frameSceneColorView = this._frameSceneColorTex.createView();
    },

    _ensureFrameBlitBindGroup: function () {
      if (!this._device || !sharedWgpu || !this._frameColorView) { return null; }
      if (this._frameBlitBindGroup && this._frameBlitSourceView === this._frameColorView) {
        return this._frameBlitBindGroup;
      }
      this._frameBlitBindGroup = this._device.createBindGroup({
        layout: sharedWgpu.frameBlitBindLayout,
        entries: [
          { binding: 0, resource: sharedWgpu.surfaceSampler },
          { binding: 1, resource: this._frameColorView }
        ]
      });
      this._frameBlitSourceView = this._frameColorView;
      return this._frameBlitBindGroup;
    },

    _displayViewForCurrentFrame: function (mesh) {
      var currentFrameId = String(this._frameId || "").trim();
      if (!currentFrameId || !mesh || !Array.isArray(mesh.parts)) {
        return this._frameColorView;
      }
      for (var i = 0; i < mesh.parts.length; i += 1) {
        var partMesh = mesh.parts[i];
        var surfaceSystem = partMesh && partMesh.surface_system && typeof partMesh.surface_system === "object"
          ? partMesh.surface_system
          : null;
        if (!surfaceSystem) { continue; }
        if (String(surfaceSystem.kind || "").toLowerCase().trim() !== "screen") { continue; }
        if (String(surfaceSystem.frame_ref || "").trim() === currentFrameId) {
          return this._frameSceneColorView || this._frameColorView;
        }
      }
      return this._frameColorView;
    },

    _blitFrameTargetToCanvas: function (enc, mesh) {
      var sourceView = this._displayViewForCurrentFrame(mesh);
      if (!enc || !sharedWgpu || !sharedWgpu.pipeFrameBlit || !sourceView) { return; }
      if (sourceView !== this._frameColorView) {
        this._frameBlitBindGroup = this._device.createBindGroup({
          layout: sharedWgpu.frameBlitBindLayout,
          entries: [
            { binding: 0, resource: sharedWgpu.surfaceSampler },
            { binding: 1, resource: sourceView }
          ]
        });
        this._frameBlitSourceView = sourceView;
      }
      var blitBg = sourceView === this._frameColorView ? this._ensureFrameBlitBindGroup() : this._frameBlitBindGroup;
      if (!blitBg) { return; }
      var pass = enc.beginRenderPass({
        colorAttachments: [{
          view: this._ctx.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: "clear",
          storeOp: "store"
        }]
      });
      pass.setPipeline(sharedWgpu.pipeFrameBlit);
      pass.setBindGroup(0, blitBg);
      pass.draw(4, 1, 0, 0);
      pass.end();
    },

    _ensurePartBindGroup: function (part) {
      if (!part || !this._device || !this._bindLayout || !sharedWgpu) { return; }
      const ink = part.mesh?.texture?.ink;
      if (part.inkSource !== ink) {
        part.inkTexture?.destroy();
        part.inkView = part.inkTexture = null;
        if (ink) {
          const size = [ink.width,ink.height];
          const mipLevelCount = 1+Math.floor(Math.log2(Math.min(...size)));
          part.inkTexture = this._device.createTexture({size,mipLevelCount,format:"rgba8unorm",
            usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
          let source = ink;
          for (let mipLevel=0;mipLevel<mipLevelCount;mipLevel++) {
            if (mipLevel) {
              const next = new OffscreenCanvas(source.width>>1,source.height>>1);
              next.getContext("2d").drawImage(source,0,0,next.width,next.height);
              source = next;
            }
            this._device.queue.copyExternalImageToTexture({source},{texture:part.inkTexture,mipLevel},
              [source.width,source.height]);
          }
          part.inkView = part.inkTexture.createView();
        }
        part.inkSource = ink;
      }
      var surfaceView = part.inkView || part.refractionView || part.surfaceExternalView || part.surfaceColorView || sharedWgpu.defaultSurfaceView;
      var shadowView0 = this._shadowDepthView0 || sharedWgpu.defaultShadowView;
      var shadowView1 = this._shadowDepthView1 || sharedWgpu.defaultShadowView;
      var shadowView2 = this._shadowDepthView2 || sharedWgpu.defaultShadowView;
      var shadowView3 = this._shadowDepthView3 || sharedWgpu.defaultShadowView;
      if (part.bindGroup &&
          part._boundSurfaceView === surfaceView &&
          part._boundShadowView0 === shadowView0 &&
          part._boundShadowView1 === shadowView1 &&
          part._boundShadowView2 === shadowView2 &&
          part._boundShadowView3 === shadowView3) { return; }
      part.bindGroup = this._device.createBindGroup({
        layout: this._bindLayout,
        entries: [
          { binding: 0, resource: { buffer: part.uniformBuf } },
          { binding: 1, resource: sharedWgpu.surfaceSampler },
          { binding: 2, resource: surfaceView },
          { binding: 3, resource: sharedWgpu.shadowSampler },
          { binding: 4, resource: shadowView0 },
          { binding: 5, resource: shadowView1 },
          { binding: 6, resource: shadowView2 },
          { binding: 7, resource: shadowView3 },
          { binding: 8, resource: sharedWgpu.fontSampler },
          { binding: 9, resource: sharedWgpu.chessFontAtlas.view }
        ]
      });
      part._boundSurfaceView = surfaceView;
      part._boundShadowView0 = shadowView0;
      part._boundShadowView1 = shadowView1;
      part._boundShadowView2 = shadowView2;
      part._boundShadowView3 = shadowView3;
    },

    _ensurePartShadowBindGroup: function (part, slot) {
      if (!part || !this._device || !sharedWgpu || !sharedWgpu.shadowBindLayout) { return; }
      var slotIndex = Math.max(0, Math.min(3, Number(slot) | 0));
      var key = "shadowBindGroup" + String(slotIndex);
      var buf = slotIndex === 3
        ? part.shadowUniformBuf3
        : (slotIndex === 2
          ? part.shadowUniformBuf2
          : (slotIndex === 1 ? part.shadowUniformBuf1 : part.shadowUniformBuf0));
      if (!buf) { buf = part.shadowUniformBuf || part.uniformBuf; }
      if (part[key]) { return; }
      part[key] = this._device.createBindGroup({
        layout: sharedWgpu.shadowBindLayout,
        entries: [
          { binding: 0, resource: { buffer: buf } }
        ]
      });
    },

    _ensureSurfaceTarget: function (part, width, height) {
      if (!part || !this._device) { return; }
      var w = Math.max(64, width | 0);
      var h = Math.max(64, height | 0);
      if (part.surfaceColorTex && part.surfaceW === w && part.surfaceH === h) {
        return;
      }
      if (part.surfaceColorTex) { try { part.surfaceColorTex.destroy(); } catch(_){} }
      if (part.surfaceDepthTex) { try { part.surfaceDepthTex.destroy(); } catch(_){} }
      if (part.surfaceMsaaTex) { try { part.surfaceMsaaTex.destroy(); } catch(_){} }
      part.surfaceW = w;
      part.surfaceH = h;
      part.surfaceAllocatedPixels = w * h;
      part.surfaceAllocatedBytes = surfaceTargetAllocationBytes(this._format, w, h);
      part.surfaceColorTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this._format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      });
      part.surfaceMsaaTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: this._format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        sampleCount: SAMPLE_COUNT,
      });
      part.surfaceDepthTex = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: "depth24plus",
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        sampleCount: SAMPLE_COUNT,
      });
      part.surfaceColorView = part.surfaceColorTex.createView();
      this._ensurePartBindGroup(part);
    },

    _surfaceAspectForPart: function (part) {
      var mesh = part && part.mesh;
      if (!mesh) { return 1.0; }
      var bounds = surfaceLocalBounds(mesh);
      var spanU = Math.max(1e-4, Number(bounds && bounds.spanX || 0.0) || 0.0);
      var spanV = Math.max(1e-4, Number(bounds && bounds.spanY || 0.0) || 0.0);
      return spanU / spanV;
    },

    _surfaceTargetDimsForPart: function (part, frameWidth, frameHeight) {
      var aspect = this._surfaceAspectForPart(part);
      var base = Math.max(256, Math.min(1024, Math.max(frameWidth | 0, frameHeight | 0, 256)));
      var w = base;
      var h = base;
      if (aspect >= 1.0) {
        h = Math.max(64, Math.round(base / aspect));
      } else {
        w = Math.max(64, Math.round(base * aspect));
      }
      return { width: w, height: h };
    },

    _sceneBackgroundClear: function (sceneMesh) {
      var bg = sceneMesh && Array.isArray(sceneMesh.background) ? sceneMesh.background : null;
      return {
        r: bg ? (Number(bg[0]) || 0.0) : 0.0,
        g: bg ? (Number(bg[1]) || 0.0) : 0.0,
        b: bg ? (Number(bg[2]) || 0.0) : 0.0,
        a: bg ? Math.max(0.0, Math.min(1.0, Number(bg[3]) || 0.0)) : 0.0
      };
    },

    _buildPlanarSurfaceRenderCamera: function (part, sceneMesh, surfaceCamera, t, targetAspect) {
      var renderGeometry = resolvePlanarMirrorGeometry(part && part.mesh, t, "surface render camera");
      debugMirrorPlane("surface-render-camera", part && part.mesh, renderGeometry.frame, "");
      return createPlanarMirrorAdapter().buildRenderCamera({
        part: part,
        surfaceCamera: surfaceCamera,
        timeMs: t,
        targetAspect: targetAspect,
        math: getMath()
      });
    },

    _ensureShadowTarget: function (slot, width, height) {
      if (!this._device) { return; }
      var w = Math.max(256, width | 0);
      var h = Math.max(256, height | 0);
      var suffix = String(Math.max(0, Math.min(3, Number(slot) | 0)));
      var texKey = "_shadowDepthTex" + suffix;
      var viewKey = "_shadowDepthView" + suffix;
      var wKey = "_shadowDepthW" + suffix;
      var hKey = "_shadowDepthH" + suffix;
      if (this[texKey] && this[wKey] === w && this[hKey] === h) {
        // Inactive lighting clears the active view, but retains this texture.
        // Reattach it before enabling shadows again at the same resolution.
        if (!this[viewKey]) { this[viewKey] = this[texKey].createView(); }
        return;
      }
      if (this[texKey]) { try { this[texKey].destroy(); } catch (_) {} }
      this[wKey] = w;
      this[hKey] = h;
      this[texKey] = this._device.createTexture({
        size: { width: w, height: h, depthOrArrayLayers: 1 },
        format: "depth32float",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });
      this[viewKey] = this[texKey].createView();
    },

    _ensureSharedShadowTarget: function (slot, width, height) {
      if (!this._device || !sharedWgpu) { return null; }
      if (!sharedWgpu._sharedShadowTargets) {
        sharedWgpu._sharedShadowTargets = {
          tex0: null, view0: null, w0: 0, h0: 0,
          tex1: null, view1: null, w1: 0, h1: 0
        };
      }
      var targets = sharedWgpu._sharedShadowTargets;
      var w = Math.max(256, width | 0);
      var h = Math.max(256, height | 0);
      var texKey = slot === 1 ? "tex1" : "tex0";
      var viewKey = slot === 1 ? "view1" : "view0";
      var wKey = slot === 1 ? "w1" : "w0";
      var hKey = slot === 1 ? "h1" : "h0";
      if (!targets[texKey] || targets[wKey] !== w || targets[hKey] !== h) {
        if (targets[texKey]) { try { targets[texKey].destroy(); } catch (_) {} }
        targets[wKey] = w;
        targets[hKey] = h;
        targets[texKey] = this._device.createTexture({
          size: { width: w, height: h, depthOrArrayLayers: 1 },
          format: "depth32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
        });
        targets[viewKey] = targets[texKey].createView();
      }
      return {
        texture: targets[texKey],
        view: targets[viewKey],
        width: targets[wKey],
        height: targets[hKey]
      };
    },

    _applyShadowStateToPart: function (part, shadowData0, shadowData1, contactOccluder0, contactOccluder1, shadowData2, shadowData3, contactOccluder2, contactOccluder3) {
      if (!part || typeof part !== "object") { return; }
      part.shadow_viewproj0 = shadowData0 ? Array.prototype.slice.call(shadowData0.viewProjection) : null;
      part.shadow_viewproj1 = shadowData1 ? Array.prototype.slice.call(shadowData1.viewProjection) : null;
      part.shadow_viewproj2 = shadowData2 ? Array.prototype.slice.call(shadowData2.viewProjection) : null;
      part.shadow_viewproj3 = shadowData3 ? Array.prototype.slice.call(shadowData3.viewProjection) : null;
      part.shadow_enabled0 = !!shadowData0;
      part.shadow_enabled1 = !!shadowData1;
      part.shadow_enabled2 = !!shadowData2;
      part.shadow_enabled3 = !!shadowData3;
      part.shadow_bias0 = shadowData0 ? Number(shadowData0.bias || 0.001) : 0.0;
      part.shadow_bias1 = shadowData1 ? Number(shadowData1.bias || 0.001) : 0.0;
      part.shadow_bias2 = shadowData2 ? Number(shadowData2.bias || 0.001) : 0.0;
      part.shadow_bias3 = shadowData3 ? Number(shadowData3.bias || 0.001) : 0.0;
      part.shadow_contact0 = contactOccluder0 || null;
      part.shadow_contact1 = contactOccluder1 || null;
      part.shadow_contact2 = contactOccluder2 || null;
      part.shadow_contact3 = contactOccluder3 || null;
    },

    _clusteredCameraForBatchScene: function (mesh, t, aspect) {
      var sceneCamera = mesh && mesh.camera ? mesh.camera : null;
      var parts = Array.isArray(this._parts) ? this._parts : [];
      var hasLitPart = false;
      for (var partIndex = 0; partIndex < parts.length; partIndex += 1) {
        var partMesh = parts[partIndex] && parts[partIndex].mesh;
        if (!partMesh || partMesh.visible === false || partMesh.no_lighting === true) { continue; }
        hasLitPart = true;
        if (partMesh.mode3d === false || (partMesh.camera && partMesh.camera !== sceneCamera)) { return null; }
        var surfaceKind = String(partMesh.surface_system && partMesh.surface_system.kind || "").toLowerCase().trim();
        if (surfaceKind === "screen") { return null; }
      }
      if (!hasLitPart) { return null; }

      var MmBatch = getMath();
      var camera = sceneCamera || {};
      var renderAspect = Math.max(1e-6, Number(aspect || 1) || 1);
      var projection;
      if (Array.isArray(camera.projection_matrix) && camera.projection_matrix.length === 16 &&
          (camera._mirrorDebug || cameraProjectionMatrixMatchesRenderAspect(camera, renderAspect))) {
        projection = new Float32Array(camera.projection_matrix);
      } else if (camera.projection === "orthographic" && camera.ortho_x_factor) {
        const halfHeight = Math.max(1e-6, Number(camera.ortho_scale) || 2.5);
        const halfWidth = halfHeight * renderAspect * camera.ortho_x_factor;
        projection = MmBatch.mat4OrthoZ01(-halfWidth, halfWidth, -halfHeight, halfHeight, 0.05, 500);
      } else {
        var fov = camera.fov !== undefined ? Number(camera.fov) : 45;
        projection = MmBatch.mat4PerspectiveZ01(fov * Math.PI / 180, renderAspect, camera?.zoom_near ?? 0.05, 500);
      }
      if (camera.flip_x === true) {
        projection[0] = -projection[0];
        projection[4] = -projection[4];
        projection[8] = -projection[8];
        projection[12] = -projection[12];
      }

      var view;
      if (Array.isArray(camera.view_matrix) && camera.view_matrix.length === 16) {
        view = new Float32Array(camera.view_matrix);
      } else {
        view = mat4LookAt(camera.pos || [0, 0, 5], camera.target || [0, 0, 0], camera.up || [0, 1, 0]);
      }
      return clusteredCameraFromMatrices(view, projection, this._clusteredLightGrid || DEFAULT_CLUSTERED_LIGHT_GRID);
    },

    _planShadowLightSlots: function (sceneLights) {
      var slots = [null, null, null, null];
      var lights = Array.isArray(sceneLights) ? sceneLights : [];
      for (var lightIndex = 0; lightIndex < Math.min(4, lights.length); lightIndex += 1) {
        var light = lights[lightIndex];
        if (light && light.casts_shadow !== false) {
          slots[lightIndex] = light;
        }
      }
      return slots;
    },

    _prepareShadowMapsForScene: function (enc, mesh, t, frameWidth, frameHeight, clusteredCamera) {
      if (!mesh || !Array.isArray(this._parts) || !this._parts.length || !sharedWgpu) {
        this._lastActiveLightCount = 0;
        this._lastShadowCacheHitCount = 0;
        this._lastShadowDrawCount = 0;
        return [null, null];
      }
      var MmLocal = getMath();
      var sceneLights = resolveSceneLights(
        lightsForRenderer(mesh.lights || [], this._offscreenFrame === true),
        sceneMeshForLightResolution(mesh, this._parts, this._scenePartSpecsForLightResolution),
        t
      );
      this._planClusteredLightsForFrame(this._clusteredLightsForScene(sceneLights, mesh), clusteredCamera);
      this._lastActiveLightCount = Math.min(4, sceneLights.length);
      maybeLogResolvedLights(this, "shadow_prepare", sceneLights);
      var activeLights = this._planShadowLightSlots(sceneLights);
      var activeShadowLightCount = activeLights.reduce(function (count, light) {
        return count + (light ? 1 : 0);
      }, 0);
      var casterParts = shadowCasterParts(this._parts, this._offscreenFrame !== true);
      var contactParts = planarContactParts(this._parts);
      if (!casterParts.length || !activeShadowLightCount) {
        this._shadowDepthView0 = null;
        this._shadowDepthView1 = null;
        this._shadowDepthView2 = null;
        this._shadowDepthView3 = null;
        for (var noShadowPi = 0; noShadowPi < this._parts.length; noShadowPi += 1) {
          this._applyShadowStateToPart(this._parts[noShadowPi], null, null, null, null);
        }
        this._lastShadowCacheHit = 0.0;
        this._lastShadowCacheHitCount = 0;
        this._lastShadowDrawCount = 0;
        return [null, null];
      }
      var shadowSize = Math.max(512, Math.min(2048, Math.max(frameWidth | 0, frameHeight | 0, 1024)));
      var lightSig = JSON.stringify(activeLights.map(function (light) {
        return light && {id: light.id, kind: light.kind, pos: light.pos, target: light.target,
          source_radius: light.source_radius, spread: light.spread,
          projected_aperture: light.projected_aperture, emission_mesh_id: light.emission_mesh_id};
      }));
      var lightCaches = this._shadowLightCaches || (this._shadowLightCaches = { slot0: null, slot1: null, slot2: null, slot3: null });
      var cacheHits = 0;
      var prepareLightShadow = function (renderer, slot, light) {
        if (!light) {
          return { shadow: null, contact: null, view: null, casterParts: [], cacheHit: false, cacheKey: "", cacheSlot: "slot" + String(slot) };
        }
        var lightCasterParts = shadowCasterPartsForLight(casterParts, light, t);
        if (!lightCasterParts.length) {
          return { shadow: null, contact: null, view: null, casterParts: [], cacheHit: false, cacheKey: "", cacheSlot: "slot" + String(slot) };
        }
        var slotName = "slot" + String(slot);
        var lightCasterSig = buildShadowCasterSignature(lightCasterParts, t, MmLocal);
        var cacheKey = lightCasterSig + "||" + lightSig + "||slot=" + String(slot) + "||" + String(shadowSize);
        var cacheEntry = lightCaches[slotName] || null;
        if (cacheEntry && cacheEntry.key === cacheKey) {
          cacheHits += 1;
          return {
            shadow: cacheEntry.shadow || null,
            contact: cacheEntry.contact || null,
            view: cacheEntry.view || null,
            casterParts: lightCasterParts,
            cacheHit: true,
            cacheKey: cacheKey,
            cacheSlot: slotName
          };
        }
        if (normalizeLightKind(light.kind) === "point" && lightCasterParts.length <= 15) {
          const boxes = lightCasterParts.map(part => shadowBox(part, t, MmLocal));
          if (boxes.every(Boolean)) return {shadow:null, contact:{boxes}, view:null};
        }
        var lightFitParts = shadowFitParts(lightCasterParts, renderer._parts);
        var worldPoints = collectShadowWorldPoints(lightFitParts, t, MmLocal);
        var shadow = fitShadowViewProjection(light, worldPoints, MmLocal);
        var contact = resolvePlanarContactOccluderForLight(contactParts, light, t);
        if (shadow) {
          renderer._ensureShadowTarget(slot, shadowSize, shadowSize);
        }
        return {
          shadow: shadow,
          contact: contact,
          view: renderer["_shadowDepthView" + String(slot)] || null,
          casterParts: lightCasterParts,
          cacheHit: false,
          cacheKey: cacheKey,
          cacheSlot: slotName
        };
      };
      var shadowState0 = prepareLightShadow(this, 0, activeLights[0] || null);
      var shadowState1 = prepareLightShadow(this, 1, activeLights[1] || null);
      var shadowState2 = prepareLightShadow(this, 2, activeLights[2] || null);
      var shadowState3 = prepareLightShadow(this, 3, activeLights[3] || null);
      this._lastShadowCacheHit = activeShadowLightCount ? (cacheHits / activeShadowLightCount) : 0.0;
      this._lastShadowCacheHitCount = cacheHits;
      var shadowDrawCount = 0;
      this._shadowDepthView0 = shadowState0.view || null;
      this._shadowDepthView1 = shadowState1.view || null;
      this._shadowDepthView2 = shadowState2.view || null;
      this._shadowDepthView3 = shadowState3.view || null;
      for (var pi = 0; pi < this._parts.length; pi += 1) {
        this._applyShadowStateToPart(
          this._parts[pi],
          shadowState0.shadow,
          shadowState1.shadow,
          shadowState0.contact,
          shadowState1.contact,
          shadowState2.shadow,
          shadowState3.shadow,
          shadowState2.contact,
          shadowState3.contact
        );
      }
      var drawShadowPass = function (renderer, slot, shadowData, partsForShadow) {
        if (!shadowData) { return 0; }
        var depthView = renderer["_shadowDepthView" + String(slot)] || null;
        var pipe = slot === 1 ? sharedWgpu.pipeShadow1 : sharedWgpu.pipeShadow0;
        if (!depthView || !pipe) { return 0; }
        var drawCount = 0;
        var pass = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: depthView,
            depthClearValue: 1.0,
            depthLoadOp: "clear",
            depthStoreOp: "store"
          }
        });
        pass.setPipeline(pipe);
        var shadowLight = activeLights[slot] || null;
        var excludeApertureCaster = normalizeLightKind(shadowLight && shadowLight.kind) === "projected";
        var apertureCasterId = excludeApertureCaster && shadowLight && shadowLight.projected_aperture && shadowLight.projected_aperture.mesh_id
          ? String(shadowLight.projected_aperture.mesh_id)
          : "";
        for (var i = 0; i < partsForShadow.length; i += 1) {
          var part = partsForShadow[i];
          var partMesh = part && part.mesh;
          if (apertureCasterId && String(partMesh.id || "") === apertureCasterId) { continue; }
          var model = resolveAnimatedModelMatrix(
            partMesh,
            t,
            partMesh.center || [0, 0, 0],
            partMesh.rotation || [0, 0, 0],
            partMesh.scale || [1, 1, 1],
            MmLocal
          ) || (partMesh._modelMatrix || MmLocal.mat4Identity());
          if (renderer._drawAnalyticQuadShadow(pass,partMesh,part,shadowData.viewProjection,model,slot)) {
            drawCount += 1;
            continue;
          }
          pass.setPipeline(pipe);
          var shadowUb = slot === 1
            ? buildShadowUniform(model, null, shadowData && shadowData.viewProjection)
            : buildShadowUniform(model, shadowData && shadowData.viewProjection, null);
          // Encoded WebGPU draws read buffer contents at submit time, so each light
          // needs an independent shadow uniform buffer.
          var shadowUniformBuf = slot === 3
            ? part.shadowUniformBuf3
            : (slot === 2
              ? part.shadowUniformBuf2
              : (slot === 1 ? part.shadowUniformBuf1 : part.shadowUniformBuf0));
          if (!shadowUniformBuf) {
            failFast("shadow pass part missing per-light uniform buffer");
          }
          renderer._device.queue.writeBuffer(shadowUniformBuf, 0, shadowUb);
          renderer._ensurePartShadowBindGroup(part, slot);
          pass.setBindGroup(0, part["shadowBindGroup" + String(Math.max(0, Math.min(3, Number(slot) | 0)))]);
          pass.setVertexBuffer(0, part.vb);
          pass.setIndexBuffer(part.ib, "uint32");
          pass.drawIndexed(part.ibCount, 1, 0, 0, 0);
          drawCount += 1;
        }
        pass.end();
        return drawCount;
      };
      if (shadowState0.shadow && !shadowState0.cacheHit) {
        shadowDrawCount += drawShadowPass(this, 0, shadowState0.shadow, shadowState0.casterParts || []);
        lightCaches[shadowState0.cacheSlot] = {
          key: shadowState0.cacheKey,
          shadow: shadowState0.shadow,
          contact: shadowState0.contact,
          view: this._shadowDepthView0 || null
        };
      }
      if (shadowState1.shadow && !shadowState1.cacheHit) {
        shadowDrawCount += drawShadowPass(this, 1, shadowState1.shadow, shadowState1.casterParts || []);
        lightCaches[shadowState1.cacheSlot] = {
          key: shadowState1.cacheKey,
          shadow: shadowState1.shadow,
          contact: shadowState1.contact,
          view: this._shadowDepthView1 || null
        };
      }
      if (shadowState2.shadow && !shadowState2.cacheHit) {
        shadowDrawCount += drawShadowPass(this, 2, shadowState2.shadow, shadowState2.casterParts || []);
        lightCaches[shadowState2.cacheSlot] = {
          key: shadowState2.cacheKey,
          shadow: shadowState2.shadow,
          contact: shadowState2.contact,
          view: this._shadowDepthView2 || null
        };
      }
      if (shadowState3.shadow && !shadowState3.cacheHit) {
        shadowDrawCount += drawShadowPass(this, 3, shadowState3.shadow, shadowState3.casterParts || []);
        lightCaches[shadowState3.cacheSlot] = {
          key: shadowState3.cacheKey,
          shadow: shadowState3.shadow,
          contact: shadowState3.contact,
          view: this._shadowDepthView3 || null
        };
      }
      this._lastShadowDrawCount = shadowDrawCount;
      return [shadowState0.shadow, shadowState1.shadow, shadowState2.shadow, shadowState3.shadow];
    },

    _buildPlanarSurfaceApertureCamera: function (part, sceneMesh, surfaceCamera, t, targetAspect) {
      var apertureGeometry = resolvePlanarMirrorGeometry(part && part.mesh, t, "surface aperture camera");
      debugMirrorPlane("surface-aperture-camera", part && part.mesh, apertureGeometry.frame, "");
      return createPlanarMirrorAdapter().buildApertureCamera({
        part: part,
        surfaceCamera: surfaceCamera,
        timeMs: t,
        targetAspect: targetAspect,
        math: getMath()
      });
    },

    _buildMirrorEyeLockedCamera: function (viewerCamera, hostMesh, baseCamera, t) {
      var geometry = resolvePlanarMirrorGeometry(hostMesh, Number(t || 0.0) || 0.0, "mirror eye-locked camera");
      return {
        pos: vec3Or(viewerCamera && viewerCamera.pos, [4.0, -5.0, 3.5]),
        target: geometry.center,
        up: [0.0, 0.0, 1.0],
        fov: Number(viewerCamera && viewerCamera.fov || 34.0) || 34.0,
        flip_x: (baseCamera && baseCamera.flip_x === true) || (viewerCamera && viewerCamera.flip_x === true)
      };
    },

    _resolveScreenRenderCamera: function (part, sceneMesh, surfaceCamera, t, targetAspect) {
      if (!surfaceCamera || typeof surfaceCamera !== "object") {
        return sceneMesh.camera || null;
      }
      var mirrorMeshId = String(surfaceCamera.reflect_mirror_mesh_id || "").trim();
      if (!mirrorMeshId) {
        return surfaceCamera;
      }
      var sourceFrameId = String(surfaceCamera.reflect_of_frame_id || "").trim();
      var localFrameId = String(this._frameId || "").trim();
      var sourceCamera = null;
      if (!sourceFrameId || sourceFrameId === "current" || (localFrameId && sourceFrameId === localFrameId)) {
        sourceCamera = sceneMesh && sceneMesh.camera ? sceneMesh.camera : null;
      } else if (global.__vfNativeSceneLiveCameras && typeof global.__vfNativeSceneLiveCameras === "object") {
        sourceCamera = global.__vfNativeSceneLiveCameras[sourceFrameId] || null;
      }
      if (!sourceCamera || !Array.isArray(sourceCamera.pos) || !Array.isArray(sourceCamera.target)) {
        return null;
      }
      var cameraSeed = sourceCamera;
      if (surfaceCamera.reflect_eye_only === true || surfaceCamera.lock_aperture_camera === true) {
        cameraSeed = this._buildMirrorEyeLockedCamera(sourceCamera, part.mesh, surfaceCamera, t);
      }
      var reflectedCamera = this._buildPlanarSurfaceRenderCamera(part, sceneMesh, cameraSeed, t, targetAspect);
      var mirrorRenderClip = null;
      if (reflectedCamera && reflectedCamera._mirrorDebug && Array.isArray(reflectedCamera._mirrorDebug.planePoint)) {
        mirrorRenderClip = {
          planePoint: reflectedCamera._mirrorDebug.planePoint.slice(),
          frontNormal: Array.isArray(reflectedCamera._mirrorDebug.mirrorFrontNormal)
            ? reflectedCamera._mirrorDebug.mirrorFrontNormal.slice()
            : (Array.isArray(reflectedCamera._mirrorDebug.planeNormal) ? reflectedCamera._mirrorDebug.planeNormal.slice() : [0.0, 1.0, 0.0])
        };
        reflectedCamera._mirrorRenderClip = mirrorRenderClip;
      }
      // buildRenderCamera already binds the off-axis frustum to the four
      // mirror corners and moves the near plane onto the mirror. Rebuilding
      // an aperture camera here discarded that oblique near-plane clip.
      if (reflectedCamera && typeof reflectedCamera === "object" && surfaceCamera.flip_x === true) {
        reflectedCamera.flip_x = true;
      }
      return reflectedCamera;
    },

    _drawSingleScenePart: function (pass, sceneMesh, part, t, aspect, overrideCamera, MmBatch, renderWidth, renderHeight) {
      var partMesh = part && part.mesh;
      if (!partMesh || !part.vb || !part.ib) { return; }
      if (partMesh.visible === false) { return; }
      if (!overrideCamera && partMesh.pixelDensity) {
        pass.setPipeline(this._densityPipelines.render);
        pass.setBindGroup(0,part.density.shade);
        pass.draw(3);
        return;
      }
      var camPart = overrideCamera || partMesh.camera || sceneMesh.camera || {};
      var posPart = camPart.pos || [0, 0, 5];
      var targetPart = camPart.target || [0, 0, 0];
      var fovPart = camPart.fov !== undefined ? camPart.fov : 45;
      var upPart = camPart.up || [0, 1, 0];
      var projMatPart, viewMatPart, mvpPart, modelMatPart;
      modelMatPart = resolveAnimatedModelMatrix(
        partMesh,
        t,
        partMesh.center || [0, 0, 0],
        partMesh.rotation || [0, 0, 0],
        partMesh.scale || [1, 1, 1],
        MmBatch
      ) || (partMesh._modelMatrix || MmBatch.mat4Identity());
      if (partMesh.mode3d === false) {
        projMatPart = partMesh.__vfPlotProjection || MmBatch.mat4OrthoZ01(-1, 1, -1, 1, 0, 1);
        mvpPart = projMatPart;
      } else {
        if (camPart && Array.isArray(camPart.projection_matrix) && camPart.projection_matrix.length === 16 && (camPart._mirrorDebug || cameraProjectionMatrixMatchesRenderAspect(camPart, aspect))) {
          projMatPart = new Float32Array(camPart.projection_matrix);
        } else if (String(camPart && camPart.projection || "").toLowerCase() === "orthographic") {
          var orthoScalePart = Math.max(1e-6, Number(camPart.ortho_scale || 2.5) || 2.5);
          var halfWidthPart = orthoScalePart * aspect * (Number(camPart.ortho_x_factor) || 1);
          projMatPart = MmBatch.mat4OrthoZ01(-halfWidthPart, halfWidthPart,
            -orthoScalePart, orthoScalePart, 0.05, 500);
        } else {
          var fovRadPart = fovPart * Math.PI / 180;
          projMatPart = MmBatch.mat4PerspectiveZ01(fovRadPart, aspect, camPart?.zoom_near ?? 0.05, 500);
        }
        if (camPart && camPart.flip_x === true) {
          projMatPart[0] = -projMatPart[0];
          projMatPart[4] = -projMatPart[4];
          projMatPart[8] = -projMatPart[8];
          projMatPart[12] = -projMatPart[12];
        }
        if (camPart && Array.isArray(camPart.view_matrix) && camPart.view_matrix.length === 16) {
          viewMatPart = new Float32Array(camPart.view_matrix);
        } else {
          viewMatPart = mat4LookAt(posPart, targetPart, upPart);
        }
        mvpPart = MmBatch.mat4Mul(projMatPart, viewMatPart);
      }
      var rawLightsPart = partMesh.no_lighting === true
        ? []
        : lightsForMesh((partMesh.lights || sceneMesh.lights || []), this._offscreenFrame === true, partMesh);
      var lightsNormPart = resolveSceneLights(rawLightsPart, sceneMeshForLightResolution(sceneMesh, this._parts, this._scenePartSpecsForLightResolution), t);
      var lmNamePart = partMesh.light_model || sceneMesh.light_model || (lightsNormPart[0] && lightsNormPart[0].model) || "blinn_phong";
      var lmIntPart = LIGHT_MODELS[lmNamePart] !== undefined ? LIGHT_MODELS[lmNamePart] : 2;
      var meshForUniform = partMesh;
      var autoDepthOffset = 0.0;
      if (partMesh.depth_offset == null) {
        var depthOrder = Math.max(0, Number(part && part.depthOrder || 0) || 0);
        var depthKind = String(partMesh.kind || partMesh.type || "").toLowerCase().trim();
        var isVisualOverlay = partMesh.mode3d === false || partMesh.transparent === true ||
          partMesh.depth_write === false ||
          depthKind === "screen_overlay" ||
          depthKind === "selection_overlay";
        autoDepthOffset = isVisualOverlay ? Math.min(0.00012, depthOrder * 0.0000015) : 0.0;
      }
      if (part && (
        part.shadow_viewproj0 || part.shadow_viewproj1 || part.shadow_viewproj2 || part.shadow_viewproj3 ||
        part.shadow_enabled0 !== undefined || part.shadow_enabled1 !== undefined ||
        part.shadow_enabled2 !== undefined || part.shadow_enabled3 !== undefined ||
        part.shadow_contact0 || part.shadow_contact1 || part.shadow_contact2 || part.shadow_contact3
      )) {
        meshForUniform = Object.assign({}, partMesh, {
          shadow_viewproj0: part.shadow_viewproj0 || null,
          shadow_viewproj1: part.shadow_viewproj1 || null,
          shadow_viewproj2: part.shadow_viewproj2 || null,
          shadow_viewproj3: part.shadow_viewproj3 || null,
          shadow_enabled0: !!part.shadow_enabled0,
          shadow_enabled1: !!part.shadow_enabled1,
          shadow_enabled2: !!part.shadow_enabled2,
          shadow_enabled3: !!part.shadow_enabled3,
          shadow_bias0: Number(part.shadow_bias0 || 0.0) || 0.0,
          shadow_bias1: Number(part.shadow_bias1 || 0.0) || 0.0,
          shadow_bias2: Number(part.shadow_bias2 || 0.0) || 0.0,
          shadow_bias3: Number(part.shadow_bias3 || 0.0) || 0.0,
          shadow_contact0: part.shadow_contact0 || null,
          shadow_contact1: part.shadow_contact1 || null,
          shadow_contact2: part.shadow_contact2 || null,
          shadow_contact3: part.shadow_contact3 || null
        });
      }
      if (autoDepthOffset !== 0.0) {
        meshForUniform = meshForUniform === partMesh ? Object.assign({}, partMesh) : meshForUniform;
        meshForUniform._depthOrderOffset = autoDepthOffset;
      }
      var cameraForwardPart = normalizeVec3(subVec3(targetPart, posPart), [0.0, 0.0, -1.0]);
      var ubPart = buildUniform(mvpPart, modelMatPart, posPart, lightsNormPart, lmIntPart, resolveAlphaMul(partMesh), meshForUniform, cameraForwardPart, partMesh);
      if (partMesh.pixelCloud) {
        const lens=Math.max(1e-8,Math.abs(projMatPart[5]));
        const distance=projMatPart[15]===0 ? Math.hypot(...subVec3(posPart,targetPart)) : 1;
        part.pixelReference ??= distance/lens;
        ubPart[47]=lens*part.pixelReference;
      }
      if (overrideCamera && this._drawAnalyticQuad(pass,partMesh,part,null,mvpPart,modelMatPart,ubPart)) return;
      this._device.queue.writeBuffer(part.uniformBuf, 0, ubPart);
      this._ensurePartBindGroup(part);
      var partBlendMode = String(partMesh.blend_mode || "");
      var isMultiplyPart = part.topology === "triangle-list" && partBlendMode === "multiply";
      var isAdditivePart = part.topology === "triangle-list" && partBlendMode === "additive";
      var isTransparentPart = !!partMesh.transparent && part.topology === "triangle-list" && !isMultiplyPart && !isAdditivePart;
      var useTransparentDepthPart = isTransparentPart && !!partMesh.depth_write;
      var useBackfaceCullPart = part.topology === "triangle-list" && partMesh.no_cull !== true;
      if (!overrideCamera && this._drawAnalyticQuad(pass,partMesh,part,part.bindGroup,mvpPart,modelMatPart)) return;
      if (partMesh.pixelCloud) {
        pass.setPipeline(this._pipePixel);
        pass.setBindGroup(0,part.bindGroup);
        this._bindClusteredLightStorage(pass);
        pass.setVertexBuffer(0,part.instanceBuf);
        pass.draw(part.instanceCount);
        return;
      }
      var pipePart = part.instanceKind === "sphere-list"
        ? this._pipeSphereInst
        : (
            part.instanceKind === "cylinder-list"
              ? this._pipeCylinderInst
              : (
                  part.instanceKind === "point-impostor"
                    ? (partMesh.depth_write === true && this._pipePointImpostorDepth ? this._pipePointImpostorDepth : this._pipePointImpostor)
                    : (
                        part.instanceKind === "line-impostor"
                          ? (partMesh.depth_write === true && this._pipeLineImpostorDepth ? this._pipeLineImpostorDepth : this._pipeLineImpostor)
                          : (
                  isAdditivePart && this._pipeTriAdditive ? this._pipeTriAdditive :
                  isMultiplyPart && this._pipeTriMultiply ? this._pipeTriMultiply :
                  part.topology === "line-list"
                    ? this._pipeLine
                    : (
                        useTransparentDepthPart && this._pipeTriAlphaDepth ? this._pipeTriAlphaDepth :
                        (isTransparentPart
                          ? (useBackfaceCullPart && this._pipeTriAlphaCull ? this._pipeTriAlphaCull : this._pipeTriAlpha)
                          : (useBackfaceCullPart && this._pipeTriCull ? this._pipeTriCull : this._pipeTri))
                      )
                          )
                      )
                )
          );
      pass.setPipeline(pipePart);
      pass.setBindGroup(0, part.bindGroup);
      this._bindClusteredLightStorage(pass);
      pass.setVertexBuffer(0, part.vb);
      if (part.instanceBuf && part.instanceCount > 0) {
        pass.setVertexBuffer(1, part.instanceBuf);
      }
      pass.setIndexBuffer(part.ib, "uint32");
      drawFaces(pass,partMesh,part.ibCount,Math.max(1, Number(part.instanceCount || 0)));
    },

    _prepareAnalyticQuad: function(mesh,owner) {
      if (!mesh.quad_indices?.length || mesh.mode3d !== true || mesh.physics || mesh.physics_gpu ||
          mesh.vertex_tracks || mesh._layer_time || mesh.instance_kind) return null;
      const surface=mesh.drawSurface?.();
      const pipeline=surface
        ? (surface.pipeline ??= sharedWgpu.createQuadPipeline(surface))
        : (sharedWgpu.quadPipeline ??= sharedWgpu.createQuadPipeline());
      const {layout}=pipeline;
      if (owner.quadDraw?.source !== mesh.vertices || owner.quadDraw?.indices !== mesh.quad_indices ||
          owner.quadDraw?.styles !== mesh.face_style) {
        owner.quadDraw?.vertexBuffer.destroy();
        owner.quadDraw?.indexBuffer.destroy();
        owner.quadDraw?.cameraBuffer.destroy();
        for(const binding of owner.quadDraw?.shadowBindings??[]) binding?.cameraBuffer.destroy();
        for(const binding of owner.quadDraw?.linkedViews??[]) {
          binding.cameraBuffer.destroy();
          binding.uniformBuf.destroy();
        }
        const device=this._device;
        const vertices=mesh.vertices, indices=mesh.quad_indices;
        const makeStorage=data=>{
          const buffer=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
          device.queue.writeBuffer(buffer,0,data);
          return buffer;
        };
        const vertexBuffer=makeStorage(vertices), indexBuffer=makeStorage(quadCells(indices,mesh.face_style));
        const cameraBuffer=device.createBuffer({size:144,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        const bindGroup=device.createBindGroup({layout,entries:[
          {binding:0,resource:{buffer:vertexBuffer}}, {binding:1,resource:{buffer:indexBuffer}},
          {binding:2,resource:{buffer:cameraBuffer}}
        ]});
        owner.quadDraw={pipeline,surface,source:vertices,indices,styles:mesh.face_style,vertexBuffer,indexBuffer,cameraBuffer,bindGroup,camera:new Float32Array(36)};
      }
      return owner.quadDraw;
    },

    _drawAnalyticQuad: function(pass, mesh, owner, material, mvp, model, alternateUniform) {
      const quad=this._prepareAnalyticQuad(mesh,owner);
      if (!quad) return false;
      const matrix=getMath().mat4Mul(mvp,model);
      const inverse=invertMat4(matrix);
      if (!inverse) return false;
      const quadPipeline=quad.pipeline;
      const blend=mesh.blend_mode==="multiply" || mesh.blend_mode==="additive" ? mesh.blend_mode : "";
      const transparent=!blend && mesh.transparent===true;
      const writesDepth=transparent && mesh.depth_write===true;
      const key=blend || (writesDepth ? "alpha-depth" : transparent ? "alpha" : "opaque");
      let pipeline=quadPipeline.variants.get(key);
      if (!pipeline) {
        pipeline=quadPipeline.colorPipeline(transparent,blend,writesDepth);
        quadPipeline.variants.set(key,pipeline);
      }
      let binding=quad;
      if(alternateUniform){
        if(quad.colorFrame!==this._quadColorFrame){
          quad.colorFrame=this._quadColorFrame;
          quad.linkedViewIndex=0;
        }
        const index=quad.linkedViewIndex++;
        const views=quad.linkedViews ??= [];
        if(!views[index]){
          const device=this._device;
          const cameraBuffer=device.createBuffer({size:144,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
          const uniformBuf=device.createBuffer({size:alternateUniform.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
          const group=device.createBindGroup({layout:quadPipeline.layout,entries:[
            {binding:0,resource:{buffer:quad.vertexBuffer}},
            {binding:1,resource:{buffer:quad.indexBuffer}},
            {binding:2,resource:{buffer:cameraBuffer}}
          ]});
          views[index]={cameraBuffer,uniformBuf,group,camera:new Float32Array(36)};
        }
        binding=views[index];
        binding.surfaceExternalView=owner.surfaceExternalView;
        binding.surfaceColorView=owner.surfaceColorView;
        this._device.queue.writeBuffer(binding.uniformBuf,0,alternateUniform);
        this._ensurePartBindGroup(binding);
        material=binding.bindGroup;
      }
      binding.camera.set(matrix);
      binding.camera.set(inverse,16);
      binding.camera[33]=quad.surface?.value ?? 0;
      binding.camera[34]=mesh.face_style ? 1 : 0;
      binding.camera[32]=mesh.no_cull===true || blend || writesDepth ? 0 : 1;
      this._device.queue.writeBuffer(binding.cameraBuffer,0,binding.camera);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,material);
      this._bindClusteredLightStorage(pass);
      pass.setBindGroup(2,alternateUniform ? binding.group : quad.bindGroup);
      pass.draw(4,owner.quadDraw.indices.length/4);
      return true;
    },

    _drawAnalyticQuadShadow: function(pass,mesh,owner,mvp,model,slot) {
      const quad=this._prepareAnalyticQuad(mesh,owner);
      if (!quad) return false;
      const matrix=getMath().mat4Mul(mvp,model);
      const inverse=invertMat4(matrix);
      if (!inverse) return false;
      const device=this._device, pipeline=quad.pipeline;
      const slots=quad.shadowBindings ??= [];
      if(!slots[slot]){
        const cameraBuffer=device.createBuffer({size:144,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        slots[slot]={cameraBuffer,camera:new Float32Array(36),group:device.createBindGroup({
          layout:pipeline.layout,entries:[
            {binding:0,resource:{buffer:quad.vertexBuffer}},
            {binding:1,resource:{buffer:quad.indexBuffer}},
            {binding:2,resource:{buffer:cameraBuffer}}
          ]
        })};
      }
      const binding=slots[slot];
      binding.camera.set(matrix);
      binding.camera.set(inverse,16);
      binding.camera[33]=quad.surface?.value ?? 0;
      device.queue.writeBuffer(binding.cameraBuffer,0,binding.camera);
      const shadow=pipeline.shadowPass ??= pipeline.shadow();
      pass.setPipeline(shadow.pipeline);
      pass.setBindGroup(0,shadow.group);
      pass.setBindGroup(1,shadow.group);
      pass.setBindGroup(2,binding.group);
      pass.draw(4,quad.indices.length/4);
      return true;
    },

    _encodeTranslucentQuadDepth: function(encoder,query) {
      const mesh=this._lastMesh;
      const owners=mesh?.parts ? this._parts : [this];
      const transparent=owners.filter(owner=>{
        const surface=owner.mesh??mesh;
        return owner.quadDraw?.source===surface?.vertices && surface?.visible!==false &&
          surface?.pickable!==false && surface?.transparent===true && surface.depth_write!==true;
      });
      if(!transparent.length)return this._depthTex;
      const device=this._device;
      const {width,height}=this._depthTex;
      const quadPipeline=transparent[0].quadDraw.pipeline;
      const queryPass=quadPipeline.coordinateDepthPipeline ??= quadPipeline.coordinateDepth();
      if(!this._translucentQuadDepth){
        this._translucentQuadDepth=device.createTexture({
          size:[1,1],format:"depth24plus",sampleCount:SAMPLE_COUNT,
          usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING
        });
        this._translucentQuadRegion=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        this._translucentQuadRegionGroup=device.createBindGroup({layout:queryPass.region,
          entries:[{binding:1,resource:{buffer:this._translucentQuadRegion}}]});
      }
      const target=this._translucentQuadDepth;
      const x=Math.floor(query.uv[0]*width)+0.5;
      const y=Math.floor(query.uv[1]*height)+0.5;
      device.queue.writeBuffer(this._translucentQuadRegion,0,new Float32Array([2*x/width-1,1-2*y/height,width,height]));
      const pass=encoder.beginRenderPass({label:"VKF translucent quad coordinate depth",
        colorAttachments:[],depthStencilAttachment:{view:target.createView(),depthLoadOp:"clear",
          depthClearValue:1,depthStoreOp:"store"}});
      pass.setPipeline(queryPass.pipeline);
      pass.setBindGroup(3,this._translucentQuadRegionGroup);
      for(const owner of transparent){
        pass.setBindGroup(0,owner.bindGroup??this._bindGroup);
        this._bindClusteredLightStorage(pass);
        pass.setBindGroup(2,owner.quadDraw.bindGroup);
        pass.draw(4,owner.quadDraw.indices.length/4);
      }
      pass.end();
      return target;
    },

    _drawAnalyticQuadPick: function(pass, mesh, owner, material, pick) {
      if (!owner.quadDraw || owner.quadDraw.source!==mesh.vertices ||
          owner.quadDraw.indices!==mesh.quad_indices) return false;
      const quadPipeline=owner.quadDraw.pipeline;
      pass.setPipeline(quadPipeline.pickPipeline ??= quadPipeline.pick());
      pass.setBindGroup(0,material);
      this._bindClusteredLightStorage(pass);
      pass.setBindGroup(2,owner.quadDraw.bindGroup);
      pass.setBindGroup(3,pick);
      pass.draw(4,owner.quadDraw.indices.length/4);
      return true;
    },

    _disposeVolumeParts: function () {
      for (const part of this._volumeParts || []) {
        part.view.dispose();
        part.volume.dispose();
      }
      this._volumeParts = [];
      this._volumeSources = null;
    },

    _prepareVolumeParts: function (volumes) {
      if (!volumes?.length) {
        if (this._volumeSources) this._disposeVolumeParts();
        return true;
      }
      if (this._volumePassError) throw this._volumePassError;
      if (!this._volumePass) {
        if (!this._volumePassPromise) {
          const device = this._device;
          this._volumePassPromise = import(runtimeAssetUrl("vf-tetrahedral-volume.mjs"))
            .then(module => module.createTetrahedralVolumePass(device, {
              colorFormat:this._format, depthFormat:"depth24plus", sampleCount:SAMPLE_COUNT,
            }))
            .then(pass => {
              if (this._device !== device) return;
              this._volumePass = pass;
              this.requestFrame();
            }, error => {
              if (this._device !== device) return;
              this._volumePassError = error;
              this.requestFrame();
            });
        }
        return false;
      }
      if (this._volumeSources === volumes) return true;
      this._disposeVolumeParts();
      try {
        for (const mesh of volumes) {
          const volume = this._volumePass.upload(mesh.vertices, mesh.indices);
          try {
            this._volumeParts.push({mesh, volume, view:volume.createViewBinding()});
          } catch (error) {
            volume.dispose();
            throw error;
          }
        }
        this._volumeSources = volumes;
      } catch (error) {
        this._disposeVolumeParts();
        throw error;
      }
      return true;
    },

    // Bin projected points on the device. Counts select the View palette
    // while accumulated light controls brightness independently of hue.
    _preparePixelDensity: function (encoder, part, camera, width, height) {
      const device=this._device, palette=part.mesh.pixelDensity;
      if (!this._densityPipelines) {
        const module=device.createShaderModule({label:"VKF projected point density",code:`
${VIEW_CLIP}
struct View { mvp:mat4x4f, size:vec2f, exposure:f32, gain:f32, low:vec3f, units:f32, mid:vec4f, high:vec4f, bounds:ViewClip }
struct Point { center:vec4f, color:vec4f }
struct Bin { count:atomic<u32>, light:atomic<u32> }
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> points:array<Point>;
@group(0) @binding(2) var<storage,read_write> bins:array<Bin>;
@group(0) @binding(3) var<storage,read> pixels:array<vec2u>;
fn index(p:vec2u)->u32 {return p.x+p.y*u32(view.size.x);}
@compute @workgroup_size(128)
fn project(@builtin(global_invocation_id) id:vec3u,@builtin(num_workgroups) groups:vec3u){
    let j=id.x+id.y*groups.x*128u;
    if(j>=arrayLength(&points)){return;}
    let point=points[j];
    if(outsideView(view.bounds,point.center.xyz)){return;}
    let clip=view.mvp*vec4f(viewPosition(view.bounds,point.center.xyz),1.);
    if(clip.w<=0. || clip.z<0.){return;}
    let uv=clip.xy/clip.w*vec2f(.5,-.5)+.5;
    if(any(uv<vec2f(0)) || any(uv>=vec2f(1))){return;}
    let i=index(min(vec2u(uv*view.size),vec2u(view.size)-1u));
    let scale=min(1.,view.exposure/clip.w);
    let power=max(point.color.r,max(point.color.g,point.color.b));
    // All contributions must fit even when every point shares a pixel.
    let light=u32(round(view.units*min(power,1.)*scale*scale));
    atomicAdd(&bins[i].count,1u);
    atomicAdd(&bins[i].light,light);
}
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
    return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);
}
@fragment fn shade(@builtin(position) pos:vec4f)->@location(0) vec4f {
    let bin=pixels[index(vec2u(pos.xy))];
    if(bin.x==0u){discard;}
    let t=log2(f32(bin.x))/3.;
    let tint=mix(mix(view.low.rgb,view.mid.rgb,min(1.,t)),view.high.rgb,clamp(t-1.,0.,1.));
    let light=max(1./255.,1.-exp(-f32(bin.y)*view.gain/view.units));
    return vec4f(tint*light,0.);
}`});
        const compute=device.createComputePipeline({layout:"auto",compute:{module,entryPoint:"project"}});
        const shade={layout:"auto",vertex:{module,entryPoint:"vertex"},
          fragment:{module,entryPoint:"shade",targets:[{format:this._format,blend:{
            color:{srcFactor:"one",dstFactor:"one"},alpha:{srcFactor:"zero",dstFactor:"one"}}}]}};
        const render=device.createRenderPipeline({...shade,
          multisample:{count:SAMPLE_COUNT},depthStencil:{format:"depth24plus",depthWriteEnabled:false,depthCompare:"always"}});
        const direct=device.createRenderPipeline(shade);
        this._densityPipelines={compute,render,direct};
      }
      const {compute,render}=this._densityPipelines;
      const bytes=width*height*8;
      if(bytes>device.limits.maxStorageBufferBindingSize)throw new RangeError("Density viewport exceeds GPU buffer limit");
      let data=part.density;
      if(!data || data.bins.size!==bytes || data.points!==part.instanceBuf){
        data?.bins.destroy();
        data?.uniform.destroy();
        const bins=device.createBuffer({size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});
        const uniform=device.createBuffer({size:160,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        const bind=(pipeline,entries)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:[[0,uniform],...entries].map(([binding,buffer])=>({binding,resource:{buffer}}))});
        data=part.density={uniform,bins,points:part.instanceBuf,
          project:bind(compute,[[1,part.instanceBuf],[2,bins]]),shade:bind(render,[[3,bins]]),
          direct:bind(this._densityPipelines.direct,[[3,bins]])};
      }
      const lens=Math.max(1e-8,Math.abs(camera.projection[5]));
      const distance=camera.projection[15]===0 ? Math.hypot(...subVec3(camera.pos,camera.target)) : 1;
      part.pixelReference ??= distance/lens;
      // Factor out the common distance before rounding individual contributions.
      // A subpixel cluster can be bright even if each star rounds to zero.
      const exposure=lens*part.pixelReference;
      const scale=Math.max(1,0.5*distance/exposure);
      device.queue.writeBuffer(data.uniform,0,new Float32Array([...camera.mvp,width,height,exposure*scale,1/(scale*scale),
        ...palette.low,Math.min(4095,Math.floor(0xffffffff/part.instanceCount)),...palette.mid,0,...palette.high,0,...(part.mesh.viewClip ?? [0,0,0,0,0,0,0,0])]));
      encoder.clearBuffer(data.bins);
      const pass=encoder.beginComputePass({label:"VKF projected point counts"});
      pass.setPipeline(compute);
      pass.setBindGroup(0,data.project);
      const groups=Math.ceil(part.instanceCount/128);
      const rows=Math.ceil(groups/device.limits.maxComputeWorkgroupsPerDimension);
      pass.dispatchWorkgroups(Math.ceil(groups/rows),rows);
      pass.end();
    },

    // Keep the opaque MSAA attachments alive for the translucent pass.
    // Only the refracted view needs an extra resolve and depth lookup.
    _resolveWaterBackground: function(enc,width,height) {
      const device=this._device;
      if(!this._waterResolve){
        const module=device.createShaderModule({code:`
          @group(0) @binding(0) var color:texture_2d<f32>;
          @group(0) @binding(1) var depth:texture_depth_multisampled_2d;
          @group(0) @binding(2) var result:texture_storage_2d<rgba16float,write>;
          @compute @workgroup_size(8,8)
          fn resolve(@builtin(global_invocation_id) id:vec3u){
            if(any(id.xy>=textureDimensions(color))){return;}
            let p=vec2i(id.xy);
            textureStore(result,p,vec4f(textureLoad(color,p,0).rgb,1.-textureLoad(depth,p,0)));
          }`});
        this._waterResolve=device.createComputePipeline({layout:"auto",compute:{module,entryPoint:"resolve"}});
      }
      if(this._waterDepth!==this._depthView || this._waterColor!==this._frameSceneColorView){
        this._waterTarget?.destroy();
        this._waterTarget=device.createTexture({size:[width,height],format:"rgba16float",
          usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
        this._waterView=this._waterTarget.createView();
        this._waterDepth=this._depthView;
        this._waterColor=this._frameSceneColorView;
        this._waterBindings=device.createBindGroup({layout:this._waterResolve.getBindGroupLayout(0),entries:[
          {binding:0,resource:this._waterColor},{binding:1,resource:this._waterDepth},{binding:2,resource:this._waterView}
        ]});
      }
      const pass=enc.beginComputePass();
      pass.setPipeline(this._waterResolve);
      pass.setBindGroup(0,this._waterBindings);
      pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8));
      pass.end();
      return this._waterView;
    },

    _encodeScenePartsColorPass: function (enc, sceneMesh, t, width, height, colorView, resolveTarget, depthView, clearColor, overrideCamera, omitObjectId, skipSurfaceParts, options) {
      options = options && typeof options === "object" ? options : {};
      const parts = this._parts || [];
      if (parts.length === 0 && !options.includeVolumes) return;
      var skipOverlayExpanded = options.skipOverlayExpanded === true;
      var surfaceDependencyIndex = Number.isFinite(Number(options.surfaceDependencyIndex))
        ? Number(options.surfaceDependencyIndex)
        : -1;
      var reflectionClip = options.reflectionClip && typeof options.reflectionClip === "object" ? options.reflectionClip : null;
      var reflectionClipPoint = reflectionClip && Array.isArray(reflectionClip.planePoint)
        ? vec3Or(reflectionClip.planePoint, [0.0, 0.0, 0.0])
        : null;
      var reflectionClipNormal = reflectionClip && Array.isArray(reflectionClip.frontNormal)
        ? normalizeVec3(reflectionClip.frontNormal, [0.0, 1.0, 0.0])
        : null;
      var reflectionClipEpsilon = reflectionClipPoint && reflectionClipNormal
        ? Math.max(1e-5, Number(reflectionClip.epsilon || 0.0) || 1e-5)
        : 0.0;
      var MmBatch = getMath();
      var aspect = width / Math.max(1, height);
      if (!overrideCamera && !options.transparentOnly) for (const part of parts) {
        if (part.mesh?.pixelDensity && part.mesh.visible !== false) {
          const camera=frameCameraMatrices(part.mesh.camera || sceneMesh.camera,aspect,MmBatch);
          this._preparePixelDensity(enc,part,camera,width,height);
        }
      }
      // A density bin already represents one output pixel. Without other
      // geometry or guides, sampling it multiple times adds no information.
      if (resolveTarget && !overrideCamera && !omitObjectId && !skipSurfaceParts &&
          !options.plotGuides && !this._volumeParts?.length && parts.length===1 &&
          parts[0].mesh?.pixelDensity && parts[0].mesh.visible!==false) {
        const pixels=enc.beginRenderPass({colorAttachments:[{view:resolveTarget,
          clearValue:clearColor || [0,0,0,0],loadOp:"clear",storeOp:"store"}]});
        pixels.setPipeline(this._densityPipelines.direct);
        pixels.setBindGroup(0,parts[0].density.direct);
        pixels.draw(3);
        pixels.end();
        return;
      }
      var pass = enc.beginRenderPass({
        colorAttachments: [{
          view: colorView,
          resolveTarget: resolveTarget || undefined,
          clearValue: clearColor || { r: 0, g: 0, b: 0, a: 0 },
          loadOp: options.transparentOnly ? "load" : "clear",
          storeOp: "store",
        }],
        depthStencilAttachment: {
          view: depthView,
          depthClearValue: 1,
          depthLoadOp: options.transparentOnly ? "load" : "clear",
          depthStoreOp: "store",
        },
      });
      function isLateTransparent(part) {
        var mesh = part && part.mesh;
        if (!mesh) { return false; }
        if ((part.instanceKind === "point-impostor" || part.instanceKind === "line-impostor") && part.mesh && part.mesh.depth_write !== true) {
          return true;
        }
        return !!mesh.transparent;
      }
      function partWorldCenter(part) {
        var mesh = part && part.mesh;
        if (!mesh) { return null; }
        var model = resolveAnimatedModelMatrix(
          mesh,
          t,
          mesh.center || [0, 0, 0],
          mesh.rotation || [0, 0, 0],
          mesh.scale || [1, 1, 1],
          MmBatch
        ) || (mesh._modelMatrix || MmBatch.mat4Identity());
        if (mesh.vertices && mesh.vertices.length >= 10) {
          var minX = Infinity, minY = Infinity, minZ = Infinity;
          var maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
          for (var vi = 0; vi + 2 < mesh.vertices.length; vi += 10) {
            var wp = transformPointMat4(model, [mesh.vertices[vi], mesh.vertices[vi + 1], mesh.vertices[vi + 2]]);
            minX = Math.min(minX, wp[0]); minY = Math.min(minY, wp[1]); minZ = Math.min(minZ, wp[2]);
            maxX = Math.max(maxX, wp[0]); maxY = Math.max(maxY, wp[1]); maxZ = Math.max(maxZ, wp[2]);
          }
          if (Number.isFinite(minX) && Number.isFinite(maxX)) {
            return [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
          }
        }
        return transformPointMat4(model, [0.0, 0.0, 0.0]);
      }
      function isRejectedByReflectionClip(part) {
        if (!reflectionClipPoint || !reflectionClipNormal) { return false; }
        var center = partWorldCenter(part);
        if (!center) { return false; }
        var side = dotVec3(subVec3(center, reflectionClipPoint), reflectionClipNormal);
        return side < -reflectionClipEpsilon;
      }
      if (options.includeVolumes && this._volumeParts?.length) {
        const camera = frameCameraMatrices(overrideCamera || sceneMesh.camera || {}, aspect, MmBatch);
        for (const {mesh, view} of this._volumeParts) {
          if (mesh.visible === false) continue;
          const model = mesh._modelMatrix || MmBatch.mat4Identity();
          const viewProjection = MmBatch.mat4Mul(camera.mvp, model);
          const inverseViewProjection = invertMat4(viewProjection);
          if (!inverseViewProjection) throw new RangeError("Volume camera matrix is singular");
          view.draw(pass, {viewProjection, inverseViewProjection, model, viewClip:mesh.viewClip, color:mesh.color || [0.35,0.65,0.95,1]});
        }
      }
      for (var stage = options.transparentOnly ? 1 : 0; stage < (options.opaqueOnly ? 1 : 2); stage += 1) {
        var lateStage = stage === 1;
        for (var partIndex = 0; partIndex < parts.length; partIndex++) {
          var part = parts[partIndex];
          var partMesh = part && part.mesh;
          if (!partMesh) { continue; }
          if (partMesh.visible === false) { continue; }
          if (omitObjectId && Number(part.objectId || 0) === Number(omitObjectId || 0)) { continue; }
          if (skipOverlayExpanded && partMesh.overlay_expanded === true) { continue; }
          if (isRejectedByReflectionClip(part)) { continue; }
          if (isLateTransparent(part) !== lateStage) { continue; }
          var reflectedSurfaceMesh = null;
          if (skipSurfaceParts && partMesh.surface_system && !(partIndex < surfaceDependencyIndex)) {
            reflectedSurfaceMesh = partMesh;
            partMesh = Object.assign({}, partMesh);
            partMesh.surface_system = null;
            partMesh._surfaceTextureReady = false;
            partMesh._surfaceProjectorMatrix = null;
            part.mesh = partMesh;
          }
          try {
            this._drawSingleScenePart(pass, sceneMesh, part, t, aspect, overrideCamera || null, MmBatch, width, height);
          } finally {
            if (reflectedSurfaceMesh) {
              part.mesh = reflectedSurfaceMesh;
            }
          }
        }
      }
      this._drawPlotGuides(pass,options.plotGuides);
      pass.end();
    },

    _rebuildUnifiedSourceMeshesForCamera: function (sceneMesh, camera, viewportHeightPx) {
      var displayApi = global.VfDisplay && global.VfDisplay.__test;
      var buildSingleMesh = displayApi && typeof displayApi.buildSingleMesh === "function"
        ? displayApi.buildSingleMesh
        : null;
      var sourceSpecs = sceneMesh && Array.isArray(sceneMesh.source_specs) ? sceneMesh.source_specs : null;
      if (!buildSingleMesh || !sourceSpecs || !this._parts || sourceSpecs.length !== this._parts.length) {
        return null;
      }
      var lights = Array.isArray(sceneMesh && sceneMesh.lights) ? sceneMesh.lights : [];
      var rebuilt = new Array(sourceSpecs.length);
      for (var i = 0; i < sourceSpecs.length; i += 1) {
        var sourceSpec = sourceSpecs[i];
        var sourceType = String(sourceSpec && sourceSpec.type || "");
        var sourceTopology = String(sourceSpec && sourceSpec.topology || "");
        var sourceRenderMode = String(sourceSpec && sourceSpec.render_mode || "");
        var buildCameraBase = (
          sourceType === "field_mesh" &&
          sourceRenderMode.toLowerCase() === "marker_impostor" &&
          (sourceTopology === "point-list" || sourceTopology === "line-list") &&
          camera && camera._marker_size_camera && typeof camera._marker_size_camera === "object"
        ) ? camera._marker_size_camera : camera;
        var cameraForBuild = buildCameraBase && typeof buildCameraBase === "object"
          ? Object.assign({}, buildCameraBase, {
              viewport_height_px: Math.max(
                1,
                Number(
                  buildCameraBase.viewport_height_px ||
                  buildCameraBase.viewport_marker_reference_height_px ||
                  viewportHeightPx ||
                  (camera && camera.viewport_height_px) ||
                  0
                ) || 1
              )
            })
          : null;
        var mesh = buildSingleMesh(sourceSpec, cameraForBuild, lights);
        if (!mesh) { return null; }
        mesh.object_id = Number(sourceSpec && sourceSpec.object_id) || (i + 1);
        rebuilt[i] = mesh;
      }
      return rebuilt;
    },

    _swapScenePartsMeshes: function (meshes) {
      if (!Array.isArray(meshes) || !this._parts || meshes.length !== this._parts.length) {
        return null;
      }
      var backups = new Array(this._parts.length);
      for (var i = 0; i < this._parts.length; i += 1) {
        var part = this._parts[i];
        var nextMesh = meshes[i];
        if (!part || !part.vb || !part.ib || !nextMesh) { return null; }
        if (!nextMesh.vertices || !nextMesh.indices) { return null; }
        if (part.mesh && part.mesh.vertices && nextMesh.vertices.byteLength !== part.mesh.vertices.byteLength) { return null; }
        if (part.mesh && part.mesh.indices && nextMesh.indices.byteLength !== part.mesh.indices.byteLength) { return null; }
        backups[i] = {
          mesh: part.mesh,
          ibCount: part.ibCount,
          instanceCount: part.instanceCount,
          instanceKind: part.instanceKind,
          topology: part.topology
        };
      }
      for (var j = 0; j < this._parts.length; j += 1) {
        var swapPart = this._parts[j];
        var swapMesh = meshes[j];
        this._device.queue.writeBuffer(swapPart.vb, 0, swapMesh.vertices);
        this._device.queue.writeBuffer(swapPart.ib, 0, swapMesh.indices);
        swapPart.mesh = swapMesh;
        swapPart.ibCount = swapMesh.indices.length;
        swapPart.instanceCount = Number(swapMesh.instance_count || 0);
        swapPart.instanceKind = swapMesh.instance_kind || null;
        swapPart.topology = swapMesh.topology || "triangle-list";
      }
      return backups;
    },

    _swapSelfReferencedScreensToPlain: function (frameId) {
      var wantedFrameId = String(frameId || "").trim();
      if (!wantedFrameId || !this._parts || !this._parts.length) {
        return null;
      }
      var backups = new Array(this._parts.length);
      var changed = false;
      for (var i = 0; i < this._parts.length; i += 1) {
        var part = this._parts[i];
        var mesh = part && part.mesh;
        var surfaceSystem = mesh && mesh.surface_system && typeof mesh.surface_system === "object"
          ? mesh.surface_system
          : null;
        backups[i] = mesh;
        if (!surfaceSystem) { continue; }
        if (String(surfaceSystem.kind || "").toLowerCase().trim() !== "screen") { continue; }
        if (String(surfaceSystem.frame_ref || "").trim() !== wantedFrameId) { continue; }
        var clone = Object.assign({}, mesh);
        clone.surface_system = null;
        clone.transparent = true;
        clone.depth_write = false;
        part.mesh = clone;
        changed = true;
      }
      return changed ? backups : null;
    },

    _restoreScenePartsMeshes: function (backups) {
      if (!Array.isArray(backups) || !this._parts || backups.length !== this._parts.length) {
        return;
      }
      for (var i = 0; i < this._parts.length; i += 1) {
        var part = this._parts[i];
        var backup = backups[i];
        if (!part || !backup) { continue; }
        if (!backup.mesh) {
          part.mesh = backup;
          continue;
        }
        this._device.queue.writeBuffer(part.vb, 0, backup.mesh.vertices);
        this._device.queue.writeBuffer(part.ib, 0, backup.mesh.indices);
        part.mesh = backup.mesh;
        part.ibCount = backup.ibCount;
        part.instanceCount = backup.instanceCount;
        part.instanceKind = backup.instanceKind;
        part.topology = backup.topology;
      }
    },

    _renderSurfacePasses: function (enc, sceneMesh, t, width, height) {
      this._lastSurfacePassCount = 0;
      if (!this._parts || !this._parts.length) { return; }
      var MmBatch = getMath();
      for (var i = 0; i < this._parts.length; i++) {
        var part = this._parts[i];
        var partMesh = part && part.mesh;
        if (partMesh && partMesh.visible === false) {
          partMesh._surfaceTextureReady = false;
          if (part) {
            part.surfaceExternalView = null;
            part.surfaceColorView = null;
            this._ensurePartBindGroup(part);
          }
          continue;
        }
        var surfaceSystem = partMesh && partMesh.surface_system && typeof partMesh.surface_system === "object"
          ? partMesh.surface_system
          : null;
        if (!surfaceSystem) {
          if (partMesh) { partMesh._surfaceTextureReady = false; }
          if (part) {
            part.surfaceColorView = null;
            this._ensurePartBindGroup(part);
          }
          continue;
        }
        var surfaceKind = String(surfaceSystem.kind || "").toLowerCase().trim();
        if (surfaceKind === "mirror") {
          failFast("mirror surfaces must be lowered to screen surfaces before vf-geom-wgpu render");
        }
        if (surfaceKind !== "screen") {
          partMesh._surfaceTextureReady = false;
          part.surfaceExternalView = null;
          part.surfaceColorView = null;
          this._ensurePartBindGroup(part);
          continue;
        }
        if (surfaceKind === "screen" && surfaceSystem && String(surfaceSystem.frame_ref || "").trim()) {
          var sourceFrameId = String(surfaceSystem.frame_ref || "").trim();
          var screenReflectivity = Math.max(0.0, Math.min(1.0, Number(surfaceSystem.reflectivity == null ? 1.0 : surfaceSystem.reflectivity) || 0.0));
          var surfaceLabel = String(partMesh.id || partMesh.mesh_id || "screen_surface");
          var wantedDims = this._surfaceTargetDimsForPart(part, width, height);
          var frameRenderers = global.__vfFrameRenderers && typeof global.__vfFrameRenderers === "object"
            ? global.__vfFrameRenderers
            : null;
          var sourceRenderer = frameRenderers ? frameRenderers[sourceFrameId] : null;
          if (!sourceRenderer || typeof sourceRenderer._debugGetFrameTextureRef !== "function") {
            if (screenReflectivity > 0.0) {
              failFast('reflective screen surface "' + surfaceLabel + '" requires rendered frame_ref "' + sourceFrameId + '"');
            }
            surfaceSystem._runtime_texture_ready = !!part.surfaceExternalView;
            partMesh._surfaceTextureReady = !!part.surfaceExternalView;
            this._ensurePartBindGroup(part);
            continue;
          }
          if (sourceRenderer._offscreenFrame === true && typeof sourceRenderer._debugSetFrameTextureTargetSize === "function") {
            sourceRenderer._debugSetFrameTextureTargetSize(wantedDims.width, wantedDims.height);
          }
          var frameTextureRef = sourceRenderer._debugGetFrameTextureRef();
          if (!frameTextureRef || !frameTextureRef.view) {
            surfaceSystem._runtime_texture_ready = !!part.surfaceExternalView;
            partMesh._surfaceTextureReady = !!part.surfaceExternalView;
            this._ensurePartBindGroup(part);
            continue;
          }
          if (screenReflectivity > 0.0 && (!(Number(frameTextureRef.width || 0) > 0) || !(Number(frameTextureRef.height || 0) > 0))) {
            failFast('reflective screen surface "' + surfaceLabel + '" frame_ref "' + sourceFrameId + '" has invalid texture dimensions');
          }
          surfaceSystem._runtime_texture_ready = true;
          surfaceSystem._renderFlipU = frameTextureRef.flipU === true;
          surfaceSystem._renderFlipV = frameTextureRef.flipV === true;
          part.surfaceExternalView = frameTextureRef.view;
          part.surfaceColorView = null;
          part.surfaceW = Number(frameTextureRef.width || 0) || width;
          part.surfaceH = Number(frameTextureRef.height || 0) || height;
          partMesh._surfaceProjectorMatrix = null;
          partMesh._surfaceTextureReady = true;
          debugSurfaceBind(
            "frame-ref-bind",
            partMesh,
            "source=" + sourceFrameId +
            " dims=" + String(part.surfaceW) + "x" + String(part.surfaceH) +
            " flipU=" + String(!!frameTextureRef.flipU) +
            " flipV=" + String(!!frameTextureRef.flipV)
          );
          this._ensurePartBindGroup(part);
          continue;
        }
        if (surfaceKind === "screen") {
          surfaceSystem._runtime_texture_ready = true;
        }
        part.surfaceExternalView = null;
        var targetDims = this._surfaceTargetDimsForPart(part, width, height);
        var surfaceCamera = surfaceSystem.camera && typeof surfaceSystem.camera === "object"
          ? surfaceSystem.camera
          : (sceneMesh.camera || null);
        var renderCamera = this._resolveScreenRenderCamera(
          part,
          sceneMesh,
          surfaceCamera,
          t,
          Math.max(1e-4, targetDims.width / Math.max(1, targetDims.height))
        );
        if (!renderCamera) {
          surfaceSystem._runtime_texture_ready = false;
          part.surfaceExternalView = null;
          partMesh._surfaceTextureReady = false;
          partMesh._surfaceProjectorMatrix = null;
          surfaceSystem._projective_texture = false;
          this._ensurePartBindGroup(part);
          continue;
        }
        this._ensureSurfaceTarget(part, targetDims.width, targetDims.height);
        partMesh._surfaceTextureReady = true;
        partMesh._surfaceProjectorMatrix = Array.isArray(renderCamera._mirrorViewProjection)
          ? renderCamera._mirrorViewProjection
          : null;
        surfaceSystem._projective_texture = !!partMesh._surfaceProjectorMatrix;
        var surfaceClear = this._sceneBackgroundClear(sceneMesh);
        this._encodeScenePartsColorPass(
          enc,
          sceneMesh,
          t,
          part.surfaceW,
          part.surfaceH,
          part.surfaceMsaaTex.createView(),
          part.surfaceColorView,
          part.surfaceDepthTex.createView(),
          surfaceClear,
          renderCamera,
          part.objectId,
          true,
          {
            reflectionClip: renderCamera && renderCamera._mirrorRenderClip ? renderCamera._mirrorRenderClip : null,
            surfaceDependencyIndex: i
          }
        );
        this._lastSurfacePassCount += 1;
        this._ensurePartBindGroup(part);
      }
    },

    _debugAnalyzeSurfaceTextures: async function (threshold) {
      if (!this._device || !this._parts || !this._parts.length) { return []; }
      var limit = Math.max(0, Math.min(255, Number(threshold == null ? 32 : threshold) || 32));
      var out = [];
      for (var i = 0; i < this._parts.length; i += 1) {
        var part = this._parts[i];
        var partMesh = part && part.mesh;
        if (!part || !part.surfaceColorTex || !part.surfaceW || !part.surfaceH || !partMesh) { continue; }
        var bytesPerPixel = 4;
        var unpaddedBytesPerRow = part.surfaceW * bytesPerPixel;
        var bytesPerRow = Math.ceil(unpaddedBytesPerRow / 256) * 256;
        var byteLength = bytesPerRow * part.surfaceH;
        var readBuf = this._device.createBuffer({
          size: byteLength,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        });
        var enc = this._device.createCommandEncoder();
        enc.copyTextureToBuffer(
          { texture: part.surfaceColorTex },
          { buffer: readBuf, bytesPerRow: bytesPerRow, rowsPerImage: part.surfaceH },
          { width: part.surfaceW, height: part.surfaceH, depthOrArrayLayers: 1 }
        );
        this._device.queue.submit([enc.finish()]);
        await readBuf.mapAsync(GPUMapMode.READ);
        var mapped = new Uint8Array(readBuf.getMappedRange());
        var minX = part.surfaceW;
        var minY = part.surfaceH;
        var maxX = -1;
        var maxY = -1;
        for (var y = 0; y < part.surfaceH; y += 1) {
          var rowOffset = y * bytesPerRow;
          for (var x = 0; x < part.surfaceW; x += 1) {
            var px = rowOffset + (x * bytesPerPixel);
            var r = mapped[px];
            var g = mapped[px + 1];
            var b = mapped[px + 2];
            if (Math.max(r, g, b) <= limit) { continue; }
            if (x < minX) { minX = x; }
            if (x > maxX) { maxX = x; }
            if (y < minY) { minY = y; }
            if (y > maxY) { maxY = y; }
          }
        }
        readBuf.unmap();
        readBuf.destroy();
        out.push({
          meshId: String(partMesh.id || ""),
          surfaceKind: String(partMesh.surface_system && partMesh.surface_system.kind || ""),
          width: part.surfaceW,
          height: part.surfaceH,
          threshold: limit,
          bbox: maxX >= minX && maxY >= minY ? [minX, minY, maxX, maxY] : null
        });
      }
      return out;
    },

    _debugReadSurfaceTexture: async function (meshId) {
      if (!this._device || !this._parts || !this._parts.length) { return null; }
      var wantedMeshId = String(meshId == null ? "" : meshId);
      var selectedPart = null;
      for (var i = 0; i < this._parts.length; i += 1) {
        var candidate = this._parts[i];
        var candidateMesh = candidate && candidate.mesh;
        if (!candidate || !candidate.surfaceColorTex || !candidate.surfaceW || !candidate.surfaceH || !candidateMesh) { continue; }
        if (wantedMeshId && String(candidateMesh.id || "") !== wantedMeshId && String(candidateMesh.mesh_id || "") !== wantedMeshId) {
          continue;
        }
        selectedPart = candidate;
        break;
      }
      if (!selectedPart) { return null; }
      var bytesPerPixel = 4;
      var width = selectedPart.surfaceW;
      var height = selectedPart.surfaceH;
      var unpaddedBytesPerRow = width * bytesPerPixel;
      var bytesPerRow = Math.ceil(unpaddedBytesPerRow / 256) * 256;
      var byteLength = bytesPerRow * height;
      var readBuf = this._device.createBuffer({
        size: byteLength,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      var enc = this._device.createCommandEncoder();
      enc.copyTextureToBuffer(
        { texture: selectedPart.surfaceColorTex },
        { buffer: readBuf, bytesPerRow: bytesPerRow, rowsPerImage: height },
        { width: width, height: height, depthOrArrayLayers: 1 }
      );
      this._device.queue.submit([enc.finish()]);
      await readBuf.mapAsync(GPUMapMode.READ);
      var mapped = new Uint8Array(readBuf.getMappedRange());
      var packed = new Uint8ClampedArray(width * height * bytesPerPixel);
      var sourceFormat = String(this._format || "").toLowerCase();
      var swapBgra = sourceFormat.indexOf("bgra") === 0;
      for (var y = 0; y < height; y += 1) {
        var srcRow = y * bytesPerRow;
        var dstRow = y * unpaddedBytesPerRow;
        if (!swapBgra) {
          packed.set(mapped.subarray(srcRow, srcRow + unpaddedBytesPerRow), dstRow);
          continue;
        }
        for (var x = 0; x < width; x += 1) {
          var src = srcRow + (x * bytesPerPixel);
          var dst = dstRow + (x * bytesPerPixel);
          packed[dst] = mapped[src + 2];
          packed[dst + 1] = mapped[src + 1];
          packed[dst + 2] = mapped[src];
          packed[dst + 3] = mapped[src + 3];
        }
      }
      readBuf.unmap();
      readBuf.destroy();
      return {
        meshId: String(selectedPart.mesh && selectedPart.mesh.id || ""),
        width: width,
        height: height,
        pixels: packed,
        flipU: !!(selectedPart.mesh && selectedPart.mesh.surface_system && selectedPart.mesh.surface_system._renderFlipU),
        flipV: !!(selectedPart.mesh && selectedPart.mesh.surface_system && selectedPart.mesh.surface_system._renderFlipV),
        format: String(this._format || "")
      };
    },

    _debugReadFrameTexture: async function (options) {
      var signal=options && options.signal;
      if (signal && signal.aborted) throw signal.reason || new DOMException("Capture canceled","AbortError");
      if (!this._device) { return null; }
      var frameRef = this._debugGetFrameTextureRef();
      var presentation = this._captureFramePresentation || null;
      if (!frameRef || !frameRef.texture || !frameRef.width || !frameRef.height) { return null; }
      var bytesPerPixel = 4;
      var width = frameRef.width;
      var height = frameRef.height;
      var unpaddedBytesPerRow = width * bytesPerPixel;
      var bytesPerRow = Math.ceil(unpaddedBytesPerRow / 256) * 256;
      var byteLength = bytesPerRow * height;
      var readBuf = this._device.createBuffer({
        size: byteLength,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      function abortRead() { readBuf.destroy(); }
      try {
        if (signal) {signal.addEventListener("abort",abortRead,{once:true});if(signal.aborted)throw signal.reason;}
        var enc = this._device.createCommandEncoder();
        enc.copyTextureToBuffer(
          { texture: frameRef.texture },
          { buffer: readBuf, bytesPerRow: bytesPerRow, rowsPerImage: height },
          { width: width, height: height, depthOrArrayLayers: 1 }
        );
        this._device.queue.submit([enc.finish()]);
        await readBuf.mapAsync(GPUMapMode.READ);
        var mapped = new Uint8Array(readBuf.getMappedRange());
        var packed = new Uint8ClampedArray(width * height * bytesPerPixel);
        var sourceFormat = String(frameRef.format || this._format || "").toLowerCase();
        var swapBgra = sourceFormat.indexOf("bgra") === 0;
        for (var y = 0; y < height; y += 1) {
          var srcRow = y * bytesPerRow;
          var dstRow = y * unpaddedBytesPerRow;
          if (!swapBgra) {
            packed.set(mapped.subarray(srcRow, srcRow + unpaddedBytesPerRow), dstRow);
            continue;
          }
          for (var x = 0; x < width; x += 1) {
            var src = srcRow + (x * bytesPerPixel);
            var dst = dstRow + (x * bytesPerPixel);
            packed[dst] = mapped[src + 2];
            packed[dst + 1] = mapped[src + 1];
            packed[dst + 2] = mapped[src];
            packed[dst + 3] = mapped[src + 3];
          }
        }
        return {
          width: width,
          height: height,
          pixels: packed,
          presentation: presentation,
          flipU: !!frameRef.flipU,
          flipV: !!frameRef.flipV,
          format: String(frameRef.format || this._format || "")
        };
      } finally {
        if (signal) signal.removeEventListener("abort",abortRead);
        try { readBuf.unmap(); } finally { readBuf.destroy(); }
      }
    },

    _debugGetSurfaceTextureRef: function (meshId) {
      if (!this._parts || !this._parts.length) { return null; }
      var wantedMeshId = String(meshId == null ? "" : meshId);
      for (var i = 0; i < this._parts.length; i += 1) {
        var candidate = this._parts[i];
        var candidateMesh = candidate && candidate.mesh;
        if (!candidate || !candidate.surfaceColorTex || !candidate.surfaceColorView || !candidate.surfaceW || !candidate.surfaceH || !candidateMesh) {
          continue;
        }
        if (wantedMeshId && String(candidateMesh.id || "") !== wantedMeshId && String(candidateMesh.mesh_id || "") !== wantedMeshId) {
          continue;
        }
        return {
          meshId: String(candidateMesh.id || ""),
          width: candidate.surfaceW,
          height: candidate.surfaceH,
          texture: candidate.surfaceColorTex,
          view: candidate.surfaceColorView,
          flipU: !!(candidateMesh.surface_system && candidateMesh.surface_system._renderFlipU),
          flipV: !!(candidateMesh.surface_system && candidateMesh.surface_system._renderFlipV),
          format: String(this._format || "")
        };
      }
      return null;
    },

    _debugGetFrameTextureRef: function () {
      if (!this._frameColorTex || !this._frameColorView || !this._frameColorW || !this._frameColorH) {
        return null;
      }
      var sourceView = this._displayViewForCurrentFrame(this._lastMesh || null);
      var useSceneView = !!(sourceView && sourceView === this._frameSceneColorView);
      return {
        width: useSceneView ? (this._frameSceneColorW || this._frameColorW) : this._frameColorW,
        height: useSceneView ? (this._frameSceneColorH || this._frameColorH) : this._frameColorH,
        texture: useSceneView ? (this._frameSceneColorTex || this._frameColorTex) : this._frameColorTex,
        view: sourceView || this._frameColorView,
        projector: Array.isArray(this._lastFrameViewProj) ? this._lastFrameViewProj.slice() : null,
        flipU: this._lastFrameFlipU === true,
        flipV: this._lastFrameFlipV === true,
        format: String(this._format || "")
      };
    },

    _debugReadRigidPolygonBodies: async function () {
      var parts = Array.isArray(this._parts) ? this._parts : [];
      for (var i = 0; i < parts.length; i += 1) {
        var runtime = parts[i] && parts[i].physicsRuntime;
        if (runtime && typeof runtime.readBodies === "function") {
          return await runtime.readBodies();
        }
      }
      return null;
    },

    _createPartPhysicsRuntime: function (mesh) {
      var spec = mesh && mesh.physics_gpu && typeof mesh.physics_gpu === "object"
        ? mesh.physics_gpu
        : (mesh && mesh.physics && typeof mesh.physics === "object" ? mesh.physics : null);
      if (!spec) { return null; }
      var kind = String(spec.kind || spec.collider_kind || "").toLowerCase().trim();
      var api = global.VfGpuRuntime;
      if (kind === "rigid_polygons_2d" || kind === "polygon_2d" || kind === "rigid_circles_2d") {
        if (!api || typeof api.createRigidPolygonPhysicsRuntime !== "function") {
          failFast("physics_gpu rigid_polygons_2d requires vf-gpu-runtime.js");
        }
        return api.createRigidPolygonPhysicsRuntime({
          device: this._device,
          collisionShape: kind === "rigid_circles_2d" ? "circle" : "polygon",
          bodyCount: Number(spec.body_count || 0) || 0,
          triangleCount: Number(spec.triangle_count || 0) || 0,
          renderVertexCount: Number(spec.render_vertex_count || 0) || 0,
          bodies: spec.bodies || spec.initial_bodies || [],
          initialBodies: spec.initial_bodies || spec.bodies || [],
          collisionTriangles: spec.collision_triangles || [],
          renderSource: spec.render_source || [],
          wgsl: spec.wgsl || spec.shader || "",
          width: Number(spec.width || spec.world_width || 1.0) || 1.0,
          height: Number(spec.height || spec.world_height || 1.0) || 1.0,
          worldWidth: Number(spec.width || spec.world_width || 1.0) || 1.0,
          worldHeight: Number(spec.height || spec.world_height || 1.0) || 1.0,
          gravity: Array.isArray(spec.gravity) ? spec.gravity : [0.0, -9.81],
          solverIterations: Number(spec.solver_iterations || 8),
          positionCorrection: Number(spec.position_correction == null ? 0.35 : spec.position_correction),
          penetrationSlop: Number(spec.penetration_slop == null ? 0.002 : spec.penetration_slop),
          linearAngularDamping: Number(spec.linear_angular_damping == null ? 0.025 : spec.linear_angular_damping),
          tangentialRestitution: Number(spec.tangential_restitution == null ? 0.0 : spec.tangential_restitution),
          sleepLinearThreshold: Number(spec.sleep_linear_threshold == null ? 0.1 : spec.sleep_linear_threshold),
          sleepAngularThreshold: Number(spec.sleep_angular_threshold == null ? 0.3 : spec.sleep_angular_threshold),
          sleepDelay: Number(spec.sleep_delay == null ? 0.5 : spec.sleep_delay)
        });
      }
      var particleCount = Number(spec.particle_count || mesh.instance_count || 0) || 0;
      if (particleCount <= 0) {
        failFast("physics_gpu " + kind + " requires particle_count");
      }
      if (kind === "hard_sphere_3d" || kind === "sphere_3d") {
        if (!api || typeof api.createHardSpherePhysicsRuntime !== "function") {
          failFast("physics_gpu hard_sphere_3d requires vf-gpu-runtime.js");
        }
        return api.createHardSpherePhysicsRuntime({
          device: this._device,
          particleCount: particleCount,
          particles: spec.particles || spec.initial_particles || [],
          initialParticles: spec.initial_particles || spec.particles || [],
          wgsl: spec.wgsl || spec.shader || "",
          workgroupSize: Number(spec.workgroup_size || 128) || 128,
          width: Number(spec.width || spec.world_width || 1.0) || 1.0,
          depth: Number(spec.depth || spec.world_depth || 1.0) || 1.0,
          height: Number(spec.height || spec.world_height || 1.0) || 1.0,
          worldWidth: Number(spec.width || spec.world_width || 1.0) || 1.0,
          worldDepth: Number(spec.depth || spec.world_depth || 1.0) || 1.0,
          worldHeight: Number(spec.height || spec.world_height || 1.0) || 1.0,
          gravity: Array.isArray(spec.gravity) ? spec.gravity : [0.0, 0.0, -9.81],
          restitution: Number(spec.restitution == null ? 1.0 : spec.restitution),
          contactBandRatio: Number(spec.contact_band_ratio == null ? 0.04 : spec.contact_band_ratio),
          maxRadius: Number(spec.max_radius || 0.0125),
          cellSize: Number(spec.cell_size || 0.0),
          maxParticlesPerCell: Number(spec.max_particles_per_cell || 96),
          solverIterations: Number(spec.solver_iterations || 4),
          collisionMatrix: spec.collision_matrix
        });
      }
      if (kind !== "hard_disc_2d" && kind !== "disc_2d") { return null; }
      if (!api || typeof api.createHardDiscPhysicsRuntime !== "function") {
        failFast("physics_gpu hard_disc_2d requires vf-gpu-runtime.js");
      }
      return api.createHardDiscPhysicsRuntime({
        device: this._device,
        particleCount: particleCount,
        particles: spec.particles || spec.initial_particles || [],
        initialParticles: spec.initial_particles || spec.particles || [],
        wgsl: spec.wgsl || spec.shader || "",
        workgroupSize: Number(spec.workgroup_size || 128) || 128,
        width: Number(spec.width || spec.world_width || 1.0) || 1.0,
        height: Number(spec.height || spec.world_height || 1.0) || 1.0,
        worldWidth: Number(spec.width || spec.world_width || 1.0) || 1.0,
        worldHeight: Number(spec.height || spec.world_height || 1.0) || 1.0,
        gravity: Array.isArray(spec.gravity) ? spec.gravity : [0.0, 0.0],
        restitution: Number(spec.restitution == null ? 1.0 : spec.restitution),
        contactBandRatio: Number(spec.contact_band_ratio == null ? 0.05 : spec.contact_band_ratio),
        maxRadius: Number(spec.max_radius || 0.0125),
        cellSize: Number(spec.cell_size || 0.0),
        maxParticlesPerCell: Number(spec.max_particles_per_cell || 64),
        solverIterations: Number(spec.solver_iterations || 3),
        collisionMatrix: spec.collision_matrix
      });
    },

    _stepScenePhysics: function (enc, sceneMesh, t) {
      if (!this._parts || !this._parts.length || !enc) { return 0; }
      var stepped = 0;
      var now = Number(t || 0.0);
      var captureFixedDt = Number(global.__vfCaptureFixedPhysicsDt || 0.0) || 0.0;
      if (captureFixedDt > 0.0 && global.__vfCapturePhysicsStepRequested !== true) {
        return 0;
      }
      for (var i = 0; i < this._parts.length; i += 1) {
        var part = this._parts[i];
        if (!part || !part.physicsRuntime || typeof part.physicsRuntime.step !== "function") { continue; }
        var spec = part.mesh && part.mesh.physics_gpu && typeof part.mesh.physics_gpu === "object"
          ? part.mesh.physics_gpu
          : (part.mesh && part.mesh.physics && typeof part.mesh.physics === "object" ? part.mesh.physics : {});
        var fixedDt = Number(captureFixedDt || spec.fixed_dt || 0.0) || 0.0;
        var elapsed = part.physicsLastTimeMs == null
          ? (Number(spec.initial_dt || (1000.0 / 60.0)) * 0.001)
          : Math.max(0.0, (now - part.physicsLastTimeMs) * 0.001);
        part.physicsLastTimeMs = now;
        if (fixedDt > 0.0) {
          var captureStepDt = Math.max(1.0 / 240.0, Number(spec.step_dt || (1.0 / 120.0)) || (1.0 / 120.0));
          var captureMaxSubsteps = Math.max(1, Number(spec.max_substeps || 8) | 0);
          var captureSubsteps = Math.min(
            captureMaxSubsteps,
            Math.max(1, Math.ceil((fixedDt / captureStepDt) - 1.0e-6))
          );
          var captureSubstepDt = fixedDt / captureSubsteps;
          for (var captureStep = 0; captureStep < captureSubsteps; captureStep += 1) {
            part.physicsRuntime.step(enc, captureSubstepDt);
            stepped += 1;
          }
          continue;
        }
        var stepDt = Math.max(1.0 / 240.0, Number(spec.step_dt || (1.0 / 120.0)) || (1.0 / 120.0));
        var maxSubsteps = Math.max(1, Number(spec.max_substeps || 8) | 0);
        var maxAccum = Math.max(stepDt, Number(spec.max_accumulated_dt || 0.25) || 0.25);
        part.physicsAccumulatedDt = Math.min(maxAccum, Math.max(0.0, Number(part.physicsAccumulatedDt || 0.0) + elapsed));
        var localSteps = 0;
        while (part.physicsAccumulatedDt + 1.0e-9 >= stepDt && localSteps < maxSubsteps) {
          part.physicsRuntime.step(enc, stepDt);
          part.physicsAccumulatedDt -= stepDt;
          stepped += 1;
          localSteps += 1;
        }
      }
      if (captureFixedDt > 0.0) {
        global.__vfCapturePhysicsStepRequested = false;
      }
      return stepped;
    },

    _createScenePart: function (mesh, index) {
      var dev = this._device;
      var sg2 = sharedWgpu;
      var physicsRuntime = this._createPartPhysicsRuntime(mesh);
      var vb = null;
      if (physicsRuntime && physicsRuntime.renderVertexBuffer) {
        vb = physicsRuntime.renderVertexBuffer;
      } else {
        vb = dev.createBuffer({ size: mesh.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        dev.queue.writeBuffer(vb, 0, mesh.vertices);
      }
      var ib = dev.createBuffer({ size: mesh.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(ib, 0, mesh.indices);
      var instanceBuf = null;
      if (physicsRuntime && physicsRuntime.renderInstanceBuffer) {
        instanceBuf = physicsRuntime.renderInstanceBuffer;
      } else if (mesh.pixelCloud) {
        instanceBuf = dev.createBuffer({size:mesh.instance_count*32,
          usage:GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
      } else if (mesh.instances && mesh.instances.byteLength > 0) {
        instanceBuf = dev.createBuffer({
          size: mesh.instances.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST |
            (mesh.instance_kind === "point-impostor" && (mesh.instance_count >= 128 || mesh.pixelCloud) ? GPUBufferUsage.STORAGE : 0),
        });
        dev.queue.writeBuffer(instanceBuf, 0, mesh.instances);
      }
      var uniformBuf = dev.createBuffer({
        size: UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var shadowUniformBuf0 = dev.createBuffer({
        size: SHADOW_UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var shadowUniformBuf1 = dev.createBuffer({
        size: SHADOW_UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var shadowUniformBuf2 = dev.createBuffer({
        size: SHADOW_UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var shadowUniformBuf3 = dev.createBuffer({
        size: SHADOW_UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var pickUb = dev.createBuffer({
        size: PICK_UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      var pickBg = dev.createBindGroup({
        layout: sg2.pickBindLayout,
        entries: [{ binding: 0, resource: { buffer: pickUb } }],
      });
      return {
        mesh: mesh,
        vb: vb,
        ib: ib,
        instanceBuf: instanceBuf,
        physicsRuntime: physicsRuntime,
        physicsLastTimeMs: null,
        physicsAccumulatedDt: 0.0,
        instanceCount: Number(mesh.instance_count || 0),
        instanceKind: mesh.instance_kind || null,
        staticIndices: mesh.static_indices === true,
        staticVertices: mesh.static_vertices === true,
        staticInstances: mesh.static_instances === true,
        ibCount: mesh.indices.length,
        topology: mesh.topology || "triangle-list",
        uniformBuf: uniformBuf,
        shadowUniformBuf: shadowUniformBuf0,
        shadowUniformBuf0: shadowUniformBuf0,
        shadowUniformBuf1: shadowUniformBuf1,
        shadowUniformBuf2: shadowUniformBuf2,
        shadowUniformBuf3: shadowUniformBuf3,
        bindGroup: null,
        pickUb: pickUb,
        pickBg: pickBg,
        objectId: Number(mesh.object_id || (index + 1)) || (index + 1),
        depthOrder: index
      };
    },

    _canReuseScenePart: function (part, mesh, index) {
      if (!part || !mesh) { return false; }
      if (!part.vb || !part.ib || !part.uniformBuf || !part.shadowUniformBuf0 || !part.shadowUniformBuf1 || !part.shadowUniformBuf2 || !part.shadowUniformBuf3 || !part.pickUb || !part.pickBg || !part.bindGroup) { return false; }
      if ((part.topology || "triangle-list") !== (mesh.topology || "triangle-list")) { return false; }
      if ((part.instanceKind || null) !== (mesh.instance_kind || null)) { return false; }
      if (!!part.physicsRuntime !== !!((mesh.physics_gpu && typeof mesh.physics_gpu === "object") || (mesh.physics && typeof mesh.physics === "object"))) { return false; }
      if (Number(part.objectId || 0) !== (Number(mesh.object_id || (index + 1)) || (index + 1))) { return false; }
      if (!part.mesh) { return false; }
      if (!part.mesh.vertices || !part.mesh.indices || !mesh.vertices || !mesh.indices) { return false; }
      // Indexed geometry can grow or shrink without rebuilding pipelines,
      // shadow uniforms and bind groups. Draws use the current index count.
      if (part.physicsRuntime || mesh.instance_kind) {
        if (part.mesh.vertices.byteLength !== mesh.vertices.byteLength ||
            part.mesh.indices.byteLength !== mesh.indices.byteLength) return false;
      }
      if (part.mesh.pixelCloud !== mesh.pixelCloud || (mesh.pixelCloud && part.instanceCount !== mesh.instance_count)) return false;
      if (!!part.mesh.instances !== !!mesh.instances) { return false; }
      if (part.mesh.instances && mesh.instances && part.mesh.instances.byteLength !== mesh.instances.byteLength) { return false; }
      return true;
    },

    _uploadSceneParts: function (scene) {
      if (!scene || !Array.isArray(scene.parts) || !this._device) { return; }
      if (!scene.parts.length && !this._volumeParts?.length) {
        failFast("scene parts upload received zero parts");
      }
      this._scenePartSpecsForLightResolution = scene.parts.slice();
      // Geometry replacement (including same vertex counts) invalidates shadow
      // fits and contact packets. Camera-only frames retain the normal cache.
      this._shadowLightCaches = {slot0:null,slot1:null,slot2:null,slot3:null};
      var dev = this._device;
      var previousParts = Array.isArray(this._parts) ? this._parts : [];
      var nextParts = new Array(scene.parts.length);
      for (var i = 0; i < scene.parts.length; i++) {
        var mesh = scene.parts[i];
        if (!mesh) { continue; }
        var existing = previousParts[i];
        if (this._canReuseScenePart(existing, mesh, i)) {
          existing.depthOrder = i;
          if (!mesh.instance_kind) {
            if (!existing.physicsRuntime) {
              for (const [key,bytes] of [["vb",mesh.vertices.byteLength],["ib",mesh.indices.byteLength]]) {
                const previous=existing[key];
                if (bytes<=previous.size) continue;
                const size=Math.max(bytes,Math.min(dev.limits.maxBufferSize,Math.ceil(previous.size*1.5/4)*4));
                existing[key]=dev.createBuffer({size,usage:previous.usage});
                previous.destroy();
              }
            }
            if (!existing.staticVertices || existing.mesh.vertices !== mesh.vertices) {
              dev.queue.writeBuffer(existing.vb, 0, mesh.vertices);
            }
            if (!existing.staticIndices || existing.mesh.indices !== mesh.indices) {
              dev.queue.writeBuffer(existing.ib, 0, mesh.indices);
            }
          }
          if (mesh.instances && existing.instanceBuf && (!existing.staticInstances || existing.mesh.instances !== mesh.instances) && !existing.physicsRuntime &&
              !(existing.tracers && existing.tracerPlan.layerId === mesh.tracerSource)) {
            dev.queue.writeBuffer(existing.instanceBuf, 0, mesh.instances);
          }
          existing.mesh = mesh;
          existing.ibCount = mesh.indices.length;
          existing.instanceCount = Number(mesh.instance_count || 0);
          existing.instanceKind = mesh.instance_kind || null;
          existing.staticIndices = mesh.static_indices === true;
          existing.staticVertices = mesh.static_vertices === true;
          existing.staticInstances = mesh.static_instances === true;
          existing.topology = mesh.topology || "triangle-list";
          existing.objectId = Number(mesh.object_id || (i + 1)) || (i + 1);
          nextParts[i] = existing;
          previousParts[i] = null;
          continue;
        }
        if (existing) {
          this._destroyPart(existing);
          previousParts[i] = null;
        }
        nextParts[i] = this._createScenePart(mesh, i);
        this._ensurePartBindGroup(nextParts[i]);
      }
      for (var j = 0; j < previousParts.length; j++) {
        if (previousParts[j]) {
          this._destroyPart(previousParts[j]);
        }
      }
      this._parts = nextParts.filter(function (part) { return !!part; });
    },

    _uploadMesh: function (mesh) {
      if (!mesh || !this._device) { return; }
      if (mesh.parts && Array.isArray(mesh.parts)) {
        if (this._vb) { try { this._vb.destroy(); } catch(_){} this._vb = null; }
        if (this._ib) { try { this._ib.destroy(); } catch(_){} this._ib = null; }
        this._ibCount = 0;
        this._topology = "triangle-list";
        this._uploadSceneParts(mesh);
        return;
      }
      this._scenePartSpecsForLightResolution = null;
      var dev = this._device;
      this._destroyParts();
      // Queue writes are ordered after the previous draw. Keep the two
      // allocations for streamed meshes until the required capacity grows.
      if (!this._vb || this._vb.size < mesh.vertices.byteLength) {
        this._vb?.destroy();
        this._vb = dev.createBuffer({size:mesh.vertices.byteLength, usage:GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
      }
      if (!this._ib || this._ib.size < mesh.indices.byteLength) {
        this._ib?.destroy();
        this._ib = dev.createBuffer({size:mesh.indices.byteLength, usage:GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST});
      }
      dev.queue.writeBuffer(this._vb, 0, mesh.vertices);
      dev.queue.writeBuffer(this._ib, 0, mesh.indices);
      this._ibCount  = mesh.indices.length;
      this._topology = mesh.topology || "triangle-list";
    },

    _renderContent: function (t, options) {
      if (!this._device) { return; }
      // Use the existing shared queue drain before uploads or another draw.
      // Pending GPU work owns its staging buffers and presented snapshot.
      if (isGpuWorkPending(this)) {
        queueRendererForGpuDrain(this);
        return;
      }
      options = options && typeof options === "object" ? options : {};
      var perfSample = Object.create(null);
      var perfTotalStart = perfNowMs();
      var perfStageStart = perfTotalStart;
      this._quadColorFrame = (this._quadColorFrame ?? 0) + 1;
      var mesh = this._getMesh(t * 0.001);
      perfSample.get_mesh = perfNowMs() - perfStageStart;
      if (!mesh) { return; }
      if (!this._prepareVolumeParts(mesh.volumes)) return;
      // Only small view metadata is copied, never geometry/packet buffers.
      var presentation = {
        camera: mesh.camera ? JSON.parse(JSON.stringify(mesh.camera)) : null,
        view: mesh.__vfFrameView ? JSON.parse(JSON.stringify(mesh.__vfFrameView)) : null
      };
      maybeLogMirrorCamera(this, mesh);
      var meshRevision = Number(mesh.__revision ?? (this._renderOnDemand && mesh.quad_indices?.length ? 0 : undefined));
      if (mesh !== this._lastMesh || meshRevision !== this._lastMeshRevision) {
        perfStageStart = perfNowMs();
        this._lastMesh = mesh;
        this._lastMeshRevision = meshRevision;
        this._uploadMesh(mesh);
        perfSample.upload = perfNowMs() - perfStageStart;
      } else {
        perfSample.upload = 0.0;
      }
      if (mesh.parts && Array.isArray(mesh.parts)) {
        if ((!this._parts || !this._parts.length) && !this._volumeParts?.length) {
          failFast("shared scene renderer has zero uploaded parts");
        }
        var MmBatch = getMath();
        var wBatch = this._canvas.width;
        var hBatch = this._canvas.height;
        var aspBatch = wBatch / Math.max(1, hBatch);
        this._ensureDepth();
        this._ensureMsaaColor();
        this._ensureFrameColorTarget();
        this._ensureFrameSceneColorTarget();
        var shadowEncBatch = this._device.createCommandEncoder();
        perfStageStart = perfNowMs();
        perfSample.physics = this._stepScenePhysics(shadowEncBatch, mesh, t);
        perfSample.physics_ms = perfNowMs() - perfStageStart;
        perfStageStart = perfNowMs();
        var clusteredCameraBatch = this._clusteredCameraForBatchScene(mesh, t, aspBatch);
        var preparedShadows = this._prepareShadowMapsForScene(shadowEncBatch, mesh, t, wBatch, hBatch, clusteredCameraBatch);
        perfSample.shadow_prepare = perfNowMs() - perfStageStart;
        perfSample.shadow_cache_hit = Number(this._lastShadowCacheHit || 0.0);
        if (((preparedShadows[0] || preparedShadows[1] || preparedShadows[2] || preparedShadows[3]) && Number(this._lastShadowDrawCount || 0) > 0) || Number(perfSample.physics || 0) > 0) {
          perfStageStart = perfNowMs();
          this._device.queue.submit([shadowEncBatch.finish()]);
          perfSample.shadow_submit = perfNowMs() - perfStageStart;
        } else {
          perfSample.shadow_submit = 0.0;
        }
        perfStageStart = perfNowMs();
        var encBatch = this._device.createCommandEncoder();
        var sceneClear = this._sceneBackgroundClear(mesh);
        var sceneSourceBackups = this._swapSelfReferencedScreensToPlain(this._frameId);
        if (sceneSourceBackups) {
          this._encodeScenePartsColorPass(
            encBatch,
            mesh,
            t,
            wBatch,
            hBatch,
            this._msaaView,
            this._frameSceneColorView,
            this._depthView,
            sceneClear,
            null,
            0,
            true
          );
          this._restoreScenePartsMeshes(sceneSourceBackups);
        }
        perfSample.scene_pass = perfNowMs() - perfStageStart;
        perfStageStart = perfNowMs();
        this._renderSurfacePasses(encBatch, mesh, t, wBatch, hBatch);
        const waterParts=this._parts.filter(({mesh:m})=>m?.transparent && m.visible!==false &&
          m.texture?.kind==="water" && m.texture.scale?.[1]>=.75);
        if(waterParts.length){
          this._ensureFrameSceneColorTarget();
          this._encodeScenePartsColorPass(encBatch,mesh,t,wBatch,hBatch,this._msaaView,
            this._frameSceneColorView,this._depthView,sceneClear,null,0,false,{includeVolumes:true,opaqueOnly:true});
          const view=this._resolveWaterBackground(encBatch,wBatch,hBatch);
          for(const part of waterParts){
            part.refractionView=view;
            this._ensurePartBindGroup(part);
          }
        }
        perfSample.surface_pass = perfNowMs() - perfStageStart;
        perfStageStart = perfNowMs();
        this._encodeScenePartsColorPass(
          encBatch,
          mesh,
          t,
          wBatch,
          hBatch,
          this._msaaView,
          this._frameColorView,
          this._depthView,
          sceneClear,
          null,
          0,
          false,
          {includeVolumes:!waterParts.length,transparentOnly:waterParts.length>0,plotGuides:this._preparePlotGuides(encBatch,presentation,wBatch,hBatch)}
        );
        perfSample.final_pass = perfNowMs() - perfStageStart;
        var sceneCam = mesh.camera || {};
        var frameCam = frameCameraMatrices(sceneCam, aspBatch, MmBatch);
        var scenePos = frameCam.pos;
        var sceneMvp = mesh.__vfPlotProjection || frameCam.mvp;
        this._lastFrameViewProj = Array.prototype.slice.call(sceneMvp);
        this._lastFrameFlipU = sceneCam && sceneCam._mirrorFlipU === true;
        this._lastFrameFlipV = sceneCam && sceneCam._mirrorFlipV === true;
        var sceneLights = resolveSceneLights(
          lightsForRenderer(mesh.lights || [], this._offscreenFrame === true),
          sceneMeshForLightResolution(mesh, this._parts, this._scenePartSpecsForLightResolution),
          t
        );
        this._lastActiveLightCount = Math.min(4, sceneLights.length);
        maybeLogResolvedLights(this, "flares", sceneLights);
        perfStageStart = perfNowMs();
        this._drawGpuLightFlares(encBatch, mesh, sceneMvp, scenePos, sceneLights, wBatch, hBatch, this._frameColorView);
        perfSample.flares = perfNowMs() - perfStageStart;

        var sgBatch = sharedWgpu;
        var pendingBatchPick = !!this._pendingPickPx;
        var fireBatchPickCallback = false;
        var pickPerfStart = perfNowMs();
        if (pendingBatchPick && sgBatch && sgBatch.pipePick && this._pickTex) {
          var pickPassBatch = encBatch.beginRenderPass({
            colorAttachments: [{
              view: this._pickTex.createView(),
              clearValue: [0, 0, 0, 0],
              loadOp: "clear",
              storeOp: "store",
            }],
            depthStencilAttachment: {
              view: this._pickDepthTex.createView(),
              depthClearValue: 1.0,
              depthLoadOp: "clear",
              depthStoreOp: "discard",
            },
          });
          for (var pickIndex = 0; pickIndex < this._parts.length; pickIndex++) {
            var pickPart = this._parts[pickIndex];
            var pickMesh = pickPart.mesh;
            if (!pickMesh || pickMesh.visible === false || pickMesh.pickable === false) { continue; }
            if (pickMesh.mode3d === false &&
                (pickPart.instanceKind === "line-impostor" || pickPart.instanceKind === "point-impostor")) {
              pickPassBatch.setPipeline(pickPart.instanceKind === "line-impostor"
                ? sgBatch.pipePickLineImpostor : sgBatch.pipePickPointImpostor);
              pickPassBatch.setBindGroup(0, pickPart.bindGroup);
              this._bindClusteredLightStorage(pickPassBatch);
              pickPassBatch.setVertexBuffer(0, pickPart.vb);
              pickPassBatch.setVertexBuffer(1, pickPart.instanceBuf);
              pickPassBatch.setIndexBuffer(pickPart.ib, "uint32");
              pickPassBatch.drawIndexed(pickPart.ibCount, pickPart.instanceCount);
              continue;
            }
            if (pickPart.topology !== "triangle-list") { continue; }
            if (pickMesh.visible === false) { continue; }
            if (pickMesh.pickable === false) { continue; }
            var camPick = pickMesh.camera || mesh.camera || {};
            var posPick = camPick.pos || [0, 0, 5];
            var targetPick = camPick.target || [0, 0, 0];
            var upPick = camPick.up || [0, 1, 0];
            var modelPick;
            modelPick = resolveAnimatedModelMatrix(
              pickMesh,
              t,
              pickMesh.center || [0, 0, 0],
              pickMesh.rotation || [0, 0, 0],
              pickMesh.scale || [1, 1, 1],
              MmBatch
            ) || (pickMesh._modelMatrix || MmBatch.mat4Identity());
            var mvpPick;
            if (pickMesh.mode3d === false) {
              mvpPick = pickMesh.__vfPlotProjection || MmBatch.mat4OrthoZ01(-1, 1, -1, 1, 0, 1);
            } else {
              var fovPick = camPick.fov !== undefined ? camPick.fov : 45;
              var projPick = MmBatch.mat4PerspectiveZ01(fovPick * Math.PI / 180, aspBatch, camPick?.zoom_near ?? 0.05, 500);
              var viewPick = mat4LookAt(posPick, targetPick, upPick);
              mvpPick = MmBatch.mat4Mul(projPick, viewPick);
            }
            var pickUbPart = this._buildPickUniform(mvpPick, modelPick, pickMesh);
            (new Uint32Array(pickUbPart.buffer))[32] = pickPart.objectId >>> 0;
            this._device.queue.writeBuffer(pickPart.pickUb, 0, pickUbPart);
            if (this._drawAnalyticQuadPick(pickPassBatch,pickMesh,pickPart,pickPart.bindGroup,pickPart.pickBg)) continue;
            pickPassBatch.setPipeline(sgBatch.pipePick);
            pickPassBatch.setBindGroup(0, pickPart.pickBg);
            pickPassBatch.setVertexBuffer(0, pickPart.vb);
            pickPassBatch.setIndexBuffer(pickPart.ib, "uint32");
            pickPassBatch.drawIndexed(pickPart.ibCount);
          }
          pickPassBatch.end();
          var ppxBatch = this._pendingPickPx;
          if (ppxBatch) {
            this._pendingPickPx = null;
            var oxBatch = Math.max(0, Math.min(this._pickW - 1, ppxBatch[0]));
            var oyBatch = Math.max(0, Math.min(this._pickH - 1, ppxBatch[1]));
            var sampleWBatch = Math.max(1, Math.min(this._pickW - oxBatch, ppxBatch[2] || 1));
            var sampleHBatch = Math.max(1, Math.min(this._pickH - oyBatch, ppxBatch[3] || 1));
            encBatch.copyTextureToBuffer(
              { texture: this._pickTex, origin: { x: oxBatch, y: oyBatch, z: 0 }, mipLevel: 0 },
              { buffer: this._pickReadBuf, offset: 0, bytesPerRow: 256, rowsPerImage: sampleHBatch },
              { width: sampleWBatch, height: sampleHBatch, depthOrArrayLayers: 1 }
            );
            fireBatchPickCallback = !!this._pickCallback;
          }
        } else if (pendingBatchPick) {
          wlog("warn", "dropping GPU pick request: pick pass is unavailable for scene parts");
          this._pendingPickPx = null;
          this._pickPending = false;
          this._pickCallback = null;
        }
        perfSample.pick = perfNowMs() - pickPerfStart;
        this._encodePlotCoordinate(encBatch,presentation,presentation.plotCoordinateQuery);
        this._blitFrameTargetToCanvas(encBatch, mesh);
        perfStageStart = perfNowMs();
        this._device.queue.submit([encBatch.finish()]);
        // The submitted depth texture is now ordered before the guide pass.
        // Overlap label work with the fence instead of starting it after it.
        if (presentation.view?.snapshot?.sampleGeneration)
          this._onPlotCanvasSubmitted?.(presentation);
        enqueueSubmittedCallback(this, function () { notifyLinkedTextureFrames(this); }.bind(this));
        markSubmittedGpuWork(this, presentation);
        perfSample.submit = perfNowMs() - perfStageStart;
        perfSample.total = perfNowMs() - perfTotalStart;
        this._renderEvidenceSequence += 1;
        var perfStats = ensurePerfStats(this);
        this._lastPerfSample = clonePerfSample(perfSample);
        publishPerfSample(this, perfSample);
        updatePhysicsProfile(this, perfSample);
        perfStats.frames += 1;
        var perfKeys = Object.keys(perfSample);
        for (var perfIndex = 0; perfIndex < perfKeys.length; perfIndex += 1) {
          recordPerfMetric(perfStats, perfKeys[perfIndex], perfSample[perfKeys[perfIndex]]);
        }
        this._lastPerfSummary = summarizePerfStats(perfStats);
        if (perfSample.total > 28 || perfStats.frames % 60 === 0) {
          var heavyStage = heaviestPerfStage(perfSample);
          lagDebugLog(
            this,
            "frame total_ms=" + perfSample.total.toFixed(1) +
              " heavy=" + String(heavyStage.name || "") + ":" + Number(heavyStage.ms || 0).toFixed(1) +
              " shadow_hit=" + String(perfSample.shadow_cache_hit || 0) +
              " parts=" + (this._parts ? this._parts.length : 0)
          );
        }
        maybeLogSlowFrame(this, perfSample);
        flushPerfStats(this);
        if (fireBatchPickCallback && this._pickCallback) { this._pickCallback(); }
        return;
      }
      if (!this._vb || !this._ib) { return; }

      var Mm    = getMath();
      var w     = this._canvas.width;
      var h     = this._canvas.height;
      var asp   = w / Math.max(1, h);

      // --- Camera ---
      var cam   = mesh.camera || {};
      var pos   = cam.pos    || [0, 0, 5];
      var target= cam.target || [0, 0, 0];
      var fov   = cam.fov    !== undefined ? cam.fov : 45;
      var up    = cam.up     || [0, 1, 0];

      var projMat, viewMat, mvp, modelMat;
      // Compute model matrix live from mesh data so rotation/center/scale
      // changes applied after init() are always reflected correctly.
      modelMat = resolveAnimatedModelMatrix(
        mesh,
        t,
        mesh.center || [0, 0, 0],
        mesh.rotation || [0, 0, 0],
        mesh.scale || [1, 1, 1],
        Mm
      ) || (mesh._modelMatrix || Mm.mat4Identity());

      if (mesh.mode3d === false) {
        // Authored 2D axes own the view; ordinary 3D cameras remain separate.
        if (mesh.__vfPlotProjection) {
          projMat = mesh.__vfPlotProjection;
        } else if (String(mesh.aspect || "").toLowerCase() === "equal") {
          if (asp >= 1.0) {
            projMat = Mm.mat4OrthoZ01(-asp, asp, -1, 1, 0, 1);
          } else {
            projMat = Mm.mat4OrthoZ01(-1, 1, -1 / Math.max(1e-6, asp), 1 / Math.max(1e-6, asp), 0, 1);
          }
        } else {
          projMat = Mm.mat4OrthoZ01(-1, 1, -1, 1, 0, 1);
        }
        mvp     = projMat;
      } else {
        var fovRad = fov * Math.PI / 180;
        if (cam && Array.isArray(cam.projection_matrix) && cam.projection_matrix.length === 16 && (cam._mirrorDebug || cameraProjectionMatrixMatchesRenderAspect(cam, asp))) {
          projMat = new Float32Array(cam.projection_matrix);
        } else if (String(cam && cam.projection || "").toLowerCase() === "orthographic") {
          var orthoScale = Math.max(1e-6, Number(cam.ortho_scale || 2.5) || 2.5);
          var halfWidth = orthoScale * asp * (Number(cam.ortho_x_factor) || 1);
          projMat = Mm.mat4OrthoZ01(-halfWidth, halfWidth, -orthoScale, orthoScale, 0.05, 500);
        } else {
          projMat  = Mm.mat4PerspectiveZ01(fovRad, asp, cam?.zoom_near ?? 0.05, 500);
        }
        viewMat = mat4LookAt(pos, target, up);
        mvp = Mm.mat4Mul(projMat, viewMat);
      }

      // --- Lights ---
      var rawLights = mesh.no_lighting === true ? [] : lightsForMesh((mesh.lights || []), this._offscreenFrame === true, mesh);
      const cachedPlotLight = this._staticPlotGuides && this._plotLightMesh === mesh &&
        this._plotLightRevision === meshRevision;
      var lightsNorm = cachedPlotLight ? this._plotLights :
        resolveSceneLights(rawLights,sceneMeshForLightResolution(mesh,this._parts,this._scenePartSpecsForLightResolution),t);
      if (this._staticPlotGuides && !cachedPlotLight) {
        this._plotLightMesh=mesh;
        this._plotLightRevision=meshRevision;
        this._plotLights=lightsNorm;
      }
      this._planClusteredLightsForFrame(this._clusteredLightsForScene(lightsNorm, mesh), clusteredCameraFromMatrices(
        viewMat,
        projMat,
        this._clusteredLightGrid || DEFAULT_CLUSTERED_LIGHT_GRID
      ));
      maybeLogResolvedLights(this, "main", lightsNorm);
      var lmName = mesh.light_model || (lightsNorm[0] && lightsNorm[0].model) || "blinn_phong";
      var lmInt  = LIGHT_MODELS[lmName] !== undefined ? LIGHT_MODELS[lmName] : 2;

      // --- Build + upload uniform ---
      var cameraForward = normalizeVec3(subVec3(target, pos), [0.0, 0.0, -1.0]);
      var ub = buildUniform(mvp, modelMat, pos, lightsNorm, lmInt, resolveAlphaMul(mesh), mesh, cameraForward);
      this._device.queue.writeBuffer(this._uniformBuf, 0, ub);
      // --- Draw ---
      this._ensureDepth();
      this._ensureMsaaColor();
      this._ensureFrameColorTarget();
      var enc  = this._device.createCommandEncoder();
      var singleClear = this._sceneBackgroundClear(mesh);
      const plotGuides=this._preparePlotGuides(enc,presentation,w,h);
      // Static plotted surfaces have no linked screen source. Resolve their
      // multisampled scene directly into the canvas and retain its exact GPU
      // pixels for the ordinary capture path.
      const direct=plotGuides && this._renderOnDemand && !mesh.surface_system &&
        !this._offscreenFrame && !mesh.texture_frame_id;
      const canvasTarget=direct ? this._ctx.getCurrentTexture() : null;
      const colorTarget=canvasTarget ? canvasTarget.createView() : this._frameColorView;
      var pass = enc.beginRenderPass({
        colorAttachments: [{
          view:       this._msaaView,
          resolveTarget: colorTarget,
          clearValue: singleClear,
          loadOp:  "clear",
          storeOp: "store",
        }],
        depthStencilAttachment: {
          view:            this._depthView,
          depthClearValue: 1,
          depthLoadOp:     "clear",
          depthStoreOp:    "store",
        },
      });
      var blendMode = String(mesh.blend_mode || "");
      var isMultiply = this._topology === "triangle-list" && blendMode === "multiply";
      var isAdditive = this._topology === "triangle-list" && blendMode === "additive";
      var isTransparent = !!mesh.transparent && this._topology === "triangle-list" && !isMultiply && !isAdditive;
      var useTransparentDepth = isTransparent && !!mesh.depth_write;
      var useBackfaceCull = this._topology === "triangle-list" && mesh.no_cull !== true;
      var pipe = this._topology === "line-list"
        ? this._pipeLine
        : (
            isAdditive && this._pipeTriAdditive ? this._pipeTriAdditive :
            isMultiply && this._pipeTriMultiply ? this._pipeTriMultiply :
            useTransparentDepth && this._pipeTriAlphaDepth ? this._pipeTriAlphaDepth :
            (isTransparent
              ? (useBackfaceCull && this._pipeTriAlphaCull ? this._pipeTriAlphaCull : this._pipeTriAlpha)
              : (useBackfaceCull && this._pipeTriCull ? this._pipeTriCull : this._pipeTri))
          );
      if (!this._drawAnalyticQuad(pass,mesh,this,this._bindGroup,mvp,modelMat)) {
        pass.setPipeline(pipe);
        pass.setBindGroup(0, this._bindGroup);
        this._bindClusteredLightStorage(pass);
        pass.setVertexBuffer(0, this._vb);
        pass.setIndexBuffer(this._ib, "uint32");
        drawFaces(pass,mesh,this._ibCount,1);
      }
      this._drawPlotGuides(pass,plotGuides);
      pass.end();

      this._drawGpuLightFlares(enc, mesh, mvp, pos, lightsNorm, w, h, colorTarget);

      // ── Picking pass (triangle-list only, skips wireframe) ────────────────
      var sg2 = sharedWgpu;
        var pendingSinglePick = !!this._pendingPickPx;
        var fireSinglePickCallback = false;
      if (pendingSinglePick && sg2 && sg2.pipePick && this._pickTex && this._topology === "triangle-list") {
        // Ensure picking UB + BG exist
        if (!this._pickUb) {
          this._pickUb = this._device.createBuffer({
            size: PICK_UB_SIZE,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          });
          this._pickBG = this._device.createBindGroup({
            layout: sg2.pickBindLayout,
            entries: [{ binding: 0, resource: { buffer: this._pickUb } }],
          });
        }
        var pickUb = this._buildPickUniform(mvp, modelMat, mesh);
        this._device.queue.writeBuffer(this._pickUb, 0, pickUb);

        var pickPass = enc.beginRenderPass({
          colorAttachments: [{
            view:       this._pickTex.createView(),
            clearValue: [0, 0, 0, 0],
            loadOp:  "clear",
            storeOp: "store",
          }],
          depthStencilAttachment: {
            view:              this._pickDepthTex.createView(),
            depthClearValue:   1.0,
            depthLoadOp:       "clear",
            depthStoreOp:      "discard",
          },
        });
        if (!this._drawAnalyticQuadPick(pickPass,mesh,this,this._bindGroup,this._pickBG)) {
          pickPass.setPipeline(sg2.pipePick);
          pickPass.setBindGroup(0, this._pickBG);
          pickPass.setVertexBuffer(0, this._vb);
          pickPass.setIndexBuffer(this._ib, "uint32");
          pickPass.drawIndexed(this._ibCount);
        }
        pickPass.end();

        // If a pickAt request is pending, copy 1 pixel → readback buffer
        var ppx = this._pendingPickPx;
        if (ppx) {
          this._pendingPickPx = null;
          var ox = Math.max(0, Math.min(this._pickW - 1, ppx[0]));
          var oy = Math.max(0, Math.min(this._pickH - 1, ppx[1]));
          var sampleW = Math.max(1, Math.min(this._pickW - ox, ppx[2] || 1));
          var sampleH = Math.max(1, Math.min(this._pickH - oy, ppx[3] || 1));
          enc.copyTextureToBuffer(
            { texture: this._pickTex, origin: { x: ox, y: oy, z: 0 }, mipLevel: 0 },
            { buffer: this._pickReadBuf, offset: 0, bytesPerRow: 256, rowsPerImage: sampleH },
            { width: sampleW, height: sampleH, depthOrArrayLayers: 1 }
          );
          fireSinglePickCallback = !!this._pickCallback;
        }
      } else if (pendingSinglePick) {
        wlog("warn", "dropping GPU pick request: pick pass is unavailable for mesh");
        this._pendingPickPx = null;
        this._pickPending = false;
        this._pickCallback = null;
      }
      this._encodePlotCoordinate(enc,presentation,presentation.plotCoordinateQuery);
      if (canvasTarget) {
        enc.copyTextureToTexture({texture:canvasTarget},{texture:this._frameColorTex},[w,h,1]);
      } else {
        this._blitFrameTargetToCanvas(enc, mesh);
      }
      this._device.queue.submit([enc.finish()]);
      enqueueSubmittedCallback(this, function () { notifyLinkedTextureFrames(this); }.bind(this));
      markSubmittedGpuWork(this, presentation);

      this._plotDepthSample = canvasTarget && presentation.plotCoordinateQuery ? {
        frame:this._captureFramePresentation,depth:this._depthTex,query:presentation.plotCoordinateQuery,
        sequence:0,accepted:0
      } : null;
      if (canvasTarget) this._onPlotCanvasSubmitted?.(presentation);

      // Fire the callback after the combined visible+pick submit.
      if (fireSinglePickCallback && this._pickCallback) { this._pickCallback(); }

    },

    _drawGpuLightFlares: function (enc, mesh, mvp, cameraPos, lightsNorm, width, height, resolveTargetView) {
      if (!Array.isArray(lightsNorm) || !lightsNorm.length) { return; }
      var flareCfg = mesh && mesh.light_flares || {};
      var legacyFlares = flareCfg.enabled === true;
      if (!legacyFlares && !lightsNorm.some(light => light.show_glare)) { return; }
      if (!sharedWgpu || !sharedWgpu.pipeFlare || !sharedWgpu.flareQuadBuf) { return; }
      if (!mvp || !cameraPos) { return; }
      var occluders = flareCfg.occluders || [];
      var instances = [];
      var centerX = width * 0.5;
      var centerY = height * 0.5;
      var baseSizeWorld = Math.max(0.02, Number(flareCfg.size || 0.18));
      for (var i = 0; i < lightsNorm.length; i += 1) {
        var light = lightsNorm[i];
        if (!light || (!light.show_glare && (!legacyFlares || light.show_marker === false))) { continue; }
        var lightPos = light.pos || [0, 0, 0];
        var ndc = projectWorldToNdc(mvp, lightPos);
        if (!ndc) { continue; }
        if (light.show_glare) {
          var footprint = projectedEmitterFootprint(mvp, light, ndc, width, height);
          var size = footprint.major + 50;
          var gain = Math.min(1, Math.max(0, light.intensity) * 0.75);
          if (mesh?.__vfPlotProjection) {
            // Fixed pixel markers stay readable. Optical gain follows the
            // projected scene scale independently of the marker radius.
            var scale = projectedWorldRadiusPx(mvp, lightPos, 1, width, height) / Math.min(width, height);
            gain *= scale / (scale + 0.15);
          }
          if (gain < 0.001 || footprint.minor > 180 ||
              Math.abs(ndc[0]) > 1 + 2 * size / width || Math.abs(ndc[1]) > 1 + 2 * size / height ||
              lightOccludedByBoxes(cameraPos, lightPos, occluders)) { continue; }
          var color = light.color_f32 || [1, 1, 1];
          const towardEye = normalizeVec3(mvp[15] === 1 && !mvp[3] && !mvp[7] && !mvp[11]
            ? [-mvp[2],-mvp[6],-mvp[10]] : subVec3(cameraPos,lightPos),[0,0,1]);
          const front = projectWorldToNdc(mvp,addVec3(lightPos,scaleVec3(towardEye,light.flare_radius || light.source_radius || 0)));
          instances.push(ndc[0], ndc[1], 2 * size / width, 2 * size / height,
            color[0], color[1], color[2], 1, size, gain, footprint.minor, footprint.major,
            Math.cos(footprint.angle), Math.sin(footprint.angle),
            Math.max(0, Math.min(1, front?.[2] ?? ndc[2])), 1);
          continue;
        }
        var sourceRadiusWorld = light.source_radius !== undefined ? light.source_radius : baseSizeWorld;
        var sourceRadiusPx = projectedWorldRadiusPx(mvp, lightPos, sourceRadiusWorld, width, height);
        if (sourceRadiusWorld > 0.0) {
          sourceRadiusPx = Math.max(sourceRadiusPx, Math.min(96, Math.max(18, Number(sourceRadiusWorld) * 56.0)));
        }
        var intensity = Math.max(0.0, Number(light.intensity || 24.0));
        var toCam = [
          Number(cameraPos[0]) - Number(lightPos[0]),
          Number(cameraPos[1]) - Number(lightPos[1]),
          Number(cameraPos[2]) - Number(lightPos[2])
        ];
        var toCamLen = Math.sqrt((toCam[0] * toCam[0]) + (toCam[1] * toCam[1]) + (toCam[2] * toCam[2])) || 1.0;
        toCam = [toCam[0] / toCamLen, toCam[1] / toCamLen, toCam[2] / toCamLen];
        var facing = 1.0;
        if (String(light.kind || "point") === "spot") {
          var beamDir = light.direction_f32 || [0, 0, -1];
          facing = Math.max(0.0, (beamDir[0] * toCam[0]) + (beamDir[1] * toCam[1]) + (beamDir[2] * toCam[2]));
        }
        var baseAlpha = Math.min(1.0, 0.30 + Math.min(0.70, intensity / 170.0));
        var flareAlpha = Math.max(0.0, Math.min(1.0, baseAlpha * (0.30 + (0.70 * facing))));
        if (!(flareAlpha > 0.001)) { continue; }
        var haloSizePx = Math.max(72, 96 + (intensity * 0.55) + (72 * facing));
        var pxSize = Math.max(haloSizePx, sourceRadiusPx + haloSizePx);
        var padX = (pxSize / Math.max(1, width)) * 2.0;
        var padY = (pxSize / Math.max(1, height)) * 2.0;
        if (Math.abs(ndc[0]) > 1.0 + padX || Math.abs(ndc[1]) > 1.0 + padY) { continue; }
        if (lightOccludedByBoxes(cameraPos, lightPos, occluders)) { continue; }
        var sizeNdcX = (pxSize / Math.max(1, width));
        var sizeNdcY = (pxSize / Math.max(1, height));
        var dx = (ndc[0] * 0.5 * width);
        var dy = (-ndc[1] * 0.5 * height);
        var axisAngle = Math.atan2(dy, dx);
        instances.push(
          ndc[0], ndc[1], sizeNdcX, sizeNdcY,
          Number((light.marker_color_f32 || light.color_f32 || [1, 1, 1, 1])[0]), Number((light.marker_color_f32 || light.color_f32 || [1, 1, 1, 1])[1]), Number((light.marker_color_f32 || light.color_f32 || [1, 1, 1, 1])[2]), 1.0,
          pxSize, flareAlpha, facing, sourceRadiusPx,
          Math.cos(axisAngle), Math.sin(axisAngle), Math.max(0.0, Math.min(1.0, Number(ndc[2]) || 0.0)), 0.0
        );
      }
      var count = instances.length / 16;
      if (!count) { return; }
      var instData = new Float32Array(instances);
      var needBytes = instData.byteLength;
      if (!this._flareInstBuf || this._flareInstBufSize < needBytes) {
        if (this._flareInstBuf) { try { this._flareInstBuf.destroy(); } catch (_) {} }
        this._flareInstBuf = this._device.createBuffer({
          size: Math.max(needBytes, 256),
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        this._flareInstBufSize = Math.max(needBytes, 256);
      }
      this._device.queue.writeBuffer(this._flareInstBuf, 0, instData);
      var flarePass = enc.beginRenderPass({
        colorAttachments: [{
          view: this._msaaView,
          resolveTarget: resolveTargetView || this._ctx.getCurrentTexture().createView(),
          loadOp: "load",
          storeOp: "store"
        }]
      });
      flarePass.setPipeline(sharedWgpu.pipeFlare);
      flarePass.setBindGroup(0,this._device.createBindGroup({
        layout:sharedWgpu.pipeFlare.getBindGroupLayout(0),
        entries:[{binding:0,resource:this._depthView}]
      }));
      flarePass.setVertexBuffer(0, sharedWgpu.flareQuadBuf);
      flarePass.setVertexBuffer(1, this._flareInstBuf);
      flarePass.draw(4, count, 0, 0);
      flarePass.end();
    },

    _frame: function (t) {
      var self = this;
      if (!self._running) { return; }
      self._renderPending = false;
      try {
        self._renderContent(t);
      } catch (e) {
        var msg = "frame: " + (e && e.message ? e.message : e);
        self._runtimeError = msg;
        wlog("error", msg);
        try {
          if (typeof global.__vfGeomRuntimeErrorHandler === "function") {
            global.__vfGeomRuntimeErrorHandler(msg);
          }
        } catch (_) {}
        self.stop();
        if (typeof self._onFramePresentationError === "function") { self._onFramePresentationError(e); }
        return;
      }
      if (self._renderOnDemand === true) { return; }
      self._raf = requestAnimationFrame(function (t2) { self._frame(t2); });
    },

    requestPlotFrame: function (sampleReady) {
      if (!this._running || this._renderOnDemand !== true || (!sampleReady && !this._collectPlotGuides)) {
        this.requestFrame();
        return;
      }
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
      this._plotGuideInteractive = true;
      try { this._frame(perfNowMs()); }
      finally { this._plotGuideInteractive = false; }
    },

    requestFrame: function () {
      this._debugFrameRequestCount = Number(this._debugFrameRequestCount || 0) + 1;
      // A continuous renderer already owns one RAF chain. Spawning another
      // chain on input keeps submitting callbacks even after the drag ends.
      if (this._running && this._renderOnDemand !== true) { return; }
      if (this._renderPending === true) {
        this._debugFrameRequestCoalesced = Number(this._debugFrameRequestCoalesced || 0) + 1;
        if (this._debugFrameRequestCoalesced <= 3 || this._debugFrameRequestCoalesced % 20 === 0) {
          lagDebugLog(
            this,
              "request_coalesced requests=" + Number(this._debugFrameRequestCount || 0) +
              " coalesced=" + Number(this._debugFrameRequestCoalesced || 0) +
              " gpu_pending=" + (isGpuWorkPending(this) ? "1" : "0")
          );
        }
        return;
      }
      if (!this._running && this._offscreenFrame !== true) { return; }
      this._renderPending = true;
      var self = this;
      if (!this._running && this._offscreenFrame === true) {
        this._raf = requestAnimationFrame(function (t) {
          self._renderPending = false;
          try {
            self._renderContent(t);
          } catch (e) {
            self._runtimeError = e && e.message ? String(e.message) : String(e);
            wlog("error", "render error: " + self._runtimeError);
            if (typeof self._onFramePresentationError === "function") { self._onFramePresentationError(e); }
          }
        });
        return;
      }
      this._raf = requestAnimationFrame(function (t) { self._frame(t); });
    },

    start: function () {
      if (this._running) { return; }
      this._runtimeError = "";
      this._running = true;
      var self = this;
      if (this._renderOnDemand === true) {
        this.requestFrame();
      } else {
        self._raf = requestAnimationFrame(function (t) { self._frame(t); });
      }
    },

    stop: function () {
      this._running = false;
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      var scheduler = gpuSchedulerState(this);
      if (scheduler) {
        scheduler.queued.delete(this);
        var index = scheduler.order.indexOf(this);
        if (index >= 0) { scheduler.order.splice(index, 1); }
      }
      this._renderQueuedWhileGpuPending = false;
      this._renderPending = false;
    },

    destroy: function () {
      this.stop();
      this._lastMesh = null;
      this._captureFramePresentation = null;
      this._lastMeshRevision = -1;
      this._lastFrameViewProj = null;
      this._lastFrameFlipU = false;
      this._lastFrameFlipV = false;
      this._scenePartSpecsForLightResolution = null;
      if (this._resizeRaf) { cancelAnimationFrame(this._resizeRaf); this._resizeRaf = 0; }
      this._disposeVolumeParts();
      this._destroyParts();
      this.quadDraw?.vertexBuffer.destroy();
      this.quadDraw?.indexBuffer.destroy();
      this.quadDraw?.cameraBuffer.destroy();
      this.quadDraw=null;
      this._translucentQuadDepth?.destroy();
      this._translucentQuadDepth=null;
      this._translucentQuadRegion?.destroy();
      this._translucentQuadRegion=this._translucentQuadRegionGroup=null;
      if (this._vb)        { try { this._vb.destroy(); } catch(_){} this._vb = null; }
      if (this._ib)        { try { this._ib.destroy(); } catch(_){} this._ib = null; }
      for(const entry of this._plotGridInputsOwned ?? []){
        entry.verticesBuffer.destroy();entry.indexBuffer.destroy();entry.params.destroy();
      }
      this._plotGridInputsOwned?.clear();
      for(const slot of this._plotCoordinateReadback ?? [])slot.buffer.destroy();
      this._plotCoordinateUniform?.destroy();this._plotCoordinateValue?.destroy();
      this._plotCoordinateReadback=null;
      this._plotGridDrawParams?.destroy();
      this._plotGridOccupied?.destroy();
      this._plotGuideBuffer?.destroy();
      this._plotGuideViewport?.destroy();
      this._plotGuideBuffer = this._plotGuideBindGroup = this._plotGuideViewport =
        this._plotGuidePipeline = this._plotGuideBehind = null;
      if (this._depthTex)  { try { this._depthTex.destroy(); } catch(_){} this._depthTex = null; }
      if (this._msaaTex) { try { this._msaaTex.destroy(); } catch(_){} this._msaaTex = null; }
      this._depthView = this._msaaView = null;
      if (this._frameColorTex) { try { this._frameColorTex.destroy(); } catch(_){} this._frameColorTex = null; }
      this._waterTarget?.destroy();
      this._waterTarget=this._waterView=this._waterBindings=this._waterDepth=this._waterColor=this._waterResolve=null;
      if (this._frameSceneColorTex) { try { this._frameSceneColorTex.destroy(); } catch(_){} this._frameSceneColorTex = null; }
      this._frameColorView = null;
      this._frameSceneColorView = null;
      this._frameBlitBindGroup = null;
      this._frameBlitSourceView = null;
      if (this._uniformBuf){ try { this._uniformBuf.destroy(); } catch(_){} this._uniformBuf = null; }
      if (this._clusteredLightClusterBuffer) { try { this._clusteredLightClusterBuffer.destroy(); } catch(_){} this._clusteredLightClusterBuffer = null; }
      if (this._clusteredLightRecordBuffer) { try { this._clusteredLightRecordBuffer.destroy(); } catch(_){} this._clusteredLightRecordBuffer = null; }
      this._clusteredLightBindGroup = null;
      this._clusteredLightStorageBytes = 0;
      this._clusteredLightRecordStorageBytes = 0;
      if (this._flareInstBuf){ try { this._flareInstBuf.destroy(); } catch(_){} this._flareInstBuf = null; this._flareInstBufSize = 0; }
      if (this._shadowDepthTex0) { try { this._shadowDepthTex0.destroy(); } catch(_){} this._shadowDepthTex0 = null; }
      if (this._shadowDepthTex1) { try { this._shadowDepthTex1.destroy(); } catch(_){} this._shadowDepthTex1 = null; }
      if (this._shadowDepthTex2) { try { this._shadowDepthTex2.destroy(); } catch(_){} this._shadowDepthTex2 = null; }
      if (this._shadowDepthTex3) { try { this._shadowDepthTex3.destroy(); } catch(_){} this._shadowDepthTex3 = null; }
      this._shadowDepthView0 = null;
      this._shadowDepthView1 = null;
      this._shadowDepthView2 = null;
      this._shadowDepthView3 = null;
      if (this._ctx)       { try { this._ctx.unconfigure(); } catch(_){} }
      if (this._pickTex)      { try { this._pickTex.destroy();      } catch(_){} this._pickTex      = null; }
      if (this._pickDepthTex) { try { this._pickDepthTex.destroy(); } catch(_){} this._pickDepthTex = null; }
      if (this._pickUb)       { try { this._pickUb.destroy();       } catch(_){} this._pickUb       = null; }
      if (this._pickReadBuf)  { try { this._pickReadBuf.destroy();  } catch(_){} this._pickReadBuf  = null; }
    },

    onResize: function () {
      if (this._resizeRaf) {
        cancelAnimationFrame(this._resizeRaf);
        this._resizeRaf = 0;
      }
      if (!this._running || !this._device || !this._vb || !this._ib) { return; }
      this._ensureDepth();
      this._ensurePickTextures();
      try { this._renderContent(performance.now(), { forceResize: true }); } catch(e) {}
    },
  };

  VfGeomWgpu.prototype.init = async function () {
    var c = this._canvas;
    var sg;
    try { this._clusteredLightPlanner = await loadClusteredLightPlanner(); }
    catch (plannerError) {
      wlog("error", "init clustered lights: " + (plannerError && plannerError.message ? plannerError.message : plannerError));
      return false;
    }
    try { sg = await getSharedWgpu(); }
    catch (e) { wlog("error", "init: " + (e && e.message ? e.message : e)); return false; }
    if (!sg) { return false; }
    this._device     = sg.device;
    this._format     = sg.format;
    this._bindLayout = sg.bindLayout;
    this._clusteredLightBindLayout = sg.clusteredLightBindLayout;
    this._pipeTri    = sg.pipeTri;
    this._pipeLine   = sg.pipeLine;
    this._pipeTriAlpha = sg.pipeTriAlpha || null;
    this._pipeTriAlphaDepth = sg.pipeTriAlphaDepth || null;
    this._pipeTriMultiply = sg.pipeTriMultiply || null;
    this._pipeTriAdditive = sg.pipeTriAdditive || null;
    this._pipeSphereInst = sg.pipeSphereInst || null;
    this._pipeCylinderInst = sg.pipeCylinderInst || null;
    this._pipePixel = sg.pipePixel;
    this._pipePointImpostor = sg.pipePointImpostor || null;
    this._pipePointImpostorDepth = sg.pipePointImpostorDepth || null;
    this._pipeLineImpostor = sg.pipeLineImpostor || null;
    this._pipeLineImpostorDepth = sg.pipeLineImpostorDepth || null;
    this._ctx = c.getContext("webgpu");
    if (!this._ctx) { wlog("error", "getContext('webgpu') null"); return false; }
    try {
      this._ctx.configure({ device: this._device, format: this._format, alphaMode: "premultiplied",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    } catch (e) {
      wlog("error", "configure alphaMode=premultiplied failed: " + (e && e.message ? e.message : e));
      return false;
    }
    try {
      this._uploadClusteredLightStorage(null, []);
      this._uniformBuf = this._device.createBuffer({
        size: UB_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      this._bindGroup = this._device.createBindGroup({
        layout: this._bindLayout,
        entries: [
          { binding: 0, resource: { buffer: this._uniformBuf } },
          { binding: 1, resource: sg.surfaceSampler },
          { binding: 2, resource: sg.defaultSurfaceView },
          { binding: 3, resource: sg.shadowSampler },
          { binding: 4, resource: sg.defaultShadowView },
          { binding: 5, resource: sg.defaultShadowView },
          { binding: 6, resource: sg.defaultShadowView },
          { binding: 7, resource: sg.defaultShadowView },
          { binding: 8, resource: sg.fontSampler },
          { binding: 9, resource: sg.chessFontAtlas.view }
        ],
      });
      this._ensureDepth();
      this._ensurePickTextures();
      wlog("info", "init OK " + c.width + "x" + c.height + " objectId=" + this._objectId);
      return true;
    } catch (e3) {
      wlog("error", "init buf: " + (e3 && e3.message ? e3.message : e3));
      return false;
    }
  };

  VfGeomWgpu.__vfRuntimeAssetVersion = RUNTIME_ASSET_VERSION;
  global.VfGeomWgpu    = VfGeomWgpu;
  global.VfGeomWgpuUtil = {
    __test: { markSubmittedGpuWork: markSubmittedGpuWork, plotGridLayout },
    __vfRuntimeAssetVersion: RUNTIME_ASSET_VERSION,
    parseColor: parseColor,
    LIGHT_MODELS: LIGHT_MODELS,
    getSharedWgpu: getSharedWgpu,
    createPlanarMirrorAdapter: createPlanarMirrorAdapter,
    isPlanarScreenHost: isPlanarScreenHost,
    derivePlanarSurfaceLocalFrame: derivePlanarSurfaceLocalFrame,
    createPlanarMirrorRuntime: createPlanarMirrorRuntime,
    resolvePlanarMirrorGeometry: resolvePlanarMirrorGeometry,
    surfaceLocalBounds: surfaceLocalBounds,
    derivePlanarSurfaceWorldFrame: derivePlanarSurfaceWorldFrame,
    materialEmissionRgb: materialEmissionRgb,
    lightingOwnerKey: lightingOwnerKey,
    shadowCasterPartsForLight: shadowCasterPartsForLight,
    packClusteredLightRecords: packClusteredLightRecords,
    emissiveSceneLights: emissiveSceneLights,
    buildUniform: buildUniform,
    defaultSceneLight: defaultSceneLight,
    resolveSceneLights: resolveSceneLights
  };
})(typeof window !== "undefined" ? window : this);

