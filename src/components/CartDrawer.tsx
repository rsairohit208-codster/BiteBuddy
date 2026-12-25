import { useState } from 'react';
import { Minus, Plus, X, ArrowRight } from 'lucide-react';
import type { CartItem, Coupon, PaymentMethod, SavedAddress } from '../types';
import {
  calculateCouponDiscount,
  calculateOrderTotals,
  formatInr,
  isValidIndianPhone,
  isValidIndianPinCode,
} from '../utils/format';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  coupons: Coupon[];
  savedAddresses: SavedAddress[];
  defaultName: string;
  defaultPhone: string;
  isAuthenticated: boolean;
  isCatalogLive: boolean;
  onSignIn: () => Promise<void>;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onClearCart: () => void;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    pinCode: string;
    deliveryNote: string;
    paymentMethod: PaymentMethod;
    paymentRef: string;
    couponCode: string;
    subtotalInr: number;
    discountInr: number;
    gstInr: number;
    deliveryFeeInr: number;
    totalInr: number;
  }) => Promise<void>;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  coupons,
  savedAddresses,
  defaultName,
  defaultPhone,
  isAuthenticated,
  isCatalogLive,
  onSignIn,
  onUpdateQty,
  onClearCart,
  onPlaceOrder,
}: CartDrawerProps) {
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [step, setStep] = useState<'bag' | 'checkout'>('bag');

  const [customerName, setCustomerName] = useState(defaultName);
  const [customerPhone, setCustomerPhone] = useState(defaultPhone);
  const [deliveryAddress, setDeliveryAddress] = useState(
    savedAddresses[0]
      ? `${savedAddresses[0].line1}, ${savedAddresses[0].locality}, ${savedAddresses[0].city}`
      : '',
  );
  const [pinCode, setPinCode] = useState(savedAddresses[0]?.pinCode || '560038');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [upiId, setUpiId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const subtotalInr = items.reduce((sum, it) => sum + it.unitPriceInr * it.quantity, 0);
  const baseDeliveryFee = items[0]?.deliveryFeeInr ?? 30;
  const discountInr = calculateCouponDiscount(subtotalInr, appliedCoupon);
  const { gstInr, deliveryFeeInr, totalInr } = calculateOrderTotals(
    subtotalInr,
    items.length ? baseDeliveryFee : 0,
    discountInr,
  );
  const freeDelRemaining = Math.max(0, 699 - subtotalInr);

  const handleApplyCoupon = (codeOverride?: string) => {
    const code = (codeOverride ?? couponInput).trim().toUpperCase();
    setCouponError('');
    if (!code) {
      setAppliedCoupon(null);
      return;
    }
    const found = coupons.find((c) => c.code === code && c.isActive);
    if (!found) {
      setCouponError('Offer code not found or inactive.');
      return;
    }
    if (subtotalInr < found.minOrderInr) {
      setCouponError(`Add ${formatInr(found.minOrderInr - subtotalInr)} more to unlock ${code}.`);
      return;
    }
    setAppliedCoupon(found);
    setCouponInput(found.code);
  };

  const handleSubmitOrder = async () => {
    setErrorMsg('');
    if (!isAuthenticated) {
      await onSignIn();
      return;
    }
    if (!isCatalogLive) {
      setErrorMsg('Please open Partner Hub → Admin and click "Publish Live Catalog" first so orders verify against live restaurant records.');
      return;
    }
    const finalName = customerName.trim() || defaultName;
    const finalPhone = customerPhone.trim() || defaultPhone;
    if (!finalName) {
      setErrorMsg('Enter recipient name.');
      return;
    }
    if (!isValidIndianPhone(finalPhone)) {
      setErrorMsg('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (deliveryAddress.trim().length < 5) {
      setErrorMsg('Enter a complete delivery street address.');
      return;
    }
    if (!isValidIndianPinCode(pinCode)) {
      setErrorMsg('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (paymentMethod === 'UPI' && upiId.trim() && !upiId.includes('@')) {
      setErrorMsg('Enter a valid UPI ID (example: name@upi).');
      return;
    }

    setSubmitting(true);
    try {
      const paymentRef =
        paymentMethod === 'COD'
          ? 'COD-DUE'
          : paymentMethod === 'UPI'
            ? `UPI-${(upiId.trim() || 'demo@upi').slice(0, 20)}-${Date.now().toString().slice(-5)}`
            : `RZP-${paymentMethod}-${Date.now().toString().slice(-6)}`;

      await onPlaceOrder({
        customerName: finalName,
        customerPhone: finalPhone,
        deliveryAddress: deliveryAddress.trim(),
        pinCode: pinCode.trim(),
        deliveryNote: deliveryNote.trim(),
        paymentMethod,
        paymentRef,
        couponCode: appliedCoupon?.code || '',
        subtotalInr,
        discountInr,
        gstInr,
        deliveryFeeInr,
        totalInr,
      });
      setAppliedCoupon(null);
      setCouponInput('');
      setStep('bag');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Order placement failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-label="Order bag">
      <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E6E6E3]">
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E6E6E3]">
          <div>
            <h2 className="text-lg font-semibold text-[#171717]">
              {step === 'bag' ? 'Your bag' : 'Checkout & payment'}
            </h2>
            {items.length > 0 && (
              <p className="text-xs text-[#5C5C58] mt-0.5">{items[0].restaurantName}</p>
            )}
          </div>
          <button
            onClick={() => {
              setStep('bag');
              onClose();
            }}
            className="p-2 text-[#5C5C58] hover:text-[#171717] transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-[#171717]"
            aria-label="Close bag"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {items.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-base font-medium text-[#171717] mb-1">Your bag is empty</p>
              <p className="text-sm text-[#5C5C58]">Add dishes from any restaurant menu to start your order.</p>
            </div>
          ) : step === 'bag' ? (
            <>
              {freeDelRemaining > 0 ? (
                <div className="text-xs text-[#5C5C58] pb-4 border-b border-[#E6E6E3]">
                  Add <span className="font-semibold text-[#171717] tabular-nums">{formatInr(freeDelRemaining)}</span> more for free delivery on orders above ₹699.
                </div>
              ) : (
                <div className="text-xs font-medium text-[#156F4A] pb-4 border-b border-[#E6E6E3]">
                  Free delivery unlocked on this order.
                </div>
              )}

              <div className="divide-y divide-[#E6E6E3]">
                {items.map((item) => (
                  <div key={item.cartKey} className="py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block w-2.5 h-2.5 border shrink-0 ${
                            item.isVeg ? 'border-[#156F4A]' : 'border-[#9F2B1C]'
                          }`}
                          title={item.isVeg ? 'Vegetarian' : 'Non-vegetarian'}
                        >
                          <span
                            className={`block w-1.5 h-1.5 m-[1px] rounded-full ${
                              item.isVeg ? 'bg-[#156F4A]' : 'bg-[#9F2B1C]'
                            }`}
                          />
                        </span>
                        <p className="text-sm font-medium text-[#171717] truncate">{item.name}</p>
                      </div>
                      {item.customizationSummary && (
                        <p className="text-xs text-[#5C5C58] mt-1">{item.customizationSummary}</p>
                      )}
                      <p className="text-xs font-mono tabular-nums text-[#5C5C58] mt-1">
                        {formatInr(item.unitPriceInr)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center border border-[#E6E6E3] rounded-lg">
                        <button
                          onClick={() => onUpdateQty(item.cartKey, -1)}
                          className="p-2 text-[#5C5C58] hover:text-[#171717] transition-colors"
                          aria-label={`Decrease quantity of ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => onUpdateQty(item.cartKey, 1)}
                          className="p-2 text-[#5C5C58] hover:text-[#171717] transition-colors"
                          aria-label={`Increase quantity of ${item.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="coupon-input" className="text-xs font-medium text-[#171717]">
                    Promotional offer
                  </label>
                  <button
                    onClick={onClearCart}
                    className="text-xs text-[#5C5C58] hover:text-[#C8321A] transition-colors"
                  >
                    Clear bag
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    id="coupon-input"
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. WELCOME50)"
                    className="flex-1 px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717] font-mono uppercase"
                  />
                  <button
                    onClick={() => handleApplyCoupon()}
                    className="px-4 py-2 text-sm font-medium border border-[#171717] text-[#171717] rounded-lg hover:bg-[#171717] hover:text-white transition-colors whitespace-nowrap"
                  >
                    Apply
                  </button>
                </div>
                {couponError && <p className="text-xs text-[#C8321A] mt-2">{couponError}</p>}
                {appliedCoupon && (
                  <div className="mt-2 flex items-center justify-between text-xs text-[#156F4A]">
                    <span>Applied {appliedCoupon.code} · Saving {formatInr(discountInr)}</span>
                    <button onClick={() => { setAppliedCoupon(null); setCouponInput(''); }} className="underline">
                      Remove
                    </button>
                  </div>
                )}
                {coupons.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {coupons.slice(0, 3).map((c) => (
                      <button
                        key={c.code}
                        onClick={() => handleApplyCoupon(c.code)}
                        className="w-full text-left px-3 py-2 border border-[#E6E6E3] hover:border-[#171717] rounded-lg transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="text-xs text-[#171717] truncate">
                          <span className="font-mono font-semibold">{c.code}</span> — {c.title}
                        </span>
                        <span className="text-xs font-medium text-[#C8321A] shrink-0">Use</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#E6E6E3] space-y-2 text-sm">
                <div className="flex justify-between text-[#5C5C58]">
                  <span>Item subtotal</span>
                  <span className="font-mono tabular-nums">{formatInr(subtotalInr)}</span>
                </div>
                {discountInr > 0 && (
                  <div className="flex justify-between text-[#156F4A]">
                    <span>Offer discount ({appliedCoupon?.code})</span>
                    <span className="font-mono tabular-nums">-{formatInr(discountInr)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#5C5C58]">
                  <span>GST (5% CGST + SGST)</span>
                  <span className="font-mono tabular-nums">{formatInr(gstInr)}</span>
                </div>
                <div className="flex justify-between text-[#5C5C58]">
                  <span>Delivery fee</span>
                  <span className="font-mono tabular-nums">{deliveryFeeInr === 0 ? 'Free' : formatInr(deliveryFeeInr)}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#171717] pt-3 border-t border-[#E6E6E3] text-base">
                  <span>To pay</span>
                  <span className="font-mono tabular-nums">{formatInr(totalInr)}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {!isAuthenticated && (
                <div className="p-4 border border-[#E6E6E3] bg-[#FAFAFA] rounded-lg">
                  <p className="text-sm font-medium text-[#171717] mb-1">Sign in to complete your order</p>
                  <p className="text-xs text-[#5C5C58] mb-3">Your order status and GST invoice sync to your account.</p>
                  <button
                    onClick={onSignIn}
                    className="px-4 py-2 text-xs font-medium bg-[#171717] text-white rounded-lg hover:bg-[#333333]"
                  >
                    Sign in with Google
                  </button>
                </div>
              )}

              {savedAddresses.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[#5C5C58] mb-2">Saved addresses</p>
                  <div className="space-y-1.5">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setDeliveryAddress(`${addr.line1}, ${addr.locality}, ${addr.city}, ${addr.state}`);
                          setPinCode(addr.pinCode);
                          setCustomerPhone(addr.phone || customerPhone);
                        }}
                        className="w-full text-left p-2.5 border border-[#E6E6E3] hover:border-[#171717] rounded-lg text-xs"
                      >
                        <span className="font-semibold text-[#171717]">{addr.label}</span> · {addr.locality}, {addr.pinCode}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5C5C58] mb-1">Recipient name</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2.5 text-sm border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5C58] mb-1">Mobile (+91)</label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="9876543210"
                      maxLength={13}
                      className="w-full px-3 py-2.5 text-sm font-mono border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C5C58] mb-1">PIN code</label>
                    <input
                      type="text"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="560038"
                      maxLength={6}
                      className="w-full px-3 py-2.5 text-sm font-mono border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5C58] mb-1">Delivery address</label>
                  <textarea
                    rows={2}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Flat / House no., Building, Street, Landmark"
                    className="w-full px-3 py-2.5 text-sm border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5C58] mb-1">Delivery instructions (optional)</label>
                  <input
                    type="text"
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    placeholder="Leave at security gate, ring bell once"
                    maxLength={200}
                    className="w-full px-3 py-2.5 text-sm border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[#5C5C58] mb-2">Payment method (INR · Razorpay Checkout)</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'UPI', label: 'UPI / GPay / PhonePe' },
                      { key: 'CARD', label: 'Debit / Credit Card' },
                      { key: 'NETBANKING', label: 'Net Banking' },
                      { key: 'COD', label: 'Cash on Delivery' },
                    ] as { key: PaymentMethod; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setPaymentMethod(opt.key)}
                      className={`px-3 py-2.5 text-xs font-medium border rounded-lg text-left transition-colors ${
                        paymentMethod === opt.key
                          ? 'border-[#171717] bg-[#171717] text-white'
                          : 'border-[#E6E6E3] text-[#171717] hover:border-[#171717]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {paymentMethod === 'UPI' && (
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="UPI ID (optional, e.g. name@okaxis)"
                    className="mt-2.5 w-full px-3 py-2 text-xs font-mono border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                  />
                )}
              </div>

              {errorMsg && (
                <p className="text-xs text-[#C8321A] leading-relaxed">{errorMsg}</p>
              )}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-[#E6E6E3] bg-white">
            {step === 'bag' ? (
              <button
                onClick={() => setStep('checkout')}
                className="w-full py-3 px-4 bg-[#C8321A] hover:bg-[#A92813] text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-between"
              >
                <span className="font-mono tabular-nums">{formatInr(totalInr)}</span>
                <span className="flex items-center gap-1.5">
                  Proceed to checkout
                  <ArrowRight className="w-4 h-4" />
                </span>
              </button>
            ) : (
              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    setStep('bag');
                    setErrorMsg('');
                  }}
                  className="px-4 py-3 border border-[#E6E6E3] text-sm font-medium text-[#171717] rounded-lg hover:border-[#171717] transition-colors whitespace-nowrap"
                >
                  Back
                </button>
                <button
                  disabled={submitting}
                  onClick={handleSubmitOrder}
                  className="flex-1 py-3 px-4 bg-[#C8321A] hover:bg-[#A92813] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  {submitting
                    ? 'Placing order...'
                    : !isAuthenticated
                      ? 'Sign in & pay'
                      : `Place order · ${formatInr(totalInr)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
