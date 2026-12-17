# tools/voice-train

The Voice Lab trainer (ADR 060). Inkwright starts `train.py` with the Python in the training tools folder
(`<voiceLabRoot>/venv`) and reads its JSON-line events; see the docstring in `train.py`. It needs PyTorch with CUDA,
Unsloth, TRL and the writer model's original safetensors weights in a local folder. It never downloads anything
(`HF_HUB_OFFLINE=1`). Pause: create a file named `PAUSE` in the output folder; the trainer saves a checkpoint and
stops, and `--resume` continues from it.
