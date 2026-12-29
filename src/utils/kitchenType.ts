/** Kitchen types as the backend stores them, and how customers see them */
export const isHomeChef = (type?: string) => type === 'home_chef' || type === 'home-chef';

const LABELS: Record<string, string> = {
  home_chef: 'Home Chef',
  'home-chef': 'Home Chef',
  cloud_kitchen: 'Cloud Kitchen',
  catering: 'Catering',
};

export const kitchenTypeLabel = (type?: string) => LABELS[type || ''] || 'Restaurant';

/** Customers only choose between home chefs and restaurants, so cloud kitchens are listed with restaurants */
export const matchesKitchenType = (type: string | undefined, selected: 'all' | 'home_chef' | 'restaurant') => {
  if (selected === 'all') return true;
  if (selected === 'home_chef') return isHomeChef(type);
  return type === 'restaurant' || type === 'cloud_kitchen';
};
