import EmptyNote from '../components/EmptyNote'
import ProductCard from './ProductCard'

export default function ProductGrid({ products, onAdd }) {
  if (!products.length) {
    return <EmptyNote emoji="🍽️" title="No dishes" />
  }

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} onAdd={onAdd} />
      ))}
    </div>
  )
}
