from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session

from database import SessionLocal
import models


REMINDER_INTERVAL_HOURS = 1


def check_pending_alerts():
    db: Session = SessionLocal()

    try:
        now = datetime.now(timezone.utc)

        alerts = db.query(models.SecurityAlert).filter(
            models.SecurityAlert.status == "Pending"
        ).all()

        reminders_sent = 0

        for alert in alerts:
            last_reminder = alert.last_reminder_at

            if last_reminder is None:
                last_reminder = alert.created_at

            if last_reminder.tzinfo is None:
                last_reminder = last_reminder.replace(
                    tzinfo=timezone.utc
                )

            if now - last_reminder >= timedelta(
                hours=REMINDER_INTERVAL_HOURS
            ):
                alert.reminder_count += 1
                alert.last_reminder_at = now
                reminders_sent += 1

        db.commit()

        return {
            "checked_alerts": len(alerts),
            "reminders_updated": reminders_sent
        }

    finally:
        db.close()