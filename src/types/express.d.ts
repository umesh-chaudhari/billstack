export {};

declare global {
    namespace Express {
        interface Request {
            auth?: {
                userId: string;
            };

            tenant?: {
                id: string;
                name: string;
                slug: string;
                role: "OWNER" | "ADMIN" | "BILLING_MANAGER" | "VIEWER";
            };
        }
    }
}