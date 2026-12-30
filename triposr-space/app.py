import os, sys, tempfile, subprocess
import gradio as gr
import numpy as np
import torch
import rembg
import spaces
from PIL import Image
# TripoSR is MIT-licensed. Clone its upstream source into the Space runtime.
UPSTREAM = "/tmp/TripoSR"
if not os.path.isdir(os.path.join(UPSTREAM, "tsr")):
    subprocess.run(["git", "clone", "--depth", "1", "https://github.com/VAST-AI-Research/TripoSR.git", UPSTREAM], check=True)
sys.path.insert(0, UPSTREAM)
# Compile the marching-cubes extension for the ZeroGPU CUDA architecture.
subprocess.run(
    ["pip", "install", "--no-build-isolation", "git+https://github.com/tatsy/torchmcubes.git"],
    env={**os.environ, "TORCH_CUDA_ARCH_LIST": "12.0+PTX"},
    check=True,
)
from tsr.system import TSR
from tsr.utils import remove_background, resize_foreground, to_gradio_3d_orientation

DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"
model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
model.renderer.set_chunk_size(8192 if DEVICE == "cpu" else 131072)
model.to(DEVICE)
rembg_session = rembg.new_session()

def preprocess(image, remove_bg, ratio):
    if image is None:
        raise gr.Error("Unggah foto terlebih dahulu.")
    if remove_bg:
        image = resize_foreground(remove_background(image.convert("RGB"), rembg_session), ratio)
        rgba = np.array(image).astype(np.float32) / 255.0
        rgba = rgba[:, :, :3] * rgba[:, :, 3:4] + (1 - rgba[:, :, 3:4]) * 0.5
        image = Image.fromarray((rgba * 255).astype(np.uint8))
    elif image.mode == "RGBA":
        rgba = np.array(image).astype(np.float32) / 255.0
        rgba = rgba[:, :, :3] * rgba[:, :, 3:4] + (1 - rgba[:, :, 3:4]) * 0.5
        image = Image.fromarray((rgba * 255).astype(np.uint8))
    return image

@spaces.GPU(duration=120)
def generate(image, resolution):
    if image is None:
        raise gr.Error("Foto belum diproses.")
    model.to("cuda:0")
    scene_codes = model(image, device="cuda:0")
    mesh = model.extract_mesh(scene_codes, True, resolution=int(resolution))[0]
    mesh = to_gradio_3d_orientation(mesh)
    path = tempfile.NamedTemporaryFile(suffix=".glb", delete=False).name
    mesh.export(path)
    return path

with gr.Blocks(title="DewasaAI 3D Studio · TripoSR") as demo:
    gr.Markdown("# DewasaAI · Pembuat Model 3D\nUnggah satu foto, lalu buat model 3D GLB dengan TripoSR sumber terbuka. Hasil satu foto adalah rekonstruksi perkiraan, bukan pemindaian sempurna seluruh sisi tubuh.")
    with gr.Row():
        with gr.Column():
            source = gr.Image(label="Foto karakter", type="pil", image_mode="RGBA")
            remove_bg = gr.Checkbox(value=True, label="Hapus latar belakang")
            ratio = gr.Slider(0.5, 1.0, value=0.85, step=0.05, label="Ukuran subjek")
            resolution = gr.Slider(64, 256, value=256, step=32, label="Detail mesh")
            prep = gr.Button("Siapkan foto")
            run = gr.Button("Buat model 3D", variant="primary")
        with gr.Column():
            prepared = gr.Image(label="Foto siap diproses")
            output = gr.File(label="Unduh model GLB")
    prep.click(preprocess, [source, remove_bg, ratio], prepared)
    run.click(generate, [prepared, resolution], output)
    gr.Markdown("Foto diproses oleh Space ini. Jangan unggah foto orang lain tanpa izin. Penggunaan ZeroGPU gratis memiliki antrean dan kuota yang dapat berubah.")
demo.queue(max_size=2).launch()
