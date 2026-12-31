"""Ses modelleri. Her ses, bir motorun tek bir konuşmacısıdır; motorlar ilk kullanımda yüklenir."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Callable, Iterator

import numpy as np

Synth = Callable[[str], tuple[np.ndarray, int]]


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    gender: str
    engine: str
    model: str
    license: str
    source: str


VOICES = [
    Voice("ema", "Ema", "female", "ema", "EMA Lightning", "Apache-2.0", "https://huggingface.co/canberkkkkkk/ema-lightning"),
    Voice("ayse", "Ayşe", "female", "seslen", "Seslen TTS", "CC BY-SA 4.0", "https://huggingface.co/seslen-tr/seslen-tts"),
    Voice("male_2", "Mert", "male", "pocket", "Pocket TTS Turkish (male_2)", "CC BY 4.0", "https://huggingface.co/wite-tech/pocket-tts-turkish"),
    Voice("male_3", "Kerem", "male", "pocket", "Pocket TTS Turkish (male_3)", "CC BY 4.0", "https://huggingface.co/wite-tech/pocket-tts-turkish"),
]


class Engines:
    def __init__(self) -> None:
        self._loaded: dict[str, Callable[[str, str], tuple[np.ndarray, int]]] = {}

    @property
    def loaded(self) -> list[str]:
        return sorted(self._loaded)

    def _load(self, engine: str):
        if engine == "seslen":
            from seslen_tts import Seslen

            model = Seslen()
            return lambda voice, text: (model.tum(text, ses=voice), 24000)
        import torch

        torch.set_num_threads(int(os.environ.get("TTS_THREADS", os.cpu_count() or 2)))
        if engine == "ema":
            from ema_lightning import EMA

            ema = EMA(device=os.environ.get("TTS_DEVICE", "cpu"))

            def say(_voice: str, text: str):
                # Sabit tohum: aynı cümle her seferinde aynı tonda okunur.
                speech = ema.say(text, seed=7)
                return speech.audio, speech.sample_rate

            return say
        if engine == "pocket":
            from pocket_tts_turkish import TurkishTTS

            pocket = TurkishTTS.from_pretrained()
            return lambda voice, text: (pocket.generate(text, voice=voice, seed=7), pocket.sample_rate)
        raise KeyError(engine)

    def warm(self, engine: str) -> None:
        if engine not in self._loaded:
            self._loaded[engine] = self._load(engine)

    def say(self, voice: Voice, text: str) -> tuple[np.ndarray, int]:
        self.warm(voice.engine)
        audio, rate = self._loaded[voice.engine](voice.id, text)
        return np.asarray(audio, dtype=np.float32).squeeze(), rate


def chunks(text: str, limit: int = 300) -> Iterator[str]:
    """Uzun metni cümle sınırlarından böler; iptal ve ilerleme parça aralarında işler."""
    current = ""
    for sentence in re.split(r"(?<=[.!?…])(?<!\b[A-ZÇĞİÖŞÜ]\.)\s+(?=[\"“‘(]?[A-ZÇĞİÖŞÜ0-9])", text.strip()):
        if current and len(current) + len(sentence) > limit:
            yield current
            current = ""
        current = f"{current} {sentence}".strip()
    if current:
        yield current


def to_mp3(parts: list[np.ndarray], rate: int, gap: float = 0.25) -> tuple[bytes, float]:
    import lameenc

    silence = np.zeros(int(rate * gap), np.float32)
    audio = np.concatenate([x for i, part in enumerate(parts) for x in ([silence, part] if i else [part])])
    # Farklı motorların ses düzeyi eşitlenir; tepe değer bozulmaya yol açmaz.
    rms = float(np.sqrt(np.mean(audio**2))) or 1.0
    audio = audio * min(0.09 / rms, 0.95 / (float(np.abs(audio).max()) or 1.0))
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(64)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    encoder.silence()
    data = encoder.encode((audio * 32767).astype("<i2").tobytes()) + encoder.flush()
    return bytes(data), len(audio) / rate
