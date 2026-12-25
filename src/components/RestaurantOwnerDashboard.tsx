import { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import type { MenuItem, Order, Restaurant, SpiceLevel, SubscriptionTier } from '../types';
import { ORDER_STATUS_LABEL } from '../types';
import { IMAGES } from '../data/seedCatalog';
import { formatInr, formatOrderTimestamp, isValidIndianPinCode } from '../utils/format';
import {
  addMenuItem,
  deleteMenuItem,
  fetchOwnerRestaurantMenu,
  registerRestaurant,
  toggleMenuItemAvailability,
  updateOrderStatus,
  updateRestaurantByOwner,
} from '../services/firestoreService';

interface RestaurantOwnerDashboardProps {
  userId: string;
  isAdminUser: boolean;
  restaurants: Restaurant[];
  orders: Order[];
  onRefresh: () => Promise<void>;
}

export function RestaurantOwnerDashboard({
  userId,
  isAdminUser,
  restaurants,
  orders,
  onRefresh,
}: RestaurantOwnerDashboardProps) {
  const [selectedRestId, setSelectedRestId] = useState<string>(restaurants[0]?.id || '');
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tab, setTab] = useState<'orders' | 'menu' | 'analytics' | 'register'>(
    restaurants.length > 0 ? 'orders' : 'register',
  );
  const [notice, setNotice] = useState('');

  // New Restaurant form
  const [rName, setRName] = useState('');
  const [rCuisine, setRCuisine] = useState('North Indian');
  const [rDesc, setRDesc] = useState('');
  const [rCity, setRCity] = useState('Bengaluru');
  const [rLocality, setRLocality] = useState('Indiranagar');
  const [rPin, setRPin] = useState('560038');
  const [rFssai, setRFssai] = useState('');
  const [rGst, setRGst] = useState('');
  const [rTier, setRTier] = useState<SubscriptionTier>('growth');
  const [rVegOnly, setRVegOnly] = useState(false);

  // New dish form
  const [dName, setDName] = useState('');
  const [dCategory, setDCategory] = useState('Mains');
  const [dDesc, setDDesc] = useState('');
  const [dPrice, setDPrice] = useState('249');
  const [dVeg, setDVeg] = useState(true);
  const [dSpice, setDSpice] = useState<SpiceLevel>('medium');

  const activeRest = restaurants.find((r) => r.id === selectedRestId) || restaurants[0] || null;

  useEffect(() => {
    if (!activeRest) return;
    setSelectedRestId(activeRest.id);
    fetchOwnerRestaurantMenu(activeRest.id, activeRest.ownerId)
      .then(setMenu)
      .catch(() => setMenu([]));
  }, [activeRest?.id, activeRest?.ownerId]);

  const restOrders = activeRest ? orders.filter((o) => o.restaurantId === activeRest.id) : orders;
  const grossRevenue = restOrders
    .filter((o) => !['rejected', 'cancelled'].includes(o.status))
    .reduce((sum, o) => sum + o.subtotalInr, 0);
  const commissionTotal = restOrders
    .filter((o) => !['rejected', 'cancelled'].includes(o.status))
    .reduce((sum, o) => sum + o.commissionInr, 0);
  const deliveredCount = restOrders.filter((o) => o.status === 'delivered').length;

  const dishVolumeMap: Record<string, number> = {};
  restOrders.forEach((o) => {
    o.items.forEach((it) => {
      dishVolumeMap[it.name] = (dishVolumeMap[it.name] || 0) + it.quantity;
    });
  });
  const chartData = Object.entries(dishVolumeMap)
    .map(([name, qty]) => ({ name: name.slice(0, 14), qty }))
    .slice(0, 6);

  const handleRegisterRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidIndianPinCode(rPin)) {
      setNotice('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    const id = await registerRestaurant(
      userId,
      {
        name: rName,
        cuisine: rCuisine,
        description: rDesc,
        city: rCity,
        locality: rLocality,
        pinCode: rPin,
        fssaiNumber: rFssai,
        gstNumber: rGst,
        imageUrl: IMAGES.tandoor,
        deliveryTimeMin: 30,
        minOrderInr: 199,
        deliveryFeeInr: 30,
        isVegOnly: rVegOnly,
        subscriptionTier: rTier,
      },
      isAdminUser,
    );
    await onRefresh();
    setSelectedRestId(id);
    setRName('');
    setRDesc('');
    setTab('menu');
    setNotice(isAdminUser ? 'Restaurant registered and verified.' : 'Restaurant registered — awaiting platform admin verification.');
  };

  const handleAddDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRest) return;
    await addMenuItem(activeRest.id, activeRest.ownerId, {
      name: dName,
      category: dCategory,
      description: dDesc,
      priceInr: Number(dPrice) || 199,
      isVeg: dVeg,
      isAvailable: true,
      isBestseller: false,
      spiceLevel: dSpice,
      prepTimeMin: 15,
      imageUrl: activeRest.imageUrl,
    });
    const updated = await fetchOwnerRestaurantMenu(activeRest.id, activeRest.ownerId);
    setMenu(updated);
    setDName('');
    setDDesc('');
    setNotice('Menu item added.');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E6E6E3]">
        <div className="flex flex-wrap items-center gap-3">
          {restaurants.length > 0 && (
            <select
              value={activeRest?.id || ''}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="px-3.5 py-2 text-sm font-medium bg-white border border-[#E6E6E3] rounded-lg"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.verificationStatus})
                </option>
              ))}
            </select>
          )}
          {activeRest && (
            <button
              onClick={async () => {
                await updateRestaurantByOwner(activeRest.id, { isOpen: !activeRest.isOpen });
                await onRefresh();
              }}
              className={`px-3.5 py-2 text-xs font-medium border rounded-lg transition-colors ${
                activeRest.isOpen
                  ? 'border-[#156F4A] text-[#156F4A] bg-[#156F4A]/5'
                  : 'border-[#E6E6E3] text-[#5C5C58]'
              }`}
            >
              {activeRest.isOpen ? 'Accepting orders' : 'Kitchen paused'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg">
          {(['orders', 'menu', 'analytics', 'register'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                tab === t ? 'bg-white text-[#171717] shadow-sm' : 'text-[#5C5C58]'
              }`}
            >
              {t === 'register' ? 'Add branch' : t}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="py-2.5 px-4 border border-[#E6E6E3] bg-white rounded-lg text-xs flex justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="text-[#5C5C58]">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Gross order value', value: formatInr(grossRevenue) },
          { label: 'Net payout (after fee)', value: formatInr(grossRevenue - commissionTotal) },
          { label: 'Orders received', value: String(restOrders.length) },
          { label: 'Delivered orders', value: String(deliveredCount) },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E6E6E3] rounded-xl p-5">
            <p className="text-xs text-[#5C5C58]">{kpi.label}</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#171717] mt-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      {tab === 'orders' && (
        <div className="space-y-4">
          {restOrders.length === 0 ? (
            <div className="py-12 text-center bg-white border border-[#E6E6E3] rounded-xl text-sm text-[#5C5C58]">
              No incoming orders for this restaurant yet.
            </div>
          ) : (
            restOrders.map((order) => (
              <div key={order.id} className="bg-white border border-[#E6E6E3] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#5C5C58] tabular-nums">
                    {order.orderNumber} · {formatOrderTimestamp(order.createdAt)} · {order.paymentMethod}
                  </p>
                  <p className="text-sm font-semibold text-[#171717] mt-1">
                    {order.items.map((it) => `${it.quantity}× ${it.name}`).join(', ')}
                  </p>
                  <p className="text-xs text-[#5C5C58] mt-1">
                    Customer: {order.customerName} · PIN {order.pinCode} · Total {formatInr(order.totalInr)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[#171717] mr-2">{ORDER_STATUS_LABEL[order.status]}</span>
                  {order.status === 'placed' && (
                    <>
                      <button
                        onClick={() => updateOrderStatus(order.id, 'confirmed')}
                        className="px-3.5 py-2 text-xs font-medium bg-[#171717] text-white rounded-lg"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => updateOrderStatus(order.id, 'rejected')}
                        className="px-3.5 py-2 text-xs font-medium text-[#C8321A] border border-[#E6E6E3] rounded-lg"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {order.status === 'confirmed' && (
                    <button
                      onClick={() => updateOrderStatus(order.id, 'preparing')}
                      className="px-3.5 py-2 text-xs font-medium bg-[#171717] text-white rounded-lg"
                    >
                      Start preparing
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      onClick={() => updateOrderStatus(order.id, 'ready')}
                      className="px-3.5 py-2 text-xs font-medium bg-[#156F4A] text-white rounded-lg"
                    >
                      Mark ready for pickup
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'menu' && activeRest && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 divide-y divide-[#E6E6E3] bg-white border border-[#E6E6E3] rounded-xl px-5">
            {menu.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#5C5C58]">No dishes added yet.</p>
            ) : (
              menu.map((item) => (
                <div key={item.id} className="py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#171717] truncate">{item.name}</p>
                    <p className="text-xs text-[#5C5C58] font-mono tabular-nums mt-0.5">
                      {item.category} · {formatInr(item.priceInr)} · {item.isVeg ? 'Veg' : 'Non-veg'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={async () => {
                        await toggleMenuItemAvailability(activeRest.id, item.id, !item.isAvailable);
                        setMenu(await fetchOwnerRestaurantMenu(activeRest.id, activeRest.ownerId));
                      }}
                      className={`px-3 py-1 text-xs border rounded-lg ${
                        item.isAvailable ? 'border-[#156F4A] text-[#156F4A]' : 'border-[#E6E6E3] text-[#5C5C58]'
                      }`}
                    >
                      {item.isAvailable ? 'In stock' : 'Sold out'}
                    </button>
                    <button
                      onClick={async () => {
                        await deleteMenuItem(activeRest.id, item.id);
                        setMenu(await fetchOwnerRestaurantMenu(activeRest.id, activeRest.ownerId));
                      }}
                      className="p-1.5 text-[#5C5C58] hover:text-[#C8321A]"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddDish} className="lg:col-span-5 bg-white border border-[#E6E6E3] rounded-xl p-6 space-y-4 h-fit">
            <h3 className="text-base font-semibold text-[#171717]">Add menu dish</h3>
            <input value={dName} onChange={(e) => setDName(e.target.value)} required placeholder="Dish name" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <input value={dCategory} onChange={(e) => setDCategory(e.target.value)} required placeholder="Category" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
              <input type="number" min={1} value={dPrice} onChange={(e) => setDPrice(e.target.value)} required placeholder="Price (INR)" className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            </div>
            <textarea rows={2} value={dDesc} onChange={(e) => setDDesc(e.target.value)} placeholder="Short dish description" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <select value={dSpice} onChange={(e) => setDSpice(e.target.value as SpiceLevel)} className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg">
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
              </select>
              <label className="flex items-center gap-2 text-sm text-[#171717]">
                <input type="checkbox" checked={dVeg} onChange={(e) => setDVeg(e.target.checked)} />
                Vegetarian
              </label>
            </div>
            <button type="submit" className="w-full py-2.5 bg-[#171717] text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" />
              Add dish
            </button>
          </form>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="bg-white border border-[#E6E6E3] rounded-xl p-6">
          <h3 className="text-base font-semibold text-[#171717] mb-1">Popular dishes by order quantity</h3>
          <p className="text-xs text-[#5C5C58] mb-6">
            Plan: <span className="capitalize font-medium text-[#171717]">{activeRest?.subscriptionTier || 'standard'}</span> · Platform commission: <span className="font-mono">{activeRest?.commissionRate ?? 15}%</span>
          </p>
          {chartData.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#5C5C58]">Chart populates as customers place orders.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="qty" fill="#C8321A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {tab === 'register' && (
        <form onSubmit={handleRegisterRestaurant} className="bg-white border border-[#E6E6E3] rounded-xl p-6 max-w-2xl space-y-4">
          <h3 className="text-lg font-semibold text-[#171717]">Register restaurant or new branch</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input value={rName} onChange={(e) => setRName(e.target.value)} required placeholder="Restaurant name" className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <input value={rCuisine} onChange={(e) => setRCuisine(e.target.value)} required placeholder="Primary cuisine" className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
          </div>
          <textarea rows={2} value={rDesc} onChange={(e) => setRDesc(e.target.value)} required minLength={5} placeholder="Kitchen story & signature dishes" className="w-full px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={rCity} onChange={(e) => setRCity(e.target.value)} required placeholder="City" className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <input value={rLocality} onChange={(e) => setRLocality(e.target.value)} required placeholder="Locality" className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg" />
            <input value={rPin} onChange={(e) => setRPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} placeholder="PIN Code" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input value={rFssai} onChange={(e) => setRFssai(e.target.value)} placeholder="FSSAI Lic. No." className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            <input value={rGst} onChange={(e) => setRGst(e.target.value)} placeholder="GSTIN" className="px-3 py-2 text-sm font-mono border border-[#E6E6E3] rounded-lg" />
            <select value={rTier} onChange={(e) => setRTier(e.target.value as SubscriptionTier)} className="px-3 py-2 text-sm border border-[#E6E6E3] rounded-lg">
              <option value="standard">Standard Plan (₹0/mo)</option>
              <option value="growth">Growth Plan (₹1,999/mo)</option>
              <option value="enterprise">Enterprise Plan (₹4,999/mo)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-[#171717]">
            <input type="checkbox" checked={rVegOnly} onChange={(e) => setRVegOnly(e.target.checked)} />
            Pure vegetarian kitchen
          </label>
          <button type="submit" className="px-5 py-2.5 bg-[#C8321A] hover:bg-[#A92813] text-white text-sm font-medium rounded-lg">
            Submit restaurant for verification
          </button>
        </form>
      )}
    </div>
  );
}
