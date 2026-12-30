// In-memory host for the self-hosted compiler. Run in a worker for interactive use.
// One input, one output, no ambient filesystem, fetch or process environment.
export function compileSource(compiler, source, mode = 'none', modules = new Map()) {
    if (!['none', 'size', 'speed'].includes(mode)) throw new TypeError('Unknown optimization mode');
    if (typeof source !== 'string') throw new TypeError('Expected source text');
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', {fatal:true});
    const input = encoder.encode(source);
    if (input.length > 16 * 1024 * 1024) throw new RangeError('Source exceeds 16 MiB');
    const env = new Map([['VKF_SRC', encoder.encode('input.vkf')],
        ['VKF_OUT', encoder.encode('output.wasm')], ['VKF_OPT', encoder.encode(mode)]]);
    for (let n = 128; n < 256; n++) env.set('VKF_BYTE_' + n, Uint8Array.of(n));
    for (const [path, text] of modules) {
        if (typeof path !== 'string' || !path.endsWith('.vkf') ||
            path.split('/').some(part => !part || part === '.' || part === '..' || /[\\\0\n\r]/.test(part)))
            throw new TypeError('Invalid module path');
        if (typeof text !== 'string') throw new TypeError('Expected module source text');
        const data = encoder.encode(text);
        if (data.length > 16 * 1024 * 1024) throw new RangeError('Module exceeds 16 MiB');
        env.set('VKF_MODULE:' + path, data);
    }
    const errors = [];
    let output;
    function bytes(ptr) {
        ptr >>>= 0;
        const buffer = memory.buffer;
        return new Uint8Array(buffer, ptr + 4, new DataView(buffer).getUint32(ptr, true));
    }
    const text = ptr => decoder.decode(bytes(ptr));
    const {memory, allocate, _start} = new WebAssembly.Instance(compiler, {
        'vkf.system': {
            env(key) {
                const value = env.get(text(key));
                const length = value?.length ?? 0;
                const p = (allocate(length + 12) >>> 0) + 4;
                // allocate can grow memory and invalidate every earlier view.
                const view = new DataView(memory.buffer);
                view.setUint32(p, Number(value !== undefined), true);
                view.setUint32(p + 4, p + 8, true);
                view.setUint32(p + 8, length, true);
                if (value) bytes(p + 8).set(value);
                return p;
            }
        },
        'vkf.io': {
            read_text(name) {
                if (text(name) !== 'input.vkf') throw new Error('Unexpected compiler input');
                const p = allocate(input.length);
                bytes(p).set(input);
                return p;
            },
            write_bytes(name, data) {
                if (text(name) !== 'output.wasm' || output) throw new Error('Unexpected compiler output');
                output = bytes(data).slice();
            },
            eprint(message) { errors.push(text(message)); }
        },
        wasi_snapshot_preview1: {fd_write() { throw new Error('Unexpected compiler stdout'); }}
    }).exports;
    _start();
    if (errors.length || !output) throw new SyntaxError(errors.join('\n') || 'No compiler output');
    return output;
}
