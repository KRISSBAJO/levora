"""Builds the model behind "Follow the singers" from openai/whisper-base (MIT licence).

    python scripts/listening-model/build.py <whisper-base folder>

Needs torch and transformers. Writes listen-ear.onnx, listen-fit.onnx and
listen-tokens.json into src/renderer/public/models. Nothing is downloaded.
"""
import json, pathlib, subprocess, sys, tempfile
import torch
import torch.onnx._internal.onnx_proto_utils as proto

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))
from lean import Ear, Fit, load

proto._add_onnxscript_fn = lambda model, ops: model  # Only needed for custom operators; this has none.
whisper, processor = load(pathlib.Path(sys.argv[1]).parent.as_posix())
out = here.parents[1] / 'src/renderer/public/models'
ids = torch.tensor([[50258, 50259, 50359, 50363, 639, 733, 1265]] * 2)
with torch.no_grad(), tempfile.TemporaryDirectory() as tmp:
    ear, fit, sound = Ear(whisper, processor), Fit(whisper), torch.randn(1, 128000) * 0.05
    torch.onnx.export(ear, (sound,), f'{tmp}/ear.onnx', opset_version=17, input_names=['sound'], output_names=['h'], dynamo=False)
    torch.onnx.export(fit, (ids, ear(sound)), f'{tmp}/fit.onnx', opset_version=17, input_names=['ids', 'h'], output_names=['fit'],
                      dynamic_axes={'ids': {0: 'b', 1: 'n'}, 'fit': {0: 'b', 1: 'n'}}, dynamo=False)
    for name in ('ear', 'fit'):
        subprocess.run(['node', str(here / 'small.mjs'), f'{tmp}/{name}.onnx', str(out / f'listen-{name}.onnx')], check=True)
vocab = processor.tokenizer.get_vocab()
words = [t for t, i in sorted(vocab.items(), key=lambda x: x[1]) if i < 50257]
(out / 'listen-tokens.json').write_text(json.dumps(words, ensure_ascii=False), encoding='utf-8')
print('pieces', len(words))
