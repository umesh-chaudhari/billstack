import { Router } from "express";

import {
    login,
    me,
    register,
} from "./auth.controller.js";

import { authenticate } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

import {
    authRateLimiter,
} from "../../middleware/rateLimiter.js";

const router = Router();

router.post(
    "/register",

    authRateLimiter,

    asyncHandler(register)
);

router.post(
    "/login",

    authRateLimiter,

    asyncHandler(login)
);
router.get(
    "/me",
    authenticate,
    asyncHandler(me)
);

export default router;