import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { STARTER_COUPONS, STARTER_MENUS, STARTER_RESTAURANTS } from '../data/seedCatalog';
import type {
  Complaint,
  ComplaintStatus,
  Coupon,
  DeliveryPartner,
  MenuItem,
  Order,
  OrderStatus,
  RefundStatus,
  Restaurant,
  Review,
  SavedAddress,
  SubscriptionTier,
  UserProfile,
  VerificationStatus,
} from '../types';
import { makeSafeId } from '../utils/format';

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid,
      displayName: (displayName || 'BiteBuddy User').slice(0, 100),
      email: (email || '').slice(0, 160),
      phone: '',
      role: 'customer',
      loyaltyPoints: 0,
      savedRestaurantIds: [],
      addresses: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileFields(
  uid: string,
  updates: Partial<{
    displayName: string;
    phone: string;
    savedRestaurantIds: string[];
    addresses: SavedAddress[];
  }>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) payload.displayName = updates.displayName.slice(0, 100);
    if (updates.phone !== undefined) payload.phone = updates.phone.slice(0, 15);
    if (updates.savedRestaurantIds !== undefined) payload.savedRestaurantIds = updates.savedRestaurantIds.slice(0, 50);
    if (updates.addresses !== undefined) payload.addresses = updates.addresses.slice(0, 5);
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchVerifiedRestaurants(): Promise<Restaurant[]> {
  try {
    const q = query(
      collection(db, 'restaurants'),
      where('verificationStatus', '==', 'verified'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Restaurant), isLive: true }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function fetchAllRestaurantsForAdmin(): Promise<Restaurant[]> {
  try {
    const q = query(collection(db, 'restaurants'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Restaurant), isLive: true }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function fetchOwnerRestaurants(ownerId: string): Promise<Restaurant[]> {
  try {
    const q = query(
      collection(db, 'restaurants'),
      where('ownerId', '==', ownerId),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Restaurant), isLive: true }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function fetchRestaurantMenu(restaurantId: string): Promise<MenuItem[]> {
  const path = `restaurants/${restaurantId}/menuItems`;
  try {
    const q = query(
      collection(db, path),
      where('isAvailable', '==', true),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MenuItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchOwnerRestaurantMenu(restaurantId: string, ownerId: string): Promise<MenuItem[]> {
  const path = `restaurants/${restaurantId}/menuItems`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MenuItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchActiveCoupons(): Promise<Coupon[]> {
  try {
    const q = query(
      collection(db, 'coupons'),
      where('isActive', '==', true),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Coupon);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coupons');
  }
}

export async function fetchAllCouponsAdmin(): Promise<Coupon[]> {
  try {
    const q = query(collection(db, 'coupons'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Coupon);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coupons');
  }
}

export async function fetchRestaurantReviews(restaurantId: string): Promise<Review[]> {
  try {
    const q = query(
      collection(db, 'reviews'),
      where('restaurantId', '==', restaurantId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Review);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }
}

export async function seedStarterCatalogAsAdmin(adminUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    // 5 starter restaurants + 3 starter coupons + 1 meta sentinel = 9 writes in primary batch
    for (const r of STARTER_RESTAURANTS) {
      batch.set(doc(db, 'restaurants', r.id), {
        ...r,
        ownerId: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const c of STARTER_COUPONS) {
      batch.set(doc(db, 'coupons', c.id), {
        ...c,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'meta', 'seedStatus'), {
      seeded: true,
      seededBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Seed menus for each starter restaurant
    const menuBatch = writeBatch(db);
    for (const [restId, items] of Object.entries(STARTER_MENUS)) {
      for (const item of items) {
        menuBatch.set(doc(db, `restaurants/${restId}/menuItems`, item.id), {
          id: item.id,
          restaurantId: item.restaurantId,
          ownerId: adminUid,
          name: item.name,
          category: item.category,
          description: item.description,
          priceInr: item.priceInr,
          isVeg: item.isVeg,
          isAvailable: item.isAvailable,
          isBestseller: item.isBestseller,
          spiceLevel: item.spiceLevel,
          prepTimeMin: item.prepTimeMin,
          imageUrl: item.imageUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await menuBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seedStatus');
  }
}

export async function registerRestaurant(
  ownerId: string,
  input: {
    name: string;
    cuisine: string;
    description: string;
    city: string;
    locality: string;
    pinCode: string;
    fssaiNumber: string;
    gstNumber: string;
    imageUrl: string;
    deliveryTimeMin: number;
    minOrderInr: number;
    deliveryFeeInr: number;
    isVegOnly: boolean;
    subscriptionTier: SubscriptionTier;
  },
  isAdminUser: boolean,
): Promise<string> {
  const id = makeSafeId('rest');
  const path = `restaurants/${id}`;
  try {
    await setDoc(doc(db, 'restaurants', id), {
      id,
      ownerId,
      name: input.name.trim().slice(0, 80),
      cuisine: input.cuisine.trim().slice(0, 60),
      description: input.description.trim().slice(0, 400),
      city: input.city.trim().slice(0, 50),
      locality: input.locality.trim().slice(0, 60),
      pinCode: input.pinCode.trim(),
      fssaiNumber: input.fssaiNumber.trim().slice(0, 20),
      gstNumber: input.gstNumber.trim().slice(0, 20),
      imageUrl: input.imageUrl.slice(0, 300),
      rating: 0,
      reviewCount: 0,
      deliveryTimeMin: Math.min(120, Math.max(10, Number(input.deliveryTimeMin) || 30)),
      minOrderInr: Math.min(5000, Math.max(0, Number(input.minOrderInr) || 199)),
      deliveryFeeInr: Math.min(500, Math.max(0, Number(input.deliveryFeeInr) || 30)),
      isVegOnly: Boolean(input.isVegOnly),
      isOpen: true,
      isPromoted: false,
      commissionRate: 15,
      subscriptionTier: input.subscriptionTier,
      verificationStatus: isAdminUser ? 'verified' : 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRestaurantByOwner(
  restaurantId: string,
  updates: Partial<{
    isOpen: boolean;
    deliveryTimeMin: number;
    minOrderInr: number;
    deliveryFeeInr: number;
    subscriptionTier: SubscriptionTier;
  }>,
): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRestaurantByAdmin(
  restaurantId: string,
  updates: Partial<{
    verificationStatus: VerificationStatus;
    commissionRate: number;
    isPromoted: boolean;
    isOpen: boolean;
  }>,
): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addMenuItem(
  restaurantId: string,
  ownerId: string,
  item: Omit<MenuItem, 'id' | 'restaurantId' | 'ownerId' | 'createdAt' | 'updatedAt' | 'customizations'>,
): Promise<string> {
  const id = makeSafeId('dish');
  const path = `restaurants/${restaurantId}/menuItems/${id}`;
  try {
    await setDoc(doc(db, `restaurants/${restaurantId}/menuItems`, id), {
      id,
      restaurantId,
      ownerId,
      name: item.name.trim().slice(0, 80),
      category: item.category.trim().slice(0, 40),
      description: item.description.trim().slice(0, 300),
      priceInr: Math.max(1, Math.min(25000, Math.round(item.priceInr))),
      isVeg: Boolean(item.isVeg),
      isAvailable: Boolean(item.isAvailable),
      isBestseller: Boolean(item.isBestseller),
      spiceLevel: item.spiceLevel,
      prepTimeMin: Math.max(5, Math.min(120, Math.round(item.prepTimeMin))),
      imageUrl: item.imageUrl.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMenuItemAvailability(
  restaurantId: string,
  itemId: string,
  isAvailable: boolean,
): Promise<void> {
  const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
  try {
    await updateDoc(doc(db, `restaurants/${restaurantId}/menuItems`, itemId), {
      isAvailable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMenuItem(restaurantId: string, itemId: string): Promise<void> {
  const path = `restaurants/${restaurantId}/menuItems/${itemId}`;
  try {
    await deleteDoc(doc(db, `restaurants/${restaurantId}/menuItems`, itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function placeOrder(
  orderData: Omit<Order, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeSafeId('ord');
  const path = `orders/${id}`;
  try {
    await setDoc(doc(db, 'orders', id), {
      ...orderData,
      id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function claimOrderForDelivery(
  orderId: string,
  partnerUid: string,
  partnerName: string,
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      deliveryPartnerId: partnerUid,
      deliveryPartnerName: partnerName.slice(0, 100),
      status: 'picked_up',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markOrderDelivered(
  orderId: string,
  partnerUid: string,
  currentDeliveries: number,
  currentEarnings: number,
  earningToAdd: number,
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', orderId), {
      status: 'delivered',
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'deliveryPartners', partnerUid), {
      totalDeliveries: currentDeliveries + 1,
      totalEarningsInr: currentEarnings + earningToAdd,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function requestOrderRefund(orderId: string, reason: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      refundStatus: 'requested',
      refundReason: reason.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function processRefundByAdmin(
  orderId: string,
  refundStatus: RefundStatus,
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const updates: Record<string, unknown> = {
      refundStatus,
      updatedAt: serverTimestamp(),
    };
    if (refundStatus === 'approved') {
      updates.paymentStatus = 'refunded';
    }
    await updateDoc(doc(db, 'orders', orderId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitOrderReview(
  orderId: string,
  restaurantId: string,
  customerId: string,
  customerName: string,
  rating: number,
  comment: string,
): Promise<void> {
  const id = makeSafeId('rev');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'reviews', id), {
      id,
      orderId,
      customerId,
      customerName: customerName.slice(0, 100),
      restaurantId,
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orders', orderId), {
      ratingSubmitted: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reviews/${id}`);
  }
}

export async function saveDeliveryPartnerProfile(
  uid: string,
  data: {
    name: string;
    phone: string;
    vehicleType: DeliveryPartner['vehicleType'];
    vehicleNumber: string;
    zonePinCode: string;
    isAvailable: boolean;
  },
  existing: DeliveryPartner | null,
): Promise<void> {
  const path = `deliveryPartners/${uid}`;
  try {
    if (existing) {
      await updateDoc(doc(db, 'deliveryPartners', uid), {
        name: data.name.trim().slice(0, 100),
        phone: data.phone.trim().slice(0, 15),
        vehicleType: data.vehicleType,
        vehicleNumber: data.vehicleNumber.trim().slice(0, 20),
        zonePinCode: data.zonePinCode.trim(),
        isAvailable: data.isAvailable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'deliveryPartners', uid), {
        userId: uid,
        name: data.name.trim().slice(0, 100),
        phone: data.phone.trim().slice(0, 15),
        vehicleType: data.vehicleType,
        vehicleNumber: data.vehicleNumber.trim().slice(0, 20),
        zonePinCode: data.zonePinCode.trim(),
        isAvailable: data.isAvailable,
        isVerified: false,
        totalDeliveries: 0,
        totalEarningsInr: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function verifyDeliveryPartnerAdmin(
  partnerUid: string,
  isVerified: boolean,
): Promise<void> {
  const path = `deliveryPartners/${partnerUid}`;
  try {
    await updateDoc(doc(db, 'deliveryPartners', partnerUid), {
      isVerified,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertCouponAdmin(
  coupon: Omit<Coupon, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const code = coupon.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const path = `coupons/${code}`;
  try {
    await setDoc(doc(db, 'coupons', code), {
      id: code,
      code,
      title: coupon.title.trim().slice(0, 80),
      description: coupon.description.trim().slice(0, 200),
      discountType: coupon.discountType,
      discountValue: Math.max(1, Math.min(5000, Math.round(coupon.discountValue))),
      minOrderInr: Math.max(0, Math.min(10000, Math.round(coupon.minOrderInr))),
      maxDiscountInr: Math.max(0, Math.min(5000, Math.round(coupon.maxDiscountInr))),
      isActive: Boolean(coupon.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCouponAdmin(code: string, isActive: boolean): Promise<void> {
  const path = `coupons/${code}`;
  try {
    await updateDoc(doc(db, 'coupons', code), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createComplaint(data: {
  orderId: string;
  orderNumber: string;
  userId: string;
  userName: string;
  restaurantName: string;
  subject: string;
  description: string;
}): Promise<void> {
  const id = makeSafeId('cmp');
  const path = `complaints/${id}`;
  try {
    await setDoc(doc(db, 'complaints', id), {
      id,
      orderId: data.orderId,
      orderNumber: data.orderNumber.slice(0, 24),
      userId: data.userId,
      userName: data.userName.slice(0, 100),
      restaurantName: data.restaurantName.slice(0, 80),
      subject: data.subject.trim().slice(0, 100),
      description: data.description.trim().slice(0, 600),
      status: 'open',
      resolutionNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateComplaintAdmin(
  complaintId: string,
  status: ComplaintStatus,
  resolutionNote: string,
): Promise<void> {
  const path = `complaints/${complaintId}`;
  try {
    await updateDoc(doc(db, 'complaints', complaintId), {
      status,
      resolutionNote: resolutionNote.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllAdminOverview(): Promise<{
  users: UserProfile[];
  partners: DeliveryPartner[];
  complaints: Complaint[];
}> {
  try {
    const [uSnap, pSnap, cSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(50))),
      getDocs(query(collection(db, 'deliveryPartners'), limit(50))),
      getDocs(query(collection(db, 'complaints'), limit(50))),
    ]);
    return {
      users: uSnap.docs.map((d) => d.data() as UserProfile),
      partners: pSnap.docs.map((d) => d.data() as DeliveryPartner),
      complaints: cSnap.docs.map((d) => d.data() as Complaint),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-overview');
  }
}
