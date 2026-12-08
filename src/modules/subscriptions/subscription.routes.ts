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

import * as controller from "./subscription.controller.js";

const router = Router();

const canRead = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER",
    "VIEWER"
);

const canManage = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER"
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

router.post(
    "/:id/cancel",
    canManage,
    asyncHandler(controller.cancel)
);

router.post(
    "/:id/undo-cancellation",
    canManage,
    asyncHandler(controller.undoCancel)
);

export default router;