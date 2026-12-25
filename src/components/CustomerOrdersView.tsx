import { useState } from 'react';
import { Check, Star, FileText, MapPin } from 'lucide-react';
import type { Order, SavedAddress, UserProfile } from '../types';
import { ORDER_STATUS_LABEL, ORDER_STEPS } from '../types';
import { formatInr, formatOrderTimestamp, isValidIndianPhone, isValidIndianPinCode, makeSafeId } from '../utils/format';
import {
  createComplaint,
  requestOrderRefund,
  submitOrderReview,
  updateOrderStatus,
  updateUserProfileFields,
} from '../services/firestoreService';

interface CustomerOrdersViewProps {
  orders: Order[];
  profile: UserProfile | null;
  isAuthenticated: boolean;
  onSignIn: () => Promise<void>;
  onProfileUpdated: () => Promise<void>;
}

export function CustomerOrdersView({
  orders,
  profile,
  isAuthenticated,
  onSignIn,
  onProfileUpdated,
}: CustomerOrdersViewProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'addresses'>('orders');
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [complaintOrder, setComplaintOrder] = useState<Order | null>(null);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [feedback, setFeedback] = useState('');

  // Address form
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrLocality, setAddrLocality] = useState('');
  const [addrCity, setAddrCity] = useState('Bengaluru');
  const [addrState, setAddrState] = useState('Karnataka');
  const [addrPin, setAddrPin] = useState('');
  const [addrPhone, setAddrPhone] = useState(profile?.phone || '');

  if (!isAuthenticated) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-24 text-center">
        <h1 className="text-3xl font-semibold text-[#171717] mb-3">Track orders &amp; invoices</h1>
        <p className="text-sm text-[#5C5C58] mb-8 max-w-md mx-auto">
          Sign in with Google to follow live order updates from kitchen to doorstep, manage delivery addresses, and download GST invoices.
        </p>
        <button
          onClick={onSignIn}
          className="px-6 py-3 bg-[#171717] text-white text-sm font-medium rounded-lg hover:bg-[#333333] transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!addrLine1.trim() || !addrLocality.trim() || !isValidIndianPinCode(addrPin) || !isValidIndianPhone(addrPhone)) {
      setFeedback('Enter complete address, valid 6-digit PIN code, and 10-digit Indian mobile number.');
      return;
    }
    if (profile.addresses.length >= 5) {
      setFeedback('Maximum 5 saved addresses allowed.');
      return;
    }
    const next: SavedAddress[] = [
      ...profile.addresses,
      {
        id: makeSafeId('addr'),
        label: addrLabel.trim() || 'Home',
        line1: addrLine1.trim(),
        locality: addrLocality.trim(),
        city: addrCity.trim(),
        state: addrState.trim(),
        pinCode: addrPin.trim(),
        phone: addrPhone.trim(),
      },
    ];
    await updateUserProfileFields(profile.uid, { addresses: next, phone: addrPhone.trim() });
    await onProfileUpdated();
    setAddrLine1('');
    setAddrLocality('');
    setAddrPin('');
    setFeedback('Delivery address saved.');
  };

  const handleDeleteAddress = async (addrId: string) => {
    if (!profile) return;
    await updateUserProfileFields(profile.uid, {
      addresses: profile.addresses.filter((a) => a.id !== addrId),
    });
    await onProfileUpdated();
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#E6E6E3]">
        <div>
          <h1 className="text-3xl font-semibold text-[#171717] tracking-tight">My Orders &amp; Account</h1>
          <p className="text-sm text-[#5C5C58] mt-1">
            Signed in as {profile?.displayName} · Loyalty balance: <span className="font-mono tabular-nums font-medium text-[#171717]">{profile?.loyaltyPoints ?? 0} pts</span>
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg">
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'orders' ? 'bg-white text-[#171717] shadow-sm' : 'text-[#5C5C58]'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            onClick={() => setActiveTab('addresses')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'addresses' ? 'bg-white text-[#171717] shadow-sm' : 'text-[#5C5C58]'
            }`}
          >
            Saved addresses ({profile?.addresses.length ?? 0})
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mt-4 py-2.5 px-4 border border-[#E6E6E3] bg-white rounded-lg text-xs text-[#171717] flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback('')} className="text-[#5C5C58] hover:text-[#171717]">Dismiss</button>
        </div>
      )}

      {activeTab === 'orders' ? (
        <div className="mt-8 space-y-6">
          {orders.length === 0 ? (
            <div className="py-16 text-center border border-[#E6E6E3] bg-white rounded-xl">
              <p className="text-base font-medium text-[#171717]">No orders placed yet</p>
              <p className="text-sm text-[#5C5C58] mt-1">Once you place an order, live kitchen and delivery progress appears here.</p>
            </div>
          ) : (
            orders.map((order) => {
              const stepIdx = ORDER_STEPS.findIndex((s) => s.key === order.status);
              const isTerminalNegative = order.status === 'rejected' || order.status === 'cancelled';

              return (
                <article key={order.id} className="bg-white border border-[#E6E6E3] rounded-xl p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E6E6E3]">
                    <div>
                      <p className="text-xs text-[#5C5C58] tabular-nums">
                        {order.orderNumber} · {formatOrderTimestamp(order.createdAt)} · {order.paymentMethod} ({order.paymentStatus})
                      </p>
                      <h2 className="text-lg font-semibold text-[#171717] mt-1">{order.restaurantName}</h2>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold font-mono tabular-nums text-[#171717]">{formatInr(order.totalInr)}</p>
                      <p className={`text-xs font-medium mt-0.5 ${isTerminalNegative ? 'text-[#C8321A]' : 'text-[#156F4A]'}`}>
                        {ORDER_STATUS_LABEL[order.status]}
                        {order.refundStatus !== 'none' ? ` · Refund ${order.refundStatus}` : ''}
                      </p>
                    </div>
                  </div>

                  {!isTerminalNegative && (
                    <div className="py-6 overflow-x-auto">
                      <div className="min-w-[600px] grid grid-cols-7 gap-2">
                        {ORDER_STEPS.map((st, idx) => {
                          const completed = stepIdx >= idx;
                          const current = stepIdx === idx;
                          return (
                            <div key={st.key} className="flex flex-col items-start">
                              <div className="flex items-center w-full mb-2">
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center border text-xs shrink-0 ${
                                    completed
                                      ? 'bg-[#171717] border-[#171717] text-white'
                                      : 'bg-white border-[#E6E6E3] text-[#8E8C84]'
                                  }`}
                                >
                                  {completed ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                                </div>
                                {idx < ORDER_STEPS.length - 1 && (
                                  <div className={`flex-1 h-px mx-1 ${stepIdx > idx ? 'bg-[#171717]' : 'bg-[#E6E6E3]'}`} />
                                )}
                              </div>
                              <span className={`text-[11px] leading-tight ${current ? 'font-semibold text-[#171717]' : 'text-[#5C5C58]'}`}>
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="text-xs text-[#5C5C58] space-y-1 pb-4 border-b border-[#E6E6E3]">
                    <p className="text-[#171717] font-medium">
                      {order.items.map((it) => `${it.quantity}× ${it.name}`).join(', ')}
                    </p>
                    <p>Deliver to: {order.deliveryAddress} · PIN {order.pinCode}</p>
                    {order.deliveryPartnerName && <p>Delivery partner: {order.deliveryPartnerName}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-4">
                    <button
                      onClick={() => setInvoiceOrder(order)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E6E6E3] rounded-lg hover:border-[#171717]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      GST Invoice
                    </button>
                    {order.status === 'placed' && (
                      <button
                        onClick={async () => {
                          await updateOrderStatus(order.id, 'cancelled');
                          setFeedback(`Order ${order.orderNumber} cancelled.`);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-[#C8321A] border border-[#E6E6E3] rounded-lg hover:border-[#C8321A]"
                      >
                        Cancel order
                      </button>
                    )}
                    {order.status === 'delivered' && !order.ratingSubmitted && (
                      <button
                        onClick={() => {
                          setReviewOrder(order);
                          setRating(5);
                          setComment('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#171717] text-white rounded-lg hover:bg-[#333333]"
                      >
                        <Star className="w-3.5 h-3.5" />
                        Rate order
                      </button>
                    )}
                    {['delivered', 'rejected', 'cancelled'].includes(order.status) && order.refundStatus === 'none' && (
                      <button
                        onClick={() => {
                          setRefundOrder(order);
                          setRefundReason('');
                        }}
                        className="px-3 py-1.5 text-xs font-medium border border-[#E6E6E3] rounded-lg hover:border-[#171717]"
                      >
                        Request refund
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setComplaintOrder(order);
                        setComplaintSubject('');
                        setComplaintDesc('');
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-[#5C5C58] hover:text-[#171717]"
                    >
                      Report issue
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-base font-semibold text-[#171717]">Your delivery addresses</h2>
            {(profile?.addresses ?? []).length === 0 ? (
              <p className="text-sm text-[#5C5C58] py-8 border border-[#E6E6E3] bg-white rounded-xl text-center">
                No addresses saved yet. Add your home or office address with a 6-digit Indian PIN code.
              </p>
            ) : (
              profile?.addresses.map((addr) => (
                <div key={addr.id} className="p-5 bg-white border border-[#E6E6E3] rounded-xl flex items-start justify-between gap-4">
                  <div className="flex gap-3">
                    <MapPin className="w-4 h-4 text-[#5C5C58] shrink-0 mt-0.5" />
                    <div className="text-sm">
                      <p className="font-semibold text-[#171717]">{addr.label}</p>
                      <p className="text-[#5C5C58] mt-0.5">
                        {addr.line1}, {addr.locality}, {addr.city}, {addr.state} — {addr.pinCode}
                      </p>
                      <p className="text-xs font-mono text-[#5C5C58] mt-1">Mobile: {addr.phone}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="text-xs text-[#5C5C58] hover:text-[#C8321A]"
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSaveAddress} className="lg:col-span-5 bg-white border border-[#E6E6E3] rounded-xl p-6 space-y-4 h-fit">
            <h2 className="text-base font-semibold text-[#171717]">Add delivery address</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">Label</label>
                <input value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">Mobile (+91)</label>
                <input value={addrPhone} onChange={(e) => setAddrPhone(e.target.value)} placeholder="9876543210" className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#5C5C58] mb-1">Flat / Building / Street</label>
              <input value={addrLine1} onChange={(e) => setAddrLine1(e.target.value)} required className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">Locality</label>
                <input value={addrLocality} onChange={(e) => setAddrLocality(e.target.value)} required className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">PIN code</label>
                <input value={addrPin} onChange={(e) => setAddrPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} placeholder="560038" className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">City</label>
                <input value={addrCity} onChange={(e) => setAddrCity(e.target.value)} required className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-[#5C5C58] mb-1">State</label>
                <input value={addrState} onChange={(e) => setAddrState(e.target.value)} required className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 bg-[#171717] text-white text-sm font-medium rounded-lg hover:bg-[#333333]">
              Save address
            </button>
          </form>
        </div>
      )}

      {invoiceOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="bg-white max-w-md w-full rounded-xl border border-[#E6E6E3] p-6">
            <div className="flex justify-between items-start pb-4 border-b border-[#E6E6E3]">
              <div>
                <h3 className="text-lg font-semibold text-[#171717]">Tax Invoice</h3>
                <p className="text-xs font-mono text-[#5C5C58] mt-0.5">#{invoiceOrder.orderNumber} · {formatOrderTimestamp(invoiceOrder.createdAt)}</p>
              </div>
              <button onClick={() => setInvoiceOrder(null)} className="text-xs text-[#5C5C58] hover:text-[#171717]">Close</button>
            </div>
            <div className="py-4 space-y-1 text-xs text-[#5C5C58] border-b border-[#E6E6E3]">
              <p className="font-semibold text-[#171717]">{invoiceOrder.restaurantName}</p>
              <p>Bill to: {invoiceOrder.customerName} ({invoiceOrder.customerPhone})</p>
              <p>{invoiceOrder.deliveryAddress}, PIN {invoiceOrder.pinCode}</p>
              <p>Payment: {invoiceOrder.paymentMethod} · Ref: {invoiceOrder.paymentRef}</p>
            </div>
            <div className="py-4 space-y-2 text-sm border-b border-[#E6E6E3]">
              {invoiceOrder.items.map((it, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="text-[#171717]">{it.quantity}× {it.name}</span>
                  <span className="font-mono tabular-nums">{formatInr(it.unitPriceInr * it.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="pt-4 space-y-1.5 text-xs text-[#5C5C58]">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono tabular-nums">{formatInr(invoiceOrder.subtotalInr)}</span></div>
              {invoiceOrder.discountInr > 0 && (
                <div className="flex justify-between text-[#156F4A]"><span>Discount ({invoiceOrder.couponCode})</span><span className="font-mono tabular-nums">-{formatInr(invoiceOrder.discountInr)}</span></div>
              )}
              <div className="flex justify-between"><span>CGST (2.5%)</span><span className="font-mono tabular-nums">{formatInr(invoiceOrder.gstInr / 2)}</span></div>
              <div className="flex justify-between"><span>SGST (2.5%)</span><span className="font-mono tabular-nums">{formatInr(invoiceOrder.gstInr / 2)}</span></div>
              <div className="flex justify-between"><span>Delivery fee</span><span className="font-mono tabular-nums">{formatInr(invoiceOrder.deliveryFeeInr)}</span></div>
              <div className="flex justify-between text-sm font-semibold text-[#171717] pt-2 border-t border-[#E6E6E3]">
                <span>Grand Total (INR)</span>
                <span className="font-mono tabular-nums">{formatInr(invoiceOrder.totalInr)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {reviewOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="bg-white max-w-md w-full rounded-xl border border-[#E6E6E3] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#171717]">Rate {reviewOrder.restaurantName}</h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setRating(n)}
                  className={`px-3 py-2 text-sm font-mono border rounded-lg ${
                    rating >= n ? 'bg-[#171717] text-white border-[#171717]' : 'border-[#E6E6E3] text-[#5C5C58]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How was the food quality, spice balance, and packaging?"
              className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg"
            />
            <div className="flex gap-2">
              <button onClick={() => setReviewOrder(null)} className="px-4 py-2 text-sm border border-[#E6E6E3] rounded-lg">Cancel</button>
              <button
                onClick={async () => {
                  if (!profile) return;
                  await submitOrderReview(reviewOrder.id, reviewOrder.restaurantId, profile.uid, profile.displayName, rating, comment);
                  setReviewOrder(null);
                  setFeedback('Thank you! Your review has been published.');
                }}
                className="flex-1 py-2 text-sm bg-[#C8321A] text-white rounded-lg"
              >
                Submit review
              </button>
            </div>
          </div>
        </div>
      )}

      {refundOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="bg-white max-w-md w-full rounded-xl border border-[#E6E6E3] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#171717]">Request refund for {refundOrder.orderNumber}</h3>
            <textarea
              rows={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Briefly describe the missing/damaged item or issue"
              className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg"
            />
            <div className="flex gap-2">
              <button onClick={() => setRefundOrder(null)} className="px-4 py-2 text-sm border border-[#E6E6E3] rounded-lg">Cancel</button>
              <button
                disabled={!refundReason.trim()}
                onClick={async () => {
                  await requestOrderRefund(refundOrder.id, refundReason);
                  setRefundOrder(null);
                  setFeedback('Refund request submitted to platform review.');
                }}
                className="flex-1 py-2 text-sm bg-[#171717] text-white rounded-lg disabled:opacity-50"
              >
                Submit request
              </button>
            </div>
          </div>
        </div>
      )}

      {complaintOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="bg-white max-w-md w-full rounded-xl border border-[#E6E6E3] p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#171717]">Report issue · {complaintOrder.orderNumber}</h3>
            <input
              value={complaintSubject}
              onChange={(e) => setComplaintSubject(e.target.value)}
              placeholder="Subject (e.g. Late delivery, wrong dish)"
              className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg"
            />
            <textarea
              rows={3}
              value={complaintDesc}
              onChange={(e) => setComplaintDesc(e.target.value)}
              placeholder="Share details so the admin team can resolve this quickly"
              className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg"
            />
            <div className="flex gap-2">
              <button onClick={() => setComplaintOrder(null)} className="px-4 py-2 text-sm border border-[#E6E6E3] rounded-lg">Cancel</button>
              <button
                disabled={!complaintSubject.trim() || complaintDesc.trim().length < 5}
                onClick={async () => {
                  if (!profile) return;
                  await createComplaint({
                    orderId: complaintOrder.id,
                    orderNumber: complaintOrder.orderNumber,
                    userId: profile.uid,
                    userName: profile.displayName,
                    restaurantName: complaintOrder.restaurantName,
                    subject: complaintSubject,
                    description: complaintDesc,
                  });
                  setComplaintOrder(null);
                  setFeedback('Complaint ticket logged with platform support.');
                }}
                className="flex-1 py-2 text-sm bg-[#171717] text-white rounded-lg disabled:opacity-50"
              >
                Log complaint
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
