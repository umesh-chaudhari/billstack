import { Router } from "express";

import {
    authenticate,
} from "../../middleware/authenticate.js";

import {
    tenantContext,
} from "../../middleware/tenantContext.js";

import {
    authorizeRoles,
} from "../../middleware/authorize.js";

import {
    asyncHandler,
} from "../../utils/asyncHandler.js";

import * as controller from "./plan.controller.js";

const router = Router();

const canRead = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER",
    "VIEWER"
);

const canManage = authorizeRoles(
    "OWNER",
    "ADMIN"
);

router.use(asyncHandler(authenticate));
router.use(asyncHandler(tenantContext));

router.post(
    "/",
    canManage,
    asyncHandler(controller.create)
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

router.patch(
    "/:id",
    canManage,
    asyncHandler(controller.update)
);

router.post(
    "/:id/prices",
    canManage,
    asyncHandler(controller.createPrice)
);

router.get(
    "/:id/prices",
    canRead,
    asyncHandler(controller.listPrices)
);

router.patch(
    "/:id/activate",
    canManage,
    asyncHandler(controller.activate)
);

router.patch(
    "/:id/deactivate",
    canManage,
    asyncHandler(controller.deactivate)
);

export default router;