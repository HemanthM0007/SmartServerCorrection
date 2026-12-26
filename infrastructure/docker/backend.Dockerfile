FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev ansible-core openssh-client curl \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend/app /app/app
COPY infrastructure/ansible /infrastructure/ansible

ENV PYTHONUNBUFFERED=1
ENV ANSIBLE_PLAYBOOKS_DIR=/infrastructure/ansible/playbooks
ENV ANSIBLE_INVENTORY_FILE=/infrastructure/ansible/inventory/hosts.ini

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
