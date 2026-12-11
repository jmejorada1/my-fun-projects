FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ app/
# After the app copy, so the build time refreshes whenever the code changes
RUN mkdir -p /app/build \
    && date -u +%Y-%m-%dT%H:%M:%SZ > /app/build/BUILD_TIME \
    && echo 0.1.0 > /app/build/APP_VERSION

RUN groupadd --gid 1001 posts && useradd --uid 1001 --gid 1001 --no-create-home --shell /usr/sbin/nologin posts
USER posts

EXPOSE 8080 8081
CMD ["python", "-m", "app.main"]
