# Reproduce the 0.8.0 measurements

Start with the three compiler ZIPs listed in the release manifest. Check them against SHA256SUMS.txt. The VKF inputs are the original scalar-control-small, fixed-vector-medium, record-value-medium and spectral-norm-small programs from Vektor Flow’s earlier public benchmark suite. All samples in this release are fresh measurements.

## Linux

Place the compiler ZIPs in downloads beside the benchmarks and runtime directories. From benchmarks run `node linux.mjs > linux.json` with Node.js 22, unzip, g++ and Python 3 available. The runner extracts new copies and checks their versions and source bindings. Its JSON records the host, compiler and archive digests, flags, source digests and raw times.

For each program, discard one fresh compiler process and measure seven. The timer wraps spawning, input over stdin, the JSON response over stdout and process exit. The Node process includes loading the WebAssembly compiler and library. Parsing the JSON, checking output and running the compiled program take place outside this timer.

Execution uses three warm-ups and nine measured calls. Both VKF rows measure portable WebAssembly in Node, with setup and instantiation excluded. C++ is built with -O3 and floating-point contraction disabled. JavaScript and Python use the same recurrence and update order. The vector and state versions in the peers use local variables. The tests compare these implementations of the computations, and do not isolate the cost of a language feature. Every value must be within 1e-11 times the larger of 1 and the absolute reference value.

## Windows

Place the Windows ZIP alongside windows.ps1 and the programs directory. Run the script in Windows PowerShell. It expands the archive into a fresh directory, records its SHA-256 and the executable digest, and uses Stopwatch around each run with redirected input and output. Copy the resulting JSON files to a directory on Linux. From benchmarks run `node check-windows.mjs DIRECTORY linux.json`. This checks source bindings, executes each emitted Windows compiler output in the same Linux Node runtime and validates its numerical result. Windows VM process timings include the guest environment and should be interpreted separately from Linux.

## LaTeX

Open the release lab in a WebGPU browser. The browser test opens a fresh page for each batch, waits for the first example, then selects the two reports, cylinder, cube and plucked-string article. End-to-end timing starts before loading the VKF source. Drawing starts immediately before mounting the compiled scene. Both clocks stop at the renderer’s completed-frame promise. Compilation, resource loading, camera setup and presentation can overlap. The camera, GPU, font cache and viewport affect this measurement. The test measures actual example scenes, including geometry and shading.

With Playwright installed in a Node project and Google Chrome available, run `node latex.mjs > tex.ndjson`. Pass a different release directory URL ending in a slash to test your own server. The published run used a local HTTP server with cross-origin isolation enabled, one CPU of quota, 2 GiB of RAM and the GPU listed in the results. The script runs five rounds in one browser session. The first draw of each scene is included. Later draws can reuse cached fonts and shaders.
