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

import * as controller from "./invoice.controller.js";

const router = Router();

const canRead = authorizeRoles(
    "OWNER",
    "ADMIN",
    "BILLING_MANAGER",
    "VIEWER"
);

router.use(asyncHandler(authenticate));
router.use(asyncHandler(tenantContext));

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