# The Tuts Simulator with everything that it needs: Node.js, the C++ compiler, and the Arduino libraries of the examples.
#   docker build -t tuts-simulator .
# How to start it: docs/DOCKER.md
FROM node:24-trixie-slim AS node

FROM debian:trixie-slim AS tools
# libstdc++ comes with g++. The package for the Raspberry Pi Pico boards needs python3 while it builds. tini passes on the signal of "docker stop", and cleans up behind finished programs.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates g++ python3 tini && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/LICENSE /usr/share/doc/nodejs/LICENSE
WORKDIR /app

# The libraries, from the official list of Arduino. Each one stays as it is, with its license. See THIRD-PARTY.md.
FROM tools AS libraries
COPY package.json simulator.mjs ./
COPY server server
COPY parts parts
COPY examples/libraries.txt examples/libraries.txt
RUN node simulator.mjs --install examples && rm -rf .cache

FROM tools
COPY --from=libraries /app/libraries libraries
COPY . .
# Compiles the examples once, so that they start fast. Only the finished pieces stay in the image.
RUN node simulator.mjs --prepare && rm -rf .cache/sketches .cache/flash secrets && useradd --no-create-home --uid 1000 simulator && mkdir /data && chown 1000:1000 /data

# In a container the program must listen to the outside of the container. "docker run -p 127.0.0.1:…" decides who gets there, see docs/DOCKER.md.
ENV SIMULATOR_HOST=0.0.0.0 SIMULATOR_DATA=/data SIMULATOR_CACHE=/tmp/simulator NODE_ENV=production
VOLUME /data
EXPOSE 8032 8080-8089
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["node", "-e", "fetch('http://127.0.0.1:8032/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["/app/server/container.sh"]
CMD ["node", "simulator.mjs", "--no-open"]

LABEL org.opencontainers.image.title="Tuts Simulator" org.opencontainers.image.description="Free simulator for ESP32, Raspberry Pi Pico and Arduino in your browser, with 22 boards and more than 80 parts. No hardware needed." org.opencontainers.image.licenses="MIT" org.opencontainers.image.source="https://github.com/afzalbuilds/tuts-simulator"
