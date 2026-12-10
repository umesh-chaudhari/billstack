const API_BASE = "http://localhost:3000/api/v1";

const payButton =
    document.getElementById("payButton");

const result =
    document.getElementById("result");

function display(value) {
    result.textContent =
        typeof value === "string"
            ? value
            : JSON.stringify(value, null, 2);
}

async function apiRequest(path, body, headers) {
    const response = await fetch(
        `${API_BASE}${path}`,
        {
            method: "POST",
            headers,
            body: JSON.stringify(body)
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.message || "Request failed"
        );
    }

    return data;
}

payButton.addEventListener("click", async () => {

    const token =
        document.getElementById("token").value.trim();

    const tenantId =
        document.getElementById("tenantId").value.trim();

    const invoiceId =
        document.getElementById("invoiceId").value.trim();

    if (!token || !tenantId || !invoiceId) {
        display("All fields are required.");
        return;
    }

    if (typeof Razorpay === "undefined") {
        display("Razorpay Checkout failed to load.");
        return;
    }

    const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "x-tenant-id": tenantId
    };

    payButton.disabled = true;

    try {
        display("Creating payment order...");

        const orderResponse = await apiRequest(
            "/payments/orders",
            { invoiceId },
            headers
        );

        const {
            paymentOrderId,
            checkout
        } = orderResponse.data;

        display("Opening Razorpay Checkout...");

        const options = {
            ...checkout,

            theme: {
                color: "#2563eb"
            },

            handler: async function (response) {
                try {
                    display("Verifying payment with BillStack...");

                    const verified = await apiRequest(
                        "/payments/verify",
                        {
                            paymentOrderId,

                            razorpay_order_id:
                            response.razorpay_order_id,

                            razorpay_payment_id:
                            response.razorpay_payment_id,

                            razorpay_signature:
                            response.razorpay_signature
                        },
                        headers
                    );

                    display(verified);

                } catch (error) {
                    display(
                        "Payment verification failed: " +
                        error.message +
                        "\nDo not assume the payment failed. " +
                        "Check Razorpay Dashboard."
                    );
                } finally {
                    payButton.disabled = false;
                }
            },

            modal: {
                ondismiss: function () {
                    payButton.disabled = false;

                    display(
                        "Checkout closed. Payment status " +
                        "may require verification."
                    );
                }
            }
        };

        const razorpay = new Razorpay(options);

        razorpay.on(
            "payment.failed",
            function (response) {
                display({
                    message: "Payment attempt failed",
                    code: response.error?.code,
                    description: response.error?.description
                });
            }
        );

        razorpay.open();

    } catch (error) {
        display(error.message);

        payButton.disabled = false;
    }
});