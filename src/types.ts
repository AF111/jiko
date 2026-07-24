export interface ModifierOption {
  id: string
  label: string
  price: number
}

export interface ModifierGroup {
  id: string
  label: string
  type: 'radio' | 'checkbox'
  options: ModifierOption[]
}

export interface MenuItem {
  id: number
  category: string
  name: string
  desc: string
  price: number
  image: string
  badge: 'Popular' | 'Chef Special' | 'Spicy' | null
  soldOut?: boolean
  modifiers?: ModifierGroup[]
}

export interface CartItem {
  cartId: string
  menuItem: MenuItem
  quantity: number
  selectedOptions: Record<string, string[]>
  addonsTotal: number
  lineTotal: number
}
