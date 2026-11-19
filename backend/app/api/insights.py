from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models import models
from ..services import insights

router = APIRouter(prefix="/insights", tags=["insights"])


def _check_engagement(engagement_id: int, db: Session):
    if not db.query(models.Engagement).filter(models.Engagement.id == engagement_id).first():
        raise HTTPException(status_code=404, detail="Engagement not found")


@router.get("/compliance/{engagement_id}")
def get_compliance(engagement_id: int, db: Session = Depends(get_db)):
    """Item category, ITC eligibility, e-way bill, duplicate/anomaly and TDS checks."""
    _check_engagement(engagement_id, db)
    return insights.compute_compliance(db, engagement_id)


@router.get("/trends/{engagement_id}")
def get_trends(engagement_id: int, db: Session = Depends(get_db)):
    """Month-wise purchase and sales trends with GST amounts."""
    _check_engagement(engagement_id, db)
    return insights.compute_trends(db, engagement_id)
