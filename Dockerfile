# Bun base image (kept in sync by Dependabot)
FROM oven/bun:1.4.4-debian AS base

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

# Install uv
ADD https://astral.sh/uv/install.sh /install.sh
RUN chmod +x /install.sh && sh /install.sh && rm /install.sh
ENV PATH="/root/.local/bin:$PATH"

# Set working directory
WORKDIR /app

# Copy package files and install Node dependencies
COPY bun.lock package.json bunfig.toml ./
COPY web/package.json ./web/package.json
RUN bun install --frozen-lockfile --production

# Copy Python dependency files and install them using uv
COPY tests/yt-download/pyproject.toml ./tests/yt-download/
RUN uv venv tests/yt-download/.venv && \
    uv pip install -r tests/yt-download/pyproject.toml --python tests/yt-download/.venv && \
    uv pip install --upgrade --pre yt-dlp yt-dlp-ejs --python tests/yt-download/.venv && \
    uv pip install "opencv-python-headless<5" --python tests/yt-download/.venv && \
    tests/yt-download/.venv/bin/python -c "import cv2; assert hasattr(cv2, 'FaceDetectorYN'), 'cv2 lacks FaceDetectorYN'; print('✓ opencv', cv2.__version__)"

# Add venv bin to path
ENV PATH="/app/tests/yt-download/.venv/bin:$PATH"

# Copy the rest of the application
COPY . .

# Ensure output directory exists
RUN mkdir -p output

# Default command (can be overridden by CronJobs)
CMD ["bun", "run", "start"]
