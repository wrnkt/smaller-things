import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models.user import User
from ..auth import get_current_user
from ..config import settings

router = APIRouter(prefix="/payments", tags=["payments"])

stripe.api_key = settings.STRIPE_SECRET_KEY

PLAN_PRICE_IDS = {
    "spark": settings.STRIPE_PRICE_SPARK,
    "flow":  settings.STRIPE_PRICE_FLOW,
    "deep":  settings.STRIPE_PRICE_DEEP,
}


class CheckoutRequest(BaseModel):
    plan: str   # spark | flow | deep


@router.post("/checkout")
def create_checkout(
    req: CheckoutRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    price_id = PLAN_PRICE_IDS.get(req.plan)
    if not price_id:
        raise HTTPException(400, "Invalid plan")

    # Create or retrieve Stripe customer
    if not current_user.stripe_customer_id:
        customer = stripe.Customer.create(email=current_user.email, metadata={"user_id": current_user.id})
        current_user.stripe_customer_id = customer.id
        db.commit()

    session = stripe.checkout.Session.create(
        customer=current_user.stripe_customer_id,
        payment_method_types=["card"],
        line_items=[{"price": price_id, "quantity": 1}],
        mode="subscription",
        success_url=f"{settings.FRONTEND_URL}/upgrade?success=true&plan={req.plan}",
        cancel_url=f"{settings.FRONTEND_URL}/upgrade?cancelled=true",
        metadata={"user_id": current_user.id, "plan": req.plan},
    )
    return {"url": session.url}


@router.post("/webhook")
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    payload = await request.body()
    sig = request.headers.get("stripe-signature")
    try:
        event = stripe.Webhook.construct_event(payload, sig, settings.STRIPE_WEBHOOK_SECRET)
    except Exception:
        raise HTTPException(400, "Invalid webhook signature")

    if event["type"] == "checkout.session.completed":
        session = event["data"]["object"]
        user_id = int(session["metadata"]["user_id"])
        plan = session["metadata"]["plan"]
        sub_id = session.get("subscription")
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.plan = plan
            user.stripe_subscription_id = sub_id
            db.commit()

    elif event["type"] == "customer.subscription.deleted":
        sub = event["data"]["object"]
        user = db.query(User).filter(User.stripe_subscription_id == sub["id"]).first()
        if user:
            user.plan = "free"
            user.stripe_subscription_id = None
            db.commit()

    return {"ok": True}
