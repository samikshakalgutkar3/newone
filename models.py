
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    Float,
    Text
)
from datetime import datetime, timezone

from database import Base


def utc_now():
    return datetime.now(timezone.utc)


class AccessRecord(Base):
    __tablename__ = "access_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String, index=True, nullable=False)
    user_role = Column(String, nullable=False)
    department = Column(String, nullable=False)
    patient_id = Column(String, nullable=False)
    access_type = Column(String, nullable=False)
    access_time = Column(DateTime, default=utc_now, nullable=False)
    ip_address = Column(String, nullable=False)
    session_id = Column(String, nullable=False)
    access_duration = Column(Float, default=0.0)
    is_anomalous = Column(Boolean, default=False)
    risk_score = Column(Float, default=0.0)
    risk_level = Column(String, default="Normal")
    detection_reasons = Column(Text, nullable=True)


class SecurityAlert(Base):
    __tablename__ = "security_alerts"

    id = Column(Integer, primary_key=True, index=True)
    access_record_id = Column(Integer, nullable=True)
    user_id = Column(String, nullable=False)
    department = Column(String, nullable=False)
    alert_type = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    risk_score = Column(Float, default=0.0)
    severity = Column(String, default="Medium")
    status = Column(String, default="Pending")
    created_at = Column(DateTime, default=utc_now, nullable=False)
    acknowledged_at = Column(DateTime, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    reminder_count = Column(Integer, default=0)
    last_reminder_at = Column(DateTime, nullable=True)
    investigation_notes = Column(Text, nullable=True)


class DetectionHistory(Base):
    __tablename__ = "detection_history"

    id = Column(Integer, primary_key=True, index=True)
    detection_time = Column(DateTime, default=utc_now, nullable=False)
    records_analyzed = Column(Integer, default=0)
    alerts_created = Column(Integer, default=0)
    detection_status = Column(String, default="Completed")
    summary = Column(Text, nullable=True)
