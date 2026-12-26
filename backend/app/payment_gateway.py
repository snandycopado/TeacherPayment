"""The only file that knows about the payment company.

Today it has only a TEST gateway: no real money moves.

To add a real company later:
  1. Write the same two steps for it (create an order, verify a payment).
  2. Add an "if" for its name in the two functions below.
  3. Add a webhook API, so that a payment is also confirmed when the student
     closes the browser before our site hears about the result.
The other files do not need to change.
"""

import secrets

from app import config


def create_order(amount):
    """Step 1: tell the payment company that a student wants to pay."""
    if config.PAYMENT_GATEWAY == "TEST":
        return "test_order_" + secrets.token_hex(8)

    raise RuntimeError("Unknown payment gateway: " + config.PAYMENT_GATEWAY)


def payment_is_verified(order_id, gateway_payment_id, signature):
    """Step 2: check that the payment really happened.

    A real company signs its answer with a secret key and we check that
    signature here. Never trust the browser alone.
    """
    if config.PAYMENT_GATEWAY == "TEST":
        # The test screen has a "success" and a "failure" button.
        return signature == "TEST_SUCCESS"

    raise RuntimeError("Unknown payment gateway: " + config.PAYMENT_GATEWAY)
