import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import investmentsBg from '@/assets/investments-bg.jpg';

const About = () => {
  // Marshall White–style full-screen parallax banner: the image sits inside
  // an overflow-hidden, full-viewport section at a greater height than its
  // clipping box, and is panned via an inline translateY that is
  // recalculated from scroll position — not background-attachment:fixed.
  const sectionRef = useRef<HTMLElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const img = imgRef.current;
    const overlay = overlayRef.current;
    if (!section || !img || !overlay) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight;
      // How far the section has travelled through the viewport, 0 (just
      // entering from below) to 1 (fully scrolled past, top at -height).
      const progress = Math.min(
        1,
        Math.max(0, (vh - rect.top) / (vh + rect.height))
      );
      const travel = rect.height * 0.2; // image is rendered 20% taller than its box
      const offset = -travel * (1 - progress);
      img.style.transform = `translateY(${offset}px)`;
      overlay.style.opacity = String(0.35 + progress * 0.15);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      id="investments"
      ref={sectionRef}
      className="mt-20 relative left-1/2 right-1/2 -mx-[50vw] h-screen min-h-[600px] w-screen overflow-hidden"
    >
      <img
        ref={imgRef}
        src={investmentsBg}
        alt="Memories Properties"
        loading="lazy"
        decoding="async"
        width={2400}
        height={1090}
        className="absolute inset-0 h-[120%] w-full object-cover will-change-transform transition-transform duration-700 ease-out"
      />
      <div
        ref={overlayRef}
        className="absolute inset-0 bg-black"
        style={{ opacity: 0.35 }}
      />
      <div className="relative z-10 flex h-full items-center justify-center px-8 md:px-16">
        <div className="reveal max-w-3xl mx-auto text-center">
          <h2 className="font-montserrat uppercase tracking-[0.04em] md:tracking-[0.08em] font-bold text-2xl md:text-5xl leading-[1.05] text-white">
            One agent. Long View
          </h2>
          <p className="mt-8 text-sm md:text-base leading-relaxed text-white/85 max-w-[52ch] mx-auto">
            Our unrivalled experience and specialist local knowledge achieve consistently exceptional results. Our commitment to excellence in prestige property is evident in every tailored strategy and successful outcome.
          </p>

          <Link
            to="/about"
            className="story-link inline-block mt-10 label text-lg text-white/90"
          >
            Learn More →
          </Link>

        </div>
      </div>
    </section>
  );
};

export default About;
