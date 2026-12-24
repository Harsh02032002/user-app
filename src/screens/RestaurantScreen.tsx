import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { AppHeader } from '../components/common/AppHeader';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import { getImageUrl } from '../config/api';
import { RootStackParamList } from '../navigation/RootNavigator';
import { LOCATION_COORDS_KEY } from '../utils/location';
import { SERVICE_RADIUS_KM } from '../config/serviceArea';
import { colors, fonts, spacing } from '../theme';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteType = RouteProp<RootStackParamList, 'Restaurant'>;

interface MenuItem {
  _id: string;
  name: string;
  description?: string;
  price: number;
  sellingPrice?: number;
  discountPrice?: number;
  image?: string;
  category?: string;
  isVeg: boolean;
  isAvailable?: boolean;
  sellerId?: {
    _id: string;
    businessName: string;
    type: 'home_chef' | 'restaurant';
    rating: number;
  };
}

interface SellerAddress {
  area?: string;
  city?: string;
  street?: string;
  fullAddress?: string;
}

interface SellerDetails {
  _id: string;
  name: string;
  shopName: string;
  businessName?: string;
  image?: string;
  logo?: string;
  coverImage?: string;
  rating: number;
  cuisine?: string;
  type: 'home_chef' | 'restaurant';
  address?: SellerAddress | string;
}

const getSellerAddressText = (address?: SellerAddress | string): string => {
  if (!address) return '';
  if (typeof address === 'string') return address;
  return address.city || address.area || address.fullAddress || address.street || '';
};

export default function RestaurantScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteType>();
  const { sellerId, sellerName } = route.params;
  const { items, totalItems, totalAmount, addToCart, updateQuantity } = useCart();

  const [loading, setLoading] = useState(true);
  const [seller, setSeller] = useState<SellerDetails | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(null);
  const [isNotServiceable, setIsNotServiceable] = useState(false);

  useEffect(() => {
    console.log('RestaurantScreen mounted with sellerId:', sellerId);
    fetchData();
  }, [sellerId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      console.log('Fetching data for seller:', sellerId);
      const [sellerRes, menuRes] = await Promise.all([
        api.user.getSellerById(sellerId),
        api.user.getMenuItems(sellerId),
      ]);
      console.log('Seller data:', sellerRes);
      console.log('Menu data:', menuRes);
      
      const sellerData = sellerRes.seller || sellerRes;
      const menuItems: MenuItem[] = menuRes?.products || [];
      
      setSeller(sellerData);
      setMenu(menuItems);

      // Check distance and serviceability from user's current location
      const savedCoords = await AsyncStorage.getItem(LOCATION_COORDS_KEY);
      if (savedCoords) {
        try {
          const parsed = JSON.parse(savedCoords);
          if (parsed?.lat && parsed?.lng) {
            const feeRes = await api.user.calculateDeliveryFee({
              sellerId,
              customerLng: parsed.lng,
              customerLat: parsed.lat,
            }).catch(() => null);
            if (feeRes?.success) {
              setDeliveryDistanceKm(feeRes.distanceKm);
              if (feeRes.serviceable === false || (feeRes.distanceKm != null && feeRes.distanceKm > SERVICE_RADIUS_KM)) {
                setIsNotServiceable(true);
              }
            }
          }
        } catch (_) {}
      }
    } catch (error) {
      console.error('Error fetching restaurant data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getCategories = () => {
    const categories = ['All', ...new Set(menu.map((item) => item.category || 'Other'))];
    return categories;
  };

  const filteredMenu =
    selectedCategory === 'All'
      ? menu
      : menu.filter((item) => item.category === selectedCategory);

  const getItemQuantity = (itemId: string) => {
    const cartItem = items.find((item) => item.id === itemId);
    return cartItem?.quantity || 0;
  };

  const handleAddToCart = (item: MenuItem) => {
    if (isNotServiceable) {
      Alert.alert(
        'Outside Delivery Range',
        `This seller is ${deliveryDistanceKm} km away. We deliver strictly within ${SERVICE_RADIUS_KM} km.`
      );
      return;
    }
    console.log('Adding to cart:', item._id, item.name);
    const basePrice = Number(item.sellingPrice || item.price || 0);
    const rawOffer = Number(item.discountPrice || 0);
    const validDiscount = rawOffer > 0 && rawOffer < basePrice ? rawOffer : undefined;
    const cartItem = {
      id: item._id,
      name: item.name,
      price: basePrice,
      discountPrice: validDiscount,
      image: item.image || '',
      sellerId: typeof item.sellerId === 'object' ? item.sellerId._id : sellerId,
      sellerName: typeof item.sellerId === 'object' ? item.sellerId.businessName : sellerName,
      isVeg: item.isVeg,
      description: item.description,
    };
    console.log('Cart item:', cartItem);
    addToCart(cartItem);
    Toast.show({
      type: 'success',
      text1: 'Added to Cart',
      text2: `${item.name} added successfully!`,
      position: 'bottom',
    });
    console.log('Cart items after add:', items);
  };

  const handleUpdateQuantity = (itemId: string, change: number) => {
    const currentQty = getItemQuantity(itemId);
    updateQuantity(itemId, currentQty + change);
  };

  if (loading && !seller) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header - Transparent overlay on banner */}
      <View style={styles.headerOverlay}>
        <TouchableOpacity 
          style={styles.backButton} 
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* Banner Section */}
        <View style={styles.bannerContainer}>
          <Image 
            source={{ uri: getImageUrl(seller?.image) || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1000&h=400&fit=crop&q=80' }} 
            style={styles.bannerImage} 
            contentFit="cover"
          />
          <View style={styles.bannerGradient} />
        </View>

        {/* Info Section - Overlapping Banner */}
        <View style={styles.infoSection}>
          <View style={styles.profileRow}>
            <View style={styles.logoWrapper}>
              <Ionicons name="storefront-outline" size={28} color={colors.primaryBorder} style={styles.logoFallback} />
              <Image 
                source={{ uri: getImageUrl(seller?.logo || seller?.image) || 'https://images.unsplash.com/photo-1495195129352-aec325b55b65?w=200&h=200&fit=crop&q=80' }} 
                style={styles.profileLogo} 
                contentFit="cover"
              />
            </View>
            <View style={styles.nameBadgeContainer}>
              <Text style={styles.businessName}>{seller?.shopName || seller?.businessName || sellerName}</Text>
              <View style={[styles.typeBadge, seller?.type === 'home_chef' ? styles.homeChefBadge : styles.restaurantBadge]}>
                <Ionicons 
                  name={seller?.type === 'home_chef' ? 'home' : 'restaurant'} 
                  size={14} 
                  color={seller?.type === 'home_chef' ? colors.success : colors.primaryInk} 
                />
                <Text style={[styles.typeBadgeText, seller?.type === 'home_chef' ? styles.typeBadgeTextHome : styles.typeBadgeTextRest]}>
                  {seller?.type === 'home_chef' ? 'Home-Cooked' : 'Restaurant'}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.metaRow}>
            <View style={styles.ratingBox}>
              <Ionicons name="star" size={14} color={colors.warning} />
              <Text style={styles.ratingValue}>{seller?.rating?.toFixed(1) || '4.0'}</Text>
            </View>
            <View style={styles.locationBox}>
              <Ionicons name="location" size={14} color={colors.textSecondary} />
              <Text style={styles.locationValue}>
                {getSellerAddressText(seller?.address)}
              </Text>
            </View>
          </View>
        </View>

        {/* Service radius warning banner */}
        {isNotServiceable && (
          <View style={{
            marginHorizontal: 16,
            marginBottom: 16,
            backgroundColor: colors.dangerSoft,
            borderWidth: 1,
            borderColor: colors.danger,
            borderRadius: 12,
            padding: 16,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}>
            <Ionicons name="warning" size={26} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.danger }}>
                Outside {SERVICE_RADIUS_KM} km Delivery Radius ({deliveryDistanceKm} km away)
              </Text>
              <Text style={{ fontSize: 12, color: colors.primaryInk, marginTop: 4, lineHeight: 16 }}>
                We strictly deliver within {SERVICE_RADIUS_KM} km of your location. You cannot place orders from this seller to your current address.
              </Text>
            </View>
          </View>
        )}

        {/* Categories */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoriesContainer}
          contentContainerStyle={styles.categoriesContent}
        >
          {getCategories().map((category) => (
            <TouchableOpacity
              key={category}
              style={[
                styles.categoryChip,
                selectedCategory === category && styles.categoryChipActive,
              ]}
              onPress={() => setSelectedCategory(category)}
            >
              <Text
                style={[
                  styles.categoryText,
                  selectedCategory === category && styles.categoryTextActive,
                ]}
              >
                {category}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Menu Title */}
        <View style={styles.menuHeader}>
          <Text style={styles.menuTitle}>Menu</Text>
          <View style={styles.menuUnderline} />
        </View>
        <View style={styles.menuSection}>
          {filteredMenu.length === 0 ? (
            <Text style={styles.emptyText}>No menu items available</Text>
          ) : (
            filteredMenu.map((item) => {
            const qty = getItemQuantity(item._id);
            return (
              <View key={item._id} style={styles.menuItem}>
                <View style={styles.menuItemInfo}>
                  <View style={styles.vegIndicator}>
                    <View
                      style={[
                        styles.vegDot,
                        { backgroundColor: item.isVeg ? colors.success : colors.danger },
                      ]}
                    />
                  </View>
                  <View style={styles.menuItemDetails}>
                    <Text style={styles.menuItemName}>{item.name}</Text>
                    {item.description && (
                      <Text style={styles.menuItemDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    )}
                    {(() => {
                      const basePrice = Number(item.sellingPrice || item.price || 0);
                      const rawOffer = Number(item.discountPrice || 0);
                      const hasOffer = rawOffer > 0 && rawOffer < basePrice;
                      return (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.menuItemPrice}>₹{hasOffer ? rawOffer : basePrice}</Text>
                          {hasOffer && (
                            <Text style={{ fontSize: 12, color: colors.textTertiary, textDecorationLine: 'line-through' }}>
                              ₹{basePrice}
                            </Text>
                          )}
                        </View>
                      );
                    })()}
                  </View>
                </View>
                <View style={styles.menuItemRight}>
                  {item.image && (
                    <Image 
                      source={{ uri: getImageUrl(item.image) || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&fit=crop' }} 
                      style={styles.menuItemImage} 
                      contentFit="cover"
                    />
                  )}
                  {item.isAvailable !== false ? (
                    qty > 0 ? (
                      <View style={styles.qtyControl}>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => handleUpdateQuantity(item._id, -1)}
                        >
                          <Ionicons name="remove" size={18} color={colors.primary} />
                        </TouchableOpacity>
                        <Text style={styles.qtyText}>{qty}</Text>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => handleUpdateQuantity(item._id, 1)}
                        >
                          <Ionicons name="add" size={18} color={colors.primary} />
                        </TouchableOpacity>
                      </View>
                    ) : isNotServiceable ? (
                      <View style={[styles.addBtn, { backgroundColor: colors.inputFill, borderColor: colors.border, paddingHorizontal: 6 }]}>
                        <Text style={[styles.addBtnText, { color: colors.textTertiary, fontSize: 10, fontFamily: fonts.bold }]}>UNAVAILABLE</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.addBtn}
                        onPress={() => {
                          console.log('ADD button clicked for:', item.name);
                          handleAddToCart(item);
                        }}
                      >
                        <Text style={styles.addBtnText}>ADD</Text>
                      </TouchableOpacity>
                    )
                  ) : (
                    <Text style={styles.unavailableText}>Unavailable</Text>
                  )}
                </View>
              </View>
            );
          }))
          }
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Cart Button */}
      {totalItems > 0 && (
        <TouchableOpacity
          style={styles.cartButton}
          onPress={() => navigation.navigate('Checkout')}
        >
          <View style={styles.cartInfo}>
            <Text style={styles.cartItems}>{totalItems} Items</Text>
            <Text style={styles.cartTotal}>₹{totalAmount}</Text>
          </View>
          <View style={styles.cartAction}>
            <Text style={styles.cartActionText}>View Cart</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.white} />
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvas,
  },
  headerOverlay: {
    position: 'absolute',
    top: 50,
    left: 20,
    zIndex: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#403126',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  bannerContainer: {
    width: '100%',
    height: 180,
    backgroundColor: colors.border,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  bannerGradient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(48,37,29,0.12)',
  },
  infoSection: {
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.screen,
    marginTop: -32,
    marginBottom: spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 10,
  },
  logoWrapper: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: 2,
    shadowColor: '#403126',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  logoFallback: { position: 'absolute', alignSelf: 'center', top: 26 },
  profileLogo: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  nameBadgeContainer: {
    marginLeft: 16,
    paddingTop: 38, // keeps the name below the banner edge, next to the overlapping logo
    flex: 1,
  },
  businessName: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fonts.displayBold,
    color: colors.text,
    marginBottom: 6,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    borderWidth: 1,
  },
  homeChefBadge: {
    backgroundColor: colors.successSoft, // Emerald-50
    borderColor: colors.successSoft, // Emerald-100
  },
  restaurantBadge: {
    backgroundColor: colors.primarySoft, // Orange-50
    borderColor: colors.primaryBorder, // Orange-100
  },
  typeBadgeText: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  typeBadgeTextHome: {
    color: colors.success, // Emerald-600
  },
  typeBadgeTextRest: {
    color: colors.primaryInk, // Orange-700
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 15,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingValue: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
    color: colors.text,
  },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationValue: {
    fontSize: 14, fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  categoriesContainer: {
    marginBottom: 16,
  },
  categoriesContent: {
    paddingHorizontal: 20,
  },
  categoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderRadius: 20,
    marginRight: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categoryChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryText: {
    fontSize: 14,
    color: colors.textSecondary,
    fontFamily: fonts.medium,
  },
  categoryTextActive: {
    color: colors.white,
    fontFamily: fonts.semiBold,
  },
  menuHeader: {
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  menuTitle: {
    fontSize: 20,
    fontFamily: fonts.displayBold,
    color: colors.text,
  },
  menuUnderline: {
    width: 40,
    height: 3,
    backgroundColor: colors.primary,
    marginTop: 4,
    borderRadius: 2,
  },
  menuSection: {
    paddingHorizontal: 20,
  },
  menuItem: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    shadowColor: '#403126',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  menuItemInfo: {
    flex: 1,
  },
  vegIndicator: {
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  vegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  menuItemDetails: {},
  menuItemName: {
    fontSize: 16,
    fontFamily: fonts.semiBold,
    color: colors.text,
    marginBottom: 4,
  },
  menuItemDesc: {
    fontSize: 12, fontFamily: fonts.regular,
    color: colors.textTertiary,
    lineHeight: 18,
    marginBottom: 10,
  },
  menuItemPrice: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  menuItemRight: {
    alignItems: 'center',
    width: 100,
    marginLeft: 10,
  },
  menuItemImage: {
    width: 90,
    height: 90,
    borderRadius: 12,
    marginBottom: -15,
    zIndex: 1,
  },
  addBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
    zIndex: 2,
    shadowColor: '#403126',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  addBtnText: {
    color: colors.primary,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    marginTop: 4,
    zIndex: 2,
    shadowColor: '#403126',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  qtyBtn: {
    padding: 6,
  },
  qtyText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.primary,
    paddingHorizontal: 8,
  },
  unavailableText: {
    fontSize: 12,
    color: colors.danger,
    fontFamily: fonts.semiBold,
    marginTop: 10,
  },
  emptyText: {
    fontSize: 14, fontFamily: fonts.regular,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: 40,
  },
  cartButton: {
    position: 'absolute',
    bottom: 100,
    left: 20,
    right: 20,
    backgroundColor: colors.primary,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  cartInfo: {},
  cartItems: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
    fontFamily: fonts.medium,
  },
  cartTotal: {
    color: colors.white,
    fontSize: 18,
    fontFamily: fonts.bold,
  },
  cartAction: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  cartActionText: {
    color: colors.white,
    fontFamily: fonts.bold,
    marginRight: 4,
  },
});
