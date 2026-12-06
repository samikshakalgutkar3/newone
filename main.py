
from fastapi import (
    FastAPI,
    HTTPException,
    Depends
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from datetime import datetime, timezone
from pydantic import BaseModel
import jwt

from database import engine, Base, SessionLocal
import models
from detector import analyze_access
from auth import verify_admin, create_access_token, SECRET_KEY

from apscheduler.schedulers.background import BackgroundScheduler
from reminder import check_pending_alerts


Base.metadata.create_all(bind=engine)

app = FastAPI(title="SENTRY EMR Anomaly Detector")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# JWT AUTHENTICATION

security = HTTPBearer(auto_error=False)


def require_admin(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please log in."
        )

    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=["HS256"]
        )

        admin_email = payload.get("sub")

        if not admin_email:
            raise HTTPException(
                status_code=401,
                detail="Invalid authentication token."
            )

        return admin_email

    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token. Please log in again."
        )


class InvestigationNote(BaseModel):
    note: str


class LoginRequest(BaseModel):
    email: str
    password: str


# PUBLIC ROUTES

@app.get("/")
def root():
    return {
        "message": "SENTRY EMR Anomaly Detector is running"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/login")
def login(data: LoginRequest):

    if not verify_admin(data.email, data.password):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    token = create_access_token(data.email)

    return {
        "message": "Login successful",
        "access_token": token,
        "token_type": "bearer"
    }


# PROTECTED DASHBOARD ROUTES

@app.get("/access-records", dependencies=[Depends(require_admin)])
def get_access_records():
    db = SessionLocal()

    try:
        return db.query(models.AccessRecord).all()
    finally:
        db.close()


@app.post("/run-detection", dependencies=[Depends(require_admin)])
def run_detection():
    db = SessionLocal()

    try:
        records = db.query(models.AccessRecord).all()
        alerts_created = 0

        for record in records:
            result = analyze_access(record)

            record.risk_score = result["risk_score"]
            record.risk_level = result["risk_level"]
            record.is_anomalous = result["is_anomalous"]
            record.detection_reasons = result["detection_reasons"]

            if result["is_anomalous"]:
                alert = models.SecurityAlert(
                    access_record_id=record.id,
                    user_id=record.user_id,
                    department=record.department,
                    alert_type=result["risk_level"],
                    description=result["detection_reasons"],
                    risk_score=result["risk_score"],
                    severity=result["risk_level"],
                    status="Pending",
                )

                db.add(alert)
                alerts_created += 1

        history = models.DetectionHistory(
            records_analyzed=len(records),
            alerts_created=alerts_created,
            detection_status="Completed",
            summary="Detection completed successfully."
        )

        db.add(history)
        db.commit()
        db.refresh(history)

        return {
            "message": "Detection completed",
            "records_analyzed": len(records),
            "alerts_created": alerts_created,
            "history_id": history.id
        }

    except Exception as error:
        db.rollback()

        failed_history = models.DetectionHistory(
            records_analyzed=0,
            alerts_created=0,
            detection_status="Failed",
            summary=str(error)
        )

        db.add(failed_history)
        db.commit()

        raise HTTPException(
            status_code=500,
            detail="Detection failed. Check the backend terminal."
        )

    finally:
        db.close()


@app.get("/detection-history", dependencies=[Depends(require_admin)])
def get_detection_history():
    db = SessionLocal()

    try:
        return (
            db.query(models.DetectionHistory)
            .order_by(
                models.DetectionHistory.detection_time.desc()
            )
            .all()
        )
    finally:
        db.close()


@app.get("/alerts", dependencies=[Depends(require_admin)])
def get_alerts():
    db = SessionLocal()

    try:
        return (
            db.query(models.SecurityAlert)
            .order_by(models.SecurityAlert.created_at.desc())
            .all()
        )
    finally:
        db.close()


@app.get(
    "/alerts/{alert_id}/timeline",
    dependencies=[Depends(require_admin)]
)
def get_alert_timeline(alert_id: int):
    db = SessionLocal()

    try:
        alert = db.query(models.SecurityAlert).filter(
            models.SecurityAlert.id == alert_id
        ).first()

        if not alert:
            raise HTTPException(
                status_code=404,
                detail="Alert not found"
            )

        timeline = [
            {
                "event": "Alert Created",
                "timestamp": alert.created_at
            }
        ]

        if alert.acknowledged_at:
            timeline.append({
                "event": "Alert Acknowledged",
                "timestamp": alert.acknowledged_at
            })

        if alert.reminder_count:
            timeline.append({
                "event": "Reminder Checks Recorded",
                "timestamp": alert.last_reminder_at,
                "reminder_count": alert.reminder_count
            })

        if alert.resolved_at:
            timeline.append({
                "event": "Alert Resolved",
                "timestamp": alert.resolved_at
            })

        timeline.sort(
            key=lambda item: item["timestamp"] or datetime.min.replace(
                tzinfo=timezone.utc
            )
        )

        return {
            "alert_id": alert.id,
            "status": alert.status,
            "timeline": timeline
        }

    finally:
        db.close()


@app.post(
    "/alerts/{alert_id}/acknowledge",
    dependencies=[Depends(require_admin)]
)
def acknowledge_alert(alert_id: int):
    db = SessionLocal()

    try:
        alert = db.query(models.SecurityAlert).filter(
            models.SecurityAlert.id == alert_id
        ).first()

        if not alert:
            raise HTTPException(
                status_code=404,
                detail="Alert not found"
            )

        if alert.status == "Pending":
            alert.status = "Acknowledged"
            alert.acknowledged_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(alert)

        return {
            "message": "Alert acknowledged",
            "alert_id": alert.id,
            "status": alert.status
        }

    finally:
        db.close()


@app.post(
    "/alerts/{alert_id}/notes",
    dependencies=[Depends(require_admin)]
)
def save_investigation_notes(
    alert_id: int,
    data: InvestigationNote
):
    db = SessionLocal()

    try:
        alert = db.query(models.SecurityAlert).filter(
            models.SecurityAlert.id == alert_id
        ).first()

        if not alert:
            raise HTTPException(
                status_code=404,
                detail="Alert not found"
            )

        alert.investigation_notes = data.note

        db.commit()
        db.refresh(alert)

        return {
            "message": "Investigation notes saved",
            "alert_id": alert.id,
            "notes": alert.investigation_notes
        }

    finally:
        db.close()


@app.post(
    "/alerts/{alert_id}/resolve",
    dependencies=[Depends(require_admin)]
)
def resolve_alert(alert_id: int, data: InvestigationNote):
    db = SessionLocal()

    try:
        alert = db.query(models.SecurityAlert).filter(
            models.SecurityAlert.id == alert_id
        ).first()

        if not alert:
            raise HTTPException(
                status_code=404,
                detail="Alert not found"
            )

        alert.status = "Resolved"
        alert.resolved_at = datetime.now(timezone.utc)
        alert.investigation_notes = data.note

        if alert.acknowledged_at is None:
            alert.acknowledged_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(alert)

        return {
            "message": "Alert resolved",
            "alert_id": alert.id,
            "status": alert.status
        }

    finally:
        db.close()


@app.post(
    "/test-reminders",
    dependencies=[Depends(require_admin)]
)
def test_reminders():
    return check_pending_alerts()


@app.get(
    "/reminder-stats",
    dependencies=[Depends(require_admin)]
)
def reminder_stats():
    db = SessionLocal()

    try:
        alerts = db.query(models.SecurityAlert).all()

        return {
            "total_reminders_recorded": sum(
                alert.reminder_count or 0 for alert in alerts
            ),
            "pending_alerts": sum(
                1 for alert in alerts if alert.status == "Pending"
            ),
            "acknowledged_alerts": sum(
                1 for alert in alerts if alert.status == "Acknowledged"
            ),
            "resolved_alerts": sum(
                1 for alert in alerts if alert.status == "Resolved"
            )
        }

    finally:
        db.close()


# AUTOMATIC PENDING-ALERT REMINDER SCHEDULER

scheduler = BackgroundScheduler()

scheduler.add_job(
    check_pending_alerts,
    "interval",
    minutes=5,
    id="pending_alert_reminder_check",
    replace_existing=True,
)

scheduler.start()
