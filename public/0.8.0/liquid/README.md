# Water in a rotating drum

The gallery compiles the motor controller in physics/pool.vkf. Its two output lines select the liquid wheel and supply angular speed in radians per second. Dragging takes over the drive while the pointer is down. The imposed rotation is a boundary condition. The fluid does not determine the motor torque.

The examples download includes the original VKF World under liquid/source. It uses the historical World API. The browser loads that precompiled model from world.wasm. The 1,905 fluid particles evolve under gravity, pressure, viscosity and moving-wall contact with a 1/480 s integration step. The surface comes from the density field. The foam and spray are visual approximations.

The model and GPU runtime come from vektor-flow/site at 8309ba2070ad52cf2007233fbb1f01f8558daa18, under public/previews/0.6.0/compiled/wheel-water-only-44 and runtime-wheel-44. The browser bundle exposes createMaterialWorld through makeWheel, with a diffuse backlight, wavelength-dependent attenuation and softer diffuse spray. The manifest contains the runtime bindings only.
