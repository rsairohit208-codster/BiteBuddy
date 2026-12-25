import { useEffect, useState } from 'react';
import { ArrowLeft, Heart, Plus, Star } from 'lucide-react';
import type { MenuItem, Restaurant, Review } from '../types';
import { formatInr, formatOrderTimestamp } from '../utils/format';
import { SafeImage } from './SafeImage';
import { fetchRestaurantReviews } from '../services/firestoreService';

interface RestaurantDetailViewProps {
  restaurant: Restaurant;
  menuItems: MenuItem[];
  isSaved: boolean;
  onToggleSave: (restaurantId: string) => void;
  onBack: () => void;
  onAddToCart: (item: MenuItem, customizationSummary: string, extraPriceInr: number) => void;
}

export function RestaurantDetailView({
  restaurant,
  menuItems,
  isSaved,
  onToggleSave,
  onBack,
  onAddToCart,
}: RestaurantDetailViewProps) {
  const [vegOnly, setVegOnly] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    let active = true;
    fetchRestaurantReviews(restaurant.id)
      .then((rows) => {
        if (active) setReviews(rows);
      })
      .catch(() => {
        if (active) setReviews([]);
      });
    return () => {
      active = false;
    };
  }, [restaurant.id]);

  const categories = ['All', ...Array.from(new Set(menuItems.map((m) => m.category)))];
  const filteredItems = menuItems.filter((item) => {
    if (vegOnly && !item.isVeg) return false;
    if (activeCategory !== 'All' && item.category !== activeCategory) return false;
    return true;
  });

  const openCustomize = (item: MenuItem) => {
    if (!item.customizations || item.customizations.length === 0) {
      onAddToCart(item, '', 0);
      return;
    }
    const defaults: Record<string, number> = {};
    item.customizations.forEach((group) => {
      defaults[group.name] = 0;
    });
    setSelectedOptions(defaults);
    setCustomizingItem(item);
  };

  const confirmCustomize = () => {
    if (!customizingItem || !customizingItem.customizations) return;
    const summaryParts: string[] = [];
    let extra = 0;
    customizingItem.customizations.forEach((group) => {
      const idx = selectedOptions[group.name] ?? 0;
      const opt = group.options[idx];
      if (opt) {
        if (opt.addPriceInr > 0 || idx > 0) summaryParts.push(opt.label);
        extra += opt.addPriceInr;
      }
    });
    onAddToCart(customizingItem, summaryParts.join(', '), extra);
    setCustomizingItem(null);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#5C5C58] hover:text-[#171717] transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        All restaurants
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b border-[#E6E6E3] items-stretch">
        <div className="lg:col-span-5 aspect-[4/3] lg:aspect-auto lg:h-64 rounded-xl overflow-hidden bg-[#F1F0EC]">
          <SafeImage src={restaurant.imageUrl} alt={restaurant.name} className="w-full h-full object-cover" />
        </div>
        <div className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#5C5C58] mb-1.5">
                  {restaurant.cuisine} · {restaurant.locality}, {restaurant.city} · PIN {restaurant.pinCode}
                </p>
                <h1 className="text-3xl font-semibold text-[#171717] tracking-tight" style={{ textWrap: 'balance' }}>
                  {restaurant.name}
                </h1>
              </div>
              <button
                onClick={() => onToggleSave(restaurant.id)}
                className={`p-2.5 border rounded-lg transition-colors shrink-0 ${
                  isSaved
                    ? 'border-[#C8321A] text-[#C8321A] bg-[#C8321A]/5'
                    : 'border-[#E6E6E3] text-[#5C5C58] hover:text-[#171717]'
                }`}
                aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
              >
                <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
            <p className="text-sm text-[#5C5C58] mt-3 max-w-2xl leading-relaxed">{restaurant.description}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 mt-6 border-t border-[#E6E6E3]">
            <div>
              <p className="text-xs text-[#5C5C58]">Rating</p>
              <p className="text-sm font-semibold text-[#171717] tabular-nums flex items-center gap-1 mt-0.5">
                <Star className="w-3.5 h-3.5 text-[#156F4A] fill-[#156F4A]" />
                {restaurant.rating > 0 ? restaurant.rating.toFixed(1) : 'New'} ({restaurant.reviewCount})
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Delivery time</p>
              <p className="text-sm font-semibold text-[#171717] tabular-nums mt-0.5">{restaurant.deliveryTimeMin} min</p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Minimum order</p>
              <p className="text-sm font-semibold text-[#171717] tabular-nums mt-0.5">{formatInr(restaurant.minOrderInr)}</p>
            </div>
            <div>
              <p className="text-xs text-[#5C5C58]">Delivery fee</p>
              <p className="text-sm font-semibold text-[#171717] tabular-nums mt-0.5">
                {formatInr(restaurant.deliveryFeeInr)} · Free ₹699+
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 py-6 border-b border-[#E6E6E3]">
        <div className="flex items-center gap-1 p-1 bg-[#F1F0EC] rounded-lg overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === cat
                  ? 'bg-white text-[#171717] shadow-sm'
                  : 'text-[#5C5C58] hover:text-[#171717]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <button
          onClick={() => setVegOnly((v) => !v)}
          className={`px-3.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            vegOnly
              ? 'border-[#156F4A] bg-[#156F4A] text-white'
              : 'border-[#E6E6E3] text-[#171717] hover:border-[#156F4A]'
          }`}
        >
          Pure veg only
        </button>
      </div>

      <div className="divide-y divide-[#E6E6E3]">
        {filteredItems.map((item) => (
          <div key={item.id} className="py-6 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#5C5C58] mb-1.5">
                <span
                  className={`inline-block w-2.5 h-2.5 border shrink-0 ${
                    item.isVeg ? 'border-[#156F4A]' : 'border-[#9F2B1C]'
                  }`}
                >
                  <span
                    className={`block w-1.5 h-1.5 m-[1px] rounded-full ${
                      item.isVeg ? 'bg-[#156F4A]' : 'bg-[#9F2B1C]'
                    }`}
                  />
                </span>
                <span>{item.isVeg ? 'Vegetarian' : 'Non-veg'}</span>
                <span aria-hidden="true">·</span>
                <span>{item.spiceLevel.charAt(0).toUpperCase() + item.spiceLevel.slice(1)} spice</span>
                {item.isBestseller && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#C8321A]">Bestseller</span>
                  </>
                )}
              </div>
              <h3 className="text-base font-semibold text-[#171717]">{item.name}</h3>
              <p className="text-sm font-mono font-medium tabular-nums text-[#171717] mt-1">
                {formatInr(item.priceInr)}
              </p>
              <p className="text-sm text-[#5C5C58] mt-2 max-w-2xl leading-relaxed">{item.description}</p>
            </div>
            <div className="flex sm:flex-col items-center gap-3 shrink-0">
              <div className="w-28 h-24 rounded-lg overflow-hidden bg-[#F1F0EC]">
                <SafeImage src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
              </div>
              <button
                disabled={!item.isAvailable || !restaurant.isOpen}
                onClick={() => openCustomize(item)}
                className="inline-flex items-center justify-center gap-1.5 w-28 py-2 px-3 text-xs font-medium bg-white border border-[#171717] text-[#171717] hover:bg-[#171717] hover:text-white disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {item.customizations && item.customizations.length > 0 ? 'Customize' : 'Add'}
              </button>
            </div>
          </div>
        ))}
        {filteredItems.length === 0 && (
          <div className="py-12 text-center text-sm text-[#5C5C58]">
            No dishes match the selected filters.
          </div>
        )}
      </div>

      {reviews.length > 0 && (
        <section className="mt-12 pt-8 border-t border-[#E6E6E3]">
          <h2 className="text-lg font-semibold text-[#171717] mb-6">Customer reviews</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {reviews.map((rev) => (
              <div key={rev.id} className="border-b border-[#E6E6E3] pb-4">
                <div className="flex items-center justify-between text-xs text-[#5C5C58] mb-1.5">
                  <span className="font-semibold text-[#171717]">{rev.customerName}</span>
                  <span className="tabular-nums">{rev.rating}/5 · {formatOrderTimestamp(rev.createdAt)}</span>
                </div>
                <p className="text-sm text-[#5C5C58] leading-relaxed">{rev.comment}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {customizingItem && customizingItem.customizations && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-md rounded-xl border border-[#E6E6E3] p-6">
            <h3 className="text-lg font-semibold text-[#171717]">{customizingItem.name}</h3>
            <p className="text-xs text-[#5C5C58] mt-1 mb-5">Base price {formatInr(customizingItem.priceInr)} · Select options below</p>
            <div className="space-y-5">
              {customizingItem.customizations.map((group) => (
                <div key={group.name}>
                  <p className="text-xs font-semibold text-[#171717] mb-2">{group.name}</p>
                  <div className="space-y-2">
                    {group.options.map((opt, idx) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          setSelectedOptions((prev) => ({ ...prev, [group.name]: idx }))
                        }
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm border rounded-lg transition-colors ${
                          selectedOptions[group.name] === idx
                            ? 'border-[#171717] bg-[#FAFAFA] font-medium'
                            : 'border-[#E6E6E3] text-[#5C5C58] hover:border-[#171717]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span className="font-mono text-xs tabular-nums">
                          {opt.addPriceInr > 0 ? `+${formatInr(opt.addPriceInr)}` : 'Included'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-6 pt-4 border-t border-[#E6E6E3]">
              <button
                onClick={() => setCustomizingItem(null)}
                className="px-4 py-2.5 text-sm font-medium border border-[#E6E6E3] rounded-lg hover:border-[#171717]"
              >
                Cancel
              </button>
              <button
                onClick={confirmCustomize}
                className="flex-1 px-4 py-2.5 text-sm font-medium bg-[#C8321A] hover:bg-[#A92813] text-white rounded-lg"
              >
                Add to bag
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
