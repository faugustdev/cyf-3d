import { Link } from 'react-router-dom';
import { Home, Palette } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-background font-urbanist text-foreground flex items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="text-7xl font-bold" style={{ color: 'var(--vibrant-orange)' }}>
          404
        </p>
        <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Esta página no existe</h1>
        <p className="mt-3 text-muted-foreground">
          El enlace que seguiste no lleva a ningún sitio. Puede que el producto ya no esté
          disponible o que la dirección tenga un error.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98]"
            style={{ backgroundColor: 'var(--vibrant-orange)', color: 'var(--dark-text)' }}
          >
            <Home size={18} />
            Volver al inicio
          </Link>
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-2 rounded-xl border border-border px-6 py-3 font-semibold transition-colors hover:bg-muted"
          >
            <Palette size={18} />
            Ver el catálogo
          </Link>
        </div>
      </div>
    </div>
  );
}
