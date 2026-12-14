import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import {AppError} from "../../utils/AppError";
import type {
    LoginInput,
    RegisterInput,
} from "./auth.validation.js";

const SALT_ROUNDS = 12;

const createAccessToken = (userId: string): string => {
    return jwt.sign({}, env.JWT_ACCESS_SECRET, {
        algorithm: "HS256",
        subject: userId,
        expiresIn: 15 * 60,
        issuer: "billstack-api",
        audience: "billstack-client",
    });
};

const createSlug = (organizationName: string): string => {
    const baseSlug = organizationName
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50);

    const uniqueSuffix = randomUUID().slice(0, 8);

    return `${baseSlug || "organization"}-${uniqueSuffix}`;
};

const isUniqueConstraintError = (
    error: unknown
): boolean => {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
    );
};

export const registerUser = async (
    input: RegisterInput
) => {
    if (Buffer.byteLength(input.password, "utf8") > 72) {
        throw new AppError(
            "Password must not exceed 72 UTF-8 bytes",
            400
        );
    }

    const existingUser = await prisma.user.findUnique({
        where: {
            email: input.email,
        },
        select: {
            id: true,
        },
    });

    if (existingUser) {
        throw new AppError(
            "An account with this email already exists",
            409
        );
    }

    const passwordHash = await bcrypt.hash(
        input.password,
        SALT_ROUNDS
    );

    try {
        const result = await prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: {
                    name: input.name,
                    email: input.email,
                    passwordHash,
                },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    createdAt: true,
                },
            });

            const tenant = await tx.tenant.create({
                data: {
                    name: input.organizationName,
                    slug: createSlug(input.organizationName),
                    status: "ACTIVE",
                },
                select: {
                    id: true,
                    name: true,
                    slug: true,
                    status: true,
                    createdAt: true,
                },
            });

            const membership = await tx.membership.create({
                data: {
                    userId: user.id,
                    tenantId: tenant.id,
                    role: "OWNER",
                },
                select: {
                    id: true,
                    role: true,
                },
            });

            return {
                user,
                tenant,
                membership,
            };
        });

        const accessToken = createAccessToken(result.user.id);

        return {
            user: result.user,
            tenant: result.tenant,
            membership: result.membership,
            accessToken,
            tokenType: "Bearer",
            expiresIn: 900,
        };
    } catch (error) {
        if (isUniqueConstraintError(error)) {
            throw new AppError(
                "An account with this email already exists",
                409
            );
        }

        throw error;
    }
};

export const loginUser = async (
    input: LoginInput
) => {
    const user = await prisma.user.findUnique({
        where: {
            email: input.email,
        },
        select: {
            id: true,
            name: true,
            email: true,
            passwordHash: true,
        },
    });

    if (!user) {
        throw new AppError(
            "Invalid email or password",
            401
        );
    }

    const passwordMatches = await bcrypt.compare(
        input.password,
        user.passwordHash
    );

    if (!passwordMatches) {
        throw new AppError(
            "Invalid email or password",
            401
        );
    }

    const memberships = await prisma.membership.findMany({
        where: {
            userId: user.id,
            tenant: {
                status: "ACTIVE",
            },
        },
        select: {
            id: true,
            role: true,
            tenant: {
                select: {
                    id: true,
                    name: true,
                    slug: true,
                    status: true,
                },
            },
        },
    });

    const accessToken = createAccessToken(user.id);

    return {
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
        },
        memberships,
        accessToken,
        tokenType: "Bearer",
        expiresIn: 900,
    };
};

export const getCurrentUser = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },
        select: {
            id: true,
            name: true,
            email: true,
            createdAt: true,
            memberships: {
                where: {
                    tenant: {
                        status: "ACTIVE",
                    },
                },
                select: {
                    id: true,
                    role: true,
                    tenant: {
                        select: {
                            id: true,
                            name: true,
                            slug: true,
                            status: true,
                        },
                    },
                },
            },
        },
    });

    if (!user) {
        throw new AppError("User not found", 404);
    }

    return user;
};