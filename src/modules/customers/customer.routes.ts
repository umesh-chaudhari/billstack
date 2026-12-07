import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorizeRoles } from "../../middleware/authorize.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

import * as controller from "./customer.controller.js";

const router = Router();

router.use(asyncHandler(authenticate));
router.use(asyncHandler(tenantContext));

router.post(
    "/",
    authorizeRoles("OWNER", "ADMIN", "BILLING_MANAGER"),
    asyncHandler(controller.create)
);

router.get(
    "/",
    authorizeRoles("OWNER", "ADMIN", "BILLING_MANAGER", "VIEWER"),
    asyncHandler(controller.list)
);

router.get(
    "/:id",
    authorizeRoles("OWNER", "ADMIN", "BILLING_MANAGER", "VIEWER"),
    asyncHandler(controller.getById)
);

router.patch(
    "/:id",
    authorizeRoles("OWNER", "ADMIN", "BILLING_MANAGER"),
    asyncHandler(controller.update)
);

router.delete(
    "/:id",
    authorizeRoles("OWNER", "ADMIN"),
    asyncHandler(controller.remove)
);

router.patch(
    "/:id/restore",
    authorizeRoles("OWNER", "ADMIN"),
    asyncHandler(controller.restore)
);

export default router;