import { Router } from "express";

import {
    authenticate,
} from "../../middleware/authenticate.js";


import {
    paymentRateLimiter,
} from "../../middleware/rateLimiter.js";

import {
    tenantContext,
} from "../../middleware/tenantContext.js";

import {
    authorizeRoles,
} from "../../middleware/authorize.js";

import {
    asyncHandler,
} from "../../utils/asyncHandler.js";

import * as controller from "./payment.controller.js";

const router = Router();

const canManage = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER"
);

const canRead = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER",
    "VIEWER"
);

router.use(asyncHandler(authenticate));
router.use(asyncHandler(tenantContext));

router.post(
    "/orders",
    canManage,
    paymentRateLimiter,
    asyncHandler(controller.createOrder)
);

router.post(
    "/verify",
    canManage,
    paymentRateLimiter,
    asyncHandler(controller.verify)
);

router.get(
    "/",
    canRead,
    asyncHandler(controller.list)
);

router.get(
    "/:id",
    canRead,
    asyncHandler(controller.getById)
);

export default router;