FROM python:3.12-slim

WORKDIR /app

COPY services/measurement-service/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY proto /app/proto
RUN mkdir -p /app/app/generated && \
    python -m grpc_tools.protoc -I/app/proto \
      --python_out=/app/app/generated \
      --grpc_python_out=/app/app/generated \
      /app/proto/posyandu.proto && \
    touch /app/app/generated/__init__.py && \
    sed -i 's/^import posyandu_pb2/from . import posyandu_pb2/' /app/app/generated/posyandu_pb2_grpc.py

COPY services/measurement-service/app /app/app

EXPOSE 3002 50052

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "3002"]
