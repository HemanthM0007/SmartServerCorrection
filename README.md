# AUTOHEAL — Predict. Detect. Recover.

**AutoHeal** is a full-stack intelligent self-healing server management and DevOps automation platform. It monitors host and container infrastructure, detects abnormal operating conditions, triggers rule-based recovery policies via **Ansible**, **Docker**, and **Kubernetes**, and verifies post-recovery service health.

---

## Architecture

```
+-----------------------+       +-------------------------+       +-------------------------+
|  Node Exporter (9100) | ----> |                         | ----> | Alertmanager (9093)     |
|  cAdvisor (8080)      | ----> |  Prometheus (9090)      |       | POST /api/webhooks/...  |
+-----------------------+       +-------------------------+       +------------+------------+
                                            |                                  |
                                            v                                  v
                                +-------------------------+       +-------------------------+
                                |  Grafana (3001)         |       | AutoHeal FastAPI (8000) |
                                |  Provisioned Dashboards |       |  - Anomaly Engine       |
                                +-------------------------+       |  - Self-Healing Engine  |
                                                                  |  - Ansible Runner       |
+-----------------------+       +-------------------------+       |  - Docker / K8s API     |
|  React + Vite UI      | <===> |  WebSocket + REST API   | <===> |  - Jenkins Client       |
|  Dark Glassmorphism   |       |  JWT Auth & RBAC        |       +------------+------------+
+-----------------------+       +-------------------------+                    |
                                                                               v
                                                                  +-------------------------+
                                                                  | PostgreSQL + Redis      |
                                                                  +-------------------------+
```

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts, Lucide React, Axios, React Router, React Toastify
- **Backend:** Python, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy, WebSockets, PyJWT, Bcrypt, scikit-learn (IsolationForest)
- **Database:** PostgreSQL 16 (with local SQLite option for standalone local dev/testing), Redis 7
- **Observability:** Prometheus, Node Exporter, cAdvisor, Alertmanager, Grafana
- **Automation & Orchestration:** Ansible Playbooks, Docker Engine SDK, Kubernetes API Client, Jenkins REST API

---

## Local Development Installation

### 1. Backend Setup

```bash
cd autoheal/backend
python -m venv .venv
# Windows:
.\.venv\Scripts\activate
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Swagger API documentation is available at `http://localhost:8000/docs`.

### 2. Frontend Setup

```bash
cd autoheal/frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Register your first account on `/register` (the first registered user is automatically provisioned with `admin` role).

---

## Environment Variables

Copy `.env.example` to `.env` and adjust values for your environment:

| Variable | Description | Default |
|---|---|---|
| `SECRET_KEY` | JWT signing key (use 64+ random chars in prod) | dev fallback |
| `DATABASE_URL` | PostgreSQL SQLAlchemy connection URL | `sqlite:///./autoheal_local.db` |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379/0` |
| `PROMETHEUS_URL` | Prometheus server URL | `http://localhost:9090` |
| `ALERTMANAGER_URL` | Alertmanager URL | `http://localhost:9093` |
| `GRAFANA_URL` | Public Grafana URL for dashboard links/embeds | `http://localhost:3001` |
| `MONITORING_MODE` | `live` or `demo` | `demo` |
| `ANSIBLE_ALLOW_LIVE_EXECUTION` | Enable live `ansible-playbook` execution (`true`/`false`) | `false` |
| `JENKINS_URL` / `JENKINS_USER` / `JENKINS_API_TOKEN` | Jenkins CI/CD connection | - |

---

## Full Stack Setup with Docker Compose

Run the complete stack (PostgreSQL, Redis, FastAPI Backend, React Frontend, Prometheus, Alertmanager, Grafana, Node Exporter, cAdvisor):

```bash
cd autoheal
cp .env.example .env
docker compose up --build -d
```

Service URLs:
- **AutoHeal Dashboard:** `http://localhost:3000`
- **Backend API & Swagger:** `http://localhost:8000/docs`
- **Prometheus:** `http://localhost:9090`
- **Alertmanager:** `http://localhost:9093`
- **Grafana:** `http://localhost:3001`

---

## DevOps Integrations Setup

### Prometheus & Alertmanager
- Configuration: `infrastructure/prometheus/prometheus.yml` and `infrastructure/prometheus/alert_rules.yml`.
- Alertmanager (`infrastructure/alertmanager/alertmanager.yml`) sends firing and resolved webhooks to `POST /api/webhooks/prometheus`.

### Grafana
- Datasource provisioning (`infrastructure/grafana/provisioning/datasources/prometheus.yml`) connects Grafana to Prometheus automatically.
- Dashboards (`infrastructure/grafana/dashboards/server_health.json`) are provisioned and linked on the **Infrastructure -> Grafana Observability** tab.

### Ansible Automation
- Predefined playbooks live in `infrastructure/ansible/playbooks/` and inventory in `infrastructure/ansible/inventory/hosts.ini`.
- AutoHeal enforces a strict whitelist: arbitrary user shell commands are never executed. Playbooks require target membership in inventory and confirmation for disruptive operations.

### Kubernetes
- Production manifests are in `infrastructure/kubernetes/deployment.yaml`.
- AutoHeal connects via in-cluster config or `KUBECONFIG` to inspect nodes, pods, deployments, and services, and perform authorized rollout restarts or scaling.

### Jenkins Integration
- Pipeline definition is in `Jenkinsfile`.
- Configure `JENKINS_URL`, `JENKINS_USER`, and `JENKINS_API_TOKEN` in `.env` (never committed to git) to trigger live builds and pull logs from the **Deployment Pipelines** page.

---

## Demo Mode Instructions

When Prometheus, Docker, Kubernetes, or Jenkins are unavailable (such as standalone local evaluation), AutoHeal runs in **Demo Mode**:
1. All simulated metrics, incidents, and recovery events are explicitly tagged with a **Demo** badge (`is_demo=True`).
2. Click **"Simulate Infrastructure Failure"** on the Overview or Incidents page to inject a simulated CPU spike, memory saturation, container crash, or pod failure, watch the Self-Healing Engine create an incident, execute remediation, verify recovery, and log the full trace.
3. Demo mode never alters real production servers or falsely claims a live host was modified.

---

## Key REST API Endpoints

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/dashboard/overview`
- `GET/POST /api/servers`, `GET/PUT/DELETE /api/servers/{id}`, `GET /api/servers/{id}/details`
- `GET /api/monitoring/metrics`, `GET /api/monitoring/health`, `GET /api/monitoring/history`, `GET/PUT /api/monitoring/thresholds`
- `GET /api/insights/anomalies`, `POST /api/insights/analyze`
- `GET/POST /api/incidents`, `PUT /api/incidents/{id}`, `POST /api/incidents/{id}/acknowledge`, `POST /api/incidents/{id}/close`
- `GET /api/automation/playbooks`, `POST /api/automation/execute`, `GET /api/automation/history`
- `GET /api/recovery/history`, `POST /api/recovery/manual`, `POST /api/recovery/simulate-failure`, `GET/PUT /api/recovery/policies`
- `GET /api/deployments`, `POST /api/deployments/trigger`, `GET /api/deployments/{id}/logs`
- `GET /api/integrations/status`, `GET /api/integrations/docker/containers`, `GET /api/integrations/kubernetes/overview`
- `GET /api/logs`, `GET /api/audit-logs`, `GET /api/reports/summary`, `GET /api/reports/export`
- `POST /api/webhooks/prometheus`
