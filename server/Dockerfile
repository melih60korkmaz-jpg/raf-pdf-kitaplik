FROM python:3.12-slim
RUN useradd -m -u 1000 user
USER user
ENV PATH=/home/user/.local/bin:$PATH HF_HOME=/home/user/hf
WORKDIR /home/user/app
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt
COPY --chown=user engines.py app.py ./
# Modeller imaja girer; açılışta indirme beklenmez.
RUN python -c "from engines import Engines; e = Engines(); [e.warm(n) for n in ('ema', 'seslen', 'pocket')]"
ENV HF_HUB_OFFLINE=1
EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860", "--no-access-log"]
