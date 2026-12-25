import { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Complaint, Coupon, DeliveryPartner, Order, Restaurant, UserProfile } from '../types';
import { ORDER_STATUS_LABEL } from '../types';
import { formatInr, formatOrderTimestamp } from '../utils/format';
import {
  fetchAllAdminOverview,
  fetchAllCouponsAdmin,
  fetchAllRestaurantsForAdmin,
  processRefundByAdmin,
  seedStarterCatalogAsAdmin,
  toggleCouponAdmin,
  updateComplaintAdmin,
  updateRestaurantByAdmin,
  upsertCouponAdmin,
  verifyDeliveryPartnerAdmin,
} from '../services/firestoreService';

interface AdminDashboardProps {
  adminUid: string;
  isAdminUser: boolean;
  allOrders: Order[];
  onRefreshPublic: () => Promise<void>;
}

export function AdminDashboard({
  adminUid,
  isAdminUser,
  allOrders,
  onRefreshPublic,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<'overview' | 'restaurants' | 'partners' | 'coupons' | 'disputes'>('overview');
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [notice, setNotice] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Coupon form
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cType, setCType] = useState<'flat' | 'percent'>('flat');
  const [cVal, setCVal] = useState('100');
  const [cMin, setCMin] = useState('299');
  const [cMax, setCMax] = useState('150');

  const loadAll = async () => {
    if (!isAdminUser) return;
    const [rests, cps, overview] = await Promise.all([
      fetchAllRestaurantsForAdmin(),
      fetchAllCouponsAdmin(),
      fetchAllAdminOverview(),
    ]);
    setRestaurants(rests);
    setCoupons(cps);
    setUsers(overview.users);
    setPartners(overview.partners);
    setComplaints(overview.complaints);
  };

  useEffect(() => {
    void loadAll();
  }, [isAdminUser]);

  if (!isAdminUser) {
    return (
      <div className="bg-white border border-[#E6E6E3] rounded-xl p-8 max-w-xl">
        <h3 className="text-lg font-semibold text-[#171717] mb-2">Platform Administrator Access</h3>
        <p className="text-sm text-[#5C5C58] leading-relaxed">
          Administrative controls (restaurant verification, commissions, refunds, coupons, disputes, and customer directory) are restricted to verified platform administrator accounts.
        </p>
      </div>
    );
  }

  const totalGmv = allOrders
    .filter((o) => !['rejected', 'cancelled'].includes(o.status))
    .reduce((sum, o) => sum + o.totalInr, 0);
  const totalCommission = allOrders
    .filter((o) => !['rejected', 'cancelled'].includes(o.status))
    .reduce((sum, o) => sum + o.commissionInr, 0);
  const refundRequests = allOrders.filter((o) => o.refundStatus === 'requested');

  const cityCounts: Record<string, number> = {};
  restaurants.forEach((r) => {
    cityCounts[r.city] = (cityCounts[r.city] || 0) + 1;
  });
  const cityChartData = Object.entries(cityCounts).map(([city, count]) => ({ city, count }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E6E6E3]">
        <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg overflow-x-auto">
          {(['overview', 'restaurants', 'partners', 'coupons', 'disputes'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                tab === t ? 'bg-white text-[#171717] shadow-sm' : 'text-[#5C5C58]'
              }`}
            >
              {t === 'disputes' ? `Disputes (${refundRequests.length + complaints.filter((c) => c.status !== 'resolved').length})` : t}
            </button>
          ))}
        </div>

        <button
          disabled={seeding}
          onClick={async () => {
            setSeeding(true);
            try {
              await seedStarterCatalogAsAdmin(adminUid);
              await loadAll();
              await onRefreshPublic();
              setNotice('Starter restaurants, menus, and promotional coupons published live to Firestore.');
            } finally {
              setSeeding(false);
            }
          }}
          className="px-4 py-2 text-xs font-medium bg-[#171717] text-white rounded-lg hover:bg-[#333333] disabled:opacity-50 whitespace-nowrap"
        >
          {seeding ? 'Publishing...' : 'Publish Live Catalog'}
        </button>
      </div>

      {notice && (
        <div className="py-2.5 px-4 border border-[#E6E6E3] bg-white rounded-lg text-xs flex justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="text-[#5C5C58]">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Platform GMV', value: formatInr(totalGmv) },
          { label: 'Commission earned', value: formatInr(totalCommission) },
          { label: 'Restaurants', value: String(restaurants.length) },
          { label: 'Registered customers', value: String(users.length) },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E6E6E3] rounded-xl p-5">
            <p className="text-xs text-[#5C5C58]">{kpi.label}</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-white border border-[#E6E6E3] rounded-xl p-6">
            <h4 className="text-base font-semibold text-[#171717] mb-4">Restaurants by city</h4>
            {cityChartData.length === 0 ? (
              <p className="py-12 text-center text-sm text-[#5C5C58]">Click "Publish Live Catalog" above to initialize sample kitchens.</p>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cityChartData}>
                    <XAxis dataKey="city" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#171717" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className="lg:col-span-5 bg-white border border-[#E6E6E3] rounded-xl p-6">
            <h4 className="text-base font-semibold text-[#171717] mb-4">Recent orders</h4>
            <div className="divide-y divide-[#E6E6E3]">
              {allOrders.slice(0, 6).map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-medium text-[#171717] mr-1.5">{o.orderNumber}</span>
                    <span className="text-[#5C5C58]">{ORDER_STATUS_LABEL[o.status]}</span>
                  </div>
                  <span className="font-mono tabular-nums font-medium">{formatInr(o.totalInr)}</span>
                </div>
              ))}
              {allOrders.length === 0 && <p className="text-xs text-[#5C5C58] py-8 text-center">No orders yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'restaurants' && (
        <div className="bg-white border border-[#E6E6E3] rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-[#E6E6E3] text-xs text-[#5C5C58]">
              <tr>
                <th className="py-3 px-4 font-medium">Restaurant</th>
                <th className="py-3 px-4 font-medium">Location</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Commission</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E3]">
              {restaurants.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#171717]">{r.name}</p>
                    <p className="text-xs text-[#5C5C58]">{r.cuisine} · {r.subscriptionTier}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#5C5C58]">{r.locality}, {r.city} · {r.pinCode}</td>
                  <td className="py-3 px-4 text-xs capitalize">{r.verificationStatus}{r.isPromoted ? ' · Featured' : ''}</td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-right">{r.commissionRate}%</td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {r.verificationStatus !== 'verified' && (
                      <button
                        onClick={async () => {
                          await updateRestaurantByAdmin(r.id, { verificationStatus: 'verified' });
                          await loadAll();
                          await onRefreshPublic();
                        }}
                        className="px-2.5 py-1 text-xs bg-[#156F4A] text-white rounded"
                      >
                        Verify
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await updateRestaurantByAdmin(r.id, { isPromoted: !r.isPromoted });
                        await loadAll();
                        await onRefreshPublic();
                      }}
                      className="px-2.5 py-1 text-xs border border-[#E6E6E3] rounded hover:border-[#171717]"
                    >
                      {r.isPromoted ? 'Unfeature' : 'Feature'}
                    </button>
                    <button
                      onClick={async () => {
                        await updateRestaurantByAdmin(r.id, {
                          verificationStatus: r.verificationStatus === 'suspended' ? 'verified' : 'suspended',
                        });
                        await loadAll();
                        await onRefreshPublic();
                      }}
                      className="px-2.5 py-1 text-xs text-[#C8321A] border border-[#E6E6E3] rounded"
                    >
                      {r.verificationStatus === 'suspended' ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'partners' && (
        <div className="bg-white border border-[#E6E6E3] rounded-xl divide-y divide-[#E6E6E3] px-5">
          {partners.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#5C5C58]">No registered delivery partners yet.</p>
          ) : (
            partners.map((p) => (
              <div key={p.userId} className="py-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#171717]">{p.name} ({p.vehicleType})</p>
                  <p className="text-xs text-[#5C5C58] font-mono">
                    {p.phone} · Zone {p.zonePinCode} · {p.totalDeliveries} drops · {formatInr(p.totalEarningsInr)} earned
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await verifyDeliveryPartnerAdmin(p.userId, !p.isVerified);
                    await loadAll();
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    p.isVerified ? 'border-[#156F4A] text-[#156F4A]' : 'bg-[#171717] text-white border-[#171717]'
                  }`}
                >
                  {p.isVerified ? 'Verified' : 'Verify rider'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'coupons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-white border border-[#E6E6E3] rounded-xl divide-y divide-[#E6E6E3] px-5">
            {coupons.map((c) => (
              <div key={c.code} className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-mono font-semibold text-[#171717]">{c.code}</p>
                  <p className="text-xs text-[#5C5C58]">{c.title} · Min {formatInr(c.minOrderInr)}</p>
                </div>
                <button
                  onClick={async () => {
                    await toggleCouponAdmin(c.code, !c.isActive);
                    await loadAll();
                    await onRefreshPublic();
                  }}
                  className={`px-3 py-1 text-xs border rounded-lg ${
                    c.isActive ? 'border-[#156F4A] text-[#156F4A]' : 'border-[#E6E6E3] text-[#5C5C58]'
                  }`}
                >
                  {c.isActive ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await upsertCouponAdmin({
                code: cCode,
                title: cTitle,
                description: `Valid on orders above ₹${cMin}.`,
                discountType: cType,
                discountValue: Number(cVal),
                minOrderInr: Number(cMin),
                maxDiscountInr: Number(cMax),
                isActive: true,
              });
              setCCode('');
              setCTitle('');
              await loadAll();
              await onRefreshPublic();
              setNotice('Promotional coupon saved.');
            }}
            className="lg:col-span-5 bg-white border border-[#E6E6E3] rounded-xl p-6 space-y-3 h-fit"
          >
            <h4 className="text-base font-semibold text-[#171717]">Create offer code</h4>
            <input value={cCode} onChange={(e) => setCCode(e.target.value.toUpperCase())} required placeholder="Code (e.g. DIWALI25)" className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            <input value={cTitle} onChange={(e) => setCTitle(e.target.value)} required placeholder="Offer headline" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <select value={cType} onChange={(e) => setCType(e.target.value as 'flat' | 'percent')} className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg">
                <option value="flat">Flat INR</option>
                <option value="percent">Percent %</option>
              </select>
              <input type="number" value={cVal} onChange={(e) => setCVal(e.target.value)} required placeholder="Value" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" value={cMin} onChange={(e) => setCMin(e.target.value)} required placeholder="Min order (₹)" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
              <input type="number" value={cMax} onChange={(e) => setCMax(e.target.value)} required placeholder="Max disc (₹)" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            </div>
            <button type="submit" className="w-full py-2.5 bg-[#171717] text-white text-sm font-medium rounded-lg">Save coupon</button>
          </form>
        </div>
      )}

      {tab === 'disputes' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E6E3] rounded-xl p-6 space-y-3">
            <h4 className="text-base font-semibold text-[#171717]">Pending refund requests</h4>
            {refundRequests.length === 0 ? (
              <p className="text-sm text-[#5C5C58]">No pending refunds.</p>
            ) : (
              refundRequests.map((o) => (
                <div key={o.id} className="py-3 border-t border-[#E6E6E3] flex flex-wrap items-center justify-between gap-4">
                  <div className="text-sm">
                    <p className="font-medium text-[#171717]">{o.orderNumber} · {formatInr(o.totalInr)} · {o.customerName}</p>
                    <p className="text-xs text-[#5C5C58]">{o.refundReason}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => processRefundByAdmin(o.id, 'approved')} className="px-3 py-1.5 text-xs bg-[#156F4A] text-white rounded">Approve refund</button>
                    <button onClick={() => processRefundByAdmin(o.id, 'rejected')} className="px-3 py-1.5 text-xs text-[#C8321A] border border-[#E6E6E3] rounded">Decline</button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-[#E6E6E3] rounded-xl p-6 space-y-3">
            <h4 className="text-base font-semibold text-[#171717]">Customer complaints</h4>
            {complaints.length === 0 ? (
              <p className="text-sm text-[#5C5C58]">No complaint tickets logged.</p>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="py-3 border-t border-[#E6E6E3] flex flex-wrap items-center justify-between gap-4">
                  <div className="text-sm max-w-xl">
                    <p className="font-medium text-[#171717]">{c.subject} · {c.orderNumber}</p>
                    <p className="text-xs text-[#5C5C58] mt-0.5">{c.description}</p>
                    <p className="text-xs text-[#5C5C58] mt-1">Status: {c.status} · {formatOrderTimestamp(c.createdAt)}</p>
                  </div>
                  {c.status !== 'resolved' && (
                    <button
                      onClick={async () => {
                        await updateComplaintAdmin(c.id, 'resolved', 'Resolved by BiteBuddy platform support.');
                        await loadAll();
                      }}
                      className="px-3 py-1.5 text-xs bg-[#171717] text-white rounded"
                    >
                      Mark resolved
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
