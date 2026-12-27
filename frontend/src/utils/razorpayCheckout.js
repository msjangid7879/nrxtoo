let razorpayScriptPromise = null;

/**
 * Lazily injects Razorpay Checkout v1 script once in the browser.
 */
export const loadRazorpayScript = () => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-nrxtoo-razorpay="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Unable to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.nrxtooRazorpay = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Failed to load Razorpay Checkout. Check network connection.'));
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

/**
 * Opens Razorpay Checkout modal and resolves with signature verification payload.
 */
export const launchRazorpayCheckout = async ({
  keyId,
  orderId = '',
  subscriptionId = '',
  amountPaise = 0,
  currency = 'INR',
  name = 'NRXTOO Jewellery & Stones Suite',
  description = 'Subscription / Order Payment',
  prefill = {},
  notes = {},
  themeColor = '#b45309',
}) => {
  if (!keyId) {
    throw new Error('Razorpay Key ID is missing.');
  }
  await loadRazorpayScript();

  return new Promise((resolve, reject) => {
    let settled = false;
    const options = {
      key: keyId,
      currency,
      name,
      description,
      prefill: {
        name: prefill.name || '',
        email: prefill.email || '',
        contact: prefill.contact || '',
      },
      notes,
      theme: {
        color: themeColor,
      },
      handler: (response) => {
        if (settled) return;
        settled = true;
        resolve({
          razorpay_payment_id: response?.razorpay_payment_id || '',
          razorpay_order_id: response?.razorpay_order_id || orderId || '',
          razorpay_subscription_id: response?.razorpay_subscription_id || subscriptionId || '',
          razorpay_signature: response?.razorpay_signature || '',
        });
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(new Error('Payment cancelled by user.'));
        },
      },
    };

    if (subscriptionId) {
      options.subscription_id = subscriptionId;
    } else {
      options.order_id = orderId;
      options.amount = Number(amountPaise || 0);
    }

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (resp) => {
      if (settled) return;
      settled = true;
      reject(new Error(resp?.error?.description || 'Razorpay payment failed.'));
    });
    rzp.open();
  });
};
