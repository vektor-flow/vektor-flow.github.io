// The guest encodes palette, reversal, color axis and alpha axis after the indices.
// Stops follow compiler/native/vkf_colormap.hpp, in compiler selector order.
const palettes = [
    [[0.0,0.267,0.005,0.329],[0.25,0.23,0.322,0.546],[0.5,0.128,0.567,0.551],[0.75,0.369,0.789,0.383],[1.0,0.993,0.906,0.144]], // viridis
    [[0.0,0.05,0.029,0.528],[0.25,0.495,0.012,0.658],[0.5,0.798,0.28,0.47],[0.75,0.973,0.586,0.252],[1.0,0.94,0.975,0.131]], // plasma
    [[0.0,0.0,0.0,0.004],[0.25,0.342,0.062,0.429],[0.5,0.735,0.216,0.33],[0.75,0.978,0.557,0.035],[1.0,0.988,0.998,0.645]], // inferno
    [[0.0,0.001,0.0,0.014],[0.25,0.316,0.072,0.485],[0.5,0.716,0.215,0.475],[0.75,0.987,0.536,0.382],[1.0,0.987,0.991,0.75]], // magma
    [[0.0,0.0,0.126,0.302],[0.25,0.263,0.307,0.423],[0.5,0.489,0.485,0.471],[0.75,0.736,0.681,0.425],[1.0,0.996,0.909,0.218]], // cividis
    [[0.0,0.19,0.072,0.232],[0.25,0.158,0.444,0.913],[0.5,0.214,0.714,0.992],[0.75,0.161,0.982,0.654],[1.0,0.993,0.907,0.144]], // turbo
    [[0.0,0.0,0.0,0.5],[0.35,0.0,0.8,1.0],[0.5,0.5,1.0,0.5],[0.65,1.0,0.8,0.0],[1.0,0.5,0.0,0.0]], // jet
    [[0.0,0.62,0.0,0.26],[0.25,0.84,0.19,0.15],[0.5,1.0,1.0,0.75],[0.75,0.25,0.62,0.84],[1.0,0.37,0.31,0.64]], // spectral
    [[0.0,0.23,0.299,0.754],[0.5,0.881,0.881,0.881],[1.0,0.706,0.016,0.15]], // coolwarm
    [[0.0,0.968,0.984,1.0],[0.5,0.42,0.682,0.839],[1.0,0.031,0.188,0.42]], // blues
    [[0.0,0.969,0.988,0.961],[0.5,0.451,0.767,0.461],[1.0,0.0,0.267,0.106]], // greens
    [[0.0,1.0,0.961,0.941],[0.5,0.984,0.416,0.29],[1.0,0.404,0.0,0.051]], // reds
    [[0.0,0.988,0.984,0.992],[0.5,0.62,0.604,0.784],[1.0,0.247,0.0,0.49]], // purples
    [[0.0,0.12,0.0,0.0],[0.5,0.937,0.408,0.086],[1.0,1.0,0.98,0.82]], // oranges
    [[0.0,0.0,0.0,0.0],[1.0,1.0,1.0,1.0]], // gray
    [[0.0,0.2,0.2,0.9],[0.5,0.2,0.9,0.55],[1.0,1.0,0.85,0.1]], // spring
    [[0.0,0.02,0.12,0.35],[0.35,0.1,0.48,0.55],[0.58,0.35,0.62,0.25],[0.78,0.63,0.46,0.24],[1.0,0.95,0.95,0.9]], // terrain
    [[0.0,1.0,0.0,0.0],[0.17,1.0,1.0,0.0],[0.33,0.0,1.0,0.0],[0.5,0.0,1.0,1.0],[0.67,0.0,0.0,1.0],[0.83,1.0,0.0,1.0],[1.0,1.0,0.0,0.0]], // hsv
    [[0.0,0.886,0.85,0.888],[0.25,0.384,0.31,0.576],[0.5,0.184,0.079,0.213],[0.75,0.38,0.309,0.571],[1.0,0.886,0.85,0.888]], // twilight
    [[0.0,0.122,0.467,0.706],[0.2,1.0,0.498,0.055],[0.4,0.173,0.627,0.173],[0.6,0.839,0.153,0.157],[0.8,0.58,0.404,0.741],[1.0,0.549,0.337,0.294]], // accent
];
function normalizeChannel(values, data, ptr, axis, options) {
    const explicit = (options & 3) === 3;
    const mode = options >>> 2;
    const low = explicit ? data.getFloat64(ptr+16*axis,true) : Math.min(...values);
    const high = explicit ? data.getFloat64(ptr+16*axis+8,true) : Math.max(...values);
    if (!Number.isFinite(low) || !Number.isFinite(high) || (explicit && high<=low) || mode>4)
        throw new RangeError('Expected finite increasing colormap limits and valid mode');
    const width = high-low;
    return values.map(value => {
        if (high===low) return 0;
        if (axis===6 && value===high) return 1;
        if (mode===4 && (value<low || value>high)) return null;
        // Halve before subtracting opposite extremes so both differences fit.
        const offset = value-low;
        let unit = Number.isFinite(width) && Number.isFinite(offset)
            ? offset/width : (value/2-low/2)/(high/2-low/2);
        // Beyond integer precision the quotient loses the fractional phase.
        if ((mode===2 || mode===3) && Math.abs(unit)>=2**52) {
            const period = mode===2 ? width : 2*width;
            unit = ((value%period)-(low%period))/width;
        }
        if (mode===2) return unit-Math.floor(unit);
        if (mode===3) {
            const period = unit-2*Math.floor(unit/2);
            return period<=1 ? period : 2-period;
        }
        return Math.max(0,Math.min(1,unit));
    });
}
function mapColors(vertices, count, columns, data, ptr) {
    const selector = data.getUint32(ptr,true);
    const stops = palettes[(selector & 31)-1];
    const axis = (selector >>> 6) & 7;
    const alpha = (selector >>> 9) & 3;
    if (!stops || (!columns && (axis===5 || alpha===3)))
        throw new RangeError('Invalid colormap selector');
    const values = Array.from({length:count}, (_,i) => {
        if (axis>=6) return vertices[10*i+6];
        if (axis<3) return vertices[10*i+axis];
        if (axis===3) return i;
        if (!columns) return i/Math.max(1,count-1);
        return axis===4 ? (i%columns)/(columns-1) : Math.floor(i/columns)/(count/columns-1);
    });
    const colors = normalizeChannel(values,data,ptr+4,axis,(selector>>>11)&31);
    const opacity = alpha && normalizeChannel(Array.from({length:count},(_,i) =>
        !columns ? i : alpha===2 ? Math.floor(i/columns) : i%columns),
        data,ptr+4,alpha+2,selector>>>16);
    colors.forEach((value,i) => {
        let t = value ?? 0;
        if (selector & 32) t = 1-t;
        let j = 1;
        while (j<stops.length-1 && t>stops[j][0]) j++;
        const a = stops[j-1], b = stops[j], amount = (t-a[0])/(b[0]-a[0]);
        for (let k=1;k<=3;k++) vertices[10*i+5+k] = a[k]+amount*(b[k]-a[k]);
        vertices[10*i+9] = value===null ? 0 : alpha ? (opacity[i] ?? 0) : 1;
    });
}

// Fixed numeric vectors contain two f64 lanes per component. Copy on receipt
// because subsequent guest expressions can reuse or grow the backing memory.
export function viewport(getMemory, emit) {
    let next = 1, nextView = 1, nextLayer = 1;
    const utf8 = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
    const names = new Map();
    function string(data, ptr) {
        return utf8.decode(new Uint8Array(data.buffer,ptr+4,data.getUint32(ptr,true)));
    }
    function pair(data, ptr) {
        const xy = [data.getFloat64(ptr,true), data.getFloat64(ptr+16,true)];
        if (!xy.every(Number.isFinite) || data.getFloat64(ptr+8,true) !== 0 ||
            data.getFloat64(ptr+24,true) !== 0) throw new RangeError('Expected real viewport coordinates');
        return xy;
    }
    return {
        add(id, ptr, count, flags) {
            if (!emit || !names.has(id)) throw new RangeError('Unknown window');
            const surface = Boolean(flags & 32768);
            const columns = (flags & 0x3fffffff) >>> 16;
            let endpoints = (flags & 32767) >>> 4;
            if (count < 1 || count > 16384 || endpoints > 1024) throw new RangeError('Invalid layer extent');
            if (columns) {
                if (!surface || endpoints > 3 || columns < 2 || count % columns || count < 2*columns)
                    throw new RangeError('Invalid grid extent');
                endpoints = 6*(count/columns-1)*(columns-1);
            }
            if (surface ? count < 3 || !endpoints || endpoints % 3 || (flags & 9) !== 8 :
                endpoints % 2 || (endpoints && !(flags & 1))) throw new RangeError('Invalid layer packet');
            const data = new DataView(getMemory().buffer);
            const size = data.getFloat64(ptr,true);
            if (!(size > 0 && Number.isFinite(size))) throw new RangeError('Expected positive layer size');
            const line = Boolean(flags & 1);
            const mapped = flags & 0x40000000;
            const vertices = new Array(10*count);
            for (let i=0; i<vertices.length; ++i) {
                const value = data.getFloat64(ptr+8+8*i,true);
                if (!Number.isFinite(value) || (!mapped && i%10>=6 && (value<0 || value>1)))
                    throw new RangeError('Invalid layer coordinates or RGBA');
                vertices[i] = value;
            }
            const indexOffset = ptr+8+80*count;
            const indices = new Array(endpoints || (line ? 2*(count-1) : count));
            for (let i=0; i<indices.length; ++i)
                indices[i] = data.getUint32(indexOffset+4*i,true);
            if (mapped) {
                mapColors(vertices,count,columns,data,indexOffset+4*indices.length);
                for (let i=0; i<vertices.length; i+=10)
                    for (let k=6; k<10; ++k)
                        if (!(vertices[i+k]>=0 && vertices[i+k]<=1))
                            throw new RangeError('Invalid layer coordinates or RGBA');
            }
            const packet = [2,'pixel',vertices,indices,[],size,Boolean(flags & 4),Boolean(flags & 2),flags & 8 ? 3 : 2];
            const properties = {[surface ? '__renderer_surface_packet_v2' : line ? '__renderer_line_packet_v2' : '__renderer_point_packet_v2']:packet};
            if (surface) {
                if (indices.some(index => index >= count)) throw new RangeError('Invalid face index');
                if (columns) {
                    const rows = count/columns;
                    const matrix = component => Array.from({length:rows}, (_,i) =>
                        Array.from({length:columns}, (_,j) => vertices[10*(i*columns+j)+component]));
                    if (flags & 16) properties.x_uv = matrix(0);
                    else properties.x_u = Array.from({length:rows}, (_,i) => vertices[10*i*columns]);
                    if (flags & 32) properties.y_uv = matrix(1);
                    else properties.y_v = Array.from({length:columns}, (_,j) => vertices[10*j+1]);
                    properties.z_uv = matrix(2);
                } else {
                    properties.p_up = Array.from({length:count}, (_,i) => vertices.slice(10*i,10*i+3));
                    properties.faces_uvw = Array.from({length:endpoints/3}, (_,i) => indices.slice(3*i,3*i+3));
                }
            } else if (endpoints) {
                if (indices.some(index => index >= count)) throw new RangeError('Edge endpoint outside vertex buffer');
                properties.edge_bm = Array.from({length:endpoints/2}, (_,i) => indices.slice(2*i,2*i+2));
            }
            const layer_id = nextLayer++;
            emit({kind:'add',window_id:id,layer_id,properties});
            return layer_id;
        },
        push(id, x, y, title, name, axes = -1, axisType = 0, gridMode = 0, xLabel = 0, yLabel = 0) {
            if (!emit || id < 1 || id >= next) throw new RangeError('Unknown window');
            const data = new DataView(getMemory().buffer);
            const properties = {};
            if (axisType) properties.axis_type = string(data, axisType);
            if (gridMode) properties.grid_mode = string(data, gridMode);
            if (xLabel) properties.x_label = string(data, xLabel);
            if (yLabel) properties.y_label = string(data, yLabel);
            if (axes !== -1) {
                if (axes !== 0 && axes !== 1) throw new RangeError('Invalid show_axes bit');
                properties.show_axes = !!axes;
            }
            if (x) properties.x_lim = pair(data, x);
            if (y) properties.y_lim = pair(data, y);
            if (title) properties.title = string(data, title);
            const views = names.get(id);
            if (name) {
                properties.view_name = string(data, name);
                if (!properties.view_name || views.includes(properties.view_name))
                    throw new TypeError('Expected a unique nonempty view name');
            }
            const view_id = nextView++;
            emit({kind:'push', window_id:id, view_id, properties});
            views.push(properties.view_name);
            return view_id;
        },
        show(id, options, decimals, title, initial, tag = 0, selector = -1, list = 0) {
            if (!emit || id < 1 || id >= next) throw new RangeError('Unknown window');
            if (options < -1 || options > 4) throw new RangeError('Invalid show options');
            const args = {};
            if (options >= 2) {
                if (decimals < 0 || decimals > 12) throw new RangeError('Expected 0 to 12 scientific coordinate decimals');
                args.scientific_coordinate_decimals = decimals;
                options -= 3;
            }
            if (options !== -1) args.show_toolbar = Boolean(options);
            if (title) {
                const data = new DataView(getMemory().buffer);
                args.window_title = string(data, title);
            }
            let views = names.get(id);
            if (list) {
                const data = new DataView(getMemory().buffer);
                const count = data.getUint32(list,true);
                if (!count) throw new TypeError('Expected a nonempty view list');
                const selected = new Set();
                args.views = [];
                for (let i = 0; i < count; ++i) {
                    const offset = list + 4 + 8*i;
                    const value = data.getInt32(offset+4,true);
                    const key = data.getInt32(offset,true) ? string(data,value) : value;
                    const index = typeof key === 'string' ? views.indexOf(key) : key;
                    if (index < 0 || index >= views.length) throw new RangeError('Unknown view selector');
                    if (selected.has(index)) throw new TypeError('Duplicate view selector');
                    selected.add(index);
                    args.views.push(key);
                }
                views = Array.from(selected, index => views[index]);
            }
            if (tag || selector !== -1) {
                if (!views.length) throw new RangeError('Expected a retained view');
                if (tag === 1 && (initial < 0 || initial >= views.length))
                    throw new RangeError('Unknown view index');
                if (tag === 2) {
                    initial = string(new DataView(getMemory().buffer), initial);
                    if (!views.includes(initial)) throw new RangeError('Unknown view name');
                }
                if (tag) args.initial_view = initial;
                if (selector !== -1) args.show_selector = Boolean(selector);
            }
            emit({kind:'show', window_id:id, properties:args});
            return 0;
        },
        add_window(pos, size, title, flags) {
            if (!emit) throw new Error('Viewport requires a UI host');
            const data = new DataView(getMemory().buffer);
            if (flags >>> 4 || (flags & 7) > 5 || ((flags & 8) && title))
                throw new RangeError('Invalid viewport options');
            const region = {kind:'add_window', window_id:next++, parent_kind:'window', parent_id:0,
                container_kind:flags & 8 ? 'panel' : 'window', pos:pair(data, pos), size:pair(data, size)};
            if (region.size.some(x=>x<=0)) throw new RangeError("Viewport size must be positive");
            if (title) region.title = string(data, title);
            if (flags & 7) region.toolbar = [undefined,'top','right','bottom','left',null][flags & 7];
            names.set(region.window_id, []);
            emit(region);
            return region.window_id;
        }
    };
}

// Mount compiled regions through the same retained owner session as the browser.
export function mountViewport(layer, getMemory) {
    const {emit, close} = createViewportPresenter(layer);
    return {imports:viewport(getMemory, emit), close};
}

// Workers can send decoded events to the renderer without sharing guest memory.
export function createViewportPresenter(layer) {
    const {VfRuntimeScene, VfFrame, VfHtmlComponents} = layer.ownerDocument.defaultView;
    const adapter = VfRuntimeScene.createAdapter({getLayer:()=>layer,createRuntimeDependencies:()=>({frame:VfFrame})});
    const bridge = VfHtmlComponents.__internal.createOwnerLookupBridgeV1();
    const session = adapter.createRetainedProducerSessionV1(bridge);
    const descriptor = container_kind => ({concrete_type:'Window<2>',effect_kind:'add_window',container_kind});
    let parent, closed = false;
    const owners = new Map();
    function emit({kind, window_id, properties, container_kind, pos, size, title, toolbar}) {
        if (closed) throw new Error('Viewport is closed');
        if (kind === 'add') {
            const layer = session.produce({concrete_type:'Layer',effect_kind:'add'},owners.get(window_id),properties);
            // VKF 0.8 assigns open-continuous even to disconnected edge lists.
            if (properties.edge_bm) bridge.resolve(layer).curve_path = 'grouped-continuous';
            return layer;
        }
        if (kind === 'push')
            return session.produce({concrete_type:'View',effect_kind:'push'},owners.get(window_id),properties);
        if (kind === 'show') return session.presentViews(owners.get(window_id), properties);
        parent ??= session.produce(descriptor('viewport'),null,{pos:[0,0],size:[1,1]});
        const args = {pos,size};
        if (title !== undefined) args.title = title;
        if (toolbar !== undefined) args.toolbar = toolbar;
        owners.set(window_id,session.produce(descriptor(container_kind),parent,args));
    }
    return {emit,close() {
        if (closed) return;
        session.quiesce();
        session.dispose();
        owners.clear();
        closed = true;
    }};
}
