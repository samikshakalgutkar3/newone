from datetime import datetime
import json


def analyze_access(record):
    score = 0
    reasons = []

    hour = record.access_time.hour

    # Unusual access hours
    if hour < 6 or hour >= 22:
        score += 25
        reasons.append("Access during unusual hours")

    # Bulk download behavior
    if record.access_type == "Download":
        score += 20
        reasons.append("Medical record download")

    # Long access session
    if record.access_duration > 180:
        score += 15
        reasons.append("Unusually long access duration")

    # Access outside expected department context
    sensitive_departments = [
        "Cardiology",
        "Neurology",
        "Emergency"
    ]

    if (
        record.user_role == "Staff"
        and record.department not in sensitive_departments
    ):
        score += 15
        reasons.append("Access outside typical clinical role context")

    score = min(score, 100)

    if score >= 60:
        risk_level = "High"
    elif score >= 30:
        risk_level = "Medium"
    else:
        risk_level = "Low"

    return {
        "risk_score": score,
        "risk_level": risk_level,
        "is_anomalous": score >= 30,
        "detection_reasons": json.dumps(reasons)
    }