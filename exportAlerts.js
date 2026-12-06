export function exportAlertsToCSV(alerts) {
  if (!alerts || alerts.length === 0) {
    alert("No alerts available to export.");
    return;
  }

  const columns = [
    "ID",
    "User ID",
    "Department",
    "Alert Type",
    "Severity",
    "Risk Score",
    "Status",
    "Reminder Count",
    "Created At",
    "Description"
  ];

  const rows = alerts.map((alert) => [
    alert.id,
    alert.user_id,
    alert.department,
    alert.alert_type,
    alert.severity,
    alert.risk_score,
    alert.status,
    alert.reminder_count ?? 0,
    alert.created_at,
    alert.description
  ]);

  const escapeCSV = (value) => {
    const text = String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  };

  const csvContent = [
    columns.map(escapeCSV).join(","),
    ...rows.map((row) => row.map(escapeCSV).join(","))
  ].join("\n");

  const blob = new Blob([csvContent], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "SENTRY_security_alerts.csv";
  link.click();

  URL.revokeObjectURL(url);
}