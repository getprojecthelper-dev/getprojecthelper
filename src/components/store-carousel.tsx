import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Children, useCallback, useEffect, useState, type ReactNode } from "react";

/** Featured projects, moved by the visitor only: swipe, arrows, dots or the keyboard. */
export function StoreCarousel({ label, children }: { label: string; children: ReactNode }) {
  const slides = Children.toArray(children);
  const [viewport, carousel] = useEmblaCarousel({ align: "start", loop: slides.length > 2 });
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!carousel) return;
    const update = () => setCurrent(carousel.selectedScrollSnap());
    update();
    carousel.on("select", update).on("reInit", update);
    return () => {
      carousel.off("select", update).off("reInit", update);
    };
  }, [carousel]);

  const show = useCallback(
    (index: number) => {
      const jump = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      carousel?.scrollTo((index + slides.length) % slides.length, jump);
    },
    [carousel, slides.length],
  );

  return (
    <section className="store-carousel" aria-roledescription="carousel" aria-label={label}>
      <div ref={viewport} className="store-carousel__viewport">
        <div className="store-carousel__track">
          {slides.map((slide, index) => (
            <div
              key={index}
              className="store-carousel__slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${slides.length}`}
              // Slides out of view stay out of the Tab order.
              inert={index !== current}
            >
              {slide}
            </div>
          ))}
        </div>
      </div>
      {slides.length > 1 ? (
        <div className="store-carousel__controls">
          <div className="store-carousel__dots">
            {slides.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Show featured project ${index + 1}`}
                aria-current={index === current}
                onClick={() => show(index)}
              />
            ))}
          </div>
          <div className="store-carousel__arrows">
            <button type="button" aria-label="Previous project" onClick={() => show(current - 1)}>
              <ChevronLeft aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next project" onClick={() => show(current + 1)}>
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
