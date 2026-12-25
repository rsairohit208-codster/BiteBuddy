import { useState } from 'react';
import type { DeliveryPartner, Order, VehicleType } from '../types';
import { ORDER_STATUS_LABEL } from '../types';
import { formatInr, formatOrderTimestamp, isValidIndianPhone, isValidIndianPinCode } from '../utils/format';
import {
  claimOrderForDelivery,
  markOrderDelivered,
  saveDeliveryPartnerProfile,
  updateOrderStatus,
} from '../services/firestoreService';

interface DeliveryPartnerDashboardProps {
  userId: string;
  defaultName: string;
  partner: DeliveryPartner | null;
  availableOrders: Order[];
  myDeliveries: Order[];
  onRefresh: () => Promise<void>;
}

export function DeliveryPartnerDashboard({
  userId,
  defaultName,
  partner,
  availableOrders,
  myDeliveries,
  onRefresh,
}: DeliveryPartnerDashboardProps) {
  const [name, setName] = useState(partner?.name || defaultName);
  const [phone, setPhone] = useState(partner?.phone || '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(partner?.vehicleType || 'scooter');
  const [vehicleNumber, setVehicleNumber] = useState(partner?.vehicleNumber || '');
  const [zonePin, setZonePin] = useState(partner?.zonePinCode || '560038');
  const [notice, setNotice] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidIndianPhone(phone) || !isValidIndianPinCode(zonePin)) {
      setNotice('Enter a valid 10-digit mobile number and 6-digit zone PIN code.');
      return;
    }
    await saveDeliveryPartnerProfile(
      userId,
      {
        name,
        phone,
        vehicleType,
        vehicleNumber,
        zonePinCode: zonePin,
        isAvailable: partner?.isAvailable ?? true,
      },
      partner,
    );
    await onRefresh();
    setNotice('Delivery partner profile updated.');
  };

  if (!partner) {
    return (
      <form onSubmit={handleSaveProfile} className="bg-white border border-[#E6E6E3] rounded-xl p-6 max-w-xl space-y-4">
        <h3 className="text-lg font-semibold text-[#171717]">Register as a Delivery Partner</h3>
        <p className="text-xs text-[#5C5C58]">Accept nearby pickup orders, update live delivery status, and track INR earnings.</p>
        {notice && <p className="text-xs text-[#C8321A]">{notice}</p>}
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Full name" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
        <div className="grid grid-cols-2 gap-3">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="Mobile (+91)" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
          <input value={zonePin} onChange={(e) => setZonePin(e.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} placeholder="Zone PIN code" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType)} className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg">
            <option value="scooter">Scooter</option>
            <option value="bike">Motorbike</option>
            <option value="ev">Electric Two-Wheeler</option>
            <option value="bicycle">Bicycle</option>
          </select>
          <input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="Reg No. (e.g. KA01AB1234)" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
        </div>
        <button type="submit" className="px-5 py-2.5 bg-[#C8321A] hover:bg-[#A92813] text-white text-sm font-medium rounded-lg">
          Activate rider profile
        </button>
      </form>
    );
  }

  const activeDrops = myDeliveries.filter((o) => ['picked_up', 'out_for_delivery'].includes(o.status));
  const completedDrops = myDeliveries.filter((o) => o.status === 'delivered');

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E6E6E3]">
        <div>
          <h3 className="text-lg font-semibold text-[#171717]">{partner.name}</h3>
          <p className="text-xs text-[#5C5C58] mt-0.5 capitalize">
            {partner.vehicleType} ({partner.vehicleNumber || 'No plate'}) · Zone PIN {partner.zonePinCode} · {partner.isVerified ? 'Verified rider' : 'Verification pending'}
          </p>
        </div>
        <button
          onClick={async () => {
            await saveDeliveryPartnerProfile(
              userId,
              {
                name: partner.name,
                phone: partner.phone,
                vehicleType: partner.vehicleType,
                vehicleNumber: partner.vehicleNumber,
                zonePinCode: partner.zonePinCode,
                isAvailable: !partner.isAvailable,
              },
              partner,
            );
            await onRefresh();
          }}
          className={`px-4 py-2 text-xs font-medium border rounded-lg ${
            partner.isAvailable ? 'border-[#156F4A] text-[#156F4A] bg-[#156F4A]/5' : 'border-[#E6E6E3] text-[#5C5C58]'
          }`}
        >
          {partner.isAvailable ? 'On duty · accepting pickups' : 'Offline'}
        </button>
      </div>

      {notice && (
        <div className="py-2.5 px-4 border border-[#E6E6E3] bg-white rounded-lg text-xs flex justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="text-[#5C5C58]">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6E6E3] rounded-xl p-5">
          <p className="text-xs text-[#5C5C58]">Total earnings</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{formatInr(partner.totalEarningsInr)}</p>
        </div>
        <div className="bg-white border border-[#E6E6E3] rounded-xl p-5">
          <p className="text-xs text-[#5C5C58]">Completed deliveries</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{partner.totalDeliveries}</p>
        </div>
        <div className="bg-white border border-[#E6E6E3] rounded-xl p-5">
          <p className="text-xs text-[#5C5C58]">Active drop-offs</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{activeDrops.length}</p>
        </div>
        <div className="bg-white border border-[#E6E6E3] rounded-xl p-5">
          <p className="text-xs text-[#5C5C58]">Ready for pickup</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{availableOrders.length}</p>
        </div>
      </div>

      <section className="space-y-4">
        <h4 className="text-base font-semibold text-[#171717]">Active assignments</h4>
        {activeDrops.length === 0 ? (
          <p className="text-sm text-[#5C5C58] py-8 bg-white border border-[#E6E6E3] rounded-xl text-center">
            No active deliveries right now.
          </p>
        ) : (
          activeDrops.map((order) => (
            <div key={order.id} className="bg-white border border-[#E6E6E3] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#5C5C58] tabular-nums">{order.orderNumber} · {ORDER_STATUS_LABEL[order.status]}</p>
                <p className="text-sm font-semibold text-[#171717] mt-1">{order.restaurantName} → {order.deliveryAddress}</p>
                <p className="text-xs text-[#5C5C58] mt-1">
                  PIN {order.pinCode} · Earning: <span className="font-mono text-[#156F4A]">{formatInr(order.deliveryEarningInr)}</span>
                  {order.paymentMethod === 'COD' ? ` · Collect COD ${formatInr(order.totalInr)}` : ' · Prepaid'}
                </p>
              </div>
              <div className="flex gap-2">
                {order.status === 'picked_up' && (
                  <button
                    onClick={() => updateOrderStatus(order.id, 'out_for_delivery')}
                    className="px-4 py-2 text-xs font-medium bg-[#171717] text-white rounded-lg"
                  >
                    Mark out for delivery
                  </button>
                )}
                {order.status === 'out_for_delivery' && (
                  <button
                    onClick={async () => {
                      await markOrderDelivered(
                        order.id,
                        partner.userId,
                        partner.totalDeliveries,
                        partner.totalEarningsInr,
                        order.deliveryEarningInr,
                      );
                      await onRefresh();
                      setNotice(`Order ${order.orderNumber} delivered! +${formatInr(order.deliveryEarningInr)} credited.`);
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#156F4A] text-white rounded-lg"
                  >
                    Complete delivery
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </section>

      <section className="space-y-4">
        <h4 className="text-base font-semibold text-[#171717]">Ready for pickup queue</h4>
        {availableOrders.length === 0 ? (
          <p className="text-sm text-[#5C5C58] py-8 bg-white border border-[#E6E6E3] rounded-xl text-center">
            No orders awaiting pickup right now.
          </p>
        ) : (
          availableOrders.map((order) => (
            <div key={order.id} className="bg-white border border-[#E6E6E3] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#5C5C58] tabular-nums">{order.orderNumber} · {formatOrderTimestamp(order.createdAt)}</p>
                <p className="text-sm font-semibold text-[#171717] mt-1">{order.restaurantName} → PIN {order.pinCode}</p>
                <p className="text-xs text-[#5C5C58] mt-1">
                  Rider payout: <span className="font-mono font-medium text-[#171717]">{formatInr(order.deliveryEarningInr)}</span>
                </p>
              </div>
              <button
                onClick={async () => {
                  await claimOrderForDelivery(order.id, partner.userId, partner.name);
                  await onRefresh();
                  setNotice(`Accepted pickup for ${order.orderNumber}.`);
                }}
                className="px-4 py-2 text-xs font-medium bg-[#C8321A] hover:bg-[#A92813] text-white rounded-lg"
              >
                Accept &amp; pick up
              </button>
            </div>
          ))
        )}
      </section>

      {completedDrops.length > 0 && (
        <section className="space-y-3">
          <h4 className="text-base font-semibold text-[#171717]">Completed deliveries</h4>
          <div className="bg-white border border-[#E6E6E3] rounded-xl divide-y divide-[#E6E6E3] px-5">
            {completedDrops.map((order) => (
              <div key={order.id} className="py-3.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-mono text-xs text-[#5C5C58] mr-2">{order.orderNumber}</span>
                  <span className="text-[#171717]">{order.restaurantName}</span>
                </div>
                <span className="font-mono tabular-nums text-[#156F4A]">+{formatInr(order.deliveryEarningInr)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
