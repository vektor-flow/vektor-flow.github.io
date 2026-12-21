// Compiled VKF liquid support from vektor-flow/site 8309ba2070ad52cf2007233fbb1f01f8558daa18, runtime-wheel-44.
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// runtime-wheel-44/vf-compiled-runtime-bridge.js
var require_vf_compiled_runtime_bridge = __commonJS({
  "runtime-wheel-44/vf-compiled-runtime-bridge.js"(exports, module) {
    (function(root, factory) {
      if (typeof module === "object" && module.exports) {
        module.exports = factory();
        return;
      }
      root.VfCompiledRuntimeBridge = factory();
    })(typeof globalThis !== "undefined" ? globalThis : exports, function() {
      "use strict";
      function cloneFields(fields) {
        return Array.isArray(fields) ? fields.map(function(field) {
          var clone = {
            name: field.name,
            offset: Number(field.offset) || 0,
            type: field.type || "num"
          };
          if (field.storage != null) {
            clone.storage = field.storage;
          }
          if (field.axis_key != null) {
            clone.axis_key = field.axis_key;
          }
          if (field.axis_length != null) {
            clone.axis_length = Number(field.axis_length || 0);
          }
          return clone;
        }) : [];
      }
      function cloneBindings(bindings) {
        return Array.isArray(bindings) ? bindings.map(function(binding) {
          var clone = {
            name: binding.name,
            kind: binding.kind
          };
          if (binding.axis_key != null) {
            clone.axis_key = binding.axis_key;
          }
          if (binding.ptr_export != null) {
            clone.ptr_export = binding.ptr_export;
          }
          if (binding.len_export != null) {
            clone.len_export = binding.len_export;
          }
          if (binding.value_export != null) {
            clone.value_export = binding.value_export;
          }
          if (Array.isArray(binding.values)) {
            clone.values = binding.values.slice();
          }
          if (binding.value != null) {
            clone.value = binding.value;
          }
          return clone;
        }) : [];
      }
      function isAxisVectorField(field) {
        return (field.axis_length | 0) > 0 || typeof field.type === "string" && field.type.indexOf("axis<") === 0;
      }
      function isFloatField(field) {
        return field && (field.storage === "f64" || field.storage === "f32" || field.type === "f64" || field.type === "f32" || typeof field.type === "string" && (field.type.indexOf("list<f64>") >= 0 || field.type.indexOf("list<f32>") >= 0)) || false;
      }
      function fieldWordBytes(field) {
        if (field && field.storage === "f32") {
          return 4;
        }
        return isFloatField(field) ? 8 : 4;
      }
      function readStructuredFields(dataView, baseOffset, fields) {
        var result = {};
        for (var i = 0; i < fields.length; i += 1) {
          if (isAxisVectorField(fields[i])) {
            result[fields[i].name] = readAxisVector(dataView, baseOffset + fields[i].offset, Number(fields[i].axis_length) || 0, fields[i]);
          } else {
            result[fields[i].name] = isFloatField(fields[i]) ? fields[i].storage === "f32" || fields[i].type === "f32" ? dataView.getFloat32(baseOffset + fields[i].offset, true) : dataView.getFloat64(baseOffset + fields[i].offset, true) : dataView.getInt32(baseOffset + fields[i].offset, true);
          }
        }
        return result;
      }
      function writeStructuredFields(dataView, baseOffset, fields, values) {
        values = values || {};
        for (var i = 0; i < fields.length; i += 1) {
          if (isAxisVectorField(fields[i])) {
            writeAxisVector(dataView, baseOffset + fields[i].offset, Number(fields[i].axis_length) || 0, values[fields[i].name], fields[i]);
          } else {
            if (isFloatField(fields[i])) {
              if (fields[i].storage === "f32" || fields[i].type === "f32") {
                dataView.setFloat32(baseOffset + fields[i].offset, Number(values[fields[i].name] || 0), true);
              } else {
                dataView.setFloat64(baseOffset + fields[i].offset, Number(values[fields[i].name] || 0), true);
              }
            } else {
              dataView.setInt32(baseOffset + fields[i].offset, Number(values[fields[i].name] || 0), true);
            }
          }
        }
      }
      function scalarFields(name) {
        return [{ name: name || "value", offset: 0, type: "num" }];
      }
      function structuredByteLength(fields) {
        if (!fields.length) {
          return 4;
        }
        var last = fields[fields.length - 1];
        return last.offset + (isAxisVectorField(last) ? Number(last.axis_length) || 0 : 1) * fieldWordBytes(last);
      }
      function axisVectorValues(values) {
        return Array.isArray(values) ? values : values && values.values || [];
      }
      function readAxisVector(dataView, baseOffset, length, field) {
        var values = [];
        var stride = fieldWordBytes(field || {});
        for (var i = 0; i < length; i += 1) {
          if (isFloatField(field || {})) {
            values.push(field && (field.storage === "f32" || field.type === "f32") ? dataView.getFloat32(baseOffset + i * stride, true) : dataView.getFloat64(baseOffset + i * stride, true));
          } else {
            values.push(dataView.getInt32(baseOffset + i * stride, true));
          }
        }
        return { values };
      }
      function writeAxisVector(dataView, baseOffset, length, values, field) {
        var vectorValues = axisVectorValues(values);
        var stride = fieldWordBytes(field || {});
        for (var i = 0; i < length; i += 1) {
          if (isFloatField(field || {})) {
            if (field && (field.storage === "f32" || field.type === "f32")) {
              dataView.setFloat32(baseOffset + i * stride, Number(vectorValues[i] || 0), true);
            } else {
              dataView.setFloat64(baseOffset + i * stride, Number(vectorValues[i] || 0), true);
            }
          } else {
            dataView.setInt32(baseOffset + i * stride, Number(vectorValues[i] || 0), true);
          }
        }
      }
      function readBindingValue(dataView, exportsObject, binding) {
        if (!binding || !binding.kind) {
          throw new Error("compiled runtime binding metadata is incomplete");
        }
        if (binding.kind === "i32") {
          return Number(exportsObject[binding.value_export]());
        }
        if (binding.kind === "f64") {
          return Number(exportsObject[binding.value_export]());
        }
        if (binding.kind === "string") {
          var stringPtr = Number(exportsObject[binding.ptr_export]());
          var stringLen = Number(exportsObject[binding.len_export]());
          var bytes = new Uint8Array(exportsObject.memory.buffer, stringPtr, stringLen);
          return new TextDecoder("utf-8").decode(bytes);
        }
        if (binding.kind === "axis_i32_array") {
          var i32Ptr = Number(exportsObject[binding.ptr_export]());
          var i32Len = Number(exportsObject[binding.len_export]());
          var i32Values = [];
          for (var i = 0; i < i32Len; i += 1) {
            i32Values.push(dataView.getInt32(i32Ptr + i * 4, true));
          }
          return { axisKey: binding.axis_key || null, values: i32Values };
        }
        if (binding.kind === "axis_f64_array") {
          var f64Ptr = Number(exportsObject[binding.ptr_export]());
          var f64Len = Number(exportsObject[binding.len_export]());
          var f64Values = [];
          for (var j = 0; j < f64Len; j += 1) {
            f64Values.push(dataView.getFloat64(f64Ptr + j * 8, true));
          }
          return { axisKey: binding.axis_key || null, values: f64Values };
        }
        throw new Error("unsupported compiled runtime binding kind " + binding.kind);
      }
      function instantiateWasmRuntime(options) {
        options = options || {};
        var manifest = options.manifest || {};
        var runtimeSurface = manifest.runtime_surface || {};
        var bytes = options.bytes;
        if (!options.instance && !(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
          throw new Error("instantiateWasmRuntime requires wasm bytes");
        }
        var imports = options.imports || {};
        var instance = options.instance;
        var module2 = options.module;
        if (!instance) {
          module2 = new WebAssembly.Module(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
          instance = new WebAssembly.Instance(module2, imports);
        }
        var exportsObject = instance.exports;
        if (!exportsObject.memory || !(exportsObject.memory.buffer instanceof ArrayBuffer)) {
          throw new Error("compiled wasm runtime must export memory");
        }
        var updateMode = runtimeSurface.update_mode || "scalar";
        var stateAxisKey = runtimeSurface.state_axis_key || null;
        var stateAxisLength = Number(runtimeSurface.state_axis_length || 0);
        var inputAxisKey = runtimeSurface.input_axis_key || null;
        var inputAxisLength = Number(runtimeSurface.input_axis_length || 0);
        var stateFields = cloneFields(runtimeSurface.state_fields);
        var inputFields = cloneFields(runtimeSurface.input_fields);
        if (!stateFields.length) {
          stateFields = scalarFields("value");
        }
        if (!inputFields.length) {
          inputFields = scalarFields("value");
        }
        var statePtrExport = runtimeSurface.state_ptr_export || "vkf_state_ptr";
        var stateSizeExport = runtimeSurface.state_size_export || "vkf_state_size";
        var inputPtrExport = runtimeSurface.input_ptr_export || "vkf_input_ptr";
        var inputSizeExport = runtimeSurface.input_size_export || "vkf_input_size";
        var initExport = runtimeSurface.init_export || "vkf_init";
        var updateExport = runtimeSurface.update_export || "vkf_update";
        var shutdownExport = runtimeSurface.shutdown_export || "vkf_shutdown";
        var bindingMetas = cloneBindings(runtimeSurface.bindings);
        var worldProgramCache = null;
        function worldProgram() {
          if (worldProgramCache !== null) return worldProgramCache;
          for (var i = 0; i < bindingMetas.length; i += 1) {
            if (bindingMetas[i].name === "$world$program") {
              worldProgramCache = JSON.parse(readBindingValue(dataView(), exportsObject, bindingMetas[i]));
              return worldProgramCache;
            }
          }
          return null;
        }
        function worldLayerViews() {
          var program = worldProgram();
          if (!program) return [];
          return program.layers.map(function(layer) {
            var meta = bindingMetas.find(function(binding) {
              return binding.name === layer.state_binding;
            });
            if (!meta) throw new Error("compiled World layer arena is unavailable");
            var ptr = Number(exportsObject[meta.ptr_export]());
            var length = Number(exportsObject[meta.len_export]());
            if (length !== layer.count * layer.dimension * 3) throw new Error("compiled World layer arena shape mismatch");
            var particleChannels = {};
            Object.keys(layer.particle_channels || {}).forEach(function(name) {
              var channel = layer.particle_channels[name];
              var channelMeta = bindingMetas.find(function(binding) {
                return binding.name === channel.binding;
              });
              if (!channelMeta) throw new Error("compiled Particle channel is unavailable: " + name);
              var channelPtr = Number(exportsObject[channelMeta.ptr_export]());
              var channelLength = Number(exportsObject[channelMeta.len_export]());
              if (channelLength !== layer.count * channel.components)
                throw new Error("compiled Particle channel shape mismatch: " + name);
              particleChannels[name] = new Float64Array(exportsObject.memory.buffer, channelPtr, channelLength);
            });
            return {
              layer,
              state: new Float64Array(exportsObject.memory.buffer, ptr, length),
              particleChannels,
              componentStride: 3,
              positionOffset: 0,
              velocityOffset: 1,
              accelerationOffset: 2
            };
          });
        }
        function dataView() {
          return new DataView(exportsObject.memory.buffer);
        }
        function pointerRotation2D() {
          var spec = runtimeSurface.pointer_rotation_2d;
          if (!spec || spec.schema !== "vektor-flow/pointer-rotation-2d" || spec.version !== 2) {
            throw new Error("compiled pointer rotation is unavailable");
          }
          var binding = bindingMetas.find(function(item) {
            return item.name === spec.arena_binding;
          });
          if (!binding || typeof exportsObject[spec.update_export] !== "function") {
            throw new Error("compiled pointer rotation exports are incomplete");
          }
          var offset = Number(exportsObject[binding.ptr_export]());
          if (Number(exportsObject[binding.len_export]()) !== 22 || offset % 8 !== 0) {
            throw new Error("compiled pointer rotation arena has an invalid layout");
          }
          var memory = dataView();
          function currentMemory() {
            if (memory.buffer !== exportsObject.memory.buffer) memory = dataView();
            return memory;
          }
          return {
            setAngle: function(angle) {
              if (!Number.isFinite(angle)) throw new Error("rotation angle must be finite");
              var sample = currentMemory();
              sample.setFloat64(offset + 104, angle, true);
              sample.setFloat64(offset + 160, 0, true);
            },
            targetAngle: function(angle, timestamp) {
              if (!Number.isFinite(angle) || !Number.isFinite(timestamp))
                throw new Error("rotation target and timestamp must be finite");
              var sample = currentMemory();
              sample.setFloat64(offset + 152, angle, true);
              sample.setFloat64(offset + 16, timestamp, true);
              sample.setInt32(offset + 144, 3, true);
              exportsObject[spec.update_export]();
              return sample.getFloat64(offset + 104, true);
            },
            get angularVelocity() {
              return currentMemory().getFloat64(offset + 112, true);
            },
            sample: function(phase, event, rect, view, center) {
              if (!Number.isInteger(phase) || phase < 0 || phase > 2) throw new Error("invalid pointer phase");
              var sample = currentMemory();
              sample.setFloat64(offset, event.clientX, true);
              sample.setFloat64(offset + 8, event.clientY, true);
              sample.setFloat64(offset + 16, event.timeStamp, true);
              sample.setFloat64(offset + 24, rect.left, true);
              sample.setFloat64(offset + 32, rect.top, true);
              sample.setFloat64(offset + 40, rect.width, true);
              sample.setFloat64(offset + 48, rect.height, true);
              sample.setFloat64(offset + 56, view[0], true);
              sample.setFloat64(offset + 64, view[1], true);
              sample.setFloat64(offset + 72, view[2], true);
              sample.setFloat64(offset + 80, view[3], true);
              sample.setFloat64(offset + 88, center[0], true);
              sample.setFloat64(offset + 96, center[1], true);
              sample.setInt32(offset + 144, phase, true);
              exportsObject[spec.update_export]();
              return sample.getFloat64(offset + 104, true);
            }
          };
        }
        function worldClock(worldId) {
          var spec = runtimeSurface.world_clock;
          if (!spec || spec.schema !== "vektor-flow/world-clock" || spec.version !== 1)
            throw new Error("compiled World clock is unavailable");
          if (!Number.isInteger(worldId) || worldId < 0) throw new Error("invalid World id");
          var binding = bindingMetas.find(function(item) {
            return item.name === spec.arena_prefix + worldId;
          });
          if (!binding || typeof exportsObject[spec.update_export] !== "function")
            throw new Error("compiled World clock exports are incomplete");
          var offset = Number(exportsObject[binding.ptr_export]());
          if (Number(exportsObject[binding.len_export]()) !== 8 || offset % 8 !== 0)
            throw new Error("compiled World clock arena has an invalid layout");
          var memory = dataView();
          function currentMemory() {
            if (memory.buffer !== exportsObject.memory.buffer) memory = dataView();
            return memory;
          }
          return {
            invalidate: function() {
              currentMemory().setFloat64(offset + 8, -1, true);
            },
            reset: function() {
              var state = currentMemory();
              for (var at of [32, 40, 48, 56]) state.setFloat64(offset + at, 0, true);
              state.setFloat64(offset + 8, -1, true);
            },
            advance: function(timestamp) {
              if (!Number.isFinite(timestamp)) throw new Error("World timestamp must be finite");
              var state = currentMemory();
              state.setFloat64(offset, timestamp, true);
              var steps = exportsObject[spec.update_export](offset);
              return {
                steps,
                debt: state.getFloat64(offset + 32, true),
                elapsed: state.getFloat64(offset + 40, true),
                advanced: state.getFloat64(offset + 48, true),
                time: state.getFloat64(offset + 56, true)
              };
            }
          };
        }
        function worldRotation(worldId) {
          var spec = runtimeSurface.world_rotation;
          if (!spec || spec.schema !== "vektor-flow/world-rotation" || spec.version !== 3)
            throw new Error("compiled World rotation is unavailable");
          if (!Number.isInteger(worldId) || worldId < 0) throw new Error("invalid World id");
          var binding = bindingMetas.find(function(item) {
            return item.name === spec.arena_prefix + worldId;
          });
          if (!binding || typeof exportsObject[spec.update_export] !== "function")
            throw new Error("compiled World rotation exports are incomplete");
          var offset = Number(exportsObject[binding.ptr_export]());
          if (Number(exportsObject[binding.len_export]()) !== 79 || offset % 8 !== 0)
            throw new Error("compiled World rotation arena has an invalid layout");
          var initial = dataView().getFloat64(offset + 8, true);
          var memory = dataView();
          function currentMemory() {
            if (memory.buffer !== exportsObject.memory.buffer) memory = dataView();
            return memory;
          }
          function setAngle(angle) {
            if (!Number.isFinite(angle)) throw new Error("World angle must be finite");
            var state = currentMemory();
            state.setFloat64(offset, angle, true);
            state.setFloat64(offset + 8, angle, true);
            state.setFloat64(offset + 48, 0, true);
            state.setFloat64(offset + 56, angle, true);
            state.setFloat64(offset + 64, 0, true);
            state.setFloat64(offset + 88, angle, true);
            state.setFloat64(offset + 96, 0, true);
            state.setFloat64(offset + 104, 0, true);
          }
          return {
            setAngle,
            reset: function() {
              setAngle(initial);
              currentMemory().setFloat64(offset + 72, 0, true);
            },
            plan: function(targetAngle, clockFrame) {
              if (!Number.isFinite(targetAngle) || !clockFrame || !Number.isInteger(clockFrame.steps) || clockFrame.steps < 0 || clockFrame.steps > 16 || !Number.isFinite(clockFrame.advanced) || !Number.isFinite(clockFrame.elapsed))
                throw new Error("World rotation requires a finite target and clock receipt");
              var state = currentMemory();
              state.setFloat64(offset, targetAngle, true);
              state.setFloat64(offset + 24, clockFrame.advanced, true);
              state.setFloat64(offset + 32, clockFrame.elapsed, true);
              state.setFloat64(offset + 104, clockFrame.steps, true);
              var changed = !!exportsObject[spec.update_export](offset);
              return {
                changed,
                delta: state.getFloat64(offset + 48, true),
                angle: state.getFloat64(offset + 56, true),
                angularVelocity: state.getFloat64(offset + 64, true),
                peakSurfaceSpeed: state.getFloat64(offset + 72, true),
                sweepDuration: state.getFloat64(offset + 80, true),
                fromAngle: state.getFloat64(offset + 88, true),
                sweepAngularVelocity: state.getFloat64(offset + 96, true),
                advanced: clockFrame.advanced,
                substeps: new Float64Array(
                  exportsObject.memory.buffer,
                  offset + 112,
                  clockFrame.steps * 4
                )
              };
            }
          };
        }
        function statePtr() {
          return Number(exportsObject[statePtrExport]());
        }
        function inputPtr() {
          return Number(exportsObject[inputPtrExport]());
        }
        return {
          manifest,
          module: module2,
          instance,
          exports: exportsObject,
          worldProgram,
          pointerRotation2D,
          worldClock,
          worldRotation,
          // Borrowed dense WASM views: renderers upload these without reparsing
          // JSON or running any physics. Reacquire after memory growth.
          worldLayerViews,
          stepWorld: function(id) {
            var update = exportsObject["vkf_world_" + id + "_update"];
            if (typeof update !== "function") throw new Error("compiled World update is unavailable: " + id);
            update();
          },
          init: function() {
            if (typeof exportsObject[initExport] === "function") {
              exportsObject[initExport]();
            }
          },
          update: function() {
            if (typeof exportsObject[updateExport] !== "function") {
              throw new Error("compiled wasm runtime missing update export");
            }
            exportsObject[updateExport]();
          },
          shutdown: function() {
            if (typeof exportsObject[shutdownExport] === "function") {
              exportsObject[shutdownExport]();
            }
          },
          stateLayout: function() {
            return {
              ptr: statePtr(),
              size: Number(exportsObject[stateSizeExport]()),
              fields: cloneFields(stateFields),
              axisKey: stateAxisKey,
              axisLength: stateAxisLength
            };
          },
          inputLayout: function() {
            return {
              ptr: inputPtr(),
              size: Number(exportsObject[inputSizeExport]()),
              fields: cloneFields(inputFields),
              axisKey: inputAxisKey,
              axisLength: inputAxisLength
            };
          },
          bindingsLayout: function() {
            return cloneBindings(bindingMetas);
          },
          readBinding: function(name) {
            for (var i = 0; i < bindingMetas.length; i += 1) {
              if (bindingMetas[i].name === name) {
                return readBindingValue(dataView(), exportsObject, bindingMetas[i]);
              }
            }
            throw new Error("unknown compiled runtime binding " + name);
          },
          readBindings: function() {
            var view = dataView();
            var result = {};
            for (var i = 0; i < bindingMetas.length; i += 1) {
              result[bindingMetas[i].name] = readBindingValue(view, exportsObject, bindingMetas[i]);
            }
            return result;
          },
          readState: function() {
            if ((updateMode === "axis_vector_scalar" || updateMode === "axis_vector_vector") && stateAxisLength > 0) {
              return readAxisVector(dataView(), statePtr(), stateAxisLength, stateFields[0] || { type: "num" });
            }
            return readStructuredFields(dataView(), statePtr(), stateFields);
          },
          writeState: function(values) {
            if ((updateMode === "axis_vector_scalar" || updateMode === "axis_vector_vector") && stateAxisLength > 0) {
              writeAxisVector(dataView(), statePtr(), stateAxisLength, values, stateFields[0] || { type: "num" });
              return;
            }
            writeStructuredFields(dataView(), statePtr(), stateFields, values);
          },
          readInput: function() {
            if (updateMode === "axis_vector_vector" && inputAxisLength > 0) {
              return readAxisVector(dataView(), inputPtr(), inputAxisLength, inputFields[0] || { type: "num" });
            }
            return readStructuredFields(dataView(), inputPtr(), inputFields);
          },
          writeInput: function(values) {
            if (updateMode === "axis_vector_vector" && inputAxisLength > 0) {
              writeAxisVector(dataView(), inputPtr(), inputAxisLength, values, inputFields[0] || { type: "num" });
              return;
            }
            writeStructuredFields(dataView(), inputPtr(), inputFields, values);
          }
        };
      }
      function createWebGpuRuntimeSpec(options) {
        options = options || {};
        var manifest = options.manifest || {};
        var runtimeSurface = manifest.runtime_surface || {};
        var wgsl = String(options.wgsl || "");
        if (!wgsl) {
          throw new Error("createWebGpuRuntimeSpec requires wgsl source");
        }
        var stateFields = cloneFields(runtimeSurface.state_fields);
        var inputFields = cloneFields(runtimeSurface.input_fields);
        var updateMode = runtimeSurface.update_mode || "scalar";
        var stateAxisKey = runtimeSurface.state_axis_key || null;
        var stateAxisLength = Number(runtimeSurface.state_axis_length || 0);
        var inputAxisKey = runtimeSurface.input_axis_key || null;
        var inputAxisLength = Number(runtimeSurface.input_axis_length || 0);
        if (!stateFields.length) {
          stateFields = scalarFields("value");
        }
        if (!inputFields.length) {
          inputFields = scalarFields("value");
        }
        var bindingMetas = cloneBindings(runtimeSurface.bindings);
        return {
          manifest,
          wgsl,
          entryPoint: manifest.shader_entry || "vkf_update",
          stateBinding: Number(runtimeSurface.state_binding || 0),
          inputBinding: Number(runtimeSurface.input_binding || 1),
          updateMode,
          stateAxisKey,
          stateAxisLength,
          inputAxisKey,
          inputAxisLength,
          stateFields,
          inputFields,
          bindings: bindingMetas,
          readBinding: function(name) {
            for (var i = 0; i < bindingMetas.length; i += 1) {
              if (bindingMetas[i].name === name) {
                var binding = bindingMetas[i];
                if (binding.kind === "axis_i32_array" || binding.kind === "axis_f64_array") {
                  return {
                    axisKey: binding.axis_key || null,
                    values: Array.isArray(binding.values) ? binding.values.slice() : []
                  };
                }
                if (binding.kind === "i32_const" || binding.kind === "f64_const") {
                  return binding.value;
                }
                throw new Error("unsupported compiled webgpu binding kind " + binding.kind);
              }
            }
            throw new Error("unknown compiled webgpu binding " + name);
          },
          encodeState: function(values) {
            if ((updateMode === "axis_vector_scalar" || updateMode === "axis_vector_vector") && stateAxisLength > 0) {
              var vectorValues = axisVectorValues(values);
              var stateAxisField = stateFields[0] || { type: "num" };
              var axisStride = fieldWordBytes(stateAxisField);
              var axisBuffer = new ArrayBuffer(stateAxisLength * axisStride);
              var axisView = new DataView(axisBuffer);
              for (var i = 0; i < stateAxisLength; i += 1) {
                if (isFloatField(stateAxisField)) {
                  if (stateAxisField.storage === "f32" || stateAxisField.type === "f32") {
                    axisView.setFloat32(i * axisStride, Number(vectorValues[i] || 0), true);
                  } else {
                    axisView.setFloat64(i * axisStride, Number(vectorValues[i] || 0), true);
                  }
                } else {
                  axisView.setInt32(i * axisStride, Number(vectorValues[i] || 0), true);
                }
              }
              return new Uint8Array(axisBuffer);
            }
            var byteLength = structuredByteLength(stateFields);
            var buffer = new ArrayBuffer(byteLength);
            writeStructuredFields(new DataView(buffer), 0, stateFields, values);
            return new Uint8Array(buffer);
          },
          encodeInput: function(values) {
            if (updateMode === "axis_vector_vector" && inputAxisLength > 0) {
              var inputVectorValues = axisVectorValues(values);
              var inputAxisField = inputFields[0] || { type: "num" };
              var inputAxisStride = fieldWordBytes(inputAxisField);
              var axisInputBuffer = new ArrayBuffer(inputAxisLength * inputAxisStride);
              var axisInputView = new DataView(axisInputBuffer);
              for (var j = 0; j < inputAxisLength; j += 1) {
                if (isFloatField(inputAxisField)) {
                  if (inputAxisField.storage === "f32" || inputAxisField.type === "f32") {
                    axisInputView.setFloat32(j * inputAxisStride, Number(inputVectorValues[j] || 0), true);
                  } else {
                    axisInputView.setFloat64(j * inputAxisStride, Number(inputVectorValues[j] || 0), true);
                  }
                } else {
                  axisInputView.setInt32(j * inputAxisStride, Number(inputVectorValues[j] || 0), true);
                }
              }
              return new Uint8Array(axisInputBuffer);
            }
            var byteLength = structuredByteLength(inputFields);
            var buffer = new ArrayBuffer(byteLength);
            writeStructuredFields(new DataView(buffer), 0, inputFields, values);
            return new Uint8Array(buffer);
          }
        };
      }
      function createWasmRuntimeController(options) {
        options = options || {};
        var runtime = options.runtime || instantiateWasmRuntime(options);
        var readSample = typeof options.readSample === "function" ? options.readSample : function() {
          return {};
        };
        var mapInput = typeof options.mapInput === "function" ? options.mapInput : function(sample) {
          return sample || {};
        };
        var applyState = typeof options.applyState === "function" ? options.applyState : function() {
        };
        var mapInitialState = typeof options.mapInitialState === "function" ? options.mapInitialState : function(state) {
          return state || {};
        };
        return {
          runtime,
          init: function(initialState) {
            runtime.init();
            if (initialState != null) {
              runtime.writeState(mapInitialState(initialState));
              applyState(runtime.readState(), initialState);
            }
          },
          step: function(sample) {
            var nextSample = sample == null ? readSample() : sample;
            var input = mapInput(nextSample);
            runtime.writeInput(input);
            runtime.update();
            var state = runtime.readState();
            applyState(state, nextSample);
            return {
              sample: nextSample,
              input,
              state
            };
          },
          shutdown: function() {
            runtime.shutdown();
          },
          readState: function() {
            return runtime.readState();
          },
          writeState: function(values) {
            runtime.writeState(values);
            applyState(runtime.readState(), null);
          }
        };
      }
      async function instantiateWasmRuntimeAsync(options) {
        options = options || {};
        if (!(options.bytes instanceof Uint8Array) && !(options.bytes instanceof ArrayBuffer)) {
          throw new Error("instantiateWasmRuntimeAsync requires wasm bytes");
        }
        var result = await WebAssembly.instantiate(options.bytes, options.imports || {});
        return instantiateWasmRuntime({ instance: result.instance, module: result.module, manifest: options.manifest });
      }
      return {
        instantiateWasmRuntime,
        instantiateWasmRuntimeAsync,
        createWebGpuRuntimeSpec,
        createWasmRuntimeController
      };
    });
  }
});

// runtime-wheel-44/entry.mjs
var import_vf_compiled_runtime_bridge = __toESM(require_vf_compiled_runtime_bridge(), 1);

// runtime-wheel-44/vf-gpu-pipeline-errors.mjs
function gpuErrorMessage(error, context = "GPU operation") {
  const headline = error?.message ? `${error.name || "Error"}: ${error.message}` : String(error);
  const reason = error?.reason ? `
Reason: ${error.reason}` : "";
  const stack = error?.stack && !["_", "-", headline].includes(String(error.stack)) ? `
${error.stack}` : "";
  return `${context}
${headline}${reason}${stack}`;
}
async function createCheckedGpuPipeline(device, kind, descriptor) {
  const entries = kind === "compute" ? descriptor.compute.entryPoint : `${descriptor.vertex.entryPoint} / ${descriptor.fragment?.entryPoint || "depth"}`;
  try {
    return await device[kind === "compute" ? "createComputePipelineAsync" : "createRenderPipelineAsync"](descriptor);
  } catch (cause) {
    const modules = kind === "compute" ? [descriptor.compute.module] : [descriptor.vertex.module, descriptor.fragment?.module];
    const messages = [];
    for (const module of new Set(modules.filter(Boolean))) {
      let timer;
      try {
        const info = await Promise.race([module.getCompilationInfo?.(), new Promise((resolve) => {
          timer = setTimeout(resolve, 750);
        })]);
        for (const message of info?.messages ?? []) if (message.type === "error") messages.push(`WGSL ${message.lineNum}:${message.linePos}: ${message.message}`);
      } catch {
      } finally {
        clearTimeout(timer);
      }
    }
    const detail = messages.length ? "\n" + messages.join("\n") : "";
    const error = new Error(gpuErrorMessage(cause, `${descriptor.label || "VKF"}: ${kind} pipeline ${entries}`) + detail, { cause });
    error.name = "GPUStartupError";
    error.reason = cause?.reason;
    error.entryPoint = entries;
    throw error;
  }
}
async function createOptionalGpuPipeline(device, kind, descriptor, onWarning = console.warn) {
  try {
    return await createCheckedGpuPipeline(device, kind, descriptor);
  } catch (error) {
    if (error.cause?.name !== "GPUPipelineError") throw error;
    onWarning(gpuErrorMessage(error, "Optional acceleration unavailable; using the portable GPU path"));
    return null;
  }
}

// runtime-wheel-44/vf-physics-transport-core-reference.mjs
var FNV_OFFSET = 2166136261;
var FNV_PRIME = 16777619;
var PERCEPTUAL_CHANNELS = /* @__PURE__ */ new Set([
  "color",
  "texture",
  "mesh",
  "sound",
  "opacity",
  "sprite",
  "particleEffect"
]);
var hashBytes = (values) => {
  let hash = FNV_OFFSET;
  for (const value of values) {
    hash ^= value;
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};
var requireVector = (name, value) => {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) {
    throw new TypeError(`${name} must be a finite three-vector`);
  }
  return Object.freeze([...value]);
};
function hashPhysicsStateBufferReference(state) {
  let hash = FNV_OFFSET;
  const physicalChannels = state.channels ? Object.keys(state.channels).sort().map((name) => state.channels[name]) : [];
  for (const values of [state.positions, state.velocities, ...physicalChannels]) {
    const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
    for (const value of bytes) {
      hash ^= value;
      hash = Math.imul(hash, FNV_PRIME);
    }
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
function createTransportPolylineBoundaryPacketReference({
  points,
  stableVertexIds = null,
  approximationTolerance = 0,
  orientation = "left-to-right-solid-below"
} = {}) {
  if (!Array.isArray(points) && !ArrayBuffer.isView(points) || points.length < 4 || points.length % 2 !== 0 || !Array.from(points).every(Number.isFinite)) {
    throw new TypeError("Transport polyline boundary points must contain finite 2D vertices");
  }
  if (orientation !== "left-to-right-solid-below") {
    throw new RangeError("Transport polyline boundary orientation is unsupported");
  }
  if (!Number.isFinite(approximationTolerance) || approximationTolerance < 0) {
    throw new RangeError("Transport polyline approximation tolerance must be nonnegative");
  }
  const vertices = Float32Array.from(points);
  const vertexCount = vertices.length / 2;
  for (let vertex = 1; vertex < vertexCount; vertex += 1) {
    if (!(vertices[vertex * 2] > vertices[(vertex - 1) * 2])) {
      throw new RangeError("Transport solid-below polyline x coordinates must strictly increase");
    }
  }
  const minimumX = vertices[0];
  const maximumX = vertices[(vertexCount - 1) * 2];
  const uniformStepX = (maximumX - minimumX) / (vertexCount - 1);
  let maximumUniformXError = 0;
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    maximumUniformXError = Math.max(
      maximumUniformXError,
      Math.abs(vertices[vertex * 2] - (minimumX + vertex * uniformStepX))
    );
  }
  const uniformXTolerance = Math.max(
    1e-7,
    16 * Number.EPSILON * Math.max(1, Math.abs(minimumX), Math.abs(maximumX))
  );
  const uniformX = maximumUniformXError <= uniformXTolerance;
  const ids = stableVertexIds === null ? Array.from({ length: vertexCount }, (_, index) => index) : Array.from(stableVertexIds);
  if (ids.length !== vertexCount || !ids.every((value, index) => Number.isSafeInteger(value) && value >= 0 && (index === 0 || value > ids[index - 1]))) {
    throw new TypeError("Transport polyline stable vertex IDs must be unique ascending integers");
  }
  const stateHash = hashBytes(new Uint8Array(vertices.buffer));
  return Object.freeze({
    kind: "transport-polyline-boundary-packet-reference:v1",
    dimension: 2,
    orientation,
    openEnds: true,
    vertexCount,
    segmentCount: vertexCount - 1,
    minimumX,
    maximumX,
    uniformX,
    uniformStepX,
    maximumUniformXError,
    stableVertexIds: Object.freeze(ids),
    stableSegmentIds: Object.freeze(Array.from(
      { length: vertexCount - 1 },
      (_, index) => index
    )),
    approximationTolerance,
    stateHash,
    copyVertices: () => vertices.slice()
  });
}
var TRANSPORT_POLYLINE_SWEEP_EPSILON = 256 * Number.EPSILON;
function createPhysicsStateBufferReference({
  kind,
  seed = 0,
  count,
  precision = "f32",
  affineComponents = 0,
  includeIds = false,
  gravity = [0, 0, -9.81],
  timeStep,
  conserved = null,
  adapter = "unspecified",
  channels = {}
}) {
  if (!Number.isInteger(count) || count <= 0) throw new RangeError("Physics state buffer count must be positive");
  if (precision !== "f32" && precision !== "f64") throw new RangeError("Physics state buffer precision must be f32 or f64");
  if (!Number.isFinite(timeStep) || timeStep <= 0) throw new RangeError("Physics state buffer timestep must be positive");
  const ArrayType = precision === "f64" ? Float64Array : Float32Array;
  const positions = new ArrayType(count * 3);
  const velocities = new ArrayType(count * 3);
  const affine = affineComponents ? new ArrayType(count * affineComponents) : null;
  const ids = includeIds ? new Uint32Array(count) : null;
  if (!channels || typeof channels !== "object" || Array.isArray(channels)) {
    throw new TypeError("Physics state buffer channels must be a named record");
  }
  const channelSchema = {};
  const channelVectors = {};
  const channelConservation = {};
  for (const name of Object.keys(channels).sort()) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      throw new TypeError("Physics state buffer channel names must be identifiers");
    }
    if (PERCEPTUAL_CHANNELS.has(name)) {
      throw new TypeError(`Physics state buffer channel ${name} belongs in an Embedding`);
    }
    const descriptor = channels[name];
    if (!descriptor || typeof descriptor !== "object" || Array.isArray(descriptor)) {
      throw new TypeError(`Physics state buffer channel ${name} must be a descriptor`);
    }
    const components = descriptor.components ?? 1;
    if (!Number.isInteger(components) || components <= 0) {
      throw new RangeError(`Physics state buffer channel ${name} components must be positive`);
    }
    const conservation = descriptor.conservation ?? "intensive";
    if (!["intensive", "extensive"].includes(conservation)) {
      throw new RangeError(`Physics state buffer channel ${name} conservation must be intensive or extensive`);
    }
    if (conservation === "extensive" && components !== 1) {
      throw new RangeError(`Physics state buffer extensive channel ${name} must be scalar`);
    }
    const fallback = descriptor.default ?? 0;
    const defaults = Array.isArray(fallback) || ArrayBuffer.isView(fallback) ? Array.from(fallback) : new Array(components).fill(fallback);
    if (defaults.length !== components || !defaults.every(Number.isFinite)) {
      throw new TypeError(`Physics state buffer channel ${name} default must match its components`);
    }
    const values = descriptor.values ?? Array.from(
      { length: count * components },
      (_, index) => defaults[index % components]
    );
    if (!Array.isArray(values) && !ArrayBuffer.isView(values) || values.length !== count * components || !Array.from(values).every(Number.isFinite)) {
      throw new TypeError(`Physics state buffer channel ${name} values must align with the entity axis`);
    }
    if (conservation === "extensive" && Array.from(values).some((value) => value < 0)) {
      throw new RangeError(`Physics state buffer extensive channel ${name} must be nonnegative`);
    }
    const vector = new ArrayType(values);
    channelSchema[name] = Object.freeze({
      components,
      conservation,
      default: Object.freeze(defaults)
    });
    channelVectors[name] = vector;
    if (conservation === "extensive") {
      const total = Array.from(vector).reduce((sum, value) => sum + value, 0);
      channelConservation[name] = {
        initial: total,
        inflow: 0,
        outflow: 0,
        total,
        error: 0
      };
    }
  }
  const perElement = conserved?.perElement ?? 0;
  const state = {
    kind,
    seed: seed >>> 0,
    count,
    positions,
    velocities,
    affineComponents,
    channelSchema: Object.freeze(channelSchema),
    channels: channelVectors,
    channelConservation,
    gravity: requireVector("Physics state buffer gravity", gravity),
    timeStep,
    steps: 0,
    transport: Object.freeze({ core: "transport-core-reference:v1", adapter }),
    conservation: {
      name: conserved?.name ?? null,
      perElement,
      initial: perElement * count,
      inflow: 0,
      outflow: 0,
      total: perElement * count,
      error: 0
    }
  };
  if (affine) state.affine = affine;
  if (ids) state.ids = ids;
  state.vectorBytes = positions.byteLength + velocities.byteLength + (affine?.byteLength ?? 0) + (ids?.byteLength ?? 0) + Object.values(channelVectors).reduce((bytes, values) => bytes + values.byteLength, 0);
  state.stateHash = hashPhysicsStateBufferReference(state);
  return state;
}
function createTransportBoxReference({ minimum, maximum, openFaces = [] }) {
  const open = Object.freeze([...openFaces]);
  return Object.freeze({
    minimum: requireVector("transport box minimum", minimum),
    maximum: requireVector("transport box maximum", maximum),
    openFaces: open,
    openTop: open.includes("maximum-z")
  });
}
function createTransportSpatialGridReference({ size, cellSize, origin }) {
  const scalarSize = Array.isArray(size) ? null : size;
  const dimensions = Array.isArray(size) ? size : [size, size, size];
  if (dimensions.length !== 3 || !dimensions.every((value) => Number.isInteger(value) && value > 0)) {
    throw new RangeError("transport spatial grid size must contain three positive integers");
  }
  const frozenSize = Object.freeze([...dimensions]);
  const frozenOrigin = requireVector("transport grid origin", origin);
  const key = (position) => {
    const coordinate = position.map((value, axis) => Math.max(0, Math.min(
      frozenSize[axis] - 1,
      Math.floor((value - frozenOrigin[axis]) / cellSize)
    )));
    return (coordinate[2] * frozenSize[1] + coordinate[1]) * frozenSize[0] + coordinate[0];
  };
  const neighborKeys = (position) => {
    const coordinate = position.map((value, axis) => Math.max(0, Math.min(
      frozenSize[axis] - 1,
      Math.floor((value - frozenOrigin[axis]) / cellSize)
    )));
    const keys = [];
    for (let dz = -1; dz <= 1; dz += 1) for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const cell = [coordinate[0] + dx, coordinate[1] + dy, coordinate[2] + dz];
        if (cell.some((value, axis) => value < 0 || value >= frozenSize[axis])) continue;
        keys.push((cell[2] * frozenSize[1] + cell[1]) * frozenSize[0] + cell[0]);
      }
    }
    return keys;
  };
  return Object.freeze({
    size: scalarSize ?? frozenSize,
    dimensions: frozenSize,
    cellSize,
    origin: frozenOrigin,
    key,
    neighborKeys
  });
}

// runtime-wheel-44/vf-physics-liquid-local-particle-reference.mjs
var EPSILON = 1e-12;
var NEIGHBOR_CELL_OFFSETS = Object.freeze(Array.from({ length: 27 }, (_, index) => {
  const dx = index % 3 - 1;
  const dy = Math.floor(index / 3) % 3 - 1;
  const dz = Math.floor(index / 9) - 1;
  return Object.freeze([dx, dy, dz]);
}));
var requirePositiveFinite = (name, value) => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be positive`);
  }
  return value;
};
var requireNonnegativeFinite = (name, value) => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be nonnegative`);
  }
  return value;
};
var requireDimension = (dimension) => {
  if (dimension !== 2 && dimension !== 3) {
    throw new RangeError("local particle Liquid dimension must be two or three");
  }
  return dimension;
};
var axesForDimension = (dimension) => dimension === 2 ? Object.freeze([0, 2]) : Object.freeze([0, 1, 2]);
var requireAlignedDimensionVector = (name, values, dimension, count = null) => {
  if (!Array.isArray(values) && !ArrayBuffer.isView(values) || values.length % dimension !== 0 || !Array.from(values).every(Number.isFinite)) {
    throw new TypeError(`${name} must be a finite vector aligned to ${dimension} components`);
  }
  const inferredCount = values.length / dimension;
  if (count !== null && inferredCount !== count) {
    throw new RangeError(`${name} must contain ${count} aligned elements`);
  }
  return inferredCount;
};
function expandDimensionVector(values, dimension) {
  if (dimension === 3) return Float64Array.from(values);
  const expanded = new Float64Array(values.length / 2 * 3);
  for (let element = 0; element < values.length / 2; element += 1) {
    expanded[element * 3] = values[element * 2];
    expanded[element * 3 + 2] = values[element * 2 + 1];
  }
  return expanded;
}
var cellCoordinate = (value, cellSize) => Math.floor(value / cellSize);
var cellKey = (x, y, z) => `${x},${y},${z}`;
function buildDeterministicBuckets(positions, count, cellSize) {
  const buckets = /* @__PURE__ */ new Map();
  for (let particle = 0; particle < count; particle += 1) {
    const offset = particle * 3;
    const key = cellKey(
      cellCoordinate(positions[offset], cellSize),
      cellCoordinate(positions[offset + 1], cellSize),
      cellCoordinate(positions[offset + 2], cellSize)
    );
    const bucket = buckets.get(key);
    if (bucket) bucket.push(particle);
    else buckets.set(key, [particle]);
  }
  return buckets;
}
function queryDeterministicBucketNeighbors(positions, particle, supportRadius, supportRadiusSquared, buckets) {
  const offset = particle * 3;
  const px = positions[offset];
  const py = positions[offset + 1];
  const pz = positions[offset + 2];
  const cx = cellCoordinate(px, supportRadius);
  const cy = cellCoordinate(py, supportRadius);
  const cz = cellCoordinate(pz, supportRadius);
  const neighbors = [];
  for (const [dx, dy, dz] of NEIGHBOR_CELL_OFFSETS) {
    const bucket = buckets.get(cellKey(cx + dx, cy + dy, cz + dz));
    if (!bucket) continue;
    for (const candidate of bucket) {
      const candidateOffset = candidate * 3;
      const rx = px - positions[candidateOffset];
      const ry = py - positions[candidateOffset + 1];
      const rz = pz - positions[candidateOffset + 2];
      if (rx * rx + ry * ry + rz * rz <= supportRadiusSquared * (1 + 16 * Number.EPSILON)) {
        neighbors.push(candidate);
      }
    }
  }
  neighbors.sort((left, right) => left - right);
  return neighbors;
}
function liquidWendlandC2KernelReference(distance, supportRadius, dimension = 3) {
  requireNonnegativeFinite("liquid kernel distance", distance);
  requirePositiveFinite("liquid support radius", supportRadius);
  requireDimension(dimension);
  if (distance >= supportRadius) return 0;
  const q = distance / supportRadius;
  const oneMinusQ = 1 - q;
  const normalization = dimension === 2 ? 7 / (Math.PI * supportRadius ** 2) : 21 / (2 * Math.PI * supportRadius ** 3);
  return normalization * oneMinusQ ** 4 * (1 + 4 * q);
}
function calibrateUniformLocalLiquidParticleMassReference({
  dimension = 3,
  spacing,
  supportRadius,
  restDensity,
  lattice = "cartesian"
} = {}) {
  requireDimension(dimension);
  requirePositiveFinite("liquid lattice spacing", spacing);
  requirePositiveFinite("liquid support radius", supportRadius);
  requirePositiveFinite("liquid rest density", restDensity);
  if (lattice !== "cartesian" && (lattice !== "hexagonal" || dimension !== 2)) throw new Error("Unsupported liquid calibration lattice");
  const rowScale = lattice === "hexagonal" ? Math.sqrt(3) / 2 : 1;
  const extent = Math.ceil(supportRadius / (spacing * rowScale));
  let kernelSum = 0;
  for (let z = dimension === 2 ? 0 : -extent; z <= (dimension === 2 ? 0 : extent); z += 1) {
    for (let y = -extent; y <= extent; y += 1) for (let x = -extent; x <= extent; x += 1) {
      const distance = spacing * Math.hypot(x + (lattice === "hexagonal" ? Math.abs(y) % 2 * 0.5 : 0), y * rowScale, z);
      kernelSum += liquidWendlandC2KernelReference(distance, supportRadius, dimension);
    }
  }
  const nominalParticleMeasure = spacing ** dimension * rowScale;
  const kernelPartition = nominalParticleMeasure * kernelSum;
  const particleMeasure = 1 / kernelSum;
  return Object.freeze({
    kind: "uniform-local-liquid-particle-mass-calibration-reference:v1",
    dimension,
    spacing,
    supportRadius,
    restDensity,
    kernelPartition,
    nominalParticleMeasure,
    particleMeasure,
    particleMass: restDensity * particleMeasure
  });
}
function createAkinciLiquidSolidBoundaryReference({
  dimension = 3,
  positions,
  velocities = null,
  volumes = null,
  supportRadius,
  closedPolygon = null,
  closedPolygons = null
} = {}) {
  requireDimension(dimension);
  const count = requireAlignedDimensionVector("solid boundary positions", positions, dimension);
  if (count === 0) throw new RangeError("solid boundary positions must not be empty");
  requirePositiveFinite("solid boundary support radius", supportRadius);
  const boundaryPositions = expandDimensionVector(positions, dimension);
  const boundaryVelocities = velocities === null ? new Float64Array(count * 3) : expandDimensionVector(velocities, dimension);
  if (velocities !== null) {
    requireAlignedDimensionVector("solid boundary velocities", velocities, dimension, count);
  }
  let boundaryVolumes;
  if (volumes !== null) {
    if (!Array.isArray(volumes) && !ArrayBuffer.isView(volumes) || volumes.length !== count || !Array.from(volumes).every((value) => Number.isFinite(value) && value > 0)) {
      throw new TypeError(`solid boundary volumes must contain ${count} positive values`);
    }
    boundaryVolumes = Float64Array.from(volumes);
  } else {
    const buckets = buildDeterministicBuckets(boundaryPositions, count, supportRadius);
    const supportRadiusSquared = supportRadius ** 2;
    boundaryVolumes = new Float64Array(count);
    for (let boundary = 0; boundary < count; boundary += 1) {
      const neighbors = queryDeterministicBucketNeighbors(
        boundaryPositions,
        boundary,
        supportRadius,
        supportRadiusSquared,
        buckets
      );
      const offset = boundary * 3;
      let kernelSum = 0;
      for (const neighbor of neighbors) {
        const neighborOffset = neighbor * 3;
        kernelSum += liquidWendlandC2KernelReference(
          Math.hypot(
            boundaryPositions[offset] - boundaryPositions[neighborOffset],
            boundaryPositions[offset + 1] - boundaryPositions[neighborOffset + 1],
            boundaryPositions[offset + 2] - boundaryPositions[neighborOffset + 2]
          ),
          supportRadius,
          dimension
        );
      }
      boundaryVolumes[boundary] = 1 / Math.max(kernelSum, EPSILON);
    }
  }
  const spatialBuckets = buildDeterministicBuckets(boundaryPositions, count, supportRadius);
  if (closedPolygon !== null && closedPolygons !== null) {
    throw new TypeError("use closedPolygon or closedPolygons, not both");
  }
  const polygonInputs = closedPolygons ?? (closedPolygon === null ? [] : [closedPolygon]);
  const polygons = [];
  for (const polygonInput of polygonInputs) {
    if (dimension !== 2) {
      throw new TypeError("closed solid boundary polygon is available only in two dimensions");
    }
    const polygonCount = requireAlignedDimensionVector(
      "closed solid boundary polygon",
      polygonInput,
      2
    );
    if (polygonCount < 3) throw new RangeError("closed solid boundary polygon needs three points");
    polygons.push(Float64Array.from(polygonInput));
  }
  return Object.freeze({
    kind: "akinci-liquid-solid-boundary-reference:v1",
    count,
    dimension,
    activeAxes: axesForDimension(dimension),
    supportRadius,
    positions: boundaryPositions,
    velocities: boundaryVelocities,
    volumes: boundaryVolumes,
    spatialBuckets,
    closedPolygon: polygons.length === 1 ? polygons[0] : null,
    closedPolygons: Object.freeze(polygons),
    coupling: "volume-weighted-pressure-support",
    penaltyForce: false
  });
}

// runtime-wheel-44/vf-water-2d-stone-channel-reference.mjs
var requirePositive = (name, value) => {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
  return value;
};
var requireFinite = (name, value) => {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
  return value;
};
function createSlopedStoneChannelGeometryReference({
  minimumX = -1.5,
  maximumX = 1.7,
  minimumY = -0.24,
  bedAtStone = 0.04,
  bedSlope = -0.055,
  stoneCenterX = 0,
  stoneHalfWidth = 0.23,
  stoneHeight = 0.18,
  profileSegments = 160,
  boundarySpacing = 0.024
} = {}) {
  requireFinite("channel minimum x", minimumX);
  requireFinite("channel maximum x", maximumX);
  requireFinite("channel minimum y", minimumY);
  requireFinite("channel bed height", bedAtStone);
  requireFinite("channel bed slope", bedSlope);
  requireFinite("stone center x", stoneCenterX);
  requirePositive("stone half width", stoneHalfWidth);
  requirePositive("stone height", stoneHeight);
  requirePositive("channel boundary spacing", boundarySpacing);
  if (maximumX <= minimumX) throw new RangeError("channel x extent must increase");
  if (!Number.isSafeInteger(profileSegments) || profileSegments < 32 || profileSegments > 4096) {
    throw new RangeError("channel profile segments must be an integer from 32 through 4096");
  }
  if (stoneCenterX - stoneHalfWidth <= minimumX || stoneCenterX + stoneHalfWidth >= maximumX) {
    throw new RangeError("stone must be strictly inside the open channel");
  }
  const bedHeightAt = (x) => bedAtStone + bedSlope * (x - stoneCenterX);
  const stoneHeightAt = (x) => {
    const q = (x - stoneCenterX) / stoneHalfWidth;
    if (Math.abs(q) >= 1) return 0;
    const cap = (1 - q * q) ** 2;
    const asymmetry = 1 - 0.09 * q + 0.035 * (2 * q * q - 1);
    return stoneHeight * cap * asymmetry;
  };
  const surfaceHeightAt = (x) => bedHeightAt(x) + stoneHeightAt(x);
  const surface = [];
  for (let segment = 0; segment <= profileSegments; segment += 1) {
    const x = minimumX + (maximumX - minimumX) * segment / profileSegments;
    surface.push(x, surfaceHeightAt(x));
  }
  const closedSolidPolygon = Float64Array.from([
    ...surface,
    maximumX,
    minimumY,
    minimumX,
    minimumY
  ]);
  const stoneProfile = [];
  const stoneSegments = Math.max(
    32,
    Math.ceil(profileSegments * stoneHalfWidth * 2 / (maximumX - minimumX))
  );
  for (let segment = 0; segment <= stoneSegments; segment += 1) {
    const x = stoneCenterX - stoneHalfWidth + stoneHalfWidth * 2 * segment / stoneSegments;
    stoneProfile.push(x, surfaceHeightAt(x));
  }
  const boundarySamples = [];
  const denseCount = Math.max(
    profileSegments * 4,
    Math.ceil((maximumX - minimumX) / boundarySpacing) * 4
  );
  const dense = [];
  let totalLength = 0;
  for (let sample = 0; sample <= denseCount; sample += 1) {
    const x = minimumX + (maximumX - minimumX) * sample / denseCount;
    const y = surfaceHeightAt(x);
    if (dense.length > 0) {
      const previous = dense[dense.length - 1];
      totalLength += Math.hypot(x - previous.x, y - previous.y);
    }
    dense.push({ x, y, arc: totalLength });
  }
  const sampleAtArc = (arc) => {
    let low = 0;
    let high = dense.length - 1;
    while (low + 1 < high) {
      const middle = low + high >> 1;
      if (dense[middle].arc < arc) low = middle;
      else high = middle;
    }
    const first = dense[low];
    const second = dense[high];
    const width = Math.max(Number.EPSILON, second.arc - first.arc);
    const t = Math.max(0, Math.min(1, (arc - first.arc) / width));
    return {
      x: first.x + (second.x - first.x) * t,
      y: first.y + (second.y - first.y) * t
    };
  };
  const boundaryCount = Math.ceil(totalLength / boundarySpacing) + 1;
  for (let sample = 0; sample < boundaryCount; sample += 1) {
    const center = sampleAtArc(totalLength * sample / (boundaryCount - 1));
    const before = sampleAtArc(Math.max(
      0,
      totalLength * sample / (boundaryCount - 1) - boundarySpacing * 0.2
    ));
    const after = sampleAtArc(Math.min(
      totalLength,
      totalLength * sample / (boundaryCount - 1) + boundarySpacing * 0.2
    ));
    const tx = after.x - before.x;
    const ty = after.y - before.y;
    const length = Math.max(Number.EPSILON, Math.hypot(tx, ty));
    const inwardX = ty / length;
    const inwardY = -tx / length;
    for (let layer = 0; layer < 2; layer += 1) {
      const depth = layer * boundarySpacing * 0.8;
      boundarySamples.push(center.x + inwardX * depth, center.y + inwardY * depth);
    }
  }
  return Object.freeze({
    kind: "sloped-stone-channel-geometry-reference:v1",
    bounds: Object.freeze({
      minimum: Object.freeze([minimumX, minimumY]),
      maximum: Object.freeze([maximumX, bedAtStone + stoneHeight + 0.48])
    }),
    minimumX,
    maximumX,
    minimumY,
    bedAtStone,
    bedSlope,
    stone: Object.freeze({
      centerX: stoneCenterX,
      halfWidth: stoneHalfWidth,
      height: stoneHeight,
      minimumX: stoneCenterX - stoneHalfWidth,
      maximumX: stoneCenterX + stoneHalfWidth,
      profile: Float64Array.from(stoneProfile)
    }),
    surface: Float64Array.from(surface),
    closedSolidPolygon,
    boundarySamples: Float64Array.from(boundarySamples),
    boundarySpacing,
    bedHeightAt,
    stoneHeightAt,
    surfaceHeightAt
  });
}

// runtime-wheel-44/vf-swept-wheel-contact-gpu.mjs
var SWEPT_WHEEL_CONTACT_WGSL = (
  /* wgsl */
  `
struct SweptHit { time:f32, normal:vec2<f32>, kind:u32 };
struct SweptMotion { position:vec2<f32>, velocity:vec2<f32> };
fn no_swept_hit()->SweptHit{return SweptHit(1.00001,vec2<f32>(0.0),0u);}
fn ray_hit(best:SweptHit,t:f32,n:vec2<f32>,d:vec2<f32>,kind:u32)->SweptHit{
  if(t>=-1.0e-6&&t<=1.0&&t<best.time&&dot(d,n)<-1.0e-9){return SweptHit(max(0.0,t),n,kind);}return best;
}
fn capsule_ray(best_input:SweptHit,p:vec2<f32>,d:vec2<f32>,a:vec2<f32>,b:vec2<f32>,r:f32)->SweptHit{
  var best=best_input;let edge=b-a;let length_edge=length(edge);let axis=edge/max(length_edge,1.0e-12);let n=vec2<f32>(-axis.y,axis.x);
  for(var side=-1.0;side<=1.0;side+=2.0){let normal=n*side;let speed=dot(d,normal);if(speed< -1.0e-9){let t=(r-dot(p-a,normal))/speed;let along=dot(p+d*t-a,axis);if(along>=0.0&&along<=length_edge){best=ray_hit(best,t,normal,d,2u);}}}
  let aa=dot(d,d);if(aa>1.0e-18){for(var end=0u;end<2u;end++){let c=select(a,b,end==1u);let v=p-c;let bb=dot(v,d);let cc=dot(v,v)-r*r;let disc=bb*bb-aa*cc;
    if(disc>=0.0){let t=(-bb-sqrt(disc))/aa;let point=p+d*t;let along=dot(point-a,axis);if((end==0u&&along<=0.0)||(end==1u&&along>=length_edge)){best=ray_hit(best,t,normalize(point-c),d,2u);}}
  }}return best;
}
fn wheel_ray(p:vec2<f32>,d:vec2<f32>,center:vec2<f32>,limit:f32,contact_radius:f32,angle:f32)->SweptHit{
  var best=no_swept_hit();for(var segment=0u;segment < RIGID_SEGMENT_COUNT;segment++){let local=baffle(segment);best=capsule_ray(best,p,d,center+rotate_local(local.xy,angle),center+rotate_local(local.zw,angle),contact_radius);}
  let v=p-center;let aa=dot(d,d);let bb=dot(v,d);let cc=dot(v,v)-limit*limit;let disc=bb*bb-aa*cc;
  if(aa>1.0e-18&&disc>=0.0){let t=(-bb+sqrt(disc))/aa;best=ray_hit(best,t,-normalize(v+d*t),d,1u);}return best;
}
fn arc_hit(best:SweptHit,point:vec2<f32>,normal:vec2<f32>,origin:vec2<f32>,delta:f32,center:vec2<f32>)->SweptHit{
  let v=origin-center;let q=point-center;let direction=select(-1.0,1.0,delta>0.0);
  if(dot(vec2<f32>(-q.y,q.x)*direction,normal)>=-1.0e-9){return best;}
  var travel=direction*atan2(v.x*q.y-v.y*q.x,dot(v,q));if(abs(travel)<1.0e-6){travel=0.0;}if(travel<0.0){travel+=6.28318530718;}
  let t=travel/max(abs(delta),1.0e-12);if(t<=1.0&&t<best.time){return SweptHit(t,normal,2u);}return best;
}
fn wheel_arc(origin:vec2<f32>,delta:f32,center:vec2<f32>,r:f32,angle:f32)->SweptHit{
  var best=no_swept_hit();let radius=length(origin-center);if(radius<1.0e-9||abs(delta)<1.0e-12){return best;}
  for(var segment=0u;segment < RIGID_SEGMENT_COUNT;segment++){
    let local=baffle(segment);let a=rotate_local(local.xy,angle);let b=rotate_local(local.zw,angle);let edge=b-a;let aa=dot(edge,edge);let axis=edge/max(length(edge),1.0e-12);let normal=vec2<f32>(-axis.y,axis.x);
    for(var side=-1.0;side<=1.0;side+=2.0){let start=a+normal*side*r;let bb=dot(start,edge);let cc=dot(start,start)-radius*radius;let disc=bb*bb-aa*cc;
      if(aa>1.0e-18&&disc>=0.0){for(var root=-1.0;root<=1.0;root+=2.0){let t=(-bb+root*sqrt(disc))/aa;if(t>=0.0&&t<=1.0){let point=start+edge*t;best=arc_hit(best,point+center,normal*side,origin,delta,center);}}}
    }
    for(var end=0u;end<2u;end++){let cap=select(a,b,end==1u);let distance=length(cap);if(distance>1.0e-9){let cosine=(radius*radius+distance*distance-r*r)/(2.0*radius*distance);
      if(abs(cosine)<=1.0){for(var root=-1.0;root<=1.0;root+=2.0){let phi=atan2(cap.y,cap.x)+root*acos(cosine);let point=vec2<f32>(cos(phi),sin(phi))*radius;let along=dot(point-a,axis);
        if((end==0u&&along<=0.0)||(end==1u&&along>=length(edge))){best=arc_hit(best,point+center,normalize(point-cap),origin,delta,center);}
      }}
    }}
  }return best;
}
fn swept_wheel_motion(origin:vec2<f32>,destination:vec2<f32>,velocity:vec2<f32>,center:vec2<f32>,limit:f32,r:f32,angle:f32)->SweptMotion{
  var p=origin;var d=destination-origin;var v=velocity;
  for(var contact=0u;contact<8u;contact++){
    if(dot(d,d)<1.0e-18){return SweptMotion(p,v);}let hit=wheel_ray(p,d,center,limit,r,angle);
    if(hit.kind==0u){return SweptMotion(p+d,v);}p+=d*hit.time;d*=1.0-hit.time;
    v-=hit.normal*min(0.0,dot(v,hit.normal));d-=hit.normal*min(0.0,dot(d,hit.normal));
    if(hit.kind==1u){
      let outward=normalize(p-center);let tangent=vec2<f32>(-outward.y,outward.x);let arc=dot(d,tangent)/limit;
      let next=wheel_arc(p,arc,center,r,angle);let fraction=min(1.0,next.time);let rotation=arc*fraction;
      p=center+rotate_local(outward*limit,rotation);
      // The rim is unilateral, not a circular velocity conveyor. Remove only
      // velocity exiting the final contact; never rotate velocity with the wall.
      let final_normal=-normalize(p-center);
      v-=final_normal*min(0.0,dot(v,final_normal));
      if(next.kind==0u){return SweptMotion(p,v);}
      let final_tangent=rotate_local(tangent,rotation);d=final_tangent*(arc*limit*(1.0-fraction));p+=next.normal*1.0e-7;
      v-=next.normal*min(0.0,dot(v,next.normal));d-=next.normal*min(0.0,dot(d,next.normal));
    }else{p+=hit.normal*1.0e-7;}
  }
  // Fail closed at a singular multi-contact: never consume an unchecked tail.
  return SweptMotion(p,vec2<f32>(0.0));
}
fn swept_wheel_rotation(p:vec2<f32>,v:vec2<f32>,center:vec2<f32>,r:f32,old_angle:f32,delta:f32,elapsed:f32)->SweptMotion{
  let hit=wheel_arc(p,-delta,center,r,old_angle);if(hit.kind==0u){return SweptMotion(p,v);}
  let normal=rotate_local(hit.normal,delta);let position=center+rotate_local(p-center,delta*(1.0-hit.time))+normal*1.0e-7;
  // Positional projection is not a velocity source. A deep correction could
  // otherwise inject far more speed than the rigid wheel actually has.
  let angular_velocity=delta/max(elapsed,1.0e-6);
  let arm=position-center;
  let surface=angular_velocity*vec2<f32>(-arm.y,arm.x);
  return SweptMotion(position,v+normal*max(0.0,dot(surface-v,normal)));
}
`
);

// runtime-wheel-44/vf-dense-contact-wgsl.mjs
var DENSE_CONTACT_WGSL = (
  /* wgsl */
  `
override DUAL_PREDICTED_CONTACTS=false;
override DENSE_NONLINEAR_RIM=false;
fn dense_row(i:u32,k:u32)->u32{return i*128u+24u+k*3u;}
fn dense_add(i:u32,j:u32,n:vec2<f32>,gamma:f32,mu:f32,surface:vec2<f32>,feature:u32){
  let k=motion_actors[i*128u+4u].x;if(k>=32u){atomicOr(&motion_control[6],16u);return;}
  let own=motion_state(i);var other=surface;if(j!=0xffffffffu){other=motion_state(j).zw;}
  let a=dense_row(i,k);let t=vec2<f32>(-n.y,n.x);let v=own.zw-other;
  motion_actors[a]=vec4<u32>(j,bitcast<u32>(n.x),bitcast<u32>(n.y),bitcast<u32>(mu));
  motion_actors[a+1u]=bitcast<vec4<u32>>(vec4<f32>(0.0,0.0,0.0,gamma-dot(v,n)));
  let beta=gamma+select(0.0,dot(surface,n),j==0xffffffffu);
  motion_actors[a+2u]=vec4<u32>(bitcast<u32>(beta),feature,0u,bitcast<u32>(-dot(v,t)));
  motion_actors[i*128u+4u].x=k+1u;
}
@compute @workgroup_size(1) fn dense_begin(){atomicStore(&motion_control[33],0u);atomicStore(&motion_control[34],1u);}
@compute @workgroup_size(128) fn dense_build(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}
  let s=motion_state(i);motion_actors[i*128u+2u]=bitcast<vec4<u32>>(s);motion_actors[i*128u+4u]=vec4<u32>(0u);
  let h=max(motion_value(8),1.0e-8);let diameter=2.0*motion.minimum.z;let reach=2.0*motion_value(5)*h+8.0*motion.material.w;let cell=motion_cell(s.xy);
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=cell+vec2<i32>(x,y);if(!motion_valid(c)){continue;}let b=motion_bucket(c);let count=min(atomicLoad(&motion_cells[b]),motion.grid.z);
    for(var slot=0u;slot<count;slot++){let j=atomicLoad(&motion_items[b*motion.grid.z+slot]);if(j<=i){continue;}let other=motion_state(j);let sep=motion_separation(i,j);let d=motion_length(sep);if(d>diameter+reach||d<1.0e-12){continue;}
      // Include nearby nonclosing rows too: an impulse from another contact
      // can turn a formerly separating pair into the next blocking impact.
      // This proposal graph still does not replace complete swept admission.
      let separation=motion_separation_parts(i,j);let gap=motion_pair_gap_parts(separation);let n=sep/d;
      // Use the same compensated support plane as the primal velocity slack.
      // A rounded unit normal cannot safely reuse an unscaled radial gap.
      // D-diameter-epsilon*D >= reserve is exactly D >= this padded radius.
      let epsilon=0.00000095367431640625;let buffer=(epsilon*diameter+motion_solve_reserve())/(1.0-epsilon);
      let gamma=-motion_plane_gap_parts(separation,n,-diameter,buffer)/h;
      // Proposal active-set policy only. Every near-touching pair is retained,
      // even when separating. Distant free-predictor-safe rows may be added on
      // subsequent events; the COMPLETE swept graph still owns admission.
      if(DUAL_PREDICTED_CONTACTS&&motion.grid.w==6u&&gap>8.0*motion.material.w&&dot(sep/d,s.zw-other.zw)>gamma+motion.material.w/h){continue;}
      let mu=select(0.0,motion.material.y,d<=diameter+motion.material.w*8.0);dense_add(i,j,n,gamma,mu,vec2<f32>(0.0),0u);
    }
  }}
  let offset=s.xy-motion.wheel.xy;let r=motion_length(offset);let clearance=motion.minimum.z+WHEEL_BAR_HALF_WIDTH+motion_reserve();
  // Liquid uses the exact circular barrier, not an additional tangent-plane
  // barrier. Counting both produces artificial normal work at a wet rim.
  if(!DENSE_NONLINEAR_RIM&&(motion.material.y>0.0||motion.grid.w==6u)&&r>=WHEEL_RADIUS-clearance-reach){var n=-offset/max(r,1.0e-20);
    // Tangent velocity changes during the solve. Do not bake the FREE tangent
    // into a linear row that can exclude the safe stationary trajectory.
    var gamma=(motion_solve_reserve()-motion_rim_gap_parts(motion_offset_parts(motion_position_parts(i,0.0))))/h;
    if(motion.grid.w==6u){let endpoint=motion_offset_parts(motion_position_parts(i,h));n=-endpoint.xy/max(motion_length(endpoint.xy),1.0e-20);let current=motion_offset_parts(motion_position_parts(i,0.0));let reserve=motion_boundary_solve_reserve(motion_rim_gap_parts(current));gamma=-motion_plane_gap_parts(current,n,WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH,motion_rim_error()+reserve)/h;}
    dense_add(i,0xffffffffu,n,gamma,motion.material.z,vec2<f32>(0.0),1u);}
  let angle=motion_value(1);let local=motion_rotate(offset,-angle);let omega=motion_value(3);
  for(var k=0u;k<motion.counts.w;k++){let bar=baffle(k);let edge=bar.zw-bar.xy;let closest=bar.xy+edge*clamp(dot(local-bar.xy,edge)/max(dot(edge,edge),1.0e-20),0.0,1.0);let sep=local-closest;let d=motion_length(sep);let reach_bar=(motion_value(5)+abs(omega)*max(motion_length(bar.xy),motion_length(bar.zw)))*h+8.0*motion.material.w;
    if(d>clearance+reach_bar||d<1.0e-12){continue;}let n=motion_rotate(sep/d,angle);let a=motion_rotate(bar.xy,angle);let b=motion_rotate(bar.zw,angle);let point=motion_rotate(closest,angle);let surface=omega*vec2<f32>(-point.y,point.x);
    if(motion.grid.w==6u){
      // Signed normal curvature, not a global |q''| penalty. In the baffle
      // frame q=R(-omega*t)(x+v*t), q''(0)=-2 omega Jv-omega^2 x.
      // |q'''| <= B. Bound its cubic remainder by B*h*t^2/6, then
      // require the two nonconstant Bernstein coefficients of that quadratic
      // lower bound to be nonnegative. Both rows are affine in the unknown v.
      let raw_gap=motion_bar_gap_parts(motion_offset_parts(motion_position_parts(i,0.0)),angle,bar);let gap=raw_gap-motion_boundary_solve_reserve(raw_gap);
      let twist=omega*vec2<f32>(-offset.y,offset.x);let initial=dot(n,twist);
      let speed=max(motion_value(5),abs(omega)*WHEEL_RADIUS);let third=3.0*omega*omega*speed+abs(omega*omega*omega)*(WHEEL_RADIUS+speed*h);
      let curved=n+omega*h*vec2<f32>(-n.y,n.x);
      dense_add(i,0xffffffffu,n,initial-2.0*gap/h,0.0,vec2<f32>(0.0),2u+k);
      dense_add(i,0xffffffffu,curved,initial+0.5*omega*omega*h*dot(n,offset)-gap/h+third*h*h/6.0,0.0,vec2<f32>(0.0),9u+k);
      continue;
    }
    let va=dot(omega*vec2<f32>(-a.y,a.x),n)+.5*omega*omega*motion_length(a)*h-(dot(offset-a,n)-clearance-motion_bar_error(bar))/h;
    let vb=dot(omega*vec2<f32>(-b.y,b.x),n)+.5*omega*omega*motion_length(b)*h-(dot(offset-b,n)-clearance-motion_bar_error(bar))/h;
    var gamma=select(max(va,vb)-dot(surface,n),(motion_solve_reserve()-motion_bar_gap_parts(motion_offset_parts(motion_position_parts(i,0.0)),angle,bar))/h,omega==0.0);
    if(motion.grid.w==2u||motion.grid.w==3u||motion.grid.w==4u){let twist=omega*vec2<f32>(-offset.y,offset.x);gamma=dot(twist-surface,n)+0.5*motion_value(53)*h+(motion_solve_reserve()-motion_bar_gap_parts(motion_offset_parts(motion_position_parts(i,0.0)),angle,bar))/h;}
    dense_add(i,0xffffffffu,n,gamma,motion.schedule.w,surface,2u+k);
  }
}
fn dense_incident(i:u32,number:u32,row:u32){if(number>=64u){atomicOr(&motion_control[6],32u);return;}motion_actors[i*128u+8u+number/4u][number%4u]=row;}
@compute @workgroup_size(128) fn dense_links(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}var total=0u;let own_count=motion_actors[i*128u+4u].x;
  for(var k=0u;k<own_count;k++){dense_incident(i,total,i*32u+k);total++;}
  let cell=motion_cell(motion_state(i).xy);
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=cell+vec2<i32>(x,y);if(!motion_valid(c)){continue;}let b=motion_bucket(c);let count=min(atomicLoad(&motion_cells[b]),motion.grid.z);
    for(var slot=0u;slot<count;slot++){let j=atomicLoad(&motion_items[b*motion.grid.z+slot]);if(j>=i){continue;}let rows=motion_actors[j*128u+4u].x;for(var k=0u;k<rows;k++){if(motion_actors[dense_row(j,k)].x==i){dense_incident(i,total,j*32u+k);total++;}}}
  }}
  motion_actors[i*128u+4u].y=total;atomicMax(&motion_control[34],total);
}

@compute @workgroup_size(1) fn dense_direction(){atomicStore(&motion_control[33],0u);}
@compute @workgroup_size(1) fn dense_solution(){atomicStore(&motion_control[33],1u);}
@compute @workgroup_size(1) fn dense_full_solution(){atomicStore(&motion_control[33],2u);}
@compute @workgroup_size(128) fn dense_gather(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}var dv=vec2<f32>(0.0);let count=motion_actors[i*128u+4u].y;let mode=atomicLoad(&motion_control[33]);
 for(var k=0u;k<count;k++){let id=motion_actors[i*128u+8u+k/4u][k%4u];let owner=id/32u;let a=dense_row(owner,id%32u);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let t=vec2<f32>(-n.y,n.x);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);let friction=bitcast<vec4<f32>>(motion_actors[a+2u]);var impulse=n*select(p.y,p.x,mode!=0u&&mode!=3u);if(mode==2u||mode==3u){impulse+=t*friction.z;}dv+=select(-1.0,1.0,owner==i)*impulse;}
 motion_actors[i*128u+3u]=bitcast<vec4<u32>>(vec4<f32>(dv,0.0,0.0));
}
fn dense_relative(i:u32,row:vec4<u32>)->vec2<f32>{var dv=bitcast<vec4<f32>>(motion_actors[i*128u+3u]).xy;if(row.x!=0xffffffffu){dv-=bitcast<vec4<f32>>(motion_actors[row.x*128u+3u]).xy;}return dv;}
@compute @workgroup_size(128) fn dense_start(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);let other=bitcast<vec4<f32>>(motion_actors[a+2u]);let residual=p.w-dot(n,dense_relative(i,row));let diag=select(2.0,1.0,row.x==0xffffffffu);let z=select(0.0,residual/diag,p.x>0.0||residual>0.0);motion_actors[a+1u]=bitcast<vec4<u32>>(vec4<f32>(p.x,z,residual,p.w));motion_actors[a+2u]=bitcast<vec4<u32>>(vec4<f32>(z,0.0,other.z,other.w));}
}
var<workgroup> dense_sums:array<vec2<f32>,128>;
@compute @workgroup_size(128) fn dense_dot(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 let i=gid.x;var sum=vec2<f32>(0.0);if(i<motion.counts.x&&motion_value(0)>0.0){let count=motion_actors[i*128u+4u].x;for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);var q=bitcast<vec4<f32>>(motion_actors[a+2u]);let ap=dot(n,dense_relative(i,row))+p.y*1.0e-8;q.y=ap;motion_actors[a+2u]=bitcast<vec4<u32>>(q);sum+=vec2<f32>(p.z*q.x,p.y*ap);}}
 dense_sums[lane]=sum;workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){dense_sums[lane]+=dense_sums[lane+width];}workgroupBarrier();}if(lane==0u){motion_actors[group.x*128u+6u]=bitcast<vec4<u32>>(vec4<f32>(dense_sums[0],0.0,0.0));}
}
fn dense_totals()->vec2<f32>{var total=vec2<f32>(0.0);for(var k=0u;k<(motion.counts.x+127u)/128u;k++){total+=bitcast<vec4<f32>>(motion_actors[k*128u+6u]).xy;}return total;}
@compute @workgroup_size(1) fn dense_start_control(){atomicStore(&motion_dispatch_args[3],atomicLoad(&motion_dispatch_args[0]));}
@compute @workgroup_size(1) fn dense_alpha(){let total=dense_totals();let active_work=total.x>1.0e-12&&total.y>1.0e-24;motion_store(36,select(0.0,max(0.0,total.x)/max(total.y,1.0e-30),active_work));motion_store(38,total.x);motion_store(40,1.0);atomicStore(&motion_control[35],0u);if(!active_work){atomicStore(&motion_dispatch_args[3],0u);}}
@compute @workgroup_size(128) fn dense_bounds(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;let alpha=motion_value(36);for(var k=0u;k<count;k++){let a=dense_row(i,k);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);if(p.y<0.0&&p.x+alpha*p.y<0.0){let fraction=clamp(p.x/max(-alpha*p.y,1.0e-30),0.0,1.0);atomicMin(&motion_control[40],bitcast<u32>(fraction));}}}
@compute @workgroup_size(128) fn dense_update(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;let alpha=motion_value(36)*motion_value(40);
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=motion_actors[a];let p=bitcast<vec4<f32>>(motion_actors[a+1u]);var q=bitcast<vec4<f32>>(motion_actors[a+2u]);var lambda=max(0.0,p.x+alpha*p.y);if(lambda<1.0e-10){lambda=0.0;}let residual=p.z-alpha*q.y;let was_active=p.x>0.0||p.z>0.0;let active_now=lambda>0.0||residual>0.0;if(was_active!=active_now){atomicStore(&motion_control[35],1u);}let diag=select(2.0,1.0,row.x==0xffffffffu);q.x=select(0.0,residual/diag,active_now);motion_actors[a+1u]=bitcast<vec4<u32>>(vec4<f32>(lambda,p.y,residual,p.w));motion_actors[a+2u]=bitcast<vec4<u32>>(q);}
}
@compute @workgroup_size(1) fn dense_beta(){let total=dense_totals();let beta=select(max(0.0,total.x)/max(motion_value(38),1.0e-30),0.0,atomicLoad(&motion_control[35])!=0u||motion_value(40)<.99999);motion_store(37,min(beta,2.0));}
@compute @workgroup_size(128) fn dense_conjugate(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;let beta=motion_value(37);for(var k=0u;k<count;k++){let a=dense_row(i,k);var p=bitcast<vec4<f32>>(motion_actors[a+1u]);let q=bitcast<vec4<f32>>(motion_actors[a+2u]);p.y=select(0.0,q.x+beta*p.y,p.x>0.0||p.z>0.0);motion_actors[a+1u]=bitcast<vec4<u32>>(p);}}
@compute @workgroup_size(128) fn dense_friction(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;let step=.48/f32(max(1u,atomicLoad(&motion_control[34])));
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let t=vec2<f32>(-n.y,n.x);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);var q=bitcast<vec4<f32>>(motion_actors[a+2u]);let limit=bitcast<f32>(row.w)*p.x;q.z=clamp(q.z+step*(q.w-dot(t,dense_relative(i,row))),-limit,limit);motion_actors[a+2u]=bitcast<vec4<u32>>(q);}
}
@compute @workgroup_size(128) fn dense_finish(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]);let dv=bitcast<vec4<f32>>(motion_actors[i*128u+3u]).xy;motion_write(i,vec4<f32>(free.xy,free.zw+dv));}
// Project the accumulated multipliers, not just each newly closing velocity.
// Releasing an earlier impulse is essential when neighboring constraints change.
fn contact_project_cell(bucket:u32,color:u32){
 if(bucket>=motion.grid.x*motion.grid.y||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}
 let cell=vec2<u32>(bucket%motion.grid.x,bucket/motion.grid.x);if(cell.x%3u+3u*(cell.y%3u)!=color){return;}
 let members=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);
 for(var slot=0u;slot<members;slot++){let i=atomicLoad(&motion_items[bucket*motion.grid.z+slot]);let rows=motion_actors[i*128u+4u].x;let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]);
  for(var k=0u;k<rows;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let t=vec2<f32>(-n.y,n.x);var p=bitcast<vec4<f32>>(motion_actors[a+1u]);var q=bitcast<vec4<f32>>(motion_actors[a+2u]);let own=motion_state(i);var delta_v=own.zw-free.zw;var other=vec4<f32>(0.0);if(row.x!=0xffffffffu){other=motion_state(row.x);delta_v-=other.zw-bitcast<vec4<f32>>(motion_actors[row.x*128u+2u]).zw;}
   let diagonal=select(2.0,1.0,row.x==0xffffffffu);let normal_lambda=max(0.0,p.x+(p.w-dot(n,delta_v))/diagonal);let dn=normal_lambda-p.x;let bound=bitcast<f32>(row.w)*normal_lambda;let tangent_lambda=clamp(q.z+(q.w-dot(t,delta_v))/diagonal,-bound,bound);let impulse=n*dn+t*(tangent_lambda-q.z);p.x=normal_lambda;q.z=tangent_lambda;motion_actors[a+1u]=bitcast<vec4<u32>>(p);motion_actors[a+2u]=bitcast<vec4<u32>>(q);
   motion_write(i,vec4<f32>(own.xy,own.zw+impulse));if(row.x!=0xffffffffu){motion_write(row.x,vec4<f32>(other.xy,other.zw-impulse));}
  }
 }
}
@compute @workgroup_size(128) fn contact_project_0(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,0u);}
@compute @workgroup_size(128) fn contact_project_1(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,1u);}
@compute @workgroup_size(128) fn contact_project_2(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,2u);}
@compute @workgroup_size(128) fn contact_project_3(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,3u);}
@compute @workgroup_size(128) fn contact_project_4(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,4u);}
@compute @workgroup_size(128) fn contact_project_5(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,5u);}
@compute @workgroup_size(128) fn contact_project_6(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,6u);}
@compute @workgroup_size(128) fn contact_project_7(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,7u);}
@compute @workgroup_size(128) fn contact_project_8(@builtin(global_invocation_id) gid:vec3<u32>){contact_project_cell(gid.x,8u);}
@compute @workgroup_size(128) fn contact_residual(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let own=motion_state(i);let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]);let rows=motion_actors[i*128u+4u].x;
 for(var k=0u;k<rows;k++){let a=dense_row(i,k);let row=motion_actors[a];let p=bitcast<vec4<f32>>(motion_actors[a+1u]);let n=bitcast<vec2<f32>>(row.yz);var dv=own.zw-free.zw;if(row.x!=0xffffffffu){dv-=motion_state(row.x).zw-bitcast<vec4<f32>>(motion_actors[row.x*128u+2u]).zw;}let residual=max(0.0,p.w-dot(n,dv));atomicMax(&motion_control[46],bitcast<u32>(residual));}
}
// Feasibility repair acts on the final rounded velocities, never on positions.
// It only adds repulsive normal impulse; do not apply friction after this pass.
fn contact_repair_cell(bucket:u32,color:u32){
 if(bucket>=motion.grid.x*motion.grid.y||motion_value(0)==0.0){return;}
 let cell=vec2<u32>(bucket%motion.grid.x,bucket/motion.grid.x);if(cell.x%3u+(cell.y%3u)*3u!=color){return;}
 let members=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);
 for(var slot=0u;slot<members;slot++){let i=atomicLoad(&motion_items[bucket*motion.grid.z+slot]);let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]);
  for(var k=0u;k<motion_actors[i*128u+4u].x;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);var p=bitcast<vec4<f32>>(motion_actors[a+1u]);let own=motion_state(i);var delta=own.zw-free.zw;var other=vec4<f32>(0.0);if(row.x!=0xffffffffu){other=motion_state(row.x);delta-=other.zw-bitcast<vec4<f32>>(motion_actors[row.x*128u+2u]).zw;}
   let impulse=max(0.0,p.w-dot(n,delta))/(select(2.0,1.0,row.x==0xffffffffu)*dot(n,n));motion_write(i,vec4<f32>(own.xy,own.zw+n*impulse));if(row.x!=0xffffffffu){motion_write(row.x,vec4<f32>(other.xy,other.zw-n*impulse));}p.x+=impulse;p.y=p.x;motion_actors[a+1u]=bitcast<vec4<u32>>(p);
  }
  // The circular constraint is nonlinear: neighboring contact/friction changes
  // its tangent speed. Recompute the endpoint envelope on the ACTUAL velocity,
  // not the free velocity frozen when the row was built. Only velocity changes.
  let own=motion_state(i);let offset_parts=motion_offset_parts(motion_position_parts(i,0.0));let offset=offset_parts.xy+offset_parts.zw;let r=motion_length(offset);let buffer=max(motion_reserve()*1.125,motion.material.w*2.0);let gap=motion_rim_gap_parts(offset_parts)-buffer;let limit=r+gap;let h=max(motion_value(8),1.0e-12);
  if(motion_rim_gap_parts(motion_offset_parts(motion_position_parts(i,h)))<buffer){let n=-offset/max(r,1.0e-20);let vn=dot(own.zw,n);let vt=own.zw-n*vn;let t2=dot(vt,vt)*h*h;
   if(t2<limit*limit){let gamma=(-gap*(2.0*r+gap)+t2)/(h*max(r+motion_sqrt(max(0.0,limit*limit-t2)),1.0e-20));motion_write(i,vec4<f32>(own.xy,vt+n*max(vn,gamma)));}
   else{motion_write(i,vec4<f32>(own.xy,vec2<f32>(0.0)));}
  }
 }
}
@compute @workgroup_size(128) fn contact_repair_0(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,0u);}
@compute @workgroup_size(128) fn contact_repair_1(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,1u);}
@compute @workgroup_size(128) fn contact_repair_2(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,2u);}
@compute @workgroup_size(128) fn contact_repair_3(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,3u);}
@compute @workgroup_size(128) fn contact_repair_4(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,4u);}
@compute @workgroup_size(128) fn contact_repair_5(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,5u);}
@compute @workgroup_size(128) fn contact_repair_6(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,6u);}
@compute @workgroup_size(128) fn contact_repair_7(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,7u);}
@compute @workgroup_size(128) fn contact_repair_8(@builtin(global_invocation_id) gid:vec3<u32>){contact_repair_cell(gid.x,8u);}
fn contact_color_bucket(index:u32,color:u32)->u32{
 let cx=color%3u;let cy=color/3u;let columns=(motion.grid.x+2u-cx)/3u;
 let x=cx+3u*(index%columns);let y=cy+3u*(index/columns);
 return x+motion.grid.x*y;
}
// Single bounded component: each color has disjoint one-cell write
// neighborhoods. Synchronize between colors; never race two impulses on a
// particle. The independent swept and endpoint guards still decide admission.
@compute @workgroup_size(256) fn contact_project_component(@builtin(local_invocation_index) lane:u32){
 for(var iteration=0u;iteration<8u;iteration++){
  for(var color=0u;color<9u;color++){
   let cells=((motion.grid.x+2u-color%3u)/3u)*((motion.grid.y+2u-color/3u)/3u);
   for(var k=lane;k<cells;k+=256u){contact_project_cell(contact_color_bucket(k,color),color);}storageBarrier();
  }
 }
 for(var iteration=0u;iteration<16u;iteration++){
  for(var color=0u;color<9u;color++){
   let cells=((motion.grid.x+2u-color%3u)/3u)*((motion.grid.y+2u-color/3u)/3u);
   for(var k=lane;k<cells;k+=256u){contact_repair_cell(contact_color_bucket(k,color),color);}storageBarrier();
  }
 }
}
@compute @workgroup_size(1) fn dense_acceleration_begin(){motion_store(36,1.0);motion_store(37,0.0);atomicStore(&motion_control[33],3u);}
@compute @workgroup_size(1) fn dense_acceleration_step(){let t=motion_value(36);let next=(1.0+sqrt(1.0+4.0*t*t))*.5;motion_store(37,(t-1.0)/next);motion_store(36,next);}
@compute @workgroup_size(128) fn dense_projected_gradient(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=motion_actors[i*128u+4u].x;let degree=f32(max(1u,atomicLoad(&motion_control[34])));
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=motion_actors[a];let n=bitcast<vec2<f32>>(row.yz);let p=bitcast<vec4<f32>>(motion_actors[a+1u]);let residual=p.w-dot(n,dense_relative(i,row));let diagonal=select(2.0,1.0,row.x==0xffffffffu);let lambda=max(0.0,p.y+residual/(diagonal*degree));motion_actors[a+1u]=bitcast<vec4<u32>>(vec4<f32>(lambda,lambda+motion_value(37)*(lambda-p.x),residual,p.w));}
}
`
);

// runtime-wheel-44/vf-contact-primal-barrier-wgsl.mjs
var CONTACT_PRIMAL_BARRIER_WGSL = (
  /* wgsl */
  `
// The block experiment regressed motion and p95 on the physical fixture.
override PRIMAL_BLOCK_PRECONDITIONER=false;
// Bounded granular candidate. Off unless explicitly selected by the harness.
override PRIMAL_COULOMB_DISSIPATION=false;
@group(2) @binding(10) var<storage,read_write> primal_scratch:array<vec4<u32>>;
// Field-major working arrays coalesce adjacent lanes. Iterative proposals do
// not mutate published particle velocities or the padded actor records.
fn primal_slot(i:u32,k:u32)->u32{return k*motion.counts.x+i;}
fn primal_data(i:u32,k:u32)->vec4<f32>{return bitcast<vec4<f32>>(primal_scratch[primal_slot(i,k)]);}
fn primal_put(i:u32,k:u32,v:vec4<f32>){primal_scratch[primal_slot(i,k)]=bitcast<vec4<u32>>(v);}
fn primal_row(i:u32,k:u32)->vec4<u32>{return primal_scratch[primal_slot(i,9u+2u*k)];}
fn primal_weight(i:u32,k:u32)->f32{return primal_data(i,10u+2u*k).x;}
fn primal_friction(i:u32,k:u32)->vec3<f32>{return primal_data(i,10u+2u*k).yzw;}
fn primal_tangent_speed(owner:u32,row:vec4<u32>,a:u32,trial:bool)->f32{
 let slot=select(5u,4u,trial);var relative=primal_data(owner,slot).xy;
 if(row.x!=0xffffffffu){relative-=primal_data(row.x,slot).xy;}
 let n=bitcast<vec2<f32>>(row.yz);let t=vec2<f32>(-n.y,n.x);
 var surface=0.0;if(row.x==0xffffffffu){surface=dot(t,primal_free(owner))+bitcast<f32>(motion_actors[a+2u].w);}
 return dot(t,relative)-surface;
}
fn primal_huber(speed:f32)->vec3<f32>{
 let epsilon=0.00001;let absolute=abs(speed);
 if(absolute<epsilon){return vec3<f32>(0.5*speed*speed/epsilon,speed/epsilon,1.0/epsilon);}
 return vec3<f32>(absolute-0.5*epsilon,sign(speed),0.0);
}
fn primal_counts(i:u32)->vec2<u32>{return primal_scratch[primal_slot(i,89u)].xy;}
fn primal_incident(i:u32,k:u32)->u32{return primal_scratch[primal_slot(i,73u+k/4u)][k%4u];}
fn primal_block_inverse_positive(diagonal:vec2<f32>,off:f32,determinant:f32)->vec4<f32>{
 let scale=max(1.0,max(diagonal.x,diagonal.y));let delta=vec2<f32>((diagonal.x-diagonal.y)/scale,2.0*off/scale);let length_delta=length(delta);
 let direction=select(vec2<f32>(1.0,0.0),delta/max(length_delta,1.0e-30),length_delta>0.0);let mean=0.5*(diagonal.x/scale+diagonal.y/scale);let radius=0.5*length_delta;
 // The identity mass term guarantees eigenvalues >=1. Preserve it when
 // subtracting almost equal large eigenvalues loses that low-order term.
 let large=max(1.0,(mean+radius)*scale);let small=max(1.0,determinant/large);
 var basis=vec2<f32>(1.0,0.0);
 if(direction.x>=0.0){basis.x=sqrt(0.5*(1.0+direction.x));basis.y=direction.y/max(2.0*basis.x,1.0e-30);}
 else{basis.y=select(-1.0,1.0,direction.y>=0.0)*sqrt(0.5*(1.0-direction.x));basis.x=direction.y/(2.0*basis.y);}
 return vec4<f32>(normalize(basis),1.0/large,1.0/small);
}
fn primal_block_inverse(diagonal:vec2<f32>,off:f32)->vec4<f32>{return primal_block_inverse_positive(diagonal,off,max(1.0,fma(diagonal.x,diagonal.y,-off*off)));}
fn primal_block_apply(inverse:vec4<f32>,r:vec2<f32>)->vec2<f32>{let axis=inverse.xy;let tangent=vec2<f32>(-axis.y,axis.x);return axis*(dot(axis,r)*inverse.z)+tangent*(dot(tangent,r)*inverse.w);}
fn primal_rank(i:u32,k:u32)->vec3<f32>{let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);return vec3<f32>(bitcast<vec2<f32>>(row.yz),primal_weight(owner,id%32u));}
fn primal_cross(a:vec2<f32>,b:vec2<f32>)->f32{let p=a.x*b.y;let q=a.y*b.x;let high=p-q;return high+((p-high)-q)+(motion_product_error1(a.x,b.y,p)-motion_product_error1(a.y,b.x,q));}
fn primal_positive_determinant(i:u32,isotropic:f32,rim_outer:f32,endpoint:vec2<f32>)->f32{
 // det(a I + sum w n n^T) as a sum of nonnegative terms. Subtracting
 // Cxx*Cyy-Cxy*Cxy loses the mass/tangential mode at stiff wall contacts.
 var determinant=isotropic*(isotropic+rim_outer*dot(endpoint,endpoint));let count=primal_counts(i).y;
 for(var k=0u;k<count;k++){let rank=primal_rank(i,k);let c=primal_cross(rank.xy,endpoint);determinant+=rank.z*(isotropic*dot(rank.xy,rank.xy)+rim_outer*c*c);
  for(var j=0u;j<k;j++){let other=primal_rank(i,j);let cross=primal_cross(rank.xy,other.xy);determinant+=rank.z*other.z*cross*cross;}
 }
 return determinant;
}
fn primal_free(i:u32)->vec2<f32>{return primal_data(i,6u).xy;}
fn primal_velocity(i:u32)->vec2<f32>{return primal_data(i,5u).xy;}
fn primal_required(owner:u32,row:vec4<u32>,a:u32)->f32{
 // Keep the small gap speed independently of the order-one free velocity.
 // Reconstructing it as (gamma-dot(v,n))+dot(v,n) cancels dense clearances.
 return bitcast<f32>(row.w);
}
fn primal_project_slack(n:vec2<f32>,own:vec2<f32>,other:vec2<f32>,required:f32)->f32{
 let relative=motion_two_sum(own,-other);let products=n*relative.xy;
 let sum=motion_two_sum(vec2<f32>(products.x),vec2<f32>(products.y));let difference=motion_two_sum(sum.xy,vec2<f32>(-required));
 return difference.x+(difference.z+sum.z+dot(n,relative.zw)+motion_product_error1(n.x,relative.x,products.x)+motion_product_error1(n.y,relative.y,products.y));
}
fn primal_slack(owner:u32,row:vec4<u32>,a:u32)->f32{
 var other=vec2<f32>(0.0);if(row.x!=0xffffffffu){other=primal_velocity(row.x);}
 return primal_project_slack(bitcast<vec2<f32>>(row.yz),primal_velocity(owner),other,primal_required(owner,row,a));
}
fn primal_endpoint(i:u32)->vec4<f32>{let p=primal_data(i,7u);return motion_offset_parts(motion_integrated(p.xy,p.zw,primal_velocity(i),motion_value(8)));}
fn primal_rim_slack(i:u32)->f32{
 let endpoint=primal_endpoint(i);let r=motion_length(endpoint.xy);let gap=motion_rim_gap_parts(endpoint)-motion_solve_reserve();return gap*(2.0*r+gap);
}
@compute @workgroup_size(1) fn primal_begin(){motion_store(47,0.0001);}
@compute @workgroup_size(1) fn primal_cool(){motion_store(47,max(select(select(0.000001,0.0001,PRIMAL_COULOMB_DISSIPATION||CONTACT_PERSISTENT_SKIN),1.0e-30,motion.grid.w==4u),motion_value(47)*0.1));}
fn primal_initialize_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}var initial=vec2<f32>(0.0);if(motion.grid.w==2u||motion.grid.w==4u){let offset=motion_offset_parts(motion_position_parts(i,0.0));initial=motion_value(3)*vec2<f32>(-offset.y,offset.x);}primal_put(i,5u,vec4<f32>(initial,0.0,0.0));primal_put(i,6u,vec4<f32>(bitcast<vec4<f32>>(motion_actors[i*128u+2u]).zw,0.0,0.0));primal_put(i,7u,motion_position_parts(i,0.0));
 let counts=motion_actors[i*128u+4u].xy;primal_scratch[primal_slot(i,89u)]=vec4<u32>(counts,0u,0u);
 for(var k=0u;k<counts.x;k++){let a=dense_row(i,k);let row=motion_actors[a];primal_scratch[primal_slot(i,9u+2u*k)]=vec4<u32>(row.xyz,motion_actors[a+2u].x);}
 for(var k=0u;k<(counts.y+3u)/4u;k++){primal_scratch[primal_slot(i,73u+k)]=motion_actors[i*128u+8u+k];}
}
fn primal_adaptive_limit_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}var mu=0.0001;
 // Start on the feasible central path without introducing a large repulsive
 // impulse merely because the numerical clearance is small. The mass term is
 // identity here; bound the INITIAL barrier diagonal by one percent of mass.
 for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let slack=primal_slack(i,row,dense_row(i,k));if(slack<=0.0){atomicOr(&motion_control[6],1024u);return;}mu=min(mu,0.01*slack*slack/64.0);}
 let endpoint=primal_endpoint(i);let s=primal_rim_slack(i);let h=motion_value(8);if(s<=0.0){atomicOr(&motion_control[6],2048u);return;}mu=min(mu,0.01*s*s/max(h*h*(2.0*s+4.0*dot(endpoint.xy,endpoint.xy)),1.0e-30));
 atomicMin(&motion_control[47],bitcast<u32>(mu));
}
@compute @workgroup_size(128) fn primal_adaptive_limit(@builtin(global_invocation_id) gid:vec3<u32>){primal_adaptive_limit_one(gid.x);}
fn primal_weights_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}let count=primal_counts(i).x;let mu=motion_value(47);
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=primal_row(i,k);let slack=primal_slack(i,row,a);if(slack<=0.0){atomicOr(&motion_control[6],1024u);return;}
  var friction=vec3<f32>(0.0);
  if(PRIMAL_COULOMB_DISSIPATION){let capacity=max(0.0,bitcast<f32>(motion_actors[a].w))*mu/slack;let huber=primal_huber(primal_tangent_speed(i,row,a,false));friction=vec3<f32>(capacity,capacity*huber.z,capacity*huber.y);}
  primal_put(i,10u+2u*k,vec4<f32>(mu/(slack*slack),friction));
 }
}
fn primal_gradient_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}let mu=motion_value(47);let h=motion_value(8);var gradient=primal_velocity(i)-primal_free(i);var diagonal=vec2<f32>(1.0);var off=0.0;
 let count=primal_counts(i).y;
 for(var k=0u;k<count;k++){
  let id=primal_incident(i,k);let owner=id/32u;let a=dense_row(owner,id%32u);let row=primal_row(owner,id%32u);let n=bitcast<vec2<f32>>(row.yz);let orientation=select(-1.0,1.0,owner==i);let slack=primal_slack(owner,row,a);
  if(slack<=0.0){atomicOr(&motion_control[6],1024u);return;}
  let weight=primal_weight(owner,id%32u);gradient-=n*(orientation*mu/slack);diagonal+=n*n*weight;off+=n.x*n.y*weight;
  if(PRIMAL_COULOMB_DISSIPATION){let t=vec2<f32>(-n.y,n.x);let friction=primal_friction(owner,id%32u);gradient+=t*(orientation*friction.z);diagonal+=t*t*friction.y;off+=t.x*t.y*friction.y;}
 }
 let endpoint=primal_endpoint(i);let s=primal_rim_slack(i);if(s<=0.0){primal_put(i,90u,vec4<f32>(s,h,motion_rim_gap_parts(endpoint),-2048.0));atomicOr(&motion_control[6],2048u);return;}
 let rim_identity=2.0*mu*h*h/s;let rim_outer=4.0*mu*h*h/(s*s);
 let rim=vec3<f32>(rim_identity+rim_outer*endpoint.x*endpoint.x,rim_outer*endpoint.x*endpoint.y,rim_identity+rim_outer*endpoint.y*endpoint.y);
 primal_put(i,8u,vec4<f32>(rim,0.0));
 gradient+=2.0*mu*h*endpoint.xy/s;diagonal+=rim.xz;off+=rim.y;
 var determinant=1.0;if(PRIMAL_BLOCK_PRECONDITIONER){determinant=primal_positive_determinant(i,1.0+rim_identity,rim_outer,endpoint.xy);}let inverse=primal_block_inverse_positive(diagonal,off,determinant);primal_put(i,90u,inverse);
 let r=-gradient;var z=r/diagonal;if(PRIMAL_BLOCK_PRECONDITIONER){z=primal_block_apply(inverse,r);}
 primal_put(i,0u,vec4<f32>(gradient,diagonal));primal_put(i,1u,vec4<f32>(z,r));primal_put(i,2u,vec4<f32>(z,0.0,0.0));
}
var<workgroup> primal_sums:array<vec2<f32>,256>;
fn primal_operator_one(i:u32)->vec2<f32>{
 var sums=vec2<f32>(0.0);
 if(i<motion.counts.x&&motion_value(0)>0.0&&atomicLoad(&motion_control[6])==0u){
  let mu=motion_value(47);let h=motion_value(8);let p=primal_data(i,1u).xy;var ap=p;let count=primal_counts(i).y;
  for(var k=0u;k<count;k++){
   let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let n=bitcast<vec2<f32>>(row.yz);var other=vec2<f32>(0.0);let j=select(owner,row.x,owner==i);if(j!=0xffffffffu){other=primal_data(j,1u).xy;}
   ap+=n*primal_weight(owner,id%32u)*dot(n,p-other);
   if(PRIMAL_COULOMB_DISSIPATION){let t=vec2<f32>(-n.y,n.x);ap+=t*primal_friction(owner,id%32u).y*dot(t,p-other);}
  }
  let rim=primal_data(i,8u);ap+=vec2<f32>(rim.x*p.x+rim.y*p.y,rim.y*p.x+rim.z*p.y);
  primal_put(i,3u,vec4<f32>(ap,0.0,0.0));sums=vec2<f32>(dot(primal_data(i,1u).zw,primal_data(i,2u).xy),dot(p,ap));
 }
 return sums;
}
@compute @workgroup_size(128) fn primal_operator(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 primal_sums[lane]=primal_operator_one(gid.x);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_sums[lane]+=primal_sums[lane+width];}workgroupBarrier();}
 if(lane==0u){motion_actors[group.x*128u+6u]=bitcast<vec4<u32>>(vec4<f32>(primal_sums[0],0.0,0.0));}
}
@compute @workgroup_size(1) fn primal_cg_begin(){atomicStore(&motion_control[55],0u);atomicStore(&motion_dispatch_args[3],atomicLoad(&motion_dispatch_args[0]));}
@compute @workgroup_size(1) fn primal_alpha(){
 // Slot 54 is the CCD retry horizon, never a linear-solver residual.
 let total=dense_totals();if(atomicLoad(&motion_control[55])==0u){atomicStore(&motion_dispatch_args[19],bitcast<u32>(total.x));atomicStore(&motion_control[55],1u);}
 let working=total.x>max(1.0e-18,bitcast<f32>(atomicLoad(&motion_dispatch_args[19]))*0.00001)&&total.y>1.0e-24;
 motion_store(36,select(0.0,total.x/max(total.y,1.0e-30),working));motion_store(38,total.x);if(!working){atomicStore(&motion_dispatch_args[3],0u);}
}
fn primal_update_one(i:u32)->f32{
 var sum=0.0;if(i<motion.counts.x&&motion_value(0)>0.0&&atomicLoad(&motion_control[6])==0u){
  let a=motion_value(36);let old=primal_data(i,1u);let residual=old.zw-a*primal_data(i,3u).xy;var z=residual/primal_data(i,0u).zw;if(PRIMAL_BLOCK_PRECONDITIONER){z=primal_block_apply(primal_data(i,90u),residual);}let d=primal_data(i,2u).zw+a*old.xy;
  primal_put(i,1u,vec4<f32>(old.xy,residual));primal_put(i,2u,vec4<f32>(z,d));sum=dot(residual,z);
 }
 return sum;
}
@compute @workgroup_size(128) fn primal_update(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 primal_sums[lane]=vec2<f32>(primal_update_one(gid.x),0.0);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_sums[lane]+=primal_sums[lane+width];}workgroupBarrier();}if(lane==0u){motion_actors[group.x*128u+6u]=bitcast<vec4<u32>>(vec4<f32>(primal_sums[0],0.0,0.0));}
}
@compute @workgroup_size(1) fn primal_beta(){motion_store(37,dense_totals().x/max(motion_value(38),1.0e-30));}
fn primal_conjugate_one(i:u32){if(i>=motion.counts.x||motion_value(0)==0.0){return;}let old=primal_data(i,1u);primal_put(i,1u,vec4<f32>(primal_data(i,2u).xy+motion_value(37)*old.xy,old.zw));}
@compute @workgroup_size(1) fn primal_line_begin(){motion_store(40,1.0);}
fn primal_line_bound_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}var fraction=1.0;let d=primal_data(i,2u).zw;let count=primal_counts(i).x;
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=primal_row(i,k);var other=vec2<f32>(0.0);if(row.x!=0xffffffffu){other=primal_data(row.x,2u).zw;}let closing=-primal_project_slack(bitcast<vec2<f32>>(row.yz),d,other,0.0);if(closing>0.0){fraction=min(fraction,0.95*primal_slack(i,row,a)/closing);}}
 let endpoint=primal_endpoint(i);let delta=d*motion_value(8);let proposed=motion_compensated(endpoint.xy,endpoint.zw,delta);let gap=motion_rim_gap_parts(proposed)-motion_solve_reserve();
 if(gap<0.0){let b=dot(endpoint.xy,delta);let aa=dot(delta,delta);let c=primal_rim_slack(i);fraction=min(fraction,0.95*c/max(b+sqrt(max(0.0,b*b+aa*c)),1.0e-30));}
 atomicMin(&motion_control[40],bitcast<u32>(clamp(fraction,0.0,1.0)));
}
@compute @workgroup_size(1) fn primal_trial_begin(){atomicStore(&motion_control[39],0u);}
fn primal_trial_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}primal_put(i,4u,vec4<f32>(primal_velocity(i)+motion_value(40)*primal_data(i,2u).zw,0.0,0.0));
}
fn primal_trial_end_parts(i:u32)->vec4<f32>{let current=primal_data(i,7u);let endpoint=motion_integrated(current.xy,current.zw,primal_data(i,4u).xy,motion_value(8));if(atomicLoad(&motion_control[57])==0u){return endpoint;}return motion_rotated_parts(endpoint,motion_end_rotation(motion_value(8)));}
fn primal_trial_validate_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}let v=primal_data(i,4u).xy;let current=primal_data(i,7u);let endpoint=motion_offset_parts(motion_integrated(current.xy,current.zw,v,motion_value(8)));var safe=motion_rim_gap_parts(endpoint)>motion_solve_reserve();let count=primal_counts(i).x;
 for(var k=0u;k<count;k++){let a=dense_row(i,k);let row=primal_row(i,k);var other=vec2<f32>(0.0);if(row.x!=0xffffffffu){other=primal_data(row.x,4u).xy;}safe=safe&&primal_project_slack(bitcast<vec2<f32>>(row.yz),v,other,primal_required(i,row,a))>0.0;}
 if(CONTACT_PERSISTENT_SKIN){
  // The actual rounded coupled configuration belongs in the line search,
  // not merely in an after-the-solve guard which can reject every motion.
  // Keep this safety threshold outside the log barrier's feasible start.
  let floor=motion_solve_reserve();let own=primal_trial_end_parts(i);let offset=motion_offset_parts(own);
  safe=safe&&motion_rim_gap_parts(offset)>floor;
  for(var k=0u;k<motion.counts.w;k++){safe=safe&&motion_bar_gap_parts(offset,motion_end_angle(motion_value(8)),baffle(k))>floor;}
  for(var k=0u;k<count;k++){let row=primal_row(i,k);if(row.x==0xffffffffu){continue;}let other=primal_trial_end_parts(row.x);let difference=motion_compensated(own.xy,own.zw,-other.xy);let separation=motion_two_sum(difference.xy,difference.zw-other.zw);safe=safe&&motion_pair_gap_parts(separation)>floor;}
 }
 if(!safe){atomicStore(&motion_control[39],1u);}
}
fn primal_energy_one(i:u32)->vec2<f32>{
 if(i>=motion.counts.x||motion_value(0)==0.0){return vec2<f32>(0.0);}
 let old=primal_velocity(i);let trial=primal_data(i,4u).xy;let free=primal_free(i);let mu=motion_value(47);
 var energy=0.5*vec2<f32>(dot(old-free,old-free),dot(trial-free,trial-free));
 let count=primal_counts(i).x;
 for(var k=0u;k<count;k++){
  let a=dense_row(i,k);let row=primal_row(i,k);var other=vec2<f32>(0.0);if(row.x!=0xffffffffu){other=primal_data(row.x,4u).xy;}
  let slack=primal_project_slack(bitcast<vec2<f32>>(row.yz),trial,other,primal_required(i,row,a));
  energy-=mu*log(max(vec2<f32>(primal_slack(i,row,a),slack),vec2<f32>(1.0e-30)));
  if(PRIMAL_COULOMB_DISSIPATION){let capacity=primal_friction(i,k).x;energy+=capacity*vec2<f32>(primal_huber(primal_tangent_speed(i,row,a,false)).x,primal_huber(primal_tangent_speed(i,row,a,true)).x);}
 }
 let current=primal_data(i,7u);let endpoint=motion_offset_parts(motion_integrated(current.xy,current.zw,trial,motion_value(8)));
 let gap=motion_rim_gap_parts(endpoint)-motion_solve_reserve();let trialRim=gap*(2.0*motion_length(endpoint.xy)+gap);
 energy-=mu*log(max(vec2<f32>(primal_rim_slack(i),trialRim),vec2<f32>(1.0e-30)));
 // Compare against Armijo's directional decrease, never feasibility alone.
 energy.y-=0.0001*motion_value(40)*dot(primal_data(i,0u).xy,primal_data(i,2u).zw);
 return energy;
}
@compute @workgroup_size(128) fn primal_energy(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 primal_sums[lane]=primal_energy_one(gid.x);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_sums[lane]+=primal_sums[lane+width];}workgroupBarrier();}if(lane==0u){motion_actors[group.x*128u+6u]=bitcast<vec4<u32>>(vec4<f32>(primal_sums[0],0.0,0.0));}
}
@compute @workgroup_size(1) fn primal_energy_validate(){let energy=dense_totals();if(energy.y>energy.x){atomicStore(&motion_control[39],1u);}}
@compute @workgroup_size(1) fn primal_trial_reduce(){if(atomicLoad(&motion_control[39])!=0u){motion_store(40,motion_value(40)*0.5);}}
fn primal_line_apply_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u||atomicLoad(&motion_control[39])!=0u){return;}primal_put(i,5u,primal_data(i,4u));
}
@compute @workgroup_size(128) fn primal_finish(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}let s=motion_state(i);motion_write(i,vec4<f32>(s.xy,primal_velocity(i)));}
@compute @workgroup_size(128) fn primal_initialize(@builtin(global_invocation_id) gid:vec3<u32>){primal_initialize_one(gid.x);}
@compute @workgroup_size(128) fn primal_weights(@builtin(global_invocation_id) gid:vec3<u32>){primal_weights_one(gid.x);}
@compute @workgroup_size(128) fn primal_gradient(@builtin(global_invocation_id) gid:vec3<u32>){primal_gradient_one(gid.x);}
@compute @workgroup_size(128) fn primal_conjugate(@builtin(global_invocation_id) gid:vec3<u32>){primal_conjugate_one(gid.x);}
@compute @workgroup_size(128) fn primal_line_bound(@builtin(global_invocation_id) gid:vec3<u32>){primal_line_bound_one(gid.x);}
@compute @workgroup_size(128) fn primal_trial(@builtin(global_invocation_id) gid:vec3<u32>){primal_trial_one(gid.x);}
@compute @workgroup_size(128) fn primal_trial_validate(@builtin(global_invocation_id) gid:vec3<u32>){primal_trial_validate_one(gid.x);}
@compute @workgroup_size(128) fn primal_line_apply(@builtin(global_invocation_id) gid:vec3<u32>){primal_line_apply_one(gid.x);}

fn primal_reduce(lane:u32){workgroupBarrier();for(var width=128u;width>0u;width/=2u){if(lane<width){primal_sums[lane]+=primal_sums[lane+width];}workgroupBarrier();}}
var<workgroup> primal_work:u32;
// Portable 16-KiB bounded cache: 1908*8 + 128*8 + 4*8 + 16.
// This path retains the scalar preconditioner and all original iteration gates.
struct PrimalCacheControl {work:u32,alpha:f32,beta:f32,rr:f32,initial_rr:f32,free_rr:f32,chopped_rr:f32,step_kind:u32}
var<workgroup> primal_cache:array<vec2<f32>,1908>;
var<workgroup> primal_cached_sums:array<vec2<f32>,128>;
var<workgroup> primal_cached_partial:array<vec2<f32>,4>;
var<workgroup> primal_cached_control:PrimalCacheControl;
fn primal_cached_reduce(lane:u32){
 workgroupBarrier();if(lane<4u){var sum=vec2<f32>(0.0);for(var k=lane;k<128u;k+=4u){sum+=primal_cached_sums[k];}primal_cached_partial[lane]=sum;}workgroupBarrier();
 if(lane==0u){primal_cached_sums[0]=(primal_cached_partial[0]+primal_cached_partial[1])+(primal_cached_partial[2]+primal_cached_partial[3]);}
}
fn primal_cached_operator_one(i:u32)->vec2<f32>{
 if(atomicLoad(&motion_control[6])!=0u){return vec2<f32>(0.0);}let p=primal_cache[i];var ap=p;
 for(var k=0u;k<primal_counts(i).y;k++){let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let n=bitcast<vec2<f32>>(row.yz);let j=select(owner,row.x,owner==i);var other=vec2<f32>(0.0);if(j!=0xffffffffu){other=primal_cache[j];}ap+=n*primal_weight(owner,id%32u)*dot(n,p-other);if(PRIMAL_COULOMB_DISSIPATION){let t=vec2<f32>(-n.y,n.x);ap+=t*primal_friction(owner,id%32u).y*dot(t,p-other);}}
 let rim=primal_data(i,8u);ap+=vec2<f32>(rim.x*p.x+rim.y*p.y,rim.y*p.x+rim.z*p.y);primal_put(i,3u,vec4<f32>(ap,0.0,0.0));return vec2<f32>(dot(primal_data(i,1u).zw,primal_data(i,2u).xy),dot(p,ap));
}
fn primal_cached_update_one(i:u32)->f32{
 let residual=primal_data(i,1u).zw-primal_cached_control.alpha*primal_data(i,3u).xy;var z=residual/primal_data(i,0u).zw;if(PRIMAL_BLOCK_PRECONDITIONER){z=primal_block_apply(primal_data(i,90u),residual);}let d=primal_data(i,2u).zw+primal_cached_control.alpha*primal_cache[i];primal_put(i,1u,vec4<f32>(primal_cache[i],residual));primal_put(i,2u,vec4<f32>(z,d));return dot(residual,z);
}
@compute @workgroup_size(128) fn primal_cached_component(@builtin(local_invocation_index) lane:u32){
 for(var i=lane;i<motion.counts.x;i+=128u){primal_initialize_one(i);}storageBarrier();if(lane==0u){motion_store(47,0.0001);}storageBarrier();
 if(motion.grid.w==4u){for(var i=lane;i<motion.counts.x;i+=128u){primal_adaptive_limit_one(i);}storageBarrier();}
 for(var outer=0u;outer<3u;outer++){
  for(var newton=0u;newton<select(2u,8u,PRIMAL_BLOCK_PRECONDITIONER);newton++){
   for(var i=lane;i<motion.counts.x;i+=128u){primal_weights_one(i);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=128u){primal_gradient_one(i);}storageBarrier();
   for(var cg=0u;cg<select(8u,32u,PRIMAL_BLOCK_PRECONDITIONER);cg++){
    for(var i=lane;i<motion.counts.x;i+=128u){primal_cache[i]=primal_data(i,1u).xy;}workgroupBarrier();
    var sum=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=128u){sum+=primal_cached_operator_one(i);}primal_cached_sums[lane]=sum;primal_cached_reduce(lane);
    if(lane==0u){let t=primal_cached_sums[0];if(cg==0u){primal_cached_control.initial_rr=t.x;}let threshold=select(1.0e-20,max(1.0e-18,primal_cached_control.initial_rr*0.00001),motion.grid.w==4u);let work=t.x>threshold&&t.y>1.0e-24;primal_cached_control.work=select(0u,1u,work);primal_cached_control.alpha=select(0.0,t.x/max(t.y,1.0e-30),work);primal_cached_control.rr=t.x;}workgroupBarrier();
    if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
    var rr=0.0;for(var i=lane;i<motion.counts.x;i+=128u){rr+=primal_cached_update_one(i);}primal_cached_sums[lane]=vec2<f32>(rr,0.0);primal_cached_reduce(lane);
    if(lane==0u){primal_cached_control.beta=primal_cached_sums[0].x/max(primal_cached_control.rr,1.0e-30);}workgroupBarrier();
    for(var i=lane;i<motion.counts.x;i+=128u){let old=primal_data(i,1u);primal_put(i,1u,vec4<f32>(primal_data(i,2u).xy+primal_cached_control.beta*primal_cache[i],old.zw));}
   }
   if(lane==0u){motion_store(40,1.0);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=128u){primal_line_bound_one(i);}storageBarrier();
   for(var retry=0u;retry<4u;retry++){
    if(lane==0u){atomicStore(&motion_control[39],0u);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=128u){primal_trial_one(i);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=128u){primal_trial_validate_one(i);}storageBarrier();
    var energy=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=128u){energy+=primal_energy_one(i);}primal_cached_sums[lane]=energy;primal_cached_reduce(lane);
    if(lane==0u){if(primal_cached_sums[0].y>primal_cached_sums[0].x){atomicStore(&motion_control[39],1u);}primal_cached_control.work=atomicLoad(&motion_control[39]);}storageBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
    if(lane==0u&&retry<3u){motion_store(40,motion_value(40)*0.5);}storageBarrier();
   }
   for(var i=lane;i<motion.counts.x;i+=128u){primal_line_apply_one(i);}storageBarrier();
  }
  if(lane==0u){motion_store(47,max(select(select(0.000001,0.0001,CONTACT_PERSISTENT_SKIN),1.0e-30,motion.grid.w==4u),motion_value(47)*0.1));}storageBarrier();
 }
}
// The same per-body laws are used by the multi-workgroup entrypoints above.
@compute @workgroup_size(256) fn primal_component(@builtin(local_invocation_index) lane:u32){
 for(var i=lane;i<motion.counts.x;i+=256u){primal_initialize_one(i);}storageBarrier();
 if(lane==0u){motion_store(47,0.0001);}storageBarrier();
 if(motion.grid.w==4u){for(var i=lane;i<motion.counts.x;i+=256u){primal_adaptive_limit_one(i);}storageBarrier();}
 for(var outer=0u;outer<3u;outer++){
  for(var newton=0u;newton<select(2u,4u,PRIMAL_COULOMB_DISSIPATION);newton++){
   for(var i=lane;i<motion.counts.x;i+=256u){primal_weights_one(i);}storageBarrier();
   for(var i=lane;i<motion.counts.x;i+=256u){primal_gradient_one(i);}storageBarrier();
   for(var cg=0u;cg<select(8u,32u,PRIMAL_COULOMB_DISSIPATION);cg++){
    var sums=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=256u){sums+=primal_operator_one(i);}primal_sums[lane]=sums;storageBarrier();primal_reduce(lane);
    if(lane==0u){let t=primal_sums[0];let work=t.x>1.0e-20&&t.y>1.0e-24;primal_work=select(0u,1u,work);motion_store(36,select(0.0,t.x/max(t.y,1.0e-30),work));motion_store(38,t.x);}storageBarrier();
    // The previous implementation ran every remaining iteration with alpha=0.
    // No state update can follow a zero step; use a uniform termination gate.
    if(workgroupUniformLoad(&primal_work)==0u){break;}
    var rr=0.0;for(var i=lane;i<motion.counts.x;i+=256u){rr+=primal_update_one(i);}primal_sums[lane]=vec2<f32>(rr,0.0);storageBarrier();primal_reduce(lane);
    if(lane==0u){motion_store(37,primal_sums[0].x/max(motion_value(38),1.0e-30));}storageBarrier();
    for(var i=lane;i<motion.counts.x;i+=256u){primal_conjugate_one(i);}storageBarrier();
   }
   if(lane==0u){motion_store(40,1.0);}storageBarrier();
   for(var i=lane;i<motion.counts.x;i+=256u){primal_line_bound_one(i);}storageBarrier();
   for(var retry=0u;retry<4u;retry++){
    if(lane==0u){atomicStore(&motion_control[39],0u);}storageBarrier();
    for(var i=lane;i<motion.counts.x;i+=256u){primal_trial_one(i);}storageBarrier();
    for(var i=lane;i<motion.counts.x;i+=256u){primal_trial_validate_one(i);}storageBarrier();
    var energy=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=256u){energy+=primal_energy_one(i);}primal_sums[lane]=energy;storageBarrier();primal_reduce(lane);
    if(lane==0u){if(primal_sums[0].y>primal_sums[0].x){atomicStore(&motion_control[39],1u);}primal_work=select(0u,1u,atomicLoad(&motion_control[39])!=0u);}storageBarrier();
    if(workgroupUniformLoad(&primal_work)==0u){break;}
    if(lane==0u&&retry<3u&&atomicLoad(&motion_control[39])!=0u){motion_store(40,motion_value(40)*0.5);}storageBarrier();
   }
   for(var i=lane;i<motion.counts.x;i+=256u){primal_line_apply_one(i);}storageBarrier();
  }
  if(lane==0u){motion_store(47,max(select(select(0.000001,0.0001,CONTACT_PERSISTENT_SKIN),1.0e-30,motion.grid.w==4u),motion_value(47)*0.1));}storageBarrier();
 }
}
`
);

// runtime-wheel-44/vf-contact-dual-component-candidates-wgsl.mjs
var CONTACT_DUAL_COMPONENT_CANDIDATES_WGSL = (
  /* wgsl */
  `
// Bounded contact-component specialization. Not a million-body component.
// Direct nonnegative impulse QP candidate. Scratch proposals are not physical
// positions; the same swept and rounded endpoint admission remains mandatory.
override DUAL_PARALLEL=false;
override DUAL_BLOCK_PIVOT=false;
override DUAL_CACHE_EPOCH=false;
fn primal_dual_active(i:u32,k:u32,state:vec4<f32>)->bool{if(DUAL_BLOCK_PIVOT){return (primal_scratch[primal_slot(i,90u)].x&(1u<<k))!=0u;}return state.x>0.0||state.z>0.0;}
// Field-major packed low impulses: one owner writes its own four-lane words.
// Keep compensated arithmetic without fetching 2 KiB-strided actor records.
fn primal_dual_low(i:u32,k:u32)->f32{return bitcast<vec4<f32>>(primal_scratch[primal_slot(i,91u+k/4u)])[k%4u];}
fn primal_dual_put_low(i:u32,k:u32,value:f32){let at=primal_slot(i,91u+k/4u);var word=primal_scratch[at];word[k%4u]=bitcast<u32>(value);primal_scratch[at]=word;}
fn primal_dual_delta(i:u32)->vec2<f32>{if(DUAL_PARALLEL){return primal_data(i,2u).xy;}return primal_cache[i];}
fn primal_dual_alpha()->f32{if(DUAL_PARALLEL){return motion_value(36);}return primal_cached_control.alpha;}
fn primal_dual_gather(i:u32,direction:bool)->vec2<f32>{
 var value=vec4<f32>(0.0);for(var k=0u;k<primal_counts(i).y;k++){let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let state=primal_data(owner,10u+2u*(id%32u));let n=select(-1.0,1.0,owner==i)*bitcast<vec2<f32>>(row.yz);let lambda=select(state.x,state.y,direction);var low=0.0;if(!direction){low=primal_dual_low(owner,id%32u);}let product=n*lambda;let error=fma(n,vec2<f32>(lambda),-product)+n*low;let sum=motion_two_sum(value.xy,product);value=motion_two_sum(sum.xy,sum.zw+value.zw+error);}return value.xy+value.zw;
}
fn primal_dual_start(i:u32){
 for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var free=primal_free(i);var delta=primal_dual_delta(i);if(row.x!=0xffffffffu){free-=primal_free(row.x);delta-=primal_dual_delta(row.x);}let state=primal_data(i,10u+2u*k);let residual=bitcast<f32>(row.w)-dot(n,free+delta);let diag=select(2.0,1.0,row.x==0xffffffffu)*dot(n,n);let z=select(0.0,residual/max(diag,1.0e-20),primal_dual_active(i,k,vec4<f32>(state.xy,residual,state.w)));primal_put(i,10u+2u*k,vec4<f32>(state.x,z,residual,z));}
}
fn primal_dual_operator(i:u32)->vec2<f32>{
 var result=vec2<f32>(0.0);for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var delta=primal_dual_delta(i);if(row.x!=0xffffffffu){delta-=primal_dual_delta(row.x);}let state=primal_data(i,10u+2u*k);let ap=dot(n,delta);result+=vec2<f32>(state.z*state.w,state.y*ap);primal_put(i,10u+2u*k,vec4<f32>(state.xyz,ap));}return result;
}
fn primal_dual_bound(i:u32){for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let lambda=state.x+primal_dual_low(i,k);let change=primal_dual_alpha()*state.y;if(change<0.0&&lambda+change<0.0){atomicMin(&motion_control[40],bitcast<u32>(clamp(lambda/max(-change,1.0e-30),0.0,1.0)));}}}
fn primal_dual_update(i:u32)->f32{
 var result=0.0;let alpha=primal_dual_alpha()*motion_value(40);for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);let old=primal_data(i,10u+2u*k);let change=alpha*old.y;let sum=motion_two_sum(vec2<f32>(old.x),vec2<f32>(change));var parts=motion_two_sum(sum.xy,sum.zw+vec2<f32>(primal_dual_low(i,k)+fma(alpha,old.y,-change)));let bound_rounding=0.000000476837158203125*(abs(old.x)+abs(change));if(!DUAL_BLOCK_PIVOT&&(parts.x+parts.z<=0.0||(change<0.0&&motion_value(40)<0.99999&&parts.x+parts.z<=bound_rounding))){parts=vec4<f32>(0.0);}let lambda=parts.x;primal_dual_put_low(i,k,parts.z);let residual=fma(-alpha,old.w,old.z);let old_active=primal_dual_active(i,k,old);let new_active=primal_dual_active(i,k,vec4<f32>(lambda,old.y,residual,old.w));if(old_active!=new_active){atomicStore(&motion_control[35],1u);}let diag=select(2.0,1.0,row.x==0xffffffffu)*dot(n,n);let z=select(0.0,residual/max(diag,1.0e-20),new_active);primal_put(i,10u+2u*k,vec4<f32>(lambda,old.y,residual,z));result+=residual*z;}return result;
}
fn primal_dual_refine_rim(i:u32){
 let endpoint=primal_endpoint(i);let n=-endpoint.xy/max(motion_length(endpoint.xy),1.0e-20);let current=motion_offset_parts(primal_data(i,7u));let reserve=motion_boundary_solve_reserve(motion_rim_gap_parts(current));let beta=-motion_plane_gap_parts(current,n,WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH,motion_rim_error()+reserve)/max(motion_value(8),1.0e-12);
 for(var k=0u;k<primal_counts(i).x;k++){if(motion_actors[dense_row(i,k)+2u].y==1u){let row=primal_row(i,k);primal_scratch[primal_slot(i,9u+2u*k)]=vec4<u32>(row.x,bitcast<vec2<u32>>(n),bitcast<u32>(beta));}}
}
@compute @workgroup_size(128) fn primal_dual_seed(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}let generation=atomicLoad(&motion_control[55]);let old_count=select(0u,primal_counts(i).x,!DUAL_CACHE_EPOCH||motion_actors[i*128u+124u].x==generation);let old_keys=primal_scratch[primal_slot(i,0u)];let next_count=motion_actors[i*128u+4u].x;
 // Temporary zw preserves ALL old high/low impulses in xy while matching.
 for(var k=0u;k<next_count;k++){let at=dense_row(i,k);let row=motion_actors[at];let key=motion_actors[at+2u].y;var guess=vec2<f32>(0.0);for(var j=0u;j<min(old_count,32u);j++){let old=primal_row(i,j);let old_key=(old_keys[j/8u]>>(4u*(j%8u)))&15u;if(key<15u&&old_key==key&&old.x==row.x&&dot(bitcast<vec2<f32>>(old.yz),bitcast<vec2<f32>>(row.yz))>0.99){guess=primal_data(i,10u+2u*j).xy;break;}}let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.xy,guess));}
 primal_initialize_one(i);primal_put(i,5u,vec4<f32>(primal_free(i),0.0,0.0));var keys=vec4<u32>(0u);
 for(var k=0u;k<next_count;k++){let at=dense_row(i,k);let guess=primal_data(i,10u+2u*k).zw;primal_put(i,10u+2u*k,vec4<f32>(max(0.0,guess.x),0.0,0.0,0.0));primal_dual_put_low(i,k,guess.y);let key=min(15u,motion_actors[at+2u].y);keys[k/8u]|=key<<(4u*(k%8u));}
 primal_scratch[primal_slot(i,0u)]=keys;
 motion_actors[i*128u+124u].x=generation;
 if(primal_counts(i).y>0u){let slot=atomicAdd(&motion_control[33],1u);motion_actors[slot*128u+6u].x=i;}
}
fn primal_dual_index(k:u32,compacted:bool)->u32{if(compacted){return motion_actors[k*128u+6u].x;}return k;}
// Ordered compaction avoids atomics scrambling neighboring owners across SIMD
// lanes. This changes iteration storage/order only, never the constraint set.
@compute @workgroup_size(128) fn primal_dual_sort_active(@builtin(local_invocation_index) lane:u32){
 if(lane==0u){primal_cached_control.work=0u;}workgroupBarrier();
 for(var base=0u;base<motion.counts.x;base+=128u){let i=base+lane;var has_contacts=false;if(i<motion.counts.x){has_contacts=primal_counts(i).y>0u;}primal_cached_sums[lane]=vec2<f32>(select(0.0,1.0,has_contacts),0.0);workgroupBarrier();
  if(lane==0u){var offset=primal_cached_control.work;for(var k=0u;k<128u;k++){primal_cached_sums[k].y=f32(offset);offset+=u32(primal_cached_sums[k].x);}primal_cached_control.work=offset;}workgroupBarrier();
  if(has_contacts){motion_actors[u32(primal_cached_sums[lane].y)*128u+6u].x=i;}storageBarrier();workgroupBarrier();
 }
 if(lane==0u){atomicStore(&motion_control[33],primal_cached_control.work);}
}
fn primal_dual_solve(lane:u32,compacted:bool){
 let actors=select(motion.counts.x,atomicLoad(&motion_control[33]),compacted);
 if(!compacted){for(var i=lane;i<motion.counts.x;i+=128u){primal_initialize_one(i);for(var k=0u;k<primal_counts(i).x;k++){primal_put(i,10u+2u*k,vec4<f32>(0.0));primal_dual_put_low(i,k,0.0);}}storageBarrier();}
 for(var outer=0u;outer<3u;outer++){
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){primal_dual_start(primal_dual_index(at,compacted));}storageBarrier();
  for(var cg=0u;cg<64u;cg++){
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);primal_cache[i]=primal_dual_gather(i,true);}workgroupBarrier();var sums=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){sums+=primal_dual_operator(primal_dual_index(at,compacted));}primal_cached_sums[lane]=sums;primal_cached_reduce(lane);
   if(lane==0u){let t=primal_cached_sums[0];if(cg==0u){primal_cached_control.initial_rr=t.x;}let epsilon=0.25*motion_solve_reserve()/max(motion_value(8),1.0e-12);let tolerance=max(1.0e-20,min(primal_cached_control.initial_rr*0.00001,epsilon*epsilon*0.5));let work=t.x>tolerance&&t.y>1.0e-24;primal_cached_control.work=select(0u,1u,work);primal_cached_control.alpha=select(0.0,t.x/max(t.y,1.0e-30),work);primal_cached_control.rr=t.x;motion_store(40,1.0);atomicStore(&motion_control[35],0u);}storageBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
   for(var at=lane;at<actors;at+=128u){primal_dual_bound(primal_dual_index(at,compacted));}storageBarrier();var rr=0.0;for(var at=lane;at<actors;at+=128u){rr+=primal_dual_update(primal_dual_index(at,compacted));}primal_cached_sums[lane]=vec2<f32>(rr,0.0);primal_cached_reduce(lane);storageBarrier();
   if(lane==0u){primal_cached_control.beta=select(max(0.0,primal_cached_sums[0].x)/max(primal_cached_control.rr,1.0e-30),0.0,atomicLoad(&motion_control[35])!=0u||motion_value(40)<0.99999);}workgroupBarrier();
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let p=select(0.0,state.w+primal_cached_control.beta*state.y,primal_dual_active(i,k,state));primal_put(i,10u+2u*k,vec4<f32>(state.x,p,state.zw));}}storageBarrier();
  }
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);primal_put(i,5u,vec4<f32>(primal_free(i)+primal_cache[i],0.0,0.0));primal_dual_refine_rim(i);}storageBarrier();
 }
 for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,compacted);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let low=primal_dual_low(i,k);primal_put(i,10u+2u*k,vec4<f32>(state.x,low,state.zw));}}
}
@compute @workgroup_size(128) fn primal_dual_component(@builtin(local_invocation_index) lane:u32){primal_dual_solve(lane,false);}
@compute @workgroup_size(128) fn primal_dual_compact_component(@builtin(local_invocation_index) lane:u32){primal_dual_solve(lane,true);}
// Accelerated projected dual gradient candidate. Unlike bound-truncated CG,
// Block principal-pivot candidate: solve one complete free face before
// pivoting its violating multipliers together, rather than clipping each CG
// step at the first bound. Negative guesses never become physical impulses.
@compute @workgroup_size(128) fn primal_blockpivot_component(@builtin(local_invocation_index) lane:u32){
 let actors=atomicLoad(&motion_control[33]);
 for(var outer=0u;outer<3u;outer++){
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);var mask=0u;for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let state=primal_data(i,10u+2u*k);var velocity=primal_free(i)+primal_cache[i];if(row.x!=0xffffffffu){velocity-=primal_free(row.x)+primal_cache[row.x];}let residual=bitcast<f32>(row.w)-dot(bitcast<vec2<f32>>(row.yz),velocity);if(state.x>0.0||residual>=-max(0.00000001,motion.material.w/max(motion_value(8),1.0e-12))){mask|=1u<<k;}}primal_scratch[primal_slot(i,90u)]=vec4<u32>(mask,0u,0u,0u);}storageBarrier();
  for(var face=0u;face<8u;face++){
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){primal_dual_start(primal_dual_index(at,true));}storageBarrier();
   for(var cg=0u;cg<64u;cg++){
    for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,true);}workgroupBarrier();var sums=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){sums+=primal_dual_operator(primal_dual_index(at,true));}primal_cached_sums[lane]=sums;primal_cached_reduce(lane);
    if(lane==0u){let t=primal_cached_sums[0];if(cg==0u){primal_cached_control.initial_rr=t.x;}let epsilon=0.25*motion_solve_reserve()/max(motion_value(8),1.0e-12);let tolerance=max(1.0e-20,min(primal_cached_control.initial_rr*0.00001,epsilon*epsilon*0.5));let work=t.x>tolerance&&t.y>1.0e-24;primal_cached_control.work=select(0u,1u,work);primal_cached_control.alpha=select(0.0,t.x/max(t.y,1.0e-30),work);primal_cached_control.rr=t.x;motion_store(40,1.0);}storageBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
    var rr=0.0;for(var at=lane;at<actors;at+=128u){rr+=primal_dual_update(primal_dual_index(at,true));}primal_cached_sums[lane]=vec2<f32>(rr,0.0);primal_cached_reduce(lane);storageBarrier();if(lane==0u){primal_cached_control.beta=max(0.0,primal_cached_sums[0].x)/max(primal_cached_control.rr,1.0e-30);}workgroupBarrier();
    for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let p=select(0.0,state.w+primal_cached_control.beta*state.y,primal_dual_active(i,k,state));primal_put(i,10u+2u*k,vec4<f32>(state.x,p,state.zw));}}storageBarrier();
   }
   if(lane==0u){primal_cached_control.step_kind=0u;}workgroupBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();var changed=0.0;
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);let old_mask=primal_scratch[primal_slot(i,90u)].x;var mask=old_mask;for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let lambda=state.x+primal_dual_low(i,k);let bit=1u<<k;if((old_mask&bit)!=0u&&lambda<0.0){mask&=~bit;primal_dual_put_low(i,k,0.0);primal_put(i,10u+2u*k,vec4<f32>(0.0));}else if((old_mask&bit)==0u){let row=primal_row(i,k);var velocity=primal_free(i)+primal_cache[i];if(row.x!=0xffffffffu){velocity-=primal_free(row.x)+primal_cache[row.x];}let residual=bitcast<f32>(row.w)-dot(bitcast<vec2<f32>>(row.yz),velocity);if(residual>0.00000001){mask|=bit;}}}changed+=select(0.0,1.0,mask!=old_mask);primal_scratch[primal_slot(i,90u)].x=mask;}
   primal_cached_sums[lane]=vec2<f32>(changed,0.0);storageBarrier();primal_cached_reduce(lane);if(lane==0u){primal_cached_control.step_kind=select(0u,1u,primal_cached_sums[0].x>0.0);}workgroupBarrier();if(workgroupUniformLoad(&primal_cached_control.step_kind)==0u){break;}
  }
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);if(state.x+primal_dual_low(i,k)<0.0){primal_dual_put_low(i,k,0.0);primal_put(i,10u+2u*k,vec4<f32>(0.0));}}}storageBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_put(i,5u,vec4<f32>(primal_free(i)+primal_cache[i],0.0,0.0));primal_dual_refine_rim(i);}storageBarrier();
 }
 for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,primal_dual_low(i,k),state.zw));}}
}
// Accelerated projected dual gradient candidate. Unlike bound-truncated CG,
// this crosses active faces without global restarts. All output remains private.
fn primal_accelerated_gather(i:u32)->vec2<f32>{
 var value=vec4<f32>(0.0);for(var k=0u;k<primal_counts(i).y;k++){let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let state=primal_data(owner,10u+2u*(id%32u));let n=select(-1.0,1.0,owner==i)*bitcast<vec2<f32>>(row.yz);let product=n*state.y;let error=fma(n,vec2<f32>(state.y),-product)+n*state.w;let sum=motion_two_sum(value.xy,product);value=motion_two_sum(sum.xy,sum.zw+value.zw+error);}return value.xy+value.zw;
}
@compute @workgroup_size(128) fn primal_accelerated_component(@builtin(local_invocation_index) lane:u32){
 let actors=atomicLoad(&motion_control[33]);for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);atomicMax(&motion_control[34],primal_counts(i).y);}storageBarrier();
 // ||J J^T|| <= 2 max_degree max_row_norm_squared. Curved rows can
 // have a norm above one, so reduce that maximum rather than assuming it.
 var maximum=0.0;for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let n=bitcast<vec2<f32>>(primal_row(i,k).yz);maximum=max(maximum,dot(n,n));}}primal_cached_sums[lane]=vec2<f32>(maximum,0.0);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_cached_sums[lane].x=max(primal_cached_sums[lane].x,primal_cached_sums[lane+width].x);}workgroupBarrier();}
 if(lane==0u){primal_cached_control.alpha=0.49/max(1.0,f32(atomicLoad(&motion_control[34]))*primal_cached_sums[0].x);}workgroupBarrier();
 for(var outer=0u;outer<3u;outer++){
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,state.x,0.0,primal_dual_low(i,k)));}}storageBarrier();if(lane==0u){primal_cached_control.rr=1.0;}workgroupBarrier();
  for(var iteration=0u;iteration<512u;iteration++){
   if(lane==0u){let t=primal_cached_control.rr;let next=0.5*(1.0+sqrt(1.0+4.0*t*t));primal_cached_control.beta=(t-1.0)/next;primal_cached_control.rr=next;}workgroupBarrier();
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_accelerated_gather(i);}workgroupBarrier();var sums=vec2<f32>(0.0);
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var velocity=primal_free(i)+primal_cache[i];if(row.x!=0xffffffffu){velocity-=primal_free(row.x)+primal_cache[row.x];}let state=primal_data(i,10u+2u*k);let low=primal_dual_low(i,k);let residual=bitcast<f32>(row.w)-dot(n,velocity);let change=primal_cached_control.alpha*residual;let sum=motion_two_sum(vec2<f32>(state.y),vec2<f32>(change));var next=motion_two_sum(sum.xy,sum.zw+vec2<f32>(state.w+fma(primal_cached_control.alpha,residual,-change)));if(next.x+next.z<=0.0){next=vec4<f32>(0.0);}let difference=motion_two_sum(vec2<f32>(next.x),vec2<f32>(-state.x));let delta=motion_two_sum(difference.xy,difference.zw+vec2<f32>(next.z-low));let extrapolation=primal_cached_control.beta*delta.x;let momentum=motion_two_sum(vec2<f32>(next.x),vec2<f32>(extrapolation));let result=motion_two_sum(momentum.xy,momentum.zw+vec2<f32>(next.z+primal_cached_control.beta*delta.z+fma(primal_cached_control.beta,delta.x,-extrapolation)));primal_dual_put_low(i,k,next.z);primal_put(i,10u+2u*k,vec4<f32>(next.x,result.x,residual,result.z));let violation=select(max(0.0,residual),abs(residual),next.x>0.0);sums.x=max(sums.x,violation);sums.y+=delta.x*(state.y-next.x);}}
   primal_cached_sums[lane]=sums;storageBarrier();workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_cached_sums[lane].x=max(primal_cached_sums[lane].x,primal_cached_sums[lane+width].x);primal_cached_sums[lane].y+=primal_cached_sums[lane+width].y;}workgroupBarrier();}
   if(lane==0u){let tolerance=max(0.00000001,0.25*motion_solve_reserve()/max(motion_value(8),1.0e-12));primal_cached_control.work=select(0u,1u,primal_cached_sums[0].x>tolerance);primal_cached_control.step_kind=select(0u,1u,primal_cached_sums[0].y>0.0);if(primal_cached_control.step_kind!=0u){primal_cached_control.rr=1.0;}}workgroupBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
   if(workgroupUniformLoad(&primal_cached_control.step_kind)!=0u){for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,state.x,state.z,primal_dual_low(i,k)));}}storageBarrier();}
  }
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_put(i,5u,vec4<f32>(primal_free(i)+primal_cache[i],0.0,0.0));primal_dual_refine_rim(i);}storageBarrier();
 }
 for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,primal_dual_low(i,k),state.zw));}}
}
// MPRGP candidate: CG explores only the current free multiplier face. A
// proportioning step releases violated zero multipliers; a boundary hit is
// followed by a projected gradient expansion. Merely restarting ordinary CG
// at every bound hit is not this algorithm. See arXiv:2002.06077, Algorithms 1-4.
fn primal_mprgp_gradient(i:u32)->vec2<f32>{
 var result=vec2<f32>(0.0);for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var relative=primal_free(i)+primal_cache[i];if(row.x!=0xffffffffu){relative-=primal_free(row.x)+primal_cache[row.x];}let state=primal_data(i,10u+2u*k);let residual=bitcast<f32>(row.w)-dot(n,relative);let free=select(0.0,residual,state.x>0.0);let chopped=select(max(0.0,residual),0.0,state.x>0.0);primal_put(i,10u+2u*k,vec4<f32>(state.xy,residual,free));result+=vec2<f32>(free*free,chopped*chopped);}return result;
}
fn primal_mprgp_direction(i:u32,restart:bool){for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);var p=state.y;if(primal_cached_control.step_kind==1u){p=select(max(0.0,state.z),0.0,state.x>0.0);}else if(restart){p=state.w;}else{p=select(0.0,state.w+primal_cached_control.beta*p,state.x>0.0);}primal_put(i,10u+2u*k,vec4<f32>(state.x,p,state.zw));}}
fn primal_mprgp_operator(i:u32)->vec2<f32>{var result=vec2<f32>(0.0);for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var delta=primal_cache[i];if(row.x!=0xffffffffu){delta-=primal_cache[row.x];}let state=primal_data(i,10u+2u*k);let ap=dot(n,delta);result+=vec2<f32>(state.z*state.y,state.y*ap);primal_put(i,10u+2u*k,vec4<f32>(state.xyz,ap));}return result;}
fn primal_mprgp_apply(i:u32,alpha:f32,expansion:bool){
 for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let direction=select(state.y,state.w,expansion);let change=alpha*direction;let sum=motion_two_sum(vec2<f32>(state.x),vec2<f32>(change));var parts=motion_two_sum(sum.xy,sum.zw+vec2<f32>(primal_dual_low(i,k)+fma(alpha,direction,-change)));
  // Roundoff at a maximal feasible bound must not leave a spurious tiny
  // positive multiplier forever on the wrong free face. Only private guesses
  // change; published positions still require continuous/endpoint admission.
  let rounding=0.000000476837158203125*(abs(state.x)+abs(change));if(parts.x+parts.z<=0.0||(!expansion&&change<0.0&&motion_value(40)<0.99999&&parts.x+parts.z<=rounding)){parts=vec4<f32>(0.0);}let next=parts.x;if((state.x>0.0)!=(next>0.0)){atomicStore(&motion_control[35],1u);}primal_dual_put_low(i,k,parts.z);primal_put(i,10u+2u*k,vec4<f32>(next,state.yzw));
 }
}
@compute @workgroup_size(128) fn primal_mprgp_component(@builtin(local_invocation_index) lane:u32){
 let actors=atomicLoad(&motion_control[33]);for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);atomicMax(&motion_control[34],primal_counts(i).y);}storageBarrier();
 for(var outer=0u;outer<3u;outer++){
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();var initial=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){initial+=primal_mprgp_gradient(primal_dual_index(at,true));}primal_cached_sums[lane]=initial;primal_cached_reduce(lane);if(lane==0u){primal_cached_control.free_rr=primal_cached_sums[0].x;primal_cached_control.chopped_rr=primal_cached_sums[0].y;primal_cached_control.initial_rr=primal_cached_sums[0].x+primal_cached_sums[0].y;primal_cached_control.beta=0.0;}storageBarrier();
  for(var iteration=0u;iteration<256u;iteration++){
   if(lane==0u){let epsilon=0.25*motion_solve_reserve()/max(motion_value(8),1.0e-12);let tolerance=max(1.0e-20,min(primal_cached_control.initial_rr*0.00001,epsilon*epsilon*0.5));primal_cached_control.work=select(0u,1u,primal_cached_control.free_rr+primal_cached_control.chopped_rr>tolerance);primal_cached_control.step_kind=select(0u,1u,primal_cached_control.chopped_rr>primal_cached_control.free_rr);motion_store(40,1.0);atomicStore(&motion_control[35],0u);}storageBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}
   for(var at=lane;at<actors;at+=128u){primal_mprgp_direction(primal_dual_index(at,true),iteration==0u||primal_cached_control.beta==0.0);}storageBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,true);}workgroupBarrier();var dots=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){dots+=primal_mprgp_operator(primal_dual_index(at,true));}primal_cached_sums[lane]=dots;primal_cached_reduce(lane);
   if(lane==0u){let t=primal_cached_sums[0];primal_cached_control.alpha=max(0.0,t.x)/max(t.y,1.0e-30);primal_cached_control.work=select(0u,1u,t.x>0.0&&t.y>1.0e-24);}workgroupBarrier();if(workgroupUniformLoad(&primal_cached_control.work)==0u){break;}for(var at=lane;at<actors;at+=128u){primal_dual_bound(primal_dual_index(at,true));}storageBarrier();
   for(var at=lane;at<actors;at+=128u){primal_mprgp_apply(primal_dual_index(at,true),primal_cached_control.alpha*motion_value(40),false);}storageBarrier();
   for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();var norms=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){norms+=primal_mprgp_gradient(primal_dual_index(at,true));}primal_cached_sums[lane]=norms;primal_cached_reduce(lane);storageBarrier();
   if(lane==0u){primal_cached_control.work=select(0u,1u,primal_cached_control.step_kind==0u&&motion_value(40)<0.99999);}workgroupBarrier();
   if(workgroupUniformLoad(&primal_cached_control.work)!=0u){
    let alpha=0.49/f32(max(1u,atomicLoad(&motion_control[34])));for(var at=lane;at<actors;at+=128u){primal_mprgp_apply(primal_dual_index(at,true),alpha,true);}storageBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();norms=vec2<f32>(0.0);for(var at=lane;at<actors;at+=128u){norms+=primal_mprgp_gradient(primal_dual_index(at,true));}primal_cached_sums[lane]=norms;primal_cached_reduce(lane);storageBarrier();
   }
   if(lane==0u){let next=primal_cached_sums[0];let restart=primal_cached_control.step_kind!=0u||motion_value(40)<0.99999||atomicLoad(&motion_control[35])!=0u;primal_cached_control.beta=select(next.x/max(primal_cached_control.free_rr,1.0e-30),0.0,restart);primal_cached_control.free_rr=next.x;primal_cached_control.chopped_rr=next.y;}workgroupBarrier();
  }
  for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_cache[i]=primal_dual_gather(i,false);}workgroupBarrier();for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);primal_put(i,5u,vec4<f32>(primal_free(i)+primal_cache[i],0.0,0.0));primal_dual_refine_rim(i);}storageBarrier();
 }
 for(var at=lane;at<actors;at+=128u){let i=primal_dual_index(at,true);for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,primal_dual_low(i,k),state.zw));}}
}
// Parallel implementation of the same QP. Dispatch boundaries synchronize
// storage globally; workgroup barriers are never used as a cross-group fence.
fn primal_dual_global_active(i:u32)->bool{return i<motion.counts.x&&motion_value(0)>0.0;}
@compute @workgroup_size(128) fn primal_dual_global_solution(@builtin(global_invocation_id) gid:vec3<u32>){if(primal_dual_global_active(gid.x)){primal_put(gid.x,2u,vec4<f32>(primal_dual_gather(gid.x,false),0.0,0.0));}}
@compute @workgroup_size(128) fn primal_dual_global_direction(@builtin(global_invocation_id) gid:vec3<u32>){if(primal_dual_global_active(gid.x)){primal_put(gid.x,2u,vec4<f32>(primal_dual_gather(gid.x,true),0.0,0.0));}}
@compute @workgroup_size(128) fn primal_dual_global_start(@builtin(global_invocation_id) gid:vec3<u32>){if(primal_dual_global_active(gid.x)){primal_dual_start(gid.x);}}
fn primal_dual_global_reduce(lane:u32,group:u32,value:vec2<f32>){primal_cached_sums[lane]=value;workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){primal_cached_sums[lane]+=primal_cached_sums[lane+width];}workgroupBarrier();}if(lane==0u){primal_put(group,1u,vec4<f32>(primal_cached_sums[0],0.0,0.0));}}
@compute @workgroup_size(128) fn primal_dual_global_operator(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){var value=vec2<f32>(0.0);if(primal_dual_global_active(gid.x)){value=primal_dual_operator(gid.x);}primal_dual_global_reduce(lane,group.x,value);}
@compute @workgroup_size(128) fn primal_dual_global_bound(@builtin(global_invocation_id) gid:vec3<u32>){if(primal_dual_global_active(gid.x)){primal_dual_bound(gid.x);}}
@compute @workgroup_size(128) fn primal_dual_global_update(@builtin(global_invocation_id) gid:vec3<u32>,@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){var rr=0.0;if(primal_dual_global_active(gid.x)){rr=primal_dual_update(gid.x);}primal_dual_global_reduce(lane,group.x,vec2<f32>(rr,0.0));}
@compute @workgroup_size(128) fn primal_dual_global_conjugate(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(!primal_dual_global_active(i)){return;}for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);let p=select(0.0,state.w+motion_value(37)*state.y,primal_dual_active(i,k,state));primal_put(i,10u+2u*k,vec4<f32>(state.x,p,state.zw));}}
@compute @workgroup_size(128) fn primal_dual_global_refine(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(primal_dual_global_active(i)){primal_put(i,5u,vec4<f32>(primal_free(i)+primal_data(i,2u).xy,0.0,0.0));primal_dual_refine_rim(i);}}
@compute @workgroup_size(128) fn primal_dual_global_warm_end(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(!primal_dual_global_active(i)){return;}for(var k=0u;k<primal_counts(i).x;k++){let state=primal_data(i,10u+2u*k);primal_put(i,10u+2u*k,vec4<f32>(state.x,primal_dual_low(i,k),state.zw));}}
fn primal_dual_global_totals()->vec2<f32>{var total=vec2<f32>(0.0);for(var g=0u;g<(motion.counts.x+127u)/128u;g++){total+=primal_data(g,1u).xy;}return total;}
@compute @workgroup_size(1) fn primal_dual_global_begin(){atomicStore(&motion_control[39],0u);atomicStore(&motion_dispatch_args[3],atomicLoad(&motion_dispatch_args[0]));}
@compute @workgroup_size(1) fn primal_dual_global_alpha(){if(atomicLoad(&motion_dispatch_args[3])==0u){return;}let total=primal_dual_global_totals();if(atomicLoad(&motion_control[39])==0u){motion_store(41,total.x);}let epsilon=0.25*motion_solve_reserve()/max(motion_value(8),1.0e-12);let tolerance=max(1.0e-20,min(motion_value(41)*0.00001,epsilon*epsilon*0.5));let has_work=total.x>tolerance&&total.y>1.0e-24;motion_store(36,select(0.0,total.x/max(total.y,1.0e-30),has_work));motion_store(38,total.x);motion_store(40,1.0);atomicStore(&motion_control[35],0u);if(!has_work){atomicStore(&motion_dispatch_args[3],0u);}}
@compute @workgroup_size(1) fn primal_dual_global_beta(){if(atomicLoad(&motion_dispatch_args[3])==0u){return;}let rr=primal_dual_global_totals().x;let restart=atomicLoad(&motion_control[35])!=0u||motion_value(40)<0.99999;motion_store(37,select(max(0.0,rr)/max(motion_value(38),1.0e-30),0.0,restart));atomicAdd(&motion_control[39],1u);}
`
);

// runtime-wheel-44/vf-contact-augmented-velocity-wgsl.mjs
var CONTACT_AUGMENTED_VELOCITY_WGSL = (
  /* wgsl */
  `
const AL_CACHE_ENABLED=false;
override AL_AFFINE_PRECONDITIONER=false;
fn al_rim_constraint(i:u32,v:vec2<f32>)->f32{
 let current=primal_data(i,7u);let h=max(motion_value(8),1.0e-12);
 let endpoint=motion_offset_parts(motion_compensated(current.xy,current.zw,v*h));
 return (motion_rim_gap_parts(endpoint)-motion_solve_reserve())/h;
}
fn al_initialize_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}
 let next_counts=motion_actors[i*128u+4u].xy;let old_count=primal_counts(i).x;
 // Match before overwriting headers. Temporary x never overwrites old lambda y.
 for(var k=0u;k<next_counts.x;k++){
  let a=dense_row(i,k);let row=motion_actors[a];let key=motion_actors[a+2u].y;var lambda=0.0;
  for(var j=0u;j<min(old_count,32u);j++){
   let old=primal_row(i,j);let state=primal_data(i,10u+2u*j);
   if(AL_CACHE_ENABLED&&old.x==row.x&&bitcast<u32>(state.w)==key&&dot(bitcast<vec2<f32>>(old.yz),bitcast<vec2<f32>>(row.yz))>0.9){lambda=max(0.0,state.y);break;}
  }
  var state=primal_data(i,10u+2u*k);state.x=lambda;primal_put(i,10u+2u*k,state);
 }
 let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]).zw;
 primal_put(i,5u,vec4<f32>(free,0.0,0.0));primal_put(i,6u,vec4<f32>(free,0.0,0.0));primal_put(i,7u,motion_position_parts(i,0.0));
 for(var k=0u;k<next_counts.x;k++){
  let a=dense_row(i,k);let row=motion_actors[a];let lambda=primal_data(i,10u+2u*k).x;
  primal_scratch[primal_slot(i,9u+2u*k)]=vec4<u32>(row.xyz,motion_actors[a+2u].x);
  primal_put(i,10u+2u*k,vec4<f32>(0.0,lambda,0.0,bitcast<f32>(motion_actors[a+2u].y)));
 }
 for(var k=0u;k<(next_counts.y+3u)/4u;k++){primal_scratch[primal_slot(i,73u+k)]=motion_actors[i*128u+8u+k];}
 primal_scratch[primal_slot(i,89u)]=vec4<u32>(next_counts,0u,0u);
 if(!AL_CACHE_ENABLED){primal_put(i,90u,vec4<f32>(0.0));}
}
fn al_seed_velocity_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}var v=primal_free(i);
 for(var k=0u;k<primal_counts(i).y;k++){let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);v+=select(-1.0,1.0,owner==i)*bitcast<vec2<f32>>(row.yz)*primal_data(owner,10u+2u*(id%32u)).y;}
 let p=motion_offset_parts(primal_data(i,7u));v-=max(0.0,primal_data(i,90u).x)*p.xy/max(motion_length(p.xy),1.0e-12);primal_put(i,5u,vec4<f32>(v,0.0,0.0));
}
fn al_weights_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}let mu=motion_value(47);
 for(var k=0u;k<primal_counts(i).x;k++){
  let row=primal_row(i,k);let c=primal_slack(i,row,dense_row(i,k));var state=primal_data(i,10u+2u*k);
  state.x=select(0.0,mu,c-state.y/mu<=0.0);state.z=max(0.0,state.y-mu*c);primal_put(i,10u+2u*k,state);
 }
}
fn al_gradient_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}
 let mu=motion_value(47);let h=max(motion_value(8),1.0e-12);var gradient=primal_velocity(i)-primal_free(i);var diagonal=vec2<f32>(1.0);var off=0.0;
 for(var k=0u;k<primal_counts(i).y;k++){
  let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let n=bitcast<vec2<f32>>(row.yz);let state=primal_data(owner,10u+2u*(id%32u));
  gradient-=select(-1.0,1.0,owner==i)*n*state.z;diagonal+=state.x*n*n;off+=state.x*n.x*n.y;
 }
 let p=primal_endpoint(i);let radius=max(motion_length(p.xy),1.0e-12);let n=p.xy/radius;let c=al_rim_constraint(i,primal_velocity(i));let lambda=max(0.0,primal_data(i,90u).x);let force=max(0.0,lambda-mu*c);
 let engaged=c-lambda/mu<=0.0;let weight=select(0.0,mu,engaged);let tangent=force*h/radius;
 let rim=vec3<f32>(weight*n.x*n.x+tangent*n.y*n.y,(weight-tangent)*n.x*n.y,weight*n.y*n.y+tangent*n.x*n.x);
 primal_put(i,8u,vec4<f32>(rim,0.0));gradient+=force*n;diagonal+=rim.xz;off+=rim.y;
 if(any((bitcast<vec2<u32>>(gradient)&vec2<u32>(0x7f800000u))==vec2<u32>(0x7f800000u))||any((bitcast<vec2<u32>>(diagonal)&vec2<u32>(0x7f800000u))==vec2<u32>(0x7f800000u))){atomicOr(&motion_control[6],32u);return;}
 let r=-gradient;let z=primal_block_apply(primal_block_inverse(diagonal,off),r);primal_put(i,0u,vec4<f32>(gradient,diagonal));primal_put(i,1u,vec4<f32>(z,r));primal_put(i,2u,vec4<f32>(z,0.0,0.0));primal_put(i,3u,vec4<f32>(0.0,0.0,off,0.0));
}
fn al_energy_one(i:u32)->vec2<f32>{
 if(i>=motion.counts.x||motion_value(0)==0.0){return vec2<f32>(0.0);}
 let old=primal_velocity(i);let trial=primal_data(i,4u).xy;let free=primal_free(i);let mu=motion_value(47);var energy=0.5*vec2<f32>(dot(old-free,old-free),dot(trial-free,trial-free));
 for(var k=0u;k<primal_counts(i).x;k++){
  let row=primal_row(i,k);var relative=trial;if(row.x!=0xffffffffu){relative-=primal_data(row.x,4u).xy;}
  let lambda=primal_data(i,10u+2u*k).y;let c=vec2<f32>(primal_slack(i,row,dense_row(i,k)),dot(bitcast<vec2<f32>>(row.yz),relative)-bitcast<f32>(row.w));let residual=min(c-vec2<f32>(lambda/mu),vec2<f32>(0.0));energy+=0.5*mu*residual*residual;
 }
 let lambda=max(0.0,primal_data(i,90u).x);let residual=min(vec2<f32>(al_rim_constraint(i,old),al_rim_constraint(i,trial))-vec2<f32>(lambda/mu),vec2<f32>(0.0));energy+=0.5*mu*residual*residual;
 energy.y-=0.0001*motion_value(40)*dot(primal_data(i,0u).xy,primal_data(i,2u).zw);return energy;
}
fn al_multipliers_one(i:u32){
 if(i>=motion.counts.x||motion_value(0)==0.0){return;}let mu=motion_value(47);
 for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);var state=primal_data(i,10u+2u*k);state.y=max(0.0,state.y-mu*primal_slack(i,row,dense_row(i,k)));primal_put(i,10u+2u*k,state);}
 let lambda=max(0.0,primal_data(i,90u).x);primal_put(i,90u,vec4<f32>(max(0.0,lambda-mu*al_rim_constraint(i,primal_velocity(i))),0.0,0.0,0.0));
}
struct AlController {work:u32,alpha:f32,beta:f32,initial_rr:f32}
// Portable cache plus 6-DOF additive affine preconditioner fits 16 KiB.
// The host rejects larger components; no silent truncation or batching claim.
var<workgroup> al_vectors:array<vec2<f32>,1908>;
var<workgroup> al_sums:array<vec2<f32>,64>;
var<workgroup> al_partial:array<vec2<f32>,4>;
var<workgroup> al_controller:AlController;
var<workgroup> al_coarse:array<f32,88>;
fn al_basis(i:u32)->vec3<f32>{let p=motion_offset_parts(primal_data(i,7u));return vec3<f32>(1.0,(p.xy+p.zw)/WHEEL_RADIUS);}
fn al_upper(a:u32,b:u32)->u32{return a*(13u-a)/2u+b-a;}
fn al_coarse_build(lane:u32){
 // Reuse the direction-vector cache while no CG direction is live. This avoids
 // float atomics and leaves the standard 16-KiB workgroup limit unchanged.
 var matrix:array<f32,21>;for(var k=0u;k<21u;k++){matrix[k]=0.0;}
 for(var i=lane;i<motion.counts.x;i+=64u){let basis=al_basis(i);let rim=primal_data(i,8u);
  for(var a=0u;a<6u;a++){for(var b=a;b<6u;b++){let ax=a%2u;let bx=b%2u;var value=rim.y;if(ax==bx){value=1.0+select(rim.x,rim.z,ax==1u);}matrix[al_upper(a,b)]+=basis[a/2u]*basis[b/2u]*value;}}
  for(var k=0u;k<primal_counts(i).x;k++){let row=primal_row(i,k);let n=bitcast<vec2<f32>>(row.yz);var difference=basis;if(row.x!=0xffffffffu){difference-=al_basis(row.x);}let weight=primal_weight(i,k);
   for(var a=0u;a<6u;a++){for(var b=a;b<6u;b++){matrix[al_upper(a,b)]+=weight*difference[a/2u]*n[a%2u]*difference[b/2u]*n[b%2u];}}
  }
 }
 for(var k=0u;k<11u;k++){var y=0.0;if(2u*k+1u<21u){y=matrix[2u*k+1u];}al_vectors[k*64u+lane]=vec2<f32>(matrix[2u*k],y);}workgroupBarrier();
 if(lane==0u){for(var a=0u;a<6u;a++){for(var b=a;b<6u;b++){let k=al_upper(a,b);var value=0.0;for(var l=0u;l<64u;l++){value+=al_vectors[(k/2u)*64u+l][k%2u];}al_coarse[a*6u+b]=value;al_coarse[b*6u+a]=value;}}
  var scale=1.0;for(var a=0u;a<6u;a++){scale=max(scale,al_coarse[a*6u+a]);}var jitter=scale*0.00001;var success=false;
  for(var retry=0u;retry<10u;retry++){success=true;for(var a=0u;a<6u;a++){for(var b=0u;b<=a;b++){var value=al_coarse[a*6u+b];if(a==b){value+=jitter;}for(var k=0u;k<b;k++){value-=al_coarse[36u+a*6u+k]*al_coarse[36u+b*6u+k];}if(a==b){success=success&&value>0.0;al_coarse[36u+a*6u+b]=sqrt(max(value,1.0e-20));}else{al_coarse[36u+a*6u+b]=value/al_coarse[36u+b*6u+b];}}}if(success){break;}jitter*=2.0;}
  // Failure falls back to the block preconditioner, never to unchecked motion.
  al_coarse[84]=select(0.0,1.0,success);
 }workgroupBarrier();
}
fn al_coarse_apply(lane:u32){
 workgroupBarrier();var rhs:array<f32,6>;for(var k=0u;k<6u;k++){rhs[k]=0.0;}
 for(var i=lane;i<motion.counts.x;i+=64u){let basis=al_basis(i);let r=primal_data(i,1u).zw;for(var k=0u;k<6u;k++){rhs[k]+=basis[k/2u]*r[k%2u];}}
 for(var k=0u;k<3u;k++){al_vectors[k*64u+lane]=vec2<f32>(rhs[2u*k],rhs[2u*k+1u]);}workgroupBarrier();
 if(lane==0u){for(var k=0u;k<6u;k++){var value=0.0;for(var l=0u;l<64u;l++){value+=al_vectors[(k/2u)*64u+l][k%2u];}al_coarse[72u+k]=value;}
  for(var a=0u;a<6u;a++){var value=al_coarse[72u+a];for(var k=0u;k<a;k++){value-=al_coarse[36u+a*6u+k]*al_coarse[78u+k];}al_coarse[78u+a]=value/al_coarse[36u+a*6u+a];}
  for(var step=0u;step<6u;step++){let a=5u-step;var value=al_coarse[78u+a];for(var k=a+1u;k<6u;k++){value-=al_coarse[36u+k*6u+a]*al_coarse[78u+k];}al_coarse[78u+a]=value/al_coarse[36u+a*6u+a];}
 }workgroupBarrier();
 for(var i=lane;i<motion.counts.x;i+=64u){let basis=al_basis(i);var correction=vec2<f32>(0.0);for(var k=0u;k<3u;k++){correction+=basis[k]*vec2<f32>(al_coarse[78u+2u*k],al_coarse[79u+2u*k]);}let state=primal_data(i,2u);primal_put(i,2u,vec4<f32>(state.xy+correction*al_coarse[84],state.zw));}
}
fn al_reduce(lane:u32){
 workgroupBarrier();if(lane<4u){var total=vec2<f32>(0.0);for(var k=lane;k<64u;k+=4u){total+=al_sums[k];}al_partial[lane]=total;}workgroupBarrier();
 // The caller's lane-zero controller is followed by an execution barrier.
 // Other lanes never consume this scalar sum before that controller finishes.
 if(lane==0u){al_sums[0]=(al_partial[0]+al_partial[1])+(al_partial[2]+al_partial[3]);}
}
fn al_cached_operator_one(i:u32)->vec2<f32>{
 let p=al_vectors[i];var ap=p;
 for(var k=0u;k<primal_counts(i).y;k++){
  let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let n=bitcast<vec2<f32>>(row.yz);let j=select(owner,row.x,owner==i);var other=vec2<f32>(0.0);if(j!=0xffffffffu){other=al_vectors[j];}
  ap+=n*primal_weight(owner,id%32u)*dot(n,p-other);
 }
 let rim=primal_data(i,8u);ap+=vec2<f32>(rim.x*p.x+rim.y*p.y,rim.y*p.x+rim.z*p.y);primal_put(i,3u,vec4<f32>(ap,primal_data(i,3u).z,0.0));return vec2<f32>(dot(primal_data(i,1u).zw,primal_data(i,2u).xy),dot(p,ap));
}
fn al_cached_update_one(i:u32)->f32{
 let residual=primal_data(i,1u).zw-al_controller.alpha*primal_data(i,3u).xy;let z=primal_block_apply(primal_block_inverse(primal_data(i,0u).zw,primal_data(i,3u).z),residual);let d=primal_data(i,2u).zw+al_controller.alpha*al_vectors[i];primal_put(i,1u,vec4<f32>(al_vectors[i],residual));primal_put(i,2u,vec4<f32>(z,d));return dot(residual,z);
}
@compute @workgroup_size(64) fn al_component(@builtin(local_invocation_index) lane:u32){
 for(var i=lane;i<motion.counts.x;i+=64u){al_initialize_one(i);}storageBarrier();if(lane==0u){motion_store(47,100000.0);}storageBarrier();
 for(var i=lane;i<motion.counts.x;i+=64u){al_seed_velocity_one(i);}storageBarrier();
 for(var outer=0u;outer<4u;outer++){
  for(var newton=0u;newton<2u;newton++){
   for(var i=lane;i<motion.counts.x;i+=64u){al_weights_one(i);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=64u){al_gradient_one(i);}storageBarrier();
   if(AL_AFFINE_PRECONDITIONER){al_coarse_build(lane);al_coarse_apply(lane);for(var i=lane;i<motion.counts.x;i+=64u){let state=primal_data(i,1u);primal_put(i,1u,vec4<f32>(primal_data(i,2u).xy,state.zw));}}
   for(var cg=0u;cg<64u;cg++){
    for(var i=lane;i<motion.counts.x;i+=64u){al_vectors[i]=primal_data(i,1u).xy;}workgroupBarrier();
    var sums=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=64u){sums+=al_cached_operator_one(i);}al_sums[lane]=sums;al_reduce(lane);
    if(lane==0u){let t=al_sums[0];if(cg==0u){al_controller.initial_rr=t.x;}let work=t.x>max(1.0e-20,al_controller.initial_rr*0.0000000001)&&t.y>1.0e-24;al_controller.work=select(0u,1u,work);al_controller.alpha=select(0.0,t.x/max(t.y,1.0e-30),work);}workgroupBarrier();
    if(workgroupUniformLoad(&al_controller.work)==0u){break;}
    for(var i=lane;i<motion.counts.x;i+=64u){al_cached_update_one(i);}if(AL_AFFINE_PRECONDITIONER){al_coarse_apply(lane);}
    var rr=0.0;for(var i=lane;i<motion.counts.x;i+=64u){rr+=dot(primal_data(i,1u).zw,primal_data(i,2u).xy);}al_sums[lane]=vec2<f32>(rr,sums.x);al_reduce(lane);
    if(lane==0u){al_controller.beta=al_sums[0].x/max(al_sums[0].y,1.0e-30);}workgroupBarrier();for(var i=lane;i<motion.counts.x;i+=64u){let old=primal_data(i,1u);primal_put(i,1u,vec4<f32>(primal_data(i,2u).xy+al_controller.beta*old.xy,old.zw));}
   }
   if(lane==0u){motion_store(40,1.0);}storageBarrier();
   for(var retry=0u;retry<16u;retry++){
    if(lane==0u){atomicStore(&motion_control[39],0u);}storageBarrier();for(var i=lane;i<motion.counts.x;i+=64u){primal_trial_one(i);}storageBarrier();
    var energy=vec2<f32>(0.0);for(var i=lane;i<motion.counts.x;i+=64u){energy+=al_energy_one(i);}al_sums[lane]=energy;al_reduce(lane);
    if(lane==0u){let failed=al_sums[0].y>al_sums[0].x;atomicStore(&motion_control[39],select(0u,1u,failed));al_controller.work=select(0u,1u,failed);if(retry<15u&&failed){motion_store(40,motion_value(40)*0.5);}}storageBarrier();
    if(workgroupUniformLoad(&al_controller.work)==0u){break;}
   }
   for(var i=lane;i<motion.counts.x;i+=64u){primal_line_apply_one(i);}storageBarrier();
  }
  for(var i=lane;i<motion.counts.x;i+=64u){al_multipliers_one(i);}storageBarrier();
 }
}
`
);

// runtime-wheel-44/vf-contact-tiled-projection-wgsl.mjs
var CONTACT_TILED_PROJECTION_WGSL = (
  /* wgsl */
  `
override CONTACT_TILE_COLOUR=0u;
override CONTACT_TILE_ITERATIONS=32u;
var<workgroup> contact_tile_velocity:array<vec2<f32>,400>;
var<workgroup> contact_tile_id:array<u32,400>;
var<workgroup> contact_tile_count:array<u32,100>;
var<workgroup> contact_tile_work:u32;
@compute @workgroup_size(128) fn contact_tiled_warm(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}var impulse=vec4<f32>(0.0);
 for(var k=0u;k<primal_counts(i).y;k++){let id=primal_incident(i,k);let owner=id/32u;let row=primal_row(owner,id%32u);let n=select(-1.0,1.0,owner==i)*bitcast<vec2<f32>>(row.yz);let lambda=primal_data(owner,10u+2u*(id%32u)).x;let product=n*lambda;let sum=motion_two_sum(impulse.xy,product);impulse=motion_two_sum(sum.xy,sum.zw+impulse.zw+fma(n,vec2<f32>(lambda),-product));}
 for(var k=0u;k<primal_counts(i).x;k++){let at=dense_row(i,k)+1u;var p=motion_actors[at];p.x=bitcast<u32>(primal_data(i,10u+2u*k).x);motion_actors[at]=p;}
 let state=motion_state(i);motion_write(i,vec4<f32>(state.xy,primal_free(i)+impulse.xy+impulse.zw));
}
@compute @workgroup_size(128) fn contact_tiled_save(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0){return;}for(var k=0u;k<primal_counts(i).x;k++){let at=dense_row(i,k);let normal=bitcast<vec4<f32>>(motion_actors[at+1u]).x;let tangent=bitcast<vec4<f32>>(motion_actors[at+2u]).z;primal_put(i,10u+2u*k,vec4<f32>(normal,0.0,tangent,0.0));}
}
fn contact_tile_local(cell:vec2<i32>,origin:vec2<i32>,id:u32)->u32{
 let local=cell-origin;if(any(local<vec2<i32>(0))||any(local>=vec2<i32>(10))){return 0xffffffffu;}let bucket=u32(local.x+10*local.y);
 for(var k=0u;k<contact_tile_count[bucket];k++){let at=bucket*4u+k;if(contact_tile_id[at]==id){return at;}}return 0xffffffffu;
}
@compute @workgroup_size(128) fn contact_tiled_project(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 if(lane==0u){contact_tile_work=select(0u,1u,motion_value(0)>0.0&&atomicLoad(&motion_control[6])==0u);}workgroupBarrier();if(workgroupUniformLoad(&contact_tile_work)==0u){return;}
 let tiles=(motion.grid.x+7u)/8u;let columns=(tiles+2u)/3u;let tile=vec2<u32>((group.x%columns)*3u+CONTACT_TILE_COLOUR%3u,(group.x/columns)*3u+CONTACT_TILE_COLOUR/3u);
 if(any(tile>=vec2<u32>(tiles))){return;}let origin=vec2<i32>(tile*8u)-vec2<i32>(1);
 if(lane<100u){let cell=origin+vec2<i32>(i32(lane%10u),i32(lane/10u));var count=0u;if(motion_valid(cell)){count=atomicLoad(&motion_cells[motion_bucket(cell)]);}
  // A static cell has width 1.1 diameters. Dividing it into four squares
  // gives diagonal .55*sqrt(2)<1 diameter; exclusion implies <=4 centres.
  // Never truncate a violation of that proven packing bound.
  if(count>4u){atomicOr(&motion_control[6],64u);}contact_tile_count[lane]=min(count,4u);
  for(var k=0u;k<min(count,4u);k++){let id=atomicLoad(&motion_items[motion_bucket(cell)*motion.grid.z+k]);contact_tile_id[lane*4u+k]=id;contact_tile_velocity[lane*4u+k]=motion_state(id).zw;}
 }workgroupBarrier();
 if(lane==0u){var count=0u;for(var k=0u;k<100u;k++){count+=contact_tile_count[k];}contact_tile_work=count;}workgroupBarrier();if(workgroupUniformLoad(&contact_tile_work)==0u){return;}
 for(var iteration=0u;iteration<CONTACT_TILE_ITERATIONS;iteration++){
  for(var colour=0u;colour<9u;colour++){
   if(lane<100u){let local=vec2<u32>(lane%10u,lane/10u);
    // Owners are interior cells; their complete one-cell neighborhoods are
    // loaded in the halo. Nine mini-colours have disjoint write neighborhoods.
    if(all(local>=vec2<u32>(1))&&all(local<=vec2<u32>(8))&&local.x%3u+3u*(local.y%3u)==colour){
     for(var slot=0u;slot<contact_tile_count[lane];slot++){let own_at=lane*4u+slot;let i=contact_tile_id[own_at];let rows=motion_actors[i*128u+4u].x;
      for(var k=0u;k<rows;k++){let at=dense_row(i,k);let row=motion_actors[at];let n=bitcast<vec2<f32>>(row.yz);let t=vec2<f32>(-n.y,n.x);var p=bitcast<vec4<f32>>(motion_actors[at+1u]);var q=bitcast<vec4<f32>>(motion_actors[at+2u]);var other_at=0xffffffffu;var other=vec2<f32>(0.0);
       if(row.x!=0xffffffffu){other_at=contact_tile_local(motion_cell(motion_state(row.x).xy),origin,row.x);if(other_at==0xffffffffu){atomicOr(&motion_control[6],128u);continue;}other=contact_tile_velocity[other_at];}
       let relative=contact_tile_velocity[own_at]-other;let diagonal=select(2.0,1.0,row.x==0xffffffffu)*dot(n,n);
       let normal=max(0.0,p.x+(bitcast<f32>(motion_actors[at+2u].x)-dot(n,relative))/max(diagonal,1.0e-20));let bound=bitcast<f32>(row.w)*normal;
       var tangent_target=0.0;if(row.x==0xffffffffu){let free=bitcast<vec4<f32>>(motion_actors[i*128u+2u]).zw;tangent_target=q.w+dot(t,free);}
       let tangent=clamp(q.z+(tangent_target-dot(t,relative))/max(diagonal,1.0e-20),-bound,bound);let impulse=n*(normal-p.x)+t*(tangent-q.z);p.x=normal;q.z=tangent;
       contact_tile_velocity[own_at]+=impulse;if(other_at!=0xffffffffu){contact_tile_velocity[other_at]-=impulse;}motion_actors[at+1u]=bitcast<vec4<u32>>(p);motion_actors[at+2u]=bitcast<vec4<u32>>(q);
      }
     }
    }
   // Only this owner invocation reads/writes its multiplier records. Neighbor
   // coupling uses shared velocities, not those records: a shared-memory
   // fence suffices here. Dispatch boundaries fence the next macro-colour.
   }workgroupBarrier();
  }
 }
 // Same macro-colour tile windows are 24 cells apart and only 10 wide.
 // Halo commits cannot race another workgroup. These are PRIVATE velocities;
 // physical positions are still committed only by full continuous admission.
 for(var at=lane;at<400u;at+=128u){let cell=at/4u;if(at%4u<contact_tile_count[cell]){let id=contact_tile_id[at];let state=motion_state(id);motion_write(id,vec4<f32>(state.xy,contact_tile_velocity[at]));}}
}
`
);

// runtime-wheel-44/vf-contact-cached-star-wgsl.mjs
var CONTACT_CACHED_STAR_WGSL = (
  /* wgsl */
  `
override CONTACT_STAR_COLOUR=0u;
override CONTACT_STAR_ITERATIONS=64u;
override CONTACT_STAR_CG=false;
override CONTACT_STAR_COMPACT=false;
@group(2) @binding(11) var<storage,read_write> contact_star_cells:array<u32>;
@group(2) @binding(12) var<storage,read_write> contact_star_args:array<atomic<u32>>;
@compute @workgroup_size(1) fn contact_star_reset(){
 for(var colour=0u;colour<9u;colour++){atomicStore(&contact_star_args[3u*colour],0u);atomicStore(&contact_star_args[3u*colour+1u],1u);atomicStore(&contact_star_args[3u*colour+2u],1u);}
}
@compute @workgroup_size(128) fn contact_star_compact(@builtin(global_invocation_id) gid:vec3<u32>){
 let bucket=gid.x;if(bucket>=motion.grid.x*motion.grid.y||motion_value(0)<=0.0||atomicLoad(&motion_control[6])!=0u){return;}
 let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);var has_rows=false;for(var k=0u;k<count;k++){let id=atomicLoad(&motion_items[bucket*motion.grid.z+k]);has_rows=has_rows||motion_actors[id*128u+4u].x>0u;}if(!has_rows){return;}
 let cell=vec2<u32>(bucket%motion.grid.x,bucket/motion.grid.x);let colour=cell.x%3u+3u*(cell.y%3u);let columns=(motion.grid.x+2u)/3u;let stride=columns*((motion.grid.y+2u)/3u);let at=atomicAdd(&contact_star_args[3u*colour],1u);if(at>=stride){atomicOr(&motion_control[6],1024u);return;}contact_star_cells[colour*stride+at]=bucket;
}
@compute @workgroup_size(128) fn contact_star_rim_seed(@builtin(global_invocation_id) gid:vec3<u32>){
 if(gid.x<motion.counts.x){motion_actors[gid.x*128u+126u]=vec4<u32>(0u);}
}
// One convex dual-coordinate/Dykstra disk update. It changes private velocity,
// not position. Circle convexity certifies the straight path only AFTER the
// complete coupled solve; independent swept/rounded admission still follows.
@compute @workgroup_size(128) fn contact_star_rim_project(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)<=0.0||atomicLoad(&motion_control[6])!=0u){return;}
 let h=max(motion_value(8),1.0e-12);let state=motion_state(i);let old=bitcast<vec4<f32>>(motion_actors[i*128u+126u]).xy;let free=state.zw-old;
 let current=motion_position_parts(i,0.0);let endpoint=motion_offset_parts(motion_compensated(current.xy,current.zw,free*h));let radius=WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH-motion_rim_error()-2.0*motion.material.w;
 let gap=motion_radius_gap_parts(endpoint,radius);var impulse=vec2<f32>(0.0);if(gap>0.0){let norm=max(motion_length(endpoint.xy),1.0e-20);let normal=(endpoint.xy+endpoint.zw)/norm;impulse=-normal*(gap/h);}
 motion_actors[i*128u+126u]=bitcast<vec4<u32>>(vec4<f32>(impulse,0.0,0.0));motion_write(i,vec4<f32>(state.xy,free+impulse));
}
var<workgroup> contact_star_id:array<u32,36>;
var<workgroup> contact_star_count:array<u32,9>;
var<workgroup> contact_star_incident:array<vec4<u32>,36>;
var<workgroup> contact_star_degree:array<u32,36>;
var<workgroup> contact_star_header:array<vec4<f32>,128>;
var<workgroup> contact_star_x:array<f32,128>;
var<workgroup> contact_star_y:array<f32,128>;
var<workgroup> contact_star_base:array<vec2<f32>,36>;
var<workgroup> contact_star_velocity:array<vec2<f32>,36>;
var<workgroup> contact_star_sums:array<vec2<f32>,128>;
var<workgroup> contact_star_residual:array<vec2<f32>,128>;
var<workgroup> contact_star_changed:atomic<u32>;
var<workgroup> contact_star_bucket:u32;
struct ContactStarControl {work:u32,restart:u32,alpha:f32,beta:f32,t:f32,gradient_step:f32}
var<workgroup> contact_star_control:ContactStarControl;
fn contact_star_local(cell:vec2<i32>,origin:vec2<i32>,id:u32)->u32{
 let local=cell-origin;if(any(local<vec2<i32>(0))||any(local>=vec2<i32>(3))){return 255u;}let bucket=u32(local.x+3*local.y);for(var k=0u;k<contact_star_count[bucket];k++){let at=bucket*4u+k;if(contact_star_id[at]==id){return at;}}return 255u;
}
fn contact_star_gather(at:u32,momentum:bool)->vec2<f32>{
 var sum=vec4<f32>(0.0);let mask=contact_star_incident[at];for(var word=0u;word<4u;word++){var bits=mask[word];while(bits!=0u){let row=word*32u+firstTrailingBit(bits);bits&=bits-1u;let h=contact_star_header[row];let owner=u32(h.w)&255u;let n=select(-1.0,1.0,owner==at)*h.xy;let lambda=select(contact_star_x[row],contact_star_y[row],momentum);let product=n*lambda;let value=motion_two_sum(sum.xy,product);sum=motion_two_sum(value.xy,value.zw+sum.zw+fma(n,vec2<f32>(lambda),-product));}}return sum.xy+sum.zw;
}
@compute @workgroup_size(128) fn contact_star_project(@builtin(local_invocation_index) lane:u32,@builtin(workgroup_id) group:vec3<u32>){
 if(lane==0u){contact_star_control.work=select(0u,1u,motion_value(0)>0.0&&atomicLoad(&motion_control[6])==0u);}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){return;}
 let columns=(motion.grid.x+2u)/3u;var cell=vec2<u32>((group.x%columns)*3u+CONTACT_STAR_COLOUR%3u,(group.x/columns)*3u+CONTACT_STAR_COLOUR/3u);if(CONTACT_STAR_COMPACT){let stride=columns*((motion.grid.y+2u)/3u);if(lane==0u){contact_star_bucket=contact_star_cells[CONTACT_STAR_COLOUR*stride+group.x];}workgroupBarrier();let bucket=workgroupUniformLoad(&contact_star_bucket);cell=vec2<u32>(bucket%motion.grid.x,bucket/motion.grid.x);}if(any(cell>=motion.grid.xy)){return;}let origin=vec2<i32>(cell)-vec2<i32>(1);
 if(lane<9u){let c=origin+vec2<i32>(i32(lane%3u),i32(lane/3u));var count=0u;if(motion_valid(c)){count=atomicLoad(&motion_cells[motion_bucket(c)]);}if(count>4u){atomicOr(&motion_control[6],64u);}contact_star_count[lane]=min(count,4u);for(var k=0u;k<min(count,4u);k++){let at=lane*4u+k;let id=atomicLoad(&motion_items[motion_bucket(c)*motion.grid.z+k]);contact_star_id[at]=id;contact_star_velocity[at]=motion_state(id).zw;}}workgroupBarrier();
 if(lane==0u){contact_star_control.work=contact_star_count[4];}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){return;}
 let slot=lane/32u;let k=lane%32u;var h=vec4<f32>(0.0,0.0,0.0,-1.0);var lambda=0.0;if(slot<contact_star_count[4]){let id=contact_star_id[16u+slot];let count=motion_actors[id*128u+4u].x;if(k<count){let at=dense_row(id,k);let row=motion_actors[at];let mu=bitcast<f32>(row.w);if(mu!=0.0){atomicOr(&motion_control[6],256u);}var other=255u;if(row.x!=0xffffffffu){other=contact_star_local(motion_cell(motion_state(row.x).xy),origin,row.x);if(other==255u){atomicOr(&motion_control[6],128u);}}h=vec4<f32>(bitcast<vec2<f32>>(row.yz),bitcast<f32>(motion_actors[at+2u].x),f32((16u+slot)|(other<<8u)));lambda=bitcast<f32>(motion_actors[at+1u].x);}}
 contact_star_header[lane]=h;contact_star_x[lane]=lambda;contact_star_y[lane]=lambda;workgroupBarrier();
 // A block already satisfying its dual KKT conditions has no correction.
 // Check before building its incident matrix, without dropping any row.
 var initial_violation=0.0;if(h.w>=0.0){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}let r=h.z-dot(h.xy,relative);initial_violation=select(max(0.0,r),abs(r),lambda>0.0);}contact_star_sums[lane]=vec2<f32>(initial_violation,0.0);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane].x=max(contact_star_sums[lane].x,contact_star_sums[lane+width].x);}workgroupBarrier();}
 if(lane==0u){let tolerance=max(0.00000001,0.125*motion.material.w/max(motion_value(8),1.0e-12));contact_star_control.work=select(0u,1u,contact_star_sums[0].x>tolerance);}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){return;}
 var degree=0u;if(lane<36u){var mask=vec4<u32>(0u);let bucket=lane/4u;if(lane%4u<contact_star_count[bucket]){for(var row=0u;row<128u;row++){let word=u32(contact_star_header[row].w);if(contact_star_header[row].w<0.0){continue;}if((word&255u)==lane||((word>>8u)&255u)==lane){mask[row/32u]|=1u<<(row%32u);degree++;}}}if(degree>64u){atomicOr(&motion_control[6],32u);}contact_star_incident[lane]=mask;contact_star_degree[lane]=degree;}workgroupBarrier();
 var norm=0.0;if(h.w>=0.0){norm=dot(h.xy,h.xy);}contact_star_sums[lane]=vec2<f32>(f32(degree),norm);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane]=max(contact_star_sums[lane],contact_star_sums[lane+width]);}workgroupBarrier();}
 if(lane==0u){contact_star_control.alpha=.49/max(1.0,contact_star_sums[0].x*contact_star_sums[0].y);contact_star_control.gradient_step=contact_star_control.alpha;contact_star_control.t=1.0;}workgroupBarrier();
 if(lane<36u&&lane%4u<contact_star_count[lane/4u]){contact_star_base[lane]=contact_star_velocity[lane]-contact_star_gather(lane,false);}workgroupBarrier();
 if(CONTACT_STAR_CG){
  // Local face_active-face CG. All matrix products use cached shared-memory rows;
  // clipping or a face change restarts conjugacy. This is a private proposal.
  var face_active=false;var z=0.0;
  if(h.w>=0.0){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}let r=h.z-dot(h.xy,relative);let diagonal=select(2.0,1.0,other==255u)*dot(h.xy,h.xy);contact_star_residual[lane]=vec2<f32>(r,diagonal);face_active=contact_star_x[lane]>0.0||r>0.0;z=select(0.0,r/max(diagonal,1.0e-20),face_active);contact_star_y[lane]=z;}
  workgroupBarrier();
  for(var iteration=0u;iteration<128u;iteration++){
   if(lane<36u&&lane%4u<contact_star_count[lane/4u]){contact_star_velocity[lane]=contact_star_gather(lane,true);}workgroupBarrier();
   var product=0.0;if(h.w>=0.0&&face_active){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}product=dot(h.xy,relative);}
   contact_star_sums[lane]=vec2<f32>(contact_star_residual[lane].x*z,contact_star_y[lane]*product);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane]+=contact_star_sums[lane+width];}workgroupBarrier();}
   if(lane==0u){let s=contact_star_sums[0];contact_star_control.work=select(0u,1u,s.x>1.0e-20);contact_star_control.alpha=s.x/max(s.y,1.0e-30);contact_star_control.beta=select(0.0,1.0,s.y<=1.0e-24);contact_star_control.t=s.x;atomicStore(&contact_star_changed,0u);}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){break;}
   var fraction=1.0;if(h.w>=0.0&&contact_star_y[lane]<0.0&&contact_star_control.beta==0.0){fraction=min(1.0,contact_star_x[lane]/max(-contact_star_control.alpha*contact_star_y[lane],1.0e-30));}contact_star_sums[lane]=vec2<f32>(fraction,0.0);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane].x=min(contact_star_sums[lane].x,contact_star_sums[lane+width].x);}workgroupBarrier();}
   if(lane==0u){let f=contact_star_sums[0].x;let projected=contact_star_control.beta==1.0||f<.00001;contact_star_control.alpha=select(contact_star_control.alpha*f,contact_star_control.gradient_step,projected);contact_star_control.beta=select(0.0,1.0,projected);contact_star_control.restart=select(0u,1u,f<.99999||projected);}workgroupBarrier();
   // A zero-length free-face step must leave that face, not repeat forever.
   // Projected gradient releases blocking zero multipliers together.
   if(h.w>=0.0){let old=contact_star_x[lane];let direction=select(contact_star_y[lane],contact_star_residual[lane].x,contact_star_control.beta==1.0);let change=contact_star_control.alpha*direction;var next=max(0.0,fma(contact_star_control.alpha,direction,old));if(contact_star_control.restart!=0u&&change<0.0&&next<=0.000000476837158203125*(abs(old)+abs(change))){next=0.0;}contact_star_x[lane]=next;}workgroupBarrier();
   if(lane<36u&&lane%4u<contact_star_count[lane/4u]){contact_star_velocity[lane]=contact_star_base[lane]+contact_star_gather(lane,false);}workgroupBarrier();
   var kkt=0.0;if(h.w>=0.0){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}let r=h.z-dot(h.xy,relative);let next_active=contact_star_x[lane]>0.0||r>0.0;if(next_active!=face_active){atomicOr(&contact_star_changed,1u);}face_active=next_active;contact_star_residual[lane].x=r;z=select(0.0,r/max(contact_star_residual[lane].y,1.0e-20),face_active);kkt=select(max(0.0,r),abs(r),contact_star_x[lane]>0.0);}
   contact_star_sums[lane]=vec2<f32>(contact_star_residual[lane].x*z,kkt);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane].x+=contact_star_sums[lane+width].x;contact_star_sums[lane].y=max(contact_star_sums[lane].y,contact_star_sums[lane+width].y);}workgroupBarrier();}
   if(lane==0u){let s=contact_star_sums[0];let tolerance=max(0.00000001,0.125*motion.material.w/max(motion_value(8),1.0e-12));contact_star_control.beta=select(s.x/max(contact_star_control.t,1.0e-30),0.0,contact_star_control.restart!=0u||atomicLoad(&contact_star_changed)!=0u);contact_star_control.work=select(0u,1u,s.y>tolerance);}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){break;}
   contact_star_y[lane]=select(0.0,fma(contact_star_control.beta,contact_star_y[lane],z),face_active);workgroupBarrier();
  }
 }
 // CG termination is not a KKT certificate. Recompute the actual cached
 // velocity and use projected-gradient cleanup when the face solve is short.
 if(CONTACT_STAR_CG){
  if(lane<36u&&lane%4u<contact_star_count[lane/4u]){contact_star_velocity[lane]=contact_star_base[lane]+contact_star_gather(lane,false);}workgroupBarrier();
  var violation=0.0;if(h.w>=0.0){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}let r=h.z-dot(h.xy,relative);violation=select(max(0.0,r),abs(r),contact_star_x[lane]>0.0);}contact_star_sums[lane]=vec2<f32>(violation,0.0);workgroupBarrier();for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane].x=max(contact_star_sums[lane].x,contact_star_sums[lane+width].x);}workgroupBarrier();}
  if(lane==0u){let tolerance=max(0.00000001,0.125*motion.material.w/max(motion_value(8),1.0e-12));contact_star_control.work=select(0u,1u,contact_star_sums[0].x>tolerance);contact_star_control.alpha=contact_star_control.gradient_step;contact_star_control.t=1.0;}contact_star_y[lane]=contact_star_x[lane];workgroupBarrier();
 }
 if(!CONTACT_STAR_CG||workgroupUniformLoad(&contact_star_control.work)!=0u){for(var iteration=0u;iteration<CONTACT_STAR_ITERATIONS;iteration++){
  if(lane==0u){let t=contact_star_control.t;let next=.5*(1.0+sqrt(1.0+4.0*t*t));contact_star_control.beta=(t-1.0)/next;contact_star_control.t=next;}workgroupBarrier();
  if(lane<36u&&lane%4u<contact_star_count[lane/4u]){contact_star_velocity[lane]=contact_star_base[lane]+contact_star_gather(lane,true);}workgroupBarrier();
  var violation=0.0;var restart=0.0;if(h.w>=0.0){let word=u32(h.w);let owner=word&255u;let other=(word>>8u)&255u;var relative=contact_star_velocity[owner];if(other!=255u){relative-=contact_star_velocity[other];}let residual=h.z-dot(h.xy,relative);let old=contact_star_x[lane];let old_y=contact_star_y[lane];let next=max(0.0,fma(contact_star_control.alpha,residual,old_y));contact_star_x[lane]=next;contact_star_y[lane]=fma(contact_star_control.beta,next-old,next);violation=select(max(0.0,residual),abs(residual),next>0.0);restart=(next-old)*(old_y-next);}contact_star_sums[lane]=vec2<f32>(violation,restart);workgroupBarrier();
  for(var width=64u;width>0u;width/=2u){if(lane<width){contact_star_sums[lane].x=max(contact_star_sums[lane].x,contact_star_sums[lane+width].x);contact_star_sums[lane].y+=contact_star_sums[lane+width].y;}workgroupBarrier();}
  if(lane==0u){let tolerance=max(0.00000001,0.125*motion.material.w/max(motion_value(8),1.0e-12));contact_star_control.work=select(0u,1u,contact_star_sums[0].x>tolerance);contact_star_control.restart=select(0u,1u,contact_star_sums[0].y>0.0);if(contact_star_control.restart!=0u){contact_star_control.t=1.0;}}workgroupBarrier();if(workgroupUniformLoad(&contact_star_control.work)==0u){break;}if(workgroupUniformLoad(&contact_star_control.restart)!=0u){contact_star_y[lane]=contact_star_x[lane];}workgroupBarrier();
 }}
 if(lane<36u&&lane%4u<contact_star_count[lane/4u]){let id=contact_star_id[lane];let state=motion_state(id);let velocity=contact_star_base[lane]+contact_star_gather(lane,false);motion_write(id,vec4<f32>(state.xy,velocity));}
 if(h.w>=0.0){let id=contact_star_id[16u+slot];let at=dense_row(id,k)+1u;var p=motion_actors[at];p.x=bitcast<u32>(contact_star_x[lane]);motion_actors[at]=p;}
}
`
);

// runtime-wheel-44/vf-contact-scheduler-policy.mjs
var ContactSchedulerPolicy = class {
  constructor() {
    this.reset();
  }
  reset() {
    this.mode = "parallel";
    this.frames = 0;
    this.dwell = 0;
    this.lastTime = 0;
    this.stalled = 0;
    this.profiles = /* @__PURE__ */ new Map();
    this.forced = null;
  }
  force(mode) {
    if (!["auto", "parallel", "ledger"].includes(mode)) throw new Error("Unknown contact scheduler");
    this.forced = mode === "auto" ? null : mode;
  }
  choose(moving = false) {
    if (this.forced) return this.forced;
    if (this.stalled > 0 && this.frames % 64 !== 0) return "parallel";
    const p = this.profiles.get(moving ? "moving" : "stationary");
    if (!p || p.parallel.n < 3 || p.ledger.n < 3) return this.frames % 2 ? "ledger" : "parallel";
    if (this.dwell < 4) return this.mode;
    if (this.frames % 64 === 0) return this.mode === "parallel" ? "ledger" : "parallel";
    if (p.dirty > 0.35 || p.rebuilds > 0.5) return "parallel";
    const current = p[this.mode], other = p[this.mode === "parallel" ? "ledger" : "parallel"];
    const uncertainty = 2 * Math.sqrt(current.variance / current.n + other.variance / other.n);
    const switchCost = this.mode === "parallel" ? p.cold / 4 : 0;
    if (other.mean + uncertainty + switchCost < current.mean * 0.85) return this.mode === "parallel" ? "ledger" : "parallel";
    return this.mode;
  }
  observe({ mode, moving, gpuMs, completedMs, time, events, dirtyParticles, heapRebuilds, fallbacks }) {
    this.frames++;
    this.dwell = mode === this.mode ? this.dwell + 1 : 1;
    this.mode = mode;
    const progress = time - this.lastTime;
    this.lastTime = time;
    if (!(progress > 1e-9) || !(events > 0)) {
      this.stalled++;
      return;
    }
    this.stalled = 0;
    const key = moving ? "moving" : "stationary";
    let p = this.profiles.get(key);
    if (!p) {
      p = { parallel: { n: 0, mean: 0, variance: 0 }, ledger: { n: 0, mean: 0, variance: 0 }, dirty: 0, rebuilds: 0, cold: 0 };
      this.profiles.set(key, p);
    }
    const cost = (completedMs ?? gpuMs) / progress, s = p[mode], delta = cost - s.mean;
    if (!s.n) {
      s.mean = cost;
    } else {
      s.mean += 0.2 * delta;
      s.variance = 0.8 * (s.variance + 0.2 * delta * delta);
    }
    s.n = Math.min(16, s.n + 1);
    p.dirty = 0.8 * p.dirty + 0.2 * dirtyParticles;
    p.rebuilds = 0.8 * p.rebuilds + 0.2 * heapRebuilds / events;
    if (mode === "ledger" && heapRebuilds) p.cold = 0.8 * p.cold + 0.2 * cost;
    if (fallbacks) {
      p.rebuilds = 1;
      this.mode = "parallel";
      this.dwell = 4;
    }
  }
};

// runtime-wheel-44/vf-wgsl-static-overrides.mjs
function specializeWgslOverrides(source, values = {}) {
  const visible = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, (text) => text.replace(/[^\r\n]/g, " "));
  const pattern = /\boverride\s+([A-Za-z_]\w*)\s*(?::\s*(bool|u32|i32|f32))?\s*=\s*([^;]+);/g;
  const edits = [], known = /* @__PURE__ */ new Set();
  let match;
  while (match = pattern.exec(visible)) {
    const [, name, declared, initial] = match, defaultValue = initial.trim();
    known.add(name);
    const type = declared ?? (/^(true|false)$/.test(defaultValue) ? "bool" : /^\d+u$/.test(defaultValue) ? "u32" : /^-?\d+i$/.test(defaultValue) ? "i32" : /^-?\d+$/.test(defaultValue) ? "i32" : /^-?(?:\d+\.\d*|\d*\.\d+|\d+[eE][+-]?\d+)(?:f)?$/.test(defaultValue) ? "f32" : null);
    if (!type) throw new Error(`Unsupported internal WGSL override initializer: ${name}`);
    let literal = source.slice(match.index, match.index + match[0].length).match(/=\s*([^;]+);$/)[1].trim();
    if (Object.hasOwn(values, name)) {
      const value = values[name];
      if (type === "bool") {
        if (typeof value !== "boolean" && value !== 0 && value !== 1) throw new Error(`Invalid bool specialization: ${name}`);
        literal = value ? "true" : "false";
      } else {
        if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Invalid numeric specialization: ${name}`);
        if (type === "u32" || type === "i32") {
          const lower = type === "u32" ? 0 : -2147483648, upper = type === "u32" ? 4294967295 : 2147483647;
          if (!Number.isInteger(value) || value < lower || value > upper) throw new Error(`Invalid ${type} specialization: ${name}`);
          literal = String(value) + (type === "u32" ? "u" : "i");
        } else {
          if (Math.abs(value) > 34028234663852886e22) throw new Error(`Invalid f32 specialization: ${name}`);
          literal = String(value);
          if (!/[.eE]/.test(literal)) literal += ".0";
        }
      }
    }
    edits.push({ start: match.index, end: match.index + match[0].length, text: `const ${name}: ${type} = ${literal};` });
  }
  for (const name of Object.keys(values)) if (!known.has(name)) throw new Error(`Unknown WGSL specialization: ${name}`);
  for (let i = edits.length - 1; i >= 0; i--) {
    const edit = edits[i];
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  return source;
}
function createStaticWgslModuleCache(device, source) {
  const modules = /* @__PURE__ */ new Map();
  return (values) => {
    const key = JSON.stringify(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
    if (!modules.has(key)) modules.set(key, device.createShaderModule({ label: "VKF contact static specialization", code: specializeWgslOverrides(source, values) }));
    return modules.get(key);
  };
}

// runtime-wheel-44/vf-paused-world-pose-wgsl.mjs
var PAUSED_WORLD_POSE_WGSL = (
  /* wgsl */
  `
@group(2) @binding(13) var<storage,read_write> paused_pose:array<vec4<f32>>;
fn paused_slot(i:u32,field:u32)->u32{return 1u+i*4u+field;}
fn paused_parts(i:u32)->vec4<f32>{return vec4<f32>(paused_pose[paused_slot(i,2u)].xy,paused_pose[paused_slot(i,3u)].xy);}
@compute @workgroup_size(128) fn paused_capture(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x){return;}let parts=motion_position_parts(i,0.0);let state=motion_state(i);
 paused_pose[paused_slot(i,0u)]=vec4<f32>(parts.xy,state.zw);paused_pose[paused_slot(i,1u)]=vec4<f32>(parts.zw,0.0,0.0);
 if(i==0u){paused_pose[0]=vec4<f32>(motion_value(1),0.0,0.0,0.0);}
}
@compute @workgroup_size(1) fn paused_prepare(){motion_store(0,1.0);atomicStore(&motion_control[11],0u);}
@compute @workgroup_size(128) fn paused_propose(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x){return;}let reference=paused_pose[paused_slot(i,0u)];let low=paused_pose[paused_slot(i,1u)].xy;
 let parts=motion_rotated_parts(vec4<f32>(reference.xy,low),motion.wheel.z);
 paused_pose[paused_slot(i,2u)]=vec4<f32>(parts.xy,motion_rotate(reference.zw,motion.wheel.z));paused_pose[paused_slot(i,3u)]=vec4<f32>(parts.zw,0.0,0.0);
}
@compute @workgroup_size(128) fn paused_validate(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x){return;}let parts=paused_parts(i);let offset=motion_offset_parts(parts);let pose=paused_pose[0].x+motion.wheel.z;
 var safe=all(abs(parts)<vec4<f32>(1.0e10))&&motion_rim_gap_parts(offset)>=0.0;
 for(var k=0u;k<motion.counts.w;k++){safe=safe&&motion_bar_gap_parts(offset,pose,baffle(k))>=0.0;}
 // Rigidly transformed close pairs were close in the captured/current state.
 // The unchanged static grid is conservative for this isometry; validate the
 // actual proposed high+low positions, not the ideal rotation's distances.
 // The static contact grid is built from the captured configuration once.
 // Isometric edits preserve pair neighbourhoods, so look up candidates using
 // that same captured position instead of the currently rotated state.
 let cell=motion_cell(paused_pose[paused_slot(i,0u)].xy);
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=cell+vec2<i32>(x,y);if(!motion_valid(c)){continue;}let bucket=motion_bucket(c);let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);
  for(var slot=0u;slot<count;slot++){let j=atomicLoad(&motion_items[bucket*motion.grid.z+slot]);if(j<=i){continue;}let other=paused_parts(j);let difference=motion_compensated(parts.xy,parts.zw,-other.xy);let separation=motion_two_sum(difference.xy,difference.zw-other.zw);safe=safe&&motion_pair_gap_parts(separation)>=0.0;}
 }}
 if(!safe){atomicStore(&motion_control[11],1u);}
}
@compute @workgroup_size(128) fn paused_commit(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||atomicLoad(&motion_control[11])!=0u){return;}let state=paused_pose[paused_slot(i,2u)];let low=paused_pose[paused_slot(i,3u)].xy;
 motion_particles[i*motion.counts.y]=bitcast<vec4<u32>>(state);motion_actors[i*128u+122u]=bitcast<vec4<u32>>(vec4<f32>(low,low));motion_precision_output[i]=low;
}
@compute @workgroup_size(1) fn paused_finish(){
 if(atomicLoad(&motion_control[11])==0u){let pose=paused_pose[0].x+motion.wheel.z;motion_store(1,pose-6.28318530718*floor((pose+3.14159265359)/6.28318530718));motion_store(12,motion.wheel.z-paused_pose[0].y);paused_pose[0].y=motion.wheel.z;}else{motion_store(12,0.0);}
 motion_store(0,0.0);motion_store(13,0.0);motion_store(54,0.0);motion_store(60,0.0);motion_store(62,0.0);atomicStore(&motion_control[7],0u);atomicStore(&motion_control[17],0u);atomicStore(&motion_control[18],0u);atomicStore(&motion_control[57],0u);
}
`
);

// runtime-wheel-44/vf-preventive-particle-contact-gpu.mjs
var PREVENTIVE_PARTICLE_CONTACT_WGSL = (
  /* wgsl */
  `
struct MotionParams { counts:vec4<u32>,grid:vec4<u32>,minimum:vec4<f32>,wheel:vec4<f32>,material:vec4<f32>,schedule:vec4<f32> };
override CONTACT_PERSISTENT_SKIN=false;
override MOTION_FULL_WINDOW=false;
override MOTION_ROTATING_TRAJECTORY=false;
@group(2) @binding(0) var<uniform> motion:MotionParams;
@group(2) @binding(1) var<storage,read_write> motion_particles:array<vec4<u32>>;
@group(2) @binding(2) var<storage,read_write> motion_cells:array<atomic<u32>>;
@group(2) @binding(3) var<storage,read_write> motion_items:array<atomic<u32>>;
@group(2) @binding(4) var<storage,read_write> motion_control:array<atomic<u32>>;
@group(2) @binding(5) var<storage,read_write> motion_actors:array<vec4<u32>>;
struct MotionEvent { time:f32, i:u32, j:u32, kind:u32, ri:u32, rj:u32, spare:vec2<u32> };
@group(2) @binding(6) var<storage,read_write> motion_incoming:array<MotionEvent>;
@group(2) @binding(7) var<storage,read_write> motion_heap:array<MotionEvent>;
@group(2) @binding(8) var<storage,read_write> motion_dispatch_args:array<atomic<u32>>;
@group(2) @binding(9) var<storage,read_write> motion_precision_output:array<vec2<f32>>;
// control: remainder, wrapped pose, law time, omega, TOI, speed, fault,
// operation-law flag, horizon, event duration, reserved, reserved, frame angle.
fn motion_value(i:u32)->f32{return bitcast<f32>(atomicLoad(&motion_control[i]));}
fn motion_store(i:u32,v:f32){atomicStore(&motion_control[i],bitcast<u32>(v));}
fn motion_force_ready()->bool{return motion.schedule.z>0.5&&motion_value(0)==0.0&&motion_value(2)+motion.schedule.x<=motion.schedule.y+1.0e-7&&atomicLoad(&motion_control[6])==0u;}
fn motion_ledger()->bool{return motion.counts.z==1u&&atomicLoad(&motion_control[29])==0u;}
// Material particle-particle behavior belongs to the shared grid Laws. This
// contact adapter can therefore specialize to rigid boundaries without
// rebuilding and solving a second particle graph.
fn motion_pair_contact()->bool{return motion.counts.z<2u;}
fn motion_two_sum(a:vec2<f32>,b:vec2<f32>)->vec4<f32>{let s=a+b;let v=s-a;return vec4<f32>(s,(a-(s-v))+(b-v));}
// WGSL fma may be implemented as a rounded multiply followed by add. On the
// physical Intel adapter fma(a,b,-(a*b)) returned zero for every probe. Split
// significands by bits instead: each 12-bit high product is exactly stored.
fn motion_product_error(a:vec2<f32>,b:vec2<f32>,product:vec2<f32>)->vec2<f32>{
 let ah=bitcast<vec2<f32>>(bitcast<vec2<u32>>(a)&vec2<u32>(0xfffff000u));let al=a-ah;
 let bh=bitcast<vec2<f32>>(bitcast<vec2<u32>>(b)&vec2<u32>(0xfffff000u));let bl=b-bh;
 return ((ah*bh-product)+ah*bl+al*bh)+al*bl;
}
fn motion_product_error1(a:f32,b:f32,product:f32)->f32{return motion_product_error(vec2<f32>(a),vec2<f32>(b),vec2<f32>(product)).x;}
fn motion_compensated(hi:vec2<f32>,lo:vec2<f32>,delta:vec2<f32>)->vec4<f32>{let first=motion_two_sum(hi,delta);return motion_two_sum(first.xy,lo+first.zw);}
fn motion_integrated(hi:vec2<f32>,lo:vec2<f32>,velocity:vec2<f32>,duration:f32)->vec4<f32>{let step=velocity*duration;let error=motion_product_error(velocity,vec2<f32>(duration),step);let integrated=motion_compensated(hi,lo,step);return motion_two_sum(integrated.xy,integrated.zw+error);}
// Authoritative positions are high+low; embeddings may consume high alone.
// Small motion must not disappear merely because world-coordinate ULP is large.
fn motion_position_parts(i:u32,duration:f32)->vec4<f32>{
 if(motion_ledger()&&atomicLoad(&motion_control[18])!=0u){let s=bitcast<vec4<f32>>(motion_actors[i*128u]);let t=bitcast<f32>(motion_actors[i*128u+1u].z);let low=bitcast<vec4<f32>>(motion_actors[i*128u+122u]).zw;return motion_integrated(s.xy,low,s.zw,motion_value(13)+duration-t);}
 let s=bitcast<vec4<f32>>(motion_particles[i*motion.counts.y]);let low=bitcast<vec4<f32>>(motion_actors[i*128u+122u]).xy;let velocity=select(s.zw,bitcast<vec4<f32>>(motion_actors[i*128u+125u]).zw,atomicLoad(&motion_control[17])!=0u);return motion_integrated(s.xy,low,velocity,duration);
}
fn motion_separation_parts(i:u32,j:u32)->vec4<f32>{let a=motion_position_parts(i,0.0);let b=motion_position_parts(j,0.0);let difference=motion_compensated(a.xy,a.zw,-b.xy);return motion_two_sum(difference.xy,difference.zw-b.zw);}
fn motion_separation(i:u32,j:u32)->vec2<f32>{let p=motion_separation_parts(i,j);return p.xy+p.zw;}
fn motion_state(i:u32)->vec4<f32>{
  let p=motion_position_parts(i,0.0);if(motion_ledger()&&atomicLoad(&motion_control[18])!=0u){return vec4<f32>(p.xy,bitcast<vec4<f32>>(motion_actors[i*128u]).zw);}let velocity=select(bitcast<vec4<f32>>(motion_particles[i*motion.counts.y]).zw,bitcast<vec4<f32>>(motion_actors[i*128u+125u]).zw,atomicLoad(&motion_control[17])!=0u);return vec4<f32>(p.xy,velocity);
}
fn motion_mark(i:u32){
  var m=motion_actors[i*128u+1u];if(m.y==0u){atomicAdd(&motion_control[22],1u);atomicAdd(&motion_control[27],1u);}m.x++;m.y=1u;m.z=bitcast<u32>(motion_value(13));motion_actors[i*128u+1u]=m;motion_actors[i*128u]=motion_particles[i*motion.counts.y];let low=bitcast<vec4<f32>>(motion_actors[i*128u+122u]).xy;motion_actors[i*128u+122u]=bitcast<vec4<u32>>(vec4<f32>(low,low));
}
fn motion_write(i:u32,s:vec4<f32>){if(atomicLoad(&motion_control[17])!=0u){motion_actors[i*128u+125u]=bitcast<vec4<u32>>(s);return;}let old=motion_particles[i*motion.counts.y];let parts=motion_position_parts(i,0.0);let previous=motion_actors[i*128u+122u];motion_actors[i*128u+122u]=vec4<u32>(bitcast<vec2<u32>>(parts.zw),previous.zw);motion_particles[i*motion.counts.y]=bitcast<vec4<u32>>(s);if(any(old.zw!=bitcast<vec2<u32>>(s.zw))){motion_mark(i);}}
@compute @workgroup_size(128) fn motion_materialize_state(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||atomicLoad(&motion_control[17])!=0u){return;}let s=motion_state(i);let parts=motion_position_parts(i,0.0);motion_particles[i*motion.counts.y]=bitcast<vec4<u32>>(s);let previous=motion_actors[i*128u+122u];motion_actors[i*128u+122u]=vec4<u32>(bitcast<vec2<u32>>(parts.zw),previous.zw);}
// Trial velocities are not physical state. A rejected/zero-duration motion
// keeps only the solver's private work, not its impulse in the next free state.
@compute @workgroup_size(1) fn motion_velocity_trial_begin(){atomicStore(&motion_control[18],0u);atomicStore(&motion_control[17],1u);}
@compute @workgroup_size(128) fn motion_velocity_trial_seed(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.counts.x){motion_actors[gid.x*128u+125u]=motion_particles[gid.x*motion.counts.y];}}
@compute @workgroup_size(1) fn motion_velocity_trial_end(){atomicStore(&motion_control[17],0u);if(motion_value(9)==0.0){atomicStore(&motion_control[18],0u);}}
@compute @workgroup_size(128) fn motion_precision_reset(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.counts.x&&atomicLoad(&motion_control[50])!=0u){motion_actors[gid.x*128u+122u]=vec4<u32>(0u);primal_scratch[primal_slot(gid.x,89u)]=vec4<u32>(0u);primal_put(gid.x,90u,vec4<f32>(0.0));}}
@compute @workgroup_size(1) fn motion_precision_reset_end(){atomicStore(&motion_control[50],0u);}
@compute @workgroup_size(128) fn motion_export_precision(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.counts.x){motion_precision_output[gid.x]=bitcast<vec4<f32>>(motion_actors[gid.x*128u+122u]).xy;}}
fn motion_cell(p:vec2<f32>)->vec2<i32>{return vec2<i32>(floor((p-motion.minimum.xy)/motion.minimum.w));}
fn motion_valid(c:vec2<i32>)->bool{return all(c>=vec2<i32>(0))&&all(c<vec2<i32>(motion.grid.xy));}
fn motion_bucket(c:vec2<i32>)->u32{return u32(c.x)+motion.grid.x*u32(c.y);}
// Swept AABBs occupy rectangular cell sets. Every intersecting pair shares
// exactly one lower-left intersection cell, even if the query is a prefix of
// one sweep. Use the stored INSERTION bounds of the other actor, not its centre.
fn motion_first_shared_cell(cell:vec2<i32>,query_lo:vec2<i32>,other:u32)->bool{
 let other_lo=bitcast<vec4<i32>>(motion_actors[other*128u+123u]).xy;
 return all(cell==max(query_lo,other_lo));
}
fn motion_sqrt(q:f32)->f32{let s=sqrt(max(0.0,q));if(s<=1.0e-20){return s;}return .5*(s+q/s);}
fn motion_length(v:vec2<f32>)->f32{return motion_sqrt(dot(v,v));}
// Metre-scale contact clearances cannot use implementation-dependent native
// trigonometric approximation. Bounded polynomial rotation avoids the measured
// geometry discrepancy on Intel gen-9 and keeps physics/guard coordinates equal.
fn motion_rotate(p:vec2<f32>,angle:f32)->vec2<f32>{
  let a=angle-6.28318530718*floor((angle+3.14159265359)/6.28318530718);let folded=abs(a)>1.57079632679;let x=select(a,sign(a)*3.14159265359-a,folded);let q=x*x;
  let s=x*(1.0+q*(-0.166666666666667+q*(0.00833333333333333+q*(-0.000198412698412698+q*(0.00000275573192239859+q*(-0.0000000250521083854417+q*0.000000000160590438368216))))));
  let c=(1.0+q*(-0.5+q*(0.0416666666666667+q*(-0.00138888888888889+q*(0.0000248015873015873+q*(-0.000000275573192239859+q*(0.00000000208767569878681-q*0.0000000000114707455977297)))))))*select(1.0,-1.0,folded);
  return vec2<f32>(c*p.x-s*p.y,s*p.x+c*p.y);
}
fn motion_distance(p:vec2<f32>,a:vec2<f32>,b:vec2<f32>)->f32{let edge=b-a;return motion_length(p-a-edge*clamp(dot(p-a,edge)/max(dot(edge,edge),1.0e-20),0.0,1.0));}
fn motion_reserve()->f32{return motion_value(49);}
// Bounds apply to arithmetic on the exact stored f32 state, not native length
// approximation. Boundary arithmetic additionally includes rotation/constant
// conversion error. Never request expansion of an already admissible packing.
fn motion_pair_error(s:vec2<f32>)->f32{return 0.00000095367431640625*max(motion_length(s),2.0*motion.minimum.z);}
// Subtract in squared-distance space with compensated product/sum errors.
// sqrt(distance2)-diameter discards the remaining gap at dense contact.
fn motion_squared_gap(s:vec2<f32>,radius:f32)->f32{
 let x=s.x*s.x;let y=s.y*s.y;let rr=radius*radius;
 let sum=motion_two_sum(vec2<f32>(x),vec2<f32>(y));
 let difference=motion_two_sum(sum.xy,vec2<f32>(-rr));
 let error=motion_product_error1(s.x,s.x,x)+motion_product_error1(s.y,s.y,y)-motion_product_error1(radius,radius,rr);
 return difference.x+(difference.z+sum.z+error);
}
fn motion_pair_gap(s:vec2<f32>)->f32{let diameter=2.0*motion.minimum.z;return motion_squared_gap(s,diameter)/(motion_length(s)+diameter)-motion_pair_error(s);}
fn motion_radius_gap_parts(parts:vec4<f32>,radius:f32)->f32{
 let q=motion_squared_gap(parts.xy,radius)+2.0*dot(parts.xy,parts.zw)+dot(parts.zw,parts.zw);
 return q/(motion_length(parts.xy)+radius);
}
fn motion_pair_gap_parts(parts:vec4<f32>)->f32{return motion_radius_gap_parts(parts,2.0*motion.minimum.z)-motion_pair_error(parts.xy);}
fn motion_solve_reserve()->f32{return motion_value(52);}
// The adaptive pair reserve must not collapse the nonlinear boundary target.
// Leave enough wall clearance for a rounded finite velocity solve, without
// requesting expansion of a dense particle-particle packing.
fn motion_boundary_solve_reserve(gap:f32)->f32{if(CONTACT_PERSISTENT_SKIN){return motion_solve_reserve();}return select(motion_solve_reserve(),min(2.0*motion.material.w,max(0.0,gap*0.25)),motion.grid.w==6u);}
// Compensated support-plane slack. Forming it as an endpoint gap plus an
// order-one velocity dot product loses the static feasible point at contact.
fn motion_plane_gap_parts(p:vec4<f32>,n:vec2<f32>,radius:f32,buffer:f32)->f32{
 let norm_hi=motion_length(n);let norm_lo=motion_radius_gap_parts(vec4<f32>(n,0.0,0.0),1.0)-(norm_hi-1.0);
 let products=n*p.xy;let first=motion_two_sum(vec2<f32>(products.x),vec2<f32>(products.y));let radial=radius*norm_hi;let second=motion_two_sum(first.xy,vec2<f32>(radial));let padding=buffer*norm_hi;let third=motion_two_sum(second.xy,vec2<f32>(-padding));
 let low=first.z+second.z+third.z+motion_product_error1(n.x,p.x,products.x)+motion_product_error1(n.y,p.y,products.y)+dot(n,p.zw)+motion_product_error1(radius,norm_hi,radial)-motion_product_error1(buffer,norm_hi,padding)+(radius-buffer)*norm_lo;
 return third.x+low;
}
fn motion_offset_parts(parts:vec4<f32>)->vec4<f32>{return motion_compensated(parts.xy,parts.zw,-motion.wheel.xy);}
fn motion_vector_rotated_parts(parts:vec4<f32>,angle:f32)->vec4<f32>{
 let basis=motion_rotate(vec2<f32>(1.0,0.0),angle);let a=basis.x*parts.xy;let perpendicular=vec2<f32>(-parts.y,parts.x);let b=basis.y*perpendicular;
 let error=motion_product_error(vec2<f32>(basis.x),parts.xy,a)+motion_product_error(vec2<f32>(basis.y),perpendicular,b);let sum=motion_two_sum(a,b);
 // Restore unit norm in high+low precision. A single-f32 basis can expand
 // the entire packed configuration even though every local contact is safe.
 let correction=-0.5*motion_squared_gap(basis,1.0);
 return motion_two_sum(sum.xy,error+sum.zw+motion_rotate(parts.zw,angle)+sum.xy*correction);
}
fn motion_rim_error()->f32{return 0.0000002384185791015625*(WHEEL_RADIUS+abs(motion.wheel.x)+abs(motion.wheel.y));}
fn motion_rim_gap(offset:vec2<f32>)->f32{return WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH-motion_length(offset)-motion_rim_error();}
fn motion_rim_gap_parts(offset:vec4<f32>)->f32{return -motion_radius_gap_parts(offset,WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH)-motion_rim_error();}
fn motion_bar_error(bar:vec4<f32>)->f32{return 0.0000019073486328125*(WHEEL_RADIUS+motion_length(bar.zw-bar.xy));}
fn motion_bar_gap(offset:vec2<f32>,angle:f32,bar:vec4<f32>)->f32{let local=motion_rotate(offset,-angle);return motion_distance(local,bar.xy,bar.zw)-motion.minimum.z-WHEEL_BAR_HALF_WIDTH-motion_bar_error(bar);}
fn motion_bar_gap_parts(offset:vec4<f32>,angle:f32,bar:vec4<f32>)->f32{
 let local=motion_vector_rotated_parts(offset,-angle);let edge=bar.zw-bar.xy;let closest=bar.xy+edge*clamp(dot(local.xy-bar.xy,edge)/dot(edge,edge),0.0,1.0);
 let separation=motion_compensated(local.xy,local.zw,-closest);
 return motion_radius_gap_parts(separation,motion.minimum.z+WHEEL_BAR_HALF_WIDTH)-motion_bar_error(bar);
}
@compute @workgroup_size(1) fn motion_clearance_begin(){motion_store(48,motion.material.w*16.0);}
@compute @workgroup_size(128) fn motion_clearance(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||motion_value(0)<=0.0){return;}let own=motion_state(i);let offset=motion_offset_parts(motion_position_parts(i,0.0));var gap=motion_rim_gap_parts(offset);
 for(var k=0u;k<motion.counts.w;k++){gap=min(gap,motion_bar_gap_parts(offset,motion_value(1),baffle(k)));}
 if(motion_pair_contact()){let cell=motion_cell(own.xy);for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=cell+vec2<i32>(x,y);if(!motion_valid(c)){continue;}let b=motion_bucket(c);let count=min(atomicLoad(&motion_cells[b]),motion.grid.z);for(var slot=0u;slot<count;slot++){let j=atomicLoad(&motion_items[b*motion.grid.z+slot]);if(j>i){gap=min(gap,motion_pair_gap_parts(motion_separation_parts(i,j)));}}}}}
 if(gap<=0.0){atomicOr(&motion_control[6],512u);return;}atomicMin(&motion_control[48],bitcast<u32>(gap));
}
@compute @workgroup_size(1) fn motion_clearance_end(){
 if(motion_value(0)==0.0){return;}
 if(CONTACT_PERSISTENT_SKIN){let gap=motion_value(48);if(gap<=motion.material.w*0.5){atomicOr(&motion_control[6],512u);return;}motion_store(52,motion.material.w*0.5);motion_store(49,motion.material.w*0.25);return;}
 let gap=motion_value(48);motion_store(52,select(min(motion.material.w*2.0,gap*0.25),motion.material.w*2.0,motion.grid.w==1u||motion.grid.w==3u));motion_store(49,min(motion_solve_reserve()*0.25,gap*0.25));
}
// A feasible-start inertial proposal for constant-twist 2D boundaries. This is
// a solver STARTING GUESS, not an animation or a force added to the World.
@compute @workgroup_size(1) fn motion_twist_begin(){
 let omega=abs(motion_value(3));let speed=max(motion_value(5),omega*WHEEL_RADIUS);
 motion_store(53,2.0*omega*speed+omega*omega*(WHEEL_RADIUS+speed*motion_value(8)));
}
@compute @workgroup_size(128) fn motion_twist_horizon(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;let omega=abs(motion_value(3));if(i>=motion.counts.x||motion_value(0)==0.0||omega==0.0){return;}
 let current=motion_position_parts(i,0.0);let offset=motion_offset_parts(current);let r=motion_length(offset.xy);let gap=motion_rim_gap_parts(offset)-motion_solve_reserve();
 var h=min(motion_value(8),0.9*sqrt(max(0.0,gap*(2.0*r+gap)))/max(omega*r,1.0e-20));
 for(var k=0u;k<motion.counts.w;k++){let clear=motion_bar_gap_parts(offset,motion_value(1),baffle(k))-motion_solve_reserve();h=min(h,0.9*sqrt(max(0.0,2.0*clear)/max(motion_value(53),1.0e-20)));}
 // Validate the rounded starting endpoint through the same arithmetic as the
 // optimizer. The analytic tangent bound alone cannot certify f32 rounding.
 let velocity=motion_value(3)*vec2<f32>(-offset.y,offset.x);
 for(var retry=0u;retry<16u;retry++){let endpoint=motion_offset_parts(motion_compensated(current.xy,current.zw,velocity*h));if(motion_rim_gap_parts(endpoint)>motion_solve_reserve()){break;}h*=0.5;}
 atomicMin(&motion_control[8],bitcast<u32>(max(0.0,h)));
}
var<workgroup> motion_twist_valid:array<u32,128>;
var<workgroup> motion_twist_work:u32;
// An individually valid rounded pilot is not necessarily valid after another
// actor reduces the global interval: compensated f32 gaps are not monotonic.
// Recheck the ONE shared interval before building its constraints.
@compute @workgroup_size(128) fn motion_twist_validate(@builtin(local_invocation_index) lane:u32){
 for(var retry=0u;retry<32u;retry++){
  let h=motion_value(8);var bad=0u;
  for(var i=lane;i<motion.counts.x;i+=128u){let p=motion_position_parts(i,0.0);let offset=motion_offset_parts(p);let v=motion_value(3)*vec2<f32>(-offset.y,offset.x);let endpoint=motion_offset_parts(motion_compensated(p.xy,p.zw,v*h));if(motion_rim_gap_parts(endpoint)<=motion_solve_reserve()){bad=1u;}}
  motion_twist_valid[lane]=bad;workgroupBarrier();if(lane==0u){var any_bad=0u;for(var k=0u;k<128u;k++){any_bad|=motion_twist_valid[k];}motion_twist_work=any_bad;if(any_bad!=0u){motion_store(8,h*0.5);}}storageBarrier();
  if(workgroupUniformLoad(&motion_twist_work)==0u){break;}
 }
}
fn motion_pair_toi_parts(parts:vec4<f32>,d:vec2<f32>,radius:f32)->f32{
  let s=parts.xy+parts.zw;let b=dot(s,d);if(b>=0.0){return 1.0;}let length_s=motion_length(s);var reserve=motion_reserve();var gap=motion_pair_gap_parts(parts)-reserve;let a=dot(d,d);
  // Certify the minimum directly before forming a cancellation-prone quadratic
  // discriminant. The Lipschitz padding covers rounding of the minimizer.
  let t=clamp(-b/max(a,1.0e-30),0.0,1.0);let step=d*t;let closest=motion_compensated(parts.xy,parts.zw,step);let certified=motion_two_sum(closest.xy,closest.zw+motion_product_error(d,vec2<f32>(t),step));
  if(motion_pair_gap_parts(certified)>=reserve+0.000003814697265625*motion_length(d)){return 1.0;}
  if(gap<=0.0){
    // A rounded position may already be inside the outer NUMERICAL reserve,
    // while still separated physically. Find its remaining certified interval;
    // returning zero merely because a full horizon cannot fit freezes the world.
    // The inner boundary still retains a positive physical clearance.
    reserve*=.5;
    let closest=motion_compensated(parts.xy,parts.zw,d*clamp(-b/max(a,1.0e-20),0.0,1.0));
    gap=motion_pair_gap_parts(parts)-reserve;
    if(gap>=0.0&&motion_pair_gap_parts(closest)>=reserve){return 1.0;}
    if(gap<=0.0){return 0.0;}
  }
  let c=gap*(length_s+radius+motion_pair_error(s)+reserve);
  let discriminant=b*b-a*c;if(a<=1.0e-20||discriminant<=0.0){return 1.0;}
  return clamp(c/(-b+sqrt(discriminant)),0.0,1.0);
}
// Certified intervals for an actual rotating segment, not endpoint sampling or
// a straight chord substituted for its arc. Distance is 1-Lipschitz in point
// motion and the segment's Hausdorff motion. Uncertified intervals are deferred.
fn motion_bar_toi_parts(parts:vec4<f32>,d:vec2<f32>,segment:u32,angle:f32,delta:f32)->f32{
  let bar=baffle(segment);let radius=motion.minimum.z+WHEEL_BAR_HALF_WIDTH+motion_reserve()+motion_bar_error(bar);
  if(delta==0.0){
    let offset_parts=motion_offset_parts(parts);let local=motion_vector_rotated_parts(offset_parts,-angle);let edge=bar.zw-bar.xy;
    let closest=bar.xy+edge*clamp(dot(local.xy-bar.xy,edge)/dot(edge,edge),0.0,1.0);let separation=motion_compensated(local.xy,local.zw,-closest);let n=(separation.xy+separation.zw)/max(motion_length(separation.xy),1.0e-20);
    // A stationary capsule admits the complete point segment when the two
    // segments are disjoint and all four endpoint-to-segment distances clear
    // its radius. Tangent-plane extrapolation alone can report false stops.
    let travel=motion_rotate(d,-angle);let start=local.xy+local.zw;let end=start+travel;let qa=start-bar.xy;let qb=end-bar.xy;
    let sides=vec2<f32>(edge.x*qa.y-edge.y*qa.x,edge.x*qb.y-edge.y*qb.x);
    let pa=bar.xy-start;let pb=bar.zw-start;let pathSides=vec2<f32>(travel.x*pa.y-travel.y*pa.x,travel.x*pb.y-travel.y*pb.x);
    let sideError=0.000003814697265625*max(motion_length(edge)*max(motion_length(qa),motion_length(qb)),1.0e-20);let pathError=0.000003814697265625*max(motion_length(travel)*max(motion_length(pa),motion_length(pb)),1.0e-20);
    let disjoint=all(sides>vec2<f32>(sideError))||all(sides<vec2<f32>(-sideError))||all(pathSides>vec2<f32>(pathError))||all(pathSides<vec2<f32>(-pathError));
    if(disjoint){let distance=min(min(motion_distance(start,bar.xy,bar.zw),motion_distance(end,bar.xy,bar.zw)),min(motion_distance(bar.xy,start,end),motion_distance(bar.zw,start,end)));if(distance>=radius){return 1.0;}}
    let gap=motion_bar_gap_parts(offset_parts,angle,bar)-motion_reserve();let speed=dot(n,motion_rotate(d,-angle));
    if(speed>=0.0){return 1.0;}return clamp(gap/max(-speed,1.0e-30),0.0,1.0);
  }
  let offset_parts=motion_offset_parts(parts);let offset=offset_parts.xy+offset_parts.zw;
  let perpendicular=vec2<f32>(-offset.y,offset.x);
  let speed=motion_length(d-delta*perpendicular)+abs(delta)*motion_length(d);
  let acceleration=2.0*abs(delta)*motion_length(d)+delta*delta*(motion_length(offset)+motion_length(d));
  let edge=bar.zw-bar.xy;
  let normal=vec2<f32>(-edge.y,edge.x)/max(motion_length(edge),1.0e-20);
  if(speed==0.0){return 1.0;}
  var stack:array<vec2<f32>,32>;var top=1u;stack[0]=vec2<f32>(0.0,1.0);
  for(var visit=0u;visit<96u;visit++){
    if(top==0u){return 1.0;}top--;let interval=stack[top];let mid=(interval.x+interval.y)*0.5;
    let at_parts=motion_offset_parts(motion_compensated(parts.xy,parts.zw,d*mid));
    let local_parts=motion_vector_rotated_parts(at_parts,-angle-delta*mid);let local=local_parts.xy;
    let half=(interval.y-interval.x)*0.5;
    let at=offset+d*mid;
    let derivative=motion_rotate(d-delta*vec2<f32>(-at.y,at.x),-angle-delta*mid);
    let plane_parts=motion_compensated(local_parts.xy,local_parts.zw,-bar.xy);
    let plane_clearance=abs(dot(plane_parts.xy,normal)+dot(plane_parts.zw,normal))-abs(dot(derivative,normal))*half-0.5*acceleration*half*half;
    let closest=bar.xy+edge*clamp(dot(local-bar.xy,edge)/max(dot(edge,edge),1.0e-20),0.0,1.0);let separation=motion_compensated(local_parts.xy,local_parts.zw,-closest);let distance=motion_length(separation.xy);let support=(separation.xy+separation.zw)/max(distance,1.0e-20);
    // A convex capsule's nearest-point supporting plane also certifies its
    // rounded ends. The old face-only/Lipschitz test stalled tangential motion.
    let capsule_gap=motion_radius_gap_parts(separation,motion.minimum.z+WHEEL_BAR_HALF_WIDTH)-motion_bar_error(bar)-motion_reserve();
    let capsule_motion=abs(dot(derivative,support))*half+0.5*acceleration*half*half;
    if(plane_clearance>=radius||capsule_gap>=capsule_motion||capsule_gap>=speed*half){continue;}
    if(interval.y-interval.x<=1.0e-6||top+2u>32u){return interval.x;}
    stack[top]=vec2<f32>(mid,interval.y);stack[top+1u]=vec2<f32>(interval.x,mid);top+=2u;
  }
  if(top>0u){return stack[top-1u].x;}return 1.0;
}
@compute @workgroup_size(128)
fn motion_pause_velocity(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x>=motion.counts.x||motion.schedule.z>0.5||motion_value(0)>0.0||abs(motion.wheel.z)<1.0e-7){return;}let state=motion_state(gid.x);motion_write(gid.x,vec4<f32>(state.xy,0.0,0.0));}
@compute @workgroup_size(1)
fn motion_begin(){
  if(atomicLoad(&motion_control[6])!=0u){return;}
  if(motion_value(0)>0.0){
    if(MOTION_ROTATING_TRAJECTORY){if(abs(motion.wheel.z-motion_value(12))<=1.0e-7&&motion_value(3)!=0.0){motion_store(31,motion_value(1));motion_store(3,0.0);atomicStore(&motion_control[18],0u);}return;}
    let omega=(motion.wheel.z-motion_value(12))/max(motion.schedule.x,motion.wheel.w-(motion_value(2)-motion_value(61)));
    if((bitcast<u32>(omega)&0x7f800000u)==0x7f800000u){atomicOr(&motion_control[6],1u);return;}
    atomicMax(&motion_control[32],bitcast<u32>(abs(omega)*WHEEL_RADIUS));
    if(omega!=motion_value(3)){motion_store(31,motion_value(1)-omega*motion_value(13));motion_store(3,omega);atomicStore(&motion_control[18],0u);}
    return;
  }
  if(motion_force_ready()){atomicAdd(&motion_control[55],1u);motion_store(0,motion.schedule.x);atomicStore(&motion_control[7],1u);}
  else if(motion.schedule.z<0.5&&abs(motion.wheel.z-motion_value(12))>1.0e-7){motion_store(0,motion.schedule.x);atomicStore(&motion_control[7],0u);}
  else{return;}
  let credit=max(motion.schedule.x,motion.wheel.w-(motion_value(2)-motion_value(61)));
  let angular_velocity=select((motion.wheel.z-motion_value(12))/credit,select(motion_value(3),0.0,abs(motion.wheel.z-motion_value(12))<=1.0e-7),MOTION_ROTATING_TRAJECTORY);
  if((bitcast<u32>(angular_velocity)&0x7f800000u)==0x7f800000u){atomicOr(&motion_control[6],1u);return;}
  atomicMax(&motion_control[32],bitcast<u32>(abs(angular_velocity)*WHEEL_RADIUS));
  motion_store(3,angular_velocity);
  motion_store(13,0.0);motion_store(59,motion_value(2));motion_store(60,0.0);motion_store(62,motion_value(0));motion_store(31,motion_value(1));atomicStore(&motion_control[18],0u);
}
@compute @workgroup_size(1) fn motion_input_omega(){motion_store(61,motion_value(2));let omega=(motion.wheel.z-motion_value(12))/max(motion.schedule.x,motion.wheel.w);if((bitcast<u32>(omega)&0x7f800000u)==0x7f800000u){atomicOr(&motion_control[6],1u);return;}atomicMax(&motion_control[32],bitcast<u32>(abs(omega)*WHEEL_RADIUS));if(omega!=motion_value(3)){motion_store(31,motion_value(1)-omega*motion_value(13));motion_store(3,omega);atomicStore(&motion_control[18],0u);}}

@compute @workgroup_size(1) fn motion_frame_begin(){let omega=motion_value(3);motion_store(58,omega);atomicStore(&motion_control[57],select(0u,1u,omega!=0.0&&motion_value(0)>0.0));if(atomicLoad(&motion_control[57])!=0u){motion_store(3,0.0);atomicStore(&motion_control[18],0u);}}
@compute @workgroup_size(128) fn motion_enter_frame(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=motion.counts.x||atomicLoad(&motion_control[57])==0u){return;}let s=motion_state(i);let h=max(motion_value(8),1.0e-12);let offset=s.xy-motion.wheel.xy;let angle=-motion_value(58)*h;let basis=motion_rotate(vec2<f32>(1.0,0.0),angle);let half=motion_rotate(vec2<f32>(1.0,0.0),angle*.5).y;let change=(-2.0*half*half)*offset+basis.y*vec2<f32>(-offset.y,offset.x);let mapped=motion_rotate(s.zw,angle)+change/h;motion_actors[i*128u+120u]=bitcast<vec4<u32>>(s);motion_actors[i*128u+121u]=bitcast<vec4<u32>>(vec4<f32>(mapped,0.0,0.0));motion_write(i,vec4<f32>(s.xy,mapped));}
@compute @workgroup_size(128) fn motion_enter_rotating_frame(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||atomicLoad(&motion_control[57])==0u){return;}let s=motion_state(i);let offset=motion_offset_parts(motion_position_parts(i,0.0));let h=motion_value(8);let angle=-motion_end_rotation(h);
 // Exact inertial endpoint expressed in the shared moving reference. The
 // mass objective is the inertial displacement, not an approximate force
 // from the coordinate system. Contacts alone change the free trajectory.
 let rotated=motion_vector_rotated_parts(offset,angle);let difference=motion_compensated(rotated.xy,rotated.zw,-offset.xy);let change=motion_two_sum(difference.xy,difference.zw-offset.zw);
 let mapped=motion_rotate(s.zw,angle)+(change.xy+change.zw)/h;
 motion_actors[i*128u+120u]=bitcast<vec4<u32>>(s);motion_actors[i*128u+121u]=bitcast<vec4<u32>>(vec4<f32>(mapped,0.0,0.0));motion_write(i,vec4<f32>(s.xy,mapped));
}
@compute @workgroup_size(1) fn motion_frame_end(){if(atomicLoad(&motion_control[57])!=0u){atomicStore(&motion_control[18],0u);atomicStore(&motion_control[57],0u);}}
// The coframe is only a velocity-solve coordinate system. Convert the proposal
// to an inertial constant velocity BEFORE swept-path admission. Partial steps
// must not reuse a secant map prepared for a different duration.
@compute @workgroup_size(128) fn motion_exit_frame(@builtin(global_invocation_id) gid:vec3<u32>){
 let i=gid.x;if(i>=motion.counts.x||atomicLoad(&motion_control[57])==0u){return;}
 let s=motion_state(i);let free=bitcast<vec4<f32>>(motion_actors[i*128u+120u]);let mapped=bitcast<vec4<f32>>(motion_actors[i*128u+121u]).xy;
 let velocity=free.zw+motion_rotate(s.zw-mapped,motion_value(58)*motion_value(8));motion_write(i,vec4<f32>(s.xy,velocity));
}
@compute @workgroup_size(1) fn motion_exit_frame_end(){if(atomicLoad(&motion_control[57])!=0u){motion_store(3,motion_value(58));atomicStore(&motion_control[57],0u);atomicStore(&motion_control[18],0u);}}
@compute @workgroup_size(1) fn motion_dispatch_prepare(){let pending=motion_value(0)>0.0&&atomicLoad(&motion_control[6])==0u;let groups=select(0u,(motion.counts.x+127u)/128u,pending);atomicStore(&motion_dispatch_args[0],groups);atomicStore(&motion_dispatch_args[1],1u);atomicStore(&motion_dispatch_args[2],1u);atomicStore(&motion_dispatch_args[3],groups);atomicStore(&motion_dispatch_args[4],1u);atomicStore(&motion_dispatch_args[5],1u);atomicStore(&motion_dispatch_args[6],select(0u,1u,pending));atomicStore(&motion_dispatch_args[7],1u);atomicStore(&motion_dispatch_args[8],1u);atomicStore(&motion_dispatch_args[16],select(0u,(motion.grid.x*motion.grid.y+127u)/128u,pending));atomicStore(&motion_dispatch_args[17],1u);atomicStore(&motion_dispatch_args[18],1u);}
// Pending contact time already has its force prediction. GPU-side dispatch
// admission must use the same law clock, not a host estimate or a second tick.
@compute @workgroup_size(1) fn motion_force_dispatch(){
 let ready=motion_force_ready();atomicStore(&motion_dispatch_args[9],select(0u,(motion.counts.x+127u)/128u,ready));
 atomicStore(&motion_dispatch_args[10],1u);atomicStore(&motion_dispatch_args[11],1u);
 atomicStore(&motion_dispatch_args[12],select(0u,atomicLoad(&motion_dispatch_args[15]),ready));
 atomicStore(&motion_dispatch_args[13],1u);atomicStore(&motion_dispatch_args[14],1u);
}
// Representation may read the accepted law clock, never advance it. Counter
// 63 is its prior publication clock; 56 is the elapsed publication interval.
@compute @workgroup_size(1) fn motion_representation_clock(){let time=motion_value(2);motion_store(56,max(0.0,time-motion_value(63)));motion_store(63,time);}

@compute @workgroup_size(1)
fn motion_reset_speed(){atomicStore(&motion_control[5],0u);}
@compute @workgroup_size(128)
fn motion_measure_speed(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.counts.x&&motion_value(0)>0.0){let state=motion_state(gid.x);if(any((bitcast<vec4<u32>>(state)&vec4<u32>(0x7f800000u))==vec4<u32>(0x7f800000u))){atomicOr(&motion_control[6],1u);}else{atomicMax(&motion_control[5],bitcast<u32>(length(state.zw)));}}}
@compute @workgroup_size(1)
fn motion_prepare(){
  motion_store(4,1.0);motion_store(9,0.0);atomicStore(&motion_control[11],1u);atomicStore(&motion_control[19],0xffffffffu);atomicStore(&motion_control[20],0xffffffffu);
  let pair_cfl=motion_pair_contact()&&!MOTION_FULL_WINDOW;let transport_bound=select(motion_value(0),motion.minimum.z*1.2/max(motion_value(5)+abs(motion_value(3))*WHEEL_RADIUS,1.0e-12),pair_cfl);
  var horizon=min(motion_value(0),min(transport_bound,select(0.02,0.25,MOTION_FULL_WINDOW)/max(abs(motion_value(3)),1.0e-12)));
  if(MOTION_ROTATING_TRAJECTORY&&motion_value(3)!=0.0){let input_time=(motion.wheel.z-motion_value(12))/motion_value(3);if(input_time>0.0){horizon=min(horizon,input_time);}}
  // A bounded endpoint search must continue at its untested smaller interval
  // next time, not restart the same failed four trials indefinitely. This is
  // an integration step bound only; every new proposal is re-certified.
  if(motion_value(54)>0.0){horizon=min(horizon,motion_value(54));}
  if(!motion_ledger()){atomicStore(&motion_control[18],0u);}
  else if(atomicLoad(&motion_control[18])!=0u){let remaining=motion_value(16)-motion_value(13);if(remaining<=1.0e-8){atomicStore(&motion_control[18],0u);}else{horizon=min(horizon,remaining);}}
  if(motion_ledger()&&atomicLoad(&motion_control[18])==0u){motion_store(16,motion_value(13)+horizon);}
  motion_store(8,horizon);motion_store(51,horizon);atomicStore(&motion_control[15],0u);
}
// Corrected velocities can be faster than free velocities. Keep swept-cell
// storage bounded. A twist pilot's feasible-start interval is NOT a bound on
// physical progress: independently re-certify the actual inertial trajectory
// over the original motion interval. Its pilot supporting planes are proposals,
// not certificates of the expanded path. No position is committed here.
@compute @workgroup_size(1) fn motion_bound_proposal_horizon(){
 let requested=select(motion_value(8),motion_value(51),motion.grid.w==2u||motion.grid.w==4u);
 let h=select(requested,min(requested,motion.minimum.z*1.2/max(motion_value(5)+abs(motion_value(3))*WHEEL_RADIUS,1.0e-12)),motion_pair_contact()&&!MOTION_FULL_WINDOW);
 if(h!=motion_value(8)){motion_store(8,h);atomicStore(&motion_control[18],0u);motion_store(16,motion_value(13)+h);}
}
@compute @workgroup_size(128) fn motion_ledger_initialize(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<motion.counts.x&&motion_value(0)>0.0&&motion_ledger()&&atomicLoad(&motion_control[18])==0u){motion_actors[i*128u]=bitcast<vec4<u32>>(motion_state(i));motion_actors[i*128u+1u]=vec4<u32>(0u,1u,bitcast<u32>(motion_value(13)),0u);let low=bitcast<vec4<f32>>(motion_actors[i*128u+122u]).xy;motion_actors[i*128u+122u]=bitcast<vec4<u32>>(vec4<f32>(low,low));}}
fn motion_emit(time:f32,i:u32,j:u32,kind:u32){
  if(time>=motion_value(16)){return;}let k=atomicAdd(&motion_control[15],1u);if(k<arrayLength(&motion_incoming)){let ri=motion_actors[i*128u+1u].x;var rj=0u;if(j!=0xffffffffu){rj=motion_actors[j*128u+1u].x;}motion_incoming[k]=MotionEvent(time,i,j,kind,ri,rj,vec2<u32>(0u));}
}
@compute @workgroup_size(128)
fn motion_clear(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.grid.x*motion.grid.y&&motion_value(0)>0.0){atomicStore(&motion_cells[gid.x],0u);}}
fn motion_insert(i:u32,swept:bool){
  if(i>=motion.counts.x||motion_value(0)==0.0){return;}let state=motion_state(i);let horizon=select(motion_value(8),max(0.0,motion_value(16)-motion_value(13)),motion_ledger());let end=state.xy+state.zw*select(0.0,horizon,swept);
  let padding=select(0.0,motion.minimum.z+motion.material.w,swept);let lo=motion_cell(min(state.xy,end)-padding);let hi=motion_cell(max(state.xy,end)+padding);
  if(!motion_valid(lo)||!motion_valid(hi)){atomicOr(&motion_control[6],2u);return;}
  motion_actors[i*128u+123u]=bitcast<vec4<u32>>(vec4<i32>(lo,hi));
  for(var y=lo.y;y<=hi.y;y++){for(var x=lo.x;x<=hi.x;x++){let bucket=motion_bucket(vec2<i32>(x,y));let slot=atomicAdd(&motion_cells[bucket],1u);if(slot<motion.grid.z){atomicStore(&motion_items[bucket*motion.grid.z+slot],i);}else{atomicOr(&motion_control[6],4u);}}}
}
@compute @workgroup_size(128) fn motion_fill_swept(@builtin(global_invocation_id) gid:vec3<u32>){motion_insert(gid.x,true);}
@compute @workgroup_size(128) fn motion_fill_static(@builtin(global_invocation_id) gid:vec3<u32>){motion_insert(gid.x,false);}
@compute @workgroup_size(128)
fn motion_sort(@builtin(global_invocation_id) gid:vec3<u32>){let bucket=gid.x;if(bucket>=motion.grid.x*motion.grid.y||motion_value(0)==0.0){return;}let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);let base=bucket*motion.grid.z;for(var i=1u;i<count;i++){let key=atomicLoad(&motion_items[base+i]);var j=i;while(j>0u){let previous=atomicLoad(&motion_items[base+j-1u]);if(previous<=key){break;}atomicStore(&motion_items[base+j],previous);j--;}atomicStore(&motion_items[base+j],key);}}
fn motion_find_body(i:u32){
  if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}
  let ledger=motion_ledger();let rebuilding=atomicLoad(&motion_control[18])==0u;
  let state=motion_state(i);let horizon=select(motion_value(8),max(0.0,motion_value(16)-motion_value(13)),ledger);let d=state.zw*horizon;let radius=motion.minimum.z;let padding=radius+motion.material.w;var fraction=1.0;var prediction_count=motion.counts.w+1u;
  let lo=motion_cell(min(state.xy,state.xy+d)-padding);let hi=motion_cell(max(state.xy,state.xy+d)+padding);
  if(motion_pair_contact()&&(!ledger||rebuilding||motion_actors[i*128u+1u].y!=0u)){
  for(var y=lo.y;y<=hi.y;y++){for(var x=lo.x;x<=hi.x;x++){let cell=vec2<i32>(x,y);let bucket=motion_bucket(cell);let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);for(var slot=0u;slot<count;slot++){let j=atomicLoad(&motion_items[bucket*motion.grid.z+slot]);if(j==i||((!ledger||rebuilding||motion_actors[j*128u+1u].y!=0u)&&j<i)||!motion_first_shared_cell(cell,lo,j)){continue;}let other=motion_state(j);let toi=motion_pair_toi_parts(motion_separation_parts(i,j),d-other.zw*horizon,2.0*radius);prediction_count++;if(ledger){if(toi<1.0){motion_emit(motion_value(13)+toi*horizon,min(i,j),max(i,j),0u);}}else{fraction=min(fraction,toi);}}}}
  }
  // Always re-certify curved/rotating boundaries at the current pose. A retained
  // pair-event ledger must never substitute stale geometry certificates.
  let wall_d=state.zw*motion_value(8);
  var wall_fraction=1.0;
  let offset_parts=motion_offset_parts(motion_position_parts(i,0.0));let offset=offset_parts.xy+offset_parts.zw;let limit=WHEEL_RADIUS-radius-WHEEL_BAR_HALF_WIDTH-motion_reserve()-motion_rim_error();let a=dot(wall_d,wall_d);let b=dot(offset,wall_d);let gap=motion_rim_gap_parts(offset_parts)-motion_reserve();let c=-gap*(motion_length(offset)+limit);
  // A circle is convex: two certified endpoints certify the complete straight
  // segment. Otherwise rationalize the positive root when b>=0; subtracting
  // almost equal sqrt(b*b-a*c) and b rounded safe near-contact exits to zero.
  let end_offset=motion_offset_parts(motion_position_parts(i,motion_value(8)));
  let rim_segment_safe=gap>=0.0&&motion_rim_gap_parts(end_offset)>=motion_reserve();
  if(!rim_segment_safe){
   if(c>=0.0&&b>0.0){wall_fraction=0.0;}
   else if(a>1.0e-20&&b*b-a*c>=0.0){let root=sqrt(max(0.0,b*b-a*c));var exit=(-b+root)/a;if(b>=0.0&&c<=0.0){exit=(-c)/max(b+root,1.0e-30);}if(exit>=0.0&&exit<1.0){wall_fraction=min(wall_fraction,exit);}}
  }
  for(var segment=0u;segment< motion.counts.w;segment++){wall_fraction=min(wall_fraction,motion_bar_toi_parts(motion_position_parts(i,0.0),wall_d,segment,motion_value(1),motion_value(3)*motion_value(8)));}
  atomicAdd(&motion_control[21],prediction_count);
  fraction=min(fraction,wall_fraction);
  // Positive IEEE float bits are ordered; canonicalize negative zero too.
  atomicMin(&motion_control[4],bitcast<u32>(fraction)&0x7fffffffu);
}
@compute @workgroup_size(128) fn motion_find_toi(@builtin(global_invocation_id) gid:vec3<u32>){motion_find_body(gid.x);}
@compute @workgroup_size(128) fn motion_find_fallback(@builtin(global_invocation_id) gid:vec3<u32>){if(motion.counts.z==1u&&atomicLoad(&motion_control[29])!=0u){motion_find_body(gid.x);}}
fn motion_before(a:MotionEvent,b:MotionEvent)->bool{return a.time<b.time||(a.time==b.time&&(a.i<b.i||(a.i==b.i&&(a.j<b.j||(a.j==b.j&&a.kind<b.kind)))));}
fn motion_down(start:u32){var i=start;let item=motion_heap[i];let n=atomicLoad(&motion_control[14]);loop{let left=i*2u+1u;if(left>=n){break;}var child=left;if(left+1u<n&&motion_before(motion_heap[left+1u],motion_heap[left])){child=left+1u;}if(!motion_before(motion_heap[child],item)){break;}motion_heap[i]=motion_heap[child];i=child;}motion_heap[i]=item;}
fn motion_fallback(){atomicStore(&motion_control[29],1u);atomicStore(&motion_control[18],0u);atomicAdd(&motion_control[30],1u);}
@compute @workgroup_size(1) fn motion_update_ledger(){
  if(!motion_ledger()||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}
  let n=atomicLoad(&motion_control[15]);let capacity=arrayLength(&motion_heap);if(n>capacity){motion_fallback();return;}
  if(atomicLoad(&motion_control[18])==0u){atomicStore(&motion_control[14],n);for(var k=0u;k<n;k++){motion_heap[k]=motion_incoming[k];}var i=n/2u;loop{if(i==0u){break;}i--;motion_down(i);}atomicAdd(&motion_control[24],1u);atomicStore(&motion_control[18],1u);}
  else{
    var size=atomicLoad(&motion_control[14]);
    // Compact in-place before overflowing. Revisions, not probabilistic hashes,
    // determine validity. Rebuild heap ordering after stable compaction.
    if(size+n>capacity){var kept=0u;for(var k=0u;k<size;k++){let e=motion_heap[k];var valid=e.ri==motion_actors[e.i*128u+1u].x;if(e.j!=0xffffffffu){valid=valid&&e.rj==motion_actors[e.j*128u+1u].x;}if(valid){motion_heap[kept]=e;kept++;}}size=kept;atomicStore(&motion_control[14],size);var i=size/2u;loop{if(i==0u){break;}i--;motion_down(i);}}
    if(size+n>capacity){motion_fallback();return;}
    for(var k=0u;k<n;k++){let e=motion_incoming[k];var i=size;size++;loop{if(i==0u){break;}let parent=(i-1u)/2u;if(!motion_before(e,motion_heap[parent])){break;}motion_heap[i]=motion_heap[parent];i=parent;}motion_heap[i]=e;}atomicStore(&motion_control[14],size);
  }
  loop{
    let size=atomicLoad(&motion_control[14]);if(size==0u){return;}let e=motion_heap[0];var valid=e.ri==motion_actors[e.i*128u+1u].x;if(e.j!=0xffffffffu){valid=valid&&e.rj==motion_actors[e.j*128u+1u].x;}
    if(valid&&e.time>motion_value(13)+motion_value(8)){return;}
    atomicStore(&motion_control[14],size-1u);if(size>1u){motion_heap[0]=motion_heap[size-1u];motion_down(0u);}if(!valid){atomicAdd(&motion_control[23],1u);continue;}
    atomicStore(&motion_control[19],e.i);atomicStore(&motion_control[20],e.j);let fraction=clamp((e.time-motion_value(13))/max(motion_value(8),1.0e-20),0.0,1.0);atomicMin(&motion_control[4],bitcast<u32>(fraction)&0x7fffffffu);return;
  }
}
@compute @workgroup_size(128) fn motion_clear_dirty(@builtin(global_invocation_id) gid:vec3<u32>){if(gid.x<motion.counts.x){motion_actors[gid.x*128u+1u].y=0u;}}
@compute @workgroup_size(1) fn motion_consume_ledger(){if(motion_ledger()&&motion_value(0)>0.0){let i=atomicLoad(&motion_control[19]);let j=atomicLoad(&motion_control[20]);if(i!=0xffffffffu){motion_mark(i);}if(j!=0xffffffffu){motion_mark(j);}}}
fn motion_local_end_position(i:u32,duration:f32)->vec2<f32>{return motion_position_parts(i,duration).xy;}
fn motion_rotated_parts(parts:vec4<f32>,angle:f32)->vec4<f32>{let rotated=motion_vector_rotated_parts(motion_offset_parts(parts),angle);return motion_compensated(rotated.xy,rotated.zw,motion.wheel.xy);}
fn motion_end_rotation(duration:f32)->f32{let delta=motion_end_angle(duration)-motion_value(1);return delta-6.28318530718*floor((delta+3.14159265359)/6.28318530718);}
fn motion_end_parts(i:u32,duration:f32)->vec4<f32>{let p=motion_position_parts(i,duration);if(atomicLoad(&motion_control[57])==0u){return p;}return motion_rotated_parts(p,motion_end_rotation(duration));}
fn motion_end_position(i:u32,duration:f32)->vec2<f32>{return motion_end_parts(i,duration).xy;}
fn motion_end_separation_parts(i:u32,j:u32,duration:f32)->vec4<f32>{let a=motion_end_parts(i,duration);let b=motion_end_parts(j,duration);let difference=motion_compensated(a.xy,a.zw,-b.xy);return motion_two_sum(difference.xy,difference.zw-b.zw);}
fn motion_end_angle(duration:f32)->f32{let omega=select(motion_value(3),motion_value(58),atomicLoad(&motion_control[57])!=0u);if(omega*duration==0.0){return motion_value(1);}let angle=select(motion_value(31)+omega*(motion_value(13)+duration),motion_value(1)+omega*duration,MOTION_ROTATING_TRAJECTORY);let wrapped=angle-6.28318530718*floor((angle+3.14159265359)/6.28318530718);return select(angle,wrapped,abs(angle)>3.14159265359);}
@compute @workgroup_size(1) fn motion_prepare_guard(){atomicStore(&motion_control[10],atomicLoad(&motion_control[11]));atomicStore(&motion_control[11],0u);atomicStore(&motion_control[28],atomicLoad(&motion_control[4]));}
@compute @workgroup_size(128) fn motion_guard_end(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u||atomicLoad(&motion_control[10])==0u){return;}
  let fraction=motion_value(28);let duration=motion_value(8)*select(fraction*.999,1.0,fraction>=1.0);let offset=motion_offset_parts(motion_end_parts(i,duration));let radius=motion.minimum.z;var safe=motion_rim_gap_parts(offset)>=motion_reserve();var reason=select(1u,0u,safe);
  for(var k=0u;k<motion.counts.w;k++){let clear=motion_bar_gap_parts(offset,motion_end_angle(duration),baffle(k))>=motion_reserve();if(!clear){reason|=2u;}safe=safe&&clear;}
  if(motion_pair_contact()){let own=motion_state(i);let padding=radius+motion.material.w;let q=motion_local_end_position(i,duration);let lo=motion_cell(min(own.xy,q)-padding);let hi=motion_cell(max(own.xy,q)+padding);
  for(var y=lo.y;y<=hi.y;y++){for(var x=lo.x;x<=hi.x;x++){let cell=vec2<i32>(x,y);let bucket=motion_bucket(cell);let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);for(var k=0u;k<count;k++){let j=atomicLoad(&motion_items[bucket*motion.grid.z+k]);if(j>i&&motion_first_shared_cell(cell,lo,j)){let clear=motion_pair_gap_parts(motion_end_separation_parts(i,j,duration))>=motion_reserve();if(!clear){reason|=4u;}safe=safe&&clear;}}}}}
  motion_actors[i*128u+1u].w=reason;
  if((reason&1u)!=0u){atomicAdd(&motion_control[43],1u);}if((reason&2u)!=0u){atomicAdd(&motion_control[44],1u);}if((reason&4u)!=0u){atomicAdd(&motion_control[45],1u);}
  // CCD certifies the swept path. This additional check protects the actual
  // float-buffer endpoint before any position/pose is committed. Never repair.
  if(!safe){atomicMin(&motion_control[4],bitcast<u32>(fraction*.5)&0x7fffffffu);atomicStore(&motion_control[11],1u);atomicAdd(&motion_control[26],1u);}
}
@compute @workgroup_size(1)
fn motion_advance_control(){
  if(atomicLoad(&motion_control[6])!=0u||motion_value(0)==0.0){return;}let fraction=motion_value(4);let shortened=MOTION_ROTATING_TRAJECTORY&&fraction<1.0;var duration=select(motion_value(8)*select(fraction*0.999,1.0,fraction>=1.0),0.0,atomicLoad(&motion_control[11])!=0u||shortened);
  // A near-TOI rotating retry must move materially inside the certified
  // interval. A 0.999 retry can converge on the same rounded contact forever
  // while pointer input keeps increasing the requested angular velocity.
  if((atomicLoad(&motion_control[11])!=0u||shortened)&&fraction>0.0){motion_store(54,motion_value(8)*fraction*0.9);}else if(duration>0.0){motion_store(54,0.0);}
  motion_store(9,duration);atomicAdd(&motion_control[25],1u);atomicStore(&motion_control[22],0u);
  // Generation for the optional cold-on-physical-change cache experiment.
  // Warm guesses are private; a generation counter never advances law time.
  if(duration>0.0){atomicAdd(&motion_control[55],1u);}
  let corrected=duration-motion_value(60);let local=motion_value(13)+corrected;motion_store(60,(local-motion_value(13))-corrected);motion_store(0,max(0.0,motion_value(62)-local));if(atomicLoad(&motion_control[57])!=0u){motion_store(3,motion_value(58));}let delta=motion_value(3)*duration;
  // Never re-wrap an unchanged pose: repeated GPU trig introduced measurable
  // stationary drift and invalidated certified baffle geometry.
  let acceptedRotation=motion_end_rotation(duration);motion_store(42,acceptedRotation);
  if(delta!=0.0){motion_store(1,motion_end_angle(duration));motion_store(12,motion_value(12)+acceptedRotation);}
  motion_store(13,local);
  if(atomicLoad(&motion_control[7])!=0u){motion_store(2,motion_value(59)+local);}
}
@compute @workgroup_size(128)
fn motion_advance_particles(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;
  if(i>=motion.counts.x||atomicLoad(&motion_control[6])!=0u||motion_value(9)<=0.0){return;}
  var state=motion_state(i);
  let duration=select(motion_value(9),0.0,motion_ledger()&&atomicLoad(&motion_control[18])!=0u);
  let start=motion_position_parts(i,0.0);
  var parts=motion_position_parts(i,duration);
  if(atomicLoad(&motion_control[57])!=0u){
    let delta=motion_value(42);
    parts=motion_rotated_parts(parts,delta);
    let difference=motion_compensated(parts.xy,parts.zw,-start.xy);
    let displacement=motion_two_sum(difference.xy,difference.zw-start.zw);
    state=vec4<f32>(parts.xy,(displacement.xy+displacement.zw)/motion_value(9));
  }else{state=vec4<f32>(parts.xy,state.zw);}
  // Liquid wall shear is a bounded momentum exchange with the moving rim.
  // It acts once per accepted interval, after CCD has certified the position.
  // Unlike setting v_t = omega*r, the exponential viscosity step cannot
  // overshoot either the current tangential speed or the wall speed.
  if(motion.counts.y==3u&&duration>0.0&&motion.material.y>0.0){
    let offset=parts.xy-motion.wheel.xy;
    let distance=length(offset);
    let gap=WHEEL_RADIUS-motion.minimum.z-WHEEL_BAR_HALF_WIDTH-distance;
    let support=motion.material.z;
    if(distance>1.0e-8&&gap<support){
      let tangent=vec2<f32>(-offset.y,offset.x)/distance;
      let weight=clamp(1.0-max(0.0,gap)/support,0.0,1.0);
      let fraction=1.0-exp(-motion.material.y*weight*duration);
      let relative_tangent=dot(state.zw,tangent)-motion_value(3)*distance;
      state=vec4<f32>(state.xy,state.zw-tangent*relative_tangent*fraction);
    }
  }
  motion_particles[i*motion.counts.y]=bitcast<vec4<u32>>(state);
  let previous=motion_actors[i*128u+122u];
  motion_actors[i*128u+122u]=vec4<u32>(bitcast<vec2<u32>>(parts.zw),previous.zw);
}
fn motion_wall_impulse(i:u32,normal:vec2<f32>,surface:vec2<f32>,friction:f32){
  let state=motion_state(i);var velocity=state.zw;let relative=velocity-surface;let vn=dot(relative,normal);
  // A tiny separating velocity keeps curved tangential contacts from an exact-
  // touching zero-TOI deadlock in finite precision. No position is repaired.
  let separating_speed=motion.material.w/max(motion.schedule.x,1.0e-6);
  if(vn>=separating_speed){return;}let jn=separating_speed-vn;velocity+=normal*jn;let tangent=relative-normal*vn;let speed=length(tangent);velocity-=tangent/max(speed,1.0e-20)*min(speed,friction*jn);motion_write(i,vec4<f32>(state.xy,velocity));
}
@compute @workgroup_size(128) fn motion_solve_boundaries(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=motion.counts.x||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}
  var own=motion_state(i);let horizon=max(motion_value(8),1.0e-12);let clearance=motion.minimum.z+WHEEL_BAR_HALF_WIDTH;
  // A short accepted interval must never turn a micrometre of rim clearance
  // into metres per second by dividing the gap by that interval. The rim is
  // stationary in this frame: remove only outward normal velocity. The
  // continuous guard below certifies the resulting path before acceptance.
  let offset=own.xy-motion.wheel.xy;let endpoint=offset+own.zw*horizon;let limit=WHEEL_RADIUS-clearance-motion_reserve()-motion_rim_error()-motion.material.w;
  let endpoint_radius=motion_length(endpoint);
  if(endpoint_radius>=limit){let normal=endpoint/max(endpoint_radius,1.0e-20);let outward=max(0.0,dot(own.zw,normal));let velocity=own.zw-normal*outward;motion_write(i,vec4<f32>(own.xy,velocity));own=motion_state(i);}
  // A baffle capsule is convex. Its first swept contact supplies a supporting
  // plane; removing inward velocity at that plane certifies the remaining path.
  for(var segment=0u;segment<motion.counts.w;segment++){
    let travel=own.zw*horizon;let toi=motion_bar_toi_parts(motion_position_parts(i,0.0),travel,segment,motion_value(1),motion_value(3)*horizon);
    if(toi<1.0){let angle=motion_value(1)+motion_value(3)*horizon*toi;let contact=own.xy+travel*toi;let local=motion_rotate(contact-motion.wheel.xy,-angle);let bar=baffle(segment);let edge=bar.zw-bar.xy;let closest=bar.xy+edge*clamp(dot(local-bar.xy,edge)/max(dot(edge,edge),1.0e-20),0.0,1.0);let separation=local-closest;let distance=motion_length(separation);if(distance>1.0e-12){let normal=motion_rotate(separation/distance,angle);let point=motion_rotate(closest,angle);let surface=vec2<f32>(-point.y,point.x)*motion_value(3);motion_wall_impulse(i,normal,surface,motion.schedule.w);own=motion_state(i);}}
  }
}
fn motion_solve_cell(bucket:u32,color:u32){
  if(bucket>=motion.grid.x*motion.grid.y||motion_value(0)==0.0||atomicLoad(&motion_control[6])!=0u){return;}
  let cell=vec2<i32>(i32(bucket%motion.grid.x),i32(bucket/motion.grid.x));if(u32(cell.x%3)+3u*u32(cell.y%3)!=color){return;}
  let count=min(atomicLoad(&motion_cells[bucket]),motion.grid.z);let diameter=2.0*motion.minimum.z;let band=diameter+motion.material.w*8.0;
  for(var slot=0u;slot<count;slot++){
    let i=atomicLoad(&motion_items[bucket*motion.grid.z+slot]);
    for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let neighbor=cell+vec2<i32>(x,y);if(!motion_valid(neighbor)){continue;}let other_bucket=motion_bucket(neighbor);let other_count=min(atomicLoad(&motion_cells[other_bucket]),motion.grid.z);
      for(var other_slot=0u;other_slot<other_count;other_slot++){let j=atomicLoad(&motion_items[other_bucket*motion.grid.z+other_slot]);if(j<=i){continue;}let own=motion_state(i);let other=motion_state(j);let separation=own.xy-other.xy;let distance=length(separation);if(distance>band||distance<1.0e-12){continue;}let normal=separation/distance;let relative=own.zw-other.zw;let vn=dot(relative,normal);if(vn>=0.0){continue;}
        let bounce=select(0.0,motion.material.x,vn < -0.3);let separating_speed=motion.material.w/max(motion.schedule.x,1.0e-6);let jn=(separating_speed-(1.0+bounce)*vn)*0.5;let tangent=relative-vn*normal;let speed=length(tangent);let impulse=normal*jn-tangent/max(speed,1.0e-20)*min(speed*0.5,motion.material.y*jn);
        motion_write(i,vec4<f32>(own.xy,own.zw+impulse));motion_write(j,vec4<f32>(other.xy,other.zw-impulse));
      }
    }}
    let own=motion_state(i);let offset=own.xy-motion.wheel.xy;let radius=length(offset);let clearance=motion.minimum.z+WHEEL_BAR_HALF_WIDTH;
    if(radius>=WHEEL_RADIUS-clearance-motion.material.w*8.0){motion_wall_impulse(i,-offset/max(radius,1.0e-20),vec2<f32>(0.0),select(motion.material.z,0.0,motion.counts.y==3u));}
    let local=motion_rotate(own.xy-motion.wheel.xy,-motion_value(1));
    for(var segment=0u;segment<motion.counts.w;segment++){let bar=baffle(segment);let edge=bar.zw-bar.xy;let closest=bar.xy+edge*clamp(dot(local-bar.xy,edge)/max(dot(edge,edge),1.0e-20),0.0,1.0);let separation=local-closest;let distance=length(separation);if(distance<=clearance+motion.material.w*8.0&&distance>1.0e-12){let normal=motion_rotate(separation/distance,motion_value(1));let point=motion_rotate(closest,motion_value(1));let surface=vec2<f32>(-point.y,point.x)*motion_value(3);motion_wall_impulse(i,normal,surface,motion.schedule.w);}}
  }
}
// Nine colors have disjoint one-cell write neighborhoods. Gauss-Seidel pair
// impulses remain equal-and-opposite without atomics or Jacobi impulse summing.
@compute @workgroup_size(128) fn motion_contacts_0(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,0u);}
@compute @workgroup_size(128) fn motion_contacts_1(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,1u);}
@compute @workgroup_size(128) fn motion_contacts_2(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,2u);}
@compute @workgroup_size(128) fn motion_contacts_3(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,3u);}
@compute @workgroup_size(128) fn motion_contacts_4(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,4u);}
@compute @workgroup_size(128) fn motion_contacts_5(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,5u);}
@compute @workgroup_size(128) fn motion_contacts_6(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,6u);}
@compute @workgroup_size(128) fn motion_contacts_7(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,7u);}
@compute @workgroup_size(128) fn motion_contacts_8(@builtin(global_invocation_id) gid:vec3<u32>){motion_solve_cell(gid.x,8u);}
` + DENSE_CONTACT_WGSL + CONTACT_PRIMAL_BARRIER_WGSL + CONTACT_DUAL_COMPONENT_CANDIDATES_WGSL + CONTACT_AUGMENTED_VELOCITY_WGSL + CONTACT_TILED_PROJECTION_WGSL + CONTACT_CACHED_STAR_WGSL + PAUSED_WORLD_POSE_WGSL
);
var CONTACT_PRIMAL_SCRATCH_FIELDS = 99;
function createPreventiveContactResources(device, world, count) {
  const radius = world.kind === "granular" ? world.properties.radius : world.properties.spacing * 0.46, cellWidth = radius * 2 * 1.1, margin = 1e-6;
  if (!(radius > margin * 64) || !Number.isSafeInteger(count) || count < 1) throw new Error("Hard-contact radius/count is outside this metre-scale specialization");
  const side = Math.ceil((world.geometry.radius * 2 + radius * 8) / cellWidth), minimum = world.geometry.center.map((v) => v - world.geometry.radius - radius * 4), make = (size, usage) => device.createBuffer({ size, usage });
  const maximumBytes = Math.min(device.limits?.maxBufferSize ?? Number.MAX_SAFE_INTEGER, device.limits?.maxStorageBufferBindingSize ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(side) || side < 1 || !Number.isSafeInteger(side * side * 64 * 4) || side * side * 64 * 4 > maximumBytes || Math.ceil(side * side / 128) > (device.limits?.maxComputeWorkgroupsPerDimension ?? 65535)) throw new Error("Preventive contact broadphase exceeds this GPU device limit");
  const capacity = Math.max(4096, count * 16);
  if (capacity * 32 > maximumBytes) throw new Error("Collision ledger exceeds this GPU device limit");
  if (count * CONTACT_PRIMAL_SCRATCH_FIELDS * 16 > maximumBytes || count * 2048 > maximumBytes) throw new Error("Padded contact specialization exceeds this GPU binding limit; a compact batched backend is required");
  const uniform = make(96, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC), cells = make(side * side * 4, GPUBufferUsage.STORAGE), items = make(side * side * 64 * 4, GPUBufferUsage.STORAGE), control = make(256, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST), readback = make(256, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST), actors = make(count * 2048, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC), incoming = make(capacity * 32, GPUBufferUsage.STORAGE), heap = make(capacity * 32, GPUBufferUsage.STORAGE), dispatchArgs = make(80, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST);
  const emptyLayout = device.createBindGroupLayout({ entries: [] }), forceLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }] }), forceGroup = device.createBindGroup({ layout: forceLayout, entries: [{ binding: 0, resource: { buffer: uniform } }, { binding: 4, resource: { buffer: control } }] });
  const precisionOutput = make(count * 8, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC), primalScratchFields = CONTACT_PRIMAL_SCRATCH_FIELDS, primalScratch = make(count * primalScratchFields * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
  const initialControl = new Float32Array(64);
  initialControl[1] = world.geometry.rotation;
  initialControl[50] = 1;
  const reset = () => device.queue.writeBuffer(control, 0, initialControl);
  reset();
  const emptyGroup = device.createBindGroup({ layout: emptyLayout, entries: [] });
  const pausedPose = make((1 + count * 4) * 16, GPUBufferUsage.STORAGE);
  return { uniform, cells, items, control, readback, actors, incoming, heap, dispatchArgs, precisionOutput, primalScratch, pausedPose, primalScratchFields, emptyLayout, emptyGroup, forceLayout, forceGroup, side, minimum, radius, cellWidth, margin, count, reset, destroy() {
    for (const b of [uniform, cells, items, control, readback, actors, incoming, heap, dispatchArgs, precisionOutput, primalScratch, pausedPose]) b.destroy();
  } };
}
async function createPreventiveParticleContactGpu(device, world, physics, source, resources) {
  if (resources.rotatingTrajectory && (!["barrier", "tiled"].includes(resources.experimentalSolve) || !source.includes("fn motion_enter_rotating_frame"))) throw new Error("Rotating-reference experiment requires its compiled contact specialization");
  if (resources.sandBarrier && (world.kind !== "granular" || !resources.rotatingTrajectory || !source.includes("override PRIMAL_COULOMB_DISSIPATION"))) throw new Error("Granular barrier candidate requires its friction binding and matched rotating trajectory");
  if (!Number.isInteger(resources.starSweeps ?? 1) || (resources.starSweeps ?? 1) < 1 || (resources.starSweeps ?? 1) > 64) throw new Error("Star sweep experiment requires an integer from 1 to 64");
  if (resources.starNonlinearRim && (resources.experimentalSolve !== "star" || !source.includes("override DENSE_NONLINEAR_RIM") || !source.includes("fn contact_star_rim_project"))) throw new Error("Nonlinear rim experiment requires its compiled star specialization");
  if (resources.persistentSkin && !source.includes("override CONTACT_PERSISTENT_SKIN")) throw new Error("Persistent contact clearance requires its compiled shader specialization");
  if (resources.cacheEpoch && !source.includes("override DUAL_CACHE_EPOCH")) throw new Error("Contact cache-epoch experiment requires its compiled shader specialization");
  if (resources.predictedContacts && !source.includes("override DUAL_PREDICTED_CONTACTS")) throw new Error("Predicted contact selection requires its compiled shader specialization");
  device.queue.writeBuffer(resources.dispatchArgs, 60, new Uint32Array([Math.ceil((physics.gridCellCount ?? 0) / 128)]));
  const r = resources, baseEntries = [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[1, 2, 3, 4, 5, 6, 7].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))], layout = device.createBindGroupLayout({ entries: [...baseEntries, { binding: 10, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }] }), pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, layout] }), staticModule = createStaticWgslModuleCache(device, source);
  const entries = ["contact_residual", "motion_pause_velocity", "motion_begin", "motion_input_omega", "motion_frame_begin", "motion_enter_frame", "motion_frame_end", "motion_dispatch_prepare", "motion_reset_speed", "motion_measure_speed", "motion_prepare", "motion_ledger_initialize", "motion_update_ledger", "motion_find_fallback", "motion_clear_dirty", "motion_consume_ledger", "motion_prepare_guard", "motion_guard_end", "motion_clear", "motion_fill_swept", "motion_fill_static", "motion_sort", "motion_find_toi", "motion_advance_control", "motion_advance_particles", "motion_clearance_begin", "motion_clearance", "motion_clearance_end", "motion_solve_boundaries", "motion_precision_reset", "motion_precision_reset_end", "motion_materialize_state", "motion_export_precision", "dense_begin", "dense_build", "dense_links", ...Array.from({ length: 9 }, (_, i) => `contact_project_${i}`), ...Array.from({ length: 9 }, (_, i) => `contact_repair_${i}`)];
  entries.push("motion_exit_frame", "motion_exit_frame_end");
  if (world.kind === "liquid" || r.sandBarrier || r.experimentalSolve === "tiled") {
    entries.push("primal_begin", "primal_cool", "primal_initialize", "primal_gradient", "primal_operator", "primal_alpha", "primal_update", "primal_beta", "primal_conjugate", "primal_line_begin", "primal_line_bound", "primal_trial_begin", "primal_trial", "primal_trial_validate", "primal_trial_reduce", "primal_line_apply");
    entries.push("primal_cg_begin", "primal_weights", "primal_component", "primal_finish", "primal_energy", "primal_energy_validate");
  }
  if (source.includes("fn motion_bound_proposal_horizon")) entries.push("motion_bound_proposal_horizon");
  const requestedSolve = r.experimentalSolve ?? "barrier";
  if (r.rotatingTrajectory) entries.push("motion_enter_rotating_frame");
  const wantsDual = ["dual", "mprgp", "accelerated", "blockpivot", "tiled", "star"].includes(requestedSolve);
  if (["augmented", "affine"].includes(requestedSolve) && source.includes("fn al_component")) entries.push("al_component", "al_affine_component");
  if (requestedSolve === "projected" && source.includes("fn contact_project_component")) entries.push("contact_project_component");
  if (source.includes("fn motion_force_dispatch")) entries.push("motion_force_dispatch");
  if (source.includes("fn motion_representation_clock")) entries.push("motion_representation_clock");
  if (source.includes("fn motion_twist_horizon")) entries.push("motion_twist_begin", "motion_twist_horizon", "motion_twist_validate");
  if (world.kind === "liquid" && r.count <= 1908 && source.includes("fn primal_cached_component")) entries.push("primal_cached_component");
  if ((world.kind === "liquid" || r.sandBarrier) && source.includes("fn primal_adaptive_limit")) entries.push("primal_adaptive_limit");
  if (requestedSolve === "dual" && source.includes("fn primal_dual_component")) entries.push("primal_dual_component", "primal_dual_compact_component");
  if (wantsDual && source.includes("fn primal_dual_seed")) entries.push("primal_dual_seed");
  if (wantsDual && r.orderedContacts === true && source.includes("fn primal_dual_sort_active")) entries.push("primal_dual_sort_active");
  if (requestedSolve === "mprgp" && source.includes("fn primal_mprgp_component")) entries.push("primal_mprgp_component");
  if (requestedSolve === "accelerated" && source.includes("fn primal_accelerated_component")) entries.push("primal_accelerated_component");
  if (requestedSolve === "blockpivot" && source.includes("fn primal_blockpivot_component")) entries.push("primal_blockpivot_component");
  if (["tiled", "star"].includes(requestedSolve) && source.includes("fn contact_tiled_warm")) entries.push("contact_tiled_warm", "contact_tiled_save");
  if (requestedSolve === "tiled" && source.includes("fn contact_tiled_project")) entries.push(...Array.from({ length: 9 }, (_, i) => `contact_tiled_project_${i}`));
  if (requestedSolve === "star" && source.includes("fn contact_star_project")) entries.push(...Array.from({ length: 9 }, (_, i) => `contact_star_project_${i}`));
  if (requestedSolve === "star" && source.includes("fn contact_star_compact")) entries.push("contact_star_reset", "contact_star_compact");
  if (requestedSolve === "star" && r.starNonlinearRim) entries.push("contact_star_rim_seed", "contact_star_rim_project");
  if (source.includes("fn motion_velocity_trial_begin")) entries.push("motion_velocity_trial_begin", "motion_velocity_trial_seed", "motion_velocity_trial_end");
  const parallelDualEntries = requestedSolve === "dual" && r.experimentalDispatch === "parallel-dual" && source.includes("fn primal_dual_global_begin") ? ["solution", "direction", "start", "operator", "bound", "update", "conjugate", "refine", "warm_end", "begin", "alpha", "beta"].map((name) => `primal_dual_global_${name}`) : [];
  entries.push(...parallelDualEntries);
  const parallelDualControllers = /* @__PURE__ */ new Set(["primal_dual_global_begin", "primal_dual_global_alpha", "primal_dual_global_beta"]);
  const hasStar = requestedSolve === "star" && source.includes("fn contact_star_compact");
  const starCells = hasStar ? device.createBuffer({ label: "VKF compact contact cells", size: 9 * Math.ceil(r.side / 3) ** 2 * 4, usage: GPUBufferUsage.STORAGE }) : null;
  const starArgs = hasStar ? device.createBuffer({ label: "VKF compact contact dispatch", size: 108, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT }) : null;
  const starProjectLayout = hasStar ? device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[1, 2, 3, 4, 5, 11].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))] }) : null;
  const starCompactLayout = hasStar ? device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[2, 3, 4, 5, 11, 12].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))] }) : null;
  const starProjectPipelineLayout = hasStar ? device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, starProjectLayout] }) : null;
  const starCompactPipelineLayout = hasStar ? device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, starCompactLayout] }) : null;
  const starProjectGroup = hasStar ? device.createBindGroup({ layout: starProjectLayout, entries: [[0, r.uniform], [1, physics.particleBuffer], [2, r.cells], [3, r.items], [4, r.control], [5, r.actors], [11, starCells]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) }) : null;
  const starCompactGroup = hasStar ? device.createBindGroup({ layout: starCompactLayout, entries: [[0, r.uniform], [2, r.cells], [3, r.items], [4, r.control], [5, r.actors], [11, starCells], [12, starArgs]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) }) : null;
  const parallelDualLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[4, 8, 10].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))] }), parallelDualPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, parallelDualLayout] }), parallelDualGroup = device.createBindGroup({ layout: parallelDualLayout, entries: [[0, r.uniform], [4, r.control], [8, r.dispatchArgs], [10, r.primalScratch]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const controllerEntries = /* @__PURE__ */ new Set(["motion_force_dispatch", "motion_dispatch_prepare", "dense_start_control", "dense_alpha", "primal_cg_begin", "primal_alpha"]);
  const controllerLayout = device.createBindGroupLayout({ entries: [...baseEntries, { binding: 8, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }] }), controllerPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, controllerLayout] });
  const exportLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[5, 9].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))] }), exportPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, exportLayout] }), exportGroup = device.createBindGroup({ layout: exportLayout, entries: [[0, r.uniform], [5, r.actors], [9, r.precisionOutput]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const candidateConstants = {
    ...source.includes("override PRIMAL_BLOCK_PRECONDITIONER") ? { PRIMAL_BLOCK_PRECONDITIONER: r.blockPreconditioner === true } : {},
    ...source.includes("override MOTION_FULL_WINDOW") ? { MOTION_FULL_WINDOW: r.fullWindow === true } : {},
    ...source.includes("override MOTION_ROTATING_TRAJECTORY") ? { MOTION_ROTATING_TRAJECTORY: r.rotatingTrajectory === true } : {},
    ...source.includes("override PRIMAL_COULOMB_DISSIPATION") ? { PRIMAL_COULOMB_DISSIPATION: r.sandBarrier === true } : {},
    ...source.includes("override DENSE_NONLINEAR_RIM") ? { DENSE_NONLINEAR_RIM: r.starNonlinearRim === true } : {},
    ...source.includes("override DUAL_PREDICTED_CONTACTS") ? { DUAL_PREDICTED_CONTACTS: r.predictedContacts === true } : {},
    ...source.includes("override CONTACT_PERSISTENT_SKIN") ? { CONTACT_PERSISTENT_SKIN: r.persistentSkin === true } : {},
    ...source.includes("override DUAL_CACHE_EPOCH") ? { DUAL_CACHE_EPOCH: r.cacheEpoch === true } : {}
  };
  const boundaryOnly = r.particlePairContact === false;
  const componentBarrier = world.kind === "liquid" && requestedSolve === "barrier" && r.count <= 4096 && r.experimentalDispatch !== "global";
  const globalPrimalEntries = /* @__PURE__ */ new Set(["primal_begin", "primal_cool", "primal_initialize", "primal_gradient", "primal_operator", "primal_alpha", "primal_update", "primal_beta", "primal_conjugate", "primal_line_begin", "primal_line_bound", "primal_trial_begin", "primal_trial", "primal_trial_validate", "primal_trial_reduce", "primal_line_apply", "primal_cg_begin", "primal_weights", "primal_energy", "primal_energy_validate", "primal_adaptive_limit"]);
  const boundaryEntries = /* @__PURE__ */ new Set([
    "motion_pause_velocity",
    "motion_begin",
    "motion_input_omega",
    "motion_frame_begin",
    "motion_enter_frame",
    "motion_enter_rotating_frame",
    "motion_frame_end",
    "motion_dispatch_prepare",
    "motion_reset_speed",
    "motion_measure_speed",
    "motion_prepare",
    "motion_clear",
    "motion_fill_static",
    "motion_sort",
    "motion_clear_dirty",
    "motion_prepare_guard",
    "motion_guard_end",
    "motion_find_toi",
    "motion_advance_control",
    "motion_advance_particles",
    "motion_clearance_begin",
    "motion_clearance",
    "motion_clearance_end",
    "motion_solve_boundaries",
    "motion_precision_reset",
    "motion_precision_reset_end",
    "motion_materialize_state",
    "motion_export_precision",
    "motion_exit_frame",
    "motion_exit_frame_end",
    "motion_force_dispatch",
    "motion_representation_clock",
    "motion_bound_proposal_horizon",
    "motion_velocity_trial_begin",
    "motion_velocity_trial_seed",
    "motion_velocity_trial_end"
  ]);
  const compileEntries = entries.filter((name) => (!boundaryOnly || boundaryEntries.has(name)) && (world.kind !== "liquid" || !/^contact_(project|repair)_\d+$/.test(name)) && (!componentBarrier || !globalPrimalEntries.has(name)) && (!name.startsWith("motion_twist_") || requestedSolve === "twist" || requestedSolve === "adaptive" || name === "motion_twist_begin" && ["affine", "dual", "mprgp", "accelerated", "blockpivot"].includes(requestedSolve)));
  const pausedLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, ...[1, 2, 3, 4, 5, 9, 13].map((binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }))] });
  const pausedPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [r.emptyLayout, r.emptyLayout, pausedLayout] });
  const pausedGroup = device.createBindGroup({ layout: pausedLayout, entries: [[0, r.uniform], [1, physics.particleBuffer], [2, r.cells], [3, r.items], [4, r.control], [5, r.actors], [9, r.precisionOutput], [13, r.pausedPose]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  if (source.includes("fn paused_capture")) compileEntries.push("paused_capture", "paused_prepare", "paused_propose", "paused_validate", "paused_commit", "paused_finish");
  const pipelines = {};
  const compileEntry = async (entryPoint) => {
    const star = entryPoint.startsWith("contact_star_project_"), tile = entryPoint.startsWith("contact_tiled_project_");
    const selectedLayout = entryPoint.startsWith("paused_") ? pausedPipelineLayout : star ? starProjectPipelineLayout : ["contact_star_reset", "contact_star_compact"].includes(entryPoint) ? starCompactPipelineLayout : entryPoint === "motion_export_precision" ? exportPipelineLayout : parallelDualControllers.has(entryPoint) ? parallelDualPipelineLayout : controllerEntries.has(entryPoint) ? controllerPipelineLayout : pipelineLayout;
    const constants = {
      ...candidateConstants,
      ...star ? { CONTACT_STAR_COLOUR: Number(entryPoint.split("_").at(-1)), CONTACT_STAR_CG: r.starCG === true, CONTACT_STAR_COMPACT: true } : {},
      ...tile ? { CONTACT_TILE_COLOUR: Number(entryPoint.split("_").at(-1)) } : {},
      ...entryPoint === "primal_blockpivot_component" ? { DUAL_BLOCK_PIVOT: true } : entryPoint === "al_affine_component" ? { AL_AFFINE_PRECONDITIONER: true } : entryPoint.startsWith("primal_dual_global_") ? { DUAL_PARALLEL: true } : {}
    };
    const descriptor = { label: `VKF contact ${entryPoint}`, layout: selectedLayout, compute: { module: staticModule(constants), entryPoint: star ? "contact_star_project" : tile ? "contact_tiled_project" : entryPoint === "al_affine_component" ? "al_component" : entryPoint } };
    const optional = entryPoint === "primal_cached_component";
    pipelines[entryPoint] = await (optional ? createOptionalGpuPipeline : createCheckedGpuPipeline)(device, "compute", descriptor);
  };
  const windows = typeof navigator !== "undefined" && /Win/i.test(navigator.userAgentData?.platform ?? navigator.platform ?? "");
  if (windows) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(8, compileEntries.length) }, async () => {
      while (next < compileEntries.length) await compileEntry(compileEntries[next++]);
    }));
  } else for (const entryPoint of compileEntries) await compileEntry(entryPoint);
  const group = device.createBindGroup({ layout, entries: [...[r.uniform, physics.particleBuffer, r.cells, r.items, r.control, r.actors, r.incoming, r.heap].map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: 10, resource: { buffer: r.primalScratch } }] }), controllerGroup = device.createBindGroup({ layout: controllerLayout, entries: [r.uniform, physics.particleBuffer, r.cells, r.items, r.control, r.actors, r.incoming, r.heap, r.dispatchArgs].map((buffer, binding) => ({ binding, resource: { buffer } })) }), empty = r.emptyGroup;
  const params = new ArrayBuffer(96), u = new Uint32Array(params), f = new Float32Array(params);
  u.set([r.count, world.kind === "granular" ? 2 : 3, 0, world.geometry.segments.length, r.side, r.side, 64, 0]);
  f.set([...r.minimum, r.radius, r.cellWidth], 8);
  f.set([...world.geometry.center, 0, 0], 12);
  const sand = world.kind === "granular", projectedSand = sand && !r.sandBarrier;
  const liquidSpacing = world.properties.spacing ?? 9e-3;
  const liquidShearRate = (world.properties.viscosity ?? 0) / (world.properties.density ?? 1e3) / (liquidSpacing * liquidSpacing);
  f.set([
    world.properties.restitution ?? 0,
    sand ? world.properties.friction ?? 0.9 : liquidShearRate,
    sand ? world.properties.wall_friction ?? 0.78 : liquidSpacing * 2.35,
    r.margin
  ], 16);
  device.queue.writeBuffer(r.uniform, 0, params);
  const cellAdmission = source.includes("&motion_dispatch_args[16]");
  const admittedParticles = /* @__PURE__ */ new Set(["motion_fill_static", "motion_clearance", "contact_residual", "primal_finish", "motion_fill_swept", "motion_find_toi", "motion_guard_end", "motion_clear_dirty", "motion_advance_particles"]);
  const pipelineFor = (name) => {
    const pipeline = pipelines[name];
    if (!pipeline) throw new Error(`Compiled contact pipeline ${name} is missing`);
    return pipeline;
  };
  const dispatch = (pass, name, count, solver = false) => {
    pass.setBindGroup(2, ["contact_star_reset", "contact_star_compact"].includes(name) ? starCompactGroup : name === "motion_export_precision" ? exportGroup : parallelDualControllers.has(name) ? parallelDualGroup : controllerEntries.has(name) ? controllerGroup : group);
    pass.setPipeline(pipelineFor(name));
    if (cellAdmission && (name === "motion_clear" || name === "motion_sort" || /^contact_(project|repair)_\d$/.test(name))) pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 64);
    else if (admittedParticles.has(name) || name.startsWith("dense_") || name.startsWith("primal_dual_global_") || ["primal_operator", "primal_update", "primal_conjugate"].includes(name)) pass.dispatchWorkgroupsIndirect(r.dispatchArgs, solver ? 12 : 0);
    else pass.dispatchWorkgroups(Math.ceil(count / 128));
  };
  const single = (pass, name) => {
    pass.setBindGroup(2, ["contact_star_reset", "contact_star_compact"].includes(name) ? starCompactGroup : parallelDualControllers.has(name) ? parallelDualGroup : controllerEntries.has(name) ? controllerGroup : group);
    pass.setPipeline(pipelineFor(name));
    pass.dispatchWorkgroups(1);
  };
  const policy = new ContactSchedulerPolicy(), timestamp = device.features?.has("timestamp-query") === true;
  const query = timestamp ? device.createQuerySet({ type: "timestamp", count: 128 }) : null, queryBuffer = timestamp ? device.createBuffer({ size: 1024, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }) : null, queryReadback = timestamp ? device.createBuffer({ size: 1024, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) : null;
  let queryIndex = 0, started = 0, selected = "parallel", moving = false, eventBudget = 4, fixedBudget = r.rotatingTrajectory ? 8 : null, liquidDispatch = r.rotatingTrajectory && !sand && r.count <= 1908 && pipelines.primal_cached_component ? "cached" : "auto", liquidSolve = "barrier";
  let stageQuery = null, stageBuffer = null, stageReadback = null;
  const stageLabels = [];
  const profileOpen = (encoder, label) => {
    const index = stageLabels.length * 2;
    if (index >= 640) throw new Error("Stage profiling exceeds its 64-event capacity");
    stageLabels.push(label);
    return encoder.beginComputePass({ label: `VKF contact ${label}`, timestampWrites: { querySet: stageQuery, beginningOfPassWriteIndex: index, endOfPassWriteIndex: index + 1 } });
  };
  return {
    resources: r,
    preparePaused(encoder) {
      const pass = encoder.beginComputePass({ label: "VKF frozen World contact neighbourhood" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      pass.setBindGroup(2, pausedGroup);
      pass.setPipeline(pipelines.paused_capture);
      pass.dispatchWorkgroups(Math.ceil(r.count / 128));
      single(pass, "motion_dispatch_prepare");
      dispatch(pass, "motion_clear", r.side * r.side);
      dispatch(pass, "motion_fill_static", r.count);
      dispatch(pass, "motion_sort", r.side * r.side);
      pass.end();
    },
    rotatePaused(encoder, { delta, capture }) {
      if (!pipelines.paused_capture) throw new Error("Compiled frozen-World pose kernels are missing");
      u[2] = 0;
      f[14] = delta;
      f[15] = 0;
      f.set([0, 0, 0, 0], 20);
      device.queue.writeBuffer(r.uniform, 0, params);
      const pass = encoder.beginComputePass({ label: "VKF frozen World pose, validated before commit" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      const run = (name, count) => {
        pass.setBindGroup(2, pausedGroup);
        pass.setPipeline(pipelines[name]);
        pass.dispatchWorkgroups(Math.ceil(count / 128));
      };
      if (capture) {
        run("paused_capture", r.count);
        single(pass, "motion_dispatch_prepare");
        dispatch(pass, "motion_clear", r.side * r.side);
        dispatch(pass, "motion_fill_static", r.count);
        dispatch(pass, "motion_sort", r.side * r.side);
      }
      run("paused_prepare", 1);
      run("paused_propose", r.count);
      run("paused_validate", r.count);
      run("paused_commit", r.count);
      run("paused_finish", 1);
      pass.end();
      started = performance.now();
      queryIndex = 0;
    },
    setStageProfiling(enabled) {
      if (started !== 0 || typeof enabled !== "boolean") throw new Error("Stage profiling is startup-only");
      if (!enabled) return;
      if (!timestamp) throw new Error("Stage profiling requires physical GPU timestamps");
      if (!stageQuery) {
        stageQuery = device.createQuerySet({ type: "timestamp", count: 640 });
        stageBuffer = device.createBuffer({ size: 5120, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
        stageReadback = device.createBuffer({ size: 5120, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      }
    },
    prepareForces(encoder) {
      r.forceIndirect = !!pipelines.motion_force_dispatch;
      if (!r.forceIndirect) return;
      const pass = encoder.beginComputePass({ label: "VKF force dispatch admission" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      single(pass, "motion_force_dispatch");
      pass.end();
    },
    prepareRepresentation(encoder) {
      r.hasRepresentationClock = !!pipelines.motion_representation_clock;
      if (!r.hasRepresentationClock) return;
      const pass = encoder.beginComputePass({ label: "VKF accepted representation interval" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      single(pass, "motion_representation_clock");
      pass.end();
    },
    synchronizeExternalStep(time) {
      if (!Number.isFinite(time) || time < 0) throw new RangeError("External contact clock must be finite and nonnegative");
      const value = new Float32Array([time]), one = new Uint32Array([1]), zero = new Uint32Array([0]);
      device.queue.writeBuffer(r.control, 2 * 4, value);
      device.queue.writeBuffer(r.control, 61 * 4, value);
      device.queue.writeBuffer(r.control, 63 * 4, value);
      device.queue.writeBuffer(r.control, 50 * 4, one);
      device.queue.writeBuffer(r.control, 18 * 4, zero);
    },
    setSchedulerMode: (mode) => policy.force(mode),
    setLiquidDispatchMode(mode) {
      if (!["auto", "global", "component", "cached", "parallel-dual"].includes(mode) || mode === "global" && !pipelines.primal_begin || mode === "component" && (r.count > 4096 || !pipelines.primal_component) || mode === "cached" && (r.count > 1908 || !pipelines.primal_cached_component) || mode === "parallel-dual" && !pipelines.primal_dual_global_begin) throw new Error("Liquid dispatch mode is outside the bounded component contract");
      liquidDispatch = mode;
    },
    setLiquidSolveMode(mode) {
      if (started !== 0 || !["barrier", "augmented", "affine", "projected", "twist", "adaptive", "dual", "mprgp", "accelerated", "blockpivot", "tiled", "star"].includes(mode) || mode !== "barrier" && (sand && mode !== "tiled" || r.count > (["augmented", "affine", "dual", "mprgp", "accelerated", "blockpivot"].includes(mode) ? 1908 : ["tiled", "star"].includes(mode) ? Number.MAX_SAFE_INTEGER : 4096) || !(["tiled", "star"].includes(mode) ? pipelines.primal_dual_seed && pipelines.contact_tiled_warm && pipelines.contact_tiled_save && pipelines[mode === "star" ? "contact_star_project_0" : "contact_tiled_project_0"] && pipelines.motion_velocity_trial_begin : mode === "blockpivot" ? pipelines.primal_dual_seed && pipelines.primal_blockpivot_component : mode === "accelerated" ? pipelines.primal_dual_seed && pipelines.primal_accelerated_component : mode === "mprgp" ? pipelines.primal_dual_seed && pipelines.primal_mprgp_component : mode === "dual" ? pipelines.primal_dual_component : mode === "affine" ? pipelines.al_affine_component : mode === "augmented" ? pipelines.al_component : ["twist", "adaptive"].includes(mode) ? pipelines.motion_twist_horizon && (mode !== "adaptive" || pipelines.primal_adaptive_limit) : pipelines.contact_project_component))) throw new Error("Contact solve is a startup-only bounded experiment requiring its compiled binding");
      liquidSolve = mode;
    },
    eventBudget: () => fixedBudget ?? eventBudget,
    setEventBudget(value) {
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 64)) throw new Error("Contact event budget must be 1\u201364 or null");
      fixedBudget = value;
    },
    beginFrame(encoder, { requestedDelta, windowDuration, timeLimit, paused }) {
      moving = Math.abs(requestedDelta) > 1e-7;
      selected = r.rotatingTrajectory ? "parallel" : policy.choose(moving);
      u[2] = boundaryOnly ? 2 : selected === "ledger" ? 1 : 0;
      u[7] = liquidSolve === "barrier" ? 0 : liquidSolve === "twist" ? 2 : liquidSolve === "affine" ? 3 : liquidSolve === "adaptive" ? 4 : ["dual", "mprgp", "accelerated", "blockpivot", "tiled", "star"].includes(liquidSolve) ? 6 : 1;
      queryIndex = 0;
      started = performance.now();
      f[14] = requestedDelta;
      f[15] = windowDuration;
      f.set([paused ? windowDuration : world.time_step, timeLimit, paused ? 0 : 1, sand ? world.properties.wall_friction ?? 0.78 : 0], 20);
      device.queue.writeBuffer(r.uniform, 0, params);
      encoder.clearBuffer(r.control, 48, 4);
      encoder.clearBuffer(r.control, 84, 32);
      encoder.clearBuffer(r.control, 116, 8);
      const pass = encoder.beginComputePass({ label: "VKF wheel input velocity" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      dispatch(pass, "motion_precision_reset", r.count);
      single(pass, "motion_precision_reset_end");
      single(pass, "motion_input_omega");
      pass.end();
    },
    advance(encoder, { events = 8 } = {}) {
      if (!Number.isInteger(events) || events < 1 || events > 8 || queryIndex > 126) throw new Error("Contact submission exceeds its bounded event/query budget");
      if (queryIndex === 0) stageLabels.length = 0;
      if (timestamp) {
        const stamp = encoder.beginComputePass({ timestampWrites: { querySet: query, beginningOfPassWriteIndex: queryIndex++ } });
        stamp.end();
      }
      const open = (label = "prepare") => {
        const next = stageQuery ? profileOpen(encoder, label) : encoder.beginComputePass({ label: "VKF preventive contact events" });
        next.setBindGroup(0, empty);
        next.setBindGroup(1, empty);
        next.setBindGroup(2, group);
        return next;
      };
      let pass = open();
      const changeStage = (label) => {
        if (stageQuery) {
          pass.end();
          pass = open(label);
        }
      };
      dispatch(pass, "motion_pause_velocity", r.count);
      single(pass, "motion_begin");
      for (let event = 0; event < events; event++) {
        if (pipelines.motion_velocity_trial_begin) {
          dispatch(pass, "motion_materialize_state", r.count);
          single(pass, "motion_velocity_trial_begin");
          dispatch(pass, "motion_velocity_trial_seed", r.count);
        }
        single(pass, "motion_reset_speed");
        dispatch(pass, "motion_measure_speed", r.count);
        single(pass, "motion_prepare");
        if (liquidSolve === "barrier" || liquidSolve === "tiled" && r.rotatingTrajectory) {
          single(pass, "motion_frame_begin");
          dispatch(pass, r.rotatingTrajectory ? "motion_enter_rotating_frame" : "motion_enter_frame", r.count);
        }
        single(pass, "motion_dispatch_prepare");
        single(pass, "motion_reset_speed");
        dispatch(pass, "motion_measure_speed", r.count);
        if (!boundaryOnly) {
          dispatch(pass, "motion_clear", r.side * r.side);
          dispatch(pass, "motion_fill_static", r.count);
          dispatch(pass, "motion_sort", r.side * r.side);
        }
        single(pass, "motion_clearance_begin");
        dispatch(pass, "motion_clearance", r.count);
        single(pass, "motion_clearance_end");
        if (liquidSolve === "twist" || liquidSolve === "adaptive") {
          single(pass, "motion_twist_begin");
          dispatch(pass, "motion_twist_horizon", r.count);
          single(pass, "motion_twist_validate");
        }
        if (["affine", "dual", "mprgp", "accelerated", "blockpivot"].includes(liquidSolve)) single(pass, "motion_twist_begin");
        dispatch(pass, "motion_materialize_state", r.count);
        if (boundaryOnly) {
          changeStage("boundary");
          dispatch(pass, "motion_solve_boundaries", r.count);
          dispatch(pass, "motion_solve_boundaries", r.count);
        } else {
          changeStage("graph");
          single(pass, "dense_begin");
          dispatch(pass, "dense_build", r.count);
          dispatch(pass, "dense_links", r.count);
          changeStage("proposal");
          if (liquidSolve === "tiled" || liquidSolve === "star") {
            dispatch(pass, "primal_dual_seed", r.count);
            dispatch(pass, "contact_tiled_warm", r.count);
            if (liquidSolve === "star") {
              single(pass, "contact_star_reset");
              dispatch(pass, "contact_star_compact", r.side * r.side);
            }
            if (liquidSolve === "star" && r.starNonlinearRim) {
              dispatch(pass, "contact_star_rim_seed", r.count);
              dispatch(pass, "contact_star_rim_project", r.count);
            }
            const columns = Math.ceil(Math.ceil(r.side / 8) / 3);
            for (let sweep = 0; sweep < (liquidSolve === "star" ? r.starSweeps ?? 1 : 1); sweep++) {
              for (let colour = 0; colour < 9; colour++) {
                pass.setBindGroup(2, liquidSolve === "star" ? starProjectGroup : group);
                pass.setPipeline(pipelines[`contact_${liquidSolve === "star" ? "star" : "tiled"}_project_${colour}`]);
                if (liquidSolve === "star") pass.dispatchWorkgroupsIndirect(starArgs, colour * 12);
                else pass.dispatchWorkgroups(columns * columns);
              }
              if (liquidSolve === "star" && r.starNonlinearRim) dispatch(pass, "contact_star_rim_project", r.count);
            }
            dispatch(pass, "contact_tiled_save", r.count);
          } else if (liquidSolve === "projected") {
            pass.setBindGroup(2, group);
            pass.setPipeline(pipelines.contact_project_component);
            pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 24);
          } else if (liquidSolve === "blockpivot" || liquidSolve === "accelerated" || liquidSolve === "mprgp") {
            dispatch(pass, "primal_dual_seed", r.count);
            if (pipelines.primal_dual_sort_active) single(pass, "primal_dual_sort_active");
            pass.setBindGroup(2, group);
            pass.setPipeline(pipelines[liquidSolve === "blockpivot" ? "primal_blockpivot_component" : liquidSolve === "accelerated" ? "primal_accelerated_component" : "primal_mprgp_component"]);
            pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 24);
          } else if (liquidSolve === "dual") {
            if (pipelines.primal_dual_seed) dispatch(pass, "primal_dual_seed", r.count);
            if (pipelines.primal_dual_sort_active) single(pass, "primal_dual_sort_active");
            if (liquidDispatch === "parallel-dual") {
              for (let outer = 0; outer < 3; outer++) {
                single(pass, "primal_dual_global_begin");
                dispatch(pass, "primal_dual_global_solution", r.count);
                dispatch(pass, "primal_dual_global_start", r.count);
                for (let cg = 0; cg < 64; cg++) {
                  dispatch(pass, "primal_dual_global_direction", r.count, true);
                  dispatch(pass, "primal_dual_global_operator", r.count, true);
                  single(pass, "primal_dual_global_alpha");
                  dispatch(pass, "primal_dual_global_bound", r.count, true);
                  dispatch(pass, "primal_dual_global_update", r.count, true);
                  single(pass, "primal_dual_global_beta");
                  dispatch(pass, "primal_dual_global_conjugate", r.count, true);
                }
                dispatch(pass, "primal_dual_global_solution", r.count);
                dispatch(pass, "primal_dual_global_refine", r.count);
              }
              dispatch(pass, "primal_dual_global_warm_end", r.count);
            } else {
              pass.setBindGroup(2, group);
              pass.setPipeline(pipelines.primal_dual_compact_component ?? pipelines.primal_dual_component);
              pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 24);
            }
          } else if (liquidSolve === "augmented" || liquidSolve === "affine") {
            pass.setBindGroup(2, group);
            pass.setPipeline(pipelines[liquidSolve === "affine" ? "al_affine_component" : "al_component"]);
            pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 24);
          } else if ((!sand && r.count <= 4096 || r.sandBarrier && r.count <= 16384) && liquidDispatch !== "global" && (liquidDispatch === "cached" ? pipelines.primal_cached_component : pipelines.primal_component)) {
            pass.setBindGroup(2, group);
            pass.setPipeline(liquidDispatch === "cached" ? pipelines.primal_cached_component : pipelines.primal_component);
            pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 24);
          } else if (!projectedSand) {
            single(pass, "primal_begin");
            dispatch(pass, "primal_initialize", r.count);
            if (liquidSolve === "adaptive") dispatch(pass, "primal_adaptive_limit", r.count);
            for (let outer = 0; outer < 3; outer++) {
              for (let newton = 0; newton < (r.count <= 4096 ? 2 : 4); newton++) {
                dispatch(pass, "primal_weights", r.count);
                dispatch(pass, "primal_gradient", r.count);
                single(pass, "primal_cg_begin");
                for (let cg = 0; cg < (r.count <= 4096 ? 8 : 12); cg++) {
                  dispatch(pass, "primal_operator", r.count);
                  single(pass, "primal_alpha");
                  dispatch(pass, "primal_update", r.count);
                  single(pass, "primal_beta");
                  dispatch(pass, "primal_conjugate", r.count);
                }
                single(pass, "primal_line_begin");
                dispatch(pass, "primal_line_bound", r.count);
                for (let retry = 0; retry < 4; retry++) {
                  single(pass, "primal_trial_begin");
                  dispatch(pass, "primal_trial", r.count);
                  dispatch(pass, "primal_trial_validate", r.count);
                  dispatch(pass, "primal_energy", r.count);
                  single(pass, "primal_energy_validate");
                  if (retry < 3) single(pass, "primal_trial_reduce");
                }
                dispatch(pass, "primal_line_apply", r.count);
              }
              single(pass, "primal_cool");
            }
          } else for (let iteration = 0; iteration < 8; iteration++) for (let color = 0; color < 9; color++) dispatch(pass, `contact_project_${color}`, r.side * r.side);
          if (projectedSand) for (let iteration = 0; iteration < 16; iteration++) for (let color = 0; color < 9; color++) dispatch(pass, `contact_repair_${color}`, r.side * r.side);
          if (!projectedSand && !["projected", "tiled", "star"].includes(liquidSolve)) dispatch(pass, "primal_finish", r.count);
          dispatch(pass, "contact_residual", r.count);
        }
        if (!r.rotatingTrajectory) {
          dispatch(pass, "motion_exit_frame", r.count);
          single(pass, "motion_exit_frame_end");
        }
        single(pass, "motion_reset_speed");
        dispatch(pass, "motion_measure_speed", r.count);
        if (pipelines.motion_bound_proposal_horizon) single(pass, "motion_bound_proposal_horizon");
        changeStage("swept");
        if (selected === "ledger") dispatch(pass, "motion_ledger_initialize", r.count);
        if (!boundaryOnly) {
          dispatch(pass, "motion_clear", r.side * r.side);
          dispatch(pass, "motion_fill_swept", r.count);
          dispatch(pass, "motion_sort", r.side * r.side);
        }
        dispatch(pass, "motion_find_toi", r.count);
        if (selected === "ledger") {
          single(pass, "motion_update_ledger");
          dispatch(pass, "motion_find_fallback", r.count);
        }
        changeStage("admission");
        for (let guard = 0; guard < 4; guard++) {
          single(pass, "motion_prepare_guard");
          dispatch(pass, "motion_guard_end", r.count);
        }
        dispatch(pass, "motion_clear_dirty", r.count);
        single(pass, "motion_advance_control");
        dispatch(pass, "motion_advance_particles", r.count);
        if (selected === "ledger") {
          single(pass, "motion_consume_ledger");
        }
        single(pass, "motion_frame_end");
        if (pipelines.motion_velocity_trial_end) single(pass, "motion_velocity_trial_end");
        if (event + 1 < events) changeStage("prepare");
      }
      pass.end();
      if (timestamp) {
        const stamp = encoder.beginComputePass({ timestampWrites: { querySet: query, beginningOfPassWriteIndex: queryIndex++ } });
        stamp.end();
      }
    },
    finishFrame(encoder) {
      const pass = encoder.beginComputePass({ label: "VKF authoritative position low components" });
      pass.setBindGroup(0, empty);
      pass.setBindGroup(1, empty);
      dispatch(pass, "motion_export_precision", r.count);
      pass.end();
      encoder.copyBufferToBuffer(r.control, 0, r.readback, 0, 256);
      if (timestamp && queryIndex) {
        encoder.resolveQuerySet(query, 0, queryIndex, queryBuffer, 0);
        encoder.copyBufferToBuffer(queryBuffer, 0, queryReadback, 0, queryIndex * 8);
      }
      if (stageQuery && stageLabels.length) {
        encoder.resolveQuerySet(stageQuery, 0, stageLabels.length * 2, stageBuffer, 0);
        encoder.copyBufferToBuffer(stageBuffer, 0, stageReadback, 0, stageLabels.length * 16);
      }
    },
    async inspectStages() {
      if (!stageQuery || !stageLabels.length) return null;
      await stageReadback.mapAsync(GPUMapMode.READ);
      const q = new BigUint64Array(stageReadback.getMappedRange().slice(0));
      stageReadback.unmap();
      const stages = {};
      for (let i = 0; i < stageLabels.length; i++) stages[stageLabels[i]] = (stages[stageLabels[i]] ?? 0) + Number(q[i * 2 + 1] - q[i * 2]) / 1e6;
      return stages;
    },
    async inspect() {
      await r.readback.mapAsync(GPUMapMode.READ);
      const bytes = r.readback.getMappedRange().slice(0);
      r.readback.unmap();
      const f2 = new Float32Array(bytes), u2 = new Uint32Array(bytes);
      if (u2[6] || ![f2[0], f2[1], f2[2], f2[12]].every(Number.isFinite)) throw new Error(`Preventive contact state/broadphase failure ${u2[6]}; no unchecked motion tail was advanced.`);
      let gpuMs = null;
      if (timestamp && queryIndex) {
        await queryReadback.mapAsync(GPUMapMode.READ);
        const q = new BigUint64Array(queryReadback.getMappedRange().slice(0));
        queryReadback.unmap();
        gpuMs = 0;
        for (let i = 0; i < queryIndex; i += 2) gpuMs += Number(q[i + 1] - q[i]) / 1e6;
      }
      const receipt = { remainingTime: f2[0], angle: f2[1], time: f2[2], angularDelta: f2[12], peakWheelSurfaceSpeed: f2[32], scheduler: selected, gpuMs, completedMs: performance.now() - started, predictions: u2[21], heapEvents: u2[14], staleEvents: u2[23], heapRebuilds: u2[24], events: u2[25], guardDeferrals: u2[26], dirtyParticles: u2[27] / Math.max(1, u2[25] * r.count), fallbacks: u2[30] };
      if (receipt.events > 0) {
        const cost = (gpuMs ?? receipt.completedMs) / receipt.events;
        if (cost > 0) eventBudget = Math.max(4, Math.min(8, Math.floor(10 / cost)));
      }
      policy.observe({ ...receipt, mode: selected, moving });
      return receipt;
    },
    reset() {
      r.reset();
      policy.reset();
      eventBudget = 4;
    },
    destroy() {
      r.destroy();
      starCells?.destroy();
      starArgs?.destroy();
      query?.destroy();
      queryBuffer?.destroy();
      queryReadback?.destroy();
      stageQuery?.destroy();
      stageBuffer?.destroy();
      stageReadback?.destroy();
    }
  };
}

// runtime-wheel-44/vf-liquid-pressure-geometry-cache-wgsl.mjs
var LIQUID_PRESSURE_GEOMETRY_CACHE_NEIGHBORS = 64;
function liquidPressureGeometryCacheByteLength(particleCount) {
  if (!Number.isSafeInteger(particleCount) || particleCount < 0)
    throw new RangeError("Liquid cache particle count must be a nonnegative safe integer");
  const bytes = particleCount * (3 + LIQUID_PRESSURE_GEOMETRY_CACHE_NEIGHBORS) * 16;
  if (!Number.isSafeInteger(bytes)) throw new RangeError("Liquid cache exceeds safe byte indexing");
  return bytes;
}
var LIQUID_PRESSURE_GEOMETRY_CACHE_WGSL = (
  /* wgsl */
  `
const PRESSURE_GEOMETRY_CACHE_NEIGHBORS:u32=${LIQUID_PRESSURE_GEOMETRY_CACHE_NEIGHBORS}u;
@group(2) @binding(11) var<storage,read_write> pressure_geometry:array<vec4<u32>>;
fn pressure_geometry_slot(i:u32,k:u32)->u32{return k*params.counts.x+i;}
fn cache_pressure_geometry_body(index:u32){
 let position=particles[index].position;let inverse_density=1.0/params.material.x;let inverse_mass=1.0/params.fluid.w;
 var density=params.fluid.w*sample_kernel(vec2<f32>(0.0)).weight;var center_gradient=vec2<f32>(0.0);var norm_sum=0.0;var neighbor_count=0u;let center_cell=cell_coordinate(position);
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let cell=center_cell+vec2<i32>(x,y);if(!valid_cell(cell)){continue;}let bucket=cell_index(cell);let count=min(atomicLoad(&cell_counts[bucket]),params.counts.w);
  for(var slot=0u;slot<count;slot++){let other=atomicLoad(&cell_items[bucket*params.counts.w+slot]);if(other>=params.counts.x||other==index||!particle_occupies_cell(other,cell)){continue;}let kernel=sample_particle_kernel(position-particles[other].position,index,other);if(kernel.supported==0u){continue;}let gradient=params.fluid.w*inverse_density*kernel.gradient;
   // Keep the complete count. Dense neighborhoods fall back to the original
   // uncached Law rather than silently dropping a pair or writing past storage.
   if(neighbor_count<PRESSURE_GEOMETRY_CACHE_NEIGHBORS){
    pressure_geometry[pressure_geometry_slot(index,3u+neighbor_count)]=vec4<u32>(other,bitcast<vec2<u32>>(gradient),0u);
   }
   neighbor_count++;
   density+=params.fluid.w*kernel.weight;center_gradient+=gradient;norm_sum+=inverse_mass*dot(gradient,gradient);
  }
 }}
 let material_density=density;var boundary_gradient=vec2<f32>(0.0);
 if(valid_solid_cell(center_cell)){let bucket=solid_cell_index(center_cell);let count=boundary_cell_count(bucket);for(var slot=0u;slot<count;slot++){let other=boundary_cell_item(bucket,slot);if(other>=params.limits.z){continue;}let solid=boundary_particle(other);let kernel=sample_kernel(position-solid.xy);if(kernel.supported==0u){continue;}let gradient=solid.z*kernel.gradient;density+=params.material.x*solid.z*kernel.weight;center_gradient+=gradient;boundary_gradient+=gradient;}}
 let wheel=wheel_boundary_support(position);density+=params.material.x*wheel.density_factor;center_gradient+=wheel.gradient;boundary_gradient+=wheel.gradient;
 let offset=position-params.terrain.zw;let wall_velocity=params.terrain.y*vec2<f32>(-offset.y,offset.x);let wall_rate=dot(wheel.gradient,wall_velocity);let denominator=max(inverse_mass*dot(center_gradient,center_gradient)+norm_sum,1.0e-8);
 pressure_geometry[pressure_geometry_slot(index,0u)]=bitcast<vec4<u32>>(vec4<f32>(density,denominator,center_gradient));
 pressure_geometry[pressure_geometry_slot(index,1u)]=vec4<u32>(bitcast<vec2<u32>>(boundary_gradient),bitcast<u32>(wall_rate),neighbor_count);
 pressure_geometry[pressure_geometry_slot(index,2u)]=vec4<u32>(bitcast<u32>(material_density),0u,0u,0u);
 if(neighbor_count>PRESSURE_GEOMETRY_CACHE_NEIGHBORS){atomicAdd(&cell_counts[telemetry_base()+13u],1u);}
}
@compute @workgroup_size(128) fn cache_pressure_geometry(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x){cache_pressure_geometry_body(i);}}
@compute @workgroup_size(128) fn preventive_cache_pressure_geometry(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x&&motion_force_ready()){cache_pressure_geometry_body(i);}}
fn cached_pressure_sample(index:u32)->ConstraintSample{
 let boundary=pressure_geometry[pressure_geometry_slot(index,1u)];
 if(boundary.w>PRESSURE_GEOMETRY_CACHE_NEIGHBORS){return measure_constraint(index);}
 let fixed=bitcast<vec4<f32>>(pressure_geometry[pressure_geometry_slot(index,0u)]);let material=pressure_geometry[pressure_geometry_slot(index,2u)];var neighbor_velocity=0.0;
 for(var k=0u;k<boundary.w;k++){let row=pressure_geometry[pressure_geometry_slot(index,3u+k)];neighbor_velocity+=dot(bitcast<vec2<f32>>(row.yz),particles[row.x].velocity);}
 let rate=dot(fixed.zw,particles[index].velocity)-neighbor_velocity-bitcast<f32>(boundary.z);
 return ConstraintSample(fixed.x,bitcast<f32>(material.x),rate,fixed.y,boundary.w,fixed.zw);
}
fn cached_divergence_lambda_body(i:u32){let sample=cached_pressure_sample(i);let residual=max(0.0,sample.density_rate-params.material.y);particles[i].lambda=-residual/sample.denominator;particles[i].density=sample.material_density;particles[i].neighbor_count=sample.neighbor_count;}
fn cached_density_lambda_body(i:u32){let sample=cached_pressure_sample(i);let error=sample.density/params.material.x-1.0;let residual=max(0.0,error+params.fluid.x*sample.density_rate-params.material.z)/params.fluid.x;particles[i].lambda=-residual/sample.denominator;particles[i].scratch_velocity.x=particles[i].scratch_velocity.x+particles[i].lambda*params.force.z;particles[i].density=sample.material_density;particles[i].neighbor_count=sample.neighbor_count;}
fn cached_apply_pressure_body(i:u32){
 let own=particles[i].lambda;let inverse_mass=1.0/params.fluid.w;let boundary=pressure_geometry[pressure_geometry_slot(i,1u)];var correction=vec2<f32>(0.0);
 if(boundary.w>PRESSURE_GEOMETRY_CACHE_NEIGHBORS){apply_pressure_body(i);return;}
 for(var k=0u;k<boundary.w;k++){let row=pressure_geometry[pressure_geometry_slot(i,3u+k)];correction+=inverse_mass*(own+particles[row.x].lambda)*bitcast<vec2<f32>>(row.yz);}
 // Static and analytic boundary gradients share the same scalar own lambda.
 // Grouping them changes only f32 summation order, checked independently.
 correction+=inverse_mass*own*bitcast<vec2<f32>>(boundary.xy);
 // Same per-iteration displacement trust region as the uncached pressure Law.
 let change=correction*params.force.z;let trust_radius=params.fluid.y*0.25/params.fluid.x;
 particles[i].velocity+=change*min(1.0,trust_radius/max(length(change),1.0e-8));
}
@compute @workgroup_size(128) fn cached_divergence_lambda(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x){cached_divergence_lambda_body(i);}}
@compute @workgroup_size(128) fn cached_density_lambda(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x){cached_density_lambda_body(i);}}
@compute @workgroup_size(128) fn cached_apply_pressure(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x){cached_apply_pressure_body(i);}}
@compute @workgroup_size(128) fn preventive_cached_divergence_lambda(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x&&motion_force_ready()){cached_divergence_lambda_body(i);}}
@compute @workgroup_size(128) fn preventive_cached_density_lambda(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x&&motion_force_ready()){cached_density_lambda_body(i);}}
@compute @workgroup_size(128) fn preventive_cached_apply_pressure(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i<params.counts.x&&motion_force_ready()){cached_apply_pressure_body(i);}}
`
);

// runtime-wheel-44/vf-physics-dynamic-grid-gpu.mjs
var UINT32_BYTES = 4;
var nextPowerOfTwo = (value) => {
  let capacity = 1;
  while (capacity < value) capacity *= 2;
  return capacity;
};
function createDynamicParticleGridGpuPlan({
  particleCapacity,
  maximumParticlesPerCell,
  expectedParticlesPerCell = 1,
  targetBucketLoad = 0.5,
  minimumBucketCapacity = 16,
  telemetryAtomicCount = 0
} = {}) {
  for (const [name, value] of [
    ["particleCapacity", particleCapacity],
    ["maximumParticlesPerCell", maximumParticlesPerCell],
    ["minimumBucketCapacity", minimumBucketCapacity],
    ["telemetryAtomicCount", telemetryAtomicCount]
  ]) {
    if (!Number.isSafeInteger(value) || value < (name === "telemetryAtomicCount" ? 0 : 1)) {
      throw new RangeError(`Dynamic particle grid ${name} is invalid`);
    }
  }
  if (!Number.isFinite(expectedParticlesPerCell) || expectedParticlesPerCell <= 0) {
    throw new RangeError("Dynamic particle grid expectedParticlesPerCell must be positive");
  }
  if (!Number.isFinite(targetBucketLoad) || targetBucketLoad <= 0 || targetBucketLoad > 0.75) {
    throw new RangeError("Dynamic particle grid targetBucketLoad must be above zero through 0.75");
  }
  const requiredBuckets = Math.ceil(
    particleCapacity / expectedParticlesPerCell / targetBucketLoad
  );
  const bucketCapacity = nextPowerOfTwo(Math.max(minimumBucketCapacity, requiredBuckets));
  if (!Number.isSafeInteger(bucketCapacity) || bucketCapacity > 1073741824) {
    throw new RangeError("Dynamic particle grid bucket capacity exceeds u32 indexing");
  }
  const itemCapacity = bucketCapacity * maximumParticlesPerCell;
  const countAtomicCount = bucketCapacity + telemetryAtomicCount;
  if (!Number.isSafeInteger(itemCapacity) || !Number.isSafeInteger(countAtomicCount)) {
    throw new RangeError("Dynamic particle grid storage exceeds safe indexing");
  }
  const bytes = Object.freeze({
    countsAndTelemetry: countAtomicCount * UINT32_BYTES,
    items: itemCapacity * UINT32_BYTES
  });
  return Object.freeze({
    kind: "dynamic-particle-grid-gpu-plan:v1",
    particleCapacity,
    maximumParticlesPerCell,
    expectedParticlesPerCell,
    targetBucketLoad,
    bucketCapacity,
    bucketMask: bucketCapacity - 1,
    itemCapacity,
    countAtomicCount,
    telemetryAtomicCount,
    telemetryByteOffset: bucketCapacity * UINT32_BYTES,
    bytes,
    residentBytes: bytes.countsAndTelemetry + bytes.items,
    allocationBasis: "particle-capacity",
    worldExtentIndependent: true,
    coordinateIdentity: "exact-signed-i32",
    collisionPolicy: "hash-bucket+exact-coordinate-filter+overflow-receipt",
    routineReadbackBytes: 0
  });
}
function createDynamicParticleGridWgsl2D({
  originExpression,
  cellSizeExpression,
  particleExpression
} = {}) {
  for (const [name, value] of Object.entries({
    originExpression,
    cellSizeExpression,
    particleExpression
  })) {
    if (typeof value !== "string" || value.length === 0) {
      throw new TypeError(`Dynamic particle grid ${name} must be WGSL source`);
    }
  }
  return (
    /* wgsl */
    `
fn cell_coordinate(position: vec2<f32>) -> vec2<i32> {
  return vec2<i32>(floor((position - ${originExpression}) / ${cellSizeExpression}));
}

fn valid_cell(cell: vec2<i32>) -> bool {
  return true;
}

fn cell_index(cell: vec2<i32>) -> u32 {
  var hash = bitcast<u32>(cell.x) * 0x8da6b343u;
  hash = hash ^ (bitcast<u32>(cell.y) * 0xd8163841u);
  hash = hash ^ (hash >> 16u);
  hash = hash * 0x7feb352du;
  hash = hash ^ (hash >> 15u);
  return hash & (params.counts.y - 1u);
}

fn particle_occupies_cell(index: u32, cell: vec2<i32>) -> bool {
  return all(cell_coordinate(${particleExpression}) == cell);
}
`
  );
}
function createDynamicParticleGridAuditWgsl2D({
  particleExpression,
  occupiedBucketTelemetryOffset,
  activeCellTelemetryOffset
} = {}) {
  if (typeof particleExpression !== "string" || particleExpression.length === 0) {
    throw new TypeError("Dynamic particle grid audit particleExpression must be WGSL source");
  }
  for (const [name, value] of Object.entries({
    occupiedBucketTelemetryOffset,
    activeCellTelemetryOffset
  })) {
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`Dynamic particle grid audit ${name} is invalid`);
    }
  }
  return (
    /* wgsl */
    `
fn dynamic_grid_particle_coordinate(index: u32) -> vec2<i32> {
  return cell_coordinate(${particleExpression});
}

fn dynamic_grid_item_precedes(left: u32, right: u32) -> bool {
  let left_cell = dynamic_grid_particle_coordinate(left);
  let right_cell = dynamic_grid_particle_coordinate(right);
  if (left_cell.y != right_cell.y) { return left_cell.y < right_cell.y; }
  if (left_cell.x != right_cell.x) { return left_cell.x < right_cell.x; }
  return left < right;
}

fn audit_sorted_bucket(bucket: u32, count: u32) {
  if (count == 0u) { return; }
  atomicAdd(&cell_counts[telemetry_base() + ${occupiedBucketTelemetryOffset}u], 1u);
  let base = bucket * params.counts.w;
  var exact_cells = 1u;
  var previous_coordinate = dynamic_grid_particle_coordinate(
    atomicLoad(&cell_items[base]));
  for (var index = 0u; index < count; index = index + 1u) {
    let particle = atomicLoad(&cell_items[base + index]);
    if (particle >= params.counts.x) { continue; }
    let coordinate = dynamic_grid_particle_coordinate(particle);
    if (index > 0u && any(coordinate != previous_coordinate)) {
      exact_cells = exact_cells + 1u;
    }
    previous_coordinate = coordinate;
  }
  atomicAdd(&cell_counts[telemetry_base() + ${activeCellTelemetryOffset}u], exact_cells);
}
`
  );
}

// runtime-wheel-44/vf-liquid-contained-world-gpu.mjs
var PRIMARY_LIQUID = 0;
var DIFFUSE_SPRAY = 1;
var DIFFUSE_FOAM = 2;
var DIFFUSE_BUBBLE = 3;
var LIQUID_PARTICLE_WORLD_GPU_ABI = Object.freeze({
  primaryStrideBytes: 48,
  diffuseStrideBytes: 32,
  diffuseRenderStrideBytes: 16,
  parameterBytes: 144,
  surfaceVertexStrideBytes: 8,
  telemetryAtomicCount: 14,
  primaryFields: Object.freeze([
    "position",
    "velocity",
    "scratch_velocity",
    "lambda",
    "density",
    "foam",
    "neighbor_count",
    "surface_class",
    "volume"
  ]),
  diffuseRenderFields: Object.freeze(["position", "radius", "kind"])
});
var LIQUID_PARTICLE_WORLD_GPU_TELEMETRY = Object.freeze({
  atomicCount: LIQUID_PARTICLE_WORLD_GPU_ABI.telemetryAtomicCount,
  fields: Object.freeze({
    peakSpeedSquaredBits: 0,
    nonFiniteFlag: 1,
    peakCellOccupancy: 2,
    contactBudgetExhaustedReceipt: 3,
    occupiedBucketEvents: 4,
    activeCellEvents: 5,
    peakPredictedOrPostContactSpeedSquaredBits: 6,
    peakFastInverseDenominatorBits: 7,
    peakFastDensityErrorBits: 8,
    peakSweepSpeedSquaredBits: 9,
    peakPressureSpeedSquaredBits: 10,
    peakSweepAddedSpeedBits: 11,
    peakPreSweepSpeedSquaredBits: 12,
    pressureCacheFallbackEvents: 13
  })
});
var LIQUID_PARTICLE_KIND_RULES_GPU = Object.freeze({
  primaryLiquid: Object.freeze({
    id: PRIMARY_LIQUID,
    interactions: Object.freeze([
      "density-projection",
      "divergence-projection",
      "viscosity",
      "gravity",
      "unilateral-solid-contact"
    ])
  }),
  spray: Object.freeze({
    id: DIFFUSE_SPRAY,
    interactions: Object.freeze([
      "gravity",
      "liquid-occupancy-reentry",
      "unilateral-solid-contact",
      "finite-lifetime"
    ])
  }),
  foam: Object.freeze({
    id: DIFFUSE_FOAM,
    interactions: Object.freeze([
      "liquid-velocity-advection",
      "surface-band-classification",
      "unilateral-solid-contact",
      "finite-lifetime"
    ])
  }),
  bubble: Object.freeze({
    id: DIFFUSE_BUBBLE,
    interactions: Object.freeze([
      "liquid-velocity-drag",
      "buoyancy",
      "interior-classification",
      "finite-lifetime"
    ])
  })
});
var LIQUID_PARTICLE_WORLD_GPU_WGSL = (
  /* wgsl */
  `
struct Particle {
  position: vec2<f32>,
  velocity: vec2<f32>,
  scratch_velocity: vec2<f32>,
  lambda: f32,
  density: f32,
  foam: f32,
  neighbor_count: u32,
  surface_class: u32,
  volume: f32,
};

struct DiffuseParticle {
  position: vec2<f32>,
  velocity: vec2<f32>,
  radius: f32,
  age: f32,
  lifetime: f32,
  kind: u32,
};

struct Params {
  counts: vec4<u32>,
  limits: vec4<u32>,
  world: vec4<f32>,
  fluid: vec4<f32>,
  material: vec4<f32>,
  force: vec4<f32>,
  terrain: vec4<f32>,
  stone: vec4<f32>,
  motion: vec4<f32>,
};

struct ConstraintSample {
  density: f32,
  material_density: f32,
  density_rate: f32,
  denominator: f32,
  neighbor_count: u32,
  center_gradient: vec2<f32>,
};

struct KernelSample {
  weight: f32,
  gradient: vec2<f32>,
  supported: u32,
};

struct WheelBoundarySample {
  density_factor: f32,
  gradient: vec2<f32>,
};

struct ContactResult {
  position: vec2<f32>,
  velocity: vec2<f32>,
};

struct TerrainSample {
  signed_distance: f32,
  active_count: u32,
  closest: vec2<f32>,
  normal0: vec2<f32>,
  closest1: vec2<f32>,
  normal1: vec2<f32>,
};

struct SweepHit {
  fraction: f32,
  hit: u32,
  initial_overlap: u32,
  normal_count: u32,
  point: vec2<f32>,
  normal0: vec2<f32>,
  normal1: vec2<f32>,
};

@group(0) @binding(0) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(1) var<storage, read_write> cell_counts: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> cell_items: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> params: Params;
@group(0) @binding(4) var<storage, read_write> diffuse: array<DiffuseParticle>;
@group(0) @binding(5) var<storage, read_write> diffuse_active: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> diffuse_render: array<vec4<f32>>;
// One immutable, canonically-authored solid packet serves both exact contact
// and Akinci pressure support. Its prefix is also the renderer's polyline.
@group(0) @binding(7) var<storage, read> solid_data: array<vec4<u32>>;

const PI: f32 = 3.141592653589793;
const SPRAY: u32 = 1u;
const FOAM: u32 = 2u;
const BUBBLE: u32 = 3u;
const WHEEL_RADIUS: f32 = 0.50;
const WHEEL_BAR_HALF_WIDTH: f32 = 0.012;
const RIGID_SEGMENT_COUNT: u32 = 7u;

fn rotate_local(point: vec2<f32>, angle: f32) -> vec2<f32> {
  let c = cos(angle); let s = sin(angle);
  return vec2<f32>(c * point.x - s * point.y, s * point.x + c * point.y);
}

fn baffle(index: u32) -> vec4<f32> {
  if (index == 0u) { return vec4<f32>(0.500, 0.000, 0.350, 0.000); }
  if (index == 1u) { return vec4<f32>(0.000, 0.500, 0.000, 0.350); }
  if (index == 2u) { return vec4<f32>(-0.500, 0.000, -0.350, 0.000); }
  if (index == 3u) { return vec4<f32>(0.000, -0.500, 0.000, -0.350); }
  if (index == 4u) { return vec4<f32>(-0.220, 0.175, -0.075, 0.135); }
  if (index == 5u) { return vec4<f32>(0.075, -0.055, 0.215, -0.115); }
  return vec4<f32>(-0.105, -0.250, 0.020, -0.155);
}

fn surface_point(index: u32) -> vec2<f32> {
  let packed = solid_data[index >> 1u];
  if ((index & 1u) == 0u) {
    return vec2<f32>(bitcast<f32>(packed.x), bitcast<f32>(packed.y));
  }
  return vec2<f32>(bitcast<f32>(packed.z), bitcast<f32>(packed.w));
}

fn boundary_data_offset() -> u32 {
  // Two densely-packed vec2 surface vertices share each vec4 entry.
  return (params.limits.y + 2u) >> 1u;
}

fn boundary_particle(index: u32) -> vec3<f32> {
  let packed = solid_data[boundary_data_offset() + index];
  return vec3<f32>(bitcast<f32>(packed.x), bitcast<f32>(packed.y),
    bitcast<f32>(packed.z));
}

fn solid_word(address: u32) -> u32 {
  let packed = solid_data[address >> 2u];
  return packed[address & 3u];
}

fn boundary_grid_word_offset() -> u32 {
  return (boundary_data_offset() + params.limits.z) * 4u;
}

fn boundary_cell_count(bucket: u32) -> u32 {
  let stride = params.limits.w + 1u;
  return min(solid_word(boundary_grid_word_offset() + bucket * stride), params.limits.w);
}

fn boundary_cell_item(bucket: u32, slot: u32) -> u32 {
  let stride = params.limits.w + 1u;
  return solid_word(boundary_grid_word_offset() + bucket * stride + slot + 1u);
}

fn hash_u32(input: u32) -> u32 {
  var value = input;
  value = value ^ (value >> 16u);
  value = value * 0x7feb352du;
  value = value ^ (value >> 15u);
  value = value * 0x846ca68bu;
  return value ^ (value >> 16u);
}

fn random_unit(input: u32) -> f32 {
  return f32(hash_u32(input)) / 4294967296.0;
}

fn sample_kernel(displacement: vec2<f32>) -> KernelSample {
  let h = params.fluid.z;
  let distance_squared = dot(displacement, displacement);
  if (distance_squared >= h * h) {
    return KernelSample(0.0, vec2<f32>(0.0), 0u);
  }
  let distance = sqrt(max(distance_squared, 0.0));
  let q = distance / h;
  let one_minus_q = 1.0 - q;
  let weight = 7.0 / (PI * h * h) * one_minus_q * one_minus_q
    * one_minus_q * one_minus_q * (1.0 + 4.0 * q);
  var gradient = vec2<f32>(0.0);
  if (distance > 1.0e-7) {
    let derivative = -140.0 / (PI * h * h * h) * q
      * one_minus_q * one_minus_q * one_minus_q;
    gradient = displacement / distance * derivative;
  }
  return KernelSample(weight, gradient, 1u);
}

// A coincident parcel pair has finite density but a zero Wendland gradient.
// Its pressure constraint is singular: no pressure impulse can separate it.
// Evaluate very close pairs at a small, deterministic separation instead.
// Reversing the particle IDs reverses the direction, preserving pair impulse.
fn sample_particle_kernel(displacement: vec2<f32>, index: u32,
  other: u32) -> KernelSample {
  let minimum = params.fluid.y * 0.25;
  let distance = length(displacement);
  if (distance >= minimum) { return sample_kernel(displacement); }
  // Density must use the actual separation: replacing its kernel weight by
  // the regularized distance hides compression from the pressure constraint.
  // Only the singular gradient needs a nonzero, reciprocal pair direction.
  let actual_weight = sample_kernel(displacement).weight;
  if (distance > 1.0e-7) {
    let regularized = sample_kernel(displacement * (minimum / distance));
    return KernelSample(actual_weight, regularized.gradient, 1u);
  }
  let low = min(index, other);
  let high = max(index, other);
  let first = hash_u32((low * 0x9e3779b9u) ^ (high * 0x85ebca6bu));
  let second = hash_u32(first ^ 0xc2b2ae35u);
  let candidate = vec2<f32>(f32(first) / 2147483648.0 - 1.0,
    f32(second) / 2147483648.0 - 1.0);
  let direction = candidate / max(length(candidate), 1.0e-6);
  let regularized = sample_kernel(select(-direction, direction, index < other) * minimum);
  return KernelSample(actual_weight, regularized.gradient, 1u);
}


fn wheel_boundary_support(position: vec2<f32>) -> WheelBoundarySample {
  var density_factor = 0.0;
  var gradient = vec2<f32>(0.0);
  let center = params.terrain.zw;
  let angle = params.terrain.x;
  let h = params.fluid.z;
  // Matches the calibrated volume of the canonical 2D Akinci boundary. The
  // samples are evaluated only near the analytic wheel, so the drum becomes a
  // pressure boundary without changing the liquid particle rules.
  let boundary_volume = 0.000112;
  let sample_spacing = 0.009;

  let radial = position - center;
  let radial_length = length(radial);
  if (radial_length > WHEEL_RADIUS - h - WHEEL_BAR_HALF_WIDTH) {
    let theta = atan2(radial.y, radial.x);
    for (var along = -3; along <= 3; along = along + 1) {
      let sample_theta = theta + f32(along) * sample_spacing / WHEEL_RADIUS;
      let outward = vec2<f32>(cos(sample_theta), sin(sample_theta));
      for (var layer = 0; layer <= 2; layer = layer + 1) {
        let solid = center + outward
          * (WHEEL_RADIUS + f32(layer) * sample_spacing);
        let kernel = sample_kernel(position - solid);
        density_factor = density_factor + boundary_volume * kernel.weight;
        gradient = gradient + boundary_volume * kernel.gradient;
      }
    }
  }

  for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
    let local = baffle(segment);
    let a = center + rotate_local(local.xy, angle);
    let b = center + rotate_local(local.zw, angle);
    let edge = b - a;
    let edge_length = max(length(edge), 1.0e-8);
    let tangent = edge / edge_length;
    let raw_along = dot(position - a, tangent);
    let closest_along = clamp(raw_along, 0.0, edge_length);
    let closest = a + tangent * closest_along;
    if (length(position - closest) < h + WHEEL_BAR_HALF_WIDTH) {
      let normal = vec2<f32>(-tangent.y, tangent.x);
      let snapped_along = round(closest_along / sample_spacing) * sample_spacing;
      for (var offset = -3; offset <= 3; offset = offset + 1) {
        let sample_along = snapped_along + f32(offset) * sample_spacing;
        if (sample_along < 0.0 || sample_along > edge_length) { continue; }
        let center_sample = a + tangent * sample_along;
        for (var layer = -1; layer <= 1; layer = layer + 1) {
          let solid = center_sample + normal
            * (f32(layer) * WHEEL_BAR_HALF_WIDTH);
          let kernel = sample_kernel(position - solid);
          density_factor = density_factor + boundary_volume * kernel.weight;
          gradient = gradient + boundary_volume * kernel.gradient;
        }
      }
    }
  }
  return WheelBoundarySample(density_factor, gradient);
}

fn telemetry_base() -> u32 {
  return params.counts.y * params.counts.z;
}

fn finite_scalar(value: f32) -> bool {
  // Comparisons reject NaN; the upper bound rejects both infinities while
  // remaining exactly representable as the largest finite binary32 value.
  return abs(value) <= 3.4028234663852886e+38;
}

fn flag_nonfinite() {
  atomicOr(&cell_counts[telemetry_base() + 1u], 128u);
}

fn flag_nonfinite_reason(reason: u32) {
  atomicOr(&cell_counts[telemetry_base() + 1u], reason);
}

fn flag_contact_budget_exhausted(receipt: u32, reason: u32) {
  // Contact iteration exhaustion is a failed physics receipt, never silent
  // time loss. High bit identifies diffuse state, bits 28..30 the reason,
  // and low 28 bits the source index + 1.
  atomicMax(&cell_counts[telemetry_base() + 3u], receipt | (reason << 28u));
}

fn record_motion_telemetry(position: vec2<f32>, velocity: vec2<f32>) {
  let speed_squared = dot(velocity, velocity);
  if (!finite_scalar(position.x) || !finite_scalar(position.y)
      || !finite_scalar(velocity.x) || !finite_scalar(velocity.y)
      || !finite_scalar(speed_squared) || speed_squared < 0.0) {
    flag_nonfinite_reason(1u);
    return;
  }
  // IEEE-754 bit patterns are monotonically ordered for nonnegative f32, so
  // integer atomicMax is an exact, lock-free max reduction for speed squared.
  atomicMax(&cell_counts[telemetry_base()], bitcast<u32>(speed_squared));
}

fn record_primary_telemetry(index: u32) {
  let particle = particles[index];
  record_motion_telemetry(particle.position, particle.velocity);
  if (!finite_scalar(particle.scratch_velocity.x)
      || !finite_scalar(particle.scratch_velocity.y)) { flag_nonfinite_reason(2u); }
  if (!finite_scalar(particle.lambda)) { flag_nonfinite_reason(4u); }
  if (!finite_scalar(particle.density)) { flag_nonfinite_reason(8u); }
  if (!finite_scalar(particle.foam)) { flag_nonfinite_reason(16u); }
  if (!finite_scalar(particle.volume) || particle.volume <= 0.0) {
    flag_nonfinite_reason(32u);
  }
}

fn record_diffuse_finiteness(marker: DiffuseParticle) {
  if (!finite_scalar(marker.position.x) || !finite_scalar(marker.position.y)
      || !finite_scalar(marker.velocity.x) || !finite_scalar(marker.velocity.y)
      || !finite_scalar(marker.radius) || !finite_scalar(marker.age)
      || !finite_scalar(marker.lifetime)) {
    flag_nonfinite_reason(64u);
  }
}

const TRANSPORT_F32_EPSILON: f32 = 0.0000019073486328125;
const MAX_TRANSPORT_CONTACTS: u32 = 8u;

fn transport_scale(start_point: vec2<f32>, end_point: vec2<f32>, radius: f32) -> f32 {
  return max(1.1754943508222875e-38, max(radius,
    max(max(abs(start_point.x), abs(start_point.y)),
      max(abs(end_point.x), abs(end_point.y)))));
}

fn surface_segment_normal(segment: u32) -> vec2<f32> {
  let edge = surface_point(segment + 1u) - surface_point(segment);
  let edge_length = max(length(edge), 1.1754943508222875e-38);
  return vec2<f32>(-edge.y, edge.x) / edge_length;
}

fn surface_vertex_fallback_normal(vertex: u32) -> vec2<f32> {
  let segment_count = params.limits.y;
  var summed = vec2<f32>(0.0);
  if (vertex > 0u) { summed = summed + surface_segment_normal(vertex - 1u); }
  if (vertex < segment_count) { summed = summed + surface_segment_normal(vertex); }
  let summed_length = length(summed);
  if (summed_length > TRANSPORT_F32_EPSILON) { return summed / summed_length; }
  var fallback_segment = 0u;
  if (vertex > 0u) { fallback_segment = vertex - 1u; }
  return surface_segment_normal(fallback_segment);
}

// Exact finite-capsule sample. Segment bodies own strict interiors and each
// Transport vertex owns one circular endcap; the two open ends are not
// extrapolated into infinite terrain half-planes.
fn sample_terrain(point: vec2<f32>) -> TerrainSample {
  if (params.limits.y == 0u) {
    return TerrainSample(1.0e6, 0u, point + vec2<f32>(0.0, -1.0e6),
      vec2<f32>(0.0, 1.0), point, vec2<f32>(0.0, 1.0));
  }
  let segment_count = params.limits.y;
  let uniform_step = params.stone.y;
  let raw_segment = floor((point.x - params.stone.x) / uniform_step);
  let local_segment = u32(clamp(raw_segment, 0.0, f32(segment_count - 1u)));
  let local_a = surface_point(local_segment);
  let local_b = surface_point(local_segment + 1u);
  let local_edge = local_b - local_a;
  let local_denominator = max(dot(local_edge, local_edge),
    1.1754943508222875e-38);
  let local_projection = clamp(dot(point - local_a, local_edge)
    / local_denominator, 0.0, 1.0);
  let upper_closest = local_a + local_edge * local_projection;
  let upper_squared = dot(point - upper_closest, point - upper_closest);
  let span_float = clamp(ceil(sqrt(max(upper_squared, 0.0)) / uniform_step) + 2.0,
    0.0, f32(segment_count));
  let span = u32(span_float);
  let first_segment = select(0u, local_segment - span, local_segment > span);
  let last_segment = min(segment_count - 1u, local_segment + span);
  let scale = max(transport_scale(point, point, uniform_step),
    max(abs(surface_point(first_segment).y), abs(surface_point(last_segment + 1u).y)));
  let spatial_tolerance = TRANSPORT_F32_EPSILON * scale;
  let squared_tolerance = TRANSPORT_F32_EPSILON * scale * scale;
  var minimum_squared = 3.4028234663852886e+38;
  var closest = upper_closest;
  var normal0 = surface_segment_normal(local_segment);
  var closest1 = closest;
  var normal1 = normal0;
  var active_count = 0u;

  // Feature order matches the canonical packet: vertex i, then segment i.
  for (var segment = first_segment; segment <= last_segment; segment = segment + 1u) {
    let vertex = surface_point(segment);
    let vertex_delta = point - vertex;
    let vertex_squared = dot(vertex_delta, vertex_delta);
    let vertex_distance = sqrt(max(vertex_squared, 0.0));
    var vertex_normal = surface_vertex_fallback_normal(segment);
    if (vertex_distance > spatial_tolerance) {
      vertex_normal = vertex_delta / vertex_distance;
    }
    if (vertex_squared < minimum_squared - squared_tolerance) {
      minimum_squared = vertex_squared; closest = vertex; normal0 = vertex_normal;
      closest1 = vertex; normal1 = vertex_normal; active_count = 1u;
    } else if (abs(vertex_squared - minimum_squared) <= squared_tolerance
        && active_count < 2u && dot(vertex_normal - normal0, vertex_normal - normal0)
          > TRANSPORT_F32_EPSILON * TRANSPORT_F32_EPSILON) {
      closest1 = vertex; normal1 = vertex_normal; active_count = 2u;
    }

    let a = vertex;
    let b = surface_point(segment + 1u);
    let edge = b - a;
    let edge_length = max(length(edge), 1.1754943508222875e-38);
    let tangent = edge / edge_length;
    let along = dot(point - a, tangent);
    if (along > spatial_tolerance && along < edge_length - spatial_tolerance) {
      let body_closest = a + tangent * along;
      let body_delta = point - body_closest;
      let body_squared = dot(body_delta, body_delta);
      let body_distance = sqrt(max(body_squared, 0.0));
      var body_normal = vec2<f32>(-tangent.y, tangent.x);
      if (body_distance > spatial_tolerance) { body_normal = body_delta / body_distance; }
      if (body_squared < minimum_squared - squared_tolerance) {
        minimum_squared = body_squared; closest = body_closest; normal0 = body_normal;
        closest1 = body_closest; normal1 = body_normal; active_count = 1u;
      } else if (abs(body_squared - minimum_squared) <= squared_tolerance
          && active_count < 2u && dot(body_normal - normal0, body_normal - normal0)
            > TRANSPORT_F32_EPSILON * TRANSPORT_F32_EPSILON) {
        closest1 = body_closest; normal1 = body_normal; active_count = 2u;
      }
    }
  }
  let final_vertex = surface_point(last_segment + 1u);
  let final_delta = point - final_vertex;
  let final_squared = dot(final_delta, final_delta);
  let final_distance = sqrt(max(final_squared, 0.0));
  var final_normal = surface_vertex_fallback_normal(last_segment + 1u);
  if (final_distance > spatial_tolerance) { final_normal = final_delta / final_distance; }
  if (final_squared < minimum_squared - squared_tolerance) {
    minimum_squared = final_squared; closest = final_vertex; normal0 = final_normal;
    closest1 = final_vertex; normal1 = final_normal; active_count = 1u;
  } else if (abs(final_squared - minimum_squared) <= squared_tolerance
      && active_count < 2u && dot(final_normal - normal0, final_normal - normal0)
        > TRANSPORT_F32_EPSILON * TRANSPORT_F32_EPSILON) {
    closest1 = final_vertex; normal1 = final_normal; active_count = 2u;
  }
  return TerrainSample(sqrt(max(minimum_squared, 0.0)), active_count,
    closest, normal0, closest1, normal1);
}

fn overlap_correction(point: vec2<f32>, sample: TerrainSample,
  radius: f32, tolerance: f32) -> vec2<f32> {
  let depth0 = max(0.0, radius - length(point - sample.closest));
  let candidate0 = sample.normal0 * depth0;
  if (sample.active_count < 2u) { return candidate0; }
  let depth1 = max(0.0, radius - length(point - sample.closest1));
  let candidate1 = sample.normal1 * depth1;
  let candidate0_feasible = dot(candidate0, sample.normal1) >= depth1 - tolerance;
  let candidate1_feasible = dot(candidate1, sample.normal0) >= depth0 - tolerance;
  var correction = vec2<f32>(0.0);
  var error = 3.4028234663852886e+38;
  if (candidate0_feasible) { correction = candidate0; error = dot(candidate0, candidate0); }
  if (candidate1_feasible && dot(candidate1, candidate1) < error) {
    correction = candidate1; error = dot(candidate1, candidate1);
  }
  let determinant = sample.normal0.x * sample.normal1.y
    - sample.normal0.y * sample.normal1.x;
  if (abs(determinant) > TRANSPORT_F32_EPSILON) {
    let intersection = vec2<f32>(
      (depth0 * sample.normal1.y - sample.normal0.y * depth1) / determinant,
      (sample.normal0.x * depth1 - depth0 * sample.normal1.x) / determinant);
    let intersection_feasible = dot(intersection, sample.normal0) >= depth0 - tolerance
      && dot(intersection, sample.normal1) >= depth1 - tolerance;
    if (intersection_feasible && dot(intersection, intersection) < error) {
      correction = intersection; error = dot(intersection, intersection);
    }
  }
  return select(candidate0, correction, error < 3.4028234663852886e+38);
}

fn merge_sweep_candidate(best_input: SweepHit, raw_fraction: f32,
  origin: vec2<f32>, displacement: vec2<f32>, outward_normal: vec2<f32>,
  fraction_tolerance: f32, direction_tolerance: f32) -> SweepHit {
  if (raw_fraction < -fraction_tolerance || raw_fraction > 1.0 + fraction_tolerance
      || dot(displacement, outward_normal) >= -direction_tolerance) {
    return best_input;
  }
  let fraction = clamp(raw_fraction, 0.0, 1.0);
  if (best_input.hit == 0u || fraction < best_input.fraction - fraction_tolerance) {
    return SweepHit(fraction, 1u, 0u, 1u, origin + displacement * fraction,
      outward_normal, outward_normal);
  }
  var best = best_input;
  if (abs(fraction - best.fraction) <= fraction_tolerance
      && best.normal_count < 2u
      && dot(outward_normal - best.normal0, outward_normal - best.normal0)
        > TRANSPORT_F32_EPSILON * TRANSPORT_F32_EPSILON) {
    best.normal1 = outward_normal; best.normal_count = 2u;
    if (fraction < best.fraction) {
      best.fraction = fraction; best.point = origin + displacement * fraction;
    }
  }
  return best;
}

fn sweep_terrain_disk(origin: vec2<f32>, velocity: vec2<f32>,
  dt: f32, radius: f32, start_is_exterior: u32) -> SweepHit {
  let displacement = velocity * dt;
  let destination = origin + displacement;
  let travel = length(displacement);
  let scale = transport_scale(origin, destination, radius);
  let spatial_tolerance = TRANSPORT_F32_EPSILON * scale;
  let direction_tolerance = spatial_tolerance + TRANSPORT_F32_EPSILON * travel;
  let fraction_tolerance = TRANSPORT_F32_EPSILON
    * max(1.0, scale / max(travel, spatial_tolerance));
  if (start_is_exterior == 0u) {
    let initial = sample_terrain(origin);
    if (initial.signed_distance < radius - spatial_tolerance) {
      let correction = overlap_correction(origin, initial, radius, spatial_tolerance);
      return SweepHit(0.0, 1u, 1u, initial.active_count, origin + correction,
        initial.normal0, initial.normal1);
    }
  }
  var best = SweepHit(1.0, 0u, 0u, 0u, destination,
    vec2<f32>(0.0), vec2<f32>(0.0));
  if (travel <= spatial_tolerance) { return best; }

  let segment_count = params.limits.y;
  let minimum_x = params.stone.x;
  let maximum_x = surface_point(segment_count).x;
  let uniform_step = params.stone.y;
  let uniform_error = params.stone.w + spatial_tolerance;
  let low_x = min(origin.x, destination.x) - radius - spatial_tolerance;
  let high_x = max(origin.x, destination.x) + radius + spatial_tolerance;
  if (high_x < minimum_x - spatial_tolerance
      || low_x > maximum_x + spatial_tolerance) { return best; }
  let raw_first = i32(ceil((low_x - uniform_error - minimum_x) / uniform_step)) - 1;
  let raw_last = i32(floor((high_x + uniform_error - minimum_x) / uniform_step));
  let first_segment = u32(clamp(raw_first, 0, i32(segment_count) - 1));
  let last_segment = u32(clamp(raw_last, 0, i32(segment_count) - 1));
  if (last_segment < first_segment) { return best; }

  // Analytic line-body TOI for both sides of every bounded candidate segment.
  for (var segment = first_segment; segment <= last_segment; segment = segment + 1u) {
    let a = surface_point(segment);
    let b = surface_point(segment + 1u);
    let edge = b - a;
    let edge_length = max(length(edge), 1.1754943508222875e-38);
    let tangent = edge / edge_length;
    let oriented_normal = vec2<f32>(-tangent.y, tangent.x);
    let normal_start = dot(origin - a, oriented_normal);
    let normal_travel = dot(displacement, oriented_normal);
    if (abs(normal_travel) > direction_tolerance) {
      for (var side_index = 0u; side_index < 2u; side_index = side_index + 1u) {
        let side = select(-1.0, 1.0, side_index == 1u);
        let fraction = (side * radius - normal_start) / normal_travel;
        let point = origin + displacement * fraction;
        let along = dot(point - a, tangent);
        if (along > spatial_tolerance && along < edge_length - spatial_tolerance) {
          best = merge_sweep_candidate(best, fraction, origin, displacement,
            oriented_normal * side, fraction_tolerance, direction_tolerance);
        }
      }
    }
  }

  // Analytic circle TOI for every vertex, including both finite open endcaps.
  let quadratic_a = dot(displacement, displacement);
  for (var vertex_index = first_segment; vertex_index <= last_segment + 1u;
    vertex_index = vertex_index + 1u) {
    let vertex = surface_point(vertex_index);
    let relative = origin - vertex;
    let quadratic_b = dot(relative, displacement);
    let quadratic_c = dot(relative, relative) - radius * radius;
    var discriminant = quadratic_b * quadratic_b - quadratic_a * quadratic_c;
    let discriminant_tolerance = TRANSPORT_F32_EPSILON
      * (abs(quadratic_b * quadratic_b) + abs(quadratic_a * quadratic_c));
    if (quadratic_a > 0.0 && discriminant >= -discriminant_tolerance) {
      discriminant = max(0.0, discriminant);
      let root = sqrt(discriminant);
      let signed_root = select(root, -root, quadratic_b < 0.0);
      let q = -quadratic_b - signed_root;
      let q_tolerance = TRANSPORT_F32_EPSILON * (abs(quadratic_a)
        + abs(quadratic_b) + abs(quadratic_c) + root);
      var root0 = -quadratic_b / quadratic_a;
      var root1 = root0;
      if (abs(q) > q_tolerance) { root0 = q / quadratic_a; root1 = quadratic_c / q; }
      for (var root_index = 0u; root_index < 2u; root_index = root_index + 1u) {
        let fraction = select(root0, root1, root_index == 1u);
        let point = origin + displacement * fraction;
        let radial = point - vertex;
        let radial_length = length(radial);
        let outward_normal = select(surface_vertex_fallback_normal(vertex_index),
          radial / max(radial_length, 1.1754943508222875e-38),
          radial_length > spatial_tolerance);
        best = merge_sweep_candidate(best, fraction, origin, displacement,
          outward_normal, fraction_tolerance, direction_tolerance);
      }
    }
  }
  return best;
}

fn project_contact_cone(value: vec2<f32>, hit: SweepHit,
  tolerance: f32) -> vec2<f32> {
  if (hit.normal_count == 0u) { return value; }
  let inward0 = dot(value, hit.normal0);
  if (hit.normal_count == 1u) {
    return select(value - inward0 * hit.normal0, value, inward0 >= -tolerance);
  }
  let inward1 = dot(value, hit.normal1);
  if (inward0 >= -tolerance && inward1 >= -tolerance) { return value; }
  var result = vec2<f32>(0.0);
  var error = dot(value, value);
  let candidate0 = value - inward0 * hit.normal0;
  if (dot(candidate0, hit.normal1) >= -tolerance) {
    result = candidate0; error = dot(candidate0 - value, candidate0 - value);
  }
  let candidate1 = value - inward1 * hit.normal1;
  let candidate1_error = dot(candidate1 - value, candidate1 - value);
  if (dot(candidate1, hit.normal0) >= -tolerance && candidate1_error < error) {
    result = candidate1; error = candidate1_error;
  }
  return result;
}

fn resolve_terrain_motion(origin: vec2<f32>, input_velocity: vec2<f32>,
  dt: f32, radius: f32, failure_receipt: u32) -> ContactResult {
  if (params.limits.y == 0u) { return ContactResult(origin + input_velocity * dt, input_velocity); }
  var position = origin;
  var velocity = input_velocity;
  var remaining = dt;
  var contact_count = 0u;
  let scale = transport_scale(origin, origin + input_velocity * dt, radius);
  let spatial_tolerance = TRANSPORT_F32_EPSILON * scale;
  let direction_tolerance = spatial_tolerance
    + TRANSPORT_F32_EPSILON * length(input_velocity * dt);

  // Depenetration is independent of requested motion. In particular, a
  // stationary disk at an acute joint must clear every active capsule.
  var current_sample = sample_terrain(position);
  for (var depenetration_index = 0u; depenetration_index < MAX_TRANSPORT_CONTACTS;
    depenetration_index = depenetration_index + 1u) {
    if (current_sample.signed_distance >= radius - spatial_tolerance) { break; }
    if (contact_count >= MAX_TRANSPORT_CONTACTS) {
      flag_contact_budget_exhausted(failure_receipt, 1u);
      return ContactResult(position, velocity);
    }
    let correction = overlap_correction(position, current_sample,
      radius, spatial_tolerance);
    if (length(correction) <= spatial_tolerance) {
      flag_contact_budget_exhausted(failure_receipt, 2u);
      return ContactResult(position, velocity);
    }
    position = position + correction; contact_count = contact_count + 1u;
    current_sample = sample_terrain(position);
  }
  if (current_sample.signed_distance < radius - spatial_tolerance) {
    flag_contact_budget_exhausted(failure_receipt, 3u);
    return ContactResult(position, velocity);
  }

  for (var contact_index = 0u; contact_index < MAX_TRANSPORT_CONTACTS;
    contact_index = contact_index + 1u) {
    if (remaining <= dt * TRANSPORT_F32_EPSILON
        || length(velocity * remaining) <= spatial_tolerance) {
      remaining = 0.0; break;
    }
    let hit = sweep_terrain_disk(position, velocity, remaining, radius, 1u);
    if (hit.hit == 0u) {
      position = position + velocity * remaining; remaining = 0.0; break;
    }
    if (contact_count >= MAX_TRANSPORT_CONTACTS) { break; }
    position = hit.point; contact_count = contact_count + 1u;
    if (hit.initial_overlap != 0u) { continue; }
    let remaining_after_hit = remaining * max(0.0, 1.0 - hit.fraction);
    if (remaining_after_hit > dt * TRANSPORT_F32_EPSILON) {
      // Canonical cone projection acts on displacement (L), so its tolerance
      // remains dimensionally correct. Recover velocity only after projection.
      let projected_displacement = project_contact_cone(
        velocity * remaining_after_hit, hit, direction_tolerance);
      velocity = projected_displacement / remaining_after_hit;
    } else {
      velocity = project_contact_cone(velocity, hit,
        direction_tolerance / max(dt, 1.1754943508222875e-38));
    }
    remaining = remaining_after_hit;
  }

  // A fixed GPU loop may end only with a proof that the unconsumed motion is
  // collision-free. Otherwise emit an explicit failed-physics telemetry bit.
  if (remaining > dt * TRANSPORT_F32_EPSILON
      && length(velocity * remaining) > spatial_tolerance) {
    let blocking = sweep_terrain_disk(position, velocity, remaining, radius, 1u);
    if (blocking.hit == 0u) {
      position = position + velocity * remaining; remaining = 0.0;
    } else {
      flag_contact_budget_exhausted(failure_receipt, 4u);
    }
  }
  // Roundoff at a co-temporal joint can leave the accepted point microscopically
  // inside a second capsule. Spend only the remaining explicit contact budget
  // to depenetrate it, then verify rather than silently certifying the state.
  var final_sample = sample_terrain(position);
  for (var final_projection_index = 0u;
    final_projection_index < MAX_TRANSPORT_CONTACTS;
    final_projection_index = final_projection_index + 1u) {
    if (final_sample.signed_distance >= radius - spatial_tolerance) { break; }
    if (contact_count >= MAX_TRANSPORT_CONTACTS) {
      flag_contact_budget_exhausted(failure_receipt, 5u); break;
    }
    let correction = overlap_correction(position, final_sample,
      radius, spatial_tolerance);
    if (length(correction) <= spatial_tolerance) {
      flag_contact_budget_exhausted(failure_receipt, 6u); break;
    }
    position = position + correction; contact_count = contact_count + 1u;
    final_sample = sample_terrain(position);
  }
  if (final_sample.signed_distance < radius - spatial_tolerance) {
    flag_contact_budget_exhausted(failure_receipt, 7u);
  }
  return ContactResult(position, velocity);
}

// Static transport must leave clearance for the stricter preventive mover.
// Exact-touch f32 projection can sit micrometres inside its rounded capsule.
const WHEEL_TRANSPORT_SKIN: f32 = 0.00002;
fn resolve_wheel_motion_at(position_input: vec2<f32>, velocity_input: vec2<f32>,
  particle_radius: f32, angle: f32, angular_velocity: f32) -> ContactResult {
  var position = position_input;
  var velocity = velocity_input;
  let center = params.terrain.zw;
  let contact_radius = particle_radius + WHEEL_BAR_HALF_WIDTH + WHEEL_TRANSPORT_SKIN;

  // Repeated projections resolve simultaneous baffle/rim contacts.
  for (var projection = 0u; projection < 4u; projection = projection + 1u) {
    for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
      let local = baffle(segment);
      let a = center + rotate_local(local.xy, angle);
      let b = center + rotate_local(local.zw, angle);
      let edge = b - a;
      let along = clamp(dot(position - a, edge) / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
      let closest = a + edge * along;
      let separation = position - closest;
      let distance = length(separation);
      if (distance < contact_radius) {
        let tangent = normalize(edge);
        let normal = select(vec2<f32>(-tangent.y, tangent.x),
          separation / max(distance, 1.0e-8), distance > 1.0e-8);
        position = position + normal * (contact_radius - distance);
        let radius_vector = closest - center;
        let surface_velocity = angular_velocity
          * vec2<f32>(-radius_vector.y, radius_vector.x);
        var relative_velocity = velocity - surface_velocity;
        let inward_speed = dot(relative_velocity, normal);
        if (inward_speed < 0.0) {
          relative_velocity = relative_velocity - normal * inward_speed;
        }
        // The baffles are smooth rigid constraints: only their normal motion
        // transfers momentum. Tangential coupling would behave like an
        // adhesive belt and carry liquid around the drum wall.
        velocity = surface_velocity + relative_velocity;
      }
    }
    let radial = position - center;
    let radial_length = length(radial);
    let rim_limit = WHEEL_RADIUS - contact_radius;
    if (radial_length > rim_limit) {
      let outward = radial / max(radial_length, 1.0e-8);
      let normal = -outward;
      position = center + outward * rim_limit;
      let closest = center + outward * WHEEL_RADIUS;
      let radius_vector = closest - center;
      let surface_velocity = angular_velocity
        * vec2<f32>(-radius_vector.y, radius_vector.x);
      var relative_velocity = velocity - surface_velocity;
      let inward_speed = dot(relative_velocity, normal);
      if (inward_speed < 0.0) {
        relative_velocity = relative_velocity - normal * inward_speed;
      }
      // A circular rim has no normal motion when it spins. Keep the contact
      // frictionless so rotation cannot inject a rim-following velocity.
      velocity = surface_velocity + relative_velocity;
    }
  }
  return ContactResult(position, velocity);
}

// Exact swept capsule/rim intersections; bounded work even at high speed.
fn resolve_wheel_motion(origin: vec2<f32>, destination: vec2<f32>, velocity: vec2<f32>, radius: f32) -> ContactResult {
  let start=resolve_wheel_motion_at(origin,velocity,radius,params.terrain.x,0.0);
  let result=swept_wheel_motion(start.position,destination,start.velocity,params.terrain.zw,
    WHEEL_RADIUS-radius-WHEEL_BAR_HALF_WIDTH-WHEEL_TRANSPORT_SKIN,
    radius+WHEEL_BAR_HALF_WIDTH+WHEEL_TRANSPORT_SKIN,params.terrain.x);
  return resolve_wheel_motion_at(result.position,result.velocity,radius,params.terrain.x,0.0);
}

// Newtonian wall shear transfers tangential momentum into the kinematic drum.
// The particle-grid viscosity law carries that loss from the wall into bulk
// water; no frame-dependent global damping is applied.
fn apply_wheel_wall_shear(position: vec2<f32>, velocity: vec2<f32>, radius: f32) -> vec2<f32> {
  let offset = position - params.terrain.zw;
  let distance = length(offset);
  let gap = WHEEL_RADIUS - radius - WHEEL_BAR_HALF_WIDTH - distance;
  let kinematic_viscosity = params.material.w / params.material.x;
  let boundary_layer = params.fluid.y * 0.5;
  let scale = kinematic_viscosity * params.fluid.x
    / max(boundary_layer * boundary_layer, 1.0e-12);
  var result = velocity;
  if (gap < params.fluid.z && distance > 1.0e-8) {
    let tangent = vec2<f32>(-offset.y, offset.x) / distance;
    let weight = clamp(1.0 - max(0.0, gap) / params.fluid.z, 0.0, 1.0);
    let fraction = 1.0 - exp(-scale * weight);
    let wall_tangent_speed = params.terrain.y * distance;
    result = result - tangent * (dot(result, tangent) - wall_tangent_speed) * fraction;
  }
  return result;
}

@compute @workgroup_size(128)
fn sweep_wheel(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=params.counts.x){return;}
  let radius=params.fluid.y*0.46;
  let swept=swept_wheel_rotation(particles[i].position,particles[i].velocity,params.terrain.zw,
    radius+WHEEL_BAR_HALF_WIDTH,params.motion.x,params.motion.y,params.motion.w);
  let result=resolve_wheel_motion_at(swept.position,swept.velocity,radius,params.terrain.x,0.0);
  let before=length(particles[i].velocity);
  let after=length(result.velocity);
  particles[i].position=result.position;particles[i].velocity=result.velocity;
  atomicMax(&cell_counts[telemetry_base()+9u],bitcast<u32>(dot(result.velocity,result.velocity)));
  atomicMax(&cell_counts[telemetry_base()+11u],bitcast<u32>(max(0.0,after-before)));
  atomicMax(&cell_counts[telemetry_base()+12u],bitcast<u32>(before*before));
}

${createDynamicParticleGridWgsl2D({
    originExpression: "params.world.xy",
    cellSizeExpression: "params.fluid.z",
    particleExpression: "particles[index].position"
  })}
${createDynamicParticleGridAuditWgsl2D({
    particleExpression: "particles[index].position",
    occupiedBucketTelemetryOffset: 4,
    activeCellTelemetryOffset: 5
  })}

fn valid_solid_cell(cell: vec2<i32>) -> bool {
  let dimensions = vec2<i32>(ceil((params.world.zw - params.world.xy) / params.fluid.z));
  return cell.x >= 0 && cell.y >= 0
    && cell.x < dimensions.x && cell.y < dimensions.y;
}

fn solid_cell_index(cell: vec2<i32>) -> u32 {
  let columns = u32(ceil((params.world.z - params.world.x) / params.fluid.z));
  return u32(cell.y) * columns + u32(cell.x);
}

fn measure_constraint(index: u32) -> ConstraintSample {
  let position = particles[index].position;
  let velocity = particles[index].velocity;
  let inverse_density = 1.0 / params.material.x;
  let inverse_mass = 1.0 / params.fluid.w;
  var density = params.fluid.w * sample_kernel(vec2<f32>(0.0)).weight;
  var center_gradient = vec2<f32>(0.0);
  var gradient_norm_sum = 0.0;
  var neighbor_velocity_term = 0.0;
  var neighbor_count = 0u;
  let center_cell = cell_coordinate(position);
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other >= params.counts.x || other == index) { continue; }
        if (!particle_occupies_cell(other, cell)) { continue; }
        let displacement = position - particles[other].position;
        let kernel = sample_particle_kernel(displacement, index, other);
        if (kernel.supported == 0u) { continue; }
        let gradient = params.fluid.w * inverse_density * kernel.gradient;
        density = density + params.fluid.w * kernel.weight;
        center_gradient = center_gradient + gradient;
        gradient_norm_sum = gradient_norm_sum + inverse_mass * dot(gradient, gradient);
        neighbor_velocity_term = neighbor_velocity_term
          + dot(gradient, particles[other].velocity);
        neighbor_count = neighbor_count + 1u;
      }
    }
  }
  let material_density = density;
  // Each static bucket is pre-expanded to the 3x3 support neighborhood, so
  // the canonical Akinci candidates require one sorted traversal per particle.
  // A solid sample contributes rho0*volume*W to density and volume*grad(W)
  // only to the fluid particle's center gradient. Its static velocity makes
  // the corresponding density-rate subtraction exactly zero.
  if (valid_solid_cell(center_cell)) {
    let solid_bucket = solid_cell_index(center_cell);
    let solid_count = boundary_cell_count(solid_bucket);
    for (var solid_slot = 0u; solid_slot < solid_count;
      solid_slot = solid_slot + 1u) {
      let solid_index = boundary_cell_item(solid_bucket, solid_slot);
      if (solid_index >= params.limits.z) { continue; }
      let solid = boundary_particle(solid_index);
      let displacement = position - solid.xy;
      let kernel = sample_kernel(displacement);
      if (kernel.supported == 0u) { continue; }
      density = density + params.material.x * solid.z * kernel.weight;
      center_gradient = center_gradient + solid.z * kernel.gradient;
    }
  }
  let wheel_boundary = wheel_boundary_support(position);
  density = density + params.material.x * wheel_boundary.density_factor;
  center_gradient = center_gradient + wheel_boundary.gradient;
  let offset=position-params.terrain.zw;
  let wall_velocity=params.terrain.y*vec2<f32>(-offset.y,offset.x);
  let density_rate = dot(center_gradient, velocity) - neighbor_velocity_term
    - dot(wheel_boundary.gradient,wall_velocity);
  let denominator = inverse_mass * dot(center_gradient, center_gradient)
    + gradient_norm_sum;
  return ConstraintSample(density, material_density, density_rate, max(denominator, 1.0e-8),
    neighbor_count, center_gradient);
}

@compute @workgroup_size(128)
fn clear_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let cell_count = params.counts.y * params.counts.z;
  let cell=invocation.x;if(cell>=cell_count){return;}
  let previous=atomicLoad(&cell_counts[cell]);atomicStore(&cell_counts[cell],0u);
  if(previous>0u){for(var slot=0u;slot<min(previous,params.counts.w);slot++){
    atomicStore(&cell_items[cell*params.counts.w+slot],0xffffffffu);
  }
  }
}

@compute @workgroup_size(128)
fn fill_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  record_primary_telemetry(index);
  let cell = cell_coordinate(particles[index].position);
  if (!valid_cell(cell)) { return; }
  let bucket = cell_index(cell);
  let occupancy = atomicAdd(&cell_counts[bucket], 1u) + 1u;
  atomicMax(&cell_counts[telemetry_base() + 2u], occupancy);
  // Concurrent atomic-min insertion is a deterministic bounded top-K: if a
  // cell overflows, the lowest source IDs are retained regardless of dispatch
  // order. The following pass sorts those IDs before any floating-point sum.
  var candidate = index;
  for (var slot = 0u; slot < params.counts.w; slot = slot + 1u) {
    let address = bucket * params.counts.w + slot;
    let previous = atomicMin(&cell_items[address], candidate);
    if (previous == 0xffffffffu) { break; }
    candidate = max(candidate, previous);
  }
}

@compute @workgroup_size(128)
fn sort_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let bucket = invocation.x;
  let cell_count = params.counts.y * params.counts.z;
  if (bucket >= cell_count) { return; }
  let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
  let base = bucket * params.counts.w;
  for (var index = 1u; index < count; index = index + 1u) {
    let key = atomicLoad(&cell_items[base + index]);
    var cursor = index;
    while (cursor > 0u) {
      let previous = atomicLoad(&cell_items[base + cursor - 1u]);
      if (dynamic_grid_item_precedes(previous, key)) { break; }
      atomicStore(&cell_items[base + cursor], previous);
      cursor = cursor - 1u;
    }
    atomicStore(&cell_items[base + cursor], key);
  }
  audit_sorted_bucket(bucket, count);
}

fn predict_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let dt = params.fluid.x;
  particles[index].velocity = particles[index].velocity + params.force.xy * dt;
  particles[index].foam = particles[index].foam * exp(-dt / 0.85);
}

fn divergence_lambda_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let sample = measure_constraint(index);
  let residual = max(0.0, sample.density_rate - params.material.y);
  particles[index].lambda = -residual / sample.denominator;
  particles[index].density = sample.material_density;
  particles[index].neighbor_count = sample.neighbor_count;
}

fn density_lambda_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let sample = measure_constraint(index);
  let density_error = sample.density / params.material.x - 1.0;
  let residual = max(0.0, density_error + params.fluid.x * sample.density_rate
    - params.material.z) / params.fluid.x;
  particles[index].lambda = -residual / sample.denominator;
  particles[index].scratch_velocity.x = particles[index].scratch_velocity.x
    + particles[index].lambda * params.force.z;
  particles[index].density = sample.material_density;
  particles[index].neighbor_count = sample.neighbor_count;
}

fn apply_pressure_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let position = particles[index].position;
  let own_lambda = particles[index].lambda;
  let inverse_mass = 1.0 / params.fluid.w;
  let inverse_density = 1.0 / params.material.x;
  var correction = vec2<f32>(0.0);
  let center_cell = cell_coordinate(position);
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other >= params.counts.x || other == index) { continue; }
        if (!particle_occupies_cell(other, cell)) { continue; }
        let displacement = position - particles[other].position;
        let kernel = sample_particle_kernel(displacement, index, other);
        if (kernel.supported == 0u) { continue; }
        let gradient = params.fluid.w * inverse_density * kernel.gradient;
        correction = correction + inverse_mass
          * (own_lambda + particles[other].lambda) * gradient;
      }
    }
  }
  // This specialization treats the solid as an infinite-mass boundary, so its
  // pressure support contributes only the fluid center's correction.
  if (valid_solid_cell(center_cell)) {
    let solid_bucket = solid_cell_index(center_cell);
    let solid_count = boundary_cell_count(solid_bucket);
    for (var solid_slot = 0u; solid_slot < solid_count;
      solid_slot = solid_slot + 1u) {
      let solid_index = boundary_cell_item(solid_bucket, solid_slot);
      if (solid_index >= params.limits.z) { continue; }
      let solid = boundary_particle(solid_index);
      let displacement = position - solid.xy;
      let kernel = sample_kernel(displacement);
      if (kernel.supported == 0u) { continue; }
      let gradient = solid.z * kernel.gradient;
      correction = correction + inverse_mass * own_lambda * gradient;
    }
  }
  let wheel_boundary = wheel_boundary_support(position);
  correction = correction + inverse_mass * own_lambda * wheel_boundary.gradient;
  // Retain the GPU Jacobi relaxation already used by this specialization; it
  // applies uniformly after both canonical fluid and Akinci solid terms.
  let change = correction * params.force.z;
  // The density-rate linearization is only local. One Jacobi update may not
  // extrapolate farther than a quarter of a parcel spacing in one law step.
  let trust_radius = params.fluid.y * 0.25 / params.fluid.x;
  particles[index].velocity = particles[index].velocity
    + change * min(1.0, trust_radius / max(length(change), 1.0e-8));
}

fn advect_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let radius = params.fluid.y * 0.46;
  record_motion_telemetry(particles[index].position, particles[index].velocity);
  atomicMax(&cell_counts[telemetry_base()+10u],
    bitcast<u32>(dot(particles[index].velocity,particles[index].velocity)));
  let contact = resolve_terrain_motion(particles[index].position,
    particles[index].velocity, params.fluid.x, radius, index + 1u);
  let wheel_contact = resolve_wheel_motion(particles[index].position, contact.position, contact.velocity, radius);
  particles[index].position = wheel_contact.position;
  particles[index].velocity = apply_wheel_wall_shear(
    wheel_contact.position, wheel_contact.velocity, radius);
  record_motion_telemetry(wheel_contact.position, particles[index].velocity);
  atomicMax(&cell_counts[telemetry_base() + 6u],
    bitcast<u32>(dot(particles[index].velocity, particles[index].velocity)));
}

fn classify_and_filter_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let position = particles[index].position;
  let velocity = particles[index].velocity;
  let center_cell = cell_coordinate(position);
  var weighted_velocity = vec2<f32>(0.0);
  var weight_sum = 0.0;
  var trapped_air = 0.0;
  var normal_accumulator = vec2<f32>(0.0);
  var vorticity = 0.0;
  var neighbor_count = 0u;
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other >= params.counts.x || other == index) { continue; }
        if (!particle_occupies_cell(other, cell)) { continue; }
        let displacement = position - particles[other].position;
        let distance = length(displacement);
        if (distance <= 1.0e-7 || distance >= params.fluid.z) { continue; }
        let weight = 1.0 - distance / params.fluid.z;
        let relative_velocity = velocity - particles[other].velocity;
        let relative_speed = length(relative_velocity);
        weighted_velocity = weighted_velocity + particles[other].velocity * weight;
        weight_sum = weight_sum + weight;
        normal_accumulator = normal_accumulator + displacement / distance * weight;
        if (relative_speed > 1.0e-6) {
          let alignment = dot(relative_velocity / relative_speed, displacement / distance);
          trapped_air = trapped_air + relative_speed * (1.0 - alignment) * weight;
          vorticity = vorticity + abs(displacement.x * relative_velocity.y
            - displacement.y * relative_velocity.x) / (distance * distance) * weight;
        }
        neighbor_count = neighbor_count + 1u;
      }
    }
  }
  let normal = select(vec2<f32>(0.0, 1.0), normalize(normal_accumulator),
    length(normal_accumulator) > 1.0e-6);
  let exposure = 1.0 - clamp(f32(neighbor_count) / 18.0, 0.0, 1.0);
  let speed_scale = sqrt(max(0.01, length(params.force.xy) * params.fluid.z));
  let air_potential = clamp(trapped_air / max(speed_scale * 10.0, 1.0e-6), 0.0, 1.0);
  let crest_potential = select(0.0,
    clamp(dot(velocity, normal) / max(speed_scale * 2.0, 1.0e-6), 0.0, 1.0),
    dot(velocity, normal) > 0.6 * max(length(velocity), 1.0e-6));
  let vortex_potential = clamp(vorticity * params.fluid.z / 18.0, 0.0, 1.0);
  let kinetic = clamp(dot(velocity, velocity)
    / max(4.0 * length(params.force.xy) * params.fluid.z, 1.0e-6), 0.0, 1.0);
  let generated_foam = clamp((0.45 * air_potential + 0.30 * crest_potential
    + 0.15 * vortex_potential + 0.10 * kinetic) * exposure * 2.4, 0.0, 1.0);
  particles[index].foam = max(particles[index].foam, generated_foam);
  particles[index].neighbor_count = neighbor_count;
  particles[index].surface_class = select(0u, 1u, neighbor_count <= 2u);
  if (weight_sum > 1.0e-6) {
    let average_velocity = weighted_velocity / weight_sum;
    particles[index].scratch_velocity = mix(velocity, average_velocity,
      clamp(params.material.w * params.fluid.x, 0.0, 0.35));
  } else {
    particles[index].scratch_velocity = velocity;
  }
}

fn apply_filter_body(index:u32) {
  if (index < params.counts.x) {
    particles[index].velocity = particles[index].scratch_velocity;
    particles[index].scratch_velocity = vec2<f32>(0.0);
  }
}

fn update_compressibility_body(index:u32) {
  if (index >= params.counts.x) { return; }
  let pressure_impulse = max(0.0, -particles[index].scratch_velocity.x);
  let pressure_scale = params.material.x
    / max(params.fluid.x * params.fluid.w, 1.0e-20);
  let maximum_pressure = params.force.w * 0.01;
  let pressure = min(pressure_impulse, maximum_pressure / pressure_scale)
    * pressure_scale;
  let rest_volume = params.fluid.w / params.material.x;
  particles[index].volume = rest_volume / (1.0 + pressure / params.force.w);
  particles[index].scratch_velocity = vec2<f32>(0.0);
}

@compute @workgroup_size(128) fn predict(@builtin(global_invocation_id) g:vec3<u32>){predict_body(g.x);}
@compute @workgroup_size(128) fn divergence_lambda(@builtin(global_invocation_id) g:vec3<u32>){divergence_lambda_body(g.x);}
@compute @workgroup_size(128) fn density_lambda(@builtin(global_invocation_id) g:vec3<u32>){density_lambda_body(g.x);}
@compute @workgroup_size(128) fn apply_pressure(@builtin(global_invocation_id) g:vec3<u32>){apply_pressure_body(g.x);}
@compute @workgroup_size(128) fn classify_and_filter(@builtin(global_invocation_id) g:vec3<u32>){classify_and_filter_body(g.x);}
@compute @workgroup_size(128) fn apply_filter(@builtin(global_invocation_id) g:vec3<u32>){apply_filter_body(g.x);}
@compute @workgroup_size(128) fn update_compressibility(@builtin(global_invocation_id) g:vec3<u32>){update_compressibility_body(g.x);}
@compute @workgroup_size(128) fn update_compressibility_and_advect(@builtin(global_invocation_id) g:vec3<u32>){update_compressibility_body(g.x);advect_body(g.x);}
@compute @workgroup_size(128) fn preventive_predict(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){predict_body(g.x);}}
@compute @workgroup_size(128) fn preventive_divergence_lambda(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){divergence_lambda_body(g.x);}}
@compute @workgroup_size(128) fn preventive_density_lambda(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){density_lambda_body(g.x);}}
@compute @workgroup_size(128) fn preventive_apply_pressure(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){apply_pressure_body(g.x);}}
@compute @workgroup_size(128) fn preventive_classify_and_filter(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){classify_and_filter_body(g.x);}}
@compute @workgroup_size(128) fn preventive_apply_filter(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){apply_filter_body(g.x);}}
@compute @workgroup_size(128) fn preventive_update_compressibility(@builtin(global_invocation_id) g:vec3<u32>){if(motion_force_ready()){update_compressibility_body(g.x);}}
@compute @workgroup_size(128) fn preventive_audit_predicted(@builtin(global_invocation_id) g:vec3<u32>){if(g.x<params.counts.x&&motion_force_ready()){let v=particles[g.x].velocity;let speed2=dot(v,v);atomicMax(&cell_counts[telemetry_base()+6u],bitcast<u32>(speed2));if(speed2>625.0){let sample=measure_constraint(g.x);atomicMax(&cell_counts[telemetry_base()+7u],bitcast<u32>(1.0/sample.denominator));atomicMax(&cell_counts[telemetry_base()+8u],bitcast<u32>(max(0.0,sample.density/params.material.x-1.0)));}}}

fn try_emit_owned_diffuse(index: u32) {
  if (index >= params.counts.x || particles[index].foam < 0.12) { return; }
  // Derive stochastic emission from the evolving GPU state. Multiple fixed
  // substeps may share one command-buffer submission, so a CPU-written frame
  // uniform would alias all of those substeps to the final value.
  let position_bits = bitcast<vec2<u32>>(particles[index].position);
  let serial = hash_u32((index * 1013904223u) ^ position_bits.x
    ^ (position_bits.y * 1664525u));
  let probability = clamp(particles[index].foam * params.stone.z * params.fluid.x, 0.0, 0.8);
  if (random_unit(serial) >= probability) { return; }
  // Slot ownership is stable: source i owns diffuse slot i. No contended
  // winner election means reset/replay produces the same secondary phase.
  let slot = index;
  if (slot >= params.limits.x || atomicLoad(&diffuse_active[slot]) != 0u) { return; }
  atomicStore(&diffuse_active[slot], 1u);
  let jitter = (random_unit(serial ^ 17u) - 0.5) * params.fluid.y;
  let source = particles[index];
  let spray_source = source.surface_class > 0u;
  let source_lift = select(0.22, 0.72, spray_source);
  diffuse[slot].position = source.position
    + vec2<f32>(jitter, params.fluid.y * source_lift);
  diffuse[slot].velocity = source.velocity + vec2<f32>(jitter * 2.0,
    random_unit(serial ^ 0x6c8e9cf5u) * length(source.velocity)
      * select(0.16, 0.52, spray_source));
  diffuse[slot].radius = params.fluid.y
    * mix(0.055, 0.14, random_unit(serial ^ 0x27d4eb2fu));
  diffuse[slot].age = 0.0;
  diffuse[slot].lifetime = mix(1.2, 3.4, random_unit(serial ^ 0x165667b1u));
  diffuse[slot].kind = select(FOAM, SPRAY, spray_source);
}

@compute @workgroup_size(128)
fn update_diffuse_and_render(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.limits.x) { return; }
  // Frozen or unresolved motion has no representation-time credit. Preserve
  // phase, velocity, emission and age as well as position; do not animate foam
  // independently of the World's accepted clock.
  if (params.fluid.x <= 0.0) { return; }
  // Source i exclusively owns slot i, so emission, phase evolution, and render
  // packing are one race-free dispatch. The prior three-dispatch ordering had
  // no cross-slot dependency and is therefore exactly equivalent.
  try_emit_owned_diffuse(index);
  if (atomicLoad(&diffuse_active[index]) == 0u) {
    diffuse_render[index] = vec4<f32>(0.0);
    return;
  }
  var marker = diffuse[index];
  let center_cell = cell_coordinate(marker.position);
  var velocity_sum = vec2<f32>(0.0);
  var weight_sum = 0.0;
  var neighbor_count = 0u;
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other >= params.counts.x) { continue; }
        if (!particle_occupies_cell(other, cell)) { continue; }
        let distance = length(marker.position - particles[other].position);
        if (distance >= params.fluid.z) { continue; }
        let weight = 1.0 - distance / params.fluid.z;
        velocity_sum = velocity_sum + particles[other].velocity * weight;
        weight_sum = weight_sum + weight;
        neighbor_count = neighbor_count + 1u;
      }
    }
  }
  let fluid_velocity = select(marker.velocity, velocity_sum / max(weight_sum, 1.0e-6),
    weight_sum > 1.0e-6);
  if (neighbor_count <= 1u) {
    marker.kind = SPRAY;
    marker.velocity = marker.velocity + params.force.xy * params.fluid.x;
  } else if (weight_sum < 3.1) {
    marker.kind = FOAM;
    marker.velocity = mix(marker.velocity, fluid_velocity,
      1.0 - exp(-273.46 * params.fluid.x));
  } else {
    marker.kind = BUBBLE;
    marker.velocity = mix(marker.velocity, fluid_velocity,
      1.0 - exp(-147.87 * params.fluid.x));
    let gravity_magnitude = length(params.force.xy);
    if (gravity_magnitude > 1.0e-8) {
      let buoyancy_direction = -params.force.xy / gravity_magnitude;
      marker.velocity = marker.velocity + buoyancy_direction
        * 0.71 * sqrt(gravity_magnitude * 2.0 * marker.radius) * params.fluid.x;
    }
  }
  let contact = resolve_terrain_motion(marker.position, marker.velocity,
    params.fluid.x, marker.radius, 0x80000000u | (index + 1u));
  let wheel_contact = resolve_wheel_motion(marker.position, contact.position, contact.velocity, marker.radius);
  marker.position = wheel_contact.position;
  marker.velocity = wheel_contact.velocity;
  if (sample_terrain(marker.position).signed_distance
      <= marker.radius + 0.00003) {
    marker.kind = FOAM;
  }
  marker.age = marker.age + params.fluid.x;
  let outside = marker.position.x < params.world.x || marker.position.x > params.world.z
    || marker.position.y < params.world.y || marker.position.y > params.world.w;
  if (marker.age >= marker.lifetime || outside) {
    atomicStore(&diffuse_active[index], 0u);
    marker.radius = 0.0;
  }
  diffuse[index] = marker;
  record_diffuse_finiteness(marker);
  if (atomicLoad(&diffuse_active[index]) == 0u) {
    diffuse_render[index] = vec4<f32>(0.0);
  } else {
    diffuse_render[index] = vec4<f32>(marker.position,
      marker.radius, f32(marker.kind));
  }
}
`
);
var requireDevice = (device) => {
  if (!device || typeof device.createBuffer !== "function" || typeof device.createComputePipelineAsync !== "function") {
    throw new TypeError("WebGPU device required for Liquid particle world");
  }
  return device;
};
var ceilDiv = (value, divisor) => Math.ceil(value / divisor);
var MAXIMUM_LIQUID_PARTICLE_AXIS_COUNT = 4096;
var MAXIMUM_LIQUID_PRIMARY_PARTICLE_COUNT = 262144;
var MAXIMUM_LIQUID_GRID_AXIS_COUNT = 4096;
var MAXIMUM_LIQUID_GRID_CELL_COUNT = 1048576;
var LIQUID_PARTICLE_WORLD_GPU_POLICY = Object.freeze({
  dimension: 2,
  columns: 36,
  rows: 14,
  particleSpacing: 0.018,
  supportScale: 2.35,
  restDensity: 998.207,
  divergenceTolerance: 0.4,
  densityTolerance: 1e-3,
  viscosity: 1.8,
  jacobiRelaxation: 1,
  bulkModulus: 22e8,
  gravity: Object.freeze([0, -9.82]),
  timeStep: 1 / 240,
  maximumCourantNumber: 0.1,
  divergenceIterations: 2,
  densityIterations: 6,
  worldMinimum: Object.freeze([-0.7, -0.45]),
  worldMaximum: Object.freeze([0.7, 0.86]),
  viewMinimum: Object.freeze([-0.62, -0.2]),
  viewMaximum: Object.freeze([0.62, 0.84]),
  bedSlope: 0,
  bedAtStone: -0.35,
  stoneCenterX: 0,
  stoneHalfWidth: 0.23,
  stoneHeight: 1e-4,
  seedMaximumX: 0.315,
  seedMinimumY: -0.1,
  initialSpeed: 0,
  // Compression reserve. Kernels still traverse only occupied entries, so
  // this raises safety capacity without turning pressure into an all-pairs solve.
  maximumParticlesPerCell: 64,
  boundaryProfileSegments: 160,
  diffuseCapacity: 1024,
  diffuseEmissionRate: 18
});
function normalizePolicy(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("Liquid particle world policy overrides must be an object");
  }
  for (const key of Reflect.ownKeys(overrides)) {
    if (!Object.hasOwn(LIQUID_PARTICLE_WORLD_GPU_POLICY, key)) {
      throw new TypeError(`Unknown policy key for Liquid particle world: ${String(key)}`);
    }
  }
  const policy = { ...LIQUID_PARTICLE_WORLD_GPU_POLICY, ...overrides };
  const finiteF322 = (value) => Number.isFinite(value) && Number.isFinite(Math.fround(value));
  const finitePair2 = (name, value) => {
    if (!Array.isArray(value) || value.length !== 2 || !value.every(finiteF322)) {
      throw new TypeError(`Liquid particle world ${name} must be a finite two-vector`);
    }
    return Object.freeze([...value]);
  };
  policy.gravity = finitePair2(
    "gravity",
    overrides.gravity ?? LIQUID_PARTICLE_WORLD_GPU_POLICY.gravity
  );
  policy.worldMinimum = finitePair2("worldMinimum", overrides.worldMinimum ?? LIQUID_PARTICLE_WORLD_GPU_POLICY.worldMinimum);
  policy.worldMaximum = finitePair2("worldMaximum", overrides.worldMaximum ?? LIQUID_PARTICLE_WORLD_GPU_POLICY.worldMaximum);
  policy.viewMinimum = finitePair2("viewMinimum", overrides.viewMinimum ?? LIQUID_PARTICLE_WORLD_GPU_POLICY.viewMinimum);
  policy.viewMaximum = finitePair2("viewMaximum", overrides.viewMaximum ?? LIQUID_PARTICLE_WORLD_GPU_POLICY.viewMaximum);
  if (policy.dimension !== 2) {
    throw new RangeError("This GPU kernel specialization is two-dimensional; a 3D shader specialization must be generated from the shared rules");
  }
  for (const name of [
    "columns",
    "rows",
    "divergenceIterations",
    "densityIterations",
    "maximumParticlesPerCell",
    "boundaryProfileSegments",
    "diffuseCapacity"
  ]) {
    if (!Number.isSafeInteger(policy[name]) || policy[name] < 1) {
      throw new RangeError(`Liquid particle world ${name} must be a positive integer`);
    }
  }
  for (const name of ["columns", "rows"]) {
    if (policy[name] > MAXIMUM_LIQUID_PARTICLE_AXIS_COUNT) {
      throw new RangeError(`Liquid particle world ${name} must be at most ` + MAXIMUM_LIQUID_PARTICLE_AXIS_COUNT);
    }
  }
  for (const name of [
    "particleSpacing",
    "supportScale",
    "restDensity",
    "timeStep",
    "maximumCourantNumber",
    "diffuseEmissionRate",
    "stoneHalfWidth",
    "jacobiRelaxation",
    "bulkModulus"
  ]) {
    if (!finiteF322(policy[name]) || Math.fround(policy[name]) <= 0) {
      throw new RangeError(`Liquid particle world ${name} must be positive`);
    }
  }
  if (policy.supportScale < 2 || policy.supportScale > 4) {
    throw new RangeError("Liquid particle world supportScale must be from two through four");
  }
  for (const name of [
    "divergenceTolerance",
    "densityTolerance",
    "viscosity",
    "stoneHeight",
    "initialSpeed"
  ]) {
    if (!finiteF322(policy[name]) || Math.fround(policy[name]) < 0) {
      throw new RangeError(`Liquid particle world ${name} must be nonnegative`);
    }
  }
  for (const name of ["bedSlope", "bedAtStone", "stoneCenterX", "seedMaximumX", "seedMinimumY"]) {
    if (!finiteF322(policy[name])) {
      throw new TypeError(`Liquid particle world ${name} must be finite`);
    }
  }
  for (let axis = 0; axis < 2; axis += 1) {
    if (!(policy.worldMinimum[axis] < policy.worldMaximum[axis])) {
      throw new RangeError("Liquid particle world bounds must increase on every axis");
    }
    if (!(policy.viewMinimum[axis] < policy.viewMaximum[axis]) || policy.viewMinimum[axis] < policy.worldMinimum[axis] || policy.viewMaximum[axis] > policy.worldMaximum[axis]) {
      throw new RangeError("Liquid particle view must increase and stay inside the world");
    }
  }
  const supportRadius = policy.particleSpacing * policy.supportScale;
  if (!finiteF322(supportRadius) || Math.fround(supportRadius) <= 0) {
    throw new RangeError("Liquid derived support radius must be a finite positive f32 value");
  }
  const gridDimensions = policy.worldMaximum.map((maximum, axis) => Math.ceil((maximum - policy.worldMinimum[axis]) / supportRadius));
  for (const [axis, name] of ["columns", "rows"].entries()) {
    if (!Number.isSafeInteger(gridDimensions[axis]) || gridDimensions[axis] < 1) {
      throw new RangeError(`Liquid spatial grid ${name} exceed safe indexing`);
    }
    if (gridDimensions[axis] > MAXIMUM_LIQUID_GRID_AXIS_COUNT) {
      throw new RangeError(`Liquid spatial grid ${name} must be at most ` + MAXIMUM_LIQUID_GRID_AXIS_COUNT);
    }
  }
  const gridCellCount = gridDimensions[0] * gridDimensions[1];
  if (!Number.isSafeInteger(gridCellCount) || gridCellCount > MAXIMUM_LIQUID_GRID_CELL_COUNT) {
    throw new RangeError("Liquid spatial grid cell count must be at most " + MAXIMUM_LIQUID_GRID_CELL_COUNT);
  }
  const primaryParticleCount = policy.columns * policy.rows;
  if (!Number.isSafeInteger(primaryParticleCount)) {
    throw new RangeError("Liquid primary particle count exceeds safe indexing");
  }
  if (primaryParticleCount > MAXIMUM_LIQUID_PRIMARY_PARTICLE_COUNT) {
    throw new RangeError("Liquid primary particle count must be at most " + MAXIMUM_LIQUID_PRIMARY_PARTICLE_COUNT);
  }
  if (policy.diffuseCapacity < primaryParticleCount) {
    throw new RangeError("Liquid diffuse capacity must cover deterministic source slots");
  }
  if (policy.maximumCourantNumber > 1) {
    throw new RangeError("Liquid maximum Courant number must be above zero through one");
  }
  if (policy.jacobiRelaxation > 1.5) {
    throw new RangeError("Liquid Jacobi relaxation must be above zero through 1.5");
  }
  if (policy.maximumParticlesPerCell > 256) {
    throw new RangeError("Liquid maximumParticlesPerCell must be at most 256");
  }
  const minimumSeedX = policy.seedMaximumX - (policy.columns - 1) * policy.particleSpacing;
  if (minimumSeedX < policy.worldMinimum[0] || policy.seedMaximumX > policy.worldMaximum[0]) {
    throw new RangeError("Liquid seed x extent must stay inside the world");
  }
  if (policy.boundaryProfileSegments < 32 || policy.boundaryProfileSegments > 4096) {
    throw new RangeError("Liquid boundary profile segments must be from 32 through 4096");
  }
  if (policy.stoneCenterX - policy.stoneHalfWidth <= policy.worldMinimum[0] || policy.stoneCenterX + policy.stoneHalfWidth >= policy.worldMaximum[0]) {
    throw new RangeError("Liquid stone must stay strictly inside the world");
  }
  return Object.freeze(policy);
}
function createLiquidParticleWorldGpuSeedReference(options = {}) {
  const policy = normalizePolicy(options);
  const channel = createSlopedStoneChannelGeometryReference({
    minimumX: policy.worldMinimum[0],
    maximumX: policy.worldMaximum[0],
    minimumY: policy.worldMinimum[1],
    bedAtStone: policy.bedAtStone,
    bedSlope: policy.bedSlope,
    stoneCenterX: policy.stoneCenterX,
    stoneHalfWidth: policy.stoneHalfWidth,
    stoneHeight: policy.stoneHeight,
    profileSegments: policy.boundaryProfileSegments,
    boundarySpacing: policy.particleSpacing * 0.5
  });
  let approximationTolerance = 0;
  for (let segment = 0; segment < channel.surface.length / 2 - 1; segment += 1) {
    const ax = channel.surface[segment * 2];
    const ay = channel.surface[segment * 2 + 1];
    const bx = channel.surface[(segment + 1) * 2];
    const by = channel.surface[(segment + 1) * 2 + 1];
    const middleX = (ax + bx) * 0.5;
    approximationTolerance = Math.max(
      approximationTolerance,
      Math.abs(channel.surfaceHeightAt(middleX) - (ay + by) * 0.5)
    );
  }
  const boundaryPacket = createTransportPolylineBoundaryPacketReference({
    points: channel.surface,
    approximationTolerance
  });
  if (!boundaryPacket.uniformX) {
    throw new Error("GPU liquid boundary lowering requires uniform-x Transport vertices");
  }
  const initialWheelAngle = 0.22;
  const wheelCenter = [0, 0.32];
  const wheelRadius = 0.5;
  const barHalfWidth = 0.012;
  const physicalRadius = policy.particleSpacing * 0.46;
  const contactRadius = physicalRadius + barHalfWidth;
  const baffles = [
    [[0.5, 0], [0.35, 0]],
    [[0, 0.5], [0, 0.35]],
    [[-0.5, 0], [-0.35, 0]],
    [[0, -0.5], [0, -0.35]],
    [[-0.22, 0.175], [-0.075, 0.135]],
    [[0.075, -0.055], [0.215, -0.115]],
    [[-0.105, -0.25], [0.02, -0.155]]
  ];
  const rotate = ([x, y]) => [
    Math.cos(initialWheelAngle) * x - Math.sin(initialWheelAngle) * y,
    Math.sin(initialWheelAngle) * x + Math.cos(initialWheelAngle) * y
  ];
  const distanceToSegment = ([x, y], a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const along = Math.max(0, Math.min(
      1,
      ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-12)
    ));
    return Math.hypot(x - (a[0] + dx * along), y - (a[1] + dy * along));
  };
  const candidates = [];
  const minimumX = policy.seedMaximumX - (policy.columns - 1) * policy.particleSpacing;
  for (let row = 0; row < policy.rows; row += 1) {
    for (let column = 0; column < policy.columns; column += 1) {
      const point = [
        minimumX + column * policy.particleSpacing,
        policy.seedMinimumY + row * policy.particleSpacing
      ];
      if (Math.hypot(point[0] - wheelCenter[0], point[1] - wheelCenter[1]) > wheelRadius - contactRadius) continue;
      const overlapsBaffle = baffles.some(([localA, localB]) => {
        const rotatedA = rotate(localA);
        const rotatedB = rotate(localB);
        const a = [wheelCenter[0] + rotatedA[0], wheelCenter[1] + rotatedA[1]];
        const b = [wheelCenter[0] + rotatedB[0], wheelCenter[1] + rotatedB[1]];
        return distanceToSegment(point, a, b) < contactRadius;
      });
      if (!overlapsBaffle) candidates.push(point);
    }
  }
  const count = candidates.length;
  if (count < 1) throw new RangeError("Liquid drum seed contains no valid particles");
  const stride = 12;
  const bytes = new ArrayBuffer(count * stride * 4);
  const floats = new Float32Array(bytes);
  const integers = new Uint32Array(bytes);
  const supportRadius = policy.particleSpacing * policy.supportScale;
  const particleMass = calibrateUniformLocalLiquidParticleMassReference({
    dimension: 2,
    spacing: policy.particleSpacing,
    supportRadius,
    restDensity: policy.restDensity
  }).particleMass;
  const tangentNorm = Math.hypot(1, policy.bedSlope);
  const vx = policy.initialSpeed / tangentNorm;
  const vy = policy.initialSpeed * policy.bedSlope / tangentNorm;
  for (let particle = 0; particle < candidates.length; particle += 1) {
    const offset = particle * stride;
    const [x, y] = candidates[particle];
    floats[offset] = x;
    floats[offset + 1] = y;
    floats[offset + 2] = vx;
    floats[offset + 3] = vy;
    floats[offset + 4] = x;
    floats[offset + 5] = y;
    floats[offset + 6] = 0;
    floats[offset + 7] = policy.restDensity;
    floats[offset + 8] = 0;
    integers[offset + 9] = 0;
    integers[offset + 10] = PRIMARY_LIQUID;
    floats[offset + 11] = particleMass / policy.restDensity;
  }
  const solidBoundary = createAkinciLiquidSolidBoundaryReference({
    dimension: 2,
    positions: channel.boundarySamples,
    supportRadius
  });
  if (!Number.isFinite(Math.fround(supportRadius)) || Math.fround(supportRadius) <= 0 || !Number.isFinite(Math.fround(particleMass)) || Math.fround(particleMass) <= 0) {
    throw new RangeError("Liquid derived support radius and mass must be finite f32 values");
  }
  for (let particle = 0; particle < count; particle += 1) {
    const offset = particle * stride;
    if (![floats[offset], floats[offset + 1], floats[offset + 2], floats[offset + 3]].every(Number.isFinite)) {
      throw new RangeError("Liquid seed must lower to finite f32 state");
    }
    if (floats[offset + 1] > policy.worldMaximum[1]) {
      throw new RangeError("Liquid seed y extent must stay inside the world");
    }
  }
  return Object.freeze({
    kind: "liquid-particle-world-gpu-seed-reference:v1",
    policy,
    count,
    stride,
    bytes,
    floats,
    supportRadius,
    particleMass,
    minimumX,
    maximumX: policy.seedMaximumX,
    channel,
    boundaryPacket,
    solidBoundary
  });
}
function createBuffer(device, label, size, usage, data = null) {
  const buffer = device.createBuffer({
    label,
    size: Math.max(4, size),
    usage,
    mappedAtCreation: data !== null
  });
  if (data !== null) {
    new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(
      data.buffer ?? data,
      data.byteOffset ?? 0,
      data.byteLength ?? data.byteLength
    ));
    buffer.unmap();
  }
  return buffer;
}
var hashSolidGpuPacket = (bytes, metadata) => {
  let hash = 2166136261;
  const signature = `liquid-solid-gpu-packet:v1|${metadata.join("|")}|`;
  for (let index = 0; index < signature.length; index += 1) {
    hash ^= signature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  for (const value of new Uint8Array(bytes)) {
    hash ^= value;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};
function createLiquidParticleWorldGpuSolidPacketReference(seed, {
  gridColumns = Math.ceil((seed?.policy?.worldMaximum?.[0] - seed?.policy?.worldMinimum?.[0]) / seed?.supportRadius),
  gridRows = Math.ceil((seed?.policy?.worldMaximum?.[1] - seed?.policy?.worldMinimum?.[1]) / seed?.supportRadius),
  maximumBufferBytes = Number.MAX_SAFE_INTEGER
} = {}) {
  if (seed?.kind !== "liquid-particle-world-gpu-seed-reference:v1") {
    throw new TypeError("Liquid particle GPU seed required for solid packet lowering");
  }
  if (!Number.isSafeInteger(gridColumns) || gridColumns < 1 || !Number.isSafeInteger(gridRows) || gridRows < 1 || !Number.isSafeInteger(gridColumns * gridRows)) {
    throw new RangeError("Liquid solid packet grid dimensions must be safe positive integers");
  }
  if (!Number.isSafeInteger(maximumBufferBytes) || maximumBufferBytes < 16) {
    throw new RangeError("Liquid solid packet buffer limit must be a safe positive byte count");
  }
  const surfaceVertices = seed.boundaryPacket.copyVertices();
  const surfaceVertexCount = seed.boundaryPacket.segmentCount + 1;
  const surfaceEntryCount = Math.ceil(surfaceVertexCount / 2);
  const boundary = seed.solidBoundary;
  const gridCellCount = gridColumns * gridRows;
  const cellCounts = new Uint32Array(gridCellCount);
  const boundaryCellIndex = (boundaryIndex) => {
    const x = boundary.positions[boundaryIndex * 3];
    const y = boundary.positions[boundaryIndex * 3 + 2];
    if (x < seed.policy.worldMinimum[0] - seed.supportRadius || x > seed.policy.worldMaximum[0] + seed.supportRadius || y < seed.policy.worldMinimum[1] - seed.supportRadius || y > seed.policy.worldMaximum[1] + seed.supportRadius) {
      throw new RangeError("Canonical Akinci boundary sample lies outside the GPU grid halo");
    }
    const cellX = Math.max(0, Math.min(
      gridColumns - 1,
      Math.floor((x - seed.policy.worldMinimum[0]) / seed.supportRadius)
    ));
    const cellY = Math.max(0, Math.min(
      gridRows - 1,
      Math.floor((y - seed.policy.worldMinimum[1]) / seed.supportRadius)
    ));
    return cellY * gridColumns + cellX;
  };
  const forEachSupportCell = (boundaryIndex, callback) => {
    const sourceCell = boundaryCellIndex(boundaryIndex);
    const sourceX = sourceCell % gridColumns;
    const sourceY = Math.floor(sourceCell / gridColumns);
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      const cellY = sourceY + offsetY;
      if (cellY < 0 || cellY >= gridRows) continue;
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        const cellX = sourceX + offsetX;
        if (cellX < 0 || cellX >= gridColumns) continue;
        callback(cellY * gridColumns + cellX);
      }
    }
  };
  for (let boundaryIndex = 0; boundaryIndex < boundary.count; boundaryIndex += 1) {
    forEachSupportCell(boundaryIndex, (cell) => {
      if (cellCounts[cell] === 4294967295) {
        throw new RangeError("Canonical Akinci boundary cell count exceeds u32");
      }
      cellCounts[cell] += 1;
    });
  }
  let maximumCellOccupancy = 1;
  for (const count of cellCounts) maximumCellOccupancy = Math.max(maximumCellOccupancy, count);
  const boundaryEntryOffset = surfaceEntryCount;
  const gridWordOffset = (boundaryEntryOffset + boundary.count) * 4;
  const gridStrideWords = maximumCellOccupancy + 1;
  const requiredWords = gridWordOffset + gridCellCount * gridStrideWords;
  const byteLength = Math.ceil(requiredWords / 4) * 16;
  if (!Number.isSafeInteger(requiredWords) || !Number.isSafeInteger(byteLength) || byteLength > maximumBufferBytes) {
    throw new RangeError("Canonical Akinci solid packet exceeds this GPU device limit");
  }
  const bytes = new ArrayBuffer(byteLength);
  const floats = new Float32Array(bytes);
  const integers = new Uint32Array(bytes);
  floats.set(surfaceVertices);
  for (let boundaryIndex = 0; boundaryIndex < boundary.count; boundaryIndex += 1) {
    const offset = (boundaryEntryOffset + boundaryIndex) * 4;
    const values = [
      boundary.positions[boundaryIndex * 3],
      boundary.positions[boundaryIndex * 3 + 2],
      boundary.volumes[boundaryIndex]
    ];
    if (!values.every((value) => Number.isFinite(Math.fround(value))) || Math.fround(values[2]) <= 0) {
      throw new RangeError("Canonical Akinci boundary must lower to finite positive f32 data");
    }
    floats[offset] = values[0];
    floats[offset + 1] = values[1];
    floats[offset + 2] = values[2];
    integers[offset + 3] = 0;
  }
  integers.fill(4294967295, gridWordOffset, requiredWords);
  for (let cell = 0; cell < gridCellCount; cell += 1) {
    const offset = gridWordOffset + cell * gridStrideWords;
    integers[offset] = cellCounts[cell];
  }
  const cellCursors = new Uint32Array(gridCellCount);
  for (let boundaryIndex = 0; boundaryIndex < boundary.count; boundaryIndex += 1) {
    forEachSupportCell(boundaryIndex, (cell) => {
      const slot = cellCursors[cell];
      cellCursors[cell] += 1;
      integers[gridWordOffset + cell * gridStrideWords + slot + 1] = boundaryIndex;
    });
  }
  const stateHash = hashSolidGpuPacket(bytes, [
    surfaceVertexCount,
    boundaryEntryOffset,
    boundary.count,
    gridWordOffset,
    gridStrideWords,
    gridColumns,
    gridRows
  ]);
  return Object.freeze({
    kind: "liquid-solid-gpu-packet-reference:v1",
    bytes,
    stateHash,
    surfaceVertexCount,
    boundaryEntryOffset,
    boundaryParticleCount: boundary.count,
    gridWordOffset,
    gridStrideWords,
    gridColumns,
    gridRows,
    maximumCellOccupancy
  });
}
async function createLiquidParticleWorldGpuRuntime(deviceArgument, options = {}) {
  const device = requireDevice(deviceArgument);
  const seed = options.initialState ?? createLiquidParticleWorldGpuSeedReference(options);
  const resetBytes = seed.bytes.slice(0);
  const { policy } = seed;
  const supportRadius = seed.supportRadius;
  const gridColumns = Math.ceil(
    (policy.worldMaximum[0] - policy.worldMinimum[0]) / supportRadius
  );
  const gridRows = Math.ceil(
    (policy.worldMaximum[1] - policy.worldMinimum[1]) / supportRadius
  );
  const telemetryAtomicCount = LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.atomicCount;
  const spatialGrid = createDynamicParticleGridGpuPlan({
    particleCapacity: seed.count,
    maximumParticlesPerCell: policy.maximumParticlesPerCell,
    expectedParticlesPerCell: 4,
    telemetryAtomicCount
  });
  const gridCellCount = spatialGrid.bucketCapacity;
  const cellCountsAtomicCount = spatialGrid.countAtomicCount;
  const cellItemCount = spatialGrid.itemCapacity;
  if (!Number.isSafeInteger(gridCellCount) || !Number.isSafeInteger(cellCountsAtomicCount) || !Number.isSafeInteger(cellItemCount)) {
    throw new RangeError("Liquid particle spatial grid exceeds safe buffer indexing");
  }
  const maximumDispatch = device.limits?.maxComputeWorkgroupsPerDimension ?? Number.MAX_SAFE_INTEGER;
  for (const [name, count] of [
    ["primary", seed.count],
    ["grid", gridCellCount],
    ["grid storage", cellItemCount],
    ["diffuse", policy.diffuseCapacity]
  ]) {
    if (ceilDiv(count, 128) > maximumDispatch) {
      throw new RangeError(`Liquid ${name} dispatch exceeds this GPU device limit`);
    }
  }
  const maximumBufferBytes = Math.min(
    device.limits?.maxBufferSize ?? Number.MAX_SAFE_INTEGER,
    device.limits?.maxStorageBufferBindingSize ?? Number.MAX_SAFE_INTEGER
  );
  for (const [name, size] of [
    ["cell counts and telemetry", cellCountsAtomicCount * 4],
    ["cell items", cellItemCount * 4]
  ]) {
    if (!Number.isSafeInteger(size) || size > maximumBufferBytes) {
      throw new RangeError(`Liquid ${name} buffer exceeds this GPU device limit`);
    }
  }
  const solidGpuPacket = options.solidPacket ?? createLiquidParticleWorldGpuSolidPacketReference(seed, {
    gridColumns,
    gridRows,
    maximumBufferBytes
  });
  for (const [name, size] of [
    ["primary particles", seed.bytes.byteLength],
    ["cell counts and telemetry", cellCountsAtomicCount * 4],
    ["cell items", cellItemCount * 4],
    ["diffuse particles", policy.diffuseCapacity * LIQUID_PARTICLE_WORLD_GPU_ABI.diffuseStrideBytes],
    ["diffuse activity", policy.diffuseCapacity * 4],
    ["diffuse render", policy.diffuseCapacity * LIQUID_PARTICLE_WORLD_GPU_ABI.diffuseRenderStrideBytes],
    ["Transport/Akinci solid packet", solidGpuPacket.bytes.byteLength]
  ]) {
    if (!Number.isSafeInteger(size) || size > maximumBufferBytes) {
      throw new RangeError(`Liquid ${name} buffer exceeds this GPU device limit`);
    }
  }
  const storage = GPUBufferUsage.STORAGE;
  const copyDst = GPUBufferUsage.COPY_DST;
  const copySrc = GPUBufferUsage.COPY_SRC;
  const particleBuffer = createBuffer(
    device,
    "VKF Liquid primary particles",
    seed.bytes.byteLength,
    storage | copyDst | copySrc,
    new Uint8Array(seed.bytes)
  );
  const cellCountsBuffer = createBuffer(
    device,
    "VKF Liquid cell counts + telemetry",
    cellCountsAtomicCount * 4,
    storage | copyDst | copySrc
  );
  const cellItemsBuffer = createBuffer(
    device,
    "VKF Liquid cell items",
    spatialGrid.bytes.items,
    storage | copyDst
  );
  device.queue.writeBuffer(cellItemsBuffer, 0, new Uint32Array(cellItemCount).fill(4294967295));
  const diffuseStrideBytes = 32;
  const diffuseBuffer = createBuffer(
    device,
    "VKF Liquid diffuse particles",
    policy.diffuseCapacity * diffuseStrideBytes,
    storage | copyDst
  );
  const diffuseActiveBuffer = createBuffer(
    device,
    "VKF Liquid diffuse activity",
    policy.diffuseCapacity * 4,
    storage | copyDst
  );
  const diffuseRenderBuffer = createBuffer(
    device,
    "VKF Liquid diffuse render",
    policy.diffuseCapacity * 16,
    storage | copyDst | copySrc
  );
  const surfaceBuffer = createBuffer(
    device,
    "VKF Transport/Akinci solid packet",
    solidGpuPacket.bytes.byteLength,
    storage,
    new Uint8Array(solidGpuPacket.bytes)
  );
  const paramsBuffer = createBuffer(
    device,
    "VKF Liquid world parameters",
    LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes,
    GPUBufferUsage.UNIFORM | copyDst
  );
  const diffuseParamsBuffer = createBuffer(
    device,
    "VKF Liquid diffuse batch parameters",
    LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes,
    GPUBufferUsage.UNIFORM | copyDst
  );
  const shader = device.createShaderModule({
    label: "VKF 2D Liquid particle world GPU specialization",
    code: options.shaderSource ?? LIQUID_PARTICLE_WORLD_GPU_WGSL + SWEPT_WHEEL_CONTACT_WGSL + PREVENTIVE_PARTICLE_CONTACT_WGSL + LIQUID_PRESSURE_GEOMETRY_CACHE_WGSL
  });
  if (typeof shader.getCompilationInfo === "function") {
    const compilation = await shader.getCompilationInfo();
    const errors = compilation.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(errors.map((message) => `line ${message.lineNum}:${message.linePos} ${message.message}`).join("\n"));
    }
  }
  const computeVisibility = GPUShaderStage.COMPUTE;
  const layout = device.createBindGroupLayout({
    label: "VKF Liquid particle world compute bindings",
    entries: [
      { binding: 0, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 1, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 2, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 3, visibility: computeVisibility, buffer: { type: "uniform" } },
      { binding: 4, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 5, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 6, visibility: computeVisibility, buffer: { type: "storage" } },
      { binding: 7, visibility: computeVisibility, buffer: { type: "read-only-storage" } }
    ]
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const entryPoints = [
    "predict",
    "clear_cells",
    "fill_cells",
    "divergence_lambda",
    "density_lambda",
    "apply_pressure",
    "classify_and_filter",
    "apply_filter",
    "update_compressibility",
    "update_compressibility_and_advect",
    "update_diffuse_and_render",
    "sweep_wheel"
  ];
  if (typeof device.pushErrorScope === "function") device.pushErrorScope("validation");
  let pipelineEntries;
  try {
    pipelineEntries = await Promise.all(entryPoints.map(async (entryPoint) => [
      entryPoint,
      await createCheckedGpuPipeline(device, "compute", {
        label: `VKF Liquid ${entryPoint}`,
        layout: pipelineLayout,
        compute: { module: shader, entryPoint }
      })
    ]));
  } finally {
    if (typeof device.popErrorScope === "function") {
      const validationError = await device.popErrorScope();
      if (validationError) throw new Error(validationError.message);
    }
  }
  const pipelines = Object.fromEntries(pipelineEntries);
  const preventivePipelines = {};
  let pressureGeometryBuffer = null, pressureGeometryGroup = null, pressureGeometryBindGroup = null;
  const pressureGeometryPipelines = {};
  if (options.preventiveContact) {
    const r = options.preventiveContact;
    const guardedLayout = device.createPipelineLayout({ bindGroupLayouts: [layout, r.emptyLayout, r.forceLayout] });
    await Promise.all(["predict", "divergence_lambda", "density_lambda", "apply_pressure", "classify_and_filter", "apply_filter", "update_compressibility", "audit_predicted"].map(async (name) => {
      preventivePipelines[name] = await createCheckedGpuPipeline(device, "compute", { label: "VKF liquid guarded forces", layout: guardedLayout, compute: { module: shader, entryPoint: `preventive_${name}` } });
    }));
    if (options.forceGeometryCaching) {
      const bytes = liquidPressureGeometryCacheByteLength(seed.count);
      if (!Number.isSafeInteger(bytes) || bytes > Math.min(device.limits?.maxBufferSize ?? Infinity, device.limits?.maxStorageBufferBindingSize ?? Infinity)) throw new Error("Pressure geometry cache exceeds this GPU binding; compact batched caching is required");
      pressureGeometryBuffer = createBuffer(device, "VKF one-law-step pressure geometry", bytes, GPUBufferUsage.STORAGE);
      const cacheLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: computeVisibility, buffer: { type: "uniform" } }, { binding: 4, visibility: computeVisibility, buffer: { type: "storage" } }, { binding: 11, visibility: computeVisibility, buffer: { type: "storage" } }] });
      const reducedLayout = device.createBindGroupLayout({ entries: [0, 1, 2, 3, 7].map((binding) => ({ binding, visibility: computeVisibility, buffer: { type: binding === 3 ? "uniform" : binding === 7 ? "read-only-storage" : "storage" } })) });
      pressureGeometryGroup = device.createBindGroup({ layout: cacheLayout, entries: [[0, r.uniform], [4, r.control], [11, pressureGeometryBuffer]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
      pressureGeometryBindGroup = device.createBindGroup({ layout: reducedLayout, entries: [[0, particleBuffer], [1, cellCountsBuffer], [2, cellItemsBuffer], [3, paramsBuffer], [7, surfaceBuffer]].map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
      const cachePipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [reducedLayout, r.emptyLayout, cacheLayout] });
      for (const name of [
        "cache_pressure_geometry",
        "cached_divergence_lambda",
        "cached_density_lambda",
        "cached_apply_pressure",
        "preventive_cache_pressure_geometry",
        "preventive_cached_divergence_lambda",
        "preventive_cached_density_lambda",
        "preventive_cached_apply_pressure"
      ]) {
        const pipeline = await createOptionalGpuPipeline(device, "compute", { label: "VKF optional pressure geometry cache", layout: cachePipelineLayout, compute: { module: shader, entryPoint: name } });
        if (!pipeline) {
          pressureGeometryBuffer.destroy();
          pressureGeometryBuffer = null;
          pressureGeometryGroup = null;
          pressureGeometryBindGroup = null;
          break;
        }
        pressureGeometryPipelines[name] = pipeline;
      }
    }
  }
  const bindGroup = device.createBindGroup({ layout, entries: [
    { binding: 0, resource: { buffer: particleBuffer } },
    { binding: 1, resource: { buffer: cellCountsBuffer } },
    { binding: 2, resource: { buffer: cellItemsBuffer } },
    { binding: 3, resource: { buffer: paramsBuffer } },
    { binding: 4, resource: { buffer: diffuseBuffer } },
    { binding: 5, resource: { buffer: diffuseActiveBuffer } },
    { binding: 6, resource: { buffer: diffuseRenderBuffer } },
    { binding: 7, resource: { buffer: surfaceBuffer } }
  ] });
  const diffuseBindGroup = device.createBindGroup({ layout, entries: [
    { binding: 0, resource: { buffer: particleBuffer } },
    { binding: 1, resource: { buffer: cellCountsBuffer } },
    { binding: 2, resource: { buffer: cellItemsBuffer } },
    { binding: 3, resource: { buffer: diffuseParamsBuffer } },
    { binding: 4, resource: { buffer: diffuseBuffer } },
    { binding: 5, resource: { buffer: diffuseActiveBuffer } },
    { binding: 6, resource: { buffer: diffuseRenderBuffer } },
    { binding: 7, resource: { buffer: surfaceBuffer } }
  ] });
  let frameIndex = 0;
  let wheelAngle = 0;
  let wheelAngularVelocity = 0;
  const wheelCenter = Object.freeze(options.geometry?.center ?? [0, 0.32]);
  const paramsBytes = new ArrayBuffer(LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes);
  const wheelSweepBuffer = createBuffer(
    device,
    "VKF reusable wheel sweep parameters",
    LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes * 2,
    GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
  );
  const maximumMovingSteps = 16;
  const wheelStepBuffer = createBuffer(
    device,
    "VKF moving wheel substep parameters",
    LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes * maximumMovingSteps,
    GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
  );
  const diffuseParamsBytes = new ArrayBuffer(LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes);
  const paramsU32 = new Uint32Array(paramsBytes);
  const paramsF32 = new Float32Array(paramsBytes);
  const updateParams = (timeStep) => {
    paramsU32.set([
      seed.count,
      spatialGrid.bucketCapacity,
      1,
      policy.maximumParticlesPerCell
    ], 0);
    paramsU32.set([
      policy.diffuseCapacity,
      seed.boundaryPacket.segmentCount,
      solidGpuPacket.boundaryParticleCount,
      solidGpuPacket.maximumCellOccupancy
    ], 4);
    paramsF32.set([...policy.worldMinimum, ...policy.worldMaximum], 8);
    paramsF32.set([
      timeStep,
      policy.particleSpacing,
      supportRadius,
      seed.particleMass
    ], 12);
    paramsF32.set([
      policy.restDensity,
      policy.divergenceTolerance,
      policy.densityTolerance,
      policy.viscosity
    ], 16);
    paramsF32.set([...policy.gravity, policy.jacobiRelaxation, policy.bulkModulus], 20);
    paramsF32.set([
      wheelAngle,
      wheelAngularVelocity,
      wheelCenter[0],
      wheelCenter[1]
    ], 24);
    paramsF32.set([
      seed.boundaryPacket.minimumX,
      seed.boundaryPacket.uniformStepX,
      policy.diffuseEmissionRate,
      seed.boundaryPacket.maximumUniformXError
    ], 28);
    device.queue.writeBuffer(paramsBuffer, 0, paramsBytes);
  };
  const updateDiffuseParams = (timeStep) => {
    new Uint8Array(diffuseParamsBytes).set(new Uint8Array(paramsBytes));
    new Float32Array(diffuseParamsBytes)[12] = timeStep;
    device.queue.writeBuffer(diffuseParamsBuffer, 0, diffuseParamsBytes);
  };
  const dispatch = (pass, name, count) => {
    pass.setPipeline(pipelines[name]);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(ceilDiv(count, 128));
  };
  const buildGrid = (pass) => {
    dispatch(pass, "clear_cells", gridCellCount);
    dispatch(pass, "fill_cells", seed.count);
  };
  let gridReady = false;
  const encodeFixedStep = (pass) => {
    const cached = (name) => {
      pass.setPipeline(pressureGeometryPipelines[name]);
      pass.setBindGroup(0, pressureGeometryBindGroup);
      pass.setBindGroup(2, pressureGeometryGroup);
      pass.dispatchWorkgroups(ceilDiv(seed.count, 128));
    };
    if (pressureGeometryBuffer) cached("cache_pressure_geometry");
    const pressure = (name) => pressureGeometryBuffer ? cached(`cached_${name}`) : dispatch(pass, name, seed.count);
    for (let iteration = 0; iteration < policy.divergenceIterations; iteration += 1) {
      pressure("divergence_lambda");
      pressure("apply_pressure");
    }
    dispatch(pass, "predict", seed.count);
    dispatch(pass, "classify_and_filter", seed.count);
    dispatch(pass, "apply_filter", seed.count);
    for (let iteration = 0; iteration < policy.densityIterations; iteration += 1) {
      pressure("density_lambda");
      pressure("apply_pressure");
    }
    dispatch(pass, "update_compressibility_and_advect", seed.count);
    buildGrid(pass);
  };
  const stepMany = (encoder, count, timeStep = policy.timeStep) => {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError("Liquid GPU step count must be a nonnegative safe integer");
    }
    if (timeStep !== policy.timeStep) {
      throw new RangeError("Liquid GPU steps use the fixed policy time step");
    }
    if (count === 0) return;
    updateParams(timeStep);
    updateDiffuseParams(timeStep * count);
    const pass = encoder.beginComputePass({ label: `VKF Liquid particle world ${count}-step batch` });
    if (!gridReady) buildGrid(pass);
    for (let index = 0; index < count; index += 1) encodeFixedStep(pass);
    pass.setPipeline(pipelines.update_diffuse_and_render);
    pass.setBindGroup(0, diffuseBindGroup);
    pass.dispatchWorkgroups(ceilDiv(policy.diffuseCapacity, 128));
    pass.end();
    gridReady = true;
    frameIndex += count;
  };
  const step = (encoder, timeStep = policy.timeStep) => stepMany(encoder, 1, timeStep);
  const stepMovingWheel = (encoder, count, motionFrame) => {
    if (!Number.isInteger(count) || count < 1 || count > maximumMovingSteps) {
      throw new RangeError("Moving wheel batch must contain one through 16 fixed steps");
    }
    if (!(motionFrame?.substeps instanceof Float64Array) || motionFrame.substeps.length !== count * 4 || !Number.isFinite(motionFrame.advanced)) {
      throw new TypeError("Moving rigid boundary needs a compiled World trajectory");
    }
    updateParams(policy.timeStep);
    updateDiffuseParams(motionFrame.advanced);
    const stride = LIQUID_PARTICLE_WORLD_GPU_ABI.parameterBytes;
    const substepBytes = new ArrayBuffer(stride * count);
    const bytes = new Uint8Array(substepBytes);
    for (let index = 0; index < count; index += 1) {
      const offset = index * stride;
      bytes.set(new Uint8Array(paramsBytes), offset);
      const fields = new Float32Array(substepBytes, offset, stride / 4);
      const motion = index * 4;
      fields[24] = motionFrame.substeps[motion + 3];
      fields[25] = motionFrame.substeps[motion + 2];
      fields.set([
        motionFrame.substeps[motion],
        motionFrame.substeps[motion + 1],
        motionFrame.substeps[motion + 2],
        policy.timeStep
      ], 32);
    }
    device.queue.writeBuffer(wheelStepBuffer, 0, substepBytes);
    for (let index = 0; index < count; index += 1) {
      encoder.copyBufferToBuffer(wheelStepBuffer, index * stride, paramsBuffer, 0, stride);
      const pass = encoder.beginComputePass({ label: "VKF continuously moving wheel and liquid substep" });
      dispatch(pass, "sweep_wheel", seed.count);
      buildGrid(pass);
      encodeFixedStep(pass);
      pass.end();
    }
    const diffuse = encoder.beginComputePass({ label: "VKF moving liquid embedding state" });
    diffuse.setPipeline(pipelines.update_diffuse_and_render);
    diffuse.setBindGroup(0, diffuseBindGroup);
    diffuse.dispatchWorkgroups(ceilDiv(policy.diffuseCapacity, 128));
    diffuse.end();
    gridReady = true;
    frameIndex += count;
  };
  const predictForces = (encoder) => {
    const r = options.preventiveContact;
    if (!r) throw new Error("Preventive contact resources are required");
    encoder.copyBufferToBuffer(r.uniform, 80, paramsBuffer, 48, 4);
    encoder.copyBufferToBuffer(r.control, 4, paramsBuffer, 96, 4);
    encoder.copyBufferToBuffer(r.control, 12, paramsBuffer, 100, 4);
    const pass = encoder.beginComputePass({ label: "VKF liquid force prediction, positions unchanged" });
    if (r.forceIndirect) {
      for (const name of ["clear_cells", "fill_cells"]) {
        pass.setPipeline(pipelines[name]);
        pass.setBindGroup(0, bindGroup);
        pass.dispatchWorkgroupsIndirect(r.dispatchArgs, name === "fill_cells" ? 36 : 48);
      }
    } else buildGrid(pass);
    gridReady = true;
    pass.setBindGroup(0, bindGroup);
    pass.setBindGroup(1, r.emptyGroup);
    pass.setBindGroup(2, r.forceGroup);
    const run = (name) => {
      pass.setPipeline(preventivePipelines[name]);
      if (r.forceIndirect) pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 36);
      else pass.dispatchWorkgroups(ceilDiv(seed.count, 128));
    };
    const cached = (name) => {
      pass.setPipeline(pressureGeometryPipelines[name]);
      pass.setBindGroup(0, pressureGeometryBindGroup);
      pass.setBindGroup(2, pressureGeometryGroup);
      if (r.forceIndirect) pass.dispatchWorkgroupsIndirect(r.dispatchArgs, 36);
      else pass.dispatchWorkgroups(ceilDiv(seed.count, 128));
    };
    if (pressureGeometryBuffer) cached("preventive_cache_pressure_geometry");
    const pressure = (name) => {
      if (pressureGeometryBuffer) cached(`preventive_cached_${name}`);
      else run(name);
    };
    for (let i = 0; i < policy.divergenceIterations; i++) {
      pressure("divergence_lambda");
      pressure("apply_pressure");
    }
    pass.setBindGroup(0, bindGroup);
    pass.setBindGroup(2, r.forceGroup);
    run("predict");
    run("classify_and_filter");
    run("apply_filter");
    for (let i = 0; i < policy.densityIterations; i++) {
      pressure("density_lambda");
      pressure("apply_pressure");
    }
    pass.setBindGroup(0, bindGroup);
    pass.setBindGroup(2, r.forceGroup);
    run("update_compressibility");
    run("audit_predicted");
    pass.end();
  };
  const publishParticles = (encoder) => {
    const r = options.preventiveContact;
    if (r?.hasRepresentationClock) {
      encoder.copyBufferToBuffer(r.control, 224, paramsBuffer, 48, 4);
      encoder.copyBufferToBuffer(r.control, 4, paramsBuffer, 96, 4);
      encoder.copyBufferToBuffer(r.control, 12, paramsBuffer, 100, 4);
    }
    const pass = encoder.beginComputePass({ label: "VKF accepted liquid representation" });
    buildGrid(pass);
    dispatch(pass, "update_diffuse_and_render", policy.diffuseCapacity);
    pass.end();
    gridReady = true;
  };
  const sweepWheel = (encoder, motionFrame) => {
    if (!motionFrame?.changed || !Number.isFinite(motionFrame.fromAngle) || !Number.isFinite(motionFrame.delta) || !Number.isFinite(motionFrame.sweepAngularVelocity) || !Number.isFinite(motionFrame.sweepDuration)) {
      throw new TypeError("Rigid boundary sweep needs a compiled World trajectory");
    }
    updateParams(policy.timeStep);
    const base = paramsBytes.slice(0), motion = paramsBytes.slice(0);
    new Float32Array(motion).set([
      motionFrame.fromAngle,
      motionFrame.delta,
      motionFrame.sweepAngularVelocity,
      motionFrame.sweepDuration
    ], 32);
    device.queue.writeBuffer(wheelSweepBuffer, 0, motion);
    device.queue.writeBuffer(wheelSweepBuffer, base.byteLength, base);
    encoder.copyBufferToBuffer(wheelSweepBuffer, 0, paramsBuffer, 0, base.byteLength);
    const pass = encoder.beginComputePass({ label: "Swept rigid baffles" });
    dispatch(pass, "sweep_wheel", seed.count);
    pass.end();
    gridReady = false;
    encoder.copyBufferToBuffer(wheelSweepBuffer, base.byteLength, paramsBuffer, 0, base.byteLength);
  };
  const telemetryByteOffset = spatialGrid.telemetryByteOffset;
  const telemetryByteLength = telemetryAtomicCount * 4;
  const telemetryZero = new Uint32Array(telemetryAtomicCount);
  const resetTelemetry = () => {
    device.queue.writeBuffer(cellCountsBuffer, telemetryByteOffset, telemetryZero);
  };
  const readTelemetry = async () => {
    const readback = device.createBuffer({
      label: "VKF Liquid telemetry readback",
      size: telemetryByteLength,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    });
    try {
      const encoder = device.createCommandEncoder({ label: "VKF Liquid telemetry copy" });
      encoder.copyBufferToBuffer(
        cellCountsBuffer,
        telemetryByteOffset,
        readback,
        0,
        telemetryByteLength
      );
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const words = new Uint32Array(readback.getMappedRange().slice(0));
      const speedBits = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakSpeedSquaredBits];
      const peakSpeedSquared = new Float32Array(new Uint32Array([speedBits]).buffer)[0];
      const postContactSpeedBits = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakPredictedOrPostContactSpeedSquaredBits];
      const peakPredictedOrPostContactSpeedSquared = new Float32Array(
        new Uint32Array([postContactSpeedBits]).buffer
      )[0];
      const decodePositiveFloat = (index) => new Float32Array(
        new Uint32Array([words[index]]).buffer
      )[0];
      const peakFastInverseDenominator = decodePositiveFloat(
        LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakFastInverseDenominatorBits
      );
      const peakFastDensityError = decodePositiveFloat(
        LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakFastDensityErrorBits
      );
      const nonFiniteFlag = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.nonFiniteFlag];
      const peakCellOccupancy = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakCellOccupancy];
      const gridOverflow = peakCellOccupancy > policy.maximumParticlesPerCell;
      const occupiedBucketEvents = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.occupiedBucketEvents];
      const activeCellEvents = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.activeCellEvents];
      const gridHashCollisionEvents = activeCellEvents - occupiedBucketEvents;
      const pressureCacheFallbackEvents = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.pressureCacheFallbackEvents];
      const contactBudgetExhaustedReceipt = words[LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.contactBudgetExhaustedReceipt];
      const contactBudgetExhausted = contactBudgetExhaustedReceipt !== 0;
      const contactBudgetExhaustedPhase = !contactBudgetExhausted ? null : (contactBudgetExhaustedReceipt & 2147483648) === 0 ? "primary" : "diffuse";
      const contactBudgetExhaustedReason = !contactBudgetExhausted ? null : contactBudgetExhaustedReceipt >>> 28 & 7;
      const contactBudgetExhaustedIndex = !contactBudgetExhausted ? null : (contactBudgetExhaustedReceipt & 268435455) - 1;
      return Object.freeze({
        kind: "liquid-particle-world-gpu-telemetry:v1",
        frameIndex,
        peakSpeedSquared,
        peakSpeed: Math.sqrt(peakSpeedSquared),
        peakPredictedOrPostContactSpeedSquared,
        peakPredictedOrPostContactSpeed: Math.sqrt(peakPredictedOrPostContactSpeedSquared),
        peakSweepSpeed: Math.sqrt(decodePositiveFloat(
          LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakSweepSpeedSquaredBits
        )),
        peakPressureSpeed: Math.sqrt(decodePositiveFloat(
          LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakPressureSpeedSquaredBits
        )),
        peakSweepAddedSpeed: decodePositiveFloat(
          LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakSweepAddedSpeedBits
        ),
        peakPreSweepSpeed: Math.sqrt(decodePositiveFloat(
          LIQUID_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakPreSweepSpeedSquaredBits
        )),
        minimumFastDenominator: peakFastInverseDenominator > 0 ? 1 / peakFastInverseDenominator : null,
        peakFastDensityError,
        nonFinite: nonFiniteFlag !== 0,
        nonFiniteFlag,
        peakCellOccupancy,
        gridOverflow,
        occupiedBucketEvents,
        activeCellEvents,
        gridHashCollisionEvents,
        gridAuditComplete: !gridOverflow,
        pressureCacheFallbackEvents,
        contactBudgetExhausted,
        contactBudgetExhaustedReceipt,
        contactBudgetExhaustedPhase,
        contactBudgetExhaustedReason,
        contactBudgetExhaustedIndex,
        raw: Object.freeze(Array.from(words))
      });
    } finally {
      if (readback.mapState === "mapped") readback.unmap();
      readback.destroy();
    }
  };
  const reset = () => {
    gridReady = false;
    device.queue.writeBuffer(particleBuffer, 0, resetBytes);
    device.queue.writeBuffer(
      diffuseActiveBuffer,
      0,
      new Uint8Array(policy.diffuseCapacity * 4)
    );
    device.queue.writeBuffer(
      diffuseRenderBuffer,
      0,
      new Uint8Array(policy.diffuseCapacity * 16)
    );
    resetTelemetry();
    frameIndex = 0;
    updateParams(policy.timeStep);
  };
  const setWheel = ({
    angle = wheelAngle,
    angularVelocity = wheelAngularVelocity
  } = {}) => {
    if (!Number.isFinite(angle) || !Number.isFinite(angularVelocity)) {
      throw new TypeError("Liquid wheel state requires finite angle and angularVelocity");
    }
    wheelAngle = angle;
    wheelAngularVelocity = angularVelocity;
    updateParams(policy.timeStep);
  };
  const destroy = () => {
    for (const buffer of [
      particleBuffer,
      cellCountsBuffer,
      cellItemsBuffer,
      diffuseBuffer,
      diffuseActiveBuffer,
      diffuseRenderBuffer,
      surfaceBuffer,
      paramsBuffer,
      diffuseParamsBuffer,
      wheelSweepBuffer,
      wheelStepBuffer
    ]) {
      buffer.destroy();
    }
    pressureGeometryBuffer?.destroy();
  };
  reset();
  return Object.freeze({
    kind: "liquid-particle-world-gpu-runtime:v1",
    device,
    policy,
    seed,
    abi: LIQUID_PARTICLE_WORLD_GPU_ABI,
    particleBuffer,
    diffuseRenderBuffer,
    surfaceBuffer,
    paramsBuffer,
    boundaryPacket: seed.boundaryPacket,
    solidBoundary: seed.solidBoundary,
    solidGpuPacket,
    contactBoundaryStateHash: seed.boundaryPacket.stateHash,
    solidPhysicsStateHash: solidGpuPacket.stateHash,
    primaryCount: seed.count,
    diffuseCapacity: policy.diffuseCapacity,
    gridCellCount,
    spatialGrid,
    pipelines: Object.freeze(pipelines),
    pressureGeometryCacheBytes: pressureGeometryBuffer?.size ?? 0,
    step,
    stepMany,
    stepMovingWheel,
    sweepWheel,
    predictForces,
    publishParticles,
    telemetry: Object.freeze({
      buffer: cellCountsBuffer,
      byteOffset: telemetryByteOffset,
      byteLength: telemetryByteLength,
      ...LIQUID_PARTICLE_WORLD_GPU_TELEMETRY
    }),
    readTelemetry,
    resetTelemetry,
    reset,
    setWheel,
    wheel: Object.freeze({
      center: wheelCenter,
      radius: options.geometry?.radius ?? 0.5,
      barHalfWidth: options.geometry?.half_width ?? 0.012
    }),
    destroy,
    get frameIndex() {
      return frameIndex;
    }
  });
}

// runtime-wheel-44/vf-sand-material-state.mjs
function sandCapillaryCohesion(wetness) {
  if (!Number.isFinite(wetness) || wetness < 0 || wetness > 1)
    throw new RangeError("Sand wetness must be between zero and one");
  return Math.min(1, 6.75 * wetness * (1 - wetness) ** 2);
}
function sandConstitutiveState(wetness, grainRadius = 75e-4) {
  const cohesion = sandCapillaryCohesion(wetness);
  if (!Number.isFinite(grainRadius) || grainRadius <= 0)
    throw new RangeError("Effective grain radius must be positive");
  return Object.freeze({
    wetness,
    cohesion,
    // Physical guide particles stand for many grains: a short bridge range
    // captures unresolved capillary contacts without long-range attraction.
    bridgeFraction: 0.12 * cohesion,
    cohesionAcceleration: 40 * cohesion * 75e-4 / grainRadius,
    frictionBoost: 0.18 * cohesion
  });
}

// runtime-wheel-44/vf-physics-granular-core-reference.mjs
var finiteUnit = (name, value, { allowZero = true } = {}) => {
  if (!Number.isFinite(value) || value < 0 || value > 1 || !allowZero && value === 0) {
    throw new RangeError(`${name} must be ${allowZero ? "from zero through one" : "positive through one"}`);
  }
  return value;
};
function createCohesionlessGranularContactLawReference({
  friction,
  rollingResistance = 0,
  restitution,
  stiffness = 0,
  damping = 0
}) {
  finiteUnit("granular friction", friction);
  finiteUnit("granular rolling resistance", rollingResistance);
  finiteUnit("granular restitution", restitution);
  if (!Number.isFinite(stiffness) || stiffness < 0) throw new RangeError("granular stiffness must be nonnegative");
  if (!Number.isFinite(damping) || damping < 0) throw new RangeError("granular damping must be nonnegative");
  return Object.freeze({ cohesion: 0, friction, rollingResistance, restitution, stiffness, damping });
}
function createGranularStateReference({
  kind,
  seed,
  count,
  precision,
  includeIds = false,
  gravity,
  timeStep,
  particleMass
}) {
  return createPhysicsStateBufferReference({
    kind,
    seed,
    count,
    precision,
    includeIds,
    gravity,
    timeStep,
    conserved: { name: "mass", perElement: particleMass },
    adapter: "cohesionless-dem"
  });
}
function enumerateGranularSphereContactPairsReference({
  positions,
  count,
  maximumDiameter,
  radiusAt
}) {
  if (!(positions instanceof Float32Array || positions instanceof Float64Array) || !Number.isInteger(count) || count < 1 || positions.length < count * 3) {
    throw new TypeError("granular contact positions and positive count required");
  }
  if (!Number.isFinite(maximumDiameter) || maximumDiameter <= 0) {
    throw new RangeError("granular maximum diameter must be positive");
  }
  if (typeof radiusAt !== "function") {
    throw new TypeError("granular contact radius accessor required");
  }
  const radii = new Float64Array(count);
  for (let index = 0; index < count; index += 1) {
    const radius = radiusAt(index);
    if (!Number.isFinite(radius) || radius <= 0 || radius * 2 > maximumDiameter) {
      throw new RangeError("granular contact radius must be positive and fit maximum diameter");
    }
    radii[index] = radius;
  }
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < count; index += 1) for (let axis = 0; axis < 3; axis += 1) {
    const value = positions[index * 3 + axis];
    if (!Number.isFinite(value)) throw new TypeError("granular contact positions must be finite");
    minimum[axis] = Math.min(minimum[axis], value);
    maximum[axis] = Math.max(maximum[axis], value);
  }
  const dimensions = minimum.map((value, axis) => Math.max(1, Math.floor((maximum[axis] - value) / maximumDiameter) + 1));
  const grid = createTransportSpatialGridReference({
    size: dimensions,
    cellSize: maximumDiameter,
    origin: minimum
  });
  const buckets = Array.from(
    { length: dimensions[0] * dimensions[1] * dimensions[2] },
    () => []
  );
  const pairs = [];
  for (let second = 0; second < count; second += 1) {
    const secondOffset = second * 3;
    const position = [...positions.subarray(secondOffset, secondOffset + 3)];
    const secondRadius = radii[second];
    for (const key of grid.neighborKeys(position)) for (const first of buckets[key]) {
      const firstOffset = first * 3;
      const firstRadius = radii[first];
      const dx = positions[secondOffset] - positions[firstOffset];
      const dy = positions[secondOffset + 1] - positions[firstOffset + 1];
      const dz = positions[secondOffset + 2] - positions[firstOffset + 2];
      const distance = Math.hypot(dx, dy, dz);
      const pairRadius = firstRadius + secondRadius;
      if (distance <= pairRadius) {
        pairs.push(Object.freeze({ first, second, distance, pairRadius }));
      }
    }
    buckets[grid.key(position)].push(second);
  }
  return Object.freeze(pairs);
}

// runtime-wheel-44/vf-granular-particle-world-gpu.mjs
var WORKGROUP_SIZE = 128;
var MAXIMUM_PARTICLE_AXIS_COUNT = 4096;
var MAXIMUM_PARTICLE_COUNT = 262144;
var MAXIMUM_SIGNED_CELL_AXIS_SPAN = 2147483645;
var GRANULAR_PARTICLE_WORLD_GPU_ABI = Object.freeze({
  particleStrideBytes: 32,
  parameterBytes: 144,
  telemetryAtomicCount: 8,
  particleFields: Object.freeze([
    "position",
    "velocity",
    "previous_position",
    "id",
    "contact_count"
  ])
});
var GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY = Object.freeze({
  atomicCount: GRANULAR_PARTICLE_WORLD_GPU_ABI.telemetryAtomicCount,
  fields: Object.freeze({
    peakSpeedSquaredBits: 0,
    nonFiniteFlag: 1,
    peakCellOccupancy: 2,
    gridOverflowCount: 3,
    maximumPenetrationBits: 4,
    maximumResidualPenetrationBits: 5,
    occupiedBucketEvents: 6,
    activeCellEvents: 7
  })
});
var GRANULAR_PARTICLE_WORLD_GPU_POLICY = Object.freeze({
  dimension: 2,
  columns: 72,
  rows: 56,
  grainRadius: 4e-3,
  seedGap: 2e-3,
  seedMinimum: Object.freeze([-0.315, -0.08]),
  seed: 20903,
  particleDensity: 1600,
  gravity: Object.freeze([0, -9.82]),
  timeStep: 1 / 240,
  friction: 0.9,
  boundaryFriction: 0.78,
  rollingResistance: 0.2,
  restitution: 5e-3,
  projectionRelaxation: 0.98,
  contactIterations: 10,
  gridRebuildInterval: 1,
  contactSlop: 2e-6,
  linearDamping: 0.18,
  maximumParticlesPerCell: 16,
  worldMinimum: Object.freeze([-0.7, -0.22]),
  worldMaximum: Object.freeze([0.7, 0.86]),
  viewMinimum: Object.freeze([-0.62, -0.2]),
  viewMaximum: Object.freeze([0.62, 0.84]),
  openTop: false
});
var finiteF32 = (value) => Number.isFinite(value) && Number.isFinite(Math.fround(value));
function normalizeGranularParticleWorldGpuPolicy(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("Granular particle world policy overrides must be an object");
  }
  for (const key of Reflect.ownKeys(overrides)) {
    if (!Object.hasOwn(GRANULAR_PARTICLE_WORLD_GPU_POLICY, key)) {
      throw new TypeError(`Unknown policy key for Granular particle world: ${String(key)}`);
    }
  }
  const policy = { ...GRANULAR_PARTICLE_WORLD_GPU_POLICY, ...overrides };
  const finitePair2 = (name, value) => {
    if (!Array.isArray(value) || value.length !== 2 || !value.every(finiteF32)) {
      throw new TypeError(`Granular particle world ${name} must be a finite two-vector`);
    }
    return Object.freeze([...value]);
  };
  policy.gravity = finitePair2("gravity", overrides.gravity ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.gravity);
  policy.seedMinimum = finitePair2("seedMinimum", overrides.seedMinimum ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.seedMinimum);
  policy.worldMinimum = finitePair2("worldMinimum", overrides.worldMinimum ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.worldMinimum);
  policy.worldMaximum = finitePair2("worldMaximum", overrides.worldMaximum ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.worldMaximum);
  policy.viewMinimum = finitePair2("viewMinimum", overrides.viewMinimum ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.viewMinimum);
  policy.viewMaximum = finitePair2("viewMaximum", overrides.viewMaximum ?? GRANULAR_PARTICLE_WORLD_GPU_POLICY.viewMaximum);
  if (policy.dimension !== 2) {
    throw new RangeError("This GPU granular kernel specialization is two-dimensional; a 3D shader specialization must be generated from the shared Granular rules");
  }
  for (const name of [
    "columns",
    "rows",
    "contactIterations",
    "gridRebuildInterval",
    "maximumParticlesPerCell"
  ]) {
    if (!Number.isSafeInteger(policy[name]) || policy[name] < 1) {
      throw new RangeError(`Granular particle world ${name} must be a positive integer`);
    }
  }
  for (const name of ["columns", "rows"]) {
    if (policy[name] > MAXIMUM_PARTICLE_AXIS_COUNT) {
      throw new RangeError(`Granular particle world ${name} must be at most ` + MAXIMUM_PARTICLE_AXIS_COUNT);
    }
  }
  if (policy.contactIterations > 32) {
    throw new RangeError("Granular particle world contactIterations must be from 1 through 32");
  }
  if (policy.gridRebuildInterval > policy.contactIterations) {
    throw new RangeError("Granular gridRebuildInterval cannot exceed contactIterations");
  }
  if (policy.maximumParticlesPerCell > 64) {
    throw new RangeError("Granular maximumParticlesPerCell must be at most 64");
  }
  if (!Number.isSafeInteger(policy.seed) || policy.seed < 0 || policy.seed > 4294967295) {
    throw new RangeError("Granular particle world seed must be a u32");
  }
  for (const name of ["grainRadius", "particleDensity", "timeStep"]) {
    if (!finiteF32(policy[name]) || Math.fround(policy[name]) <= 0) {
      throw new RangeError(`Granular particle world ${name} must be positive`);
    }
  }
  for (const name of ["seedGap", "contactSlop", "linearDamping"]) {
    if (!finiteF32(policy[name]) || Math.fround(policy[name]) < 0) {
      throw new RangeError(`Granular particle world ${name} must be nonnegative`);
    }
  }
  for (const name of ["friction", "boundaryFriction", "rollingResistance", "restitution"]) {
    if (!finiteF32(policy[name]) || policy[name] < 0 || policy[name] > 1) {
      throw new RangeError(`Granular particle world ${name} must be from zero through one`);
    }
  }
  if (!finiteF32(policy.projectionRelaxation) || policy.projectionRelaxation <= 0 || policy.projectionRelaxation > 1) {
    throw new RangeError("Granular projectionRelaxation must be positive through one");
  }
  if (typeof policy.openTop !== "boolean") {
    throw new TypeError("Granular particle world openTop must be boolean");
  }
  for (let axis = 0; axis < 2; axis += 1) {
    if (!(policy.worldMinimum[axis] < policy.worldMaximum[axis])) {
      throw new RangeError("Granular particle world bounds must increase on every axis");
    }
    if (!(policy.viewMinimum[axis] < policy.viewMaximum[axis]) || policy.viewMinimum[axis] < policy.worldMinimum[axis] || policy.viewMaximum[axis] > policy.worldMaximum[axis]) {
      throw new RangeError("Granular particle view must increase and stay inside the world");
    }
  }
  const diameter = policy.grainRadius * 2;
  if (!finiteF32(diameter) || diameter >= Math.min(
    policy.worldMaximum[0] - policy.worldMinimum[0],
    policy.worldMaximum[1] - policy.worldMinimum[1]
  )) {
    throw new RangeError("Granular grain diameter must fit inside the world");
  }
  if (policy.contactSlop >= policy.grainRadius) {
    throw new RangeError("Granular contactSlop must be smaller than grainRadius");
  }
  const particleCount = policy.columns * policy.rows;
  if (!Number.isSafeInteger(particleCount) || particleCount > MAXIMUM_PARTICLE_COUNT) {
    throw new RangeError(`Granular particle count must be at most ${MAXIMUM_PARTICLE_COUNT}`);
  }
  const gridDimensions = policy.worldMaximum.map((maximum, axis) => Math.ceil((maximum - policy.worldMinimum[axis]) / diameter));
  for (const [axis, name] of ["columns", "rows"].entries()) {
    if (!Number.isSafeInteger(gridDimensions[axis]) || gridDimensions[axis] < 1 || gridDimensions[axis] > MAXIMUM_SIGNED_CELL_AXIS_SPAN) {
      throw new RangeError(`Granular signed cell ${name} span exceeds i32 indexing`);
    }
  }
  const spacing = diameter * (1 + policy.seedGap);
  const rowPitch = spacing * Math.sqrt(3) * 0.5;
  const maximumSeed = [
    policy.seedMinimum[0] + (policy.columns - 1) * spacing + spacing * 0.5,
    policy.seedMinimum[1] + (policy.rows - 1) * rowPitch
  ];
  for (let axis = 0; axis < 2; axis += 1) {
    const lower = policy.worldMinimum[axis] + policy.grainRadius;
    const upper = policy.worldMaximum[axis] - policy.grainRadius;
    if (policy.seedMinimum[axis] < lower || maximumSeed[axis] > upper) {
      throw new RangeError("Granular overlap-free seed extent must stay inside the world");
    }
  }
  return Object.freeze(policy);
}
function createGranularParticleWorldGpuSeedReference(options = {}) {
  const policy = normalizeGranularParticleWorldGpuPolicy(options);
  const diameter = policy.grainRadius * 2;
  const spacing = diameter * (1 + policy.seedGap);
  const rowPitch = spacing * Math.sqrt(3) * 0.5;
  const initialWheelAngle = 0.22;
  const contactRadius = policy.grainRadius + 0.012;
  const baffles = [
    [[0.5, 0], [0.35, 0]],
    [[0, 0.5], [0, 0.35]],
    [[-0.5, 0], [-0.35, 0]],
    [[0, -0.5], [0, -0.35]],
    [[-0.22, 0.175], [-0.075, 0.135]],
    [[0.075, -0.055], [0.215, -0.115]],
    [[-0.105, -0.25], [0.02, -0.155]]
  ];
  const rotate = ([x, y]) => [
    Math.cos(initialWheelAngle) * x - Math.sin(initialWheelAngle) * y,
    Math.sin(initialWheelAngle) * x + Math.cos(initialWheelAngle) * y
  ];
  const distanceToSegment = ([x, y], a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const along = Math.max(0, Math.min(
      1,
      ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-12)
    ));
    return Math.hypot(x - (a[0] + dx * along), y - (a[1] + dy * along));
  };
  const candidates = [];
  for (let row = 0; row < policy.rows; row += 1) {
    for (let column = 0; column < policy.columns; column += 1) {
      const point = [
        policy.seedMinimum[0] + column * spacing + (row & 1) * spacing * 0.5,
        policy.seedMinimum[1] + row * rowPitch
      ];
      if (Math.hypot(point[0], point[1] - 0.32) > 0.5 - contactRadius) continue;
      const overlapsBaffle = baffles.some(([localA, localB]) => {
        const rotatedA = rotate(localA);
        const rotatedB = rotate(localB);
        return distanceToSegment(
          point,
          [rotatedA[0], rotatedA[1] + 0.32],
          [rotatedB[0], rotatedB[1] + 0.32]
        ) < contactRadius;
      });
      if (!overlapsBaffle) candidates.push(point);
    }
  }
  const count = candidates.length;
  if (count < 1) throw new RangeError("Granular drum seed contains no valid grains");
  const particleMass = policy.particleDensity * Math.PI * policy.grainRadius ** 2;
  const contactLaw = createCohesionlessGranularContactLawReference({
    friction: policy.friction,
    rollingResistance: policy.rollingResistance,
    restitution: policy.restitution
  });
  const referenceState = createGranularStateReference({
    kind: "granular-particle-world-gpu-seed-state-reference:v1",
    seed: policy.seed,
    count,
    precision: "f32",
    includeIds: true,
    gravity: [policy.gravity[0], 0, policy.gravity[1]],
    timeStep: policy.timeStep,
    particleMass
  });
  const boundaryBox = createTransportBoxReference({
    minimum: [policy.worldMinimum[0], -policy.grainRadius, policy.worldMinimum[1]],
    maximum: [policy.worldMaximum[0], policy.grainRadius, policy.worldMaximum[1]],
    openFaces: policy.openTop ? ["maximum-z"] : []
  });
  const stride = GRANULAR_PARTICLE_WORLD_GPU_ABI.particleStrideBytes / 4;
  const bytes = new ArrayBuffer(count * GRANULAR_PARTICLE_WORLD_GPU_ABI.particleStrideBytes);
  const floats = new Float32Array(bytes);
  const integers = new Uint32Array(bytes);
  for (let grain = 0; grain < candidates.length; grain += 1) {
    const [x, y] = candidates[grain];
    const offset = grain * stride;
    floats[offset] = x;
    floats[offset + 1] = y;
    floats[offset + 2] = 0;
    floats[offset + 3] = 0;
    floats[offset + 4] = x;
    floats[offset + 5] = y;
    integers[offset + 6] = grain;
    integers[offset + 7] = 0;
    const referenceOffset = grain * 3;
    referenceState.positions[referenceOffset] = x;
    referenceState.positions[referenceOffset + 1] = 0;
    referenceState.positions[referenceOffset + 2] = y;
    referenceState.ids[grain] = grain;
  }
  referenceState.stateHash = hashPhysicsStateBufferReference(referenceState);
  const initialContacts = enumerateGranularSphereContactPairsReference({
    positions: referenceState.positions,
    count,
    maximumDiameter: diameter,
    radiusAt: () => policy.grainRadius
  });
  if (initialContacts.length !== 0) {
    throw new Error("Granular GPU seed construction produced overlapping grains");
  }
  return Object.freeze({
    kind: "granular-particle-world-gpu-seed-reference:v1",
    policy,
    count,
    stride,
    bytes,
    floats,
    integers,
    diameter,
    spacing,
    rowPitch,
    filteredWheelOverlapCount: policy.columns * policy.rows - count,
    minimumSeedSeparation: spacing,
    initialOverlapPairCount: initialContacts.length,
    particleMass,
    contactLaw,
    referenceState,
    boundaryBox
  });
}
var GRANULAR_PARTICLE_WORLD_GPU_WGSL = (
  /* wgsl */
  `
struct Grain {
  position: vec2<f32>,
  velocity: vec2<f32>,
  previous_position: vec2<f32>,
  id: u32,
  contact_count: u32,
};

struct Params {
  counts: vec4<u32>,
  flags: vec4<u32>,
  world: vec4<f32>,
  material: vec4<f32>,
  force: vec4<f32>,
  solver: vec4<f32>,
  motion: vec4<f32>,
  saturation: vec4<f32>,
  resistance: vec4<f32>,
};

struct WheelContact {
  is_active: u32,
  kind: u32,
  normal: vec2<f32>,
  surface_velocity: vec2<f32>,
};

@group(0) @binding(0) var<storage, read> source_grains: array<Grain>;
@group(0) @binding(1) var<storage, read_write> target_grains: array<Grain>;
@group(0) @binding(2) var<storage, read_write> cell_counts: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> cell_items: array<atomic<u32>>;
@group(0) @binding(4) var<uniform> params: Params;

const PI: f32 = 3.141592653589793;
const MAX_F32: f32 = 3.4028234663852886e+38;
const WHEEL_CENTER: vec2<f32> = vec2<f32>(0.0, 0.32);
const WHEEL_RADIUS: f32 = 0.50;
const WHEEL_BAR_HALF_WIDTH: f32 = 0.012;
const RIGID_SEGMENT_COUNT: u32 = 7u;

fn rotate_local(point: vec2<f32>, angle: f32) -> vec2<f32> {
  let c = cos(angle); let s = sin(angle);
  return vec2<f32>(c * point.x - s * point.y, s * point.x + c * point.y);
}

fn baffle(index: u32) -> vec4<f32> {
  if (index == 0u) { return vec4<f32>(0.500, 0.000, 0.350, 0.000); }
  if (index == 1u) { return vec4<f32>(0.000, 0.500, 0.000, 0.350); }
  if (index == 2u) { return vec4<f32>(-0.500, 0.000, -0.350, 0.000); }
  if (index == 3u) { return vec4<f32>(0.000, -0.500, 0.000, -0.350); }
  if (index == 4u) { return vec4<f32>(-0.220, 0.175, -0.075, 0.135); }
  if (index == 5u) { return vec4<f32>(0.075, -0.055, 0.215, -0.115); }
  return vec4<f32>(-0.105, -0.250, 0.020, -0.155);
}

fn telemetry_base() -> u32 { return params.counts.y * params.counts.z; }

fn finite_scalar(value: f32) -> bool { return abs(value) <= MAX_F32; }

fn record_nonfinite(grain: Grain) {
  if (!finite_scalar(grain.position.x) || !finite_scalar(grain.position.y)
      || !finite_scalar(grain.velocity.x) || !finite_scalar(grain.velocity.y)
      || !finite_scalar(grain.previous_position.x)
      || !finite_scalar(grain.previous_position.y)) {
    atomicOr(&cell_counts[telemetry_base() + 1u], 1u);
  }
}

fn record_speed(velocity: vec2<f32>) {
  let speed_squared = dot(velocity, velocity);
  if (!finite_scalar(speed_squared) || speed_squared < 0.0) {
    atomicOr(&cell_counts[telemetry_base() + 1u], 1u);
    return;
  }
  atomicMax(&cell_counts[telemetry_base()], bitcast<u32>(speed_squared));
}

fn record_penetration(penetration: f32) {
  if (!finite_scalar(penetration)) {
    atomicOr(&cell_counts[telemetry_base() + 1u], 1u);
    return;
  }
  if (penetration > 0.0) {
    atomicMax(&cell_counts[telemetry_base() + 4u], bitcast<u32>(penetration));
  }
}

fn record_residual_penetration(penetration: f32) {
  if (!finite_scalar(penetration)) {
    atomicOr(&cell_counts[telemetry_base() + 1u], 1u);
    return;
  }
  if (penetration > 0.0) {
    atomicMax(&cell_counts[telemetry_base() + 5u], bitcast<u32>(penetration));
  }
}

fn mix_u32(input: u32) -> u32 {
  var value = input;
  value = value ^ (value >> 16u);
  value = value * 0x7feb352du;
  value = value ^ (value >> 15u);
  value = value * 0x846ca68bu;
  return value ^ (value >> 16u);
}

fn coincident_normal(own_id: u32, other_id: u32) -> vec2<f32> {
  let lower = min(own_id, other_id);
  let upper = max(own_id, other_id);
  let bits = mix_u32(params.flags.x ^ (lower * 0x9e3779b1u) ^ (upper * 0x85ebca77u));
  let angle = f32(bits & 0xffffu) / 65535.0 * 2.0 * PI;
  let basis = vec2<f32>(cos(angle), sin(angle));
  return select(-basis, basis, own_id == lower);
}

${createDynamicParticleGridWgsl2D({
    originExpression: "params.world.xy",
    cellSizeExpression: "(params.material.x * 2.0)",
    particleExpression: "source_grains[index].position"
  })}
${createDynamicParticleGridAuditWgsl2D({
    particleExpression: "source_grains[index].position",
    occupiedBucketTelemetryOffset: 6,
    activeCellTelemetryOffset: 7
  })}

fn project_world(position_input: vec2<f32>) -> vec2<f32> {
  let radius = params.material.x;
  let lower = params.world.xy + vec2<f32>(radius);
  let upper = params.world.zw - vec2<f32>(radius);
  var position = position_input;
  record_penetration(max(0.0, lower.x - position.x));
  record_penetration(max(0.0, position.x - upper.x));
  record_penetration(max(0.0, lower.y - position.y));
  position.x = clamp(position.x, lower.x, upper.x);
  position.y = max(position.y, lower.y);
  if (params.flags.y == 0u) {
    record_penetration(max(0.0, position.y - upper.y));
    position.y = min(position.y, upper.y);
  }
  return position;
}

// Match the preventive mover's conservative f32 boundary clearance. Static
// exact-touch projection otherwise enters its geometry by a few micrometres.
const WHEEL_TRANSPORT_SKIN: f32 = 0.00002;
fn wheel_penetration(position: vec2<f32>) -> f32 {
  let contact_radius = params.material.x + WHEEL_BAR_HALF_WIDTH + WHEEL_TRANSPORT_SKIN;
  var maximum = 0.0;
  for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
    let local = baffle(segment);
    let a = WHEEL_CENTER + rotate_local(local.xy, params.solver.z);
    let b = WHEEL_CENTER + rotate_local(local.zw, params.solver.z);
    let edge = b - a;
    let along = clamp(dot(position - a, edge) / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
    let closest = a + edge * along;
    maximum = max(maximum, contact_radius - length(position - closest));
  }
  let radial_length = length(position - WHEEL_CENTER);
  return max(maximum, radial_length - (WHEEL_RADIUS - contact_radius));
}

fn project_wheel_at(position_input: vec2<f32>, angle:f32) -> vec2<f32> {
  var position = position_input;
  let contact_radius = params.material.x + WHEEL_BAR_HALF_WIDTH + WHEEL_TRANSPORT_SKIN;
  for (var projection = 0u; projection < 4u; projection = projection + 1u) {
    for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
      let local = baffle(segment);
      let a = WHEEL_CENTER + rotate_local(local.xy, angle);
      let b = WHEEL_CENTER + rotate_local(local.zw, angle);
      let edge = b - a;
      let along = clamp(dot(position - a, edge) / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
      let closest = a + edge * along;
      let separation = position - closest;
      let distance = length(separation);
      if (distance < contact_radius) {
        let tangent = normalize(edge);
        let normal = select(vec2<f32>(-tangent.y, tangent.x),
          separation / max(distance, 1.0e-8), distance > 1.0e-8);
        let penetration = contact_radius - distance;
        record_penetration(penetration);
        position = position + normal * penetration;
      }
    }
    let radial = position - WHEEL_CENTER;
    let radial_length = length(radial);
    let rim_limit = WHEEL_RADIUS - contact_radius;
    if (radial_length > rim_limit) {
      let outward = radial / max(radial_length, 1.0e-8);
      let penetration = radial_length - rim_limit;
      record_penetration(penetration);
      position = WHEEL_CENTER + outward * rim_limit;
    }
  }
  return position;
}

fn project_wheel(position:vec2<f32>)->vec2<f32>{return project_wheel_at(position,params.solver.z);}
fn sweep_particle(origin:vec2<f32>,destination:vec2<f32>)->vec2<f32>{
  let radius=params.material.x+WHEEL_BAR_HALF_WIDTH+WHEEL_TRANSPORT_SKIN;
  let swept = swept_wheel_motion(project_wheel(origin),destination,
    vec2<f32>(0.0),WHEEL_CENTER,WHEEL_RADIUS-radius,radius,params.solver.z);
  return project_wheel(swept.position);
}
@compute @workgroup_size(128)
fn sweep_wheel(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x;if(i>=params.counts.x){return;}var grain=source_grains[i];
  let swept=swept_wheel_rotation(grain.position,grain.velocity,WHEEL_CENTER,
    params.material.x+WHEEL_BAR_HALF_WIDTH+WHEEL_TRANSPORT_SKIN,params.motion.x,params.motion.y,params.motion.w);
  grain.position=project_wheel(swept.position);grain.velocity=swept.velocity;
  grain.previous_position=grain.position;target_grains[i]=grain;
}

fn sample_wheel_contact(position: vec2<f32>, tolerance: f32) -> WheelContact {
  let contact_radius = params.material.x + WHEEL_BAR_HALF_WIDTH + WHEEL_TRANSPORT_SKIN;
  var best_gap = MAX_F32;
  var result = WheelContact(0u, 0u, vec2<f32>(0.0), vec2<f32>(0.0));
  for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
    let local = baffle(segment);
    let a = WHEEL_CENTER + rotate_local(local.xy, params.solver.z);
    let b = WHEEL_CENTER + rotate_local(local.zw, params.solver.z);
    let edge = b - a;
    let tangent = normalize(edge);
    let along = clamp(dot(position - a, edge) / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
    let closest = a + edge * along;
    let separation = position - closest;
    let distance = length(separation);
    let gap = distance - contact_radius;
    if (gap <= tolerance && gap < best_gap) {
      let normal = select(vec2<f32>(-tangent.y, tangent.x),
        separation / max(distance, 1.0e-8), distance > 1.0e-8);
      let radius_vector = closest - WHEEL_CENTER;
      let surface_velocity = params.solver.w
        * vec2<f32>(-radius_vector.y, radius_vector.x);
      result = WheelContact(1u, 2u, normal, surface_velocity);
      best_gap = gap;
    }
  }
  let radial = position - WHEEL_CENTER;
  let radial_length = length(radial);
  let rim_limit = WHEEL_RADIUS - contact_radius;
  let rim_gap = rim_limit - radial_length;
  if (rim_gap <= tolerance && rim_gap < best_gap) {
    let outward = radial / max(radial_length, 1.0e-8);
    let radius_vector = outward * WHEEL_RADIUS;
    let surface_velocity = params.solver.w
      * vec2<f32>(-radius_vector.y, radius_vector.x);
    result = WheelContact(1u, 1u, -outward, surface_velocity);
  }
  return result;
}

@compute @workgroup_size(128)
fn clear_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let cell_count = params.counts.y * params.counts.z;
  let cell=invocation.x;if(cell>=cell_count){return;}
  let previous=atomicLoad(&cell_counts[cell]);atomicStore(&cell_counts[cell],0u);
  if(previous>0u){for(var slot=0u;slot<params.counts.w;slot++){
    atomicStore(&cell_items[cell*params.counts.w+slot],0xffffffffu);
  }
  }
}

@compute @workgroup_size(128)
fn fill_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  let grain = source_grains[index];
  record_nonfinite(grain);
  record_speed(grain.velocity);
  let cell = cell_coordinate(grain.position);
  if (!valid_cell(cell)) {
    atomicOr(&cell_counts[telemetry_base() + 1u], 1u);
    return;
  }
  let bucket = cell_index(cell);
  let occupancy = atomicAdd(&cell_counts[bucket], 1u) + 1u;
  atomicMax(&cell_counts[telemetry_base() + 2u], occupancy);
  if (occupancy > params.counts.w) {
    atomicAdd(&cell_counts[telemetry_base() + 3u], 1u);
  }
  // Atomic-min cascade retains the same lowest stable IDs regardless of
  // invocation order. sort_cells then fixes floating-point traversal order.
  var candidate = index;
  for (var slot = 0u; slot < params.counts.w; slot = slot + 1u) {
    let address = bucket * params.counts.w + slot;
    let previous = atomicMin(&cell_items[address], candidate);
    if (previous == 0xffffffffu) { break; }
    candidate = max(candidate, previous);
  }
}

@compute @workgroup_size(128)
fn sort_cells(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let bucket = invocation.x;
  let cell_count = params.counts.y * params.counts.z;
  if (bucket >= cell_count) { return; }
  let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
  let base = bucket * params.counts.w;
  for (var index = 1u; index < count; index = index + 1u) {
    let key = atomicLoad(&cell_items[base + index]);
    var cursor = index;
    while (cursor > 0u) {
      let previous = atomicLoad(&cell_items[base + cursor - 1u]);
      if (dynamic_grid_item_precedes(previous, key)) { break; }
      atomicStore(&cell_items[base + cursor], previous);
      cursor = cursor - 1u;
    }
    atomicStore(&cell_items[base + cursor], key);
  }
  audit_sorted_bucket(bucket, count);
}

@compute @workgroup_size(128)
fn preventive_predict(@builtin(global_invocation_id) invocation:vec3<u32>){
  let index=invocation.x;if(index>=params.counts.x){return;}
  var grain=source_grains[index];
  if(motion_force_ready()){
    grain.velocity=(grain.velocity+params.force.xy*params.force.z)*exp(-params.force.w*params.force.z);
    grain.previous_position=grain.position;grain.contact_count=0u;
  }
  // Preserve the authored position. Only the CCD event core may advance it.
  target_grains[index]=grain;
}
@compute @workgroup_size(128)
fn integrate(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  var grain = source_grains[index];
  let previous = grain.position;
  grain.velocity = (grain.velocity + params.force.xy * params.force.z)
    * exp(-params.force.w * params.force.z);
  var candidate = previous + grain.velocity * params.force.z;
  let radius = params.material.x;
  let lower = params.world.xy + vec2<f32>(radius);
  let upper = params.world.zw - vec2<f32>(radius);
  var contacts = 0u;
  if (candidate.x < lower.x) {
    record_penetration(lower.x - candidate.x); candidate.x = lower.x;
    if (grain.velocity.x < 0.0) { grain.velocity.x = -grain.velocity.x * params.material.z; }
    grain.velocity.y = grain.velocity.y * max(0.0, 1.0 - params.solver.y * 0.08);
    contacts = contacts + 1u;
  } else if (candidate.x > upper.x) {
    record_penetration(candidate.x - upper.x); candidate.x = upper.x;
    if (grain.velocity.x > 0.0) { grain.velocity.x = -grain.velocity.x * params.material.z; }
    grain.velocity.y = grain.velocity.y * max(0.0, 1.0 - params.solver.y * 0.08);
    contacts = contacts + 1u;
  }
  if (candidate.y < lower.y) {
    record_penetration(lower.y - candidate.y); candidate.y = lower.y;
    if (grain.velocity.y < 0.0) { grain.velocity.y = -grain.velocity.y * params.material.z; }
    grain.velocity.x = grain.velocity.x * max(0.0, 1.0 - params.solver.y * 0.08);
    contacts = contacts + 1u;
  } else if (params.flags.y == 0u && candidate.y > upper.y) {
    record_penetration(candidate.y - upper.y); candidate.y = upper.y;
    if (grain.velocity.y > 0.0) { grain.velocity.y = -grain.velocity.y * params.material.z; }
    grain.velocity.x = grain.velocity.x * max(0.0, 1.0 - params.solver.y * 0.08);
    contacts = contacts + 1u;
  }
  candidate = sweep_particle(previous,candidate);
  grain.previous_position = previous;
  grain.position = candidate;
  grain.contact_count = contacts;
  record_nonfinite(grain);
  record_speed(grain.velocity);
  target_grains[index] = grain;
}

@compute @workgroup_size(128)
fn project_contacts(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  var grain = source_grains[index];
  let diameter = params.material.x * 2.0 * 1.001;
  let diameter_squared = diameter * diameter;
  let bridge_limit = diameter * (1.0 + params.saturation.y);
  let bridge_limit_squared = bridge_limit * bridge_limit;
  let center_cell = cell_coordinate(grain.position);
  var correction = vec2<f32>(0.0);
  var pair_count = 0u;
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other_index = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other_index >= params.counts.x || other_index == index) { continue; }
        if (!particle_occupies_cell(other_index, cell)) { continue; }
        let other = source_grains[other_index];
        let separation = grain.position - other.position;
        let distance_squared = dot(separation, separation);
        if (distance_squared >= bridge_limit_squared) { continue; }
        let distance = sqrt(max(0.0, distance_squared));
        let normal = select(coincident_normal(grain.id, other.id),
          separation / max(distance, 1.0e-12), distance > 1.0e-12);
        let penetration = diameter - distance;
        record_penetration(max(0.0, penetration));
        let projected_depth = max(0.0, penetration - params.solver.x);
        let own_motion = grain.position - grain.previous_position;
        let other_motion = other.position - other.previous_position;
        let relative_motion = own_motion - other_motion;
        let separating = dot(relative_motion, normal);
        let bonded = params.saturation.z > 0.0
          && length(grain.previous_position - other.previous_position)
            < diameter * (1.0 + params.saturation.y);
        if (projected_depth <= 0.0 && (!bonded || separating <= 0.0)) { continue; }
        // Limit shock propagation so a gravity-loaded stack resolves without
        // turning every grain contact into a one-way upward conveyor.
        let gravity_direction = params.force.xy
          / max(length(params.force.xy), 1.0e-8);
        var normal_correction = projected_depth * 0.5
          * (1.0 - 0.4 * dot(normal, gravity_direction));
        if (projected_depth <= 0.0) {
          // A wet capillary bridge opposes separation up to its finite
          // tensile range; dry grains never receive this correction.
          normal_correction = -0.5 * min(max(0.0, distance - diameter),
            params.saturation.z * params.force.z * params.force.z * 0.25);
        }
        var pair_correction = normal * normal_correction;
        // Position-based Coulomb friction: tangential correction is bounded
        // by mu times this contact's unilateral normal correction.
        let tangent_motion = relative_motion - normal * dot(relative_motion, normal);
        let tangent_length = length(tangent_motion);
        if (tangent_length > 1.0e-12) {
          let tangent_limit = (params.material.y + params.saturation.w)
            * abs(normal_correction);
          pair_correction = pair_correction - tangent_motion / tangent_length
            * min(tangent_length * 0.5, tangent_limit);
        }
        correction = correction + pair_correction;
        pair_count = pair_count + 1u;
      }
    }
  }
  let denominator = max(1.0, f32(pair_count) * 0.5);
  grain.position = sweep_particle(grain.position,project_world(grain.position
    + correction * params.material.w / denominator));
  grain.contact_count = grain.contact_count + pair_count;
  record_nonfinite(grain);
  target_grains[index] = grain;
}

struct ContactColor { value: vec4<u32>, }
@group(0) @binding(5) var<uniform> contact_color: ContactColor;

// Each invocation owns one occupied cell. Cells of one 3x3 colour have
// disjoint one-cell halos; pair endpoints can therefore move in place.
@compute @workgroup_size(128)
fn project_contacts_colored(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  let home = cell_coordinate(source_grains[index].position);
  if (u32((home.x % 3 + 3) % 3) != contact_color.value.x ||
      u32((home.y % 3 + 3) % 3) != contact_color.value.y) { return; }
  let bucket = cell_index(home);
  let home_count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
  var leader = 0xffffffffu;
  for (var slot = 0u; slot < home_count; slot = slot + 1u) {
    let candidate = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
    if (candidate < params.counts.x &&
        all(cell_coordinate(source_grains[candidate].position) == home))
      { leader = min(leader, candidate); }
  }
  if (index != leader) { return; }
  let diameter = params.material.x * 2.0 * 1.001;
  for (var a_slot = 0u; a_slot < home_count; a_slot = a_slot + 1u) {
    let a_index = atomicLoad(&cell_items[bucket * params.counts.w + a_slot]);
    if (a_index >= params.counts.x ||
        !all(cell_coordinate(source_grains[a_index].position) == home)) { continue; }
    for (var oy = -1; oy <= 1; oy = oy + 1) {
      for (var ox = -1; ox <= 1; ox = ox + 1) {
        let neighbor = home + vec2<i32>(ox, oy);
        if (neighbor.y < home.y ||
            (neighbor.y == home.y && neighbor.x < home.x)) { continue; }
        let other_bucket = cell_index(neighbor);
        let other_count = min(atomicLoad(&cell_counts[other_bucket]), params.counts.w);
        for (var b_slot = 0u; b_slot < other_count; b_slot = b_slot + 1u) {
          let b_index = atomicLoad(&cell_items[other_bucket * params.counts.w + b_slot]);
          if (b_index >= params.counts.x || b_index == a_index ||
              !all(cell_coordinate(source_grains[b_index].position) == neighbor) ||
              (all(neighbor == home) && b_index < a_index)) { continue; }
          var a = target_grains[a_index];
          var b = target_grains[b_index];
          let separation = a.position - b.position;
          let distance = length(separation);
          if (distance >= diameter) { continue; }
          let normal = select(coincident_normal(a.id, b.id),
            separation / max(distance, 1.0e-12), distance > 1.0e-12);
          let depth = diameter - distance;
          let gravity_direction = params.force.xy /
            max(length(params.force.xy), 1.0e-8);
          let a_weight = 0.5 * (1.0 - 0.4 * dot(normal, gravity_direction));
          a.position = project_wheel(project_world(a.position + normal * depth * a_weight));
          b.position = project_wheel(project_world(b.position - normal * depth * (1.0 - a_weight)));
          a.contact_count = a.contact_count + 1u;
          b.contact_count = b.contact_count + 1u;
          target_grains[a_index] = a;
          target_grains[b_index] = b;
        }
      }
    }
  }
}

@compute @workgroup_size(128)
fn finalize_state(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  var grain = source_grains[index];
  // Cancel positional drift below the wall's static Coulomb yield. Velocity
  // friction alone resets speed but still creeps by g*timestep\xB2 every step.
  let resting=sample_wheel_contact(grain.position,params.solver.x*2.0+1.0e-7);
  if(resting.is_active!=0u){
    let motion=grain.position-grain.previous_position-resting.surface_velocity*params.force.z;
    let tangent=motion-resting.normal*dot(motion,resting.normal);let distance=length(tangent);
    let load=max(0.0,-dot(params.force.xy,resting.normal))*params.force.z*params.force.z;
    if(distance>1.0e-12){grain.position=project_wheel(grain.position-tangent/distance*min(distance,params.solver.y*load));}
  }
  // A supported grain cannot keep its pre-projection free-fall velocity:
  // doing so reinjects gravity into the same contact every step. Recover the
  // actual constrained displacement, but never let geometric repair add
  // kinetic energy (notably after a kinematic baffle moves through a pile).
  var velocity = grain.velocity;
  if (grain.contact_count > 0u || resting.is_active != 0u) {
    let constrained_velocity = (grain.position - grain.previous_position)
      / params.force.z;
    let constrained_speed = length(constrained_velocity);
    let incoming_speed = length(velocity);
    velocity = constrained_velocity
      * min(1.0, incoming_speed / max(constrained_speed, 1.0e-12));
  }
  let diameter = params.material.x * 2.0;
  // The normal solve's safety gap must still count as a resting friction
  // contact; it is not cohesion or attraction between separated grains.
  let contact_band = diameter * (1.002 + params.saturation.y)
    + params.solver.x * 2.0;
  let contact_band_squared = contact_band * contact_band;
  let center_cell = cell_coordinate(grain.position);
  var velocity_delta = vec2<f32>(0.0);
  var impulse_contact_count = 0u;
  var support_load = 0.0;
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other_index = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other_index >= params.counts.x || other_index == index) { continue; }
        if (!particle_occupies_cell(other_index, cell)) { continue; }
        let other = source_grains[other_index];
        let separation = grain.position - other.position;
        let distance_squared = dot(separation, separation);
        if (distance_squared > contact_band_squared) { continue; }
        let distance = sqrt(max(0.0, distance_squared));
        let normal = select(coincident_normal(grain.id, other.id),
          separation / max(distance, 1.0e-12), distance > 1.0e-12);
        let other_velocity = other.velocity;
        let relative_velocity = velocity - other_velocity;
        let normal_speed = dot(relative_velocity, normal);
        var normal_impulse = 0.0;
        if (normal_speed < 0.0) {
          normal_impulse = -0.5 * (1.0 + params.material.z) * normal_speed;
          velocity_delta = velocity_delta + normal * normal_impulse;
        } else if (distance > diameter && params.saturation.z > 0.0) {
          // A capillary bridge only opposes separation. It never attracts a
          // resting pair, so wet sand cannot gain energy or crawl uphill.
          normal_impulse = -min(normal_speed * 0.5,
            params.saturation.z * params.force.z * 0.5);
          velocity_delta = velocity_delta + normal * normal_impulse;
        }
        let gravity_support = max(0.0,
          -dot(params.force.xy * params.force.z, normal)) * 0.5;
        support_load = support_load + gravity_support;
        let tangent_velocity = relative_velocity - normal * normal_speed;
        let tangent_speed = length(tangent_velocity);
        if (tangent_speed > 1.0e-12) {
          // Resting grains still carry normal load. Including the gravity load
          // gives the contact network a true static Coulomb yield threshold,
          // so a heap keeps its angle of repose instead of flowing like water.
          let support_impulse = max(abs(normal_impulse), gravity_support);
          let tangent_impulse = min(tangent_speed * 0.5,
            (params.material.y + params.saturation.w) * support_impulse);
          velocity_delta = velocity_delta - tangent_velocity / tangent_speed * tangent_impulse;
        }
        impulse_contact_count = impulse_contact_count + 1u;
      }
    }
  }
  // Jacobi averaging prevents a dense contact fan from summing several full
  // pair impulses into artificial kinetic energy.
  velocity = velocity + velocity_delta / max(1.0, f32(impulse_contact_count));
  let radius = params.material.x;
  let lower = params.world.xy + vec2<f32>(radius);
  let upper = params.world.zw - vec2<f32>(radius);
  let tolerance = params.solver.x * 2.0 + 1.0e-7;
  if (grain.position.x <= lower.x + tolerance && velocity.x < 0.0) {
    let normal_speed = -velocity.x;
    velocity.x = normal_speed * params.material.z;
    velocity.y = velocity.y * max(0.0, 1.0 - params.solver.y);
  } else if (grain.position.x >= upper.x - tolerance && velocity.x > 0.0) {
    let normal_speed = velocity.x;
    velocity.x = -normal_speed * params.material.z;
    velocity.y = velocity.y * max(0.0, 1.0 - params.solver.y);
  }
  if (grain.position.y <= lower.y + tolerance && velocity.y < 0.0) {
    let normal_speed = -velocity.y;
    velocity.y = normal_speed * params.material.z;
    velocity.x = velocity.x * max(0.0, 1.0 - params.solver.y);
  } else if (params.flags.y == 0u
      && grain.position.y >= upper.y - tolerance && velocity.y > 0.0) {
    let normal_speed = velocity.y;
    velocity.y = -normal_speed * params.material.z;
    velocity.x = velocity.x * max(0.0, 1.0 - params.solver.y);
  }
  let wheel_contact = sample_wheel_contact(grain.position, tolerance);
  if (wheel_contact.is_active != 0u) {
    var relative_velocity = velocity - wheel_contact.surface_velocity;
    let normal_speed = dot(relative_velocity, wheel_contact.normal);
    var normal_impulse = 0.0;
    if (normal_speed < 0.0) {
      normal_impulse = -(1.0 + params.material.z) * normal_speed;
      relative_velocity = relative_velocity
        + wheel_contact.normal * normal_impulse;
    }
    let tangent_velocity = relative_velocity
      - wheel_contact.normal * dot(relative_velocity, wheel_contact.normal);
    let tangent_speed = length(tangent_velocity);
    let gravity_support = max(0.0,
      -dot(params.force.xy * params.force.z, wheel_contact.normal));
    support_load = support_load + gravity_support;
    if (tangent_speed > 1.0e-12) {
      // Coulomb friction is proportional to actual normal load. It arrests
      // grains on the floor without creating adhesion on a vertical wall.
      let support_impulse = max(normal_impulse, gravity_support);
      relative_velocity = relative_velocity - tangent_velocity / tangent_speed
        * min(tangent_speed, params.solver.y * support_impulse);
    }
    velocity = wheel_contact.surface_velocity + relative_velocity;
  }
  // Rolling resistance is a load-limited loss per unit time, not a fixed
  // percentage of velocity applied at every contact. The latter freezes even
  // dry, gently flowing sand and varies with the solver timestep.
  let rolling_loss = params.resistance.x
    * min(support_load, length(params.force.xy) * params.force.z);
  let speed = length(velocity);
  if (speed > 1.0e-12 && rolling_loss > 0.0) {
    velocity = velocity * max(0.0, speed - rolling_loss) / speed;
  }
  grain.velocity = velocity;
  record_nonfinite(grain);
  record_speed(velocity);
  target_grains[index] = grain;
}

@compute @workgroup_size(128)
fn audit_contacts(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  if (index >= params.counts.x) { return; }
  let grain = source_grains[index];
  let radius = params.material.x;
  let diameter = radius * 2.0;
  let diameter_squared = diameter * diameter;
  let lower = params.world.xy + vec2<f32>(radius);
  let upper = params.world.zw - vec2<f32>(radius);
  record_residual_penetration(max(0.0, lower.x - grain.position.x));
  record_residual_penetration(max(0.0, grain.position.x - upper.x));
  record_residual_penetration(max(0.0, lower.y - grain.position.y));
  if (params.flags.y == 0u) {
    record_residual_penetration(max(0.0, grain.position.y - upper.y));
  }
  record_residual_penetration(max(0.0, wheel_penetration(grain.position)));
  let center_cell = cell_coordinate(grain.position);
  for (var offset_y = -1; offset_y <= 1; offset_y = offset_y + 1) {
    for (var offset_x = -1; offset_x <= 1; offset_x = offset_x + 1) {
      let cell = center_cell + vec2<i32>(offset_x, offset_y);
      if (!valid_cell(cell)) { continue; }
      let bucket = cell_index(cell);
      let count = min(atomicLoad(&cell_counts[bucket]), params.counts.w);
      for (var slot = 0u; slot < count; slot = slot + 1u) {
        let other_index = atomicLoad(&cell_items[bucket * params.counts.w + slot]);
        if (other_index <= index || other_index >= params.counts.x) { continue; }
        if (!particle_occupies_cell(other_index, cell)) { continue; }
        let separation = grain.position - source_grains[other_index].position;
        let distance_squared = dot(separation, separation);
        if (distance_squared < diameter_squared) {
          record_residual_penetration(diameter - sqrt(max(0.0, distance_squared)));
        }
      }
    }
  }
}
`
);
var requireDevice2 = (device) => {
  if (!device || typeof device.createBuffer !== "function" || typeof device.createComputePipelineAsync !== "function") {
    throw new TypeError("WebGPU device required for Granular particle world");
  }
  return device;
};
var ceilDiv2 = (value, divisor) => Math.ceil(value / divisor);
function createBuffer2(device, label, size, usage, data = null) {
  const buffer = device.createBuffer({
    label,
    size: Math.max(4, size),
    usage,
    mappedAtCreation: data !== null
  });
  if (data !== null) {
    const source = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    new Uint8Array(buffer.getMappedRange()).set(source);
    buffer.unmap();
  }
  return buffer;
}
async function createGranularParticleWorldGpuRuntime(deviceArgument, options = {}) {
  const device = requireDevice2(deviceArgument);
  const seed = options.initialState ?? createGranularParticleWorldGpuSeedReference(options);
  const { policy } = seed;
  const resetBytes = seed.bytes.slice(0);
  const telemetryAtomicCount = GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.atomicCount;
  const spatialGrid = createDynamicParticleGridGpuPlan({
    particleCapacity: seed.count,
    maximumParticlesPerCell: policy.maximumParticlesPerCell,
    expectedParticlesPerCell: 1,
    telemetryAtomicCount
  });
  const gridCellCount = spatialGrid.bucketCapacity;
  const cellCountsAtomicCount = spatialGrid.countAtomicCount;
  const cellItemCount = spatialGrid.itemCapacity;
  const maximumDispatch = device.limits?.maxComputeWorkgroupsPerDimension ?? Number.MAX_SAFE_INTEGER;
  for (const [name, count] of [
    ["particles", seed.count],
    ["grid", gridCellCount],
    ["grid storage", cellItemCount]
  ]) {
    if (ceilDiv2(count, WORKGROUP_SIZE) > maximumDispatch) {
      throw new RangeError(`Granular ${name} dispatch exceeds this GPU device limit`);
    }
  }
  const maximumBufferBytes = Math.min(
    device.limits?.maxBufferSize ?? Number.MAX_SAFE_INTEGER,
    device.limits?.maxStorageBufferBindingSize ?? Number.MAX_SAFE_INTEGER
  );
  for (const [name, size] of [
    ["particle", seed.bytes.byteLength],
    ["cell counts and telemetry", cellCountsAtomicCount * 4],
    ["cell items", cellItemCount * 4]
  ]) {
    if (!Number.isSafeInteger(size) || size > maximumBufferBytes) {
      throw new RangeError(`Granular ${name} buffer exceeds this GPU device limit`);
    }
  }
  const storage = GPUBufferUsage.STORAGE;
  const copyDst = GPUBufferUsage.COPY_DST;
  const copySrc = GPUBufferUsage.COPY_SRC;
  const vertex = GPUBufferUsage.VERTEX ?? 0;
  const particleBuffer = createBuffer2(
    device,
    "VKF Granular particles (stable)",
    seed.bytes.byteLength,
    storage | copyDst | copySrc | vertex,
    new Uint8Array(seed.bytes)
  );
  const workBufferB = createBuffer2(
    device,
    "VKF Granular particles (work B)",
    seed.bytes.byteLength,
    storage | copySrc | copyDst
  );
  const workBufferC = createBuffer2(
    device,
    "VKF Granular particles (work C)",
    seed.bytes.byteLength,
    storage | copySrc
  );
  const cellCountsBuffer = createBuffer2(
    device,
    "VKF Granular cell counts + telemetry",
    cellCountsAtomicCount * 4,
    storage | copyDst | copySrc
  );
  const cellItemsBuffer = createBuffer2(
    device,
    "VKF Granular cell items",
    cellItemCount * 4,
    storage | copyDst
  );
  device.queue.writeBuffer(cellItemsBuffer, 0, new Uint32Array(cellItemCount).fill(4294967295));
  const paramsBuffer = createBuffer2(
    device,
    "VKF Granular world parameters",
    GRANULAR_PARTICLE_WORLD_GPU_ABI.parameterBytes,
    GPUBufferUsage.UNIFORM | copyDst
  );
  const colorBuffers = Array.from({ length: 9 }, (_, color) => createBuffer2(
    device,
    `VKF contact colour ${color}`,
    16,
    GPUBufferUsage.UNIFORM | copyDst,
    new Uint32Array([color % 3, Math.floor(color / 3), 0, 0])
  ));
  const shader = device.createShaderModule({
    label: "VKF 2D Granular particle world GPU specialization",
    code: options.shaderSource ?? GRANULAR_PARTICLE_WORLD_GPU_WGSL + SWEPT_WHEEL_CONTACT_WGSL + PREVENTIVE_PARTICLE_CONTACT_WGSL
  });
  if (typeof shader.getCompilationInfo === "function") {
    const compilation = await shader.getCompilationInfo();
    const errors = compilation.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(errors.map((message) => `line ${message.lineNum}:${message.linePos} ${message.message}`).join("\n"));
    }
  }
  const layout = device.createBindGroupLayout({
    label: "VKF Granular particle world compute bindings",
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "read-only-storage" }
      },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
      { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }
    ]
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const entryPoints = [
    "clear_cells",
    "fill_cells",
    "sort_cells",
    "integrate",
    "project_contacts",
    "project_contacts_colored",
    "finalize_state",
    "audit_contacts",
    "sweep_wheel"
  ];
  if (typeof device.pushErrorScope === "function") device.pushErrorScope("validation");
  let pipelineEntries;
  try {
    pipelineEntries = await Promise.all(entryPoints.map(async (entryPoint) => [
      entryPoint,
      await createCheckedGpuPipeline(device, "compute", {
        label: `VKF Granular ${entryPoint}`,
        layout: pipelineLayout,
        compute: { module: shader, entryPoint }
      })
    ]));
  } finally {
    if (typeof device.popErrorScope === "function") {
      const validationError = await device.popErrorScope();
      if (validationError) throw new Error(validationError.message);
    }
  }
  const pipelines = Object.freeze(Object.fromEntries(pipelineEntries));
  let preventivePipeline;
  if (options.preventiveContact) {
    const r = options.preventiveContact;
    const guardedLayout = device.createPipelineLayout({ bindGroupLayouts: [layout, r.emptyLayout, r.forceLayout] });
    preventivePipeline = await createCheckedGpuPipeline(device, "compute", { label: "VKF guarded granular forces", layout: guardedLayout, compute: { module: shader, entryPoint: "preventive_predict" } });
  }
  const makeBindGroup = (source, target, colorBuffer = colorBuffers[0]) => device.createBindGroup({ layout, entries: [
    { binding: 0, resource: { buffer: source } },
    { binding: 1, resource: { buffer: target } },
    { binding: 2, resource: { buffer: cellCountsBuffer } },
    { binding: 3, resource: { buffer: cellItemsBuffer } },
    { binding: 4, resource: { buffer: paramsBuffer } },
    { binding: 5, resource: { buffer: colorBuffer } }
  ] });
  const bindGroups = Object.freeze({
    AB: makeBindGroup(particleBuffer, workBufferB),
    BC: makeBindGroup(workBufferB, workBufferC),
    CB: makeBindGroup(workBufferC, workBufferB),
    BA: makeBindGroup(workBufferB, particleBuffer),
    CA: makeBindGroup(workBufferC, particleBuffer),
    colored: colorBuffers.map((colorBuffer) => makeBindGroup(workBufferB, particleBuffer, colorBuffer))
  });
  const paramsBytes = new ArrayBuffer(GRANULAR_PARTICLE_WORLD_GPU_ABI.parameterBytes);
  const paramsU32 = new Uint32Array(paramsBytes);
  const paramsF32 = new Float32Array(paramsBytes);
  let wetness = 0;
  let wheelAngle = 0;
  let wheelAngularVelocity = 0;
  const updateParams = () => {
    paramsU32.set([
      seed.count,
      spatialGrid.bucketCapacity,
      1,
      policy.maximumParticlesPerCell
    ], 0);
    paramsU32.set([
      policy.seed,
      policy.openTop ? 1 : 0,
      policy.contactIterations,
      policy.gridRebuildInterval
    ], 4);
    paramsF32.set([...policy.worldMinimum, ...policy.worldMaximum], 8);
    paramsF32.set([
      policy.grainRadius,
      policy.friction,
      policy.restitution,
      policy.projectionRelaxation
    ], 12);
    paramsF32.set([...policy.gravity, policy.timeStep, policy.linearDamping], 16);
    paramsF32.set([
      policy.contactSlop,
      policy.boundaryFriction,
      wheelAngle,
      wheelAngularVelocity
    ], 20);
    const state = sandConstitutiveState(wetness, policy.grainRadius);
    paramsF32.set([
      wetness,
      state.bridgeFraction,
      state.cohesionAcceleration,
      state.frictionBoost
    ], 28);
    paramsF32.set([policy.rollingResistance, 0, 0, 0], 32);
    device.queue.writeBuffer(paramsBuffer, 0, paramsBytes);
  };
  const setWetness = (value) => {
    sandConstitutiveState(value);
    wetness = value;
    updateParams();
  };
  const dispatch = (pass, entryPoint, bindGroup, count) => {
    pass.setPipeline(pipelines[entryPoint]);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(ceilDiv2(count, WORKGROUP_SIZE));
  };
  const buildGrid = (pass, bindGroup, audit = false) => {
    dispatch(pass, "clear_cells", bindGroup, gridCellCount);
    dispatch(pass, "fill_cells", bindGroup, seed.count);
    if (audit) dispatch(pass, "sort_cells", bindGroup, gridCellCount);
  };
  const coloredRepair = (encoder, sweeps) => {
    for (let iteration = 0; iteration < sweeps; iteration++) {
      encoder.copyBufferToBuffer(particleBuffer, 0, workBufferB, 0, seed.bytes.byteLength);
      const pass = encoder.beginComputePass({ label: "Conflict-free grain repair" });
      buildGrid(pass, bindGroups.BC);
      for (let color = 0; color < 9; color++)
        dispatch(pass, "project_contacts_colored", bindGroups.colored[color], seed.count);
      pass.end();
    }
  };
  let frameIndex = 0;
  const encodeFixedStep = (pass) => {
    dispatch(pass, "integrate", bindGroups.AB, seed.count);
    let current = "B";
    for (let iteration = 0; iteration < policy.contactIterations; iteration += 1) {
      const projection = current === "B" ? bindGroups.BC : bindGroups.CB;
      if (iteration % policy.gridRebuildInterval === 0) buildGrid(pass, projection);
      dispatch(pass, "project_contacts", projection, seed.count);
      current = current === "B" ? "C" : "B";
    }
    const finalize = current === "B" ? bindGroups.BA : bindGroups.CA;
    dispatch(pass, "finalize_state", finalize, seed.count);
  };
  const stepMany = (encoder, count, timeStep = policy.timeStep) => {
    if (!encoder || typeof encoder.beginComputePass !== "function") {
      throw new TypeError("Granular GPU steps require a GPU command encoder");
    }
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError("Granular GPU step count must be a nonnegative safe integer");
    }
    if (timeStep !== policy.timeStep) {
      throw new RangeError("Granular GPU steps use the fixed policy time step");
    }
    if (count === 0) return;
    updateParams();
    const pass = encoder.beginComputePass({
      label: `VKF Granular particle world ${count}-step batch`
    });
    for (let index = 0; index < count; index += 1) encodeFixedStep(pass);
    pass.end();
    coloredRepair(encoder, 4);
    const audit = encoder.beginComputePass({ label: "Granular post-repair audit" });
    buildGrid(audit, bindGroups.AB, true);
    dispatch(audit, "audit_contacts", bindGroups.AB, seed.count);
    audit.end();
    frameIndex += count;
  };
  const step = (encoder, timeStep = policy.timeStep) => stepMany(encoder, 1, timeStep);
  const relaxContacts = (encoder, iterations = 16) => {
    const r = options.preventiveContact;
    if (!r) throw new Error("Granular contact relaxation requires wheel resources");
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 64) {
      throw new RangeError("Granular event relaxation needs 1\u201364 iterations");
    }
    encoder.copyBufferToBuffer(r.control, 4, paramsBuffer, 88, 4);
    encoder.copyBufferToBuffer(particleBuffer, 0, workBufferB, 0, seed.bytes.byteLength);
    const pass = encoder.beginComputePass({ label: "Granular pair repair after rigid batch" });
    let current = "B";
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      const projection = current === "B" ? bindGroups.BC : bindGroups.CB;
      buildGrid(pass, projection);
      dispatch(pass, "project_contacts", projection, seed.count);
      current = current === "B" ? "C" : "B";
    }
    pass.end();
    encoder.copyBufferToBuffer(
      current === "B" ? workBufferB : workBufferC,
      0,
      particleBuffer,
      0,
      seed.bytes.byteLength
    );
  };
  const predictForces = (encoder) => {
    const r = options.preventiveContact;
    if (!r) throw new Error("Preventive contact resources are required");
    encoder.copyBufferToBuffer(r.control, 4, paramsBuffer, 88, 4);
    const pass = encoder.beginComputePass({ label: "VKF grain force prediction, positions unchanged" });
    pass.setPipeline(preventivePipeline);
    pass.setBindGroup(0, bindGroups.AB);
    pass.setBindGroup(1, r.emptyGroup);
    pass.setBindGroup(2, r.forceGroup);
    pass.dispatchWorkgroups(ceilDiv2(seed.count, WORKGROUP_SIZE));
    pass.end();
    encoder.copyBufferToBuffer(workBufferB, 0, particleBuffer, 0, seed.bytes.byteLength);
  };
  let encodedWheelAngle = null;
  const setSweepReference = (angle = wheelAngle) => {
    if (!Number.isFinite(angle)) throw new TypeError("Granular wheel reference must be finite");
    encodedWheelAngle = angle;
  };
  const sweepWheel = (encoder, elapsed) => {
    if (encodedWheelAngle === null) {
      encodedWheelAngle = wheelAngle;
      return;
    }
    const delta = wheelAngle - encodedWheelAngle;
    if (Math.abs(delta) < 1e-10) return;
    updateParams();
    const base = paramsBytes.slice(0);
    const segments = Math.min(24, Math.max(1, Math.ceil(Math.abs(delta) / 0.04)));
    const staging = createBuffer2(
      device,
      "VKF immutable grain sweep parameters",
      base.byteLength * (segments + 1),
      GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
    );
    for (let segment = 0; segment < segments; segment++) {
      const motion = base.slice(0);
      const start = encodedWheelAngle + delta * segment / segments;
      const increment = delta / segments;
      const values = new Float32Array(motion);
      values[22] = start + increment;
      values[23] = delta / elapsed;
      values.set([start, increment, delta / elapsed, elapsed / segments], 24);
      device.queue.writeBuffer(staging, segment * base.byteLength, motion);
    }
    device.queue.writeBuffer(staging, segments * base.byteLength, base);
    for (let segment = 0; segment < segments; segment++) {
      encoder.copyBufferToBuffer(
        staging,
        segment * base.byteLength,
        paramsBuffer,
        0,
        base.byteLength
      );
      const pass = encoder.beginComputePass({ label: "Substepped swept rigid baffles" });
      dispatch(pass, "sweep_wheel", bindGroups.AB, seed.count);
      pass.end();
      encoder.copyBufferToBuffer(workBufferB, 0, particleBuffer, 0, seed.bytes.byteLength);
    }
    coloredRepair(encoder, 4);
    encoder.copyBufferToBuffer(staging, segments * base.byteLength, paramsBuffer, 0, base.byteLength);
    queueMicrotask(() => device.queue.onSubmittedWorkDone().then(() => staging.destroy()));
    encodedWheelAngle = wheelAngle;
  };
  const telemetryByteOffset = spatialGrid.telemetryByteOffset;
  const telemetryByteLength = telemetryAtomicCount * 4;
  const telemetryZero = new Uint32Array(telemetryAtomicCount);
  const resetTelemetry = () => {
    device.queue.writeBuffer(cellCountsBuffer, telemetryByteOffset, telemetryZero);
  };
  const readTelemetry = async () => {
    const readback = device.createBuffer({
      label: "VKF Granular telemetry readback",
      size: telemetryByteLength,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    });
    try {
      const encoder = device.createCommandEncoder({ label: "VKF Granular telemetry copy" });
      encoder.copyBufferToBuffer(
        cellCountsBuffer,
        telemetryByteOffset,
        readback,
        0,
        telemetryByteLength
      );
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const words = new Uint32Array(readback.getMappedRange().slice(0));
      const asFloat = (field) => new Float32Array(new Uint32Array([
        words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields[field]]
      ]).buffer)[0];
      const peakSpeedSquared = asFloat("peakSpeedSquaredBits");
      const maximumPenetration = asFloat("maximumPenetrationBits");
      const maximumResidualPenetration = asFloat("maximumResidualPenetrationBits");
      const nonFiniteFlag = words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields.nonFiniteFlag];
      const peakCellOccupancy = words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields.peakCellOccupancy];
      const gridOverflowCount = words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields.gridOverflowCount];
      const occupiedBucketEvents = words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields.occupiedBucketEvents];
      const activeCellEvents = words[GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY.fields.activeCellEvents];
      const gridHashCollisionEvents = activeCellEvents - occupiedBucketEvents;
      return Object.freeze({
        kind: "granular-particle-world-gpu-telemetry:v1",
        frameIndex,
        peakSpeedSquared,
        peakSpeed: Math.sqrt(peakSpeedSquared),
        nonFinite: nonFiniteFlag !== 0,
        nonFiniteFlag,
        peakCellOccupancy,
        gridOverflow: gridOverflowCount !== 0,
        gridOverflowCount,
        occupiedBucketEvents,
        activeCellEvents,
        gridHashCollisionEvents,
        gridAuditComplete: gridOverflowCount === 0,
        maximumPenetration,
        maximumPenetrationInRadii: maximumPenetration / policy.grainRadius,
        maximumResidualPenetration,
        maximumResidualPenetrationInRadii: maximumResidualPenetration / policy.grainRadius,
        residualWithinTolerance: maximumResidualPenetration <= policy.contactSlop,
        raw: Object.freeze(Array.from(words))
      });
    } finally {
      if (readback.mapState === "mapped") readback.unmap();
      readback.destroy();
    }
  };
  const reset = () => {
    encodedWheelAngle = null;
    device.queue.writeBuffer(particleBuffer, 0, resetBytes);
    resetTelemetry();
    frameIndex = 0;
    updateParams();
  };
  const setWheel = ({
    angle = wheelAngle,
    angularVelocity = wheelAngularVelocity
  } = {}) => {
    if (!Number.isFinite(angle) || !Number.isFinite(angularVelocity)) {
      throw new TypeError("Granular wheel state requires finite angle and angularVelocity");
    }
    wheelAngle = angle;
    wheelAngularVelocity = angularVelocity;
    updateParams();
  };
  const destroy = () => {
    for (const buffer of [
      particleBuffer,
      workBufferB,
      workBufferC,
      cellCountsBuffer,
      cellItemsBuffer,
      paramsBuffer,
      ...colorBuffers
    ]) buffer.destroy();
  };
  reset();
  return Object.freeze({
    kind: "granular-particle-world-gpu-runtime:v1",
    device,
    policy,
    seed,
    abi: GRANULAR_PARTICLE_WORLD_GPU_ABI,
    particleBuffer,
    particleCount: seed.count,
    primaryCount: seed.count,
    paramsBuffer,
    gridCellCount,
    spatialGrid,
    contactLaw: seed.contactLaw,
    boundaryBox: seed.boundaryBox,
    pipelines,
    step,
    stepMany,
    relaxContacts,
    sweepWheel,
    setSweepReference,
    predictForces,
    telemetry: Object.freeze({
      buffer: cellCountsBuffer,
      byteOffset: telemetryByteOffset,
      byteLength: telemetryByteLength,
      ...GRANULAR_PARTICLE_WORLD_GPU_TELEMETRY
    }),
    readTelemetry,
    resetTelemetry,
    reset,
    setWheel,
    setWetness,
    wheel: Object.freeze({
      center: Object.freeze(options.geometry?.center ?? [0, 0.32]),
      radius: options.geometry?.radius ?? 0.5,
      barHalfWidth: options.geometry?.half_width ?? 0.012,
      segments: Object.freeze((options.geometry?.segments ?? []).map((segment) => Object.freeze([...segment])))
    }),
    destroy,
    get frameIndex() {
      return frameIndex;
    }
  });
}

// runtime-wheel-44/vf-liquid-particle-embedding-gpu.mjs
var DEFAULT_COLORS = Object.freeze({
  air: Object.freeze([0.035, 0.052, 0.058, 1]),
  ground: Object.freeze([0.15, 0.135, 0.105, 1]),
  rock: Object.freeze([0.25, 0.235, 0.205, 1]),
  water: Object.freeze([0.88, 0.94, 0.96, 1]),
  foam: Object.freeze([0.93, 0.97, 0.95, 1]),
  accent: Object.freeze([0.92, 0.97, 1, 1])
});
var LIQUID_PARTICLE_FIELD_FORMAT_GPU = "rgba16float";
var LIQUID_PARTICLE_EMBEDDING_GPU_WGSL = (
  /* wgsl */
  `
struct Particle {
  position: vec2<f32>,
  velocity: vec2<f32>,
  scratch_velocity: vec2<f32>,
  lambda: f32,
  density: f32,
  foam: f32,
  neighbor_count: u32,
  surface_class: u32,
  volume: f32,
};

struct RenderParams {
  view: vec4<f32>,
  canvas: vec4<f32>,
  fluid: vec4<f32>,
  terrain: vec4<f32>,
  stone: vec4<f32>,
  air_color: vec4<f32>,
  ground_color: vec4<f32>,
  rock_color: vec4<f32>,
  water_color: vec4<f32>,
  foam_color: vec4<f32>,
  accent_color: vec4<f32>,
  wheel: vec4<f32>,
  wheel_pose: vec4<f32>,
  baffles: array<vec4<f32>, 7>,
};

struct DensitySplatOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) foam: f32,
};

struct PrimaryOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) foam: f32,
  @location(2) phase: f32,
};

struct FullscreenOut {
  @builtin(position) position: vec4<f32>,
};

@group(0) @binding(0) var<storage, read> particles: array<Particle>;
@group(0) @binding(1) var<uniform> params: RenderParams;
@group(0) @binding(5) var<storage, read> surface_points: array<vec2<f32>>;

fn quad_corner(vertex_index: u32) -> vec2<f32> {
  let x = select(-1.0, 1.0, vertex_index == 1u || vertex_index == 3u);
  let y = select(-1.0, 1.0, vertex_index >= 2u);
  return vec2<f32>(x, y);
}

fn world_to_clip(world: vec2<f32>) -> vec2<f32> {
  return (world - params.view.xy) / (params.view.zw - params.view.xy) * 2.0 - 1.0;
}

fn pixel_to_world(position: vec2<f32>) -> vec2<f32> {
  let uv = position / params.canvas.xy;
  return vec2<f32>(mix(params.view.x, params.view.z, uv.x),
    mix(params.view.w, params.view.y, uv.y));
}

fn wheel_solid_at(world: vec2<f32>) -> bool {
  if (params.wheel_pose.z < 0.5) { return false; }
  let relative = world - params.wheel.xy;
  if (length(relative) >= params.wheel.z - params.wheel.w) { return true; }
  let c = cos(params.wheel_pose.x);
  let s = sin(params.wheel_pose.x);
  let local = vec2<f32>(c * relative.x + s * relative.y,
    -s * relative.x + c * relative.y);
  for (var segment = 0u; segment < u32(params.wheel_pose.y); segment++) {
    let bar = params.baffles[segment];
    let edge = bar.zw - bar.xy;
    let along = clamp(dot(local - bar.xy, edge)
      / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
    if (length(local - (bar.xy + edge * along)) <= params.wheel.w) {
      return true;
    }
  }
  return false;
}

@vertex
fn density_vertex(@builtin(vertex_index) vertex_index: u32,
  @builtin(instance_index) instance_index: u32) -> DensitySplatOut {
  let particle = particles[instance_index];
  let local = quad_corner(vertex_index);
  let radius = params.fluid.y;
  var output: DensitySplatOut;
  output.position = vec4<f32>(world_to_clip(particle.position + local * radius), 0.0, 1.0);
  output.local = local;
  output.foam = particle.foam;
  return output;
}

@fragment
fn density_fragment(input: DensitySplatOut) -> @location(0) vec4<f32> {
  let radius_squared = dot(input.local, input.local);
  if (radius_squared >= 1.0) { discard; }
  let weight = pow(1.0 - radius_squared, 3.0);
  return vec4<f32>(weight, input.foam * weight, 0.0, 0.0);
}

fn terrain_height(x: f32) -> f32 {
  let segment_count = u32(params.stone.w + 0.5);
  let raw_segment = floor((x - params.stone.x) / params.stone.y);
  let segment = u32(clamp(raw_segment, 0.0, f32(segment_count - 1u)));
  let a = surface_points[segment];
  let b = surface_points[segment + 1u];
  return mix(a.y, b.y, (x - a.x) / max(b.x - a.x, 1.0e-12));
}

fn hash21(point: vec2<f32>) -> f32 {
  let value = dot(point, vec2<f32>(127.1, 311.7));
  return fract(sin(value) * 43758.5453123);
}

fn value_noise(point: vec2<f32>) -> f32 {
  let cell = floor(point);
  let local = fract(point);
  let curve = local * local * (3.0 - 2.0 * local);
  let a = mix(hash21(cell), hash21(cell + vec2<f32>(1.0, 0.0)), curve.x);
  let b = mix(hash21(cell + vec2<f32>(0.0, 1.0)),
    hash21(cell + vec2<f32>(1.0, 1.0)), curve.x);
  return mix(a, b, curve.y);
}

fn scene_background(world: vec2<f32>) -> vec3<f32> {
  if (params.stone.w < 1.0) {
  let q = (world - params.wheel.xy) / params.wheel.z;
  let key = exp(-1.3 * dot(q + vec2f(.5,-.35),q + vec2f(.5,-.35)));
  let fill = exp(-12.0 * pow(abs(q.x + .28*q.y - .46),2.0));
  return vec3f(.028,.046,.062) + vec3f(.24,.30,.34)*key + vec3f(.08,.11,.13)*fill;

  }
  let bed = terrain_height(world.x);
  if (world.y >= bed) {
    let vertical = clamp((world.y - params.view.y) /
      max(params.view.w - params.view.y, 1.0e-6), 0.0, 1.0);
    return params.air_color.rgb * mix(0.74, 1.18, vertical);
  }
  let q = abs((world.x - params.terrain.z) / params.terrain.w);
  let base_bed = params.terrain.y + params.terrain.x
    * (world.x - params.terrain.z);
  let is_stone = select(0.0, 1.0, q < 1.0
    && terrain_height(world.x) - base_bed > 0.002
    && world.y > params.terrain.y + params.terrain.x
      * (world.x - params.terrain.z) - 0.035);
  let coarse = value_noise(world * vec2<f32>(8.0, 15.0));
  let grain = value_noise(world * vec2<f32>(51.0, 43.0) + vec2<f32>(7.1, 3.7));
  let material = mix(params.ground_color.rgb, params.rock_color.rgb, is_stone);
  let shallow = exp(-max(0.0, bed - world.y) * 11.0);
  return material * (0.72 + 0.22 * coarse + 0.09 * grain + 0.12 * shallow);
}

@vertex
fn fullscreen_vertex(@builtin(vertex_index) vertex_index: u32) -> FullscreenOut {
  var position = vec2<f32>(-1.0, -1.0);
  if (vertex_index == 1u) { position = vec2<f32>(3.0, -1.0); }
  if (vertex_index == 2u) { position = vec2<f32>(-1.0, 3.0); }
  var output: FullscreenOut;
  output.position = vec4<f32>(position, 0.0, 1.0);
  return output;
}

@group(0) @binding(2) var field_texture: texture_2d<f32>;
@group(0) @binding(3) var field_sampler: sampler;
@group(0) @binding(6) var background_texture: texture_2d<f32>;

fn field_at(uv: vec2<f32>) -> vec4<f32> {
  return textureSampleLevel(field_texture, field_sampler,
    clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
}

@fragment
fn background_fragment(input: FullscreenOut) -> @location(0) vec4<f32> {
  let screen_uv = input.position.xy / params.canvas.xy;
  let world = vec2<f32>(
    mix(params.view.x, params.view.z, screen_uv.x),
    mix(params.view.w, params.view.y, screen_uv.y));
  return vec4<f32>(scene_background(world), 1.0);
}

fn cached_background_at(uv: vec2<f32>) -> vec3<f32> {
  return textureSampleLevel(background_texture, field_sampler,
    clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
}

@fragment
fn composite_fragment(input: FullscreenOut) -> @location(0) vec4<f32> {
  let screen_uv = input.position.xy / params.canvas.xy;
  let world = vec2<f32>(
    mix(params.view.x, params.view.z, screen_uv.x),
    mix(params.view.w, params.view.y, screen_uv.y));
  let background_pixel = vec2<i32>(input.position.xy);
  var color = textureLoad(background_texture, background_pixel, 0).rgb;
  if (params.canvas.w < 0.5) { return vec4<f32>(color, 1.0); }

  let texel = 1.0 / params.canvas.xy;
  let field = field_at(screen_uv);
  let edge_width = max(fwidth(field.x) * 1.4, 0.018);
  let coverage = smoothstep(params.fluid.z - edge_width,
    params.fluid.z + edge_width, field.x);
  if (coverage <= 0.001) { return vec4<f32>(color, 1.0); }
  if (wheel_solid_at(world)) { return vec4<f32>(color, 1.0); }

  let gradient = vec2<f32>(
    field_at(screen_uv + vec2<f32>(texel.x, 0.0)).x
      - field_at(screen_uv - vec2<f32>(texel.x, 0.0)).x,
    field_at(screen_uv + vec2<f32>(0.0, texel.y)).x
      - field_at(screen_uv - vec2<f32>(0.0, texel.y)).x);
  let normal = normalize(vec2<f32>(-gradient.x,
    max(abs(gradient.y), 1.0e-4)));
  let refract_uv = screen_uv + vec2<f32>(gradient.x, -gradient.y)
    * params.fluid.w / max(field.x, 0.35);
  let refracted = cached_background_at(refract_uv);
  let surface_band = 1.0 - smoothstep(params.fluid.z,
    params.fluid.z + 1.35, field.x);
  let fresnel = 0.0204 + 0.9796 * pow(1.0 - clamp(normal.y, 0.0, 1.0), 5.0);
  let light_direction = normalize(vec2<f32>(-0.42, 0.91));
  let specular = pow(max(dot(normal, light_direction), 0.0), 72.0)
    * surface_band;
  // Clear water transmits the refracted scene. Keep only subtle wavelength
  // attenuation at depth; surface Fresnel/specular terms provide visibility.
  let absorption = 1.0 - exp(-0.34 * max(field.x - params.fluid.z, 0.0));
  var water = refracted * vec3<f32>(1.0 - 0.19 * absorption,
    1.0 - 0.058 * absorption, 1.0 - 0.022 * absorption);
  let reflected_air = mix(vec3<f32>(0.88, 0.92, 0.94),
    params.accent_color.rgb, 0.32 + 0.12 * sin(world.x * 4.3));
  water = mix(water, reflected_air, clamp(fresnel * surface_band * 0.58, 0.0, 0.7));
  water = water + params.accent_color.rgb
    * (specular * 0.74 + surface_band * 0.11);
  let foam = (1.0 - exp(-4.0 * max(field.y, 0.0)))
    * smoothstep(0.35, 0.78, field.x) * surface_band;
  water = mix(water, params.foam_color.rgb,
    clamp(foam * 0.86, 0.0, 0.9));
  color = mix(color, water, coverage * (0.68 + 0.26 * absorption));
  return vec4<f32>(color, 1.0);
}

@vertex
fn primary_vertex(@builtin(vertex_index) vertex_index: u32,
  @builtin(instance_index) instance_index: u32) -> PrimaryOut {
  let particle = particles[instance_index];
  let local = quad_corner(vertex_index);
  let pixel_world = (params.view.z - params.view.x) / max(params.canvas.x, 1.0);
  let diagnostic_radius = params.fluid.x * 0.46;
  let spray_radius = max(params.fluid.x * 0.13, pixel_world * 0.72);
  let radius = select(diagnostic_radius, spray_radius,
    particle.surface_class > 0u);
  var output: PrimaryOut;
  output.position = vec4<f32>(world_to_clip(particle.position + local * radius), 0.0, 1.0);
  output.local = local;
  output.foam = particle.foam;
  output.phase = f32(particle.surface_class);
  return output;
}

@fragment
fn primary_fragment(input: PrimaryOut) -> @location(0) vec4<f32> {
  if (params.canvas.w > 0.5 && input.phase < 0.5) { discard; }
  if (wheel_solid_at(pixel_to_world(input.position.xy))) { discard; }
  let radial = length(input.local);
  let aa = max(fwidth(radial) * 1.35, 0.012);
  let coverage = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, radial);
  if (coverage <= 0.001) { discard; }
  if (params.canvas.w < 0.5) {
    return vec4<f32>(params.water_color.rgb * coverage, coverage);
  }
  let rim = 1.0 - smoothstep(0.76 - aa, 0.89 + aa, radial);
  let isolated = select(0.0, 1.0, input.phase > 0.5);
  let fill = mix(params.water_color.rgb, params.foam_color.rgb,
    clamp(input.foam * 0.55 + isolated * 0.38, 0.0, 0.72));
  let alpha = coverage * mix(0.70 + 0.20 * rim, 0.88, isolated);
  return vec4<f32>(fill * alpha, alpha);
}

struct DiffuseOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) kind: f32,
  @location(2) is_active: f32,
};

@group(0) @binding(4) var<storage, read> diffuse_render: array<vec4<f32>>;

@vertex
fn diffuse_vertex(@builtin(vertex_index) vertex_index: u32,
  @builtin(instance_index) instance_index: u32) -> DiffuseOut {
  let marker = diffuse_render[instance_index];
  let local = quad_corner(vertex_index);
  let pixel_world = (params.view.z - params.view.x)
    / max(params.canvas.x, 1.0);
  let radius = max(marker.z, pixel_world * 0.78);
  var output: DiffuseOut;
  output.position = vec4<f32>(world_to_clip(marker.xy + local * radius), 0.0, 1.0);
  output.local = local;
  output.kind = marker.w;
  output.is_active = select(0.0, 1.0, marker.z > 0.0);
  return output;
}

@fragment
fn diffuse_fragment(input: DiffuseOut) -> @location(0) vec4<f32> {
  if (input.is_active < 0.5) { discard; }
  if (wheel_solid_at(pixel_to_world(input.position.xy))) { discard; }
  let radial = length(input.local);
  let aa = max(fwidth(radial) * 1.45, 0.015);
  let disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, radial);
  let ring = 1.0 - smoothstep(0.10, 0.10 + aa,
    abs(radial - 0.70));
  let bubble = select(0.0, 1.0, input.kind > 2.5);
  if (bubble > 0.5) {
    let screen_uv = input.position.xy / params.canvas.xy;
    if (field_at(screen_uv).x < params.fluid.z * 0.72) { discard; }
  }
  let coverage = mix(disc, ring, bubble);
  if (coverage <= 0.001) { discard; }
  let tint = mix(params.foam_color.rgb,
    params.accent_color.rgb, bubble * 0.34);
  let alpha = coverage * mix(0.66, 0.24, bubble);
  return vec4<f32>(tint * alpha, alpha);
}
`
);
var requireDevice3 = (device) => {
  if (!device || typeof device.createRenderPipelineAsync !== "function") {
    throw new TypeError("WebGPU device required for Liquid particle embedding");
  }
  return device;
};
var requireCanvas = (canvas) => {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new TypeError("Canvas required for Liquid particle embedding");
  }
  return canvas;
};
var normalizedColor = (value, fallback) => {
  const source = value ?? fallback;
  if (!Array.isArray(source) || source.length < 3 || source.slice(0, 3).some((channel) => !Number.isFinite(channel))) {
    throw new TypeError("Liquid particle embedding colors require finite RGB arrays");
  }
  return [source[0], source[1], source[2], Number.isFinite(source[3]) ? source[3] : 1];
};
var createBuffer3 = (device, label, size, usage) => device.createBuffer({
  label,
  size: Math.max(4, Math.ceil(size / 4) * 4),
  usage
});
async function createLiquidParticleEmbeddingGpu(deviceArgument, canvasArgument, worldRuntime, options = {}) {
  const device = requireDevice3(deviceArgument);
  const canvas = requireCanvas(canvasArgument);
  if (!worldRuntime?.particleBuffer || !worldRuntime?.diffuseRenderBuffer || !worldRuntime?.surfaceBuffer || !Number.isSafeInteger(worldRuntime.primaryCount) || worldRuntime.abi?.primaryStrideBytes !== 48 || worldRuntime.abi?.diffuseRenderStrideBytes !== 16 || worldRuntime.abi?.surfaceVertexStrideBytes !== 8 || !Number.isSafeInteger(worldRuntime.boundaryPacket?.segmentCount)) {
    throw new TypeError("Liquid particle GPU world runtime required for embedding");
  }
  if (worldRuntime.device !== device) {
    throw new TypeError("Liquid particle embedding and world must share one GPUDevice");
  }
  const context = canvas.getContext("webgpu");
  if (!context) throw new Error("Canvas WebGPU context unavailable");
  const format = options.format ?? navigator.gpu.getPreferredCanvasFormat();
  const colors = Object.fromEntries(Object.entries(DEFAULT_COLORS).map(([name, fallback]) => [
    name,
    normalizedColor(options.colors?.[name], fallback)
  ]));
  const maximumPixelRatio = Number.isFinite(options.maximumPixelRatio) ? Math.max(1, options.maximumPixelRatio) : 2;
  const shader = device.createShaderModule({
    label: "VKF Liquid particle embedding",
    code: LIQUID_PARTICLE_EMBEDDING_GPU_WGSL
  });
  if (typeof shader.getCompilationInfo === "function") {
    const compilation = await shader.getCompilationInfo();
    const errors = compilation.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(errors.map((message) => `line ${message.lineNum}:${message.linePos} ${message.message}`).join("\n"));
    }
  }
  const premultipliedBlend = {
    color: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" },
    alpha: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" }
  };
  const densityPipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Liquid continuous field splats",
    layout: "auto",
    vertex: { module: shader, entryPoint: "density_vertex" },
    fragment: {
      module: shader,
      entryPoint: "density_fragment",
      targets: [{ format: LIQUID_PARTICLE_FIELD_FORMAT_GPU, blend: {
        color: { operation: "add", srcFactor: "one", dstFactor: "one" },
        alpha: { operation: "add", srcFactor: "one", dstFactor: "one" }
      } }]
    },
    primitive: { topology: "triangle-strip" }
  });
  const compositePipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Liquid transparent continuous embedding",
    layout: "auto",
    vertex: { module: shader, entryPoint: "fullscreen_vertex" },
    fragment: {
      module: shader,
      entryPoint: "composite_fragment",
      targets: [{ format }]
    },
    primitive: { topology: "triangle-list" }
  });
  const backgroundPipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Liquid cached static scene background",
    layout: "auto",
    vertex: { module: shader, entryPoint: "fullscreen_vertex" },
    fragment: {
      module: shader,
      entryPoint: "background_fragment",
      targets: [{ format: "rgba16float" }]
    },
    primitive: { topology: "triangle-list" }
  });
  const primaryPipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Liquid analytic primary particles",
    layout: "auto",
    vertex: { module: shader, entryPoint: "primary_vertex" },
    fragment: {
      module: shader,
      entryPoint: "primary_fragment",
      targets: [{ format, blend: premultipliedBlend }]
    },
    primitive: { topology: "triangle-strip" }
  });
  const diffusePipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Liquid analytic spray foam bubbles",
    layout: "auto",
    vertex: { module: shader, entryPoint: "diffuse_vertex" },
    fragment: {
      module: shader,
      entryPoint: "diffuse_fragment",
      targets: [{ format, blend: premultipliedBlend }]
    },
    primitive: { topology: "triangle-strip" }
  });
  const paramsBuffer = createBuffer3(
    device,
    "VKF Liquid embedding params",
    320,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  );
  const sampler = device.createSampler({
    label: "VKF Liquid continuous field sampler",
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge"
  });
  let densityTexture = null;
  let densityView = null;
  let backgroundTexture = null;
  let backgroundView = null;
  let width = 0;
  let height = 0;
  let configured = false;
  let backgroundDirty = true;
  let densityBindGroup = null;
  let backgroundBindGroup = null;
  let compositeBindGroup = null;
  let primaryBindGroup = null;
  let diffuseBindGroup = null;
  const makeStorageBinding = (buffer, size) => ({ buffer, offset: 0, size });
  const rebuildBindGroups = () => {
    densityBindGroup = device.createBindGroup({
      label: "VKF Liquid density bindings",
      layout: densityPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: makeStorageBinding(
          worldRuntime.particleBuffer,
          worldRuntime.primaryCount * worldRuntime.abi.primaryStrideBytes
        ) },
        { binding: 1, resource: { buffer: paramsBuffer } }
      ]
    });
    backgroundBindGroup = device.createBindGroup({
      label: "VKF Liquid cached background bindings",
      layout: backgroundPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: paramsBuffer } },
        { binding: 5, resource: makeStorageBinding(
          worldRuntime.surfaceBuffer,
          (worldRuntime.boundaryPacket.segmentCount + 1) * worldRuntime.abi.surfaceVertexStrideBytes
        ) }
      ]
    });
    compositeBindGroup = device.createBindGroup({
      label: "VKF Liquid composite bindings",
      layout: compositePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: paramsBuffer } },
        { binding: 2, resource: densityView },
        { binding: 3, resource: sampler },
        { binding: 6, resource: backgroundView }
      ]
    });
    primaryBindGroup = device.createBindGroup({
      label: "VKF Liquid primary render bindings",
      layout: primaryPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: makeStorageBinding(
          worldRuntime.particleBuffer,
          worldRuntime.primaryCount * worldRuntime.abi.primaryStrideBytes
        ) },
        { binding: 1, resource: { buffer: paramsBuffer } }
      ]
    });
    diffuseBindGroup = device.createBindGroup({
      label: "VKF Liquid diffuse render bindings",
      layout: diffusePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: paramsBuffer } },
        { binding: 2, resource: densityView },
        { binding: 3, resource: sampler },
        { binding: 4, resource: makeStorageBinding(
          worldRuntime.diffuseRenderBuffer,
          worldRuntime.diffuseCapacity * worldRuntime.abi.diffuseRenderStrideBytes
        ) }
      ]
    });
  };
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(
      maximumPixelRatio,
      Math.max(1, globalThis.devicePixelRatio || 1)
    );
    const nextWidth = Math.max(1, Math.round((rect.width || canvas.width || 640) * pixelRatio));
    const nextHeight = Math.max(1, Math.round((rect.height || canvas.height || 360) * pixelRatio));
    if (nextWidth === width && nextHeight === height && configured) return false;
    width = nextWidth;
    height = nextHeight;
    canvas.width = width;
    canvas.height = height;
    context.configure({ device, format, alphaMode: "opaque" });
    if (densityTexture) densityTexture.destroy();
    if (backgroundTexture) backgroundTexture.destroy();
    densityTexture = device.createTexture({
      label: "VKF Liquid continuous field",
      size: { width, height, depthOrArrayLayers: 1 },
      format: LIQUID_PARTICLE_FIELD_FORMAT_GPU,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    });
    densityView = densityTexture.createView();
    backgroundTexture = device.createTexture({
      label: "VKF Liquid cached static scene background",
      size: { width, height, depthOrArrayLayers: 1 },
      format: "rgba16float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    });
    backgroundView = backgroundTexture.createView();
    configured = true;
    backgroundDirty = true;
    rebuildBindGroups();
    return true;
  };
  const updateParams = (time, mode, wheelAngle) => {
    const policy = worldRuntime.policy;
    const values = new Float32Array(80);
    const centerX = (policy.viewMinimum[0] + policy.viewMaximum[0]) * 0.5;
    const centerY = (policy.viewMinimum[1] + policy.viewMaximum[1]) * 0.5;
    let viewWidth = policy.viewMaximum[0] - policy.viewMinimum[0];
    let viewHeight = policy.viewMaximum[1] - policy.viewMinimum[1];
    const canvasAspect = width / Math.max(height, 1);
    const worldAspect = viewWidth / viewHeight;
    if (canvasAspect < worldAspect) viewHeight = viewWidth / canvasAspect;
    else viewWidth = viewHeight * canvasAspect;
    values.set([
      centerX - viewWidth * 0.5,
      centerY - viewHeight * 0.5,
      centerX + viewWidth * 0.5,
      centerY + viewHeight * 0.5
    ], 0);
    values.set([width, height, time, mode === "fluid" ? 1 : 0], 4);
    values.set([
      policy.particleSpacing,
      worldRuntime.seed.supportRadius,
      Number.isFinite(options.isoThreshold) ? options.isoThreshold : 1.32,
      Number.isFinite(options.refractionScale) ? options.refractionScale : 55e-4
    ], 8);
    values.set([
      policy.bedSlope,
      policy.bedAtStone,
      policy.stoneCenterX,
      policy.stoneHalfWidth
    ], 12);
    values.set([
      worldRuntime.boundaryPacket.minimumX,
      worldRuntime.boundaryPacket.uniformStepX,
      0,
      worldRuntime.boundaryPacket.segmentCount
    ], 16);
    values.set(colors.air, 20);
    values.set(colors.ground, 24);
    values.set(colors.rock, 28);
    values.set(colors.water, 32);
    values.set(colors.foam, 36);
    values.set(colors.accent, 40);
    const wheel = options.wheelGeometry;
    if (wheel) {
      const segments = wheel.segments ?? [];
      values.set([
        wheel.center[0],
        wheel.center[1],
        wheel.radius,
        wheel.half_width ?? worldRuntime.wheel?.barHalfWidth ?? 0.012
      ], 44);
      values.set([wheelAngle, Math.min(segments.length, 7), 1, 0], 48);
      for (let index = 0; index < Math.min(segments.length, 7); index++) {
        values.set(segments[index], 52 + index * 4);
      }
    }
    device.queue.writeBuffer(paramsBuffer, 0, values);
  };
  const setColors = (nextColors = {}) => {
    for (const [name, fallback] of Object.entries(DEFAULT_COLORS)) {
      if (!(name in nextColors)) continue;
      const normalized = normalizedColor(nextColors[name], fallback);
      if ((name === "air" || name === "ground" || name === "rock") && normalized.some((channel, index) => channel !== colors[name][index])) {
        backgroundDirty = true;
      }
      colors[name] = normalized;
    }
  };
  const render = (encoder, { time = 0, wheelAngle = 0, mode = "fluid" } = {}) => {
    if (!encoder || typeof encoder.beginRenderPass !== "function") {
      throw new TypeError("WebGPU command encoder required for Liquid embedding render");
    }
    if (mode !== "fluid" && mode !== "particles") {
      throw new RangeError("Liquid embedding mode must be fluid or particles");
    }
    resize();
    updateParams(time, mode, wheelAngle);
    if (backgroundDirty) {
      const backgroundPass = encoder.beginRenderPass({
        label: "VKF Liquid cached static scene background pass",
        colorAttachments: [{
          view: backgroundView,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: "clear",
          storeOp: "store"
        }]
      });
      backgroundPass.setPipeline(backgroundPipeline);
      backgroundPass.setBindGroup(0, backgroundBindGroup);
      backgroundPass.draw(3);
      backgroundPass.end();
      backgroundDirty = false;
    }
    const densityPass = encoder.beginRenderPass({
      label: "VKF Liquid continuous field pass",
      colorAttachments: [{
        view: densityView,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store"
      }]
    });
    densityPass.setPipeline(densityPipeline);
    densityPass.setBindGroup(0, densityBindGroup);
    densityPass.draw(4, worldRuntime.primaryCount);
    densityPass.end();
    const target = context.getCurrentTexture().createView();
    const scenePass = encoder.beginRenderPass({
      label: "VKF Liquid embedding pass",
      colorAttachments: [{
        view: target,
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: "clear",
        storeOp: "store"
      }]
    });
    scenePass.setPipeline(compositePipeline);
    scenePass.setBindGroup(0, compositeBindGroup);
    scenePass.draw(3);
    if (mode === "particles") {
      scenePass.setPipeline(primaryPipeline);
      scenePass.setBindGroup(0, primaryBindGroup);
      scenePass.draw(4, worldRuntime.primaryCount);
    } else {
      scenePass.setPipeline(diffusePipeline);
      scenePass.setBindGroup(0, diffuseBindGroup);
      scenePass.draw(4, worldRuntime.diffuseCapacity);
    }
    scenePass.end();
  };
  const destroy = () => {
    if (densityTexture) densityTexture.destroy();
    if (backgroundTexture) backgroundTexture.destroy();
    paramsBuffer.destroy();
  };
  resize();
  return Object.freeze({
    kind: "liquid-particle-embedding-gpu:v1",
    render,
    resize,
    setColors,
    destroy,
    get width() {
      return width;
    },
    get height() {
      return height;
    }
  });
}

// runtime-wheel-44/vf-granular-particle-embedding-gpu.mjs
var PARTICLE_STRIDE_BYTES = 32;
var GRANULAR_FIELD_FORMAT_GPU = "rgba16float";
var DEFAULT_COLORS2 = Object.freeze({
  air: Object.freeze([0.035, 0.043, 0.048, 1]),
  wall: Object.freeze([0.18, 0.165, 0.135, 1]),
  floor: Object.freeze([0.12, 0.105, 0.082, 1]),
  sand: Object.freeze([0.78, 0.64, 0.43, 1]),
  particles: Object.freeze([0.24, 0.76, 0.93, 1])
});
var GRANULAR_PARTICLE_EMBEDDING_GPU_LOD = Object.freeze({
  minimumRasterRadiusPixels: 0.65,
  glintFadeStartPixels: 0.9,
  glintFullPixels: 2.25,
  looseGrainRadiusPixels: 0.65,
  packedDensityStart: 1.05,
  packedDensityEnd: 1.65
});
var GRANULAR_PARTICLE_EMBEDDING_GPU_WGSL = (
  /* wgsl */
  `
struct Grain {
  position: vec2<f32>,
  velocity: vec2<f32>,
  previous_position: vec2<f32>,
  id: u32,
  contact_count: u32,
};

struct RenderParams {
  view: vec4<f32>,
  canvas: vec4<f32>,
  material: vec4<f32>,
  chamber: vec4<f32>,
  air_color: vec4<f32>,
  wall_color: vec4<f32>,
  floor_color: vec4<f32>,
  sand_color: vec4<f32>,
  particle_color: vec4<f32>,
  light: vec4<f32>,
  visual: vec4<f32>,
  boundary: vec4<f32>,
  boundary_pose: vec4<f32>,
};

struct FullscreenOut {
  @builtin(position) position: vec4<f32>,
};

struct GrainOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) area_scale: f32,
  @interpolate(flat) @location(2) id: u32,
  @interpolate(flat) @location(3) contact_count: u32,
  @location(4) world_position: vec2<f32>,
  @location(5) velocity: vec2<f32>,
};

struct DensitySplatOut {
  @builtin(position) position: vec4<f32>,
  @location(0) local: vec2<f32>,
  @location(1) velocity: vec2<f32>,
  @interpolate(flat) @location(2) airborne: f32,
};

@group(0) @binding(0) var<storage, read> grains: array<Grain>;
@group(0) @binding(1) var<uniform> params: RenderParams;
@group(0) @binding(2) var field_texture: texture_2d<f32>;
@group(0) @binding(3) var field_sampler: sampler;
@group(0) @binding(5) var<storage, read> boundary_segments: array<vec4<f32>>;

fn world_to_clip(world: vec2<f32>) -> vec2<f32> {
  return (world - params.view.xy) / (params.view.zw - params.view.xy) * 2.0 - 1.0;
}

fn sand_solid_at(world: vec2<f32>) -> bool {
  let relative = world - params.boundary.xy;
  if (length(relative) >= params.boundary.z - params.boundary.w) { return true; }
  let c = cos(params.boundary_pose.x);
  let s = sin(params.boundary_pose.x);
  let local = vec2<f32>(c * relative.x + s * relative.y,
    -s * relative.x + c * relative.y);
  for (var segment = 0u; segment < u32(params.boundary_pose.y); segment++) {
    let bar = boundary_segments[segment];
    let edge = bar.zw - bar.xy;
    let along = clamp(dot(local - bar.xy, edge)
      / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
    if (length(local - (bar.xy + edge * along)) <= params.boundary.w) {
      return true;
    }
  }
  return false;
}

fn quad_corner(vertex_index: u32) -> vec2<f32> {
  let x = select(-1.0, 1.0, vertex_index == 1u || vertex_index == 3u);
  let y = select(-1.0, 1.0, vertex_index >= 2u);
  return vec2<f32>(x, y);
}

fn mix_u32(value: u32) -> u32 {
  var mixed = value;
  mixed ^= mixed >> 16u;
  mixed *= 0x7feb352du;
  mixed ^= mixed >> 15u;
  mixed *= 0x846ca68bu;
  mixed ^= mixed >> 16u;
  return mixed;
}

fn stable_unit(value: u32) -> f32 {
  return f32(mix_u32(value) >> 8u) * (1.0 / 16777216.0);
}

fn mineral_color(id: u32) -> vec3<f32> {
  let mineral = stable_unit(id ^ 0x51a7d39bu);
  let tone = 0.80 + 0.30 * stable_unit(id ^ 0x9e3779b9u);
  let quartz = 1.0 - smoothstep(0.08, 0.18, mineral);
  let iron = smoothstep(0.82, 0.97, mineral);
  var color = params.sand_color.rgb;
  color = mix(color, vec3<f32>(0.95, 0.91, 0.82), quartz * 0.58);
  color = mix(color, vec3<f32>(0.47, 0.24, 0.10), iron * 0.42);
  return clamp(color * tone, vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn fullscreen_vertex(@builtin(vertex_index) vertex_index: u32) -> FullscreenOut {
  var position = vec2<f32>(-1.0, -1.0);
  if (vertex_index == 1u) { position = vec2<f32>(3.0, -1.0); }
  if (vertex_index == 2u) { position = vec2<f32>(-1.0, 3.0); }
  var output: FullscreenOut;
  output.position = vec4<f32>(position, 0.0, 1.0);
  return output;
}

fn chamber_checker(world: vec2<f32>) -> f32 {
  let chamber_size = max(params.chamber.zw - params.chamber.xy, vec2<f32>(1.0e-5));
  let cell_size = max(params.canvas.w * 7.0, min(chamber_size.x, chamber_size.y) / 28.0);
  let cell = vec2<i32>(floor((world - params.chamber.xy) / cell_size));
  return f32((cell.x + cell.y) & 1);
}

@fragment
fn background_fragment(input: FullscreenOut) -> @location(0) vec4<f32> {
  let screen_uv = input.position.xy / params.canvas.xy;
  let world = vec2<f32>(
    mix(params.view.x, params.view.z, screen_uv.x),
    mix(params.view.w, params.view.y, screen_uv.y));
  let view_height = max(params.view.w - params.view.y, 1.0e-6);
  let vertical = clamp((world.y - params.view.y) / view_height, 0.0, 1.0);
  var color = params.air_color.rgb * mix(0.68, 1.16, vertical);

  return vec4<f32>(color, 1.0);
}

@vertex
fn grain_vertex(@builtin(vertex_index) vertex_index: u32,
  @builtin(instance_index) instance_index: u32) -> GrainOut {
  let grain = grains[instance_index];
  let local = quad_corner(vertex_index);
  let pixel_world = (params.view.z - params.view.x) / max(params.canvas.x, 1.0);
  let visible_radius = max(params.canvas.w, pixel_world * 0.72);
  let world_position = grain.position + local * visible_radius;
  var output: GrainOut;
  output.position = vec4<f32>(world_to_clip(world_position),
    0.0, 1.0);
  output.local = local;
  output.area_scale = 1.0;
  output.id = grain.id;
  output.contact_count = grain.contact_count;
  output.world_position = world_position;
  output.velocity = grain.velocity;
  return output;
}

@vertex
fn density_vertex(@builtin(vertex_index) vertex_index: u32,
  @builtin(instance_index) instance_index: u32) -> DensitySplatOut {
  let grain = grains[instance_index];
  let local = quad_corner(vertex_index);
  let speed = length(grain.velocity);
  let motion_direction = select(vec2<f32>(0.0, 1.0),
    grain.velocity / max(speed, 1.0e-6), speed > 1.0e-6);
  let motion_normal = vec2<f32>(-motion_direction.y, motion_direction.x);
  let airborne = (grain.contact_count == 0u && grain.velocity.y < -0.04)
    || grain.velocity.y < -0.20;
  // Packed material needs a wider reconstruction kernel to hide the guide
  // lattice. Freefall deposits its mass along a short upstream trajectory,
  // so nearby guides form a flow field rather than isolated round blobs.
  let radius = params.canvas.w * select(3.2, 1.8, airborne);
  let stretch = select(1.0 + clamp(speed * 0.055, 0.0, 0.34),
    1.0, airborne);
  let trail_length = clamp(speed * 0.055, 2.0 * radius, 4.0 * radius);
  let packed_offset = (motion_normal * local.x
    + motion_direction * local.y * stretch) * radius;
  let falling_offset = motion_normal * local.x * radius
    + motion_direction * (local.y - 1.0) * trail_length * 0.5;
  let offset = select(packed_offset, falling_offset, airborne);
  var output: DensitySplatOut;
  output.position = vec4<f32>(world_to_clip(grain.position + offset), 0.0, 1.0);
  output.local = local;
  output.velocity = grain.velocity;
  // Neighbor contact alone does not make a descending cluster supported.
  // Fast downward flow remains discrete even when its guides touch.
  // Integral of (1-r^2)^2 over a unit disk is pi/3. Compensate for the
  // swept ellipse area so field alpha still represents physical grain area.
  output.airborne = select(0.0,
    6.0 * params.canvas.w * params.canvas.w
      / max(radius * trail_length, 1.0e-8), airborne);
  return output;
}

@fragment
fn density_fragment(input: DensitySplatOut) -> @location(0) vec4<f32> {
  let radius_squared = dot(input.local, input.local);
  if (radius_squared >= 1.0) { discard; }
  let weight = pow(1.0 - radius_squared, 2.0);
  // The fourth channel records unsupported falling material, not color.
  // A fast-moving supported heap must not be cut into smoky holes.
  let mass_weight = weight * select(1.0, input.airborne,
    input.airborne > 0.0);
  return vec4<f32>(mass_weight, input.velocity * mass_weight,
    input.airborne * weight);
}

fn fresnel_schlick(cosine: f32, f0: f32) -> f32 {
  return f0 + (1.0 - f0) * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}

fn ggx_distribution(n_dot_h: f32, roughness: f32) -> f32 {
  let alpha = roughness * roughness;
  let alpha_squared = alpha * alpha;
  let denominator = n_dot_h * n_dot_h * (alpha_squared - 1.0) + 1.0;
  return alpha_squared / max(3.14159265 * denominator * denominator, 1.0e-5);
}

fn smith_visibility_term(n_dot_direction: f32, roughness: f32) -> f32 {
  let k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
  return n_dot_direction / max(n_dot_direction * (1.0 - k) + k, 1.0e-5);
}

fn stable_microfacet(normal: vec3<f32>, id: u32) -> vec3<f32> {
  let helper = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0),
    abs(normal.y) > 0.85);
  let tangent = normalize(cross(helper, normal));
  let bitangent = cross(normal, tangent);
  let azimuth = stable_unit(id ^ 0xa511e9b3u) * 6.28318531;
  let tilt = 0.08 + 0.46 * sqrt(stable_unit(id ^ 0x63d83595u));
  return normalize(normal * cos(tilt)
    + (tangent * cos(azimuth) + bitangent * sin(azimuth)) * sin(tilt));
}

fn stable_glint(normal: vec3<f32>, half_vector: vec3<f32>, id: u32,
  n_dot_l: f32) -> f32 {
  let selector = stable_unit(id ^ 0xc2b2ae35u);
  let density = params.material.z;
  let safe_density = max(density, 1.0e-4);
  let gate = smoothstep(1.0 - safe_density,
    1.0 - safe_density * 0.18, selector)
    * select(0.0, 1.0, density > 0.0);
  let microfacet = stable_microfacet(normal, id);
  let alignment_error = 1.0 - max(dot(microfacet, half_vector), 0.0);
  let physical_pixel_radius = params.canvas.w * params.canvas.x
    / max(params.view.z - params.view.x, 1.0e-6);
  let footprint_width = clamp(0.035 + 0.18 / max(physical_pixel_radius, 0.5),
    0.035, 0.22);
  let lobe = exp(-alignment_error
    / max(footprint_width * footprint_width, 1.0e-4));
  let resolved = smoothstep(0.9, 2.25, physical_pixel_radius);
  let strength = params.material.w * mix(0.12, 1.0, resolved);
  let variation = 0.45 + 0.55 * stable_unit(id ^ 0x27d4eb2fu);
  return gate * lobe * n_dot_l * strength * variation;
}

fn sand_shading(local: vec2<f32>, id: u32, contact_count: u32) -> vec3<f32> {
  let radius_squared = min(dot(local, local), 1.0);
  let normal = normalize(vec3<f32>(local, sqrt(max(1.0 - radius_squared, 0.0))));
  let view_direction = vec3<f32>(0.0, 0.0, 1.0);
  let light_direction = normalize(params.light.xyz);
  let half_sum = light_direction + view_direction;
  let half_vector = normalize(select(vec3<f32>(1.0, 0.0, 0.0), half_sum,
    dot(half_sum, half_sum) > 1.0e-8));
  let n_dot_l = max(dot(normal, light_direction), 0.0);
  let n_dot_v = max(dot(normal, view_direction), 0.0);
  let n_dot_h = max(dot(normal, half_vector), 0.0);
  let v_dot_h = max(dot(view_direction, half_vector), 0.0);
  let roughness_variation = stable_unit(id ^ 0x165667b1u) - 0.5;
  let roughness = clamp(params.material.x + roughness_variation * 0.18, 0.24, 0.96);
  let fresnel = fresnel_schlick(v_dot_h, params.material.y);
  let distribution = ggx_distribution(n_dot_h, roughness);
  let geometry = smith_visibility_term(n_dot_l, roughness)
    * smith_visibility_term(n_dot_v, roughness);
  let specular = distribution * geometry * fresnel
    / max(4.0 * n_dot_l * n_dot_v, 1.0e-4);
  let albedo = mineral_color(id);
  let contact_ao = mix(1.0, 0.86, clamp(f32(contact_count) / 8.0, 0.0, 1.0));
  let ambient = albedo * (0.16 + 0.10 * max(normal.y, 0.0));
  let diffuse = albedo * (1.0 - fresnel) * n_dot_l * (1.0 / 3.14159265);
  let glint = stable_glint(normal, half_vector, id, n_dot_l);
  return (ambient + diffuse * params.light.w) * contact_ao
    + vec3<f32>((specular * 0.62 + glint) * params.light.w);
}

fn pixel_noise(pixel: vec2<f32>, phase: u32) -> f32 {
  // World positions may be negative. Clamping them to zero makes every
  // negative x share a row seed and every negative y share a column seed.
  let x = bitcast<u32>(i32(floor(pixel.x)));
  let y = bitcast<u32>(i32(floor(pixel.y)));
  return stable_unit((x * 0x9e3779b9u) ^ (y * 0x85ebca6bu)
    ^ (phase * 0xc2b2ae35u));
}

fn field_at(uv: vec2<f32>) -> vec4<f32> {
  return textureSampleLevel(field_texture, field_sampler,
    clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
}

fn closed_density_at(uv: vec2<f32>) -> f32 {
  // Integrate over roughly one represented grain footprint. Point sampling
  // exposes the seed lattice as horizontal/vertical stripes in settled sand.
  let offset = params.canvas.w * params.canvas.x
    / max(params.view.z - params.view.x, 1.0e-6)
    / params.canvas.xy;
  let center = field_at(uv);
  let left = field_at(uv - vec2<f32>(offset.x, 0.0));
  let right = field_at(uv + vec2<f32>(offset.x, 0.0));
  let below = field_at(uv - vec2<f32>(0.0, offset.y));
  let above = field_at(uv + vec2<f32>(0.0, offset.y));
  return (max(center.x - center.w, 0.0)
    + max(left.x - left.w, 0.0)
    + max(right.x - right.w, 0.0)
    + max(below.x - below.w, 0.0)
    + max(above.x - above.w, 0.0)) * 0.2;
}

@fragment
fn material_composite_fragment(input: FullscreenOut) -> @location(0) vec4<f32> {
  let uv = input.position.xy / params.canvas.xy;
  let field = field_at(uv);
  let density = closed_density_at(uv);
  let edge_width = clamp(fwidth(density) * 1.15, 0.018, 0.06);
  let field_velocity = field.yz / max(field.x, 1.0e-5);
  // Low coverage alone does not mean motion: the edge of a resting pile is
  // sparse too. Only a measured moving field may become a diffuse fall.
  // One isolated compact splat peaks at one. Only overlapping neighborhoods
  // reconstruct a packed surface: isolated grains must not become mud blobs.
  let packed_coverage = smoothstep(1.35 - edge_width,
    1.35 + edge_width, density);
  // The packed surface excludes airborne mass. Freefall remains a continuous
  // projected-density field; physical guides never become visible disks.
  var coverage = packed_coverage;
  let airborne_density = max(field.w, 0.0);

  let screen_uv = input.position.xy / params.canvas.xy;
  let world = vec2<f32>(
    mix(params.view.x, params.view.z, screen_uv.x),
    mix(params.view.w, params.view.y, screen_uv.y));
  // Reconstruct the contact skin up to the inner rim. Sparse guide centres
  // stay one radius away from steel; their visible surface must not.
  let rim_gap = params.boundary.z - params.boundary.w
    - length(world - params.boundary.xy);
  var solid_gap = rim_gap;
  if (rim_gap < 0.0) { coverage = 0.0; }
  else {
    let near_rim = 1.0 - smoothstep(0.0,
      params.canvas.w * 1.35, rim_gap);
    coverage = max(coverage,
      smoothstep(0.18, 0.72, density) * near_rim);
  }
  if (density > 0.12 || airborne_density > 0.0001) {
    let relative = world - params.boundary.xy;
    let c = cos(params.boundary_pose.x);
    let s = sin(params.boundary_pose.x);
    let local = vec2<f32>(c * relative.x + s * relative.y,
      -s * relative.x + c * relative.y);
    var bar_gap = 1.0e6;
    var bar_outward = vec2<f32>(0.0);
    for (var segment = 0u; segment < u32(params.boundary_pose.y); segment++) {
      let bar = boundary_segments[segment];
      let edge = bar.zw - bar.xy;
      let along = clamp(dot(local - bar.xy, edge)
        / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
      let separation = local - (bar.xy + edge * along);
      let gap = length(separation) - params.boundary.w;
      if (gap < bar_gap) {
        bar_gap = gap;
        let normal = separation / max(length(separation), 1.0e-6);
        bar_outward = vec2<f32>(c * normal.x - s * normal.y,
          s * normal.x + c * normal.y);
      }
    }
    solid_gap = min(solid_gap, bar_gap);
    if (bar_gap < 0.0) { coverage = 0.0; }
    else {
      // Close only sub-grain contact gaps on the material side of a solid.
      // Sample outward into the same pile; never paint through the boundary.
      let near_bar = 1.0 - smoothstep(0.0,
        params.canvas.w * 2.4, bar_gap);
      let support_world = world + bar_outward * params.canvas.w * 1.5;
      let support_uv = vec2<f32>(
        (support_world.x - params.view.x) / (params.view.z - params.view.x),
        (params.view.w - support_world.y) / (params.view.w - params.view.y));
      let support_density = max(density,
        closed_density_at(support_uv) * 0.82);
      coverage = max(coverage,
        smoothstep(0.18, 0.72, support_density) * near_bar);
    }
  }
  // Airborne splats already carry area-normalized mass. Alpha stays
  // continuous; subpixel noise changes tone, not geometry or mass.
  let visual_pixel_world = (params.view.z - params.view.x)
    / max(params.canvas.x, 1.0);
  let visual_seed = pixel_noise(floor((world
    - field_velocity * params.floor_color.w) / visual_pixel_world),
    0xa511e9b3u);
  let airborne_alpha = clamp(airborne_density, 0.0, 1.0)
    * (0.94 + 0.12 * visual_seed);
  let visual_coverage = select(airborne_alpha, 0.0, solid_gap < 0.0);
  coverage = 1.0 - (1.0 - coverage) * (1.0 - visual_coverage);
  let view_height = max(params.view.w - params.view.y, 1.0e-6);
  let vertical = clamp((world.y - params.view.y) / view_height, 0.0, 1.0);
  let background = params.air_color.rgb * mix(0.68, 1.16, vertical);
  if (coverage <= 0.001) { return vec4<f32>(background, 1.0); }

  // Density is coverage, not a liquid height field. Turning its gradient into
  // normals invents rounded menisci and glossy dents in a cohesionless heap.
  let normal = vec3<f32>(0.0, 0.0, 1.0);
  let light_direction = normalize(params.light.xyz);
  let diffuse = 0.42 + 0.58 * max(dot(normal, light_direction), 0.0);

  let velocity = field_velocity;
  let speed = length(velocity);
  let motion = smoothstep(0.08, 0.24, speed);
  let direction = select(vec2<f32>(0.0, 1.0), velocity / max(speed, 1.0e-6),
    speed > 1.0e-6);
  // A resting pile has a world-locked mineral pattern. Density-weighted guide
  // IDs can change with tiny contact jitter even when no sand visibly moves.
  let locked_seed = pixel_noise(floor(world * 950.0), 0u);
  let flowing_seed = pixel_noise(floor((world
    - field_velocity * params.floor_color.w) * 950.0), 0u);
  let material_seed = mix(locked_seed, flowing_seed, motion);
  let material_phase = u32(clamp(material_seed, 0.0, 1.0) * 16777215.0);
  let fine = stable_unit(material_phase ^ 0x9e3779b9u);
  let pixel_world = (params.view.z - params.view.x)
    / max(params.canvas.x, 1.0);
  let next_seed = pixel_noise(floor((world + direction * pixel_world
    - field_velocity * params.floor_color.w) * 950.0), 0u);
  let fine_next = stable_unit(u32(clamp(next_seed, 0.0, 1.0)
    * 16777215.0) ^ 0x9e3779b9u);
  let mineral_noise = stable_unit(material_phase ^ 0x85ebca6bu);
  let stream = stable_unit(material_phase ^ 0xc2b2ae35u);

  var sand = params.sand_color.rgb * (0.79 + fine * 0.35);
  sand = mix(sand, vec3<f32>(0.95, 0.91, 0.82),
    smoothstep(0.93, 0.995, mineral_noise) * 0.60);
  // Reconstructed density has lattice-row variation even in a static pile;
  // using it as a lighting term prints those rows into the material surface.
  sand *= diffuse;
  sand *= 0.96 + 0.08 * mix(fine, stream, motion);
  sand *= mix(1.0, 0.56, params.visual.w);
  // Contact shadow is tied to authored solid geometry, not clock noise.
  let contact_band = 1.0 - smoothstep(0.0,
    params.canvas.w * 2.4, max(solid_gap, 0.0));
  sand *= 1.0 - contact_band * (0.12 + 0.06 * (1.0 - motion));

  let sparkle = smoothstep(0.982, 0.9995, fine);
  let motion_shimmer = abs(fine - fine_next) * motion;
  let glimmer = sparkle * params.material.w * 0.28
    + motion * (sparkle * params.material.w * 0.08
      + motion_shimmer * 0.06);
  sand += vec3<f32>(0.86, 0.84, 0.76) * glimmer * params.light.w;
  return vec4<f32>(mix(background, sand, coverage), 1.0);
}

fn sand_material_shading(input: GrainOut) -> vec3<f32> {
  let speed = length(input.velocity);
  let motion = smoothstep(0.04, 0.85, speed);
  let direction = select(vec2<f32>(0.0, 1.0), input.velocity / max(speed, 1.0e-6),
    speed > 1.0e-6);
  let cross_direction = vec2<f32>(-direction.y, direction.x);
  let time = params.floor_color.w;
  let settled_phase = 0u;
  let moving_phase = u32(floor(time * (5.0 + speed * 7.0)));
  let phase = select(settled_phase, moving_phase, motion > 0.05);
  let fine = pixel_noise(floor(input.position.xy), phase);
  let neighbor_fine = pixel_noise(floor(input.position.xy) + vec2<f32>(1.0, 0.0), phase);
  let stream_phase = dot(input.position.xy, cross_direction) * 2.35
    - time * speed * 18.0 + stable_unit(input.id ^ 0xa511e9b3u) * 6.28318531;
  let stream_detail = sin(stream_phase) * 0.5 + 0.5;
  let mineral_variation = pixel_noise(floor(input.position.xy * 0.5), 0u);
  var mineral = params.sand_color.rgb * (0.94 + fine * 0.10);
  mineral = mix(mineral, vec3<f32>(0.78, 0.69, 0.52),
    smoothstep(0.965, 0.998, mineral_variation) * 0.42);
  let contact_ao = mix(1.0, 0.95,
    clamp(f32(input.contact_count) / 12.0, 0.0, 1.0));
  let light_direction = normalize(params.light.xyz);
  let surface_normal = normalize(vec3<f32>(input.local * 0.025, 1.0));
  let diffuse = 0.38 + 0.62 * max(dot(surface_normal, light_direction), 0.0);
  var color = mineral * diffuse * contact_ao;
  color = color * (0.94 + 0.10 * mix(fine, stream_detail, motion));
  color *= mix(1.0, 0.56, params.visual.w);
  // Sparse sub-grain highlights form a high-frequency mineral glimmer. During
  // pouring the neighboring-pixel difference becomes a directional shimmer,
  // preserving motion below the physical grain footprint.
  let sparkle_gate = smoothstep(0.975, 0.999, fine);
  let motion_shimmer = abs(fine - neighbor_fine) * motion;
  let glimmer = motion * (sparkle_gate * params.material.w * 0.24
    + motion_shimmer * 0.06) * params.light.w;
  return color + vec3<f32>(0.86, 0.84, 0.76) * glimmer;
}

@fragment
fn grain_fragment(input: GrainOut) -> @location(0) vec4<f32> {
  let radial = length(input.local);
  let aa = max(fwidth(radial) * 1.15, 1.0e-4);
  let coverage = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, radial);
  if (coverage <= 0.001) { discard; }
  let radius_squared = min(dot(input.local, input.local), 1.0);
  let dome = sqrt(max(1.0 - radius_squared, 0.0));
  let contact = clamp(f32(input.contact_count) / 8.0, 0.0, 1.0);
  let color = mix(params.particle_color.rgb,
    vec3<f32>(1.0, 0.46, 0.16), contact * 0.58) * (0.66 + 0.34 * dome);
  return vec4<f32>(color * coverage, coverage);
}
`
);
var requireDevice4 = (device) => {
  if (!device || typeof device.createRenderPipelineAsync !== "function") {
    throw new TypeError("WebGPU device required for granular particle embedding");
  }
  return device;
};
var requireCanvas2 = (canvas) => {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new TypeError("Canvas required for granular particle embedding");
  }
  return canvas;
};
var finitePair = (value) => value != null && value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
var runtimeParticleCount = (runtime) => {
  const count = Number.isSafeInteger(runtime?.particleCount) ? runtime.particleCount : runtime?.primaryCount;
  return Number.isSafeInteger(count) && count > 0 ? count : null;
};
var hasGrainAbi = (runtime) => runtime?.abi?.particleStrideBytes === PARTICLE_STRIDE_BYTES && (!runtime.abi.particleFields || runtime.abi.particleFields.length === 5 && runtime.abi.particleFields[0] === "position" && runtime.abi.particleFields[1] === "velocity" && runtime.abi.particleFields[2] === "previous_position" && runtime.abi.particleFields[3] === "id" && runtime.abi.particleFields[4] === "contact_count");
var requireWorldRuntime = (runtime, device) => {
  const count = runtimeParticleCount(runtime);
  const policy = runtime?.policy;
  if (!runtime?.particleBuffer || count === null || !hasGrainAbi(runtime) || !finitePair(policy?.viewMinimum) || !finitePair(policy?.viewMaximum) || !finitePair(policy?.worldMinimum) || !finitePair(policy?.worldMaximum) || policy.viewMaximum[0] <= policy.viewMinimum[0] || policy.viewMaximum[1] <= policy.viewMinimum[1] || policy.worldMaximum[0] <= policy.worldMinimum[0] || policy.worldMaximum[1] <= policy.worldMinimum[1] || !Number.isFinite(policy.grainRadius) || policy.grainRadius <= 0) {
    throw new TypeError("Granular particle GPU world runtime required for embedding");
  }
  if (runtime.device !== device) {
    throw new TypeError("Granular particle embedding and world must share one GPUDevice");
  }
  return count;
};
var normalizedColor2 = (value, fallback) => {
  const source = value ?? fallback;
  if (!Array.isArray(source) && !ArrayBuffer.isView(source) || source.length < 3 || ![source[0], source[1], source[2]].every(Number.isFinite)) {
    throw new TypeError("Granular particle embedding colors require finite RGB arrays");
  }
  const alpha = source.length > 3 ? source[3] : 1;
  if (!Number.isFinite(alpha)) {
    throw new TypeError("Granular particle embedding colors require finite RGB arrays");
  }
  return [source[0], source[1], source[2], alpha];
};
var finiteRange = (value, fallback, minimum, maximum, name) => {
  const result = value ?? fallback;
  if (!Number.isFinite(result) || result < minimum || result > maximum) {
    throw new RangeError(`${name} must be from ${minimum} through ${maximum}`);
  }
  return result;
};
var normalizedDirection = (value) => {
  const source = value ?? [-0.42, 0.68, 0.6];
  if (!Array.isArray(source) && !ArrayBuffer.isView(source) || source.length !== 3 || ![source[0], source[1], source[2]].every(Number.isFinite)) {
    throw new TypeError("Granular particle embedding lightDirection must be finite xyz");
  }
  const length = Math.hypot(source[0], source[1], source[2]);
  if (!(length > 0)) {
    throw new RangeError("Granular particle embedding lightDirection must be nonzero");
  }
  return [source[0] / length, source[1] / length, source[2] / length];
};
var createBuffer4 = (device, label, size, usage) => device.createBuffer({
  label,
  size: Math.max(4, Math.ceil(size / 4) * 4),
  usage
});
var preferredFormat = () => {
  const format = globalThis.navigator?.gpu?.getPreferredCanvasFormat?.();
  if (!format) {
    throw new Error("WebGPU preferred canvas format unavailable");
  }
  return format;
};
async function createGranularParticleEmbeddingGpu(deviceArgument, canvasArgument, worldRuntime, options = {}) {
  const device = requireDevice4(deviceArgument);
  const canvas = requireCanvas2(canvasArgument);
  const particleCount = requireWorldRuntime(worldRuntime, device);
  const context = canvas.getContext("webgpu");
  if (!context) throw new Error("Canvas WebGPU context unavailable");
  const format = options.format ?? preferredFormat();
  const maximumPixelRatio = finiteRange(
    options.maximumPixelRatio,
    2,
    1,
    4,
    "maximumPixelRatio"
  );
  const roughness = finiteRange(options.roughness, 0.72, 0.05, 1, "roughness");
  const fresnelF0 = finiteRange(options.fresnelF0, 0.04, 0, 1, "fresnelF0");
  const glintDensity = finiteRange(
    options.glintDensity,
    0.055,
    0,
    0.25,
    "glintDensity"
  );
  const glintStrength = finiteRange(
    options.glintStrength,
    0.3,
    0,
    2,
    "glintStrength"
  );
  const lightIntensity = finiteRange(
    options.lightIntensity,
    1.35,
    0,
    8,
    "lightIntensity"
  );
  const lightDirection = normalizedDirection(options.lightDirection);
  const colors = Object.fromEntries(Object.entries(DEFAULT_COLORS2).map(([name, fallback]) => [
    name,
    normalizedColor2(options.colors?.[name], fallback)
  ]));
  const shader = device.createShaderModule({
    label: "VKF Granular particle embedding",
    code: GRANULAR_PARTICLE_EMBEDDING_GPU_WGSL
  });
  if (typeof shader.getCompilationInfo === "function") {
    const compilation = await shader.getCompilationInfo();
    const errors = compilation.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(errors.map((message) => `line ${message.lineNum}:${message.linePos} ${message.message}`).join("\n"));
    }
  }
  const backgroundPipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Granular static chamber background",
    layout: "auto",
    vertex: { module: shader, entryPoint: "fullscreen_vertex" },
    fragment: { module: shader, entryPoint: "background_fragment", targets: [{ format }] },
    primitive: { topology: "triangle-list" }
  });
  const particlePipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Granular instanced analytic grains",
    layout: "auto",
    vertex: { module: shader, entryPoint: "grain_vertex" },
    fragment: {
      module: shader,
      entryPoint: "grain_fragment",
      targets: [{
        format,
        blend: {
          color: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" },
          alpha: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" }
        }
      }]
    },
    primitive: { topology: "triangle-strip" }
  });
  const densityPipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Granular full-resolution density field",
    layout: "auto",
    vertex: { module: shader, entryPoint: "density_vertex" },
    fragment: {
      module: shader,
      entryPoint: "density_fragment",
      targets: [{
        format: GRANULAR_FIELD_FORMAT_GPU,
        blend: {
          color: { operation: "add", srcFactor: "one", dstFactor: "one" },
          alpha: { operation: "add", srcFactor: "one", dstFactor: "one" }
        }
      }]
    },
    primitive: { topology: "triangle-strip" }
  });
  const compositePipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF Granular continuous material composite",
    layout: "auto",
    vertex: { module: shader, entryPoint: "fullscreen_vertex" },
    fragment: {
      module: shader,
      entryPoint: "material_composite_fragment",
      targets: [{ format }]
    },
    primitive: { topology: "triangle-list" }
  });
  const paramsBuffer = createBuffer4(
    device,
    "VKF Granular embedding params",
    320,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  );
  const boundarySegments = worldRuntime.wheel.segments ?? [];
  const boundaryWords = new Float32Array(Math.max(4, boundarySegments.length * 4));
  for (let index = 0; index < boundarySegments.length; index++)
    boundaryWords.set(boundarySegments[index], index * 4);
  const boundaryBuffer = createBuffer4(
    device,
    "VKF authored granular boundary segments",
    boundaryWords.byteLength,
    GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    boundaryWords
  );
  const storageBinding = {
    buffer: worldRuntime.particleBuffer,
    offset: 0,
    size: particleCount * PARTICLE_STRIDE_BYTES
  };
  const backgroundBindGroup = device.createBindGroup({
    label: "VKF Granular background bindings",
    layout: backgroundPipeline.getBindGroupLayout(0),
    entries: [{ binding: 1, resource: { buffer: paramsBuffer } }]
  });
  const fieldSampler = device.createSampler({
    label: "VKF Granular density field sampler",
    magFilter: "linear",
    minFilter: "linear"
  });
  let width = 0;
  let height = 0;
  let configured = false;
  let densityTexture = null;
  let densityView = null;
  let densityBindGroup = null;
  let compositeBindGroup = null;
  let particleBindGroup = null;
  let lastVisualTime = null;
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(
      maximumPixelRatio,
      Math.max(1, globalThis.devicePixelRatio || 1)
    );
    const nextWidth = Math.max(1, Math.round((rect.width || canvas.width || 640) * pixelRatio));
    const nextHeight = Math.max(
      1,
      Math.round((rect.height || canvas.height || 360) * pixelRatio)
    );
    if (configured && nextWidth === width && nextHeight === height) return false;
    width = nextWidth;
    height = nextHeight;
    canvas.width = width;
    canvas.height = height;
    context.configure({ device, format, alphaMode: "opaque" });
    densityTexture?.destroy();
    densityTexture = device.createTexture({
      label: "VKF Granular density and motion field",
      size: { width, height, depthOrArrayLayers: 1 },
      format: GRANULAR_FIELD_FORMAT_GPU,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    });
    densityView = densityTexture.createView();
    particleBindGroup = device.createBindGroup({
      label: "VKF Granular neighbor-adaptive grain bindings",
      layout: particlePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: storageBinding },
        { binding: 1, resource: { buffer: paramsBuffer } }
      ]
    });
    densityBindGroup = device.createBindGroup({
      label: "VKF Granular density field bindings",
      layout: densityPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: storageBinding },
        { binding: 1, resource: { buffer: paramsBuffer } }
      ]
    });
    compositeBindGroup = device.createBindGroup({
      label: "VKF Granular material composite bindings",
      layout: compositePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: paramsBuffer } },
        { binding: 2, resource: densityView },
        { binding: 3, resource: fieldSampler },
        { binding: 5, resource: { buffer: boundaryBuffer } }
      ]
    });
    configured = true;
    return true;
  };
  let wetness = 0;
  const setWetness = (value) => {
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new RangeError("Sand wetness must be between zero and one");
    wetness = value;
  };
  const updateParams = (mode, time, deltaTime, wheelAngle) => {
    const { policy } = worldRuntime;
    const centerX = (policy.viewMinimum[0] + policy.viewMaximum[0]) * 0.5;
    const centerY = (policy.viewMinimum[1] + policy.viewMaximum[1]) * 0.5;
    let viewWidth = policy.viewMaximum[0] - policy.viewMinimum[0];
    let viewHeight = policy.viewMaximum[1] - policy.viewMinimum[1];
    const canvasAspect = width / Math.max(height, 1);
    const worldAspect = viewWidth / viewHeight;
    if (canvasAspect < worldAspect) viewHeight = viewWidth / canvasAspect;
    else viewWidth = viewHeight * canvasAspect;
    const values = new Float32Array(80);
    values.set([
      centerX - viewWidth * 0.5,
      centerY - viewHeight * 0.5,
      centerX + viewWidth * 0.5,
      centerY + viewHeight * 0.5
    ], 0);
    values.set([width, height, mode === "particles" ? 1 : 0, policy.grainRadius], 4);
    values.set([roughness, fresnelF0, glintDensity, glintStrength], 8);
    values.set([
      policy.worldMinimum[0],
      policy.worldMinimum[1],
      policy.worldMaximum[0],
      policy.worldMaximum[1]
    ], 12);
    values.set(colors.air, 16);
    values.set(colors.wall, 20);
    values.set([colors.floor[0], colors.floor[1], colors.floor[2], time], 24);
    values.set(colors.sand, 28);
    values.set(colors.particles, 32);
    values.set([...lightDirection, lightIntensity], 36);
    values.set([deltaTime, policy.grainRadius, 0, wetness], 40);
    const wheel = worldRuntime.wheel;
    values.set([
      wheel.center[0],
      wheel.center[1],
      wheel.radius,
      wheel.barHalfWidth
    ], 44);
    const segments = wheel.segments ?? [];
    values.set([wheelAngle, segments.length, policy.gravity[1], 0], 48);
    device.queue.writeBuffer(paramsBuffer, 0, values);
  };
  const setColors = (nextColors = {}) => {
    for (const [name, fallback] of Object.entries(DEFAULT_COLORS2)) {
      if (name in nextColors) colors[name] = normalizedColor2(nextColors[name], fallback);
    }
  };
  const render = (encoder, { mode = "sand", time = 0, wheelAngle = 0 } = {}) => {
    if (!encoder || typeof encoder.beginRenderPass !== "function") {
      throw new TypeError("WebGPU command encoder required for granular embedding render");
    }
    if (mode !== "sand" && mode !== "particles") {
      throw new RangeError("Granular embedding mode must be sand or particles");
    }
    resize();
    const renderTime = Number.isFinite(time) ? time : 0;
    const visualDeltaTime = lastVisualTime === null ? 0 : Math.max(0, Math.min(0.05, renderTime - lastVisualTime));
    updateParams(mode, renderTime, visualDeltaTime, wheelAngle);
    if (mode === "sand") {
      const densityPass = encoder.beginRenderPass({
        label: "VKF Granular density accumulation pass",
        colorAttachments: [{
          view: densityView,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: "clear",
          storeOp: "store"
        }]
      });
      densityPass.setPipeline(densityPipeline);
      densityPass.setBindGroup(0, densityBindGroup);
      densityPass.draw(4, particleCount);
      densityPass.end();
      lastVisualTime = renderTime;
    }
    const pass = encoder.beginRenderPass({
      label: "VKF Granular particle embedding pass",
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: "clear",
        storeOp: "store"
      }]
    });
    if (mode === "sand") {
      pass.setPipeline(compositePipeline);
      pass.setBindGroup(0, compositeBindGroup);
      pass.draw(3);
    } else {
      pass.setPipeline(backgroundPipeline);
      pass.setBindGroup(0, backgroundBindGroup);
      pass.draw(3);
      pass.setPipeline(particlePipeline);
      pass.setBindGroup(0, particleBindGroup);
      pass.draw(4, particleCount);
    }
    pass.end();
  };
  const destroy = () => {
    densityTexture?.destroy();
    paramsBuffer.destroy();
    boundaryBuffer.destroy();
  };
  const reset = () => {
    lastVisualTime = null;
  };
  resize();
  return Object.freeze({
    kind: "granular-particle-embedding-gpu:v1",
    particleCount,
    render,
    reset,
    resize,
    setColors,
    setWetness,
    destroy,
    get width() {
      return width;
    },
    get height() {
      return height;
    }
  });
}

// runtime-wheel-44/vf-contained-boundary-embedding-gpu.mjs
var WHEEL_WGSL = (
  /* wgsl */
  `
struct Params {
  view: vec4<f32>,
  canvas: vec4<f32>,
  wheel: vec4<f32>,
};

struct Out {
  @builtin(position) position: vec4<f32>,
  @location(0) world: vec2<f32>,
};
@group(0) @binding(0) var<uniform> params: Params;

@vertex
fn vertex_main(@builtin(vertex_index) index: u32) -> Out {
  var corner = vec2<f32>(-1.0, -1.0);
  if (index == 1u) { corner = vec2<f32>(1.0, -1.0); }
  if (index == 2u) { corner = vec2<f32>(-1.0, 1.0); }
  if (index == 3u) { corner = vec2<f32>(1.0, 1.0); }
  let world = params.wheel.xy + corner * (params.wheel.z + 0.03);
  let clip = (world - params.view.xy) / (params.view.zw - params.view.xy) * 2.0 - 1.0;
  var output: Out;
  output.position = vec4<f32>(clip, 0.0, 1.0);
  output.world = world;
  return output;
}

fn segment_distance(point: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let edge = b - a;
  let t = clamp(dot(point - a, edge) / max(dot(edge, edge), 1.0e-8), 0.0, 1.0);
  return length(point - (a + edge * t));
}

fn baffle(index: u32) -> vec4<f32> {
  if (index == 0u) { return vec4<f32>(0.500, 0.000, 0.350, 0.000); }
  if (index == 1u) { return vec4<f32>(0.000, 0.500, 0.000, 0.350); }
  if (index == 2u) { return vec4<f32>(-0.500, 0.000, -0.350, 0.000); }
  if (index == 3u) { return vec4<f32>(0.000, -0.500, 0.000, -0.350); }
  if (index == 4u) { return vec4<f32>(-0.220, 0.175, -0.075, 0.135); }
  if (index == 5u) { return vec4<f32>(0.075, -0.055, 0.215, -0.115); }
  return vec4<f32>(-0.105, -0.250, 0.020, -0.155);
}

const RIGID_SEGMENT_COUNT: u32 = 7u;

@fragment
fn fragment_main(input: Out) -> @location(0) vec4<f32> {
  let radius = params.wheel.z;
  let angle = params.wheel.w;
  let relative = input.world - params.wheel.xy;
  let c = cos(angle); let s = sin(angle);
  let local_point = vec2<f32>(c * relative.x + s * relative.y,
    -s * relative.x + c * relative.y);
  let radial = length(local_point);
  var distance = abs(radial - radius);
  for (var segment = 0u; segment < RIGID_SEGMENT_COUNT; segment = segment + 1u) {
    let local = baffle(segment);
    distance = min(distance, segment_distance(local_point, local.xy, local.zw));
  }
  let pixel_world = (params.view.z - params.view.x) / max(params.canvas.x, 1.0);
  let half_width = max(0.012, pixel_world * 1.35);
  let aa = max(fwidth(distance), pixel_world);
  let alpha = 1.0 - smoothstep(half_width - aa, half_width + aa, distance);
  if (alpha <= 0.001) { discard; }
  let highlight = 1.0 - smoothstep(0.0, half_width * 0.85,
    abs(distance - half_width * 0.35));
  let steel = mix(vec3<f32>(0.16, 0.19, 0.20), vec3<f32>(0.62, 0.69, 0.69),
    0.32 + 0.36 * highlight);
  return vec4<f32>(steel * alpha, alpha);
}
`
);
var viewFor = (policy, width, height) => {
  const centerX = (policy.viewMinimum[0] + policy.viewMaximum[0]) * 0.5;
  const centerY = (policy.viewMinimum[1] + policy.viewMaximum[1]) * 0.5;
  let viewWidth = policy.viewMaximum[0] - policy.viewMinimum[0];
  let viewHeight = policy.viewMaximum[1] - policy.viewMinimum[1];
  const canvasAspect = width / Math.max(height, 1);
  const worldAspect = viewWidth / viewHeight;
  if (canvasAspect < worldAspect) viewHeight = viewWidth / canvasAspect;
  else viewWidth = viewHeight * canvasAspect;
  return [
    centerX - viewWidth * 0.5,
    centerY - viewHeight * 0.5,
    centerX + viewWidth * 0.5,
    centerY + viewHeight * 0.5
  ];
};
async function createWheelEmbeddingGpu(device, canvas, format, options = {}) {
  const context = canvas.getContext("webgpu");
  const module = device.createShaderModule({ label: "VKF rigid wheel embedding", code: options.shaderSource ?? WHEEL_WGSL });
  const pipeline = await createCheckedGpuPipeline(device, "render", {
    label: "VKF rigid wheel overlay",
    layout: "auto",
    vertex: { module, entryPoint: "vertex_main" },
    fragment: { module, entryPoint: "fragment_main", targets: [{ format, blend: {
      color: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" },
      alpha: { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" }
    } }] },
    primitive: { topology: "triangle-strip" }
  });
  const paramsBuffer = device.createBuffer({
    label: "VKF rigid wheel params",
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: paramsBuffer } }]
  });
  let cachedView = null, cachedWidth = -1, cachedHeight = -1;
  const currentView = (policy) => {
    if (cachedView === null || cachedWidth !== canvas.width || cachedHeight !== canvas.height) {
      cachedWidth = canvas.width;
      cachedHeight = canvas.height;
      cachedView = viewFor(policy, cachedWidth, cachedHeight);
    }
    return cachedView;
  };
  const render = (encoder, target, policy, wheel, angle) => {
    const view = currentView(policy);
    const values = new Float32Array(12);
    values.set(view, 0);
    values.set([canvas.width, canvas.height, 0, 0], 4);
    values.set([wheel.center[0], wheel.center[1], wheel.radius, angle], 8);
    device.queue.writeBuffer(paramsBuffer, 0, values);
    const pass = encoder.beginRenderPass({
      label: "VKF rigid wheel pass",
      colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }]
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(4);
    pass.end();
  };
  const screenToWorld = (event, policy) => {
    const rect = canvas.getBoundingClientRect();
    const view = currentView(policy);
    const u = (event.clientX - rect.left) / Math.max(rect.width, 1);
    const v = (event.clientY - rect.top) / Math.max(rect.height, 1);
    return [view[0] + u * (view[2] - view[0]), view[3] - v * (view[3] - view[1])];
  };
  const worldToScreen = (point, policy) => {
    const view = currentView(policy);
    return [
      (point[0] - view[0]) / (view[2] - view[0]) * canvas.width,
      (view[3] - point[1]) / (view[3] - view[1]) * canvas.height
    ];
  };
  return Object.freeze({
    render,
    screenToWorld,
    worldToScreen,
    viewBounds: currentView,
    destroy: () => paramsBuffer.destroy()
  });
}

// runtime-wheel-44/vf-granular-formation-seed.mjs
function granularFormationSeed(radius, targetArea, geometry, formation = "bed") {
  if (!Number.isFinite(radius) || radius <= 0)
    throw new RangeError("Granular guide radius must be positive");
  if (!Number.isFinite(targetArea) || targetArea <= 0)
    throw new RangeError("Granular target area must be positive");
  if (formation !== "bed" && formation !== "dropcastle" && formation !== "rain")
    throw new RangeError("Unknown granular formation");
  const center = geometry?.center, chamberRadius = geometry?.radius;
  const halfWidth = geometry?.half_width, angle = geometry?.rotation;
  const segments = geometry?.segments;
  if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isFinite) || !Number.isFinite(chamberRadius) || chamberRadius <= 0 || !Number.isFinite(halfWidth) || halfWidth < 0 || !Number.isFinite(angle) || !Array.isArray(segments))
    throw new TypeError("Granular formation requires compiled circle and segment layers");
  const [cx, cy] = center;
  const spacing = radius * 2.004;
  const pitch = spacing * Math.sqrt(3) / 2;
  const targetCount = Math.round(targetArea / (Math.PI * radius * radius));
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const bottom = cy - chamberRadius * 0.84;
  const top = cy + chamberRadius;
  const positions = [];
  for (let row = 0, y = formation === "rain" ? cy : bottom; y < (formation === "dropcastle" ? cy + chamberRadius * 0.86 : formation === "rain" ? top : cy) && (formation === "rain" || positions.length < targetCount); row++, y += pitch) {
    const candidates = [];
    for (let x = cx - chamberRadius + row % 2 * spacing / 2; x <= cx + chamberRadius; x += spacing) {
      if (formation === "dropcastle") {
        const half = chamberRadius * (0.36 - 0.11 * Math.min(
          1,
          (y - bottom) / (chamberRadius * 1.7)
        ));
        if (Math.abs(x - (cx + chamberRadius * 0.5)) > half) continue;
      }
      if (formation === "rain") {
        const half = radius * 2 + (top - y) * 1.1;
        if (Math.abs(x - cx) > half) continue;
      }
      const dx = x - cx, dy = y - cy;
      if (Math.hypot(dx, dy) > chamberRadius - halfWidth - radius - 1e-6)
        continue;
      const u = cosine * dx + sine * dy;
      const v = -sine * dx + cosine * dy;
      if (segments.some(([ax, ay, bx, by]) => {
        const ex = bx - ax, ey = by - ay;
        const t = Math.max(0, Math.min(
          1,
          ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey)
        ));
        return Math.hypot(u - ax - ex * t, v - ay - ey * t) < halfWidth + radius + 1e-6;
      })) continue;
      candidates.push([x, y]);
    }
    const centerX = formation === "dropcastle" ? cx + chamberRadius * 0.5 : cx;
    candidates.sort((a, b) => Math.abs(a[0] - centerX) - Math.abs(b[0] - centerX));
    positions.push(...formation === "rain" ? candidates : candidates.slice(0, targetCount - positions.length));
  }
  if (formation === "rain") {
    const rank = ([x, y]) => {
      let bits = Math.imul(Math.round((x - cx + chamberRadius) / spacing), 2654435761) ^ Math.imul(Math.round((y - bottom) / pitch), 2246822519);
      bits ^= bits >>> 16;
      bits = Math.imul(bits, 2146121005);
      return (bits ^ bits >>> 15) >>> 0;
    };
    positions.sort((a, b) => rank(a) - rank(b));
    positions.length = Math.min(positions.length, targetCount);
  }
  if (positions.length !== targetCount)
    throw new RangeError("Chosen guide size and formation cannot fit conserved area");
  return Object.freeze({
    positions,
    representedArea: targetCount * Math.PI * radius ** 2,
    relativeAreaError: targetCount * Math.PI * radius ** 2 / targetArea - 1
  });
}

// runtime-wheel-44/vf-world-material-runtime.mjs
function materialInitialState(world, arena, grainRadiusOverride, formation = "bed") {
  const p = world.properties;
  const sandSeed = world.kind === "granular" && (grainRadiusOverride !== void 0 || formation !== "bed") ? granularFormationSeed(
    grainRadiusOverride ?? p.radius ?? 4e-3,
    arena.layer.count * Math.PI * (p.radius ?? 4e-3) ** 2,
    world.geometry,
    formation
  ) : null;
  const count = sandSeed?.positions.length ?? arena.layer.count;
  const liquid = world.kind === "liquid", stride = liquid ? 12 : 8;
  const c = world.geometry.center, r = world.geometry.radius;
  const bounds = {
    worldMinimum: [c[0] - r * 1.4, c[1] - r * 1.4],
    worldMaximum: [c[0] + r * 1.4, c[1] + r * 1.4],
    viewMinimum: [c[0] - r * 1.24, c[1] - r * 1.24],
    viewMaximum: [c[0] + r * 1.24, c[1] + r * 1.24]
  };
  const bytes = new ArrayBuffer(count * stride * 4), floats = new Float32Array(bytes), integers = new Uint32Array(bytes);
  for (let i = 0; i < count; i++) {
    const o = i * stride, s = i * 6;
    floats[o] = sandSeed ? sandSeed.positions[i][0] : arena.state[s];
    floats[o + 1] = sandSeed ? sandSeed.positions[i][1] : arena.state[s + 3];
    floats[o + 2] = sandSeed ? 0 : arena.state[s + 1];
    floats[o + 3] = sandSeed ? 0 : arena.state[s + 4];
    floats[o + 4] = liquid ? floats[o + 2] : floats[o];
    floats[o + 5] = liquid ? floats[o + 3] : floats[o + 1];
    if (liquid) floats[o + 7] = p.density ?? 1e3;
    else integers[o + 6] = i;
  }
  if (liquid) {
    const policy2 = normalizePolicy({
      ...bounds,
      columns: 1,
      rows: 1,
      seedMaximumX: c[0],
      seedMinimumY: c[1] - r * 0.7,
      bedAtStone: c[1] - r * 1.3,
      particleSpacing: p.spacing ?? 9e-3,
      restDensity: p.density ?? 1e3,
      viscosity: p.viscosity ?? 1.8,
      bulkModulus: p.bulk_modulus ?? 22e8,
      timeStep: world.time_step,
      gravity: world.gravity,
      divergenceIterations: world.law?.divergence_iterations ?? 2,
      densityIterations: world.law?.density_iterations ?? 5,
      maximumParticlesPerCell: 192,
      diffuseCapacity: Math.max(count, 256)
    });
    const supportRadius = policy2.particleSpacing * policy2.supportScale;
    const authoredMass = arena.particleChannels?.mass;
    const authoredVolume = arena.particleChannels?.volume;
    if (authoredMass && authoredMass.length !== count || authoredVolume && authoredVolume.length !== count)
      throw new Error("Particle mass/volume must align with the liquid layer");
    const particleMass = authoredMass?.[0] ?? calibrateUniformLocalLiquidParticleMassReference({
      dimension: 2,
      spacing: policy2.particleSpacing,
      supportRadius,
      restDensity: policy2.restDensity,
      lattice: p.lattice ?? "cartesian"
    }).particleMass;
    const restVolume = authoredVolume?.[0] ?? particleMass / policy2.restDensity;
    if (!Number.isFinite(particleMass) || particleMass <= 0 || !Number.isFinite(restVolume) || restVolume <= 0)
      throw new Error("Particle mass and volume must be positive and finite");
    for (let i = 0; i < count; i++) {
      if (authoredMass && Math.abs(authoredMass[i] - particleMass) > particleMass * 1e-6)
        throw new Error("Liquid GPU Law currently requires uniform Particle mass");
      if (authoredVolume && Math.abs(authoredVolume[i] - restVolume) > restVolume * 1e-6)
        throw new Error("Liquid GPU Law currently requires uniform Particle volume");
    }
    if (authoredMass && authoredVolume && Math.abs(particleMass / restVolume - policy2.restDensity) > policy2.restDensity * 1e-5)
      throw new Error("Particle mass/volume disagrees with liquid rest density");
    for (let i = 0; i < count; i++) floats[i * stride + 11] = restVolume;
    return {
      policy: policy2,
      count,
      stride,
      bytes,
      floats,
      supportRadius,
      particleMass,
      boundaryPacket: { segmentCount: 0, minimumX: bounds.worldMinimum[0], uniformStepX: 1, maximumUniformXError: 0 }
    };
  }
  const policy = normalizeGranularParticleWorldGpuPolicy({
    ...bounds,
    columns: 1,
    rows: 1,
    seedMinimum: c,
    grainRadius: grainRadiusOverride ?? p.radius ?? 4e-3,
    particleDensity: p.density ?? 1600,
    friction: p.friction ?? 0.9,
    boundaryFriction: p.wall_friction ?? 0.78,
    restitution: p.restitution ?? 5e-3,
    rollingResistance: p.rolling_resistance ?? 0.2,
    gravity: world.gravity,
    timeStep: p.time_step ?? world.time_step,
    contactIterations: 32,
    gridRebuildInterval: 2,
    contactSlop: 0
  });
  return {
    policy,
    count,
    stride,
    bytes,
    floats,
    integers,
    particleMass: policy.particleDensity * Math.PI * policy.grainRadius ** 2,
    contactLaw: { friction: policy.friction, rollingResistance: policy.rollingResistance, restitution: policy.restitution }
  };
}
function materialPhysicsRuntimeSource(physicsSource, kind) {
  const contactSeam = physicsSource.indexOf("struct MotionParams");
  if (contactSeam < 0) throw new Error("compiled material shader is missing its contact seam");
  const compiledLaw = physicsSource.slice(0, contactSeam);
  const cache = kind === "liquid" && !compiledLaw.includes("fn cache_pressure_geometry(") ? LIQUID_PRESSURE_GEOMETRY_CACHE_WGSL : "";
  return compiledLaw + PREVENTIVE_PARTICLE_CONTACT_WGSL + cache;
}
async function createMaterialWorld(device, canvas, compiled, world, arena, engineeringOptions = {}) {
  const prefix = world.binding_prefix ?? `$world$gpu$${world.world_id}`;
  const initialState = materialInitialState(
    world,
    arena,
    engineeringOptions.grainRadius,
    engineeringOptions.formation
  );
  const physicsSource = compiled.readBinding(`${prefix}$physics`), boundarySource = compiled.readBinding(`${prefix}$boundary`);
  if (typeof physicsSource !== "string" || !physicsSource || typeof boundarySource !== "string" || !boundarySource) throw new Error("compiled GPU shaders are missing");
  const runtimePhysicsSource = materialPhysicsRuntimeSource(physicsSource, world.kind);
  let solidPacket;
  if (world.kind === "liquid") {
    const policy = initialState.policy, h = initialState.supportRadius;
    const cells = Math.ceil((policy.worldMaximum[0] - policy.worldMinimum[0]) / h) * Math.ceil((policy.worldMaximum[1] - policy.worldMinimum[1]) / h);
    solidPacket = { bytes: new ArrayBuffer((4 + cells) * 4), boundaryParticleCount: 0, maximumCellOccupancy: 0, stateHash: "analytic-added-boundaries" };
  }
  const factory = world.kind === "liquid" ? createLiquidParticleWorldGpuRuntime : createGranularParticleWorldGpuRuntime;
  const contactResources = createPreventiveContactResources(device, world, initialState.count);
  contactResources.particlePairContact = false;
  contactResources.persistentSkin = engineeringOptions.contactPersistentSkin === true;
  contactResources.predictedContacts = engineeringOptions.predictedContacts === true;
  contactResources.starCG = engineeringOptions.starCG === true;
  contactResources.sandBarrier = engineeringOptions.sandBarrier === true;
  contactResources.fullWindow = engineeringOptions.fullWindow === true;
  contactResources.blockPreconditioner = engineeringOptions.blockPreconditioner === true;
  contactResources.rotatingTrajectory = engineeringOptions.rotatingTrajectory ?? runtimePhysicsSource.includes("fn motion_enter_rotating_frame");
  contactResources.starNonlinearRim = engineeringOptions.starNonlinearRim === true;
  contactResources.starSweeps = engineeringOptions.starSweeps ?? 1;
  contactResources.experimentalSolve = engineeringOptions.liquidSolve ?? "barrier";
  contactResources.experimentalDispatch = engineeringOptions.liquidDispatch ?? "auto";
  contactResources.cacheEpoch = engineeringOptions.cacheEpoch === true;
  const physics = await factory(device, {
    initialState,
    solidPacket,
    geometry: world.geometry,
    shaderSource: runtimePhysicsSource,
    preventiveContact: contactResources,
    forceGeometryCaching: engineeringOptions.forceGeometryCaching ?? contactResources.rotatingTrajectory
  });
  engineeringOptions.onStage?.("particle laws ready");
  const contact = await createPreventiveParticleContactGpu(device, world, physics, runtimePhysicsSource, contactResources);
  engineeringOptions.onStage?.("wheel contact ready");
  const embeddingFactory = world.kind === "liquid" ? createLiquidParticleEmbeddingGpu : createGranularParticleEmbeddingGpu;
  const embedding = await embeddingFactory(device, canvas, physics, {
    maximumPixelRatio: 1.5,
    wheelGeometry: world.kind === "liquid" ? world.geometry : void 0
  });
  if (world.kind === "granular") {
    physics.setWetness(engineeringOptions.wetness ?? 0);
    embedding.setWetness(engineeringOptions.wetness ?? 0);
  }
  engineeringOptions.onStage?.("material embedding ready");
  const boundary = await createWheelEmbeddingGpu(device, canvas, navigator.gpu.getPreferredCanvasFormat(), {
    shaderSource: boundarySource
  });
  physics.setWheel({ angle: world.geometry.rotation, angularVelocity: 0 });
  if (world.kind === "granular") physics.setSweepReference(world.geometry.rotation);
  const startPaused = engineeringOptions.startPaused === true;
  const clock = compiled.worldClock(world.world_id);
  const rotation = compiled.worldRotation(world.world_id);
  return {
    world,
    physics,
    embedding,
    boundary,
    contact,
    clock,
    rotation,
    time: 0,
    accumulator: 0,
    paused: startPaused,
    revision: 0,
    angle: world.geometry.rotation,
    targetAngle: world.geometry.rotation,
    logicalAngle: world.geometry.rotation,
    wheelRate: 0,
    reset() {
      this.revision++;
      physics.reset();
      contact.reset();
      embedding.reset?.();
      clock.reset();
      rotation.reset();
      this.pausedReferenceAngle = void 0;
      this.published = false;
      this.time = 0;
      this.accumulator = 0;
      this.paused = startPaused;
      this.angle = world.geometry.rotation;
      this.targetAngle = this.angle;
      this.logicalAngle = this.angle;
      this.wheelRate = 0;
      physics.setWheel({ angle: world.geometry.rotation, angularVelocity: 0 });
      if (world.kind === "granular") physics.setSweepReference(world.geometry.rotation);
    },
    advance(encoder, elapsed, targetAngle, commandedOmega = 0, clockFrame = null, motionFrame = null) {
      this.targetAngle = targetAngle;
      if (this.paused) {
        if (Math.abs(targetAngle - this.logicalAngle) < 1e-7) {
          if (this.published && this.pausedReferenceAngle !== void 0) return false;
          this.pausedReferenceAngle = this.logicalAngle;
          contact.preparePaused(encoder);
          contact.prepareRepresentation(encoder);
          if (physics.publishParticles) physics.publishParticles(encoder);
          contact.finishFrame(encoder);
          this.published = true;
          return true;
        }
        const capture = this.pausedReferenceAngle === void 0;
        if (capture) this.pausedReferenceAngle = this.logicalAngle;
        contact.rotatePaused(encoder, { delta: targetAngle - this.pausedReferenceAngle, capture });
        contact.prepareRepresentation(encoder);
        if (physics.publishParticles) physics.publishParticles(encoder);
        contact.finishFrame(encoder);
        this.angle = targetAngle;
        this.logicalAngle = targetAngle;
        rotation.setAngle(targetAngle);
        this.published = true;
        physics.setWheel({ angle: targetAngle, angularVelocity: 0 });
        return false;
      }
      this.pausedReferenceAngle = void 0;
      if (world.kind === "granular") {
        const stepTime = physics.policy.timeStep;
        this.accumulator = Math.min(this.accumulator + elapsed, stepTime * 8);
        const horizon = Math.max(elapsed, stepTime);
        const requested = targetAngle - this.logicalAngle;
        const angularBudget = Math.min(0.12, 4 * horizon);
        const delta = Math.max(-angularBudget, Math.min(angularBudget, requested));
        const nextAngle = this.logicalAngle + delta;
        physics.setWheel({ angle: nextAngle, angularVelocity: delta / horizon });
        if (Math.abs(delta) > 1e-8) physics.sweepWheel(encoder, horizon);
        const steps2 = Math.min(8, Math.floor((this.accumulator + stepTime * 1e-6) / stepTime));
        if (steps2 > 0) {
          physics.stepMany(encoder, steps2);
          const advanced = steps2 * stepTime;
          this.accumulator = Math.max(0, this.accumulator - advanced);
          this.time += advanced;
        }
        this.angle = nextAngle;
        this.logicalAngle = nextAngle;
        this.remainingTime = 0;
        this.peakWheelSurfaceSpeed = Math.max(this.peakWheelSurfaceSpeed ?? 0, Math.abs(delta / horizon) * world.geometry.radius);
        device.queue.writeBuffer(contact.resources.control, 4, new Float32Array([nextAngle]));
        contact.synchronizeExternalStep(this.time);
        return false;
      }
      if (!clockFrame) throw new Error("running liquid World needs a compiled clock receipt");
      if (!motionFrame) throw new Error("running liquid World needs a compiled rotation receipt");
      this.accumulator = clockFrame.debt;
      const steps = clockFrame.steps;
      if (motionFrame.changed) {
        physics.setWheel({ angle: motionFrame.angle, angularVelocity: motionFrame.angularVelocity });
        if (steps > 0) physics.stepMovingWheel(encoder, steps, motionFrame);
        else physics.sweepWheel(encoder, motionFrame);
        this.angle = motionFrame.angle;
        this.logicalAngle = motionFrame.angle;
        this.peakWheelSurfaceSpeed = motionFrame.peakSurfaceSpeed;
        device.queue.writeBuffer(contact.resources.control, 4, new Float32Array([motionFrame.angle]));
      } else physics.setWheel({ angle: this.logicalAngle, angularVelocity: 0 });
      if (steps > 0) {
        if (!motionFrame.changed) physics.stepMany(encoder, steps);
      }
      this.time = clockFrame.time;
      contact.synchronizeExternalStep(this.time);
      return false;
    },
    accept(receipt) {
      const advanced = receipt.time - this.time;
      this.accumulator = Math.max(0, this.accumulator - advanced);
      this.time = receipt.time;
      this.angle = receipt.angle;
      this.logicalAngle += receipt.angularDelta;
      rotation.setAngle(this.logicalAngle);
      this.remainingTime = receipt.remainingTime;
      this.peakWheelSurfaceSpeed = receipt.peakWheelSurfaceSpeed;
      physics.setWheel({ angle: this.angle, angularVelocity: 0 });
    },
    destroy() {
      contact.destroy();
      physics.destroy();
      embedding.destroy();
      boundary.destroy();
    }
  };
}

// runtime-wheel-44/entry.mjs
async function makeWheel(device, canvas, bytes, manifest) {
  const compiled = await import_vf_compiled_runtime_bridge.default.instantiateWasmRuntimeAsync({ bytes, manifest });
  compiled.init();
  const [world] = compiled.worldProgram().gpu_worlds;
  const arena = compiled.worldLayerViews().find((a) => a.layer.id === world.layer_id);
  return createMaterialWorld(device, canvas, compiled, world, arena);
}
export {
  makeWheel
};
