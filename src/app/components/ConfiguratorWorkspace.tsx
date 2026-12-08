import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { ConfiguratorHeader } from './configurator/ConfiguratorHeader';
import { BabylonCanvas, BabylonCanvasHandle } from './configurator/BabylonCanvas';
import { ToolsPanel } from './configurator/ToolsPanel';
import { ProductGallery } from './configurator/ProductGallery';
import { DesignLibrary } from './configurator/DesignLibrary';
import { SuccessModal } from './SuccessModal';
import { LoadingOverlay } from './LoadingOverlay';
import { loadingStateAtom, modelSectionsMapAtom, activeSectionAtom, activeToolAtom, activeFolderAtom } from '../store/atoms';
import { useProductCatalog, ProductModel } from '../hooks/useProductCatalog';
import { useProducts } from '../hooks/useProducts';
import { useDesignLibrary } from '../hooks/useDesignLibrary';
import type { Section, SectionId } from '../types/sections';

export function ConfiguratorWorkspace() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation('configurator');
  const [loadingState] = useAtom(loadingStateAtom);
  const [sectionsMap, setSectionsMap] = useAtom(modelSectionsMapAtom);
  const [activeSection, setActiveSection] = useAtom(activeSectionAtom);
  const [activeTool, setActiveTool] = useAtom(activeToolAtom);
  const setActiveFolder = useSetAtom(activeFolderAtom);
  const canvasRef = useRef<BabylonCanvasHandle>(null);
  const { models, categories } = useProductCatalog();
  const { products } = useProducts();

  // Diseño que llega por ?design=<saved_design_id> (el CTA "Personalizar en
  // 3D" del catálogo). La biblioteca de diseños es privada: sólo el usuario
  // autenticado puede cargar uno.
  const [searchParams] = useSearchParams();
  const designParam = searchParams.get('design');
  const { designs, applyDesign, isLoading: libraryLoading } = useDesignLibrary();
  const appliedDesignRef = useRef<string | null>(null);
  const warnedDesignRef = useRef<string | null>(null);
  // La biblioteca carga de forma asíncrona y `isLoading` sólo es true durante
  // la primera carga: este ref marca cuándo empezó, para no avisar de un
  // diseño ausente antes de que la carga haya terminado.
  const libraryLoadStartedRef = useRef(false);

  // Resolve model from slug. `_` (or unknown slug) shows the gallery.
  const selectedModel: ProductModel | null = useMemo(() => {
    if (!slug || slug === '_') return null;
    return models.find(m => m.slug === slug) ?? null;
  }, [slug, models]);

  // Reset the design library folder to the current model each time
  // the user switches products. The folder is also the default the
  // DesignLibrary panel reads from `activeFolderAtom` — switching
  // models always returns to "this product's designs" unless the
  // visitor manually picked "Todos" while staying on the same model.
  useEffect(() => {
    if (selectedModel) {
      setActiveFolder({ type: 'model', modelSlug: selectedModel.slug });
    }
  }, [selectedModel?.slug, setActiveFolder]);

  // Marca el arranque de la carga de la biblioteca (declarado antes del
  // efecto de aplicación para que el ref esté al día cuando éste corre).
  useEffect(() => {
    if (libraryLoading) libraryLoadStartedRef.current = true;
  }, [libraryLoading]);

  // Aplica el diseño recibido por ?design=. Se aplica una sola vez, cuando el
  // diseño aparece en la biblioteca (la carga es asíncrona, así que el
  // efecto vuelve a correr cuando `designs` cambia).
  useEffect(() => {
    if (!designParam) return;
    if (appliedDesignRef.current === designParam) return;
    if (warnedDesignRef.current === designParam) return;
    // Todavía no se sabe si el diseño está: la biblioteca sigue cargando.
    if (libraryLoading || !libraryLoadStartedRef.current) return;

    const match = designs.find((d) => d.id === designParam);
    if (match) {
      appliedDesignRef.current = designParam;
      applyDesign(match);
      return;
    }

    // El diseño no está en la biblioteca que puede leer este visitante: no
    // es suyo, está en una carpeta privada, o es más antiguo que los 100
    // últimos. Avisar en vez de abrir el modelo por defecto en silencio.
    warnedDesignRef.current = designParam;
    toast.error(t('designLibrary.loadFromLinkError'));
  }, [designParam, designs, applyDesign, libraryLoading, t]);

  // Initialize / hydrate sections for this model from the persisted map,
  // falling back to the model's default sections on first load.
  const modelKey = selectedModel?.slug ?? '';
  const sections: Section[] = useMemo(() => {
    if (!selectedModel) return [];
    return sectionsMap[modelKey] ?? selectedModel.sections;
  }, [selectedModel, sectionsMap, modelKey]);

  const setSections = useCallback((updater: Section[] | ((prev: Section[]) => Section[])) => {
    if (!modelKey) return;
    setSectionsMap(prev => {
      const current = prev[modelKey] ?? selectedModel?.sections ?? [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [modelKey]: next };
    });
  }, [modelKey, selectedModel, setSectionsMap]);

  // Precio del producto que se está configurando.
  //
  // El precio lo fija el negocio y vive en `products`: se busca el producto
  // de la MISMA categoría que el modelo 3D (el modelo 3D solo existe para la
  // franela, y la franela es su producto). Si no hay producto o no tiene
  // precio, se queda en `null` y el panel dice «Consultar precio»: un número
  // escrito a mano sería un precio inventado.
  const priceUsd = useMemo(() => {
    if (!selectedModel) return null;
    const slug = categories.find((c) => c.id === selectedModel.category_id)?.slug;
    if (!slug) return null;
    const product = products.find((p) => p.category === slug);
    return product && product.basePrice > 0 ? product.basePrice : null;
  }, [selectedModel, categories, products]);

  // Active section's color (derived) — fed into ToolsPanel for the picker UI.
  const activeColor = sections.find(s => s.id === activeSection)?.color ?? '#FFFFFF';

  const handleColorChange = (color: string) => {
    setSections(sections.map(s => s.id === activeSection ? { ...s, color } : s));
  };

  const handleSelectModel = (model: ProductModel) => {
    setActiveSection('front');
    navigate(`/configurator/${model.slug}`);
  };

  const handleBackToGallery = () => {
    navigate('/configurator/_');
  };

  return (
    <div className="h-screen flex flex-col bg-background">
      <ConfiguratorHeader />

      <AnimatePresence mode="wait">
        {!selectedModel ? (
          <motion.div
            key="gallery"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.25 }}
            className="flex-1 overflow-hidden"
          >
            <ProductGallery onSelectModel={handleSelectModel} />
          </motion.div>
        ) : (
          <motion.div
            key="customizer"
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, type: 'spring', stiffness: 300, damping: 30 }}
            className="flex-1 flex flex-col overflow-hidden"
          >
            {/* Back to gallery + design library */}
            <div className="px-4 py-2 border-b border-border bg-card/50">
              <div className="flex items-center justify-between gap-4">
                <button
                  onClick={handleBackToGallery}
                  className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft size={16} />
                  <span>Cambiar producto</span>
                  <span className="text-foreground">&middot; {selectedModel.name}</span>
                </button>

                <DesignLibrary
                  modelSlug={selectedModel.slug}
                  modelName={selectedModel.name}
                  sections={sections}
                  takeScreenshot={() =>
                    canvasRef.current?.takeScreenshot() ?? Promise.resolve(null)
                  }
                />
              </div>
            </div>

            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
              <div className="h-1/2 lg:h-auto lg:flex-[11] min-w-0">
                <BabylonCanvas
                  ref={canvasRef}
                  modelUrl={selectedModel.model_url}
                  sections={sections}
                  activeSection={activeSection}
                />
              </div>
              <div className="h-1/2 lg:h-auto lg:flex-[9] min-w-0 overflow-y-auto">
                <ToolsPanel
                  onColorChange={handleColorChange}
                  selectedColor={activeColor}
                  modelName={selectedModel.name}
                  priceUsd={priceUsd}
                  activeSection={activeSection}
                  onActiveSectionChange={setActiveSection}
                  sections={sections}
                  activeTool={activeTool}
                  onActiveToolChange={setActiveTool}
                  onTakeScreenshot={() => canvasRef.current?.takeScreenshot() ?? Promise.resolve(null)}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SuccessModal />
      <AnimatePresence>
        {loadingState.isLoading && (
          <LoadingOverlay message={loadingState.message} />
        )}
      </AnimatePresence>
    </div>
  );
}
