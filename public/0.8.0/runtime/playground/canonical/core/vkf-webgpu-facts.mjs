// Actual API observations only. Configuration/package names cannot establish
// hardware identity. No adapter request, device creation or global mutation.
const text = value => typeof value === 'string' ? value : '';
export function capabilityFacts(object) {
  if (!object?.limits || typeof object.features?.[Symbol.iterator] !== 'function')
    throw new Error('GPU_UNSUPPORTED: WebGPU features/limits unavailable');
  const limits = {}, names = new Set();
  for (let cursor = object.limits; cursor && cursor !== Object.prototype; cursor = Object.getPrototypeOf(cursor))
    for (const name of Object.getOwnPropertyNames(cursor)) names.add(name);
  for (const name of names) {
    if (name === 'constructor') continue;
    const value = object.limits[name];
    if (typeof value === 'number' && Number.isFinite(value)) limits[name] = value;
  }
  return Object.freeze({features:Object.freeze([...object.features].map(String).sort()),
    limits:Object.freeze(limits)});
}

export async function actualAdapterFacts(adapter, provider) {
  const info = adapter.info ?? await adapter.requestAdapterInfo?.();
  const vendor = text(info?.vendor), architecture = text(info?.architecture);
  const device = text(info?.device), description = text(info?.description);
  const statuses = [adapter.isFallbackAdapter, info?.isFallbackAdapter].filter(value => typeof value === 'boolean');
  const softwareName = /swiftshader|llvmpipe|lavapipe|softpipe|swrast|software|microsoft basic render|warp\b/i
    .test([vendor, architecture, device, description].join(' '));
  const software = softwareName || statuses.includes(true) ? true : statuses.length ? false : null;
  const nativeBackend = info?.backend ?? info?.backendType;
  // A deny-list only refuses. It can never turn an undisclosed adapter into
  // hardware. Require affirmative actual API status and disclosed identity.
  const identityVerified = software === false && !!vendor && !!(device || architecture || description);
  const facts = Object.freeze({vendor, architecture, device, description,
    isFallbackAdapter:statuses.includes(true) ? true : statuses.length ? false : null,
    software, hardwareIdentity:identityVerified ? 'api-reported-nonfallback' : 'unverified',
    softwareStatusSource:softwareName ? 'reported-adapter-identity-software-marker' : statuses.length ? 'actual-adapter-API' : 'not-disclosed',
    observedNativeBackend:typeof nativeBackend === 'string' || typeof nativeBackend === 'number' ? nativeBackend : null,
    provider, ...capabilityFacts(adapter)});
  if (!identityVerified) {
    const error = new Error('GPU_UNAVAILABLE: disclosed nonsoftware WebGPU hardware identity required');
    error.backend = facts;
    throw error;
  }
  return facts;
}
