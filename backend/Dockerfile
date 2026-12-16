FROM rust:1.83-bookworm AS builder

WORKDIR /app
COPY Cargo.toml ./
COPY src ./src

RUN cargo build --release

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/target/release/watchparty-backend /app/watchparty-backend

RUN mkdir -p /app/uploads

ENV HOST=0.0.0.0
ENV PORT=8080
ENV VIDEO_UPLOAD_DIR=/app/uploads

EXPOSE 8080

CMD ["/app/watchparty-backend"]
