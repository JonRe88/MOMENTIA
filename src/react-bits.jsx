import React from 'react';
import { createRoot } from 'react-dom/client';

const backgroundStyle = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: 'var(--vh, 100vh)',
  pointerEvents: 'none'
};

const palette = colors => [colors.ac, colors.ac2, colors.fg].filter(Boolean);

export async function mountReactBitEffect(name, container, colors, text) {
  const root = createRoot(container);
  let Component;
  let props;

  switch (name) {
    case 'aurora':
      ({ default: Component } = await import('./components/Aurora.jsx'));
      props = { colorStops: palette(colors), speed: 0.6, glow: 0.45 };
      break;
    case 'blobs':
      ({ default: Component } = await import('./components/Orb.jsx'));
      props = { colors: palette(colors), backgroundColor: colors.bg, followCursor: false, speed: 0.45 };
      break;
    case 'particles':
      ({ default: Component } = await import('./components/Particles.jsx'));
      props = { particleCount: 90, particleColors: palette(colors), speed: 0.04, drift: 'up' };
      break;
    case 'stars':
      ({ default: Component } = await import('./components/Galaxy.jsx'));
      props = { starColors: palette(colors), starSpeed: 0.12, speed: 0.35, mouseInteraction: false };
      break;
    case 'squares':
      ({ default: Component } = await import('./components/AcidSquares.jsx'));
      props = { color: colors.bg, accentColor: colors.ac, secondaryColor: colors.ac2, speed: 0.2 };
      break;
    case 'beams':
      ({ default: Component } = await import('./components/LightRays.jsx'));
      props = { raysColor: colors.ac, raysSpeed: 0.3, followMouse: false, intensity: 0.45 };
      break;
    case 'blurtext':
      ({ default: Component } = await import('./components/BlurText.jsx'));
      root.render(<Component text={text} tag="span" className="momentia-bit-text" trigger="view" color={colors.fg} />);
      return () => root.unmount();
    case 'shiny':
      ({ default: Component } = await import('./components/ShinyText.jsx'));
      root.render(<Component text={text} className="momentia-bit-text" color={colors.fg} shineColor={colors.ac} speed={3} />);
      return () => root.unmount();
    case 'gradienttext':
      ({ default: Component } = await import('./components/GradientText.jsx'));
      root.render(<Component className="momentia-bit-text" colors={palette(colors)} animationSpeed={12}>{text}</Component>);
      return () => root.unmount();
    case 'splittext':
      ({ default: Component } = await import('./components/SplitText.jsx'));
      root.render(<Component text={text} className="momentia-bit-text" tag="span" trigger="view" color={colors.fg} />);
      return () => root.unmount();
    default:
      root.unmount();
      throw new Error(`Efecto React Bits desconocido: ${name}`);
  }

  root.render(<Component className="momentia-reactbit-bg" style={backgroundStyle} {...props} />);
  return () => root.unmount();
}
