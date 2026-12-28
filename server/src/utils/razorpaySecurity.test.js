const test = require("node:test");
const assert = require("node:assert/strict");
const { createCheckoutSignature, verifyCheckoutSignature, createWebhookSignature, verifyWebhookSignature, getRazorpayTestCredentials } = require("./razorpaySecurity");
test("creates and verifies Razorpay checkout HMAC signatures", () => {
 const input={orderId:"order_test_123",paymentId:"pay_test_456",keySecret:"test_secret"};
 const signature=createCheckoutSignature(input);
 assert.match(signature,/^[a-f0-9]{64}$/);
 assert.equal(verifyCheckoutSignature({...input,signature}),true);
 assert.equal(verifyCheckoutSignature({...input,paymentId:"pay_tampered",signature}),false);
 assert.equal(verifyCheckoutSignature({...input,signature:"not-a-signature"}),false);
 assert.equal(verifyCheckoutSignature({...input,signature:"a".repeat(64)}),false);
});
test("verifies webhook signatures against the exact raw request body",()=>{
 const rawBody=Buffer.from('{"event":"payment.captured","payload":{}}'),webhookSecret="webhook_test_secret";
 const signature=createWebhookSignature({rawBody,webhookSecret});
 assert.equal(verifyWebhookSignature({rawBody,signature,webhookSecret}),true);
 assert.equal(verifyWebhookSignature({rawBody:Buffer.from(rawBody.toString()+" "),signature,webhookSecret}),false);
 assert.equal(verifyWebhookSignature({rawBody,signature,webhookSecret:"wrong_secret"}),false);
});
test("only accepts Razorpay test keys in this integration stage",()=>{
 assert.equal(getRazorpayTestCredentials({RAZORPAY_MODE:"test"}),null);
 assert.deepEqual(getRazorpayTestCredentials({RAZORPAY_MODE:"test",RAZORPAY_KEY_ID:"rzp_test_abc123",RAZORPAY_KEY_SECRET:"secret"}),{keyId:"rzp_test_abc123",keySecret:"secret",mode:"test"});
 assert.throws(()=>getRazorpayTestCredentials({RAZORPAY_MODE:"live",RAZORPAY_KEY_ID:"rzp_live_abc123",RAZORPAY_KEY_SECRET:"secret"}),/Only Razorpay test mode/);
 assert.throws(()=>getRazorpayTestCredentials({RAZORPAY_MODE:"test",RAZORPAY_KEY_ID:"rzp_live_abc123",RAZORPAY_KEY_SECRET:"secret"}),/test Key ID/);
 assert.throws(()=>getRazorpayTestCredentials({RAZORPAY_MODE:"test",RAZORPAY_KEY_ID:"rzp_test_abc123"}),/test Key ID/);
});
test("requires complete checkout and webhook signature inputs",()=>{
 assert.throws(()=>createCheckoutSignature({orderId:"",paymentId:"pay_1",keySecret:"secret"}),/required/);
 assert.throws(()=>createWebhookSignature({rawBody:null,webhookSecret:"secret"}),/required/);
});
