FROM node:20-slim

# Install system dependencies for canvas and ffmpeg
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libcairo2-dev \
    libjpeg-dev \
    libpango1.0-dev \
    libgif-dev \
    librsvg2-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy package files first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci --production

# Copy application source
COPY tsconfig.json ./
COPY src/ ./src/
COPY public/ ./public/

# Create output directories
RUN mkdir -p uploads output projects

EXPOSE 3000

# Optional: set an API key for authentication
# ENV MAPTOVID_API_KEY=your-secret-key

CMD ["npx", "tsx", "src/server.ts"]
