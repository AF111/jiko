import { createContext, useContext, useReducer, type ReactNode } from 'react'
import type { CartItem } from '../types'

interface CartState {
  items: CartItem[]
  isOpen: boolean
}

type CartAction =
  | { type: 'ADD'; item: CartItem }
  | { type: 'INC'; cartId: string }
  | { type: 'DEC'; cartId: string }
  | { type: 'REMOVE'; cartId: string }
  | { type: 'CLEAR' }
  | { type: 'OPEN' }
  | { type: 'CLOSE' }

function reducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD': {
      const existing = state.items.find(i => i.cartId === action.item.cartId)
      if (existing) {
        return {
          ...state,
          items: state.items.map(i =>
            i.cartId === action.item.cartId
              ? {
                  ...i,
                  quantity: i.quantity + action.item.quantity,
                  lineTotal: (i.menuItem.price + i.addonsTotal) * (i.quantity + action.item.quantity),
                }
              : i,
          ),
        }
      }
      return { ...state, items: [...state.items, action.item] }
    }
    case 'INC':
      return {
        ...state,
        items: state.items.map(i =>
          i.cartId === action.cartId
            ? { ...i, quantity: i.quantity + 1, lineTotal: (i.menuItem.price + i.addonsTotal) * (i.quantity + 1) }
            : i,
        ),
      }
    case 'DEC':
      return {
        ...state,
        items: state.items
          .map(i =>
            i.cartId === action.cartId
              ? { ...i, quantity: i.quantity - 1, lineTotal: (i.menuItem.price + i.addonsTotal) * (i.quantity - 1) }
              : i,
          )
          .filter(i => i.quantity > 0),
      }
    case 'REMOVE':
      return { ...state, items: state.items.filter(i => i.cartId !== action.cartId) }
    case 'CLEAR':
      return { ...state, items: [] }
    case 'OPEN':
      return { ...state, isOpen: true }
    case 'CLOSE':
      return { ...state, isOpen: false }
    default:
      return state
  }
}

interface CartContextValue {
  state: CartState
  dispatch: React.Dispatch<CartAction>
  totalItems: number
  totalUSD: number
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { items: [], isOpen: false })
  const totalItems = state.items.reduce((sum, i) => sum + i.quantity, 0)
  const totalUSD = state.items.reduce((sum, i) => sum + i.lineTotal, 0)
  return (
    <CartContext.Provider value={{ state, dispatch, totalItems, totalUSD }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
