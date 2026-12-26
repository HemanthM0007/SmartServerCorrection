export interface User {
  id: number;
  full_name: string;
  email: string;
  role: "admin" | "operator" | "viewer";
  is_active: boolean;
  job_title?: string;
  created_at: string;
}

export interface Server {
  id: number;
  server_code: string;
  hostname: string;
  ip_address: string;
  os_name: string;
  environment: "development" | "staging" | "production";
  region: string;
  role: string;
  cpu_cores: number;
  memory_gb: number;
  disk_gb: number;
  cpu_usage: number;
  ram_usage: number;
  disk_usage: number;
  network_in_mbps: number;
  network_out_mbps: number;
  uptime_seconds: number;
  status: "healthy" | "warning" | "critical" | "offline";
  prometheus_instance?: string;
  is_demo: boolean;
  last_health_check: string;
  created_at: string;
}

export interface Incident {
  id: number;
  incident_code: string;
  server_id?: number;
  server_name: string;
  target_resource?: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low";
  status: "detected" | "investigating" | "recovery_initiated" | "resolved" | "closed";
  description: string;
  root_cause?: string;
  recovery_action?: string;
  recovery_status: string;
  environment: string;
  is_demo: boolean;
  detected_at: string;
  acknowledged_at?: string;
  acknowledged_by?: string;
  resolved_at?: string;
  resolution_seconds?: number;
}

export interface AutomationPlaybook {
  id: number;
  slug: string;
  name: string;
  description: string;
  playbook_file: string;
  category: string;
  risk_level: "low" | "medium" | "high";
  requires_confirmation: boolean;
  allowed_environments: string[];
  last_executed_at?: string;
  last_status?: string;
  last_duration_seconds?: number;
  is_enabled: boolean;
}

export interface AutomationExecution {
  id: number;
  execution_code: string;
  playbook_id: number;
  playbook_name: string;
  target_server: string;
  triggered_by: string;
  trigger_source: string;
  execution_mode: "live" | "simulated";
  status: string;
  duration_seconds?: number;
  logs: string;
  started_at: string;
  completed_at?: string;
}

export interface RecoveryPolicy {
  id: number;
  policy_key: string;
  name: string;
  trigger_category: string;
  severity_threshold: string;
  action_type: string;
  action_target: string;
  auto_execute: boolean;
  max_retries: number;
  cooldown_seconds: number;
  is_enabled: boolean;
  last_triggered_at?: string;
}

export interface RecoveryHistoryItem {
  id: number;
  recovery_code: string;
  incident_id?: number;
  server_name: string;
  trigger_source: string;
  policy_name: string;
  mechanism: string;
  action_taken: string;
  retry_attempt: number;
  status: string;
  verification_result?: string;
  logs: string;
  is_demo: boolean;
  started_at: string;
  completed_at?: string;
  duration_seconds?: number;
}

export interface DeploymentItem {
  id: number;
  pipeline_name: string;
  build_number: number;
  branch: string;
  commit_sha?: string;
  triggered_by: string;
  build_status: string;
  deployment_status: string;
  environment: string;
  duration_seconds: number;
  logs: string;
  is_demo: boolean;
  executed_at: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical" | "success";
  category: string;
  is_read: boolean;
  is_demo: boolean;
  created_at: string;
}

export interface MonitoringThreshold {
  id: number;
  metric_name: "cpu" | "memory" | "disk" | "network";
  warning_threshold: number;
  critical_threshold: number;
  unit: string;
  updated_by?: string;
  updated_at: string;
}

export interface SystemLogItem {
  id: number;
  source: string;
  server_name: string;
  component: string;
  severity: string;
  message: string;
  metadata_json: Record<string, unknown>;
  is_demo: boolean;
  timestamp: string;
}

export interface AuditLogItem {
  id: number;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  details: string;
  status: string;
  created_at: string;
}
