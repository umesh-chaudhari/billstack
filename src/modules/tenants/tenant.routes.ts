import { Router } from "express";

import { listTenants } from "./tenant.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.get(
    "/",
    authenticate,
    asyncHandler(listTenants)
);

export default router;