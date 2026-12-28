# Bun base image, pinned by digest (Dependabot bumps tag and digest together)
FROM oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643 AS base

# uv from its official image, pinned by digest (no remote install script)
COPY --from=ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f /uv /uvx /usr/local/bin/

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    ffmpeg \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Verify installations
RUN echo "✓ ffmpeg" && ffmpeg -version | head -1 && \
    echo "✓ python3" && python3 --version && \
    echo "✓ curl" && curl --version | head -1

# Unprivileged runtime user (uid/gid 10001)
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin app

# Set working directory
WORKDIR /app

# Copy package files and install Node dependencies
COPY bun.lock package.json bunfig.toml ./
COPY web/package.json ./web/package.json
RUN bun install --frozen-lockfile --production

# Python dependencies from tests/yt-download/uv.lock (exact versions + hashes; yt-dlp is bumped by
# the update-yt-dlp workflow), using the system python3.
ENV UV_PYTHON_DOWNLOADS=never UV_PYTHON=/usr/bin/python3 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
COPY tests/yt-download/pyproject.toml tests/yt-download/uv.lock ./tests/yt-download/
RUN cd tests/yt-download && uv sync --frozen --no-install-project --no-cache && \
    uv pip install --no-cache --python /app/tests/yt-download/.venv "opencv-python-headless==4.14.0.94" && \
    .venv/bin/python -c "import cv2; assert hasattr(cv2, 'FaceDetectorYN'), 'cv2 lacks FaceDetectorYN'; print('✓ opencv', cv2.__version__)" && \
    .venv/bin/yt-dlp --version

# Add venv bin to path
ENV PATH="/app/tests/yt-download/.venv/bin:$PATH"

# Copy the rest of the application, owned by the runtime user: the app writes state files,
# caches and downloaded assets under /app at runtime.
COPY --chown=10001:10001 . .

# A missing Python package only shows when a video is rendered; fail the build instead
RUN cd scripts && python -c "import comic_tts, price_chart, stickman.render, track_speaker"

# Output and temp dirs writable by the runtime user
RUN mkdir -p output temp && chown 10001:10001 /app /app/output /app/temp

USER 10001:10001

# Default command (can be overridden by CronJobs)
CMD ["bun", "run", "start"]
