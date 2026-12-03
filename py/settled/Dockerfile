FROM ubuntu:24.04 AS compile
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libegl-dev libgles-dev && rm -rf /var/lib/apt/lists/*
COPY gpu.c thermal.h /tmp/
RUN gcc -D_POSIX_C_SOURCE=200809L -std=c11 -O2 -Wall -Wextra /tmp/gpu.c -o /tmp/settled-matrix -lEGL -lGLESv2

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends python3 postgresql-client libegl1 libegl-mesa0 libgles2 libgl1-mesa-dri ca-certificates && rm -rf /var/lib/apt/lists/*
ENV EGL_PLATFORM=surfaceless MESA_SHADER_CACHE_DISABLE=true PYTHONDONTWRITEBYTECODE=1
COPY --from=compile /tmp/settled-matrix /usr/local/bin/
WORKDIR /app
COPY worker.py thermal.py event_study.py event_copy.py analysis.py extract.sql markets.json ./
ENTRYPOINT ["python3","worker.py","--db","/data/settled.sqlite3"]
CMD ["snapshot"]
