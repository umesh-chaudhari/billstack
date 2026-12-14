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

import * as controller from "./audit.controller.js";

const router = Router();

router.use(
    asyncHandler(authenticate)
);

router.use(
    asyncHandler(tenantContext)
);

router.get(
    "/",

    authorizeRoles(
        "OWNER",
        "ADMIN"
    ),

    asyncHandler(controller.list)
);

export default router;