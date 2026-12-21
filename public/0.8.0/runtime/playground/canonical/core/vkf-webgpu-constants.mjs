// WebGPU IDL flags, independent of a browser global or a Node constructor realm.
// https://www.w3.org/TR/2026/CRD-webgpu-20260915/#buffer-usage
// No provider import, global replacement, resource creation or numerical work.
export const GPUBufferUsage = Object.freeze({MAP_READ:0x0001, COPY_SRC:0x0004,
  COPY_DST:0x0008, VERTEX:0x0020, STORAGE:0x0080, INDIRECT:0x0100});
export const GPUMapMode = Object.freeze({READ:0x0001});
export const GPUShaderStage = Object.freeze({COMPUTE:0x0004});
