export type UserRole = 'customer' | 'owner' | 'delivery' | 'admin';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export type PaymentMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'COD';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type RefundStatus = 'none' | 'requested' | 'approved' | 'rejected';
export type VerificationStatus = 'pending' | 'verified' | 'suspended';
export type SubscriptionTier = 'standard' | 'growth' | 'enterprise';
export type SpiceLevel = 'mild' | 'medium' | 'spicy';
export type VehicleType = 'bike' | 'scooter' | 'ev' | 'bicycle';
export type ComplaintStatus = 'open' | 'investigating' | 'resolved';

export interface SavedAddress {
  id: string;
  label: string;
  line1: string;
  locality: string;
  city: string;
  state: string;
  pinCode: string;
  phone: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  role: UserRole;
  loyaltyPoints: number;
  savedRestaurantIds: string[];
  addresses: SavedAddress[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  cuisine: string;
  description: string;
  city: string;
  locality: string;
  pinCode: string;
  fssaiNumber?: string;
  gstNumber?: string;
  imageUrl: string;
  rating: number;
  reviewCount: number;
  deliveryTimeMin: number;
  minOrderInr: number;
  deliveryFeeInr: number;
  isVegOnly: boolean;
  isOpen: boolean;
  isPromoted: boolean;
  commissionRate: number;
  subscriptionTier: SubscriptionTier;
  verificationStatus: VerificationStatus;
  isLive?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MenuCustomization {
  name: string;
  options: { label: string; addPriceInr: number }[];
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  ownerId: string;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  isVeg: boolean;
  isAvailable: boolean;
  isBestseller: boolean;
  spiceLevel: SpiceLevel;
  prepTimeMin: number;
  imageUrl: string;
  customizations?: MenuCustomization[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  itemId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantOwnerId: string;
  commissionRate: number;
  deliveryFeeInr: number;
  name: string;
  priceInr: number;
  unitPriceInr: number;
  quantity: number;
  isVeg: boolean;
  customizationSummary: string;
}

export interface OrderLineItem {
  itemId: string;
  name: string;
  unitPriceInr: number;
  quantity: number;
  isVeg: boolean;
  customizationSummary: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  restaurantId: string;
  restaurantName: string;
  restaurantOwnerId: string;
  deliveryPartnerId: string;
  deliveryPartnerName: string;
  items: OrderLineItem[];
  subtotalInr: number;
  discountInr: number;
  couponCode: string;
  gstInr: number;
  deliveryFeeInr: number;
  totalInr: number;
  commissionInr: number;
  deliveryEarningInr: number;
  paymentMethod: PaymentMethod;
  paymentRef: string;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  deliveryAddress: string;
  pinCode: string;
  deliveryNote: string;
  refundStatus: RefundStatus;
  refundReason: string;
  ratingSubmitted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  restaurantId: string;
  rating: number;
  comment: string;
  createdAt?: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderInr: number;
  maxDiscountInr: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryPartner {
  userId: string;
  name: string;
  phone: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  zonePinCode: string;
  isAvailable: boolean;
  isVerified: boolean;
  totalDeliveries: number;
  totalEarningsInr: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Complaint {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  userName: string;
  restaurantName: string;
  subject: string;
  description: string;
  status: ComplaintStatus;
  resolutionNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const ORDER_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready for Pickup' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Order Placed',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready for Pickup',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};
