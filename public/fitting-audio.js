// Send 40 ms of mono audio at a time. Output stays silent.
class FittingAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(Math.round(sampleRate * 0.04));
    this.offset = 0;
    this.port.onmessage = () => {
      if (this.offset) this.port.postMessage(this.block.slice(0, this.offset));
      this.offset = 0;
      this.port.postMessage('flushed');
    };
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.block[this.offset++] = input[i];
      if (this.offset === this.block.length) {
        this.port.postMessage(this.block);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('fitting-audio', FittingAudio);
