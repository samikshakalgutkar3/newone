import random
from datetime import datetime, timedelta, timezone

from database import Base, engine, SessionLocal
from models import AccessRecord

Base.metadata.create_all(bind=engine)

db = SessionLocal()

users = [
    ("DR001", "Doctor", "Cardiology"),
    ("DR002", "Doctor", "Neurology"),
    ("DR003", "Doctor", "General Medicine"),
    ("NR001", "Nurse", "Emergency"),
    ("NR002", "Nurse", "Cardiology"),
    ("AD001", "Admin", "IT"),
    ("ST001", "Staff", "Laboratory"),
]

access_types = ["View", "Update", "Download"]

try:
    if db.query(AccessRecord).count() == 0:

        for i in range(120):
            user_id, role, department = random.choice(users)

            record = AccessRecord(
                user_id=user_id,
                user_role=role,
                department=department,
                patient_id=f"PAT-{random.randint(1000, 9999)}",
                access_type=random.choice(access_types),
                access_time=datetime.now(timezone.utc)
                - timedelta(minutes=random.randint(0, 10080)),
                ip_address=f"192.168.1.{random.randint(2, 254)}",
                session_id=f"SESSION-{random.randint(10000, 99999)}",
                access_duration=round(random.uniform(1, 300), 2),
                is_anomalous=False,
                risk_score=0.0,
                risk_level="Normal",
                detection_reasons=None
            )

            db.add(record)

        db.commit()
        print("120 synthetic access records created!")

    else:
        print("Records already exist. No new data added.")

finally:
    db.close()