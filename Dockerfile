FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SHRAMVAANI_DATA_DIR=/data SHRAMVAANI_MODEL_DIR=/opt/shramvaani/models
WORKDIR /app
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home --uid 10001 worker && mkdir /data && chown worker:worker /data
COPY speech_local.py regional_asr.py voice_output.py ./
ARG REGIONAL_LANGUAGES="te"
RUN python regional_asr.py prepare $REGIONAL_LANGUAGES || echo "Speech pack download unavailable; browser dictation and guided entry remain available."
RUN python voice_output.py prepare || echo "Neural voice download unavailable; local regional readback uses eSpeak."
COPY server.py .
COPY web ./web
USER worker
EXPOSE 3000
CMD ["python", "-m", "uvicorn", "server:app", "--host", "0.0.0.0", "--port", "3000"]
