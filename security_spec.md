# BiteBuddy Firestore Security Spec (Phase 0 TDD)

## Data Invariants
1. **PII Isolation**: User profiles (`/users/{userId}`) containing `email`, `phone`, and `addresses` may only be read or updated by `userId == request.auth.uid` or verified admin (`rsairohit2008@gmail.com` with `email_verified == true` or `/admins/{uid}` existence).
2. **No Self-Assigned Admin Privileges**: Users registering in `/users/{userId}` can only set `role` to `'customer'`, `'owner'`, or `'delivery'`, never `'admin'`, and cannot escalate `role` or `loyaltyPoints` on update.
3. **Restaurant Verification Authority**: Owners can register a restaurant only with `verificationStatus == 'pending'`, `isPromoted == false`, and `rating == 0`. Only Platform Admin can transition `verificationStatus` to `'verified'` or `'suspended'`, change `commissionRate`, or toggle `isPromoted`.
4. **Menu Item Relational Ownership**: Every menu item in `/restaurants/{restaurantId}/menuItems/{itemId}` validates its parent restaurant exists and is owned by `request.auth.uid` (or admin) via `get()`.
5. **Order Participant Scoping & State Transitions**:
   - Customers can only create orders where `customerId == request.auth.uid`, `status == 'placed'`, `deliveryPartnerId == ''`, and `refundStatus == 'none'`.
   - Restaurant owners can transition `placed -> confirmed | rejected`, `confirmed -> preparing`, `preparing -> ready`.
   - Delivery partners can accept unassigned `ready` orders (setting `deliveryPartnerId == request.auth.uid` and `status: 'picked_up'`), then transition `picked_up -> out_for_delivery -> delivered`.
   - Customers can cancel only when `status == 'placed'`, request refund when `status == 'delivered'`, or mark `ratingSubmitted: true`.
   - Terminal statuses (`delivered`, `rejected`, `cancelled`) block state mutation except refund requests/approvals, review flag, or admin override.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation/update; immutable fields (`customerId`, `restaurantId`, `ownerId`, `createdAt`, `orderNumber`) cannot change.
7. **Coupons & Admin Flag**: Only verified admins can create/update/delete `/coupons/{couponId}` and `/meta/{docId}`.

## Dirty Dozen Adversarial Payloads
1. **Self-Admin Escalation**: Customer creates `/users/u1` with `role: "admin"` -> DENIED.
2. **PII Cross-Read**: User `u2` reads `/users/u1` -> DENIED.
3. **Shadow Ghost Field**: User updates `/users/u1` adding `isVerified: true` -> DENIED.
4. **Owner Self-Verification**: Owner creates restaurant with `verificationStatus: "verified"` -> DENIED.
5. **Commission Tampering**: Owner updates restaurant `commissionRate: 0` -> DENIED.
6. **Cross-Owner Menu Injection**: User `u2` writes menu item inside `u1`'s restaurant -> DENIED.
7. **Spoofed Order Customer**: User `u2` creates order with `customerId: "u1"` -> DENIED.
8. **Order Status Skipping**: Customer updates own order from `placed` to `delivered` -> DENIED.
9. **Spoofed Admin Email Unverified**: Request with `token.email == "rsairohit2008@gmail.com"` and `email_verified == false` tries to verify a restaurant -> DENIED.
10. **ID Poisoning**: Creating document with 200-char ID containing spaces/slashes -> DENIED.
11. **Coupon Forgery**: Customer creates `/coupons/FREE100` -> DENIED.
12. **Terminal State Overwrite**: Restaurant owner updates `delivered` order back to `preparing` -> DENIED.
