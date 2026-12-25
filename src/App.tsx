import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Heart, MapPin, Search, ShoppingBag, Star } from 'lucide-react';
import { ADMIN_EMAIL, auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  IMAGES,
  INDIAN_LOCALITIES,
  STARTER_COUPONS,
  STARTER_MENUS,
  STARTER_RESTAURANTS,
} from './data/seedCatalog';
import {
  ensureUserProfile,
  fetchActiveCoupons,
  fetchOwnerRestaurants,
  fetchRestaurantMenu,
  fetchVerifiedRestaurants,
  placeOrder,
  updateUserProfileFields,
} from './services/firestoreService';
import type {
  CartItem,
  Coupon,
  DeliveryPartner,
  MenuItem,
  Order,
  PaymentMethod,
  Restaurant,
  UserProfile,
} from './types';
import { formatInr, generateOrderNumber } from './utils/format';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SafeImage } from './components/SafeImage';
import { RestaurantDetailView } from './components/RestaurantDetailView';
import { CartDrawer } from './components/CartDrawer';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { RestaurantOwnerDashboard } from './components/RestaurantOwnerDashboard';
import { DeliveryPartnerDashboard } from './components/DeliveryPartnerDashboard';
import { AdminDashboard } from './components/AdminDashboard';

type ViewMode = 'discover' | 'restaurant' | 'orders' | 'saved' | 'workspaces';
type WorkspaceTab = 'owner' | 'delivery' | 'admin';

const CART_STORAGE_KEY = 'bitebuddy_cart_v1';

function readInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CartItem[]) : [];
  } catch {
    return [];
  }
}

function BiteBuddyApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [view, setView] = useState<ViewMode>('discover');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('owner');
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<MenuItem[]>([]);

  const [restaurants, setRestaurants] = useState<Restaurant[]>(STARTER_RESTAURANTS as Restaurant[]);
  const [isCatalogLive, setIsCatalogLive] = useState(false);
  const [coupons, setCoupons] = useState<Coupon[]>(STARTER_COUPONS as Coupon[]);

  const [searchQuery, setSearchQuery] = useState('');
  const [pinFilter, setPinFilter] = useState('');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg'>('all');
  const [cuisineFilter, setCuisineFilter] = useState('All');

  const [cart, setCart] = useState<CartItem[]>(readInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');

  // Role-scoped live Firestore data
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [ownerRestaurants, setOwnerRestaurants] = useState<Restaurant[]>([]);
  const [ownerOrders, setOwnerOrders] = useState<Order[]>([]);
  const [deliveryPartner, setDeliveryPartner] = useState<DeliveryPartner | null>(null);
  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [myDeliveries, setMyDeliveries] = useState<Order[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);

  const isAdminUser = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? '' : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart]);

  const loadPublicCatalog = useCallback(async () => {
    try {
      const [liveRests, liveCoupons] = await Promise.all([
        fetchVerifiedRestaurants(),
        fetchActiveCoupons(),
      ]);
      if (liveRests.length > 0) {
        setRestaurants(liveRests);
        setIsCatalogLive(true);
      } else {
        setRestaurants(STARTER_RESTAURANTS as Restaurant[]);
        setIsCatalogLive(false);
      }
      if (liveCoupons.length > 0) {
        setCoupons(liveCoupons);
      }
    } catch {
      setRestaurants(STARTER_RESTAURANTS as Restaurant[]);
      setIsCatalogLive(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicCatalog();
  }, [loadPublicCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        try {
          const p = await ensureUserProfile(
            fbUser.uid,
            fbUser.displayName || 'Customer',
            fbUser.email || '',
          );
          setProfile(p);
        } catch {
          setProfile(null);
        }
      } else {
        setProfile(null);
        setCustomerOrders([]);
        setOwnerRestaurants([]);
        setOwnerOrders([]);
        setDeliveryPartner(null);
        setReadyOrders([]);
        setMyDeliveries([]);
        setAdminOrders([]);
      }
    });
    return unsub;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const p = await ensureUserProfile(user.uid, user.displayName || 'Customer', user.email || '');
    setProfile(p);
  }, [user]);

  const refreshOwnerAndPartner = useCallback(async () => {
    if (!user) return;
    try {
      const rests = await fetchOwnerRestaurants(user.uid);
      setOwnerRestaurants(rests);
      const dpSnap = await getDoc(doc(db, 'deliveryPartners', user.uid));
      setDeliveryPartner(dpSnap.exists() ? (dpSnap.data() as DeliveryPartner) : null);
    } catch {
      // Non-fatal refresh
    }
  }, [user]);

  useEffect(() => {
    if (!authReady || !user) return;
    void refreshOwnerAndPartner();
  }, [authReady, user, refreshOwnerAndPartner]);

  // Real-time Customer Orders listener
  useEffect(() => {
    if (!authReady || !user) return;
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', user.uid),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Order);
        rows.sort((a, b) => {
          const at = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          const bt = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          return bt - at;
        });
        setCustomerOrders(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );
    return unsub;
  }, [authReady, user]);

  // Real-time Owner Orders listener (active when viewing workspaces -> owner)
  useEffect(() => {
    if (!authReady || !user || view !== 'workspaces' || workspaceTab !== 'owner') return;
    const q = query(
      collection(db, 'orders'),
      where('restaurantOwnerId', '==', user.uid),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Order);
        rows.sort((a, b) => {
          const at = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          const bt = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          return bt - at;
        });
        setOwnerOrders(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );
    return unsub;
  }, [authReady, user, view, workspaceTab]);

  // Real-time Delivery Partner listeners (ready queue + assigned drops)
  useEffect(() => {
    if (!authReady || !user || view !== 'workspaces' || workspaceTab !== 'delivery') return;
    const readyQ = query(
      collection(db, 'orders'),
      where('status', '==', 'ready'),
      where('deliveryPartnerId', '==', ''),
      limit(30),
    );
    const myQ = query(
      collection(db, 'orders'),
      where('deliveryPartnerId', '==', user.uid),
      limit(40),
    );
    const unsub1 = onSnapshot(
      readyQ,
      (snap) => setReadyOrders(snap.docs.map((d) => d.data() as Order)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
    const unsub2 = onSnapshot(
      myQ,
      (snap) => setMyDeliveries(snap.docs.map((d) => d.data() as Order)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
    return () => {
      unsub1();
      unsub2();
    };
  }, [authReady, user, view, workspaceTab]);

  // Real-time Admin Orders listener
  useEffect(() => {
    if (!authReady || !user || !isAdminUser || view !== 'workspaces' || workspaceTab !== 'admin') return;
    const q = query(collection(db, 'orders'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Order);
        rows.sort((a, b) => {
          const at = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          const bt = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
          return bt - at;
        });
        setAdminOrders(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
    return unsub;
  }, [authReady, user, isAdminUser, view, workspaceTab]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in to BiteBuddy.');
    } catch {
      showToast('Sign-in was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Signed out.');
  };

  const openRestaurant = async (rest: Restaurant) => {
    setSelectedRestaurant(rest);
    setView('restaurant');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (rest.isLive) {
      try {
        const liveMenu = await fetchRestaurantMenu(rest.id);
        setSelectedMenu(liveMenu.length > 0 ? liveMenu : (STARTER_MENUS[rest.id] as MenuItem[]) || []);
      } catch {
        setSelectedMenu((STARTER_MENUS[rest.id] as MenuItem[]) || []);
      }
    } else {
      setSelectedMenu((STARTER_MENUS[rest.id] as MenuItem[]) || []);
    }
  };

  const handleToggleSave = async (restaurantId: string) => {
    if (!user || !profile) {
      await handleSignIn();
      return;
    }
    const exists = profile.savedRestaurantIds.includes(restaurantId);
    const next = exists
      ? profile.savedRestaurantIds.filter((id) => id !== restaurantId)
      : [...profile.savedRestaurantIds, restaurantId];
    await updateUserProfileFields(user.uid, { savedRestaurantIds: next });
    setProfile({ ...profile, savedRestaurantIds: next });
    showToast(exists ? 'Removed from saved restaurants.' : 'Saved to your wishlist.');
  };

  const handleAddToCart = (item: MenuItem, customizationSummary: string, extraPriceInr: number) => {
    if (!selectedRestaurant) return;
    if (cart.length > 0 && cart[0].restaurantId !== selectedRestaurant.id) {
      setCart([
        {
          cartKey: `${item.id}:${customizationSummary}`,
          itemId: item.id,
          restaurantId: selectedRestaurant.id,
          restaurantName: selectedRestaurant.name,
          restaurantOwnerId: selectedRestaurant.ownerId,
          commissionRate: selectedRestaurant.commissionRate,
          deliveryFeeInr: selectedRestaurant.deliveryFeeInr,
          name: item.name,
          priceInr: item.priceInr,
          unitPriceInr: item.priceInr + extraPriceInr,
          quantity: 1,
          isVeg: item.isVeg,
          customizationSummary,
        },
      ]);
      showToast(`Started new bag from ${selectedRestaurant.name}.`);
      return;
    }
    const cartKey = `${item.id}:${customizationSummary}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = { ...clone[idx], quantity: clone[idx].quantity + 1 };
        return clone;
      }
      return [
        ...prev,
        {
          cartKey,
          itemId: item.id,
          restaurantId: selectedRestaurant.id,
          restaurantName: selectedRestaurant.name,
          restaurantOwnerId: selectedRestaurant.ownerId,
          commissionRate: selectedRestaurant.commissionRate,
          deliveryFeeInr: selectedRestaurant.deliveryFeeInr,
          name: item.name,
          priceInr: item.priceInr,
          unitPriceInr: item.priceInr + extraPriceInr,
          quantity: 1,
          isVeg: item.isVeg,
          customizationSummary,
        },
      ];
    });
    showToast(`Added ${item.name} to bag.`);
  };

  const handleUpdateQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => (it.cartKey === cartKey ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0),
    );
  };

  const handlePlaceOrder = async (payload: {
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
  }) => {
    if (!user || cart.length === 0) return;
    const head = cart[0];
    const commissionInr = Math.round((payload.subtotalInr * head.commissionRate) / 100);
    const deliveryEarningInr = Math.max(35, Math.round(head.deliveryFeeInr * 1.1));
    await placeOrder({
      orderNumber: generateOrderNumber(),
      customerId: user.uid,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      restaurantId: head.restaurantId,
      restaurantName: head.restaurantName,
      restaurantOwnerId: head.restaurantOwnerId,
      deliveryPartnerId: '',
      deliveryPartnerName: '',
      items: cart.map((c) => ({
        itemId: c.itemId,
        name: c.name,
        unitPriceInr: c.unitPriceInr,
        quantity: c.quantity,
        isVeg: c.isVeg,
        customizationSummary: c.customizationSummary,
      })),
      subtotalInr: payload.subtotalInr,
      discountInr: payload.discountInr,
      couponCode: payload.couponCode,
      gstInr: payload.gstInr,
      deliveryFeeInr: payload.deliveryFeeInr,
      totalInr: payload.totalInr,
      commissionInr,
      deliveryEarningInr,
      paymentMethod: payload.paymentMethod,
      paymentRef: payload.paymentRef,
      paymentStatus: payload.paymentMethod === 'COD' ? 'pending' : 'paid',
      status: 'placed',
      deliveryAddress: payload.deliveryAddress,
      pinCode: payload.pinCode,
      deliveryNote: payload.deliveryNote,
      refundStatus: 'none',
      refundReason: '',
      ratingSubmitted: false,
    });
    setCart([]);
    setView('orders');
    showToast('Order placed! Follow live updates on your order tracker.');
  };

  const cuisines = useMemo(
    () => ['All', ...Array.from(new Set(restaurants.map((r) => r.cuisine)))],
    [restaurants],
  );

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (vegFilter === 'veg' && !r.isVegOnly) return false;
      if (cuisineFilter !== 'All' && r.cuisine !== cuisineFilter) return false;
      if (pinFilter && !r.pinCode.startsWith(pinFilter) && !r.city.toLowerCase().includes(pinFilter.toLowerCase())) {
        return false;
      }
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.cuisine.toLowerCase().includes(q) &&
        !r.locality.toLowerCase().includes(q) &&
        !r.city.toLowerCase().includes(q) &&
        !r.pinCode.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [restaurants, searchQuery, pinFilter, vegFilter, cuisineFilter]);

  const savedRestaurants = useMemo(
    () => restaurants.filter((r) => profile?.savedRestaurantIds.includes(r.id)),
    [restaurants, profile],
  );

  const cartCount = cart.reduce((sum, it) => sum + it.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#171717]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E6E6E3]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            onClick={() => setView('discover')}
            className="font-display text-xl font-bold tracking-tight text-[#171717] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#171717]"
          >
            BiteBuddy
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C5C58]" aria-label="Main navigation">
            <button
              onClick={() => setView('discover')}
              className={`hover:text-[#171717] transition-colors whitespace-nowrap shrink-0 ${
                view === 'discover' || view === 'restaurant' ? 'text-[#171717] underline underline-offset-8 decoration-2 decoration-[#C8321A]' : ''
              }`}
            >
              Discover
            </button>
            <button
              onClick={() => setView('orders')}
              className={`hover:text-[#171717] transition-colors whitespace-nowrap shrink-0 ${
                view === 'orders' ? 'text-[#171717] underline underline-offset-8 decoration-2 decoration-[#C8321A]' : ''
              }`}
            >
              Orders
            </button>
            <button
              onClick={() => setView('saved')}
              className={`hover:text-[#171717] transition-colors whitespace-nowrap shrink-0 ${
                view === 'saved' ? 'text-[#171717] underline underline-offset-8 decoration-2 decoration-[#C8321A]' : ''
              }`}
            >
              Saved
            </button>
            <button
              onClick={() => setView('workspaces')}
              className={`hover:text-[#171717] transition-colors whitespace-nowrap shrink-0 ${
                view === 'workspaces' ? 'text-[#171717] underline underline-offset-8 decoration-2 decoration-[#C8321A]' : ''
              }`}
            >
              Workspaces
            </button>
            {user ? (
              <button
                onClick={handleSignOut}
                className="hover:text-[#171717] transition-colors whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            ) : (
              <button
                onClick={handleSignIn}
                className="hover:text-[#171717] transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}
          </nav>

          <button
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#171717] hover:bg-[#333333] text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bag{cartCount > 0 ? ` (${cartCount})` : ''}</span>
          </button>
        </div>
      </header>

      {/* Mobile navigation strip below header when on small screens */}
      <div className="md:hidden border-b border-[#E6E6E3] bg-white px-4 py-2 flex items-center justify-between text-xs font-medium text-[#5C5C58] overflow-x-auto gap-4">
        <button onClick={() => setView('discover')} className={view === 'discover' ? 'text-[#171717]' : ''}>Discover</button>
        <button onClick={() => setView('orders')} className={view === 'orders' ? 'text-[#171717]' : ''}>Orders</button>
        <button onClick={() => setView('saved')} className={view === 'saved' ? 'text-[#171717]' : ''}>Saved</button>
        <button onClick={() => setView('workspaces')} className={view === 'workspaces' ? 'text-[#171717]' : ''}>Workspaces</button>
        {user ? (
          <button onClick={handleSignOut}>Sign out</button>
        ) : (
          <button onClick={handleSignIn}>Sign in</button>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#171717] text-white px-5 py-2.5 rounded-lg text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}

      <main className="flex-1">
        {view === 'discover' && (
          <>
            {/* Section 1: Editorial Split Hero */}
            <section className="max-w-6xl mx-auto px-6 pt-10 pb-14">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between py-2">
                  <div>
                    <p className="text-xs font-medium text-[#C8321A] mb-3">
                      Direct kitchen ordering · Bengaluru, Mumbai, Hyderabad &amp; Delhi
                    </p>
                    <h1
                      className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#171717] leading-[1.08]"
                      style={{ textWrap: 'balance' }}
                    >
                      Freshly cooked Indian meals, delivered live from kitchen to gate.
                    </h1>
                    <p className="text-base text-[#5C5C58] mt-5 max-w-lg leading-relaxed">
                      Discover verified neighbourhood kitchens, customize spice and portion options, pay with UPI, cards, or Cash on Delivery, and follow every order step in real time.
                    </p>
                  </div>

                  <div className="mt-8 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[#7A7872] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search biryani, dosa, kitchen, or locality"
                          className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                        />
                      </div>
                      <select
                        value={pinFilter}
                        onChange={(e) => setPinFilter(e.target.value)}
                        aria-label="Filter by delivery city or PIN code"
                        className="px-3.5 py-3 text-sm bg-white border border-[#E6E6E3] rounded-lg focus:outline-none focus:border-[#171717]"
                      >
                        <option value="">All locations</option>
                        {INDIAN_LOCALITIES.map((loc) => (
                          <option key={loc.pinCode} value={loc.pinCode}>
                            {loc.locality} ({loc.pinCode})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-[#5C5C58]">
                      <span>Try offer <span className="font-mono font-semibold text-[#171717]">WELCOME50</span> for ₹120 off</span>
                      <span aria-hidden="true">·</span>
                      <span>Free delivery above ₹699</span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 relative rounded-2xl overflow-hidden bg-[#1C1C1A] min-h-[300px]">
                  <SafeImage
                    src={IMAGES.hero}
                    alt="Modern Indian dining spread with saffron biryani, tandoori paneer tikka, and garlic naan"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-6">
                    <p className="text-xs text-white/80">Featured today</p>
                    <p className="text-base font-semibold text-white mt-0.5">
                      Handi dum biryanis, sourdough naan &amp; stone-ground tiffins
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Restaurant Collection Grid */}
            <section className="max-w-6xl mx-auto px-6 py-10 border-t border-[#E6E6E3]">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
                <div>
                  <h2 className="text-2xl font-semibold text-[#171717] tracking-tight">Verified kitchens</h2>
                  <p className="text-xs text-[#5C5C58] mt-1">
                    {filteredRestaurants.length} {filteredRestaurants.length === 1 ? 'restaurant' : 'restaurants'} ready to order
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg overflow-x-auto">
                    {cuisines.slice(0, 5).map((c) => (
                      <button
                        key={c}
                        onClick={() => setCuisineFilter(c)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          cuisineFilter === c
                            ? 'bg-white text-[#171717] shadow-sm'
                            : 'text-[#5C5C58] hover:text-[#171717]'
                        }`}
                      >
                        {c === 'North Indian & Tandoor' ? 'Tandoor' : c === 'Hyderabadi Biryani' ? 'Biryani' : c}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setVegFilter((v) => (v === 'veg' ? 'all' : 'veg'))}
                    className={`px-3.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      vegFilter === 'veg'
                        ? 'border-[#156F4A] bg-[#156F4A] text-white'
                        : 'border-[#E6E6E3] bg-white text-[#171717] hover:border-[#156F4A]'
                    }`}
                  >
                    Pure veg
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
                {filteredRestaurants.map((rest) => {
                  const saved = profile?.savedRestaurantIds.includes(rest.id) ?? false;
                  return (
                    <article
                      key={rest.id}
                      onClick={() => openRestaurant(rest)}
                      className="group cursor-pointer flex flex-col"
                    >
                      <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#F1F0EC] mb-4">
                        <SafeImage
                          src={rest.imageUrl}
                          alt={rest.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleSave(rest.id);
                          }}
                          aria-label={saved ? `Remove ${rest.name} from wishlist` : `Save ${rest.name}`}
                          className="absolute top-3 right-3 p-2 bg-white/90 hover:bg-white rounded-lg text-[#171717] transition-colors"
                        >
                          <Heart className="w-4 h-4" fill={saved ? '#C8321A' : 'none'} stroke={saved ? '#C8321A' : 'currentColor'} />
                        </button>
                      </div>

                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[#171717] truncate group-hover:text-[#C8321A] transition-colors">
                            {rest.name}
                          </h3>
                          <p className="text-xs text-[#5C5C58] mt-1 truncate">
                            {rest.cuisine} · {rest.locality}
                            {rest.isVegOnly ? ' · Pure Veg' : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#171717] tabular-nums shrink-0 mt-0.5">
                          <Star className="w-3.5 h-3.5 text-[#156F4A] fill-[#156F4A]" />
                          {rest.rating > 0 ? rest.rating.toFixed(1) : 'New'}
                        </span>
                      </div>

                      <div className="mt-3 pt-3 border-t border-[#E6E6E3] flex items-center justify-between text-xs text-[#5C5C58] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {rest.deliveryTimeMin} min · PIN {rest.pinCode}
                        </span>
                        <span className="font-mono text-[#171717]">Min {formatInr(rest.minOrderInr)}</span>
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredRestaurants.length === 0 && (
                <div className="py-16 text-center border border-[#E6E6E3] bg-white rounded-xl">
                  <p className="text-sm text-[#5C5C58]">No kitchens match your current filters.</p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setPinFilter('');
                      setVegFilter('all');
                      setCuisineFilter('All');
                    }}
                    className="mt-3 text-xs font-medium text-[#C8321A] underline"
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </section>

            {/* Section 3: Platform Model & Partner Callout */}
            <section className="max-w-6xl mx-auto px-6 py-16 border-t border-[#E6E6E3]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
                <div>
                  <p className="text-xs font-mono text-[#5C5C58] mb-2">01. Restaurants</p>
                  <h3 className="text-lg font-semibold text-[#171717]">Manage live orders &amp; menus</h3>
                  <p className="text-sm text-[#5C5C58] mt-2 leading-relaxed">
                    Accept incoming orders, update kitchen prep stages, control dish availability, and review dish-level demand on Standard, Growth, or Enterprise plans.
                  </p>
                  <button
                    onClick={() => {
                      setWorkspaceTab('owner');
                      setView('workspaces');
                    }}
                    className="mt-4 text-xs font-semibold text-[#C8321A] hover:underline"
                  >
                    Open Restaurant Dashboard →
                  </button>
                </div>

                <div>
                  <p className="text-xs font-mono text-[#5C5C58] mb-2">02. Delivery Fleet</p>
                  <h3 className="text-lg font-semibold text-[#171717]">Pick up ready orders by PIN zone</h3>
                  <p className="text-sm text-[#5C5C58] mt-2 leading-relaxed">
                    View ready kitchen pickups, verify COD collection amounts, progress deliveries to the customer gate, and track cumulative INR payouts.
                  </p>
                  <button
                    onClick={() => {
                      setWorkspaceTab('delivery');
                      setView('workspaces');
                    }}
                    className="mt-4 text-xs font-semibold text-[#C8321A] hover:underline"
                  >
                    Open Delivery Dashboard →
                  </button>
                </div>

                <div>
                  <p className="text-xs font-mono text-[#5C5C58] mb-2">03. Administration</p>
                  <h3 className="text-lg font-semibold text-[#171717]">Verify kitchens &amp; oversee payouts</h3>
                  <p className="text-sm text-[#5C5C58] mt-2 leading-relaxed">
                    Approve restaurant registrations, verify delivery riders, configure commissions and coupons, process refund requests, and resolve disputes.
                  </p>
                  <button
                    onClick={() => {
                      setWorkspaceTab('admin');
                      setView('workspaces');
                    }}
                    className="mt-4 text-xs font-semibold text-[#C8321A] hover:underline"
                  >
                    Open Admin Console →
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {view === 'restaurant' && selectedRestaurant && (
          <RestaurantDetailView
            restaurant={selectedRestaurant}
            menuItems={selectedMenu}
            isSaved={profile?.savedRestaurantIds.includes(selectedRestaurant.id) ?? false}
            onToggleSave={(id) => void handleToggleSave(id)}
            onBack={() => setView('discover')}
            onAddToCart={handleAddToCart}
          />
        )}

        {view === 'orders' && (
          <CustomerOrdersView
            orders={customerOrders}
            profile={profile}
            isAuthenticated={Boolean(user)}
            onSignIn={handleSignIn}
            onProfileUpdated={refreshProfile}
          />
        )}

        {view === 'saved' && (
          <div className="max-w-6xl mx-auto px-6 py-10">
            <h1 className="text-3xl font-semibold text-[#171717] tracking-tight mb-2">Saved restaurants</h1>
            <p className="text-sm text-[#5C5C58] mb-8">Your personal wishlist for quick repeat ordering.</p>
            {!user ? (
              <div className="py-16 text-center bg-white border border-[#E6E6E3] rounded-xl">
                <p className="text-sm text-[#5C5C58] mb-4">Sign in with Google to view your saved kitchens.</p>
                <button onClick={handleSignIn} className="px-5 py-2.5 bg-[#171717] text-white text-sm rounded-lg">
                  Sign in with Google
                </button>
              </div>
            ) : savedRestaurants.length === 0 ? (
              <div className="py-16 text-center bg-white border border-[#E6E6E3] rounded-xl">
                <p className="text-sm text-[#5C5C58]">No saved restaurants yet. Tap the heart icon on any kitchen to save it here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                {savedRestaurants.map((rest) => (
                  <article key={rest.id} onClick={() => openRestaurant(rest)} className="cursor-pointer group">
                    <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#F1F0EC] mb-3">
                      <SafeImage src={rest.imageUrl} alt={rest.name} className="w-full h-full object-cover" />
                    </div>
                    <h3 className="text-base font-semibold text-[#171717] group-hover:text-[#C8321A]">{rest.name}</h3>
                    <p className="text-xs text-[#5C5C58]">{rest.cuisine} · {rest.locality}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'workspaces' && (
          <div className="max-w-6xl mx-auto px-6 py-10">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <h1 className="text-3xl font-semibold text-[#171717] tracking-tight">Partner &amp; Operations Workspaces</h1>
                <p className="text-sm text-[#5C5C58] mt-1">
                  Centralized coordination for restaurants, delivery partners, and platform administrators.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg">
                {(
                  [
                    { key: 'owner', label: 'Restaurant Owner' },
                    { key: 'delivery', label: 'Delivery Partner' },
                    { key: 'admin', label: 'Platform Admin' },
                  ] as { key: WorkspaceTab; label: string }[]
                ).map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setWorkspaceTab(t.key)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      workspaceTab === t.key ? 'bg-white text-[#171717] shadow-sm' : 'text-[#5C5C58] hover:text-[#171717]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {!user ? (
              <div className="py-20 text-center bg-white border border-[#E6E6E3] rounded-xl">
                <h2 className="text-lg font-semibold text-[#171717] mb-2">Sign in to access live operations</h2>
                <p className="text-sm text-[#5C5C58] mb-6 max-w-md mx-auto">
                  All role dashboards sync orders, menus, earnings, and verification statuses directly through Firestore.
                </p>
                <button
                  onClick={handleSignIn}
                  className="px-6 py-2.5 bg-[#171717] text-white text-sm font-medium rounded-lg hover:bg-[#333333]"
                >
                  Sign in with Google
                </button>
              </div>
            ) : workspaceTab === 'owner' ? (
              <RestaurantOwnerDashboard
                userId={user.uid}
                isAdminUser={isAdminUser}
                restaurants={ownerRestaurants}
                orders={ownerOrders}
                onRefresh={async () => {
                  await refreshOwnerAndPartner();
                  await loadPublicCatalog();
                }}
              />
            ) : workspaceTab === 'delivery' ? (
              <DeliveryPartnerDashboard
                userId={user.uid}
                defaultName={profile?.displayName || user.displayName || 'Rider'}
                partner={deliveryPartner}
                availableOrders={readyOrders}
                myDeliveries={myDeliveries}
                onRefresh={refreshOwnerAndPartner}
              />
            ) : (
              <AdminDashboard
                adminUid={user.uid}
                isAdminUser={isAdminUser}
                allOrders={adminOrders}
                onRefreshPublic={async () => {
                  await loadPublicCatalog();
                  await refreshOwnerAndPartner();
                }}
              />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#E6E6E3] bg-white mt-16">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#5C5C58]">
          <p className="font-display font-semibold text-sm text-[#171717]">BiteBuddy</p>
          <p>Prices displayed in Indian Rupee (INR) · 5% GST invoice included at checkout · UPI, Cards, Net Banking &amp; Cash on Delivery</p>
          <p>© {new Date().getFullYear()} BiteBuddy</p>
        </div>
      </footer>

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        coupons={coupons}
        savedAddresses={profile?.addresses ?? []}
        defaultName={profile?.displayName || user?.displayName || ''}
        defaultPhone={profile?.phone || ''}
        isAuthenticated={Boolean(user)}
        isCatalogLive={isCatalogLive}
        onSignIn={handleSignIn}
        onUpdateQty={handleUpdateQty}
        onClearCart={() => setCart([])}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BiteBuddyApp />
    </ErrorBoundary>
  );
}
