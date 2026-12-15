(() => {
  const button = document.querySelector("#webgpuTestBtn");
  const status = document.querySelector("#webgpuTestStatus");
  const details = document.querySelector("#webgpuTestDetails");
  if (!button || !status || !details) return;

  button.addEventListener("click", async () => {
    button.disabled = true;
    details.hidden = true;
    status.textContent = "Memeriksa WebGPU dan menjalankan tes komputasi kecil…";
    let device;
    let input;
    let output;
    try {
      if (!navigator.gpu) {
        throw new Error("WebGPU tidak tersedia di browser ini. Coba Chrome terbaru dan pastikan akselerasi grafis aktif.");
      }
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) throw new Error("Browser tidak menemukan GPU WebGPU yang dapat digunakan.");
      device = await adapter.requestDevice();
      const count = 16;
      const byteLength = count * 4;
      input = device.createBuffer({
        size: byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
      });
      output = device.createBuffer({
        size: byteLength,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      });
      device.queue.writeBuffer(input, 0, new Uint32Array(count).fill(41));
      const shader = device.createShaderModule({ code: `
        @group(0) @binding(0) var<storage, read_write> values: array<u32>;
        @compute @workgroup_size(16)
        fn main(@builtin(global_invocation_id) id: vec3<u32>) {
          if (id.x < 16u) { values[id.x] = values[id.x] + 1u; }
        }
      `});
      const pipeline = device.createComputePipeline({
        layout: "auto",
        compute: { module: shader, entryPoint: "main" }
      });
      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: input } }]
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(1);
      pass.end();
      encoder.copyBufferToBuffer(input, 0, output, 0, byteLength);
      device.queue.submit([encoder.finish()]);
      await output.mapAsync(GPUMapMode.READ);
      const result = Array.from(new Uint32Array(output.getMappedRange().slice(0)));
      output.unmap();
      if (result.length !== count || result.some(value => value !== 42)) {
        throw new Error("GPU menjalankan tes, tetapi hasil komputasinya tidak sesuai.");
      }
      const info = adapter.info || {};
      status.textContent = "Berhasil! GPU menjalankan komputasi WebGPU dan hasil tes sesuai. Ini belum menjamin model gambar besar dapat berjalan.";
      details.textContent = [
        "Status: LULUS",
        "Vendor: " + (info.vendor || "tidak dilaporkan"),
        "Arsitektur: " + (info.architecture || "tidak dilaporkan"),
        "GPU: " + (info.description || info.device || "tidak dilaporkan"),
        "Tes: 16 nilai diproses di GPU (41 menjadi 42)",
        "Data uji: " + byteLength + " byte",
        "Privasi: tidak ada foto/prompt yang dikirim ke server."
      ].join("\n");
      details.hidden = false;
    } catch (error) {
      status.textContent = "Tes belum berhasil: " + (error?.message || String(error));
      details.textContent = "Tidak ada model yang diunduh dan tidak ada kredit yang digunakan.";
      details.hidden = false;
    } finally {
      input?.destroy();
      output?.destroy();
      device?.destroy();
      button.disabled = false;
    }
  });
})();