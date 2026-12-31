"""Okuraf ses sunucusu.

Yalnızca okunacak metin parçasını alır, MP3 döndürür. Metin ve ses diske yazılmaz, günlüğe düşmez;
hazır ses kısa süre bellekte tutulur ve silinir.
"""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import time
import uuid
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass, field

from fastapi import Depends, FastAPI, Header, HTTPException, Response
from pydantic import BaseModel, Field

from engines import VOICES, Engines, chunks, to_mp3

MAX_CHARS = 4000
JOB_TTL = 600
MAX_QUEUE = 12
WAIT_LIMIT = 45
DAILY_CHARS = int(os.environ.get("TTS_DAILY_CHARS", "600000"))
CODES = [c.strip() for c in os.environ.get("TTS_ACCESS_CODES", "").split(",") if c.strip()]
if not CODES or any(len(c) < 16 for c in CODES):
    raise SystemExit("TTS_ACCESS_CODES gerekli: her biri en az 16 karakter, virgülle ayrılmış.")

log = logging.getLogger("okuraf-tts")
engines = Engines()
voices = {v.id: v for v in VOICES}
# Modeller iş parçacığı güvenli değil; üretim sırayla yapılır.
worker = ThreadPoolExecutor(max_workers=1)


@dataclass
class Job:
    id: str
    owner: int
    voice: str
    status: str = "queued"
    progress: float = 0.0
    duration: float | None = None
    audio: bytes | None = None
    finished: float | None = None
    done: asyncio.Event = field(default_factory=asyncio.Event)

    def view(self) -> dict:
        return {"id": self.id, "voice": self.voice, "status": self.status, "progress": round(self.progress, 2), "duration": self.duration}


jobs: dict[str, Job] = {}
usage: dict[tuple[int, str], int] = defaultdict(int)


def sweep() -> None:
    now = time.time()
    for job in [j for j in jobs.values() if j.finished and now - j.finished > JOB_TTL]:
        del jobs[job.id]
    today = time.strftime("%Y-%m-%d")
    for key in [k for k in usage if k[1] != today]:
        del usage[key]


@asynccontextmanager
async def lifespan(_: FastAPI):
    # İlk isteğin beklememesi için modeller arka planda yüklenir.
    for engine in dict.fromkeys(v.engine for v in VOICES):
        worker.submit(_warm, engine)

    async def clean():
        while True:
            await asyncio.sleep(60)
            sweep()

    task = asyncio.create_task(clean())
    yield
    task.cancel()
    worker.shutdown(wait=False, cancel_futures=True)


def _warm(engine: str) -> None:
    try:
        engines.warm(engine)
    except Exception:
        log.exception("%s yüklenemedi", engine)


app = FastAPI(title="Okuraf Ses", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


def owner(authorization: str = Header(default="")) -> int:
    given = authorization.removeprefix("Bearer ").strip().encode()
    found = [i for i, code in enumerate(CODES) if hmac.compare_digest(given, code.encode())]
    if not found:
        raise HTTPException(401, "Erişim kodu geçersiz.")
    return found[0]


def own_job(job_id: str, who: int = Depends(owner)) -> Job:
    job = jobs.get(job_id)
    if not job or job.owner != who:
        raise HTTPException(404, "İş bulunamadı.")
    return job


class Request(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    voice: str
    # Saniye; kısa metinde yanıt hazır sesle döner, ayrıca sormaya gerek kalmaz.
    wait: float = Field(default=0, ge=0, le=WAIT_LIMIT)


def produce(job: Job, text: str, loop: asyncio.AbstractEventLoop) -> None:
    try:
        if job.status == "cancelled":
            return
        job.status = "running"
        parts, rate, pieces = [], 24000, list(chunks(text))
        for i, piece in enumerate(pieces):
            if job.status == "cancelled":
                return
            audio, rate = engines.say(voices[job.voice], piece)
            parts.append(audio)
            job.progress = (i + 1) / len(pieces)
        audio, duration = to_mp3(parts, rate)
        if job.status != "cancelled":
            job.audio, job.duration, job.status = audio, round(duration, 2), "done"
    except Exception as error:
        # Metin günlüğe yazılmaz.
        log.error("üretim hatası: %s", type(error).__name__)
        job.status = "failed"
    finally:
        job.finished = time.time()
        loop.call_soon_threadsafe(job.done.set)


@app.get("/tts/health")
def health():
    return {"ok": True, "loaded": engines.loaded, "queue": sum(j.status in ("queued", "running") for j in jobs.values())}


@app.get("/tts/voices")
def list_voices(_: int = Depends(owner)):
    return [asdict(v) for v in VOICES]


@app.post("/tts/generate")
async def generate(request: Request, who: int = Depends(owner)):
    if request.voice not in voices:
        raise HTTPException(422, "Bilinmeyen ses.")
    text = request.text.strip()
    if not any(c.isalnum() for c in text):
        raise HTTPException(422, "Okunacak metin yok.")
    if sum(j.status in ("queued", "running") for j in jobs.values()) >= MAX_QUEUE:
        raise HTTPException(429, "Sunucu yoğun, birazdan yeniden dene.", {"Retry-After": "5"})
    key = (who, time.strftime("%Y-%m-%d"))
    if usage[key] + len(text) > DAILY_CHARS:
        raise HTTPException(402, "Günlük okuma sınırı doldu.")
    usage[key] += len(text)
    job = Job(uuid.uuid4().hex, who, request.voice)
    jobs[job.id] = job
    worker.submit(produce, job, text, asyncio.get_running_loop())
    if request.wait:
        try:
            await asyncio.wait_for(job.done.wait(), request.wait)
        except TimeoutError:
            pass
    return job.view()


@app.get("/tts/jobs/{job_id}")
def status(job: Job = Depends(own_job)):
    return job.view()


@app.get("/tts/jobs/{job_id}/audio")
def audio(job: Job = Depends(own_job)):
    if job.audio is None:
        raise HTTPException(409, "Ses henüz hazır değil.")
    return Response(job.audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.post("/tts/cancel/{job_id}")
def cancel(job: Job = Depends(own_job)):
    if job.status in ("queued", "running"):
        job.status = "cancelled"
    return job.view()
