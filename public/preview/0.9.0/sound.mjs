// The embedding accepts a scalar signal from any program. Scaling and tapering
// affect playback only. Create the audio context in the user's tap handler.
export function soundPlayer(button, status) {
  let context, source, samples;
  const rate = 24000;
  function stop() {
    source?.stop();
    source = null;
    button.textContent = 'Play';
  }
  button.onclick = async () => {
    if (source) return stop();
    try {
      context ??= new AudioContext();
      await context.resume();
      if (!samples || source) return;
      const buffer = context.createBuffer(1, samples.length, rate);
      buffer.getChannelData(0).set(samples);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.onended = () => {
        node.disconnect();
        if (source === node) {
          source = null;
          button.textContent = 'Play';
        }
      };
      node.start();
      source = node;
      button.textContent = 'Stop sound';
    } catch (error) {
      status.textContent = error.message;
    }
  };
  return {
    clear() {
      stop();
      samples = null;
      button.hidden = true;
    },
    prepare(text) {
      const values = text.trim().split(/\s+/).map(Number);
      if (!text.trim() || values.some(x => !Number.isFinite(x)))
        throw Error('Print one numeric sample per line.');
      const peak = values.reduce((p,x) => Math.max(p, Math.abs(x)), 0);
      if (!peak) throw Error('The signal is silent.');
      samples = Float32Array.from(values, (value,i) =>
        0.35*(value/peak)*Math.min(1,(values.length-1-i)/(0.01*rate)));
      button.hidden = false;
      return samples.length+' samples at '+rate+' Hz';
    }
  };
}
