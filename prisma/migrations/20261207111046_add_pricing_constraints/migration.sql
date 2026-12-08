ALTER TABLE "PlanPrice"
    ADD CONSTRAINT "plan_price_positive_amount"
        CHECK ("amount" > 0);

ALTER TABLE "PlanPrice"
    ADD CONSTRAINT "plan_price_positive_version"
        CHECK ("version" > 0);

ALTER TABLE "PlanPrice"
    ADD CONSTRAINT "plan_price_supported_currency"
        CHECK ("currency" = 'INR');

ALTER TABLE "Plan"
    ADD CONSTRAINT "plan_positive_price_version"
        CHECK ("priceVersion" > 0);