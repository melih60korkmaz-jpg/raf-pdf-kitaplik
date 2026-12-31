"""Çalışan sunucuyu dener: python test_server.py URL KOD"""

import json
import sys
import threading
import time
import urllib.error
import urllib.request

URL, CODE = sys.argv[1], sys.argv[2]
failures = 0


def call(method, path, body=None, code=CODE):
    request = urllib.request.Request(URL + path, method=method, data=json.dumps(body).encode() if body else None,
                                     headers={"Authorization": f"Bearer {code}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            data = response.read()
            return response.status, data if "audio" in response.headers["content-type"] else json.loads(data)
    except urllib.error.HTTPError as error:
        return error.code, None


def check(name, ok, note=""):
    global failures
    failures += not ok
    print("✓" if ok else "✗", name, note)


check("sağlık", call("GET", "/tts/health", code="")[0] == 200)
for method, path in [("GET", "/tts/voices"), ("POST", "/tts/generate"), ("GET", "/tts/jobs/x"), ("POST", "/tts/cancel/x")]:
    check(f"kodsuz erişim kapalı {path}", call(method, path, {"text": "a", "voice": "ema"} if "generate" in path else None, code="yanlis")[0] == 401)
voices = call("GET", "/tts/voices")[1]
check("sesler", len(voices) == 4)
for voice in voices:
    started = time.time()
    code, job = call("POST", "/tts/generate", {"text": "İnsan bazen hayatında önemli kararlar vermek zorunda kalır.", "voice": voice["id"], "wait": 45})
    took = time.time() - started
    status, audio = call("GET", f"/tts/jobs/{job['id']}/audio")
    check(f"ses {voice['name']}", status == 200 and audio[:1] == b"\xff" and 2 < job["duration"] < 9, f"{job['duration']} sn ses, {took:.1f} sn")
check("bilinmeyen ses", call("POST", "/tts/generate", {"text": "a", "voice": "yok"})[0] == 422)
check("çok uzun metin", call("POST", "/tts/generate", {"text": "a" * 5000, "voice": "ema"})[0] == 422)
check("harfsiz metin", call("POST", "/tts/generate", {"text": "...", "voice": "ema"})[0] == 422)
long = "Akşamın o saatinde sokak bomboştu. Köşedeki bakkalın ışığı hâlâ yanıyor, içeriden cızırtılı bir radyo sesi geliyordu. " * 20
job = call("POST", "/tts/generate", {"text": long, "voice": "male_2"})[1]
time.sleep(1)
check("iptal", call("POST", f"/tts/cancel/{job['id']}")[1]["status"] == "cancelled")
check("iptal edilende ses yok", call("GET", f"/tts/jobs/{job['id']}/audio")[0] == 409)
codes = []
threads = [threading.Thread(target=lambda: codes.append(call("POST", "/tts/generate", {"text": long, "voice": "ema"}))) for _ in range(15)]
[t.start() for t in threads]
[t.join() for t in threads]
check("kuyruk sınırı", any(c == 429 for c, _ in codes) and any(c == 200 for c, _ in codes))
for c, j in codes:
    if c == 200:
        call("POST", f"/tts/cancel/{j['id']}")
print("hata:", failures)
sys.exit(bool(failures))
