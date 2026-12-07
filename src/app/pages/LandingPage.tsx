import { Navbar } from '../components/Navbar';
import { HeroSection } from '../components/landing/HeroSection';
import { HowItWorks } from '../components/landing/HowItWorks';
import { FeaturedDesigns } from '../components/landing/FeaturedDesigns';
import { ProductGrid } from '../components/ProductGrid';
import { ForBusiness } from '../components/landing/ForBusiness';
import { TrustStrip } from '../components/landing/TrustStrip';
import { FinalCta } from '../components/landing/FinalCta';
import { Footer } from '../components/Footer';
import { CartDrawer } from '../components/CartDrawer';


export function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <HeroSection />
      <HowItWorks />
      <FeaturedDesigns />
      <ProductGrid />
      <ForBusiness />
      <TrustStrip />
      <FinalCta />
      <Footer />

      {/* El carrito es OBLIGATORIO aquí: la portada no cuelga de
          ConsumerLayout, así que sin este <CartDrawer /> el botón del carrito
          de la Navbar ponía `cartOpenAtom = true` y no pasaba nada (§1.2). */}
      <CartDrawer />
    </div>
  );
}
