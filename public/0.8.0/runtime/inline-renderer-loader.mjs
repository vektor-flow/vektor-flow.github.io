import {installInlineLabelResources} from './inline-label-resources.mjs?sha256=b1e36edcd9e28b4ccf6f18e1f09df16ce88975d6015c7fb1d206c1960b15ccc0';
const scripts = [
  "vf-ui/vf-startup-gate.js",
  "vf-ui/vf-runtime-packet-contract.js",
  "vf-ui/vf-retained-event-adapter.js",
  "vf-ui/vf-runtime-source.js",
  "vf-ui/vf-html-components.js",
  "vf-ui/vf-runtime-scene.js",
  "vf-ui/vf-runtime-flow.js",
  "vf-ui/vf-compiled-runtime-bridge.js",
  "vf-ui/vf-compiled-webgpu-adapter.js",
  "vf-ui/vf-render-clock.js",
  "vf-ui/vf-frame.js",
  "vf-ui/vf-widgets.js",
  "vf-ui/vf-static-html-loader.js",
  "vf-ui/vf-shared-runtime.js",
  "vf-ui/vf-gpu-runtime.js",
  "vf-ui/vf-axis2d-ticks.js",
  "vf-ui/vf-axis3d-kernel.js",
  "vf-ui/vf-axis3d-kernel-adapter.js",
  "vf-ui/vf-axis3d-projection-kernel.js",
  "vf-ui/vf-axis3d-projection-kernel-adapter.js",
  "vf-ui/geom/vf-geom-math.js",
  "vf-ui/geom/vf-geom-core.js",
  "vf-ui/geom/vf-geom-material-arena.js",
  "vf-ui/geom/vf-geom-ledger-layout.js",
  "vf-ui/geom/vf-geom-ledger-transport.js",
  "vf-ui/geom/vf-geom-ledger.js",
  "vf-ui/geom/vf-geom-parametric-surface.js",
  "vf-ui/geom/vf-geom-frame-adapter.js",
  "vf-ui/geom/vf-geom-wgpu.js",
  "vf-ui/vf-display.js"
];
const scriptVersions = {"vf-ui/geom/vf-geom-core.js": "2c414dedd1dc10da8f553e04ce3fd2de020e7acf00eb48f976d058a5411ab693", "vf-ui/geom/vf-geom-frame-adapter.js": "2bc9b98068ab105822577c05fa6f96fadaaf194e904483dec9f87ef743b907dd", "vf-ui/geom/vf-geom-ledger-layout.js": "17468a185566d6e3b0bc5c8eff749482cb9399e84c97a01c0caeaac59e2c0f2f", "vf-ui/geom/vf-geom-ledger-transport.js": "04298dc65b9f691676b3908c400ba45d82800e80d0129bb0fa3831175b62d093", "vf-ui/geom/vf-geom-ledger.js": "89126424637eacc41cecdce57c17ad2326b2e7772dc2978e94948464966b0ef0", "vf-ui/geom/vf-geom-material-arena.js": "0979f67dc1cfe42a4072c23346454717c79480f81da75282a1f6f9acae41db34", "vf-ui/geom/vf-geom-math.js": "3b91b0d3140162e9579a48f907cc703b77817b9e610ed076483f9375d2ea4023", "vf-ui/geom/vf-geom-parametric-surface.js": "06ba6aabdccc3ee1ead00225394f83b79667045de2e8b167ec9657805836e6a7", "vf-ui/geom/vf-geom-wgpu.js": "44f8b091354dede2c4fe3ea80247e37f351a536a524d7aee064cab752ca3d8d4", "vf-ui/vf-axis2d-ticks.js": "b36edffcecea9cb52f978140a7917c4fecb8489cd15ff5dbcf0c94dea4a025eb", "vf-ui/vf-axis3d-kernel-adapter.js": "e0404f60f661239f453793964273daae100ecfbab7c0658e459146ded7901b22", "vf-ui/vf-axis3d-kernel.js": "3f8aaa2ef43d805ff2fb232a451cebba7a5dff27557d59f11b36f218610307d2", "vf-ui/vf-axis3d-projection-kernel-adapter.js": "547e8ed0bb74760cec9bac2ecd8e2b9d2123dd67f423cb6b999d8eb5027ad199", "vf-ui/vf-axis3d-projection-kernel.js": "72eb524cc308507a63aebb01915bc75d8f968e2763b7c8967ad3996f347c47b7", "vf-ui/vf-compiled-runtime-bridge.js": "4ff9b30cad45ec0270223852f7d360c51dcce8c0cd1987ad129c27ace48ff70a", "vf-ui/vf-compiled-webgpu-adapter.js": "1486c62fdf3f975a9d95df508de1c129d517413f47caa14b222dde0007b0e606", "vf-ui/vf-display.js": "c30764a697147454d3e41bf860ab8af335bc2f6dfab9b6273334b89c46ee548f", "vf-ui/vf-frame.js": "b50669b6808d3e77022a44ced873e08271ca470685186f794f5609af1c873180", "vf-ui/vf-gpu-runtime.js": "9a323546d8e46cce824aac5e999a05c8953e5bf56c77a6a30f8db447793f6508", "vf-ui/vf-html-components.js": "c5f193e20194f7a877cbe4a8621e2fc895608e25f88941c7a9bebf5a16472ef7", "vf-ui/vf-render-clock.js": "c2250bef93b3de6afdff83aa09d1d0e144dc46251db8440a92b4e5660db93b54", "vf-ui/vf-retained-event-adapter.js": "b7082ab7a277ece450781deb5e4a56f8e3dd33ef5f78c4a921fc47dfae2f001b", "vf-ui/vf-runtime-flow.js": "b7a464edd0e88206d079a19a47259af9a22c9841cac6fdb58e39ca7ed262061f", "vf-ui/vf-runtime-packet-contract.js": "15072337a9d12f6901593a73e989133387fb182970c8fbc847d585163ab0e7e6", "vf-ui/vf-runtime-scene.js": "129c4db754fc92cdafc2394d53c77cf373ef0d9c20e442d8ed4342ffbc57eb49", "vf-ui/vf-runtime-source.js": "bb9c3a5a256f8e294e4fd5b5bc4c65c548b6b717f8c23c03c74e5fba44913feb", "vf-ui/vf-shared-runtime.js": "1725ee7329ac829e922efc8a5b47df433ff7341485a3fca37112f0cebd732ab6", "vf-ui/vf-startup-gate.js": "ec551b48249bf6cd10ff9224750e31bd9ea88fb4da99f789f64d2b55d51dc78d", "vf-ui/vf-static-html-loader.js": "88c63f0392fc4eaf4c988c5b1e427c0b45eac13eb8fca5eeb7fd51fdcb2cd5af", "vf-ui/vf-widgets.js": "00251dc4541eabeb2d75b4b2b8eea34061335314d46ca29e849fafafee4715cb"};
let pending, mathInstallation;
export function currentInlineMathLabelEngine() {return mathInstallation;}
export async function closeInlineMathLabels() {if(mathInstallation){const p=mathInstallation;mathInstallation=undefined;await (await p).close();}}
let urls, nextScript=0, retry=0;
async function preloadRenderer() {
    window.__vfInlineRetainedScene = true;
    window.VfPlotSelectionContours = await import("./vf-ui/native-labels/vf-selection-contours.mjs?sha256=15880137cef1a69dd74d67721e9be98d82f12d9c337ccae0bf71b632af482118");
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("./vf-ui/vf-frame.css?sha256=a78f5375f13576c1fea33ae7ba703f5a7eedd27046ae3c80687797f8cae2d9bb", import.meta.url);
    document.head.append(css);
    const toolbarCSS=document.createElement("link");toolbarCSS.rel="stylesheet";
    toolbarCSS.href=new URL("./vf-ui/vf-plot-toolbar.css?sha256=feeae69545d279e6cc39ecccf690787695ea5c8eb7a45841f5f346aad7d7c5fe",import.meta.url);document.head.append(toolbarCSS);
    // Fetch dependencies together, but still stop execution at the first failed script.
    return scripts.map(path => {
      const url = new URL(path, import.meta.url);
      url.searchParams.set('sha256', scriptVersions[path]);
      const preload = document.createElement("link");
      preload.rel = "preload";
      preload.as = "script";
      preload.href = url;
      document.head.append(preload);
      return url;
    });
}
export function ensureInlineRenderer() {
  return pending ??= (async () => {
    urls ??= await preloadRenderer();
    // Resume at the failed dependency. Executed scripts own live global state.
    for (; nextScript<urls.length; nextScript++) {
      const url=urls[nextScript];
      for (let attempt = 0; ; attempt++) {
        const script = document.createElement("script");
        const src = new URL(url);
        if (attempt===1 && document.documentElement?.hasAttribute?.("data-script-digests")) {
          // Private review serves a second, immutable URL in the same directory.
          src.pathname=new URL(src.searchParams.get("sha256")+".js",url).pathname;
        }
        if (retry) src.searchParams.set("retry", String(retry));
        const loaded = await new Promise(resolve => {
          script.onload = () => resolve(true);
          script.onerror = () => resolve(false);
          script.src = src;
          document.head.append(script);
        });
        if (loaded) { retry=0; break; }
        retry++;
        script.remove();
        if (attempt === 2) throw new Error("Renderer script failed to load after three attempts — " + url.pathname.split("/").pop());
        await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
      }
    }
    await ensureInlineNativeLabels();
  })().catch(error=>{
    pending=undefined;
    nativeLabelsReady=undefined;
    throw error;
  });
}
let nativeLabelsReady, inlineLabelPreparation;
export function prepareInlineLabelRuntime() {
  if (!inlineLabelPreparation) {
    const preparing = ensureInlineRenderer()
      .then(() => installInlineMathLabels())
      .catch(error=>{if (inlineLabelPreparation===preparing) inlineLabelPreparation=undefined; throw error;});
    inlineLabelPreparation=preparing;
  }
  return inlineLabelPreparation;
}
export function ensureInlineNativeLabels() {
  return nativeLabelsReady ??= (async () => {
    const {createNativePlotTextLayer,nativePlotTextSource} = await import('./vf-ui/native-labels/vf-native-plot-text.mjs?sha256=e5a5bd39c8c3cca8a632fa3df187bf67d4b78657ed5fb1759bab9592c6137a67');
    VfDisplay.setNativePlotTextRendererFactory(createNativePlotTextLayer,nativePlotTextSource);
    const refresh = () => VfDisplay.refreshExamplePlotTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change',refresh);
    new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    // A monitor/browser zoom change can alter DPR without changing CSS bounds.
    let density;
    const watchDensity = () => {
      density?.removeEventListener('change',changedDensity);
      density = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`);
      density.addEventListener('change',changedDensity,{once:true});
    };
    const changedDensity = () => {VfDisplay.redrawVisibleGeomFrames();watchDensity();};
    watchDensity();
    VfDisplay.setNativeMathLabelInstaller(installInlineMathLabels);
  })();
}

function installInlineMathLabels() {
      if (!mathInstallation) {
        const attempt = import('./vf-ui/native-labels/vf-current-wasm-math-labels.mjs?sha256=c9224a68cc1b119f2fb7111314fd901372c166ad184b0045a226d73207d26b83')
          .then(async module => module.installCurrentWasmMathLabels({recordResults:false,liveCacheLimit:1024,fetch:await installInlineLabelResources(),prepare:true}))
          .catch(error => {
            if (mathInstallation === attempt) mathInstallation = undefined;
            throw error;
          });
        mathInstallation = attempt;
      }
      return mathInstallation;}
